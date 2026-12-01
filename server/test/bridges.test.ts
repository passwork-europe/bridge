// SPDX-License-Identifier: AGPL-3.0-only
import type { LightMyRequestResponse } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { FILE_HEADER_MAX_CHARS } from '../src/config.js';
import { B64, createBridge, makeApp, sendFile, type TestContext, newMessageId } from './helpers.js';

let ctx: TestContext;

beforeEach(async () => {
  ctx = await makeApp();
});

afterEach(async () => {
  await ctx.app.close();
});

describe('POST /api/bridges', () => {
  it('creates a bridge with an owner token and expiry', async () => {
    const res = await ctx.app.inject({ method: 'POST', url: '/api/bridges', payload: { ttlSeconds: 3600, maxViews: 5 } });
    expect(res.statusCode).toBe(201);
    const body = res.json<{ bridgeId: string; ownerToken: string; expiresAt: string; maxViews: number }>();
    expect(body.bridgeId).toMatch(/^[A-Za-z0-9_-]{27}$/);
    expect(body.ownerToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(body.maxViews).toBe(5);
    expect(body.expiresAt).toBe('2026-10-19T21:00:00.000Z');
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
  });

  it.each([
    [{ ttlSeconds: 1, maxViews: 1 }],
    [{ ttlSeconds: 10_000_000, maxViews: 1 }],
    [{ ttlSeconds: 3600, maxViews: 0 }],
    [{ ttlSeconds: 3600, maxViews: 11 }],
    [{ ttlSeconds: 4 * 24 * 3600, maxViews: 1 }],
    [{ ttlSeconds: 3600 }],
    [{ ttlSeconds: '3600', maxViews: 1 }],
    [{ ttlSeconds: 3600, maxViews: 1, extra: true }],
  ])('rejects invalid input %j', async (payload) => {
    const res = await ctx.app.inject({ method: 'POST', url: '/api/bridges', payload });
    expect(res.statusCode).toBe(400);
    expect(res.json<{ error: string }>().error).toBe('bad_request');
  });
});

describe('GET /api/bridges/:id', () => {
  it('returns the owner view with the owner token', async () => {
    const { bridgeId, ownerToken } = await createBridge(ctx);
    const res = await ctx.app.inject({ method: 'GET', url: `/api/bridges/${bridgeId}`, headers: { authorization: `Bearer ${ownerToken}` } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ id: bridgeId, role: 'owner', views: 0, maxViews: 1, messages: [] });
  });

  it('requires a token', async () => {
    const { bridgeId } = await createBridge(ctx);
    const res = await ctx.app.inject({ method: 'GET', url: `/api/bridges/${bridgeId}` });
    expect(res.statusCode).toBe(401);
  });

  it('rejects a wrong token', async () => {
    const { bridgeId } = await createBridge(ctx);
    const res = await ctx.app.inject({ method: 'GET', url: `/api/bridges/${bridgeId}`, headers: { authorization: 'Bearer nope' } });
    expect(res.statusCode).toBe(403);
  });

  it('returns 404 for an unknown bridge', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/api/bridges/missing', headers: { authorization: 'Bearer x' } });
    expect(res.statusCode).toBe(404);
    expect(res.json<{ error: string }>().error).toBe('not_found');
  });

  it('expires a bridge after its time-to-live', async () => {
    const { bridgeId, ownerToken } = await createBridge(ctx, 3600);
    ctx.advance(3600 * 1000);
    const res = await ctx.app.inject({ method: 'GET', url: `/api/bridges/${bridgeId}`, headers: { authorization: `Bearer ${ownerToken}` } });
    expect(res.statusCode).toBe(410);
    expect(res.json<{ error: string }>().error).toBe('expired');
    // looking a bridge up changes nothing; the sweep takes it down and pages hear of it
    expect(await ctx.store.getBridge(bridgeId)).toBeDefined();
    const heard: string[] = [];
    ctx.app.service.events.subscribe(bridgeId, (event) => heard.push(event.type));
    await ctx.app.service.sweep();
    expect(await ctx.store.getBridge(bridgeId)).toBeUndefined();
    expect(heard).toEqual(['deleted']);
    expect((await ctx.app.inject({ method: 'GET', url: `/api/bridges/${bridgeId}`, headers: { authorization: `Bearer ${ownerToken}` } })).statusCode).toBe(404);
  });
});

