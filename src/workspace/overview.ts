// The plant with its areas closed. The areas on the way from feedstock to product are in a row, folded where the
// stage asks for it; the areas that serve them are in the free places nearest to what they join. Feeds come in at a
// card's left, products leave at its right, a return runs over the top, and everything else runs in the lanes between
// the rows. A place depends on connections and on the stage's shape only, so two runs of one plant draw alike.
import type { FlowsheetSheet, SheetArea, SheetStream, SheetUnit } from '@/lib/sheet';
import { EQUIPMENT, type EquipmentSymbol } from './Equipment';
import { tidy, type Box, type Pt } from './layout';
import type { Art, PlanNode, PlanPipe } from './plan';
import { CHAR, LEADING, MONO, READING, endLines, endWidth, wrap } from './text';

/** The least room a card and the ends alongside it leave for words, as a text scale. */
export const LEAST_WORDS = 1.75;
const CARD = { w: 280, h: 290 };
/** From a card's edge to the end of a feed or a product. */
const LEAD = 46;
const LANE = 19;
/** How far the last reading may stand past its card's edge: the first lane runs further off. */
const EAVE = 22;

/** What words take alongside a card and inside it at text scale `t`. */
function roomFor(t: number) {
  /** How far a feed's or product's words reach over its pipe and under it, where a reading may stand. */
  const over = (x: Tie) => (linesOf(x).length * LEADING * t) / 2;
  const under = (x: Tie) => over(x) + LEADING * t;
  return {
    over,
    under,
    /** At a card's top for its name, its count or what changed in it, one of them in two lines. */
    head: Math.round(58 * t),
    /** At its foot for the name of the equipment it shows. */
    foot: Math.round(2 * LEADING * t + 14),
    /** The heights the ends alongside a card are at, from the card's middle: `own` level with it, the others down on the way in and up on the way out, each clear of the one before. */
    slots(list: Tie[], side: 'in' | 'out', own: number): number[] {
      const out = new Array<number>(list.length).fill(0);
      let [y, last] = [0, own < 0 ? null : list[own]];
      list.forEach((x, i) => {
        if (i === own) return;
        y += Math.max(33 * t, last ? (side === 'in' ? under(last) + over(x) : over(last) + under(x)) + 6 : 0);
        out[i] = side === 'in' ? y : -y;
        last = x;
      });
      return out;
    },
  };
}

export interface Tie {
  id: string;
  /** Areas, or null at the plant's edge. */
  from: string | null;
  to: string | null;
  streams: SheetStream[];
  main: boolean;
  returns: boolean;
}
interface Cell {
  r: number;
  c: number;
}

/** Every way to put `n` things in `m` places, or null when there are too many to try. */
function* placings(places: number[], n: number, taken: number[] = []): Generator<number[]> {
  if (taken.length === n) {
    yield taken;
    return;
  }
  for (const p of places) if (!taken.includes(p)) yield* placings(places, n, [...taken, p]);
}

