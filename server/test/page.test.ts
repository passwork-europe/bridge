// SPDX-License-Identifier: AGPL-3.0-only
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it } from 'vitest';

import { buildApp, pageForRequest } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { robotsTag } from '../src/headers.js';
import { testConfig } from './helpers.js';

const HTML = '<head><meta property="og:image" content="/og.png" /><meta name="twitter:image" content="/og.png" /></head><div id="root"></div>';

function publicDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'bridge-public-'));
  writeFileSync(join(dir, 'index.html'), HTML);
  writeFileSync(join(dir, 'og.png'), 'png');
  return dir;
}

describe('the page and its link preview', () => {
  let close: (() => Promise<void>) | null = null;
  afterEach(async () => {
    await close?.();
    close = null;
  });

  it('gives the preview picture a full address from the proxy’s protocol and host, on / and on every page route', async () => {
    const app = buildApp({ config: testConfig({ publicDir: publicDir(), trustProxy: 1 }) });
    close = () => app.close();
    const headers = { host: 'bridge.example.com', 'x-forwarded-proto': 'https' };
    for (const url of ['/', '/b/abc', '/connect']) {
      const res = await app.inject({ method: 'GET', url, headers });
      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toMatch(/^text\/html/);
      expect(res.headers['cache-control']).toBe('no-cache');
      expect(res.body).toContain('property="og:image" content="https://bridge.example.com/og.png"');
      expect(res.body).toContain('name="twitter:image" content="https://bridge.example.com/og.png"');
    }
    // the picture itself is a plain static file, and a public page may be indexed
    const png = await app.inject({ method: 'GET', url: '/og.png', headers });
    expect(png.statusCode).toBe(200);
    expect(png.headers['x-robots-tag']).toBeUndefined();
    const bridge = await app.inject({ method: 'GET', url: '/b/abc?from=share', headers });
    expect(bridge.headers['x-robots-tag']).toBe('noindex, nofollow');
    // the API still answers 404 in JSON
    const api = await app.inject({ method: 'GET', url: '/api/nothing', headers });
    expect(api.statusCode).toBe(404);
    expect(api.json()).toMatchObject({ error: 'not_found' });
  });

  it('sends HSTS on HTTPS as the trusted proxy reports it, and not on plain HTTP or a header nobody vouches for', async () => {
    const proxied = buildApp({ config: testConfig({ publicDir: publicDir(), trustProxy: 1 }) });
    const direct = buildApp({ config: testConfig({ publicDir: publicDir() }) });
    close = async () => {
      await proxied.close();
      await direct.close();
    };
    const https = { 'x-forwarded-proto': 'https' };
    for (const url of ['/', '/og.png', '/api/health']) {
      const res = await proxied.inject({ method: 'GET', url, headers: https });
      expect(res.headers['strict-transport-security']).toBe('max-age=63072000; includeSubDomains');
    }
    expect((await proxied.inject({ method: 'GET', url: '/' })).headers['strict-transport-security']).toBeUndefined();
    expect((await direct.inject({ method: 'GET', url: '/', headers: https })).headers['strict-transport-security']).toBeUndefined();
  });

  it('leaves the address relative when the Host header is not a plain host', () => {
    expect(pageForRequest(HTML, 'https', 'evil.example"><script>')).toBe(HTML);
    expect(pageForRequest(HTML, 'javascript', 'bridge.example.com')).toBe(HTML);
    expect(pageForRequest(HTML, 'http', 'localhost:8080')).toContain('content="http://localhost:8080/og.png"');
    expect(pageForRequest(HTML, 'http', '[::1]:8080')).toContain('content="http://[::1]:8080/og.png"');
  });

  it('marks the page as the official instance only when asked', () => {
    const withMeta = '<meta name="bridge-instance" content="official" /><meta property="og:image" content="/og.png" />';
    expect(pageForRequest(withMeta, 'https', 'bridge.example.com', false)).toContain('content=""');
    expect(pageForRequest(withMeta, 'https', 'bridge.example.com', false)).not.toContain('content="official"');
    expect(pageForRequest(withMeta, 'https', 'bridge.example.com', true)).toContain('content="official"');
    expect(loadConfig({}).officialInstance).toBe(false);
    expect(loadConfig({ BRIDGE_OFFICIAL_INSTANCE: '1' }).officialInstance).toBe(true);
  });

  it('isolates the pages and the API: opener policy, resource policy, no referrer, styles from files only, Trusted Types as a report', async () => {
    const app = buildApp({ config: testConfig({ publicDir: publicDir() }) });
    close = () => app.close();
    const home = await app.inject({ method: 'GET', url: '/' });
    expect(home.headers['cross-origin-opener-policy']).toBe('same-origin');
    expect(home.headers['referrer-policy']).toBe('no-referrer');
    expect(home.headers['x-robots-tag']).toBeUndefined();
    expect((await app.inject({ method: 'GET', url: '/connect' })).headers['x-robots-tag']).toBeUndefined();
    expect((await app.inject({ method: 'GET', url: '/b/abc' })).headers['x-robots-tag']).toBe('noindex, nofollow');
    // the page may ask for the device's position (sharing a place in a chat); no frame it embeds may
    expect(home.headers['permissions-policy']).toBe('camera=(), microphone=(), geolocation=(self)');
    const policy = String(home.headers['content-security-policy']);
    expect(policy).toContain("style-src 'self';");
    // the only frame the page may open is Google Maps, shown on a press (CHAT-LOC-05)
    expect(policy).toContain('frame-src https://www.google.com;');
    expect(policy).toContain("style-src-attr 'unsafe-inline'");
    expect(policy).not.toMatch(/style-src 'self' 'unsafe-inline'/);
    expect(policy).not.toContain("script-src 'self' 'unsafe-inline'");
    // a report only, so a violation shows in the console and nothing breaks
    expect(home.headers['content-security-policy-report-only']).toBe("require-trusted-types-for 'script'; trusted-types 'none'; report-uri /api/csp-report; report-to csp");
    expect(policy).not.toContain('require-trusted-types-for');
    // ASVS 3.4.3: no plugin content and no <base> that would move the page's relative addresses; 3.4.7: violations are reported
    expect(policy).toContain("object-src 'none'; base-uri 'none';");
    expect(policy).toContain('report-uri /api/csp-report; report-to csp');
    expect(home.headers['reporting-endpoints']).toBe('csp="/api/csp-report"');
    // the page is not a resource for other sites; the API, its chunks and its streams are
    expect(home.headers['cross-origin-resource-policy']).toBeUndefined();
    const api = await app.inject({ method: 'GET', url: '/api/health' });
    expect(api.headers['x-robots-tag']).toBe('noindex, nofollow');
    expect(robotsTag('/b/abc')).toBe('noindex, nofollow');
    expect(robotsTag('/api/bridges/abc')).toBe('noindex, nofollow');
    expect(robotsTag('/developers')).toBeUndefined();
    expect(api.headers['cross-origin-resource-policy']).toBe('same-origin');
    expect(api.headers['cross-origin-opener-policy']).toBe('same-origin');
    const missing = await app.inject({ method: 'GET', url: '/api/bridges/nothing/messages/x/chunks/0' });
    expect(missing.headers['cross-origin-resource-policy']).toBe('same-origin');
    // the embed lives in other sites' frames: no opener policy there, the rest as everywhere
    const embed = await app.inject({ method: 'GET', url: '/embed' });
    expect(embed.headers['cross-origin-opener-policy']).toBeUndefined();
    expect(embed.headers['referrer-policy']).toBe('no-referrer');
    expect(embed.headers['content-security-policy-report-only']).toBeDefined();
  });

  it('lets other sites frame the pages (the embed) but never the API, unless embedding is turned off or narrowed', async () => {
    const open = buildApp({ config: testConfig({ publicDir: publicDir() }) });
    const page = await open.inject({ method: 'GET', url: '/embed' });
    expect(page.headers['content-security-policy']).toContain('frame-ancestors *');
    expect(page.headers['x-frame-options']).toBeUndefined();
    const api = await open.inject({ method: 'GET', url: '/api/health' });
    expect(api.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(api.headers['x-frame-options']).toBe('DENY');
    const home = await open.inject({ method: 'GET', url: '/?embed=1' });
    expect(home.headers['content-security-policy']).toContain('frame-ancestors *');
    const bridgePage = await open.inject({ method: 'GET', url: '/b/abc' });
    expect(bridgePage.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(bridgePage.headers['x-frame-options']).toBe('DENY');
    await open.close();

    const closed = buildApp({ config: testConfig({ publicDir: publicDir(), embedOrigins: [] }) });
    const shut = await closed.inject({ method: 'GET', url: '/' });
    expect(shut.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(shut.headers['x-frame-options']).toBe('DENY');
    await closed.close();

    const listed = buildApp({ config: testConfig({ publicDir: publicDir(), embedOrigins: ['https://a.example', 'https://b.example:8443'] }) });
    const some = await listed.inject({ method: 'GET', url: '/embed' });
    expect(some.headers['content-security-policy']).toContain('frame-ancestors https://a.example https://b.example:8443');
    await listed.close();
  });

  it('tells every crawler to skip bridge pages and names no separate AI or archive group', () => {
    const text = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../web/public/robots.txt'), 'utf8');
    expect(text).toContain('User-agent: *');
    expect(text).toContain('Disallow: /b/');
    expect(text).not.toMatch(/^Disallow: \/\s*$/m);
    expect(text.match(/^User-agent:.*$/gm)).toEqual(['User-agent: *']);
    expect(text).not.toMatch(/GPTBot|ClaudeBot|Google-Extended|CCBot|Amazonbot|archive\.org_bot|ia_archiver/);
  });

  it('refuses to start without index.html in the public folder', () => {
    const empty = mkdtempSync(join(tmpdir(), 'bridge-empty-'));
    expect(() => buildApp({ config: testConfig({ publicDir: empty }) })).toThrow(/has no index.html/);
  });
});

describe('the native apps', () => {
  let close: (() => Promise<void>) | null = null;
  afterEach(async () => {
    await close?.();
    close = null;
  });

  it('may call the API from their own origin, with a bearer token, while other origins stay out unless listed', async () => {
    const app = buildApp({ config: testConfig({ corsOrigins: ['https://site.example'] }) });
    close = () => app.close();
    const preflight = await app.inject({
      method: 'OPTIONS',
      url: '/api/bridges/abc',
      headers: { origin: 'app://bridge', 'access-control-request-method': 'GET', 'access-control-request-headers': 'authorization' },
    });
    expect(preflight.statusCode).toBe(204);
    expect(preflight.headers['access-control-allow-origin']).toBe('app://bridge');
    expect(preflight.headers['access-control-allow-methods']).toContain('GET');
    expect(preflight.headers['access-control-allow-headers']).toBe('authorization');

    const create = await app.inject({ method: 'POST', url: '/api/bridges', headers: { origin: 'app://bridge' }, payload: { ttlSeconds: 3600, maxViews: 1 } });
    expect(create.statusCode).toBe(201);
    expect(create.headers['access-control-allow-origin']).toBe('app://bridge');

    const listed = await app.inject({ method: 'GET', url: '/api/health', headers: { origin: 'https://site.example' } });
    expect(listed.headers['access-control-allow-origin']).toBe('https://site.example');
    const other = await app.inject({ method: 'GET', url: '/api/health', headers: { origin: 'https://other.example' } });
    expect(other.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('get the association file that opens the server’s links in them, only when their ids are configured', async () => {
    const app = buildApp({ config: testConfig({ publicDir: publicDir(), appleAppIds: ['ABCDE12345.com.example.bridge'] }) });
    close = () => app.close();
    for (const url of ['/.well-known/apple-app-site-association', '/apple-app-site-association']) {
      const res = await app.inject({ method: 'GET', url });
      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toMatch(/^application\/json/);
      expect(res.json()).toEqual({
        applinks: { details: [{ appIDs: ['ABCDE12345.com.example.bridge'], components: [{ '/': '/b/*' }, { '/': '/connect' }] }] },
      });
    }
    await app.close();
    close = null;

    const plain = buildApp({ config: testConfig({ publicDir: publicDir(), appleAppIds: [] }) });
    close = () => plain.close();
    const res = await plain.inject({ method: 'GET', url: '/.well-known/apple-app-site-association' });
    // without ids there is no file: the page's fallback answers, as for any unknown path
    expect(res.headers['content-type']).toMatch(/^text\/html/);
  });

  it('publishes the official app for universal links unless the variable says otherwise', () => {
    expect(loadConfig({}).appleAppIds).toEqual(['7FYJ4A5FZ7.com.passwork.bridge']);
    expect(loadConfig({ BRIDGE_APPLE_APP_IDS: '' }).appleAppIds).toEqual([]);
    expect(loadConfig({ BRIDGE_APPLE_APP_IDS: 'AAAAAAAAAA.a.b' }).appleAppIds).toEqual(['AAAAAAAAAA.a.b']);
  });
});
