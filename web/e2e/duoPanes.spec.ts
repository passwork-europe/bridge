// SPDX-License-Identifier: AGPL-3.0-only
import { expect, test, type Page } from '@playwright/test';
import { type Box, INNER, INNER_STANDING, IPAD_SIDE, near, NONE, open, OUTER, OUTER_LEFT, panes, pose, settled } from './duoShell';
import { ownNetwork } from './network';

/**
 * The two panes of the framed app (docs/specs/app-frame.md, section 6): where the step guide stands beside the tool (FRAME-PANE-02), how
 * wide it is and what margins it keeps, in the apps and on the website (FRAME-PANE-06), and the tool laid out as on a phone in the
 * compact pane (FRAME-DET-05, FRAME-PANE-07). The poses and the shell's helpers are in duoShell.ts.
 */
test.beforeEach(() => {
  test.skip(test.info().project.name !== 'mobile', 'one project drives the sizes itself');
});

// A network of the test's own (network.ts): the name a test asks for is free, and the list of devices nearby holds this test's alone
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders(ownNetwork());
});

test('the guide stands only where it has 240 pt beside the tool\'s pane: up to 785 pt beside the strip, 777 pt beside the rail\'s gutter and 644 pt standing the tool has the whole frame', async ({ page }) => {
  // FRAME-PANE-02: a guide under 240 pt breaks its steps into three and four lines. Beside the strip the frame is the window less 104 pt,
  // beside the rail's gutter less 96 pt, and the pane keeps 438 pt there; a standing frame is the window less 32 pt, and its pane keeps 369 pt
  const guide = page.locator('[class*="_appCard_"] > [class*="_guide_"]');
  const wholeFrame = async (): Promise<number> =>
    page.evaluate(() => {
      const main = document.querySelector('[class*="_appCard_"] > [class*="_appMain_"]')?.getBoundingClientRect();
      const frame = document.querySelector('[class*="_appCard_"]')?.getBoundingClientRect();
      return main && frame ? frame.width - main.width : -1;
    });
  for (const window of [
    { name: 'beside the strip at the end', platform: 'ios', height: 700, insets: OUTER.insets, narrowest: 600, alone: 785 },
    { name: 'beside the strip at the start', platform: 'ios', height: 700, insets: OUTER_LEFT.insets, narrowest: 600, alone: 785 },
    // an iPad window wider than tall, where the rail stands in its gutter: 651 pt is the narrowest such window of this height
    { name: 'beside the rail\'s gutter', platform: 'ipados', height: 650, insets: IPAD_SIDE.insets, narrowest: 651, alone: 777 },
    // standing with no strip, the frame has the window's whole width
    { name: 'standing', platform: 'ipados', height: 900, insets: IPAD_SIDE.insets, narrowest: 600, alone: 644 },
  ] as const) {
    await open(page, { ...window, width: window.alone }, '/?do=password');
    await settled(page);
    await expect(guide, `${window.name}, ${String(window.alone)} pt`).toBeHidden();
    // the tool has the whole frame (less its border)
    expect(await wholeFrame(), `${window.name}, ${String(window.alone)} pt`).toBeLessThanOrEqual(4.5);
    await page.setViewportSize({ width: window.narrowest, height: window.height });
    await expect(guide, `${window.name}, ${String(window.narrowest)} pt`).toBeHidden();
    expect(await wholeFrame(), `${window.name}, ${String(window.narrowest)} pt`).toBeLessThanOrEqual(4.5);
    await page.setViewportSize({ width: window.alone + 1, height: window.height });
    await expect(guide, `${window.name}, ${String(window.alone + 1)} pt`).toBeVisible();
    await settled(page);
    const got = await panes(page);
    expect(Math.abs(got.guide.width - 240), `${window.name}, ${String(window.alone + 1)} pt: the guide is ${String(got.guide.width)} pt wide, not 240`).toBeLessThanOrEqual(0.75);
  }
});

