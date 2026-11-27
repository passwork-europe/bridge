// SPDX-License-Identifier: AGPL-3.0-only
import type { Shortcut } from '@/lib/macKeys';
import type { ShortcutSetting } from '@/lib/quickSend';

export interface ShortcutBlockProps {
  /** The switch's words. */
  readonly label: string;
  readonly hint: string;
  readonly setting: ShortcutSetting;
  /** Why the shell refused the last change, if it did. */
  readonly problem: string | null;
  readonly onSet: (enabled: boolean, shortcut: Shortcut) => void;
  /** Tells the shell to ignore the old shortcuts while a new one is recorded. */
  readonly onRecording: (on: boolean) => void;
  /** Prefix of the test ids: `<prefix>-switch`, `<prefix>-shortcut`. */
  readonly testId: string;
}
