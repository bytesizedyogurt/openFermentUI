// The map's own ground (src/atlas/base/*): what the first screen draws with no network. Run by hand when a source is
// raised: `node scripts/atlas-base.mjs [cache folder]`. It fetches public files once into the cache, cuts them to the
// places REGIONS and COUNTIES name, straightens what no scale of the map can show, and writes the files the map imports.
//
//   Natural Earth 1:50 million for the world, 1:10 million round each region: public domain, naturalearthdata.com.
//   US Census Bureau TIGER/Line for a county: public domain (17 U.S.C. 105).
//
// A line is kept as text: longitude and latitude in whole steps of a degree, each as its difference from the one before,
// folded so that a sign needs no character, in base 64 digits of five bits with one bit for "more follows".
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import path from 'node:path';

const CACHE = process.argv[2] ?? path.join(import.meta.dirname, '..', '.cache', 'atlas-base');
const OUT = path.join(import.meta.dirname, '..', 'src', 'atlas', 'base');
const READ = process.env.ATLAS_READ ?? new Date().toISOString().slice(0, 10);

/** Boxes of closer ground, west, south, east, north in degrees: where the directory's places stand. */
const REGIONS = [
  { file: 'region-a', box: [-96.7, 39.8, -90.7, 44.8] },
  { file: 'region-b', box: [-50.7, -25.1, -44.7, -20.1] },
  { file: 'region-c', box: [73.9, 27.0, 79.9, 32.0] },
  { file: 'region-d', box: [146.2, -23.9, 152.2, -18.9] },
];
/** US counties drawn from the Census: FIPS state and county. */
const COUNTIES = [{ file: 'county-a', state: '19', county: '079', name: 'Hamilton County, Iowa' }];
const TIGER = '2024';

const NE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master';
const CENSUS = `https://www2.census.gov/geo/tiger/TIGER${TIGER}`;

mkdirSync(CACHE, { recursive: true });
mkdirSync(OUT, { recursive: true });

function fetched(name, url) {
  const at = path.join(CACHE, name);
  if (!existsSync(at)) execFileSync('curl', ['-sSf', '-o', at, url], { stdio: 'inherit' });
  return at;
}
const layer = (name) => JSON.parse(readFileSync(fetched(`${name}.geojson`, `${NE}/geojson/${name}.geojson`), 'utf8')).features.filter((f) => f.geometry);
const version = readFileSync(fetched('VERSION', `${NE}/VERSION`), 'utf8').trim();

// ── shapes ───────────────────────────────────────────────────────────
const lines = (g) => (g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []);
const polygons = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []);

