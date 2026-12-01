// SPDX-License-Identifier: AGPL-3.0-only
export interface ConfirmDialogProps {
  readonly open: boolean;
  readonly title: string;
  readonly text?: string;
  readonly confirmLabel: string;
  /** Words for the second button; "Cancel" when left out. */
  readonly cancelLabel?: string;
  readonly danger?: boolean;
  readonly busy?: boolean;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}
