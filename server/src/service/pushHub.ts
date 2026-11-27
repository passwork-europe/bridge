// SPDX-License-Identifier: AGPL-3.0-only
import type { PushNote, Pusher, PushTarget } from '../push.js';
import type { Bridge, Role } from '../types.js';
import type { ServiceContext } from './context.js';
import { opEnv } from './context.js';

export { MAX_PUSH_PER_BRIDGE } from './limits.js';
/** A notification about a bridge is worth delivering for this long; later it is stale. */
const PUSH_TTL_SECONDS = 3600;

/** The native apps that follow a bridge, and the notifications to them (see push.ts). */
export class PushHub {
  constructor(private readonly pusher: Pusher) {}

  /** A native app on either side asks to be told when something happens on the bridge. */
  async subscribe(ctx: ServiceContext, bridge: Bridge, role: Role, target: PushTarget): Promise<void> {
    await ctx.store.update(bridge.id, { type: 'subscribePush', role, target }, opEnv(ctx), ctx.config.maxStorageBytes, ctx.config.maxRecordBytes);
  }

  /** Tells the devices on one side; the notification names the bridge, never what is in it. */
  notify(bridge: Bridge, role: Role, text: { title: string; body: string }, event: 'opened' | 'message'): void {
    const note: PushNote = {
      ...text,
      data: { bridgeId: bridge.id, event },
      thread: bridge.id,
      ttlSeconds: PUSH_TTL_SECONDS,
      ...(event === 'message' ? { collapseId: `message-${bridge.id}` } : {}),
    };
    for (const subscription of bridge.push) {
      if (subscription.role === role) this.pusher.send(subscription.target, note);
    }
  }
}