test('the guide takes the width the tool\'s pane leaves, from 240 to 300 pt in a frame and from 231 pt in the Mac\'s window, in every window with two panes', async ({ page }) => {
  test.setTimeout(120_000);
  // FRAME-PANE-06. The numbers by hand. A standing frame is the window less 32 pt, and its line takes 2 pt on each side; the Mac's card is the
  // window itself. The pane keeps 438 pt; where a window has no room for that and the guide, it keeps 369 pt and the guide stops at 264 pt.
  const windows = [
    { name: 'an iPad window of 645 pt, standing', platform: 'ipados', width: 645, height: 900, insets: IPAD_SIDE.insets, guide: 240, pane: 369 },
    { name: 'an iPad window of 656 pt, standing', platform: 'ipados', width: 656, height: 900, insets: IPAD_SIDE.insets, guide: 251, pane: 369 },
    { name: INNER_STANDING.name, platform: 'ios', width: INNER_STANDING.width, height: INNER_STANDING.height, insets: INNER_STANDING.insets, guide: 264, pane: 369 },
    { name: 'an iPad window of 700 pt, standing', platform: 'ipados', width: 700, height: 1000, insets: IPAD_SIDE.insets, guide: 264, pane: 400 },
    { name: 'an iPad window of 737 pt, standing', platform: 'ipados', width: 737, height: 1000, insets: IPAD_SIDE.insets, guide: 264, pane: 437 },
    { name: 'an iPad window of 738 pt, standing', platform: 'ipados', width: 738, height: 1000, insets: IPAD_SIDE.insets, guide: 264, pane: 438 },
    { name: 'iPad mini standing', platform: 'ipados', width: 744, height: 1133, insets: IPAD_SIDE.insets, guide: 270, pane: 438 },
    { name: 'an iPad window of 774 pt, standing', platform: 'ipados', width: 774, height: 1000, insets: IPAD_SIDE.insets, guide: 300, pane: 438 },
    { name: 'an iPad of 834 pt standing', platform: 'ipados', width: 834, height: 1210, insets: IPAD_SIDE.insets, guide: 300, pane: 498 },
    // beside the strip (the frame is the window less 104 pt) and beside the rail's gutter (less 96 pt) the pane keeps its 438 pt from the
    // first width that shows the guide there (FRAME-PANE-02)
    { name: 'a window of 786 pt beside the strip', platform: 'ios', width: 786, height: 700, insets: OUTER.insets, guide: 240, pane: 438 },
    { name: 'a window of 820 pt beside the strip', platform: 'ios', width: 820, height: 700, insets: OUTER.insets, guide: 274, pane: 438 },
    { name: 'an iPad window of 778 pt beside the rail\'s gutter', platform: 'ipados', width: 778, height: 650, insets: IPAD_SIDE.insets, guide: 240, pane: 438 },
    { name: INNER.name, platform: 'ios', width: INNER.width, height: INNER.height, insets: INNER.insets, guide: 300, pane: 543 },
    { name: 'the Mac\'s window of 600 pt', platform: 'macos', width: 600, height: 700, insets: NONE, guide: 231, pane: 369 },
    { name: 'the Mac\'s window of 640 pt', platform: 'macos', width: 640, height: 700, insets: NONE, guide: 264, pane: 376 },
    { name: 'the Mac\'s window of 702 pt', platform: 'macos', width: 702, height: 700, insets: NONE, guide: 264, pane: 438 },
    { name: 'the Mac\'s window of 738 pt', platform: 'macos', width: 738, height: 700, insets: NONE, guide: 300, pane: 438 },
    { name: 'the Mac\'s window of 1000 pt', platform: 'macos', width: 1000, height: 700, insets: NONE, guide: 300, pane: 700 },
  ] as const;
  for (const window of windows) {
    await open(page, window, '/?do=password');
    await settled(page);
    const got = await panes(page);
    expect(Math.abs(got.guide.width - window.guide), `${window.name}: the guide is ${String(got.guide.width)} pt wide, not ${String(window.guide)}`).toBeLessThanOrEqual(0.75);
    expect(Math.abs(got.main.width - window.pane), `${window.name}: the pane is ${String(got.main.width)} pt wide, not ${String(window.pane)}`).toBeLessThanOrEqual(0.75);
  }
});

test('on the website the guide stands beside the tool from 768 px, and takes the width the tool\'s pane leaves, from 254 to 340 pt', async ({ page }) => {
  // FRAME-PANE-06: the site's card is the window less 48 pt, and its line takes 2 pt on each side; the pane keeps 462 pt
  for (const window of [
    { width: 768, guide: 254, pane: 462 },
    { width: 820, guide: 306, pane: 462 },
    { width: 900, guide: 340, pane: 508 },
  ] as const) {
    await page.setViewportSize({ width: window.width, height: 900 });
    await page.goto('/?do=password');
    await settled(page);
    const got = await panes(page);
    expect(Math.abs(got.guide.width - window.guide), `the website at ${String(window.width)} pt: the guide is ${String(got.guide.width)} pt wide, not ${String(window.guide)}`).toBeLessThanOrEqual(0.75);
    expect(Math.abs(got.main.width - window.pane), `the website at ${String(window.width)} pt: the pane is ${String(got.main.width)} pt wide, not ${String(window.pane)}`).toBeLessThanOrEqual(0.75);
    // side by side, the list of steps shown whole: nothing folds it there
    expect(got.guide.right, `the website at ${String(window.width)} pt`).toBeLessThanOrEqual(got.main.left + 0.5);
    await expect(page.getByTestId('flow-guide-toggle')).toBeHidden();
    await expect(page.getByTestId('flow-step').first()).toBeVisible();
  }
});

