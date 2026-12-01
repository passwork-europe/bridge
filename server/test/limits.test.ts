// SPDX-License-Identifier: AGPL-3.0-only
import type { LightMyRequestResponse } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';

import { CONNECT_COMMIT_LABEL, keyCommitment } from '../src/exchangeKeys.js';
import { MAX_MESSAGES_PER_BRIDGE } from '../src/service.js';
import { storedBytes } from '../src/store.js';
import { B64, createBridge, makeApp, OWNER_KEY, sendFile, type TestContext, newMessageId } from './helpers.js';

let started: TestContext | undefined;

async function start(overrides: Parameters<typeof makeApp>[0] = {}): Promise<TestContext> {
  started = await makeApp(overrides);
  return started;
}

afterEach(async () => {
  await started?.app.close();
  started = undefined;
});

const auth = (token: string): { authorization: string } => ({ authorization: `Bearer ${token}` });

/** What the server holds, counted the slow way: a walk over every bridge. */
async function walkedBytes(context: TestContext, ids: readonly string[]): Promise<number> {
  let sum = 0;
  for (const id of ids) {
    const bridge = await context.store.getBridge(id);
    sum += bridge ? storedBytes(bridge) : 0;
  }
  return sum;
}

describe('the byte budget is a running total', () => {
  it('always equals a walk over the store, through uploads, replaced chunks, deletions and expiry', async () => {
    const ctx = await start();
    const a = await createBridge(ctx, 3600);
    const b = await createBridge(ctx, 86_400);
    const ids = [a.bridgeId, b.bridgeId];
    const same = async (): Promise<void> => {
      expect(await ctx.store.bytesInUse()).toBe(await walkedBytes(ctx, ids));
    };
    await same();
    const post = (bridge: { bridgeId: string; ownerToken: string }): Promise<LightMyRequestResponse> =>
      ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridge.bridgeId}/messages`, headers: auth(bridge.ownerToken), payload: { id: newMessageId(), kind: 'text', body: B64 } });
    await post(a);
    await post(b);
    await same();
    const file = await sendFile(ctx, b.bridgeId, b.ownerToken, [Buffer.alloc(300, 1), Buffer.alloc(200, 2)]);
    await same();
    // a chunk sent again replaces the first, and the total follows
    const announce = await ctx.app.inject({ method: 'POST', url: `/api/bridges/${a.bridgeId}/uploads`, headers: auth(a.ownerToken), payload: { chunks: 1, size: 100 } });
    const { uploadId } = announce.json<{ uploadId: string }>();
    const put = (size: number): Promise<LightMyRequestResponse> =>
      ctx.app.inject({ method: 'PUT', url: `/api/bridges/${a.bridgeId}/uploads/${uploadId}/chunks/0`, headers: { ...auth(a.ownerToken), 'content-type': 'application/octet-stream' }, payload: Buffer.alloc(size, 7) });
    await put(40);
    await same();
    await put(100);
    await same();
    expect(await ctx.store.bytesInUse()).toBeGreaterThan(0);
    // an abandoned upload is swept with its bytes
    ctx.advance(61 * 60 * 1000);
    await ctx.app.service.sweep();
    await same();
    // deleting a message gives its bytes back
    await ctx.app.inject({ method: 'DELETE', url: `/api/bridges/${b.bridgeId}/messages/${file.id}`, headers: auth(b.ownerToken) });
    await same();
    // the bridge that expired takes its bytes with it; so does deleting one
    expect(await ctx.store.getBridge(a.bridgeId)).toBeUndefined();
    await ctx.app.inject({ method: 'DELETE', url: `/api/bridges/${b.bridgeId}`, headers: auth(b.ownerToken) });
    expect(await ctx.store.bytesInUse()).toBe(0);
  });
});

describe('counts are capped', () => {
  it('refuses new bridges past the limit and takes them again when some expire', async () => {
    const ctx = await start({ maxBridges: 3 });
    for (let i = 0; i < 3; i += 1) await createBridge(ctx, 60);
    const full = await ctx.app.inject({ method: 'POST', url: '/api/bridges', payload: { ttlSeconds: 60, maxViews: 1, mode: 'chat' } });
    expect(full.statusCode).toBe(507);
    expect(full.json<{ error: string }>().error).toBe('storage_full');
    ctx.advance(61_000);
    await ctx.app.service.sweep();
    expect((await ctx.app.inject({ method: 'POST', url: '/api/bridges', payload: { ttlSeconds: 60, maxViews: 1, mode: 'chat' } })).statusCode).toBe(201);
  });

  it('limits how fast one address creates bridges', async () => {
    const ctx = await start({ createRateLimitPerMinute: 3 });
    for (let i = 0; i < 3; i += 1) await createBridge(ctx, 60);
    const res = await ctx.app.inject({ method: 'POST', url: '/api/bridges', payload: { ttlSeconds: 60, maxViews: 1, mode: 'chat' } });
    expect(res.statusCode).toBe(429);
    expect(res.json<{ error: string }>().error).toBe('rate_limited');
  });

  it('refuses messages past the limit on one bridge, and frees room when one is deleted', async () => {
    const ctx = await start();
    const bridge = await createBridge(ctx);
    const post = (): Promise<LightMyRequestResponse> =>
      ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridge.bridgeId}/messages`, headers: auth(bridge.ownerToken), payload: { id: newMessageId(), kind: 'text', body: B64 } });
    let firstId = '';
    for (let i = 0; i < MAX_MESSAGES_PER_BRIDGE; i += 1) {
      const res = await post();
      expect(res.statusCode).toBe(201);
      if (i === 0) firstId = res.json<{ id: string }>().id;
    }
    const over = await post();
    expect(over.statusCode).toBe(507);
    expect(over.json<{ error: string }>().error).toBe('storage_full');
    await ctx.app.inject({ method: 'DELETE', url: `/api/bridges/${bridge.bridgeId}/messages/${firstId}`, headers: auth(bridge.ownerToken) });
    expect((await post()).statusCode).toBe(201);
  });

  it('limits connect codes on one bridge', async () => {
    const ctx = await start();
    const bridge = await createBridge(ctx, 86_400, 5);
    const code = (): Promise<LightMyRequestResponse> =>
      ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridge.bridgeId}/connect-codes`, headers: auth(bridge.ownerToken), payload: { ownerKeyHash: keyCommitment(CONNECT_COMMIT_LABEL, OWNER_KEY) } });
    let made = 0;
    for (; made < 100; made += 1) if ((await code()).statusCode !== 201) break;
    expect(made).toBe(30);
    expect((await code()).statusCode).toBe(429);
  });
});
