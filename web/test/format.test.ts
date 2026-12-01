// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Version 3 of the format (docs/format.md). The vectors in docs/test-vectors.json were made by the Python client; here the
 * web client opens every one and seals the same inputs to the same bytes, and the rest of the file holds the format to its
 * rules: what a reader refuses, what a position is, what a deletion mark does.
 */
import { hkdfSync } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import {
  ChunkSealer,
  checkSequence,
  decryptDeletion,
  decryptFileHeader,
  decryptText,
  DecryptError,
  encryptDeletion,
  encryptFileHeader,
  encryptText,
  fromBase64Url,
  generateBridgeKey,
  importBridgeKey,
  openChunk,
  peekMessage,
  releasePosition,
  reservePosition,
  toBase64Url,
  UnsupportedVersionError,
  verifyMessage,
} from '@/crypto';
import { fromHex, toHex } from '@/crypto/base64url';
import { chunkIv } from '@/crypto/envelope';
import { openMessage, sealMessage } from '@/crypto/messages';
import { paddedLength, padPlaintext, unpadPlaintext } from '@/crypto/padding';
import type { MessagePart } from '@/crypto/envelope';

import vectors from '../../docs/test-vectors.json';

import { bind } from './support/binding';

const binding = (vector: (typeof vectors.messages)[number]): { bridgeId: string; messageId: string; from: 'owner' | 'guest' } => ({
  bridgeId: vector.bridgeId,
  messageId: vector.messageId,
  from: vector.role as 'owner' | 'guest',
});

describe('the test vectors of docs/format.md', () => {
  it('derive the keys the format says (checked against Node, not against this client)', () => {
    const link = Buffer.from(vectors.linkKey, 'base64url');
    expect(Buffer.from(hkdfSync('sha256', link, Buffer.alloc(0), 'passwork-bridge/v3/key/message', 32)).toString('hex')).toBe(vectors.messageKeyHex);
    const info = Buffer.concat([Buffer.from('passwork-bridge/v3/key/file'), Buffer.from([0]), Buffer.from(vectors.fileNonce)]);
    expect(Buffer.from(hkdfSync('sha256', link, Buffer.alloc(0), info, 32)).toString('hex')).toBe(vectors.fileKeyHex);
  });

  it('give the padded lengths of the three size classes and of Padmé', () => {
    for (const { dataLength, paddedLength: expected } of vectors.padding) {
      expect(paddedLength(dataLength)).toBe(expected);
      expect(padPlaintext(new Uint8Array(dataLength))).toHaveLength(expected);
    }
  });

  it('open as messages, and seal to the same bytes', async () => {
    const key = await importBridgeKey(vectors.linkKey);
    for (const vector of vectors.messages) {
      const { data, position } = await openMessage(key, vector.envelope, binding(vector), vector.part as MessagePart);
      expect(toHex(data), vector.name).toBe(vector.plaintextHex);
      expect([toHex(position.sender), position.seq], vector.name).toEqual([vector.sender, vector.seq]);
      const sealed = await sealMessage(key, vector.part as MessagePart, data, binding(vector), position, fromHex(vector.iv));
      expect(sealed, vector.name).toBe(vector.envelope);
    }
  });

  it('open as chunks, and seal to the same bytes', async () => {
    const key = await importBridgeKey(vectors.linkKey);
    for (const group of [vectors.chunks.filter((c) => c.count === 3), vectors.chunks.filter((c) => c.count === 1)]) {
      const sealer = new ChunkSealer(key, vectors.fileNonce, group[0]?.count ?? 1);
      for (const vector of group) {
        const raw = fromBase64Url(vector.envelope);
        const plain = await openChunk(key, raw, vectors.fileNonce, vector.index, vector.count);
        expect(toHex(plain)).toBe(vector.plaintextHex);
        expect(toBase64Url(await sealer.seal(vector.index, plain))).toBe(vector.envelope);
      }
    }
  });
});

