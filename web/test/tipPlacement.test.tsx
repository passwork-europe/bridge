// SPDX-License-Identifier: AGPL-3.0-only
import { render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useTipPlacement } from '@/hooks/useTipPlacement';

/** A hint in a box. jsdom lays nothing out, so each test says where the engine put the two (`place`). */
function Hint({ open }: { readonly open: boolean }): React.JSX.Element {
  const tip = useRef<HTMLSpanElement>(null);
  useTipPlacement(tip, open);
  return (
    <div data-testid="box">
      <span>
        <span ref={tip} data-testid="hint">
          <b data-testid="word">word</b>
        </span>
      </span>
    </div>
  );
}

interface Rect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

interface Layout {
  /** the hint's box as the styles place it */
  readonly hint: Rect;
  /** the box around it, when it clips what leaves it */
  readonly box?: Rect;
  /** the top safe-area inset, as the hint's `scroll-margin-top` resolves it */
  readonly safeTop?: string;
  /** how far under its resting place the hint's entry starts it, as its `margin-bottom` at that moment */
  readonly settle?: string;
}

const NOWHERE: Rect = { left: 0, top: 0, right: 0, bottom: 0 };

/** Answers for the engine: the two boxes, which of them clips, and the safe area's top. */
function place(layout: Layout): void {
  const rect = (r: Rect): DOMRect => ({ ...r, x: r.left, y: r.top, width: r.right - r.left, height: r.bottom - r.top, toJSON: () => r });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function boxOf(this: Element): DOMRect {
    const id = this.getAttribute('data-testid');
    if (id === 'hint') return rect(layout.hint);
    if (id === 'box' && layout.box) return rect(layout.box);
    return rect(NOWHERE);
  });
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element: Element) => {
    const id = element.getAttribute('data-testid');
    return { overflowX: id === 'box' && layout.box ? 'hidden' : 'visible', scrollMarginTop: id === 'hint' ? (layout.safeTop ?? '0px') : '0px', marginBottom: id === 'hint' ? (layout.settle ?? '0px') : '0px' } as CSSStyleDeclaration;
  });
}

/** What lies at a point of the window. jsdom has no hit testing, so the test answers for the engine; it returns the points asked. */
function hits(at: (x: number, y: number) => Element | null): [number, number][] {
  const asked: [number, number][] = [];
  Object.defineProperty(document, 'elementFromPoint', {
    configurable: true,
    writable: true,
    value: (x: number, y: number): Element | null => {
      asked.push([x, y]);
      return at(x, y);
    },
  });
  return asked;
}

const shift = (): string => screen.getByTestId('hint').style.getPropertyValue('--tip-shift');
const below = (): boolean => 'below' in screen.getByTestId('hint').dataset;

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, 'elementFromPoint');
});

