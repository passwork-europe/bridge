// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The one place the UI imports a backend from. `@transport` is resolved by
 * Vite: the normal build points it at the HTTP client, the demo build at the
 * artifact-runtime client.
 */
export { transport } from '@transport';
