// The rules that decide which view stands on the glass at which size. Pure functions, held by scripts/check-state.ts.
//
// A ladder's stops stand on one line, the widest first: the outward stops, the sheet, then the stops of one inward path.
// Sizes are metres. A stop with no span is a schematic, which has a magnification and no length.
import type { ScaleLadder, ScalePathKey, ScaleStop } from '@/lib/scales';

/** A view gives way a little past the middle between two sizes, and takes back a little short of it. */
export const LAG = 1.3;
/** How far a schematic is magnified before the next view takes over, and how small it gets before the wider one does. */
export const SCHEMATIC_IN = 2.6;
export const SCHEMATIC_OUT = 0.45;
/** What a metric view is shrunk or grown by, from its own size, before a schematic beside it takes over. */
export const TO_SCHEMATIC = 6;
/** The smallest and the widest glass a held view goes to, in metres. */
export const LEAST = 1e-11;
export const MOST = 1e13;

const INWARD: ScalePathKey[] = ['construction', 'contents', 'calculation'];

export const metresOf = (s: ScaleStop): number | null => (s.span && s.span.metres > 0 ? s.span.metres : null);

/** The inward path a person goes down when the open path looks outward: the first the record holds. */
export function inwardPath(ladder: ScaleLadder, path: ScalePathKey): ScalePathKey | null {
  if (path !== 'site') return path;
  return INWARD.find((k) => ladder.stops.some((s) => s.path === k && s.direction === 'in')) ?? null;
}

/** Every stop a person can reach on `path`, the widest first. The sheet stands between the outward and the inward ones. */
export function routeOf(ladder: ScaleLadder, path: ScalePathKey): ScaleStop[] {
  const inward = inwardPath(ladder, path);
  return [
    // The service gives them from the plant outward, by size, and a view without a size takes its place by its kind.
    ...ladder.stops.filter((s) => s.direction === 'out').reverse(),
    ...ladder.stops.filter((s) => s.direction === 'here').slice(0, 1),
    ...ladder.stops.filter((s) => s.direction === 'in' && s.path === inward),
  ];
}

export const hasPath = (ladder: ScaleLadder, path: ScalePathKey): boolean =>
  ladder.stops.some((s) => s.path === path && s.direction !== 'here');

/** Why a path is closed, in the service's words. */
export const whyNot = (ladder: ScaleLadder, path: ScalePathKey): string | null =>
  hasPath(ladder, path) ? null : (ladder.skipped.find((s) => s.path === path)?.why ?? 'This record holds nothing on this path.');

/** The next stop on the route: -1 is wider, 1 is closer. */
export function beside(route: ScaleStop[], id: string, way: -1 | 1): ScaleStop | null {
  const i = route.findIndex((s) => s.id === id);
  return i < 0 ? null : (route[i + way] ?? null);
}

/** The map lies past the plant's fence. It is a screen of its own (src/atlas), so the service names it on no ladder. */
export const MAP: ScaleStop = {
  id: 'the-map', path: 'site', direction: 'out', view: 'map', label: 'The map', standing: 'context', ref: null, parent: null, span: null, features: [], resolution: null,
  facts: [], source: '', sourceUrl: null, date: null, scope: null, words: '', data: {} as ScaleStop['data'],
};

/** Every stop a person can press their way to from the route, with the map past the fence. */
export function pressed(route: ScaleStop[], id: string, way: -1 | 1): ScaleStop | null {
  return way < 0 && route.find((s) => s.id === id)?.view === 'fence' ? MAP : beside(route, id, way);
}

/** The part of a route a hand goes along from `id` without a press. Views that share one set of coordinates run on into
 *  each other; the sheet joins the plant's fence and the first view inside a thing; the fence joins the map. The rest is
 *  a choice a person makes: a constituent among many, a general reference, the air, the planet. */
export function handRoute(route: ScaleStop[], id: string, same: (a: ScaleStop, b: ScaleStop) => boolean): ScaleStop[] {
  const i = route.findIndex((s) => s.id === id);
  if (i < 0) return [];
  const joined = (a: ScaleStop, b: ScaleStop) => (a.direction === 'here' ? b.direction === 'in' : b.direction === 'here' ? a.view === 'fence' : same(a, b));
  let [from, to] = [i, i + 1];
  while (from > 0 && joined(route[from - 1], route[from])) from -= 1;
  while (to < route.length && joined(route[to - 1], route[to])) to += 1;
  const part = route.slice(from, to);
  return part[0].view === 'fence' ? [MAP, ...part] : part;
}

/** The glass width, in metres, at which `stop` gives way to its neighbour on that side; null at the end of the route.
 *  Between two sizes it lies half way by ratio, moved on by half the lag, so the way out and the way back never meet. */
