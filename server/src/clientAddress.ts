// SPDX-License-Identifier: AGPL-3.0-only
import { isIP } from 'node:net';

import type { FastifyInstance } from 'fastify';

/**
 * Some platforms put their own ingress address at the end of `X-Forwarded-For` and name the visitor in another header
 * (DigitalOcean App Platform: `DO-Connecting-IP`). Read as it is, every request would come from whichever ingress
 * server happened to forward it: Nearby would group strangers together and split a team on one network, and the
 * rate limits would count the wrong address.
 *
 * With `BRIDGE_CLIENT_IP_HEADER` set, a valid address in that header becomes the end of `X-Forwarded-For`, which the
 * server already reads for `BRIDGE_TRUST_PROXY`. Only a proxy the server is told to believe can have written it, so the
 * setting needs `BRIDGE_TRUST_PROXY`; an operator names it only when the platform overwrites the header on every request.
 */
export function installClientAddress(app: FastifyInstance, header: string | null): void {
  if (header === null) return;
  app.addHook('onRequest', (request, _reply, done) => {
    const value = request.raw.headers[header];
    const address = typeof value === 'string' ? value.trim() : '';
    if (isIP(address) !== 0) request.raw.headers['x-forwarded-for'] = address;
    done();
  });
}

/** `BRIDGE_CLIENT_IP_HEADER`: the name of a header, or unset for none. */
export function clientIpHeaderFromEnv(raw: string | undefined, trustProxy: boolean | number): string | null {
  const name = (raw ?? '').trim().toLowerCase();
  if (name === '') return null;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name) || name === 'x-forwarded-for') throw new Error(`BRIDGE_CLIENT_IP_HEADER must be a header name other than X-Forwarded-For, got "${raw ?? ''}"`);
  if (trustProxy === false) throw new Error('BRIDGE_CLIENT_IP_HEADER needs BRIDGE_TRUST_PROXY: a header is believed only from a proxy the server trusts');
  return name;
}
