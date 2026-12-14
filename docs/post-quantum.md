# Post-quantum key exchange

Bridge protects against an attacker who records traffic today and breaks elliptic curves with a quantum computer later ("harvest now, decrypt later"). This page is for reviewers of that protection: what is exposed, how the hybrid exchange that hands the bridge key to a second device is built, what it does not change, the library it relies on and the tests.

## What is exposed and what is not

| Part | Primitive | Quantum exposure |
|---|---|---|
| Link key in the link fragment (the keys that seal are derived from it with HKDF-SHA-256) | random 256-bit key | none that matters (Grover leaves about 128 bits); it never reaches the server |
| Messages and file chunks | AES-256-GCM | same |
| Tokens, hashes | random 256-bit values, SHA-256 | same |
| Handing the bridge key to a second device (connect code, Nearby) | ECDH P-256, **now hybrid with ML-KEM-768** | the only asymmetric step; this document |
| TLS between the browser and the server | operator's reverse proxy | not part of Bridge; enable a hybrid group such as `X25519MLKEM768` there |

## Construction

The guest holds the ML-KEM key pair, because it has to send its key before it learns anything from the owner. The owner encapsulates.

```text
owner public key  = 0x03 ‖ 0x01 ‖ P-256 point (65 bytes, 0x04 ‖ X ‖ Y)                    67 bytes
guest public key  = 0x03 ‖ 0x01 ‖ P-256 point (65 bytes) ‖ ML-KEM-768 encapsulation key  1 251 bytes
wrapped key       = 0x03 ‖ 0x01 ‖ ML-KEM-768 ciphertext ‖ IV (12) ‖ AES-256-GCM(link key)  1 150 bytes

(the first byte is the version, the second the suite: 0x01 is this construction; docs/format.md §7)
```

The byte layout is specified in [the data format](format.md), section 7.

1. Both devices make an ECDH P-256 key pair (Web Crypto, non-extractable private key). The guest also makes an ML-KEM-768 pair; the decapsulation key stays in memory.
2. The owner computes `ss_ecdh` and runs `ML-KEM.Encaps(ek)` → `(ct, ss_kem)`.
3. `transcript = label ‖ 0x00 ‖ flow ‖ len(id) ‖ id ‖ ownerKey ‖ guestKey ‖ ct`, where `label = "passwork-bridge/hybrid/v3"`, `flow` is 1 for a connect code and 2 for Nearby, and `id` is the connect session or Nearby offer id. Every field after `id` has a fixed length.
4. `info = label ‖ 0x00 ‖ SHA-256(transcript)`. The hash keeps `info` short: some engines cap HKDF `info` at 1 024 bytes, the transcript is about 2.4 kB.
5. `key = HKDF-SHA-256(IKM = ss_ecdh ‖ ss_kem, salt = empty, info)`, an AES-256-GCM key used once. The link key is encrypted with it, with `info` as additional data.
6. The guest decapsulates `ct`, derives the same key and opens the blob. ML-KEM does not authenticate the sender: a ciphertext made for another key gives another secret and the AES-GCM check fails.

```mermaid
sequenceDiagram
    participant G as Guest
    participant O as Owner
    Note over G,O: Both make an ECDH P-256 key pair, the guest also an ML-KEM-768 pair
    G->>O: guest public key (P-256 point and ML-KEM-768 encapsulation key)
    Note over O: computes ss_ecdh and runs ML-KEM.Encaps(ek) to get ct and ss_kem
    Note over O: key = HKDF-SHA-256(ss_ecdh ‖ ss_kem, info), then encrypts the link key with it
    O->>G: wrapped key (ML-KEM-768 ciphertext, IV, encrypted link key)
    Note over G: decapsulates ct, derives the same key and opens the blob
```

### What the hybrid guarantees

- The result stays secret unless both ECDH P-256 and ML-KEM-768 are broken.
- There is no fallback to the old ECDH-only exchange nor to version 2 (label `hybrid/v2`, keys without a suite byte).
- A new device declines a key of another version or suite and says so, as a different version of Bridge; an older build gets the server's plain `400`.
- A server cannot make a new guest drop the ML-KEM half: the guest's key carries it and the transcript covers it. It can still replace a whole key with its own ([see below](#what-this-does-not-change)).

