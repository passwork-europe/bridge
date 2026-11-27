// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';

import { avatarUri, toneOf } from '@/components/Avatar';
import { BODIES, BUILDS, characterSvg, characterUri, FACES, faceOf } from '@/components/characters';

describe('the characters', () => {
  it('draws every face in both colours as a well-formed picture', () => {
    expect(FACES.length).toBe(25);
    expect(BUILDS.length).toBe(FACES.length);
    const parser = new DOMParser();
    for (let face = 0; face < FACES.length; face += 1) {
      for (const tone of ['charcoal', 'blue'] as const) {
        const svg = characterSvg(face, tone);
        const doc = parser.parseFromString(svg, 'image/svg+xml');
        expect(doc.querySelector('parsererror'), `${FACES[face]?.name ?? ''} in ${tone}`).toBeNull();
        expect(svg).toContain(`fill="${BODIES[tone]}"`);
        expect(svg).not.toContain('NaN');
      }
    }
    expect(characterUri(-1, 'blue')).toMatch(/^data:image\/svg\+xml;charset=utf-8,/);
  });

  it('gives both devices the same face for a seed, and the two sides of a chat different colours', () => {
    expect(faceOf('bridge-1:owner')).toBe(faceOf('bridge-1:owner'));
    expect(toneOf('bridge-1:owner')).toBe('charcoal');
    expect(toneOf('bridge-1:guest')).toBe('blue');
    expect(avatarUri('bridge-1:guest')).toContain(encodeURIComponent(BODIES.blue));
    const tones = new Set(Array.from({ length: 20 }, (_, i) => toneOf(`nearby:Device ${String(i)}`)));
    expect(tones).toEqual(new Set(['charcoal', 'blue']));
  });
});
