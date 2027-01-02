// How the sheet writes a number. A display unit changes the presentation only: the value stays as the record states
// it, and `recorded` gives that back alongside every converted reading.
import type { SheetValue } from '@/lib/sheet';

export type Units = 'plant' | 'recorded';

export interface Shown {
  text: string;
  unit: string;
}

const HOUR = 3600;
/** The thermochemical calorie, 4.184 J, which BioSTEAM writes an exchanger's duty in: 1 Gcal/hr is 1.162222 MW. */
const KJ_IN_A_GCAL = 4.184e6;

const RAISED = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const raised = (e: number) => `${e < 0 ? '⁻' : ''}${[...String(Math.abs(e))].map((d) => RAISED[Number(d)]).join('')}`;

/** `n` to about four figures, thousands grouped, very small and very large ones as powers of ten: 9.48 × 10⁻⁵. */
export function num(n: number, figures = 4): string {
  if (!Number.isFinite(n)) return '—';
  if (n === 0) return '0';
  const a = Math.abs(n);
  if (a >= 1e9 || a < 1e-3) {
    const [m, e] = n.toExponential((figures === 4 ? 3 : figures) - 1).split('e');
    return `${String(Number(m)).replace('-', '−')} × 10${raised(Number(e))}`;
  }
  const places = Math.max(0, figures - 1 - Math.floor(Math.log10(a)));
  const text = n.toLocaleString('en-US', { maximumFractionDigits: Math.min(places, 6), minimumFractionDigits: 0 });
  return text.replace('-', '−');
}

/** Two readings that stand as a pair, each with the places of the finer one, as far as four figures carry them. */
export function paired(a: Shown, b: Shown): [Shown, Shown] {
  const plain = /^[−$]*[\d,]+(\.\d+)?$/;
  if (a.unit !== b.unit || !plain.test(a.text) || !plain.test(b.text)) return [a, b];
  const places = (t: string) => t.split('.')[1]?.length ?? 0;
  const most = Math.max(places(a.text), places(b.text));
  const out = (x: Shown): Shown => {
    const [whole] = x.text.split('.');
    const figures = whole.replace(/[^\d]/g, '').replace(/^0+/, '').length;
    const want = Math.min(most, Math.max(places(x.text), 4 - figures));
    const more = want - places(x.text);
    return more > 0 ? { ...x, text: `${x.text}${places(x.text) ? '' : '.'}${'0'.repeat(more)}` } : x;
  };
  return [out(a), out(b)];
}

/** A value whose places are kept, so a column or a pair of readings lines up. */
const fixed = (n: number, places: number) =>
  n.toLocaleString('en-US', { minimumFractionDigits: places, maximumFractionDigits: places }).replace('-', '−');

/** A number at so many figures with its last zeros kept, so figures set against each other line up. */
export function figured(n: number, figures = 4): string {
  if (n === 0 || !Number.isFinite(n)) return num(n);
  return fixed(n, Math.min(9, Math.max(0, figures - 1 - Math.floor(Math.log10(Math.abs(n))))));
}

/** The unit's exact words on screen. */
const PRETTY = new Map<string, string>([
  ['kg/hr', 'kg/h'],
  ['kmol/hr', 'kmol/h'],
  ['m^3/hr', 'm³/h'],
  ['m3/hr', 'm³/h'],
  ['kJ/hr', 'kJ/h'],
  ['Gcal/hr', 'Gcal/h'],
  ['ft^2', 'ft²'],
  ['m^3', 'm³'],
  ['hr', 'h'],
  ['kW/m^2/K', 'kW/(m²·K)'],
  ['USD/kg', '$/kg'],
  ['USD/gal', '$/gal'],
  ['USD/yr', '$/yr'],
  ['USD/kWh', '$/kWh'],
  ['degC', '°C'],
  ['degF', '°F'],
]);
/** `USD kg-1`, as a scenario's basis writes money by an amount, is the `USD/kg` a run's price is stated in. */
const slashed = (u: string) => u.replace(/^USD (kg|gal|kWh)-1$/, 'USD/$1');
export const prettyUnit = (unit: string) => {
  const u = slashed(unit);
  return (
    PRETTY.get(u) ??
    u
      // `g L-1 h-1` is written `g L⁻¹ h⁻¹`, as a record's unit is.
      .replace(/(?<=[A-Za-z])-([123])(?![\w.])/g, (_, n: string) => raised(-Number(n)))
      .replace(/\^2|(?<=\b[kcmn]?m)2\b/g, '²')
      .replace(/\^3|(?<=\b[kcmn]?m)3\b/g, '³')
  );
};

