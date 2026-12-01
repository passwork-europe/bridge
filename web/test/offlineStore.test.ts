// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';

import { importBridgeKey, generateBridgeKey } from '@/crypto';
import { createOfflineStore, isExpired, memoryBackend, type KeyVault, type OfflineCopy } from '@/offline';

const BRIDGE = 'abc123';
const NOW = 1_800_000_000_000;

async function copyOf(overrides: Partial<OfflineCopy> = {}): Promise<OfflineCopy> {
  const { key } = await generateBridgeKey();
  return { bridgeId: BRIDGE, role: 'owner', key, token: 'tok', expiresAt: NOW + 3_600_000, lastSeenAt: NOW, maxViews: 2, views: 0, messages: [], ...overrides };
}

describe('the offline copy: the clock (CHAT-OF-06)', () => {
  it('lives until the chat ends by the device clock', () => {
    expect(isExpired({ expiresAt: NOW + 1000, lastSeenAt: NOW }, NOW)).toBe(false);
    expect(isExpired({ expiresAt: NOW + 1000, lastSeenAt: NOW }, NOW + 1000)).toBe(true);
  });

  it('is over when the clock was put back but the device was once online past the end', () => {
    expect(isExpired({ expiresAt: NOW + 1000, lastSeenAt: NOW + 5000 }, NOW - 86_400_000)).toBe(true);
  });
});

describe('the offline copy: the store', () => {
  it('keeps a copy and gives it back while its chat lives', async () => {
    const store = createOfflineStore(memoryBackend());
    await store.save(await copyOf());
    expect(await store.has(BRIDGE)).toBe(true);
    expect((await store.load(BRIDGE, NOW + 10))?.token).toBe('tok');
  });

  it('wipes a copy that has outlived its chat when it is asked for (CHAT-OF-05)', async () => {
    const store = createOfflineStore(memoryBackend());
    await store.save(await copyOf());
    expect(await store.load(BRIDGE, NOW + 3_600_000)).toBeNull();
    expect(await store.has(BRIDGE)).toBe(false);
  });

  it('wipes every copy past its time on a sweep and leaves the others', async () => {
    const store = createOfflineStore(memoryBackend());
    await store.save(await copyOf({ bridgeId: 'old', expiresAt: NOW + 10 }));
    await store.save(await copyOf({ bridgeId: 'live' }));
    expect(await store.sweep(NOW + 20)).toEqual(['old']);
    expect(await store.has('old')).toBe(false);
    expect(await store.has('live')).toBe(true);
  });

  it('wipes the key, the messages and the token together', async () => {
    const backend = memoryBackend();
    const store = createOfflineStore(backend);
    await store.save(await copyOf());
    await store.wipe(BRIDGE);
    expect(await backend.get(BRIDGE)).toBeNull();
    expect(await backend.keys()).toEqual([]);
  });

  it('refresh stores what the server said and never moves the clock guard back', async () => {
    const store = createOfflineStore(memoryBackend());
    await store.save(await copyOf({ lastSeenAt: NOW + 500 }));
    await store.refresh(BRIDGE, { messages: [{ id: 'm1', kind: 'text', from: 'guest', createdAt: '2026-11-11T00:00:00.000Z', body: 'cipher' } as never], views: 1, maxViews: 2, seenAt: NOW });
    const copy = await store.load(BRIDGE, NOW);
    expect(copy?.messages).toHaveLength(1);
    expect(copy?.views).toBe(1);
    expect(copy?.lastSeenAt).toBe(NOW + 500);
  });

  it('leaves a chat with no copy alone: refresh creates nothing', async () => {
    const store = createOfflineStore(memoryBackend());
    await store.refresh('none', { messages: [], views: 0, maxViews: 1, seenAt: NOW });
    expect(await store.has('none')).toBe(false);
  });
});

describe('the offline copy: the key (CHAT-OF-02)', () => {
  it('is a key that cannot be exported, and holds no plaintext marker', async () => {
    const copy = await copyOf();
    await expect(crypto.subtle.exportKey('raw', copy.key)).rejects.toThrow();
    const again = await importBridgeKey((await generateBridgeKey()).encoded);
    expect(again.extractable).toBe(false);
    expect(Object.keys(copy)).not.toContain('encodedKey');
  });
});

