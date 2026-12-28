// What a utility loop's drawing says, and where. Its units and lines keep their places (loopPlan.ts); its words share
// the room between them. Each keeps its size on the glass, so a drawing read from further off has room for fewer: they
// take their places in turn, and the ones with none left wait for a closer view, the panel or the pointer.
//
// The turn is what a person came for: every unit's tag, the reading of what is selected or traced, a trace's numbered
// inputs, the branches that differ between two runs, the loop's load, its headers, the other readings, then the names.
import { loopRef, unitRef, type ValueTrace } from '@/lib/sheet';
import { cardAt, cardSize, differences, givenHere, reading, type Card, type Placed, type Span } from './cards';
import { prettyUnit, showLike, showValue, words, type Units } from './format';
import type { Box } from './layout';
import type { LensView } from './lens';
import type { LoopChange } from './loopCompare';
import { sideInk } from './loopLens';
import type { Marks } from './marks';
import { alongLeader, arrowSize, drawnWidth, overlap, placeCallouts, unitWords, type Callout, type Held } from './place';
import type { Plan, PlanNode } from './plan';
import { LEADING, NOTES, sansWidth } from './text';

/** A unit's own words. */
export interface UnitSaid {
  tag: Box;
  /** Its reading, over it. */
  card: Placed | null;
  /** What two runs were given differently here, under its tag. */
  set: Placed | null;
  name: { x: number; y: number; lines: string[]; quiet: string[]; box: Box } | null;
}
/** Words alongside the units: the load, what the headers carry, and what the drawing depends on. */
export interface LoopWord {
  key: string;
  /** What clicking it opens: the value it writes, or the unit it tells of. Null for a note. */
  ref: string | null;
  kind: 'load' | 'moved' | 'header' | 'flow' | 'note';
  /** Whose line it stands by, by side; null for what belongs to the whole loop. */
  side: 'supply' | 'return' | null;
  x: number;
  anchor: 'start' | 'middle' | 'end';
  lines: { y: number; size: number; strong?: boolean; spans: Span[] }[];
  box: Box;
}
export interface LoopSaid {
  units: Map<string, UnitSaid>;
  words: LoopWord[];
  callouts: Callout[];
  /** How many names and readings found no room. */
  unsaid: number;
}
interface Now {
  sel: string | null;
  trace: ValueTrace | null;
  change: LoopChange | null;
  areas: Map<string, string>;
  units: Units;
}

/** Whether two amounts are one, whichever way each is signed. */
const sameSize = (a: unknown, b: unknown) => typeof a === 'number' && typeof b === 'number' && Math.abs(Math.abs(a) - Math.abs(b)) <= 1e-9 * Math.abs(a);

/** Close enough for a third line under every unit's name. */
const CLOSE = 1.3;

export function sayLoop(plan: Plan, view: LensView, marks: Marks, s: number, now: Now): LoopSaid {
  const first = take(plan, view, marks, s, now, []);
  if (!now.trace) return { ...first, callouts: [] };
  const callouts = calloutsOn(plan, view, marks, s, now, first);
  if (!callouts.length) return { ...first, callouts };
  // A callout is based on what matters less than it; the rest then finds its places round it.
  const over = callouts.flatMap((c) => [c.box, ...(c.leader ? alongLeader(c.leader, s) : [])].map((box) => ({ box, on: c.on })));
  return { ...take(plan, view, marks, s, now, over), callouts };
}

/** The unit a trace is about: the one it is based on, or the one whose own flow it is. */
const askedOf = (plan: Plan, trace: ValueTrace | null): PlanNode | undefined => {
  if (!trace) return undefined;
  const own = /:flow\.(.+)$/.exec(trace.ref)?.[1];
  return plan.nodes.find((n) => n.ref === (own ? unitRef(own) : trace.target));
};

