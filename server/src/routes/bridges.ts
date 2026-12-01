// SPDX-License-Identifier: AGPL-3.0-only
import type { FastifyInstance } from 'fastify';

import { CHUNK_BYTES, CHUNK_OVERHEAD } from '../config.js';
import { ApiError } from '../errors.js';
import { pushTarget } from '../push.js';
import { streamEvents } from '../streamRoutes.js';
import { bearer } from './http.js';
import type { RouteContext } from './context.js';
import type { BridgeParams, ChunkParams, CreateBridgeBody, EventsQuery, MessageBody, MessageParams, PushBody, UploadBody, UploadParams } from './schemas.js';

/** Bridges, their messages, files and push subscriptions, and the event stream of a bridge. */
export function registerBridgeRoutes(api: FastifyInstance, ctx: RouteContext): void {
  const { service, config, streams } = ctx;
  api.post<{ Body: CreateBridgeBody }>(
    '/api/bridges',
    {
      config: { rateLimit: { max: config.createRateLimitPerMinute, timeWindow: '1 minute' } },
      schema: {
        body: {
          type: 'object',
          required: ['ttlSeconds', 'maxViews'],
          additionalProperties: false,
          properties: { ttlSeconds: { type: 'integer' }, maxViews: { type: 'integer' }, mode: { type: 'string', enum: ['secret', 'chat'] } },
        },
      },
    },
    async (request, reply) => {
      const created = await service.createBridge(request.body);
      return reply.status(201).send(created);
    },
  );

  api.get<{ Params: BridgeParams }>('/api/bridges/:id', async (request) => service.view(await service.authenticate(request.params.id, bearer(request))));

  // Metadata for the page a link opens on: no token, no ciphertext, no view spent (docs/api.md, `GET /bridges/:id/preview`).
  api.get<{ Params: BridgeParams }>('/api/bridges/:id/preview', async (request, reply) => {
    return reply.header('Cache-Control', 'no-store').send(await service.preview(request.params.id));
  });

  api.post<{ Params: BridgeParams }>('/api/bridges/:id/claims', async (request, reply) => {
    const result = await service.claim(request.params.id);
    return reply.status(201).send(result);
  });

  api.post<{ Params: BridgeParams; Body: MessageBody }>(
    '/api/bridges/:id/messages',
    {
      schema: {
        body: {
          type: 'object',
          required: ['id', 'kind'],
          additionalProperties: false,
          properties: {
            id: { type: 'string', maxLength: 22 },
            kind: { type: 'string', enum: ['text', 'file'] },
            header: { type: 'string' },
            body: { type: 'string' },
            upload: { type: 'string', maxLength: 64 },
          },
        },
      },
    },
    async (request, reply) => {
      const auth = await service.authenticate(request.params.id, bearer(request));
      const message = await service.postMessage(auth, request.body);
      return reply.status(201).send(message);
    },
  );

  // Files: announce, send the encrypted chunks as raw bytes, then attach the upload to a message.
  const chunkLimit = CHUNK_BYTES + CHUNK_OVERHEAD + 1024;
  const chunkRate = { rateLimit: { max: config.chunkRateLimitPerMinute, timeWindow: '1 minute' } };
  api.addContentTypeParser('application/octet-stream', { parseAs: 'buffer', bodyLimit: chunkLimit }, (_request, body, done) => {
    done(null, body);
  });

  api.post<{ Params: BridgeParams; Body: UploadBody }>(
    '/api/bridges/:id/uploads',
    {
      schema: {
        body: { type: 'object', required: ['chunks', 'size'], additionalProperties: false, properties: { chunks: { type: 'integer' }, size: { type: 'integer' } } },
      },
    },
    async (request, reply) => {
      const auth = await service.authenticate(request.params.id, bearer(request));
      return reply.status(201).send(await service.createUpload(auth, request.body));
    },
  );

  api.put<{ Params: UploadParams; Body: Buffer }>('/api/bridges/:id/uploads/:uploadId/chunks/:index', { bodyLimit: chunkLimit, config: chunkRate }, async (request, reply) => {
    if (!Buffer.isBuffer(request.body)) throw new ApiError('bad_request', 'Send the chunk as application/octet-stream.');
    const auth = await service.authenticate(request.params.id, bearer(request));
    await service.putChunk(auth, request.params.uploadId, request.params.index, request.body);
    return reply.status(204).send();
  });

  api.get<{ Params: ChunkParams }>('/api/bridges/:id/messages/:messageId/chunks/:index', { config: chunkRate }, async (request, reply) => {
    const auth = await service.authenticate(request.params.id, bearer(request));
    const chunk = await service.getChunk(auth, request.params.messageId, request.params.index);
    return reply.type('application/octet-stream').header('cache-control', 'no-store').send(chunk);
  });

  api.delete<{ Params: MessageParams }>('/api/bridges/:id/messages/:messageId', async (request, reply) => {
    const bridge = await service.requireOwner(request.params.id, bearer(request));
    await service.deleteMessage(bridge, request.params.messageId);
    return reply.status(204).send();
  });

  api.delete<{ Params: BridgeParams }>('/api/bridges/:id', async (request, reply) => {
    const bridge = await service.requireOwner(request.params.id, bearer(request));
    await service.deleteBridge(bridge);
    return reply.status(204).send();
  });

  // The native app on either side asks to be notified about this bridge (push.ts).
  api.post<{ Params: BridgeParams; Body: PushBody }>(
    '/api/bridges/:id/push',
    {
      schema: {
        body: {
          type: 'object',
          required: ['token', 'env'],
          additionalProperties: false,
          properties: { token: { type: 'string', maxLength: 200 }, env: { type: 'string', enum: ['sandbox', 'production'] } },
        },
      },
    },
    async (request, reply) => {
      const auth = await service.authenticate(request.params.id, bearer(request));
      await service.subscribePush(auth, pushTarget(request.body.token, request.body.env));
      return reply.status(204).send();
    },
  );

  api.get<{ Params: BridgeParams; Querystring: EventsQuery }>(
    '/api/bridges/:id/events',
    { schema: { querystring: { type: 'object', additionalProperties: false, properties: { device: { type: 'string', maxLength: 80 } } } } },
    async (request, reply) => {
      // the token is a Bearer header like everywhere else (the page reads the stream with fetch); `device` is what the page says it runs on
      const auth = await service.authenticate(request.params.id, bearer(request));
      streamEvents({ request, reply, budget: streams }, service, { auth, device: request.query.device });
      return reply;
    },
  );
}
