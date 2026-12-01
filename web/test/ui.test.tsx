// SPDX-License-Identifier: AGPL-3.0-only
import { act, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { buildDots, DOT_FIELD, dotLook, dotMask, dotScale } from '@/components/dotFieldModel';
import { ToastProvider, useToast } from '@/components/Toast';
import { useTheme } from '@/theme/useTheme';

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
  delete document.documentElement.dataset.theme;
  delete document.documentElement.dataset.system;
});

describe('useTheme', () => {
  it('follows the system when matchMedia is unavailable and takes a choice', () => {
    Object.defineProperty(window, 'matchMedia', { value: undefined, configurable: true });
    const { result } = renderHook(() => useTheme());
    expect(result.current.choice).toBe('auto');
    expect(result.current.resolved).toBe('light');
    act(() => {
      result.current.set('light');
    });
    expect(result.current.choice).toBe('light');
    act(() => {
      result.current.set('dark');
    });
    expect(result.current.resolved).toBe('dark');
    act(() => {
      result.current.set('auto');
    });
    expect(result.current.choice).toBe('auto');
    expect(document.documentElement.dataset.system).toBe('light');
  });

  it('reacts to system scheme changes', () => {
    const listeners = new Set<(event: { matches: boolean }) => void>();
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: () => ({
        matches: true,
        addEventListener: (_: string, fn: (event: { matches: boolean }) => void) => listeners.add(fn),
        removeEventListener: (_: string, fn: (event: { matches: boolean }) => void) => listeners.delete(fn),
      }),
    });
    const { result, unmount } = renderHook(() => useTheme());
    expect(result.current.resolved).toBe('dark');
    expect(document.documentElement.dataset.system).toBe('dark');
    act(() => {
      for (const fn of listeners) fn({ matches: false });
    });
    expect(result.current.resolved).toBe('light');
    unmount();
    expect(listeners.size).toBe(0);
  });
});

describe('ToastProvider', () => {
  function Trigger(): React.JSX.Element {
    const toast = useToast();
    return (
      <>
        <button type="button" onClick={() => toast.notify('Copied')}>
          info
        </button>
        <button type="button" onClick={() => toast.error('Failed')}>
          error
        </button>
      </>
    );
  }

  it('shows toasts and removes them after their timeout', () => {
    vi.useFakeTimers();
    render(
      <ToastProvider>
        <Trigger />
      </ToastProvider>,
    );
    act(() => {
      screen.getByText('info').click();
      screen.getByText('error').click();
    });
    expect(screen.getByText('Copied')).toBeInTheDocument();
    expect(screen.getByText('Failed')).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(3300);
    });
    expect(screen.queryByText('Copied')).not.toBeInTheDocument();
    expect(screen.getByText('Failed')).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.queryByText('Failed')).not.toBeInTheDocument();
  });
});

