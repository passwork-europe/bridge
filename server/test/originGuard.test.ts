// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createBridge, makeApp, type TestContext } from './helpers.js';

/** OWASP ASVS 5.0, 3.5.1 to 3.5.3 and 3.5.8: a page of another site cannot use the API through a visitor's browser. */
describe('requests from other sites', () => {
  let ctx: TestContext;
  beforeEach(async () => {
    ctx = await makeApp({ corsOrigins: ['https://partner.example'] });
  });
  afterEach(() => ctx.app.close());

  it('refuses a claim sent by a page of another site and spends no view', async () => {
    const { bridgeId } = await createBridge(ctx, 3600, 1, 'secret');
    // a POST with no body and no token needs no preflight: without the guard this would spend the only view
    const forged = await ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/claims`, headers: { 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' } });
    expect(forged.statusCode).toBe(403);
    expect(forged.json()).toEqual({ error: 'forbidden', message: 'This API answers only the pages and apps of this Bridge server.' });
    const preview = await ctx.app.inject({ method: 'GET', url: `/api/bridges/${bridgeId}/preview` });
    expect(preview.json()).toMatchObject({ views: 0 });
    const own = await ctx.app.inject({ method: 'POST', url: `/api/bridges/${bridgeId}/claims`, headers: { 'sec-fetch-site': 'same-origin' } });
    expect(own.statusCode).toBe(201);
  });

  it('refuses every route and a sibling site, with or without an Origin header', async () => {
    const { bridgeId, ownerToken } = await createBridge(ctx);
    const calls = [
      { method: 'GET', url: '/api/health' },
      { method: 'GET', url: `/api/bridges/${bridgeId}/preview` },
      { method: 'POST', url: '/api/bridges', payload: { ttlSeconds: 3600, maxViews: 1 } },
      { method: 'PUT', url: `/api/bridges/${bridgeId}/uploads/x/chunks/0`, headers: { 'content-type': 'application/octet-stream' }, payload: Buffer.alloc(32) },
      { method: 'DELETE', url: `/api/bridges/${bridgeId}`, headers: { authorization: `Bearer ${ownerToken}` } },
      { method: 'POST', url: '/api/csp-report', headers: { 'content-type': 'application/csp-report' }, payload: '{}' },
    ] as const;
    for (const site of ['cross-site', 'same-site']) {
      for (const call of calls) {
        const res = await ctx.app.inject({ ...call, headers: { ...('headers' in call ? call.headers : {}), 'sec-fetch-site': site } });
        expect(res.statusCode, `${call.method} ${call.url} ${site}`).toBe(403);
      }
    }
    // an origin that only starts like a listed one is not that origin
    const other = await ctx.app.inject({ method: 'POST', url: '/api/bridges', headers: { 'sec-fetch-site': 'cross-site', origin: 'https://partner.example.evil.example' }, payload: { ttlSeconds: 3600, maxViews: 1 } });
    expect(other.statusCode).toBe(403);
    // the bridge the forged DELETE named is still there
    expect((await ctx.app.inject({ method: 'GET', url: `/api/bridges/${bridgeId}/preview` })).statusCode).toBe(200);
  });

  it('answers the native apps, the origins the operator lists, the site itself and clients that are not browsers', async () => {
    for (const headers of [
      { 'sec-fetch-site': 'cross-site', origin: 'app://bridge' },
      { 'sec-fetch-site': 'cross-site', origin: 'https://partner.example' },
      { 'sec-fetch-site': 'same-origin' },
      // typed into the address bar, or opened from a bookmark
      { 'sec-fetch-site': 'none' },
      // the CLI, curl, a health check: no browser, no header
      {},
    ]) {
      const res = await ctx.app.inject({ method: 'GET', url: '/api/health', headers });
      expect(res.statusCode, JSON.stringify(headers)).toBe(200);
    }
  });

  it('leaves the pages alone: a link from another site still opens a bridge page', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/b/anything', headers: { 'sec-fetch-site': 'cross-site' } });
    // no public directory in this test, so the page is a plain 404, not the guard's 403
    expect(res.statusCode).toBe(404);
  });
});