/** Money, its sign before the currency's. An amount under a thousandth is written out: a price is read in figures. */
const usd = (n: number, figures = 4) => {
  const a = Math.abs(n);
  return `${n < 0 ? '−' : ''}$${a >= 1e-6 && a < 1e-3 ? a.toLocaleString('en-US', { maximumSignificantDigits: figures }) : num(a, figures)}`;
};

/** A number in its own unit, as a person at the plant reads it. */
export function show(value: number, unit: string, units: Units = 'plant', figures = 4): Shown {
  if (units === 'recorded') return { text: num(value, 6), unit: prettyUnit(unit) };
  const a = Math.abs(value);
  const u = slashed(unit);
  switch (u) {
    case 'K':
      return { text: fixed(value - 273.15, figures > 4 ? 3 : 1), unit: '°C' };
    case 'Pa':
      return { text: num(value / 1e5, figures), unit: 'bar' };
    case 'kg/hr':
    case 'kg/h':
      return a >= 1000 ? { text: num(value / 1000, figures), unit: 't/h' } : { text: num(value, figures), unit: 'kg/h' };
    case 'kJ/hr':
    case 'kJ/h': {
      const kw = value / HOUR;
      return Math.abs(kw) >= 1000 ? { text: num(kw / 1000, figures), unit: 'MW' } : { text: num(kw, figures), unit: 'kW' };
    }
    case 'kW':
      return a >= 1000 ? { text: num(value / 1000, figures), unit: 'MW' } : { text: num(value, figures), unit: 'kW' };
    case 'Gcal/hr':
    case 'Gcal/h':
      return show(value * KJ_IN_A_GCAL, 'kJ/hr', units, figures);
    case '$':
    case 'USD':
      return a >= 1e6 ? { text: usd(value / 1e6, figures), unit: 'million' } : { text: usd(value, figures), unit: '' };
    case 'USD/yr':
    case '$/yr':
      return a >= 1e6 ? { text: usd(value / 1e6, figures), unit: 'million/yr' } : { text: usd(value, figures), unit: '/yr' };
    case 'USD/kg':
    case 'USD/gal':
    case 'USD/kWh':
    case '$/kg':
    case '$/gal':
    case '$/kWh':
      return { text: usd(value, figures), unit: u.replace(/^(USD|\$)/, '') };
    default:
      return { text: num(value, figures), unit: prettyUnit(u) };
  }
}

/** An amount in the unit that suits another of its kind, as the branches of a loop are in the unit of its load. One too
 *  small to show in it takes the unit of its own size. */
export function showLike(n: number, of: number, unit: string, units: Units = 'plant', figures = 4): Shown {
  if (units === 'recorded') return { text: figured(n, 6), unit: prettyUnit(unit) };
  const as = show(of, unit, units).unit;
  const own = show(n, unit, units);
  const by = WORTH[as] && WORTH[own.unit] ? (n * (WORTH[prettyUnit(unit)] ?? 1)) / WORTH[as] : null;
  if (by === null || (n !== 0 && Math.abs(by) < 0.001)) return own;
  return { text: figured(by, figures), unit: as };
}

export interface Column {
  unit: string;
  write: (n: number, signed?: boolean) => string;
}
const MONEY = /^(\$|USD)(\/yr)?$/;

/** How a column of amounts in one unit is written: every one in the display unit that suits `like`, with the places the
 *  largest needs, so their points line up. An amount too small for those places keeps its first figure. Money is in whole
 *  dollars. With `sum`, what the list or its `parts` add up to, it has the places at which the figures shown add up as well;
 *  `fine` gives it one place more where its smallest amount would keep a single figure, and says about one smaller still what
 *  it lies under. */
