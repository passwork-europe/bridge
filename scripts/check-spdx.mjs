#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Fails when a public source file is missing the SPDX licence header.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const marker = 'SPDX-License-Identifier: AGPL-3.0-only';
const exts = new Set(['.ts', '.tsx', '.js', '.mjs', '.css', '.swift', '.py', '.sh']);
const skipPath = (f) =>
  f.startsWith('internal/') ||
  f.startsWith('web/public/fonts/') ||
  f.includes('node_modules/') ||
  f.startsWith('apps/apple/Bridge/web/') ||
  f.endsWith('.d.ts');

const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
  .split('\0')
  .filter((f) => f !== '' && exts.has(f.slice(f.lastIndexOf('.'))) && !skipPath(f));

const missing = [];
for (const file of files) {
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    continue;
  }
  if (text.includes('\0')) continue;
  if (!text.includes(marker)) missing.push(file);
}

if (missing.length > 0) {
  console.error(`Missing ${marker} in:\n${missing.join('\n')}`);
  process.exit(1);
}
console.log(`spdx ok (${String(files.length)} files)`);
