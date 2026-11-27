// SPDX-License-Identifier: AGPL-3.0-only
import type { LightMyRequestResponse } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';

import { ApiError } from '../../src/errors.js';
import type { BlobStore } from '../../src/storage/blobs.js';
import type { BridgeStore } from '../../src/store.js';
import { B64, GUEST_KEY, OWNER_KEY, WRAPPED_KEY, createBridge, makeApp, newMessageId, sendFile, type TestContext } from '../helpers.js';
import { keyCommitment, CONNECT_COMMIT_LABEL } from '../../src/exchangeKeys.js';

/** What a storage setup gives the suite: stores to build an app on, and how to open them again as a new process would. */
export interface StorageSetup {
  /** Opens the stores. Called again after `close()` of the app, it must see what was written before: a restart. */
  open(): Promise<{ store: BridgeStore; blobs: BlobStore }>;
  /** Keys of every object in the blob store, to check what is left. */
  objectKeys(): Promise<string[]>;
  /** True when a restart keeps what was stored (not for the memory of a process). */
  readonly durable: boolean;
}

const auth = (token: string): { authorization: string } => ({ authorization: `Bearer ${token}` });
// The database backstop uses its own clock, so the tests start at the real time
const START = new Date(Math.floor(Date.now() / 1000) * 1000);

/**
 * The behaviour every storage setup owes (docs/decisions/0006-durable-storage.md, docs/specs: STORAGE-*): the same
 * HTTP flows over the memory store and blobs, over MongoDB and a disk, and over MongoDB and S3.
 */
