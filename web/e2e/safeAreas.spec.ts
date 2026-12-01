// SPDX-License-Identifier: AGPL-3.0-only
import { expect, test, type Page } from '@playwright/test';

/**
 * A window or a sheet over the iPhone app never reaches the status bar, the Dynamic Island or the home indicator.
 * `env(safe-area-inset-*)` cannot be emulated, so the styles read the `--safe-*` variables (global.css) and the test sets
 * them to a Pro Max-like island (62 px above, 34 px below). Every window is opened on every phone width and must keep its
 * top edge below the island, and a centred one its bottom edge above the indicator.
 */
const WIDTHS = [
  { width: 375, height: 667 },
  { width: 393, height: 852 },
  { width: 430, height: 932 },
  { width: 440, height: 956 },
];
const TOP = 62;
const BOTTOM = 34;

interface Window {
  readonly name: string;
  readonly dialog: string;
  /** a sheet sits on the bottom edge and runs under the home indicator by design (its own padding keeps the buttons clear) */
  readonly sheet: boolean;
  readonly open: (page: Page) => Promise<void>;
}

async function ownerPage(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByTestId('tile-password').click();
  await page.getByLabel('Secret', { exact: false }).first().fill('a secret for the windows');
  await page.getByRole('button', { name: 'Create bridge' }).click();
  await expect(page.getByTestId('share-overlay')).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByTestId('share')).toBeVisible();
}

const WINDOWS: readonly Window[] = [
  {
    name: 'How Bridge works',
    dialog: '[data-testid=how-dialog]',
    sheet: false,
    open: async (page) => {
      await page.goto('/about');
    },
  },
  {
    name: 'Settings',
    dialog: '[data-testid=settings-dialog]',
    sheet: true,
    open: async (page) => {
      await page.goto('/');
      await page.locator('[data-testid=app-settings-row], [data-testid=rail-settings]').first().click();
    },
  },
  {
    name: 'Delete the bridge (confirm)',
    dialog: '[role=dialog][aria-modal=true]',
    sheet: false,
    open: async (page) => {
      await ownerPage(page);
      await page.getByTestId('delete-bridge').click();
    },
  },
  {
    name: 'Share',
    dialog: '[data-testid=share-popover]',
    sheet: true,
    open: async (page) => {
      await ownerPage(page);
      await page.getByTestId('share').click();
    },
  },
];

for (const { width, height } of WIDTHS) {
  for (const win of WINDOWS) {
    test(`${win.name} keeps clear of the island and the indicator (${String(width)} px wide)`, async ({ page }) => {
      test.skip(page.viewportSize() === null || page.viewportSize()!.width > 600, 'the phone project only');
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.setViewportSize({ width, height });
      await page.addInitScript(() => {
        window.bridgeApp = { platform: 'ios', server: location.origin };
        document.addEventListener('DOMContentLoaded', () => {
          document.documentElement.style.setProperty('--safe-top', '62px');
          document.documentElement.style.setProperty('--safe-bottom', '34px');
        });
      });
      await win.open(page);
      const dialog = page.locator(win.dialog).first();
      await expect(dialog).toBeVisible();
      await page.waitForTimeout(300);
      const box = await dialog.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.y).toBeGreaterThanOrEqual(TOP - 0.5);
      if (!win.sheet) expect(box!.y + box!.height).toBeLessThanOrEqual(height - BOTTOM + 0.5);
      const covers = await page.evaluate(({ selector, x }) => {
        const hit = document.elementFromPoint(x, 30);
        return hit !== null && document.querySelector(selector)?.contains(hit) === true;
      }, { selector: win.dialog, x: width / 2 });
      expect(covers).toBe(false);
    });
  }
}
