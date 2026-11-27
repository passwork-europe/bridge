// SPDX-License-Identifier: AGPL-3.0-only
import type { ReactNode } from 'react';

export interface AppCardProps {
  readonly children: ReactNode;
  /** The guide beside the content; without one the card is a single centred column (errors, loading). */
  readonly guide?: ReactNode;
  /** Changes when the content is a different step: the content slides, the height glides. */
  readonly stepKey?: string | undefined;
  readonly direction?: 'forward' | 'back';
  readonly className?: string | undefined;
  readonly testId?: string | undefined;
  readonly busy?: boolean | undefined;
  readonly mode?: string | undefined;
  readonly role?: string | undefined;
  readonly status?: string | undefined;
  /** Play the entrance (the card unfolding, the first content sliding in); off when the card takes over from an identical screen. */
  readonly enter?: boolean;
}
