// SPDX-License-Identifier: AGPL-3.0-only
import { expect, test, type Page } from '@playwright/test';
import { INNER, INNER_STANDING, IPAD_SIDE, near, NONE, open, OUTER, OUTER_LEFT, OUTER_RIGHT, PHONE_SIDE, settled } from './duoShell';
import { ownNetwork } from './network';

/**
 * The framed app (docs/specs/app-frame.md), the map window and the expiry options. The poses and the shell's helpers are in duoShell.ts. The framed app's tests are in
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
  test(`the "i" hint stands centred over its button where there is room, on the website and in the frame (${dir})`, async ({ page }) => {
    // FRAME-SHEET-08: one placement for every hint. A right-to-left page used to hang it a whole width to the side of its button.
    const hint = async (): Promise<{ off: number; inside: boolean }> => {
      const info = page.getByTestId('nearby-info');
      await expect(info).toBeVisible({ timeout: 15_000 });
      await info.hover();
      const tip = page.getByRole('tooltip');
      await expect(tip).toBeVisible();
      await page.waitForTimeout(250);
      return page.evaluate(() => {
        const tipBox = (document.querySelector('[role="tooltip"]') as Element).getBoundingClientRect();
        const button = (document.querySelector('[data-testid="nearby-info"]') as Element).getBoundingClientRect();
        return { off: (tipBox.left + tipBox.right) / 2 - (button.left + button.right) / 2, inside: tipBox.left >= 0 && tipBox.right <= window.innerWidth && tipBox.top >= 0 };
      });
    };
    // the website (before the app's note is on the page)
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript((locale) => {
      try {
        window.localStorage.setItem('bridge.locale', locale);
      } catch {
        // storage blocked: the language stays the browser's
      }
    }, dir === 'rtl' ? 'ar' : 'en');
    await page.goto('/');
    const site = await hint();
    expect(Math.abs(site.off)).toBeLessThanOrEqual(1);
    expect(site.inside, `the hint lies inside? ${JSON.stringify(site)}`).toBe(true);
    // the framed app: inside the guide's pane
    await open(page, INNER, '/', { dir });
    await settled(page);
    const framed = await hint();
    expect(Math.abs(framed.off)).toBeLessThanOrEqual(1);
    const fit = await page.evaluate(() => {
      const tipBox = (document.querySelector('[role="tooltip"]') as Element).getBoundingClientRect();
      const pane = ((document.querySelector('[data-testid="nearby-info"]') as Element).closest('[class*="_guide_"], [class*="_appMain_"]') as Element).getBoundingClientRect();
      const r = (b: DOMRect): number[] => [b.left, b.top, b.right, b.bottom].map((n) => Math.round(n * 10) / 10);
      return { tip: r(tipBox), pane: r(pane), inside: tipBox.left >= pane.left && tipBox.right <= pane.right && tipBox.top >= pane.top && tipBox.bottom <= pane.bottom };
    });
    expect(fit.inside, `the hint [left, top, right, bottom] against its pane: ${JSON.stringify(fit)}`).toBe(true);
  });
}

for (const [p, dir] of [
  [OUTER, 'rtl'],
  [OUTER_LEFT, 'ltr'],
  [OUTER_RIGHT, 'rtl'],
  [PHONE_SIDE, 'ltr'],
] as const) {
  test(`${p.name}: the map over the whole window keeps its head, the map and the zoom between the side insets (${dir})`, async ({ page }) => {
    // the full-screen map of a shared place (CHAT-LOC) in the frame: the window covers the screen, and nothing in it lies in the strip or under the Dynamic Island
    await open(page, p, '/?do=chat', { dir });
    await page.route(/google\.com\/maps/, (route) => route.fulfill({ contentType: 'text/html', body: '<p>map</p>' }));
    await page.getByTestId('create').click();
    await expect(page.getByTestId('share-overlay')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('share-done').click();
    await page.getByTestId('share-location').click();
    await page.getByTestId('place-picker').getByRole('radio').last().click();
    await page.getByTestId('place-input').fill('56.22881, 41.29593');
    await page.getByTestId('place-add').click();
    await page.getByTestId('send').click();
    await page.getByTestId('location-tile').click();
    await expect(page.getByTestId('location-full')).toBeVisible();
    await page.waitForTimeout(300);
    const at = await page.evaluate(() => {
      const sides = (selector: string): { left: number; right: number; top: number; bottom: number } | null => {
        const el = document.querySelector(selector);
        if (el === null) return null;
        const r = el.getBoundingClientRect();
        return r.width === 0 ? null : { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
      };
      const full = '[data-testid="location-full"]';
      return { screen: sides(full), title: sides(`${full} [class*="_title_"]`), link: sides('[data-testid="location-full-open"]'), close: sides('[data-testid="location-full-close"]'), map: sides('[data-testid="location-full-map"]'), zoomIn: sides('[data-testid="location-zoom-in"]'), zoomOut: sides('[data-testid="location-zoom-out"]') };
    });
    // the window covers the whole screen, the rail with it
    expect(at.screen).toEqual({ left: 0, right: p.width, top: 0, bottom: p.height });
    const free = { left: p.insets.left, right: p.width - p.insets.right };
    for (const [name, part] of Object.entries({ title: at.title, close: at.close, map: at.map, zoomIn: at.zoomIn, zoomOut: at.zoomOut })) {
      expect(part, name).not.toBeNull();
      if (part === null) continue;
      expect(part.left, name).toBeGreaterThanOrEqual(free.left - 0.5);
      expect(part.right, name).toBeLessThanOrEqual(free.right + 0.5);
    }
    if (at.link !== null) {
      expect(at.link.left).toBeGreaterThanOrEqual(free.left - 0.5);
      expect(at.link.right).toBeLessThanOrEqual(free.right + 0.5);
    }
    // the map takes all the free width, and its zoom stands inside it at the start of the line (12 pt and the line around it)
    if (at.map === null || at.zoomIn === null) return;
    near(at.map.left, free.left);
    near(at.map.right, free.right);
    near(dir === 'ltr' ? at.zoomIn.left - at.map.left : at.map.right - at.zoomIn.right, 13);
    await page.getByTestId('location-full-close').click();
    await expect(page.getByTestId('location-full')).toBeHidden();
  });
}

/**
 * The iPhone app's windows of the last widths with a phone's layout, beside the strip. The sheet used to end at 560 pt, and from
 * 561 pt the options hung under their button in the pane.
 */
