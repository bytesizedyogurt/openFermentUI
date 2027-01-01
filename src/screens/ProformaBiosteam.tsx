// What one BioSTEAM run has, drawn.
//
// A run is one `proforma.run` artifact: the price's samples and their
// Spearman sensitivity, the base case, and the base case's tables as the
// Proforma worker read them from BioSTEAM's own objects (the TEA breakdown,
// every stream, every unit, the UnitGroup's utility duties, the diagram when
// Graphviz is on the host). Every section below reads one field of that run
// (`RunView`, src/lib/proforma.ts) and computes nothing of its own: no price,
// cost, flow or duty on the page is typed or derived in the browser. Each
// table exports as CSV, and each chart is drawn by the figure grammar
// (CostWaterfall, Tornado, Distribution), never by recharts.
//
// The scenario page (ProformaScenario.tsx) composes these sections under its inputs and its
// Run; a run's page (ProformaRun.tsx) and a reference plant's page (ProformaReference.tsx)
// read the same sections over a library plant's `library.run` artifact through `runViewOfRun`,
// one case and no samples.
import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { Download } from 'lucide-react';
import type { CostLine, FlowsheetInfo, ResultGrid, ScenarioInput } from '@/lib/proforma';
import { href, useRoute } from '@/router';
import { clampPoint, interpolate, type Grid } from '@/engine/interp';
import { fmt } from '@/engine/units';
import { exportCSV } from '@/lib/csv';
import { crossings } from '@/lib/targetPrice';
import { shown } from '@/components/ParameterRow';
import { Card, cx } from '@/components/ui';
import { Tick } from '@/components/Provenance';
import { CostWaterfall, Distribution, Tornado, priceNote, waterfallTotal } from '@/components/figures';
import { SOURCE_WORDS } from '@/components/figures/FigureFrame';
import {
  infeasibleWords,
  noPrice,
  asResultGrid,
  baseCaseRefusal,
  diagramSrc,
  readBackRows,
  regressionTable,
  stamp,
  viewPrice,
  type ReadBackRow,
  type RunView,
} from '@/lib/proforma';

/** A number as a CSV cell: the run's own value, unrounded; empty where the run has none. */
const raw = (v: number | null | undefined): number | string => (v == null || !Number.isFinite(v) ? '' : v);

/** A number as a table cell: thousands grouped from a thousand up, else a few significant places. */
function cell(v: number | null | undefined, digits = 3): string {
  if (v == null || !Number.isFinite(v)) return '—';
  if (Math.abs(v) >= 1000) return Math.round(v).toLocaleString('en-US');
  return fmt(v, digits);
}

/** A section's frame: its heading, one line on what it reads, and its CSV. */
function Section({
  title,
  reads,
  csv,
  testid,
  children,
}: {
  title: string;
  reads: string;
  csv?: { name: string; headers: string[]; rows: (string | number)[][]; csv?: (string | number)[][] };
  testid: string;
  children: ReactNode;
}) {
  return (
    <Card className="p-4" data-testid={testid}>
      <div className="flex flex-wrap items-start justify-between gap-2 mb-1">
        <h2 className="text-section-title font-semibold">{title}</h2>
        {csv && (
          <button className="chip" data-testid={`csv-${testid}`} onClick={() => exportCSV(`${csv.name}.csv`, csv.headers, csv.csv ?? csv.rows)}>
            <Download size={12} aria-hidden /> CSV
          </button>
        )}
      </div>
      <p className="text-caption text-ink-soft mb-2">{reads}</p>
      {children}
    </Card>
  );
}

/**
 * A run's table: the first `words` columns read left, the rest are numbers set right. `wide`, when given, names the one
 * column that takes the free width and reads left (a stream's flows by component), and the words keep to their width.
 */
