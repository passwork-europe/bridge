// SPDX-License-Identifier: AGPL-3.0-only
import { expect, test } from '@playwright/test';

/**
 * The glow behind the logo on Cases (CasesHero) is a gradient disk, never a blurred SVG shape: Safari ignores a CSS
 * `filter: blur()` on an SVG element and paints the plain disk (a hard blue circle by the logo). No filter on any
 * shape of the picture, and the glow is painted by a gradient that ends fully transparent at its edge.
 */
for (const scheme of ['light', 'dark'] as const) {
  test(`the logo's glow is a soft gradient, with no CSS filter on the picture's shapes (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await page.goto('/cases');
    const hub = page.getByTestId('cases-hub');
    await expect(hub).toBeVisible();
    await hub.getByRole('button').first().hover();
    const state = await page.evaluate(() => {
      const svg = document.querySelector('[data-testid=cases-hub] svg');
      if (svg === null) throw new Error('no svg');
      const shapes = [...svg.querySelectorAll('circle, path, g')];
      const glows = [...svg.querySelectorAll('circle')];
      const gradient = svg.querySelector('#cases-glow');
      const stops = gradient === null ? [] : [...gradient.querySelectorAll('stop')].map((s) => Number(getComputedStyle(s).stopOpacity));
      return {
        filtered: shapes.filter((el) => getComputedStyle(el).filter !== 'none').length,
        glows: glows.length,
        fills: glows.map((el) => el.getAttribute('fill')),
        stops,
      };
    });
    expect(state.filtered).toBe(0);
    expect(state.glows).toBeGreaterThan(0);
    for (const fill of state.fills) expect(fill).toBe('url(#cases-glow)');
    expect(state.stops.length).toBeGreaterThan(2);
    expect(state.stops[0]).toBeGreaterThan(0);
    expect(state.stops[state.stops.length - 1]).toBe(0);
    await page.waitForTimeout(500);
    await hub.screenshot({ path: `test-results/cases-glow-${scheme}.png` });
  });
}
