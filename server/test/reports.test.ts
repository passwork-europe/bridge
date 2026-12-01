// SPDX-License-Identifier: AGPL-3.0-only
import { Writable } from 'node:stream';

import Fastify from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';

import { registerReportRoutes, violationsOf } from '../src/routes/reports.js';
import { makeApp, type TestContext } from './helpers.js';

const OLD = {
  'csp-report': {
    'document-uri': 'https://bridge.example/b/SECRETBRIDGEID0000000000000',
    'effective-directive': 'script-src-elem',
    'violated-directive': 'script-src-elem',
    'blocked-uri': 'https://evil.example/x.js?token=abc',
    'source-file': 'https://bridge.example/assets/index-AbC123.js?v=1',
    'line-number': 42,
    'script-sample': 'alert(document.cookie)',
    disposition: 'enforce',
  },
};

/** OWASP ASVS 5.0, 3.4.7: the policy names a place for reports, and that place keeps nothing secret. */
describe('content policy reports', () => {
  let ctx: TestContext | null = null;
  afterEach(async () => {
    await ctx?.app.close();
    ctx = null;
  });

  it('keeps the directive, the origin of what was blocked and the site script, and nothing else', () => {
    expect(violationsOf(JSON.stringify(OLD))).toEqual([{ directive: 'script-src-elem', blocked: 'https://evil.example', disposition: 'enforce', source: '/assets/index-AbC123.js', line: 42 }]);
    const modern = [
      { type: 'csp-violation', body: { effectiveDirective: 'require-trusted-types-for', blockedURL: 'trusted-types-sink', disposition: 'report', sourceFile: 'https://bridge.example/b/SECRETBRIDGEID0000000000000', lineNumber: 7 } },
      { type: 'deprecation', body: { id: 'x' } },
      { type: 'csp-violation', body: { effectiveDirective: 'img-src', blockedURL: 'data:image/png;base64,AAAA', disposition: 'enforce' } },
    ];
    expect(violationsOf(JSON.stringify(modern))).toEqual([
      // the page's own address is not a site script: it would name a bridge, so it is left out
      { directive: 'require-trusted-types-for', blocked: 'trusted-types-sink', disposition: 'report', line: 7 },
      { directive: 'img-src', blocked: 'data', disposition: 'enforce' },
    ]);
  });

  it('gives nothing for a body that is not a report, and at most five of one request', () => {
    for (const body of ['', 'not json', '42', 'null', '"text"', '{}', '{"csp-report":null}', '{"csp-report":{"effective-directive":"<script>"}}', '[{"type":"csp-violation"}]', undefined, 7]) {
      expect(violationsOf(body), String(body)).toEqual([]);
    }
    expect(violationsOf({ 'csp-report': { 'violated-directive': 'style-src-elem https://x.example', 'blocked-uri': 'inline', 'line-number': -1 } })).toEqual([{ directive: 'style-src-elem', blocked: 'inline', disposition: 'enforce' }]);
    expect(violationsOf({ 'csp-report': { 'effective-directive': 'img-src', 'blocked-uri': 'no address at all' } })).toEqual([{ directive: 'img-src', blocked: 'other', disposition: 'enforce' }]);
    const many = Array.from({ length: 9 }, () => ({ type: 'csp-violation', body: { effectiveDirective: 'img-src', blockedURL: 'inline' } }));
    expect(violationsOf(many)).toHaveLength(5);
  });

  it('takes both kinds of report, answers 204 whatever the body, and refuses a large one', async () => {
    ctx = await makeApp();
    for (const [type, payload] of [
      ['application/csp-report', JSON.stringify(OLD)],
      ['application/reports+json', JSON.stringify([{ type: 'csp-violation', body: { effectiveDirective: 'img-src', blockedURL: 'inline' } }])],
      ['application/csp-report', 'not json'],
      ['application/json', JSON.stringify(OLD)],
    ] as const) {
      const res = await ctx.app.inject({ method: 'POST', url: '/api/csp-report', headers: { 'content-type': type }, payload });
      expect(res.statusCode, type).toBe(204);
      expect(res.body).toBe('');
    }
    const large = await ctx.app.inject({ method: 'POST', url: '/api/csp-report', headers: { 'content-type': 'application/csp-report' }, payload: 'x'.repeat(20_000) });
    expect(large.statusCode).toBe(413);
  });

  it('writes one short line per violation to the log, without the page address or the script sample', async () => {
    const lines: string[] = [];
    const stream = new Writable({
      write(chunk: Buffer, _encoding, done) {
        lines.push(chunk.toString());
        done();
      },
    });
    const app = Fastify({ logger: { level: 'warn', stream } });
    registerReportRoutes(app);
    await app.inject({ method: 'POST', url: '/api/csp-report', headers: { 'content-type': 'application/csp-report' }, payload: JSON.stringify(OLD) });
    await app.close();
    const logged = lines.join('');
    expect(logged).toContain('content policy violation');
    expect(logged).toContain('"directive":"script-src-elem"');
    expect(logged).not.toContain('SECRETBRIDGEID');
    expect(logged).not.toContain('token=abc');
    expect(logged).not.toContain('alert(');
  });

  it('limits reports per address', async () => {
    ctx = await makeApp();
    let last = 0;
    for (let i = 0; i < 31; i += 1) {
      last = (await ctx.app.inject({ method: 'POST', url: '/api/csp-report', headers: { 'content-type': 'application/csp-report' }, payload: '{}' })).statusCode;
    }
    expect(last).toBe(429);
  });
});