/** The ways to write what is over a unit, the fullest first. */
function cardsOf(n: PlanNode, view: LensView, marks: Marks, now: Now): Card[] {
  const u = n.unit!;
  const user = view.loop?.users.find((x) => x.unitId === u.id);
  const b = view.unit(u);
  const diff = marks.diff.get(n.ref);
  // A comparison leaves what stands the same in the background.
  const own: Card[] = diff ? differences(diff, marks.side) : b ? [marks.side ? { ...reading(b), look: 'quiet' } : reading(b)] : [];
  const { trace } = now;
  if (!trace || trace.target !== n.ref || typeof trace.value !== 'number') return own;
  const reads = view.lens === 'flow' ? user?.flow : view.lens === 'cost' ? u.costs.installed : view.lens === 'evidence' ? null : user?.duty;
  // The reading that stands here already is the one traced.
  if (reads && prettyUnit(reads.unit) === prettyUnit(trace.unit) && sameSize(reads.value, trace.value)) return own.map((c) => ({ ...c, look: diff ? 'asked' : 'lead' }));
  const value = words(showValue(trace, now.units));
  const lead: Span = { text: `${/:derived\.duty$/.test(trace.ref) ? 'Net ' : ''}${value}`, as: 'violet' };
  const alone: Card = { rows: [[{ text: lead.text }]], look: 'lead' };
  return own.length && own[0].rows.length === 1 ? [{ rows: [own[0].rows[0], [lead]], look: 'asked' }, alone] : [alone];
}

/** The loop's lines and equipment, which no word covers. */
const solidOf = (plan: Plan, view: LensView, s: number): Box[] => [
  ...plan.nodes.map((n) => n.body),
  ...(plan.loop!.source ? [plan.loop!.source] : []),
  ...plan.pipes.flatMap((p) => {
    const half = drawnWidth(view.look(p).width, s) / 2 + 1;
    return p.points.slice(1).map((q, i): Box => ({ x: Math.min(q.x, p.points[i].x) - half, y: Math.min(q.y, p.points[i].y) - half, w: Math.abs(q.x - p.points[i].x) + 2 * half, h: Math.abs(q.y - p.points[i].y) + 2 * half }));
  }),
];

