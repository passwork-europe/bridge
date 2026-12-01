// SPDX-License-Identifier: AGPL-3.0-only
/** The part of a logger the last-resort handlers need. */
export interface LastResortLog {
  error(detail: object, message: string): void;
  fatal(detail: object, message: string): void;
}

/** The part of `process` the handlers hang on; tests pass their own. */
export interface LastResortProcess {
  on(event: 'unhandledRejection', listener: (reason: unknown) => void): unknown;
  on(event: 'uncaughtException', listener: (error: Error) => void): unknown;
}

/**
 * The handlers behind every other one, so that no error is lost on its way to the log (OWASP ASVS 5.0, 16.5.4).
 *
 * - A promise nobody awaited that fails is written to the log and the server goes on: it has changed nothing that the
 *   next request depends on, and stopping would drop every open bridge (they live in memory, ADR 0001).
 * - An exception nothing caught is written to the log and the process ends with status 1, for its supervisor (Docker,
 *   systemd) to start again: after it the state cannot be trusted. No core file is written (docs/self-hosting.md).
 */
export function installLastResort(log: LastResortLog, exit: (code: number) => void, proc: LastResortProcess = process): void {
  proc.on('unhandledRejection', (reason) => {
    log.error({ err: reason instanceof Error ? reason : new Error(String(reason)) }, 'unhandled rejection');
  });
  proc.on('uncaughtException', (error) => {
    log.fatal({ err: error }, 'uncaught exception, stopping');
    exit(1);
  });
}
