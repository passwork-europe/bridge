// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Nearby: devices on the same network find each other and hand a bridge over
 * without a link or a code.
 *
 * Every open Bridge page holds a presence: an event stream that lives as long
 * as the page does. Presences are grouped into rooms by network address —
 * the IPv4 address, or the /64 prefix of an IPv6 one — so a device only ever
 * sees the others behind the same router. Each presence gets a made-up name
 * (“Teal Otter”) and carries the device type the page reports
 * (“iPhone · Safari”); nothing else about it is shared.
 *
 * Handing a bridge over is the connect-code exchange without the code:
 *
 *   1. the owner offers the bridge to a device in the room and publishes only
 *      a commitment to its public key, a SHA-256 hash (`offer`);
 *   2. that device answers with its own public key (`answer`);
 *   3. the owner now reveals its public key (`reveal`); the server checks it
 *      against the commitment and the device checks it again; both pages show
 *      the same four emoji, derived from both keys;
 *   4. the person on that device compares the emoji and accepts (`accepted`);
 *   5. the owner wraps the bridge key for it (`key`); the server spends a view
 *      for the new device and passes the wrapped key and a claim token on
 *      (`ready`).
 *
 * The server relays public keys and the wrapped key only; it never sees the
 * bridge key. The commitment is what makes the emoji check binding: a server
 * that wants to stand in between has to fix its key for the device before it
 * has seen the owner's real key, so it cannot search for a pair of keys that
 * shows the same emoji on both screens; it has one try per offer the person
 * answers, about one in 16 777 216 each. The clients enforce what the server
 * cannot: the owner wraps the key only after its person pressed “They match”,
 * and a device opens nothing it was sent before its person pressed Accept.
 *
 * A native app that allows notifications gives its device token when it
 * joins. When the app goes to the background or closes, its presence falls
 * asleep instead of leaving: it stays in the room for `ASLEEP_MS`, an offer to
 * it arrives as a notification, and the app opening again with the same token
 * wakes it — same name, same id — and gets the offers waiting for it.
 */

import { createHash, randomInt } from 'node:crypto';
import { isIPv6 } from 'node:net';

import { deviceLabel } from './deviceLabel.js';
import { ApiError, badRequest } from './errors.js';
import { isGuestPublicKey, isKeyCommitment, isOwnerPublicKey, isWrappedKey, keyCommitment, NEARBY_COMMIT_LABEL } from './exchangeKeys.js';
import { hashToken, randomId, randomToken } from './ids.js';
import { noPusher, type Pusher, type PushTarget } from './push.js';
import type { BridgeMode, NearbyCloseReason as CloseReason, NearbyEvent, NearbyPeer } from '@passwork-bridge/shared';
import { isoOf } from './time.js';

export type { NearbyCloseReason as CloseReason, NearbyEvent, NearbyPeer } from '@passwork-bridge/shared';

type Send = (event: NearbyEvent) => void;

interface Presence extends NearbyPeer {
  readonly room: string;
  tokenHash: string;
  send: Send;
  /** Where to notify this device, when it is a native app that allows notifications. */
  readonly push: PushTarget | null;
  /** Asleep until this time: the app is not open, but an offer still reaches it as a notification. */
  asleepUntil: number | null;
}

type OfferState = 'offered' | 'answered' | 'revealed' | 'accepted';

interface Offer {
  readonly id: string;
  readonly bridgeId: string;
  readonly from: string;
  readonly to: string;
  /** SHA-256 commitment to the owner's public key, published with the offer. */
  readonly ownerKeyHash: string;
  readonly expiresAt: number;
  readonly mode: BridgeMode;
  state: OfferState;
  guestPublicKey?: string;
}

/** What the hub needs from the bridge service: the owner check and a claim for the new device. */
export interface NearbyBridges {
  /** Throws unless the token is the owner token of a live bridge; tells its mode and whether a view is left. */
  ownerBridge(bridgeId: string, ownerToken: string): Promise<{ readonly mode: BridgeMode; readonly viewsLeft: number }>;
  /** Spends a view of the bridge for a new device and returns its claim token. */
  claimFor(bridgeId: string): Promise<string>;
}

