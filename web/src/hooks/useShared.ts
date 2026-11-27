// SPDX-License-Identifier: AGPL-3.0-only
import { useCallback, useEffect, useState } from 'react';

import { transport } from '@/api/transport';
import { ApiError } from '@/api/types';
import { forgetMadeChat, madeChats } from '@/lib/chatList';
import { SHARED_CHANGED, emitSharedChanged, forgetMadeLink, madeLinks, type LinkKind } from '@/lib/linkList';
import { getOwnerToken, setOwnerToken } from '@/lib/storage';

/** One row of the list of what this device shared: a link that still works, or a chat that is still open. */
export interface SharedItem {
  readonly bridgeId: string;
  readonly kind: LinkKind | 'chat';
  readonly expiresAt: number;
  /** Links only: views not yet spent, when the server has been asked and answered; else null. */
  readonly viewsLeft: number | null;
  /** Links only: how many views the link was given. */
  readonly maxViews: number;
}

function snapshot(now: number): readonly SharedItem[] {
  const links = madeLinks(now).map((link): SharedItem => ({ bridgeId: link.bridgeId, kind: link.kind, expiresAt: link.expiresAt, viewsLeft: null, maxViews: link.maxViews }));
  const chats = madeChats(now).map((chat): SharedItem => ({ bridgeId: chat.bridgeId, kind: 'chat', expiresAt: chat.expiresAt, viewsLeft: null, maxViews: 0 }));
  return [...links, ...chats];
}

/** How many links and chats this device has made that are still alive; drawn again when that changes and as time runs out. */
export function useSharedCount(): number {
  const [count, setCount] = useState(() => snapshot(Date.now()).length);
  useEffect(() => {
    const update = (): void => {
      setCount(snapshot(Date.now()).length);
    };
    update();
    window.addEventListener(SHARED_CHANGED, update);
    window.addEventListener('storage', update);
    const timer = window.setInterval(update, 15_000);
    return () => {
      window.removeEventListener(SHARED_CHANGED, update);
      window.removeEventListener('storage', update);
      window.clearInterval(timer);
    };
  }, []);
  return count;
}

export interface SharedApi {
  readonly items: readonly SharedItem[];
  /** The current time, ticking every second, for the countdowns. */
  readonly now: number;
  /** Takes the access back: deletes the bridge on the server, then forgets it here. Rejects when the server could not be reached. */
  readonly revoke: (item: SharedItem) => Promise<void>;
}

/** A server that says the bridge is not there (deleted, over, opened for the last time) ends the row; anything else keeps it. */
function isGone(error: unknown): boolean {
  return error instanceof ApiError && (error.code === 'not_found' || error.code === 'expired' || error.status === 404 || error.status === 410);
}

/** A chat whose devices have all joined is still open: the preview refuses it with `view_limit`, and its row must stay (SHARED-LIST-06). */
function isFull(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'view_limit';
}

/**
 * What this device shared and is still alive (docs/specs/shared.md). The list comes from this device; the server is asked once per
 * row for what changed (links opened for the last time or deleted somewhere else leave the list; the views left are filled in).
 * Asking spends nothing and tells the server nothing it did not know.
 */
export function useShared(): SharedApi {
  const [now, setNow] = useState(() => Date.now());
  const [items, setItems] = useState<readonly SharedItem[]>(() => snapshot(Date.now()));
  const [left, setLeft] = useState<Readonly<Record<string, number>>>({});

  useEffect(() => {
    const update = (): void => {
      setItems(snapshot(Date.now()));
    };
    window.addEventListener(SHARED_CHANGED, update);
    const timer = window.setInterval(() => {
      setNow(Date.now());
      update();
    }, 1000);
    return () => {
      window.removeEventListener(SHARED_CHANGED, update);
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    let alive = true;
    for (const item of snapshot(Date.now())) {
      transport.preview(item.bridgeId).then(
        (preview) => {
          if (!alive) return;
          if (item.kind !== 'chat' && preview.views >= preview.maxViews) {
            forgetMadeLink(item.bridgeId);
            return;
          }
          if (item.kind !== 'chat') setLeft((all) => ({ ...all, [item.bridgeId]: preview.maxViews - preview.views }));
        },
        (error: unknown) => {
          if (!alive || !isGone(error)) return;
          if (item.kind === 'chat') {
            if (isFull(error)) return;
            forgetMadeChat(item.bridgeId);
            emitSharedChanged();
          } else {
            forgetMadeLink(item.bridgeId);
          }
        },
      );
    }
    return () => {
      alive = false;
    };
  }, []);

  const revoke = useCallback(async (item: SharedItem): Promise<void> => {
    const token = getOwnerToken(item.bridgeId);
    if (token !== null) {
      try {
        await transport.deleteBridge(item.bridgeId, token);
      } catch (error) {
        if (!isGone(error)) throw error;
      }
    }
    setOwnerToken(item.bridgeId, null);
    if (item.kind === 'chat') forgetMadeChat(item.bridgeId);
    else forgetMadeLink(item.bridgeId);
    emitSharedChanged();
  }, []);

  return { items: items.map((item) => ({ ...item, viewsLeft: left[item.bridgeId] ?? null })), now, revoke };
}
