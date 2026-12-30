// An engine run's page: /proforma/runs/:id.
//
// One run of a library plant, an openFerment flowsheet or another engine's
// thing, as the service kept it (GET /api/runs/{id}, engine/runs.py). What it
// reads:
//
//   the run         its plant and configuration, its status and provenance,
//                   who asked and when, the study scenario that asked for it; a train run names its train's
//                   name alongside its id, links to the train on pureOS → Train, and shows the `train` input
//                   as its name and units, the train as data on asking;
//   its outputs     a contract engine's or a kinetics run (docs/api/engines.md,
//                   docs/api/runs.md): each output its name, value and unit, with its interval where it has
//                   one (a forecast's median between its 5th and 95th percentiles), its origin the run's
//                   artifact; each number shown to a few digits, in full in its title and the CSV; a
//                   BioSTEAM run's numbers are in its sections below;
//   its diagnostics what a contract engine's computation reported about
//                   itself alongside its outputs (the time it took, the iterations it made), saved with the
//                   run and left uncompared by a replay;
//   its parameters  every value the run was bound with, in the parameter panel,
//                   read-only: a person's assumption or a model's estimate where
//                   the run set one, the library's own default elsewhere, each
//                   with its source (the service builds them from the run's
//                   artifact, `parameters_of`; no override in the project lays
//                   on a run, so the panel's scope is the run's own); the values
//                   the run set first, all of them on asking;
//   its test        the package's own test beside what this run measured, when
//                   the run set no value of its own (`output.checks`);
//   its sections    the sections a scenario run shows (RunReport): over a
//                   library run's `library.run` artifact read as one case (`runViewOfRun`), the result, the
//                   cost breakdown, the streams, the equipment, the utilities and the read-back; over a
//                   Proforma scenario's `proforma.run` artifact, a run of the biosteam engine, those and its
//                   sensitivity and price distribution over its samples, as the scenario's own page shows
//                   them (`runViewOfArtifact`);
//   its SFF file    the record the run wrote, as the toolkit checked and scored
//                   it, and the file itself to download.
//
// A scenario is made here from the run: NewScenarioDialog, opened from the run, finds parameters by words
// and sets each one to the person's own value or to a reading deposited at the bench, makes the scenario and
// runs it in their name (POST /api/studies/scenarios, then its run), and the new run's page opens. A value a
// reading set reads here as a measurement in words, linked to the deposition its reading was recorded in
// (DepositionDetail); its parameter's chip says measured, and a run depending on readings and only the
// package's defaults is `measured`. A runbook is made here from the run's numbers: each output chosen
// becomes a prediction in the run's unit, measured at harvest (POST /api/studies/runbooks), and opens on the
// runbook's page, where it is locked.
import type { components } from '@/api/types.gen';
import { SffGraph } from '@/components/SffGraph';
import { useEffect, useState, type ReactNode } from 'react';
import { BookOpen, Download, ListChecks, Network, Play } from 'lucide-react';
import { inputLabel, type ParamScope } from '@/lib/params';
import type { FlowsheetInfo, RegressionCheck } from '@/lib/proforma';
import type { Quantity, RunReport as EngineRunReport } from '@/lib/studies';
import { href, navigate } from '@/router';
import { useStore } from '@/store';
import { askName } from '@/lib/askName';
import { exportCSV } from '@/lib/csv';
import { RUN_TOOL, baseCaseRefusal, proformaShelf, runViewOfArtifact, runViewOfRun, plainNote, stamp } from '@/lib/proforma';
import { usePlantNames } from '@/lib/library';
import { trainOfRun } from '@/lib/pureos';
import { StudiesDown, downloadFlowsheet, listScenarios, makeRunbook, missingWords, outputName, predictable, runReport } from '@/lib/studies';
import { inputName } from '@/workspace/inputs';
import { ranOn } from '@/workspace/runNames';
import { sheetOf } from '@/workspace/state';
import { Button, Callout, Card, LinkButton, PageHeader, cx } from '@/components/ui';
import { toolOf } from '@/components/JobsTray';
import { ProvenanceBadge } from '@/components/Provenance';
import { ParameterPanel } from '@/components/ParameterPanel';
import { NewScenarioDialog } from '@/components/NewScenarioDialog';
import { ReadingOrigin, readingNote } from '@/components/ReadingOrigin';
import { PackageTestTable, RunReport, RunResult, inputLabels } from '@/screens/ProformaBiosteam';
import { fmt } from '@/engine/units';