/** Douglas and Peucker's rule: what lies closer than `tol` degrees of latitude to a straight run is left out. */
function straighten(pts, tol) {
  if (pts.length < 3 || !tol) return pts;
  const c = Math.cos((pts[0][1] * Math.PI) / 180);
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const todo = [[0, pts.length - 1]];
  while (todo.length) {
    const [a, b] = todo.pop();
    const [ax, ay] = [pts[a][0] * c, pts[a][1]];
    const [dx, dy] = [pts[b][0] * c - ax, pts[b][1] - ay];
    const n = dx * dx + dy * dy;
    let far = 0;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const [x, y] = [pts[i][0] * c - ax, pts[i][1] - ay];
      const t = n ? Math.max(0, Math.min(1, (x * dx + y * dy) / n)) : 0;
      const d = (x - t * dx) ** 2 + (y - t * dy) ** 2;
      if (d > far) [far, at] = [d, i];
    }
    if (far > tol * tol) {
      keep[at] = 1;
      todo.push([a, at], [at, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}
const area = (r) => Math.abs(r.reduce((s, p, i) => s + p[0] * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * p[1], 0) / 2) * Math.cos((r[0][1] * Math.PI) / 180);

/** A line cut to a box: the runs inside it. */
function cutLine(pts, [w, s, e, n]) {
  const out = [];
  let run = null;
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]];
    let [t0, t1] = [0, 1];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    let hit = true;
    for (const [p, q] of [[-dx, a[0] - w], [dx, e - a[0]], [-dy, a[1] - s], [dy, n - a[1]]]) {
      if (p === 0) {
        if (q < 0) hit = false;
      } else if (p < 0) t0 = Math.max(t0, q / p);
      else t1 = Math.min(t1, q / p);
    }
    if (!hit || t0 > t1) {
      run = null;
      continue;
    }
    const at = (t) => [a[0] + dx * t, a[1] + dy * t];
    if (!run || t0 > 0) out.push((run = [at(t0)]));
    run.push(at(t1));
    if (t1 < 1) run = null;
  }
  return out.filter((r) => r.length > 1);
}
function cutRing(ring, [w, s, e, n]) {
  let out = ring;
  const sides = [
    [(p) => p[0] >= w, 0, w],
    [(p) => p[0] <= e, 0, e],
    [(p) => p[1] >= s, 1, s],
    [(p) => p[1] <= n, 1, n],
  ];
  for (const [inside, axis, v] of sides) {
    const from = out;
    out = [];
    for (let i = 0; i < from.length; i++) {
      const a = from[(i + from.length - 1) % from.length];
      const b = from[i];
      const cross = () => {
        const t = (v - a[axis]) / (b[axis] - a[axis]);
        return axis ? [a[0] + (b[0] - a[0]) * t, v] : [v, a[1] + (b[1] - a[1]) * t];
      };
      if (inside(b)) {
        if (!inside(a)) out.push(cross());
        out.push(b);
      } else if (inside(a)) out.push(cross());
    }
    if (!out.length) return out;
  }
  return out;
}

