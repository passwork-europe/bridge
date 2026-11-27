// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, describe, expect, it, vi } from 'vitest';

import { HEIGHT_MESSAGE, installEmbed, isEmbedded, isFilled } from '@/lib/embed';
import { embedSnippet } from '@/pages/DevelopersPage';

describe('the embed', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    delete document.documentElement.dataset.embed;
    window.history.replaceState(null, '', '/');
  });

  it('gives sites two lines: the frame with the chosen colours and the helper that sizes it', () => {
    expect(embedSnippet('https://bridge.example', 'auto')).toBe(
      '<iframe src="https://bridge.example/embed" title="Passwork Bridge" allow="clipboard-write" style="width:100%;max-width:1064px;height:640px;border:0"></iframe>\n<script src="https://bridge.example/embed.js" async></script>',
    );
    expect(embedSnippet('https://bridge.example', 'light')).toContain('src="https://bridge.example/embed?theme=light"');
  });

  it('does nothing on its own page', () => {
    expect(isEmbedded()).toBe(false);
    installEmbed()();
    expect(document.documentElement.dataset.embed).toBeUndefined();
  });

  it('in a frame: marks the page, takes the colours from the address and reports its height to the parent', () => {
    vi.spyOn(window, 'top', 'get').mockReturnValue({} as Window);
    const post = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => undefined);
    window.history.replaceState(null, '', '/embed?theme=dark');
    expect(isEmbedded()).toBe(true);
    const stop = installEmbed();
    expect(document.documentElement.dataset.embed).toBe('');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(post).toHaveBeenCalledWith({ type: HEIGHT_MESSAGE, height: expect.any(Number) as number }, '*');
    // the choice lasts through the frame's visit
    window.history.replaceState(null, '', '/b/abc');
    stop();
    installEmbed()();
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('?embed=1 in a frame fills the frame and stays on through the visit; on its own page it does nothing', () => {
    expect(isFilled('?embed=1')).toBe(false);
    vi.spyOn(window, 'top', 'get').mockReturnValue({} as Window);
    vi.spyOn(window.parent, 'postMessage').mockImplementation(() => undefined);
    expect(isFilled('')).toBe(false);
    window.history.replaceState(null, '', '/?embed=1');
    installEmbed()();
    expect(isFilled('?embed=1')).toBe(true);
    // a later page of the visit has no query, the frame is still filled
    window.history.replaceState(null, '', '/b/abc');
    expect(isFilled('')).toBe(true);
    const stop = installEmbed();
    expect(document.documentElement.dataset.embed).toBe('fill');
    stop();
    window.sessionStorage.clear();
  });
});
