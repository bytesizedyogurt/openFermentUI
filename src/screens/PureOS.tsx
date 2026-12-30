// pureOS, the project's downstream processing trains.
//
// A train's units run on BioSTEAM, in the service. This page lists the trains saved from the Builder (the project's
// `trainsMade`), the trains a model built (`GET /api/pureos/trains-kept`) and the trains read from Proforma's runs
// (`GET /api/pureos/trains`). Each saved train carries its runs (`GET /api/pureos/train-runs`), joined by the run's
// `trainId`; a run of a train nobody saved has a row of its own under the trains built here.
//
// **Open a copy** opens a model's train in the Builder as a new train, which Save keeps with the project (`?copy=`);
// the saved train stays the model's. **Propose a train** (PureOSPropose.tsx) sends a product, a strain and optionally
// an inlet, and shows the train the service's rules propose (`pureos/proposer.py`).
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { href, navigate } from '@/router';
import { useStore } from '@/store';
import { usePlantNames } from '@/lib/library';
import { NEW_TRAIN, builderCopyPath, builderPath, pureosTrainRuns, pureosTrains, pureosTrainsKept, share, trainPath, unitWords, unitsOf, type TrainSpec } from '@/lib/pureos';
import { stamp, trainRunPath, type TrainSummary } from '@/lib/proforma';
import { productWords } from '@/lib/geneos';
import { listRuns } from '@/lib/studies';
import { Button, Callout, Card, PageHeader, SectionTitle } from '@/components/ui';
import { ProvenanceBadge } from '@/components/Provenance';
import { ProposeTrain, problemOf } from '@/screens/PureOSPropose';
import { plural } from '@/workspace/format';

/** The tool that keeps a train run built in pureOS. */
const TRAIN_RUN_TOOL = 'pureos.train_run';

/** The project's BioSTEAM runs: a library plant's run names its plant there. */
const biosteamRuns = (signal?: AbortSignal) => listRuns(signal, 'biosteam');

/** A list the service answers, read once, or why it could not be read. */
interface Read<T> {
  list: T[] | null;
  problem: string | null;
}
function useRead<T>(read: (signal?: AbortSignal) => Promise<T[]>): Read<T> {
  const [answer, setAnswer] = useState<Read<T>>({ list: null, problem: null });
  useEffect(() => {
    const ctrl = new AbortController();
    read(ctrl.signal)
      .then((list) => setAnswer({ list, problem: null }))
      .catch((e: unknown) => !ctrl.signal.aborted && setAnswer({ list: null, problem: problemOf(e) }));
    return () => ctrl.abort();
  }, [read]);
  return answer;
}

/** The library plant a run is of and its configuration, by the run's artifact id, as the runs list names them; null until it is read, or for a run it does not hold. */
export function usePlantOf(): (artifactId: string) => string | null {
  const runs = useRead(biosteamRuns);
  const plantNamed = usePlantNames();
  return (id) => {
    const r = (runs.list ?? []).find((x) => x.artifactId === id);
    return r ? [plantNamed(r.plant), r.configuration].filter(Boolean).join(', ') : null;
  };
}

const recovered = (v: number | null) => (v == null ? 'recovery not available' : `${share(v)} recovered`);

/** A list of trains under its heading: why it could not be read, that it is loading, that it is empty, or its rows. */
function Trains({ id, title, loading, problem, empty, rows }: { id: string; title: string; loading?: boolean; problem?: string | null; empty: ReactNode; rows: ReactNode[] }) {
  return (
    <section className="mt-5" aria-labelledby={`${id}-title`} data-testid={id}>
      <SectionTitle right={rows.length > 0 && <span className="font-num text-caption text-ink-soft">{plural(rows.length, 'train')}</span>}>
        <span id={`${id}-title`}>{title}</span>
      </SectionTitle>
      {problem && (
        <Callout kind="warn" title="Trains could not be loaded">
          <p className="text-ink">{problem}</p>
        </Callout>
      )}
      {loading && !problem && <p className="text-body text-ink-soft">Loading trains…</p>}
      {!loading && !problem && rows.length === 0 && (
        <Card className="p-4 text-body text-ink" data-testid={`${id}-empty`}>
          {empty}
        </Card>
      )}
      {rows.length > 0 && (
        <Card className="px-4 py-1">
          <ul>{rows}</ul>
        </Card>
      )}
    </section>
  );
}

