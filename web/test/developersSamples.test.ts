// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The samples on the For developers page must work as printed. The Node.js one is run, as a stranger would run it, against
 * a real server on a real port; the link it prints is then opened with the web client's own code, so a sample that leaves
 * out the message id, or encrypts without the additional data, fails here instead of in a developer's terminal.
 */
import { spawn } from 'node:child_process';
import type { AddressInfo } from 'node:net';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildApp } from '../../server/src/app';
import { loadConfig } from '../../server/src/config';
import { MemoryStore } from '../../server/src/store';
import { decryptText, importBridgeKey } from '@/crypto';
import { HttpTransport } from '@/api/http';
import { SAMPLES } from '@/pages/developersSamples';

type App = ReturnType<typeof buildApp>;

/** Runs a Node.js program on standard input as an ES module and returns what it printed. */
function runNode(source: string): Promise<{ code: number | null; out: string; err: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--input-type=module'], { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', (chunk: Buffer) => {
      out += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      err += chunk.toString();
    });
    child.on('error', reject);
    child.on('close', (code) => {
      resolve({ code, out, err });
    });
    child.stdin.end(source);
  });
}

describe('the For developers samples', () => {
  let app: App;
  let origin = '';

  beforeAll(async () => {
    const config = { ...loadConfig({}), publicDir: null, rateLimitPerMinute: 100_000, createRateLimitPerMinute: 100_000 };
    app = buildApp({ config, store: new MemoryStore() });
    await app.listen({ host: '127.0.0.1', port: 0 });
    origin = `http://127.0.0.1:${String((app.server.address() as AddressInfo).port)}`;
  });

  afterAll(async () => {
    await app.close();
  });

  it('the Node.js sample makes a bridge the web client opens', async () => {
    const result = await runNode(SAMPLES.node(origin));
    expect(result.err).toBe('');
    expect(result.code).toBe(0);

    const link = new URL(result.out.trim());
    const bridgeId = link.pathname.replace('/b/', '');
    const key = await importBridgeKey(link.hash.slice(1));

    const { view } = await new HttpTransport(`${origin}/api`).claim(bridgeId);
    expect(view.messages).toHaveLength(1);
    const [message] = view.messages;
    expect(message?.kind).toBe('text');
    // the id the sample chose: 16 random bytes, 22 base64url characters
    expect(message?.id).toMatch(/^[A-Za-z0-9_-]{22}$/);
    if (message?.kind !== 'text') throw new Error('expected a text message');
    expect(await decryptText(key, message.body, { bridgeId, messageId: message.id, from: message.from })).toBe('hunter2');
  });

  it('every sample points at docs/format.md and names the message id', () => {
    for (const lang of ['curl', 'python', 'node'] as const) {
      const sample = SAMPLES[lang]('https://bridge.example.com');
      expect(sample, lang).toContain('format.md');
      expect(sample, lang).toMatch(/\bid\b|MESSAGE_ID/);
      if (lang !== 'curl') expect(sample, lang).toContain('passwork-bridge/message');
    }
  });

  it('the CLI sample installs from pip and keeps the secret off the command line', () => {
    const sample = SAMPLES.cli('https://bridge.example.com');
    expect(sample).toContain('pip install passwork-bridge');
    expect(sample).toContain("printf '%s' 'hunter2' | passwork-bridge send --server https://bridge.example.com");
    expect(sample).toContain('passwork-bridge get');
    expect(sample).toContain('format.md');
    expect(sample).not.toMatch(/passwork-bridge send\s+['"]/);
  });
});