export function describeStorage(name: string, makeSetup: () => Promise<StorageSetup & { dispose(): Promise<void> }>, overrides: Partial<Parameters<typeof makeApp>[0]> = {}): void {
  describe(name, () => {
    let setup: (StorageSetup & { dispose(): Promise<void> }) | undefined;
    let ctx: TestContext | undefined;

    const start = async (config: Parameters<typeof makeApp>[0] = {}, now: Date = START): Promise<TestContext> => {
      if (!setup) throw new Error('no setup');
      const parts = await setup.open();
      ctx = await makeApp({ ...overrides, ...config }, { ...parts, now });
      return ctx;
    };

    afterEach(async () => {
      await ctx?.app.close().catch(() => undefined);
      ctx = undefined;
      await setup?.dispose();
      setup = undefined;
    });

    const prepare = async (): Promise<StorageSetup> => {
      setup = await makeSetup();
      return setup;
    };

    const keysOf = async (): Promise<string[]> => ((await setup?.objectKeys()) ?? []).filter((key) => !key.startsWith('meta/'));

    it('serves a text and a file back, byte for byte, and keeps no bytes of the file in the record', async () => {
      await prepare();
      const c = await start();
      const bridge = await createBridge(c, 3600, 2);
      const chunks = [Buffer.alloc(4 * 1024 * 1024 + 19, 1), Buffer.alloc(300, 2)];
      const file = await sendFile(c, bridge.bridgeId, bridge.ownerToken, chunks);
      for (const [index, chunk] of chunks.entries()) {
        const res = await c.app.inject({ method: 'GET', url: `/api/bridges/${bridge.bridgeId}/messages/${file.id}/chunks/${String(index)}`, headers: auth(bridge.ownerToken) });
        expect(res.statusCode).toBe(200);
        expect(res.rawPayload.equals(chunk)).toBe(true);
      }
      const record = await c.store.getBridge(bridge.bridgeId);
      expect(JSON.stringify(record)).not.toContain('AQEB');
      const keys = await keysOf();
      expect(keys).toHaveLength(2);
      expect(keys.every((key) => key.includes('/uploads/') && key.startsWith(`bridges/${bridge.bridgeId}/`))).toBe(true);
    });

    it('deletes the objects of a message with it, and of a bridge with it', async () => {
      await prepare();
      const c = await start();
      const bridge = await createBridge(c);
      const first = await sendFile(c, bridge.bridgeId, bridge.ownerToken, [Buffer.alloc(64, 3)]);
      await sendFile(c, bridge.bridgeId, bridge.ownerToken, [Buffer.alloc(64, 4)]);
      expect(await keysOf()).toHaveLength(2);
      await c.app.inject({ method: 'DELETE', url: `/api/bridges/${bridge.bridgeId}/messages/${first.id}`, headers: auth(bridge.ownerToken) });
      expect(await keysOf()).toHaveLength(1);
      expect(await c.store.bytesInUse()).toBe(64);
      await c.app.inject({ method: 'DELETE', url: `/api/bridges/${bridge.bridgeId}`, headers: auth(bridge.ownerToken) });
      expect(await keysOf()).toEqual([]);
      expect(await c.store.bytesInUse()).toBe(0);
      expect((await c.store.stats()).bridges).toBe(0);
    });

    it('lets six clients claim the last view at once: one gets it, five get view_limit, the counter stays 1', async () => {
      await prepare();
      const c = await start();
      const bridge = await createBridge(c, 3600, 1, 'secret');
      const results = await Promise.all(Array.from({ length: 6 }, () => c.app.inject({ method: 'POST', url: `/api/bridges/${bridge.bridgeId}/claims` })));
      expect(results.map((res) => res.statusCode).sort()).toEqual([201, 410, 410, 410, 410, 410]);
      expect(results.filter((res) => res.statusCode === 410).every((res) => res.json<{ error: string }>().error === 'view_limit')).toBe(true);
      expect((await c.store.getBridge(bridge.bridgeId))?.views).toBe(1);
    });

    it('lets one of two completions of a connect session win, and spends one view', async () => {
      await prepare();
      const c = await start();
      const bridge = await createBridge(c, 3600, 5);
      const code = await c.app.inject({ method: 'POST', url: `/api/bridges/${bridge.bridgeId}/connect-codes`, headers: auth(bridge.ownerToken), payload: { ownerKeyHash: keyCommitment(CONNECT_COMMIT_LABEL, OWNER_KEY) } });
      const { sessionId, code: typed } = code.json<{ sessionId: string; code: string }>();
      const joined = await c.app.inject({ method: 'POST', url: '/api/connect', payload: { code: typed } });
      const { pollToken } = joined.json<{ pollToken: string }>();
      await c.app.inject({ method: 'POST', url: `/api/connect/${sessionId}/key`, headers: auth(pollToken), payload: { publicKey: GUEST_KEY } });
      expect((await c.app.inject({ method: 'POST', url: `/api/bridges/${bridge.bridgeId}/connect-codes/${sessionId}/reveal`, headers: auth(bridge.ownerToken), payload: { ownerPublicKey: OWNER_KEY } })).statusCode).toBe(204);
      const both = await Promise.all([1, 2].map(() => c.app.inject({ method: 'POST', url: `/api/bridges/${bridge.bridgeId}/connect-codes/${sessionId}/key`, headers: auth(bridge.ownerToken), payload: { wrappedKey: WRAPPED_KEY } })));
      expect(both.map((res) => res.statusCode).sort()).toEqual([204, 409]);
      expect((await c.store.getBridge(bridge.bridgeId))?.views).toBe(1);
      const polled = await Promise.all([1, 2].map(() => c.app.inject({ method: 'GET', url: `/api/connect/${sessionId}`, headers: auth(pollToken) })));
      expect(polled.map((res) => res.statusCode).sort()).toEqual([200, 404]);
    });

    it('lets one of two devices that type the same code at once in', async () => {
      await prepare();
      const c = await start();
      const bridge = await createBridge(c, 3600, 5);
      const code = await c.app.inject({ method: 'POST', url: `/api/bridges/${bridge.bridgeId}/connect-codes`, headers: auth(bridge.ownerToken), payload: { ownerKeyHash: keyCommitment(CONNECT_COMMIT_LABEL, OWNER_KEY) } });
      const { code: typed } = code.json<{ code: string }>();
      const both = await Promise.all([1, 2].map(() => c.app.inject({ method: 'POST', url: '/api/connect', payload: { code: typed } })));
      expect(both.map((res) => res.statusCode).sort()).toEqual([201, 404]);
    });

    it('stops at the byte budget with storage_full, stays up, and keeps the bridges already stored', async () => {
      await prepare();
      const c = await start({ maxStorageBytes: 1100 });
      const keeper = await createBridge(c);
      const text = await c.app.inject({ method: 'POST', url: `/api/bridges/${keeper.bridgeId}/messages`, headers: auth(keeper.ownerToken), payload: { id: newMessageId(), kind: 'text', body: B64 } });
      expect(text.statusCode).toBe(201);
      const filler = await createBridge(c);
      const announce = await c.app.inject({ method: 'POST', url: `/api/bridges/${filler.bridgeId}/uploads`, headers: auth(filler.ownerToken), payload: { chunks: 2, size: 1000 } });
      const { uploadId } = announce.json<{ uploadId: string }>();
      const put = (index: number, size: number): Promise<LightMyRequestResponse> =>
        c.app.inject({ method: 'PUT', url: `/api/bridges/${filler.bridgeId}/uploads/${uploadId}/chunks/${String(index)}`, headers: { ...auth(filler.ownerToken), 'content-type': 'application/octet-stream' }, payload: Buffer.alloc(size, 9) });
      expect((await put(0, 400)).statusCode).toBe(204);
      expect((await put(1, 500)).statusCode).toBe(204);
      await sendFile(c, keeper.bridgeId, keeper.ownerToken, [Buffer.alloc(150, 2)]);
      expect(await c.store.bytesInUse()).toBe(B64.length + 150 + 900);
      // a new announcement that cannot fit, and a chunk that replaces a smaller one and cannot fit either
      const over = await c.app.inject({ method: 'POST', url: `/api/bridges/${keeper.bridgeId}/uploads`, headers: auth(keeper.ownerToken), payload: { chunks: 1, size: 500 } });
      expect(over.statusCode).toBe(507);
      expect(over.json<{ error: string }>().error).toBe('storage_full');
      expect((await put(0, 480)).statusCode).toBe(507);
      // refused before anything was written: the chunk it would have replaced is as it was
      expect(await keysOf()).toHaveLength(3);
      expect(await c.store.bytesInUse()).toBe(B64.length + 150 + 900);
      // and when the store refuses only after the object was written (another request took the room meanwhile), the new object is not kept and the replaced chunk is forgotten
      const real = c.store.update.bind(c.store);
      c.store.update = (id, op, env, max, maxRecord) => (op.type === 'recordChunk' ? Promise.reject(new ApiError('storage_full', 'full')) : real(id, op, env, max, maxRecord));
      expect((await put(0, 410)).statusCode).toBe(507);
      c.store.update = real;
      expect(await keysOf()).toHaveLength(2);
      expect(await c.store.bytesInUse()).toBe(B64.length + 150 + 500);
      // what was stored still opens, and the server is up
      expect((await c.app.inject({ method: 'GET', url: `/api/bridges/${keeper.bridgeId}`, headers: auth(keeper.ownerToken) })).statusCode).toBe(200);
      expect((await c.app.inject({ method: 'GET', url: '/api/health' })).statusCode).toBe(200);
    });

    it('drops an upload nobody finished within the hour, with its objects', async () => {
      await prepare();
      const c = await start();
      const bridge = await createBridge(c, 86_400);
      const announce = await c.app.inject({ method: 'POST', url: `/api/bridges/${bridge.bridgeId}/uploads`, headers: auth(bridge.ownerToken), payload: { chunks: 2, size: 200 } });
      const { uploadId } = announce.json<{ uploadId: string }>();
      await c.app.inject({ method: 'PUT', url: `/api/bridges/${bridge.bridgeId}/uploads/${uploadId}/chunks/0`, headers: { ...auth(bridge.ownerToken), 'content-type': 'application/octet-stream' }, payload: Buffer.alloc(100, 5) });
      expect(await keysOf()).toHaveLength(1);
      c.advance(59 * 60 * 1000);
      await c.app.service.sweep();
      expect(await keysOf()).toHaveLength(1);
      c.advance(2 * 60 * 1000);
      await c.app.service.sweep();
      expect(await keysOf()).toEqual([]);
      expect((await c.store.getBridge(bridge.bridgeId))?.uploads).toEqual([]);
      expect(await c.store.bytesInUse()).toBe(0);
    });

    it('removes an expired bridge, its sessions and its objects when the sweep runs', async () => {
      await prepare();
      const c = await start();
      const bridge = await createBridge(c, 60);
      await sendFile(c, bridge.bridgeId, bridge.ownerToken, [Buffer.alloc(50, 1)]);
      await c.app.inject({ method: 'POST', url: `/api/bridges/${bridge.bridgeId}/connect-codes`, headers: auth(bridge.ownerToken), payload: { ownerKeyHash: keyCommitment(CONNECT_COMMIT_LABEL, OWNER_KEY) } });
      c.advance(61_000);
      await c.app.service.sweep();
      expect(await c.store.getBridge(bridge.bridgeId)).toBeUndefined();
      expect(await keysOf()).toEqual([]);
      expect(await c.store.stats()).toEqual({ bridges: 0, sessions: 0 });
      expect(await c.store.bytesInUse()).toBe(0);
      // removal repeats without harm
      await c.app.service.sweep();
    });

    it('retries a delete of objects that failed: the record is gone, the next sweep takes the objects', async () => {
      await prepare();
      const c = await start();
      const bridge = await createBridge(c);
      const file = await sendFile(c, bridge.bridgeId, bridge.ownerToken, [Buffer.alloc(40, 1)]);
      const real = c.blobs.deletePrefix.bind(c.blobs);
      let failing = true;
      c.blobs.deletePrefix = async (prefix: string): Promise<void> => {
        if (failing) throw new Error('the bucket is away');
        await real(prefix);
      };
      const deleted = await c.app.inject({ method: 'DELETE', url: `/api/bridges/${bridge.bridgeId}/messages/${file.id}`, headers: auth(bridge.ownerToken) });
      expect(deleted.statusCode).toBe(204);
      expect(await keysOf()).toHaveLength(1);
      expect(await c.store.pendingTrash()).toHaveLength(1);
      await expect(c.app.service.sweep()).rejects.toThrow('the bucket is away');
      failing = false;
      await c.app.service.sweep();
      expect(await keysOf()).toEqual([]);
      expect(await c.store.pendingTrash()).toEqual([]);
    });

    it('takes old objects no record names at start, and keeps the ones a live bridge owns', async () => {
      await prepare();
      const c = await start();
      await c.app.service.startup();
      const bridge = await createBridge(c);
      await sendFile(c, bridge.bridgeId, bridge.ownerToken, [Buffer.alloc(40, 1)]);
      await c.blobs.put('bridges/orphanbridge/files/abcdefghijklmnopqrstuv/0', Buffer.alloc(10));
      // a young orphan stays: a wrong database must not wipe a live volume
      await c.app.service.startup();
      expect((await keysOf()).some((key) => key.includes('orphanbridge'))).toBe(true);
      expect((await keysOf()).some((key) => key.includes(bridge.bridgeId))).toBe(true);
      // an orphan whose newest object is older than max TTL + 1h is removed; the live bridge's files stay
      const realNewest = c.blobs.newest.bind(c.blobs);
      c.blobs.newest = async (prefix: string): Promise<number | undefined> => {
        if (prefix.includes('orphanbridge')) return START.getTime() - (c.config.maxTtlSeconds + 3600 + 60) * 1000;
        return realNewest(prefix);
      };
      await c.app.service.sweep();
      expect((await keysOf()).some((key) => key.includes('orphanbridge'))).toBe(false);
      expect((await keysOf()).some((key) => key.includes(bridge.bridgeId))).toBe(true);
    });

    it('reports not ok when the store cannot be reached, and refuses to serve in its place', async () => {
      await prepare();
      const c = await start();
      expect((await c.app.inject({ method: 'GET', url: '/api/health' })).statusCode).toBe(200);
      c.store.ping = (): Promise<void> => Promise.reject(new Error('down'));
      const health = await c.app.inject({ method: 'GET', url: '/api/health' });
      expect(health.statusCode).toBe(503);
      expect(health.json<{ ok: boolean }>().ok).toBe(false);
    });

    if (!makeSetupIsDurable(name)) return;

    it('keeps a bridge, its text, its file, a connect session and a claim token across a restart', async () => {
      await prepare();
      const first = await start();
      const bridge = await createBridge(first, 86_400, 3);
      const textId = newMessageId();
      await first.app.inject({ method: 'POST', url: `/api/bridges/${bridge.bridgeId}/messages`, headers: auth(bridge.ownerToken), payload: { id: textId, kind: 'text', body: B64 } });
      const chunks = [Buffer.alloc(500, 7), Buffer.alloc(70, 8)];
      const file = await sendFile(first, bridge.bridgeId, bridge.ownerToken, chunks);
      const claim = await first.app.inject({ method: 'POST', url: `/api/bridges/${bridge.bridgeId}/claims` });
      const { claimToken } = claim.json<{ claimToken: string }>();
      const code = await first.app.inject({ method: 'POST', url: `/api/bridges/${bridge.bridgeId}/connect-codes`, headers: auth(bridge.ownerToken), payload: { ownerKeyHash: keyCommitment(CONNECT_COMMIT_LABEL, OWNER_KEY) } });
      const { code: typed } = code.json<{ code: string }>();
      // a half-finished upload
      const announce = await first.app.inject({ method: 'POST', url: `/api/bridges/${bridge.bridgeId}/uploads`, headers: auth(bridge.ownerToken), payload: { chunks: 2, size: 150 } });
      const { uploadId } = announce.json<{ uploadId: string }>();
      const put = (c: TestContext, index: number): Promise<LightMyRequestResponse> =>
        c.app.inject({ method: 'PUT', url: `/api/bridges/${bridge.bridgeId}/uploads/${uploadId}/chunks/${String(index)}`, headers: { ...auth(bridge.ownerToken), 'content-type': 'application/octet-stream' }, payload: Buffer.alloc(75, index + 1) });
      expect((await put(first, 0)).statusCode).toBe(204);
      const before = await first.store.bytesInUse();
      await first.app.close();

      const second = await start({}, new Date(START.getTime() + 20_000));
      expect(await second.store.bytesInUse()).toBe(before);
      const view = await second.app.inject({ method: 'GET', url: `/api/bridges/${bridge.bridgeId}`, headers: auth(claimToken) });
      expect(view.statusCode).toBe(200);
      expect(view.json<{ role: string; views: number; messages: { id: string }[] }>()).toMatchObject({ role: 'guest', views: 1 });
      expect(view.json<{ messages: { id: string }[] }>().messages.map((m) => m.id)).toEqual([textId, file.id]);
      for (const [index, chunk] of chunks.entries()) {
        const res = await second.app.inject({ method: 'GET', url: `/api/bridges/${bridge.bridgeId}/messages/${file.id}/chunks/${String(index)}`, headers: auth(claimToken) });
        expect(res.rawPayload.equals(chunk)).toBe(true);
      }
      // the code typed after the restart finds the session
      expect((await second.app.inject({ method: 'POST', url: '/api/connect', payload: { code: typed } })).statusCode).toBe(201);
      // the upload takes its missing chunk and becomes a file
      expect((await put(second, 1)).statusCode).toBe(204);
      const posted = await second.app.inject({ method: 'POST', url: `/api/bridges/${bridge.bridgeId}/messages`, headers: auth(bridge.ownerToken), payload: { id: newMessageId(), kind: 'file', header: B64, upload: uploadId } });
      expect(posted.statusCode).toBe(201);
    });

    it('removes what expired while the server was off, before it takes a request', async () => {
      await prepare();
      const first = await start();
      const bridge = await createBridge(first, 3600);
      await sendFile(first, bridge.bridgeId, bridge.ownerToken, [Buffer.alloc(30, 1)]);
      await first.app.close();
      const second = await start({}, new Date(START.getTime() + 2 * 3600 * 1000));
      await second.app.service.startup();
      expect(await second.store.getBridge(bridge.bridgeId)).toBeUndefined();
      expect(await keysOf()).toEqual([]);
      expect(await second.store.bytesInUse()).toBe(0);
    });
  });
}

/** A setup is durable when its name says so; the suite checks restarts only then. */
function makeSetupIsDurable(name: string): boolean {
  return !name.startsWith('Memory');
}
