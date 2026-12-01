// SPDX-License-Identifier: AGPL-3.0-only
import { FILE_HEADER_MAX_CHARS } from '../config.js';
import { ApiError, badRequest } from '../errors.js';
import { isMessageId } from '../ids.js';
import { storageFull } from '../store.js';
import type { Bridge, Message, StoredMessage } from '../types.js';
import { publicMessage } from '../types.js';
import type { Auth } from './bridges.js';
import { opEnv, type ServiceContext } from './context.js';
import { MAX_MESSAGES_PER_BRIDGE } from './limits.js';
import type { PushHub } from './pushHub.js';
import { isoOf } from '../time.js';

/** A text carries its ciphertext inline; a file points at a finished upload. */
export interface PostMessageInput {
  readonly id?: string;
  readonly kind: string;
  readonly header?: string;
  readonly body?: string;
  readonly upload?: string;
}

export { MAX_MESSAGES_PER_BRIDGE } from './limits.js';

const BASE64URL = /^[A-Za-z0-9_-]+$/;

export { storageFull };

/** Whether this side may post to the bridge: in `secret` mode only the owner. */
export function assertCanPost(auth: Auth): void {
  if (auth.bridge.mode === 'secret' && auth.role !== 'owner') {
    throw new ApiError('forbidden', 'This bridge is read-only for recipients.');
  }
}

/** Posting and deleting messages. */
export class Messages {
  constructor(
    private readonly ctx: ServiceContext,
    private readonly push: PushHub,
    private readonly clearTrash: () => Promise<void>,
  ) {}

  async post(auth: Auth, input: PostMessageInput): Promise<Message> {
    const { store, config, clock, events } = this.ctx;
    const { bridge, role } = auth;
    assertCanPost(auth);
    if (bridge.messages.length >= MAX_MESSAGES_PER_BRIDGE) throw new ApiError('storage_full', 'This bridge holds as many messages as it can. Delete some or start a new bridge.');
    // The sender chooses the id, since the ciphertext is bound to it; the server only checks that it is well formed and free.
    if (!isMessageId(input.id)) throw badRequest('id must be 22 base64url characters');
    const id = input.id;
    if (bridge.messages.some((m) => m.id === id)) throw new ApiError('conflict', 'A message with this id exists already.');
    const createdAt = isoOf(clock());
    let stored: StoredMessage;
    let updated: Bridge;
    if (input.kind === 'text') {
      const { body } = input;
      if (typeof body !== 'string' || body.length === 0 || !BASE64URL.test(body)) throw badRequest('body must be a non-empty base64url string');
      if (body.length > config.maxBodyBytes) throw new ApiError('payload_too_large', 'Encrypted payload is too large for the server.');
      if (input.header !== undefined || input.upload !== undefined) throw badRequest('a text message has only a body');
      const outcome = await store.update(
        bridge.id,
        { type: 'addText', message: { id, createdAt, from: role, kind: 'text', body, bodyBytes: body.length } },
        opEnv(this.ctx),
        config.maxStorageBytes,
        config.maxRecordBytes,
      );
      ({ bridge: updated } = outcome);
      stored = outcome.message ?? { id, createdAt, from: role, kind: 'text', body, bodyBytes: body.length };
    } else if (input.kind === 'file') {
      const { header, upload: uploadId } = input;
      if (typeof header !== 'string' || !BASE64URL.test(header) || header.length > FILE_HEADER_MAX_CHARS) throw badRequest('a file message needs a short base64url header');
      if (input.body !== undefined) throw badRequest('a file message carries its bytes in an upload, not a body');
      const upload = typeof uploadId === 'string' ? bridge.uploads.find((open) => open.id === uploadId) : undefined;
      if (upload?.from !== role) throw badRequest('upload must name an upload of this bridge');
      if (Object.keys(upload.parts).length !== upload.chunkCount || Object.values(upload.parts).reduce((sum, length) => sum + length, 0) !== upload.size) {
        throw badRequest('the upload is not complete yet');
      }
      // chunks stay under uploads/{uploadId}/; the record names that upload as blobId. No move: a refused record
      // leaves the upload intact, and two posts cannot mix one upload's bytes with another's metadata.
      const outcome = await store.update(bridge.id, { type: 'addFile', id, header, from: role, createdAt, uploadId: upload.id }, opEnv(this.ctx), config.maxStorageBytes, config.maxRecordBytes);
      ({ bridge: updated } = outcome);
      if (outcome.message === undefined) throw new Error('addFile returned no message');
      stored = outcome.message;
    } else {
      throw badRequest('kind must be "text" or "file"');
    }
    const message = publicMessage(stored);
    events.publish(bridge.id, { type: 'message', message });
    this.push.notify(
      updated,
      role === 'owner' ? 'guest' : 'owner',
      { title: message.kind === 'file' ? 'New file' : 'New message', body: bridge.mode === 'chat' ? 'In your secure chat' : 'On the bridge you opened' },
      'message',
    );
    return message;
  }

  async delete(bridge: Bridge, messageId: string): Promise<void> {
    await this.ctx.store.update(bridge.id, { type: 'removeMessage', messageId }, opEnv(this.ctx), this.ctx.config.maxStorageBytes, this.ctx.config.maxRecordBytes);
    await this.ctx.store.awaitDurable();
    this.ctx.events.publish(bridge.id, { type: 'message-deleted', messageId });
    // the objects of a deleted file; a failure here is not the client's: the store has the prefix in its trash and the sweep tries again
    await this.clearTrash().catch(() => undefined);
  }
}
