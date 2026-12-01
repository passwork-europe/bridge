// SPDX-License-Identifier: AGPL-3.0-only
import type { CompareStep } from './ShareOverlay.types';

export interface NearbySendProps {
  readonly bridgeId: string;
  /** The bridge key as it travels in the link. */
  readonly bridgeKey: string;
  readonly ownerToken: string;
  readonly viewsLeft: number;
  /** The other device has the bridge now. */
  readonly onSent: () => void;
  /** The footer of the screen holds the one button that says the emoji match: this reports the step it acts on (null when there is none). */
  readonly onCompare?: ((step: CompareStep | null) => void) | undefined;
}
