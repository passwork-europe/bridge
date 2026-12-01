// SPDX-License-Identifier: AGPL-3.0-only
import { BSON, MongoClient, type ClientSession, type Collection, type Db, type Document } from 'mongodb';

import { ApiError } from '../errors.js';
import { SESSION_GRACE_MS, UPLOAD_TTL_MS, storageFull, type BridgeStore, type GetBridgeOptions, type SessionLimits, type SweepScope } from '../store.js';
import type { Bridge, ConnectSession, Role, StoredMessage } from '../types.js';
import { applyBridgeOp, applySessionOp, bridgePrefix, type BridgeOp, type BridgeOutcome, type OpEnv, type SessionOp, type SessionOutcome } from './ops.js';
import { isStorageFull, scrubError } from './unavailable.js';

/**
 * Records in MongoDB. Messages are their own documents so a bridge shell cannot approach the 16 MiB document limit.
 * File bytes are not here (blobs.ts).
 *
 * Every write uses `w: 'majority', j: true`, so a committed answer is still there after MongoDB or Bridge restarts.
 * Reads use the primary. A change runs in one transaction: the check and the write commit together, or not at all.
 *
 * Counters live in `ledger` (one row per bridge) and `meta.usage`. A TTL index deletes a bridge or a session an hour
 * after it is due, later than the sweep, and does not touch the ledger, messages or files. The sweep's repair subtracts
 * a ledger row only when it deletes that row, in short batches (every batch at startup), so a TTL deletion cannot
 * leave the counters wrong or drop a concurrent update. Blob prefixes of a bridge that vanished go to `trash`.
 */

const BACKSTOP_MS = 60 * 60 * 1000;
/** Stay under MongoDB's 16 MiB document limit, including index overhead. */
const DOCUMENT_LIMIT = 12 * 1024 * 1024;
const MAX_ATTEMPTS = 24;
/** Orphan ledger rows read at once, then removed in shorter transactions. */
const REPAIR_BATCH = 100;
const REPAIR_TXN = 40;
/** A 30-second tick repairs at most this many batches. Startup drains every batch. */
const SWEEP_ORPHAN_BATCHES = 2;
const WRITE = { w: 'majority' as const, j: true, wtimeoutMS: 10_000 };

const TXN = {
  readPreference: 'primary' as const,
  readConcern: { level: 'snapshot' as const },
  writeConcern: WRITE,
};

export interface MongoSettings {
  /** No userinfo. A replica set name is added when the URL does not carry one. */
  readonly url: string;
  readonly username: string | undefined;
  readonly password: string | undefined;
  readonly database: string;
  readonly tlsCaFile: string | undefined;
}

type Shell = Omit<Bridge, 'messages'>;

// Type aliases: an interface makes the driver infer `_id` as ObjectId.
/* eslint-disable @typescript-eslint/consistent-type-definitions */
type BridgeDoc = {
  _id: string;
  v: number;
  expiresAtMs: number;
  purgeAt: Date;
  shell: Shell;
  uploadDue: { id: string; at: number }[];
};

type MessageDoc = {
  _id: string;
  bridgeId: string;
  messageId: string;
  ord: number;
  createdAt: string;
  from: Role;
  kind: 'text' | 'file';
  body?: string;
  bodyBytes?: number;
  header?: string;
  chunks?: number;
  size?: number;
  blobId?: string;
};

type SessionDoc = {
  _id: string;
  v: number;
  bridgeId: string;
  code: string;
  codeOpen: boolean;
  codeExpiresAtMs: number;
  graceEndMs: number;
  purgeAt: Date;
  doc: ConnectSession;
};

type LedgerDoc = {
  _id: string;
  bytes: number;
  textBytes: number;
};

type CapDoc = {
  _id: string;
  n: number;
};

type MetaDoc = {
  _id: string;
  value?: string;
  at?: Date;
  bytes?: number;
  textBytes?: number;
  bridgeCount?: number;
  sessionCount?: number;
};
/* eslint-enable @typescript-eslint/consistent-type-definitions */

