// SPDX-License-Identifier: AGPL-3.0-only
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { createHash, randomBytes } from 'node:crypto';

import { anotherNetwork, ownNetwork } from './network';

async function expectAccessible(page: Page): Promise<void> {
  // Let entrance animations settle so axe measures the final colours: wait until no finite
  // animation runs, twice over a short pause, since a screen can start a new one as it updates.
  const settled = (): Promise<unknown> =>
    page.waitForFunction(() => document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity || a.playState !== 'running'), undefined, { timeout: 5000 });
  await settled();
  await page.waitForTimeout(150);
  await settled();
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
}

async function createBridge(page: Page, secret: string): Promise<string> {
  await page.goto('/');
  await page.getByTestId('tile-password').click();
  await page.getByLabel('Your secret').fill(secret);
  await page.getByRole('button', { name: 'Create bridge' }).click();
  await expect(page.getByTestId('share-overlay')).toBeVisible({ timeout: 15_000 });
  return page.url();
}

test('home, about, developers and connect pages render without accessibility violations', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('What would you like to send?')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(0);
  await expectAccessible(page);
  for (const tile of ['password', 'chat', 'receive']) {
    await page.getByTestId(`tile-${tile}`).click();
    await expect(page.getByTestId('back')).toBeVisible();
    if (tile !== 'receive') {
      await expect(page.getByTestId('options')).toBeVisible();
      // the expiry-and-views panel is accessible too
      await page.getByTestId('options').click();
      await expect(page.getByRole('radiogroup', { name: 'Expires in' })).toBeVisible();
      await expectAccessible(page);
      await page.keyboard.press('Escape');
    }
    await expectAccessible(page);
    await page.getByTestId('back').click();
  }
  // “How Bridge works” opens as a window — from “Why it’s safe” on every device (on a phone it sits in the folded
  // overview at the foot of the card); the old /about address lands there too
  const fold = page.getByTestId('flow-guide-toggle');
  // the fold is there only on the phone site; elsewhere it may flash before the layout settles
  if (await fold.isVisible()) await fold.click({ timeout: 3000 }).catch(() => undefined);
  await page.getByTestId('how-more').click();
  const how = page.getByRole('dialog', { name: 'Only the two devices can read it' });
  await expect(how).toBeVisible();
  await expectAccessible(page);
  await page.keyboard.press('Escape');
  await expect(how).toBeHidden();
  await page.goto('/about');
  await expect(page).toHaveURL(/\/$/);
  await expect(how).toBeVisible();
  await page.goto('/developers');
  await expect(page.getByRole('heading', { name: 'API Reference' })).toBeVisible();
  await expectAccessible(page);
  await page.goto('/cases');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('shouldn’t stay in a chat');
  await expect(page.getByTestId('case')).toHaveCount(7);
  await expectAccessible(page);
  await page.goto('/connect');
  await expect(page.getByRole('heading', { name: 'Enter the code' })).toBeVisible();
  await expectAccessible(page);
});

test('on a phone the header has a menu beside the source; elsewhere the links stand in the header', async ({ page }) => {
  await page.goto('/');
  const button = page.getByTestId('menu-button');
  if (!(await button.isVisible())) {
    await expect(page.getByTestId('nav-cases')).toBeVisible();
    return;
  }
  // two plain 48 px targets side by side, glyphs 24 px, each glyph on its centre
  const boxes = await page.evaluate(() =>
    ['menu-button', 'source-link'].map((id) => {
      const box = document.querySelector(`[data-testid=${id}]`)!.getBoundingClientRect();
      const icon = document.querySelector(`[data-testid=${id}] svg`)!.getBoundingClientRect();
      return { left: box.left, right: box.right, width: box.width, height: box.height, dx: icon.left + icon.width / 2 - (box.left + box.width / 2), dy: icon.top + icon.height / 2 - (box.top + box.height / 2) };
    }),
  );
  for (const box of boxes) {
    expect(box.width).toBe(box.height);
    expect(Math.abs(box.dx)).toBeLessThan(0.5);
    expect(Math.abs(box.dy)).toBeLessThan(0.5);
  }
  expect(boxes[0]!.width).toBe(48);
  expect(boxes[1]!.left - boxes[0]!.right).toBe(0);
  await button.click();
  const menu = page.getByRole('navigation', { name: 'Menu' });
  await expect(menu).toBeVisible();
  await expectAccessible(page);
  await menu.getByRole('link', { name: /For developers/ }).click();
  await expect(page).toHaveURL(/\/developers$/);
  await expect(menu).toBeHidden();
});

test('developers: choosing an endpoint group or a language does not move the buttons', async ({ page }) => {
  await page.goto('/developers');
  await page.evaluate(async () => document.fonts.ready.then(() => undefined));
  const groups = page.getByRole('group', { name: 'Endpoint groups' }).getByRole('button');
  const tabs = page.getByRole('tablist', { name: 'Code samples' }).getByRole('tab');
  const boxes = async (list: typeof groups): Promise<string[]> =>
    list.evaluateAll((items) => items.map((item) => `${String(Math.round(item.getBoundingClientRect().left * 10))}:${String(Math.round(item.getBoundingClientRect().width * 10))}`));
  for (const list of [groups, tabs]) {
    const before = await boxes(list);
    const count = await list.count();
    for (let index = 0; index < count; index += 1) {
      await list.nth(index).click();
      expect(await boxes(list)).toEqual(before);
    }
  }
});

test('the download window: the Mac button downloads the file, a quiet line under it, iPhone and iPad as coming, nothing else', async ({ page }) => {
  // no note beside the dmg and no appcast: the line has no version
  await page.route('**/download/Bridge.json', (route) => route.fulfill({ status: 404, body: '' }));
  await page.route('**/download/appcast.xml', (route) => route.fulfill({ status: 404, body: '' }));
  await page.goto('/');
  const menu = page.getByTestId('menu-button');
  if (await menu.isVisible()) {
    await menu.click();
    await page.getByRole('navigation', { name: 'Menu' }).getByRole('button', { name: /Download/ }).click();
  } else {
    await page.getByTestId('header-app').click();
  }
  const dialog = page.getByTestId('download-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Mac app as a file')).toHaveCount(0);
  await expect(dialog.locator('a[href*="apple.com"], a[target="_blank"]')).toHaveCount(0);
  await expect(dialog.getByTestId('download-soon')).toContainText('iPhone and iPad');
  await expect(dialog.getByTestId('download-soon')).toContainText('Soon');
  const main = dialog.getByTestId('download-main');
  // on a Mac the button is the file itself; elsewhere there is no button
  if ((await main.count()) > 0) {
    await expect(main).toHaveAttribute('href', '/download/Bridge.dmg');
    await expect(main).toHaveAttribute('download', 'Bridge.dmg');
    await expect(dialog.getByTestId('download-caption')).toHaveText('Bridge.dmg · macOS 13 or later · notarized by Apple');
  }
  await expectAccessible(page);
});

