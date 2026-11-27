// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';

import type { OwnerKey } from '@/crypto';
import { IDLE, step, type OwnerInput, type OwnerState } from '@/lib/nearbyOwner';

const pair = { publicKey: 'owner-key' } as unknown as OwnerKey;
const peer = { id: 'p1', name: 'Teal Otter', device: 'Mac' };
const emoji = [{ emoji: '🐙', name: 'octopus' }, { emoji: '🌵', name: 'cactus' }, { emoji: '🎈', name: 'balloon' }];

/** Plays the inputs from an idle screen; returns the last state and every effect asked for on the way. */
function play(...inputs: OwnerInput[]): { state: OwnerState; effects: string[] } {
  let state: OwnerState = IDLE;
  const effects: string[] = [];
  for (const input of inputs) {
    const next = step(state, input);
    state = next.state;
    effects.push(...next.effects.map((e) => e.type));
  }
  return { state, effects };
}

const send: OwnerInput = { type: 'send', peer, pair };
const offered: OwnerInput = { type: 'offered', offerId: 'o1' };
const answer: OwnerInput = { type: 'peer', event: { type: 'answer', offerId: 'o1', guestPublicKey: 'guest-key' } };
const accepted: OwnerInput = { type: 'peer', event: { type: 'accepted', offerId: 'o1' } };
const revealed: OwnerInput = { type: 'revealed', offerId: 'o1', emoji };
const confirm: OwnerInput = { type: 'confirm' };