// ── writing ──────────────────────────────────────────────────────────
const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
function packer(step) {
  const one = (v) => {
    let n = v < 0 ? -v * 2 - 1 : v * 2;
    let s = '';
    while (n >= 32) {
      s += DIGITS[32 + (n % 32)];
      n = Math.floor(n / 32);
    }
    return s + DIGITS[n];
  };
  return (pts, least = 2) => {
    let [px, py] = [0, 0];
    let s = '';
    let count = 0;
    for (const [lon, lat] of pts) {
      const [x, y] = [Math.round(lon / step), Math.round(lat / step)];
      if (count && x === px && y === py) continue;
      s += one(x - px) + one(y - py);
      [px, py] = [x, y];
      count += 1;
    }
    return count >= least ? s : null;
  };
}
const packLines = (list, tol, pack) => list.map((l) => pack(straighten(l, tol))).filter(Boolean);
/** Rings of one polygon; one too small to see at the map's closest view of this ground is left out. */
const packRings = (rings, tol, pack, least) => {
  const kept = rings.map((r) => (least && area(r) < least ? null : pack(straighten(r, tol), 4)));
  return kept[0] ? kept.filter(Boolean) : null;
};
/** Lines of one kind that meet end to end become one, so a long road is one line. */
function joined(list) {
  const key = (p) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`;
  const ends = new Map();
  const live = new Set();
  const put = (l) => {
    live.add(l);
    for (const p of [l[0], l[l.length - 1]]) ends.set(key(p), [...(ends.get(key(p)) ?? []), l]);
  };
  const drop = (l) => {
    live.delete(l);
    for (const p of [l[0], l[l.length - 1]]) ends.set(key(p), (ends.get(key(p)) ?? []).filter((x) => x !== l));
  };
  list.forEach(put);
  for (const l of list) {
    if (!live.has(l)) continue;
    let on = l;
    for (;;) {
      const tail = on[on.length - 1];
      const next = (ends.get(key(tail)) ?? []).filter((x) => x !== on);
      if (next.length !== 1) break;
      drop(on);
      drop(next[0]);
      const b = key(next[0][0]) === key(tail) ? next[0] : [...next[0]].reverse();
      on = [...on, ...b.slice(1)];
      put(on);
      if (key(on[0]) === key(on[on.length - 1])) break;
    }
  }
  return [...live];
}
const byKind = (features, kind) => {
  const m = new Map();
  for (const f of features) {
    const k = kind(f);
    if (k !== null) m.set(k, [...(m.get(k) ?? []), f]);
  }
  return [...m].sort(([a], [b]) => (a < b ? -1 : 1));
};
const middle = (l) => {
  const len = l.slice(1).map((p, i) => Math.hypot(p[0] - l[i][0], p[1] - l[i][1]));
  let left = len.reduce((a, b) => a + b, 0) / 2;
  for (let i = 0; i < len.length; i++) {
    if (left <= len[i]) {
      const t = len[i] ? left / len[i] : 0;
      return [l[i][0] + (l[i + 1][0] - l[i][0]) * t, l[i][1] + (l[i + 1][1] - l[i][1]) * t];
    }
    left -= len[i];
  }
  return l[0];
};
const reach = (l) => l.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - l[i][0], p[1] - l[i][1]), 0);
const r = (v, n) => Number(v.toFixed(n));
function write(file, body) {
  // One entry a line, so a change to the ground reads as one.
  const text = `{\n${Object.entries(body)
    .map(([k, v]) => `${JSON.stringify(k)}:${Array.isArray(v) && v.length && typeof v[0] === 'object' ? `[\n${v.map((x) => JSON.stringify(x)).join(',\n')}\n]` : JSON.stringify(v)}`)
    .join(',\n')}\n}\n`;
  writeFileSync(path.join(OUT, `${file}.json`), text);
  console.log(`${file}.json ${(text.length / 1000).toFixed(0)} KB`);
}
const naturalEarth = (scale) => ({
  source: `Natural Earth ${scale}`,
  version,
  url: 'https://github.com/nvkelso/natural-earth-vector',
  licence: 'Public domain (naturalearthdata.com/about/terms-of-use)',
  credit: 'Made with Natural Earth',
  read: READ,
});

// ── the world ────────────────────────────────────────────────────────
{
  const step = 0.005;
  const pack = packer(step);
  const tol = 0.011;
  const land = layer('ne_50m_land').flatMap((f) => polygons(f.geometry)).map((p) => packRings(p, tol, pack, 0.003)).filter(Boolean);
  const lakes = byKind(layer('ne_50m_lakes'), (f) => r(f.properties.min_zoom, 1)).map(([min, fs]) => ({ min, rings: fs.flatMap((f) => polygons(f.geometry)).map((p) => packRings(p, tol, pack, 0.004)).filter(Boolean) }));
  const rivers = byKind(layer('ne_50m_rivers_lake_centerlines').filter((f) => /River/.test(f.properties.featurecla)), (f) => r(f.properties.min_zoom, 1)).map(([min, fs]) => ({ min, lines: packLines(joined(fs.flatMap((f) => lines(f.geometry))), tol, pack) }));
  const borders = byKind(layer('ne_50m_admin_0_boundary_lines_land'), (f) => (/International/.test(f.properties.FEATURECLA) ? 'agreed' : 'unsettled')).map(([kind, fs]) => ({ kind, lines: packLines(joined(fs.flatMap((f) => lines(f.geometry))), tol, pack) }));
  const states = packLines(joined(layer('ne_50m_admin_1_states_provinces_lines').flatMap((f) => lines(f.geometry))), tol, pack);
  // kind, name, longitude, latitude, the zoom it shows from, the zoom it goes at
  const words = [
    ...layer('ne_50m_admin_0_countries').filter((f) => f.properties.TYPE !== 'Dependency' && f.properties.MIN_LABEL < 6).map(({ properties: p }) => ['country', p.NAME, r(p.LABEL_X, 2), r(p.LABEL_Y, 2), p.MIN_LABEL, p.MAX_LABEL]),
    ...layer('ne_50m_admin_1_states_provinces').filter((f) => f.properties.name && f.properties.min_label < 7).map(({ properties: p }) => ['state', p.name, r(p.longitude, 2), r(p.latitude, 2), p.min_label, p.max_label]),
    ...layer('ne_50m_populated_places').map(({ properties: p }) => [p.ADM0CAP ? 'capital' : 'town', p.NAME, r(p.LONGITUDE, 3), r(p.LATITUDE, 3), p.MIN_ZOOM ?? p.min_zoom, 20]),
  ].sort((a, b) => a[4] - b[4]);
  write('world', { about: [naturalEarth('1:50 million')], says: '1:50 million', box: [-180, -90, 180, 90], step, land, lakes, rivers, borders, states, words });
}

// ── the regions ──────────────────────────────────────────────────────
const every = (names) => names.flatMap(layer);
const TEN = {
  land: every(['ne_10m_land', 'ne_10m_minor_islands']),
  lakes: every(['ne_10m_lakes', 'ne_10m_lakes_north_america', 'ne_10m_lakes_australia']),
  rivers: every(['ne_10m_rivers_lake_centerlines', 'ne_10m_rivers_north_america', 'ne_10m_rivers_australia']).filter((f) => /River|Canal/.test(f.properties.featurecla)),
  urban: layer('ne_10m_urban_areas'),
  roads: layer('ne_10m_roads').filter((f) => !/Ferry/.test(f.properties.type ?? '') && !/Ferry/.test(f.properties.featurecla)),
  rail: layer('ne_10m_railroads'),
  places: layer('ne_10m_populated_places'),
  borders: layer('ne_10m_admin_0_boundary_lines_land'),
  states: layer('ne_10m_admin_1_states_provinces_lines'),
};
const within = ([w, s, e, n], [x, y]) => x >= w && x <= e && y >= s && y <= n;
for (const { file, box } of REGIONS) {
  const step = 0.0002;
  const pack = packer(step);
  const tol = 0.0004;
  const cut = (fs) => fs.flatMap((f) => lines(f.geometry)).flatMap((l) => cutLine(l, box));
  const cutPolys = (fs, least) => fs.flatMap((f) => polygons(f.geometry)).map((p) => p.map((ring) => cutRing(ring, box)).filter((ring) => ring.length > 3)).filter((p) => p.length).map((p) => packRings(p, tol, pack, least)).filter(Boolean);
  const zoom = (f) => Math.max(5, Math.min(9, Math.round(f.properties.min_zoom)));
  const named = (fs, kind, most, every) => {
    // One word for a river or a road at the middle of each of its longer runs, and none close to another of its name.
    const out = [];
    for (const [name, list] of byKind(fs.filter((f) => f.properties.name), (f) => String(f.properties.name)))
      for (const l of joined(cut(list)).sort((a, b) => reach(b) - reach(a)).slice(0, most)) {
        const at = middle(l);
        if (reach(l) > 0.12 && !out.some((w) => w[1] === name && Math.hypot(w[2] - at[0], w[3] - at[1]) < every)) out.push([kind, name, r(at[0], 4), r(at[1], 4), reach(l) > 1 ? 8 : 9, 20]);
      }
    return out;
  };
  const major = (f) => /Major Highway|Beltway|Bypass|Freeway|Expressway/.test(f.properties.type ?? '') || f.properties.expressway === 1;
  write(file, {
    about: [naturalEarth('1:10 million')],
    says: '1:10 million',
    box,
    step,
    land: cutPolys(TEN.land, 0),
    lakes: [{ min: 6, rings: cutPolys(TEN.lakes, 1e-5) }],
    rivers: byKind(TEN.rivers, zoom).map(([min, fs]) => ({ min, lines: packLines(joined(cut(fs)), tol, pack) })).filter((g) => g.lines.length),
    borders: byKind(TEN.borders, (f) => (/International/.test(f.properties.FEATURECLA) ? 'agreed' : 'unsettled')).map(([kind, fs]) => ({ kind, lines: packLines(joined(cut(fs)), tol, pack) })).filter((g) => g.lines.length),
    states: packLines(joined(cut(TEN.states)), tol, pack),
    urban: cutPolys(TEN.urban, 0),
    roads: byKind(TEN.roads, (f) => (major(f) ? 'main' : 'other')).map(([kind, fs]) => ({ kind, lines: packLines(joined(cut(fs)), tol, pack) })).filter((g) => g.lines.length),
    rail: packLines(joined(cut(TEN.rail)), tol, pack),
    words: [
      ...TEN.places.filter((f) => within(box, f.geometry.coordinates)).map(({ properties: p }) => [p.ADM0CAP ? 'capital' : 'town', p.NAME, r(p.LONGITUDE, 4), r(p.LATITUDE, 4), p.MIN_ZOOM ?? p.min_zoom, 20]),
      ...named(TEN.rivers, 'river', 2, 1),
      ...named(TEN.roads, 'road', 3, 0.7),
    ].sort((a, b) => a[4] - b[4]),
  });
}

// ── the counties ─────────────────────────────────────────────────────
/** The files inside a zip, by the end of their names. */
function unzip(at) {
  const b = readFileSync(at);
  let end = b.length - 22;
  while (b.readUInt32LE(end) !== 0x06054b50) end -= 1;
  const out = {};
  let p = b.readUInt32LE(end + 16);
  for (let i = 0; i < b.readUInt16LE(end + 10); i++) {
    const [method, size, n, x, c, from] = [b.readUInt16LE(p + 10), b.readUInt32LE(p + 20), b.readUInt16LE(p + 28), b.readUInt16LE(p + 30), b.readUInt16LE(p + 32), b.readUInt32LE(p + 42)];
    const name = b.toString('utf8', p + 46, p + 46 + n);
    const start = from + 30 + b.readUInt16LE(from + 26) + b.readUInt16LE(from + 28);
    const raw = b.subarray(start, start + size);
    if (/\.(shp|dbf)$/.test(name)) out[name.slice(-3)] = method ? inflateRawSync(raw) : raw;
    p += 46 + n + x + c;
  }
  return out;
}
/** The shapes of a shapefile whose own box meets `box`, as rings or lines with their fields. */
function shapes(name, folder, box) {
  const { shp, dbf } = unzip(fetched(`${name}.zip`, `${CENSUS}/${folder}/${name}.zip`));
  const fields = [];
  let at = 1;
  for (let p = 32; dbf[p] !== 0x0d; p += 32) {
    fields.push([dbf.toString('latin1', p, p + 11).replace(/\0.*$/, ''), at, dbf[p + 16]]);
    at += dbf[p + 16];
  }
  const [first, wide] = [dbf.readUInt16LE(8), dbf.readUInt16LE(10)];
  const out = [];
  for (let p = 100, i = 0; p < shp.length; i++) {
    const size = shp.readUInt32BE(p + 4) * 2;
    const q = p + 8;
    p = q + size;
    if (shp.readUInt32LE(q) === 0) continue;
    const [w, s, e, n] = [0, 1, 2, 3].map((k) => shp.readDoubleLE(q + 4 + k * 8));
    if (box && (e < box[0] || w > box[2] || n < box[1] || s > box[3])) continue;
    const [parts, points] = [shp.readUInt32LE(q + 36), shp.readUInt32LE(q + 40)];
    const starts = Array.from({ length: parts }, (_, k) => shp.readUInt32LE(q + 44 + k * 4)).concat(points);
    const xy = q + 44 + parts * 4;
    const row = Object.fromEntries(fields.map(([f, o, l]) => [f, dbf.toString('utf8', first + i * wide + o, first + i * wide + o + l).trim()]));
    out.push({ row, parts: starts.slice(0, -1).map((a, k) => Array.from({ length: starts[k + 1] - a }, (_, j) => [shp.readDoubleLE(xy + (a + j) * 16), shp.readDoubleLE(xy + (a + j) * 16 + 8)])) });
  }
  return out;
}
for (const { file, state, county, name } of COUNTIES) {
  const id = `${state}${county}`;
  const step = 0.000005;
  const pack = packer(step);
  const tol = 0.00001;
  const roads = shapes(`tl_${TIGER}_${id}_roads`, 'ROADS');
  const all = roads.flatMap((x) => x.parts.flat());
  const box = [Math.min(...all.map((p) => p[0])), Math.min(...all.map((p) => p[1])), Math.max(...all.map((p) => p[0])), Math.max(...all.map((p) => p[1]))].map((v) => r(v, 4));
  const KIND = { S1100: 'main', S1200: 'main', S1400: 'other', S1500: 'other', S1630: 'other' };
  // Roads carry their name, so a word can stand along them.
  const named = (list, tolerance) => byKind(list, (x) => x.row.FULLNAME).flatMap(([label, fs]) => joined(fs.flatMap((x) => x.parts)).map((l) => [pack(straighten(l, tolerance)), label]).filter(([l]) => l));
  const rail = shapes(`tl_${TIGER}_us_rails`, 'RAILS', box).flatMap((x) => x.parts).flatMap((l) => cutLine(l, box));
  const water = shapes(`tl_${TIGER}_${id}_areawater`, 'AREAWATER').map((x) => x.parts);
  const towns = shapes(`tl_${TIGER}_${state}_place`, 'PLACE', box).filter((x) => within(box, [Number(x.row.INTPTLON), Number(x.row.INTPTLAT)]));
  write(file, {
    about: [{ source: `US Census Bureau, TIGER/Line Shapefiles ${TIGER}: roads, linear water, area water, rails and places, ${name}`, version: TIGER, url: `${CENSUS}/`, licence: 'Public domain (work of the US Government)', credit: `US Census Bureau, TIGER/Line ${TIGER}`, read: READ }],
    says: name,
    box,
    step,
    lakes: [{ min: 9, rings: water.map((p) => packRings(p, tol * 2, pack, 1e-7)).filter(Boolean) }],
    rivers: [{ min: 9, lines: named(shapes(`tl_${TIGER}_${id}_linearwater`, 'LINEARWATER').filter((x) => x.row.FULLNAME), tol * 3) }],
    urban: towns.map((x) => packRings(x.parts.map((ring) => cutRing(ring, box)).filter((ring) => ring.length > 3), tol, pack, 0)).filter(Boolean),
    roads: byKind(roads, (x) => KIND[x.row.MTFCC] ?? null).map(([kind, fs]) => ({ kind, lines: named(fs, tol) })),
    rail: packLines(joined(rail), tol, pack),
    words: towns.map((x) => ['town', x.row.NAME, r(Number(x.row.INTPTLON), 5), r(Number(x.row.INTPTLAT), 5), 9, 20]),
  });
}

// ── what the map finds them by ───────────────────────────────────────
const boxOf = (file) => JSON.parse(readFileSync(path.join(OUT, `${file}.json`), 'utf8')).box;
writeFileSync(
  path.join(OUT, 'index.ts'),
  `// Written by scripts/atlas-base.mjs with the files beside it. Each file is a chunk of its own, loaded when the map comes near.
import type { Ground } from '../map/ground';

export type Box = [west: number, south: number, east: number, north: number];
export interface Held {
  box: Box;
  /** 'region' is drawn at 1:10 million, 'county' from a survey of streets. */
  kind: 'region' | 'county';
  /** The file it stands in, and its relief beside it. */
  name: string;
  load: () => Promise<{ default: unknown }>;
}
export const world = (): Promise<{ default: unknown }> => import('./world.json');
export const HELD: Held[] = [
${[...REGIONS.map((x) => ['region', x.file]), ...COUNTIES.map((x) => ['county', x.file])].map(([kind, file]) => `  { kind: '${kind}', name: '${file}', box: ${JSON.stringify(boxOf(file)).replaceAll(',', ', ')}, load: () => import('./${file}.json') },`).join('\n')}
];
export type { Ground };
`,
);
