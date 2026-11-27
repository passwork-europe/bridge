// SPDX-License-Identifier: AGPL-3.0-only
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { BridgeAppIcon } from '@/components/Icons';

describe('the Bridge tile', () => {
  it('takes every colour from the page tokens, one gradient per tile, so the theme decides how it looks', () => {
    const { container } = render(
      <>
        <BridgeAppIcon size={56} />
        <BridgeAppIcon size={104} />
      </>,
    );
    const tiles = container.querySelectorAll('svg');
    expect(tiles).toHaveLength(2);
    const ids = [...container.querySelectorAll('linearGradient')].map((gradient) => gradient.id);
    expect(new Set(ids).size).toBe(2);
    for (const tile of tiles) {
      const stops = [...tile.querySelectorAll('stop')].map((stop) => (stop as SVGElement).style.stopColor);
      expect(stops).toEqual(['var(--tile-top)', 'var(--tile-mid)', 'var(--tile-bottom)']);
      expect((tile.querySelector('g') as SVGElement).style.stroke).toBe('var(--tile-mark)');
      expect(tile.querySelector('rect')?.getAttribute('fill')).toMatch(/^url\(#.+\)$/);
    }
  });
});
