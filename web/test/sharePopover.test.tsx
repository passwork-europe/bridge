// SPDX-License-Identifier: AGPL-3.0-only
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { NO_VIEWS_LEFT, SharePopover } from '@/components/SharePopover';

/** The window's media queries: `narrow` makes it a phone's, where Share is a sheet. */
function setWindow(narrow: boolean): void {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({ matches: narrow && query.includes('max-width: 599px'), media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }),
  });
}

function renderShare(blocked: typeof NO_VIEWS_LEFT | null = null): void {
  render(
    <SharePopover title="Share this bridge" buttonClassName="button" blocked={blocked}>
      {(close) => (
        <button type="button" onClick={close}>
          Copy link
        </button>
      )}
    </SharePopover>,
  );
}

afterEach(() => {
  document.documentElement.removeAttribute('data-frame');
  vi.restoreAllMocks();
});

describe('SharePopover', () => {
  it('as a dropdown under its button the panel is not a window of its own', async () => {
    setWindow(false);
    const user = userEvent.setup();
    renderShare();
    await user.click(screen.getByTestId('share'));
    const panel = screen.getByRole('dialog', { name: 'Share this bridge' });
    expect(panel).not.toHaveAttribute('aria-modal');
  });

  it('as a sheet over a dimmed screen it is modal: in the framed app at every size (FRAME-SHEET-03)', async () => {
    setWindow(false);
    document.documentElement.setAttribute('data-frame', '');
    const user = userEvent.setup();
    renderShare();
    await user.click(screen.getByTestId('share'));
    expect(screen.getByRole('dialog', { name: 'Share this bridge' })).toHaveAttribute('aria-modal', 'true');
  });

  it('is modal as a sheet on a phone too', async () => {
    setWindow(true);
    const user = userEvent.setup();
    renderShare();
    await user.click(screen.getByTestId('share'));
    expect(screen.getByRole('dialog', { name: 'Share this bridge' })).toHaveAttribute('aria-modal', 'true');
  });

  it('the greyed Share places its card as every hint is placed: inside what clips it', async () => {
    setWindow(false);
    const user = userEvent.setup();
    renderShare(NO_VIEWS_LEFT);
    const card = screen.getByTestId('share-blocked-tip');
    // the engine says the card would run 100 pt past the window's right edge and above its top
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function boxOf(this: Element): DOMRect {
      const at = this === card ? { left: 844, top: -30, right: 1124, bottom: 30 } : { left: 0, top: 0, right: 0, bottom: 0 };
      return { ...at, x: at.left, y: at.top, width: at.right - at.left, height: at.bottom - at.top, toJSON: () => at };
    });
    vi.spyOn(window, 'getComputedStyle').mockImplementation(() => ({ overflowX: 'visible', scrollMarginTop: '0px' }) as CSSStyleDeclaration);
    await user.click(screen.getByTestId('share'));
    expect(card).toBeVisible();
    expect(card.style.getPropertyValue('--tip-shift')).toBe('-108px');
    expect('below' in card.dataset).toBe(true);
  });
});
