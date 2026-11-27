// SPDX-License-Identifier: AGPL-3.0-only
import type { FastifyInstance } from 'fastify';

import { GUEST_KEY_CHARS, KEY_COMMITMENT_CHARS, OWNER_KEY_CHARS, WRAPPED_KEY_CHARS } from '../exchangeKeys.js';
import { streamNearby } from '../streamRoutes.js';
import { bearer } from './http.js';
import type { RouteContext } from './context.js';
import type { AnswerBody, DeliverBody, NearbyQuery, OfferBody, OfferParams, RevealBody } from './schemas.js';

/** Nearby: devices on the same network find each other and hand a bridge over (see nearby.ts). */
export function registerNearbyRoutes(api: FastifyInstance, ctx: RouteContext): void {
  const { nearby, streams } = ctx;
  // Nearby: devices on the same network find each other (see nearby.ts).
  api.get<{ Querystring: NearbyQuery }>(
    '/api/nearby',
    { schema: { querystring: { type: 'object', additionalProperties: false, properties: { device: { type: 'string', maxLength: 80 }, name: { type: 'string', maxLength: 40 } } } } },
    (request, reply) => {
      streamNearby({ request, reply, budget: streams }, nearby, request.query);
    },
  );

  const short = { type: 'string', minLength: 1, maxLength: 1024 } as const;
  api.post<{ Body: OfferBody }>(
    '/api/nearby/offers',
    {
      schema: {
        body: { type: 'object', required: ['to', 'bridgeId', 'ownerToken', 'ownerKeyHash'], additionalProperties: false, properties: { to: short, bridgeId: short, ownerToken: short, ownerKeyHash: { type: 'string', maxLength: KEY_COMMITMENT_CHARS } } },
      },
    },
    async (request, reply) => reply.status(201).send(await nearby.offer(bearer(request), request.body)),
  );

  api.post<{ Params: OfferParams; Body: AnswerBody }>(
    '/api/nearby/offers/:offerId/answer',
    { schema: { body: { type: 'object', required: ['guestPublicKey'], additionalProperties: false, properties: { guestPublicKey: { type: 'string', maxLength: GUEST_KEY_CHARS } } } } },
    async (request, reply) => {
      nearby.answer(bearer(request), request.params.offerId, request.body.guestPublicKey);
      return reply.status(204).send();
    },
  );

  api.post<{ Params: OfferParams; Body: RevealBody }>(
    '/api/nearby/offers/:offerId/reveal',
    { schema: { body: { type: 'object', required: ['ownerPublicKey'], additionalProperties: false, properties: { ownerPublicKey: { type: 'string', maxLength: OWNER_KEY_CHARS } } } } },
    async (request, reply) => {
      nearby.reveal(bearer(request), request.params.offerId, request.body.ownerPublicKey);
      return reply.status(204).send();
    },
  );

  api.post<{ Params: OfferParams }>('/api/nearby/offers/:offerId/accept', async (request, reply) => {
    nearby.accept(bearer(request), request.params.offerId);
    return reply.status(204).send();
  });

  api.post<{ Params: OfferParams }>('/api/nearby/offers/:offerId/decline', async (request, reply) => {
    nearby.decline(bearer(request), request.params.offerId);
    return reply.status(204).send();
  });

  api.post<{ Params: OfferParams; Body: DeliverBody }>(
    '/api/nearby/offers/:offerId/key',
    { schema: { body: { type: 'object', required: ['ownerToken', 'wrappedKey'], additionalProperties: false, properties: { ownerToken: short, wrappedKey: { type: 'string', maxLength: WRAPPED_KEY_CHARS } } } } },
    async (request, reply) => {
      await nearby.deliver(bearer(request), request.params.offerId, request.body);
      return reply.status(204).send();
    },
  );
}
