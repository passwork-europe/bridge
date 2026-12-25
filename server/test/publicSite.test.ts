// SPDX-License-Identifier: AGPL-3.0-only
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it } from 'vitest';

import { buildApp } from '../src/app.js';
import { HOME_DESCRIPTION, HOME_TITLE, applyOfficial, publicPaths, renderPublicPage } from '../src/public/site.js';
import { testConfig } from './helpers.js';

const SHELL = `<!doctype html><html lang="en"><head>
<meta charset="UTF-8" />
<meta name="bridge-instance" content="" />
<meta name="description" content="${HOME_DESCRIPTION}" />
<meta property="og:type" content="website" />
<meta property="og:title" content="${HOME_TITLE}" />
<meta property="og:description" content="${HOME_DESCRIPTION}" />
<meta property="og:image" content="/og.png" />
<meta name="twitter:image" content="/og.png" />
<title>${HOME_TITLE}</title>
<!--bridge:head-->
</head><body>
<div id="root"><!--bridge:body--></div>
</body></html>`;

function dir(): string {
  const root = mkdtempSync(join(tmpdir(), 'bridge-public-'));
  writeFileSync(join(root, 'index.html'), SHELL);
  writeFileSync(join(root, 'og.png'), 'png');
  // A static file must not win over the route that adds the sitemap line.
  writeFileSync(join(root, 'robots.txt'), 'User-agent: *\nDisallow: /only-the-static-file\n');
  return root;
}

function jsonLd(html: string): { '@graph': { '@type': string | string[] }[] } {
  const match = /<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/u.exec(html);
  expect(match?.[1]).toBeTruthy();
  return JSON.parse(match?.[1] ?? '{}') as { '@graph': { '@type': string | string[] }[] };
}

