// SPDX-License-Identifier: AGPL-3.0-only
import { expect, test, type Page } from '@playwright/test';

/**
 * The website's header keeps every word on one line (docs/design.md, "Layout rules"). Its links stand in the header from 901 px. A
 * narrower window has the menu button and the source's glyph instead, as a phone has: beside the brand the links do not fit there in
 * every language (Spanish takes 858 px with the letters' own widths, 864 px with whole pixels), and before this rule their words broke
 * onto a second line from 641 px up to that width. The test sets its own widths: one project is enough.
 */
test.beforeEach(() => {
  test.skip(test.info().project.name !== 'desktop', 'the test sets its own widths: one project is enough');
});

const LOCALES = ['en', 'ar', 'de', 'es', 'fr', 'hi', 'ja', 'ko', 'pt-BR', 'zh-Hans'] as const;
/** Windows too narrow for the links: from the first width past the phone's header (641) to the last under the links' (900). */
const NARROW = [641, 669, 700, 752, 768, 820, 834, 864, 900] as const;
/** Windows with the links in the header. */
const WIDE = [901, 938, 1024, 1112, 1280, 1440] as const;
/** The least room between the brand and what stands at the other end of the header (Layout.module.css, `.header`). */
const GAP = 16;

interface Item {
  readonly id: string;
  /** how many lines its words take; 0 for a glyph alone */
  readonly lines: number;
  readonly left: number;
  readonly right: number;
  readonly width: number;
  readonly height: number;
  readonly middle: number;
}

interface HeaderLook {
  /** what the header shows beside the brand, in the order of the document */
  readonly items: Item[];
  readonly brand: Item;
  /** the room between the brand and the nearest item */
  readonly gap: number;
  /** the window's width, and how far the page runs past it */
  readonly window: number;
  readonly over: number;
}

async function open(page: Page, locale: string, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 800 });
  await page.addInitScript((code) => {
    try {
      window.localStorage.setItem('bridge.locale', code);
    } catch {
      // storage blocked: the language stays the browser's
    }
  }, locale);
  await page.goto('/');
  await expect(page.locator('[data-site-header]')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

/** The header as it is drawn: what it shows, on how many lines, and where. */
async function look(page: Page): Promise<HeaderLook> {
  // a frame after the window changed its size, so that what is read is what is drawn
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  return page.evaluate(() => {
    const header = document.querySelector('[data-site-header]');
    if (!header) throw new Error('no header');
    /** the lines of an element's words: the text's own boxes, so a glyph beside a word is not a line */
    const lines = (el: Element): number => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const boxes: DOMRect[] = [];
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent?.trim()) continue;
        // words that are in the document and not drawn (the source's word beside its glyph in a narrow window) take no line
        if (node.parentElement && getComputedStyle(node.parentElement).display === 'none') continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const rect of range.getClientRects()) if (rect.width > 0.5) boxes.push(rect);
      }
      boxes.sort((a, b) => a.top - b.top);
      let count = 0;
      let bottom = -Infinity;
      for (const rect of boxes) {
        if (rect.top >= bottom - 2) {
          count += 1;
          bottom = rect.bottom;
        } else bottom = Math.max(bottom, rect.bottom);
      }
      return count;
    };
    const item = (id: string, el: Element): { id: string; lines: number; left: number; right: number; width: number; height: number; middle: number } => {
      const rect = el.getBoundingClientRect();
      return { id, lines: lines(el), left: rect.left, right: rect.right, width: rect.width, height: rect.height, middle: (rect.top + rect.bottom) / 2 };
    };
    const found: [string, string][] = [
      ['about', '[data-testid="nav-about"]'],
      ['download', '[data-testid="header-app"]'],
      ['developers', '[data-testid="nav-developers"]'],
      ['menu', '[data-testid="menu-button"]'],
      ['source', '[data-testid="source-link"]'],
    ];
    const items = found.flatMap(([id, selector]) => {
      const el = header.querySelector(selector);
      if (!el) throw new Error(`no ${id} in the header`);
      return getComputedStyle(el).display === 'none' ? [] : [item(id, el)];
    });
    const home = header.querySelector('a[href="/"]');
    if (!home) throw new Error('no brand');
    const brand = item('brand', home);
    const gap = Math.min(...items.map((it) => (it.left >= brand.right ? it.left - brand.right : brand.left - it.right)));
    const root = document.documentElement;
    return { items, brand, gap, window: root.clientWidth, over: root.scrollWidth - root.clientWidth };
  });
}

