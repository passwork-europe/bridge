// SPDX-License-Identifier: AGPL-3.0-only
import '@testing-library/jest-dom/vitest';
import { webcrypto } from 'node:crypto';

if (globalThis.crypto.subtle === undefined) {
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto });
}

// Unit tests cover Passwork's public instance; the server sets the same meta when BRIDGE_OFFICIAL_INSTANCE=1.
{
  const meta = document.createElement('meta');
  meta.setAttribute('name', 'bridge-instance');
  meta.setAttribute('content', 'official');
  document.head.append(meta);
}

// jsdom has no canvas; a small fake 2D context keeps the dot field quiet and testable.
const fakeContext = (): Partial<CanvasRenderingContext2D> => ({
  clearRect: () => undefined,
  beginPath: () => undefined,
  arc: () => undefined,
  fill: () => undefined,
  setTransform: () => undefined,
  globalAlpha: 1,
  fillStyle: '',
});
Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
  configurable: true,
  value: function getContext(this: HTMLCanvasElement, kind: string): unknown {
    return kind === '2d' ? fakeContext() : null;
  },
});

// jsdom does not lay anything out, so it has no scrollIntoView (the branded Select uses it to keep the active choice in view)
Element.prototype.scrollIntoView = () => undefined;
