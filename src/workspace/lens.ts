// What each lens says about the same drawing: a pipe's colour, weight and reading, a unit's reading, and the legend
// that explains them. A lens changes how a thing is drawn, and its place stays. A value the record leaves out has a look
// of its own, missing.
import { streamValue, type FlowsheetSheet, type SheetArea, type SheetStream, type SheetUnit, type UtilityLoop } from '@/lib/sheet';
import type { RunReport } from '@/lib/studies';
import { brief, num, show, showLike, words, type Units } from './format';
import { heatIn, waysOf, WAYS, type Heat } from './heat';
import { onALoop } from './loopLens';
import type { PlanPipe } from './plan';
import type { FlowBasis, Lens } from './state';

export interface PipeLook {
  /** A CSS colour. */
  colour: string;
  /** World pixels. */
  width: number;
  label: string | null;
  missing: boolean;
}
export interface Badge {
  text: string;
  tone: 'in' | 'out' | 'plain' | 'quiet' | 'person' | 'measured' | 'estimate' | 'package' | 'missing';
  /** A symbol said beside the words, so the meaning stands without colour. */
  mark?: string;
  /** The same for a person who hears the drawing, where signs stand for words. */
  say?: string;
  /** Of the largest in the record, for a bar. */
  share?: number;
  /** Both readings of a difference, the baseline's first, the change without its unit, and what the amount is of where the drawing leaves that open. */
  pair?: { from: string; to: string; bare: string; of?: string };
}
export interface Key {
  look: 'line' | 'band' | 'width' | 'mark' | 'dash';
  colour: string;
  text: string;
  mark?: string;
  width?: number;
  /** Stands for the pipes that close a recycle. */
  returns?: boolean;
}
export interface LensView {
  lens: Lens;
  /** A line of the drawing: a pipe by its streams, a utility's line by what it stands for. */
  look: (p: Pick<PlanPipe, 'streams' | 'returns' | 'main' | 'line'>) => PipeLook;
  pipe: (streams: SheetStream[], state: { returns: boolean; main: boolean }) => PipeLook;
  unit: (u: SheetUnit) => Badge | null;
  area: (a: SheetArea) => Badge | null;
  title: string;
  /** What a unit's reading is, where the title says something wider. */
  reads?: string;
  keys: Key[];
  /** The basis and how missing data reads. */
  note: string;
  /** The utility loop it reads, when one is drawn. */
  loop?: UtilityLoop;
}

export const PIPE = 'rgb(var(--pipe))';
export const RETURN = 'rgb(var(--pipe-return))';
const QUIET = 'rgb(var(--pipe-quiet))';
const MISSING = 'rgb(var(--pipe-missing))';
const HEAT = ['rgb(var(--heat-1))', 'rgb(var(--heat-2))', 'rgb(var(--heat-3))', 'rgb(var(--heat-4))', 'rgb(var(--heat-5))'];

const numberOf = (s: SheetStream, field: string): number | null => {
  const v = streamValue(s, field)?.value;
  return typeof v === 'number' ? v : null;
};

/** Which lenses the record can answer, each with why when it cannot. */
export function lensesOf(sheet: FlowsheetSheet, report: RunReport | null): Record<Lens, string | null> {
  const has = (field: string) => sheet.streams.some((s) => numberOf(s, field) !== null);
  return {
    process: null,
    temperature: has('temperature') ? null : 'The record states no stream temperature.',
    flow: has('massFlow') || has('molarFlow') || has('volumetricFlow') ? null : 'The record states no stream flow.',
    duty: sheet.units.some((u) => waysOf(u.heat).length) ? null : 'The record states no heat duty for its units.',
    cost: sheet.units.some((u) => typeof u.costs.installed?.value === 'number') ? null : 'The record ties no cost to its equipment.',
    evidence: report?.parameters ? null : sheet.runId ? 'This run lists no inputs with their origins.' : 'No run stands behind this record, so it lists no inputs with their origins.',
  };
}

export const bases = (sheet: FlowsheetSheet): FlowBasis[] =>
  (['massFlow', 'molarFlow', 'volumetricFlow'] as const).filter((f) => sheet.streams.some((s) => numberOf(s, f) !== null));
export const BASIS_WORDS: Record<FlowBasis, string> = { massFlow: 'Mass', molarFlow: 'Molar', volumetricFlow: 'Volume' };

