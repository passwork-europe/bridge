// SPDX-License-Identifier: AGPL-3.0-only
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MemoryTransport } from '@/api/memory';

const memory = new MemoryTransport();
vi.mock('@transport', () => ({ get transport() { return memory; } }));

import { ToastProvider } from '@/components/Toast';
import { SharedLine } from '@/components/SharedLine';
import { SharedList } from '@/components/SharedList';
import { rememberMadeChat, madeChats } from '@/lib/chatList';
import { forgetMadeLink, madeLinks, rememberMadeLink } from '@/lib/linkList';
import { setOwnerToken, getOwnerToken } from '@/lib/storage';
import { SharedPage } from '@/pages/SharedPage';
import { AppRoutes } from '@/App';

const HOUR = 3_600_000;

beforeEach(() => {
  localStorage.clear();
});
afterEach(cleanup);

/** A real bridge on the in-memory server, remembered the way creating one remembers it. */
async function made(kind: 'password' | 'file' | 'chat', views = 3): Promise<string> {
  const created = await memory.createBridge(86_400, views, kind === 'chat' ? 'chat' : 'secret');
  setOwnerToken(created.bridgeId, created.ownerToken);
  const expiresAt = Date.parse(created.expiresAt);
  if (kind === 'chat') rememberMadeChat({ bridgeId: created.bridgeId, expiresAt });
  else rememberMadeLink({ bridgeId: created.bridgeId, kind, expiresAt, maxViews: views });
  return created.bridgeId;
}

describe('the links this device made (docs/specs/shared.md SHARED-DATA-01…03)', () => {
  it('remembers an id, a kind, an end and a view count, forgets one, and drops the ended', () => {
    rememberMadeLink({ bridgeId: 'a', kind: 'password', expiresAt: Date.now() + HOUR, maxViews: 1 });
    rememberMadeLink({ bridgeId: 'b', kind: 'file', expiresAt: Date.now() - 1, maxViews: 5 });
    expect(madeLinks().map((l) => l.bridgeId)).toEqual(['a']);
    forgetMadeLink('a');
    expect(madeLinks()).toEqual([]);
  });

  it('holds no key, no token and no word of the secret, and survives broken storage', () => {
    rememberMadeLink({ bridgeId: 'a', kind: 'password', expiresAt: Date.now() + HOUR, maxViews: 1 });
    const stored = JSON.parse(localStorage.getItem('bridge.links') ?? '[]') as object[];
    expect(Object.keys(stored[0] as object).sort()).toEqual(['bridgeId', 'expiresAt', 'kind', 'maxViews']);
    localStorage.setItem('bridge.links', '{not json');
    expect(madeLinks()).toEqual([]);
    localStorage.setItem('bridge.links', JSON.stringify([{ bridgeId: 'x', kind: 'weird', expiresAt: 1, maxViews: 1 }]));
    expect(madeLinks()).toEqual([]);
  });
});

