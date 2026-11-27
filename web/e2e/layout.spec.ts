// SPDX-License-Identifier: AGPL-3.0-only
import { expect, test, type Page } from '@playwright/test';

import { ownNetwork } from './network';

/**
 * Layout guard: on every screen of the app, on desktop, tablet and phone,
 * nothing may run off the screen.
 *
 * - The page itself must not scroll sideways.
 * - Every visible box must lie within the viewport, unless it sits inside a
 *   box that clips or scrolls on purpose (an ellipsis field, a scrolling
 *   table) — then that box is the one that must fit.
 * - Every line of text must lie within the viewport under the same rule, so
 *   a long address or code that does not wrap is caught even when its box
 *   looks fine.
 * The page root clips the decorative dot field, so it does not count as a
 * clipping box.
 */
async function expectTidy(page: Page, screen: string): Promise<void> {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => undefined)),
    ),
  );
  const problems = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const out: string[] = [];
    const describe = (el: Element): string => {
      const cls = typeof el.className === 'string' ? el.className.split(' ')[0] ?? '' : '';
      const text = (el.textContent ?? '').trim().slice(0, 40);
      return `<${el.tagName.toLowerCase()}${cls ? ` .${cls}` : ''}> "${text}"`;
    };
    /** The nearest ancestor that clips or scrolls its content, below the page root. */
    const clipper = (el: Element): Element | null => {
      for (let node = el.parentElement; node; node = node.parentElement) {
        if (node.hasAttribute('data-layout-root') || node === document.body) return null;
        const style = getComputedStyle(node);
        if (style.overflowX !== 'visible' || style.overflowY !== 'visible') return node;
      }
      return null;
    };
    const visible = (el: Element): boolean => {
      if (el.closest('.visually-hidden')) return false;
      const style = getComputedStyle(el);
      return style.display !== 'none' && style.visibility !== 'hidden';
    };
    if (document.documentElement.scrollWidth > vw + 1) out.push(`page scrolls sideways: ${String(document.documentElement.scrollWidth)} > ${String(vw)}`);
    // 1. Boxes: anything not inside a clipping / scrolling box must lie within the viewport.
    for (const el of Array.from(document.querySelectorAll('body *'))) {
      if (el.tagName === 'CANVAS' || !visible(el) || getComputedStyle(el).position === 'fixed') continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0 || clipper(el)) continue;
      if (rect.right > vw + 1 || rect.left < -1) out.push(`${describe(el)} sticks out of the screen (${String(Math.round(rect.left))}…${String(Math.round(rect.right))} of 0…${String(vw)})`);
    }
    // 2. Text: every line of text must lie within its clipping box (or the viewport); ellipsis and scrolling boxes are allowed to hide it.
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!parent || !(node.textContent ?? '').trim() || !visible(parent)) continue;
      const own = getComputedStyle(parent);
      if (own.overflowX !== 'visible' || clipper(parent)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const r of Array.from(range.getClientRects())) {
        if (r.width === 0) continue;
        if (r.right > vw + 1 || r.left < -1) {
          out.push(`text "${(node.textContent ?? '').trim().slice(0, 40)}" runs off the screen (${String(Math.round(r.left))}…${String(Math.round(r.right))} of 0…${String(vw)})`);
          break;
        }
      }
    }
    return out.slice(0, 12);
  });
  expect(problems, `${screen}:\n${problems.join('\n')}`).toEqual([]);
}

async function createVia(page: Page, tile: 'password' | 'chat' | 'receive'): Promise<string> {
  await page.goto(`/?do=${tile}`);
  if (tile === 'password') {
    await page.getByLabel('Your secret').fill('db_password=Tr0ub4dor&3 host=10.0.0.12 user=postgres');
    await page.getByRole('button', { name: 'Create bridge' }).click();
  } else if (tile === 'chat') {
    await page.getByRole('button', { name: 'Open secure chat' }).click();
  } else {
    await page.getByRole('button', { name: 'Receive on this device' }).click();
  }
  await expect(page.getByTestId('share-overlay')).toBeVisible({ timeout: 15_000 });
  return page.url();
}

test('static screens fit the viewport', async ({ page }) => {
  for (const path of ['/', '/?do=password', '/?do=file', '/?do=chat', '/?do=receive', '/about', '/developers', '/cases', '/responsible-use', '/privacy', '/connect', '/nowhere', `/b/missing#${'A'.repeat(43)}`, '/b/missing#bad']) {
    await page.goto(path);
    // not 'networkidle': the page keeps its event streams open for good
    await page.waitForLoadState('load');
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);
    await expectTidy(page, path);
  }
  await page.goto('/?do=password');
  await page.getByTestId('options').click();
  await page.getByRole('radio', { name: '10 views', exact: true }).click();
  await expectTidy(page, 'views set to 10, panel open');
  await page.keyboard.press('Escape');
  await expectTidy(page, 'views set to 10');
  await page.goto('/');
  await page.getByRole('contentinfo').getByRole('radio', { name: 'Dark', exact: true }).click();
  await expectTidy(page, 'dark theme');
});

test('share screens fit the viewport on every tab, with the code still loading and loaded', async ({ page }) => {
  // a network of the test's own (network.ts): the Nearby tab lists no other test's pages, whose rows would come and go under the measuring
  await page.context().setExtraHTTPHeaders(ownNetwork());
  for (const tile of ['password', 'chat', 'receive'] as const) {
    await createVia(page, tile);
    await expectTidy(page, `${tile}: link tab`);
    await page.getByRole('tab', { name: 'QR code' }).click();
    await expectTidy(page, `${tile}: QR tab`);
    await page.getByRole('tab', { name: 'Code', exact: true }).click();
    await expectTidy(page, `${tile}: connect tab, code loading`);
    await expect(page.getByTestId('connect-code')).toHaveText(/^[A-Z]{3}-[A-Z]{3}$/);
    await expect(page.getByTestId('connect-code-cells')).toHaveAttribute('aria-busy', 'false');
    await expectTidy(page, `${tile}: connect tab, code shown`);
    await page.getByRole('tab', { name: 'Nearby' }).click();
    await expect(page.getByTestId('nearby')).toBeVisible();
    await expectTidy(page, `${tile}: nearby tab`);
  }
});

test('bridge screens fit the viewport for owner and recipient', async ({ page, browser }) => {
  const viewport = page.viewportSize() ?? { width: 1280, height: 900 };
  const link = await createVia(page, 'password');
  await page.getByRole('button', { name: 'Done' }).click();
  await expectTidy(page, 'owner: shared secret');
  const guestContext = await browser.newContext({ viewport });
  const guest = await guestContext.newPage();
  await guest.goto(link);
  await expectTidy(guest, 'recipient: sealed secret');
  await guest.getByTestId('reveal-secret').click();
  await expect(guest.getByTestId('message-text')).toHaveText(/db_password/, { timeout: 10_000 });
  await expectTidy(guest, 'recipient: secret');
  await guestContext.close();

  const chatLink = await createVia(page, 'chat');
  const other = await (await browser.newContext({ viewport })).newPage();
  await other.goto(chatLink);
  await other.getByTestId('open-bridge').click();
  await expect(page.getByRole('heading', { name: 'Secure chat' })).toBeVisible({ timeout: 10_000 });
  await other.getByRole('textbox', { name: 'Message' }).fill('a-very-long-token-without-spaces-'.repeat(4));
  await other.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByTestId('message')).toHaveCount(1, { timeout: 10_000 });
  await expectTidy(page, 'owner: chat with a long message');
  await expectTidy(other, 'recipient: chat');
});
