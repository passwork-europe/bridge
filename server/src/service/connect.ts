// SPDX-License-Identifier: AGPL-3.0-only
import { ApiError, badRequest } from '../errors.js';
import { CONNECT_COMMIT_LABEL, isGuestPublicKey, isKeyCommitment, isOwnerPublicKey, isWrappedKey, keyCommitment } from '../exchangeKeys.js';
import { hashToken, normalizeConnectCode, randomConnectCode, randomId, randomToken, tokenMatches } from '../ids.js';
import { deviceLabel } from '../deviceLabel.js';
import { roomOf } from '../nearby.js';
import type { Bridge, ConnectSession, PollResult } from '../types.js';
import type { Bridges } from './bridges.js';
import type { ServiceContext } from './context.js';
import { GuessBudget } from './guessBudget.js';

/** Connect sessions at most, over the whole server and on one bridge. */
const MAX_CONNECT_SESSIONS = 10_000;
const MAX_CONNECT_SESSIONS_PER_BRIDGE = 30;

/** What the device that typed the code gets back. */
export interface Joined {
  readonly sessionId: string;
  readonly pollToken: string;
  readonly ownerKeyHash: string;
}

/**
 * Pairing a second device by a six-letter code. The owner publishes a commitment to its public key with the code and
 * shows the key itself only after a device has typed the code; both screens then show four emoji drawn from both
 * keys, and the owner wraps the bridge key only once its person says they match (docs/api.md, “Pairing a second device”).
 */
export class ConnectCodes {
  private readonly guesses: GuessBudget;

  constructor(
    private readonly ctx: ServiceContext,
    private readonly bridges: Bridges,
  ) {
    this.guesses = new GuessBudget(ctx.clock);
  }

  /** The owner's device asks for a code; it publishes a commitment to its public key, not the key. */
  async create(bridge: Bridge, ownerKeyHash: string, address: string): Promise<ConnectSession> {
    const { store, config, clock } = this.ctx;
    if (!isKeyCommitment(ownerKeyHash)) throw badRequest('ownerKeyHash is not a valid key commitment');
    if (bridge.views >= bridge.maxViews) throw new ApiError('view_limit', 'No views left for new devices.');
    const now = clock();
    for (;;) {
      const session: ConnectSession = {
        id: randomId(12),
        bridgeId: bridge.id,
        code: randomConnectCode(),
        createdAtMs: now,
        codeExpiresAtMs: now + config.connectCodeTtlSeconds * 1000,
        ownerKeyHash,
        ownerRoom: roomOf(address),
        status: 'waiting',
      };
      // false: another open session has this code, draw again
      if (await store.createSession(session, { maxSessions: MAX_CONNECT_SESSIONS, maxPerBridge: MAX_CONNECT_SESSIONS_PER_BRIDGE })) return session;
    }
  }

  /**
   * The second device enters the code and gets the owner's commitment back, and nothing else yet: it sends its own
   * public key only afterwards (`offerKey`), so a server cannot see that key before it has fixed the commitment the
   * device holds, and then pick the owner's key to suit the emoji.
   */
  async join(rawCode: string, address: string): Promise<Joined> {
    const { store, clock } = this.ctx;
    this.guesses.check(address, await store.openCodes(clock()));
    const code = normalizeConnectCode(rawCode);
    if (code === null) throw this.guesses.fail(address);
    const session = await store.findSessionByCode(code);
    if (!session || session.codeExpiresAtMs <= clock()) throw this.guesses.fail(address);
    const bridge = await this.bridges.live(session.bridgeId);
    // The view is spent when the owner hands the key over (`complete`), not here: a device that typed a code the owner
    // then refuses costs nothing and gets nothing.
    if (bridge.views >= bridge.maxViews) throw new ApiError('view_limit', 'All available views for this bridge have been used.');
    const pollToken = randomToken();
    // Of two devices typing the code at once, the store lets one in; the other is answered as a wrong guess.
    try {
      await store.updateSession(session.id, { type: 'join', pollTokenHash: hashToken(pollToken) });
    } catch (error) {
      if (error instanceof ApiError && (error.code === 'code_invalid' || error.code === 'not_found')) throw this.guesses.fail(address);
      throw error;
    }
    return { sessionId: session.id, pollToken, ownerKeyHash: session.ownerKeyHash };
  }