const ROW = 'py-2.5 border-b border-line/70 last:border-0';

/** One run of a train: when it ran, which opens it, its provenance and the share of the product it recovered. */
function RunLine({ run }: { run: TrainSummary }) {
  return (
    <li className="flex flex-wrap items-baseline gap-x-3 text-caption" data-testid="pureos-train-run-row" data-train={run.trainId ?? ''}>
      <a className="text-ink hover:text-accent" href={href(trainRunPath(run.artifactId))}>
        Run {stamp(run.createdAt)}
      </a>
      <ProvenanceBadge p={run.provenance} compact />
      <span className="font-num text-ink">{recovered(run.overallRecovery)}</span>
    </li>
  );
}

/** A train's runs, newest first: the newest on the row, the earlier ones a click away. */
function RunsOf({ runs, read }: { runs: TrainSummary[]; read: Read<TrainSummary> }) {
  if (!read.list) return <p className="text-caption text-ink-soft mt-0.5">{read.problem ? 'Runs could not be loaded.' : 'Loading runs…'}</p>;
  if (runs.length === 0) return <p className="text-caption text-ink-soft mt-0.5">No runs yet.</p>;
  const [newest, ...earlier] = runs;
  return (
    <div className="mt-0.5">
      <ul>
        <RunLine run={newest} />
      </ul>
      {earlier.length > 0 && (
        <details>
          <summary className="cursor-pointer text-caption text-ink-soft hover:text-accent">{plural(earlier.length, 'earlier run')}</summary>
          <ul>
            {earlier.map((r) => (
              <RunLine key={r.artifactId} run={r} />
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

/** A train's product and its units, each by its name. */
const holds = (t: TrainSpec) => {
  const units = unitsOf(t);
  return `product ${productWords(t.product).short} · ${units.length ? units.map((u) => unitWords(u.type)).join(', ') : 'no units'}`;
};

export default function PureOS() {
  const made = useStore((s) => s.trainsMade);
  const [proposing, setProposing] = useState(false);
  const runs = useRead(pureosTrainRuns);
  const kept = useRead(pureosTrainsKept);
  const trains = useRead(pureosTrains);
  const plantOf = usePlantOf();
  const plantNamed = usePlantNames();

  /** The train runs by the train each is of, newest first; a run that names no train stands alone. */
  const runsByTrain = useMemo(() => {
    const by = new Map<string, TrainSummary[]>();
    for (const r of runs.list ?? []) by.set(r.trainId ?? r.artifactId, [...(by.get(r.trainId ?? r.artifactId) ?? []), r]);
    return by;
  }, [runs.list]);
  const runsOf = (trainId: string) => <RunsOf runs={runsByTrain.get(trainId) ?? []} read={runs} />;

  // Which runs belong to no saved train is known once the model's trains are read, or cannot be.
  const keptIds = new Set((kept.list ?? []).map((k) => k.spec.id));
  const unsaved = kept.list || kept.problem ? [...runsByTrain].filter(([id]) => !made[id] && !keptIds.has(id)) : [];

  return (
    <>
      <PageHeader title="pureOS" subtitle="Build and run downstream processing trains with BioSTEAM units, from harvest to product recovery." />

      <div className="flex flex-wrap items-center gap-3">
        <Button variant={proposing ? 'default' : 'primary'} onClick={() => navigate(builderPath(NEW_TRAIN))} data-testid="pureos-new-train">
          New train
        </Button>
        <Button onClick={() => setProposing((on) => !on)} aria-expanded={proposing} data-testid="pureos-propose-open">
          Propose a train
        </Button>
      </div>
      <ProposeTrain open={proposing} />

      {runs.problem && (
        <div className="mt-5" data-testid="pureos-train-runs-problem">
          <Callout kind="warn" title="Train runs could not be loaded">
            <p className="text-ink">{runs.problem}</p>
          </Callout>
        </div>
      )}

      <Trains
        id="pureos-built"
        title="Trains built here"
        empty="No saved trains yet."
        rows={[
          ...Object.values(made)
            .sort((a, b) => b.savedAt.localeCompare(a.savedAt))
            .map((m) => (
              <li key={m.train.id} className={ROW} data-testid="pureos-built-row" data-train={m.train.id}>
                <a className="text-body text-ink hover:text-accent" href={href(builderPath(m.train.id))}>
                  {m.train.name}
                </a>
                <div className="text-caption text-ink-soft mt-0.5">
                  {holds(m.train)} · saved {stamp(m.savedAt)} by {m.by}
                </div>
                {runsOf(m.train.id)}
              </li>
            )),
          ...unsaved.map(([id, [newest]]) => (
            <li key={id} className={ROW} data-testid="pureos-unsaved-row" data-train={id}>
              <span className="text-body text-ink">{newest.trainName ?? 'A train without a name'}</span>
              <div className="text-caption text-ink-soft mt-0.5">
                product {newest.product ? productWords(newest.product).short : 'not named'} · {plural(newest.unitCount, 'unit')} · not saved in this project
              </div>
              {runsOf(id)}
            </li>
          )),
        ]}
      />

      <Trains
        id="pureos-kept"
        title="Trains built by Postdoc"
        loading={!kept.list}
        problem={kept.problem}
        empty="Ask Postdoc to build a train."
        rows={(kept.list ?? []).map((k) => (
          <li key={k.spec.id} className={ROW} data-testid="pureos-kept-row" data-train={k.spec.id}>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="text-body text-ink">{k.spec.name}</span>
              <a className="chip" href={href(builderCopyPath(k.spec.id))} data-testid="pureos-kept-copy">
                Open a copy in the Builder
              </a>
            </div>
            <div className="text-caption text-ink-soft mt-0.5">
              {holds(k.spec)} · built by {k.madeBy}, {stamp(k.at)}
              {k.updatedAt !== k.at ? `, last changed ${stamp(k.updatedAt)}` : ''}
            </div>
            {runsOf(k.spec.id)}
          </li>
        ))}
      />

      <Trains
        id="pureos-trains"
        title="Trains from Proforma runs"
        loading={!trains.list}
        problem={trains.problem}
        empty={
          <>
            Run a plant in{' '}
            <a className="text-accent hover:underline" href={href('/proforma/studies')}>
              All runs
            </a>{' '}
            or{' '}
            <a className="text-accent hover:underline" href={href('/proforma')}>
              Proforma
            </a>{' '}
            to see its units, its streams and the recovery at each step.
          </>
        }
        rows={(trains.list ?? [])
          // A train built in pureOS is listed above with its runs.
          .filter((t) => t.tool !== TRAIN_RUN_TOOL)
          .map((t) => {
            const plant = t.flowsheet ? plantNamed(t.flowsheet) : (plantOf(t.artifactId) ?? 'library plant');
            return (
              <li key={t.artifactId} className={ROW} data-testid="pureos-train-row">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <a className="text-body text-ink hover:text-accent" href={href(trainPath(t))}>
                    {t.scenarioName ?? plant}, {stamp(t.createdAt)}
                  </a>
                  <ProvenanceBadge p={t.provenance} compact />
                  <span className="ml-auto font-num text-caption text-ink">{recovered(t.overallRecovery)}</span>
                </div>
                <div className="text-caption text-ink-soft mt-0.5">
                  {t.scenarioName ? `${plant} · ` : ''}product {t.product ? productWords(t.product).short : 'not named'} · {plural(t.unitCount, 'unit')}
                  {t.runs > 1 ? ` · newest of ${t.runs} runs` : ''}
                  {t.note ? ` · ${t.note}` : ''}
                </div>
              </li>
            );
          })}
      />
    </>
  );
}
