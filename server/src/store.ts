// SPDX-License-Identifier: AGPL-3.0-only
import { ApiError } from './errors.js';
import { applyBridgeOp, applySessionOp, bridgePrefix, type BridgeOp, type BridgeOutcome, type OpEnv, type SessionOp, type SessionOutcome } from './storage/ops.js';
import type { Bridge, ConnectSession, StoredMessage } from './types.js';

export { storedBytes } from './storage/ops.js';
export type { BridgeOp, BridgeOutcome, OpEnv, SessionOp, SessionOutcome } from './storage/ops.js';

/** An upload nobody finished within this time is dropped by the sweep. */
export const UPLOAD_TTL_MS = 60 * 60 * 1000;

/** A connect session lives this long past its code, joined or not, so the second device can finish and the owner's page still gets an answer. */
export const SESSION_GRACE_MS = 10 * 60 * 1000;

export function storageFull(): ApiError {
  return new ApiError('storage_full', 'The server is holding as many files as it can right now. Try again later or send a smaller file.');
}

export interface SessionLimits {
  readonly maxSessions: number;
  readonly maxPerBridge: number;
}

export interface GetBridgeOptions {
  /** When false, text bodies are left empty (bodyBytes still set). Default true. */
  readonly bodies?: boolean;
}

/** `startup` drains every orphan ledger batch; a `tick` stops after a few so one round cannot stall the process. */
export type SweepScope = 'tick' | 'startup';

/**
 * Where Bridge keeps its state. Every change is an operation the store performs atomically (`update`, `updateSession`,
 * `createBridge`, `removeBridge`, `createSession`): the check and the write are one step. A value read from the
 * store is a snapshot: it is never edited, and a later read may differ. Two implementations: `MemoryStore` (the
 * process, tests and a server run without MongoDB) and `MongoStore` (records that outlive a restart). File bytes are
 * not here: they are in a `BlobStore`. docs/decisions/0007-mongodb-storage.md.
 */
export interface BridgeStore {
  /** Throws when the store cannot be reached; the health check asks. */
  ping(): Promise<void>;
  close(): Promise<void>;
  /** Adds a bridge; `storage_full` when the server already holds `maxBridges`. */
  createBridge(bridge: Bridge, maxBridges: number): Promise<void>;
  getBridge(id: string, options?: GetBridgeOptions): Promise<Bridge | undefined>;
  /** Fills text bodies on a light snapshot; no-op when they are already present. */
  hydrate(bridge: Bridge): Promise<Bridge>;
  /**
   * Applies one operation to the bridge atomically and returns what it left behind. Throws `not_found` when the
   * bridge is gone, the operation's own error when its rule says no, and `storage_full` when the operation would take
   * the ciphertext of all bridges over `maxStorageBytes` or the texts over `maxRecordBytes`. Nothing is changed when it throws.
   */
  update(id: string, op: BridgeOp, env: OpEnv, maxStorageBytes: number, maxRecordBytes: number): Promise<BridgeOutcome>;
  /** Takes a bridge down with its sessions; the blob prefix goes to the trash. False when there was none. */
  removeBridge(id: string): Promise<boolean>;
  /**
   * Adds a connect session. False when its code is taken by one still open (draw another); `rate_limited` over the
   * caps of the whole server and of one bridge.
   */
  createSession(session: ConnectSession, limits: SessionLimits): Promise<boolean>;
  getSession(id: string): Promise<ConnectSession | undefined>;
  /** A session whose code nobody has typed yet. */
  findSessionByCode(code: string): Promise<ConnectSession | undefined>;
  updateSession(id: string, op: SessionOp): Promise<SessionOutcome>;
  /** True when this call removed it: of two polls for one result, only one gets true. */
  deleteSession(id: string): Promise<boolean>;
  /** Removes expired bridges, sessions and abandoned uploads; returns ids of removed bridges. Freed blobs go to the trash. */
  sweep(now: number, env: OpEnv, scope?: SweepScope): Promise<string[]>;
  /** Blob prefixes whose objects are still to be deleted (a delete that failed, or was not tried before a crash). */
  pendingTrash(): Promise<string[]>;
  trashDone(prefix: string): Promise<void>;
  stats(): Promise<{ bridges: number; sessions: number }>;
  /** Codes nobody has typed yet and whose time has not ended: the ones a guess could still hit. */
  openCodes(now: number): Promise<number>;
  /** Ciphertext bytes held over all bridges, including the received chunks of unfinished uploads. */
  bytesInUse(): Promise<number>;
  /** Ciphertext of texts over all bridges. */
  textBytesInUse(): Promise<number>;
  /**
   * Confirms the last write is durable. MongoDB commits already wait for `w: 'majority', j: true`, so this is a no-op
   * there and for memory: a write that is not acknowledged throws from the operation and the transaction aborts, which
   * leaves a view unspent. Call after spendView, finishComplete, removeBridge and removeMessage. Throws only when a
   * store still has a separate wait and that wait fails: the caller answers 503 and undoes a claim.
   */
  awaitDurable(): Promise<void>;
  /** Shared with the blob store so a wrong database does not wipe live files. Undefined for memory. */
  getInstallId(): Promise<string | undefined>;
  setInstallId(id: string): Promise<void>;
}

