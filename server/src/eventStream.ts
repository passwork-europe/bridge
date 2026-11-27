// SPDX-License-Identifier: AGPL-3.0-only
import type { FastifyReply, FastifyRequest } from 'fastify';

/**
 * One Server-Sent Events stream with a safe lifecycle. Everything the two
 * event routes share lives here, so neither can get it wrong:
 *
 * - writes go only to a live response (never after `end`, never to a destroyed
 *   socket), so a late heartbeat or event cannot raise `write after end`;
 * - `close()` is idempotent and runs on every way a stream can end — the client
 *   leaving, a socket error, the server ending it — and tells the owner once;
 * - a client that stops reading is dropped once its backlog passes
 *   `MAX_BACKLOG_BYTES`, so slow or stalled streams cannot pile up memory;
 * - a heartbeat comment keeps proxies from closing an idle stream.
 */

const HEARTBEAT_MS = 25_000;
/** A stalled client's unsent bytes beyond which the stream is dropped. */
export const MAX_BACKLOG_BYTES = 1024 * 1024;

export interface EventStream {
  /** Sends one event; a no-op once the stream is closed. */
  send(type: string, data: unknown): void;
  /** Ends the stream, once; `onClose` runs the first time only. */
  close(): void;
  readonly closed: boolean;
}

export function openEventStream(
  request: FastifyRequest,
  reply: FastifyReply,
  headers: Readonly<Record<string, string>>,
  onClose: () => void,
): EventStream {
  // headers the hooks already set (CORS for the native app's origin among them) would be lost once the reply is
  // hijacked: carry them over to the raw response
  const carried: Record<string, string> = {};
  for (const [name, value] of Object.entries(reply.getHeaders())) {
    if (typeof value === 'string') carried[name] = value;
  }
  reply.hijack();
  const { raw } = reply;
  let closed = false;
  let heartbeat: NodeJS.Timeout | null = null;

  const live = (): boolean => !closed && !raw.destroyed && !raw.writableEnded;

  const close = (): void => {
    if (closed) return;
    closed = true;
    if (heartbeat) clearInterval(heartbeat);
    heartbeat = null;
    try {
      if (!raw.destroyed && !raw.writableEnded) raw.end();
    } catch {
      // the socket is already gone
    }
    onClose();
  };

  const write = (chunk: string): void => {
    if (!live()) return;
    const ok = raw.write(chunk);
    // the client is not reading: cut it off before its backlog grows without bound
    if (!ok && raw.writableLength > MAX_BACKLOG_BYTES) {
      raw.destroy();
      close();
    }
  };

  raw.writeHead(200, {
    'content-type': 'text/event-stream',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
    ...carried,
    ...headers,
  });
  write(': connected\n\n');
  heartbeat = setInterval(() => {
    write(': ping\n\n');
  }, HEARTBEAT_MS);

  request.raw.on('close', close);
  raw.on('close', close);
  raw.on('error', close);

  return {
    send(type, data) {
      write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
    },
    close,
    get closed() {
      return closed;
    },
  };
}
