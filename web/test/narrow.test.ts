// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, describe, expect, it, vi } from 'vitest';

import { fitScale, installNarrowFit } from '@/lib/narrow';

describe('a window narrower than a small iPhone', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('scales the page down to fit instead of scrolling sideways', () => {
    expect(fitScale(300)).toBeCloseTo(0.8);
    expect(fitScale(375)).toBeNull();
    expect(fitScale(1280)).toBeNull();
    const style = document.documentElement.style;
    const set = vi.spyOn(style, 'setProperty');
    const remove = vi.spyOn(style, 'removeProperty');
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 300 });
    installNarrowFit();
    expect(set).toHaveBeenLastCalledWith('zoom', '0.8000');
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 });
    window.dispatchEvent(new Event('resize'));
    expect(remove).toHaveBeenLastCalledWith('zoom');
  });
});