for (const dir of ['ltr', 'rtl'] as const) {
  test(`on the website a window of 600 to 767 px has the guide under the tool, and the tool has the card's whole width (${dir})`, async ({ page }) => {
    // FRAME-PANE-06: beside the tool the guide was 196 to 253 pt wide there, a step's name on two lines and its hint on three and four,
    // and up to 709 px the pane had less than its 462 pt
    await page.addInitScript((locale) => {
      try {
        window.localStorage.setItem('bridge.locale', locale);
      } catch {
        // storage blocked: the language stays the browser's
      }
    }, dir === 'rtl' ? 'ar' : 'en');
    const stacked = async (label: string, width: number): Promise<void> => {
      const got = await panes(page);
      // the card is the window less 48 pt; each pane runs from one of its lines to the other (2 pt each), the guide under the tool
      expect(Math.abs(got.card.width - (width - 48)), `${label}: the card is ${String(got.card.width)} pt wide`).toBeLessThanOrEqual(0.75);
      for (const [name, pane] of [['the tool', got.main], ['the guide', got.guide]] as const) {
        expect(Math.abs(pane.left - (got.card.left + 2)), `${label}: ${name} starts at the card's line`).toBeLessThanOrEqual(0.75);
        expect(Math.abs(pane.right - (got.card.right - 2)), `${label}: ${name} ends at the card's line`).toBeLessThanOrEqual(0.75);
      }
      expect(got.guide.top, `${label}: the guide is under the tool`).toBeGreaterThanOrEqual(got.main.bottom - 0.5);
      // nothing leaves the window sideways
      expect(await page.evaluate(() => (document.scrollingElement ?? document.documentElement).scrollWidth - window.innerWidth), label).toBeLessThanOrEqual(0);
    };
    for (const width of [600, 669, 710, 767]) {
      const label = `the website at ${String(width)} px`;
      await page.setViewportSize({ width, height: 900 });
      // the first screen: "How Bridge works" under the tool, its four steps shown whole
      await page.goto('/');
      await settled(page);
      await stacked(`${label}, the first screen`, width);
      await expect(page.getByTestId('flow-guide-toggle'), label).toBeHidden();
      await expect(page.getByTestId('flow-step'), label).toHaveCount(4);
      for (const step of await page.getByTestId('flow-step').all()) await expect(step, label).toBeVisible();
      if (dir === 'ltr') {
        // the words of the English guide have the card's width: a step's name on one line of 20 pt, its hint on one of 18 pt or two
        const lines = await page.evaluate(() => {
          const heights = (selector: string): number[] => [...document.querySelectorAll(selector)].map((el) => el.getBoundingClientRect().height);
          return { names: heights('[data-testid="flow-step"] [class*="_guideStepTitle_"]'), hints: heights('[data-testid="flow-step"] [class*="_guideStepText_"]') };
        });
        for (const name of lines.names) expect(name, `${label}: a step's name`).toBeLessThanOrEqual(20.5);
        for (const hint of lines.hints) expect(hint, `${label}: a step's hint`).toBeLessThanOrEqual(36.5);
      }
      // a tool: its steps fold to one row under it, a finger tall, and a press opens them
      await page.goto('/?do=password');
      await settled(page);
      await stacked(`${label}, a tool`, width);
      const toggle = page.getByTestId('flow-guide-toggle');
      await expect(toggle, label).toBeVisible();
      expect((await toggle.boundingBox())?.height ?? 0, `${label}: the folded steps are a row a finger tall`).toBeGreaterThanOrEqual(44);
      await expect(page.getByTestId('flow-step').first(), label).toBeHidden();
      await toggle.click();
      await expect(toggle, label).toHaveAttribute('aria-expanded', 'true');
      for (const step of await page.getByTestId('flow-step').all()) await expect(step, label).toBeVisible();
      await stacked(`${label}, a tool with its steps open`, width);
    }
    // one pixel wider the guide stands beside the tool again, where the line starts
    await page.setViewportSize({ width: 768, height: 900 });
    await page.goto('/?do=password');
    await settled(page);
    const beside = await panes(page);
    near(beside.guide.width, 254);
    near(beside.main.width, 462);
    if (dir === 'ltr') expect(beside.guide.right).toBeLessThanOrEqual(beside.main.left + 0.5);
    else expect(beside.guide.left).toBeGreaterThanOrEqual(beside.main.right - 0.5);
  });
}

