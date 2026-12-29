// pureOS — everything downstream of the fermenter.
//
// THE THIRD OF THE THREE STAGES. geneOS asks what the cell CAN do; fermOS asks what a vessel DOES
// achieve; pureOS asks how product becomes vial. The seam arriving here is the harvest step, and
// it has a decision made two components upstream — SECRETED OR INTRACELLULAR — which dictates the
// entire train. That is stated on the screen rather than left in COMPONENTS.md, because a reader
// who does not know where the decision was made will look for it in the wrong place.
//
// PUREOS READS THE TRAIN A FLOWSHEET RAN. Proforma's run is one artifact holding BioSTEAM's
// stream and unit tables for its base case; the service reads that artifact unit by unit
// (`core/openferment_core/ pureos/__init__.py`) and this page lists the trains on file, one a
// scenario, with the overall recovery the service read from the stream table. Each opens at
// /pureos/train/:scenarioId (PureOSTrain.tsx). Nothing here types a recovery or simulates
// anything: a train exists when somebody ran a scenario.
//
// THE VOCABULARY STAYS. The unit-operation vocabulary belongs here rather than
// to Proforma, and the distinction is the point of the split: PROFORMA PRICES
// A TRAIN, PUREOS DECIDES IT. Asking what a centrifugation step costs at 10 m³
// is an economics question; asking whether centrifugation or filtration is the
// right step for a cell-wall-deficient alga is a process question. Each entry
// names the BioSTEAM classes that perform it, so a unit in a run's train links
// to its step (`?op=` highlights it below). Every operation listed is a name
// the vocabulary keeps (src/data/vocabulary.ts) with the BioSTEAM classes that
// perform it; none is invented.
//
// PUREOS BUILDS A TRAIN. **New train** opens the Builder (/pureos/build/new, PureOSBuilder.tsx),
// where a person puts units from the catalogue in order with every parameter in hand and the
// service runs them on BioSTEAM. This page lists the trains built in the Builder (the project's
// `trainsMade`), the train runs the service keeps (`GET /api/pureos/train-runs`), and the trains
// read from Proforma's runs.
//
// A MODEL'S TRAINS ARE LISTED. Postdoc builds a train with `pureos_build` and the service keeps
// it as the model's (`GET /api/pureos/trains-kept`); *Made by Postdoc* lists each with its name,
// product, units, the model that made it and when, and its newest run (the service's train runs,
// joined by the run's `trainId`). **Open a copy** opens it in the Builder as a new train, which
// Save keeps with the project (`?copy=`); the saved train stays the model's.
//
// A TRAIN IS PROPOSED BY RULES. **Propose a train** (PureOSPropose.tsx) sends a product, a host
// and optionally an inlet, and shows the service's proposal: catalogue unit types in order, each
// with the rule, the property it read and the artifact that holds it, or what is missing. The
// rules are the service's (`pureos/proposer.py`); the page decides nothing, and the Builder opens
// the proposal by its train id.
import { useEffect, useMemo, useState } from 'react';
import { UNIT_OPERATIONS, UNIT_OP_STAGE_ORDER, type UnitOperationStage } from '@/data/vocabulary';
import { href, navigate, useRoute } from '@/router';
import { useStore } from '@/store';
import { NEW_TRAIN, PureosDown, PureosRefused, builderCopyPath, builderPath, pureosTrainRuns, pureosTrains, pureosTrainsKept, share, trainPath, unitsOf, type KeptTrain } from '@/lib/pureos';
import { stamp, type TrainSummary } from '@/lib/proforma';
import { Button, Callout, Card, PageHeader, SectionTitle, Stat, cx } from '@/components/ui';
import { OwnerTabs } from '@/components/OwnerTabs';
import { PUREOS_TABS } from '@/data/tabs';
import { ProvenanceBadge } from '@/components/Provenance';
import { ComponentTag } from '@/components/ComponentTag';
import { UnbuiltList } from '@/components/Unbuilt';
import { SubsystemShelf } from '@/components/ReferenceView';
import { ProposeTrain } from '@/screens/PureOSPropose';
import { plural } from '@/workspace/format';

// Recovery per unit is no longer here: the trains above read it from a run.
// Train selection left this list with OF-BLD-020 §7.2: Propose a train, below.
const PLANNED = [
  {
    what: 'Formulation and storage',
    why: 'Product formats and their effect on stability.',
  },
  {
    what: 'Resin and consumable selection',
    why: 'Capture chemistry and its effect on later steps.',
  },
];

