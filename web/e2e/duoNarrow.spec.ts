// SPDX-License-Identifier: AGPL-3.0-only
import { expect, test, type Page } from '@playwright/test';

import { IPAD_SIDE, measure, near, NONE, open, ownerScreen, settled, type Insets } from './duoShell';
import { ownNetwork } from './network';

/**
 * A window under 600 pt has the phone's layout, whatever it is a window of (docs/specs/app-frame.md, FRAME-OFF-01): the tool alone
 * with no guide, the bar at the foot of the first screen, sheets from the bottom. The wide layout starts at 600 pt. The phone's
 * rules used to end at 560 pt, and a window of 561 to 599 pt (an iPad's window beside another app, a narrow window of the Mac app)
 * had neither layout: the guide stood under the tool, the first screen had no bar and scrolled as a page, Share was a dropdown and
 * Settings a card in the middle. The sizes are set here: one project is enough.
 */
test.beforeEach(() => {
  test.skip(test.info().project.name !== 'tablet', 'one project drives the sizes itself');
});

// A network of the test's own (network.ts): the list of devices nearby holds this test's alone
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders(ownNetwork());
});

interface Shell {
  readonly platform: 'ios' | 'ipados' | 'macos';
  readonly width: number;
  readonly height: number;
  readonly insets: Insets;
}

/** The last widths of the phone's layout, in an iPad's window with no strip beside it and in the Mac's window. */
const NARROW: readonly Shell[] = [
  { platform: 'ipados', width: 561, height: 744, insets: IPAD_SIDE.insets },
  { platform: 'ipados', width: 580, height: 1000, insets: IPAD_SIDE.insets },
  { platform: 'ipados', width: 599, height: 744, insets: IPAD_SIDE.insets },
  { platform: 'macos', width: 561, height: 760, insets: NONE },
  { platform: 'macos', width: 580, height: 760, insets: NONE },
  { platform: 'macos', width: 599, height: 760, insets: NONE },
];

interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
}

/** The first screen's parts that tell the phone's layout from the wide one. */
async function firstScreen(page: Page): Promise<{ bar: (Box & { position: string }) | null; tabs: { id: string; box: Box }[]; guide: boolean; code: Box | null; line: Box | null; window: { width: number; height: number } }> {
  return page.evaluate(() => {
    const box = (el: Element | null): Box | null => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return r.width === 0 && r.height === 0 ? null : { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    };
    const foot = document.querySelector('[class*="_appFoot_"]');
    const bar = box(foot);
    const guide = document.querySelector('[class*="_appCard_"] > [class*="_guide_"]');
    return {
      bar: bar && foot ? { ...bar, position: getComputedStyle(foot).position } : null,
      tabs: ['app-scan-row', 'app-shared-row', 'app-settings-row', 'app-how-row'].flatMap((id) => {
        const tab = box(document.querySelector(`[data-testid="${id}"]`));
        return tab ? [{ id, box: tab }] : [];
      }),
      guide: guide !== null && getComputedStyle(guide).display !== 'none',
      code: box(document.querySelector('[data-testid="go-connect"]')),
      line: box(document.querySelector('[data-testid="shared-line"]')),
      window: { width: window.innerWidth, height: window.innerHeight },
    };
  });
}

