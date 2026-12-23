// SPDX-License-Identifier: AGPL-3.0-only
import type { LightMyRequestResponse } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { loadConfig } from '../src/config.js';
import { ApiError } from '../src/errors.js';
import { NearbyHub, OFFER_TTL_MS, OFFERS_PER_DEVICE, NEARBY_MAX_DEVICES, ROOM_MAX, roomOf, type NearbyBridges, type NearbyEvent } from '../src/nearby.js';
import { deviceLabel } from '../src/deviceLabel.js';
import { keyCommitment, NEARBY_COMMIT_LABEL } from '../src/exchangeKeys.js';
import { createBridge, exchangeValue, GUEST_KEY, makeApp, OWNER_KEY, WRAPPED_KEY, type TestContext } from './helpers.js';

const KEY_A = OWNER_KEY;
const KEY_B = GUEST_KEY;
const HASH_A = keyCommitment(NEARBY_COMMIT_LABEL, KEY_A);

describe('rooms', () => {
  it('group IPv4 by address and IPv6 by its /64 prefix, and never keep the address', () => {
    expect(roomOf('203.0.113.5')).toBe(roomOf('203.0.113.5'));
    expect(roomOf('203.0.113.5')).not.toBe(roomOf('203.0.113.6'));
    expect(roomOf('::ffff:203.0.113.5')).toBe(roomOf('203.0.113.5'));
    expect(roomOf('2001:db8:1:2::1')).toBe(roomOf('2001:0db8:0001:0002:aaaa:bbbb:cccc:dddd'));
    expect(roomOf('2001:db8:1:2::1')).not.toBe(roomOf('2001:db8:1:3::1'));
    expect(roomOf('2001:db8::1')).toBe(roomOf('2001:db8:0:0:1:2:3:4'));
    expect(roomOf('203.0.113.5')).not.toContain('203');
  });

  it('keeps device labels short and plain', () => {
    expect(deviceLabel('iPhone · Safari')).toBe('iPhone · Safari');
    expect(deviceLabel('<script>alert(1)</script>')).toBe('scriptalert(1)script');
    expect(deviceLabel('x'.repeat(100))).toHaveLength(40);
    expect(deviceLabel(undefined)).toBeNull();
    expect(deviceLabel('   ')).toBeNull();
  });
});

/** A hub over a pretend bridge store, with each device's events collected. */
function hubWith(bridges: Partial<NearbyBridges> = {}): {
  hub: NearbyHub;
  join: (ip?: string, name?: string) => { id: string; token: string; events: NearbyEvent[]; last: <T extends NearbyEvent['type']>(type: T) => Extract<NearbyEvent, { type: T }> };
  advance: (ms: number) => void;
  claims: string[];
} {
  let now = 1_000_000;
  const claims: string[] = [];
  const hub = new NearbyHub(
    {
      ownerBridge: bridges.ownerBridge ?? ((_id, token) => {
        if (token !== 'owner') return Promise.reject(new ApiError('forbidden', 'Only the bridge owner can do this.'));
        return Promise.resolve({ mode: 'chat', viewsLeft: 1 } as const);
      }),
      claimFor: bridges.claimFor ?? ((id) => {
        claims.push(id);
        return Promise.resolve('claim-token');
      }),
    },
    () => now,
  );
  return {
    hub,
    claims,
    advance: (ms) => {
      now += ms;
    },
    join: (ip = '203.0.113.5', name) => {
      const events: NearbyEvent[] = [];
      const id = hub.join(ip, 'iPhone · Safari', name, (event) => events.push(event));
      const hello = events.find((e) => e.type === 'hello');
      if (hello?.type !== 'hello') throw new Error('no hello');
      return {
        id,
        token: hello.token,
        events,
        last: <T extends NearbyEvent['type']>(type: T) => {
          const found = [...events].reverse().find((e) => e.type === type);
          if (!found) throw new Error(`no ${type} event`);
          return found as Extract<NearbyEvent, { type: T }>;
        },
      };
    },
  };
}

