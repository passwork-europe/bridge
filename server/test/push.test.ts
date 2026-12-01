// SPDX-License-Identifier: AGPL-3.0-only
import { keyCommitment, NEARBY_COMMIT_LABEL } from '../src/exchangeKeys.js';
import { generateKeyPairSync, verify, type KeyObject } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createServer, type Http2Server } from 'node:http2';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { ApiError } from '../src/errors.js';
import { ASLEEP_MS, NEARBY_MAX_SLEEPERS, NearbyHub, OFFER_TTL_MS, PUSH_PAIR_COOLDOWN_MS, PUSH_PER_HOUR, ROOM_MAX, SLEEPERS_PER_ROOM, type NearbyEvent } from '../src/nearby.js';
import { ApnsPusher, http2Post, maybePushTarget, noPusher, pushTarget, RecordingPusher, type ApnsPost, type PushNote } from '../src/push.js';
import { MAX_PUSH_PER_BRIDGE } from '../src/service.js';
import { MemoryStore } from '../src/store.js';
import { GUEST_KEY, OWNER_KEY, testConfig, newMessageId } from './helpers.js';

const TOKEN_A = 'a'.repeat(64);
const TOKEN_B = 'b'.repeat(64);

function keyPair(): { pem: string; publicKey: KeyObject } {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  return { pem: privateKey.export({ type: 'pkcs8', format: 'pem' }), publicKey };
}

const NOTE: PushNote = { title: 'New message', body: 'In your secure chat', data: { bridgeId: 'b1', event: 'message' }, ttlSeconds: 3600, collapseId: 'message-b1', thread: 'b1' };

describe('device tokens', () => {
  it('accept hex tokens for one of the two services, and nothing else', () => {
    expect(pushTarget(TOKEN_A, 'sandbox')).toEqual({ token: TOKEN_A, env: 'sandbox' });
    expect(() => pushTarget('nothex!', 'sandbox')).toThrow(ApiError);
    expect(() => pushTarget(TOKEN_A, 'staging')).toThrow(ApiError);
    expect(maybePushTarget(TOKEN_A, 'production')).toEqual({ token: TOKEN_A, env: 'production' });
    expect(maybePushTarget(undefined, undefined)).toBeNull();
    noPusher.send({ token: TOKEN_A, env: 'sandbox' }, NOTE);
  });
});

