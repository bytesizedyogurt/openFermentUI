// What two runs say against each other: how one reading moved, what can be set side by side, and what limits a
// conclusion. Every difference is the alternative minus the baseline, worked out from the two records for reading.
import { isImpossible, loopOf, plantName, streamName, streamRef, unitRef, type FlowsheetSheet, type SheetStream, type SheetUnit, type SheetValue } from '@/lib/sheet';
import type { RunReport } from '@/lib/studies';
import { isDifference, num, plural, prettyUnit, show, showChange, words, type Units } from './format';
import { agentOf, heatsOf, mostHeat } from './heat';
import { inputName, inputWords, setValues } from './inputs';
import { changed } from './loopCompare';
import { dutySizes, samePlant } from './marks';
import type { changedInputs, Comparison, FlowBasis, Lens, TwoRuns } from './state';

/** One reading in both runs, the baseline's first; null where a run's record leaves it out. */
export interface Pair {
  label: string;
  ref: string;
  a: SheetValue | null;
  b: SheetValue | null;
  /** A duty left over once a unit's heating and its cooling are set against each other. */
  net?: boolean;
  /** What the label's thing is read for, or where its change goes on to. */
  of?: string;
}

export type Difference =
  | { kind: 'same' }
  | { kind: 'moved'; up: boolean; by: string; share: string | null; zero: boolean; exact: string }
  | { kind: 'words' }
  | { kind: 'one'; in: 'baseline' | 'alternative' }
  | { kind: 'units'; words: string };

const states = (v: SheetValue | null | undefined): v is SheetValue => v?.value !== null && v?.value !== undefined;

const inUnit = (v: SheetValue) => (v.unit ? `in ${prettyUnit(v.unit)}` : 'recorded without a unit');

const percent = (share: number) => `${share > 0 ? '+' : '−'}${num(Math.abs(share), 3)} %`;

/** How a reading moved, or why no difference can be worked out. */
export function differenceOf({ a, b, net }: Pick<Pair, 'a' | 'b' | 'net'>, units: Units): Difference {
  if (!states(a) || !states(b)) return states(a) || states(b) ? { kind: 'one', in: states(a) ? 'baseline' : 'alternative' } : { kind: 'same' };
  if (a.unit !== b.unit) return { kind: 'units', words: `The baseline is ${inUnit(a)} and the alternative is ${inUnit(b)}. No difference calculated.` };
  if (typeof a.value !== 'number' || typeof b.value !== 'number') return { kind: a.value === b.value ? 'same' : 'words' };
  if (!changed(a.value, b.value)) return { kind: 'same' };
  const sum = (p: number, q: number) => `${q} − ${p} = ${Number((q - p).toPrecision(12))} ${a.unit}`.replace('− -', '+ ').trim();
  const size = dutySizes(a, b);
  if (size) {
    const more = size.to - size.from;
    return { kind: 'moved', up: more > 0, by: `${words(show(Math.abs(more), a.unit, units))} ${more > 0 ? 'more' : 'less'}${size.way ? ` ${net ? 'net ' : ''}${size.way}` : ''}`, share: percent((more / size.from) * 100), zero: false, exact: `Alternative minus baseline, by magnitude: ${sum(size.from, size.to)}` };
  }
  const by = b.value - a.value;
  const kelvins = a.unit === 'K' && isDifference(a.ref, a.label);
  // A temperature's zero is a choice of scale, so a share of one says nothing.
  const share = a.unit === 'K' && !kelvins ? null : a.value === 0 ? null : (by / Math.abs(a.value)) * 100;
  return {
    kind: 'moved',
    up: by > 0,
    by: words(showChange(by, a.unit, kelvins ? 'recorded' : units, a.value)),
    share: share === null ? null : percent(share),
    zero: a.value === 0,
    exact: `Alternative minus baseline: ${sum(a.value, b.value)}`,
  };
}

/** A number of the run on the sheet as the run alongside it holds it, signed the way it stands here: a sum may take a duty
 *  with its sign turned. Null where the two cannot be set alongside each other. */
export function inOther(here: unknown, mine: SheetValue | undefined, theirs: SheetValue | undefined): { value: number; differs: boolean } | null {
  const [a, b] = [mine?.value, theirs?.value];
  if (typeof here !== 'number' || typeof a !== 'number' || typeof b !== 'number' || mine!.unit !== theirs!.unit || changed(Math.abs(a), Math.abs(here))) return null;
  return { value: a * here < 0 ? -b : b, differs: changed(a, b) };
}

