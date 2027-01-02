// Result ranges (/proforma/studies/ranges): the ranges the project's runs have stored (lib/ranges.ts), one interval
// plot for each quantity, unit and basis. Under the plots, the chosen Proforma run's inputs in the stored order of their
// rank correlation with the price (`output.sensitivity`). `?run=` names the chosen run.
import { useEffect, useRef, useState } from 'react';
import { useStore } from '@/store';
import { navigate, useRoute } from '@/router';
import { usePlantNames } from '@/lib/library';
import { RUN_TOOL, proformaShelf, runViewOfArtifact, type FlowsheetInfo, type RunView } from '@/lib/proforma';
import { sampledRanges, storedRanges } from '@/lib/ranges';
import { StudiesDown, listEngines, listRuns, runReport, type EngineInfo, type EngineRun } from '@/lib/studies';
import { fmt } from '@/engine/units';
import { span, words } from '@/workspace/format';
import { inputShown } from '@/workspace/inputs';
import { runLabel } from '@/workspace/runNames';
import { Button, Callout, Card, LinkButton, PageHeader, StateBlock } from '@/components/ui';
import { CitationChip } from '@/components/Chip';
import { OwnerTabs } from '@/components/OwnerTabs';
import { IntervalPlot } from '@/components/figures';
import { BasisSourceWords, SOURCE_WORDS } from '@/components/figures/FigureFrame';
import { inputLabels } from '@/screens/ProformaBiosteam';
import { RecheckUnread, SourceChanged } from '@/screens/ResultsToRecheck';
import { STUDIES_TABS } from '@/data/tabs';

const ADDRESS = '/proforma/studies/ranges';
/** The mark on the highest-ranked row whose value somebody supplied, by its source's kind. */
const HIGHEST: Record<string, string> = { assumption: 'Highest-ranked assumption', 'model-estimate': 'Highest-ranked estimate' };

const problemOf = (e: unknown) => (e instanceof StudiesDown ? `${e.message} ${e.remedy}` : e instanceof Error ? e.message : String(e));

function Words({ children }: { children: string }) {
  return <p className="text-body text-ink-soft">{children}</p>;
}

