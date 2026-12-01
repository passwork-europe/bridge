// SPDX-License-Identifier: AGPL-3.0-only
import { render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DownloadDialog } from '@/components/DownloadDialog';
import { forgetMacRelease, parseAppcast, parseBuildNote } from '@/hooks/useMacRelease';

const appcast = (item: string): string =>
  `<?xml version="1.0" encoding="utf-8"?><rss version="2.0" xmlns:sparkle="http://www.andymatuschak.org/xml-namespaces/sparkle"><channel><title>Bridge</title>${item}</channel></rss>`;
const item = (version: string, os: string): string =>
  `<item><title>Bridge ${version}</title><sparkle:version>3119</sparkle:version><sparkle:shortVersionString>${version}</sparkle:shortVersionString><sparkle:minimumSystemVersion>${os}</sparkle:minimumSystemVersion></item>`;

describe('the appcast, read for the download window', () => {
  it('takes the first item: its version, and the oldest macOS as a release name', () => {
    expect(parseAppcast(appcast(item('0.31.19', '13.0')))).toEqual({ version: '0.31.19', os: '13' });
    expect(parseAppcast(appcast(item('1.2', '14.2')))).toEqual({ version: '1.2', os: '14.2' });
    // the newest item comes first
    expect(parseAppcast(appcast(item('0.32.0', '13.0') + item('0.31.19', '12.0')))?.version).toBe('0.32.0');
    // no word on the system: the version still shows, the system part falls back to what the page says
    expect(parseAppcast(appcast(item('0.31.19', 'soon')))).toEqual({ version: '0.31.19', os: null });
  });

  it('gives nothing for no item, a version that is not a plain number, or text that is not XML', () => {
    expect(parseAppcast(appcast(''))).toBeNull();
    expect(parseAppcast(appcast(item('latest', '13.0')))).toBeNull();
    expect(parseAppcast(appcast(item('0.31.19-beta', '13.0')))).toBeNull();
    expect(parseAppcast('not xml at all <<<')).toBeNull();
    expect(parseAppcast('')).toBeNull();
  });
});

describe('the note beside the dmg', () => {
  it('reads the version and the oldest macOS, and nothing else', () => {
    expect(parseBuildNote('{ "version": "0.32.24", "os": "13.0" }')).toEqual({ version: '0.32.24', os: '13' });
    expect(parseBuildNote('{ "version": "0.32.24" }')).toEqual({ version: '0.32.24', os: null });
    for (const bad of ['', 'nope', '[]', 'null', '{ "version": 3 }', '{ "version": "latest" }']) expect(parseBuildNote(bad)).toBeNull();
  });
});

describe('the line under the download button', () => {
  beforeEach(() => {
    forgetMacRelease();
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 Safari/605.1.15');
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const open = (): ReturnType<typeof within> => {
    render(<DownloadDialog onClose={() => undefined} />);
    return within(screen.getByTestId('download-dialog'));
  };

  it('shows the version once the appcast has answered, and the download button was there all along', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(appcast(item('0.31.19', '13.0')), { status: 200 }))));
    const dialog = open();
    expect(dialog.getByTestId('download-main')).toBeInTheDocument();
    await waitFor(() => {
      expect(dialog.getByTestId('download-caption')).toHaveTextContent('Bridge.dmg · 0.31.19 · macOS 13 or later · notarized by Apple');
    });
  });

  it('shows the version of the file on offer (the note beside the dmg), not the appcast, which can be older', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        Promise.resolve(new Response(url.endsWith('Bridge.json') ? '{ "version": "0.32.24", "os": "13.0" }' : appcast(item('0.32.10', '13.0')), { status: 200 })),
      ),
    );
    const dialog = open();
    await waitFor(() => {
      expect(dialog.getByTestId('download-caption')).toHaveTextContent('Bridge.dmg · 0.32.24 · macOS 13 or later · notarized by Apple');
    });
  });

  it('falls back to the appcast when there is no note', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => Promise.resolve(url.endsWith('Bridge.json') ? new Response('', { status: 404 }) : new Response(appcast(item('0.31.19', '13.0')), { status: 200 }))),
    );
    const dialog = open();
    await waitFor(() => {
      expect(dialog.getByTestId('download-caption')).toHaveTextContent('Bridge.dmg · 0.31.19 · macOS 13 or later · notarized by Apple');
    });
  });

  it('keeps the line as it was when the appcast is missing, broken or the network is down', async () => {
    for (const answer of [() => Promise.resolve(new Response('', { status: 404 })), () => Promise.resolve(new Response(appcast(item('latest', '13.0')), { status: 200 })), () => Promise.reject(new TypeError('Load failed'))]) {
      forgetMacRelease();
      const fetchMock = vi.fn(answer);
      vi.stubGlobal('fetch', fetchMock);
      const { unmount } = render(<DownloadDialog onClose={() => undefined} />);
      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalled();
      });
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(screen.getByTestId('download-caption')).toHaveTextContent('Bridge.dmg · macOS 13 or later · notarized by Apple');
      expect(screen.getByTestId('download-main')).toBeInTheDocument();
      unmount();
    }
  });
});
