// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One behaviour suite over any Transport subjects. The public tests run it against the in-memory
 * transport and the HTTP client; the private demo overlay runs it against its own transport.
 */
import { randomBytes } from 'node:crypto';

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { buildApp } from '../../server/src/app';
import { loadConfig } from '../../server/src/config';
import { MemoryStore } from '../../server/src/store';
import { commitOwnerKey } from '@/crypto';
import { HttpTransport } from '@/api/http';
import { MemoryTransport } from '@/api/memory';
import { ApiError, type Transport } from '@/api/types';
import { CHUNK_OVERHEAD } from '@/lib/files';

const bytesOf = (length: number, head: readonly number[] = []): string => {
  const raw = Buffer.alloc(length, 0x5a);
  head.forEach((byte, index) => {
    raw[index] = byte;
  });
  return raw.toString('base64url');
};
const OWNER_KEY = bytesOf(67, [3, 1, 4]);
const GUEST_KEY = bytesOf(1251, [3, 1, 4]);
const WRAPPED_KEY = bytesOf(1150, [3, 1]);
const freshId = (): string => randomBytes(16).toString('base64url');

/** The time both implementations are run on, so a test can let a bridge expire. */
export interface Clock {
  now: number;
  /** Called whenever `now` is set, for implementations that read the system clock. */
  onSet?: ((now: number) => void) | undefined;
}

export interface Subject {
  readonly name: string;
  readonly make: (clock: Clock) => Promise<{ transport: Transport; close: () => Promise<void> }>;
}

/** The real server app answering the HTTP client in-process: `fetch` is routed to `app.inject`. */
export async function httpSubject(clock: Clock): Promise<{ transport: Transport; close: () => Promise<void> }> {
  const config = { ...loadConfig({}), publicDir: null, rateLimitPerMinute: 100_000, createRateLimitPerMinute: 100_000 };
  const app = buildApp({ config, store: new MemoryStore(), clock: () => clock.now });
  await app.ready();
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, 'http://bridge.test');
    const headers = Object.fromEntries(new Headers(init?.headers).entries());
    const body = init?.body;
    const answer = await app.inject({
      method: (init?.method ?? 'GET') as 'GET',
      url: `${url.pathname}${url.search}`,
      headers,
      ...(body === undefined || body === null ? {} : { payload: typeof body === 'string' ? body : Buffer.from(body as Uint8Array) }),
    });
    const noBody = answer.statusCode === 204;
    return new Response(noBody ? null : new Uint8Array(answer.rawPayload), { status: answer.statusCode, headers: answer.headers as Record<string, string> });
  });
  return {
    transport: new HttpTransport('/api'),
    close: async () => {
      vi.restoreAllMocks();
      await app.close();
    },
  };
}

export function memorySubject(): Subject {
  return {
    name: 'memory transport',
    make: (clock) => {
      const transport = new MemoryTransport();
      transport.now = () => clock.now;
      return Promise.resolve({ transport, close: () => Promise.resolve() });
    },
  };
}

async function failure(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ApiError) return error;
    throw error;
  }
  throw new Error('expected the call to fail');
}

