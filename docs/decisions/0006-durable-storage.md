# 0006 — Records in Redis, files on a disk or in S3

**Status:** superseded by [0007](0007-mongodb-storage.md) for where the records live. It replaced [0001](0001-in-memory-store.md). The text below is as it was written.

## Decision

Bridges, connect sessions and uploads in progress are records in Redis. The chunks of files (4 MiB each) are objects in a blob store: a directory on a volume (`BRIDGE_BLOB_DIR`, the default) or a bucket in S3 (`BRIDGE_BLOB_STORE=s3`). Without `BRIDGE_REDIS_URL` Bridge still keeps everything in the memory of the process, as before, for development, tests and a trial run; it says so in its log. With it, there is no fallback: when Redis cannot be reached `/api/health` answers 503 and requests fail, and a server that cannot reach Redis at start does not start.

The HTTP API, the format and the rule that the server never holds a key do not change. Nothing encrypts the ciphertext a second time under a server key.

## Why

A restart deleted every bridge: a deploy, an OOM kill, a crash. Bridges live up to three days, a deploy does not wait for that. And the ciphertext of files was Node buffers inside a container with a 3 GiB cap and no swap: the kernel killed the process when they filled it, and the kill took every other bridge too. Redis with its append-only file keeps the records over a restart of either side; the files leave the process, so filling the budget now refuses new writes with `storage_full` and leaves the bridges that are stored.

## How

- **Operations, not objects.** `BridgeStore` (`server/src/store.ts`) no longer hands out objects to edit. Each change is an operation the store performs atomically: spend a view, add a message, remove a message, announce an upload, record a chunk, finish an upload, advance a connect session, take a bridge down (`server/src/storage/ops.ts`). The rules are pure functions over a snapshot, run by both stores. `MemoryStore` runs one in a turn of the event loop. `RedisStore` reads a record, applies the rule and writes with a Lua script that does so only when the record's version is still the one it read, and otherwise reads again and repeats. The script also moves the byte total, the index of expiry times and the trash in the same step. Six claims of the last view give one success and five `view_limit` on both.
- **A chunk is written to the blob store first and recorded in Redis second.** A crash between the two leaves an object no record names, never a record without bytes. Finishing an upload does not move chunks: the file message names the upload id (`blobId`); objects stay under `uploads/{uploadId}/`. An older layout under `files/{messageId}/` is still read and deleted.
- **The bridge shell is small.** Message metadata and text bodies live in separate Redis keys, so a claim or a chunk write does not rewrite every ciphertext. Auth loads the shell without bodies; a view hydrates them.
- **Deleting.** A removal that frees objects writes their prefix to a trash set in the same step that removes the record. The caller tries to delete the prefix at once; a failure (the bucket is away) or a crash leaves the prefix in the trash, and the sweep, every 30 seconds, tries again. The client is never told a removal failed that the record has already done. At start, before the first request, the server sweeps and retries the trash. An install id shared by Redis and the blob store must match; orphan prefixes without a bridge record are deleted only when their newest object is older than the longest bridge life plus an hour.
- **Durable answers.** After spending a view, finishing a connect session, or deleting a bridge or message, Bridge waits for Redis `WAITAOF` before answering success, so a crash of Redis within the `everysec` window cannot undo that answer. The server does not start unless that wait succeeds once, which requires the append-only file. A claim whose wait fails is undone before the error is returned, so the view is not spent without a token. A deletion has already removed the record.
- **Time to live.** Unchanged: the sweep removes bridges at `expiresAtMs`, uploads after an hour, connect sessions ten minutes after their code. Each Redis record also has a TTL an hour past its due time (a backstop that a clock of Redis a few minutes off cannot turn into a lost bridge). In S3 a lifecycle rule on the prefix is the second backstop (docs/self-hosting.md); a disk has the start-up sweep.
- **Limits** are checked in the operation, before the write: the total bytes in a counter next to the records, bridges, messages, open uploads, sessions. When Redis is full (`maxmemory` with `noeviction`) a write fails and the answer is `storage_full`.
- **Configuration** of Redis (docker/redis): Redis 8, append-only file with `appendfsync everysec` on a volume, `noeviction`, ACL user `bridge` (default off), password from a Docker secret, internal Compose network only, not published on a port.

## Cost

- **Two stores of ciphertext to protect and to wipe.** The disk volume and the Redis volume are readable by the service user only; Redis needs its password and a private network or TLS (`rediss://`); backups and versioning of either must not keep ciphertext longer than a bridge lives (the defaults here keep none). A restart no longer wipes anything; expiry and deletion do. See the threat model.
- **The claim token of a connect session is in Redis in the clear** until the second device collects it, at most about 11 minutes, as it was in memory. It is a short-lived credential for a bridge whose key it does not carry: anyone who can read Redis in that window gets access to the ciphertext, not the key.
- **One more service to run**, and a failure of it takes Bridge down (health not ok) rather than turning it into an empty server.
- **A busy bridge repeats an operation** when two requests meet on it; 64 tries, then 429.
- **A view still loads every text body** when the page asks for the bridge; the shell stays small on writes. Per-bridge and Redis text budgets (`BRIDGE_MAX_BRIDGE_TEXT_BYTES`, `BRIDGE_MAX_REDIS_BYTES`) cap growth.

## What stays as it was

Realtime state (event streams, presence, Nearby, wrong-code budgets, rate limits, the sweep timer) stays in the process ([0002](0002-in-process-realtime.md)): **run exactly one Bridge process.** A shared Redis and S3 make the records and the files shareable and do not make the streams shared. There is no migration of bridges that exist in a running process: the deploy that switches this on starts empty, and is the last restart that deletes bridges.

## Not verified

Run against a real Redis 7.0 and an S3-compatible stand-in written for the tests, not against AWS S3 or another platform's S3; the stand-in checks the protocol, not signatures or access rules. Redis TLS (`rediss://`) is configured the way ioredis documents and has no test. Not tried: Redis Cluster (the scripts name keys of several slots), Redis below 6.2 (`SET ... EXAT`), a Redis restart under heavy load.

## Known limits

- A session whose Redis key expired through the backstop (server down for over an hour) can leave stale members in the per-bridge session index until the bridge expires.
- A crash between `issueClaim` and `finishComplete` leaves a connect session in `completing` until it expires.
- Two Bridge processes on one Redis, or two instances sharing a blob namespace, are unsupported; a mismatched install id refuses to start instead of wiping files.
- `AccessDenied` from S3 is still a 500; a missing bucket still reads as a missing file.
