// All runs (/proforma/studies): every run of every engine in the project, newest first, and the scenarios made from runs,
// each list as the service has it (studies/).
//
//   runs          a library plant's or a flowsheet's, a Proforma scenario's, a fermOS computation, a train run, each a
//                 link to its page; two or more are compared (POST /api/studies/comparisons);
//   scenarios     a plant, its configuration and the values it sets, each a person's assumption, a model's estimate
//                 with its author, or a bench reading linked to its deposition, and the runs made of it; Run makes one
//                 more (POST /api/studies/scenarios/{id}/run);
//   the export    one zip: study.json, study.md, each run's SFF file and the versions (GET /api/studies/export).
//
// A scenario's values are set on a run's page or by Postdoc.
import { useEffect, useState } from 'react';
import { Download, GitCompare, Network, Play } from 'lucide-react';
import type { EngineInfo, EngineRun, StudyScenario } from '@/lib/studies';
import { href, navigate } from '@/router';
import { useStore } from '@/store';
import { askName } from '@/lib/askName';
import { RUN_TOOL, proformaShelf, stamp, type FlowsheetInfo } from '@/lib/proforma';
import { StudiesDown, compareRuns, downloadExport, listEngines, listRuns, listScenarios, runReport, runScenario } from '@/lib/studies';
import { usePlantNames } from '@/lib/library';
import { inputLabel, type ParameterSpec } from '@/lib/params';
import { NEW_TRAIN, builderPath } from '@/lib/pureos';
import type { FlowsheetSheet } from '@/lib/sheet';
import { prettyUnit } from '@/workspace/format';
import { inputName, inputWords, writtenIn } from '@/workspace/inputs';
import { ranOn, runLabel } from '@/workspace/runNames';
import { sheetOf } from '@/workspace/state';
import { Button, Callout, Card, StateBlock, LinkButton, PageHeader } from '@/components/ui';
import { toolOf } from '@/components/JobsTray';
import { ProvenanceBadge } from '@/components/Provenance';
import { ReadingOrigin, readingNote } from '@/components/ReadingOrigin';
import { ORIGIN_WORDS } from '@/screens/ProformaRun';
import { inputLabels } from '@/screens/ProformaBiosteam';
import { OwnerTabs } from '@/components/OwnerTabs';
import { STUDIES_TABS } from '@/data/tabs';
import { RecheckUnread, SourceChanged } from '@/screens/ResultsToRecheck';

