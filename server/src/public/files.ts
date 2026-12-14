// SPDX-License-Identifier: AGPL-3.0-only
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * The words the public pages are built from. In a build they sit beside this file (`texts/`, copied by
 * `server/scripts/copy-public-content.mjs`). From the source tree the same names are read from the repository,
 * so a test does not need a build. The copy is what the image ships: the image has no `docs/` folder.
 */
const here = dirname(fileURLToPath(import.meta.url));

export type TextName = 'agents.md' | 'privacy.md' | 'responsible-use.md' | 'en.json' | 'llms.md' | 'llms-full.md' | 'robots.txt';

function bundledDir(): string | null {
  const dir = join(here, 'texts');
  return existsSync(join(dir, 'agents.md')) ? dir : null;
}

function repoFile(name: TextName): string {
  const root = join(here, '../../..');
  switch (name) {
    case 'agents.md':
      return join(root, 'docs/agents.md');
    case 'privacy.md':
      return join(root, 'docs/legal/privacy.md');
    case 'responsible-use.md':
      return join(root, 'docs/legal/responsible-use.md');
    case 'en.json':
      return join(root, 'web/src/i18n/messages/en.json');
    case 'llms.md':
      return join(here, 'llms.md');
    case 'llms-full.md':
      return join(here, 'llms-full.md');
    case 'robots.txt':
      return join(root, 'web/public/robots.txt');
    default: {
      const exhaustive: never = name;
      return exhaustive;
    }
  }
}

const cache = new Map<TextName, string>();

export function readText(name: TextName): string {
  const hit = cache.get(name);
  if (hit !== undefined) return hit;
  const bundled = bundledDir();
  const file = bundled === null ? repoFile(name) : join(bundled, name);
  const text = readFileSync(file, 'utf8');
  cache.set(name, text);
  return text;
}

export type Catalogue = Readonly<Record<string, string>>;

let catalogueCache: Catalogue | null = null;

/** Parsed once per process. A request must not walk the whole catalogue again. */
export function englishCatalogue(): Catalogue {
  if (catalogueCache !== null) return catalogueCache;
  const parsed: unknown = JSON.parse(readText('en.json'));
  if (typeof parsed !== 'object' || parsed === null) throw new Error('en.json is not an object');
  const catalogue: Record<string, string> = {};
  for (const [key, value] of Object.entries(parsed)) {
    if (typeof value === 'string') catalogue[key] = value;
  }
  catalogueCache = catalogue;
  return catalogue;
}

export function message(catalogue: Catalogue, key: string): string {
  const value = catalogue[key];
  if (value === undefined || value === '') throw new Error(`missing English message ${key}`);
  return value;
}
