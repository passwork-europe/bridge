// SPDX-License-Identifier: AGPL-3.0-only
import type { LightMyRequestResponse } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { CONNECT_COMMIT_LABEL, keyCommitment } from '../src/exchangeKeys.js';
import { normalizeConnectCode, randomConnectCode } from '../src/ids.js';
import type { BridgeEvent } from '../src/types.js';
import { GUESS_CEILING, GUESS_FLOOR, GUESSES_PER_ADDRESS, guessCeiling } from '../src/service/guessBudget.js';
import { createBridge, exchangeValue, GUEST_KEY, makeApp, OWNER_KEY, WRAPPED_KEY, type TestContext } from './helpers.js';

let ctx: TestContext;

beforeEach(async () => {
  ctx = await makeApp();
});

afterEach(async () => {
  await ctx.app.close();
});

const COMMITMENT = keyCommitment(CONNECT_COMMIT_LABEL, OWNER_KEY);
const GUEST_PUB = GUEST_KEY;

interface Started {
  readonly bridgeId: string;
  readonly ownerToken: string;
  readonly code: string;
  readonly sessionId: string;
}

async function startCode(maxViews = 2, remoteAddress = '127.0.0.1'): Promise<Started> {
  const { bridgeId, ownerToken } = await createBridge(ctx, 86_400, maxViews);
  const res = await ctx.app.inject({
    method: 'POST',
    url: `/api/bridges/${bridgeId}/connect-codes`,
    headers: { authorization: `Bearer ${ownerToken}` },
    payload: { ownerKeyHash: COMMITMENT },
    remoteAddress,
  });
  expect(res.statusCode).toBe(201);
  const { code, sessionId } = res.json<{ code: string; sessionId: string }>();
  return { bridgeId, ownerToken, code, sessionId };
}

/** Types the code and, when it was right, sends the device's key (the two steps of joining); answers as the first. */
async function join(code: string, publicKey: string = GUEST_PUB, extra: Record<string, string> = {}, remoteAddress = '127.0.0.1'): Promise<LightMyRequestResponse> {
  const typed = await typeCode(code, remoteAddress);
  if (typed.statusCode === 201) {
    const { sessionId, pollToken } = typed.json<{ sessionId: string; pollToken: string }>();
    await sendKey(sessionId, pollToken, publicKey, extra, remoteAddress);
  }
  return typed;
}

const typeCode = (code: string, remoteAddress = '127.0.0.1'): Promise<LightMyRequestResponse> => ctx.app.inject({ method: 'POST', url: '/api/connect', payload: { code }, remoteAddress });

const sendKey = (sessionId: string, pollToken: string, publicKey: string = GUEST_PUB, extra: Record<string, string> = {}, remoteAddress = '127.0.0.1'): Promise<LightMyRequestResponse> =>
  ctx.app.inject({ method: 'POST', url: `/api/connect/${sessionId}/key`, headers: { authorization: `Bearer ${pollToken}` }, payload: { publicKey, ...extra }, remoteAddress });

const reveal = (started: Started, ownerPublicKey: string = OWNER_KEY): Promise<LightMyRequestResponse> =>
  ctx.app.inject({ method: 'POST', url: `/api/bridges/${started.bridgeId}/connect-codes/${started.sessionId}/reveal`, headers: { authorization: `Bearer ${started.ownerToken}` }, payload: { ownerPublicKey } });

const complete = (started: Started, wrappedKey: string = WRAPPED_KEY): Promise<LightMyRequestResponse> =>
  ctx.app.inject({ method: 'POST', url: `/api/bridges/${started.bridgeId}/connect-codes/${started.sessionId}/key`, headers: { authorization: `Bearer ${started.ownerToken}` }, payload: { wrappedKey } });

const poll = (sessionId: string, pollToken: string): Promise<LightMyRequestResponse> => ctx.app.inject({ method: 'GET', url: `/api/connect/${sessionId}`, headers: { authorization: `Bearer ${pollToken}` } });