describe('claims (views)', () => {
  it('gives a guest a claim token and counts the view', async () => {
    const { bridgeId, ownerToken } = await createBridge(ctx, 86_400, 2);
    const claim = await ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/claims` });
    expect(claim.statusCode).toBe(201);
    const { claimToken, view } = claim.json<{ claimToken: string; view: { role: string; views: number } }>();
    expect(view.role).toBe('guest');
    expect(view.views).toBe(1);

    const asGuest = await ctx.app.inject({ method: 'GET', url: `/api/bridges/${bridgeId}`, headers: { authorization: `Bearer ${claimToken}` } });
    expect(asGuest.json()).toMatchObject({ role: 'guest', views: 1 });
    const asOwner = await ctx.app.inject({ method: 'GET', url: `/api/bridges/${bridgeId}`, headers: { authorization: `Bearer ${ownerToken}` } });
    expect(asOwner.json()).toMatchObject({ role: 'owner', views: 1 });
  });

  it('refuses claims past the view limit but keeps the owner in', async () => {
    const { bridgeId, ownerToken } = await createBridge(ctx, 86_400, 1);
    await ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/claims` });
    const second = await ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/claims` });
    expect(second.statusCode).toBe(410);
    expect(second.json<{ error: string }>().error).toBe('view_limit');
    const owner = await ctx.app.inject({ method: 'GET', url: `/api/bridges/${bridgeId}`, headers: { authorization: `Bearer ${ownerToken}` } });
    expect(owner.statusCode).toBe(200);
  });
});

describe('messages', () => {
  it('lets owner and guest exchange encrypted messages', async () => {
    const { bridgeId, ownerToken } = await createBridge(ctx);
    const post = await ctx.app.inject({
      method: 'POST',
      url: `/api/bridges/${bridgeId}/messages`,
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { id: newMessageId(), kind: 'text', body: B64 },
    });
    expect(post.statusCode).toBe(201);
    expect(post.json()).toMatchObject({ from: 'owner', kind: 'text', body: B64 });

    const { claimToken } = (await ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/claims` })).json<{ claimToken: string }>();
    const reply = await sendFile(ctx, bridgeId, claimToken, [Buffer.alloc(40, 1)]);
    expect(reply).toMatchObject({ from: 'guest', kind: 'file', header: B64, chunks: 1, size: 40 });

    const view = await ctx.app.inject({ method: 'GET', url: `/api/bridges/${bridgeId}`, headers: { authorization: `Bearer ${ownerToken}` } });
    expect(view.json<{ messages: unknown[] }>().messages).toHaveLength(2);
  });

  it('keeps a secret bridge read-only for recipients', async () => {
    const created = await ctx.app.inject({ method: 'POST', url: '/api/bridges', payload: { ttlSeconds: 3600, maxViews: 2 } });
    expect(created.json()).toMatchObject({ mode: 'secret' });
    const { bridgeId, ownerToken } = created.json<{ bridgeId: string; ownerToken: string }>();
    const own = await ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/messages`, headers: { authorization: `Bearer ${ownerToken}` }, payload: { id: newMessageId(), kind: 'text', body: B64 } });
    expect(own.statusCode).toBe(201);
    const { claimToken, view } = (await ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/claims` })).json<{ claimToken: string; view: { mode: string } }>();
    expect(view.mode).toBe('secret');
    const reply = await ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/messages`, headers: { authorization: `Bearer ${claimToken}` }, payload: { id: newMessageId(), kind: 'text', body: B64 } });
    expect(reply.statusCode).toBe(403);
    expect(reply.json()).toMatchObject({ error: 'forbidden' });
    const bad = await ctx.app.inject({ method: 'POST', url: '/api/bridges', payload: { ttlSeconds: 3600, maxViews: 2, mode: 'group' } });
    expect(bad.statusCode).toBe(400);
  });

  it.each([
    [{ id: newMessageId(), kind: 'text', body: '' }],
    [{ id: newMessageId(), kind: 'text', body: 'not base64url!!' }],
    [{ id: newMessageId(), kind: 'file', body: B64 }],
    [{ id: newMessageId(), kind: 'file', header: B64, body: B64 }],
    [{ id: newMessageId(), kind: 'file', header: B64, upload: 'nope' }],
    [{ id: newMessageId(), kind: 'text', body: B64, header: B64 }],
    [{ id: newMessageId(), kind: 'text' }],
    [{ id: newMessageId(), kind: 'image', body: B64 }],
  ])('rejects malformed message %j', async (payload) => {
    const { bridgeId, ownerToken } = await createBridge(ctx);
    const res = await ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/messages`, headers: { authorization: `Bearer ${ownerToken}` }, payload });
    expect(res.statusCode).toBe(400);
  });

  it('rejects payloads above the configured size', async () => {
    await ctx.app.close();
    ctx = await makeApp({ maxBodyBytes: 100 });
    const { bridgeId, ownerToken } = await createBridge(ctx);
    const res = await ctx.app.inject({
      method: 'POST',
      url: `/api/bridges/${bridgeId}/messages`,
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { id: newMessageId(), kind: 'text', body: 'A'.repeat(101) },
    });
    expect(res.statusCode).toBe(413);
    expect(res.json<{ error: string }>().error).toBe('payload_too_large');
  });

  it('rejects a body beyond the HTTP limit', async () => {
    await ctx.app.close();
    ctx = await makeApp({ maxBodyBytes: 100 });
    const { bridgeId, ownerToken } = await createBridge(ctx);
    const res = await ctx.app.inject({
      method: 'POST',
      url: `/api/bridges/${bridgeId}/messages`,
      headers: { authorization: `Bearer ${ownerToken}`, 'content-type': 'application/json' },
      payload: JSON.stringify({ id: newMessageId(), kind: 'text', body: 'A'.repeat(70_000) }),
    });
    expect(res.statusCode).toBe(413);
  });

  it('lets only the owner delete a message', async () => {
    const { bridgeId, ownerToken } = await createBridge(ctx);
    const { id } = (
      await ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/messages`, headers: { authorization: `Bearer ${ownerToken}` }, payload: { id: newMessageId(), kind: 'text', body: B64 } })
    ).json<{ id: string }>();
    const { claimToken } = (await ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/claims` })).json<{ claimToken: string }>();

    const asGuest = await ctx.app.inject({ method: 'DELETE', url: `/api/bridges/${bridgeId}/messages/${id}`, headers: { authorization: `Bearer ${claimToken}` } });
    expect(asGuest.statusCode).toBe(403);
    const asOwner = await ctx.app.inject({ method: 'DELETE', url: `/api/bridges/${bridgeId}/messages/${id}`, headers: { authorization: `Bearer ${ownerToken}` } });
    expect(asOwner.statusCode).toBe(204);
    const again = await ctx.app.inject({ method: 'DELETE', url: `/api/bridges/${bridgeId}/messages/${id}`, headers: { authorization: `Bearer ${ownerToken}` } });
    expect(again.statusCode).toBe(404);
  });
});

