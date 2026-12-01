// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a page says it runs on (“iPhone · Safari”), made safe to show to the other side: letters, digits, spaces and a
 * few marks, 40 characters at most. Null when nothing is left, so each caller picks its own words for “unknown”.
 */
export function deviceLabel(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const text = raw
    .replace(/[^\p{L}\p{N} ·.\-()]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
  return text.length > 0 ? text : null;
}