/**
 * The trains on file: the newest Proforma run of each scenario, with the overall recovery the
 * service read from its stream table.
 */
function TrainsOnFile() {
  const [trains, setTrains] = useState<TrainSummary[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    const ctrl = new AbortController();
    pureosTrains(ctrl.signal)
      .then(setTrains)
      .catch((e) => {
        if (ctrl.signal.aborted) return;
        setProblem(e instanceof PureosDown ? `${e.message} ${e.remedy}` : e instanceof PureosRefused ? e.message : String(e));
      });
    return () => ctrl.abort();
  }, []);
  // A train run built in pureOS is listed with the train runs below, never twice.
  const listed = (trains ?? []).filter((t) => t.tool !== TRAIN_RUN_TOOL);
  return (
    <section className="mt-5" aria-labelledby="pureos-trains" data-testid="pureos-trains">
      <SectionTitle right={<span className="font-num text-caption text-ink-soft">{trains ? `${listed.length} ${listed.length === 1 ? 'train' : 'trains'}` : ''}</span>}>
        <span id="pureos-trains">Trains from Proforma runs</span>
      </SectionTitle>
      {problem && (
        <Callout kind="warn" title="Trains could not be loaded">
          <p className="text-ink">{problem}</p>
        </Callout>
      )}
      {!problem && !trains && <p className="text-body text-ink-soft">Loading runs…</p>}
      {trains && listed.length === 0 && (
        <Card className="p-4" data-testid="pureos-trains-empty">
          <p className="text-body text-ink">No trains yet.</p>
          <p className="text-body text-ink-soft mt-1">
            Run a library plant or scenario in{' '}
            <a className="text-accent hover:underline" href={href('/proforma/studies')}>
              All runs
            </a>{' '}
            or{' '}
            <a className="text-accent hover:underline" href={href('/proforma')}>
              Proforma
            </a>
            , or build and run a train in the Builder. Its units, streams and recovery at each step appear here.
          </p>
        </Card>
      )}
      {listed.length > 0 && (
        <Card className="px-4 py-1">
          <ul>
            {listed.map((t) => (
              <li key={t.artifactId} className="py-2.5 border-b border-line/70 last:border-0" data-testid="pureos-train-row">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <a className="text-body text-ink hover:text-accent" href={href(trainPath(t))}>
                    {t.scenarioName ?? t.flowsheet ?? t.artifactId}
                  </a>
                  <span className="text-caption text-ink-soft font-num">{t.flowsheet}</span>
                  <ProvenanceBadge p={t.provenance} compact />
                  <span className="ml-auto font-num text-caption text-ink" title="share of the product that reaches the product stream">
                    {t.overallRecovery == null ? 'recovery not available' : `${share(t.overallRecovery)} recovered`}
                  </span>
                </div>
                <div className="text-caption text-ink-soft mt-0.5">
                  {t.unitCount === 1 ? '1 unit' : `${t.unitCount} units`} · product {t.product ?? 'not named'} · run{' '}
                  <span className="font-num">{stamp(t.createdAt)}</span>
                  {t.runs > 1 ? ` · newest of ${t.runs}` : ''}
                  {t.note ? ` · ${t.note}` : ''}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </section>
  );
}

/** The tool that keeps a train run built in pureOS. */
const TRAIN_RUN_TOOL = 'pureos.train_run';

/**
 * The trains built in pureOS's Builder: the project's `trainsMade`, each with when and by whom it
 * was saved, and the newest run the service stores of it.
 */
function TrainsBuiltHere({ runs, problem }: { runs: TrainSummary[] | null; problem: string | null }) {
  const made = useStore((s) => s.trainsMade);
  const listed = Object.values(made).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  return (
    <section className="mt-5" aria-labelledby="pureos-built" data-testid="pureos-built">
      <SectionTitle right={<span className="font-num text-caption text-ink-soft">{listed.length} saved</span>}>
        <span id="pureos-built">Trains built here</span>
      </SectionTitle>
      {listed.length === 0 ? (
        <Card className="p-4" data-testid="pureos-built-empty">
          <p className="text-body text-ink">No saved trains yet.</p>
          <p className="text-body text-ink-soft mt-1">
            <strong>New train</strong> opens the Builder. Choose the inlet, add units, set their parameters, then run
            and save the train.
          </p>
        </Card>
      ) : (
        <Card className="px-4 py-1">
          <ul>
            {listed.map((m) => {
              const run = runs?.find((r) => r.trainId === m.train.id) ?? null;
              return (
                <li key={m.train.id} className="py-2.5 border-b border-line/70 last:border-0" data-testid="pureos-built-row" data-train={m.train.id}>
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <a className="text-body text-ink hover:text-accent" href={href(builderPath(m.train.id))}>
                      {m.train.name}
                    </a>
                    <span className="text-caption text-ink-soft font-num">{m.train.id}</span>
                    <span className="ml-auto text-caption text-ink-soft">
                      {run ? (
                        <a className="hover:text-accent" href={href(`/pureos/train/${encodeURIComponent(m.train.id)}`)}>
                          {share(run.overallRecovery)} recovered
                        </a>
                      ) : problem ? (
                        'runs could not be loaded'
                      ) : runs === null ? (
                        'loading runs…'
                      ) : (
                        'no runs'
                      )}
                    </span>
                  </div>
                  <div className="text-caption text-ink-soft mt-0.5">
                    {plural(unitsOf(m.train).length, 'unit')} · product {m.train.product} · inlet {m.train.inlet.kind} · saved {stamp(m.savedAt)} by {m.by}
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </section>
  );
}

/**
 * The trains a model built, saved on the service: each with its name, product, units, the model
 * that made it and when, and its newest run on the service (joined by the run's `trainId`). Open
 * a copy opens one in the Builder as a new train, which Save keeps with the project.
 */
function TrainsMadeByPostdoc({ runs, problem: runsProblem }: { runs: TrainSummary[] | null; problem: string | null }) {
  const [kept, setKept] = useState<KeptTrain[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    const ctrl = new AbortController();
    pureosTrainsKept(ctrl.signal)
      .then(setKept)
      .catch((e) => {
        if (ctrl.signal.aborted) return;
        setProblem(e instanceof PureosDown ? `${e.message} ${e.remedy}` : e instanceof PureosRefused ? e.message : String(e));
      });
    return () => ctrl.abort();
  }, []);
  const listed = kept ?? [];
  return (
    <section className="mt-5" aria-labelledby="pureos-kept" data-testid="pureos-kept">
      <SectionTitle right={<span className="font-num text-caption text-ink-soft">{kept ? `${listed.length} kept` : ''}</span>}>
        <span id="pureos-kept">Trains built by Postdoc</span>
      </SectionTitle>
      {problem && (
        <Callout kind="warn" title="Trains could not be loaded">
          <p className="text-ink">{problem}</p>
        </Callout>
      )}
      {!problem && !kept && <p className="text-body text-ink-soft">Loading trains…</p>}
      {kept && listed.length === 0 && (
        <Card className="p-4" data-testid="pureos-kept-empty">
          <p className="text-body text-ink">No trains yet.</p>
          <p className="text-body text-ink-soft mt-1">
            Ask Postdoc to build a train. It uses the <span className="font-num">pureos_build</span> tool. You can
            open a copy, change it and save it.
          </p>
        </Card>
      )}
      {listed.length > 0 && (
        <Card className="px-4 py-1">
          <ul>
            {listed.map((k) => {
              const run = runs?.find((r) => r.trainId === k.spec.id) ?? null;
              const units = unitsOf(k.spec);
              return (
                <li key={k.spec.id} className="py-2.5 border-b border-line/70 last:border-0" data-testid="pureos-kept-row" data-train={k.spec.id}>
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="text-body text-ink">{k.spec.name}</span>
                    <span className="text-caption text-ink-soft font-num">{k.spec.id}</span>
                    <a className="chip min-h-[44px] inline-flex items-center" href={href(builderCopyPath(k.spec.id))} data-testid="pureos-kept-copy">
                      Open a copy in the Builder
                    </a>
                    <span className="ml-auto text-caption text-ink-soft">
                      {run ? (
                        <a className="hover:text-accent" href={href(`/pureos/train/${encodeURIComponent(k.spec.id)}`)}>
                          {share(run.overallRecovery)} recovered
                        </a>
                      ) : runsProblem ? (
                        'runs could not be loaded'
                      ) : runs === null ? (
                        'loading runs…'
                      ) : (
                        'no runs'
                      )}
                    </span>
                  </div>
                  <div className="text-caption text-ink-soft mt-0.5">
                    product {k.spec.product} · {units.length} {units.length === 1 ? 'unit' : 'units'}
                    {units.length ? `: ${units.map((u) => `${u.id} ${u.type}`).join(', ')}` : ''} · inlet {k.spec.inlet.kind} · built by {k.madeBy}
                    {k.effort ? ` at effort ${k.effort}` : ''}, {stamp(k.at)}
                    {k.updatedAt !== k.at ? `, last changed ${stamp(k.updatedAt)}` : ''}
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </section>
  );
}

/**
 * The train runs the service keeps: one row a run, newest first, opening at its train's id.
 */
function TrainRunsOnFile({ runs, problem }: { runs: TrainSummary[] | null; problem: string | null }) {
  const made = useStore((s) => s.trainsMade);
  const listed = runs ?? [];
  return (
    <section className="mt-5" aria-labelledby="pureos-train-runs" data-testid="pureos-train-runs">
      <SectionTitle right={<span className="font-num text-caption text-ink-soft">{runs ? `${listed.length} ${listed.length === 1 ? 'run' : 'runs'}` : ''}</span>}>
        <span id="pureos-train-runs">Train runs</span>
      </SectionTitle>
      {problem && (
        <Callout kind="warn" title="Train runs could not be loaded">
          <p className="text-ink">{problem}</p>
        </Callout>
      )}
      {!problem && !runs && <p className="text-body text-ink-soft">Loading train runs…</p>}
      {runs && listed.length === 0 && (
        <Card className="p-4" data-testid="pureos-train-runs-empty">
          <p className="text-body text-ink">No train runs yet.</p>
        </Card>
      )}
      {listed.length > 0 && (
        <Card className="px-4 py-1">
          <ul>
            {listed.map((t) => (
              <li key={t.artifactId} className="py-2.5 border-b border-line/70 last:border-0" data-testid="pureos-train-run-row" data-train={t.trainId ?? ''}>
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <a className="text-body text-ink hover:text-accent" href={href(`/pureos/train/${encodeURIComponent(t.trainId ?? t.artifactId)}`)}>
                    {t.trainName ?? t.trainId ?? t.artifactId}
                  </a>
                  <span className="text-caption text-ink-soft font-num">{t.artifactId}</span>
                  <ProvenanceBadge p={t.provenance} compact />
                  <span className="ml-auto font-num text-caption text-ink">
                    {t.overallRecovery == null ? 'recovery not available' : `${share(t.overallRecovery)} recovered`}
                  </span>
                </div>
                <div className="text-caption text-ink-soft mt-0.5">
                  {t.unitCount === 1 ? '1 unit' : `${t.unitCount} units`} · product {t.product ?? 'not named'} · run{' '}
                  <span className="font-num">{stamp(t.createdAt)}</span>
                  {t.trainId && made[t.trainId] ? (
                    <>
                      {' · '}
                      <a className="text-accent hover:underline" href={href(builderPath(t.trainId))}>
                        open in the Builder
                      </a>
                    </>
                  ) : (
                    ' · train not saved in the Builder'
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </section>
  );
}

export default function PureOS() {
  // A unit in a train links here with `?op=<id>`: the step is outlined and
  // brought into view, so a BioSTEAM class reads as the vocabulary's word.
  const focus = useRoute().query.get('op');
  useEffect(() => {
    if (focus) document.getElementById(`op-${focus}`)?.scrollIntoView({ block: 'center' });
  }, [focus]);
  // The products on file, as the project's product catalogue stores them: the proposer proposes a train for a
  // product saved with its class.
  const products = useStore((s) => s.products);
  const classed = products.filter((p) => p.category != null).length;

  const byStage = useMemo(() => {
    const groups = new Map<UnitOperationStage, typeof UNIT_OPERATIONS>();
    for (const op of UNIT_OPERATIONS) {
      const list = groups.get(op.stage) ?? [];
      list.push(op);
      groups.set(op.stage, list);
    }
    // Stage order is the vocabulary's, which is fermenter-to-vial. A product's
    // own array is the authority on its actual train; this is the display axis.
    return UNIT_OP_STAGE_ORDER.filter((s) => groups.has(s)).map((stage) => ({
      stage,
      ops: groups.get(stage)!,
    }));
  }, []);

  // The service's train runs, read once for both lists that show them.
  const [runs, setRuns] = useState<TrainSummary[] | null>(null);
  const [runsProblem, setRunsProblem] = useState<string | null>(null);
  useEffect(() => {
    const ctrl = new AbortController();
    pureosTrainRuns(ctrl.signal)
      .then(setRuns)
      .catch((e) => {
        if (ctrl.signal.aborted) return;
        setRunsProblem(e instanceof PureosDown ? `${e.message} ${e.remedy}` : e instanceof PureosRefused ? e.message : String(e));
      });
    return () => ctrl.abort();
  }, []);

  return (
    <>
      <PageHeader
        eyebrow="Harvest, capture, recovery"
        title="pureOS"
        subtitle="Build and run downstream processing trains with BioSTEAM units, from harvest to product recovery."
      />
      <OwnerTabs tabs={PUREOS_TABS} />

      <div className="flex flex-wrap items-center gap-3 mb-4">
        <Button variant="primary" className="min-h-[44px]" onClick={() => navigate(builderPath(NEW_TRAIN))} data-testid="pureos-new-train">
          New train
        </Button>
      </div>

      <Callout kind="warn" title="Product location affects the train">
        <p className="text-ink">
          <strong>Secreted or intracellular</strong> products need different first steps. The location depends on the
          host and signal peptide chosen in{' '}
          <a href={href('/geneos')} className="text-accent hover:underline">
            geneOS
          </a>
          . A secreted product goes to centrifugation and filtration. An intracellular product first needs cell lysis.
        </p>
      </Callout>

      <div className="grid grid-cols-2 gap-3 my-5">
        <Stat label="Unit operations" value={String(UNIT_OPERATIONS.length)} sub={`across ${byStage.length} stages`} />
        <Stat
          label="Products"
          value={String(products.length)}
          sub={`${classed} with a product class`}
        />
      </div>

      <TrainsBuiltHere runs={runs} problem={runsProblem} />

      <TrainsMadeByPostdoc runs={runs} problem={runsProblem} />

      <TrainRunsOnFile runs={runs} problem={runsProblem} />

      <TrainsOnFile />

      <ProposeTrain />

      <div className="mt-5">
        <Callout kind="info" title="Unit operation reference">
          Unit operations by stage, with the BioSTEAM classes that model them. pureOS does not evaluate whether a
          train is a good design.
        </Callout>
      </div>

      <div className="mt-5 space-y-5">
        {byStage.map(({ stage, ops }) => (
          <section key={stage} aria-labelledby={`stage-${stage.replace(/\s+/g, "-")}`}>
            <SectionTitle
              right={
                <span className="font-num text-caption text-ink-soft">
                  {ops.length} {ops.length === 1 ? 'operation' : 'operations'}
                </span>
              }
            >
              <span id={`stage-${stage.replace(/\s+/g, "-")}`} className="capitalize">
                {stage}
              </span>
            </SectionTitle>
            <Card className="px-4 py-1">
              <ul>
                {ops.map((op) => (
                  <li
                    key={op.id}
                    id={`op-${op.id}`}
                    data-testid="pureos-operation"
                    data-focused={focus === op.id ? 'true' : undefined}
                    className={cx(
                      'py-2.5 border-b border-line/70 last:border-0',
                      focus === op.id && 'rounded-input ring-2 ring-accent/60 px-2 -mx-2',
                    )}
                  >
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="font-num text-body text-ink">{op.label}</span>
                      {op.resin && (
                        <span className="text-caption text-ink-soft">{op.resin}</span>
                      )}
                      {op.scale && (
                        <span className="chip text-[11px] py-0 text-ink-soft">{op.scale}</span>
                      )}
                    </div>
                    {op.note && (
                      <div className="text-body text-ink-soft mt-0.5">{op.note}</div>
                    )}
                    {op.biosteamClasses && op.biosteamClasses.length > 0 && (
                      <div className="text-caption text-ink-soft mt-0.5">
                        BioSTEAM: <span className="font-num">{op.biosteamClasses.join(', ')}</span>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          </section>
        ))}
      </div>

      <div className="mt-6">
        <UnbuiltList
          title="Planned features"
          note="These features are not available yet."
          items={PLANNED}
        />
      </div>

      <SubsystemShelf owner="pureOS" />

      <div className="mt-5">
        <ComponentTag component="pureOS" action={`${UNIT_OPERATIONS.length} unit operations`} />
      </div>
    </>
  );
}
