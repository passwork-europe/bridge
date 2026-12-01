// SPDX-License-Identifier: AGPL-3.0-only
import { randomBytes } from 'node:crypto';

import { ApiError, badRequest } from '../errors.js';
import { hashesEqual, hashToken, randomId, randomToken } from '../ids.js';
import type { Bridge, BridgeMode, BridgePreview, BridgeView, CreatedBridge, Role } from '../types.js';
import { publicMessage } from '../types.js';
import type { SweepScope } from '../store.js';
import { opEnv, type ServiceContext } from './context.js';
import type { PushHub } from './pushHub.js';
import { isoOf } from '../time.js';

export interface CreateBridgeInput {
  readonly ttlSeconds: number;
  readonly maxViews: number;
  /** Defaults to `secret`. */
  readonly mode?: BridgeMode;
}

export type { CreatedBridge };

export interface Auth {
  readonly bridge: Bridge;
  readonly role: Role;
}

/** Bridges: making one, who may open it, spending its views, taking it down. */
export class Bridges {
  /** Set once startup has accepted the install id. The sweep must not delete orphan blobs before that. */
  private installReady = false;

  constructor(
    private readonly ctx: ServiceContext,
    private readonly push: PushHub,
  ) {}

  async create(input: CreateBridgeInput): Promise<CreatedBridge> {
    const { store, config, clock } = this.ctx;
    const { ttlSeconds, maxViews } = input;
    const mode: BridgeMode = input.mode ?? 'secret';
    if (!Number.isInteger(ttlSeconds) || ttlSeconds < config.minTtlSeconds || ttlSeconds > config.maxTtlSeconds) {
      throw badRequest(`ttlSeconds must be an integer between ${String(config.minTtlSeconds)} and ${String(config.maxTtlSeconds)}`);
    }
    if (!Number.isInteger(maxViews) || maxViews < 1 || maxViews > config.maxViews) {
      throw badRequest(`maxViews must be an integer between 1 and ${String(config.maxViews)}`);
    }
    const now = clock();
    const ownerToken = randomToken();
    const bridge: Bridge = {
      id: randomId(),
      createdAtMs: now,
      expiresAtMs: now + ttlSeconds * 1000,
      maxViews,
      mode,
      views: 0,
      ownerTokenHash: hashToken(ownerToken),
      claimTokenHashes: [],
      messages: [],
      uploads: [],
      push: [],
      bytes: 0,
    };
    await store.createBridge(bridge, config.maxBridges);
    return { bridgeId: bridge.id, ownerToken, createdAt: isoOf(bridge.createdAtMs), expiresAt: isoOf(bridge.expiresAtMs), maxViews, mode };
  }

  /**
   * Looks a bridge up; a bridge past its time is refused as `expired` until the sweep takes it down (`remove`). Looking
   * up changes nothing. Text bodies are not loaded: call `hydrate` before building a view that returns them.
   */
  async live(id: string): Promise<Bridge> {
    const bridge = await this.ctx.store.getBridge(id, { bodies: false });
    if (!bridge) throw new ApiError('not_found', 'This bridge does not exist or was already removed.');
    if (bridge.expiresAtMs <= this.ctx.clock()) throw new ApiError('expired', 'This bridge has passed its time-to-live.');
    return bridge;
  }

  /** Resolves a bearer token to a role on the bridge. */
  async authenticate(bridgeId: string, token: string | undefined): Promise<Auth> {
    const bridge = await this.live(bridgeId);
    if (token === undefined || token.length === 0) throw new ApiError('unauthorized', 'A bridge token is required.');
    // hashed once; a guest's token is found by its hash, the owner's compared in constant time
    const hash = hashToken(token);
    if (hashesEqual(hash, bridge.ownerTokenHash)) return { bridge, role: 'owner' };
    if (bridge.claimTokenHashes.includes(hash)) return { bridge, role: 'guest' };
    throw new ApiError('forbidden', 'This token does not open the bridge.');
  }

