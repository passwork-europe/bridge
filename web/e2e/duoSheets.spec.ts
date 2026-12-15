// SPDX-License-Identifier: AGPL-3.0-only
import { expect, test, type Browser, type Page } from '@playwright/test';
import { type Box, INNER, INNER_STANDING, IPAD_SIDE, near, open, OUTER, OUTER_LEFT, OUTER_RIGHT, ownerScreen, standsStill } from './duoShell';
import { ownNetwork } from './network';

/**
 * The framed app (docs/specs/app-frame.md), the greyed Share card, the sheets of Settings and Share, and the hint. The poses and the shell's helpers are in duoShell.ts. The framed app's tests are in
 * duo.spec.ts, duoSheets.spec.ts, duoMap.spec.ts, duoKeyboard.spec.ts, duoPanes.spec.ts and duoFoot.spec.ts, so six files run side by side.
 */
test.beforeEach(() => {
  test.skip(test.info().project.name !== 'mobile', 'one project drives the sizes itself');
});

// A network of the test's own (network.ts): the name a test asks for is free, and the list of devices nearby holds this test's alone
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders(ownNetwork());
});


/** Another device opens the link and uses its one view, so the owner's Share turns grey (CHAT-HD-03 and the same on a secret). */
async function useTheOnlyView(browser: Browser, owner: Page, link: string): Promise<void> {
  const context = await browser.newContext({ extraHTTPHeaders: ownNetwork() });
  try {
    const guest = await context.newPage();
    await guest.goto(link);
    await guest.locator('[data-testid="reveal-secret"], [data-testid="open-bridge"]').first().click();
    await expect(owner.getByTestId('share')).toHaveAttribute('aria-disabled', 'true', { timeout: 15_000 });
  } finally {
    await context.close();
  }
}

/** Taps the greyed Share and says where its reason card is, against the pane that clips it; `whole` is false when something covers the card. */
async function reasonCard(page: Page): Promise<{ card: Box; pane: Box; button: Box; below: boolean; whole: boolean }> {
  const share = page.getByTestId('share');
  // the owner's screen may still be gliding in when the other device has used the view (on the outer display standing a chat's head
  // carries its Share button 98 pt in about 0.4 s after "Done"): the card is placed once, where its button is when it opens, so the
  // tap waits for the button to stand still
  await standsStill(page, 'share');
  const at = await share.boundingBox();
  if (at === null) throw new Error('Share is not on the page');
  // a real tap: the button is aria-disabled, which a locator's click waits out
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
  const card = page.getByTestId('share-blocked-tip');
  await expect(card).toBeVisible();
  await page.waitForTimeout(250);
  return page.evaluate(() => {
    const box = (el: Element): Box => {
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    };
    const tip = document.querySelector('[data-testid="share-blocked-tip"]') as HTMLElement;
    const pane = document.querySelector('[class*="_appCard_"] > [class*="_appMain_"]') as Element;
    const r = tip.getBoundingClientRect();
    // the middle and the middle of each side are the card's own (its corners are round)
    const points: readonly (readonly [number, number])[] = [
      [r.left + r.width / 2, r.top + r.height / 2],
      [r.left + 3, r.top + r.height / 2],
      [r.right - 3, r.top + r.height / 2],
      [r.left + r.width / 2, r.top + 3],
      [r.left + r.width / 2, r.bottom - 3],
    ];
    const whole = points.every(([x, y]) => {
      const hit = document.elementFromPoint(x, y);
      return hit !== null && (hit === tip || tip.contains(hit));
    });
    return { card: box(tip), pane: box(pane), button: box(document.querySelector('[data-testid="share"]') as Element), below: 'below' in tip.dataset, whole };
  });
}

