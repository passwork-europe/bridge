// SPDX-License-Identifier: AGPL-3.0-only
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MemoryTransport } from '@/api/memory';
import { QuickSendHost } from '@/components/QuickSendHost';
import { QuickSendSettings } from '@/components/QuickSendSettings';
import { keyOf, recordShortcut } from '@/lib/macKeys';
import { QUICK_SEND_EVENT, quickSendProblem, takeQuickSend } from '@/lib/quickSend';

const memory = new MemoryTransport();
vi.mock('@transport', () => ({
  get transport() {
    return memory;
  },
}));

const REQUEST = '7d1c0a52-3b5e-4c61-8a0f-2e9b4d6c1f33';

interface Posted {
  readonly action: string;
  readonly request?: string;
  readonly link?: string;
  readonly problem?: string;
  readonly target?: string;
}

/** A shell that records what the page tells it, and answers settings messages from `state`. */
function installShell(state: Record<string, unknown> = {}): Posted[] {
  const posted: Posted[] = [];
  const current = {
    enabled: true, keyCode: 8, modifiers: 3, label: '⌘⌥C', accessibility: false, login: 'off', menuBar: undefined as boolean | undefined, dock: undefined as boolean | undefined,
    chat: { enabled: true, keyCode: 1, modifiers: 3, label: '⌘⌥S' },
    ...state,
  };
  (window as unknown as { webkit: unknown }).webkit = {
    messageHandlers: {
      bridgeQuickSend: {
        postMessage: (message: Posted & Record<string, unknown>) => {
          posted.push(message);
          if (message.action === 'menuBar' && current.dock !== false) current.menuBar = message.on as boolean;
          if (message.action === 'dock') {
            current.dock = message.on as boolean;
            if (!current.dock) current.menuBar = true;
          }
          if (message.action === 'set') {
            const next = { enabled: message.enabled, keyCode: message.keyCode, modifiers: message.modifiers, label: message.label };
            if (message.target === 'chat') current.chat = next as typeof current.chat;
            else Object.assign(current, next);
          }
          return Promise.resolve(message.action === 'finished' ? null : { ...current });
        },
      },
    },
  };
  window.bridgeApp = { platform: 'macos', server: 'https://bridge.example.com' };
  return posted;
}

afterEach(() => {
  cleanup();
  delete window.bridgeApp;
  delete (window as unknown as { webkit?: unknown }).webkit;
  vi.restoreAllMocks();
});

describe('the shortcut recorder', () => {
  const press = (code: string, keys: { meta?: boolean; alt?: boolean; ctrl?: boolean; shift?: boolean } = {}) =>
    recordShortcut({ code, metaKey: keys.meta ?? false, altKey: keys.alt ?? false, ctrlKey: keys.ctrl ?? false, shiftKey: keys.shift ?? false });

  it('writes a key with its modifiers the way a Mac does', () => {
    expect(press('KeyB', { ctrl: true, alt: true })).toEqual({ shortcut: { keyCode: 11, modifiers: 6, label: '⌃⌥B' } });
    expect(press('Digit1', { meta: true, shift: true })).toEqual({ shortcut: { keyCode: 18, modifiers: 9, label: '⇧⌘1' } });
    expect(press('Space', { ctrl: true, alt: true, meta: true })).toEqual({ shortcut: { keyCode: 49, modifiers: 7, label: '⌃⌥⌘Space' } });
  });

  it('waits while only modifiers are down', () => {
    expect(press('ControlLeft', { ctrl: true })).toBeNull();
    expect(press('ShiftRight', { shift: true })).toBeNull();
  });

  it('refuses a key that would fire while typing, or one it does not know', () => {
    expect(press('KeyB')).toHaveProperty('problem');
    expect(press('KeyB', { shift: true })).toHaveProperty('problem');
    expect(press('Escape', { meta: true })).toHaveProperty('problem');
  });

  it('lets an F-key stand alone', () => {
    expect(press('F5')).toEqual({ shortcut: { keyCode: 96, modifiers: 0, label: 'F5' } });
  });

  it('knows the Mac key codes of letters, digits and arrows', () => {
    expect(keyOf('KeyA')?.keyCode).toBe(0);
    expect(keyOf('KeyZ')?.keyCode).toBe(6);
    expect(keyOf('Digit0')?.keyCode).toBe(29);
    expect(keyOf('ArrowUp')?.keyCode).toBe(126);
    expect(keyOf('NumpadAdd')).toBeNull();
  });
});

