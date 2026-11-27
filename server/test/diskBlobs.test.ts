// SPDX-License-Identifier: AGPL-3.0-only
import { chmodSync, existsSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { MemoryBlobs } from '../src/storage/blobs.js';
import { DiskBlobs } from '../src/storage/diskBlobs.js';
import { walkKeys } from './support/walk.js';

let root = '';
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});
const open = async (): Promise<DiskBlobs> => {
  root = mkdtempSync(join(tmpdir(), 'bridge-disk-'));
  const blobs = new DiskBlobs(join(root, 'blobs'));
  await blobs.open();
  return blobs;
};

describe('DiskBlobs', () => {
  it('stores, reads, moves, lists and deletes, and leaves no temporary file', async () => {
    const blobs = await open();
    await blobs.put('bridges/aaa/uploads/u1/0', Buffer.from('chunk'));
    expect((await blobs.get('bridges/aaa/uploads/u1/0'))?.toString()).toBe('chunk');
    expect(await blobs.get('bridges/aaa/uploads/u1/7')).toBeUndefined();
    await blobs.move('bridges/aaa/uploads/u1/0', 'bridges/aaa/files/m1/0');
    await blobs.move('bridges/aaa/uploads/u1/0', 'bridges/aaa/files/m1/0');
    await expect(blobs.move('bridges/aaa/uploads/u1/0', 'bridges/aaa/files/zzz/0')).rejects.toThrow();
    expect(await blobs.children('bridges/')).toEqual(['aaa']);
    expect(await blobs.children('nothing/')).toEqual([]);
    expect(walkKeys(join(root, 'blobs')).filter((key) => key.endsWith('.tmp'))).toEqual([]);
    await blobs.delete('bridges/aaa/files/m1/0');
    await blobs.deletePrefix('bridges/aaa/');
    await blobs.deletePrefix('bridges/aaa/');
    expect(walkKeys(join(root, 'blobs'))).toEqual([]);
    await blobs.check();
  });

  it('keeps files private to the service user and refuses a directory others can read', async () => {
    const blobs = await open();
    await blobs.put('bridges/aaa/files/m1/0', Buffer.from('x'));
    expect(statSync(join(root, 'blobs')).mode & 0o077).toBe(0);
    expect(statSync(join(root, 'blobs/bridges/aaa/files/m1/0')).mode & 0o077).toBe(0);
    chmodSync(join(root, 'blobs'), 0o755);
    await expect(new DiskBlobs(join(root, 'blobs')).open()).rejects.toThrow(/chmod 700/);
  });

  it('refuses anything that is not an id path: no traversal, no empty parts, no dots', async () => {
    const blobs = await open();
    for (const key of ['../x', 'bridges/../../x', '/etc/passwd', 'bridges//x', 'a/./b', 'a b', '', 'x'.repeat(600)]) {
      await expect(blobs.put(key, Buffer.alloc(1)), key).rejects.toThrow('invalid blob key');
      await expect(blobs.get(key), key).rejects.toThrow('invalid blob key');
    }
    expect(existsSync(join(root, 'x'))).toBe(false);
  });

  it('is not a directory when it is a file', async () => {
    root = mkdtempSync(join(tmpdir(), 'bridge-disk-'));
    writeFileSync(join(root, 'file'), 'x');
    await expect(new DiskBlobs(join(root, 'file')).open()).rejects.toThrow();
    expect(readdirSync(root)).toEqual(['file']);
  });
});

describe('MemoryBlobs', () => {
  it('behaves like the others', async () => {
    const blobs = new MemoryBlobs();
    await blobs.put('bridges/a/files/m/0', Buffer.from('1'));
    await blobs.move('bridges/a/files/m/0', 'bridges/a/files/n/0');
    await blobs.move('bridges/a/files/m/0', 'bridges/a/files/n/0');
    await expect(blobs.move('bridges/a/files/m/0', 'bridges/a/files/o/0')).rejects.toThrow();
    expect(await blobs.children('bridges/')).toEqual(['a']);
    await blobs.delete('bridges/a/files/n/0');
    await blobs.deletePrefix('bridges/a/');
    expect(blobs.keys()).toEqual([]);
    await blobs.check();
    await blobs.close();
  });
});
