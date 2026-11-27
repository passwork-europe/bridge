// SPDX-License-Identifier: AGPL-3.0-only
/** Runtime configuration, read once from the environment. */

import { readFileSync } from 'node:fs';

import type { ApnsSettings } from './push.js';
import type { S3Settings } from './storage/s3Blobs.js';

export interface Config {
  readonly host: string;
  readonly port: number;
  /** Directory with the built web app; served with an SPA fallback when set. */
  readonly publicDir: string | null;
  /**
   * Origins allowed to call the API from another page (CORS), besides this server's own pages and the native
   * apps (`APP_ORIGIN`, which is always allowed): comma-separated, empty for none.
   */
  readonly corsOrigins: readonly string[];
  /**
   * Proxies in front of the server whose X-Forwarded-For to believe: false
   * for none, a number for that many hops (1 = nginx on the same machine),
   * true for all of them. Nearby groups devices by the address this yields.
   */
  readonly trustProxy: boolean | number;
  /** Upper bound for one encrypted text message (bytes of base64url text). */
  readonly maxBodyBytes: number;
  /** Largest file a client may send, in plaintext bytes. */
  readonly maxFileBytes: number;
  /** Ciphertext the server keeps at most, over all bridges: in memory without MongoDB, in the blob store and MongoDB with it. */
  readonly maxStorageBytes: number;
  /** Ciphertext of texts one bridge may hold (bodies only). */
  readonly maxBridgeTextBytes: number;
  /** Ciphertext of texts over all bridges that MongoDB (or the process) may hold. */
  readonly maxRecordBytes: number;
  /** Live bridges at most, over the whole server; more and a new one is refused with 507. */
  readonly maxBridges: number;
  readonly minTtlSeconds: number;
  readonly maxTtlSeconds: number;
  readonly maxViews: number;
  readonly connectCodeTtlSeconds: number;
  readonly rateLimitPerMinute: number;
  /** New bridges one address may create in a minute (the whole server holds `maxBridges`). */
  readonly createRateLimitPerMinute: number;
  /** Separate budget for file chunk uploads and downloads (a 100 MB file is 25 chunks each way). */
  readonly chunkRateLimitPerMinute: number;
  readonly logLevel: string;
  /**
   * Sites that may show Bridge's pages in a frame (the embed): `*` for any (the default), a comma-separated list of
   * origins such as `https://example.com`, or `none` to forbid framing.
   */
  readonly embedOrigins: readonly string[];
  /**
   * The native apps that may open this server's links (`TEAMID.bundle.id`, comma-separated). Unset, it is the official
   * app; empty, none. With any, the server publishes the apple-app-site-association file that makes `/b/…` and
   * `/connect` links open in the app.
   */
  readonly appleAppIds: readonly string[];
  /** Push notifications to the native apps (APNs); null when the server has no APNs key (nothing is sent). */
  readonly apns: ApnsSettings | null;
  /**
   * Passwork's own public instance (`bridge.passwork.pro`): privacy and responsible-use pages, and Mac downloads
   * from this host. Self-hosted copies leave this unset.
   */
  readonly officialInstance: boolean;
  /** Where bridges and files are kept (docs/self-hosting.md, "Storage"). */
  readonly storage: StorageConfig;
  /**
   * Values stripped from a logged error: a MongoDB password taken from `BRIDGE_MONGO_URL` (decoded, and the raw
   * userinfo when it differs), the password the server actually uses, and an S3 secret key when one is set.
   */
  readonly secrets: readonly string[];
}

/**
 * Without `BRIDGE_MONGO_URL` Bridge keeps everything in the memory of the process, as it always has (development, tests,
 * a trial run); the server says so when it starts. With it, bridges are in MongoDB and file chunks are on a disk or in S3.
 */
export type StorageConfig =
  | { readonly kind: 'memory' }
  | {
      readonly kind: 'mongo';
      readonly mongo: { readonly url: string; readonly username: string | undefined; readonly password: string | undefined; readonly database: string; readonly tlsCaFile: string | undefined };
      readonly blobs: { readonly kind: 'disk'; readonly directory: string } | ({ readonly kind: 's3' } & S3Settings);
    };

