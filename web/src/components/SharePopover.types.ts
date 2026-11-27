// SPDX-License-Identifier: AGPL-3.0-only
import type { ReactNode } from 'react';

import type { MessageKey } from '@/i18n';

export interface SharePopoverProps {
  /** What the popover holds; `close` shuts it, for instance once a device has connected. */
  readonly children: (close: () => void) => ReactNode;
  /** Classes of the Share button, so it matches the toolbar it sits in. */
  readonly buttonClassName: string;
  /** Title of the popover, read out and shown on phones. */
  readonly title: string;
  /** Set when sharing can no longer help (no views left): the button is greyed out and says why on hover, focus or a tap. */
  readonly blocked?: MessageKey | null;
}
