// SPDX-License-Identifier: AGPL-3.0-only
import type { ReactNode } from 'react';
import type { BridgeView, PresenceSide, Role } from '@/api/types';
import type { BridgeActions } from '@/pages/useBridge';

export interface ChatViewProps {
  readonly view: BridgeView;
  readonly bridgeKey: CryptoKey;
  readonly purpose: 'chat' | 'receive';
  readonly online: boolean;
  /** Who has the bridge open; puts a dot on the other side's face. */
  readonly presence?: Readonly<Record<Role, PresenceSide>> | null;
  readonly actions: Pick<BridgeActions, 'send' | 'sendFile' | 'fetchChunk' | 'queueText'>;
  /** What the Share dropdown holds (the owner only). */
  readonly share?: ((close: () => void) => ReactNode) | undefined;
  readonly onDelete: () => void;
  readonly onRemoveMessage: (id: string) => void;
  /** A line to show when the server may have dropped, repeated or moved messages. */
  readonly notice?: string | null;
  /** Where the ← goes: the first screen, or the owner's own view after a look as the recipient. */
  readonly backTo?: string;
  /** The Mac shortcut just made this chat and copied its link: say so inside the window. */
  readonly copied?: boolean;
  /** This device keeps an offline copy of the chat (CHAT-OF-09); null when it does not. */
  readonly offlineCopy?: { readonly showing: boolean; readonly waiting: number; readonly onRemove: () => void } | null;
}