/**
 * The origin the native apps run on: the shell serves the web client from its bundle under this scheme
 * (apps/apple). The API lets it in regardless of `BRIDGE_CORS_ORIGINS`.
 */
export const APP_ORIGIN = 'app://bridge';

const MiB = 1024 * 1024;

/**
 * Files travel in chunks of at most this many plaintext bytes. Each chunk is
 * encrypted on its own (3 head bytes + 16-byte GCM tag; the IV is derived from the
 * chunk's index, docs/format.md §2.2), so one chunk on the wire is at most
 * `CHUNK_BYTES + CHUNK_OVERHEAD` bytes.
 */
export const CHUNK_BYTES = 4 * MiB;
export const CHUNK_OVERHEAD = 19;

/**
 * The longest sealed file header the server takes, in base64url characters: a header is JSON of at most 4 092 bytes, padded
 * to the 4 096 size class (docs/format.md §3), plus the 43 bytes of an envelope: 4 139 bytes, 5 519 characters. The client
 * keeps a name to 255 characters, so a real header is far smaller.
 */
export const FILE_HEADER_MAX_CHARS = 5519;

function intFromEnv(env: NodeJS.ProcessEnv, name: string, fallback: number): number {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`Environment variable ${name} must be a positive integer, got "${raw}"`);
  }
  return value;
}

const ORIGIN = /^https?:\/\/[a-z0-9.-]+(?::\d{1,5})?$/i;

/** `BRIDGE_EMBED_ORIGINS`: `*` (the default), `none`, or a comma-separated list of origins. */
function embedOriginsFromEnv(raw: string | undefined): readonly string[] {
  const value = (raw ?? '*').trim();
  if (value === '' || value === 'none') return [];
  if (value === '*') return ['*'];
  const list = value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
  for (const item of list) if (!ORIGIN.test(item)) throw new Error(`BRIDGE_EMBED_ORIGINS must be *, none or origins like https://example.com, got "${item}"`);
  return list;
}

/** `BRIDGE_TRUST_PROXY`: a number of proxy hops (1 for nginx in front), `true` for any, unset or `false` for none. */
function trustProxyFromEnv(raw: string | undefined): boolean | number {
  if (raw === undefined || raw === '' || raw === 'false' || raw === '0') return false;
  if (raw === 'true') return true;
  const hops = Number.parseInt(raw, 10);
  if (!Number.isInteger(hops) || hops < 1 || String(hops) !== raw) throw new Error(`BRIDGE_TRUST_PROXY must be a number of proxy hops or true/false, got "${raw}"`);
  return hops;
}

/** The official Passwork Bridge app (team 7FYJ4A5FZ7): unset means its links open in it; an empty value turns the file off. */
const OFFICIAL_APPLE_APP_ID = '7FYJ4A5FZ7.com.passwork.bridge';

