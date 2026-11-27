// SPDX-License-Identifier: AGPL-3.0-only
import { cleanup, render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/api/types';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { LinkOptions } from '@/components/LinkOptions';
import { OfflineCopyNote } from '@/components/OfflineCopyNote';
import { generateBridgeKey } from '@/crypto';
import { offlineOfferFromHash, shareLink } from '@/lib/links';
import { createOfflineStore, memoryBackend, setOfflineStoreForTests, sweepOfflineCopies, type OfflineStore } from '@/offline';
import { useBridge } from '@/pages/useBridge';

const getBridge = vi.fn();
const { ApiError: ApiErrorForMock } = await vi.importActual<typeof import('@/api/types')>('@/api/types');
vi.mock('@/api/transport', () => ({
  transport: {
    getBridge: (...args: unknown[]) => getBridge(...args) as unknown,
    subscribe: () => () => undefined,
    subscribePush: () => Promise.resolve(),
    claim: () => Promise.reject(new ApiErrorForMock('network', 'down')),
  },
}));

const BRIDGE = 'chat-offline-1';
let store: OfflineStore;

async function keep(): Promise<void> {
  const { key } = await generateBridgeKey();
  await store.save({ bridgeId: BRIDGE, role: 'owner', key, token: 'owner-token', expiresAt: Date.now() + 3_600_000, lastSeenAt: Date.now(), maxViews: 2, views: 1, messages: [{ id: 'm1', kind: 'text', from: 'guest', createdAt: '2026-11-11T00:00:00.000Z', body: 'cipher' } as never] });
}

beforeEach(() => {
  store = createOfflineStore(memoryBackend());
  setOfflineStoreForTests(store);
  localStorage.setItem(`bridge.owner.${BRIDGE}`, 'owner-token');
  getBridge.mockReset();
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  setOfflineStoreForTests(null);
  localStorage.clear();
});

describe('the options panel: Available offline (CHAT-OF-01)', () => {
  const props = { ttl: 86_400, onTtl: () => undefined, views: 1, onViews: () => undefined, counts: 'devices' } as const;

  it('has no checkbox where the feature is not offered', async () => {
    render(<LinkOptions {...props} />);
    await userEvent.setup().click(screen.getByTestId('options'));
    expect(screen.queryByTestId('offline-option')).toBeNull();
  });

  it('shows the checkbox, off by default, with the plain warning, and says Offline on the pill once ticked', async () => {
    const onOffline = vi.fn();
    const { rerender } = render(<LinkOptions {...props} offline={false} onOffline={onOffline} />);
    const user = userEvent.setup();
    await user.click(screen.getByTestId('options'));
    const box = screen.getByRole('checkbox');
    expect(box).not.toBeChecked();
    expect(screen.getByTestId('offline-option')).toHaveTextContent("Deleting the chat can't reach a device that is offline.");
    expect(screen.getByTestId('options')).not.toHaveTextContent('Offline');
    await user.click(box);
    expect(onOffline).toHaveBeenCalledWith(true);
    rerender(<LinkOptions {...props} offline onOffline={onOffline} />);
    expect(screen.getByTestId('options')).toHaveTextContent('1 day · 1 device · Offline');
  });
});

describe('the offline copy button (CHAT-OF-09)', () => {
  it('is a square icon button that opens a card saying a copy is kept, and removes it on one press', async () => {
    const onRemove = vi.fn();
    const user = userEvent.setup();
    render(<OfflineCopyNote showingCopy={false} waiting={0} onRemove={onRemove} buttonClassName="b" />);
    expect(screen.queryByTestId('offline-copy-note')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Offline copy on this device' }));
    expect(screen.getByTestId('offline-copy-note')).toHaveTextContent('Offline copy on this device');
    await user.click(screen.getByRole('button', { name: 'Remove from this device' }));
    expect(onRemove).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('offline-copy-note')).toBeNull();
  });

  it('closes on Escape and says plainly when the copy is what is on the screen', async () => {
    const user = userEvent.setup();
    render(<OfflineCopyNote showingCopy waiting={2} onRemove={() => undefined} buttonClassName="b" />);
    expect(screen.getByTestId('offline-copy')).toHaveAttribute('data-attention', 'true');
    await user.click(screen.getByTestId('offline-copy'));
    expect(screen.getByTestId('offline-copy-note')).toHaveTextContent('Offline. Showing the copy on this device.');
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('offline-copy-note')).toBeNull();
  });
});

describe('opening a chat with no connection (CHAT-OF-03)', () => {
  it('shows the copy this device keeps', async () => {
    vi.stubEnv('VITE_OFFLINE_CHAT', '1');
    await keep();
    getBridge.mockRejectedValue(new ApiError('network', 'down'));
    const { result } = renderHook(() => useBridge(BRIDGE));
    await waitFor(() => { expect(result.current.status).toBe('ready'); });
    expect(result.current.fromCopy).toBe(true);
    expect(result.current.view?.messages).toHaveLength(1);
    expect(result.current.role).toBe('owner');
  });

  it('does not read a copy when the build does not offer the feature', async () => {
    await keep();
    getBridge.mockRejectedValue(new ApiError('network', 'down'));
    const { result } = renderHook(() => useBridge(BRIDGE));
    await waitFor(() => { expect(result.current.status).toBe('error'); });
    expect(result.current.fromCopy).toBe(false);
  });

  it('shows the network error when there is no copy', async () => {
    vi.stubEnv('VITE_OFFLINE_CHAT', '1');
    getBridge.mockRejectedValue(new ApiError('network', 'down'));
    const { result } = renderHook(() => useBridge(BRIDGE));
    await waitFor(() => { expect(result.current.status).toBe('error'); });
    expect(result.current.error).toBe('network');
  });
});