describe('public pages', () => {
  let close: (() => Promise<void>) | null = null;
  afterEach(async () => {
    await close?.();
    close = null;
  });

  it('keeps the home title in the real shell and the markers the server fills', () => {
    const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../web/index.html'), 'utf8');
    expect(html).toContain(`<title>${HOME_TITLE}</title>`);
    expect(html).toContain(`content="${HOME_DESCRIPTION}"`);
    expect(html).toContain('<!--bridge:head-->');
    expect(html).toContain('<!--bridge:body-->');
    expect(html).not.toContain('name="robots"');
  });

  it('serves robots, a host sitemap, llms files and the agent markdown without the single-page fallback', async () => {
    const app = buildApp({ config: testConfig({ publicDir: dir(), trustProxy: 1, officialInstance: false }) });
    close = () => app.close();
    const headers = { host: 'bridge.example.com', 'x-forwarded-proto': 'https' };

    const robots = await app.inject({ method: 'GET', url: '/robots.txt', headers });
    expect(robots.headers['content-type']).toMatch(/^text\/plain/);
    expect(robots.body).toContain('User-agent: *');
    expect(robots.body).toContain('Disallow: /b/');
    expect(robots.body).not.toContain('only-the-static-file');
    expect(robots.body).not.toMatch(/^Disallow: \/\s*$/m);
    expect(robots.body.match(/^User-agent:.*$/gm)).toEqual(['User-agent: *']);
    expect(robots.body).toContain('Sitemap: https://bridge.example.com/sitemap.xml');
    expect(robots.body).not.toMatch(/GPTBot|ClaudeBot|Google-Extended/);

    const map = await app.inject({ method: 'GET', url: '/sitemap.xml', headers });
    expect(map.headers['content-type']).toMatch(/xml/);
    expect(map.body).toContain('https://bridge.example.com/');
    expect(map.body).toContain('https://bridge.example.com/cases');
    expect(map.body).toContain('https://bridge.example.com/developers');
    expect(map.body).toContain('https://bridge.example.com/agents');
    expect(map.body).not.toContain('/privacy');
    expect(map.body).not.toContain('/responsible-use');
    expect(map.body).not.toContain('/b/');
    expect(map.body).not.toContain('/api/');
    expect(map.body).not.toContain('/connect');
    expect(map.body).not.toContain('bridge.passwork.pro');

    const llms = await app.inject({ method: 'GET', url: '/llms.txt', headers });
    expect(llms.headers['content-type']).toMatch(/^text\/plain/);
    expect(llms.body).toContain('not an access control');
    expect(llms.body).toContain('[Test vectors](https://github.com/passwork-europe/bridge/blob/main/docs/test-vectors.json)');
    expect(llms.body).toContain('[passwork-bridge on PyPI](https://pypi.org/project/passwork-bridge/)');
    expect(llms.body).not.toContain('](/privacy)');
    expect(llms.body).not.toContain('](/responsible-use)');
    const full = await app.inject({ method: 'GET', url: '/llms-full.txt', headers });
    expect(full.body).toContain('passwork-bridge send');
    expect(full.body).not.toContain('](/privacy)');
    expect(full.headers['content-type']).not.toMatch(/html/);

    const agents = await app.inject({ method: 'GET', url: '/agents.md', headers });
    expect(agents.statusCode).toBe(200);
    expect(agents.headers['content-type']).toMatch(/^text\/markdown/);
    expect(agents.body.startsWith('# For AI agents')).toBe(true);
    expect(agents.body).not.toContain('<!doctype');
    expect(agents.headers['x-robots-tag']).toBeUndefined();
    expect(agents.headers['content-security-policy']).toContain("script-src 'self'");
    expect(String(agents.headers['content-security-policy'])).not.toContain("script-src 'self' 'unsafe-inline'");
    expect(String(agents.headers['content-security-policy'])).toContain("style-src 'self';");
  });

  it('adds Passwork pages only on the official instance, and never writes a bridge id or a bad host into the page', async () => {
    const official = buildApp({ config: testConfig({ publicDir: dir(), trustProxy: 1, officialInstance: true }) });
    const plain = buildApp({ config: testConfig({ publicDir: dir(), trustProxy: 1, officialInstance: false }) });
    close = async () => {
      await official.close();
      await plain.close();
    };
    const headers = { host: 'bridge.example.com', 'x-forwarded-proto': 'https' };
    const map = await official.inject({ method: 'GET', url: '/sitemap.xml', headers });
    expect(map.body).toContain('https://bridge.example.com/privacy');
    expect(map.body).toContain('https://bridge.example.com/responsible-use');
    expect(publicPaths(true)).toContain('/privacy');
    expect(publicPaths(false)).not.toContain('/privacy');

    const privacy = await official.inject({ method: 'GET', url: '/privacy', headers });
    expect(privacy.body).toContain('Passwork Europe S.L.');
    expect(privacy.body).toContain('>We can’t read what you send</h1>');
    expect(privacy.body).not.toContain('this file is the English source');
    expect(privacy.body).toContain('rel="canonical" href="https://bridge.example.com/privacy"');
    const privacyLd = jsonLd(privacy.body);
    expect(privacyLd['@graph'].some((node) => node['@type'] === 'Organization')).toBe(true);

    const hidden = await plain.inject({ method: 'GET', url: '/privacy', headers });
    expect(hidden.body).not.toContain('Passwork Europe S.L.');
    expect(hidden.body).not.toContain('>We can’t read what you send</h1>');
    expect(hidden.body).not.toContain('rel="canonical"');

    const home = await plain.inject({ method: 'GET', url: '/', headers });
    expect(home.body).toContain('<div id="root"><article id="prerender"');
    expect(home.body).not.toContain('<noscript>');
    expect(home.body).toContain('Secure one-time sharing of passwords');
    expect(home.body).toContain('href="/agents"');
    expect(home.body).toContain('href="https://passwork.pro/bridge/"');
    expect(home.body).toContain('>About</a>');
    expect(home.body).toContain('href="https://passwork.pro/bridge/developers/"');
    expect(home.body).not.toContain('href="/cases"');
    expect(home.body).not.toContain('href="/developers"');
    expect(home.body).not.toContain('href="/privacy"');
    expect(home.headers['x-robots-tag']).toBeUndefined();
    const homeLd = jsonLd(home.body);
    const types = homeLd['@graph'].map((node) => node['@type']);
    expect(types).toContain('WebSite');
    expect(types).toContain('WebApplication');
    expect(types).toContain('SoftwareSourceCode');
    expect(types).not.toContain('Organization');
    expect(home.body).not.toContain('bridge.passwork.pro');

    const officialHome = await official.inject({ method: 'GET', url: '/', headers });
    expect(jsonLd(officialHome.body)['@graph'].some((node) => node['@type'] === 'Organization')).toBe(true);
    expect(officialHome.body).toContain('href="/privacy"');
    expect(officialHome.body).toContain('content="official"');

    const embed = await plain.inject({ method: 'GET', url: '/?embed=1', headers });
    expect(embed.body).not.toContain('id="prerender"');
    expect(embed.body).toContain('id="root"');

    const bridge = await plain.inject({ method: 'GET', url: '/b/BridgeIdSecret99', headers });
    expect(bridge.body).not.toContain('BridgeIdSecret99');
    expect(bridge.body).not.toContain('rel="canonical"');
    expect(bridge.headers['x-robots-tag']).toBe('noindex, nofollow');

    const odd = renderPublicPage(SHELL, { protocol: 'https', host: 'evil.example"><script>', url: '/cases', official: false });
    expect(odd).not.toContain('evil.example');
    expect(odd).not.toContain('<script>alert');
    expect(applyOfficial('before\n<!-- official -->\n- [Privacy](/privacy)\n<!-- /official -->\nafter\n', false)).not.toContain('/privacy');
    expect(applyOfficial('before\n<!-- official -->\n- [Privacy](/privacy)\n<!-- /official -->\nafter\n', true)).toContain('](/privacy)');
  });

  it('puts the agent guide on /agents with the same headings as /agents.md', async () => {
    const app = buildApp({ config: testConfig({ publicDir: dir(), officialInstance: true }) });
    close = () => app.close();
    const headers = { host: 'localhost:8080' };
    const page = await app.inject({ method: 'GET', url: '/agents', headers });
    const raw = await app.inject({ method: 'GET', url: '/agents.md', headers });
    expect(page.headers['content-type']).toMatch(/html/);
    expect(page.body).toContain('lang="en"');
    expect(page.body).toContain('<h1 id="for-ai-agents">For AI agents</h1>');
    expect(page.body).toContain('<h2 id="preview-is-not-opening">Preview is not opening</h2>');
    expect(page.body).toContain('href="#preview-is-not-opening"');
    expect(page.body).toContain('<h2 id="when-not-to-use-it">When not to use it</h2>');
    expect(raw.body).toContain('https://bridge.passwork.pro/developers');
    expect(raw.body).not.toMatch(/\]\(\//u);
    expect(page.body).toContain('href="http://localhost:8080/agents"');
    expect(page.body).toContain('type="text/markdown"');
    expect(page.body).toContain('inLanguage":"en"');
    const guide = jsonLd(page.body)['@graph'].find((node) => node['@type'] === 'TechArticle');
    expect(guide).toBeTruthy();
    for (const heading of ['When to use it', 'Send', 'Receive', 'Preview is not opening', 'Protect the link and the secret']) {
      expect(raw.body).toContain(`## ${heading}`);
      expect(page.body).toContain(`>${heading}</h2>`);
    }
    expect(page.body).not.toContain('hunter2');
    expect(raw.body).not.toContain('hunter2');
    const cases = await app.inject({ method: 'GET', url: '/cases', headers });
    expect(cases.body).toContain('For everything that shouldn’t stay in a chat');
    expect(cases.body).toContain('property="og:type" content="website"');
    expect(cases.body).toContain('href="https://passwork.pro/bridge/"');
    expect(cases.body).toContain('>About</a>');
    expect(cases.body).not.toContain('href="/cases"');
    const developers = await app.inject({ method: 'GET', url: '/developers', headers });
    expect(developers.body).toContain('Self-destructing links, straight from your code');
    expect(developers.body).toContain('property="og:type" content="article"');
    expect(developers.body).toContain('href="https://passwork.pro/bridge/developers/"');
    expect(developers.body).not.toContain('href="/developers"');
  });
});