const problemOf = (e: unknown) => (e instanceof StudiesDown ? `${e.message} ${e.remedy ?? ''}`.trim() : e instanceof Error ? e.message : String(e));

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
          {/* The row stays at the top of the page's scroll, so Compare is in reach from any row of a long list. */}
          <div className="sticky top-0 z-10 -mx-4 px-4 py-2 bg-surface-1 flex flex-wrap items-center gap-3">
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
            {problem && <p className="w-full text-caption text-signal-warn">{problem}</p>}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-caption">
              <thead>
                <tr className="border-b border-line text-ink-soft">
                  {['', 'Run', 'Tool', 'Status', 'Provenance', 'By'].map((h) => (
                    <th key={h} className="text-left py-1 pr-2 font-medium" style={{ width: h === 'Run' ? '55%' : undefined }}>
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
                    <td className="py-1 pr-2 [overflow-wrap:anywhere]">
                      <a className="underline underline-offset-2 hover:text-accent" href={href(`/proforma/runs/${r.id}`)}>
                        {labelOf(r)}
                      </a>
                      <div>
                        <SourceChanged runId={r.id} at={r.at} />
                      </div>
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

/** Each run's `Read` by the run's id, as it arrives; `failed` once one did not. */
function useRead(runs: EngineRun[], attempt = 0): { read: Record<string, Read>; failed: boolean } {
  const project = useStore((s) => s.projectId);
  const [read, setRead] = useState<Record<string, Read>>({});
  const [failed, setFailed] = useState(false);
  const asked = runs.map((r) => r.id).join(' ');
  useEffect(() => {
    let live = true;
    setFailed(false);
    for (const run of runs)
      Promise.all([runReport(run.id), project && run.sff ? sheetOf(project, run.sff.recordId).catch(() => null) : null]).then(
        ([report, sheet]) => live && setRead((all) => ({ ...all, [run.id]: { specs: report.parameters?.specs ?? [], sheet } })),
        () => live && setFailed(true),
      );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project, asked, attempt]);
  return { read, failed };
}

/**
 * Each input's name as its run's page writes it, by the key a comparison gives it: a plant run's from its parameters and
 * sheet, a Proforma run's from its flowsheet. `ids` are the runs to look in.
 */
export function useInputNames(runs: EngineRun[]) {
  const [attempt, setAttempt] = useState(0);
  // One run of each plant and configuration names the inputs of them all.
  const on = (r: EngineRun) => JSON.stringify([r.tool, r.plant, r.configuration ?? null]);
  const one = new Map(runs.map((r) => [on(r), r]));
  const { read, failed } = useRead([...one.values()].filter((r) => r.tool !== RUN_TOOL), attempt);
  const scenarioRuns = runs.some((r) => r.tool === RUN_TOOL);
  const [shelf, setShelf] = useState<FlowsheetInfo[]>([]);
  const [noShelf, setNoShelf] = useState(false);
  useEffect(() => {
    if (!scenarioRuns) return;
    const ctrl = new AbortController();
    setNoShelf(false);
    proformaShelf(ctrl.signal).then(setShelf, () => !ctrl.signal.aborted && setNoShelf(true));
    return () => ctrl.abort();
  }, [scenarioRuns, attempt]);
  const at = (id: string) => {
    const run = runs.find((r) => r.id === id);
    return run && { run, read: read[one.get(on(run))!.id] };
  };
  return {
    name(key: string, ids: string[]): string {
      // A scenario's range end that stands without its value keeps its word after the input's name.
      const [, bare, end = ''] = /^(.*?)( low| high)?$/.exec(key)!;
      for (const id of ids) {
        const found = at(id);
        if (!found) continue;
        const spec = found.read?.specs.find((s) => s.key === bare);
        if (spec) return `${found.read.sheet ? inputName(bare, spec.label, found.read.sheet) : spec.label}${end}`;
        const label = found.run.tool === RUN_TOOL ? inputLabels(null, shelf.find((f) => f.id === found.run.plant) ?? null)[bare] : undefined;
        if (label) return `${label}${end}`;
      }
      return inputLabel(key);
    },
    /** Whether the run's parameters are read and have no such input. */
    lacks(key: string, id: string): boolean {
      const specs = at(id)?.read?.specs ?? [];
      return specs.length > 0 && !specs.some((s) => s.key === key);
    },
    failed: failed || noShelf,
    retry: () => setAttempt((n) => n + 1),
  };
}

export function NamesUnread({ names }: { names: ReturnType<typeof useInputNames> }) {
  if (!names.failed) return null;
  return (
    <div className="mb-4">
      <Callout kind="warn">
        Some input names did not load, so those inputs are listed by key.{' '}
        <Button size="sm" onClick={names.retry}>
          Try again
        </Button>
      </Callout>
    </div>
  );
}

/** A scenario's input by its name, and its value in the unit the flowsheet writes; both as recorded until the run is read. */
function inputOf({ key, quantity: q }: StudyScenario['values'][number], read: Read | undefined): { name: string; value: string } {
  const spec = read?.specs.find((s) => s.key === key);
  const asKept = `${typeof q.value === 'number' ? Number(q.value.toPrecision(6)) : q.value} ${prettyUnit(q.unit)}`.trim();
  if (!spec || !read?.sheet) return { name: inputLabel(key, read?.specs), value: asKept };
  return { name: inputName(key, spec.label, read.sheet), value: q.unit === spec.unit ? inputWords(q.value, { ...spec, written: writtenIn(spec, read.sheet) }, 'plant') : asKept };
}

/** Whether a run was made with the versions of its engine's packages installed now: asking for it again returns it. */
const stands = (run: EngineRun, engines: EngineInfo[]) =>
  run.status === 'done' && !Object.entries(engines.find((e) => e.name === run.engine)?.version ?? {}).some(([name, now]) => (run.versions[name] ?? now) !== now);

function Scenarios({ scenarios, unread, retry, runs, engines, labelOf }: {
  /** Null while they are unread. */
  scenarios: StudyScenario[] | null;
  /** The service's message where they did not load. */
  unread: string | null;
  retry: () => void;
  runs: EngineRun[];
  engines: EngineInfo[];
  labelOf: Names['labelOf'];
}) {
  const plantNamed = usePlantNames();
  // One run of each plant and configuration names the inputs of every scenario on it.
  const on = (s: StudyScenario) => JSON.stringify([s.plant, s.configuration ?? null]);
  const named = new Map((scenarios ?? []).flatMap((s) => runs.filter((r) => r.id === s.runIds[0]).map((r) => [on(s), r] as const)));
  const { read } = useRead([...named.values()]);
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
      {unread ? (
        <StateBlock state="failed" title="The scenarios did not load." body={unread} action={<Button onClick={retry}>Try again</Button>} />
      ) : !scenarios ? (
        <StateBlock state="loading" title="Loading the scenarios." />
      ) : scenarios.length === 0 ? (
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
                <div className="[overflow-wrap:anywhere]">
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
  // The runs and the scenarios are read apart, so one that does not load leaves the other on the page.
  const [runs, setRuns] = useState<EngineRun[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [scenarios, setScenarios] = useState<StudyScenario[] | null>(null);
  const [unread, setUnread] = useState<string | null>(null);
  const [again, setAgain] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportProblem, setExportProblem] = useState<string | null>(null);
  // The engines' titles for their configurations: a fermOS configuration is an artifact's id.
  const [engines, setEngines] = useState<EngineInfo[]>([]);
  const proformaScenarios = useStore((s) => s.scenarios);
  usePlantNames();
  const project = useStore((s) => s.projectId);
  // The app says that no project is open (`NoProject`); there is nothing to load then.
  const none = useStore((s) => !s.projectId && s.projects !== null);
  useEffect(() => {
    setRuns(null);
    setProblem(null);
    if (!project) return;
    const ctrl = new AbortController();
    listEngines(ctrl.signal).then(setEngines, () => undefined);
    listRuns(ctrl.signal).then(setRuns, (e: unknown) => !ctrl.signal.aborted && setProblem(problemOf(e)));
    return () => ctrl.abort();
  }, [project, attempt]);
  useEffect(() => {
    setScenarios(null);
    setUnread(null);
    if (!project) return;
    const ctrl = new AbortController();
    listScenarios(ctrl.signal).then(setScenarios, (e: unknown) => !ctrl.signal.aborted && setUnread(problemOf(e)));
    return () => ctrl.abort();
  }, [project, again]);

  // A run's scenario is one made from a run, or a Proforma scenario.
  const titles = new Map([...proformaScenarios.map((s) => [s.id, s.name] as const), ...(scenarios ?? []).map((s) => [s.id, s.title] as const)]);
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

  const exportAll = async () => {
    const by = await askName();
    if (!by) return;
    setExporting(true);
    setExportProblem(null);
    downloadExport(by)
      .catch((e: unknown) => setExportProblem(problemOf(e)))
      .finally(() => setExporting(false));
  };

  return (
    <div data-testid="proforma-studies">
      <PageHeader
        title="All runs"
        subtitle="Every run in this project."
        actions={
          <>
            {project && (
              <Button onClick={() => void exportAll()} disabled={exporting || !runs?.length} data-testid="studies-export">
                <Download size={14} /> {exporting ? 'Exporting…' : 'Export all runs (.zip)'}
              </Button>
            )}
            <LinkButton to="/flowsheets">
              <Network size={14} /> Flowsheet files
            </LinkButton>
          </>
        }
      />
      <OwnerTabs tabs={STUDIES_TABS} />
      {exportProblem && (
        <div className="mb-4">
          <Callout kind="warn">The runs were not exported. {exportProblem}</Callout>
        </div>
      )}
      <RecheckUnread />
      {none ? null : problem ? (
        <StateBlock state="failed" title="The runs did not load." body={problem} action={<Button onClick={() => setAttempt((n) => n + 1)}>Try again</Button>} />
      ) : !runs ? (
        <StateBlock state="loading" title="Loading the runs." />
      ) : (
        <div className="space-y-4">
          <Runs runs={runs} labelOf={labelOf} titleOf={titleOf} />
          <Scenarios scenarios={scenarios} unread={unread} retry={() => setAgain((n) => n + 1)} runs={runs} engines={engines} labelOf={labelOf} />
        </div>
      )}
    </div>
  );
}
