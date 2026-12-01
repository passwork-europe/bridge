// SPDX-License-Identifier: AGPL-3.0-only
import { bind, MESSAGE_ID } from './support/binding';
import { CHUNK_OVERHEAD } from '@/crypto';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { commitOwnerKey, decryptFileHeader, generateBridgeKey, generateGuestKey, importBridgeKey, unwrapBridgeKey } from '@/crypto';
import { MemoryTransport } from '@/api/memory';

const memory = new MemoryTransport();
vi.mock('@transport', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/api/http')>()), get transport() { return memory; } }));

import { HttpTransport } from '@/api/http';
import { AppRoutes as App } from '@/App';
import { sasEmoji } from '@/lib/nearby';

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
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('files', () => {
  it('shows a chosen photo as a small thumbnail made on this device, other files with the file icon, and drops the picture when it changes', async () => {
    const user = userEvent.setup();
    const createObjectURL = vi.fn(() => 'blob:thumb');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL }));
    renderAt('/?do=file');
    await user.upload(screen.getByLabelText('Choose a file'), new File([new Uint8Array(64)], 'beach.JPG', { type: 'image/jpeg' }));
    const chip = screen.getByTestId('file-chip');
    expect(within(chip).getByTestId('file-thumb')).toHaveAttribute('src', 'blob:thumb');
    expect(chip).toHaveTextContent('beach.JPG');
    expect(chip).toHaveTextContent('JPG · 64 B');
    // a picture the browser cannot draw falls back to the icon
    fireEvent.error(within(chip).getByTestId('file-thumb'));
    expect(within(chip).queryByTestId('file-thumb')).not.toBeInTheDocument();
    // a document gets the icon, and the photo's address is let go
    await user.click(screen.getByRole('button', { name: 'Remove file' }));
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:thumb');
    await user.upload(screen.getByLabelText('Choose a file'), new File(['x'], 'notes', { type: 'text/plain' }));
    expect(within(screen.getByTestId('file-chip')).queryByTestId('file-thumb')).not.toBeInTheDocument();
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it('takes a file in the secret field — or dropped onto the tiles — encrypts its name and sends it', async () => {
    const user = userEvent.setup();
    renderAt('/');
    const file = new File(['-----BEGIN KEY-----'], 'id_rsa', { type: 'application/x-pem-file' });
    // dropping a file on the first screen jumps straight to the file panel
    const tiles = screen.getByText('What would you like to send?').parentElement as HTMLElement;
    fireEvent.dragOver(tiles);
    fireEvent.drop(tiles, { dataTransfer: { files: [file] } });
    expect(await screen.findByRole('heading', { name: 'Share a password, text or file' })).toBeInTheDocument();
    expect(screen.getByText(/id_rsa/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove file' }));
    expect(screen.queryByText(/id_rsa/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create bridge' })).toBeDisabled();

    await user.upload(screen.getByLabelText('Choose a file'), file);
    expect(screen.getByText(/id_rsa/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Create bridge' }));
    expect(await screen.findByTestId('share-overlay', {}, { timeout: 5000 })).toBeInTheDocument();
    const [bridge] = [...memory.bridges.values()];
    expect(bridge?.mode).toBe('secret');
    const message = bridge?.messages[0];
    expect(message?.kind).toBe('file');
    const header = message?.kind === 'file' ? message.header : '';
    expect(header).not.toBe('');
    expect(header).not.toContain('id_rsa');
    expect(message).toMatchObject({ chunks: 1, size: file.size + CHUNK_OVERHEAD });
  });

  it('sends text and a file together in one bridge', async () => {
    const user = userEvent.setup();
    renderAt('/?do=password');
    await user.type(screen.getByLabelText('Your secret'), 'Office Wi-Fi: hunter2');
    await user.upload(screen.getByLabelText('Choose a file'), new File(['report'], 'Q3.pdf', { type: 'application/pdf' }));
    expect(screen.getByTestId('file-chip')).toHaveTextContent('Q3.pdf');
    await user.click(screen.getByRole('button', { name: 'Create bridge' }));
    expect(await screen.findByTestId('share-overlay', {}, { timeout: 5000 })).toBeInTheDocument();
    const [bridge] = [...memory.bridges.values()];
    expect(bridge?.messages.map((message) => message.kind)).toEqual(['text', 'file']);
  });

  it('cancels a long upload: the bridge goes, the form comes back as it was, with no error', async () => {
    const user = userEvent.setup();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const spy = vi.spyOn(memory, 'postFile').mockImplementation(async (_id, _token, _file, onProgress) => {
      onProgress?.(0.3);
      await gate;
      onProgress?.(0.6);
      throw new Error('not reached');
    });
    renderAt('/?do=password');
    await user.upload(screen.getByLabelText('Choose a file'), new File(['big'], 'photos.zip'));
    await user.click(screen.getByRole('button', { name: 'Create bridge' }));
    const plate = await screen.findByTestId('file-chip');
    expect(await within(plate).findByText('Uploading 30%')).toBeInTheDocument();
    expect(within(plate).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '30');
    await user.click(within(plate).getByRole('button', { name: 'Cancel upload' }));
    expect(plate).toHaveTextContent('Cancelling…');
    release();
    expect(await screen.findByRole('button', { name: 'Remove file' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await waitFor(() => {
      expect(memory.bridges.size).toBe(0);
    });
    spy.mockRestore();
  });

  it('refuses files above 100 MB', async () => {
    const user = userEvent.setup();
    renderAt('/?do=file');
    const big = new File([new Uint8Array(1)], 'big.bin');
    Object.defineProperty(big, 'size', { value: 100 * 1024 * 1024 + 1 });
    await user.upload(screen.getByLabelText('Choose a file'), big);
    expect(screen.getByRole('alert')).toHaveTextContent(/File is too large/);
  });

  it('keeps a visible Download when the download started by the press did not start, and uses no further view', async () => {
    const user = userEvent.setup();
    const created = await memory.createBridge(3600, 1, 'secret');
    const { key, encoded } = await generateBridgeKey();
    const { encryptFile } = await import('@/lib/files');
    await memory.postFile(created.bridgeId, created.ownerToken, await encryptFile(key, new File(['hello'], 'notes.txt', { type: 'text/plain' }), bind('owner', MESSAGE_ID, created.bridgeId), 2));
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn().mockReturnValue('blob:x') });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });
    // the browser refuses the first save, as Safari may for a download started outside the click's own gesture
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementationOnce(() => {
        throw new Error('blocked');
      })
      .mockImplementation(() => undefined);
    const claim = vi.spyOn(memory, 'claim');

    renderAt(`/b/${created.bridgeId}#${encoded}`);
    await user.click(await screen.findByTestId('download-sealed'));
    const message = await screen.findByTestId('message');
    expect(await within(message).findByText(/notes\.txt/)).toBeInTheDocument();
    expect(await within(message).findByTestId('download-hint')).toBeInTheDocument();
    await waitFor(() => {
      expect(click).toHaveBeenCalledTimes(1);
    });
    // the card still has its Download; pressing it saves the file and spends nothing more
    await user.click(within(message).getByRole('button', { name: 'Download file' }));
    await waitFor(() => {
      expect(click).toHaveBeenCalledTimes(2);
    });
    expect(claim).toHaveBeenCalledTimes(1);
    expect(memory.bridges.get(created.bridgeId)?.views).toBe(1);
  });

  it('lets a recipient download a file', async () => {
    const user = userEvent.setup();
    const created = await memory.createBridge(3600, 1, 'secret');
    const { key, encoded } = await generateBridgeKey();
    const { encryptFile } = await import('@/lib/files');
    // Two-byte chunks: the download has to fetch and decrypt three of them.
    await memory.postFile(created.bridgeId, created.ownerToken, await encryptFile(key, new File(['hello'], 'notes.txt', { type: 'text/plain' }), bind('owner', MESSAGE_ID, created.bridgeId), 2));
    const createUrl = vi.fn().mockReturnValue('blob:x');
    const revoke = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createUrl });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revoke });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    renderAt(`/b/${created.bridgeId}#${encoded}`);
    // sealed: no name, no size, and nothing spent until Download is pressed
    expect(await screen.findByTestId('sealed-file')).toHaveTextContent('Encrypted file');
    expect(screen.getByTestId('sealed-file')).toHaveTextContent('Name and size show once it is open');
    expect(screen.queryByText(/notes\.txt/)).not.toBeInTheDocument();
    expect(memory.bridges.get(created.bridgeId)?.views).toBe(0);
    await user.click(screen.getByTestId('download-sealed'));
    // the same press opens the bridge and starts the download
    const message = await screen.findByTestId('message');
    expect(await within(message).findByText(/notes\.txt/)).toBeInTheDocument();
    expect(memory.bridges.get(created.bridgeId)?.views).toBe(1);
    await waitFor(() => {
      expect(click).toHaveBeenCalled();
    });
    expect(createUrl).toHaveBeenCalled();
    const stored = memory.bridges.get(created.bridgeId)?.messages[0];
    const header = await decryptFileHeader(await importBridgeKey(encoded), stored?.kind === 'file' ? stored.header : '', bind('owner', MESSAGE_ID, created.bridgeId));
    expect(header).toMatchObject({ name: 'notes.txt', size: 5, chunkBytes: 2 });
    const saved = createUrl.mock.calls[0]?.[0] as Blob;
    expect(await saved.text()).toBe('hello');
  });
});

describe('connect code — owner side', () => {
  it('wraps the key when a device joins and reports the connection', async () => {
    const user = userEvent.setup();
    const created = await memory.createBridge(3600, 2, 'secret');
    const { encoded } = await generateBridgeKey();
    localStorage.setItem(`bridge.owner.${created.bridgeId}`, created.ownerToken);
    renderAt(`/b/${created.bridgeId}#${encoded}`);
    await user.click(await screen.findByRole('button', { name: 'Share' }));
    await user.click(screen.getByRole('tab', { name: 'Code' }));
    await waitFor(() => {
      expect(screen.getByTestId('connect-code')).toHaveTextContent(/^[A-Z]{3}-[A-Z]{3}$/);
    });
    const code = screen.getByTestId('connect-code').textContent ?? '';
    const guest = await generateGuestKey();
    const joined = await memory.joinWithCode({ code });
    await memory.sendGuestKey({ sessionId: joined.sessionId, pollToken: joined.pollToken, publicKey: guest.publicKey, device: 'iPhone · Safari' });
    // nothing is handed over until the owner says the device is theirs
    const confirm = await screen.findByTestId('connect-confirm', {}, { timeout: 5000 });
    expect(confirm).toHaveTextContent('iPhone · Safari entered your code');
    // the owner's key arrives only now, and it is the one its code committed to; both screens show the same pictures
    const shown = await memory.pollConnect({ sessionId: joined.sessionId, pollToken: joined.pollToken });
    if (shown.status !== 'revealed') throw new Error(`expected the key to be shown, got ${shown.status}`);
    expect(await commitOwnerKey('connect', shown.ownerPublicKey)).toBe(joined.ownerKeyHash);
    const expected = await sasEmoji('connect', shown.ownerPublicKey, guest.publicKey);
    expect(within(confirm).getByTestId('connect-emoji')).toHaveTextContent(expected.map((e) => e.emoji).join(''));
    expect(within(confirm).queryByTestId('connect-other-network')).not.toBeInTheDocument();
    await user.click(within(confirm).getByRole('button', { name: 'Match' }));
    expect(await screen.findByText('The other device now sees this bridge.', {}, { timeout: 5000 })).toBeInTheDocument();
    // the key goes over once: a second hand-over for the same session is refused, and spends nothing more
    await expect(memory.completeConnect({ bridgeId: created.bridgeId, ownerToken: created.ownerToken, sessionId: joined.sessionId, wrappedKey: 'AAAA' })).rejects.toThrow(/already handed over/);
    const result = await memory.pollConnect({ sessionId: joined.sessionId, pollToken: joined.pollToken });
    expect(result.status).toBe('ready');
    if (result.status === 'ready') {
      expect(await unwrapBridgeKey(guest, result.ownerPublicKey, result.wrappedKey, { flow: 'connect', id: joined.sessionId })).toBe(encoded);
    }
  });

  it('hands nothing over when the owner says the device is not theirs, and offers a fresh code', async () => {
    const user = userEvent.setup();
    const created = await memory.createBridge(3600, 2, 'secret');
    const { encoded } = await generateBridgeKey();
    localStorage.setItem(`bridge.owner.${created.bridgeId}`, created.ownerToken);
    renderAt(`/b/${created.bridgeId}#${encoded}`);
    await user.click(await screen.findByRole('button', { name: 'Share' }));
    await user.click(screen.getByRole('tab', { name: 'Code' }));
    await waitFor(() => {
      expect(screen.getByTestId('connect-code')).toHaveTextContent(/^[A-Z]{3}-[A-Z]{3}$/);
    });
    const first = screen.getByTestId('connect-code').textContent ?? '';
    const stranger = await generateGuestKey();
    const joined = await memory.joinWithCode({ code: first });
    await memory.sendGuestKey({ sessionId: joined.sessionId, pollToken: joined.pollToken, publicKey: stranger.publicKey, device: 'Windows PC · Chrome' });
    const confirm = await screen.findByTestId('connect-confirm', {}, { timeout: 5000 });
    await user.click(within(confirm).getByRole('button', { name: 'Not me' }));
    expect(screen.queryByTestId('connect-confirm')).not.toBeInTheDocument();
    // the key was shown for comparing, but no bridge key followed
    expect((await memory.pollConnect({ sessionId: joined.sessionId, pollToken: joined.pollToken })).status).toBe('revealed');
    // the refused device cost no view
    expect((await memory.getBridge(created.bridgeId, created.ownerToken)).views).toBe(0);
    await waitFor(() => {
      const next = screen.getByTestId('connect-code').textContent ?? '';
      expect(next).toMatch(/^[A-Z]{3}-[A-Z]{3}$/);
      expect(next).not.toBe(first);
    });
  });

  it('opens no share panel when no views are left: the button is greyed out and says why', async () => {
    const user = userEvent.setup();
    const created = await memory.createBridge(3600, 1, 'secret');
    await memory.claim(created.bridgeId);
    const { encoded } = await generateBridgeKey();
    localStorage.setItem(`bridge.owner.${created.bridgeId}`, created.ownerToken);
    renderAt(`/b/${created.bridgeId}#${encoded}`);
    const share = await screen.findByRole('button', { name: 'Share' });
    expect(share).toHaveAttribute('aria-disabled', 'true');
    await user.click(share);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Code' })).not.toBeInTheDocument();
    expect(screen.getByRole('tooltip')).toHaveTextContent('All views are used, so the link lets no one else in.');
  });
});

describe('connect page keyboard', () => {
  it('moves between cells and validates letters', async () => {
    const user = userEvent.setup();
    renderAt('/connect');
    const first = screen.getByLabelText('Letter 1 of 6');
    await user.click(first);
    await user.keyboard('ab1c');
    expect(screen.getByLabelText('Letter 3 of 6')).toHaveValue('C');
    expect(screen.getByLabelText('Letter 4 of 6')).toHaveFocus();
    await user.keyboard('{Backspace}');
    expect(screen.getByLabelText('Letter 3 of 6')).toHaveFocus();
    await user.keyboard('{ArrowLeft}{ArrowRight}');
    expect(screen.getByLabelText('Letter 3 of 6')).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Connect' })).toBeDisabled();
    await user.keyboard('ioio');
    // I and O are not part of the safe alphabet
    expect(screen.getByRole('button', { name: 'Connect' })).toBeEnabled();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent(/did not work/);
  });
});

describe('HttpTransport — remaining calls', () => {
  it('builds the right requests', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const view = { id: 'b', createdAt: 'now', expiresAt: 'later', maxViews: 1, mode: 'secret', views: 0, role: 'owner', messages: [] };
    const answers: Record<string, { status: number; body?: unknown }> = {
      'GET /api/bridges/b': { status: 200, body: view },
      'POST /api/bridges/b/claims': { status: 201, body: { claimToken: 'c', view } },
      'POST /api/bridges/b/messages': { status: 201, body: { id: 'm', createdAt: 'now', from: 'owner', kind: 'text', body: 'QUJD' } },
      'DELETE /api/bridges/b/messages/m': { status: 204 },
      'POST /api/bridges/b/connect-codes': { status: 201, body: { sessionId: 's', code: 'ABCDEF', expiresAt: 'later' } },
      'POST /api/bridges/b/connect-codes/s/reveal': { status: 204 },
      'POST /api/bridges/b/connect-codes/s/key': { status: 204 },
      'POST /api/connect/s/key': { status: 204 },
      'POST /api/connect': { status: 201, body: { sessionId: 's', pollToken: 'poll', ownerKeyHash: 'H' } },
      'GET /api/connect/s': { status: 200, body: { status: 'waiting' } },
    };
    vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => {
      calls.push({ url: String(url), init: init ?? {} });
      const answer = answers[`${init?.method ?? 'GET'} ${String(url)}`] ?? { status: 404 };
      return Promise.resolve(answer.body === undefined ? new Response(null, { status: answer.status }) : new Response(JSON.stringify(answer.body), { status: answer.status }));
    });
    const t = new HttpTransport('/api');
    await t.getBridge('b', 'tok');
    await t.claim('b');
    await t.postMessage('b', 'tok', { id: 'm'.repeat(22), kind: 'text', body: 'QUJD' });
    await t.deleteMessage({ bridgeId: 'b', token: 'tok', messageId: 'm' });
    await t.createConnectCode({ bridgeId: 'b', ownerToken: 'tok', ownerKeyHash: 'H' });
    await t.revealConnectKey({ bridgeId: 'b', ownerToken: 'tok', sessionId: 's', ownerPublicKey: 'PUB' });
    await t.completeConnect({ bridgeId: 'b', ownerToken: 'tok', sessionId: 's', wrappedKey: 'WRAP' });
    await t.joinWithCode({ code: 'ABC-DEF' });
    await t.sendGuestKey({ sessionId: 's', pollToken: 'poll', publicKey: 'PUB', device: 'Mac · Chrome' });
    await t.pollConnect({ sessionId: 's', pollToken: 'poll' });
    expect(calls.map((c) => `${c.init.method ?? 'GET'} ${c.url}`)).toEqual([
      'GET /api/bridges/b',
      'POST /api/bridges/b/claims',
      'POST /api/bridges/b/messages',
      'DELETE /api/bridges/b/messages/m',
      'POST /api/bridges/b/connect-codes',
      'POST /api/bridges/b/connect-codes/s/reveal',
      'POST /api/bridges/b/connect-codes/s/key',
      'POST /api/connect',
      'POST /api/connect/s/key',
      'GET /api/connect/s',
    ]);
  });
});
