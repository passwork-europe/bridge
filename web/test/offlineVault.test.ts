// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, describe, expect, it, vi } from 'vitest';

import { nativeVault } from '@/offline/vault';

type Win = { bridgeApp?: unknown; webkit?: unknown };
const win = window as unknown as Win;

afterEach(() => {
  delete win.bridgeApp;
  delete win.webkit;
});

function installShell(reply: (message: unknown) => unknown): ReturnType<typeof vi.fn> {
  const post = vi.fn((message: unknown) => Promise.resolve(reply(message)));
  win.bridgeApp = { platform: 'ios', server: 'https://bridge.example.com' };
  win.webkit = { messageHandlers: { bridgeKeychain: { postMessage: post } } };
  return post;
}

describe('the app Keychain handler (CHAT-OF-12)', () => {
  it('is absent in a browser', () => {
    expect(nativeVault()).toBeNull();
  });

  it('is absent in an app that has no handler', () => {
    win.bridgeApp = { platform: 'ios', server: 'https://bridge.example.com' };
    expect(nativeVault()).toBeNull();
  });

  it('puts, gets and deletes a key by the bridge id and nothing else', async () => {
    const held = new Map<string, string>();
    const post = installShell((message) => {
      const { op, id, value } = message as { op: string; id: string; value?: string };
      if (op === 'put') {
        held.set(id, value ?? '');
        return true;
      }
      if (op === 'get') return held.get(id) ?? null;
      held.delete(id);
      return true;
    });
    const vault = nativeVault();
    expect(vault).not.toBeNull();
    await vault?.put('abc', 'KEY');
    expect(post).toHaveBeenCalledWith({ op: 'put', id: 'abc', value: 'KEY' });
    expect(await vault?.get('abc')).toBe('KEY');
    await vault?.delete('abc');
    expect(await vault?.get('abc')).toBeNull();
  });

  it('fails a put the Keychain did not accept', async () => {
    installShell(() => null);
    await expect(nativeVault()?.put('abc', 'KEY')).rejects.toThrow();
  });
});

describe('where the offline copy is offered (CHAT-OF-13)', () => {
  it('is offered to an app installed from TestFlight and to no other', async () => {
    const { offlineChatEnabled } = await import('@/offline');
    expect(offlineChatEnabled()).toBe(false);
    win.bridgeApp = { platform: 'ios', server: 'https://bridge.example.com' };
    expect(offlineChatEnabled()).toBe(false);
    win.bridgeApp = { platform: 'ios', server: 'https://bridge.example.com', testFlight: false };
    expect(offlineChatEnabled()).toBe(false);
    win.bridgeApp = { platform: 'ios', server: 'https://bridge.example.com', testFlight: true };
    expect(offlineChatEnabled()).toBe(false);
    win.webkit = { messageHandlers: { bridgeKeychain: { postMessage: vi.fn() } } };
    expect(offlineChatEnabled()).toBe(true);
  });
});
