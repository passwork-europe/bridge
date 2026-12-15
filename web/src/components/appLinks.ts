// SPDX-License-Identifier: AGPL-3.0-only
import { t } from '@/i18n';

/** The App Store pages on the official site. iPhone and iPad share one; the Mac app has its own. */
const STORE_IOS = 'https://bridge.passwork.pro/download-ios';
const STORE_MAC = 'https://bridge.passwork.pro/download-macos';

export type Platform = 'mac' | 'iphone' | 'ipad';
type Device = Platform | 'other';

export interface AppPlatform {
  readonly id: Platform;
  /** The App Store page for this device. */
  readonly href: string;
  /** What the main button says when this is the visitor's device. */
  readonly action: string;
  /** The quiet line under the button. */
  readonly requires: string;
}

/** The apps the main button installs from the App Store. */
const INSTALLABLE: readonly AppPlatform[] = [
  {
    id: 'mac',
    href: STORE_MAC,
    get action(): string {
      return t('appLinks.installStore');
    },
    get requires(): string {
      return t('appLinks.macRequires', { os: '13' });
    },
  },
  {
    id: 'iphone',
    href: STORE_IOS,
    get action(): string {
      return t('appLinks.installStore');
    },
    get requires(): string {
      return t('appLinks.iphoneRequires');
    },
  },
  {
    id: 'ipad',
    href: STORE_IOS,
    get action(): string {
      return t('appLinks.installStore');
    },
    get requires(): string {
      return t('appLinks.ipadRequires');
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

/** The app to install on this device, or null where there is none (Windows, Android, Linux). */
export function platformFor(device: Device): AppPlatform | null {
  return INSTALLABLE.find((platform) => platform.id === device) ?? null;
}

/** The app for the browser this page runs in. */
export function currentPlatform(): AppPlatform | null {
  if (typeof navigator === 'undefined') return null;
  return platformFor(deviceOf(navigator.userAgent, navigator.maxTouchPoints));
}
