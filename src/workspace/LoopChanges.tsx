// A loop in the two runs of a comparison, as arithmetic: what each branch that moved puts on the loop in either run, the
// others together, and the load they add up to. A load that stands the same can depend on branches that moved against
// each other, so those are told whatever they come to. Everything is worked out at full precision and rounded only here.
import { useMemo, useState } from 'react';
import { ArrowRight, Check, ChevronDown, ChevronRight, TriangleAlert } from 'lucide-react';
import { cx } from '@/components/ui';
import { loopOf, unitRef, type UtilityLoop } from '@/lib/sheet';
import { Section, Tag } from './bits';
import { column, midway, plural, recorded, showLike, words, type Units } from './format';
import { changed, exactly, loopChange, type LoopChange } from './loopCompare';
import { openLoop } from './LoopPanel';
import { useSheet, type Comparison } from './state';

const anded = (list: string[]) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);

/** What the table under it comes to, in a sentence. */
export function sayChange(change: LoopChange, units: Units): string {
  const name = midway(change.label);
  if (change.a === null || change.b === null) return change.a === change.b ? `Neither run reports a load for the ${name}.` : `The ${change.a === null ? 'baseline' : 'alternative'} reports no load for the ${name}.`;
  const say = (n: number) => words(showLike(Math.abs(n), Math.max(change.a!, change.b!), change.unit, units));
  const load = change.moved ? `its load ${change.change > 0 ? 'rises' : 'falls'} by ${say(change.change)}` : 'its load is the same in both runs';
  const moved = change.branches.filter((b) => b.moved);
  const side = (up: boolean) => {
    const list = moved.filter((b) => b.change > 0 === up);
    return { who: list.length > 2 ? plural(list.length, 'unit') : anded(list.map((b) => b.unitId)), many: list.length > 1, by: `${say(exactly(list.map((b) => b.change)))} ${up ? 'more' : 'less'}`, any: list.length > 0 };
  };
  const [first, second] = [side(true), side(false)].filter((x) => x.any);
  if (!first) return change.moved ? `No branch of the ${name} changed, but ${load}.` : `Every branch of the ${name} has the same load in both runs.`;
  return `${first.who} ${first.many ? 'place' : 'places'} ${first.by} load on the loop${second ? ` and ${second.who} ${second.by}` : ''}, so ${load}.`;
}

const CELL = 'py-1 pl-3 text-right font-num whitespace-nowrap';
const SOFT = 'text-ink-soft';

