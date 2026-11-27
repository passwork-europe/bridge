// SPDX-License-Identifier: AGPL-3.0-only
import type { MessageBinding } from '@/crypto';
import type { Role } from '@/api/types';

/** What a test message is bound to, unless the test says otherwise. */
export const BRIDGE_ID = 'b'.repeat(27);
export const MESSAGE_ID = 'm'.repeat(22);

export function bind(from: Role, messageId = MESSAGE_ID, bridgeId = BRIDGE_ID): MessageBinding {
  return { bridgeId, messageId, from };
}