const problemOf = (e: unknown) => (e instanceof StudiesDown ? `${e.message} ${e.remedy ?? ''}`.trim() : e instanceof Error ? e.message : String(e));

/** The words a run's input's origin is said in. */
export const ORIGIN_WORDS: Record<string, string> = {
  record: 'a record',
  artifact: 'a computed result',
  'person-assumption': 'an assumption',
  'model-estimate': 'an estimate by the AI model',
  measurement: 'a bench measurement',
  'library-default': 'library default',
  convention: 'a convention',
};

/** The origins of a value a run set for itself (basis.SET_PARAM_ORIGINS): a person's, a model's, a deposition's reading. */
const SET_HERE = new Set(['assumption', 'model-estimate', 'measurement']);

/**
 * The run's parameters in the panel, read-only: the values the run set first,
 * every parameter on asking. A run's values are its own, so the panel's scope
 * is the run's, which no override names.
 */
function Parameters({ runId, data }: { runId: string; data: ParamScope }) {
  const [all, setAll] = useState(false);
  const set = new Set(data.values.filter((v) => SET_HERE.has(v.origin)).map((v) => v.key));
  const shown: ParamScope = all ? data : { ...data, specs: data.specs.filter((s) => set.has(s.key)), values: data.values.filter((v) => set.has(v.key)) };
  return (
    <Card className="p-4" data-testid="run-parameters" data-set={set.size}>
      <div className="flex flex-wrap items-start justify-between gap-2 mb-1">
        <h2 className="font-serif text-section-title font-semibold">Parameters</h2>
        <button className="chip" aria-expanded={all} onClick={() => setAll(!all)} data-testid="run-parameters-all">
          {!all ? `Show all ${data.specs.length} parameters` : set.size > 0 ? 'Show changed parameters only' : 'Hide parameters'}
        </button>
      </div>
      <p className="text-caption text-ink-soft mb-2">
        {set.size === 0
          ? 'Every parameter uses its library default.'
          : `${set.size} of ${data.specs.length} parameters ${set.size === 1 ? 'was' : 'were'} changed. The others use library defaults.`}
      </p>
      {shown.specs.length > 0 && <ParameterPanel scope={`run:${runId}`} data={shown} readOnly />}
    </Card>
  );
}

/**
 * One output a run kept (`outputs.values`): its name and the quantity, in its unit, with its origin, the shape the
 * service writes an input in (`RunInput`). A run's outputs are the engine's own (`EngineRun.outputs`), so each is read
 * through the guard below.
 */
type RunOutput = components['schemas']['RunInput'];

/** The engines whose runs build a plant or a train; a run of any other has no flowsheet file by design (docs/api/runs.md). */
const PLANT_ENGINES = new Set(['biosteam', 'train']);

/**
 * A train run's file, which waits on the toolkit: the SFF schema it ships requires every file's TEA year, and a train
 * has no TEA, so every train run keeps those words as its `sffRefused`. Said in plain ink, as a kinetics run's none
 * is; any other refusal of a file is a failure, said as one.
 */
const fileWaitsOnToolkit = (run: EngineRunReport['run']) => run.tool === 'pureos.train_run' && /TEA_year/.test(run.sffRefused ?? '');

/**
 * BioSTEAM's runs, whose page shows their numbers in their artifact's own sections: their `outputs.values`, the
 * values a comparison reads, fold under the outputs card's summary.
 */
const FOLDED_OUTPUTS = new Set(['library.run', RUN_TOOL]);

/** A value as this page writes it: a number grouped from ten thousand up, so a year has no comma, else to a few significant digits (its full value in the title and the CSV); words as they are. */
const shown = (v: unknown) =>
  typeof v === 'number' ? (Number.isFinite(v) && Math.abs(v) >= 10000 ? Math.round(v).toLocaleString('en-US') : fmt(v)) : String(v);

