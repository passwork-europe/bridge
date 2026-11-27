// SPDX-License-Identifier: AGPL-3.0-only
import { expect, test } from '@playwright/test';

/**
 * Settings opens without a jump on the iPhone app. While the sheet slides up, every frame must find the page, the root and
 * the sheet unscrolled, the sheet the same size and sitting on the same edge, and no control focused (a focus() on a sheet
 * that is still below the screen makes WebKit scroll to it). The motion is on: a reduced-motion run would skip the slide.
 */
const PHONES = [
  { name: 'SE', width: 375, height: 667 },
  { name: '15', width: 393, height: 852 },
  { name: 'Pro Max', width: 440, height: 956 },
];

for (const { name, width, height } of PHONES) {
  test(`iPhone ${name}: Settings slides up with no jump, no scroll and no focus move`, async ({ page }) => {
    test.skip(page.viewportSize() === null || page.viewportSize()!.width > 600, 'the phone project only');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize({ width, height });
    await page.addInitScript(() => {
      window.bridgeApp = { platform: 'ios', server: location.origin };
    });
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-app', 'ios');
    const opener = page.locator('[data-testid=app-settings-row], [data-testid=rail-settings]').first();
    await expect(opener).toBeVisible();
    await page.waitForTimeout(700); // the first screen's own entrance

    await page.evaluate(() => {
      const frames: { scroll: number; root: number; form: number; h: number; edge: number; focus: string }[] = [];
      (window as unknown as { __frames: typeof frames }).__frames = frames;
      const start = performance.now();
      let seen = 0;
      const tick = (): void => {
        const form = document.querySelector<HTMLElement>('[data-testid=settings-dialog]');
        if (form) {
          if (seen === 0) seen = performance.now();
          const parent = form.parentElement!;
          frames.push({
            scroll: window.scrollY,
            root: document.getElementById('root')?.scrollTop ?? 0,
            form: form.scrollTop,
            h: form.offsetHeight,
            edge: Math.round(parent.clientHeight - (form.offsetTop + form.offsetHeight)),
            focus: document.activeElement?.getAttribute('role') ?? document.activeElement?.tagName ?? '',
          });
        }
        // the window of samples runs from the dialog's first frame, not from the click: a loaded runner may take seconds to open it
        const now = performance.now();
        if (seen === 0 ? now - start < 8000 : now - seen < 700) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await opener.click();
    await expect(page.locator('[data-testid=settings-dialog]')).toBeVisible();
    await page.waitForTimeout(1000);
    const frames = await page.evaluate(() => (window as unknown as { __frames: { scroll: number; root: number; form: number; h: number; edge: number; focus: string }[] }).__frames);

    expect(frames.length).toBeGreaterThan(0); // a loaded CI runner paints few frames
    for (const frame of frames) {
      expect(frame.scroll).toBe(0);
      expect(frame.root).toBe(0);
      expect(frame.form).toBe(0);
      expect(frame.focus).not.toBe('radio');
    }
    expect(new Set(frames.map((frame) => frame.h)).size).toBe(1);
    expect(new Set(frames.map((frame) => frame.edge)).size).toBe(1);
  });
}