/** At most this many devices with a page open in one room; more and the newest are turned away. Sleeping apps do not count. */
export const ROOM_MAX = 32;
/**
 * At most this many sleeping apps per room. A device token is never checked, so anyone can make an app that
 * sleeps; when the room is full of sleepers the oldest makes way, so a crowd of them cannot fill the room for good.
 */
export const SLEEPERS_PER_ROOM = 8;
/** A notification for an offer from the same device to the same app is sent at most this often. */
export const PUSH_PAIR_COOLDOWN_MS = 60 * 1000;
/** At most this many notifications to one app, and from one device, per hour. */
export const PUSH_PER_HOUR = 6;
/** Devices with a page open over all networks at most; past it newcomers are turned away whatever their network. */
export const NEARBY_MAX_DEVICES = 10_000;
/** Sleeping apps over all networks at most (a device token is never checked, so they are free to make); the oldest make way. */
export const NEARBY_MAX_SLEEPERS = 2_000;
/** An offer not taken up within this long expires. */
export const OFFER_TTL_MS = 2 * 60 * 1000;
/** At most this many offers open from one device at a time. */
export const OFFERS_PER_DEVICE = 3;
/** An app that allows notifications stays in its room this long after it closes. */
export const ASLEEP_MS = 6 * 60 * 60 * 1000;

const NOOP: Send = () => undefined;

const ADJECTIVES = [
  'Amber', 'Azure', 'Brave', 'Bright', 'Calm', 'Clever', 'Copper', 'Coral', 'Crimson', 'Gentle', 'Golden', 'Happy', 'Indigo', 'Ivory', 'Jade', 'Lively',
  'Lucky', 'Lunar', 'Mellow', 'Misty', 'Noble', 'Olive', 'Quick', 'Quiet', 'Rapid', 'Rosy', 'Ruby', 'Sandy', 'Silver', 'Sunny', 'Swift', 'Teal',
] as const;
const ANIMALS = [
  'Badger', 'Bear', 'Beaver', 'Bison', 'Crane', 'Deer', 'Dolphin', 'Eagle', 'Falcon', 'Ferret', 'Finch', 'Fox', 'Gecko', 'Heron', 'Ibis', 'Koala',
  'Lark', 'Lemur', 'Lynx', 'Marten', 'Moose', 'Otter', 'Owl', 'Panda', 'Puffin', 'Quail', 'Raven', 'Robin', 'Seal', 'Swan', 'Tiger', 'Wren',
] as const;

const NAME = /^[A-Z][a-z]+ [A-Z][a-z]+$/;

/**
 * The room of a network address: an IPv4 address as it is, an IPv6 address by
 * its /64 prefix (devices on one network share the prefix but pick their own
 * host part). Hashed, so the hub never keeps addresses.
 */
export function roomOf(ip: string): string {
  let key = ip.trim().toLowerCase();
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(key);
  if (mapped?.[1] !== undefined) {
    key = mapped[1];
  } else if (isIPv6(key)) {
    const [head = '', tail = ''] = key.split('::');
    const left = head === '' ? [] : head.split(':');
    const right = tail === '' ? [] : tail.split(':');
    const full = key.includes('::') ? [...left, ...Array<string>(8 - left.length - right.length).fill('0'), ...right] : left;
    key = full
      .slice(0, 4)
      .map((group) => Number.parseInt(group, 16).toString(16))
      .join(':');
  }
  return createHash('sha256').update(`nearby:${key}`).digest('base64url');
}