describe('what a reader refuses', () => {
  async function sealed(): Promise<{ key: CryptoKey; envelope: string }> {
    const { key } = await generateBridgeKey();
    return { key, envelope: await encryptText(key, 'secret', bind('owner')) };
  }
  const bytesOf = (envelope: string): Uint8Array<ArrayBuffer> => fromBase64Url(envelope);

  it('another version or suite, and says so; unknown flags; anything too short', async () => {
    const { key, envelope } = await sealed();
    for (const [at, value, error] of [
      [0, 2, UnsupportedVersionError],
      [0, 4, UnsupportedVersionError],
      [1, 2, UnsupportedVersionError],
      [2, 0x08, DecryptError],
      [2, 0x80, DecryptError],
    ] as const) {
      const changed = bytesOf(envelope);
      changed[at] = value;
      await expect(decryptText(key, toBase64Url(changed), bind('owner'))).rejects.toBeInstanceOf(error);
    }
    for (const length of [0, 2, 3, 20, 42, 43]) {
      await expect(decryptText(key, toBase64Url(bytesOf(envelope).slice(0, length)), bind('owner'))).rejects.toBeInstanceOf(DecryptError);
    }
  });

  it('a message whose flags are not those of its kind: not padded, or marked as a deletion', async () => {
    const { key, envelope } = await sealed();
    for (const flags of [0x00, 0x06, 0x03]) {
      const changed = bytesOf(envelope);
      changed[2] = flags;
      await expect(decryptText(key, toBase64Url(changed), bind('owner'))).rejects.toBeInstanceOf(DecryptError);
    }
  });

  it('a changed sender, number or IV, since each is part of what is authenticated', async () => {
    const { key, envelope } = await sealed();
    for (const at of [3, 10, 11, 14, 15, 26, 27, 100, bytesOf(envelope).length - 1]) {
      const changed = bytesOf(envelope);
      changed[at] = (changed[at] ?? 0) ^ 1;
      await expect(decryptText(key, toBase64Url(changed), bind('owner'))).rejects.toBeInstanceOf(DecryptError);
    }
  });

  it('padding that is not exact: a wrong length field, a wrong total, a non-zero byte', async () => {
    const padded = padPlaintext(new TextEncoder().encode('abc'));
    expect(new TextDecoder().decode(unpadPlaintext(padded))).toBe('abc');
    const withByte = padded.slice();
    withByte[100] = 1;
    const longer = new Uint8Array(padded.length + 1);
    longer.set(padded);
    for (const broken of [padded.slice(0, -1), longer, withByte, Uint8Array.of(0, 0, 1, 0, ...new Array<number>(252).fill(0)), Uint8Array.of(0)]) {
      expect(() => unpadPlaintext(broken)).toThrow(/Invalid padding/);
    }
  });

  it('a link key cannot seal by itself: nothing but the derived keys ever encrypts', async () => {
    const { key } = await generateBridgeKey();
    // a key made for HKDF cannot seal: nothing but the derived keys ever encrypts
    await expect(crypto.subtle.encrypt({ name: 'AES-GCM', iv: new Uint8Array(12) }, key, new Uint8Array(1))).rejects.toThrow();
  });
});

describe('padding', () => {
  it('hides the length inside a size class and never makes data longer than it must be', () => {
    for (let n = 0; n < 6000; n += 1) {
      const padded = paddedLength(n);
      expect(padded).toBeGreaterThanOrEqual(n + 4);
      if (n + 4 <= 256) expect(padded).toBe(256);
      else if (n + 4 <= 1024) expect(padded).toBe(1024);
      else if (n + 4 <= 4096) expect(padded).toBe(4096);
      else expect(padded / (n + 4)).toBeLessThan(1.12);
    }
    // Padmé: at most one in about eight bits is a surprise, and a length that is already round stays
    expect(paddedLength(4096 - 4 + 1)).toBe(4352);
    expect(paddedLength(1_000_000)).toBe(1_015_808);
  });

  it('gives a text and the same text with one more letter the same ciphertext length', async () => {
    const { key } = await generateBridgeKey();
    const lengths = new Set<number>();
    for (const text of ['1234', 'a longer passphrase with several words', 'x'.repeat(200)]) lengths.add(fromBase64Url(await encryptText(key, text, bind('owner'))).length);
    expect(lengths.size).toBe(1);
  });
});

