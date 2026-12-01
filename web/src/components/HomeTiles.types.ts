// SPDX-License-Identifier: AGPL-3.0-only
import type { DragEvent } from 'react';

import type { Kind } from '@/services/createBridge';

export interface HomeTilesProps {
  readonly cryptoOk: boolean;
  readonly dragging: boolean;
  readonly dragProps: {
    readonly onDragOver: (event: DragEvent<HTMLElement>) => void;
    readonly onDragLeave: () => void;
    readonly onDrop: (event: DragEvent<HTMLElement>) => void;
  };
  readonly onChoose: (kind: Kind) => void;
}
