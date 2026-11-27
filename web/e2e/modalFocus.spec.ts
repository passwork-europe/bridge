// SPDX-License-Identifier: AGPL-3.0-only
import { expect, test, type Locator, type Page } from '@playwright/test';

/*
 * A window over the page holds the focus while it is open (docs/specs/app-frame.md, FRAME-FOCUS-01…05; hooks/useModalFocus.ts):
 * the focus is inside it when it opens, Tab and Shift+Tab go round inside it, and when it closes the focus is back on the
 * button that opened it. Every window is opened as a person opens it, walked round with the Tab key both ways and closed, on
 * the website, in the Mac app, in the framed app and on a phone. The request from a device nearby is walked in bridge.spec.ts,
 * where two devices meet; two windows at once and the keys the window leaves alone are in web/test/modalFocus.test.tsx.
 */

interface Shell {
  readonly platform: 'ios' | 'ipados' | 'macos';
  readonly width: number;
  readonly height: number;
  readonly insets?: { readonly top?: number; readonly right?: number; readonly bottom?: number; readonly left?: number };
}

const SITE = { width: 1280, height: 800 } as const;
const SITE_PHONE = { width: 393, height: 852 } as const;
const MAC: Shell = { platform: 'macos', width: 1100, height: 720 };
const IPAD_SIDE: Shell = { platform: 'ipados', width: 1133, height: 744, insets: { top: 24, bottom: 20 } };
const IPHONE: Shell = { platform: 'ios', width: 393, height: 852, insets: { top: 59, bottom: 34 } };
const DUO_INNER: Shell = { platform: 'ios', width: 951, height: 669, insets: { right: 84, bottom: 34 } };

test.beforeEach(async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop', 'one project drives the sizes and the shells itself');
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

/** Opens the app's shell: the window's size, the screen's insets and the shell's note. */
async function app(page: Page, shell: Shell, path: string): Promise<void> {
  await page.setViewportSize({ width: shell.width, height: shell.height });
  const client = await page.context().newCDPSession(page);
  await client.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, right: 0, bottom: 0, left: 0, ...shell.insets } });
  await page.addInitScript((platform) => {
    window.bridgeApp = { platform, server: location.origin };
  }, shell.platform);
  await page.goto(path);
  await expect(page.locator('html')).toHaveAttribute('data-app', shell.platform);
}

/** Which of the window's elements has the focus: 0 for the window itself, a number of its own for each element inside it, -1 when the focus is outside. */
function where(page: Page, dialog: string): Promise<number> {
  return page.evaluate((selector) => {
    const box = document.querySelector(selector);
    const now = document.activeElement;
    if (box === null || now === null || !box.contains(now)) return -1;
    if (now === box) return 0;
    // by the element itself, not by its place in the window: a hint that shows on focus adds elements
    const page = window as unknown as { stops?: Map<Element, number> };
    page.stops ??= new Map<Element, number>();
    const known = page.stops.get(now);
    if (known !== undefined) return known;
    const next = page.stops.size + 1;
    page.stops.set(now, next);
    return next;
  }, dialog);
}

/** Walks the Tab key round the window until it comes back to where it started, and then the same way back with Shift+Tab. The focus must never leave the window. */
async function goesRound(page: Page, dialog: string): Promise<void> {
  const stops: number[] = [];
  let closed = false;
  for (let press = 1; press <= 40 && !closed; press += 1) {
    await page.keyboard.press('Tab');
    const at = await where(page, dialog);
    expect(at, `Tab press ${String(press)} took the focus out of the window`).toBeGreaterThanOrEqual(0);
    if (stops.length > 0 && at === stops[0]) closed = true;
    else stops.push(at);
  }
  expect(closed, 'the Tab key must come round to the first control again').toBe(true);
  // every stop is a control of its own
  expect(new Set(stops).size).toBe(stops.length);
  // the focus is on the first stop of the round again: Shift+Tab goes to the last, and on back to the first
  for (let i = stops.length - 1; i >= 0; i -= 1) {
    await page.keyboard.press('Shift+Tab');
    expect(await where(page, dialog), `Shift+Tab must go back to stop ${String(i + 1)} of ${String(stops.length)}`).toBe(stops[i]);
  }
}

/**
 * The page behind a window draws itself again while the window is open (a bridge counts its seconds down): the window puts
 * the focus once, when it opens, and never takes it back from the control the person moved it to. Two of those seconds pass here.
 */
async function staysOn(page: Page, control: Locator): Promise<void> {
  await control.focus();
  await expect(control).toBeFocused();
  await page.waitForTimeout(2_200);
  await expect(control).toBeFocused();
}

/** A bridge with a secret, on the owner's screen (after "Done" on the share step). */
async function ownerScreen(page: Page): Promise<void> {
  await page.locator('textarea').first().fill('a secret for the windows');
  await page.getByTestId('create').click();
  await expect(page.getByTestId('share-overlay')).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('share-done').click();
  await expect(page.getByTestId('share')).toBeVisible();
}

