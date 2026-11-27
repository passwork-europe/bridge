// SPDX-License-Identifier: AGPL-3.0-only
import { ApiError, type NewMessage, type Role } from '@/api/types';
import { openDraft, reservePosition } from '@/crypto';
import type { OfflineStore } from '@/offline';

import { inTurn, sealText } from './outgoing';

const running = new Set<string>();
/** Drafts this page has tried to post and not seen answered: if the first try reached the server, the repeat meets `conflict`. */
const tried = new Set<string>();

export interface FlushInput {
  readonly store: OfflineStore;
  readonly bridgeId: string;
  readonly key: CryptoKey;
  readonly from: Role;
  /** Posts a sealed text; gives its number back and throws when the server does not take it. */
  readonly post: (message: NewMessage) => Promise<void>;
  /** Called with how many drafts wait: at the start, and after each one is posted. */
  readonly onLeft: (left: number) => void;
}

/**
 * Posts what was written offline (CHAT-OF-07): oldest first, one at a time and in turn with everything else the page posts, until
 * the outbox is empty (a draft that was queued meanwhile is posted too). A draft is opened and sealed as a message at this moment,
 * so the device's run has no hole; it keeps its message id, so a repeat meets `conflict`, which means it was delivered. Any other
 * failure stops the run with the rest still waiting. Between drafts the copy is read again: when it is gone, nothing more is posted.
 */
export async function flushOutbox({ store, bridgeId, key, from, post, onLeft }: FlushInput): Promise<void> {
  if (running.has(bridgeId)) return;
  running.add(bridgeId);
  try {
    let copy = await store.load(bridgeId);
    if (copy !== null) onLeft(copy.outbox?.length ?? 0);
    for (let draft = copy?.outbox?.[0]; draft !== undefined; draft = copy?.outbox?.[0]) {
      const text = await openDraft(key, bridgeId, draft.id, draft.sealed);
      const mark = `${bridgeId}:${draft.id}`;
      try {
        await inTurn(bridgeId, async () => {
          await post(await sealText(key, text, { bridgeId, from }, draft.id));
        });
      } catch (cause) {
        if (!(cause instanceof ApiError && cause.code === 'conflict')) {
          tried.add(mark);
          return;
        }
        // delivered by an earlier try of this page, which took this number: the run goes on after it, not into it again
        if (tried.has(mark)) reservePosition(bridgeId);
      }
      tried.delete(mark);
      onLeft(await store.dequeue(bridgeId, draft.id));
      copy = await store.load(bridgeId);
    }
  } catch {
    // an unreadable draft or a failing store: what waits stays, and the next try starts again
  } finally {
    running.delete(bridgeId);
  }
}
