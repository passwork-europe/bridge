// SPDX-License-Identifier: AGPL-3.0-only
import type { FastifyInstance } from 'fastify';

import { ApiError } from './errors.js';
import { storageFull } from './store.js';
import { isStorageFull, isStorageUnavailable, scrubError } from './storage/unavailable.js';

/** Turns every error into the API's JSON error; the framework's own wording stays in the log, without a storage password. */
export function installErrorHandler(app: FastifyInstance, secrets: readonly string[] = []): void {
  app.setErrorHandler((error: unknown, _request, reply) => {
    if (error instanceof ApiError) {
      void reply.status(error.status).send({ error: error.code, message: error.message });
      return;
    }
    const known = error as { statusCode?: number; code?: string; message?: string; validation?: unknown };
    if (known.code === 'FST_ERR_CTP_BODY_TOO_LARGE' || known.statusCode === 413) {
      void reply.status(413).send({ error: 'payload_too_large', message: 'Encrypted payload is too large for the server.' });
      return;
    }
    if (known.statusCode === 429) {
      void reply.status(429).send({ error: 'rate_limited', message: 'Too many requests. Please try again later.' });
      return;
    }
    if (known.validation !== undefined || (known.statusCode !== undefined && known.statusCode >= 400 && known.statusCode < 500)) {
      // the framework's wording stays in the log; the client gets a fixed line
      void reply.status(known.statusCode ?? 400).send({ error: 'bad_request', message: known.validation !== undefined ? 'The request does not match the schema.' : 'Bad request.' });
      return;
    }
    if (isStorageFull(error)) {
      const full = storageFull();
      void reply.status(full.status).send({ error: full.code, message: full.message });
      return;
    }
    if (isStorageUnavailable(error)) {
      app.log.error(scrubError(error, secrets));
      void reply.status(503).send({ error: 'internal', message: 'The storage is not available right now. Try again in a moment.' });
      return;
    }
    app.log.error(scrubError(error, secrets));
    void reply.status(500).send({ error: 'internal', message: 'Unknown server error' });
  });
}
