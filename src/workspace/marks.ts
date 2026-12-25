// What a person's work adds to the drawing: drafts, differences between two runs, findings and pins, by ref.
import { isImpossible, loopOf, streamRef, streamValue, targetOf, unitRef, type FlowsheetSheet, type SheetValue } from '@/lib/sheet';
import { brief, num, paired, showChange, showLike, showValue, words, type Shown, type Units } from './format';
import { inputShown } from './inputs';
import { parameterTarget, type Badge } from './lens';
import { changed, loopChange } from './loopCompare';
import type { Change, changedInputs, Comparison, Lens, FlowBasis } from './state';

export interface Marks {
  draft: Set<string>;
  /** What differs between two compared runs, the change of the largest reading first. */
  diff: Map<string, Badge>;
  /** The side of a comparison on the sheet; null while one run stands alone. */
  side: 'base' | 'other' | null;
  /** Inputs two compared runs were given differently, each as its two values. */
  set: Map<string, string[]>;
  finding: Set<string>;
  /** Units that hold an input at a value no unit can have. */
  never: Set<string>;
  pinned: Set<string>;
  /** Which of a probe's paths stands on the sheet. */
  pathShown: number;
}

const HEAT = /^[kMG]?J\/(h|hr|s)$/;
/** A unit's heat duty or the heat it takes from one utility, whose sign says which way the heat goes. Going the same way in both runs, it is compared by its size, so more cooling reads as more. A utility's own name says what it does, and `way` is left out. */
export function dutySizes(a: SheetValue, b: SheetValue): { from: number; to: number; way: 'heating' | 'cooling' | null } | null {
  const duty = /:(derived\.duty|result\.[^:]*\bduty)$/i.test(a.ref);
  if (!(duty || (/^unit:.*:utility\./.test(a.ref) && HEAT.test(a.unit))) || typeof a.value !== 'number' || typeof b.value !== 'number' || a.value * b.value <= 0) return null;
  return { from: Math.abs(a.value), to: Math.abs(b.value), way: !duty ? null : a.value > 0 ? 'heating' : 'cooling' };
}

function badge(from: number, to: number, unit: string, units: Units): Badge | null {
  if (!changed(from, to)) return null;
  const up = to > from;
  const share = from !== 0 ? (to - from) / Math.abs(from) : null;
  const text = unit === 'K' ? words(showChange(to - from, unit, units)) : share !== null ? `${share > 0 ? '+' : '−'}${num(Math.abs(share * 100), 2)} %` : words(showChange(to - from, unit, units));
  return { text, tone: 'plain', mark: up ? '▲' : '▼' };
}

/** A difference that stands over a unit: both readings, and the change in their own unit. `say` writes an amount. One
 *  that a run has nothing of reads “none” there, and the change is the whole of the other's. */
function between(from: number | null, to: number | null, say: (n: number) => Shown): Badge | null {
  if (from === null ? to === null : to !== null && !changed(from, to)) return null;
  const by = (to ?? 0) - (from ?? 0);
  const [a, b, d] = [from === null ? null : say(from), to === null ? null : say(to), say(by)];
  const one = (a ?? b)!.unit;
  const alike = [a, b].every((x) => !x || x.unit === one);
  const as = (x: Shown | null) => (x ? (alike ? x.text : words(x)) : 'none');
  const mark = by > 0 ? '▲' : '▼';
  const sign = by > 0 ? '+' : '';
  return { text: `${sign}${words(d)}`, tone: 'plain', mark, pair: { from: as(a), to: as(b), bare: `${mark} ${sign}${d.unit === one ? d.text : words(d)}` } };
}

/** Two records of one plant, whose tags name the same equipment. */
export const samePlant = ({ base, other }: Pick<Comparison, 'base' | 'other'>) => base.plant !== null && base.plant === other.plant;

