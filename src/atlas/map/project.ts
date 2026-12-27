// Where a place stands on the glass, and what a hand may do to it: Web Mercator, north up, as pure sums. A camera is the
// middle of the glass on a world one wide, and how many pixels that world is wide. All of it is 64-bit arithmetic, which
// holds a place to a millionth of a pixel at the closest scale.
import type { LatLon, MapCam, MapPoint, MapRegion, Room } from '../contract';

export interface Pt {
  x: number;
  y: number;
}
export interface Size {
  w: number;
  h: number;
}
/** The equator of the ellipsoid the coordinates are given on (WGS 84), in metres. */
export const EQUATOR = 2 * Math.PI * 6378137;
const RAD = Math.PI / 180;
/** As far south and north as the drawing goes: the poles themselves lie at no finite distance on this projection. */
const LAST = 89.9;

export const wrap = (x: number): number => x - Math.floor(x);
export function toMap(longitude: number, latitude: number): Pt {
  const lat = Math.max(-LAST, Math.min(LAST, latitude)) * RAD;
  return { x: (longitude + 180) / 360, y: 0.5 - Math.asinh(Math.tan(lat)) / (2 * Math.PI) };
}
export const placeOf = (p: LatLon): Pt => toMap(p.longitude, p.latitude);
export const latitudeOf = (y: number): number => Math.atan(Math.sinh((0.5 - y) * 2 * Math.PI)) / RAD;
export const toEarth = (p: Pt): LatLon => ({ longitude: wrap(p.x) * 360 - 180, latitude: latitudeOf(p.y) });
/** Metres on the ground across one pixel, at a height on the map. */
export const metresPer = (y: number, k: number): number => (EQUATOR * Math.cos(latitudeOf(y) * RAD)) / k;
/** The scale at which `metres` cross `px` pixels there. */
export const scaleFor = (y: number, metres: number, px: number): number => (EQUATOR * Math.cos(latitudeOf(y) * RAD) * px) / metres;
export function metresBetween(a: Pt, b: Pt): number {
  const [p, q] = [toEarth(a), toEarth(b)];
  const [s, t] = [Math.sin(((q.latitude - p.latitude) * RAD) / 2), Math.sin(((q.longitude - p.longitude) * RAD) / 2)];
  return (EQUATOR / Math.PI) * Math.asin(Math.min(1, Math.sqrt(s * s + Math.cos(p.latitude * RAD) * Math.cos(q.latitude * RAD) * t * t)));
}

/** The map in steps of two, as its data count them: 0 is a world 256 pixels wide. */
export const stepOf = (k: number): number => Math.log2(k / 256);

/** A place on the glass, by the copy of the world nearest its middle. */
export function onGlass(p: Pt, cam: MapCam, glass: Size): Pt {
  const dx = p.x - cam.x;
  return { x: glass.w / 2 + (dx - Math.round(dx)) * cam.k, y: glass.h / 2 + (p.y - cam.y) * cam.k };
}
export const underGlass = (at: Pt, cam: MapCam, glass: Size): Pt => ({ x: cam.x + (at.x - glass.w / 2) / cam.k, y: cam.y + (at.y - glass.h / 2) / cam.k });

/** The free part of the glass, never thinner than a finger. */
export function freeOf(glass: Size, room: Room): { x: number; y: number; w: number; h: number } {
  const w = Math.max(44, glass.w - room.left - room.right);
  const h = Math.max(44, glass.h - room.top - room.bottom);
  return { x: Math.min(room.left, glass.w - w), y: Math.min(room.top, glass.h - h), w, h };
}
export const middleOf = (r: { x: number; y: number; w: number; h: number }): Pt => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

// ── limits ───────────────────────────────────────────────────────────
/** The widest view: the world once across the glass. */
export const widest = (glass: Size): number => Math.max(1, glass.w);
/** A camera the map can stand at. The glass stays between the top and the foot of the world where the world is taller. */
export function held(cam: MapCam, glass: Size): MapCam {
  const k = Math.max(widest(glass), cam.k);
  const half = glass.h / 2 / k;
  const [low, high] = half <= 0.5 ? [half, 1 - half] : [1 - half, half];
  const y = Math.max(low, Math.min(high, cam.y));
  const x = cam.x >= 0 && cam.x < 1 ? cam.x : wrap(cam.x);
  return x === cam.x && y === cam.y && k === cam.k ? cam : { x, y, k };
}

