// SPDX-License-Identifier: AGPL-3.0-only
import { act, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useFrameFit } from '@/hooks/useFrameFit';

/** A screen in the pane that scrolls it. jsdom lays nothing out, so each test says how tall the engine makes the screen (`lay`). */
function Screen({ words }: { readonly words: string }): React.JSX.Element {
  const root = useRef<HTMLDivElement>(null);
  useFrameFit(root, 3);
  return (
    <div data-testid="pane" style={{ overflowY: 'auto' }}>
      <div>
        <div ref={root} data-testid="screen">
          <p data-testid="words">{words}</p>
        </div>
      </div>
    </div>
  );
}

/** What the engine answers: the pane's own height, and the height of what is in it at each step given up (0 to 3). */
let layout = { pane: 400, content: [400, 400, 400, 400] };

function lay(pane: number, content: readonly [number, number, number, number]): void {
  layout = { pane, content: [...content] };
}

const mark = (): string | null => screen.getByTestId('screen').getAttribute('data-tight');

/** The engine's callbacks for a box that changes its size, and the boxes they watch. */
let sized: { readonly watch: Element[]; readonly run: () => void }[] = [];

beforeEach(() => {
  lay(400, [400, 400, 400, 400]);
  sized = [];
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function heightOf(this: Element): number {
    return this.getAttribute('data-testid') === 'pane' ? layout.pane : 0;
  });
  vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(function contentOf(this: Element): number {
    if (this.getAttribute('data-testid') !== 'pane') return 0;
    const step = Number(this.querySelector('[data-testid="screen"]')?.getAttribute('data-tight') ?? 0);
    return Math.max(layout.pane, layout.content[step] ?? 0);
  });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      private readonly entry: { watch: Element[]; run: () => void };
      constructor(run: () => void) {
        this.entry = { watch: [], run };
        sized.push(this.entry);
      }
      observe(el: Element): void {
        this.entry.watch.push(el);
      }
      disconnect(): void {
        this.entry.watch.length = 0;
      }
    },
  );
  document.documentElement.setAttribute('data-frame', '');
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute('data-frame');
});

describe('useFrameFit (FRAME-FIT-01): a screen of the framed app gives up what it must to fit its frame', () => {
  it('leaves a screen that fits as it is', () => {
    lay(400, [400, 372, 336, 312]);
    render(<Screen words="short" />);
    expect(mark()).toBeNull();
  });

  it('takes the first step that fits, and no more', () => {
    lay(400, [428, 400, 364, 340]);
    const { unmount } = render(<Screen words="one line more" />);
    expect(mark()).toBe('1');
    unmount();
    lay(400, [467, 439, 403, 379]);
    render(<Screen words="two lines more in each plate" />);
    expect(mark()).toBe('3');
  });

  it('keeps the last step where even that does not fit: the pane scrolls what is left', () => {
    lay(357, [489, 461, 425, 401]);
    render(<Screen words="a phone on its side" />);
    expect(mark()).toBe('3');
  });

  it('leaves a screen off the frame alone, whatever its pane has to scroll', () => {
    document.documentElement.removeAttribute('data-frame');
    lay(400, [467, 439, 403, 379]);
    render(<Screen words="the website, the Mac's window, a phone's screen" />);
    expect(mark()).toBeNull();
  });

  it('is worked out again when the screen’s own content changes, from nothing given up each time', async () => {
    lay(400, [400, 372, 336, 312]);
    render(<Screen words="short" />);
    expect(mark()).toBeNull();
    // the device's name comes after the first draw and takes a line more
    lay(400, [428, 400, 364, 340]);
    await act(async () => {
      screen.getByTestId('words').append(' and a name');
      await Promise.resolve();
    });
    expect(mark()).toBe('1');
    // the "Shared" line comes too, on a line of its own
    lay(400, [456, 428, 392, 368]);
    await act(async () => {
      screen.getByTestId('words').append(document.createElement('a'));
      await Promise.resolve();
    });
    expect(mark()).toBe('2');
    // and goes: what was given up is back
    lay(400, [400, 372, 336, 312]);
    await act(async () => {
      screen.getByTestId('words').lastChild?.remove();
      await Promise.resolve();
    });
    expect(mark()).toBeNull();
  });

  it('is worked out again after every draw: another language has longer words', () => {
    lay(400, [400, 372, 336, 312]);
    const { rerender } = render(<Screen words="What would you like to send?" />);
    expect(mark()).toBeNull();
    lay(400, [439, 411, 375, 351]);
    rerender(<Screen words="Was möchtest du senden?" />);
    expect(mark()).toBe('2');
  });

  it('follows the pane and the window: the device turns, folds, and the frame comes and goes', () => {
    lay(777, [520, 492, 456, 432]);
    render(<Screen words="the inner display standing" />);
    expect(mark()).toBeNull();
    // the pane is the box that is watched, not the screen: the screen's own height changes with every step
    expect(sized).toHaveLength(1);
    expect(sized[0]?.watch).toEqual([screen.getByTestId('pane')]);
    // folded and turned on its side: the pane is 422 pt tall
    lay(422, [489, 461, 425, 401]);
    act(() => {
      sized[0]?.run();
    });
    expect(mark()).toBe('3');
    // turned back
    lay(777, [520, 492, 456, 432]);
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(mark()).toBeNull();
    // on its side again, and the window is made a phone's: no frame, nothing given up
    lay(422, [489, 461, 425, 401]);
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(mark()).toBe('3');
    document.documentElement.removeAttribute('data-frame');
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(mark()).toBeNull();
  });

  it('stops when the screen is gone: nothing listens, nothing is watched', () => {
    const off = vi.spyOn(window, 'removeEventListener');
    lay(400, [428, 400, 364, 340]);
    const { unmount } = render(<Screen words="one line more" />);
    expect(mark()).toBe('1');
    unmount();
    expect(off.mock.calls.some(([name]) => name === 'resize')).toBe(true);
    expect(sized[0]?.watch).toEqual([]);
  });

  it('works where the engine has no observers and no fonts to wait for', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    vi.stubGlobal('MutationObserver', undefined);
    lay(400, [428, 400, 364, 340]);
    render(<Screen words="one line more" />);
    expect(mark()).toBe('1');
  });
});
