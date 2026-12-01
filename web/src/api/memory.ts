// SPDX-License-Identifier: AGPL-3.0-only
import {
  ApiError,
  type BridgeApi,
  type BridgeEvent,
  type BridgeMode,
  type BridgePreview,
  type BridgeView,
  type ChunkRef,
  type ConnectApi,
  type ConnectCode,
  type ConnectSessionRef,
  type CreatedBridge,
  type EncryptedFile,
  type GuestKeyRequest,
  type JoinRequest,
  type JoinResult,
  type Message,
  type MessageRef,
  type NearbyApi,
  type NearbyEvent,
  type NearbyOfferInput,
  type NearbyPeer,
  type NewConnectCode,
  type NewMessage,
  type OfferRef,
  type PollRequest,
  type PollResult,
  type PresenceSide,
  type Progress,
  type PushApi,
  type Role,
  type Transport,
} from './types';

import { t } from '@/i18n';
import { commitOwnerKey, randomConnectCode, randomId } from '@/crypto';
import { CHUNK_OVERHEAD, MAX_CHUNK_BYTES } from '@/lib/files';

interface StoredBridge {
  id: string;
  createdAt: string;
  expiresAt: string;
  maxViews: number;
  mode: BridgeMode;
  views: number;
  ownerToken: string;
  claimTokens: Set<string>;
  messages: Message[];
  files: Map<string, Uint8Array<ArrayBuffer>[]>;
}

interface StoredSession {
  id: string;
  bridgeId: string;
  code: string;
  codeExpiresAt: number;
  ownerKeyHash: string;
  ownerPublicKey?: string;
  guestPublicKey?: string;
  pollToken?: string;
  claimToken?: string;
  wrappedKey?: string;
}

interface MemoryPresence extends NearbyPeer {
  readonly token: string;
  readonly send: (event: NearbyEvent) => void;
}

interface MemoryOffer {
  readonly id: string;
  readonly bridgeId: string;
  readonly from: string;
  readonly to: string;
  readonly ownerKeyHash: string;
  readonly expiresAt: number;
  state: 'offered' | 'answered' | 'revealed' | 'accepted';
  guestPublicKey?: string;
}

/** Runs a synchronous rule check as a promise: thrown errors become rejections, like a server answer. */
function attempt<T>(run: () => T): Promise<T> {
  try {
    return Promise.resolve(run());
  } catch (error) {
    return Promise.reject(error instanceof Error ? error : new Error(String(error)));
  }
}

const NEARBY_NAMES = ['Teal Otter', 'Copper Lynx', 'Amber Fox', 'Silver Heron', 'Quiet Owl', 'Lucky Seal', 'Swift Wren', 'Golden Bear'] as const;

/**
 * A faithful in-memory implementation of the API rules. Used by the unit
 * tests and as the base of the demo backend; it mirrors server/src/service/.
 */
export class MemoryTransport implements Transport, BridgeApi, ConnectApi, NearbyApi, PushApi {
  readonly bridges = new Map<string, StoredBridge>();
  readonly sessions = new Map<string, StoredSession>();
  private readonly listeners = new Map<string, Set<(event: BridgeEvent) => void>>();
  now: () => number = () => Date.now();
  connectCodeTtlMs = 60_000;

  private emit(bridgeId: string, event: BridgeEvent): void {
    for (const listener of this.listeners.get(bridgeId) ?? []) listener(event);
  }

  private live(bridgeId: string): StoredBridge {
    const bridge = this.bridges.get(bridgeId);
    if (!bridge) throw new ApiError('not_found', t('apiError.notFound'), 404);
    // like the server: a bridge past its time is refused as expired until the sweep takes it down
    if (new Date(bridge.expiresAt).getTime() <= this.now()) throw new ApiError('expired', t('apiError.expired'), 410);
    return bridge;
  }

  /** Takes expired bridges down and tells whoever still watches them (the server does this on a timer). */
  sweep(): void {
    for (const bridge of [...this.bridges.values()]) {
      if (new Date(bridge.expiresAt).getTime() > this.now()) continue;
      this.bridges.delete(bridge.id);
      this.emit(bridge.id, { type: 'deleted' });
    }
  }