describe('connect codes', () => {
  it('generates six-letter codes from the safe alphabet', () => {
    for (let i = 0; i < 50; i += 1) {
      expect(randomConnectCode()).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/);
    }
    expect(normalizeConnectCode('abc-def')).toBe('ABCDEF');
    expect(normalizeConnectCode(' A B C D E F ')).toBe('ABCDEF');
    expect(normalizeConnectCode('ABCDE')).toBeNull();
    expect(normalizeConnectCode('ABCDEI')).toBeNull();
  });

  it('commits first, shows the key after a device joined, and hands the wrapped key over exactly once', async () => {
    const started = await startCode();
    const { bridgeId, sessionId } = started;

    const joined = await join(`${started.code.slice(0, 3)}-${started.code.slice(3)}`);
    expect(joined.statusCode).toBe(201);
    const { pollToken, ...rest } = joined.json<{ sessionId: string; pollToken: string; ownerKeyHash: string }>();
    // the device gets the commitment, never the key itself at this point
    expect(rest).toEqual({ sessionId, ownerKeyHash: COMMITMENT });
    expect(JSON.stringify(rest)).not.toContain(OWNER_KEY);
    expect((await poll(sessionId, pollToken)).json()).toEqual({ status: 'waiting' });

    expect((await reveal(started)).statusCode).toBe(204);
    expect((await poll(sessionId, pollToken)).json()).toEqual({ status: 'revealed', ownerPublicKey: OWNER_KEY });

    expect((await complete(started)).statusCode).toBe(204);
    const ready = (await poll(sessionId, pollToken)).json<{ status: string; bridgeId: string; ownerPublicKey: string; wrappedKey: string; claimToken: string }>();
    expect(ready).toMatchObject({ status: 'ready', bridgeId, ownerPublicKey: OWNER_KEY, wrappedKey: WRAPPED_KEY });

    const asGuest = await ctx.app.inject({ method: 'GET', url: `/api/bridges/${bridgeId}`, headers: { authorization: `Bearer ${ready.claimToken}` } });
    expect(asGuest.json()).toMatchObject({ role: 'guest', views: 1 });
    expect((await poll(sessionId, pollToken)).statusCode).toBe(404);
  });

  it('refuses a key that is not the one committed to, a second reveal, and a hand-over before the key is shown', async () => {
    const started = await startCode();
    // nothing to show a key to yet
    expect((await reveal(started)).statusCode).toBe(400);
    const joined = await join(started.code);
    const { pollToken } = joined.json<{ pollToken: string }>();
    // a hand-over needs the key shown first: the commitment is what lets the other device trust the emoji
    expect((await complete(started)).statusCode).toBe(400);
    const other = exchangeValue(67, [3, 1, 4, 7]);
    expect(other).not.toBe(OWNER_KEY);
    const wrong = await reveal(started, other);
    expect(wrong.statusCode).toBe(400);
    expect(wrong.json<{ message: string }>().message).toMatch(/does not match/);
    expect((await poll(started.sessionId, pollToken)).json()).toEqual({ status: 'waiting' });
    expect((await reveal(started)).statusCode).toBe(204);
    expect((await reveal(started)).statusCode).toBe(409);
    expect((await complete(started)).statusCode).toBe(204);
    expect((await complete(started)).statusCode).toBe(409);
  });

  it('lets only the owner of the bridge show the key or hand it over', async () => {
    const started = await startCode();
    await join(started.code);
    const stranger = await createBridge(ctx);
    const reveals = await ctx.app.inject({ method: 'POST', url: `/api/bridges/${started.bridgeId}/connect-codes/${started.sessionId}/reveal`, headers: { authorization: `Bearer ${stranger.ownerToken}` }, payload: { ownerPublicKey: OWNER_KEY } });
    expect(reveals.statusCode).toBe(403);
    const foreign = await ctx.app.inject({ method: 'POST', url: `/api/bridges/${stranger.bridgeId}/connect-codes/${started.sessionId}/reveal`, headers: { authorization: `Bearer ${stranger.ownerToken}` }, payload: { ownerPublicKey: OWNER_KEY } });
    expect(foreign.statusCode).toBe(404);
    expect((await ctx.store.getSession(started.sessionId))?.status).toBe('waiting');
  });

  it('tells the owner nothing until the device that typed the code sends its key, and takes that key once', async () => {
    const events: BridgeEvent[] = [];
    const started = await startCode();
    ctx.app.service.events.subscribe(started.bridgeId, (event) => events.push(event));
    const typed = await typeCode(started.code);
    expect(typed.statusCode).toBe(201);
    const { sessionId, pollToken, ownerKeyHash } = typed.json<{ sessionId: string; pollToken: string; ownerKeyHash: string }>();
    expect(ownerKeyHash).toHaveLength(43);
    expect(events).toEqual([]);
    // the owner cannot show its key to a device that has not sent one
    expect((await reveal(started)).statusCode).toBe(400);
    // another device cannot take the code meanwhile, nor send a key for the session
    expect((await typeCode(started.code)).statusCode).toBe(404);
    expect((await sendKey(sessionId, 'wrong-token-wrong-token-wrong-token-12345')).statusCode).toBe(403);
    expect((await sendKey(sessionId, pollToken)).statusCode).toBe(204);
    expect(events).toMatchObject([{ type: 'connect-request', sessionId, guestPublicKey: GUEST_PUB }]);
    expect((await sendKey(sessionId, pollToken)).statusCode).toBe(409);
    expect((await sendKey(sessionId, pollToken, 'short')).statusCode).toBeGreaterThanOrEqual(400);
  });

  it('tells the owner whether the device that typed the code is on its network', async () => {
    const events: BridgeEvent[] = [];
    const home = await startCode(3, '203.0.113.7');
    ctx.app.service.events.subscribe(home.bridgeId, (event) => events.push(event));
    expect((await join(home.code, GUEST_PUB, { device: 'iPhone · Safari' }, '203.0.113.7')).statusCode).toBe(201);
    expect(events).toMatchObject([{ type: 'connect-request', sessionId: home.sessionId, device: 'iPhone · Safari', sameNetwork: true }]);

    const away = await startCode(3, '203.0.113.7');
    ctx.app.service.events.subscribe(away.bridgeId, (event) => events.push(event));
    expect((await join(away.code, GUEST_PUB, { device: 'iPhone · Safari' }, '198.51.100.20')).statusCode).toBe(201);
    expect(events.at(-1)).toMatchObject({ type: 'connect-request', sessionId: away.sessionId, sameNetwork: false });
    // only the verdict is kept, not the addresses
    expect(JSON.stringify(ctx.store.getSession(away.sessionId))).not.toContain('198.51.100.20');
  });

  it('rejects wrong, used and expired codes', async () => {
    const { code } = await startCode();
    expect((await join('AAA-AAA')).statusCode).toBe(404);
    expect((await join('bad')).statusCode).toBe(404);
    expect((await join(code)).statusCode).toBe(201);
    // the same code cannot be joined twice
    expect((await join(code)).statusCode).toBe(404);

    const second = await startCode();
    ctx.advance(61_000);
    expect((await join(second.code)).statusCode).toBe(404);
  });

  it('refuses to start a code when no views are left', async () => {
    const { bridgeId, ownerToken } = await createBridge(ctx, 86_400, 1);
    await ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/claims` });
    const res = await ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/connect-codes`, headers: { authorization: `Bearer ${ownerToken}` }, payload: { ownerKeyHash: COMMITMENT } });
    expect(res.statusCode).toBe(410);
    expect(res.json<{ error: string }>().error).toBe('view_limit');
  });

  it('refuses commitments, keys and wrapped keys that cannot be real, and old-format keys', async () => {
    const started = await startCode();
    const { bridgeId, ownerToken } = started;
    const commit = (value: string): Promise<LightMyRequestResponse> =>
      ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/connect-codes`, headers: { authorization: `Bearer ${ownerToken}` }, payload: { ownerKeyHash: value } });
    for (const value of ['', '***', 'QUJD', `${COMMITMENT}A`, COMMITMENT.slice(0, -1), `${COMMITMENT.slice(0, -1)}B`, OWNER_KEY]) {
      expect((await commit(value)).statusCode, value.slice(0, 12)).toBe(400);
    }
    // the old shape of this request, with the key itself, is refused
    const old = await ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/connect-codes`, headers: { authorization: `Bearer ${ownerToken}` }, payload: { ownerPublicKey: OWNER_KEY } });
    expect(old.statusCode).toBe(400);
    expect((await commit(COMMITMENT)).statusCode).toBe(201);

    const typedSession = (await typeCode(started.code)).json<{ sessionId: string; pollToken: string }>();
    const lastBits = (value: string): string => `${value.slice(0, -1)}B`; // the unused bits of the last character are not zero
    for (const value of [
      OWNER_KEY, // an owner key where a guest key belongs
      exchangeValue(65, [4]),
      exchangeValue(1251, [2, 1, 4]), // an old version
      exchangeValue(1251, [3, 2, 4]), // an unknown suite
      exchangeValue(1251, [3, 1, 3]), // a compressed point
      exchangeValue(1250, [3, 1, 4]), // one byte short
      exchangeValue(1252, [3, 1, 4]), // one byte long
      `${GUEST_PUB.slice(0, -1)}=`, // base64 padding, which base64url does not have
      `${GUEST_PUB}AAAA`, // past the schema ceiling
    ]) {
      expect((await sendKey(typedSession.sessionId, typedSession.pollToken, value)).statusCode, value.slice(0, 12)).toBe(400);
    }
    // none of the refused tries spent a view, and the right key is still taken
    expect((await sendKey(typedSession.sessionId, typedSession.pollToken)).statusCode).toBe(204);

    for (const value of [
      exchangeValue(65, [4]), // the old P-256-only key
      exchangeValue(66, [2, 4]), // the key of version 2
      exchangeValue(67, [2, 1, 4]), // an old version
      exchangeValue(67, [4, 1, 4]), // an unknown version
      exchangeValue(67, [3, 2, 4]), // an unknown suite
      exchangeValue(67, [3, 1, 2]), // a compressed point
      exchangeValue(68, [3, 1, 4]), // one byte long
      exchangeValue(1251, [3, 1, 4]), // a guest key where an owner key belongs
      `${OWNER_KEY}=`,
      '',
    ]) {
      expect((await reveal(started, value)).statusCode, value.slice(0, 12)).toBe(400);
    }
    expect((await reveal(started)).statusCode).toBe(204);
    for (const value of [exchangeValue(60), exchangeValue(1149), exchangeValue(1150, [2, 1]), exchangeValue(1150, [3, 2]), lastBits(WRAPPED_KEY), `${WRAPPED_KEY}AAAA`, 'QUJD']) {
      expect((await complete(started, value)).statusCode, value.slice(0, 12)).toBe(400);
    }
    expect((await complete(started)).statusCode).toBe(204);
  });

  it('guards the session: a foreign bridge, a stranger polling, a missing session', async () => {
    const started = await startCode();
    const other = await createBridge(ctx);
    const foreign = await ctx.app.inject({ method: 'POST', url: `/api/bridges/${other.bridgeId}/connect-codes/${started.sessionId}/key`, headers: { authorization: `Bearer ${other.ownerToken}` }, payload: { wrappedKey: WRAPPED_KEY } });
    expect(foreign.statusCode).toBe(404);
    // before anybody joined there is nothing to poll
    expect((await poll(started.sessionId, 'whatever')).statusCode).toBe(404);
    await join(started.code);
    expect((await poll(started.sessionId, 'wrong')).statusCode).toBe(403);
    expect((await poll('nope', 'wrong')).statusCode).toBe(404);
  });

  it('sweeps stale sessions', async () => {
    const { sessionId } = await startCode();
    ctx.advance(11 * 60 * 1000);
    await ctx.app.service.sweep();
    expect(await ctx.store.getSession(sessionId)).toBeUndefined();
  });

  it('remembers what the joining device calls itself, for the owner to confirm', async () => {
    const named = await startCode();
    expect((await join(named.code, GUEST_PUB, { device: 'iPhone · Safari' })).statusCode).toBe(201);
    expect((await ctx.store.getSession(named.sessionId))?.guestDevice).toBe('iPhone · Safari');
    const anonymous = await startCode();
    await join(anonymous.code);
    expect((await ctx.store.getSession(anonymous.sessionId))?.guestDevice).toBe('Another device');
    const long = (await typeCode((await startCode()).code)).json<{ sessionId: string; pollToken: string }>();
    expect((await sendKey(long.sessionId, long.pollToken, GUEST_PUB, { device: 'x'.repeat(81) })).statusCode).toBe(400);
    const marks = await startCode();
    await join(marks.code, GUEST_PUB, { device: 'Mac\u202E · \u200BSafari<b>' });
    expect((await ctx.store.getSession(marks.sessionId))?.guestDevice).toBe('Mac · Safarib');
  });

  it('spends the view when the owner hands the key over, not when a device types the code', async () => {
    const started = await startCode(1);
    const { bridgeId, ownerToken, code, sessionId } = started;
    const views = async (): Promise<number> => (await ctx.app.inject({ method: 'GET', url: `/api/bridges/${bridgeId}`, headers: { authorization: `Bearer ${ownerToken}` } })).json<{ views: number }>().views;
    const joined = await join(code);
    expect(joined.statusCode).toBe(201);
    const { pollToken } = joined.json<{ pollToken: string }>();
    // the owner says "not me": nothing was spent, and the device never gets a claim token
    expect(await views()).toBe(0);
    expect(await ctx.app.service.pollConnect(sessionId, pollToken)).toEqual({ status: 'waiting' });
    // the real device can still come in with a fresh code
    const second = await ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/connect-codes`, headers: { authorization: `Bearer ${ownerToken}` }, payload: { ownerKeyHash: COMMITMENT } });
    const next = { ...started, ...second.json<{ code: string; sessionId: string }>() };
    expect((await join(next.code)).statusCode).toBe(201);
    expect((await reveal(next)).statusCode).toBe(204);
    expect((await complete(next)).statusCode).toBe(204);
    expect(await views()).toBe(1);
    // a key cannot be handed over twice for one session
    expect((await complete(next)).statusCode).toBe(409);
    expect(await views()).toBe(1);
    // the last view is gone: the first device's session cannot be completed any more
    expect((await reveal(started)).statusCode).toBe(204);
    expect((await complete(started)).statusCode).toBe(410);
  });
});

describe('wrong codes', () => {
  const wrong = async (address: string): Promise<string> => {
    try {
      await ctx.app.service.joinWithCode('AAAAAA', address);
      return 'joined';
    } catch (error) {
      return error instanceof Error && 'code' in error ? String(error.code) : 'other';
    }
  };

  it('asks one address to wait after a few wrong codes and leaves the others alone', async () => {
    const live = await startCode();
    for (let i = 0; i < GUESSES_PER_ADDRESS; i += 1) expect(await wrong('203.0.113.1')).toBe('code_invalid');
    expect(await wrong('203.0.113.1')).toBe('rate_limited');
    // even the right code waits for that address ...
    await expect(ctx.app.service.joinWithCode(live.code, '203.0.113.1')).rejects.toThrow(/Too many wrong codes/);
    // ... and answers everybody else
    expect((await ctx.app.service.joinWithCode(live.code, '203.0.113.2')).sessionId).toBe(live.sessionId);
    ctx.advance(61_000);
    expect(await wrong('203.0.113.1')).toBe('code_invalid');
  });

  it('counts only the codes a guess could still hit: one whose time ended is not open', async () => {
    await startCode();
    expect(await ctx.store.openCodes(ctx.now.getTime())).toBe(1);
    ctx.advance(61_000);
    expect(await ctx.store.openCodes(ctx.now.getTime())).toBe(0);
  });

  it('stops answering everybody when the whole server has had too many, however many addresses sent them, and recovers', async () => {
    const live = await startCode();
    // one live code: the ceiling is at its highest
    const limit = guessCeiling(1);
    expect(limit).toBe(GUESS_CEILING);
    for (let i = 0; i < limit; i += 1) expect(await wrong(`10.${String(i >> 8)}.${String((i >> 4) & 15)}.${String(i % 16)}`)).toBe('code_invalid');
    expect(await wrong('203.0.113.9')).toBe('rate_limited');
    await expect(ctx.app.service.joinWithCode(live.code, '203.0.113.10')).rejects.toThrow(/Too many wrong codes/);
    ctx.advance(61_000);
    const next = await startCode();
    expect((await ctx.app.service.joinWithCode(next.code, '203.0.113.9')).sessionId).toBe(next.sessionId);
  });

  it('allows fewer tries the more codes are live, within bounds', () => {
    expect(guessCeiling(0)).toBe(GUESS_CEILING);
    expect(guessCeiling(150)).toBe(GUESS_CEILING);
    expect(guessCeiling(1000)).toBe(300);
    expect(guessCeiling(10_000)).toBe(GUESS_FLOOR);
    expect(guessCeiling(1_000_000)).toBe(GUESS_FLOOR);
    // tries × live codes stays near the budget wherever the bounds do not bite
    for (const live of [200, 500, 1000, 2000]) expect(guessCeiling(live) * live).toBeLessThanOrEqual(300_000);
  });
});
