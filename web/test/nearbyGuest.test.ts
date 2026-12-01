// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';

import type { GuestKey } from '@/crypto';
import { admitsOffer, expectsReveal, step, type GuestInput, type Incoming, type OfferInput } from '@/lib/nearbyGuest';

const pair = { publicKey: 'guest-key' } as unknown as GuestKey;
const from = { id: 'p1', name: 'Teal Otter', device: 'Mac' };
const offer: OfferInput = { offerId: 'o1', from, mode: 'secret', ownerKeyHash: 'h'.repeat(43) };
const emoji = [{ emoji: '🐙', name: 'octopus' }, { emoji: '🌵', name: 'cactus' }, { emoji: '🎈', name: 'balloon' }];

const asked: Incoming = { offerId: 'o1', from, mode: 'secret', ownerKeyHash: offer.ownerKeyHash, ownerPublicKey: null, pair, emoji: null, phase: 'ask' };
const shown: Incoming = { ...asked, ownerPublicKey: 'owner-key', emoji };
const receiving: Incoming = { ...shown, phase: 'receiving' };
const ready = { offerId: 'o1', bridgeId: 'b1', wrappedKey: 'w', claimToken: 'c' };

const kinds = (effects: readonly { type: string }[]): string[] => effects.map((e) => e.type);