  private auth(bridgeId: string, token: string): { bridge: StoredBridge; role: Role } {
    const bridge = this.live(bridgeId);
    if (token === bridge.ownerToken) return { bridge, role: 'owner' };
    if (bridge.claimTokens.has(token)) return { bridge, role: 'guest' };
    throw new ApiError('forbidden', t('apiError.tokenForbidden'), 403);
  }

  private view(bridge: StoredBridge, role: Role): BridgeView {
    return { id: bridge.id, createdAt: bridge.createdAt, expiresAt: bridge.expiresAt, maxViews: bridge.maxViews, mode: bridge.mode, views: bridge.views, role, messages: [...bridge.messages] };
  }

  private issueClaim(bridge: StoredBridge): string {
    if (bridge.views >= bridge.maxViews) throw new ApiError('view_limit', t('apiError.viewLimit'), 410);
    const token = randomId(43);
    bridge.claimTokens.add(token);
    bridge.views += 1;
    this.emit(bridge.id, { type: 'views', views: bridge.views, maxViews: bridge.maxViews });
    return token;
  }

  createBridge(ttlSeconds: number, maxViews: number, mode: BridgeMode): Promise<CreatedBridge> {
    this.sweep();
    const createdAt = new Date(this.now()).toISOString();
    const bridge: StoredBridge = {
      id: randomId(27),
      createdAt,
      expiresAt: new Date(this.now() + ttlSeconds * 1000).toISOString(),
      maxViews,
      mode,
      views: 0,
      ownerToken: randomId(43),
      claimTokens: new Set(),
      messages: [],
      files: new Map(),
    };
    this.bridges.set(bridge.id, bridge);
    return Promise.resolve({ bridgeId: bridge.id, ownerToken: bridge.ownerToken, createdAt, expiresAt: bridge.expiresAt, maxViews, mode });
  }

  getBridge(bridgeId: string, token: string): Promise<BridgeView> {
    return attempt(() => {
      const { bridge, role } = this.auth(bridgeId, token);
      return this.view(bridge, role);
    });
  }

  preview(bridgeId: string): Promise<BridgePreview> {
    return attempt(() => {
      const bridge = this.live(bridgeId);
      if (bridge.views >= bridge.maxViews) throw new ApiError('view_limit', t('apiError.viewLimit'), 410);
      return {
        mode: bridge.mode,
        expiresAt: bridge.expiresAt,
        maxViews: bridge.maxViews,
        views: bridge.views,
        hasText: bridge.messages.some((message) => message.kind === 'text'),
        hasFile: bridge.messages.some((message) => message.kind === 'file'),
      };
    });
  }

  claim(bridgeId: string): Promise<{ claimToken: string; view: BridgeView }> {
    return attempt(() => {
      const bridge = this.live(bridgeId);
      const claimToken = this.issueClaim(bridge);
      return { claimToken, view: this.view(bridge, 'guest') };
    });
  }

  /** Largest file accepted, in plaintext bytes (the server default). */
  maxFileBytes = 100 * 1024 * 1024;

  private poster(bridgeId: string, token: string): { bridge: StoredBridge; role: Role } {
    const auth = this.auth(bridgeId, token);
    if (auth.bridge.mode === 'secret' && auth.role !== 'owner') throw new ApiError('forbidden', t('apiError.readOnly'), 403);
    return auth;
  }

  private publish(bridge: StoredBridge, message: Message): Message {
    bridge.messages.push(message);
    this.emit(bridge.id, { type: 'message', message });
    return message;
  }

  /** A message id is chosen by the sender and used once, as on the server. */
  private freshId(bridge: StoredBridge, id: string): string {
    if (!/^[A-Za-z0-9_-]{22}$/.test(id)) throw new ApiError('bad_request', 'id must be 22 base64url characters.', 400);
    if (bridge.messages.some((m) => m.id === id)) throw new ApiError('conflict', t('apiError.messageExists'), 409);
    return id;
  }

  postMessage(bridgeId: string, token: string, message: NewMessage): Promise<Message> {
    return attempt(() => {
      const { bridge, role } = this.poster(bridgeId, token);
      const id = this.freshId(bridge, message.id);
      return this.publish(bridge, { id, createdAt: new Date(this.now()).toISOString(), from: role, kind: 'text', body: message.body });
    });
  }

