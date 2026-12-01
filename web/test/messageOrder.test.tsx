// SPDX-License-Identifier: AGPL-3.0-only
import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { BridgeView, Message } from '@/api/types';
import { encryptDeletion, encryptText, fromBase64Url, generateBridgeKey, peekMessage, randomId, toBase64Url } from '@/crypto';
import { useMessageOrder } from '@/hooks/useMessageOrder';
import { envelopeOf, orderNotice } from '@/lib/order';
import { sealDeletionMark } from '@/services/deletion';
import { inTurn } from '@/services/outgoing';

const BRIDGE = 'order-bridge-id-for-tests-0';
const sender = new Uint8Array(8).fill(9);

async function setup(): Promise<{
  key: CryptoKey;
  text: (seq: number, from?: 'owner' | 'guest') => Promise<Message>;
  mark: (seq: number, covers: number) => Promise<Message>;
}> {
  const { key } = await generateBridgeKey();
  return {
    key,
    async text(seq, from = 'owner') {
      const id = randomId(22);
      return { id, createdAt: '2026-10-20T10:00:00.000Z', from, kind: 'text', body: await encryptText(key, `message ${String(seq)}`, { bridgeId: BRIDGE, messageId: id, from }, { sender, seq }) };
    },
    async mark(seq, covers) {
      const id = randomId(22);
      return { id, createdAt: '2026-10-20T10:00:00.000Z', from: 'owner', kind: 'text', body: await encryptDeletion(key, { sender, seq: covers }, { bridgeId: BRIDGE, messageId: id, from: 'owner' }, { sender, seq }) };
    },
  };
}

const viewOf = (messages: Message[]): BridgeView => ({ id: BRIDGE, createdAt: '2026-10-20T10:00:00.000Z', expiresAt: '2099-01-01T00:00:00.000Z', maxViews: 1, mode: 'chat', views: 1, role: 'guest', messages });

describe('the order of a bridge’s messages', () => {
  it('shows an unbroken run as it is and says nothing', async () => {
    const { key, text } = await setup();
    const messages = [await text(0), await text(1), await text(2)];
    const { result } = renderHook(() => useMessageOrder(viewOf(messages), key, BRIDGE));
    expect(result.current.view?.messages.map((m) => m.id)).toEqual(messages.map((m) => m.id));
    expect(result.current.problems).toEqual([]);
  });

  it('says so when the server dropped a message in the middle, and still shows the rest', async () => {
    const { key, text } = await setup();
    const messages = [await text(0), await text(2)];
    const { result } = renderHook(() => useMessageOrder(viewOf(messages), key, BRIDGE));
    await waitFor(() => {
      expect(result.current.problems).toEqual(['missing']);
    });
    expect(result.current.view?.messages).toHaveLength(2);
    expect(orderNotice(result.current.problems)).toMatch(/may be missing/);
  });

  it('takes a removal the owner made as a removal: the mark covers the hole and is not shown', async () => {
    const { key, text, mark } = await setup();
    const kept = [await text(0), await text(2), await mark(3, 1)];
    const { result } = renderHook(() => useMessageOrder(viewOf(kept), key, BRIDGE));
    await waitFor(() => {
      expect(result.current.view?.messages.map((m) => m.id)).toEqual([kept[0]?.id, kept[1]?.id]);
    });
    expect(result.current.problems).toEqual([]);
  });

  it('does not report a hole before the marks are opened, so a removal never flashes a warning', async () => {
    const { key, text, mark } = await setup();
    const kept = [await text(0), await text(2), await mark(3, 1)];
    const { result } = renderHook(() => useMessageOrder(viewOf(kept), key, BRIDGE));
    expect(result.current.problems).toEqual([]);
    await waitFor(() => {
      expect(result.current.view?.messages).toHaveLength(2);
    });
  });

  it('still reports the hole when the mark covers another message', async () => {
    const { key, text, mark } = await setup();
    const kept = [await text(0), await text(2), await mark(3, 5)];
    const { result } = renderHook(() => useMessageOrder(viewOf(kept), key, BRIDGE));
    await waitFor(() => {
      expect(result.current.problems).toEqual(['missing']);
    });
  });

  it('shows a message once when the server lists it twice, and says so when a number is used twice', async () => {
    const { key, text } = await setup();
    const first = await text(0);
    const second = await text(1);
    const alsoFirst = await text(0);
    const twice = renderHook(() => useMessageOrder(viewOf([first, first, second]), key, BRIDGE));
    await waitFor(() => {
      expect(twice.result.current.view?.messages).toHaveLength(2);
    });
    expect(twice.result.current.problems).toEqual([]);
    const again = renderHook(() => useMessageOrder(viewOf([first, alsoFirst]), key, BRIDGE));
    await waitFor(() => {
      expect(again.result.current.problems).toEqual(['repeated']);
    });
  });

  it('leaves a message it cannot read in the list, to show its own error', async () => {
    const { key, text } = await setup();
    const broken: Message = { id: randomId(22), createdAt: '2026-10-20T10:00:00.000Z', from: 'owner', kind: 'text', body: 'AAAA' };
    const fine = await text(0);
    const { result } = renderHook(() => useMessageOrder(viewOf([fine, broken]), key, BRIDGE));
    expect(result.current.view?.messages).toHaveLength(2);
    expect(result.current.problems).toEqual([]);
  });
});

