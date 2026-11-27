// SPDX-License-Identifier: AGPL-3.0-only
import type { BridgeEvent } from './types.js';

export type Listener = (event: BridgeEvent) => void;

/** In-process fan-out of bridge events to open SSE streams. */
export class EventHub {
  private readonly listeners = new Map<string, Set<Listener>>();

  subscribe(bridgeId: string, listener: Listener): () => void {
    let set = this.listeners.get(bridgeId);
    if (!set) {
      set = new Set();
      this.listeners.set(bridgeId, set);
    }
    set.add(listener);
    return () => {
      const current = this.listeners.get(bridgeId);
      if (!current) return;
      current.delete(listener);
      if (current.size === 0) this.listeners.delete(bridgeId);
    };
  }

  publish(bridgeId: string, event: BridgeEvent): void {
    const set = this.listeners.get(bridgeId);
    if (!set) return;
    for (const listener of set) listener(event);
  }

  listenerCount(bridgeId: string): number {
    return this.listeners.get(bridgeId)?.size ?? 0;
  }
}