export function column(list: number[], unit: string, units: Units = 'plant', like?: number, { sum, parts = list, fine }: { sum?: number; parts?: number[]; fine?: boolean } = {}): Column {
  const most = Math.max(0, ...list.map(Math.abs));
  const own = prettyUnit(unit);
  if (MONEY.test(unit) && units === 'plant')
    return { unit: unit.replace(/^(\$|USD)/, ''), write: (n, signed) => `${n < 0 ? '−' : signed && n > 0 ? '+' : ''}$${fixed(Math.abs(n), most < 1000 ? 2 : 0)}` };
  const as = units === 'recorded' || !(own in WORTH) ? own : show(like ?? most, unit, units).unit;
  const by = (WORTH[as] ?? 1) / (WORTH[own] ?? 1);
  const at = (n: number, to: number) => Number(fixed(n / by, to).replace(/,/g, '').replace('−', '-'));
  let places = most ? Math.min(9, Math.max(0, (units === 'recorded' ? 5 : 3) - Math.floor(Math.log10(most / by)))) : 0;
  const least = Math.min(...list.filter((n) => n !== 0).map(Math.abs));
  if (fine && Number.isFinite(least) && Math.abs(at(least, places)) < 10 ** (1 - places)) places += 1;
  if (sum !== undefined) {
    const adds = (to: number) => Math.abs(parts.reduce((n, x) => n + at(x, to), 0) - at(sum, to)) < 10 ** -(to + 1);
    places = [0, 1, 2, 3].map((more) => places + more).find(adds) ?? places;
  }
  return {
    unit: as,
    write: (n, signed) => {
      const at = n / by;
      const text = fixed(Math.abs(at), places);
      const none = Number(text.replace(/,/g, '')) === 0;
      if (fine && none && at !== 0) return `${at < 0 ? '−' : ''}<${fixed(10 ** -places, places)}`;
      const size = none && at !== 0 && Math.abs(n) > 1e-6 * most ? num(Math.abs(at), 1) : text;
      return `${none && size === text ? '' : at < 0 ? '−' : signed ? '+' : ''}${size}`;
    },
  };
}

/** Whether amounts in a unit are of a kind that a column turns whole: heat, mass or money. */
export const inColumns = (unit: string) => prettyUnit(unit) in WORTH || MONEY.test(unit);

type Amount = { value?: SheetValue['value']; unit: string };
/** The columns of a list: one for each unit that heat, mass or money is counted in, and none for the rest, whose
 *  readings are of no one kind. */
export function columnsOf(list: Amount[], units: Units): (v: Amount) => Shown | undefined {
  const held = new Map<string, Column>();
  for (const unit of new Set(list.map((v) => v.unit))) {
    const all = list.flatMap((v) => (v.unit === unit && typeof v.value === 'number' ? [v.value] : []));
    if (all.length > 1 && inColumns(unit)) held.set(unit, column(all, unit, units, undefined, { fine: true }));
  }
  return (v) => {
    const c = held.get(v.unit);
    return c && typeof v.value === 'number' ? { text: c.write(v.value), unit: c.unit } : undefined;
  };
}

/**
 * Whether a value is the difference of two temperatures, read from the last word of its ref or key, or from its label.
 * Such a value keeps its size and its kelvins: 10 K apart is 10 K in every unit a person reads.
 */
export const isDifference = (...names: (string | null | undefined)[]): boolean =>
  names.some((n) => {
    const last = n?.split(/[:.]\s*/).pop() ?? '';
    return /difference|approach|superheat|subcool|temperature (rise|drop|change|lift|span)/i.test(last) || /\bLMTD\b|\bdT(min|_|\b)/.test(last);
  });

/** A difference of two values in one unit: a temperature difference keeps its kelvins. `from`: the first of the two, where
 *  both are alongside the change, which then is what a person reckons from the figures shown, or finer than they are. */
export function showChange(delta: number, unit: string, units: Units = 'plant', from?: number): Shown {
  const s = unit === 'K' ? { text: num(delta, 3), unit: units === 'plant' ? '°C' : 'K' } : ((from !== undefined && reckoned(from, from + delta, unit, units)) || show(delta, unit, units));
  return { ...s, text: delta > 0 ? `+${s.text}` : s.text };
}

const FIGURE = /^(−?)(\$?)([\d,]+)(?:\.(\d+))?$/;
/** The change two shown figures give, where it has three figures or more; null leaves the exact one to be shown. */
function reckoned(a: number, b: number, unit: string, units: Units): Shown | null {
  const [x, y] = [show(a, unit, units), show(b, unit, units)];
  const [p, q] = [FIGURE.exec(x.text), FIGURE.exec(y.text)];
  if (x.unit !== y.unit || !p || !q) return null;
  const places = Math.max(p[4]?.length ?? 0, q[4]?.length ?? 0);
  const of = (m: RegExpExecArray) => Number(`${m[1] ? '-' : ''}${m[3].replace(/,/g, '')}.${m[4] ?? '0'}`);
  const by = of(q) - of(p);
  if (Math.abs(by) < 99.5 * 10 ** -places) return null;
  return { text: `${by < 0 ? '−' : ''}${p[2]}${fixed(Math.abs(by), places)}`, unit: x.unit };
}

