// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, describe, expect, it } from 'vitest';

import { COMPACT_FRAMED, COMPACT_WINDOW, barSide, followAppFrame, followWindowPane } from '@/lib/appFrame';

describe('barSide (FRAME-DET-02)', () => {
  it('names the side of the system strip of iPhone Duo: 84 pt on one side and none on the other', () => {
    expect(barSide(0, 84)).toBe('right');
    expect(barSide(84, 0)).toBe('left');
  });

  it('takes the limits themselves: 64 pt is a strip, and 23 pt on the other side is still plain', () => {
    expect(barSide(0, 64)).toBe('right');
    expect(barSide(23, 64)).toBe('right');
    expect(barSide(64, 23)).toBe('left');
  });

  it('finds no strip on a phone on its side (the same inset on both sides), on an iPad or on a standing phone', () => {
    expect(barSide(59, 59)).toBeNull();
    expect(barSide(62, 62)).toBeNull();
    expect(barSide(84, 84)).toBeNull();
    expect(barSide(0, 0)).toBeNull();
    expect(barSide(0, 63)).toBeNull();
    expect(barSide(24, 84)).toBeNull();
    expect(barSide(84, 24)).toBeNull();
  });
});

/** A window with a wide-width media query that can be flipped, and the insets the probe will be told it has. */
function fakeWindow(insets: { left: number; right: number }, wide: boolean): { win: Window; setWide: (value: boolean) => void } {
  const query = Object.assign(new EventTarget(), { matches: wide, media: '(min-width: 600px)' });
  const real = window.getComputedStyle.bind(window);
  // the width of 600 pt is the only query this window answers: the others never match, as in a window whose pane is not compact
  const never = Object.assign(new EventTarget(), { matches: false, media: 'not all' });
  const win = Object.assign(new EventTarget(), {
    matchMedia: (media: string) => (media === '(min-width: 600px)' ? query : never),
    // jsdom does not resolve var(): the probe's padding is answered from the insets, as the engine would
    getComputedStyle: (element: Element) => {
      if (!(element instanceof HTMLElement) || !('safeAreaProbe' in element.dataset)) return real(element);
      return { paddingLeft: `${String(insets.left)}px`, paddingTop: `${String(insets.right)}px` } as CSSStyleDeclaration;
    },
  }) as unknown as Window;
  return {
    win,
    setWide: (value) => {
      query.matches = value;
      query.dispatchEvent(new Event('change'));
    },
  };
}

describe('followAppFrame (FRAME-DET-01, FRAME-DET-03)', () => {
  let stop: (() => void) | null = null;
  afterEach(() => {
    stop?.();
    stop = null;
  });

  it('a phone: no frame and no strip', () => {
    const { win } = fakeWindow({ left: 0, right: 0 }, false);
    stop = followAppFrame(document, win);
    const root = document.documentElement;
    expect(root.hasAttribute('data-frame')).toBe(false);
    expect(root.dataset.bar).toBeUndefined();
  });

  it('a wide window (iPad, a phone on its side): the frame, no strip', () => {
    const { win } = fakeWindow({ left: 59, right: 59 }, true);
    stop = followAppFrame(document, win);
    const root = document.documentElement;
    expect(root.hasAttribute('data-frame')).toBe(true);
    expect(root.dataset.bar).toBeUndefined();
  });

  it('iPhone Duo: the strip gives the frame at any width, and names its side', () => {
    const insets = { left: 0, right: 84 };
    const { win } = fakeWindow(insets, false);
    stop = followAppFrame(document, win);
    const root = document.documentElement;
    expect(root.hasAttribute('data-frame')).toBe(true);
    expect(root.dataset.bar).toBe('right');
    // the device turns over: the strip is on the other side
    insets.left = 84;
    insets.right = 0;
    win.dispatchEvent(new Event('resize'));
    expect(root.dataset.bar).toBe('left');
    expect(root.hasAttribute('data-frame')).toBe(true);
    // the inner display standing: no strip, and the width decides
    insets.left = 0;
    win.dispatchEvent(new Event('orientationchange'));
    expect(root.dataset.bar).toBeUndefined();
    expect(root.hasAttribute('data-frame')).toBe(false);
  });

  it('follows the width: the frame comes at 600 pt and goes below it', () => {
    const { win, setWide } = fakeWindow({ left: 0, right: 0 }, false);
    stop = followAppFrame(document, win);
    const root = document.documentElement;
    expect(root.hasAttribute('data-frame')).toBe(false);
    setWide(true);
    expect(root.hasAttribute('data-frame')).toBe(true);
    setWide(false);
    expect(root.hasAttribute('data-frame')).toBe(false);
  });

  it('reads the insets from a hidden probe that takes --safe-left and --safe-right, and cleans up when stopped', () => {
    const { win } = fakeWindow({ left: 84, right: 0 }, true);
    const end = followAppFrame(document, win);
    const probe = document.querySelector<HTMLElement>('[data-safe-area-probe]');
    expect(probe).not.toBeNull();
    expect(probe?.getAttribute('aria-hidden')).toBe('true');
    expect(probe?.style.getPropertyValue('padding-left')).toBe('var(--safe-left)');
    expect(probe?.style.getPropertyValue('padding-top')).toBe('var(--safe-right)');
    expect(probe?.style.getPropertyValue('visibility')).toBe('hidden');
    expect(probe?.style.getPropertyValue('pointer-events')).toBe('none');
    end();
    expect(document.querySelector('[data-safe-area-probe]')).toBeNull();
    expect(document.documentElement.hasAttribute('data-frame')).toBe(false);
    expect(document.documentElement.dataset.bar).toBeUndefined();
  });

  it('without matchMedia the width is not read: only the strip gives the frame, and the marks still follow a turn', () => {
    const insets = { left: 0, right: 0 };
    const win = Object.assign(new EventTarget(), {
      getComputedStyle: () => ({ paddingLeft: `${String(insets.left)}px`, paddingTop: `${String(insets.right)}px` }) as CSSStyleDeclaration,
    }) as unknown as Window;
    stop = followAppFrame(document, win);
    const root = document.documentElement;
    expect(root.hasAttribute('data-frame')).toBe(false);
    expect(root.dataset.bar).toBeUndefined();
    insets.right = 84;
    win.dispatchEvent(new Event('resize'));
    expect(root.hasAttribute('data-frame')).toBe(true);
    expect(root.dataset.bar).toBe('right');
    insets.right = 0;
    win.dispatchEvent(new Event('orientationchange'));
    expect(root.hasAttribute('data-frame')).toBe(false);
    expect(root.dataset.bar).toBeUndefined();
  });

  it('a value that is not a length counts as no inset', () => {
    const query = Object.assign(new EventTarget(), { matches: false });
    const win = Object.assign(new EventTarget(), { matchMedia: () => query, getComputedStyle: () => ({ paddingLeft: '', paddingTop: 'auto' }) as unknown as CSSStyleDeclaration }) as unknown as Window;
    stop = followAppFrame(document, win);
    expect(document.documentElement.dataset.bar).toBeUndefined();
    expect(document.documentElement.hasAttribute('data-frame')).toBe(false);
  });
});

