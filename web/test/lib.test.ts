// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, describe, expect, it, vi } from 'vitest';

import { HttpTransport } from '@/api/http';
import { ApiError } from '@/api/types';
import { formatBytes, formatConnectCode, formatCountdown, formatDateTime } from '@/lib/format';
import { connectLink, keyFromHash, shareLink } from '@/lib/links';
import { getClaimToken, getOwnerToken, getThemeChoice, setClaimToken, setOwnerToken, setThemeChoice } from '@/lib/storage';

describe('format', () => {
  it('formats byte sizes', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(10 * 1024 * 1024)).toBe('10 MB');
  });

  it('formats countdowns', () => {
    const now = Date.parse('2026-10-19T20:00:00Z');
    expect(formatCountdown('2026-10-20T19:59:57Z', now)).toBe('23:59:57');
    expect(formatCountdown('2026-10-22T20:00:00Z', now)).toBe('3 days 00:00:00');
    expect(formatCountdown('2026-10-19T19:00:00Z', now)).toBe('00:00:00');
  });

  it('formats dates, codes and long links', () => {
    // the day depends on the time zone of the machine that runs the test
    expect(formatDateTime('2026-10-19T20:05:00Z')).toMatch(/Oct (19|20), 2026/);
    expect(formatConnectCode('abcdef')).toBe('ABC-DEF');
    expect(formatConnectCode('ab')).toBe('AB');
  });
});

describe('links', () => {
  it('builds and parses share links', () => {
    const key = 'A'.repeat(43);
    expect(shareLink('id-1', key, 'https://x.test')).toBe(`https://x.test/b/id-1#${key}`);
    expect(keyFromHash(`#${key}`)).toBe(key);
    expect(keyFromHash(key)).toBe(key);
    expect(keyFromHash('#bad!chars')).toBeNull();
    expect(keyFromHash('')).toBeNull();
    // outside the demo a key in the query string is never used: it has already reached the server
    expect(keyFromHash('', `?k=${key}`)).toBeNull();
    expect(connectLink('https://x.test')).toBe('https://x.test/connect');
  });
});

describe('storage', () => {
  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('keeps owner tokens in localStorage and claims in sessionStorage', () => {
    setOwnerToken('b1', 'owner');
    setClaimToken('b1', 'claim');
    expect(getOwnerToken('b1')).toBe('owner');
    expect(getClaimToken('b1')).toBe('claim');
    expect(localStorage.getItem('bridge.owner.b1')).toBe('owner');
    expect(sessionStorage.getItem('bridge.claim.b1')).toBe('claim');
    setOwnerToken('b1', null);
    setClaimToken('b1', null);
    expect(getOwnerToken('b1')).toBeNull();
    expect(getClaimToken('b1')).toBeNull();
  });

  it('stores the theme choice, defaulting to auto', () => {
    expect(getThemeChoice()).toBe('auto');
    setThemeChoice('dark');
    expect(getThemeChoice()).toBe('dark');
    setThemeChoice('auto');
    expect(localStorage.getItem('bridge.theme')).toBeNull();
  });
});

describe('HttpTransport', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sends JSON with bearer tokens and parses responses', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ bridgeId: 'x', ownerToken: 'o', createdAt: 'now', expiresAt: 'later', maxViews: 1, mode: 'secret' }), { status: 201, headers: { 'content-type': 'application/json' } }));
    const t = new HttpTransport('/api');
    const created = await t.createBridge(3600, 1, 'secret');
    expect(created.bridgeId).toBe('x');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/bridges');
    expect(init.method).toBe('POST');
    expect((init.headers as Headers).get('content-type')).toBe('application/json');

    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await expect(t.deleteBridge('b/1', 'tok')).resolves.toBeUndefined();
    const [delUrl, delInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(delUrl).toBe('/api/bridges/b%2F1');
    expect((delInit.headers as Headers).get('authorization')).toBe('Bearer tok');
  });

  it('a request that gets no answer says where it was going and what the browser said, and nothing that names a bridge', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Load failed'));
    const t = new HttpTransport('https://bridge.example.com/api');
    const error = await t.claim('secret-bridge-id').catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ code: 'network', message: 'We could not reach the bridge. Try again.', detail: 'bridge.example.com: TypeError' });
    expect((error as ApiError).detail).not.toContain('secret-bridge-id');
    // a relative address (the website) names its own host
    fetchMock.mockRejectedValue(new DOMException('aborted', 'AbortError'));
    const site = await new HttpTransport('/api').claim('b').catch((cause: unknown) => cause);
    expect((site as ApiError).detail).toBe(`${window.location.host}: AbortError`);
  });

  it('maps API errors and network failures', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: 'view_limit', message: 'All used' }), { status: 410 }));
    const t = new HttpTransport('/api');
    await expect(t.claim('b')).rejects.toMatchObject({ code: 'view_limit', message: 'All used', status: 410 });

    fetchMock.mockResolvedValueOnce(new Response('oops', { status: 413 }));
    await expect(t.claim('b')).rejects.toMatchObject({ code: 'payload_too_large' });

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: 'weird' }), { status: 500 }));
    await expect(t.claim('b')).rejects.toMatchObject({ code: 'internal' });

    fetchMock.mockRejectedValueOnce(new TypeError('offline'));
    const error = await t.claim('b').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe('network');
  });
});

