// SPDX-License-Identifier: AGPL-3.0-only
import type { Message } from '@/api/types';
import type { FetchChunk } from './useFileDownload';

export type ChatSide = 'me' | 'guest' | 'host' | 'device';

export interface ChatMessageProps {
  readonly message: Message;
  readonly bridgeId: string;
  readonly bridgeKey: CryptoKey;
  readonly fetchChunk: FetchChunk;
  readonly side: ChatSide;
  /** Picks the face of whoever wrote it: the bridge and the writer's role, the same on both devices. */
  readonly avatarSeed: string;
  /** A follow-up from the same side a moment later: no avatar and name, like in Slack. */
  readonly grouped: boolean;
  readonly canDelete: boolean;
  readonly onDelete: (id: string) => void;
  /** The other side's dot on its face: whether its page is open now; nothing for your own messages or while unknown. */
  readonly online?: boolean | undefined;
  /** The chat's switch: every message masked (each can still be shown on its own) or every one shown. */
  readonly hidden?: boolean;
}
