// SPDX-License-Identifier: AGPL-3.0-only
import { ApiError } from '../errors.js';
import type { Clock } from '../time.js';

/** Wrong connect codes one network address may send in a minute before it is asked to wait. */
export const GUESSES_PER_ADDRESS = 10;
/**
 * The most a guesser may learn in a minute is "tries × live codes" over the 24⁶ ≈ 1.9·10⁸ codes there are: this keeps
 * that product near 3·10⁵ (one chance in about 600 per minute), by allowing fewer tries the more codes are live, and
 * never fewer than the floor or more than the ceiling.
 */
const GUESS_RISK_BUDGET = 300_000;
export const GUESS_FLOOR = 100;
export const GUESS_CEILING = 2000;
/** Addresses remembered at once; the oldest are forgotten first. */
const MAX_ADDRESSES = 5000;
const WINDOW_MS = 60_000;

/** Wrong tries the whole server answers in a minute, given how many codes are live. */
export function guessCeiling(liveCodes: number): number {
  return Math.min(GUESS_CEILING, Math.max(GUESS_FLOOR, Math.floor(GUESS_RISK_BUDGET / Math.max(1, liveCodes))));
}

/** Keeps the last minute's wrong connect codes, in all and by address. */
export class GuessBudget {
  private readonly all: number[] = [];
  private readonly byAddress = new Map<string, number[]>();

  constructor(private readonly clock: Clock) {}

  private prune(list: number[], cutoff: number): void {
    let drop = 0;
    while (drop < list.length && (list[drop] ?? 0) <= cutoff) drop += 1;
    if (drop > 0) list.splice(0, drop);
  }

  /** Throws `rate_limited` when this address, or the whole server, has had enough wrong codes for now. */
  check(address: string, liveCodes: number): void {
    const cutoff = this.clock() - WINDOW_MS;
    this.prune(this.all, cutoff);
    const own = this.byAddress.get(address);
    if (own !== undefined) {
      this.prune(own, cutoff);
      if (own.length === 0) this.byAddress.delete(address);
    }
    if ((own?.length ?? 0) >= GUESSES_PER_ADDRESS || this.all.length >= guessCeiling(liveCodes)) {
      throw new ApiError('rate_limited', 'Too many wrong codes just now. Wait a minute and try again.');
    }
  }

  fail(address: string): ApiError {
    const at = this.clock();
    this.all.push(at);
    const own = this.byAddress.get(address) ?? [];
    own.push(at);
    this.byAddress.delete(address);
    this.byAddress.set(address, own);
    while (this.byAddress.size > MAX_ADDRESSES) {
      const oldest = this.byAddress.keys().next().value;
      if (oldest === undefined) break;
      this.byAddress.delete(oldest);
    }
    return new ApiError('code_invalid', 'That code did not work. Check the code on the other screen and try again.');
  }
}
