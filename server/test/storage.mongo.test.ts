// SPDX-License-Identifier: AGPL-3.0-only
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { BSON, MongoClient } from 'mongodb';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DiskBlobs } from '../src/storage/diskBlobs.js';
import { MongoStore } from '../src/storage/mongoStore.js';
import type { Bridge, ConnectSession } from '../src/types.js';
import { describeStorage } from './support/storageSuite.js';
import { TestMongo, mongoAvailable, requireMongo } from './support/mongoServer.js';
import { walkKeys } from './support/walk.js';
import { createBridge, makeApp, newMessageId, sendFile, B64 } from './helpers.js';

requireMongo();

function emptyBridge(id: string, now: number, maxViews = 1): Bridge {
  return {
    id,
    createdAtMs: now,
    expiresAtMs: now + 60_000,
    maxViews,
    mode: 'chat',
    views: 0,
    ownerTokenHash: 'h',
    claimTokenHashes: [],
    messages: [],
    uploads: [],
    push: [],
    bytes: 0,
  };
}

// The integration run for MongoDB and the disk store: a real mongod in a one-node replica set.
describe.skipIf(!mongoAvailable)('MongoDB and disk', () => {
  let mongo: TestMongo;
  let counter = 0;
  beforeAll(async () => {
    mongo = await TestMongo.create();
  }, 60_000);
  afterAll(async () => {
    await mongo.destroy();
  });

  const database = (): string => {
    counter += 1;
    return `t${String(counter)}`;
  };

  describeStorage('MongoDB and disk', () => {
    const directory = mkdtempSync(join(tmpdir(), 'bridge-blobs-'));
    const name = database();
    return Promise.resolve({
      durable: true,
      async open() {
        const store = new MongoStore({ url: mongo.url, username: undefined, password: undefined, database: name, tlsCaFile: undefined });
        await store.open();
        const blobs = new DiskBlobs(directory);
        await blobs.open();
        return { store, blobs };
      },
      objectKeys: () => Promise.resolve(walkKeys(directory)),
      dispose: async () => {
        await mongo.drop(name);
        rmSync(directory, { recursive: true, force: true });
      },
    });
  });

  it('keeps a spent view and a deletion when mongod restarts, and does not serve an empty store while it is down', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'bridge-blobs-'));
    const name = database();
    const open = async (): Promise<Awaited<ReturnType<typeof makeApp>>> => {
      const store = new MongoStore({ url: mongo.url, username: undefined, password: undefined, database: name, tlsCaFile: undefined });
      await store.open();
      const blobs = new DiskBlobs(directory);
      await blobs.open();
      return makeApp({}, { store, blobs, now: new Date() });
    };
    const first = await open();
    const bridge = await createBridge(first, 86_400, 2);
    const gone = await createBridge(first, 86_400, 1);
    await first.app.inject({ method: 'POST', url: `/api/bridges/${bridge.bridgeId}/messages`, headers: { authorization: `Bearer ${bridge.ownerToken}` }, payload: { id: newMessageId(), kind: 'text', body: B64 } });
    const claim = await first.app.inject({ method: 'POST', url: `/api/bridges/${bridge.bridgeId}/claims` });
    expect(claim.statusCode).toBe(201);
    expect((await first.app.inject({ method: 'DELETE', url: `/api/bridges/${gone.bridgeId}`, headers: { authorization: `Bearer ${gone.ownerToken}` } })).statusCode).toBe(204);
    await mongo.stop();
    expect((await first.app.inject({ method: 'GET', url: '/api/health' })).statusCode).toBe(503);
    expect((await first.app.inject({ method: 'GET', url: `/api/bridges/${bridge.bridgeId}`, headers: { authorization: `Bearer ${bridge.ownerToken}` } })).statusCode).toBe(503);
    await mongo.start();
    let health = await first.app.inject({ method: 'GET', url: '/api/health' });
    for (let attempt = 0; attempt < 40 && health.statusCode !== 200; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      health = await first.app.inject({ method: 'GET', url: '/api/health' });
    }
    expect(health.statusCode).toBe(200);
    const view = await first.app.inject({ method: 'GET', url: `/api/bridges/${bridge.bridgeId}`, headers: { authorization: `Bearer ${bridge.ownerToken}` } });
    expect(view.statusCode).toBe(200);
    expect(view.json<{ views: number; messages: unknown[] }>().views).toBe(1);
    expect(view.json<{ messages: unknown[] }>().messages).toHaveLength(1);
    expect((await first.app.inject({ method: 'GET', url: `/api/bridges/${gone.bridgeId}`, headers: { authorization: `Bearer ${gone.ownerToken}` } })).statusCode).toBe(404);
    await first.app.close();
    await mongo.stop('SIGKILL');
    await mongo.start();
    const second = await open();
    const again = await second.app.inject({ method: 'GET', url: `/api/bridges/${bridge.bridgeId}`, headers: { authorization: `Bearer ${bridge.ownerToken}` } });
    expect(again.statusCode).toBe(200);
    expect(again.json<{ views: number }>().views).toBe(1);
    expect((await second.app.inject({ method: 'GET', url: `/api/bridges/${gone.bridgeId}`, headers: { authorization: `Bearer ${gone.ownerToken}` } })).statusCode).toBe(404);
    await second.app.close();
    rmSync(directory, { recursive: true, force: true });
  }, 60_000);

  it('lets one of many creates through the bridge cap, and one of many texts through the record cap', async () => {
    const name = database();
    const store = new MongoStore({ url: mongo.url, username: undefined, password: undefined, database: name, tlsCaFile: undefined });
    await store.open();
    const now = Date.now();
    const created = await Promise.all(Array.from({ length: 12 }, (_, index) => store.createBridge(emptyBridge(`cap-${String(index)}`, now), 5).then(() => 'ok' as const, (error: unknown) => error)));
    expect(created.filter((result) => result === 'ok')).toHaveLength(5);
    expect(created.filter((result) => result !== 'ok').every((error) => typeof error === 'object' && error !== null && (error as { code?: string }).code === 'storage_full')).toBe(true);
    expect((await store.stats()).bridges).toBe(5);
    const env = { now, maxMessages: 100, maxOpenUploads: 4, maxPush: 8, maxBridgeTextBytes: 1_000_000 };
    await store.createBridge(emptyBridge('texts', now, 5), 10);
    const posts = await Promise.all(Array.from({ length: 8 }, (_, index) => store.update('texts', { type: 'addText', message: { id: `m${String(index)}`, createdAt: 't', from: 'owner', kind: 'text', body: 'x'.repeat(100), bodyBytes: 100 } }, env, 1_000_000, 250).then(() => 'ok' as const, (error: unknown) => error)));
    expect(posts.filter((result) => result === 'ok')).toHaveLength(2);
    expect(await store.textBytesInUse()).toBe(200);
    await store.close();
  }, 30_000);

  it('refuses to open a standalone mongod, and opens when the URL omits the replica set name', async () => {
    const standalone = await TestMongo.create({ replSet: false });
    try {
      const store = new MongoStore({ url: standalone.url, username: undefined, password: undefined, database: 'alone', tlsCaFile: undefined });
      await expect(store.open()).rejects.toThrow(/replica set/);
      await store.close();
    } finally {
      await standalone.destroy();
    }
    const bare = mongo.url.replace(/\?replicaSet=rs0/, '');
    const store = new MongoStore({ url: bare, username: undefined, password: undefined, database: database(), tlsCaFile: undefined });
    await store.open();
    await store.ping();
    await store.close();
  }, 60_000);

  it('refuses to start when the install ids disagree, and finishes a first start cut short', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'bridge-blobs-'));
    const name = database();
    const store = new MongoStore({ url: mongo.url, username: undefined, password: undefined, database: name, tlsCaFile: undefined });
    await store.open();
    const blobs = new DiskBlobs(directory);
    await blobs.open();
    await store.setInstallId('one');
    await blobs.setInstallId('two');
    const mismatch = await makeApp({}, { store, blobs, now: new Date() });
    await expect(mismatch.app.service.startup()).rejects.toThrow(/install id/);
    await mismatch.app.close();

    const halfName = database();
    const halfDir = mkdtempSync(join(tmpdir(), 'bridge-blobs-'));
    const halfStore = new MongoStore({ url: mongo.url, username: undefined, password: undefined, database: halfName, tlsCaFile: undefined });
    await halfStore.open();
    const halfBlobs = new DiskBlobs(halfDir);
    await halfBlobs.open();
    await halfBlobs.setInstallId('half');
    const half = await makeApp({}, { store: halfStore, blobs: halfBlobs, now: new Date() });
    await half.app.service.startup();
    expect(await halfStore.getInstallId()).toBe('half');
    await createBridge(half, 86_400, 1);
    const client = new MongoClient(mongo.url);
    await client.connect();
    await client.db(halfName).collection<{ _id: string }>('meta').deleteOne({ _id: 'install' });
    await client.close();
    await expect(half.app.service.startup()).rejects.toThrow(/install id/);
    await half.app.close();
    rmSync(directory, { recursive: true, force: true });
    rmSync(halfDir, { recursive: true, force: true });
  });

  it('repairs counters and queues files after a TTL-style deletion, and sessions too', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'bridge-blobs-'));
    const name = database();
    const store = new MongoStore({ url: mongo.url, username: undefined, password: undefined, database: name, tlsCaFile: undefined });
    await store.open();
    const blobs = new DiskBlobs(directory);
    await blobs.open();
    const ctx = await makeApp({}, { store, blobs, now: new Date() });
    const bridge = await createBridge(ctx, 86_400, 2);
    await ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridge.bridgeId}/messages`, headers: { authorization: `Bearer ${bridge.ownerToken}` }, payload: { id: newMessageId(), kind: 'text', body: B64 } });
    await sendFile(ctx, bridge.bridgeId, bridge.ownerToken, [Buffer.alloc(40, 3)]);
    const kept = await createBridge(ctx, 86_400, 1);
    await ctx.app.inject({ method: 'POST', url: `/api/bridges/${kept.bridgeId}/messages`, headers: { authorization: `Bearer ${kept.ownerToken}` }, payload: { id: newMessageId(), kind: 'text', body: 'yy' } });
    const textBefore = await store.textBytesInUse();
    const client = new MongoClient(mongo.url);
    await client.connect();
    const db = client.db(name);
    const bridgeRows = db.collection<{ _id: string; purgeAt: Date; expiresAtMs: number }>('bridges');
    const shell = await bridgeRows.findOne({ _id: bridge.bridgeId });
    if (shell == null) throw new Error('bridge document missing');
    expect(shell.purgeAt).toBeInstanceOf(Date);
    expect(shell.purgeAt.getTime()).toBe(shell.expiresAtMs + 3_600_000);
    const messageIndexes = await db.collection('messages').indexes();
    expect(messageIndexes.some((index) => index.expireAfterSeconds !== undefined)).toBe(false);
    await bridgeRows.deleteOne({ _id: bridge.bridgeId });
    await db.collection<{ _id: string; n: number }>('caps').insertOne({ _id: kept.bridgeId, n: 2 });
    await db.collection<{ _id: string }>('meta').updateOne({ _id: 'usage' }, { $inc: { sessionCount: 2 } });
    await client.close();
    expect(await store.bytesInUse()).toBeGreaterThan(40);
    await ctx.app.service.sweep();
    expect(await store.getBridge(bridge.bridgeId)).toBeUndefined();
    expect(await store.getBridge(kept.bridgeId)).toBeDefined();
    expect(await store.textBytesInUse()).toBe(textBefore - B64.length);
    expect(await store.bytesInUse()).toBe(2);
    expect(walkKeys(directory).some((key) => key.includes(bridge.bridgeId))).toBe(false);
    expect(await store.pendingTrash()).toEqual([]);
    expect((await store.stats()).sessions).toBe(0);
    await ctx.app.close();
    rmSync(directory, { recursive: true, force: true });
  }, 30_000);

  it('drops a bridge once the clock passes its life, and nothing of it remains past the sweep margin', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'bridge-blobs-'));
    const store = new MongoStore({ url: mongo.url, username: undefined, password: undefined, database: database(), tlsCaFile: undefined });
    await store.open();
    const blobs = new DiskBlobs(directory);
    await blobs.open();
    const now = new Date();
    const ctx = await makeApp({ maxTtlSeconds: 120 }, { store, blobs, now });
    const bridge = await createBridge(ctx, 120, 1);
    await sendFile(ctx, bridge.bridgeId, bridge.ownerToken, [Buffer.alloc(20, 9)]);
    ctx.advance(120_000 + 3_600_000 + 30_000);
    await ctx.app.service.startup();
    expect(await store.getBridge(bridge.bridgeId)).toBeUndefined();
    expect(walkKeys(directory).filter((key) => !key.startsWith('meta/'))).toEqual([]);
    expect(await store.bytesInUse()).toBe(0);
    expect(await store.textBytesInUse()).toBe(0);
    await ctx.app.close();
    rmSync(directory, { recursive: true, force: true });
  });

  it('keeps each document under 16 MiB at the product maximums, and refuses a larger one', async () => {
    const shell = emptyBridge('wide', Date.now(), 100);
    const wide: Bridge = {
      ...shell,
      claimTokenHashes: Array.from({ length: 100 }, (_, index) => `h${String(index).padStart(40, 'a')}`),
      uploads: Array.from({ length: 8 }, (_, upload) => ({
        id: `u${String(upload)}`,
        createdAtMs: shell.createdAtMs,
        from: upload < 4 ? 'owner' : 'guest',
        chunkCount: 25,
        size: 100 * 1024 * 1024,
        parts: Object.fromEntries(Array.from({ length: 25 }, (__, part) => [String(part), 4 * 1024 * 1024])),
      })),
      push: Array.from({ length: 8 }, () => ({ role: 'owner' as const, target: { token: 't'.repeat(200), env: 'production' as const } })),
    };
    expect(BSON.calculateObjectSize({ ...wide, messages: undefined })).toBeLessThan(1024 * 1024);
    const body = 'A'.repeat(256 * 1024);
    expect(BSON.calculateObjectSize({ body })).toBeLessThan(12 * 1024 * 1024);
    const store = new MongoStore({ url: mongo.url, username: undefined, password: undefined, database: database(), tlsCaFile: undefined });
    await store.open();
    const now = Date.now();
    await store.createBridge(emptyBridge('huge', now), 10);
    const env = { now, maxMessages: 10, maxOpenUploads: 4, maxPush: 8, maxBridgeTextBytes: 20 * 1024 * 1024 };
    await expect(store.update('huge', { type: 'addText', message: { id: 'big', createdAt: 't', from: 'owner', kind: 'text', body: 'B'.repeat(13 * 1024 * 1024), bodyBytes: 13 * 1024 * 1024 } }, env, 64 * 1024 * 1024, 64 * 1024 * 1024)).rejects.toMatchObject({ code: 'storage_full' });
    expect(await store.getBridge('huge')).toMatchObject({ messages: [] });
    expect(await store.textBytesInUse()).toBe(0);
    await store.close();
  });

  it('loads text bodies only for a view', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'bridge-blobs-'));
    const store = new MongoStore({ url: mongo.url, username: undefined, password: undefined, database: database(), tlsCaFile: undefined });
    await store.open();
    const blobs = new DiskBlobs(directory);
    await blobs.open();
    const ctx = await makeApp({ maxBridgeTextBytes: 64 * 1024 * 1024, maxRecordBytes: 64 * 1024 * 1024 }, { store, blobs, now: new Date() });
    const bridge = await createBridge(ctx, 86_400, 10);
    const body = 'A'.repeat(20_000);
    for (let index = 0; index < 5; index += 1) {
      const res = await ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridge.bridgeId}/messages`, headers: { authorization: `Bearer ${bridge.ownerToken}` }, payload: { id: newMessageId(), kind: 'text', body } });
      expect(res.statusCode).toBe(201);
    }
    const light = await store.getBridge(bridge.bridgeId, { bodies: false });
    expect(light?.messages.every((message) => message.kind === 'text' && message.body === '')).toBe(true);
    const full = await store.hydrate(light ?? emptyBridge(bridge.bridgeId, Date.now()));
    expect(full.messages[0]).toMatchObject({ kind: 'text', body });
    await ctx.app.close();
    rmSync(directory, { recursive: true, force: true });
  });

  it('deletes a caps row when the last session of a bridge is deleted', async () => {
    const name = database();
    const store = new MongoStore({ url: mongo.url, username: undefined, password: undefined, database: name, tlsCaFile: undefined });
    await store.open();
    const now = Date.now();
    await store.createBridge(emptyBridge('caps', now), 10);
    const session: ConnectSession = {
      id: 'sess',
      bridgeId: 'caps',
      code: 'ABCDEF',
      createdAtMs: now,
      codeExpiresAtMs: now + 60_000,
      ownerKeyHash: 'h',
      ownerRoom: 'room',
      status: 'waiting',
    };
    expect(await store.createSession(session, { maxSessions: 100, maxPerBridge: 10 })).toBe(true);
    expect((await store.stats()).sessions).toBe(1);
    expect(await store.deleteSession('sess')).toBe(true);
    const client = new MongoClient(mongo.url);
    await client.connect();
    expect(await client.db(name).collection<{ _id: string }>('caps').findOne({ _id: 'caps' })).toBeNull();
    await client.close();
    expect((await store.stats()).sessions).toBe(0);
    await store.close();
  });

  it('returns sessionCount to zero when a TTL deletion removed the session before the bridge', async () => {
    const name = database();
    const store = new MongoStore({ url: mongo.url, username: undefined, password: undefined, database: name, tlsCaFile: undefined });
    await store.open();
    const now = Date.now();
    await store.createBridge(emptyBridge('ttl', now), 10);
    const session: ConnectSession = {
      id: 'gone',
      bridgeId: 'ttl',
      code: 'GHIJKL',
      createdAtMs: now,
      codeExpiresAtMs: now + 60_000,
      ownerKeyHash: 'h',
      ownerRoom: 'room',
      status: 'waiting',
    };
    expect(await store.createSession(session, { maxSessions: 100, maxPerBridge: 10 })).toBe(true);
    const client = new MongoClient(mongo.url);
    await client.connect();
    expect((await client.db(name).collection<{ _id: string }>('sessions').deleteOne({ _id: 'gone' })).deletedCount).toBe(1);
    await client.close();
    expect(await store.removeBridge('ttl')).toBe(true);
    expect((await store.stats()).sessions).toBe(0);
    await store.close();
  });

  it('drains more than one batch of orphan ledger rows', async () => {
    const name = database();
    const store = new MongoStore({ url: mongo.url, username: undefined, password: undefined, database: name, tlsCaFile: undefined });
    await store.open();
    const count = 160;
    const client = new MongoClient(mongo.url);
    await client.connect();
    const db = client.db(name);
    await db.collection<{ _id: string; bytes: number; textBytes: number }>('ledger').insertMany(Array.from({ length: count }, (_, index) => ({ _id: `orphan-${String(index)}`, bytes: 0, textBytes: 0 })));
    await db.collection<{ _id: string }>('meta').updateOne({ _id: 'usage' }, { $set: { bytes: 0, textBytes: 0, bridgeCount: count, sessionCount: 0 } }, { upsert: true });
    await client.close();
    const env = { now: Date.now(), maxMessages: 10, maxOpenUploads: 4, maxPush: 8, maxBridgeTextBytes: 1000 };
    await store.sweep(Date.now(), env, 'startup');
    const again = new MongoClient(mongo.url);
    await again.connect();
    expect(await again.db(name).collection<{ _id: string }>('ledger').countDocuments()).toBe(0);
    await again.close();
    expect(await store.stats()).toEqual({ bridges: 0, sessions: 0 });
    expect(await store.bytesInUse()).toBe(0);
    await store.close();
  }, 60_000);

  it('lets 25 concurrent creates and texts finish without a busy answer', async () => {
    const store = new MongoStore({ url: mongo.url, username: undefined, password: undefined, database: database(), tlsCaFile: undefined });
    await store.open();
    const now = Date.now();
    const env = { now, maxMessages: 100, maxOpenUploads: 4, maxPush: 8, maxBridgeTextBytes: 1_000_000 };
    const results = await Promise.all(
      Array.from({ length: 25 }, async (_, index) => {
        const id = `burst-${String(index)}`;
        try {
          await store.createBridge(emptyBridge(id, now), 100);
          await store.update(id, { type: 'addText', message: { id: 'm', createdAt: 't', from: 'owner', kind: 'text', body: 'hello', bodyBytes: 5 } }, env, 10_000_000, 10_000_000);
          return 'ok' as const;
        } catch (error) {
          return error;
        }
      }),
    );
    const failed = results.filter((result) => result !== 'ok');
    expect(failed.map((error) => (error instanceof Error ? error.message : String(error)))).toEqual([]);
    expect((await store.stats()).bridges).toBe(25);
    expect(await store.textBytesInUse()).toBe(125);
    await store.close();
  }, 60_000);
});
