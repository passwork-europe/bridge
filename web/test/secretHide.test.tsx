// SPDX-License-Identifier: AGPL-3.0-only
import { act, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { encryptText, generateBridgeKey } from '@/crypto';
import type { Message } from '@/api/types';
import { useAutoHide } from '@/hooks/useAutoHide';
import { useMessageContent } from '@/hooks/useMessageContent';
import { SecretItem } from '@/components/SecretView';
import { ToastProvider } from '@/components/Toast';
import { MASK_DOTS, SECRET_SHOWN_MS } from '@/lib/secretMask';

import { BRIDGE_ID, MESSAGE_ID } from './support/binding';

async function renderSecret(text: string, user = userEvent.setup()): Promise<{ user: ReturnType<typeof userEvent.setup> }> {
  const { key } = await generateBridgeKey();
  const body = await encryptText(key, text, { bridgeId: BRIDGE_ID, messageId: MESSAGE_ID, from: 'owner' });
  const message: Message = { id: MESSAGE_ID, createdAt: '2026-10-20T10:00:00.000Z', from: 'owner', kind: 'text', body };
  render(
    <MemoryRouter>
      <ToastProvider>
        <SecretItem message={message} bridgeId={BRIDGE_ID} bridgeKey={key} fetchChunk={() => Promise.reject(new Error('no file'))} canDelete={false} onDelete={() => undefined} />
      </ToastProvider>
    </MemoryRouter>,
  );
  return { user };
}

function setVisibility(state: 'hidden' | 'visible'): void {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

const MASK = '•'.repeat(MASK_DOTS);

describe('a shown secret', () => {
  beforeEach(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('masks with the same twelve dots whatever its length', async () => {
    for (const text of ['1234', 'x'.repeat(40) + ' with spaces']) {
      const { unmount } = render(<span />);
      unmount();
      await renderSecret(text);
      expect((await screen.findByTestId('message-text')).textContent).toBe(MASK);
      document.body.innerHTML = '';
    }
    expect(MASK_DOTS).toBe(12);
  });

  it('goes back to dots when the page is hidden, and again after pagehide', async () => {
    const { user } = await renderSecret('first line\nsecond line');
    await screen.findByTestId('message-text');
    await user.click(screen.getByRole('button', { name: 'Show secret' }));
    // the text scrambles into place; what matters is that it is no longer the mask
    expect(screen.getByTestId('message-text').textContent).not.toBe(MASK);

    setVisibility('hidden');
    expect(screen.getByTestId('message-text').textContent).toBe(MASK);
    setVisibility('visible');
    expect(screen.getByTestId('message-text').textContent).toBe(MASK);

    await user.click(screen.getByRole('button', { name: 'Show secret' }));
    // the text scrambles into place; what matters is that it is no longer the mask
    expect(screen.getByTestId('message-text').textContent).not.toBe(MASK);
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    expect(screen.getByTestId('message-text').textContent).toBe(MASK);
  });

  it('goes back to dots after a minute on the screen', async () => {
    vi.useFakeTimers();
    const hide = vi.fn();
    const { rerender } = renderHook(({ shown }) => {
      useAutoHide(shown, hide);
    }, { initialProps: { shown: true } });
    vi.advanceTimersByTime(SECRET_SHOWN_MS - 1);
    expect(hide).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(hide).toHaveBeenCalledTimes(1);

    // hidden already: no clock runs, and no listener is left to call again
    rerender({ shown: false });
    vi.advanceTimersByTime(SECRET_SHOWN_MS * 2);
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    expect(hide).toHaveBeenCalledTimes(1);
  });
});

describe('useMessageContent', () => {
  it('opens a message, calls an id that is not 22 base64url characters an error, and lets go of the text on leaving', async () => {
    const { key } = await generateBridgeKey();
    const sealed = async (messageId: string, boundTo: string = messageId): Promise<Message> => ({
      id: messageId,
      createdAt: '2026-10-20T10:00:00.000Z',
      from: 'owner',
      kind: 'text',
      body: await encryptText(key, 'hunter2', { bridgeId: BRIDGE_ID, messageId: boundTo, from: 'owner' }),
    });
    const sealedGood = await sealed(MESSAGE_ID);
    // an id that is not an id the clients make: sealed for a good one, the server shows it under another
    const sealedBad = await sealed('short', MESSAGE_ID);

    const good = renderHook(() => useMessageContent(sealedGood, key, BRIDGE_ID));
    expect(good.result.current.kind).toBe('pending');
    await vi.waitFor(() => {
      expect(good.result.current).toEqual({ kind: 'text', text: 'hunter2' });
    });
    good.unmount();

    const bad = renderHook(() => useMessageContent(sealedBad, key, BRIDGE_ID));
    await vi.waitFor(() => {
      expect(bad.result.current.kind).toBe('error');
    });
    bad.unmount();
  });
});
