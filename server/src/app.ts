// SPDX-License-Identifier: AGPL-3.0-only
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';

import { APP_ORIGIN, type Config } from './config.js';
import { installErrorHandler } from './errorHandler.js';
import { scrubError } from './storage/unavailable.js';
import { installOriginGuard } from './originGuard.js';
import { installHeaders, installPages } from './pages.js';
import { BridgeService } from './service.js';
import { installClientAddress } from './clientAddress.js';
import { NearbyHub } from './nearby.js';
import { ApnsPusher, noPusher, type Pusher } from './push.js';
import { registerBridgeRoutes } from './routes/bridges.js';
import { registerConnectRoutes } from './routes/connect.js';
import { registerNearbyRoutes } from './routes/nearby.js';
import { registerReportRoutes } from './routes/reports.js';
import { StreamBudget } from './streamRoutes.js';
import { MemoryBlobs, type BlobStore } from './storage/blobs.js';
import { MemoryStore, type BridgeStore } from './store.js';
import type { Clock } from './time.js';

export { pageForRequest } from './headers.js';
export { MAX_STREAMS_PER_BRIDGE, MAX_STREAMS_PER_IP } from './streamRoutes.js';

export interface AppOptions {
  readonly config: Config;
  readonly store?: BridgeStore;
  /** Where the chunks of files are; by default the memory of the process, like the default store. */
  readonly blobs?: BlobStore;
  readonly clock?: Clock;
  /** Log requests at `config.logLevel`; off by default (tests). */
  readonly logger?: boolean;
  /** Where notifications go; by default APNs when `config.apns` is set, nowhere otherwise. */
  readonly pusher?: Pusher;
}

/**
 * Request URLs as they go to the log, the same way nginx writes them (`$logged_uri`): the query is never written out
 * (it holds only what a page says about itself, but all the same), and neither is a bridge, connect session or Nearby
 * offer id, which is all it takes to spend a view. The route stays: `/api/bridges/:id/messages`.
 */
export function redactUrl(url: string): string {
  const query = url.indexOf('?');
  const path = (query === -1 ? url : url.slice(0, query))
    .replace(/^\/b\/.*$/, '/b/:id')
    .replace(/^\/api\/bridges\/[^/]+/, '/api/bridges/:id')
    .replace(/^\/api\/connect\/[^/]+/, '/api/connect/:session')
    .replace(/^\/api\/nearby\/offers\/[^/]+/, '/api/nearby/offers/:id');
  return query === -1 ? path : `${path}?[redacted]`;
}

function trustHops(hops: number): (address: string, hop: number) => boolean {
  return (_address, hop) => hop < hops;
}

export function buildApp(options: AppOptions): FastifyInstance {
  const { config } = options;
  const store = options.store ?? new MemoryStore();
  const blobs = options.blobs ?? new MemoryBlobs();
  const clock = options.clock ?? Date.now;
  let logPush: (message: string, detail?: unknown) => void = () => undefined;
  const pusher = options.pusher ?? (config.apns === null ? noPusher : new ApnsPusher(config.apns, undefined, (message, detail) => {
    logPush(message, detail);
  }));
  const service = new BridgeService(store, blobs, config, clock, pusher);
  const nearby = new NearbyHub(service, clock, pusher);
  const app = Fastify({
    logger:
      options.logger === true
        ? {
            level: config.logLevel,
            serializers: {
              req: (request: FastifyRequest) => ({ method: request.method, url: redactUrl(request.url) }),
            },
          }
        : false,
    // A number of hops becomes “trust the nearest n proxies”, as proxy-addr reads it.
    trustProxy: typeof config.trustProxy === 'number' ? trustHops(config.trustProxy) : config.trustProxy,
    bodyLimit: config.maxBodyBytes + 64 * 1024,
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false } },
  });
  logPush = (message, detail) => {
    app.log.warn({ detail }, message);
  };
  app.decorate('service', service);
  app.decorate('nearby', nearby);
  const streams = new StreamBudget();

  installClientAddress(app, config.clientIpHeader);
  installHeaders(app, config);
  installErrorHandler(app, config.secrets);

  void app.register(async (api) => {
    // the native apps call the API from their own origin; anyone else only from the origins the operator lists
    const origins = [APP_ORIGIN, ...config.corsOrigins];
    await api.register(cors, { origin: origins, methods: ['GET', 'POST', 'PUT', 'DELETE'] });
    // and a page of any other site is refused outright, also where CORS asks nothing (originGuard.ts)
    installOriginGuard(api, origins);
    await api.register(rateLimit, {
      max: config.rateLimitPerMinute,
      timeWindow: '1 minute',
      errorResponseBuilder: () => ({ statusCode: 429, error: 'rate_limited', message: 'Too many requests. Please try again later.' }),
    });

    // ok only while the stores answer: Bridge never serves an empty store in place of one it cannot reach
    api.get('/api/health', async (_request, reply) => {
      try {
        await service.check();
        return { ok: true };
      } catch (error) {
        api.log.error({ err: scrubError(error, config.secrets) }, 'storage check failed');
        return reply.status(503).send({ ok: false });
      }
    });
    const context = { service, nearby, config, streams };
    registerBridgeRoutes(api, context);
    registerConnectRoutes(api, context);
    registerNearbyRoutes(api, context);
    registerReportRoutes(api);
  });

  installPages(app, config);

  // The upkeep runs outside any request: an error in it is logged and the next round runs, it never stops the server.
  let sweeping = false;
  const sweeper = setInterval(() => {
    try {
      nearby.sweep();
    } catch (error) {
      app.log.error({ err: scrubError(error, config.secrets) }, 'sweep failed');
    }
    // one round at a time: a slow bucket must not pile rounds up
    if (sweeping) return;
    sweeping = true;
    Promise.resolve()
      .then(() => service.sweep())
      .catch((error: unknown) => {
        app.log.error({ err: scrubError(error, config.secrets) }, 'sweep failed');
      })
      .finally(() => {
        sweeping = false;
      });
  }, 30_000);
  sweeper.unref();
  app.addHook('onClose', async () => {
    clearInterval(sweeper);
    await store.close();
    await blobs.close();
  });

  return app;
}

declare module 'fastify' {
  interface FastifyInstance {
    service: BridgeService;
    nearby: NearbyHub;
  }
}
