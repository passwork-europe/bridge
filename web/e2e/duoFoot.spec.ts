// SPDX-License-Identifier: AGPL-3.0-only
import { expect, test, type Page } from '@playwright/test';
import { type Box, type Dir, INNER, INNER_STANDING, IPAD_SIDE, measure, near, NONE, open, OUTER, OUTER_LEFT, OUTER_RIGHT, settled } from './duoShell';
import { ownNetwork } from './network';

/**
 * The foot of the first screen (docs/specs/shared.md, SHARED-LINE-03): the name this device has nearby, "Have a code?" and "Shared · N",
 * in the framed app, in the Mac's window and on the website. The poses and the shell's helpers are in duoShell.ts.
 */
test.beforeEach(() => {
  test.skip(test.info().project.name !== 'mobile', 'one project drives the sizes itself');
});

// A network of the test's own (network.ts): the name a test asks for is free, and the list of devices nearby holds this test's alone
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders(ownNetwork());
});

/**
 * The foot of the first screen: "Visible nearby as …", "Have a code?" and "Shared · N", the plate over them, and what the pane has left
 * to scroll. `words` is the width the name's words take (its box takes all the room its line has to spare), and `between` is what the
 * styles keep between the name and "Have a code?" and between "Have a code?" and "Shared", together.
 */
async function foot(page: Page): Promise<{ nearby: Box; code: Box; shared: Box; plate: Box; room: number; words: number; between: number }> {
  const got = await page.evaluate(() => {
    const box = (id: string): Box | null => {
      const r = document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect();
      return r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height } : null;
    };
    const pane = document.querySelector('[class*="_appCard_"] > [class*="_appMain_"]');
    const parts = [...(document.querySelector('[data-testid="nearby-badge"]')?.children ?? [])].map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0);
    const gap = (selector: string): number => {
      const el = document.querySelector(selector);
      return el ? Number.parseFloat(getComputedStyle(el).columnGap) || 0 : 0;
    };
    return {
      nearby: box('nearby-badge'),
      code: box('go-connect'),
      shared: box('shared-line'),
      plate: box('tile-receive'),
      room: pane ? pane.scrollHeight - pane.clientHeight : 0,
      words: parts.length > 0 ? Math.max(...parts.map((r) => r.right)) - Math.min(...parts.map((r) => r.left)) : 0,
      between: gap('[class*="_receiveFoot_"]') + gap('[class*="_footLinks_"]'),
    };
  });
  if (!got.nearby || !got.code || !got.shared || !got.plate) throw new Error('the foot of the first screen is not whole');
  return { nearby: got.nearby, code: got.code, shared: got.shared, plate: got.plate, room: got.room, words: got.words, between: got.between };
}

const middle = (b: Box): number => b.top + b.height / 2;

/**
 * The name stands on the line of the links. The foot's lines are 28 pt apart (20 pt of text and 8 pt between), and words of two fonts
 * on one baseline (Arabic beside the name) put their boxes a point or two apart.
 */
const level = (name: Box, link: Box): boolean => Math.abs(middle(name) - middle(link)) <= 10;

