// SPDX-License-Identifier: AGPL-3.0-only
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

async function expectAccessible(page: Page): Promise<void> {
  const settled = (): Promise<unknown> =>
    page.waitForFunction(() => document.getAnimations().every((animation) => animation.effect?.getTiming().iterations === Infinity || animation.playState !== 'running'), undefined, { timeout: 5000 });
  await settled();
  await page.waitForTimeout(150);
  await settled();
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
}

test('the agent guide is an English article, the two actions match in height, and the page does not scroll sideways', async ({ page }) => {
  await page.goto('/agents');
  const article = page.getByTestId('agents-article');
  await expect(article).toBeVisible();
  await expect(article).toHaveAttribute('lang', 'en');
  await expect(article).toHaveAttribute('dir', 'ltr');
  const title = page.getByRole('heading', { level: 1 });
  await expect(title).toHaveCount(1);
  await expect(title).toHaveText('For AI agents');
  const titleBeforeLead = await page.evaluate(() => {
    const heading = document.querySelector('h1');
    const lead = document.querySelector('[class*="lead"]');
    if (heading === null || lead === null) return false;
    return Boolean(heading.compareDocumentPosition(lead) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(titleBeforeLead).toBe(true);
  const copy = page.getByTestId('agents-copy');
  const markdown = page.getByTestId('agents-markdown');
  await expect(copy).toBeVisible();
  await expect(markdown).toHaveAttribute('href', '/agents.md');
  const copyBox = await copy.boundingBox();
  const markdownBox = await markdown.boundingBox();
  expect(copyBox).not.toBeNull();
  expect(markdownBox).not.toBeNull();
  expect(Math.abs((copyBox?.height ?? 0) - (markdownBox?.height ?? 0))).toBeLessThan(1);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await expect(page.getByTestId('footer-agents')).toBeVisible();
  await expectAccessible(page);
});

test('the phone menu sends About to Passwork, and /cases still shows the seven cases', async ({ page }) => {
  test.skip(test.info().project.name !== 'mobile', 'on a phone About is in the menu');
  await page.goto('/');
  await page.getByTestId('menu-button').click();
  await expect(page.getByTestId('phone-menu').getByRole('link', { name: 'About' })).toHaveAttribute('href', 'https://passwork.pro/bridge/');
  await page.goto('/cases');
  await expect(page.getByTestId('case')).toHaveCount(7);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/cases$/u);
  await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(1);
});

test('public pages keep one set of metadata from /agents through developers to home', async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop', 'the header links stand in the header from 901 px');
  await page.goto('/agents');
  await expect(page.locator('link[rel="alternate"][type="text/markdown"]')).toHaveCount(1);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/agents$/u);
  await expect(page.getByTestId('nav-developers')).toHaveAttribute('href', 'https://passwork.pro/bridge/developers/');
  await page.goto('/developers');
  await expect(page).toHaveURL(/\/developers$/u);
  await expect(page.locator('link[rel="alternate"]')).toHaveCount(0);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/developers$/u);
  await expect(page.locator('meta[property="og:type"]')).toHaveAttribute('content', 'article');
  await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(1);
  expect(await page.locator('script[type="application/ld+json"]').evaluate((node) => node.textContent ?? '')).toContain('TechArticle');
  await page.getByRole('link', { name: 'Bridge by Passwork — home' }).click();
  await expect(page).toHaveURL(/\/$/u);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/$/u);
  await expect(page.locator('meta[property="og:type"]')).toHaveAttribute('content', 'website');
  await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(1);
  expect(await page.locator('script[type="application/ld+json"]').evaluate((node) => node.textContent ?? '')).toContain('WebSite');
  expect(page.url()).not.toContain('/b/');
});

test('the guide stays English and left to right in Arabic, in both themes', async ({ browser, viewport }) => {
  test.skip(test.info().project.name !== 'desktop', 'the theme and the language are set on one project');
  for (const scheme of ['light', 'dark'] as const) {
    const context = await browser.newContext({ viewport: viewport ?? { width: 1280, height: 800 }, colorScheme: scheme, locale: 'ar' });
    const page = await context.newPage();
    await page.addInitScript(() => localStorage.setItem('bridge.locale', 'ar'));
    await page.goto('/agents');
    await expect(page.getByTestId('footer-agents')).toBeVisible();
    const article = page.getByTestId('agents-article');
    await expect(article).toHaveAttribute('dir', 'ltr');
    await expect(article).toHaveAttribute('lang', 'en');
    const direction = await page.evaluate(() => getComputedStyle(document.documentElement).direction);
    expect(direction).toBe('rtl');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    await expectAccessible(page);
    await context.close();
  }
});
