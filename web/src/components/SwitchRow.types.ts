// SPDX-License-Identifier: AGPL-3.0-only
export interface SwitchRowProps {
  label: string;
  /** One short line under the label. */
  hint: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Something to show between the words and the switch (a shortcut's keys). */
  control?: React.ReactNode;
  'data-testid'?: string;
}