/** What one of the three queries of lib/appFrame.ts says of a window of this size: widths in points, and standing or on its side. */
function answers(media: string, width: number, height: number): boolean {
  return media.split(' and ').every((part) => {
    const min = /^\(min-width: (\d+)px\)$/.exec(part);
    if (min) return width >= Number(min[1]);
    const max = /^\(max-width: (\d+)px\)$/.exec(part);
    if (max) return width <= Number(max[1]);
    if (part === '(orientation: portrait)') return height >= width;
    throw new Error(`a query this window cannot answer: ${part}`);
  });
}

/** A window of a size that can change, with the insets its probe will be told. Every query it is asked follows the size. */
function sizedWindow(insets: { left: number; right: number }, width: number, height: number): { win: Window; resize: (width: number, height: number) => void } {
  const size = { width, height };
  const queries: { media: string; query: EventTarget & { matches: boolean } }[] = [];
  const real = window.getComputedStyle.bind(window);
  const win = Object.assign(new EventTarget(), {
    matchMedia: (media: string) => {
      const query = Object.assign(new EventTarget(), { matches: answers(media, size.width, size.height), media });
      queries.push({ media, query });
      return query;
    },
    getComputedStyle: (element: Element) => {
      if (!(element instanceof HTMLElement) || !('safeAreaProbe' in element.dataset)) return real(element);
      return { paddingLeft: `${String(insets.left)}px`, paddingTop: `${String(insets.right)}px` } as CSSStyleDeclaration;
    },
  }) as unknown as Window;
  return {
    win,
    resize: (nextWidth, nextHeight) => {
      size.width = nextWidth;
      size.height = nextHeight;
      // as the engine does: a query says so only when its answer changes
      for (const { media, query } of queries) {
        const now = answers(media, nextWidth, nextHeight);
        if (now === query.matches) continue;
        query.matches = now;
        query.dispatchEvent(new Event('change'));
      }
      win.dispatchEvent(new Event('resize'));
    },
  };
}

