// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Whether an error says that MongoDB, the disk or the bucket cannot be reached right now (as opposed to a rule of
 * Bridge refusing a request, or the disk being full). Such a request is answered 503, and the health check reports
 * not ok: Bridge never answers from an empty store in place of one it cannot reach.
 *
 * ENOSPC and a MongoDB out-of-disk error are not here: a full disk is `storage_full` (507). EACCES and EROFS are
 * configuration faults (500).
 */
const UNAVAILABLE_CODES = new Set([6, 7, 13, 18, 64, 89, 91, 189, 10107, 11600, 11602, 13435, 13436]);

export function isStorageUnavailable(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const code = (error as { code?: unknown }).code;
  if (typeof code === 'string' && /^(ECONNREFUSED|ECONNRESET|ETIMEDOUT|EPIPE|ENOTFOUND|EAI_AGAIN|EIO)$/.test(code)) return true;
  if (typeof code === 'number' && UNAVAILABLE_CODES.has(code)) return true;
  if (
    error.name === 'MongoNetworkError' ||
    error.name === 'MongoServerSelectionError' ||
    error.name === 'MongoNetworkTimeoutError' ||
    error.name === 'MongoNotConnectedError' ||
    error.name === 'MongoSystemError' ||
    error.name === 'MongoWriteConcernError' ||
    error.name === 'TimeoutError' ||
    error.name === 'ServiceUnavailable' ||
    error.name === 'SlowDown'
  ) {
    return true;
  }
  const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
  if (typeof status === 'number' && status >= 500 && status <= 599) return true;
  return /Connection is closed|Server selection timed out|not primary|NotWritablePrimary|node is recovering|Authentication failed|requires authentication|ECONNREFUSED/.test(error.message);
}

/** A full disk, including a host that blocks writes once the volume is nearly full. A full byte budget is `storage_full` too, thrown directly. */
export function isStorageFull(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const code = (error as { code?: unknown }).code;
  if (code === 'ENOSPC' || code === 14031) return true;
  if ((error as { codeName?: unknown }).codeName === 'OutOfDiskSpace') return true;
  return /OutOfDiskSpace|out of disk space|No space left on device|space quota/i.test(error.message);
}

const USERINFO = /((?:mongodb(?:\+srv)?:\/\/))[^/\s@]*@/gi;

/** Strips credentials from a connection string, and a known password, before the text is logged or returned. */
export function redactStorageMessage(message: string, secrets: readonly string[] = []): string {
  let out = message.replace(USERINFO, '$1');
  for (const secret of secrets) {
    if (secret.length >= 8) out = out.split(secret).join('[redacted]');
  }
  return out;
}

/** A copy of an error whose message cannot carry a storage password. The code and name stay, so the handlers still classify it. */
export function scrubError(error: unknown, secrets: readonly string[] = []): unknown {
  if (!(error instanceof Error)) return error;
  const message = redactStorageMessage(error.message, secrets);
  if (message === error.message && secrets.length === 0) return error;
  const next = new Error(message);
  next.name = error.name;
  const source = error as { code?: unknown; codeName?: unknown };
  if (source.code !== undefined) (next as { code?: unknown }).code = source.code;
  if (typeof source.codeName === 'string') (next as { codeName?: string }).codeName = source.codeName;
  return next;
}
