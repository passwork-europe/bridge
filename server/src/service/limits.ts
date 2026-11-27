// SPDX-License-Identifier: AGPL-3.0-only

/** Messages (texts and files) one bridge holds at most. */
export const MAX_MESSAGES_PER_BRIDGE = 1000;
/** At most this many unfinished uploads per side of a bridge, so a stalled sender cannot pile them up. */
export const MAX_OPEN_UPLOADS = 4;
/** At most this many devices may ask to be notified about one bridge. */
export const MAX_PUSH_PER_BRIDGE = 8;
