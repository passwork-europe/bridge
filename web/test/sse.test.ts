// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { HttpTransport } from '@/api/http';
import { openStream, parseEvents } from '@/api/sse';

/** A response whose body the test feeds by hand. */
function liveResponse(): { response: Response; push: (text: string) => void; end: () => void } {
  let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
  });
  const encoder = new TextEncoder();
  return {
    response: new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } }),
    push: (text) => {
      controller?.enqueue(encoder.encode(text));
    },
    end: () => {
      controller?.close();
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('reading events', () => {
  it('splits a stream into events, joins data lines, skips heartbeats and keeps a half event for later', () => {
    const seen: [string, string][] = [];
    const emit = (type: string, data: string): void => {
      seen.push([type, data]);
    };
    let rest = parseEvents(': connected\n\nevent: views\ndata: {"views":1}\n\nevent: message\ndata: {"a":', emit);
    expect(seen).toEqual([['views', '{"views":1}']]);
    rest = parseEvents(`${rest}1}\n\ndata: one\ndata: two\n\n: ping\n\n`, emit);
    expect(seen).toEqual([
      ['views', '{"views":1}'],
      ['message', '{"a":1}'],
      ['message', 'one\ntwo'],
    ]);
    expect(rest).toBe('');
    // CRLF line ends work too, even when the CR and the LF of the blank line arrive in different reads
    parseEvents('event: x\r\ndata: y\r\n\r\n', emit);
    expect(seen.at(-1)).toEqual(['x', 'y']);
    const before = seen.length;
    let split = parseEvents('event: z\r\ndata: w\r\n\r', emit);
    expect(seen).toHaveLength(before);
    split = parseEvents(`${split}\n`, emit);
    expect(seen.at(-1)).toEqual(['z', 'w']);
    expect(split).toBe('');
  });
});

describe('the stream', () => {
  it('sends the token in a header, forwards events, and stops when told to', async () => {
    const live = liveResponse();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(live.response);
    const events: [string, string][] = [];
    const states: string[] = [];
    const stop = openStream('/api/x/events', () => ({ authorization: 'Bearer secret' }), {
      onEvent: (type, data) => events.push([type, data]),
      onOpen: () => states.push('up'),
      onDown: (final) => states.push(final ? 'final' : 'down'),
    });
    await vi.advanceTimersByTimeAsync(0);
    const [url, init] = fetchSpy.mock.calls[0] ?? [];
    expect(url).toBe('/api/x/events');
    expect(url).not.toContain('secret');
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer secret');
    expect(new Headers(init?.headers).get('accept')).toBe('text/event-stream');
    live.push('event: views\ndata: {"views":2}\n\n');
    await vi.advanceTimersByTimeAsync(0);
    expect(events).toEqual([['views', '{"views":2}']]);
    expect(states).toEqual(['up']);
    stop();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(states).toEqual(['up']);
  });

  it('opens again after the stream drops or the server errs, with the header read afresh; a refusal is final', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5); // the pauses are jittered: fix them (2.5 s, then 6 s)
    const first = liveResponse();
    const second = liveResponse();
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(first.response)
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(second.response)
      .mockResolvedValueOnce(new Response(null, { status: 404 }));
    let round = 0;
    const states: string[] = [];
    openStream('/api/x/events', () => ({ authorization: `Bearer t${String(++round)}` }), {
      onEvent: () => undefined,
      onOpen: () => states.push('up'),
      onDown: (final) => states.push(final ? 'final' : 'down'),
    });
    await vi.advanceTimersByTimeAsync(0);
    first.end();
    await vi.advanceTimersByTimeAsync(0);
    expect(states).toEqual(['up', 'down']);
    await vi.advanceTimersByTimeAsync(5000); // the 503 (the pause is 1.5–4.5 s)
    expect(states).toEqual(['up', 'down', 'down']);
    await vi.advanceTimersByTimeAsync(10_000); // up again (it failed once since it was up: 3–9 s)
    expect(states).toEqual(['up', 'down', 'down', 'up']);
    second.end();
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(5000); // the 404
    expect(states.at(-1)).toBe('final');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetchSpy).toHaveBeenCalledTimes(4);
    expect(new Headers(fetchSpy.mock.calls[2]?.[1]?.headers).get('authorization')).toBe('Bearer t3');
  });
});

