// SPDX-License-Identifier: AGPL-3.0-only
import type { Config } from '../config.js';
import type { BridgeStore } from '../store.js';
import { MemoryStore } from '../store.js';
import { MemoryBlobs, type BlobStore } from './blobs.js';
import { DiskBlobs } from './diskBlobs.js';
import { MongoStore } from './mongoStore.js';
import { S3Blobs } from './s3Blobs.js';
import { scrubError } from './unavailable.js';

export interface Storage {
  readonly store: BridgeStore;
  readonly blobs: BlobStore;
}

/**
 * Opens what the configuration asks for. A store that is asked for and cannot be reached is an error, never a quiet
 * switch to memory: that would look exactly like the loss of every bridge this storage exists to prevent.
 */
export async function openStorage(config: Config): Promise<Storage> {
  const { storage } = config;
  if (storage.kind === 'memory') return { store: new MemoryStore(), blobs: new MemoryBlobs() };
  const store = new MongoStore(storage.mongo);
  try {
    await store.open();
  } catch (error) {
    await store.close();
    throw scrubError(error, config.secrets);
  }
  if (storage.blobs.kind === 's3') {
    const blobs = new S3Blobs(storage.blobs);
    try {
      await blobs.check();
    } catch (error) {
      await store.close();
      await blobs.close();
      throw error;
    }
    return { store, blobs };
  }
  const blobs = new DiskBlobs(storage.blobs.directory);
  try {
    await blobs.open();
  } catch (error) {
    await store.close();
    throw error;
  }
  return { store, blobs };
}
