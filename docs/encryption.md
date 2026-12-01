# Encryption notice

Bridge contains cryptographic software. This file lists what it uses so that you can check export, import and use rules in your country before you download, use or redistribute it. The details are in [docs/api.md](api.md) and [docs/post-quantum.md](post-quantum.md).

All primitives are published standards. Bridge has no proprietary or unpublished algorithm.

| Purpose | Algorithm | Where |
|---|---|---|
| Content of bridges: text, chat messages, file headers and 4 MiB file chunks | AES-256-GCM, with keys derived from the link key by HKDF-SHA-256 (one for texts and headers, one for each file); a random 12-byte IV per text and an IV derived from the index per chunk; additional data that binds each ciphertext to its place; the length padded to a size class | `web/src/crypto/` (`messages.ts`, `fileChunks.ts`) |
| Link key | random 256-bit key made in the browser; carried only in the link fragment; it only derives the keys above | `web/src/crypto/bridgeKey.ts` |
| Handing the key to a second device (connect code, Nearby) | hybrid: ECDH P-256 and ML-KEM-768 (FIPS 203), combined with HKDF-SHA-256, then AES-256-GCM | `web/src/crypto/exchange.ts` |
| Commitment to the owner's key, and the comparison of four emoji (connect code, Nearby) | SHA-256 over a label and the public keys, a different label per flow | `web/src/crypto/pairing.ts`, `server/src/exchangeKeys.ts` |
| Access tokens on the server | random 256-bit values stored as SHA-256 hashes; owner and poll tokens are compared in constant time, claim and Nearby tokens are looked up by their hash | `server/src/` |

Implementations: the browser's (or WKWebView's) Web Crypto API for AES-GCM, ECDH, HKDF and SHA-256; the Node.js `crypto` module on the server; [`@noble/post-quantum`](https://github.com/paulmillr/noble-post-quantum) (MIT) for ML-KEM-768.

Transport encryption (TLS) is not part of Bridge; the operator's reverse proxy provides it.

The server stores ciphertext only and never receives the bridge key. The Apple apps use the same web client and add no cryptography of their own; the answer given to App Store Connect for them is in [apps/apple/README.md](../apps/apple/README.md).

This notice is information, not legal advice.
