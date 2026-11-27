// SPDX-License-Identifier: AGPL-3.0-only
import type { FlowId } from '@/lib/flows';
import type { Kind } from './createBridge';

export function kindOf(value: string | null): Kind | null {
  if (value === 'password' || value === 'file') return 'password';
  return value === 'chat' || value === 'receive' ? value : null;
}

export function flowOf(kind: Kind | null): FlowId {
  if (kind === null) return 'overview';
  return kind === 'password' ? 'secret' : kind;
}

/** The kind of file in a word: its extension in capitals, when it has a short one. */
export function fileKind(name: string): string {
  const dot = name.lastIndexOf('.');
  const ext = dot > 0 ? name.slice(dot + 1) : '';
  return ext.length > 0 && ext.length <= 5 ? ext.toUpperCase() : '';
}
