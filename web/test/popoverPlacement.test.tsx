// SPDX-License-Identifier: AGPL-3.0-only
import { act, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { usePopoverPlacement } from '@/hooks/usePopoverPlacement';

/** A dropdown under its button, in a box. jsdom lays nothing out, so each test says where the engine put the three (`place`). */
function Dropdown({ open }: { readonly open: boolean }): React.JSX.Element {
  const panel = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  usePopoverPlacement(panel, button, open);
  return (
    <div data-testid="box">
      <span>
        <button ref={button} type="button" data-testid="button">
          Share
        </button>
        <div ref={panel} data-testid="panel" />
      </span>
    </div>
  );
}

interface Span {
  readonly left: number;
  readonly right: number;
}

interface Layout {
  /** the dropdown as the styles place it */
  readonly panel: Span;
  readonly button: Span;
  /** the box around them, when it clips what leaves it */
  readonly box?: Span;
  readonly direction?: 'ltr' | 'rtl';
  /** `fixed` when the styles show the dropdown as a sheet */
  readonly position?: 'absolute' | 'fixed';
  /** the window's width, 1024 when not said */
  readonly window?: number;
  /** the engine has not moved the dropdown yet: a change that takes a frame is drawn where it was, at the styles' own place */
  readonly notMovedYet?: boolean;
}

/** Answers for the engine: the boxes, which of them clips, the direction of the text and the window's width. */
function place(layout: Layout): void {
  // the engine draws the dropdown slid along by what it was told, unless it has not moved it yet
  const drawn = (panel: Element): number => (layout.notMovedYet ? 0 : Number.parseFloat((panel as HTMLElement).style.getPropertyValue('--popover-shift')) || 0);
  const rect = (s: Span, height: number): DOMRect => ({ left: s.left, right: s.right, top: 100, bottom: 100 + height, x: s.left, y: 100, width: s.right - s.left, height, toJSON: () => s });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function boxOf(this: Element): DOMRect {
    const id = this.getAttribute('data-testid');
    if (id === 'panel') {
      const slid = drawn(this);
      return rect({ left: layout.panel.left + slid, right: layout.panel.right + slid }, layout.panel.right === layout.panel.left ? 0 : 272);
    }
    if (id === 'button') return rect(layout.button, 36);
    if (id === 'box' && layout.box) return rect(layout.box, 600);
    return rect({ left: 0, right: 0 }, 0);
  });
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element: Element) => {
    const id = element.getAttribute('data-testid');
    return {
      overflowX: id === 'box' && layout.box ? 'hidden' : 'visible',
      direction: layout.direction ?? 'ltr',
      position: id === 'panel' ? (layout.position ?? 'absolute') : 'static',
      translate: id === 'panel' && drawn(element) !== 0 ? `${String(drawn(element))}px` : 'none',
    } as CSSStyleDeclaration;
  });
  vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(layout.window ?? 1024);
}

const shift = (): string => screen.getByTestId('panel').style.getPropertyValue('--popover-shift');

afterEach(() => {
  vi.restoreAllMocks();
});

