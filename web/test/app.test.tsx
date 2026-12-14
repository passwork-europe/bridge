// SPDX-License-Identifier: AGPL-3.0-only
import { bind } from './support/binding';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { commitOwnerKey, decryptText, generateBridgeKey, generateGuestKey, generateOwnerKey, peekMessage, unwrapBridgeKey } from '@/crypto';
import { MemoryTransport } from '@/api/memory';

const memory = new MemoryTransport();
vi.mock('@transport', () => ({ get transport() { return memory; } }));

import { AppRoutes as App } from '@/App';
import { madeLinks, rememberMadeLink } from '@/lib/linkList';
import { sasEmoji } from '@/lib/nearby';
import { newMessageId, sealText } from '@/services/outgoing';
import { getClaimToken, getOwnerToken } from '@/lib/storage';

function renderAt(path: string): ReturnType<typeof render> {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  memory.bridges.clear();
  memory.sessions.clear();
  localStorage.clear();
  sessionStorage.clear();
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({ matches: false, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }),
  });
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('home page', () => {
  it('opens on the choice of tiles with one receive plate and a code link under it, then a focused panel; “How Bridge works” opens as a window', async () => {
    const user = userEvent.setup();
    renderAt('/');
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
    expect(screen.getByText('What would you like to send?')).toBeInTheDocument();
    for (const name of ['Password, text or file', 'Secure chat', 'Receive']) expect(screen.getByRole('button', { name: new RegExp(name) })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Have a code? Enter it' })).toHaveAttribute('href', '/connect');
    // the code link sits under the plate, not inside it
    expect(within(screen.getByTestId('tile-receive')).queryByRole('link')).not.toBeInTheDocument();
    // the guide says it in plain words
    expect(screen.getByRole('complementary', { name: 'How Bridge works' })).toHaveTextContent('Locked on your device');
    // what it costs and what it promises, under the question; no row of checks under the card
    expect(screen.getByText(/^Free and open source\. End-to-end encrypted,/)).toHaveTextContent('Free and open source. End-to-end encrypted, no signup');
    expect(screen.queryByRole('list', { name: 'Guarantees' })).not.toBeInTheDocument();

    await user.click(screen.getByTestId('tile-password'));
    expect(screen.getByRole('heading', { name: 'Share a password, text or file' })).toBeInTheDocument();
    expect(screen.getByLabelText('Your secret')).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Create bridge' })).toBeDisabled();
    // expiry and views: one quiet pill after the button — “1 day · 1 view”
    expect(screen.getByTestId('options')).toHaveTextContent('Expires in 1 day · 1 view');

    // a file goes into the same field: one tile for a password, text or a file
    expect(screen.getByRole('button', { name: 'Attach a file' })).toBeInTheDocument();
    expect(screen.queryByTestId('tile-file')).not.toBeInTheDocument();
    await user.click(screen.getByTestId('back'));
    expect(screen.getByText('What would you like to send?')).toBeInTheDocument();

    // the button under the guide opens the window; Escape closes it and gives the focus back
    const more = screen.getByTestId('how-more');
    await user.click(more);
    const dialog = screen.getByRole('dialog', { name: 'Only the two devices can read it' });
    expect(dialog).toHaveTextContent('never gets the key');
    expect(within(dialog).getByRole('button', { name: 'Close' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(more).toHaveFocus();
    // the close button shuts it too; the footer no longer carries a link to it
    await user.click(more);
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(within(screen.getByRole('contentinfo')).queryByRole('button', { name: 'How it works' })).toBeNull();
  });

  it('sends the old /about page to the home page with “How Bridge works” open', async () => {
    renderAt('/about');
    expect(screen.getByText('What would you like to send?')).toBeInTheDocument();
    expect(await screen.findByRole('dialog', { name: 'Only the two devices can read it' })).toBeInTheDocument();
  });

  it('lets the user pick a TTL and a view count in the pill’s panel, and names devices for a chat', async () => {
    const user = userEvent.setup();
    renderAt('/?do=password');
    const pill = screen.getByTestId('options');
    expect(pill).toHaveAttribute('aria-expanded', 'false');
    // opened with a pointer, the panel itself takes the focus, so no ring lights up under the mouse
    await user.click(pill);
    expect(screen.getByRole('dialog', { name: 'Expiry and views' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(pill).toHaveFocus();
    // opened from the keyboard, the chosen segment has the focus; the arrow keys move and choose
    await user.keyboard('{Enter}');
    const panel = screen.getByRole('dialog', { name: 'Expiry and views' });
    const ttl = within(panel).getByRole('radiogroup', { name: 'Expires in' });
    expect(within(ttl).getAllByRole('radio').map((o) => o.textContent)).toEqual(['10 min', '1 hour', '1 day', '3 days']);
    expect(within(ttl).getByRole('radio', { name: '1 day' })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(within(ttl).getByRole('radio', { name: '3 days' })).toHaveAttribute('aria-checked', 'true');
    await user.click(within(ttl).getByRole('radio', { name: '3 days' }));
    const views = within(panel).getByRole('radiogroup', { name: 'Views' });
    expect(within(views).getAllByRole('radio').map((o) => o.getAttribute('aria-label'))).toEqual(['1 view', '2 views', '3 views', '5 views', '10 views']);
    await user.click(within(views).getByRole('radio', { name: '10 views' }));
    expect(pill).toHaveTextContent('3 days · 10 views');
    // Escape closes it and gives the focus back to the pill
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Expiry and views' })).not.toBeInTheDocument();
    expect(pill).toHaveFocus();
    // a click elsewhere closes it too
    await user.click(pill);
    expect(screen.getByTestId('options-panel')).toBeInTheDocument();
    await user.click(screen.getByLabelText('Your secret'));
    expect(screen.queryByTestId('options-panel')).not.toBeInTheDocument();

    // a chat counts devices; the choices carry over
    await user.click(screen.getByTestId('back'));
    await user.click(screen.getByTestId('tile-chat'));
    expect(screen.getByTestId('options')).toHaveTextContent('3 days · 10 devices');
    await user.click(screen.getByTestId('options'));
    expect(within(screen.getByTestId('options-panel')).getByRole('radiogroup', { name: 'Devices' })).toBeInTheDocument();
  });

  it('opens a secure chat: an empty two-way bridge that waits for the other person', async () => {
    const user = userEvent.setup();
    renderAt('/?do=chat');
    await user.click(screen.getByRole('button', { name: 'Open secure chat' }));
    // at once: the share screen it is heading for, the link still on its way; the steps tick in the guide
    const pending = screen.getByTestId('share-pending');
    expect(within(pending).getByRole('heading', { name: 'Invite the other person' })).toBeInTheDocument();
    expect(within(pending).getByRole('button', { name: 'Open the chat' })).toBeDisabled();
    expect(screen.getByTestId('flow-guide')).toHaveAttribute('data-progress', '0');
    expect(screen.queryByText(/Creating keys on this device…/)).not.toBeInTheDocument();
    expect(await screen.findByTestId('share-overlay', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByTestId('share-pending')).not.toBeInTheDocument();
    expect(screen.getByTestId('waiting')).toHaveTextContent(/The chat opens as soon as they join/);
    expect(screen.getByText('Send this link to the other person')).toBeInTheDocument();
    const [bridge] = [...memory.bridges.values()];
    expect(bridge?.mode).toBe('chat');
    await user.click(screen.getByRole('button', { name: 'Open the chat' }));
    expect(screen.getByRole('heading', { name: 'Secure chat' })).toBeInTheDocument();
    expect(screen.getByLabelText('Message')).toBeInTheDocument();
  });

  it('opens a receive channel: empty two-way bridge, share screen waiting for the other device', async () => {
    const user = userEvent.setup();
    renderAt('/');
    await user.click(screen.getByTestId('tile-receive'));
    await user.click(screen.getByRole('button', { name: 'Receive on this device' }));
    expect(await screen.findByTestId('share-overlay', {}, { timeout: 15_000 })).toBeInTheDocument();
    expect(screen.getByTestId('waiting')).toHaveTextContent(/Waiting for the other device/);
    const [bridge] = [...memory.bridges.values()];
    expect(bridge?.mode).toBe('chat');
    expect(bridge?.messages).toHaveLength(0);

    // the other device sends something: the share screen gives way to the channel
    const { claimToken } = await memory.claim(bridge?.id ?? '');
    await memory.postMessage(bridge?.id ?? '', claimToken, { id: newMessageId(), kind: 'text', body: 'AAAA' });
    expect(await screen.findByText('Receiving on this device', {}, { timeout: 15_000 })).toBeInTheDocument();
    expect(screen.getByLabelText('Message')).toBeInTheDocument();
    // every step is green, and a moment later the panel shows the facts worth a glance instead
    const card = screen.getByTestId('bridge-card');
    expect(within(card).getAllByTestId('flow-step').every((step) => step.getAttribute('data-state') === 'done')).toBe(true);
    const details = await within(card).findByTestId('chat-details', {}, { timeout: 8000 });
    expect(within(details).getByText('About this channel')).toBeInTheDocument();
    expect(within(details).getByText('1 of 1 device')).toBeInTheDocument();
    expect(within(details).getByText('The link no longer lets anyone in.')).toBeInTheDocument();
    expect(within(details).getByText('End-to-end encrypted')).toBeInTheDocument();
    // the other device has the channel open: its device and a green dot
    expect(within(details).queryByText(/message/)).not.toBeInTheDocument();
    // no key fingerprint: it meant nothing to most people
    expect(within(details).queryByText(/fingerprint/i)).not.toBeInTheDocument();
    expect(within(card).queryByTestId('flow-guide')).not.toBeInTheDocument();
    // the steps tick in and the details wait 1.6 s: more than the default 5 s on a slow CI machine
  }, 40_000);

  it('shows a pasted secret as dots until the eye is pressed', async () => {
    const user = userEvent.setup();
    renderAt('/?do=password');
    const area = screen.getByLabelText('Your secret');
    expect(screen.queryByTestId('mask-toggle')).not.toBeInTheDocument();
    await user.click(area);
    await user.paste('hunter2');
    expect(area.className).toMatch(/textareaMasked/);
    await user.click(screen.getByRole('button', { name: 'Show text' }));
    expect(area.className).not.toMatch(/textareaMasked/);
    expect(screen.getByRole('button', { name: 'Hide text' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Hide text' }));
    expect(area.className).toMatch(/textareaMasked/);
  });

  it('puts a pasted password on a plate, takes a note under it, and turns it back into text with the ×', async () => {
    const user = userEvent.setup();
    renderAt('/?do=password');
    const area = screen.getByLabelText('Your secret');
    await user.click(area);
    await user.paste('vT7#qL9!xR2@mK4s');
    const plate = screen.getByTestId('password-plate');
    expect(within(plate).getByRole('img', { name: 'Password, hidden' })).toBeInTheDocument();
    expect(area).toHaveValue('');
    expect(area).toHaveAttribute('placeholder', 'Add a note — optional');
    await user.click(within(plate).getByRole('button', { name: 'Show password' }));
    expect(within(plate).getByTestId('password-text')).toHaveTextContent('vT7#qL9!xR2@mK4s');
    await user.type(area, 'for staging');
    await user.click(within(plate).getByRole('button', { name: 'Send as text instead' }));
    expect(screen.queryByTestId('password-plate')).not.toBeInTheDocument();
    expect(area).toHaveValue('vT7#qL9!xR2@mK4s\nfor staging');
  });

  it('refuses text above 50 KB', async () => {
    const user = userEvent.setup();
    renderAt('/?do=password');
    const area = screen.getByLabelText('Your secret');
    await user.click(area);
    await user.paste('x'.repeat(50 * 1024 + 1));
    expect(screen.getByRole('alert')).toHaveTextContent(/Text is too large/);
    expect(screen.getByRole('button', { name: 'Create bridge' })).toBeDisabled();
  });

  it('encrypts the secret, creates the bridge and opens the share overlay', async () => {
    const user = userEvent.setup();
    renderAt('/?do=password');
    await user.type(screen.getByLabelText('Your secret'), 'hunter2');
    await user.click(screen.getByRole('button', { name: 'Create bridge' }));
    expect(await screen.findByTestId('share-overlay', {}, { timeout: 5000 })).toBeInTheDocument();

    expect(memory.bridges.size).toBe(1);
    const [bridge] = [...memory.bridges.values()];
    expect(bridge?.messages).toHaveLength(1);
    const first = bridge?.messages[0];
    expect(first?.kind).toBe('text');
    expect(first?.kind === 'text' ? first.body : '').not.toContain('hunter2');
    expect(getOwnerToken(bridge?.id ?? '')).toBe(bridge?.ownerToken);

    await user.click(screen.getByRole('button', { name: 'Copy link' }));
    expect(await navigator.clipboard.readText()).toMatch(/\/b\/.+#[A-Za-z0-9_-]{43}$/);
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'QR code' }));
    expect(await screen.findByAltText('QR code of the secure link')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Code' }));
    await waitFor(() => {
      expect(screen.getByTestId('connect-code')).toHaveTextContent(/^[A-Z]{3}-[A-Z]{3}$/);
    });

    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByTestId('views')).toHaveTextContent('0/1');
    expect(screen.getByText('Your secret is shared')).toBeInTheDocument();
    // the owner keeps the way back
    expect(screen.getByTestId('bridge-back')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete bridge' })).toBeInTheDocument();
  });
});

describe('bridge page', () => {
  async function seedBridge(text = 'top secret', maxViews = 1, mode: 'secret' | 'chat' = 'secret'): Promise<{ path: string; id: string }> {
    const created = await memory.createBridge(3600, maxViews, mode);
    const { key, encoded } = await generateBridgeKey();
    await memory.postMessage(created.bridgeId, created.ownerToken, await sealText(key, text, { bridgeId: created.bridgeId, from: 'owner' }));
    return { path: `/b/${created.bridgeId}#${encoded}`, id: created.bridgeId };
  }

  it('shows a recipient the secret, decrypted in front of them, with copy and hide — and no way to reply', async () => {
    const user = userEvent.setup();
    const { path, id } = await seedBridge();
    renderAt(path);
    // the link alone spends nothing and shows nothing: the card is there, sealed, and a view goes only when the person
    // presses the eye
    expect(await screen.findByText('Someone shared a secret with you')).toBeInTheDocument();
    expect(screen.getByTestId('sealed-text')).toHaveTextContent(/^•+Open secret$/);
    expect(screen.getByRole('button', { name: 'Open secret' })).toBeInTheDocument();
    // the recipient has nowhere to go back to, and no lone eye
    expect(screen.queryByTestId('bridge-back')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Show secret/ })).not.toBeInTheDocument();
    expect(screen.queryByText('top secret')).not.toBeInTheDocument();
    expect(memory.bridges.get(id)?.views).toBe(0);
    expect(getClaimToken(id)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Open secret' }));
    // while it opens: the outline of the screen, no words jumping about
    expect(screen.getByTestId('bridge-skeleton')).toHaveTextContent('Opening the bridge…');
    expect(screen.getByTestId('guide-skeleton')).toBeInTheDocument();
    expect(await screen.findByTestId('message')).toBeInTheDocument();
    expect(getClaimToken(id)).not.toBeNull();
    expect(screen.getByTestId('views')).toHaveTextContent('1/1');
    expect(screen.getByText('You used the last available view of this bridge.')).toBeInTheDocument();
    // the eye was the person's choice: the text is there to read
    await waitFor(
      () => {
        expect(within(screen.getByTestId('message')).getByTestId('message-text')).toHaveTextContent('top secret');
      },
      { timeout: 8000 },
    );
    // Open secret gave way to Copy, and the eye hides and shows it again: pressed while it is shown
    expect(screen.queryByRole('button', { name: 'Open secret' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('bridge-back')).not.toBeInTheDocument();
    expect(within(screen.getByTestId('message')).getByRole('button', { name: 'Copy' })).toBeInTheDocument();
    expect(within(screen.getByTestId('message')).getByRole('button', { name: 'Hide secret' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(within(screen.getByTestId('message')).getByRole('button', { name: 'Hide secret' }));

    // dots at first, as a password field; Copy works without showing it
    const message = await screen.findByTestId('message');
    expect(await within(message).findByTestId('message-text', {}, { timeout: 8000 })).toHaveTextContent(/^•+$/);
    await user.click(within(message).getByRole('button', { name: 'Copy' }));
    expect(await navigator.clipboard.readText()).toBe('top secret');
    await user.click(within(message).getByRole('button', { name: 'Show secret' }));
    await waitFor(
      () => {
        expect(within(message).getByTestId('message-text')).toHaveTextContent('top secret');
      },
      { timeout: 8000 },
    );
    await user.click(within(message).getByRole('button', { name: 'Hide secret' }));
    expect(within(message).getByTestId('message-text')).toHaveTextContent(/^•+$/);
    expect(within(message).queryByRole('button', { name: 'Delete message' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Message')).not.toBeInTheDocument();
  }, 20_000);

  it('spends nothing when the link is only loaded, however often, until the eye is pressed', async () => {
    const { path, id } = await seedBridge('top secret', 1);
    const claim = vi.spyOn(memory, 'claim');
    for (let loads = 0; loads < 2; loads += 1) {
      const page = renderAt(path);
      expect(await screen.findByTestId('sealed-text')).toBeInTheDocument();
      expect(screen.queryByText('top secret')).not.toBeInTheDocument();
      page.unmount();
    }
    expect(claim).not.toHaveBeenCalled();
    expect(memory.bridges.get(id)?.views).toBe(0);
    expect(getClaimToken(id)).toBeNull();
  });

  it('brings the content back hidden after a reload, without spending another view', async () => {
    const user = userEvent.setup();
    const { path, id } = await seedBridge('top secret', 3);
    const first = renderAt(path);
    await user.click(await screen.findByTestId('reveal-secret'));
    expect(await screen.findByTestId('message')).toBeInTheDocument();
    expect(memory.bridges.get(id)?.views).toBe(1);
    first.unmount();
    renderAt(path);
    const message = await screen.findByTestId('message');
    expect(await within(message).findByTestId('message-text', {}, { timeout: 8000 })).toHaveTextContent(/^•+$/);
    expect(memory.bridges.get(id)?.views).toBe(1);
  }, 20_000);

  it('keeps the button for a chat: joining takes the view', async () => {
    const { path, id } = await seedBridge('hello', 1, 'chat');
    renderAt(path);
    expect(await screen.findByTestId('open-gate')).toBeInTheDocument();
    expect(screen.queryByTestId('sealed')).not.toBeInTheDocument();
    expect(memory.bridges.get(id)?.views).toBe(0);
  });

  it('lets a recipient of a two-way channel read and reply', async () => {
    const user = userEvent.setup();
    const { path, id } = await seedBridge('top secret', 1, 'chat');
    renderAt(path);
    await user.click(await screen.findByTestId('open-bridge'));
    expect(await screen.findByText('Someone opened a secure chat with you')).toBeInTheDocument();
    const message = await screen.findByTestId('message');
    await waitFor(
      () => {
        expect(within(message).getByTestId('message-text')).toHaveTextContent('top secret');
      },
      { timeout: 8000 },
    );
    expect(within(message).queryByRole('button', { name: 'Delete message' })).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('Message'), 'thanks');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => {
      expect(screen.getAllByTestId('message')).toHaveLength(2);
    });
    const stored = memory.bridges.get(id)?.messages[1];
    expect(stored?.from).toBe('guest');
    const key = await import('@/crypto').then((m) => m.importBridgeKey(path.split('#')[1] ?? ''));
    expect(await decryptText(key, stored?.kind === 'text' ? stored.body : '', bind('guest', stored?.id ?? '', id))).toBe('thanks');
  });

  it('opens a chat that is already under way with its details beside it', async () => {
    const { path, id } = await seedBridge('hello', 2, 'chat');
    const { claimToken } = await memory.claim(id);
    await memory.postMessage(id, claimToken, { id: newMessageId(), kind: 'text', body: 'AAAA' });
    localStorage.setItem(`bridge.owner.${id}`, memory.bridges.get(id)?.ownerToken ?? '');
    renderAt(path);
    expect(await screen.findByRole('heading', { name: 'Secure chat' })).toBeInTheDocument();
    const details = screen.getByTestId('chat-details');
    expect(within(details).getByText('About this chat')).toBeInTheDocument();
    expect(within(details).getByText('1 of 2 devices')).toBeInTheDocument();
    expect(within(details).getByText('1 more device can still join.')).toBeInTheDocument();
    // nothing is counted any more, and the way to a bridge of your own sits at the foot of the panel
    expect(within(details).queryByText(/messages/)).not.toBeInTheDocument();
    expect(within(details).getByTestId('new-bridge')).toHaveTextContent('Create another bridge');
    expect(screen.queryByTestId('flow-guide')).not.toBeInTheDocument();
  });

  it('shows the view limit error to a second reader and the owner view to the owner', async () => {
    const { path, id } = await seedBridge('x', 1);
    await memory.claim(id);
    const first = renderAt(path);
    // a bridge with no view left says so at once: there is nothing to press
    expect(await screen.findByText('View limit reached')).toBeInTheDocument();
    first.unmount();

    localStorage.setItem(`bridge.owner.${id}`, memory.bridges.get(id)?.ownerToken ?? '');
    renderAt(path);
    expect(await screen.findByRole('button', { name: 'Delete bridge' })).toBeInTheDocument();
    expect(screen.getByText('Your secret is shared')).toBeInTheDocument();
    expect(screen.getByText('This was the last available view for new visitors.')).toBeInTheDocument();
  });

  it('lets the owner delete a message and the whole bridge', async () => {
    const user = userEvent.setup();
    const { path, id } = await seedBridge('bye');
    localStorage.setItem(`bridge.owner.${id}`, memory.bridges.get(id)?.ownerToken ?? '');
    rememberMadeLink({ bridgeId: id, kind: 'password', expiresAt: Date.now() + 3_600_000, maxViews: 1 });
    renderAt(path);
    const message = await screen.findByTestId('message');
    await user.click(await within(message).findByRole('button', { name: 'Delete message' }));
    await waitFor(() => {
      expect(screen.queryByTestId('message')).not.toBeInTheDocument();
    });
    // the removal left a deletion mark on the server and no warning on the screen: the owner took the message away
    const left = memory.bridges.get(id)?.messages ?? [];
    expect(left).toHaveLength(1);
    expect(peekMessage(left[0]?.kind === 'text' ? left[0].body : '').deletion).toBe(true);
    expect(screen.queryByTestId('order-notice')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Delete bridge' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Delete bridge' }));
    await waitFor(() => {
      expect(memory.bridges.has(id)).toBe(false);
    });
    // SHARED-DATA-03: a link deleted from its own page leaves the list of what this device shared
    expect(madeLinks()).toEqual([]);
    expect(await screen.findByText('What would you like to send?')).toBeInTheDocument();
  });

  it('takes the key out of the address once it has opened, keeps it for this tab, and a reload without it still opens', async () => {
    const { path, id } = await seedBridge('kept in the tab');
    window.history.pushState(null, '', path); // the address bar, key and all
    expect(window.location.hash).toMatch(/^#[A-Za-z0-9_-]{43}$/);
    const first = renderAt(path);
    fireEvent.click(await screen.findByRole('button', { name: 'Open secret' }));
    const message = await screen.findByTestId('message');
    await within(message).findByTestId('message-text');
    expect(window.location.hash).toBe('');
    expect(window.location.pathname).toBe(`/b/${id}`);
    expect(sessionStorage.getItem(`bridge.key.${id}`)).toMatch(/^[A-Za-z0-9_-]{43}$/);
    first.unmount();

    // a reload: the address has no key now, the tab's session has it
    renderAt(`/b/${id}`);
    await within(await screen.findByTestId('message')).findByTestId('message-text');

    // a new tab or a closed one has neither the key nor the claim: the address alone opens nothing
    sessionStorage.clear();
    document.body.innerHTML = '';
    renderAt(`/b/${id}`);
    expect(await screen.findByText('Invalid bridge link')).toBeInTheDocument();
  });

  it('tells the recipient when the server dropped one of the messages', async () => {
    const created = await memory.createBridge(3600, 1, 'secret');
    const { key, encoded } = await generateBridgeKey();
    const writer = { bridgeId: created.bridgeId, from: 'owner' } as const;
    for (const text of ['first', 'second', 'third']) await memory.postMessage(created.bridgeId, created.ownerToken, await sealText(key, text, writer));
    // the server drops the middle one
    memory.bridges.get(created.bridgeId)?.messages.splice(1, 1);
    renderAt(`/b/${created.bridgeId}#${encoded}`);
    fireEvent.click(await screen.findByRole('button', { name: 'Open secret' }));
    const notice = await screen.findByTestId('order-notice');
    expect(notice).toHaveTextContent(/may be missing/);
    // what is left is still shown
    expect(await screen.findAllByTestId('message')).toHaveLength(2);
  });

  it('explains a malformed link and a missing bridge', async () => {
    renderAt('/b/nothing#bad');
    expect(await screen.findByText('Invalid bridge link')).toBeInTheDocument();
    expect(screen.queryAllByTestId('fly')).toHaveLength(0);
    const { encoded } = await generateBridgeKey();
    renderAt(`/b/nothing#${encoded}`);
    // an old link: the server removed what expired, so it lands here, with the title of an expired bridge and its flies
    expect(await screen.findByText('Bridge expired')).toBeInTheDocument();
    expect(screen.getByText('This bridge has expired or was already removed. Nothing is left on the server.')).toBeInTheDocument();
    expect(screen.getAllByTestId('fly')).toHaveLength(3);
  });
});

describe('connect page', () => {
  it('joins a bridge by code and receives the key', async () => {
    const user = userEvent.setup();
    const created = await memory.createBridge(3600, 2, 'secret');
    const { encoded } = await generateBridgeKey();
    const owner = await generateOwnerKey();
    const code = await memory.createConnectCode({ bridgeId: created.bridgeId, ownerToken: created.ownerToken, ownerKeyHash: await commitOwnerKey('connect', owner.publicKey) });

    renderAt('/connect');
    expect(screen.getByRole('heading', { name: 'Enter the code' })).toBeInTheDocument();
    expect(screen.getByTestId('flow-guide')).toHaveAttribute('data-flow', 'connect');
    const first = screen.getByLabelText('Letter 1 of 6');
    // the cursor waits in the first cell
    expect(first).toHaveFocus();
    await user.click(first);
    await user.paste(code.code.toLowerCase());
    await user.click(screen.getByRole('button', { name: 'Connect' }));
    expect(await screen.findByText(/Waiting for the other device/)).toBeInTheDocument();

    // the owner side wraps the key
    await waitFor(() => {
      expect(memory.sessions.get(code.sessionId)?.guestPublicKey).toBeDefined();
    });
    const session = memory.sessions.get(code.sessionId);
    await memory.revealConnectKey({ bridgeId: created.bridgeId, ownerToken: created.ownerToken, sessionId: code.sessionId, ownerPublicKey: owner.publicKey });
    // this page shows the three pictures the owner's screen shows
    const expected = await sasEmoji('connect', owner.publicKey, session?.guestPublicKey ?? '');
    expect(await screen.findByTestId('connect-emoji', {}, { timeout: 5000 })).toHaveTextContent(expected.map((e) => e.emoji).join(''));
    const { wrapBridgeKey } = await import('@/crypto');
    const wrapped = await wrapBridgeKey(owner, session?.guestPublicKey ?? '', encoded, { flow: 'connect', id: code.sessionId });
    await memory.completeConnect({ bridgeId: created.bridgeId, ownerToken: created.ownerToken, sessionId: code.sessionId, wrappedKey: wrapped });

    // the key has arrived, yet nothing opens until this person has compared the pictures too
    await new Promise((resolve) => setTimeout(resolve, 2200));
    expect(screen.queryByText(/Someone shared a secret with you/)).not.toBeInTheDocument();
    expect(getClaimToken(created.bridgeId)).toBeNull();
    await user.click(screen.getByTestId('connect-match'));
    expect(await screen.findByText(/Someone shared a secret with you/, {}, { timeout: 6000 })).toBeInTheDocument();
    expect(getClaimToken(created.bridgeId)).not.toBeNull();
    // a stranger's key cannot unwrap it: only the guest's could
    const guest = await generateGuestKey();
    await expect(unwrapBridgeKey(guest, owner.publicKey, wrapped, { flow: 'connect', id: code.sessionId })).rejects.toThrow();
  });

  it('opens nothing after "Not the same", even when the key was already on its way', async () => {
    const user = userEvent.setup();
    const created = await memory.createBridge(3600, 2, 'secret');
    const { encoded } = await generateBridgeKey();
    const owner = await generateOwnerKey();
    const code = await memory.createConnectCode({ bridgeId: created.bridgeId, ownerToken: created.ownerToken, ownerKeyHash: await commitOwnerKey('connect', owner.publicKey) });
    renderAt('/connect');
    await user.click(screen.getByLabelText('Letter 1 of 6'));
    await user.paste(code.code);
    await user.click(screen.getByRole('button', { name: 'Connect' }));
    await waitFor(() => {
      expect(memory.sessions.get(code.sessionId)?.guestPublicKey).toBeDefined();
    });
    await memory.revealConnectKey({ bridgeId: created.bridgeId, ownerToken: created.ownerToken, sessionId: code.sessionId, ownerPublicKey: owner.publicKey });
    await screen.findByTestId('connect-emoji', {}, { timeout: 5000 });
    const { wrapBridgeKey } = await import('@/crypto');
    const wrapped = await wrapBridgeKey(owner, memory.sessions.get(code.sessionId)?.guestPublicKey ?? '', encoded, { flow: 'connect', id: code.sessionId });
    await memory.completeConnect({ bridgeId: created.bridgeId, ownerToken: created.ownerToken, sessionId: code.sessionId, wrappedKey: wrapped });
    await user.click(screen.getByTestId('connect-cancel'));
    await new Promise((resolve) => setTimeout(resolve, 2200));
    expect(screen.queryByText(/Someone shared a secret with you/)).not.toBeInTheDocument();
    expect(getClaimToken(created.bridgeId)).toBeNull();
  });

  it('rejects a wrong code', async () => {
    const user = userEvent.setup();
    renderAt('/connect');
    await user.click(screen.getByLabelText('Letter 1 of 6'));
    await user.paste('AAAAAA');
    await user.click(screen.getByRole('button', { name: 'Connect' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/That code did not work/);
  });
});

describe('other pages', () => {
  it('shows the scenes around the logo on the cases page; each one scrolls to its tile without leaving the route', async () => {
    const user = userEvent.setup();
    renderAt('/cases');
    const chips = within(screen.getByTestId('cases-hub')).getAllByRole('button');
    expect(chips.map((chip) => chip.textContent)).toEqual(['Passwords', 'Zero knowledge', 'Receive', 'Your terms', 'Nearby', 'Secure chat', 'For developers']);
    const scrollIntoView = vi.fn();
    window.HTMLElement.prototype.scrollIntoView = scrollIntoView;
    for (const id of ['passwords', 'nearby', 'receive', 'chat', 'time', 'key', 'developers']) expect(document.getElementById(id)).not.toBeNull();
    await user.click(chips[5] as HTMLElement);
    expect(scrollIntoView).toHaveBeenCalledOnce();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('For everything that shouldn’t stay in a chat');
  });

  it('renders the cases page: seven tiles, each a claim, a way in and an illustration hidden from screen readers', async () => {
    const user = userEvent.setup();
    renderAt('/cases');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('For everything that shouldn’t stay in a chat');
    const tiles = screen.getAllByTestId('case');
    expect(tiles.map((item) => within(item).getByRole('heading', { level: 2 }).textContent)).toEqual([
      'A password that opens once',
      'Laptop to phone, no cable',
      'A file to a computer that isn’t yours',
      'A room for two that disappears',
      'It lives as long as you say',
      'The key never reaches the server',
      'One request from a script',
    ]);
    for (const item of tiles) {
      expect(within(item).getAllByRole('link')).toHaveLength(1);
      expect(within(item).queryByRole('button')).toBeNull();
    }
    expect(screen.getByRole('link', { name: 'Cases' })).toHaveAttribute('aria-current', 'page');
    await user.click(within(tiles[3] as HTMLElement).getByRole('link', { name: 'Open a chat' }));
    expect(await screen.findByRole('button', { name: 'Open secure chat' })).toBeInTheDocument();
  });

  it('renders the developers page with language tabs', async () => {
    const user = userEvent.setup();
    renderAt('/developers');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Self-destructing links, straight from your code');
    expect(screen.getByRole('tab', { name: 'CLI' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel', { name: 'CLI' })).toHaveTextContent(/pip install passwork-bridge/);
    await user.click(screen.getByRole('tab', { name: 'Python' }));
    expect(screen.getByRole('tabpanel', { name: 'Python' })).toHaveTextContent(/AESGCM/);
    await user.click(screen.getByRole('tab', { name: 'CLI' }));
    expect(screen.getByRole('tabpanel', { name: 'CLI' })).toHaveTextContent(/pip install passwork-bridge/);
    // the endpoints come in three groups; the error codes are listed under how it stays private
    expect(screen.getByText('/api/bridges')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Connect code/ }));
    expect(screen.getByText('/api/connect')).toBeInTheDocument();
    expect(screen.getByText('/api/bridges/:id/connect-codes/:sessionId/reveal')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Error codes' })).toHaveTextContent(/view_limit/);
    // the embed: two lines to paste; the colours go into the frame's address
    expect(screen.getByTestId('embed-code')).toHaveTextContent(/\/embed" title="Passwork Bridge"/);
    expect(screen.getByTestId('embed-code')).toHaveTextContent(/\/embed\.js/);
    await user.click(within(screen.getByRole('radiogroup', { name: 'Embed colours' })).getByRole('radio', { name: 'Dark' }));
    expect(screen.getByTestId('embed-code')).toHaveTextContent(/\/embed\?theme=dark/);
  });

  it('keeps the footer to one row: the appearance switch, then the signature', () => {
    renderAt('/nowhere');
    const footer = screen.getByRole('contentinfo');
    const signature = within(footer).getByRole('link', { name: /Made with .*love.* by Passwork/ });
    expect(signature).toHaveAttribute('href', 'https://passwork.pro');
    expect(within(footer).getByRole('radiogroup', { name: 'Appearance' }).compareDocumentPosition(signature) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(footer).queryByText(/Passwork Europe SL/)).not.toBeInTheDocument();
    expect(within(footer).queryByRole('navigation')).toBeNull();
    expect(within(footer).queryByText(/one-time sharing/)).not.toBeInTheDocument();
  });

  it('links the source code to the GitHub repository from the header and the developers page', () => {
    const repo = 'https://github.com/passwork-europe/bridge';
    renderAt('/developers');
    expect(screen.getByRole('link', { name: 'Open source: the source code' })).toHaveAttribute('href', repo);
    expect(screen.getByTestId('source-link')).toHaveTextContent('Open source');
    expect(screen.getByRole('link', { name: 'Read documentation' })).toHaveAttribute('href', `${repo}/blob/main/README.md`);
  });

  it('opens the phone menu: Cases, For developers and Download; Escape or a choice closes it', async () => {
    const user = userEvent.setup();
    renderAt('/');
    const button = screen.getByTestId('menu-button');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    await user.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(button).toHaveAccessibleName('Close menu');
    const menu = within(screen.getByRole('navigation', { name: 'Menu' }));
    expect(menu.getByRole('link', { name: /Cases/ })).toHaveAttribute('href', '/cases');
    expect(menu.getByRole('link', { name: /For developers/ })).toHaveAttribute('href', '/developers');
    expect(document.documentElement.dataset.menu).toBe('open');
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('phone-menu')).toBeNull();
    expect(document.documentElement.dataset.menu).toBeUndefined();
    await user.click(button);
    await user.click(within(screen.getByTestId('phone-menu')).getByRole('button', { name: /Download/ }));
    expect(screen.queryByTestId('phone-menu')).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Get the Bridge app' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(button);
    await user.click(within(screen.getByTestId('phone-menu')).getByRole('link', { name: /Cases/ }));
    expect(screen.queryByTestId('phone-menu')).toBeNull();
    expect(await screen.findAllByTestId('case')).toHaveLength(7);
  });

  it('closes the open menu when the window is widened to where the links stand in the header, and lets the page go', async () => {
    const user = userEvent.setup();
    // the engine's answer to “is the window 901 px or wider”, and who asked to hear of a change
    const wide = { matches: false, heard: new Set<() => void>() };
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: (query: string) => ({
        get matches() {
          return query === '(min-width: 901px)' && wide.matches;
        },
        media: query,
        addEventListener: (_: string, listener: () => void) => {
          if (query === '(min-width: 901px)') wide.heard.add(listener);
        },
        removeEventListener: (_: string, listener: () => void) => {
          wide.heard.delete(listener);
        },
      }),
    });
    renderAt('/');
    const button = screen.getByTestId('menu-button');
    // nobody listens while the menu is closed
    expect(wide.heard.size).toBe(0);
    await user.click(button);
    expect(screen.getByTestId('phone-menu')).toBeInTheDocument();
    expect(document.documentElement.dataset.menu).toBe('open');
    expect(wide.heard.size).toBe(1);
    // a change that leaves the window narrow (the query answers “no”) closes nothing
    act(() => {
      for (const listener of wide.heard) listener();
    });
    expect(screen.getByTestId('phone-menu')).toBeInTheDocument();
    // the window is widened: the links are back in the header
    wide.matches = true;
    act(() => {
      for (const listener of wide.heard) listener();
    });
    expect(screen.queryByTestId('phone-menu')).toBeNull();
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(document.documentElement.dataset.menu).toBeUndefined();
    // and nobody listens any more
    expect(wide.heard.size).toBe(0);
  });

  it('opens the menu where the engine has no matchMedia: the menu works, and nothing listens for the width', async () => {
    const user = userEvent.setup();
    Object.defineProperty(window, 'matchMedia', { writable: true, value: undefined });
    renderAt('/');
    const button = screen.getByTestId('menu-button');
    await user.click(button);
    expect(screen.getByTestId('phone-menu')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('phone-menu')).toBeNull();
  });

  it('offers the apps from “Download” in the header: on a Mac the button opens the Mac address, iPhone and iPad have their own, and the oldest macOS sits under the name in the same type', async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 Safari/605.1.15');
    renderAt('/');
    const nav = within(screen.getByRole('navigation', { name: 'Main' }));
    const open = screen.getByTestId('header-app');
    expect(open).toHaveTextContent('Download');
    expect(open.compareDocumentPosition(nav.getByRole('link', { name: 'For developers' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText('Secure one-time sharing of passwords, secrets, files and private chats')).toBeInTheDocument();
    await user.click(open);
    const dialog = within(screen.getByRole('dialog', { name: 'Get the Bridge app' }));
    // the button opens the address that redirects; it does not download the file itself, and it opens no new tab
    const main = dialog.getByTestId('download-main');
    expect(main).toHaveTextContent('Download');
    expect(main).toHaveAccessibleName('Mac app Download');
    expect(dialog.getByTestId('download-mac')).toHaveTextContent('Mac app');
    expect(main).toHaveAttribute('href', 'https://bridge.passwork.pro/download-macos');
    expect(main).not.toHaveAttribute('download');
    expect(main).not.toHaveAttribute('target');
    const macRequires = within(dialog.getByTestId('download-mac')).getByText('macOS 13 or later');
    const iosRequires = within(dialog.getByTestId('download-soon')).getByText('iOS 16 and iPadOS 16 or later');
    expect(macRequires.className).toBe(iosRequires.className);
    // no separate row for the file, no link to a store
    expect(dialog.queryByTestId('download-direct')).not.toBeInTheDocument();
    expect(dialog.queryByText('Mac app as a file')).not.toBeInTheDocument();
    // iPhone and iPad: the same kind of button, to its own address
    const soon = dialog.getByTestId('download-soon');
    const ios = dialog.getByTestId('download-ios');
    expect(soon).toHaveTextContent('iPhone and iPad');
    expect(soon).toHaveTextContent('iOS 16 and iPadOS 16 or later');
    expect(ios).toHaveTextContent('Download');
    expect(ios).toHaveAccessibleName('iPhone and iPad Download');
    expect(ios).toHaveAttribute('href', 'https://bridge.passwork.pro/download-ios');
    expect(ios).not.toHaveAttribute('target');
    // under it, the apps still to come: Windows, Linux and Android, each with a Soon pill and no link
    const later = dialog.getAllByTestId('download-later');
    expect(later.map((row) => row.textContent)).toEqual(['Desktop for WindowsSoon', 'Desktop for LinuxSoon', 'Android appSoon']);
    expect(dialog.queryAllByRole('link')).toHaveLength(2);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    window.bridgeApp = { platform: 'macos', server: 'https://bridge.example.com' };
    try {
      document.body.innerHTML = '';
      renderAt('/');
      // the app: the tool alone — no header, no footer, no tagline; a Settings row
      expect(screen.queryByRole('banner')).toBeNull();
      expect(screen.queryByRole('contentinfo')).toBeNull();
      expect(screen.queryByTestId('header-app')).toBeNull();
      expect(screen.queryByText('Secure one-time sharing of passwords, secrets, files and private chats')).toBeNull();
      expect(screen.getByTestId('app-settings-row')).toHaveAccessibleName('Settings');
      // the site's dots run behind the app too
      expect(screen.getByTestId('dot-field').tagName).toBe('CANVAS');
      expect(screen.getByText('What would you like to send?')).toBeInTheDocument();
      // the bar of a narrow window: Shared, Settings, Why it's safe. No Scan: the Mac's shell has no camera sheet to open
      expect(screen.queryByTestId('app-scan-row')).toBeNull();
      expect(screen.getByTestId('app-shared-row')).toHaveAccessibleName('Shared');
      expect(screen.getByTestId('app-how-row')).toHaveAccessibleName('Why it’s safe');
      // “Why it's safe” opens the window with no links out to the source or the site's pages
      await user.click(screen.getByTestId('app-how-row'));
      const how = within(screen.getByRole('dialog'));
      expect(how.getByText('Open-source and free, AGPL-3.0.')).toBeInTheDocument();
      expect(how.queryByRole('link', { name: 'Source code' })).toBeNull();
      expect(how.queryByRole('link', { name: 'API for developers' })).toBeNull();
    } finally {
      delete window.bridgeApp;
    }
  });

  it('the bar of the iPhone and iPad apps starts with Scan, which opens the shell’s camera sheet', () => {
    for (const platform of ['ios', 'ipados'] as const) {
      window.bridgeApp = { platform, server: 'https://bridge.example.com' };
      try {
        const { unmount } = renderAt('/');
        const bar = [...document.querySelectorAll('[data-testid="app-scan-row"], [data-testid="app-shared-row"], [data-testid="app-settings-row"], [data-testid="app-how-row"]')].map((el) => el.getAttribute('data-testid'));
        expect(bar, platform).toEqual(['app-scan-row', 'app-shared-row', 'app-settings-row', 'app-how-row']);
        expect(screen.getByTestId('app-scan-row')).toHaveAccessibleName('Scan QR code');
        unmount();
      } finally {
        delete window.bridgeApp;
      }
    }
  });

  it('the download window on an iPhone or on Windows has no Mac row: iPhone and iPad keep their Download button', async () => {
    const user = userEvent.setup();
    for (const agent of ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36']) {
      vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(agent);
      const { unmount } = renderAt('/');
      await user.click(screen.getByTestId('header-app'));
      const dialog = within(screen.getByRole('dialog', { name: 'Get the Bridge app' }));
      expect(dialog.queryByTestId('download-main')).not.toBeInTheDocument();
      expect(dialog.queryByText('macOS 13 or later')).not.toBeInTheDocument();
      expect(dialog.queryByTestId('download-mac')).not.toBeInTheDocument();
      expect(dialog.getAllByTestId('download-later')).toHaveLength(3);
      expect(dialog.getByTestId('download-ios')).toHaveAttribute('href', 'https://bridge.passwork.pro/download-ios');
      expect(dialog.queryAllByRole('link')).toHaveLength(1);
      unmount();
    }
  });

  it('renders 404, and the appearance switch in the footer follows the system and changes the theme', async () => {
    const user = userEvent.setup();
    renderAt('/nowhere');
    expect(screen.getByText('Page not found')).toBeInTheDocument();
    // not in the header any more
    expect(within(screen.getByRole('banner')).queryByRole('radiogroup')).not.toBeInTheDocument();
    const footer = within(screen.getByRole('contentinfo'));
    const group = footer.getByRole('radiogroup', { name: 'Appearance' });
    expect(group).toHaveAttribute('data-theme-choice', 'auto');
    const system = footer.getByRole('radio', { name: /^System \(now (light|dark)\)$/ });
    expect(system).toHaveAttribute('aria-checked', 'true');
    await user.click(footer.getByRole('radio', { name: 'Light' }));
    expect(group).toHaveAttribute('data-theme-choice', 'light');
    expect(document.documentElement.dataset.theme).toBe('light');
    // the arrow keys move and choose
    await user.keyboard('{ArrowRight}');
    expect(group).toHaveAttribute('data-theme-choice', 'dark');
    expect(footer.getByRole('radio', { name: 'Dark' })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(group).toHaveAttribute('data-theme-choice', 'auto');
    await user.keyboard('{ArrowLeft}');
    expect(group).toHaveAttribute('data-theme-choice', 'dark');
    await user.click(system);
    expect(group).toHaveAttribute('data-theme-choice', 'auto');
  });
});
