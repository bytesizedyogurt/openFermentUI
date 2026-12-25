// What a person's work adds to the drawing: drafts, differences between two runs, findings and pins, by ref.
import { isImpossible, loopOf, streamRef, streamValue, targetOf, unitRef, type FlowsheetSheet, type SheetValue } from '@/lib/sheet';
import { num, paired, showChange, showValue, words, type Units } from './format';
import { inputShown } from './inputs';
import { parameterTarget, type Badge } from './lens';
import type { Change, changedInputs, Comparison, Lens, FlowBasis } from './state';

export interface Marks {
  draft: Set<string>;
  diff: Map<string, Badge>;
  /** Inputs two compared runs were given differently, each as its two values. */
  set: Map<string, string[]>;
  finding: Set<string>;
  /** Units that hold an input at a value no unit can have. */
  never: Set<string>;
  pinned: Set<string>;
  /** Which of a probe's paths stands on the sheet. */
  pathShown: number;
}

/** A relative change too small to read as one: rounding in the solver's last figures. */
const STILL = 1e-5;

export const changed = (a: number, b: number) => Math.abs(b - a) > STILL * Math.max(Math.abs(a), Math.abs(b), 1e-12);

const HEAT = /^[kMG]?J\/(h|hr|s)$/;
/** A unit's heat duty or the heat it takes from one utility, whose sign says which way the heat goes. Going the same way in both runs, it is compared by its size, so more cooling reads as more. A utility's own name says what it does, and `way` is left out. */
export function dutySizes(a: SheetValue, b: SheetValue): { from: number; to: number; way: 'heating' | 'cooling' | null } | null {
  const duty = /:(derived\.duty|result\.Duty)$/.test(a.ref);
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

/** Two records of one plant, whose tags name the same equipment. */
export const samePlant = ({ base, other }: Pick<Comparison, 'base' | 'other'>) => base.plant !== null && base.plant === other.plant;

/** What a loop's drawing writes under a lens, by ref. A duty is written by its size, since the loop tells its direction. */
function writtenOn(sheet: FlowsheetSheet, loop: string, lens: Lens): Map<string, SheetValue> {
  const l = loopOf(sheet, loop);
  if (!l || lens === 'cost' || lens === 'evidence') return new Map();
  const by = {
    process: [l.load, l.supply, l.return, ...l.users.flatMap((u) => [u.duty, u.flow])],
    temperature: [l.supply, l.return],
    flow: l.users.map((u) => u.flow),
    duty: [l.load, ...l.users.map((u) => u.duty)],
  }[lens];
  return new Map(by.filter((v): v is SheetValue => !!v).map((v) => [v.ref, v]));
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
  if (loop && lens !== 'cost') {
    const other = writtenOn(c.other, loop, lens);
    for (const [ref, a] of writtenOn(c.base, loop, lens)) {
      const b = other.get(ref);
      if (typeof a.value !== 'number' || typeof b?.value !== 'number' || a.unit !== b.unit) continue;
      const m = a.unit === 'K' ? badge(a.value, b.value, a.unit, units) : badge(Math.abs(a.value), Math.abs(b.value), a.unit, units);
      if (m) out.set(ref, m);
    }
    return out;
  }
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
    for (const u of c.base.units) {
      const t = other.get(u.id);
      const a = lens === 'cost' ? u.costs.installed : u.duty;
      const b = lens === 'cost' ? t?.costs.installed : t?.duty;
      if (typeof a?.value !== 'number' || typeof b?.value !== 'number') continue;
      const size = dutySizes(a, b);
      const m = badge(size?.from ?? a.value, size?.to ?? b.value, a.unit, units);
      if (m) out.set(`unit:${u.id}`, m);
    }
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

export function marksOf(sheet: FlowsheetSheet, changes: Change[], diff: Map<string, Badge>, pinned: Set<string>, pathShown: number, inputs: Differing, units: Units): Marks {
  const finding = new Set<string>();
  const never = new Set(sheet.findings.filter(isImpossible).flatMap((f) => f.unitIds.map((u) => `unit:${u}`)));
  for (const f of sheet.findings) if (f.status !== 'pass') [...f.unitIds.map((u) => `unit:${u}`), ...f.streamKeys.map((k) => `stream:${k}`)].forEach((r) => finding.add(r));
  const set = setOn(inputs, units);
  // An input the person had open is told once, as what was set.
  const again = (ref: string, b: Badge) => inputs.some((i) => i.target === ref && b.text === fromTo({ ...i, value: i.a }, { ...i, value: i.b }, units));
  const told = new Map([...diff].filter(([ref, b]) => !again(ref, b)));
  return { draft: new Set(changes.map((c) => parameterTarget(c.key, sheet)).filter((x): x is string => !!x)), diff: told, set, finding, never, pinned, pathShown };
}