/** The window is gone and the focus is on the button that opened it. The focus is given back once more after the press that closed the window, so this waits for it. */
async function givenBack(page: Page, dialog: string, opener: Locator): Promise<void> {
  await expect(page.locator(dialog)).toBeHidden();
  await expect(opener).toBeFocused();
}

test('Get the Bridge app: the focus goes in, Tab stays inside, Escape and a press on the dimmed screen give the focus back to its button', async ({ page }) => {
  // FRAME-FOCUS-01, 02, 03
  await page.setViewportSize(SITE);
  await page.goto('/');
  const dialog = '[data-testid="download-dialog"]';
  const opener = page.getByTestId('header-app');
  await opener.click();
  await expect(page.locator(dialog)).toBeVisible();
  // on the control the window chose: its Close
  await expect(page.locator(dialog).getByRole('button', { name: 'Close' })).toBeFocused();
  await goesRound(page, dialog);
  await page.keyboard.press('Escape');
  await givenBack(page, dialog, opener);
  // a press on the dimmed screen closes the window while the browser is still busy with that press, and takes the focus off the button after it
  await opener.click();
  await expect(page.locator(dialog)).toBeVisible();
  await page.mouse.click(6, 400);
  await givenBack(page, dialog, opener);
  // by the window's own Close
  await opener.click();
  await page.locator(dialog).getByRole('button', { name: 'Close' }).click();
  await givenBack(page, dialog, opener);
});

test('How Bridge works: Tab stays inside on the website and in the framed app, and the focus goes back to the link or the rail button', async ({ page }) => {
  // FRAME-FOCUS-01, 02, 03
  const dialog = '[data-testid="how-dialog"]';
  await page.setViewportSize(SITE);
  await page.goto('/');
  const link = page.getByTestId('how-more');
  await link.click();
  await expect(page.locator(dialog)).toBeVisible();
  expect(await where(page, dialog)).toBeGreaterThan(0);
  await goesRound(page, dialog);
  await page.keyboard.press('Escape');
  await givenBack(page, dialog, link);

  // the framed app: opened from the rail in the system's strip
  await app(page, DUO_INNER, '/');
  const rail = page.getByTestId('rail-how');
  await rail.click();
  await expect(page.locator(dialog)).toBeVisible();
  expect(await where(page, dialog)).toBeGreaterThan(0);
  await goesRound(page, dialog);
  await page.keyboard.press('Escape');
  await givenBack(page, dialog, rail);
});

test('a confirmation: the focus is on Cancel, Tab stays inside, and Escape gives the focus back to the button that asked', async ({ page }) => {
  // FRAME-FOCUS-01, 02, 03
  await page.setViewportSize(SITE);
  await page.goto('/?do=password');
  await ownerScreen(page);
  const dialog = '[role="dialog"][aria-modal="true"]';
  const opener = page.getByTestId('delete-bridge');
  await opener.click();
  await expect(page.locator(dialog)).toBeVisible();
  await expect(page.locator(dialog).getByRole('button', { name: 'Cancel' })).toBeFocused();
  // the bridge's countdown behind the window runs on: the focus stays on the button the person went to
  await staysOn(page, page.locator(dialog).getByRole('button', { name: 'Delete bridge' }));
  await goesRound(page, dialog);
  await page.keyboard.press('Escape');
  await givenBack(page, dialog, opener);
  // Cancel itself
  await opener.click();
  await page.locator(dialog).getByRole('button', { name: 'Cancel' }).click();
  await givenBack(page, dialog, opener);
});

test('Settings in the Mac app: the focus goes to the chosen theme, Tab stays inside, Escape and Done give the focus back to the Settings row', async ({ page }) => {
  // FRAME-FOCUS-01, 02, 03
  await app(page, MAC, '/');
  const dialog = '[data-testid="settings-dialog"]';
  const opener = page.getByTestId('app-settings-row');
  await opener.click();
  await expect(page.locator(dialog)).toBeVisible();
  await expect(page.locator(`${dialog} [role="radio"][aria-checked="true"]`).first()).toBeFocused();
  await goesRound(page, dialog);
  await page.keyboard.press('Escape');
  await givenBack(page, dialog, opener);
  await opener.click();
  await page.locator(dialog).getByRole('button', { name: 'Done' }).click();
  await givenBack(page, dialog, opener);
});

