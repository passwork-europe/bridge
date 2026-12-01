// SPDX-License-Identifier: AGPL-3.0-only
import { randomBytes } from 'node:crypto';

import type { FastifyInstance } from 'fastify';

import { buildApp } from '../src/app.js';
import { loadConfig, type Config } from '../src/config.js';
import { MemoryBlobs, type BlobStore } from '../src/storage/blobs.js';
import { MemoryStore, type BridgeStore } from '../src/store.js';

export interface TestContext {
  app: FastifyInstance;
  store: BridgeStore;
  blobs: BlobStore;
  now: Date;
  advance(ms: number): void;
  config: Config;
}

export function testConfig(overrides: Partial<Config> = {}): Config {
  return { ...loadConfig({}), publicDir: null, rateLimitPerMinute: 10_000, createRateLimitPerMinute: 10_000, ...overrides };
}

/** Another store, blobs or start time for the app a test builds; by default the memory of the process. */
export interface AppParts {
  readonly store?: BridgeStore;
  readonly blobs?: BlobStore;
  readonly now?: Date;
}

export async function makeApp(overrides: Partial<Config> = {}, parts: AppParts = {}): Promise<TestContext> {
  const store = parts.store ?? new MemoryStore();
  const blobs = parts.blobs ?? new MemoryBlobs();
  const config = testConfig(overrides);
  const ctx: TestContext = {
    store,
    blobs,
    config,
    now: parts.now ?? new Date('2026-10-19T20:00:00.000Z'),
    advance(ms: number) {
      ctx.now = new Date(ctx.now.getTime() + ms);
    },
    app: undefined as unknown as FastifyInstance,
  };
  ctx.app = buildApp({ config, store, blobs, clock: () => ctx.now.getTime() });
  await ctx.app.ready();
  return ctx;
}

/** A message id as a client makes it: 128 random bits. */
export const newMessageId = (): string => randomBytes(16).toString('base64url');

export const B64 = 'QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVo'; // base64url sample

/** A value of the right shape for a hybrid exchange field: the server checks lengths and tags, not cryptography. */
export function exchangeValue(bytes: number, head: readonly number[] = []): string {
  const raw = Buffer.alloc(bytes, 0x5a);
  head.forEach((byte, index) => {
    raw[index] = byte;
  });
  return raw.toString('base64url');
}

export const OWNER_KEY = exchangeValue(67, [3, 1, 4]);
export const GUEST_KEY = exchangeValue(1251, [3, 1, 4]);
export const WRAPPED_KEY = exchangeValue(1150, [3, 1]);

export async function createBridge(
  ctx: TestContext,
  ttlSeconds = 86_400,
  maxViews = 1,
  mode: 'secret' | 'chat' = 'chat',
): Promise<{ bridgeId: string; ownerToken: string; expiresAt: string; mode: string }> {
  const res = await ctx.app.inject({ method: 'POST', url: '/api/bridges', payload: { ttlSeconds, maxViews, mode } });
  if (res.statusCode !== 201) throw new Error(`createBridge failed: ${res.body}`);
  return res.json<{ bridgeId: string; ownerToken: string; expiresAt: string; mode: string }>();
}

/** Uploads `chunks` as one file message the way the web app does: announce, PUT each chunk, attach. */
export async function sendFile(ctx: TestContext, bridgeId: string, token: string, chunks: readonly Buffer[], header: string = B64): Promise<{ id: string; kind: string; chunks: number; size: number }> {
  const authorization = `Bearer ${token}`;
  const size = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const created = await ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/uploads`, headers: { authorization }, payload: { chunks: chunks.length, size } });
  if (created.statusCode !== 201) throw new Error(`upload failed: ${created.body}`);
  const { uploadId } = created.json<{ uploadId: string }>();
  for (const [index, chunk] of chunks.entries()) {
    const put = await ctx.app.inject({
      method: 'PUT',
      url: `/api/bridges/${bridgeId}/uploads/${uploadId}/chunks/${String(index)}`,
      headers: { authorization, 'content-type': 'application/octet-stream' },
      payload: chunk,
    });
    if (put.statusCode !== 204) throw new Error(`chunk failed: ${put.body}`);
  }
  const posted = await ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/messages`, headers: { authorization }, payload: { id: newMessageId(), kind: 'file', header, upload: uploadId } });
  if (posted.statusCode !== 201) throw new Error(`message failed: ${posted.body}`);
  return posted.json<{ id: string; kind: string; chunks: number; size: number }>();
}
