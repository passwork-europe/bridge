// SPDX-License-Identifier: AGPL-3.0-only
import { appShell } from '@/lib/app';
import { indexedDbBackend, memoryBackend } from './backend';
import { nativeVault } from './vault';
import { createOfflineStore, type OfflineStore } from './offlineStore';

export { isExpired } from './clock';
export { createOfflineStore, type OfflineStore, type OfflineSummary } from './offlineStore';
export { memoryBackend } from './backend';
export { MAX_OUTBOX, type OfflineBackend, type OfflineCopy, type QueuedDraft } from './types';
export type { KeyVault } from './vault';

/**
 * The offline copy is switched on by the build (`VITE_OFFLINE_CHAT`) or by an app installed from TestFlight, and only after its
 * conditions are met (the Keychain in the apps, the service worker on the website; docs/specs/secret-chat.md, CHAT-OF-13).
 * No public build offers it.
 */
export function offlineChatEnabled(): boolean {
  return import.meta.env.VITE_OFFLINE_CHAT === '1' || (appShell()?.testFlight === true && nativeVault() !== null);
}

let shared: OfflineStore | null = null;

/** The device's store: IndexedDB where there is one, otherwise nothing is kept (memory, gone with the page). */
export function offlineStore(): OfflineStore {
  shared ??= createOfflineStore(typeof indexedDB === 'undefined' ? memoryBackend() : indexedDbBackend(), nativeVault());
  return shared;
}

/** Wipes the copy of a chat that is over or removed; does nothing, and opens nothing, in a build that does not offer the feature. */
export function forgetOfflineCopy(bridgeId: string): Promise<void> {
  return offlineChatEnabled() ? offlineStore().wipe(bridgeId).catch(() => undefined) : Promise.resolve();
}

/** At every launch, before anything renders: copies past their chat's time are wiped (CHAT-OF-05). */
export function sweepOfflineCopies(): Promise<void> {
  return offlineChatEnabled() ? offlineStore().sweep().then(() => undefined, () => undefined) : Promise.resolve();
}

/** For tests: a store of their own. */
export function setOfflineStoreForTests(store: OfflineStore | null): void {
  shared = store;
}
