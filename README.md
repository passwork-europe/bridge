# Passwork Bridge

Secure one-time sharing for passwords, secrets and files. Open source (AGPL-3.0), zero-knowledge, no accounts.

Site: https://bridge.passwork.pro · Landing: https://passwork.pro/bridge/

Source: https://github.com/passwork-europe/bridge

Documentation: [docs/](docs/README.md). Run your own copy: [self-hosting](docs/self-hosting.md). Contribute: [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md). Report a vulnerability: [docs/SECURITY.md](docs/SECURITY.md). Licence: [AGPL-3.0](LICENSE).

Paste a secret or drop a file and get a link, a QR code or a six-letter connect code — or send it to a device nearby (same Wi-Fi, Bridge open, four emoji to compare); or open an empty channel and receive something on this device. Bridges are read-only for recipients by default (`mode: secret`); a two-way channel (`mode: chat`) lets both sides post. Everything is encrypted in the browser with AES-256-GCM; the key lives in the link fragment and never reaches the server. The server stores ciphertext only: after the last view nobody new can open the bridge, and everything is erased when it expires or when the owner deletes it.

## Repository layout

The server, the web client and the Apple apps use the same library code at every step. The server and the web client import one API contract (`shared/`); the iPhone, iPad and Mac apps ship that same web client. A change to a shared piece has to reach every application that uses it, so the project is kept in this one repository.

| Path | What |
|---|---|
| `shared/` | The API types the server and the web client both import (`@passwork-bridge/shared`). Declarations only: nothing to build or run. |
| `server/` | Node 22 + TypeScript + Fastify. Zero-knowledge API, Server-Sent Events for live updates, bridges in MongoDB and file chunks on a disk or in S3 (memory without MongoDB), TTL sweep. Vitest with coverage thresholds. |
| `web/` | React 19 + TypeScript strict + Vite. The interface: the app window at `/` (four tiles: password or text, file, secure chat, receive here; options folded away), share (link / QR / connect code / nearby), the read-only secret view with the decrypt effect, the two-way channel, connect by code, the “How Bridge works” window and the developers page. Light and dark theme, phone to desktop. Vitest + Testing Library unit tests, Playwright + axe end-to-end on desktop, tablet and phone. |
| `apps/apple/` | Bridge for iPhone, iPad and Mac: one Xcode project, a thin SwiftUI shell around the same web client, served from the app's bundle and talking to a Bridge server. See [apps/apple/README.md](apps/apple/README.md). |
| `cli/` | `passwork-bridge`, the command-line client in Python: sends a text and opens a link, with its own implementation of [docs/format.md](docs/format.md) held to the shared test vectors. See [cli/README.md](cli/README.md). |
| `docs/` | [documentation](docs/README.md): architecture, the threat model, security, the HTTP contract, self-hosting, development, design, specs and decision records. |
| `docker/` | Production image, and the Compose file that runs it behind nginx with a certificate from Let's Encrypt or one of your own. `.dockerignore` stays at the root: Docker reads it from the build context. |
## Quick start

Docker (image `passwork/bridge` on Docker Hub):

```sh
docker run --rm -p 127.0.0.1:8080:8080 passwork/bridge:latest
```

That is enough to try it on this machine. For a server, `docker/compose.yaml` runs it with its limits (read-only file system, no capabilities, memory cap) behind nginx with HTTPS: see [docs/self-hosting.md](docs/self-hosting.md).

From source:

```sh
npm ci
npm run build          # server/dist + web/dist
BRIDGE_PUBLIC_DIR=web/dist npm start   # http://localhost:8080 (the API and the web app; Node 22 or later)
```

Development with hot reload (two terminals):

```sh
npm run dev -w server  # API on :8080
npm run dev -w web     # Vite on :5173, proxies /api to :8080
```

## Checks

```sh
npm run check          # lint (ESLint strict, type-checked) + typecheck + unit tests with coverage
npm run build && npm run e2e   # Playwright: desktop / tablet / phone, accessibility (axe) included
```