function listFromEnv(raw: string | undefined): readonly string[] {
  return (raw ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/**
 * `BRIDGE_APNS_KEY` (the .p8 key's text; `\n` stands for a line break) or `BRIDGE_APNS_KEY_FILE` (its path),
 * `BRIDGE_APNS_KEY_ID`, `BRIDGE_APNS_TEAM_ID` and optionally `BRIDGE_APNS_TOPIC` (the app's bundle id): all of them
 * or none.
 */
function apnsFromEnv(env: NodeJS.ProcessEnv): ApnsSettings | null {
  const file = env.BRIDGE_APNS_KEY_FILE ?? '';
  const inline = (env.BRIDGE_APNS_KEY ?? '').replaceAll('\\n', '\n');
  const keyId = (env.BRIDGE_APNS_KEY_ID ?? '').trim();
  const teamId = (env.BRIDGE_APNS_TEAM_ID ?? '').trim();
  if (file === '' && inline.trim() === '' && keyId === '' && teamId === '') return null;
  if ((file === '' && inline.trim() === '') || keyId === '' || teamId === '') {
    throw new Error('Push notifications need BRIDGE_APNS_KEY (or BRIDGE_APNS_KEY_FILE), BRIDGE_APNS_KEY_ID and BRIDGE_APNS_TEAM_ID together');
  }
  const key = file === '' ? inline : readFileSync(file, 'utf8');
  return { key, keyId, teamId, topic: (env.BRIDGE_APNS_TOPIC ?? '').trim() || 'com.passwork.bridge' };
}

const DATABASE_NAME = /^[A-Za-z0-9_-]{1,64}$/;

interface MongoAddress {
  readonly url: string;
  readonly username: string | undefined;
  readonly password: string | undefined;
  /** The decoded password and, when it differs, the raw userinfo slice. Neither is the whole URL. */
  readonly secrets: readonly string[];
}

function rememberSecret(secrets: string[], value: string | undefined): void {
  if (value === undefined || value.length === 0 || secrets.includes(value)) return;
  secrets.push(value);
}

/** Authority ends at the first `/` or `?`. Anything after that, including an `@` in a query, is not userinfo. */
function splitAuthority(rest: string): { authority: string; tail: string } {
  let cut = -1;
  for (const mark of ['/', '?']) {
    const at = rest.indexOf(mark);
    if (at !== -1 && (cut === -1 || at < cut)) cut = at;
  }
  if (cut === -1) return { authority: rest, tail: '' };
  return { authority: rest.slice(0, cut), tail: rest.slice(cut) };
}

/**
 * A URL with any userinfo taken off, so a password cannot ride into a log line. An unencoded `@` inside the userinfo
 * is refused without the URL being repeated: the operator percent-encodes it, or sets the username and password file.
 */
function mongoAddress(raw: string): MongoAddress {
  if (!/^mongodb(\+srv)?:\/\//.test(raw)) throw new Error('BRIDGE_MONGO_URL must start with mongodb:// or mongodb+srv://');
  const schemeEnd = raw.indexOf('://') + 3;
  const { authority, tail } = splitAuthority(raw.slice(schemeEnd));
  const at = authority.lastIndexOf('@');
  if (at === -1) return { url: raw, username: undefined, password: undefined, secrets: [] };
  const userinfo = authority.slice(0, at);
  if (userinfo.includes('@')) {
    throw new Error('BRIDGE_MONGO_URL has an unencoded "@" in the username or password. Percent-encode "@" as %40, or set BRIDGE_MONGO_USERNAME and BRIDGE_MONGO_PASSWORD_FILE.');
  }
  const colon = userinfo.indexOf(':');
  const rawPassword = colon === -1 ? undefined : userinfo.slice(colon + 1);
  let username: string;
  let password: string | undefined;
  try {
    username = decodeURIComponent(colon === -1 ? userinfo : userinfo.slice(0, colon));
    password = rawPassword === undefined ? undefined : decodeURIComponent(rawPassword);
  } catch {
    throw new Error('BRIDGE_MONGO_URL has a username or password that is not percent-encoded');
  }
  const secrets: string[] = [];
  rememberSecret(secrets, password);
  rememberSecret(secrets, rawPassword);
  const url = `${raw.slice(0, schemeEnd)}${authority.slice(at + 1)}${tail}`;
  return { url, username: username === '' ? undefined : username, password: password === '' ? undefined : password, secrets };
}

function databaseInUrl(url: string): string | undefined {
  const withoutScheme = url.replace(/^mongodb(\+srv)?:\/\//, '');
  const slash = withoutScheme.indexOf('/');
  if (slash === -1) return undefined;
  const path = withoutScheme.slice(slash + 1).split('?')[0] ?? '';
  if (path === '') return undefined;
  try {
    return decodeURIComponent(path);
  } catch {
    throw new Error('BRIDGE_MONGO_URL has a database name that is not percent-encoded');
  }
}

interface LoadedStorage {
  readonly storage: StorageConfig;
  readonly secrets: readonly string[];
}

/** `BRIDGE_S3_ACCESS_KEY_ID` with `BRIDGE_S3_SECRET_ACCESS_KEY` or `BRIDGE_S3_SECRET_ACCESS_KEY_FILE`, or neither. */
function s3Credentials(env: NodeJS.ProcessEnv): { accessKeyId: string; secretAccessKey: string } | undefined {
  const accessKeyId = (env.BRIDGE_S3_ACCESS_KEY_ID ?? '').trim();
  const secretFile = (env.BRIDGE_S3_SECRET_ACCESS_KEY_FILE ?? '').trim();
  const secret = secretFile === '' ? (env.BRIDGE_S3_SECRET_ACCESS_KEY ?? '').trim() : readFileSync(secretFile, 'utf8').trim();
  if (accessKeyId === '' && secret === '') return undefined;
  if (accessKeyId === '' || secret === '') {
    throw new Error('BRIDGE_S3_ACCESS_KEY_ID and BRIDGE_S3_SECRET_ACCESS_KEY (or BRIDGE_S3_SECRET_ACCESS_KEY_FILE) must be set together');
  }
  return { accessKeyId, secretAccessKey: secret };
}

/** `BRIDGE_MONGO_URL` and its siblings, `BRIDGE_BLOB_*` and `BRIDGE_S3_*`: all of the storage settings, or none of them. */
function storageFromEnv(env: NodeJS.ProcessEnv): LoadedStorage {
  const redisNames = Object.keys(env)
    .filter((name) => name.startsWith('BRIDGE_REDIS_'))
    .sort();
  if (redisNames.length > 0) {
    throw new Error(
      `${redisNames.join(', ')}: Redis is no longer supported. Unset every BRIDGE_REDIS_* variable. Records are kept in MongoDB: set BRIDGE_MONGO_URL (mongodb:// or mongodb+srv://) and, when it needs a login, BRIDGE_MONGO_USERNAME with BRIDGE_MONGO_PASSWORD or BRIDGE_MONGO_PASSWORD_FILE. The database defaults to bridge (BRIDGE_MONGO_DATABASE); a user created in admin needs authSource=admin on the URL. Bridge does not start, and does not keep records in memory, while Redis settings are present: a restart would otherwise drop every bridge.`,
    );
  }
  if ((env.BRIDGE_MAX_REDIS_BYTES ?? '') !== '') {
    throw new Error('BRIDGE_MAX_REDIS_BYTES has been replaced by BRIDGE_MAX_RECORD_BYTES (ciphertext of texts over all bridges). Unset BRIDGE_MAX_REDIS_BYTES.');
  }
  const url = (env.BRIDGE_MONGO_URL ?? '').trim();
  const named = Object.keys(env)
    .filter((name) => name !== 'BRIDGE_MONGO_URL' && (/^BRIDGE_(BLOB|S3)_/.test(name) || name.startsWith('BRIDGE_MONGO_')) && (env[name] ?? '') !== '')
    .sort();
  if (url === '') {
    if (named.length > 0) throw new Error(`${named.join(', ')} need BRIDGE_MONGO_URL: files are kept outside the process only together with the records that name them`);
    return { storage: { kind: 'memory' }, secrets: [] };
  }
  const address = mongoAddress(url);
  const passwordFile = (env.BRIDGE_MONGO_PASSWORD_FILE ?? '').trim();
  const passwordFromEnv = passwordFile === '' ? (env.BRIDGE_MONGO_PASSWORD ?? '') : readFileSync(passwordFile, 'utf8').trim();
  const usernameFromEnv = (env.BRIDGE_MONGO_USERNAME ?? '').trim();
  const username = usernameFromEnv === '' ? address.username : usernameFromEnv;
  const password = passwordFromEnv === '' ? address.password : passwordFromEnv;
  if (username !== undefined && (password === undefined || password === '')) throw new Error('BRIDGE_MONGO_USERNAME needs BRIDGE_MONGO_PASSWORD or BRIDGE_MONGO_PASSWORD_FILE');
  const namedDatabase = (env.BRIDGE_MONGO_DATABASE ?? '').trim();
  const database = namedDatabase === '' ? (databaseInUrl(address.url) ?? 'bridge') : namedDatabase;
  if (!DATABASE_NAME.test(database)) throw new Error('BRIDGE_MONGO_DATABASE must be letters, digits, "_" or "-", at most 64 characters');
  const tlsCaFile = (env.BRIDGE_MONGO_TLS_CA_FILE ?? '').trim();
  const mongo = { url: address.url, username, password, database, tlsCaFile: tlsCaFile === '' ? undefined : tlsCaFile };
  const secrets = [...address.secrets];
  rememberSecret(secrets, password);
  const kind = (env.BRIDGE_BLOB_STORE ?? 'disk').trim();
  if (kind === 'disk') {
    return { storage: { kind: 'mongo', mongo, blobs: { kind: 'disk', directory: (env.BRIDGE_BLOB_DIR ?? '').trim() || '/var/lib/bridge/blobs' } }, secrets };
  }
  if (kind !== 's3') throw new Error(`BRIDGE_BLOB_STORE must be disk or s3, got "${kind}"`);
  const bucket = (env.BRIDGE_S3_BUCKET ?? '').trim();
  if (bucket === '') throw new Error('BRIDGE_BLOB_STORE=s3 needs BRIDGE_S3_BUCKET');
  const credentials = s3Credentials(env);
  rememberSecret(secrets, credentials?.secretAccessKey);
  const prefix = (env.BRIDGE_S3_PREFIX ?? '').replace(/^\/+/, '');
  const endpoint = (env.BRIDGE_S3_ENDPOINT ?? '').trim();
  return {
    storage: {
      kind: 'mongo',
      mongo,
      blobs: {
        kind: 's3',
        bucket,
        prefix: prefix === '' || prefix.endsWith('/') ? prefix : `${prefix}/`,
        region: (env.BRIDGE_S3_REGION ?? 'us-east-1').trim(),
        endpoint: endpoint === '' ? undefined : endpoint,
        forcePathStyle: env.BRIDGE_S3_FORCE_PATH_STYLE === '1' || env.BRIDGE_S3_FORCE_PATH_STYLE === 'true',
        ...(credentials ?? {}),
      },
    },
    secrets,
  };
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const loaded = storageFromEnv(env);
  return {
    host: env.BRIDGE_HOST ?? '0.0.0.0',
    port: intFromEnv(env, 'BRIDGE_PORT', 8080),
    publicDir: env.BRIDGE_PUBLIC_DIR ?? null,
    corsOrigins: listFromEnv(env.BRIDGE_CORS_ORIGINS),
    trustProxy: trustProxyFromEnv(env.BRIDGE_TRUST_PROXY),
    // Text is capped at 50 KB in the app; padded (53 248 bytes), sealed and in base64url that is about 71 KB.
    maxBodyBytes: intFromEnv(env, 'BRIDGE_MAX_BODY_BYTES', 256 * 1024),
    maxFileBytes: intFromEnv(env, 'BRIDGE_MAX_FILE_BYTES', 100 * MiB),
    maxStorageBytes: intFromEnv(env, 'BRIDGE_MAX_STORAGE_BYTES', 2048 * MiB),
    maxBridgeTextBytes: intFromEnv(env, 'BRIDGE_MAX_BRIDGE_TEXT_BYTES', 64 * MiB),
    maxRecordBytes: intFromEnv(env, 'BRIDGE_MAX_RECORD_BYTES', 256 * MiB),
    maxBridges: intFromEnv(env, 'BRIDGE_MAX_BRIDGES', 50_000),
    minTtlSeconds: intFromEnv(env, 'BRIDGE_MIN_TTL_SECONDS', 60),
    maxTtlSeconds: intFromEnv(env, 'BRIDGE_MAX_TTL_SECONDS', 3 * 24 * 3600),
    maxViews: intFromEnv(env, 'BRIDGE_MAX_VIEWS', 10),
    connectCodeTtlSeconds: intFromEnv(env, 'BRIDGE_CONNECT_CODE_TTL_SECONDS', 60),
    rateLimitPerMinute: intFromEnv(env, 'BRIDGE_RATE_LIMIT_PER_MINUTE', 120),
    createRateLimitPerMinute: intFromEnv(env, 'BRIDGE_CREATE_RATE_LIMIT_PER_MINUTE', 30),
    chunkRateLimitPerMinute: intFromEnv(env, 'BRIDGE_CHUNK_RATE_LIMIT_PER_MINUTE', 600),
    logLevel: env.BRIDGE_LOG_LEVEL ?? 'info',
    embedOrigins: embedOriginsFromEnv(env.BRIDGE_EMBED_ORIGINS),
    appleAppIds: env.BRIDGE_APPLE_APP_IDS === undefined ? [OFFICIAL_APPLE_APP_ID] : listFromEnv(env.BRIDGE_APPLE_APP_IDS),
    apns: apnsFromEnv(env),
    officialInstance: env.BRIDGE_OFFICIAL_INSTANCE === '1' || env.BRIDGE_OFFICIAL_INSTANCE === 'true',
    storage: loaded.storage,
    secrets: loaded.secrets,
  };
}
