// SPDX-License-Identifier: AGPL-3.0-only
import { ApiError, badRequest } from '../errors.js';
import type { PushTarget } from '../push.js';
import type { Bridge, ConnectSession, Role, StoredFileMessage, StoredMessage, Upload } from '../types.js';

/**
 * Every change to a stored bridge or connect session, as data. A store applies one operation atomically: the check
 * and the write are one step, so six claims of the last view cannot all succeed (docs/decisions/0006-durable-storage.md).
 * The rules live here once, as pure functions, and both stores run them: `MemoryStore` in one turn of the event
 * loop, `MongoStore` inside a transaction that repeats the operation when it lost the race.
 */

/** The settings an operation needs besides its own data. */
export interface OpEnv {
  readonly now: number;
  readonly maxMessages: number;
  readonly maxOpenUploads: number;
  readonly maxPush: number;
  /** Ciphertext of texts one bridge may hold (bodies only). */
  readonly maxBridgeTextBytes: number;
}

/** What an operation leaves behind besides the new bridge: bytes charged, and prefixes in the blob store to delete. */
export interface BridgeOutcome {
  readonly bridge: Bridge;
  /** Bytes added to (or, negative, taken off) the ciphertext this bridge holds. */
  readonly bytesDelta: number;
  /** Bytes of text ciphertext added to (or taken off) the record store or the process. */
  readonly textDelta: number;
  /** Blob prefixes the operation freed; the store records them so a failed delete is retried by the sweep. */
  readonly trash: readonly string[];
  /** Uploads that began or ended with the operation, for the store's expiry index. */
  readonly uploadsOpened: readonly Upload[];
  readonly uploadsClosed: readonly string[];
  readonly message?: StoredMessage;
  readonly upload?: Upload;
  /** Bytes the replaced chunk had (recordChunk). */
  readonly replaced?: number;
}

export type BridgeOp =
  | { readonly type: 'spendView'; readonly claimHash: string }
  | { readonly type: 'undoSpend'; readonly claimHash: string }
  | { readonly type: 'addText'; readonly message: StoredMessage & { kind: 'text' } }
  | { readonly type: 'addFile'; readonly id: string; readonly header: string; readonly from: Role; readonly createdAt: string; readonly uploadId: string }
  | { readonly type: 'removeMessage'; readonly messageId: string }
  | { readonly type: 'announceUpload'; readonly upload: Upload }
  | { readonly type: 'recordChunk'; readonly uploadId: string; readonly from: Role; readonly index: number; readonly length: number }
  | { readonly type: 'clearChunk'; readonly uploadId: string; readonly index: number }
  | { readonly type: 'dropUpload'; readonly uploadId: string }
  | { readonly type: 'subscribePush'; readonly role: Role; readonly target: PushTarget };

/** Where the chunks of a bridge's finished files, and of its uploads in progress, live in the blob store. */
export const bridgePrefix = (bridgeId: string): string => `bridges/${bridgeId}/`;
export const filePrefix = (bridgeId: string, messageId: string): string => `bridges/${bridgeId}/files/${messageId}/`;
export const uploadPrefix = (bridgeId: string, uploadId: string): string => `bridges/${bridgeId}/uploads/${uploadId}/`;
export const fileChunkKey = (bridgeId: string, messageId: string, index: number): string => `${filePrefix(bridgeId, messageId)}${String(index)}`;
export const uploadChunkKey = (bridgeId: string, uploadId: string, index: number): string => `${uploadPrefix(bridgeId, uploadId)}${String(index)}`;

/** Prefix of the objects a finished file still holds: the upload's path when `blobId` is set, else the legacy `files/` path. */
export function fileBlobPrefix(bridgeId: string, message: StoredFileMessage): string {
  return message.blobId !== undefined ? uploadPrefix(bridgeId, message.blobId) : filePrefix(bridgeId, message.id);
}

export const partsBytes = (upload: Upload): number => Object.values(upload.parts).reduce((sum, length) => sum + length, 0);

export const messageBytes = (message: StoredMessage): number => (message.kind === 'text' ? message.bodyBytes : message.size);

export const bridgeTextBytes = (bridge: Bridge): number =>
  bridge.messages.reduce((sum, message) => sum + (message.kind === 'text' ? message.bodyBytes : 0), 0);

/** Ciphertext bytes a bridge holds, counted from its content: what `Bridge.bytes` must always equal. */
export function storedBytes(bridge: Bridge): number {
  let bytes = 0;
  for (const message of bridge.messages) bytes += messageBytes(message);
  for (const upload of bridge.uploads) bytes += partsBytes(upload);
  return bytes;
}

