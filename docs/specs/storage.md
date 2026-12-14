# Storage

This spec says where the Bridge server keeps bridges, connect sessions and file chunks, and what it owes the people who use it: records in MongoDB, file bytes on a disk or in S3, and every live bridge kept across a restart. It concerns the server only.

- Decision: [ADR 0007](../decisions/0007-mongodb-storage.md).
- Code: `server/src/store.ts`, `server/src/storage/`, `server/src/service/`.

## 1. Purpose and scope

A restart of Bridge or of MongoDB keeps every bridge that has not reached its expiry or been deleted. File bytes are outside the process. The API, the format and the zero-knowledge rule do not change.

Out of scope:

- event streams, presence, Nearby, wrong-code budgets and rate limits (in the process, ADR 0002);
- several Bridge processes (unsupported).

## 2. Surfaces

Server only, in three setups:

| Setup | Where it is used |
|---|---|
| Memory (no `BRIDGE_MONGO_URL`) | development, tests |
| MongoDB and disk | the default of `docker/compose.yaml` |
| MongoDB and S3 | — |

## 3. Requirements

### Where bytes go

- **STORAGE-BYTES-01.** MongoDB must hold records only: a small bridge shell (ids, times, mode, view counter, token hashes, uploads in progress, push subscriptions, byte total), each message in its own document, and connect sessions. It must hold no chunk of a file. Auth reads the shell and metadata without loading text bodies. No document reaches 16 MiB at the product limits (a text is at most `BRIDGE_MAX_BODY_BYTES`, the shell holds no bodies). A connect session holds the guest's claim token in the clear until the one-shot poll, because the guest must receive it; the bridge record holds only the hash. The session document is deleted on delivery.
- **STORAGE-BYTES-02.** A chunk must be one object at `bridges/{bridgeId}/uploads/{uploadId}/{index}` for an open upload and for a finished file (the message names that upload as `blobId`). An older layout kept finished files under `bridges/{bridgeId}/files/{messageId}/{index}` and is still read and deleted. The process must hold at most the chunks of the requests in flight.
- **STORAGE-BYTES-03.** A chunk must be written to the blob store before the record that names it is written. Finishing an upload must not move chunks: the message record points at the upload's objects.
- **STORAGE-BYTES-04.** The budget (`BRIDGE_MAX_STORAGE_BYTES`) must count bytes in the blob store and the ciphertext of texts in MongoDB. Texts are also capped per bridge (`BRIDGE_MAX_BRIDGE_TEXT_BYTES`) and over the records (`BRIDGE_MAX_RECORD_BYTES`). Counters change in the same transaction as the record.

### Atomicity

- **STORAGE-ATOMIC-01.** Every change to a bridge or a session must be one store operation (`BridgeOp`, `SessionOp`); the services must not edit what they read.
- **STORAGE-ATOMIC-02.** Six concurrent claims of a bridge with one view left must give one success and five `view_limit`, and the counter must stay 1.
- **STORAGE-ATOMIC-03.** Of two completions of one connect session one must succeed and one `conflict`, and one view must be spent. Of two devices that type one code at once, one must be let in. Of two polls for the result, one must get it.
- **STORAGE-ATOMIC-04.** A refused operation must change nothing. A retried transaction must not apply the same spend twice.

### Durability

- **STORAGE-DURABLE-01.** After a restart of Bridge, a bridge, its text, its file, an unexpired connect session and the claim tokens issued before must be there, and a half-finished upload must be able to take the missing chunks.
- **STORAGE-DURABLE-02.** The same must hold after a restart of MongoDB 7 or newer (Compose: 8.0), which must be a replica set. Every write uses `w: 'majority', j: true`, and reads use the primary. The server must refuse to start when `hello` has no set name, the server is older than 7.0, or a probe write with that concern is not acknowledged. A claim whose acknowledgement fails is not spent (the transaction aborts, or the spend is undone). A deletion has already removed the record when the acknowledgement fails after the commit.
- **STORAGE-DURABLE-03.** Bridge must not serve an empty store in place of one it cannot reach: `/api/health` must answer 503 `{ ok: false }`, requests that need the store must answer 503, and the server must not start when it cannot open MongoDB or the blob store.
- **STORAGE-DURABLE-04.** A write that MongoDB refuses because the disk is full must be answered `storage_full`.

### Time to live and removal

