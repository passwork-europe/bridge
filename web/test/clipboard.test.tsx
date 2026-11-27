// SPDX-License-Identifier: AGPL-3.0-only
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AppSettings, OPEN_SETTINGS_EVENT } from '@/components/AppSettings';
import { ToastProvider } from '@/components/Toast';
import { HIDE_EVENT, useAutoHide } from '@/hooks/useAutoHide';
import { CLEAR_AFTER_MS, copyText } from '@/lib/clipboard';

type Webkit = { messageHandlers: Record<string, { postMessage: (message: unknown) => Promise<unknown> }> };
const setWebkit = (handlers: Webkit['messageHandlers']): void => {
  (window as unknown as { webkit?: Webkit }).webkit = { messageHandlers: handlers };
};

describe('what is copied from Bridge', () => {
  const writeText = vi.fn<(text: string) => Promise<void>>(() => Promise.resolve());
  let focused = true;

  beforeEach(() => {
    vi.useFakeTimers();
    writeText.mockClear();
    focused = true;
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    vi.spyOn(document, 'hasFocus').mockImplementation(() => focused);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    delete window.bridgeApp;
    delete (window as unknown as { webkit?: Webkit }).webkit;
  });

  it('is emptied from the browser clipboard after a minute, when this tab is in front and nothing else was copied', async () => {
    expect(await copyText('hunter2')).toBe(true);
    expect(writeText).toHaveBeenCalledWith('hunter2');
    vi.advanceTimersByTime(CLEAR_AFTER_MS - 1);
    expect(writeText).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(writeText).toHaveBeenLastCalledWith('');
  });

  it('is left alone when the person copied or cut something on the page since, or when the tab is not in front', async () => {
    await copyText('first');
    document.dispatchEvent(new Event('copy'));
    vi.advanceTimersByTime(CLEAR_AFTER_MS);
    expect(writeText).toHaveBeenCalledTimes(1);

    writeText.mockClear();
    await copyText('second');
    document.dispatchEvent(new Event('cut'));
    vi.advanceTimersByTime(CLEAR_AFTER_MS);
    expect(writeText).toHaveBeenCalledTimes(1);

    writeText.mockClear();
    await copyText('third');
    focused = false;
    vi.advanceTimersByTime(CLEAR_AFTER_MS);
    expect(writeText).toHaveBeenCalledTimes(1);
  });

  it('starts the clock again with each copy, so the newer one keeps its minute', async () => {
    await copyText('one');
    vi.advanceTimersByTime(CLEAR_AFTER_MS - 10_000);
    await copyText('two');
    vi.advanceTimersByTime(20_000);
    expect(writeText).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(CLEAR_AFTER_MS);
    expect(writeText).toHaveBeenLastCalledWith('');
  });

  it('goes to the app shell when there is one, which marks it, keeps it off other devices and empties it itself', async () => {
    const postMessage = vi.fn<(message: unknown) => Promise<unknown>>(() => Promise.resolve(true));
    window.bridgeApp = { platform: 'ios', server: 'https://bridge.example.com' };
    setWebkit({ bridgeCopy: { postMessage } });
    expect(await copyText('a link with a key')).toBe(true);
    expect(postMessage).toHaveBeenCalledWith({ text: 'a link with a key' });
    expect(writeText).not.toHaveBeenCalled();
    vi.advanceTimersByTime(CLEAR_AFTER_MS * 2);
    expect(writeText).not.toHaveBeenCalled();
  });

  it('falls back to the browser clipboard when the shell refuses or has no handler', async () => {
    window.bridgeApp = { platform: 'macos', server: 'https://bridge.example.com' };
    setWebkit({ bridgeCopy: { postMessage: () => Promise.reject(new Error('refused')) } });
    expect(await copyText('x')).toBe(true);
    expect(writeText).toHaveBeenCalledWith('x');
    delete (window as unknown as { webkit?: Webkit }).webkit;
    writeText.mockClear();
    expect(await copyText('y')).toBe(true);
    expect(writeText).toHaveBeenCalledWith('y');
  });

  it('never goes to a shell handler in a browser, even if a page set one', async () => {
    const postMessage = vi.fn<(message: unknown) => Promise<unknown>>(() => Promise.resolve(true));
    setWebkit({ bridgeCopy: { postMessage } });
    await copyText('z');
    expect(postMessage).not.toHaveBeenCalled();
    expect(writeText).toHaveBeenCalledWith('z');
  });
});

describe('the shell covering the screen', () => {
  afterEach(() => {
    cleanup();
  });

  it('takes a shown secret back to dots when it says so', () => {
    const hide = vi.fn();
    render(<Probe hide={hide} />);
    window.dispatchEvent(new Event(HIDE_EVENT));
    expect(hide).toHaveBeenCalledTimes(1);
  });
});

function Probe({ hide }: { readonly hide: () => void }): React.JSX.Element {
  useAutoHide(true, hide);
  return <span />;
}

describe('the Mac window’s switch in Settings', () => {
  afterEach(() => {
    cleanup();
    delete window.bridgeApp;
    delete (window as unknown as { webkit?: Webkit }).webkit;
  });

  function openSettings(): void {
    render(
      <MemoryRouter>
        <ToastProvider>
          <AppSettings />
        </ToastProvider>
      </MemoryRouter>,
    );
    act(() => {
      window.dispatchEvent(new Event(OPEN_SETTINGS_EVENT));
    });
  }

  it('shows the switch in the Mac app, reads the state, and sets it', async () => {
    const calls: unknown[] = [];
    let hide = true;
    window.bridgeApp = { platform: 'macos', server: 'https://bridge.example.com' };
    setWebkit({
      bridgeWindow: {
        postMessage: (message) => {
          calls.push(message);
          const body = message as { action: string; hide?: boolean };
          if (body.action === 'set') hide = body.hide ?? hide;
          return Promise.resolve({ hide });
        },
      },
    });
    openSettings();
    const toggle = await screen.findByTestId('window-privacy-switch');
    expect(screen.getByText('Hide this window from recording')).toBeInTheDocument();
    expect(toggle).toBeChecked();
    fireEvent.click(toggle);
    await waitFor(() => {
      expect(toggle).not.toBeChecked();
    });
    expect(calls).toContainEqual({ action: 'set', hide: false });
  });

  it('is not there on iPhone, iPad or in a browser', () => {
    window.bridgeApp = { platform: 'ios', server: 'https://bridge.example.com' };
    setWebkit({ bridgeWindow: { postMessage: () => Promise.resolve({ hide: true }) } });
    openSettings();
    expect(screen.queryByTestId('window-privacy-settings')).not.toBeInTheDocument();
  });
});
