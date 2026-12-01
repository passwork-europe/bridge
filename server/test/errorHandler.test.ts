// SPDX-License-Identifier: AGPL-3.0-only
import Fastify, { type FastifyInstance } from 'fastify';
import { describe, expect, it } from 'vitest';

import { installErrorHandler } from '../src/errorHandler.js';

async function appThatThrows(error: unknown): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });
  installErrorHandler(app);
  app.get('/boom', () => {
    throw error;
  });
  await app.ready();
  return app;
}

describe('error handler', () => {
  it('answers an unexpected error with a fixed line and never its own wording', async () => {
    const app = await appThatThrows(new Error('ENOENT /secret/path/with/token'));
    const response = await app.inject({ method: 'GET', url: '/boom' });
    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({ error: 'internal', message: 'Unknown server error' });
    expect(response.body).not.toContain('secret/path');
  });

  it('answers 503, with a fixed line, when a store cannot be reached', async () => {
    for (const error of [new Error('Connection is closed.'), Object.assign(new Error('connect ECONNREFUSED 10.0.0.5:6379'), { code: 'ECONNREFUSED' })]) {
      const response = await (await appThatThrows(error)).inject({ method: 'GET', url: '/boom' });
      expect(response.statusCode).toBe(503);
      expect(response.body).not.toContain('10.0.0.5');
    }
  });

  it('answers 507 storage_full when the disk is full', async () => {
    for (const error of [Object.assign(new Error('no space'), { code: 'ENOSPC' }), Object.assign(new Error('OutOfDiskSpace: no space left on device'), { code: 14031, codeName: 'OutOfDiskSpace' })]) {
      const response = await (await appThatThrows(error)).inject({ method: 'GET', url: '/boom' });
      expect(response.statusCode).toBe(507);
      expect(response.json<{ error: string }>().error).toBe('storage_full');
      expect(response.body).not.toContain('OutOfDiskSpace');
    }
  });

  it('answers 503 when MongoDB is not the primary', async () => {
    const response = await (await appThatThrows(Object.assign(new Error('not primary'), { code: 10107, name: 'MongoServerError' }))).inject({ method: 'GET', url: '/boom' });
    expect(response.statusCode).toBe(503);
    expect(response.body).not.toContain('not primary');
  });

  it('answers 500 for a permission fault on the blob directory', async () => {
    const response = await (await appThatThrows(Object.assign(new Error('denied'), { code: 'EACCES' }))).inject({ method: 'GET', url: '/boom' });
    expect(response.statusCode).toBe(500);
  });

  it('keeps the framework wording of a client error out of the answer', async () => {
    const app = await appThatThrows(Object.assign(new Error('internal detail'), { statusCode: 400 }));
    const response = await app.inject({ method: 'GET', url: '/boom' });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'bad_request', message: 'Bad request.' });
  });

  it('maps a rate limit and an oversized body to their own codes', async () => {
    const limited = await (await appThatThrows(Object.assign(new Error('x'), { statusCode: 429 }))).inject({ method: 'GET', url: '/boom' });
    expect(limited.statusCode).toBe(429);
    expect(limited.json<{ error: string }>().error).toBe('rate_limited');
    const large = await (await appThatThrows(Object.assign(new Error('x'), { statusCode: 413 }))).inject({ method: 'GET', url: '/boom' });
    expect(large.statusCode).toBe(413);
    expect(large.json<{ error: string }>().error).toBe('payload_too_large');
  });
});
