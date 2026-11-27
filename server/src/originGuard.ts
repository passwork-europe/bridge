// SPDX-License-Identifier: AGPL-3.0-only
import type { FastifyInstance } from 'fastify';

import { ApiError } from './errors.js';

/**
 * The API is for this server's own pages, the native apps and the origins the operator lists; a page of any other site
 * is refused before a route runs. Browsers say where a request comes from in `Sec-Fetch-Site`, which a page cannot set
 * or change. This closes the calls CORS never asks about: a request with no body and no token (`POST …/claims`) needs
 * no preflight, so without this check any site could have a visitor's browser spend the views of a bridge whose id it
 * knows, from that visitor's address. Clients that are not browsers (the CLI, curl, a health check) send no such
 * header and are not affected; they hold no cookie or ambient right here that a page could borrow (OWASP ASVS 5.0,
 * 3.5.1 to 3.5.3 and 3.5.8).
 */
export function installOriginGuard(api: FastifyInstance, allowedOrigins: readonly string[]): void {
  const allowed = new Set(allowedOrigins);
  api.addHook('onRequest', (request, _reply, done) => {
    const site = request.headers['sec-fetch-site'];
    if (site !== 'cross-site' && site !== 'same-site') {
      done();
      return;
    }
    const origin = request.headers.origin;
    if (typeof origin === 'string' && allowed.has(origin)) {
      done();
      return;
    }
    done(new ApiError('forbidden', 'This API answers only the pages and apps of this Bridge server.'));
  });
}
