// SPDX-License-Identifier: AGPL-3.0-only
import type { Message, Role } from '@/api/types';

/**
 * What a device keeps of a chat the person agreed to keep offline (CHAT-OF in docs/specs/secret-chat.md).
 * Ciphertext only: the messages are exactly what the server holds, and the key is a key that cannot be exported.
 */
/** A message written offline, waiting to be posted: its message id and its text sealed as a draft (docs/format.md §10). */
export interface QueuedDraft {
  readonly id: string;
  readonly sealed: string;
}

/** At most this many drafts wait on a device (CHAT-OF-07); texts only, never files. */
export const MAX_OUTBOX = 100;

export interface OfflineCopy {
  readonly bridgeId: string;
  readonly role: Role;
  /** The link key as a key that cannot be exported (HKDF). In the apps it is rebuilt from the Keychain on each load, and nothing of it is in the page's storage. */
  readonly key: CryptoKey;
  /** The owner token or the guest's claim token, so that the chat can be opened again without a new claim. */
  readonly token: string;
  /** When the chat ends, in milliseconds, as the server said. */
  readonly expiresAt: number;
  /** The newest time this device saw the server answer, by its own clock, in milliseconds: the clock guard (CHAT-OF-06). */
  readonly lastSeenAt: number;
  readonly maxViews: number;
  readonly views: number;
  readonly messages: readonly Message[];
  /** What was written offline and is not posted yet, oldest first (CHAT-OF-07). */
  readonly outbox?: readonly QueuedDraft[];
}

/** A copy as the backend holds it: in the apps the key is not here, it is in the Keychain (`key` is null). */
export type StoredCopy = Omit<OfflineCopy, 'key'> & { readonly key: CryptoKey | null };

/** Where copies are kept. IndexedDB in a browser or an app's web view; memory in tests. */
export interface OfflineBackend {
  get(bridgeId: string): Promise<StoredCopy | null>;
  put(copy: StoredCopy): Promise<void>;
  delete(bridgeId: string): Promise<void>;
  /** Reads, changes and writes a copy in one step, so a wipe cannot land in between. `change` returns null to delete it. */
  update(bridgeId: string, change: (copy: StoredCopy) => StoredCopy | null): Promise<void>;
  keys(): Promise<readonly string[]>;
}
