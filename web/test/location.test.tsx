// SPDX-License-Identifier: AGPL-3.0-only
import { bind } from './support/binding';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { decryptText, encryptText, generateBridgeKey } from '@/crypto';
import type { BridgeView, Message } from '@/api/types';
import { ChatView } from '@/components/ChatView';
import { ToastProvider } from '@/components/Toast';
import { embedUrl, formatPlace, mapUrl, parseCoordinates, parsePlace, placeToText } from '@/lib/location';

let key: CryptoKey;
const id = (name: string): string => name.padEnd(22, 'x');

describe('place text (CHAT-LOC)', () => {
  it('round-trips a place through the geo: text, six decimals, with the accuracy', () => {
    const text = placeToText({ latitude: 51.500729, longitude: -0.124625, accuracy: 24.6 });
    expect(text).toBe('geo:51.500729,-0.124625;u=25');
    expect(parsePlace(text)).toEqual({ latitude: 51.500729, longitude: -0.124625, accuracy: 25 });
    expect(parsePlace(placeToText({ latitude: 0, longitude: 0, accuracy: null }))).toEqual({ latitude: 0, longitude: 0, accuracy: null });
  });
  it('reads only a whole message that is a place, in range', () => {
    expect(parsePlace('see geo:1,2')).toBeNull();
    expect(parsePlace('geo:91,0')).toBeNull();
    expect(parsePlace('geo:0,181')).toBeNull();
    expect(parsePlace('geo:1.1234567,2')).toBeNull();
    expect(parsePlace('hello')).toBeNull();
  });
  it('opens the build\'s map: Google by default, Yandex with longitude first', () => {
    const place = { latitude: 51.500729, longitude: -0.124625, accuracy: null };
    expect(mapUrl(place)).toBe('https://www.google.com/maps/search/?api=1&query=51.500729,-0.124625');
    expect(mapUrl(place, 'yandex')).toBe('https://yandex.com/maps/?pt=-0.124625,51.500729&z=16&l=map');
    expect(embedUrl(place)).toBe('https://www.google.com/maps?q=51.500729,-0.124625&z=16&output=embed');
    expect(embedUrl(place, 'yandex')).toBe('https://yandex.com/map-widget/v1/?ll=-0.124625,51.500729&z=16&pt=-0.124625,51.500729,pm2rdm');
    expect(embedUrl(place, 'google', 99)).toContain('z=19');
    expect(embedUrl(place, 'yandex', 0)).toContain('z=3');
    expect(formatPlace(place)).toBe('51.50073, -0.12462');
  });
});

describe('typed coordinates (CHAT-LOC-09)', () => {
  it('reads one line: comma, space or semicolon, N S E W, degree signs, decimal commas', () => {
    const london = { latitude: 51.5007, longitude: -0.1246, accuracy: null };
    expect(parseCoordinates('51.5007, -0.1246')).toEqual(london);
    expect(parseCoordinates('  51.5007 -0.1246 ')).toEqual(london);
    expect(parseCoordinates('51.5007;-0.1246')).toEqual(london);
    expect(parseCoordinates('51.5007° N, 0.1246° W')).toEqual(london);
    expect(parseCoordinates('33.8688 S 151.2093 E')).toEqual({ latitude: -33.8688, longitude: 151.2093, accuracy: null });
    expect(parseCoordinates('51,5007 -0,1246')).toEqual(london);
    expect(parseCoordinates('0, 0')).toEqual({ latitude: 0, longitude: 0, accuracy: null });
  });
  it('refuses anything else: one number, words, out of range, a link, more than two numbers', () => {
    for (const bad of ['', '51.5007', 'London', '91, 0', '0, 181', '51.5, -0.12, 7', 'https://maps.example/?q=51.5,-0.12', '51.5007,-0.1246,']) expect(parseCoordinates(bad), bad).toBeNull();
  });
  it('refuses a line longer than two numbers need, at once (OWASP ASVS 1.3.12: no runaway pattern)', () => {
    const started = performance.now();
    expect(parseCoordinates(`51.5007${' '.repeat(50_000)}x`)).toBeNull();
    expect(performance.now() - started).toBeLessThan(50);
    expect(parseCoordinates(`51.5007,${' '.repeat(60)}-0.1246`)).toEqual({ latitude: 51.5007, longitude: -0.1246, accuracy: null });
  });
});

