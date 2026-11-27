// SPDX-License-Identifier: AGPL-3.0-only
import type { OfflineCopy } from './types';

/**
 * Whether a copy has outlived its chat. The larger of the device's clock and the newest time it has been online counts, so
 * putting the clock back does not keep a copy alive past a time it has already been online at (CHAT-OF-06).
 */
export function isExpired(copy: Pick<OfflineCopy, 'expiresAt' | 'lastSeenAt'>, now: number): boolean {
  return Math.max(now, copy.lastSeenAt) >= copy.expiresAt;
}
