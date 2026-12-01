// SPDX-License-Identifier: AGPL-3.0-only
import { expect, test, type Page } from '@playwright/test';

/** Opens a chat as its owner the way the Mac shortcut does: a fresh load of the link, which lands in the chat. */
async function ownerChat(page: Page, extra = ''): Promise<void> {
  await page.goto('/?do=chat');
  await page.getByRole('button', { name: 'Open secure chat' }).click();
  await expect(page.getByTestId('share-overlay')).toBeVisible({ timeout: 15_000 });
  const link = new URL(page.url());
  await page.goto('about:blank');
  await page.goto(`${link.origin}${link.pathname}${extra}${link.hash}`);
  await expect(page.getByTestId('hide-all')).toBeVisible({ timeout: 15_000 });
  // the card slides in: measure once nothing moves
  await page.waitForFunction(() => document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity || a.playState !== 'running'), undefined, { timeout: 5000 });
  await page.waitForTimeout(150);
}

/** The line under the chat's head runs from the pane's left edge to the card's right edge, both in the page and in the app window. */
async function expectDividerFull(page: Page): Promise<void> {
  const edges = await page.evaluate(() => {
    const list = document.querySelector('[role=log]')!.getBoundingClientRect();
    const pane = document.querySelector('[data-testid=bridge-card] > div')!.getBoundingClientRect();
    const card = document.querySelector('[data-testid=bridge-card]')!.getBoundingClientRect();
    return { listLeft: list.left, listRight: list.right, paneLeft: pane.left, cardRight: card.right };
  });
  // the pane's own left edge is where the guide ends, or the card's when there is no guide; the card's border takes up to 2 px
  expect(Math.abs(edges.listRight - edges.cardRight)).toBeLessThanOrEqual(2);
  expect(Math.abs(edges.listLeft - edges.paneLeft)).toBeLessThanOrEqual(36);
  expect(edges.listLeft).toBeLessThanOrEqual(edges.paneLeft + 2);
}

test('the line under the chat head runs to the card edges in the page', async ({ page }) => {
  await ownerChat(page);
  await expectDividerFull(page);
});

test('the line under the chat head runs to the card edges in the app window', async ({ page }) => {
  await page.addInitScript(() => {
    window.bridgeApp = { platform: 'macos', server: location.origin };
  });
  await ownerChat(page);
  const gap = await page.evaluate(() => {
    const list = document.querySelector('[role=log]')!.getBoundingClientRect();
    const card = document.querySelector('[data-testid=bridge-card]')!.getBoundingClientRect();
    return Math.round(card.right - list.right);
  });
  // no border in the app window: the line meets the window's right edge
  expect(gap).toBe(0);
});

test('a chat the Mac shortcut just made says on a yellow card that the link is copied, and waits under the empty chat', async ({ page }) => {
  await ownerChat(page, '?copied=1');
  const notice = page.getByTestId('chat-copied-notice');
  await expect(notice).toContainText('The chat link is copied');
  await expect(notice).toContainText('Send it to the other person to start the secret chat.');
  await expect(notice).not.toContainText('Waiting');
  expect(page.url()).not.toContain('copied=1');
  // yellow, like the app's other quiet notices, not blue
  const yellow = await page.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.background = 'var(--notice-bg)';
    document.body.append(probe);
    const want = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return getComputedStyle(document.querySelector('[data-testid=chat-copied-notice]')!).backgroundColor === want;
  });
  expect(yellow).toBe(true);
  // under the head, above the messages, from the back arrow's edge; its words stand under the chat's name
  const box = await notice.boundingBox();
  const card = await page.getByTestId('bridge-card').boundingBox();
  const head = await page.locator('[data-testid=bridge-card] header').boundingBox();
  const list = await page.getByRole('log').boundingBox();
  const back = await page.getByTestId('bridge-back').boundingBox();
  const title = await page.getByRole('heading', { name: 'Secure chat' }).boundingBox();
  const words = await notice.locator('p').first().boundingBox();
  expect(box && card && box.x >= card.x && box.x + box.width <= card.x + card.width).toBe(true);
  expect(box && head && list && box.y >= head.y + head.height - 1 && box.y + box.height <= list.y + 1).toBe(true);
  expect(box && back && Math.abs(box.x - back.x) <= 1).toBe(true);
  expect(title && words && Math.abs(title.x - words.x) <= 1).toBe(true);
  // the waiting line sits under "No messages yet", centred on it, with the beating dot
  const waiting = page.getByTestId('chat-waiting');
  await expect(waiting).toContainText('Waiting for the other person…');
  const w = await waiting.boundingBox();
  const empty = await page.getByText('No messages yet').boundingBox();
  expect(w && empty && w.y > empty.y + empty.height && Math.abs(w.x + w.width / 2 - (empty.x + empty.width / 2)) <= 2).toBe(true);
  const dot = await page.getByTestId('chat-waiting-dot').boundingBox();
  expect(dot && w && dot.x >= w.x && dot.x < w.x + 12).toBe(true);
  // it does not go away by itself
  await page.waitForTimeout(8500);
  await expect(notice).toBeVisible();
  const close = await page.getByTestId('chat-copied-close').boundingBox();
  // a touch target of 44 px on a phone, 36 px elsewhere
  const need = (page.viewportSize()?.width ?? 1280) <= 599 ? 44 : 36;
  expect(close && close.width >= need && close.height >= need).toBe(true);
  await page.getByTestId('chat-copied-close').click();
  await expect(notice).toBeHidden();
  // the waiting line stays after the card is closed
  await expect(waiting).toBeVisible();
});

test('under reduced motion the copy card and the waiting line stand still', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await ownerChat(page, '?copied=1');
  await expect(page.getByTestId('chat-copied-notice')).toBeVisible();
  const running = await page.evaluate(() => document.getAnimations().filter((a) => a.effect?.getTiming().iterations === Infinity || a.playState === 'running').length);
  expect(running).toBe(0);
});
