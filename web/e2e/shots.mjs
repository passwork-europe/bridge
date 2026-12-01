// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Visual QA: walks the real app (server + built web) and saves full-page
 * screenshots of every screen on desktop / tablet / phone, light and dark.
 *
 *   node e2e/shots.mjs <out-dir> [desktop|tablet|mobile] [light|dark]
 *
 * Requires the server at BASE (default http://127.0.0.1:8080).
 */
import { mkdirSync } from 'node:fs';
import { chromium, devices } from '@playwright/test';

const [outDir = 'shots', device = 'desktop', scheme = 'light'] = process.argv.slice(2);
const BASE = process.env.BASE ?? 'http://127.0.0.1:8080';
mkdirSync(outDir, { recursive: true });

const presets = {
  desktop: { viewport: { width: 1440, height: 900 } },
  tablet: { ...devices['iPad Mini'] },
  mobile: { ...devices['iPhone 14 Pro'] },
};

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const context = await browser.newContext({ ...presets[device], colorScheme: scheme, permissions: ['clipboard-read', 'clipboard-write'] });
const page = await context.newPage();
const shot = async (name) => {
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${outDir}/${device}-${scheme}-${name}.png`, fullPage: true });
  console.log('shot', `${device}-${scheme}-${name}`);
};

await page.goto(`${BASE}/`);
await page.waitForSelector('[data-testid="tile-password"]');
await shot('01-home');
await page.goto(`${BASE}/?do=password`);
await page.waitForSelector('[data-testid="create"]');
await page.getByRole('combobox', { name: 'Views' }).selectOption('100');
await shot('02-home-select');

// a two-way chat: the owner opens it, the recipient replies
await page.goto(`${BASE}/?do=chat`);
await page.getByRole('button', { name: 'Open secure chat' }).click();
await page.waitForSelector('[data-testid="share-overlay"]', { timeout: 15000 });
await shot('03-share-link');
const link = page.url();
await page.getByRole('tab', { name: 'QR code' }).click();
await page.waitForSelector('img[alt="QR code of the secure link"]');
await shot('04-share-qr');
await page.getByRole('tab', { name: 'Code', exact: true }).click();
await page.waitForFunction(() => /^[A-Z]{3}-[A-Z]{3}$/.test(document.querySelector('[data-testid="connect-code"]')?.textContent ?? ''));
await shot('05-share-code');
await page.getByTestId('share-done').click();
await page.waitForSelector('[data-testid="bridge-card"]');
await page.getByTestId('composer').fill('correct horse battery staple');
await page.getByTestId('send').click();
await page.waitForSelector('[data-testid="message"]');
await shot('06-owner-chat');

// recipient in a second context
const guestContext = await browser.newContext({ ...presets[device], colorScheme: scheme });
const guest = await guestContext.newPage();
await guest.goto(link);
await guest.getByTestId('reveal-secret').click();
await guest.waitForSelector('[data-testid="message"]');
await guest.waitForTimeout(600);
await guest.screenshot({ path: `${outDir}/${device}-${scheme}-07-guest.png`, fullPage: true });
await guest.getByTestId('composer').fill('got it, thanks');
await guest.getByTestId('send').click();
await guest.waitForFunction(() => document.querySelectorAll('[data-testid="message"]').length === 2);
await guest.waitForTimeout(400);
await guest.screenshot({ path: `${outDir}/${device}-${scheme}-08-guest-replied.png`, fullPage: true });
await page.waitForFunction(() => document.querySelectorAll('[data-testid="message"]').length === 2);
await shot('09-owner-live');

// second reader hits the view limit
const third = await browser.newContext({ ...presets[device], colorScheme: scheme });
const reader = await third.newPage();
await reader.goto(link);
await reader.waitForSelector('[data-status="view_limit"]');
await reader.screenshot({ path: `${outDir}/${device}-${scheme}-10-view-limit.png`, fullPage: true });

// delete
await page.getByTestId('delete-bridge').click();
await page.waitForSelector('[role="dialog"]');
await shot('11-delete-dialog');
await page.getByRole('dialog').getByRole('button', { name: 'Delete bridge' }).click();
await page.waitForSelector('[data-testid="tile-password"]');
await guest.waitForSelector('[data-status="deleted"]');
await guest.screenshot({ path: `${outDir}/${device}-${scheme}-12-guest-deleted.png`, fullPage: true });

await page.goto(`${BASE}/connect`);
await page.waitForSelector('[data-testid="cell-0"]');
await shot('13-connect');
await page.goto(`${BASE}/developers`);
await page.waitForSelector('#sample');
await shot('14-developers');
await page.goto(`${BASE}/b/nothing#bad`);
await page.waitForSelector('[data-status="invalid_link"]');
await shot('15-invalid-link');
await page.goto(`${BASE}/nowhere`);
await shot('16-not-found');

await browser.close();