for (const dir of ['ltr', 'rtl'] as const) {
  for (const p of [OUTER, INNER_STANDING, INNER]) {
    test(`${p.name}: "Shared" stands at the end of the line of "Have a code?" (${dir})`, async ({ page }) => {
      // SHARED-LINE-03: on the device it stood on a line of its own, pressed against the plate above (the outer display standing), and
      // elsewhere it took the end of whichever line the wrapping left it
      await open(page, p, '/', { dir, shared: true, name: 'Calm Robin' });
      await settled(page);
      await expect(page.getByTestId('nearby-badge')).toBeVisible();
      await expect(page.getByTestId('shared-line')).toBeVisible();
      const at = await foot(page);
      const fromStart = (b: Box): number => (dir === 'rtl' ? at.plate.right - b.right : b.left - at.plate.left);
      const fromEnd = (b: Box): number => (dir === 'rtl' ? b.left - at.plate.left : at.plate.right - b.right);
      // one line for the two links: "Shared" where it ends, 4 pt inside the plate's edge, and "Have a code?" before it
      expect(Math.abs(middle(at.code) - middle(at.shared))).toBeLessThanOrEqual(1);
      near(fromEnd(at.shared), 4);
      expect(fromEnd(at.code) - fromEnd(at.shared) - at.shared.width).toBeGreaterThanOrEqual(11.5);
      // under the plate with air between them
      expect(Math.min(at.code.top, at.shared.top)).toBeGreaterThanOrEqual(at.plate.bottom + 2);
      // what the three need on one line, and what the line has: the plate's width less 4 pt at each edge
      const needs = at.words + at.between + at.code.width + at.shared.width;
      const has = at.plate.width - 8;
      if (p === OUTER) {
        // a phone's layout: this device's name is the notice at the top, "Have a code?" starts the line, and each link is a finger tall
        expect(at.nearby.bottom).toBeLessThanOrEqual(at.plate.top);
        near(fromStart(at.code), 4);
        expect(at.code.height).toBeGreaterThanOrEqual(44);
        expect(at.shared.height).toBeGreaterThanOrEqual(44);
      } else if (level(at.nearby, at.code)) {
        // room for the three on one line, in reading order. English in the page's own font has none on these two displays. Arabic is
        // drawn with the machine's font: in the pipeline's image, with whole pixels, "Have a code?" did not start the line on the inner
        // display on its side
        expect(needs).toBeLessThanOrEqual(has + 0.5);
        expect(fromStart(at.nearby) + at.words).toBeLessThanOrEqual(fromStart(at.code) - 11.5);
      } else {
        // no room for the three on one line: this device's name has the line above, and "Have a code?" starts the links' line
        expect(needs).toBeGreaterThan(has - 0.5);
        near(fromStart(at.code), 4);
        expect(at.nearby.bottom).toBeLessThanOrEqual(Math.min(at.code.top, at.shared.top) + 0.5);
        expect(at.nearby.top).toBeGreaterThanOrEqual(at.plate.bottom);
        // the links are one line of text, 20 pt, so the foot stays two lines tall: 20 + 8 + 20
        expect(Math.max(at.code.bottom, at.shared.bottom) - at.nearby.top).toBeLessThanOrEqual(48.5);
      }
      const frame = (await measure(page)).frame;
      expect(frame).not.toBeNull();
      if (!frame) return;
      for (const link of [at.code, at.shared]) {
        expect(link.left).toBeGreaterThanOrEqual(frame.left);
        expect(link.right).toBeLessThanOrEqual(frame.right);
        expect(link.bottom).toBeLessThanOrEqual(frame.bottom);
      }
      // the line opens the list
      await page.getByTestId('shared-line').click();
      await expect(page.getByTestId('shared-card')).toBeVisible();
    });
  }

  test(`on the outer display on its side one line holds the name, "Have a code?" and "Shared" while they fit, and the first screen fits its frame then (${dir})`, async ({ page }) => {
    // FRAME-PANE-04 with SHARED-LINE-03: the three are 12 pt apart there, not 20, so that one line holds them with the widest name the
    // server gives ("Crimson Dolphin"): 11.7 pt to spare where the letters keep their own widths. A browser that rounds every letter to
    // whole pixels (full font hinting) draws the same words 24 pt wider: the widest names have the line above there, and the screen scrolls
    // by that line
    const names = dir === 'ltr' ? (['Calm Robin', 'Crimson Dolphin', 'Crimson Marten'] as const) : (['Calm Robin', 'Crimson Badger', 'Crimson Beaver'] as const);
    for (const p of [OUTER_LEFT, OUTER_RIGHT]) {
      for (const name of names) {
        const label = `${p.name}, ${name}`;
        await open(page, p, '/', { dir, shared: true, name });
        await settled(page);
        await expect(page.getByTestId('nearby-badge'), label).toContainText(name);
        await expect(page.getByTestId('shared-line'), label).toBeVisible();
        const at = await foot(page);
        const fromStart = (b: Box): number => (dir === 'rtl' ? at.plate.right - b.right : b.left - at.plate.left);
        const fromEnd = (b: Box): number => (dir === 'rtl' ? b.left - at.plate.left : at.plate.right - b.right);
        // 12 pt between the name and "Have a code?" and 12 pt between "Have a code?" and "Shared"
        expect(at.between, label).toBe(24);
        // the two links on one line, "Shared" where it ends
        expect(Math.abs(middle(at.code) - middle(at.shared)), label).toBeLessThanOrEqual(1);
        expect(Math.abs(fromEnd(at.shared) - 4), label).toBeLessThanOrEqual(0.75);
        expect(fromEnd(at.code) - fromEnd(at.shared) - at.shared.width, label).toBeGreaterThanOrEqual(11.5);
        const needs = at.words + at.between + at.code.width + at.shared.width;
        const has = at.plate.width - 8;
        if (level(at.nearby, at.code)) {
          // one line in reading order: the name, the way to type a code, what was shared. The first screen fits its frame
          expect(needs, label).toBeLessThanOrEqual(has + 0.5);
          expect(fromStart(at.nearby) + at.words, label).toBeLessThanOrEqual(fromStart(at.code) - 11.5);
          expect(at.room, label).toBeLessThanOrEqual(0);
        } else {
          // the name has the line above only where the three are wider than the line; the screen is that line taller than its frame: 20 + 8
          expect(needs, label).toBeGreaterThan(has - 0.5);
          expect(at.nearby.bottom, label).toBeLessThanOrEqual(Math.min(at.code.top, at.shared.top) + 0.5);
          expect(Math.abs(fromStart(at.code) - 4), label).toBeLessThanOrEqual(0.75);
          expect(at.room, label).toBeLessThanOrEqual(28);
        }
        // a short name in the page's own font fits the line however the letters are drawn: 44.7 pt to spare, 26 pt with whole pixels
        if (dir === 'ltr' && name === 'Calm Robin') expect(level(at.nearby, at.code), label).toBe(true);
      }
    }
  });
}