test('the download window falls back to the version the appcast publishes when there is no note beside the dmg, and to the old line when it cannot be had', async ({ browser, viewport }) => {
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';
  const feed = (version: string): string =>
    `<?xml version="1.0" encoding="utf-8"?><rss version="2.0" xmlns:sparkle="http://www.andymatuschak.org/xml-namespaces/sparkle"><channel><item><title>Bridge ${version}</title><sparkle:version>1</sparkle:version><sparkle:shortVersionString>${version}</sparkle:shortVersionString><sparkle:minimumSystemVersion>13.0</sparkle:minimumSystemVersion></item></channel></rss>`;
  for (const scheme of ['light', 'dark'] as const) {
    for (const answer of ['version', 'broken', 'missing'] as const) {
      const context = await browser.newContext({ userAgent: mac, viewport: viewport ?? { width: 1280, height: 800 }, colorScheme: scheme });
      const page = await context.newPage();
      await page.route('**/download/Bridge.json', (route) => route.fulfill({ status: 404, body: '' }));
      await page.route('**/download/appcast.xml', (route) =>
        answer === 'version' ? route.fulfill({ status: 200, contentType: 'application/xml', body: feed('0.31.19') }) : answer === 'broken' ? route.fulfill({ status: 200, contentType: 'application/xml', body: feed('latest') }) : route.fulfill({ status: 404, body: '' }),
      );
      await page.goto('/');
      const menu = page.getByTestId('menu-button');
      if (await menu.isVisible()) {
        await menu.click();
        await page.getByRole('navigation', { name: 'Menu' }).getByRole('button', { name: /Download/ }).click();
      } else {
        await page.getByTestId('header-app').click();
      }
      const dialog = page.getByTestId('download-dialog');
      await expect(dialog.getByTestId('download-main')).toBeVisible();
      const caption = dialog.getByTestId('download-caption');
      if (answer === 'version') await expect(caption).toHaveText('Bridge.dmg · 0.31.19 · macOS 13 or later · notarized by Apple');
      else {
        await page.waitForTimeout(400);
        await expect(caption).toHaveText('Bridge.dmg · macOS 13 or later · notarized by Apple');
      }
      await expectAccessible(page);
      await context.close();
    }
  }
});

test('a modal stands out by contrast: a strong shade behind it and a light neutral shadow, no glow', async ({ page }) => {
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('/');
    const menu = page.getByTestId('menu-button');
    if (await menu.isVisible()) {
      await menu.click();
      await page.getByRole('navigation', { name: 'Menu' }).getByRole('button', { name: /Download/ }).click();
    } else {
      await page.getByTestId('header-app').click();
    }
    const dialog = page.getByTestId('download-dialog');
    await expect(dialog).toBeVisible();
    await page.waitForTimeout(400);
    const look = await dialog.evaluate((modal) => ({ shadow: getComputedStyle(modal).boxShadow, dim: getComputedStyle(modal.parentElement as Element).backgroundColor }));
    // a strong shade behind the window, and a light neutral shadow: no white glow, no hairline
    expect(look.dim).toBe(scheme === 'dark' ? 'rgba(0, 0, 0, 0.72)' : 'rgba(20, 22, 26, 0.5)');
    expect(look.shadow).not.toMatch(/rgba\(255, 255, 255/);
  }
});

test('the Bridge tile is the inverse of the page: graphite with a white mark on a light page, light with a dark mark on a dark page', async ({ page }) => {
  const look = async (): Promise<{ top: string; mark: string }> =>
    page.getByTestId('cases-hub').evaluate((hub) => {
      const svg = hub.querySelector('[class*=core] svg');
      if (svg === null) throw new Error('no tile');
      return { top: getComputedStyle(svg.querySelector('stop') as Element).stopColor, mark: getComputedStyle(svg.querySelector('g') as Element).stroke };
    });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/cases');
  expect(await look()).toEqual({ top: 'rgb(30, 32, 36)', mark: 'rgb(255, 255, 255)' });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/cases');
  expect(await look()).toEqual({ top: 'rgb(255, 255, 255)', mark: 'rgb(27, 32, 48)' });
});

test('a request that gets no answer shows one calm banner and no notice on top of it, in both themes, axe clean', async ({ page }) => {
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.route('**/api/bridges', (route) => (route.request().method() === 'POST' ? route.abort('connectionrefused') : route.continue()));
    await page.goto('/?do=chat');
    await page.getByRole('button', { name: 'Open secure chat' }).click();
    const note = page.getByTestId('error-note');
    await expect(note).toBeVisible();
    await expect(note).toContainText("Can't reach the bridge");
    await expect(note).toContainText('Check your connection and press Open secure chat again.');
    // an error appears once: no toast says the same
    await expect(page.getByRole('status').filter({ hasText: 'could not reach' })).toHaveCount(0);
    await expect(page.getByText(/We could not reach the bridge/)).toHaveCount(0);
    await expectAccessible(page);
    await page.unroute('**/api/bridges');
  }
});

test('an expired bridge has three tiny flies about its title: they move, they are hidden from screen readers, the page stays axe clean in both themes, and they sit still under reduced motion', async ({ page }) => {
  await page.route('**/api/bridges/**', (route) => route.fulfill({ status: 410, contentType: 'application/json', body: JSON.stringify({ error: 'expired', message: 'This bridge has expired.' }) }));
  const flies = page.getByTestId('fly');
  const spots = async (): Promise<string[]> => flies.evaluateAll((items) => items.map((item) => (item as HTMLElement).style.transform));
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'no-preference' });
    await page.goto('/b/AbCdEfGhIjKlMnOp#AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
    await expect(page.getByTestId('status')).toContainText('Bridge expired');
    await expect(flies).toHaveCount(3);
    for (const fly of await flies.all()) await expect(fly).toHaveAttribute('aria-hidden', 'true');
    // they fly: the transforms change within a few seconds
    const first = await spots();
    await expect.poll(async () => (await spots()).join('|'), { timeout: 8000 }).not.toBe(first.join('|'));
    // not white in dark: the body is a mid grey
    const body = await page.locator('[data-testid=fly] ellipse').last().evaluate((el) => getComputedStyle(el).fill);
    expect(body).toBe(scheme === 'dark' ? 'rgb(107, 113, 124)' : 'rgb(74, 77, 85)');
    await expectAccessible(page);
  }
  // under reduced motion they sit at fixed spots
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.goto('/b/ZyXwVuTsRqPoNmLk#AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
  await expect(flies).toHaveCount(3);
  const still = await spots();
  await page.waitForTimeout(1200);
  expect(await spots()).toEqual(still);
  // an old link lands on not_found (the server removes what expired): the same title and the same flies
  await page.route('**/api/bridges/**', (route) => route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'not_found', message: 'Not found' }) }));
  await page.goto('/b/QrStUvWxYzAbCdEf#AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
  await expect(page.getByTestId('status')).toContainText('Bridge expired');
  await expect(page.getByTestId('status')).toContainText('This bridge has expired or was already removed. Nothing is left on the server.');
  await expect(flies).toHaveCount(3);
  // every other status has none
  const others: readonly (readonly [number, string, string])[] = [
    [410, 'view_limit', 'View limit reached'],
    [429, 'rate_limited', 'Too many requests'],
    [500, 'internal', 'Bridge unavailable'],
  ];
  let n = 0;
  for (const [status, error, title] of others) {
    n += 1;
    await page.route('**/api/bridges/**', (route) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ error, message: 'x' }) }));
    await page.goto(`/b/Other${String(n)}AbCdEfGhIj#AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA`);
    await expect(page.getByTestId('status')).toContainText(title);
    await expect(flies).toHaveCount(0);
  }
});

