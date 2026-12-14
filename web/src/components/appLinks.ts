// SPDX-License-Identifier: AGPL-3.0-only
import { t } from '@/i18n';

/**
 * Where the download window sends a person. The addresses live on the official site and redirect from there;
 * this page does not choose the file or the store, on Passwork's instance or on a self-hosted copy.
 */
export const MAC_DOWNLOAD_URL = 'https://bridge.passwork.pro/download-macos';
export const IOS_DOWNLOAD_URL = 'https://bridge.passwork.pro/download-ios';

/** The Mac app. `requires` is the line under the name, not the address the button opens. */
export const MAC_DIRECT = {
  href: MAC_DOWNLOAD_URL,
  /** Read when the window renders, so it follows the language. `os` is the deployment target, macOS 13. */
  requires(os = '13'): string {
    return t('appLinks.macRequires', { os });
  },
};

/** The iPhone and iPad apps. The button opens `IOS_DOWNLOAD_URL`. */
export const IOS_APP = {
  href: IOS_DOWNLOAD_URL,
  get name(): string {
    return t('appLinks.iosName');
  },
  get requires(): string {
    return t('appLinks.iosRequires');
  },
};

export type Platform = 'mac' | 'iphone' | 'ipad';
type Device = Platform | 'other';

export interface AppPlatform {
  readonly id: Platform;
  /** What the main button says when this is the visitor's device. */
  readonly action: string;
}

/** The apps the main button downloads: only the Mac app. */
const DOWNLOADABLE: readonly AppPlatform[] = [
  {
    id: 'mac',
    get action(): string {
      return t('appLinks.downloadMac');
    },
  },
];

/** The visitor's device, from what the browser says about itself. iPadOS calls itself a Mac, with a touch screen. */
export function deviceOf(userAgent: string, maxTouchPoints: number): Device {
  if (/iPhone|iPod/.test(userAgent)) return 'iphone';
  if (userAgent.includes('iPad') || (userAgent.includes('Macintosh') && maxTouchPoints > 1)) return 'ipad';
  if (userAgent.includes('Macintosh')) return 'mac';
  return 'other';
}

/** The app to download on this device, or null where there is none to download (Windows, Android, Linux, iPhone, iPad). */
export function platformFor(device: Device): AppPlatform | null {
  return DOWNLOADABLE.find((platform) => platform.id === device) ?? null;
}

/** The app for the browser this page runs in. */
export function currentPlatform(): AppPlatform | null {
  if (typeof navigator === 'undefined') return null;
  return platformFor(deviceOf(navigator.userAgent, navigator.maxTouchPoints));
}
