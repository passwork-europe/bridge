# OWASP ASVS 5.0: where Bridge stands

This page checks every requirement of the [OWASP Application Security Verification Standard 5.0](https://github.com/OWASP/ASVS/tree/master/5.0/en) against the code, the deployment files and the live site. It is for security reviewers: for each requirement it says where the control is, or why it does not apply, is not met on purpose or is still to do.

Each requirement is marked with one of four verdicts:

| Verdict | Meaning |
|---|---|
| **pass** | met; the row names where the control is |
| **n/a** | not applicable |
| **deviation** | not met on purpose, with the reason |
| **open** | not met, to do |

First pass: 2026-11-17, version 0.32.58. The aim is Level 2 in full and Level 3 wherever it fits a service with no accounts.

> **Important:** This is the project's own review, not a certification: nobody outside it has verified these verdicts ([the threat model, "Known gaps"](threat-model.md#known-gaps)).

On this page:

- [Summary](#summary): the count of verdicts per chapter and per level
- [What the first pass found and fixed (0.32.58)](#what-the-first-pass-found-and-fixed-03258)
- [Deviations, and why](#deviations-and-why)
- [Open](#open): what is still to do, and whose move it is
- [The documents ASVS asks for](#the-documents-asvs-asks-for): browsers, data, tokens, keys, outside connections, secrets, costly work, risky parts, files and logs
- [Requirement by requirement](#requirement-by-requirement): chapter by chapter
- [How to keep it true](#how-to-keep-it-true)

## Summary

| Chapter | Requirements | Pass | Not applicable | Deviation | Open |
|---|---|---|---|---|---|
| [V1 Encoding and Sanitization](#v1-encoding-and-sanitization) | 30 | 13 | 17 | 0 | 0 |
| [V2 Validation and Business Logic](#v2-validation-and-business-logic) | 13 | 11 | 1 | 1 | 0 |
| [V3 Web Frontend Security](#v3-web-frontend-security) | 31 | 25 | 5 | 0 | 1 |
| [V4 API and Web Service](#v4-api-and-web-service) | 16 | 10 | 6 | 0 | 0 |
| [V5 File Handling](#v5-file-handling) | 13 | 7 | 4 | 2 | 0 |
| [V6 Authentication](#v6-authentication) | 47 | 15 | 31 | 1 | 0 |
| [V7 Session Management](#v7-session-management) | 19 | 12 | 4 | 3 | 0 |
| [V8 Authorization](#v8-authorization) | 13 | 12 | 1 | 0 | 0 |
| [V9 Self-contained Tokens](#v9-self-contained-tokens) | 7 | 0 | 7 | 0 | 0 |
| [V10 OAuth and OIDC](#v10-oauth-and-oidc) | 36 | 0 | 36 | 0 | 0 |
| [V11 Cryptography](#v11-cryptography) | 24 | 19 | 3 | 2 | 0 |
| [V12 Secure Communication](#v12-secure-communication) | 12 | 6 | 2 | 3 | 1 |
| [V13 Configuration](#v13-configuration) | 21 | 17 | 0 | 3 | 1 |
| [V14 Data Protection](#v14-data-protection) | 13 | 10 | 0 | 3 | 0 |
| [V15 Secure Coding and Architecture](#v15-secure-coding-and-architecture) | 21 | 18 | 3 | 0 | 0 |
| [V16 Security Logging and Error Handling](#v16-security-logging-and-error-handling) | 17 | 14 | 0 | 2 | 1 |
| [V17 WebRTC](#v17-webrtc) | 12 | 0 | 12 | 0 | 0 |
| **All** | **345** | **189** | **132** | **20** | **4** |

By level:

| Level | Requirements | Pass | Not applicable | Deviations | Open |
|---|---|---|---|---|---|
| L1 | 70 | 44 | 25 | 1 | 0 |
| L2 | 183 | 95 | 76 | 11 | 1 |
| L3 | 92 | 50 | 31 | 8 | 3 |

**Why so much is not applicable.** Bridge has no accounts, passwords, cookies, sessions with a login, identity providers, WebSocket, GraphQL or WebRTC. With MongoDB the server keeps records in MongoDB and file chunks on a disk volume or in a bucket; without MongoDB they stay in the memory of the process. The server never holds the key that opens them. What takes the place of accounts is small: a random link key that never reaches the server, and random tokens that die with their bridge.

## What the first pass found and fixed (0.32.58)

| Requirement | What was wrong | Fix |
|---|---|---|
| 3.4.3 | the content policy said `base-uri 'self'`; the standard asks for `'none'` | `base-uri 'none'` on the site and in the apps |
| 3.5.1, 3.5.2, 3.5.8 | `POST /api/bridges/:id/claims` has no body and no token, so a browser sent it from any site without asking (no CORS preflight): a page that knew a bridge id could spend its views from its visitors' addresses | `server/src/originGuard.ts`: a request the browser marks as coming from another site (`Sec-Fetch-Site`) is refused unless its origin is the apps' or one the operator lists |
| 3.4.7 | no place for the browser to report a policy violation; Trusted Types ran as a report that reached only the visitor's console | `report-uri` and `report-to` name `POST /api/csp-report`, which logs the directive and the kind of thing blocked, nothing else |
| 4.1.2 | plain HTTP calls to `/api/` were redirected to HTTPS, hiding a client that leaks its token | port 80 redirects pages and answers `/api/` with 403 |
| 12.1.2 | the proxy used the default cipher list, which includes suites without forward secrecy | TLS 1.2 limited to ECDHE with AES-GCM or ChaCha20-Poly1305, no session tickets |
| 13.4.6 | the proxy named its version (`Server: nginx/1.28.3`) | `server_tokens off` |
| 13.2.2, 15.2.5 | the server's container kept the default capabilities and a writable file system | `cap_drop: ALL`, `read_only`, `no-new-privileges`; bounded log files |
| 15.2.1 | three moderate advisories in production dependencies (`glob`, `minimatch` under `@fastify/static`) | lock file updated; `npm audit` is clean |
| 16.5.4 | no last-resort error handler; an error in the 30-second upkeep would have stopped the server and every open bridge with it | `server/src/lastResort.ts`; the upkeep logs its error and runs again |
| 1.3.12 | the pattern that reads typed coordinates could be made slow by a long run of spaces (the person's own field only) | input longer than 80 characters is refused first |
| 3.1.1, 11.1.1, 13.1.x, 14.1.x, 15.1.x, 16.1.1 | the documents the standard asks for were missing or scattered | [the sections below](#the-documents-asvs-asks-for), and "Dependencies" in [the security policy](SECURITY.md#dependencies) |

## Deviations, and why

Each deviation is a decision, and its reason is here.

- **2.4.2 human timing.** The API is public and the command-line client uses it; a check for "human" speed would break that and stop no one patient. Limits per address and caps on everything stored do the work.
- **5.2.2, 5.4.3, 14.2.8 the server cannot inspect files.** It holds ciphertext without the key, so it cannot check a type, scan for malware or strip metadata. That is the product. What stands in: a received file is only ever saved, never opened or drawn in Bridge's origin; its name is cleaned; the type is trusted for nothing.
- **6.5.2 the connect code is not hashed.** It lives in MongoDB (in the process, without MongoDB) for 60 seconds (`BRIDGE_CONNECT_CODE_TTL_SECONDS`), works once, and opens nothing by itself: the owner must confirm the device and both people compare four emoji. A hash of 27 bits would be searched in a moment by anyone who could read the store.
- **7.3.1, 7.4.5, 7.5.2 tokens as sessions.** A token has no idle timeout: it ends with its bridge (at most 3 days, `BRIDGE_MAX_TTL_SECONDS`, 259200 seconds), by its last view, or when the owner ends the bridge. The owner can end the bridge for everyone, not one reader. The operator has no list of bridges and cannot end one. With MongoDB a restart keeps them; wiping the MongoDB volume and the blob store ends all. Without MongoDB a restart ends all. A server that could list or pick bridges would know more than Bridge lets it know.
- **11.2.1 ML-KEM from `@noble/post-quantum`.** The library has no independent audit and Web Crypto has no ML-KEM that works in every browser and in WKWebView. The exchange is hybrid, so P-256 still protects the key if the ML-KEM code is wrong, and known-answer vectors from other implementations are tested ([the post-quantum key exchange](post-quantum.md)).
- **11.7.1, 13.3.3 no memory encryption, no security module.** The server never holds a key that opens content. In the client the key would sit in the same memory as whatever encrypted it; the measures are keys that cannot be exported and secrets that are dropped early.
- **12.1.4 no OCSP stapling.** Let's Encrypt ended its OCSP service in 2025; its certificates name no responder.
- **12.3.3, 12.3.5 plain HTTP between the proxy and the server.** Both are containers on one machine, on a private Docker network that nothing else joins; the server's port is not published. Whoever can read that network is root on the machine and can read the server's memory as well.
- **13.3.1 no vault.** The secrets below live as secured variables of the pipeline and as root-only files on the server. On Linux the MongoDB key file and the admin password are mode 0400, owned by uid 999; the bridge password is mode 0640, group 65532; the APNs key is a separate directory. A vault would add a service to protect and a credential to reach it for no gain at this size.
- **13.4.7, 14.2.5 unknown addresses get the page.** Bridge is a single-page app and `/b/<id>` must load it. The page is the same for everyone, holds nothing personal, is sent `no-cache`, and no cache stands in front of the server.
- **14.3.3 the link key in `sessionStorage`.** Kept for the tab so that a reload works after the key has left the address bar ([the threat model, "The link key in the address bar"](threat-model.md#the-link-key-in-the-address-bar)). Tokens in browser storage are what the requirement itself allows.
- **16.2.1, 16.4.2 a log without "who".** No line carries an address, a bridge id, a token or a query, so the log cannot say who did what. That is the promise to the people who use Bridge, and it limits an investigation to routes, answers and times. The log sits on the server's own disk, readable by root.

## Open

| Requirement | What is missing | Whose move |
|---|---|---|
| 12.1.2 | the cipher list is set in `docker/nginx/https.conf` and on the official site, but the site has not been measured from outside after a release | an outside TLS test after the next deploy |
| 16.4.3 (L2) | the log is not copied to a separate system, so whoever takes the server can change it | the operator: a log collector, if the service grows to need one |
| 13.3.4 (L3) | secrets are rotated by hand; nothing makes them expire | the operator, on the schedule in [“Secrets”](#secrets-1314-133x) |
| 3.7.4 (L3) | the domain is not on the browsers' HSTS preload list; preloading covers a whole registered domain and every subdomain of it | the domain's owner, when Bridge moves to its final domain |
| 12.1.5 (L3) | Encrypted Client Hello needs a proxy or CDN that offers it | with the same move |
| 13.2.4 | the server opens connections only to Apple's two hosts, but no firewall rule enforces it | the operator |

## The documents ASVS asks for

### Browsers (3.1.1, 3.7.5)

- **What a browser must have:** HTTPS, the Web Cryptography API (AES-GCM, HKDF, ECDH P-256), `fetch` with streams, and ES2022.
- **What Bridge relies on the browser to do:** honour `Content-Security-Policy`, `Strict-Transport-Security`, `Referrer-Policy`, `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy`, and send `Sec-Fetch-Site`.
- **Without Web Crypto** the page says that it needs another browser and does nothing else.
- **A browser that ignores a header** still gets a working page; it loses that layer, not the encryption.
- **A browser too old to send `Sec-Fetch-Site`** (before 2023 for Safari) is served, and the tokens and CORS protect it as before.

### Data (14.1.1, 14.1.2)

| Data | Where it may be | Protection |
|---|---|---|
| Secret content: texts, files, file names and types | the devices only, and sealed on the server | AES-256-GCM on the device; never in a log, an address, a notification or storage in the clear; gone with the bridge |
| The link key | the link's fragment; the tab's `sessionStorage`; the Keychain for an offline copy in the apps | never sent to any server; not in `localStorage`; removed from the address bar after opening |
| Tokens (owner, claim, poll, Nearby) | the device (`localStorage` for the owner's, `sessionStorage` for a reader's), headers | 256 random bits; hashed on the server with SHA-256. The connect session keeps the guest's claim token in the clear until that device's one-shot poll, then the session is deleted (threat-model.md); the bridge keeps only the hash. Never in an address or a log |
| Ciphertext | MongoDB (texts) and a disk volume or a bucket (file chunks); the memory of the process without MongoDB | volumes readable by the service user only, MongoDB with a password and no public port, no versioning or backup past a bridge's life, no swap, no core file; removed at expiry or deletion, retried by the sweep |
| Metadata: times, sizes, counts, device labels, network addresses | MongoDB (all but addresses); addresses only in the memory of the process, for limits and Nearby rooms | never logged; gone with the bridge; listed in threat-model.md, "Not protected" |
| The log | the server's disk | no content, key, token, id, address or query |

### Tokens (7.1.1, 7.1.2)

| Token | Lives |
|---|---|
| Owner token | exactly as long as its bridge: 60 seconds to 3 days (`BRIDGE_MIN_TTL_SECONDS` to `BRIDGE_MAX_TTL_SECONDS`, 259200 seconds), ended earlier by the owner |
| Claim token | the same as the owner token. A bridge gives out as many claim tokens as it has views (at most 10, `BRIDGE_MAX_VIEWS`) |
| Poll token | for a connect session (the code lives 60 seconds, plus 10 minutes) |
| Nearby token | for the page's stream |

A bridge holds at most 16 event streams, an address at most 64, and a stream's backlog is at most 1 MiB.

### Keys (11.1.1, 11.1.2)

| Key | Made by | Lives in | Used for | Ends |
|---|---|---|---|---|
| Link key (256 bits) | the creating device | the share link after `#`; a browser does not send it. A second device receives it only inside the wrapped key | only to derive other keys | with the bridge; never rotated, a new bridge has a new key |
| Message key and one key per file, AES-256-GCM | derived on each device | memory, not exportable | sealing and opening | with the page |
| Exchange keys: ECDH P-256 and ML-KEM-768 pairs | each device, per pairing | memory | one hand-over of the link key | wiped after use or on cancel |
| APNs key (ES256) | Apple | a file the server's container reads | signing the provider token | replaced on the schedule in "Secrets" |
| TLS key | certbot | the server's disk, root only | HTTPS | renewed by certbot 30 days before the certificate ends |
| Sparkle key (Ed25519) | once, by the project | a secret of the build workflow | signing Mac updates | replaced with a new app release if exposed |

The link key is shared with exactly the people the owner gives the link to; no key is shared with the server. Algorithms and where each is used: [the encryption notice](encryption.md); byte layouts and labels: [the data format](format.md).

### What the server talks to (13.1.1 to 13.1.3)

- **Apple's push service.** The server opens connections to `api.push.apple.com` and `api.sandbox.push.apple.com` only when an APNs key is set: one HTTP/2 session per host, reopened when it closes, 10 seconds for a request, no retry (a notification that fails is logged and dropped).
- **Storage.** When `BRIDGE_MONGO_URL` is set it also opens a connection to that MongoDB, and to S3 when the blob store is S3.
- **Nothing a person supplies.** No address a person supplies is ever called.
- **The deploy** pulls images from the registry and Docker Hub and asks Let's Encrypt and Cloudflare's DNS API for the certificate.
- **Inbound:** HTTPS on 443, HTTP on 80 (redirect for pages, 403 for the API); the proxy holds a stream open for up to an hour.

### Secrets (13.1.4, 13.3.x)

| Secret | Where | Rotate |
|---|---|---|
| APNs key `BRIDGE_APNS_KEY` | secured pipeline variable; `apns/apns.p8` on the server, mode 0640, group 65532, mounted at `/run/apns` | every 12 months, and at once if the server or the pipeline is thought exposed |
| MongoDB key file and the `admin` and `bridge` passwords | key file and admin password mode 0400, owner uid 999; bridge password mode 0640, group 65532. Not in the image, `docker inspect`, or `mongod`'s environment. Slow command logging is off | every 12 months, and at once if the host is thought exposed. A new bridge password is applied when MongoDB restarts; the admin password is changed in the database first (docs/self-hosting.md) |
| DNS API token for certificate issuance (one zone, DNS edit) | secured deploy secret; config file root only | every 12 months, and at once on exposure |
| Deploy SSH key | the pipeline's SSH keys | every 12 months, and when anyone with access leaves |
| Registry token | issued per pipeline step | by itself |
| Sparkle and App Store Connect keys | build workflow secrets | on exposure |

No secret is in the repository or in the image.

### Costly work (15.1.3)

| Costly work | Limit |
|---|---|
| Storing ciphertext | 2 GiB (`BRIDGE_MAX_STORAGE_BYTES`), 64 MiB of text on one bridge, 256 MiB of text across bridges, 50000 bridges. Without `BRIDGE_MONGO_URL` the engine is memory and a restart drops the bridges. With MongoDB, records stay in MongoDB and file bytes stay on disk or in S3; a restart keeps bridges that have not expired |
| Open event streams | 16 per bridge, 64 per address, 1 MiB of backlog |
| Connect sessions | 10000 on the server, 30 on one bridge |
| Nearby devices | 32 on one network, 10000 on the server, 3 open offers per device |
| Notifications | limited per pair, target and sender |

Repair of orphan ledger rows is batched. A contended write waits, with a cap, instead of holding the request open on MongoDB. No request waits on another service beyond that, so none outlasts a caller's timeout by more than a few seconds. Each limit answers 413, 429, 503 or 507 with a fixed message.

### Risky parts (15.1.4, 15.1.5)

- `@noble/post-quantum`: unaudited; pinned to an exact version; used only inside the hybrid exchange.
- The web view shell of the Apple apps and its message handlers (`apps/apple/Bridge/*Messages.swift`): each answers only the bundled page's main frame.
- The Mac send shortcut and Share menu: read the clipboard or a file and seal it without a screen ([the threat model, "The Mac send shortcut"](threat-model.md#the-mac-send-shortcut)).
- The single line the server writes into the page from a request (`pageForRequest`).
- Raw event streams (`eventStream.ts`), which bypass the framework's reply.
- The deploy script of the official site: runs as root on the server.

### Files (5.1.1)

Any type, up to 100 MiB, cut into chunks of 4 MiB sealed on the device; nothing is unpacked anywhere. The server cannot detect a malicious file. A received file is saved under its cleaned name and never opened by Bridge.

### Logs (16.1.1)

| Layer | What | Format | Where | Kept |
|---|---|---|---|---|
| Server (pino) | each request: time (UTC), method, route with ids replaced, status, duration; errors; refused notifications; policy violations (directive, kind of thing blocked, the site script and line); start and stop | JSON lines | the container's standard output, Docker's `json-file` | 5 files of 10 MB |
| Proxy (nginx) | time with offset, method, route with ids replaced, status, bytes; no address | text | the container's standard output (the nginx image links `access.log` to it), Docker's `json-file` | 5 files of 10 MB |
| Proxy errors | only what stops nginx (`crit`) | text | the container's standard error, the same files | 5 files of 10 MB |
| Pipeline | build and deploy steps; names of settings, never values | text | CI provider | the provider's own period |

- **Read by:** root on the server (`docker compose logs`).
- **Used for:** finding a fault and seeing abuse by route and status.
- **Never logged:** bodies, tokens, keys, bridge, session and offer ids, queries, network addresses. MongoDB's slow-command log is silenced (`quiet`, command verbosity 0, `slowOpThresholdMs` a day) so a disk stall does not write those documents to the container log either.

## Requirement by requirement

For each chapter: the requirement, its level (L), the verdict, and where the control is or why the verdict is not a pass.

### V1 Encoding and Sanitization

| # | L | Verdict | Where, or why |
|---|---|---|---|
| 1.1.1 | 2 | pass | JSON is parsed once by the framework; base64url is taken only in canonical form (`exchangeKeys.ts`) |
| 1.1.2 | 2 | pass | React escapes at render; logs are JSON (pino) |
| 1.2.1 | 1 | pass | React; the one value the server writes into the page (the host in `og:image`) passes `SAFE_HOST` (`headers.ts`) |
| 1.2.2 | 1 | pass | addresses are built from numbers and ids of a fixed alphabet; links are constant `https:`; the app's server setting is reduced to an `https` origin (`lib/app.ts`) |
| 1.2.3 | 1 | pass | `JSON.stringify` only; no script is built from data |
| 1.2.4 | 1 | pass | strict Ajv (`coerceTypes: false`, `removeAdditional: false`), string route parameters, `normalizeConnectCode`, `assertKey`, literal field filters in `MongoStore`, `security.javascriptEnabled: false` |
| 1.2.5 | 1 | n/a | the server runs no operating-system command |
| 1.2.6 | 2 | n/a | no LDAP |
| 1.2.7 | 2 | n/a | no XPath |
| 1.2.8 | 2 | n/a | no LaTeX |
| 1.2.9 | 2 | pass | patterns are built from constants only (`crypto/random.ts`, `lib/location.ts`) |
| 1.2.10 | 3 | n/a | no CSV or spreadsheet export |
| 1.3.1 | 1 | n/a | no HTML input; every text is shown as text |
| 1.3.2 | 1 | pass | no `eval`; `script-src 'self'` refuses it; Trusted Types report |
| 1.3.3 | 2 | pass | device label, Nearby name and file name are cleaned and cut (`deviceLabel.ts`, `crypto/messages.ts`, `FileSaver.swift`) |
| 1.3.4 | 2 | n/a | a received SVG is saved, never drawn in Bridge's origin |
| 1.3.5 | 2 | n/a | no Markdown, CSS or template content from a person is rendered |
| 1.3.6 | 2 | pass | the server calls two fixed APNs origins; the device token is hex only (`push.ts`) |
| 1.3.7 | 2 | n/a | no server-side templates |
| 1.3.8 | 2 | n/a | no JNDI |
| 1.3.9 | 2 | n/a | no memcache |
| 1.3.10 | 2 | n/a | no format strings take input |
| 1.3.11 | 2 | n/a | no mail |
| 1.3.12 | 3 | pass | patterns on untrusted text are anchored and bounded; typed coordinates are cut to 80 characters first (fixed in 0.32.58) |
| 1.4.1 | 2 | n/a | TypeScript and Swift: memory-safe |
| 1.4.2 | 2 | pass | integers are checked for type and range (`Number.isInteger`, chunk index `^\d{1,6}$`) |
| 1.4.3 | 2 | n/a | managed memory |
| 1.5.1 | 1 | n/a | the server parses no XML |
| 1.5.2 | 2 | pass | JSON only; ajv schemas on the server (no coercion, unknown fields refused), valibot on the client |
| 1.5.3 | 3 | pass | one JSON parser a side; canonical base64url |

### V2 Validation and Business Logic

| # | L | Verdict | Where, or why |
|---|---|---|---|
| 2.1.1 | 1 | pass | `docs/api.md`, `docs/format.md` |
| 2.1.2 | 2 | pass | `docs/api.md` (a text has only a body, a file a header and an upload; size against chunk count) |
| 2.1.3 | 2 | pass | `docs/api.md` and README "Configuration"; the numbers are tested (`server/test/limits.test.ts`) |
| 2.2.1 | 1 | pass | a schema on every route, then the rules in `service/` |
| 2.2.2 | 1 | pass | the server validates; the client's checks are for the person |
| 2.2.3 | 2 | pass | size against chunks, kind against fields, key against commitment |
| 2.3.1 | 1 | pass | pairing steps are refused out of order (`409`), tested; the clients are state machines with a row per stray input |
| 2.3.2 | 2 | pass | limits in code equal the documents |
| 2.3.3 | 2 | pass | each rule checks everything, then changes state, in one snapshot transaction (MongoDB, optimistic `v`) or one turn of the event loop (memory) |
| 2.3.4 | 2 | pass | a view is checked and spent with no pause between; the race is tested |
| 2.3.5 | 3 | n/a | no flow that needs two people's approval |
| 2.4.1 | 2 | pass | per-address limits (requests, new bridges, chunks, wrong codes, streams, reports), caps on everything stored |
| 2.4.2 | 3 | deviation | no "human timing" check: the API is public and the CLI uses it; limits per address stand in |

### V3 Web Frontend Security

| # | L | Verdict | Where, or why |
|---|---|---|---|
| 3.1.1 | 3 | pass | this document, "Browsers" |
| 3.2.1 | 1 | pass | `nosniff`, `Cross-Origin-Resource-Policy`, the policy on API answers too, chunks as `application/octet-stream`, and `Sec-Fetch-Site` checked (`originGuard.ts`, 0.32.58) |
| 3.2.2 | 1 | pass | React text nodes; no `dangerouslySetInnerHTML`, `innerHTML` or `document.write` anywhere |
| 3.2.3 | 3 | pass | strict TypeScript, no globals read from the document, one root element |
| 3.3.1 | 1 | n/a | Bridge sets no cookie |
| 3.3.2 | 2 | n/a | no cookie |
| 3.3.3 | 2 | n/a | no cookie |
| 3.3.4 | 2 | n/a | no cookie |
| 3.3.5 | 3 | n/a | no cookie |
| 3.4.1 | 1 | pass | two years with `includeSubDomains`, set by the proxy on every answer (seen on the live site) |
| 3.4.2 | 1 | pass | a fixed list: the apps' origin and `BRIDGE_CORS_ORIGINS` |
| 3.4.3 | 2 | pass | `object-src 'none'`, `base-uri 'none'` (0.32.58; it was `'self'`), an allowlist of `'self'`. The page has no inline script, so there is nothing for a nonce to allow; see deviations |
| 3.4.4 | 2 | pass | on every answer, streams and static files included |
| 3.4.5 | 2 | pass | `no-referrer` everywhere |
| 3.4.6 | 2 | pass | `frame-ancestors 'none'` everywhere but the embed, which is made to be framed (threat-model.md, "Frames") |
| 3.4.7 | 3 | pass | `report-uri` and `report-to` name `/api/csp-report` (0.32.58) |
| 3.4.8 | 3 | pass | `same-origin` on pages; not on the embed, which lives in other sites' frames |
| 3.5.1 | 1 | pass | every right is a token in `Authorization`, never a cookie; and a request a browser marks as coming from another site is refused (`originGuard.ts`, 0.32.58) |
| 3.5.2 | 1 | pass | `POST …/claims` has no body and no token, so CORS asked nothing; the `Sec-Fetch-Site` check closes it (0.32.58) |
| 3.5.3 | 1 | pass | everything that changes state is POST, PUT or DELETE; GET changes nothing |
| 3.5.4 | 2 | pass | Bridge has its own host name and shares it with nothing |
| 3.5.5 | 2 | pass | the page listens to no `message` event; the embed only sends its height |
| 3.5.6 | 3 | pass | no JSONP |
| 3.5.7 | 3 | pass | scripts are the static build; nothing personal is in them |
| 3.5.8 | 3 | pass | `Cross-Origin-Resource-Policy: same-origin` on the API, chunks and streams, and the `Sec-Fetch-Site` check |
| 3.6.1 | 3 | pass | scripts, styles and fonts come from the site itself; nothing from a CDN |
| 3.7.1 | 2 | pass | standard web platform only |
| 3.7.2 | 2 | pass | Bridge never sends a visitor to another host on its own |
| 3.7.3 | 3 | pass | another host opens only from a labelled link the person presses (the source, passwork.pro, "Open in Google Maps"), in a new tab; there is no redirect to warn about |
| 3.7.4 | 3 | open | the domain is not on the HSTS preload list; see open items |
| 3.7.5 | 3 | pass | without Web Crypto the page says so and does nothing (`CryptoUnavailableError`) |

### V4 API and Web Service

| # | L | Verdict | Where, or why |
|---|---|---|---|
| 4.1.1 | 1 | pass | JSON, HTML and text answers carry `charset=utf-8` (seen on the live site) |
| 4.1.2 | 2 | pass | on port 80 pages are redirected and `/api/` is refused with 403 (0.32.58; it used to be redirected) |
| 4.1.3 | 2 | pass | nginx writes `X-Forwarded-For` itself and empties `X-Forwarded-Host`; the server believes exactly `BRIDGE_TRUST_PROXY` hops. On App Platform `BRIDGE_CLIENT_IP_HEADER=do-connecting-ip` names the visitor, because the platform keeps its ingress address in `X-Forwarded-For` |
| 4.1.4 | 3 | pass | a method without a route is 404; `TRACE` is 405 at the proxy |
| 4.1.5 | 3 | pass | every message is sealed and bound to its place by AES-GCM on the device, whatever the transport does; these are not signatures (a shared key), see threat-model.md, "Who wrote a message" |
| 4.2.1 | 2 | pass | nginx and Node's parser, both strict |
| 4.2.2 | 3 | pass | the framework sets `Content-Length` |
| 4.2.3 | 3 | pass | HTTP/2 ends at nginx; the server speaks HTTP/1.1 to it |
| 4.2.4 | 3 | pass | nginx refuses them |
| 4.2.5 | 3 | pass | ids are 27 characters and tokens 43; no address or header grows with data |
| 4.3.1 | 2 | n/a | no GraphQL |
| 4.3.2 | 2 | n/a | no GraphQL |
| 4.4.1 | 1 | n/a | no WebSocket (events are Server-Sent Events over HTTPS with the token in a header) |
| 4.4.2 | 2 | n/a | no WebSocket |
| 4.4.3 | 2 | n/a | no WebSocket |
| 4.4.4 | 2 | n/a | no WebSocket |

### V5 File Handling

| # | L | Verdict | Where, or why |
|---|---|---|---|
| 5.1.1 | 2 | pass | `docs/api.md` "Files" (100 MiB, chunks of 4 MiB); this document, "Files" |
| 5.2.1 | 1 | pass | chunk, file, upload-count and storage limits |
| 5.2.2 | 1 | deviation | the server holds ciphertext and cannot know a file's type; no decision depends on it (so L1 holds). See deviations |
| 5.2.3 | 2 | n/a | nothing is unpacked |
| 5.2.4 | 3 | pass | there are no accounts; a bridge holds at most 1000 messages, an address is limited to 120 requests a minute, and the server holds at most 2 GiB and 50000 bridges |
| 5.2.5 | 3 | n/a | nothing is unpacked |
| 5.2.6 | 3 | n/a | the server opens no image |
| 5.3.1 | 1 | pass | file chunks are on a disk volume or in S3, never in a folder that is served; without MongoDB they are in memory |
| 5.3.2 | 1 | pass | the server builds no path from input; the apps clean the name before saving (`FileSaver.safeName`) |
| 5.3.3 | 3 | n/a | nothing is unpacked |
| 5.4.1 | 2 | pass | the name comes from the sealed header, is cleaned by the client and given through the `download` attribute; the server serves only numbered ciphertext chunks |
| 5.4.2 | 2 | pass | control and bidirectional characters removed, 255 characters at most |
| 5.4.3 | 2 | deviation | a server that cannot read files cannot scan them; see deviations |

### V6 Authentication

| # | L | Verdict | Where, or why |
|---|---|---|---|
| 6.1.1 | 1 | pass | `docs/api.md`, "Connect codes": the wrong-code budget per address and for the server, and why a person cannot be locked out by name (there are none) |
| 6.1.2 | 2 | n/a | no passwords |
| 6.1.3 | 2 | pass | link, QR code, connect code and Nearby are described together in `docs/api.md`, "Trust" |
| 6.2.1 | 1 | n/a | no accounts, no passwords |
| 6.2.2 | 1 | n/a | no passwords |
| 6.2.3 | 1 | n/a | no passwords |
| 6.2.4 | 1 | n/a | no passwords |
| 6.2.5 | 1 | n/a | no passwords |
| 6.2.6 | 1 | n/a | no password entry (a secret being sent is masked with dots) |
| 6.2.7 | 1 | n/a | no passwords |
| 6.2.8 | 1 | n/a | no passwords |
| 6.2.9 | 2 | n/a | no passwords |
| 6.2.10 | 2 | n/a | no passwords |
| 6.2.11 | 2 | n/a | no passwords |
| 6.2.12 | 2 | n/a | no passwords |
| 6.3.1 | 1 | pass | 10 wrong codes a minute an address, 100 to 2 000 for the server (`guessBudget.ts`) |
| 6.3.2 | 1 | n/a | no accounts |
| 6.3.3 | 2 | n/a | no accounts: a bridge opens for whoever holds its link key |
| 6.3.4 | 2 | pass | every way in ends in the same claim token and the same rules |
| 6.3.5 | 3 | pass | the owner sees each device that typed the code and each view spent (event and notification) |
| 6.3.6 | 3 | n/a | no email |
| 6.3.7 | 3 | n/a | no credentials to change |
| 6.3.8 | 3 | pass | a wrong, used or expired code all answer `code_invalid` |
| 6.4.1 | 1 | pass | a connect code is random (`randomInt`), lives for 60 seconds (`BRIDGE_CONNECT_CODE_TTL_SECONDS`) and works once |
| 6.4.2 | 1 | n/a | no hints or questions |
| 6.4.3 | 2 | n/a | no passwords |
| 6.4.4 | 2 | n/a | no enrolled factors |
| 6.4.5 | 3 | n/a | nothing to renew |
| 6.4.6 | 3 | n/a | no administrators |
| 6.5.1 | 2 | pass | a code is taken by the first device that types it |
| 6.5.2 | 2 | deviation | the code is kept as it is, in MongoDB or in memory, for 60 seconds (`BRIDGE_CONNECT_CODE_TTL_SECONDS`); see deviations |
| 6.5.3 | 2 | pass | `crypto.randomInt` |
| 6.5.4 | 2 | pass | 24^6, about 27 bits |
| 6.5.5 | 2 | pass | 60 seconds (`BRIDGE_CONNECT_CODE_TTL_SECONDS`) |
| 6.5.6 | 3 | pass | the owner ends a bridge and every token with it (Revoke, End, Delete) |
| 6.5.7 | 3 | n/a | no biometrics |
| 6.5.8 | 3 | n/a | no TOTP |
| 6.6.1 | 2 | n/a | no phone or SMS |
| 6.6.2 | 2 | pass | a code belongs to one session and one commitment to the owner's key |
| 6.6.3 | 2 | pass | as 6.3.1; the code alone opens nothing: the owner confirms the device and four emoji |
| 6.6.4 | 3 | pass | notifications are limited (one a pair a minute, six an hour); the four emoji are the number match |
| 6.7.1 | 3 | n/a | no certificates of users |
| 6.7.2 | 3 | n/a | no challenge protocol |
| 6.8.1 | 2 | n/a | no identity provider |
| 6.8.2 | 2 | n/a | no identity provider |
| 6.8.3 | 2 | n/a | no SAML |
| 6.8.4 | 2 | n/a | no identity provider |

### V7 Session Management

| # | L | Verdict | Where, or why |
|---|---|---|---|
| 7.1.1 | 2 | pass | a token lives as long as its bridge (at most 3 days, 259200 seconds); this document, "Tokens" |
| 7.1.2 | 2 | pass | a bridge gives out at most 10 views; streams are 16 per bridge and 64 per address |
| 7.1.3 | 2 | n/a | no federation |
| 7.2.1 | 1 | pass | only the server checks tokens |
| 7.2.2 | 1 | pass | a token is made for each bridge and each reader |
| 7.2.3 | 1 | pass | 256 random bits (`randomBytes(32)`), stored as SHA-256 (`hashToken`, `timingSafeEqual`). The connect claim token is plaintext only until the guest's one-shot poll |
| 7.2.4 | 1 | pass | every claim makes a new token |
| 7.3.1 | 2 | deviation | no idle timeout; the bridge's own end is the limit. See deviations |
| 7.3.2 | 2 | pass | the bridge's time to live |
| 7.4.1 | 1 | pass | an expired or deleted bridge answers no token |
| 7.4.2 | 1 | pass | deleting the bridge ends every token on it |
| 7.4.3 | 2 | n/a | no factors to change |
| 7.4.4 | 2 | pass | Revoke, End and Delete on the bridge's page and in the Shared list |
| 7.4.5 | 2 | deviation | the operator has no list of bridges and no way to end one. MongoDB keeps them across a restart; wiping the volume and the blob store ends all. Without MongoDB a restart ends all. See deviations |
| 7.5.1 | 2 | n/a | no account attributes |
| 7.5.2 | 2 | deviation | the owner sees who is on the bridge and can end it for everyone, not one reader's token. See deviations |
| 7.5.3 | 3 | pass | handing the key to a second device needs the owner's press after the emoji match |
| 7.6.1 | 2 | n/a | no federation |
| 7.6.2 | 2 | pass | a view is spent only by the person's own press (Open, Download, Join), never on page load |

### V8 Authorization

| # | L | Verdict | Where, or why |
|---|---|---|---|
| 8.1.1 | 1 | pass | `docs/api.md`: the token each route needs |
| 8.1.2 | 2 | pass | `docs/api.md`: what the preview shows without a token, what a view shows with one |
| 8.1.3 | 3 | pass | the network address is used for limits, Nearby rooms and the "other network" notice (threat-model.md, "Behind a proxy") |
| 8.1.4 | 3 | pass | as 8.1.3 |
| 8.2.1 | 1 | pass | each route asks `authenticate` or `requireOwner` |
| 8.2.2 | 1 | pass | a token opens one bridge; tested with another bridge's token on every route |
| 8.2.3 | 2 | pass | the preview has no ciphertext, id, name or size |
| 8.2.4 | 3 | pass | per-address limits as documented |
| 8.3.1 | 1 | pass | the server decides; `secret` bridges refuse a reader's post with 403 |
| 8.3.2 | 3 | pass | MongoDB: a snapshot transaction, optimistic `v`, `w: 'majority', j: true`. Memory: one turn of the event loop. The next request sees the change |
| 8.3.3 | 3 | pass | Nearby hands a bridge over only with the owner's own token |
| 8.4.1 | 2 | pass | bridges are the tenants; nothing reaches across them |
| 8.4.2 | 3 | n/a | no administrative interface |

### V9 Self-contained Tokens

| # | L | Verdict | Where, or why |
|---|---|---|---|
| 9.1.1 | 1 | n/a | Bridge accepts no self-contained token |
| 9.1.2 | 1 | n/a | as above |
| 9.1.3 | 1 | n/a | as above |
| 9.2.1 | 1 | n/a | as above |
| 9.2.2 | 2 | n/a | as above |
| 9.2.3 | 2 | n/a | as above |
| 9.2.4 | 2 | n/a | as above |

### V10 OAuth and OIDC

All 36 requirements (10.1.1 to 10.7.3) are not applicable: Bridge has no OAuth or OpenID Connect.

### V11 Cryptography

| # | L | Verdict | Where, or why |
|---|---|---|---|
| 11.1.1 | 2 | pass | this document, "Keys"; `docs/format.md` |
| 11.1.2 | 2 | pass | `encryption.md` and this document, "Keys" |
| 11.1.3 | 3 | pass | ESLint lets cryptography exist only in `web/src/crypto/` and names the server files that may import `node:crypto` |
| 11.1.4 | 3 | pass | `docs/post-quantum.md`: the exchange is hybrid today; the move to the platforms' own ML-KEM is planned |
| 11.2.1 | 2 | deviation | Web Crypto and Node's `crypto`; ML-KEM comes from `@noble/post-quantum`, which has no independent audit. See deviations |
| 11.2.2 | 2 | pass | a version and a suite byte in every envelope and exchanged key (`docs/format.md`) |
| 11.2.3 | 2 | pass | AES-256, SHA-256, P-256, ML-KEM-768 |
| 11.2.4 | 3 | pass | the platforms' primitives; tokens compared with `timingSafeEqual` |
| 11.2.5 | 3 | pass | one `DecryptError` for every failure; AES-GCM has no padding to probe |
| 11.3.1 | 1 | pass | AES-GCM only |
| 11.3.2 | 1 | pass | AES-256-GCM |
| 11.3.3 | 2 | pass | authenticated, and bound to its place by additional data |
| 11.3.4 | 3 | pass | a random 96-bit IV per text under a key of one bridge (at most 1000 messages on one bridge); a chunk's IV comes from its index under a key of its own file |
| 11.3.5 | 3 | n/a | no separate MAC |
| 11.4.1 | 1 | pass | SHA-256, HKDF-SHA-256 |
| 11.4.2 | 2 | n/a | no passwords are stored |
| 11.4.3 | 2 | pass | commitments and token hashes are SHA-256 |
| 11.4.4 | 2 | n/a | no key is made from a password |
| 11.5.1 | 2 | pass | bridge ids 160 bits, tokens 256, message ids 128, all from the system generator. A session or offer id (96 bits) is a name, not a secret: every call on it needs a token |
| 11.5.2 | 3 | pass | the operating system's generator |
| 11.6.1 | 2 | pass | ECDH P-256 through Web Crypto, ML-KEM-768 (FIPS 203) |
| 11.6.2 | 3 | pass | as above, combined with HKDF over the whole transcript |
| 11.7.1 | 3 | deviation | no memory encryption; see deviations |
| 11.7.2 | 3 | pass | keys cannot be exported, a shown secret hides itself, the server never holds plaintext |

### V12 Secure Communication

| # | L | Verdict | Where, or why |
|---|---|---|---|
| 12.1.1 | 1 | pass | TLS 1.3 only in `docker/nginx` (1.2 with `BRIDGE_TLS_MIN_VERSION=1.2`); TLS 1.2 and 1.3 on the official site |
| 12.1.2 | 2 | pass | TLS 1.2 only with ECDHE and AES-GCM or ChaCha20-Poly1305, no session tickets (0.32.58); not measured from outside yet, see open items |
| 12.1.3 | 2 | n/a | no client certificates |
| 12.1.4 | 3 | deviation | Let's Encrypt has ended OCSP; its certificates carry no responder to staple from |
| 12.1.5 | 3 | open | Encrypted Client Hello is not on; see open items |
| 12.2.1 | 1 | pass | HTTPS only; HSTS |
| 12.2.2 | 1 | pass | Let's Encrypt |
| 12.3.1 | 2 | pass | APNs over TLS (HTTP/2), deploys over SSH, the registry over TLS |
| 12.3.2 | 2 | pass | Node checks the certificate; nothing switches that off |
| 12.3.3 | 2 | deviation | nginx speaks plain HTTP to the server over a private Docker network on the same machine. See deviations |
| 12.3.4 | 2 | n/a | no TLS between internal services (12.3.3) |
| 12.3.5 | 3 | deviation | as 12.3.3 |

### V13 Configuration

| # | L | Verdict | Where, or why |
|---|---|---|---|
| 13.1.1 | 2 | pass | this document, "What the server talks to" |
| 13.1.2 | 3 | pass | as above |
| 13.1.3 | 3 | pass | as above |
| 13.1.4 | 3 | pass | this document, "Secrets" |
| 13.2.1 | 2 | pass | APNs takes a signed token renewed every 40 minutes |
| 13.2.2 | 2 | pass | the container runs as uid 65532, with no shell, no capabilities, a read-only file system and no new privileges (`docker/Dockerfile`, `docker/compose.yaml`); nginx and lego beside it as uid 101, MongoDB as uid 999, the same way |
| 13.2.3 | 2 | pass | no default credential exists |
| 13.2.4 | 2 | pass | the server opens connections to two fixed Apple hosts, to the configured MongoDB, and to S3 when that is the blob store, and nothing a request names; there is no firewall rule for it, see open items |
| 13.2.5 | 2 | pass | as 13.2.4 |
| 13.2.6 | 3 | pass | one HTTP/2 session an origin, 10 s a request, no retry (`push.ts`) |
| 13.3.1 | 2 | deviation | secured pipeline variables and root-only files, no vault. See deviations |
| 13.3.2 | 2 | pass | the APNs key is mode 0640, group 65532, in its own directory; the MongoDB key file and admin password are mode 0400, uid 999, and are not mounted into bridge; the bridge password is mode 0640, group 65532; the DNS token is root-only and not mounted into nginx |
| 13.3.3 | 3 | deviation | no security module on the server; the keys that matter never reach it |
| 13.3.4 | 3 | open | secrets are rotated by hand on the schedule in "Secrets"; nothing expires them |
| 13.4.1 | 1 | pass | `.git` is not in the image (`.dockerignore`); `docker/check-image.sh` refuses the push if the filesystem contains one |
| 13.4.2 | 2 | pass | `NODE_ENV=production`; the web inspector only in debug builds of the apps |
| 13.4.3 | 2 | pass | no listing (403 on the live site) |
| 13.4.4 | 2 | pass | 405 |
| 13.4.5 | 2 | pass | `/api/health` alone, and it says only `ok` |
| 13.4.6 | 3 | pass | `server_tokens off` (0.32.58; the proxy used to name its version) |
| 13.4.7 | 3 | deviation | any unknown address gets the page (it is a single-page app); files are served from the build folder only |

### V14 Data Protection

| # | L | Verdict | Where, or why |
|---|---|---|---|
| 14.1.1 | 2 | pass | this document, "Data" |
| 14.1.2 | 2 | pass | this document, "Data" |
| 14.2.1 | 1 | pass | tokens in headers, the key in the fragment, which is never sent |
| 14.2.2 | 2 | pass | `Cache-Control: no-store` on the API; the proxy caches nothing |
| 14.2.3 | 2 | pass | no analytics, no third-party script; a map provider gets coordinates only after the person's press |
| 14.2.4 | 2 | pass | as "Data" says, with tests |
| 14.2.5 | 3 | deviation | as 13.4.7; the page holds nothing personal and is `no-cache` |
| 14.2.6 | 3 | pass | the preview shows the least; a secret is dots until the eye is pressed |
| 14.2.7 | 3 | pass | a bridge ends by time, by views or by its owner; the sweep runs every 30 s |
| 14.2.8 | 3 | deviation | a file is sealed as it is; Bridge does not open it to strip metadata, and the server cannot |
| 14.3.1 | 1 | pass | tokens and the tab's key are dropped when a bridge ends or is revoked; the decrypted text when the person leaves |
| 14.3.2 | 2 | pass | `no-store` |
| 14.3.3 | 2 | deviation | the link key is kept in `sessionStorage` for the tab. See deviations |

### V15 Secure Coding and Architecture

| # | L | Verdict | Where, or why |
|---|---|---|---|
| 15.1.1 | 1 | pass | `SECURITY.md`, "Dependencies" |
| 15.1.2 | 2 | pass | `package-lock.json` is the inventory, `npm run sbom` prints it as CycloneDX; `third-party.md` for fonts and icons |
| 15.1.3 | 2 | pass | this document, "Costly work" |
| 15.1.4 | 3 | pass | this document, "Risky parts" |
| 15.1.5 | 3 | pass | this document, "Risky parts" |
| 15.2.1 | 1 | pass | `npm audit` is clean (0.32.58); the pipeline fails on a high finding. The CLI's runtime dependencies pass `pip-audit` in GitHub CI, which fails on any finding |
| 15.2.2 | 2 | pass | limits on every costly call |
| 15.2.3 | 2 | pass | the image holds the built server and site, no tests or the source tree; no shell and no npm |
| 15.2.4 | 3 | pass | one public registry, a lock file with integrity hashes, no install scripts in the image build, the shared package is a workspace; base images and CI actions are pinned by digest or commit; every image is scanned before it is pushed (`docker/check-image.sh`) |
| 15.2.5 | 3 | pass | the server in its own container without privileges; ML-KEM only inside the hybrid |
| 15.3.1 | 1 | pass | answers are built field by field (`view`, `preview`) |
| 15.3.2 | 2 | pass | the HTTP/2 client follows no redirect |
| 15.3.3 | 2 | pass | schemas refuse unknown fields |
| 15.3.4 | 2 | pass | `BRIDGE_TRUST_PROXY`, `BRIDGE_CLIENT_IP_HEADER` where the platform names the visitor in its own header, and the proxy's real-address rules |
| 15.3.5 | 2 | pass | strict TypeScript, `===`, no coercion in schemas |
| 15.3.6 | 2 | pass | `Map` and `Set` for everything keyed by input |
| 15.3.7 | 2 | pass | unknown query parameters are refused; tokens are read from headers only |
| 15.4.1 | 3 | n/a | one thread |
| 15.4.2 | 3 | pass | check and act in one snapshot transaction, or one turn of the event loop without MongoDB |
| 15.4.3 | 3 | n/a | no locks |
| 15.4.4 | 3 | n/a | no threads |

### V16 Security Logging and Error Handling

| # | L | Verdict | Where, or why |
|---|---|---|---|
| 16.1.1 | 2 | pass | this document, "Logs" |
| 16.2.1 | 2 | deviation | a line says when, which route and what answer, and on purpose not who. See deviations |
| 16.2.2 | 2 | pass | pino writes UTC milliseconds; nginx writes the offset |
| 16.2.3 | 2 | pass | standard output and the proxy's two files, nothing else |
| 16.2.4 | 2 | pass | JSON lines |
| 16.2.5 | 2 | pass | no body, token, address, id or query reaches a line |
| 16.3.1 | 2 | pass | a refused token is a 401 or 403 line with its route (no identity exists to log) |
| 16.3.2 | 2 | pass | as 16.3.1; every request has its line |
| 16.3.3 | 2 | pass | 400, 413 and 429 lines; policy violations (0.32.58) |
| 16.3.4 | 2 | pass | 500s, failed notifications, and the last-resort handlers (0.32.58) |
| 16.4.1 | 2 | pass | JSON encoding; nginx escapes |
| 16.4.2 | 2 | deviation | root and Docker on the same machine can read and change the log |
| 16.4.3 | 2 | open | the log is not sent to another system; see open items |
| 16.5.1 | 2 | pass | fixed messages; the framework's wording stays in the log |
| 16.5.2 | 2 | pass | a failed notification changes nothing else |
| 16.5.3 | 2 | pass | a rule throws before it changes state |
| 16.5.4 | 3 | pass | `lastResort.ts` and the guarded sweep (0.32.58) |

### V17 WebRTC

All 12 requirements (17.1.1 to 17.3.2) are not applicable: Bridge has no WebRTC.

## How to keep it true

- A change that touches a control named here re-checks the rows of its chapter, as `.cursor/rules/docs-with-code.mdc` requires, and a row whose answer changes is rewritten.
- A new route, header, stored value, outside connection, dependency, log line or secret is read against the chapter that covers it (in the table below) before it is released.
- "Pass" names where the control is. A control without a test or a place in the code is not a pass.
- A deviation is a decision: it has a reason in [Deviations, and why](#deviations-and-why). An open item has an owner and a condition ([Open](#open)).
- When ASVS publishes a new version, the table is redone from its text.

| New | Chapter that covers it |
|---|---|
| route | V4 and V8 |
| header | V3 |
| stored value | V14 |
| outside connection | V13 |
| dependency | V15 |
| log line | V16 |
| secret | V13 |