describe('the place in the apps (CHAT-LOC-08)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete (window as { bridgeApp?: unknown }).bridgeApp;
  });
  const inApp = (postMessage: (m: unknown) => Promise<unknown>): void => {
    (window as { bridgeApp?: unknown }).bridgeApp = { platform: 'macos', server: 'https://example.test' };
    vi.stubGlobal('webkit', { messageHandlers: { bridgeLocation: { postMessage } } });
  };
  it('asks the shell, not the page geolocation, and reads its answer', async () => {
    const geolocation = vi.fn();
    vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition: geolocation } });
    const post = vi.fn().mockResolvedValue({ latitude: 55.75, longitude: 37.62, accuracy: 30 });
    inApp(post);
    const { currentPlace } = await import('@/lib/location');
    expect(await currentPlace()).toEqual({ latitude: 55.75, longitude: 37.62, accuracy: 30 });
    expect(post).toHaveBeenCalledTimes(1);
    expect(geolocation).not.toHaveBeenCalled();
  });
  it('turns the shell\'s refusal into denied, and anything odd into unavailable', async () => {
    const { currentPlace } = await import('@/lib/location');
    inApp(() => Promise.reject(new Error('denied')));
    await expect(currentPlace()).rejects.toThrow('denied');
    inApp(() => Promise.reject(new Error('unavailable')));
    await expect(currentPlace()).rejects.toThrow('unavailable');
    inApp(() => Promise.resolve({ latitude: 200, longitude: 0 }));
    await expect(currentPlace()).rejects.toThrow('unavailable');
  });
});

describe('the Yandex build', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });
  it('picks Yandex Maps from VITE_MAP_PROVIDER and keeps Google for anything else', async () => {
    const { mapProvider } = await import('@/lib/location');
    expect(mapProvider()).toBe('google');
    vi.stubEnv('VITE_MAP_PROVIDER', 'yandex');
    expect(mapProvider()).toBe('yandex');
    vi.stubEnv('VITE_MAP_PROVIDER', 'other');
    expect(mapProvider()).toBe('google');
  });
});

