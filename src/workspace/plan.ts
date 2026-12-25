// What the sheet draws for a record: the plant with its areas closed, the plant with every unit open, or one area
// with its ties to the rest. A plan depends on the record's connections and on the scope alone. No reading, lens,
// run or selection enters it, so none of them moves anything on the sheet.
import type { FlowsheetSheet, SheetArea, SheetStream, SheetUnit } from '@/lib/sheet';
import { EQUIPMENT } from './Equipment';
import { closing, corridors, gridOf, layered, tidy, type Box, type LayoutEdge, type LayoutNode, type Pt } from './layout';

export interface Scope {
  /** The area shown alone; null for the plant. */
  area: string | null;
  /** Whether the plant's areas stand closed. */
  grouped: boolean;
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
  /** Where a link leads. */
  toArea?: string;
  side?: 'in' | 'out';
  label: string;
  /** An end's name, set in lines short enough to stand whole. */
  lines?: string[];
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
}

export interface Plan {
  key: string;
  scope: Scope;
  nodes: PlanNode[];
  pipes: PlanPipe[];
  frames: { area: SheetArea; box: Box }[];
  /** The text scale the layout left room for; words drawn larger would cover one another. */
  words: number;
  w: number;
  h: number;
}

/** Below a unit's symbol: its tag, then its name. */
export const LABEL_H = 44;
const AREA_W = 192;
const AREA_H = 176;
const END_H = 22;
/** The head of a frame holds its area's name, clear of the pipes. */
export const FRAME_PAD = { x: 26, top: 112, bottom: 26 };
/** The shape a drawing is set out for: the free part of a wide window. */
const ASPECT = 1.8;

