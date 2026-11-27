// SPDX-License-Identifier: AGPL-3.0-only
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/*
 * Right to left, as much as left to right: every screen is laid out in Arabic (the one right-to-left language there is)
 * and in English, in both themes, in the widths of the three projects. The checks are of geometry, not of looks: what is
 * meant to sit inside a box lies inside it, the corners follow the card's, nothing runs past the screen, the header is
 * mirrored. A layout is not done until this file passes for it and every state has been looked at in both directions
 * (docs/design.md, “Layout rules”).
 */

const BRIDGE_ID = 'AbCdEfGhIjKlMnOp';
const KEY = 'A'.repeat(43);
const LANGUAGES = [
  { code: 'en', dir: 'ltr' },
  { code: 'ar', dir: 'rtl' },
] as const;

async function open(page: Page, code: string, scheme: 'light' | 'dark', path: string): Promise<void> {
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
  await page.addInitScript((locale) => {
    try {
      window.localStorage.setItem('bridge.locale', locale);
    } catch {
      // storage blocked: the language stays the browser's
    }
  }, code);
  await page.goto(path);
  await page.waitForFunction(() => document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity || a.playState !== 'running'));
  await page.waitForTimeout(250);
}

/** How far the page runs past the screen, and the visible elements that start or end beyond it. */
async function overflow(page: Page): Promise<{ scroll: number; bleeds: string[] }> {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const bleeds: string[] = [];
    for (const element of document.querySelectorAll('body *')) {
      const style = getComputedStyle(element);
      if (style.position === 'fixed' || style.position === 'absolute' || style.display === 'none' || style.visibility === 'hidden') continue;
      if (element.closest('svg, [aria-hidden="true"], [inert]') !== null) continue;
      const box = element.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      if (box.right > width + 1 || box.left < -1) bleeds.push(`${element.tagName.toLowerCase()}.${String(element.className).split(' ')[0] ?? ''} ${String(Math.round(box.left))}..${String(Math.round(box.right))}`);
    }
    return { scroll: document.documentElement.scrollWidth - width, bleeds: bleeds.slice(0, 5) };
  });
}

async function expectAccessible(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
}

