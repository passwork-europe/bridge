// SPDX-License-Identifier: AGPL-3.0-only
/** Parameters, query strings and bodies of the routes, as the JSON schemas next to them describe them. */

export interface BridgeParams {
  id: string;
}

export interface MessageParams extends BridgeParams {
  messageId: string;
}

export interface SessionParams extends BridgeParams {
  sessionId: string;
}

export interface CreateBridgeBody {
  ttlSeconds: number;
  maxViews: number;
  mode?: 'secret' | 'chat';
}

export interface MessageBody {
  id: string;
  kind: 'text' | 'file';
  header?: string;
  body?: string;
  upload?: string;
}

export interface UploadBody {
  chunks: number;
  size: number;
}

export interface UploadParams extends BridgeParams {
  uploadId: string;
  index: string;
}

export interface ChunkParams extends MessageParams {
  index: string;
}

export interface ConnectCodeBody {
  ownerKeyHash: string;
}

export interface JoinBody {
  code: string;
}

export interface GuestKeyBody {
  device?: string;
  publicKey: string;
}

export interface CompleteBody {
  wrappedKey: string;
}

export interface PushBody {
  token: string;
  env: 'sandbox' | 'production';
}

export interface EventsQuery {
  device?: string;
}

export interface NearbyQuery {
  device?: string;
  name?: string;
}

export interface OfferParams {
  offerId: string;
}

export interface OfferBody {
  to: string;
  bridgeId: string;
  ownerToken: string;
  ownerKeyHash: string;
}

export interface RevealBody {
  ownerPublicKey: string;
}

export interface AnswerBody {
  guestPublicKey: string;
}

export interface DeliverBody {
  ownerToken: string;
  wrappedKey: string;
}
