// SPDX-License-Identifier: AGPL-3.0-only
import { useLayoutEffect, type RefObject } from 'react';

/**
 * The room kept between the dropdown and the edge of the window, and of a box that clips it. It is the style sheet's own: the dropdown
 * is never wider than the window less twice this (components/popover.module.css).
 */
const EDGE = 16;

/**
 * How far along the window's width the dropdown is drawn from where the styles alone put it, in px: its `translate` as the engine has
 * it at this moment. That is not always what `--popover-shift` asks for: a change that the styles glide (with reduced motion asked
 * for, every change takes a frame: styles/global.css) is drawn where it was until the next frame.
 */
function drawnSlide(style: CSSStyleDeclaration): number {
  const x = Number.parseFloat(style.translate);
  return Number.isFinite(x) ? x : 0;
}

/**
 * Puts the dropdown where it lies whole inside the window, under its button. The styles put its end edge on the button's end edge.
 * Where that runs it past the window, its start edge goes on the button's start edge instead; where it fits neither way it is slid
 * back inside, the edge the reading starts from last, so that one is never out.
 */
function place(el: HTMLElement | null, anchor: HTMLElement | null): void {
  if (!el || !anchor) return;
  const style = getComputedStyle(el);
  // a sheet from the bottom of the screen spans what the styles give it
  if (style.position === 'fixed') return;
  const rect = el.getBoundingClientRect();
  // nothing is laid out (a test without a layout engine): the dropdown stays where the styles put it
  if (rect.width === 0 && rect.height === 0) return;
  // where the styles alone put it: the box as it is drawn, less the slide it is drawn with
  const slid = drawnSlide(style);
  const start = rect.left - slid;
  const end = rect.right - slid;
  let left = EDGE;
  // the window's width without a scrollbar's; an engine that lays nothing out has only the window's
  let right = (document.documentElement.clientWidth || window.innerWidth) - EDGE;
  for (let parent = el.parentElement; parent; parent = parent.parentElement) {
    if (getComputedStyle(parent).overflowX !== 'visible') {
      const box = parent.getBoundingClientRect();
      left = Math.max(left, box.left + EDGE);
      right = Math.min(right, box.right - EDGE);
      break;
    }
  }
  let shift = 0;
  if (start < left || end > right) {
    const at = anchor.getBoundingClientRect();
    const rtl = style.direction === 'rtl';
    shift = rtl ? at.right - end : at.left - start;
    if (rtl) {
      if (start + shift < left) shift = left - start;
      if (end + shift > right) shift = right - end;
    } else {
      if (end + shift > right) shift = right - end;
      if (start + shift < left) shift = left - start;
    }
    shift = Math.round(shift);
  }
  // written only when it changes: this runs after every draw
  const value = `${String(shift)}px`;
  if (el.style.getPropertyValue('--popover-shift') !== value) el.style.setProperty('--popover-shift', value);
}

/**
 * Keeps an open dropdown (components/popover.module.css) whole inside the window, under its button (docs/specs/app-frame.md,
 * FRAME-SHEET-10). The styles put its end edge on the button's end edge, which suits a button at the end of its line. Where that runs
 * it past the window (the line has wrapped and the button stands at its start), its start edge goes on the button's start edge
 * instead; where it fits neither way it is slid back inside, 16 pt from the edge. The slide is `--popover-shift`, in px along the
 * window's width.
 *
 * It is worked out when the dropdown opens, when the window changes its size, and after every draw of the component that calls this:
 * the page behind an open dropdown draws itself again (a bridge's page every second), and the line its button stands on may have
 * wrapped since. A dropdown that the styles show as a sheet is left to them.
 */
export function usePopoverPlacement(panel: RefObject<HTMLElement | null>, button: RefObject<HTMLElement | null>, open: boolean): void {
  // after every draw: no list of what it depends on
  useLayoutEffect(() => {
    if (open) place(panel.current, button.current);
  });
  useLayoutEffect(() => {
    if (!open) return undefined;
    const el = panel.current;
    const again = (): void => {
      place(panel.current, button.current);
    };
    window.addEventListener('resize', again);
    return () => {
      window.removeEventListener('resize', again);
      el?.style.removeProperty('--popover-shift');
    };
  }, [open, panel, button]);
}