  async postFile(bridgeId: string, token: string, file: EncryptedFile, onProgress?: Progress): Promise<Message> {
    const { bridge, role } = this.poster(bridgeId, token);
    const id = this.freshId(bridge, file.id);
    if (file.size - file.chunks * CHUNK_OVERHEAD > this.maxFileBytes) throw new ApiError('payload_too_large', t('apiError.fileTooLarge'), 413);
    const parts: Uint8Array<ArrayBuffer>[] = [];
    let sent = 0;
    for (let index = 0; index < file.chunks; index += 1) {
      const bytes = await file.chunk(index);
      if (bytes.length < CHUNK_OVERHEAD || bytes.length > MAX_CHUNK_BYTES + CHUNK_OVERHEAD) throw new ApiError('bad_request', 'A chunk must be an encrypted block of up to 4 MiB.', 400);
      parts.push(bytes);
      sent += bytes.length;
      onProgress?.(sent / file.size);
    }
    bridge.files.set(id, parts);
    return this.publish(bridge, { id, createdAt: new Date(this.now()).toISOString(), from: role, kind: 'file', header: file.header, chunks: file.chunks, size: sent });
  }

  getChunk({ bridgeId, token, messageId, index }: ChunkRef): Promise<Uint8Array<ArrayBuffer>> {
    return attempt(() => {
      const { bridge } = this.auth(bridgeId, token);
      const chunk = bridge.files.get(messageId)?.[index];
      if (!chunk) throw new ApiError('not_found', t('apiError.fileNotFound'), 404);
      return chunk.slice();
    });
  }

  deleteMessage({ bridgeId, token, messageId }: MessageRef): Promise<void> {
    return attempt(() => {
      const { bridge, role } = this.auth(bridgeId, token);
      if (role !== 'owner') throw new ApiError('forbidden', t('apiError.ownerOnly'), 403);
      const index = bridge.messages.findIndex((m) => m.id === messageId);
      if (index === -1) throw new ApiError('not_found', t('apiError.messageNotFound'), 404);
      bridge.messages.splice(index, 1);
      bridge.files.delete(messageId);
      this.emit(bridge.id, { type: 'message-deleted', messageId });
    });
  }

  deleteBridge(bridgeId: string, token: string): Promise<void> {
    return attempt(() => {
      const { bridge, role } = this.auth(bridgeId, token);
      if (role !== 'owner') throw new ApiError('forbidden', t('apiError.ownerOnly'), 403);
      this.bridges.delete(bridge.id);
      this.emit(bridge.id, { type: 'deleted' });
    });
  }

  createConnectCode({ bridgeId, ownerToken, ownerKeyHash }: NewConnectCode): Promise<ConnectCode> {
    return attempt(() => {
      const { bridge, role } = this.auth(bridgeId, ownerToken);
      if (role !== 'owner') throw new ApiError('forbidden', t('apiError.ownerOnly'), 403);
      if (bridge.views >= bridge.maxViews) throw new ApiError('view_limit', t('apiError.noViewsForDevices'), 410);
      const code = randomConnectCode();
      const session: StoredSession = { id: randomId(16), bridgeId: bridge.id, code, codeExpiresAt: this.now() + this.connectCodeTtlMs, ownerKeyHash };
      this.sessions.set(session.id, session);
      return { sessionId: session.id, code, expiresAt: new Date(session.codeExpiresAt).toISOString() };
    });
  }

  private ownedSession({ bridgeId, ownerToken, sessionId }: ConnectSessionRef): { bridge: StoredBridge; session: StoredSession } {
    const { bridge, role } = this.auth(bridgeId, ownerToken);
    if (role !== 'owner') throw new ApiError('forbidden', t('apiError.ownerOnly'), 403);
    const session = this.sessions.get(sessionId);
    if (session?.bridgeId !== bridge.id) throw new ApiError('not_found', t('apiError.connectNotFound'), 404);
    return { bridge, session };
  }

  async revealConnectKey(request: ConnectSessionRef & { readonly ownerPublicKey: string }): Promise<void> {
    const { session } = this.ownedSession(request);
    if (session.guestPublicKey === undefined) throw new ApiError('bad_request', t('apiError.noDeviceJoined'), 400);
    if (session.ownerPublicKey !== undefined) throw new ApiError('conflict', t('apiError.keyAlreadyShown'), 409);
    if ((await commitOwnerKey('connect', request.ownerPublicKey)) !== session.ownerKeyHash) throw new ApiError('bad_request', 'ownerPublicKey does not match the code.', 400);
    session.ownerPublicKey = request.ownerPublicKey;
  }

