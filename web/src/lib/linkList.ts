// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The links this device made and that are still alive, so that a list can show them and take them back. Only what a list needs: the
 * id, what the link holds, when it ends and how many views it was given. Never the key (it lives in the link), never a name or a word of the secret.
 */

const KEY = 'bridge.links';
const MAX = 100;

export type LinkKind = 'password' | 'file';

export interface MadeLink {
  readonly bridgeId: string;
  readonly kind: LinkKind;
  readonly expiresAt: number;
  readonly maxViews: number;
}

function read(): MadeLink[] {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY);
    const parsed: unknown = raw === null ? [] : JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const kept: MadeLink[] = [];
    for (const item of parsed as unknown[]) {
      if (typeof item !== 'object' || item === null) continue;
      const { bridgeId, kind, expiresAt, maxViews } = item as Record<string, unknown>;
      if (typeof bridgeId === 'string' && (kind === 'password' || kind === 'file') && typeof expiresAt === 'number' && Number.isFinite(expiresAt) && typeof maxViews === 'number') {
        kept.push({ bridgeId, kind, expiresAt, maxViews });
      }
    }
    return kept;
  } catch {
    return [];
  }
}

function write(links: readonly MadeLink[]): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, JSON.stringify(links));
  } catch {
    // blocked storage: the list simply will not remember
  }
}

/** Sent when what this device made changes, so the line, the tab and the lists that count it draw again. */
export const SHARED_CHANGED = 'bridge:shared-changed';

export function emitSharedChanged(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(SHARED_CHANGED));
}

export function rememberMadeLink(link: MadeLink): void {
  write([...read().filter((item) => item.bridgeId !== link.bridgeId), link].slice(-MAX));
  emitSharedChanged();
}

export function forgetMadeLink(bridgeId: string): void {
  write(read().filter((item) => item.bridgeId !== bridgeId));
  emitSharedChanged();
}

/** The links not yet over; the over ones are dropped as they are read. */
export function madeLinks(now = Date.now()): readonly MadeLink[] {
  const all = read();
  const live = all.filter((item) => item.expiresAt > now);
  if (live.length !== all.length) write(live);
  return live;
}
