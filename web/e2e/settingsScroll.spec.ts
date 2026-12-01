// SPDX-License-Identifier: AGPL-3.0-only
import { expect, test } from '@playwright/test';

/*
 * Settings scrolls as one page: the window itself is the scroll area, with no visible scrollbar and no title or button that
 * stays; Done is the last thing in the column. Its switches are the Mac's own size (38 × 22, knob 18).
 */

const HEIGHTS = [320, 500, 900];
const SCHEMES = ['light', 'dark'] as const;
const LANGUAGES = ['en', 'ar'] as const;

for (const scheme of SCHEMES) {
  for (const code of LANGUAGES) {
    for (const height of HEIGHTS) {
      test(`Settings scrolls as a whole, no bar, no sticky Done (${scheme}, ${code}, ${String(height)} px high)`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
        await page.addInitScript((locale) => {
          window.localStorage.setItem('bridge.locale', locale);
          window.bridgeApp = { platform: 'macos', server: location.origin };
          const state = {
            enabled: true, keyCode: 8, modifiers: 6, label: '⌃⌥C', chat: { enabled: true, keyCode: 11, modifiers: 6, label: '⌃⌥B' },
            accessibility: true, copiesSelection: true, login: 'on', menuBar: true, updates: true, problem: null, problemTarget: 'send',
          };
          (window as unknown as { webkit: unknown }).webkit = { messageHandlers: { bridgeQuickSend: { postMessage: () => Promise.resolve(state) } } };
        }, code);
        const width = page.viewportSize()?.width ?? 1440;
        await page.setViewportSize({ width, height });
        await page.goto('/');
        await expect(page.locator('[data-testid=app-settings-row], [data-testid=rail-settings]').first()).toBeVisible();
        await page.evaluate(() => {
          window.dispatchEvent(new Event('bridge:settings'));
        });
        const dialog = page.getByTestId('settings-dialog');
        await expect(dialog).toBeVisible();
        await expect(page.getByTestId('quick-send-menubar')).toBeVisible();
        await page.waitForTimeout(300);

        const metrics = await dialog.evaluate((element: HTMLElement) => ({
          overflow: getComputedStyle(element).overflowY,
          barWidth: element.offsetWidth - element.clientWidth - 2 * parseFloat(getComputedStyle(element).borderLeftWidth || '0'),
          scrolls: element.scrollHeight > element.clientHeight + 1,
          fits: element.getBoundingClientRect().bottom <= window.innerHeight + 1 && element.getBoundingClientRect().top >= -1,
        }));
        expect(metrics.overflow).toBe('auto');
        expect(metrics.barWidth).toBe(0);
        expect(metrics.fits).toBe(true);
        if (height <= 500) expect(metrics.scrolls).toBe(true);

        const title = dialog.locator('h2');
        const done = dialog.getByRole('button', { name: code === 'en' ? 'Done' : /.+/ }).last();
        await dialog.evaluate((element) => {
          element.scrollTop = element.scrollHeight;
        });
        await page.waitForTimeout(100);
        const box = await dialog.boundingBox();
        const doneBox = await done.boundingBox();
        if (box === null || doneBox === null) throw new Error('not on the page');
        // at the end, Done is the last thing and is on the screen, inside the window
        expect(doneBox.y + doneBox.height).toBeLessThanOrEqual(box.y + box.height + 1);
        expect(doneBox.y).toBeGreaterThanOrEqual(box.y);
        if (height <= 500) {
          // the title went away with the content, and Done was not stuck at the foot while scrolling up
          const titleBox = await title.boundingBox();
          expect(titleBox === null || titleBox.y + titleBox.height <= box.y + 1).toBe(true);
          await dialog.evaluate((element) => {
            element.scrollTop = 0;
          });
          await page.waitForTimeout(100);
          const earlier = await done.boundingBox();
          expect(earlier === null || earlier.y > box.y + box.height - 1 || earlier.y + earlier.height > box.y + box.height).toBe(true);
        }

        // the switches are the Mac's own size
        const track = page.getByTestId('quick-send-menubar').locator('span').first();
        const size = await track.boundingBox();
        expect(Math.round(size?.width ?? 0)).toBe(38);
        expect(Math.round(size?.height ?? 0)).toBe(22);
      });
    }
  }
}
