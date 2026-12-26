// The map's own ground: how its files are read, and how they are drawn on the canvas. Each layer keeps a path made for one
// scale and one stretch of the world, larger than the glass; a frame moves and stretches the paths it has, and a layer
// whose path no longer covers the glass, or was made for a much coarser scale, makes one again.
import type { MapCam } from '../contract';
import type { Box, Held } from '../base';
import { stepOf, toMap, type Pt, type Size } from './project';

/** A file as scripts/atlas-base.mjs writes it. Lines are packed text: see `unpack`. */
export interface Ground {
  about: { source: string; version: string; url: string; licence: string; credit: string; read: string }[];
  says: string;
  box: Box;
  step: number;
  land?: string[][];
  lakes?: { min: number; rings: string[][] }[];
  rivers?: { min: number; lines: Line[] }[];
  borders?: { kind: string; lines: string[] }[];
  states?: string[];
  urban?: string[][];
  roads?: { kind: string; lines: Line[] }[];
  rail?: string[];
  /** Kind, name, longitude, latitude, the step it shows from and the step it goes at. */
  words: [kind: string, name: string, longitude: number, latitude: number, from: number, to: number][];
}
/** A line, alone or with the name it goes by. */
type Line = string | [line: string, name: string];

const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const VALUE = new Uint8Array(128);
[...DIGITS].forEach((c, i) => (VALUE[c.charCodeAt(0)] = i));
/** A packed line as longitudes and latitudes, one after the other. */
export function unpack(text: string, step: number): Float64Array {
  const out = new Float64Array(text.length);
  let n = 0;
  const last = [0, 0];
  for (let i = 0; i < text.length; ) {
    let [v, by, d] = [0, 1, 0];
    do {
      d = VALUE[text.charCodeAt(i++)];
      v += (d & 31) * by;
      by *= 32;
    } while (d >= 32);
    const axis = n % 2;
    last[axis] += v % 2 ? -(v + 1) / 2 : v / 2;
    out[n++] = last[axis] * step;
  }
  return out.subarray(0, n);
}

// ── shapes on the map ────────────────────────────────────────────────
interface Shape {
  /** x and y on a world one wide. */
  xy: Float64Array;
  /** How far the drawing would be off without each corner, in the same measure: what a scale leaves out. */
  off: Float32Array | null;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
function shape(text: string, step: number): Shape {
  const xy = unpack(text, step);
  for (let i = 0; i < xy.length; i += 2) {
    const p = toMap(xy[i], xy[i + 1]);
    xy[i] = p.x;
    xy[i + 1] = p.y;
  }
  return bounded(xy);
}
function bounded(xy: Float64Array): Shape {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < xy.length; i += 2) {
    x0 = Math.min(x0, xy[i]);
    x1 = Math.max(x1, xy[i]);
    y0 = Math.min(y0, xy[i + 1]);
    y1 = Math.max(y1, xy[i + 1]);
  }
  return { xy, off: null, x0, y0, x1, y1 };
}
/** Douglas and Peucker's rule, kept as a number for every corner: the most a line strays where the corner is left out, and
 *  never more than the corner it hangs from. */
function weigh(xy: Float64Array): Float32Array {
  const last = xy.length / 2 - 1;
  const off = new Float32Array(last + 1);
  off[0] = off[last] = Infinity;
  const todo = [0, last, Infinity];
  while (todo.length) {
    const top = todo.pop()!;
    const b = todo.pop()!;
    const a = todo.pop()!;
    const [x0, y0] = [xy[2 * a], xy[2 * a + 1]];
    const [dx, dy] = [xy[2 * b] - x0, xy[2 * b + 1] - y0];
    const n = dx * dx + dy * dy;
    let [far, at] = [-1, -1];
    for (let i = a + 1; i < b; i++) {
      const x = xy[2 * i] - x0;
      const y = xy[2 * i + 1] - y0;
      let t = n ? (x * dx + y * dy) / n : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = x - t * dx;
      const ey = y - t * dy;
      const d = ex * ex + ey * ey;
      if (d > far) {
        far = d;
        at = i;
      }
    }
    if (at < 0) continue;
    const mine = Math.min(top, Math.sqrt(far));
    off[at] = mine;
    if (at - a > 1) todo.push(a, at, mine);
    if (b - at > 1) todo.push(at, b, mine);
  }
  return off;
}

