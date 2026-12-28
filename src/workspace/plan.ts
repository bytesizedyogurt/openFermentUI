// What the sheet draws for a record: the plant with its areas closed, the plant with every unit open, or one area
// with its ties to the rest. A plan depends on the record's connections and on the scope only. No reading, lens, run
// or selection enters it, so none of them moves anything on the sheet.
import { type FlowsheetSheet, type SheetArea, type SheetStream, type SheetUnit, type UtilityLoop } from '@/lib/sheet';
import { EQUIPMENT, type EquipmentSymbol } from './Equipment';
import { corridors, gridOf, layered, longestRun, tidy, type Box, type LayoutEdge, type LayoutNode, type Pt } from './layout';
import { loopHere, loopPlan } from './loopPlan';
import { LEAST_WORDS, overview, type Tie } from './overview';
import type { Shapes } from './shape';
import { CHAR, LEADING, MONO, TAG_GAP, TAG_H, endLines, endWidth, linkLines, linkSize, wrap } from './text';

export interface Scope {
  /** Only the area shown; null for the plant. */
  area: string | null;
  /** Whether the plant's areas stand closed. */
  grouped: boolean;
  /** The utility loop shown only, by its agent's id. */
  loop?: string | null;
}

export interface PlanNode {
  id: string;
  kind: 'unit' | 'area' | 'end' | 'link';
  box: Box;
  /** The symbol's own place inside the box (units). */
  body: Box;
  /** What selecting it selects. */
  ref: string;
  unit?: SheetUnit;
  area?: SheetArea;
  /** The streams an end or a link stands for. */
  streams?: SheetStream[];
  /** Where a link leads, and the lines that say so. */
  toArea?: string;
  leads?: string[];
  side?: 'in' | 'out';
  /** The height the pipe of an end or a link comes in at. */
  at?: number;
  label: string;
  /** The name in lines short enough to stand whole. */
  lines?: string[];
  /** The equipment a closed area's card shows; `lines` names it. */
  art?: Art;
  /** How many times its symbol's own size a unit is drawn, where it is drawn larger. */
  scale?: number;
  /** A loop's own words for a unit on it. */
  user?: LoopSeat;
  /** The runs of pipe round a unit, near enough for a reading over it to land on. */
  runs?: Box[];
}
/** A piece of equipment on a closed area's card: its place in the card and its scale, and the height of the foot under it, where its name stands. */
export interface Art {
  symbol: EquipmentSymbol;
  x: number;
  y: number;
  k: number;
  foot: number;
}
/** What a unit is to the loop drawn. */
export interface LoopSeat {
  loop: string;
  role: 'supplier' | 'user';
  /** The words that are under the name of a unit with no line to it, or of a supplier whose parts the file lists. */
  words: string[];
  /** Whether the loop's lines run to it in the run on the sheet. */
  counted: boolean;
  /** The run on the sheet has no such unit; the run it is compared with does. */
  absent?: boolean;
}

export interface PlanPipe {
  id: string;
  streams: SheetStream[];
  from: string;
  to: string;
  points: Pt[];
  /** One of its streams returns material to an earlier unit. */
  returns: boolean;
  main: boolean;
  /** Where the arrow along it stands, clear of the pipes that cross it. */
  mid?: Pt;
  /** A line of a utility loop: no stream of the file. */
  line?: LoopLine;
}
export interface LoopLine {
  /** The value it stands for: the loop's supply, its return, or one user's flow. */
  ref: string;
  side: 'supply' | 'return';
  /** The units whose agent runs through it. */
  users: string[];
  /** One unit's own branch: where it meets the riser, and where it meets the unit. */
  branch?: { unit: string; riser: Pt; port: Pt };
}
/** The parts of a loop's drawing alongside its units and its lines. */
export interface LoopScene {
  loop: UtilityLoop;
  /** The run on the sheet has no such loop; the run it is compared with does. */
  gone: boolean;
  /** Where the name of each header begins: over the return, under the supply. */
  supply: Pt;
  back: Pt;
  /** The corner of the loop's load, which stands on the return's way to the supplier, and the width it has there. */
  load: Pt & { w: number };
  /** Where the line that says what the lines depend on ends, along the foot. */
  note: Pt;
  /** Where words stand for a supplier the file does not name. */
  source: Box | null;
}

export interface Plan {
  key: string;
  scope: Scope;
  nodes: PlanNode[];
  pipes: PlanPipe[];
  frames: { area: SheetArea; box: Box }[];
  loop?: LoopScene;
  /** The text scale the layout left room for; words drawn larger would cover one another. */
  words: number;
  w: number;
  h: number;
}

