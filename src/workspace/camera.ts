// Where the camera stands to show a box, clear of what lies over the glass, and how large words are at a scale.
import type { Box } from './layout';
import type { Plan } from './plan';
import type { Camera } from './state';

const MIN_K = 0.08;
export const MAX_K = 4;
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export const clampK = (k: number) => Math.min(MAX_K, Math.max(MIN_K, k));
/** The step the text scale takes at camera scale k: 1 near full size, larger as the drawing shrinks, so words keep a readable size on the glass. */
export const textScale = (k: number) => (k >= 0.86 ? 1 : Math.pow(1.09, Math.ceil(Math.log(0.86 / k) / Math.log(1.09))));

/** Under this height the free canvas is a strip: the drawing then fits its width and is panned, at no less than LEAST_K. */
const STRIP = 260;
const LEAST_K = 0.35;

/** The camera that shows `box` whole inside the free part of the canvas. */
export function fitTo(box: Box, size: { w: number; h: number }, free: Insets, pad = 24, most = 1.25): Camera {
  const w = Math.max(80, size.w - free.left - free.right - 2 * pad);
  const h = Math.max(80, size.h - free.top - free.bottom - 2 * pad);
  const across = w / Math.max(1, box.w);
  const down = h / Math.max(1, box.h);
  const k = clampK(Math.min(across, h < STRIP - 2 * pad ? Math.max(down, LEAST_K) : down, most));
  return { k, x: free.left + pad + (w - box.w * k) / 2 - box.x * k, y: free.top + pad + (h - box.h * k) / 2 - box.y * k };
}

/** The same, clear of the panels that stand over the drawing: moved aside where there is slack, then made smaller. Where
 *  no place clears them all, the first of them is cleared. */
export function fitClear(plan: Plan, box: Box, size: { w: number; h: number }, free: Insets, over: Box[]): Camera {
  const first = fitTo(box, size, free);
  if (!over.length) return first;
  const things: Box[] = [
    ...plan.nodes.map((n) => n.box),
    ...plan.pipes.flatMap((p) => p.points.slice(1).map((q, i) => ({ x: Math.min(q.x, p.points[i].x), y: Math.min(q.y, p.points[i].y), w: Math.abs(q.x - p.points[i].x), h: Math.abs(q.y - p.points[i].y) }))),
  ];
  const pad = 14;
  const clear = (c: Camera) =>
    !things.some((t) => over.some((o) => t.x * c.k + c.x - pad < o.x + o.w && (t.x + t.w) * c.k + c.x + pad > o.x && t.y * c.k + c.y - pad < o.y + o.h && (t.y + t.h) * c.k + c.y + pad > o.y));
  if (clear(first)) return first;
  const steps = [0, -0.25, 0.25, -0.5, 0.5, -0.75, 0.75, -1, 1];
  for (let f = 1; f > 0.55; f *= 0.97) {
    const at = fitTo(box, size, free, 24, first.k * f);
    const sx = Math.max(0, (size.w - free.left - free.right - box.w * at.k) / 2 - pad);
    const sy = Math.max(0, (size.h - free.top - free.bottom - box.h * at.k) / 2 - 4);
    for (const dy of steps) for (const dx of steps) {
      const c = { ...at, x: at.x + dx * sx, y: at.y + dy * sy };
      if (clear(c)) return c;
    }
  }
  return over.length > 1 ? fitClear(plan, box, size, free, over.slice(0, 1)) : first;
}