/** What the free map spans at the closest look its own data bear, in metres. */
export const SPAN = { county: 300, region: 20_000, world: 100_000 };
export interface HeldBox {
  box: [west: number, south: number, east: number, north: number];
  kind: 'region' | 'county';
}
export const boxHolds = (box: HeldBox['box'], p: LatLon): boolean => p.longitude >= box[0] && p.longitude <= box[2] && p.latitude >= box[1] && p.latitude <= box[3];
/** The best ground the map holds at a place. */
export function groundAt(p: Pt, boxes: HeldBox[]): 'county' | 'region' | 'world' {
  const e = toEarth(p);
  const kinds = boxes.filter((b) => boxHolds(b.box, e)).map((b) => b.kind);
  return kinds.includes('county') ? 'county' : kinds.includes('region') ? 'region' : 'world';
}
/** How closely the map may be looked at under one place, as a scale: what its lines bear, or three times across the circle
 *  a point may stand in where the place is near one. */
export function closest(p: Pt, across: number, boxes: HeldBox[], points: MapPoint[], regions: MapRegion[] = []): number {
  let metres = SPAN[groundAt(p, boxes)];
  const near = (at: LatLon, span: number) => {
    const s = Math.max(SPAN.county, span);
    if (s < metres && metresBetween(p, placeOf(at)) <= s) metres = s;
  };
  points.forEach((q) => q.uncertaintyKm !== null && near(q, q.uncertaintyKm * 6000));
  regions.forEach((r) => near(r, r.metres * 3));
  return scaleFor(p.y, metres, across);
}

// ── a hand ───────────────────────────────────────────────────────────
/** Magnify to `k` with the ground at `at` staying where it is. */
export const zoomTo = (cam: MapCam, glass: Size, at: Pt, k: number): MapCam => {
  const d = 1 / cam.k - 1 / k;
  return { x: cam.x + (at.x - glass.w / 2) * d, y: cam.y + (at.y - glass.h / 2) * d, k };
};
export const panBy = (cam: MapCam, dx: number, dy: number): MapCam => ({ x: cam.x - dx / cam.k, y: cam.y - dy / cam.k, k: cam.k });
/** The camera that puts a ground place at a place on the glass. */
export const putAt = (p: Pt, at: Pt, k: number, glass: Size): MapCam => ({ x: p.x - (at.x - glass.w / 2) / k, y: p.y - (at.y - glass.h / 2) / k, k });

/** The least move that brings a place on the glass inside the free map, `edge` pixels in. Null where it is inside. */
export function leastMove(at: Pt, free: { x: number; y: number; w: number; h: number }, edge: number): Pt | null {
  const e = Math.min(edge, free.w / 2, free.h / 2);
  const dx = Math.max(free.x + e, Math.min(free.x + free.w - e, at.x)) - at.x;
  const dy = Math.max(free.y + e, Math.min(free.y + free.h - e, at.y)) - at.y;
  return Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01 ? null : { x: dx, y: dy };
}

/** How much of its surroundings a framed point shows across the free map, in metres, by what its coordinate stands for. */
export const SURROUNDINGS: Record<MapPoint['precision'], number> = { entrance: 60_000, 'facility point': 60_000, 'approximate locality': 90_000, vicinity: 90_000, assumed: 120_000 };
export function framed(point: MapPoint, glass: Size, room: Room, boxes: HeldBox[], points: MapPoint[]): MapCam {
  const free = freeOf(glass, room);
  const p = placeOf(point);
  const metres = Math.max(SURROUNDINGS[point.precision], (point.uncertaintyKm ?? 0) * 6000);
  const k = Math.min(scaleFor(p.y, metres, free.w), closest(p, free.w, boxes, points));
  return held(putAt(p, middleOf(free), Math.max(widest(glass), k), glass), glass);
}

/** The camera that shows every place in the free map, with the Atlantic in the middle unless the other way round the world
 *  is closer by `most`. */
export function showing(places: Pt[], glass: Size, room: Room, least = 400_000, most = 1.15): MapCam {
  const free = freeOf(glass, room);
  if (!places.length) return held({ x: 0.5, y: 0.42, k: widest(glass) }, glass);
  const pad = { x: Math.max(28, Math.min(130, free.w * 0.1)), y: Math.max(28, Math.min(80, free.h * 0.1)) };
  // The scale stands at the foot of a map with room for one, and a place stands clear of it.
  const under = free.h < 280 ? pad.y : Math.max(pad.y, 70);
  const xs = [...new Set(places.map((p) => wrap(p.x)))].sort((a, b) => a - b);
  const ys = places.map((p) => p.y);
  const [top, foot] = [Math.min(...ys), Math.max(...ys)];
  const cuts = xs.map((x, i) => ({ from: x, to: i ? xs[i - 1] + 1 : xs[xs.length - 1] }));
  const fit = (span: number) => Math.min((free.w - 2 * pad.x) / Math.max(1e-9, span), (free.h - pad.y - under) / Math.max(1e-9, foot - top));
  const best = cuts.reduce((a, b) => (fit(b.to - b.from) > fit(a.to - a.from) * most ? b : a));
  const mid = { x: (best.from + best.to) / 2, y: (top + foot) / 2 };
  const fits = Math.min(fit(best.to - best.from), scaleFor(mid.y, least, free.w));
  // A world shorter than the glass keeps its top at the glass's top, so there the lowest place says how large it may stand.
  const lowest = (free.y + free.h - under) / Math.max(1e-9, foot);
  const k = Math.max(widest(glass), fits < glass.h ? Math.min(fits, lowest) : fits);
  return held(putAt(mid, { x: free.x + free.w / 2, y: free.y + (free.h + pad.y - under) / 2 }, k, glass), glass);
}
export const allShown = (places: Pt[], cam: MapCam, glass: Size, room: Room, edge = 8): boolean => {
  const free = freeOf(glass, room);
  return places.every((p) => !leastMove(onGlass(p, cam, glass), free, edge));
};

