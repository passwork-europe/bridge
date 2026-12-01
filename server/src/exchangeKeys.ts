// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The shapes of what the two devices swap through the server in a hybrid key exchange (see docs/post-quantum.md).
 * The server never reads the cryptography, but it refuses anything that cannot be a real value, so a client bug or an
 * abuser cannot park kilobytes of arbitrary text in a session or an offer.
 *
 *   owner public key  = version ‖ suite ‖ uncompressed P-256 point (0x04 ‖ 64 bytes)                  67 bytes
 *   guest public key  = version ‖ suite ‖ uncompressed P-256 point ‖ ML-KEM-768 encapsulation key  1 251 bytes
 *   wrapped key       = version ‖ suite ‖ ML-KEM-768 ciphertext ‖ IV ‖ AES-256-GCM output          1 150 bytes
 *
 * docs/format.md §7 is the written form; `web/test/labels.test.ts` compares these numbers with `web/src/crypto/labels.ts`.
 */

import { createHash } from 'node:crypto';

export const OWNER_KEY_BYTES = 67;
export const GUEST_KEY_BYTES = 1251;
export const WRAPPED_KEY_BYTES = 1150;

/** base64url text lengths for those byte lengths, without padding. */
export const OWNER_KEY_CHARS = 90;
export const GUEST_KEY_CHARS = 1668;
export const WRAPPED_KEY_CHARS = 1534;
export const KEY_COMMITMENT_CHARS = 43;

const BASE64URL = /^[A-Za-z0-9_-]+$/;
export const EXCHANGE_VERSION = 3;
export const EXCHANGE_SUITE = 1;

/** The bytes of a canonical base64url string of exactly `bytes` bytes, or null. */
function canonicalBytes(value: unknown, bytes: number): Buffer | null {
  if (typeof value !== 'string' || !BASE64URL.test(value)) return null;
  const raw = Buffer.from(value, 'base64url');
  return raw.length === bytes && raw.toString('base64url') === value ? raw : null;
}

function isPublicKey(value: unknown, bytes: number): value is string {
  const raw = canonicalBytes(value, bytes);
  // the version and suite bytes, then the tag of an uncompressed point
  return raw !== null && raw[0] === EXCHANGE_VERSION && raw[1] === EXCHANGE_SUITE && raw[2] === 4;
}

export function isOwnerPublicKey(value: unknown): value is string {
  return isPublicKey(value, OWNER_KEY_BYTES);
}

export function isGuestPublicKey(value: unknown): value is string {
  return isPublicKey(value, GUEST_KEY_BYTES);
}

/**
 * What the owner publishes before it shows its key: SHA-256 over a label, a zero byte and the owner public key
 * (32 bytes, 43 base64url characters). The key itself follows only after the other device has answered, so a server
 * cannot pick a key to suit the emoji (see docs/api.md, Nearby and Connect codes). One label per flow, so a
 * commitment made for one cannot be passed off in the other.
 */
export const NEARBY_COMMIT_LABEL = 'passwork-bridge/nearby/commit/v2';
export const CONNECT_COMMIT_LABEL = 'passwork-bridge/connect/commit/v2';

export function isKeyCommitment(value: unknown): value is string {
  return canonicalBytes(value, 32) !== null;
}

/** The commitment to an owner public key (already checked with `isOwnerPublicKey`) under a flow's label. */
export function keyCommitment(label: string, ownerPublicKey: string): string {
  return createHash('sha256').update(label).update(Buffer.from([0])).update(Buffer.from(ownerPublicKey, 'base64url')).digest('base64url');
}

export function isWrappedKey(value: unknown): value is string {
  const raw = canonicalBytes(value, WRAPPED_KEY_BYTES);
  return raw !== null && raw[0] === EXCHANGE_VERSION && raw[1] === EXCHANGE_SUITE;
}