describe('the copy is read only and for the owner only (CHAT-OF-03)', () => {
  it('sends nothing and deletes nothing while the copy is showing', async () => {
    vi.stubEnv('VITE_OFFLINE_CHAT', '1');
    await keep();
    getBridge.mockRejectedValue(new ApiError('network', 'down'));
    const { result } = renderHook(() => useBridge(BRIDGE));
    await waitFor(() => { expect(result.current.fromCopy).toBe(true); });
    await expect(result.current.send({ id: 'x'.repeat(22), kind: 'text', body: 'b' })).rejects.toMatchObject({ code: 'network' });
    await expect(result.current.remove('m1')).rejects.toMatchObject({ code: 'network' });
  });

  it('does not open the owner copy in a guest preview', async () => {
    vi.stubEnv('VITE_OFFLINE_CHAT', '1');
    await keep();
    getBridge.mockRejectedValue(new ApiError('network', 'down'));
    const { result } = renderHook(() => useBridge(BRIDGE, true));
    await waitFor(() => { expect(result.current.status).toBe('error'); });
    expect(result.current.fromCopy).toBe(false);
  });
});

describe('a chat that is over leaves nothing (CHAT-OF-05)', () => {
  it('sweeps copies past their time at launch and only when the build offers the feature', async () => {
    await keep();
    const kept = await store.load(BRIDGE);
    if (kept === null) throw new Error('no copy');
    await store.save({ ...kept, expiresAt: Date.now() - 1 });
    await sweepOfflineCopies();
    expect(await store.has(BRIDGE)).toBe(true);
    vi.stubEnv('VITE_OFFLINE_CHAT', '1');
    await sweepOfflineCopies();
    expect(await store.has(BRIDGE)).toBe(false);
  });

  it('wipes the copy when the server says the chat is gone', async () => {
    vi.stubEnv('VITE_OFFLINE_CHAT', '1');
    await keep();
    getBridge.mockRejectedValue(new ApiError('not_found', 'gone'));
    renderHook(() => useBridge(BRIDGE));
    await waitFor(async () => { expect(await store.has(BRIDGE)).toBe(false); });
  });

  it('keeps what the server said, as it came, while the chat lives', async () => {
    vi.stubEnv('VITE_OFFLINE_CHAT', '1');
    await keep();
    getBridge.mockResolvedValue({ id: BRIDGE, createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 3_600_000).toISOString(), maxViews: 2, mode: 'chat', views: 2, role: 'owner', messages: [] });
    renderHook(() => useBridge(BRIDGE));
    await waitFor(async () => { expect((await store.load(BRIDGE))?.views).toBe(2); });
  });
});

describe('the creator\'s hint and the guest\'s consent (CHAT-OF-04, -08)', () => {
  it('adds the hint to the link only when a copy is kept, and the key stays readable', () => {
    expect(shareLink('b1', 'KEY', 'https://x.test')).toBe('https://x.test/b/b1#KEY');
    const link = shareLink('b1', 'KEY', 'https://x.test', true);
    expect(link).toBe('https://x.test/b/b1#k=KEY&o=1');
    expect(offlineOfferFromHash(new URL(link).hash)).toBe(true);
    expect(offlineOfferFromHash('#KEY')).toBe(false);
    expect(offlineOfferFromHash('#k=KEY&o=10')).toBe(false);
  });

  it('asks with two plain buttons, the second in its own words', async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<ConfirmDialog open title="Keep an offline copy on this device?" confirmLabel="Keep" cancelLabel="Not now" onConfirm={onConfirm} onCancel={onCancel} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Not now' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('opens a chat again in a new tab with the claim kept in the copy, and spends no view', async () => {
    vi.stubEnv('VITE_OFFLINE_CHAT', '1');
    localStorage.clear();
    const { key } = await generateBridgeKey();
    await store.save({ bridgeId: BRIDGE, role: 'guest', key, token: 'claim-token', expiresAt: Date.now() + 3_600_000, lastSeenAt: Date.now(), maxViews: 2, views: 1, messages: [] });
    getBridge.mockResolvedValue({ id: BRIDGE, createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 3_600_000).toISOString(), maxViews: 2, mode: 'chat', views: 1, role: 'guest', messages: [] });
    const { result } = renderHook(() => useBridge(BRIDGE));
    await waitFor(() => { expect(result.current.status).toBe('ready'); });
    expect(getBridge).toHaveBeenCalledWith(BRIDGE, 'claim-token');
    expect(result.current.role).toBe('guest');
  });
});
