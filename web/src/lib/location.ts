// SPDX-License-Identifier: AGPL-3.0-only
import { appShell } from './app';

/**
 * A place shared in a chat. It travels as an ordinary text message holding an RFC 5870 `geo:` address, so it is sealed like
 * any text (docs/specs/secret-chat.md) and an older client simply shows the address. No map provider is contacted until the
 * person who received it presses the button that opens the map.
 */
export interface Place {
  readonly latitude: number;
  readonly longitude: number;
  /** Radius of uncertainty in metres, when the device told. */
  readonly accuracy: number | null;
}

export type MapProvider = 'google' | 'yandex';

const GEO = /^geo:(-?\d{1,2}(?:\.\d{1,6})?),(-?\d{1,3}(?:\.\d{1,6})?)(?:;u=(\d{1,6}))?$/;

/** The text that carries a place: six decimals are about 10 cm, more would only pretend to be exact. */
export function placeToText(place: Place): string {
  const base = `geo:${place.latitude.toFixed(6)},${place.longitude.toFixed(6)}`;
  return place.accuracy === null ? base : `${base};u=${String(Math.max(1, Math.round(place.accuracy)))}`;
}

/** The place a whole message text stands for, or null when it is anything else (or out of range). */
export function parsePlace(text: string): Place | null {
  const match = GEO.exec(text.trim());
  if (!match) return null;
  const latitude = Number(match[1]);
  const longitude = Number(match[2]);
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  return { latitude, longitude, accuracy: match[3] === undefined ? null : Number(match[3]) };
}

const MAX_COORDINATES_CHARS = 80;
const NUMBER = String.raw`[+-]?\d{1,3}(?:[.,]\d+)?`;
const COORDINATES = new RegExp(String.raw`^\s*(${NUMBER})\s*°?\s*([NSns])?\s*[,;\s]\s*(${NUMBER})\s*°?\s*([EWew])?\s*$`);

/**
 * A place typed or pasted as one line: `51.5007, -0.1246`, `51.5007 -0.1246`, `51.5007° N, 0.1246° W`. Latitude first, as
 * every map shows it; N, S, E, W flip the sign. Null when it is not two numbers in range.
 */
export function parseCoordinates(input: string): Place | null {
  // two numbers never need more; a long run of spaces would make the pattern below try every way to split it
  if (input.length > MAX_COORDINATES_CHARS) return null;
  const match = COORDINATES.exec(input.replace(/\u00a0/g, ' '));
  if (!match) return null;
  // a decimal comma is only read when a space or semicolon separates the numbers (`51,5 -0,12`), never `51,5,-0,12`
  const num = (text: string | undefined): number => Number((text ?? '').replace(',', '.'));
  let latitude = num(match[1]);
  let longitude = num(match[3]);
  if (match[2]?.toUpperCase() === 'S') latitude = -latitude;
  if (match[4]?.toUpperCase() === 'W') longitude = -longitude;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  return { latitude: Number(latitude.toFixed(6)), longitude: Number(longitude.toFixed(6)), accuracy: null };
}

/** The map this build opens: Google on the website and in the public apps, Yandex in the build made with VITE_MAP_PROVIDER=yandex. */
export function mapProvider(): MapProvider {
  return import.meta.env.VITE_MAP_PROVIDER === 'yandex' ? 'yandex' : 'google';
}

/** The address that opens `place` on the build's map. Yandex wants longitude first. */
export function mapUrl(place: Place, provider: MapProvider = mapProvider()): string {
  const lat = place.latitude.toFixed(6);
  const lon = place.longitude.toFixed(6);
  return provider === 'yandex' ? `https://yandex.com/maps/?pt=${lon},${lat}&z=16&l=map` : `https://www.google.com/maps/search/?api=1&query=${lat},${lon}`;
}

/**
 * The address of the map shown inside the card, loaded only after the person presses Show map. Both are the providers' public
 * embeds; the server's `frame-src` allows only their hosts.
 */
export const MIN_ZOOM = 3;
export const MAX_ZOOM = 19;
export const DEFAULT_ZOOM = 16;

export function embedUrl(place: Place, provider: MapProvider = mapProvider(), zoom: number = DEFAULT_ZOOM): string {
  const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(zoom)));
  const lat = place.latitude.toFixed(6);
  const lon = place.longitude.toFixed(6);
  return provider === 'yandex' ? `https://yandex.com/map-widget/v1/?ll=${lon},${lat}&z=${String(z)}&pt=${lon},${lat},pm2rdm` : `https://www.google.com/maps?q=${lat},${lon}&z=${String(z)}&output=embed`;
}

interface NativeHandler {
  postMessage: (message: unknown) => Promise<unknown>;
}

/** In the apps the page's own geolocation does not work on the `app://` origin: the shell reads the position (LocationMessages.swift). */
function nativeHandler(): NativeHandler | null {
  if (appShell() === null) return null;
  const webkit = (window as { webkit?: { messageHandlers?: Record<string, NativeHandler | undefined> } }).webkit;
  return webkit?.messageHandlers?.bridgeLocation ?? null;
}

async function nativePlace(handler: NativeHandler): Promise<Place> {
  let reply: unknown;
  try {
    reply = await handler.postMessage({});
  } catch (cause) {
    throw new Error(cause instanceof Error && cause.message.includes('denied') ? 'denied' : 'unavailable', { cause });
  }
  const { latitude, longitude, accuracy } = (reply ?? {}) as Record<string, unknown>;
  if (typeof latitude !== 'number' || typeof longitude !== 'number' || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) throw new Error('unavailable');
  return { latitude, longitude, accuracy: typeof accuracy === 'number' && accuracy >= 0 ? accuracy : null };
}

/** Where the device is now. Rejects with the reason: `denied`, or `unavailable` (no position, timed out). */
export function currentPlace(): Promise<Place> {
  const native = nativeHandler();
  if (native !== null) return nativePlace(native);
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('unavailable'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => {
        resolve({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: Number.isFinite(p.coords.accuracy) ? p.coords.accuracy : null });
      },
      (e) => {
        reject(new Error(e.code === e.PERMISSION_DENIED ? 'denied' : 'unavailable'));
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  });
}

/** Coordinates for people: four decimals (about 11 m) are enough to read and to compare. */
export function formatPlace(place: Place): string {
  return `${place.latitude.toFixed(5)}, ${place.longitude.toFixed(5)}`;
}
