// Where words stand on the drawing. Every tag, name, reading and callout takes a place that covers no other word, no
// equipment and no pipe's end; what cannot find one is left to the pointer and the panel.
import { loopRef, type SheetValue, type ValueTrace } from '@/lib/sheet';
import { show, showValue, words, type Units } from './format';
import { longestRun, type Box, type Pt } from './layout';
import type { Badge, LensView } from './lens';
import { sideInk } from './loopLens';
import type { Marks } from './marks';
import { LINK_H, TAG_GAP, TAG_H, nodeFor, pipeFor, type Plan, type PlanNode, type PlanPipe } from './plan';
import { CHAR, LEADING, MONO } from './text';

export interface Label {
  x: number;
  y: number;
  text: string;
  anchor: 'middle' | 'start';
  /** The words in two lines, a figure over its unit, where one line has no room. */
  lines?: string[];
}

/** How wide a pipe is drawn at text scale s, and how large its arrows are. */
export const drawnWidth = (width: number, s: number) => width * (s > 1 ? 1 + (s - 1) * 0.55 : 1);
export const arrowSize = (width: number, s: number, far: boolean) =>
  Math.min(Math.max(7.5, width * 1.7) * (far ? 1.15 : s > 1 ? Math.sqrt(s) : 1), Math.max(14 * Math.sqrt(s), width * 1.35));

export const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** The widest a unit's name is set while names show: past this scale the tag alone stands. */
const NAMES_TO = 1.35;
/** A unit's tag and name as they stand at text scale s; the name shows close in, and always in a loop. */
export function unitWords(n: PlanNode, s: number, full: boolean): { tag: Box; name: { x: number; y: number; lines: string[]; box: Box } | null } {
  const mid = n.body.x + n.body.w / 2;
  const top = n.body.y + n.body.h + TAG_GAP;
  const w = (n.label.length * MONO + 14) * s;
  const tag = { x: mid - w / 2, y: top, w, h: TAG_H * s };
  const lines = n.lines ?? [];
  if (!lines.length || !(n.user || (full && s < NAMES_TO))) return { tag, name: null };
  const all = [...lines, ...(n.user?.words ?? [])];
  const wide = Math.max(...all.map((l) => l.length)) * CHAR * s;
  const y = top + tag.h + 13.5 * s;
  return { tag, name: { x: mid, y, lines, box: { x: mid - wide / 2, y: top + tag.h, w: wide, h: (all.length * LEADING + 5) * s } } };
}

/** A chip's width at text scale 1. */
export const chipWidth = (b: Badge) => (b.text.length + (b.mark ? b.mark.length + 1 : 0)) * 6.6 + 14;

/** What stands over a unit, from its top upwards: the value traced alone, or its reading and what differs there between two runs. */
export function overUnit(n: PlanNode, view: LensView, mark: Marks, lead: string | null, s: number): { badge: Badge; kind?: string; x: number; y: number }[] {
  const badge = view.unit(n.unit!);
  const user = n.user && view.loop?.users.find((u) => u.unitId === n.unit!.id);
  const diff = mark.diff.get(n.ref) ?? (user && mark.diff.get(user.duty.ref));
  const over: { badge: Badge; kind?: string }[] = lead
    ? [{ badge: { text: lead, tone: 'plain' }, kind: 'of-badge-lead' }]
    : [...(badge && (!diff || s < 1.3 || n.user) ? [{ badge }] : []), ...(diff ? [{ badge: diff, kind: 'of-badge-diff' }] : [])];
  let top = n.body.y - (n.user ? 5 : 0);
  // The return comes down on the middle of a loop's supplier, so what is said over it stands at its left.
  const x = n.body.x + n.body.w * (n.user?.role === 'supplier' ? 0.2 : 0.5);
  const chips = over.map((o) => ({ ...o, x, y: (top -= (o.badge.share !== undefined ? 31 : 27) * s) }));
  // A reading on a pipe would pass for the pipe's own, so the readings come down onto their unit until they clear it.
  const lands = (down: number) =>
    chips.some((c) => {
      const [half, tall] = [(chipWidth(c.badge) * s) / 2, (c.badge.share !== undefined ? 27 : 21) * s];
      return n.over!.some((l) => l.x1 > x - half && l.x0 < x + half && l.y > c.y + down - 5 && l.y < c.y + down + tall + 5);
    });
  if (!n.over || !chips.length || !lands(0)) return chips;
  for (let down = 2; down <= 26; down += 2) if (!lands(down * s)) return chips.map((c) => ({ ...c, y: c.y + down * s }));
  return chips;
}