for (const [name, shell, button] of [
  ['an iPad on its side', IPAD_SIDE, 'rail-settings'],
  ['a phone', IPHONE, 'app-settings-row'],
] as const) {
  test(`Settings in the app on a touch screen (${name}): opening moves no focus, the first Tab brings it in, and it goes back to the button`, async ({ page }) => {
    // FRAME-FOCUS-05: a focused control would make WebKit scroll the sheet while it slides up (settingsOpen.spec.ts)
    await app(page, shell, '/');
    const dialog = '[data-testid="settings-dialog"]';
    const opener = page.getByTestId(button);
    await opener.click();
    await expect(page.locator(dialog)).toBeVisible();
    await expect(opener).toBeFocused();
    await expect(page.locator(dialog)).not.toHaveAttribute('data-holds-focus');
    // with a keyboard attached: Tab from the page behind comes into the sheet, and stays
    await page.keyboard.press('Tab');
    expect(await where(page, dialog)).toBeGreaterThan(0);
    await goesRound(page, dialog);
    await page.keyboard.press('Escape');
    await givenBack(page, dialog, opener);
    // Shift+Tab from the page behind comes in at the sheet's last control
    await opener.click();
    await expect(page.locator(dialog)).toBeVisible();
    await page.keyboard.press('Shift+Tab');
    await expect(page.locator(dialog).getByRole('button', { name: 'Done' })).toBeFocused();
    await page.keyboard.press('Escape');
    await givenBack(page, dialog, opener);
  });
}

for (const [name, open] of [
  ['the framed app', (page: Page) => app(page, DUO_INNER, '/?do=password')],
  [
    'the website on a phone',
    async (page: Page) => {
      await page.setViewportSize(SITE_PHONE);
      await page.goto('/?do=password');
    },
  ],
] as const) {
  test(`Share as a sheet (${name}): Tab stays inside, and Escape, the cross and a press on the dimmed screen give the focus back to Share`, async ({ page }) => {
    // FRAME-FOCUS-01, 02, 03 (a sheet is a window of its own: FRAME-SHEET-03)
    await open(page);
    await ownerScreen(page);
    const dialog = '[data-testid="share-popover"]';
    const opener = page.getByTestId('share');
    await opener.click();
    await expect(page.locator(dialog)).toBeVisible();
    await expect(page.locator(dialog)).toHaveAttribute('aria-modal', 'true');
    expect(await where(page, dialog)).toBeGreaterThan(0);
    await goesRound(page, dialog);
    await page.keyboard.press('Escape');
    await givenBack(page, dialog, opener);
    await opener.click();
    await expect(page.locator(dialog)).toBeVisible();
    await page.locator(dialog).getByRole('button', { name: 'Close' }).click();
    await givenBack(page, dialog, opener);
    // the dimmed screen right above the sheet
    await opener.click();
    await expect(page.locator(dialog)).toBeVisible();
    const sheet = await page.locator(dialog).boundingBox();
    expect(sheet).not.toBeNull();
    if (!sheet) return;
    await page.mouse.click(sheet.x + sheet.width / 2, sheet.y - 40);
    await givenBack(page, dialog, opener);
  });
}

test('Share as a dropdown is not a window: Tab goes on down the page', async ({ page }) => {
  // FRAME-FOCUS-01 is for windows alone (FRAME-SHEET-03)
  await page.setViewportSize(SITE);
  await page.goto('/?do=password');
  await ownerScreen(page);
  const dialog = '[data-testid="share-popover"]';
  await page.getByTestId('share').click();
  await expect(page.locator(dialog)).toBeVisible();
  await expect(page.locator(dialog)).not.toHaveAttribute('aria-modal');
  let left = false;
  for (let press = 0; press < 40 && !left; press += 1) {
    await page.keyboard.press('Tab');
    left = (await where(page, dialog)) === -1;
  }
  expect(left).toBe(true);
});

test('the map over the whole window: the focus is on Close, Tab stays on the map\'s screen, and Escape gives the focus back to the tile', async ({ page }) => {
  // FRAME-FOCUS-01, 02, 03 (FRAME-SHEET-09 is its geometry)
  await page.setViewportSize(SITE);
  await page.route(/google\.com\/maps|yandex\.com\/map-widget/, (route) => route.fulfill({ contentType: 'text/html', body: '<p>map</p>' }));
  await page.goto('/?do=chat');
  await page.getByTestId('create').click();
  await expect(page.getByTestId('share-overlay')).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('share-done').click();
  await page.getByTestId('share-location').click();
  await page.getByTestId('place-picker').getByRole('radio').last().click();
  await page.getByTestId('place-input').fill('56.22881, 41.29593');
  await page.getByTestId('place-add').click();
  await page.getByTestId('send').click();
  const dialog = '[data-testid="location-full"]';
  const opener = page.getByTestId('location-tile');
  await opener.click();
  await expect(page.locator(dialog)).toBeVisible();
  await expect(page.getByTestId('location-full-close')).toBeFocused();
  // the chat behind the map draws itself again each second: the focus stays on the control the person went to
  await staysOn(page, page.getByTestId('location-zoom-in'));
  await goesRound(page, dialog);
  await page.keyboard.press('Escape');
  await givenBack(page, dialog, opener);
});
