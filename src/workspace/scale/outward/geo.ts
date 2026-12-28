// Ground to glass for the maps and the globe. All of it places drawings; no number here is shown to a person.
import type { ScaleStop } from '@/lib/scales';

const RAD = Math.PI / 180;
/** The radius the maps and the globe are drawn with, in metres: the globe's own where the ladder gives it. */
export const earthRadius = (stop: ScaleStop): number =>
  stop.features.find((f) => f.key === 'equatorial-radius')?.metres ?? (stop.span ? stop.span.metres / 2 : 6.4e6);

export interface LatLon {
  latitude: number;
  longitude: number;
}

/** Metres east and south of `from`, on the plane that touches the ground there. */
export function groundFrom(from: LatLon, to: LatLon, radius: number): { x: number; y: number } {
  const turn = ((((to.longitude - from.longitude + 180) % 360) + 360) % 360) - 180;
  return { x: radius * Math.cos(from.latitude * RAD) * turn * RAD, y: -radius * (to.latitude - from.latitude) * RAD };
}

/** The globe seen from far above `centre`: each place as metres right and down of the middle, `depth` above 0 on the near
 *  side. A place behind the edge keeps its bearing and is based on the edge. */
export function lookingDown(centre: LatLon, radius: number) {
  const [s0, c0] = [Math.sin(centre.latitude * RAD), Math.cos(centre.latitude * RAD)];
  return (lon: number, lat: number): { x: number; y: number; depth: number } => {
    const [s, c] = [Math.sin(lat * RAD), Math.cos(lat * RAD)];
    const l = (lon - centre.longitude) * RAD;
    const x = c * Math.sin(l);
    const y = -(c0 * s - s0 * c * Math.cos(l));
    const depth = s0 * s + c0 * c * Math.cos(l);
    if (depth >= 0) return { x: x * radius, y: y * radius, depth };
    const n = Math.hypot(x, y) || 1e-12;
    return { x: (x / n) * radius, y: (y / n) * radius, depth };
  };
}

export type Pt = [number, number];

/** A ring of longitudes and latitudes on the near side of the globe. What passes behind follows the edge round. */
export function ringOnGlobe(ring: Pt[], look: ReturnType<typeof lookingDown>, radius: number): Pt[] {
  const out: Pt[] = [];
  let any = false;
  let was: { x: number; y: number; depth: number } | null = null;
  for (const [lon, lat] of [...ring, ring[0]]) {
    const p = look(lon, lat);
    if (p.depth >= 0) any = true;
    if (was && was.depth < 0 && p.depth < 0) {
      // Two hidden places far round from each other: walk the edge between them the short way.
      const a = Math.atan2(was.y, was.x);
      let turn = Math.atan2(p.y, p.x) - a;
      if (turn > Math.PI) turn -= 2 * Math.PI;
      if (turn < -Math.PI) turn += 2 * Math.PI;
      const n = Math.floor(Math.abs(turn) / 0.06);
      for (let i = 1; i < n; i++) out.push([radius * Math.cos(a + (turn * i) / n), radius * Math.sin(a + (turn * i) / n)]);
    }
    out.push([p.x, p.y]);
    was = p;
  }
  return any ? out : [];
}

/** A polygon cut to a rectangle, so no attribute carries more pixels than the browser's numbers hold. */
export function cutTo(ring: Pt[], x0: number, y0: number, x1: number, y1: number): Pt[] {
  let out = ring;
  const sides: [(p: Pt) => boolean, (a: Pt, b: Pt) => Pt][] = [
    [(p) => p[0] >= x0, (a, b) => [x0, a[1] + ((b[1] - a[1]) * (x0 - a[0])) / (b[0] - a[0])]],
    [(p) => p[0] <= x1, (a, b) => [x1, a[1] + ((b[1] - a[1]) * (x1 - a[0])) / (b[0] - a[0])]],
    [(p) => p[1] >= y0, (a, b) => [a[0] + ((b[0] - a[0]) * (y0 - a[1])) / (b[1] - a[1]), y0]],
    [(p) => p[1] <= y1, (a, b) => [a[0] + ((b[0] - a[0]) * (y1 - a[1])) / (b[1] - a[1]), y1]],
  ];
  for (const [inside, cross] of sides) {
    const from = out;
    out = [];
    for (let i = 0; i < from.length; i++) {
      const a = from[(i + from.length - 1) % from.length];
      const b = from[i];
      if (inside(b)) {
        if (!inside(a)) out.push(cross(a, b));
        out.push(b);
      } else if (inside(a)) out.push(cross(a, b));
    }
    if (!out.length) return out;
  }
  return out;
}

export const pathOf = (ring: Pt[]): string => (ring.length > 2 ? `M${ring.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}z` : '');

/** A circle as points round the glass, fine enough where it crosses however large it is. */
export function circle(cx: number, cy: number, r: number, w: number, h: number): Pt[] {
  const far = Math.max(Math.hypot(cx, cy), Math.hypot(cx - w, cy), Math.hypot(cx, cy - h), Math.hypot(cx - w, cy - h));
  // The glass stands wholly inside it.
  if (r > 4000 && far < r) return [[-99, -99], [w + 99, -99], [w + 99, h + 99], [-99, h + 99]];
  if (r < 4000) return Array.from({ length: 180 }, (_, i) => [cx + r * Math.cos((i * Math.PI) / 90), cy + r * Math.sin((i * Math.PI) / 90)]);
  // Far larger than the glass and crossing it: only the arc that faces it, closed through the circle's middle.
  const to = Math.atan2(h / 2 - cy, w / 2 - cx);
  const half = Math.min(Math.PI / 2, (1.5 * Math.hypot(w, h)) / r);
  return [[cx, cy], ...Array.from({ length: 65 }, (_, i): Pt => [cx + r * Math.cos(to - half + (i * half) / 32), cy + r * Math.sin(to - half + (i * half) / 32)])];
}