/** The interface's ten languages (web/src/i18n). */
const LOCALES = ['en', 'ar', 'de', 'es', 'fr', 'hi', 'ja', 'ko', 'pt-BR', 'zh-Hans'] as const;

test('in every language the two links of the foot keep their places: one line where their words fit, "Shared" under "Have a code?" where they do not', async ({ page }) => {
  // SHARED-LINE-03: the longest words (Spanish, French, Portuguese) do not fit one line as wide as a phone's screen. "Shared" has the next
  // line there, from the same edge as "Have a code?"; a phone's two lines, each a finger tall, share 16 pt and are 72 pt together
  test.setTimeout(120_000);
  for (const p of [OUTER, INNER_STANDING]) {
    const lines: Record<string, number> = {};
    for (const locale of LOCALES) {
      const label = `${p.name}, ${locale}`;
      await open(page, p, '/', { locale, shared: true, name: 'Calm Robin' });
      await settled(page);
      await expect(page.getByTestId('shared-line'), label).toBeVisible();
      const at = await foot(page);
      const rtl = locale === 'ar';
      const fromStart = (b: Box): number => (rtl ? at.plate.right - b.right : b.left - at.plate.left);
      const fromEnd = (b: Box): number => (rtl ? b.left - at.plate.left : at.plate.right - b.right);
      // "Have a code?" starts its line 4 pt inside the plate's edge, however the two are arranged
      expect(Math.abs(fromStart(at.code) - 4), label).toBeLessThanOrEqual(1);
      for (const link of [at.code, at.shared]) {
        expect(fromStart(link), label).toBeGreaterThanOrEqual(3);
        expect(fromEnd(link), label).toBeGreaterThanOrEqual(3);
      }
      const oneLine = Math.abs(middle(at.code) - middle(at.shared)) <= 1;
      lines[locale] = oneLine ? 1 : 2;
      if (oneLine) {
        // "Shared" at the line's end, at least 12 pt after "Have a code?"
        expect(Math.abs(fromEnd(at.shared) - 4), label).toBeLessThanOrEqual(1);
        expect(rtl ? at.code.left - at.shared.right : at.shared.left - at.code.right, label).toBeGreaterThanOrEqual(11.5);
      } else {
        // under "Have a code?", from the same edge, and only where the two with 12 pt between them are wider than the line
        expect(Math.abs(fromStart(at.shared) - 4), label).toBeLessThanOrEqual(1);
        expect(at.shared.top, label).toBeGreaterThan(at.code.top);
        expect(at.code.width + at.shared.width + 12, label).toBeGreaterThan(at.plate.width - 8);
      }
      const tall = Math.max(at.code.bottom, at.shared.bottom) - Math.min(at.code.top, at.shared.top);
      if (p === OUTER) {
        // a phone's layout: each a finger tall, the pair 44 pt on one line and 72 pt on two
        expect(at.code.height, label).toBeGreaterThanOrEqual(44);
        expect(at.shared.height, label).toBeGreaterThanOrEqual(44);
        expect(tall, label).toBeLessThanOrEqual(oneLine ? 44.5 : 72.5);
      } else {
        // lines of text, 20 pt each, 8 pt apart
        expect(tall, label).toBeLessThanOrEqual(oneLine ? 20.5 : 48.5);
      }
      // nothing leaves the pane sideways
      expect(await page.locator('[class*="_appCard_"] > [class*="_appMain_"]').evaluate((el) => el.scrollWidth - el.clientWidth), label).toBeLessThanOrEqual(0);
    }
    // English, Arabic, Hindi, Korean and Chinese fit one line on both displays, here and in the pipeline's image (with this machine's
    // fonts, 46 pt to spare at the least). German fits the outer display with 2 pt to spare and the inner one with 9 pt where the
    // letters keep their own widths; a browser that rounds every letter to whole pixels (full font hinting) puts "Shared" under
    // "Have a code?" on both. So German, like the rest, is held only to the rule above: one line where the two fit, two where they do not
    for (const locale of ['en', 'ar', 'hi', 'ko', 'zh-Hans']) expect(lines[locale], `${p.name}, ${locale}`).toBe(1);
  }
});

