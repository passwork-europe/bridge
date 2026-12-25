// SPDX-License-Identifier: AGPL-3.0-only
import { isEmbedUrl, pageForRequest, requestOrigin } from '../headers.js';
import { englishCatalogue, message, readText, type Catalogue } from './files.js';
import { blocksToHtml, escapeHtml, parseMarkdown, stripRepoNote } from './markdown.js';

/** The home title and description already printed in `web/index.html`. The server keeps them for `/`. */
export const HOME_TITLE = 'Passwork Bridge — Secure one-time sharing';
export const HOME_DESCRIPTION = 'Passwords, secrets and files — encrypted on your device, gone after use. Free and open source, no signup.';

const REPOSITORY = 'https://github.com/passwork-europe/bridge';
const LICENSE = 'https://www.gnu.org/licenses/agpl-3.0.html';
const PASSWORK = 'https://passwork.pro';

export interface PublicRequest {
  readonly protocol: string;
  readonly host: string;
  readonly url: string;
  readonly official: boolean;
}

type PageId = 'home' | 'cases' | 'developers' | 'agents' | 'privacy' | 'responsible';

interface PageSpec {
  readonly id: PageId;
  readonly path: string;
  readonly officialOnly: boolean;
}

const PAGES: readonly PageSpec[] = [
  { id: 'home', path: '/', officialOnly: false },
  { id: 'cases', path: '/cases', officialOnly: false },
  { id: 'developers', path: '/developers', officialOnly: false },
  { id: 'agents', path: '/agents', officialOnly: false },
  { id: 'privacy', path: '/privacy', officialOnly: true },
  { id: 'responsible', path: '/responsible-use', officialOnly: true },
];

const CASE_KEYS = [
  ['cases.passwordsTitle', 'cases.passwordsText'],
  ['cases.nearbyTitle', 'cases.nearbyText'],
  ['cases.receiveTitle', 'cases.receiveText'],
  ['cases.chatTitle', 'cases.chatText'],
  ['cases.timeTitle', 'cases.timeText'],
  ['cases.keyTitle', 'cases.keyText'],
  ['cases.devTitle', 'cases.devText'],
] as const;

type Json = string | number | boolean | null | readonly Json[] | { readonly [key: string]: Json };

export function publicPaths(official: boolean): readonly string[] {
  return PAGES.filter((page) => official || !page.officialOnly).map((page) => page.path);
}

function pathnameOf(url: string): string {
  try {
    return new URL(url, 'http://localhost').pathname;
  } catch {
    return '';
  }
}

function pageForPath(path: string): PageSpec | null {
  return PAGES.find((page) => page.path === path) ?? null;
}

const OPEN = '<!-- official -->';
const CLOSE = '<!-- /official -->';

/** Drops the official-only regions unless this process is Passwork's site. The markers themselves are never sent. */
export function applyOfficial(source: string, official: boolean): string {
  let rest = source;
  let out = '';
  for (;;) {
    const start = rest.indexOf(OPEN);
    if (start === -1) {
      out += rest;
      break;
    }
    out += rest.slice(0, start);
    const end = rest.indexOf(CLOSE, start + OPEN.length);
    if (end === -1) {
      out += rest.slice(start);
      break;
    }
    if (official) out += rest.slice(start + OPEN.length, end);
    rest = rest.slice(end + CLOSE.length);
  }
  return `${out.replace(/\n{3,}/gu, '\n\n').trim()}\n`;
}

export type DiscoveryName = 'robots' | 'sitemap' | 'llms' | 'llms-full' | 'agents';

export interface DiscoveryDocument {
  readonly type: string;
  readonly body: string;
}

export function discoveryDocument(name: DiscoveryName, origin: string | null, official: boolean): DiscoveryDocument {
  switch (name) {
    case 'robots':
      return { type: 'text/plain; charset=utf-8', body: robotsBody(origin) };
    case 'sitemap':
      return { type: 'application/xml; charset=utf-8', body: sitemapBody(origin, official) };
    case 'llms':
      return { type: 'text/plain; charset=utf-8', body: applyOfficial(readText('llms.md'), official) };
    case 'llms-full':
      return { type: 'text/plain; charset=utf-8', body: applyOfficial(readText('llms-full.md'), official) };
    case 'agents':
      return { type: 'text/markdown; charset=utf-8', body: readText('agents.md') };
    default: {
      const exhaustive: never = name;
      return exhaustive;
    }
  }
}

