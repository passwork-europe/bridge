// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Puts the built web client into the app (`apps/apple/Bridge/web`, which Xcode copies into the bundle) and writes
 * the app's version from the repository's package.json. Run by `npm run build:apple` after `npm run build`.
 *
 * Source maps stay out of the app: they are for the published site, where a stack trace from a user should be
 * readable, and would double the bundle. Everything else — the page, scripts, styles, fonts, pictures — goes in.
 */
import { cp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..');
const dist = join(repo, 'web', 'dist');
const target = join(here, 'Bridge', 'web');

try {
  await stat(join(dist, 'index.html'));
} catch {
  console.error('web/dist has no build: run `npm run build` first (or `npm run build:apple`, which does both).');
  process.exit(1);
}

await rm(target, { recursive: true, force: true });
await mkdir(target, { recursive: true });
// The website's own downloads (the Mac app itself, its appcast) are not the app's pages: they stay out.
await cp(dist, target, { recursive: true, filter: (source) => !source.endsWith('.map') && source !== join(dist, 'download') && !source.startsWith(`${join(dist, 'download')}/`) });

// The version: package.json's, plus a build number that grows with it (0.24.1 → 2401), which App Store Connect
// requires to increase from upload to upload.
const { version } = JSON.parse(await readFile(join(repo, 'package.json'), 'utf8'));
const [major, minor, patch] = version.split('.').map(Number);
const build = major * 10_000 + minor * 100 + patch;
await writeFile(
  join(here, 'Config', 'Version.xcconfig'),
  `// Written by apps/apple/sync-web.mjs from package.json — do not edit by hand.\nMARKETING_VERSION = ${version}\nCURRENT_PROJECT_VERSION = ${String(build)}\n`,
);
console.log(`web client ${version} copied to apps/apple/Bridge/web (build ${String(build)})`);
