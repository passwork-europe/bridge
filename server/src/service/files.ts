// SPDX-License-Identifier: AGPL-3.0-only
import { CHUNK_BYTES, CHUNK_OVERHEAD } from '../config.js';
import { ApiError, badRequest } from '../errors.js';
import { randomId } from '../ids.js';
import { fileChunkKey, uploadChunkKey } from '../storage/ops.js';
import { storageFull } from '../store.js';
import type { Upload } from '../types.js';
import type { Auth } from './bridges.js';
import { opEnv, type ServiceContext } from './context.js';
import { MAX_OPEN_UPLOADS } from './limits.js';
import { assertCanPost } from './messages.js';

export interface CreateUploadInput {
  readonly chunks: number;
  readonly size: number;
}

function chunkIndex(raw: string, count: number): number {
  const index = /^\d{1,6}$/.test(raw) ? Number(raw) : -1;
  if (index < 0 || index >= count) throw new ApiError('not_found', 'No such chunk.');
  return index;
}

/** Files: announcing an upload, its encrypted chunks, and reading them back. The bytes are in the blob store, never kept by the process. */
export class Files {
  constructor(private readonly ctx: ServiceContext) {}

  /** Announces a file: how many chunks and how many ciphertext bytes. Nothing is reserved: the budget is charged as chunks arrive. */
  async createUpload(auth: Auth, input: CreateUploadInput): Promise<{ uploadId: string; chunkBytes: number }> {
    const { config, store, clock } = this.ctx;
    assertCanPost(auth);
    const { chunks, size } = input;
    const maxChunks = Math.max(1, Math.ceil(config.maxFileBytes / CHUNK_BYTES));
    if (!Number.isInteger(chunks) || chunks < 1 || chunks > maxChunks) throw badRequest(`chunks must be an integer between 1 and ${String(maxChunks)}`);
    if (!Number.isInteger(size) || size < chunks * CHUNK_OVERHEAD || size > chunks * (CHUNK_BYTES + CHUNK_OVERHEAD)) throw badRequest('size does not match the chunk count');
    if (size - chunks * CHUNK_OVERHEAD > config.maxFileBytes) throw new ApiError('payload_too_large', 'This file is larger than the server accepts.');
    const { bridge } = auth;
    if (bridge.uploads.filter((open) => open.from === auth.role).length >= MAX_OPEN_UPLOADS) throw new ApiError('rate_limited', 'Too many uploads in progress. Finish one first.');
    if ((await store.bytesInUse()) + size > config.maxStorageBytes) throw storageFull();
    const upload: Upload = { id: randomId(16), createdAtMs: clock(), from: auth.role, chunkCount: chunks, size, parts: {} };
    await store.update(bridge.id, { type: 'announceUpload', upload }, opEnv(this.ctx), config.maxStorageBytes, config.maxRecordBytes);
    return { uploadId: upload.id, chunkBytes: CHUNK_BYTES };
  }

  /**
   * Stores one encrypted chunk: the object first, the record that names it second, so a crash between the two leaves
   * an object the sweep deletes with its upload, never a record without bytes. Sending the same index again replaces
   * it, so a failed request can simply be retried.
   */
  async putChunk(auth: Auth, uploadId: string, rawIndex: string, data: Buffer): Promise<void> {
    const { config, store, blobs } = this.ctx;
    const upload = auth.bridge.uploads.find((open) => open.id === uploadId);
    if (upload?.from !== auth.role) throw new ApiError('not_found', 'This upload does not exist or has expired.');
    const index = chunkIndex(rawIndex, upload.chunkCount);
    if (!Buffer.isBuffer(data) || data.length < CHUNK_OVERHEAD || data.length > CHUNK_BYTES + CHUNK_OVERHEAD) throw badRequest('a chunk must be an encrypted block of up to 4 MiB');
    const replaced = upload.parts[String(index)] ?? 0;
    const others = Object.values(upload.parts).reduce((sum, length) => sum + length, 0) - replaced;
    if (others + data.length > upload.size) throw new ApiError('payload_too_large', 'The chunks are larger than the announced size.');
    if ((await store.bytesInUse()) - replaced + data.length > config.maxStorageBytes) throw storageFull();
    const key = uploadChunkKey(auth.bridge.id, uploadId, index);
    await blobs.put(key, data);
    try {
      await store.update(auth.bridge.id, { type: 'recordChunk', uploadId, from: auth.role, index, length: data.length }, opEnv(this.ctx), config.maxStorageBytes, config.maxRecordBytes);
    } catch (error) {
      // The store refused (full, the upload is gone, the bridge was deleted): the object is not kept. A replaced chunk
      // is forgotten as well, since its object has just been overwritten and the record would describe the old bytes.
      await blobs.delete(key).catch(() => undefined);
      if (replaced > 0) await store.update(auth.bridge.id, { type: 'clearChunk', uploadId, index }, opEnv(this.ctx), config.maxStorageBytes, config.maxRecordBytes).catch(() => undefined);
      throw error;
    }
  }

  async getChunk(auth: Auth, messageId: string, rawIndex: string): Promise<Buffer> {
    const message = auth.bridge.messages.find((m) => m.id === messageId);
    if (message?.kind !== 'file') throw new ApiError('not_found', 'This file does not exist.');
    const index = chunkIndex(rawIndex, message.chunks);
    const key = message.blobId !== undefined ? uploadChunkKey(auth.bridge.id, message.blobId, index) : fileChunkKey(auth.bridge.id, messageId, index);
    const chunk = await this.ctx.blobs.get(key);
    if (!chunk) throw new ApiError('not_found', 'This file does not exist.');
    return chunk;
  }
}
