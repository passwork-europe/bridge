#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-only
# Checks an image built from docker/Dockerfile before it is pushed:
#   1. the Dockerfile passes hadolint;
#   2. the image starts with the limits of docker/compose.yaml and reports healthy,
#      on the default port and on another one;
#   3. it runs as 65532 with no shell, and its code belongs to root;
#   4. its filesystem contains no git repository;
#   5. Trivy finds no high or critical flaw that has a fix, and no secret.
#      docker/trivyignore lists the exceptions, each with a reason and an expiry date.
# Usage, from the repository root: sh docker/check-image.sh IMAGE
# BRIDGE_CHECK_NO_SECURITY_OPT=1 leaves out flags Bitbucket Pipelines refuses:
# --security-opt, and --init (it cannot mount docker-init). no-new-privileges and an init
# process are then set by docker/compose.yaml at run time, not tested here.
set -eu

image=${1:?usage: sh docker/check-image.sh IMAGE}
hadolint_image=hadolint/hadolint:v2.15.1@sha256:32dac94127fd60b7b7e3fbfc65e1383b9b5e25c9bfd7b8536de7a539fe68a12d
trivy_image=aquasec/trivy:0.76.2@sha256:8f6bb947dbc528902e11f2f5be52f7b519f6a39d5d148f41166f2040499768fb
work=.image-check
names=""

fail() {
  echo "check-image: $*" >&2
  exit 1
}

cleanup() {
  for n in $names; do docker rm -f "$n" >/dev/null 2>&1 || true; done
  rm -f "$work/image.tar" "$work/rootfs.tar" "$work/files.txt" "$work/trivyignore"
}
trap cleanup EXIT INT TERM

mkdir -p "$work"

echo "== hadolint"
docker run --rm -i "$hadolint_image" hadolint --failure-threshold warning - < docker/Dockerfile

security_opt="--security-opt=no-new-privileges:true"
init_flag="--init"
if [ "${BRIDGE_CHECK_NO_SECURITY_OPT:-}" = 1 ]; then
  security_opt=""
  init_flag=""
fi

start() {
  name="bridge-check-$$-$1"
  names="$names $name"
  # shellcheck disable=SC2086 # $init_flag and $security_opt are one flag or nothing
  docker run -d --name "$name" $init_flag \
    --read-only --tmpfs /tmp:rw,noexec,nosuid,nodev,size=64m \
    --cap-drop ALL $security_opt \
    --ulimit core=0 --memory 512m --memory-swap 512m --pids-limit 256 \
    --health-interval 2s --health-start-period 2s \
    -e BRIDGE_PORT="$1" \
    "$image" >/dev/null
  i=0
  while :; do
    status=$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$name")
    [ "$status" = healthy ] && break
    i=$((i + 1))
    if [ "$status" = unhealthy ] || [ "$i" -ge 60 ]; then
      docker logs "$name" >&2 || true
      fail "the container on port $1 is $status"
    fi
    sleep 1
  done
  echo "healthy on port $1"
}

echo "== start"
start 8080
start 9090
c="bridge-check-$$-8080"

echo "== user, shell, ownership"
user=$(docker inspect --format '{{.Config.User}}' "$image")
[ "$user" = "65532:65532" ] || fail "the image user is '$user', not 65532:65532"
if docker exec "$c" /bin/sh -c true >/dev/null 2>&1; then fail "the image has a shell"; fi
docker exec "$c" /nodejs/bin/node -e '
  const fs = require("node:fs");
  const own = (p) => fs.statSync(p).uid;
  for (const p of ["/app/server/dist/main.js", "/app/node_modules", "/app/web/dist/index.html"]) {
    if (own(p) !== 0) { console.error(p + " belongs to uid " + own(p)); process.exit(1); }
  }
  if (process.getuid() !== 65532) { console.error("runs as uid " + process.getuid()); process.exit(1); }
  try { fs.writeFileSync("/app/probe", "x"); console.error("/app is writable"); process.exit(1); } catch {}
  const blobs = fs.statSync("/var/lib/bridge/blobs");
  if (blobs.uid !== 65532 || (blobs.mode & 0o077) !== 0) {
    console.error("blobs is " + (blobs.mode & 0o777).toString(8) + " uid " + blobs.uid);
    process.exit(1);
  }
  console.log("uid 65532, code owned by root, /app read-only, blobs 0700");
'

echo "== no git repository"
# The Dockerfile copies named paths and .dockerignore drops .git. This refuses the push if either stops being true.
gitname="bridge-check-$$-git"
names="$names $gitname"
docker create --name "$gitname" "$image" >/dev/null
# Two steps, not a pipe: /bin/sh on the pipeline image has no pipefail.
docker export "$gitname" > "$work/rootfs.tar"
tar -tf "$work/rootfs.tar" > "$work/files.txt"
if grep -E '(^|/)\.git(/|$)' "$work/files.txt"; then
  fail "the image contains a git repository"
fi
rm -f "$work/rootfs.tar" "$work/files.txt"
echo "no .git in the image"

echo "== trivy"
docker save "$image" -o "$work/image.tar"
# docker save writes the tar as mode 0600, and the Trivy container runs as another user
# (on Bitbucket Pipelines even its root is remapped), so it could not read the file.
chmod 644 "$work/image.tar"
cp docker/trivyignore "$work/trivyignore"
chmod 644 "$work/trivyignore"
docker run --rm -v "$PWD/$work:/work" "$trivy_image" image \
  --cache-dir /work/cache --input /work/image.tar --ignorefile /work/trivyignore \
  --scanners vuln,secret --severity HIGH,CRITICAL --ignore-unfixed \
  --exit-code 1 --no-progress

echo "check-image: $image passed"