for (const scheme of ['light', 'dark'] as const) {
  for (const language of LANGUAGES) {
    const label = `${language.code} ${scheme}`;

    test(`${label}: the guide lies inside the card and follows its outer corners; the page does not run sideways`, async ({ page }) => {
      await open(page, language.code, scheme, '/');
      await expect(page.locator('html')).toHaveAttribute('dir', language.dir);
      const geometry = await page.evaluate(() => {
        const guide = document.querySelector('[class*="_guide_"]');
        const card = guide?.closest('section');
        if (!guide || !card) throw new Error('no card with a guide');
        const box = (element: Element): { left: number; right: number; top: number; bottom: number } => {
          const rect = element.getBoundingClientRect();
          return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
        };
        const radius = (element: Element, corner: string): number => Number.parseFloat(getComputedStyle(element).getPropertyValue(`border-${corner}-radius`));
        const corners = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
        return {
          dir: getComputedStyle(card).direction,
          card: box(card),
          guide: box(guide),
          cardRadius: Object.fromEntries(corners.map((c) => [c, radius(card, c)])),
          guideRadius: Object.fromEntries(corners.map((c) => [c, radius(guide, c)])),
          wide: window.innerWidth >= 600,
        };
      });
      // inside the card, on both sides
      expect(geometry.guide.left).toBeGreaterThanOrEqual(geometry.card.left - 0.5);
      expect(geometry.guide.right).toBeLessThanOrEqual(geometry.card.right + 0.5);
      expect(geometry.guide.top).toBeGreaterThanOrEqual(geometry.card.top - 0.5);
      expect(geometry.guide.bottom).toBeLessThanOrEqual(geometry.card.bottom + 0.5);
      const outer = Math.max(...Object.values(geometry.cardRadius));
      if (geometry.wide) {
        // beside the tool, at its start: the corners on that side follow the card's, the others are square
        const side = language.dir === 'rtl' ? 'right' : 'left';
        const inner = language.dir === 'rtl' ? 'left' : 'right';
        expect(geometry.guideRadius[`top-${side}`]).toBeGreaterThanOrEqual(outer - 3);
        expect(geometry.guideRadius[`bottom-${side}`]).toBeGreaterThanOrEqual(outer - 3);
        expect(geometry.guideRadius[`top-${inner}`]).toBe(0);
        expect(geometry.guideRadius[`bottom-${inner}`]).toBe(0);
        // and it sits on the start side
        const middle = (geometry.card.left + geometry.card.right) / 2;
        expect((geometry.guide.left + geometry.guide.right) / 2 > middle).toBe(language.dir === 'rtl');
      } else {
        // under the tool: the bottom corners follow the card's, the top ones are square
        expect(geometry.guideRadius['bottom-left']).toBeGreaterThanOrEqual(outer - 3);
        expect(geometry.guideRadius['bottom-right']).toBeGreaterThanOrEqual(outer - 3);
        expect(geometry.guideRadius['top-left']).toBe(0);
        expect(geometry.guideRadius['top-right']).toBe(0);
      }
      const moved = await overflow(page);
      expect(moved.scroll, JSON.stringify(moved)).toBeLessThanOrEqual(0);
      expect(moved.bleeds).toEqual([]);
    });

    test(`${label}: the card's outer corner is the page, not the guide's background`, async ({ page }) => {
      await open(page, language.code, scheme, '/');
      const spot = await page.evaluate(() => {
        const guide = document.querySelector('[class*="_guide_"]');
        const card = guide?.closest('section');
        if (!guide || !card) throw new Error('no card with a guide');
        const rect = card.getBoundingClientRect();
        const rtl = getComputedStyle(card).direction === 'rtl';
        const wide = window.innerWidth >= 600;
        // the top corner on the side the guide starts from (wide), or the bottom one (the guide is under the tool)
        // in page coordinates: on a phone the card's foot is below the first screen
        return { x: (rtl && wide ? rect.right - 2 : rect.left + 2) + window.scrollX, y: (wide ? rect.top + 2 : rect.bottom - 2) + window.scrollY, guideColour: getComputedStyle(guide).backgroundColor };
      });
      const shot = await page.screenshot({ fullPage: true, clip: { x: Math.max(0, Math.floor(spot.x)), y: Math.max(0, Math.floor(spot.y)), width: 1, height: 1 } });
      const colour = await page.evaluate(async (base64) => {
        const image = new Image();
        image.src = `data:image/png;base64,${base64}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = 1;
        canvas.height = 1;
        const context = canvas.getContext('2d');
        if (context === null) throw new Error('no canvas');
        context.drawImage(image, 0, 0);
        const [r = 0, g = 0, b = 0] = context.getImageData(0, 0, 1, 1).data;
        return `rgb(${String(r)}, ${String(g)}, ${String(b)})`;
      }, shot.toString('base64'));
      // two pixels in from the corner of a rounded card lies outside its curve: it is not the guide's colour
      expect(colour).not.toBe(spot.guideColour.replace(/rgba?\(([^)]*)\)/, (_, parts: string) => `rgb(${parts.split(',').slice(0, 3).join(',')})`));
    });

    test(`${label}: the header is mirrored: the brand on the start side, the source link on the end`, async ({ page }) => {
      await open(page, language.code, scheme, '/');
      const x = await page.evaluate(() => {
        const brand = document.querySelector('header a[href="/"], header [data-testid=brand]');
        const source = document.querySelector('[data-testid=source-link]');
        if (!brand || !source) throw new Error('no brand or source link');
        const centre = (element: Element): number => {
          const rect = element.getBoundingClientRect();
          return (rect.left + rect.right) / 2;
        };
        return { brand: centre(brand), source: centre(source) };
      });
      expect(x.brand < x.source).toBe(language.dir === 'ltr');
    });

    test(`${label}: the screens stay in the width: choose, password, file, chat, receive, cases, developers, connect, not found, expired`, async ({ page }) => {
      const screens: { name: string; path: string; prepare?: (page: Page) => Promise<void> }[] = [
        { name: 'password', path: '/?do=password' },
        {
          name: 'file chosen',
          path: '/?do=file',
          prepare: async (current) => {
            await current.locator('input[type=file]').first().setInputFiles({ name: 'id_rsa.pem', mimeType: 'application/octet-stream', buffer: Buffer.from('abc') });
            await current.waitForTimeout(300);
          },
        },
        { name: 'chat', path: '/?do=chat' },
        { name: 'receive', path: '/?do=receive' },
        { name: 'cases', path: '/cases' },
        { name: 'developers', path: '/developers' },
        { name: 'responsible use', path: '/responsible-use' },
        { name: 'privacy', path: '/privacy' },
        { name: 'connect', path: '/connect' },
        {
          name: 'not found',
          path: `/b/${BRIDGE_ID}#${KEY}`,
          prepare: async (current) => {
            await current.route('**/api/bridges/**', (route) => route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'not_found', message: 'x' }) }));
            await current.reload();
            await current.waitForTimeout(400);
          },
        },
        {
          name: 'expired',
          path: `/b/ZyXwVuTsRqPoNmLk#${KEY}`,
          prepare: async (current) => {
            await current.route('**/api/bridges/**', (route) => route.fulfill({ status: 410, contentType: 'application/json', body: JSON.stringify({ error: 'expired', message: 'x' }) }));
            await current.reload();
            await current.waitForTimeout(400);
          },
        },
      ];
      for (const screen of screens) {
        await open(page, language.code, scheme, '/');
        await page.goto(screen.path);
        if (screen.prepare) await screen.prepare(page);
        await page.waitForTimeout(500);
        const moved = await overflow(page);
        expect(moved.scroll, `${screen.name}: ${JSON.stringify(moved)}`).toBeLessThanOrEqual(0);
        expect(moved.bleeds, screen.name).toEqual([]);
      }
    });
  }
}