  async requireOwner(bridgeId: string, token: string | undefined): Promise<Bridge> {
    const auth = await this.authenticate(bridgeId, token);
    if (auth.role !== 'owner') throw new ApiError('forbidden', 'Only the bridge owner can do this.');
    return auth.bridge;
  }

  async view(auth: Auth): Promise<BridgeView> {
    const bridge = await this.ctx.store.hydrate(auth.bridge);
    return {
      id: bridge.id,
      createdAt: isoOf(bridge.createdAtMs),
      expiresAt: isoOf(bridge.expiresAtMs),
      maxViews: bridge.maxViews,
      mode: bridge.mode,
      views: bridge.views,
      role: auth.role,
      messages: bridge.messages.map(publicMessage),
    };
  }

  /**
   * What the link alone may show before anyone opens it: kind, expiry, views, and whether there is text or a file. It
   * spends no view and holds no ciphertext, no name and no size. A bridge with no view left is refused as the claim
   * would refuse it, so the page can say so without a click.
   */
  async preview(bridgeId: string): Promise<BridgePreview> {
    const bridge = await this.live(bridgeId);
    if (bridge.views >= bridge.maxViews) throw new ApiError('view_limit', 'All available views for this bridge have been used.');
    return {
      mode: bridge.mode,
      expiresAt: isoOf(bridge.expiresAtMs),
      maxViews: bridge.maxViews,
      views: bridge.views,
      hasText: bridge.messages.some((message) => message.kind === 'text'),
      hasFile: bridge.messages.some((message) => message.kind === 'file'),
    };
  }

  /** A guest opening the link spends one view and receives a claim token. */
  async claim(bridgeId: string): Promise<{ claimToken: string; view: BridgeView }> {
    await this.live(bridgeId);
    const { claimToken, bridge } = await this.issueClaim(bridgeId);
    return { claimToken, view: await this.view({ bridge, role: 'guest' }) };
  }

  /**
   * Spends a view for a new device and returns its claim token (the owner handed it the key). The check and the
   * spending are one operation of the store: six claims of the last view give one token and five `view_limit`.
   */
  async issueClaim(bridgeId: string): Promise<{ claimToken: string; bridge: Bridge }> {
    const claimToken = randomToken();
    const claimHash = hashToken(claimToken);
    const { bridge } = await this.ctx.store.update(
      bridgeId,
      { type: 'spendView', claimHash },
      opEnv(this.ctx),
      this.ctx.config.maxStorageBytes,
      this.ctx.config.maxRecordBytes,
    );
    try {
      await this.ctx.store.awaitDurable();
    } catch (error) {
      await this.restoreClaim(bridgeId, claimHash);
      throw error;
    }
    this.ctx.events.publish(bridge.id, { type: 'views', views: bridge.views, maxViews: bridge.maxViews });
    this.push.notify(
      bridge,
      'owner',
      bridge.mode === 'chat'
        ? { title: 'Someone joined your chat', body: 'Your secure chat is open on another device' }
        : { title: 'Your secret was opened', body: `${String(bridge.views)} of ${String(bridge.maxViews)} ${bridge.maxViews === 1 ? 'view' : 'views'} used` },
      'opened',
    );
    return { claimToken, bridge };
  }

  /**
   * Puts a claim back when its durability wait failed. The token never left the server, so the view must be free
   * for the client to try again. A failed restore can leave the view spent; the request still reports the wait.
   */
  private async restoreClaim(bridgeId: string, claimHash: string): Promise<void> {
    try {
      await this.ctx.store.update(
        bridgeId,
        { type: 'undoSpend', claimHash },
        opEnv(this.ctx),
        this.ctx.config.maxStorageBytes,
        this.ctx.config.maxRecordBytes,
      );
      await this.ctx.store.awaitDurable();
    } catch {
      // The caller reports the original wait. Trying again here would only hide that failure.
    }
  }

  /** Takes a bridge down — deleted by its owner or past its time — and tells the pages that have it open. */
  async remove(id: string): Promise<void> {
    await this.ctx.store.removeBridge(id);
    await this.ctx.store.awaitDurable();
    this.ctx.events.publish(id, { type: 'deleted' });
    this.ctx.presence.forget(id);
    await this.clearTrash().catch(() => undefined);
  }