type OriginTone = 'person' | 'measured' | 'estimate';
const MARKS: Record<OriginTone, { mark: string; text: string }> = {
  person: { mark: '◆', text: 'a person’s assumption' },
  measured: { mark: '●', text: 'a bench measurement' },
  estimate: { mark: '△', text: 'a model’s estimate' },
};
export const toneOf = (origin: string): OriginTone | null =>
  origin === 'assumption' ? 'person' : origin === 'measurement' ? 'measured' : origin === 'model-estimate' ? 'estimate' : null;

/** The unit or stream a run parameter belongs to (docs/api/runs.md, parameter keys), or null for the plant's own. */
export function parameterTarget(key: string, sheet: FlowsheetSheet): string | null {
  const [head, name] = key.split('.');
  if (head === 'unit' || head === 'rxn') return sheet.units.some((u) => u.id === name) ? `unit:${name}` : null;
  if (head === 'stream') {
    const s = sheet.streams.find((x) => x.id === name);
    return s ? `stream:${s.key}` : null;
  }
  if (head === 'feed') {
    const s = sheet.mainRoute && sheet.streams.find((x) => x.key === sheet.mainRoute!.streamKeys[0]);
    return s ? `stream:${s.key}` : null;
  }
  return null;
}

/** Where the inputs are counted that stand on no unit and no stream, such as a rate of return: on the plant itself. */
export const WHOLE = 'plant';
interface Origins {
  total: number;
  tones: OriginTone[];
  /** The inputs that were set, in the order of the tones. */
  set: string[];
}
/** A run's inputs by the object they stand on, or the plant itself: how many, and those a person or a reading or a model
 *  set. Every input of the run is counted once. */
export function originsOn(sheet: FlowsheetSheet, report: RunReport | null) {
  const on = new Map<string, Origins>();
  for (const v of report?.parameters?.values ?? []) {
    const at = parameterTarget(v.key, sheet) ?? WHOLE;
    const e = on.get(at) ?? { total: 0, tones: [], set: [] };
    e.total += 1;
    const t = toneOf(v.origin);
    if (t) {
      e.tones.push(t);
      e.set.push(v.key);
    }
    on.set(at, e);
  }
  return on;
}

/** What is said of the inputs the drawing has no place for. */
function wholeWords(e: Origins | undefined): string {
  if (!e) return '';
  const set = e.set.length ? `${[...new Set(e.tones)].map((t) => MARKS[t].mark).join('')} ${e.set.length} set` : 'all the package’s own';
  return ` The whole plant’s own ${e.total}, finance and utilities, ${e.total === 1 ? 'stands' : 'stand'} on no unit: ${set}.`;
}

/** The legend's line for the pipes that close a recycle, which the drawing gives two arrowheads. */
const returning = (sheet: FlowsheetSheet): Key[] => (sheet.recycles.length ? [{ look: 'line', colour: RETURN, width: 3.2, text: 'Returns: closes a recycle', returns: true }] : []);

const plainPipe = (streams: SheetStream[], st: { returns: boolean; main: boolean }): PipeLook => ({
  colour: st.returns ? RETURN : st.main ? PIPE : QUIET,
  width: st.main ? 5.5 : 3.2,
  label: streams.length === 1 ? streams[0].id || null : `${streams.length} streams`,
  missing: false,
});

/** The lens over the drawing open: over one utility loop it reads the loop's own values. */
export function lensView(sheet: FlowsheetSheet, lens: Lens, basis: FlowBasis, units: Units, report: RunReport | null, loop?: UtilityLoop | null): LensView {
  const v = plantView(sheet, lens, basis, units, report);
  const view: LensView = { ...v, look: (p) => v.pipe(p.streams, p) };
  return loop ? onALoop(view, loop, units) : view;
}