test('on the website in a window of 600 to 767 px a chat stands in one column: the list keeps its height, the field stands under it, the steps fold under the chat', async ({ page }) => {
  // FRAME-PANE-06: beside the guide the list takes the height the guide gives the card; with the guide under the chat it has its own, 260 pt
  // at the least, and must not fold to nothing
  for (const width of [600, 767]) {
    const label = `the website at ${String(width)} px`;
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/?do=chat');
    await page.getByTestId('create').click();
    await expect(page.getByTestId('share-overlay')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('share-done').click();
    await expect(page.getByTestId('composer')).toBeVisible();
    await settled(page);
    const got = await panes(page);
    expect(got.guide.top, `${label}: the guide is under the chat`).toBeGreaterThanOrEqual(got.main.bottom - 0.5);
    const list = await page.getByRole('log').boundingBox();
    const field = await page.getByTestId('composer').boundingBox();
    if (!list || !field) throw new Error('the chat has no list or no field');
    expect(list.height, `${label}: the list of messages`).toBeGreaterThanOrEqual(260);
    expect(field.y, `${label}: the field stands under the list`).toBeGreaterThanOrEqual(list.y + list.height - 0.5);
    expect(field.y + field.height, `${label}: the field is inside the chat's pane`).toBeLessThanOrEqual(got.main.bottom + 0.5);
    await expect(page.getByTestId('flow-guide-toggle'), label).toBeVisible();
    await expect(page.getByTestId('flow-step').first(), label).toBeHidden();
  }
});

for (const dir of ['ltr', 'rtl'] as const) {
  test(`on the inner display standing the guide is 264 pt wide at the start of the frame, and its steps read in short lines (${dir})`, async ({ page }) => {
    // FRAME-PANE-06: on the device the guide was 196 pt wide there, with every step's name broken in two and its hint in three to five lines
    await open(page, INNER_STANDING, '/', { dir });
    await settled(page);
    const got = await panes(page);
    near(got.guide.width, 264);
    near(got.main.width, 369);
    if (dir === 'ltr') {
      near(got.guide.left, INNER_STANDING.frame[0] + 2);
      near(got.main.right, INNER_STANDING.frame[2] - 2);
    } else {
      near(got.guide.right, INNER_STANDING.frame[2] - 2);
      near(got.main.left, INNER_STANDING.frame[0] + 2);
    }
    const lines = await page.evaluate(() => {
      const heights = (selector: string): number[] => [...document.querySelectorAll(selector)].map((el) => el.getBoundingClientRect().height);
      return { names: heights('[data-testid="flow-step"] [class*="_guideStepTitle_"]'), hints: heights('[data-testid="flow-step"] [class*="_guideStepText_"]'), more: heights('[data-testid="how-more"] [class*="_guideMoreTitle_"], [data-testid="how-more"] [class*="_guideMoreText_"]') };
    });
    expect(lines.names).toHaveLength(4);
    expect(lines.hints).toHaveLength(4);
    expect(lines.more).toHaveLength(2);
    // the words of the English guide: a step's name on one line of 20 pt, its hint on at most two of 18 pt, "Why it's safe" and the line under it on one line each
    if (dir === 'ltr') {
      for (const height of lines.names) expect(height).toBeLessThanOrEqual(20.5);
      for (const height of lines.hints) expect(height).toBeLessThanOrEqual(36.5);
      expect(lines.more[0]).toBeLessThanOrEqual(20.5);
      expect(lines.more[1]).toBeLessThanOrEqual(18.5);
    }
  });

  test(`beside the guide nothing in the compact pane leaves it or is cut, on every screen that opens there (${dir})`, async ({ page }) => {
    // FRAME-PANE-07: the pane is as wide as a phone's screen there, so what a phone lays out its own way must not keep the wide layout's sizes
    for (const window of [INNER_STANDING, { platform: 'macos', width: 600, height: 760, insets: NONE }] as const) {
      for (const path of ['/', '/?do=password', '/?do=chat', '/?do=receive', '/connect', '/shared']) {
        const label = `${window.platform} ${String(window.width)} pt, ${path}`;
        await open(page, window, path, { dir, shared: true });
        await settled(page);
        const out = await page.evaluate(() => {
          const pane = document.querySelector('[class*="_appCard_"] > [class*="_appMain_"]') as HTMLElement;
          const edge = pane.getBoundingClientRect();
          const leaving: string[] = [];
          for (const el of pane.querySelectorAll<HTMLElement>('*')) {
            const style = getComputedStyle(el);
            if (style.display === 'none' || style.visibility === 'hidden' || style.position === 'fixed') continue;
            const b = el.getBoundingClientRect();
            // what is hidden from the eye on purpose (a label for a screen reader) is a pixel wide
            if (b.width <= 1 || b.height <= 1) continue;
            if (b.left < edge.left - 0.5 || b.right > edge.right + 0.5) leaving.push(`${el.tagName.toLowerCase()}.${el.className.toString().slice(0, 40)} ${String(Math.round(b.left))}..${String(Math.round(b.right))}`);
          }
          return { leaving: leaving.slice(0, 5), sideways: pane.scrollWidth - pane.clientWidth, pane: [Math.round(edge.left), Math.round(edge.right)] };
        });
        expect(out.leaving, `${label}: outside the pane ${String(out.pane[0])}..${String(out.pane[1])}`).toEqual([]);
        expect(out.sideways, label).toBeLessThanOrEqual(0);
      }
    }
  });
}

for (const dir of ['ltr', 'rtl'] as const) {
  test(`an app's guide keeps 20 pt beside its words up to 264 pt of width, and its margins grow to the 28 pt of the full guide at 300 pt (${dir})`, async ({ page }) => {
    // FRAME-PANE-06: with 28 pt on each side a guide of 264 pt left its words 168 pt, and a hint of the English guide took a third line.
    // The numbers by hand: 20 pt up to 264 pt, then 2 pt more for every 9 pt of the guide (270 pt: 21.33; 282 pt: 24), 28 pt from 300 pt
    const windows = [
      { name: 'an iPad window of 645 pt, standing', platform: 'ipados', width: 645, height: 900, insets: IPAD_SIDE.insets, guide: 240, margin: 20 },
      { name: INNER_STANDING.name, platform: 'ios', width: INNER_STANDING.width, height: INNER_STANDING.height, insets: INNER_STANDING.insets, guide: 264, margin: 20 },
      { name: 'iPad mini standing', platform: 'ipados', width: 744, height: 1133, insets: IPAD_SIDE.insets, guide: 270, margin: 21.33 },
      { name: 'an iPad window of 756 pt, standing', platform: 'ipados', width: 756, height: 1000, insets: IPAD_SIDE.insets, guide: 282, margin: 24 },
      { name: 'an iPad window of 774 pt, standing', platform: 'ipados', width: 774, height: 1000, insets: IPAD_SIDE.insets, guide: 300, margin: 28 },
      { name: INNER.name, platform: 'ios', width: INNER.width, height: INNER.height, insets: INNER.insets, guide: 300, margin: 28 },
      { name: 'the Mac\'s window of 600 pt', platform: 'macos', width: 600, height: 700, insets: NONE, guide: 231, margin: 20 },
      { name: 'the Mac\'s window of 640 pt', platform: 'macos', width: 640, height: 700, insets: NONE, guide: 264, margin: 20 },
      { name: 'the Mac\'s window of 720 pt', platform: 'macos', width: 720, height: 700, insets: NONE, guide: 282, margin: 24 },
      { name: 'the Mac\'s window of 738 pt', platform: 'macos', width: 738, height: 700, insets: NONE, guide: 300, margin: 28 },
      { name: 'the Mac\'s window of 1180 pt', platform: 'macos', width: 1180, height: 800, insets: NONE, guide: 300, margin: 28 },
    ] as const;
    for (const window of windows) {
      await open(page, window, '/', { dir });
      await settled(page);
      const got = await page.evaluate(() => {
        const box = (selector: string): Box | null => {
          const r = document.querySelector(selector)?.getBoundingClientRect();
          return r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height } : null;
        };
        return { guide: box('[class*="_appCard_"] > [class*="_guide_"]'), steps: box('[class*="_appCard_"] > [class*="_guide_"] ol[class*="_guideSteps_"]'), settings: box('[data-testid="app-settings-row"]') };
      });
      if (!got.guide || !got.steps) throw new Error(`${window.name}: no guide with steps`);
      expect(Math.abs(got.guide.width - window.guide), `${window.name}: the guide is ${String(got.guide.width)} pt wide, not ${String(window.guide)}`).toBeLessThanOrEqual(0.75);
      expect(Math.abs(got.steps.left - got.guide.left - window.margin), `${window.name}: ${String(got.steps.left - got.guide.left)} pt at the left of the steps, not ${String(window.margin)}`).toBeLessThanOrEqual(0.75);
      expect(Math.abs(got.guide.right - got.steps.right - window.margin), `${window.name}: ${String(got.guide.right - got.steps.right)} pt at the right of the steps, not ${String(window.margin)}`).toBeLessThanOrEqual(0.75);
      if (window.platform === 'macos') {
        // the Mac's Settings row (the rail has it in a frame) starts on the line the guide's words start on, in the sidebar and under the card alike
        if (!got.settings) throw new Error(`${window.name}: no Settings row`);
        if (dir === 'ltr') expect(Math.abs(got.settings.left - got.steps.left), `${window.name}: Settings starts at ${String(got.settings.left)}, the steps at ${String(got.steps.left)}`).toBeLessThanOrEqual(0.75);
        else expect(Math.abs(got.settings.right - got.steps.right), `${window.name}: Settings starts at ${String(got.settings.right)}, the steps at ${String(got.steps.right)}`).toBeLessThanOrEqual(0.75);
      }
    }
  });
}