`npx knip` lists unused files, exports and dependencies (`knip.json` names the standalone scripts). `CHROME_PATH=/path/to/chrome` points Playwright and `web/e2e/shots.mjs` at a local Chromium instead of a downloaded one. `node web/e2e/shots.mjs out desktop light` walks every screen and saves full-page screenshots (devices: `desktop | tablet | mobile`, schemes: `light | dark`).

## Configuration

Environment variables (all optional):

| Variable | Default | Meaning |
|---|---|---|
| `BRIDGE_HOST` / `BRIDGE_PORT` | `0.0.0.0` / `8080` | Where the server listens |
| `BRIDGE_PUBLIC_DIR` | — | Directory with the built web app (`web/dist`); served with an SPA fallback when set |
| `BRIDGE_TRUST_PROXY` | `0` | how many reverse proxies in front to believe in `X-Forwarded-For`: `1` behind nginx, `2` with a CDN or load balancer before nginx. Rate limits and Nearby (which groups devices by network address) use the address this yields |
| `BRIDGE_CORS_ORIGINS` | — | Comma-separated origins allowed to call the API from another host (the native apps' origin, `app://bridge`, is always allowed) |
| `BRIDGE_EMBED_ORIGINS` | `*` | Sites that may show Bridge in a frame (the embed): `*` for any, `none`, or comma-separated origins |
| `BRIDGE_APPLE_APP_IDS` | the official app, `7FYJ4A5FZ7.com.passwork.bridge` | The native apps (`TEAMID.bundle.id`, comma-separated) that may open this server's links: publishes `/.well-known/apple-app-site-association`. Set it to an empty string to publish none |
| `BRIDGE_OFFICIAL_INSTANCE` | unset | `1` only on Passwork's public site: privacy and responsible-use pages, Mac downloads from this host. Leave unset on a self-hosted copy |
| `BRIDGE_MIN_TTL_SECONDS` / `BRIDGE_MAX_TTL_SECONDS` | `60` / `259200` | Allowed time-to-live range |
| `BRIDGE_MAX_VIEWS` | `10` | Maximum views per bridge |
| `BRIDGE_MAX_BODY_BYTES` | `256 KiB` | Largest encrypted text message (texts are capped at 50 KB in the app) |
| `BRIDGE_MAX_FILE_BYTES` | `100 MiB` | Largest file, in plaintext bytes (shown as “100 MB” in the app); files travel in encrypted 4 MiB chunks |
| `BRIDGE_MAX_STORAGE_BYTES` | `2 GiB` | Ciphertext kept over all bridges (in the blob store and MongoDB, in memory without MongoDB), charged as bytes arrive; beyond it texts and chunks get `507 storage_full`. Size the disk to it |
| `BRIDGE_MONGO_URL`, `BRIDGE_MONGO_USERNAME`, `BRIDGE_MONGO_PASSWORD` or `BRIDGE_MONGO_PASSWORD_FILE`, `BRIDGE_MONGO_DATABASE`, `BRIDGE_MONGO_TLS_CA_FILE` | unset | Bridges in MongoDB (a replica set, majority journalled writes) so a restart keeps them; unset keeps everything in memory. Any `BRIDGE_REDIS_*` variable stops the server. See [docs/self-hosting.md](docs/self-hosting.md), "Storage" |
| `BRIDGE_MAX_RECORD_BYTES` | `256 MiB` | Ciphertext of texts over all bridges. `BRIDGE_MAX_REDIS_BYTES` is the old name and stops the server |
| `BRIDGE_BLOB_STORE`, `BRIDGE_BLOB_DIR`, `BRIDGE_S3_*` | `disk`, `/var/lib/bridge/blobs` | Where the chunks of files go: a disk volume or S3 |
| `BRIDGE_CONNECT_CODE_TTL_SECONDS` | `60` | Lifetime of a connect code |
| `BRIDGE_MAX_BRIDGES` | `50000` | Live bridges over the whole server; beyond it a new bridge gets `507 storage_full`. A bridge also holds at most 1000 messages |
| `BRIDGE_CREATE_RATE_LIMIT_PER_MINUTE` | `30` | New bridges per minute per IP |
| `BRIDGE_RATE_LIMIT_PER_MINUTE` | `120` | Requests per minute per IP (`/api/connect` has its own limit of 20). Event streams are capped at 16 per bridge and 64 per IP, and a client that stops reading is dropped once 1 MiB is waiting for it |
| `BRIDGE_CHUNK_RATE_LIMIT_PER_MINUTE` | `600` | File chunk uploads and downloads per minute per IP (a 100 MB file is 25 chunks) |
| `BRIDGE_LOG_LEVEL` | `info` | pino log level |
| `BRIDGE_APNS_KEY` or `BRIDGE_APNS_KEY_FILE`, `BRIDGE_APNS_KEY_ID`, `BRIDGE_APNS_TEAM_ID`, `BRIDGE_APNS_TOPIC` | —, topic `com.passwork.bridge` | Push notifications to the Apple apps (the .p8 key's text or its path, the key id, the team id, the app's bundle id). All of the first three or none: the server refuses to start on a part of them. Without them there is no push |

A commented list of the same variables is in [`.env.example`](.env.example).

Build-time switches of the web client (set when `vite build` runs; none is needed for the website):

| Variable | Set by | Meaning |
|---|---|---|
| `VITE_MAP_PROVIDER` | `npm run build:yandex -w web` | `yandex` makes a shared place open in Yandex Maps; anything else is Google Maps |
| `VITE_OFFLINE_CHAT` | no public build | `1` offers the offline copy of a secret chat (`docs/specs/secret-chat.md`, section 11a); unfinished, off on the website |

## Security model

- Keys are generated with the Web Crypto API and exported once, into the link fragment (`#…`). Browsers do not send fragments to servers; the server never logs or receives plaintext.
- The link key never encrypts: an AES-256-GCM key for texts and one for each file are derived from it with HKDF-SHA-256. A message is padded to a size class and sealed in an envelope `version ‖ suite ‖ flags ‖ sender ‖ seq ‖ IV ‖ ciphertext ‖ tag` (base64url), bound to its bridge, id, side, kind and place in its writer's run. File names, MIME types and sizes travel in an encrypted header. Every byte is in [docs/format.md](docs/format.md), with test vectors.
- Tokens (owner, claim, poll) are 256-bit random values stored hashed (SHA-256) on the server; the hashes are compared in constant time or looked up, never the tokens themselves.
- Every message is bound to the side that wrote it (AES-GCM additional data): a relay cannot relabel a guest's message as the owner's. File chunks are bound to their file and position the same way.
- Connect codes and Nearby pair a second device with an ephemeral hybrid exchange, ECDH P-256 and ML-KEM-768: both secrets go through HKDF-SHA-256 with the whole transcript as context, and the owner wraps the bridge key with the result, so recorded traffic stays safe against a future quantum computer unless both are broken ([docs/post-quantum.md](docs/post-quantum.md)). Codes use an alphabet without I, O, 0, 1 and expire after 60 seconds; the hand-over spends one view. **Trust:** the server relays the public keys, so these two paths are secure against everyone except a dishonest server — a link or a QR code never trusts the server at all. Both paths commit to the owner's key first and show four emoji on both devices to compare before the key goes; see “Trust” in [docs/api.md](docs/api.md) for exactly what that does and does not cover.
- The key stays in the browser's address bar and history on both devices (and in a synced browser profile). A view is spent only by the person's own click — the Open secret button on a text, Download on a file, the button that joins a chat — and the server brings the sealed content only in that request; loading the link, even with its script run by a preview bot, a mail scanner or a link preview, spends nothing and reads nothing.
- Strict CSP, rate limiting, body-size limits, JSON schema validation on every endpoint. Only the embed (`/embed`, `/?embed=1`) may be framed, by the sites in `BRIDGE_EMBED_ORIGINS` (any by default); the API never is.
- Bridges are in MongoDB and file chunks on a disk or in S3, and both are wiped on the clock of the bridge ([ADR 0007](docs/decisions/0007-mongodb-storage.md)). Without `BRIDGE_MONGO_URL` everything is in memory, as a trial run. One process: event streams and Nearby live in it ([ADR 0002](docs/decisions/0002-in-process-realtime.md)).

## How development works

Bridge is developed in Passwork's private repository. This GitHub repository is where the open-source code is published: each release arrives as one commit, tagged `vX.Y.Z`.

The sources in that commit are complete and working. From this tree you can build every part of the project and run it yourself, change it, and propose the change in a pull request, under the [AGPL-3.0](LICENSE) and the terms in [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md). A pull request here is a proposal; it is taken into the private repository and ships with a release. How to build and work on the code: [docs/development.md](docs/development.md).

## Self-hosting

[![Deploy to DigitalOcean](https://www.deploytodo.com/do-btn-blue.svg)](https://cloud.digitalocean.com/apps/new?repo=https://github.com/passwork-europe/bridge/tree/main)

The button reads [`.do/deploy.template.yaml`](.do/deploy.template.yaml) and runs `passwork/bridge-dev:latest` from Docker Hub, one instance, HTTPS in front. It does not clone the repository. Create a Managed MongoDB 8 replica set and a private Spaces bucket first, then paste their settings into the form. The bucket needs versioning off. A dev database cannot be MongoDB, and the button cannot attach a managed cluster. Details, trusted sources and file storage: [docs/self-hosting.md](docs/self-hosting.md), "DigitalOcean App Platform".

On a machine of your own, see [docs/self-hosting.md](docs/self-hosting.md). Shortest path:

```sh
cp docker/.env.example docker/.env   # set BRIDGE_DOMAIN; its DNS record points at this machine
docker compose -f docker/compose.yaml up -d --build
```

nginx takes ports 80 and 443 and gets a certificate from Let's Encrypt; for a certificate of your own, or a proxy of your own, see the same page.

## Fonts

The interface is set in Passwork SF Pro, the company's own typeface (a modified Inter, SIL Open Font License 1.1; the licence and the notice of changes are in `web/public/fonts/`), in weights 400, 500 and 700 with one file per script, Latin and Cyrillic; the system fonts stand in while it loads and for scripts it does not have. Code samples are set in Passwork SF Pro too. Passwords, and the field while one is typed, have a face of their own: Atkinson Hyperlegible Mono (Braille Institute, SIL Open Font License 1.1), where 0 and O, 1, l and I differ. The font files and their licences are in `web/public/fonts/`; the stacks are `--font`, `--mono` and `--font-password` in `web/src/styles/global.css`. Both fonts are open and are served from the site itself, never from a third party.

## Link previews

A link to Bridge pasted into Slack, Telegram or a messenger shows `web/public/og.png`. The server writes the picture's full address into the page from the request (behind a proxy it needs `BRIDGE_TRUST_PROXY` and the `Host` and `X-Forwarded-Proto` headers, as in `docker/nginx`). The picture is drawn from `web/tools/og/og.html`; after changing it run `node web/tools/og/render.mjs`. After a new build the server must be restarted, since it reads `index.html` once at start.

## Credits

Interface icons: [Phosphor Icons](https://phosphoricons.com) (MIT). Tile icons: [Fluent UI System Icons](https://github.com/microsoft/fluentui-system-icons) (MIT). Characters in the chat and in Nearby are drawn in-house. The copy, paperclip, share-tab, device, settings and map icons are [Lucide](https://lucide.dev)'s (ISC); the GitHub mark is from [Octicons](https://primer.style/octicons) (MIT). Fonts and the rest: [docs/third-party.md](docs/third-party.md). The QR code icon is drawn in-house.

## Running a modified version

The AGPL (section 13) requires a modified version that people use over a network to offer them its source. The interface links to `SOURCE_URL` in `web/src/components/sourceUrl.ts`; change it to your fork.

## License

AGPL-3.0-only. © 2026 Passwork Europe SL.
