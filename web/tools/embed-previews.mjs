// SPDX-License-Identifier: AGPL-3.0-only
/*
 * Redraws the two pictures of the embedded tool on the For developers page (src/assets/embed-light.webp and
 * embed-dark.webp) from the real build: the tool in an iframe, as another site shows it, cut to its own height.
 *
 *   npm run build && BRIDGE_PORT=8080 BRIDGE_PUBLIC_DIR=web/dist node server/dist/main.js &
 *   node web/tools/embed-previews.mjs            (CHROME_PATH points at a Chromium when none is installed)
 */
import { createServer } from 'node:http';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const BASE = process.env.BRIDGE_URL ?? 'http://localhost:8080';
const WIDTH = 1200;
const out = (name) => fileURLToPath(new URL(`../src/assets/${name}`, import.meta.url));

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
for (const theme of ['light', 'dark']) {
  const site = createServer((_request, response) => {
    response.setHeader('content-type', 'text/html; charset=utf-8');
    response.end(`<!doctype html><body style="margin:0"><iframe id="b" src="${BASE}/embed?theme=${theme}" title="Bridge" style="display:block;width:${String(WIDTH)}px;height:900px;border:0"></iframe>`);
  });
  await new Promise((done) => site.listen(0, 'localhost', done));
  const page = await browser.newPage({ viewport: { width: WIDTH, height: 1000 }, colorScheme: theme });
  await page.goto(`http://localhost:${String(site.address().port)}/`);
  const frame = page.frameLocator('#b');
  await frame.getByTestId('tile-password').waitFor();
  await page.waitForTimeout(1500);
  const height = await frame.locator('html').evaluate(() => Math.ceil(document.documentElement.getBoundingClientRect().height));
  await page.evaluate((value) => {
    document.getElementById('b').style.height = `${String(value)}px`;
  }, height);
  await page.waitForTimeout(800);
  const png = await page.locator('#b').screenshot({ omitBackground: true });
  // Chromium writes WebP itself: draw the screenshot on a canvas and take it back out
  const webp = await page.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    canvas.getContext('2d').drawImage(image, 0, 0);
    return canvas.toDataURL('image/webp', 0.9).split(',')[1];
  }, png.toString('base64'));
  writeFileSync(out(`embed-${theme}.webp`), Buffer.from(webp, 'base64'));
  await page.close();
  site.close();
}
await browser.close();
