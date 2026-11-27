// SPDX-License-Identifier: AGPL-3.0-only
import { expect, test, type Page } from '@playwright/test';

import { type Insets, near, NONE, open, PHONE_SIDE, POSES, settled } from './duoShell';
import { ownNetwork } from './network';

/**
 * A screen of the framed app fits its frame (docs/specs/app-frame.md, FRAME-FIT-01). The iPhone and iPad apps are not scrolled like a
 * page, and the first screen fitted a short frame only where its words are short: in German, Spanish, French, Brazilian Portuguese,
 * Japanese and Korean they take more lines, and the foot of the screen ("Have a code?", "Shared") was out of the frame until the pane
 * was scrolled (67 pt on the outer display of iPhone Duo on its side). Now the screen gives up, one after another and only while it does not fit,
 * the line under its title, the label of its second group and a part of its plates' padding. The screen that takes a code
 * (FRAME-FIT-02) did not fit a short frame: on that display on its side it scrolled in six of the ten languages (12 pt, 33 pt in
 * German), on a phone on its side in every one (53 or 77 pt). There its lead is one paragraph with no line break of its own, and
 * what follows stands closer. The sizes are set here: one project is enough.
 */
test.beforeEach(() => {
  test.skip(test.info().project.name !== 'tablet', 'one project drives the sizes itself');
});

// A network of the test's own (network.ts): the name a test asks for is free, and the list of devices nearby holds this test's alone
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders(ownNetwork());
});

const LOCALES = ['en', 'ar', 'de', 'es', 'fr', 'hi', 'ja', 'ko', 'pt-BR', 'zh-Hans'] as const;

interface Frame {
  readonly name: string;
  readonly platform: 'ios' | 'ipados' | 'macos';
  readonly width: number;
  readonly height: number;
  readonly insets: Insets;
}

/** Every pose of iPhone Duo and of an iPad, and an iPad's window made small. A phone on its side has a test of its own below. */
const FRAMES: readonly Frame[] = [...POSES.filter((p) => p !== PHONE_SIDE), { name: 'an iPad window of 600 x 560 pt', platform: 'ipados', width: 600, height: 560, insets: NONE }];

interface Fit {
  /** what the pane has left to scroll */
  readonly over: number;
  /** the steps the screen has given up, 0 to 3 */
  readonly tight: number;
  readonly lead: boolean;
  readonly label: boolean;
  /** the padding above the words of the first plate */
  readonly padding: number;
  /** how far the foot's links end above the pane's foot */
  readonly footRoom: number;
  readonly framed: boolean;
}

/** The first screen against its pane; with `step`, as it would be had it given up that many steps (the mark is put back after). */
async function fitOf(page: Page, step?: number): Promise<Fit> {
  return page.evaluate((forced) => {
    const pane = document.querySelector('[class*="_appCard_"] > [class*="_appMain_"]') as HTMLElement;
    const screen = document.querySelector('[class*="_tiles_"]') as HTMLElement;
    const was = screen.getAttribute('data-tight');
    const set = (value: string | null): void => {
      if (value === null || value === '0') screen.removeAttribute('data-tight');
      else screen.setAttribute('data-tight', value);
    };
    if (forced !== null) set(String(forced));
    const shown = (selector: string): boolean => {
      const el = screen.querySelector(selector);
      return el !== null && getComputedStyle(el).display !== 'none';
    };
    const paneBox = pane.getBoundingClientRect();
    const links = [...screen.querySelectorAll('[data-testid="go-connect"], [data-testid="shared-line"]')].map((el) => el.getBoundingClientRect());
    const got = {
      over: pane.scrollHeight - pane.clientHeight,
      tight: Number(screen.getAttribute('data-tight') ?? 0),
      lead: shown('[class*="_tilesLead_"]'),
      label: shown('[class*="_receiveLabel_"]'),
      padding: Number.parseFloat(getComputedStyle(screen.querySelector('[data-testid="tile-password"]') as Element).paddingTop),
      footRoom: paneBox.top + pane.clientTop + pane.clientHeight - Math.max(...links.map((r) => r.bottom)),
      framed: document.documentElement.hasAttribute('data-frame'),
    };
    if (forced !== null) set(was);
    return got;
  }, step ?? null);
}

