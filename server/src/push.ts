// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Push notifications to the native apps (Apple Push Notification service).
 *
 * The apps hand the server their device token when the person allows
 * notifications; the server tells the device that something happened — a
 * secret was opened, someone joined a chat, a new message, a device nearby
 * offers a bridge — and nothing else. A notification never carries a secret,
 * a message or a key: only the fact, and the id of the bridge or offer so the
 * app knows where to look.
 *
 * Tokens live with the bridge (or the nearby presence) they were given for and
 * are gone with it. Without the APNs settings (`BRIDGE_APNS_*`) nothing is sent.
 */

import { createPrivateKey, sign, type KeyObject } from 'node:crypto';
import { connect, constants, type ClientHttp2Session } from 'node:http2';

import { badRequest } from './errors.js';

/** Builds from Xcode talk to the development service; App Store and TestFlight builds to production. */
export type PushEnv = 'sandbox' | 'production';

export interface PushTarget {
  readonly token: string;
  readonly env: PushEnv;
}

export interface PushNote {
  readonly title: string;
  readonly body: string;
  /** Plain fields next to `aps` for the app: which bridge or offer this is about. */
  readonly data: Readonly<Record<string, string>>;
  /** Notifications with the same id replace each other on the device (a burst of messages shows as one). */
  readonly collapseId?: string;
  /** Groups notifications of one bridge together. */
  readonly thread?: string;
  /** Seconds the service keeps trying to deliver; 0 for once. */
  readonly ttlSeconds: number;
}

export interface Pusher {
  /** Sends and forgets: delivery failures are logged, never raised to the caller. */
  send(target: PushTarget, note: PushNote): void;
}

/** A device token as APNs issues it: hex, 64 characters today, up to 200 allowed for the future. */
const DEVICE_TOKEN = /^[0-9a-f]{32,200}$/;

/** Reads a target the app sent; throws `bad_request` for anything else. */
export function pushTarget(token: unknown, env: unknown): PushTarget {
  if (typeof token !== 'string' || !DEVICE_TOKEN.test(token)) throw badRequest('push token must be a hex device token');
  if (env !== 'sandbox' && env !== 'production') throw badRequest('push env must be sandbox or production');
  return { token, env };
}

/** The same, for places where a bad token is simply ignored (a nearby page without notifications). */
export function maybePushTarget(token: unknown, env: unknown): PushTarget | null {
  try {
    return pushTarget(token, env);
  } catch {
    return null;
  }
}

export const noPusher: Pusher = {
  send() {
    // notifications are not configured on this server
  },
};

/** Records what would be sent: for tests and for servers that want to see the traffic without APNs. */
export class RecordingPusher implements Pusher {
  readonly sent: { target: PushTarget; note: PushNote }[] = [];

  send(target: PushTarget, note: PushNote): void {
    this.sent.push({ target, note });
  }
}

export interface ApnsSettings {
  /** The .p8 key from Apple Developer → Keys, as PEM text. */
  readonly key: string;
  readonly keyId: string;
  readonly teamId: string;
  /** The app's bundle id. */
  readonly topic: string;
}

export interface ApnsResponse {
  readonly status: number;
  readonly body: string;
}

/** One HTTP/2 POST; replaced in tests. */
export type ApnsPost = (origin: string, path: string, headers: Readonly<Record<string, string>>, body: string) => Promise<ApnsResponse>;

const APNS_ORIGINS: Readonly<Record<PushEnv, string>> = {
  production: 'https://api.push.apple.com',
  sandbox: 'https://api.sandbox.push.apple.com',
};

/** Apple accepts a provider token for an hour and asks not to renew it more often than every 20 minutes. */
const JWT_LIFETIME_MS = 40 * 60 * 1000;

export class ApnsPusher implements Pusher {
  private readonly key: KeyObject;
  private jwt: { value: string; issuedAt: number } | null = null;