describe('nearby hub', () => {
  it('lets devices on one network see each other under made-up names, and nobody else', () => {
    const { join } = hubWith();
    const phone = join();
    expect(phone.last('hello').me).toMatchObject({ id: phone.id, device: 'iPhone · Safari' });
    expect(phone.last('hello').me.name).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
    expect(phone.last('peers').peers).toEqual([]);
    const laptop = join();
    expect(phone.last('peers').peers.map((p) => p.id)).toEqual([laptop.id]);
    expect(laptop.last('peers').peers.map((p) => p.id)).toEqual([phone.id]);
    const elsewhere = join('198.51.100.7');
    expect(elsewhere.last('peers').peers).toEqual([]);
    expect(phone.last('peers').peers).toHaveLength(1);
    expect(phone.last('hello').me.name).not.toBe(laptop.last('hello').me.name);
  });

  it('keeps a name the page asks for when it is one of ours and free', () => {
    const { join } = hubWith();
    const first = join('203.0.113.5', 'Teal Otter');
    expect(first.last('hello').me.name).toBe('Teal Otter');
    expect(join('203.0.113.5', 'Teal Otter').last('hello').me.name).not.toBe('Teal Otter');
    expect(join('203.0.113.5', 'Evil Name').last('hello').me.name).not.toBe('Evil Name');
  });

  it('hands a bridge over: offer, answer, reveal, accept, key — and the server only relays', async () => {
    const { hub, join, claims } = hubWith();
    const owner = join();
    const guest = join();
    const { offerId } = await hub.offer(owner.token, { to: guest.id, bridgeId: 'b1', ownerToken: 'owner', ownerKeyHash: HASH_A });
    const offer = guest.last('offer');
    expect(offer).toMatchObject({ offerId, ownerKeyHash: HASH_A, mode: 'chat', from: { id: owner.id } });
    expect(offer).not.toHaveProperty('ownerPublicKey');
    hub.answer(guest.token, offerId, KEY_B);
    expect(owner.last('answer')).toEqual({ type: 'answer', offerId, guestPublicKey: KEY_B });
    expect(guest.events.some((event) => event.type === 'reveal')).toBe(false);
    hub.reveal(owner.token, offerId, KEY_A);
    expect(guest.last('reveal')).toEqual({ type: 'reveal', offerId, ownerPublicKey: KEY_A });
    hub.accept(guest.token, offerId);
    expect(owner.last('accepted')).toEqual({ type: 'accepted', offerId });
    await hub.deliver(owner.token, offerId, { ownerToken: 'owner', wrappedKey: WRAPPED_KEY });
    expect(guest.last('ready')).toEqual({ type: 'ready', offerId, bridgeId: 'b1', wrappedKey: WRAPPED_KEY, claimToken: 'claim-token' });
    expect(claims).toEqual(['b1']);
    expect(hub.stats()).toEqual({ devices: 2, offers: 0 });
  });

  it('keeps every step to the right device, in the right order', async () => {
    const { hub, join } = hubWith();
    const owner = join();
    const guest = join();
    const stranger = join('198.51.100.7');
    const third = join();
    await expect(hub.offer(owner.token, { to: stranger.id, bridgeId: 'b1', ownerToken: 'owner', ownerKeyHash: HASH_A })).rejects.toThrow(/no longer nearby/);
    await expect(hub.offer(owner.token, { to: owner.id, bridgeId: 'b1', ownerToken: 'owner', ownerKeyHash: HASH_A })).rejects.toThrow(/no longer nearby/);
    await expect(hub.offer(owner.token, { to: guest.id, bridgeId: 'b1', ownerToken: 'wrong', ownerKeyHash: HASH_A })).rejects.toThrow(/owner/);
    await expect(hub.offer(owner.token, { to: guest.id, bridgeId: 'b1', ownerToken: 'owner', ownerKeyHash: 'not base64!' })).rejects.toThrow(/valid key commitment/);
    await expect(hub.offer(owner.token, { to: guest.id, bridgeId: 1, ownerToken: 'owner', ownerKeyHash: HASH_A })).rejects.toThrow(/required/);
    await expect(hub.offer(undefined, { to: guest.id, bridgeId: 'b1', ownerToken: 'owner', ownerKeyHash: HASH_A })).rejects.toThrow(/token is required/);
    await expect(hub.offer('nobody', { to: guest.id, bridgeId: 'b1', ownerToken: 'owner', ownerKeyHash: HASH_A })).rejects.toThrow(/no longer nearby/);
    const { offerId } = await hub.offer(owner.token, { to: guest.id, bridgeId: 'b1', ownerToken: 'owner', ownerKeyHash: HASH_A });
    expect(() => { hub.answer(third.token, offerId, KEY_B); }).toThrow(/not for this device/);
    expect(() => { hub.accept(guest.token, offerId); }).toThrow(/Compare the emoji/);
    expect(() => { hub.reveal(owner.token, offerId, KEY_A); }).toThrow(/not answered/);
    expect(() => { hub.answer(guest.token, offerId, ''); }).toThrow(/valid public key/);
    hub.answer(guest.token, offerId, KEY_B);
    expect(() => { hub.answer(guest.token, offerId, KEY_B); }).toThrow(/already answered/);
    expect(() => { hub.accept(guest.token, offerId); }).toThrow(/Compare the emoji/);
    expect(() => { hub.reveal(guest.token, offerId, KEY_A); }).toThrow(/Only the device/);
    expect(() => { hub.reveal(third.token, offerId, KEY_A); }).toThrow(/Only the device/);
    hub.reveal(owner.token, offerId, KEY_A);
    expect(() => { hub.reveal(owner.token, offerId, KEY_A); }).toThrow(/not answered/);
    await expect(hub.deliver(owner.token, offerId, { ownerToken: 'owner', wrappedKey: WRAPPED_KEY })).rejects.toThrow(/not accepted/);
    expect(() => { hub.accept(owner.token, offerId); }).toThrow(/not for this device/);
    hub.accept(guest.token, offerId);
    await expect(hub.deliver(guest.token, offerId, { ownerToken: 'owner', wrappedKey: WRAPPED_KEY })).rejects.toThrow(/Only the device/);
    await expect(hub.deliver(owner.token, offerId, { ownerToken: 'owner', wrappedKey: 'x y' })).rejects.toThrow(/valid wrapped key/);
    await expect(hub.deliver(owner.token, offerId, { wrappedKey: WRAPPED_KEY })).rejects.toThrow(/ownerToken/);
    expect(() => { hub.decline(third.token, offerId); }).toThrow(/not for this device/);
    expect(() => { hub.answer(guest.token, 'missing', KEY_B); }).toThrow(/no longer open/);
  });

  it('refuses keys that cannot be real, and keeps an offer open after a refused answer', async () => {
    const { hub, join } = hubWith();
    const owner = join();
    const guest = join();
    const lastBits = (value: string): string => `${value.slice(0, -1)}B`;
    for (const value of [KEY_A, exchangeValue(31), exchangeValue(33), `${HASH_A.slice(0, -1)}B`, '', 5]) {
      await expect(hub.offer(owner.token, { to: guest.id, bridgeId: 'b1', ownerToken: 'owner', ownerKeyHash: value }), String(value).slice(0, 12)).rejects.toThrow(/valid key commitment/);
    }
    const { offerId } = await hub.offer(owner.token, { to: guest.id, bridgeId: 'b1', ownerToken: 'owner', ownerKeyHash: HASH_A });
    for (const value of [KEY_A, exchangeValue(65, [4]), exchangeValue(1251, [2, 1, 4]), exchangeValue(1251, [3, 1, 3]), `${KEY_B.slice(0, -1)}=`, 42]) {
      expect(() => { hub.answer(guest.token, offerId, value); }, String(value).slice(0, 12)).toThrow(/valid public key/);
    }
    hub.answer(guest.token, offerId, KEY_B);
    // one offer takes one answer: a second one, even a good one, is refused and the first stands
    expect(() => { hub.answer(guest.token, offerId, GUEST_KEY.replace(/.$/, 'A')); }).toThrow(/already answered/);
    hub.reveal(owner.token, offerId, KEY_A);
    hub.accept(guest.token, offerId);
    for (const value of [exchangeValue(60), exchangeValue(1149), exchangeValue(1150, [2, 1]), lastBits(WRAPPED_KEY), 7]) {
      await expect(hub.deliver(owner.token, offerId, { ownerToken: 'owner', wrappedKey: value }), String(value).slice(0, 12)).rejects.toThrow(/valid wrapped key/);
    }
    await hub.deliver(owner.token, offerId, { ownerToken: 'owner', wrappedKey: WRAPPED_KEY });
  });

  it('binds the owner to the key it committed to: any other key is refused at the reveal, and the device never sees it', async () => {
    const { hub, join } = hubWith();
    const owner = join();
    const guest = join();
    // the substitution the commitment exists for: a server (or anyone) swaps in another valid owner key
    const other = OWNER_KEY.replace(/.$/, OWNER_KEY.endsWith('A') ? 'B' : 'A');
    expect(other).not.toBe(OWNER_KEY);
    const { offerId } = await hub.offer(owner.token, { to: guest.id, bridgeId: 'b1', ownerToken: 'owner', ownerKeyHash: HASH_A });
    hub.answer(guest.token, offerId, KEY_B);
    expect(() => { hub.reveal(owner.token, offerId, other); }).toThrow(/does not match/);
    for (const value of [exchangeValue(65, [4]), exchangeValue(67, [2, 1, 4]), '', 9]) {
      expect(() => { hub.reveal(owner.token, offerId, value); }, String(value).slice(0, 12)).toThrow(/valid public key/);
    }
    expect(guest.events.some((event) => event.type === 'reveal')).toBe(false);
    expect(() => { hub.accept(guest.token, offerId); }).toThrow(/Compare the emoji/);
    hub.reveal(owner.token, offerId, KEY_A);
    expect(guest.last('reveal').ownerPublicKey).toBe(KEY_A);
  });

  it('closes offers on both sides: declined, cancelled, replaced, gone, expired', async () => {
    const { hub, join, advance } = hubWith();
    const owner = join();
    const guest = join();
    const offer = async (): Promise<string> => (await hub.offer(owner.token, { to: guest.id, bridgeId: 'b1', ownerToken: 'owner', ownerKeyHash: HASH_A })).offerId;

    const declined = await offer();
    hub.decline(guest.token, declined);
    expect(owner.last('closed')).toEqual({ type: 'closed', offerId: declined, reason: 'declined' });
    expect(guest.last('closed').reason).toBe('declined');
    hub.decline(guest.token, declined); // already gone: nothing happens

    const cancelled = await offer();
    hub.decline(owner.token, cancelled);
    expect(guest.last('closed')).toEqual({ type: 'closed', offerId: cancelled, reason: 'cancelled' });

    const first = await offer();
    const second = await offer();
    expect(guest.last('closed')).toEqual({ type: 'closed', offerId: first, reason: 'cancelled' });

    advance(OFFER_TTL_MS + 1);
    expect(() => { hub.answer(guest.token, second, KEY_B); }).toThrow(/no longer open/);
    expect(guest.last('closed')).toEqual({ type: 'closed', offerId: second, reason: 'expired' });

    const swept = await offer();
    advance(OFFER_TTL_MS + 1);
    hub.sweep();
    expect(owner.last('closed')).toEqual({ type: 'closed', offerId: swept, reason: 'expired' });

    const left = await offer();
    hub.leave(guest.id);
    expect(owner.last('closed')).toEqual({ type: 'closed', offerId: left, reason: 'gone' });
    expect(owner.last('peers').peers).toEqual([]);
    hub.leave(guest.id);
    expect(hub.stats()).toEqual({ devices: 1, offers: 0 });
  });

  it('limits offers per device, devices per network, and what a full bridge can hand out', async () => {
    const { hub, join } = hubWith({ ownerBridge: () => Promise.resolve({ mode: 'secret', viewsLeft: 0 } as const) });
    const owner = join();
    const guest = join();
    await expect(hub.offer(owner.token, { to: guest.id, bridgeId: 'b1', ownerToken: 'owner', ownerKeyHash: HASH_A })).rejects.toThrow(/No views left/);

    const busy = hubWith();
    const sender = busy.join();
    const targets = Array.from({ length: OFFERS_PER_DEVICE + 1 }, () => busy.join());
    for (const target of targets.slice(0, OFFERS_PER_DEVICE)) await busy.hub.offer(sender.token, { to: target.id, bridgeId: 'b1', ownerToken: 'owner', ownerKeyHash: HASH_A });
    await expect(busy.hub.offer(sender.token, { to: targets[OFFERS_PER_DEVICE]?.id, bridgeId: 'b1', ownerToken: 'owner', ownerKeyHash: HASH_A })).rejects.toThrow(/Wait for the other offers/);

    const crowded = hubWith();
    for (let i = 0; i < ROOM_MAX; i += 1) crowded.join();
    expect(() => crowded.join()).toThrow(/Too many devices/);
    expect(() => crowded.join('198.51.100.9')).not.toThrow();
  });

  it('holds a bounded number of devices over all networks', () => {
    const { join } = hubWith();
    for (let i = 0; i < NEARBY_MAX_DEVICES; i += 1) join(`10.${String(i >> 16)}.${String((i >> 8) & 255)}.${String(i & 255)}`);
    expect(() => join('192.0.2.1')).toThrow(/very busy/);
  });

  it('closes the offer when the bridge has no view left by the time the key arrives', async () => {
    const { hub, join } = hubWith({
      claimFor: () => {
        throw new ApiError('view_limit', 'All available views for this bridge have been used.');
      },
    });
    const owner = join();
    const guest = join();
    const { offerId } = await hub.offer(owner.token, { to: guest.id, bridgeId: 'b1', ownerToken: 'owner', ownerKeyHash: HASH_A });
    hub.answer(guest.token, offerId, KEY_B);
    hub.reveal(owner.token, offerId, KEY_A);
    hub.accept(guest.token, offerId);
    await expect(hub.deliver(owner.token, offerId, { ownerToken: 'owner', wrappedKey: WRAPPED_KEY })).rejects.toThrow(/views/);
    expect(guest.last('closed')).toEqual({ type: 'closed', offerId, reason: 'view_limit' });
  });
});

