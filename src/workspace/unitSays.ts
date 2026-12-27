// What a unit does in this run, in a sentence or two read from its own streams, its duties and the loops it stands on:
// what it takes in and gives out, what it does to its heat, and which utility it supplies.
import { streamName, type FlowsheetSheet, type SheetStream, type SheetUnit, type UtilityLoop } from '@/lib/sheet';
import { column, plural, show, words, type Units } from './format';
import { inletsOf, outletsOf } from './graph';
import { heat } from './loopLens';

const reads = (st: SheetStream, field: string) => st.values.find((v) => v.ref === `stream:${st.key}:${field}`);
const number = (st: SheetStream, field: string) => {
  const v = reads(st, field)?.value;
  return typeof v === 'number' ? v : null;
};
/** What the streams of a side carry together, when the record states a flow for each. */
function flowOf(list: SheetStream[], units: Units): string | null {
  const all = list.map((x) => number(x, 'massFlow'));
  if (!list.length || all.some((n) => n === null)) return null;
  return words(show((all as number[]).reduce((a, b) => a + b, 0), reads(list[0], 'massFlow')!.unit, units));
}

/** The streams it takes in and gives out. One stream in and one out say what became of the temperature on the way. */
function material(u: SheetUnit, sheet: FlowsheetSheet, units: Units): string | null {
  const [ins, outs] = [inletsOf(sheet, u.id), outletsOf(sheet, u.id)];
  if (!ins.length && !outs.length) return null;
  const flow = flowOf(ins.length ? ins : outs, units);
  const of = flow ? `, ${flow},` : '';
  if (ins.length === 1 && outs.length === 1) {
    const [a, b] = [number(ins[0], 'temperature'), number(outs[0], 'temperature')];
    const at = (k: number) => words(show(k, 'K', units));
    if (a !== null && b !== null && at(a) !== at(b)) return `Takes ${streamName(ins[0])}${of} from ${at(a)} to ${at(b)}`;
    return `Takes in ${streamName(ins[0])}${of} and gives ${streamName(outs[0])}`;
  }
  if (!ins.length || !outs.length) {
    const list = ins.length ? ins : outs;
    return `${ins.length ? 'Takes in' : 'Gives'} ${list.length === 1 ? streamName(list[0]) : plural(list.length, 'stream')}${flow ? `, ${flow}` : ''}`;
  }
  const one = (list: SheetStream[]) => (list.length === 1 ? streamName(list[0]) : plural(list.length, 'stream'));
  if (u.reactions.length) return `Runs ${plural(u.reactions.length, 'reaction')} on ${one(ins)}${of} and gives ${one(outs)}`;
  return outs.length === 1 ? `Joins ${one(ins)}${of} into ${one(outs)}` : ins.length === 1 ? `Splits ${one(ins)}${of} into ${one(outs)}` : `Takes in ${one(ins)}${of} and gives ${one(outs)}`;
}

/** Its part in the utilities: what it supplies, what it draws from each loop and what it hands to one. */
function heatWords(u: SheetUnit, sheet: FlowsheetSheet, units: Units): string[] {
  const agent = (l: UtilityLoop) => l.label.replace(/ loop$/, '').toLowerCase();
  const heating = (l: UtilityLoop) => l.kind !== 'cooling';
  const supplied = sheet.loops
    .filter((l) => l.supplier === u.id && l.load?.value)
    .map((l) => {
      const [load, to] = [heat(l.load!, l, units), plural(l.users.filter((x) => x.counted && !x.saves).length, 'unit')];
      return heating(l) ? `supplies ${load} of ${agent(l)} to ${to}` : `carries off the ${load} that ${to} give${to.startsWith('1 ') ? 's' : ''} to the ${agent(l)}`;
    });
  const drawn = sheet.loops
    .flatMap((l) => l.users.filter((x) => x.unitId === u.id && !x.saves && x.duty.value).map((x) => ({ l, x })))
    .sort((a, b) => Number(heating(b.l)) - Number(heating(a.l)))
    .map(({ l, x }) => (heating(l) ? `takes ${heat(x.duty, l, units)} from the ${agent(l)}` : `gives ${heat(x.duty, l, units)} to the ${agent(l)}`));
  if (u.heat?.passed && !drawn.length) drawn.push(`passes ${words(show(u.heat.passed, 'kJ/hr', units))} from one of its streams to the other`);
  return [...supplied, ...drawn];
}

const sentence = (parts: string[]) => {
  const text = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
};

/** Null where the record holds nothing the unit does, such as a tank with no streams. */
export function unitSays(u: SheetUnit, sheet: FlowsheetSheet, units: Units): string | null {
  const flows = material(u, sheet, units);
  const warm = heatWords(u, sheet, units);
  return [flows && `${flows}.`, warm.length > 0 && sentence(warm)].filter(Boolean).join(' ') || null;
}

/** How the flows of a list of streams are written, one under the other. */
export const flowColumn = (list: SheetStream[], units: Units) => {
  const flows = list.map((x) => reads(x, 'massFlow') ?? x.values[0]).filter((v) => typeof v?.value === 'number');
  const unit = flows[0]?.unit;
  if (flows.length < 2 || !unit || flows.some((v) => v.unit !== unit)) return undefined;
  const c = column(flows.map((v) => v.value as number), unit, units, undefined, { fine: true });
  return (n: number) => ({ text: c.write(n), unit: c.unit });
};