function out(bridge: Bridge, bytesDelta: number, extra: Partial<BridgeOutcome> = {}): BridgeOutcome {
  return { bridge: { ...bridge, bytes: bridge.bytes + bytesDelta }, bytesDelta, textDelta: 0, trash: [], uploadsOpened: [], uploadsClosed: [], ...extra };
}

function uploadOf(bridge: Bridge, uploadId: string): Upload | undefined {
  return bridge.uploads.find((upload) => upload.id === uploadId);
}

const withoutUpload = (bridge: Bridge, uploadId: string): readonly Upload[] => bridge.uploads.filter((upload) => upload.id !== uploadId);

/** Applies one operation to a bridge snapshot; throws the API error the rule gives, and changes nothing then. */
export function applyBridgeOp(bridge: Bridge, op: BridgeOp, env: OpEnv): BridgeOutcome {
  switch (op.type) {
    case 'spendView': {
      if (bridge.expiresAtMs <= env.now) throw new ApiError('expired', 'This bridge has passed its time-to-live.');
      if (bridge.views >= bridge.maxViews) throw new ApiError('view_limit', 'All available views for this bridge have been used.');
      return out({ ...bridge, views: bridge.views + 1, claimTokenHashes: [...bridge.claimTokenHashes, op.claimHash] }, 0);
    }
    case 'undoSpend': {
      if (!bridge.claimTokenHashes.includes(op.claimHash)) return out(bridge, 0);
      return out(
        {
          ...bridge,
          views: bridge.views > 0 ? bridge.views - 1 : 0,
          claimTokenHashes: bridge.claimTokenHashes.filter((hash) => hash !== op.claimHash),
        },
        0,
      );
    }
    case 'addText': {
      if (bridge.messages.length >= env.maxMessages) throw new ApiError('storage_full', 'This bridge holds as many messages as it can. Delete some or start a new bridge.');
      if (bridge.messages.some((m) => m.id === op.message.id)) throw new ApiError('conflict', 'A message with this id exists already.');
      const bodyBytes = op.message.bodyBytes;
      if (bridgeTextBytes(bridge) + bodyBytes > env.maxBridgeTextBytes) throw new ApiError('storage_full', 'This bridge holds as much text as it can. Delete some or start a new bridge.');
      const message: StoredMessage = { ...op.message, bodyBytes, body: op.message.body };
      return out({ ...bridge, messages: [...bridge.messages, message] }, bodyBytes, { message, textDelta: bodyBytes });
    }
    case 'addFile': {
      if (bridge.messages.length >= env.maxMessages) throw new ApiError('storage_full', 'This bridge holds as many messages as it can. Delete some or start a new bridge.');
      if (bridge.messages.some((m) => m.id === op.id)) throw new ApiError('conflict', 'A message with this id exists already.');
      const upload = uploadOf(bridge, op.uploadId);
      if (upload?.from !== op.from) throw badRequest('upload must name an upload of this bridge');
      const arrived = Object.keys(upload.parts).length;
      if (arrived !== upload.chunkCount || partsBytes(upload) !== upload.size) throw badRequest('the upload is not complete yet');
      // chunks stay under uploads/{uploadId}/; the message names that upload as blobId
      const message: StoredFileMessage = {
        id: op.id,
        createdAt: op.createdAt,
        from: op.from,
        kind: 'file',
        header: op.header,
        chunks: upload.chunkCount,
        size: upload.size,
        blobId: upload.id,
      };
      return out({ ...bridge, messages: [...bridge.messages, message], uploads: withoutUpload(bridge, upload.id) }, 0, {
        message,
        upload,
        uploadsClosed: [upload.id],
      });
    }
    case 'removeMessage': {
      const removed = bridge.messages.find((m) => m.id === op.messageId);
      if (!removed) throw new ApiError('not_found', 'This message does not exist.');
      return out({ ...bridge, messages: bridge.messages.filter((m) => m.id !== op.messageId) }, -messageBytes(removed), {
        message: removed,
        textDelta: removed.kind === 'text' ? -removed.bodyBytes : 0,
        trash: removed.kind === 'file' ? [fileBlobPrefix(bridge.id, removed)] : [],
      });
    }
    case 'announceUpload': {
      if (bridge.uploads.filter((open) => open.from === op.upload.from).length >= env.maxOpenUploads) throw new ApiError('rate_limited', 'Too many uploads in progress. Finish one first.');
      return out({ ...bridge, uploads: [...bridge.uploads, op.upload] }, 0, { upload: op.upload, uploadsOpened: [op.upload] });
    }
    case 'recordChunk': {
      const upload = uploadOf(bridge, op.uploadId);
      if (upload?.from !== op.from) throw new ApiError('not_found', 'This upload does not exist or has expired.');
      const key = String(op.index);
      const replaced = upload.parts[key] ?? 0;
      const others = partsBytes(upload) - replaced;
      if (others + op.length > upload.size) throw new ApiError('payload_too_large', 'The chunks are larger than the announced size.');
      const next: Upload = { ...upload, parts: { ...upload.parts, [key]: op.length } };
      return out({ ...bridge, uploads: bridge.uploads.map((open) => (open.id === upload.id ? next : open)) }, op.length - replaced, { replaced, upload: next });
    }
    case 'clearChunk': {
      const upload = uploadOf(bridge, op.uploadId);
      const key = String(op.index);
      const dropped = upload?.parts[key];
      if (!upload || dropped === undefined) return out(bridge, 0);
      const rest = Object.fromEntries(Object.entries(upload.parts).filter(([index]) => index !== key));
      const next: Upload = { ...upload, parts: rest };
      return out({ ...bridge, uploads: bridge.uploads.map((open) => (open.id === upload.id ? next : open)) }, -dropped);
    }
    case 'dropUpload': {
      const upload = uploadOf(bridge, op.uploadId);
      if (!upload) return out(bridge, 0);
      return out({ ...bridge, uploads: withoutUpload(bridge, upload.id) }, -partsBytes(upload), { trash: [uploadPrefix(bridge.id, upload.id)], uploadsClosed: [upload.id] });
    }
    case 'subscribePush': {
      const known = bridge.push.some((sub) => sub.target.token === op.target.token);
      if (!known && bridge.push.length >= env.maxPush) throw new ApiError('rate_limited', 'Too many devices follow this bridge.');
      const entry = { role: op.role, target: op.target };
      return out({ ...bridge, push: known ? bridge.push.map((sub) => (sub.target.token === op.target.token ? entry : sub)) : [...bridge.push, entry] }, 0);
    }
    default: {
      const _exhaustive: never = op;
      throw new Error(`unknown bridge operation: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

/** Changes to a connect session. */
export type SessionOp =
  | { readonly type: 'join'; readonly pollTokenHash: string }
  | { readonly type: 'offerKey'; readonly guestPublicKey: string; readonly guestDevice: string; readonly sameNetwork: boolean }
  | { readonly type: 'reveal'; readonly ownerPublicKey: string }
  | { readonly type: 'beginComplete' }
  | { readonly type: 'finishComplete'; readonly claimToken: string; readonly wrappedKey: string }
  | { readonly type: 'abortComplete' };

export interface SessionOutcome {
  readonly session: ConnectSession;
  /** The code stops being findable: a device has typed it. */
  readonly codeTaken: boolean;
}

/** Applies one operation to a connect session snapshot; throws the API error the rule gives. */
export function applySessionOp(session: ConnectSession, op: SessionOp): SessionOutcome {
  switch (op.type) {
    case 'join': {
      // a code is typed once; whoever comes second finds nothing (the service answers it as a wrong guess)
      if (session.pollTokenHash !== undefined || session.status !== 'waiting') throw new ApiError('code_invalid', 'That code did not work.');
      return { session: { ...session, pollTokenHash: op.pollTokenHash }, codeTaken: true };
    }
    case 'offerKey': {
      if (session.guestPublicKey !== undefined) throw new ApiError('conflict', 'This device already sent its key.');
      return { session: { ...session, guestPublicKey: op.guestPublicKey, guestDevice: op.guestDevice, sameNetwork: op.sameNetwork }, codeTaken: false };
    }
    case 'reveal': {
      if (session.guestPublicKey === undefined) throw badRequest('No device has joined this session yet.');
      if (session.status !== 'waiting') throw new ApiError('conflict', 'The key for this session was already shown.');
      return { session: { ...session, ownerPublicKey: op.ownerPublicKey, status: 'revealed' }, codeTaken: false };
    }
    case 'beginComplete': {
      if (session.status === 'ready' || session.status === 'completing') throw new ApiError('conflict', 'The key for this session was already handed over.');
      if (session.guestPublicKey === undefined || session.status !== 'revealed') throw badRequest('Show the key to the joined device first.');
      return { session: { ...session, status: 'completing' }, codeTaken: false };
    }
    case 'finishComplete': {
      if (session.status !== 'completing') throw new ApiError('conflict', 'The key for this session was already handed over.');
      return { session: { ...session, status: 'ready', claimToken: op.claimToken, wrappedKey: op.wrappedKey }, codeTaken: false };
    }
    case 'abortComplete': {
      return { session: session.status === 'completing' ? { ...session, status: 'revealed' } : session, codeTaken: false };
    }
    default: {
      const _exhaustive: never = op;
      throw new Error(`unknown session operation: ${JSON.stringify(_exhaustive)}`);
    }
  }
}
