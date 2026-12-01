// SPDX-License-Identifier: AGPL-3.0-only
import { expect, test } from '@playwright/test';

/**
 * The iPhone app's first screen on every phone size, from the SE to the Pro Max: the plate is centred and its rows run
 * to both edges (the Duo's right-edge room is only for its squarish outer display), and the floating tab bar at the
 * foot holds three icon-only tabs of one size.
 */
const PHONES = [
  { name: 'SE', width: 375, height: 667 },
  { name: '15', width: 393, height: 852 },
  { name: 'Plus', width: 430, height: 932 },
  { name: 'Pro Max', width: 440, height: 956 },
];

for (const { name, width, height } of PHONES) {
  test(`iPhone ${name}: the home plate is centred and the tab bar floats`, async ({ page }) => {
    test.skip(page.viewportSize() === null || page.viewportSize()!.width > 600, 'the phone project only');
    await page.setViewportSize({ width, height });
    await page.addInitScript(() => {
      window.bridgeApp = { platform: 'ios', server: location.origin };
    });
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-app', 'ios');
    await page.waitForTimeout(700); // the screen's entrance animation
    const tiles = page.locator('[class*="_appMain_"]');
    await expect(tiles).toBeVisible();
    const card = await page.locator('section[class*="_appSplit_"]').first().boundingBox();
    const main = await page.locator('[class*="_tiles_"]').first().boundingBox();
    expect(card).not.toBeNull();
    expect(main).not.toBeNull();
    const left = main!.x - card!.x;
    const right = card!.x + card!.width - (main!.x + main!.width);
    expect(Math.abs(left - right)).toBeLessThanOrEqual(1);
    expect(left).toBeLessThan(40);
    const sides = await page.evaluate(() => {
      const edge = (card: Element) => {
        const r = card.getBoundingClientRect();
        return { left: r.left, right: window.innerWidth - r.right };
      };
      return edge(document.querySelector('section[class*="_appSplit_"]')!);
    });
    expect(Math.abs(sides.left - sides.right)).toBeLessThanOrEqual(1);
    // the tab bar floats as a rounded plate, lifted off the edges, with three icon-only tabs of one size
    const bar = await page.evaluate(() => {
      const box = (e: Element | null) => {
        if (e === null) throw new Error('missing tab');
        const r = e.getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height, text: [...e.querySelectorAll('span')].reduce((sum, n) => sum + n.getBoundingClientRect().width, 0), label: e.getAttribute('aria-label') ?? '', svg: e.querySelector('svg')!.getBoundingClientRect().width };
      };
      const foot = document.querySelector('[class*="_appFoot_"]')!;
      return {
        foot: { ...box(foot), radius: parseFloat(getComputedStyle(foot).borderTopLeftRadius), inner: window.innerWidth, innerH: window.innerHeight },
        tabs: ['app-scan-row', 'app-settings-row', 'app-how-row'].map((id) => box(document.querySelector(`[data-testid="${id}"]`))),
      };
    });
    expect(bar.foot.x).toBeGreaterThanOrEqual(8);
    expect(bar.foot.inner - (bar.foot.x + bar.foot.w)).toBeGreaterThanOrEqual(8);
    expect(bar.foot.innerH - (bar.foot.y + bar.foot.h)).toBeGreaterThanOrEqual(8);
    expect(bar.foot.radius).toBeGreaterThanOrEqual(bar.foot.h / 2 - 1);
    for (const tab of bar.tabs) {
      expect(tab.text).toBeLessThanOrEqual(1); // icons only: the words are clipped away and live on as the accessible name
      expect(tab.label).not.toBe('');
      expect(tab.svg).toBe(bar.tabs[0]!.svg);
      expect(tab.svg).toBeGreaterThanOrEqual(28); // large glyphs, as the bar has no words
      expect(tab.w).toBeGreaterThanOrEqual(44);
      expect(tab.h).toBeGreaterThanOrEqual(44);
      expect(tab.x).toBeGreaterThanOrEqual(bar.foot.x);
      expect(tab.x + tab.w).toBeLessThanOrEqual(bar.foot.x + bar.foot.w + 0.5);
      expect(Math.abs(tab.y - bar.tabs[0]!.y)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(tab.w - bar.tabs[0]!.w)).toBeLessThanOrEqual(1);
    }
    // order: Scan, Settings, Why it's safe
    for (let i = 1; i < bar.tabs.length; i++) expect(bar.tabs[i - 1]!.x).toBeLessThan(bar.tabs[i]!.x);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test('iPhone: in Arabic the tabs mirror', async ({ page }) => {
  test.skip(page.viewportSize() === null || page.viewportSize()!.width > 600, 'the phone project only');
  await page.addInitScript(() => {
    window.bridgeApp = { platform: 'ios', server: location.origin };
  });
  await page.goto('/');
  await expect(page.getByTestId('app-scan-row')).toBeVisible();
  await page.evaluate(() => {
    document.documentElement.dir = 'rtl';
  });
  const xs = await page.evaluate(() => ['app-scan-row', 'app-settings-row', 'app-how-row'].map((id) => document.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect().x));
  for (let i = 1; i < xs.length; i++) expect(xs[i - 1]!).toBeGreaterThan(xs[i]!);
});

test('iPhone: Scan opens a Bridge link of this server and refuses anything else', async ({ page }) => {
  test.skip(page.viewportSize() === null || page.viewportSize()!.width > 600, 'the phone project only');
  // the shell's camera sheet, played by the page: the next reply is taken from `window.__scans`
  await page.addInitScript(() => {
    window.bridgeApp = { platform: 'ios', server: location.origin };
    (window as unknown as { __scans: string[] }).__scans = [];
    (window as unknown as { webkit: unknown }).webkit = {
      messageHandlers: {
        bridgeScan: {
          postMessage: () => {
            const next = (window as unknown as { __scans: string[] }).__scans.shift();
            return next === undefined ? Promise.reject(new Error('cancelled')) : next.startsWith('!') ? Promise.reject(new Error(next.slice(1))) : Promise.resolve(next);
          },
        },
      },
    };
  });
  await page.goto('/');
  const queue = (...items: string[]): Promise<void> =>
    page.evaluate((list) => {
      (window as unknown as { __scans: string[] }).__scans.push(...list);
    }, items);
  const scan = page.getByTestId('app-scan-row');
  await expect(scan).toHaveAccessibleName('Scan QR code');
  // a code of another server, then a denied camera: a note each, nothing opens
  await queue('https://evil.example/b/abc#KEY');
  await scan.click();
  await expect(page.getByText('This QR code is not a link to this Bridge.')).toBeVisible();
  await queue('!denied');
  await scan.click();
  await expect(page.getByText('Bridge has no access to the camera', { exact: false })).toBeVisible();
  // closing the sheet says nothing and stays on the first screen
  await scan.click();
  await expect(page).toHaveURL(/\/$/);
  // a link of this server opens the bridge
  await queue(`${new URL(page.url()).origin}/b/scannedid#KEY`);
  await scan.click();
  await expect(page).toHaveURL(/\/b\/scannedid#KEY$/);
});