// ---------------------------------------------------------------- over HTTP

interface Stream {
  next: <T extends NearbyEvent['type'] | 'full'>(type: T) => Promise<T extends NearbyEvent['type'] ? Extract<NearbyEvent, { type: T }> : { message: string }>;
  close: () => void;
}

async function openStream(base: string, query: string, headers: Record<string, string> = {}): Promise<Stream> {
  const controller = new AbortController();
  const response = await fetch(`${base}/api/nearby?${query}`, { headers, signal: controller.signal });
  expect(response.headers.get('content-type')).toContain('text/event-stream');
  const reader = response.body?.getReader();
  if (!reader) throw new Error('no body');
  const decoder = new TextDecoder();
  let buffer = '';
  const queue: { type: string; data: unknown }[] = [];
  const pump = async (): Promise<void> => {
    const { value, done } = await reader.read();
    if (done) throw new Error('stream ended');
    buffer += decoder.decode(value);
    let cut = buffer.indexOf('\n\n');
    while (cut !== -1) {
      const block = buffer.slice(0, cut);
      buffer = buffer.slice(cut + 2);
      const type = /^event: (.+)$/m.exec(block)?.[1];
      const data = /^data: (.+)$/m.exec(block)?.[1];
      if (type !== undefined && data !== undefined) queue.push({ type, data: JSON.parse(data) });
      cut = buffer.indexOf('\n\n');
    }
  };
  return {
    next: async (type) => {
      for (;;) {
        const index = queue.findIndex((event) => event.type === type);
        if (index !== -1) return queue.splice(index, 1)[0]?.data as never;
        await pump();
      }
    },
    close: () => {
      controller.abort();
    },
  };
}

