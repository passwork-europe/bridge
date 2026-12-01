#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-only
# Installs MongoDB 8 (a replica set is started by the tests) and starts MinIO for the storage integration tests.
set -eu

. /etc/os-release
# MongoDB 8.0 Release Signing Key <packaging@mongodb.com>, fetched from www.mongodb.org and checked before it is trusted.
MONGO_KEY_FINGERPRINT=4B0752C1BCA238C0B4EE14DC41DE058A4E7DCA05
key=$(mktemp)
curl -fsSL https://www.mongodb.org/static/pgp/server-8.0.asc -o "$key"
gpg --show-keys --with-colons "$key" | grep -q "^fpr:::::::::${MONGO_KEY_FINGERPRINT}:" || {
  echo "the MongoDB 8.0 signing key does not match ${MONGO_KEY_FINGERPRINT}" >&2
  rm -f "$key"
  exit 1
}
gpg --dearmor --yes -o /usr/share/keyrings/mongodb-server-8.0.gpg "$key"
rm -f "$key"
case "$ID" in
  ubuntu)
    echo "deb [ signed-by=/usr/share/keyrings/mongodb-server-8.0.gpg ] https://repo.mongodb.org/apt/ubuntu ${VERSION_CODENAME}/mongodb-org/8.0 multiverse" >/etc/apt/sources.list.d/mongodb-org-8.0.list
    ;;
  debian)
    echo "deb [ signed-by=/usr/share/keyrings/mongodb-server-8.0.gpg ] https://repo.mongodb.org/apt/debian ${VERSION_CODENAME}/mongodb-org/8.0 main" >/etc/apt/sources.list.d/mongodb-org-8.0.list
    ;;
  *)
    echo "MongoDB packages are set up for Ubuntu and Debian only (found: $ID)" >&2
    exit 1
    ;;
esac
apt-get update -qq
DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends mongodb-org-server
if command -v systemctl >/dev/null 2>&1; then
  systemctl disable --now mongod >/dev/null 2>&1 || true
fi
mongod --version

# MinIO community binaries moved off dl.min.io/server; pin a GitHub release asset and its digest.
MINIO_TAG=RELEASE.2025-09-07T16-13-09Z
arch=$(dpkg --print-architecture)
case "$arch" in
  amd64) minio_sha=7c5bd8512c6e966455b1d198209358b2d191c77a83ab377c4073281065fb855f ;;
  arm64) minio_sha=5c83cd2cf151717ba0243f73e1c7802ff36e272b67144bdd7f1f7d684fd6f03d ;;
  *)
    echo "MinIO is fetched for amd64 and arm64 only (found: $arch)" >&2
    exit 1
    ;;
esac
curl -fsSL "https://github.com/minio/minio/releases/download/${MINIO_TAG}/minio.linux-${arch}.${MINIO_TAG}" -o /tmp/minio.bin
echo "${minio_sha}  /tmp/minio.bin" | sha256sum -c -
install -m 0755 /tmp/minio.bin /usr/local/bin/minio
rm -f /tmp/minio.bin
mkdir -p /tmp/minio-data
minio server /tmp/minio-data --address 127.0.0.1:9000 >/tmp/minio.log 2>&1 &
for _ in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do
  if curl -fsS "http://127.0.0.1:9000/minio/health/live" >/dev/null; then
    echo "MinIO is up on 127.0.0.1:9000"
    exit 0
  fi
  sleep 0.5
done
echo "MinIO did not become ready" >&2
tail -n 50 /tmp/minio.log >&2 || true
exit 1
