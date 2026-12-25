#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// References inside the agent docs still resolve. It does not prove the prose is true.
// Slugs follow GitHub: the public docs render there, and the files are also read raw in an editor.
// Bitbucket prefixes anchors; that renderer is not what this check targets. See docs/specs/05-build-and-ci.md.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, normalize, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Root files with no slash. A bare name is indistinguishable from prose, so only this list is checked. */
const ROOT_FILES = [
  'AGENTS.md',
  'CLAUDE.md',
  'LICENSE',
  'README.md',
  'bitbucket-pipelines.yml',
  'knip.json',
  'package-lock.json',
  'package.json',
  'tsconfig.base.json',
];

const SKIP_DIR = new Set(['node_modules', 'dist', 'coverage', 'build', '_site']);

function walk(dir, out) {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    if (SKIP_DIR.has(name)) continue;
    const abs = join(dir, name);
    const st = statSync(abs);
    if (st.isDirectory()) walk(abs, out);
    else if (name.endsWith('.md') || name.endsWith('.mdc')) out.push(abs);
  }
}

function collect() {
  const files = [join(root, 'AGENTS.md')];
  if (existsSync(join(root, 'CLAUDE.md'))) files.push(join(root, 'CLAUDE.md'));
  walk(join(root, 'docs'), files);
  walk(join(root, '.agents', 'skills'), files);
  walk(join(root, '.agents', 'rules'), files);
  walk(join(root, '.claude', 'skills'), files);
  walk(join(root, '.cursor', 'rules'), files);
  return files;
}

function stripFences(text) {
  return text.replace(/```[\s\S]*?```/g, '');
}

function githubSlug(heading) {
  return heading
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s\-_]/gu, '')
    .replace(/\s+/g, '-');
}

