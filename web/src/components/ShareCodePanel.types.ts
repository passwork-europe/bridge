// SPDX-License-Identifier: AGPL-3.0-only
import type { useConnectCode } from '@/hooks/useConnectCode';

export interface ShareCodePanelProps {
  readonly connect: ReturnType<typeof useConnectCode>;
  readonly viewsLeft: number;
  readonly copiedAddress: boolean;
  readonly onCopyAddress: () => void;
  /** The footer holds the button that says the emoji match, so the card shows no button of its own for it. */
  readonly footerConfirm?: boolean;
  /** The owner said yes and the key is on its way. */
  readonly confirming?: boolean;
}