/** Runs a synchronous step as a promise: a thrown error becomes a rejection, the way a store that talks to MongoDB fails. */
function settle<T>(step: () => T): Promise<T> {
  return new Promise((resolve, reject) => {
    try {
      resolve(step());
    } catch (error) {
      reject(error instanceof Error ? error : new Error('store failed'));
    }
  });
}

function withoutBodies(messages: readonly StoredMessage[]): readonly StoredMessage[] {
  return messages.map((message) => (message.kind === 'text' ? { ...message, body: '' } : message));
}

export class MemoryStore implements BridgeStore {
  private readonly bridges = new Map<string, Bridge>();
  private readonly sessions = new Map<string, ConnectSession>();
  /** Open codes (nobody has typed them) to their session. */
  private readonly codes = new Map<string, string>();
  private readonly trash = new Set<string>();
  private total = 0;
  private textTotal = 0;
  private installId: string | undefined;

  ping(): Promise<void> {
    return Promise.resolve();
  }

  close(): Promise<void> {
    return Promise.resolve();
  }

  createBridge(bridge: Bridge, maxBridges: number): Promise<void> {
    return settle(() => {
      if (this.bridges.size >= maxBridges) throw new ApiError('storage_full', 'The server is holding as many bridges as it can right now. Try again later.');
      this.bridges.set(bridge.id, bridge);
      this.total += bridge.bytes;
    });
  }

  getBridge(id: string, options: GetBridgeOptions = {}): Promise<Bridge | undefined> {
    const bridge = this.bridges.get(id);
    if (bridge === undefined) return Promise.resolve(undefined);
    if (options.bodies === false) return Promise.resolve({ ...bridge, messages: withoutBodies(bridge.messages) });
    return Promise.resolve(bridge);
  }

  hydrate(bridge: Bridge): Promise<Bridge> {
    const current = this.bridges.get(bridge.id);
    return Promise.resolve(current ?? bridge);
  }

  update(id: string, op: BridgeOp, env: OpEnv, maxStorageBytes: number, maxRecordBytes: number): Promise<BridgeOutcome> {
    return settle(() => {
      const bridge = this.bridges.get(id);
      if (!bridge) throw new ApiError('not_found', 'This bridge does not exist or was already removed.');
      const outcome = applyBridgeOp(bridge, op, env);
      if (outcome.bytesDelta > 0 && this.total + outcome.bytesDelta > maxStorageBytes) throw storageFull();
      if (outcome.textDelta > 0 && this.textTotal + outcome.textDelta > maxRecordBytes) throw storageFull();
      this.bridges.set(id, outcome.bridge);
      this.total += outcome.bytesDelta;
      this.textTotal += outcome.textDelta;
      for (const prefix of outcome.trash) this.trash.add(prefix);
      return outcome;
    });
  }

  removeBridge(id: string): Promise<boolean> {
    return Promise.resolve(this.drop(id));
  }