// ── a flight ─────────────────────────────────────────────────────────
/** The longest a flight lasts, in ms. */
export const LONGEST = 600;
export interface Flight {
  ms: number;
  at: (t: number) => MapCam;
}
/** One smooth path between two views (van Wijk and Nuij, 2003): out, across and in at a pace that looks even, and never
 *  wider than the world. A short way goes straight there. */
export function flight(a: MapCam, b: MapCam, glass: Size): Flight {
  const turn = b.x - a.x - Math.round(b.x - a.x);
  const [dx, dy] = [turn, b.y - a.y];
  const u1 = Math.hypot(dx, dy);
  const [w0, w1] = [glass.w / a.k, glass.w / b.k];
  const wide = glass.w / widest(glass);
  if (u1 < 1e-12 || u1 / Math.min(w0, w1) < 1e-6) {
    const S = Math.log(b.k / a.k);
    return { ms: Math.min(LONGEST, 160 + 90 * Math.abs(S)), at: (t) => (t >= 1 ? held(b, glass) : held({ x: a.x + dx * t, y: a.y + dy * t, k: a.k * Math.exp(S * ease(t)) }, glass)) };
  }
  const path = (rho2: number) => {
    const b0 = (w1 * w1 - w0 * w0 + rho2 * rho2 * u1 * u1) / (2 * w0 * rho2 * u1);
    const b1 = (w1 * w1 - w0 * w0 - rho2 * rho2 * u1 * u1) / (2 * w1 * rho2 * u1);
    const r0 = -Math.asinh(b0);
    const r1 = -Math.asinh(b1);
    const rho = Math.sqrt(rho2);
    return { r0, rho, rho2, S: (r1 - r0) / rho, peak: r0 < 0 && r1 > 0 ? w0 * Math.cosh(r0) : Math.max(w0, w1) };
  };
  // The usual bend, or a flatter one where that would climb past the whole world.
  let p = path(2);
  if (p.peak > wide) {
    let [lo, hi] = [0.02, 2];
    for (let i = 0; i < 30; i++) {
      const m = (lo + hi) / 2;
      if (path(m).peak > wide) hi = m;
      else lo = m;
    }
    p = path(lo);
  }
  const { r0, rho, rho2, S } = p;
  const at = (t: number): MapCam => {
    if (t >= 1) return held(b, glass);
    const s = ease(t) * S;
    const u = (w0 / rho2) * (Math.cosh(r0) * Math.tanh(rho * s + r0) - Math.sinh(r0));
    const w = (w0 * Math.cosh(r0)) / Math.cosh(rho * s + r0);
    return held({ x: a.x + (dx * u) / u1, y: a.y + (dy * u) / u1, k: glass.w / w }, glass);
  };
  return { ms: Math.min(LONGEST, 180 + 110 * Math.abs(S)), at };
}
const ease = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// ── words ────────────────────────────────────────────────────────────
/** A round length for the scale bar: 1, 2 or 5 of something, as long as fits `most` pixels. */
export function scaleBar(y: number, k: number, most: number): { px: number; words: string } {
  const per = metresPer(y, k);
  const ten = 10 ** Math.floor(Math.log10(per * most));
  const metres = [5, 2, 1].map((n) => n * ten).find((m) => m <= per * most)!;
  return { px: metres / per, words: metres >= 1000 ? `${(metres / 1000).toLocaleString('en-GB')} km` : `${Number(metres.toPrecision(2))} m` };
}
export const within = (km: number): string => (km < 1 ? `${Math.round(km * 1000)} m` : `${Number(km.toPrecision(3))} km`);
const STANDS: Record<MapPoint['precision'], string> = { entrance: 'plant entrance', 'facility point': 'facility point', 'approximate locality': 'approximate locality', vicinity: 'vicinity only', assumed: 'assumed place' };
/** What a point's coordinate is worth, for someone who hears it. */
export const accuracy = (p: Pick<MapPoint, 'precision' | 'uncertaintyKm'>): string => `${STANDS[p.precision]}, ${p.uncertaintyKm === null ? 'accuracy unknown' : `within ${within(p.uncertaintyKm)}`}`;