const LAST_PHONE_WIDTHS = [
  { name: 'the iPhone app in a window of 561 pt beside the strip', platform: 'ios', width: 561, height: 700, insets: OUTER.insets },
  { name: 'the iPhone app in a window of 580 pt beside the strip', platform: 'ios', width: 580, height: 700, insets: OUTER.insets },
  { name: 'the iPhone app in a window of 599 pt, the strip on the left', platform: 'ios', width: 599, height: 700, insets: OUTER_LEFT.insets },
] as const;

for (const p of [OUTER, OUTER_LEFT, OUTER_RIGHT, ...LAST_PHONE_WIDTHS]) {
  test(`${p.name}: the expiry options come up as a sheet that keeps out of the system's strip`, async ({ page }) => {
    // FRAME-SHEET-04: in the iPhone app, in a window up to 599 pt wide or up to 520 pt tall
    await open(page, p, '/?do=password');
    await page.getByTestId('options').click();
    const panel = page.getByTestId('options-panel');
    await expect(panel).toBeVisible();
    await page.waitForTimeout(600);
    const b = await panel.boundingBox();
    expect(b).not.toBeNull();
    if (!b) return;
    expect(await panel.evaluate((el) => getComputedStyle(el).position)).toBe('fixed');
    expect(b.x).toBeGreaterThanOrEqual(p.insets.left - 0.5);
    expect(b.x + b.width).toBeLessThanOrEqual(p.width - p.insets.right + 0.5);
    expect(b.width).toBeLessThanOrEqual(540.5);
    near(b.y + b.height, p.height);
    // every choice is inside the sheet, none cut off
    const segments = await page.evaluate(() => [...document.querySelectorAll('[data-testid="options-panel"] button')].map((s) => s.getBoundingClientRect()).map((r) => ({ left: r.left, right: r.right })));
    expect(segments.length).toBeGreaterThanOrEqual(8);
    for (const segment of segments) {
      expect(segment.left).toBeGreaterThanOrEqual(b.x - 0.5);
      expect(segment.right).toBeLessThanOrEqual(b.x + b.width + 0.5);
    }
  });
}