function robotsBody(origin: string | null): string {
  const base = readText('robots.txt').trimEnd();
  if (origin === null) return `${base}\n`;
  return `${base}\n\nSitemap: ${origin}/sitemap.xml\n`;
}

function escapeXml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function sitemapBody(origin: string | null, official: boolean): string {
  const urls = origin === null ? [] : publicPaths(official).map((path) => `${origin}${path}`);
  const items = urls.map((loc) => `  <url><loc>${escapeXml(loc)}</loc></url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${items}${items === '' ? '' : '\n'}</urlset>\n`;
}

function paragraph(text: string): string {
  return `<p>${escapeHtml(text)}</p>`;
}

function anchor(href: string, label: string): string {
  return `<a href="${escapeHtml(href)}">${escapeHtml(label)}</a>`;
}

function siteNav(catalogue: Catalogue, official: boolean): string {
  const links = [
    anchor(`${PASSWORK}/bridge/`, message(catalogue, 'nav.about')),
    anchor(`${PASSWORK}/bridge/developers/`, message(catalogue, 'nav.developers')),
    anchor('/agents', message(catalogue, 'nav.agents')),
    anchor('/llms.txt', 'llms.txt'),
    anchor('/llms-full.txt', 'llms-full.txt'),
  ];
  if (official) {
    links.push(anchor('/privacy', message(catalogue, 'privacy.eyebrow')), anchor('/responsible-use', message(catalogue, 'nav.responsible')));
  }
  return `<nav>${links.join(' ')}</nav>`;
}

function pageBody(id: PageId, catalogue: Catalogue, official: boolean): string {
  switch (id) {
    case 'home':
      return [
        `<h1>${escapeHtml(HOME_TITLE)}</h1>`,
        paragraph(HOME_DESCRIPTION),
        paragraph(message(catalogue, 'tagline')),
        '<ul>',
        `<li>${escapeHtml(message(catalogue, 'homePage.titlePassword'))}</li>`,
        `<li>${escapeHtml(message(catalogue, 'homePage.titleReceive'))}</li>`,
        `<li>${escapeHtml(message(catalogue, 'homePage.titleChat'))}</li>`,
        '</ul>',
        paragraph(message(catalogue, 'cases.keyText')),
        paragraph(message(catalogue, 'cases.outroText')),
        siteNav(catalogue, official),
      ].join('');
    case 'cases':
      return [
        `<h1>${escapeHtml(message(catalogue, 'cases.title'))}</h1>`,
        paragraph(message(catalogue, 'cases.lead')),
        ...CASE_KEYS.map(([title, text]) => `<h2>${escapeHtml(message(catalogue, title))}</h2>${paragraph(message(catalogue, text))}`),
        `<h2>${escapeHtml(message(catalogue, 'cases.outroTitle'))}</h2>`,
        paragraph(message(catalogue, 'cases.outroText')),
        siteNav(catalogue, official),
      ].join('');
    case 'developers':
      return [
        `<h1>${escapeHtml(message(catalogue, 'developers.title'))}</h1>`,
        paragraph(message(catalogue, 'developers.lead')),
        '<ul>',
        ...([
          ['developers.glance1Title', 'developers.glance1Text'],
          ['developers.glance2Title', 'developers.glance2Text'],
          ['developers.glance3Title', 'developers.glance3Text'],
        ] as const).map(([title, text]) => `<li><strong>${escapeHtml(message(catalogue, title))}.</strong> ${escapeHtml(message(catalogue, text))}</li>`),
        '</ul>',
        paragraph(message(catalogue, 'cases.devText')),
        `<p>${anchor('/agents', message(catalogue, 'nav.agents'))} ${anchor('/agents.md', 'agents.md')} ${anchor(`${REPOSITORY}/blob/main/docs/api.md`, 'API')} ${anchor(`${REPOSITORY}/blob/main/docs/format.md`, 'format')}</p>`,
        siteNav(catalogue, official),
      ].join('');
    case 'agents':
      return `${blocksToHtml(parseMarkdown(readText('agents.md')))}<p>${anchor('/agents.md', message(catalogue, 'agents.viewMarkdown'))}</p>`;
    case 'privacy':
      return blocksToHtml(parseMarkdown(stripRepoNote(readText('privacy.md'))));
    case 'responsible':
      return blocksToHtml(parseMarkdown(stripRepoNote(readText('responsible-use.md'))));
    default: {
      const exhaustive: never = id;
      return exhaustive;
    }
  }
}

interface Rendered {
  readonly title: string;
  readonly description: string;
  readonly ogType: 'website' | 'article';
  readonly body: string;
}

const bodyCache = new Map<string, string>();

function bodyFor(id: PageId, catalogue: Catalogue, official: boolean): string {
  const key = `${id}:${official ? '1' : '0'}`;
  const hit = bodyCache.get(key);
  if (hit !== undefined) return hit;
  const html = pageBody(id, catalogue, official);
  bodyCache.set(key, html);
  return html;
}

function renderedPage(id: PageId, catalogue: Catalogue, official: boolean): Rendered {
  const body = bodyFor(id, catalogue, official);
  switch (id) {
    case 'home':
      return { title: HOME_TITLE, description: HOME_DESCRIPTION, ogType: 'website', body };
    case 'cases':
      return { title: message(catalogue, 'cases.docTitle'), description: message(catalogue, 'cases.lead'), ogType: 'website', body };
    case 'developers':
      return { title: message(catalogue, 'developers.docTitle'), description: message(catalogue, 'developers.lead'), ogType: 'article', body };
    case 'agents':
      return { title: message(catalogue, 'agents.docTitle'), description: message(catalogue, 'agents.lead'), ogType: 'article', body };
    case 'privacy':
      return { title: message(catalogue, 'privacy.docTitle'), description: message(catalogue, 'privacy.lead'), ogType: 'article', body };
    case 'responsible':
      return { title: message(catalogue, 'responsible.docTitle'), description: message(catalogue, 'responsible.lead'), ogType: 'article', body };
    default: {
      const exhaustive: never = id;
      return exhaustive;
    }
  }
}

function matched(text: string, pattern: RegExp): string | null {
  const found = pattern.exec(text);
  const value = found?.[1];
  return value === undefined || value === '' ? null : value;
}

function organization(): Json {
  const policy = readText('privacy.md');
  const office = matched(policy, /Registered office: ([^.]+)\./u);
  const tax = matched(policy, /Tax ID \(NIF\): ([A-Za-z0-9]+)/u);
  const address: JsonObject = { '@type': 'PostalAddress', addressCountry: 'ES' };
  const withOffice = office === null ? address : { ...address, streetAddress: office };
  const org: JsonObject = {
    '@type': 'Organization',
    '@id': `${PASSWORK}/#organization`,
    name: 'Passwork Europe S.L.',
    url: PASSWORK,
    email: 'support@passwork.pro',
    address: withOffice,
  };
  return tax === null ? org : { ...org, taxID: tax };
}

function sourceCode(): Json {
  return {
    '@type': 'SoftwareSourceCode',
    name: 'Passwork Bridge',
    codeRepository: REPOSITORY,
    programmingLanguage: ['TypeScript', 'Python', 'Swift'],
    license: LICENSE,
    isAccessibleForFree: true,
  };
}

function pageUrl(origin: string | null, path: string): string | null {
  if (origin === null) return null;
  return `${origin}${path}`;
}

type JsonObject = Readonly<Record<string, Json>>;

function jsonLd(id: PageId, rendered: Rendered, origin: string | null, official: boolean): Json {
  const path = PAGES.find((page) => page.id === id)?.path ?? '/';
  const url = pageUrl(origin, path);
  const node = (type: string, extra: JsonObject = {}): JsonObject => {
    const base: JsonObject = { '@type': type, name: rendered.title, description: rendered.description, ...extra };
    return url === null ? base : { ...base, url };
  };
  switch (id) {
    case 'home': {
      const website = official ? node('WebSite', { publisher: { '@id': `${PASSWORK}/#organization` } }) : node('WebSite');
      const application = node('WebApplication', {
        applicationCategory: 'SecurityApplication',
        operatingSystem: 'Web',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        isAccessibleForFree: true,
      });
      const graph: Json[] = [website, application, sourceCode()];
      if (official) graph.push(organization());
      return { '@context': 'https://schema.org', '@graph': graph };
    }
    case 'cases':
      return { '@context': 'https://schema.org', '@graph': [node('WebPage')] };
    case 'developers':
      return { '@context': 'https://schema.org', '@graph': [node('TechArticle'), sourceCode()] };
    case 'agents':
      return { '@context': 'https://schema.org', '@graph': [node('TechArticle', { inLanguage: 'en', about: sourceCode() })] };
    case 'privacy':
    case 'responsible':
      return { '@context': 'https://schema.org', '@graph': [node('WebPage'), organization()] };
    default: {
      const exhaustive: never = id;
      return exhaustive;
    }
  }
}

function jsonScript(value: Json): string {
  const json = JSON.stringify(value).replaceAll('<', '\\u003c').replaceAll('>', '\\u003e').replaceAll('&', '\\u0026');
  return `<script type="application/ld+json" data-bridge-jsonld>${json}</script>`;
}

function replaceTitle(html: string, title: string): string {
  return html.replace(/<title>[^<]*<\/title>/u, `<title>${escapeHtml(title)}</title>`);
}

function replaceMeta(html: string, attr: 'name' | 'property', key: string, value: string): string {
  const pattern = new RegExp(`(<meta\\s+${attr}="${key}"\\s+content=")[^"]*(")`, 'u');
  return html.replace(pattern, `$1${escapeHtml(value)}$2`);
}

/**
 * Fills the single page for one public address: title, description, canonical, Open Graph, JSON-LD, and the
 * text a browser with scripts off can read. Other addresses keep the shell. The host is used only when it is a
 * plain host; it is never copied in from Passwork's site, and the path of a bridge is never written out.
 */
export function renderPublicPage(html: string, request: PublicRequest): string {
  const withPreview = pageForRequest(html, request.protocol, request.host, request.official);
  if (!withPreview.includes('<!--bridge:head-->') && !withPreview.includes('<!--bridge:body-->')) return withPreview;
  const path = pathnameOf(request.url);
  const page = pageForPath(path);
  if (page === null || isEmbedUrl(request.url) || (page.officialOnly && !request.official)) {
    return withPreview.replaceAll('<!--bridge:head-->', '').replaceAll('<!--bridge:body-->', '');
  }
  const catalogue = englishCatalogue();
  const rendered = renderedPage(page.id, catalogue, request.official);
  const origin = requestOrigin(request.protocol, request.host);
  const url = pageUrl(origin, page.path);
  const head = [
    url === null ? '' : `<link rel="canonical" href="${escapeHtml(url)}" data-bridge-canonical>`,
    url === null ? '' : `<meta property="og:url" content="${escapeHtml(url)}">`,
    `<meta name="twitter:title" content="${escapeHtml(rendered.title)}">`,
    `<meta name="twitter:description" content="${escapeHtml(rendered.description)}">`,
    page.id === 'agents' && origin !== null ? `<link rel="alternate" type="text/markdown" href="${escapeHtml(`${origin}/agents.md`)}" title="Markdown" data-bridge-alternate>` : '',
    jsonScript(jsonLd(page.id, rendered, origin, request.official)),
  ].join('');
  const body = `<article id="prerender" lang="en" dir="ltr">${rendered.body}</article>`;
  return replaceMeta(replaceMeta(replaceMeta(replaceTitle(withPreview, rendered.title), 'name', 'description', rendered.description), 'property', 'og:title', rendered.title), 'property', 'og:description', rendered.description)
    .replace('content="website"', `content="${rendered.ogType}"`)
    .replace('<!--bridge:head-->', head)
    .replace('<!--bridge:body-->', body);
}
