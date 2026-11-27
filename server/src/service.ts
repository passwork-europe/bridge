// SPDX-License-Identifier: AGPL-3.0-only
import type { Config } from './config.js';
import { EventHub, type Listener } from './events.js';
import { deviceLabel } from './deviceLabel.js';
import { Presence } from './presence.js';
import { noPusher, type Pusher, type PushTarget } from './push.js';
import { Bridges, type Auth, type CreatedBridge, type CreateBridgeInput } from './service/bridges.js';
import { ConnectCodes, type Joined } from './service/connect.js';
import type { ServiceContext } from './service/context.js';
import { Files, type CreateUploadInput } from './service/files.js';
import { Messages, type PostMessageInput } from './service/messages.js';
import { PushHub } from './service/pushHub.js';
import type { BlobStore } from './storage/blobs.js';
import type { BridgeStore } from './store.js';
import type { Clock } from './time.js';
import type { Bridge, BridgeMode, BridgePreview, BridgeView, ConnectSession, Message, PollResult } from './types.js';

export type { Auth, CreatedBridge, CreateBridgeInput } from './service/bridges.js';
export type { CreateUploadInput } from './service/files.js';
export type { PostMessageInput } from './service/messages.js';
export { MAX_MESSAGES_PER_BRIDGE } from './service/messages.js';
export { MAX_PUSH_PER_BRIDGE } from './service/pushHub.js';

/**
 * What the routes and the Nearby hub ask of the server's rules. It holds none itself: each capability lives in its
 * own module under `service/` (bridges, messages, files, push, connect codes) and this class hands the call on.
 */
export class BridgeService {
  readonly events = new EventHub();
  /** Who has each bridge open right now (see presence.ts). */
  private readonly presence: Presence;
  private readonly ctx: ServiceContext;
  private readonly bridges: Bridges;
  private readonly messages: Messages;
  private readonly files: Files;
  private readonly push: PushHub;
  private readonly connect: ConnectCodes;

  constructor(
    store: BridgeStore,
    blobs: BlobStore,
    config: Config,
    clock: Clock = Date.now,
    pusher: Pusher = noPusher,
  ) {
    this.presence = new Presence(clock);
    const ctx: ServiceContext = { store, blobs, config, clock, events: this.events, presence: this.presence };
    this.ctx = ctx;
    this.push = new PushHub(pusher);
    this.bridges = new Bridges(ctx, this.push);
    this.messages = new Messages(ctx, this.push, () => this.bridges.clearTrash());
    this.files = new Files(ctx);
    this.connect = new ConnectCodes(ctx, this.bridges);
  }

  // ---------------------------------------------------------------- bridges

  createBridge(input: CreateBridgeInput): Promise<CreatedBridge> {
    return this.bridges.create(input);
  }

  /** Resolves a bearer token to a role on the bridge. */
  authenticate(bridgeId: string, token: string | undefined): Promise<Auth> {
    return this.bridges.authenticate(bridgeId, token);
  }

  requireOwner(bridgeId: string, token: string | undefined): Promise<Bridge> {
    return this.bridges.requireOwner(bridgeId, token);
  }

  view(auth: Auth): Promise<BridgeView> {
    return this.bridges.view(auth);
  }

  /** For nearby: the owner check, the bridge's mode and how many views are left. */
  async ownerBridge(bridgeId: string, ownerToken: string): Promise<{ mode: BridgeMode; viewsLeft: number }> {
    const bridge = await this.bridges.requireOwner(bridgeId, ownerToken);
    return { mode: bridge.mode, viewsLeft: bridge.maxViews - bridge.views };
  }

  /** For nearby: a device handed the bridge spends a view, exactly like opening the link would. */
  async claimFor(bridgeId: string): Promise<string> {
    await this.bridges.live(bridgeId);
    return (await this.bridges.issueClaim(bridgeId)).claimToken;
  }

  /** What the link alone may show before the page is opened; spends nothing (Bridges.preview). */
  preview(bridgeId: string): Promise<BridgePreview> {
    return this.bridges.preview(bridgeId);
  }