for (const p of [OUTER, OUTER_LEFT, OUTER_RIGHT, INNER, INNER_STANDING, IPAD_SIDE]) {
  test(`${p.name}: Settings and Share are sheets from the bottom that keep out of the system's strip`, async ({ page }) => {
    await open(page, p, '/');
    // FRAME-SHEET-01, FRAME-SHEET-02
    await page.getByTestId('rail-settings').click();
    const settings = page.locator('form[class*="_settings_"]');
    await expect(settings).toBeVisible();
    await page.waitForTimeout(600);
    const s = await settings.boundingBox();
    expect(s).not.toBeNull();
    if (!s) return;
    expect(s.x).toBeGreaterThanOrEqual(p.insets.left - 0.5);
    expect(s.x + s.width).toBeLessThanOrEqual(p.width - p.insets.right + 0.5);
    expect(s.width).toBeLessThanOrEqual(540.5);
    expect(s.y + s.height).toBeGreaterThanOrEqual(p.height - 1);
    expect(s.y).toBeGreaterThanOrEqual(p.insets.top);
    // in the middle of the free width
    near(s.x + s.width / 2, (p.insets.left + p.width - p.insets.right) / 2);
    // Done is reached by scrolling the sheet, not cut off for good
    const done = settings.getByRole('button', { name: /done/i });
    await done.scrollIntoViewIfNeeded();
    const d = await done.boundingBox();
    expect(d).not.toBeNull();
    if (!d) return;
    expect(d.y + d.height).toBeLessThanOrEqual(s.y + s.height + 1);
    expect(d.y).toBeGreaterThanOrEqual(s.y);
    await page.keyboard.press('Escape');
    await expect(settings).toBeHidden();

    // FRAME-SHEET-03: Share is a sheet at every size of the framed app
    await page.goto('/?do=password');
    await ownerScreen(page);
    await page.getByTestId('share').click();
    const share = page.getByTestId('share-popover');
    await expect(share).toBeVisible();
    await page.waitForTimeout(600);
    const b = await share.boundingBox();
    expect(b).not.toBeNull();
    if (!b) return;
    expect(await share.evaluate((el) => getComputedStyle(el).position)).toBe('fixed');
    // a sheet over a dimmed screen is a window of its own, as Settings is
    await expect(share).toHaveAttribute('aria-modal', 'true');
    expect(b.x).toBeGreaterThanOrEqual(p.insets.left - 0.5);
    expect(b.x + b.width).toBeLessThanOrEqual(p.width - p.insets.right + 0.5);
    expect(b.width).toBeLessThanOrEqual(540.5);
    near(b.y + b.height, p.height);
    expect(b.y).toBeGreaterThanOrEqual(p.insets.top + 12 - 0.5);
    near(b.x + b.width / 2, (p.insets.left + p.width - p.insets.right) / 2);
    // every way to share is inside the sheet
    const tabs = await page.evaluate(() => [...document.querySelectorAll('[data-testid="share-popover"] [role="tab"]')].map((t) => t.getBoundingClientRect()).map((r) => ({ left: r.left, right: r.right })));
    expect(tabs.length).toBeGreaterThanOrEqual(3);
    for (const tab of tabs) {
      expect(tab.left).toBeGreaterThanOrEqual(b.x - 0.5);
      expect(tab.right).toBeLessThanOrEqual(b.x + b.width + 0.5);
    }
    // it closes as a sheet does: the cross, and the panel is gone
    await share.getByRole('button', { name: /close/i }).click();
    await expect(share).toBeHidden();
  });
}

test('on the website Share stays a dropdown under its button, and a dropdown is not a window of its own', async ({ page }) => {
  // FRAME-SHEET-03 is the framed app's alone
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?do=password');
  await ownerScreen(page);
  await page.getByTestId('share').click();
  const share = page.getByTestId('share-popover');
  await expect(share).toBeVisible();
  expect(await share.evaluate((el) => getComputedStyle(el).position)).toBe('absolute');
  await expect(share).not.toHaveAttribute('aria-modal');
});

/** The room the Share dropdown keeps to the window's edges (popover.module.css: it is never wider than the window less twice this). */
const DROPDOWN_EDGE = 16;