const END_H = 22;
/** What an arrow along a pipe keeps between itself and a crossing. */
const ARROW_ROOM = 34;
/** Closer than this, a pipe alongside another covers part of its arrow. */
const BESIDE = 16;
/** The head of a frame holds its area's name, clear of the pipes. */
export const FRAME_PAD = { x: 26, top: 112, bottom: 26 };
/**
 * Words keep their size on the glass, so the further off a drawing is read the more of its paper they take. A drawing
 * is laid out to learn its size, again with the room that size asks for, and a last time with what that takes: the text
 * scale at which it fits alongside the side panel of a window of 1280 by 800.
 */
function wordScale(at: (t: number) => { w: number; h: number }, least = 1): number {
  let t = least;
  for (let pass = 0; pass < 2; pass++) {
    const d = at(t);
    t = Math.min(3, Math.max(least, d.w / 780, d.h / 500));
  }
  return t;
}
/** What the words may take over the room they were given before they meet. */
const SLACK = 1.06;

/** An end's place in the layout: its name's width, and a line's height for each line and for a reading under them. Its lines stand evenly about its pipe. */
function endNode(id: string, lines: string[], t: number): LayoutNode {
  const half = Math.max(END_H / 2, (lines.length * LEADING * t) / 2);
  return { id, w: endWidth(lines, t), h: 2 * half + LEADING * t, band: [half, half], stub: true };
}

const nameLines = (u: SheetUnit) => wrap(u.type, Math.max(19, Math.floor((EQUIPMENT[u.symbol].w + 46) / CHAR)));

/** At text scale `t` a unit keeps the width of its tag, less what the gaps alongside it hold, and, above it, the room for a reading. Its name has its own width and height close in. */
function unitNode(u: SheetUnit, t: number | null): LayoutNode {
  const e = EQUIPMENT[u.symbol];
  const lines = nameLines(u);
  const name = Math.max(...lines.map((l) => l.length)) * CHAR * 1.12 - 30;
  const w = Math.max(e.w, name, t ? (u.id.length * MONO + 14) * t - 40 : 0);
  return { id: `unit:${u.id}`, w, h: e.h + TAG_GAP + TAG_H + 8 + lines.length * LEADING, band: e.band, inset: (w - e.w) / 2, head: t ? Math.max(0, 51 * t - 62) : 0 };
}
const bodyOf = (u: SheetUnit, box: Box): Box => {
  const e = EQUIPMENT[u.symbol];
  return { x: box.x + (box.w - e.w) / 2, y: box.y, w: e.w, h: e.h };
};

/** Whether a plant is dense enough, and its groups meaningful enough, to open with its areas closed. */
export const opensGrouped = (sheet: FlowsheetSheet) => sheet.units.length > 24 && sheet.areas.length > 2;

const areaOf = (sheet: FlowsheetSheet) => new Map(sheet.units.map((u) => [u.id, u.area]));
const returning = (sheet: FlowsheetSheet) => new Set(sheet.recycles.flatMap((r) => r.closing));

const byName = <T,>(list: T[], name: (x: T) => string): T[] => [...list].sort((a, b) => name(a).localeCompare(name(b), 'en', { numeric: true }));

/** `shape` is the shape of the stage the drawing is set out for, its width over its height. `beside` is the run this one
 *  is compared with, of the same plant: a loop keeps a seat for every unit that either of the two draws on it. */
export function planOf(sheet: FlowsheetSheet, scope: Scope, shape: Shapes, beside: FlowsheetSheet | null = null): Plan {
  const plan = drawingOf(sheet, scope, shape, beside);
  const lines = plan.pipes.flatMap((p) => p.points.slice(1).map((b, i) => ({ id: p.id, a: p.points[i], b })));
  const all = lines.map(({ a, b }): Box => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) }));
  const nodes = plan.nodes.map((n) => {
    if (n.kind !== 'unit') return n;
    const { x, y, w } = n.body;
    const runs = all.filter((r) => r.y < y && r.y + r.h > y - 160 && r.x + r.w > x - 220 && r.x < x + w + 220);
    return runs.length ? { ...n, runs } : n;
  });
  return { ...plan, nodes, pipes: plan.pipes.map((p) => ({ ...p, mid: clearOf(p, lines) })) };
}