class CodeTaken extends Error {
  constructor() {
    super('code taken');
    this.name = 'CodeTaken';
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/** Full jitter under a cap that starts at 4 ms, doubles, and stops at 200 ms. */
function retryDelayMs(attempt: number): number {
  const cap = Math.min(200, 4 * 2 ** attempt);
  return Math.floor(Math.random() * cap);
}

function orphanBatches(scope: SweepScope): number {
  switch (scope) {
    case 'startup':
      return Number.POSITIVE_INFINITY;
    case 'tick':
      return SWEEP_ORPHAN_BATCHES;
    default: {
      const exhaustive: never = scope;
      throw new Error(`unknown sweep scope: ${String(exhaustive)}`);
    }
  }
}

function hasLabel(error: unknown, label: string): boolean {
  if (typeof error !== 'object' || error === null || !('hasErrorLabel' in error)) return false;
  const probe = (error as { hasErrorLabel?: unknown }).hasErrorLabel;
  return typeof probe === 'function' && (error as { hasErrorLabel: (name: string) => boolean }).hasErrorLabel(label);
}

function mongoCode(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined;
  const code = (error as { code?: unknown }).code;
  return typeof code === 'number' ? code : undefined;
}

function uncertainCommit(error: unknown): boolean {
  return hasLabel(error, 'UnknownTransactionCommitResult') || mongoCode(error) === 64;
}

function retryableTxn(error: unknown): boolean {
  if (uncertainCommit(error)) return false;
  if (hasLabel(error, 'TransientTransactionError')) return true;
  return mongoCode(error) === 112;
}

function shellOf(bridge: Bridge): Shell {
  return {
    id: bridge.id,
    createdAtMs: bridge.createdAtMs,
    expiresAtMs: bridge.expiresAtMs,
    maxViews: bridge.maxViews,
    mode: bridge.mode,
    views: bridge.views,
    ownerTokenHash: bridge.ownerTokenHash,
    claimTokenHashes: bridge.claimTokenHashes,
    uploads: bridge.uploads,
    push: bridge.push,
    bytes: bridge.bytes,
  };
}

function bridgeDocument(bridge: Bridge, version: number): BridgeDoc {
  return {
    _id: bridge.id,
    v: version,
    expiresAtMs: bridge.expiresAtMs,
    purgeAt: new Date(bridge.expiresAtMs + BACKSTOP_MS),
    shell: shellOf(bridge),
    uploadDue: bridge.uploads.map((upload) => ({ id: upload.id, at: upload.createdAtMs + UPLOAD_TTL_MS })),
  };
}

function messageDocument(bridgeId: string, message: StoredMessage, ord: number): MessageDoc {
  const base = { _id: `${bridgeId}/${message.id}`, bridgeId, messageId: message.id, ord, createdAt: message.createdAt, from: message.from };
  if (message.kind === 'text') return { ...base, kind: 'text', body: message.body, bodyBytes: message.bodyBytes };
  return {
    ...base,
    kind: 'file',
    header: message.header,
    chunks: message.chunks,
    size: message.size,
    ...(message.blobId === undefined ? {} : { blobId: message.blobId }),
  };
}

function storedMessage(doc: MessageDoc, bodies: boolean): StoredMessage {
  switch (doc.kind) {
    case 'text': {
      const body = bodies ? (doc.body ?? '') : '';
      return { id: doc.messageId, createdAt: doc.createdAt, from: doc.from, kind: 'text', body, bodyBytes: doc.bodyBytes ?? body.length };
    }
    case 'file':
      return {
        id: doc.messageId,
        createdAt: doc.createdAt,
        from: doc.from,
        kind: 'file',
        header: doc.header ?? '',
        chunks: doc.chunks ?? 0,
        size: doc.size ?? 0,
        ...(doc.blobId === undefined ? {} : { blobId: doc.blobId }),
      };
    default: {
      const kind: never = doc.kind;
      throw new Error(`stored message has an unknown kind: ${String(kind)}`);
    }
  }
}

function unchanged(bridge: Bridge): BridgeOutcome {
  return { bridge, bytesDelta: 0, textDelta: 0, trash: [], uploadsOpened: [], uploadsClosed: [] };
}

function assertFits(doc: Document): void {
  if (BSON.calculateObjectSize(doc) > DOCUMENT_LIMIT) throw new ApiError('storage_full', 'This record is larger than the store can keep.');
}

function withReplicaSet(url: string, setName: string): string {
  if (/[?&]replicaSet=/.test(url)) return url;
  const join = url.includes('?') ? '&' : '?';
  return `${url}${join}replicaSet=${encodeURIComponent(setName)}`;
}

export class MongoStore implements BridgeStore {
  private url: string;
  private client: MongoClient;

  constructor(private readonly settings: MongoSettings) {
    this.url = settings.url;
    this.client = this.makeClient(this.url);
  }

  private makeClient(url: string): MongoClient {
    const authSource = this.settings.username !== undefined && !/[?&]authSource=/.test(url) ? this.settings.database : undefined;
    return new MongoClient(url, {
      ...(this.settings.username === undefined ? {} : { auth: { username: this.settings.username, password: this.settings.password ?? '' } }),
      ...(authSource === undefined ? {} : { authSource }),
      retryWrites: true,
      writeConcern: WRITE,
      readPreference: 'primary',
      readConcern: { level: 'majority' },
      serverSelectionTimeoutMS: 5_000,
      connectTimeoutMS: 5_000,
      ...(this.settings.tlsCaFile === undefined ? {} : { tls: true, tlsCAFile: this.settings.tlsCaFile }),
    });
  }

  private get db(): Db {
    return this.client.db(this.settings.database);
  }

  private get bridges(): Collection<BridgeDoc> {
    return this.db.collection<BridgeDoc>('bridges');
  }

  private get messages(): Collection<MessageDoc> {
    return this.db.collection<MessageDoc>('messages');
  }

  private get sessions(): Collection<SessionDoc> {
    return this.db.collection<SessionDoc>('sessions');
  }

  private get ledger(): Collection<LedgerDoc> {
    return this.db.collection<LedgerDoc>('ledger');
  }

  private get caps(): Collection<CapDoc> {
    return this.db.collection<CapDoc>('caps');
  }

  private get trash(): Collection<{ _id: string }> {
    return this.db.collection<{ _id: string }>('trash');
  }

  private get meta(): Collection<MetaDoc> {
    return this.db.collection<MetaDoc>('meta');
  }

  private secrets(): readonly string[] {
    return this.settings.password === undefined ? [] : [this.settings.password];
  }

  private expose(error: unknown): Error {
    if (error instanceof ApiError) return error;
    if (isStorageFull(error)) return storageFull();
    const scrubbed = scrubError(error, this.secrets());
    return scrubbed instanceof Error ? scrubbed : new Error('storage failed');
  }

  async open(): Promise<void> {
    await this.client.connect();
    const hello = (await this.db.command({ hello: 1 })) as { setName?: unknown };
    const setName = typeof hello.setName === 'string' ? hello.setName : '';
    if (setName.length === 0) {
      throw new Error('MongoDB must be a replica set so a majority, journalled write can be confirmed. The hello command returned no setName. Start mongod with --replSet and run rs.initiate.');
    }
    if (!/[?&]replicaSet=/.test(this.url)) {
      await this.client.close();
      this.url = withReplicaSet(this.url, setName);
      this.client = this.makeClient(this.url);
      await this.client.connect();
    }
    await this.assertVersion();
    try {
      await this.meta.updateOne({ _id: 'durability-probe' }, { $set: { at: new Date() } }, { upsert: true });
      await this.meta.deleteOne({ _id: 'durability-probe' });
    } catch (error) {
      const detail = error instanceof Error ? redactDetail(error.message, this.secrets()) : '';
      throw new Error(
        `MongoDB did not confirm a majority, journalled write (w: majority, j: true). A restart could drop bridges. The replica set needs a primary and the journal must be on. ${detail}`.trim(),
        { cause: error },
      );
    }
    await this.ensureIndexes();
  }

  private async assertVersion(): Promise<void> {
    try {
      const info = (await this.db.command({ buildInfo: 1 })) as { version?: unknown };
      const version = typeof info.version === 'string' ? info.version : '0';
      const major = Number(version.split('.')[0]);
      if (!Number.isFinite(major) || major < 7) throw new Error(`MongoDB must be 7.0 or newer (got ${version}).`);
      return;
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('MongoDB must be')) throw error;
      if (mongoCode(error) !== 13) throw error;
    }
    const hello = (await this.db.command({ hello: 1 })) as { maxWireVersion?: unknown };
    const wire = typeof hello.maxWireVersion === 'number' ? hello.maxWireVersion : 0;
    // MongoDB 7.0 speaks maxWireVersion 21. buildInfo needs a privilege the bridge user may not have.
    if (!Number.isFinite(wire) || wire < 21) throw new Error(`MongoDB must be 7.0 or newer (maxWireVersion ${String(hello.maxWireVersion)}).`);
  }

  private async ensureIndexes(): Promise<void> {
    await this.bridges.createIndex({ expiresAtMs: 1 }, { name: 'expires' }, undefined);
    await this.bridges.createIndex({ 'uploadDue.at': 1 }, { name: 'upload_due' }, undefined);
    await this.bridges.createIndex({ purgeAt: 1 }, { name: 'purge', expireAfterSeconds: 0 }, undefined);
    await this.messages.createIndex({ bridgeId: 1, ord: 1 }, { name: 'bridge_order' }, undefined);
    await this.sessions.createIndex({ graceEndMs: 1 }, { name: 'grace' }, undefined);
    await this.sessions.createIndex({ bridgeId: 1 }, { name: 'bridge' }, undefined);
    await this.sessions.createIndex({ code: 1 }, { name: 'open_code', unique: true, partialFilterExpression: { codeOpen: true } }, undefined);
    await this.sessions.createIndex({ codeOpen: 1, codeExpiresAtMs: 1 }, { name: 'open_codes' }, undefined);
    await this.sessions.createIndex({ purgeAt: 1 }, { name: 'purge', expireAfterSeconds: 0 }, undefined);
  }

  async ping(): Promise<void> {
    try {
      await this.db.command({ ping: 1 });
    } catch (error) {
      throw this.expose(error);
    }
  }

  async close(): Promise<void> {
    await this.client.close().catch(() => undefined);
  }

  /** The commit already waited for a majority journalled write. A failed wait throws from the operation and aborts it. */
  awaitDurable(): Promise<void> {
    return Promise.resolve();
  }

  private async transaction<T>(run: (session: ClientSession) => Promise<T>): Promise<T> {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      const session = this.client.startSession();
      try {
        session.startTransaction(TXN);
        const result = await run(session);
        await session.commitTransaction();
        return result;
      } catch (error) {
        if (session.inTransaction()) await session.abortTransaction().catch(() => undefined);
        if (error instanceof ApiError || error instanceof CodeTaken || uncertainCommit(error) || !retryableTxn(error)) throw error;
        if (attempt === MAX_ATTEMPTS - 1) throw new ApiError('rate_limited', 'This record is busy. Try again in a moment.');
        await delay(retryDelayMs(attempt));
      } finally {
        await session.endSession();
      }
    }
    throw new Error('transaction failed');
  }