describe('the list (SHARED-LIST-01…08)', () => {
  const show = (scope: 'links' | 'chats' | 'all'): void => {
    render(
      <MemoryRouter>
        <ToastProvider>
          <SharedList scope={scope} />
        </ToastProvider>
      </MemoryRouter>,
    );
  };

  it('shows nothing under a tool that has nothing to list', () => {
    show('links');
    expect(screen.queryByTestId('shared-list')).toBeNull();
    expect(screen.queryByTestId('shared-empty')).toBeNull();
  });

  it('lists only links under the Password tool and only chats under the Chat tool', async () => {
    await made('password');
    await made('chat');
    show('links');
    expect(await screen.findAllByTestId('shared-link')).toHaveLength(1);
    expect(screen.queryByTestId('shared-chat')).toBeNull();
    cleanup();
    show('chats');
    expect(await screen.findAllByTestId('shared-chat')).toHaveLength(1);
    expect(screen.queryByTestId('shared-link')).toBeNull();
  });

  it('asks before it revokes, puts the focus on Cancel, and keeps the link when the person cancels', async () => {
    const id = await made('password');
    show('links');
    await userEvent.click(await screen.findByTestId('shared-revoke'));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(madeLinks().map((l) => l.bridgeId)).toEqual([id]);
    expect(getOwnerToken(id)).not.toBeNull();
  });

  it('revokes: the bridge is deleted on the server and the row, the token and the entry go', async () => {
    const id = await made('password');
    show('links');
    await userEvent.click(await screen.findByTestId('shared-revoke'));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Revoke link' }));
    await waitFor(() => { expect(screen.queryByTestId('shared-link')).toBeNull(); });
    expect(madeLinks()).toEqual([]);
    expect(getOwnerToken(id)).toBeNull();
    await expect(memory.preview(id)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('ends a chat the same way', async () => {
    const id = await made('chat');
    show('chats');
    await userEvent.click(await screen.findByTestId('shared-end'));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'End chat' }));
    await waitFor(() => { expect(madeChats()).toEqual([]); });
    await expect(memory.preview(id)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('keeps the row and says so when the server cannot be reached', async () => {
    const id = await made('password');
    const failing = vi.spyOn(memory, 'deleteBridge').mockRejectedValueOnce(Object.assign(new Error('offline'), { name: 'ApiError', code: 'network', status: 0 }));
    show('links');
    await userEvent.click(await screen.findByTestId('shared-revoke'));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Revoke link' }));
    expect(await screen.findByText(/Couldn't revoke the link/)).toBeTruthy();
    expect(madeLinks().map((l) => l.bridgeId)).toEqual([id]);
    failing.mockRestore();
  });

  it('drops a link the server no longer has, and fills in the views left of one it has', async () => {
    const gone = await made('password');
    const alive = await made('file', 5);
    await memory.deleteBridge(gone, getOwnerToken(gone) ?? '');
    show('links');
    expect(await screen.findByText(/5 views · /)).toBeTruthy();
    await waitFor(() => { expect(madeLinks().map((l) => l.bridgeId)).toEqual([alive]); });
  });

  it('keeps a chat whose devices have all joined: it is still open and can be ended (SHARED-LIST-06)', async () => {
    const id = await made('chat', 1);
    await memory.claim(id);
    await expect(memory.preview(id)).rejects.toMatchObject({ code: 'view_limit' });
    show('chats');
    expect(await screen.findByTestId('shared-end')).toBeTruthy();
    await expect(memory.preview(id)).rejects.toMatchObject({ code: 'view_limit' });
    expect(madeChats().map((c) => c.bridgeId)).toEqual([id]);
    expect(screen.getByTestId('shared-end')).toBeTruthy();
  });
});

describe('the Shared page and the quiet line (SHARED-PAGE-01…03, SHARED-LINE-01…03)', () => {
  it('says kindly that nothing is shared yet', async () => {
    render(
      <MemoryRouter>
        <ToastProvider>
          <SharedPage />
        </ToastProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByTestId('shared-empty')).toBeTruthy();
  });

  it('lists links and chats under their own headings', async () => {
    await made('password');
    await made('chat');
    render(
      <MemoryRouter>
        <ToastProvider>
          <SharedPage />
        </ToastProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByRole('heading', { name: 'Links' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Chats' })).toBeTruthy();
    expect(screen.queryByTestId('shared-empty')).toBeNull();
  });

  it('shows “Shared · N” only when there is something (the style sheet hides it in the phone own bar, which has the tab)', async () => {
    const line = (): ReturnType<typeof render> =>
      render(
        <MemoryRouter>
          <Routes>
            <Route path="*" element={<SharedLine />} />
          </Routes>
        </MemoryRouter>,
      );
    line();
    expect(screen.queryByTestId('shared-line')).toBeNull();
    cleanup();
    await made('password');
    await made('chat');
    line();
    expect(screen.getByTestId('shared-line').textContent).toContain('Shared · 2');
    expect(screen.getByTestId('shared-line').getAttribute('href')).toBe('/shared');
  });
});

describe('the Shared tab of the iPhone app (SHARED-TAB-01…03)', () => {
  it('is always in the bar, with nothing shared too, and opens the page with its kind empty state', async () => {
    (window as unknown as { bridgeApp: unknown }).bridgeApp = { platform: 'ios', server: 'https://example.test' };
    try {
      render(
        <MemoryRouter initialEntries={['/']}>
          <AppRoutes />
        </MemoryRouter>,
      );
      const tab = screen.getByTestId('app-shared-row');
      expect(tab).toHaveAccessibleName('Shared');
      await userEvent.click(tab);
      expect(await screen.findByTestId('shared-empty')).toBeTruthy();
      expect(screen.getByText('Nothing shared yet')).toBeTruthy();
    } finally {
      delete (window as unknown as { bridgeApp?: unknown }).bridgeApp;
    }
  });
});
