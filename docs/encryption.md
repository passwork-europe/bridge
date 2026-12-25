# Encryption notice

Bridge contains cryptographic software. This file lists what it uses so that you can check export, import and use rules in your country before you download, use or redistribute it. The details are in [the API reference](api.md) and [the post-quantum key exchange](post-quantum.md).

All primitives are published standards. Bridge has no proprietary or unpublished algorithm.

## What Bridge uses

| Purpose | Algorithm | Where |
|---|---|---|
| Content of bridges: text, chat messages, file headers and file chunks | AES-256-GCM, with keys derived from the link key (see [the content of bridges](#the-content-of-bridges) below). A file is cut into chunks of 4 MiB | `web/src/crypto/` (`messages.ts`, `fileChunks.ts`) |
| Link key | a random 256-bit key in the share link after `#`. A browser does not send that part. The key only derives other keys. It does not seal. A second device receives that same key only as the plaintext inside the wrapped key | `web/src/crypto/bridgeKey.ts` |
| Handing the key to a second device (connect code, Nearby) | hybrid: ECDH P-256 and ML-KEM-768 (FIPS 203), combined with HKDF-SHA-256, then AES-256-GCM | `web/src/crypto/exchange.ts` |
| Commitment to the owner's key, and the comparison of four emoji (connect code, Nearby) | SHA-256 over a label and the public keys, a different label per flow | `web/src/crypto/pairing.ts`, `server/src/exchangeKeys.ts` |
| Access tokens on the server | random 256-bit values stored as SHA-256 hashes; owner and poll tokens are compared in constant time, claim and Nearby tokens are looked up by their hash | `server/src/` |

### The content of bridges

Texts, chat messages, file headers and file chunks are sealed with AES-256-GCM. A file is cut into chunks of 4 MiB.

- **Keys:** derived from the link key by HKDF-SHA-256, one for texts and headers and one for each file.
- **IVs:** a random 12-byte IV per text, and an IV derived from the index per chunk.
- **Additional data:** binds each ciphertext to its place.
- **Length:** padded to a size class.

## Implementations

| Implementation | Used for |
|---|---|
| The browser's (or WKWebView's) Web Crypto API | AES-GCM, ECDH, HKDF and SHA-256 |
| The Node.js `crypto` module | the server |
| [`@noble/post-quantum`](https://github.com/paulmillr/noble-post-quantum) (MIT) | ML-KEM-768 |

## What is outside Bridge's cryptography

- Transport encryption (TLS) is not part of Bridge; the operator's reverse proxy provides it.
- The server stores ciphertext only and never receives the bridge key.
- The Apple apps use the same web client and add no cryptography of their own; the answer given to App Store Connect for them is in [the Apple apps' README](../apps/apple/README.md).

> **Note:** This notice is information, not legal advice.
