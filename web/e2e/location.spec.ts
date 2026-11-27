// SPDX-License-Identifier: AGPL-3.0-only
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/* CHAT-LOC: sharing a place in the secret chat. A real chat, a faked device position, both directions and themes. */

test.use({ permissions: ['geolocation'], geolocation: { latitude: 51.500729, longitude: -0.124625, accuracy: 25 } });

const LANGUAGES = [
  { code: 'en', dir: 'ltr' },
  { code: 'ar', dir: 'rtl' },
] as const;

async function shareFromChat(page: Page, code: string, scheme: 'light' | 'dark'): Promise<void> {
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
  await page.addInitScript((locale) => {
    try {
      window.localStorage.setItem('bridge.locale', locale);
    } catch {
      // storage blocked: the language stays the browser's
    }
  }, code);
  await page.goto('/?do=chat');
  await page.getByTestId('create').click();
  await expect(page.getByTestId('share-overlay')).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('share-done').click();
  await expect(page.getByTestId('bridge-card')).toBeVisible();
  await page.getByTestId('share-location').click();
  await expect(page.getByTestId('place-picker')).toBeVisible();
  await page.getByTestId('place-here').click();
  await expect(page.getByTestId('place-chip')).toBeVisible();
  await page.getByTestId('send').click();
  await expect(page.getByTestId('location-card')).toBeVisible();
  // the map itself comes from the provider: the frame is checked in place, its content is not
  await page.route(/google\.com\/maps|yandex\.com\/map-widget/, (route) => route.fulfill({ contentType: 'text/html', body: '<p>map</p>' }));
  await page.getByTestId('location-toggle').click();
  await expect(page.getByTestId('location-map')).toBeVisible();
  await page.waitForTimeout(300);
}

for (const { code, dir } of LANGUAGES) {
  for (const scheme of ['light', 'dark'] as const) {
    test(`a shared place is a card inside its message, no scroll sideways, axe clean (${code}, ${scheme})`, async ({ page }) => {
      await shareFromChat(page, code, scheme);
      expect(await page.evaluate(() => document.documentElement.dir)).toBe(dir);
      const geometry = await page.evaluate(() => {
        const card = document.querySelector('[data-testid=location-card]')!.getBoundingClientRect();
        const message = document.querySelector('[data-testid=message]')!.getBoundingClientRect();
        const link = document.querySelector('[data-testid=location-open]')!.getBoundingClientRect();
        const map = document.querySelector('[data-testid=location-map]')!.getBoundingClientRect();
        return { card, message, link, map, scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth };
      });
      expect(geometry.card.left).toBeGreaterThanOrEqual(geometry.message.left - 1);
      expect(geometry.card.right).toBeLessThanOrEqual(geometry.message.right + 1);
      expect(geometry.link.left).toBeGreaterThanOrEqual(geometry.card.left - 1);
      expect(geometry.link.right).toBeLessThanOrEqual(geometry.card.right + 1);
      expect(geometry.map.left).toBeGreaterThanOrEqual(geometry.card.left - 1);
      expect(geometry.map.right).toBeLessThanOrEqual(geometry.card.right + 1);
      expect(geometry.map.height).toBeGreaterThanOrEqual(120);
      // the map is in the chat list's view once shown (the card's foot may need a scroll in a short window)
      const visible = await page.evaluate(() => {
        const card = document.querySelector('[data-testid=location-map]')!.getBoundingClientRect();
        const list = document.querySelector('[role=log]')!.getBoundingClientRect();
        return card.top >= list.top - 1 && card.bottom <= list.bottom + 1;
      });
      expect(visible).toBe(true);
      expect(geometry.link.height).toBeGreaterThanOrEqual(36);
      expect(geometry.link.width).toBeGreaterThanOrEqual(36);
      expect(geometry.scrollW).toBeLessThanOrEqual(geometry.innerW);
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      expect(results.violations).toEqual([]);
    });
  }
}

for (const { code, dir } of LANGUAGES) {
  test(`the map opens over the whole window, fixed head, zoom buttons inside, Escape closes (${code})`, async ({ page }) => {
    await shareFromChat(page, code, 'light');
    expect(await page.evaluate(() => document.documentElement.dir)).toBe(dir);
    await page.getByTestId('location-expand').click();
    const full = page.getByTestId('location-full');
    await expect(full).toBeVisible();
    const geometry = await page.evaluate(() => {
      const box = (selector: string): DOMRect => document.querySelector(selector)!.getBoundingClientRect();
      return {
        screen: box('[data-testid=location-full]'),
        map: box('[data-testid=location-full-map]'),
        close: box('[data-testid=location-full-close]'),
        zoomIn: box('[data-testid=location-zoom-in]'),
        zoomOut: box('[data-testid=location-zoom-out]'),
        w: window.innerWidth,
        h: window.innerHeight,
        scrollW: document.documentElement.scrollWidth,
      };
    });
    // over the whole window, no sideways scroll
    expect(Math.abs(geometry.screen.width - geometry.w)).toBeLessThanOrEqual(1);
    expect(Math.abs(geometry.screen.height - geometry.h)).toBeLessThanOrEqual(1);
    expect(geometry.scrollW).toBeLessThanOrEqual(geometry.w);
    // the map takes the rest below the head; the buttons lie inside it and are 44 px
    expect(geometry.map.bottom).toBeLessThanOrEqual(geometry.h + 1);
    expect(geometry.map.top).toBeGreaterThan(geometry.close.top);
    expect(geometry.map.height).toBeGreaterThan(geometry.h / 2);
    for (const button of [geometry.zoomIn, geometry.zoomOut]) {
      expect(button.width).toBeGreaterThanOrEqual(44);
      expect(button.height).toBeGreaterThanOrEqual(44);
      expect(button.left).toBeGreaterThanOrEqual(geometry.map.left - 1);
      expect(button.right).toBeLessThanOrEqual(geometry.map.right + 1);
      expect(button.top).toBeGreaterThanOrEqual(geometry.map.top - 1);
      expect(button.bottom).toBeLessThanOrEqual(geometry.map.bottom + 1);
    }
    // zoom buttons sit at the start edge (mirrored in Arabic), the close button at the end edge
    if (dir === 'ltr') {
      expect(geometry.zoomIn.left).toBeLessThan(geometry.w / 2);
      expect(geometry.close.left).toBeGreaterThan(geometry.w / 2);
    } else {
      expect(geometry.zoomIn.left).toBeGreaterThan(geometry.w / 2);
      expect(geometry.close.left).toBeLessThan(geometry.w / 2);
    }
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(results.violations).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(full).toBeHidden();
    await expect(page.getByTestId('location-map')).toBeVisible();
  });
}
