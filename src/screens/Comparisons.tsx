// Comparisons (/proforma/studies/comparisons): the project's comparisons, newest first, each with one row per run in the
// order compared, the first the baseline. Inputs, prices and changes are the `study.comparison` artifact's
// (lib/comparisons.ts), and a sampled run's percentiles its own record's (lib/ranges.ts). Locked predictions and what
// was measured are the prediction ledger's (engine/ledger.ts).
import { useEffect, useState } from 'react';
import { useStore } from '@/store';
import { href, navigate, useRoute } from '@/router';
import { ledgerRows } from '@/engine/ledger';
import { kindOf } from '@/engine/reconcile';
import { ArtifactsDown, listArtifacts } from '@/lib/artifacts';
import { comparisonRows, pct, type EndedValue } from '@/lib/comparisons';
import { usePlantNames } from '@/lib/library';
import { stamp } from '@/lib/proforma';
import { storedRanges, type RangeGroup, type RangeLine } from '@/lib/ranges';
import {
  StudiesDown,
  listComparisons,
  listEngines,
  listRuns,
  listScenarios,
  outputName,
  type Artifact,
  type EngineInfo,
  type EngineRun,
  type Prediction,
  type StudyComparison,
  type StudyScenario,
} from '@/lib/studies';
import { fmt } from '@/engine/units';
import { show, span, words } from '@/workspace/format';
import { inputShown } from '@/workspace/inputs';
import { comparedName } from '@/workspace/runNames';
import { Button, Card, LinkButton, PageHeader, StateBlock } from '@/components/ui';
import { OwnerTabs } from '@/components/OwnerTabs';
import { ProvenanceBadge } from '@/components/Provenance';
import { depositionPath } from '@/components/ReadingOrigin';
import { STUDIES_TABS } from '@/data/tabs';
import { NamesUnread, useInputNames } from '@/screens/ProformaStudies';
import { RecheckUnread, SourceChanged } from '@/screens/ResultsToRecheck';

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

/** `lacking`: the run's parameters have no such input. */
function inputAt(key: string, x: EndedValue, lacking: boolean): string {
  // A run with no such input has no origin for it (`NO_VALUE`, studies/comparisons.py). Among plant runs alone it has a
  // library default of nothing.
  if (x.origin == null || (x.value == null && lacking)) return 'no such input';
  const at = (v: EndedValue['value']) => inputShown(v, { key, unit: x.unit ?? '' }, 'plant');
  return x.low == null || x.high == null ? words(at(x.value)) : `${words(at(x.value))} (${span(at(x.low), at(x.high))})`;
}

function predictedWords(p: Prediction): string {
  const at = (v: number) => words(show(v, p.unit));
  if (kindOf(p) === 'interval' && p.interval) return `${at(p.interval.low)} to ${at(p.interval.high)}`;
  return kindOf(p) === 'bound' ? `at most ${at(p.value)}` : at(p.value);
}

/** A run's stored price percentiles, with the unit and basis they are stated in. */
type Percentiles = RangeLine & Pick<RangeGroup, 'unit' | 'basis'>;

