// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

import { useLatest } from '@/lib/useLatest';

/** What the Tab key may stop on. */
const STOPS = 'a[href], button, input, select, textarea, iframe, [tabindex]';

/** The open windows in the order they opened: the last one lies on top, and it alone holds the keyboard. */
const stack: HTMLElement[] = [];

/** True for an element that is drawn: not under `display: none`, not `visibility: hidden`. */
function shown(el: HTMLElement): boolean {
  // both names of the one option: engines learned the first later than the second
  if (typeof (el as Partial<HTMLElement>).checkVisibility === 'function') return el.checkVisibility({ visibilityProperty: true, checkVisibilityCSS: true });
  // an engine that cannot say (WebKit before 17.4; a test's window, which lays nothing out): by the styles alone
  for (let at: HTMLElement | null = el; at; at = at.parentElement) {
    if (getComputedStyle(at).display === 'none') return false;
  }
  return getComputedStyle(el).visibility !== 'hidden';
}

/** True for an element the Tab key stops on now: in the tab order, not disabled, not hidden. */
function reachable(el: HTMLElement): boolean {
  if (el.tabIndex < 0 || el.matches(':disabled') || (el instanceof HTMLInputElement && el.type === 'hidden') || el.closest('[hidden], [inert]') !== null) return false;
  return shown(el);
}

/** True when the focus is nowhere a person put it: on the page itself, or on nothing. */
function nowhere(el: Element | null): boolean {
  return el === null || el === document.body || el === document.documentElement;
}

/**
 * A window over the page (a dialog or a sheet marked `aria-modal`) holds the keyboard while it is open:
 *
 * - when it opens the focus is inside it: on the control the window chose itself, else on the window (marked
 *   `data-holds-focus`, which shows no ring: styles/global.css). A window that leaves the focus alone on purpose
 *   (Settings in the iPhone and iPad apps) passes `take: false`;
 * - Tab from its last control goes to its first and Shift+Tab from the first to the last; pressed while the focus is
 *   on the page behind, Tab brings it into the window;
 * - when it closes the focus returns to what had it before, the button that opened the window, unless the person has
 *   put it somewhere else or that button is gone.
 *
 * Of several open windows only the one on top holds the keyboard. A list that a control inside the window draws on
 * the page (components/Select.tsx) keeps the focus on its button, so it needs nothing here.
 *
 * Call it after the effect that focuses the window's first control: effects run in the order they are written.
 */
export function useModalFocus(box: RefObject<HTMLElement | null>, open = true, take = true): void {
  const opener = useRef<HTMLElement | null>(null);
  // read once, when the window opens
  const takes = useLatest(take);

  // before any effect moves the focus: what had it, and this window on top of the others
  useLayoutEffect(() => {
    const el = box.current;
    if (!open || !el) return undefined;
    const before = document.activeElement;
    opener.current = before instanceof HTMLElement && !nowhere(before) ? before : null;
    stack.push(el);
    return () => {
      const at = stack.lastIndexOf(el);
      if (at !== -1) stack.splice(at, 1);
    };
  }, [box, open]);

  useEffect(() => {
    const el = box.current;
    if (!open || !el) return undefined;
    if (takes.current && !el.contains(document.activeElement)) {
      if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
      el.setAttribute('data-holds-focus', '');
      el.focus({ preventScroll: true });
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Tab' || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || stack[stack.length - 1] !== el) return;
      const stops = [...el.querySelectorAll<HTMLElement>(STOPS)].filter(reachable);
      const first = stops[0];
      const last = stops[stops.length - 1];
      if (first === undefined || last === undefined) {
        // nothing to stop on: the focus stays on the window
        event.preventDefault();
        if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
        el.focus({ preventScroll: true });
        return;
      }
      const now = document.activeElement;
      const back = event.shiftKey;
      // from the page behind into the window; from its last control round to the first, and the other way
      if (!el.contains(now) || (back ? now === first || now === el : now === last)) {
        event.preventDefault();
        (back ? last : first).focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      const to = opener.current;
      opener.current = null;
      if (to === null) return;
      // the focus went away with the window, or is still in it: back to the button that opened it
      const now = document.activeElement;
      if (to.isConnected && (nowhere(now) || el.contains(now))) to.focus({ preventScroll: true });
      // a press on the dimmed screen closes the window before the browser is done with that press, and the browser then
      // takes the focus off whatever has it: once more, after the press, and only if the focus is nowhere then (the same
      // window may be open again by now: React mounts everything twice in development)
      window.setTimeout(() => {
        if (to.isConnected && nowhere(document.activeElement)) to.focus({ preventScroll: true });
      }, 0);
    };
  }, [box, open, takes]);
}
