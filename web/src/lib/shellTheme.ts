// SPDX-License-Identifier: AGPL-3.0-only
import { appShell } from './app';

const HANDLER = 'bridgeTheme';

interface Handler {
  postMessage: (message: unknown) => unknown;
}

/**
 * Tells the iPhone and iPad shell which colour the person chose inside the app (`light`, `dark` or `system`), so the status
 * bar, the keyboard and the system's sheets match the page and not only the phone's own setting
 * (apps/apple/Bridge/Haptics.swift, `ThemeMessages`). Elsewhere it does nothing.
 */
export function tellShellTheme(choice: 'light' | 'dark' | 'auto'): void {
  const shell = appShell();
  if (shell === null || shell.platform === 'macos') return;
  const webkit = (window as { webkit?: { messageHandlers?: Record<string, Handler | undefined> } }).webkit;
  try {
    webkit?.messageHandlers?.[HANDLER]?.postMessage(choice === 'auto' ? 'system' : choice);
  } catch {
    // the colour of the status bar is a nicety
  }
}