/** The run of a comparison that is off the sheet for now, where both are of one plant. */
export const besideOf = (c: Comparison | null): FlowsheetSheet | null => (c && samePlant(c) ? (c.showing === 'base' ? c.other : c.base) : null);

/** What a loop's drawing writes differently under a lens: the reading over each unit, and what the loop itself carries. */
function loopDiffs(c: Comparison, id: string, lens: Lens, units: Units): Map<string, Badge> {
  const out = new Map<string, Badge>();
  const [a, b] = [loopOf(c.base, id), loopOf(c.other, id)];
  const change = loopChange(c, id);
  const amount = (v: SheetValue | null | undefined) => (typeof v?.value === 'number' ? Math.abs(v.value) : null);
  // A duty is written by its size, since the loop tells its direction, and in the unit of the loop's load.
  const heat = (n: number) => showLike(n, Math.max(change?.a ?? 0, change?.b ?? 0) || n, change?.unit ?? 'kJ/hr', units);
  const rows = [...new Set([...(a?.users ?? []), ...(b?.users ?? [])].map((u) => u.unitId))].flatMap((unit) => {
    const [mine, theirs] = [a, b].map((l) => l?.users.find((u) => u.unitId === unit));
    const read = (u: typeof mine) => (lens === 'flow' ? u?.flow : u?.duty);
    const at = read(mine) ?? read(theirs);
    if (!at || (read(mine) && read(theirs) && read(mine)!.unit !== read(theirs)!.unit)) return [];
    const [from, to] = [amount(read(mine)), amount(read(theirs))];
    const m = between(from, to, lens === 'flow' ? (n) => showLike(n, Math.max(from ?? 0, to ?? 0), at.unit, units) : heat);
    return m ? [{ ref: unitRef(unit), m, size: Math.abs((to ?? 0) - (from ?? 0)) }] : [];
  });
  for (const { ref, m } of rows.sort((x, y) => y.size - x.size)) out.set(ref, m);
  for (const key of ['load', 'flow', 'supply', 'return'] as const) {
    const [v, w] = [a?.[key], b?.[key]];
    if (typeof v?.value !== 'number' || typeof w?.value !== 'number' || v.unit !== w.unit || !changed(v.value, w.value)) continue;
    const by = w.value - v.value;
    const of = w.value;
    out.set(w.ref, { text: `${by > 0 && v.unit !== 'K' ? '+' : ''}${words(v.unit === 'K' ? showChange(by, v.unit, units) : key === 'load' ? heat(by) : showLike(by, of, v.unit, units))}`, tone: 'plain', mark: by > 0 ? '▲' : '▼' });
  }
  return out;
}

/** The value a person had open when they compared, as both runs hold it: the thing it stands on and its two readings. Null where it is the same in both. */
export function askedOf(c: Comparison, units: Units): { ref: string; badge: Badge } | null {
  const ref = targetOf(c.before.view.value);
  if (!ref || !samePlant(c)) return null;
  const [a, b] = [c.base, c.other].map((sheet) => {
    const u = sheet.units.find((x) => unitRef(x.id) === ref);
    const all = u ? [u.duty, u.costs.installed, ...u.values] : (sheet.streams.find((x) => streamRef(x.key) === ref)?.values ?? []);
    return all.find((v) => v?.ref === c.before.view.value);
  });
  if (typeof a?.value !== 'number' || typeof b?.value !== 'number' || a.unit !== b.unit || !changed(a.value, b.value)) return null;
  return { ref, badge: { text: fromTo(a, b, units), tone: 'plain' } };
}
const fromTo = (a: Parameters<typeof showValue>[0], b: Parameters<typeof showValue>[0], units: Units) => {
  const [from, to] = paired(showValue(a, units), showValue(b, units));
  return `${from.unit === to.unit ? from.text : words(from)} → ${words(to)}`;
};

