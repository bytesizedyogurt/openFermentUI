// Comparisons (/proforma/studies/comparisons): the project's comparisons, newest first, each with one row per run in the
// order compared, the first the baseline. Inputs, prices and changes are the `study.comparison` artifact's
// (lib/comparisons.ts). Locked predictions and what was measured are the prediction ledger's (engine/ledger.ts).
import { useEffect, useState } from 'react';
import { useStore } from '@/store';
import { href, navigate, useRoute } from '@/router';
import { ledgerRows } from '@/engine/ledger';
import { kindOf } from '@/engine/reconcile';
import { ArtifactsDown, listArtifacts } from '@/lib/artifacts';
import { comparisonRows, pct, type ComparedValue } from '@/lib/comparisons';
import { usePlantNames } from '@/lib/library';
import { inputLabel } from '@/lib/params';
import { stamp } from '@/lib/proforma';
import {
  StudiesDown,
  listComparisons,
  listEngines,
  listRuns,
  listScenarios,
  type Artifact,
  type EngineInfo,
  type EngineRun,
  type Prediction,
  type StudyComparison,
  type StudyScenario,
} from '@/lib/studies';
import { show, words } from '@/workspace/format';
import { inputWords } from '@/workspace/inputs';
import { runLabel } from '@/workspace/runNames';
import { Button, Card, LinkButton, PageHeader, StateBlock } from '@/components/ui';
import { OwnerTabs } from '@/components/OwnerTabs';
import { ProvenanceBadge } from '@/components/Provenance';
import { depositionPath } from '@/components/ReadingOrigin';
import { STUDIES_TABS } from '@/data/tabs';

const ADDRESS = '/proforma/studies/comparisons';
/** The differing inputs a row lists before it links to the comparison's page for the rest. */
const INPUTS_SHOWN = 4;

const problemOf = (e: unknown) =>
  e instanceof StudiesDown || e instanceof ArtifactsDown ? `${e.message} ${e.remedy}` : e instanceof Error ? e.message : String(e);

interface Held {
  comparisons: StudyComparison[];
  runs: EngineRun[];
  scenarios: StudyScenario[];
  /** By id, which is the comparison's own. */
  artifacts: Map<string, Artifact>;
}

const link = 'underline underline-offset-2 hover:text-accent';

function inputAt(key: string, x: ComparedValue['values'][number]): string {
  // A run with no such input has no origin for it (`NO_VALUE`, studies/comparisons.py).
  return x.origin == null ? 'no such input' : inputWords(x.value, { key, unit: x.unit ?? '' }, 'plant');
}

function predictedWords(p: Prediction): string {
  const at = (v: number) => words(show(v, p.unit));
  if (kindOf(p) === 'interval' && p.interval) return `${at(p.interval.low)} to ${at(p.interval.high)}`;
  return kindOf(p) === 'bound' ? `at most ${at(p.value)}` : at(p.value);
}