/** A run's time in words: milliseconds under a tenth of a second, seconds above. */
const took = (ms: number) => (ms < 100 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`);

/** Words a sentence follows on: a full stop added when they end with none. */
const ended = (words: string) => (/[.!?]$/.test(words.trim()) ? words.trim() : `${words.trim()}.`);

/** The outputs a run kept (`outputs.values`), every engine's: the values a comparison of it reads. */
function runOutputs(run: EngineRunReport['run']): RunOutput[] {
  const values = run.outputs.values;
  if (!Array.isArray(values)) return [];
  return values.filter(
    (v): v is RunOutput =>
      typeof v === 'object' && v !== null && typeof (v as RunOutput).name === 'string' && typeof (v as RunOutput).quantity === 'object' && (v as RunOutput).quantity !== null,
  );
}

/**
 * Any engine's run (docs/api/engines.md): each output with its value, its interval where it has one, its unit and its
 * origin, the run's artifact. A forecast's value is its median, and its interval the 5th to the 95th percentile. A
 * BioSTEAM run's table folds under its summary, its numbers shown in the sections below as well.
 */
function Outputs({ report }: { report: EngineRunReport }) {
  const values = runOutputs(report.run);
  if (!values.length) return null;
  const folded = FOLDED_OUTPUTS.has(report.run.tool);
  const forecast = report.run.tool === 'growth_forecast';
  const banded = values.some((v) => v.quantity.low != null || v.quantity.high != null);
  const headers = ['Output', forecast ? 'Median' : 'Value', ...(banded ? [forecast ? '5th percentile' : 'Low', forecast ? '95th percentile' : 'High'] : []), 'Unit', 'Origin'];
  const originOf = (q: Quantity) => (q.origin?.kind === 'artifact' ? `the run's computed result ${q.origin.ref ?? ''}`.trim() : (ORIGIN_WORDS[q.origin?.kind ?? ''] ?? q.origin?.kind ?? '—'));
  const ends = (q: Quantity) => (banded ? [q.low == null ? '' : String(q.low), q.high == null ? '' : String(q.high)] : []);
  // The CSV keeps every number in full; the table shows each to a few digits, in full in its title.
  const rows = values.map((v) => [v.name, String(v.quantity.value), ...ends(v.quantity), v.quantity.unit || '—', originOf(v.quantity)]);
  // A run whose every output is its own computed result, which the header opens, says so nowhere else.
  const origins = values.some((v) => v.quantity.origin?.kind !== 'artifact' || v.quantity.origin.ref !== report.run.artifactId);
  const caption = [
    !folded && `Outputs from ${toolOf(report.run.engine)}.`,
    forecast && 'Values are medians with 5th and 95th percentiles for a run like the fitted one.',
  ].filter(Boolean);
  const band = (q: Quantity) =>
    q.low == null && q.high == null ? '—' : `${q.low == null ? '…' : shown(q.low)} to ${q.high == null ? '…' : shown(q.high)}`;
  return (
    <Card className="p-4" data-testid="run-outputs" data-engine={report.run.engine}>
      <div className="flex flex-wrap items-start justify-between gap-2 mb-1">
        <h2 className="font-serif text-section-title font-semibold">Outputs</h2>
        <button className="chip" onClick={() => exportCSV(`run-${report.run.id}-outputs.csv`, headers, rows)}>
          <Download size={12} aria-hidden /> CSV
        </button>
      </div>
      {caption.length > 0 && <p className="text-caption text-ink-soft mb-2">{caption.join(' ')}</p>}
      <OutputsTable folded={folded} count={values.length}>
        <div className="overflow-x-auto">
          <table className="w-full text-caption">
            <thead>
              <tr className="border-b border-line text-ink-soft">
                {['Output', forecast ? 'Median' : 'Value', ...(banded ? [forecast ? '5th to 95th percentile' : 'Low to high'] : []), 'Unit', ...(origins ? ['Origin'] : [])].map((h) => (
                  <th key={h} className="text-left py-1 pr-2 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {values.map((v) => (
                <tr key={v.name} className="border-b border-line/50 align-top" data-testid="run-output" data-origin={v.quantity.origin?.kind}>
                  <td className="py-1 pr-2" title={v.name}>{outputName(v.name)}</td>
                  <td className="py-1 pr-2 font-num" title={String(v.quantity.value)} data-testid="run-output-value">
                    {shown(v.quantity.value)}
                  </td>
                  {banded && (
                    <td className="py-1 pr-2 font-num" title={`${v.quantity.low ?? ''} to ${v.quantity.high ?? ''}`} data-testid="run-output-band">
                      {band(v.quantity)}
                    </td>
                  )}
                  <td className="py-1 pr-2 font-num">{v.quantity.unit || '—'}</td>
                  {origins && (
                    <td className="py-1 pr-2">
                      {v.quantity.origin?.kind === 'artifact' && v.quantity.origin.ref ? (
                        <a className="text-accent hover:underline" href={href(`/biorepo/artifacts/${v.quantity.origin.ref}`)}>
                          a computed result
                        </a>
                      ) : (
                        originOf(v.quantity)
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </OutputsTable>
    </Card>
  );
}

/**
 * What a run's computation reported about itself (`run.diagnostics`: the time it took, the iterations it made), as its
 * engine's worker answered it alongside the outputs. The run stores them from the computation that made it; a replay
 * compares only the outputs and leaves these uncompared.
 */
function Diagnostics({ run }: { run: EngineRunReport['run'] }) {
  const reported = run.diagnostics ?? [];
  if (!reported.length) return null;
  return (
    <Card className="p-4" data-testid="run-diagnostics" data-engine={run.engine}>
      <h2 className="font-serif text-section-title font-semibold mb-1">Diagnostics</h2>
      <p className="text-caption text-ink-soft mb-2">
        Values {toolOf(run.engine)} reported about the calculation. They are not checked when a run is recalculated.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-caption">
          <thead>
            <tr className="border-b border-line text-ink-soft">
              {['Diagnostic', 'Value', 'Unit'].map((h) => (
                <th key={h} className="text-left py-1 pr-2 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {reported.map((d) => (
              <tr key={d.name} className="border-b border-line/50 align-top" data-testid="run-diagnostic">
                <td className="py-1 pr-2">{d.name}</td>
                <td className="py-1 pr-2 font-num" title={String(d.value)} data-testid="run-diagnostic-value">
                  {shown(d.value)}
                </td>
                <td className="py-1 pr-2 font-num">{d.unit || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

/** The outputs' table, open for a run whose page shows it only, folded under its summary for a BioSTEAM run's. */
function OutputsTable({ folded, count, children }: { folded: boolean; count: number; children: ReactNode }) {
  if (!folded) return <>{children}</>;
  return (
    <details data-testid="run-outputs-folded">
      <summary className="cursor-pointer text-caption">
        All output values ({count})
      </summary>
      {children}
    </details>
  );
}

/** A train run's `train` input as a person reads it: the train's name and units, the train as data on asking. */
function TrainInput({ value, train }: { value: unknown; train: { name: string; units: number } }) {
  let held = String(value);
  try {
    held = JSON.stringify(JSON.parse(held), null, 1);
  } catch {
    // shown as kept
  }
  return (
    <details data-testid="run-input-train">
      <summary className="cursor-pointer">
        {train.name}: {train.units} unit{train.units === 1 ? '' : 's'}
      </summary>
      <pre className="text-caption whitespace-pre-wrap break-all max-h-64 overflow-auto mt-1">{held}</pre>
    </details>
  );
}

/** Column names in the CSV file. They stay fixed when the screen's headings change. */
const INPUT_CSV_COLUMNS = ['Input', 'Value', 'Unit', 'Origin', 'By or from', 'Rests on'];

function Inputs({ report }: { report: EngineRunReport }) {
  const train = trainOfRun(report.run);
  const reading = (i: EngineRunReport['run']['inputs'][number]) => i.quantity.origin?.kind === 'measurement';
  // Each input's origin when it is a reading, in the inputs' order; null for every other input.
  const measuredOrigins = report.run.inputs.map((i) => (i.quantity.origin?.kind === 'measurement' ? i.quantity.origin : null));
  const rows = report.run.inputs.map((i) => [
    i.name,
    String(i.quantity.value),
    i.quantity.unit || '—',
    ORIGIN_WORDS[i.quantity.origin?.kind ?? ''] ?? i.quantity.origin?.kind ?? '—',
    i.quantity.origin?.by ?? i.quantity.origin?.ref ?? '—',
    // A reading's time is in its Origin cell once; the note keeps the conversion and the person's words.
    reading(i) ? readingNote(i.quantity.origin?.note) : (i.quantity.origin?.note ?? ''),
  ]);
  // The file names each reading alongside its depositor, and keeps the basis's note whole.
  const csvRows = report.run.inputs.map((i, n) =>
    reading(i)
      ? [...rows[n].slice(0, 4), `${i.quantity.origin?.by ?? 'name not recorded'}, measurement ${i.quantity.origin?.ref ?? ''}`, i.quantity.origin?.note ?? '']
      : rows[n],
  );
  const headers = ['Input', 'Value', 'Unit', 'Origin', 'Source', 'Depends on'];
  return (
    <Card className="p-4" data-testid="run-inputs">
      <div className="flex flex-wrap items-start justify-between gap-2 mb-1">
        <h2 className="font-serif text-section-title font-semibold">Inputs and sources</h2>
        <button className="chip" onClick={() => exportCSV(`run-${report.run.id}-inputs.csv`, INPUT_CSV_COLUMNS, csvRows)}>
          <Download size={12} aria-hidden /> CSV
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-caption">
          <thead>
            <tr className="border-b border-line text-ink-soft">
              {headers.map((h) => (
                <th key={h} className="text-left py-1 pr-2 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r[0]} className="border-b border-line/50 align-top" data-testid="run-input" data-origin={report.run.inputs[i]?.quantity.origin?.kind}>
                {r.map((c, j) => (
                  <td
                    key={j}
                    className={cx('py-1 pr-2', (j === 1 || j === 2) && 'font-num', j === 2 && 'whitespace-nowrap')}
                    title={j === 0 || (j === 1 && !(train && r[0] === 'train')) ? c : undefined}
                  >
                    {j === 0 ? (
                      inputLabel(c, report.parameters?.specs)
                    ) : j === 1 && train && r[0] === 'train' ? (
                      <TrainInput value={report.run.inputs[i]?.quantity.value} train={train} />
                    ) : j === 1 ? (
                      shown(report.run.inputs[i]?.quantity.value ?? c)
                    ) : j === 3 && measuredOrigins[i] ? (
                      <ReadingOrigin origin={measuredOrigins[i]} />
                    ) : j === 5 ? (
                      <span title={c}>{plainNote(c)}</span>
                    ) : (
                      c
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function PackageTest({ report }: { report: EngineRunReport }) {
  const o = (report.artifact?.output ?? {}) as Record<string, unknown>;
  const checks = Array.isArray(o.checks) ? (o.checks as RegressionCheck[]) : [];
  const note = typeof o.regressionNote === 'string' ? o.regressionNote : null;
  if (!checks.length && !note) return null;
  const within = checks.filter((c) => c.within).length;
  return (
    <Card className="p-4" data-testid="run-package-test">
      <h2 className="font-serif text-section-title font-semibold mb-1">Comparison with package test values</h2>
      {checks.length ? (
        <>
          <p className="text-caption text-ink-soft mb-2" data-testid="run-package-test-count">
            {within} of {checks.length} values are within the package&rsquo;s tolerance.
          </p>
          <PackageTestTable rows={checks} />
        </>
      ) : (
        <p className="text-body text-ink-soft">{plainNote(note ?? '')}.</p>
      )}
    </Card>
  );
}

function FlowsheetCard({ report }: { report: EngineRunReport }) {
  const f = report.flowsheet;
  const [problem, setProblem] = useState<string | null>(null);
  if (!f)
    return report.run.sffRefused ? (
      <Card className="p-4" data-testid="run-sff">
        <h2 className="font-serif text-section-title font-semibold mb-1">Flowsheet file</h2>
        {!PLANT_ENGINES.has(report.run.engine) ? (
          <p className="text-body text-ink-soft" data-testid="run-sff-none">No flowsheet file for this run: {ended(report.run.sffRefused)}</p>
        ) : fileWaitsOnToolkit(report.run) ? (
          <p className="text-body text-ink-soft" data-testid="run-sff-waits">The flowsheet file is not available yet: {ended(report.run.sffRefused)}</p>
        ) : (
          <p className="text-body text-signal-warn">No flowsheet file could be written: {report.run.sffRefused}</p>
        )}
      </Card>
    ) : null;
  const earned = Object.entries(f.tags)
    .filter(([, t]) => t.earned)
    .map(([k]) => k);
  return (
    <Card className="p-4" data-testid="run-sff" data-valid={f.validation.valid ? 'true' : 'false'}>
      <div className="flex flex-wrap items-start justify-between gap-2 mb-1">
        <h2 className="font-serif text-section-title font-semibold">Flowsheet file</h2>
        <button
          className="chip"
          data-testid="run-sff-download"
          onClick={() => {
            setProblem(null);
            downloadFlowsheet(f.id).catch((e: unknown) => setProblem(problemOf(e)));
          }}
        >
          <Download size={12} aria-hidden /> Download flowsheet file
        </button>
      </div>
      <p className="text-body">
        {f.validation.valid ? 'Valid' : 'Not valid'} against SFF {f.validation.schemaVersion}. Completeness score{' '}
        <span className="font-num">{f.completeness.score == null ? '—' : f.completeness.score.toFixed(2)}</span> for
        the data BioSTEAM needs to rebuild, simulate and cost the plant. {!f.graph && `${f.units} units and ${f.streams} streams. `}
        Checked with {f.toolkit}.
        {earned.length > 0 && <> Tags: {earned.join(', ')}.</>}
      </p>
      <p className="text-caption mt-1">
        <a className="text-accent hover:underline" href={href(`/flowsheets/${f.id}`)}>
          File details
        </a>
      </p>
      {problem && <p className="text-caption text-signal-warn mt-1">{problem}</p>}
      {f.graph && (
        <div className="mt-3">
          <SffGraph graph={f.graph} title="Flowsheet" />
        </div>
      )}
    </Card>
  );
}

/**
 * A scenario from this run: NewScenarioDialog, opened on the run, finds its parameters by words and sets each one to
 * the person's own value or to a reading deposited at the bench, makes the scenario (POST /api/studies/scenarios) and
 * runs it (…/{id}/run) in their name. The plant and its configuration are the run's; every value only the person
 * leaves stays the package's own.
 */
function MakeScenario({ report }: { report: EngineRunReport }) {
  const [open, setOpen] = useState(false);
  const run = report.run;
  if (run.status !== 'done' || !report.parameters) return null;
  return (
    <Card className="p-4" data-testid="run-make-scenario">
      <h2 className="font-serif text-section-title font-semibold mb-1">Create a scenario from this run</h2>
      <p className="text-caption text-ink-soft mb-2">
        Change some inputs and run {ranOn(run)} again. Inputs you do not change keep the package&rsquo;s values.
      </p>
      <Button variant="primary" onClick={() => setOpen(true)} data-testid="run-make-scenario-open">
        <Play size={14} /> New scenario from this run
      </Button>
      <NewScenarioDialog open={open} onClose={() => setOpen(false)} fromRun={report} />
    </Card>
  );
}

function MakeRunbook({ report }: { report: EngineRunReport }) {
  const hydrate = useStore((s) => s.hydrateProjectState);
  const numbers = predictable(report.run, report.artifact);
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [typed, setTitle] = useState<string | null>(null);
  const title = typed ?? `${ranOn(report.run)} at the bench`;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  if (report.run.status !== 'done' || numbers.length === 0) return null;
  const picked = numbers.filter((n) => n.output in chosen);
  const make = async () => {
    const by = await askName();
    if (!by) return;
    setBusy(true);
    setProblem(null);
    makeRunbook({ title: title.trim(), runId: report.run.id, by, predict: picked.map((n) => ({ output: n.output, label: chosen[n.output].trim() || outputName(n.output) })) })
      .then(async (rb) => {
        await hydrate();
        navigate(`/runbooks/${rb.id}`);
      })
      .catch((e: unknown) => setProblem(problemOf(e)))
      .finally(() => setBusy(false));
  };
  return (
    <Card className="p-4" data-testid="run-make-runbook">
      <h2 className="font-serif text-section-title font-semibold mb-1">Create a runbook from this run</h2>
      <p className="text-caption text-ink-soft mb-2">
        Select outputs to use as predictions. They will be compared with measurements at harvest. The runbook opens as
        a draft. Lock it before bench work starts.
      </p>
      <ul className="space-y-1 mb-2">
        {numbers.map((n) => (
          <li key={n.output} className="flex flex-wrap items-center gap-2 text-caption">
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={n.output in chosen}
                onChange={(e) =>
                  setChosen((c) => {
                    const next = { ...c };
                    if (e.target.checked) next[n.output] = outputName(n.output);
                    else delete next[n.output];
                    return next;
                  })
                }
              />
              <span title={n.output}>{outputName(n.output)}</span>
            </label>
            <span className="font-num text-ink-soft">
              {shown(n.value)} {n.unit}
            </span>
            {n.output in chosen && (
              <label className="flex items-center gap-1.5 text-ink-soft whitespace-nowrap">
                Measurement name
                <input
                  className="input text-caption w-72"
                  aria-label={`Measurement name for ${outputName(n.output)}`}
                  value={chosen[n.output]}
                  onChange={(e) => setChosen((c) => ({ ...c, [n.output]: e.target.value }))}
                />
              </label>
            )}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-caption text-ink-soft flex-1 max-w-xl">
          <span className="block">Runbook title</span>
          <input className="input text-body w-full" value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <Button variant="primary" disabled={busy || picked.length === 0 || !title.trim()} onClick={make} data-testid="run-make-runbook-go">
          <ListChecks size={14} /> Create runbook
        </Button>
      </div>
      {problem && <p className="text-caption text-signal-warn mt-1">{problem}</p>}
    </Card>
  );
}

export default function ProformaRun({ runId }: { runId: string }) {
  const [report, setReport] = useState<EngineRunReport | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const project = useStore((s) => s.projectId);
  usePlantNames();

  useEffect(() => {
    const ctrl = new AbortController();
    setReport(null);
    setProblem(null);
    runReport(runId, ctrl.signal)
      .then((read) => {
        setReport(read);
        // Its parameters go by the names the flowsheet gives them, once the flowsheet is read.
        if (project && read.flowsheet && read.parameters)
          sheetOf(project, read.flowsheet.id).then(
            (sheet) => !ctrl.signal.aborted && setReport({ ...read, parameters: { ...read.parameters!, specs: read.parameters!.specs.map((s) => ({ ...s, label: inputName(s.key, s.label, sheet) })) } }),
            () => undefined,
          );
      })
      .catch((e: unknown) => !ctrl.signal.aborted && setProblem(missingWords(e, 'run') ?? problemOf(e)));
    return () => ctrl.abort();
  }, [runId, project]);

  const run = report?.run ?? null;
  const art = report?.artifact ?? null;
  // A Proforma scenario's run names its inputs as the shelf's flowsheet does, and its scenario by name.
  const [shelf, setShelf] = useState<FlowsheetInfo[] | null>(null);
  const isScenarioRun = art?.tool === RUN_TOOL;
  useEffect(() => {
    if (!isScenarioRun) return;
    const ctrl = new AbortController();
    proformaShelf(ctrl.signal).then(setShelf, () => !ctrl.signal.aborted && setShelf([]));
    return () => ctrl.abort();
  }, [isScenarioRun]);
  const proformaScenarios = useStore((s) => s.scenarios);
  const ownScenario = run?.scenarioId ? (proformaScenarios.find((s) => s.id === run.scenarioId) ?? null) : null;
  // A study scenario's run names it by its title, from the project's studies.
  const [studyTitle, setStudyTitle] = useState<string | null>(null);
  const studyId = run?.scenarioId && !ownScenario ? run.scenarioId : null;
  useEffect(() => {
    setStudyTitle(null);
    if (!studyId) return;
    const ctrl = new AbortController();
    listScenarios(ctrl.signal).then(
      (all) => setStudyTitle(all.find((s) => s.id === studyId)?.title ?? null),
      () => undefined,
    );
    return () => ctrl.abort();
  }, [studyId]);
  const flowsheetInfo = isScenarioRun ? (shelf?.find((f) => f.id === run?.plant) ?? null) : null;
  // A library run reads as one case; a Proforma scenario's run as the scenario's page reads it, with its samples.
  const view = art ? (runViewOfRun(art) ?? runViewOfArtifact(art)) : null;
  const scenarioRun = art?.tool === RUN_TOOL;
  const price = (art?.output?.price ?? {}) as Record<string, unknown>;
  const product = typeof price.product === 'string' ? price.product : 'the product';
  // A Proforma run's price is per unit of the basis its TEA states (the run's outputs.values say the same).
  const priceBasis = scenarioRun
    ? view?.tables.tea?.basis
      ? `USD per ${view.tables.tea.basis}`
      : 'price basis not available'
    : `USD per kg of ${product}`;
  const train = run ? trainOfRun(run) : null;

  return (
    <div data-testid="proforma-run" data-run={runId} data-status={run?.status ?? ''}>
      <PageHeader
        title={run ? ranOn(run) : problem ? 'Run unavailable' : 'Run'}
        subtitle={
          run && (
            <span className="flex flex-wrap items-center gap-2">
              {run.provenance && (
                <span data-testid="run-provenance" data-provenance={run.provenance}>
                  <ProvenanceBadge p={run.provenance} />
                </span>
              )}
              <span>
                {run.status === 'done' ? 'Run by' : 'Rejected, requested by'} {run.by}, {stamp(run.at)}
                {run.durationMs != null && <>, in {took(run.durationMs)}</>}
                {run.scenarioId && ownScenario && (
                  <>
                    {' '}
                    · scenario{' '}
                    <a className="underline underline-offset-2 hover:text-accent" href={href(`/proforma/scenario/${encodeURIComponent(ownScenario.id)}`)}>
                      {ownScenario.name || ownScenario.id}
                    </a>
                  </>
                )}
                {run.scenarioId && !ownScenario && (
                  <>
                    {' '}
                    · scenario{' '}
                    <a className="underline underline-offset-2 hover:text-accent" href={href('/proforma/studies')} title={run.scenarioId}>
                      {studyTitle ?? 'in All runs'}
                    </a>
                  </>
                )}
                .
              </span>
            </span>
          )
        }
        actions={
          <>
            {report?.flowsheet && (
              <LinkButton variant="primary" to={`/sheet/${report.flowsheet.id}`}>
                <Network size={14} /> Open flowsheet
              </LinkButton>
            )}
            {run?.artifactId && (
              <LinkButton to={`/biorepo/artifacts/${run.artifactId}`}>Open computed result</LinkButton>
            )}
            {train && <LinkButton to={`/pureos/train/${encodeURIComponent(train.id)}`}>Open train in pureOS</LinkButton>}
            <LinkButton to="/proforma/studies">
              <BookOpen size={14} /> All runs
            </LinkButton>
          </>
        }
      />

      {problem && (
        <div className="mb-4">
          <Callout kind="warn">
            <span data-testid="run-problem">{problem}</span>
          </Callout>
        </div>
      )}

      {report && run && (
        <div className="space-y-4">
          {run.status === 'refused' && (
            <Callout kind="warn" title={run.engine === 'biosteam' ? 'The plant rejected these values' : `${toolOf(run.engine)} rejected these values`}>
              <span data-testid="run-refused">{ended(run.refused ?? '')}</span> No results or flowsheet file were saved.
            </Callout>
          )}
          {scenarioRun && run.status === 'done' && !(Array.isArray(run.outputs.values) && run.outputs.values.length > 0) && (
            <Callout kind="warn" title="Price unavailable">
              <span data-testid="run-holds-no-price">
                {typeof art?.output?.baseInfeasible === 'string' && art.output.baseInfeasible
                  ? `The base case could not run: ${baseCaseRefusal(art.output.baseInfeasible)}. `
                  : ''}
                Running the same values again returns this saved run.
              </span>
            </Callout>
          )}
          {report.parameters && <Parameters runId={run.id} data={report.parameters} />}
          <Outputs report={report} />
          <Diagnostics run={run} />
          <Inputs report={report} />
          <PackageTest report={report} />
          {view && <RunResult view={view} priceBasis={priceBasis} />}
          {view && (
            <RunReport
              view={view}
              priceBasis={priceBasis}
              labels={inputLabels(null, flowsheetInfo)}
              unitLabels={inputLabels(null, flowsheetInfo, true)}
              scenarioId={run.scenarioId ?? ''}
              csvName={`run-${run.id}`}
              oneCase={!scenarioRun}
            />
          )}
          <FlowsheetCard report={report} />
          <MakeScenario key={run.id} report={report} />
          <MakeRunbook report={report} />
        </div>
      )}
    </div>
  );
}
