// All runs (/proforma/studies): every run of every engine in the project, newest first, the scenarios made from runs and
// the comparisons, each list as the service has it (studies/).
//
//   runs          a library plant's or a flowsheet's, a Proforma scenario's, a fermOS computation, a train run, each a
//                 link to its page; two or more are compared (POST /api/studies/comparisons);
//   scenarios     a plant, its configuration and the values it sets, each a person's assumption, a model's estimate
//                 with its author, or a bench reading linked to its deposition, and the runs made of it; Run makes one
//                 more (POST /api/studies/scenarios/{id}/run);
//   comparisons   each a link to its page;
//   the export    one zip: study.json, study.md, each run's SFF file and the versions (GET /api/studies/export).
//
// A scenario's values are set on a run's page or by Postdoc.
import { useEffect, useState } from 'react';
import { Download, GitCompare, Network, Play } from 'lucide-react';
import type { EngineInfo, EngineRun, StudyComparison, StudyScenario } from '@/lib/studies';
import { href, navigate } from '@/router';
import { reviewerName, useStore } from '@/store';
import { askName } from '@/lib/askName';
import { stamp } from '@/lib/proforma';
import { StudiesDown, compareRuns, downloadExport, listComparisons, listEngines, listRuns, listScenarios, runReport, runScenario } from '@/lib/studies';
import { usePlantNames } from '@/lib/library';
import { inputLabel, type ParameterSpec } from '@/lib/params';
import { NEW_TRAIN, builderPath } from '@/lib/pureos';
import type { FlowsheetSheet } from '@/lib/sheet';
import { inputName, inputWords, writtenIn } from '@/workspace/inputs';
import { ranOn, runLabel } from '@/workspace/runNames';
import { sheetOf } from '@/workspace/state';
import { Button, Callout, Card, StateBlock, LinkButton, PageHeader } from '@/components/ui';
import { toolOf } from '@/components/JobsTray';
import { ProvenanceBadge } from '@/components/Provenance';
import { ReadingOrigin, readingNote } from '@/components/ReadingOrigin';
import { ORIGIN_WORDS } from '@/screens/ProformaRun';

const problemOf = (e: unknown) => (e instanceof StudiesDown ? `${e.message} ${e.remedy ?? ''}`.trim() : e instanceof Error ? e.message : String(e));

interface Held {
  runs: EngineRun[];
  scenarios: StudyScenario[];
  comparisons: StudyComparison[];
}

/** A comparison's title is at most 200 characters (models.py `ComparisonCreate`). */
const TITLE_CHARS = 200;

/** A Proforma scenario's run kept done whose samples had no price: its outputs.values have none (docs/api/runs.md). */
const holdsNoPrice = (r: EngineRun) =>
  r.tool === 'proforma.run' && r.status === 'done' && !(Array.isArray(r.outputs?.values) && r.outputs.values.length > 0);
/** A run kept done with no price has nothing to compare. */
const comparable = (r: EngineRun) => r.status === 'done' && !holdsNoPrice(r);

/** What a run is listed as, and what a comparison's title calls each of its runs. */
interface Names {
  labelOf: (r: EngineRun) => string;
  /** The runs of one plant and configuration by that once and each by its scenario or its time; others by their plants and scenarios. */
  titleOf: (runs: EngineRun[]) => string;
}

