// SPDX-License-Identifier: AGPL-3.0-only
import { bind } from './support/binding';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { decryptText, encryptText, generateBridgeKey } from '@/crypto';
import type { BridgeView, Message, NewMessage } from '@/api/types';
import { ChatDetails } from '@/components/ChatDetails';
import { ChatView } from '@/components/ChatView';
import { ToastProvider } from '@/components/Toast';
import { encryptFile } from '@/lib/files';

let key: CryptoKey;

/** A message id as the clients make them: 22 base64url characters. */
const id = (name: string): string => name.padEnd(22, 'x');

async function text(id: string, from: 'owner' | 'guest', body: string, at: string): Promise<Message> {
  return { id, createdAt: at, from, kind: 'text', body: await encryptText(key, body, bind(from, id, 'b1')) };
}

function viewOf(messages: Message[], role: 'owner' | 'guest' = 'owner'): BridgeView {
  return { id: 'b1', createdAt: '2026-10-20T10:00:00.000Z', expiresAt: '2099-01-01T00:00:00.000Z', maxViews: 1, mode: 'chat', views: 1, role, messages };
}

function setPointer(fine: boolean): void {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({ matches: fine && query.includes('pointer: fine'), media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }),
  });
}

function renderChat(view: BridgeView, overrides: Partial<Parameters<typeof ChatView>[0]> = {}) {
  const actions = { send: vi.fn().mockResolvedValue(undefined), sendFile: vi.fn().mockResolvedValue(undefined), fetchChunk: vi.fn(), queueText: vi.fn() };
  const share = vi.fn((close: () => void) => (
    <button type="button" onClick={close}>
      Copy link
    </button>
  ));
  const props = { view, bridgeKey: key, purpose: 'chat' as const, online: true, actions, share, onDelete: vi.fn(), onRemoveMessage: vi.fn(), ...overrides };
  render(
    <MemoryRouter>
      <ToastProvider>
        <ChatView {...props} />
      </ToastProvider>
    </MemoryRouter>,
  );
  return { actions, props };
}