/** The words of a loop beside its units: what its headers carry, its load, and the flow each branch takes. */
export interface LoopWord {
  /** The value it writes. */
  ref: string;
  /** The line it stands beside; null for the load. */
  pipe: string | null;
  kind: 'header' | 'load' | 'flow';
  /** The first line small, the rest its reading. */
  lines: string[];
  colour: string;
  /** Where its first line stands, and how its lines run from there. */
  at: Pt;
  anchor: 'start' | 'middle';
  box: Box;
  /** From the load to the line its heat goes with. */
  leader?: Pt[];
}

const inTwo = (v: SheetValue, units: Units): string[] => {
  const w = typeof v.value === 'number' ? show(v.value, v.unit, units) : showValue(v, units);
  return w.unit ? [w.text, w.unit] : [w.text];
};

export function loopWords(plan: Plan, view: LensView, units: Units, s: number): LoopWord[] {
  const scene = plan.loop;
  if (!scene) return [];
  const { loop } = scene;
  const out: LoopWord[] = [];
  const block = (x: number, y: number, w: number, lines: number, anchor: 'start' | 'middle'): Box => ({ x: anchor === 'middle' ? x - w / 2 : x, y: y - 11 * s, w, h: (lines * 16 + 4) * s });
  for (const side of ['supply', 'return'] as const) {
    const pipe = plan.pipes.filter((p) => p.line!.side === side).sort((a, b) => b.line!.users.length - a.line!.users.length)[0];
    if (!pipe) continue;
    const v = loop[side];
    const flow = side === 'supply' ? loop.flow : null;
    const stated = v ? words(showValue(v, units)) : 'no temperature stated';
    // The return is named in one line along the top; the supply in a block over its header.
    const lines = side === 'return' ? [v ? `Return  ${stated}` : `Return, ${stated}`] : ['Supply', stated, ...(flow ? [words(showValue(flow, units))] : [])];
    const anchor = side === 'return' ? 'middle' : 'start';
    // A header drawn thick by its flow lifts the words over it.
    const lift = 11 * s + Math.max(0, drawnWidth(view.look(pipe).width, s) / 2 - 3.4 * s);
    const at = side === 'return' ? { x: scene.back.x, y: scene.back.y - lift } : { x: scene.supply.x, y: scene.supply.y - ((lines.length - 1) * 16 + 1) * s - lift };
    const w = Math.max(...lines.map((l) => l.length)) * MONO * s;
    out.push({ ref: v?.ref ?? pipe.line!.ref, pipe: pipe.id, kind: 'header', lines, colour: sideInk(loop, side), at, anchor, box: block(at.x, at.y, w, lines.length, anchor) });
  }
  const load = loop.load ? words(showValue(loop.load, units)) : 'not stated';
  const { at, to } = scene.load;
  out.push({ ref: loop.load?.ref ?? loopRef(loop.id), pipe: null, kind: 'load', lines: ['Loop heat load', load], colour: 'rgb(var(--ink))', at, anchor: 'start', box: { x: at.x - 4 * s, y: at.y - 12 * s, w: Math.max(118, load.length * 13.4) * s, h: 38 * s }, leader: [to, { x: to.x + 22 * s, y: to.y }, { x: at.x - 8 * s, y: at.y + 4 * s }] });
  for (const u of loop.users) {
    const pipe = u.flow && plan.pipes.find((p) => p.line!.side === 'supply' && p.line!.users.length === 1 && p.line!.users[0] === u.unitId);
    if (!pipe || !u.flow) continue;
    const [a] = pipe.points.slice(-2);
    const lines = inTwo(u.flow, units);
    // Over its branch, clear of the riser at its left and of the arrow at the unit.
    const x = a.x + 13 * s;
    const y = a.y - drawnWidth(view.look(pipe).width, s) / 2 - 20 * s;
    out.push({ ref: u.flow.ref, pipe: pipe.id, kind: 'flow', lines, colour: sideInk(loop, 'supply'), at: { x, y }, anchor: 'start', box: block(x, y, Math.max(...lines.map((l) => l.length)) * MONO * s, lines.length, 'start') });
  }
  return out;
}