test('the expiry options open under their button inside the frame where there is room (inner display on its side)', async ({ page }) => {
  // FRAME-SHEET-05
  await open(page, INNER, '/?do=password');
  await settled(page);
  await page.getByTestId('options').click();
  const panel = page.getByTestId('options-panel');
  await expect(panel).toBeVisible();
  await page.waitForTimeout(400);
  const fit = await page.evaluate(() => {
    const b = document.querySelector('[data-testid="options-panel"]')?.getBoundingClientRect();
    const pane = document.querySelector('[class*="_appCard_"] > [class*="_appMain_"]')?.getBoundingClientRect();
    return b && pane ? { left: b.left - pane.left, right: pane.right - b.right, bottom: pane.bottom - b.bottom } : null;
  });
  expect(fit).not.toBeNull();
  expect(fit?.left).toBeGreaterThanOrEqual(0);
  expect(fit?.right).toBeGreaterThanOrEqual(0);
  expect(fit?.bottom).toBeGreaterThanOrEqual(0);
});

/** The open expiry options against the tool's pane and their button, in points. */
async function optionsFit(page: Page): Promise<{ position: string; left: number; right: number; under: number; panel: { left: number; right: number; width: number }; button: { left: number; right: number }; pane: { left: number; right: number; bottom: number }; choices: { left: number; right: number; cut: number }[]; below: number }> {
  return page.evaluate(() => {
    const panel = document.querySelector('[data-testid="options-panel"]') as HTMLElement;
    const b = panel.getBoundingClientRect();
    const pane = (document.querySelector('[class*="_appCard_"] > [class*="_appMain_"]') as Element).getBoundingClientRect();
    const row = (document.querySelector('[data-testid="options"]') as Element).getBoundingClientRect();
    const choices = [...panel.querySelectorAll('button')].map((choice) => ({ left: choice.getBoundingClientRect().left, right: choice.getBoundingClientRect().right, cut: choice.scrollWidth - choice.clientWidth }));
    return { position: getComputedStyle(panel).position, left: b.left - pane.left, right: pane.right - b.right, under: b.top - row.bottom, panel: { left: b.left, right: b.right, width: b.width }, button: { left: row.left, right: row.right }, pane: { left: pane.left, right: pane.right, bottom: pane.bottom }, choices, below: window.innerHeight - b.bottom };
  });
}

