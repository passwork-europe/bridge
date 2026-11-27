// SPDX-License-Identifier: AGPL-3.0-only
import type { BridgeMode, FileMessage as PublicFileMessage, Message as PublicMessage, Role, TextMessage as PublicTextMessage } from '@passwork-bridge/shared';
import type { PushTarget } from './push.js';

/**
 * Domain types shared by the store, the HTTP layer and the tests.
 *
 * The server is zero-knowledge: it only ever sees ciphertext. Every `header`
 * and `body` below is an opaque base64url string produced by the client
 * (the envelope of docs/format.md, version 3). The server never receives the key.
 */

export type { BridgeEvent, BridgeMode, BridgePreview, BridgeView, CreatedBridge, PollResult, PresenceSide, Role } from '@passwork-bridge/shared';
export type { PublicFileMessage as FileMessage, PublicMessage as Message, PublicTextMessage as TextMessage };

/**
 * A file on its way in: the client announces the chunk count and the total
 * ciphertext size, sends the chunks in any order, then attaches the upload
 * to a file message. Unfinished uploads are swept after an hour. The record holds no bytes: a chunk is an object
 * in the blob store (docs/decisions/0006-durable-storage.md) and `parts` says which indexes arrived and how long each is.
 */
export interface Upload {
  readonly id: string;
  readonly createdAtMs: number;
  readonly from: Role;
  readonly chunkCount: number;
  /** Declared ciphertext bytes; the chunks must add up to exactly this. */
  readonly size: number;
  /** Chunk index (as text) to its length in bytes, for the chunks that have arrived. */
  readonly parts: Readonly<Record<string, number>>;
}

/**
 * A text as the store keeps it. `body` is present when the store has hydrated it for a response; a light read for
 * auth leaves it empty and keeps `bodyBytes` so the byte tally still works without loading every ciphertext.
 */
export interface StoredTextMessage {
  readonly id: string;
  readonly createdAt: string;
  readonly from: Role;
  readonly kind: 'text';
  readonly body: string;
  readonly bodyBytes: number;
}

/**
 * A file as the store keeps it. `blobId` is the upload id whose chunks hold the bytes (`uploads/{blobId}/`); absent
 * on a record written before that layout, which still lives under `files/{id}/`. Never sent to a client.
 */
export interface StoredFileMessage {
  readonly id: string;
  readonly createdAt: string;
  readonly from: Role;
  readonly kind: 'file';
  readonly header: string;
  readonly chunks: number;
  readonly size: number;
  readonly blobId?: string;
}

export type StoredMessage = StoredTextMessage | StoredFileMessage;

/**
 * A bridge as the store keeps it: plain data, no bytes of any file. Every change goes through a store operation
 * (`BridgeOp`, storage/ops.ts); a value read from the store is a snapshot and is never edited.
 */
export interface Bridge {
  readonly id: string;
  readonly createdAtMs: number;
  readonly expiresAtMs: number;
  readonly maxViews: number;
  readonly mode: BridgeMode;
  /** How many guest claims have been made so far. */
  readonly views: number;
  readonly ownerTokenHash: string;
  readonly claimTokenHashes: readonly string[];
  readonly messages: readonly StoredMessage[];
  /** File uploads in progress. */
  readonly uploads: readonly Upload[];
  /** The native apps to notify about this bridge (see push.ts); gone with the bridge. */
  readonly push: readonly PushSubscription[];
  /** Ciphertext bytes this bridge holds: text bodies, stored files and the chunks of uploads that have arrived. */
  readonly bytes: number;
}

/** The public message shape: no `blobId`, and a text always carries its body. */
export function publicMessage(message: StoredMessage): PublicMessage {
  if (message.kind === 'text') return { id: message.id, createdAt: message.createdAt, from: message.from, kind: 'text', body: message.body };
  return { id: message.id, createdAt: message.createdAt, from: message.from, kind: 'file', header: message.header, chunks: message.chunks, size: message.size };
}

/** A device that asked to hear about a bridge: which side it is on, and where to reach it. */
export interface PushSubscription {
  readonly role: Role;
  readonly target: PushTarget;
}

type ConnectStatus = 'waiting' | 'revealed' | 'completing' | 'ready';

/**
 * A connect session links a second device to a bridge by a short code (docs/api.md, “Pairing a second device”). The owner
 * publishes a commitment to its public key with the code and shows the key itself only once a device has typed the
 * code; the bridge key travels wrapped for the joining device's key. The server relays keys and the wrapped key.
 */
export interface ConnectSession {
  readonly id: string;
  readonly bridgeId: string;
  readonly code: string;
  readonly createdAtMs: number;
  readonly codeExpiresAtMs: number;
  /** SHA-256 commitment to the owner's public key, published with the code. */
  readonly ownerKeyHash: string;
  /** The network the owner asked for the code from (hashed, see `roomOf`), to tell the owner whether the joining device is on it too. */
  readonly ownerRoom: string;
  readonly status: ConnectStatus;
  /** The owner's key, once it has been shown and matched the commitment. */
  readonly ownerPublicKey?: string;
  readonly guestPublicKey?: string;
  /** What the joining device calls itself (“iPhone · Safari”), for the owner's confirmation. */
  readonly guestDevice?: string;
  /** Whether the joining device came from the owner's network. */
  readonly sameNetwork?: boolean;
  readonly wrappedKey?: string;
  /** Token the guest polls with; hashed. */
  readonly pollTokenHash?: string;
  /** Claim token issued to the guest once the owner wrapped the key. */
  readonly claimToken?: string;
}