/** Every word in its turn; `over` is what a trace's callouts already are based on, each with the unit whose own words it numbers. */
function take(plan: Plan, view: LensView, marks: Marks, s: number, now: Now, over: { box: Box; on?: string }[]): Omit<LoopSaid, 'callouts'> {
  const scene = plan.loop!;
  const { loop } = scene;
  const { change, units } = now;
  const solid = solidOf(plan, view, s);
  /** The frames of the units with no line to them: another unit's words stay out of them. */
  const frames = plan.nodes.filter((n) => n.user?.role === 'user' && !n.user.counted);
  const taken: Box[] = [];
  /** The first of these that covers nothing takes its place. What a person asked for has no callout to make way for. */
  const put = <T extends { box: Box }>(ways: T[], asked = false, of?: PlanNode): T | null => {
    const free = ({ box: b }: T) => {
      const wide = { x: b.x - 2 * s, y: b.y - s, w: b.w + 4 * s, h: b.h + 2 * s };
      return ![solid, taken].some((list) => list.some((t) => overlap(wide, t) > 0)) && (asked || !over.some((o) => !(of && o.on === of.id) && overlap(wide, o.box) > 0)) && !frames.some((f) => f !== of && overlap(wide, f.box) > 0);
    };
    const it = ways.find(free) ?? null;
    if (it) taken.push(it.box);
    return it;
  };

  // ── the units ──
  const nodes = plan.nodes.filter((n) => n.kind === 'unit');
  const out = new Map<string, UnitSaid>(nodes.map((n) => [n.id, { tag: unitWords(n, s, true).tag, card: null, set: null, name: null }]));
  for (const { tag } of out.values()) taken.push(tag);
  const asked = askedOf(plan, now.trace);
  const moved = [...marks.diff.keys()];
  /** What is asked about, what is selected, what moved furthest, then the rest as they are. */
  const rank = (n: PlanNode) => (n === asked ? -2 : n.ref === now.sel ? -1 : marks.diff.has(n.ref) ? moved.indexOf(n.ref) : 1e6);
  const order = [...nodes].sort((a, b) => rank(a) - rank(b));
  const cardFor = (n: PlanNode, first = false) => {
    const foot = n.body.y - 4 - 6 * s;
    const drop = scene.load.x - 14;
    const ways = cardsOf(n, view, marks, now).flatMap((card) => {
      if (n.user?.role !== 'supplier') return [cardAt(card, n.body.x + n.body.w / 2, foot, s)];
      // The return comes down on the middle of the supplier, so its own reading is alongside that line.
      const { w } = cardSize(card, s);
      return [cardAt(card, drop - 9 - w / 2, foot, s), cardAt(card, drop + 9 + w / 2, foot, s)];
    });
    out.get(n.id)!.card = put(ways, first, n);
  };
  const setFor = (n: PlanNode, first = false) => {
    const given = marks.set.get(n.ref);
    if (!given) return;
    const { tag } = out.get(n.id)!;
    const card = givenHere(given);
    out.get(n.id)!.set = put([cardAt(card, tag.x + tag.w / 2, tag.y + tag.h + 4 * s + cardSize(card, s).h, s)], first, n);
  };
  const lead = order.filter((n) => rank(n) < 0);
  const differ = order.filter((n) => rank(n) >= 0 && rank(n) < 1e6);
  for (const n of lead) {
    cardFor(n, true);
    setFor(n, true);
  }
  for (const n of differ) cardFor(n);
  for (const n of order) if (!lead.includes(n)) setFor(n);

  // ── the loop's own words ──
  const said: LoopWord[] = [];
  const line = (w: Omit<LoopWord, 'box'>): LoopWord => {
    const wide = Math.max(...w.lines.map((l) => (sansWidth(l.spans.map((x) => x.text).join('')) * l.size) / 12)) * s;
    const top = w.lines[0].y - w.lines[0].size * 0.82 * s;
    const foot = w.lines[w.lines.length - 1].y + 3.5 * s;
    return { ...w, box: { x: w.anchor === 'start' ? w.x : w.anchor === 'end' ? w.x - wide : w.x - wide / 2, y: top, w: wide, h: foot - top } };
  };
  const add = (...ways: Omit<LoopWord, 'box'>[]) => {
    const it = put(ways.map(line));
    if (it) said.push(it);
    return it;
  };

  // The load is based on the agent's way back, with what moved in it under its value.
  const { load } = scene;
  const heatOf = (q: number) => showLike(q, change ? Math.max(change.a ?? 0, change.b ?? 0) : q, loop.load?.unit ?? change?.unit ?? '', units);
  // Alongside a change the load is told as both runs have it, so the two figures and the change say one thing.
  const both = change?.moved && change.a !== null && change.b !== null ? [showLike(change.a, Math.max(change.a, change.b), loop.load?.unit ?? change.unit, units), heatOf(change.b)] : null;
  const total = both && both[0].unit === both[1].unit ? `${both[0].text} → ${words(both[1])}` : loop.load ? words(heatOf(loop.load.value as number)) : scene.gone ? 'None' : 'not stated';
  const grown = Math.min(20, Math.max(12, (12 * load.w) / (s * sansWidth(total))));
  // The drawing's own title names the loop, so in a small place the load goes by a shorter name, and then in smaller type.
  const blocks = ([['Loop heat load', grown], ['Heat load', grown], ['Heat load', 12]] as const).map(([text, size]): LoopWord['lines'] => {
    const y = load.y + 10 * s;
    return [{ y, size: 12, spans: [{ text, as: 'quiet' }] }, { y: y + (size * 0.95 + 5) * s, size, strong: true, spans: [{ text: total }] }];
  });
  const ref = loop.load?.ref ?? loopRef(loop.id);
  const states: Span[] = !change ? [] : change.a === null || change.b === null ? [{ text: `${change.a === null ? 'None in the baseline' : 'None in the alternative'}`, as: 'violet' }] : !change.moved ? ['Same in both runs', 'Same in both', 'No change'].map((text) => ({ text, as: 'violet' })) : [{ text: `${change.change > 0 ? '▲ +' : '▼ '}${words(heatOf(change.change))}`, as: 'violet' }];
  const base = { key: 'load', ref, kind: 'load' as const, side: null, x: load.x, anchor: 'start' as const };
  const told = add(...states.flatMap((x) => blocks.map((block) => ({ ...base, lines: [...block, { y: block[1].y + 17 * s, size: 12, spans: [x] }] }))), ...blocks.map((lines) => ({ ...base, lines })));
  if (told && told.lines.length > 2 && change && view.reads === 'Duty') {
    let y = told.lines[1].y + 21 * s;
    const all = change.branches.filter((b) => b.moved);
    // The rest is told as one, so what stands here adds up to the change over it.
    const some = all.length > 3 ? all.slice(0, 2) : all;
    const rest = all.slice(some.length);
    const say = (q: number, of: string): Span[] => {
      const by = heatOf(q);
      return [{ text: `${q > 0 ? '+' : ''}${by.unit === heatOf(change.b ?? change.a ?? q).unit ? by.text : words(by)}`, as: 'violet' }, { text: ` ${of}` }];
    };
    for (const b of some) {
      y += 15 * s;
      // One branch only that moved moved by what is over it.
      const spans: Span[] = all.length === 1 ? [{ text: 'All at ', as: 'quiet' }, { text: b.unitId }] : say(b.change, b.unitId);
      if (!add({ ...base, key: `moved:${b.unitId}`, ref: unitRef(b.unitId), kind: 'moved', lines: [{ y, size: 12, spans }] })) break;
    }
    if (rest.length) add({ ...base, key: 'moved:rest', kind: 'moved', lines: [{ y: y + 15 * s, size: 12, spans: say(rest.reduce((n, b) => n + b.change, 0), `${rest.length} others`) }] });
  }

  // Each header by its name: the supply under the foot, the return over the top.
  // Its words stand clear of the arrowheads along it, which reach further out than the line.
  const half = (side: 'supply' | 'return') => Math.max(0, ...plan.pipes.filter((p) => p.line!.side === side).map((p) => Math.max(drawnWidth(view.look(p).width, s) / 2, arrowSize(view.look(p).width, s, false) * 0.72)));
  const changed = (ref: string | undefined): Span[] => {
    const d = ref ? marks.diff.get(ref) : undefined;
    return d ? [{ text: `  ${d.mark ?? ''} ${d.text}`, as: 'violet' }] : [];
  };
  let from = scene.supply.x;
  for (const side of ['supply', 'return'] as const) {
    if (!plan.pipes.some((p) => p.line!.side === side)) continue;
    const v = loop[side];
    const at = side === 'supply' ? { x: scene.supply.x, y: scene.supply.y + half(side) + 13 * s } : { x: scene.back.x, y: scene.back.y - half(side) - 6 * s };
    const name = side === 'supply' ? 'Supply' : 'Return';
    const spans: Span[] = v ? [{ text: `${name} `, as: 'quiet' }, { text: words(showValue(v, units)) }, ...changed(v.ref)] : [{ text: `${name}, temperature not stated`, as: 'quiet' }];
    const it = add({ key: side, ref: v?.ref ?? loopRef(loop.id), kind: 'header', side, x: at.x, anchor: 'start', lines: [{ y: at.y, size: 12, strong: true, spans }] });
    if (side === 'supply' && it) from = it.box.x + it.box.w + 18 * s;
  }
  if (loop.flow) add({ key: 'flow', ref: loop.flow.ref, kind: 'header', side: 'supply', x: from, anchor: 'start', lines: [{ y: scene.supply.y + half('supply') + 13 * s, size: 12, strong: true, spans: [{ text: words(showValue(loop.flow, units)) }, ...changed(loop.flow.ref)] }] });

  // ── the other readings, then the names ──
  for (const n of order) if (rank(n) >= 1e6) cardFor(n);
  for (const n of order) {
    const at = out.get(n.id)!;
    const x = at.tag.x + at.tag.w / 2;
    const top = (at.set ? at.set.box.y + at.set.box.h : at.tag.y + at.tag.h) + 13.5 * s;
    const quiet = n.user?.words ?? [];
    const as = (lines: string[], words: string[]) => {
      const all = [...lines, ...words];
      const w = Math.max(...all.map(sansWidth)) * s;
      return { x, y: top, lines, quiet: words, box: { x: x - w / 2, y: top - 10.5 * s, w, h: (all.length * LEADING + (words.length && lines.length ? 2 : 0) + 1) * s } };
    };
    // Why no line runs to a unit is told before what kind of unit it is.
    at.name = put([...(n.lines?.length ? [as(n.lines, quiet)] : []), ...(quiet.length ? [as([], quiet)] : [])], false, n);
  }

  // Close in there is room for what each branch carries under every name, or for none of them.
  if (view.lens === 'process' && !change && s < CLOSE) {
    const flows = nodes.flatMap((n) => {
      const user = n.user?.role === 'user' && n.user.counted ? loop.users.find((u) => u.unitId === n.unit!.id) : undefined;
      const at = out.get(n.id)!.name;
      return user?.flow && at ? [line({ key: `flow:${n.id}`, ref: user.flow.ref, kind: 'flow', side: 'supply', x: at.x, anchor: 'middle', lines: [{ y: at.box.y + at.box.h + 11.5 * s, size: 12, spans: [{ text: words(showValue(user.flow, units)), as: 'quiet' }] }] })] : [];
    });
    const was = taken.length;
    if (flows.length === loop.users.filter((u) => u.flow).length && flows.every((w) => put([w]))) said.push(...flows);
    else taken.length = was;
  }
  if (plan.pipes.length) add(...NOTES.map((text) => ({ key: 'note', ref: null, kind: 'note' as const, side: null, x: scene.note.x, anchor: 'end' as const, lines: [{ y: scene.note.y + half('supply') + 13 * s, size: 12, spans: [{ text, as: 'quiet' as const }] }] })));
  // A callout under the asked unit's tag stands for its name.
  const unsaid = nodes.reduce((k, n) => k + (n !== asked && n.lines?.length && !out.get(n.id)!.name?.lines.length ? 1 : 0) + (cardsOf(n, view, marks, now).length && !out.get(n.id)!.card ? 1 : 0), 0);
  return { units: out, words: said, unsaid };
}

