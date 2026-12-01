// SPDX-License-Identifier: AGPL-3.0-only
import { expect, type CDPSession, type Page } from '@playwright/test';

/**
 * What the tests of the framed app share (the duo*.spec.ts files): the device's sizes and insets, the poses with
 * the places the specification gives them, opening the app's shell at a pose, and reading the frame and the panes. Not a test file.
 *
 * The framed app (docs/specs/app-frame.md): on iPhone Duo, on an iPad and on a phone on its side the app stands as a
 * framed window on the dotted page, as the tool does on the site, with its controls in a rail of glass capsules. On
 * iPhone Duo the rail stands in the strip the system keeps along one side of the screen (camera, clock, battery ring).
 *
 * Sizes and safe-area insets of iPhone Duo are measured, not assumed: the outer display in the simulator of iOS 27.1
 * (466 x 678 pt; a strip of 84 pt, the home indicator 34 pt; the status column 174 pt tall standing, the camera's
 * region 82 pt tall on its side), the inner display from screenshots of the device (951 x 669 pt on its side with the
 * same strip, status items in its first 108 pt; 669 x 951 pt standing with a status bar of 82 pt and no strip).
 * The insets are set through the browser's own emulation, so the page reads them from `env(safe-area-inset-*)` as it
 * does on the device.
 */
