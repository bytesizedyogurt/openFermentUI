// The inputs a scenario may set, read from the run behind the sheet: what each is called, the unit a person types it
// in, the bounds the service states, and the step a drag or an arrow key takes. The value sent to the service is
// always in the parameter's own unit.
import type { FlowsheetSheet, SheetValue } from '@/lib/sheet';
import type { RunReport } from '@/lib/studies';
import { isDifference, isRate, num, prettyUnit, showValue, words, type Shown, type Units } from './format';
import { toneOf } from './lens';

export type Spec = NonNullable<RunReport['parameters']>['specs'][number];

/** An input a scenario may set and the value the run has; null for one held in words, and while the run is unread. */
export function settable(report: RunReport | null, key: string): { spec: Spec; value: number } | null {
  const spec = report?.parameters?.specs.find((s) => s.key === key);
  const value = report?.parameters?.values.find((v) => v.key === key)?.value;
  return spec && spec.dimension !== 'words' && typeof value === 'number' ? { spec, value } : null;
}

/** What the sheet itself writes for an input: its label and its unit. */
function onSheet(key: string, sheet: FlowsheetSheet) {
  const [head, id] = key.split('.');
  const at = head === 'unit' || head === 'rxn' ? sheet.units.find((u) => u.id === id) : head === 'stream' ? sheet.streams.find((s) => s.id === id) : undefined;
  return at?.values.find((v) => v.settable === key);
}

const midway = (label: string) => (/^[A-Z][a-z]/.test(label) ? label.charAt(0).toLowerCase() + label.slice(1) : label);

/** An input as a person says it: "H301 temperature", "cornstover price". One the sheet does not hold keeps the engine's name. */
export function inputName(key: string, label: string, sheet: FlowsheetSheet): string {
  const [head, id] = key.split('.');
  const v = head === 'rxn' ? undefined : onSheet(key, sheet);
  return (v ? `${id} ${midway(v.label)}` : label).replace(/_/g, ' ').replace(/ -> /g, ' → ');
}

/** The unit an input is written in: the sheet's, since the parameter list leaves some units out. */
export const writtenIn = (spec: Spec, sheet: FlowsheetSheet): string => onSheet(spec.key, sheet)?.unit ?? spec.unit;

/** What an input is known by where its value is written: its key, its unit, the unit the sheet writes when the parameter
 *  list leaves it out, and what stands after a number that has none. */
interface Known {
  key: string;
  unit: string;
  written?: string;
  noun?: string | null;
  unitBasis?: Spec['unitBasis'];
}

/**
 * An input's value as the run was given it: a number written in six figures or fewer stands whole, and a longer one is
 * rounded the way a result is.
 */
export function inputShown(value: SheetValue['value'], { key, unit, written = unit, noun, unitBasis }: Known, units: Units): Shown {
  if (typeof value !== 'number') return showValue({ value, unit: written, key }, units);
  if (unit !== written) return { text: num(value, 6), unit: prettyUnit(written) };
  const plain = showValue({ value, unit, key }, units);
  const s = plain.unit ? plain : { ...plain, unit: noun ?? unitBasis?.noun ?? '' };
  if (s.unit.startsWith('million')) return s;
  const n = Math.abs(entryOf({ key, unit }, value, units).to(value));
  const whole = num(n, 6);
  const brief = s.text.replace(/^[−$]+/, '');
  return Number(n.toPrecision(6)) === n && whole.length > brief.length ? { ...s, text: s.text.replace(brief, whole) } : s;
}
export const inputWords = (value: SheetValue['value'], of: Known, units: Units): string => words(inputShown(value, of, units));

export interface Entry {
  /** The unit alongside the field. */
  unit: string;
  /** From the parameter's own value to the number in the field, and back. */
  to: (value: number) => number;
  from: (typed: number) => number;
}

/** Twelve figures: past any digit the service keeps, short of the noise a conversion adds. */
const trim = (n: number) => Number(n.toPrecision(12));
const times = (unit: string, k: number): Entry => ({ unit, to: (v) => trim(v / k), from: (t) => trim(t * k) });

/** The unit a person types an input in: the one the sheet shows, chosen by the size of the value the run has. */
export function entryOf({ key, unit }: Pick<Spec, 'key' | 'unit'>, base: number, units: Units, written = unit): Entry {
  const own: Entry = { unit: prettyUnit(written), to: (v) => v, from: (t) => t };
  if (units === 'recorded' || written !== unit || isDifference(key)) return own;
  const size = Math.abs(base);
  if (unit === 'K') return { unit: '°C', to: (v) => trim(v - 273.15), from: (t) => trim(t + 273.15) };
  if (unit === 'Pa') return times('bar', 1e5);
  if (!unit && isRate(key)) return times('%', 0.01);
  if ((unit === 'kg/hr' || unit === 'kg/h') && size >= 1000) return times('t/h', 1000);
  if (unit === 'kJ/hr' || unit === 'kJ/h') return size >= 3.6e6 ? times('MW', 3.6e6) : times('kW', 3600);
  if (unit === 'kW' && size >= 1000) return times('MW', 1000);
  return own;
}