/** A trace's numbered inputs. The traced unit's own are under its tag, where its name was: the panel alongside them says
 *  what it is. A unit whose reading is an input wears the number on that reading. */
function calloutsOn(plan: Plan, view: LensView, marks: Marks, s: number, now: Now, first: Omit<LoopSaid, 'callouts'>): Callout[] {
  const held: Held[] = solidOf(plan, view, s).map((box) => ({ box, w: 6 }));
  const asked = askedOf(plan, now.trace);
  for (const n of plan.nodes) {
    const at = first.units.get(n.id);
    if (!at) continue;
    const mine = n === asked || n.ref === now.sel;
    held.push({ box: at.tag, w: 12 });
    if (at.card) held.push({ box: at.card.box, w: mine || marks.diff.has(n.ref) ? 12 : 5 });
    if (at.set) held.push({ box: at.set.box, w: 12 });
    if (at.name && !mine) held.push({ box: at.name.box, w: 2 });
  }
  for (const w of first.words) held.push({ box: w.box, w: w.kind === 'note' || w.kind === 'flow' ? 2 : w.kind === 'header' ? 6 : 12 });
  return placeCallouts(plan, view, now.trace!, now.areas, now.units, s, held, new Map(), first.units);
}

/** The words a line of a loop is written in: the ink of its side, dark enough on paper to read. */
export const wordInk = (w: LoopWord, view: LensView): string | undefined => (w.side && view.loop ? sideInk(view.loop, w.side) : undefined);