/** The row, or folded row, of the main areas with the others round it, on the grid that shows largest in a stage of this shape. A grid with a place to spare leaves its last corner free, where the legend stands. */
function arrange(main: string[], rest: string[], ties: Tie[], aspect: number): { cells: Map<string, Cell>; rows: number; cols: number } {
  const n = main.length + rest.length;
  let best: { cells: Map<string, Cell>; rows: number; cols: number } | null = null;
  let score = -1;
  for (let cols = 1; cols <= n; cols++) {
    const folds = Math.max(1, Math.ceil(main.length / cols));
    const rows = Math.max(folds, Math.ceil(n / cols));
    const corner = rows > 1 && rows * cols > n ? rows * cols - 1 : null;
    // Each fold costs a turn of the route, so an unfolded row wins between near equals.
    const size = Math.min(aspect / (cols * (CARD.w + 170) + 170), 1 / (rows * (CARD.h + 90) - 40)) * Math.pow(0.95, folds - 1) * (corner === null ? 0.86 : 1);
    if (size <= score * 1.02) continue;
    const cells = new Map<string, Cell>();
    const way = Array.from({ length: rows * cols }, (_, i) => ({ r: Math.floor(i / cols), c: Math.floor(i / cols) % 2 ? cols - 1 - (i % cols) : i % cols })).filter((p) => p.r * cols + p.c !== corner);
    main.forEach((id, i) => cells.set(id, way[i]));
    const held = new Set([...[...cells.values()].map((p) => p.r * cols + p.c), ...(corner === null ? [] : [corner])]);
    const free = Array.from({ length: rows * cols }, (_, i) => i).filter((i) => !held.has(i));
    const at = (i: number): Cell => ({ r: Math.floor(i / cols), c: i % cols });
    const far = (a: Cell, b: Cell) => Math.abs(a.c - b.c) + 1.2 * Math.abs(a.r - b.r) + (a.r === b.r && b.c < a.c ? 1.1 : 0) + (Math.abs(a.r - b.r) > 1 ? 1.5 : 0);
    const cost = (put: number[]) => {
      const where = new Map([...cells, ...rest.map((id, i) => [id, at(put[i])] as const)]);
      const joined = ties.reduce((sum, t) => (t.from && t.to ? sum + far(where.get(t.from)!, where.get(t.to)!) : sum), 0);
      // What joins nothing stands low and to the right, out of the route's way.
      return joined + put.reduce((sum, i) => sum + 0.02 * (rows - 1 - at(i).r) + 0.01 * (cols - 1 - at(i).c), 0);
    };
    let chosen: number[] = [];
    if (rest.length <= 5 && free.length <= 8) {
      let least = Infinity;
      for (const put of placings(free, rest.length)) {
        const v = cost(put);
        if (v < least - 1e-9) [least, chosen] = [v, put];
      }
    } else chosen = free.slice(-rest.length);
    rest.forEach((id, i) => cells.set(id, at(chosen[i])));
    [score, best] = [size, { cells, rows, cols }];
  }
  return best!;
}

/** The equipment a card shows: the kind the service names first for the area, or the one there are most of. */
function lead(a: SheetArea, units: SheetUnit[]): SheetUnit {
  const count = (u: SheetUnit) => units.filter((x) => x.symbol === u.symbol).length;
  return units.find((u) => u.type === a.leading[0]) ?? units.reduce((x, y) => (count(y) > count(x) ? y : x));
}
/** It is based on the floor of its card, as large as the card lets it. */
function artOf(symbol: EquipmentSymbol, room: Box): Omit<Art, 'foot'> {
  const e = EQUIPMENT[symbol];
  const k = Math.min(1.75, room.w / e.w, room.h / e.h);
  return { symbol, x: room.x + (room.w - e.w * k) / 2, y: room.y + room.h - e.h * k, k };
}

type Side = 'top' | 'bottom';
interface Port {
  tie: Tie;
  /** Where the pipe goes from here, for the ports' order. */
  toward: number;
  /** Straight up or down to the next card. */
  straight: boolean;
  set: (x: number) => void;
}
interface Run {
  tie: Tie;
  out: Side;
  in: Side;
  /** The lanes it runs in, by the row under each, and the gutter it changes rows in, at its own place there. */
  lanes: number[];
  gutter: number | null;
  track: number;
  xa: number;
  xb: number;
  level: number[];
}

