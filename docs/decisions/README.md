# Architecture decision records

An architecture decision record (ADR) is one short file per decision that is hard to reverse: what was decided, why, and what it costs. Read them to learn why Bridge is built the way it is, for instance why the records are in MongoDB or why pairing uses ML-KEM, before you propose to change it.

## The records

The records are numbered.

| Record | Decision |
|---|---|
| [0001](0001-in-memory-store.md) | Storage is in memory, one instance (superseded by 0006) |
| [0002](0002-in-process-realtime.md) | Realtime state lives in the process |
| [0003](0003-crypto-protocol.md) | The bridge key stays in the link fragment; pairing is hybrid ECDH and ML-KEM |
| [0004](0004-crypto-only-in-web-src-crypto.md) | The client's cryptography lives only in `web/src/crypto/` |
| [0005](0005-format-v3.md) | Format version 3: an envelope, derived keys, padding, order and four emoji |
| [0006](0006-durable-storage.md) | Durable records outside the process (superseded by 0007) |
| [0007](0007-mongodb-storage.md) | Records in MongoDB, files on a disk or in S3; one process still |

## Adding a record

A new decision of this kind gets the next number. When it replaces an old one, the old record is marked superseded.