function Runs({ runs, labelOf, titleOf }: { runs: EngineRun[] } & Names) {
  const [chosen, setChosen] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [engine, setEngine] = useState('');
  const engines = [...new Set(runs.map((r) => r.engine))].sort();
  // A run chosen to compare stays in the table whatever the tool.
  const shown = engine ? runs.filter((r) => r.engine === engine || chosen.includes(r.id)) : runs;
  const compare = async () => {
    const by = await askName();
    if (!by) return;
    setBusy(true);
    setProblem(null);
    const title = titleOf(chosen.map((id) => runs.find((r) => r.id === id)!));
    compareRuns({ title: title.length > TITLE_CHARS ? `${title.slice(0, TITLE_CHARS - 1)}…` : title, runIds: chosen, by })
      .then((rep) => navigate(`/proforma/comparisons/${rep.comparison.id}`))
      .catch((e: unknown) => setProblem(problemOf(e)))
      .finally(() => setBusy(false));
  };
  return (
    <Card className="p-4" data-testid="studies-runs">
      <h2 className="text-section-title font-semibold mb-1">Runs</h2>
      {runs.length === 0 ? (
        <StateBlock
          title="No runs yet"
          body={
            <>
              Run a plant in{' '}
              <a className="text-accent hover:underline" href={href('/proforma')}>
                Proforma
              </a>
              . Simulations, forecasts and vessel designs from{' '}
              <a className="text-accent hover:underline" href={href('/fermos/simulate')}>
                fermOS
              </a>{' '}
              and train runs from{' '}
              <a className="text-accent hover:underline" href={href(builderPath(NEW_TRAIN))}>
                pureOS
              </a>{' '}
              are listed here too.
            </>
          }
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3 mb-2">
            {engines.length > 1 && (
              <label className="text-caption text-ink-soft flex items-center gap-1">
                Tool
                <select className="input text-caption" value={engine} onChange={(e) => setEngine(e.target.value)} data-testid="studies-runs-engine">
                  <option value="">All tools</option>
                  {engines.map((name) => (
                    <option key={name} value={name}>
                      {toolOf(name)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {runs.filter(comparable).length >= 2 && (
              <>
                <Button variant="primary" size="sm" disabled={busy || chosen.length < 2} onClick={() => void compare()} data-testid="studies-compare">
                  <GitCompare size={13} /> Compare{chosen.length >= 2 ? ` ${chosen.length}` : ''} runs
                </Button>
                <span className="text-caption text-ink-soft">Select two or more. The first one selected is the baseline.</span>
              </>
            )}
          </div>
          {problem && <p className="text-caption text-signal-warn mb-1">{problem}</p>}
          <div className="overflow-x-auto">
            <table className="w-full text-caption">
              <thead>
                <tr className="border-b border-line text-ink-soft">
                  {['', 'Run', 'Tool', 'Status', 'Provenance', 'By'].map((h) => (
                    <th key={h} className="text-left py-1 pr-2 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id} className="border-b border-line/50 align-top" data-testid="studies-run" data-run={r.id} data-status={r.status} data-engine={r.engine}>
                    <td className="py-1 pr-2 whitespace-nowrap">
                      {comparable(r) && (
                        <input
                          type="checkbox"
                          aria-label={`Compare ${labelOf(r)}`}
                          checked={chosen.includes(r.id)}
                          onChange={(e) => setChosen((c) => (e.target.checked ? [...c, r.id] : c.filter((x) => x !== r.id)))}
                        />
                      )}
                      {chosen.includes(r.id) && <span className="font-num text-ink-soft ml-1">{chosen.indexOf(r.id) + 1}</span>}
                    </td>
                    <td className="py-1 pr-2">
                      <a className="underline underline-offset-2 hover:text-accent" href={href(`/proforma/runs/${r.id}`)}>
                        {labelOf(r)}
                      </a>
                    </td>
                    <td className="py-1 pr-2">{toolOf(r.engine)}</td>
                    <td className="py-1 pr-2" data-testid="studies-run-status">
                      {r.status !== 'done' ? `Rejected: ${r.refused ?? ''}` : holdsNoPrice(r) ? 'Complete, price unavailable' : 'Complete'}
                    </td>
                    <td className="py-1 pr-2">{r.provenance ? <ProvenanceBadge p={r.provenance} compact /> : '—'}</td>
                    <td className="py-1 pr-2">{r.by}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Card>
  );
}

/** A run's parameters and its sheet, which name and write a scenario's inputs as the flowsheet does. */
type Read = { specs: ParameterSpec[]; sheet: FlowsheetSheet | null };

/** Each run's `Read` by the run's id, as it arrives. */
function useRead(runs: EngineRun[]): Record<string, Read> {
  const project = useStore((s) => s.projectId);
  const [read, setRead] = useState<Record<string, Read>>({});
  const asked = runs.map((r) => r.id).join(' ');
  useEffect(() => {
    let live = true;
    for (const run of runs)
      Promise.all([runReport(run.id), project && run.sff ? sheetOf(project, run.sff.recordId).catch(() => null) : null]).then(
        ([report, sheet]) => live && setRead((all) => ({ ...all, [run.id]: { specs: report.parameters?.specs ?? [], sheet } })),
        () => undefined,
      );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project, asked]);
  return read;
}

/** A scenario's input by its name, and its value in the unit the flowsheet writes; both as recorded until the run is read. */
function inputOf({ key, quantity: q }: StudyScenario['values'][number], read: Read | undefined): { name: string; value: string } {
  const spec = read?.specs.find((s) => s.key === key);
  const asKept = `${typeof q.value === 'number' ? Number(q.value.toPrecision(6)) : q.value} ${q.unit}`.trim();
  if (!spec || !read?.sheet) return { name: inputLabel(key, read?.specs), value: asKept };
  return { name: inputName(key, spec.label, read.sheet), value: q.unit === spec.unit ? inputWords(q.value, { ...spec, written: writtenIn(spec, read.sheet) }, 'plant') : asKept };
}

/** Whether a run was made with the versions of its engine's packages installed now: asking for it again returns it. */
const stands = (run: EngineRun, engines: EngineInfo[]) =>
  run.status === 'done' && !Object.entries(engines.find((e) => e.name === run.engine)?.version ?? {}).some(([name, now]) => (run.versions[name] ?? now) !== now);

function Scenarios({ scenarios, runs, engines, labelOf }: { scenarios: StudyScenario[]; runs: EngineRun[]; engines: EngineInfo[]; labelOf: Names['labelOf'] }) {
  const plantNamed = usePlantNames();
  // One run of each plant and configuration names the inputs of every scenario on it.
  const on = (s: StudyScenario) => JSON.stringify([s.plant, s.configuration ?? null]);
  const named = new Map(scenarios.flatMap((s) => runs.filter((r) => r.id === s.runIds[0]).map((r) => [on(s), r] as const)));
  const read = useRead([...named.values()]);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ id: string; words: string } | null>(null);
  const run = async (s: StudyScenario) => {
    const by = await askName();
    if (!by) return;
    setBusy(s.id);
    setProblem(null);
    runScenario(s.id, by)
      .then((rep) => navigate(`/proforma/runs/${rep.run.id}`))
      .catch((e: unknown) => setProblem({ id: s.id, words: problemOf(e) }))
      .finally(() => setBusy(null));
  };
  return (
    <Card className="p-4" data-testid="studies-scenarios">
      <h2 className="text-section-title font-semibold mb-1">Scenarios</h2>
      {scenarios.length === 0 ? (
        <StateBlock
          title="No scenarios made from a run yet"
          body={
            <>
              A scenario is a plant and configuration with changed inputs. Create one on a run&rsquo;s page, or ask
              Postdoc to propose one.
            </>
          }
        />
      ) : (
        <div className="space-y-3">
          {scenarios.map((s) => (
            <section key={s.id} className="border-t border-line/50 pt-2" data-testid="studies-scenario">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="font-medium">{s.title}</div>
                  <div className="text-caption text-ink-soft">
                    {plantNamed(s.plant)}
                    {s.configuration && ` (${s.configuration})`} · created by {s.by}, {stamp(s.at)}
                    {s.note && <> · {s.note}</>}
                  </div>
                </div>
                {!runs.some((r) => s.runIds.includes(r.id) && stands(r, engines)) && (
                  <Button size="sm" disabled={!!busy} onClick={() => void run(s)} data-testid="studies-scenario-run">
                    <Play size={12} /> {busy === s.id ? 'Running…' : s.runIds.length ? 'Run again' : 'Run'}
                  </Button>
                )}
              </div>
              <table className="w-full table-fixed text-caption mt-1">
                <thead>
                  <tr className="border-b border-line text-ink-soft">
                    {[['Input', '26%'], ['Value', '14%'], ['Origin', '28%'], ['By', '14%'], ['Note', undefined]].map(([h, width]) => (
                      <th key={h} className="text-left py-0.5 pr-2 font-medium" style={{ width }}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {s.values.map((v) => {
                    const input = inputOf(v, read[named.get(on(s))?.id ?? '']);
                    return (
                      <tr key={v.key} className="border-b border-line/40 align-top" data-origin={v.quantity.origin?.kind}>
                        <td className="py-0.5 pr-2" title={v.key}>{input.name}</td>
                        <td className="py-0.5 pr-2 font-num" title={`${v.quantity.value} ${v.quantity.unit}`}>{input.value}</td>
                        <td className="py-0.5 pr-2">
                          {v.quantity.origin?.kind === 'measurement' ? <ReadingOrigin origin={v.quantity.origin} /> : (ORIGIN_WORDS[v.quantity.origin?.kind ?? ''] ?? '—')}
                        </td>
                        <td className="py-0.5 pr-2">{v.quantity.origin?.by ?? '—'}</td>
                        <td className="py-0.5 pr-2 text-ink-soft">
                          {v.quantity.origin?.kind === 'measurement' ? readingNote(v.quantity.origin.note) : (v.quantity.origin?.note ?? '')}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="text-caption text-ink-soft mt-1">
                {s.runIds.length === 0 ? (
                  'No runs yet.'
                ) : (
                  <ul aria-label="Runs">
                    {s.runIds.map((id) => {
                      const run = runs.find((x) => x.id === id);
                      return (
                        <li key={id}>
                          <a className="underline underline-offset-2 hover:text-accent" href={href(`/proforma/runs/${id}`)}>
                            {run ? labelOf(run) : 'a run'}
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
              {problem?.id === s.id && <p className="text-caption text-signal-warn mt-1">{problem.words}</p>}
            </section>
          ))}
        </div>
      )}
    </Card>
  );
}

export default function ProformaStudies() {
  const [held, setHeld] = useState<Held | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportProblem, setExportProblem] = useState<string | null>(null);
  // The engines' titles for their configurations: a fermOS configuration is an artifact's id.
  const [engines, setEngines] = useState<EngineInfo[]>([]);
  const proformaScenarios = useStore((s) => s.scenarios);
  usePlantNames();
  const project = useStore((s) => s.projectId);
  useEffect(() => {
    if (!project) return;
    const ctrl = new AbortController();
    listEngines(ctrl.signal).then(setEngines, () => undefined);
    Promise.all([listRuns(ctrl.signal), listScenarios(ctrl.signal), listComparisons(ctrl.signal)])
      .then(([runs, scenarios, comparisons]) => setHeld({ runs, scenarios, comparisons }))
      .catch((e: unknown) => !ctrl.signal.aborted && setProblem(problemOf(e)));
    return () => ctrl.abort();
  }, [project]);

  // A run's scenario is one made from a run, or a Proforma scenario.
  const titles = new Map([...proformaScenarios.map((s) => [s.id, s.name] as const), ...(held?.scenarios ?? []).map((s) => [s.id, s.title] as const)]);
  const titlesOf = (r: EngineRun) => engines.find((e) => e.name === r.engine)?.things?.find((t) => t.id === r.plant)?.configurationTitles;
  const labelOf = (r: EngineRun) =>
    runLabel(r, {
      scenario: titles.get(r.scenarioId ?? ''),
      titles: titlesOf(r),
    });
  const titleOf = (runs: EngineRun[]) => {
    const on = runs.map((r) => ranOn(r, titlesOf(r)));
    const one = on.every((x) => x === on[0]);
    const names = runs.map((r, i) => {
      const scenario = titles.get(r.scenarioId ?? '');
      return one ? (scenario ?? stamp(r.at)) : scenario ? `${on[i]}, ${scenario}` : on[i];
    });
    // Runs of one name are told apart by their times.
    const apart = names.map((n, i) => (n === stamp(runs[i].at) || names.filter((x) => x === n).length === 1 ? n : `${n}, ${stamp(runs[i].at)}`));
    return `${one ? `${on[0]}: ` : ''}${apart.slice(0, -1).join('; ')} and ${apart[apart.length - 1]}`;
  };

  const exportAll = () => {
    setExporting(true);
    setExportProblem(null);
    downloadExport(reviewerName() ?? '')
      .catch((e: unknown) => setExportProblem(problemOf(e)))
      .finally(() => setExporting(false));
  };

  return (
    <div data-testid="proforma-studies">
      <PageHeader
        title="All runs"
        subtitle="Every run in this project, with comparisons."
        actions={
          <>
            {project && (
              <Button onClick={exportAll} disabled={exporting} data-testid="studies-export">
                <Download size={14} /> {exporting ? 'Exporting…' : 'Export all runs (.zip)'}
              </Button>
            )}
            <LinkButton to="/flowsheets">
              <Network size={14} /> Flowsheet files
            </LinkButton>
          </>
        }
      />
      {exportProblem && (
        <div className="mb-4">
          <Callout kind="warn">{exportProblem}</Callout>
        </div>
      )}
      {problem && (
        <div className="mb-4">
          <Callout kind="warn">
            <span data-testid="studies-problem">{problem}</span>
          </Callout>
        </div>
      )}
      {held && (
        <div className="space-y-4">
          <Runs runs={held.runs} labelOf={labelOf} titleOf={titleOf} />
          <Scenarios scenarios={held.scenarios} runs={held.runs} engines={engines} labelOf={labelOf} />
          <Card className="p-4" data-testid="studies-comparisons">
            <h2 className="text-section-title font-semibold mb-1">Comparisons</h2>
            {held.comparisons.length === 0 ? (
              <p className="text-body text-ink-soft">No comparisons yet. Select two or more runs above to compare them.</p>
            ) : (
              <ul className="space-y-1 text-body">
                {held.comparisons.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-2" data-testid="studies-comparison">
                    <a className="underline underline-offset-2 hover:text-accent" href={href(`/proforma/comparisons/${c.id}`)}>
                      {c.title}
                    </a>
                    <ProvenanceBadge p={c.provenance} compact />
                    <span className="text-caption text-ink-soft">
                      {c.runIds.length} runs · {c.by || 'name not recorded'}, {stamp(c.at)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