  private async ensureUsage(): Promise<void> {
    await this.meta.updateOne({ _id: 'usage' }, { $setOnInsert: { bytes: 0, textBytes: 0, bridgeCount: 0, sessionCount: 0 } }, { upsert: true });
  }

  async createBridge(bridge: Bridge, maxBridges: number): Promise<void> {
    const doc = bridgeDocument(bridge, 1);
    assertFits(doc);
    for (const [index, message] of bridge.messages.entries()) assertFits(messageDocument(bridge.id, message, index));
    await this.ensureUsage();
    try {
      await this.transaction(async (session) => {
        const room = await this.meta.updateOne({ _id: 'usage', bridgeCount: { $lt: maxBridges } }, { $inc: { bridgeCount: 1, bytes: bridge.bytes, textBytes: 0 } }, { session });
        if (room.matchedCount === 0) throw new ApiError('storage_full', 'The server is holding as many bridges as it can right now. Try again later.');
        await this.bridges.insertOne(doc, { session });
        await this.ledger.insertOne({ _id: bridge.id, bytes: bridge.bytes, textBytes: 0 }, { session });
        if (bridge.messages.length > 0) {
          await this.messages.insertMany(
            bridge.messages.map((message, index) => messageDocument(bridge.id, message, index)),
            { session },
          );
        }
      });
    } catch (error) {
      if (mongoCode(error) === 11000) throw new ApiError('conflict', 'A bridge with this id exists already.');
      throw this.expose(error);
    }
  }

