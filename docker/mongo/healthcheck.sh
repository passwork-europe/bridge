#!/bin/bash
# SPDX-License-Identifier: AGPL-3.0-only
# Healthy only when the replica set has a primary. The password is read inside mongosh from the secret file, so it
# is not on the command line and not in this process's environment. `docker inspect` shows this script's path.

set -euo pipefail
umask 077
file=${MONGO_BRIDGE_PASSWORD_FILE:-/run/secrets/mongo_bridge_password}
if [ ! -s "$file" ]; then
  exit 1
fi
bridge_password=$(tr -d '\r\n' < "$file")
if [ -z "$bridge_password" ]; then
  unset bridge_password
  exit 1
fi
unset bridge_password
mongosh --quiet --norc --host 127.0.0.1 --eval 'const file = process.env.MONGO_BRIDGE_PASSWORD_FILE || "/run/secrets/mongo_bridge_password"; const bridgePassword = fs.readFileSync(file, "utf8").replace(/[\r\n]+$/g, ""); if (!bridgePassword) quit(1); const bridge = db.getSiblingDB("bridge"); const signedIn = bridge.auth("bridge", bridgePassword); if (signedIn !== 1 && !(signedIn && signedIn.ok === 1)) quit(1); const hello = db.hello(); if (!hello.setName || hello.isWritablePrimary !== true) quit(1);' >/dev/null