/** Whether a value with no unit is a rate a year, such as a rate of return, which a person reads as a percentage. */
export const isRate = (...names: (string | null | undefined)[]): boolean => names.some((n) => !!n && /(^|[.:\s])IRR$|\brate of return$/i.test(n));

/** What a reading is written from: a value, its unit, what the unit depends on, and whatever names it carries. */
export interface Named extends Pick<SheetValue, 'value' | 'unit'> {
  ref?: string | null;
  key?: string | null;
  label?: string | null;
  unitBasis?: SheetValue['unitBasis'];
  impossible?: string | null;
}

/** What stands after a number that has no unit: “of the tray spacing”, “shells”. */
const nounOf = (v: Named): string => (typeof v.value === 'number' && !v.unit && v.unitBasis?.noun) || '';

export function showValue(v: Named, units: Units = 'plant'): Shown {
  if (v.value === null || v.value === undefined) return { text: 'not stated', unit: '' };
  if (typeof v.value === 'boolean') return { text: v.value ? 'yes' : 'no', unit: '' };
  if (typeof v.value === 'string') return { text: v.value, unit: prettyUnit(v.unit) };
  if (v.unit === 'K' && isDifference(v.ref, v.key, v.label)) return { text: num(v.value, 3), unit: 'K' };
  if (!v.unit && units === 'plant' && isRate(v.ref, v.key, v.label)) return { text: num(v.value * 100), unit: '%' };
  const s = show(v.value, v.unit, units);
  return s.unit ? s : { ...s, unit: nounOf(v) };
}

/** A sentence or a fact of the service's with its amounts in the units the sheet is read in. A temperature is one where the
 *  words say what is at it; a difference of two, such as “10 K apart”, stays as written. */