test('the words of a tile, of "Receive" and of a step do not end in a lone word where the guide stands beside the tool', async ({ page }) => {
  // FRAME-PANE-06: a tile's two lines are balanced (its two sentences stand one under the other in English), and the last line of
  // the plate's words and of a step's hint holds two words at the least. On the device a tile ended in "read it" and a hint in "chat"
  for (const window of [INNER_STANDING, pose('iPad mini standing'), INNER, { platform: 'macos', width: 1180, height: 800, insets: NONE }] as const) {
    const label = `${window.platform} ${String(window.width)} pt`;
    await open(page, window, '/');
    await settled(page);
    await page.evaluate(() => document.fonts.ready);
    const got = await page.evaluate(() => {
      /** the words of each line of an element's text, and the line's width */
      const linesOf = (el: Element): { words: number; width: number }[] => {
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        const lines: { top: number; words: number; left: number; right: number }[] = [];
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const text = node.textContent ?? '';
          for (const match of text.matchAll(/\S+/g)) {
            const range = document.createRange();
            range.setStart(node, match.index);
            range.setEnd(node, match.index + match[0].length);
            const r = range.getBoundingClientRect();
            if (r.width === 0) continue;
            const last = lines[lines.length - 1];
            if (last && Math.abs(last.top - r.top) <= 3) {
              last.words += 1;
              last.left = Math.min(last.left, r.left);
              last.right = Math.max(last.right, r.right);
            } else lines.push({ top: r.top, words: 1, left: r.left, right: r.right });
          }
        }
        return lines.map((line) => ({ words: line.words, width: line.right - line.left }));
      };
      const all = (selector: string): { words: number; width: number }[][] => [...document.querySelectorAll(selector)].filter((el) => el.getBoundingClientRect().width > 1).map(linesOf);
      return { tiles: all('[class*="_tileText_"]'), plate: all('[class*="_receiveText_"]'), hints: all('[data-testid="flow-step"] [class*="_guideStepText_"]') };
    });
    expect(got.tiles, label).toHaveLength(2);
    expect(got.plate, label).toHaveLength(1);
    expect(got.hints, label).toHaveLength(4);
    for (const lines of got.tiles) {
      // lines of nearly one length: the shortest is no less than three quarters of the longest, and the last holds two words at the
      // least. Two lines where the letters keep their own widths. In the compact pane the first line of "Secure chat" has 0.9 pt to
      // spare then, and a browser that rounds every letter to whole pixels (full font hinting) needs three lines of four words for it
      expect(lines.length, label).toBeGreaterThanOrEqual(2);
      expect(lines.length, label).toBeLessThanOrEqual(3);
      const widths = lines.map((line) => line.width);
      expect(Math.min(...widths) / Math.max(...widths), `${label}: a tile's lines are ${widths.map((w) => String(Math.round(w))).join(', ')} pt`).toBeGreaterThanOrEqual(0.75);
      expect(lines[lines.length - 1]?.words, `${label}: the last line of a tile`).toBeGreaterThanOrEqual(2);
    }
    for (const lines of [...got.plate, ...got.hints]) {
      expect(lines.length, label).toBeLessThanOrEqual(2);
      if (lines.length > 1) expect(lines[lines.length - 1]?.words, `${label}: the last line of ${String(lines.length)}`).toBeGreaterThanOrEqual(2);
    }
  }
});

