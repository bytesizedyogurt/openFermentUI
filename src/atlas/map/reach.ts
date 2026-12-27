// Where things come from and go to, drawn from place to place: an arc along the earth's curve for each statement that names
// one, a soft stretch for ground named by its two ends. The map draws what it is given and knows no plant by name. An arc
// joins two places and carries no quantity, and the way a ship or a train takes between them is unpublished.
import type { LatLon, MapCam } from '../contract';
import { placeOf, toMap, type Pt, type Size } from './project';

const RAD = Math.PI / 180;
/** One leg over the globe, as points on the map that never jump across the edge of the world. */
export function legOf(a: LatLon, b: LatLon, n = 40): Pt[] {
  const vec = (p: LatLon) => {
    const [la, lo] = [p.latitude * RAD, p.longitude * RAD];
    return [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
  };
  const [u, v] = [vec(a), vec(b)];
  const w = Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2])));
  if (w < 1e-9) return [placeOf(a), placeOf(b)];
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const [s, r] = [Math.sin((1 - t) * w) / Math.sin(w), Math.sin(t * w) / Math.sin(w)];
    const p = u.map((c, j) => c * s + v[j] * r);
    const q = toMap(Math.atan2(p[1], p[0]) / RAD, Math.atan2(p[2], Math.hypot(p[0], p[1])) / RAD);
    const was = out[out.length - 1];
    out.push(was ? { x: q.x + Math.round(was.x - q.x), y: q.y } : q);
  }
  return out;
}
export function pathOf(places: LatLon[]): Pt[] {
  return places.slice(1).reduce<Pt[]>((out, p, i) => {
    const leg = legOf(places[i], p);
    const was = out[out.length - 1];
    const by = was ? Math.round(was.x - leg[0].x) : 0;
    return [...out, ...leg.slice(was ? 1 : 0).map((q) => ({ x: q.x + by, y: q.y }))];
  }, []);
}
/** A lane from country to country, which bows a little northward on the map. It says who traded with whom and no way between. */
export function laneOf(a: LatLon, b: LatLon): Pt[] {
  const [p, to] = [placeOf(a), placeOf(b)];
  // By the shorter way round the earth.
  const q = { x: to.x + Math.round(p.x - to.x), y: to.y };
  const far = Math.hypot(q.x - p.x, q.y - p.y);
  const top = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 - far * 0.34 };
  return Array.from({ length: 41 }, (_, i) => {
    const t = i / 40;
    const [u, v, w] = [(1 - t) ** 2, 2 * t * (1 - t), t * t];
    return { x: u * p.x + v * top.x + w * q.x, y: u * p.y + v * top.y + w * q.y };
  });
}
/** A path on the glass, by the copy of the world nearest its `anchor` end, so it stays whole beside the mark it belongs to. */
export function seen(path: Pt[], anchor: Pt, cam: MapCam, glass: Size): Pt[] {
  const by = Math.round(cam.x - anchor.x);
  return path.map((p) => ({ x: glass.w / 2 + (p.x + by - cam.x) * cam.k, y: glass.h / 2 + (p.y - cam.y) * cam.k }));
}
/** The first `share` of a line, by its length. */
export function part(line: Pt[], share: number): Pt[] {
  if (share >= 1) return line;
  const far = line.slice(1).map((p, i) => Math.hypot(p.x - line[i].x, p.y - line[i].y));
  let left = far.reduce((a, b) => a + b, 0) * Math.max(0, share);
  const out = [line[0]];
  for (let i = 0; i < far.length && left > 0; i++) {
    const t = Math.min(1, left / Math.max(1e-9, far[i]));
    out.push({ x: line[i].x + (line[i + 1].x - line[i].x) * t, y: line[i].y + (line[i + 1].y - line[i].y) * t });
    left -= far[i];
  }
  return out;
}
/** How strong an arc stands while its plant is only one of several on the map. */
export const AT_REST = 0.2;

export function drawReach(ctx: CanvasRenderingContext2D, line: Pt[], ink: string, { share, band = false, past = false, dots = false }: { share: number; band?: boolean; past?: boolean; dots?: boolean }) {
  const stroke = (pts: Pt[], alpha: number, width: number, dash: number[]) => {
    if (pts.length < 2) return;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.stroke();
  };
  ctx.save();
  ctx.strokeStyle = ctx.fillStyle = ink;
  ctx.lineCap = band ? 'round' : 'butt';
  ctx.lineJoin = 'round';
  // Ground named by its two ends is a wide soft stretch, since the document says no road between them.
  if (band) stroke(line, 0.08 + 0.14 * share, 16, []);
  const dash = dots ? [1.5, 5] : past ? [7, 5] : [];
  stroke(line, AT_REST, 1.6, dash);
  if (share > 0) stroke(part(line, share), 0.95, 2, dash);
  ctx.restore();
}
