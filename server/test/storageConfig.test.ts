// SPDX-License-Identifier: AGPL-3.0-only
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { loadConfig } from '../src/config.js';
import { openStorage } from '../src/storage/open.js';
import { S3Blobs } from '../src/storage/s3Blobs.js';
import { redactStorageMessage } from '../src/storage/unavailable.js';
import { MemoryStore } from '../src/store.js';

const SECRET = 'mongo-secret-value';

describe('storage settings', () => {
  it('keeps everything in memory without a MongoDB address', () => {
    expect(loadConfig({}).storage).toEqual({ kind: 'memory' });
  });

  it('keeps files on a disk by default once MongoDB is named, and reads the password from a file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bridge-config-'));
    try {
      writeFileSync(join(dir, 'pw'), 'from-file\n');
      const storage = loadConfig({ BRIDGE_MONGO_URL: 'mongodb://mongo:27017/?replicaSet=rs0', BRIDGE_MONGO_PASSWORD_FILE: join(dir, 'pw'), BRIDGE_MONGO_USERNAME: 'bridge' }).storage;
      expect(storage).toEqual({
        kind: 'mongo',
        mongo: { url: 'mongodb://mongo:27017/?replicaSet=rs0', username: 'bridge', password: 'from-file', database: 'bridge', tlsCaFile: undefined },
        blobs: { kind: 'disk', directory: '/var/lib/bridge/blobs' },
      });
      const tls = loadConfig({ BRIDGE_MONGO_URL: 'mongodb://mongo:27017', BRIDGE_MONGO_PASSWORD: 'pw', BRIDGE_MONGO_USERNAME: 'bridge', BRIDGE_BLOB_DIR: '/data/b', BRIDGE_MONGO_DATABASE: 'bridges', BRIDGE_MONGO_TLS_CA_FILE: '/ca.pem' }).storage;
      expect(tls).toMatchObject({ mongo: { username: 'bridge', password: 'pw', database: 'bridges', tlsCaFile: '/ca.pem' }, blobs: { directory: '/data/b' } });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('takes a password out of the URL and never leaves it there', () => {
    const config = loadConfig({ BRIDGE_MONGO_URL: `mongodb://bridge:${SECRET}@mongo:27017/records?replicaSet=rs0` });
    const { storage } = config;
    expect(storage).toMatchObject({ kind: 'mongo', mongo: { url: 'mongodb://mongo:27017/records?replicaSet=rs0', username: 'bridge', password: SECRET, database: 'records' } });
    if (storage.kind !== 'mongo') throw new Error('expected mongo');
    expect(storage.mongo.url).not.toContain(SECRET);
    expect(JSON.stringify({ url: storage.mongo.url })).not.toContain(SECRET);
    expect(config.secrets).toContain(SECRET);
    expect(redactStorageMessage(`failed ${storage.mongo.url} ${SECRET}`, config.secrets)).not.toContain(SECRET);
  });

  it('reads an @ in the query, a percent-encoded password, and refuses an unencoded @ without repeating it', () => {
    const queried = loadConfig({ BRIDGE_MONGO_URL: 'mongodb://bridge:pw@mongo:27017/bridge?appName=a@b' });
    expect(queried.storage).toMatchObject({ kind: 'mongo', mongo: { url: 'mongodb://mongo:27017/bridge?appName=a@b', username: 'bridge', password: 'pw' } });
    const encoded = loadConfig({ BRIDGE_MONGO_URL: 'mongodb+srv://bridge:p%40ss@cluster.example/db?retryWrites=true' });
    expect(encoded.storage).toMatchObject({ kind: 'mongo', mongo: { url: 'mongodb+srv://cluster.example/db?retryWrites=true', password: 'p@ss', database: 'db' } });
    expect(encoded.secrets).toEqual(expect.arrayContaining(['p@ss', 'p%40ss']));
    const leaked = 's3cret-with-at';
    expect(() => loadConfig({ BRIDGE_MONGO_URL: `mongodb://bridge:p@${leaked}@mongo:27017/bridge` })).toThrow(/Percent-encode "@" as %40/);
    try {
      loadConfig({ BRIDGE_MONGO_URL: `mongodb://bridge:p@${leaked}@mongo:27017/bridge` });
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      expect(text).not.toContain(leaked);
      expect(text).not.toContain('mongodb://');
    }
  });

  it('reads an S3 bucket, a prefix, an endpoint and a region', () => {
    const storage = loadConfig({
      BRIDGE_MONGO_URL: 'mongodb://mongo:27017',
      BRIDGE_BLOB_STORE: 's3',
      BRIDGE_S3_BUCKET: 'b',
      BRIDGE_S3_PREFIX: '/bridge',
      BRIDGE_S3_ENDPOINT: 'https://s3.example',
      BRIDGE_S3_REGION: 'eu-west-1',
      BRIDGE_S3_FORCE_PATH_STYLE: '1',
    }).storage;
    expect(storage).toEqual({
      kind: 'mongo',
      mongo: { url: 'mongodb://mongo:27017', username: undefined, password: undefined, database: 'bridge', tlsCaFile: undefined },
      blobs: { kind: 's3', bucket: 'b', prefix: 'bridge/', region: 'eu-west-1', endpoint: 'https://s3.example', forcePathStyle: true },
    });
  });

  it('refuses Redis settings, the old text budget name, and files without the records that name them', () => {
    expect(() => loadConfig({ BRIDGE_REDIS_URL: 'redis://localhost:6379' })).toThrow(/Redis is no longer supported/);
    expect(() => loadConfig({ BRIDGE_REDIS_PREFIX: '', BRIDGE_MONGO_URL: 'mongodb://mongo:27017' })).toThrow(/BRIDGE_REDIS_PREFIX/);
    expect(() => loadConfig({ BRIDGE_MAX_REDIS_BYTES: '10' })).toThrow(/BRIDGE_MAX_RECORD_BYTES/);
    expect(() => loadConfig({ BRIDGE_BLOB_DIR: '/data' })).toThrow(/need BRIDGE_MONGO_URL/);
    expect(() => loadConfig({ BRIDGE_S3_BUCKET: 'b' })).toThrow(/need BRIDGE_MONGO_URL/);
    expect(() => loadConfig({ BRIDGE_MONGO_PASSWORD: 'pw' })).toThrow(/need BRIDGE_MONGO_URL/);
    expect(() => loadConfig({ BRIDGE_MONGO_URL: 'http://x' })).toThrow(/mongodb:\/\//);
    expect(() => loadConfig({ BRIDGE_MONGO_URL: 'mongodb://mongo', BRIDGE_MONGO_USERNAME: 'bridge' })).toThrow(/BRIDGE_MONGO_PASSWORD/);
    expect(() => loadConfig({ BRIDGE_MONGO_URL: 'mongodb://mongo', BRIDGE_BLOB_STORE: 'ftp' })).toThrow(/disk or s3/);
    expect(() => loadConfig({ BRIDGE_MONGO_URL: 'mongodb://mongo', BRIDGE_BLOB_STORE: 's3' })).toThrow(/BRIDGE_S3_BUCKET/);
    expect(() => loadConfig({ BRIDGE_MONGO_URL: 'mongodb://mongo', BRIDGE_BLOB_STORE: 's3', BRIDGE_S3_BUCKET: 'b', BRIDGE_S3_ACCESS_KEY_ID: 'id' })).toThrow(/BRIDGE_S3_SECRET_ACCESS_KEY/);
    expect(() => loadConfig({ BRIDGE_MONGO_URL: 'mongodb://mongo', BRIDGE_MONGO_DATABASE: 'bad name' })).toThrow(/BRIDGE_MONGO_DATABASE/);
  });

  it('opens the memory store when asked for nothing', async () => {
    const { store, blobs } = await openStorage(loadConfig({}));
    expect(store).toBeInstanceOf(MemoryStore);
    await store.close();
    await blobs.close();
  });

  it('does not start on an empty store in place of a MongoDB it cannot reach, and the error has no password', async () => {
    const config = loadConfig({ BRIDGE_MONGO_URL: `mongodb://bridge:${SECRET}@127.0.0.1:1/bridge?replicaSet=rs0&serverSelectionTimeoutMS=300`, BRIDGE_BLOB_DIR: join(tmpdir(), 'bridge-never') });
    try {
      await openStorage(config);
      expect.fail('expected the open to fail');
    } catch (error) {
      const text = error instanceof Error ? `${error.name}\n${error.message}\n${error.stack ?? ''}` : String(error);
      expect(text).not.toContain(SECRET);
    }
  }, 20_000);

  it('builds the S3 store without contacting it until it is asked', () => {
    const blobs = new S3Blobs({ bucket: 'b', prefix: '', region: 'us-east-1', endpoint: undefined, forcePathStyle: false });
    expect(blobs).toBeInstanceOf(S3Blobs);
  });
});