test('in the app window the foot of the first screen is one line: Settings, “Visible nearby …” and “Have a code?” share a centre', async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) <= 900, 'the sidebar and its Settings row are for a wide window');
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    // the Mac keeps the Settings row in the sidebar; on an iPad it moves to the rail of controls (duo.spec.ts)
    for (const platform of ['macos']) {
      await page.addInitScript((kind) => {
        (window as unknown as { bridgeApp: unknown }).bridgeApp = { platform: kind, server: window.location.origin };
      }, platform);
      await page.goto('/');
      await expect(page.getByTestId('nearby-badge')).toContainText('Visible nearby');
      const centres = async (): Promise<{ settings: number; nearby: number; code: number }> =>
        page.evaluate(() => {
          const centre = (id: string): number => {
            const element = document.querySelector(`[data-testid=${id}]`);
            if (element === null) throw new Error(`missing ${id}`);
            const box = element.getBoundingClientRect();
            return box.top + box.height / 2;
          };
          return { settings: centre('app-settings-row'), nearby: centre('nearby-badge'), code: centre('go-connect') };
        });
      // the page settles first (its content glides in), then the three share one centre
      await expect.poll(async () => { const c = await centres(); return Math.max(Math.abs(c.nearby - c.settings), Math.abs(c.code - c.settings)); }, { timeout: 5000 }).toBeLessThanOrEqual(1);
    }
  }
});

test('the page has no horizontal overflow', async ({ page }) => {
  for (const path of ['/', '/about', '/?do=password', '/?do=file', '/?do=chat', '/developers', '/cases', '/connect', '/nowhere']) {
    await page.goto(path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
});

test('the key leaves the address bar once the bridge has opened: a reload still works, a new tab has no key', async ({ page, browser }) => {
  const link = await createBridge(page, 'the key is not left in the address');
  const bridgeId = link.split('/b/')[1]?.split('#')[0] ?? '';
  // the owner's share screen still shows the link, and the address holds the key until it is closed
  expect(page.url()).toContain('#');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('Your secret is shared')).toBeVisible();
  await expect.poll(() => new URL(page.url()).hash).toBe('');
  expect(new URL(page.url()).pathname).toBe(`/b/${bridgeId}`);
  // a reload goes on working from this tab's session
  await page.reload();
  // the browser keeps the page's state over a reload, so the share screen is back; its link is made from the tab's session
  await expect(page.getByRole('heading', { name: 'Share this bridge' })).toBeVisible();
  await expect(page.getByText(new RegExp(`/b/${bridgeId}#[A-Za-z0-9_-]{43}`))).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('Your secret is shared')).toBeVisible();
  await expect.poll(() => new URL(page.url()).hash).toBe('');
  await page.getByTestId('message').first().getByRole('button', { name: 'Show secret' }).click();
  await expect(page.getByTestId('message-text')).toContainText('the key is not left in the address');

  // the recipient: the key leaves the address as soon as it has opened, and a reload still opens the bridge
  const guestContext = await browser.newContext();
  const guest = await guestContext.newPage();
  await guest.goto(link);
  await expect(guest.getByText('Someone shared a secret with you')).toBeVisible();
  await expect.poll(() => new URL(guest.url()).hash).toBe('');
  await guest.getByRole('button', { name: 'Open secret' }).click();
  await expect(guest.getByTestId('message-text')).toBeVisible();
  await guest.reload();
  await expect(guest.getByTestId('message-text')).toBeVisible();

  // copying the address after that gives no key: a new tab (a new session) cannot open it
  const strangerContext = await browser.newContext();
  const stranger = await strangerContext.newPage();
  await stranger.goto(guest.url());
  await expect(stranger.getByText('Invalid bridge link')).toBeVisible();
  await expect(stranger.getByTestId('message-text')).toHaveCount(0);
});

test('no security policy is violated on the main screens: no inline style element, no unsafe sink', async ({ page, browser }) => {
  // styles from files only, and Trusted Types as a report: a violation of either fires this event in the page
  const watch = async (target: Page): Promise<void> => {
    await target.addInitScript(() => {
      (window as unknown as { __violations: string[] }).__violations = [];
      document.addEventListener('securitypolicyviolation', (event) => {
        (window as unknown as { __violations: string[] }).__violations.push(`${event.violatedDirective} ${event.blockedURI} ${event.sample}`);
      });
    });
  };
  const violations = (target: Page): Promise<string[]> => target.evaluate(() => (window as unknown as { __violations?: string[] }).__violations ?? []);
  await watch(page);
  for (const path of ['/', '/developers', '/connect', '/cases', '/?do=password', '/?do=chat', '/?do=receive']) {
    await page.goto(path);
    await expect(page.locator('#root')).not.toBeEmpty();
    await page.waitForTimeout(300);
    expect(await violations(page), path).toEqual([]);
  }
  const link = await createBridge(page, 'a secret that touches every screen');
  expect(await violations(page), 'share screen').toEqual([]);
  await page.getByRole('tab', { name: 'QR code' }).click();
  await page.getByRole('tab', { name: 'Code', exact: true }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('Your secret is shared')).toBeVisible();
  expect(await violations(page), 'owner view').toEqual([]);

  const guestContext = await browser.newContext();
  const guest = await guestContext.newPage();
  await watch(guest);
  await guest.goto(link);
  await guest.getByRole('button', { name: 'Open secret' }).click();
  await expect(guest.getByTestId('message-text')).toBeVisible();
  await guest.waitForTimeout(500);
  expect(await violations(guest), 'recipient view').toEqual([]);

  // the watch itself works: an injected style element is refused, and a write to innerHTML is reported
  await guest.evaluate(() => {
    document.head.append(Object.assign(document.createElement('style'), { textContent: 'i { color: red }' }));
    document.createElement('div').innerHTML = '<i></i>';
  });
  const seen = (await violations(guest)).join('\n');
  expect(seen).toContain('style-src-elem');
  expect(seen).toContain('require-trusted-types-for');
});