test('in the compact pane the tool is laid out as on a phone: buttons across the pane, the picture over its words, the code in smaller boxes', async ({ page }) => {
  test.setTimeout(120_000);
  // FRAME-PANE-07
  const across = async (id: string): Promise<{ left: number; right: number }> =>
    page.evaluate((testId) => {
      const pane = document.querySelector('[class*="_appCard_"] > [class*="_appMain_"]') as HTMLElement;
      const style = getComputedStyle(pane);
      const edge = pane.getBoundingClientRect();
      const b = (document.querySelector(`[data-testid="${testId}"]`) as Element).getBoundingClientRect();
      return { left: b.left - (edge.left + Number.parseFloat(style.paddingLeft)), right: edge.right - Number.parseFloat(style.paddingRight) - b.right };
    }, id);
  // the widest and the narrowest of each kind: a standing frame with no strip from 645 to 737 pt, the Mac's window (its card is the window)
  // from 600 to 701 pt
  for (const window of [
    INNER_STANDING,
    { platform: 'ipados', width: 645, height: 900, insets: IPAD_SIDE.insets },
    { platform: 'ipados', width: 737, height: 1000, insets: IPAD_SIDE.insets },
    { platform: 'macos', width: 600, height: 760, insets: NONE },
    { platform: 'macos', width: 701, height: 560, insets: NONE },
  ] as const) {
    const label = `${window.platform} ${String(window.width)} x ${String(window.height)}`;
    // a password: "Create bridge" has the line, the expiry button the next one
    await open(page, window, '/?do=password');
    await settled(page);
    for (const id of ['create', 'options']) {
      const gap = await across(id);
      expect(Math.abs(gap.left), `${label}: ${id}`).toBeLessThanOrEqual(1);
      expect(Math.abs(gap.right), `${label}: ${id}`).toBeLessThanOrEqual(1);
    }
    // a chat and "Receive": the picture stands over its words, in the middle; the button has the line
    for (const [path, id] of [['/?do=chat', 'create'], ['/?do=receive', 'receive']] as const) {
      await page.goto(path);
      await settled(page);
      await expect(page.getByTestId(id)).toBeVisible();
      const gap = await across(id);
      expect(Math.abs(gap.left), `${label}: ${path}`).toBeLessThanOrEqual(1);
      expect(Math.abs(gap.right), `${label}: ${path}`).toBeLessThanOrEqual(1);
      const intro = await page.evaluate(() => {
        const icon = document.querySelector('[class*="_introIcon_"]')?.getBoundingClientRect();
        const words = document.querySelector('[class*="_introText_"]')?.getBoundingClientRect();
        return icon && words ? { over: words.top - icon.bottom, centred: Math.abs(icon.left + icon.width / 2 - (words.left + words.width / 2)) } : null;
      });
      expect(intro, `${label}: ${path}`).not.toBeNull();
      expect(intro?.over, `${label}: ${path}`).toBeGreaterThanOrEqual(0);
      expect(intro?.centred, `${label}: ${path}`).toBeLessThanOrEqual(1);
    }
    // the code: six boxes of 42 pt on one line, and "Connect" across the pane
    await page.goto('/connect');
    await settled(page);
    const cells = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="cell-"]')].map((cell) => cell.getBoundingClientRect()).map((b) => ({ width: b.width, top: b.top })));
    expect(cells, label).toHaveLength(6);
    for (const cell of cells) {
      near(cell.width, 42);
      near(cell.top, cells[0]?.top ?? -1);
    }
  }
});

test('a pane of 438 pt and more keeps the wide layout: one point past the compact pane, and where the tool has the frame alone', async ({ page }) => {
  // many windows, three screens in each: about half a minute on a fast machine
  test.setTimeout(180_000);
  // FRAME-PANE-07: the compact layout is for the pane beside the guide only. One point wider the pane has its 438 pt. A framed window on
  // its side or beside the strip has the tool alone at these widths, and a standing one under 645 pt (FRAME-PANE-02), in a pane of 492 pt
  // and more.
  for (const window of [
    { name: 'a standing iPad window of 738 pt', platform: 'ipados', width: 738, height: 1000, insets: IPAD_SIDE.insets, guide: true },
    { name: 'a standing iPad window of 600 pt', platform: 'ipados', width: 600, height: 900, insets: IPAD_SIDE.insets, guide: false },
    { name: 'a standing iPad window of 644 pt', platform: 'ipados', width: 644, height: 900, insets: IPAD_SIDE.insets, guide: false },
    { name: 'the Mac\'s window of 702 pt', platform: 'macos', width: 702, height: 760, insets: NONE, guide: true },
    { name: 'an iPad window of 700 pt on its side', platform: 'ipados', width: 700, height: 650, insets: IPAD_SIDE.insets, guide: false },
    { name: 'an iPad window of 600 pt on its side', platform: 'ipados', width: 600, height: 560, insets: IPAD_SIDE.insets, guide: false },
    { name: 'a phone of 667 pt on its side', platform: 'ios', width: 667, height: 375, insets: NONE, guide: false },
    { name: 'a phone of 736 pt on its side', platform: 'ios', width: 736, height: 414, insets: NONE, guide: false },
    { name: 'a window of 600 pt beside the strip', platform: 'ios', width: 600, height: 700, insets: OUTER.insets, guide: false },
    { name: 'a window of 700 pt beside the strip', platform: 'ios', width: 700, height: 700, insets: OUTER_LEFT.insets, guide: false },
    { name: 'a window of 785 pt beside the strip', platform: 'ios', width: 785, height: 700, insets: OUTER.insets, guide: false },
    { name: 'an iPad window of 777 pt on its side', platform: 'ipados', width: 777, height: 650, insets: IPAD_SIDE.insets, guide: false },
  ] as const) {
    await open(page, window, '/?do=password');
    await settled(page);
    await expect(page.locator('[class*="_appCard_"] > [class*="_guide_"]'), window.name).toBeVisible({ visible: window.guide });
    const got = await page.evaluate(() => {
      const pane = (document.querySelector('[class*="_appCard_"] > [class*="_appMain_"]') as Element).getBoundingClientRect();
      const button = (document.querySelector('[data-testid="create"]') as Element).getBoundingClientRect();
      const pill = (document.querySelector('[data-testid="options"]') as Element).getBoundingClientRect();
      return { pane: pane.width, dy: Math.abs(button.top + button.height / 2 - (pill.top + pill.height / 2)), inside: Math.min(button.left, pill.left) >= pane.left && Math.max(button.right, pill.right) <= pane.right };
    });
    expect(got.pane, window.name).toBeGreaterThanOrEqual(437.5);
    // "Create bridge" and the expiry button on one line, both inside the pane
    expect(got.dy, window.name).toBeLessThanOrEqual(2);
    expect(got.inside, `${window.name}: ${JSON.stringify(got)}`).toBe(true);
    // a chat: the picture stands beside its words, not over them
    await page.goto('/?do=chat');
    await settled(page);
    await expect(page.getByTestId('create')).toBeVisible();
    const intro = await page.evaluate(() => {
      const icon = document.querySelector('[class*="_introIcon_"]')?.getBoundingClientRect();
      const words = document.querySelector('[class*="_introText_"]')?.getBoundingClientRect();
      return icon && words ? { beside: Math.min(icon.bottom, words.bottom) - Math.max(icon.top, words.top), apart: Math.abs(icon.left - words.left) } : null;
    });
    expect(intro, window.name).not.toBeNull();
    expect(intro?.beside, window.name).toBeGreaterThan(0);
    expect(intro?.apart, window.name).toBeGreaterThan(20);
    // the code: boxes of the wide layout, wider than a phone's 42 pt
    await page.goto('/connect');
    await settled(page);
    const cell = await page.getByTestId('cell-0').boundingBox();
    expect(cell?.width ?? 0, window.name).toBeGreaterThan(44);
  }
});

