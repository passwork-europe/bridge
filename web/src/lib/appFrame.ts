// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Where the apps stand on the screen. Marks on `<html>` tell the styles (Layout.module.css, pages.module.css):
 *
 * - `data-frame`: the iPhone or iPad app is a framed window on the dotted page, as the tool is on the site, with its controls
 *   in a rail beside or under the frame. On from 600 pt of width, and at any width when the system has a strip of its own.
 * - `data-bar="left|right"`: the system keeps a strip along that side of the screen. iPhone Duo stands its camera,
 *   clock and battery ring in a column there (the outer display in every turn, the inner display on its side) and
 *   reports the column as that side's safe-area inset: 84 pt on one side and none on the other. Apple's apps put
 *   their bars in the same column, so the rail goes there too, on the hardware's side in every language.
 * - `data-pane="compact"`: the step guide stands beside the tool's pane and leaves it less than the 438 pt of its wide layout.
 *   The pane is as wide as a phone's screen there (369 to 437 pt), and the tool is laid out as on a phone (docs/specs/app-frame.md,
 *   FRAME-PANE-07). The widths are the style sheet's: the guide takes what the pane leaves of the card, never over 264 pt while the
 *   pane is under 438 pt (`--app-sidebar`, Layout.module.css; FRAME-PANE-06). So the pane is compact from the width where the guide
 *   first stands beside it to the last width with no room for 264 and 438 pt. In the Mac's window, whose card is the window itself,
 *   that is from 600 to 701 pt. In a standing framed window with no strip beside it, whose card is 36 pt narrower (16 pt of the page on
 *   each side and the frame's line of 2 pt), it is from 645 to 737 pt: the guide stands in a frame only where it has 240 pt beside the
 *   pane, and under 645 pt the tool has the frame alone (FRAME-PANE-02). A framed window on its side or beside the strip has the tool
 *   alone at these widths too, in a pane of 492 pt and more: never compact.
 *
 * A phone on its side has the same inset on both sides (the Dynamic Island's) and an iPad has none: no strip there.
 */

export type BarSide = 'left' | 'right';

/** One side's inset is the system's strip when it is at least this wide… */
const STRIP_MIN = 64;
/** …and the other side has next to none. */
const PLAIN_MAX = 24;
/** From this width the app has room for a frame and a rail of its own. */
const WIDE = '(min-width: 600px)';
/** A standing framed window with no strip beside it: the guide stands beside a pane under its 438 pt between these widths… */
export const COMPACT_FRAMED = '(min-width: 645px) and (max-width: 737px) and (orientation: portrait)';
/** …and a window that is its own card (the Mac's) between these, in any shape. */
export const COMPACT_WINDOW = '(min-width: 600px) and (max-width: 701px)';

/** The side the system keeps its strip on, from the left and right safe-area insets in points; null when it has none. */
export function barSide(left: number, right: number): BarSide | null {
  if (right >= STRIP_MIN && left < PLAIN_MAX) return 'right';
  if (left >= STRIP_MIN && right < PLAIN_MAX) return 'left';
  return null;
}

function points(value: string): number {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function markPane(root: HTMLElement, compact: boolean): void {
  if (compact) root.dataset.pane = 'compact';
  else delete root.dataset.pane;
}

/**
 * Keeps the marks true as the device turns, folds or shares the screen. A hidden probe takes the insets from
 * `--safe-left` and `--safe-right` (styles/global.css), so it sees what the styles see. Returns the way to stop.
 */
export function followAppFrame(doc: Document = document, win: Window = window): () => void {
  const root = doc.documentElement;
  const probe = doc.createElement('div');
  probe.setAttribute('aria-hidden', 'true');
  probe.dataset.safeAreaProbe = '';
  // its box is as wide as the left inset and as tall as the right one, so a change of either resizes it
  for (const [name, value] of [
    ['position', 'fixed'],
    ['top', '0'],
    ['left', '0'],
    ['width', '0'],
    ['height', '0'],
    ['padding-left', 'var(--safe-left)'],
    ['padding-top', 'var(--safe-right)'],
    ['visibility', 'hidden'],
    ['pointer-events', 'none'],
  ] as const) {
    probe.style.setProperty(name, value);
  }
  doc.body.append(probe);
  const wide = typeof win.matchMedia === 'function' ? win.matchMedia(WIDE) : null;
  const compact = typeof win.matchMedia === 'function' ? win.matchMedia(COMPACT_FRAMED) : null;
  const apply = (): void => {
    const style = win.getComputedStyle(probe);
    const bar = barSide(points(style.paddingLeft), points(style.paddingTop));
    if (bar === null) delete root.dataset.bar;
    else root.dataset.bar = bar;
    root.toggleAttribute('data-frame', bar !== null || wide?.matches === true);
    markPane(root, bar === null && compact?.matches === true);
  };
  apply();
  win.addEventListener('resize', apply);
  win.addEventListener('orientationchange', apply);
  wide?.addEventListener('change', apply);
  compact?.addEventListener('change', apply);
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(apply) : null;
  observer?.observe(probe, { box: 'border-box' });
  return () => {
    win.removeEventListener('resize', apply);
    win.removeEventListener('orientationchange', apply);
    wide?.removeEventListener('change', apply);
    compact?.removeEventListener('change', apply);
    observer?.disconnect();
    probe.remove();
    delete root.dataset.bar;
    root.removeAttribute('data-frame');
    delete root.dataset.pane;
  };
}

/**
 * The Mac's window has no frame and no strip: its card is the window. Only the pane's mark is kept true there, as the window is
 * made narrower and wider. Returns the way to stop.
 */
export function followWindowPane(doc: Document = document, win: Window = window): () => void {
  const root = doc.documentElement;
  const compact = typeof win.matchMedia === 'function' ? win.matchMedia(COMPACT_WINDOW) : null;
  const apply = (): void => {
    markPane(root, compact?.matches === true);
  };
  apply();
  compact?.addEventListener('change', apply);
  return () => {
    compact?.removeEventListener('change', apply);
    delete root.dataset.pane;
  };
}