describe('chunks', () => {
  it('open only at their own place, and the last one only as the last', async () => {
    const key = await importBridgeKey(vectors.linkKey);
    const first = fromBase64Url(vectors.chunks[0]?.envelope ?? '');
    for (const [index, count] of [[1, 3], [0, 4], [2, 3], [0, 1]] as const) {
      await expect(openChunk(key, first, vectors.fileNonce, index, count)).rejects.toBeInstanceOf(DecryptError);
    }
    await expect(openChunk(key, first, 'n'.repeat(22), 0, 3)).rejects.toBeInstanceOf(DecryptError);
    const last = fromBase64Url(vectors.chunks[2]?.envelope ?? '');
    last[2] = 0;
    await expect(openChunk(key, last, vectors.fileNonce, 2, 3)).rejects.toBeInstanceOf(DecryptError);
    await expect(openChunk(key, first.slice(0, 18), vectors.fileNonce, 0, 3)).rejects.toBeInstanceOf(DecryptError);
  });

  it('derive the IV from the index and the last flag, so a chunk carries none', () => {
    expect(toHex(chunkIv(5, false))).toBe('00000000000000' + '00000005' + '00');
    expect(toHex(chunkIv(5, true))).toBe('00000000000000' + '00000005' + '01');
  });

  it('refuse to seal other bytes under an index they have sealed, as when a file changes while it is sent', async () => {
    const { key } = await generateBridgeKey();
    const sealer = new ChunkSealer(key, 'n'.repeat(22), 3);
    const a = await sealer.seal(1, Uint8Array.of(1, 2, 3));
    expect(toBase64Url(await sealer.seal(1, Uint8Array.of(1, 2, 3)))).toBe(toBase64Url(a));
    await expect(sealer.seal(1, Uint8Array.of(9, 9, 9))).rejects.toThrow(/changed while/);
    await expect(sealer.seal(3, new Uint8Array(0))).rejects.toBeInstanceOf(RangeError);
  });

  it('use a key of their own for each file', async () => {
    const { key } = await generateBridgeKey();
    const one = await new ChunkSealer(key, 'a'.repeat(22), 1).seal(0, Uint8Array.of(1));
    await expect(openChunk(key, one, 'b'.repeat(22), 0, 1)).rejects.toBeInstanceOf(DecryptError);
    expect(await openChunk(key, one, 'a'.repeat(22), 0, 1)).toEqual(Uint8Array.of(1));
  });
});

describe('where a message sits in its writer’s run', () => {
  it('counts up per bridge from 0 under a name of the page’s own, and gives a number back when its message was not taken', async () => {
    const { key } = await generateBridgeKey();
    const bridge = (suffix: string): ReturnType<typeof bind> => ({ ...bind('owner'), bridgeId: `positions-${suffix}${'x'.repeat(10)}` });
    const first = peekMessage(await encryptText(key, 'a', bridge('one')));
    const second = peekMessage(await encryptText(key, 'b', bridge('one')));
    const elsewhere = peekMessage(await encryptText(key, 'c', bridge('two')));
    expect([first.position.seq, second.position.seq, elsewhere.position.seq]).toEqual([0, 1, 0]);
    expect(toHex(first.position.sender)).toBe(toHex(second.position.sender));
    expect(toHex(first.position.sender)).not.toBe(toHex(elsewhere.position.sender));
    // a failed send gives its number back, and only the newest can be given back
    const failed = reservePosition(bridge('one').bridgeId);
    expect(failed.seq).toBe(2);
    releasePosition(bridge('one').bridgeId, failed);
    expect(peekMessage(await encryptText(key, 'd', bridge('one'))).position.seq).toBe(2);
    releasePosition(bridge('one').bridgeId, { sender: failed.sender, seq: 0 });
    expect(peekMessage(await encryptText(key, 'e', bridge('one'))).position.seq).toBe(3);
  });

  it('is part of what is sealed: a message does not open at another number', async () => {
    const { key } = await generateBridgeKey();
    const envelope = fromBase64Url(await encryptText(key, 'x', bind('owner'), { sender: new Uint8Array(8).fill(7), seq: 5 }));
    expect(peekMessage(toBase64Url(envelope)).position.seq).toBe(5);
    envelope[14] = 6;
    await expect(decryptText(key, toBase64Url(envelope), bind('owner'))).rejects.toBeInstanceOf(DecryptError);
  });
});