function Comparison({ comparison, artifact, ledger, runs, nameOf, names }: {
  comparison: StudyComparison;
  artifact: Artifact | undefined;
  ledger: ReturnType<typeof ledgerRows>;
  runs: EngineRun[];
  nameOf: (runId: string) => string;
  names: ReturnType<typeof useInputNames>;
}) {
  const page = `/proforma/comparisons/${comparison.id}`;
  const percentiles = new Map<string, Percentiles>(
    storedRanges(runs)
      .filter((g) => g.quantity === 'price')
      .flatMap((g) => g.lines.map((l) => [l.runId, { ...l, unit: g.unit, basis: g.basis }] as const)),
  );
  return (
    <Card className="p-4" data-testid="comparisons-card" data-comparison={comparison.id}>
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <h2 className="min-w-0 text-section-title font-semibold [overflow-wrap:anywhere]">
          <a className={link} href={href(page)}>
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
          <table className="w-full table-fixed min-w-[56rem] text-caption [overflow-wrap:anywhere]">
            <thead>
              <tr className="border-b border-line text-ink-soft">
                {[
                  ['Run', '19%'],
                  ['Inputs set against the baseline', '29%'],
                  ['Price', '18%'],
                  ['Change from the baseline', '10%'],
                  ['Locked predictions', '24%'],
                ].map(([h, width]) => (
                  <th key={h} className="text-left align-bottom py-1 pr-3 font-medium" style={{ width }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {comparisonRows(artifact.output, ledger).map(({ artifactId, baseline, changed, price, predictions }, i, rows) => {
                const run = runs.find((r) => r.id === artifactId);
                const range = percentiles.get(artifactId);
                // A run held at one case stores percentiles too; its two ends print alike.
                const sampled = range && fmt(range.low) !== fmt(range.high);
                const said = (key: string, x: EndedValue, id: string) => inputAt(key, x, names.lacks(key, id));
                const ids = [artifactId, ...rows.map((r) => r.artifactId)];
                return (
                  <tr key={artifactId} className="border-b border-line/50 align-top" data-testid="comparisons-run" data-run={artifactId}>
                    <td className="py-1 pr-3">
                      <a className={link} href={href(`/proforma/runs/${artifactId}`)}>
                        {nameOf(artifactId)}
                      </a>
                      {baseline && <div className="text-ink-soft">Baseline</div>}
                      {run && (
                        <div>
                          <SourceChanged runId={run.id} at={run.at} />
                        </div>
                      )}
                    </td>
                    <td className="py-1 pr-3">
                      {!baseline && changed.length === 0 && 'No set input differs from the baseline'}
                      {changed.slice(0, INPUTS_SHOWN).map((v) => (
                        <div key={v.key}>
                          {names.name(v.key, ids)}: <span className="font-num">{said(v.key, v.values[i], artifactId)}</span>, baseline{' '}
                          <span className="font-num">{said(v.key, v.values[0], rows[0].artifactId)}</span>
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
                    <td className="py-1 pr-3">
                      <span className="font-num">{typeof price?.value === 'number' ? words(show(price.value, price.unit ?? '')) : 'No price'}</span>
                      {sampled && (
                        <>
                          , base case
                          <div className="text-ink-soft">
                            5th to 95th percentile <span className="font-num">{span(show(range.low, range.unit), show(range.high, range.unit))}</span>
                          </div>
                        </>
                      )}
                      {range?.basis && <div className="text-ink-soft">per {range.basis}</div>}
                    </td>
                    <td className="py-1 pr-3 font-num">{!baseline && (price?.change == null ? 'Not available' : pct(price.change))}</td>
                    <td className="py-1">
                      {predictions.length === 0 && 'None locked'}
                      {predictions.map(({ runbookId, prediction, observed, held }) => (
                        <div key={`${runbookId}:${prediction.id}`}>
                          {outputName(prediction.label)}: <span className="font-num">{predictedWords(prediction)}</span>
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
                );
              })}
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
  // The runs' names read these, so the page is drawn again when they arrive.
  useStore((s) => s.scenarios);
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

  const compared = new Set(held?.comparisons.flatMap((c) => c.runIds));
  const names = useInputNames((held?.runs ?? []).filter((r) => compared.has(r.id)));
  const nameOf = (runId: string) => {
    const run = held?.runs.find((r) => r.id === runId);
    if (!held || !run) return 'Run';
    return comparedName(
      run,
      { runs: held.runs, scenarios: held.scenarios, records: null, sheet: null, report: null, units: 'plant' },
      (key) => names.name(key, [run.id]),
      engines.find((e) => e.name === run.engine)?.things?.find((t) => t.id === run.plant)?.configurationTitles,
    );
  };
  const ledger = ledgerRows(runbooks, depositions);

  return (
    <div data-testid="comparisons">
      <PageHeader title="Comparisons" subtitle="Runs set side by side, with the predictions made from each." />
      <OwnerTabs tabs={STUDIES_TABS} />
      <RecheckUnread />
      <NamesUnread names={names} />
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
            <Comparison key={c.id} comparison={c} artifact={held.artifacts.get(c.artifactId)} ledger={ledger} runs={held.runs} nameOf={nameOf} names={names} />
          ))}
        </div>
      )}
    </div>
  );
}
