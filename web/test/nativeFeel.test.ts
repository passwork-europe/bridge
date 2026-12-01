// SPDX-License-Identifier: AGPL-3.0-only
import postcss from 'postcss';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { installApp } from '@/lib/app';
import { copyText } from '@/lib/clipboard';
import { haptic, hapticFor } from '@/lib/haptics';
import { tellShellTheme } from '@/lib/shellTheme';

import config from '../postcss.config.mjs';

type Posted = ReturnType<typeof vi.fn>;

function shell(platform: string, handlers: Record<string, Posted>): void {
  window.bridgeApp = { platform, server: 'https://bridge.example.com' };
  const messageHandlers: Record<string, { postMessage: Posted }> = {};
  for (const [name, postMessage] of Object.entries(handlers)) messageHandlers[name] = { postMessage };
  (window as unknown as { webkit: unknown }).webkit = { messageHandlers };
}

afterEach(() => {
  delete window.bridgeApp;
  delete (window as unknown as { webkit?: unknown }).webkit;
  document.documentElement.removeAttribute('data-app');
  document.head.querySelector('meta[name="viewport"]')?.remove();
  document.body.replaceChildren();
});

describe('haptics', () => {
  it('reach the iPhone shell as one word, and only there', () => {
    const post = vi.fn();
    shell('ios', { bridgeHaptic: post });
    haptic('success');
    expect(post).toHaveBeenCalledWith('success');
    shell('macos', { bridgeHaptic: post });
    post.mockClear();
    haptic('success');
    expect(post).not.toHaveBeenCalled();
  });

  it('are silent in a browser', () => {
    expect(() => {
      haptic('error');
    }).not.toThrow();
  });

  it('are chosen by what is touched: tabs and switches select, data-haptic names the rest, a disabled control is still', () => {
    document.body.innerHTML =
      '<button role="tab" id="tab"></button><button data-haptic="medium" id="go"><span id="inner"></span></button><button data-haptic="bogus" id="bogus"></button><button data-haptic="light" disabled id="off"></button><p id="text"></p>';
    expect(hapticFor(document.getElementById('tab'))).toBe('selection');
    expect(hapticFor(document.getElementById('inner'))).toBe('medium');
    expect(hapticFor(document.getElementById('bogus'))).toBeNull();
    expect(hapticFor(document.getElementById('off'))).toBeNull();
    expect(hapticFor(document.getElementById('text'))).toBeNull();
  });

  it('give success when the shell copied something', async () => {
    const post = vi.fn();
    const copy = vi.fn().mockResolvedValue(true);
    shell('ios', { bridgeHaptic: post, bridgeCopy: copy });
    expect(await copyText('secret')).toBe(true);
    expect(post).toHaveBeenCalledWith('success');
  });
});

describe('the shell is told the colour the person chose', () => {
  it('as light, dark or system, on iPhone and iPad, not on the Mac', () => {
    const post = vi.fn();
    shell('ios', { bridgeTheme: post });
    tellShellTheme('dark');
    tellShellTheme('auto');
    expect(post.mock.calls).toEqual([['dark'], ['system']]);
    shell('macos', { bridgeTheme: post });
    post.mockClear();
    tellShellTheme('light');
    expect(post).not.toHaveBeenCalled();
  });
});

describe('the app is not a page', () => {
  it('cannot be pinched or double-tap zoomed on iPhone and iPad, but a Mac window is left alone', () => {
    const meta = document.createElement('meta');
    meta.name = 'viewport';
    meta.content = 'width=device-width, initial-scale=1.0, viewport-fit=cover';
    document.head.append(meta);
    window.bridgeApp = { platform: 'macos', server: 'https://bridge.example.com' };
    installApp();
    expect(meta.content).not.toContain('user-scalable');
    window.bridgeApp = { platform: 'ipados', server: 'https://bridge.example.com' };
    installApp();
    expect(meta.content).toContain('user-scalable=no');
    expect(meta.content).toContain('maximum-scale=1.0');
    expect(meta.content).toContain('viewport-fit=cover');
  });
});

describe('hover only where a pointer can hover', () => {
  const run = async (css: string): Promise<string> => {
    const result = await postcss(config.plugins).process(css, { from: undefined });
    return result.css;
  };

  it('wraps a hover rule in the media query and keeps the rest of its selectors in place', async () => {
    const out = await run('.a, .a:hover { color: red; } .b:active { color: blue; }');
    expect(out).toMatch(/\.a\s*\{\s*color: red;\s*\}/);
    expect(out).toMatch(/@media \(hover: hover\)\s*\{\s*\.a:hover\s*\{\s*color: red;/);
    expect(out).toMatch(/\.b:active\s*\{\s*color: blue;/);
  });

  it('wraps inside another media query, and keeps the order (a later :active still wins)', async () => {
    const out = await run('@media (max-width: 560px) { .t:hover { background: grey; } .t:active { background: black; } }');
    expect(out.indexOf(':hover')).toBeLessThan(out.indexOf(':active'));
    expect(out).toMatch(/@media \(max-width: 560px\)\s*\{\s*@media \(hover: hover\)/);
  });

  it('does not wrap twice', async () => {
    const out = await run('@media (hover: hover) { .a:hover { color: red; } }');
    expect(out.match(/hover: hover/g)).toHaveLength(1);
  });
});
