// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whether this page is Passwork's public instance. The server sets
 * `<meta name="bridge-instance" content="official">` when `BRIDGE_OFFICIAL_INSTANCE=1`.
 * Self-hosted copies leave the meta empty: no Passwork privacy pages. The download buttons go to
 * bridge.passwork.pro on either instance.
 */
export function isOfficialInstance(): boolean {
  if (typeof document === 'undefined') return false;
  const value = document.querySelector('meta[name="bridge-instance"]')?.getAttribute('content')?.trim() ?? '';
  return value === 'official';
}
