// Input at a target price (/proforma/target-price): the finished runs of one plant set against a price a person types.
//
// A figure shows one input that separates two or more library runs (lib/targetPrice.ts), and the value that meets the
// target is linear between two runs. A Proforma scenario's run has its answer on its own page, in Adjust inputs. Every
// price is one a run saved.
import { useEffect, useState } from 'react';
import { DataTable, type Column } from '@/components/DataTable';
import { OwnerTabs } from '@/components/OwnerTabs';
import { PriceAgainstInput, linePoints, type PricePoint } from '@/components/figures';
import { Button, LinkButton, PageHeader, SectionTitle, StateBlock } from '@/components/ui';
import { PROFORMA_TABS } from '@/data/tabs';
import { usePlantNames } from '@/lib/library';
import { LIBRARY_RUN_TOOL, RUN_TOOL, libraryPrice, solvedPriceOf } from '@/lib/proforma';
import type { FlowsheetSheet } from '@/lib/sheet';
import { StudiesDown, listRuns, listScenarios, runReport, type EngineRun, type RunReport, type StudyScenario } from '@/lib/studies';
import { crossings, seriesOf, type Crossing, type Series } from '@/lib/targetPrice';
import { href } from '@/router';
import { useStore } from '@/store';
import { show, showChange, words } from '@/workspace/format';
import { runWords } from '@/workspace/held';
import { entryOf, inputName, inputShown, writtenIn } from '@/workspace/inputs';
import { parameterTarget } from '@/workspace/lens';
import { ranOn, setWords, titleOfRun, type Known } from '@/workspace/runNames';
import { sheetOf } from '@/workspace/state';

const problemOf = (e: unknown) => (e instanceof StudiesDown ? `${e.message} ${e.remedy ?? ''}`.trim() : e instanceof Error ? e.message : String(e));

/** The tools whose runs cost a plant, and so save a price. */
const PRICED = new Set([LIBRARY_RUN_TOOL, RUN_TOOL]);

const onPlant = (r: EngineRun) => JSON.stringify([r.plant, r.configuration ?? null]);
const priceWords = (value: number, unit: string) => words(show(value, unit));
const runPath = (id: string) => `/proforma/runs/${id}`;
/** The software a series ran on. Its tool version leaves out the property engine, which the run's inputs name. */
const softwareOf = ({ points: [{ run }] }: Series) => [run.toolVersion, run.inputs.find((i) => i.name === 'thermodynamics')?.quantity.value].filter(Boolean).join(' · ');
const LINK = 'underline underline-offset-2 hover:text-accent';

const RunName = ({ id }: { id: string }) => (
  <a className={LINK} href={href(runPath(id))}>
    {runWords(id)}
  </a>
);

/** One series as the page draws it: its input by name, with values in the unit the flowsheet writes. */
interface Drawn {
  series: Series;
  name: string;
  unit: string;
  packageValue: number;
  line: PricePoint[];
  met: Crossing[];
  min: number | null;
  max: number | null;
  write: (value: number) => string;
}

/** A sentence in place of the figure where the run's parameters cannot place its points. */
function drawnOf(series: Series, report: RunReport, sheet: FlowsheetSheet | null, target: number | null): Drawn | string {
  const spec = report.parameters?.specs.find((p) => p.key === series.input);
  const own = report.parameters?.values.find((v) => v.key === series.input)?.libraryDefault;
  const leftAlone = series.points.some((p) => p.value === null);
  if (!spec || (leftAlone && typeof own !== 'number')) return `The newest run gives no package value for ${series.input}, so its runs have no figure.`;
  const written = sheet ? writtenIn(spec, sheet) : spec.unit;
  // A series separates two values, so one of its points sets the input.
  const entry = entryOf(spec, typeof own === 'number' ? own : series.points.find((p) => p.value !== null)!.value!, 'plant', written);
  const shown = { ...series, points: series.points.map((p) => ({ ...p, value: p.value === null ? null : entry.to(p.value) })) };
  const packageValue = typeof own === 'number' ? entry.to(own) : NaN;
  const line = linePoints(shown, packageValue);
  return {
    series: shown,
    name: sheet ? inputName(spec.key, spec.label, sheet) : spec.label,
    unit: entry.unit,
    packageValue,
    line,
    ...crossings(line.map((p) => p.value), line.map((p) => p.price), target ?? NaN),
    write: (v) => words(inputShown(entry.from(v), { key: spec.key, unit: spec.unit, written, unitBasis: spec.unitBasis }, 'plant')),
  };
}

