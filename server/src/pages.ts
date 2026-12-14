// SPDX-License-Identifier: AGPL-3.0-only
import fastifyStatic from '@fastify/static';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import type { Config } from './config.js';
import { API_HEADERS, HSTS, isEmbedUrl, pageHeaders, requestOrigin, robotsTag, SECURITY_HEADERS } from './headers.js';
import { discoveryDocument, renderPublicPage, type DiscoveryName } from './public/site.js';

/** Security headers on every response, the embed's own set on its pages, and no caching of anything under `/api/`. */
export function installHeaders(app: FastifyInstance, config: Config): void {
  const EMBED_HEADERS = pageHeaders(config.embedOrigins);
  app.addHook('onSend', (request, reply, payload, done) => {
    const type = reply.getHeader('content-type');
    const page = typeof type === 'string' && type.startsWith('text/html');
    const headers = request.url.startsWith('/api/') ? API_HEADERS : page && isEmbedUrl(request.url) ? EMBED_HEADERS : SECURITY_HEADERS;
    for (const [name, value] of Object.entries(headers)) void reply.header(name, value);
    const robots = robotsTag(request.url);
    if (robots !== undefined) void reply.header('x-robots-tag', robots);
    if (request.protocol === 'https') void reply.header('strict-transport-security', HSTS);
    // nothing the API returns may be cached: ciphertext, tokens and wrapped keys are for one reader, once
    if (request.url.startsWith('/api/') && !reply.hasHeader('cache-control')) void reply.header('cache-control', 'no-store');
    done(null, payload);
  });
}

/**
 * The web app: the single page (read once, so a restart is needed after a build), the static files and the page for every
 * address that is not the API, and the file that lets the Apple apps open bridge links.
 */
export function installPages(app: FastifyInstance, config: Config): void {
  const sendDiscovery = (name: DiscoveryName) => (request: FastifyRequest, reply: FastifyReply): void => {
    const document = discoveryDocument(name, requestOrigin(request.protocol, request.host), config.officialInstance);
    void reply.type(document.type).header('cache-control', 'public, max-age=300').send(document.body);
  };
  // These are real documents. They must answer before the single-page fallback, and with their own type.
  app.get('/robots.txt', sendDiscovery('robots'));
  app.get('/sitemap.xml', sendDiscovery('sitemap'));
  app.get('/llms.txt', sendDiscovery('llms'));
  app.get('/llms-full.txt', sendDiscovery('llms-full'));
  app.get('/agents.md', sendDiscovery('agents'));

  // The single page, read once; every page route gets it with the preview picture's address filled in.
  let indexHtml: string | null = null;
  if (config.publicDir !== null) {
    const file = join(resolve(config.publicDir), 'index.html');
    if (!existsSync(file)) throw new Error(`BRIDGE_PUBLIC_DIR "${resolve(config.publicDir)}" has no index.html`);
    indexHtml = readFileSync(file, 'utf8');
  }
  const sendPage = (request: FastifyRequest, reply: FastifyReply): void => {
    void reply
      .type('text/html; charset=utf-8')
      .header('cache-control', 'no-cache')
      .send(renderPublicPage(indexHtml ?? '', { protocol: request.protocol, host: request.host, url: request.url, official: config.officialInstance }));
  };

  app.setNotFoundHandler((request, reply) => {
    if (request.url.startsWith('/api/')) {
      void reply.status(404).send({ error: 'not_found', message: 'No such endpoint.' });
      return;
    }
    if (indexHtml !== null) {
      sendPage(request, reply);
      return;
    }
    void reply.status(404).send({ error: 'not_found', message: 'Not found.' });
  });

  if (config.publicDir !== null) {
    const root = resolve(config.publicDir);
    void app.register(fastifyStatic, {
      root,
      index: false,
      maxAge: '1h',
      immutable: false,
    });
    app.get('/', (request, reply) => {
      sendPage(request, reply);
    });
  }

  // Universal links: with the apps' ids configured, iOS and macOS read this file once and open the server's bridge
  // and connect links in the app instead of the browser (apps/apple/README.md). Apple looks in /.well-known first.
  if (config.appleAppIds.length > 0) {
    const association = {
      applinks: { details: [{ appIDs: [...config.appleAppIds], components: [{ '/': '/b/*' }, { '/': '/connect' }] }] },
    };
    for (const path of ['/.well-known/apple-app-site-association', '/apple-app-site-association']) {
      app.get(path, (_request, reply) => {
        void reply.type('application/json').header('cache-control', 'public, max-age=3600').send(association);
      });
    }
  }
}