type Ink = 'land' | 'coast' | 'lake' | 'river' | 'border' | 'unsettled' | 'state' | 'urban' | 'main' | 'road' | 'rail';
interface Layer {
  ink: Ink;
  /** Where it belongs: the world's ground gives way to a region's, and a region's to a county's. */
  of: Sheet;
  fill: boolean;
  shapes: Shape[];
  /** The step it begins to show at, and is whole at. */
  from: number;
  whole: number;
  /** Its width in pixels at a step. */
  wide: (z: number) => number;
  /** A box whose sides are where the file was cut, which no coast follows. */
  cut?: { x0: number; y0: number; x1: number; y1: number };
  made?: Made;
  /** The next one, as far as it has come. */
  making?: Making;
  /** The whole world, coarsely: what stands in for a stretch whose own path is still being made. */
  coarse?: Made;
}
/** A path in pixels of scale `k`, measured from (x, y), good for the ground inside the box. */
interface Made {
  path: Path2D;
  empty: boolean;
  k: number;
  x: number;
  y: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
/** A path on its way: the shapes it has, and what is left of a ring too long for one frame. */
type Making = Made & { next: number; rest: Float64Array | null; at: number };
export interface Sheet {
  kind: 'world' | 'region' | 'county';
  box: { x0: number; y0: number; x1: number; y1: number };
  layers: Layer[];
  credit: string;
  says: string;
}
export interface Word {
  id: string;
  kind: string;
  name: string;
  at: Pt;
  from: number;
  to: number;
  /** The file it came from; null for a name a person gave. */
  of: Sheet | null;
  /** A road's name lies along it, as an angle in degrees. */
  turn?: number;
}

/** The step a region's ground takes the world's place at, and a county's a region's. */
export const TAKES = { region: 7, county: 10.4 };
const between = (a: number, b: number) => (z: number) => Math.max(0, Math.min(1, (z - a) / (b - a)));
const grows = (a: number, wa: number, b: number, wb: number) => {
  const t = between(a, b);
  return (z: number) => wa + (wb - wa) * t(z);
};

/** One file as the layers the map draws and the words it says. */
export function read(kind: Sheet['kind'], g: Ground): { sheet: Sheet; words: Word[] } {
  const [a, b] = [toMap(g.box[0], g.box[3]), toMap(g.box[2], g.box[1])];
  const sheet: Sheet = { kind, box: { x0: a.x, y0: a.y, x1: b.x, y1: b.y }, layers: [], credit: g.about.map((x) => x.credit).join(', '), says: g.says };
  const names: { name: string; line: Shape; water: boolean }[] = [];
  const one = (l: Line, water = false): Shape => {
    if (typeof l === 'string') return shape(l, g.step);
    const s = shape(l[0], g.step);
    if (l[1]) names.push({ name: l[1], line: s, water });
    return s;
  };
  /** A long line as several, so each can be left out where it is off the glass. */
  const parted = (list: Shape[]) => list.flatMap((l) => {
    const n = l.xy.length / 2;
    if (n <= 400) return [l];
    return Array.from({ length: Math.ceil((n - 1) / 300) }, (_, i) => bounded(l.xy.subarray(i * 600, Math.min(n, i * 300 + 301) * 2)));
  });
  const put = (ink: Ink, shapes: Shape[], from: number, whole: number, wide: Layer['wide'] = () => 0, fill = false) => shapes.length && sheet.layers.push({ ink, of: sheet, fill, shapes: fill ? shapes : parted(shapes), from, whole, wide });
  const rings = (list: string[][]) => list.flat().map((r) => shape(r, g.step));
  const own = kind === 'world' ? 0 : TAKES[kind];
  const late = (z: number) => (kind === 'world' ? z : Math.max(own, z));
  if (g.land) {
    const land = rings(g.land);
    put('land', land, own, own, undefined, true);
    put('coast', land, own, own, grows(2, 0.8, 7, 1.2));
    if (sheet.layers.length) sheet.layers[sheet.layers.length - 1].cut = sheet.box;
  }
  (g.urban ? [rings(g.urban)] : []).forEach((s) => put('urban', s, late(7), late(7.6), undefined, true));
  g.lakes?.forEach((x) => put('lake', rings(x.rings), kind === 'world' ? Math.max(1, x.min) : own, kind === 'world' ? Math.max(1, x.min) : own, undefined, true));
  g.rivers?.forEach((x) => {
    const from = kind === 'county' ? 11.2 : late(x.min + 0.4);
    put('river', x.lines.map((l) => one(l, true)), from, from + 0.6, kind === 'county' ? grows(11, 0.8, 16, 2.6) : grows(4, 0.7, 11, 1.8));
  });
  if (g.states) put('state', g.states.map((l) => one(l)), late(3), late(3.6), grows(3, 0.7, 8, 1.1));
  g.rail && put('rail', g.rail.map((l) => one(l)), late(7), late(7.6), grows(7, 0.7, 14, 2));
  [...(g.roads ?? [])].reverse().forEach((x) => (x.kind === 'main' ? put('main', x.lines.map((l) => one(l)), late(7), late(7.4), grows(7, 0.9, 16, 7)) : put('road', x.lines.map((l) => one(l)), kind === 'county' ? 11.4 : late(7.4), kind === 'county' ? 12.2 : late(8), kind === 'county' ? grows(11.4, 0.6, 16, 5) : grows(7.4, 0.6, 12, 1.4))));
  g.borders?.forEach((x) => put(x.kind === 'agreed' ? 'border' : 'unsettled', x.lines.map((l) => one(l)), own, own, grows(2, 0.8, 8, 1.6)));

  const words: Word[] = g.words.map(([k, name, lon, lat, from, to]) => ({ id: `${k}:${name}:${Math.round(lon * 4)}:${Math.round(lat * 4)}`, kind: k, name, at: toMap(lon, lat), from, to, of: sheet }));
  // A road's or a stream's name stands along it every so often; the closer the map, the more of them.
  const every = 400 / 3e7;
  names.forEach(({ name, line: { xy }, water }, n) => {
    let [left, count] = [every / 2, 0];
    for (let i = 2; i < xy.length; i += 2) {
      const [dx, dy] = [xy[i] - xy[i - 2], xy[i + 1] - xy[i - 1]];
      const long = Math.hypot(dx, dy);
      let turn = (Math.atan2(dy, dx) * 180) / Math.PI;
      if (turn > 90) turn -= 180;
      if (turn <= -90) turn += 180;
      for (; left <= long && long > 0; left += every, count++) {
        const grade = [0, 4, 3, 4, 2, 4, 3, 4, 1, 4, 3, 4, 2, 4, 3, 4][count % 16];
        words.push({ id: `along:${n}:${count}`, kind: water ? 'river' : 'road', name, at: { x: xy[i - 2] + (dx * left) / long, y: xy[i - 1] + (dy * left) / long }, from: 12.6 + grade * 0.8, to: 30, of: sheet, turn });
      }
      left -= long;
    }
  });
  return { sheet, words };
}

// ── paths ────────────────────────────────────────────────────────────
/** How much more ground a path covers than the glass, each way from its middle. */
const COVERS = 1.7;
/** A corner whose absence moves its line by less than this, in pixels, is left out. */
const FINE = 0.45;
let ax = new Float64Array(1 << 14);
let bx = new Float64Array(1 << 14);
const room = (n: number) => {
  if (ax.length < n) ax = new Float64Array(n * 2);
};

/** The points of a shape in pixels round (ox, oy), without what is too fine to see. Returns how many numbers it wrote to `ax`. */
function inPixels(s: Shape, shift: number, ox: number, oy: number, k: number): number {
  room(s.xy.length + 2);
  let n = 0;
  const least = FINE / k;
  const off = (s.off ??= weigh(s.xy));
  for (let i = 0; i < off.length; i++) {
    if (off[i] < least) continue;
    ax[n++] = (s.xy[2 * i] + shift - ox) * k;
    ax[n++] = (s.xy[2 * i + 1] - oy) * k;
  }
  return n;
}
/** The ring in `ax` cut to a square of half-width w and half-height h, side by side. */
function cutRing(n: number, w: number, h: number): number {
  for (let side = 0; side < 4 && n; side++) {
    const axis = side >> 1;
    const sign = side & 1 ? -1 : 1;
    const edge = axis ? h : w;
    let m = 0;
    if (bx.length < n * 2 + 8) bx = new Float64Array(n * 4);
    let [qx, qy] = [ax[n - 2], ax[n - 1]];
    let was = sign * (axis ? qy : qx) <= edge;
    for (let i = 0; i < n; i += 2) {
      const [x, y] = [ax[i], ax[i + 1]];
      const now = sign * (axis ? y : x) <= edge;
      if (now !== was) {
        const [p, q] = axis ? [qy, y] : [qx, x];
        const t = (sign * edge - p) / (q - p);
        bx[m++] = axis ? qx + (x - qx) * t : sign * edge;
        bx[m++] = axis ? sign * edge : qy + (y - qy) * t;
      }
      if (now) {
        bx[m++] = x;
        bx[m++] = y;
      }
      [qx, qy, was] = [x, y, now];
    }
    [ax, bx] = [bx, ax];
    n = m;
  }
  return n;
}

const begin = (cam: MapCam, hw: number, hh: number): Making => ({ path: new Path2D(), empty: true, k: cam.k, x: cam.x, y: cam.y, x0: cam.x - hw, y0: cam.y - hh, x1: cam.x + hw, y1: cam.y + hh, next: 0, rest: null, at: 0 });
/** How many numbers of a ring go into a path between two looks at the clock. */
const PIECE = 1600;
/** Goes on with a path until it is whole or `until` has come. True when it is whole. */
function make(layer: Layer, m: Making, until: number): boolean {
  const { path, x0, y0, x1, y1, k } = m;
  const cam = m;
  const [w, h] = [((x1 - x0) / 2) * k, ((y1 - y0) / 2) * k];
  let some = 0;
  while (m.next < layer.shapes.length || m.rest) {
    if (some > PIECE) {
      if (performance.now() > until) return false;
      some = 0;
    }
    if (m.rest) {
      const end = Math.min(m.rest.length, m.at + PIECE);
      for (; m.at < end; m.at += 2) path.lineTo(m.rest[m.at], m.rest[m.at + 1]);
      some += PIECE + 1;
      if (m.at === m.rest.length) {
        path.closePath();
        m.rest = null;
      }
      continue;
    }
    const s = layer.shapes[m.next++];
    some += 8;
    if (s.y1 < y0 || s.y0 > y1) continue;
    for (let shift = Math.ceil(x0 - s.x1); shift <= x1 - s.x0; shift++) {
      if ((s.x1 - s.x0) * k < 1 && (s.y1 - s.y0) * k < 1) continue;
      let n = inPixels(s, shift, cam.x, cam.y, k);
      some += n;
      if (layer.fill) {
        if (s.x0 + shift < x0 || s.x1 + shift > x1 || s.y0 < y0 || s.y1 > y1) n = cutRing(n, w, h);
        if (n < 6) continue;
        path.moveTo(ax[0], ax[1]);
        if (n > PIECE && shift + 1 > x1 - s.x0) {
          [m.rest, m.at, m.empty] = [ax.slice(2, n), 0, false];
          break;
        }
        for (let i = 2; i < n; i += 2) path.lineTo(ax[i], ax[i + 1]);
        path.closePath();
        m.empty = false;
        continue;
      }
      // A line: only its runs near the glass, and never along the side its file was cut at.
      const c = layer.cut;
      const [cl, cr] = c ? [(c.x0 + shift - cam.x) * cam.k + 0.01, (c.x1 + shift - cam.x) * cam.k - 0.01] : [0, 0];
      const [ct, cb] = c ? [(c.y0 - cam.y) * cam.k + 0.01, (c.y1 - cam.y) * cam.k - 0.01] : [0, 0];
      let down = false;
      for (let i = 2; i < n; i += 2) {
        const [px, py, x, y] = [ax[i - 2], ax[i - 1], ax[i], ax[i + 1]];
        const away = (px < -w && x < -w) || (px > w && x > w) || (py < -h && y < -h) || (py > h && y > h);
        const along = c && ((px <= cl && x <= cl) || (px >= cr && x >= cr) || (py <= ct && y <= ct) || (py >= cb && y >= cb));
        if (away || along) {
          down = false;
          continue;
        }
        if (!down) path.moveTo(px, py);
        path.lineTo(x, y);
        down = true;
        m.empty = false;
      }
    }
  }
  return true;
}

// ── a frame ──────────────────────────────────────────────────────────
export type Inks = Record<Ink | 'sea' | 'edge' | 'casing', string>;
export const INKS: (keyof Inks)[] = ['sea', 'land', 'coast', 'lake', 'river', 'border', 'unsettled', 'state', 'urban', 'main', 'road', 'rail', 'edge', 'casing'];

/** The world a camera shows, in the copy a path was made for. */
const same = (m: Made, cam: MapCam) => Math.round(m.x - cam.x);

/** How long a frame may spend making paths, in ms. */
const BUDGET = 3;
/** The scale of the coarse world that stands in for a path still being made. */
const COARSE = 1000;
/** Makes the coarse world of a sheet, a few ms at a time. True when it is whole. */
export function coarsen(sheet: Sheet, until: number): boolean {
  for (const layer of sheet.layers) {
    if (layer.coarse) continue;
    const on = (layer.making ??= begin({ x: 0.5, y: 0.5, k: COARSE }, 1.5, 1.5));
    if (!make(layer, on, until)) return false;
    layer.coarse = on;
    layer.making = undefined;
  }
  return true;
}

/** Draws every sheet at a camera. Returns whether some path is still being made, so another frame should follow. */
export function draw(ctx: CanvasRenderingContext2D, sheets: Sheet[], cam: MapCam, glass: Size, dpr: number, inks: Inks): boolean {
  const z = stepOf(cam.k);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = inks.sea;
  ctx.fillRect(0, 0, glass.w, glass.h);
  ctx.lineJoin = 'round';
  let owed = false;
  /** A frame gives this long to paths, so a hand never waits for one. */
  const until = performance.now() + BUDGET;
  const rect = (b: Sheet['box']) => {
    const turn = Math.round((b.x0 + b.x1) / 2 - cam.x);
    return [glass.w / 2 + (b.x0 - turn - cam.x) * cam.k, glass.h / 2 + (b.y0 - cam.y) * cam.k, (b.x1 - b.x0) * cam.k, (b.y1 - b.y0) * cam.k] as const;
  };
  const inView = (b: Sheet['box']) => {
    const [x, y, w, h] = rect(b);
    return x < glass.w && y < glass.h && x + w > 0 && y + h > 0;
  };
  const closer = sheets.filter((s) => s.kind !== 'world' && z >= TAKES[s.kind as 'region' | 'county'] && inView(s.box));
  for (const sheet of sheets) {
    if (sheet.kind !== 'world' && !closer.includes(sheet)) continue;
    ctx.save();
    if (sheet.kind === 'region') {
      // Its own coast stands in place of the world's.
      ctx.beginPath();
      ctx.rect(...rect(sheet.box));
      ctx.clip();
      ctx.fillStyle = inks.sea;
      ctx.fillRect(0, 0, glass.w, glass.h);
    }
    // What a closer sheet draws is left to it.
    const over = closer.filter((c) => c.kind !== sheet.kind && !(c.kind === 'region' && sheet.kind === 'county'));
    let cut = false;
    for (const layer of sheet.layers) {
      const alpha = z < layer.from ? 0 : layer.whole > layer.from ? Math.min(1, 0.02 + (z - layer.from) / (layer.whole - layer.from)) : 1;
      if (alpha <= 0) continue;
      if (over.length && !cut && layer.ink !== 'land' && layer.ink !== 'coast') {
        cut = true;
        // One box at a time: a county lies inside its region.
        over.forEach((c) => {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.beginPath();
          ctx.rect(-10, -10, glass.w + 20, glass.h + 20);
          ctx.rect(...rect(c.box));
          ctx.clip('evenodd');
        });
      }
      const covers = (m: Made) => {
        const turn = same(m, cam);
        const [hw, hh] = [glass.w / 2 / cam.k, glass.h / 2 / cam.k];
        return m.x0 - turn <= cam.x - hw && m.x1 - turn >= cam.x + hw && m.y0 <= cam.y - hh && m.y1 >= cam.y + hh;
      };
      const apt = (m: Made) => covers(m) && cam.k / m.k < 2.6;
      const due = !layer.made || !apt(layer.made);
      const off = layer.made ? cam.k / layer.made.k : 1;
      if (due || off > 1.5 || off < 0.82) {
        const hold = layer.making;
        const on = hold && covers(hold) && cam.k / hold.k < 1.5 && cam.k / hold.k > 0.62 ? hold : (layer.making = begin(cam, (glass.w / 2 / cam.k) * COVERS, (glass.h / 2 / cam.k) * COVERS));
        if (performance.now() < until && make(layer, on, until)) {
          layer.made = on;
          layer.making = undefined;
        } else owed = true;
      }
      let m = layer.made;
      if ((!m || !covers(m)) && sheet.kind === 'world') m = layer.coarse ?? m;
      if (!m || m.empty) continue;
      const by = cam.k / m.k;
      ctx.setTransform(dpr * by, 0, 0, dpr * by, dpr * (glass.w / 2 + (m.x - same(m, cam) - cam.x) * cam.k), dpr * (glass.h / 2 + (m.y - cam.y) * cam.k));
      ctx.globalAlpha = alpha;
      if (layer.fill) {
        ctx.fillStyle = inks[layer.ink];
        ctx.fill(m.path, 'evenodd');
        continue;
      }
      const wide = layer.wide(z);
      ctx.lineCap = layer.ink === 'main' || layer.ink === 'road' ? 'round' : 'butt';
      if ((layer.ink === 'main' || layer.ink === 'road') && wide > 2.4) {
        ctx.strokeStyle = inks.casing;
        ctx.lineWidth = (wide + 1.6) / by;
        ctx.stroke(m.path);
      }
      ctx.strokeStyle = inks[layer.ink];
      ctx.lineWidth = wide / by;
      const dash = layer.ink === 'state' ? [5, 3] : layer.ink === 'unsettled' ? [4, 3] : [];
      ctx.setLineDash(dash.map((d) => d / by));
      ctx.stroke(m.path);
      if (layer.ink === 'rail' && z > 9) {
        // Ties across a railway tell it from a road where there is room for them.
        ctx.setLineDash([1.2 / by, 7 / by]);
        ctx.lineWidth = (wide + 4) / by;
        ctx.stroke(m.path);
      }
      ctx.setLineDash([]);
    }
    ctx.restore();
  }
  // Where closer ground ends, a quiet line says so.
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = inks.edge;
  ctx.lineWidth = 1;
  ctx.setLineDash([2, 4]);
  closer.forEach((s) => {
    const [x, y, w, h] = rect(s.box);
    // Only the sides near the glass: a dash runs no further than the eye.
    ctx.beginPath();
    const [l, r, t, b] = [Math.max(x, -10), Math.min(x + w, glass.w + 10), Math.max(y, -10), Math.min(y + h, glass.h + 10)];
    if (x > -5) ctx.moveTo(x, t), ctx.lineTo(x, b);
    if (x + w < glass.w + 5) ctx.moveTo(x + w, t), ctx.lineTo(x + w, b);
    if (y > -5) ctx.moveTo(l, y), ctx.lineTo(r, y);
    if (y + h < glass.h + 5) ctx.moveTo(l, y + h), ctx.lineTo(r, y + h);
    ctx.stroke();
  });
  ctx.setLineDash([]);
  return owed;
}

/** The held boxes whose ground should be on its way at a camera: near the glass, and at a scale that will draw it soon. */
export function wanted(boxes: Held[], cam: MapCam, glass: Size): Held[] {
  const z = stepOf(cam.k);
  return boxes.filter((b) => {
    if (z < TAKES[b.kind] - 1.5) return false;
    const [p, q] = [toMap(b.box[0], b.box[3]), toMap(b.box[2], b.box[1])];
    const [hw, hh] = [glass.w / cam.k, glass.h / cam.k];
    const turn = Math.round((p.x + q.x) / 2 - cam.x);
    return p.x - turn < cam.x + hw && q.x - turn > cam.x - hw && p.y < cam.y + hh && q.y > cam.y - hh;
  });
}