function Answer({ drawn, target }: { drawn: Drawn; target: number }) {
  const price = (v: number) => priceWords(v, drawn.series.priceUnit);
  const runAt = (v: number) => drawn.line.find((p) => p.value === v)!.run.id;
  if (!drawn.met.length) {
    const [low, high] = [price(drawn.min!), price(drawn.max!)];
    return (
      <p className="text-body mb-2" data-testid="target-price-answer">
        No run of this input reaches {price(target)}. {low === high ? `Every price is ${low}.` : `The prices run from ${low} to ${high}.`}
      </p>
    );
  }
  return (
    <>
      {drawn.met.map((c) => (
        <p key={c.at} className="text-body mb-2" data-testid="target-price-answer">
          {drawn.name} meets {price(target)} at {drawn.write(c.at)},{' '}
          {c.low === c.high ? (
            <>
              the value of <RunName id={runAt(c.low)} />.
            </>
          ) : (
            <>
              between <RunName id={runAt(c.low)} /> ({price(c.lowPrice)} at {drawn.write(c.low)}) and <RunName id={runAt(c.high)} /> (
              {price(c.highPrice)} at {drawn.write(c.high)}). The price is taken as linear between two runs.
            </>
          )}
        </p>
      ))}
    </>
  );
}

/** What gives a plant with no figure its second point. */
function SecondPoint({ report, sheet }: { report: RunReport; sheet: FlowsheetSheet | null }) {
  const project = useStore((s) => s.projectId);
  const first = sheet?.mainRoute?.streamKeys[0];
  // The feedstock is the stream the main route starts at.
  const feed = sheet && first ? report.parameters?.specs.find((p) => p.group === 'prices' && parameterTarget(p.key, sheet) === `stream:${first}`) : undefined;
  // A sheet's address names its project, and this page's own address may leave it out.
  const to = project && report.flowsheet ? `/p/${encodeURIComponent(project)}/sheet/${encodeURIComponent(report.flowsheet.id)}` : null;
  return (
    <p className="text-body" data-testid="target-price-one-run">
      Change one input and run the plant again to get a second point.
      {feed && ` Start with ${inputName(feed.key, feed.label, sheet!)}.`}{' '}
      {to && (
        <a className={LINK} href={href(feed ? `${to}?ref=${encodeURIComponent(`stream:${first}`)}` : to)}>
          Open it on the flowsheet
        </a>
      )}
    </p>
  );
}

interface Read {
  report: RunReport;
  sheet: FlowsheetSheet | null;
}

