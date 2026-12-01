// SPDX-License-Identifier: AGPL-3.0-only
import { expect, test } from '@playwright/test';
import { expected, INNER, INNER_STANDING, IPAD_SIDE, measure, near, NONE, open, OUTER, settled } from './duoShell';
import { ownNetwork } from './network';

/**
 * The framed app (docs/specs/app-frame.md), the notice and the keyboard. The poses and the shell's helpers are in duoShell.ts. The framed app's tests are in
 * duo.spec.ts, duoSheets.spec.ts, duoMap.spec.ts, duoKeyboard.spec.ts, duoPanes.spec.ts and duoFoot.spec.ts, so six files run side by side.
 */
test.beforeEach(() => {
  test.skip(test.info().project.name !== 'mobile', 'one project drives the sizes itself');
});

// A network of the test's own (network.ts): the name a test asks for is free, and the list of devices nearby holds this test's alone
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders(ownNetwork());
});


for (const dir of ['ltr', 'rtl'] as const) {
  test(`a notice shows inside the frame, 14 pt from its edges, and above the keyboard when that is open (${dir})`, async ({ page }) => {
    // FRAME-SHEET-07: the camera cannot be opened in a browser, which says so in a notice
    for (const p of [OUTER, INNER, IPAD_SIDE]) {
      await open(page, p, '/?do=password', { dir });
      await settled(page);
      await page.getByTestId('rail-scan').click();
      const toast = page.locator('[role="alert"], [role="status"]').filter({ hasText: /\S/ }).last();
      await expect(toast).toBeVisible();
      const gaps = async (): Promise<{ left: number; right: number; bottom: number; foot: number } | null> =>
        page.evaluate(() => {
          const host = document.querySelector('[class*="_toastHost_"]')?.getBoundingClientRect();
          const frame = document.querySelector('[class*="_appCard_"]')?.getBoundingClientRect();
          return host && frame ? { left: host.left - frame.left, right: frame.right - host.right, bottom: frame.bottom - host.bottom, foot: host.bottom } : null;
        });
      const fit = await gaps();
      expect(fit, p.name).not.toBeNull();
      if (fit === null) return;
      near(fit.bottom, 14);
      // in the corner where the text ends; across a narrow frame
      if (p.width <= 599) {
        near(fit.left, 14);
        near(fit.right, 14);
      } else {
        near(dir === 'ltr' ? fit.right : fit.left, 14);
        expect(dir === 'ltr' ? fit.left : fit.right).toBeGreaterThanOrEqual(14);
      }
      // the keyboard opens (its marks are set by hand, as lib/appViewport.ts sets them): the frame ends above it, and the notice with it
      await page.evaluate(() => {
        document.documentElement.setAttribute('data-keyboard', '');
        document.documentElement.style.setProperty('--app-h', '380px');
      });
      await settled(page);
      await expect(toast).toBeVisible();
      const up = await gaps();
      expect(up, p.name).not.toBeNull();
      if (up === null) return;
      near(up.bottom, 14);
      near(up.foot, 380 - 8 - 14);
    }
  });
}

for (const p of [OUTER, IPAD_SIDE]) {
  test(`${p.name}: while the keyboard is open the frame ends right above it and the rail steps out`, async ({ page }) => {
    // FRAME-KBD-01, on iPhone and iPad alike. The keyboard cannot be opened here: the marks lib/appViewport.ts sets for it are set by hand.
    await open(page, p, '/?do=password');
    await settled(page);
    // the shell follows the visible screen from the start (web/test/nativeApp.test.ts): the height is the window's until the keyboard opens
    expect(await page.evaluate(() => document.documentElement.style.getPropertyValue('--app-h'))).toBe(`${String(p.height)}px`);
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-keyboard', '');
      document.documentElement.style.setProperty('--app-h', '380px');
    });
    await settled(page);
    const g = await measure(page);
    expect(g.frame).not.toBeNull();
    if (!g.frame) return;
    near(g.frame.bottom, 380 - 8);
    near(g.frame.top, p.frame[1]);
    await expect(page.getByTestId('app-rail')).toBeHidden();
    // the field can still be reached inside the frame
    expect(await page.locator('[class*="_appCard_"] > [class*="_appMain_"]').evaluate((el) => getComputedStyle(el).overflowY)).toBe('auto');
  });
}

