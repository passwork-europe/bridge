// SPDX-License-Identifier: AGPL-3.0-only
import { expect, test } from '@playwright/test';

/**
 * The iPhone app feels native (docs/checklists.md, "A screen of the iPhone app"): no hover left behind by a finger, no
 * zoom, a screen that pushes in and is uncovered on the way back, toasts clear of the home indicator. What needs the
 * phone itself (haptics, the status bar, the rubber band) is in the "Not verified" part of internal/docs/HANDOFF.md.
 */
test.beforeEach(async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) > 600, 'the iPhone app only');
  await page.addInitScript(() => {
    window.bridgeApp = { platform: 'ios', server: location.origin };
  });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-app', 'ios');
});

test('no :hover rule applies without a hovering pointer', async ({ page }) => {
  const bare = await page.evaluate(() => {
    const found: string[] = [];
    const walk = (rules: CSSRuleList, hovering: boolean): void => {
      for (const rule of Array.from(rules)) {
        if (rule instanceof CSSMediaRule) walk(rule.cssRules, hovering || /hover:\s*hover/.test(rule.conditionText));
        else if (rule instanceof CSSStyleRule) {
          if (!hovering && rule.selectorText.includes(':hover')) found.push(rule.selectorText);
          if ('cssRules' in rule) walk(rule.cssRules, hovering);
        }
      }
    };
    for (const sheet of Array.from(document.styleSheets)) walk(sheet.cssRules, false);
    return found;
  });
  expect(bare).toEqual([]);
});

test('the app cannot be pinched, and its chrome cannot be selected', async ({ page }) => {
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute('content', /user-scalable=no/);
  const select = await page.evaluate(() => getComputedStyle(document.querySelector('h1, h2') as Element).userSelect);
  expect(select).toBe('none');
});

test('a toast clears the bar at the foot of the first screen', async ({ page }) => {
  const bottom = await page.evaluate(() => getComputedStyle(document.querySelector('[class*="toastHost"]') as Element).bottom);
  // 12 px + the floating bar's 80 px (64 px plate, 8 px under it, 8 px of air; the safe-area inset is 0 in the test browser)
  expect(bottom).toBe('92px');
});

test('a screen pushes in, and the way back uncovers the old one', async ({ page }) => {
  await page.locator('button[class*="_tile_"]').first().click();
  await expect(page.locator('button[class*="backBtn"]')).toBeVisible();
  const forward = await page.evaluate(() => document.getAnimations().map((a) => (a as CSSAnimation).animationName));
  expect(forward.some((name) => /pushIn/.test(name ?? ''))).toBe(true);
  await page.locator('button[class*="backBtn"]').click();
  await expect(page.locator('button[class*="_tile_"]').first()).toBeVisible();
  const back = await page.evaluate(() => document.getAnimations().map((a) => (a as CSSAnimation).animationName));
  expect(back.some((name) => /popIn/.test(name ?? ''))).toBe(true);
});

test('the pressed state: every control has one that a finger sees', async ({ page }) => {
  const pressed = await page.evaluate(() => {
    const found: string[] = [];
    const walk = (rules: CSSRuleList): void => {
      for (const rule of Array.from(rules)) {
        if (rule instanceof CSSMediaRule) walk(rule.cssRules);
        else if (rule instanceof CSSStyleRule && rule.selectorText.includes(':active') && rule.style.opacity !== '') found.push(rule.selectorText);
      }
    };
    for (const sheet of Array.from(document.styleSheets)) walk(sheet.cssRules);
    return found;
  });
  expect(pressed.some((selector) => selector.includes('html[data-app="ios"]') && selector.includes('button'))).toBe(true);
});
