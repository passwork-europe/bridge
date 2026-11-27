// SPDX-License-Identifier: AGPL-3.0-only
import type { BridgePreview } from '@/api/types';

export interface SealedSecretProps {
  readonly preview: BridgePreview;
  /** The page's clock, for the countdown. */
  readonly now: number;
  /** The guide beside the card. */
  readonly guide: React.ReactNode;
  /** Open secret was pressed: this is the moment a view is spent. */
  readonly onReveal: () => void;
  /** Download was pressed: this is the moment a view is spent. */
  readonly onDownload: () => void;
}
