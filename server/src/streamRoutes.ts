// SPDX-License-Identifier: AGPL-3.0-only
import type { FastifyReply, FastifyRequest } from 'fastify';

import { ApiError } from './errors.js';
import { API_HEADERS } from './headers.js';
import type { NearbyHub } from './nearby.js';
import { maybePushTarget } from './push.js';
import { headerValue } from './routes/http.js';
import type { NearbyQuery } from './routes/schemas.js';
import type { Auth, BridgeService } from './service.js';
import { openEventStream } from './eventStream.js';

/** How many streams one bridge, and one address, may hold open at once (tabs, two devices, a reload or two). */
export const MAX_STREAMS_PER_BRIDGE = 16;
export const MAX_STREAMS_PER_IP = 64;

/** Open streams per client address, over bridges and Nearby together. */
export class StreamBudget {
  private readonly open = new Map<string, number>();

  /** Takes one slot, or throws `rate_limited`; the returned call gives it back (once). */
  take(ip: string): () => void {
    const count = this.open.get(ip) ?? 0;
    if (count >= MAX_STREAMS_PER_IP) throw new ApiError('rate_limited', 'Too many open event streams from this address.');
    this.open.set(ip, count + 1);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const left = (this.open.get(ip) ?? 1) - 1;
      if (left <= 0) this.open.delete(ip);
      else this.open.set(ip, left);
    };
  }
}

/** What a stream route hands over: the request and reply to answer on, and the budget of open streams. */
interface StreamContext {
  readonly request: FastifyRequest;
  readonly reply: FastifyReply;
  readonly budget: StreamBudget;
}

export function streamEvents({ request, reply, budget }: StreamContext, service: BridgeService, watcher: { readonly auth: Auth; readonly device: string | undefined }): void {
  const { auth, device } = watcher;
  if (service.watchers(auth.bridge.id) >= MAX_STREAMS_PER_BRIDGE) throw new ApiError('rate_limited', 'Too many open event streams for this bridge.');
  const release = budget.take(request.ip);
  let unwatch: (() => void) | null = null;
  const stream = openEventStream(request, reply, API_HEADERS, () => {
    unwatch?.();
    release();
  });
  unwatch = service.watch(auth, device, (event) => {
    stream.send(event.type, event);
    if (event.type === 'deleted') stream.close();
  });
}

/**
 * A page's presence for nearby: the stream lives as long as the page; the
 * token for its actions arrives in the first event, not in the URL.
 */
export function streamNearby({ request, reply, budget }: StreamContext, nearby: NearbyHub, query: NearbyQuery): void {
  const ip = request.ip;
  const release = budget.take(ip);
  let presenceId: string | null = null;
  const stream = openEventStream(request, reply, API_HEADERS, () => {
    if (presenceId !== null) nearby.leave(presenceId);
    release();
  });
  try {
    presenceId = nearby.join(
      ip,
      query.device,
      query.name,
      (event) => {
        stream.send(event.type, event);
      },
      maybePushTarget(headerValue(request, 'x-push-token'), headerValue(request, 'x-push-env')),
    );
  } catch (error) {
    stream.send('full', { message: error instanceof Error ? error.message : 'Nearby is not available right now.' });
    stream.close();
  }
}
