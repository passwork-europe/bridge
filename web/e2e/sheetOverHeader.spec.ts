// SPDX-License-Identifier: AGPL-3.0-only
import { expect, test } from '@playwright/test';

/**
 * On a phone the site's header sits at the top of the page; a bottom sheet (Share) with its dimmed backdrop lies over all of it,
 * the header zone included, and the header cannot be pressed while the sheet is open (the stacking scale is in global.css).
 */
test('the Share sheet and its backdrop cover the site header on a phone', async ({ page }) => {
  test.skip(page.viewportSize() === null || page.viewportSize()!.width > 600, 'the phone project only');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByTestId('tile-password').click();
  await page.getByLabel('Secret', { exact: false }).first().fill('a secret under the sheet');
  await page.getByRole('button', { name: 'Create bridge' }).click();
  await expect(page.getByTestId('share-overlay')).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByTestId('share').click();
  await expect(page.getByTestId('share-popover')).toBeVisible();
  await page.waitForTimeout(300);

  const brand = page.locator('[data-site-header] a').first();
  const box = await brand.boundingBox();
  expect(box).not.toBeNull();
  const x = box!.x + box!.width / 2;
  const y = box!.y + box!.height / 2;
  // what lies at the header's own position is the backdrop, not the header
  const hit = await page.evaluate(({ x, y }) => {
    const el = document.elementFromPoint(x, y);
    return { inHeader: el?.closest('[data-site-header]') != null, isBackdrop: el !== null && getComputedStyle(el).position === 'fixed' };
  }, { x, y });
  expect(hit.inHeader).toBe(false);
  expect(hit.isBackdrop).toBe(true);
  await expect(page.locator('[data-site-header]')).toHaveAttribute('inert', '');
  const url = page.url();
  await page.mouse.click(x, y);
  // the click closed the sheet at most; it did not follow the header's link
  expect(page.url()).toBe(url);
  await expect(page.locator('[data-site-header]')).not.toHaveAttribute('inert', '');
});
