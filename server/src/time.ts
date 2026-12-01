// SPDX-License-Identifier: AGPL-3.0-only
/** Milliseconds since the epoch. The domain keeps times as numbers; ISO text is made at the edge, for the wire (`isoOf`). */
export type Clock = () => number;

export function isoOf(epochMs: number): string {
  return new Date(epochMs).toISOString();
}