test('Arabic: the code boxes fill from the left, as the code reads on the other screen', async ({ page }) => {
  await open(page, 'ar', 'dark', '/connect');
  const lefts = await page.locator('input[maxlength="1"], input[inputmode]').evaluateAll((inputs) => inputs.map((input) => input.getBoundingClientRect().left));
  expect(lefts.length).toBeGreaterThanOrEqual(6);
  expect([...lefts]).toEqual([...lefts].sort((a, b) => a - b));
});

test('Arabic: the share screen shows the link from its beginning, in its own direction, and is axe clean', async ({ page }) => {
  await open(page, 'ar', 'dark', '/?do=password');
  await page.locator('textarea').first().fill('wifi: correct horse');
  await page.getByTestId('create').click();
  await expect(page.getByTestId('share-overlay')).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(400);
  const link = page.getByTestId('share-link');
  expect(await link.evaluate((element) => getComputedStyle(element).direction)).toBe('ltr');
  // the host is what the eye meets first: the text starts at the start of the box, the ellipsis is at its end
  expect(await link.evaluate((element) => element.scrollLeft)).toBe(0);
  await expectAccessible(page);
  for (const tab of [1, 2, 3]) {
    await page.locator('[role=tab]').nth(tab).click();
    await page.waitForTimeout(400);
    const moved = await overflow(page);
    expect(moved.scroll, `share tab ${String(tab)}: ${JSON.stringify(moved)}`).toBeLessThanOrEqual(0);
  }
});

test('Arabic: the picture on Cases keeps its rings round the logo, and sizes keep their order', async ({ page }) => {
  await open(page, 'ar', 'dark', '/cases');
  const centres = await page.evaluate(() => {
    const hub = document.querySelector('[data-testid=cases-hub]');
    if (!hub) throw new Error('no hub');
    const centre = (element: Element): number => {
      const rect = element.getBoundingClientRect();
      return (rect.left + rect.right) / 2;
    };
    const rings = [...hub.querySelectorAll('[class*="_ring"]')].map(centre);
    const core = hub.querySelector('[class*="_core"]');
    return { rings, core: core ? centre(core) : null };
  });
  expect(centres.rings).toHaveLength(2);
  for (const ring of centres.rings) expect(Math.abs(ring - (centres.core ?? 0))).toBeLessThanOrEqual(2);
  await open(page, 'ar', 'dark', '/?do=receive');
  // “100 MB” is one piece in a right-to-left sentence: a mark in front of it keeps the digits before the unit
  const sizes = await page.evaluate(() => [...document.querySelectorAll('li, p, span')].map((element) => element.textContent ?? '').filter((text) => text.includes('MB')));
  for (const text of sizes) expect(text, text).toMatch(/\u200e\d+ ?MB/);
});