  private async loadMessages(id: string, bodies: boolean, session?: ClientSession): Promise<StoredMessage[]> {
    const options = session === undefined ? { sort: { ord: 1 as const } } : { session, sort: { ord: 1 as const } };
    const docs = await this.messages.find({ bridgeId: id }, options).toArray();
    return docs.map((doc) => storedMessage(doc, bodies));
  }

  async getBridge(id: string, options: GetBridgeOptions = {}): Promise<Bridge | undefined> {
    try {
      const doc = await this.bridges.findOne({ _id: id });
      if (!doc) return undefined;
      return { ...doc.shell, messages: await this.loadMessages(id, options.bodies !== false) };
    } catch (error) {
      throw this.expose(error);
    }
  }

  async hydrate(bridge: Bridge): Promise<Bridge> {
    if (!bridge.messages.some((message) => message.kind === 'text' && message.body.length === 0 && message.bodyBytes > 0)) return bridge;
    return (await this.getBridge(bridge.id, { bodies: true })) ?? bridge;
  }

  async update(id: string, op: BridgeOp, env: OpEnv, maxStorageBytes: number, maxRecordBytes: number): Promise<BridgeOutcome> {
    try {
      return await this.transaction((session) => this.applyUpdate(session, id, op, env, maxStorageBytes, maxRecordBytes));
    } catch (error) {
      // A commit that timed out may have landed. Undo that one spend so the view is not taken without a token.
      if (op.type === 'spendView' && uncertainCommit(error)) {
        await this.transaction((session) => this.applyUpdate(session, id, { type: 'undoSpend', claimHash: op.claimHash }, env, maxStorageBytes, maxRecordBytes)).catch(() => undefined);
      }
      throw this.expose(error);
    }
  }

