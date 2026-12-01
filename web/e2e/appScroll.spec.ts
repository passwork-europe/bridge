// SPDX-License-Identifier: AGPL-3.0-only
import { expect, test } from '@playwright/test';

/**
 * The iPhone and iPad apps are never scrolled as a page (docs/checklists.md). The document is fixed, `#root` is as tall as
 * the visible screen and is the only scroller; a shorter screen (what the keyboard does) shortens it, and the field being
 * typed in stays inside. The shell's own part (the web view's scrolling off, on both) is in
 * apps/apple/Bridge/WebController.swift. The iPad app is run in a window as narrow as a phone (Slide Over, a narrow Split
 * View: the phone's layout) and, on the tablet, in its frame (docs/specs/app-frame.md, FRAME-KBD-02).
 */
const SHELLS = [
  { platform: 'ios', name: 'the iPhone app', narrow: true },
  { platform: 'ipados', name: 'the iPad app in a window as narrow as a phone', narrow: true },
  { platform: 'ipados', name: 'the iPad app in its frame', narrow: false },
] as const;

for (const { platform, name, narrow } of SHELLS) {
  test.describe(name, () => {
    test.beforeEach(async ({ page }) => {
      const width = page.viewportSize()?.width ?? 0;
      test.skip(narrow ? width > 600 : test.info().project.name !== 'tablet', narrow ? 'a window of a phone\'s width only' : 'the tablet only');
      await page.addInitScript((shell) => {
        window.bridgeApp = { platform: shell, server: location.origin };
      }, platform);
      await page.goto('/');
      await expect(page.locator('html')).toHaveAttribute('data-app', platform);
      if (narrow) await expect(page.locator('html')).not.toHaveAttribute('data-frame');
      else await expect(page.locator('html')).toHaveAttribute('data-frame');
    });

    test('the page cannot be scrolled: the document is fixed and only #root scrolls', async ({ page }) => {
      const state = await page.evaluate(() => {
        window.scrollTo(0, 400);
        const root = document.getElementById('root');
        const html = getComputedStyle(document.documentElement);
        return {
          htmlPosition: html.position,
          htmlOverflow: html.overflow,
          bodyOverflow: getComputedStyle(document.body).overflow,
          overscroll: html.overscrollBehaviorY,
          pageScrollY: window.scrollY,
          docScrolls: document.documentElement.scrollHeight > document.documentElement.clientHeight + 1 && html.overflow !== 'hidden',
          rootOverflowY: root ? getComputedStyle(root).overflowY : '',
          rootHeight: root ? root.getBoundingClientRect().height : 0,
          viewport: window.innerHeight,
        };
      });
      expect(state.htmlPosition).toBe('fixed');
      expect(state.htmlOverflow).toBe('hidden');
      expect(state.bodyOverflow).toBe('hidden');
      expect(state.overscroll).toBe('none');
      expect(state.pageScrollY).toBe(0);
      expect(state.docScrolls).toBe(false);
      expect(state.rootOverflowY).toBe('auto');
      expect(Math.abs(state.rootHeight - state.viewport)).toBeLessThanOrEqual(1);
    });

    test('a shorter visible screen (the keyboard) shortens #root and the message field stays on it, the page does not move', async ({ page }) => {
      // the tile on the first screen (the framed app has a rail button of the same name beside it)
      await page.getByTestId('tile-password').click();
      const field = page.getByRole('textbox').first();
      await field.focus();
      const full = page.viewportSize();
      if (full === null) throw new Error('no viewport');
      await page.setViewportSize({ width: full.width, height: Math.round(full.height * 0.55) });
      await page.evaluate(() => {
        window.visualViewport?.dispatchEvent(new Event('resize'));
      });
      const state = await page.evaluate(() => {
        const root = document.getElementById('root');
        const box = document.activeElement?.getBoundingClientRect();
        return {
          scrollY: window.scrollY,
          rootHeight: root ? root.getBoundingClientRect().height : 0,
          viewport: window.innerHeight,
          fieldTop: box?.top ?? -1,
          fieldBottom: box?.bottom ?? -1,
        };
      });
      expect(state.scrollY).toBe(0);
      expect(Math.abs(state.rootHeight - state.viewport)).toBeLessThanOrEqual(1);
      expect(state.fieldTop).toBeGreaterThanOrEqual(0);
      expect(state.fieldBottom).toBeLessThanOrEqual(state.viewport + 1);
    });
  });
}
