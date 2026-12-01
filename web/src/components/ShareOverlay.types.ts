// SPDX-License-Identifier: AGPL-3.0-only
import type { OwnerKey } from '@/crypto';
import type { MessageKey } from '@/i18n';
import type { Sas } from '@/lib/nearby';

export type ShareTab = 'link' | 'qr' | 'code' | 'nearby';

export interface ConnectRequest {
  readonly sessionId: string;
  readonly guestPublicKey: string;
  /** How the joining device describes itself (“iPhone · Safari”). */
  readonly device: string;
  /** Whether the server saw it come from the same network as the owner's device. */
  readonly sameNetwork: boolean;
}

export interface ShareOverlayProps {
  readonly bridgeId: string;
  readonly bridgeKey: string;
  readonly ownerToken: string;
  readonly viewsLeft: number;
  /** A receive channel: nothing to read yet, the screen is waiting for the other device. */
  readonly waiting?: boolean;
  /** Owner's intent on a two-way bridge, for the wording. */
  readonly purpose?: 'chat' | 'receive';
  readonly connectRequest: ConnectRequest | null;
  readonly onClose: () => void;
  readonly onDeviceConnected: () => void;
  /** `page`: the screen after creating a bridge; `popover`: the Share dropdown, only the tabs and what they show. */
  readonly variant?: 'page' | 'popover';
  /** The owner keeps an offline copy: the link carries the hint that lets a joining device offer one too (CHAT-OF-04). */
  readonly offlineOffer?: boolean;
}

export interface CodeState {
  readonly sessionId: string;
  readonly code: string;
  readonly expiresAt: number;
  readonly pair: OwnerKey;
}

/** A device that typed our code and waits for the owner's yes, once both screens show the same four emoji. */
export interface PendingDevice {
  readonly sessionId: string;
  readonly guestPublicKey: string;
  readonly device: string;
  readonly sameNetwork: boolean;
  readonly emoji: readonly Sas[];
  readonly pair: OwnerKey;
}

export interface ShareWording {
  readonly title: MessageKey;
  readonly lead: MessageKey;
  /** The warning that the link carries the key: a whole sentence with its bold lead-in. */
  readonly warning: React.ReactNode;
  readonly wait: MessageKey | null;
  readonly close: MessageKey;
  /** The footer button while the emoji are compared: it says the emoji match, and does what `close` does once the key is across. */
  readonly match: MessageKey;
}

/**
 * The step of a pairing that waits for the owner to say the emoji match, as the footer button needs to know it:
 * `loading` while the emoji are not on screen yet, `ready` once they are, `busy` after the owner has said yes and the key is on its way.
 */
export interface CompareStep {
  readonly status: 'loading' | 'ready' | 'busy';
  /** Who the owner compares with (their name for Nearby, their device for a code). */
  readonly peer: string;
  /** Says the emoji match. Nothing is sent before this is called. */
  readonly confirm: () => void;
}