/** Opens the first screen and waits for all of it: the name this device has nearby comes after the first draw, "Shared" too. */
async function firstScreen(page: Page, frame: Frame, locale: string, shared: boolean): Promise<void> {
  await open(page, frame, '/', { locale, shared, name: 'Calm Robin' });
  await settled(page);
  await expect(page.getByTestId('nearby-badge')).toBeVisible();
  if (shared) await expect(page.getByTestId('shared-line')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

/** What holds of a screen that has fitted itself, whatever step it took. */
async function expectFitted(page: Page, frame: Frame, where: string): Promise<Fit> {
  const at = await fitOf(page);
  expect(at.framed, where).toBe(true);
  // the least that fits: one step less, and the pane has something to scroll
  if (at.tight > 0) expect((await fitOf(page, at.tight - 1)).over, `${where}: step ${String(at.tight)} was needed`).toBeGreaterThan(0);
  // what each step gives up, in this order: the line under the title (a phone's layout has none), the label, then padding
  const wide = frame.width >= 600;
  expect(at.lead, `${where}: the line under the title, step ${String(at.tight)}`).toBe(wide && at.tight < 1);
  expect(at.label, `${where}: the label of the second group, step ${String(at.tight)}`).toBe(at.tight < 2);
  if (at.tight === 3) expect(at.padding, `${where}: the plates' padding`).toBeLessThan((await fitOf(page, 2)).padding);
  return at;
}

for (const shared of [true, false]) {
  for (const frame of FRAMES) {
    test(`${frame.name}: the first screen fits its frame in every language, ${shared ? 'with something shared' : 'with nothing shared'}`, async ({ page }) => {
      // FRAME-FIT-01
      for (const locale of LOCALES) {
        const where = `${frame.name}, ${locale}`;
        await firstScreen(page, frame, locale, shared);
        const at = await expectFitted(page, frame, where);
        // nothing to scroll, and the foot's links are inside the pane
        expect(at.over, `${where}: the pane scrolls (step ${String(at.tight)})`).toBeLessThanOrEqual(0);
        expect(at.footRoom, `${where}: the foot's links end inside the pane`).toBeGreaterThanOrEqual(0);
      }
    });
  }
}

test('a phone on its side: the first screen fits where its words are short, and gives up all it can where they are not', async ({ page }) => {
  // FRAME-FIT-01: 357 pt of height. A language whose words take a line more in each plate does not fit there at the last step either:
  // the pane scrolls what is left, with everything the screen can give up given up
  for (const locale of LOCALES) {
    const where = `a phone on its side, ${locale}`;
    await firstScreen(page, PHONE_SIDE, locale, true);
    const at = await expectFitted(page, PHONE_SIDE, where);
    if (at.over > 0) expect(at.tight, `${where}: it scrolls ${String(at.over)} pt`).toBe(3);
    if (locale === 'en') expect(at.over, where).toBeLessThanOrEqual(0);
  }
});

test('the screen is fitted again when the frame changes: turned on its side it gives up what it needs, turned back it has everything again', async ({ page }) => {
  // FRAME-FIT-01: iPhone Duo in German, open on its inner display, then folded and turned on its side
  const standing = FRAMES.find((f) => f.name === 'iPhone Duo, inner display standing');
  const side = FRAMES.find((f) => f.name === 'iPhone Duo, outer display on its side, camera on the right');
  if (!standing || !side) throw new Error('the poses are not in duoShell.ts');
  await firstScreen(page, standing, 'de', true);
  expect((await fitOf(page)).tight).toBe(0);
  // the device is folded and turned: the window and its insets change under the open page
  const client = await page.context().newCDPSession(page);
  await client.send('Emulation.setSafeAreaInsetsOverride', { insets: side.insets });
  await page.setViewportSize({ width: side.width, height: side.height });
  await expect.poll(async () => (await fitOf(page)).tight).toBeGreaterThan(0);
  const turned = await expectFitted(page, side, 'turned on its side');
  expect(turned.over).toBeLessThanOrEqual(0);
  await client.send('Emulation.setSafeAreaInsetsOverride', { insets: standing.insets });
  await page.setViewportSize({ width: standing.width, height: standing.height });
  await expect.poll(async () => (await fitOf(page)).tight).toBe(0);
  const back = await expectFitted(page, standing, 'turned back');
  expect(back.over).toBeLessThanOrEqual(0);
  expect(back.label).toBe(true);
});

/** Languages written with spaces between words: where a line break is not drawn, the words on its two sides must still stand apart. */
const SPACED = new Set<string>(['en', 'ar', 'de', 'es', 'fr', 'hi', 'ko', 'pt-BR']);

interface CodeFit {
  /** what the pane has left to scroll */
  readonly over: number;
  readonly framed: boolean;
  /** the lead's own line break is drawn */
  readonly broken: boolean;
  /** white space stands on one side of the lead's line break */
  readonly apart: boolean;
  /** the lead as it is drawn: a line of text for each line break that is drawn */
  readonly lead: string;
  /** the first box of the code */
  readonly cell: { readonly width: number; readonly height: number };
  /** how far the help under the button ends above the pane's foot */
  readonly footRoom: number;
}

/** The screen that takes a code against its pane. */
async function codeFitOf(page: Page): Promise<CodeFit> {
  return page.evaluate(() => {
    const pane = document.querySelector('[class*="_appCard_"] > [class*="_appMain_"]') as HTMLElement;
    const lead = pane.querySelector('[class*="_connectLead_"]') as HTMLElement;
    const br = lead.querySelector('br');
    const cell = (pane.querySelector('[data-testid="cell-0"]') as HTMLElement).getBoundingClientRect();
    const help = (pane.querySelector('[class*="_connectHelp_"]') as HTMLElement).getBoundingClientRect();
    return {
      over: pane.scrollHeight - pane.clientHeight,
      framed: document.documentElement.hasAttribute('data-frame'),
      broken: br !== null && getComputedStyle(br).display !== 'none',
      apart: br !== null && (/\s$/u.test(br.previousSibling?.textContent ?? '') || /^\s/u.test(br.nextSibling?.textContent ?? '')),
      lead: lead.innerText,
      cell: { width: cell.width, height: cell.height },
      footRoom: pane.getBoundingClientRect().top + pane.clientTop + pane.clientHeight - help.bottom,
    };
  });
}

for (const frame of [...FRAMES, PHONE_SIDE]) {
  test(`${frame.name}: the screen that takes a code fits its frame in every language`, async ({ page }) => {
    // FRAME-FIT-02: a frame as wide as the wide layout and at most 520 pt tall is a short one
    const short = frame.width >= 600 && frame.height <= 520;
    for (const locale of LOCALES) {
      const where = `${frame.name}, ${locale}`;
      await open(page, frame, '/connect', { locale });
      await settled(page);
      await expect(page.getByTestId('cell-0')).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      const at = await codeFitOf(page);
      expect(at.framed, where).toBe(true);
      // nothing to scroll, and the help under the button ends inside the pane
      expect(at.over, `${where}: the pane scrolls`).toBeLessThanOrEqual(0);
      expect(at.footRoom, `${where}: the help ends inside the pane`).toBeGreaterThanOrEqual(0);
      // a short frame draws the lead as one paragraph; any other keeps the line break the words were written with
      expect(at.broken, `${where}: the lead's line break`).toBe(!short);
      if (short) {
        expect(at.lead, `${where}: the lead is one paragraph`).not.toContain('\n');
        if (SPACED.has(locale)) expect(at.apart, `${where}: the words on the two sides of the break stand apart`).toBe(true);
        // (the space before the dash is a no-break one in the catalogue)
        if (locale === 'en') expect(at.lead.replaceAll('\u00a0', ' '), where).toContain('joins the bridge — no long link to retype.');
      }
      // the boxes for the letters keep the size of the layout the frame has: a short frame gives up room between the parts, not the boxes
      if (short) {
        near(at.cell.width, 50);
        near(at.cell.height, 60);
      }
    }
  });
}
