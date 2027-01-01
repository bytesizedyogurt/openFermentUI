// The price of finished library runs that differ in one input: one point per run, linked to it, and a line that takes
// the price as linear between two runs.
import { fmt } from '@/engine/units';
import type { EngineRun, Provenance } from '@/lib/studies';
import type { Series } from '@/lib/targetPrice';
import { href } from '@/router';
import { PROVENANCE_RANK } from '@/store';
import { runWords } from '@/workspace/held';
import { FigureFrame, Mark, lineStroke, type FigureTable } from './FigureFrame';

export interface PriceAgainstInputProps {
  series: Series;
  /** The package's value of the input, in `unit`: where a run that leaves the input stands. */
  packageValue: number;
  /** The input's name, and the unit its values are in. */
  input: string;
  unit: string;
  /** In the series' price unit. */
  target: number | null;
  csvName?: string;
}

export interface PricePoint { run: EngineRun; value: number; price: number }

/** Every run at its value, lowest first. At one value a run that sets the input leads, then the newest. */
function placed(series: Series, packageValue: number): PricePoint[] {
  const at = (value: number | null) => value ?? packageValue;
  return [...series.points]
    .sort((a, b) => at(a.value) - at(b.value) || Number(a.value === null) - Number(b.value === null) || b.run.at.localeCompare(a.run.at))
    .map(({ run, value, price }) => ({ run, value: at(value), price }));
}

const leads = (p: PricePoint, i: number, all: PricePoint[]) => p.value !== all[i - 1]?.value;

/** The one run the line passes through at each value, lowest value first. */
export function linePoints(series: Series, packageValue: number): PricePoint[] {
  return placed(series, packageValue).filter(leads);
}

// A finished run has a provenance. One without takes the weakest class.
const classOf = (run: EngineRun): Provenance => run.provenance ?? 'assumed';

/** A price between two runs is computed, and no stronger than either run. */
const between = (a: EngineRun, b: EngineRun) =>
  [classOf(a), classOf(b)].reduce<Provenance>((weakest, p) => (PROVENANCE_RANK[p] > PROVENANCE_RANK[weakest] ? p : weakest), 'computed');

const named = (name: string, unit: string) => (unit ? `${name} (${unit})` : name);

export function toTable(props: PriceAgainstInputProps): FigureTable {
  return {
    headers: ['Run', named(props.input, props.unit), named('Price', props.series.priceUnit), 'Provenance'],
    rows: placed(props.series, props.packageValue).map((p) => [runWords(p.run.id), fmt(p.value, 4), fmt(p.price, 4), classOf(p.run)]),
  };
}

const W = 640;
const H = 260;
const L = 64;
const R = 84;
const T = 14;
const B = 40;

/** Places values from `from` to `to` with a margin at both ends; a single value falls in the middle. */
function axis(values: number[], from: number, to: number) {
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pad = (hi - lo || Math.abs(hi) || 1) * 0.08;
  return (v: number) => from + ((v - lo + pad) / (hi - lo + 2 * pad)) * (to - from);
}

export function PriceAgainstInput(props: PriceAgainstInputProps) {
  const { series, input, unit, target } = props;
  const all = placed(series, props.packageValue);
  const line = all.filter(leads);
  const values = all.map((p) => p.value);
  const prices = all.map((p) => p.price);
  const x = axis(values, L, W - R);
  const y = axis(target === null ? prices : [...prices, target], H - B, T);
  const [first, last] = [values[0], values[values.length - 1]];
  // The lowest and highest price are labelled, and two labels closer than a line of text move apart.
  const ends = [...new Set([Math.min(...prices), Math.max(...prices)])];
  const apart = ends.length > 1 ? Math.max(0, 12 - (y(ends[0]) - y(ends[1]))) / 2 : 0;
  // A line needs two values. A run at the package's value and a run that sets it share one.
  const joined = line.length > 1;
  const title = `Price against ${input}`;
  return (
    <FigureFrame
      title={title}
      drawn={`${all.length} finished runs along ${input}${joined ? '' : ', all at one value'}. Each point opens its run.${joined ? ' The price is taken as linear between two runs.' : ''}${target === null ? '' : ' The dashed horizontal line is the target price.'}`}
      axes={[named(input, unit), named('price', series.priceUnit)]}
      table={toTable(props)}
      csvName={props.csvName ?? 'price-against-input'}
      notes={joined && line.length < all.length ? ['Where runs share a value, each has a point. The line uses the one that sets the input, then the newest.'] : undefined}
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" style={{ maxWidth: W }} role="group" aria-label={title} data-testid="price-against-input">
        <line x1={L} x2={W - R} y1={H - B} y2={H - B} stroke="currentColor" strokeOpacity={0.4} />
        <line x1={L} x2={L} y1={T} y2={H - B} stroke="currentColor" strokeOpacity={0.4} />
        {[...new Set([first, (first + last) / 2, last])].map((v) => (
          <text key={v} x={x(v)} y={H - B + 14} textAnchor="middle" fontSize={10} fill="currentColor" opacity={0.7}>
            {fmt(v, 4)}
          </text>
        ))}
        {ends.map((v, i) => (
          <text key={v} x={L - 6} y={y(v) + 3 + (i === 0 ? apart : -apart)} textAnchor="end" fontSize={10} fill="currentColor" opacity={0.7}>
            {fmt(v, 4)}
          </text>
        ))}
        <text x={(L + W - R) / 2} y={H - 6} textAnchor="middle" fontSize={11} fill="currentColor">
          {named(input, unit)}
        </text>
        <text transform={`translate(14 ${(T + H - B) / 2}) rotate(-90)`} textAnchor="middle" fontSize={11} fill="currentColor">
          {named('price', series.priceUnit)}
        </text>
        {target !== null && (
          <g data-testid="price-target">
            <line x1={L} x2={W - R} y1={y(target)} y2={y(target)} stroke="currentColor" strokeOpacity={0.7} strokeDasharray="8 3 2 3" />
            <text x={W - R + 4} y={y(target) + 3} fontSize={10} fill="currentColor">
              target {fmt(target, 4)}
            </text>
          </g>
        )}
        {line.slice(1).map((p, i) => {
          const a = line[i];
          const provenance = between(a.run, p.run);
          return <line key={p.run.id} x1={x(a.value)} y1={y(a.price)} x2={x(p.value)} y2={y(p.price)} {...lineStroke(provenance)} data-testid="price-line" data-provenance={provenance} />;
        })}
        {/* Links follow the values, so Tab does too. At one value the line's run is drawn last, on top. */}
        {[...all].sort((a, b) => a.value - b.value || Number(line.includes(a)) - Number(line.includes(b))).map((p) => (
          <a key={p.run.id} href={href(`/proforma/runs/${p.run.id}`)} className="cursor-pointer" data-testid="price-point">
            <title>{`${runWords(p.run.id)}: ${input} ${fmt(p.value, 4)} ${unit}, price ${fmt(p.price, 4)} ${series.priceUnit}, ${classOf(p.run)}`}</title>
            <circle cx={x(p.value)} cy={y(p.price)} r={10} fill="transparent" />
            <Mark p={classOf(p.run)} x={x(p.value)} y={y(p.price)} />
          </a>
        ))}
      </svg>
    </FigureFrame>
  );
}