for (const dir of ['ltr', 'rtl'] as const) {
  test(`where the expiry button has a line of its own the options span the form inside the tool's pane, every choice whole (${dir})`, async ({ page }) => {
    // FRAME-SHEET-05: the button stands under Create in a window under 600 pt (the phone's layout; the iPad's and the Mac's window here, the
    // iPhone app has the sheet above) and in the compact pane beside the guide (FRAME-PANE-07), so the panel is not hung from it
    const windows = [
      { platform: 'ipados', width: 561, height: 744, insets: IPAD_SIDE.insets },
      { platform: 'ipados', width: 599, height: 1000, insets: IPAD_SIDE.insets },
      { platform: 'macos', width: 561, height: 760, insets: NONE },
      { platform: 'macos', width: 580, height: 760, insets: NONE },
      { platform: 'macos', width: 599, height: 760, insets: NONE },
      INNER_STANDING,
      { platform: 'ipados', width: 645, height: 900, insets: IPAD_SIDE.insets },
      { platform: 'ipados', width: 737, height: 1000, insets: IPAD_SIDE.insets },
      { platform: 'macos', width: 600, height: 760, insets: NONE },
      { platform: 'macos', width: 701, height: 560, insets: NONE },
    ] as const;
    for (const window of windows) {
      const label = `${window.platform} ${String(window.width)} x ${String(window.height)}`;
      await open(page, window, '/?do=password', { dir });
      await settled(page);
      await page.getByTestId('options').click();
      await expect(page.getByTestId('options-panel')).toBeVisible();
      await page.waitForTimeout(300);
      const fit = await optionsFit(page);
      expect(fit.position, label).toBe('absolute');
      // inside the pane, with the pane's own margin on both sides
      expect(fit.left, label).toBeGreaterThanOrEqual(16);
      expect(fit.right, label).toBeGreaterThanOrEqual(16);
      expect(Math.abs(fit.left - fit.right), label).toBeLessThanOrEqual(1);
      // the button is as wide as the form, so the panel is as wide as the button over it
      expect(Math.abs(fit.panel.left - fit.button.left), label).toBeLessThanOrEqual(1);
      expect(Math.abs(fit.panel.right - fit.button.right), label).toBeLessThanOrEqual(1);
      // right under the row of buttons
      expect(fit.under, label).toBeGreaterThanOrEqual(0);
      expect(fit.under, label).toBeLessThanOrEqual(12);
      expect(fit.choices.length, label).toBeGreaterThanOrEqual(8);
      for (const choice of fit.choices) {
        expect(choice.left, label).toBeGreaterThanOrEqual(fit.panel.left - 0.5);
        expect(choice.right, label).toBeLessThanOrEqual(fit.panel.right + 0.5);
        expect(choice.cut, label).toBeLessThanOrEqual(0);
      }
      await page.keyboard.press('Escape');
    }
  });

  test(`where the expiry button stands beside Create the options open from it and lie whole inside the tool's pane (${dir})`, async ({ page }) => {
    // FRAME-SHEET-05: from 600 pt the tool has the frame alone beside the strip, on its side or standing under 645 pt (FRAME-PANE-02), and a
    // pane of 438 pt beside the guide from 738 pt standing, 786 pt beside the strip and 778 pt beside the rail's gutter: the two buttons share
    // a line, and the panel hangs from the expiry button's far edge back into the pane
    const windows = [
      { platform: 'ios', width: 600, height: 700, insets: OUTER.insets },
      { platform: 'ios', width: 640, height: 700, insets: OUTER_LEFT.insets },
      { platform: 'ios', width: 669, height: 700, insets: OUTER.insets },
      { platform: 'ipados', width: 600, height: 560, insets: IPAD_SIDE.insets },
      { platform: 'ipados', width: 600, height: 900, insets: IPAD_SIDE.insets },
      { platform: 'ipados', width: 644, height: 900, insets: IPAD_SIDE.insets },
      { platform: 'ipados', width: 700, height: 650, insets: IPAD_SIDE.insets },
      { platform: 'ipados', width: 738, height: 1000, insets: IPAD_SIDE.insets },
      { platform: 'ipados', width: 778, height: 650, insets: IPAD_SIDE.insets },
      { platform: 'ios', width: 786, height: 700, insets: OUTER.insets },
    ] as const;
    for (const window of windows) {
      const label = `${window.platform} ${String(window.width)} x ${String(window.height)}`;
      await open(page, window, '/?do=password', { dir });
      await settled(page);
      await page.getByTestId('options').click();
      await expect(page.getByTestId('options-panel')).toBeVisible();
      await page.waitForTimeout(300);
      const fit = await optionsFit(page);
      expect(fit.position, label).toBe('absolute');
      // inside the pane on both sides
      expect(fit.left, label).toBeGreaterThanOrEqual(8);
      expect(fit.right, label).toBeGreaterThanOrEqual(8);
      // its far edge on the button's far edge: the right one, or the left one in a right-to-left language
      if (dir === 'ltr') expect(Math.abs(fit.panel.right - fit.button.right), label).toBeLessThanOrEqual(1);
      else expect(Math.abs(fit.panel.left - fit.button.left), label).toBeLessThanOrEqual(1);
      // right under the button, and not past the window's foot
      expect(fit.under, label).toBeGreaterThanOrEqual(0);
      expect(fit.under, label).toBeLessThanOrEqual(12);
      expect(fit.choices.length, label).toBeGreaterThanOrEqual(8);
      for (const choice of fit.choices) {
        expect(choice.left, label).toBeGreaterThanOrEqual(fit.panel.left - 0.5);
        expect(choice.right, label).toBeLessThanOrEqual(fit.panel.right + 0.5);
        expect(choice.cut, label).toBeLessThanOrEqual(0);
      }
      await page.keyboard.press('Escape');
    }
  });
}

test('the language list comes up as a sheet that keeps out of the system\'s strip (outer display standing)', async ({ page }) => {
  // FRAME-SHEET-06
  await open(page, OUTER, '/');
  await page.getByTestId('rail-settings').click();
  await expect(page.getByTestId('settings-dialog')).toBeVisible();
  await expect(page.getByTestId('language-select')).toBeInViewport();
  await page.getByTestId('language-select').click();
  const list = page.getByRole('listbox');
  await expect(list).toBeVisible();
  await page.waitForTimeout(500);
  await expect(list).toBeVisible();
  const b = await list.boundingBox();
  expect(b).not.toBeNull();
  if (!b) return;
  expect(b.x).toBeGreaterThanOrEqual(OUTER.insets.left - 0.5);
  expect(b.x + b.width).toBeLessThanOrEqual(OUTER.width - OUTER.insets.right + 0.5);
});
