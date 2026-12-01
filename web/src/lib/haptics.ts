// SPDX-License-Identifier: AGPL-3.0-only
import { appShell } from './app';

/**
 * The feel of a touch in the iPhone and iPad apps. The shell turns a word into Apple's own feedback
 * (apps/apple/Bridge/Haptics.swift): `selection` for a choice (a tab, a switch, a picker), `light` and `medium` for a
 * press, `success` and `error` for what came of it. Outside the app, and on the Mac, nothing happens.
 */
export type HapticKind = 'selection' | 'light' | 'medium' | 'success' | 'error';

const HANDLER = 'bridgeHaptic';
const KINDS: ReadonlySet<string> = new Set<HapticKind>(['selection', 'light', 'medium', 'success', 'error']);

interface Handler {
  postMessage: (message: unknown) => unknown;
}

function nativeHandler(): Handler | null {
  const shell = appShell();
  if (shell === null || (shell.platform !== 'ios' && shell.platform !== 'ipados')) return null;
  const webkit = (window as { webkit?: { messageHandlers?: Record<string, Handler | undefined> } }).webkit;
  return webkit?.messageHandlers?.[HANDLER] ?? null;
}

export function haptic(kind: HapticKind): void {
  try {
    nativeHandler()?.postMessage(kind);
  } catch {
    // feedback is a nicety: a shell that cannot give it is not a failure
  }
}

/** What a tap on this element feels like: the `data-haptic` it carries, else `selection` for tabs, switches and radios. */
export function hapticFor(target: Element | null): HapticKind | null {
  const element = target?.closest('[data-haptic], [role="tab"], [role="switch"], [role="radio"], input[type="checkbox"], input[type="radio"]');
  if (!element || element.matches(':disabled, [aria-disabled="true"]')) return null;
  const named = element.getAttribute('data-haptic');
  if (named !== null) return KINDS.has(named) ? (named as HapticKind) : null;
  return 'selection';
}

/** One listener for the whole page: a finger going down on a control gives its feedback at once, before the click. */
export function installHaptics(doc: Document = document): void {
  doc.addEventListener(
    'pointerdown',
    (event) => {
      if (event.pointerType !== 'touch' || !(event.target instanceof Element)) return;
      const kind = hapticFor(event.target);
      if (kind !== null) haptic(kind);
    },
    { passive: true },
  );
}
