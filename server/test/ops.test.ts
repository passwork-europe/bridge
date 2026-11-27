// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';

import { ApiError } from '../src/errors.js';
import { applyBridgeOp, applySessionOp, storedBytes, type BridgeOp, type OpEnv } from '../src/storage/ops.js';
import { MemoryStore } from '../src/store.js';
import type { Bridge, ConnectSession, Upload } from '../src/types.js';

const NOW = 1_000_000;
const ENV: OpEnv = { now: NOW, maxMessages: 5, maxOpenUploads: 2, maxPush: 2, maxBridgeTextBytes: 1024 };
const bridge = (over: Partial<Bridge> = {}): Bridge => ({ id: 'b', createdAtMs: NOW, expiresAtMs: NOW + 60_000, maxViews: 2, mode: 'chat', views: 0, ownerTokenHash: 'h', claimTokenHashes: [], messages: [], uploads: [], push: [], bytes: 0, ...over });
const upload = (id: string, from: 'owner' | 'guest' = 'owner', size = 100, chunkCount = 2): Upload => ({ id, createdAtMs: NOW, from, chunkCount, size, parts: {} });
const text = (id: string, body = 'abcd'): Extract<Bridge['messages'][number], { kind: 'text' }> => ({ id, createdAt: 'now', from: 'owner', kind: 'text', body, bodyBytes: body.length });
const code = (fn: () => unknown): string | undefined => {
  try {
    fn();
    return undefined;
  } catch (error) {
    return error instanceof ApiError ? error.code : 'other';
  }
};

