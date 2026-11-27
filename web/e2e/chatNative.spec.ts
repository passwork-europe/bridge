// SPDX-License-Identifier: AGPL-3.0-only
import { expect, test, type Page } from '@playwright/test';

/**
 * The secret chat in the iPhone app feels native: the composer is pinned to the
 * bottom edge and rests on the keyboard when it opens, the head holds equal square icon buttons, and a shared place is a small
 * card with icon actions (no big "Hide map" / "Open in" buttons). The iPad app in a window as narrow as a phone (Slide Over, a
 * narrow Split View) is laid out as the phone is (docs/specs/app-frame.md, FRAME-KBD-03).
 */
type Shell = 'ios' | 'ipados';

test.beforeEach(({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) > 600, 'a window of a phone\'s width only');
});

async function openChat(page: Page, scheme: 'light' | 'dark', shell: Shell = 'ios'): Promise<void> {
  await page.addInitScript((platform) => {
    window.bridgeApp = { platform, server: location.origin };
  }, shell);
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
  await page.goto('/?do=chat');
  await page.getByTestId('create').click();
  await expect(page.getByTestId('share-overlay')).toBeVisible({ timeout: 15_000 });
  const link = new URL(page.url());
  await page.goto('about:blank');
  await page.goto(link.href);
  await expect(page.getByTestId('hide-all')).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(500);
}

const SHELLS: readonly { readonly shell: Shell; readonly name: string }[] = [
  { shell: 'ios', name: 'the iPhone app' },
  { shell: 'ipados', name: 'the iPad app in a window as narrow as a phone' },
];

for (const scheme of ['light', 'dark'] as const) {
  for (const { shell, name } of SHELLS) {
    test(`composer is pinned to the bottom and rests on the keyboard (${name}, ${scheme})`, async ({ page }) => {
      await openChat(page, scheme, shell);
      await expect(page.locator('html')).toHaveAttribute('data-app', shell);
      const edge = async (): Promise<{ bottom: number; screen: number; listScrolls: boolean; pageScrolls: number }> =>
        page.evaluate(() => {
          const list = document.querySelector('[class*="_list_"]');
          return {
            bottom: document.getElementById('composer')?.closest('form')?.getBoundingClientRect().bottom ?? -1,
            screen: document.documentElement.getBoundingClientRect().height,
            listScrolls: list !== null && getComputedStyle(list).overflowY === 'auto',
            pageScrolls: (document.scrollingElement ?? document.documentElement).scrollHeight - window.innerHeight,
          };
        });
      const closed = await edge();
      // the composer's box ends within the home-indicator gap of the screen's foot: not in the middle of the screen
      expect(closed.screen - closed.bottom).toBeLessThanOrEqual(24);
      // exactly 8 pt above the foot where the screen has no home indicator (none is emulated here)
      expect(Math.abs(closed.screen - closed.bottom - 8)).toBeLessThanOrEqual(0.5);
      // the messages scroll inside their list; the page has nothing to scroll
      expect(closed.listScrolls).toBe(true);
      expect(closed.pageScrolls).toBeLessThanOrEqual(0);
      // the keyboard opens: the visible screen is shorter and the composer follows it, never below it
      const visible = Math.round(closed.screen * 0.6);
      await page.evaluate((h) => {
        document.documentElement.style.setProperty('--app-h', `${String(h)}px`);
        document.documentElement.setAttribute('data-keyboard', '');
      }, visible);
      // under reduced motion a change still lands a frame later
      await expect.poll(async () => (await edge()).bottom).toBeLessThanOrEqual(visible);
      const open = await edge();
      expect(open.bottom).toBeLessThanOrEqual(visible);
      // the composer rests 8 pt above the keyboard
      expect(Math.abs(visible - open.bottom - 8)).toBeLessThanOrEqual(0.5);
      expect(open.pageScrolls).toBeLessThanOrEqual(0);
    });
  }

  test(`the head's buttons are equal squares and Share is an icon (${scheme})`, async ({ page }) => {
    await openChat(page, scheme);
    const boxes = await page.evaluate(() =>
      [...document.querySelectorAll('header button')]
        .filter((b) => b.getAttribute('data-testid') !== 'bridge-back')
        .map((b) => {
          const r = b.getBoundingClientRect();
          return { w: Math.round(r.width), h: Math.round(r.height), text: (b.textContent ?? '').trim() };
        }),
    );
    expect(boxes.length).toBeGreaterThanOrEqual(3);
    for (const box of boxes) {
      expect(box.w).toBe(box.h);
      expect(box.w).toBe(boxes[0]?.w);
      expect(box.text).toBe('');
    }
    await expect(page.getByTestId('share')).toHaveAccessibleName('Share');
  });
}

test('a shared place is a small card with icon actions and no big buttons', async ({ page }) => {
  await openChat(page, 'dark');
  await page.getByTestId('share-location').click();
  await page.getByTestId('place-picker').getByRole('radio').last().click();
  await page.getByTestId('place-input').fill('56.22881, 41.29593');
  await page.getByTestId('place-add').click();
  await page.getByTestId('send').click();
  const card = page.getByTestId('location-card');
  await expect(card).toBeVisible();
  const size = await card.boundingBox();
  expect(size && size.height).toBeLessThanOrEqual(160);
  expect(size && size.width).toBeLessThanOrEqual(362);
  // one press on the tile opens the map over the whole window, and the close button comes back to the chat
  await page.route(/google\.com\/maps|yandex\.com\/map-widget/, (route) => route.fulfill({ contentType: 'text/html', body: '<p>map</p>' }));
  await page.getByTestId('location-tile').click();
  await expect(page.getByTestId('location-full')).toBeVisible();
  await page.getByTestId('location-full-close').click();
  await expect(page.getByTestId('location-full')).toBeHidden();
  for (const id of ['location-toggle', 'location-open']) {
    const box = await page.getByTestId(id).boundingBox();
    expect(box && box.width).toBeLessThanOrEqual(44);
    expect(box && box.width).toBeGreaterThanOrEqual(40);
    // the words are there for screen readers only
    const visibleText = await page.getByTestId(id).evaluate((el) => (el.querySelector('span')?.getBoundingClientRect().width ?? 0) <= 1);
    expect(visibleText).toBe(true);
  }
});