/** Opens the Share dropdown and says where it lies and where its button stands; closes it again. */
async function dropdownAt(page: Page): Promise<{ panel: Box; button: Box; position: string; window: number }> {
  await page.getByTestId('share').click();
  const share = page.getByTestId('share-popover');
  await expect(share).toBeVisible();
  // popIn starts 4 px up and lasts 0.16 s. A fixed pause still reads that first frame when the
  // runner is busy, and the dropdown then looks 4 px short of the 8 px it keeps at rest.
  // The frame log samples every paint while the menu is open, and it needs more than three.
  // Closing on the paint that ends the entrance leaves that log one sample.
  await share.evaluate(async (el) => {
    const finite = (): Animation[] => el.getAnimations({ subtree: true }).filter((animation) => animation.effect?.getTiming().iterations !== Infinity);
    const atRest = (): boolean => getComputedStyle(el).transform === 'none';
    const paint = (): Promise<void> => new Promise((resolve) => {
      requestAnimationFrame(() => resolve());
    });
    for (let frame = 0; frame < 10; frame += 1) {
      const running = finite().filter((animation) => animation.playState === 'running');
      if (running.length > 0) {
        for (const animation of running) animation.finish();
        break;
      }
      if (frame >= 2 && atRest()) break;
      await paint();
    }
    for (const animation of finite()) {
      if (animation.playState === 'running') animation.finish();
    }
    for (let frame = 0; frame < 4; frame += 1) await paint();
  });
  const got = await page.evaluate(() => {
    const box = (el: Element): Box => {
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    };
    const panel = document.querySelector('[data-testid="share-popover"]') as Element;
    return { panel: box(panel), button: box(document.querySelector('[data-testid="share"]') as Element), position: getComputedStyle(panel).position, window: document.documentElement.clientWidth };
  });
  await page.keyboard.press('Escape');
  await expect(share).toBeHidden();
  return got;
}

/**
 * FRAME-SHEET-10. The dropdown stands 8 pt under its button, whole inside the window. Its end edge is on the button's end edge where
 * that fits (the button at the end of its line); where the line of buttons has wrapped and the button stands at its start, the
 * dropdown's start edge is on the button's start edge, or it is slid back inside the window, 16 pt from its edge. Which of the three
 * a width gives depends on how wide the words of the line are, so each is worked out from where the button stands.
 */
function expectDropdownInside(at: { panel: Box; button: Box; position: string; window: number }, dir: 'ltr' | 'rtl', where: string): void {
  const say = `${where}: ${JSON.stringify(at)}`;
  expect(at.position, say).toBe('absolute');
  expect(at.panel.left, say).toBeGreaterThanOrEqual(DROPDOWN_EDGE - 0.75);
  expect(at.panel.right, say).toBeLessThanOrEqual(at.window - DROPDOWN_EDGE + 0.75);
  expect(Math.abs(at.panel.top - (at.button.bottom + 8)), say).toBeLessThanOrEqual(0.75);
  // under its button: the button's own width lies within the dropdown's
  expect(at.panel.left, say).toBeLessThanOrEqual(at.button.left + 0.75);
  expect(at.panel.right, say).toBeGreaterThanOrEqual(at.button.right - 0.75);
  const width = at.panel.width;
  if (dir === 'ltr') {
    if (at.button.right - width >= DROPDOWN_EDGE) expect(Math.abs(at.panel.right - at.button.right), say).toBeLessThanOrEqual(0.75);
    else if (at.button.left + width <= at.window - DROPDOWN_EDGE) expect(Math.abs(at.panel.left - at.button.left), say).toBeLessThanOrEqual(0.75);
    else expect(Math.abs(at.panel.right - (at.window - DROPDOWN_EDGE)), say).toBeLessThanOrEqual(0.75);
  } else if (at.button.left + width <= at.window - DROPDOWN_EDGE) expect(Math.abs(at.panel.left - at.button.left), say).toBeLessThanOrEqual(0.75);
  else if (at.button.right - width >= DROPDOWN_EDGE) expect(Math.abs(at.panel.right - at.button.right), say).toBeLessThanOrEqual(0.75);
  else expect(Math.abs(at.panel.left - DROPDOWN_EDGE), say).toBeLessThanOrEqual(0.75);
}

