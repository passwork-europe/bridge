// SPDX-License-Identifier: AGPL-3.0-only
import { constants } from 'node:fs';
import { access, mkdir, open as openFile, readdir, readFile, rename, rm, stat } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { randomBytes } from 'node:crypto';

import { assertKey, type BlobStore } from './blobs.js';

const INSTALL_KEY = 'meta/install';

/**
 * Blobs on a directory of the machine (`BRIDGE_BLOB_DIR`), a volume only the service user can read and write. A key
 * is a path below it. A chunk is written to a temporary file and renamed into place, so a crash leaves no half chunk
 * under a real key.
 */
export class DiskBlobs implements BlobStore {
  private readonly root: string;

  constructor(directory: string) {
    this.root = resolve(directory);
  }

  private path(key: string): string {
    assertKey(key);
    const path = resolve(this.root, key);
    // the key grammar has no dots, so this cannot fail; it is the line a path traversal would have to cross
    if (!path.startsWith(this.root + sep)) throw new Error('invalid blob key');
    return path;
  }

  /** Creates the directory (0700) when it is not there, and refuses one other users can open. */
  async open(): Promise<void> {
    await mkdir(this.root, { recursive: true, mode: 0o700 });
    const info = await stat(this.root);
    if (!info.isDirectory()) throw new Error('BRIDGE_BLOB_DIR is not a directory');
    // group and others must have no access: ciphertext of every bridge lives here
    if (process.platform !== 'win32' && (info.mode & 0o077) !== 0) throw new Error('BRIDGE_BLOB_DIR must not be readable or writable by anyone but the service user (chmod 700)');
    await access(this.root, constants.R_OK | constants.W_OK);
  }

  async put(key: string, data: Buffer): Promise<void> {
    const path = this.path(key);
    const directory = dirname(path);
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const temporary = `${path}.${randomBytes(6).toString('hex')}.tmp`;
    try {
      const handle = await openFile(temporary, 'w', 0o600);
      try {
        await handle.writeFile(data);
        await handle.sync(); // on disk before the record that names it
      } finally {
        await handle.close();
      }
      await rename(temporary, path);
      // the directory entry itself must reach disk, or a crash can keep the MongoDB record and lose the file
      const dir = await openFile(directory, 'r');
      try {
        await dir.sync();
      } finally {
        await dir.close();
      }
    } catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }
  }

  async get(key: string): Promise<Buffer | undefined> {
    try {
      return await readFile(this.path(key));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    await rm(this.path(key), { force: true });
  }

  async deletePrefix(prefix: string): Promise<void> {
    await rm(this.path(prefix.replace(/\/$/, '')), { recursive: true, force: true });
  }

  async move(from: string, to: string): Promise<void> {
    const target = this.path(to);
    try {
      await mkdir(dirname(target), { recursive: true, mode: 0o700 });
      await rename(this.path(from), target);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      if ((await this.get(to)) === undefined) throw error;
    }
  }

  async children(prefix: string): Promise<string[]> {
    try {
      const entries = await readdir(join(this.root, prefix.replace(/\/$/, '')));
      return entries.filter((name) => !name.endsWith('.tmp') && name !== 'meta');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }
  }

  async newest(prefix: string): Promise<number | undefined> {
    const base = this.path(prefix.replace(/\/$/, ''));
    let latest: number | undefined;
    const walk = async (dir: string): Promise<void> => {
      let entries;
      try {
        entries = await readdir(dir, { withFileTypes: true });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
        throw error;
      }
      for (const entry of entries) {
        if (entry.name.endsWith('.tmp')) continue;
        const full = join(dir, entry.name);
        if (entry.isDirectory()) {
          await walk(full);
          continue;
        }
        const info = await stat(full);
        const time = info.mtimeMs;
        if (latest === undefined || time > latest) latest = time;
      }
    };
    await walk(base);
    return latest;
  }

  async getInstallId(): Promise<string | undefined> {
    try {
      return (await readFile(this.path(INSTALL_KEY), 'utf8')).trim() || undefined;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
      throw error;
    }
  }

  setInstallId(id: string): Promise<void> {
    return this.put(INSTALL_KEY, Buffer.from(id, 'utf8'));
  }

  async check(): Promise<void> {
    await access(this.root, constants.R_OK | constants.W_OK);
  }

  close(): Promise<void> {
    return Promise.resolve();
  }
}