describe('the receiving side of Nearby', () => {
  it('answers an offer on an idle screen, and only then', () => {
    const next = step(null, { type: 'offer', offer, pair });
    expect(next.state).toMatchObject({ offerId: 'o1', phase: 'ask', ownerPublicKey: null, emoji: null });
    expect(next.effects).toEqual([{ type: 'answer', offerId: 'o1', guestPublicKey: 'guest-key' }]);
  });

  it.each([
    ['a dialog is open', asked],
    ['an ended dialog is still open', { ...asked, phase: 'closed' as const }],
  ])('declines a second offer while %s, and wipes the key made for it', (_, busy) => {
    const next = step(busy, { type: 'offer', offer: { ...offer, offerId: 'o2' }, pair });
    expect(next.state).toBe(busy);
    expect(next.effects).toEqual([{ type: 'decline', offerId: 'o2' }, { type: 'discard', pair }]);
    expect(admitsOffer(busy, offer)).toBe(false);
  });

  it('declines an offer whose commitment is not the shape this build sends', () => {
    expect(admitsOffer(null, { ...offer, ownerKeyHash: 'short' })).toBe(false);
    expect(kinds(step(null, { type: 'offer', offer: { ...offer, ownerKeyHash: '' }, pair }).effects)).toEqual(['decline', 'discard']);
  });

  it('refuses without making a key', () => {
    expect(step(null, { type: 'refuse', offerId: 'o9' })).toEqual({ state: null, effects: [{ type: 'decline', offerId: 'o9' }] });
  });

  describe('the owner shows its key', () => {
    it('takes the emoji when the key matched its commitment', () => {
      const next = step(asked, { type: 'revealed', offerId: 'o1', ownerPublicKey: 'owner-key', emoji });
      expect(next.state).toMatchObject({ phase: 'ask', ownerPublicKey: 'owner-key', emoji });
      expect(next.effects).toEqual([]);
    });

    it('ends on a mismatch: declines, wipes the key and shows no emoji', () => {
      const next = step(asked, { type: 'revealed', offerId: 'o1', ownerPublicKey: 'owner-key', emoji: null });
      expect(next.state).toMatchObject({ phase: 'mismatch', ownerPublicKey: null, emoji: null });
      expect(kinds(next.effects)).toEqual(['decline', 'discard']);
    });

    it.each([
      ['another offer', asked, 'o2'],
      ['a second key for the same offer', shown, 'o1'],
      ['a key after Accept', receiving, 'o1'],
      ['a key with nothing on screen', null, 'o1'],
    ])('ignores %s', (_, state, offerId) => {
      expect(expectsReveal(state, offerId)).toBe(false);
      const next = step(state, { type: 'revealed', offerId, ownerPublicKey: 'other', emoji });
      expect(next).toEqual({ state, effects: [] });
    });
  });

  describe('Accept', () => {
    it('asks the server once the emoji are on screen', () => {
      const next = step(shown, { type: 'accept' });
      expect(next.state?.phase).toBe('receiving');
      expect(next.effects).toEqual([{ type: 'accept', offerId: 'o1' }]);
    });

    it.each([
      ['before the owner showed its key', asked],
      ['a second time', receiving],
      ['on an ended dialog', { ...shown, phase: 'closed' as const }],
      ['with nothing on screen', null],
    ])('does nothing %s', (_, state) => {
      expect(step(state, { type: 'accept' })).toEqual({ state, effects: [] });
    });
  });

  describe('Decline', () => {
    it.each([asked, receiving])('tells the server while the offer is live (%#), and wipes the key', (state) => {
      const next = step(state, { type: 'decline' });
      expect(next.state).toBeNull();
      expect(next.effects).toEqual([{ type: 'decline', offerId: 'o1' }, { type: 'discard', pair }]);
    });

    it('only closes an ended dialog', () => {
      const next = step({ ...asked, phase: 'closed' }, { type: 'decline' });
      expect(next.state).toBeNull();
      expect(kinds(next.effects)).toEqual(['discard']);
    });
  });

  describe('the owner or the server closes the offer', () => {
    it.each([asked, shown, receiving])('shows why and wipes the key (%#)', (state) => {
      const next = step(state, { type: 'closed', offerId: 'o1', reason: 'cancelled' });
      expect(next.state).toMatchObject({ phase: 'closed', reason: 'cancelled' });
      expect(kinds(next.effects)).toEqual(['discard']);
    });

    it.each([
      ['another offer', asked, 'o2'],
      ['a mismatch that already ended', { ...asked, phase: 'mismatch' as const }, 'o1'],
      ['a failure that already ended', { ...asked, phase: 'failed' as const }, 'o1'],
    ])('leaves %s alone', (_, state, offerId) => {
      expect(step(state, { type: 'closed', offerId, reason: 'gone' })).toEqual({ state, effects: [] });
    });
  });

  describe('the bridge arrives', () => {
    it('is unwrapped after Accept, with the owner key that matched', () => {
      const next = step(receiving, { type: 'ready', ready });
      expect(next.state).toBe(receiving);
      expect(next.effects).toEqual([{ type: 'unwrap', incoming: receiving, ready }]);
    });

    it.each([
      ['before Accept', shown],
      ['before the owner showed its key', { ...asked, phase: 'receiving' as const }],
    ])('is not honoured %s: the offer fails and is declined', (_, state) => {
      const next = step(state, { type: 'ready', ready });
      expect(next.state).toMatchObject({ phase: 'failed' });
      expect(kinds(next.effects)).toEqual(['decline', 'discard']);
    });

    it('for another offer, or none, is ignored', () => {
      expect(step(receiving, { type: 'ready', ready: { ...ready, offerId: 'o2' } })).toEqual({ state: receiving, effects: [] });
      expect(step(null, { type: 'ready', ready })).toEqual({ state: null, effects: [] });
    });

    it('clears the dialog once opened, or shows a failure', () => {
      expect(step(receiving, { type: 'unwrapped', offerId: 'o1' })).toEqual({ state: null, effects: [{ type: 'discard', pair }] });
      expect(step(receiving, { type: 'unwrapFailed', offerId: 'o1' }).state).toMatchObject({ phase: 'failed' });
      expect(step(receiving, { type: 'unwrapped', offerId: 'o2' }).state).toBe(receiving);
    });
  });

  describe('what the effects report', () => {
    it('lapses an offer whose answer could not be sent', () => {
      expect(step(asked, { type: 'answerFailed', offerId: 'o1' }).state).toMatchObject({ phase: 'closed', reason: 'expired' });
      expect(step({ ...asked, phase: 'closed' }, { type: 'answerFailed', offerId: 'o1' }).effects).toEqual([]);
    });

    it('closes an offer whose Accept was refused, with the reason', () => {
      expect(step(receiving, { type: 'acceptFailed', offerId: 'o1', reason: 'expired' }).state).toMatchObject({ phase: 'closed', reason: 'expired' });
      expect(step(shown, { type: 'acceptFailed', offerId: 'o1', reason: 'expired' }).state).toBe(shown);
    });

    it('closes what was live when the page got a new token, and nothing else', () => {
      expect(step(receiving, { type: 'tokenChanged' }).state).toMatchObject({ phase: 'closed', reason: 'gone' });
      const ended: Incoming = { ...asked, phase: 'failed' };
      expect(step(ended, { type: 'tokenChanged' })).toEqual({ state: ended, effects: [] });
    });
  });

  it('never reaches a key without Accept, whatever order the inputs come in', () => {
    // every sequence of up to five inputs from a small alphabet: an `unwrap` effect needs Accept after the emoji
    const alphabet: GuestInput[] = [
      { type: 'offer', offer, pair },
      { type: 'revealed', offerId: 'o1', ownerPublicKey: 'owner-key', emoji },
      { type: 'accept' },
      { type: 'ready', ready },
      { type: 'closed', offerId: 'o1', reason: 'cancelled' },
      { type: 'decline' },
    ];
    const walk = (state: Incoming | null, accepted: boolean, depth: number): void => {
      if (depth === 0) return;
      for (const input of alphabet) {
        const next = step(state, input);
        // the exchange being accepted is a fact about the exchange on screen: it ends when the screen empties
        const nowAccepted = next.state !== null && (accepted || next.effects.some((e) => e.type === 'accept'));
        if (next.effects.some((e) => e.type === 'unwrap')) {
          expect(accepted).toBe(true);
          expect(state?.emoji).not.toBeNull();
        }
        walk(next.state, nowAccepted, depth - 1);
      }
    };
    walk(null, false, 5);
  });
});
