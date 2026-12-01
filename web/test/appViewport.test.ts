// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';

import { followVisualViewport } from '@/lib/appViewport';

/** A window whose visual viewport can be made shorter, as the keyboard does. */
function fakeWindow(innerHeight: number, vvHeight: number): { win: Window; vv: EventTarget & { height: number; offsetTop: number } } {
  const vv = Object.assign(new EventTarget(), { height: vvHeight, offsetTop: 0 });
  const win = Object.assign(new EventTarget(), { innerHeight, scrollX: 0, scrollY: 0, visualViewport: vv, scrollTo: () => undefined }) as unknown as Window;
  return { win, vv };
}

describe('followVisualViewport', () => {
  it('does nothing in a window with no visual viewport', () => {
    const root = document.documentElement;
    root.style.removeProperty('--app-h');
    for (const visualViewport of [null, undefined]) {
      const win = Object.assign(new EventTarget(), { innerHeight: 800, scrollX: 0, scrollY: 0, visualViewport, scrollTo: () => undefined }) as unknown as Window;
      const stop = followVisualViewport(document, win);
      expect(root.style.getPropertyValue('--app-h')).toBe('');
      expect(root.hasAttribute('data-keyboard')).toBe(false);
      stop();
    }
  });

  it('marks the document while the keyboard is open and follows the visible height', () => {
    const { win, vv } = fakeWindow(800, 800);
    const stop = followVisualViewport(document, win);
    const root = document.documentElement;
    expect(root.hasAttribute('data-keyboard')).toBe(false);
    expect(root.style.getPropertyValue('--app-h')).toBe('800px');
    vv.height = 480;
    vv.dispatchEvent(new Event('resize'));
    expect(root.hasAttribute('data-keyboard')).toBe(true);
    expect(root.style.getPropertyValue('--app-h')).toBe('480px');
    vv.height = 800;
    vv.dispatchEvent(new Event('resize'));
    expect(root.hasAttribute('data-keyboard')).toBe(false);
    // stopped, it follows no more
    stop();
    vv.height = 480;
    vv.dispatchEvent(new Event('resize'));
    vv.dispatchEvent(new Event('scroll'));
    win.dispatchEvent(new Event('scroll'));
    expect(root.hasAttribute('data-keyboard')).toBe(false);
    expect(root.style.getPropertyValue('--app-h')).toBe('800px');
  });
});