/** The place nearest the middle of a pipe's longest run with no other pipe crossing it, or running close alongside it, there. */
function clearOf(p: PlanPipe, lines: { id: string; a: Pt; b: Pt }[]): Pt {
  const { a, b, length, level } = longestRun(p.points);
  const [along, over] = level ? (['x', 'y'] as const) : (['y', 'x'] as const);
  // What of the run each other pipe takes: a point where one crosses, a stretch where one runs alongside.
  const taken = lines.flatMap((l) => {
    if (l.id === p.id) return [];
    const [lo, hi] = [Math.min(l.a[along], l.b[along]), Math.max(l.a[along], l.b[along])];
    const [near, far] = [Math.min(l.a[over], l.b[over]) - a[over], Math.max(l.a[over], l.b[over]) - a[over]];
    return near < BESIDE && far > -BESIDE ? [[lo, hi]] : [];
  });
  const at = (f: number) => a[along] + (b[along] - a[along]) * f;
  const room = (f: number) => Math.min(ARROW_ROOM, ...taken.map(([lo, hi]) => Math.max(lo - at(f), at(f) - hi, 0)));
  // Within the middle of a run an arrow is looked for first; the ends of a long one serve where the middle is taken.
  const reach = Math.max(0.25, 0.5 - 60 / Math.max(length, 1));
  const tries = Array.from({ length: 17 }, (_, i) => 0.5 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (reach / 8));
  const f = tries.reduce((best, t) => (room(t) > room(best) ? t : best));
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
}

function drawingOf(sheet: FlowsheetSheet, scope: Scope, shape: Shapes, beside: FlowsheetSheet | null): Plan {
  if (scope.loop && loopHere(sheet, beside, scope.loop)) return loopPlan(sheet, beside, scope.loop, shape.loop);
  const aspect = shape.plant;
  // Two records of one plant may list its units and streams in different orders; the drawing takes them by name.
  const s = { ...sheet, units: byName(sheet.units, (u) => u.id), streams: byName(sheet.streams, (x) => x.key) };
  const area = scope.area === null ? null : (sheet.areas.find((a) => a.id === scope.area) ?? null);
  if (area) return areaPlan(s, area, aspect);
  return scope.grouped ? groupedPlan(s, shape) : openPlan(s, aspect);
}

interface Drawn {
  nodes: PlanNode[];
  pipes: PlanPipe[];
  w: number;
  h: number;
}

/** One group of units with its feeds, its products and its ties. `ties` draws a tie as a labelled end or as a bare port on the frame. */
function drawUnits(sheet: FlowsheetSheet, units: SheetUnit[], ties: 'ends' | 'ports', aspect: number, t = 1.6): Drawn {
  const here = new Set(units.map((u) => u.id));
  const back = returning(sheet);
  const main = new Set(sheet.mainRoute?.streamKeys ?? []);
  const areas = areaOf(sheet);
  const nodes: LayoutNode[] = units.map((u) => unitNode(u, ties === 'ends' ? t : null));
  const edges: LayoutEdge[] = [];
  const meta = new Map<string, Omit<PlanNode, 'box' | 'body'>>();
  for (const u of units) meta.set(`unit:${u.id}`, { id: `unit:${u.id}`, kind: 'unit', ref: `unit:${u.id}`, unit: u, label: u.id, lines: nameLines(u) });
  const streams = sheet.streams.filter((s) => (s.from && here.has(s.from)) || (s.to && here.has(s.to)));
  for (const s of streams) {
    const inHere = !!s.to && here.has(s.to);
    const outHere = !!s.from && here.has(s.from);
    if (inHere && outHere) {
      if (s.from !== s.to) edges.push({ id: s.key, from: `unit:${s.from}`, to: `unit:${s.to}`, main: main.has(s.key) });
      continue;
    }
    const side = inHere ? 'in' : 'out';
    const other = inHere ? s.from : s.to;
    const tied = other ? areas.get(other) : undefined;
    const node = `${tied ? 'link' : 'end'}:${side}:${s.key}`;
    const name = tied ? linkLines(s, sheet.areas.find((a) => a.id === tied)?.label ?? tied, side) : { lines: endLines(s) };
    const label = tied ? s.id || s.key : name.lines.join(' ');
    const edge = inHere ? ('left' as const) : ('right' as const);
    let half = 0;
    if (!('leads' in name)) nodes.push(endNode(node, name.lines, t));
    else if (ties === 'ports') nodes.push({ id: node, w: 2, h: 4, band: [2, 2], edge });
    else {
      // The pennant stands evenly about its pipe, with the area's name under it.
      const size = linkSize(name.lines, name.leads, t);
      half = size.h / 2;
      nodes.push({ id: node, w: size.w, h: size.h + size.foot, band: [half, half], edge });
    }
    meta.set(node, { id: node, kind: tied ? 'link' : 'end', ref: `stream:${s.key}`, streams: [s], toArea: tied, side, label, ...name, at: half });
    edges.push(
      inHere
        ? { id: s.key, from: node, to: `unit:${s.to}`, main: main.has(s.key) }
        : { id: s.key, from: `unit:${s.from}`, to: node, main: main.has(s.key) },
    );
  }
  const l = layered(nodes, edges, { aspect, ported: ties === 'ports' });
  const byKey = new Map(streams.map((s) => [s.key, s]));
  const drawn: PlanNode[] = [];
  for (const [id, m] of meta) {
    const box = l.boxes.get(id);
    if (box) drawn.push({ ...m, box, body: m.unit ? bodyOf(m.unit, box) : box, ...(m.kind === 'link' ? { at: box.y + m.at! } : m.lines && m.kind === 'end' ? { at: box.y + (box.h - LEADING * t) / 2 } : {}) });
  }
  const pipes: PlanPipe[] = edges.flatMap((e) => {
    const r = l.routes.get(e.id);
    const s = byKey.get(e.id);
    return r && s ? [{ id: `pipe:${e.id}`, streams: [s], from: e.from, to: e.to, points: r.points, returns: back.has(e.id), main: !!e.main }] : [];
  });
  return { nodes: drawn, pipes, w: l.w, h: l.h };
}

