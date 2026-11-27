/**
 * The Bridge API contract: the shapes that cross the wire between the server
 * and the web client. Both sides import these, so they cannot drift apart.
 *
 * The server is zero-knowledge: it only ever sees ciphertext. Every `header`
 * and `body` below is an opaque base64url string produced by the client
 * (the envelope of docs/format.md, version 3). The server never receives the key.
 */

export type Role = 'owner' | 'guest';

/**
 * The codes of an error answer, `{ "error": code, "message": text }`. They are stable and part of the public contract
 * (docs/api.md); each side keeps an exhaustive `Record<ErrorCode, …>`, so a code added here fails to compile until both
 * the server (its HTTP status) and the client (its handling) know it.
 */
export type ErrorCode =
  | 'bad_request'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'expired'
  | 'view_limit'
  | 'payload_too_large'
  | 'code_invalid'
  | 'rate_limited'
  | 'conflict'
  | 'nearby_full'
  | 'storage_full';

/**
 * `secret`: one-way — the owner shares one or more items, guests can only read.
 * `chat`: both sides can post, used to receive something on this device or to talk.
 */
export type BridgeMode = 'secret' | 'chat';

interface MessageBase {
  /** Chosen by the sender (22 base64url characters, 128 random bits) and part of the ciphertext's additional data. */
  readonly id: string;
  readonly createdAt: string;
  readonly from: Role;
}

/** A short encrypted text, stored inline. */
export interface TextMessage extends MessageBase {
  readonly kind: 'text';
  /** Encrypted payload. */
  readonly body: string;
}

/**
 * An encrypted file. Its bytes are stored as chunks and fetched one by one,
 * so a 100 MB file never travels as one JSON string.
 */
export interface FileMessage extends MessageBase {
  readonly kind: 'file';
  /** Encrypted metadata: file name, MIME type, byte size, chunk layout. */
  readonly header: string;
  /** Number of encrypted chunks. */
  readonly chunks: number;
  /** Total ciphertext bytes over all chunks. */
  readonly size: number;
}

export type Message = TextMessage | FileMessage;

export interface BridgeView {
  readonly id: string;
  readonly createdAt: string;
  readonly expiresAt: string;
  readonly maxViews: number;
  readonly mode: BridgeMode;
  readonly views: number;
  readonly role: Role;
  readonly messages: readonly Message[];
}

/**
 * What anyone holding the link may learn before opening it (`GET /bridges/:id/preview`): the kind of bridge and of
 * its items, when it expires, how many views are left. No ciphertext, no names, no sizes; asking spends nothing.
 */
export interface BridgePreview {
  readonly mode: BridgeMode;
  readonly expiresAt: string;
  readonly maxViews: number;
  readonly views: number;
  /** There is at least one text item. */
  readonly hasText: boolean;
  /** There is at least one file item. */
  readonly hasFile: boolean;
}

/** One side of a bridge as the other sees it: whether a page of it is open now, the device it reported, when it last came or went. */
export interface PresenceSide {
  readonly online: boolean;
  readonly device: string | null;
  readonly changedAt: string | null;
}

export type BridgeEvent =
  | { readonly type: 'message'; readonly message: Message }
  | { readonly type: 'message-deleted'; readonly messageId: string }
  | { readonly type: 'views'; readonly views: number; readonly maxViews: number }
  | { readonly type: 'connect-request'; readonly sessionId: string; readonly guestPublicKey: string; readonly device: string; readonly sameNetwork: boolean }
  | { readonly type: 'presence'; readonly owner: PresenceSide; readonly guest: PresenceSide }
  | { readonly type: 'deleted' };

/** A connect code as the owner's device gets it (docs/api.md, “Pairing a second device”). */
export interface ConnectCode {
  readonly sessionId: string;
  readonly code: string;
  readonly expiresAt: string;
}

/** What the device that typed the code gets: the commitment to the owner's key, which the key itself must match when it follows. */
export interface JoinResult {
  readonly sessionId: string;
  readonly pollToken: string;
  readonly ownerKeyHash: string;
}

export type PollResult =
  | { readonly status: 'waiting' }
  | { readonly status: 'revealed'; readonly ownerPublicKey: string }
  | { readonly status: 'ready'; readonly bridgeId: string; readonly ownerPublicKey: string; readonly wrappedKey: string; readonly claimToken: string };

/** What a bridge is made with and what the owner gets back; the owner token is shown once, here. */
export interface CreatedBridge {
  readonly bridgeId: string;
  readonly ownerToken: string;
  readonly createdAt: string;
  readonly expiresAt: string;
  readonly maxViews: number;
  readonly mode: BridgeMode;
}

/** A device on the same network with Bridge open, as Nearby shows it. */
export interface NearbyPeer {
  readonly id: string;
  /** A made-up name such as “Teal Otter”. */
  readonly name: string;
  /** The device type its page reports, such as “iPhone · Safari”. */
  readonly device: string;
}

export type NearbyCloseReason = 'declined' | 'cancelled' | 'expired' | 'gone' | 'view_limit';

/** What a page's Nearby presence hears (docs/api.md, “Nearby”). */
export type NearbyEvent =
  | { readonly type: 'hello'; readonly me: NearbyPeer; readonly token: string }
  | { readonly type: 'peers'; readonly peers: readonly NearbyPeer[] }
  | { readonly type: 'offer'; readonly offerId: string; readonly from: NearbyPeer; readonly ownerKeyHash: string; readonly mode: BridgeMode; readonly expiresAt: string }
  | { readonly type: 'answer'; readonly offerId: string; readonly guestPublicKey: string }
  | { readonly type: 'reveal'; readonly offerId: string; readonly ownerPublicKey: string }
  | { readonly type: 'accepted'; readonly offerId: string }
  | { readonly type: 'ready'; readonly offerId: string; readonly bridgeId: string; readonly wrappedKey: string; readonly claimToken: string }
  | { readonly type: 'closed'; readonly offerId: string; readonly reason: NearbyCloseReason }
  | { readonly type: 'full'; readonly message: string };

/** The body of an offer: a commitment to the owner's public key, which the key itself must match when it follows. */
export interface NearbyOfferInput {
  readonly to: string;
  readonly bridgeId: string;
  readonly ownerToken: string;
  readonly ownerKeyHash: string;
}
