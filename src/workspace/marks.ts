// What a person's work adds to the drawing: drafts, differences between two runs, findings and pins, by ref.
import { streamValue, type FlowsheetSheet, type SheetUnit } from '@/lib/sheet';
import { num, show, showChange, words, type Units } from './format';
import { parameterTarget, type Badge } from './lens';
import type { Change, changedInputs, Comparison, Lens, FlowBasis } from './state';

export interface Marks {
  draft: Set<string>;
  diff: Map<string, Badge>;
  /** Inputs two compared runs were given differently, each as its two values. */
  set: Map<string, string[]>;
  finding: Set<string>;
  pinned: Set<string>;
  unitsOf: Map<string, SheetUnit[]>;
  /** Which of a probe's paths stands on the sheet. */
  pathShown: number;
}

/** A relative change too small to read as one: rounding in the solver's last figures. */
const STILL = 1e-5;

export const changed = (a: number, b: number) => Math.abs(b - a) > STILL * Math.max(Math.abs(a), Math.abs(b), 1e-12);

function badge(from: number, to: number, unit: string, units: Units): Badge | null {
  if (!changed(from, to)) return null;
  const up = to > from;
  const share = from !== 0 ? (to - from) / Math.abs(from) : null;
  const text = unit === 'K' ? words(showChange(to - from, unit, units)) : share !== null ? `${share > 0 ? '+' : '−'}${num(Math.abs(share * 100), 2)} %` : words(showChange(to - from, unit, units));
  return { text, tone: 'plain', mark: up ? '▲' : '▼' };
}

/** The differences the lens can show beside equipment and pipes, from the baseline to the alternative. */
export function diffsOf(c: Comparison | null, lens: Lens, basis: FlowBasis, units: Units): Map<string, Badge> {
  const out = new Map<string, Badge>();
  if (!c) return out;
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
  if (lens === 'cost' || lens === 'duty') {
    const other = new Map(c.other.units.map((u) => [u.id, u]));
    for (const u of c.base.units) {
      const t = other.get(u.id);
      const a = lens === 'cost' ? u.costs.installed : u.duty;
      const b = lens === 'cost' ? t?.costs.installed : t?.duty;
      if (typeof a?.value !== 'number' || typeof b?.value !== 'number') continue;
      const m = badge(a.value, b.value, a.unit, units);
      if (m) out.set(`unit:${u.id}`, m);
    }
  }
  return out;
}

type Differing = ReturnType<typeof changedInputs>;

/** What was set differently, by the unit or stream it belongs to. */
function setOn(inputs: Differing, units: Units): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const say = (v: Differing[number]['a'], unit: string) => (typeof v === 'number' ? show(v, unit, units) : { text: String(v), unit: '' });
  for (const i of inputs) {
    if (!i.target) continue;
    const [a, b] = [say(i.a, i.unit), say(i.b, i.unit)];
    out.set(i.target, [...(out.get(i.target) ?? []), `${a.unit === b.unit ? a.text : words(a)} → ${words(b)}`]);
  }
  return out;
}

export function marksOf(sheet: FlowsheetSheet, changes: Change[], diff: Map<string, Badge>, pinned: Set<string>, pathShown: number, inputs: Differing, units: Units): Marks {
  const unitsOf = new Map<string, SheetUnit[]>();
  const cost = (u: SheetUnit) => (typeof u.costs.installed?.value === 'number' ? u.costs.installed.value : 0);
  for (const a of sheet.areas) {
    const mine = sheet.units.filter((u) => u.area === a.id);
    // The marks on a closed area's face: one of each symbol, the costliest first.
    const sorted = [...mine].sort((x, y) => cost(y) - cost(x));
    const seen = new Set<string>();
    const first = sorted.filter((u) => !seen.has(u.symbol) && seen.add(u.symbol));
    unitsOf.set(a.id, [...first, ...sorted.filter((u) => !first.includes(u))]);
  }
  const finding = new Set<string>();
  for (const f of sheet.findings) if (f.status !== 'pass') [...f.unitIds.map((u) => `unit:${u}`), ...f.streamKeys.map((k) => `stream:${k}`)].forEach((r) => finding.add(r));
  return { draft: new Set(changes.map((c) => parameterTarget(c.key, sheet)).filter((x): x is string => !!x)), diff, set: setOn(inputs, units), finding, pinned, unitsOf, pathShown };
}
