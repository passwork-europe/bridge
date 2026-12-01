// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Errors the API returns as JSON: `{ "error": code, "message": text }`.
 * Codes are stable and part of the public contract (see docs/api.md).
 */

import type { ErrorCode } from '@passwork-bridge/shared';

export type { ErrorCode };

const STATUS: Record<ErrorCode, number> = {
  bad_request: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  expired: 410,
  view_limit: 410,
  payload_too_large: 413,
  code_invalid: 404,
  rate_limited: 429,
  conflict: 409,
  nearby_full: 503,
  storage_full: 507,
};

export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly status: number;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = STATUS[code];
  }
}

export function badRequest(message: string): ApiError {
  return new ApiError('bad_request', message);
}