  private async applyUpdate(session: ClientSession, id: string, op: BridgeOp, env: OpEnv, maxStorageBytes: number, maxRecordBytes: number): Promise<BridgeOutcome> {
    const doc = await this.bridges.findOne({ _id: id }, { session });
    if (!doc) throw new ApiError('not_found', 'This bridge does not exist or was already removed.');
    const before: Bridge = { ...doc.shell, messages: await this.loadMessages(id, true, session) };
    if (op.type === 'spendView' && before.claimTokenHashes.includes(op.claimHash)) return unchanged(before);
    if (op.type === 'undoSpend' && !before.claimTokenHashes.includes(op.claimHash)) return unchanged(before);
    const outcome = applyBridgeOp(before, op, env);
    await this.charge(session, id, outcome.bytesDelta, outcome.textDelta, maxStorageBytes, maxRecordBytes);
    const next = bridgeDocument(outcome.bridge, doc.v + 1);
    assertFits(next);
    const replaced = await this.bridges.updateOne({ _id: id, v: doc.v }, { $set: { shell: next.shell, expiresAtMs: next.expiresAtMs, purgeAt: next.purgeAt, uploadDue: next.uploadDue }, $inc: { v: 1 } }, { session });
    if (replaced.matchedCount === 0) throw writeConflict();
    await this.syncMessages(session, id, before.messages, outcome.bridge.messages);
    for (const prefix of outcome.trash) await this.noteTrash(session, prefix);
    return outcome;
  }

  private async charge(session: ClientSession, bridgeId: string, bytesDelta: number, textDelta: number, maxStorageBytes: number, maxRecordBytes: number): Promise<void> {
    if (bytesDelta === 0 && textDelta === 0) return;
    const filter: Document = { _id: 'usage' };
    if (bytesDelta > 0) filter.bytes = { $lte: maxStorageBytes - bytesDelta };
    if (textDelta > 0) filter.textBytes = { $lte: maxRecordBytes - textDelta };
    const updated = await this.meta.updateOne(filter, { $inc: { bytes: bytesDelta, textBytes: textDelta } }, { session });
    if (updated.matchedCount === 0) throw storageFull();
    await this.ledger.updateOne({ _id: bridgeId }, { $inc: { bytes: bytesDelta, textBytes: textDelta } }, { session });
  }

  private async syncMessages(session: ClientSession, bridgeId: string, before: readonly StoredMessage[], after: readonly StoredMessage[]): Promise<void> {
    const beforeIds = new Set(before.map((message) => message.id));
    const afterIds = new Set(after.map((message) => message.id));
    for (const message of before) {
      if (!afterIds.has(message.id)) await this.messages.deleteOne({ _id: `${bridgeId}/${message.id}` }, { session });
    }
    for (const [index, message] of after.entries()) {
      if (beforeIds.has(message.id)) continue;
      const doc = messageDocument(bridgeId, message, index);
      assertFits(doc);
      await this.messages.insertOne(doc, { session });
    }
  }

