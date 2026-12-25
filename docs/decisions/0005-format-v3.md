# 0005 — Format version 3: an envelope, derived keys, padding, order and four emoji

This record explains what format version 3 changed in Bridge's ciphertexts and key exchange, why, and what it costs. The byte-level specification itself is [the data format](../format.md).

**Status:** accepted. It changes what [ADR 0003](0003-crypto-protocol.md) says about the layout of ciphertexts, the keys and the emoji; the rest of 0003 stands.

## Decision

- **An envelope.** Every ciphertext starts with `version ‖ suite ‖ flags` (`0x03`, `0x01`, a bit set). A reader that finds another version or suite says that the data was made by a different version of Bridge, instead of "wrong key". Suite `0x01` is AES-256-GCM with HKDF-SHA-256 keys; `0x02` is reserved for another AEAD. The byte layouts, labels and checks are one document, [the data format](../format.md), with test vectors that the web client and the Python client both run.
- **Keys derived from the link key.** The link key only derives: one key for texts, headers and deletion marks, and one for each file (HKDF `info` holds the file's nonce). In the web client the link key is a non-extractable HKDF key, so nothing can seal or export with it.
- **Chunks as a STREAM.** The IV of a chunk is its index and a last-chunk flag, the flag is in the additional data too, so a truncated file or a reordered chunk does not open and no IV travels. A file's key is unique to it, so no (key, IV) pair repeats; the sealer refuses to seal other bytes under an index it has already sealed.
- **Additional data with length-prefixed fields** (`u16(len) ‖ bytes`), not fields joined with `:`; the message id, the nonce and the roles are checked by shape as well.
- **Padding.** A text, a header and a deletion mark are padded to 256, 1 024 or 4 096 bytes, then to a Padmé length, with a 4-byte length in front and zeros checked on opening. A file's size is still visible by its number of chunks.
- **Order and deletion.** Each writing device has a random 8-byte name and a counter; both are in the envelope and in the additional data.
  - Readers open every message and use the place they authenticated (never the one the envelope shows), check each run for holes, repeats and steps backwards and drop a repeated id; a message that does not open stays in the list, unreadable, and is reported.
  - An owner's removal is announced by a sealed *deletion mark*, hidden only once it has opened, so it is not taken for a dropped message.
  - What a page seals and posts goes one at a time per bridge, so a number can always be given back.
  - Order is checked within one writer's run, not between writers.
- **Four emoji** (24 bits) in both flows, which needs new commitment and comparison labels (`…/commit/v2`, `…/sas/v2`).
- **A suite byte in the exchange.** Public keys and wrapped keys start with `version ‖ suite`; the label is `hybrid/v3`.
- **No reading of version 2.**

## Why

- A version and a suite in the data make the next change of algorithm a new suite, not a new label in five places, and make an old client's failure say what happened.
- Separate keys per purpose remove the question of whether a text and a chunk could ever be confused, beyond what the additional data already says.
- A server that learns the exact length of a secret learns whether it is a PIN or a passphrase; a size class costs a few hundred bytes.
- Without numbers, a malicious server could drop, repeat or reorder messages of a chat unnoticed. The cost is a counter in the envelope and the mark; the limits are in [the threat model](../threat-model.md).
- 18 bits of emoji left a server that swaps a key one chance in 262 144 per answered offer; 24 bits leave one in 16 777 216, and the person compares four pictures instead of three.

### Why the owner's page writes a deletion mark, not the server

The server cannot say which removals the owner meant without a way for a server to forge the answer. A mark is sealed with the link key, so only a key holder can make one, the server cannot write one to hide its own drops, and readers need no new route: it is a message.

## Cost

- A page or app of version 3 and one of version 2 do not understand each other, in either direction. A bridge lives at most 3 days (`BRIDGE_MAX_TTL_SECONDS`, 259200 seconds). With MongoDB a restart keeps bridges that have not expired; without it a restart drops them ([the self-hosting guide](../self-hosting.md)).
- A message is 43 bytes plus its padded size, never smaller than about 400 base64url characters.
- A deletion mark takes a message slot on the bridge, and the preview's `hasText` can stay true after the only text was removed.
- The end of a run, a whole run, or a whole bridge can still be cut without notice.
- The Python client carries a second implementation of the format; the vectors hold the two together.
