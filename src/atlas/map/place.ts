// Which words stand where on the glass: the points first, then the ground's own names in what is left.
import type { Pt } from './project';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export const meets = (a: Box, b: Box, gap = 0): boolean => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
const inside = (a: Box, b: Box): boolean => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;

/** Marks that would are based on each other move apart until each can be pressed. One in hand (`stays`) keeps its place, and
 *  one that `yields` gives way to one that does not. A mark with room stands exactly on its point. */
export function apart(at: Pt[], gap: number, stays = -1, yields: (i: number) => boolean = () => false): Pt[] {
  const out = at.map((p) => ({ ...p }));
  // The third on one spot and those after it start a pixel off it, each its own way, so that many part into a cluster. In a
  // row they would leave a narrow glass.
  at.forEach((p, i) => {
    const under = at.slice(0, i).filter((q) => Math.hypot(q.x - p.x, q.y - p.y) < 0.5).length;
    if (under > 1 && i !== stays) out[i] = { x: p.x + Math.cos(2.4 * under), y: p.y + Math.sin(2.4 * under) };
  });
  for (let round = 0; round < 120; round++) {
    let moved = false;
    for (let i = 0; i < out.length; i++)
      for (let j = i + 1; j < out.length; j++) {
        let [dx, dy] = [out[j].x - out[i].x, out[j].y - out[i].y];
        const d = Math.hypot(dx, dy);
        if (d >= gap - 0.01) continue;
        // Two on one spot part sideways, in the order they were given.
        if (d < 0.5) [dx, dy] = [1, 0];
        // One held between two that push alike goes round them.
        if (round > 12) [dx, dy] = [dx - 0.25 * dy, dy + 0.25 * dx];
        const n = Math.hypot(dx, dy);
        const push = gap - d;
        const [a, b] = i === stays ? [0, 1] : j === stays ? [1, 0] : yields(i) === yields(j) ? [0.5, 0.5] : yields(i) ? [1, 0] : [0, 1];
        out[i].x -= (dx / n) * push * a;
        out[i].y -= (dy / n) * push * a;
        out[j].x += (dx / n) * push * b;
        out[j].y += (dy / n) * push * b;
        moved = true;
      }
    if (!moved) break;
  }
  return out;
}

export type Side = 'right' | 'left' | 'below' | 'above';
export interface Tag {
  id: string;
  at: Pt;
  /** Half the mark's width. */
  r: number;
  w: number;
  h: number;
  /** Placed first, and always with its words. */
  first: boolean;
  /** Placed after every tag that is not. */
  last?: boolean;
  was?: Side | null;
}
const SIDES: Side[] = ['right', 'left', 'below', 'above'];
export const sideBox = ({ at, r, w, h }: Pick<Tag, 'at' | 'r' | 'w' | 'h'>, side: Side): Box =>
  side === 'right' ? { x: at.x + r + 5, y: at.y - h / 2, w, h } : side === 'left' ? { x: at.x - r - 5 - w, y: at.y - h / 2, w, h } : { x: at.x - w / 2, y: side === 'below' ? at.y + r + 4 : at.y - r - 4 - h, w, h };
/** The side of its mark each point's words are based on, clear of every other mark, of words already placed and of the edge of
 *  the free map; null where no side is clear. A side that still holds is saved. */
export function placeTags(tags: Tag[], free: Box, taken: Box[] = []): Map<string, Side | null> {
  const out = new Map<string, Side | null>();
  const placed: Box[] = [...taken];
  const marks = tags.map((t) => ({ id: t.id, box: { x: t.at.x - t.r, y: t.at.y - t.r, w: 2 * t.r, h: 2 * t.r } }));
  /** How much of the words shows in the free map, and how many other marks they lie on: what settles it for the one in hand. */
  const seen = (t: Tag, side: Side) => {
    const b = sideBox(t, side);
    const across = Math.min(b.x + b.w, free.x + free.w) - Math.max(b.x, free.x);
    const down = Math.min(b.y + b.h, free.y + free.h) - Math.max(b.y, free.y);
    return Math.round(Math.max(0, across) * Math.max(0, down));
  };
  const on = (t: Tag, side: Side) => marks.filter((m) => m.id !== t.id && meets(m.box, sideBox(t, side), 2)).length;
  for (const t of [...tags].sort((a, b) => Number(b.first) - Number(a.first) || Number(!!a.last) - Number(!!b.last))) {
    const clear = (side: Side, edge = true) => {
      const box = sideBox(t, side);
      return (!edge || inside(box, free)) && !placed.some((b) => meets(b, box, 3)) && !marks.some((m) => m.id !== t.id && meets(m.box, box, 2));
    };
    const order = t.was ? [t.was, ...SIDES.filter((s) => s !== t.was)] : SIDES;
    const side = order.find((s) => clear(s)) ?? (t.first ? [...order].sort((a, b) => seen(t, b) - seen(t, a) || on(t, a) - on(t, b))[0] : null);
    out.set(t.id, side);
    if (side) placed.push(sideBox(t, side));
  }
  return out;
}

export interface GroundWord {
  id: string;
  at: Pt;
  w: number;
  h: number;
  /** A town's name is alongside its dot; every other word is based on its place. */
  beside: boolean;
  /** How far up or down it may stand from its place to keep clear, and how far it does. */
  give?: number;
  off?: number;
}
/** How far a country's name may step from its place at this height: as far as its country is sure to reach. A name first
 *  shows where its country is about as wide as it, so the step grows from there; one too small to clear anything is none. */
export function stepAside(from: number, z: number): number {
  const px = Math.min(34, 6 * 2 ** (z - from));
  return px < 17 ? 0 : px;
}
export const wordBox = (g: GroundWord): Box => {
  const y = g.at.y + (g.off ?? 0) - g.h / 2;
  return g.beside ? { x: g.at.x - 4, y, w: g.w + 12, h: g.h } : { x: g.at.x - g.w / 2, y, w: g.w, h: g.h };
};
/** The ground's names that have room, the weightiest first: none on a point, on its words or on each other. */
export function placeWords(words: GroundWord[], taken: Box[], most: number, gap = 10): GroundWord[] {
  const out: GroundWord[] = [];
  const boxes: Box[] = [];
  for (const g of words) {
    if (out.length >= most) break;
    const clear = (off: number) => {
      const b = wordBox({ ...g, off });
      return !taken.some((t) => meets(t, b, 4)) && !boxes.some((t) => meets(t, b, gap));
    };
    const off = (g.give ? [0, g.give, -g.give] : [0]).find(clear);
    if (off === undefined) continue;
    const stands = { ...g, off };
    out.push(stands);
    boxes.push(wordBox(stands));
  }
  return out;
}