test('the back button has a touch area of at least 44 pt in the app', async ({ page }) => {
  await open(page, OUTER, '/?do=password');
  const button = page.getByTestId('back');
  await expect(button).toBeVisible();
  // 4 pt past each edge still lands on the button (the border takes 1 pt, so the area is 34 + 5 + 5 = 44);
  // polled, because the screen slides in when it opens
  await expect
    .poll(async () =>
      button.evaluate((el) => {
        const b = el.getBoundingClientRect();
        const at = (x: number, y: number): boolean => {
          const hit = document.elementFromPoint(x, y);
          return hit !== null && (hit === el || el.contains(hit));
        };
        return [at(b.left - 3.5, b.top + b.height / 2), at(b.right + 3.5, b.top + b.height / 2), at(b.left + b.width / 2, b.top - 3.5), at(b.left + b.width / 2, b.bottom + 3.5)];
      }),
    )
    .toEqual([true, true, true, true]);
});

test('the ways to share stay inside the frame right after a bridge is made (inner display standing)', async ({ page }) => {
  await open(page, INNER_STANDING, '/?do=password');
  await page.locator('textarea').first().fill('hinge-test-secret');
  await page.getByTestId('create').click();
  const tabs = page.getByRole('tab');
  await expect(tabs.first()).toBeVisible();
  const fit = await page.evaluate(() => {
    const frame = document.querySelector('[class*="_appCard_"]')?.getBoundingClientRect();
    const boxes = [...document.querySelectorAll('[role="tab"]')].map((t) => t.getBoundingClientRect());
    const r = (b: DOMRect): number[] => [b.left, b.right].map((n) => Math.round(n * 10) / 10);
    return { frame: frame ? r(frame) : null, tabs: boxes.map(r), inside: frame ? boxes.every((b) => b.left >= frame.left - 0.5 && b.right <= frame.right + 0.5) && boxes.length >= 3 : false };
  });
  expect(fit.inside, `the tabs [left, right] against the frame: ${JSON.stringify(fit)}`).toBe(true);
});

test('"Page not found" stands in the same frame, its words in the middle', async ({ page }) => {
  // FRAME-FRM-07
  await open(page, INNER, '/no-such-page');
  const card = page.getByTestId('not-found');
  await expect(card).toBeVisible();
  const want = expected(INNER, 'ltr');
  const b = await card.boundingBox();
  expect(b).not.toBeNull();
  if (!b) return;
  near(b.x, want.frame.left);
  near(b.y, want.frame.top);
  near(b.x + b.width, want.frame.right);
  near(b.y + b.height, want.frame.bottom);
  const title = await card.locator('h2').boundingBox();
  expect(title).not.toBeNull();
  if (!title) return;
  expect(title.y).toBeGreaterThan(b.y + b.height / 4);
  expect(title.y + title.height).toBeLessThan(b.y + (3 * b.height) / 4);
});

test('"Page not found" keeps its place off the frame: 80 pt under what stands above it, at every width', async ({ page }) => {
  // the website first (the app's note stays on a page once set): a phone's width, the last narrow width, a desktop
  for (const width of [375, 599, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/no-such-page');
    const card = page.getByTestId('not-found');
    await expect(card).toBeVisible();
    expect(await card.evaluate((el) => getComputedStyle(el).marginTop), `the website at ${String(width)}`).toBe('80px');
  }
  // the phone app, the Mac app in its widest window with no frame (599 pt), a narrow iPad window: no frame, the same margin
  for (const shell of [
    { platform: 'ios', width: 393, height: 852, insets: { top: 59, right: 0, bottom: 34, left: 0 } },
    { platform: 'macos', width: 599, height: 700, insets: NONE },
    { platform: 'ipados', width: 320, height: 1000, insets: IPAD_SIDE.insets },
  ] as const) {
    await open(page, shell, '/no-such-page');
    const card = page.getByTestId('not-found');
    await expect(card).toBeVisible();
    await expect(page.locator('html')).not.toHaveAttribute('data-frame', '');
    expect(await card.evaluate((el) => getComputedStyle(el).marginTop), shell.platform).toBe('80px');
  }
});