describe('the mark of the compact pane (FRAME-DET-05, FRAME-PANE-07)', () => {
  let stop: (() => void) | null = null;
  afterEach(() => {
    stop?.();
    stop = null;
  });
  const pane = (): string | undefined => document.documentElement.dataset.pane;

  it('the two queries say the widths by which the styles lay out the panes', () => {
    // a standing frame is the window less 36 pt, the Mac's card is the window: 264 pt of guide and 438 pt of pane need 738 and 702 pt.
    // Under 645 pt a standing frame has no room for a guide of 240 pt beside a pane of 369 pt: the tool is alone there (FRAME-PANE-02)
    expect(COMPACT_FRAMED).toBe('(min-width: 645px) and (max-width: 737px) and (orientation: portrait)');
    expect(COMPACT_WINDOW).toBe('(min-width: 600px) and (max-width: 701px)');
  });

  it('the inner display of iPhone Duo standing (669 x 951 pt, no strip): compact', () => {
    stop = followAppFrame(document, sizedWindow({ left: 0, right: 0 }, 669, 951).win);
    expect(document.documentElement.hasAttribute('data-frame')).toBe(true);
    expect(pane()).toBe('compact');
  });

  it('a standing framed window: compact from 645 to 737 pt, not at 644 or 738 pt', () => {
    const { win, resize } = sizedWindow({ left: 0, right: 0 }, 645, 900);
    stop = followAppFrame(document, win);
    expect(pane()).toBe('compact');
    resize(737, 1000);
    expect(pane()).toBe('compact');
    resize(738, 1000);
    expect(pane()).toBeUndefined();
    resize(744, 1133);
    expect(pane()).toBeUndefined();
    // under 645 pt the tool has the frame alone, in a pane of 564 pt and more: framed, and not compact
    resize(644, 900);
    expect(pane()).toBeUndefined();
    expect(document.documentElement.hasAttribute('data-frame')).toBe(true);
    resize(600, 900);
    expect(pane()).toBeUndefined();
    expect(document.documentElement.hasAttribute('data-frame')).toBe(true);
    resize(599, 900);
    expect(pane()).toBeUndefined();
    expect(document.documentElement.hasAttribute('data-frame')).toBe(false);
    resize(660, 900);
    expect(pane()).toBe('compact');
  });

  it('a framed window on its side has the tool alone at these widths: never compact', () => {
    const { win, resize } = sizedWindow({ left: 0, right: 0 }, 700, 650);
    stop = followAppFrame(document, win);
    expect(pane()).toBeUndefined();
    // a phone on its side
    resize(667, 375);
    expect(pane()).toBeUndefined();
    resize(736, 414);
    expect(pane()).toBeUndefined();
    // the same window stood up
    resize(650, 700);
    expect(pane()).toBe('compact');
  });

  it('beside the system\'s strip the tool is alone at these widths: never compact, and the mark follows the strip as it goes', () => {
    const insets = { left: 0, right: 84 };
    const { win, resize } = sizedWindow(insets, 669, 951);
    stop = followAppFrame(document, win);
    expect(document.documentElement.dataset.bar).toBe('right');
    expect(pane()).toBeUndefined();
    // the outer display, standing and on its side
    resize(466, 678);
    expect(pane()).toBeUndefined();
    resize(678, 466);
    expect(pane()).toBeUndefined();
    // the strip goes with no change of the window: the insets alone are read again
    resize(669, 951);
    insets.right = 0;
    win.dispatchEvent(new Event('orientationchange'));
    expect(document.documentElement.dataset.bar).toBeUndefined();
    expect(pane()).toBe('compact');
  });

  it('unfolding and turning iPhone Duo: the mark is on only on the inner display standing', () => {
    const insets = { left: 0, right: 84 };
    const { win, resize } = sizedWindow(insets, 466, 678);
    stop = followAppFrame(document, win);
    expect(pane()).toBeUndefined();
    // unfolded, on its side: the strip stays
    resize(951, 669);
    expect(pane()).toBeUndefined();
    // turned to stand: no strip
    insets.right = 0;
    resize(669, 951);
    expect(pane()).toBe('compact');
    // and folded again
    insets.right = 84;
    resize(466, 678);
    expect(pane()).toBeUndefined();
  });

  it('the Mac\'s window: compact from 600 to 701 pt in any shape, and no frame mark', () => {
    const { win, resize } = sizedWindow({ left: 0, right: 0 }, 640, 500);
    stop = followWindowPane(document, win);
    const root = document.documentElement;
    expect(pane()).toBe('compact');
    expect(root.hasAttribute('data-frame')).toBe(false);
    expect(root.dataset.bar).toBeUndefined();
    resize(701, 900);
    expect(pane()).toBe('compact');
    resize(702, 900);
    expect(pane()).toBeUndefined();
    resize(1180, 800);
    expect(pane()).toBeUndefined();
    resize(599, 800);
    expect(pane()).toBeUndefined();
    resize(600, 499);
    expect(pane()).toBe('compact');
  });

  it('stopping takes the mark away, in the frame and in the Mac\'s window', () => {
    const end = followAppFrame(document, sizedWindow({ left: 0, right: 0 }, 669, 951).win);
    expect(pane()).toBe('compact');
    end();
    expect(pane()).toBeUndefined();
    const endWindow = followWindowPane(document, sizedWindow({ left: 0, right: 0 }, 640, 700).win);
    expect(pane()).toBe('compact');
    endWindow();
    expect(pane()).toBeUndefined();
  });

  it('without matchMedia the width is not read: no mark', () => {
    const win = Object.assign(new EventTarget(), {
      getComputedStyle: () => ({ paddingLeft: '0px', paddingTop: '0px' }) as CSSStyleDeclaration,
    }) as unknown as Window;
    stop = followAppFrame(document, win);
    expect(pane()).toBeUndefined();
    stop();
    stop = followWindowPane(document, win);
    expect(pane()).toBeUndefined();
  });
});
