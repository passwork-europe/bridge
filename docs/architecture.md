# Architecture

Bridge is one Node process that serves a built web app and a small JSON API. This page says where things are in the code and how they fit, for contributors who need to find or move a responsibility.

The wire format is in [the API reference](api.md), the cryptography in [the encryption notice](encryption.md) and [the post-quantum key exchange](post-quantum.md), the threats in [the threat model](threat-model.md), and the reasons behind the big decisions in [the decision records](decisions/README.md).

## Parts

| Part | Where | Job |
|---|---|---|
| Shared contract | `shared/contract.d.ts` | The API types that cross the wire (roles, messages, bridge view, presence, events). They are declared only in this file. |
| Server | `server/src/` | Fastify composed in `app.ts`; routes and JSON schemas in `routes/`, headers and CSP in `headers.ts`, static files and the page in `pages.ts`, event streams in `streamRoutes.ts` and `eventStream.ts`, the error handler in `errorHandler.ts`; the rules in `service.ts` and `service/` (one file per capability); Nearby (`nearby.ts`); storage (`store.ts`). |
| Web client | `web/src/` | React app: the screens, the crypto, the transports. Everything secret happens here. |
| Apple apps | `apps/apple/` | One Xcode project for iPhone, iPad and Mac. It wraps the web build (`sync-web.mjs` copies it in); no cryptography of its own. |

```mermaid
flowchart LR
  contract["Shared contract: shared/contract.d.ts"]
  server["Server: server/src/"]
  web["Web client: web/src/"]
  apple["Apple apps: apps/apple/"]
  contract -- "imported by" --> server
  contract -- "imported by" --> web
  server -- "serves the built web app" --> web
  web -- "JSON API and event streams" --> server
  apple -- "wraps the web build" --> web
```

## Server

### Composition

`app.ts` is the composition root: it builds the Fastify instance and wires these parts:

| File | What it does |
|---|---|
| `routes/bridges.ts`, `routes/connect.ts`, `routes/nearby.ts` | The routes with their JSON schemas and the octet-stream parser for file chunks. |
| `routes/reports.ts` | The Content-Security-Policy reports. |
| `originGuard.ts` | The API refuses requests a browser marks as coming from another site. |
| `lastResort.ts` | The handlers of a fault nothing else caught. |
| `headers.ts` | Security headers and CSP. |
| `pages.ts` | The static `web/dist`, the page and the universal-links file. |
| `streamRoutes.ts` | The Server-Sent Events routes; the budget of the streams is here too. |
| `eventStream.ts` | The streams. |
| `errorHandler.ts` | The error handler. |

### Rules

`service.ts` (`BridgeService`) is the facade the routes call. The rules are split by capability in `service/`, over a shared `context.ts`:

- `bridges.ts`: create, look up, claims and views;
- `messages.ts`;
- `files.ts`: uploads and chunks;
- `connect.ts`: connect codes;
- `pushHub.ts`;
- `guessBudget.ts`: wrong-code limits.

Nothing else touches the store. Times are epoch milliseconds inside; ISO text is made at the edge (`time.ts`).

```mermaid
flowchart LR
  app["app.ts"] -- "wires" --> routes["routes/"]
  routes -- "call" --> service["service.ts and service/"]
  service -- "the only code that touches it" --> store["BridgeStore: store.ts"]
```

### Storage

- `store.ts` defines `BridgeStore` (operation-shaped, atomic methods over snapshots) and `MemoryStore`.
- `storage/` holds the rules as pure operations (`ops.ts`), `MongoStore` (records, one transaction per change), and the blob stores for file chunks: `DiskBlobs`, `S3Blobs`, `MemoryBlobs`.
- `storage/open.ts` opens what the configuration asks for.

See [ADR 0007](decisions/0007-mongodb-storage.md) and [the storage spec](specs/storage.md).

### Realtime state and helpers

- `events.ts` (`EventHub`), `presence.ts` (`Presence`) and `nearby.ts` (`NearbyHub`) keep realtime state inside the process. See [ADR 0002](decisions/0002-in-process-realtime.md).
- `ids.ts` makes ids and tokens and hashes tokens (SHA-256, compared in constant time).
- `exchangeKeys.ts` checks the size and form of the keys of the pairing exchange.
- `push.ts` sends APNs notifications when configured.
- `config.ts` reads the environment.
- `errors.ts` holds the error codes.

## Web client

### Transport

`api/` is the `Transport` contract and its implementations:

- `types.ts` declares `BridgeApi`, `ConnectApi`, `NearbyApi` and `PushApi`; calls take small argument objects.
- `http.ts` talks to the server and checks every answer and event against `schemas.ts` (valibot).
- `memory.ts` is used by tests.
- `sse.ts` reads event streams with `fetch` and an `Authorization` header.

`test/conformance.test.ts` runs one behaviour suite against `memory.ts` and against `http.ts` over the real server app, so the two cannot drift apart.

### Platform

`platform/` is what differs between where the client runs (a website, or another build that supplies its own platform): how pages are addressed, where the key rides in a link, how a file is saved. Vite resolves `@platform` (for example to `browser.ts`) like `@transport`; no other code asks which build it is.

### Cryptography

`crypto/` is all of the client's cryptography, and nothing else is:

- `index.ts` is the one public entry; everything else imports `@/crypto`.
- `labels.ts` holds every label, version and length of the formats.
- `primitives.ts` is the only file that calls Web Crypto.

These build on them:

- `envelope.ts` and `padding.ts`: the byte layouts of [the data format](format.md), pure;
- `subkeys.ts`: the keys derived from the link key;
- `bridgeKey.ts`;
- `messages.ts`: texts, file headers, deletion marks;
- `fileChunks.ts`;
- `sequence.ts`: the numbers of this page's messages and the check of a list for holes;
- `exchange.ts`: the hybrid ECDH P-256 and ML-KEM-768 exchange;
- `pairing.ts`: the commitment to the owner's key and the indexes of the four emoji;
- `random.ts` and `base64url.ts`.

Outside the folder, ESLint forbids `crypto.subtle`, `crypto.getRandomValues`, `Math.random` (but for animation, retry jitter), `@noble/*`, `node:crypto` and imports past the entry ([ADR 0004](decisions/0004-crypto-only-in-web-src-crypto.md)).

`server/src/exchangeKeys.ts` writes the same lengths, version byte and commit labels for the server's checks; `web/test/labels.test.ts` compares the two.

### The link key in the tab

A page that has opened a bridge keeps its link key in the tab's `sessionStorage` (`lib/storage.ts`) and takes it out of the address bar (`platform.hideKeyInAddress`, called by `BridgePage` once the share screen is closed). The trade-off is in [the threat model](threat-model.md), "The link key in the address bar".

### Helpers and Nearby state machines

- `lib/` has the cutting of files into chunks and the putting back (`files.ts`), the emoji table and device names (`nearby.ts`), links, storage and small helpers.
- `nearbyGuest.ts` and `nearbyOwner.ts` are the two sides of a Nearby hand-over as pure state machines: `step(state, input)` returns the next state and the effects to run. `test/nearbyGuest.test.ts` and `test/nearbyOwner.test.ts` walk their transition tables.
- The hooks `useIncomingOffer` and `useNearbySend` only run the effects and feed the outcomes back.
- The connect-code hooks (`useConnectCode`, `useJoinWithCode`) are linear sequences with a cancel guard and stay plain hooks.

### Flows and screens

- `hooks/` and `services/` hold the multi-step flows. For example, `useMessageOrder` checks the list the server sent for holes and hides the deletion marks; `services/deletion.ts` makes the mark before an owner removes a message. Where a new flow goes is `02` "Where a change goes".
- `pages/` and `components/` are the screens and their parts. These call `@/crypto` or `@/api` themselves: `pages/useBridge.ts` claims, posts and seals a draft; `pages/BridgePage.tsx` imports the link key; `pages/HomePage.tsx` asks whether cryptography is available; `components/Nearby.tsx` asks the same and opens the Nearby stream; `components/ShareCodePanel.tsx` and `components/EmojiReels.tsx` read a constant from `@/crypto`.
- Design tokens are in `styles/global.css`.

## How a bridge works

1. The browser makes a 256-bit link key, puts it in the share link after `#`, and derives the AES-256-GCM keys from it. A browser does not send the fragment. The server stores ciphertext. Layouts are in [the data format](format.md).
2. The server stores the ciphertext under an id, behind an owner token. It keeps the bridge for a time to live and a number of views.
3. A recipient opens the link and sees a sealed card (a preview with no ciphertext, no view spent). The Open secret button on a text, or Download on a file, takes a claim token: this spends a view and brings the ciphertext, and the browser decrypts it.
4. A second device can join without a link: by a six-letter connect code or through Nearby. Both are a hybrid ECDH P-256 and ML-KEM-768 exchange, and both screens show four emoji. The link key travels only as the plaintext inside the wrapped key. See [the API reference](api.md).
5. In `chat` mode both sides post; changes reach open pages over an event stream.

Steps 1 to 3 as a sequence:

```mermaid
sequenceDiagram
  participant O as Owner's browser
  participant S as Server
  participant R as Recipient's browser
  Note over O: Seals the text. The key rule is spec 01
  O->>S: Ciphertext
  Note over S: Stores it under an id, behind an owner token, for a time to live and a number of views
  Note over O,R: The link key rides in the link fragment, which browsers never send to a server
  R->>S: Opens the link
  S-->>R: Sealed card: no ciphertext, no view spent
  R->>S: Open secret or Download takes a claim token
  S-->>R: Ciphertext, one view spent
  Note over R: Decrypts it
```

## State and deployment

| State | Where it lives |
|---|---|
| Bridges, connect sessions and uploads in progress | Records in MongoDB (a replica set with majority journalled writes, so a restart keeps them). |
| The chunks of files | On a disk or in S3. |
| Event streams, presence and Nearby | In the memory of one process. |

Without `BRIDGE_MONGO_URL` the records and the chunks are in the process, as in development. Because event streams, presence and Nearby are in the memory of one process, exactly one Bridge process runs ([ADR 0002](decisions/0002-in-process-realtime.md), [ADR 0007](decisions/0007-mongodb-storage.md), [the self-hosting guide](self-hosting.md)).

## Keeping this current

A change that moves a responsibility, adds a route group, changes where state lives or touches the protocol follows [the same-change rule](../.agents/rules/docs-with-code.md). Where the code goes is `02` "Where a change goes". Where state lives is `09` "Engines". This page is the file-by-file map of that layout, in plain language.

Where each component, message, token, setting, test id and route is used is in [the map of the code](map.md), generated from the code (`node scripts/gen-map.mjs`; `npm run check` fails when it is stale). What to check before changing a given kind of thing is in [the checklists](checklists.md).