export function inUnits(text: string, units: Units, alone = false): string {
  const n = String.raw`([-−]?\d[\d,]*(?:\.\d+)?(?:e[-+]?\d+)?)`;
  const read = (at: string) => Number(at.replace(/,/g, '').replace('−', '-'));
  // Two amounts that differ are never said alike: where four figures would make them one, both take six.
  const alike = new Map<string, Set<number>>();
  const amount = (at: string, unit: string) => {
    const plain = words(show(read(at), unit, units));
    const same = alike.get(plain) ?? new Set<number>();
    alike.set(plain, same.add(read(at)));
    return same.size > 1 ? words(show(read(at), unit, units, 6)) : plain;
  };
  const put = () => text
    .replace(new RegExp(`${n} (kg/hr?|kJ/hr?|kW|Pa|USD/yr|USD/kg|USD/gal|USD/kWh|USD)(?![\\w/·])`, 'g'), (_, at: string, unit: string) => amount(at, unit))
    .replace(new RegExp(`${n} (kmol/hr?|m3/hr?|kg/m3|nm3|m3|hr)(?![\\w/·])`, 'g'), (_, at: string, unit: string) => `${at.replace(/^-/, '−')} ${prettyUnit(unit)}`)
    .replace(new RegExp(`(\\b(?:at|from|to|and) )${n} K(?![\\w/·])`, 'g'), (_, lead: string, at: string) => lead + amount(at, 'K'));
  put();
  const said = put();
  const only = alone && new RegExp(`^${n} K$`).exec(said);
  return (only ? amount(only[1], 'K') : said).replace(/(^|[\s(])-(?=\d)/g, '$1−').replace(/(\d) %/g, '$1\u00a0%').replace(/(\d)e([-+]?\d+)\b/g, (_, m: string, e: string) => `${m} × 10${raised(Number(e))}`).replace(/kJ\/kg\/K/g, 'kJ/(kg·K)');
}

/** The sentences of a text of the service's. */
export const sentences = (text: string): string[] => text.split(/(?<=[.!?])\s+(?=\S)/);
/** What a text adds to what is alongside it: its sentences that none of the others says already. */
export const unsaid = (text: string, ...said: string[]): string => sentences(text).filter((x) => !said.some((t) => t.toLowerCase().includes(x.toLowerCase()))).join(' ');

/** What one of a heat or mass flow's units is worth in kJ/h or kg/h. */
const WORTH: Record<string, number> = { MW: 1000 * HOUR, kW: HOUR, 'kJ/h': 1, 'Gcal/h': KJ_IN_A_GCAL, 't/h': 1000, 'kg/h': 1 };

/** An equation with its numbers put in, in the units the sheet is read in. A sum whose terms share the unit at its end is
 *  turned whole, on the unit of its largest term, and so is a share of one amount; any other form stays as the service wrote it. */
export function putIn(text: string, units: Units): string {
  const tidy = (t: string) => t.replace(/(^|[\s(])-(?=\d)/g, '$1−').replace(/(kJ|kg)\/hr\b/g, '$1/h');
  const [, body, unit] = /^(.*\d\)?) (kJ\/hr?|kg\/hr?)$/.exec(text) ?? [];
  if (units === 'recorded' || !body) return tidy(text);
  const N = /\d[\d,]*(?:\.\d+)?(?:e[-+]?\d+)?/g;
  const of = (t: string) => Number(t.replace(/,/g, ''));
  const share = /^(\d[\d.]* × )(\d[\d,]*(?:\.\d+)?)$/.exec(body);
  if (share) return `${share[1]}${words(show(of(share[2]), unit, units))}`;
  // A sum over a share of one: the sum is turned, and the share stands.
  const [, sum, over] = /^\(([^()]+)\)( \/ 0\.\d+)$/.exec(body) ?? [null, body, ''];
  if (/[^\d\s()+−,.e-]/.test(sum)) return tidy(text);
  const as = show(Math.max(...(sum.match(N) ?? []).map(of)), unit, units).unit;
  const turned = tidy(sum.replace(N, (t) => num(of(t) / WORTH[as])));
  return `${over ? `(${turned})${over}` : turned} ${as}`;
}

/** Whether a number stands for a size that has to have a unit and neither its record nor its engine gives one, so the reading says so. */
export const lacksUnit = (v: Named): boolean =>
  typeof v.value === 'number' && !v.unit && (v.unitBasis ? v.unitBasis.source === 'open' : SIZED.test(v.label ?? ''));
const SIZED = /\b(pressure|spacing|height|length|diameter|weight|thickness|time|area|transfer coefficient|mean temperature difference)$/i;

export const words = (s: Shown) => (s.unit ? `${s.text}${s.unit.startsWith('/') ? '' : ' '}${s.unit}` : s.text);
/** The two ends of a range, their unit written once where both read in it. */
export const span = (low: Shown, high: Shown) => `${low.unit === high.unit ? low.text : words(low)} to ${words(high)}`;

/** The value exactly as the record has it, for a title or a note. */
export const recorded = (v: Pick<SheetValue, 'value' | 'unit'>) =>
  v.value === null || v.value === undefined ? 'No value recorded.' : `Recorded as ${String(v.value)}${v.unit ? ` ${v.unit}` : ''}`;

/** A share of a whole as a percentage: whole numbers from ten up, and one that is tiny said so. */
export const share = (f: number): string => {
  const p = f * 100;
  return p !== 0 && Math.abs(p) < 0.1 ? 'under 0.1 %' : `${p.toLocaleString('en-US', { maximumFractionDigits: Math.abs(p) >= 10 ? 0 : 1 }).replace('-', '−')} %`;
};

/** The numbers of a value the record writes as a list, when there are enough of them to shorten. */
export function listed(value: SheetValue['value'] | undefined): string[] | null {
  const parts = typeof value === 'string' ? value.split(/,\s+/) : [];
  return parts.length > 4 && parts.every((p) => p !== '' && Number.isFinite(Number(p))) ? parts : null;
}

/** A label as it is inside a sentence; an acronym and a unit's id, such as Ammonia_storage, keep their capitals. */
export const midway = (label: string) => (/^[A-Z][a-z]+\b/.test(label) ? label.charAt(0).toLowerCase() + label.slice(1) : label);

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const PHASES: Record<string, string> = { l: 'liquid', L: 'second liquid', g: 'gas', s: 'solid', S: 'second solid' };
/** Money short enough to be over a unit. */
export const brief = (usd: number) => (usd >= 1e6 ? `$${num(usd / 1e6, 3)}M` : usd >= 1000 ? `$${num(usd / 1000, 3)}k` : `$${num(usd, 3)}`);
/** A stream's phases in words; a letter the record uses and this page does not know is written as it is. */
export const phaseWords = (phases: string[]) => phases.map((p) => PHASES[p] ?? p).join(' and ');
/** The phase the record writes for a stream, and what its own volume says where the two disagree. */
export const phaseOf = (st: { phases: string[]; density?: 'gas' | 'liquid' | null }) => `${phaseWords(st.phases)}${st.density ? ` at ${st.density} density` : ''}`;