/** Every reading either list has, matched by ref. */
export function pairsOf(base: SheetValue[], other: SheetValue[]): Pair[] {
  const theirs = new Map(other.map((v) => [v.ref, v]));
  const ours = new Set(base.map((v) => v.ref));
  return [...base.map((a) => ({ label: a.label, ref: a.ref, a, b: theirs.get(a.ref) ?? null })), ...other.filter((v) => !ours.has(v.ref)).map((b) => ({ label: b.label, ref: b.ref, a: null, b }))].filter((p) => states(p.a) || states(p.b));
}

/** The readings of one unit or stream in both runs. A figure the record repeats under another name is told once. */
export function pairsAt({ base, other }: Pick<Comparison, 'base' | 'other'>, ref: string): Pair[] {
  const told = new Set<string>();
  const u = base.units.find((x) => unitRef(x.id) === ref);
  const duty = u && netOf(u) ? u.duty?.ref : undefined;
  return pairsOf(readingsAt(base, ref), readingsAt(other, ref))
    .filter(({ a, b }) => {
      const says = a?.value && b?.value ? `${a.value}/${b.value}/${a.unit}` : null;
      return says === null || !(typeof a!.value === 'number' && told.has(says)) && !!told.add(says);
    })
    .map((p) => (p.ref === duty ? { ...p, net: true } : p));
}
/** The heat a unit takes from or gives to each utility. */
const heats = (u: SheetUnit) => u.values.filter((v) => v.ref.startsWith(`${unitRef(u.id)}:utility.`) && /J\//.test(v.unit) && typeof v.value === 'number' && v.value !== 0);
/** Whether a unit heats and cools at once, as a column does, so its one duty is what the two leave over. */
export const netOf = (u: SheetUnit): boolean => new Set(heats(u).map((v) => Math.sign(v.value as number))).size > 1;

function readingsAt(sheet: FlowsheetSheet, ref: string): SheetValue[] {
  const u = ref.startsWith('unit:') ? sheet.units.find((x) => unitRef(x.id) === ref) : undefined;
  // An exchanger's design states the heat duty again, in its own units.
  const again = [u?.duty?.ref, u?.duty && `${ref}:result.Duty`];
  if (u) {
    // Alongside a net duty stand the heating and the cooling it is made of.
    const parts = netOf(u) ? heats(u) : [];
    return [u.duty, ...parts, u.costs.installed, ...u.values.filter((v) => !again.includes(v.ref) && !parts.includes(v))].filter((v): v is SheetValue => !!v);
  }
  return (ref.startsWith('stream:') ? sheet.streams.find((x) => streamRef(x.key) === ref)?.values.filter((v) => !v.ref.includes(':component.')) : undefined) ?? [];
}

export interface Moved extends Pair {
  size: number;
}
/** What moved on the drawing under the lens in hand, the largest first: over a loop, what its branches carry. The plain
 *  drawing lists the heat that moved and then the flows. */
export function movedOn({ base, other }: Pick<Comparison, 'base' | 'other'>, lens: Lens, basis: FlowBasis, loop?: string | null): Moved[] {
  if (!samePlant({ base, other }) || lens === 'evidence') return [];
  if (loop && lens !== 'cost') return movedOnLoop({ base, other }, loop, lens);
  if (lens === 'cost') return costMoved(base, other, loop);
  if (lens === 'duty') return heatMovedAt(base, other);
  if (lens === 'temperature') return streamsMoved(base, other, 'temperature');
  if (lens === 'flow') return streamsMoved(base, other, basis);
  return [...heatMovedAt(base, other), ...streamsMoved(base, other, 'massFlow')];
}

const larger = (p: Moved, q: Moved) => q.size - p.size;
function pairOf(ref: string, label: string, a: SheetValue | null | undefined, b: SheetValue | null | undefined): Moved[] {
  return typeof a?.value === 'number' && typeof b?.value === 'number' && a.unit === b.unit && changed(a.value, b.value) ? [{ ref, label, a, b, size: Math.abs(b.value - a.value) }] : [];
}

function costMoved(base: FlowsheetSheet, other: FlowsheetSheet, loop?: string | null): Moved[] {
  const on = loop ? new Set([base, other].flatMap((x) => loopOf(x, loop)).flatMap((l) => (l ? [l.supplier, ...l.users.map((u) => u.unitId)] : []))) : null;
  const theirs = new Map(other.units.map((u) => [u.id, u]));
  return base.units.filter((u) => !on || on.has(u.id)).flatMap((u) => pairOf(unitRef(u.id), u.id, u.costs.installed, theirs.get(u.id)?.costs.installed)).sort(larger);
}

/** The heat each unit takes from or gives to a utility, by the value the record writes for it. One that a run is without counts whole. */
function heatMovedAt(base: FlowsheetSheet, other: FlowsheetSheet): Moved[] {
  const [theirs, least] = [new Map(other.units.map((u) => [u.id, u])), mostHeat(base, other) * 1e-6];
  const size = (v: SheetValue | null) => (typeof v?.value === 'number' ? Math.abs(v.value) * inKJ(v.unit) : 0);
  return base.units
    .flatMap((u) => {
      const w = theirs.get(u.id);
      return w ? pairsOf(heatsOf(base, u), heatsOf(other, w)).map((p) => ({ ...p, label: u.id, of: agentOf((p.a ?? p.b)!), size: Math.abs(size(p.b) - size(p.a)) })) : [];
    })
    .filter((p) => Math.max(size(p.a), size(p.b)) > least && changed(size(p.a), size(p.b)))
    .sort(larger);
}
/** What one of a heat's unit is worth in kJ/hr. */
const inKJ = (unit: string) => ({ k: 1, M: 1e3, G: 1e6 })[unit.charAt(0)] ?? 1;

/** The streams that carry another amount or are at another temperature. One change that a unit hands on whole, as a tank
 *  does its feed's, is one line, at the stream that is met first. */
function streamsMoved(base: FlowsheetSheet, other: FlowsheetSheet, field: string): Moved[] {
  const theirs = new Map(other.streams.map((x) => [x.key, x]));
  const read = (x: SheetStream | undefined) => x?.values.find((v) => v.ref === `stream:${x.key}:${field}`);
  const rows = base.streams.flatMap((x) => pairOf(streamRef(x.key), streamName(x), read(x), read(theirs.get(x.key))).map((m) => ({ ...m, x, by: Number(m.b!.value) - Number(m.a!.value) })));
  type Row = (typeof rows)[number];
  const before = (r: Row) => rows.find((p) => p !== r && !!r.x.from && p.x.to === r.x.from && Math.abs(p.by - r.by) <= 1e-6 * Math.abs(r.by));
  const first = (r: Row): Row => {
    const seen = [r];
    for (let p = before(r); p; p = before(p)) {
      if (seen.includes(p)) return seen.reduce((a, b) => (rows.indexOf(a) < rows.indexOf(b) ? a : b));
      seen.push(p);
    }
    return seen[seen.length - 1];
  };
  const chains = new Map<Row, string[]>();
  for (const r of rows) {
    const f = first(r);
    chains.set(f, [...(chains.get(f) ?? []), ...(f === r ? [] : [r.label])]);
  }
  return [...chains].map(([{ x: _x, by: _by, ...m }, on]) => ({ ...m, ...(on.length ? { of: `and downstream in ${on.length > 3 ? `${on.slice(0, 2).join(', ')} and ${on.length - 2} more` : on.join(', ')}` } : {}) })).sort(larger);
}

/** The branches of a loop that differ, by the reading their units wear under the lens. One that a run lacks counts whole. */
function movedOnLoop({ base, other }: Pick<Comparison, 'base' | 'other'>, id: string, lens: Lens): Moved[] {
  const [a, b] = [loopOf(base, id), loopOf(other, id)];
  if (lens === 'temperature')
    return (['supply', 'return'] as const).flatMap((side) => {
      const [p, q] = [a?.[side] ?? null, b?.[side] ?? null];
      return typeof p?.value === 'number' && typeof q?.value === 'number' && changed(p.value, q.value) ? [{ ref: q.ref, label: side === 'supply' ? 'Supply' : 'Return', a: p, b: q, size: Math.abs(q.value - p.value) }] : [];
    });
  const read = (l: typeof a, unit: string) => {
    const u = l?.users.find((x) => x.unitId === unit);
    return (lens === 'flow' ? u?.flow : u?.duty) ?? null;
  };
  const size = (v: SheetValue | null) => (typeof v?.value === 'number' ? Math.abs(v.value) : 0);
  return [...new Set([...(a?.users ?? []), ...(b?.users ?? [])].map((u) => u.unitId))]
    .map((unit) => ({ ref: unitRef(unit), label: unit, a: read(a, unit), b: read(b, unit) }))
    .filter((p) => changed(size(p.a), size(p.b)) && (!p.a || !p.b || p.a.unit === p.b.unit))
    .map((p) => ({ ...p, size: Math.abs(size(p.b) - size(p.a)) }))
    .sort((p, q) => q.size - p.size);
}

export interface Unmatched {
  ref: string;
  tag: string;
  in: 'base' | 'other';
}
/** Units and streams one of the two drawings holds and the other lacks. */
export function unmatchedIn({ base, other }: TwoRuns): Unmatched[] {
  if (!samePlant({ base, other })) return [];
  const lone = (from: FlowsheetSheet, to: FlowsheetSheet, side: 'base' | 'other'): Unmatched[] => {
    const units = new Set(to.units.map((u) => u.id));
    const streams = new Set(to.streams.map((x) => x.key));
    return [
      ...from.units.filter((u) => !units.has(u.id)).map((u) => ({ ref: unitRef(u.id), tag: u.id, in: side })),
      ...from.streams.filter((x) => !streams.has(x.key)).map((x) => ({ ref: streamRef(x.key), tag: streamName(x), in: side })),
    ];
  };
  return [...lone(base, other, 'base'), ...lone(other, base, 'other')];
}

/** A side whose run was given an input at a value no unit can have, by name: a simulator answered it, and no plant
 *  is behind the answer, so the comparison shows no effect of anything. */
export function noEvidence(c: TwoRuns): string[] {
  return ([['alternative', c.otherReport], ['baseline', c.baseReport]] as const).flatMap(([which, r]) => {
    const why = Object.values(r?.parameters?.impossible ?? {}).map((w) => w.replace(/\.$/, ''));
    return why.length ? [`The ${which} has a physically impossible input. ${why.join('. ')}. Do not use its results to judge an effect.`] : [];
  });
}

/** What is between the numbers and a conclusion, and the plain reading when nothing does. */
export function limitsOf(c: TwoRuns, set: ReturnType<typeof changedInputs>, unmatched: Unmatched[], units: Units = 'plant'): { list: string[]; clear: string | null } {
  const { base, other, baseReport: a, otherReport: b } = c;
  const list: string[] = [];
  const plant = (s: FlowsheetSheet) => (s.plant ? plantName(s.title) : `${s.title} (plant not recorded)`);
  if (!samePlant(c)) {
    list.push(`${base.plant && other.plant ? 'These runs model different plants' : 'These runs cannot be matched to the same plant'}: ${plant(base)} and ${plant(other)}. The same tag may be different equipment in each, so only plant results with the same name are compared.`);
    if (a && b && a.run.engine !== b.run.engine) list.push(`The simulation engines differ: ${a.run.engine} in the baseline, ${b.run.engine} in the alternative.`);
    return { list, clear: null };
  }
  if (base.configuration !== other.configuration) list.push(`The configurations differ: ${base.configuration ?? 'the default'} in the baseline, ${other.configuration ?? 'the default'} in the alternative. The equipment itself may differ.`);
  if (!a || !b) {
    if (!base.runId || !other.runId) list.push('At least one side has no linked run, so its inputs and software versions are unknown.');
    return { list, clear: null };
  }
  if (a.run.engine !== b.run.engine) list.push(`The simulation engines differ: ${a.run.engine} in the baseline, ${b.run.engine} in the alternative.`);
  for (const k of new Set([...Object.keys(a.run.versions), ...Object.keys(b.run.versions)]))
    if (a.run.versions[k] !== b.run.versions[k]) list.push(`The ${k} version differs: ${a.run.versions[k] ?? 'not recorded'} in the baseline, ${b.run.versions[k] ?? 'not recorded'} in the alternative.`);
  if (set.length > 1) list.push(`${set.length} inputs differ. This comparison cannot isolate their individual effects.`);
  const own = (r: RunReport) => setValues(r).length === 0;
  if (own(a) !== own(b)) {
    const [asBuilt, solved] = own(a) ? ['baseline', 'alternative'] : ['alternative', 'baseline'];
    const one = set.length === 1 ? set[0] : null;
    const back = one && ` To exclude that, open the ${solved}, set ${inputName(one.key, one.spec.label, base)} back to ${inputWords(own(a) ? one.a : one.b, one.spec, units)}, run it, and compare with that run.`;
    list.push(`The ${asBuilt} shows the plant as the package built it. The ${solved} was solved again with its inputs. Solving again can change many values by itself, so part or all of a difference here may come from that.${back ?? ''}`);
  }
  if (unmatched.length) list.push(`${plural(unmatched.length, 'unit or stream appears', 'units and streams appear')} in only one of the runs, as listed below.`);
  const failing = (s: FlowsheetSheet) => new Set(s.findings.filter((f) => f.status === 'fail' && !isImpossible(f)).map((f) => f.checkId));
  const [was, now] = [failing(base), failing(other)];
  const fresh = [...now].filter((m) => !was.has(m)).length;
  if (fresh) list.push(`The alternative fails ${plural(fresh, 'check')} that the baseline does not. Review its findings before you rely on this comparison.`);
  if (list.length || noEvidence(c).length) return { list, clear: null };
  return {
    list,
    clear:
      set.length === 1
        ? 'One of the inputs compared differs. The plant, configuration, engine and recorded software versions match.'
        : 'No differences in the inputs compared. The plant, configuration, engine and recorded software versions match.',
  };
}
