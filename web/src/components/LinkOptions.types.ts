// SPDX-License-Identifier: AGPL-3.0-only
export interface LinkOptionsProps {
  readonly ttl: number;
  readonly onTtl: (value: number) => void;
  readonly views: number;
  readonly onViews: (value: number) => void;
  /** A chat counts devices, the rest count views. */
  readonly counts: 'views' | 'devices';
  /** A chat only: keep a copy on this device for the chat's whole life, so it opens without a connection. */
  readonly offline?: boolean;
  readonly onOffline?: ((value: boolean) => void) | undefined;
}