export function LoopChanges({ c, change }: { c: Comparison; change: LoopChange }) {
  const s = useSheet();
  const [all, setAll] = useState(false);
  const { units } = s;
  const moved = change.branches.filter((b) => b.moved);
  const still = change.branches.filter((b) => !b.moved);
  // The readings share the unit and the places of the load, and the changes the places the largest of them needs.
  const of = Math.max(change.a ?? 0, change.b ?? 0) || Math.max(0, ...change.branches.flatMap((b) => [b.a ?? 0, b.b ?? 0]));
  const heat = column([of], change.unit, units);
  const by = column(moved.length ? moved.map((b) => b.change) : [of], change.unit, units, of);
  const cell = (n: number | null, soft?: boolean) => (
    <td className={cx(CELL, soft && SOFT)} title={n === null ? undefined : recorded({ value: n, unit: change.unit })}>
      {n === null ? <span className="font-sans italic text-ink-soft">none</span> : heat.write(n)}
    </td>
  );
  const delta = (n: number, told: boolean) => (
    <td className={cx(CELL, told ? 'text-violet font-semibold' : SOFT)} title={recorded({ value: n, unit: change.unit })}>
      {by.write(n, true)}
    </td>
  );
  // The branches are added up here from the two records, and each sum is held to the load its record states.
  const sums = [change.branches.map((b) => b.a ?? 0), change.branches.map((b) => b.b ?? 0)].map(exactly);
  const agree = [change.a, change.b].every((load, i) => load === null || Math.abs(sums[i] - load) <= 1e-9 * Math.max(load, 1)) && Math.abs(change.sum - change.change) <= 1e-9 * Math.max(of, 1);
  const { supplied, outside } = useMemo(() => {
    const [p, q] = [loopOf(c.base, change.id), loopOf(c.other, change.id)];
    const others = [...new Map([...c.base.loops, ...c.other.loops].map((l) => [l.id, l])).values()];
    const apart = [p, q].map((l) => new Map((l?.users ?? []).flatMap((u) => (!u.counted && typeof u.duty.value === 'number' ? [[u.unitId, Math.abs(u.duty.value)] as const] : []))));
    return {
      // A branch whose unit supplies its own loop passes that loop's load on.
      supplied: change.branches.filter((b) => b.moved).flatMap((b) => others.filter((l) => l.supplier === b.unitId && l.id !== change.id).flatMap((loop) => {
        const its = loopChange(c, loop.id);
        return its?.moved ? [{ loop, its, by: b.unitId }] : [];
      })),
      outside: [...apart[0]].flatMap(([id, a]) => (apart[1].has(id) && changed(a, apart[1].get(id)!) ? [{ id, a, b: apart[1].get(id)! }] : [])),
    };
  }, [c, change]);
  return (
    <Section title={change.label}>
      <div data-testid="loop-changes" data-loop={change.id}>
        <p className="text-table-dense leading-[19px]">{sayChange(change, units)}</p>
        <table className="w-full mt-2 text-table-dense leading-[19px]">
          <caption className="sr-only">Load of each branch of the {midway(change.label)} in both runs</caption>
          <thead>
            <tr className="text-caption text-ink-soft [&>th]:font-normal [&>th]:pb-1">
              <th scope="col" className="text-left">{heat.unit}</th>
              <th scope="col" className="pl-3 text-right">Baseline</th>
              <th scope="col" className="pl-3 text-right">Alternative</th>
              <th scope="col" className="pl-3 text-right">Change</th>
            </tr>
          </thead>
          <tbody>
            {(all || still.length === 1 ? change.branches : moved).map((b) => (
              <tr key={b.unitId} data-testid="loop-branch-row" data-unit={b.unitId}>
                <th scope="row" className="py-1 text-left font-normal">
                  <Tag to={unitRef(b.unitId)} quiet>
                    {b.unitId}
                  </Tag>
                </th>
                {cell(b.a, true)}
                {cell(b.b, !b.moved)}
                {delta(b.change, b.moved)}
              </tr>
            ))}
            {!all && still.length > 1 && (
              <tr data-testid="loop-others-row">
                <th scope="row" className={cx('py-1 text-left font-normal', SOFT)}>
                  {plural(still.length, moved.length ? 'other' : 'unit')}
                </th>
                {cell(exactly(still.map((b) => b.a ?? 0)), true)}
                {cell(exactly(still.map((b) => b.b ?? 0)), true)}
                {delta(exactly(still.map((b) => b.change)), false)}
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr className="border-t border-ink/45 font-semibold" data-testid="loop-load-row">
              <th scope="row" className="py-1 text-left">Load</th>
              {cell(change.a, true)}
              {cell(change.b)}
              {delta(change.sum, change.moved)}
            </tr>
          </tfoot>
        </table>
        <p className={cx('mt-1 flex gap-1.5 text-caption leading-[17px]', agree ? SOFT : 'text-signal-warn')} data-testid="loop-adds-up" data-agree={agree}>
          {agree ? <Check size={13} className="text-accent shrink-0 mt-[2px]" aria-hidden /> : <TriangleAlert size={13} className="shrink-0 mt-[2px]" aria-hidden />}
          {agree ? 'The branches add up to the recorded load in each run.' : `The branches add up to ${heat.write(sums[0])} and ${heat.write(sums[1])} ${heat.unit}, which does not match the recorded loads.`}
        </p>
        {still.length > 1 && moved.length > 0 && (
          <button type="button" className="mt-0.5 inline-flex items-center gap-1 min-h-6 text-label text-ink-soft hover:text-ink" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? <ChevronDown size={13} aria-hidden /> : <ChevronRight size={13} aria-hidden />} {all ? 'Hide unchanged units' : `Show ${plural(still.length, 'unchanged unit')}`}
          </button>
        )}
        {supplied.map(({ loop, its, by: unitId }) => (
          <Supplied key={loop.id} loop={loop} by={unitId} its={its} units={units} />
        ))}
        {outside.map((x) => (
          <p key={x.id} className="mt-1.5 text-table-dense leading-[19px] text-ink-soft">
            {x.id} is not included in this total. It changed from {heat.write(x.a)} to {heat.write(x.b)} {heat.unit}.
          </p>
        ))}
      </div>
    </Section>
  );
}

/** Where a supplier's branch comes from: the load of the loop it supplies, one press away with both runs still alongside each other. */
function Supplied({ loop, by, its, units }: { loop: UtilityLoop; by: string; its: LoopChange; units: Units }) {
  const heat = column([its.a ?? 0, its.b ?? 0], its.unit, units);
  const say = (n: number | null) => (n === null ? 'none' : heat.write(n));
  return (
    <button type="button" className="group mt-2 w-full flex items-start gap-2 rounded-btn border border-line px-2.5 py-2 text-left text-table-dense leading-[19px] hover:border-ink/45" onClick={() => openLoop(loop)} title={`Compare the ${midway(loop.label)} in both runs`} data-testid="supplied-loop" data-loop={loop.id}>
      <span className="flex-1 min-w-0">
        <span className="font-num">{by}</span> supplies the {midway(loop.label)}, whose load changed from <span className="font-num">{say(its.a)}</span> to <span className="font-num">{say(its.b)}</span> {heat.unit}.
      </span>
      <ArrowRight size={14} className="text-ink-soft group-hover:text-ink shrink-0 mt-[3px]" aria-hidden />
    </button>
  );
}
