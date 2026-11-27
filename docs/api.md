# Bridge API

Base path `/api`. Bodies and responses are JSON, except file chunks, which travel as raw bytes (`application/octet-stream`). Every ciphertext is an envelope of [format.md](format.md) (version 3) — base64url without padding inside JSON; the server never validates or decrypts it. Every response carries `Cache-Control: no-store`, except the event streams, which carry `no-cache, no-transform`.

The client binds each ciphertext to its place with AES-GCM additional data (not stored, must match on decryption), and the byte layouts, the labels, the padding, the order numbers and the checks a reader makes are all in [format.md](format.md), with [test vectors](test-vectors.json). In short: a text, a file header or a deletion mark is padded to a size class and sealed under a key derived from the link key, bound to the bridge, the message id, the `from` the server reports, its kind and its place in its writing device's run (so a server cannot move a message to another bridge, replay it under another id, pass it off as the other side's, or reorder the run without a reader noticing); a file chunk is bound to its file's nonce, its index, the count and whether it is the last; a wrapped key is bound to the hash of its whole exchange (`passwork-bridge/hybrid/v3 ‖ 0x00 ‖ SHA-256(transcript)`, see [post-quantum.md](post-quantum.md)). The message id is chosen by the sender: 16 random bytes, 22 base64url characters; a client refuses to open a message whose id is anything else, and one that is not an envelope of version 3 with a message that says it was made by another version of Bridge.

Authentication is a bearer token in `Authorization: Bearer <token>`:

| Token | Who holds it | How it is obtained |
|---|---|---|
| owner token | the device that created the bridge | `POST /bridges` |
| claim token | a reader | `POST /bridges/:id/claims` (spends a view) or a completed connect session |
| poll token | the second device during pairing | `POST /connect` |
| nearby token | a page with nearby open | the `hello` event of `GET /nearby` |

Errors: `{ "error": code, "message": text }` with HTTP status.

| code | status | when |
|---|---|---|
| `bad_request` | 400 | validation failed (details in `message`) |
| `unauthorized` | 401 | token missing |
| `forbidden` | 403 | token does not open this bridge, or the action needs the owner |
| `not_found` | 404 | no such bridge / message / session |
| `code_invalid` | 404 | connect code wrong, used or expired |
| `expired` | 410 | the bridge passed its time-to-live; within about 30 seconds the server removes it, and from then on the answer is `not_found` |
| `view_limit` | 410 | no views left |
| `payload_too_large` | 413 | text above `BRIDGE_MAX_BODY_BYTES`, file above `BRIDGE_MAX_FILE_BYTES`, or a request body far above a chunk (a chunk a little over 4 MiB + 19 bytes is a `400`) |
| `conflict` | 409 | a step out of order or done twice: a nearby step (accept before answer, key before accept), a message id already taken on the bridge, a second guest key, reveal or key hand-over on a connect session |
| `rate_limited` | 429 | slow down (also: more than 4 unfinished uploads from one side of a bridge, more than 3 open nearby offers, more than 16 event streams on one bridge or 64 from one address) |
| `nearby_full` | — | 32 devices on one network already, or the server-wide limit of 10 000 open Nearby devices. Never an HTTP answer: the Nearby stream opens with `200` and carries it as the `full` event, then ends |
| `internal` | 500 | a fault in the server; `message` says nothing of it. Not part of `ErrorCode`: a client treats any code it does not know as this |
| `storage_full` | 507 | the server holds `BRIDGE_MAX_STORAGE_BYTES` of ciphertext already, or a count limit is reached (50 000 bridges, 1 000 messages on one bridge); try later |

## Bridges

### `POST /bridges`
Body `{ "ttlSeconds": 60…259200, "maxViews": 1…10, "mode": "secret" | "chat" }` (`mode` defaults to `secret`: recipients can only read; `chat` lets both sides post) → `201 { bridgeId, ownerToken, createdAt, expiresAt, maxViews, mode }`.

### `GET /bridges/:id` (owner or claim token)
→ `{ id, createdAt, expiresAt, maxViews, mode, views, role: "owner"|"guest", messages: Message[] }`

`Message` is one of

- `{ id, createdAt, from: "owner"|"guest", kind: "text", body }` — `body` is the encrypted text;
- `{ id, createdAt, from, kind: "file", header, chunks, size }` — `header` is the encrypted file header, `chunks` the number of encrypted chunks, `size` their total bytes. The bytes are fetched chunk by chunk (below).