/** One plant's figures and finished runs. `unit` is the unit of the target and of the runs' prices. */
function OnePlant({ runs, scenarios, target, unit }: { runs: EngineRun[]; scenarios: StudyScenario[]; target: number | null; unit: string }) {
  const project = useStore((s) => s.projectId);
  const [read, setRead] = useState<Read | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  // The newest library run names the plant's inputs and holds the package's values.
  const newest = runs.find((r) => r.tool === LIBRARY_RUN_TOOL)?.id;
  useEffect(() => {
    if (!newest) return;
    const ctrl = new AbortController();
    setProblem(null);
    runReport(newest, ctrl.signal)
      .then(async (report) => {
        // With no sheet, the inputs keep the parameters' own labels and units.
        const sheet = project && report.flowsheet ? await sheetOf(project, report.flowsheet.id).catch(() => null) : null;
        if (!ctrl.signal.aborted) setRead({ report, sheet });
      })
      .catch((e: unknown) => !ctrl.signal.aborted && setProblem(problemOf(e)));
    return () => ctrl.abort();
  }, [newest, project, tries]);

  const known: Known = { runs, scenarios, records: null, sheet: read?.sheet ?? null, report: read?.report ?? null, units: 'plant' };
  const series = seriesOf(runs).sort((a, b) => a.input.localeCompare(b.input));
  // A series whose price is in another unit has no target.
  const drawn = read ? series.map((s) => drawnOf(s, read.report, read.sheet, s.priceUnit === unit ? target : null)) : [];
  const holds = (s: Series, run: EngineRun) => s.points.some((p) => p.run.id === run.id);

  /** What the input column says of a library run. */
  const metWords = (run: EngineRun): string => {
    if (!solvedPriceOf(run)) return '';
    if (!series.some((s) => holds(s, run))) return 'Needs a second run that changes one input';
    if (target === null) return '';
    return drawn
      .flatMap((d) => (typeof d !== 'string' && d.series.priceUnit === unit && holds(d.series, run) ? [d.met.length ? `${d.name} ${d.met.map((c) => d.write(c.at)).join(' and ')}` : `${d.name}: no run reaches it`] : []))
      .join('; ');
  };
  /** The run's price less the target, where both are in one unit. */
  const less = (run: EngineRun) => {
    const price = solvedPriceOf(run);
    return target !== null && price?.unit === unit ? price.value - target : null;
  };

  /** A library run with nothing set ran on its package's values. A scenario run has no package values: its cell names records. */
  const inputsWords = (run: EngineRun) =>
    setWords(run, known) ?? (run.tool !== RUN_TOOL ? 'Package values' : run.inputs.some((i) => i.quantity.origin?.kind === 'record') ? 'Values from records' : '');

  const columns: Column<EngineRun>[] = [
    {
      key: 'run',
      header: 'Run',
      value: (r) => `${titleOfRun(r, known)} ${r.id.slice(0, 6)}`,
      render: (r) => (
        <a className={LINK} href={href(runPath(r.id))}>
          {titleOfRun(r, known)} <span className="font-num text-ink-soft">{r.id.slice(0, 6)}</span>
        </a>
      ),
    },
    { key: 'inputs', header: 'Inputs set', value: inputsWords, render: inputsWords },
    {
      key: 'price',
      header: 'Price',
      headerUnit: unit || undefined,
      numeric: true,
      value: (r) => solvedPriceOf(r)?.value ?? 'No price',
      render: (r) => {
        const price = solvedPriceOf(r);
        if (!price) return 'No price';
        const s = show(price.value, price.unit);
        return price.unit === unit ? s.text : words(s);
      },
    },
    {
      key: 'less',
      header: 'Price less target',
      headerUnit: unit || undefined,
      numeric: true,
      value: (r) => less(r) ?? '',
      render: (r) => {
        const by = less(r);
        return by === null ? '' : showChange(by, unit, 'plant', target!).text;
      },
    },
    {
      key: 'met',
      header: 'Meets the target at',
      value: (r) => (r.tool === RUN_TOOL ? 'Adjust inputs' : metWords(r)),
      render: (r) =>
        r.tool === RUN_TOOL ? (
          <a className={LINK} href={href(runPath(r.id))}>
            Adjust inputs
          </a>
        ) : (
          metWords(r)
        ),
    },
  ];

  const failed = problem && (
    <StateBlock state="failed" title="The plant’s inputs did not load." body={problem} action={<Button onClick={() => setTries(tries + 1)}>Try again</Button>} />
  );

  return (
    <>
      <section className="mb-6">
        <SectionTitle>Price against one input</SectionTitle>
        {!newest ? (
          <p className="text-body">Figures here compare library runs. For a scenario run, use “Adjust inputs” in the table below.</p>
        ) : !read ? (
          failed || <StateBlock state="loading" title="Loading the plant’s inputs" />
        ) : !series.length ? (
          <SecondPoint report={read.report} sheet={read.sheet} />
        ) : (
          <div className="space-y-6">
            {drawn.map((d, i) => {
              const s = series[i];
              if (typeof d === 'string') return <p key={s.key} className="text-body text-signal-warn">{d}</p>;
              // The newest run: every run of a series holds the same other inputs.
              const run = s.points[0].run;
              const twins = series.filter((o) => o.input === s.input);
              const shared = twins.length > 1;
              const also = setWords({ ...run, inputs: run.inputs.filter((x) => x.name !== s.input) }, known, Infinity);
              // Figures of one input are told apart by what else their runs hold.
              const beside = [
                also ? `Also set in these runs: ${also}.` : shared ? 'Other inputs are at package values.' : '',
                twins.some((o) => softwareOf(o) !== softwareOf(s)) ? `Simulator version: ${softwareOf(s)}.` : '',
              ]
                .filter(Boolean)
                .join(' ');
              return (
                <div key={s.key} data-testid="target-price-series">
                  {beside && <p className="text-caption text-ink-soft mb-1">{beside}</p>}
                  {target !== null && s.priceUnit === unit && <Answer drawn={d} target={target} />}
                  <PriceAgainstInput
                    series={d.series}
                    packageValue={d.packageValue}
                    input={d.name}
                    unit={d.unit}
                    target={s.priceUnit === unit ? target : null}
                    csvName={`price-against-${s.input}${shared ? `-${run.id.slice(0, 6)}` : ''}`}
                  />
                </div>
              );
            })}
          </div>
        )}
      </section>
      <section>
        <SectionTitle>Finished runs</SectionTitle>
        <DataTable rows={runs} columns={columns} rowKey={(r) => r.id} exportName="target-price" />
      </section>
    </>
  );
}

