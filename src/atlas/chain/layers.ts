// One view of a chain as the map draws it: each layer in shares of its own largest number, each thing with the key that opens
// what it rests on. The map learns no good, no country and no unit here.
import type { LatLon, MapLayer, MapThing } from '../contract';
import type { Layer, Opens, Show, View, ViewId } from './types';
import { dateOf, sift, stands, type Dated, type Kept } from './asof';
import { kmBetween, numberOf, type Book } from './work';

const at = ([longitude, latitude]: [number, number]): LatLon => ({ longitude, latitude });
/** The rows of a layer that say something, each with its share of the largest. */
function things(book: Book, table: string, column: string, show: Show, but?: string, only?: string[]): (MapThing & { value: number | null })[] {
  const t = book.table(table);
  const { column: c } = book.column(t, column);
  const all = t.rows.filter((r) => !r.apart && book.at(r) && r.id !== but && (!only || only.includes(r.id))).map((r) => ({ r, f: book.cell(table, r.id, column, show) }));
  const most = Math.max(...all.map(({ f }) => f.value ?? 0));
  // On the map a county goes by its name alone.
  const suffix = new RegExp(` ${t.row}$`, 'i');
  return all
    .filter(({ f }) => f.value !== 0)
    .map(({ r, f }) => ({
      id: f.id,
      name: r.name.replace(suffix, ''),
      at: at(book.at(r)!),
      share: f.value === null ? null : f.value / most,
      value: f.value,
      short: f.value === null ? '' : f.number,
      says: f.value === null ? `${r.of ? `${r.of}, ${r.name}` : r.name}: ${t.blank ?? 'unpublished'}` : `${r.of ? `${r.of}, ${r.name}` : r.name}: ${f.words}, ${c.when ?? t.when}`,
    }));
}
/** Which month a view that goes by the month shows: the one its address names, else the one it opens on. */
export const monthOf = (view: View, tab?: string): string | undefined => view.month && (/^m(0[1-9]|1[0-2])$/.test(tab ?? '') ? tab : view.month);
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthName = (key: string) => MONTHS[Number(key.slice(1)) - 1];

export interface Key {
  id: string;
  as: Layer['as'];
  says: string;
  /** Whose figures: publisher and address. */
  by?: { name: string; url: string };
  steps?: string[];
  /** Some of it is hatched, and why. */
  holes?: string;
  /** What one drawn size stands for: the largest of the layer, or a round number near it. */
  size?: { share: number; words: string };
  ink?: 'drawn' | 'grown';
}
/** A round number not above the largest, for the key. */
const round = (v: number) => {
  const p = 10 ** Math.floor(Math.log10(v));
  return [5, 2.5, 2, 1].map((x) => x * p).find((x) => x <= v)!;
};
/** A size in the words of the key: a thousand thousands is a million. */
const sized = (v: number, unit: string) => (v >= 1000 && unit.startsWith('thousand ') ? `${numberOf(v / 1000)} million ${unit.slice(9)}` : `${numberOf(v)} ${unit}`);
const layerId = (view: string, tab: string | undefined, i: number) => [view, tab, i].filter((x) => x !== undefined).join('.');

/** The size of a dot that says where a works stands and nothing of how large it is. */
const PLAIN = 0.16;

/** Every layer of a view, with its key. */
/** What a layer rests on. The outlines of areas, railways and rivers are ground, and stand on every day. */
const restsOf = (book: Book, l: Layer): Dated[] =>
  'table' in l ? [dateOf(book.table(l.table).paper.released)] : l.as === 'rings' ? (l.sums?.figures ?? []).map((f) => book.figure(f)) : l.as === 'places' ? [dateOf(book.statement(l.statement).date)] : [];