describe('what a quick send accepts', () => {
  it('refuses a text over 50 KB and a file over 100 MB, and nothing else', () => {
    expect(quickSendProblem({ text: 'x'.repeat(50 * 1024), file: null })).toBeNull();
    expect(quickSendProblem({ text: 'x'.repeat(50 * 1024 + 1), file: null })).toMatch(/50 KB/);
    expect(quickSendProblem({ text: null, file: new File(['a'], 'a.txt') })).toBeNull();
    const big = new File([], 'big.bin');
    Object.defineProperty(big, 'size', { value: 100 * 1024 * 1024 + 1 });
    expect(quickSendProblem({ text: null, file: big })).toMatch(/100 MB/);
  });

  it('takes the request once, and none in a browser', async () => {
    expect(await takeQuickSend()).toBeNull();
    window.bridgeApp = { platform: 'macos', server: 'https://bridge.example.com', quickSend: { request: REQUEST, text: 'hunter2' } };
    expect(await takeQuickSend()).toEqual({ kind: 'send', request: REQUEST, content: { text: 'hunter2', file: null } });
    expect(await takeQuickSend()).toBeNull();
  });

  it('takes a chat request without reading any content', async () => {
    window.bridgeApp = { platform: 'macos', server: 'https://bridge.example.com', quickSend: { request: REQUEST, kind: 'chat' } };
    expect(await takeQuickSend()).toEqual({ kind: 'chat', request: REQUEST });
    expect(await takeQuickSend()).toBeNull();
  });

  it('ignores a note without a proper request id', async () => {
    window.bridgeApp = { platform: 'macos', server: 'https://bridge.example.com', quickSend: { request: 'not-an-id', text: 'x' } };
    expect(await takeQuickSend()).toBeNull();
  });
});