describe('the offline copy: nothing is brought back (CHAT-OF-05)', () => {
  it('a refresh that comes after a wipe creates nothing', async () => {
    const store = createOfflineStore(memoryBackend());
    await store.save(await copyOf());
    await store.wipe(BRIDGE);
    await store.refresh(BRIDGE, { messages: [], views: 1, maxViews: 2, seenAt: NOW });
    expect(await store.has(BRIDGE)).toBe(false);
  });

  it('a refresh after the end wipes the copy instead of renewing it', async () => {
    const store = createOfflineStore(memoryBackend());
    await store.save(await copyOf());
    await store.refresh(BRIDGE, { messages: [], views: 1, maxViews: 2, seenAt: NOW + 3_600_000 });
    expect(await store.has(BRIDGE)).toBe(false);
  });
});

describe('the offline copy: the key in the Keychain (CHAT-OF-12)', () => {
  function fakeVault(): { vault: KeyVault; held: Map<string, string> } {
    const held = new Map<string, string>();
    return {
      held,
      vault: {
        put: (id, raw) => {
          held.set(id, raw);
          return Promise.resolve();
        },
        get: (id) => Promise.resolve(held.get(id) ?? null),
        delete: (id) => {
          held.delete(id);
          return Promise.resolve();
        },
      },
    };
  }

  it('keeps the key in the vault and none of it in the page storage, and opens the copy with it', async () => {
    const backend = memoryBackend();
    const { vault, held } = fakeVault();
    const store = createOfflineStore(backend, vault);
    const { key, encoded } = await generateBridgeKey();
    await store.save(await copyOf({ key }), encoded);
    expect((await backend.get(BRIDGE))?.key).toBeNull();
    expect(held.get(BRIDGE)).toBe(encoded);
    const opened = await store.load(BRIDGE, NOW + 10);
    expect(opened?.key.extractable).toBe(false);
    expect(opened?.token).toBe('tok');
  });

  it('keeps nothing when the key is missing or the vault refuses', async () => {
    const backend = memoryBackend();
    const { vault } = fakeVault();
    await expect(createOfflineStore(backend, vault).save(await copyOf())).rejects.toThrow();
    const refusing: KeyVault = { put: () => Promise.reject(new Error('no')), get: () => Promise.resolve(null), delete: () => Promise.resolve() };
    await expect(createOfflineStore(backend, refusing).save(await copyOf(), 'KEY')).rejects.toThrow();
    expect(await backend.keys()).toEqual([]);
  });

  it('wipes the vault and the storage together, and a copy whose key is gone is wiped on load', async () => {
    const backend = memoryBackend();
    const { vault, held } = fakeVault();
    const store = createOfflineStore(backend, vault);
    await store.save(await copyOf(), (await generateBridgeKey()).encoded);
    await store.wipe(BRIDGE);
    expect(held.size).toBe(0);
    expect(await backend.keys()).toEqual([]);
    await store.save(await copyOf(), (await generateBridgeKey()).encoded);
    held.clear();
    expect(await store.load(BRIDGE, NOW + 10)).toBeNull();
    expect(await backend.keys()).toEqual([]);
  });

  it('does not wipe the copy or its drafts when the vault errors (a locked Keychain is not "no key")', async () => {
    const backend = memoryBackend();
    const { vault } = fakeVault();
    await createOfflineStore(backend, vault).save(await copyOf(), (await generateBridgeKey()).encoded);
    const locked: KeyVault = { put: vault.put, delete: vault.delete, get: () => Promise.reject(new Error('locked')) };
    await createOfflineStore(backend, locked).load(BRIDGE, NOW + 10).catch(() => undefined);
    expect(await backend.keys()).toEqual([BRIDGE]);
  });

  it('removes the key at the end of the chat when a refresh finds it over', async () => {
    const backend = memoryBackend();
    const { vault, held } = fakeVault();
    const store = createOfflineStore(backend, vault);
    await store.save(await copyOf(), (await generateBridgeKey()).encoded);
    await store.refresh(BRIDGE, { messages: [], views: 0, maxViews: 2, seenAt: NOW + 3_600_000 });
    expect(held.size).toBe(0);
    expect(await backend.keys()).toEqual([]);
  });
});