export class NearbyHub {
  private readonly presences = new Map<string, Presence>();
  private readonly rooms = new Map<string, Set<string>>();
  private readonly offers = new Map<string, Offer>();
  /** Offers whose key is being handed over right now: the store is asked, and a second request must not follow. */
  private readonly delivering = new Set<string>();
  /** Presence ids by the hash of their token, so a token is checked in one lookup. */
  private readonly byTokenHash = new Map<string, string>();
  /** Open offer ids of each presence, as sender or as target, so closing a presence's offers never scans all of them. */
  private readonly offersOfPresence = new Map<string, Set<string>>();
  /** Presence ids by device token, for the apps that gave one. */
  private readonly byDeviceToken = new Map<string, Set<string>>();
  /** The sleeping apps, oldest first: a presence falls asleep for `ASLEEP_MS` from the moment it does, so the order of falling asleep is the order of waking time. */
  private readonly sleeping = new Set<string>();
  private readonly sleepingInRoom = new Map<string, Set<string>>();
  /** Presences with a page open, kept as a count so a join at the cap costs nothing. */
  private awakeCount = 0;
  /** When each notification went out, by pair, by target and by sender, for the limits above. */
  private readonly pushedPairs = new Map<string, number>();
  private readonly pushedTo = new Map<string, number[]>();
  private readonly pushedFrom = new Map<string, number[]>();

  constructor(
    private readonly bridges: NearbyBridges,
    private readonly now: () => number = () => Date.now(),
    private readonly pusher: Pusher = noPusher,
  ) {}

  /**
   * A page opens its presence. Returns the presence id; `hello` and `peers`
   * go out through `send` at once. Throws `nearby_full` when the room is full.
   */
  join(ip: string, device: unknown, preferredName: unknown, send: Send, push: PushTarget | null = null): string {
    const room = roomOf(ip);
    if (push !== null) {
      const woken = this.wake(room, push, send);
      if (woken !== null) return woken;
    }
    if (this.awakeCount >= NEARBY_MAX_DEVICES) throw new ApiError('nearby_full', 'Nearby is very busy right now. Use the link, the QR code or the connect code instead.');
    const members = this.rooms.get(room) ?? new Set<string>();
    if (this.awakeIn(members) >= ROOM_MAX) throw new ApiError('nearby_full', 'Too many devices on this network are looking right now.');
    const taken = new Set([...members].map((id) => this.presences.get(id)?.name));
    const name = typeof preferredName === 'string' && NAME.test(preferredName) && !taken.has(preferredName) && this.isOurName(preferredName) ? preferredName : this.freshName(taken);
    const token = randomToken();
    const presence: Presence = { id: randomId(9), name, device: deviceLabel(device) ?? 'Device', room, tokenHash: hashToken(token), send, push, asleepUntil: null };
    this.presences.set(presence.id, presence);
    this.awakeCount += 1;
    this.byTokenHash.set(presence.tokenHash, presence.id);
    if (push !== null) this.indexDeviceToken(push.token, presence.id);
    members.add(presence.id);
    this.rooms.set(room, members);
    send({ type: 'hello', me: this.peerOf(presence), token });
    this.announce(room);
    return presence.id;
  }

  /**
   * The page went away: its offers close and the room hears about it. An app that allows notifications falls
   * asleep instead: offers to it stay open, offers from it close.
   */
  leave(presenceId: string): void {
    const presence = this.presences.get(presenceId);
    if (!presence) return;
    const token = presence.push?.token;
    const reopened = token !== undefined && [...(this.byDeviceToken.get(token) ?? [])].some((id) => id !== presenceId && this.presences.get(id)?.asleepUntil === null);
    // the app reconnected before its old stream closed: the old presence simply goes
    if (presence.push !== null && presence.asleepUntil === null && !reopened) {
      this.makeRoomForSleeper(presence.room);
      presence.asleepUntil = this.now() + ASLEEP_MS;
      this.awakeCount -= 1;
      presence.send = NOOP;
      this.byTokenHash.delete(presence.tokenHash);
      this.sleeping.add(presenceId);
      this.sleepersOf(presence.room).add(presenceId);
      for (const offer of this.offersOf(presenceId)) {
        // an exchange half done needs both screens; a fresh offer to it waits for the notification to be answered
        if (offer.from === presenceId || offer.state !== 'offered') this.close(offer, 'gone');
      }
      return;
    }
    this.remove(presence);
  }

