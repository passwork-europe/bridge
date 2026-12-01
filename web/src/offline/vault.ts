// SPDX-License-Identifier: AGPL-3.0-only
import { appShell } from '@/lib/app';

/**
 * Where the link key of an offline copy is kept when the device has a safer place than the page's own storage: in the apps,
 * the Keychain (KeychainMessages.swift), readable only while the device is unlocked and never synchronised (CHAT-OF-12).
 */
export interface KeyVault {
  put(bridgeId: string, rawKey: string): Promise<void>;
  /** The key, or null when there is none. */
  get(bridgeId: string): Promise<string | null>;
  delete(bridgeId: string): Promise<void>;
}

interface NativeHandler {
  postMessage: (message: unknown) => Promise<unknown>;
}

function nativeHandler(): NativeHandler | null {
  if (appShell() === null) return null;
  const webkit = (window as { webkit?: { messageHandlers?: Record<string, NativeHandler | undefined> } }).webkit;
  return webkit?.messageHandlers?.bridgeKeychain ?? null;
}

/** The app's Keychain, or null on the website. */
export function nativeVault(): KeyVault | null {
  const handler = nativeHandler();
  if (handler === null) return null;
  return {
    async put(bridgeId, rawKey) {
      const reply = await handler.postMessage({ op: 'put', id: bridgeId, value: rawKey });
      if (reply !== true) throw new Error('The Keychain refused the key.');
    },
    async get(bridgeId) {
      const reply = await handler.postMessage({ op: 'get', id: bridgeId });
      return typeof reply === 'string' && reply !== '' ? reply : null;
    },
    async delete(bridgeId) {
      await handler.postMessage({ op: 'delete', id: bridgeId });
    },
  };
}