/** The two windows where the pane is narrowest beside the guide: 369 pt on the inner display standing and in the Mac's window of 600 pt. */
const COMPACT = [INNER_STANDING, { platform: 'macos', width: 600, height: 760, insets: NONE }] as const;

/** Where the boxes of a selector lie against the room the pane gives its content (the pane less its own margins): the gaps at both ends. */
async function inPane(page: Page, selector: string): Promise<{ count: number; left: number; right: number; tops: number[] }> {
  return page.evaluate((query) => {
    const pane = document.querySelector('[class*="_appCard_"] > [class*="_appMain_"]') as HTMLElement;
    const style = getComputedStyle(pane);
    const edge = pane.getBoundingClientRect();
    const boxes = [...document.querySelectorAll(query)].map((el) => el.getBoundingClientRect()).filter((b) => b.width > 0 && b.height > 0);
    return {
      count: boxes.length,
      left: Math.min(...boxes.map((b) => b.left)) - (edge.left + Number.parseFloat(style.paddingLeft)),
      right: edge.right - Number.parseFloat(style.paddingRight) - Math.max(...boxes.map((b) => b.right)),
      tops: boxes.map((b) => Math.round(b.top)),
    };
  }, selector);
}

test('in the compact pane the ways to share are a phone\'s: "Done" across, the code\'s six letters and the four pictures inside the pane', async ({ page, browser }) => {
  // FRAME-PANE-07: with the wide layout's sizes the six letters were 5 pt wider than the pane's room, and the four pictures 1 pt wider than their stage
  const phoneContext = await browser.newContext({ extraHTTPHeaders: ownNetwork() });
  try {
    // the other device: Bridge open on the same network, under a made-up name
    const phone = await phoneContext.newPage();
    await phone.goto('/');
    const badge = phone.getByTestId('nearby-badge');
    await expect(badge.locator('strong')).toBeVisible();
    const phoneName = (await badge.locator('strong').textContent()) ?? '';
    for (const window of COMPACT) {
      const label = `${window.platform} ${String(window.width)} pt`;
      await open(page, window, '/?do=password');
      await page.locator('textarea').first().fill('a secret for the compact pane');
      await page.getByTestId('create').click();
      await expect(page.getByTestId('share-overlay')).toBeVisible({ timeout: 15_000 });
      const done = await inPane(page, '[data-testid="share-done"]');
      expect(Math.abs(done.left), `${label}: Done`).toBeLessThanOrEqual(1);
      expect(Math.abs(done.right), `${label}: Done`).toBeLessThanOrEqual(1);
      // the code: six letters and the dash between them, on one line inside the pane's room
      await page.getByRole('tab', { name: 'Code', exact: true }).click();
      await expect(page.getByTestId('connect-code-cells')).toBeVisible();
      const letters = await inPane(page, '[data-testid="connect-code-cells"] > *');
      expect(letters.count, label).toBe(7);
      expect(letters.left, `${label}: the code`).toBeGreaterThanOrEqual(0);
      expect(letters.right, `${label}: the code`).toBeGreaterThanOrEqual(0);
      // to a device nearby: the four pictures to compare stand on one line inside their stage
      await page.getByRole('tab', { name: 'Nearby' }).click();
      const peer = page.getByTestId('nearby-peer').filter({ hasText: phoneName });
      await expect(peer).toBeVisible();
      await peer.getByRole('button', { name: `Send to ${phoneName}` }).click();
      await expect(page.getByTestId('nearby-emoji')).toBeVisible();
      const pictures = await page.evaluate(() => {
        const stage = document.querySelector('[class*="_stage_"]') as HTMLElement;
        const style = getComputedStyle(stage);
        const edge = stage.getBoundingClientRect();
        const tiles = [...document.querySelectorAll('[data-testid="nearby-emoji"] > span')].map((el) => el.getBoundingClientRect());
        return {
          count: tiles.length,
          left: Math.min(...tiles.map((b) => b.left)) - (edge.left + Number.parseFloat(style.paddingLeft)),
          right: edge.right - Number.parseFloat(style.paddingRight) - Math.max(...tiles.map((b) => b.right)),
          lines: new Set(tiles.map((b) => Math.round(b.top))).size,
        };
      });
      expect(pictures.count, label).toBe(4);
      expect(pictures.lines, label).toBe(1);
      expect(pictures.left, `${label}: the pictures`).toBeGreaterThanOrEqual(0);
      expect(pictures.right, `${label}: the pictures`).toBeGreaterThanOrEqual(0);
      // the other device says no, so the next window starts clean
      await phone.getByRole('alertdialog').getByRole('button', { name: 'Decline' }).click();
    }
  } finally {
    await phoneContext.close();
  }
});