const LINE = 14;
/** Cut in the middle, so two long names that begin alike still differ. */
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, Math.ceil(n * 0.6))}…${s.slice(1 - Math.floor(n * 0.4))}` : s);
/** A stream's name in one line, or in two broken at the space nearest its middle. */
function endLines(s: SheetStream): string[] {
  const name = (s.name || s.id || s.key).replace(/_/g, ' ');
  if (name.length <= LINE) return [name];
  const spaces = [...name].flatMap((c, i) => (c === ' ' ? [i] : []));
  if (!spaces.length) return [clip(name, 24)];
  const at = spaces.reduce((a, b) => (Math.abs(b - name.length / 2) < Math.abs(a - name.length / 2) ? b : a));
  return [clip(name.slice(0, at), 24), clip(name.slice(at + 1), 24)];
}
/** The pennant of an off-sheet link: its height, and the line under it that names the other area. */
export const LINK_H = 30;
/**
 * Words keep their size on the glass, so the further off a drawing is read the more of its paper they take. A drawing
 * is laid out once to learn its size and again with this room: the text scale at which it fits a small window.
 */
const wordScale = (d: { w: number; h: number }) => Math.min(2.6, Math.max(1, 0.9 * Math.max(d.w / 800, d.h / 410)));

/** An end's place in the layout: its name's width, and a line's height for each line and for a reading under them. */
const endNode = (id: string, lines: string[], t: number): LayoutNode => ({
  id,
  w: Math.max(46, Math.max(...lines.map((l) => l.length)) * 6.6 * t + 20),
  h: END_H + 13.5 * t * lines.length,
  band: [END_H / 2, END_H / 2],
  stub: true,
});

/** At text scale `t` a unit keeps the width of its tag, less what the gaps beside it hold, and, above it, the room for a reading; at none it carries no words. */
function unitNode(u: SheetUnit, t: number | null): LayoutNode {
  const e = EQUIPMENT[u.symbol];
  const w = Math.max(e.w, t ? (u.id.length * 7.3 + 14) * t - 40 : 0);
  return { id: `unit:${u.id}`, w, h: e.h + LABEL_H, band: e.band, inset: (w - e.w) / 2, head: t ? Math.max(0, 51 * t - 62) : 0 };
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

export function planOf(sheet: FlowsheetSheet, scope: Scope): Plan {
  // Two records of one plant may list its units and streams in different orders; the drawing takes them by name.
  const s = { ...sheet, units: byName(sheet.units, (u) => u.id), streams: byName(sheet.streams, (x) => x.key) };
  const area = scope.area === null ? null : (sheet.areas.find((a) => a.id === scope.area) ?? null);
  if (area) return areaPlan(s, area);
  return scope.grouped ? groupedPlan(s) : openPlan(s);
}

interface Drawn {
  nodes: PlanNode[];
  pipes: PlanPipe[];
  w: number;
  h: number;
}

/** One group of units with its feeds, its products and its ties. `ties` draws a tie as a labelled end or as a bare port on the frame. */
function drawUnits(sheet: FlowsheetSheet, units: SheetUnit[], ties: 'ends' | 'ports', t = 1.6): Drawn {
  const here = new Set(units.map((u) => u.id));
  const back = returning(sheet);
  const main = new Set(sheet.mainRoute?.streamKeys ?? []);
  const areas = areaOf(sheet);
  const nodes: LayoutNode[] = units.map((u) => unitNode(u, ties === 'ends' ? t : null));
  const edges: LayoutEdge[] = [];
  const meta = new Map<string, Omit<PlanNode, 'box' | 'body'>>();
  for (const u of units) meta.set(`unit:${u.id}`, { id: `unit:${u.id}`, kind: 'unit', ref: `unit:${u.id}`, unit: u, label: u.id });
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
    const lines = tied ? undefined : endLines(s);
    const label = lines?.join(' ') ?? (s.id || s.key);
    const edge = inHere ? ('left' as const) : ('right' as const);
    if (lines) nodes.push(endNode(node, lines, t));
    else if (ties === 'ports') nodes.push({ id: node, w: 2, h: 4, band: [2, 2], edge });
    else nodes.push({ id: node, w: Math.max(tied === 'site' ? 17 : 12, Math.min(label.length, 18) + 3) * 6.9 * t, h: Math.max(LINK_H, 18 * t) + 14 * t - 8, band: [LINK_H / 2, LINK_H / 2], edge });
    meta.set(node, { id: node, kind: tied ? 'link' : 'end', ref: `stream:${s.key}`, streams: [s], toArea: tied, side, label, lines });
    edges.push(
      inHere
        ? { id: s.key, from: node, to: `unit:${s.to}`, main: main.has(s.key) }
        : { id: s.key, from: `unit:${s.from}`, to: node, main: main.has(s.key) },
    );
  }
  const l = layered(nodes, edges, { aspect: ASPECT, ported: ties === 'ports' });
  const byKey = new Map(streams.map((s) => [s.key, s]));
  const drawn: PlanNode[] = [];
  for (const [id, m] of meta) {
    const box = l.boxes.get(id);
    if (box) drawn.push({ ...m, box, body: m.unit ? bodyOf(m.unit, box) : box });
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
  nodes: d.nodes.map((n) => ({ ...n, box: { ...n.box, x: n.box.x + dx, y: n.box.y + dy }, body: { ...n.body, x: n.body.x + dx, y: n.body.y + dy } })),
  pipes: d.pipes.map((p) => ({ ...p, points: p.points.map((q) => ({ x: q.x + dx, y: q.y + dy })) })),
});

function areaPlan(sheet: FlowsheetSheet, area: SheetArea): Plan {
  const mine = new Set(area.unitIds);
  const units = sheet.units.filter((u) => mine.has(u.id));
  const t = wordScale(drawUnits(sheet, units, 'ends'));
  const d = drawUnits(sheet, units, 'ends', t);
  return { key: `area:${area.id}`, scope: { area: area.id, grouped: false }, nodes: d.nodes, pipes: d.pipes, frames: [], words: t * 1.06, w: d.w, h: d.h };
}

/** Every unit, each area in a frame of its own, the pipes between areas in the corridors the frames leave. */
function openPlan(sheet: FlowsheetSheet): Plan {
  const scope = { area: null, grouped: false };
  const key = 'plant:open';
  if (sheet.areas.length < 2) {
    const t = wordScale(drawUnits(sheet, sheet.units, 'ends'));
    const d = drawUnits(sheet, sheet.units, 'ends', t);
    return { key, scope, nodes: d.nodes, pipes: d.pipes, frames: [], words: t * 1.06, w: d.w, h: d.h };
  }
  const drawn = new Map(sheet.areas.map((a) => [a.id, drawUnits(sheet, sheet.units.filter((u) => a.unitIds.includes(u.id)), 'ports')]));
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
  const grid = gridOf(frames, 1.7, 70);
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

/** The plant with its areas closed: each a block, the streams between two of them one pipe, its feeds and products named by the main route's and then the first by name. No flow is read, so two runs name the same ones. */
function groupedPlan(sheet: FlowsheetSheet): Plan {
  const areas = areaOf(sheet);
  const back = returning(sheet);
  const main = new Set(sheet.mainRoute?.streamKeys ?? []);
  const nodes: LayoutNode[] = sheet.areas.map((a) => ({ id: `area:${a.id}`, w: AREA_W, h: AREA_H, band: [30, AREA_H - 30] }));
  const meta = new Map<string, Omit<PlanNode, 'box' | 'body'>>();
  for (const a of sheet.areas) meta.set(`area:${a.id}`, { id: `area:${a.id}`, kind: 'area', ref: `area:${a.id}`, area: a, label: a.label });
  const between = new Map<string, SheetStream[]>();
  const outside = new Map<string, SheetStream[]>();
  const put = (m: Map<string, SheetStream[]>, k: string, s: SheetStream) => m.set(k, [...(m.get(k) ?? []), s]);
  for (const s of sheet.streams) {
    const a = s.from ? areas.get(s.from) : undefined;
    const b = s.to ? areas.get(s.to) : undefined;
    if (a && b) {
      if (a !== b) put(between, `${a}>${b}`, s);
    } else if (b) put(outside, `in>${b}`, s);
    else if (a) put(outside, `out>${a}`, s);
  }
  const edges: (LayoutEdge & { streams: SheetStream[] })[] = [];
  for (const [k, list] of between) {
    const [a, b] = k.split('>');
    edges.push({ id: `bundle:${k}`, from: `area:${a}`, to: `area:${b}`, main: list.some((s) => main.has(s.key)), streams: list });
  }
  for (const [k, list] of outside) {
    const [side, a] = k.split('>') as ['in' | 'out', string];
    const sorted = [...list].sort((x, y) => Number(main.has(y.key)) - Number(main.has(x.key)) );
    const named = sorted.length <= 2 ? sorted : sorted.slice(0, 1);
    const rest = sorted.slice(named.length);
    const groups = [...named.map((s) => [s]), ...(rest.length ? [rest] : [])];
    for (const g of groups) {
      const lines = g.length === 1 ? endLines(g[0]) : [`${g.length} more ${side === 'in' ? 'feeds' : 'products'}`];
      const nid = `end:${side}:${a}:${g[0].key}`;
      nodes.push(endNode(nid, lines, 2));
      meta.set(nid, { id: nid, kind: 'end', ref: g.length === 1 ? `stream:${g[0].key}` : `area:${a}`, streams: g, side, label: lines.join(' '), lines });
      edges.push({
        id: `bundle:${nid}`,
        from: side === 'in' ? nid : `area:${a}`,
        to: side === 'in' ? `area:${a}` : nid,
        main: g.some((s) => main.has(s.key)),
        streams: g,
      });
    }
  }
  const l = layered(nodes, edges, { aspect: ASPECT });
  const loops = closing(sheet.areas.map((a) => `area:${a.id}`), edges.filter((e) => e.id.includes('>')));
  return {
    key: 'plant:grouped',
    scope: { area: null, grouped: true },
    nodes: [...meta.values()].flatMap((m) => {
      const box = l.boxes.get(m.id);
      return box ? [{ ...m, box, body: box }] : [];
    }),
    pipes: edges.flatMap((e) => {
      const r = l.routes.get(e.id);
      return r ? [{ id: e.id, streams: e.streams, from: e.from, to: e.to, points: r.points, returns: loops.has(e.id) || e.streams.some((s) => back.has(s.key)), main: !!e.main }] : [];
    }),
    frames: [],
    words: 2.3,
    w: l.w,
    h: l.h,
  };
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
