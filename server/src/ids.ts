// SPDX-License-Identifier: AGPL-3.0-only
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

/** URL-safe identifier without padding; 160 bits by default. */
export function randomId(bytes = 20): string {
  return randomBytes(bytes).toString('base64url');
}

/** Bearer tokens are 256-bit random strings. */
export function randomToken(): string {
  return randomBytes(32).toString('base64url');
}

/** Tokens are stored hashed so a leaked store does not leak access. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('base64url');
}

/** Two stored-form hashes compared in constant time. */
export function hashesEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function tokenMatches(token: string, hash: string): boolean {
  return hashesEqual(hashToken(token), hash);
}

/** Letters that are hard to confuse when read aloud or typed from a screen. */
export const CONNECT_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

/** Six letters shown as `ABC-DEF`; stored without the dash. */
export function randomConnectCode(): string {
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += CONNECT_CODE_ALPHABET[randomInt(CONNECT_CODE_ALPHABET.length)] ?? 'A';
  }
  return code;
}

/** Accepts `ABC-DEF`, `abc def` or `ABCDEF`; returns the canonical form or null. */
export function normalizeConnectCode(input: string): string | null {
  const code = input.toUpperCase().replace(/[^A-Z]/g, '');
  if (code.length !== 6) return null;
  for (const ch of code) {
    if (!CONNECT_CODE_ALPHABET.includes(ch)) return null;
  }
  return code;
}

/** A message id is chosen by its sender: 128 random bits as 22 base64url characters. */
export function isMessageId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{22}$/.test(value);
}