/** A pipe's words as a box. */
export const labelBox = (l: Label, s: number): Box => {
  const w = Math.max(...(l.lines ?? [l.text]).map((t) => t.length)) * MONO * s;
  return { x: l.x - (l.anchor === 'middle' ? w / 2 : 0), y: l.y - 11 * s, w, h: (14 + ((l.lines?.length ?? 1) - 1) * LEADING) * s };
};

export interface Held {
  box: Box;
  /** How bad it is to cover it. */
  w: number;
  /** A pipe's reading, which finds itself another place when it has to. */
  said?: boolean;
}
const box = (a: Pt, b: Pt, pad: number): Box => ({ x: Math.min(a.x, b.x) - pad, y: Math.min(a.y, b.y) - pad, w: Math.abs(a.x - b.x) + 2 * pad, h: Math.abs(a.y - b.y) + 2 * pad });

/** Which tags, readings and names a crowded drawing leaves to the pointer: a tag takes its place before a reading does and a reading before a stream's name, the unit in hand and the main route first. A unit or an end left out is here by its id, a reading alone as `over:<id>`. */
export function crowded(plan: Plan, view: LensView, s: number, far: boolean, mark: Marks, first: string | null): Set<string> {
  const out = new Set<string>();
  if (far || s <= NAMES_TO || plan.loop) return out;
  const route = new Set(plan.pipes.filter((p) => p.main).flatMap((p) => [p.from, p.to]));
  const rank = (n: PlanNode) => (n.ref === first ? 0 : route.has(n.id) ? 1 : 2);
  const units = plan.nodes.filter((n) => n.kind === 'unit').sort((a, b) => rank(a) - rank(b));
  const taken: { of: string; box: Box }[] = units.map((n) => ({ of: n.id, box: n.body }));
  // Words may touch; what counts is one standing on another.
  const take = (key: string, of: string, b: Box) => {
    const inner = { x: b.x + 2 * s, y: b.y + 2 * s, w: b.w - 4 * s, h: b.h - 4 * s };
    if (taken.some((t) => t.of !== of && overlap(inner, t.box) > 0)) out.add(key);
    else taken.push({ of, box: b });
  };
  for (const n of units) take(n.id, n.id, unitWords(n, s, false).tag);
  for (const n of units) {
    const chips = out.has(n.id) ? [] : overUnit(n, view, mark, null, s);
    if (!chips.length) continue;
    const [w, top] = [Math.max(...chips.map((c) => chipWidth(c.badge))) * s, chips[chips.length - 1].y];
    take(`over:${n.id}`, n.id, { x: chips[0].x - w / 2, y: top, w, h: n.body.y - top });
  }
  for (const n of plan.nodes) if (n.kind === 'end' && n.lines) take(n.id, n.id, endBox(n, view, s));
  return out;
}

/** Everything drawn that words may not cover: equipment, tags, names, readings, ends, headers. */
export function heldBoxes(plan: Plan, view: LensView, s: number, full: boolean, far: boolean, mark: Marks, traced: string | null, scene: LoopWord[], quiet: Set<string>): Held[] {
  const out: Held[] = [];
  for (const n of plan.nodes) {
    if (n.kind === 'unit') {
      out.push({ box: n.body, w: 6 });
      if (far || (quiet.has(n.id) && traced !== n.ref)) continue;
      const said = unitWords(n, s, full);
      out.push({ box: said.tag, w: 10 });
      if (said.name) out.push({ box: said.name.box, w: 9 });
      // The readings over it, as many as stand there; the value being traced is about as wide as a reading.
      const chips = quiet.has(`over:${n.id}`) && traced !== n.ref ? [] : overUnit(n, view, mark, traced === n.ref ? '−00.00 MW' : null, s);
      const over = chips.map((c) => chipWidth(c.badge));
      if (mark.set.has(n.ref)) over.push(chipWidth({ text: mark.set.get(n.ref)![0], tone: 'plain' }));
      const top = (chips.length ? chips[chips.length - 1].y : n.body.y) - (mark.set.has(n.ref) ? 30 * s : 0);
      const w = Math.max(0, ...over) * s;
      if (over.length) out.push({ box: { x: (chips[0]?.x ?? n.body.x + n.body.w / 2) - w / 2, y: top, w, h: n.body.y - top }, w: 10 });
    } else if (n.kind === 'end' && n.lines) {
      out.push({ box: { x: n.side === 'in' ? n.box.x + n.box.w - 8 : n.box.x - 8, y: n.box.y + n.box.h / 2 - 8, w: 16, h: 16 }, w: 8 });
      if (!far && !quiet.has(n.id)) {
        const b = endBox(n, view, s);
        out.push({ box: { ...b, h: b.h + 3 * s }, w: 9 });
      }
    } else if (n.kind === 'link') out.push({ box: { ...n.box, h: Math.max(LINK_H, 18 * s) + 14 * s }, w: 9 });
    else out.push({ box: n.box, w: 8 });
  }
  for (const w of scene) out.push({ box: w.box, w: 9 });
  return out;
}

