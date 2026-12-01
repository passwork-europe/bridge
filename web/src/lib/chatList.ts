// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The chats this device made, so that a list can show them (docs/specs/chats-list.md). Only what a list needs: the id, when the
 * chat ends and that this device created it. Never a key, a token, a name or a word of a message. Chats this device joined, and
 * the chats it keeps offline, come from the offline store (`@/offline`), which holds their role and time.
 */

const KEY = 'bridge.chats';
/** A device that makes more chats than this forgets the oldest; a chat lives three days at most. */
const MAX = 50;

export interface MadeChat {
  readonly bridgeId: string;
  /** When the chat ends, in milliseconds, as the server said. */
  readonly expiresAt: number;
}

function read(): MadeChat[] {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY);
    const parsed: unknown = raw === null ? [] : JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const kept: MadeChat[] = [];
    for (const item of parsed as unknown[]) {
      if (typeof item !== 'object' || item === null) continue;
      const { bridgeId, expiresAt } = item as Record<string, unknown>;
      if (typeof bridgeId === 'string' && typeof expiresAt === 'number' && Number.isFinite(expiresAt)) kept.push({ bridgeId, expiresAt });
    }
    return kept;
  } catch {
    return [];
  }
}

function write(chats: readonly MadeChat[]): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, JSON.stringify(chats));
  } catch {
    // blocked storage: the list simply will not remember
  }
}

/** Remembers a chat this device made. */
export function rememberMadeChat(chat: MadeChat): void {
  write([...read().filter((item) => item.bridgeId !== chat.bridgeId), chat].slice(-MAX));
}

/** Forgets a chat that is over, deleted or taken down. */
export function forgetMadeChat(bridgeId: string): void {
  write(read().filter((item) => item.bridgeId !== bridgeId));
}

/** The chats this device made that have not ended yet; the ended ones are dropped as they are read. */
export function madeChats(now = Date.now()): readonly MadeChat[] {
  const all = read();
  const live = all.filter((item) => item.expiresAt > now);
  if (live.length !== all.length) write(live);
  return live;
}
