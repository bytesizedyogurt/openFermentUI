// Where the camera stands to show a box, clear of what lies over the glass, and how large words are at a scale.
import type { Box } from './layout';
import type { Plan } from './plan';
import type { Camera } from './state';
import { endWidth, LEADING, MONO, READING } from './text';

const MIN_K = 0.08;
export const MAX_K = 4;
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export const clampK = (k: number) => Math.min(MAX_K, Math.max(MIN_K, k));
/** The step the text scale takes at camera scale k: 1 near full size, larger as the drawing shrinks, so words keep a
 *  readable size on the glass. `full` is the least part of their own size they keep: 0.86 over a plant, whose layout
 *  leaves them room for that, and the whole of it over a loop. */
export const textScale = (k: number, full: number) => (k >= full ? 1 : Math.pow(1.09, Math.ceil(Math.log(full / k) / Math.log(1.09))));
export const wordsKeep = (plan: Plan) => (plan.loop ? 1 : 0.86);

/** Whether a plant with every unit open is so far off that words would cover it: a tag then shows for what is pointed at, selected or lit, and areas carry the names. */
export const tooFar = (plan: Plan, scale: number) => plan.frames.length > 0 && Math.min(scale, plan.words) > 2.9;

/** Under this height the free canvas is a strip: the drawing then fits its width and is panned, at no less than LEAST_K. */
const STRIP = 260;
const LEAST_K = 0.35;

/** The free part of a canvas on its own glass: what the title, the drawers, the side panel and the tools leave. */
export const freeBox = (size: { w: number; h: number }, free: Insets): Box => ({ x: free.left, y: free.top, w: size.w - free.left - free.right, h: size.h - free.top - free.bottom });

/** The free part as the canvas last measured it (useCamera.ts); null while no canvas is up. */
let room: Box | null = null;
export const roomIs = (box: Box | null) => {
  room = box;
};
/** The part of the drawing a camera shows there, in the drawing's own coordinates: what a pin keeps beside the camera. */
export const inSight = (c: Camera): Box | null => room && { x: (room.x - c.x) / c.k, y: (room.y - c.y) / c.k, w: room.w / c.k, h: room.h / c.k };

const onGlass = (b: Box, c: Camera): Box => ({ x: b.x * c.k + c.x, y: b.y * c.k + c.y, w: b.w * c.k, h: b.h * c.k });

/** Whether this is the free canvas a camera was kept in: the part it showed fills it again, to the pixel. */
export function sameRoom(c: Camera, part: Box, size: { w: number; h: number }, free: Insets): boolean {
  const [was, now] = [onGlass(part, c), freeBox(size, free)];
  return (['x', 'y', 'w', 'h'] as const).every((d) => Math.abs(was[d] - now[d]) <= 1);
}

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
    ...plan.nodes.filter((n) => !n.lines || n.kind !== 'end').map((n) => n.box),
    ...plan.pipes.flatMap((p) => p.points.slice(1).map((q, i) => ({ x: Math.min(q.x, p.points[i].x), y: Math.min(q.y, p.points[i].y), w: Math.abs(q.x - p.points[i].x), h: Math.abs(q.y - p.points[i].y) }))),
  ];
  const pad = 14;
  // A stream's name grows as the drawing shrinks, and a lens writes a reading under it.
  const names = (c: Camera): Box[] => {
    const s = Math.min(textScale(c.k, wordsKeep(plan)), plan.words);
    if (tooFar(plan, s)) return [];
    return plan.nodes.flatMap((n) => {
      if (n.kind !== 'end' || !n.lines) return [];
      const w = Math.max(endWidth(n.lines, s), READING * MONO * s + 14);
      const top = (n.at ?? n.box.y + n.box.h / 2) - (n.lines.length * LEADING * s) / 2;
      return [{ x: n.side === 'in' ? n.box.x + n.box.w - w : n.box.x, y: top, w, h: (n.lines.length + 1) * LEADING * s }];
    });
  };
  const clear = (c: Camera) =>
    ![...things, ...names(c)].some((t) => over.some((o) => t.x * c.k + c.x - pad < o.x + o.w && (t.x + t.w) * c.k + c.x + pad > o.x && t.y * c.k + c.y - pad < o.y + o.h && (t.y + t.h) * c.k + c.y + pad > o.y));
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

/** The least move of a camera that brings `box` into the free canvas, clear of what stands `over` it there. Where nothing
 *  clears it, it comes into the free canvas alone; one too large for the room stands across its middle. */
export function leastClear(c: Camera, box: Box, size: { w: number; h: number }, free: Insets, over: (c: Camera) => Box[], pad = 14): Camera {
  const at = onGlass(box, c);
  const all = freeBox(size, free);
  const meets = (a: Box, b: Box, gap: number) => a.x < b.x + b.w + gap && a.x + a.w + gap > b.x && a.y < b.y + b.h + gap && a.y + a.h + gap > b.y;
  // The places it may take along one side: the nearest in the room, and beside each thing in the way.
  const places = (x: 'x' | 'y', w: 'w' | 'h') => {
    const [from, to] = [all[x] + pad, all[x] + all[w] - pad - at[w]];
    if (to < from) return [(from + to) / 2];
    return [Math.min(to, Math.max(from, at[x])), ...over(c).flatMap((o) => [o[x] - pad - at[w], o[x] + o[w] + pad]).filter((v) => v >= from && v <= to)];
  };
  const moves = places('x', 'w').flatMap((x) => places('y', 'h').map((y) => ({ ...c, x: c.x + x - at.x, y: c.y + y - at.y })));
  const far = (m: Camera) => Math.abs(m.x - c.x) + Math.abs(m.y - c.y);
  return moves.filter((m) => !over(m).some((o) => meets(onGlass(box, m), o, pad - 1))).sort((a, b) => far(a) - far(b))[0] ?? moves[0];
}