/** An end's name with the reading under it. */
function endBox(n: PlanNode, view: LensView, s: number): Box {
  const reading = view.lens === 'process' ? '' : (view.pipe(n.streams!, { returns: false, main: false }).label ?? '');
  const lines = n.lines ?? [];
  const w = Math.max(...lines.map((l) => l.length * CHAR), reading.length * MONO) * s;
  const mid = endMid(n);
  return { x: n.side === 'in' ? n.box.x + n.box.w - 12 - w : n.box.x + 14, y: mid - (lines.length * LEADING * s) / 2, w, h: (lines.length + (reading ? 1 : 0)) * LEADING * s };
}
/** The height an end's pipe comes in at. */
export const endMid = (n: PlanNode) => n.at ?? n.box.y + n.box.h / 2;

const pipeSegments = (plan: Plan, view: LensView, s: number) =>
  plan.pipes.flatMap((p) => {
    const half = drawnWidth(view.look(p).width, s) / 2;
    return p.points.slice(1).map((q, i) => ({ id: p.id, box: box(p.points[i], q, half), last: i === p.points.length - 2, a: p.points[i], b: q }));
  });

/** Words beside their pipes where they cover nothing: the ones that matter most first, and the rest left to a pointer. */
export function placeLabels(plan: Plan, view: LensView, s: number, far: boolean, held: Held[], first: Set<string>, keep = new Map<string, Label>()): Map<string, Label> {
  const taken: Box[] = [...held.map((h) => h.box), ...[...keep.values()].map((l) => labelBox(l, s))];
  const segs = pipeSegments(plan, view, s);
  const free = (b: Box) => !taken.some((t) => overlap(b, t) > 0) && !segs.some((g) => overlap(b, g.box) > 0);
  const out = new Map(keep);
  const rank = (p: PlanPipe) => (first.has(p.id) ? 0 : p.main ? 1 : p.returns ? 2 : 3);
  const h = 13 * s;
  for (const p of [...plan.pipes].sort((a, b) => rank(a) - rank(b))) {
    const look = view.look(p);
    if (!look.label || keep.has(p.id) || (far && !first.has(p.id))) continue;
    // An end carries its stream's name and reading, and a link its stream's name.
    if (p.from.startsWith('end:') || p.to.startsWith('end:')) continue;
    if (view.lens === 'process' && (p.from.startsWith('link:') || p.to.startsWith('link:'))) continue;
    const w = look.label.length * MONO * s + 4 * s;
    const spots: Label[] = [];
    const runs = p.points
      .slice(1)
      .map((b, i) => ({ a: p.points[i], b, len: Math.abs(b.x - p.points[i].x) + Math.abs(b.y - p.points[i].y) }))
      .sort((a, b) => b.len - a.len)
      .slice(0, 4);
    const width = drawnWidth(look.width, s);
    const off = width / 2 + 4 * s;
    // Words on a long run stand clear of the arrow at its middle, and of the arrow at its end.
    const arrow = arrowSize(width, s, far);
    const long = longestRun(p.points);
    const centre = p.mid ?? { x: (long.a.x + long.b.x) / 2, y: (long.a.y + long.b.y) / 2 };
    const tall = arrow * 0.72 + 2 * s;
    const clear: Box[] = long.length > 190 ? [{ x: centre.x - arrow * 0.9, y: centre.y - tall, w: arrow * 1.8, h: tall * 2 }] : [];
    for (const r of runs) {
      if (Math.abs(r.a.y - r.b.y) < 0.5) {
        for (const f of r.len > 190 ? [0.3, 0.7, 0.5, 0.18, 0.82] : [0.5, 0.25, 0.75]) {
          const x = r.a.x + (r.b.x - r.a.x) * f;
          spots.push({ x, y: r.a.y - off, text: look.label, anchor: 'middle' }, { x, y: r.a.y + off + h * 0.78, text: look.label, anchor: 'middle' });
        }
        // On a run with no room at the side of its arrow, the words stand over the arrow.
        spots.push({ x: (r.a.x + r.b.x) / 2, y: r.a.y - Math.max(off, tall + 0.2 * h), text: look.label, anchor: 'middle' });
      } else {
        for (const f of [0.5, 0.25, 0.75]) {
          const y = r.a.y + (r.b.y - r.a.y) * f;
          spots.push({ x: r.a.x + off, y: y + h * 0.35, text: look.label, anchor: 'start' }, { x: r.a.x - off - w, y: y + h * 0.35, text: look.label, anchor: 'start' });
        }
      }
    }
    // The main route's own figure stands at either end of its pipe, else in two lines, where the usual places have no room.
    const lines = look.label.split(' ');
    if (p.main)
      for (const r of runs)
        if (Math.abs(r.a.y - r.b.y) < 0.5 && r.len > w + 10 * s) {
          const [from, to] = [Math.min(r.a.x, r.b.x) + w / 2 + 5 * s, Math.max(r.a.x, r.b.x) - w / 2 - 5 * s];
          for (const x of [to, from]) spots.push({ x, y: r.a.y - Math.max(off, tall), text: look.label, anchor: 'middle' }, { x, y: r.a.y + Math.max(off, tall) + h * 0.78, text: look.label, anchor: 'middle' });
        }
    if (p.main && lines.length === 2) {
      const [two, more] = [Math.max(...lines.map((l) => l.length)) * MONO * s + 4 * s, LEADING * s];
      for (const r of runs) {
        const at = { x: (r.a.x + r.b.x) / 2, y: (r.a.y + r.b.y) / 2 };
        if (Math.abs(r.a.y - r.b.y) < 0.5) spots.push({ x: at.x, y: r.a.y - Math.max(off, tall) - more, text: look.label, anchor: 'middle', lines }, { x: at.x, y: r.a.y + Math.max(off, tall) + h * 0.78, text: look.label, anchor: 'middle', lines });
        else spots.push({ x: at.x + off, y: at.y, text: look.label, anchor: 'start', lines }, { x: at.x - off - two, y: at.y, text: look.label, anchor: 'start', lines });
      }
    }
    for (const c of spots) {
      const wide = c.lines ? Math.max(...c.lines.map((l) => l.length)) * MONO * s + 4 * s : w;
      const b: Box = { x: c.anchor === 'middle' ? c.x - wide / 2 : c.x, y: c.y - h * 0.82, w: wide, h: h + ((c.lines?.length ?? 1) - 1) * LEADING * s };
      if (!free(b) || clear.some((m) => overlap(b, m) > 0)) continue;
      taken.push(b);
      out.set(p.id, c);
      break;
    }
  }
  return out;
}

