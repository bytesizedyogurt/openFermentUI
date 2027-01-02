// Run history in the Runs drawer: the runs of the plant on the sheet, oldest first, each with what it changed in
// inputs and price, under a step line of the price.
import { ArrowLeftRight } from 'lucide-react';
import { cx } from '@/components/ui';
import { solvedPriceOf } from '@/lib/proforma';
import { href } from '@/router';
import { day } from './Chrome';
import { paired, show, showChange, words, type Units } from './format';
import { historyOf, type Step } from './runNames';
import { useSheet } from './state';

/** A link under a run in the Runs drawer. */
export const RUN_LINK = 'inline-flex items-center gap-1 min-h-6 text-ink-soft hover:text-ink underline decoration-dotted underline-offset-2';

const HIGH = 56;

/** The price over the runs: each run has an equal width, left empty where it has no price. */
function PriceLine({ steps, units }: { steps: Step[]; units: Units }) {
  const priced = steps.flatMap((x) => (x.price ? [x.price] : []));
  // One scale needs one unit.
  if (priced.length < 2 || priced.some((p) => p.unit !== priced[0].unit)) return null;
  const values = priced.map((p) => p.value);
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const [least, most] = paired(show(low, priced[0].unit, units), show(high, priced[0].unit, units)).map(words);
  // Prices that read alike draw level: scaled, a difference in their last digits would fill the height.
  const y = (v: number) => (least === most ? HIGH / 2 : 2 + ((high - v) / (high - low)) * (HIGH - 4));
  const wide = 100 / steps.length;
  const path = steps.map((x, i) => (x.price ? `${steps[i - 1]?.price ? 'L' : 'M'}${i * wide} ${y(x.price.value)}H${(i + 1) * wide}` : '')).join('');
  return (
    <div className="mb-3 text-caption leading-[17px] text-ink-soft" data-testid="price-line">
      <div className="text-right mb-1">Highest {most}</div>
      <svg className="block w-full text-ink" height={HIGH} viewBox={`0 0 100 ${HIGH}`} preserveAspectRatio="none" role="img" aria-label={`Price over ${priced.length} runs, from ${least} to ${most}`}>
        <path d={path} fill="none" stroke="currentColor" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="mt-1">Lowest {least}</div>
    </div>
  );
}

function Row({ step, first, on }: { step: Step; first: boolean; on: boolean }) {
  const s = useSheet();
  const { run, from, changed, price, change, software } = step;
  const id = run.sff?.recordId;
  const other = from?.sff?.recordId;
  const against = from && solvedPriceOf(from);
  // The price takes the places of the one it is set against.
  const shown = price && words(against ? paired(show(price.value, price.unit, s.units), show(against.value, against.unit, s.units))[0] : show(price.value, price.unit, s.units));
  const line = 'block text-caption leading-[17px] text-ink-soft break-words';
  return (
    <li className={cx('rounded-card border px-3 py-2', on ? 'border-ink/60 bg-surface-0' : 'border-line')} data-testid="history-row" data-run={run.id}>
      <button type="button" className="block w-full text-left text-control leading-[18px] font-medium enabled:hover:underline disabled:cursor-default" disabled={!id} onClick={() => id && void s.open(id)}>
        Run <span className="font-num">{run.id.slice(0, 6)}</span>, {day(run.at)}
      </button>
      {first && <span className={line}>First run of this plant</span>}
      {!first && !from && <span className={line}>No earlier run has a price</span>}
      {changed.map((c) => (
        <span key={c.key} className={line}>
          {c.name}: {from ? `${c.was ?? 'package value'} to ${c.now ?? 'package value'}` : c.now}
        </span>
      ))}
      {from && !changed.length && <span className={line}>Same set inputs as run {from.id.slice(0, 6)}</span>}
      {software && <span className={line}>Software: {software}</span>}
      {shown ? (
        <span className="block text-table-dense leading-[19px] font-num mt-0.5 break-words">
          {shown}
          {from && against && change !== null && `, ${words(showChange(change, against.unit, s.units, against.value))} from run ${from.id.slice(0, 6)}`}
        </span>
      ) : (
        <span className={cx('block text-caption leading-[17px] mt-0.5 break-words', run.refused ? 'text-signal-warn' : 'text-ink-soft')}>{run.refused ? `Did not finish: ${run.refused}` : 'No price'}</span>
      )}
      <div className="flex flex-wrap gap-x-3 text-caption leading-[17px] items-center">
        {on && <span className="text-ink-soft">On the flowsheet</span>}
        {from && id && other && (
          <button type="button" className={RUN_LINK} onClick={() => void s.startCompare(other, id)}>
            <ArrowLeftRight size={11} aria-hidden /> Compare with run {from.id.slice(0, 6)}
          </button>
        )}
        <a className={RUN_LINK} href={href(`/proforma/runs/${run.id}`)}>
          Run report
        </a>
      </div>
    </li>
  );
}

/** `here`: the records on the sheet. */
export function RunHistory({ here }: { here: (string | null)[] }) {
  const s = useSheet();
  const steps = historyOf(s);
  return (
    <div data-testid="run-history">
      <PriceLine steps={steps} units={s.units} />
      <ul className="space-y-1">
        {steps.map((step, i) => (
          <Row key={step.run.id} step={step} first={i === 0} on={!!step.run.sff && here.includes(step.run.sff.recordId)} />
        ))}
      </ul>
      {steps.length === 1 && <p className="text-table-dense leading-[19px] text-ink-soft mt-2">One run so far. Change an input and run the plant again to see its effect.</p>}
    </div>
  );
}