describe('download', () => {
  it('downloads through an anchor when no host runtime is present', async () => {
    const { saveFile } = await import('@/lib/download');
    const createObjectURL = vi.fn(() => 'blob:test');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    vi.useFakeTimers();
    await saveFile('secret.txt', new Blob(['hello']));
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
    vi.runAllTimers();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:test');
    vi.useRealTimers();
    click.mockRestore();
    vi.unstubAllGlobals();
  });

});

describe('clipboard', () => {
  it('falls back to execCommand without the async clipboard API', async () => {
    const { copyText } = await import('@/lib/clipboard');
    const original = navigator.clipboard;
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    const exec = vi.fn(() => true);
    Object.defineProperty(document, 'execCommand', { value: exec, configurable: true });
    await expect(copyText('abc')).resolves.toBe(true);
    expect(exec).toHaveBeenCalledWith('copy');
    Object.defineProperty(navigator, 'clipboard', { value: original, configurable: true });
  });
});

describe('format edge cases', () => {
  it('handles units, long countdowns and short codes', () => {
    expect(formatBytes(5 * 1024 ** 3)).toBe('5.0 GB');
    expect(formatCountdown(new Date(0).toISOString(), 10_000)).toBe('00:00:00');
    expect(formatCountdown(new Date(3 * 86_400_000 + 3_600_000).toISOString(), 0)).toBe('3 days 01:00:00');
    expect(formatConnectCode('ab')).toBe('AB');
  });
});

describe('send error wording', () => {
  it('explains size, storage, rate and network problems and falls back otherwise', async () => {
    const { sendErrorText } = await import('@/lib/errors');
    expect(sendErrorText(new ApiError('payload_too_large', 'x', 413), 'f')).toMatch(/larger than the server accepts/);
    expect(sendErrorText(new ApiError('storage_full', 'The demo storage is full.', 507), 'f')).toBe('The demo storage is full.');
    expect(sendErrorText(new ApiError('rate_limited', 'x', 429), 'f')).toMatch(/Too many requests/);
    expect(sendErrorText(new ApiError('network', 'Offline.'), 'f')).toBe('Offline.');
    expect(sendErrorText(new ApiError('forbidden', 'x', 403), 'fallback')).toBe('fallback');
    expect(sendErrorText(new Error('boom'), 'fallback')).toBe('fallback');
  });
});

describe('flows', () => {
  it('counts a chat as done once the other person has written', async () => {
    const { ownerProgress, FLOWS } = await import('@/lib/flows');
    expect(ownerProgress('chat', { views: 0, guestMessages: 0 })).toBe(2);
    expect(ownerProgress('chat', { views: 1, guestMessages: 0 })).toBe(4);
    expect(ownerProgress('chat', { views: 1, guestMessages: 1 })).toBe(FLOWS.chat.steps.length);
  });
});

describe('random ids and codes', () => {
  it('draws from the right alphabets', async () => {
    const { CONNECT_CODE_ALPHABET, randomConnectCode, randomId } = await import('@/crypto');
    expect(CONNECT_CODE_ALPHABET).toHaveLength(24);
    expect(CONNECT_CODE_ALPHABET).not.toMatch(/[IO01]/);
    for (let i = 0; i < 50; i += 1) {
      const code = randomConnectCode();
      expect(code).toHaveLength(6);
      expect([...code].every((letter) => CONNECT_CODE_ALPHABET.includes(letter))).toBe(true);
    }
    expect(randomId(27)).toMatch(/^[A-Za-z0-9_-]{27}$/);
    expect(randomId()).not.toBe(randomId());
  });
});