function Comparison({ comparison, artifact, ledger, nameOf }: {
  comparison: StudyComparison;
  artifact: Artifact | undefined;
  ledger: ReturnType<typeof ledgerRows>;
  nameOf: (runId: string) => string;
}) {
  const page = `/proforma/comparisons/${comparison.id}`;
  return (
    <Card className="p-4" data-testid="comparisons-card" data-comparison={comparison.id}>
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <h2 className="text-section-title font-semibold">
          <a className="hover:text-accent" href={href(page)}>
            {comparison.title}
          </a>
        </h2>
        <ProvenanceBadge p={comparison.provenance} compact />
        <span className="text-caption text-ink-soft">
          {comparison.by || 'name not recorded'}, {stamp(comparison.at)}
        </span>
      </div>
      {!artifact ? (
        <p className="text-body text-ink-soft">The result of this comparison could not be read.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full table-fixed min-w-[56rem] text-caption">
            <thead>
              <tr className="border-b border-line text-ink-soft">
                {[
                  ['Run', '20%'],
                  ['Inputs set against the baseline', '30%'],
                  ['Price', '10%'],
                  ['Change from the baseline', '12%'],
                  ['Locked predictions', '28%'],
                ].map(([h, width]) => (
                  <th key={h} className="text-left align-bottom py-1 pr-3 font-medium" style={{ width }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {comparisonRows(artifact.output, ledger).map(({ artifactId, baseline, changed, price, predictions }, i) => (
                <tr key={artifactId} className="border-b border-line/50 align-top" data-testid="comparisons-run" data-run={artifactId}>
                  <td className="py-1 pr-3">
                    <a className={link} href={href(`/proforma/runs/${artifactId}`)}>
                      {nameOf(artifactId)}
                    </a>
                    {baseline && <div className="text-ink-soft">Baseline</div>}
                  </td>
                  <td className="py-1 pr-3">
                    {!baseline && changed.length === 0 && 'No set input differs from the baseline'}
                    {changed.slice(0, INPUTS_SHOWN).map((v) => (
                      <div key={v.key}>
                        {inputLabel(v.key)}: <span className="font-num">{inputAt(v.key, v.values[i])}</span>, baseline{' '}
                        <span className="font-num">{inputAt(v.key, v.values[0])}</span>
                      </div>
                    ))}
                    {changed.length > INPUTS_SHOWN && (
                      <a
                        className={link}
                        href={href(page)}
                        aria-label={`${changed.length - INPUTS_SHOWN} more input${changed.length - INPUTS_SHOWN === 1 ? '' : 's'}, ${comparison.title}, ${nameOf(artifactId)}`}
                      >
                        {changed.length - INPUTS_SHOWN} more
                      </a>
                    )}
                  </td>
                  <td className="py-1 pr-3 font-num">
                    {typeof price?.value === 'number' ? words(show(price.value, price.unit ?? '')) : 'No price'}
                  </td>
                  <td className="py-1 pr-3 font-num">{!baseline && (price?.change == null ? 'Not available' : pct(price.change))}</td>
                  <td className="py-1">
                    {predictions.length === 0 && 'None locked'}
                    {predictions.map(({ runbookId, prediction, observed, held }) => (
                      <div key={`${runbookId}:${prediction.id}`}>
                        {prediction.label}: <span className="font-num">{predictedWords(prediction)}</span>
                        {observed ? (
                          <>
                            {' · observed '}
                            <a className={`${link} font-num`} href={href(depositionPath(observed.depositionId))}>
                              {words(show(observed.value, observed.unit))}
                            </a>
                            {` · ${held ? 'Met' : 'Missed'}`}
                          </>
                        ) : (
                          ' · Not measured yet'
                        )}
                      </div>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

export default function Comparisons() {
  const [held, setHeld] = useState<Held | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  // The engines' titles for their configurations: a fermOS configuration is an artifact's id.
  const [engines, setEngines] = useState<EngineInfo[]>([]);
  const project = useStore((s) => s.projectId);
  // The app says that no project is open (`NoProject`); there is nothing to load then.
  const none = useStore((s) => !s.projectId && s.projects !== null);
  const runbooks = useStore((s) => s.runbooks);
  const depositions = useStore((s) => s.depositions);
  const proformaScenarios = useStore((s) => s.scenarios);
  usePlantNames();
  const { path } = useRoute();

  // `/proforma/comparisons` with no id shows this page too, and the strip marks its tab by this address.
  useEffect(() => {
    if (path !== ADDRESS) navigate(ADDRESS, { replace: true });
  }, [path]);

  useEffect(() => {
    setHeld(null);
    setProblem(null);
    if (!project) return;
    const ctrl = new AbortController();
    listEngines(ctrl.signal).then(setEngines, () => undefined);
    Promise.all([listComparisons(ctrl.signal), listRuns(ctrl.signal), listScenarios(ctrl.signal), listArtifacts(ctrl.signal, ['study.comparison'])])
      .then(([comparisons, runs, scenarios, artifacts]) => setHeld({ comparisons, runs, scenarios, artifacts: new Map(artifacts.map((a) => [a.id, a])) }))
      .catch((e: unknown) => !ctrl.signal.aborted && setProblem(problemOf(e)));
    return () => ctrl.abort();
  }, [project, attempt]);

  const titles = new Map([...proformaScenarios.map((s) => [s.id, s.name] as const), ...(held?.scenarios ?? []).map((s) => [s.id, s.title] as const)]);
  const nameOf = (runId: string) => {
    const run = held?.runs.find((r) => r.id === runId);
    if (!run) return 'Run';
    return runLabel(run, {
      scenario: titles.get(run.scenarioId ?? ''),
      titles: engines.find((e) => e.name === run.engine)?.things?.find((t) => t.id === run.plant)?.configurationTitles,
    });
  };
  const ledger = ledgerRows(runbooks, depositions);

  return (
    <div data-testid="comparisons">
      <PageHeader title="Comparisons" subtitle="Runs set side by side, with the predictions made from each." />
      <OwnerTabs tabs={STUDIES_TABS} />
      {none ? null : problem ? (
        <StateBlock state="failed" title="The comparisons did not load." body={problem} action={<Button onClick={() => setAttempt((n) => n + 1)}>Try again</Button>} />
      ) : !held ? (
        <StateBlock state="loading" title="Loading the comparisons." />
      ) : held.comparisons.length === 0 ? (
        <StateBlock
          title="No comparisons yet"
          body="In All runs, select two or more runs, then choose Compare runs."
          action={<LinkButton to="/proforma/studies">All runs</LinkButton>}
        />
      ) : (
        <div className="space-y-4">
          {held.comparisons.map((c) => (
            <Comparison key={c.id} comparison={c} artifact={held.artifacts.get(c.artifactId)} ledger={ledger} nameOf={nameOf} />
          ))}
        </div>
      )}
    </div>
  );
}
