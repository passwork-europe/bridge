// SPDX-License-Identifier: AGPL-3.0-only
import { useLayoutEffect, type RefObject } from 'react';

/** The room kept between a hint and the window's edge, and between it and the box that clips it. */
const WINDOW_EDGE = 8;
const BOX_EDGE = 4;
/** How far inside the hint's top edge it is asked what lies there: past the border and the round corners. */
const PROBE_INSET = 12;

/**
 * True when something else is drawn over the hint's top edge: another layer of the page, such as the site's header on a
 * phone, which lies over everything under it. Asked at three points along the edge, where the hint will stand once it
 * has slid sideways by `shift`.
 */
function covered(el: HTMLElement, rect: DOMRect, shift: number): boolean {
  // an engine with no hit testing (a test's window): nothing is known to cover the hint
  if (typeof (document as Partial<Document>).elementFromPoint !== 'function') return false;
  const y = rect.top + 3;
  return [rect.left + PROBE_INSET, rect.left + rect.width / 2, rect.right - PROBE_INSET].some((x) => {
    const hit = document.elementFromPoint(x + shift, y);
    return hit !== null && hit !== el && !el.contains(hit);
  });
}

/**
 * Keeps an open hint (components/infoTip.module.css) where it can be read: inside the nearest box that clips it (a
 * pane of the framed app, a window's scrolling body), else inside the window. It slides sideways (`--tip-shift`), and
 * when there is no room above its button, or something else lies over that place, it opens under the button
 * (`data-below`). The window's top ends at the safe area: the hint's `scroll-margin-top` carries that inset, resolved
 * to a length by the engine.
 */
export function useTipPlacement(tip: RefObject<HTMLElement | null>, open: boolean): void {
  useLayoutEffect(() => {
    const el = tip.current;
    if (!open || !el) return;
    el.style.setProperty('--tip-shift', '0px');
    el.removeAttribute('data-below');
    const style = getComputedStyle(el);
    const safeTop = Number.parseFloat(style.scrollMarginTop);
    // the hint is measured where it comes to rest: its entry starts it a few points lower (margin-bottom, infoTip.module.css)
    const settle = Number.parseFloat(style.marginBottom);
    let left = WINDOW_EDGE;
    let right = window.innerWidth - WINDOW_EDGE;
    let top = WINDOW_EDGE + (Number.isFinite(safeTop) ? safeTop : 0);
    for (let parent = el.parentElement; parent; parent = parent.parentElement) {
      if (getComputedStyle(parent).overflowX !== 'visible') {
        const box = parent.getBoundingClientRect();
        left = Math.max(left, box.left + BOX_EDGE);
        right = Math.min(right, box.right - BOX_EDGE);
        top = Math.max(top, box.top + BOX_EDGE);
        break;
      }
    }
    const rect = el.getBoundingClientRect();
    // nothing is laid out (a test without a layout engine): the hint stays where the styles put it
    if (rect.width === 0 && rect.height === 0) return;
    let shift = 0;
    if (rect.right > right) shift = right - rect.right;
    if (rect.left + shift < left) shift = left - rect.left;
    shift = Math.round(shift);
    el.style.setProperty('--tip-shift', `${String(shift)}px`);
    const restTop = rect.top + (Number.isFinite(settle) ? settle : 0);
    if (restTop < top || covered(el, rect, shift)) el.setAttribute('data-below', '');
  }, [open, tip]);
}
