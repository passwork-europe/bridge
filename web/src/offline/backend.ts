// SPDX-License-Identifier: AGPL-3.0-only
import type { OfflineBackend, StoredCopy } from './types';

/** Copies in memory: for tests, and for a browser that has no IndexedDB (then nothing is kept at all). */
export function memoryBackend(): OfflineBackend {
  const copies = new Map<string, StoredCopy>();
  return {
    get: (bridgeId) => Promise.resolve(copies.get(bridgeId) ?? null),
    put: (copy) => {
      copies.set(copy.bridgeId, copy);
      return Promise.resolve();
    },
    delete: (bridgeId) => {
      copies.delete(bridgeId);
      return Promise.resolve();
    },
    update: (bridgeId, change) => {
      const copy = copies.get(bridgeId);
      if (copy === undefined) return Promise.resolve();
      const next = change(copy);
      if (next === null) copies.delete(bridgeId);
      else copies.set(bridgeId, next);
      return Promise.resolve();
    },
    keys: () => Promise.resolve([...copies.keys()]),
  };
}

const DB_NAME = 'bridge-offline';
const STORE = 'copies';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    // a database that never opens must not hold a page for ever
    const timer = setTimeout(() => {
      reject(new Error('IndexedDB did not open.'));
    }, 5000);
    const request = indexedDB.open(DB_NAME, 1);
    request.onblocked = () => {
      reject(new Error('IndexedDB is blocked.'));
    };
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE, { keyPath: 'bridgeId' });
    };
    request.onsuccess = () => {
      clearTimeout(timer);
      resolve(request.result);
    };
    request.onerror = () => {
      clearTimeout(timer);
      reject(request.error ?? new Error('IndexedDB could not be opened.'));
    };
  });
}

function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const request = work(db.transaction(STORE, mode).objectStore(STORE));
        request.onsuccess = () => {
          resolve(request.result);
        };
        request.onerror = () => {
          reject(request.error ?? new Error('IndexedDB failed.'));
        };
      }).finally(() => {
        db.close();
      }),
  );
}

/** The browser's IndexedDB. A non-extractable `CryptoKey` can be stored in it as it is; its bytes are never readable. */
export function indexedDbBackend(): OfflineBackend {
  return {
    get: async (bridgeId) => {
      const found = await run<unknown>('readonly', (store) => store.get(bridgeId) as IDBRequest<unknown>);
      return (found ?? null) as StoredCopy | null;
    },
    put: async (copy) => {
      await run('readwrite', (store) => store.put(copy));
    },
    delete: async (bridgeId) => {
      await run('readwrite', (store) => store.delete(bridgeId));
    },
    update: (bridgeId, change) =>
      open().then(
        (db) =>
          new Promise<void>((resolve, reject) => {
            const tx = db.transaction(STORE, 'readwrite');
            const store = tx.objectStore(STORE);
            const read = store.get(bridgeId) as IDBRequest<unknown>;
            read.onsuccess = () => {
              if (read.result === undefined) return;
              const next = change(read.result as StoredCopy);
              if (next === null) store.delete(bridgeId);
              else store.put(next);
            };
            tx.oncomplete = () => {
              resolve();
            };
            tx.onerror = () => {
              reject(tx.error ?? new Error('IndexedDB failed.'));
            };
            tx.onabort = () => {
              reject(tx.error ?? new Error('IndexedDB aborted.'));
            };
          }).finally(() => {
            db.close();
          }),
      ),
    keys: async () => (await run<IDBValidKey[]>('readonly', (store) => store.getAllKeys())).filter((key): key is string => typeof key === 'string'),
  };
}
