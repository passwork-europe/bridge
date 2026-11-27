// SPDX-License-Identifier: AGPL-3.0-only
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/*
 * The branded drop-down (components/Select.tsx) in the app's Settings: the list is drawn over the window and never
 * clipped by it, the window's head does not move, the list opens upward when there is no room below, the keys work, the
 * language changes, in both themes and both directions on desktop, tablet and phone.
 */

const SCHEMES = ['light', 'dark'] as const;
const LANGUAGES = ['en', 'ar'] as const;

async function openSettings(page: Page, code: string, scheme: 'light' | 'dark', height?: number): Promise<void> {
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
  if (height !== undefined) await page.setViewportSize({ width: page.viewportSize()?.width ?? 1440, height });
  await page.addInitScript((locale) => {
    window.localStorage.setItem('bridge.locale', locale);
    window.bridgeApp = { platform: 'macos', server: location.origin };
  }, code);
  await page.goto('/');
  // the app is drawn after its language's catalogue has come, which for any language but English is after the page's `load`: the
  // event is sent once the Settings row stands, or nobody is listening for it yet
  await expect(page.getByTestId('app-settings-row')).toBeVisible();
  await page.evaluate(() => {
    window.dispatchEvent(new Event('bridge:settings'));
  });
  await expect(page.getByTestId('settings-dialog')).toBeVisible();
  await page.waitForTimeout(300);
}

for (const scheme of SCHEMES) {
  for (const code of LANGUAGES) {
    test(`the list lies on the screen, as wide as the button, with the head still (${scheme}, ${code})`, async ({ page }) => {
      await openSettings(page, code, scheme);
      const head = page.getByTestId('settings-dialog').locator('h2');
      const headBefore = await head.boundingBox();
      const trigger = page.getByTestId('language-select');
      await trigger.click();
      const list = page.getByRole('listbox');
      await expect(list).toBeVisible();
      await page.waitForTimeout(200);
      const [box, field, size] = await Promise.all([list.boundingBox(), trigger.boundingBox(), page.viewportSize()]);
      if (box === null || field === null || size === null) throw new Error('not on the page');
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(size.width + 0.5);
      expect(box.y + box.height).toBeLessThanOrEqual(size.height + 0.5);
      expect(Math.abs(box.width - field.width)).toBeLessThanOrEqual(1);
      expect(Math.abs(box.x - field.x)).toBeLessThanOrEqual(1);
      // under the button or over it, never across it
      expect(box.y >= field.y + field.height - 1 || box.y + box.height <= field.y + 1).toBe(true);
      expect(await head.boundingBox()).toEqual(headBefore);
      // ten languages, one chosen, each with its own script
      await expect(list.getByRole('option')).toHaveCount(10);
      await expect(list.locator('[aria-selected="true"] svg')).toHaveCount(1);
      await expect(list.locator('[aria-selected="true"]')).toHaveText(code === 'ar' ? 'العربية' : 'English');
      // the check sits at the end of the row and the name at its start, in either direction
      const row = await list.locator('[aria-selected="true"]').boundingBox();
      const mark = await list.locator('[aria-selected="true"] svg').boundingBox();
      const name = await list.locator('[aria-selected="true"] span').boundingBox();
      if (row === null || mark === null || name === null) throw new Error('no row');
      if (code === 'ar') {
        expect(mark.x).toBeLessThan(name.x);
        expect(name.x + name.width).toBeGreaterThan(row.x + row.width - 20);
      } else {
        expect(mark.x).toBeGreaterThan(name.x);
        expect(name.x).toBeLessThan(row.x + 20);
      }
    });

    test(`the list passes axe and a short window opens it upward or inside the screen (${scheme}, ${code})`, async ({ page }) => {
      await openSettings(page, code, scheme, 480);
      await page.getByTestId('language-select').click();
      const list = page.getByRole('listbox');
      await expect(list).toBeVisible();
      await page.waitForTimeout(200);
      const [box, size] = await Promise.all([list.boundingBox(), page.viewportSize()]);
      if (box === null || size === null) throw new Error('not on the page');
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(size.height + 0.5);
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
    });
  }
}

test('the keys: arrows move, Enter chooses and the page changes language, the focus stays on the button', async ({ page }) => {
  await openSettings(page, 'en', 'light');
  const trigger = page.getByTestId('language-select');
  await trigger.focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('listbox')).toBeVisible();
  await page.keyboard.press('End');
  await page.keyboard.press('Home');
  await page.keyboard.type('fr');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(page.getByTestId('settings-dialog').locator('h2')).toHaveText('Réglages');
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveText('Français');
});

test('Escape closes the list and keeps the window; a click outside the list closes it and keeps the window too', async ({ page }) => {
  await openSettings(page, 'en', 'dark');
  const trigger = page.getByTestId('language-select');
  await trigger.click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(page.getByTestId('settings-dialog')).toBeVisible();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.mouse.click(5, 5);
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(page.getByTestId('settings-dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('settings-dialog')).toHaveCount(0);
});

test('a click on a language chooses it', async ({ page }) => {
  await openSettings(page, 'en', 'light');
  await page.getByTestId('language-select').click();
  await page.getByRole('option', { name: 'Deutsch' }).click();
  await expect(page.getByTestId('settings-dialog').locator('h2')).toHaveText('Einstellungen');
});