export interface Callout {
  box: Box;
  rows: { n: number; text: string; label: string }[];
  /** Numbers alone, in a line: the values stand in the panel. */
  bare: boolean;
  /** The colour of the line it speaks of, on a loop. */
  colour?: string;
  /** From the exact point it speaks of to the box, when the box stands apart from it. */
  leader: [Pt, Pt] | null;
}

/** A trace's numbered inputs beside what they belong to: what comes in at the left of the traced unit, what goes out at its right, each in the nearest free place with a leader to its exact point. */
export function placeCallouts(plan: Plan, view: LensView, mark: Marks, trace: ValueTrace, areas: Map<string, string>, units: Units, s: number, heldNow: Held[], said: Map<string, Label>): Callout[] {
  const traced = plan.nodes.find((n) => n.ref === trace.target) ?? tracedUser(plan, trace.ref);
  const groups = new Map<string, { node?: PlanNode; pipe?: PlanPipe; own: boolean; said: boolean; rows: Callout['rows'] }>();
  for (const c of trace.contributors) {
    if (c.n === null || c.n === undefined || !(c.target || c.ref)) continue;
    const line = lineFor(plan, c.ref ?? c.target!, traced);
    const node = line ? undefined : nodeFor(plan, c.target ?? '', areas);
    const pipe = line ?? (node ? undefined : pipeFor(plan, c.target ?? ''));
    const key = node?.id ?? pipe?.id;
    if (!key) continue;
    const g = groups.get(key) ?? { node, pipe, own: true, said: true, rows: [] };
    g.own = g.own && !!node && node === traced;
    // A unit on a loop wears its duty already, so its number is enough.
    g.said = g.said && !!node?.user && node !== traced && view.lens !== 'cost' && view.lens !== 'evidence' && !!view.loop?.users.some((u) => u.duty.ref === c.ref);
    g.rows.push({ n: c.n, text: words(showValue(c, units)), label: c.label });
    groups.set(key, g);
  }
  const taken: Held[] = [...heldNow, ...[...said.values()].map((l) => ({ box: labelBox(l, s), w: 3, said: true }))];
  taken.push(...pipesHeld(plan, view, s));
  const out: Callout[] = [];
  // What has the least choice goes first: the shorter pipes', then the longer ones', then a unit's.
  const reach = (g: { pipe?: PlanPipe }) => (g.pipe ? longestRun(g.pipe.points).length : 1e9);
  for (const g of [...groups.values()].sort((a, b) => reach(a) - reach(b))) {
    // The parts of the traced unit's own arithmetic are read in the panel.
    const bare = g.said || g.rows.length > (g.own ? 2 : 4);
    const w = bare ? (g.rows.length * 21 + 7) * s : (Math.max(...g.rows.map((r) => r.text.length)) * 7.1 + 36) * s;
    const h = (bare ? 26 : g.rows.length * 23 + 5) * s;
    const [badge] = g.said ? overUnit(g.node!, view, mark, null, s) : [];
    if (badge) {
      // Its number stands at the end of the reading it numbers.
      out.push({ box: { x: badge.x + (chipWidth(badge.badge) / 2 + 4) * s, y: badge.y - 2.5 * s, w, h }, rows: g.rows, bare, leader: null });
      continue;
    }
    const put = settle({ node: g.node, pipe: g.pipe, w, h }, traced, taken, s);
    if (put) out.push({ ...put, rows: g.rows, bare, ...(g.pipe?.line ? { colour: sideInk(view.loop!, g.pipe.line.side) } : {}) });
  }
  return out;
}