  completeConnect(request: ConnectSessionRef & { readonly wrappedKey: string }): Promise<void> {
    return attempt(() => {
      const { bridge, session } = this.ownedSession(request);
      if (session.wrappedKey !== undefined) throw new ApiError('conflict', t('apiError.keyAlreadyHandedOver'), 409);
      if (session.guestPublicKey === undefined || session.ownerPublicKey === undefined) throw new ApiError('bad_request', t('apiError.showKeyFirst'), 400);
      // handing the key over spends the view (a device the owner refuses costs nothing)
      session.claimToken = this.issueClaim(bridge);
      session.wrappedKey = request.wrappedKey;
    });
  }

  joinWithCode({ code: rawCode }: JoinRequest): Promise<JoinResult> {
    return attempt(() => {
      const code = rawCode.toUpperCase().replace(/[^A-Z]/g, '');
      const invalid = new ApiError('code_invalid', t('apiError.codeInvalid'), 404);
      const session = [...this.sessions.values()].find((s) => s.code === code && s.pollToken === undefined);
      if (!session || session.codeExpiresAt <= this.now()) throw invalid;
      const bridge = this.live(session.bridgeId);
      if (bridge.views >= bridge.maxViews) throw new ApiError('view_limit', t('apiError.viewLimit'), 410);
      session.pollToken = randomId(43);
      return { sessionId: session.id, pollToken: session.pollToken, ownerKeyHash: session.ownerKeyHash };
    });
  }

  sendGuestKey({ sessionId, pollToken, publicKey, device }: GuestKeyRequest): Promise<void> {
    return attempt(() => {
      const session = this.sessions.get(sessionId);
      if (!session?.pollToken) throw new ApiError('not_found', t('apiError.connectNotFound'), 404);
      if (session.pollToken !== pollToken) throw new ApiError('forbidden', t('apiError.tokenMismatch'), 403);
      if (session.guestPublicKey !== undefined) throw new ApiError('conflict', t('apiError.alreadySentKey'), 409);
      session.guestPublicKey = publicKey;
      // everyone in this process is on “the same network”
      this.emit(session.bridgeId, { type: 'connect-request', sessionId: session.id, guestPublicKey: publicKey, device: device.trim().slice(0, 60) || 'Another device', sameNetwork: true });
    });
  }

  pollConnect({ sessionId, pollToken }: PollRequest): Promise<PollResult> {
    return attempt((): PollResult => {
      const session = this.sessions.get(sessionId);
      if (!session?.pollToken) throw new ApiError('not_found', t('apiError.connectNotFound'), 404);
      if (session.pollToken !== pollToken) throw new ApiError('forbidden', t('apiError.tokenMismatch'), 403);
      const { ownerPublicKey } = session;
      if (ownerPublicKey === undefined) return { status: 'waiting' };
      if (session.wrappedKey === undefined || session.claimToken === undefined) return { status: 'revealed', ownerPublicKey };
      this.sessions.delete(sessionId);
      return { status: 'ready', bridgeId: session.bridgeId, ownerPublicKey, wrappedKey: session.wrappedKey, claimToken: session.claimToken };
    });
  }

  // ---------------------------------------------------------------- nearby
  // Everyone in this process is on “the same network”; the rules mirror server/src/nearby.ts.

  readonly presences = new Map<string, MemoryPresence>();
  readonly offers = new Map<string, MemoryOffer>();

  nearby(device: string, preferredName: string | null, onEvent: (event: NearbyEvent) => void): () => void {
    const taken = new Set([...this.presences.values()].map((p) => p.name));
    const name = preferredName !== null && (NEARBY_NAMES as readonly string[]).includes(preferredName) && !taken.has(preferredName) ? preferredName : (NEARBY_NAMES.find((n) => !taken.has(n)) ?? `Device ${randomId(4)}`);
    const presence: MemoryPresence = { id: randomId(9), name, device, token: randomId(43), send: onEvent };
    this.presences.set(presence.id, presence);
    let left = false;
    // Like a network round trip: the page hears about itself and the others a moment later.
    setTimeout(() => {
      if (left) return;
      onEvent({ type: 'connection', online: true });
      onEvent({ type: 'hello', me: { id: presence.id, name, device }, token: presence.token });
      this.announce();
    }, 0);
    return () => {
      left = true;
      this.presences.delete(presence.id);
      for (const offer of [...this.offers.values()]) if (offer.from === presence.id || offer.to === presence.id) this.closeOffer(offer, 'gone');
      this.announce();
    };
  }

