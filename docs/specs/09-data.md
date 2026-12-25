# 09 — Data

## Scope

This spec owns which storage engine runs. Record and blob rules, requirement by requirement, stay in [docs/specs/storage.md](storage.md). This spec does not copy those requirements.

## Engines

| Setup | When |
| --- | --- |
| Memory (`server/src/store.ts`, `MemoryStore`) | `BRIDGE_MONGO_URL` is unset. Development without that variable uses this. Storage tests are `14` "Runners" |
| MongoDB and disk | `BRIDGE_MONGO_URL` is set and blobs are not S3. The default of `docker/compose.yaml` |
| MongoDB and S3 | `BRIDGE_MONGO_URL` is set and the S3 settings in `loadConfig` are set |

The choice is made in `server/src/storage/open.ts`. File bytes are STORAGE-BYTES-01. Live updates, presence and Nearby are `02` "Where a change goes".

A restart keeps bridges that have not expired when MongoDB is the engine. A memory engine loses them when the process stops. Do not describe the public site as memory-only.

## What this spec does not cover

- Requirement numbers `STORAGE-*` — [docs/specs/storage.md](storage.md)
- Migrations of a byte layout — [docs/format.md](../format.md)

## Open questions

| # | Question | Owner | Answer |
| --- | --- | --- | --- |
| 1 | Which engine the public App Platform app is configured with | Whoever holds that app | Not in this repository. The image supports Mongo when `BRIDGE_MONGO_URL` is set |