function headingsOf(text) {
  const counts = new Map();
  const slugs = new Set();
  const names = [];
  for (const line of stripFences(text).split('\n')) {
    const match = /^(#{1,6})\s+(.+)$/.exec(line);
    if (!match) continue;
    const title = match[2].trim();
    names.push(title.replace(/^\d+\.\s+/, ''));
    let slug = githubSlug(title);
    const seen = counts.get(slug) ?? 0;
    counts.set(slug, seen + 1);
    if (seen > 0) slug = `${slug}-${String(seen)}`;
    slugs.add(slug);
  }
  // GitHub also honours an explicit id on an anchor. The API page uses those.
  for (const match of stripFences(text).matchAll(/\bid="([^"]+)"/g)) slugs.add(match[1]);
  return { slugs, names };
}

function rootSegments() {
  return new Set(readdirSync(root));
}

/** Exact case, segment by segment. macOS would otherwise accept docs/DESIGN.md for docs/design.md. */
function existsExact(rel) {
  const parts = normalize(rel).split(sep).filter((part) => part !== '' && part !== '.');
  let dir = root;
  for (const part of parts) {
    if (part === '..') return false;
    let names;
    try {
      names = readdirSync(dir);
    } catch {
      return false;
    }
    if (!names.includes(part)) return false;
    dir = join(dir, part);
  }
  return existsSync(dir);
}

/** A clean clone has no build output. Git still names those paths in .gitignore. A directory rule such as `dist/` matches only with a trailing slash when the directory is absent. */
function ignoredByGit(rel) {
  const candidates = rel.endsWith('/') ? [rel] : [rel, `${rel}/`];
  for (const path of candidates) {
    try {
      execFileSync('git', ['check-ignore', '-q', '--', path], { cwd: root, stdio: 'ignore' });
      return true;
    } catch {
      // The file form missed; try the directory form.
    }
  }
  return false;
}

/** The public snapshot drops `.publicignore` and the paths it names. Those paths must still exist on the private tree. */
function omittedFromPublicSnapshot(rel) {
  if (existsSync(join(root, '.publicignore'))) return false;
  const list = join(root, 'scripts', 'public-omit');
  if (!existsSync(list)) return false;
  const path = normalize(rel).split(sep).join('/');
  for (const raw of readFileSync(list, 'utf8').split('\n')) {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) continue;
    const pattern = line.replace(/^\//, '');
    if (pattern.endsWith('/')) {
      const dir = pattern.slice(0, -1);
      if (path === dir || path.startsWith(`${dir}/`)) return true;
    } else if (path === pattern || path.startsWith(`${pattern}/`)) {
      return true;
    }
  }
  return false;
}

function presentOrIgnored(rel) {
  return existsExact(rel) || ignoredByGit(rel) || omittedFromPublicSnapshot(rel);
}

function hasScheme(target) {
  return /^[a-z][a-z0-9+.-]*:/i.test(target);
}

function placeholder(token) {
  return /[<>{}]|\.\.\./.test(token);
}

function checkText(fileLabel, text, specNames) {
  const errors = [];
  const plain = stripFences(text);
  const segments = rootSegments();
  const linkRe = /\[[^\]]*]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  for (const match of plain.matchAll(linkRe)) {
    const target = match[1];
    if (hasScheme(target)) continue;
    const hash = target.indexOf('#');
    const pathPart = hash === -1 ? target : target.slice(0, hash);
    const anchor = hash === -1 ? '' : decodeURIComponent(target.slice(hash + 1));
    const fromDir = dirname(fileLabel);
    const resolved = pathPart === '' ? fileLabel : normalize(join(fromDir, pathPart));
    if (!presentOrIgnored(resolved)) {
      errors.push(`${fileLabel}: link ${target} (no such file)`);
      continue;
    }
    if (anchor !== '' && resolved.endsWith('.md')) {
      const { slugs } = headingsOf(readFileSync(join(root, resolved), 'utf8'));
      if (!slugs.has(anchor)) errors.push(`${fileLabel}: link ${target} (no such heading)`);
    }
  }
  const tickRe = /`([^`\n]+)`/g;
  for (const match of plain.matchAll(tickRe)) {
    const token = match[1].trim();
    if (placeholder(token) || token.includes(' ') || token.startsWith('-')) continue;
    const looksPath = token.includes('/') || ROOT_FILES.includes(token);
    if (!looksPath) continue;
    const star = token.indexOf('*');
    const base = star === -1 ? token.replace(/\/$/, '') : token.slice(0, star).replace(/\/[^/]*$/, '').replace(/\/$/, '');
    const first = base.split('/')[0];
    if (first === '' || !segments.has(first)) continue;
    if (!presentOrIgnored(base === '' ? first : base)) errors.push(`${fileLabel}: path ${token}`);
  }
  const citeRe = /`(0[1-9]|[1-9][0-9])`\s+"([^"]+)"/g;
  for (const match of plain.matchAll(citeRe)) {
    const names = specNames.get(match[1]);
    if (names === undefined) {
      errors.push(`${fileLabel}: citation ${match[1]} "${match[2]}" (no spec)`);
      continue;
    }
    if (!names.has(match[2].replace(/\s+/g, ' ').trim())) {
      errors.push(`${fileLabel}: citation ${match[1]} "${match[2]}" (no such heading)`);
    }
  }
  return errors;
}

function specHeadingNames() {
  const map = new Map();
  const dir = join(root, 'docs', 'specs');
  for (const name of readdirSync(dir)) {
    const match = /^(0[1-9]|[1-9][0-9])-/.exec(name);
    if (!match || !name.endsWith('.md')) continue;
    const { names } = headingsOf(readFileSync(join(dir, name), 'utf8'));
    map.set(match[1], new Set(names));
  }
  return map;
}

function selfTest() {
  const errors = [];
  const specs = new Map([['05', new Set(['Commands'])]]);
  const broken = checkText(
    'docs/specs/05-build-and-ci.md',
    '[gone](missing-file.md)\n[bad](#no-such-heading)\n`docs/no-such-dir/file.md`\n`99` "Nope"\n',
    specs,
  );
  for (const kind of ['no such file', 'no such heading', 'path docs/no-such-dir/file.md', 'no spec']) {
    if (!broken.some((line) => line.includes(kind))) errors.push(`fixture did not report ${kind}`);
  }
  const wrapped = checkText('docs/specs/01-product.md', 'See `05`\n"Commands" for the list.\n', specs);
  if (wrapped.length > 0) errors.push(`wrapped citation failed: ${wrapped.join('; ')}`);
  const fence = checkText('AGENTS.md', '```\n[gone](missing-file.md)\n```\n', specs);
  if (fence.length > 0) errors.push('a fenced link was checked');
  const ignored = checkText('docs/specs/05-build-and-ci.md', 'See `web/dist` and `apps/apple/Config/Version.xcconfig`.\n', specs);
  if (ignored.length > 0) errors.push(`an ignored generated path failed: ${ignored.join('; ')}`);
  const omitted = checkText(
    'docs/specs/13-environments.md',
    'See `apps/apple/ci_scripts/runner_release.sh` and `CLAUDE.md`.\n',
    specs,
  );
  if (omitted.length > 0) errors.push(`a public-omit path failed: ${omitted.join('; ')}`);
  if (parseValueLine('server/src/config.ts | 100 * MiB | 100 MiB')?.human !== '100 MiB') {
    errors.push('fixture did not read a human form');
  }
  if (parseValueLine('too | many | parts | here') !== null) errors.push('fixture accepted a short values line');
  if (humanPresent('100 MiB', '10')) errors.push('human 10 matched inside 100');
  if (!humanPresent('at most 10 views', '10')) errors.push('human 10 was missed');
  return errors;
}

function npmScripts() {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  return new Set(Object.keys(pkg.scripts));
}

function commandErrors() {
  const errors = [];
  const scripts = npmScripts();
  const allowed = new Set(['npm ci']);
  const files = [join(root, 'AGENTS.md'), join(root, 'docs', 'specs', '06-definition-of-done.md')];
  for (const abs of files) {
    const text = readFileSync(abs, 'utf8');
    const label = relative(root, abs);
    for (const fence of text.matchAll(/```(?:bash|sh)\n([\s\S]*?)```/g)) {
      for (const line of fence[1].split('\n')) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('npm ')) continue;
        const run = /^npm run ([^\s]+)/.exec(trimmed);
        if (run) {
          if (!scripts.has(run[1])) errors.push(`${label}: npm run ${run[1]} is not a root script`);
        } else if (!allowed.has(trimmed.split('#')[0].trim())) {
          errors.push(`${label}: command not in the manifest: ${trimmed}`);
        }
      }
    }
  }
  return errors;
}

function skillErrors(agents) {
  const errors = [];
  const dir = join(root, '.agents', 'skills');
  const names = new Set(readdirSync(dir));
  const plain = stripFences(agents);
  for (const match of plain.matchAll(/\.agents\/skills\/([a-z0-9-]+)\/SKILL\.md/g)) {
    if (!names.has(match[1])) errors.push(`AGENTS.md: missing skill ${match[1]}`);
  }
  return errors;
}

/** Root pages a person reads first. They print a human form, not a citation of `01` "Limits". */
const HUMAN_READMES = ['README.md', 'cli/README.md', 'apps/apple/README.md'];

function parseValueLine(trimmed) {
  const split = trimmed.split(' | ');
  if (split.length !== 2 && split.length !== 3) return null;
  if (split[2] === '') return null;
  return { file: split[0], snippet: split[1], human: split[2] };
}

/** A short number must not match inside a longer one (`10` inside `100 MiB`). */
function humanPresent(corpus, human) {
  const escaped = human.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\d])${escaped}(?![\\d])`).test(corpus);
}

