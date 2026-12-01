// SPDX-License-Identifier: AGPL-3.0-only
import { appShell } from './app';

/**
 * What a scanned QR code may open. Bridge's own QR code is a share link, `https://host/b/<id>#<key>`; the app opens it
 * on its own server only, so a code made for another server (or any other code) is refused rather than followed.
 */

/** The path and fragment to open in the app for a scanned text, or null when it is not a link of `origin`'s Bridge. */
export function bridgeLinkFrom(scanned: string, origin: string): string | null {
  let url: URL;
  try {
    url = new URL(scanned.trim());
  } catch {
    return null;
  }
  if (url.origin !== origin || url.username !== '' || url.password !== '') return null;
  if (!/^\/b\/[A-Za-z0-9_-]{1,64}$/.test(url.pathname) || url.hash.length < 2) return null;
  return `${url.pathname}${url.hash}`;
}

interface NativeScanner {
  postMessage: (message: unknown) => Promise<unknown>;
}

/** Why a scan gave nothing: the person closed the camera, the camera is not allowed, or there is none to use. */
export type ScanFailure = 'cancelled' | 'denied' | 'unavailable';

/**
 * In the iPhone app the page's own camera access does not work on the `app://` origin, so the shell reads the QR code in
 * a camera sheet (`apps/apple/Bridge/ScanMessages.swift`) and returns its text. Null where there is no shell scanner.
 */
function nativeScanner(): NativeScanner | null {
  if (appShell() === null) return null;
  const webkit = (window as { webkit?: { messageHandlers?: Record<string, NativeScanner | undefined> } }).webkit;
  return webkit?.messageHandlers?.bridgeScan ?? null;
}

/** Opens the camera and resolves with the text of the first QR code; rejects with a `ScanFailure`. */
export async function scanQr(): Promise<string> {
  const scanner = nativeScanner();
  if (scanner === null) throw new Error('unavailable');
  let reply: unknown;
  try {
    reply = await scanner.postMessage({});
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : '';
    throw new Error(reason.includes('cancelled') ? 'cancelled' : reason.includes('denied') ? 'denied' : 'unavailable', { cause });
  }
  if (typeof reply !== 'string' || reply === '' || reply.length > 4096) throw new Error('unavailable');
  return reply;
}