const shift = (d: Drawn, dx: number, dy: number): Drawn => ({
  ...d,
  nodes: d.nodes.map((n) => ({ ...n, box: { ...n.box, x: n.box.x + dx, y: n.box.y + dy }, body: { ...n.body, x: n.body.x + dx, y: n.body.y + dy }, ...(n.at === undefined ? {} : { at: n.at + dy }) })),
  pipes: d.pipes.map((p) => ({ ...p, points: p.points.map((q) => ({ x: q.x + dx, y: q.y + dy })) })),
});

function areaPlan(sheet: FlowsheetSheet, area: SheetArea, aspect: number): Plan {
  const mine = new Set(area.unitIds);
  const units = sheet.units.filter((u) => mine.has(u.id));
  const t = wordScale((x) => drawUnits(sheet, units, 'ends', aspect, x));
  const d = drawUnits(sheet, units, 'ends', aspect, t);
  return { key: `area:${area.id}`, scope: { area: area.id, grouped: false }, nodes: d.nodes, pipes: d.pipes, frames: [], words: t * SLACK, w: d.w, h: d.h };
}

/** Every unit, each area in its own frame, the pipes between areas in the corridors the frames leave. */
function openPlan(sheet: FlowsheetSheet, aspect: number): Plan {
  const scope = { area: null, grouped: false };
  const key = 'plant:open';
  if (sheet.areas.length < 2) {
    const t = wordScale((x) => drawUnits(sheet, sheet.units, 'ends', aspect, x));
    const d = drawUnits(sheet, sheet.units, 'ends', aspect, t);
    return { key, scope, nodes: d.nodes, pipes: d.pipes, frames: [], words: t * SLACK, w: d.w, h: d.h };
  }
  const drawn = new Map(sheet.areas.map((a) => [a.id, drawUnits(sheet, sheet.units.filter((u) => a.unitIds.includes(u.id)), 'ports', aspect)]));
  const frames = sheet.areas.map((a) => {
    const d = drawn.get(a.id)!;
    return { id: a.id, w: Math.max(d.w, 160) + 2 * FRAME_PAD.x, h: d.h + FRAME_PAD.top + FRAME_PAD.bottom };
  });
  const areas = areaOf(sheet);
  const ports = new Map<string, { out?: PlanNode; in?: PlanNode }>();
  for (const d of drawn.values())
    for (const n of d.nodes)
      if (n.kind === 'link') ports.set(n.streams![0].key, { ...ports.get(n.streams![0].key), [n.side!]: n });
  const links = sheet.streams.flatMap((s) => {
    const p = ports.get(s.key);
    if (!p?.out || !p.in || !s.from || !s.to) return [];
    return [{ id: s.key, from: areas.get(s.from)!, to: areas.get(s.to)!, yFrom: p.out.box.y + 2 + FRAME_PAD.top, yTo: p.in.box.y + 2 + FRAME_PAD.top }];
  });
  const grid = gridOf(frames, aspect, 70);
  const placed = corridors(frames, grid, links, { head: 34, min: 40 });
  const nodes: PlanNode[] = [];
  const pipes: PlanPipe[] = [];
  const inner = new Map<string, { out?: PlanPipe; in?: PlanPipe }>();
  for (const a of sheet.areas) {
    const box = placed.frames.get(a.id)!;
    const d = shift(drawn.get(a.id)!, box.x + FRAME_PAD.x, box.y + FRAME_PAD.top);
    nodes.push(...d.nodes.filter((n) => n.kind !== 'link'));
    for (const p of d.pipes) {
      const out = p.to.startsWith('link:');
      if (!out && !p.from.startsWith('link:')) pipes.push(p);
      else inner.set(p.streams[0].key, { ...inner.get(p.streams[0].key), [out ? 'out' : 'in']: p });
    }
  }
  for (const [k, p] of inner) {
    const mid = placed.routes.get(k);
    if (!p.out || !p.in || !mid) continue;
    pipes.push({ ...p.out, to: p.in.to, points: tidy([...p.out.points, ...mid.points, ...p.in.points]) });
  }
  return { key, scope, nodes, pipes, frames: sheet.areas.map((a) => ({ area: a, box: placed.frames.get(a.id)! })), words: Infinity, w: placed.w, h: placed.h };
}