  private remove(presence: Presence): void {
    const presenceId = presence.id;
    if (this.presences.delete(presenceId) && presence.asleepUntil === null) this.awakeCount -= 1;
    this.byTokenHash.delete(presence.tokenHash);
    this.sleeping.delete(presenceId);
    this.wakeInRoom(presence.room, presenceId);
    if (presence.push !== null) {
      const ids = this.byDeviceToken.get(presence.push.token);
      ids?.delete(presenceId);
      if (ids?.size === 0) this.byDeviceToken.delete(presence.push.token);
    }
    const members = this.rooms.get(presence.room);
    members?.delete(presenceId);
    if (members?.size === 0) this.rooms.delete(presence.room);
    for (const offer of this.offersOf(presenceId)) this.close(offer, 'gone');
    this.offersOfPresence.delete(presenceId);
    this.announce(presence.room);
  }

  /** The owner offers a bridge to a device in the same room. */
  async offer(token: string | undefined, input: { to?: unknown; bridgeId?: unknown; ownerToken?: unknown; ownerKeyHash?: unknown }): Promise<{ offerId: string; expiresAt: string }> {
    const from = this.byToken(token);
    const { to, bridgeId, ownerToken, ownerKeyHash } = input;
    if (typeof to !== 'string' || typeof bridgeId !== 'string' || typeof ownerToken !== 'string') throw badRequest('to, bridgeId and ownerToken are required');
    if (!isKeyCommitment(ownerKeyHash)) throw badRequest('ownerKeyHash is not a valid key commitment');
    const target = this.presences.get(to);
    if (target?.room !== from.room || target.id === from.id) throw new ApiError('not_found', 'That device is no longer nearby.');
    const bridge = await this.bridges.ownerBridge(bridgeId, ownerToken);
    // the store was asked, and the world moved on meanwhile: the device may have left
    if (this.presences.get(to) !== target || this.presences.get(from.id) !== from) throw new ApiError('not_found', 'That device is no longer nearby.');
    if (bridge.viewsLeft <= 0) throw new ApiError('view_limit', 'No views left for new devices.');
    // One open offer per pair: a new one replaces the old; and only a few at a time from one device.
    for (const offer of this.offersOf(from.id)) {
      if (offer.from === from.id && offer.to === target.id) this.close(offer, 'cancelled');
    }
    if (this.offersOf(from.id).filter((offer) => offer.from === from.id).length >= OFFERS_PER_DEVICE) {
      throw new ApiError('rate_limited', 'Wait for the other offers to be answered.');
    }
    const offer: Offer = { id: randomId(12), bridgeId, from: from.id, to: target.id, ownerKeyHash, expiresAt: this.now() + OFFER_TTL_MS, state: 'offered', mode: bridge.mode };
    this.addOffer(offer);
    const expiresAt = isoOf(offer.expiresAt);
    target.send(this.offerEvent(offer, from));
    // the app shows it as a notification when it is not in front (or asleep), and keeps quiet when it is
    if (target.push !== null && this.mayPush(from.id, target.id)) {
      this.pusher.send(target.push, {
        title: `${from.name} nearby`,
        body: `Wants to send you ${bridge.mode === 'chat' ? 'a secure chat' : 'a secret'}. Open Bridge to compare the emoji`,
        data: { offerId: offer.id, event: 'nearby' },
        // one notification per pair: a newer offer replaces the one still on the screen
        collapseId: `nearby-${from.id}-${target.id}`,
        ttlSeconds: Math.floor(OFFER_TTL_MS / 1000),
      });
    }
    return { offerId: offer.id, expiresAt };
  }

  /** The device offered to sends its public key, so both can show the emoji. */
  answer(token: string | undefined, offerId: string, guestPublicKey: unknown): void {
    const me = this.byToken(token);
    const offer = this.openOffer(offerId);
    if (offer.to !== me.id) throw new ApiError('forbidden', 'This offer is not for this device.');
    if (offer.state !== 'offered') throw new ApiError('conflict', 'This offer was already answered.');
    if (!isGuestPublicKey(guestPublicKey)) throw badRequest('guestPublicKey is not a valid public key');
    offer.state = 'answered';
    offer.guestPublicKey = guestPublicKey;
    this.presences.get(offer.from)?.send({ type: 'answer', offerId, guestPublicKey });
  }

