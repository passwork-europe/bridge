#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-only
# Starts nginx for docker/compose.yaml. Before nginx starts, and then once a minute, it looks for a certificate: files of
# your own in /etc/bridge/tls (BRIDGE_TLS_DIR on the host) first, else the one lego got from Let's Encrypt. When the pair
# is new it is copied into /tmp, checked with nginx -t, and the HTTPS server is enabled or reloaded with it. Without a
# certificate nginx answers on port 80 only: the Let's Encrypt check, a redirect for pages and 403 for the API.
set -eu

conf=/etc/nginx/bridge/nginx.conf
run=/tmp/bridge
own=/etc/bridge/tls
issued=/var/lib/lego/certificates

case ${BRIDGE_DOMAIN:-} in
  '')
    echo 'nginx: set BRIDGE_DOMAIN in docker/.env (see docker/.env.example)' >&2
    exit 1
    ;;
  *[!A-Za-z0-9.,-]* | ,* | *, | *,,*)
    echo 'nginx: BRIDGE_DOMAIN is a domain name, or several separated by commas' >&2
    exit 1
    ;;
esac

case ${BRIDGE_TLS_MIN_VERSION:-1.3} in
  1.3) protocols='TLSv1.3' ;;
  1.2) protocols='TLSv1.2 TLSv1.3' ;;
  *)
    echo 'nginx: BRIDGE_TLS_MIN_VERSION is 1.3 or 1.2' >&2
    exit 1
    ;;
esac

umask 077
mkdir -p "$run/http.d" "$run/tls"
printf 'server_name %s;\n' "$(printf '%s' "$BRIDGE_DOMAIN" | tr ',' ' ')" >"$run/server_name.conf"
printf 'ssl_protocols %s;\n' "$protocols" >"$run/tls_protocols.conf"
case ${BRIDGE_BEHIND_CLOUDFLARE:-0} in
  0) ;;
  1) cp /etc/nginx/bridge/cloudflare.conf "$run/http.d/cloudflare.conf" ;;
  *)
    echo 'nginx: BRIDGE_BEHIND_CLOUDFLARE is 0 or 1' >&2
    exit 1
    ;;
esac

# Says each state once rather than once a minute.
said=
say() {
  if [ "$1" != "$said" ]; then
    echo "nginx: $1" >&2
    said=$1
  fi
}

# True only when a new certificate has been put in place and passes nginx -t.
take_certificate() {
  if [ -e "$own/fullchain.pem" ] || [ -e "$own/privkey.pem" ]; then
    cert=$own/fullchain.pem
    key=$own/privkey.pem
  elif [ -e "$issued/bridge.crt" ]; then
    cert=$issued/bridge.crt
    key=$issued/bridge.key
  else
    say 'no certificate yet, HTTPS is off: waiting for Let'\''s Encrypt or for fullchain.pem and privkey.pem in BRIDGE_TLS_DIR'
    return 1
  fi
  if [ ! -r "$cert" ] || [ ! -r "$key" ]; then
    say "cannot read $cert and $key: uid 101 must be able to read both (docs/self-hosting.md)"
    return 1
  fi
  if cmp -s "$cert" "$run/tls/fullchain.pem" && cmp -s "$key" "$run/tls/privkey.pem"; then
    return 1
  fi
  cp "$cert" "$run/tls/fullchain.pem"
  cp "$key" "$run/tls/privkey.pem"
  cp /etc/nginx/bridge/https.conf "$run/http.d/https.conf"
  if ! nginx -t -q -c "$conf"; then
    rm -f "$run/http.d/https.conf"
    say "$cert and $key do not load (above), HTTPS is not switched to them"
    return 1
  fi
  say "HTTPS with $cert"
}

take_certificate || true
(
  while sleep 60; do
    if take_certificate; then
      nginx -s reload -c "$conf" || say 'nginx did not reload'
    fi
  done
) &
exec nginx -c "$conf" -g 'daemon off;'