export interface PipeChip {
  id: string;
  box: Box;
  leader: [Pt, Pt] | null;
  badge: Badge;
  kind: string;
}
/** What a pipe wears for a comparison: how its reading differs between two runs, and what was set differently on it. */
export function placeChips(plan: Plan, view: LensView, mark: Marks, s: number, heldNow: Held[], over: Callout[], first: Set<string>): PipeChip[] {
  const taken: Held[] = [...heldNow, ...over.map((c) => ({ box: c.box, w: 14 })), ...pipesHeld(plan, view, s)];
  const out: PipeChip[] = [];
  for (const p of plan.pipes) {
    if (p.line || p.streams.length !== 1) continue;
    const ref = `stream:${p.streams[0].key}`;
    const ends = p.from.startsWith('end:') || p.to.startsWith('end:');
    // An end writes the difference under its stream's name, and far off only the pipe selected wears it.
    const diff = ends || (s > 1.7 && !first.has(p.id)) ? undefined : mark.diff.get(ref);
    const set = mark.set.get(ref);
    for (const [badge, kind] of [
      [diff, 'of-badge-diff'],
      [set && { text: `${set[0]}${set.length > 1 ? `, ${set.length - 1} more` : ''}`, tone: 'plain' as const }, 'of-badge-set'],
    ] as [Badge | undefined, string][]) {
      if (!badge) continue;
      const w = chipWidth(badge) * s;
      const put = settle({ pipe: p, w, h: 21 * s }, undefined, taken, s);
      if (put) out.push({ ...put, id: `${kind}:${p.id}`, badge, kind });
    }
  }
  return out;
}

const pipesHeld = (plan: Plan, view: LensView, s: number): Held[] =>
  pipeSegments(plan, view, s).flatMap((g) => [
    { box: g.box, w: 3 },
    // The arrow where a pipe ends says where it goes.
    ...(g.last ? [{ box: { x: g.b.x - 14 * s, y: g.b.y - 9 * s, w: 24 * s, h: 18 * s }, w: 10 }] : []),
  ]);

