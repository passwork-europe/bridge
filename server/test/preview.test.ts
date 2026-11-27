// SPDX-License-Identifier: AGPL-3.0-only
import type { LightMyRequestResponse } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { B64, createBridge, makeApp, newMessageId, sendFile, type TestContext } from './helpers.js';

let ctx: TestContext;

beforeEach(async () => {
  ctx = await makeApp();
});

afterEach(async () => {
  await ctx.app.close();
});

const preview = (bridgeId: string): Promise<LightMyRequestResponse> => ctx.app.inject({ method: 'GET', url: `/api/bridges/${bridgeId}/preview` });
const claim = (bridgeId: string): Promise<LightMyRequestResponse> => ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/claims` });
const owner = async (bridgeId: string, ownerToken: string): Promise<{ views: number }> =>
  (await ctx.app.inject({ method: 'GET', url: `/api/bridges/${bridgeId}`, headers: { authorization: `Bearer ${ownerToken}` } })).json<{ views: number }>();

describe('GET /api/bridges/:id/preview', () => {
  it('shows the kind of bridge and of its items, and spends no view however often it is asked', async () => {
    const { bridgeId, ownerToken } = await createBridge(ctx, 86_400, 1, 'secret');
    await ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/messages`, headers: { authorization: `Bearer ${ownerToken}` }, payload: { id: newMessageId(), kind: 'text', body: B64 } });
    await sendFile(ctx, bridgeId, ownerToken, [Buffer.alloc(40, 1)]);
    for (let asked = 0; asked < 5; asked += 1) {
      const res = await preview(bridgeId);
      expect(res.statusCode).toBe(200);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.json()).toEqual({ mode: 'secret', expiresAt: '2026-10-20T20:00:00.000Z', maxViews: 1, views: 0, hasText: true, hasFile: true });
    }
    expect((await owner(bridgeId, ownerToken)).views).toBe(0);
    expect((await claim(bridgeId)).statusCode).toBe(201);
  });

  it('returns no ciphertext, header, name, size or token', async () => {
    const { bridgeId, ownerToken } = await createBridge(ctx, 86_400, 3, 'secret');
    await ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/messages`, headers: { authorization: `Bearer ${ownerToken}` }, payload: { id: newMessageId(), kind: 'text', body: B64 } });
    const sent = await sendFile(ctx, bridgeId, ownerToken, [Buffer.alloc(40, 2)]);
    const res = await preview(bridgeId);
    expect(Object.keys(res.json<object>()).sort()).toEqual(['expiresAt', 'hasFile', 'hasText', 'maxViews', 'mode', 'views']);
    expect(res.body).not.toContain(B64);
    expect(res.body).not.toContain(sent.id);
    expect(res.body).not.toContain(ownerToken);
  });

  it('says what a claim would say: gone, expired, used up', async () => {
    expect((await preview('A'.repeat(27))).json<{ error: string }>().error).toBe('not_found');
    const used = await createBridge(ctx, 86_400, 1, 'secret');
    await claim(used.bridgeId);
    const spent = await preview(used.bridgeId);
    expect(spent.statusCode).toBe(410);
    expect(spent.json<{ error: string }>().error).toBe('view_limit');
    const short = await createBridge(ctx, 3600, 1, 'secret');
    ctx.advance(3601 * 1000);
    expect((await preview(short.bridgeId)).json<{ error: string }>().error).toBe('expired');
  });

  it('shows an empty bridge as having neither text nor file, and a chat as a chat', async () => {
    const { bridgeId } = await createBridge(ctx, 86_400, 1, 'chat');
    expect((await preview(bridgeId)).json()).toMatchObject({ mode: 'chat', hasText: false, hasFile: false });
  });
});

describe('what can be read without a view', () => {
  it('opens no message, file chunk or bridge for a request with no claim token, and the counter stays', async () => {
    const { bridgeId, ownerToken } = await createBridge(ctx, 86_400, 1, 'secret');
    const sent = await ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/messages`, headers: { authorization: `Bearer ${ownerToken}` }, payload: { id: newMessageId(), kind: 'text', body: B64 } });
    expect(sent.statusCode).toBe(201);
    const file = await sendFile(ctx, bridgeId, ownerToken, [Buffer.alloc(40, 1)]);
    const attempts = [
      ctx.app.inject({ method: 'GET', url: `/api/bridges/${bridgeId}` }),
      ctx.app.inject({ method: 'GET', url: `/api/bridges/${bridgeId}`, headers: { authorization: 'Bearer nonsense' } }),
      ctx.app.inject({ method: 'GET', url: `/api/bridges/${bridgeId}/messages/${file.id}/chunks/0` }),
      ctx.app.inject({ method: 'GET', url: `/api/bridges/${bridgeId}/events` }),
    ];
    for (const res of await Promise.all(attempts)) {
      expect(res.statusCode).toBeGreaterThanOrEqual(400);
      expect(res.body).not.toContain(B64);
    }
    // the page itself (the HTML a link opens) is not an API call that could spend anything
    expect((await owner(bridgeId, ownerToken)).views).toBe(0);
  });

  it('spends one view per claim', async () => {
    const { bridgeId, ownerToken } = await createBridge(ctx, 86_400, 3, 'secret');
    expect((await claim(bridgeId)).statusCode).toBe(201);
    expect((await owner(bridgeId, ownerToken)).views).toBe(1);
  });
});
