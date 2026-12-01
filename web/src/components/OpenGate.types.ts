// SPDX-License-Identifier: AGPL-3.0-only
export interface OpenGateProps {
  /** The person chose to open the bridge: this is the moment a view is spent. */
  readonly onOpen: () => void;
}