/** A view's shapes and their key. With a day, those whose evidence had come out by then. */
export function drawn(book: Book, view: View, tabId?: string, day: string | null = null): { layers: MapLayer[]; keys: Key[] } {
  const tab = view.tabs?.find((t) => t.id === tabId) ?? view.tabs?.[0];
  const month = monthOf(view, tabId);
  const all = [...view.layers.map((l, i) => ({ l, id: layerId(view.id, undefined, i) })), ...(tab?.layers ?? []).map((l, i) => ({ l, id: layerId(view.id, tab!.id, i) }))];
  const layers: MapLayer[] = [];
  const keys: Key[] = [];
  for (const { l, id } of all) {
    if (day && restsOf(book, l).some((x) => stands(x, day) !== 'out')) continue;
    const seen = { id, over: l.over, under: l.under };
    const by = 'table' in l ? { name: book.table(l.table).paper.credit, url: book.table(l.table).paper.url } : 'areas' in l ? { name: book.shelf.areas[l.areas].paper.credit, url: book.shelf.areas[l.areas].paper.url } : undefined;
    if (l.as === 'areas') {
      const { step, areas } = book.shelf.areas[l.areas];
      const rows = things(book, l.table, l.each ? month! : l.column, l.show).map((t) => (l.nameless ? { ...t, name: '', short: t.value === null ? '' : `${t.short} ${l.show.unit}` } : t));
      const shown = areas.flatMap((a) => {
        const t = rows.find((r) => r.id.startsWith(`${l.table}/${a.id}/`));
        return t ? [{ ...t, at: at(a.at), rings: a.rings, level: t.value === null ? null : l.steps.filter((s) => t.value! >= s).length }] : [];
      });
      // The nearest are named first, where there is room for some of the names alone.
      const far = new Map(areas.map((a) => [a.rings, kmBetween(book.placeOf('plant'), a.at)]));
      shown.sort((x, y) => far.get(x.rings)! - far.get(y.rings)!);
      layers.push({ ...seen, as: 'areas', ink: l.ink, step, things: shown });
      keys.push({ id, as: l.as, ink: l.ink, says: l.each ? l.key.replace('{month}', monthName(month!)) : l.key, by, steps: l.steps.map((s, i) => (i < l.steps.length - 1 ? `${s} to ${l.steps[i + 1]}` : `${s} or more`)), holes: shown.some((t) => t.level === null) ? (book.table(l.table).blank ?? 'unpublished') : undefined });
    }
    if (l.as === 'outline') {
      const { step, areas } = book.shelf.areas[l.areas];
      const on = areas.filter((a) => !l.only || l.only.includes(a.id));
      layers.push({ ...seen, as: 'outline', strong: !!l.only, step, rings: on.flatMap((a) => a.rings) });
      // One file is credited once.
      if (l.says) keys.push({ id, as: l.as, says: l.says, by: keys.some((k) => k.by?.url === by?.url) ? undefined : by });
    }
    if (l.as === 'lines') {
      const { step, lines = [] } = book.shelf.areas[l.areas];
      layers.push({ ...seen, as: 'lines', step, packed: lines.flatMap((x) => x.packed) });
      keys.push({ id, as: l.as, says: l.key, by });
    }
    if (l.as === 'rings') {
      const sums = l.sums?.figures.map((f) => book.figure(f));
      layers.push({ ...seen, as: 'rings', about: at(book.placeOf('plant')), rings: l.km.map((km, i) => ({ id: sums?.[i]?.id ?? null, km, short: sums?.[i]?.words ?? '', says: sums?.[i] ? `${sums[i].says}: ${sums[i].words}` : `${km} km from the plant` })) });
      if (l.key) keys.push({ id, as: l.as, says: l.key });
    }
    if (l.as === 'dots' || l.as === 'rounds') {
      const rows = things(book, l.table, l.column, l.show, l.as === 'dots' ? l.own : undefined, l.as === 'rounds' ? l.rows : undefined);
      if (l.as === 'dots' && l.plain) {
        layers.push({ ...seen, as: l.as, things: rows.map((r) => ({ ...r, share: PLAIN, short: '' })) });
        keys.push({ id, as: l.as, says: l.key, by, size: { share: PLAIN, words: '' } });
        continue;
      }
      const most = Math.max(...rows.map((r) => r.value ?? 0));
      const one = round(most);
      // One view has one number beside its names, and a dot's is under the pointer.
      layers.push({ ...seen, as: l.as, things: rows.map((r) => ({ ...r, short: '' })) });
      keys.push({ id, as: l.as, says: l.key, by, size: { share: one / most, words: sized(one, l.show.unit) } });
    }
    if (l.as === 'bands') {
      const from = at(l.from.at);
      const rows = things(book, l.table, l.column, l.show);
      const most = Math.max(...rows.map((r) => r.value ?? 0));
      const one = round(most);
      // A stretch from an area to itself has its number alone.
      layers.push({ ...seen, as: 'bands', from, things: rows.map((r) => (Math.hypot(r.at.latitude - from.latitude, r.at.longitude - from.longitude) < 1 ? { ...r, home: true, name: `Stays in ${l.from.name}` } : r)) });
      keys.push({ id, as: l.as, says: l.key, by, size: { share: one / most, words: sized(one, l.show.unit) } });
    }
    if (l.as === 'ways') {
      const t = book.table(l.table);
      const lands = book.countries();
      const all = l.rows.flatMap((id) => {
        const r = t.rows.find((x) => x.id === id);
        const [a, b] = id.split('-').slice(-2).map((x) => lands.get(x));
        return r && a?.at && b?.at ? [{ r, a, b, f: book.cell(l.table, id, l.column, l.show) }] : [];
      });
      const most = Math.max(...all.map(({ f }) => f.value ?? 0));
      const one = round(most);
      // Each country is named once, at the end of its widest way in, or where its ways start when none comes in.
      const named = new Set<string>();
      const once = (name: string) => (named.has(name) ? '' : (named.add(name), name));
      all.sort((x, y) => (y.f.value ?? 0) - (x.f.value ?? 0));
      layers.push({ ...seen, as: 'bands', from: at([0, 0]), things: all.map(({ r, a, b, f }) => ({ id: f.id, name: once(b.name), from: at(a.at!), at: at(b.at!), share: (f.value ?? 0) / most, short: '', says: `${r.of ? `${r.of}, ` : ''}${r.name}: ${f.words}, ${t.when}` })) });
      for (const { a } of all) if (once(a.name)) layers.push({ id: `${id}.${a.id}`, over: l.over, under: l.under, as: 'outline', step: 1, rings: [], name: a.name, at: at(a.at!) });
      keys.push({ id, as: 'bands', says: l.key, by, size: { share: one / most, words: sized(one, l.show.unit) } });
    }
    if (l.as === 'places') {
      layers.push({ ...seen, as: 'places', ink: l.ink, things: l.places.map((p) => ({ id: `say:${l.statement}#${p.name}`, name: p.name, at: at(p.at), share: 1, short: '', says: `${p.name}: ${l.what[0].toLowerCase()}${l.what.slice(1)}` })) });
      if (!keys.some((k) => k.says === l.key)) keys.push({ id, as: l.as, ink: l.ink, says: l.key });
    }
  }
  return { layers, keys };
}

