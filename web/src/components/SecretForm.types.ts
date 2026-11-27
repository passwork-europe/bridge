// SPDX-License-Identifier: AGPL-3.0-only
import type { Notice } from '@/lib/errors';
import type { DragEvent, ReactNode } from 'react';

import type { useSecretDraft } from '@/hooks/useSecretDraft';

export interface SecretFormProps {
  readonly draft: ReturnType<typeof useSecretDraft>;
  readonly head: ReactNode;
  readonly dragging: boolean;
  readonly dragProps: {
    readonly onDragOver: (event: DragEvent<HTMLElement>) => void;
    readonly onDragLeave: () => void;
    readonly onDrop: (event: DragEvent<HTMLElement>) => void;
  };
  /** The file's plate shows the upload and a cancel button instead of the remove button. */
  readonly uploading: boolean;
  readonly uploadProgress: number | null;
  readonly cancelling: boolean;
  readonly error: Notice | null;
  readonly canCreate: boolean;
  readonly options: ReactNode;
  readonly onSubmit: () => void;
  readonly onCancelUpload: () => void;
}