  /** The owner shows its public key now that the device has answered; it must be the one committed to. */
  reveal(token: string | undefined, offerId: string, ownerPublicKey: unknown): void {
    const me = this.byToken(token);
    const offer = this.openOffer(offerId);
    if (offer.from !== me.id) throw new ApiError('forbidden', 'Only the device that made the offer can reveal its key.');
    if (offer.state !== 'answered') throw new ApiError('conflict', 'The other device has not answered yet.');
    if (!isOwnerPublicKey(ownerPublicKey)) throw badRequest('ownerPublicKey is not a valid public key');
    if (keyCommitment(NEARBY_COMMIT_LABEL, ownerPublicKey) !== offer.ownerKeyHash) throw badRequest('ownerPublicKey does not match the offer');
    offer.state = 'revealed';
    this.presences.get(offer.to)?.send({ type: 'reveal', offerId, ownerPublicKey });
  }

  /** The person on that device compared the emoji and accepts. */
  accept(token: string | undefined, offerId: string): void {
    const me = this.byToken(token);
    const offer = this.openOffer(offerId);
    if (offer.to !== me.id) throw new ApiError('forbidden', 'This offer is not for this device.');
    if (offer.state !== 'revealed') throw new ApiError('conflict', 'Compare the emoji before accepting the offer.');
    offer.state = 'accepted';
    this.presences.get(offer.from)?.send({ type: 'accepted', offerId });
  }

  /** Either side calls it off: the device offered to declines, the owner cancels. */
  decline(token: string | undefined, offerId: string): void {
    const me = this.byToken(token);
    const offer = this.offers.get(offerId);
    if (!offer) return;
    if (offer.to !== me.id && offer.from !== me.id) throw new ApiError('forbidden', 'This offer is not for this device.');
    this.close(offer, offer.to === me.id ? 'declined' : 'cancelled');
  }

  /** The owner hands the wrapped key over; the new device gets it with a claim token. */
  async deliver(token: string | undefined, offerId: string, input: { ownerToken?: unknown; wrappedKey?: unknown }): Promise<void> {
    const me = this.byToken(token);
    const offer = this.openOffer(offerId);
    if (offer.from !== me.id) throw new ApiError('forbidden', 'Only the device that made the offer can complete it.');
    if (offer.state !== 'accepted') throw new ApiError('conflict', 'The other device has not accepted yet.');
    const { ownerToken, wrappedKey } = input;
    if (typeof ownerToken !== 'string') throw badRequest('ownerToken is required');
    if (!isWrappedKey(wrappedKey)) throw badRequest('wrappedKey is not a valid wrapped key');
    // The store is asked twice below, so a second request for the same offer must not start meanwhile: it would spend a second view.
    if (this.delivering.has(offerId)) throw new ApiError('conflict', 'This offer is being completed already.');
    this.delivering.add(offerId);
    let claimToken: string;
    try {
      await this.bridges.ownerBridge(offer.bridgeId, ownerToken);
      claimToken = await this.bridges.claimFor(offer.bridgeId);
    } catch (error) {
      if (error instanceof ApiError && error.code === 'view_limit' && this.offers.has(offerId)) this.close(offer, 'view_limit');
      throw error;
    } finally {
      this.delivering.delete(offerId);
    }
    // the offer may have closed while the store answered (expired, cancelled, a device left): the view is spent, but nobody may use it
    if (!this.offers.has(offerId)) throw new ApiError('not_found', 'This offer is gone.');
    this.dropOffer(offer);
    this.presences.get(offer.to)?.send({ type: 'ready', offerId, bridgeId: offer.bridgeId, wrappedKey, claimToken });
  }

