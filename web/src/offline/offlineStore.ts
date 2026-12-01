// SPDX-License-Identifier: AGPL-3.0-only
import type { Message } from '@/api/types';
import { importBridgeKey } from '@/crypto';

import { isExpired } from './clock';
import { MAX_OUTBOX, type OfflineBackend, type OfflineCopy, type QueuedDraft, type StoredCopy } from './types';
import type { KeyVault } from './vault';

/** One kept chat as the list of chats shows it. */
export interface OfflineSummary {
  readonly bridgeId: string;
  readonly role: 'owner' | 'guest';
  readonly expiresAt: number;
  readonly waiting: number;
}

export interface OfflineStore {
  /**
   * Keeps a copy (the person agreed to it), replacing any earlier one of the same chat. `rawKey` is the link key's text: where
   * the device has a vault (the apps' Keychain) it goes there and nothing of the key is left in the page's storage; where it has
   * none, the key stays as a key that cannot be exported.
   */
  save(copy: OfflineCopy, rawKey?: string | null): Promise<void>;
  /** The copy of a chat, or null when there is none, or when it has outlived its chat (it is wiped then, CHAT-OF-05). */
  load(bridgeId: string, now?: number): Promise<OfflineCopy | null>;
  has(bridgeId: string): Promise<boolean>;
  /** Writes what the server said last: the messages as they are, the views, and the time. A chat with no copy is left alone. */
  refresh(bridgeId: string, state: { readonly messages: readonly Message[]; readonly views: number; readonly maxViews: number; readonly seenAt: number }): Promise<void>;
  /** Adds a draft to the end of the chat's outbox; returns how many wait. Refuses past `MAX_OUTBOX` or when there is no copy. */
  enqueue(bridgeId: string, draft: QueuedDraft): Promise<number>;
  /** Removes a draft once it is posted (or was already delivered); returns how many still wait. */
  dequeue(bridgeId: string, draftId: string): Promise<number>;
  /** The one wipe: the key, the messages and the token of a chat go together. */
  wipe(bridgeId: string): Promise<void>;
  /** What the device keeps, newest end first, for the list of chats: no key and no message. A copy past its time is wiped, not listed. */
  list(now?: number): Promise<readonly OfflineSummary[]>;
  /** Wipes every copy that has outlived its chat; returns the ids. Runs at every launch before anything renders. */
  sweep(now?: number): Promise<readonly string[]>;
}

export function createOfflineStore(backend: OfflineBackend, vault: KeyVault | null = null): OfflineStore {
  const wipe = async (bridgeId: string): Promise<void> => {
    // both are tried, so a failure of one never leaves the other behind
    const results = await Promise.allSettled([vault?.delete(bridgeId) ?? Promise.resolve(), backend.delete(bridgeId)]);
    for (const result of results) if (result.status === 'rejected') throw result.reason;
  };

  const open = async (stored: StoredCopy): Promise<OfflineCopy | null> => {
    if (stored.key !== null) return { ...stored, key: stored.key };
    // the key is in the vault; when the vault says there is none, the ciphertext is of no use, so the rest goes
    // an error from the vault (a locked Keychain) is not "no key": it leaves the copy, and the drafts in it, where they are
    const raw = vault === null ? null : await vault.get(stored.bridgeId);
    if (raw === null) {
      await wipe(stored.bridgeId).catch(() => undefined);
      return null;
    }
    return { ...stored, key: await importBridgeKey(raw) };
  };

  return {
    async save(copy, rawKey = null) {
      if (vault === null) {
        await backend.put(copy);
        return;
      }
      // a device with a vault keeps the key there or keeps nothing (CHAT-OF-12)
      if (rawKey === null) throw new Error('The key is needed to keep a copy.');
      await vault.put(copy.bridgeId, rawKey);
      try {
        await backend.put({ ...copy, key: null });
      } catch (cause) {
        await vault.delete(copy.bridgeId).catch(() => undefined);
        throw cause;
      }
    },
    async load(bridgeId, now = Date.now()) {
      const stored = await backend.get(bridgeId);
      if (stored === null) return null;
      if (isExpired(stored, now)) {
        await wipe(bridgeId).catch(() => undefined);
        return null;
      }
      return open(stored);
    },
    async has(bridgeId) {
      return (await backend.get(bridgeId)) !== null;
    },
    async refresh(bridgeId, state) {
      // one step with the read: a wipe in between cannot be undone, and a copy past its time is wiped, not renewed
      const outcome = { ended: false };
      await backend.update(bridgeId, (copy) => {
        if (isExpired(copy, state.seenAt)) {
          outcome.ended = true;
          return null;
        }
        return { ...copy, messages: state.messages, views: state.views, maxViews: state.maxViews, lastSeenAt: Math.max(copy.lastSeenAt, state.seenAt) };
      });
      if (outcome.ended) await vault?.delete(bridgeId).catch(() => undefined);
    },
    async enqueue(bridgeId, draft) {
      const outcome = { count: -1 };
      await backend.update(bridgeId, (copy) => {
        const outbox = copy.outbox ?? [];
        if (outbox.length >= MAX_OUTBOX) return copy;
        outcome.count = outbox.length + 1;
        return { ...copy, outbox: [...outbox, draft] };
      });
      if (outcome.count < 0) throw new Error('The outbox is full or there is no copy.');
      return outcome.count;
    },
    async dequeue(bridgeId, draftId) {
      const outcome = { count: 0 };
      await backend.update(bridgeId, (copy) => {
        const outbox = (copy.outbox ?? []).filter((draft) => draft.id !== draftId);
        outcome.count = outbox.length;
        return { ...copy, outbox };
      });
      return outcome.count;
    },
    wipe,
    async list(now = Date.now()) {
      const found: OfflineSummary[] = [];
      for (const bridgeId of await backend.keys()) {
        const copy = await backend.get(bridgeId);
        if (copy === null) continue;
        if (isExpired(copy, now)) {
          await wipe(bridgeId).catch(() => undefined);
          continue;
        }
        found.push({ bridgeId, role: copy.role, expiresAt: copy.expiresAt, waiting: copy.outbox?.length ?? 0 });
      }
      return found.sort((a, b) => a.expiresAt - b.expiresAt);
    },
    async sweep(now = Date.now()) {
      const gone: string[] = [];
      for (const bridgeId of await backend.keys()) {
        const copy = await backend.get(bridgeId);
        if (copy !== null && isExpired(copy, now)) {
          await wipe(bridgeId).catch(() => undefined);
          gone.push(bridgeId);
        }
      }
      return gone;
    },
  };
}