for (const dir of ['ltr', 'rtl'] as const) {
  test(`a window of 561 to 599 pt has the phone's first screen: the bar at its foot, no guide, nothing scrolls (${dir})`, async ({ page }) => {
    // FRAME-OFF-01
    for (const shell of NARROW) {
      const label = `${shell.platform} ${String(shell.width)} x ${String(shell.height)}`;
      await open(page, shell, '/', { dir, shared: true });
      await settled(page);
      await expect(page.locator('html'), label).not.toHaveAttribute('data-frame', '');
      // the bar: a plate over the foot of the screen with the phone's tabs, each a finger wide and tall, inside it. Scan opens the
      // shell's camera sheet, which the Mac's shell has not: its bar starts with Shared
      await expect(page.getByTestId('app-shared-row'), label).toBeVisible();
      const at = await firstScreen(page);
      expect(at.bar, `${label}: the bar`).not.toBeNull();
      if (!at.bar) continue;
      expect(at.bar.position, label).toBe('fixed');
      expect(at.bar.left, label).toBeGreaterThanOrEqual(8);
      expect(at.window.width - at.bar.right, label).toBeGreaterThanOrEqual(8);
      expect(at.window.height - at.bar.bottom, label).toBeGreaterThanOrEqual(8);
      expect(at.tabs.map((tab) => tab.id), label).toEqual(shell.platform === 'macos' ? ['app-shared-row', 'app-settings-row', 'app-how-row'] : ['app-scan-row', 'app-shared-row', 'app-settings-row', 'app-how-row']);
      for (const { box: tab } of at.tabs) {
        expect(tab.width, label).toBeGreaterThanOrEqual(44);
        expect(tab.height, label).toBeGreaterThanOrEqual(44);
        expect(tab.left, label).toBeGreaterThanOrEqual(at.bar.left);
        expect(tab.right, label).toBeLessThanOrEqual(at.bar.right + 0.5);
        expect(Math.abs(tab.width - (at.tabs[0]?.box.width ?? 0)), `${label}: tabs of one width`).toBeLessThanOrEqual(1);
      }
      // in reading order, from the side the language starts on
      for (let i = 1; i < at.tabs.length; i += 1) {
        const before = at.tabs[i - 1]?.box.left ?? 0;
        const here = at.tabs[i]?.box.left ?? 0;
        expect(dir === 'rtl' ? here < before : here > before, `${label}: the tabs' order`).toBe(true);
      }
      // the tool alone: the steps are not shown
      expect(at.guide, `${label}: the guide`).toBe(false);
      // what was shared is behind the bar's tab, so the line under the plate is not shown twice (SHARED-LINE-02);
      // "Have a code?" is a finger tall, above the bar
      expect(at.line, `${label}: the "Shared" line`).toBeNull();
      expect(at.code, `${label}: "Have a code?"`).not.toBeNull();
      if (at.code) {
        expect(at.code.height, label).toBeGreaterThanOrEqual(44);
        expect(at.code.bottom, label).toBeLessThanOrEqual(at.bar.top + 0.5);
      }
      // nothing scrolls as a page, down or sideways
      const g = await measure(page);
      expect(g.page.overflowX, `${label}: sideways`).toBeLessThanOrEqual(0);
      expect(g.page.overflowY, `${label}: the page`).toBeLessThanOrEqual(0);
      expect(await page.locator('#root').evaluate((el) => el.scrollHeight - el.clientHeight), `${label}: the screen`).toBeLessThanOrEqual(0);
    }
  });
}

test("a window of 561 to 599 pt keeps the bar on the Shared page, with Shared marked and the page's card above it", async ({ page }) => {
  // FRAME-OFF-01 with SHARED-TAB-02 (docs/specs/shared.md): the bar of a narrow window is the phone's bar, so it stays on the page
  // of its Shared tab as the iPhone's does; the Mac's has no Scan there either (FRAME-OFF-02)
  for (const shell of NARROW) {
    const label = `${shell.platform} ${String(shell.width)} x ${String(shell.height)}`;
    await open(page, shell, '/shared');
    await settled(page);
    const card = page.getByTestId('shared-card');
    await expect(card, label).toBeVisible();
    await expect(page.getByTestId('app-shared-row'), label).toHaveAttribute('aria-current', 'page');
    const at = await firstScreen(page);
    expect(at.bar, `${label}: the bar`).not.toBeNull();
    if (!at.bar) continue;
    expect(at.bar.position, label).toBe('fixed');
    expect(at.window.height - at.bar.bottom, label).toBeGreaterThanOrEqual(8);
    expect(at.tabs.map((tab) => tab.id), label).toEqual(shell.platform === 'macos' ? ['app-shared-row', 'app-settings-row', 'app-how-row'] : ['app-scan-row', 'app-shared-row', 'app-settings-row', 'app-how-row']);
    // the page's card ends above the bar, never under it
    const box = await card.boundingBox();
    expect(box, `${label}: the card`).not.toBeNull();
    expect((box?.y ?? 0) + (box?.height ?? 0), `${label}: the card above the bar`).toBeLessThanOrEqual(at.bar.top + 0.5);
    // the tool alone, and nothing scrolls as a page, down or sideways
    expect(at.guide, `${label}: the guide`).toBe(false);
    const g = await measure(page);
    expect(g.page.overflowX, `${label}: sideways`).toBeLessThanOrEqual(0);
    expect(g.page.overflowY, `${label}: the page`).toBeLessThanOrEqual(0);
    // a tool's own screen has no bar in these windows, as on the iPhone
    await page.goto('/?do=password');
    await settled(page);
    await expect(page.getByTestId('app-shared-row'), label).toBeHidden();
    expect((await firstScreen(page)).bar, `${label}: a tool's screen`).toBeNull();
  }
});

