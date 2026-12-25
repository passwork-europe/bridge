# 0004 — The client's cryptography lives only in `web/src/crypto/`

This record explains why every cryptographic operation of the web client sits in one folder behind one entry, how a lint rule keeps it there, and what that costs.

**Status:** accepted.

## Decision

- **One folder, one entry.** Everything in the web client that seals, opens, derives, hashes or draws random bytes for a secret is in `web/src/crypto/`. Its `index.ts` is the one public entry; the rest of the app imports `@/crypto`.
- **Labels and primitives in one place.** `labels.ts` holds every label, version byte and length of the formats: `passwork-bridge/v3/key/message`, `passwork-bridge/v3/key/file`, `passwork-bridge/v3/key/draft`, `passwork-bridge/hybrid/v3`, the exchange version, the commit and emoji labels, key and ciphertext sizes. The written form is [docs/format.md](../format.md). `primitives.ts` is the only file that calls `crypto.subtle`.
- **A lint rule.** ESLint outside the folder fails on:
  - `crypto.subtle`, `crypto.getRandomValues`, `globalThis.crypto`, `window.crypto`, a bare `crypto`;
  - `Math.random` (the files that use it for animation and retry jitter are the exception list in `web/eslint.config.js`);
  - `@noble/*`, `node:crypto`;
  - any import of `@/crypto/…` instead of `@/crypto`.
- **The server's copy.** The server writes the same lengths, the version byte and the commit labels in `server/src/exchangeKeys.ts` to check shapes. Two copies stay; `web/test/labels.test.ts` fails when they differ. Making the server import a shared executable module is left for a separate step, because it touches the build and the Docker image.
- **No change of behaviour.** The move changed no behaviour: the known-answer vectors (`mlkem768-kat.json`, `hybrid-kat.json`), the cross-client vector and `cli/tests/test_compat.py` pass as they were.

## Why

- A reviewer of the cryptography reads one folder, not five files in three directories, and sees every label in one list.
- Nothing stops a screen from calling `crypto.subtle` or `Math.random` for an id, and a review cannot catch every such line forever; a lint rule can.
- A later change of format (a version byte, a suite) then touches one place on the web side.

## Cost

- Two lists of the exchange sizes and labels (client and server) remain, held together by a test, not by the compiler.
- A new helper that needs a primitive goes through `primitives.ts` and the entry, which is a few lines more than calling it in place.
- The Python client (`cli/`) is a separate implementation of the same formats; the shared vector and `test_compat.py` hold it to them.

## See also

Details: [the architecture overview](../architecture.md), [the encryption notice](../encryption.md), [the post-quantum key exchange](../post-quantum.md).