function changed(message: Message, at: number, value: number): Message {
  const raw = fromBase64Url(message.kind === 'text' ? message.body : message.header);
  raw[at] = value;
  return { ...message, body: toBase64Url(raw) } as Message;
}

describe('a server that changes an envelope on the way', () => {
  it('cannot hide a message by setting the deletion flag: it is shown, unreadable, and the hole is reported', async () => {
    const { key, text } = await setup();
    const [first, middle, last] = [await text(0), await text(1), await text(2)] as [Message, Message, Message];
    const forged = changed(middle, 2, 0x06);
    const { result } = renderHook(() => useMessageOrder(viewOf([first, forged, last]), key, BRIDGE));
    await waitFor(() => {
      expect(result.current.problems).toContain('missing');
    });
    expect(result.current.view?.messages.map((m) => m.id)).toEqual([first.id, forged.id, last.id]);
  });

  it('cannot cover a drop by giving the next message the number of the one it dropped', async () => {
    const { key, text } = await setup();
    const [first, , last] = [await text(0), await text(1), await text(2)] as [Message, Message, Message];
    const renumbered = changed(last, 14, 1);
    const { result } = renderHook(() => useMessageOrder(viewOf([first, renumbered]), key, BRIDGE));
    await waitFor(() => {
      expect(result.current.problems).toEqual(['altered']);
    });
    expect(orderNotice(result.current.problems)).toMatch(/could not be read/);
    expect(result.current.view?.messages).toHaveLength(2);
  });

  it('cannot make a mark cover the wrong number by changing the number on the message it removes', async () => {
    const { key, text } = await setup();
    const target = await text(1);
    const mark = await sealDeletionMark(key, changed(target, 14, 7), { bridgeId: BRIDGE, from: 'owner' });
    // the owner's page opens the message first: a renumbered one does not open, so no mark is made for a number nobody wrote
    expect(mark).toBeNull();
    const honest = await sealDeletionMark(key, target, { bridgeId: BRIDGE, from: 'owner' });
    expect(honest).not.toBeNull();
  });
});

describe('a deletion mark for a message about to be removed', () => {
  it('names the place of that message that was authenticated, and is made only for a message that opens', async () => {
    const { key, text } = await setup();
    const target = await text(4);
    const mark = await sealDeletionMark(key, target, { bridgeId: BRIDGE, from: 'owner' });
    expect(mark).not.toBeNull();
    expect(peekMessage(mark?.kind === 'text' ? mark.body : '').deletion).toBe(true);
    expect(peekMessage(envelopeOf(target)).position.seq).toBe(4);
    const old: Message = { id: target.id, createdAt: target.createdAt, from: target.from, kind: 'text', body: 'AAAA' };
    expect(await sealDeletionMark(key, old, { bridgeId: BRIDGE, from: 'owner' })).toBeNull();
  });
});


describe('what is sealed and posted goes one at a time per bridge', () => {
  it('runs the tasks of one bridge in order, lets other bridges go on, and goes on after a failure', async () => {
    const order: string[] = [];
    const wait = (ms: number): Promise<void> =>
      new Promise((resolve) => {
        setTimeout(resolve, ms);
      });
    const slow = inTurn('turn-one', async () => {
      await wait(40);
      order.push('file');
    });
    const failing = inTurn('turn-one', () => {
      order.push('mark');
      return Promise.reject(new Error('refused'));
    });
    const after = inTurn('turn-one', () => {
      order.push('text');
      return Promise.resolve();
    });
    const other = inTurn('turn-two', () => {
      order.push('other');
      return Promise.resolve();
    });
    await other;
    expect(order).toEqual(['other']);
    await slow;
    await expect(failing).rejects.toThrow('refused');
    await after;
    expect(order).toEqual(['other', 'file', 'mark', 'text']);
  });
});