/** A sheet from the bottom: over the whole width of the window, down to its foot, under the status bar. */
function expectSheet(box: { x: number; y: number; width: number; height: number } | null, shell: { width: number; height: number; insets: Insets }, label: string): void {
  expect(box, label).not.toBeNull();
  if (!box) return;
  expect(Math.abs(box.x), label).toBeLessThanOrEqual(0.75);
  expect(Math.abs(box.x + box.width - shell.width), label).toBeLessThanOrEqual(0.75);
  expect(Math.abs(box.y + box.height - shell.height), label).toBeLessThanOrEqual(1);
  expect(box.y, label).toBeGreaterThanOrEqual(shell.insets.top);
}

/** The ways to share lie inside the open Share window. */
async function expectTabsInside(page: Page, label: string): Promise<void> {
  const at = await page.evaluate(() => {
    const panel = (document.querySelector('[data-testid="share-popover"]') as Element).getBoundingClientRect();
    return { left: panel.left, right: panel.right, tabs: [...document.querySelectorAll('[data-testid="share-popover"] [role="tab"]')].map((tab) => tab.getBoundingClientRect()).map((r) => ({ left: r.left, right: r.right })) };
  });
  expect(at.tabs.length, label).toBeGreaterThanOrEqual(3);
  for (const tab of at.tabs) {
    expect(tab.left, label).toBeGreaterThanOrEqual(at.left - 0.5);
    expect(tab.right, label).toBeLessThanOrEqual(at.right + 0.5);
  }
}