export function edgeSpan(route: ScaleStop[], id: string, way: -1 | 1): number | null {
  const i = route.findIndex((s) => s.id === id);
  const here = route[i] && metresOf(route[i]);
  if (!here || !route[i + way]) return null;
  // A view without a size stands between two that have one, so the next size on that side sets where this one gives way.
  const beyond = (way < 0 ? route.slice(0, i).reverse() : route.slice(i + 1)).filter((s) => s.direction === route[i].direction);
  const other = beyond.map(metresOf).find((m) => m !== null) ?? null;
  if (other === null) {
    if (way < 0) return here * TO_SCHEMATIC;
    // Going closer, a view keeps the glass until the smallest thing it holds has filled it.
    return Math.min(here / TO_SCHEMATIC, ...route[i].features.filter((f) => f.metres > 0).map((f) => f.metres * 0.8));
  }
  const half = Math.sqrt(here * other);
  const lag = Math.sqrt(LAG);
  return way < 0 ? half * lag : half / lag;
}

/** Which way the glass has gone past `id`'s own ground, or 0 while the view still holds. */
export function crossed(route: ScaleStop[], id: string, at: { span: number } | { zoom: number }): -1 | 0 | 1 {
  if ('zoom' in at) {
    if (at.zoom >= SCHEMATIC_IN && beside(route, id, 1)) return 1;
    if (at.zoom <= SCHEMATIC_OUT && beside(route, id, -1)) return -1;
    return 0;
  }
  const wide = edgeSpan(route, id, -1);
  const near = edgeSpan(route, id, 1);
  if (wide !== null && at.span > wide) return -1;
  if (near !== null && at.span < near) return 1;
  return 0;
}

/** How near the glass is to giving way, 0 to 1, for the words at its edge. */
export function nearness(route: ScaleStop[], id: string, at: { span: number } | { zoom: number }, way: -1 | 1): number {
  const next = beside(route, id, way);
  if (!next) return 0;
  const share = (v: number, from: number, to: number) => Math.max(0, Math.min(1, Math.log(v / from) / Math.log(to / from)));
  if ('zoom' in at) return way < 0 ? share(at.zoom, 1, SCHEMATIC_OUT) : share(at.zoom, 1, SCHEMATIC_IN);
  const here = metresOf(route.find((s) => s.id === id)!);
  const edge = edgeSpan(route, id, way);
  return here && edge ? share(at.span, here, edge) : 0;
}

/** The limits a view's glass keeps to. At the end of a path the smallest thing the view draws still stands on the glass,
 *  since nothing smaller is held; at the widest view there is a little room round it. */
export function boundsFor(route: ScaleStop[], id: string, auto: boolean): { least: number; most: number } {
  if (!auto) return { least: LEAST, most: MOST };
  const stop = route.find((s) => s.id === id)!;
  const here = metresOf(stop) ?? 1;
  const smallest = Math.min(here, ...stop.features.filter((f) => f.metres > 0).map((f) => f.metres));
  return {
    least: Math.max(LEAST, beside(route, id, 1) ? (edgeSpan(route, id, 1) ?? here) / 2 : smallest * 0.6),
    most: Math.min(MOST, beside(route, id, -1) ? (edgeSpan(route, id, -1) ?? here) * 2 : here * 2),
  };
}

/** Where a change of path lands: the stop of the new path within a power of ten of the glass, which then stays as it is
 *  (`near`), else the path's own first view, the one beside the sheet. */
export function landing(ladder: ScaleLadder, path: ScalePathKey, span: number | null): { stop: ScaleStop; near: boolean } | null {
  const own = ladder.stops.filter((s) => s.path === path && s.direction !== 'here');
  if (!own.length) return null;
  const best = span === null ? null : nearestTo(own, span);
  return best && offBy(best, span!) <= 1 ? { stop: best, near: true } : { stop: own[0], near: false };
}

const offBy = (s: ScaleStop, span: number) => Math.abs(Math.log10(metresOf(s)! / span));
/** The stop whose own size is nearest the glass, by ratio. */
export const nearestTo = (stops: ScaleStop[], span: number): ScaleStop | null =>
  stops.filter((s) => metresOf(s) !== null).reduce<ScaleStop | null>((a, b) => (a && offBy(a, span) <= offBy(b, span) ? a : b), null);

/** Two lengths more than two decades apart with no length recorded between them, once the glass stands well inside. A view
 *  without a length between the two leaves the gap as wide as it was. */
