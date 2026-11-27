// SPDX-License-Identifier: AGPL-3.0-only
// Renders web/tools/og/og.html to web/public/og.png (1200 × 630), the picture shown when a Bridge link is pasted
// into Slack, Telegram, iMessage and the like. Needs Playwright's Chromium (CHROME_PATH may point at one).
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { chromium } from '@playwright/test';

const here = dirname(fileURLToPath(import.meta.url));
const out = process.argv[2] ?? join(here, '../../public/og.png');
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.goto(`file://${join(here, 'og.html')}`);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: out, type: 'png' });
await browser.close();
console.log(`wrote ${out}`);
