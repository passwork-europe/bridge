// SPDX-License-Identifier: AGPL-3.0-only
import type { FastifyRequest } from 'fastify';

export function headerValue(request: FastifyRequest, name: string): string | undefined {
  const value = request.headers[name];
  return typeof value === 'string' ? value : undefined;
}

export function bearer(request: FastifyRequest): string | undefined {
  const header = request.headers.authorization;
  if (typeof header !== 'string') return undefined;
  const [scheme, value] = header.split(' ');
  return scheme === 'Bearer' && value !== undefined && value.length > 0 ? value : undefined;
}