describe('the sending side of Nearby', () => {
  it('walks the whole offer: offer, answer, reveal, match, accepted, release, sent', () => {
    const run = play(send, offered, answer, revealed, confirm, accepted, { type: 'sent', offerId: 'o1' });
    expect(run.effects).toEqual(['offer', 'reveal', 'release']);
    expect(run.state).toEqual({ phase: 'sent', peer });
  });

  it('releases the key only after both the device accepted and the person confirmed, in either order', () => {
    expect(play(send, offered, answer, revealed, accepted, confirm).effects).toEqual(['offer', 'reveal', 'release']);
    expect(play(send, offered, answer, revealed, confirm, accepted).effects).toEqual(['offer', 'reveal', 'release']);
  });

  it('never releases on the server saying yes alone', () => {
    const run = play(send, offered, answer, revealed, accepted);
    expect(run.effects).not.toContain('release');
    expect(run.state.phase).toBe('compare');
  });

  it('does not take a match before the emoji are on screen', () => {
    const run = play(send, offered, confirm, answer, accepted);
    expect(run.effects).toEqual(['offer', 'reveal']);
    expect(play(send, offered, answer, confirm).state).toMatchObject({ confirmed: false });
  });

  it('shows its key once only, for the first answer', () => {
    const second: OwnerInput = { type: 'peer', event: { type: 'answer', offerId: 'o1', guestPublicKey: 'other-key' } };
    const run = play(send, offered, answer, second);
    expect(run.effects).toEqual(['offer', 'reveal']);
    expect(run.state).toMatchObject({ guestPublicKey: 'guest-key' });
  });

  it('ignores steps of another offer', () => {
    const other: OwnerInput = { type: 'peer', event: { type: 'closed', offerId: 'o2', reason: 'declined' } };
    expect(play(send, offered, other).state.phase).toBe('compare');
  });

  it('replays what arrived before the server named the offer', () => {
    const early: OwnerInput = { type: 'peer', event: { type: 'answer', offerId: 'o1', guestPublicKey: 'guest-key' } };
    const stray: OwnerInput = { type: 'peer', event: { type: 'answer', offerId: 'zz', guestPublicKey: 'x' } };
    const run = play(send, early, stray, offered);
    expect(run.effects).toEqual(['offer', 'reveal']);
    expect(run.state).toMatchObject({ phase: 'compare', guestPublicKey: 'guest-key' });
  });

  it('ends when the device declines, whatever came before', () => {
    const closed: OwnerInput = { type: 'peer', event: { type: 'closed', offerId: 'o1', reason: 'declined' } };
    expect(play(send, offered, answer, closed).state).toEqual({ phase: 'closed', peer, reason: 'declined' });
    expect(play(send, offered, answer, revealed, confirm, accepted, closed).state.phase).toBe('closed');
  });

  it('declines the offer when called off while the server was still answering', () => {
    expect(play(send, { type: 'cancel' }, offered).effects).toEqual(['offer', 'decline']);
  });

  it('cancel declines a named offer and returns to the list; from the list it does nothing', () => {
    const run = play(send, offered, { type: 'cancel' });
    expect(run.effects).toEqual(['offer', 'decline']);
    expect(run.state).toEqual(IDLE);
    expect(play({ type: 'cancel' })).toEqual({ state: IDLE, effects: [] });
  });

  it('goes back to the list from an ended offer without telling the server again', () => {
    const run = play(send, offered, { type: 'failed', offerId: 'o1', reason: 'view_limit' }, { type: 'cancel' });
    expect(run.effects).toEqual(['offer']);
    expect(run.state).toEqual(IDLE);
  });

  it('shows why a failure ended the offer, by reason or message', () => {
    expect(play(send, { type: 'failed', offerId: null, message: 'offline' }).state).toEqual({ phase: 'closed', peer, reason: undefined, message: 'offline' });
    expect(play(send, offered, answer, revealed, confirm, accepted, { type: 'failed', offerId: 'o1', reason: 'view_limit' }).state).toMatchObject({ phase: 'closed', reason: 'view_limit' });
  });

  it('does not let a late failure of another offer end this one', () => {
    expect(play(send, offered, { type: 'failed', offerId: 'o9' }).state.phase).toBe('compare');
  });

  it('starts one offer at a time', () => {
    const run = play(send, { ...send, peer: { ...peer, id: 'p2' } });
    expect(run.effects).toEqual(['offer']);
    expect(run.state).toMatchObject({ peer });
  });

  it('never releases the key before answer, reveal, Accept and the person\'s match, whatever order the inputs come in', () => {
    // every sequence of up to six inputs from a small alphabet, wrong offer ids included
    const alphabet: OwnerInput[] = [
      send,
      offered,
      answer,
      accepted,
      revealed,
      confirm,
      { type: 'sent', offerId: 'o1' },
      { type: 'peer', event: { type: 'answer', offerId: 'other', guestPublicKey: 'forged' } },
      { type: 'peer', event: { type: 'accepted', offerId: 'other' } },
      { type: 'revealed', offerId: 'other', emoji },
      { type: 'peer', event: { type: 'closed', offerId: 'o1', reason: 'cancelled' } },
      { type: 'cancel' },
    ];
    let releases = 0;
    const walk = (state: OwnerState, depth: number): void => {
      if (depth === 0) return;
      for (const input of alphabet) {
        const next = step(state, input);
        for (const effect of next.effects) {
          // judged on what the machine itself held when it let the key go
          if (effect.type === 'release') {
            releases += 1;
            expect(state).toMatchObject({ phase: 'compare', guestPublicKey: 'guest-key' });
            expect((state as { emoji: unknown }).emoji).not.toBeNull();
            expect(next.state).toMatchObject({ phase: 'sending', accepted: true, confirmed: true, guestPublicKey: 'guest-key' });
            expect((next.state as { emoji: unknown }).emoji).not.toBeNull();
            expect(effect.guestPublicKey).toBe('guest-key');
          }
          // a reveal follows the guest's answer (it may be replayed together with a later close)
          if (effect.type === 'reveal') expect(effect.guestPublicKey).toBe('guest-key');
        }
        walk(next.state, depth - 1);
      }
    };
    walk(IDLE, 6);
    expect(releases).toBeGreaterThan(0);
  });
});