/** The plant with its areas closed: the streams between two of them one pipe, the feeds and products of each named by the main route's and then the first by name. No flow is read, so two runs name the same ones. */
function groupedPlan(sheet: FlowsheetSheet, shape: Shapes): Plan {
  const areas = areaOf(sheet);
  const back = returning(sheet);
  const main = new Set(sheet.mainRoute?.streamKeys ?? []);
  const bundles = new Map<string, SheetStream[]>();
  for (const s of sheet.streams) {
    const [a, b] = [s.from ? areas.get(s.from) : undefined, s.to ? areas.get(s.to) : undefined];
    if ((!a && !b) || a === b) continue;
    const k = `${a ?? ''}>${b ?? ''}`;
    bundles.set(k, [...(bundles.get(k) ?? []), s]);
  }
  const ties = [...bundles].flatMap(([k, list]): Tie[] => {
    const [from, to] = k.split('>').map((a) => a || null);
    const tie = (id: string, streams: SheetStream[]): Tie => ({ id, from, to, streams, main: streams.some((s) => main.has(s.key)), returns: streams.some((s) => back.has(s.key)) });
    if (from && to) return [tie(`bundle:${k}`, list)];
    const sorted = [...list].sort((x, y) => Number(main.has(y.key)) - Number(main.has(x.key)));
    const groups = sorted.length <= 2 ? sorted.map((s) => [s]) : [sorted.slice(0, 1), sorted.slice(1)];
    return groups.map((g) => tie(`bundle:end:${from ? 'out' : 'in'}:${from ?? to}:${g[0].key}`, g));
  });
  const at = (t: number) => overview(sheet, ties, shape.wide, shape.plant, t);
  const t = wordScale(at, LEAST_WORDS);
  return { key: 'plant:grouped', scope: { area: null, grouped: true }, ...at(t), frames: [], words: t * SLACK };
}

/** The box a set of refs covers on the plan, or null when none is drawn; a unit inside a closed area is that area. */
export function boundsOf(plan: Plan, refs: Iterable<string>, areas: Map<string, string>): Box | null {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const grow = (x: number, y: number) => {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  };
  for (const ref of refs) {
    const node = nodeFor(plan, ref, areas);
    if (node) {
      grow(node.box.x, node.box.y);
      grow(node.box.x + node.box.w, node.box.y + node.box.h);
      continue;
    }
    const pipe = pipeFor(plan, ref);
    if (pipe) pipe.points.forEach((p) => grow(p.x, p.y));
    const frame = plan.frames.find((f) => `area:${f.area.id}` === ref);
    if (frame) {
      grow(frame.box.x, frame.box.y);
      grow(frame.box.x + frame.box.w, frame.box.y + frame.box.h);
    }
  }
  return x1 < x0 ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export function nodeFor(plan: Plan, ref: string, areas: Map<string, string>): PlanNode | undefined {
  const own = plan.nodes.find((n) => (n.kind === 'unit' || n.kind === 'area') && n.ref === ref);
  if (own || !ref.startsWith('unit:')) return own;
  const area = areas.get(ref.slice(5));
  return plan.nodes.find((n) => n.kind === 'area' && n.ref === `area:${area}`);
}

export const pipeFor = (plan: Plan, ref: string): PlanPipe | undefined =>
  ref.startsWith('stream:') ? plan.pipes.find((p) => p.streams.some((s) => `stream:${s.key}` === ref)) : undefined;
