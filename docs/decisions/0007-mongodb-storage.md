# 0007 — Records in MongoDB, files on a disk or in S3

**Status:** accepted. It replaces [0006](0006-durable-storage.md) for where the records live. 0006 keeps its text.

## Decision

Bridges, connect sessions and uploads in progress are records in MongoDB. The chunks of files stay objects in a blob store: a directory on a volume (`BRIDGE_BLOB_DIR`, the default) or a bucket in S3 (`BRIDGE_BLOB_STORE=s3`). Without `BRIDGE_MONGO_URL` Bridge still keeps everything in the memory of the process, for development, tests and a trial run; it says so in its log. With it, there is no fallback: when MongoDB cannot be reached `/api/health` answers 503 and requests fail, and a server that cannot reach MongoDB at start does not start. Any `BRIDGE_REDIS_*` variable also stops the start, so a deploy that still names Redis does not silently keep bridges in memory.

There is no copy of records out of Redis. The deploy that switches the store on starts empty.

The HTTP API, the format and the rule that the server never holds a key do not change.

## Why

Redis with an append-only file kept records across a restart, and `WAITAOF` was the way a spent view was known to be on disk. A replica set with journalled majority writes gives the same promise with a condition the driver can set on every commit (`w: 'majority', j: true`), and the transaction is the atomic step a Lua script was. Messages are separate documents because a MongoDB document cannot pass 16 MiB, and one bridge may hold many texts.

## How

- **Operations, not objects.** The rules stay pure functions in `server/src/storage/ops.ts`. `MemoryStore` runs one in a turn of the event loop. `MongoStore` runs one inside a transaction on the primary. A lost race is a write conflict: the transaction aborts and the operation is read and applied again. A commit that times out after it may have landed undoes that one spend, so the view is not taken without a token. Six claims of the last view give one success and five `view_limit`.
- **Durability is the commit.** There is no second wait after a successful commit. The server does not start unless `hello` reports a replica set, the server is 7.0 or newer, and a probe write with `w: 'majority', j: true` is acknowledged.
- **A chunk is written to the blob store first and recorded second.** Unchanged from 0006. A crash between the two leaves an object no record names.
- **The bridge shell is small.** Each message is its own document. Auth loads the shell without bodies; a view hydrates them. A text larger than the store can keep in one document is refused.
- **Counters.** Byte totals and the counts of bridges and sessions live in one document, and each bridge has a ledger row of the bytes it contributes. The sweep is what deletes an expired bridge, its messages, its sessions and its ledger in one transaction. A TTL index on the bridge and on the session, an hour past the due time, is only a backstop for a sweep that did not run. It does not delete the ledger, the messages or the files. The next sweep deletes a ledger row by deleting that row and subtracting it, and puts the bridge prefix on the trash list, so the counters match the rows that remain.
- **Deleting.** Unchanged in shape: a prefix is noted in the same transaction that removes the record, the caller tries the objects at once, and the sweep retries. Orphan objects older than the longest bridge life plus an hour are removed on that same sweep, not only at start, and only after the install id matches.
- **Limits** are checked in the transaction, on the counter document, so concurrent creates cannot pass `maxBridges` and concurrent texts cannot pass `BRIDGE_MAX_RECORD_BYTES`. A full disk is `storage_full`, as a full byte budget is.
- **Configuration** (`docker/mongo`, `docker/compose.yaml`): MongoDB 8, pinned by digest, a one-node replica set, authentication, a key file copied to mode 0400, server-side JavaScript off, slow command logging off, the journal on, WiredTiger cache below the memory limit, no port on the host, the `store` network only. The admin user exists to create a `readWrite` user on the `bridge` database and to apply a new bridge password on start. Bridge connects as that user and is not given the admin password or the key file. Passwords are Docker secrets, read inside `mongosh`, not environment values, and not visible in `docker inspect` or in `mongod`'s environment.

## Cost

- **A replica set is mandatory**, even for one machine. A standalone `mongod` cannot confirm a majority write, so Bridge will not use it.
- **A backup is a step backwards in time.** Restoring it brings back views that were spent and bridges that were deleted. Production is not restored from a backup; it starts from an empty database and an empty blob store. A backup must not keep ciphertext longer than a bridge lives unless that is a deliberate choice. DigitalOcean's point-in-time recovery keeps seven days, which is longer than a bridge, so it is not a fit for a copy that must forget.
- **The claim token of a connect session is in MongoDB in the clear** until the second device collects it, at most about 11 minutes. Anyone who can read the database in that window gets a short-lived pass to the ciphertext, not the key.
- **One more service**, and a failure of it takes Bridge down rather than turning it into an empty server.
- **One process still.** Event streams, presence and Nearby stay in the process ([0002](0002-in-process-realtime.md)). Several Bridge processes behind one address are not supported.

## Not verified

AWS S3, `mongodb+srv://` with a certificate, a managed MongoDB service, and a volume that is actually full. The classification of a full-disk error is tested; filling a disk is not.