describe('APNs', () => {
  it('signs a provider token with the key, sends the fact only, and renews the token after 40 minutes', async () => {
    const { pem, publicKey } = keyPair();
    const calls: { origin: string; path: string; headers: Readonly<Record<string, string>>; body: string }[] = [];
    const post: ApnsPost = (origin, path, headers, body) => {
      calls.push({ origin, path, headers, body });
      return Promise.resolve({ status: 200, body: '' });
    };
    let now = 1_800_000_000_000;
    const pusher = new ApnsPusher({ key: pem, keyId: 'KEY1234567', teamId: 'TEAM123456', topic: 'com.passwork.bridge' }, post, undefined, () => now);
    expect(await pusher.deliver({ token: TOKEN_A, env: 'sandbox' }, NOTE)).toBe(200);
    const [first] = calls;
    expect(first?.origin).toBe('https://api.sandbox.push.apple.com');
    expect(first?.path).toBe(`/3/device/${TOKEN_A}`);
    expect(first?.headers['apns-topic']).toBe('com.passwork.bridge');
    expect(first?.headers['apns-push-type']).toBe('alert');
    expect(first?.headers['apns-collapse-id']).toBe('message-b1');
    expect(first?.headers['apns-expiration']).toBe(String(now / 1000 + 3600));
    expect(JSON.parse(first?.body ?? '')).toEqual({ bridgeId: 'b1', event: 'message', aps: { alert: { title: 'New message', body: 'In your secure chat' }, sound: 'default', 'thread-id': 'b1' } });

    const jwt = (first?.headers.authorization ?? '').replace('bearer ', '');
    const [header = '', claims = '', signature = ''] = jwt.split('.');
    expect(JSON.parse(Buffer.from(header, 'base64url').toString())).toEqual({ alg: 'ES256', kid: 'KEY1234567' });
    expect(JSON.parse(Buffer.from(claims, 'base64url').toString())).toEqual({ iss: 'TEAM123456', iat: now / 1000 });
    expect(verify('sha256', Buffer.from(`${header}.${claims}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url'))).toBe(true);

    now += 10 * 60 * 1000;
    pusher.send({ token: TOKEN_B, env: 'production' }, { title: NOTE.title, body: NOTE.body, data: NOTE.data, ttlSeconds: 0 });
    await Promise.resolve();
    expect(calls[1]?.origin).toBe('https://api.push.apple.com');
    expect(calls[1]?.headers.authorization).toBe(first?.headers.authorization);
    expect(calls[1]?.headers['apns-expiration']).toBe('0');
    expect(calls[1]?.headers['apns-collapse-id']).toBeUndefined();
    expect((JSON.parse(calls[1]?.body ?? '') as { aps: Record<string, unknown> }).aps['thread-id']).toBeUndefined();

    now += 31 * 60 * 1000;
    await pusher.deliver({ token: TOKEN_A, env: 'sandbox' }, NOTE);
    expect(calls[2]?.headers.authorization).not.toBe(first?.headers.authorization);
  });

  it('logs a refusal or a failed request and carries on', async () => {
    const { pem } = keyPair();
    const logged: string[] = [];
    const refusing = new ApnsPusher({ key: pem, keyId: 'K', teamId: 'T', topic: 't' }, () => Promise.resolve({ status: 410, body: '{"reason":"Unregistered"}' }), (message) => logged.push(message));
    expect(await refusing.deliver({ token: TOKEN_A, env: 'sandbox' }, NOTE)).toBe(410);
    const failing = new ApnsPusher({ key: pem, keyId: 'K', teamId: 'T', topic: 't' }, () => Promise.reject(new Error('offline')), (message) => logged.push(message));
    expect(await failing.deliver({ token: TOKEN_A, env: 'sandbox' }, NOTE)).toBe(0);
    const odd = new ApnsPusher({ key: pem, keyId: 'K', teamId: 'T', topic: 't' }, () => Promise.reject(new Error('x')));
    expect(await odd.deliver({ token: TOKEN_A, env: 'sandbox' }, NOTE)).toBe(0);
    expect(logged).toEqual(['apns refused a notification', 'apns request failed']);
  });
});

describe('HTTP/2 transport', () => {
  let server: Http2Server | null = null;
  const open: { destroy: () => void }[] = [];
  afterEach(async () => {
    for (const session of open.splice(0)) session.destroy();
    await new Promise<void>((resolve) => {
      if (server === null) resolve();
      else server.close(() => {
        resolve();
      });
    });
    server = null;
  });

  async function listen(handler: Parameters<typeof createServer>[1]): Promise<string> {
    server = createServer(handler);
    server.on('session', (session) => open.push(session));
    const listening = server;
    await new Promise<void>((resolve) => listening.listen(0, '127.0.0.1', resolve));
    return `http://127.0.0.1:${String((listening.address() as AddressInfo).port)}`;
  }

  it('posts over one reused session and reads the status and body', async () => {
    const seen: string[] = [];
    const origin = await listen((request, response) => {
      let body = '';
      request.on('data', (chunk: Buffer) => (body += chunk.toString()));
      request.on('end', () => {
        seen.push(`${request.headers[':path'] ?? ''} ${request.headers['apns-topic'] as string} ${body}`);
        response.statusCode = request.headers[':path'] === '/bad' ? 400 : 200;
        response.end(request.headers[':path'] === '/bad' ? '{"reason":"BadDeviceToken"}' : '');
      });
    });
    const post = http2Post();
    expect(await post(origin, '/ok', { 'apns-topic': 'x' }, '{"a":1}')).toEqual({ status: 200, body: '' });
    expect(await post(origin, '/bad', { 'apns-topic': 'y' }, '{}')).toEqual({ status: 400, body: '{"reason":"BadDeviceToken"}' });
    expect(seen).toEqual(['/ok x {"a":1}', '/bad y {}']);
  });

  it('gives up on a slow service and fails on a closed one', async () => {
    const origin = await listen(() => {
      // never answers
    });
    await expect(http2Post(50)(origin, '/slow', {}, '{}')).rejects.toThrow('timed out');
    await expect(http2Post(200)('http://127.0.0.1:9', '/', {}, '{}')).rejects.toThrow();
  });
});

describe('settings', () => {
  it('read the key inline or from a file, all three values or none', () => {
    const { pem } = keyPair();
    expect(loadConfig({}).apns).toBeNull();
    const inline = loadConfig({ BRIDGE_APNS_KEY: pem.replaceAll('\n', '\\n'), BRIDGE_APNS_KEY_ID: 'KEY', BRIDGE_APNS_TEAM_ID: 'TEAM' }).apns;
    expect(inline).toEqual({ key: pem, keyId: 'KEY', teamId: 'TEAM', topic: 'com.passwork.bridge' });
    const file = join(mkdtempSync(join(tmpdir(), 'apns-')), 'AuthKey.p8');
    writeFileSync(file, pem);
    expect(loadConfig({ BRIDGE_APNS_KEY_FILE: file, BRIDGE_APNS_KEY_ID: 'KEY', BRIDGE_APNS_TEAM_ID: 'TEAM', BRIDGE_APNS_TOPIC: 'org.example.bridge' }).apns?.topic).toBe('org.example.bridge');
    expect(() => loadConfig({ BRIDGE_APNS_KEY_ID: 'KEY' })).toThrow(/together/);
    // the server builds an APNs sender from them
    const app = buildApp({ config: testConfig({ apns: inline }) });
    expect(app.service).toBeDefined();
    void app.close();
  });
});

describe('notifications about a bridge', () => {
  async function setup(): Promise<{ app: ReturnType<typeof buildApp>; pusher: RecordingPusher }> {
    const pusher = new RecordingPusher();
    const app = buildApp({ config: testConfig(), store: new MemoryStore(), pusher });
    await app.ready();
    return { app, pusher };
  }

  it('tell the owner a secret was opened, with the views used, and nothing of the secret', async () => {
    const { app, pusher } = await setup();
    const created = (await app.inject({ method: 'POST', url: '/api/bridges', payload: { ttlSeconds: 3600, maxViews: 2 } })).json<{ bridgeId: string; ownerToken: string }>();
    const subscribe = await app.inject({ method: 'POST', url: `/api/bridges/${created.bridgeId}/push`, headers: { authorization: `Bearer ${created.ownerToken}` }, payload: { token: TOKEN_A, env: 'sandbox' } });
    expect(subscribe.statusCode).toBe(204);
    await app.inject({ method: 'POST', url: `/api/bridges/${created.bridgeId}/claims` });
    expect(pusher.sent).toHaveLength(1);
    expect(pusher.sent[0]?.target).toEqual({ token: TOKEN_A, env: 'sandbox' });
    expect(pusher.sent[0]?.note).toMatchObject({ title: 'Your secret was opened', body: '1 of 2 views used', data: { bridgeId: created.bridgeId, event: 'opened' } });
    await app.inject({ method: 'POST', url: `/api/bridges/${created.bridgeId}/claims` });
    expect(pusher.sent[1]?.note.body).toBe('2 of 2 views used');
    await app.close();
  });

  it('in a chat: the owner hears that someone joined, each side hears of the other side’s messages', async () => {
    const { app, pusher } = await setup();
    const created = (await app.inject({ method: 'POST', url: '/api/bridges', payload: { ttlSeconds: 3600, maxViews: 1, mode: 'chat' } })).json<{ bridgeId: string; ownerToken: string }>();
    const id = created.bridgeId;
    const owner = { authorization: `Bearer ${created.ownerToken}` };
    await app.inject({ method: 'POST', url: `/api/bridges/${id}/push`, headers: owner, payload: { token: TOKEN_A, env: 'production' } });
    const { claimToken } = (await app.inject({ method: 'POST', url: `/api/bridges/${id}/claims` })).json<{ claimToken: string }>();
    expect(pusher.sent.map((s) => s.note.title)).toEqual(['Someone joined your chat']);
    const guest = { authorization: `Bearer ${claimToken}` };
    await app.inject({ method: 'POST', url: `/api/bridges/${id}/push`, headers: guest, payload: { token: TOKEN_B, env: 'sandbox' } });
    await app.inject({ method: 'POST', url: `/api/bridges/${id}/messages`, headers: owner, payload: { id: newMessageId(), kind: 'text', body: 'QUJD' } });
    await app.inject({ method: 'POST', url: `/api/bridges/${id}/messages`, headers: guest, payload: { id: newMessageId(), kind: 'text', body: 'QUJD' } });
    expect(pusher.sent.slice(1).map((s) => [s.target.token, s.note.title, s.note.body, s.note.collapseId])).toEqual([
      [TOKEN_B, 'New message', 'In your secure chat', `message-${id}`],
      [TOKEN_A, 'New message', 'In your secure chat', `message-${id}`],
    ]);
    expect(JSON.stringify(pusher.sent)).not.toContain('QUJD');
    await app.close();
  });

  it('turn away a bad token, a stranger, and too many devices', async () => {
    const { app } = await setup();
    const created = (await app.inject({ method: 'POST', url: '/api/bridges', payload: { ttlSeconds: 3600, maxViews: 1 } })).json<{ bridgeId: string; ownerToken: string }>();
    const url = `/api/bridges/${created.bridgeId}/push`;
    const owner = { authorization: `Bearer ${created.ownerToken}` };
    expect((await app.inject({ method: 'POST', url, headers: owner, payload: { token: 'xyz', env: 'sandbox' } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url, payload: { token: TOKEN_A, env: 'sandbox' } })).statusCode).toBe(401);
    for (let i = 0; i < MAX_PUSH_PER_BRIDGE; i += 1) {
      const token = i.toString(16).padStart(64, '0');
      expect((await app.inject({ method: 'POST', url, headers: owner, payload: { token, env: 'sandbox' } })).statusCode).toBe(204);
    }
    // the same device again is fine; a new one is one too many
    expect((await app.inject({ method: 'POST', url, headers: owner, payload: { token: '0'.repeat(64), env: 'sandbox' } })).statusCode).toBe(204);
    expect((await app.inject({ method: 'POST', url, headers: owner, payload: { token: TOKEN_B, env: 'sandbox' } })).statusCode).toBe(429);
    await app.close();
  });
});

describe('nearby with notifications', () => {
  function setup(): {
    hub: NearbyHub;
    pusher: RecordingPusher;
    advance: (ms: number) => void;
    join: (push?: string, ip?: string) => { id: string; token: string; events: NearbyEvent[] };
  } {
    let now = 5_000_000;
    const pusher = new RecordingPusher();
    const hub = new NearbyHub(
      {
        ownerBridge: () => Promise.resolve({ mode: 'chat', viewsLeft: 1 } as const),
        claimFor: () => Promise.resolve('claim'),
      },
      () => now,
      pusher,
    );
    return {
      hub,
      pusher,
      advance: (ms) => {
        now += ms;
      },
      join: (push, ip = '203.0.113.5') => {
        const events: NearbyEvent[] = [];
        const id = hub.join(ip, 'iPhone · Bridge app', undefined, (event) => events.push(event), push === undefined ? null : { token: push, env: 'sandbox' });
        const hello = events.find((e) => e.type === 'hello');
        if (hello?.type !== 'hello') throw new Error('no hello');
        return { id, token: hello.token, events };
      },
    };
  }

  it('keeps a closed app in the room, reaches it by notification, and hands it the offer when it opens again', async () => {
    const { hub, pusher, join } = setup();
    const owner = join();
    const app = join(TOKEN_A);
    hub.leave(app.id);
    // still listed for the owner
    const peers = owner.events.filter((e) => e.type === 'peers').at(-1);
    expect(peers?.type === 'peers' && peers.peers.map((p) => p.id)).toEqual([app.id]);
    const { offerId } = await hub.offer(owner.token, { to: app.id, bridgeId: 'b', ownerToken: 'o', ownerKeyHash: keyCommitment(NEARBY_COMMIT_LABEL, OWNER_KEY) });
    expect(pusher.sent).toHaveLength(1);
    expect(pusher.sent[0]?.note).toMatchObject({ data: { offerId, event: 'nearby' }, ttlSeconds: OFFER_TTL_MS / 1000 });
    expect(pusher.sent[0]?.note.title).toMatch(/ nearby$/);
    // its old page token no longer works
    expect(() => {
      hub.answer(app.token, offerId, GUEST_KEY);
    }).toThrow(ApiError);
    // the app opens: same presence, the waiting offer arrives
    const again = join(TOKEN_A);
    expect(again.id).toBe(app.id);
    expect(again.events.map((e) => e.type)).toEqual(['hello', 'peers', 'offer']);
    hub.answer(again.token, offerId, GUEST_KEY);
  });

  it('closes what needs both screens, lets an owner go, and forgets a sleeping app after a while or on another network', async () => {
    const { hub, join, advance } = setup();
    const owner = join();
    const app = join(TOKEN_A);
    const { offerId } = await hub.offer(owner.token, { to: app.id, bridgeId: 'b', ownerToken: 'o', ownerKeyHash: keyCommitment(NEARBY_COMMIT_LABEL, OWNER_KEY) });
    hub.answer(app.token, offerId, GUEST_KEY);
    hub.leave(app.id);
    expect(owner.events.at(-1)).toEqual({ type: 'closed', offerId, reason: 'gone' });

    // an app that offered goes to sleep: its own offer closes
    const other = join(TOKEN_B);
    const back = join(TOKEN_A);
    const second = await hub.offer(back.token, { to: other.id, bridgeId: 'b', ownerToken: 'o', ownerKeyHash: keyCommitment(NEARBY_COMMIT_LABEL, OWNER_KEY) });
    hub.leave(back.id);
    expect(other.events.at(-1)).toEqual({ type: 'closed', offerId: second.offerId, reason: 'gone' });

    // after the time asleep it leaves the room
    advance(ASLEEP_MS + 1);
    hub.sweep();
    expect(hub.stats().devices).toBe(2);

    // asleep on one network, opened on another: a new presence there, the old one gone
    hub.leave(other.id);
    const moved = join(TOKEN_B, '198.51.100.7');
    expect(moved.id).not.toBe(other.id);
    expect(hub.stats().devices).toBe(2);
  });

  it('remembers no network once its last sleeping app is gone', () => {
    const { hub, join, advance } = setup();
    const rooms = (): number => (Reflect.get(hub, 'sleepingInRoom') as Map<string, Set<string>>).size;
    for (let i = 0; i < 20; i += 1) hub.leave(join(`${String(i).padStart(2, '0')}${TOKEN_A.slice(2)}`, `198.51.100.${String(i)}`).id);
    expect(rooms()).toBe(20);
    advance(ASLEEP_MS + 1);
    hub.sweep();
    expect(hub.stats().devices).toBe(0);
    expect(rooms()).toBe(0);
  });

  it('lets the old stream of a reconnected app go without a ghost left asleep', () => {
    const { hub, join } = setup();
    const first = join(TOKEN_A);
    const second = join(TOKEN_A);
    hub.leave(first.id);
    expect(hub.stats().devices).toBe(1);
    hub.leave(second.id);
    expect(hub.stats().devices).toBe(1);
  });

  const tokenN = (n: number): string => n.toString(16).padStart(64, '0');
  const offerTo = async (hub: NearbyHub, from: { token: string }, to: { id: string }): Promise<string> => (await hub.offer(from.token, { to: to.id, bridgeId: 'b', ownerToken: 'o', ownerKeyHash: keyCommitment(NEARBY_COMMIT_LABEL, OWNER_KEY) })).offerId;

  it('does not let sleeping apps fill the room: they do not count, and only a few may sleep at once', () => {
    const { hub, join } = setup();
    // an attacker opens a stream per made-up device token and closes it: each would sleep for hours
    const fakes = Array.from({ length: ROOM_MAX }, (_, n) => join(tokenN(n + 1)));
    for (const fake of fakes) hub.leave(fake.id);
    expect(hub.stats().devices).toBe(SLEEPERS_PER_ROOM);
    // the newest sleepers stayed, the oldest made way: the last app wakes as itself, the first is a stranger now
    expect(join(tokenN(ROOM_MAX)).id).toBe(fakes[ROOM_MAX - 1]?.id);
    // the room is still open to everyone, up to the full number of devices with a page open
    const open = Array.from({ length: ROOM_MAX - 1 }, () => join());
    expect(open).toHaveLength(ROOM_MAX - 1);
    expect(() => join()).toThrow(/Too many devices/);
  });

  it('caps sleepers over all networks, so a flood of made-up tokens cannot fill the hub', () => {
    const { hub, join } = setup();
    const ip = (n: number): string => `10.${String(n >> 16)}.${String((n >> 8) & 255)}.${String(n & 255)}`;
    for (let n = 0; n < NEARBY_MAX_SLEEPERS + 50; n += 1) hub.leave(join(tokenN(n + 1), ip(n)).id);
    expect(hub.stats().devices).toBe(NEARBY_MAX_SLEEPERS);
    // and they do not count against the devices with a page open
    expect(() => join(undefined, '192.0.2.77')).not.toThrow();
  });

  it('keeps a woken app out of a room that is full of open pages', () => {
    const { hub, join } = setup();
    const app = join(TOKEN_A);
    hub.leave(app.id);
    for (let i = 0; i < ROOM_MAX; i += 1) join();
    expect(() => join(TOKEN_A)).toThrow(/Too many devices/);
  });

  it('limits notifications: one per pair a minute, a few per app and per sender an hour, one collapse key per pair', async () => {
    const { hub, pusher, join, advance } = setup();
    const owner = join();
    const app = join(TOKEN_A);
    hub.leave(app.id);
    await offerTo(hub, owner, app);
    await offerTo(hub, owner, app); // a new offer at once: silent
    expect(pusher.sent).toHaveLength(1);
    advance(PUSH_PAIR_COOLDOWN_MS + 1);
    await offerTo(hub, owner, app);
    expect(pusher.sent).toHaveLength(2);
    expect(new Set(pusher.sent.map((sent) => sent.note.collapseId)).size).toBe(1);
    // the hourly budget for one app
    for (let i = 0; i < 10; i += 1) {
      advance(PUSH_PAIR_COOLDOWN_MS + 1);
      await offerTo(hub, owner, app);
    }
    expect(pusher.sent).toHaveLength(PUSH_PER_HOUR);
    advance(60 * 60 * 1000);
    await offerTo(hub, owner, app);
    expect(pusher.sent).toHaveLength(PUSH_PER_HOUR + 1);
  });

  it('limits notifications one device can cause across many apps', async () => {
    const { hub, pusher, join, advance } = setup();
    const owner = join();
    const apps = Array.from({ length: SLEEPERS_PER_ROOM }, (_, n) => join(tokenN(n + 1)));
    for (const app of apps) hub.leave(app.id);
    for (let i = 0; i < apps.length; i += 3) {
      for (const app of apps.slice(i, i + 3)) await offerTo(hub, owner, app);
      advance(OFFER_TTL_MS + 1);
      hub.sweep();
    }
    // eight offers were made, six notifications went out
    expect(pusher.sent).toHaveLength(PUSH_PER_HOUR);
  });
});
