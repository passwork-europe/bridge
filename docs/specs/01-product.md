# 01 — Product

## Scope

This spec owns what Passwork Bridge is, who uses it, and the limits an agent must not invent. It does not own screen behaviour (the feature spec for that feature), storage engines (`09` "Engines"), or the HTTP catalogue ([docs/api.md](../api.md)).

Descriptive: this is how the code works today. A gap the team accepts is in `docs/specs/known-defects.md`.

## What Bridge is

Bridge shares a password, a secret, a file or a private chat once, between devices, without the server learning the contents. The browser makes a link key of `KEY_BYTES` (`web/src/crypto/labels.ts`) and puts that encoding in the share link's fragment (`/b/<id>#<key>`). A browser does not send the fragment to the server. The key is imported with `importHkdfKey` in `web/src/crypto/primitives.ts`, so it can only derive other keys. It is not an AES-256-GCM key and it does not seal. The AES-256-GCM keys for a text and for each file are derived from it. When a second device joins, that same link key is sent only as the plaintext inside the wrapped key, which is AES-GCM ciphertext (`web/src/crypto/exchange.ts`). Layouts are in [docs/format.md](../format.md). The server keeps ciphertext. There are no accounts.

Two modes exist. `secret` lets the recipient read. `chat` is two-way. A second device joins with a six-letter code or over Nearby on the same network. Both are a hybrid ECDH P-256 and ML-KEM-768 exchange. The four emoji both screens show are described in `web/src/lib/nearby.ts`.

Actors:

| Actor | Who |
| --- | --- |
| Owner | The device that created the bridge and holds the owner token |
| Guest | A device that spends a view and holds a claim token |
| Operator | Whoever runs a server, including the public site and a self-hosted copy |

The public site and the landing page are named in [README.md](../../README.md). This spec does not copy those URLs.

## Limits

The client offers the TTL and view choices in `web/src/lib/format.ts` (`TTL_OPTIONS`, `VIEW_OPTIONS`). The server clamps TTL, views and file size in `loadConfig` in `server/src/config.ts`. Defaults below are the literals in those files. An environment variable can override a server default. Do not describe a 7-day choice or a view count above the server default: the code does not offer them.

```values
server/src/config.ts | 'BRIDGE_MIN_TTL_SECONDS', 60 | 60
server/src/config.ts | 'BRIDGE_MAX_TTL_SECONDS', 3 * 24 * 3600 | 259200
server/src/config.ts | 'BRIDGE_MAX_VIEWS', 10 | 10
server/src/config.ts | 'BRIDGE_MAX_FILE_BYTES', 100 * MiB | 100 MiB
server/src/config.ts | 'BRIDGE_CONNECT_CODE_TTL_SECONDS', 60 | 60
server/src/config.ts | 'BRIDGE_MAX_STORAGE_BYTES', 2048 * MiB | 2 GiB
web/src/lib/format.ts | MAX_FILE_BYTES = 100 * 1024 * 1024
web/src/lib/format.ts | MAX_TEXT_BYTES = 50 * 1024 | 50 KB
server/src/service/limits.ts | MAX_MESSAGES_PER_BRIDGE = 1000 | 1000
web/src/lib/format.ts | VIEW_OPTIONS = [1, 2, 3, 5, 10]
web/src/lib/format.ts | value: 259_200
web/src/lib/format.ts | { value: 600, get label() { return t('format.ttl10min'); } }
web/src/lib/format.ts | { value: 3600, get label() { return t('format.ttl1hour'); } }
web/src/lib/format.ts | { value: 86_400, get label() { return t('format.ttl1day'); } }
web/src/crypto/labels.ts | export const KEY_BITS = 256
web/src/crypto/labels.ts | export const CHUNK_OVERHEAD
server/src/config.ts | export const CHUNK_BYTES = 4 * MiB | 4 MiB
server/src/config.ts | export const CHUNK_OVERHEAD = 19
server/src/config.ts | 'BRIDGE_MAX_BRIDGES', 50_000 | 50000
server/src/config.ts | 'BRIDGE_MAX_BODY_BYTES', 256 * 1024 | 256 KiB
server/src/config.ts | 'BRIDGE_MAX_BRIDGE_TEXT_BYTES', 64 * MiB
server/src/config.ts | 'BRIDGE_MAX_RECORD_BYTES', 256 * MiB | 256 MiB
server/src/config.ts | export const FILE_HEADER_MAX_CHARS = 5519
server/src/service/limits.ts | export const MAX_OPEN_UPLOADS = 4
server/src/service/connect.ts | const MAX_CONNECT_SESSIONS = 10_000
server/src/service/connect.ts | const MAX_CONNECT_SESSIONS_PER_BRIDGE = 30
server/src/config.ts | 'BRIDGE_RATE_LIMIT_PER_MINUTE', 120 | 120
server/src/config.ts | 'BRIDGE_CREATE_RATE_LIMIT_PER_MINUTE', 30 | 30
server/src/config.ts | 'BRIDGE_CHUNK_RATE_LIMIT_PER_MINUTE', 600 | 600
server/src/routes/connect.ts | rateLimit: { max: 20, timeWindow: '1 minute' }
server/src/streamRoutes.ts | export const MAX_STREAMS_PER_BRIDGE = 16
server/src/streamRoutes.ts | export const MAX_STREAMS_PER_IP = 64
server/src/eventStream.ts | export const MAX_BACKLOG_BYTES = 1024 * 1024
server/src/service/limits.ts | export const MAX_PUSH_PER_BRIDGE = 8
server/src/nearby.ts | export const ROOM_MAX = 32
server/src/nearby.ts | export const NEARBY_MAX_DEVICES = 10_000
server/src/nearby.ts | export const OFFERS_PER_DEVICE = 3
server/src/nearby.ts | export const SLEEPERS_PER_ROOM = 8
server/src/nearby.ts | export const PUSH_PAIR_COOLDOWN_MS = 60 * 1000
server/src/nearby.ts | export const PUSH_PER_HOUR = 6
```

File bytes are cut into chunks of `CHUNK_BYTES`. Text length on the client is `MAX_TEXT_BYTES` in `web/src/lib/format.ts`.

## What this spec does not cover

- Where records and blobs are stored — `09` "Engines"
- Per-screen states — the feature spec in `docs/specs/`
- Pipeline effects — `13` "What a push does"

## Open questions

| # | Question | Owner | Answer |
| --- | --- | --- | --- |
| 1 | Which territories the public App Store listing enables | The person who publishes the Apple app | Not in this repository |