  /** The upkeep round: expired bridges, sessions and uploads go from the store, and what they held from the blob store. */
  async sweep(scope: SweepScope = 'tick'): Promise<void> {
    try {
      for (const id of await this.ctx.store.sweep(this.ctx.clock(), opEnv(this.ctx), scope)) {
        this.ctx.events.publish(id, { type: 'deleted' });
        this.ctx.presence.forget(id);
      }
    } finally {
      // blobs of what is already removed go even when a later step of the round failed
      await this.clearTrash();
      // the same orphan pass as startup, once the install id is known, so a TTL deletion's files do not wait for a restart
      if (this.installReady) await this.deleteOldOrphans();
    }
  }

  /**
   * Deletes the blobs of everything the store has taken down. The store notes a prefix in the same step that removes
   * its record, so a delete that fails (the bucket is away) or never ran (a crash) is tried again by the next round.
   */
  async clearTrash(): Promise<void> {
    let failure: unknown;
    for (const prefix of await this.ctx.store.pendingTrash()) {
      try {
        await this.ctx.blobs.deletePrefix(prefix);
        await this.ctx.store.trashDone(prefix);
      } catch (error) {
        failure ??= error;
      }
    }
    if (failure !== undefined) throw failure instanceof Error ? failure : new Error('deleting blobs failed');
  }

  /**
   * Before the server takes requests: the same round as every 30 seconds, then orphan blob prefixes whose bridge record
   * is gone — only when the install id matches and the objects are older than the longest bridge life plus an hour.
   */
  async startup(): Promise<void> {
    await this.sweep('startup');
    await this.checkInstallId();
    this.installReady = true;
    await this.deleteOldOrphans();
  }

  /** Orphan blob prefixes whose bridge has no record, and whose newest object is older than the longest bridge life plus an hour. */
  private async deleteOldOrphans(): Promise<void> {
    const oldestKeepMs = this.ctx.config.maxTtlSeconds * 1000 + 3600 * 1000;
    const cutoff = this.ctx.clock() - oldestKeepMs;
    for (const id of await this.ctx.blobs.children('bridges/')) {
      if (!/^[A-Za-z0-9_-]+$/.test(id)) continue; // a stray entry (.DS_Store) is not a bridge's prefix
      if ((await this.ctx.store.getBridge(id, { bodies: false })) !== undefined) continue;
      const newest = await this.ctx.blobs.newest(`bridges/${id}/`);
      if (newest !== undefined && newest > cutoff) continue;
      await this.ctx.blobs.deletePrefix(`bridges/${id}/`);
    }
  }

  /**
   * MongoDB and the blob store must carry the same install id. A side without one is given the other's only while it
   * holds nothing: that is a first start cut short between the two writes, or a fresh store next to an empty one.
   * Anything else (a lost database beside live files, a wrong bucket beside live records) stops the start and deletes nothing.
   */
  private async checkInstallId(): Promise<void> {
    const { store, blobs } = this.ctx;
    const storeId = await store.getInstallId();
    const blobId = await blobs.getInstallId();
    if (storeId !== undefined && storeId === blobId) return;
    if (storeId === undefined && blobId === undefined) {
      const id = randomBytes(16).toString('base64url');
      await blobs.setInstallId(id);
      await store.setInstallId(id);
      return;
    }
    if (storeId === undefined && blobId !== undefined && (await store.stats()).bridges === 0 && (await blobs.children('bridges/')).length === 0) {
      await store.setInstallId(blobId);
      return;
    }
    if (blobId === undefined && storeId !== undefined && (await store.stats()).bridges === 0 && (await blobs.children('bridges/')).length === 0) {
      await blobs.setInstallId(storeId);
      return;
    }
    throw new Error('storage install id mismatch: MongoDB and the blob store do not belong together; refusing to start so live files are not wiped');
  }
}