  /** The joined device sends its public key, once; only now does the owner hear of it. */
  async offerKey(sessionId: string, pollToken: string | undefined, guestPublicKey: string, device: string | undefined, address: string): Promise<void> {
    const { store, events } = this.ctx;
    const session = await this.pollSession(sessionId, pollToken);
    if (!isGuestPublicKey(guestPublicKey)) throw badRequest('publicKey is not a valid public key');
    if (session.guestPublicKey !== undefined) throw new ApiError('conflict', 'This device already sent its key.');
    const guestDevice = deviceLabel(device) ?? 'Another device';
    const sameNetwork = roomOf(address) === session.ownerRoom;
    await store.updateSession(session.id, { type: 'offerKey', guestPublicKey, guestDevice, sameNetwork });
    events.publish(session.bridgeId, { type: 'connect-request', sessionId: session.id, guestPublicKey, device: guestDevice, sameNetwork });
  }

  private async pollSession(sessionId: string, pollToken: string | undefined): Promise<ConnectSession> {
    const session = await this.ctx.store.getSession(sessionId);
    if (session?.pollTokenHash === undefined) throw new ApiError('not_found', 'Connect session not found.');
    if (pollToken === undefined || !tokenMatches(pollToken, session.pollTokenHash)) {
      throw new ApiError('forbidden', 'This token does not match the connect session.');
    }
    return session;
  }

  /** The owner shows its public key once a device has joined; it must be the one it committed to. */
  async reveal(bridge: Bridge, sessionId: string, ownerPublicKey: string): Promise<void> {
    const session = await this.sessionOf(bridge, sessionId);
    if (session.guestPublicKey === undefined) throw badRequest('No device has joined this session yet.');
    if (!isOwnerPublicKey(ownerPublicKey)) throw badRequest('ownerPublicKey is not a valid public key');
    if (session.status !== 'waiting') throw new ApiError('conflict', 'The key for this session was already shown.');
    if (keyCommitment(CONNECT_COMMIT_LABEL, ownerPublicKey) !== session.ownerKeyHash) throw badRequest('ownerPublicKey does not match the code');
    await this.ctx.store.updateSession(session.id, { type: 'reveal', ownerPublicKey });
  }

  /**
   * The owner wraps the bridge key for the guest's public key, after its person compared the emoji. Handing the key over
   * spends a view, exactly like opening the link would. Two requests for one session cannot both pass: the first moves
   * the session to `completing`, and the second finds it taken. When the view cannot be spent, the session goes back.
   */
  async complete(bridge: Bridge, sessionId: string, wrappedKey: string): Promise<void> {
    const { store } = this.ctx;
    const session = await this.sessionOf(bridge, sessionId);
    // `completing` is the other request already inside the hand-over. That is a conflict, the same answer beginComplete gives,
    // not a bad request: the guest key was shown, the session is simply taken.
    if (session.status === 'ready' || session.status === 'completing') throw new ApiError('conflict', 'The key for this session was already handed over.');
    if (session.guestPublicKey === undefined || session.status !== 'revealed') throw badRequest('Show the key to the joined device first.');
    if (!isWrappedKey(wrappedKey)) throw badRequest('wrappedKey is not a valid wrapped key');
    await store.updateSession(session.id, { type: 'beginComplete' });
    let claimToken: string;
    try {
      await this.bridges.live(bridge.id);
      ({ claimToken } = await this.bridges.issueClaim(bridge.id));
    } catch (error) {
      await store.updateSession(session.id, { type: 'abortComplete' }).catch(() => undefined);
      throw error;
    }
    await store.updateSession(session.id, { type: 'finishComplete', claimToken, wrappedKey });
    await store.awaitDurable();
  }

  /** The guest polls until the owner has shown its key, and then until it has wrapped the bridge key. */
  async poll(sessionId: string, pollToken: string | undefined): Promise<PollResult> {
    const { store } = this.ctx;
    const session = await this.pollSession(sessionId, pollToken);
    const { ownerPublicKey } = session;
    if (session.status === 'waiting' || ownerPublicKey === undefined) return { status: 'waiting' };
    if (session.status !== 'ready' || session.wrappedKey === undefined || session.claimToken === undefined) return { status: 'revealed', ownerPublicKey };
    const result = { status: 'ready' as const, bridgeId: session.bridgeId, ownerPublicKey, wrappedKey: session.wrappedKey, claimToken: session.claimToken };
    // One-shot: the wrapped key is handed over once and forgotten. Of two polls at once, one gets it.
    if (!(await store.deleteSession(sessionId))) throw new ApiError('not_found', 'Connect session not found.');
    return result;
  }

  private async sessionOf(bridge: Bridge, sessionId: string): Promise<ConnectSession> {
    const session = await this.ctx.store.getSession(sessionId);
    if (session?.bridgeId !== bridge.id) throw new ApiError('not_found', 'Connect session not found.');
    return session;
  }
}