describe('files', () => {
  type Reply = Promise<LightMyRequestResponse>;
  const auth = (token: string): Record<string, string> => ({ authorization: `Bearer ${token}` });
  const octet = (token: string): Record<string, string> => ({ ...auth(token), 'content-type': 'application/octet-stream' });

  it('takes a sealed header up to the 4096 size class, and no longer one', async () => {
    const { bridgeId, ownerToken } = await createBridge(ctx);
    await sendFile(ctx, bridgeId, ownerToken, [Buffer.alloc(30, 1)], 'A'.repeat(FILE_HEADER_MAX_CHARS));
    await expect(sendFile(ctx, bridgeId, ownerToken, [Buffer.alloc(30, 1)], 'A'.repeat(FILE_HEADER_MAX_CHARS + 1))).rejects.toThrow(/message failed/);
  });

  it('stores a file in chunks and serves them back byte for byte', async () => {
    const { bridgeId, ownerToken } = await createBridge(ctx, 86_400, 2);
    const chunks = [Buffer.alloc(4 * 1024 * 1024 + 19, 7), Buffer.alloc(1000, 9)];
    const message = await sendFile(ctx, bridgeId, ownerToken, chunks);
    expect(message).toMatchObject({ kind: 'file', chunks: 2, size: 4 * 1024 * 1024 + 19 + 1000 });
    expect(message).not.toHaveProperty('body');

    const { claimToken } = (await ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/claims` })).json<{ claimToken: string }>();
    for (const [index, chunk] of chunks.entries()) {
      const res = await ctx.app.inject({ method: 'GET', url: `/api/bridges/${bridgeId}/messages/${message.id}/chunks/${String(index)}`, headers: auth(claimToken) });
      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toBe('application/octet-stream');
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.rawPayload.equals(chunk)).toBe(true);
    }
    const missing = await ctx.app.inject({ method: 'GET', url: `/api/bridges/${bridgeId}/messages/${message.id}/chunks/2`, headers: auth(claimToken) });
    expect(missing.statusCode).toBe(404);
    const stranger = await ctx.app.inject({ method: 'GET', url: `/api/bridges/${bridgeId}/messages/${message.id}/chunks/0`, headers: auth('nope') });
    expect(stranger.statusCode).toBe(403);
  });

  it('accepts chunks in any order and lets a chunk be sent again', async () => {
    const { bridgeId, ownerToken } = await createBridge(ctx);
    const { uploadId } = (await ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/uploads`, headers: auth(ownerToken), payload: { chunks: 2, size: 100 } })).json<{ uploadId: string }>();
    const put = (index: number, bytes: Buffer): Reply => ctx.app.inject({ method: 'PUT', url: `/api/bridges/${bridgeId}/uploads/${uploadId}/chunks/${String(index)}`, headers: octet(ownerToken), payload: bytes });
    expect((await put(1, Buffer.alloc(50, 2))).statusCode).toBe(204);
    const early = await ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/messages`, headers: auth(ownerToken), payload: { id: newMessageId(), kind: 'file', header: B64, upload: uploadId } });
    expect(early.statusCode).toBe(400);
    expect((await put(0, Buffer.alloc(30, 1))).statusCode).toBe(204);
    expect((await put(0, Buffer.alloc(50, 1))).statusCode).toBe(204);
    const done = await ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/messages`, headers: auth(ownerToken), payload: { id: newMessageId(), kind: 'file', header: B64, upload: uploadId } });
    expect(done.statusCode).toBe(201);
    const twice = await ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/messages`, headers: auth(ownerToken), payload: { id: newMessageId(), kind: 'file', header: B64, upload: uploadId } });
    expect(twice.statusCode).toBe(400);
  });

  it('validates announced uploads and chunks', async () => {
    const { bridgeId, ownerToken } = await createBridge(ctx);
    const announce = (payload: unknown): Reply => ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/uploads`, headers: auth(ownerToken), payload: payload as Record<string, unknown> });
    expect((await announce({ chunks: 0, size: 10 })).statusCode).toBe(400);
    expect((await announce({ chunks: 26, size: 26 * 100 })).statusCode).toBe(400);
    expect((await announce({ chunks: 1, size: 10 })).statusCode).toBe(400);
    expect((await announce({ chunks: 1, size: 5 * 1024 * 1024 })).statusCode).toBe(400);
    expect((await announce({ chunks: '1', size: 100 })).statusCode).toBe(400);
    const { uploadId } = (await announce({ chunks: 1, size: 100 })).json<{ uploadId: string; chunkBytes: number }>();
    const put = (index: string, payload: Buffer | string, headers = octet(ownerToken)): Reply => ctx.app.inject({ method: 'PUT', url: `/api/bridges/${bridgeId}/uploads/${uploadId}/chunks/${index}`, headers, payload });
    expect((await put('1', Buffer.alloc(50))).statusCode).toBe(404);
    expect((await put('x', Buffer.alloc(50))).statusCode).toBe(404);
    expect((await put('0', Buffer.alloc(10))).statusCode).toBe(400);
    expect((await put('0', Buffer.alloc(101))).statusCode).toBe(413);
    expect((await put('0', JSON.stringify({ a: 1 }), { ...auth(ownerToken), 'content-type': 'application/json' })).statusCode).toBe(400);
    const elsewhere = await ctx.app.inject({ method: 'PUT', url: `/api/bridges/${bridgeId}/uploads/missing/chunks/0`, headers: octet(ownerToken), payload: Buffer.alloc(50) });
    expect(elsewhere.statusCode).toBe(404);
  });

  it('caps files at the configured size and the storage at its budget', async () => {
    await ctx.app.close();
    ctx = await makeApp({ maxFileBytes: 1000, maxStorageBytes: 1500 });
    const { bridgeId, ownerToken } = await createBridge(ctx);
    const announce = (size: number): Reply => ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/uploads`, headers: auth(ownerToken), payload: { chunks: 1, size } });
    const tooBig = await announce(1000 + 19 + 1);
    expect(tooBig.statusCode).toBe(413);
    expect(tooBig.json<{ error: string }>().error).toBe('payload_too_large');
    // announcing reserves nothing: two files that would not fit together may both be announced…
    const first = await sendFile(ctx, bridgeId, ownerToken, [Buffer.alloc(1000, 1)]);
    expect(first.size).toBe(1000);
    expect((await announce(600)).statusCode).toBe(507);
    const a = (await announce(400)).json<{ uploadId: string }>().uploadId;
    const b = (await announce(400)).json<{ uploadId: string }>().uploadId;
    const put = (uploadId: string): Reply =>
      ctx.app.inject({ method: 'PUT', url: `/api/bridges/${bridgeId}/uploads/${uploadId}/chunks/0`, headers: { ...auth(ownerToken), 'content-type': 'application/octet-stream' }, payload: Buffer.alloc(400, 2) });
    // …and the budget is charged by the bytes that arrive
    expect((await put(a)).statusCode).toBe(204);
    const full = await put(b);
    expect(full.statusCode).toBe(507);
    expect(full.json<{ error: string }>().error).toBe('storage_full');
  });

  it('counts open uploads per side, so a guest cannot block the owner', async () => {
    const { bridgeId, ownerToken } = await createBridge(ctx, 86_400, 5, 'chat');
    const { claimToken } = (await ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/claims` })).json<{ claimToken: string }>();
    const announce = (token: string): Reply => ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/uploads`, headers: auth(token), payload: { chunks: 1, size: 100 } });
    for (let i = 0; i < 4; i += 1) expect((await announce(claimToken)).statusCode).toBe(201);
    expect((await announce(claimToken)).statusCode).toBe(429);
    expect((await announce(ownerToken)).statusCode).toBe(201);
  });

  it('keeps recipients of a secret bridge from uploading', async () => {
    const { bridgeId } = await createBridge(ctx, 86_400, 2, 'secret');
    const { claimToken } = (await ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/claims` })).json<{ claimToken: string }>();
    const res = await ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/uploads`, headers: auth(claimToken), payload: { chunks: 1, size: 100 } });
    expect(res.statusCode).toBe(403);
  });

  it('limits unfinished uploads per bridge and sweeps abandoned ones', async () => {
    const { bridgeId, ownerToken } = await createBridge(ctx);
    const announce = (): Reply => ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/uploads`, headers: auth(ownerToken), payload: { chunks: 1, size: 100 } });
    for (let i = 0; i < 4; i += 1) expect((await announce()).statusCode).toBe(201);
    expect((await announce()).statusCode).toBe(429);
    // an announcement holds no bytes until chunks arrive
    expect(await ctx.store.bytesInUse()).toBe(0);
    ctx.advance(61 * 60 * 1000);
    await ctx.app.service.sweep();
    expect((await announce()).statusCode).toBe(201);
  });

  it('frees a file when its message is deleted', async () => {
    const { bridgeId, ownerToken } = await createBridge(ctx);
    const message = await sendFile(ctx, bridgeId, ownerToken, [Buffer.alloc(64, 3)]);
    expect(await ctx.store.bytesInUse()).toBe(64);
    await ctx.app.inject({ method: 'DELETE', url: `/api/bridges/${bridgeId}/messages/${message.id}`, headers: auth(ownerToken) });
    expect(await ctx.store.bytesInUse()).toBe(0);
    const res = await ctx.app.inject({ method: 'GET', url: `/api/bridges/${bridgeId}/messages/${message.id}/chunks/0`, headers: auth(ownerToken) });
    expect(res.statusCode).toBe(404);
  });
});