export default function ProformaTargetPrice() {
  const project = useStore((s) => s.projectId);
  const [held, setHeld] = useState<{ runs: EngineRun[]; scenarios: StudyScenario[] } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  const [chosen, setChosen] = useState('');
  const [typed, setTyped] = useState('');
  usePlantNames();
  useEffect(() => {
    const ctrl = new AbortController();
    setHeld(null);
    setProblem(null);
    // The scenarios give a scenario's run its name.
    Promise.all([listRuns(ctrl.signal), listScenarios(ctrl.signal)])
      .then(([runs, scenarios]) => setHeld({ runs: runs.filter((r) => r.status === 'done' && PRICED.has(r.tool)), scenarios }))
      .catch((e: unknown) => !ctrl.signal.aborted && setProblem(problemOf(e)));
    return () => ctrl.abort();
  }, [project, tries]);

  // Newest first, as the runs are listed.
  const plants = new Map((held?.runs ?? []).map((r) => [onPlant(r), r] as const));
  const key = plants.has(chosen) ? chosen : (plants.keys().next().value ?? '');
  const runs = (held?.runs ?? []).filter((r) => onPlant(r) === key);
  // Two configurations made from saved parts read alike by name, so such a pair says its configuration too.
  const names = [...plants.values()].map((r) => ranOn(r));
  const nameOf = (r: EngineRun) => (names.filter((n) => n === ranOn(r)).length > 1 ? `${ranOn(r)}: ${r.configuration ?? ''}` : ranOn(r));
  const priced = runs.find((r) => solvedPriceOf(r));
  const price = priced ? solvedPriceOf(priced)! : null;
  const target = typed.trim() !== '' && Number.isFinite(Number(typed)) ? Number(typed) : null;

  return (
    <div data-testid="proforma-target-price">
      <PageHeader title="Input at a target price" />
      <OwnerTabs tabs={PROFORMA_TABS} />
      {problem ? (
        <StateBlock state="failed" title="The project’s runs did not load." body={problem} action={<Button onClick={() => setTries(tries + 1)}>Try again</Button>} />
      ) : !held ? (
        <StateBlock state="loading" title="Loading the project’s runs" />
      ) : !held.runs.length ? (
        <StateBlock title="No finished runs yet" body="Run a plant to compare its price with a target." action={<LinkButton to="/proforma">Open Proforma</LinkButton>} />
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-4 mb-4">
            <label className="text-caption text-ink-soft min-w-0">
              Plant
              <select className="input text-body block mt-0.5 max-w-full" value={key} onChange={(e) => setChosen(e.target.value)} data-testid="target-price-plant">
                {[...plants].map(([k, r]) => (
                  <option key={k} value={k}>
                    {nameOf(r)}
                  </option>
                ))}
              </select>
            </label>
            {price && (
              <label className="text-caption text-ink-soft">
                Target price
                <span className="flex items-center gap-2 mt-0.5">
                  <input type="number" step="any" className="input font-num text-body w-32" value={typed} onChange={(e) => setTyped(e.target.value)} data-testid="target-price" />
                  {priced!.tool === RUN_TOOL && price.basis ? `USD per ${price.basis}` : (libraryPrice(priced!.outputs)?.basis ?? price.unit)}
                </span>
              </label>
            )}
          </div>
          <OnePlant key={key} runs={runs} scenarios={held.scenarios} target={target} unit={price?.unit ?? ''} />
        </>
      )}
    </div>
  );
}