/** The free place nearest to a unit or a pipe for a box of this size; the place is taken from then on. */
function settle(of: { node?: PlanNode; pipe?: PlanPipe; w: number; h: number }, traced: PlanNode | undefined, taken: Held[], s: number): Pick<Callout, 'box' | 'leader'> | null {
  const { w, h } = of;
  let best: { box: Box; from: Pt } | null = null;
  let least = Infinity;
  const consider: Consider = (at, x, y, extra) => {
    const b = { x, y, w, h };
    const near = nearestIn(b, at);
    const away = Math.hypot(near.x - at.x, near.y - at.y);
    let cost = extra + away / (70 * s);
    if (cost >= least) return;
    const fat = { x: x - 3 * s, y: y - 3 * s, w: w + 6 * s, h: h + 6 * s };
    for (const t of taken) {
      const o = overlap(fat, t.box);
      if (o) cost += t.w * (0.6 + (3 * o) / (w * h));
      if (cost >= least) return;
    }
    // A leader over somebody's words would strike them out.
    if (away > 6 * s) for (const t of taken) if ((t.w >= 8 || t.said) && t.box !== of.node?.body && cuts(at, near, t.box)) cost += t.said ? 0.7 : 1.4;
    if (cost < least) [least, best] = [cost, { box: b, from: at }];
  };
  if (of.node) around(of.node, w, h, s, consider);
  else if (of.pipe) along(of.pipe, traced, w, h, s, consider);
  const put = best as { box: Box; from: Pt } | null;
  if (!put) return null;
  const b = put.box;
  const near = nearestIn(b, put.from);
  taken.push({ box: { x: b.x - 4 * s, y: b.y - 4 * s, w: b.w + 8 * s, h: b.h + 8 * s }, w: 14 });
  return { box: b, leader: Math.hypot(near.x - put.from.x, near.y - put.from.y) > 5 * s ? [put.from, near] : null };
}
const nearestIn = (b: Box, p: Pt): Pt => ({ x: Math.min(b.x + b.w, Math.max(b.x, p.x)), y: Math.min(b.y + b.h, Math.max(b.y, p.y)) });

type Consider = (at: Pt, x: number, y: number, extra: number) => void;

/** Places round a unit: beside it first, then over it and under its words. */
function around(n: PlanNode, w: number, h: number, s: number, put: Consider) {
  const b = n.kind === 'unit' ? n.body : n.box;
  const [cx, cy] = [b.x + b.w / 2, b.y + b.h / 2];
  const foot = n.kind === 'unit' ? unitWords(n, s, true).name?.box : null;
  const low = foot ? foot.y + foot.h : b.y + b.h + (n.kind === 'unit' ? TAG_GAP + TAG_H * s : 0);
  for (const d of [12, 28, 48, 72, 104, 150, 210]) {
    for (const dy of [0, -0.35, 0.35, -0.7, 0.7]) {
      const y = cy + dy * b.h;
      put({ x: b.x + b.w, y: Math.min(b.y + b.h, Math.max(b.y, y)) }, b.x + b.w + d * s, y - h / 2, 0.1);
      put({ x: b.x, y: Math.min(b.y + b.h, Math.max(b.y, y)) }, b.x - d * s - w, y - h / 2, 0.2);
    }
    for (const dx of [0, -0.5, 0.5, -1, 1]) {
      put({ x: Math.min(b.x + b.w, Math.max(b.x, cx + dx * w)), y: b.y }, cx - w / 2 + dx * w, b.y - d * s - h, 0.15);
      put({ x: Math.min(b.x + b.w, Math.max(b.x, cx + dx * w)), y: b.y + b.h }, cx - w / 2 + dx * w, low + d * s, 0.5);
    }
  }
}