function Table({ headers, rows, rowTestid, words, wide }: { headers: string[]; rows: (string | number)[][]; rowTestid: string; words: number; wide?: number }) {
  const at = (j: number, head: boolean) =>
    j < words
      ? cx('text-left py-1 pr-3', head ? 'font-medium' : 'font-num', wide !== undefined && 'w-[1%] whitespace-nowrap')
      : j === wide
        ? cx('text-left py-1 px-1.5 min-w-[18rem]', head ? 'font-medium' : 'font-num')
        : cx('text-right py-1 px-1.5', head ? 'font-medium' : 'font-num', wide !== undefined && 'whitespace-nowrap');
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-caption">
        <thead>
          <tr className="border-b border-line text-ink-soft">
            {headers.map((h, i) => (
              <th key={h} className={at(i, true)}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-line/50 align-top" data-testid={rowTestid}>
              {r.map((c, j) => (
                <td key={j} className={at(j, false)}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A unit's name for a column header, from the run's own `tableUnits`. */
const u = (view: RunView, key: string, fallback = '') => view.tables.tableUnits[key] ?? fallback;

/**
 * Each value of a plant's package test alongside what the run measured. The expression a value is read by is left to the
 * CSV, which prints every column of `regressionTable`.
 */
export function PackageTestTable({ rows }: { rows: Parameters<typeof regressionTable>[0] }) {
  const t = regressionTable(rows);
  const drawn = (cells: string[]) => cells.filter((_, j) => j !== 1);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-caption">
        <thead>
          <tr className="border-b border-line text-ink-soft">
            {drawn(t.headers).map((h, j) => (
              <th key={h} className={j < 2 ? 'text-left py-1 pr-2 font-medium' : 'text-right py-1 px-1.5 font-medium'}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.expression} className="border-b border-line/50 align-top" data-testid="regression-row" data-within={r.within == null ? 'not-run' : String(r.within)}>
              {drawn(t.rows[i]).map((c, j, all) => (
                <td key={j} className={cx(j < 2 ? 'py-1 pr-2' : 'py-1 px-1.5 text-right font-num', j === all.length - 1 && r.within === false && 'text-signal-warn')}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ── Result ──────────────────────────────────────────────────────────────

/**
 * The run's price and its base case. `scenarioId` is the scenario whose page shows the run, which links the run's own
 * page, and `changed` the scenario's inputs that are no longer what the run was made with.
 */
export function RunResult({ view, priceBasis, scenarioId, changed = [] }: { view: RunView; priceBasis: string; scenarioId?: string; changed?: string[] }) {
  const price = viewPrice(view, priceBasis);
  return (
    <Card className="p-4" data-testid="run-result">
      <h2 className="text-section-title font-semibold mb-2">Result</h2>
      {changed.length > 0 && (
        <p className="text-body text-signal-warn mb-2" role="status" data-testid="run-changed">
          Changed since this run: {changed.join(', ')}. Run the scenario again to update these results.
        </p>
      )}
      {price ? (
        <Tick p={view.provenance}>
          <div className="text-caption uppercase tracking-wide text-ink-soft">Minimum selling price</div>
          <div className="font-num text-display leading-none" data-testid="scenario-price">
            {fmt(price.value, 4)}
          </div>
          <div className="text-caption text-ink-soft mt-1">
            {price.basis}; {price.reads}
            {price.low != null && price.high != null && (
              <>
                , <span className="font-num">{fmt(price.low, 4)}</span> to <span className="font-num">{fmt(price.high, 4)}</span>{' '}
                (5th to 95th percentile)
              </>
            )}
            .
          </div>
        </Tick>
      ) : (
        <p className="text-body">{noPrice(view)}</p>
      )}
      {/* A run of one case has its base price as its result above. */}
      {!(price && price.low == null && view.basePrice != null && fmt(price.value, 4) === fmt(view.basePrice, 4)) && (
        <p className="text-body mt-3" data-testid="base-case">
          {view.basePrice != null ? (
            <>
              Base case (inputs at their base values): <span className="font-num">{fmt(view.basePrice, 4)}</span> {priceBasis}.
            </>
          ) : view.baseInfeasible ? (
            <span className="text-signal-warn">The base case could not run: {baseCaseRefusal(view.baseInfeasible)}. The tables below are empty.</span>
          ) : (
            <span className="text-ink-soft">Base-case price unavailable.</span>
          )}
        </p>
      )}
      {scenarioId && (
        <p className="text-caption text-ink-soft mt-2">
          <a className="hover:text-accent underline underline-offset-2" href={href(`/proforma/runs/${view.artifactId}`)} data-testid="scenario-run-page">
            Run{view.createdAt && <> of <span className="font-num">{stamp(view.createdAt)}</span></>}
          </a>
          {view.durationMs != null && (
            <>
              , calculated in <span className="font-num">{fmt(view.durationMs / 1000, 1)}</span> s
            </>
          )}
          {view.scenarioId && view.scenarioId !== scenarioId && ', made for another scenario'} ·{' '}
          <a className="hover:text-accent underline underline-offset-2" href={href(`/biorepo/artifacts/${view.artifactId}`)}>
            Open computed result
          </a>
        </p>
      )}
      {view.tables.tablesSource && <p className="text-caption text-ink-soft mt-1">Tables from {view.tables.tablesSource}.</p>}
    </Card>
  );
}

// ── Cost breakdown ──────────────────────────────────────────────────────

function CostBreakdown({
  view,
  priceBasis,
  csvName,
  totalLabel = 'Base-case price',
}: {
  view: RunView;
  priceBasis: string;
  csvName: string;
  /** What the closing bar is: the base case's price, or a reference run's TEA product price. */
  totalLabel?: string;
}) {
  const tea = view.tables.tea;
  const unit = tea?.basis ? `USD per ${tea.basis}` : priceBasis;
  const notes = [priceNote(tea?.productPrice, view.basePrice, unit), costBreakdownNote(view)].filter((n): n is string => Boolean(n));
  return (
    <div data-testid="cost-breakdown">
      <CostWaterfall
        title="Cost breakdown"
        lines={tea?.lines ?? []}
        total={waterfallTotal(tea?.productPrice, view.basePrice, totalLabel)}
        unit={unit}
        annualUnit={u(view, 'annual', 'USD/yr')}
        provenance={view.provenance}
        basis={[view.basis]}
        notes={notes.length ? notes : undefined}
        empty={costBreakdownEmpty(view)}
        csvName={`${csvName}-cost-breakdown`}
      />
    </div>
  );
}

/**
 * The line under the cost breakdown: sales are a year's, in the run's annual unit; the capital sums are one-off, in
 * its cost unit.
 */
function costBreakdownNote(view: RunView): string | null {
  const tea = view.tables.tea;
  if (!tea) return null;
  return `Base case: sales ${cell(tea.sales)} ${u(view, 'annual', 'USD/yr')}; installed equipment ${cell(tea.installedEquipmentCost)}, fixed capital ${cell(tea.FCI)} and total capital ${cell(tea.TCI)} ${u(view, 'cost', 'USD')} (one time); ${cell(tea.operatingHours)} operating hours per year.`;
}

/**
 * Why the breakdown is empty: a base case that could not run stores no TEA, and running again gives the same case;
 * only a run stored before the tables is helped by running again.
 */
function costBreakdownEmpty(view: RunView): { what: string; where: string } {
  if (view.baseInfeasible)
    return {
      what: `the base case could not run: ${baseCaseRefusal(view.baseInfeasible)}.`,
      where: 'Change the input named in the reason, then run again.',
    };
  return { what: 'cost breakdown unavailable for this run.', where: 'If the flowsheet has a cost model (TEA), run the scenario again to create a breakdown.' };
}

// ── Sensitivity, the distribution, the sliders ──────────────────────────

export function Sensitivity({ view, labels, csvName }: { view: RunView; labels: Record<string, string>; csvName: string }) {
  return (
    <div data-testid="sensitivity">
      <Tornado
        title="Price sensitivity to inputs"
        drawn="Rank correlation between each sampled input and the price, for samples that solved. Labels show the source of each input."
        series={['Spearman ρ']}
        unit="rank correlation"
        provenance={view.provenance}
        rows={view.sensitivity.map((s) => ({ label: labels[s.key] ?? s.key, values: [s.rho], tag: SOURCE_WORDS[s.sourceKind] ?? s.sourceKind }))}
        csvName={`${csvName}-tornado`}
      />
    </div>
  );
}

function PriceDistribution({ view, priceBasis, csvName }: { view: RunView; priceBasis: string; csvName: string }) {
  return (
    <Distribution
      title="Price distribution"
      quantity="Minimum selling price"
      unit={priceBasis}
      bins={view.histogram}
      quantiles={view.quantiles}
      provenance={view.provenance}
      samples={view.samples}
      infeasible={Object.entries(view.infeasible).map(([reason, count]) => ({ reason: infeasibleWords(reason, view.flowsheet), count }))}
      basis={[view.basis]}
      notes={['Inputs are sampled independently, although they are related in a real vessel. This can produce combinations that fail to solve.']}
      csvName={`${csvName}-distribution`}
    />
  );
}

/**
 * The grid's cost lines, as the flowsheets split them: the fermentation section's utilities apart from the downstream
 * units', which is not how the TEA breakdown above splits the same plant, so no line here takes a word the waterfall
 * uses for another quantity.
 */
const SLIDER_LINE_LABEL: Record<CostLine, string> = {
  capex: 'Capital (price minus operating costs)',
  media: 'Feedstock and other materials',
  utilities: 'Fermentation section\u2019s utilities',
  labor: 'Labor',
  downstream: 'Downstream units\u2019 utilities and supplies',
  other: 'Other fixed operating cost',
};

/** The grid's cost lines, in the order the label table lists them. */
const SLIDER_LINES = Object.keys(SLIDER_LINE_LABEL) as CostLine[];

/**
 * One point of the run's grid: each cost line interpolated between the cases
 * the service simulated, and the price their sum, so the two never disagree.
 * A line touching a case that could not run is NaN, and so is the price.
 */
function atPoint(grid: ResultGrid, point: Record<string, number>): { msp: number; costLines: Record<CostLine, number> } {
  const [p] = clampPoint(grid.dims, point);
  const asGrid = (data: Float64Array): Grid => ({ dims: grid.dims, data });
  const costLines = Object.fromEntries(SLIDER_LINES.map((l) => [l, interpolate(asGrid(grid.costLines[l]), p)])) as Record<CostLine, number>;
  return { msp: SLIDER_LINES.reduce((sum, l) => sum + costLines[l], 0), costLines };
}

/** Where the price meets the target along one input, with the other sliders where they are. */
type Along = ReturnType<typeof crossings> & { key: string; count: number };

/** How far a value lies from the run's own, in the input's unit and as a share of the run's value. */
function changeWords(from: number, to: number, unit: string): string {
  // A difference under a billionth of the value is the rounding of the arithmetic.
  const by = Math.abs(to - from) <= 1e-9 * Math.abs(from) ? 0 : to - from;
  const signed = (v: number, digits: number) => `${v > 0 ? '+' : ''}${fmt(v, digits)}`;
  const amount = `${signed(by, 4)} ${unit}`.trim();
  return from === 0 ? amount : `${amount} (${signed((by / Math.abs(from)) * 100, 3)} %)`;
}

/** Why a row has no value that meets the target. */
function unmetWords({ min, max }: Along, target: number): string {
  if (min == null || max == null) return 'No price here: the cases along this input could not run.';
  // A target inside the prices read is unmet only where a value between them has no price.
  if (min <= target && target <= max) return 'No two neighbouring values with a price have the target between them.';
  return `The price stays between ${fmt(min, 4)} and ${fmt(max, 4)} over this input\u2019s range.`;
}

function TargetTable({
  rows,
  target,
  labels,
  base,
  unitOf,
  say,
}: {
  rows: Along[];
  target: number;
  labels: Record<string, string>;
  base: Record<string, number>;
  unitOf: (key: string) => string;
  /** A value of one input with its unit. */
  say: (key: string, v: number) => string;
}) {
  const td = 'py-1 pr-2 align-top';
  return (
    <div className="mt-4">
      <h3 className="text-body font-semibold mb-1">Inputs that meet the target</h3>
      <p className="text-caption text-ink-soft mb-2">
        Each row changes one input. The other sliders stay where they are, and inputs without a slider stay at their base
        values. Prices between simulated values are interpolated. The price beside each simulated value is interpolated at
        the other sliders’ positions.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-caption">
          <thead>
            <tr className="border-b border-line text-ink-soft">
              {['Input', 'Value in this run', 'Value that meets the target', 'Change', 'Simulated values on either side'].map((h) => (
                <th key={h} className="text-left align-bottom py-1 pr-2 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => {
              const from: number | undefined = base[a.key];
              // A value stays on one line with its unit, and a cell breaks between the two simulated values.
              const beside = (v: number, price: number) => <span className="whitespace-nowrap">{`${say(a.key, v)} at ${fmt(price, 4)}`}</span>;
              // One table row for each value that meets the target, lowest first, so a wrapped cell keeps its row level.
              const span = Math.max(1, a.met.length);
              const input = (
                <>
                  <td className={td} rowSpan={span}>
                    {labels[a.key] ?? a.key}
                  </td>
                  <td className={cx(td, 'font-num whitespace-nowrap')} rowSpan={span}>
                    {from === undefined ? '—' : say(a.key, from)}
                  </td>
                </>
              );
              return (
                <Fragment key={a.key}>
                  {a.met.map((c, i) => (
                    <tr key={c.at} className={i === 0 ? 'border-t border-line/50' : undefined} data-testid={i === 0 ? 'target-price-row' : undefined}>
                      {i === 0 && input}
                      <td className={cx(td, 'font-num whitespace-nowrap')}>{say(a.key, c.at)}</td>
                      <td className={cx(td, 'font-num whitespace-nowrap')}>{from === undefined ? '—' : changeWords(from, c.at, unitOf(a.key))}</td>
                      <td className={cx(td, 'font-num')}>
                        {beside(c.low, c.lowPrice)}
                        {c.low !== c.high && <>, {beside(c.high, c.highPrice)}</>}
                      </td>
                    </tr>
                  ))}
                  {!a.met.length && (
                    <tr className="border-t border-line/50" data-testid="target-price-row">
                      {input}
                      <td className={td} colSpan={3}>
                        {unmetWords(a, target)}
                      </td>
                    </tr>
                  )}
                  {a.unread > 0 && a.unread < a.count && (
                    <tr>
                      <td className="pb-1 text-ink-soft" colSpan={5}>
                        {a.unread} of {a.count} values {a.unread === 1 ? 'has' : 'have'} no price, because a case there could not run.
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * Up to three inputs moved over the run's grid, interpolated between its cases (engine/interp), and the value of each at
 * which the price meets a target a person types.
 */
function Sliders({ view, labels, priceBasis, scenarioId }: { view: RunView; labels: Record<string, string>; priceBasis: string; scenarioId: string }) {
  const g = view.grid;
  const grid = useMemo(() => (g ? asResultGrid(scenarioId, g) : null), [g, scenarioId]);
  // The sliders open at the run's base values, which may lie between two simulated ones. A grid value within rounding
  // of the base is taken as the base: np.linspace can miss it in the last place, and that much weight on a neighbouring
  // case with no price leaves the point without one.
  const [start] = useState<Record<string, number>>(() =>
    Object.fromEntries(
      (g?.dims ?? []).map((d) => {
        const base: number | undefined = view.base[d.key];
        if (base === undefined) return [d.key, d.values[Math.floor(d.values.length / 2)]];
        const rounding = 1e-9 * (d.values[d.values.length - 1] - d.values[0]);
        return [d.key, d.values.find((v) => Math.abs(v - base) <= rounding) ?? base];
      }),
    ),
  );
  const [point, setPoint] = useState(start);
  const [typed, setTyped] = useState('');
  const { path } = useRoute();
  const moved = (g?.dims ?? []).filter((d) => d.values.length > 1);
  if (!g || !grid || !moved.length) return null;
  const r = atPoint(grid, point);
  const interpolated = atPoint(grid, start).msp;
  const target = typed.trim() === '' ? NaN : Number(typed);
  const along: Along[] = Number.isFinite(target)
    ? moved.map((d) => ({
        key: d.key,
        count: d.values.length,
        ...crossings(d.values, d.values.map((v) => atPoint(grid, { ...point, [d.key]: v }).msp), target),
      }))
    : [];
  // The basis names an input's values by its key, alone or followed by a space and a word.
  const unitOf = (key: string) => view.basis.inputs.find((i) => i.name === key || i.name.startsWith(`${key} `))?.unit ?? '';
  const say = (key: string, v: number) => `${fmt(v, 4)} ${unitOf(key)}`.trim();
  const runPath = `/proforma/runs/${view.artifactId}`;
  const simulated = view.basePrice == null ? null : <span className="font-num">{fmt(view.basePrice, 4)}</span>;
  return (
    <Card className="p-4" data-testid="proforma-sliders">
      <h2 className="text-section-title font-semibold mb-1">Adjust inputs</h2>
      <p className="text-caption text-ink-soft mb-3">
        Interpolated between the {g.msp.length} simulated cases. Other inputs stay at their base values. Costs here
        are grouped by fermentation and downstream sections, so the groups differ from the breakdown above.
        {g.infeasible > 0 && ` ${g.infeasible} case${g.infeasible === 1 ? '' : 's'} could not run. No price is shown near those cases.`}
      </p>
      <div className="mb-3">
        <label className="flex flex-wrap items-center gap-2 text-body">
          Target price
          <input type="number" step="any" className="input font-num w-32" value={typed} onChange={(e) => setTyped(e.target.value)} data-testid="target-price" />
          <span className="text-caption text-ink-soft">{priceBasis}</span>
        </label>
        <p className="text-caption mt-1">
          Base case, simulated:{' '}
          {simulated == null ? (
            'no price'
          ) : path === runPath ? (
            simulated
          ) : (
            <a className="underline underline-offset-2 hover:text-accent" href={href(runPath)}>
              {simulated}
            </a>
          )}
          <span className="ml-4">
            Interpolated at the same values: {Number.isFinite(interpolated) ? <span className="font-num">{fmt(interpolated, 4)}</span> : 'no price'}
          </span>
        </p>
      </div>
      <div className="space-y-3">
        {moved.map((d) => {
          const min = d.values[0];
          const max = d.values[d.values.length - 1];
          return (
            <label key={d.key} className="block">
              <span className="flex justify-between text-body">
                <span>{labels[d.key] ?? d.key}</span>
                <span className="font-num">{say(d.key, point[d.key])}</span>
              </span>
              <span className="relative block">
                <input
                  className="my-2 block"
                  type="range"
                  min={min}
                  max={max}
                  step="any"
                  value={point[d.key]}
                  aria-label={labels[d.key] ?? d.key}
                  aria-valuetext={say(d.key, point[d.key])}
                  onChange={(e) => setPoint({ ...point, [d.key]: Number(e.target.value) })}
                />
                {along
                  .find((a) => a.key === d.key)
                  ?.met.map((c) => (
                    // The table says the same value to a screen reader. The thumb is 16 px wide, so its centre
                    // travels from 8 px inside one end of the track to 8 px inside the other. It reaches 6 px below
                    // the 4 px track, and the tick starts there, so a press on the thumb starts a drag.
                    <span
                      key={c.at}
                      aria-hidden
                      className="absolute top-[calc(100%+6px)] h-1.5 w-0.5 -translate-x-1/2 bg-ink"
                      style={{ left: `calc(8px + (100% - 16px) * ${(c.at - min) / (max - min)})` }}
                      title={`Meets the target at ${say(d.key, c.at)}`}
                    />
                  ))}
              </span>
            </label>
          );
        })}
      </div>
      <div className="mt-3 font-num text-section-title" data-testid="slider-price">
        {Number.isFinite(r.msp) ? `${fmt(r.msp, 3)} ${priceBasis}` : 'Price unavailable: a nearby case could not run.'}
      </div>
      {Number.isFinite(r.msp) && (
        <table className="w-full text-caption mt-2">
          <tbody>
            {SLIDER_LINES.map((l) => (
              <tr key={l} className="border-t border-line/50">
                <td className="py-0.5">{SLIDER_LINE_LABEL[l]}</td>
                <td className="py-0.5 text-right font-num">{fmt(r.costLines[l], 3)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {Number.isFinite(target) && <TargetTable rows={along} target={target} labels={labels} base={view.base} unitOf={unitOf} say={say} />}
    </Card>
  );
}

// ── Streams, equipment, utilities ───────────────────────────────────────

function streamsTable(view: RunView) {
  const headers = [
    'Stream',
    'From',
    'To',
    'Phase',
    `T (${u(view, 'T', 'K')})`,
    `P (${u(view, 'P', 'Pa')})`,
    `Mass flow (${u(view, 'massFlow', 'kg/hr')})`,
    `By component (${u(view, 'massFlow', 'kg/hr')})`,
    `Price (${u(view, 'price', 'USD/kg')})`,
  ];
  const rows = view.tables.streams.map((s) => [
    s.id,
    s.source ?? 'feed',
    s.sink ?? 'out',
    s.phase,
    cell(s.T, 2),
    cell(s.P),
    cell(s.massFlow),
    Object.entries(s.massFlows)
      .map(([k, v]) => `${k} ${cell(v)}`)
      .join('; '),
    cell(s.price),
  ]);
  // The CSV has the run's own numbers, unrounded and ungrouped.
  const csv = view.tables.streams.map((s) => [
    s.id,
    s.source ?? 'feed',
    s.sink ?? 'out',
    s.phase,
    raw(s.T),
    raw(s.P),
    raw(s.massFlow),
    Object.entries(s.massFlows)
      .map(([k, v]) => `${k} ${raw(v)}`)
      .join('; '),
    raw(s.price),
  ]);
  return { headers, rows, csv };
}

function StreamsTable({ view, csvName }: { view: RunView; csvName: string }) {
  const t = streamsTable(view);
  return (
    <Section
      title="Streams"
      testid="streams-table"
      reads="Streams in the base case. “Feed” enters the plant and “out” leaves it."
      csv={{ name: `${csvName}-streams`, ...t }}
    >
      {t.rows.length ? <Table {...t} rowTestid="stream-row" words={4} wide={7} /> : <p className="text-body text-ink-soft">Stream table unavailable for this run.</p>}
    </Section>
  );
}

function equipmentTable(view: RunView) {
  const headers = [
    'Unit',
    'Class',
    'Line',
    `Installed cost (${u(view, 'cost', 'USD')})`,
    `Purchase cost (${u(view, 'cost', 'USD')})`,
    `Heating duty (${u(view, 'duty', 'kJ/hr')})`,
    `Cooling duty (${u(view, 'duty', 'kJ/hr')})`,
    `Power (${u(view, 'power', 'kW')})`,
  ];
  const rows = [...view.tables.units]
    .sort((a, b) => a.order - b.order)
    .map((x) => [x.id, x.unitClass, x.line ?? '', cell(x.installedCost), cell(x.purchaseCost), cell(x.heatingDuty), cell(x.coolingDuty), cell(x.power)]);
  const csv = [...view.tables.units]
    .sort((a, b) => a.order - b.order)
    .map((x) => [x.id, x.unitClass, x.line ?? '', raw(x.installedCost), raw(x.purchaseCost), raw(x.heatingDuty), raw(x.coolingDuty), raw(x.power)]);
  return { headers, rows, csv };
}

function EquipmentTable({ view, csvName }: { view: RunView; csvName: string }) {
  const t = equipmentTable(view);
  return (
    <Section
      title="Equipment"
      testid="equipment-table"
      reads="Unit operations in run order. A dash means no value is reported."
      csv={{ name: `${csvName}-equipment`, ...t }}
    >
      {t.rows.length ? <Table {...t} rowTestid="unit-row" words={3} /> : <p className="text-body text-ink-soft">Equipment table unavailable for this run.</p>}
    </Section>
  );
}

function utilitiesTable(view: RunView) {
  const d = view.tables.utilities;
  const headers = ['Duty', 'Total', 'Unit'];
  const rows = d
    ? [
        ['Heating', cell(d.heating), d.heatingUnit],
        ['Cooling', cell(d.cooling), d.coolingUnit],
        ['Electricity consumed', cell(d.electricityConsumption), d.electricityConsumptionUnit],
        ['Electricity produced', cell(d.electricityProduction), d.electricityProductionUnit],
      ]
    : [];
  const csv = d
    ? [
        ['Heating', raw(d.heating), d.heatingUnit],
        ['Cooling', raw(d.cooling), d.coolingUnit],
        ['Electricity consumed', raw(d.electricityConsumption), d.electricityConsumptionUnit],
        ['Electricity produced', raw(d.electricityProduction), d.electricityProductionUnit],
      ]
    : [];
  return { headers, rows, csv };
}

function UtilitiesCard({ view, csvName }: { view: RunView; csvName: string }) {
  const t = utilitiesTable(view);
  const d = view.tables.utilities;
  return (
    <Section
      title="Utilities"
      testid="utilities"
      reads={`Total heating, cooling and electricity for ${d ? d.group : 'the units'}, from BioSTEAM.`}
      csv={{ name: `${csvName}-utilities`, ...t }}
    >
      {t.rows.length ? <Table {...t} rowTestid="utility-row" words={1} /> : <p className="text-body text-ink-soft">Utility totals unavailable for this run.</p>}
    </Section>
  );
}

// ── Diagram ─────────────────────────────────────────────────────────────

/** The base case's flowsheet as BioSTEAM drew it. A run whose host had no Graphviz has none, and a library plant's run draws none. */
function DiagramCard({ view, csvName }: { view: RunView; csvName: string }) {
  if (!view.tables.diagram) return null;
  const order = view.tables.unitOrder.length ? view.tables.unitOrder : [...view.tables.units].sort((a, b) => a.order - b.order).map((x) => x.id);
  const classOf = new Map(view.tables.units.map((x) => [x.id, x.unitClass]));
  return (
    <Section
      title="Diagram"
      testid="diagram"
      reads="Flowsheet diagram from BioSTEAM. The CSV lists the units in simulation order."
      csv={{ name: `${csvName}-unit-order`, headers: ['Order', 'Unit', 'Class'], rows: order.map((id, i) => [i + 1, id, classOf.get(id) ?? '']) }}
    >
      <img src={diagramSrc(view.tables.diagram)} alt={`Flowsheet diagram of ${view.flowsheet ?? 'the run'}: ${order.join(', ')}`} className="max-w-full h-auto" data-testid="diagram-svg" />
    </Section>
  );
}

// ── What the run read back, credited to whoever set it ──────────────────

/** Each group's heading and line, by who set its values. */
const READ_BACK_GROUPS: { origin: ReadBackRow['origin']; title: string; reads: string }[] = [
  {
    origin: 'setting',
    title: 'Default values',
    reads: 'Values set by the package, BioSTEAM or a stated convention.',
  },
  {
    // A value a named person set, as the run's basis names them.
    origin: 'person',
    title: 'Values set by a person',
    reads: 'Assumptions and bench measurements chosen for this scenario, including Finance values and vessel settings from fermOS, Vessel.',
  },
  {
    origin: 'case',
    title: 'Values calculated from the inputs',
    reads: 'Values BioSTEAM set from this scenario\u2019s inputs.',
  },
  {
    origin: 'read',
    title: 'Other values from the run',
    reads: 'The source of these values is not recorded.',
  },
];

function ReadBack({ view, flowsheet }: { view: RunView; flowsheet: FlowsheetInfo | null }) {
  const rows = readBackRows(view.readBack, flowsheet, view.basis?.inputs ?? []);
  if (!rows.length) return null;
  return (
    <Card className="p-4" data-testid="proforma-readback">
      {READ_BACK_GROUPS.map((g) => {
        const these = rows.filter((r) => r.origin === g.origin);
        if (!these.length) return null;
        return (
          <div key={g.origin} className="mb-3 last:mb-0" data-testid="readback-group" data-origin={g.origin}>
            <h2 className="text-section-title font-semibold mb-1">{g.title}</h2>
            <p className="text-caption text-ink-soft mb-2">{g.reads}</p>
            <table className="w-full text-caption">
              <tbody>
                {these.map((r) => (
                  <tr key={r.key} className="border-t border-line/50" data-testid="readback-row" data-key={r.key}>
                    <td className="py-0.5 pr-2" title={r.key}>
                      {r.label}
                      {r.by && <span className="text-ink-soft"> · {r.reading ? 'a measurement recorded by' : 'by'} {r.by}</span>}
                    </td>
                    <td className="py-0.5 px-1.5 text-right font-num">{shown(r.value)}</td>
                    <td className="py-0.5 pl-1.5 font-num text-ink-soft">{r.unit}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </Card>
  );
}

/** The labels a run's sections print for its inputs: the scenario's own, else the shelf's. */
export function inputLabels(inputs: ScenarioInput[] | null, flowsheet: FlowsheetInfo | null): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of flowsheet?.inputs ?? []) out[i.key] = i.name;
  for (const i of inputs ?? []) out[i.key] = i.label;
  return out;
}

/**
 * The sections of one run under its result: the cost breakdown, the sensitivity and the distribution when an input had a
 * range, the sliders when the run walked a grid, the streams, the equipment, the utilities, the diagram, and what the run read back, each value
 * credited to whoever set it. A run of one case (an engine run) has no samples, so it has no sensitivity, distribution
 * or sliders.
 */
export function RunReport({
  view,
  priceBasis,
  labels,
  scenarioId,
  csvName,
  flowsheet = null,
  oneCase = false,
}: {
  view: RunView;
  priceBasis: string;
  /** Each input's label (inputLabels). */
  labels: Record<string, string>;
  scenarioId: string;
  csvName: string;
  /** The run's flowsheet as the shelf lists it: which read-back value each input or setting gave. */
  flowsheet?: FlowsheetInfo | null;
  /** The run is one case, sampled nowhere. */
  oneCase?: boolean;
}) {
  return (
    <div className="space-y-4" data-testid="run-report">
      <CostBreakdown view={view} priceBasis={priceBasis} csvName={csvName} />
      {!oneCase && (
        <>
          {view.sensitivity.length > 0 && <Sensitivity view={view} labels={labels} csvName={csvName} />}
          {(view.sensitivity.length > 0 || Object.keys(view.infeasible).length > 0) && <PriceDistribution view={view} priceBasis={priceBasis} csvName={csvName} />}
          <Sliders key={view.artifactId} view={view} labels={labels} priceBasis={priceBasis} scenarioId={scenarioId} />
        </>
      )}
      <StreamsTable view={view} csvName={csvName} />
      <EquipmentTable view={view} csvName={csvName} />
      <UtilitiesCard view={view} csvName={csvName} />
      <DiagramCard view={view} csvName={csvName} />
      <ReadBack view={view} flowsheet={flowsheet} />
    </div>
  );
}
