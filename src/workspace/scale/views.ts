// Every kind of view the stage can are based on, and where each one's glass opens.
import type { ScaleStop } from '@/lib/scales';
import { INWARD } from './inward';
import { metresOf } from './ladder';
import { OUTWARD } from './outward';
import type { Near, Part, ScaleCam, ScaleViews, ScaleViewSpec } from './types';

export const VIEWS: ScaleViews = { ...OUTWARD, ...INWARD };

export const specOf = (stop: ScaleStop): ScaleViewSpec => VIEWS[stop.view] ?? {};
/** Drawn to scale: the stop has a size and its view knows how to draw in metres. */
export const isMetric = (stop: ScaleStop): boolean => metresOf(stop) !== null && !!specOf(stop).metric;

/** The glass that shows a stop whole, with a little room round it. */
export const homeOf = (stop: ScaleStop, glass: { w: number; h: number } | null = null): ScaleCam => specOf(stop).home?.(stop, glass) ?? { cx: 0, cy: 0, span: (metresOf(stop) ?? 1) * 1.15 };
/** The point a closer view grows from; null where any place will do. */
export const focusOf = (stop: ScaleStop): { x: number; y: number } | null => {
  const f = specOf(stop).focusFor;
  return f ? f(stop) : { x: 0, y: 0 };
};
/** The nearest place to `from` that a closer view grows from; null where the view has only the one, or any will do. */
export const nearOf = (stop: ScaleStop, from: { x: number; y: number }): Near | null => specOf(stop).nearFor?.(stop, from) ?? null;
/** The set of coordinates a view draws in, where it shares one with others. */
export const worldOf = (stop: ScaleStop): string | null => {
  const w = specOf(stop).world;
  return (typeof w === 'function' ? w(stop) : w) ?? null;
};
export const sameWorld = (a: ScaleStop, b: ScaleStop): boolean => worldOf(a) !== null && worldOf(a) === worldOf(b);

/** Where the glass is based on arriving at `next` with `span` metres across. Two views of one world keep the camera where it
 *  is. Going wider, the new view opens round the point the closer one grew from; going closer, on the thing itself. */
export function arrive(from: ScaleStop, next: ScaleStop, cam: ScaleCam, way: -1 | 1, glass: { w: number; h: number } | null = null): ScaleCam {
  const home = homeOf(next, glass);
  if (!isMetric(from) || !isMetric(next)) return home;
  if (sameWorld(from, next)) return cam;
  if (way > 0) return { ...home, span: cam.span };
  const f = focusOf(next);
  return !f || cam.span >= home.span ? { ...home, span: Math.max(cam.span, home.span) } : { cx: f.x, cy: f.y, span: cam.span };
}

/** The part of the world a camera shows on a clear glass so large. */
export function partOf(cam: ScaleCam, glass: { w: number; h: number } | null): Part {
  const short = glass ? Math.min(glass.w, glass.h) : 1;
  const [a, b] = [(cam.span * (glass ? glass.w / short : 1)) / 2, (cam.span * (glass ? glass.h / short : 1)) / 2];
  return { x0: cam.cx - a, x1: cam.cx + a, y0: cam.cy - b, y1: cam.cy + b };
}
/** Whether something of `next` can be seen there: the reason a hand may go on into it. */
export function inSight(from: ScaleStop, next: ScaleStop, cam: ScaleCam, glass: { w: number; h: number } | null): boolean {
  const part = partOf(cam, glass);
  const own = specOf(next).within;
  if (own) return own(next, part);
  const f = focusOf(from);
  return !f || (f.x > part.x0 && f.x < part.x1 && f.y > part.y0 && f.y < part.y1);
}

/** The camera at another width with one place of the world held where it is on the glass. */
export const zoomed = (cam: ScaleCam, at: { x: number; y: number }, span: number): ScaleCam => {
  const by = span / cam.span;
  return { span, cx: at.x + (cam.cx - at.x) * by, cy: at.y + (cam.cy - at.y) * by };
};
/** The nearest camera to `cam` that still has some of the view on the glass. */
export function kept(cam: ScaleCam, home: ScaleCam, glass: { w: number; h: number } | null): ScaleCam {
  const [here, whole] = [partOf(cam, glass), partOf(home, glass)];
  const hold = (c: number, h: number, a: number, b: number) => {
    const most = a + b - 0.3 * Math.min(a, b);
    return Math.max(h - most, Math.min(h + most, c));
  };
  return { ...cam, cx: hold(cam.cx, home.cx, (here.x1 - here.x0) / 2, (whole.x1 - whole.x0) / 2), cy: hold(cam.cy, home.cy, (here.y1 - here.y0) / 2, (whole.y1 - whole.y0) / 2) };
}
