// SPDX-License-Identifier: AGPL-3.0-only
export interface EmbeddedLinkProps {
  readonly bridgeId: string;
  /** The bridge key from the address; it goes into the link and nowhere else. */
  readonly bridgeKey: string;
}