  private announce(): void {
    const all = [...this.presences.values()];
    for (const presence of all) {
      presence.send({ type: 'peers', peers: all.filter((p) => p.id !== presence.id).map(({ id, name, device }) => ({ id, name, device })) });
    }
  }

  private presenceBy(token: string): MemoryPresence {
    const presence = [...this.presences.values()].find((p) => p.token === token);
    if (!presence) throw new ApiError('forbidden', t('apiError.notNearby'), 403);
    return presence;
  }

  private openOffer(offerId: string): MemoryOffer {
    const offer = this.offers.get(offerId);
    if (!offer || offer.expiresAt <= this.now()) throw new ApiError('not_found', t('apiError.offerClosed'), 404);
    return offer;
  }

  private closeOffer(offer: MemoryOffer, reason: 'declined' | 'cancelled' | 'expired' | 'gone' | 'view_limit'): void {
    if (!this.offers.delete(offer.id)) return;
    const event: NearbyEvent = { type: 'closed', offerId: offer.id, reason };
    this.presences.get(offer.from)?.send(event);
    this.presences.get(offer.to)?.send(event);
  }

  nearbyOffer(token: string, input: NearbyOfferInput): Promise<{ offerId: string; expiresAt: string }> {
    return attempt(() => {
      const from = this.presenceBy(token);
      const target = this.presences.get(input.to);
      if (!target || target.id === from.id) throw new ApiError('not_found', t('apiError.deviceGone'), 404);
      const { bridge, role } = this.auth(input.bridgeId, input.ownerToken);
      if (role !== 'owner') throw new ApiError('forbidden', t('apiError.ownerOnly'), 403);
      if (bridge.views >= bridge.maxViews) throw new ApiError('view_limit', t('apiError.noViewsForDevices'), 410);
      for (const offer of [...this.offers.values()]) if (offer.from === from.id && offer.to === target.id) this.closeOffer(offer, 'cancelled');
      const offer: MemoryOffer = { id: randomId(12), bridgeId: bridge.id, from: from.id, to: target.id, ownerKeyHash: input.ownerKeyHash, expiresAt: this.now() + 120_000, state: 'offered' };
      this.offers.set(offer.id, offer);
      const expiresAt = new Date(offer.expiresAt).toISOString();
      target.send({ type: 'offer', offerId: offer.id, from: { id: from.id, name: from.name, device: from.device }, ownerKeyHash: input.ownerKeyHash, mode: bridge.mode, expiresAt });
      return { offerId: offer.id, expiresAt };
    });
  }

  nearbyAnswer({ token, offerId, guestPublicKey }: OfferRef & { readonly guestPublicKey: string }): Promise<void> {
    return attempt(() => {
      const me = this.presenceBy(token);
      const offer = this.openOffer(offerId);
      if (offer.to !== me.id) throw new ApiError('forbidden', t('apiError.offerNotForDevice'), 403);
      if (offer.state !== 'offered') throw new ApiError('conflict', t('apiError.offerAnswered'), 409);
      offer.state = 'answered';
      offer.guestPublicKey = guestPublicKey;
      this.presences.get(offer.from)?.send({ type: 'answer', offerId, guestPublicKey });
    });
  }

  nearbyReveal({ token, offerId, ownerPublicKey }: OfferRef & { readonly ownerPublicKey: string }): Promise<void> {
    return attempt(() => {
      const me = this.presenceBy(token);
      const offer = this.openOffer(offerId);
      if (offer.from !== me.id) throw new ApiError('forbidden', t('apiError.onlyOffererReveals'), 403);
      if (offer.state !== 'answered') throw new ApiError('conflict', t('apiError.notAnsweredYet'), 409);
      offer.state = 'revealed';
      this.presences.get(offer.to)?.send({ type: 'reveal', offerId, ownerPublicKey });
    });
  }

  nearbyAccept({ token, offerId }: OfferRef): Promise<void> {
    return attempt(() => {
      const me = this.presenceBy(token);
      const offer = this.openOffer(offerId);
      if (offer.to !== me.id) throw new ApiError('forbidden', t('apiError.offerNotForDevice'), 403);
      if (offer.state !== 'revealed') throw new ApiError('conflict', t('apiError.compareEmoji'), 409);
      offer.state = 'accepted';
      this.presences.get(offer.from)?.send({ type: 'accepted', offerId });
    });
  }

