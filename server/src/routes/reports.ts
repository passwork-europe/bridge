// SPDX-License-Identifier: AGPL-3.0-only
import type { FastifyInstance } from 'fastify';
import { CSP_REPORT_PATH } from '../headers.js';

/** One report is a few hundred bytes; a browser may batch several. */
const REPORT_BODY_LIMIT = 16 * 1024;
const REPORTS_PER_MINUTE = 30;
/** Reports of one request written to the log at most. */
const MAX_REPORTS = 5;

/** What reaches the log of one violation: nothing a page typed, no address of a bridge, no sample of a script. */
export interface PolicyViolation {
  readonly directive: string;
  readonly blocked: string;
  readonly disposition: 'enforce' | 'report';
  readonly source?: string;
  readonly line?: number;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** `inline`, `eval`, `data` and the like as they are; of an address only its origin. */
function blockedOf(raw: string): string {
  if (/^[a-z-]{1,40}$/.test(raw)) return raw;
  try {
    const url = new URL(raw);
    return url.origin === 'null' ? url.protocol.replace(/:$/, '') : url.origin;
  } catch {
    return 'other';
  }
}

/** A script of the site's own build, by its path; anything else is left out (a page address would name a bridge). */
function sourceOf(raw: string): string | undefined {
  try {
    const { pathname } = new URL(raw);
    return /^\/assets\/[A-Za-z0-9._-]{1,120}$/.test(pathname) ? pathname : undefined;
  } catch {
    return undefined;
  }
}

function violationOf(report: unknown): PolicyViolation | null {
  if (typeof report !== 'object' || report === null) return null;
  const fields = report as Record<string, unknown>;
  const directive = text(fields['effective-directive'] ?? fields.effectiveDirective ?? fields['violated-directive']).split(' ')[0] ?? '';
  if (!/^[a-z-]{1,60}$/.test(directive)) return null;
  const source = sourceOf(text(fields['source-file'] ?? fields.sourceFile));
  const line = fields['line-number'] ?? fields.lineNumber;
  return {
    directive,
    blocked: blockedOf(text(fields['blocked-uri'] ?? fields.blockedURL)),
    disposition: text(fields.disposition) === 'report' ? 'report' : 'enforce',
    ...(source === undefined ? {} : { source }),
    ...(typeof line === 'number' && Number.isInteger(line) && line >= 0 && line < 10_000_000 ? { line } : {}),
  };
}

/**
 * Reads what a browser sends to `report-uri` (`{"csp-report": {...}}`) or to a reporting endpoint (an array of
 * `{type: "csp-violation", body: {...}}`). Anything else gives no violations: the route never fails on a body.
 */
export function violationsOf(body: unknown): PolicyViolation[] {
  let parsed: unknown = body;
  if (typeof body === 'string') {
    try {
      parsed = JSON.parse(body);
    } catch {
      return [];
    }
  }
  const reports: unknown[] = Array.isArray(parsed)
    ? parsed.filter((item) => typeof item === 'object' && item !== null && (item as { type?: unknown }).type === 'csp-violation').map((item) => (item as { body?: unknown }).body)
    : typeof parsed === 'object' && parsed !== null
      ? [(parsed as Record<string, unknown>)['csp-report']]
      : [];
  return reports
    .slice(0, MAX_REPORTS)
    .map(violationOf)
    .filter((violation): violation is PolicyViolation => violation !== null);
}

/**
 * Where browsers report a broken content policy (headers.ts names this address). The page never calls it. It keeps a
 * count the operator can see in the log: which directive, what kind of thing was blocked, and for the site's own
 * scripts the file and line; so a Trusted Types or policy violation in the field is noticed, not only in a console.
 */
export function registerReportRoutes(api: FastifyInstance): void {
  for (const type of ['application/csp-report', 'application/reports+json']) {
    api.addContentTypeParser(type, { parseAs: 'string', bodyLimit: REPORT_BODY_LIMIT }, (_request, body, done) => {
      done(null, body);
    });
  }
  api.post(CSP_REPORT_PATH, { bodyLimit: REPORT_BODY_LIMIT, config: { rateLimit: { max: REPORTS_PER_MINUTE, timeWindow: '1 minute' } } }, async (request, reply) => {
    for (const violation of violationsOf(request.body)) request.log.warn({ violation }, 'content policy violation');
    return reply.status(204).send();
  });
}