  /** Offers past their time close on both sides; apps asleep past their time leave their room. */
  sweep(): void {
    const now = this.now();
    const hourAgo = now - 60 * 60 * 1000;
    for (const [pair, at] of this.pushedPairs) if (at <= now - PUSH_PAIR_COOLDOWN_MS) this.pushedPairs.delete(pair);
    for (const log of [this.pushedTo, this.pushedFrom]) {
      for (const [id, times] of log) {
        const recent = times.filter((time) => time > hourAgo);
        if (recent.length === 0) log.delete(id);
        else log.set(id, recent);
      }
    }
    for (const offer of [...this.offers.values()]) {
      if (offer.expiresAt <= now) this.close(offer, 'expired');
    }
    // the sleepers are in the order they fell asleep, which is the order they are due: stop at the first not yet due
    for (const id of [...this.sleeping]) {
      const presence = this.presences.get(id);
      if (presence === undefined) continue;
      if ((presence.asleepUntil ?? 0) > now) break;
      this.remove(presence);
    }
  }

  stats(): { devices: number; offers: number } {
    return { devices: this.presences.size, offers: this.offers.size };
  }

  // ---------------------------------------------------------------- internals

  /** Devices with a page open in a room, not the apps asleep in it. */
  private awakeIn(members: ReadonlySet<string>): number {
    let count = 0;
    for (const id of members) if (this.presences.get(id)?.asleepUntil === null) count += 1;
    return count;
  }

  private sleepersOf(room: string): Set<string> {
    let ids = this.sleepingInRoom.get(room);
    if (ids === undefined) {
      ids = new Set();
      this.sleepingInRoom.set(room, ids);
    }
    return ids;
  }

  /** Takes a presence off its room's list of sleepers, and the room's entry with the last one, so no network is remembered for nothing. */
  private wakeInRoom(room: string, presenceId: string): void {
    const ids = this.sleepingInRoom.get(room);
    if (ids === undefined) return;
    ids.delete(presenceId);
    if (ids.size === 0) this.sleepingInRoom.delete(room);
  }

  /** An app is about to fall asleep: when its room or the whole hub already holds its share of sleepers, the oldest leave. */
  private makeRoomForSleeper(room: string): void {
    const inRoom = [...this.sleepersOf(room)];
    for (const id of inRoom.slice(0, Math.max(0, inRoom.length - SLEEPERS_PER_ROOM + 1))) this.removeById(id);
    const all = [...this.sleeping];
    for (const id of all.slice(0, Math.max(0, all.length - NEARBY_MAX_SLEEPERS + 1))) this.removeById(id);
  }

  private removeById(id: string): void {
    const presence = this.presences.get(id);
    if (presence !== undefined) this.remove(presence);
  }

  private indexDeviceToken(token: string, presenceId: string): void {
    const ids = this.byDeviceToken.get(token) ?? new Set<string>();
    ids.add(presenceId);
    this.byDeviceToken.set(token, ids);
  }

  private addOffer(offer: Offer): void {
    this.offers.set(offer.id, offer);
    for (const presenceId of [offer.from, offer.to]) {
      const ids = this.offersOfPresence.get(presenceId) ?? new Set<string>();
      ids.add(offer.id);
      this.offersOfPresence.set(presenceId, ids);
    }
  }

  private dropOffer(offer: Offer): boolean {
    for (const presenceId of [offer.from, offer.to]) this.offersOfPresence.get(presenceId)?.delete(offer.id);
    return this.offers.delete(offer.id);
  }

  /** The open offers a presence is in, as sender or as target. */
  private offersOf(presenceId: string): Offer[] {
    const found: Offer[] = [];
    for (const id of this.offersOfPresence.get(presenceId) ?? []) {
      const offer = this.offers.get(id);
      if (offer !== undefined) found.push(offer);
    }
    return found;
  }

  /** Whether a notification may go out for this offer now; counts it if so. A refused one is still an offer, just silent. */
  private mayPush(fromId: string, toId: string): boolean {
    const now = this.now();
    const hourAgo = now - 60 * 60 * 1000;
    const pair = `${fromId}>${toId}`;
    const last = this.pushedPairs.get(pair);
    const to = (this.pushedTo.get(toId) ?? []).filter((time) => time > hourAgo);
    const from = (this.pushedFrom.get(fromId) ?? []).filter((time) => time > hourAgo);
    if ((last !== undefined && now - last < PUSH_PAIR_COOLDOWN_MS) || to.length >= PUSH_PER_HOUR || from.length >= PUSH_PER_HOUR) return false;
    this.pushedPairs.set(pair, now);
    this.pushedTo.set(toId, [...to, now]);
    this.pushedFrom.set(fromId, [...from, now]);
    return true;
  }

