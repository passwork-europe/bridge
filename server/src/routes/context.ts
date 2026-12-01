// SPDX-License-Identifier: AGPL-3.0-only
import type { Config } from '../config.js';
import type { NearbyHub } from '../nearby.js';
import type { BridgeService } from '../service.js';
import type { StreamBudget } from '../streamRoutes.js';

/** What the route modules share: the rules, Nearby, the configuration and the budget of open event streams. */
export interface RouteContext {
  readonly service: BridgeService;
  readonly nearby: NearbyHub;
  readonly config: Config;
  readonly streams: StreamBudget;
}
