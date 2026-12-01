// SPDX-License-Identifier: AGPL-3.0-only
import { bind } from './support/binding';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DecryptError, decryptFileHeader, generateBridgeKey } from '@/crypto';
import { HttpTransport } from '@/api/http';
import { MemoryTransport } from '@/api/memory';
import { ApiError, type FileMessage } from '@/api/types';
import { CHUNK_OVERHEAD, chunkCount, decryptFile, encryptFile } from '@/lib/files';

const bytes = (length: number): Uint8Array<ArrayBuffer> => new Uint8Array(new ArrayBuffer(length)).map((_, i) => (i * 31 + 7) % 256);
const fileOf = (data: Uint8Array<ArrayBuffer>, name = 'photo.jpg', type = 'image/jpeg'): File => new File([data], name, { type });

describe('a long file name', () => {
  it('is cut before it is sealed, so the header stays within what the server takes', async () => {
    const { key } = await generateBridgeKey();
    const long = { name: '📄'.repeat(2000), type: 'application/octet-stream', size: 3, slice: (a: number, b: number) => new Blob([Uint8Array.of(1, 2, 3).slice(a, b)]) };
    const sealed = await encryptFile(key, long, bind('owner'));
    expect(sealed.header.length).toBeLessThanOrEqual(5519);
    const header = await decryptFileHeader(key, sealed.header, bind('owner'));
    expect(Array.from(header.name)).toHaveLength(255);
  });
});

describe('chunked file encryption', () => {
  it('splits a file into sealed chunks and puts it back together', async () => {
    const { key } = await generateBridgeKey();
    const data = bytes(10_000);
    const sealed = await encryptFile(key, fileOf(data), bind('owner'), 4096);
    expect(sealed.chunks).toBe(3);
    expect(sealed.size).toBe(10_000 + 3 * CHUNK_OVERHEAD);
    const chunks = await Promise.all([0, 1, 2].map((i) => sealed.chunk(i)));
    expect(chunks.map((c) => c.length)).toEqual([4096 + CHUNK_OVERHEAD, 4096 + CHUNK_OVERHEAD, 1808 + CHUNK_OVERHEAD]);

    const header = await decryptFileHeader(key, sealed.header, bind('owner'));
    expect(header).toMatchObject({ name: 'photo.jpg', type: 'image/jpeg', size: 10_000, chunkBytes: 4096 });
    const progress: number[] = [];
    const blob = await decryptFile(key, header, 3, (i) => Promise.resolve(chunks[i] ?? new Uint8Array()), (f) => progress.push(f));
    expect(Array.from(new Uint8Array(await blob.arrayBuffer()))).toEqual(Array.from(data));
    expect(blob.type).toBe('image/jpeg');
    expect(progress).toEqual([1 / 3, 2 / 3, 1]);
    await expect(sealed.chunk(3)).rejects.toBeInstanceOf(RangeError);
  });

  it('handles an empty file as one empty chunk', async () => {
    const { key } = await generateBridgeKey();
    const sealed = await encryptFile(key, fileOf(bytes(0), 'empty.txt', ''), bind('owner'));
    expect(sealed.chunks).toBe(1);
    const header = await decryptFileHeader(key, sealed.header, bind('owner'));
    const blob = await decryptFile(key, header, 1, () => sealed.chunk(0));
    expect(blob.size).toBe(0);
    expect(blob.type).toBe('application/octet-stream');
    expect(chunkCount(0, 4096)).toBe(1);
  });

  it('refuses reordered, missing or foreign chunks', async () => {
    const { key } = await generateBridgeKey();
    const one = await encryptFile(key, fileOf(bytes(9000)), bind('owner'), 4096);
    const other = await encryptFile(key, fileOf(bytes(9000)), bind('owner'), 4096);
    const header = await decryptFileHeader(key, one.header, bind('owner'));
    const chunks = await Promise.all([0, 1, 2].map((i) => one.chunk(i)));
    const swapped = [chunks[1], chunks[0], chunks[2]];
    await expect(decryptFile(key, header, 3, (i) => Promise.resolve(swapped[i] ?? new Uint8Array()))).rejects.toBeInstanceOf(DecryptError);
    await expect(decryptFile(key, header, 2, (i) => Promise.resolve(chunks[i] ?? new Uint8Array()))).rejects.toThrow(/incomplete/);
    const foreign = await other.chunk(0);
    await expect(decryptFile(key, header, 3, (i) => (i === 0 ? Promise.resolve(foreign) : Promise.resolve(chunks[i] ?? new Uint8Array())))).rejects.toBeInstanceOf(DecryptError);
  });
});