test('where the foot has room the three stand on one line, and "Shared" does not make the line taller (an iPad on its side, the Mac)', async ({ page }) => {
  // SHARED-LINE-03
  for (const window of [IPAD_SIDE, { platform: 'macos', width: 1180, height: 800, insets: NONE }] as const) {
    await open(page, window, '/', { shared: true, name: 'Calm Robin' });
    await settled(page);
    await expect(page.getByTestId('nearby-badge')).toBeVisible();
    await expect(page.getByTestId('shared-line')).toBeVisible();
    const at = await foot(page);
    expect(Math.abs(middle(at.code) - middle(at.nearby)), window.platform).toBeLessThanOrEqual(1);
    expect(Math.abs(middle(at.shared) - middle(at.nearby)), window.platform).toBeLessThanOrEqual(1);
    expect(at.nearby.right, window.platform).toBeLessThanOrEqual(at.code.left);
    expect(at.code.right, window.platform).toBeLessThanOrEqual(at.shared.left);
    near(at.shared.right, at.plate.right - 4);
    // the line of text, not a taller box around it
    expect(at.shared.height, window.platform).toBeLessThanOrEqual(20.5);
  }
});

/** The website at a width, with one live link this browser made and a name for others nearby: no shell, so no frame and no marks. */
async function openSite(page: Page, width: number, height: number, dir: Dir): Promise<void> {
  await page.setViewportSize({ width, height });
  await page.addInitScript((locale) => {
    try {
      window.localStorage.setItem('bridge.locale', locale);
      window.localStorage.setItem('bridge.links', JSON.stringify([{ bridgeId: 'x'.repeat(27), kind: 'password', expiresAt: Date.now() + 3_600_000, maxViews: 1 }]));
      window.sessionStorage.setItem('bridge.nearby.name', 'Calm Robin');
    } catch {
      // storage blocked: the language stays the browser's
    }
  }, dir === 'rtl' ? 'ar' : 'en');
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('dir', dir);
  expect(await page.evaluate(() => document.documentElement.hasAttribute('data-app'))).toBe(false);
}