### `GET /bridges/:id/preview` (no token)
What the link alone may show before anyone opens it: `{ mode, expiresAt, maxViews, views, hasText, hasFile }`. It spends no view and returns no ciphertext, no file header (so no name or size), no message id and no token; the response is `Cache-Control: no-store`. A bridge with no view left answers `410 view_limit` as a claim would, an unknown one `404`, an expired one `410 expired`. The web page calls it on load to draw the sealed card; asking any number of times changes nothing. Anyone who holds the bridge id (27 random characters) can read it, so it shows the kind of bridge, whether there is text or a file, the expiry and the view counts to them: the same exposure the claim route already has, and it carries nothing that opens the content.

### `POST /bridges/:id/claims` (no token)
A reader opens the bridge. Spends one view. → `201 { claimToken, view }`. This spends a view and returns what was sealed (the connect-code and Nearby key hand-over also spends one, see below). The web client sends it only from the person's own click: the Open secret button on a text, Download on a file, or the button that joins a chat — never on page load, so a chat app, a mail scanner or a link preview that fetches the link and runs its script (it can see the key in the fragment) spends nothing and reads nothing. One click makes one claim; hiding and showing the text again, a reload in the same tab, and further downloads reuse the claim token and spend no more.

### `POST /bridges/:id/messages` (owner or claim token)
The sender chooses the message `id` (22 base64url characters, 128 random bits), since the ciphertext is bound to it; an id that is taken is `409 conflict`, one of the wrong shape `400`. Text: body `{ "id": id, "kind": "text", "body": ciphertext }`. File: body `{ "id": id, "kind": "file", "header": ciphertext, "upload": uploadId }` once every chunk of the upload has arrived (see Files). On a `secret` bridge a claim token gets `403 forbidden`. → `201 Message`. Recipients receive the `message` event only when the whole file is stored.

## Files

Files of up to 100 MB (`BRIDGE_MAX_FILE_BYTES`) are cut into chunks of 4 MiB of plaintext (the last one shorter; an empty file is one empty chunk). Each chunk is encrypted on its own under a key derived for its file — `version ‖ suite ‖ flags ‖ AES-256-GCM(chunk)`, 19 bytes larger than the plaintext, with an IV that is derived from its index — with additional authenticated data that holds the file's `nonce` (a random value from the encrypted header), the index, the count and the last-chunk flag ([format.md §2.2](format.md)). A server that reorders, swaps, truncates or mixes chunks therefore makes decryption fail. The encrypted header is JSON `{ name, type, size, chunkBytes, nonce }`, padded like a text.

### `POST /bridges/:id/uploads` (a token that may post)
Body `{ "chunks": 1…25, "size": total ciphertext bytes }` → `201 { uploadId, chunkBytes }`. Nothing is stored or counted until chunks arrive; an upload nobody finishes is dropped after an hour.

### `PUT /bridges/:id/uploads/:uploadId/chunks/:index`
Raw encrypted chunk, `Content-Type: application/octet-stream`, at most 4 MiB + 19 bytes → `204`. Chunks can arrive in any order; sending an index again replaces it, so a failed request can simply be retried.

### `GET /bridges/:id/messages/:messageId/chunks/:index` (owner or claim token)
→ `200` raw encrypted chunk, `Cache-Control: no-store`.

Chunk requests have their own rate limit (`BRIDGE_CHUNK_RATE_LIMIT_PER_MINUTE`, 600 by default).

### `DELETE /bridges/:id/messages/:messageId` (owner) → `204`. A file's chunks go with it. The server cannot tell a removal the owner meant from one it made itself, so a client first posts a *deletion mark* — an ordinary `text` message whose sealed content is the place of the message about to go ([format.md §5](format.md)) — and readers use it to tell the hole from a dropped message. The mark stays on the bridge, hidden by the clients.
### `DELETE /bridges/:id` (owner) → `204`. Everyone with the bridge open receives `deleted`.

