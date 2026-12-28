// Where the camera stands to show a box, clear of what lies over the glass, and how large words are at a scale.
import type { Box } from './layout';
import type { Plan } from './plan';
import type { Camera } from './state';
import { endWidth, LEADING, MONO, NOTES, READING, sansWidth } from './text';

const MIN_K = 0.08;
export const MAX_K = 4;
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export const clampK = (k: number) => Math.min(MAX_K, Math.max(MIN_K, k));
/** Whether two cameras show a drawing in one place, to the pixel. */
export const near = (a: Camera, b: Camera) => Math.abs(a.k - b.k) <= 1e-4 * a.k && Math.abs(a.x - b.x) <= 1 && Math.abs(a.y - b.y) <= 1;
/** Whether a drawing now at `c`, or on its way there, goes on being shown whole: it stands as it was `fitted`, or a
 *  comparison `begins` while it stands where a panel `pushed` it from that. One a person has moved since stays theirs. */
export const staysWhole = (c: Camera, fitted: Camera | null, pushed: { from: Camera; to: Camera } | null, begins: boolean) =>
  !!fitted && (near(fitted, c) || (begins && !!pushed && near(pushed.to, c) && near(fitted, pushed.from)));
/** The step the text scale takes at camera scale k: 1 at full size and larger as the drawing shrinks, so that words set
 *  at it keep a readable size on the glass. */
export const textScale = (k: number) => (k >= 1 ? 1 : Math.pow(1.09, Math.ceil(Math.log(1 / k) / Math.log(1.09))));
/** While the drawing moves, words keep the step they have as long as they read well at it. */
export const textHeld = (k: number, was: number) => (was * k >= 0.75 && was * k <= 1.5 ? was : textScale(k));
/** How much of a piece of equipment is drawn at camera scale k. While the drawing moves, `was` stands a little past its end. */
export type Detail = 'full' | 'plain' | 'mark';
export function detailAt(k: number, was?: Detail): Detail {
  const at = (x: number): Detail => (x > 0.5 ? 'full' : x > 0.2 ? 'plain' : 'mark');
  return was && (at(k * 1.1) === was || at(k / 1.1) === was) ? was : at(k);
}

/** Whether a plant with every unit open is so far off that words would cover it: a tag then shows for what is pointed at, selected or lit, and areas have the names. */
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
/** The part of the drawing a camera shows there, in the drawing's own coordinates: what a pin keeps alongside the camera. */
export const inSight = (c: Camera): Box | null => room && { x: (room.x - c.x) / c.k, y: (room.y - c.y) / c.k, w: room.w / c.k, h: room.h / c.k };

const onGlass = (b: Box, c: Camera): Box => ({ x: b.x * c.k + c.x, y: b.y * c.k + c.y, w: b.w * c.k, h: b.h * c.k });

/** Whether this is the free canvas a camera was saved in: the part it showed fills it again, to the pixel. */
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

/** The same, clear of the panels that are over the drawing: moved aside where there is slack, then made smaller. Where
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
    const s = Math.min(textScale(c.k), plan.words);
    if (tooFar(plan, s)) return [];
    // A loop's headers have their names over the return and under the supply; a word needs less air than a line does.
    if (plan.loop) {
      const { back, supply, note } = plan.loop;
      const w = sansWidth(NOTES[NOTES.length - 1]) * s;
      return [...[back, supply].map((p) => ({ x: p.x, y: p.y - 11 * s + 10 / c.k, w: 130 * s, h: 1 })), { x: note.x - w, y: note.y + 5 * s + 10 / c.k, w, h: 1 }];
    }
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

/** The least move of a camera that brings every one of the boxes into the free canvas, clear of what stands `over` it
 *  there; the camera itself where they are already, and null where no move does. */
export function leastClear(c: Camera, boxes: Box[], size: { w: number; h: number }, free: Insets, over: (c: Camera) => Box[], pad = 14): Camera | null {
  if (!boxes.length) return c;
  const at = boxes.map((b) => onGlass(b, c));
  const all = freeBox(size, free);
  const things = over(c);
  // How far they may go along one side with all of them in the room, and the moves worth trying: none, the least that
  // brings them in, and alongside each thing in the way.
  const moves = (x: 'x' | 'y', w: 'w' | 'h') => {
    const from = all[x] + pad - Math.min(...at.map((b) => b[x]));
    const to = all[x] + all[w] - pad - Math.max(...at.map((b) => b[x] + b[w]));
    if (to < from) return [];
    const beside = at.flatMap((b) => things.flatMap((o) => [o[x] - pad - b[x] - b[w], o[x] + o[w] + pad - b[x]]));
    return [...new Set([Math.min(to, Math.max(from, 0)), ...beside.filter((d) => d >= from && d <= to)])].sort((a, b) => Math.abs(a) - Math.abs(b));
  };
  const [across, down] = [moves('x', 'w'), moves('y', 'h')];
  const gap = pad - 1;
  const clear = (dx: number, dy: number) => {
    const there = over({ ...c, x: c.x + dx, y: c.y + dy });
    return !at.some((b) => there.some((o) => b.x + dx < o.x + o.w + gap && b.x + dx + b.w + gap > o.x && b.y + dy < o.y + o.h + gap && b.y + dy + b.h + gap > o.y));
  };
  let best: [number, number] | null = null;
  let least = Infinity;
  for (const dx of across)
    for (const dy of down) {
      const far = Math.abs(dx) + Math.abs(dy);
      if (far >= least) break;
      if (clear(dx, dy)) [least, best] = [far, [dx, dy]];
    }
  return best && (best[0] || best[1] ? { ...c, x: c.x + best[0], y: c.y + best[1] } : c);
}

/** The same, drawn smaller about the middle of the boxes by as little as lets it, down to `least` of the camera's scale.
 *  Words keep their size on the glass, so the boxes are read again at each scale. */
export function bring(c: Camera, boxes: (k: number) => Box[], size: { w: number; h: number }, free: Insets, over: (c: Camera) => Box[], least = 1): Camera | null {
  const room = freeBox(size, free);
  for (let f = 1; f >= least; f *= 0.97) {
    const k = c.k * f;
    const now = boxes(k);
    const mid = (x: 'x' | 'y', w: 'w' | 'h') => {
      const [a, b] = [Math.min(...now.map((o) => o[x])), Math.max(...now.map((o) => o[x] + o[w]))];
      return Math.min(room[x] + room[w], Math.max(room[x], ((a + b) / 2) * c.k + c[x]));
    };
    const p = f < 1 ? { x: mid('x', 'w'), y: mid('y', 'h') } : null;
    const at = p ? { k, x: p.x - ((p.x - c.x) / c.k) * k, y: p.y - ((p.y - c.y) / c.k) * k } : c;
    const to = leastClear(at, now, size, free, over);
    if (to) return to;
  }
  return null;
}
