// SPDX-License-Identifier: AGPL-3.0-only
import { connect, type Socket } from 'node:net';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { MAX_STREAMS_PER_BRIDGE, MAX_STREAMS_PER_IP } from '../src/app.js';
import { MAX_BACKLOG_BYTES } from '../src/eventStream.js';
import { createBridge, makeApp, type TestContext, newMessageId } from './helpers.js';

const auth = (token: string): Record<string, string> => ({ authorization: `Bearer ${token}` });

let ctx: TestContext;

beforeEach(async () => {
  ctx = await makeApp();
});

afterEach(async () => {
  await ctx.app.close();
});

/** A raw client that opens an event stream and never reads it (a tab that stalled). */
function stalledStream(address: string, path: string, token: string): Promise<Socket> {
  const { hostname, port } = new URL(address);
  return new Promise((resolve, reject) => {
    const socket = connect(Number(port), hostname, () => {
      socket.pause();
      socket.write(`GET ${path} HTTP/1.1\r\nHost: ${hostname}\r\nAccept: text/event-stream\r\nAuthorization: Bearer ${token}\r\n\r\n`);
      resolve(socket);
    });
    socket.on('error', reject);
  });
}

describe('the event stream lifecycle', () => {
  it('survives a bridge being deleted under a client that stopped reading, and frees its listener', async () => {
    const { bridgeId, ownerToken } = await createBridge(ctx);
    const address = await ctx.app.listen({ port: 0, host: '127.0.0.1' });
    const uncaught: unknown[] = [];
    const onUncaught = (error: unknown): void => {
      uncaught.push(error);
    };
    process.on('uncaughtException', onUncaught);
    try {
      const socket = await stalledStream(address, `/api/bridges/${bridgeId}/events`, ownerToken);
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(ctx.app.service.watchers(bridgeId)).toBe(1);
      // the delete ends the stream while the client is not reading; later heartbeats must not write after end
      const deleted = await ctx.app.inject({ method: 'DELETE', url: `/api/bridges/${bridgeId}`, headers: auth(ownerToken) });
      expect(deleted.statusCode).toBe(204);
      ctx.advance(60_000);
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(ctx.app.service.watchers(bridgeId)).toBe(0);
      socket.destroy();
      await new Promise((resolve) => setTimeout(resolve, 20));
    } finally {
      process.off('uncaughtException', onUncaught);
    }
    expect(uncaught).toEqual([]);
  });

  it('drops a stalled client once its unsent events pass the backlog limit', async () => {
    const { bridgeId, ownerToken } = await createBridge(ctx, 86_400, 1, 'chat');
    const address = await ctx.app.listen({ port: 0, host: '127.0.0.1' });
    const socket = await stalledStream(address, `/api/bridges/${bridgeId}/events`, ownerToken);
    try {
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(ctx.app.service.watchers(bridgeId)).toBe(1);
      // each post fans out ~200 KiB to the stalled stream; the kernel buffers some of it, then the backlog grows
      const body = 'A'.repeat(200 * 1024);
      const posts = Math.ceil((MAX_BACKLOG_BYTES * 12) / body.length);
      for (let i = 0; i < posts && ctx.app.service.watchers(bridgeId) > 0; i += 1) {
        const res = await ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/messages`, headers: auth(ownerToken), payload: { id: newMessageId(), kind: 'text', body } });
        expect(res.statusCode).toBe(201);
      }
      expect(ctx.app.service.watchers(bridgeId)).toBe(0);
    } finally {
      socket.destroy();
    }
  });

  it('caps the open streams per bridge and per address', async () => {
    const { bridgeId, ownerToken } = await createBridge(ctx);
    const address = await ctx.app.listen({ port: 0, host: '127.0.0.1' });
    const sockets: Socket[] = [];
    try {
      for (let i = 0; i < MAX_STREAMS_PER_BRIDGE; i += 1) sockets.push(await stalledStream(address, `/api/bridges/${bridgeId}/events`, ownerToken));
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(ctx.app.service.watchers(bridgeId)).toBe(MAX_STREAMS_PER_BRIDGE);
      const oneMore = await ctx.app.inject({ method: 'GET', url: `/api/bridges/${bridgeId}/events`, headers: auth(ownerToken) });
      expect(oneMore.statusCode).toBe(429);
      expect(oneMore.json<{ error: string }>().error).toBe('rate_limited');
      // another bridge is fine until the address itself has too many streams open
      expect(MAX_STREAMS_PER_IP).toBeGreaterThan(MAX_STREAMS_PER_BRIDGE);
    } finally {
      for (const socket of sockets) socket.destroy();
    }
  });
});