### `POST /bridges/:id/push` (owner or claim token) → `204`
The native app on either side asks to be notified about the bridge while it is closed. Body `{ "token": <APNs device token, hex>, "env": "sandbox" | "production" }` (`sandbox` for builds from Xcode). The owner hears when someone opens the secret or joins the chat; each side hears of the other side's messages. A notification says only that it happened (“New message — In your secure chat”) and carries `bridgeId` and `event` (`opened`, `message`); never a message, a file name or a key. At most eight devices per bridge (`rate_limited`); the tokens go with the bridge. A server without APNs settings (docs/self-hosting.md) accepts the call and sends nothing.

### `GET /bridges/:id/events?device=<optional, ≤ 80 chars>` with `Authorization: Bearer <owner or claim token>`
Server-Sent Events. `device` is what the page runs on (“iPhone · Safari”), shown to the other side; it is optional and kept only while the bridge lives. Frames are `event: <type>` + `data: <json>`:

- `message` `{ type, message }`
- `message-deleted` `{ type, messageId }`
- `views` `{ type, views, maxViews }`
- `connect-request` `{ type, sessionId, guestPublicKey, device, sameNetwork }` (owner side of pairing; `device` is how the joining device describes itself, `sameNetwork` whether the server saw it come from the owner's network — computed by the server from the two addresses, never from what a client says)
- `presence` `{ type, owner, guest }` — each side `{ online, device, changedAt }`: whether a page of that side has the stream open, the device it reported, when it last came or went. Sent when the stream opens and whenever either side comes or goes.
- `deleted` `{ type }` — the stream closes afterwards

A comment line `: ping` is sent every 25 s.

## Pairing a second device (connect code)

The keys are fixed-size, canonical base64url values (no padding, the unused bits zero); anything else is a `400`: owner public key 67 bytes (90 characters), guest public key 1 251 bytes (1 668 characters), wrapped key 1 150 bytes (1 534 characters). Their layout is in [format.md §7](format.md) and [post-quantum.md](post-quantum.md); the server checks the sizes, the version and suite bytes and the point tag, not the cryptography.

A code is a one-time capability, so the pairing is the same commit-then-reveal as Nearby, with its own labels (a commitment made for one flow cannot be passed off in the other):

1. Owner: `POST /bridges/:id/connect-codes` body `{ "ownerKeyHash": <commitment> }` → `201 { sessionId, code, expiresAt }`. `ownerKeyHash` is the base64url SHA-256 of `passwork-bridge/connect/commit/v2 ‖ 0x00 ‖ ownerPublicKey` (32 bytes, 43 characters); the key itself is not sent yet. Codes are six letters from `ABCDEFGHJKLMNPQRSTUVWXYZ`, shown as `ABC-DEF`, valid 60 s. Refused with `view_limit` when no views are left.
2. Guest: `POST /connect` body `{ "code": "ABC-DEF" }` → `201 { sessionId, pollToken, ownerKeyHash }`. The code is taken by the first device that types it (a second one gets `code_invalid`); the device now holds the owner's commitment and has sent nothing of its own. Spends nothing. Wrong codes are limited per address (10 a minute) and over the whole server: the fewer codes are open (typed by nobody yet), the more wrong tries the server answers in a minute, between 100 and 2 000, so that a guesser's chance stays near one in 600 a minute; past that every attempt gets `429` until the minute is over. Only open codes count, so devices that already typed theirs do not lower the ceiling.
   Guest, next: `POST /connect/:sessionId/key` with `Authorization: Bearer <pollToken>` body `{ "publicKey": <guest public key>, "device": "iPhone · Safari" }` (`device` optional, ≤ 80 characters) → `204` (`409` for a second key, `400` for a key of the wrong shape). Only now does the owner's stream receive `connect-request` (with `sameNetwork`). The order matters: the commitment reaches the device before its key leaves it, so a server that stands in between has to choose the key it shows the owner before it has seen the owner's key (see Trust).
3. Owner: `POST /bridges/:id/connect-codes/:sessionId/reveal` body `{ "ownerPublicKey": <owner public key> }` → `204`, only after the device sent its key (`400` before; `409` for a second reveal). The server checks the key against `ownerKeyHash` (`400` if it differs). The guest checks the hash again before it trusts the key. Both screens now show four emoji from SHA-256 over `passwork-bridge/connect/sas/v2 ‖ 0x00 ‖ ownerPublicKey ‖ guestPublicKey` (24 bits). The owner's page says so when the joining device is not on its network.
4. Owner, only after the person pressed “Match”: encapsulate to the guest's ML-KEM key, derive the shared key and wrap the bridge key as described in [post-quantum.md](post-quantum.md); `POST /bridges/:id/connect-codes/:sessionId/key` body `{ "wrappedKey": <wrapped key> }` → `204`. This spends one view (`410 view_limit` when none is left; `409` if the session already has its key; `400` before the reveal); a device the owner refused costs no view and never gets a claim token.
5. Guest: `GET /connect/:sessionId` with `Authorization: Bearer <pollToken>` → `{ "status": "waiting" }` until the owner revealed, then `{ "status": "revealed", ownerPublicKey }` (the guest shows its emoji, then keeps polling), then `{ "status": "ready", bridgeId, ownerPublicKey, wrappedKey, claimToken }`. The answer is one-shot: the session is deleted on delivery.

## Nearby (devices on the same network)

A device with Bridge open on any page holds a *presence*; devices behind the same network address — the IPv4 address, or the /64 prefix of an IPv6 one — see each other under made-up names (“Teal Otter”) and the device type their page reports. A bridge is handed over with the same hybrid exchange as a connect code, without the code; the server relays public keys and the wrapped key only.

### `GET /nearby?device=<label>&name=<preferred>` → `text/event-stream`
Opens this page's presence for as long as the stream lives. `device` (≤ 80 chars, kept to letters, digits and `·.-()`, cut to 40) is shown to the others; `name` asks to keep a previous name if it is one of ours and free.

The headers `X-Push-Token` and `X-Push-Env` come from the native app (never the URL: an unknown query parameter is refused) when the person allows notifications (as for `POST /bridges/:id/push`). Its presence then falls asleep instead of leaving when the stream closes: it stays on the network’s list for up to 6 hours, an offer to it arrives as a notification (“Teal Otter nearby — Wants to send you a secret…”, with `offerId` and `event: nearby`), and the app opening again with the same token gets its presence back — same id and name — with the offers waiting for it. Offers it made, and exchanges it was in the middle of, close with `gone`. Sleeping apps do not count toward the 32 devices of a network, at most 8 sleep in one network at a time (the oldest makes way), and notifications are limited: one per pair a minute, six an hour to one app and six an hour caused by one device. An offer that gets no notification is still delivered when the app opens. Events:

| event | data | for |
|---|---|---|
| `hello` | `{ me: { id, name, device }, token }` | first; `token` authorises this page's calls below |
| `peers` | `{ peers: [{ id, name, device }] }` | whenever someone on the network comes or goes |
| `offer` | `{ offerId, from, ownerKeyHash, mode, expiresAt }` | the device offered a bridge (a commitment to the owner's key, not the key) |
| `answer` | `{ offerId, guestPublicKey }` | the owner |
| `reveal` | `{ offerId, ownerPublicKey }` | the device offered to: the owner's key, after its answer |
| `accepted` | `{ offerId }` | the owner |
| `ready` | `{ offerId, bridgeId, wrappedKey, claimToken }` | the device offered to; one-shot |
| `closed` | `{ offerId, reason }` — `declined`, `cancelled`, `expired`, `gone`, `view_limit` | both |
| `full` | `{ message }` | 32 devices on one network already, or 10 000 on the whole server; the stream ends |

The calls take `Authorization: Bearer <token from hello>`:

1. Owner: `POST /nearby/offers` body `{ to, bridgeId, ownerToken, ownerKeyHash }` → `201 { offerId, expiresAt }`, where `ownerKeyHash` is the base64url SHA-256 of `passwork-bridge/nearby/commit/v2 ‖ 0x00 ‖ ownerPublicKey` (32 bytes). The device gets `offer` and does not yet know the key. One open offer per pair (a new one replaces the old), at most three open from one device, two minutes to complete. `view_limit` when no views are left.
2. That device: `POST /nearby/offers/:offerId/answer` body `{ guestPublicKey }` → `204`; the owner gets `answer`.
3. Owner: `POST /nearby/offers/:offerId/reveal` body `{ ownerPublicKey }` → `204`, only after the answer. The server checks the key against `ownerKeyHash` (`400` if it differs) and the device gets `reveal`; the device checks the hash again before it trusts the key. Both now show four emoji from SHA-256 over `passwork-bridge/nearby/sas/v2 ‖ 0x00 ‖ ownerPublicKey ‖ guestPublicKey` (six bits each from the first 24 bits, 64 emoji).
4. That device, once the person compared the emoji: `POST /nearby/offers/:offerId/accept` → `204` (`409` before the reveal); the owner gets `accepted`.
5. Owner: `POST /nearby/offers/:offerId/key` body `{ ownerToken, wrappedKey }` → `204`. Spends one view, exactly like opening the link; the device gets `ready` with a claim token and opens the bridge.

Either side: `POST /nearby/offers/:offerId/decline` → `204` (the other side gets `closed` with `declined` or `cancelled`). Leaving the page closes its offers with `gone`. Errors as above, plus `conflict` (409) for a step out of order.

## Trust

A link or a QR code carries the key itself: the server never sees it, and nothing the server does can read the bridge. The two device-to-device paths — connect codes and Nearby — go through the server for the *public keys*, and that is the limit of what they protect against:

- Against anyone who is not the server (another visitor, someone on the network, a leaked log) both paths are as safe as the link: the wrapped key only opens with the private keys of the device it was wrapped for, and the exchange is bound to both public keys, the flow and the session or offer. The exchange is post-quantum hybrid, so a recording of this traffic cannot be opened later with a quantum computer unless ML-KEM is broken too.
- A **dishonest server** could hand each side its own public key instead of the other's and read the bridge. Connect codes and Nearby both show four emoji derived from the two public keys on both screens for exactly this case. The owner commits to its key (a hash in the offer, or in the code's session) before the device sends its key and shows the key only afterwards, so a server that stands in between must fix the key it gives the device before it has seen the owner's key: it cannot search for a pair of keys that gives the same emoji. It gets one try per offer the person answers, and the two screens agree by luck with probability 2⁻²⁴ (one in 16 777 216). Two rules in the clients make that hold against a server that forges messages: the device declines any new offer while a dialog is on screen (so a server cannot repeat the try on its own), and the owner presses “Match” before the key is wrapped (an `accepted` event comes from the server and proves nothing; in a connect code the owner's yes is the only gate). In Nearby a device also refuses a key that arrives before its person pressed Accept; in a connect code the joining device keeps the key unopened until its person pressed “They match” too, so a server that answers `ready` at once opens nothing. It only works if the person really compares the emoji.