function readmeCorpus() {
  const errors = [];
  let corpus = '';
  const cite = /`01`\s+"Limits"/;
  for (const rel of HUMAN_READMES) {
    const text = readFileSync(join(root, rel), 'utf8');
    if (cite.test(text)) errors.push(`${rel}: write the limit, not \`01\` "Limits"`);
    corpus += `\n${text}`;
  }
  return { errors, corpus };
}

function valueErrors(corpus) {
  const errors = [];
  const dir = join(root, 'docs', 'specs');
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.md')) continue;
    const text = readFileSync(join(dir, name), 'utf8');
    for (const fence of text.matchAll(/```values\n([\s\S]*?)```/g)) {
      for (const line of fence[1].split('\n')) {
        const trimmed = line.trim();
        if (trimmed === '' || trimmed.startsWith('#')) continue;
        const parsed = parseValueLine(trimmed);
        if (parsed === null) {
          errors.push(`docs/specs/${name}: values line needs "file | snippet" or "file | snippet | human"`);
          continue;
        }
        const { file, snippet, human } = parsed;
        if (!existsExact(file)) {
          errors.push(`docs/specs/${name}: values file ${file}`);
          continue;
        }
        const body = readFileSync(join(root, file), 'utf8');
        if (!body.includes(snippet)) errors.push(`docs/specs/${name}: ${file} has no ${snippet}`);
        if (human !== undefined && !humanPresent(corpus, human)) {
          errors.push(`docs/specs/${name}: human form ${human} is missing from the entry READMEs`);
        }
      }
    }
  }
  return errors;
}

const fixtureErrors = selfTest();
if (fixtureErrors.length > 0) {
  console.error(fixtureErrors.join('\n'));
  process.exit(1);
}

const files = collect();
if (!files.some((abs) => abs.endsWith(`${sep}AGENTS.md`))) {
  console.error('AGENTS.md is not in the file list');
  process.exit(1);
}

const specs = specHeadingNames();
const errors = [];
let agents = '';
for (const abs of files) {
  const text = readFileSync(abs, 'utf8');
  const label = relative(root, abs);
  if (label === 'AGENTS.md') agents = text;
  errors.push(...checkText(label, text, specs));
}
const readmes = readmeCorpus();
errors.push(...commandErrors(), ...skillErrors(agents), ...readmes.errors, ...valueErrors(readmes.corpus));
if (errors.length > 0) {
  console.error(`Doc references:\n${errors.join('\n')}`);
  process.exit(1);
}
console.log(`doc references ok (${String(files.length)} files)`);