describe('nearby over HTTP', () => {
  let ctx: TestContext;
  let base: string;

  beforeEach(async () => {
    ctx = await makeApp();
    base = await ctx.app.listen({ port: 0, host: '127.0.0.1' });
  });

  afterEach(async () => {
    await ctx.app.close();
  });

  it('hands a bridge from one page to another on the same network; the new device can open it', async () => {
    const owner = await openStream(base, 'device=Mac%20%C2%B7%20Chrome');
    const guest = await openStream(base, 'device=iPhone%20%C2%B7%20Safari&name=Teal%20Otter');
    const ownerHello = await owner.next('hello');
    const guestHello = await guest.next('hello');
    expect(guestHello.me).toMatchObject({ name: 'Teal Otter', device: 'iPhone · Safari' });
    let peers = await owner.next('peers');
    while (peers.peers.length === 0) peers = await owner.next('peers');
    expect(peers.peers).toEqual([guestHello.me]);

    const { bridgeId, ownerToken } = await createBridge(ctx, 3600, 1, 'secret');
    const post = (url: string, token: string, payload?: object): Promise<LightMyRequestResponse> =>
      ctx.app.inject({ method: 'POST', url, headers: { authorization: `Bearer ${token}` }, ...(payload ? { payload } : {}) });

    const offered = await post('/api/nearby/offers', ownerHello.token, { to: guestHello.me.id, bridgeId, ownerToken, ownerKeyHash: HASH_A });
    expect(offered.statusCode).toBe(201);
    const { offerId } = offered.json<{ offerId: string }>();
    const offer = await guest.next('offer');
    expect(offer).toMatchObject({ offerId, mode: 'secret', ownerKeyHash: HASH_A, from: { id: ownerHello.me.id, device: 'Mac · Chrome' } });

    expect((await post(`/api/nearby/offers/${offerId}/answer`, guestHello.token, { guestPublicKey: KEY_B })).statusCode).toBe(204);
    expect(await owner.next('answer')).toMatchObject({ guestPublicKey: KEY_B });
    expect((await post(`/api/nearby/offers/${offerId}/accept`, guestHello.token)).statusCode).toBe(409);
    expect((await post(`/api/nearby/offers/${offerId}/reveal`, ownerHello.token, { ownerPublicKey: KEY_A })).statusCode).toBe(204);
    expect(await guest.next('reveal')).toEqual({ type: 'reveal', offerId, ownerPublicKey: KEY_A });
    expect((await post(`/api/nearby/offers/${offerId}/accept`, guestHello.token)).statusCode).toBe(204);
    await owner.next('accepted');
    expect((await post(`/api/nearby/offers/${offerId}/key`, ownerHello.token, { ownerToken, wrappedKey: WRAPPED_KEY })).statusCode).toBe(204);
    const ready = await guest.next('ready');
    expect(ready).toMatchObject({ bridgeId, wrappedKey: WRAPPED_KEY });

    const opened = await ctx.app.inject({ method: 'GET', url: `/api/bridges/${bridgeId}`, headers: { authorization: `Bearer ${ready.claimToken}` } });
    expect(opened.statusCode).toBe(200);
    expect(opened.json<{ role: string; views: number }>()).toMatchObject({ role: 'guest', views: 1 });

    // the guest leaves: the owner hears it
    guest.close();
    let after = await owner.next('peers');
    while (after.peers.length > 0) after = await owner.next('peers');
    expect(after.peers).toEqual([]);
    owner.close();
  });

  it('refuses bad requests and actions without a nearby token', async () => {
    const declined = await ctx.app.inject({ method: 'POST', url: '/api/nearby/offers/x/decline' });
    expect(declined.statusCode).toBe(401);
    const bad = await ctx.app.inject({ method: 'POST', url: '/api/nearby/offers', headers: { authorization: 'Bearer x' }, payload: { to: 'a' } });
    expect(bad.statusCode).toBe(400);
    const query = await ctx.app.inject({ method: 'GET', url: '/api/nearby?extra=1' });
    expect(query.statusCode).toBe(400);
    const conflict = await ctx.app.inject({ method: 'POST', url: '/api/nearby/offers/x/accept', headers: { authorization: 'Bearer nobody' } });
    expect(conflict.statusCode).toBe(403);
  });

  it('tells a page when its network is full', async () => {
    const streams = await Promise.all(Array.from({ length: ROOM_MAX }, () => openStream(base, 'device=x')));
    await Promise.all(streams.map((stream) => stream.next('hello')));
    const extra = await openStream(base, 'device=x');
    expect((await extra.next('full')).message).toMatch(/Too many devices/);
    for (const stream of streams) stream.close();
  });

  it('takes the app\'s push token from headers, never from the URL', async () => {
    const token = 'c'.repeat(64);
    const viaUrl = await ctx.app.inject({ method: 'GET', url: `/api/nearby?device=iPhone&push=${token}&pushEnv=sandbox` });
    expect(viaUrl.statusCode).toBe(400);
    // with the headers the presence falls asleep when the stream closes instead of leaving
    const app = await openStream(base, 'device=iPhone%20%C2%B7%20Bridge%20app', { 'x-push-token': token, 'x-push-env': 'sandbox' });
    await app.next('hello');
    app.close();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(ctx.app.nearby.stats().devices).toBe(1);
    const plain = await openStream(base, 'device=Mac');
    await plain.next('hello');
    plain.close();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(ctx.app.nearby.stats().devices).toBe(1);
  });
});