describe('DELETE /api/bridges/:id', () => {
  it('removes the bridge for everyone', async () => {
    const { bridgeId, ownerToken } = await createBridge(ctx);
    const res = await ctx.app.inject({ method: 'DELETE', url: `/api/bridges/${bridgeId}`, headers: { authorization: `Bearer ${ownerToken}` } });
    expect(res.statusCode).toBe(204);
    const after = await ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/claims` });
    expect(after.statusCode).toBe(404);
  });

  it('is refused for guests', async () => {
    const { bridgeId } = await createBridge(ctx);
    const { claimToken } = (await ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/claims` })).json<{ claimToken: string }>();
    const res = await ctx.app.inject({ method: 'DELETE', url: `/api/bridges/${bridgeId}`, headers: { authorization: `Bearer ${claimToken}` } });
    expect(res.statusCode).toBe(403);
  });
});

describe('misc', () => {
  it('answers the health check', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/api/health' });
    expect(res.json()).toEqual({ ok: true });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('returns JSON 404 for unknown API routes and plain 404 elsewhere', async () => {
    expect((await ctx.app.inject({ method: 'GET', url: '/api/nothing' })).statusCode).toBe(404);
    expect((await ctx.app.inject({ method: 'GET', url: '/nothing' })).statusCode).toBe(404);
  });

  it('sweeps expired bridges', async () => {
    const { bridgeId } = await createBridge(ctx, 60);
    ctx.advance(61_000);
    await ctx.app.service.sweep();
    expect(await ctx.store.getBridge(bridgeId)).toBeUndefined();
  });
});
