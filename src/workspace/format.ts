// How the sheet writes a number. A display unit changes the presentation alone: the value stays as the record states
// it, and `recorded` gives that back beside every converted reading.
import type { SheetValue } from '@/lib/sheet';

export type Units = 'plant' | 'recorded';

export interface Shown {
  text: string;
  unit: string;
}

const HOUR = 3600;

/** `n` to about four figures, thousands grouped, very small and very large ones as powers of ten. */
export function num(n: number, figures = 4): string {
  if (!Number.isFinite(n)) return '—';
  if (n === 0) return '0';
  const a = Math.abs(n);
  if (a >= 1e9 || a < 1e-3) {
    const [m, e] = n.toExponential(figures - 1).split('e');
    return `${Number(m)}e${Number(e)}`;
  }
  const places = Math.max(0, figures - 1 - Math.floor(Math.log10(a)));
  const text = n.toLocaleString('en-US', { maximumFractionDigits: Math.min(places, 6), minimumFractionDigits: 0 });
  return text.replace('-', '−');
}

/** A value whose places are kept, so a column or a pair of readings lines up. */
const fixed = (n: number, places: number) =>
  n.toLocaleString('en-US', { minimumFractionDigits: places, maximumFractionDigits: places }).replace('-', '−');

/** The unit's exact words on screen. */
const PRETTY = new Map<string, string>([
  ['kg/hr', 'kg/h'],
  ['kmol/hr', 'kmol/h'],
  ['m^3/hr', 'm³/h'],
  ['m3/hr', 'm³/h'],
  ['kJ/hr', 'kJ/h'],
  ['ft^2', 'ft²'],
  ['m^3', 'm³'],
  ['hr', 'h'],
  ['kW/m^2/K', 'kW/(m²·K)'],
  ['USD/kg', '$/kg'],
  ['USD/yr', '$/yr'],
]);
export const prettyUnit = (u: string) => PRETTY.get(u) ?? u.replace(/\^2/g, '²').replace(/\^3/g, '³');

/** A number in its own unit, as a person at the plant reads it. */
export function show(value: number, unit: string, units: Units = 'plant'): Shown {
  if (units === 'recorded') return { text: num(value, 6), unit: prettyUnit(unit) };
  const a = Math.abs(value);
  switch (unit) {
    case 'K':
      return { text: fixed(value - 273.15, 1), unit: '°C' };
    case 'Pa':
      return { text: num(value / 1e5), unit: 'bar' };
    case 'kg/hr':
      return a >= 1000 ? { text: num(value / 1000), unit: 't/h' } : { text: num(value), unit: 'kg/h' };
    case 'kJ/hr': {
      const kw = value / HOUR;
      return Math.abs(kw) >= 1000 ? { text: num(kw / 1000), unit: 'MW' } : { text: num(kw), unit: 'kW' };
    }
    case 'kW':
      return a >= 1000 ? { text: num(value / 1000), unit: 'MW' } : { text: num(value), unit: 'kW' };
    case '$':
    case 'USD':
      return a >= 1e6 ? { text: `$${num(value / 1e6)}`, unit: 'million' } : { text: `$${num(value)}`, unit: '' };
    case 'USD/yr':
      return a >= 1e6 ? { text: `$${num(value / 1e6)}`, unit: 'million/yr' } : { text: `$${num(value)}`, unit: '/yr' };
    case 'USD/kg':
      return { text: `$${num(value)}`, unit: '/kg' };
    default:
      return { text: num(value), unit: prettyUnit(unit) };
  }
}

const kelvins = (delta: number, units: Units): Shown => ({ text: num(delta, 3), unit: units === 'plant' ? '°C' : 'K' });

/** A difference of two values in one unit: a temperature difference keeps its kelvins. */
export function showChange(delta: number, unit: string, units: Units = 'plant'): Shown {
  const s = unit === 'K' ? kelvins(delta, units) : show(delta, unit, units);
  return { ...s, text: delta > 0 ? `+${s.text}` : s.text };
}

/** `difference` marks a value that is itself a difference: a temperature one keeps its size in either unit. */
export function showValue(v: Pick<SheetValue, 'value' | 'unit'> & { difference?: boolean }, units: Units = 'plant'): Shown {
  if (v.value === null || v.value === undefined) return { text: 'not stated', unit: '' };
  if (typeof v.value === 'boolean') return { text: v.value ? 'yes' : 'no', unit: '' };
  if (typeof v.value === 'string') return { text: v.value, unit: prettyUnit(v.unit) };
  if (v.difference && v.unit === 'K') return kelvins(v.value, units);
  return show(v.value, v.unit, units);
}

export const words = (s: Shown) => (s.unit ? `${s.text}${s.unit.startsWith('/') ? '' : ' '}${s.unit}` : s.text);

/** The value exactly as the record holds it, for a title or a note. */
export const recorded = (v: Pick<SheetValue, 'value' | 'unit'>) =>
  v.value === null || v.value === undefined ? 'The record states no value.' : `Recorded as ${String(v.value)}${v.unit ? ` ${v.unit}` : ''}`;

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const PHASES: Record<string, string> = { l: 'liquid', L: 'second liquid', g: 'gas', s: 'solid', S: 'second solid' };
/** Money short enough to stand over a unit. */
export const brief = (usd: number) => (usd >= 1e6 ? `$${num(usd / 1e6, 3)}M` : usd >= 1000 ? `$${num(usd / 1000, 3)}k` : `$${num(usd, 3)}`);
/** A stream's phases in words; a letter the record uses and this page does not know is written as it stands. */
export const phaseWords = (phases: string[]) => phases.map((p) => PHASES[p] ?? p).join(' and ');