for (const dir of ['ltr', 'rtl'] as const) {
  test(`the Share dropdown lies whole inside the window under its button, wherever the button stands on its line (the website, ${dir})`, async ({ page }) => {
    // on a secret's page the line of the expiry and the buttons wraps in a narrow window, and Share then stands at the start of its line
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript((locale) => {
      try {
        window.localStorage.setItem('bridge.locale', locale);
      } catch {
        // storage blocked: the language stays the browser's
      }
    }, dir === 'rtl' ? 'ar' : 'en');
    await page.goto('/?do=password');
    await ownerScreen(page);
    await expect(page.locator('html')).not.toHaveAttribute('data-app');
    const seen = new Set<string>();
    for (const width of [1280, 1100, 938, 937, 900, 768, 669, 640, 600]) {
      await page.setViewportSize({ width, height: 800 });
      const at = await dropdownAt(page);
      expectDropdownInside(at, dir, `the website, ${String(width)} px`);
      seen.add(Math.abs((dir === 'ltr' ? at.panel.right - at.button.right : at.panel.left - at.button.left)) <= 0.75 ? 'on the button’s end' : 'moved');
    }
    // both arrangements were met on the way: a wide window keeps the styles' place, a narrow one moves the dropdown
    expect([...seen].sort()).toEqual(['moved', 'on the button’s end']);
  });

  test(`the Share dropdown lies whole inside the window under its button, wherever the button stands on its line (the Mac app, ${dir})`, async ({ page }) => {
    await open(page, { platform: 'macos', width: 1100, height: 760, insets: { top: 0, right: 0, bottom: 0, left: 0 } }, '/?do=password', { dir });
    await ownerScreen(page);
    const seen = new Set<string>();
    for (const width of [1100, 1000, 851, 850, 760, 702, 690, 640, 600]) {
      await page.setViewportSize({ width, height: 760 });
      const at = await dropdownAt(page);
      expectDropdownInside(at, dir, `the Mac app, ${String(width)} pt`);
      seen.add(Math.abs((dir === 'ltr' ? at.panel.right - at.button.right : at.panel.left - at.button.left)) <= 0.75 ? 'on the button’s end' : 'moved');
    }
    expect([...seen].sort()).toEqual(['moved', 'on the button’s end']);
  });
}

test('the Share dropdown follows its window: made narrower while it is open, it stays whole inside', async ({ page }) => {
  await open(page, { platform: 'macos', width: 1100, height: 760, insets: { top: 0, right: 0, bottom: 0, left: 0 } }, '/?do=password');
  await ownerScreen(page);
  await page.getByTestId('share').click();
  const share = page.getByTestId('share-popover');
  await expect(share).toBeVisible();
  for (const width of [900, 700, 620, 1000]) {
    await page.setViewportSize({ width, height: 760 });
    await page.waitForTimeout(250);
    const b = await share.boundingBox();
    expect(b).not.toBeNull();
    if (!b) return;
    expect(b.x, `${String(width)} pt: ${JSON.stringify(b)}`).toBeGreaterThanOrEqual(DROPDOWN_EDGE - 0.75);
    expect(b.x + b.width, `${String(width)} pt: ${JSON.stringify(b)}`).toBeLessThanOrEqual(width - DROPDOWN_EDGE + 0.75);
  }
});

test('a Share sheet that its window turns into a dropdown is placed too: opened in a window of 599 px, which is then widened', async ({ page }) => {
  // FRAME-SHEET-10: what the styles show is what is placed, whatever the panel was when it opened. On the website at 600 px the button's
  // end edge is 400 px from the start of the window, and a dropdown of 470 px hung from it would start 70 px outside
  await page.setViewportSize({ width: 599, height: 800 });
  await page.goto('/?do=password');
  await ownerScreen(page);
  await expect(page.locator('html')).not.toHaveAttribute('data-app');
  await page.getByTestId('share').click();
  const share = page.getByTestId('share-popover');
  await expect(share).toBeVisible();
  await page.waitForTimeout(600);
  expect(await share.evaluate((el) => getComputedStyle(el).position)).toBe('fixed');
  for (const width of [600, 640, 700]) {
    await page.setViewportSize({ width, height: 800 });
    await page.waitForTimeout(250);
    expect(await share.evaluate((el) => getComputedStyle(el).position), `${String(width)} px`).toBe('absolute');
    const b = await share.boundingBox();
    expect(b).not.toBeNull();
    if (!b) return;
    expect(b.x, `${String(width)} px: ${JSON.stringify(b)}`).toBeGreaterThanOrEqual(DROPDOWN_EDGE - 0.75);
    expect(b.x + b.width, `${String(width)} px: ${JSON.stringify(b)}`).toBeLessThanOrEqual(width - DROPDOWN_EDGE + 0.75);
  }
  // and made a sheet again by its window, it spans the bottom of the screen as the styles have it (it comes up anew: its entrance is
  // the styles' own, and is over in 0.4 s)
  await page.setViewportSize({ width: 599, height: 800 });
  await page.waitForTimeout(600);
  expect(await share.evaluate((el) => getComputedStyle(el).position)).toBe('fixed');
  const sheet = await share.boundingBox();
  expect(sheet).not.toBeNull();
  if (!sheet) return;
  near(sheet.x, 0);
  near(sheet.x + sheet.width, 599);
  near(sheet.y + sheet.height, 800);
});

