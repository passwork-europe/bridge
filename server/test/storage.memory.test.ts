// SPDX-License-Identifier: AGPL-3.0-only
import { MemoryBlobs } from '../src/storage/blobs.js';
import { MemoryStore } from '../src/store.js';
import { describeStorage } from './support/storageSuite.js';

// The unit run: the memory store with in-memory blobs, no MongoDB, no disk, no network.
describeStorage('MemoryStore with memory blobs', () => {
  const store = new MemoryStore();
  const blobs = new MemoryBlobs();
  return Promise.resolve({
    durable: false,
    open: () => Promise.resolve({ store, blobs }),
    objectKeys: () => Promise.resolve(blobs.keys()),
    dispose: () => Promise.resolve(),
  });
});
