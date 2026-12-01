# 0002 — Realtime state lives in the process

**Status:** accepted.

## Decision

Live updates use Server-Sent Events. `EventHub` (`events.ts`) delivers events to the streams open on a bridge, `Presence` (`presence.ts`) tracks which side has a page open, and `NearbyHub` (`nearby.ts`) groups devices by public network address and runs offers. All of it is in the memory of the one server process.

## Why

It matches the store ([0001](0001-in-memory-store.md)): a bridge and the pages watching it are in the same place, so there is nothing to synchronise. SSE needs no extra protocol or broker, and the client reads it with `fetch` and an `Authorization` header, so no token is put in a URL.

## Cost

- A restart closes every stream and drops presence and open Nearby offers; clients reconnect.
- The client does not fetch a snapshot after a reconnect, so an event sent in the gap can be missed until the bridge is loaded again.
- Several instances would each see only their own pages and devices.

## Way out

Several instances need a shared bus for events and a shared state for presence and Nearby on top of a shared store. Until then the deployment stays single-instance.