/** What a page keeps of an open dropdown: every frame it is drawn in, the moments it is told to slide, and the moments the test moves its button. */
interface DropdownLog {
  readonly frames: [at: number, left: number, right: number][];
  readonly told: number[];
  readonly moved: number[];
}

for (const [dir, motion] of [
  ['ltr', 'no-preference'],
  ['rtl', 'no-preference'],
  ['ltr', 'reduce'],
  ['rtl', 'reduce'],
] as const) {
  test(`the Share dropdown follows its button: the line wraps behind the open dropdown, and it stays whole inside under the button (${dir}, motion ${motion})`, async ({ page }) => {
    // The line of the expiry changes its width by itself, with no change of the window: its countdown ticks, and "live" turns to
    // "reconnecting" when the connection drops. Where the window is about as wide as the line needs, the buttons then go under it.
    await page.emulateMedia({ reducedMotion: motion });
    await page.setViewportSize({ width: 1100, height: 800 });
    await page.addInitScript((locale) => {
      try {
        window.localStorage.setItem('bridge.locale', locale);
      } catch {
        // storage blocked: the language stays the browser's
      }
    }, dir === 'rtl' ? 'ar' : 'en');
    await page.goto('/?do=password');
    await ownerScreen(page);
    await page.getByTestId('share').click();
    await expect(page.getByTestId('share-popover')).toBeVisible();
    await page.waitForTimeout(250);
    const where = (): Promise<{ panel: Box; button: Box; position: string; window: number }> =>
      page.evaluate(() => {
        const box = (el: Element): Box => {
          const r = el.getBoundingClientRect();
          return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
        };
        const panel = document.querySelector('[data-testid="share-popover"]') as Element;
        return { panel: box(panel), button: box(document.querySelector('[data-testid="share"]') as Element), position: getComputedStyle(panel).position, window: document.documentElement.clientWidth };
      });
    const inside = (at: { panel: Box; window: number }): boolean => at.panel.left >= DROPDOWN_EDGE - 0.75 && at.panel.right <= at.window - DROPDOWN_EDGE + 0.75;
    const atEnd = await where();
    expectDropdownInside(atEnd, dir, 'the button at the end of its line');
    // from here on the page keeps every frame the dropdown is drawn in, and the moments it is told to slide
    await page.evaluate(() => {
      const panel = document.querySelector('[data-testid="share-popover"]') as HTMLElement;
      const log: DropdownLog = { frames: [], told: [], moved: [] };
      (window as unknown as { dropdownLog: DropdownLog }).dropdownLog = log;
      new MutationObserver(() => {
        log.told.push(performance.now());
      }).observe(panel, { attributes: true, attributeFilter: ['style'] });
      const look = (): void => {
        const r = panel.getBoundingClientRect();
        log.frames.push([performance.now(), r.left, r.right]);
        if (panel.isConnected) requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    // the expiry takes the whole line: the buttons go under it, Share to the start of the line
    const widen = (on: boolean): Promise<void> =>
      page.getByTestId('countdown').evaluate((el, wide) => {
        const line = el.closest('div');
        if (line) line.style.minInlineSize = wide ? '100%' : '';
        (window as unknown as { dropdownLog: DropdownLog }).dropdownLog.moved.push(performance.now());
      }, on);
    await widen(true);
    await expect
      .poll(async () => {
        const at = await where();
        return Math.abs(at.button.left - atEnd.button.left) > 100 && inside(at);
      })
      .toBe(true);
    expectDropdownInside(await where(), dir, 'the button at the start of its line, after the line wrapped');
    // and back to the end of its line
    await widen(false);
    await expect
      .poll(async () => {
        const at = await where();
        return Math.abs(at.button.left - atEnd.button.left) <= 0.75 && inside(at);
      })
      .toBe(true);
    expectDropdownInside(await where(), dir, 'the button back at the end of its line');
    // It is put in its new place at once, never glided there: the first frame drawn after it is told to slide has it whole inside the
    // window. (With reduced motion asked for every change of a style takes a frame, styles/global.css: the dropdown's own does not.)
    const log = await page.evaluate(() => (window as unknown as { dropdownLog: DropdownLog }).dropdownLog);
    expect(log.told.length, 'the dropdown was told to slide, there and back').toBeGreaterThanOrEqual(2);
    for (const told of log.told) {
      const next = log.frames.find(([at]) => at > told);
      // a frame after the test moved the button again says nothing of this slide
      if (!next || log.moved.some((moved) => moved > told && moved < next[0])) continue;
      expect(next[1], `the first frame after the slide at ${String(Math.round(told))} ms: ${JSON.stringify(next)}`).toBeGreaterThanOrEqual(DROPDOWN_EDGE - 0.75);
      expect(next[2], `the first frame after the slide at ${String(Math.round(told))} ms: ${JSON.stringify(next)}`).toBeLessThanOrEqual(atEnd.window - DROPDOWN_EDGE + 0.75);
    }
  });
}

// From the first frame it is drawn in the dropdown is in its place: it is put there before the frame, and not glided there (with reduced
// motion asked for, every change of a style takes a frame, styles/global.css). Every frame it is drawn in is looked at.
for (const [surface, dir, motion] of [
  ['the website', 'ltr', 'reduce'],
  ['the Mac app', 'rtl', 'reduce'],
  ['the website', 'rtl', 'no-preference'],
  ['the Mac app', 'ltr', 'no-preference'],
] as const) {
  test(`the Share dropdown is in its place from the first frame it is drawn in (${surface}, ${dir}, motion ${motion})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: motion });
    if (surface === 'the website') {
      await page.setViewportSize({ width: 1100, height: 800 });
      await page.addInitScript((locale) => {
        try {
          window.localStorage.setItem('bridge.locale', locale);
        } catch {
          // storage blocked: the language stays the browser's
        }
      }, dir === 'rtl' ? 'ar' : 'en');
      await page.goto('/?do=password');
    } else await open(page, { platform: 'macos', width: 1100, height: 760, insets: { top: 0, right: 0, bottom: 0, left: 0 } }, '/?do=password', { dir });
    await ownerScreen(page);
    // the line of buttons has wrapped at these widths, and the dropdown is moved from the styles' place
    let moved = 0;
    for (const width of [800, 640]) {
      await page.setViewportSize({ width, height: 760 });
      await page.evaluate(() => {
        const seen: [number, number][] = [];
        (window as unknown as { dropdownFrames: [number, number][] }).dropdownFrames = seen;
        const look = (): void => {
          const panel = document.querySelector('[data-testid="share-popover"]');
          if (panel) {
            const r = panel.getBoundingClientRect();
            seen.push([r.left, r.right]);
          }
          if ((window as unknown as { dropdownFrames: [number, number][] }).dropdownFrames === seen) requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      });
      const at = await dropdownAt(page);
      expectDropdownInside(at, dir, `${surface}, ${String(width)} pt, motion ${motion}`);
      if (Math.abs(dir === 'ltr' ? at.panel.right - at.button.right : at.panel.left - at.button.left) > 0.75) moved += 1;
      const frames = await page.evaluate(() => (window as unknown as { dropdownFrames: [number, number][] }).dropdownFrames);
      expect(frames.length, `${String(width)} pt: frames looked at`).toBeGreaterThan(3);
      const out = frames.filter(([left, right]) => left < DROPDOWN_EDGE - 0.75 || right > at.window - DROPDOWN_EDGE + 0.75);
      expect(out, `${surface}, ${String(width)} pt: frames with the dropdown out of the window, of ${String(frames.length)}`).toEqual([]);
    }
    expect(moved, 'widths at which the dropdown was moved from the styles’ place').toBeGreaterThan(0);
  });
}

for (const dir of ['ltr', 'rtl'] as const) {
  test(`the greyed Share says why in a card that lies whole inside the tool's pane (a secret, inner display on its side, ${dir})`, async ({ page, browser }) => {
    // the pane clips what leaves it: the card slides sideways to stay in it
    await open(page, INNER, '/?do=password', { dir });
    const link = await ownerScreen(page);
    await useTheOnlyView(browser, page, link);
    const at = await reasonCard(page);
    expect(at.card.left).toBeGreaterThanOrEqual(at.pane.left + 3.5);
    expect(at.card.right).toBeLessThanOrEqual(at.pane.right - 3.5);
    expect(at.card.top).toBeGreaterThanOrEqual(at.pane.top + 3.5);
    expect(at.card.bottom).toBeLessThanOrEqual(at.pane.bottom);
    expect(at.whole, `the card lies whole? ${JSON.stringify(at)}`).toBe(true);
    // there is room above the button here: the card stands over it
    expect(at.below, `the card stands over the button? ${JSON.stringify(at)}`).toBe(false);
    expect(at.card.bottom).toBeLessThanOrEqual(at.button.top);
  });

  for (const p of [OUTER, INNER]) {
    test(`${p.name}: the greyed Share at the head of a chat opens its card under the button, inside the pane (${dir})`, async ({ page, browser }) => {
      // CHAT-HD-03 in the frame: there is no room above the head of the chat, so the card opens under the button
      await open(page, p, '/?do=chat', { dir });
      await page.getByTestId('create').click();
      await expect(page.getByTestId('share-overlay')).toBeVisible({ timeout: 15_000 });
      const link = page.url();
      await page.getByTestId('share-done').click();
      await expect(page.getByTestId('share')).toBeVisible();
      await useTheOnlyView(browser, page, link);
      const at = await reasonCard(page);
      expect(at.below, `the card opens under the button? ${JSON.stringify(at)}`).toBe(true);
      expect(at.card.top).toBeGreaterThanOrEqual(at.button.bottom);
      expect(at.card.left).toBeGreaterThanOrEqual(at.pane.left + 3.5);
      expect(at.card.right).toBeLessThanOrEqual(at.pane.right - 3.5);
      expect(at.card.bottom).toBeLessThanOrEqual(at.pane.bottom);
      expect(at.whole, `the card lies whole? ${JSON.stringify(at)}`).toBe(true);
    });
  }
}

for (const dir of ['ltr', 'rtl'] as const) {
  for (const kind of ['chat', 'secret'] as const) {
    test(`on the website on a phone the greyed Share's card is never under the site's header: under the button at the head of a chat, over it on a secret (${kind}, ${dir})`, async ({ page, browser }) => {
      // FRAME-SHEET-08 off the frame: the site's header is drawn over whatever reaches it, and the head of a chat stands right under it,
      // so the place above Share is taken there. A secret's Share stands lower, with free room above it.
      await page.setViewportSize({ width: 393, height: 852 });
      await page.addInitScript((locale) => {
        try {
          window.localStorage.setItem('bridge.locale', locale);
        } catch {
          // storage blocked: the language stays the browser's
        }
      }, dir === 'rtl' ? 'ar' : 'en');
      let link: string;
      if (kind === 'chat') {
        await page.goto('/?do=chat');
        await page.getByTestId('create').click();
        await expect(page.getByTestId('share-overlay')).toBeVisible({ timeout: 15_000 });
        link = page.url();
        await page.getByTestId('share-done').click();
        await expect(page.getByTestId('share')).toBeVisible();
      } else {
        await page.goto('/?do=password');
        link = await ownerScreen(page);
      }
      await expect(page.locator('html')).not.toHaveAttribute('data-app');
      await useTheOnlyView(browser, page, link);
      const at = await reasonCard(page);
      const header = await page.locator('header[class*="_header_"]').boundingBox();
      expect(header).not.toBeNull();
      if (!header) return;
      // nothing lies over the card, and the header least of all
      expect(at.whole, `the card lies whole? ${JSON.stringify(at)}`).toBe(true);
      expect(at.card.top).toBeGreaterThanOrEqual(header.y + header.height);
      // inside the window, 8 pt from its sides
      expect(at.card.left).toBeGreaterThanOrEqual(8 - 0.5);
      expect(at.card.right).toBeLessThanOrEqual(393 - 8 + 0.5);
      if (kind === 'chat') {
        // the card would have reached under the header: it opens under the button instead
        expect(at.button.top - at.card.height).toBeLessThan(header.y + header.height);
        expect(at.below, `the card opens under the button? ${JSON.stringify(at)}`).toBe(true);
        expect(at.card.top).toBeGreaterThanOrEqual(at.button.bottom);
      } else {
        expect(at.below, `the card stands over the button? ${JSON.stringify(at)}`).toBe(false);
        expect(at.card.bottom).toBeLessThanOrEqual(at.button.top);
      }
    });
  }
}
