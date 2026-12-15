// SPDX-License-Identifier: AGPL-3.0-only
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '@/components/Toast';
import { AppSettings, OPEN_SETTINGS_EVENT } from '@/components/AppSettings';
import { HttpTransport } from '@/api/http';
import { APP_PUSH_EVENT, apiBase, appPush, appServer, appShell, installApp, isApp, normalizeServer, publicOrigin, setAppServer } from '@/lib/app';
import { thisDevice } from '@/lib/nearby';
import { useAppPush } from '@/lib/useAppPush';
import { connectLink, shareLink } from '@/lib/links';

const SHIPPED = 'https://bridge.example.com';

function enterApp(platform = 'ios', server = SHIPPED): void {
  window.bridgeApp = { platform, server };
}

describe('the native app shell', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    delete window.bridgeApp;
    delete document.documentElement.dataset.app;
    window.localStorage.removeItem('bridge.server');
  });

  it('is absent in a browser: the API and the links stay on this origin', () => {
    expect(appShell()).toBeNull();
    expect(isApp()).toBe(false);
    expect(appServer()).toBeNull();
    expect(apiBase()).toBe('/api');
    expect(publicOrigin()).toBe(window.location.origin);
    installApp();
    expect(document.documentElement.dataset.app).toBeUndefined();
  });

  it('follows the keyboard on iPhone and iPad, where the shell keeps the web view still, and leaves a Mac window alone (FRAME-KBD-01)', () => {
    const vv = Object.assign(new EventTarget(), { height: 700, offsetTop: 0 });
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv });
    const root = document.documentElement;
    try {
      enterApp('macos');
      installApp();
      expect(root.style.getPropertyValue('--app-h')).toBe('');
      for (const platform of ['ios', 'ipados']) {
        root.style.removeProperty('--app-h');
        enterApp(platform);
        installApp();
        expect(root.style.getPropertyValue('--app-h')).toBe('700px');
      }
      // the keyboard comes up: the visible part of the screen gets shorter and the document is marked
      vv.height = 400;
      vv.dispatchEvent(new Event('resize'));
      expect(root.style.getPropertyValue('--app-h')).toBe('400px');
      expect(root.hasAttribute('data-keyboard')).toBe(true);
    } finally {
      Reflect.deleteProperty(window, 'visualViewport');
      root.style.removeProperty('--app-h');
      root.style.removeProperty('--app-top');
      root.removeAttribute('data-keyboard');
    }
  });

  it('marks the pane beside the guide by the window\'s width on the Mac, where no frame is followed (FRAME-DET-05)', () => {
    const asked: string[] = [];
    const answer = { compact: true };
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: (media: string) => {
        asked.push(media);
        return Object.assign(new EventTarget(), { matches: answer.compact && media === '(min-width: 600px) and (max-width: 701px)', media });
      },
    });
    const root = document.documentElement;
    try {
      enterApp('macos');
      installApp();
      // the Mac's window is asked one thing only: no frame, no strip, no rail
      expect(asked).toEqual(['(min-width: 600px) and (max-width: 701px)']);
      expect(root.dataset.pane).toBe('compact');
      expect(root.hasAttribute('data-frame')).toBe(false);
      expect(root.dataset.bar).toBeUndefined();
      // a window wide enough for the guide and the pane's wide layout: no mark
      delete root.dataset.pane;
      answer.compact = false;
      installApp();
      expect(root.dataset.pane).toBeUndefined();
    } finally {
      Reflect.deleteProperty(window, 'matchMedia');
      delete root.dataset.pane;
    }
  });

  it('reads the note the shell leaves, and ignores one that is not from the shell', () => {
    enterApp('macos');
    expect(appShell()).toEqual({ platform: 'macos', server: SHIPPED, testFlight: false });
    installApp();
    expect(document.documentElement.dataset.app).toBe('macos');
    expect(apiBase()).toBe(`${SHIPPED}/api`);
    expect(publicOrigin()).toBe(SHIPPED);
    expect(shareLink('K7mN9pQr', 'secret')).toBe(`${SHIPPED}/b/K7mN9pQr#secret`);
    expect(connectLink()).toBe(`${SHIPPED}/connect`);

    window.bridgeApp = { platform: 'android', server: SHIPPED };
    expect(appShell()).toBeNull();
    window.bridgeApp = { platform: 'ios', server: 'not a server' };
    expect(appShell()).toBeNull();
    window.bridgeApp = 'ios';
    expect(appShell()).toBeNull();
  });

  it('turns what a person types into a server origin', () => {
    expect(normalizeServer('bridge.example.com')).toBe('https://bridge.example.com');
    expect(normalizeServer('  https://bridge.example.com/some/path/ ')).toBe('https://bridge.example.com');
    expect(normalizeServer('HTTPS://Bridge.Example.com:8443')).toBe('https://bridge.example.com:8443');
    expect(normalizeServer('http://localhost:8080')).toBe('http://localhost:8080');
    expect(normalizeServer('http://bridge.local')).toBe('http://bridge.local');
    // plain http is only for a server on this machine; anything else has to be https
    expect(normalizeServer('http://bridge.example.com')).toBeNull();
    expect(normalizeServer('ftp://bridge.example.com')).toBeNull();
    expect(normalizeServer('https://user:secret@bridge.example.com')).toBeNull();
    expect(normalizeServer('')).toBeNull();
    expect(normalizeServer('not a server')).toBeNull();
    expect(normalizeServer('nope nope')).toBeNull();
    expect(normalizeServer('https://[::1]:8443')).toBe('https://[::1]:8443');
    expect(normalizeServer('https://brücke.example')).toBe('https://xn--brcke-lva.example');
  });

  it('keeps the server the person chose on this device, and returns to the shipped one on request', () => {
    enterApp();
    setAppServer('https://bridge.corp.example');
    expect(appServer()).toBe('https://bridge.corp.example');
    expect(apiBase()).toBe('https://bridge.corp.example/api');
    expect(shareLink('K7mN9pQr', 'secret')).toBe('https://bridge.corp.example/b/K7mN9pQr#secret');
    // a value that is not an origin is ignored, not trusted
    window.localStorage.setItem('bridge.server', 'not a server');
    expect(appServer()).toBe(SHIPPED);
    setAppServer(null);
    expect(window.localStorage.getItem('bridge.server')).toBeNull();
    expect(appServer()).toBe(SHIPPED);
  });

  it('in the app only: the Settings row (or the Mac menu) opens the settings, with the appearance and the server', () => {
    const { container } = render(createElement(MemoryRouter, null, createElement(ToastProvider, null, createElement(AppSettings))));
    expect(container.querySelector('[data-testid="app-settings-row"]')).toBeNull();
    cleanup();

    enterApp();
    const reload = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, reload } as unknown as Location);
    render(createElement(MemoryRouter, null, createElement(ToastProvider, null, createElement(AppSettings))));
    fireEvent.click(screen.getByTestId('app-settings-row'));
    const dialog = screen.getByRole('dialog', { name: 'Settings' });
    expect(screen.getByRole('radiogroup', { name: 'Appearance' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Dark' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    const field = screen.getByLabelText('Server');
    expect(field).toHaveValue('bridge.example.com');

    // Done with the server unchanged just closes
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(dialog).not.toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();

    // the Mac's Settings… menu item opens the same sheet
    act(() => {
      window.dispatchEvent(new Event(OPEN_SETTINGS_EVENT));
    });
    fireEvent.change(screen.getByLabelText('Server'), { target: { value: 'nope nope' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter an address like bridge.example.com');
    expect(reload).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Server'), { target: { value: 'bridge.corp.example' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(window.localStorage.getItem('bridge.server')).toBe('https://bridge.corp.example');
    expect(reload).toHaveBeenCalledTimes(1);
    cleanup();

    // back to the shipped server: offered only while another one is chosen
    render(createElement(MemoryRouter, null, createElement(ToastProvider, null, createElement(AppSettings))));
    fireEvent.click(screen.getByTestId('app-settings-row'));
    fireEvent.click(screen.getByRole('button', { name: 'Use bridge.example.com' }));
    expect(window.localStorage.getItem('bridge.server')).toBeNull();
    expect(reload).toHaveBeenCalledTimes(2);
    window.localStorage.removeItem('bridge.theme');
    delete document.documentElement.dataset.theme;
  });
});

describe('the app link for the visitor’s device', () => {
  it('names the app that fits, and none where there is no app', async () => {
    const { platformFor, deviceOf } = await import('@/components/appLinks');
    expect(deviceOf('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 5)).toBe('iphone');
    expect(deviceOf('Mozilla/5.0 (iPad; CPU OS 16_0 like Mac OS X)', 5)).toBe('ipad');
    // iPadOS asks for desktop sites as a Mac, but has a touch screen
    expect(deviceOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe('ipad');
    expect(deviceOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe('mac');
    expect(deviceOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 0)).toBe('other');
    expect(deviceOf('Mozilla/5.0 (Linux; Android 14)', 5)).toBe('other');
    expect(platformFor('mac')?.action).toBe('Install from the App Store');
    expect(platformFor('mac')?.href).toBe('https://bridge.passwork.pro/download-macos');
    expect(platformFor('iphone')?.href).toBe('https://bridge.passwork.pro/download-ios');
    expect(platformFor('ipad')?.href).toBe('https://bridge.passwork.pro/download-ios');
    expect(platformFor('other')).toBeNull();
  });
});

describe('notifications in the app', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    delete window.bridgeApp;
  });

  const TOKEN = 'ab'.repeat(32);

  it('read the device token the shell hands over, and only a real one', () => {
    expect(appPush()).toBeNull();
    window.bridgeApp = { platform: 'ios', server: SHIPPED };
    expect(appPush()).toBeNull();
    window.bridgeApp = { platform: 'ios', server: SHIPPED, push: { token: TOKEN, env: 'sandbox' } };
    expect(appPush()).toEqual({ token: TOKEN, env: 'sandbox' });
    window.bridgeApp = { platform: 'ios', server: SHIPPED, push: { token: 'nope', env: 'sandbox' } };
    expect(appPush()).toBeNull();
    window.bridgeApp = { platform: 'ios', server: SHIPPED, push: { token: TOKEN, env: 'staging' } };
    expect(appPush()).toBeNull();
    window.bridgeApp = { platform: 'ios', server: SHIPPED, push: 'token' };
    expect(appPush()).toBeNull();
  });

  it('follow the token as it arrives, and name the device as the app', () => {
    expect(thisDevice()).not.toContain('Bridge app');
    window.bridgeApp = { platform: 'ipados', server: SHIPPED };
    expect(thisDevice()).toBe('iPad · Bridge app');
    window.bridgeApp = { platform: 'ios', server: SHIPPED };
    expect(thisDevice()).toBe('iPhone · Bridge app');
    window.bridgeApp = { platform: 'macos', server: SHIPPED };
    expect(thisDevice()).toBe('Mac · Bridge app');

    const seen: (string | null)[] = [];
    function Probe(): null {
      seen.push(useAppPush()?.token ?? null);
      return null;
    }
    render(createElement(Probe));
    act(() => {
      window.bridgeApp = { platform: 'macos', server: SHIPPED, push: { token: TOKEN, env: 'production' } };
      window.dispatchEvent(new Event(APP_PUSH_EVENT));
    });
    act(() => {
      window.dispatchEvent(new Event(APP_PUSH_EVENT));
    });
    expect([...new Set(seen)]).toEqual([null, TOKEN]);
  });

  it('go to the server: a subscription per bridge, with the token in a header (the nearby stream is in sse.test.ts)', async () => {
    const t = new HttpTransport('/api');
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 204 }));
    await t.subscribePush('b1', 'owner-token', { token: TOKEN, env: 'production' });
    const [url, init] = fetchSpy.mock.calls[0] ?? [];
    expect(url).toBe('/api/bridges/b1/push');
    expect(init?.method).toBe('POST');
    expect(init?.body).toBe(JSON.stringify({ token: TOKEN, env: 'production' }));
  });
});