  private async noteTrash(session: ClientSession, prefix: string): Promise<void> {
    await this.trash.updateOne({ _id: prefix }, { $setOnInsert: { _id: prefix } }, { upsert: true, session });
  }

  async removeBridge(id: string): Promise<boolean> {
    await this.ensureUsage();
    try {
      return await this.transaction((session) => this.removeBridgeIn(session, id));
    } catch (error) {
      throw this.expose(error);
    }
  }

  private async removeBridgeIn(session: ClientSession, id: string): Promise<boolean> {
    const cap = await this.caps.findOne({ _id: id }, { session });
    const deletedSessions = await this.sessions.deleteMany({ bridgeId: id }, { session });
    await this.messages.deleteMany({ bridgeId: id }, { session });
    await this.caps.deleteOne({ _id: id }, { session });
    const bridge = await this.bridges.deleteOne({ _id: id }, { session });
    const ledger = await this.ledger.findOne({ _id: id }, { session });
    const droppedLedger = await this.ledger.deleteOne({ _id: id }, { session });
    // A TTL deletion can remove the session documents and leave caps.n behind. Count that, not only the rows still present.
    const sessionDrop = cap?.n ?? deletedSessions.deletedCount;
    if (droppedLedger.deletedCount === 1 && ledger) {
      await this.meta.updateOne({ _id: 'usage' }, { $inc: { bytes: -ledger.bytes, textBytes: -ledger.textBytes, bridgeCount: -1 } }, { session });
    } else if (deletedSessions.deletedCount === 0 && bridge.deletedCount > 0) {
      await this.meta.updateOne({ _id: 'usage' }, { $inc: { bridgeCount: -1 } }, { session });
    }
    if (sessionDrop > 0) await this.subtractSessions(session, sessionDrop);
    const changed = bridge.deletedCount > 0 || droppedLedger.deletedCount > 0 || deletedSessions.deletedCount > 0;
    if (changed) await this.noteTrash(session, bridgePrefix(id));
    return changed;
  }

  /** `sessionCount` never goes below zero. The sweep's repair sets it to the exact number of live sessions. */
  private async subtractSessions(session: ClientSession, count: number): Promise<void> {
    await this.meta.updateOne(
      { _id: 'usage' },
      [{ $set: { sessionCount: { $max: [0, { $subtract: [{ $ifNull: ['$sessionCount', 0] }, count] }] } } }],
      { session },
    );
  }

  async createSession(session: ConnectSession, limits: SessionLimits): Promise<boolean> {
    await this.ensureUsage();
    const graceEndMs = session.codeExpiresAtMs + SESSION_GRACE_MS;
    const doc: SessionDoc = {
      _id: session.id,
      v: 1,
      bridgeId: session.bridgeId,
      code: session.code,
      codeOpen: true,
      codeExpiresAtMs: session.codeExpiresAtMs,
      graceEndMs,
      purgeAt: new Date(graceEndMs + BACKSTOP_MS),
      doc: session,
    };
    assertFits(doc);
    try {
      await this.transaction(async (client) => {
        const global = await this.meta.updateOne({ _id: 'usage', sessionCount: { $lt: limits.maxSessions } }, { $inc: { sessionCount: 1 } }, { session: client });
        if (global.matchedCount === 0) throw new ApiError('rate_limited', 'Too many connect codes just now. Wait a moment and try again.');
        await this.caps.updateOne({ _id: session.bridgeId }, { $setOnInsert: { n: 0 } }, { upsert: true, session: client });
        const per = await this.caps.updateOne({ _id: session.bridgeId, n: { $lt: limits.maxPerBridge } }, { $inc: { n: 1 } }, { session: client });
        if (per.matchedCount === 0) throw new ApiError('rate_limited', 'Too many connect codes just now. Wait a moment and try again.');
        try {
          await this.sessions.insertOne(doc, { session: client });
        } catch (error) {
          if (mongoCode(error) === 11000) throw new CodeTaken();
          throw error;
        }
      });
      return true;
    } catch (error) {
      if (error instanceof CodeTaken || mongoCode(error) === 11000) return false;
      throw this.expose(error);
    }
  }

