// Every kind of view the stage can stand on, and where each one's glass opens.
import type { ScaleStop } from '@/lib/scales';
import { INWARD } from './inward';
import { metresOf } from './ladder';
import { OUTWARD } from './outward';
import type { Near, ScaleCam, ScaleViews, ScaleViewSpec } from './types';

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

/** Where the glass stands on arriving at `next` with `span` metres across. Two views of one world keep the camera where it
 *  is. Going wider, the new view opens round the point the closer one grew from; going closer, on the thing itself. */
export function arrive(from: ScaleStop, next: ScaleStop, cam: ScaleCam, way: -1 | 1, glass: { w: number; h: number } | null = null): ScaleCam {
  const home = homeOf(next, glass);
  if (!isMetric(from) || !isMetric(next)) return home;
  if (sameWorld(from, next)) return cam;
  if (way > 0) return { ...home, span: cam.span };
  const f = focusOf(next);
  return !f || cam.span >= home.span ? { ...home, span: Math.max(cam.span, home.span) } : { cx: f.x, cy: f.y, span: cam.span };
}
