// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Renders the Apple app icon from icon.html into the app's asset catalog (apps/apple): `ios-1024.png`, the single
 * size iOS and iPadOS take, and the ten sizes the Mac wants, from 16 to 512 points at 1x and 2x. Run from the
 * web workspace with `node tools/apple-icon/render.mjs`; the Playwright browser of the e2e tests does the drawing,
 * and each size is drawn at that size rather than scaled down from a picture, so edges stay crisp.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { chromium } from '@playwright/test';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '..', '..', '..', 'apps', 'apple', 'Bridge', 'Assets.xcassets', 'AppIcon.appiconset');
const source = pathToFileURL(join(here, 'icon.html')).href;
const MAC_POINTS = [16, 32, 128, 256, 512];

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
await mkdir(out, { recursive: true });

/** Draws the canvas at `size` pixels, in the Mac composition when `mac` is set, into `file`. */
async function render(file, size, mac) {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  await page.goto(source);
  await page.evaluate(
    ({ scale, mac }) => {
      const canvas = document.getElementById('canvas');
      if (mac) canvas.classList.add('mac');
      canvas.style.transform = `scale(${scale})`;
      canvas.style.transformOrigin = '0 0';
    },
    { scale: size / 1024, mac },
  );
  await writeFile(join(out, file), await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } }));
  await page.close();
}

const images = [];
await render('ios-1024.png', 1024, false);
images.push({ filename: 'ios-1024.png', idiom: 'universal', platform: 'ios', size: '1024x1024' });
for (const points of MAC_POINTS) {
  for (const scale of [1, 2]) {
    const file = `mac-${points}@${scale}x.png`;
    await render(file, points * scale, true);
    images.push({ filename: file, idiom: 'mac', scale: `${scale}x`, size: `${points}x${points}` });
  }
}
await writeFile(join(out, 'Contents.json'), `${JSON.stringify({ images, info: { author: 'xcode', version: 1 } }, null, 2)}\n`);
await browser.close();
console.log(`wrote ${images.length} icons to ${out}`);
