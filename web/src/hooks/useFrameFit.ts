// SPDX-License-Identifier: AGPL-3.0-only
import { useLayoutEffect, type RefObject } from 'react';

/** The nearest box around the screen that scrolls what does not fit its height: in a frame, the tool's pane. */
function scrollerOf(el: HTMLElement): HTMLElement | null {
  for (let parent = el.parentElement; parent; parent = parent.parentElement) {
    const overflow = getComputedStyle(parent).overflowY;
    if (overflow === 'auto' || overflow === 'scroll') return parent;
  }
  return null;
}

function mark(el: HTMLElement, step: number): void {
  if (step === 0) el.removeAttribute('data-tight');
  else el.setAttribute('data-tight', String(step));
}

/**
 * Finds the least the screen has to give up to fit: from nothing, one step at a time, for as long as its pane still has something to
 * scroll. The styles' answer to each step is read at once (none of what they change is glided). Where the last step is not enough the
 * screen keeps it and scrolls what is left.
 */
function fit(el: HTMLElement, steps: number): void {
  mark(el, 0);
  // off the frame a screen is a page (the website, the Mac's window) or a phone's screen, which has its own layout
  if (!document.documentElement.hasAttribute('data-frame')) return;
  const pane = scrollerOf(el);
  if (!pane) return;
  for (let step = 1; step <= steps && pane.scrollHeight > pane.clientHeight; step += 1) mark(el, step);
}

/**
 * Makes a screen of the framed app fit its frame where it can (docs/specs/app-frame.md, FRAME-FIT-01): the iPhone and iPad apps are
 * not scrolled like a page, and a screen whose words are longer in another language must not start to be. While the pane around the
 * screen has something to scroll, the screen is marked `data-tight="1"`, then `"2"`, up to `steps`; its styles say what each step
 * gives up (the first screen: the line under its title, then the label of its second group, then a part of its plates' padding).
 *
 * It is worked out again whenever the answer may have changed: after every draw of the component that calls this (a new language),
 * when the pane or the window changes its size (the device turns or folds), when the screen's own content changes (the device's name
 * and the "Shared" line come after the first draw), and when a font has loaded.
 */
export function useFrameFit(screen: RefObject<HTMLElement | null>, steps: number): void {
  // after every draw: no list of what it depends on
  useLayoutEffect(() => {
    if (screen.current) fit(screen.current, steps);
  });
  useLayoutEffect(() => {
    const el = screen.current;
    if (!el) return undefined;
    const again = (): void => {
      fit(el, steps);
    };
    window.addEventListener('resize', again);
    // the pane, not the screen: the screen's own height changes with every step taken here
    const pane = scrollerOf(el);
    const sized = pane && typeof ResizeObserver === 'function' ? new ResizeObserver(again) : null;
    if (pane) sized?.observe(pane);
    // what the screen holds, not its attributes: the mark set here is one of them
    const changed = typeof MutationObserver === 'function' ? new MutationObserver(again) : null;
    changed?.observe(el, { subtree: true, childList: true, characterData: true });
    const fonts = typeof document.fonts === 'object' && typeof document.fonts.addEventListener === 'function' ? document.fonts : null;
    fonts?.addEventListener('loadingdone', again);
    return () => {
      window.removeEventListener('resize', again);
      sized?.disconnect();
      changed?.disconnect();
      fonts?.removeEventListener('loadingdone', again);
      el.removeAttribute('data-tight');
    };
  }, [screen, steps]);
}
