// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The one public door of the client's cryptography. Everything that seals, opens, derives, hashes or draws random
 * bytes for a secret lives in this folder; the rest of the app imports from `@/crypto` and nothing deeper (ESLint
 * enforces both, ADR 0004). Formats and labels: `labels.ts` and docs/format.md.
 */
export { fromBase64Url, toBase64Url } from './base64url';
export { openDraft, sealDraft } from './drafts';
export { generateBridgeKey, importBridgeKey } from './bridgeKey';
export type { MessageBinding, Position } from './envelope';
export { discardGuestKey, generateGuestKey, generateOwnerKey, unwrapBridgeKey, wrapBridgeKey, type ExchangeContext, type GuestKey, type OwnerKey } from './exchange';
export { ChunkSealer, newFileNonce, openChunk } from './fileChunks';
export { CHUNK_OVERHEAD, CONNECT_CODE_ALPHABET, KEM_CIPHERTEXT_BYTES, KEM_PUBLIC_KEY_BYTES, SAS_COUNT, type ExchangeFlow } from './labels';
export { decryptDeletion, decryptFileHeader, decryptText, encryptDeletion, encryptFileHeader, encryptText, peekMessage, sanitizeFileName, verifyMessage, type FileHeader, type VerifiedMessage } from './messages';
export { commitOwnerKey, sasIndexes } from './pairing';
export { DecryptError, isCryptoAvailable, UnsupportedVersionError } from './primitives';
export { isConnectCode, randomConnectCode, randomId } from './random';
export { checkSequence, releasePosition, reservePosition, type SequenceEntry, type SequenceProblem, type SequenceReport } from './sequence';
