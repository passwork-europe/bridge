// SPDX-License-Identifier: AGPL-3.0-only
import { bind } from './support/binding';
import { describe, expect, it } from 'vitest';
import { DecryptError, UnsupportedVersionError, decryptFileHeader, decryptText, encryptFileHeader, encryptText, type FileHeader, fromBase64Url, generateBridgeKey, importBridgeKey, isCryptoAvailable, toBase64Url } from '@/crypto';


const NONCE = 'n'.repeat(22);

describe('base64url', () => {
  it('round-trips bytes without padding characters', () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 251, 252, 253, 254, 255]);
    const text = toBase64Url(bytes);
    expect(text).not.toMatch(/[+/=]/);
    expect(Array.from(fromBase64Url(text))).toEqual(Array.from(bytes));
  });

  it('handles large inputs and rejects garbage', () => {
    const big = new Uint8Array(100_000).map((_, i) => i % 256);
    expect(fromBase64Url(toBase64Url(big))).toHaveLength(100_000);
    expect(() => fromBase64Url('not base64!')).toThrow(/Invalid base64url/);
  });
});

describe('bridge keys and messages', () => {
  it('is available in this environment', () => {
    expect(isCryptoAvailable()).toBe(true);
  });

  it('encrypts and decrypts text with a 256-bit key that fits in a link', async () => {
    const { key, encoded } = await generateBridgeKey();
    expect(encoded).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const ciphertext = await encryptText(key, 'hunter2 — pässwörd ✓', bind('owner'));
    expect(ciphertext).not.toContain('hunter2');
    const imported = await importBridgeKey(encoded);
    expect(await decryptText(imported, ciphertext, bind('owner'))).toBe('hunter2 — pässwörd ✓');
    // the side that wrote it is part of the ciphertext: relabelled, it does not open
    await expect(decryptText(imported, ciphertext, bind('guest'))).rejects.toBeInstanceOf(DecryptError);
  });

  it('binds a message to its bridge, its id, the side that wrote it and what it is', async () => {
    const { key } = await generateBridgeKey();
    const sealed = await encryptText(key, 'secret', bind('owner'));
    expect(await decryptText(key, sealed, bind('owner'))).toBe('secret');
    // a relay that replays it under another id, moves it to another bridge or relabels its side gets nothing out of it
    await expect(decryptText(key, sealed, bind('owner', 'n'.repeat(22)))).rejects.toBeInstanceOf(DecryptError);
    await expect(decryptText(key, sealed, bind('owner', undefined, 'c'.repeat(27)))).rejects.toBeInstanceOf(DecryptError);
    await expect(decryptText(key, sealed, bind('guest'))).rejects.toBeInstanceOf(DecryptError);
    // a text cannot be passed off as a file header, nor the other way round
    const plain = { name: 'a', type: 'b', size: 1, chunkBytes: 1, nonce: NONCE };
    const header = await encryptFileHeader(key, plain, bind('owner'));
    await expect(decryptText(key, header, bind('owner'))).rejects.toBeInstanceOf(DecryptError);
    await expect(decryptFileHeader(key, await encryptText(key, JSON.stringify(plain), bind('owner')), bind('owner'))).rejects.toBeInstanceOf(DecryptError);
  });

  it('produces a different ciphertext every time (random IV)', async () => {
    const { key } = await generateBridgeKey();
    expect(await encryptText(key, 'same', bind('owner'))).not.toBe(await encryptText(key, 'same', bind('owner')));
  });

  it('fails cleanly with a wrong key or tampered data', async () => {
    const a = await generateBridgeKey();
    const b = await generateBridgeKey();
    const ciphertext = await encryptText(a.key, 'secret', bind('owner'));
    await expect(decryptText(b.key, ciphertext, bind('owner'))).rejects.toBeInstanceOf(DecryptError);
    // change the last two characters for sure (a fixed "AA" was a no-op whenever the ciphertext already ended so)
    const tail = ciphertext.slice(-2) === 'AA' ? 'BB' : 'AA';
    const tampered = `${ciphertext.slice(0, -2)}${tail}`;
    await expect(decryptText(a.key, tampered, bind('owner'))).rejects.toBeInstanceOf(DecryptError);
    await expect(decryptText(a.key, toBase64Url(Uint8Array.of(3, 1, 2, 0, 0)), bind('owner'))).rejects.toThrow(/too short/);
    // another version is said to be another version, not a wrong key
    await expect(decryptText(a.key, 'AAAA', bind('owner'))).rejects.toBeInstanceOf(UnsupportedVersionError);
    await expect(decryptText(a.key, '***', bind('owner'))).rejects.toThrow(/encoding/);
  });

  it('rejects malformed keys, and accepts one spelling of a key only', async () => {
    await expect(importBridgeKey('short')).rejects.toThrow(/malformed/);
    await expect(importBridgeKey('!!!')).rejects.toThrow(/malformed/);
    const { encoded } = await generateBridgeKey();
    // 43 characters carry 258 bits: the last character's two spare bits must be zero, or the key has a second spelling
    const last = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'.indexOf(encoded.slice(-1));
    const other = `${encoded.slice(0, -1)}${'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'[last ^ 1] ?? 'A'}`;
    await expect(importBridgeKey(other)).rejects.toThrow(/malformed/);
    await expect(importBridgeKey(`${encoded}A`)).rejects.toThrow(/malformed/);
  });

  it('makes a key that only derives: it cannot be exported and does not seal by itself', async () => {
    const { key } = await generateBridgeKey();
    expect(key.algorithm.name).toBe('HKDF');
    expect(key.extractable).toBe(false);
    expect(key.usages).toEqual(['deriveKey']);
    await expect(crypto.subtle.exportKey('raw', key)).rejects.toThrow();
  });

  it('encrypts file headers', async () => {
    const { key } = await generateBridgeKey();
    const plain = { name: 'id_rsa', type: 'application/octet-stream', size: 5000, chunkBytes: 4096, nonce: NONCE };
    const header = await encryptFileHeader(key, plain, bind('guest'));
    expect(await decryptFileHeader(key, header, bind('guest'))).toEqual(plain);
    await expect(decryptFileHeader(key, await encryptFileHeader(key, { ...plain, chunkBytes: 0 }, bind('guest')), bind('guest'))).rejects.toThrow(/Invalid file header/);
    const bogus = await encryptFileHeader(key, { name: 1 } as unknown as FileHeader, bind('guest'));
    await expect(decryptFileHeader(key, bogus, bind('guest'))).rejects.toThrow(/Invalid file header/);
  });

  it('cleans the file name a stranger wrote and refuses a malformed header', async () => {
    const { key } = await generateBridgeKey();
    const plain = { name: 'a.txt', type: 't', size: 1, chunkBytes: 1, nonce: NONCE };
    const open = async (header: unknown) => decryptFileHeader(key, await encryptFileHeader(key, header as FileHeader, bind('guest')), bind('guest'));
    // C0, DEL, C1 and the bidi overrides and isolates are dropped; ordinary letters, spaces and emoji stay
    expect((await open({ ...plain, name: 'invoice\u202Efdp.exe\u0000\u007f\u0085\u2066\u2069 ok 📄.pdf' })).name).toBe('invoicefdp.exe ok 📄.pdf');
    expect((await open({ ...plain, name: '\u202A\u202B\u202C\u202D\u202E\u2066\u2067\u2068\u2069' })).name).toBe('');
    expect((await open({ ...plain, name: 'x'.repeat(300) })).name).toHaveLength(255);
    expect(Array.from((await open({ ...plain, name: '📄'.repeat(300) })).name)).toHaveLength(255);
    // the nonce is exactly 22 base64url characters
    for (const nonce of ['', 'abc', 'n'.repeat(21), 'n'.repeat(23), `${'n'.repeat(21)}=`, `${'n'.repeat(21)}:`]) {
      await expect(open({ ...plain, nonce })).rejects.toThrow(/Invalid file header/);
    }
    // text that is not JSON is a DecryptError, not a SyntaxError
    const sealedText = await encryptText(key, '{not json', bind('guest'));
    await expect(decryptFileHeader(key, sealedText, bind('guest'))).rejects.toBeInstanceOf(DecryptError);
  });

  it('refuses a message id that is not 22 base64url characters when opening', async () => {
    const { key } = await generateBridgeKey();
    const sealed = await encryptText(key, 'x', bind('owner'));
    await expect(decryptText(key, sealed, bind('owner', 'short'))).rejects.toThrow(/Invalid message id/);
    await expect(decryptText(key, sealed, bind('owner', `${'m'.repeat(21)}:`))).rejects.toThrow(/Invalid message id/);
    await expect(decryptText(key, sealed, bind('owner', 'm'.repeat(23)))).rejects.toThrow(/Invalid message id/);
    await expect(decryptFileHeader(key, sealed, bind('owner', 'a:b:c'))).rejects.toThrow(/Invalid message id/);
    expect(await decryptText(key, sealed, bind('owner'))).toBe('x');
  });
});
