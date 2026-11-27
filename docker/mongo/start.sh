#!/bin/bash
# SPDX-License-Identifier: AGPL-3.0-only
# Starts MongoDB 8 as a one-node replica set. Passwords and the key file come from Docker secrets, never from the
# image, the command line, or the process environment mongod inherits. The key file is copied onto tmpfs at mode
# 0400: a bind-mounted secret keeps the host file's mode, and mongod refuses a key file that is group-readable.
# A new bridge password in the secret is applied on every start (updateUser). The admin password is not: see
# docs/self-hosting.md, "Rotating passwords".

set -euo pipefail
umask 077

key_src=${MONGO_KEYFILE_FILE:-/run/secrets/mongo_keyfile}
admin_src=${MONGO_ADMIN_PASSWORD_FILE:-/run/secrets/mongo_admin_password}
bridge_src=${MONGO_BRIDGE_PASSWORD_FILE:-/run/secrets/mongo_bridge_password}
export HOME=/tmp
export MONGO_REPL_HOST=${MONGO_REPL_HOST:-mongo:27017}

if [ ! -s "$key_src" ] || [ ! -s "$admin_src" ] || [ ! -s "$bridge_src" ]; then
  echo "MongoDB secrets are missing: create docker/mongo.keyfile, docker/mongo.admin.password and docker/mongo.bridge.password (see docker/.env.example)" >&2
  exit 1
fi

# Non-empty, and not exported: mongod is not started until these shell variables are gone.
admin_password=$(tr -d '\r\n' < "$admin_src")
bridge_password=$(tr -d '\r\n' < "$bridge_src")
if [ -z "$admin_password" ] || [ -z "$bridge_password" ]; then
  unset admin_password bridge_password
  echo "MongoDB passwords are empty" >&2
  exit 1
fi
unset admin_password bridge_password

rm -f /tmp/mongo.key
cat "$key_src" > /tmp/mongo.key
chmod 0400 /tmp/mongo.key

# MongoDB 8 keeps the journal on and rejects storage.journal.enabled. The init script checks wiredTiger.log.
# quiet and a day-long slow-op threshold: a disk stall must not write command documents (bridge ids, ciphertext,
# a connect claim token) to the container log. Profiling stays off.
cat > /tmp/mongod.conf <<'EOF'
storage:
  dbPath: /data/db
  wiredTiger:
    engineConfig:
      cacheSizeGB: 0.5
systemLog:
  quiet: true
  verbosity: 0
  component:
    command:
      verbosity: 0
net:
  bindIp: 0.0.0.0
  port: 27017
  maxIncomingConnections: 200
operationProfiling:
  mode: off
  slowOpThresholdMs: 86400000
security:
  authorization: enabled
  keyFile: /tmp/mongo.key
  javascriptEnabled: false
replication:
  replSetName: rs0
processManagement:
  fork: false
EOF

mongod --config /tmp/mongod.conf &
pid=$!
trap 'kill -TERM "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true' TERM INT

ready=0
for _ in $(seq 1 60); do
  if (echo >/dev/tcp/127.0.0.1/27017) >/dev/null 2>&1; then
    ready=1
    break
  fi
  if ! kill -0 "$pid" 2>/dev/null; then
    echo "mongod exited before it accepted connections" >&2
    wait "$pid" || true
    exit 1
  fi
  sleep 0.5
done
if [ "$ready" != 1 ]; then
  echo "mongod did not accept connections" >&2
  kill -TERM "$pid" 2>/dev/null || true
  wait "$pid" || true
  exit 1
fi

cat > /tmp/init.js <<'EOF'
const adminFile = process.env.MONGO_ADMIN_PASSWORD_FILE || '/run/secrets/mongo_admin_password';
const bridgeFile = process.env.MONGO_BRIDGE_PASSWORD_FILE || '/run/secrets/mongo_bridge_password';
const adminPassword = fs.readFileSync(adminFile, 'utf8').replace(/[\r\n]+$/g, '');
const bridgePassword = fs.readFileSync(bridgeFile, 'utf8').replace(/[\r\n]+$/g, '');
const host = process.env.MONGO_REPL_HOST || 'mongo:27017';
if (!adminPassword || !bridgePassword) {
  print('MongoDB passwords are missing');
  quit(1);
}

function waitPrimary() {
  for (let i = 0; i < 90; i += 1) {
    try {
      const hello = db.adminCommand({ hello: 1 });
      if (hello.isWritablePrimary === true) return;
    } catch (error) {
      // the set is still electing, or the shell is reconnecting after initiate
    }
    sleep(500);
  }
  print('MongoDB replica set has no primary');
  quit(1);
}

const admin = db.getSiblingDB('admin');
let authed = false;
try {
  const result = admin.auth('admin', adminPassword);
  authed = result === 1 || (result && result.ok === 1);
} catch (error) {
  authed = false;
}

if (!authed) {
  let open = false;
  try {
    db.adminCommand({ hello: 1 });
    open = true;
  } catch (error) {
    open = false;
  }
  if (!open) {
    print('MongoDB admin authentication failed');
    quit(1);
  }
  try {
    admin.runCommand({ replSetGetStatus: 1 });
  } catch (error) {
    if (error.code === 94 || error.codeName === 'NotYetInitialized') {
      const initiated = rs.initiate({ _id: 'rs0', members: [{ _id: 0, host: host }] });
      if (!initiated.ok) {
        print('MongoDB replica set did not initiate');
        quit(1);
      }
    } else if (error.code !== 23 && error.codeName !== 'AlreadyInitialized') {
      throw error;
    }
  }
  waitPrimary();
  try {
    admin.createUser({ user: 'admin', pwd: adminPassword, roles: [{ role: 'root', db: 'admin' }] });
  } catch (error) {
    if (error.code !== 11000 && error.code !== 51003) throw error;
  }
  const signedIn = admin.auth('admin', adminPassword);
  if (signedIn !== 1 && !(signedIn && signedIn.ok === 1)) {
    print('MongoDB admin authentication failed');
    quit(1);
  }
} else {
  waitPrimary();
}

const bridge = db.getSiblingDB('bridge');
const bridgeRoles = [{ role: 'readWrite', db: 'bridge' }];
if (bridge.getUser('bridge') === null) {
  bridge.createUser({ user: 'bridge', pwd: bridgePassword, roles: bridgeRoles });
} else {
  bridge.updateUser('bridge', { pwd: bridgePassword, roles: bridgeRoles });
}
const status = admin.runCommand({ serverStatus: 1 });
if (!status.wiredTiger || !status.wiredTiger.log) {
  print('MongoDB journal is not active');
  quit(1);
}
// The localhost exception ends once a user exists. It cannot be switched off by setParameter.
EOF

if ! mongosh --quiet --norc --host 127.0.0.1 --file /tmp/init.js; then
  echo "MongoDB did not finish replica set setup" >&2
  rm -f /tmp/init.js
  kill -TERM "$pid" 2>/dev/null || true
  wait "$pid" || true
  exit 1
fi
rm -f /tmp/init.js
# A new connection has no credentials. A read must fail: the localhost exception is closed.
if mongosh --quiet --norc --host 127.0.0.1 --eval 'const result = db.getSiblingDB("bridge").runCommand({ listCollections: 1, nameOnly: true }); if (result.ok === 1) quit(0); quit(1)' >/dev/null 2>&1; then
  echo "MongoDB still accepts an unauthenticated read" >&2
  kill -TERM "$pid" 2>/dev/null || true
  wait "$pid" || true
  exit 1
fi

wait "$pid"
