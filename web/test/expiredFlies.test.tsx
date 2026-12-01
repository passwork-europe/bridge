// SPDX-License-Identifier: AGPL-3.0-only
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ExpiredTitle } from '@/components/ExpiredFlies';
import { staticSpots } from '@/hooks/useFlies';

describe('the flies on an expired bridge', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('are three, hidden from screen readers, and the title still reads as the title', () => {
    render(
      <h2>
        <ExpiredTitle>Bridge expired</ExpiredTitle>
      </h2>,
    );
    expect(screen.getByRole('heading', { name: 'Bridge expired' })).toBeInTheDocument();
    const flies = screen.getAllByTestId('fly');
    expect(flies).toHaveLength(3);
    for (const fly of flies) expect(fly).toHaveAttribute('aria-hidden', 'true');
  });

  it('sit still at three fixed spots under reduced motion: right, left and above the title', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce'), media: query, addEventListener: () => undefined, removeEventListener: () => undefined }));
    // a title 120 px wide (jsdom measures nothing)
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(120);
    const frame = vi.spyOn(window, 'requestAnimationFrame');
    render(<ExpiredTitle>Bridge expired</ExpiredTitle>);
    expect(frame).not.toHaveBeenCalled();
    const [right, left, above] = screen.getAllByTestId('fly').map((fly) => fly.style.transform);
    expect(right).toMatch(/^translate\(80\.40px, -3\.00px\)/);
    expect(left).toMatch(/^translate\(-80\.40px, 1\.00px\)/);
    expect(above).toMatch(/^translate\(18\.00px, -26\.40px\)/);
    expect(staticSpots(0)).toHaveLength(3);
  });

  it('fly with a frame loop that stops on unmount', () => {
    const request = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 7);
    const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);
    const { unmount } = render(<ExpiredTitle>Bridge expired</ExpiredTitle>);
    expect(request).toHaveBeenCalled();
    unmount();
    expect(cancel).toHaveBeenCalledWith(7);
  });
});