export interface Insets {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

/** left, top, right, bottom, in points from the screen's top left corner */
export type Place = readonly [number, number, number, number];

export interface Pose {
  readonly name: string;
  readonly platform: 'ios' | 'ipados';
  readonly width: number;
  readonly height: number;
  readonly insets: Insets;
  /** the side of the system's strip, if the device has one */
  readonly bar: 'left' | 'right' | null;
  /** what the system keeps at the top of the strip (status items, the camera), in points from the top */
  readonly stripTop?: number;
  /** what the system keeps at the foot of the strip (the camera), in points from the bottom */
  readonly stripFoot?: number;
  /** where the specification puts the frame and the rail, worked out by hand from its rules (FRAME-FRM-02…04, FRAME-RAIL-02…07), not by the styles' own formulas */
  readonly frame: Place;
  readonly rail: Place;
  /** the rail lies under the frame as a row */
  readonly row: boolean;
  /** in a right-to-left language, where no hardware holds the rail to a side */
  readonly rtl?: { readonly frame: Place; readonly rail: Place };
}

export const NONE: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

/*
 * The numbers, by the specification's rules. The frame's top is 16 pt, or 4 pt under a larger top inset; its foot and the rail's are 24 pt above
 * the bottom over a home indicator of 34 pt and 16 pt otherwise. The frame ends 4 pt before the strip (84 + 4 = 88 from that edge) and 16 pt
 * from a plain edge. In the strip the rail is 48 pt across on the axis 48 pt from the edge (24 to 72 pt from it) and 316 pt long (two capsules of
 * 152 pt, 12 pt apart). With the camera in the strip's bottom corner the rail's foot is 94 pt above the bottom.
 */
export const POSES: readonly Pose[] = [
  { name: 'iPhone Duo, outer display standing', platform: 'ios', width: 466, height: 678, insets: { top: 0, right: 84, bottom: 34, left: 0 }, bar: 'right', stripTop: 174, frame: [16, 16, 378, 654], rail: [394, 338, 442, 654], row: false },
  { name: 'iPhone Duo, outer display on its side, camera on the left', platform: 'ios', width: 678, height: 466, insets: { top: 0, right: 0, bottom: 34, left: 84 }, bar: 'left', stripTop: 82, frame: [88, 16, 662, 442], rail: [24, 126, 72, 442], row: false },
  { name: 'iPhone Duo, outer display on its side, camera on the right', platform: 'ios', width: 678, height: 466, insets: { top: 0, right: 84, bottom: 34, left: 0 }, bar: 'right', stripFoot: 82, frame: [16, 16, 590, 442], rail: [606, 56, 654, 372], row: false },
  { name: 'iPhone Duo, inner display on its side', platform: 'ios', width: 951, height: 669, insets: { top: 0, right: 84, bottom: 34, left: 0 }, bar: 'right', stripTop: 108, frame: [16, 16, 863, 645], rail: [879, 329, 927, 645], row: false },
  { name: 'iPhone Duo, inner display on its side, turned over', platform: 'ios', width: 951, height: 669, insets: { top: 0, right: 0, bottom: 34, left: 84 }, bar: 'left', stripTop: 108, frame: [88, 16, 935, 645], rail: [24, 329, 72, 645], row: false },
  // no strip, standing: the rail lies under the frame in the middle (316 pt long, 48 pt tall), the frame ends 12 pt above it
  { name: 'iPhone Duo, inner display standing', platform: 'ios', width: 669, height: 951, insets: { top: 82, right: 0, bottom: 34, left: 0 }, bar: null, frame: [16, 86, 653, 867], rail: [176.5, 879, 492.5, 927], row: true },
  { name: 'iPhone Duo, half of the inner display beside the strip', platform: 'ios', width: 470, height: 669, insets: { top: 0, right: 84, bottom: 34, left: 0 }, bar: 'right', stripTop: 108, frame: [16, 16, 382, 645], rail: [398, 329, 446, 645], row: false },
  { name: 'iPad mini standing', platform: 'ipados', width: 744, height: 1133, insets: { top: 24, right: 0, bottom: 20, left: 0 }, bar: null, frame: [16, 28, 728, 1057], rail: [214, 1069, 530, 1117], row: true },
  // no strip, on its side: the rail has a gutter at the end of the page (16 pt from the edge, 16 pt from the frame), which is the left edge in a right-to-left language
  { name: 'iPad mini on its side', platform: 'ipados', width: 1133, height: 744, insets: { top: 24, right: 0, bottom: 20, left: 0 }, bar: null, frame: [16, 28, 1053, 728], rail: [1069, 412, 1117, 728], row: false, rtl: { frame: [80, 28, 1117, 728], rail: [16, 412, 64, 728] } },
  // the Dynamic Island's inset on both sides: 59 + 4 = 63 pt from each edge
  { name: 'a phone on its side', platform: 'ios', width: 852, height: 393, insets: { top: 0, right: 59, bottom: 21, left: 59 }, bar: null, frame: [63, 16, 725, 377], rail: [741, 61, 789, 377], row: false, rtl: { frame: [127, 16, 789, 377], rail: [63, 61, 111, 377] } },
];

export const pose = (name: string): Pose => {
  const found = POSES.find((p) => p.name === name);
  if (!found) throw new Error(`no pose ${name}`);
  return found;
};
export const OUTER = pose('iPhone Duo, outer display standing');
export const OUTER_LEFT = pose('iPhone Duo, outer display on its side, camera on the left');
export const OUTER_RIGHT = pose('iPhone Duo, outer display on its side, camera on the right');
export const INNER = pose('iPhone Duo, inner display on its side');
export const INNER_STANDING = pose('iPhone Duo, inner display standing');
export const IPAD_SIDE = pose('iPad mini on its side');
export const PHONE_SIDE = pose('a phone on its side');

/** The capsule (FRAME-RAIL-01): 48 pt across and 152 pt long (three buttons of 44 pt, 8 pt apart, 2 pt of padding); two capsules, 12 pt apart. */
export const CAPSULE_ACROSS = 48;
export const CAPSULE_LONG = 152;
export const CAPSULE_GAP = 12;

export type Dir = 'ltr' | 'rtl';

/** Where the specification puts the frame and the rail in a pose (its numbers are in the table above). */
export function expected(p: Pose, dir: Dir): { frame: { left: number; top: number; right: number; bottom: number }; rail: { left: number; top: number; right: number; bottom: number }; row: boolean } {
  const place = (at: Place): { left: number; top: number; right: number; bottom: number } => ({ left: at[0], top: at[1], right: at[2], bottom: at[3] });
  const turned = dir === 'rtl' && p.rtl !== undefined ? p.rtl : p;
  return { frame: place(turned.frame), rail: place(turned.rail), row: p.row };
}

/**
 * Opens the app's shell at a pose: the window's size, the screen's insets, the shell's note, the language (`locale`, or Arabic for a
 * right-to-left `dir` and English otherwise). `shared` leaves one link this
 * device made and that is still alive, so the first screen shows "Shared · 1" (docs/specs/shared.md); `name` is the name this device
 * keeps for others nearby (the tab remembers it, the server takes it back).
 */
export async function open(page: Page, p: { readonly platform: 'ios' | 'ipados' | 'macos'; readonly width: number; readonly height: number; readonly insets: Insets }, path: string, options: { dir?: Dir; locale?: string; theme?: 'light' | 'dark'; shared?: boolean; name?: string } = {}): Promise<CDPSession> {
  await page.setViewportSize({ width: p.width, height: p.height });
  const client = await page.context().newCDPSession(page);
  await client.send('Emulation.setSafeAreaInsetsOverride', { insets: p.insets });
  await page.addInitScript(
    ({ platform, locale, theme, shared, name }) => {
      window.bridgeApp = { platform, server: location.origin };
      try {
        window.localStorage.setItem('bridge.locale', locale);
        if (theme !== null) window.localStorage.setItem('bridge.theme', theme);
        if (shared) window.localStorage.setItem('bridge.links', JSON.stringify([{ bridgeId: 'x'.repeat(27), kind: 'password', expiresAt: Date.now() + 3_600_000, maxViews: 1 }]));
        if (name !== null) window.sessionStorage.setItem('bridge.nearby.name', name);
      } catch {
        // storage blocked: the language stays the browser's
      }
    },
    { platform: p.platform, locale: options.locale ?? (options.dir === 'rtl' ? 'ar' : 'en'), theme: options.theme ?? null, shared: options.shared === true, name: options.name ?? null },
  );
  await page.goto(path);
  await expect(page.locator('html')).toHaveAttribute('data-app', p.platform);
  return client;
}

export interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
}

