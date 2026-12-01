// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, describe, expect, it, vi } from 'vitest';

import { installResizeCalm, isResizing } from '@/lib/resizing';

describe('resize calm', () => {
  afterEach(() => {
    vi.useRealTimers();
    delete document.documentElement.dataset.resizing;
  });

  it('marks the page while the window is resized and clears the mark once it has been still', () => {
    vi.useFakeTimers();
    installResizeCalm();
    expect(isResizing()).toBe(false);
    window.dispatchEvent(new Event('resize'));
    expect(isResizing()).toBe(true);
    vi.advanceTimersByTime(100);
    window.dispatchEvent(new Event('resize'));
    vi.advanceTimersByTime(100);
    expect(isResizing()).toBe(true);
    vi.advanceTimersByTime(200);
    expect(isResizing()).toBe(false);
  });
});
