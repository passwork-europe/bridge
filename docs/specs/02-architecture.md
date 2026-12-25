# 02 — Architecture

## Scope

This spec owns where a change belongs. The file-by-file map is [docs/architecture.md](../architecture.md) and is not copied here. Wire types have one declaration. Feature behaviour stays in the feature spec.

## Where a change goes

| Change | Where |
| --- | --- |
| A wire type | `shared/contract.d.ts` only. `server/test/contract.test.ts` fails a second declaration |
| A route, its schema, CSP, static files, SSE, the error handler | `server/src/routes/` and the modules `server/src/app.ts` wires. Do not add a route inside `server/src/app.ts`. `GET /api/health` is already registered there (`12` "Calls the server makes") |
| A bridge, message, file, connect, push or wrong-code rule | `server/src/service.ts` and `server/src/service/` |
| Nearby pairing on the server | `server/src/nearby.ts` |
| Records and blobs | `server/src/storage/` and `server/src/store.ts`. Which engine runs is `09` "Engines" |
| Cryptography in the web client | `web/src/crypto/`, imported as `@/crypto`. See `04` "Cryptography" |
| A screen | `web/src/pages/` or `web/src/components/`, with styles beside the component |
| A multi-step flow | `web/src/hooks/` or `web/src/services/`. A screen may call `@/crypto` and `@/api`; which screens do is [docs/architecture.md](../architecture.md) under "Flows and screens" |
| Interface text | `07` "Interface text" |
| The Apple shell | `11` "The project" |
| The command-line client | `10` "Commands" |

A new dependency is an ADR in `docs/decisions/` before the package is added. The architect skill signs off.

Live updates, presence and Nearby stay in the one server process. That decision is [docs/decisions/0002-in-process-realtime.md](../decisions/0002-in-process-realtime.md). Do not add a second process to share that state. Where records live is `09` "Engines". ADR 0001 is superseded and is not the current design.

## What this spec does not cover

- The narrative map of every file — [docs/architecture.md](../architecture.md)
- Commands — `05` "Commands"

## Open questions

| # | Question | Owner | Answer |
| --- | --- | --- | --- |
| 1 | None that the code leaves open | | |