type Near = { key: string; name: string; km: number };
/** For each table the open view draws as dots, its rows closest to the plant in a straight line, without the plant itself.
 *  With a day before the table came out, the rows are held back and counted. */
export function nearest(book: Book, view: View, tabId: string | undefined, day: string | null, n = 5): ({ table: string } & Kept<Near[]>)[] {
  const tab = view.tabs?.find((t) => t.id === tabId) ?? view.tabs?.[0];
  const tables = new Map<string, Kept<Near[]>>();
  for (const l of [...view.layers, ...(tab?.layers ?? [])]) {
    if (l.as !== 'dots' || tables.has(l.table)) continue;
    const rows = book.table(l.table).rows.filter((r) => r.id !== l.own && !r.apart && r.at);
    const near = rows.map((r) => ({ key: `${l.table}/${r.id}/${l.column}`, name: r.of ? `${r.of}, ${r.name}` : r.name, km: book.apart(r) })).sort((a, b) => a.km - b.km).slice(0, n);
    tables.set(l.table, sift(near, () => restsOf(book, l)[0], day));
  }
  return [...tables].flatMap(([table, kept]) => (kept.shown.length + kept.later + kept.undated ? [{ table, ...kept }] : []));
}

/** A box as places the map can be asked to show, close enough together that it opens the way the box runs. One that crosses
 *  the edge of the world has its west east of its east. */
export function placesIn([w, s, e, n]: [number, number, number, number]): LatLon[] {
  const wide = e > w ? e - w : e - w + 360;
  return Array.from({ length: 17 }, (_, i) => ({ longitude: ((w + (i / 16) * wide + 540) % 360) - 180, latitude: i % 2 ? s : n }));
}

// ── heights ──────────────────────────────────────────────────────────
/** The ground across the glass each view opens on. A box opens on what holds it. */
export const kmOf = (o: Opens): number => ('km' in o ? o.km : Math.max(4000, ((o.box[2] - o.box[0]) * Math.cos((((o.box[1] + o.box[3]) / 2) * Math.PI) / 180) * 40_000) / 360));
/** How much further a hand goes than the middle between two views before one gives way to the other. */
const HOLDS = 1.1;
/** The view a height belongs to: the nearest by scale, and the one that stands until the hand is well past the middle. */
export function viewAt(views: View[], km: number, now: ViewId | null): ViewId | null {
  const tall = views.filter((v) => v.id !== 'water').map((v) => ({ id: v.id, km: kmOf(v.opens) })).sort((a, b) => a.km - b.km);
  if (!tall.length) return null;
  const mine = now === 'water' ? 'supply' : now;
  let best = tall[0];
  for (let i = 1; i < tall.length; i++) {
    const middle = Math.sqrt(tall[i - 1].km * tall[i].km);
    const at_ = tall.findIndex((t) => t.id === mine);
    if (km > middle * (at_ < 0 ? 1 : at_ >= i ? 1 / HOLDS : HOLDS)) best = tall[i];
  }
  return now === 'water' && best.id === 'supply' ? 'water' : best.id;
}
