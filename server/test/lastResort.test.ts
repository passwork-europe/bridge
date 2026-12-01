// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it, vi } from 'vitest';

import { buildApp } from '../src/app.js';
import { installLastResort, type LastResortProcess } from '../src/lastResort.js';
import { testConfig } from './helpers.js';

/** OWASP ASVS 5.0, 16.5.4: a handler behind every other one, so no error is lost and a stray one does not stop the server. */
describe('last-resort handlers', () => {
  function fakeProcess(): { proc: LastResortProcess; emit: (event: string, value: unknown) => void } {
    const listeners = new Map<string, (value: never) => void>();
    return {
      proc: {
        on(event: string, listener: (value: never) => void) {
          listeners.set(event, listener);
          return undefined;
        },
      },
      emit: (event, value) => {
        listeners.get(event)?.(value as never);
      },
    };
  }

  it('logs a promise nobody awaited and goes on', () => {
    const error = vi.fn();
    const log = { error, fatal: vi.fn() };
    const exit = vi.fn();
    const { proc, emit } = fakeProcess();
    installLastResort(log, exit, proc);
    const failure = new Error('lost');
    emit('unhandledRejection', failure);
    emit('unhandledRejection', 'a string');
    expect(error).toHaveBeenNthCalledWith(1, { err: failure }, 'unhandled rejection');
    expect((error.mock.calls[1]?.[0] as { err: Error }).err.message).toBe('a string');
    expect(exit).not.toHaveBeenCalled();
  });

  it('logs an exception nothing caught, then stops with status 1 for the supervisor to start again', () => {
    const fatal = vi.fn();
    const log = { error: vi.fn(), fatal };
    const exit = vi.fn();
    const { proc, emit } = fakeProcess();
    installLastResort(log, exit, proc);
    const failure = new Error('broken');
    emit('uncaughtException', failure);
    expect(fatal).toHaveBeenCalledWith({ err: failure }, 'uncaught exception, stopping');
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('keeps the upkeep running when one round of it fails', async () => {
    vi.useFakeTimers();
    try {
      const app = buildApp({ config: testConfig() });
      await app.ready();
      const sweep = vi.spyOn(app.service, 'sweep').mockImplementation(() => Promise.reject(new Error('sweep broke')));
      const nearby = vi.spyOn(app.nearby, 'sweep');
      await vi.advanceTimersByTimeAsync(61_000);
      expect(sweep).toHaveBeenCalledTimes(2);
      // the nearby sweep still ran after the first one failed
      expect(nearby).toHaveBeenCalledTimes(2);
      await app.close();
    } finally {
      vi.useRealTimers();
    }
  });
});