describe('a stream that misbehaves', () => {
  it('is dropped when one event never ends, and opened again later with growing pauses', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const huge = liveResponse();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(huge.response).mockResolvedValue(new Response(null, { status: 503 }));
    const states: string[] = [];
    openStream('/api/x/events', () => ({}), { onEvent: () => undefined, onOpen: () => states.push('up'), onDown: (final) => states.push(final ? 'final' : 'down') });
    await vi.advanceTimersByTimeAsync(0);
    huge.push(`data: ${'x'.repeat(1024 * 1024 + 10)}`);
    await vi.advanceTimersByTimeAsync(0);
    expect(states).toEqual(['up', 'down']);
    // the connection itself is dropped, so retries do not pile up open streams
    expect(fetchSpy.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    // each failure doubles the pause (3 s, 6 s, 12 s…; the jitter is fixed at none here)
    const calls = (): number => fetchSpy.mock.calls.length;
    expect(calls()).toBe(1);
    await vi.advanceTimersByTimeAsync(2900);
    expect(calls()).toBe(1);
    await vi.advanceTimersByTimeAsync(200);
    expect(calls()).toBe(2); // the 503: failed again
    await vi.advanceTimersByTimeAsync(5800);
    expect(calls()).toBe(2);
    await vi.advanceTimersByTimeAsync(400);
    expect(calls()).toBe(3);
    await vi.advanceTimersByTimeAsync(11_000);
    expect(calls()).toBe(3);
    await vi.advanceTimersByTimeAsync(1500);
    expect(calls()).toBe(4);
  });
});

describe('the transport opens streams without a secret in the URL', () => {
  it('sends the bridge token and the app push token as headers', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.resolve(liveResponse().response));
    const t = new HttpTransport('/api');
    const stopBridge = t.subscribe('b1', 'owner-token', () => undefined, 'Mac · Safari');
    const stopNearby = t.nearby('iPhone · Bridge app', 'Teal Otter', () => undefined, { token: 'a'.repeat(64), env: 'sandbox' });
    await vi.advanceTimersByTimeAsync(0);
    const [bridgeUrl, bridgeInit] = fetchSpy.mock.calls[0] ?? [];
    expect(bridgeUrl).toBe(`/api/bridges/b1/events?device=${encodeURIComponent('Mac · Safari')}`);
    expect(new Headers(bridgeInit?.headers).get('authorization')).toBe('Bearer owner-token');
    const [nearbyUrl, nearbyInit] = fetchSpy.mock.calls[1] ?? [];
    expect(String(nearbyUrl)).not.toContain('aaaa');
    expect(String(nearbyUrl)).toContain('device=');
    expect(new Headers(nearbyInit?.headers).get('x-push-token')).toBe('a'.repeat(64));
    expect(new Headers(nearbyInit?.headers).get('x-push-env')).toBe('sandbox');
    stopBridge();
    stopNearby();
  });

  it('forwards known events as typed objects, drops unknown ones and bad frames, and stops on a full network', async () => {
    const live = liveResponse();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(live.response);
    const t = new HttpTransport('/api');
    const heard: unknown[] = [];
    t.nearby('Mac', null, (event) => heard.push(event));
    await vi.advanceTimersByTimeAsync(0);
    live.push('event: peers\ndata: {"peers":[]}\n\nevent: surprise\ndata: {}\n\nevent: closed\ndata: nope\n\nevent: full\ndata: {"message":"busy"}\n\n');
    await vi.advanceTimersByTimeAsync(0);
    expect(heard).toEqual([{ type: 'connection', online: true }, { type: 'peers', peers: [] }, { type: 'full', message: 'busy' }]);
  });
});
