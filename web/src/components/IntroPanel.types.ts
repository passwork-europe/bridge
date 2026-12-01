// SPDX-License-Identifier: AGPL-3.0-only
import type { Notice } from '@/lib/errors';
import type { ReactNode } from 'react';

export interface IntroPanelProps {
  readonly kind: 'chat' | 'receive';
  readonly head: ReactNode;
  readonly error: Notice | null;
  readonly canCreate: boolean;
  /** The pill beside the button; none on the receive panel. */
  readonly options: ReactNode;
  readonly onCreate: () => void;
}