describe('useTipPlacement', () => {
  it('leaves a hint that fits where the styles put it', () => {
    place({ hint: { left: 200, top: 60, right: 480, bottom: 120 }, box: { left: 100, top: 0, right: 500, bottom: 600 } });
    render(<Hint open />);
    expect(shift()).toBe('0px');
    expect(below()).toBe(false);
  });

  it('slides a hint back inside the box that clips it, 4 pt from its edge', () => {
    place({ hint: { left: 300, top: 60, right: 580, bottom: 120 }, box: { left: 100, top: 0, right: 500, bottom: 600 } });
    const { unmount } = render(<Hint open />);
    // the box ends at 500: the hint may reach 496
    expect(shift()).toBe('-84px');
    unmount();
    vi.restoreAllMocks();
    place({ hint: { left: 80, top: 60, right: 360, bottom: 120 }, box: { left: 100, top: 0, right: 500, bottom: 600 } });
    render(<Hint open />);
    // the box starts at 100: the hint may start at 104
    expect(shift()).toBe('24px');
  });

  it('keeps the left edge of a hint that is wider than its box', () => {
    place({ hint: { left: 90, top: 60, right: 520, bottom: 120 }, box: { left: 100, top: 0, right: 500, bottom: 600 } });
    render(<Hint open />);
    expect(shift()).toBe('14px');
  });

  it('with no box that clips it, keeps 8 pt from the window', () => {
    expect(window.innerWidth).toBe(1024);
    place({ hint: { left: 900, top: 60, right: 1100, bottom: 120 } });
    const { unmount } = render(<Hint open />);
    expect(shift()).toBe('-84px');
    expect(below()).toBe(false);
    unmount();
    vi.restoreAllMocks();
    place({ hint: { left: -30, top: 60, right: 250, bottom: 120 } });
    render(<Hint open />);
    expect(shift()).toBe('38px');
  });

  it('opens under its button when there is no room above: past the box, past the window, under the status bar', () => {
    // 4 pt under the top of the box that clips it
    place({ hint: { left: 200, top: 43, right: 480, bottom: 103 }, box: { left: 100, top: 40, right: 500, bottom: 600 } });
    const first = render(<Hint open />);
    expect(below()).toBe(true);
    first.unmount();
    vi.restoreAllMocks();
    place({ hint: { left: 200, top: 44, right: 480, bottom: 104 }, box: { left: 100, top: 40, right: 500, bottom: 600 } });
    const second = render(<Hint open />);
    expect(below()).toBe(false);
    second.unmount();
    vi.restoreAllMocks();
    // 8 pt under the window's top
    place({ hint: { left: 200, top: -30, right: 480, bottom: 30 } });
    const third = render(<Hint open />);
    expect(below()).toBe(true);
    third.unmount();
    vi.restoreAllMocks();
    // the window's top ends at the safe area: 59 pt of status bar and 8 pt more
    place({ hint: { left: 200, top: 60, right: 480, bottom: 120 }, safeTop: '59px' });
    const fourth = render(<Hint open />);
    expect(below()).toBe(true);
    fourth.unmount();
    vi.restoreAllMocks();
    place({ hint: { left: 200, top: 67, right: 480, bottom: 127 }, safeTop: '59px' });
    render(<Hint open />);
    expect(below()).toBe(false);
  });

  it('measures nothing while closed, and starts from the styles when it opens again', () => {
    place({ hint: { left: 300, top: 10, right: 580, bottom: 70 }, box: { left: 100, top: 40, right: 500, bottom: 600 } });
    const { rerender } = render(<Hint open={false} />);
    expect(shift()).toBe('');
    expect(below()).toBe(false);
    rerender(<Hint open />);
    expect(shift()).toBe('-84px');
    expect(below()).toBe(true);
    rerender(<Hint open={false} />);
    // the page has changed while it was closed: the hint fits now
    vi.restoreAllMocks();
    place({ hint: { left: 200, top: 60, right: 480, bottom: 120 }, box: { left: 100, top: 40, right: 500, bottom: 600 } });
    rerender(<Hint open />);
    expect(shift()).toBe('0px');
    expect(below()).toBe(false);
  });

  it('measures the hint where it comes to rest, not where its entry starts it', () => {
    // 4 pt under the box's top is 44; the entry starts the hint 3 pt lower than it will stand
    place({ hint: { left: 200, top: 46, right: 480, bottom: 106 }, box: { left: 100, top: 40, right: 500, bottom: 600 }, settle: '-3px' });
    const first = render(<Hint open />);
    expect(below()).toBe(true);
    first.unmount();
    vi.restoreAllMocks();
    place({ hint: { left: 200, top: 46, right: 480, bottom: 106 }, box: { left: 100, top: 40, right: 500, bottom: 600 } });
    render(<Hint open />);
    expect(below()).toBe(false);
  });

  it('opens under its button when something else lies over the place above it (the site\'s header on a phone)', () => {
    place({ hint: { left: 200, top: 60, right: 480, bottom: 120 } });
    hits(() => document.body);
    render(<Hint open />);
    expect(below()).toBe(true);
    expect(shift()).toBe('0px');
  });

  it('opens under its button when only a part of its top edge is covered', () => {
    place({ hint: { left: 200, top: 60, right: 480, bottom: 120 } });
    // the header ends at 369: the hint's far end is clear of it
    hits((x) => (x < 369 ? document.body : screen.getByTestId('hint')));
    render(<Hint open />);
    expect(below()).toBe(true);
  });

  it('stays above its button when what lies at its top edge is the hint or its own words', () => {
    place({ hint: { left: 200, top: 60, right: 480, bottom: 120 } });
    hits((x) => screen.getByTestId(x < 300 ? 'word' : 'hint'));
    render(<Hint open />);
    expect(below()).toBe(false);
  });

  it('a point that is outside the window covers nothing', () => {
    place({ hint: { left: 200, top: 60, right: 480, bottom: 120 } });
    hits(() => null);
    render(<Hint open />);
    expect(below()).toBe(false);
  });

  it('asks what lies at three points just inside its top edge, where it will stand once it has slid sideways', () => {
    place({ hint: { left: 300, top: 60, right: 580, bottom: 120 }, box: { left: 100, top: 0, right: 500, bottom: 600 } });
    const asked = hits(() => screen.getByTestId('hint'));
    render(<Hint open />);
    expect(shift()).toBe('-84px');
    // 12 pt inside each end and the middle, 3 pt under the top, all moved by the 84 pt of the slide
    expect(asked).toEqual([
      [228, 63],
      [356, 63],
      [484, 63],
    ]);
  });

  it('asks nothing when there is no room above anyway', () => {
    place({ hint: { left: 200, top: -30, right: 480, bottom: 30 } });
    const asked = hits(() => document.body);
    render(<Hint open />);
    expect(below()).toBe(true);
    expect(asked).toEqual([]);
  });

  it('leaves the hint alone where nothing is laid out', () => {
    place({ hint: NOWHERE, box: { left: 100, top: 40, right: 500, bottom: 600 } });
    render(<Hint open />);
    expect(shift()).toBe('0px');
    expect(below()).toBe(false);
  });
});