/** The frame, the rail and its buttons, and whether anything scrolls as a page. */
export async function measure(page: Page): Promise<{ frame: Box | null; rail: Box | null; buttons: Box[]; groups: Box[]; page: { overflowX: number; overflowY: number; mainOverflow: number }; marks: { frame: boolean; bar: string | null } }> {
  return page.evaluate(() => {
    const box = (el: Element | null): Box | null => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    };
    const scroller = document.scrollingElement ?? document.documentElement;
    const main = document.querySelector('main');
    const groups = [...document.querySelectorAll('[class*="_appRailGroup_"]')].map((g) => box(g)).filter((b): b is Box => b !== null);
    return {
      frame: box(document.querySelector('[class*="_appCard_"]')),
      rail: groups.length === 0 ? null : { left: Math.min(...groups.map((g) => g.left)), top: Math.min(...groups.map((g) => g.top)), right: Math.max(...groups.map((g) => g.right)), bottom: Math.max(...groups.map((g) => g.bottom)), width: 0, height: 0 },
      buttons: [...document.querySelectorAll('[data-testid^="rail-"]')].map((b) => box(b)).filter((b): b is Box => b !== null),
      groups,
      page: { overflowX: scroller.scrollWidth - window.innerWidth, overflowY: scroller.scrollHeight - window.innerHeight, mainOverflow: main ? main.scrollHeight - main.clientHeight : 0 },
      marks: { frame: document.documentElement.hasAttribute('data-frame'), bar: document.documentElement.getAttribute('data-bar') },
    };
  });
}

/** The frame: a tool's card, or the card of "Page not found". */
export const FRAME = '[class*="_appCard_"], [data-testid="not-found"]';

/** Waits for the screen's entrance to end: the frame stands where it will stay. */
export async function settled(page: Page): Promise<void> {
  await expect(page.locator(FRAME).first()).toBeVisible();
  let last = '';
  await expect
    .poll(
      async () => {
        const now = JSON.stringify(await page.locator(FRAME).first().boundingBox());
        const same = now === last;
        last = now;
        return same;
      },
      { intervals: [150] },
    )
    .toBe(true);
}

/**
 * A bridge with a secret, on the owner's screen (after "Done" on the share step). Returns the link to it. The screen slides in from
 * 10 pt aside (pages.module.css, stepBack): it is handed over once its Share button stands still, so that what is measured from the
 * button is measured where it stays.
 */
export async function ownerScreen(page: Page): Promise<string> {
  await page.locator('textarea').first().fill('a secret for the frame');
  await page.getByTestId('create').click();
  await expect(page.getByTestId('share-overlay')).toBeVisible({ timeout: 15_000 });
  const link = page.url();
  await page.getByTestId('share-done').click();
  await expect(page.getByTestId('share')).toBeVisible();
  await standsStill(page, 'share');
  return link;
}

/**
 * Waits until a control stands still. A screen glides into its place (the owner's screen for about 0.4 s after "Done"), and what
 * opens from a control on the move is placed for where the control was: a card is placed once, when it opens, and goes on with
 * its button.
 */
export async function standsStill(page: Page, testId: string): Promise<void> {
  let last = '';
  await expect
    .poll(
      async () => {
        const now = JSON.stringify(await page.getByTestId(testId).boundingBox());
        const same = now === last;
        last = now;
        return same;
      },
      { intervals: [150] },
    )
    .toBe(true);
}

export const near = (actual: number, wanted: number): void => {
  expect(Math.abs(actual - wanted), `${String(actual)} should be ${String(wanted)}`).toBeLessThanOrEqual(0.75);
};

/** The card and its two panes, in points. */
export async function panes(page: Page): Promise<{ card: Box; guide: Box; main: Box }> {
  const got = await page.evaluate(() => {
    const box = (selector: string): Box | null => {
      const r = document.querySelector(selector)?.getBoundingClientRect();
      return r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height } : null;
    };
    return { card: box('[class*="_appCard_"]'), guide: box('[class*="_appCard_"] > [class*="_guide_"]'), main: box('[class*="_appCard_"] > [class*="_appMain_"]') };
  });
  if (!got.card || !got.guide || !got.main) throw new Error('the card has no two panes here');
  return { card: got.card, guide: got.guide, main: got.main };
}
