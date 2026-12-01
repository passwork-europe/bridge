// SPDX-License-Identifier: AGPL-3.0-only
import { expect, test } from '@playwright/test';
import { CAPSULE_ACROSS, CAPSULE_GAP, CAPSULE_LONG, expected, FRAME, INNER, INNER_STANDING, measure, near, NONE, open, OUTER, OUTER_LEFT, OUTER_RIGHT, PHONE_SIDE, POSES, settled } from './duoShell';
import { ownNetwork } from './network';

/**
 * The framed app (docs/specs/app-frame.md), the frame, the rail, the capsules and the first sheets. The poses and the shell's helpers are in duoShell.ts. The framed app's tests are in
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
  for (const p of POSES) {
    test(`${p.name} (${String(p.width)} x ${String(p.height)} pt, ${dir}): the app stands in a frame, the rail ${p.bar === null ? (p.width <= p.height ? 'lies under it' : 'stands beside it') : `stands in the system's strip on the ${p.bar}`}, nothing scrolls as a page`, async ({ page }) => {
      await open(page, p, '/', { dir });
      await expect(page.getByTestId('app-rail')).toBeVisible();
      await settled(page);
      const g = await measure(page);
      const want = expected(p, dir);

      // FRAME-DET-01, FRAME-DET-02: the marks
      expect(g.marks.frame, `marks ${JSON.stringify(g.marks)}`).toBe(true);
      expect(g.marks.bar).toBe(p.bar);

      // FRAME-FRM-01…04: the frame is a card with a border, round corners and a shadow, exactly where the screen leaves room
      expect(g.frame).not.toBeNull();
      if (!g.frame || !g.rail) return;
      near(g.frame.left, want.frame.left);
      near(g.frame.top, want.frame.top);
      near(g.frame.right, want.frame.right);
      near(g.frame.bottom, want.frame.bottom);
      const look = await page.evaluate(() => {
        const style = getComputedStyle(document.querySelector('[class*="_appCard_"]') as Element);
        return { border: style.borderTopWidth, radius: style.borderTopLeftRadius, shadow: style.boxShadow, overflow: style.overflow };
      });
      expect(look.border).toBe('2px');
      expect(look.radius).toBe('25px');
      expect(look.shadow).not.toBe('none');
      expect(look.overflow).toBe('hidden');
      // inside the screen and out of every inset
      expect(g.frame.left).toBeGreaterThanOrEqual(Math.max(16, p.insets.left) - 0.5);
      expect(g.frame.right).toBeLessThanOrEqual(p.width - Math.max(16, p.insets.right) + 0.5);
      expect(g.frame.top).toBeGreaterThanOrEqual(Math.max(12, p.insets.top) - 0.5);
      expect(g.frame.bottom).toBeLessThanOrEqual(p.height - 16 + 0.5);

      // FRAME-FRM-05: the app is one screen
      expect(g.page.overflowX).toBeLessThanOrEqual(0);
      expect(g.page.overflowY).toBeLessThanOrEqual(0);
      expect(g.page.mainOverflow).toBeLessThanOrEqual(0);

      // FRAME-RAIL-01: six buttons of 44 pt in two capsules of three
      expect(g.buttons).toHaveLength(6);
      expect(g.groups).toHaveLength(2);
      for (const b of g.buttons) {
        near(b.width, 44);
        near(b.height, 44);
      }
      const [first, second] = g.groups;
      if (!first || !second) return;
      for (const capsule of g.groups) {
        near(want.row ? capsule.height : capsule.width, CAPSULE_ACROSS);
        near(want.row ? capsule.width : capsule.height, CAPSULE_LONG);
      }
      near(want.row ? Math.abs(second.left - first.left) - CAPSULE_LONG : Math.abs(second.top - first.top) - CAPSULE_LONG, CAPSULE_GAP);
      // FRAME-RAIL-02…07: where the rail stands
      near(g.rail.left, want.rail.left);
      near(g.rail.top, want.rail.top);
      near(g.rail.right, want.rail.right);
      near(g.rail.bottom, want.rail.bottom);
      if (want.row) {
        expect(new Set(g.buttons.map((b) => Math.round(b.top))).size).toBe(1);
        expect(g.rail.top).toBeGreaterThanOrEqual(g.frame.bottom + 8);
      } else {
        expect(new Set(g.buttons.map((b) => Math.round(b.left))).size).toBe(1);
        // beside the frame, never over it
        if (g.rail.left > g.frame.left) expect(g.rail.left).toBeGreaterThanOrEqual(g.frame.right + 8);
        else expect(g.rail.right).toBeLessThanOrEqual(g.frame.left - 8);
      }
      // FRAME-RAIL-03: never in the last 16 pt of the screen, whatever the inset there
      expect(g.rail.bottom).toBeLessThanOrEqual(p.height - 16 + 0.5);
      if (p.bar !== null) {
        // inside the strip, on the system's axis, clear of what the system keeps in it
        const centre = (g.rail.left + g.rail.right) / 2;
        near(p.bar === 'right' ? p.width - centre : centre, 48);
        if (p.bar === 'right') expect(g.rail.left).toBeGreaterThanOrEqual(p.width - p.insets.right);
        else expect(g.rail.right).toBeLessThanOrEqual(p.insets.left);
        if (p.stripTop !== undefined) expect(g.rail.top).toBeGreaterThanOrEqual(p.stripTop + 8);
        if (p.stripFoot !== undefined) expect(g.rail.bottom).toBeLessThanOrEqual(p.height - p.stripFoot - 8);
      }

      // FRAME-RAIL-08: the bar and the Settings row of the phone are not shown beside the rail
      await expect(page.getByTestId('app-settings-row')).toBeHidden();
      await expect(page.getByTestId('app-scan-row')).toBeHidden();
    });
  }
}

for (const dir of ['ltr', 'rtl'] as const) {
  test(`the rail's order follows the language where no hardware holds it (${dir})`, async ({ page }) => {
    // FRAME-RAIL-06: lying under the frame, the first capsule is at the start of the line
    await open(page, INNER_STANDING, '/', { dir });
    await settled(page);
    const xs = await page.evaluate(() => ['rail-password', 'rail-chat', 'rail-receive', 'rail-scan', 'rail-settings', 'rail-how'].map((id) => document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect().left ?? -1));
    const sorted = [...xs].sort((a, b) => a - b);
    expect(xs).toEqual(dir === 'ltr' ? sorted : [...sorted].reverse());
  });

  test(`the guide and the tool stand side by side in the frame, mirrored in a right-to-left language (${dir})`, async ({ page }) => {
    // FRAME-PANE-01
    await open(page, INNER, '/?do=password', { dir });
    await settled(page);
    const panes = await page.evaluate(() => {
      const rect = (selector: string): { left: number; right: number; top: number; bottom: number } | null => {
        const r = document.querySelector(selector)?.getBoundingClientRect();
        return r ? { left: r.left, right: r.right, top: r.top, bottom: r.bottom } : null;
      };
      return { frame: rect('[class*="_appCard_"]'), guide: rect('[class*="_appCard_"] > [class*="_guide_"]'), main: rect('[class*="_appCard_"] > [class*="_appMain_"]') };
    });
    expect(panes.guide).not.toBeNull();
    expect(panes.main).not.toBeNull();
    if (!panes.frame || !panes.guide || !panes.main) return;
    expect(Math.abs(panes.guide.top - panes.main.top)).toBeLessThanOrEqual(1);
    if (dir === 'ltr') expect(panes.guide.right).toBeLessThanOrEqual(panes.main.left + 1);
    else expect(panes.guide.left).toBeGreaterThanOrEqual(panes.main.right - 1);
    for (const pane of [panes.guide, panes.main]) {
      expect(pane.left).toBeGreaterThanOrEqual(panes.frame.left - 0.5);
      expect(pane.right).toBeLessThanOrEqual(panes.frame.right + 0.5);
      expect(pane.bottom).toBeLessThanOrEqual(panes.frame.bottom + 0.5);
    }
  });
}

test('the frame keeps its place and size on every screen of the app', async ({ page }) => {
  // FRAME-FRM-06
  await open(page, OUTER, '/');
  await settled(page);
  const home = await measure(page);
  for (const path of ['/?do=password', '/?do=chat', '/?do=receive', '/connect', '/b/nothing#bad', '/no-such-page']) {
    await page.goto(path);
    await settled(page);
    const frame = await page.evaluate((selector) => {
      const r = (document.querySelector(selector) as Element).getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    }, FRAME);
    expect(home.frame, path).not.toBeNull();
    if (!home.frame) return;
    near(frame.left, home.frame.left);
    near(frame.top, home.frame.top);
    near(frame.right, home.frame.right);
    near(frame.bottom, home.frame.bottom);
    const scroll = await measure(page);
    expect(scroll.page.overflowY, path).toBeLessThanOrEqual(0);
    expect(scroll.page.mainOverflow, path).toBeLessThanOrEqual(0);
  }
});

test('a screen taller than the frame scrolls inside the frame, and the page stays still', async ({ page }) => {
  // FRAME-PANE-03: a phone on its side is too low for a QR code with its words and "Done". (The first screen was the one too tall there,
  // until it learned to give up what it can do without: FRAME-FIT-01, duoFit.spec.ts)
  await open(page, PHONE_SIDE, '/?do=password');
  await page.locator('textarea').first().fill('a secret for the frame');
  await page.getByTestId('create').click();
  await expect(page.getByTestId('share-overlay')).toBeVisible({ timeout: 15_000 });
  await page.getByRole('tab', { name: 'QR code' }).click();
  await expect(page.locator('#share-panel-qr img')).toBeVisible();
  await settled(page);
  const before = await measure(page);
  const pane = page.locator('[class*="_appCard_"] > [class*="_appMain_"]');
  const room = await pane.evaluate((el) => ({ scroll: el.scrollHeight, client: el.clientHeight, overflow: getComputedStyle(el).overflowY }));
  expect(room.overflow).toBe('auto');
  expect(room.scroll).toBeGreaterThan(room.client);
  await pane.evaluate((el) => {
    el.scrollTop = 60;
  });
  expect(await pane.evaluate((el) => el.scrollTop)).toBe(60);
  const after = await measure(page);
  expect(after.frame).toEqual(before.frame);
  expect(after.page.overflowY).toBeLessThanOrEqual(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('the first screen fits the outer display on its side without scrolling, and "Create bridge" and the expiry stand on one line', async ({ page }) => {
  for (const p of [OUTER_LEFT, OUTER_RIGHT]) {
    // FRAME-PANE-04
    await open(page, p, '/');
    await settled(page);
    const pane = page.locator('[class*="_appCard_"] > [class*="_appMain_"]');
    const room = await pane.evaluate((el) => el.scrollHeight - el.clientHeight);
    expect(room, p.name).toBeLessThanOrEqual(0);
    // FRAME-PANE-05
    await page.goto('/?do=password');
    await expect(page.getByTestId('create')).toBeVisible();
    await settled(page);
    const row = await page.evaluate(() => {
      const button = document.querySelector('[data-testid="create"]')?.getBoundingClientRect();
      const pill = document.querySelector('[data-testid="options"]')?.getBoundingClientRect();
      const frame = document.querySelector('[class*="_appCard_"]')?.getBoundingClientRect();
      return button && pill && frame ? { dy: Math.abs(button.top + button.height / 2 - (pill.top + pill.height / 2)), apart: Math.abs(button.left - pill.left), inside: pill.right <= frame.right && pill.left >= frame.left && button.left >= frame.left && button.right <= frame.right } : null;
    });
    expect(row, p.name).not.toBeNull();
    expect(row?.dy).toBeLessThanOrEqual(2);
    expect(row?.apart).toBeGreaterThan(50);
    expect(row?.inside, `the row lies inside the frame? ${JSON.stringify(row)}`).toBe(true);
  }
});

test('the step guide shows where the frame has room for it and steps out of a low window', async ({ page }) => {
  // FRAME-PANE-02
  await open(page, INNER, '/?do=password');
  await settled(page);
  await expect(page.locator('[class*="_appCard_"] > [class*="_guide_"]')).toBeVisible();
  await page.setViewportSize({ width: OUTER_LEFT.width, height: OUTER_LEFT.height });
  await expect(page.locator('[class*="_appCard_"] > [class*="_guide_"]')).toBeHidden();
  const tool = await page.evaluate(() => {
    const main = document.querySelector('[class*="_appCard_"] > [class*="_appMain_"]')?.getBoundingClientRect();
    const frame = document.querySelector('[class*="_appCard_"]')?.getBoundingClientRect();
    return main && frame ? frame.width - main.width : -1;
  });
  // the tool has the whole frame (less its border)
  expect(tool).toBeLessThanOrEqual(4.5);
  expect(tool).toBeGreaterThanOrEqual(0);
});

test('the rail takes you to the tools, marks the open one, and opens Settings and "Why it is safe"', async ({ page }) => {
  // FRAME-RAIL-09
  await open(page, OUTER, '/');
  await page.getByTestId('rail-chat').click();
  await expect(page).toHaveURL(/do=chat/);
  await expect(page.getByTestId('rail-chat')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('rail-password')).not.toHaveAttribute('aria-current', 'page');
  await page.getByTestId('rail-password').click();
  await expect(page).toHaveURL(/do=password/);
  await page.getByTestId('rail-receive').click();
  await expect(page).toHaveURL(/do=receive/);
  await page.getByTestId('rail-settings').click();
  await expect(page.getByTestId('settings-dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('settings-dialog')).toBeHidden();
  await page.getByTestId('rail-how').click();
  await expect(page.getByTestId('how-dialog')).toBeVisible();
});

for (const theme of ['light', 'dark'] as const) {
  test(`the capsules are glass over the page, and the open tool is marked (${theme})`, async ({ page }) => {
    // FRAME-RAIL-10
    await open(page, OUTER, '/?do=password', { theme });
    await settled(page);
    const look = await page.evaluate(() => {
      const group = getComputedStyle(document.querySelector('[class*="_appRailGroup_"]') as Element);
      const current = getComputedStyle(document.querySelector('[data-testid="rail-password"]') as Element);
      const other = getComputedStyle(document.querySelector('[data-testid="rail-chat"]') as Element);
      return { blur: group.backdropFilter || group.getPropertyValue('-webkit-backdrop-filter'), bg: group.backgroundColor, radius: group.borderTopLeftRadius, current: current.backgroundColor, other: other.backgroundColor, currentInk: current.color, otherInk: other.color };
    });
    expect(look.blur).toContain('blur');
    expect(look.bg).toMatch(/rgba\(/);
    expect(look.radius).toBe('24px');
    expect(look.current).not.toBe(look.other);
    expect(look.currentInk).not.toBe(look.otherInk);
  });
}

test('a phone keeps its own layout: no frame, no rail, the bar at the foot', async ({ page }) => {
  // FRAME-OFF-01
  await open(page, { platform: 'ios', width: 393, height: 852, insets: { top: 59, right: 0, bottom: 34, left: 0 } }, '/');
  await expect(page.getByTestId('app-scan-row')).toBeVisible();
  await expect(page.getByTestId('app-settings-row')).toBeVisible();
  await expect(page.getByTestId('app-how-row')).toBeVisible();
  await expect(page.getByTestId('app-rail')).toBeHidden();
  const marks = await page.evaluate(() => ({ frame: document.documentElement.hasAttribute('data-frame'), bar: document.documentElement.getAttribute('data-bar') }));
  expect(marks).toEqual({ frame: false, bar: null });
});

test('the frame comes and goes with the window: a phone turned on its side gets it, and loses it standing again', async ({ page }) => {
  // FRAME-DET-03
  await open(page, { platform: 'ios', width: 393, height: 852, insets: NONE }, '/');
  await expect(page.locator('html')).not.toHaveAttribute('data-frame', '');
  await page.setViewportSize({ width: 852, height: 393 });
  await expect(page.locator('html')).toHaveAttribute('data-frame', '');
  await expect(page.getByTestId('app-rail')).toBeVisible();
  await page.setViewportSize({ width: 393, height: 852 });
  await expect(page.locator('html')).not.toHaveAttribute('data-frame', '');
  await expect(page.getByTestId('app-rail')).toBeHidden();
});

test('the strip changes sides with no change of the window: the marks, the frame and the rail follow the insets alone', async ({ page }) => {
  // FRAME-DET-03: nothing resizes the window here, so only the watched probe can tell
  const client = await open(page, OUTER_RIGHT, '/');
  await expect(page.locator('html')).toHaveAttribute('data-bar', 'right');
  await client.send('Emulation.setSafeAreaInsetsOverride', { insets: OUTER_LEFT.insets });
  await expect(page.locator('html')).toHaveAttribute('data-bar', 'left');
  await settled(page);
  const turned = await measure(page);
  const want = expected(OUTER_LEFT, 'ltr');
  expect(turned.frame).not.toBeNull();
  expect(turned.rail).not.toBeNull();
  if (!turned.frame || !turned.rail) return;
  near(turned.frame.left, want.frame.left);
  near(turned.frame.right, want.frame.right);
  near(turned.rail.left, want.rail.left);
  near(turned.rail.bottom, want.rail.bottom);
  // the strip goes: a window of 678 pt keeps its frame by its width, and the rail takes its gutter at the end of the page
  await client.send('Emulation.setSafeAreaInsetsOverride', { insets: NONE });
  await expect.poll(async () => page.evaluate(() => document.documentElement.getAttribute('data-bar'))).toBeNull();
  await expect(page.locator('html')).toHaveAttribute('data-frame', '');
  await settled(page);
  const plain = await measure(page);
  expect(plain.frame).not.toBeNull();
  expect(plain.rail).not.toBeNull();
  if (!plain.frame || !plain.rail) return;
  near(plain.frame.left, 16);
  near(plain.frame.right, 678 - 16 - 48 - 16);
  near(plain.rail.right, 678 - 16);
  near(plain.rail.bottom, 466 - 16);
});

test('a window of a phone\'s width is framed only while the system keeps its strip there', async ({ page }) => {
  // FRAME-DET-01, FRAME-DET-03: at 466 pt the strip alone gives the frame; without it the app is a phone again
  const client = await open(page, OUTER, '/');
  await expect(page.locator('html')).toHaveAttribute('data-frame', '');
  await expect(page.getByTestId('app-rail')).toBeVisible();
  await client.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 59, right: 0, bottom: 34, left: 0 } });
  await expect(page.locator('html')).not.toHaveAttribute('data-frame', '');
  await expect(page.getByTestId('app-rail')).toBeHidden();
  await expect(page.getByTestId('app-settings-row')).toBeVisible();
  await client.send('Emulation.setSafeAreaInsetsOverride', { insets: OUTER.insets });
  await expect(page.locator('html')).toHaveAttribute('data-bar', 'right');
  await expect(page.getByTestId('app-rail')).toBeVisible();
  await expect(page.getByTestId('app-settings-row')).toBeHidden();
});

test('the Mac app has no frame mark and no rail, and the pane\'s mark is its only one', async ({ page }) => {
  // FRAME-OFF-02, FRAME-DET-05
  const marks = async (): Promise<{ frame: boolean; bar: string | null; rail: boolean; pane: string | null }> =>
    page.evaluate(() => ({ frame: document.documentElement.hasAttribute('data-frame'), bar: document.documentElement.getAttribute('data-bar'), rail: document.querySelector('[data-testid="app-rail"]') !== null, pane: document.documentElement.getAttribute('data-pane') }));
  await open(page, { platform: 'macos', width: 1100, height: 720, insets: NONE }, '/');
  await expect(page.getByTestId('home-card')).toBeVisible();
  expect(await marks()).toEqual({ frame: false, bar: null, rail: false, pane: null });
  // a window made narrow: the pane beside the guide is as wide as a phone's screen, and the window says so
  await page.setViewportSize({ width: 640, height: 720 });
  await expect(page.locator('html')).toHaveAttribute('data-pane', 'compact');
  expect(await marks()).toEqual({ frame: false, bar: null, rail: false, pane: 'compact' });
  await page.setViewportSize({ width: 702, height: 720 });
  await expect(page.locator('html')).not.toHaveAttribute('data-pane');
});

test('the website has no mark at any width: no frame, no strip, no pane, no probe', async ({ page }) => {
  // FRAME-OFF-03: 640 and 669 pt are widths where the apps mark a compact pane
  await page.goto('/');
  for (const [width, height] of [[951, 669], [669, 951], [640, 720], [393, 852]] as const) {
    await page.setViewportSize({ width, height });
    await expect(page.getByTestId('home-card')).toBeVisible();
    expect(await page.evaluate(() => ({ frame: document.documentElement.hasAttribute('data-frame'), bar: document.documentElement.getAttribute('data-bar'), pane: document.documentElement.getAttribute('data-pane'), probe: document.querySelector('[data-safe-area-probe]') !== null })), `${String(width)} pt`).toEqual({ frame: false, bar: null, pane: null, probe: false });
  }
});