  constructor(
    private readonly settings: ApnsSettings,
    private readonly post: ApnsPost = http2Post(),
    private readonly log: (message: string, detail?: unknown) => void = () => undefined,
    private readonly now: () => number = () => Date.now(),
    private readonly origins: Readonly<Record<PushEnv, string>> = APNS_ORIGINS,
  ) {
    this.key = createPrivateKey(settings.key);
  }

  send(target: PushTarget, note: PushNote): void {
    void this.deliver(target, note);
  }

  /** Sends one notification; resolves with APNs's status (or 0 when the request failed). */
  async deliver(target: PushTarget, note: PushNote): Promise<number> {
    const headers: Record<string, string> = {
      authorization: `bearer ${this.token()}`,
      'apns-topic': this.settings.topic,
      'apns-push-type': 'alert',
      'apns-priority': '10',
      'apns-expiration': String(note.ttlSeconds === 0 ? 0 : Math.floor(this.now() / 1000) + note.ttlSeconds),
    };
    if (note.collapseId !== undefined) headers['apns-collapse-id'] = note.collapseId;
    const aps: Record<string, unknown> = { alert: { title: note.title, body: note.body }, sound: 'default' };
    if (note.thread !== undefined) aps['thread-id'] = note.thread;
    const body = JSON.stringify({ ...note.data, aps });
    try {
      const response = await this.post(this.origins[target.env], `/3/device/${target.token}`, headers, body);
      if (response.status !== 200) this.log('apns refused a notification', { status: response.status, reason: response.body.slice(0, 200) });
      return response.status;
    } catch (error) {
      this.log('apns request failed', error instanceof Error ? error.message : error);
      return 0;
    }
  }

  /** The provider token: ES256 over the team and the time, signed with the .p8 key. */
  private token(): string {
    const now = this.now();
    if (this.jwt && now - this.jwt.issuedAt < JWT_LIFETIME_MS) return this.jwt.value;
    const part = (value: unknown): string => Buffer.from(JSON.stringify(value)).toString('base64url');
    const unsigned = `${part({ alg: 'ES256', kid: this.settings.keyId })}.${part({ iss: this.settings.teamId, iat: Math.floor(now / 1000) })}`;
    const signature = sign('sha256', Buffer.from(unsigned), { key: this.key, dsaEncoding: 'ieee-p1363' }).toString('base64url');
    this.jwt = { value: `${unsigned}.${signature}`, issuedAt: now };
    return this.jwt.value;
  }
}

/** HTTP/2 with one session per origin, reopened when it closes or fails. */
export function http2Post(timeoutMs = 10_000): ApnsPost {
  const sessions = new Map<string, ClientHttp2Session>();
  const session = (origin: string): ClientHttp2Session => {
    const open = sessions.get(origin);
    if (open && !open.closed && !open.destroyed) return open;
    const fresh = connect(origin);
    fresh.on('error', () => {
      sessions.delete(origin);
    });
    fresh.on('close', () => {
      if (sessions.get(origin) === fresh) sessions.delete(origin);
    });
    // an idle connection does not keep the process alive
    fresh.unref();
    sessions.set(origin, fresh);
    return fresh;
  };
  return (origin, path, headers, body) =>
    new Promise((resolve, reject) => {
      const request = session(origin).request({
        [constants.HTTP2_HEADER_METHOD]: 'POST',
        [constants.HTTP2_HEADER_PATH]: path,
        'content-type': 'application/json',
        ...headers,
      });
      request.setTimeout(timeoutMs, () => {
        request.close(constants.NGHTTP2_CANCEL);
        reject(new Error('timed out'));
      });
      let status = 0;
      let text = '';
      request.setEncoding('utf8');
      request.on('response', (responseHeaders) => {
        status = Number(responseHeaders[constants.HTTP2_HEADER_STATUS] ?? 0);
      });
      request.on('data', (chunk: string) => {
        text += chunk;
      });
      request.on('end', () => {
        resolve({ status, body: text });
      });
      request.on('error', reject);
      request.end(body);
    });
}
