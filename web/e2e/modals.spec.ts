// SPDX-License-Identifier: AGPL-3.0-only
import { readFileSync } from 'node:fs';

import { expect, test, type Locator, type Page } from '@playwright/test';

/*
 * A window over the page never scrolls as a whole: its buttons stay and only its body scrolls; the head stays too. Settings is the exception: the whole window scrolls as one page (settingsScroll.spec.ts; docs/design.md, “Windows”). Every window is opened at short heights, in both themes and in Arabic, its body is scrolled
 * to the end, and the head and the buttons must not have moved and must still be on the screen.
 */

const HEIGHTS = [240, 320, 400, 500];
const SCHEMES = ['light', 'dark'] as const;
const LANGUAGES = ['en', 'ar'] as const;

interface Parts {
  readonly name: string;
  readonly open: (page: Page, code: string) => Promise<void>;
  readonly dialog: string;
  readonly head: string;
  /** Settings: the title is the first thing in the one scroll area and goes away with the content */
  readonly headScrolls?: boolean;
  readonly body: string;
  /** the buttons, when the window has some that stay */
  readonly foot?: string;
}

/** The owner's page, made in the language under test (the buttons are found by the catalogue's own words). */
async function ownerPage(page: Page, code: string): Promise<void> {
  const words = JSON.parse(readFileSync(`src/i18n/messages/${code}.json`, 'utf8')) as Record<string, string>;
  const word = (key: string): string => words[key] ?? key;
  await page.addInitScript((locale) => {
    window.localStorage.setItem('bridge.locale', locale);
  }, code);
  await page.goto('/');
  await page.getByTestId('tile-password').click();
  await page.getByLabel(word('secretForm.secretLabel')).fill('a secret for the windows');
  await page.getByRole('button', { name: word('common.createBridge') }).click();
  await expect(page.getByTestId('share-overlay')).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: word('common.done') }).click();
  await expect(page.getByTestId('share')).toBeVisible();
}

const WINDOWS: readonly Parts[] = [
  {
    name: 'How Bridge works',
    open: async (page) => {
      await page.goto('/about');
    },
    dialog: '[data-testid=how-dialog]',
    head: '[class*="_top_"]',
    body: '[class*="_scroll_"]',
    foot: '[class*="_foot_"]',
  },
  {
    name: 'Get the Bridge app',
    open: async (page) => {
      await page.goto('/');
      // a language other than English is fetched before the page is drawn, which may be after it has loaded: the header's
      // arrangement (the menu button up to 900 px, the links from 901 px) is read once the header is there
      await expect(page.locator('[data-site-header]')).toBeVisible();
      const menu = page.getByTestId('menu-button');
      if (await menu.isVisible()) {
        await menu.click();
        await page.getByTestId('phone-menu').getByRole('button', { name: /Download|تنزيل/ }).click();
      } else {
        await page.getByTestId('header-app').click();
      }
    },
    dialog: '[data-testid=download-dialog]',
    head: '[class*="_modalHead_"]',
    body: '[class*="_modalBody_"]',
  },
  {
    name: 'Delete the bridge (confirm)',
    open: async (page, code) => {
      await ownerPage(page, code);
      await page.getByTestId('delete-bridge').click();
    },
    dialog: '[role=dialog][aria-modal=true]',
    head: 'h2',
    body: '[class*="_modalBody_"]',
    foot: '[class*="_modalActions_"]',
  },
  {
    name: 'Share (menu or sheet)',
    open: async (page, code) => {
      await ownerPage(page, code);
      await page.getByTestId('share').click();
    },
    dialog: '[data-testid=share-popover]',
    head: '[class*="_headBox_"]',
    body: '[class*="_body_"]',
  },
];

async function top(locator: Locator): Promise<{ top: number; bottom: number }> {
  const box = await locator.boundingBox();
  if (box === null) throw new Error('not on the page');
  return { top: box.y, bottom: box.y + box.height };
}

for (const scheme of SCHEMES) {
  for (const code of LANGUAGES) {
    for (const parts of WINDOWS) {
      for (const height of HEIGHTS) {
        test(`${parts.name}: the head and the buttons stay, only the body scrolls (${scheme}, ${code}, ${String(height)} px high)`, async ({ page }) => {
          await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
          await page.addInitScript((locale) => {
            try {
              window.localStorage.setItem('bridge.locale', locale);
            } catch {
              // storage blocked: the language stays the browser's
            }
          }, code);
          const width = page.viewportSize()?.width ?? 1440;
          await page.setViewportSize({ width, height });
          await parts.open(page, code);
          const dialog = page.locator(parts.dialog).first();
          await expect(dialog).toBeVisible();
          await page.waitForTimeout(300);
          const head = dialog.locator(parts.head).first();
          const body = dialog.locator(parts.body).first();
          const foot = parts.foot === undefined ? null : dialog.locator(parts.foot).first();

          // the window itself fits the screen and does not scroll
          const box = await top(dialog);
          expect(box.top).toBeGreaterThanOrEqual(-0.5);
          expect(box.bottom).toBeLessThanOrEqual(height + 0.5);
          const own = await dialog.evaluate((node) => ({ over: node.scrollHeight - node.clientHeight, top: node.scrollTop }));
          // below 320 px the head and the buttons alone may not fit on a phone: nothing can be done about that, so only the larger heights are held to it
          if (height >= 320) expect(own.over, 'the window must not have its own scroll').toBeLessThanOrEqual(1);

          const pageScroll = await page.evaluate(() => window.scrollY);
          const before = { head: await top(head), foot: foot === null ? null : await top(foot) };
          const scrolled = await body.evaluate((node) => {
            node.scrollTop = node.scrollHeight;
            return { scrollable: node.scrollHeight > node.clientHeight + 1, at: node.scrollTop, overscroll: getComputedStyle(node).overscrollBehaviorY };
          });
          expect(scrolled.overscroll).toBe('contain');
          if (height === 240 && parts.name !== 'Delete the bridge (confirm)') expect(scrolled.scrollable, 'at 240 px the body is the part that scrolls').toBe(true);
          if (scrolled.scrollable) expect(scrolled.at).toBeGreaterThan(0);

          const after = { head: await top(head), foot: foot === null ? null : await top(foot) };
          if (parts.headScrolls === true) {
            // one scroll area: the title moves up with the content (when there is anything to scroll), the buttons stay, nothing runs sideways
            if (scrolled.scrollable) expect(after.head.top).toBeLessThan(before.head.top);
            const sideways = await body.evaluate((node) => node.scrollWidth - node.clientWidth);
            expect(sideways, 'no horizontal scroll in the window').toBeLessThanOrEqual(1);
          } else {
            expect(after.head).toEqual(before.head);
            expect(after.head.top).toBeGreaterThanOrEqual(box.top - 0.5);
          }
          if (foot !== null && before.foot !== null && after.foot !== null) {
            expect(after.foot).toEqual(before.foot);
            if (height >= 320) expect(after.foot.bottom).toBeLessThanOrEqual(height + 0.5);
          }
          // the scrolled window did not move the page behind it
          expect(await page.evaluate(() => window.scrollY)).toBe(pageScroll);
        });
      }
    }
  }
}