describe('MemoryTransport files', () => {
  it('stores chunks, reports progress and frees them with the message', async () => {
    const memory = new MemoryTransport();
    const { key } = await generateBridgeKey();
    const created = await memory.createBridge(3600, 2, 'chat');
    const progress: number[] = [];
    const message = (await memory.postFile(created.bridgeId, created.ownerToken, await encryptFile(key, fileOf(bytes(5000)), bind('owner'), 2048), (f) => progress.push(f))) as FileMessage;
    expect(message).toMatchObject({ kind: 'file', chunks: 3, size: 5000 + 3 * CHUNK_OVERHEAD });
    expect(progress.at(-1)).toBe(1);
    const { claimToken } = await memory.claim(created.bridgeId);
    const header = await decryptFileHeader(key, message.header, bind('owner'));
    const blob = await decryptFile(key, header, message.chunks, (i) => memory.getChunk({ bridgeId: created.bridgeId, token: claimToken, messageId: message.id, index: i }));
    expect(blob.size).toBe(5000);
    await memory.deleteMessage({ bridgeId: created.bridgeId, token: created.ownerToken, messageId: message.id });
    await expect(memory.getChunk({ bridgeId: created.bridgeId, token: claimToken, messageId: message.id, index: 0 })).rejects.toBeInstanceOf(ApiError);
  });

  it('keeps recipients of a secret bridge from sending files and caps the size', async () => {
    const memory = new MemoryTransport();
    const { key } = await generateBridgeKey();
    const created = await memory.createBridge(3600, 2, 'secret');
    const { claimToken } = await memory.claim(created.bridgeId);
    const sealed = await encryptFile(key, fileOf(bytes(10)), bind('owner'));
    await expect(memory.postFile(created.bridgeId, claimToken, sealed)).rejects.toThrow(/read-only/);
    memory.maxFileBytes = 5;
    await expect(memory.postFile(created.bridgeId, created.ownerToken, sealed)).rejects.toMatchObject({ code: 'payload_too_large' });
  });
});

describe('HttpTransport files', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('announces the upload, PUTs raw chunks (retrying a dropped one) and attaches it', async () => {
    const { key } = await generateBridgeKey();
    const sealed = await encryptFile(key, fileOf(bytes(5000)), bind('owner'), 4096);
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ uploadId: 'up1', chunkBytes: 4096 }), { status: 201 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockRejectedValueOnce(new TypeError('connection reset'))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'm1', createdAt: 'now', from: 'owner', kind: 'file', header: 'h', chunks: 2, size: 10 }), { status: 201 }));
    const progress: number[] = [];
    const message = await new HttpTransport('/api').postFile('b1', 'tok', sealed, (f) => progress.push(f));
    expect(message).toMatchObject({ id: 'm1' });
    const calls = fetchMock.mock.calls as [string, RequestInit][];
    expect(calls.map(([url, init]) => `${init.method ?? 'GET'} ${url}`)).toEqual([
      'POST /api/bridges/b1/uploads',
      'PUT /api/bridges/b1/uploads/up1/chunks/0',
      'PUT /api/bridges/b1/uploads/up1/chunks/1',
      'PUT /api/bridges/b1/uploads/up1/chunks/1',
      'POST /api/bridges/b1/messages',
    ]);
    expect(JSON.parse(calls[0]?.[1].body as string)).toEqual({ chunks: 2, size: sealed.size });
    const put = calls[1]?.[1];
    expect((put?.headers as Headers).get('content-type')).toBe('application/octet-stream');
    expect((put?.headers as Headers).get('authorization')).toBe('Bearer tok');
    expect(put?.body).toBeInstanceOf(Uint8Array);
    expect(JSON.parse(calls[4]?.[1].body as string)).toEqual({ id: sealed.id, kind: 'file', header: sealed.header, upload: 'up1' });
    expect(progress[0]).toBe(0);
    expect(progress.at(-1)).toBe(1);
  });

  it('downloads one chunk as bytes and reports a full server', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    fetchMock.mockResolvedValueOnce(new Response(new Uint8Array([1, 2, 3]), { status: 200 }));
    const chunk = await new HttpTransport('/api').getChunk({ bridgeId: 'b1', token: 'tok', messageId: 'm1', index: 4 });
    expect(Array.from(chunk)).toEqual([1, 2, 3]);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/bridges/b1/messages/m1/chunks/4');

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: 'storage_full', message: 'Full' }), { status: 507 }));
    const { key } = await generateBridgeKey();
    await expect(new HttpTransport('/api').postFile('b1', 'tok', await encryptFile(key, fileOf(bytes(10)), bind('owner')))).rejects.toMatchObject({ code: 'storage_full', status: 507 });
    // a server that wants another chunk size gets a clear refusal before any chunk goes out
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ uploadId: 'up2', chunkBytes: 1024 }), { status: 201 }));
    await expect(new HttpTransport('/api').postFile('b1', 'tok', await encryptFile(key, fileOf(bytes(10)), bind('owner')))).rejects.toMatchObject({ code: 'bad_request' });
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes('/chunks/'))).toHaveLength(1);
  });
});