describe('operations on a bridge', () => {
  it('spend a view only while there is one and the bridge lives, and never change the snapshot they got', () => {
    const start = bridge();
    const first = applyBridgeOp(start, { type: 'spendView', claimHash: 'a' }, ENV).bridge;
    const second = applyBridgeOp(first, { type: 'spendView', claimHash: 'b' }, ENV).bridge;
    expect(second).toMatchObject({ views: 2, claimTokenHashes: ['a', 'b'] });
    const undone = applyBridgeOp(second, { type: 'undoSpend', claimHash: 'a' }, ENV).bridge;
    expect(undone).toMatchObject({ views: 1, claimTokenHashes: ['b'] });
    expect(applyBridgeOp(undone, { type: 'undoSpend', claimHash: 'missing' }, ENV).bridge.views).toBe(1);
    expect(start.views).toBe(0);
    expect(code(() => applyBridgeOp(second, { type: 'spendView', claimHash: 'c' }, ENV))).toBe('view_limit');
    expect(code(() => applyBridgeOp(start, { type: 'spendView', claimHash: 'c' }, { ...ENV, now: NOW + 60_000 }))).toBe('expired');
  });

  it('count the bytes of texts, chunks and removals the way a walk over the bridge does', () => {
    let b = bridge();
    const step = (op: BridgeOp): void => {
      const outcome = applyBridgeOp(b, op, ENV);
      b = outcome.bridge;
      expect(b.bytes).toBe(storedBytes(b));
    };
    step({ type: 'addText', message: text('t1', 'abcdef') });
    step({ type: 'announceUpload', upload: upload('u1') });
    step({ type: 'recordChunk', uploadId: 'u1', from: 'owner', index: 0, length: 60 });
    step({ type: 'recordChunk', uploadId: 'u1', from: 'owner', index: 0, length: 50 });
    step({ type: 'recordChunk', uploadId: 'u1', from: 'owner', index: 1, length: 50 });
    step({ type: 'clearChunk', uploadId: 'u1', index: 1 });
    step({ type: 'recordChunk', uploadId: 'u1', from: 'owner', index: 1, length: 50 });
    step({ type: 'addFile', id: 'f1', header: 'h', from: 'owner', createdAt: 'now', uploadId: 'u1' });
    expect(b.uploads).toEqual([]);
    expect(b.bytes).toBe(106);
    const removed = applyBridgeOp(b, { type: 'removeMessage', messageId: 'f1' }, ENV);
    expect(removed.trash).toEqual(['bridges/b/uploads/u1/']);
    expect(removed.bridge.bytes).toBe(6);
    step({ type: 'announceUpload', upload: upload('u2') });
    step({ type: 'recordChunk', uploadId: 'u2', from: 'owner', index: 0, length: 40 });
    const dropped = applyBridgeOp(b, { type: 'dropUpload', uploadId: 'u2' }, ENV);
    expect(dropped.bridge.bytes).toBe(106);
    expect(dropped.trash).toEqual(['bridges/b/uploads/u2/']);
    expect(applyBridgeOp(dropped.bridge, { type: 'dropUpload', uploadId: 'u2' }, ENV).bytesDelta).toBe(0);
  });

  it('refuse what the rules refuse, and change nothing', () => {
    const full = bridge({ messages: ['1', '2', '3', '4', '5'].map((id) => text(id)) });
    expect(code(() => applyBridgeOp(full, { type: 'addText', message: text('6') }, ENV))).toBe('storage_full');
    expect(code(() => applyBridgeOp(bridge({ messages: [text('1')] }), { type: 'addText', message: text('1') }, ENV))).toBe('conflict');
    expect(code(() => applyBridgeOp(bridge(), { type: 'removeMessage', messageId: 'x' }, ENV))).toBe('not_found');
    const busy = bridge({ uploads: [upload('a'), upload('b')] });
    expect(code(() => applyBridgeOp(busy, { type: 'announceUpload', upload: upload('c') }, ENV))).toBe('rate_limited');
    expect(code(() => applyBridgeOp(busy, { type: 'announceUpload', upload: upload('c', 'guest') }, ENV))).toBeUndefined();
    expect(code(() => applyBridgeOp(busy, { type: 'recordChunk', uploadId: 'a', from: 'guest', index: 0, length: 5 }, ENV))).toBe('not_found');
    expect(code(() => applyBridgeOp(busy, { type: 'recordChunk', uploadId: 'a', from: 'owner', index: 0, length: 101 }, ENV))).toBe('payload_too_large');
    expect(code(() => applyBridgeOp(busy, { type: 'addFile', id: 'f', header: 'h', from: 'owner', createdAt: 'n', uploadId: 'a' }, ENV))).toBe('bad_request');
    expect(code(() => applyBridgeOp(busy, { type: 'addFile', id: 'f', header: 'h', from: 'guest', createdAt: 'n', uploadId: 'a' }, ENV))).toBe('bad_request');
    expect(applyBridgeOp(busy, { type: 'clearChunk', uploadId: 'a', index: 0 }, ENV).bytesDelta).toBe(0);
  });

  it('keep a bounded list of push targets, and replace one that comes again', () => {
    const target = (token: string): { token: string; env: 'sandbox' } => ({ token, env: 'sandbox' });
    let b = bridge();
    b = applyBridgeOp(b, { type: 'subscribePush', role: 'owner', target: target('a') }, ENV).bridge;
    b = applyBridgeOp(b, { type: 'subscribePush', role: 'guest', target: target('b') }, ENV).bridge;
    b = applyBridgeOp(b, { type: 'subscribePush', role: 'guest', target: target('a') }, ENV).bridge;
    expect(b.push.map((sub) => `${sub.target.token}:${sub.role}`)).toEqual(['a:guest', 'b:guest']);
    expect(code(() => applyBridgeOp(b, { type: 'subscribePush', role: 'owner', target: target('c') }, ENV))).toBe('rate_limited');
  });
});

