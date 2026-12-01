// SPDX-License-Identifier: AGPL-3.0-only
import type { Config } from '../config.js';
import type { EventHub } from '../events.js';
import type { Presence } from '../presence.js';
import type { BlobStore } from '../storage/blobs.js';
import type { BridgeStore, OpEnv } from '../store.js';
import type { Clock } from '../time.js';
import { MAX_MESSAGES_PER_BRIDGE, MAX_OPEN_UPLOADS, MAX_PUSH_PER_BRIDGE } from './limits.js';

/** What every part of the service works with: the store, the blobs, the settings, the clock and the places events go. */
export interface ServiceContext {
  readonly store: BridgeStore;
  /** Where the chunks of files are. */
  readonly blobs: BlobStore;
  readonly config: Config;
  readonly clock: Clock;
  readonly events: EventHub;
  readonly presence: Presence;
}

/** The settings a store operation needs besides its own data. */
export function opEnv(ctx: ServiceContext): OpEnv {
  return {
    now: ctx.clock(),
    maxMessages: MAX_MESSAGES_PER_BRIDGE,
    maxOpenUploads: MAX_OPEN_UPLOADS,
    maxPush: MAX_PUSH_PER_BRIDGE,
    maxBridgeTextBytes: ctx.config.maxBridgeTextBytes,
  };
}