function Ranked({ view, flowsheet }: { view: RunView; flowsheet: FlowsheetInfo | null }) {
  const ranges = sampledRanges(view.basis.inputs);
  // A run also stores no correlation when fewer than three of its samples solved.
  if (view.sensitivity.length === 0)
    return <Words>{Object.keys(ranges).length === 0 ? 'Every input of this run is held at one value.' : 'This run stores no rank correlation for its inputs.'}</Words>;
  const labels = inputLabels(null, flowsheet);
  const marked = view.sensitivity.findIndex((s) => s.sourceKind in HIGHEST);
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full table-fixed min-w-[48rem] text-caption">
          <thead>
            <tr className="border-b border-line text-ink-soft">
              {[
                ['Input', '30%'],
                ['Low to high sampled', '22%'],
                ['Rank correlation', '13%'],
                ['Rests on', '35%'],
              ].map(([h, width]) => (
                <th key={h} className="text-left py-1 pr-3 font-medium" style={{ width }}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {view.sensitivity.map(({ key, rho, sourceKind }, i) => {
              const range = ranges[key];
              const at = (value: number) => inputShown(value, { key, unit: range.unit }, 'plant');
              return (
                <tr key={key} className="border-b border-line/50 align-top" data-testid="result-ranges-input" data-key={key}>
                  <td className="py-1 pr-3">
                    {labels[key] ?? key}
                    {i === marked && <div className="font-medium text-signal-warn">{HIGHEST[sourceKind]}</div>}
                  </td>
                  <td className="py-1 pr-3 font-num">{range ? span(at(range.low), at(range.high)) : 'Not recorded'}</td>
                  <td className="py-1 pr-3 font-num">
                    {rho > 0 && '+'}
                    {fmt(rho)}
                  </td>
                  <td className="py-1">
                    {!range ? (
                      (SOURCE_WORDS[sourceKind] ?? sourceKind)
                    ) : range.records.length > 1 ? (
                      // Each record beside the value the run used, which a later correction does not change.
                      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        {SOURCE_WORDS.record}
                        {range.records.map(({ id, value }) => (
                          <span key={id} className="inline-flex items-center gap-1">
                            <span className="font-num">{words(at(value))}</span>
                            <CitationChip recordId={id} />
                          </span>
                        ))}
                      </span>
                    ) : (
                      <>
                        {range.source.kind === 'record' && `${SOURCE_WORDS.record} `}
                        <BasisSourceWords source={range.source} />
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-caption text-ink-soft">Rank correlation orders the inputs of this run. It is computed over the sampled ranges shown.</p>
    </>
  );
}

/** A Proforma run's ranked inputs, read from its artifact. `onRead` is called once they are on the page. */
function ScenarioInputs({ run, onRead }: { run: EngineRun; onRead: () => void }) {
  // `shelf` is null where it did not load.
  const [read, setRead] = useState<{ view: RunView | null; shelf: FlowsheetInfo[] | null } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setRead(null);
    setProblem(null);
    const ctrl = new AbortController();
    // The shelf names the inputs. The ranking stands without it.
    Promise.all([runReport(run.id, ctrl.signal), proformaShelf(ctrl.signal).catch(() => null)])
      .then(([report, shelf]) => setRead({ view: report.artifact ? runViewOfArtifact(report.artifact) : null, shelf }))
      .catch((e: unknown) => !ctrl.signal.aborted && setProblem(problemOf(e)));
    return () => ctrl.abort();
  }, [run.id, attempt]);

  useEffect(() => {
    if (read) onRead();
    // `onRead` is a new function on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [read]);

  const again = () => setAttempt((n) => n + 1);
  if (problem) return <StateBlock state="failed" title="The inputs of this run did not load." body={problem} action={<Button onClick={again}>Try again</Button>} />;
  if (!read) return <StateBlock state="loading" title="Loading the inputs." />;
  if (!read.view) return <Words>The result of this run could not be read.</Words>;
  return (
    <>
      {!read.shelf && (
        <div className="mb-2">
          <Callout kind="warn">
            The input names did not load, so the inputs are listed by key.{' '}
            <Button size="sm" onClick={again}>
              Try again
            </Button>
          </Callout>
        </div>
      )}
      <Ranked view={read.view} flowsheet={read.shelf?.find((f) => f.id === run.plant) ?? null} />
    </>
  );
}

export default function ResultRanges() {
  const [runs, setRuns] = useState<EngineRun[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  // The engines' titles for their configurations: a fermOS configuration is an artifact's id.
  const [engines, setEngines] = useState<EngineInfo[]>([]);
  const project = useStore((s) => s.projectId);
  // The app says that no project is open (`NoProject`); there is nothing to load then.
  const none = useStore((s) => !s.projectId && s.projects !== null);
  const scenarios = useStore((s) => s.scenarios);
  usePlantNames();
  const { query } = useRoute();

  useEffect(() => {
    setRuns(null);
    setProblem(null);
    if (!project) return;
    const ctrl = new AbortController();
    listEngines(ctrl.signal).then(setEngines, () => undefined);
    listRuns(ctrl.signal)
      .then(setRuns)
      .catch((e: unknown) => !ctrl.signal.aborted && setProblem(problemOf(e)));
    return () => ctrl.abort();
  }, [project, attempt]);

  const groups = storedRanges(runs ?? []);
  const drawn = new Set(groups.flatMap((g) => g.lines.map((l) => l.runId)));
  // Newest first, as the service lists the runs.
  const ranged = (runs ?? []).filter((r) => drawn.has(r.id));
  // A held run stores a price range too; its two ends print alike.
  const sampled = new Set(groups.flatMap((g) => (g.quantity === 'price' ? g.lines : [])).filter((l) => fmt(l.low) !== fmt(l.high)).map((l) => l.runId));
  const chosen =
    ranged.find((r) => r.id === query.get('run')) ?? ranged.find((r) => sampled.has(r.id)) ?? ranged.find((r) => r.tool === RUN_TOOL) ?? ranged[0];
  const labels = ranged.map((run) =>
    runLabel(run, {
      scenario: scenarios.find((s) => s.id === run.scenarioId)?.name,
      titles: engines.find((e) => e.name === run.engine)?.things?.find((t) => t.id === run.plant)?.configurationTitles,
    }),
  );
  // Two runs of one scenario in one minute are told apart by the start of their ids.
  const names = Object.fromEntries(ranged.map((run, i) => [run.id, labels.indexOf(labels[i]) === labels.lastIndexOf(labels[i]) ? labels[i] : `${labels[i]}, run ${run.id.slice(0, 6)}`]));
  // The inputs sit under every plot, so a line chosen in one brings them into view.
  const inputs = useRef<HTMLDivElement>(null);
  const asked = useRef(false);
  const bring = () => {
    if (asked.current) inputs.current?.scrollIntoView({ block: 'nearest' });
  };
  useEffect(bring, [chosen?.id]);
  const choose = (id: string) => {
    asked.current = true;
    if (id === chosen?.id) bring();
    else navigate(`${ADDRESS}?run=${encodeURIComponent(id)}`, { replace: true, still: true });
  };

  return (
    <div data-testid="result-ranges">
      <PageHeader title="Result ranges" subtitle="The stored range of each result, and the inputs that rank with the price." />
      <OwnerTabs tabs={STUDIES_TABS} />
      <RecheckUnread />
      {none ? null : problem ? (
        <StateBlock state="failed" title="The result ranges did not load." body={problem} action={<Button onClick={() => setAttempt((n) => n + 1)}>Try again</Button>} />
      ) : !runs ? (
        <StateBlock state="loading" title="Loading the result ranges." />
      ) : !chosen ? (
        <StateBlock
          title="No run has a stored range yet"
          body="A Proforma scenario samples every input that has a low and a high, and stores the range of its price. A plant run solves one case and stores one price."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <LinkButton to="/proforma">Open Proforma</LinkButton>
              <LinkButton to="/fermos/forecast">fermOS forecast</LinkButton>
            </div>
          }
        />
      ) : (
        <div className="space-y-4">
          {groups.map((group) => (
            <IntervalPlot
              key={JSON.stringify([group.quantity, group.unit, group.basis])}
              group={group}
              names={names}
              chosen={chosen.id}
              onChoose={choose}
            />
          ))}
          <div ref={inputs}>
            <Card className="p-4" data-testid="result-ranges-inputs" data-run={chosen.id}>
              <h2 className="text-section-title font-semibold">Inputs by rank correlation with the price</h2>
              <div className="text-caption text-ink-soft mb-2 [overflow-wrap:anywhere]">
                {names[chosen.id]}
                <div>
                  <SourceChanged runId={chosen.id} at={chosen.at} />
                </div>
              </div>
              {chosen.tool === RUN_TOOL ? (
                <ScenarioInputs key={chosen.id} run={chosen} onRead={bring} />
              ) : (
                <Words>This result is a forecast and has no price, so its inputs have no correlation with one.</Words>
              )}
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
