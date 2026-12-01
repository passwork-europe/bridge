// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it, vi } from 'vitest';

import {
  BREATH_DEPTH,
  BREATH_PERIOD,
  buildDots,
  DOT_FIELD,
  DOT_SIZE,
  dotLook,
  dotMask,
  dotOpacity,
  dotScale,
  maskWeight,
  PAGE_LOOK,
  PAGE_MASK,
  paintDots,
  PERIOD_MAX,
  PERIOD_MIN,
  PHONE_LOOK,
  PHONE_MASK,
  dotRadiusScale,
  GUST_GLOW,
  GUST_LIFE,
  GUST_RISE,
  GUST_RADIUS,
  gustGlow,
  seededRandom,
  TWINKLE_DEPTH,
  WAVE_LENGTH,
  WAVE_PERIOD,
} from '@/components/dotFieldModel';

describe('dot field', () => {
  it('carries the 67 × 38 grid of the design', () => {
    expect(DOT_FIELD.width).toBe(1195);
    expect(DOT_FIELD.height).toBe(672);
    expect(DOT_FIELD.opacity).toHaveLength(38);
    for (const row of DOT_FIELD.opacity) {
      expect(row).toHaveLength(67);
      for (const value of row) {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(1);
      }
    }
  });

  it('builds one dot per visible circle of the design, deterministically', () => {
    const dots = buildDots();
    expect(dots).toHaveLength(DOT_FIELD.opacity.flat().filter((v) => v > 0).length);
    expect(buildDots()).toEqual(dots);
    expect(buildDots(DOT_FIELD, 1)).not.toEqual(dots);
    expect(Math.min(...dots.map((d) => d.x))).toBeCloseTo(DOT_FIELD.x0, 3);
    expect(Math.min(...dots.map((d) => d.y))).toBeCloseTo(DOT_FIELD.y0, 3);
    expect(Math.max(...dots.map((d) => d.x))).toBeCloseTo(DOT_FIELD.x0 + 66 * DOT_FIELD.pitch, 3);
  });

  it('covers the whole page, anchored top-right with the design opacities', () => {
    const page = buildDots(DOT_FIELD, 2026, 1920, 1080);
    const xs = page.map((d) => d.x);
    const ys = page.map((d) => d.y);
    expect(Math.min(...xs)).toBeLessThan(DOT_FIELD.pitch);
    expect(Math.max(...xs)).toBeGreaterThan(1920 - DOT_FIELD.pitch);
    expect(Math.max(...ys)).toBeGreaterThan(1080 - DOT_FIELD.pitch);
    // the top-right dot is the design's top-right dot
    const topRight = page.reduce((best, d) => (d.y < best.y || (d.y === best.y && d.x > best.x) ? d : best));
    expect(topRight.base).toBeCloseTo(DOT_FIELD.opacity[0]?.[66] ?? 0, 6);
    expect(page.every((d) => d.base > 0 && d.base <= 1)).toBe(true);
  });

  it('shows a lighter scattering on the page: under two thirds of the dots, paler and 3 % smaller', () => {
    const full = buildDots(DOT_FIELD, 2026, 1440, 900);
    const light = buildDots(DOT_FIELD, 2026, 1440, 900, 1, PAGE_LOOK);
    expect(light.length / full.length).toBeGreaterThan(PAGE_LOOK.density - 0.05);
    expect(light.length / full.length).toBeLessThan(PAGE_LOOK.density + 0.05);
    const byPlace = new Map(full.map((d) => [`${String(d.x)}:${String(d.y)}`, d.base]));
    for (const dot of light) expect(dot.base).toBeCloseTo((byPlace.get(`${String(dot.x)}:${String(dot.y)}`) ?? 0) * PAGE_LOOK.strength, 9);
    expect(buildDots(DOT_FIELD, 2026, 1440, 900, 1, PAGE_LOOK)).toEqual(buildDots(DOT_FIELD, 2026, 1440, 900, 1, PAGE_LOOK));
    expect(DOT_SIZE).toBe(1.09);
  });

  it('gives phones more and stronger dots, led by the wave', () => {
    expect(dotLook(393)).toBe(PHONE_LOOK);
    expect(dotLook(820)).toBe(PAGE_LOOK);
    expect(PHONE_LOOK.density).toBeGreaterThan(PAGE_LOOK.density);
    expect(PHONE_LOOK.strength).toBeGreaterThan(PAGE_LOOK.strength);
    expect(PHONE_LOOK.wave).toBeGreaterThan(PHONE_LOOK.twinkle);
  });

  it('rolls a slow wave out from the top-right corner', () => {
    const pitch = DOT_FIELD.pitch * 0.6;
    const dots = buildDots(DOT_FIELD, 2026, 393, 852, 0.6, { density: 1 });
    // ripple grows with the distance from the corner: one wave per WAVE_LENGTH grid steps
    const corner = dots.reduce((best, d) => (d.ripple < best.ripple ? d : best));
    const far = dots.reduce((best, d) => (d.ripple > best.ripple ? d : best));
    expect(corner.x).toBeGreaterThan(393 - 2 * pitch);
    expect(corner.y).toBeLessThan(2 * pitch);
    expect(far.ripple).toBeCloseTo((2 * Math.PI * Math.hypot(393 - far.x, far.y)) / (WAVE_LENGTH * pitch), 9);
    // with the twinkle off, a dot follows the wave: brightest when the crest passes, a period later it is back
    const dot = { x: 0, y: 0, base: 0.5, phase: 0, period: 4, ripple: Math.PI / 2 };
    const motion = { twinkle: 0, wave: 0.75 };
    const crest = (WAVE_PERIOD * (Math.PI / 2 + Math.PI / 2)) / (2 * Math.PI); // sin(τt/P − ripple) = 1
    const samples = Array.from({ length: 61 }, (_, i) => dotOpacity(dot, (i / 60) * WAVE_PERIOD, motion));
    expect(Math.max(...samples) / Math.min(...samples)).toBeGreaterThan(5);
    expect(dotOpacity(dot, crest, { twinkle: 0, wave: 0.75 })).toBeGreaterThan(dotOpacity(dot, crest + WAVE_PERIOD / 2, motion));
    // the wave (8 s) and the breath (9 s) both repeat after 72 s
    expect(dotOpacity(dot, 1, motion)).toBeCloseTo(dotOpacity(dot, 1 + 72, motion), 9);
  });

  it('draws smaller dots on smaller screens', () => {
    expect(dotScale(1440)).toBe(0.86);
    expect(dotScale(820)).toBe(0.7);
    expect(dotScale(393)).toBe(0.56);
    const small = buildDots(DOT_FIELD, 2026, 393, 852, 0.44);
    const ys = [...new Set(small.map((d) => d.y))].sort((a, b) => a - b);
    expect((ys[1] ?? 0) - (ys[0] ?? 0)).toBeCloseTo(DOT_FIELD.pitch * 0.44, 3);
  });

  it('keeps every opacity within 0–1 and around the design value', () => {
    const dot = { x: 0, y: 0, base: 0.6, phase: 0, period: 4, ripple: 0 };
    const values = Array.from({ length: 400 }, (_, i) => dotOpacity(dot, i / 10));
    const max = Math.max(...values);
    const min = Math.min(...values);
    expect(max).toBeLessThanOrEqual(1);
    expect(min).toBeGreaterThanOrEqual(0);
    expect(max).toBeGreaterThan(0.6);
    expect(min).toBeLessThan(0.6);
    expect(min).toBeGreaterThanOrEqual(0.6 * (1 - TWINKLE_DEPTH) * (1 - BREATH_DEPTH) - 1e-9);
    expect(dotOpacity({ ...dot, base: 1 }, 1)).toBeLessThanOrEqual(1);
  });

  it('is a stable pseudo-random sequence in [0, 1)', () => {
    const a = seededRandom(7);
    const b = seededRandom(7);
    const values = Array.from({ length: 100 }, () => a());
    expect(values.every((v) => v >= 0 && v < 1)).toBe(true);
    expect(Array.from({ length: 100 }, () => b())).toEqual(values);
  });

  it('paints every dot with its own alpha', () => {
    const ctx = {
      clearRect: vi.fn(),
      beginPath: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
      globalAlpha: 1,
      fillStyle: '',
    } as unknown as CanvasRenderingContext2D;
    const dots = buildDots().slice(0, 5);
    paintDots(ctx, dots, { radius: DOT_FIELD.radius, color: '#a6c1f0', seconds: null });
    expect(ctx.fillStyle).toBe('#a6c1f0');
    expect(ctx.arc).toHaveBeenCalledTimes(5);
    expect(ctx.arc).toHaveBeenCalledWith(dots[0]?.x, dots[0]?.y, DOT_FIELD.radius, 0, Math.PI * 2);
    expect(ctx.globalAlpha).toBe(1);
  });

  it('shimmers slowly: each dot takes 2.2–5.6 s, the wave 8 s, the breath 9 s', () => {
    expect([PERIOD_MIN, PERIOD_MAX, WAVE_PERIOD, BREATH_PERIOD]).toEqual([2.2, 5.6, 8, 9]);
    const periods = buildDots(DOT_FIELD, 2026, 1440, 900, 1, PAGE_LOOK).map((d) => d.period);
    expect(Math.min(...periods)).toBeGreaterThanOrEqual(PERIOD_MIN);
    expect(Math.max(...periods)).toBeLessThanOrEqual(PERIOD_MAX);
  });

  it('keeps the dots to one wide field from the top right, none at the bottom left', () => {
    expect(dotMask(1440)).toBe(PAGE_MASK);
    expect(dotMask(393)).toBe(PHONE_MASK);
    const [w, h] = [1440, 900];
    expect(maskWeight(w, 0, w, h, PAGE_MASK)).toBeCloseTo(1, 6);
    expect(maskWeight(0, h, w, h, PAGE_MASK)).toBe(0);
    expect(maskWeight(0.1 * w, 0.8 * h, w, h, PAGE_MASK)).toBe(0);
    // it reaches far to the left along the top, fading out before the edge
    expect(maskWeight(0.3 * w, 0, w, h, PAGE_MASK)).toBeGreaterThan(0.1);
    expect(maskWeight(0.05 * w, 0, w, h, PAGE_MASK)).toBe(0);
    // between the stops the weight runs straight from one to the next
    const spot = PAGE_MASK[0];
    if (!spot) throw new Error('no spot');
    expect(maskWeight(w - 0.2 * spot.rx * w, 0, w, h, [spot])).toBeCloseTo((1 + 0.65) / 2, 6);
    // overlapping spots add up like stacked masks and never pass 1
    expect(maskWeight(0, 0, 100, 100, [{ cx: 0, cy: 0, rx: 1, ry: 1, stops: [[0, 0.5], [1, 0]] }, { cx: 0, cy: 0, rx: 1, ry: 1, stops: [[0, 0.5], [1, 0]] }])).toBeCloseTo(0.75, 6);
    const dots = buildDots(DOT_FIELD, 2026, w, h, 1, PAGE_LOOK, PAGE_MASK);
    expect(dots.every((d) => d.mask !== undefined && d.mask >= 0 && d.mask <= 1)).toBe(true);
    const shown = dots.filter((d) => (d.mask ?? 0) > 0.3);
    expect(shown.some((d) => d.x > w * 0.7 && d.y < h * 0.3)).toBe(true);
    expect(shown.some((d) => d.x < w * 0.3 && d.y > h * 0.6)).toBe(false);
    expect(shown.some((d) => d.x < w * 0.45 && d.y < h * 0.1)).toBe(true);
    // the mask dims the dot, the motion stays the same
    const dot = { x: 0, y: 0, base: 0.3, phase: 0, period: 4, ripple: 0 };
    expect(dotOpacity(dot, 1)).toBeLessThan(1);
    expect(dotOpacity({ ...dot, mask: 0.5 }, 1)).toBeCloseTo(dotOpacity(dot, 1) / 2, 9);
  });

  it('lights the dots a little where the pointer passes and lets them fade back, without moving them', () => {
    const gusts = [{ x: 500, y: 400, start: 1 }];
    // right under the pointer it comes up softly: nothing at once, the full touch of light after GUST_RISE
    expect(gustGlow({ x: 500, y: 400 }, gusts, 1)).toBe(0);
    expect(gustGlow({ x: 500, y: 400 }, gusts, 1 + GUST_RISE / 3)).toBeGreaterThan(0);
    expect(gustGlow({ x: 500, y: 400 }, gusts, 1 + GUST_RISE / 3)).toBeLessThan(GUST_GLOW / 2);
    expect(gustGlow({ x: 500, y: 400 }, gusts, 1 + GUST_RISE)).toBeCloseTo(GUST_GLOW, 9);
    expect(GUST_GLOW).toBeLessThan(0.3);
    // a little to the side, a little less
    const beside = gustGlow({ x: 500, y: 450 }, gusts, 1.2);
    expect(beside).toBeGreaterThan(0);
    expect(beside).toBeLessThan(GUST_GLOW);
    // far away, before it starts and once it has faded there is nothing
    expect(gustGlow({ x: 500 + GUST_RADIUS * 4, y: 400 }, gusts, 1.1)).toBe(0);
    expect(gustGlow({ x: 500, y: 400 }, gusts, 0.5)).toBe(0);
    expect(gustGlow({ x: 500, y: 400 }, gusts, 1 + GUST_LIFE + 0.01)).toBe(0);
    expect(gustGlow({ x: 500, y: 400 }, [], 1)).toBe(0);
    // it fades over time
    expect(gustGlow({ x: 500, y: 400 }, gusts, 1 + GUST_RISE + (GUST_LIFE - GUST_RISE) / 2)).toBeLessThan(GUST_GLOW / 2);
    // on phones the reach is smaller
    expect(gustGlow({ x: 500 + GUST_RADIUS * 0.6, y: 400 }, gusts, 1 + GUST_RISE, 0.6)).toBeCloseTo(gustGlow({ x: 500 + GUST_RADIUS, y: 400 }, gusts, 1 + GUST_RISE), 9);
    // the pointer lights the dots everywhere, down to the bottom: where the mask hides them nearly as much as in the field
    const hidden = { x: 0, y: 0, base: 0.6, phase: 0, period: 4, ripple: 0, mask: 0 };
    expect(dotOpacity(hidden, 1)).toBe(0);
    const lit = dotOpacity(hidden, 1, undefined, GUST_GLOW);
    expect(lit).toBeGreaterThan(0.08);
    expect(lit).toBeLessThan(dotOpacity({ ...hidden, mask: 1 }, 1, { twinkle: 0, wave: 0 }, GUST_GLOW));
    expect(dotOpacity({ ...hidden, base: 1, mask: 1 }, 1, undefined, 1)).toBeLessThanOrEqual(1);
  });

  it('gives a window the phone’s dots up to 599 px, where the phone’s layout ends, and the page’s from 600 px', () => {
    // one threshold with the style sheets (max-width: 599px): the dots follow the layout
    expect(dotLook(599)).toBe(PHONE_LOOK);
    expect(dotLook(600)).toBe(PAGE_LOOK);
    expect(dotMask(599)).toBe(PHONE_MASK);
    expect(dotMask(600)).toBe(PAGE_MASK);
    expect(dotScale(599)).toBe(0.56);
    expect(dotScale(600)).toBe(0.7);
    expect(dotRadiusScale(599)).toBe(0.62);
    expect(dotRadiusScale(600)).toBe(0.7);
  });

  it('keeps the dots on phones in the desktop proportion to their grid: faint and calm, but dots, not dust', () => {
    expect(dotRadiusScale(1440)).toBe(0.86);
    expect(dotRadiusScale(820)).toBe(0.7);
    expect(dotRadiusScale(393)).toBe(0.62);
    const ratio = (width: number): number => dotRadiusScale(width) / dotScale(width);
    expect(ratio(393)).toBeGreaterThan(1);
    expect(ratio(393)).toBeLessThan(1.2);
    expect(PHONE_LOOK.strength).toBeLessThan(0.6);
    expect(PHONE_LOOK.wave).toBeLessThan(0.4);
    expect(PAGE_LOOK.strength).toBeLessThan(0.6);
  });

  it('paints only the dots that show, lit where the pointer passes, never moved', () => {
    const arc = vi.fn();
    const ctx = { clearRect: vi.fn(), beginPath: vi.fn(), arc, fill: vi.fn(), globalAlpha: 1, fillStyle: '' } as unknown as CanvasRenderingContext2D;
    const calm = { phase: 0, period: 4, ripple: 0 };
    const dots = [
      { ...calm, x: 100, y: 0, base: 0.6, mask: 1 },
      { ...calm, x: 300, y: 0, base: 0.6, mask: 0 },
    ];
    paintDots(ctx, dots, { radius: 3, color: '#a6c1f0', seconds: 1, width: 400, height: 100 });
    expect(arc).toHaveBeenCalledTimes(1);
    arc.mockClear();
    const gusts = [{ x: 290, y: 0, start: 1 }];
    paintDots(ctx, dots, { radius: 3, color: '#a6c1f0', seconds: 1 + GUST_RISE, width: 400, height: 100, gusts });
    expect(arc).toHaveBeenCalledTimes(2);
    const lit = arc.mock.calls[1] as [number, number];
    expect(lit[0]).toBe(300);
    expect(lit[1]).toBe(0);
  });
});
