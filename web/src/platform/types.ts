// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What differs between where this client runs. The normal build runs on a website (or in the native shell); the
 * preview build has no server routes, no second tab and its own
 * way to save a file. The rest of the code asks the platform and never looks at which build it is: Vite resolves
 * `@platform` to `browser.ts` or `preview.ts`, as it does `@transport`.
 */
export interface Platform {
  /** The preview: a link cannot be opened in another tab, so the app offers to open it here as the recipient. */
  readonly isPreview: boolean;
  /** How pages are addressed: by path on a server, or through the hash where there are no server routes. */
  readonly router: 'path' | 'hash';
  /** Hands a decrypted file to the viewer. */
  saveFile(filename: string, blob: Blob): Promise<void>;
  /** Whether this page runs inside another page's frame. */
  isFramed(): boolean;
  /** What the native shell left for the page, if there is one (see lib/app.ts); undefined elsewhere. */
  shellNote(): unknown;
  /** The start of every link to share, for a page served from `origin`. */
  linkBase(origin: string): string;
  /** The in-app address of a bridge, with its key where this platform carries it (fragment on a website, query in the preview). */
  bridgePath(bridgeId: string, key?: string): string;
  /** The bridge key from a location's hash and query, or null. */
  keyFromLocation(hash: string, search: string): string | null;
  /**
   * Takes the key out of the address bar and the session history, keeping the path (and the router's state). A page where the
   * address carries the whole route (the preview) leaves it alone.
   */
  hideKeyInAddress(): void;
}