describe('the quick-send host', () => {
  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
  });

  it('seals the text, makes a one-day, one-view bridge and hands the shell the link', async () => {
    const posted = installShell();
    const create = vi.spyOn(memory, 'createBridge');
    render(<QuickSendHost />);
    window.bridgeApp = { ...(window.bridgeApp as object), quickSend: { request: REQUEST, text: 'correct horse battery staple' } };
    act(() => {
      window.dispatchEvent(new Event(QUICK_SEND_EVENT));
    });
    await waitFor(() => {
      expect(posted.some((message) => message.action === 'finished')).toBe(true);
    });
    expect(create).toHaveBeenCalledWith(86_400, 1, 'secret');
    const done = posted.find((message) => message.action === 'finished');
    expect(done?.request).toBe(REQUEST);
    expect(done?.link).toMatch(/^https:\/\/bridge\.example\.com\/b\/[^#/]+#.+/);
    expect(done?.problem).toBeUndefined();
    // the secret is in no message to the shell and in no log
    expect(JSON.stringify(posted)).not.toContain('correct horse');
    expect(vi.mocked(console.log)).not.toHaveBeenCalled();
  });

  it('seals a staged file, posts it and answers once with the link', async () => {
    const posted = installShell();
    const fileId = '3f2b8c1e-5a47-4d0e-9c6a-1b2d3e4f5a6b';
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('file body'))));
    const postFile = vi.spyOn(memory, 'postFile');
    render(<QuickSendHost />);
    window.bridgeApp = { ...(window.bridgeApp as object), quickSend: { request: REQUEST, id: fileId, name: 'notes.txt', type: 'text/plain' } };
    act(() => {
      window.dispatchEvent(new Event(QUICK_SEND_EVENT));
    });
    await waitFor(() => {
      expect(posted.some((message) => message.action === 'finished')).toBe(true);
    });
    vi.unstubAllGlobals();
    expect(postFile).toHaveBeenCalledTimes(1);
    expect(posted.filter((message) => message.action === 'finished')).toHaveLength(1);
    expect(posted[0]).toMatchObject({ request: REQUEST, link: expect.stringMatching(/^https:\/\/bridge\.example\.com\/b\/[^#/]+#.+/) as unknown });
  });

  it('tells the shell why when the text is too long', async () => {
    const posted = installShell();
    render(<QuickSendHost />);
    window.bridgeApp = { ...(window.bridgeApp as object), quickSend: { request: REQUEST, text: 'x'.repeat(60 * 1024) } };
    act(() => {
      window.dispatchEvent(new Event(QUICK_SEND_EVENT));
    });
    await waitFor(() => {
      expect(posted).toHaveLength(1);
    });
    expect(posted[0]).toMatchObject({ action: 'finished', request: REQUEST, problem: expect.stringContaining('50 KB') as unknown });
  });

  it('answers a request with nothing in it', async () => {
    const posted = installShell();
    render(<QuickSendHost />);
    window.bridgeApp = { ...(window.bridgeApp as object), quickSend: { request: REQUEST } };
    act(() => {
      window.dispatchEvent(new Event(QUICK_SEND_EVENT));
    });
    await waitFor(() => {
      expect(posted).toHaveLength(1);
    });
    expect(posted[0]?.problem).toBeDefined();
  });
});

describe('the secret chat shortcut', () => {
  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
  });

  it('makes a chat bridge for two devices and a day, empty, and hands the shell its link', async () => {
    const posted = installShell();
    const create = vi.spyOn(memory, 'createBridge');
    const send = vi.spyOn(memory, 'postMessage');
    render(<QuickSendHost />);
    window.bridgeApp = { ...(window.bridgeApp as object), quickSend: { request: REQUEST, kind: 'chat' } };
    act(() => {
      window.dispatchEvent(new Event(QUICK_SEND_EVENT));
    });
    await waitFor(() => {
      expect(posted.some((message) => message.action === 'finished')).toBe(true);
    });
    expect(create).toHaveBeenCalledWith(86_400, 2, 'chat');
    expect(send).not.toHaveBeenCalled();
    const finished = posted.find((message) => message.action === 'finished');
    expect(finished?.request).toBe(REQUEST);
    expect(finished?.link).toMatch(/^https:\/\/bridge\.example\.com\/b\/[\w-]+#[\w-]+$/);
  });

  it('tells the shell why when the chat cannot be made', async () => {
    const posted = installShell();
    vi.spyOn(memory, 'createBridge').mockRejectedValueOnce(new Error('down'));
    render(<QuickSendHost />);
    window.bridgeApp = { ...(window.bridgeApp as object), quickSend: { request: REQUEST, kind: 'chat' } };
    act(() => {
      window.dispatchEvent(new Event(QUICK_SEND_EVENT));
    });
    await waitFor(() => {
      expect(posted.find((message) => message.action === 'finished')?.problem).toBe('Could not create the chat. Please try again.');
    });
  });

  it('shows its own switch and shortcut, and records a new one for the chat only', async () => {
    const posted = installShell();
    const user = userEvent.setup();
    render(<QuickSendSettings />);
    const field = await screen.findByTestId('chat-shortcut-shortcut');
    expect(field).toHaveTextContent('⌘⌥S');
    expect(screen.getByTestId('quick-send-shortcut')).toHaveTextContent('⌘⌥C');
    await user.click(field);
    await user.keyboard('{Control>}{Alt>}j{/Alt}{/Control}');
    await waitFor(() => {
      expect(screen.getByTestId('chat-shortcut-shortcut')).toHaveTextContent('⌃⌥J');
    });
    expect(posted.find((message) => message.action === 'set')).toMatchObject({ target: 'chat', enabled: true, keyCode: 38, modifiers: 6 });
    expect(screen.getByTestId('quick-send-shortcut')).toHaveTextContent('⌘⌥C');
  });

  it('turns the chat shortcut off without touching the send shortcut', async () => {
    const posted = installShell();
    const user = userEvent.setup();
    render(<QuickSendSettings />);
    await user.click(await screen.findByRole('switch', { name: 'Secret chat shortcut' }));
    await waitFor(() => {
      expect(screen.queryByTestId('chat-shortcut-shortcut')).toBeNull();
    });
    expect(posted.find((message) => message.action === 'set')).toMatchObject({ target: 'chat', enabled: false });
    expect(screen.getByTestId('quick-send-shortcut')).toBeInTheDocument();
  });

  it('shows the shell\'s refusal under the shortcut it is about', async () => {
    installShell({ problem: 'Bridge could not register ⌘⌥S. Choose another shortcut.', problemTarget: 'chat' });
    render(<QuickSendSettings />);
    await screen.findByTestId('chat-shortcut-shortcut');
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByRole('alert')).toHaveTextContent('⌘⌥S');
  });
});