/** Places along a pipe, nearest first to the traced unit's end of it. */
function along(p: PlanPipe, traced: PlanNode | undefined, w: number, h: number, s: number, put: Consider) {
  const pts = p.points;
  const total = pts.slice(1).reduce((n, q, i) => n + Math.abs(q.x - pts[i].x) + Math.abs(q.y - pts[i].y), 0);
  const [enters, leaves] = [!!traced && p.to === traced.id, !!traced && p.from === traced.id];
  let gone = 0;
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]];
    const len = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
    const flat = Math.abs(a.y - b.y) < 0.5;
    for (const f of len < 60 ? [0.5] : [0.5, 0.25, 0.75]) {
      const at = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
      const done = gone + len * f;
      const off = enters ? total - done : leaves ? done : Math.abs(done - total / 2) * 0.5;
      const extra = Math.min(2.2, off / 260) + (len < 40 ? 0.3 : 0);
      for (const d of [9, 24, 44, 70, 104, 150]) {
        if (flat)
          for (const dx of [0, -0.45, 0.45]) {
            put(at, at.x - w / 2 + dx * w, at.y - d * s - h, extra + Math.abs(dx) * 0.2);
            put(at, at.x - w / 2 + dx * w, at.y + d * s, extra + 0.12 + Math.abs(dx) * 0.2);
          }
        else {
          put(at, at.x + d * s, at.y - h / 2, extra + (enters ? 0.15 : 0));
          put(at, at.x - d * s - w, at.y - h / 2, extra + (enters ? 0 : 0.15));
        }
      }
    }
    gone += len;
  }
}

/** A leader as the boxes it passes through, for words to keep clear of. */
export const alongLeader = ([a, b]: [Pt, Pt], s: number): Box[] => {
  const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (8 * s)));
  return Array.from({ length: n }, (_, i) => box({ x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n }, { x: a.x + ((b.x - a.x) * (i + 1)) / n, y: a.y + ((b.y - a.y) * (i + 1)) / n }, 1.5 * s));
};

/** Whether a straight leader passes through a box. */
function cuts(a: Pt, b: Pt, r: Box): boolean {
  for (let i = 1; i < 12; i++) {
    const [x, y] = [a.x + ((b.x - a.x) * i) / 12, a.y + ((b.y - a.y) * i) / 12];
    if (x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h) return true;
  }
  return false;
}

/** The unit on a loop whose own flow a value is. */
const tracedUser = (plan: Plan, ref: string): PlanNode | undefined => {
  const m = plan.loop && /:flow\.(.+)$/.exec(ref);
  return m ? plan.nodes.find((n) => n.ref === `unit:${m[1]}`) : undefined;
};

/** The pipe nearest a point, among those within reach of it. */
export function nearestPipe(plan: Plan, p: Pt, reach: number): PlanPipe | null {
  let best: PlanPipe | null = null;
  let least = reach;
  for (const pipe of plan.pipes)
    for (let i = 1; i < pipe.points.length; i++) {
      const [a, b] = [pipe.points[i - 1], pipe.points[i]];
      const x = Math.min(Math.max(a.x, b.x), Math.max(Math.min(a.x, b.x), p.x));
      const y = Math.min(Math.max(a.y, b.y), Math.max(Math.min(a.y, b.y), p.y));
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < least) [least, best] = [d, pipe];
    }
  return best;
}

/** What pointing at a pipe names: its stream, the value a loop's line stands for, or the pipe itself where it carries several. */
export const pickOf = (p: PlanPipe) => (p.line ? p.line.ref : p.streams.length === 1 ? `stream:${p.streams[0].key}` : p.id);

/** The line of a loop a value stands on. While one unit is traced, the loop's supply and return are read at that unit's own branches. */
export function lineFor(plan: Plan, ref: string, traced?: PlanNode): PlanPipe | undefined {
  if (!plan.loop || !ref.startsWith('loop:')) return undefined;
  const side = ref.endsWith(':supply') ? 'supply' : ref.endsWith(':return') ? 'return' : null;
  const unit = traced?.user?.role === 'user' ? traced.unit!.id : null;
  const own = unit ? plan.pipes.find((p) => p.line!.side === (side ?? 'supply') && p.line!.users.length === 1 && p.line!.users[0] === unit) : undefined;
  if (side && own) return own;
  const mine = plan.pipes.filter((p) => p.line!.ref === ref && (!side || p.line!.side === side));
  const lines = mine.length ? mine : ref.endsWith(':flow') ? plan.pipes.filter((p) => p.line!.side === 'supply' && p.line!.users.length > 1) : [];
  return lines.sort((a, b) => longestRun(b.points).length - longestRun(a.points).length)[0];
}
