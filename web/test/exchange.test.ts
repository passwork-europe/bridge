// SPDX-License-Identifier: AGPL-3.0-only
import { createHash } from 'node:crypto';

import { ml_kem768 } from '@noble/post-quantum/ml-kem.js';
import { describe, expect, it } from 'vitest';

import { DecryptError, UnsupportedVersionError, discardGuestKey, type ExchangeContext, fromBase64Url, generateBridgeKey, generateGuestKey, generateOwnerKey, type GuestKey, KEM_CIPHERTEXT_BYTES, KEM_PUBLIC_KEY_BYTES, type OwnerKey, toBase64Url, unwrapBridgeKey, wrapBridgeKey } from '@/crypto';
import { sasEmoji } from '@/lib/nearby';

import hybridKat from './fixtures/hybrid-kat.json';
import kat from './fixtures/mlkem768-kat.json';

const connect: ExchangeContext = { flow: 'connect', id: 'session-1' };

function flipBit(text: string, byteIndex: number): string {
  const bytes = fromBase64Url(text);
  bytes[byteIndex] = (bytes[byteIndex] ?? 0) ^ 1;
  return toBase64Url(bytes);
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function hex(text: string): Uint8Array {
  return Uint8Array.from(Buffer.from(text, 'hex'));
}

async function exchange(): Promise<{ encoded: string; owner: OwnerKey; guest: GuestKey; wrapped: string }> {
  const { encoded } = await generateBridgeKey();
  const owner = await generateOwnerKey();
  const guest = await generateGuestKey();
  const wrapped = await wrapBridgeKey(owner, guest.publicKey, encoded, connect);
  return { encoded, owner, guest, wrapped };
}

describe('ML-KEM-768 against an independent implementation', () => {
  it('uses the FIPS 203 sizes', () => {
    expect(ml_kem768.lengths.publicKey).toBe(KEM_PUBLIC_KEY_BYTES);
    expect(ml_kem768.lengths.cipherText).toBe(KEM_CIPHERTEXT_BYTES);
  });

  it('matches a known-answer vector made by another FIPS 203 implementation', () => {
    const keys = ml_kem768.keygen(hex(kat.seed));
    expect(sha256(keys.publicKey)).toBe(kat.encapsulationKeySha256);
    const sealed = ml_kem768.encapsulate(keys.publicKey, hex(kat.message));
    expect(sha256(sealed.cipherText)).toBe(kat.cipherTextSha256);
    expect(Buffer.from(sealed.sharedSecret).toString('hex')).toBe(kat.sharedSecret);
    expect(Buffer.from(ml_kem768.decapsulate(sealed.cipherText, keys.secretKey)).toString('hex')).toBe(kat.sharedSecret);
  });

  it('refuses an encapsulation key with a coefficient out of range (FIPS 203 modulus check)', () => {
    const keys = ml_kem768.keygen();
    const broken = keys.publicKey.slice();
    broken[0] = 0xff;
    broken[1] = 0xff;
    expect(() => ml_kem768.encapsulate(broken)).toThrow();
  });
});

describe('hybrid key exchange', () => {
  it('hands the bridge key to the second device', async () => {
    const { encoded, owner, guest, wrapped } = await exchange();
    expect(fromBase64Url(owner.publicKey)).toHaveLength(67);
    expect(fromBase64Url(guest.publicKey)).toHaveLength(1251);
    expect(fromBase64Url(wrapped)).toHaveLength(1150);
    expect(owner.publicKey).toMatch(/^[A-Za-z0-9_-]{90}$/);
    expect(guest.publicKey).toMatch(/^[A-Za-z0-9_-]{1668}$/);
    expect(wrapped).toMatch(/^[A-Za-z0-9_-]{1534}$/);
    expect(await unwrapBridgeKey(guest, owner.publicKey, wrapped, connect)).toBe(encoded);
  });

  it('makes a new wrapped blob every time', async () => {
    const { encoded } = await generateBridgeKey();
    const owner = await generateOwnerKey();
    const guest = await generateGuestKey();
    expect(await wrapBridgeKey(owner, guest.publicKey, encoded, connect)).not.toBe(await wrapBridgeKey(owner, guest.publicKey, encoded, connect));
  });

  it('cannot be opened by a third device', async () => {
    const { owner, wrapped } = await exchange();
    const eve = await generateGuestKey();
    await expect(unwrapBridgeKey(eve, owner.publicKey, wrapped, connect)).rejects.toBeInstanceOf(DecryptError);
  });

  it('fails on a flipped bit anywhere in the wrapped key', async () => {
    const { encoded, owner, guest, wrapped } = await exchange();
    // the KEM ciphertext, the IV and the AES-GCM output
    for (const at of [0, 500, KEM_CIPHERTEXT_BYTES - 1, KEM_CIPHERTEXT_BYTES, KEM_CIPHERTEXT_BYTES + 20, 1147]) {
      const fresh = await generateGuestKey();
      const ownerFresh = await generateOwnerKey();
      const good = await wrapBridgeKey(ownerFresh, fresh.publicKey, encoded, connect);
      await expect(unwrapBridgeKey(fresh, ownerFresh.publicKey, flipBit(good, at), connect)).rejects.toBeInstanceOf(DecryptError);
    }
    expect(await unwrapBridgeKey(guest, owner.publicKey, wrapped, connect)).toBe(encoded);
  });

  it('fails when a public key was changed in transit', async () => {
    const { encoded, owner } = await exchange();
    const guest = await generateGuestKey();
    const wrapped = await wrapBridgeKey(owner, guest.publicKey, encoded, connect);
    const copy = (key: GuestKey): GuestKey => ({ ...key, kem: { secret: key.kem.secret?.slice() ?? null } });
    // the P-256 point (a changed point is usually off the curve, which is refused too), the KEM key is not read by the guest again
    await expect(unwrapBridgeKey(copy(guest), flipBit(owner.publicKey, 30), wrapped, connect)).rejects.toBeInstanceOf(DecryptError);
    await expect(unwrapBridgeKey(copy(guest), owner.publicKey, wrapped, connect)).resolves.toBe(encoded);
  });

  it('needs both halves: each secret alone is not enough', async () => {
    const { encoded } = await generateBridgeKey();
    const owner = await generateOwnerKey();
    const a = await generateGuestKey();
    const b = await generateGuestKey();
    // a guest key that carries A's P-256 point and B's ML-KEM key
    const mixed = toBase64Url(Uint8Array.from([...fromBase64Url(a.publicKey).subarray(0, 67), ...fromBase64Url(b.publicKey).subarray(67)]));
    const wrapped = await wrapBridgeKey(owner, mixed, encoded, connect);
    const secretA = a.kem.secret?.slice() ?? null;
    const secretB = b.kem.secret?.slice() ?? null;
    const holder = (privateKey: CryptoKey, secret: Uint8Array | null): GuestKey => ({ privateKey, publicKey: mixed, kem: { secret: secret?.slice() ?? null } });
    // A's ECDH key with B's KEM secret is the one pair that holds both halves
    expect(await unwrapBridgeKey(holder(a.privateKey, secretB), owner.publicKey, wrapped, connect)).toBe(encoded);
    // only the ECDH half right, only the KEM half right, neither
    await expect(unwrapBridgeKey(holder(a.privateKey, secretA), owner.publicKey, wrapped, connect)).rejects.toBeInstanceOf(DecryptError);
    await expect(unwrapBridgeKey(holder(b.privateKey, secretB), owner.publicKey, wrapped, connect)).rejects.toBeInstanceOf(DecryptError);
    await expect(unwrapBridgeKey(holder(b.privateKey, secretA), owner.publicKey, wrapped, connect)).rejects.toBeInstanceOf(DecryptError);
  });

  it('opens a wrapped key made by an independent implementation of docs/post-quantum.md', async () => {
    const privateKey = await crypto.subtle.importKey('jwk', hybridKat.guestPrivateJwk, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
    const guest = (): GuestKey => ({ privateKey, publicKey: hybridKat.guestPublicKey, kem: { secret: ml_kem768.keygen(hex(hybridKat.kemSeed)).secretKey } });
    const context: ExchangeContext = { flow: 'connect', id: hybridKat.id };
    expect(await unwrapBridgeKey(guest(), hybridKat.ownerPublicKey, hybridKat.wrappedKey, context)).toBe(hybridKat.bridgeKey);
    // a different id, a different flow, a different owner key: no key
    await expect(unwrapBridgeKey(guest(), hybridKat.ownerPublicKey, hybridKat.wrappedKey, { ...context, id: 'session-kaT' })).rejects.toBeInstanceOf(DecryptError);
    await expect(unwrapBridgeKey(guest(), hybridKat.ownerPublicKey, hybridKat.wrappedKey, { ...context, flow: 'nearby' })).rejects.toBeInstanceOf(DecryptError);
    await expect(unwrapBridgeKey(guest(), (await generateOwnerKey()).publicKey, hybridKat.wrappedKey, context)).rejects.toBeInstanceOf(DecryptError);
  });

  it('shows other emoji when the encapsulation key changes', async () => {
    const owner = await generateOwnerKey();
    const guest = await generateGuestKey();
    const seen = new Set([JSON.stringify(await sasEmoji('nearby', owner.publicKey, guest.publicKey))]);
    for (const at of [100, 400, 800, 1200]) seen.add(JSON.stringify(await sasEmoji('nearby', owner.publicKey, flipBit(guest.publicKey, at))));
    expect(seen.size).toBeGreaterThan(1);
    await expect(sasEmoji('nearby', owner.publicKey, owner.publicKey)).rejects.toBeInstanceOf(DecryptError);
    await expect(sasEmoji('nearby', guest.publicKey, guest.publicKey)).rejects.toBeInstanceOf(DecryptError);
  });

  it('discards an unused exchange', async () => {
    const guest = await generateGuestKey();
    const secret = guest.kem.secret;
    discardGuestKey(guest);
    expect(guest.kem.secret).toBeNull();
    expect(secret?.every((byte) => byte === 0)).toBe(true);
    discardGuestKey(guest);
  });

  it('is bound to the flow and to the session or offer', async () => {
    const { encoded, owner, guest, wrapped } = await exchange();
    const spare = async (): Promise<GuestKey> => ({ ...guest, kem: { secret: guest.kem.secret?.slice() ?? null } });
    await expect(unwrapBridgeKey(await spare(), owner.publicKey, wrapped, { flow: 'nearby', id: 'session-1' })).rejects.toBeInstanceOf(DecryptError);
    await expect(unwrapBridgeKey(await spare(), owner.publicKey, wrapped, { flow: 'connect', id: 'session-2' })).rejects.toBeInstanceOf(DecryptError);
    expect(await unwrapBridgeKey(guest, owner.publicKey, wrapped, connect)).toBe(encoded);
  });

  it('wipes the KEM secret on first use and refuses a second try', async () => {
    const { owner, guest, wrapped } = await exchange();
    const secret = guest.kem.secret;
    await unwrapBridgeKey(guest, owner.publicKey, wrapped, connect);
    expect(guest.kem.secret).toBeNull();
    expect(secret?.every((byte) => byte === 0)).toBe(true);
    await expect(unwrapBridgeKey(guest, owner.publicKey, wrapped, connect)).rejects.toThrow(/already used/);
  });

  it('wipes the KEM secret even when the unwrap fails', async () => {
    const { owner, guest, wrapped } = await exchange();
    const secret = guest.kem.secret;
    await expect(unwrapBridgeKey(guest, owner.publicKey, flipBit(wrapped, 3), connect)).rejects.toBeInstanceOf(DecryptError);
    expect(secret?.every((byte) => byte === 0)).toBe(true);
  });

  it('rejects malformed keys before any cryptography', async () => {
    const { encoded, owner, guest, wrapped } = await exchange();
    const bad = async (key: string): Promise<void> => {
      await expect(wrapBridgeKey(owner, key, encoded, connect)).rejects.toBeInstanceOf(DecryptError);
    };
    await bad('bad-key');
    await bad('');
    await bad(owner.publicKey); // the owner's key is not a guest key
    await bad(guest.publicKey.slice(0, -4)); // too short
    await bad(`${guest.publicKey}AAAA`); // too long
    await bad(`${guest.publicKey.slice(0, -1)}=`); // base64 padding is not base64url
    const future = fromBase64Url(guest.publicKey);
    future[0] = 4;
    await bad(toBase64Url(future)); // an unknown version
    const old = fromBase64Url(guest.publicKey);
    old[0] = 2;
    await bad(toBase64Url(old)); // the format of version 2
    const suite = fromBase64Url(guest.publicKey);
    suite[1] = 2;
    await bad(toBase64Url(suite)); // an unknown suite
    const compressed = fromBase64Url(guest.publicKey);
    compressed[2] = 2;
    await bad(toBase64Url(compressed)); // not an uncompressed point
    const offCurve = fromBase64Url(guest.publicKey);
    offCurve[40] = (offCurve[40] ?? 0) ^ 0x55;
    await bad(toBase64Url(offCurve)); // a point that is not on the curve
    await expect(unwrapBridgeKey(await generateGuestKey(), owner.publicKey, wrapped.slice(0, -4), connect)).rejects.toBeInstanceOf(DecryptError);
    await expect(unwrapBridgeKey(await generateGuestKey(), guest.publicKey, wrapped, connect)).rejects.toBeInstanceOf(DecryptError);
    await expect(unwrapBridgeKey(await generateGuestKey(), 'x!', wrapped, connect)).rejects.toBeInstanceOf(DecryptError);
  });

  it('refuses an owner key from an older version with a message that says what to do', async () => {
    const guest = await generateGuestKey();
    const old = fromBase64Url((await generateOwnerKey()).publicKey);
    old[0] = 2;
    await expect(unwrapBridgeKey(guest, toBase64Url(old), 'AAAA', connect)).rejects.toThrow(/different version of Bridge/);
    await expect(unwrapBridgeKey(await generateGuestKey(), toBase64Url(old), 'AAAA', connect)).rejects.toBeInstanceOf(UnsupportedVersionError);
  });

  it('turns an encapsulation key the library refuses into a DecryptError', async () => {
    const { encoded } = await generateBridgeKey();
    const owner = await generateOwnerKey();
    const guest = await generateGuestKey();
    const bytes = fromBase64Url(guest.publicKey);
    bytes.fill(0xff, 67, 71);
    await expect(wrapBridgeKey(owner, toBase64Url(bytes), encoded, connect)).rejects.toBeInstanceOf(DecryptError);
  });
});