test('in the compact pane a chat\'s topic runs under its name and its buttons, across the pane, and the keys\' hint steps out', async ({ page }) => {
  // FRAME-PANE-07: beside the three buttons the topic was a column of four short lines
  for (const window of COMPACT) {
    const label = `${window.platform} ${String(window.width)} pt`;
    await open(page, window, '/?do=chat');
    await page.getByTestId('create').click();
    await expect(page.getByTestId('share-overlay')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('share-done').click();
    await expect(page.getByTestId('composer')).toBeVisible();
    await settled(page);
    const head = await page.evaluate(() => {
      const box = (selector: string): DOMRect => (document.querySelector(selector) as Element).getBoundingClientRect();
      const title = box('[class*="_headText_"] [class*="_title_"]');
      const topic = box('[class*="_headText_"] [class*="_topic_"]');
      const actions = box('[class*="_headActions_"]');
      const pane = document.querySelector('[class*="_appCard_"] > [class*="_appMain_"]') as HTMLElement;
      const end = pane.getBoundingClientRect().right - Number.parseFloat(getComputedStyle(pane).paddingRight);
      return { under: topic.top - Math.max(title.bottom, actions.bottom), start: topic.left - title.left, end: end - topic.right, lines: topic.height / Number.parseFloat(getComputedStyle(document.querySelector('[class*="_headText_"] [class*="_topic_"]') as Element).lineHeight), level: Math.abs(title.top + title.height / 2 - (actions.top + actions.height / 2)) };
    });
    // under the name and the buttons, inside the pane. The words' own right edge moves with font hinting, so it is not pinned to a pixel.
    // Two lines of English where the letters keep their own widths, three where the browser rounds every letter to whole pixels; beside the buttons it was four
    expect(head.under, label).toBeGreaterThanOrEqual(0);
    expect(head.start, label).toBeGreaterThanOrEqual(-1);
    expect(head.end, label).toBeGreaterThanOrEqual(-1);
    expect(head.lines, label).toBeLessThanOrEqual(3.05);
    // the name on the line of the buttons
    expect(head.level, label).toBeLessThanOrEqual(3);
    await expect(page.locator('[data-testid="composer"] [class*="_hint_"]'), label).toBeHidden();
  }
});

test('in the compact pane a file to open has "Download" under its words, across the card, and a hidden password shows whole dots only', async ({ page, browser }) => {
  // FRAME-PANE-07: beside the button the words of the file were a column of two and four short lines; the dots were cut through the ninth
  const ownerContext = await browser.newContext({ extraHTTPHeaders: ownNetwork() });
  try {
    // another device shares a file: this one opens the link
    const owner = await ownerContext.newPage();
    await owner.goto('/?do=password');
    await owner.locator('input[type="file"]').first().setInputFiles({ name: 'report.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(20_000, 7) });
    await owner.getByTestId('create').click();
    await expect(owner.getByTestId('share-overlay')).toBeVisible({ timeout: 20_000 });
    const link = owner.url();
    for (const window of COMPACT) {
      const label = `${window.platform} ${String(window.width)} pt`;
      await open(page, window, link.slice(new URL(link).origin.length));
      await expect(page.locator('[class*="_sealedFileRow_"]')).toBeVisible();
      await settled(page);
      const file = await page.evaluate(() => {
        const row = document.querySelector('[class*="_sealedFileRow_"]') as HTMLElement;
        const edge = row.getBoundingClientRect();
        const words = (row.querySelector('[class*="_sealedFileText_"]') as Element).getBoundingClientRect();
        const button = (row.lastElementChild as Element).getBoundingClientRect();
        const hint = row.querySelector('[class*="_sealedFileHint_"]') as HTMLElement;
        return { under: button.top - words.bottom, left: button.left - edge.left, right: edge.right - button.right, hintLines: hint.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(hint).lineHeight) };
      });
      expect(file.under, label).toBeGreaterThanOrEqual(0);
      expect(Math.abs(file.left), label).toBeLessThanOrEqual(1);
      expect(Math.abs(file.right), label).toBeLessThanOrEqual(1);
      expect(file.hintLines, label).toBeLessThanOrEqual(1.05);

      // this device shares a pasted password: on its plate, beside three buttons, the dots that fit are whole and the rest are out of sight
      await page.goto('/?do=password');
      const field = page.locator('textarea').first();
      await field.click();
      await field.evaluate((element) => {
        const data = new DataTransfer();
        data.setData('text/plain', 'vT7#qL9!xR2@mK4s');
        element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
      });
      await expect(page.getByTestId('password-plate')).toBeVisible();
      await page.getByTestId('create').click();
      await expect(page.getByTestId('share-overlay')).toBeVisible({ timeout: 15_000 });
      await page.getByTestId('share-done').click();
      await expect(page.getByTestId('password-dots')).toBeVisible();
      await settled(page);
      const dots = await page.evaluate(() => {
        const row = document.querySelector('[data-testid="password-dots"]') as HTMLElement;
        const edge = row.getBoundingClientRect();
        const all = [...row.querySelectorAll('i')].map((dot) => dot.getBoundingClientRect());
        const seen = all.filter((b) => b.top < edge.bottom - 0.5);
        return { all: all.length, seen: seen.length, cut: seen.filter((b) => b.right > edge.right + 0.5 || b.left < edge.left - 0.5 || b.bottom > edge.bottom + 0.5).length, buttons: (row.parentElement as Element).querySelectorAll('button').length };
      });
      expect(dots.all, label).toBe(12);
      expect(dots.buttons, label).toBe(3);
      expect(dots.cut, label).toBe(0);
      expect(dots.seen, label).toBeGreaterThanOrEqual(8);
    }
  } finally {
    await ownerContext.close();
  }
});
