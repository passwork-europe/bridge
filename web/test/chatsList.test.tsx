// SPDX-License-Identifier: AGPL-3.0-only
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { generateBridgeKey } from '@/crypto';
import { forgetMadeChat, madeChats, rememberMadeChat } from '@/lib/chatList';
import { createOfflineStore, memoryBackend, setOfflineStoreForTests, type OfflineStore } from '@/offline';
import { ChatsPage } from '@/pages/ChatsPage';

let store: OfflineStore;
const HOUR = 3_600_000;

async function keep(bridgeId: string, role: 'owner' | 'guest', expiresAt: number): Promise<void> {
  const { key } = await generateBridgeKey();
  await store.save({ bridgeId, role, key, token: 't', expiresAt, lastSeenAt: Date.now(), maxViews: 2, views: 1, messages: [] });
}

beforeEach(() => {
  vi.stubEnv('VITE_OFFLINE_CHAT', '1');
  localStorage.clear();
  store = createOfflineStore(memoryBackend());
  setOfflineStoreForTests(store);
});

afterEach(() => {
  cleanup();
  setOfflineStoreForTests(null);
  vi.unstubAllEnvs();
});

describe('the chats this device made (docs/specs/chats-list.md CHATS-DATA-01…03)', () => {
  it('remembers an id and a time, forgets one, and drops the ended', () => {
    rememberMadeChat({ bridgeId: 'a', expiresAt: Date.now() + HOUR });
    rememberMadeChat({ bridgeId: 'b', expiresAt: Date.now() - 1 });
    expect(madeChats().map((c) => c.bridgeId)).toEqual(['a']);
    forgetMadeChat('a');
    expect(madeChats()).toEqual([]);
  });

  it('holds nothing but ids and times, and survives broken storage', () => {
    rememberMadeChat({ bridgeId: 'a', expiresAt: Date.now() + HOUR });
    expect(Object.keys(JSON.parse(localStorage.getItem('bridge.chats') ?? '[]')[0] as object).sort()).toEqual(['bridgeId', 'expiresAt']);
    localStorage.setItem('bridge.chats', '{not json');
    expect(madeChats()).toEqual([]);
  });

  it('lists what the offline store keeps, soonest end first, and wipes what has ended', async () => {
    await keep('late', 'guest', Date.now() + 2 * HOUR);
    await keep('soon', 'owner', Date.now() + HOUR);
    await keep('over', 'owner', Date.now() - 1);
    expect((await store.list()).map((c) => c.bridgeId)).toEqual(['soon', 'late']);
    expect(await store.has('over')).toBe(false);
  });
});

describe('the chats page (CHATS-LIST-01…06)', () => {
  const show = (): void => {
    render(
      <MemoryRouter>
        <ChatsPage />
      </MemoryRouter>,
    );
  };

  it('opens a kept chat from its row and lists a chat that waits for its link, dimmed and not a link', async () => {
    await keep('kept1', 'owner', Date.now() + HOUR);
    rememberMadeChat({ bridgeId: 'kept1', expiresAt: Date.now() + HOUR });
    rememberMadeChat({ bridgeId: 'link1', expiresAt: Date.now() + HOUR });
    show();
    const kept = await screen.findByTestId('chat-row-kept');
    expect(kept.getAttribute('href')).toBe('/b/kept1');
    const waiting = screen.getByTestId('chat-row-link');
    expect(waiting.tagName).not.toBe('A');
    expect(screen.getAllByTestId(/chat-row/)).toHaveLength(2);
  });

  it('says so when there is nothing', async () => {
    show();
    expect(await screen.findByTestId('chats-empty')).toBeTruthy();
  });

  it('offline: shows only what is kept, under a note', async () => {
    await keep('kept1', 'guest', Date.now() + HOUR);
    rememberMadeChat({ bridgeId: 'link1', expiresAt: Date.now() + HOUR });
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    show();
    await screen.findByTestId('chat-row-kept');
    expect(screen.getByTestId('chats-offline')).toBeTruthy();
    expect(screen.queryByTestId('chat-row-link')).toBeNull();
    await waitFor(() => { expect(screen.getAllByTestId(/chat-row/)).toHaveLength(1); });
  });
});