function plantView(sheet: FlowsheetSheet, lens: Lens, basis: FlowBasis, units: Units, report: RunReport | null): Omit<LensView, 'look'> {
  const none = () => null;
  if (lens === 'temperature') {
    const t = sheet.streams.map((s) => numberOf(s, 'temperature')).filter((x): x is number => x !== null);
    const lo = Math.min(...t);
    const hi = Math.max(...t);
    const step = (hi - lo) / HEAT.length || 1;
    const bin = (x: number) => Math.min(HEAT.length - 1, Math.max(0, Math.floor((x - lo) / step)));
    const at = (x: number) => (units === 'plant' ? `${Math.round(x - 273.15)}` : num(x, 3));
    return {
      lens,
      title: 'Temperature',
      pipe: (streams) => {
        const all = streams.map((s) => numberOf(s, 'temperature'));
        const known = all.filter((x): x is number => x !== null);
        if (!known.length) return { colour: MISSING, width: 3.2, label: null, missing: true };
        const a = Math.min(...known);
        const b = Math.max(...known);
        // Several streams as one are told by whole degrees; the card at the pointer has their readings.
        const span = at(a) === at(b) ? `${show(a, 'K', units).text} to ${show(b, 'K', units).text}` : `${at(a)}${/^[-−]/.test(at(a)) ? ' to ' : '–'}${at(b)}`;
        const text = b - a < 0.05 ? words(show(a, 'K', units)) : `${span} ${show(b, 'K', units).unit}`;
        return { colour: HEAT[bin((a + b) / 2)], width: 4.4, label: text, missing: false };
      },
      unit: none,
      area: none,
      keys: HEAT.map((colour, i) => ({ look: 'band', colour, text: `${at(lo + i * step)}–${at(lo + (i + 1) * step)}` })),
      note: `${units === 'plant' ? '°C' : 'K'}, five even steps from the coldest stream to the hottest. Dashed: the record states none.`,
    };
  }
  if (lens === 'flow') {
    const all = sheet.streams.map((s) => numberOf(s, basis)).filter((x): x is number => x !== null);
    const max = Math.max(...all, 1e-9);
    const unit = sheet.streams.map((s) => streamValue(s, basis)?.unit).find(Boolean) ?? '';
    const wide = (x: number) => 1.6 + 12 * Math.sqrt(Math.max(0, x) / max);
    return {
      lens,
      title: `${BASIS_WORDS[basis]} flow`,
      pipe: (streams, st) => {
        const known = streams.map((s) => numberOf(s, basis)).filter((x): x is number => x !== null);
        if (known.length < streams.length) return { colour: MISSING, width: 3.2, label: null, missing: true };
        const sum = known.reduce((a, b) => a + b, 0);
        return { colour: st.returns ? RETURN : PIPE, width: wide(sum), label: words(show(sum, unit, units)), missing: false };
      },
      unit: none,
      area: none,
      keys: [...[0.02, 0.25, 1].map((f) => ({ look: 'width' as const, colour: PIPE, width: wide(f * max), text: words(show(Number((f * max).toPrecision(2)), unit, units)) })), ...returning(sheet)],
      note: `A line’s thickness grows with the square root of ${BASIS_WORDS[basis].toLowerCase()} flow. A pipe between closed areas adds its streams. Dashed: not stated.`,
    };
  }
  if (lens === 'duty') {
    const whole = (h: Heat | null | undefined) => (h ? h.taken + h.given + h.passed : 0);
    const most = Math.max(...sheet.units.map((u) => whole(u.heat)), 1e-9);
    // Every figure stands in the unit that suits the largest, so two units' heat can be set beside each other.
    const read = (h: Partial<Heat> | null | undefined, one: Badge['tone'] | null): Badge | null => {
      const ways = waysOf(h, most * 1e-6).map((x) => ({ ...x, at: showLike(x.size, most, 'kJ/hr', units) }));
      if (!ways.length) return null;
      const alike = ways.every((x) => x.at.unit === ways[0].at.unit);
      return {
        text: alike ? `${ways.map((x) => `${WAYS[x.way].sign}${x.at.text}`).join(' ')} ${ways[0].at.unit}` : ways.map((x) => `${WAYS[x.way].sign}${words(x.at)}`).join(' '),
        say: ways.map((x) => `${WAYS[x.way].does} ${words(x.at)}`).join(' and '),
        tone: one ?? (ways.length > 1 ? 'plain' : ({ taken: 'in', given: 'out', passed: 'quiet' } as const)[ways[0].way]),
      };
    };
    return {
      lens,
      title: 'Heat duty',
      pipe: (streams, st) => ({ ...plainPipe(streams, st), colour: QUIET, label: null }),
      unit: (u) => {
        const b = read(u.heat, null);
        return b && { ...b, share: whole(u.heat) / most };
      },
      area: (a) => read(heatIn(sheet.units.filter((u) => a.unitIds.includes(u.id))), 'plain'),
      keys: [
        { look: 'mark', colour: RETURN, mark: '+', text: 'Taken from a heating utility' },
        { look: 'mark', colour: PIPE, mark: '−', text: 'Given to a cooling utility' },
        ...(sheet.units.some((u) => u.heat?.passed) ? [{ look: 'mark' as const, colour: 'rgb(var(--ink-soft))', mark: '⇄', text: 'Passed between process streams' }] : []),
      ],
      note: `${sheet.runId ? 'From this run.' : 'From this file.'} An area adds what its units take and what they give, apart. Bar: a unit’s heat against the most any unit has.`,
    };
  }
  if (lens === 'cost') {
    const cost = (u: SheetUnit) => (typeof u.costs.installed?.value === 'number' ? u.costs.installed.value : null);
    const max = Math.max(...sheet.units.map((u) => cost(u) ?? 0), 1e-9);
    const total = sheet.units.reduce((n, u) => n + (cost(u) ?? 0), 0);
    return {
      lens,
      title: 'Installed equipment cost',
      pipe: (streams, st) => ({ ...plainPipe(streams, st), colour: QUIET, label: null }),
      unit: (u) => {
        const c = cost(u);
        return c ? { text: brief(c), tone: 'plain', share: c / max } : null;
      },
      area: (a) => {
        const c = sheet.units.filter((u) => a.unitIds.includes(u.id)).reduce((n, u) => n + (cost(u) ?? 0), 0);
        return c ? { text: brief(c), tone: 'plain', share: c / total } : null;
      },
      keys: [{ look: 'band', colour: 'rgb(var(--ink) / 0.7)', text: 'Bar: share of the costliest unit, or of the plant for an area' }],
      note: `Capital alone, ${words(show(total, 'USD', units))} in all, bare installed. Site and shared equipment keeps its own figure. k: thousand, M: million. No figure: no cost recorded.`,
    };
  }
  if (lens === 'evidence') {
    const on = originsOn(sheet, report);
    const say = (e: Pick<Origins, 'total' | 'tones'> | undefined): Badge | null => {
      if (!e) return null;
      const t = (['measured', 'person', 'estimate'] as const).find((x) => e.tones.includes(x));
      if (!t) return { text: `${e.total}`, tone: 'package', mark: '○' };
      return { text: `${e.tones.length} set`, tone: t, mark: [...new Set(e.tones)].map((x) => MARKS[x].mark).join('') };
    };
    return {
      lens,
      title: 'Where inputs come from',
      pipe: (streams, st) => {
        const all = streams.map((s) => on.get(`stream:${s.key}`)).filter((x): x is NonNullable<typeof x> => !!x);
        const b = say(all.length ? { total: all.reduce((n, e) => n + e.total, 0), tones: all.flatMap((e) => e.tones) } : undefined);
        const set = b && b.tone !== 'package';
        return { ...plainPipe(streams, st), colour: set ? 'rgb(var(--ink))' : QUIET, label: b ? `${b.mark} ${b.text}` : null };
      },
      unit: (u) => say(on.get(`unit:${u.id}`)),
      area: (a) => {
        const all = a.unitIds.map((u) => on.get(`unit:${u}`)).filter((x): x is NonNullable<typeof x> => !!x);
        return say(all.length ? { total: all.reduce((n, e) => n + e.total, 0), tones: all.flatMap((e) => e.tones) } : undefined);
      },
      keys: [
        { look: 'mark', colour: 'rgb(var(--ink))', mark: MARKS.person.mark, text: 'Set on a person’s assumption' },
        { look: 'mark', colour: 'rgb(var(--ink))', mark: MARKS.measured.mark, text: 'Set from a bench measurement' },
        { look: 'mark', colour: 'rgb(var(--ink))', mark: MARKS.estimate.mark, text: 'Set on a model’s estimate' },
        { look: 'mark', colour: 'rgb(var(--ink-soft))', mark: '○', text: 'Inputs left at the package’s own values' },
      ],
      note: `Counts inputs, by where each came from.${wholeWords(on.get(WHOLE))}`,
    };
  }
  return {
    lens: 'process',
    title: 'Process',
    pipe: plainPipe,
    unit: none,
    area: none,
    keys: [
      ...(sheet.mainRoute ? [{ look: 'line' as const, colour: PIPE, width: 5.5, text: 'Feedstock to product' }] : []),
      { look: 'line', colour: QUIET, width: 3.2, text: 'Other streams' },
      ...returning(sheet),
    ],
    note: 'Symbols are generic for each unit type. Position and size carry no physical meaning.',
  };
}