- **STORAGE-TTL-01.** The lifetimes must be as before: a bridge until `expiresAtMs` or its owner's deletion, an upload an hour from its creation, a connect session ten minutes past its code.
- **STORAGE-TTL-02.** The sweep (every 30 seconds) must remove expired records and, in the same step, note the blob prefixes they held; the objects must be deleted after, and a delete that fails must be retried by the next sweep. A removal must be answered as done once the record is gone.
- **STORAGE-TTL-03.** Before the first request the server must run the sweep and retry the trash. An install id shared by MongoDB and the blob store must match. When both are empty it is written to both. When only one has it and neither holds a bridge (a first start cut short), it is copied to the other. Any other mismatch must refuse to start and must delete nothing. Orphan blob prefixes whose bridge has no record are deleted only when their newest object is older than `BRIDGE_MAX_TTL_SECONDS` plus one hour, at start and on the same 30 second sweep. A server stopped longer than a bridge's TTL must have no trace of it after start.
- **STORAGE-TTL-04.** Deleting a message must delete its objects; deleting a bridge must delete its prefix; an abandoned upload must lose its record and objects after an hour. Removal must be idempotent.
- **STORAGE-TTL-05.** Bridge and session documents carry a TTL an hour past the moment they are due, later than the sweep. The TTL does not delete messages, the byte ledger or files. The next sweep subtracts a ledger row only by deleting that row, in batches of 100 (all of them at startup, a bounded number on each 30-second tick), and queues the bridge prefix, so the counters match the records that remain and the files do not wait for the next process start. A `caps` row whose count is zero is deleted. If the TTL removed a session document first, removing the bridge subtracts `caps.n`, and `sessionCount` is not left above the sessions that remain. Repair sets `sessionCount` to the number of live sessions.

### Limits

- **STORAGE-LIMIT-01.** Bridges (50 000), messages on one bridge (1000), open uploads per side (4), body size, file size, sessions (10 000, 30 per bridge) and the total bytes must be enforced in the operation before the write. A chunk that would pass the cap must be refused and its object not kept; a refused replacement of a recorded chunk must leave the old chunk, or, when the store refused after the object was written, forget the chunk.
- **STORAGE-LIMIT-02.** Filling the budget must give `storage_full` and leave the stored bridges readable and the process up. Concurrent creates must not pass `maxBridges`, and concurrent texts must not pass `BRIDGE_MAX_RECORD_BYTES`.

### Security

- **STORAGE-SEC-01.** The blob directory must be readable by the service user only (mode 0700, files 0600); the server must refuse to start on one that others can read. A key must be built from ids and indexes only (`[A-Za-z0-9_-]` parts).
- **STORAGE-SEC-02.** MongoDB must require a password for the Bridge user, must not be published, and must not be reachable from the public network; the connection must use TLS (`tls=true` and `BRIDGE_MONGO_TLS_CA_FILE`) when it leaves the machine. The password must not be in the image, the logs, `docker inspect`, an address, or `mongod`'s environment. Passwords are read from files inside `mongosh`. The Bridge user is `readWrite` on the `bridge` database only. Restarting MongoDB applies a new bridge password (`updateUser`). The admin password is changed in the database before its file is replaced. The key file and the admin password are mode 0400, owned by uid 999, and are not mounted into Bridge. Slow command logging is off.
- **STORAGE-SEC-03.** S3 credentials must come from the environment or the platform's role, never from the image, a log or a URL.
- **STORAGE-SEC-04.** Logs must hold no ciphertext, token or bridge id beyond what they held before, and no MongoDB password. A connect claim token held until delivery must not appear in MongoDB's slow-command log. Errors logged by the process are scrubbed with `config.secrets`.
- **STORAGE-SEC-05.** No versioning or backup of the disk, the MongoDB volume or the bucket may keep ciphertext longer than a bridge lives, unless the operator decides so. Restoring a backup brings spent views and deleted bridges back; a production database is not restored from one.
- **STORAGE-SEC-06.** Nothing may encrypt the ciphertext under a server key; the server must never hold a key.

## 4. Tests

The requirement ids in this table leave out the `STORAGE-` prefix.

| Requirement | Test |
|---|---|
| ATOMIC-01…04, BYTES-01…04, LIMIT, TTL-01…04 | `server/test/support/storageSuite.ts`, run by `storage.memory.test.ts`, `storage.mongo.test.ts` (MongoDB and disk), `storage.s3.test.ts` (stand-in) and `storage.minio.test.ts` (MinIO when `MINIO_ENDPOINT` is set); `ops.test.ts` for the rules |
| DURABLE-01, DURABLE-02 | `storageSuite.ts` ("across a restart"), `storage.mongo.test.ts` (mongod stopped, started, and killed with SIGKILL; a spent view and a deletion stay) |
| DURABLE-03, DURABLE-04 | `storage.mongo.test.ts` (standalone mongod), `storageConfig.test.ts` (password not in the error), `errorHandler.test.ts` (not primary, out of disk) |
| LIMIT races, BYTES-01 size | `storage.mongo.test.ts` |
| SEC-01 | `diskBlobs.test.ts` |
| SEC-02 (Compose) | checked by `docker compose config` and the container health check |
| TTL-05 | `storage.mongo.test.ts` (a bridge document removed the way the TTL index removes it; counters and files follow on the sweep) |

## 5. Not verified

- AWS S3 itself (MinIO and a stand-in are), `mongodb+srv://` with a real certificate, a managed MongoDB (including DigitalOcean), and a disk that is actually full (the error is classified, not provoked).
- The S3 lifecycle rule is documentation, not code; nothing checks that an operator set it.
- The production deploy script has not been run against a live host.