/** `wide` is the shape of the whole window, which says how many areas are in a row; `aspect` is the shape of the room alongside a side panel, which the cards fill; `T` is the text scale the drawing leaves room for. */
export function overview(sheet: FlowsheetSheet, ties: Tie[], wide: number, aspect: number, T: number): { nodes: PlanNode[]; pipes: PlanPipe[]; w: number; h: number } {
  const words = roomFor(T);
  const areaOf = new Map(sheet.units.map((u) => [u.id, u.area]));
  const route = [...new Set((sheet.mainRoute?.unitIds ?? []).map((u) => areaOf.get(u)).filter((a): a is string => !!a))];
  const ids = sheet.areas.map((a) => a.id);
  const main = route.length ? route.filter((a) => ids.includes(a)) : ids;
  const { cells, rows, cols } = arrange(main, ids.filter((a) => !main.includes(a)), ties, wide);
  const at = (id: string) => cells.get(id)!;
  const inner = ties.filter((t) => t.from && t.to);
  const feeds = (id: string) => ties.filter((t) => t.to === id && !t.from);
  const products = (id: string) => ties.filter((t) => t.from === id && !t.to);

  // ── the gutters are as wide as the words in them ──
  const gutter = Array.from({ length: cols + 1 }, (_, g): number => (g === 0 || g === cols ? 24 : 96));
  /** The width words take at each side of a gutter in one row: products from the left, feeds from the right. */
  const said = Array.from({ length: cols + 1 }, () => Array.from({ length: rows }, () => ({ left: 0, right: 0 })));
  for (const id of ids) {
    const { r, c } = at(id);
    for (const [g, list, side] of [[c, feeds(id), 'right'], [c + 1, products(id), 'left']] as const)
      for (const t of list) {
        const w = LEAD + endWidth(linesOf(t), T);
        const read = Math.max(w, LEAD + 14 + READING * MONO * T);
        said[g][r][side] = Math.max(said[g][r][side], read);
        // At the drawing's own edges the reading a lens writes under a name counts as well: nothing beyond gives it room.
        gutter[g] = Math.max(gutter[g], g === 0 || g === cols ? read : w + 26);
      }
  }

  // ── which pipes run level, and which take the lanes ──
  const level: Tie[] = [];
  const runs: Run[] = [];
  for (const t of inner) {
    const [a, b] = [at(t.from!), at(t.to!)];
    const beside = a.r === b.r && Math.abs(a.c - b.c) === 1;
    const twin = inner.some((o) => o.from === t.to && o.to === t.from);
    if (beside && (b.c > a.c || !twin)) {
      level.push(t);
      continue;
    }
    const over = a.r === b.r && b.c < a.c;
    const down = b.r > a.r || (a.r === b.r && !over);
    const [out, into]: [Side, Side] = a.r === b.r ? (over ? ['top', 'top'] : ['bottom', 'bottom']) : down ? ['bottom', 'top'] : ['top', 'bottom'];
    const first = out === 'top' ? a.r : a.r + 1;
    const last = into === 'top' ? b.r : b.r + 1;
    runs.push({ tie: t, out, in: into, lanes: first === last ? [first] : [first, last], gutter: null, track: 0, xa: 0, xb: 0, level: [] });
  }
  // A pipe that changes rows does it in the gutter near either end where the fewest words are in its way, on a line that
  // no other pipe and no name shares; the gutter widens by what that takes.
  const rowsOf = (r: Run) => Array.from({ length: Math.abs(r.lanes[1] - r.lanes[0]) }, (_, i) => Math.min(...r.lanes) + i);
  const wordsAt = (g: number, crossed: number[], side: 'left' | 'right') => Math.max(0, ...crossed.map((r) => said[g][r][side]));
  const turning: Run[][] = gutter.map(() => []);
  for (const r of runs.filter((x) => x.lanes.length === 2)) {
    const [a, b] = [at(r.tie.from!).c, at(r.tie.to!).c];
    const crossed = rowsOf(r);
    const cost = (g: number) => wordsAt(g, crossed, 'left') + wordsAt(g, crossed, 'right') + turning[g].length * LANE + 0.6 * (CARD.w + 96) * (Math.abs(g - 0.5 - a) + Math.abs(g - 0.5 - b)) + (g === 0 || g === cols ? 40 : 0);
    r.gutter = [...new Set([b, b + 1, a, a + 1])].reduce((x, y) => (cost(y) < cost(x) - 1e-9 ? y : x));
    turning[r.gutter].push(r);
  }
  /** From a gutter's left edge to the first line that turns in it. */
  const inset = turning.map((list, g) => {
    if (!list.length) return 0;
    const crossed = [...new Set(list.flatMap(rowsOf))];
    const [left, right] = [Math.max(16, wordsAt(g, crossed, 'left') + 14), Math.max(16, wordsAt(g, crossed, 'right') + 14)];
    const took = left + (list.length - 1) * LANE + right;
    const more = Math.max(0, gutter[g] - took);
    gutter[g] = Math.max(gutter[g], took);
    return left + (wordsAt(g, crossed, 'left') ? (wordsAt(g, crossed, 'right') ? more / 2 : more * 0.7) : wordsAt(g, crossed, 'right') ? more * 0.3 : more / 2);
  });

  // ── heights: the lanes hold what runs in them, and the cards take what is left of the stage ──
  const straight = (r: Run) => at(r.tie.from!).c === at(r.tie.to!).c && r.lanes.length === 1 && at(r.tie.from!).r !== at(r.tie.to!).r;
  const laneOf = Array.from({ length: rows + 1 }, (_, l) => runs.filter((r) => !straight(r) && r.lanes.includes(l)));
  const laneH = laneOf.map((l, i) => (l.length ? (l.length - 1) * LANE + 74 : i === 0 || i === rows ? 8 : 64));
  const between = gutter.reduce((a, b) => a + b, 0);
  const lanes = laneH.reduce((a, b) => a + b, 0);
  const extent = (list: Tie[], side: 'in' | 'out') => words.slots(list, side, -1).map((h, i) => Math.abs(h) + (side === 'in' ? words.under(list[i]) : words.over(list[i])));
  const reach = Math.max(0, ...ids.flatMap((id) => [...extent(feeds(id), 'in'), ...extent(products(id), 'out')]));
  let cardW = CARD.w;
  let cardH = Math.max(CARD.h, 2 * (reach - EAVE));
  const across = () => (cols * cardW + between) / aspect;
  const down = () => rows * cardH + lanes;
  if (across() > down()) cardH = Math.max(cardH, Math.min(cardW * 1.3, cardH + (across() - down()) / rows));
  else cardW = Math.min(cardH * 1.35, cardW + ((down() - across()) * aspect) / cols);
  // A stage wider or taller still spreads the gutters and the lanes.
  if (across() > down()) {
    const more = (across() - down()) / Math.max(1, rows + 1);
    laneH.forEach((h, i) => (laneH[i] = h + Math.min(more, i === 0 || i === rows ? 0 : 60)));
  } else {
    const more = Math.min(70, ((down() - across()) * aspect) / Math.max(1, cols - 1));
    gutter.forEach((g, i) => i > 0 && i < cols && (gutter[i] = g + more));
  }
  const colX: number[] = [];
  let x = gutter[0];
  for (let c = 0; c < cols; c++) {
    colX.push(x);
    x += cardW + gutter[c + 1];
  }
  const rowY: number[] = [];
  let y = laneH[0];
  for (let r = 0; r < rows; r++) {
    rowY.push(y);
    y += cardH + laneH[r + 1];
  }
  const box = (id: string): Box => ({ x: colX[at(id).c], y: rowY[at(id).r], w: cardW, h: cardH });

  // ── where each pipe meets the top or the foot of a card ──
  // The foot of one card and the top of the card under it share their places, so no pipe comes down on the line another
  // goes up, and one that runs straight between them meets both at the same place.
  const ports = new Map<string, Port[]>();
  const facing = (id: string, side: Side): string => {
    const { r, c } = at(id);
    return `${side === 'top' ? r : r + 1}:${c}`;
  };
  const port = (key: string, p: Port) => ports.set(key, [...(ports.get(key) ?? []), p]);
  for (const r of runs) {
    const [a, b] = [at(r.tie.from!), at(r.tie.to!)];
    if (straight(r)) port(facing(r.tie.from!, r.out), { tie: r.tie, toward: 0, straight: true, set: (v) => (r.xa = r.xb = v) });
    else {
      port(facing(r.tie.from!, r.out), { tie: r.tie, toward: b.c - a.c, straight: false, set: (v) => (r.xa = v) });
      port(facing(r.tie.to!, r.in), { tie: r.tie, toward: a.c - b.c, straight: false, set: (v) => (r.xb = v) });
    }
  }
  for (const [key, list] of ports) {
    const c = Number(key.slice(key.indexOf(':') + 1));
    const sorted = [...list].sort((p, q) => p.toward - q.toward || Number(q.straight) - Number(p.straight) || p.tie.id.localeCompare(q.tie.id));
    const step = Math.min(46, (cardW * 0.8) / Math.max(1, sorted.length));
    // What runs straight keeps to the middle of both cards; the others are based on the side they go to.
    const mids = sorted.flatMap((p, i) => (p.straight ? [i] : []));
    const middle = mids.length ? (mids[0] + mids[mids.length - 1]) / 2 : (sorted.length - 1) / 2;
    // Many on one side would pass the card's corner, so all of them move over by what that takes.
    const room = cardW * 0.45;
    const [first, last] = [-middle * step, (sorted.length - 1 - middle) * step];
    const by = Math.max(0, -room - first) - Math.max(0, last - room);
    sorted.forEach((p, i) => p.set(colX[c] + cardW / 2 + (i - middle) * step + by));
  }

  // ── the order of the lanes that crosses least ──
  let lane = 0;
  const laneY: number[] = laneH.map((h, i) => {
    const top = lane;
    lane += h + (i < rows ? cardH : 0);
    return top;
  });
  /** Where a run turns. The one that comes from furthest left turns furthest left when it goes up, and the other way down. */
  turning.forEach((list, g) => [...list].sort((p, q) => p.xa - q.xa || p.tie.id.localeCompare(q.tie.id)).forEach((r, i) => (r.track = (g === 0 ? 0 : colX[g - 1] + cardW) + inset[g] + i * LANE)));
  const place = (order: Run[][]) =>
    order.forEach((list, l) =>
      list.forEach((r, i) => {
        r.level[r.lanes.indexOf(l)] = laneY[l] + laneH[l] / 2 + (i - (list.length - 1) / 2) * LANE;
      }),
    );
  const pathOfRun = (r: Run): Pt[] => {
    const [a, b] = [box(r.tie.from!), box(r.tie.to!)];
    const ya = r.out === 'top' ? a.y : a.y + a.h;
    const yb = r.in === 'top' ? b.y : b.y + b.h;
    if (straight(r)) return [{ x: r.xa, y: ya }, { x: r.xb, y: yb }];
    const mid = r.gutter === null ? [] : [{ x: r.track, y: r.level[0] }, { x: r.track, y: r.level[1] }];
    return tidy([{ x: r.xa, y: ya }, { x: r.xa, y: r.level[0] }, ...mid, { x: r.xb, y: r.level[r.level.length - 1] }, { x: r.xb, y: yb }]);
  };
  const order = laneOf.map((l) => [...l]);
  place(order);
  const total = () => {
    const paths = runs.map(pathOfRun);
    return paths.reduce((n, p, i) => n + paths.slice(i + 1).reduce((m, q) => m + crossingsOf(p, q), 0) + 1e-5 * lengthOf(p), 0);
  };
  order.forEach((list, l) => {
    if (list.length < 2) return;
    let [least, kept] = [Infinity, list];
    for (const put of list.length <= 6 ? placings(list.map((_, i) => i), list.length) : []) {
      order[l] = put.map((i) => list[i]);
      place(order);
      const v = total();
      if (v < least - 1e-9) [least, kept] = [v, order[l]];
    }
    order[l] = kept;
    place(order);
  });

  // ── what is drawn ──
  const nodes: PlanNode[] = [];
  const pipes: PlanPipe[] = [];
  const label = new Map<string, SheetArea>(sheet.areas.map((a) => [a.id, a]));
  for (const id of ids) {
    const b = box(id);
    const a = label.get(id)!;
    const units = sheet.units.filter((u) => u.area === id);
    const shown = lead(a, units);
    const room = { x: 22, y: words.head, w: b.w - 44, h: b.h - words.head - words.foot };
    nodes.push({ id: `area:${id}`, kind: 'area', ref: `area:${id}`, area: a, label: a.label, box: b, body: b, art: { ...artOf(shown.symbol, room), foot: words.foot }, lines: wrap(shown.type, Math.floor((b.w - 24) / (CHAR * T))) });
  }
  const pipe = (t: Tie, from: string, to: string, points: Pt[]) => pipes.push({ id: t.id, streams: t.streams, from, to, points, returns: t.returns, main: t.main });
  for (const t of level) {
    const [a, b] = [box(t.from!), box(t.to!)];
    const right = b.x > a.x;
    const mid = a.y + a.h / 2;
    pipe(t, `area:${t.from}`, `area:${t.to}`, [{ x: right ? a.x + a.w : a.x, y: mid }, { x: right ? b.x : b.x + b.w, y: mid }]);
  }
  for (const r of runs) pipe(r.tie, `area:${r.tie.from}`, `area:${r.tie.to}`, pathOfRun(r));
  for (const id of ids) {
    const b = box(id);
    const mid = b.y + b.h / 2;
    const stand = (list: Tie[], side: 'in' | 'out') => {
      // The route's own feed or product runs level with it; the others are below on the way in, above on the way out.
      const taken = level.some((t) => (side === 'in' ? (t.to === id && box(t.from!).x < b.x) || (t.from === id && box(t.to!).x < b.x) : (t.from === id && box(t.to!).x > b.x) || (t.to === id && box(t.from!).x > b.x)));
      const own = taken ? -1 : list.findIndex((t) => t.main);
      const stands = words.slots(list, side, own);
      list.forEach((t, i) => {
        const h = mid + stands[i];
        const lines = linesOf(t);
        const w = endWidth(lines, T);
        const x0 = side === 'in' ? b.x - LEAD : b.x + b.w + LEAD;
        const node = `end:${side}:${id}:${t.streams[0].key}`;
        const place: Box = { x: side === 'in' ? x0 - w : x0, y: h - 11, w, h: 22 };
        nodes.push({ id: node, kind: 'end', ref: t.streams.length === 1 ? `stream:${t.streams[0].key}` : `area:${id}`, streams: t.streams, side, label: lines.join(' '), lines, box: place, body: place, at: h });
        if (side === 'in') pipe(t, node, `area:${id}`, [{ x: x0, y: h }, { x: b.x, y: h }]);
        else pipe(t, `area:${id}`, node, [{ x: b.x + b.w, y: h }, { x: x0, y: h }]);
      });
    };
    stand(feeds(id), 'in');
    stand(products(id), 'out');
  }
  return { nodes, pipes, w: x, h: y };
}

const linesOf = (t: Tie): string[] => (t.streams.length === 1 ? endLines(t.streams[0]) : [`${t.streams.length} more`, t.from ? 'products' : 'feeds']);

const lengthOf = (p: Pt[]) => p.slice(1).reduce((n, q, i) => n + Math.abs(q.x - p[i].x) + Math.abs(q.y - p[i].y), 0);
/** How often two routes at right angles cross. */
function crossingsOf(p: Pt[], q: Pt[]): number {
  let n = 0;
  for (let i = 1; i < p.length; i++)
    for (let j = 1; j < q.length; j++) {
      const [a, b, c, d] = [p[i - 1], p[i], q[j - 1], q[j]];
      const flat = Math.abs(a.y - b.y) < 0.01;
      if (flat === Math.abs(c.y - d.y) < 0.01) continue;
      const [h1, h2, v1, v2] = flat ? [a, b, c, d] : [c, d, a, b];
      if (v1.x > Math.min(h1.x, h2.x) + 0.01 && v1.x < Math.max(h1.x, h2.x) - 0.01 && h1.y > Math.min(v1.y, v2.y) + 0.01 && h1.y < Math.max(v1.y, v2.y) - 0.01) n++;
    }
  return n;
}