  nearbyDecline({ token, offerId }: OfferRef): Promise<void> {
    return attempt(() => {
      const me = this.presenceBy(token);
      const offer = this.offers.get(offerId);
      if (!offer) return;
      if (offer.to !== me.id && offer.from !== me.id) throw new ApiError('forbidden', t('apiError.offerNotForDevice'), 403);
      this.closeOffer(offer, offer.to === me.id ? 'declined' : 'cancelled');
    });
  }

  nearbyKey({ token, offerId, ownerToken, wrappedKey }: OfferRef & { readonly ownerToken: string; readonly wrappedKey: string }): Promise<void> {
    return attempt(() => {
      const me = this.presenceBy(token);
      const offer = this.openOffer(offerId);
      if (offer.from !== me.id) throw new ApiError('forbidden', t('apiError.onlyOffererCompletes'), 403);
      if (offer.state !== 'accepted') throw new ApiError('conflict', t('apiError.notAcceptedYet'), 409);
      const { bridge, role } = this.auth(offer.bridgeId, ownerToken);
      if (role !== 'owner') throw new ApiError('forbidden', t('apiError.ownerOnly'), 403);
      let claimToken: string;
      try {
        claimToken = this.issueClaim(bridge);
      } catch (error) {
        if (error instanceof ApiError && error.code === 'view_limit') this.closeOffer(offer, 'view_limit');
        throw error;
      }
      this.offers.delete(offer.id);
      this.presences.get(offer.to)?.send({ type: 'ready', offerId, bridgeId: bridge.id, wrappedKey, claimToken });
    });
  }

  /** Notifications need the native app and APNs: in memory they are accepted for an open bridge and go nowhere. */
  subscribePush(bridgeId: string, token: string): Promise<void> {
    return attempt(() => {
      this.auth(bridgeId, token);
    });
  }

  subscribe(bridgeId: string, token: string, onEvent: (event: BridgeEvent) => void, device?: string): () => void {
    let set = this.listeners.get(bridgeId);
    if (!set) {
      set = new Set();
      this.listeners.set(bridgeId, set);
    }
    // as on the server, the stream is for token holders only: a stale token gets no events at all
    let role: Role;
    try {
      role = this.auth(bridgeId, token).role;
    } catch {
      queueMicrotask(() => {
        onEvent({ type: 'connection', online: false });
      });
      return () => undefined;
    }
    set.add(onEvent);
    const id = Symbol('stream');
    queueMicrotask(() => {
      onEvent({ type: 'connection', online: true });
      this.comeAndGo(bridgeId, id, { role, device: device ?? null });
    });
    return () => {
      set.delete(onEvent);
      this.comeAndGo(bridgeId, id, null);
    };
  }

  /** Who has each bridge open, as the server's presence keeps it (see server/src/presence.ts). */
  private readonly rooms = new Map<string, { open: Map<symbol, { role: Role; device: string | null }>; last: Record<Role, { device: string | null; changedAt: string | null }> }>();

  private comeAndGo(bridgeId: string, id: symbol, stream: { role: Role; device: string | null } | null): void {
    const room = this.rooms.get(bridgeId) ?? { open: new Map<symbol, { role: Role; device: string | null }>(), last: { owner: { device: null, changedAt: null }, guest: { device: null, changedAt: null } } };
    this.rooms.set(bridgeId, room);
    const role = stream?.role ?? room.open.get(id)?.role;
    if (role === undefined) return;
    const online = (r: Role): boolean => [...room.open.values()].some((s) => s.role === r);
    const before = online(role);
    if (stream) room.open.set(id, stream);
    else room.open.delete(id);
    const after = online(role);
    const device = stream?.device ?? null;
    room.last[role] = { device: device ?? room.last[role].device, changedAt: before === after ? room.last[role].changedAt : new Date(this.now()).toISOString() };
    const side = (r: Role): PresenceSide => ({ online: online(r), device: room.last[r].device, changedAt: room.last[r].changedAt });
    this.emit(bridgeId, { type: 'presence', owner: side('owner'), guest: side('guest') });
  }
}