export function emptyBetween(route: ScaleStop[], id: string, span: number): { from: number; to: number; way: -1 | 1 } | null {
  const i = route.findIndex((s) => s.id === id);
  const here = i < 0 ? null : metresOf(route[i]);
  if (here === null) return null;
  const way = span < here ? 1 : -1;
  const other = (way > 0 ? route.slice(i + 1) : route.slice(0, i).reverse()).find((s) => metresOf(s) !== null);
  if (!other) return null;
  const [wide, near] = way > 0 ? [route[i], other] : [other, route[i]];
  const to = metresOf(near)!;
  // What the wider view holds fills its own ground, so the gap begins under the smallest of it.
  const from = Math.min(metresOf(wide)!, ...wide.features.map((f) => f.metres).filter((m) => m > to));
  return Math.log10(from / to) > 2 && span < from / 4 && span > to * 4 ? { from, to, way } : null;
}

// ── the ruler ────────────────────────────────────────────────────────

/** A length in the unit a person would say it in, to about three figures. */
export function lengthWords(metres: number, figures = 3): string {
  const a = Math.abs(metres);
  if (a === 0) return '0 m';
  const units: [number, string][] = [
    [1, 'm'],
    [1e-3, 'mm'],
    [1e-6, 'µm'],
    [1e-9, 'nm'],
  ];
  const say = (v: number, unit: string) => {
    // Rounded to its figures first, so a value a hair under a power of ten says the power.
    const n = Number(v.toPrecision(figures));
    return `${n.toLocaleString('en-US', { maximumSignificantDigits: figures })} ${unit}`;
  };
  if (a >= 1e9) return say(metres / 1e9, 'million km');
  if (a >= 1000) return say(metres / 1000, 'km');
  const [size, unit] = units.find(([u]) => Number((a / u).toPrecision(figures)) >= 1) ?? units[3];
  return say(metres / size, unit);
}

const NAMED = new Map([
  [12, '10⁹ km'],
  [9, '10⁶ km'],
  [6, '10³ km'],
  [3, '1 km'],
  [0, '1 m'],
  [-3, '1 mm'],
  [-6, '1 µm'],
  [-9, '1 nm'],
]);

export interface Tick {
  /** Metres. */
  at: number;
  /** A named size, a decade, or a 2 or 5 between. */
  kind: 'named' | 'decade' | 'part';
  words: string | null;
}

export function ticks(low: number, high: number, parts: boolean): Tick[] {
  const out: Tick[] = [];
  for (let e = Math.floor(low); e <= Math.ceil(high); e++) {
    if (e >= low && e <= high) out.push({ at: 10 ** e, kind: NAMED.has(e) ? 'named' : 'decade', words: NAMED.get(e) ?? null });
    if (parts) for (const m of [2, 5]) if (e + Math.log10(m) >= low && e + Math.log10(m) <= high) out.push({ at: m * 10 ** e, kind: 'part', words: null });
  }
  return out;
}

/** The powers of ten a ruler covers: every stop of the ladder with a decade round them, and at least a millimetre to a
 *  thousand kilometres. It takes in the glass when a held view has gone past them. */
export function rulerRange(ladder: ScaleLadder, span: number | null): { low: number; high: number } {
  const sizes = ladder.stops.flatMap((s) => [metresOf(s), ...s.features.map((f) => f.metres), s.resolution?.metres ?? null]).filter((m): m is number => !!m && m > 0);
  if (span) sizes.push(span);
  const logs = sizes.map(Math.log10);
  return { low: Math.floor(Math.min(-3, ...logs.map((l) => l - 0.4))), high: Math.ceil(Math.max(6, ...logs.map((l) => l + 0.4))) };
}

/** Push labels apart until none stands on another, keeping their order and each as near its own place as it can. */
export function spread(at: number[], pitch: number, low: number, high: number): number[] {
  const order = at.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  // Runs of touching labels centre on the mean of the places they want.
  const runs: { from: number; n: number; mid: number }[] = [];
  order.forEach((o, k) => {
    let run = { from: k, n: 1, mid: o.y };
    for (let prev = runs[runs.length - 1]; prev && run.mid - ((run.n - 1) / 2) * pitch < prev.mid + ((prev.n - 1) / 2) * pitch + pitch; prev = runs[runs.length - 1]) {
      runs.pop();
      run = { from: prev.from, n: prev.n + run.n, mid: (prev.mid * prev.n + run.mid * run.n) / (prev.n + run.n) };
    }
    const half = ((run.n - 1) / 2) * pitch;
    run.mid = Math.max(low + half, Math.min(high - half, run.mid));
    runs.push(run);
  });
  const out = [...at];
  for (const run of runs) for (let j = 0; j < run.n; j++) out[order[run.from + j].i] = run.mid + (j - (run.n - 1) / 2) * pitch;
  return out;
}

/** The longest of 1, 2 or 5 times a power of ten that fits in `most`. */
export function niceLength(most: number): number {
  const e = Math.floor(Math.log10(most));
  return ([5, 2, 1].find((m) => m * 10 ** e <= most) ?? 1) * 10 ** e;
}