  /**
   * The app with this device token opens again: its sleeping presence in this room wakes with a new page token and
   * gets what waits for it. One sleeping in another room (the device moved) leaves it. Returns the id, or null.
   */
  private wake(room: string, push: PushTarget, send: Send): string | null {
    for (const id of [...(this.byDeviceToken.get(push.token) ?? [])]) {
      const presence = this.presences.get(id);
      if (presence === undefined || presence.asleepUntil === null) continue;
      if (presence.room !== room) {
        this.remove(presence);
        continue;
      }
      const members = this.rooms.get(room);
      if (members !== undefined && this.awakeIn(members) >= ROOM_MAX) throw new ApiError('nearby_full', 'Too many devices on this network are looking right now.');
      const token = randomToken();
      presence.tokenHash = hashToken(token);
      presence.send = send;
      presence.asleepUntil = null;
      this.sleeping.delete(presence.id);
      this.wakeInRoom(room, presence.id);
      this.awakeCount += 1;
      this.byTokenHash.set(presence.tokenHash, presence.id);
      send({ type: 'hello', me: this.peerOf(presence), token });
      this.announce(room);
      for (const offer of this.offersOf(presence.id)) {
        const from = this.presences.get(offer.from);
        if (offer.to === presence.id && offer.state === 'offered' && from) send(this.offerEvent(offer, from));
      }
      return presence.id;
    }
    return null;
  }

  private offerEvent(offer: Offer, from: Presence): NearbyEvent {
    return { type: 'offer', offerId: offer.id, from: this.peerOf(from), ownerKeyHash: offer.ownerKeyHash, mode: offer.mode, expiresAt: isoOf(offer.expiresAt) };
  }

  private byToken(token: string | undefined): Presence {
    if (token === undefined || token.length === 0) throw new ApiError('unauthorized', 'A nearby token is required.');
    const id = this.byTokenHash.get(hashToken(token));
    const presence = id === undefined ? undefined : this.presences.get(id);
    if (!presence) throw new ApiError('forbidden', 'This page is no longer nearby. Reload it and try again.');
    return presence;
  }

  private openOffer(offerId: string): Offer {
    const offer = this.offers.get(offerId);
    if (!offer) throw new ApiError('not_found', 'This offer is no longer open.');
    if (offer.expiresAt <= this.now()) {
      this.close(offer, 'expired');
      throw new ApiError('not_found', 'This offer is no longer open.');
    }
    return offer;
  }

  private close(offer: Offer, reason: CloseReason): void {
    if (!this.dropOffer(offer)) return;
    const event: NearbyEvent = { type: 'closed', offerId: offer.id, reason };
    this.presences.get(offer.from)?.send(event);
    this.presences.get(offer.to)?.send(event);
  }

  private announce(room: string): void {
    const members = [...(this.rooms.get(room) ?? [])].map((id) => this.presences.get(id)).filter((p): p is Presence => p !== undefined);
    for (const member of members) {
      member.send({ type: 'peers', peers: members.filter((other) => other.id !== member.id).map((other) => this.peerOf(other)) });
    }
  }

  private peerOf(presence: Presence): NearbyPeer {
    return { id: presence.id, name: presence.name, device: presence.device };
  }

  private isOurName(name: string): boolean {
    const [adjective, animal] = name.split(' ');
    return (ADJECTIVES as readonly string[]).includes(adjective ?? '') && (ANIMALS as readonly string[]).includes(animal ?? '');
  }

  private freshName(taken: ReadonlySet<string | undefined>): string {
    for (let attempt = 0; attempt < 64; attempt += 1) {
      const name = `${ADJECTIVES[randomInt(ADJECTIVES.length)] ?? 'Quiet'} ${ANIMALS[randomInt(ANIMALS.length)] ?? 'Otter'}`;
      if (!taken.has(name)) return name;
    }
    return `Quiet Otter ${String(randomInt(100, 999))}`;
  }
}
