#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-only
# Gets a certificate for BRIDGE_DOMAIN from Let's Encrypt (HTTP-01: nginx serves the answer on port 80), then checks
# twice a day whether it is due for renewal. After a failure it tries again in 15 minutes: Let's Encrypt allows five
# failed checks of one name an hour. nginx picks a new certificate up within a minute (docker/nginx/start.sh).
set -eu

: "${BRIDGE_DOMAIN:?set BRIDGE_DOMAIN in docker/.env (see docker/.env.example)}"

set -- --accept-tos --domains "$BRIDGE_DOMAIN" --force-cert-domains --cert.name bridge \
  --http --http.webroot /var/www/acme --path /var/lib/lego \
  --server "${BRIDGE_ACME_SERVER:-letsencrypt}" --log.format text
if [ -n "${BRIDGE_ACME_EMAIL:-}" ]; then
  set -- "$@" --email "$BRIDGE_ACME_EMAIL"
fi

while :; do
  if /lego run "$@"; then
    sleep 43200
  else
    echo 'lego: no certificate this time, trying again in 15 minutes' >&2
    sleep 900
  fi
done