/** One step of a drag or an arrow key: about a fiftieth of the value, as a 1, a 2 or a 5; one whole thing for a count. A zero
 *  has no size of its own, so it steps by a tenth. */
export function stepOf(n: number, count = false): number {
  if (count) return 1;
  if (n === 0 || !Number.isFinite(n)) return 0.1;
  const raw = Math.abs(n) / 50;
  const ten = 10 ** Math.floor(Math.log10(raw));
  const m = raw / ten;
  return trim((m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * ten);
}
/** An input that counts things, such as shells or vessels, as the service's limits say. */
export const isCount = (spec: Pick<Spec, 'limits'>): boolean => !!spec.limits?.whole;
export const stepped = (n: number, by: number) => trim(n + by);

const sentence = (s: string) => {
  const t = s.trim().replace(/\.$/, '');
  return t ? `${t.charAt(0).toUpperCase()}${t.slice(1)}.` : '';
};

/** The bounds the service states for an input, with its reason; for one with limits only, what it has to be. Once a
 *  refusal has said that (`told`), the customary range is what is left to say. */
export function boundsOf(spec: Spec, entry: Entry, told = false): string {
  const at = (v: number) => `${num(entry.to(v), 6)} ${entry.unit}`.trim();
  const { min, max } = spec;
  if (min === null && max === null && spec.limits) return sentence(told ? (spec.limits.customary ?? '') : spec.boundsReason);
  if (min === null && max === null) return `None given. ${/(?:gives|states) no bounds/.test(spec.boundsReason) ? 'The model may still reject some values.' : sentence(spec.boundsReason)}`;
  return `${min !== null && max !== null ? `${at(min)} to ${at(max)}` : min !== null ? `At least ${at(min)}` : `At most ${at(max!)}`}. ${sentence(spec.boundsReason)}`.trim();
}

/** Which stated bound a value lies past, in words; null when it lies past none. */
export function outsideBounds(spec: Spec, value: unknown, units: Units = 'plant'): string | null {
  if (typeof value !== 'number') return null;
  const past = spec.min !== null && value < spec.min ? (['Below', 'lower', spec.min] as const) : spec.max !== null && value > spec.max ? (['Above', 'upper', spec.max] as const) : null;
  if (!past) return null;
  const e = entryOf(spec, value, units);
  return `${past[0]} the stated ${past[1]} bound, ${`${num(e.to(past[2]), 6)} ${e.unit}`.trim()}. ${sentence(spec.boundsReason)}`.trim();
}

/** What an input has to be where a value cannot be one of its at all, with a message that follow the input's name;
 * null when it
 *  can. The limits are the service's, which refuses the same values before a run. Its bounds are advice, and a value past
 *  those may still run. */
export function impossible({ unit, limits: l }: Pick<Spec, 'unit' | 'limits'>, value: unknown, units: Units = 'plant'): string | null {
  if (!l || typeof value !== 'number') return null;
  const past = (l.above !== null && value <= l.above) || (l.atLeast !== null && value < l.atLeast) || (l.below !== null && value >= l.below) || (l.atMost !== null && value > l.atMost);
  if (!past && !(l.whole && !Number.isInteger(value))) return null;
  const at = unit === 'K' && l.above === 0 && units === 'plant' ? ', −273.15 °C' : '';
  return `has to be ${l.words}${at}${l.why ? `: ${l.why}` : ''}`;
}

/** What the unit alongside an input depends on, in a line: the number as it reads where it has none, then the service's words. */
export function unitWords(spec: Spec, value: number): string | null {
  const b = spec.unitBasis;
  return b ? `${b.noun ? `${num(value, 6)} ${b.noun}. ` : ''}${b.words}` : null;
}

/**
 * A value a saved run set, as a new scenario sends it: in the unit the plant's list gives its input. The simulator
 * was handed the number as it is, so the number holds where a run was saved under an older word for the unit. A bench
 * reading keeps its own unit, which the service converts.
 */
export function inListed<T extends { key: string; quantity: { unit?: string; origin?: { kind: string } | null } }>(v: T, report: RunReport | null): T {
  const spec = report?.parameters?.specs.find((s) => s.key === v.key);
  if (!spec || v.quantity.origin?.kind === 'measurement' || v.quantity.unit === spec.unit) return v;
  return { ...v, quantity: { ...v.quantity, unit: spec.unit } };
}

/** Who gave a value that is in a run. */
const GIVEN: Record<NonNullable<ReturnType<typeof toneOf>>, string> = { person: 'a person’s assumption', measured: 'a bench measurement', estimate: 'a model’s estimate' };
export const givenBy = (origin: string): string => {
  const tone = toneOf(origin);
  return tone ? GIVEN[tone] : 'the package’s value';
};
/** The values somebody set for a run; every other one is the package's own. */
export const setValues = (report: RunReport | null) => (report?.parameters?.values ?? []).filter((v) => toneOf(v.origin));
