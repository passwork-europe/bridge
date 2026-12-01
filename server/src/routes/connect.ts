// SPDX-License-Identifier: AGPL-3.0-only
import type { FastifyInstance } from 'fastify';

import { GUEST_KEY_CHARS, KEY_COMMITMENT_CHARS, OWNER_KEY_CHARS, WRAPPED_KEY_CHARS } from '../exchangeKeys.js';
import { isoOf } from '../time.js';
import { bearer } from './http.js';
import type { RouteContext } from './context.js';
import type { BridgeParams, CompleteBody, ConnectCodeBody, GuestKeyBody, JoinBody, RevealBody, SessionParams } from './schemas.js';

/** Pairing a second device by a connect code. */
export function registerConnectRoutes(api: FastifyInstance, ctx: RouteContext): void {
  const { service } = ctx;
  api.post<{ Params: BridgeParams; Body: ConnectCodeBody }>(
    '/api/bridges/:id/connect-codes',
    {
      schema: {
        body: { type: 'object', required: ['ownerKeyHash'], additionalProperties: false, properties: { ownerKeyHash: { type: 'string', maxLength: KEY_COMMITMENT_CHARS } } },
      },
    },
    async (request, reply) => {
      const bridge = await service.requireOwner(request.params.id, bearer(request));
      const session = await service.createConnectCode(bridge, request.body.ownerKeyHash, request.ip);
      return reply.status(201).send({ sessionId: session.id, code: session.code, expiresAt: isoOf(session.codeExpiresAtMs) });
    },
  );

  // Once a device has typed the code, the owner shows the public key it committed to.
  api.post<{ Params: SessionParams; Body: RevealBody }>(
    '/api/bridges/:id/connect-codes/:sessionId/reveal',
    {
      schema: { body: { type: 'object', required: ['ownerPublicKey'], additionalProperties: false, properties: { ownerPublicKey: { type: 'string', maxLength: OWNER_KEY_CHARS } } } },
    },
    async (request, reply) => {
      const bridge = await service.requireOwner(request.params.id, bearer(request));
      await service.revealConnectKey(bridge, request.params.sessionId, request.body.ownerPublicKey);
      return reply.status(204).send();
    },
  );

  api.post<{ Params: SessionParams; Body: CompleteBody }>(
    '/api/bridges/:id/connect-codes/:sessionId/key',
    {
      schema: { body: { type: 'object', required: ['wrappedKey'], additionalProperties: false, properties: { wrappedKey: { type: 'string', maxLength: WRAPPED_KEY_CHARS } } } },
    },
    async (request, reply) => {
      const bridge = await service.requireOwner(request.params.id, bearer(request));
      await service.completeConnect(bridge, request.params.sessionId, request.body.wrappedKey);
      return reply.status(204).send();
    },
  );

  api.post<{ Body: JoinBody }>(
    '/api/connect',
    {
      config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
      schema: {
        body: { type: 'object', required: ['code'], additionalProperties: false, properties: { code: { type: 'string', maxLength: 16 } } },
      },
    },
    async (request, reply) => {
      const result = await service.joinWithCode(request.body.code, request.ip);
      return reply.status(201).send(result);
    },
  );

  // After the code: the joined device sends its key, having the owner's commitment in hand.
  api.post<{ Params: { sessionId: string }; Body: GuestKeyBody }>(
    '/api/connect/:sessionId/key',
    {
      config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
      schema: {
        body: { type: 'object', required: ['publicKey'], additionalProperties: false, properties: { publicKey: { type: 'string', maxLength: GUEST_KEY_CHARS }, device: { type: 'string', maxLength: 80 } } },
      },
    },
    async (request, reply) => {
      await service.offerGuestKey(request.params.sessionId, bearer(request), request.body.publicKey, request.body.device, request.ip);
      return reply.status(204).send();
    },
  );

  api.get<{ Params: { sessionId: string } }>('/api/connect/:sessionId', async (request) => service.pollConnect(request.params.sessionId, bearer(request)));
}