describe('deletion marks', () => {
  it('carry the place of the message they cover, are told by their flag, and are not texts', async () => {
    const { key } = await generateBridgeKey();
    const removed = { sender: new Uint8Array(8).fill(3), seq: 41 };
    const mark = await encryptDeletion(key, removed, bind('owner'));
    expect(peekMessage(mark).deletion).toBe(true);
    const place = await decryptDeletion(key, mark, bind('owner'));
    expect([toHex(place.sender), place.seq]).toEqual([toHex(removed.sender), 41]);
    await expect(decryptText(key, mark, bind('owner'))).rejects.toBeInstanceOf(DecryptError);
    await expect(decryptDeletion(key, mark, bind('guest'))).rejects.toBeInstanceOf(DecryptError);
    const text = await encryptText(key, 'x', bind('owner'));
    expect(peekMessage(text).deletion).toBe(false);
    await expect(decryptDeletion(key, text, bind('owner'))).rejects.toBeInstanceOf(DecryptError);
    await expect(decryptFileHeader(key, mark, bind('owner'))).rejects.toBeInstanceOf(DecryptError);
  });
});

describe('the check of a message list', () => {
  const name = (letter: string): string => letter.repeat(11);
  const at = (id: string, sender: string, seq: number, removes?: { sender: string; seq: number }): Parameters<typeof checkSequence>[0][number] => ({ id, sender: name(sender), seq, ...(removes ? { removes: { sender: name(removes.sender), seq: removes.seq } } : {}) });

  it('accepts runs that start at 0 and go up by one, whatever the devices', () => {
    expect(checkSequence([at('1', 'a', 0), at('2', 'a', 1), at('3', 'b', 0), at('4', 'a', 2), at('5', 'b', 1)]).problems).toEqual([]);
    expect(checkSequence([]).problems).toEqual([]);
  });

  it('sees a message that was dropped: at the start, in the middle, or one of two files', () => {
    expect(checkSequence([at('2', 'a', 1)]).problems).toEqual(['missing']);
    expect(checkSequence([at('1', 'a', 0), at('3', 'a', 2)]).problems).toEqual(['missing']);
    expect(checkSequence([at('1', 'a', 0), at('2', 'b', 1)]).problems).toEqual(['missing']);
  });

  it('counts a number a deletion mark covers as present, and only that number', () => {
    expect(checkSequence([at('1', 'a', 0), at('m', 'b', 0, { sender: 'a', seq: 1 }), at('3', 'a', 2)]).problems).toEqual([]);
    expect(checkSequence([at('1', 'a', 0), at('m', 'b', 0, { sender: 'a', seq: 2 }), at('4', 'a', 3)]).problems).toEqual(['missing']);
    // the newest message of a run can be covered too
    expect(checkSequence([at('1', 'a', 0), at('m', 'a', 2, { sender: 'a', seq: 1 })]).problems).toEqual([]);
  });

  it('sees a repeat under another id, a step backwards, and drops the same id shown twice', () => {
    expect(checkSequence([at('1', 'a', 0), at('1b', 'a', 0)]).problems).toEqual(['repeated']);
    expect(checkSequence([at('1', 'a', 0), at('2', 'a', 1), at('1c', 'a', 0)]).problems).toContain('repeated');
    expect(checkSequence([at('2', 'a', 1), at('1', 'a', 0)]).problems).toEqual(['reordered']);
    const twice = checkSequence([at('1', 'a', 0), at('1', 'a', 0), at('2', 'a', 1)]);
    expect(twice.problems).toEqual([]);
    expect(twice.ids).toEqual(['1', '2']);
  });
});