for (const dir of ['ltr', 'rtl'] as const) {
  test(`on the website "Shared" stands at the end of the line of "Have a code?": a phone, the widest window with a phone's layout, a tablet and a computer (${dir})`, async ({ page }) => {
    // SHARED-LINE-03 off the frame: the website has the same foot. Before, "Shared" came before "Have a code?" and took whichever line
    // the wrapping left it
    for (const site of [
      { name: 'a phone', width: 393, height: 852 },
      // the phone's layout ends at 599 px (FRAME-OFF-01)
      { name: 'a window of 599 px', width: 599, height: 800 },
      { name: 'a tablet', width: 768, height: 1024 },
      { name: 'a computer', width: 1280, height: 800 },
    ] as const) {
      await openSite(page, site.width, site.height, dir);
      await settled(page);
      await expect(page.getByTestId('nearby-badge'), site.name).toBeVisible();
      await expect(page.getByTestId('shared-line'), site.name).toBeVisible();
      const at = await foot(page);
      const fromStart = (b: Box): number => (dir === 'rtl' ? at.plate.right - b.right : b.left - at.plate.left);
      const fromEnd = (b: Box): number => (dir === 'rtl' ? b.left - at.plate.left : at.plate.right - b.right);
      // the two links on one line, "Shared" 4 pt inside the plate's edge where the line ends, "Have a code?" before it
      expect(Math.abs(middle(at.code) - middle(at.shared)), site.name).toBeLessThanOrEqual(1);
      expect(Math.abs(fromEnd(at.shared) - 4), site.name).toBeLessThanOrEqual(1);
      expect(fromEnd(at.code) - fromEnd(at.shared) - at.shared.width, site.name).toBeGreaterThanOrEqual(11.5);
      expect(fromStart(at.code), site.name).toBeGreaterThanOrEqual(3);
      // on the website the three stand on their words' baseline, which puts the name's box 1.5 pt under the links' boxes: one line still
      const threeOnOneLine = Math.abs(middle(at.nearby) - middle(at.code)) <= 4;
      if (threeOnOneLine) {
        // in reading order: the name, the way to type a code, what was shared
        expect(fromStart(at.nearby), site.name).toBeLessThan(fromStart(at.code));
        expect(at.code.height, site.name).toBeLessThanOrEqual(20.5);
        expect(at.shared.height, site.name).toBeLessThanOrEqual(20.5);
      } else {
        // the name has a line of its own above, and "Have a code?" starts the links' line
        expect(Math.abs(fromStart(at.code) - 4), site.name).toBeLessThanOrEqual(1);
        expect(at.nearby.bottom, site.name).toBeLessThanOrEqual(Math.min(at.code.top, at.shared.top) + 0.5);
      }
      if (site.width <= 599) {
        // a phone's layout: the name is the notice at the top of the screen, and each link is a finger tall
        expect(at.nearby.bottom, site.name).toBeLessThanOrEqual(at.plate.top);
        expect(at.code.height, site.name).toBeGreaterThanOrEqual(44);
        expect(at.shared.height, site.name).toBeGreaterThanOrEqual(44);
        expect(Math.max(at.code.bottom, at.shared.bottom) - Math.min(at.code.top, at.shared.top), site.name).toBeLessThanOrEqual(44.5);
      } else if (!threeOnOneLine) {
        // lines of text: the name's, then the links', 8 pt under it
        expect(at.nearby.top, site.name).toBeGreaterThanOrEqual(at.plate.bottom);
        expect(Math.max(at.code.bottom, at.shared.bottom) - at.nearby.top, site.name).toBeLessThanOrEqual(48.5);
      }
      // the words of this page's own font are the same on every machine: in English the layout is known
      if (dir === 'ltr') expect(threeOnOneLine, site.name).toBe(site.width >= 1280);
      // nothing leaves the pane or the page sideways
      expect(await page.locator('[class*="_appCard_"] > [class*="_appMain_"]').evaluate((el) => el.scrollWidth - el.clientWidth), site.name).toBeLessThanOrEqual(0);
      expect(await page.evaluate(() => (document.scrollingElement ?? document.documentElement).scrollWidth - window.innerWidth), site.name).toBeLessThanOrEqual(0);
      // the line opens the list
      if (site.width >= 1280) {
        await page.getByTestId('shared-line').click();
        await expect(page.getByTestId('shared-card')).toBeVisible();
      }
    }
  });
}
