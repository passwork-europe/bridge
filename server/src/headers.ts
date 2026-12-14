// SPDX-License-Identifier: AGPL-3.0-only
// Styles come from the page's own files; only the `style` attribute may be inline (the interface sets custom properties and
// sizes on elements), and a `<style>` element written by a script or an injection is refused.
const CSP_BASE =
  "default-src 'self'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data: blob:; frame-src https://www.google.com; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'";

/** Where a browser reports a violation of either policy (routes/reports.ts): the old directive and the new header, since browsers differ. */
export const CSP_REPORT_PATH = '/api/csp-report';
const CSP_REPORTING = `report-uri ${CSP_REPORT_PATH}; report-to csp`;

// Trusted Types, as a report only for now: a violation shows in the browser's console and in the server's log (the report
// address above) and nothing is blocked. It is turned into an enforcing policy once both stay quiet in every flow (docs/self-hosting.md).
const TRUSTED_TYPES_REPORT = `require-trusted-types-for 'script'; trusted-types 'none'; ${CSP_REPORTING}`;

/**
 * Sent on HTTPS requests only, as the proxy reports them (X-Forwarded-Proto, believed for BRIDGE_TRUST_PROXY hops).
 * App Platform cannot add response headers, so the server sends it; the bundled nginx hides this copy and sends its own.
 */
export const HSTS = 'max-age=63072000; includeSubDomains';

/** A bridge page and the API stay out of an index. Every other response may be indexed. */
export const NOINDEX = 'noindex, nofollow';

/**
 * `noindex` for a bridge (`/b/<id>`, the address of one bridge) and for `/api/`, which is not a page.
 * Absent everywhere else, so the public pages may be indexed. The key never arrives here: it stays in the fragment.
 */
export function robotsTag(url: string): string | undefined {
  const { pathname } = new URL(url, 'http://localhost');
  if (pathname === '/b' || pathname.startsWith('/b/') || pathname === '/api' || pathname.startsWith('/api/')) return NOINDEX;
  return undefined;
}

export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  // a link to a bridge is a secret address: no page it leads to is told where the visitor came from
  'referrer-policy': 'no-referrer',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(self)',
  // a window that opened Bridge keeps no reference to it, and Bridge keeps none to the window that opened it
  'cross-origin-opener-policy': 'same-origin',
  'content-security-policy': `${CSP_BASE}; frame-ancestors 'none'; ${CSP_REPORTING}`,
  'content-security-policy-report-only': TRUSTED_TYPES_REPORT,
  'reporting-endpoints': `csp="${CSP_REPORT_PATH}"`,
};

/** The API, its chunks and its event streams are for this site's own page: no other site may load them as a resource. */
export const API_HEADERS: Readonly<Record<string, string>> = { ...SECURITY_HEADERS, 'cross-origin-resource-policy': 'same-origin' };

/**
 * The headers for the embed (`/embed`, `/?embed=1`): the same, without the opener policy, since the embed lives in other
 * sites' frames, and when other sites may frame it (BRIDGE_EMBED_ORIGINS) the listed sites — or any — are allowed as frame
 * parents. Every other page, the API and files stay unframeable, so no site can overlay a bridge page (copy, delete, share)
 * with its own clickable layer.
 */
export function pageHeaders(embedOrigins: readonly string[]): Readonly<Record<string, string>> {
  const rest = Object.fromEntries(Object.entries(SECURITY_HEADERS).filter(([name]) => name !== 'cross-origin-opener-policy' && (embedOrigins.length === 0 || name !== 'x-frame-options')));
  if (embedOrigins.length === 0) return rest;
  return { ...rest, 'content-security-policy': `${CSP_BASE}; frame-ancestors ${embedOrigins.join(' ')}; ${CSP_REPORTING}` };
}

/** The two addresses meant for framing: `/embed` and the home page with `?embed=1`. */
export function isEmbedUrl(url: string): boolean {
  const { pathname, searchParams } = new URL(url, 'http://localhost');
  return pathname === '/embed' || (pathname === '/' && searchParams.get('embed') === '1');
}

/** A host as a browser or proxy sends it: a name or IPv4 address, or a bracketed IPv6 one, and an optional port. */
const SAFE_HOST = /^(?:[a-z0-9-]+(?:\.[a-z0-9-]+)*|\[[0-9a-f:.]+\])(?::\d{1,5})?$/i;

/** The origin of this request, or null when the protocol or the Host header is not a plain host. Never a value taken from the path. */
export function requestOrigin(protocol: string, host: string): string | null {
  if ((protocol !== 'http' && protocol !== 'https') || !SAFE_HOST.test(host)) return null;
  return `${protocol}://${host}`;
}

/**
 * The page with its link-preview picture made absolute: Slack, Telegram and the rest want a full URL in
 * og:image, and the address is only known per request (behind a proxy, from X-Forwarded-Proto and Host).
 * An odd Host header leaves the path relative rather than putting it into the page.
 * When `official` is set, fills `bridge-instance` so the client shows Passwork's privacy pages and local Mac downloads.
 */
export function pageForRequest(html: string, protocol: string, host: string, official = false): string {
  const withInstance = html.replace(
    /<meta\s+name="bridge-instance"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="bridge-instance" content="${official ? 'official' : ''}" />`,
  );
  if ((protocol !== 'http' && protocol !== 'https') || !SAFE_HOST.test(host)) return withInstance;
  return withInstance.replaceAll('content="/og.png"', `content="${protocol}://${host}/og.png"`);
}
