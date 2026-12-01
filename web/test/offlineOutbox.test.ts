// SPDX-License-Identifier: AGPL-3.0-only
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError, type NewMessage } from '@/api/types';
import { decryptText, generateBridgeKey, openDraft, sealDraft } from '@/crypto';
import { createOfflineStore, MAX_OUTBOX, memoryBackend, type OfflineStore } from '@/offline';
import { flushOutbox } from '@/services/flushOutbox';
import { bind } from './support/binding';

const BRIDGE = 'chat-outbox-1';
const MARKER = 'PLAINTEXT-MARKER-4711';
let store: OfflineStore;
let key: CryptoKey;

async function keep(): Promise<void> {
  ({ key } = await generateBridgeKey());
  await store.save({ bridgeId: BRIDGE, role: 'guest', key, token: 't', expiresAt: Date.now() + 3_600_000, lastSeenAt: Date.now(), maxViews: 2, views: 1, messages: [] });
}

const idOf = (n: number): string => `draft${n}`.padEnd(22, 'x');

async function queue(n: number, text: string): Promise<void> {
  await store.enqueue(BRIDGE, { id: idOf(n), sealed: await sealDraft(key, BRIDGE, idOf(n), text) });
}

beforeEach(async () => {
  store = createOfflineStore(memoryBackend());
  await keep();
});

describe('a draft kept on a device (docs/format.md §10)', () => {
  it('opens with its key and its bridge, and holds no readable text', async () => {
    const sealed = await sealDraft(key, BRIDGE, 'd1', MARKER);
    expect(sealed).not.toContain(MARKER);
    expect(Buffer.from(sealed, 'base64url').toString('latin1')).not.toContain(MARKER);
    expect(await openDraft(key, BRIDGE, 'd1', sealed)).toBe(MARKER);
  });

  it('does not open for another bridge, another key, or when altered', async () => {
    const sealed = await sealDraft(key, BRIDGE, 'd1', 'x');
    await expect(openDraft(key, BRIDGE, 'd2', sealed)).rejects.toThrow();
    await expect(openDraft(key, 'other-bridge', 'd1', sealed)).rejects.toThrow();
    await expect(openDraft((await generateBridgeKey()).key, BRIDGE, 'd1', sealed)).rejects.toThrow();
    await expect(openDraft(key, BRIDGE, 'd1', `${sealed.slice(0, -2)}AA`)).rejects.toThrow();
  });

  it('is sealed again each time: two seals of one text differ', async () => {
    expect(await sealDraft(key, BRIDGE, 'd1', 'x')).not.toBe(await sealDraft(key, BRIDGE, 'd1', 'x'));
  });
});

describe('the outbox of a copy (CHAT-OF-07)', () => {
  it('keeps drafts in order, counts them and stores no plaintext', async () => {
    await queue(1, MARKER);
    await queue(2, 'second');
    const copy = await store.load(BRIDGE);
    expect(copy?.outbox?.map((d) => d.id)).toEqual([idOf(1), idOf(2)]);
    expect(JSON.stringify(copy?.outbox)).not.toContain(MARKER);
    expect(await store.dequeue(BRIDGE, idOf(1))).toBe(1);
  });

  it('refuses past the cap and when there is no copy', async () => {
    for (let n = 0; n < MAX_OUTBOX; n += 1) await store.enqueue(BRIDGE, { id: idOf(n), sealed: 's' });
    await expect(store.enqueue(BRIDGE, { id: idOf(999), sealed: 's' })).rejects.toThrow();
    await expect(store.enqueue('none', { id: idOf(1), sealed: 's' })).rejects.toThrow();
  });

  it('survives a refresh from the server', async () => {
    await queue(1, 'kept');
    await store.refresh(BRIDGE, { messages: [], views: 2, maxViews: 2, seenAt: Date.now() });
    expect((await store.load(BRIDGE))?.outbox).toHaveLength(1);
  });
});

describe('posting what was written offline (CHAT-OF-07)', () => {
  const run = (post: (m: NewMessage) => Promise<void>, onLeft: (n: number) => void = () => undefined) => flushOutbox({ store, bridgeId: BRIDGE, key, from: 'guest', post, onLeft });

  it('posts oldest first as real messages under the draft ids, and empties the outbox', async () => {
    await queue(1, 'first');
    await queue(2, 'second');
    const posted: NewMessage[] = [];
    const left: number[] = [];
    await run((m) => {
      posted.push(m);
      return Promise.resolve();
    }, (n) => left.push(n));
    expect(posted.map((m) => m.id)).toEqual([idOf(1), idOf(2)]);
    expect(await decryptText(key, posted[0]?.body ?? '', bind('guest', idOf(1), BRIDGE))).toBe('first');
    expect(await decryptText(key, posted[1]?.body ?? '', bind('guest', idOf(2), BRIDGE))).toBe('second');
    expect(left).toEqual([2, 1, 0]);
    expect((await store.load(BRIDGE))?.outbox).toEqual([]);
  });

  it('counts a conflict as delivered and goes on', async () => {
    await queue(1, 'a');
    await queue(2, 'b');
    const post = vi.fn().mockRejectedValueOnce(new ApiError('conflict', 'seen')).mockResolvedValue(undefined);
    await run(post);
    expect(post).toHaveBeenCalledTimes(2);
    expect((await store.load(BRIDGE))?.outbox).toEqual([]);
  });

  it('stops at the first failure and keeps the rest waiting', async () => {
    await queue(1, 'a');
    await queue(2, 'b');
    const post = vi.fn().mockRejectedValue(new ApiError('network', 'down'));
    await run(post);
    expect(post).toHaveBeenCalledTimes(1);
    expect((await store.load(BRIDGE))?.outbox).toHaveLength(2);
  });

  it('does not run twice at once for one chat', async () => {
    await queue(1, 'a');
    let release: () => void = () => undefined;
    const post = vi.fn(() => new Promise<void>((resolve) => { release = resolve; }));
    const first = run(post);
    await run(post);
    await vi.waitFor(() => { expect(post).toHaveBeenCalledTimes(1); });
    release();
    await first;
    expect(post).toHaveBeenCalledTimes(1);
  });
});