describe('operations on a connect session', () => {
  const session: ConnectSession = { id: 's', bridgeId: 'b', code: 'AAAAAA', createdAtMs: NOW, codeExpiresAtMs: NOW + 60_000, ownerKeyHash: 'k', ownerRoom: 'r', status: 'waiting' };
  it('walk waiting, joined, revealed, completing, ready — and refuse any other order', () => {
    expect(code(() => applySessionOp(session, { type: 'reveal', ownerPublicKey: 'x' }))).toBe('bad_request');
    expect(code(() => applySessionOp(session, { type: 'beginComplete' }))).toBe('bad_request');
    const joined = applySessionOp(session, { type: 'join', pollTokenHash: 'p' });
    expect(joined.codeTaken).toBe(true);
    expect(code(() => applySessionOp(joined.session, { type: 'join', pollTokenHash: 'q' }))).toBe('code_invalid');
    const offered = applySessionOp(joined.session, { type: 'offerKey', guestPublicKey: 'g', guestDevice: 'd', sameNetwork: true }).session;
    expect(code(() => applySessionOp(offered, { type: 'offerKey', guestPublicKey: 'g', guestDevice: 'd', sameNetwork: true }))).toBe('conflict');
    const revealed = applySessionOp(offered, { type: 'reveal', ownerPublicKey: 'o' }).session;
    expect(code(() => applySessionOp(revealed, { type: 'reveal', ownerPublicKey: 'o' }))).toBe('conflict');
    const completing = applySessionOp(revealed, { type: 'beginComplete' }).session;
    expect(code(() => applySessionOp(completing, { type: 'beginComplete' }))).toBe('conflict');
    expect(applySessionOp(completing, { type: 'abortComplete' }).session.status).toBe('revealed');
    expect(applySessionOp(revealed, { type: 'abortComplete' }).session.status).toBe('revealed');
    const ready = applySessionOp(completing, { type: 'finishComplete', claimToken: 'c', wrappedKey: 'w' }).session;
    expect(ready).toMatchObject({ status: 'ready', claimToken: 'c', wrappedKey: 'w' });
    expect(code(() => applySessionOp(revealed, { type: 'finishComplete', claimToken: 'c', wrappedKey: 'w' }))).toBe('conflict');
    expect(code(() => applySessionOp(ready, { type: 'beginComplete' }))).toBe('conflict');
  });
});

describe('MemoryStore', () => {
  it('refuses a bridge over the cap, a code in use, and sessions over the caps', async () => {
    const store = new MemoryStore();
    await store.createBridge(bridge({ id: 'one' }), 1);
    await expect(store.createBridge(bridge({ id: 'two' }), 1)).rejects.toMatchObject({ code: 'storage_full' });
    const s = (id: string, codeText: string, bridgeId = 'one'): ConnectSession => ({ id, bridgeId, code: codeText, createdAtMs: NOW, codeExpiresAtMs: NOW + 60_000, ownerKeyHash: 'k', ownerRoom: 'r', status: 'waiting' });
    expect(await store.createSession(s('s1', 'AAAAAA'), { maxSessions: 2, maxPerBridge: 2 })).toBe(true);
    expect(await store.createSession(s('s2', 'AAAAAA'), { maxSessions: 2, maxPerBridge: 2 })).toBe(false);
    expect(await store.createSession(s('s3', 'BBBBBB'), { maxSessions: 2, maxPerBridge: 2 })).toBe(true);
    await expect(store.createSession(s('s4', 'CCCCCC'), { maxSessions: 2, maxPerBridge: 2 })).rejects.toMatchObject({ code: 'rate_limited' });
    expect(await store.openCodes(NOW)).toBe(2);
    await store.updateSession('s1', { type: 'join', pollTokenHash: 'p' });
    expect(await store.findSessionByCode('AAAAAA')).toBeUndefined();
    expect(await store.openCodes(NOW)).toBe(1);
    expect(await store.deleteSession('s1')).toBe(true);
    expect(await store.deleteSession('s1')).toBe(false);
    await expect(store.update('nobody', { type: 'spendView', claimHash: 'x' }, ENV, 100, 100)).rejects.toMatchObject({ code: 'not_found' });
    await expect(store.updateSession('nobody', { type: 'beginComplete' })).rejects.toMatchObject({ code: 'not_found' });
    expect(await store.removeBridge('one')).toBe(true);
    expect(await store.removeBridge('one')).toBe(false);
    expect(await store.pendingTrash()).toEqual(['bridges/one/']);
    await store.trashDone('bridges/one/');
    expect(await store.pendingTrash()).toEqual([]);
    expect((await store.stats()).sessions).toBe(0);
  });
});
