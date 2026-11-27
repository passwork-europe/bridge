// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { buildApp, redactUrl } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { EventHub } from '../src/events.js';
import { Presence } from '../src/presence.js';
import { B64, createBridge, makeApp, type TestContext, newMessageId } from './helpers.js';

let ctx: TestContext;

beforeEach(async () => {
  ctx = await makeApp();
});

afterEach(async () => {
  await ctx.app.close();
});

async function readUntil(url: string, predicate: (text: string) => boolean, trigger: () => Promise<void>, token?: string): Promise<string> {
  const address = await ctx.app.listen({ port: 0, host: '127.0.0.1' });
  const controller = new AbortController();
  const response = await fetch(`${address}${url}`, { headers: token === undefined ? {} : { authorization: `Bearer ${token}` }, signal: controller.signal });
  expect(response.status).toBe(200);
  expect(response.headers.get('content-type')).toContain('text/event-stream');
  const reader = response.body?.getReader();
  if (!reader) throw new Error('no body');
  await trigger();
  let text = '';
  const decoder = new TextDecoder();
  while (!predicate(text)) {
    const { value, done } = await reader.read();
    if (done) break;
    text += decoder.decode(value);
  }
  controller.abort();
  return text;
}

describe('SSE events', () => {
  it('streams new messages, view changes and deletion', async () => {
    const { bridgeId, ownerToken } = await createBridge(ctx, 86_400, 3);
    const text = await readUntil(
      `/api/bridges/${bridgeId}/events`,
      (t) => t.includes('event: deleted'),
      async () => {
        await ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/claims` });
        await ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/messages`, headers: { authorization: `Bearer ${ownerToken}` }, payload: { id: newMessageId(), kind: 'text', body: B64 } });
        await ctx.app.inject({ method: 'DELETE', url: `/api/bridges/${bridgeId}`, headers: { authorization: `Bearer ${ownerToken}` } });
      },
      ownerToken,
    );
    expect(text).toContain(': connected');
    expect(text).toContain('event: views');
    expect(text).toContain('"views":1');
    expect(text).toContain('event: message');
    expect(text).toContain(`"body":"${B64}"`);
    expect(text).toContain('event: deleted');
    expect(ctx.app.service.events.listenerCount(bridgeId)).toBe(0);
  });

  it('tells each side whether the other has the bridge open, and on what device', async () => {
    const { bridgeId, ownerToken } = await createBridge(ctx, 86_400, 1, 'chat');
    const claim = await ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/claims` });
    const { claimToken } = claim.json<{ claimToken: string }>();
    const address = await ctx.app.listen({ port: 0, host: '127.0.0.1' });
    const open = async (token: string, device: string): Promise<{ read: (until: (t: string) => boolean) => Promise<string>; close: () => void }> => {
      const controller = new AbortController();
      const response = await fetch(`${address}/api/bridges/${bridgeId}/events?device=${encodeURIComponent(device)}`, { headers: { authorization: `Bearer ${token}` }, signal: controller.signal });
      const reader = response.body?.getReader();
      if (!reader) throw new Error('no body');
      let text = '';
      const decoder = new TextDecoder();
      return {
        read: async (until) => {
          while (!until(text)) {
            const { value, done } = await reader.read();
            if (done) break;
            text += decoder.decode(value);
          }
          return text;
        },
        close: () => {
          controller.abort();
        },
      };
    };
    const presences = (text: string): { owner: { online: boolean; device: string | null; changedAt: string | null }; guest: { online: boolean; device: string | null; changedAt: string | null } }[] =>
      text
        .split('\n\n')
        .filter((frame) => frame.startsWith('event: presence'))
        .map((frame) => JSON.parse(frame.slice(frame.indexOf('data: ') + 6)) as never);
    const owner = await open(ownerToken, 'Mac · Chrome');
    let text = await owner.read((t) => presences(t).length >= 1);
    expect(presences(text)[0]).toMatchObject({ owner: { online: true, device: 'Mac · Chrome' }, guest: { online: false, device: null } });
    const guest = await open(claimToken, 'iPhone · Safari\u0007');
    text = await owner.read((t) => presences(t).some((p) => p.guest.online));
    const joined = presences(text).find((p) => p.guest.online);
    expect(joined?.guest).toMatchObject({ online: true, device: 'iPhone · Safari' });
    expect(joined?.guest.changedAt).toEqual(expect.any(String));
    guest.close();
    text = await owner.read((t) => presences(t).filter((p) => p.guest.device !== null).some((p) => !p.guest.online));
    const left = presences(text).filter((p) => p.guest.device !== null).find((p) => !p.guest.online);
    expect(left?.guest).toMatchObject({ online: false, device: 'iPhone · Safari' });
    owner.close();
  });

  it('requires a valid token in the Authorization header, and takes none from the URL', async () => {
    const { bridgeId, ownerToken } = await createBridge(ctx);
    const wrong = await ctx.app.inject({ method: 'GET', url: `/api/bridges/${bridgeId}/events`, headers: { authorization: 'Bearer wrong' } });
    expect(wrong.statusCode).toBe(403);
    const none = await ctx.app.inject({ method: 'GET', url: `/api/bridges/${bridgeId}/events` });
    expect(none.statusCode).toBe(401);
    // a token in the query string is not read (and not even accepted: the schema refuses unknown parameters)
    const inUrl = await ctx.app.inject({ method: 'GET', url: `/api/bridges/${bridgeId}/events?token=${ownerToken}` });
    expect(inUrl.statusCode).toBe(400);
  });
});

describe('EventHub', () => {
  it('fans out to subscribers and drops them on unsubscribe', () => {
    const hub = new EventHub();
    const seen: string[] = [];
    const off = hub.subscribe('b', (e) => seen.push(e.type));
    hub.publish('b', { type: 'deleted' });
    hub.publish('other', { type: 'deleted' });
    off();
    off();
    hub.publish('b', { type: 'deleted' });
    expect(seen).toEqual(['deleted']);
    expect(hub.listenerCount('b')).toBe(0);
  });
});

describe('Presence', () => {
  it('keeps one entry per open stream and remembers when a side came and went', () => {
    let now = Date.parse('2026-10-22T10:00:00Z');
    const presence = new Presence(() => now);
    let changes = 0;
    const changed = (): void => {
      changes += 1;
    };
    expect(presence.sides('b').guest).toEqual({ online: false, device: null, changedAt: null });
    const a = presence.join('b', 'guest', 'iPhone · Safari', changed);
    now = Date.parse('2026-10-22T10:01:00Z');
    const b = presence.join('b', 'guest', null, changed);
    expect(presence.sides('b').guest).toEqual({ online: true, device: 'iPhone · Safari', changedAt: '2026-10-22T10:00:00.000Z' });
    a();
    a();
    expect(presence.sides('b').guest.online).toBe(true);
    now = Date.parse('2026-10-22T10:05:00Z');
    b();
    expect(presence.sides('b').guest).toEqual({ online: false, device: 'iPhone · Safari', changedAt: '2026-10-22T10:05:00.000Z' });
    expect(changes).toBe(4);
    presence.forget('b');
    expect(presence.sides('b').guest.device).toBeNull();
    const late = presence.join('b', 'owner', 'Mac · Chrome', changed);
    presence.forget('b');
    late();
    expect(changes).toBe(5);
  });
});

describe('config', () => {
  it('reads and validates environment variables', () => {
    const config = loadConfig({ BRIDGE_PORT: '9000', BRIDGE_CORS_ORIGINS: 'https://a.example, https://b.example', BRIDGE_TRUST_PROXY: 'true' });
    expect(config.port).toBe(9000);
    expect(config.corsOrigins).toEqual(['https://a.example', 'https://b.example']);
    expect(config.trustProxy).toBe(true);
    expect(() => loadConfig({ BRIDGE_PORT: 'abc' })).toThrow(/BRIDGE_PORT/);
    // the embed: any site by default, none, or a list of origins
    expect(config.embedOrigins).toEqual(['*']);
    expect(loadConfig({ BRIDGE_EMBED_ORIGINS: 'none' }).embedOrigins).toEqual([]);
    expect(loadConfig({ BRIDGE_EMBED_ORIGINS: 'https://a.example, http://localhost:3000' }).embedOrigins).toEqual(['https://a.example', 'http://localhost:3000']);
    expect(() => loadConfig({ BRIDGE_EMBED_ORIGINS: "https://a.example; script-src 'unsafe-inline'" })).toThrow(/BRIDGE_EMBED_ORIGINS/);
  });
});

describe('logging', () => {
  it('never writes the query string or a bridge id to the log', () => {
    expect(redactUrl('/api/bridges/abc/events?device=phone')).toBe('/api/bridges/:id/events?[redacted]');
    expect(redactUrl('/api/health')).toBe('/api/health');
  });

  it('never writes a bridge, connect session or Nearby offer id, as nginx does not', () => {
    expect(redactUrl('/b/AbC123xyz')).toBe('/b/:id');
    expect(redactUrl('/api/bridges/abc/messages/m1/chunks/0')).toBe('/api/bridges/:id/messages/m1/chunks/0');
    expect(redactUrl('/api/bridges/abc/events?token=x')).toBe('/api/bridges/:id/events?[redacted]');
    expect(redactUrl('/api/connect/sess1')).toBe('/api/connect/:session');
    expect(redactUrl('/api/connect/sess1/key')).toBe('/api/connect/:session/key');
    expect(redactUrl('/api/nearby/offers/o1/answer')).toBe('/api/nearby/offers/:id/answer');
    expect(redactUrl('/api/connect')).toBe('/api/connect');
  });

  it('logs at the configured level', async () => {
    const app = buildApp({ config: { ...loadConfig({ BRIDGE_LOG_LEVEL: 'warn' }), publicDir: null }, logger: true });
    await app.ready();
    expect(app.log.level).toBe('warn');
    await app.close();
  });
});

describe('event streams in the native app', () => {
  it('let the app origin read both streams, as every other API response does', async () => {
    const address = await ctx.app.listen({ port: 0, host: '127.0.0.1' });
    const { bridgeId, ownerToken } = await createBridge(ctx);
    for (const path of ['/api/nearby?device=a', `/api/bridges/${bridgeId}/events`]) {
      const controller = new AbortController();
      const response = await fetch(`${address}${path}`, { headers: { origin: 'app://bridge', authorization: `Bearer ${ownerToken}` }, signal: controller.signal });
      expect(response.headers.get('content-type')).toContain('text/event-stream');
      expect(response.headers.get('access-control-allow-origin')).toBe('app://bridge');
      controller.abort();
    }
  });
});
