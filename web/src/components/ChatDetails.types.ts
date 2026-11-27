// SPDX-License-Identifier: AGPL-3.0-only
import type { BridgeView, PresenceSide, Role } from '@/api/types';

export interface ChatDetailsProps {
  readonly view: BridgeView;
  readonly now: number;
  readonly purpose: 'chat' | 'receive';
  /** Who has the bridge open; null until the server says (or an older server that does not). */
  readonly presence: Readonly<Record<Role, PresenceSide>> | null;
}
