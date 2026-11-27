// SPDX-License-Identifier: AGPL-3.0-only
import { cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { takeAppShare } from '@/lib/appShare';

const ID = '3f2b8c1e-5a47-4d0e-9c6a-1b2d3e4f5a6b';

function enterApp(quickSend?: unknown): void {
  window.bridgeApp = { platform: 'macos', server: 'https://bridge.example.com', quickSend };
}

function serveFile(body: string, ok = true): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(() => Promise.resolve(new Response(body, { status: ok ? 200 : 404 })));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('what the Mac shell hands the page to send', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    delete window.bridgeApp;
  });

  it('is nothing in a browser or when nothing was shared', async () => {
    expect(await takeAppShare()).toBeNull();
    enterApp();
    expect(await takeAppShare()).toBeNull();
    enterApp({ text: '   ' });
    expect(await takeAppShare()).toBeNull();
  });

  it('takes a shared text or link once', async () => {
    enterApp({ text: 'https://example.com/page' });
    expect(await takeAppShare()).toEqual({ text: 'https://example.com/page', file: null });
    expect(await takeAppShare()).toBeNull();
  });

  it('reads the staged file from the app origin and names it as shared', async () => {
    const fetchMock = serveFile('hello');
    enterApp({ id: ID, name: 'notes.txt', type: 'text/plain' });
    const content = await takeAppShare();
    expect(fetchMock).toHaveBeenCalledWith(`/_share/${ID}/file`);
    expect(content?.text).toBeNull();
    expect(content?.file?.name).toBe('notes.txt');
    expect(content?.file?.type).toBe('text/plain');
    expect(await content?.file?.text()).toBe('hello');
  });

  it('never fetches a path that is not a staged id', async () => {
    const fetchMock = serveFile('x');
    enterApp({ id: '../../index.html', name: 'a', type: '' });
    expect(await takeAppShare()).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('keeps the text when the file cannot be read', async () => {
    serveFile('', false);
    enterApp({ id: ID, name: 'gone.bin', type: '', text: 'note' });
    expect(await takeAppShare()).toEqual({ text: 'note', file: null });
  });
});