test('share a secret by link: owner creates, recipient reads it (read-only), owner deletes', async ({ page, browser }) => {
  const link = await createBridge(page, 'hunter2 is my secret');
  expect(link).toMatch(/\/b\/[A-Za-z0-9_-]+#[A-Za-z0-9_-]{43}$/);

  // the link contains the key; the server only ever saw ciphertext
  const bridgeId = link.split('/b/')[1]?.split('#')[0] ?? '';
  const ownerToken = await page.evaluate((id) => localStorage.getItem(`bridge.owner.${id}`), bridgeId);
  const raw = await page.request.get(`/api/bridges/${bridgeId}`, { headers: { authorization: `Bearer ${ownerToken ?? ''}` } });
  expect(JSON.stringify(await raw.json())).not.toContain('hunter2');

  await page.getByRole('button', { name: 'Copy' }).click();
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
  await page.getByRole('tab', { name: 'QR code' }).click();
  await expect(page.getByAltText('QR code of the secure link')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('Your secret is shared')).toBeVisible();
  await expect(page.getByTestId('views')).toHaveText('0/1');
  await expectAccessible(page);

  const guestContext = await browser.newContext();
  const guest = await guestContext.newPage();
  await guest.goto(link);
  // the link alone shows the card, sealed, and spends nothing
  await expect(guest.getByText('Someone shared a secret with you')).toBeVisible();
  await expect(guest.getByTestId('sealed-text')).toBeVisible();
  await expect(page.getByTestId('views')).toHaveText('0/1');
  await guest.getByRole('button', { name: 'Open secret' }).click();
  await expect(guest.getByTestId('views')).toHaveText('1/1');
  await expect(page.getByTestId('views')).toHaveText('1/1'); // live update on the owner side
  const message = guest.getByTestId('message').first();
  // the secret decrypts in front of the recipient
  // the eye on the sealed card was pressed, so the text is there to read
  await expect(message.getByTestId('message-text')).toHaveText('hunter2 is my secret', { timeout: 5000 });
  await expect(message.getByTestId('message-text').locator('[data-decrypting="false"]')).toBeVisible();
  await message.getByRole('button', { name: 'Hide secret' }).click();
  await expect(message).not.toContainText('hunter2');
  await message.getByRole('button', { name: 'Show secret' }).click();
  await expect(message).toContainText('hunter2 is my secret');
  // read-only: no composer for the recipient, and the API refuses a reply with the claim token
  await expect(guest.getByRole('textbox', { name: 'Message' })).toHaveCount(0);
  const claimToken = await guest.evaluate((id) => sessionStorage.getItem(`bridge.claim.${id}`), bridgeId);
  const refused = await guest.request.post(`/api/bridges/${bridgeId}/messages`, { headers: { authorization: `Bearer ${claimToken ?? ''}` }, data: { id: 'AAAAAAAAAAAAAAAAAAAAAA', kind: 'text', body: 'AAAA' } });
  expect(refused.status()).toBe(403);
  await expectAccessible(guest);

  // a third reader is refused
  const thirdContext = await browser.newContext();
  const third = await thirdContext.newPage();
  await third.goto(link);
  await expect(third.getByText('View limit reached')).toBeVisible();
  await thirdContext.close();

  // a reload does not spend a second view
  await guest.reload();
  await expect(guest.getByText('Someone shared a secret with you')).toBeVisible();

  await page.getByRole('button', { name: 'Delete bridge' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete bridge' }).click();
  await expect(page.getByText('What would you like to send?')).toBeVisible();
  await expect(guest.getByText('Bridge deleted')).toBeVisible();
  await guestContext.close();
});

test('cases: a chip under the pointer leans toward the logo and a bright arc lights; no line is drawn to it', async ({ page, isMobile }) => {
  test.skip(isMobile, 'hover only');
  await page.goto('/cases');
  const hub = page.getByTestId('cases-hub');
  const chip = hub.getByRole('button', { name: 'Your terms' });
  await expect(hub.locator('line')).toHaveCount(0);
  const slot = chip.locator('xpath=ancestor::span[contains(@class,"slot")]');
  const before = await slot.evaluate((node) => getComputedStyle(node).translate);
  await chip.hover({ force: true });
  await expect.poll(async () => slot.evaluate((node) => getComputedStyle(node).translate)).not.toBe(before);
  const lit = await hub.locator('svg g').evaluateAll((groups) => groups.filter((group) => Number(getComputedStyle(group).opacity) > 0.9).length);
  expect(lit).toBe(1);
});

test('on a phone the owner sees the secret with two icon buttons, one main Share button and two quiet actions in line', async ({ page }) => {
  await createBridge(page, 'phone layout secret');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('Your secret is shared')).toBeVisible();
  const phone = (page.viewportSize()?.width ?? 1440) <= 599;
  const copy = page.getByTestId('copy-secret');
  if (!phone) {
    await expect(copy).toContainText('Copy');
    await expect(page.getByRole('button', { name: 'Delete message' })).toBeVisible();
    return;
  }
  // the plate: the text, the eye and copy, all on one centre line; the single item's own trash is gone
  await expect(copy).toHaveAccessibleName('Copy');
  await expect(page.getByRole('button', { name: 'Delete message' })).toBeHidden();
  const boxes = await page.evaluate(() => {
    const rect = (selector: string): DOMRect => {
      const element = document.querySelector(selector);
      if (element === null) throw new Error(`missing ${selector}`);
      return element.getBoundingClientRect();
    };
    const box = (id: string): { left: number; right: number; mid: number; width: number; height: number } => {
      const r = rect(`[data-testid=${id}]`);
      return { left: r.left, right: r.right, mid: (r.top + r.bottom) / 2, width: r.width, height: r.height };
    };
    const eye = rect('button[aria-label="Show secret"]');
    return { copy: box('copy-secret'), text: box('message-text'), eye: { mid: (eye.top + eye.bottom) / 2, width: eye.width, height: eye.height, right: eye.right }, share: box('share'), del: box('delete-bridge'), another: box('new-bridge'), item: box('message') };
  });
  expect(boxes.copy.width).toBeCloseTo(44, 0);
  expect(boxes.copy.height).toBeCloseTo(44, 0);
  expect(boxes.eye.width).toBeCloseTo(44, 0);
  expect(Math.abs(boxes.copy.mid - boxes.eye.mid)).toBeLessThan(0.5);
  expect(Math.abs(boxes.copy.mid - boxes.text.mid)).toBeLessThan(0.5);
  expect(boxes.copy.right).toBeLessThan(boxes.item.right);
  // Share spans the card's inner width and is as tall as the other main buttons
  expect(boxes.share.height).toBe(46);
  expect(Math.abs(boxes.share.left - boxes.item.left)).toBeLessThan(0.5);
  expect(Math.abs(boxes.share.right - boxes.item.right)).toBeLessThan(0.5);
  // the two quiet actions share one centre line, the words flush with the card's inner edges
  expect(Math.abs(boxes.del.mid - boxes.another.mid)).toBeLessThan(0.5);
  expect(boxes.del.left).toBeGreaterThan(boxes.another.right);
  await expectAccessible(page);
});

test('a pasted password goes on a plate with a note under it; the recipient sees the plate, dots first', async ({ page, browser }) => {
  await page.goto('/?do=password');
  const field = page.getByLabel('Your secret');
  await field.click();
  // paste, as from a password manager
  await field.evaluate((element) => {
    const data = new DataTransfer();
    data.setData('text/plain', 'vT7#qL9!xR2@mK4s');
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  const plate = page.getByTestId('password-plate');
  await expect(plate.getByTestId('password-dots')).toBeVisible();
  await expect(field).toHaveAttribute('placeholder', 'Add a note — optional');
  await field.fill('Staging server, user deploy');
  await plate.getByRole('button', { name: 'Show password' }).click();
  await expect(plate.getByTestId('password-text')).toHaveText('vT7#qL9!xR2@mK4s');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Create bridge' }).click();
  await expect(page.getByTestId('share-overlay')).toBeVisible({ timeout: 15_000 });
  const link = (await page.getByTestId('share-link').getAttribute('title')) ?? '';

  const guest = await (await browser.newContext()).newPage();
  await guest.goto(link);
  await guest.getByTestId('reveal-secret').click();
  const message = guest.getByTestId('message').first();
  await expect(message.getByTestId('password-note')).toHaveText('Staging server, user deploy', { timeout: 10_000 });
  await expect(message.getByTestId('password-text')).toHaveText('vT7#qL9!xR2@mK4s');
  await expectAccessible(guest);
  await guest.context().close();
});

test('a password is set in the password face, where every character differs: typed in the field and on the plate', async ({ page }) => {
  await page.goto('/?do=password');
  const field = page.getByLabel('Your secret');
  const face = async (locator: typeof field): Promise<string> => locator.evaluate((element) => getComputedStyle(element).fontFamily);
  await field.fill('plain words for a note');
  expect(await face(field)).not.toContain('Atkinson');
  await field.fill('Tr0u');
  expect(await face(field)).toContain('Atkinson Hyperlegible Mono');
  await field.fill('Il1O0o5S8B-rnm');
  expect(await face(field)).toContain('Atkinson Hyperlegible Mono');
  await page.evaluate(async () => document.fonts.load("16px 'Atkinson Hyperlegible Mono'"));
  expect(await page.evaluate(() => document.fonts.check("16px 'Atkinson Hyperlegible Mono'"))).toBe(true);
  await field.fill('');
  await field.evaluate((element) => {
    const data = new DataTransfer();
    data.setData('text/plain', 'vT7#qL9!xR2@mK4s');
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  const plate = page.getByTestId('password-plate');
  await plate.getByRole('button', { name: 'Show password' }).click();
  expect(await face(plate.getByTestId('password-text'))).toContain('Atkinson Hyperlegible Mono');
});

test('receive on this device: the other side sends into an empty two-way channel', async ({ page, browser }) => {
  await page.goto('/');
  await page.getByTestId('tile-receive').click();
  await page.getByRole('button', { name: 'Receive on this device' }).click();
  await expect(page.getByTestId('share-overlay')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('waiting')).toContainText('Waiting for the other device');
  await expectAccessible(page);
  const link = page.url();

  const otherContext = await browser.newContext();
  const other = await otherContext.newPage();
  await other.goto(link);
  await other.getByTestId('open-bridge').click();
  await expect(other.getByText('Someone opened a secure chat with you')).toBeVisible();
  // the owner's screen switches to the channel as soon as the other device shows up
  await expect(page.getByText('Receiving on this device')).toBeVisible({ timeout: 10_000 });
  await other.getByRole('textbox', { name: 'Message' }).fill('apple-id: correct horse battery staple');
  await other.getByRole('button', { name: 'Send', exact: true }).click();
  const received = page.getByTestId('message').first();
  await expect(received.getByTestId('message-text')).toHaveText('apple-id: correct horse battery staple', { timeout: 10_000 });
  // a moment after the first message the steps give way to the channel details; check the page once they are in
  await expect(page.getByTestId('chat-details')).toBeVisible({ timeout: 10_000 });
  await expectAccessible(page);
  await expectAccessible(other);

  await page.getByRole('textbox', { name: 'Message' }).fill('got it');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(other.getByTestId('message')).toHaveCount(2);
  await expect(other.getByTestId('message').nth(1).getByTestId('message-text')).toHaveText('got it', { timeout: 10_000 });
  await otherContext.close();
});

test('secure chat: both sides talk in a private room', async ({ page, browser }) => {
  await page.goto('/?do=chat');
  await expect(page.getByRole('heading', { name: 'Open a secure chat' })).toBeVisible();
  await page.getByRole('button', { name: 'Open secure chat' }).click();
  await expect(page.getByTestId('share-overlay')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('heading', { name: 'Invite the other person' })).toBeVisible();
  await expectAccessible(page);
  const link = page.url();
  const otherContext = await browser.newContext();
  const other = await otherContext.newPage();
  await other.goto(link);
  await other.getByTestId('open-bridge').click();
  await expect(other.getByText('Someone opened a secure chat with you')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Secure chat' })).toBeVisible({ timeout: 10_000 });
  await page.getByRole('textbox', { name: 'Message' }).fill('hello from the owner');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(other.getByTestId('message').first().getByTestId('message-text')).toHaveText('hello from the owner', { timeout: 10_000 });
  await other.getByRole('textbox', { name: 'Message' }).fill('and back');
  await other.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByTestId('message').nth(1).getByTestId('message-text')).toHaveText('and back', { timeout: 10_000 });
  await otherContext.close();
});

test('share a file: the recipient downloads the decrypted original', async ({ page, browser }) => {
  await page.goto('/?do=file');
  await page.getByLabel('Choose a file').setInputFiles({ name: 'id_rsa', mimeType: 'application/octet-stream', buffer: Buffer.from('-----BEGIN OPENSSH PRIVATE KEY-----\nabc\n') });
  await expect(page.getByText(/id_rsa/)).toBeVisible();
  await expect(page.getByTestId('file-chip')).toContainText('Added');
  await page.getByRole('button', { name: 'Create bridge' }).click();
  await expect(page.getByTestId('share-overlay')).toBeVisible({ timeout: 15_000 });
  const link = page.url();

  const guestContext = await browser.newContext({ acceptDownloads: true });
  const guest = await guestContext.newPage();
  await guest.goto(link);
  // sealed: a generic file, no name, until Download is pressed
  await expect(guest.getByTestId('sealed-file')).not.toContainText('id_rsa');
  await expect(guest.getByTestId('sealed-file')).toContainText('Encrypted file');
  await expect(guest.getByTestId('sealed-file')).toContainText('Name and size show once it is open');
  const [download] = await Promise.all([guest.waitForEvent('download'), guest.getByTestId('download-sealed').click()]);
  expect(download.suggestedFilename()).toBe('id_rsa');
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  expect(Buffer.concat(chunks).toString()).toContain('BEGIN OPENSSH PRIVATE KEY');
  await guestContext.close();
});

test('a 12 MB photo goes through the receive channel in chunks and arrives byte for byte', async ({ page, browser }) => {
  const photo = randomBytes(12 * 1024 * 1024 + 12_345);
  const digest = createHash('sha256').update(photo).digest('hex');
  await page.goto('/?do=receive');
  await page.getByRole('button', { name: 'Receive on this device' }).click();
  await expect(page.getByTestId('share-overlay')).toBeVisible({ timeout: 15_000 });
  const link = page.url();

  const phone = await (await browser.newContext()).newPage();
  await phone.goto(link);
  await phone.getByTestId('open-bridge').click();
  await expect(page.getByText('Receiving on this device')).toBeVisible({ timeout: 10_000 });
  await phone.getByTestId('chat-file-input').setInputFiles({ name: 'IMG_0042.jpg', mimeType: 'image/jpeg', buffer: photo });
  await expect(phone.getByTestId('file-chip')).toContainText('12 MB');
  await phone.getByRole('button', { name: 'Send', exact: true }).click();
  const received = page.getByTestId('message').first();
  await expect(received).toContainText('IMG_0042.jpg', { timeout: 30_000 });

  const [download] = await Promise.all([page.waitForEvent('download'), received.getByRole('button', { name: 'Download file' }).click()]);
  expect(download.suggestedFilename()).toBe('IMG_0042.jpg');
  const hash = createHash('sha256');
  for await (const chunk of await download.createReadStream()) hash.update(Buffer.from(chunk as Buffer));
  expect(hash.digest('hex')).toBe(digest);
  await phone.context().close();
});

test('send a secret to a device nearby: no link, no code, the same emoji on both screens', async ({ page, browser }) => {
  // the two devices are a network of their own (network.ts): the pages of the tests running beside this one are not in their list
  await page.context().setExtraHTTPHeaders(ownNetwork());
  // the other device: Bridge open on any page, on the same network
  const phoneContext = await browser.newContext({ extraHTTPHeaders: ownNetwork() });
  const phone = await phoneContext.newPage();
  await phone.goto('/');
  // its home page says under which made-up name it is visible
  const badge = phone.getByTestId('nearby-badge');
  await expect(badge).toContainText('Visible nearby as');
  const phoneName = (await badge.locator('strong').textContent()) ?? '';
  expect(phoneName).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
  // a third device has Bridge open on another network: it is nobody's neighbour here
  const farContext = await browser.newContext({ extraHTTPHeaders: anotherNetwork() });
  const far = await farContext.newPage();
  await far.goto('/');
  await expect(far.getByTestId('nearby-badge')).toContainText('Visible nearby as');

  await createBridge(page, 'nearby: correct horse battery staple');
  await page.getByRole('tab', { name: 'Nearby' }).click();
  const peer = page.getByTestId('nearby-peer').filter({ hasText: phoneName });
  await expect(peer).toBeVisible();
  // the device on this network is offered, and no other
  await expect(page.getByTestId('nearby-peer')).toHaveCount(1);
  await farContext.close();
  await expectAccessible(page);
  await peer.getByRole('button', { name: `Send to ${phoneName}` }).click();

  const dialog = phone.getByRole('alertdialog');
  await expect(dialog).toContainText('wants to send you a secret');
  const ownerEmoji = page.getByTestId('nearby-emoji');
  await expect(ownerEmoji).toBeVisible();
  const names = (await ownerEmoji.getAttribute('aria-label')) ?? '';
  expect(names.split(', ')).toHaveLength(4);
  await expect(dialog.getByTestId('nearby-incoming-emoji')).toHaveAttribute('aria-label', names);
  await expect(dialog.getByTestId('nearby-incoming-emoji')).toHaveText((await ownerEmoji.textContent()) ?? '');
  await expectAccessible(phone);
  // the request holds the focus as every window over the page does (FRAME-FOCUS-02): from its last button, Decline, the Tab
  // key comes round inside it to Accept instead of going out to the page behind
  await expect(dialog.getByRole('button', { name: 'Decline' })).toBeFocused();
  await phone.keyboard.press('Tab');
  await expect(dialog.locator(':focus')).toHaveCount(1);
  await phone.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Accept' })).toBeFocused();

  await dialog.getByRole('button', { name: 'Accept' }).click();
  // the owner compared the two screens too: only this lets the key go, and the one button in the footer says so
  await expect(page.getByTestId('nearby-sent')).toHaveCount(0);
  await expect(page.getByTestId('share-done')).toHaveText('Match · Done');
  await page.getByTestId('share-done').click();
  // the owner sees it go, then the share screen gives way to the secret, now opened once
  await expect(page.getByTestId('nearby-sent')).toContainText(`Sent to ${phoneName}`);
  await expect(page.getByTestId('views')).toHaveText('1/1', { timeout: 10_000 });
  await expect(phone.getByText('Someone shared a secret with you')).toBeVisible({ timeout: 15_000 });
  await phone.getByTestId('message').first().getByRole('button', { name: 'Show' }).click();
  await expect(phone.getByTestId('message').first().getByTestId('message-text')).toHaveText('nearby: correct horse battery staple', { timeout: 5000 });
  await phoneContext.close();
});

test('a chat invite: Link and QR keep Open the chat; with Nearby the one footer button says Match, sends nothing before the click and leaves by itself', async ({ page, browser }) => {
  // the two devices are a network of their own (network.ts)
  await page.context().setExtraHTTPHeaders(ownNetwork());
  const phoneContext = await browser.newContext({ extraHTTPHeaders: ownNetwork() });
  const phone = await phoneContext.newPage();
  await phone.goto('/');
  const badge = phone.getByTestId('nearby-badge');
  await expect(badge).toContainText('Visible nearby as');
  const phoneName = (await badge.locator('strong').textContent()) ?? '';

  await page.goto('/');
  await page.getByTestId('tile-chat').click();
  await page.getByRole('button', { name: 'Open secure chat' }).click();
  await expect(page.getByTestId('share-overlay')).toBeVisible({ timeout: 15_000 });
  const footer = page.getByTestId('share-done');
  await expect(page.getByTestId('waiting')).toBeVisible();
  for (const tab of ['Link', 'QR code']) {
    await page.getByRole('tab', { name: tab }).click();
    await expect(footer).toHaveText('Open the chat');
    await expect(footer).toBeEnabled();
    await expect(footer).not.toHaveAttribute('data-compare');
  }

  await page.getByRole('tab', { name: 'Nearby' }).click();
  await expect(footer).toHaveText('Open the chat');
  await page.getByTestId('nearby-peer').filter({ hasText: phoneName }).getByRole('button', { name: `Send to ${phoneName}` }).click();
  await expect(page.getByTestId('nearby-emoji')).toBeVisible();
  // the same words and the same places as ever: the caption, the waiting line, the text Cancel; no second button
  await expect(page.getByTestId('nearby-compare')).toContainText('Then press Match.');
  await expect(page.getByTestId('nearby-compare').getByRole('button', { name: 'Cancel' })).toBeVisible();
  await expect(page.getByTestId('nearby-match')).toHaveCount(0);
  await expect(page.getByTestId('waiting')).toBeVisible();
  // the emoji are on screen: the button is there, and it carries the claim
  await expect(footer).toHaveText('Match · Open chat');
  await expect(footer).toHaveAttribute('data-compare', 'ready');
  await expect(footer).toBeEnabled();
  await phone.getByRole('alertdialog').getByRole('button', { name: 'Accept' }).click();
  // the other device said yes, and still nothing goes before this person says the same
  await page.waitForTimeout(1000);
  await expect(page.getByTestId('nearby-sent')).toHaveCount(0);
  await expect(footer).toHaveText('Match · Open chat');
  await footer.click();
  await expect(page.getByTestId('nearby-sent')).toContainText(`Sent to ${phoneName}`);
  // and the screen leaves by itself
  await expect(page.getByTestId('share-overlay')).toBeHidden({ timeout: 10_000 });
  await phoneContext.close();
});

test('connect a second device by code', async ({ page, browser }) => {
  await page.goto('/?do=password');
  await page.getByTestId('options').click();
  await page.getByRole('radio', { name: '5 views', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('options')).toHaveText(/5 views/);
  await page.getByLabel('Your secret').fill('wifi: correct horse battery staple');
  await page.getByRole('button', { name: 'Create bridge' }).click();
  await expect(page.getByTestId('share-overlay')).toBeVisible({ timeout: 15_000 });
  await page.getByRole('tab', { name: 'Code', exact: true }).click();
  await expect(page.getByTestId('connect-code')).toHaveText(/^[A-Z]{3}-[A-Z]{3}$/);
  const code = (await page.getByTestId('connect-code').textContent()) ?? '';

  const otherContext = await browser.newContext();
  const other = await otherContext.newPage();
  await other.goto('/connect');
  await other.getByLabel('Letter 1 of 6').click();
  await other.keyboard.type(code.replace('-', ''));
  await other.getByRole('button', { name: 'Connect' }).click();

  // the owner confirms that the device is theirs before the key goes over
  await expect(page.getByTestId('connect-confirm')).toContainText('entered your code', { timeout: 15_000 });
  await expectAccessible(page);
  await expect(page.getByTestId('share-done')).toHaveText('Match · Done');
  await page.getByTestId('share-done').click();
  await expect(page.getByText('The other device now sees this bridge.')).toBeVisible({ timeout: 15_000 });
  // the key is there, yet the joining device opens it only once its person compared the pictures too
  await expect(other.getByTestId('connect-emoji')).toBeVisible();
  await expect(other.getByText('Someone shared a secret with you')).toBeHidden();
  await other.getByTestId('connect-match').click();
  await expect(other.getByText('Someone shared a secret with you')).toBeVisible({ timeout: 15_000 });
  await other.getByTestId('message').first().getByRole('button', { name: 'Show' }).click();
  await expect(other.getByTestId('message').first().getByTestId('message-text')).toHaveText('wifi: correct horse battery staple', { timeout: 5000 });
  // The owner's share overlay closes by itself shortly after the device connected.
  await expect(page.getByTestId('share-overlay')).toBeHidden({ timeout: 10_000 });
  await expect(page.getByTestId('views')).toHaveText('1/5');
  await otherContext.close();
});

test('wrong connect code and broken links are explained', async ({ page }) => {
  await page.goto('/connect');
  await page.getByLabel('Letter 1 of 6').click();
  await page.keyboard.type('AAAAAA');
  await page.getByRole('button', { name: 'Connect' }).click();
  await expect(page.getByRole('alert')).toContainText('That code did not work');
  await page.goto('/b/missing#nokey');
  await expect(page.getByText('Invalid bridge link')).toBeVisible();
  await page.goto(`/b/missing#${'A'.repeat(43)}`);
  await expect(page.getByText('Bridge expired')).toBeVisible();
});

test('the theme follows the system and can be switched in the footer', async ({ page }) => {
  await page.goto('/');
  const group = page.getByRole('contentinfo').getByRole('radiogroup', { name: 'Appearance' });
  await expect(group).toHaveAttribute('data-theme-choice', 'auto');
  await expectAccessible(page);
  await group.getByRole('radio', { name: 'Light', exact: true }).click();
  await expect(group).toHaveAttribute('data-theme-choice', 'light');
  const light = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  // pointing at an option shows a miniature of Bridge in that theme
  await group.getByRole('radio', { name: 'Dark', exact: true }).hover();
  await expect(page.getByTestId('theme-peek')).toHaveText('Dark');
  await group.getByRole('radio', { name: 'Dark', exact: true }).click();
  await expect(group).toHaveAttribute('data-theme-choice', 'dark');
  // the page fades into the new colours, so they arrive a moment later
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).backgroundColor)).not.toBe(light);
  await page.mouse.move(0, 0);
  await expect(page.getByTestId('theme-peek')).toHaveCount(0);
  await page.reload();
  await expect(group).toHaveAttribute('data-theme-choice', 'dark');
  await expectAccessible(page);
});

test('embed: another site shows the tool in a frame that sizes itself, and it works there', async ({ page, baseURL }) => {
  const base = baseURL ?? 'http://127.0.0.1:8080';
  // a site of someone else's, on its own origin, with the two lines from the developers page
  const site = createServer((_request, response) => {
    response.setHeader('content-type', 'text/html; charset=utf-8');
    response.end(
      `<!doctype html><title>Site</title><h1>Our page</h1><iframe id="b" src="${base}/embed?theme=dark" title="Passwork Bridge" allow="clipboard-write" style="width:100%;max-width:1064px;height:640px;border:0"></iframe><script src="${base}/embed.js" async></script>`,
    );
  });
  await new Promise<void>((done) => site.listen(0, 'localhost', done));
  const { port } = site.address() as AddressInfo;
  try {
    await page.goto(`http://localhost:${String(port)}/`);
    const frame = page.frameLocator('#b');
    await expect(frame.getByTestId('tile-password')).toBeVisible({ timeout: 15_000 });
    // no header or footer inside, the colours the site asked for, a credit that opens Bridge in a new tab
    await expect(frame.getByRole('contentinfo')).toHaveCount(0);
    await expect(frame.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(frame.getByRole('link', { name: 'Bridge by Passwork' })).toHaveAttribute('target', '_blank');
    // the tool has room to breathe: 40px on the top and both sides (16px in a narrow frame), not a few pixels
    const room = await frame.locator('main > *').first().evaluate((card) => {
      const r = card.getBoundingClientRect();
      const win = card.ownerDocument.defaultView as Window;
      return { left: r.left, top: r.top, right: win.innerWidth - r.right, wide: win.innerWidth > 767 };
    });
    const want = room.wide ? 40 : 16;
    expect(room.left).toBeGreaterThanOrEqual(want - 0.5);
    expect(room.right).toBeGreaterThanOrEqual(want - 0.5);
    expect(room.top).toBeGreaterThanOrEqual(want - 0.5);
    // the frame takes the tool's height, and follows it when the tool changes
    await expect.poll(async () => page.locator('#b').evaluate((el) => el.getBoundingClientRect().height)).not.toBe(640);
    await frame.getByTestId('tile-password').click();
    await frame.getByLabel('Your secret').fill('from an embed');
    await frame.getByRole('button', { name: 'Create bridge' }).click();
    // in a frame the bridge is only a link: nothing that acts on it (share, delete, hand over a key) can be overlaid by the site
    await expect(frame.getByTestId('embedded-link')).toBeVisible({ timeout: 15_000 });
    await expect(frame.getByTestId('share-overlay')).toHaveCount(0);
    await expect(frame.getByTestId('embedded-open')).toHaveAttribute('target', '_blank');
  } finally {
    site.close();
  }
});

test('embed=1: the tool sits in the middle of its frame, 32-40px from the edges, on a see-through page, footer credit below', async ({ page, baseURL }) => {
  const base = baseURL ?? 'http://127.0.0.1:8080';
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    const site = createServer((_request, response) => {
      response.setHeader('content-type', 'text/html; charset=utf-8');
      response.end(
        `<!doctype html><title>Site</title><body style="margin:0;background:#123456"><iframe id="b" src="${base}/?embed=1" title="Bridge" style="display:block;width:100vw;height:100vh;border:0"></iframe>`,
      );
    });
    await new Promise<void>((done) => site.listen(0, 'localhost', done));
    const { port } = site.address() as AddressInfo;
    try {
      await page.goto(`http://localhost:${String(port)}/`);
      const frame = page.frameLocator('#b');
      await expect(frame.getByTestId('tile-password')).toBeVisible({ timeout: 15_000 });
      const credit = frame.getByRole('link', { name: 'Bridge by Passwork' });
      await expect(credit).toBeVisible();
      const m = await frame.locator('main > *').first().evaluate((card) => {
        const doc = card.ownerDocument;
        const win = doc.defaultView as Window;
        const r = card.getBoundingClientRect();
        const l = (doc.querySelector('a[href="/"][target="_blank"]') as HTMLElement).getBoundingClientRect();
        return {
          left: r.left,
          right: win.innerWidth - r.right,
          top: r.top,
          bottom: win.innerHeight - l.bottom,
          cardBottom: r.bottom,
          creditTop: l.top,
          bg: win.getComputedStyle(doc.body).backgroundColor,
          htmlBg: win.getComputedStyle(doc.documentElement).backgroundColor,
        };
      });
      expect(m.bg).toBe('rgba(0, 0, 0, 0)');
      expect(m.htmlBg).toBe('rgba(0, 0, 0, 0)');
      expect(m.left).toBeGreaterThanOrEqual(32);
      expect(m.right).toBeGreaterThanOrEqual(32);
      expect(m.top).toBeGreaterThanOrEqual(32);
      expect(m.bottom).toBeGreaterThanOrEqual(32);
      // the card and its credit sit in the middle: equal room above the card and below the credit
      expect(Math.abs(m.top - m.bottom)).toBeLessThanOrEqual(10);
      expect(m.creditTop).toBeGreaterThanOrEqual(m.cardBottom);
    } finally {
      site.close();
    }
  }
});

test('a scanner that only loads the link twice, with no clicks, spends no view and sees nothing', async ({ page, browser }) => {
  const link = await createBridge(page, 'scanner-proof-secret');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByTestId('views')).toHaveText('0/1');

  for (let loads = 0; loads < 2; loads += 1) {
    const scannerContext = await browser.newContext();
    const scanner = await scannerContext.newPage();
    await scanner.goto(link);
    await expect(scanner.getByTestId('sealed-text')).toBeVisible();
    await expect(scanner.getByText('scanner-proof-secret')).toHaveCount(0);
    await scannerContext.close();
  }
  await expect(page.getByTestId('views')).toHaveText('0/1');

  // the real reader still has the one view
  const readerContext = await browser.newContext();
  const reader = await readerContext.newPage();
  await reader.goto(link);
  await reader.getByTestId('reveal-secret').click();
  await expect(reader.getByTestId('message-text')).toHaveText('scanner-proof-secret', { timeout: 10_000 });
  await expect(page.getByTestId('views')).toHaveText('1/1');
  await readerContext.close();
});

test('the download window shows the version of the file the button downloads: the note beside the dmg wins over an older appcast', async ({ browser, viewport }) => {
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';
  const context = await browser.newContext({ userAgent: mac, viewport: viewport ?? { width: 1280, height: 800 } });
  const page = await context.newPage();
  await page.route('**/download/Bridge.json', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{ "version": "0.32.24", "os": "13.0" }' }));
  await page.route('**/download/appcast.xml', (route) =>
    route.fulfill({ status: 200, contentType: 'application/xml', body: '<?xml version="1.0"?><rss version="2.0" xmlns:sparkle="http://www.andymatuschak.org/xml-namespaces/sparkle"><channel><item><title>Bridge 0.32.10</title><sparkle:shortVersionString>0.32.10</sparkle:shortVersionString></item></channel></rss>' }),
  );
  await page.goto('/');
  const menu = page.getByTestId('menu-button');
  if (await menu.isVisible()) {
    await menu.click();
    await page.getByRole('navigation', { name: 'Menu' }).getByRole('button', { name: /Download/ }).click();
  } else {
    await page.getByTestId('header-app').click();
  }
  await expect(page.getByTestId('download-dialog').getByTestId('download-caption')).toHaveText('Bridge.dmg · 0.32.24 · macOS 13 or later · notarized by Apple');
  await context.close();
});