/** What holds at every width: the brand on one line, room between it and the rest, nothing past the window. */
function expectWhole(seen: HeaderLook, where: string): void {
  expect(seen.brand.lines, `${where}: the brand's words on one line`).toBe(1);
  expect(seen.gap, `${where}: room between the brand and the rest`).toBeGreaterThanOrEqual(GAP - 0.5);
  expect(seen.over, `${where}: the page does not run past the window`).toBeLessThanOrEqual(0);
  for (const it of [seen.brand, ...seen.items]) {
    expect(it.left, `${where}: ${it.id} starts inside the window`).toBeGreaterThanOrEqual(0);
    expect(it.right, `${where}: ${it.id} ends inside the window`).toBeLessThanOrEqual(seen.window);
  }
}

for (const locale of LOCALES) {
  test(`the header keeps every word on one line: the menu button up to 900 px, the links from 901 px (${locale})`, async ({ page }) => {
    await open(page, locale, 1280);
    for (const width of NARROW) {
      await page.setViewportSize({ width, height: 800 });
      const seen = await look(page);
      const where = `${locale}, ${String(width)} px`;
      // the links are in the menu: beside the brand stand the menu button and the source's glyph, two plain 48 px targets
      expect(seen.items.map((it) => it.id), where).toEqual(['menu', 'source']);
      for (const it of seen.items) {
        expect(it.lines, `${where}: ${it.id} is a glyph`).toBe(0);
        expect(it.width, `${where}: ${it.id}`).toBe(48);
        expect(it.height, `${where}: ${it.id}`).toBe(48);
      }
      expectWhole(seen, where);
    }
    for (const width of WIDE) {
      await page.setViewportSize({ width, height: 800 });
      const seen = await look(page);
      const where = `${locale}, ${String(width)} px`;
      expect(seen.items.map((it) => it.id), where).toEqual(['about', 'download', 'developers', 'source']);
      for (const it of seen.items) expect(it.lines, `${where}: “${it.id}” on one line`).toBe(1);
      // one row: every item's middle on the brand's
      for (const it of seen.items) expect(Math.abs(it.middle - seen.brand.middle), `${where}: “${it.id}” on the brand's row`).toBeLessThanOrEqual(1);
      expectWhole(seen, where);
    }
  });
}

for (const locale of ['en', 'ar'] as const) {
  test(`the menu of a window too narrow for the links opens under the header and closes when the links return (${locale})`, async ({ page }) => {
    await open(page, locale, 800);
    const button = page.getByTestId('menu-button');
    const menu = page.getByTestId('phone-menu');
    await button.click();
    await expect(menu).toBeVisible();
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    const at = await page.evaluate(() => {
      const box = (selector: string): { left: number; right: number; top: number; bottom: number } => {
        const el = document.querySelector(selector);
        if (!el) throw new Error(`no ${selector}`);
        const rect = el.getBoundingClientRect();
        return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
      };
      const menuButton = box('[data-testid="menu-button"]');
      const onButton = document.elementFromPoint((menuButton.left + menuButton.right) / 2, (menuButton.top + menuButton.bottom) / 2);
      return {
        menu: box('[data-testid="phone-menu"]'),
        row: box('[data-testid="phone-menu"] li:first-child > *'),
        header: box('[data-site-header]'),
        brand: box('[data-site-header] a[href="/"]'),
        window: { width: document.documentElement.clientWidth, height: window.innerHeight },
        // the header stays over the menu: its button is what a press at its place reaches
        buttonOnTop: onButton?.closest('[data-testid="menu-button"]') != null,
        pageHeld: document.documentElement.dataset.menu,
      };
    });
    // the whole window, on the page's own surface
    expect(at.menu.left).toBe(0);
    expect(at.menu.top).toBe(0);
    expect(at.menu.right).toBe(at.window.width);
    expect(at.menu.bottom).toBe(at.window.height);
    // its words start under the header, on the line the brand starts on
    expect(at.row.top).toBeGreaterThanOrEqual(at.header.bottom);
    if (locale === 'ar') expect(Math.abs(at.row.right - at.brand.right)).toBeLessThanOrEqual(0.5);
    else expect(Math.abs(at.row.left - at.brand.left)).toBeLessThanOrEqual(0.5);
    expect(at.buttonOnTop).toBe(true);
    expect(at.pageHeld).toBe('open');

    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(page.locator('html')).not.toHaveAttribute('data-menu');

    // the window is widened with the menu open: the links are back in the header, and the menu that stood in for them is closed
    await button.click();
    await expect(menu).toBeVisible();
    await page.setViewportSize({ width: 1000, height: 800 });
    await expect(page.getByTestId('nav-about')).toBeVisible();
    await expect(menu).toHaveCount(0);
    // and the page under it is let go: it scrolls again
    await expect(page.locator('html')).not.toHaveAttribute('data-menu');
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflowY)).not.toBe('hidden');
    // made narrow again, the window does not find the menu open
    await page.setViewportSize({ width: 800, height: 800 });
    await expect(button).toBeVisible();
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(menu).toHaveCount(0);
  });
}