  /** A guest opening the link spends one view and receives a claim token. */
  claim(bridgeId: string): Promise<{ claimToken: string; view: BridgeView }> {
    return this.bridges.claim(bridgeId);
  }

  deleteBridge(bridge: Bridge): Promise<void> {
    return this.bridges.remove(bridge.id);
  }

  // ---------------------------------------------------------------- push

  /** A native app on either side asks to be told when something happens on the bridge (see push.ts). */
  subscribePush(auth: Auth, target: PushTarget): Promise<void> {
    return this.push.subscribe(this.ctx, auth.bridge, auth.role, target);
  }

  // ---------------------------------------------------------------- messages and files

  postMessage(auth: Auth, input: PostMessageInput): Promise<Message> {
    return this.messages.post(auth, input);
  }

  deleteMessage(bridge: Bridge, messageId: string): Promise<void> {
    return this.messages.delete(bridge, messageId);
  }

  /** Announces a file: how many chunks and how many ciphertext bytes. */
  createUpload(auth: Auth, input: CreateUploadInput): Promise<{ uploadId: string; chunkBytes: number }> {
    return this.files.createUpload(auth, input);
  }

  /** Stores one encrypted chunk. Sending the same index again replaces it, so a failed request can simply be retried. */
  putChunk(auth: Auth, uploadId: string, rawIndex: string, data: Buffer): Promise<void> {
    return this.files.putChunk(auth, uploadId, rawIndex, data);
  }

  getChunk(auth: Auth, messageId: string, rawIndex: string): Promise<Buffer> {
    return this.files.getChunk(auth, messageId, rawIndex);
  }

  // ---------------------------------------------------------------- connect

  createConnectCode(bridge: Bridge, ownerKeyHash: string, address: string): Promise<ConnectSession> {
    return this.connect.create(bridge, ownerKeyHash, address);
  }

  joinWithCode(rawCode: string, address: string): Promise<Joined> {
    return this.connect.join(rawCode, address);
  }

  offerGuestKey(sessionId: string, pollToken: string | undefined, guestPublicKey: string, device: string | undefined, address: string): Promise<void> {
    return this.connect.offerKey(sessionId, pollToken, guestPublicKey, device, address);
  }

  revealConnectKey(bridge: Bridge, sessionId: string, ownerPublicKey: string): Promise<void> {
    return this.connect.reveal(bridge, sessionId, ownerPublicKey);
  }

  completeConnect(bridge: Bridge, sessionId: string, wrappedKey: string): Promise<void> {
    return this.connect.complete(bridge, sessionId, wrappedKey);
  }

  pollConnect(sessionId: string, pollToken: string | undefined): Promise<PollResult> {
    return this.connect.poll(sessionId, pollToken);
  }

  // ---------------------------------------------------------------- live

  /** How many streams follow a bridge right now. */
  watchers(bridgeId: string): number {
    return this.events.listenerCount(bridgeId);
  }

  /**
   * A page follows the bridge: it gets every event, and both sides learn that it is open (and on what device) at once,
   * and again when it closes.
   */
  watch(auth: Auth, device: string | undefined, listener: Listener): () => void {
    const id = auth.bridge.id;
    const unsubscribe = this.events.subscribe(id, listener);
    const leave = this.presence.join(id, auth.role, deviceLabel(device), () => {
      this.events.publish(id, { type: 'presence', ...this.presence.sides(id) });
    });
    return () => {
      unsubscribe();
      leave();
    };
  }

  // ---------------------------------------------------------------- upkeep

  sweep(): Promise<void> {
    return this.bridges.sweep();
  }

  /** Before the server takes requests: the upkeep round, and the blobs no record names (docs/decisions/0006-durable-storage.md). */
  startup(): Promise<void> {
    return this.bridges.startup();
  }

  /** Whether the stores answer: what `/api/health` reports. */
  async check(): Promise<void> {
    await this.ctx.store.ping();
    await this.ctx.blobs.check();
  }

}