  async getSession(id: string): Promise<ConnectSession | undefined> {
    try {
      const doc = await this.sessions.findOne({ _id: id });
      return doc?.doc;
    } catch (error) {
      throw this.expose(error);
    }
  }

  async findSessionByCode(code: string): Promise<ConnectSession | undefined> {
    try {
      const doc = await this.sessions.findOne({ code, codeOpen: true });
      return doc?.doc;
    } catch (error) {
      throw this.expose(error);
    }
  }

  async updateSession(id: string, op: SessionOp): Promise<SessionOutcome> {
    try {
      return await this.transaction(async (session) => {
        const doc = await this.sessions.findOne({ _id: id }, { session });
        if (!doc) throw new ApiError('not_found', 'Connect session not found.');
        const outcome = applySessionOp(doc.doc, op);
        const codeOpen = outcome.codeTaken ? false : doc.codeOpen;
        const next: SessionDoc = { ...doc, v: doc.v + 1, codeOpen, doc: outcome.session };
        assertFits(next);
        const replaced = await this.sessions.updateOne({ _id: id, v: doc.v }, { $set: { doc: outcome.session, codeOpen }, $inc: { v: 1 } }, { session });
        if (replaced.matchedCount === 0) throw writeConflict();
        return outcome;
      });
    } catch (error) {
      throw this.expose(error);
    }
  }

  async deleteSession(id: string): Promise<boolean> {
    try {
      return await this.transaction(async (session) => {
        const doc = await this.sessions.findOne({ _id: id }, { session });
        if (!doc) return false;
        const deleted = await this.sessions.deleteOne({ _id: id }, { session });
        if (deleted.deletedCount === 0) return false;
        const cap = await this.caps.findOneAndUpdate({ _id: doc.bridgeId }, { $inc: { n: -1 } }, { session, returnDocument: 'after' });
        if (cap !== null && cap.n <= 0) await this.caps.deleteOne({ _id: doc.bridgeId, n: { $lte: 0 } }, { session });
        await this.subtractSessions(session, 1);
        return true;
      });
    } catch (error) {
      throw this.expose(error);
    }
  }

  async sweep(now: number, env: OpEnv, scope: SweepScope = 'tick'): Promise<string[]> {
    try {
      const removed: string[] = [];
      for (;;) {
        const due = await this.bridges.find({ expiresAtMs: { $lte: now } }, { projection: { _id: 1 }, limit: 200 }).toArray();
        if (due.length === 0) break;
        for (const doc of due) {
          if (await this.removeBridge(doc._id)) removed.push(doc._id);
        }
      }
      for (;;) {
        const due = await this.bridges.find({ 'uploadDue.at': { $lte: now } }, { limit: 200 }).toArray();
        if (due.length === 0) break;
        for (const doc of due) {
          for (const upload of doc.uploadDue) {
            if (upload.at > now) continue;
            try {
              await this.update(doc._id, { type: 'dropUpload', uploadId: upload.id }, env, 0, 0);
            } catch (error) {
              if (!(error instanceof ApiError && error.code === 'not_found')) throw error;
            }
          }
        }
      }
      for (;;) {
        const due = await this.sessions.find({ graceEndMs: { $lte: now } }, { projection: { _id: 1 }, limit: 200 }).toArray();
        if (due.length === 0) break;
        for (const doc of due) await this.deleteSession(doc._id);
      }
      await this.repair(scope);
      return removed;
    } catch (error) {
      throw this.expose(error);
    }
  }

  /** Puts counters back after a TTL deletion. Session caps are one short transaction; orphan ledgers follow in batches. */
  private async repair(scope: SweepScope): Promise<void> {
    await this.transaction(async (session) => {
      await this.repairSessions(session);
    });
    const cap = orphanBatches(scope);
    for (let batch = 0; batch < cap; batch += 1) {
      const orphans = await this.ledger
        .aggregate<{ _id: string }>(
          [{ $lookup: { from: 'bridges', localField: '_id', foreignField: '_id', as: 'bridge' } }, { $match: { bridge: { $size: 0 } } }, { $project: { _id: 1 } }, { $limit: REPAIR_BATCH }],
        )
        .toArray();
      if (orphans.length === 0) return;
      for (let index = 0; index < orphans.length; index += REPAIR_TXN) {
        const slice = orphans.slice(index, index + REPAIR_TXN);
        await this.transaction(async (session) => {
          for (const row of slice) await this.removeBridgeIn(session, row._id);
        });
      }
      if (orphans.length < REPAIR_BATCH) return;
    }
  }