describe('usePopoverPlacement (FRAME-SHEET-10)', () => {
  it('leaves a dropdown that fits where the styles put it: its end edge on the button’s end edge', () => {
    place({ panel: { left: 430, right: 900 }, button: { left: 846, right: 900 } });
    render(<Dropdown open />);
    expect(shift()).toBe('0px');
  });

  it('puts its start edge on the button’s start edge where the styles’ place runs past the start of the window', () => {
    // the line of buttons has wrapped: the button stands at its start
    place({ panel: { left: -132, right: 338 }, button: { left: 284, right: 338 } });
    render(<Dropdown open />);
    expect(shift()).toBe('416px');
  });

  it('slides it back inside, 16 pt from the window’s end, where it fits neither way', () => {
    place({ panel: { left: -132, right: 338 }, button: { left: 284, right: 338 }, window: 690 });
    render(<Dropdown open />);
    // 284 + 470 = 754 runs past 674: the end edge comes to 674
    expect(shift()).toBe('336px');
  });

  it('never leaves the edge the reading starts from: a dropdown wider than its room starts 16 pt inside', () => {
    place({ panel: { left: -332, right: 138 }, button: { left: 84, right: 138 }, window: 420 });
    render(<Dropdown open />);
    expect(shift()).toBe('348px');
  });

  it('mirrors in a right-to-left language', () => {
    // the styles put its left edge on the button's left edge there; the button stands at the right, the start of its line
    place({ panel: { left: 548, right: 1018 }, button: { left: 548, right: 602 }, direction: 'rtl', window: 938 });
    const { unmount } = render(<Dropdown open />);
    // its right edge on the button's right edge: 602 - 1018
    expect(shift()).toBe('-416px');
    unmount();
    // no room that way either: 16 pt from the window's left edge
    place({ panel: { left: 352, right: 822 }, button: { left: 352, right: 406 }, direction: 'rtl', window: 690 });
    render(<Dropdown open />);
    expect(shift()).toBe('-336px');
  });

  it('keeps inside a box that clips it, as inside the window', () => {
    place({ panel: { left: 130, right: 600 }, button: { left: 546, right: 600 }, box: { left: 200, right: 900 } });
    render(<Dropdown open />);
    // the box's start is at 216 with its room: the button's start edge at 546 runs it to 1016, past 884: its end comes to 884
    expect(shift()).toBe('284px');
  });

  it('leaves a sheet to the styles', () => {
    place({ panel: { left: 0, right: 390 }, button: { left: 20, right: 74 }, position: 'fixed', window: 390 });
    render(<Dropdown open />);
    expect(shift()).toBe('');
  });

  it('leaves it alone where nothing is laid out', () => {
    place({ panel: { left: 0, right: 0 }, button: { left: 0, right: 0 } });
    render(<Dropdown open />);
    expect(shift()).toBe('');
  });

  it('follows its button: worked out again after every draw, for the line may have wrapped behind the open dropdown', () => {
    place({ panel: { left: 430, right: 900 }, button: { left: 846, right: 900 } });
    const { rerender } = render(<Dropdown open />);
    expect(shift()).toBe('0px');
    // the line has wrapped: the button stands at its start now, and the window has not changed
    place({ panel: { left: -132, right: 338 }, button: { left: 284, right: 338 } });
    rerender(<Dropdown open />);
    expect(shift()).toBe('416px');
    // and back at the end of its line
    place({ panel: { left: 430, right: 900 }, button: { left: 846, right: 900 } });
    rerender(<Dropdown open />);
    expect(shift()).toBe('0px');
  });

  it('works from where the dropdown is drawn, not from what it was told: a slide the engine has not drawn yet is not taken off twice', () => {
    // with reduced motion asked for a change takes a frame, and the component draws itself a second time within that frame
    place({ panel: { left: -132, right: 338 }, button: { left: 284, right: 338 }, notMovedYet: true });
    const { rerender } = render(<Dropdown open />);
    expect(shift()).toBe('416px');
    rerender(<Dropdown open />);
    expect(shift()).toBe('416px');
  });

  it('writes nothing while nothing has moved', () => {
    place({ panel: { left: -132, right: 338 }, button: { left: 284, right: 338 }, window: 690 });
    const { rerender } = render(<Dropdown open />);
    expect(shift()).toBe('336px');
    const written = vi.spyOn(screen.getByTestId('panel').style, 'setProperty');
    rerender(<Dropdown open />);
    rerender(<Dropdown open />);
    expect(written).not.toHaveBeenCalled();
    expect(shift()).toBe('336px');
  });

  it('works it out again when the window changes its size, and no more once it is closed', () => {
    place({ panel: { left: 430, right: 900 }, button: { left: 846, right: 900 } });
    const { rerender } = render(<Dropdown open />);
    expect(shift()).toBe('0px');
    place({ panel: { left: -132, right: 338 }, button: { left: 284, right: 338 }, window: 690 });
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(shift()).toBe('336px');
    rerender(<Dropdown open={false} />);
    expect(shift()).toBe('');
    place({ panel: { left: -132, right: 338 }, button: { left: 284, right: 338 } });
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(shift()).toBe('');
  });

  it('does nothing while the dropdown is closed', () => {
    place({ panel: { left: -132, right: 338 }, button: { left: 284, right: 338 } });
    render(<Dropdown open={false} />);
    expect(shift()).toBe('');
  });
});
