# 0006 — Durable records outside the process

This short record points to where the decision on durable records now lives.

**Status:** superseded by [ADR 0007](0007-mongodb-storage.md). It replaced [ADR 0001](0001-in-memory-store.md). The earlier text of this record has been removed.

## Decision

Records that outlive the process, and file chunks on a disk or in S3, are decided in [ADR 0007](0007-mongodb-storage.md).