describe('DotField', () => {
  function fakeCanvas(): { arc: ReturnType<typeof vi.fn>; restore: () => void } {
    const arc = vi.fn();
    const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      () => ({ clearRect: vi.fn(), beginPath: vi.fn(), arc, fill: vi.fn(), setTransform: vi.fn(), globalAlpha: 1, fillStyle: '' }) as unknown as CanvasRenderingContext2D,
    );
    return { arc, restore: () => spy.mockRestore() };
  }

  it('paints frames while visible and stops when the tab is hidden', async () => {
    const { DotField } = await import('@/components/DotField');
    const canvas = fakeCanvas();
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }) });
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      window.setTimeout(() => cb(performance.now()), 0);
      return 1;
    });
    const caf = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);
    const { unmount } = render(<DotField />);
    expect(screen.getByTestId('dot-field').tagName).toBe('CANVAS');
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 80));
    });
    expect(canvas.arc).toHaveBeenCalled();
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(caf).toHaveBeenCalled();
    Object.defineProperty(document, 'hidden', { value: false, configurable: true });
    unmount();
    raf.mockRestore();
    caf.mockRestore();
    canvas.restore();
  });

  it('stirs the dots where the mouse moves and where a finger taps, even a little where the field hides them', async () => {
    const { DotField } = await import('@/components/DotField');
    const canvas = fakeCanvas();
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }) });
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      window.setTimeout(() => cb(performance.now()), 0);
      return 1;
    });
    const caf = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);
    const { unmount } = render(<DotField />);
    // the bottom left, where the field shows no dots of its own
    const [cx, cy] = [window.innerWidth * 0.15, window.innerHeight * 0.85];
    const nearCentre = (): number => canvas.arc.mock.calls.filter(([x, y]) => Math.hypot((x as number) - cx, (y as number) - cy) < 120).length;
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    // empty on its own
    expect(nearCentre()).toBe(0);
    const pointer = (type: string, x: number, y: number, pointerType = 'mouse'): void => {
      const event = new MouseEvent(type, { clientX: x, clientY: y });
      Object.defineProperty(event, 'pointerType', { value: pointerType });
      window.dispatchEvent(event);
    };
    act(() => {
      pointer('pointermove', cx, cy);
      pointer('pointermove', cx + 5, cy); // too close to the last one: no new gust
      pointer('pointermove', cx + 200, cy, 'touch'); // a finger dragging leaves none
      pointer('pointerdown', cx, cy, 'touch'); // a tap does
    });
    canvas.arc.mockClear();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 250));
    });
    expect(nearCentre()).toBeGreaterThan(0);
    unmount();
    raf.mockRestore();
    caf.mockRestore();
    canvas.restore();
  });

  it('paints a single static frame when motion is reduced', async () => {
    const { DotField } = await import('@/components/DotField');
    const canvas = fakeCanvas();
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: true, addEventListener: () => undefined, removeEventListener: () => undefined }) });
    const raf = vi.spyOn(window, 'requestAnimationFrame');
    const listen = vi.spyOn(window, 'addEventListener');
    render(<DotField />);
    const width = window.innerWidth;
    const shown = buildDots(DOT_FIELD, 2026, width, window.innerHeight, dotScale(width), dotLook(width), dotMask(width)).filter((d) => d.base * (d.mask ?? 1) >= 0.008);
    expect(canvas.arc).toHaveBeenCalledTimes(shown.length);
    expect(raf).not.toHaveBeenCalled();
    // no ripples either
    expect(listen.mock.calls.map(([type]) => type)).not.toContain('pointermove');
    listen.mockRestore();
    raf.mockRestore();
    canvas.restore();
  });
});

describe('DecryptText', () => {
  it('scrambles then settles into the text, keeping spaces and line breaks', async () => {
    const { scrambleFrame, DecryptText } = await import('@/components/DecryptText');
    const fixed = (): number => 0;
    expect(scrambleFrame('ab cd\nef', 0, fixed)).toBe('AA AA\nAA');
    expect(scrambleFrame('ab cd\nef', 0.5, fixed)).toBe('ab cA\nAA');
    expect(scrambleFrame('ab cd\nef', 1, fixed)).toBe('ab cd\nef');

    Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: true, addEventListener: () => undefined, removeEventListener: () => undefined }) });
    render(<DecryptText text="hunter2" />);
    expect(screen.getByText('hunter2')).toHaveAttribute('data-decrypting', 'false');
  });
});

describe('FlowGuide', () => {
  it('shows a live note with a progress bar under the current step only', async () => {
    const { FlowGuide } = await import('@/components/AppCard');
    render(<FlowGuide flow="secret" progress={1} note={{ text: 'Uploading 45%', fraction: 0.45, label: 'Uploading the encrypted file' }} />);
    const notes = screen.getAllByTestId('step-note');
    expect(notes).toHaveLength(1);
    expect(notes[0]).toHaveTextContent('Uploading 45%');
    expect(screen.getByRole('progressbar', { name: 'Uploading the encrypted file' })).toHaveAttribute('aria-valuenow', '45');
    expect(screen.getAllByTestId('flow-step')[1]).toContainElement(notes[0] ?? null);
  });
});