beforeEach(async () => {
  ({ key } = await generateBridgeKey());
  setPointer(true);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('chat view', () => {
  it('lays messages out like Slack: avatar and name once per block, You and Guest', async () => {
    const messages = [
      await text(id('m1'), 'guest', 'first', '2026-10-20T10:00:00.000Z'),
      await text(id('m2'), 'guest', 'second, a minute later', '2026-10-20T10:01:00.000Z'),
      await text(id('m3'), 'owner', 'my reply', '2026-10-20T10:02:00.000Z'),
      await text(id('m4'), 'guest', 'much later', '2026-10-20T10:30:00.000Z'),
    ];
    renderChat(viewOf(messages));
    const rows = screen.getAllByTestId('message');
    expect(rows.map((row) => row.getAttribute('data-side'))).toEqual(['guest', 'guest', 'me', 'guest']);
    // a drawn face for each block, the same person the same face; only the ← in the head (time and devices live in the panel)
    await waitFor(() => {
      expect(rows[0]?.querySelector('img')?.getAttribute('src')).toMatch(/^data:image\/svg\+xml/);
    });
    expect(rows[3]?.querySelector('img')?.getAttribute('src')).toBe(rows[0]?.querySelector('img')?.getAttribute('src'));
    expect(rows[2]?.querySelector('img')?.getAttribute('src')).not.toBe(rows[0]?.querySelector('img')?.getAttribute('src'));
    expect(screen.getByRole('button', { name: 'Back to the start' })).toBeInTheDocument();
    expect(screen.queryByTestId('new-bridge')).not.toBeInTheDocument();
    expect(screen.queryByTestId('countdown')).not.toBeInTheDocument();
    expect(within(rows[0] as HTMLElement).getByText('Guest')).toBeInTheDocument();
    expect(within(rows[1] as HTMLElement).queryByText('Guest')).not.toBeInTheDocument();
    expect(within(rows[2] as HTMLElement).getByText('You')).toBeInTheDocument();
    expect(within(rows[3] as HTMLElement).getByText('Guest')).toBeInTheDocument();
    // every message is shown, mine too; the head's switch masks them all and shows them again
    const mine = rows[2] as HTMLElement;
    const clicker = userEvent.setup();
    await waitFor(
      () => {
        expect(within(mine).getByTestId('message-text')).toHaveTextContent('my reply');
      },
      { timeout: 8000 },
    );
    await clicker.click(screen.getByRole('button', { name: 'Hide messages' }));
    expect(within(mine).getByTestId('message-text')).toHaveTextContent(/^•+$/);
    expect(within(rows[0] as HTMLElement).getByTestId('message-text')).toHaveTextContent(/^•+$/);
    await clicker.click(screen.getByRole('button', { name: 'Show messages' }));
    await waitFor(
      () => {
        expect(within(mine).getByTestId('message-text')).toHaveTextContent('my reply');
      },
      { timeout: 8000 },
    );
    expect(screen.getByRole('textbox', { name: 'Message' })).toHaveAttribute('placeholder', 'Message Guest');
    // the decrypt effect types every message out, which takes a while when the whole suite runs at once
  }, 15_000);

  it('puts a presence dot on the face of the other side only: green while their page is open, grey once closed', async () => {
    const messages = [await text(id('m1'), 'guest', 'hi', '2026-10-20T10:00:00.000Z'), await text(id('m2'), 'owner', 'hello', '2026-10-20T10:10:00.000Z')];
    const away = { online: false, device: 'iPhone · Safari', changedAt: '2026-10-20T10:05:00.000Z' };
    renderChat(viewOf(messages), { presence: { owner: { online: true, device: 'Mac · Chrome', changedAt: null }, guest: away } });
    const rows = screen.getAllByTestId('message');
    expect(within(rows[0] as HTMLElement).getByTestId('presence-dot')).toHaveAttribute('data-online', 'false');
    expect(within(rows[1] as HTMLElement).queryByTestId('presence-dot')).not.toBeInTheDocument();
  });

  it('tells in the panel who is on the other side and whether they are here', () => {
    const now = new Date('2026-10-20T10:10:00.000Z').getTime();
    const base = { ...viewOf([]), createdAt: '2026-10-20T10:00:00.000Z', expiresAt: '2026-10-21T10:00:00.000Z', views: 1, maxViews: 1 };
    const side = (online: boolean, device: string | null, changedAt: string | null) => ({ online, device, changedAt });
    const { rerender } = render(
      <MemoryRouter>
        <ChatDetails view={base} now={now} purpose="chat" presence={{ owner: side(true, 'Mac · Chrome', null), guest: side(true, 'iPhone · Safari', '2026-10-20T10:01:00.000Z') }} />
      </MemoryRouter>,
    );
    expect(screen.getByText('End-to-end encrypted')).toBeInTheDocument();
    expect(screen.getByTestId('other-side')).toHaveTextContent('iPhone · Safari');
    expect(screen.getByTestId('other-presence')).toHaveTextContent('Online now');
    rerender(
      <MemoryRouter>
        <ChatDetails view={base} now={now} purpose="chat" presence={{ owner: side(true, null, null), guest: side(false, 'iPhone · Safari', '2026-10-20T10:05:00.000Z') }} />
      </MemoryRouter>,
    );
    expect(screen.getByTestId('other-presence')).toHaveTextContent('Away · left 5 min ago');
    rerender(
      <MemoryRouter>
        <ChatDetails view={{ ...base, role: 'guest' }} now={now} purpose="chat" presence={{ owner: side(false, null, null), guest: side(true, null, null) }} />
      </MemoryRouter>,
    );
    expect(screen.getByTestId('other-side')).toHaveTextContent('Host');
    expect(screen.getByTestId('other-presence')).toHaveTextContent('Not here yet');
    expect(screen.getByTestId('new-bridge')).toHaveTextContent('Create your own bridge');
    rerender(
      <MemoryRouter>
        <ChatDetails view={base} now={now} purpose="receive" presence={null} />
      </MemoryRouter>,
    );
    expect(screen.getByText('About this channel')).toBeInTheDocument();
    expect(screen.queryByTestId('other-side')).not.toBeInTheDocument();
  });

  it('keeps a text as a draft, and sends nothing, while the offline copy is on the screen (CHAT-OF-07)', async () => {
    const user = userEvent.setup();
    const { actions } = renderChat(viewOf([]), { offlineCopy: { showing: true, waiting: 0, onRemove: vi.fn() } });
    await user.type(screen.getByRole('textbox', { name: 'Message' }), 'written offline');
    await user.keyboard('{Enter}');
    await waitFor(() => {
      expect(actions.queueText).toHaveBeenCalledWith('written offline');
    });
    expect(actions.send).not.toHaveBeenCalled();
  });

  it('sends with Enter on a computer, keeps Shift+Enter for a new line, and shows the owner actions', async () => {
    const user = userEvent.setup();
    // a seat still free, so Share opens its panel
    const { actions, props } = renderChat({ ...viewOf([]), maxViews: 2 });
    expect(screen.getByText('No messages yet')).toBeInTheDocument();
    const field = screen.getByRole('textbox', { name: 'Message' });
    await user.type(field, 'line one{Shift>}{Enter}{/Shift}line two');
    expect(actions.send).not.toHaveBeenCalled();
    await user.keyboard('{Enter}');
    await waitFor(() => {
      expect(actions.send).toHaveBeenCalledTimes(1);
    });
    const sent = (actions.send.mock.calls[0] as [NewMessage])[0];
    expect(await decryptText(key, sent.body, bind('owner', sent.id, 'b1'))).toBe('line one\nline two');
    await waitFor(() => {
      expect(field).toHaveValue('');
    });
    // Share opens a dropdown right there, not another screen
    const shareButton = screen.getByTestId('share');
    expect(shareButton).toHaveAttribute('aria-expanded', 'false');
    await user.click(shareButton);
    const menu = screen.getByRole('dialog', { name: 'Share this chat' });
    expect(shareButton).toHaveAttribute('aria-expanded', 'true');
    expect(within(menu).getByRole('button', { name: 'Copy link' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(shareButton).toHaveFocus();
    // its content can close it, and so can a click outside
    await user.click(shareButton);
    await user.click(screen.getByRole('button', { name: 'Copy link' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(shareButton);
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(shareButton);
    await user.click(document.body);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(props.share).toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Delete bridge' }));
    expect(props.onDelete).toHaveBeenCalled();
  });

  it('greys Share out once the other device has joined and says why on hover and on a tap', async () => {
    const user = userEvent.setup();
    renderChat({ ...viewOf([]), maxViews: 1, views: 1 });
    const shareButton = screen.getByTestId('share');
    expect(shareButton).toHaveAttribute('aria-disabled', 'true');
    const tip = screen.getByTestId('share-blocked-tip');
    expect(tip).not.toBeVisible();
    expect(shareButton).toHaveAccessibleDescription('The other device has joined. The link lets no one else in.');
    await user.hover(shareButton);
    expect(tip).toBeVisible();
    await user.unhover(shareButton);
    expect(tip).not.toBeVisible();
    // a click (a tap on a phone) shows it too and opens nothing
    await user.click(shareButton);
    await user.click(shareButton);
    expect(tip).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(tip).not.toBeVisible();
  });

  it('on a touch screen Enter is a new line and the button sends; a file goes out with progress', async () => {
    setPointer(false);
    const user = userEvent.setup();
    const { actions } = renderChat(viewOf([], 'guest'), { purpose: 'chat', share: undefined });
    expect(screen.queryByTestId('share')).not.toBeInTheDocument();
    const field = screen.getByRole('textbox', { name: 'Message' });
    expect(field).toHaveAttribute('placeholder', 'Message Host');
    await user.type(field, 'a{Enter}b');
    expect(actions.send).not.toHaveBeenCalled();
    expect(field).toHaveValue('a\nb');
    await user.clear(field);

    let finish: () => void = () => undefined;
    actions.sendFile.mockImplementation((_file: unknown, onProgress?: (f: number) => void) => {
      onProgress?.(0.42);
      return new Promise<void>((resolve) => {
        finish = resolve;
      });
    });
    await user.upload(screen.getByLabelText('Choose a file'), new File(['hello'], 'notes.txt', { type: 'text/plain' }));
    const chip = screen.getByTestId('file-chip');
    expect(chip).toHaveTextContent('notes.txt');
    expect(field).toHaveAttribute('placeholder', 'Add a message, or just send the file');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => {
      expect(chip).toHaveTextContent('Sending… 42%');
    });
    expect(screen.getByRole('progressbar', { name: 'Sending the encrypted file' })).toHaveAttribute('aria-valuenow', '42');
    finish();
    await waitFor(() => {
      expect(screen.queryByTestId('file-chip')).not.toBeInTheDocument();
    });
  });

  it('sends text and a file together: the words first, then the file', async () => {
    const user = userEvent.setup();
    const { actions } = renderChat(viewOf([]));
    await user.upload(screen.getByLabelText('Choose a file'), new File(['x'], 'a.txt'));
    await user.type(screen.getByRole('textbox', { name: 'Message' }), 'here it is');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => {
      expect(actions.sendFile).toHaveBeenCalledTimes(1);
    });
    expect(actions.send).toHaveBeenCalledTimes(1);
    expect(actions.send.mock.invocationCallOrder[0]).toBeLessThan(actions.sendFile.mock.invocationCallOrder[0] ?? 0);
    await waitFor(() => {
      expect(screen.queryByTestId('file-chip')).not.toBeInTheDocument();
    });
    expect(screen.getByRole('textbox', { name: 'Message' })).toHaveValue('');
  });

  it('shows the tools of a message after a tap and lets the owner delete it; files have their own download button', async () => {
    const user = userEvent.setup();
    const sealed = await encryptFile(key, new File(['hello'], 'notes.txt', { type: 'text/plain' }), bind('guest', id('f1'), 'b1'));
    const file: Message = { id: sealed.id, createdAt: '2026-10-20T10:05:00.000Z', from: 'guest', kind: 'file', header: sealed.header, chunks: sealed.chunks, size: sealed.size };
    const { props } = renderChat(viewOf([await text(id('m1'), 'guest', 'hello', '2026-10-20T10:00:00.000Z'), file]), { purpose: 'receive' });
    expect(screen.getByRole('heading', { name: 'Receiving on this device' })).toBeInTheDocument();
    const [first, second] = screen.getAllByTestId('message') as [HTMLElement, HTMLElement];
    expect(first).toHaveAttribute('data-side', 'device');
    expect(within(first).getByText('Other device')).toBeInTheDocument();
    await user.click(await within(first).findByTestId('message-text'));
    expect(first.className).toMatch(/msgActive/);
    await user.click(within(first).getByRole('button', { name: 'Delete message' }));
    expect(props.onRemoveMessage).toHaveBeenCalledWith(id('m1'));
    expect(await within(second).findByText('notes.txt')).toBeInTheDocument();
    expect(within(second).getByRole('button', { name: 'Download file' })).toBeEnabled();
    expect(screen.getByRole('textbox', { name: 'Message' })).toHaveAttribute('placeholder', 'Message your other device');
  });
});
