# 0001 — Storage is in memory, one instance

This record explains why Bridge kept bridges, connect sessions and uploads in the memory of one server instance, what that cost, and what moving away from it would need.

**Status:** superseded by [ADR 0006](0006-durable-storage.md); the text below is as it was written.

## Decision

Bridges, connect sessions and uploads are kept in memory by `MemoryStore` (`server/src/store.ts`). The server is deployed as a single instance. A restart drops open bridges.

## Why

Bridges are short-lived by design: they expire after a time to live and a number of views, and the server holds only ciphertext. Nothing is worth keeping after it expires, and not writing ciphertext to disk is one less thing to lose or leak. Limits (bytes in use, bridges, messages, connect sessions) are counted in the process.

## Cost

- Every deploy restarts the container and open bridges are gone ([the self-hosting guide](../self-hosting.md)).
- The server cannot run as several instances behind one address, and it does not scale horizontally.

## Way out

`BridgeStore` (`server/src/store.ts`) is where the process keeps its state, and it is **not yet a port another backend could implement**:

- It hands out the stored `Bridge` and `ConnectSession` objects themselves, and the services change them in place (views, messages, uploads, a session's status) without telling the store; only `charge` and `putSession` are calls.
- A database store would have to see every change, so it needs operation-shaped methods first (spend a view, add a message, reserve and complete an upload, advance a session) that are atomic, and the services rewritten against them.
- That is a redesign of the service layer, not a new class behind this interface, and it is deliberately not done: one instance is the decision, and an interface that promised more than it keeps would mislead the next reader.

What the interface does guarantee is that a lookup does not change anything: `getBridge` and `findSessionByCode` are queries, and expiry is applied by the services (a bridge past its time is refused as `expired` until `sweep` takes it down, which also tells the people watching it).

Several instances would also need the realtime state moved out of the process (event streams, presence, Nearby: [ADR 0002](0002-in-process-realtime.md)).