Anyone who must not trust the server at all should pass the link or the QR code.

## Calling the API from another origin

Browsers may call the API from the server's own pages, from the native apps' origin (`app://bridge`, which is always allowed) and from the origins the operator lists in `BRIDGE_CORS_ORIGINS`. A request that a browser marks as coming from any other site (`Sec-Fetch-Site: cross-site` or `same-site` without one of those origins in `Origin`) is refused with `403 forbidden` before any route runs. This also covers the calls CORS never asks about: `POST /bridges/:id/claims` has no body and no token, so without the check a page of another site could have its visitors' browsers spend a bridge's views. Clients that are not browsers (the CLI, curl) send no such header and are served as before. Preflight requests are answered for `GET`, `POST`, `PUT` and `DELETE` with the headers they ask for. Nothing here relies on cookies — every call carries its token — so the allowance only decides which pages a browser lets talk to the server.

## Content policy reports
`POST /csp-report` (no token; `application/csp-report` or `application/reports+json`, at most 16 KB, 30 a minute an address) → `204` whatever the body. Browsers send it when a page breaks the Content-Security-Policy or the Trusted Types report (`report-uri`, `report-to`). The server writes one log line per violation (at most five from one report) with the directive, the kind or origin of what was blocked, whether it was enforced, and for the site's own scripts the file and line; never the page's address (it would name a bridge), a sample of the script or the full blocked address.

## Health
`GET /health` → `{ ok: true }`, or `503 { ok: false }` while the store (MongoDB) or the blob store (disk, S3) cannot be reached: Bridge does not answer from an empty store in their place.

## Apple universal links
`GET /.well-known/apple-app-site-association` (and `/apple-app-site-association`) returns, for the apps named in `BRIDGE_APPLE_APP_IDS` (unset: the official app, `7FYJ4A5FZ7.com.passwork.bridge`; empty: no file, and the path is answered like any unknown one: the page, or `404` on a server without the web app), the file that lets the native apps open `/b/*` and `/connect` links from this host. See apps/apple/README.md.