### Checks on keys and secrets

- Keys and blobs are canonical base64url (decoding and re-encoding gives the same text).
- The client checks lengths, the version byte, the point tag and that the point is on the curve, before any cryptography.
- The server checks lengths, canonical form, the version byte and the point tag, and never parses the rest.
- The ML-KEM decapsulation key and the shared secrets are overwritten as soon as they are used, and the decapsulation key also when the exchange is declined, closed or abandoned. JavaScript gives no hard guarantee that no copy survives, so this limits the exposure and does not remove it.
- One offer takes one answer.

## What this does not change

- **A dishonest server can still hand each side its own public key** and read the bridge.
- **Connect codes and Nearby both show four emoji** (about 24 bits), which make a swap visible only if the person compares them.
- **The owner commits to its key first.** The owner commits to its key with a hash (SHA-256 over a label per flow) before the device sends its key, and shows the key afterwards. In a connect code the device gets the commitment from the code step and sends its key only after that.
- **So a swapping server cannot grind keys until the emoji match:** it has one try per offer the person answers, about one in 16 777 216.
- **The clients decline further offers while a dialog is open,** and the owner confirms the match before the key is wrapped.

See "Trust" in [the API reference](api.md#trust).

```mermaid
sequenceDiagram
    participant O as Owner
    participant G as Other device
    O->>G: commitment to the owner's key (SHA-256 over a label per flow)
    G->>O: the device's public key
    O->>G: the owner's public key
    Note over O,G: both screens show four emoji, the person compares them
    Note over O: the owner confirms the match
    O->>G: wrapped key
```

> **Important:** Post-quantum cryptography is not a defence against a server that is trusted with the keys, and it does not make the emoji comparison stronger.

## The library

Web Crypto has no ML-KEM that works in every browser and in WKWebView, so Bridge ships [`@noble/post-quantum`](https://github.com/paulmillr/noble-post-quantum) (MIT, version pinned exactly, ML-KEM-768 only, about 7 kB gzipped). Its author states it has no independent audit yet.

What makes that acceptable here:

- the exchange is hybrid, so P-256 still protects the bridge key if the ML-KEM code is wrong;
- a test checks the library against a known-answer vector made by a different FIPS 203 implementation, and a second vector has an independent implementation of this whole construction make a wrapped key that Bridge must open;
- the library checks the encapsulation key as FIPS 203 requires (the test feeds it a key with a coefficient out of range).

Bridge ships a single implementation on purpose: two code paths would be tested less well than one.

**Planned, waiting for the platforms:**

- when Web Crypto in the browsers and in WKWebView offers ML-KEM-768 natively (the WICG proposal for post-quantum algorithms), the exchange moves to it and `@noble/post-quantum` stays as the fallback for engines that lack it, with the same known-answer vectors run against both;
- when HPKE with a hybrid KEM (X-Wing, ML-KEM-768 with X25519) is a published standard, `docs/format.md` gets suite `0x02` for the exchange.

Until then the version and suite bytes of the keys are what makes either change possible without a new format version of the content.

When the library is updated:

1. read its changelog;
2. run `npm run check`;
3. keep the version pinned.

## Tests

- `web/test/exchange.test.ts`:
  - round trip;
  - every part of the wrapped key flipped;
  - a changed public key;
  - both halves needed (a mixed guest key opens for neither device);
  - binding to the flow and to the id;
  - wiping the secret;
  - malformed, old-format, non-canonical, off-curve keys;
  - known-answer vectors in `web/test/fixtures/` (`mlkem768-kat.json` for ML-KEM alone, `hybrid-kat.json` for the whole construction), both made with `kyber-py` 1.2.0 and the Python `cryptography` package, not with Bridge code.
- `server/test/connect.test.ts`, `server/test/nearby.test.ts`: shape checks on all three values, one answer per offer, and the access rules that were already there.
