#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Copies the public-page sources next to the compiled server so the image can serve them without the docs tree.
import { cpSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const server = join(dirname(fileURLToPath(import.meta.url)), '..');
const root = join(server, '..');
const dest = join(server, 'dist/public/texts');
mkdirSync(dest, { recursive: true });

const files = [
  [join(root, 'docs/agents.md'), 'agents.md'],
  [join(root, 'docs/legal/privacy.md'), 'privacy.md'],
  [join(root, 'docs/legal/responsible-use.md'), 'responsible-use.md'],
  [join(root, 'web/src/i18n/messages/en.json'), 'en.json'],
  [join(server, 'src/public/llms.md'), 'llms.md'],
  [join(server, 'src/public/llms-full.md'), 'llms-full.md'],
  [join(root, 'web/public/robots.txt'), 'robots.txt'],
];
for (const [from, name] of files) cpSync(from, join(dest, name));