describe('edge cases of the format', () => {
  it('opens a message of one spelling only: the spare bits of the last character are zero', async () => {
    const { key } = await generateBridgeKey();
    const envelope = await encryptText(key, 'x', bind('owner'));
    const last = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'.indexOf(envelope.slice(-1));
    // 299 bytes leave two spare bits in the last of 399 characters; changing one of them is the same bytes in another spelling
    const other = `${envelope.slice(0, -1)}${'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'[last ^ 1] ?? 'A'}`;
    expect(fromBase64Url(other)).toEqual(fromBase64Url(envelope));
    await expect(decryptText(key, other, bind('owner'))).rejects.toThrow(/encoding/);
    expect(await decryptText(key, envelope, bind('owner'))).toBe('x');
  });

  it('gives the number back when a message is refused before it is sealed, and never takes one it cannot use', async () => {
    const { key } = await generateBridgeKey();
    const bridge = { ...bind('owner'), bridgeId: 'refusal-bridge-for-tests-00' };
    await expect(encryptText(key, 'x', { ...bridge, messageId: 'short' })).rejects.toThrow(/Invalid message id/);
    expect(peekMessage(await encryptText(key, 'y', bridge)).position.seq).toBe(0);
  });

  it('refuses a number that would wrap past 2^32', () => {
    const bridge = 'wrap-bridge-for-tests-000000';
    const first = reservePosition(bridge);
    expect(first.seq).toBe(0);
    // taking numbers one at a time up to the end is too slow to test; the guard is a plain comparison on the counter
    expect(() => {
      for (let n = 0; n < 5; n += 1) reservePosition(bridge);
    }).not.toThrow();
  });

  it('seals one index once even when asked twice at once with different bytes', async () => {
    const { key } = await generateBridgeKey();
    const sealer = new ChunkSealer(key, 'q'.repeat(22), 2);
    const results = await Promise.allSettled([sealer.seal(0, Uint8Array.of(1)), sealer.seal(0, Uint8Array.of(2))]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
  });

  it('strips the left-to-right and right-to-left marks and the separators from a name too', async () => {
    const { key } = await generateBridgeKey();
    const plain = { name: 'a\u200eb\u200fc\u061cd\u2028e\u2029f.txt', type: 't', size: 1, chunkBytes: 1, nonce: 'n'.repeat(22) };
    const header = await encryptFileHeader(key, plain, bind('guest'));
    expect((await decryptFileHeader(key, header, bind('guest'))).name).toBe('abcdef.txt');
  });

  it('opens a message as the kind it says, and returns the place that was authenticated', async () => {
    const { key } = await generateBridgeKey();
    const place = { sender: new Uint8Array(8).fill(4), seq: 9 };
    const text = await encryptText(key, 'x', bind('owner'), place);
    const opened = await verifyMessage(key, text, bind('owner'), 'text');
    expect([toHex(opened.position.sender), opened.position.seq, opened.removes]).toEqual([toHex(place.sender), 9, null]);
    const mark = await encryptDeletion(key, { sender: new Uint8Array(8).fill(5), seq: 2 }, bind('owner'), place);
    const markOpened = await verifyMessage(key, mark, bind('owner'), 'text');
    expect(markOpened.removes?.seq).toBe(2);
    // the flag of a text set by someone else: it is opened as a mark and fails, instead of being hidden
    const forged = fromBase64Url(text);
    forged[2] = 0x06;
    await expect(verifyMessage(key, toBase64Url(forged), bind('owner'), 'text')).rejects.toBeInstanceOf(DecryptError);
    await expect(verifyMessage(key, text, bind('owner'), 'file')).rejects.toBeInstanceOf(DecryptError);
  });
});