export function runConformance(subjects: readonly Subject[]): void {
  describe.each(subjects)('the contract, as kept by the $name', ({ make }) => {
    let transport: Transport;
    let close: () => Promise<void>;
    let time = Date.parse('2026-10-28T12:00:00Z');
    const clock: Clock = {
      get now() {
        return time;
      },
      set now(value: number) {
        time = value;
        clock.onSet?.(value);
      },
    };

    beforeEach(async () => {
      time = Date.parse('2026-10-28T12:00:00Z');
      ({ transport, close } = await make(clock));
    });
    afterEach(async () => {
      await close();
    });

    describe('bridges', () => {
      it('opens a bridge for its owner, who is the first to see it', async () => {
        const bridge = await transport.createBridge(3600, 2, 'chat');
        const view = await transport.getBridge(bridge.bridgeId, bridge.ownerToken);
        expect(view).toMatchObject({ id: bridge.bridgeId, role: 'owner', mode: 'chat', maxViews: 2, views: 0, messages: [] });
      });

      it('refuses a wrong token and an unknown bridge', async () => {
        const bridge = await transport.createBridge(3600, 2, 'chat');
        expect((await failure(transport.getBridge(bridge.bridgeId, 'nope'))).code).toBe('forbidden');
        expect((await failure(transport.getBridge('missing', bridge.ownerToken))).code).toBe('not_found');
      });

      it('previews a bridge without spending a view, and says what a claim would say when none is left', async () => {
        const bridge = await transport.createBridge(3600, 1, 'secret');
        await transport.postMessage(bridge.bridgeId, bridge.ownerToken, { id: 'AAAAAAAAAAAAAAAAAAAAAA', kind: 'text', body: 'AAAA' });
        for (let asked = 0; asked < 3; asked += 1) {
          expect(await transport.preview(bridge.bridgeId)).toMatchObject({ mode: 'secret', maxViews: 1, views: 0, hasText: true, hasFile: false });
        }
        expect((await transport.getBridge(bridge.bridgeId, bridge.ownerToken)).views).toBe(0);
        await transport.claim(bridge.bridgeId);
        expect((await failure(transport.preview(bridge.bridgeId))).code).toBe('view_limit');
        expect((await failure(transport.preview('missing'))).code).toBe('not_found');
      });

      it('spends one view per claim and refuses the claim after the last', async () => {
        const bridge = await transport.createBridge(3600, 1, 'chat');
        const claimed = await transport.claim(bridge.bridgeId);
        expect(claimed.view).toMatchObject({ role: 'guest', views: 1 });
        expect((await failure(transport.claim(bridge.bridgeId))).code).toBe('view_limit');
      });

      it('lets the recipient read with the claim token', async () => {
        const bridge = await transport.createBridge(3600, 5, 'chat');
        const { claimToken } = await transport.claim(bridge.bridgeId);
        expect(await transport.getBridge(bridge.bridgeId, claimToken)).toMatchObject({ role: 'guest' });
      });

      it('is gone for good once deleted', async () => {
        const bridge = await transport.createBridge(3600, 5, 'chat');
        await transport.deleteBridge(bridge.bridgeId, bridge.ownerToken);
        expect((await failure(transport.getBridge(bridge.bridgeId, bridge.ownerToken))).code).toBe('not_found');
      });

      it('is refused as expired once its time has passed, to everyone, every time', async () => {
        const bridge = await transport.createBridge(3600, 5, 'chat');
        clock.now += 3601 * 1000;
        expect((await failure(transport.getBridge(bridge.bridgeId, bridge.ownerToken))).code).toBe('expired');
        expect((await failure(transport.claim(bridge.bridgeId))).code).toBe('expired');
        expect((await failure(transport.getBridge(bridge.bridgeId, bridge.ownerToken))).code).toBe('expired');
      });

      it('only the owner deletes it', async () => {
        const bridge = await transport.createBridge(3600, 5, 'chat');
        const { claimToken } = await transport.claim(bridge.bridgeId);
        expect((await failure(transport.deleteBridge(bridge.bridgeId, claimToken))).code).toBe('forbidden');
      });
    });

    describe('every route that takes a bridge and a token', () => {
      const text = (id: string): { id: string; kind: 'text'; body: string } => ({ id, kind: 'text', body: 'sealed' });
      /** Each call, with the credentials it is given in place of the right ones. */
      const routes: readonly { name: string; call: (t: Transport, bridgeId: string, token: string) => Promise<unknown> }[] = [
        { name: 'read the bridge', call: (t, bridgeId, token) => t.getBridge(bridgeId, token) },
        { name: 'post a message', call: (t, bridgeId, token) => t.postMessage(bridgeId, token, text(freshId())) },
        { name: 'delete a message', call: (t, bridgeId, token) => t.deleteMessage({ bridgeId, token, messageId: freshId() }) },
        { name: 'read a chunk', call: (t, bridgeId, token) => t.getChunk({ bridgeId, token, messageId: freshId(), index: 0 }) },
        { name: 'make a connect code', call: (t, bridgeId, token) => t.createConnectCode({ bridgeId, ownerToken: token, ownerKeyHash: 'AAAA' }) },
        { name: 'delete the bridge', call: (t, bridgeId, token) => t.deleteBridge(bridgeId, token) },
      ];

      it.each(routes)('$name: the token of another bridge is refused, an unknown bridge is not found', async ({ call }) => {
        const mine = await transport.createBridge(3600, 5, 'chat');
        const other = await transport.createBridge(3600, 5, 'chat');
        expect((await failure(call(transport, mine.bridgeId, other.ownerToken))).code).toBe('forbidden');
        expect((await failure(call(transport, mine.bridgeId, 'nope'))).code).toBe('forbidden');
        expect((await failure(call(transport, 'missing', mine.ownerToken))).code).toBe('not_found');
      });

      it.each(routes)('$name: an expired bridge says so, with the right token', async ({ call }) => {
        const bridge = await transport.createBridge(3600, 5, 'chat');
        clock.now += 3601 * 1000;
        expect((await failure(call(transport, bridge.bridgeId, bridge.ownerToken))).code).toBe('expired');
      });

      it('a recipient in a secret bridge cannot write, and a stranger cannot read a chunk', async () => {
        const bridge = await transport.createBridge(3600, 5, 'secret');
        const { claimToken } = await transport.claim(bridge.bridgeId);
        expect((await failure(transport.postMessage(bridge.bridgeId, claimToken, text(freshId())))).code).toBe('forbidden');
        expect((await failure(transport.getChunk({ bridgeId: bridge.bridgeId, token: 'nope', messageId: freshId(), index: 0 }))).code).toBe('forbidden');
      });

      it('spends exactly one view when several recipients open the last one at the same moment', async () => {
        const bridge = await transport.createBridge(3600, 1, 'secret');
        const opened = await Promise.allSettled(Array.from({ length: 6 }, () => transport.claim(bridge.bridgeId)));
        expect(opened.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
        for (const r of opened) if (r.status === 'rejected') expect((r.reason as ApiError).code).toBe('view_limit');
        expect((await transport.getBridge(bridge.bridgeId, bridge.ownerToken)).views).toBe(1);
      });
    });

    describe('messages', () => {
      it('keeps the id the sender chose and shows it to both sides', async () => {
        const bridge = await transport.createBridge(3600, 5, 'chat');
        const id = freshId();
        const posted = await transport.postMessage(bridge.bridgeId, bridge.ownerToken, { id, kind: 'text', body: 'sealed' });
        expect(posted).toMatchObject({ id, from: 'owner', kind: 'text', body: 'sealed' });
        const { claimToken } = await transport.claim(bridge.bridgeId);
        const view = await transport.getBridge(bridge.bridgeId, claimToken);
        expect(view.messages.map((m) => m.id)).toEqual([id]);
      });

      it('refuses a second message under the same id, and an id of the wrong shape', async () => {
        const bridge = await transport.createBridge(3600, 5, 'chat');
        const id = freshId();
        await transport.postMessage(bridge.bridgeId, bridge.ownerToken, { id, kind: 'text', body: 'one' });
        expect((await failure(transport.postMessage(bridge.bridgeId, bridge.ownerToken, { id, kind: 'text', body: 'two' }))).code).toBe('conflict');
        expect((await failure(transport.postMessage(bridge.bridgeId, bridge.ownerToken, { id: 'short', kind: 'text', body: 'x' }))).code).toBe('bad_request');
      });

      it('lets the recipient answer in a chat, but not in a secret', async () => {
        const chat = await transport.createBridge(3600, 5, 'chat');
        const guestInChat = (await transport.claim(chat.bridgeId)).claimToken;
        await transport.postMessage(chat.bridgeId, guestInChat, { id: freshId(), kind: 'text', body: 'reply' });
        const secret = await transport.createBridge(3600, 5, 'secret');
        const guestInSecret = (await transport.claim(secret.bridgeId)).claimToken;
        expect((await failure(transport.postMessage(secret.bridgeId, guestInSecret, { id: freshId(), kind: 'text', body: 'reply' }))).code).toBe('forbidden');
      });

      it('removes a message for both sides', async () => {
        const bridge = await transport.createBridge(3600, 5, 'chat');
        const id = freshId();
        await transport.postMessage(bridge.bridgeId, bridge.ownerToken, { id, kind: 'text', body: 'sealed' });
        await transport.deleteMessage({ bridgeId: bridge.bridgeId, token: bridge.ownerToken, messageId: id });
        expect((await transport.getBridge(bridge.bridgeId, bridge.ownerToken)).messages).toEqual([]);
      });

      it('stores a file in chunks and hands each chunk back unchanged', async () => {
        const bridge = await transport.createBridge(3600, 5, 'chat');
        const chunks = [new Uint8Array(randomBytes(CHUNK_OVERHEAD + 40)), new Uint8Array(randomBytes(CHUNK_OVERHEAD + 17))];
        const size = chunks.reduce((sum, c) => sum + c.length, 0);
        const chunkBytes = 4 * 1024 * 1024;
        const id = freshId();
        const posted = await transport.postFile(bridge.bridgeId, bridge.ownerToken, { id, header: 'sealed-header', chunks: chunks.length, chunkBytes, size, chunk: (index) => Promise.resolve(chunks[index] as Uint8Array<ArrayBuffer>) });
        expect(posted).toMatchObject({ id, kind: 'file', header: 'sealed-header', chunks: 2, size });
        for (const [index, expected] of chunks.entries()) {
          expect(await transport.getChunk({ bridgeId: bridge.bridgeId, token: bridge.ownerToken, messageId: id, index })).toEqual(expected);
        }
      });

      it('refuses a chunk too short to be an encrypted block', async () => {
        const bridge = await transport.createBridge(3600, 5, 'chat');
        const tiny = new Uint8Array(CHUNK_OVERHEAD - 1);
        const file = { id: freshId(), header: 'h', chunks: 1, chunkBytes: 4 * 1024 * 1024, size: CHUNK_OVERHEAD, chunk: () => Promise.resolve(tiny) };
        expect((await failure(transport.postFile(bridge.bridgeId, bridge.ownerToken, file))).code).toBe('bad_request');
      });
    });

    describe('a connect code', () => {
      it('hands the key over only after the owner showed its key and said yes', async () => {
        const bridge = await transport.createBridge(3600, 5, 'chat');
        const commitment = await commitOwnerKey('connect', OWNER_KEY);
        const ref = { bridgeId: bridge.bridgeId, ownerToken: bridge.ownerToken };
        const created = await transport.createConnectCode({ ...ref, ownerKeyHash: commitment });
        expect(created.code).toMatch(/^[A-Z]{6}$/);

        const joined = await transport.joinWithCode({ code: created.code });
        expect(joined).toMatchObject({ sessionId: created.sessionId, ownerKeyHash: commitment });
        const poll = { sessionId: joined.sessionId, pollToken: joined.pollToken };
        // the commitment is in the device's hands before its own key has gone anywhere
        await transport.sendGuestKey({ ...poll, publicKey: GUEST_KEY, device: 'Test phone' });
        expect(await transport.pollConnect(poll)).toEqual({ status: 'waiting' });

        await transport.revealConnectKey({ ...ref, sessionId: created.sessionId, ownerPublicKey: OWNER_KEY });
        expect(await transport.pollConnect(poll)).toEqual({ status: 'revealed', ownerPublicKey: OWNER_KEY });

        await transport.completeConnect({ ...ref, sessionId: created.sessionId, wrappedKey: WRAPPED_KEY });
        const ready = await transport.pollConnect(poll);
        expect(ready).toMatchObject({ status: 'ready', bridgeId: bridge.bridgeId, ownerPublicKey: OWNER_KEY, wrappedKey: WRAPPED_KEY });
        if (ready.status !== 'ready') throw new Error('not ready');
        expect(await transport.getBridge(bridge.bridgeId, ready.claimToken)).toMatchObject({ role: 'guest' });
      });

      it('refuses to complete before the key was shown, and a key that is not the committed one', async () => {
        const bridge = await transport.createBridge(3600, 5, 'chat');
        const ref = { bridgeId: bridge.bridgeId, ownerToken: bridge.ownerToken };
        const created = await transport.createConnectCode({ ...ref, ownerKeyHash: await commitOwnerKey('connect', OWNER_KEY) });
        const joined = await transport.joinWithCode({ code: created.code });
        // nothing to show a device that has not sent its key
        expect((await failure(transport.revealConnectKey({ ...ref, sessionId: created.sessionId, ownerPublicKey: OWNER_KEY }))).code).toBe('bad_request');
        await transport.sendGuestKey({ sessionId: joined.sessionId, pollToken: joined.pollToken, publicKey: GUEST_KEY, device: 'Test phone' });
        expect((await failure(transport.completeConnect({ ...ref, sessionId: created.sessionId, wrappedKey: WRAPPED_KEY }))).code).toBe('bad_request');
        expect((await failure(transport.revealConnectKey({ ...ref, sessionId: created.sessionId, ownerPublicKey: bytesOf(67, [3, 1, 4, 1]) }))).code).toBe('bad_request');
      });

      it('works once: a used code, and a wrong one, are the same answer', async () => {
        const bridge = await transport.createBridge(3600, 5, 'chat');
        const ref = { bridgeId: bridge.bridgeId, ownerToken: bridge.ownerToken };
        const created = await transport.createConnectCode({ ...ref, ownerKeyHash: await commitOwnerKey('connect', OWNER_KEY) });
        const joined = await transport.joinWithCode({ code: created.code });
        expect((await failure(transport.joinWithCode({ code: created.code }))).code).toBe('code_invalid');
        expect((await failure(transport.joinWithCode({ code: 'AAAAAA' }))).code).toBe('code_invalid');
        const poll = { sessionId: joined.sessionId, pollToken: joined.pollToken };
        await transport.sendGuestKey({ ...poll, publicKey: GUEST_KEY, device: 'Test phone' });
        expect((await failure(transport.sendGuestKey({ ...poll, publicKey: GUEST_KEY, device: 'Again' }))).code).toBe('conflict');
      });

      it('only the owner makes a code, and not for a bridge without views left', async () => {
        const bridge = await transport.createBridge(3600, 1, 'chat');
        const { claimToken } = await transport.claim(bridge.bridgeId);
        const hash = await commitOwnerKey('connect', OWNER_KEY);
        expect((await failure(transport.createConnectCode({ bridgeId: bridge.bridgeId, ownerToken: claimToken, ownerKeyHash: hash }))).code).toBe('forbidden');
        expect((await failure(transport.createConnectCode({ bridgeId: bridge.bridgeId, ownerToken: bridge.ownerToken, ownerKeyHash: hash }))).code).toBe('view_limit');
      });
    });
  });

  beforeAll(() => {
    vi.useRealTimers();
  });

}