  private drop(id: string): boolean {
    for (const [sessionId, session] of this.sessions) if (session.bridgeId === id) this.dropSession(sessionId);
    const bridge = this.bridges.get(id);
    if (!bridge) return false;
    this.total -= bridge.bytes;
    for (const message of bridge.messages) if (message.kind === 'text') this.textTotal -= message.bodyBytes;
    this.bridges.delete(id);
    this.trash.add(bridgePrefix(id));
    return true;
  }

  createSession(session: ConnectSession, limits: SessionLimits): Promise<boolean> {
    return settle(() => {
      if (this.codes.has(session.code)) return false;
      let ofBridge = 0;
      for (const other of this.sessions.values()) if (other.bridgeId === session.bridgeId) ofBridge += 1;
      if (this.sessions.size >= limits.maxSessions || ofBridge >= limits.maxPerBridge) throw new ApiError('rate_limited', 'Too many connect codes just now. Wait a moment and try again.');
      this.sessions.set(session.id, session);
      this.codes.set(session.code, session.id);
      return true;
    });
  }

  getSession(id: string): Promise<ConnectSession | undefined> {
    return Promise.resolve(this.sessions.get(id));
  }

  findSessionByCode(code: string): Promise<ConnectSession | undefined> {
    const id = this.codes.get(code);
    return Promise.resolve(id === undefined ? undefined : this.sessions.get(id));
  }

  updateSession(id: string, op: SessionOp): Promise<SessionOutcome> {
    return settle(() => {
      const session = this.sessions.get(id);
      if (!session) throw new ApiError('not_found', 'Connect session not found.');
      const outcome = applySessionOp(session, op);
      this.sessions.set(id, outcome.session);
      if (outcome.codeTaken) this.codes.delete(session.code);
      return outcome;
    });
  }

  deleteSession(id: string): Promise<boolean> {
    return Promise.resolve(this.dropSession(id));
  }

  private dropSession(id: string): boolean {
    const session = this.sessions.get(id);
    if (!session) return false;
    this.sessions.delete(id);
    if (this.codes.get(session.code) === id) this.codes.delete(session.code);
    return true;
  }

  sweep(now: number, env: OpEnv): Promise<string[]> {
    return settle(() => this.sweepNow(now, env));
  }

  private sweepNow(now: number, env: OpEnv): string[] {
    const removed: string[] = [];
    for (const [id, bridge] of [...this.bridges]) {
      if (bridge.expiresAtMs <= now) {
        this.drop(id);
        removed.push(id);
        continue;
      }
      for (const upload of bridge.uploads) {
        if (upload.createdAtMs + UPLOAD_TTL_MS > now) continue;
        const outcome = applyBridgeOp(this.bridges.get(id) ?? bridge, { type: 'dropUpload', uploadId: upload.id }, env);
        this.bridges.set(id, outcome.bridge);
        this.total += outcome.bytesDelta;
        this.textTotal += outcome.textDelta;
        for (const prefix of outcome.trash) this.trash.add(prefix);
      }
    }
    for (const [id, session] of [...this.sessions]) {
      if (session.codeExpiresAtMs + SESSION_GRACE_MS <= now || !this.bridges.has(session.bridgeId)) this.dropSession(id);
    }
    return removed;
  }

  pendingTrash(): Promise<string[]> {
    return Promise.resolve([...this.trash]);
  }

  trashDone(prefix: string): Promise<void> {
    this.trash.delete(prefix);
    return Promise.resolve();
  }

  stats(): Promise<{ bridges: number; sessions: number }> {
    return Promise.resolve({ bridges: this.bridges.size, sessions: this.sessions.size });
  }

  openCodes(now: number): Promise<number> {
    let open = 0;
    for (const id of this.codes.values()) if ((this.sessions.get(id)?.codeExpiresAtMs ?? 0) > now) open += 1;
    return Promise.resolve(open);
  }

  bytesInUse(): Promise<number> {
    return Promise.resolve(this.total);
  }

  textBytesInUse(): Promise<number> {
    return Promise.resolve(this.textTotal);
  }

  awaitDurable(): Promise<void> {
    return Promise.resolve();
  }

  getInstallId(): Promise<string | undefined> {
    return Promise.resolve(this.installId);
  }

  setInstallId(id: string): Promise<void> {
    this.installId = id;
    return Promise.resolve();
  }
}
