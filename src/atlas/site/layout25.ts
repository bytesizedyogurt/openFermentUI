// The layout seen from above and to one side: where a thing on the ground is based on the glass, and the outline it has
// there. All in metres. Heights and widths across the glass are true to one scale bar, and depth is drawn at half.
export interface Pt {
  x: number;
  y: number;
}
export interface Box extends Pt {
  w: number;
  h: number;
}
const TURN = (18 * Math.PI) / 180;
const [C, S] = [Math.cos(TURN), Math.sin(TURN)];
export const DEPTH = 0.5;
const HERE: Pt = { x: 0, y: 0 };
/** How steep a line along the front of a pad lies on the glass, in degrees. */
export const SLOPE = (Math.atan2(S * DEPTH, C) * 180) / Math.PI;
/** A place on the ground and a height over it, as the glass has them. */
export const see = (x: number, y: number, z = 0, o: Pt = HERE): Pt => ({ x: x * C - y * S - o.x, y: (x * S + y * C) * DEPTH - z - o.y });
/** How near the reader a place on the ground is: what is nearer is drawn later. */
export const near = (x: number, y: number) => x * S + y * C;

export interface Body {
  /** `up` is based on its round end, `lying` runs along the ground, `box` is a block. */
  as: 'up' | 'lying' | 'box';
  /** The middle of its ground. */
  x: number;
  y: number;
  /** Along the ground and across it, and up. A round thing's `w` is its diameter, and a lying one's `w` its length. */
  w: number;
  d: number;
  z: number;
}
export interface Outline {
  body: string;
  /** The face that has the hatching of a size nobody recorded. */
  top: string;
  shadow: string;
  box: Box;
}
const N = 32;
const ring = (at: (cos: number, sin: number) => Pt): Pt[] => Array.from({ length: N }, (_, i) => at(Math.cos((i / N) * 2 * Math.PI), Math.sin((i / N) * 2 * Math.PI)));
const round = (n: number) => Math.round(n * 1000) / 1000;
export const path = (p: Pt[]) => `M${p.map((q) => `${round(q.x)} ${round(q.y)}`).join('L')}Z`;

/** The outline round some points. */
export function hull(points: Pt[]): Pt[] {
  const p = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const turn = (o: Pt, a: Pt, b: Pt) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (list: Pt[]) => {
    const out: Pt[] = [];
    for (const q of list) {
      while (out.length > 1 && turn(out[out.length - 2], out[out.length - 1], q) <= 0) out.pop();
      out.push(q);
    }
    return out.slice(0, -1);
  };
  return [...half(p), ...half(p.reverse())];
}
export function around(points: Pt[]): Box {
  const [x, y] = [points.map((p) => p.x), points.map((p) => p.y)];
  const [a, b] = [Math.min(...x), Math.min(...y)];
  return { x: a, y: b, w: Math.max(...x) - a, h: Math.max(...y) - b };
}

/** What a body looks like from here, with the short shadow it throws to the right. `o` is the corner of the picture. */
export function outline(b: Body, o: Pt = HERE): Outline {
  const [foot, face] = ends(b, o);
  const all = hull([...foot, ...face]);
  const long = Math.min(b.z, 9) * 0.32;
  const ground = b.as === 'up' ? ring((c, s) => ({ x: b.x + (c * b.w) / 2, y: b.y + (s * b.w) / 2 })) : corners(b);
  const shadow = hull(ground.flatMap((p) => [see(p.x, p.y, 0, o), see(p.x + long, p.y - long * 0.4, 0, o)]));
  return { body: path(all), top: path(face), shadow: path(shadow), box: around(all) };
}
const corners = (b: Body): Pt[] => [-1, 1].flatMap((i) => [-1, 1].map((j) => ({ x: b.x + (i * b.w) / 2, y: b.y + (j * b.d) / 2 })));
/** The two ends a body runs between. The second is the one in view. */
function ends(b: Body, o: Pt): [Pt[], Pt[]] {
  if (b.as === 'up') {
    const at = (z: number) => ring((c, s) => see(b.x + (c * b.w) / 2, b.y + (s * b.w) / 2, z, o));
    return [at(0), at(b.z)];
  }
  if (b.as === 'lying') {
    const at = (side: number) => ring((c, s) => see(b.x + (side * b.w) / 2, b.y + (c * b.d) / 2, b.z / 2 + (s * b.z) / 2, o));
    return [at(-1), at(1)];
  }
  const at = (z: number) => hull(corners(b).map((p) => see(p.x, p.y, z, o)));
  return [at(0), at(b.z)];
}
/** A pad: a rectangle of ground, a little raised. */
export function pad(x: number, y: number, w: number, d: number, o: Pt = HERE, raised = 0.35): { top: Pt[]; side: Pt[] } {
  const top = [see(x, y, 0, o), see(x + w, y, 0, o), see(x + w, y + d, 0, o), see(x, y + d, 0, o)];
  return { top, side: hull([...top, ...top.map((p) => ({ x: p.x, y: p.y + raised }))]) };
}
/** Whether a model has enough recorded sizes for a view with height: two units in five. */
export const STANDS = 0.4;
