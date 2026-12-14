# 0003 — The bridge key stays in the link fragment; pairing is hybrid ECDH and ML-KEM

This record covers Bridge's core protocol: where the bridge key travels, how a second device gets it, and when a view is spent.

**Status:** accepted. The layout of ciphertexts, the keys and the emoji are superseded by [ADR 0005](0005-format-v3.md) (format version 3); the rest stands.

## Decision

- **The key in the fragment.** The browser makes a random 256-bit AES-GCM key. It travels only in the link fragment (`/b/<id>#<key>`), which is never sent to a server.
- **Sealing.** Text, file headers and 4 MiB file chunks are sealed with AES-256-GCM (superseded: keys derived from the link key, an IV derived from the index for a chunk, 0005). Additional data binds each ciphertext to its place:
  - a text or file header to the bridge, the message id (chosen by the sender), the sender and the kind (`passwork-bridge/message/v2:…`);
  - a file chunk to its nonce, index and count;
  - a key wrap to both public keys, the flow and the session or offer id.
- **Pairing.** A second device joins by a connect code or Nearby. The bridge key is wrapped with a key from a hybrid exchange: ECDH P-256 together with ML-KEM-768 (FIPS 203), combined with HKDF-SHA-256 over a transcript of both public keys, the ML-KEM ciphertext, the flow and the session or offer id. The server relays public keys and the wrapped key only.
- **One construction for both flows.** Connect codes and Nearby share one construction: the owner commits to its key with a hash (a different label per flow), shows the key only after the other device answered, both screens show four emoji from both keys, and the key is wrapped only after the owner pressed “They match”. A page in a frame never shows these screens.
- **Spending a view.** A view is spent, and the sealed content released, only by `POST /bridges/:id/claims`, which the page sends from the person's own click (the Open secret button, Download, or joining a chat). Before it the page may ask `GET /bridges/:id/preview`, which holds no ciphertext, no name and no size and spends nothing. So a scanner or preview that runs the page's script sees a sealed card and burns nothing; one click is one view, and showing again, reloading in the tab or a further download reuse the claim.

## Why

- A key in the fragment gives zero knowledge with no account and no setup.
- Recording the pairing traffic today must not allow opening it later with a quantum computer; the hybrid is secret unless both ECDH and ML-KEM are broken.
- Web Crypto has no ML-KEM that works in every browser and in WKWebView, so `@noble/post-quantum` (version pinned exactly) provides one implementation, tested against a known-answer vector from another implementation.

### Why a message id chosen by the sender

The ciphertext is bound to its id, so the id must exist before the ciphertext does; the server only checks the shape and that it is free (`409` otherwise). This closes the replay of a message under another id and its move to another bridge, which the earlier binding (sender only) allowed.

## Cost

- Messages sealed with the earlier binding (`message/v1`) do not open with this build. Open bridges at the time of the upgrade are lost anyway (every deploy restarts the one process), and a bridge lives at most three days.
- No fallback to ECDH alone: a device on an older build cannot pair with a new one.
- `@noble/post-quantum` has no independent audit (stated by its author); the hybrid keeps P-256 as the safety net.
- Pairing through the server cannot rule out a malicious server in the middle without the person comparing something; see [the threat model](../threat-model.md).

## See also

Details: [the post-quantum key exchange](../post-quantum.md), [the API reference](../api.md), [the encryption notice](../encryption.md).