/** The differences the lens can show beside equipment and pipes, from the baseline to the alternative. */
export function diffsOf(c: Comparison | null, lens: Lens, basis: FlowBasis, units: Units, loop?: string | null): Map<string, Badge> {
  const out = new Map<string, Badge>();
  if (!c || !samePlant(c)) return out;
  if (loop && lens !== 'cost') return lens === 'evidence' ? out : loopDiffs(c, loop, lens, units);
  const field = lens === 'temperature' ? 'temperature' : basis;
  if (lens === 'process' || lens === 'temperature' || lens === 'flow') {
    const other = new Map(c.other.streams.map((s) => [s.key, s]));
    for (const s of c.base.streams) {
      const t = other.get(s.key);
      const a = streamValue(s, lens === 'process' ? 'massFlow' : field);
      const b = t && streamValue(t, lens === 'process' ? 'massFlow' : field);
      if (typeof a?.value !== 'number' || typeof b?.value !== 'number' || a.unit !== b.unit) continue;
      const m = badge(a.value, b.value, a.unit, units);
      if (m) out.set(`stream:${s.key}`, m);
    }
  }
  // The plain drawing also answers the question the person came with, where the change was asked of.
  const asked = lens === 'process' ? askedOf(c, units) : null;
  if (asked) out.set(asked.ref, asked.badge);
  if (lens === 'cost' || lens === 'duty') {
    const other = new Map(c.other.units.map((u) => [u.id, u]));
    const rows = c.base.units.flatMap((u) => {
      const t = other.get(u.id);
      const a = lens === 'cost' ? u.costs.installed : u.duty;
      const b = lens === 'cost' ? t?.costs.installed : t?.duty;
      if (typeof a?.value !== 'number' || typeof b?.value !== 'number' || a.unit !== b.unit) return [];
      const size = dutySizes(a, b);
      const [from, to] = [size?.from ?? a.value, size?.to ?? b.value];
      const m = between(from, to, lens === 'cost' ? (n) => ({ text: `${n < 0 ? '−' : ''}${brief(Math.abs(n))}`, unit: '' }) : (n) => showLike(n, Math.max(Math.abs(from), Math.abs(to)), a.unit, units));
      return m ? [{ ref: unitRef(u.id), m, size: Math.abs(to - from) }] : [];
    });
    for (const { ref, m } of rows.sort((x, y) => y.size - x.size)) out.set(ref, m);
  }
  return out;
}

type Differing = ReturnType<typeof changedInputs>;

/** What was set differently, by the unit or stream it belongs to. */
function setOn(inputs: Differing, units: Units): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const i of inputs) {
    if (!i.target) continue;
    const [a, b] = paired(inputShown(i.a, i.spec, units), inputShown(i.b, i.spec, units));
    out.set(i.target, [...(out.get(i.target) ?? []), `${a.unit === b.unit ? a.text : words(a)} → ${words(b)}`]);
  }
  return out;
}

export function marksOf(sheet: FlowsheetSheet, changes: Change[], diff: Map<string, Badge>, pinned: Set<string>, pathShown: number, inputs: Differing, units: Units, side: Marks['side'] = null): Marks {
  const finding = new Set<string>();
  const never = new Set(sheet.findings.filter(isImpossible).flatMap((f) => f.unitIds.map((u) => `unit:${u}`)));
  for (const f of sheet.findings) if (f.status !== 'pass') [...f.unitIds.map((u) => `unit:${u}`), ...f.streamKeys.map((k) => `stream:${k}`)].forEach((r) => finding.add(r));
  const set = setOn(inputs, units);
  // An input the person had open is told once, as what was set.
  const again = (ref: string, b: Badge) => inputs.some((i) => i.target === ref && b.text === fromTo({ ...i, value: i.a }, { ...i, value: i.b }, units));
  const told = new Map([...diff].filter(([ref, b]) => !again(ref, b)));
  return { draft: new Set(changes.map((c) => parameterTarget(c.key, sheet)).filter((x): x is string => !!x)), diff: told, side, set, finding, never, pinned, pathShown };
}