describe('the quick-send settings', () => {
  it('draws nothing in a browser or on an iPhone', () => {
    const { container } = render(<QuickSendSettings />);
    expect(container).toBeEmptyDOMElement();
    window.bridgeApp = { platform: 'ios', server: 'https://bridge.example.com' };
    const again = render(<QuickSendSettings />);
    expect(again.container).toBeEmptyDOMElement();
  });

  it('shows the shortcut and records a new one', async () => {
    const posted = installShell();
    const user = userEvent.setup();
    render(<QuickSendSettings />);
    const field = await screen.findByTestId('quick-send-shortcut');
    expect(field).toHaveTextContent('⌘⌥C');
    await user.click(field);
    expect(field).toHaveTextContent('Press the keys');
    await user.keyboard('{Control>}{Alt>}{Meta>}k{/Meta}{/Alt}{/Control}');
    await waitFor(() => {
      expect(screen.getByTestId('quick-send-shortcut')).toHaveTextContent('⌃⌥⌘K');
    });
    expect(posted.find((message) => message.action === 'set')).toMatchObject({ target: 'send', enabled: true, keyCode: 40, modifiers: 7, label: '⌃⌥⌘K' });
  });

  it('says why a bare key will not do, and keeps the old shortcut', async () => {
    installShell();
    const user = userEvent.setup();
    render(<QuickSendSettings />);
    await user.click(await screen.findByTestId('quick-send-shortcut'));
    await user.keyboard('k');
    expect(await screen.findByRole('alert')).toHaveTextContent(/⌘, ⌃ or ⌥/);
    await user.keyboard('{Escape}');
    expect(screen.getByTestId('quick-send-shortcut')).toHaveTextContent('⌘⌥C');
  });

  it('has the shell ignore the old shortcut while a new one is recorded', async () => {
    const posted = installShell();
    const user = userEvent.setup();
    render(<QuickSendSettings />);
    await user.click(await screen.findByTestId('quick-send-shortcut'));
    await waitFor(() => {
      expect(posted.some((message) => message.action === 'recording')).toBe(true);
    });
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(posted.filter((message) => message.action === 'recording')).toHaveLength(2);
    });
  });

  it('turns the shortcut on and off with a real switch, from the keyboard too', async () => {
    const posted = installShell();
    const user = userEvent.setup();
    render(<QuickSendSettings />);
    const toggle = await screen.findByRole('switch', { name: 'Send shortcut' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    toggle.focus();
    await user.keyboard(' ');
    await waitFor(() => {
      expect(screen.getByRole('switch', { name: 'Send shortcut' })).toHaveAttribute('aria-checked', 'false');
    });
    expect(posted.find((message) => message.action === 'set')).toMatchObject({ enabled: false, keyCode: 8, modifiers: 3 });
    // off: no recorder and no Accessibility words under it
    expect(screen.queryByTestId('quick-send-shortcut')).toBeNull();
    expect(screen.queryByTestId('quick-send-accessibility')).toBeNull();
    await user.keyboard('{Enter}');
    expect(await screen.findByTestId('quick-send-shortcut')).toBeInTheDocument();
  });

  it('turns Open Bridge at login on and off', async () => {
    const posted = installShell({ login: 'off' });
    const user = userEvent.setup();
    render(<QuickSendSettings />);
    const toggle = await screen.findByRole('switch', { name: 'Open Bridge at login' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    await user.click(toggle);
    expect(posted.find((message) => message.action === 'login')).toMatchObject({ on: true });
  });

  it('shows the menu bar icon switch and tells the shell, and has none in a build without the icon', async () => {
    const posted = installShell({ menuBar: true });
    const user = userEvent.setup();
    render(<QuickSendSettings />);
    const toggle = await screen.findByRole('switch', { name: 'Show icon in the menu bar' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    await user.click(toggle);
    expect(posted.find((message) => message.action === 'menuBar')).toMatchObject({ on: false });
  });

  it('shows the Dock switch; turning it off tells the shell, and the menu bar switch is then fixed on', async () => {
    const posted = installShell({ menuBar: true, dock: true });
    const user = userEvent.setup();
    render(<QuickSendSettings />);
    const dock = await screen.findByRole('switch', { name: 'Show Bridge in the Dock' });
    expect(dock).toHaveAttribute('aria-checked', 'true');
    const bar = screen.getByRole('switch', { name: 'Show icon in the menu bar' });
    expect(bar).toBeEnabled();
    await user.click(dock);
    expect(posted.find((message) => message.action === 'dock')).toMatchObject({ on: false });
    await waitFor(() => { expect(dock).toHaveAttribute('aria-checked', 'false'); });
    expect(bar).toBeDisabled();
    expect(bar).toHaveAttribute('aria-checked', 'true');
    expect(bar).toHaveAccessibleDescription('Stays on while Bridge is hidden from the Dock.');
  });

  it('draws no Dock switch when the app does not report one', async () => {
    installShell({ menuBar: true });
    render(<QuickSendSettings />);
    expect(await screen.findByTestId('quick-send-menubar')).toBeInTheDocument();
    expect(screen.queryByTestId('quick-send-dock')).toBeNull();
  });

  it('draws no menu bar switch when the app does not report one', async () => {
    installShell();
    render(<QuickSendSettings />);
    expect(await screen.findByTestId('quick-send-login')).toBeInTheDocument();
    expect(screen.queryByTestId('quick-send-menubar')).toBeNull();
  });

  it('has no Check for updates', async () => {
    installShell();
    render(<QuickSendSettings />);
    expect(await screen.findByTestId('quick-send-login')).toBeInTheDocument();
    expect(screen.queryByTestId('check-updates')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Check for updates' })).toBeNull();
  });

  it('offers Accessibility until it is allowed', async () => {
    const posted = installShell({ accessibility: false });
    const user = userEvent.setup();
    render(<QuickSendSettings />);
    await user.click(await screen.findByTestId('quick-send-accessibility'));
    expect(posted.some((message) => message.action === 'accessibility')).toBe(true);
  });

  it('does not mention Accessibility in the App Store build', async () => {
    installShell({ accessibility: false, copiesSelection: false });
    render(<QuickSendSettings />);
    expect(await screen.findByText('Bridge sends what you last copied.')).toBeInTheDocument();
    expect(screen.queryByTestId('quick-send-accessibility')).toBeNull();
  });
});