describe('behind a proxy', () => {
  it('groups by the visitor named in BRIDGE_CLIENT_IP_HEADER, not by the platform ingress at the end of X-Forwarded-For', async () => {
    const ctx = await makeApp({ trustProxy: 1, clientIpHeader: 'do-connecting-ip' });
    const base = await ctx.app.listen({ port: 0, host: '127.0.0.1' });
    // two colleagues on one network arrive through different ingress servers; a stranger through the first of them
    const a = await openStream(base, 'device=a', { 'x-forwarded-for': '10.0.0.1', 'do-connecting-ip': '203.0.113.5' });
    const b = await openStream(base, 'device=b', { 'x-forwarded-for': '10.0.0.2', 'do-connecting-ip': '203.0.113.5' });
    const c = await openStream(base, 'device=c', { 'x-forwarded-for': '10.0.0.1', 'do-connecting-ip': '198.51.100.9' });
    const d = await openStream(base, 'device=d', { 'x-forwarded-for': '10.0.0.1', 'do-connecting-ip': 'not an address' });
    const helloB = await b.next('hello');
    const helloC = await c.next('hello');
    await d.next('hello');
    let peers = await a.next('peers');
    while (peers.peers.length < 1) peers = await a.next('peers');
    expect(peers.peers.map((p) => p.id)).toEqual([helloB.me.id]);
    expect(peers.peers.map((p) => p.id)).not.toContain(helloC.me.id);
    for (const stream of [a, b, c, d]) stream.close();
    await ctx.app.close();
  });

  it('reads BRIDGE_CLIENT_IP_HEADER only with a trusted proxy and a plain header name', () => {
    expect(loadConfig({ BRIDGE_TRUST_PROXY: '1', BRIDGE_CLIENT_IP_HEADER: 'DO-Connecting-IP' }).clientIpHeader).toBe('do-connecting-ip');
    expect(loadConfig({ BRIDGE_TRUST_PROXY: '1' }).clientIpHeader).toBeNull();
    expect(() => loadConfig({ BRIDGE_CLIENT_IP_HEADER: 'do-connecting-ip' })).toThrow(/BRIDGE_TRUST_PROXY/);
    expect(() => loadConfig({ BRIDGE_TRUST_PROXY: '1', BRIDGE_CLIENT_IP_HEADER: 'x-forwarded-for' })).toThrow(/BRIDGE_CLIENT_IP_HEADER/);
    expect(() => loadConfig({ BRIDGE_TRUST_PROXY: '1', BRIDGE_CLIENT_IP_HEADER: 'bad header' })).toThrow(/BRIDGE_CLIENT_IP_HEADER/);
  });

  it('groups by the address the trusted proxy reports, not by what the client claims', async () => {
    const ctx = await makeApp({ trustProxy: 1 });
    const base = await ctx.app.listen({ port: 0, host: '127.0.0.1' });
    // nginx appends the real address; anything the client put in front is ignored
    const a = await openStream(base, 'device=a', { 'x-forwarded-for': '198.51.100.1, 203.0.113.5' });
    const b = await openStream(base, 'device=b', { 'x-forwarded-for': '203.0.113.5' });
    const c = await openStream(base, 'device=c', { 'x-forwarded-for': '203.0.113.5, 198.51.100.1' });
    const helloB = await b.next('hello');
    const helloC = await c.next('hello');
    let peers = await a.next('peers');
    while (peers.peers.length < 1) peers = await a.next('peers');
    expect(peers.peers.map((p) => p.id)).toEqual([helloB.me.id]);
    expect(peers.peers.map((p) => p.id)).not.toContain(helloC.me.id);
    for (const stream of [a, b, c]) stream.close();
    await ctx.app.close();
  });

  it('reads proxy hops from BRIDGE_TRUST_PROXY', () => {
    expect(loadConfig({ BRIDGE_TRUST_PROXY: '1' }).trustProxy).toBe(1);
    expect(loadConfig({ BRIDGE_TRUST_PROXY: '2' }).trustProxy).toBe(2);
    expect(loadConfig({ BRIDGE_TRUST_PROXY: 'true' }).trustProxy).toBe(true);
    expect(loadConfig({ BRIDGE_TRUST_PROXY: 'false' }).trustProxy).toBe(false);
    expect(loadConfig({}).trustProxy).toBe(false);
    expect(() => loadConfig({ BRIDGE_TRUST_PROXY: 'yes' })).toThrow(/BRIDGE_TRUST_PROXY/);
  });
});