  private async repairSessions(session: ClientSession): Promise<void> {
    const liveRows = await this.sessions.aggregate<{ _id: string; live: number }>([{ $group: { _id: '$bridgeId', live: { $sum: 1 } } }], { session }).toArray();
    const liveByBridge = new Map(liveRows.map((row) => [row._id, row.live]));
    const caps = await this.caps.find({}, { session }).toArray();
    const seen = new Set<string>();
    let totalLive = 0;
    for (const row of liveRows) totalLive += row.live;
    for (const cap of caps) {
      seen.add(cap._id);
      const live = liveByBridge.get(cap._id) ?? 0;
      if (live === cap.n && live > 0) continue;
      if (live === 0) {
        const deleted = await this.caps.deleteOne({ _id: cap._id, n: cap.n }, { session });
        if (deleted.deletedCount !== 1) throw writeConflict();
        continue;
      }
      const updated = await this.caps.updateOne({ _id: cap._id, n: cap.n }, { $set: { n: live } }, { session });
      if (updated.matchedCount !== 1) throw writeConflict();
    }
    for (const [bridgeId, live] of liveByBridge) {
      if (seen.has(bridgeId) || live <= 0) continue;
      try {
        await this.caps.insertOne({ _id: bridgeId, n: live }, { session });
      } catch (error) {
        if (mongoCode(error) === 11000) throw writeConflict();
        throw error;
      }
    }
    const usage = await this.meta.findOne({ _id: 'usage' }, { session });
    if ((usage?.sessionCount ?? 0) === totalLive) return;
    await this.meta.updateOne(
      { _id: 'usage' },
      { $set: { sessionCount: totalLive }, $setOnInsert: { bytes: 0, textBytes: 0, bridgeCount: 0 } },
      { upsert: true, session },
    );
  }

  async pendingTrash(): Promise<string[]> {
    try {
      const docs = await this.trash.find({}, { projection: { _id: 1 } }).toArray();
      return docs.map((doc) => doc._id);
    } catch (error) {
      throw this.expose(error);
    }
  }

  async trashDone(prefix: string): Promise<void> {
    try {
      await this.trash.deleteOne({ _id: prefix });
    } catch (error) {
      throw this.expose(error);
    }
  }

  async stats(): Promise<{ bridges: number; sessions: number }> {
    try {
      const doc = await this.meta.findOne({ _id: 'usage' });
      return { bridges: doc?.bridgeCount ?? 0, sessions: doc?.sessionCount ?? 0 };
    } catch (error) {
      throw this.expose(error);
    }
  }

  async openCodes(now: number): Promise<number> {
    try {
      return await this.sessions.countDocuments({ codeOpen: true, codeExpiresAtMs: { $gt: now } });
    } catch (error) {
      throw this.expose(error);
    }
  }

  async bytesInUse(): Promise<number> {
    try {
      const doc = await this.meta.findOne({ _id: 'usage' });
      return doc?.bytes ?? 0;
    } catch (error) {
      throw this.expose(error);
    }
  }

  async textBytesInUse(): Promise<number> {
    try {
      const doc = await this.meta.findOne({ _id: 'usage' });
      return doc?.textBytes ?? 0;
    } catch (error) {
      throw this.expose(error);
    }
  }

  async getInstallId(): Promise<string | undefined> {
    try {
      const doc = await this.meta.findOne({ _id: 'install' });
      return typeof doc?.value === 'string' ? doc.value : undefined;
    } catch (error) {
      throw this.expose(error);
    }
  }

  async setInstallId(id: string): Promise<void> {
    try {
      await this.meta.updateOne({ _id: 'install' }, { $set: { value: id } }, { upsert: true });
    } catch (error) {
      throw this.expose(error);
    }
  }
}

function writeConflict(): Error {
  const error = new Error('write conflict');
  (error as { code?: number }).code = 112;
  return error;
}

function redactDetail(message: string, secrets: readonly string[]): string {
  const scrubbed = scrubError(new Error(message), secrets);
  return scrubbed instanceof Error ? scrubbed.message : '';
}