describe('location in the chat (CHAT-LOC)', () => {
  beforeEach(async () => {
    ({ key } = await generateBridgeKey());
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  async function view(body: string): Promise<BridgeView> {
    const m: Message = { id: id('m1'), createdAt: '2026-10-20T10:00:00.000Z', from: 'guest', kind: 'text', body: await encryptText(key, body, bind('guest', id('m1'), 'b1')) };
    return { id: 'b1', createdAt: '2026-10-20T10:00:00.000Z', expiresAt: '2099-01-01T00:00:00.000Z', maxViews: 1, mode: 'chat', views: 1, role: 'owner', messages: [m] };
  }
  function mount(v: BridgeView) {
    const actions = { send: vi.fn().mockResolvedValue(undefined), sendFile: vi.fn(), fetchChunk: vi.fn(), queueText: vi.fn() };
    render(
      <MemoryRouter>
        <ToastProvider>
          <ChatView view={v} bridgeKey={key} purpose="chat" online actions={actions} share={() => <span />} onDelete={vi.fn()} onRemoveMessage={vi.fn()} />
        </ToastProvider>
      </MemoryRouter>,
    );
    return actions;
  }

  it('shows a received place as a card whose only link is the map button, opened without referrer', async () => {
    mount(await view('geo:51.500729,-0.124625;u=25'));
    const card = await screen.findByTestId('location-card');
    expect(card.textContent).toContain('51.50073, -0.12462');
    const link = screen.getByTestId('location-open');
    expect(link.getAttribute('href')).toBe('https://www.google.com/maps/search/?api=1&query=51.500729,-0.124625');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(card.querySelectorAll('img, iframe')).toHaveLength(0);
  });

  it('opens the map over the whole window with one press on the tile, loading nothing before it', async () => {
    mount(await view('geo:51.500729,-0.124625;u=25'));
    await screen.findByTestId('location-card');
    expect(document.querySelector('iframe')).toBeNull();
    await userEvent.click(screen.getByTestId('location-tile'));
    expect(screen.getByTestId('location-full')).toBeTruthy();
    expect(screen.getByTestId('location-full-map').getAttribute('src')).toContain('z=16');
    await userEvent.click(screen.getByTestId('location-full-close'));
    expect(screen.queryByTestId('location-full')).toBeNull();
  });

  it('loads the map inside the card only after Show map, sandboxed and without referrer, and hides it again', async () => {
    mount(await view('geo:51.500729,-0.124625'));
    await screen.findByTestId('location-card');
    expect(screen.queryByTestId('location-map')).toBeNull();
    await userEvent.click(screen.getByTestId('location-toggle'));
    const frame = screen.getByTestId('location-map');
    expect(frame.getAttribute('src')).toBe('https://www.google.com/maps?q=51.500729,-0.124625&z=16&output=embed');
    expect(frame.getAttribute('sandbox')).toBe('allow-scripts allow-same-origin');
    expect(frame.getAttribute('referrerpolicy')).toBe('no-referrer');
    expect(screen.getByTestId('location-toggle').getAttribute('aria-expanded')).toBe('true');
    await userEvent.click(screen.getByTestId('location-toggle'));
    expect(screen.queryByTestId('location-map')).toBeNull();
  });

  it('expands the map to the whole window, zooms with + and −, and closes with Escape', async () => {
    mount(await view('geo:51.500729,-0.124625'));
    await screen.findByTestId('location-card');
    await userEvent.click(screen.getByTestId('location-toggle'));
    await userEvent.click(screen.getByTestId('location-expand'));
    const dialog = screen.getByTestId('location-full');
    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    // one map at a time: the card's own frame is gone while the large one is open
    expect(screen.queryByTestId('location-map')).toBeNull();
    expect(screen.getByTestId('location-full-map').getAttribute('src')).toContain('z=16');
    await userEvent.click(screen.getByTestId('location-zoom-in'));
    expect(screen.getByTestId('location-full-map').getAttribute('src')).toContain('z=17');
    await userEvent.click(screen.getByTestId('location-zoom-out'));
    await userEvent.click(screen.getByTestId('location-zoom-out'));
    expect(screen.getByTestId('location-full-map').getAttribute('src')).toContain('z=15');
    expect(screen.getByTestId('location-full-map').getAttribute('sandbox')).toBe('allow-scripts allow-same-origin');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByTestId('location-full')).toBeNull();
    expect(screen.getByTestId('location-map')).toBeTruthy();
  });

  it('closes the large map with its button and stops zooming at the ends', async () => {
    mount(await view('geo:1,2'));
    await screen.findByTestId('location-card');
    await userEvent.click(screen.getByTestId('location-toggle'));
    await userEvent.click(screen.getByTestId('location-expand'));
    for (let i = 0; i < 20; i += 1) await userEvent.click(screen.getByTestId('location-zoom-out'));
    expect(screen.getByTestId('location-full-map').getAttribute('src')).toContain('z=3');
    expect((screen.getByTestId('location-zoom-out') as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(screen.getByTestId('location-full-close'));
    expect(screen.queryByTestId('location-full')).toBeNull();
  });

  it('a plain text that is not a place stays a text', async () => {
    mount(await view('meet at the station'));
    await waitFor(() => { expect(screen.getByTestId('message-text').textContent).toBe('meet at the station'); }, { timeout: 5000 });
    expect(screen.queryByTestId('location-card')).toBeNull();
  });

  it('asks the device only when the pin is pressed, shows a chip, and sends the place sealed as a text', async () => {
    const getCurrentPosition = vi.fn((ok: PositionCallback) => {
      ok({ coords: { latitude: 51.500729, longitude: -0.124625, accuracy: 25 } } as GeolocationPosition);
    });
    vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition } });
    const actions = mount(await view('hi'));
    expect(getCurrentPosition).not.toHaveBeenCalled();
    await userEvent.click(screen.getByTestId('share-location'));
    expect(getCurrentPosition).not.toHaveBeenCalled();
    await userEvent.click(screen.getByTestId('place-here'));
    await screen.findByTestId('place-chip');
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByTestId('send'));
    await waitFor(() => { expect(actions.send).toHaveBeenCalledTimes(1); });
    const sent = actions.send.mock.calls[0]?.[0] as { id: string; body: string };
    expect(await decryptText(key, sent.body, bind('owner', sent.id, 'b1'))).toBe('geo:51.500729,-0.124625;u=25');
    expect(sent.body).not.toContain('51.5');
  });

  it('sends typed coordinates without asking the device, and says what is wrong with a bad line', async () => {
    const getCurrentPosition = vi.fn();
    vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition } });
    const actions = mount(await view('hi'));
    await userEvent.click(screen.getByTestId('share-location'));
    await userEvent.click(screen.getByRole('radio', { name: 'Coordinates' }));
    await userEvent.type(screen.getByTestId('place-input'), 'London');
    await userEvent.click(screen.getByTestId('place-add'));
    expect((await screen.findByRole('alert')).textContent).toContain('51.5007, -0.1246');
    await userEvent.clear(screen.getByTestId('place-input'));
    await userEvent.type(screen.getByTestId('place-input'), '51.500729, -0.124625{Enter}');
    await screen.findByTestId('place-chip');
    expect(screen.queryByTestId('place-picker')).toBeNull();
    await userEvent.click(screen.getByTestId('send'));
    await waitFor(() => { expect(actions.send).toHaveBeenCalledTimes(1); });
    const sent = actions.send.mock.calls[0]?.[0] as { id: string; body: string };
    expect(await decryptText(key, sent.body, bind('owner', sent.id, 'b1'))).toBe('geo:51.500729,-0.124625');
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });

  it('says so when the device refuses, and sends nothing', async () => {
    const denied = { PERMISSION_DENIED: 1, code: 1 };
    vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition: (_ok: PositionCallback, fail: PositionErrorCallback) => { fail(denied as unknown as GeolocationPositionError); } } });
    const actions = mount(await view('hi'));
    await userEvent.click(screen.getByTestId('share-location'));
    await userEvent.click(screen.getByTestId('place-here'));
    expect(await screen.findByText(/Location is off for Bridge/)).toBeTruthy();
    expect(screen.queryByTestId('place-chip')).toBeNull();
    expect(actions.send).not.toHaveBeenCalled();
  });
});
