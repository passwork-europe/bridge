// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Where the chunks of files live: one object per chunk, 4 MiB plus 19 bytes. A key is `bridges/{bridgeId}/uploads/{uploadId}/{index}`
 * for a finished file (and for one in progress). The server holds at most the chunks of the requests in flight; it never
 * loads a file whole. An older layout kept finished files under `bridges/{bridgeId}/files/{messageId}/{index}`.
 */
export interface BlobStore {
  put(key: string, data: Buffer): Promise<void>;
  /** The object, or undefined when there is none. */
  get(key: string): Promise<Buffer | undefined>;
  delete(key: string): Promise<void>;
  /** Removes every object whose key starts with the prefix (which ends in `/`). Removing nothing succeeds. */
  deletePrefix(prefix: string): Promise<void>;
  /** Moves an object. Idempotent: when the source is gone and the target is there, it has been moved. */
  move(from: string, to: string): Promise<void>;
  /** The names one level below a prefix (`bridges/` gives bridge ids); for the sweep at start. */
  children(prefix: string): Promise<string[]>;
  /** Epoch ms of the newest object under the prefix, or undefined when there is none. */
  newest(prefix: string): Promise<number | undefined>;
  /** Shared with the record store so a wrong database does not wipe live files. */
  getInstallId(): Promise<string | undefined>;
  setInstallId(id: string): Promise<void>;
  /** Throws when the store cannot be used right now; the health check asks. */
  check(): Promise<void>;
  close(): Promise<void>;
}

/** A key is built from ids and indexes only; anything else is a bug, and on disk it would be a path. */
const KEY = /^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\/?$/;

export function assertKey(key: string): void {
  if (!KEY.test(key) || key.length > 512) throw new Error('invalid blob key');
}

const INSTALL_KEY = 'meta/install';

/** Blobs in the memory of the process: for tests and for a server that keeps everything in memory. */
export class MemoryBlobs implements BlobStore {
  private readonly objects = new Map<string, Buffer>();
  private readonly mtimes = new Map<string, number>();

  put(key: string, data: Buffer): Promise<void> {
    assertKey(key);
    this.objects.set(key, Buffer.from(data));
    this.mtimes.set(key, Date.now());
    return Promise.resolve();
  }

  get(key: string): Promise<Buffer | undefined> {
    return Promise.resolve(this.objects.get(key));
  }

  delete(key: string): Promise<void> {
    this.objects.delete(key);
    this.mtimes.delete(key);
    return Promise.resolve();
  }

  deletePrefix(prefix: string): Promise<void> {
    assertKey(prefix);
    for (const key of [...this.objects.keys()]) if (key.startsWith(prefix)) {
      this.objects.delete(key);
      this.mtimes.delete(key);
    }
    return Promise.resolve();
  }

  move(from: string, to: string): Promise<void> {
    const object = this.objects.get(from);
    if (object) {
      this.objects.set(to, object);
      this.mtimes.set(to, this.mtimes.get(from) ?? Date.now());
      this.objects.delete(from);
      this.mtimes.delete(from);
    } else if (!this.objects.has(to)) {
      return Promise.reject(new Error('blob to move does not exist'));
    }
    return Promise.resolve();
  }

  children(prefix: string): Promise<string[]> {
    const names = new Set<string>();
    for (const key of this.objects.keys()) if (key.startsWith(prefix)) names.add(key.slice(prefix.length).split('/')[0] ?? '');
    return Promise.resolve([...names].filter((name) => name.length > 0));
  }

  newest(prefix: string): Promise<number | undefined> {
    let latest: number | undefined;
    for (const [key, time] of this.mtimes) {
      if (!key.startsWith(prefix)) continue;
      if (latest === undefined || time > latest) latest = time;
    }
    return Promise.resolve(latest);
  }

  getInstallId(): Promise<string | undefined> {
    const value = this.objects.get(INSTALL_KEY);
    return Promise.resolve(value?.toString('utf8'));
  }

  setInstallId(id: string): Promise<void> {
    return this.put(INSTALL_KEY, Buffer.from(id, 'utf8'));
  }

  check(): Promise<void> {
    return Promise.resolve();
  }

  close(): Promise<void> {
    return Promise.resolve();
  }

  /** For tests: how many objects there are, and under what keys. */
  keys(): string[] {
    return [...this.objects.keys()].sort();
  }
}
