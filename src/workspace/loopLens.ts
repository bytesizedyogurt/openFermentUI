// The lenses over one utility loop. The file writes a duty on each unit that draws on it and has no pipe, so what is
// read here is the loop's own: each unit's duty and flow, and the two temperatures the headers are at.
import type { LoopUser, SheetValue, UtilityLoop } from '@/lib/sheet';
import { column, showValue, words, type Units } from './format';
import type { Badge, Key, LensView, PipeLook } from './lens';
import type { LoopLine } from './plan';

const PIPE = 'rgb(var(--pipe))';
const RETURN = 'rgb(var(--pipe-return))';

/** The colours of the two sides as words wear them, dark enough on paper to read. */
export const sideInk = (loop: UtilityLoop, side: 'supply' | 'return') => sideColour(loop, side).replace('))', '-ink))');
/** Cold is blue and warm is orange: a cooling loop goes out cold, a heating loop goes out hot. */
export const sideColour = (loop: UtilityLoop, side: 'supply' | 'return') => ((loop.kind === 'cooling') === (side === 'supply') ? PIPE : RETURN);

export const loopWords = (loop: UtilityLoop) => (loop.kind === 'cooling' ? 'Water side' : 'Steam side');

const size = (v: SheetValue | null | undefined): number | null => (typeof v?.value === 'number' ? Math.abs(v.value) : null);
/** A duty by its size, its direction told by the loop it is drawn on, in the unit and at the places of the loop's load, so
 *  the figures shown on its branches add up to the load shown. */
export const heat = (v: SheetValue, loop: UtilityLoop, units: Units) => {
  const n = size(v);
  if (n === null) return words(showValue(v, units));
  const load = size(loop.load);
  const c = column([load || n], v.unit, units, undefined, load ? { sum: load, parts: loop.users.filter((u) => u.counted && !u.saves).map((u) => size(u.duty) ?? 0) } : {});
  return words({ text: c.write(n), unit: c.unit });
};

const HEADER = 6.6;
const BRANCH = 5;

export function onALoop(view: LensView, loop: UtilityLoop, units: Units): LensView {
  const of = new Map(loop.users.map((u) => [u.unitId, u]));
  const flows = loop.users.map((u) => size(u.flow)).filter((n): n is number => n !== null);
  const all = flows.reduce((a, b) => a + b, 0);
  const wide = (n: number) => 2.2 + 12 * Math.sqrt(n / (all || 1));
  const line = (l: LoopLine): PipeLook => {
    const colour = sideColour(loop, l.side);
    if (view.lens === 'flow') {
      const mine = l.users.map((u) => size(of.get(u)?.flow));
      if (mine.some((n) => n === null)) return { colour, width: 3.4, label: null, missing: true };
      return { colour, width: wide((mine as number[]).reduce((a, b) => a + b, 0)), label: null, missing: false };
    }
    return { colour, width: l.users.length > 1 ? HEADER : BRANCH, label: null, missing: false };
  };
  const duty = (u: LoopUser): Badge => ({ text: `${u.saves ? 'saves ' : ''}${heat(u.duty, loop, units)}`, tone: 'plain', ...(view.lens === 'duty' && u.share !== null ? { share: u.share } : {}) });
  const flow = (u: LoopUser): Badge | null => (u.flow ? { text: words(showValue(u.flow, units)), tone: 'plain' } : null);
  const own = view.lens === 'process' || view.lens === 'duty' || view.lens === 'temperature' || view.lens === 'flow';
  const sides: Key[] = (['supply', 'return'] as const).map((side) => {
    const at = view.lens === 'temperature' ? loop[side] : null;
    const name = side === 'supply' ? 'Supply' : 'Return';
    return { look: 'line', colour: sideColour(loop, side), width: 5, text: view.lens === 'temperature' ? `${name}, ${at ? words(showValue(at, units)) : 'temperature not recorded'}` : name };
  });
  const drawn = `${loopWords(loop)}, calculated from each unit’s recorded duty. The file has no pipes for this loop.`;
  const title = { process: loop.label, temperature: 'Temperature', flow: `${loop.kind === 'cooling' ? 'Water' : 'Steam'} flow`, duty: 'Heat duty', cost: view.title, evidence: view.title }[view.lens];
  const more = {
    process: '',
    temperature: '',
    flow: flows.length ? ' Line thickness increases with the square root of flow.' : ' Dashed: the file has no data to calculate a flow.',
    duty: ' Bar: a unit’s share of the load.',
    cost: ' Capital cost only, bare installed. k: thousand, M: million.',
    evidence: ' Each mark counts inputs.',
  }[view.lens];
  return {
    ...view,
    loop,
    title,
    reads: view.lens === 'flow' ? 'Flow' : own ? 'Duty' : view.title,
    look: (p) => (p.line ? line(p.line) : view.look(p)),
    unit: (u) => {
      const user = of.get(u.id);
      return own ? (user ? (view.lens === 'flow' ? flow(user) : duty(user)) : null) : view.unit(u);
    },
    // A loop's drawing holds units only, so a bar is read against the costliest of them.
    keys: [...sides, ...(own ? [] : view.keys.map((k) => (view.lens === 'cost' ? { ...k, text: 'Bar: share of the costliest unit' } : k)))],
    note: `${drawn}${more}`,
  };
}
