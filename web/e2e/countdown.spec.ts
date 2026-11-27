// SPDX-License-Identifier: AGPL-3.0-only
import { expect, test } from '@playwright/test';

import { ownNetwork } from './network';

/**
 * A number that counts keeps its width (docs/design.md, "Rules"). The interface font has no tabular figures, so every digit of a
 * countdown stands in a box of one width (components/Digits.tsx). Without that the line of the expiry on a secret's page gets wider
 * and narrower every second, and in a window about as wide as that line needs, the buttons beside it hop between its end and a line
 * of their own. The rule is the same at every width: one size is enough.
 */
test.beforeEach(() => {
  test.skip(test.info().project.name !== 'desktop', 'one size is enough');
});

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders(ownNetwork());
});

/** What a countdown showed over a few seconds, frame by frame: its texts, its widths, the widths of its line, and its digits' boxes. */
interface Watched {
  readonly texts: string[];
  readonly widths: number[];
  readonly lines: number[];
  readonly boxes: { readonly left: number; readonly width: number }[][];
}

for (const locale of ['en', 'ar'] as const) {
  test(`the countdown on a secret's page keeps its width, and its digits their places, as it ticks (${locale})`, async ({ page }) => {
    await page.addInitScript((code) => {
      try {
        window.localStorage.setItem('bridge.locale', code);
      } catch {
        // storage blocked: the language stays the browser's
      }
    }, locale);
    await page.goto('/?do=password');
    await page.locator('textarea').first().fill('a secret that counts down');
    await page.getByTestId('create').click();
    await expect(page.getByTestId('share-overlay')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('share-done').click();
    const countdown = page.getByTestId('countdown');
    await expect(countdown).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    // the screen slides in from the side (pages.module.css, stepBack): the digits are looked at once it stands still
    await page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter((a) => a.effect?.getTiming().iterations !== Infinity)
          .map((a) => a.finished.catch(() => undefined)),
      ),
    );
    // three ticks and a little more, every frame
    const seen = await page.evaluate(
      () =>
        new Promise<Watched>((resolve) => {
          const el = document.querySelector('[data-testid="countdown"]') as HTMLElement;
          const line = el.closest('div') as HTMLElement;
          const got: Watched = { texts: [], widths: [], lines: [], boxes: [] };
          const started = performance.now();
          const look = (): void => {
            got.texts.push(el.textContent);
            got.widths.push(el.getBoundingClientRect().width);
            got.lines.push(line.getBoundingClientRect().width);
            got.boxes.push(
              Array.from(el.querySelectorAll('[data-char]'))
                .filter((box) => /\d/u.test(box.getAttribute('data-char') ?? ''))
                .map((box) => {
                  const r = box.getBoundingClientRect();
                  return { left: r.left, width: r.width };
                }),
            );
            if (performance.now() - started < 3400) requestAnimationFrame(look);
            else resolve(got);
          };
          requestAnimationFrame(look);
        }),
    );
    const texts = [...new Set(seen.texts)];
    // what is read is the time itself, once, in the digits every language shows it in
    for (const text of texts) expect(text).toMatch(/^\d\d:\d\d:\d\d$/u);
    expect(texts.length, `the countdown ticked: ${texts.join(' ')}`).toBeGreaterThanOrEqual(3);
    const spread = (values: readonly number[]): number => Math.max(...values) - Math.min(...values);
    expect(spread(seen.widths), `the countdown's width over ${texts.join(' ')}: ${[...new Set(seen.widths.map((w) => w.toFixed(2)))].join(' ')}`).toBeLessThanOrEqual(0.01);
    expect(spread(seen.lines), `the width of its line: ${[...new Set(seen.lines.map((w) => w.toFixed(2)))].join(' ')}`).toBeLessThanOrEqual(0.01);
    // six digits, each in a box as wide as the others, standing where they stood a second before, left to right in every language
    for (const boxes of seen.boxes) {
      expect(boxes.length).toBe(6);
      expect(spread(boxes.map((box) => box.width))).toBeLessThanOrEqual(0.01);
      for (let i = 1; i < boxes.length; i += 1) expect((boxes[i]?.left ?? 0) - (boxes[i - 1]?.left ?? 0)).toBeGreaterThan(1);
    }
    for (let i = 0; i < 6; i += 1) expect(spread(seen.boxes.map((boxes) => boxes[i]?.left ?? 0)), `digit ${String(i + 1)} stays in its place`).toBeLessThanOrEqual(0.01);
  });
}

for (const locale of ['en', 'ar'] as const) {
  test(`the clock of the Cases page keeps its chip's width and place as it ticks (${locale})`, async ({ page }) => {
    // the chip is centred under its controls: a clock that got wider and narrower with its digits moved both its edges every second
    await page.addInitScript((code) => {
      try {
        window.localStorage.setItem('bridge.locale', code);
      } catch {
        // storage blocked: the language stays the browser's
      }
    }, locale);
    await page.goto('/cases');
    const clock = page.getByTestId('cases-clock');
    await clock.scrollIntoViewIfNeeded();
    await expect(clock).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    // three ticks and a little more, every frame
    const seen = await page.evaluate(
      () =>
        new Promise<{ texts: string[]; widths: number[]; lefts: number[]; chips: number[] }>((resolve) => {
          const el = document.querySelector('[data-testid="cases-clock"]') as HTMLElement;
          const chip = el.parentElement as HTMLElement;
          const got = { texts: [] as string[], widths: [] as number[], lefts: [] as number[], chips: [] as number[] };
          const started = performance.now();
          const look = (): void => {
            const box = chip.getBoundingClientRect();
            got.texts.push(el.textContent);
            got.widths.push(el.getBoundingClientRect().width);
            // the chip's place in its own box: the page may be moving under the pointer's wheel, the chip in its box may not
            got.lefts.push(box.left - (chip.offsetParent as HTMLElement).getBoundingClientRect().left);
            got.chips.push(box.width);
            if (performance.now() - started < 3400) requestAnimationFrame(look);
            else resolve(got);
          };
          requestAnimationFrame(look);
        }),
    );
    const texts = [...new Set(seen.texts)];
    for (const text of texts) expect(text).toMatch(/^\d\d:\d\d:\d\d$/u);
    expect(texts.length, `the clock ticked: ${texts.join(' ')}`).toBeGreaterThanOrEqual(3);
    const spread = (values: readonly number[]): number => Math.max(...values) - Math.min(...values);
    expect(spread(seen.widths), `the clock's width over ${texts.join(' ')}`).toBeLessThanOrEqual(0.01);
    expect(spread(seen.chips), `the chip's width`).toBeLessThanOrEqual(0.01);
    expect(spread(seen.lefts), `the chip's place`).toBeLessThanOrEqual(0.01);
  });
}
