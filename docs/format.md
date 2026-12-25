# Bridge data format, version 3

This file is the whole specification of what a Bridge client puts on the wire and into a link: byte layouts, labels, encodings and the checks a reader must make. It is for people writing another client and for contributors: a client written from this file alone, and from [the test vectors](test-vectors.json), opens what the web client makes and the other way round.

The API around it (routes, tokens, limits) is [the API reference](api.md); the key exchange between two devices is built on the same pieces and described in [the post-quantum key exchange](post-quantum.md); why the choices were made is [ADR 0005](decisions/0005-format-v3.md).

> **Important:** There is no read-compatibility with version 2: a client reads version 3 only, and says so when it meets anything else.

On this page:

- [Conventions](#conventions)
- [1. The link key and the keys derived from it](#1-the-link-key-and-the-keys-derived-from-it)
- [2. The envelope](#2-the-envelope): [2.1 A message envelope](#21-a-message-envelope), [2.2 A chunk envelope](#22-a-chunk-envelope)
- [3. Padding](#3-padding)
- [4. The plaintext of the parts](#4-the-plaintext-of-the-parts)
- [5. Order and deletion](#5-order-and-deletion)
- [6. Files](#6-files)
- [7. Moving a key to a second device](#7-moving-a-key-to-a-second-device)
- [8. Labels in one place](#8-labels-in-one-place)
- [9. Test vectors](#9-test-vectors)
- [10. A draft kept on a device](#10-a-draft-kept-on-a-device)

## Conventions

- All integers are big-endian.
- `‖` is concatenation.
- `u16(n)`, `u32(n)` are 2 and 4 bytes.
- `lp(x) = u16(len(x)) ‖ x`.
- `ASCII(s)` is the bytes of a string.
- base64url is RFC 4648 §5 **without padding**, and a reader accepts only the canonical form (decoding and encoding again gives the same text) for the link key, every envelope, every public key and every wrapped key. A server that spells the same bytes another way gets a refusal, not a second reading.
- Random means a cryptographically secure generator.

## 1. The link key and the keys derived from it

A bridge has one **link key**: 32 bytes (`KEY_BYTES`, 256 bits). The browser puts it in the share link after `#` and does not send that part. A second device receives that same key only as the plaintext inside the wrapped key. A client that opens a link refuses a fragment that is not canonical base64url of exactly `KEY_BYTES`.

The link key is not used to encrypt. Two kinds of key are derived from it:

| Parameter | Value |
|---|---|
| Function | HKDF-SHA-256 (RFC 5869) |
| Salt | empty (zero-length, which HKDF-SHA-256 treats as 32 zero bytes) |
| Output | 32 bytes, each used as an AES-256-GCM key |

| Key | `info` |
|---|---|
| message key (texts, file headers, deletion marks) | `ASCII("passwork-bridge/v3/key/message")` |
| file key (the chunks of one file) | `ASCII("passwork-bridge/v3/key/file") ‖ 0x00 ‖ ASCII(fileNonce)` |

`fileNonce` is the 22-character text of the file's nonce (§6), not its decoded bytes.

## 2. The envelope

Every ciphertext Bridge makes — a text, a file header, a deletion mark, a file chunk — starts with the same three bytes:

```text
version(1) ‖ suite(1) ‖ flags(1)
```

| Byte | Value |
|---|---|
| `version` | `0x03`. |
| `suite` | `0x01`: AES-256-GCM with the keys of §1. `0x02` is reserved (a different AEAD, when Web Crypto has one); a reader refuses every suite it does not know. |
| `flags` | A bit set (below). |

| `flags` bit | Value | Meaning |
|---|---|---|
| Bit 0 | `0x01` | This is the last chunk of a file. |
| Bit 1 | `0x02` | The plaintext is padded (§3). |
| Bit 2 | `0x04` | This is a deletion mark (§5). |
| The other bits | zero | A reader refuses a byte with any of them set. |

A reader that finds another `version` or `suite` stops with a message that names the cause (a different version of Bridge), not with "wrong key". Anything shorter than its layout is refused before any cryptography.

### 2.1 A message envelope

Texts, file headers and deletion marks:

```text
envelope = version ‖ suite ‖ flags ‖ sender(8) ‖ seq(4) ‖ iv(12) ‖ ciphertext ‖ tag(16)
```

| Field | Content |
|---|---|
| `flags` | The flags of a text and of a file header are `0x02`; those of a deletion mark are `0x06`. A message envelope with any other flags is refused. |
| `sender` | 8 random bytes naming the writing device on this bridge. |
| `seq` | A `u32` counter of the messages that device has written there, starting at 0 (§5). |
| `iv` | 12 random bytes, new for every sealing. |
| `ciphertext ‖ tag` | The AES-GCM output over the **padded** plaintext (§3) with the message key and the additional data below. |

The JSON body of the API carries the envelope as base64url. Overhead: 43 bytes plus the padding.

Additional data:

```text
aad = ASCII("passwork-bridge/message") ‖ 0x00
    ‖ version ‖ suite ‖ flags
    ‖ lp(ASCII(bridgeId)) ‖ lp(ASCII(messageId))
    ‖ role(1) ‖ part(1)
    ‖ sender(8) ‖ seq(4)
```

| Field | Content |
|---|---|
| `bridgeId` | The id in the link. |
| `messageId` | Chosen by the sender: 16 random bytes as 22 base64url characters. A reader refuses a `messageId` that is not exactly 22 characters of `A–Z a–z 0–9 - _`. |
| `role` | `0x01` for the owner and `0x02` for a guest; it is the side the server reports as the author. |
| `part` | `0x01` for a text, `0x02` for a file header, `0x03` for a deletion mark. The flag bit 2 is set exactly when `part` is `0x03`. |

So a message opens only for the bridge, the id, the side, the kind, the device and the position it was written for.

### 2.2 A chunk envelope

A file is cut into chunks of 4 MiB of plaintext (`CHUNK_BYTES`; the last may be shorter; an empty file is one empty chunk):

```text
chunk = version ‖ suite ‖ flags ‖ ciphertext ‖ tag(16)
```

There is no IV in the envelope: the chunk's IV is derived (this is the STREAM construction of Tink and age, with a file key that is unique to the file):

```text
iv = 0x00 0x00 0x00 0x00 0x00 0x00 0x00 ‖ u32(index) ‖ last
```

where:

- `last` is `0x01` for the last chunk and `0x00` for every other;
- the flags of a chunk are `0x01` for the last chunk and `0x00` for the others, and a reader checks that the last chunk of the count, and only it, has the bit;
- chunks are not padded. Overhead: 19 bytes a chunk.

Additional data:

```text
aad = ASCII("passwork-bridge/file") ‖ 0x00
    ‖ version ‖ suite ‖ flags
    ‖ lp(ASCII(fileNonce)) ‖ u32(index) ‖ u32(count)
```

The file key (§1) is derived from the link key and the nonce, so no two files share a key and a derived IV is never used twice with the same key. A sender that is asked for the same chunk again (a retried upload) seals the same bytes; it refuses to seal different bytes under the same index.

## 3. Padding

The plaintext of a message is padded before sealing so that the server learns a size class, not a length:

```text
padded = u32(len(data)) ‖ data ‖ zeros
```

The total length of `padded` is `size(4 + len(data))`, where `size(n)` is:

- the smallest of 256, 1024 and 4096 that is at least `n`;
- for `n` above 4096, the Padmé length: with `E = floor(log2 n)`, `S = floor(log2 E) + 1`, `z = E − S`, `size(n) = (n + 2^z − 1) & ~(2^z − 1)`.

A reader checks that `padded` has exactly that length, that the stored `len` fits, and that every padding byte is zero; otherwise the message is refused.

> **Note:** A file's size is not hidden: the last chunk is not padded, and the upload is announced with the total size of the ciphertext, so the server knows the plaintext size to the byte.

## 4. The plaintext of the parts

- **Text**: UTF-8 of the text.
- **File header**: UTF-8 JSON `{"name": string, "type": string, "size": integer ≥ 0, "chunkBytes": integer ≥ 1, "nonce": string}`.
  - The reader checks the types, the integers (safe integers) and that `nonce` is exactly 22 characters of the base64url alphabet (it is used as text, §6).
  - It removes C0 and C1 control characters, DEL, the line and paragraph separators (U+2028, U+2029) and every bidirectional mark, override and isolate (U+061C, U+200E, U+200F, U+202A–U+202E, U+2066–U+2069) from `name`, and keeps at most 255 characters of it.
  - The writer does the same before it seals, so a header stays within the 4 096 size class (§3) and a header envelope within 5519 base64url characters (`FILE_HEADER_MAX_CHARS`).
- **Deletion mark**: `sender(8) ‖ seq(4)` of the message it removes. It is posted to the API as a message of kind `text`.

## 5. Order and deletion

### Runs

Each device writes its own run of messages:

- the 8 random bytes `sender` are made when a page first writes to a bridge;
- `seq` counts up from 0 by one for every text, file header and deletion mark that device writes there;
- a reload is a new device.

What a device seals and posts goes one at a time (a file that takes minutes to upload holds its turn), and a message that was not accepted by the server gives its `seq` back, so a failed send leaves no hole. A send that timed out after the server stored it is the one case that does ([the threat model](threat-model.md)).

### Reading a run

A reader that holds the message list opens every message and uses the place it **authenticated**, never the one the envelope shows.

- It checks, device by device, that the numbers are one run without a hole, a repeat or a step backwards, drops a message whose id it already has, and warns when the check fails.
- A message that does not open is not counted as present and is not hidden: it stays in the list as unreadable, the run has a hole where it should be, and the reader says that a message could not be read.
- Order is checked inside one device's run only; the interleaving of two devices' messages is the server's.

### Deletion marks

A message the owner removes is first covered by a **deletion mark**: a message with `part` `0x03` whose plaintext is the `sender` and `seq` of the removed one, taken from the place the owner authenticated when it opened that message. The removed message is then deleted on the server (when a bridge is full and has no room for the mark, the order is the other way round).

A reader treats a covered number as present, and hides a mark only once it has opened. A mark that does not open is an unreadable message, never a reason to hide anything, and the deletion flag of an envelope is not trusted on its own.

What this does not catch is in [the threat model](threat-model.md): a server can drop the newest messages of a run, or a whole bridge, and a person who holds the key can write a mark for anyone's message.

## 6. Files

The header (§4) carries the file's `nonce`. A writer makes it from 16 random bytes as 22 base64url characters, new for each file; a reader takes any 22 characters of the alphabet and uses them as text, in the key's `info` and the chunks' additional data, not as bytes.

Chunk `i` of `count` is sealed under the file key of that nonce (§1, §2.2). `count = max(1, ceil(size / chunkBytes))`, and a reader refuses a file whose `count` differs from the number of chunks the server holds, or whose chunks do not add up to `size`.

## 7. Moving a key to a second device

The bridge's link key is carried to a second device in a hybrid exchange, ECDH P-256 together with ML-KEM-768. The construction and its reasons are in [the post-quantum key exchange](post-quantum.md). Its byte layouts in version 3:

```text
owner public key = version(0x03) ‖ suite(0x01) ‖ P-256 point, uncompressed (0x04 ‖ X ‖ Y)               67 bytes
guest public key = version ‖ suite ‖ P-256 point ‖ ML-KEM-768 encapsulation key                       1 251 bytes
wrapped key      = version ‖ suite ‖ ML-KEM-768 ciphertext(1 088) ‖ iv(12) ‖ AES-GCM(link key) ‖ tag(16)   1 150 bytes
```

```text
transcript = ASCII("passwork-bridge/hybrid/v3") ‖ 0x00 ‖ flow(1) ‖ u16(len(id)) ‖ id
           ‖ ownerPublicKey ‖ guestPublicKey ‖ kemCiphertext
info       = ASCII("passwork-bridge/hybrid/v3") ‖ 0x00 ‖ SHA-256(transcript)
key        = HKDF-SHA-256(ikm = ecdhSecret ‖ kemSecret, salt = empty, info), 32 bytes
wrapped    = AES-256-GCM(key, iv, aad = info, plaintext = link key)
```

- `flow` is `0x01` for a connect code and `0x02` for Nearby.
- `id` is the connect session id or the Nearby offer id, as its UTF-8 bytes.
- The IV of the wrapped key is 12 fresh random bytes.
- The version and suite of a wrapped key are not in the transcript; they must equal those of the two public keys, which are, so a reader refuses any other pair.
- A reader refuses keys and wrapped keys of any other length, version, suite or point tag, and the version and suite of a wrapped key must be those of the keys it was made for.

### Commitment

The owner commits to its key before it shows it:

```text
commitment = SHA-256(ASCII(commitLabel) ‖ 0x00 ‖ ownerPublicKey)       (32 bytes, 43 characters)
commitLabel = "passwork-bridge/nearby/commit/v2"  |  "passwork-bridge/connect/commit/v2"
```

### Emoji

Both screens show four emoji from the 64 in the table of `web/src/lib/nearby.ts`:

```text
digest = SHA-256(ASCII(sasLabel) ‖ 0x00 ‖ ownerPublicKey ‖ guestPublicKey)
bits   = the first 24 bits of digest
emoji  = the four 6-bit groups of bits, in order, as indexes into the table
sasLabel = "passwork-bridge/nearby/sas/v2"  |  "passwork-bridge/connect/sas/v2"
```

Four emoji are 24 bits: a server that swaps a key has one chance in 16 777 216 per answered offer.

## 8. Labels in one place

| Label | Where |
|---|---|
| `passwork-bridge/v3/key/message`, `passwork-bridge/v3/key/file` | HKDF `info` of the subkeys (§1) |
| `passwork-bridge/message`, `passwork-bridge/file` | additional data of messages and chunks (§2) |
| `passwork-bridge/v3/key/draft`, `passwork-bridge/draft` | HKDF `info` and additional data of a draft kept on a device (§10) |
| `passwork-bridge/hybrid/v3` | the key exchange (§7) |
| `passwork-bridge/nearby/commit/v2`, `passwork-bridge/connect/commit/v2` | commitments (§7) |
| `passwork-bridge/nearby/sas/v2`, `passwork-bridge/connect/sas/v2` | the emoji (§7) |

In the web client they are all in `web/src/crypto/labels.ts`; the server's copy of the exchange sizes and the commit labels in `server/src/exchangeKeys.ts` is held to it by `web/test/labels.test.ts`.

## 9. Test vectors

[The test vectors, `test-vectors.json`](test-vectors.json), hold, for fixed keys, ids, IVs and plaintexts: the derived keys, the padded lengths, whole message envelopes and chunk envelopes. `web/test/format.test.ts` and `cli/tests/test_compat.py` both open every vector and seal the same inputs to the same bytes. A client that passes them has the format right.

## 10. A draft kept on a device

A device that keeps an offline copy of a chat ([the secret chat spec](specs/secret-chat.md), CHAT-OF) may hold messages written while it had no connection. They are **drafts**, not messages: a draft is the text only, sealed by the device under a key of its own and never sent anywhere.

- Key: HKDF-SHA-256 from the link key, salt empty, `info = ASCII("passwork-bridge/v3/key/draft")`, 32 bytes, AES-256-GCM.
- Draft: `IV(12) ‖ AES-256-GCM(plaintext = UTF-8 text, aad = ASCII("passwork-bridge/draft") ‖ 0x00 ‖ ASCII(bridgeId) ‖ 0x00 ‖ ASCII(draftId))`, stored as base64url. `draftId` is the message id the draft will be posted under, so drafts cannot be swapped or repeated under other ids. No padding, no sender, no number.
- A draft becomes a message only when it is posted: it is then opened, and sealed as a text with a fresh position (§5) under its own message id, so the device's run has no hole.
- A retry of the same draft re-uses the same message id; the server's `conflict` for a repeated id means it was delivered. The number taken by the retry is given back, unless this page had already tried that draft (an answer that was lost): then the earlier try used that number, so the page keeps it.