for (const dir of ['ltr', 'rtl'] as const) {
  test(`a window of 561 to 599 pt has the phone's sheets: Settings and Share come up from the bottom, the expiry options span the form (${dir})`, async ({ page }) => {
    // FRAME-OFF-01
    // four windows, each opening Settings, the expiry options and Share after a new bridge: on the pipeline this runs past a minute
    test.setTimeout(120_000);
    // the first and the last width of each window
    for (const shell of NARROW.filter((narrow) => narrow.width !== 580)) {
      const label = `${shell.platform} ${String(shell.width)} x ${String(shell.height)}`;
      await open(page, shell, '/', { dir });
      await settled(page);
      await page.getByTestId('app-settings-row').click();
      const settings = page.locator('form[class*="_settings_"]');
      await expect(settings, label).toBeVisible();
      // the sheet slides up for 0.35 s
      await page.waitForTimeout(600);
      expectSheet(await settings.boundingBox(), shell, `${label}: Settings`);
      // the grabber of an iOS sheet: the iPad's, as its form sheet has one from 600 pt; the Mac's window has none
      expect(await settings.evaluate((el) => getComputedStyle(el, '::before').content !== 'none'), `${label}: the grabber`).toBe(shell.platform === 'ipados');
      // Done spans the sheet, a finger tall
      const done = await settings.locator('button[type="submit"]').boundingBox();
      const sheet = await settings.boundingBox();
      expect(done, label).not.toBeNull();
      if (done && sheet) {
        expect(done.height, label).toBeGreaterThanOrEqual(44);
        expect(done.width, label).toBeGreaterThanOrEqual(sheet.width - 60);
      }
      await page.keyboard.press('Escape');
      await expect(settings, label).toBeHidden();

      // a tool: the expiry button has a line of its own under Create, and its options span the form (FRAME-SHEET-05)
      await page.goto('/?do=password');
      await settled(page);
      await page.getByTestId('options').click();
      const options = page.getByTestId('options-panel');
      await expect(options, label).toBeVisible();
      await page.waitForTimeout(300);
      const fit = await page.evaluate(() => {
        const sides = (id: string): { left: number; right: number; top: number; bottom: number } => {
          const r = (document.querySelector(`[data-testid="${id}"]`) as Element).getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        };
        return { panel: sides('options-panel'), button: sides('options'), create: sides('create'), position: getComputedStyle(document.querySelector('[data-testid="options-panel"]') as Element).position };
      });
      expect(fit.position, label).toBe('absolute');
      expect(fit.button.top, `${label}: the expiry button under Create`).toBeGreaterThanOrEqual(fit.create.bottom);
      expect(Math.abs(fit.panel.left - fit.button.left), label).toBeLessThanOrEqual(1);
      expect(Math.abs(fit.panel.right - fit.button.right), label).toBeLessThanOrEqual(1);
      expect(fit.panel.left, label).toBeGreaterThanOrEqual(8);
      expect(fit.panel.right, label).toBeLessThanOrEqual(shell.width - 8);
      await page.keyboard.press('Escape');
      await expect(options, label).toBeHidden();

      // Share on the owner's screen: a sheet over a dimmed screen, a window of its own
      await ownerScreen(page);
      await page.getByTestId('share').click();
      const share = page.getByTestId('share-popover');
      await expect(share, label).toBeVisible();
      await page.waitForTimeout(600);
      expect(await share.evaluate((el) => getComputedStyle(el).position), label).toBe('fixed');
      await expect(share, label).toHaveAttribute('aria-modal', 'true');
      expectSheet(await share.boundingBox(), shell, `${label}: Share`);
      await expectTabsInside(page, label);
      await share.getByRole('button', { name: /close|إغلاق/i }).click();
      await expect(share, label).toBeHidden();
      // nothing has made the page scroll sideways on the way
      expect((await measure(page)).page.overflowX, `${label}: sideways`).toBeLessThanOrEqual(0);
    }
  });

  test(`the website up to 599 px has the phone's layout, and the wide one from 600 px: Share is a sheet, then a dropdown (${dir})`, async ({ page }) => {
    // FRAME-OFF-01 on the website: one width where the layout changes, for the page and for its windows alike
    await page.addInitScript((locale) => {
      try {
        window.localStorage.setItem('bridge.locale', locale);
      } catch {
        // storage blocked: the language stays the browser's
      }
    }, dir === 'rtl' ? 'ar' : 'en');
    await page.setViewportSize({ width: 599, height: 800 });
    await page.goto('/?do=password');
    await expect(page.locator('html')).toHaveAttribute('dir', dir);
    await expect(page.locator('html')).not.toHaveAttribute('data-app');
    // the expiry options span the form under the button, which has a line of its own under Create
    for (const width of [561, 580, 599]) {
      await page.setViewportSize({ width, height: 800 });
      await page.getByTestId('options').click();
      const options = page.getByTestId('options-panel');
      await expect(options).toBeVisible();
      await page.waitForTimeout(300);
      const fit = await page.evaluate(() => {
        const sides = (id: string): { left: number; right: number; top: number; bottom: number } => {
          const r = (document.querySelector(`[data-testid="${id}"]`) as Element).getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        };
        return { panel: sides('options-panel'), button: sides('options'), create: sides('create') };
      });
      expect(fit.button.top, `${String(width)} px: the expiry button under Create`).toBeGreaterThanOrEqual(fit.create.bottom);
      expect(Math.abs(fit.panel.left - fit.button.left), `${String(width)} px`).toBeLessThanOrEqual(1);
      expect(Math.abs(fit.panel.right - fit.button.right), `${String(width)} px`).toBeLessThanOrEqual(1);
      await page.keyboard.press('Escape');
      await expect(options).toBeHidden();
    }
    await ownerScreen(page);
    const share = page.getByTestId('share-popover');
    for (const width of [561, 580, 599]) {
      const label = `the website, ${String(width)} px`;
      await page.setViewportSize({ width, height: 800 });
      await page.getByTestId('share').click();
      await expect(share, label).toBeVisible();
      await page.waitForTimeout(600);
      expect(await share.evaluate((el) => getComputedStyle(el).position), label).toBe('fixed');
      await expect(share, label).toHaveAttribute('aria-modal', 'true');
      expectSheet(await share.boundingBox(), { width, height: 800, insets: NONE }, label);
      await expectTabsInside(page, label);
      // the main Share button of a phone: as wide as the secret's plate over it
      const main = await page.evaluate(() => {
        const sides = (id: string): { left: number; right: number } => {
          const r = (document.querySelector(`[data-testid="${id}"]`) as Element).getBoundingClientRect();
          return { left: r.left, right: r.right };
        };
        return { share: sides('share'), item: sides('message') };
      });
      near(main.share.left, main.item.left);
      near(main.share.right, main.item.right);
      await share.getByRole('button', { name: /close|إغلاق/i }).click();
      await expect(share, label).toBeHidden();
    }
    // one point wider, the wide layout: a dropdown under its button, not a window of its own
    await page.setViewportSize({ width: 600, height: 800 });
    await page.getByTestId('share').click();
    await expect(share).toBeVisible();
    await page.waitForTimeout(300);
    expect(await share.evaluate((el) => getComputedStyle(el).position)).toBe('absolute');
    await expect(share).not.toHaveAttribute('aria-modal');
    const at = await share.boundingBox();
    expect(at).not.toBeNull();
    if (at) {
      expect(at.x).toBeGreaterThanOrEqual(0);
      expect(at.x + at.width).toBeLessThanOrEqual(600);
    }
  });
}
