// The glass a metric view draws on: metres in, pixels out, in 64-bit numbers all the way to the attribute.
//
// Two rules keep a twenty-metre column and its eleven-millimetre wall in one drawing. Lengths are clipped to the glass
// before they are written, so no attribute carries more figures than a browser's 32-bit numbers hold. Detail comes and
// goes by its size on the glass, at two thresholds a third apart, so a hand resting near one sees no flicker.
import { useRef } from 'react';
import type { Metric } from '../types';

/** Pixels drawn past the glass on every side, so a clipped edge and its line stay out of sight. */
const OVER = 48;

/** The strip under the clear glass where a drawing to scale says how it is drawn, as tall as two lines, in pixels. */
export const STRIP = 40;

export interface Glass {
  w: number;
  h: number;
  /** The clear part: no title or button of the stage's stands over it, so words and marks keep to it. */
  l: number;
  t: number;
  r: number;
  b: number;
  /** Pixels a metre. */
  k: number;
  /** The place of a point `x` metres right of the origin. */
  X: (x: number) => number;
  /** The place of a point `up` metres over the origin; the stage counts its second coordinate down the glass. */
  Y: (up: number) => number;
}

export function glassOf(p: Metric): Glass {
  const c = p.clear;
  return { w: p.size.w, h: p.size.h, l: c.x, t: c.y, r: c.x + c.w, b: c.y + c.h, k: p.px(1), X: (x) => p.at(x, 0)[0], Y: (up) => p.at(0, -up)[1] };
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The part of a pixel interval on the glass, or null when none is. */
export function clip(a: number, b: number, size: number): [number, number] | null {
  const lo = Math.max(Math.min(a, b), -OVER);
  const hi = Math.min(Math.max(a, b), size + OVER);
  return hi > lo ? [lo, hi] : null;
}

export function clipRect(g: Glass, x0: number, x1: number, y0: number, y1: number): Rect | null {
  const x = clip(x0, x1, g.w);
  const y = clip(y0, y1, g.h);
  return x && y ? { x: x[0], y: y[0], w: x[1] - x[0], h: y[1] - y[0] } : null;
}

/** True once `size` reaches `enter`, until it falls a third under it. */
export function useShown(size: number, enter: number): boolean {
  const on = useRef(size >= enter);
  if (on.current ? size < enter / 1.3 : size >= enter) on.current = !on.current;
  return on.current;
}

/**
 * Hatching at 45 degrees through a rectangle on the glass, fixed to the metal it crosses. The lines stand a power of two
 * apart in metres; between two steps the lines halfway fade in, so magnifying never makes the pattern jump.
 */
export function hatch(g: Glass, r: Rect, gap = 11): { main: string; between: string; fade: number } {
  const step = Math.pow(2, Math.ceil(Math.log2(gap / g.k)));
  const s = step * g.k;
  const origin = g.X(0) + g.Y(0);
  const from = r.x + r.y - origin;
  const to = r.x + r.w + r.y + r.h - origin;
  const lines = (first: number, every: number) => {
    let d = '';
    for (let c = Math.ceil((from - first) / every) * every + first; c < to; c += every) {
      // Along the line x + y = c, from the rectangle's lower left to its upper right.
      const sum = c + origin;
      const x0 = Math.max(r.x, sum - (r.y + r.h));
      const x1 = Math.min(r.x + r.w, sum - r.y);
      if (x1 > x0) d += `M${x0.toFixed(2)} ${(sum - x0).toFixed(2)}L${x1.toFixed(2)} ${(sum - x1).toFixed(2)}`;
    }
    return d;
  };
  const fade = Math.min(1, Math.max(0, s / gap - 1));
  return { main: lines(0, s), between: fade > 0.02 ? lines(s / 2, s) : '', fade };
}
