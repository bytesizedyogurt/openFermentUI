// A runbook's page: where it stands and what to do next, how it was made, its predictions with their lock, and the
// bench runs that test them.
import { useState } from 'react';
import { ArrowRight, FileCheck2, FlaskConical, GitBranch, Lock, Play } from 'lucide-react';
import {
  depositionStatusOf,
  measuresOf,
  predictionsOf,
  runbookStatusOf,
  stagesOf,
  type Deposition,
  type Runbook,
  type RunbookStatus,
} from '@/lib/studies';
import { useStore } from '@/store';
import { askName } from '@/lib/askName';
import { href, navigate } from '@/router';
import { RUNBOOK_STATUS_LABEL } from '@/data/labels';
import { lockIntact } from '@/engine/lock';
import { num } from '@/workspace/format';
import { ledgerRows } from '@/engine/ledger';
import { IntervalLedger } from '@/components/figures';
import { Dossier } from '@/components/Dossier';
import { RunbookStatusIcon } from '@/components/RunbookBits';
import { artifactPath } from '@/lib/artifacts';
import { usePlantNames } from '@/lib/library';
import { Button, Card, EmptyState, LinkButton, PageHeader, SectionTitle, cx } from '@/components/ui';

/**
 * A prediction's basis, and a runbook's note, as the page words them: the run by its plant's name. The run's id and the
 * name of the output it was read from are left out, since the link beside them opens that run. The kept text names both
 * and is part of the lock.
 */
const plainOrigin = (words: string, plantNamed: (id: string) => string) =>
  words
    .replace(/\bengine run \w+ of (\S+?)(?=[\s,])/, (_m, plant: string, at: number) => `${at === 0 ? 'From a run' : 'a run'} of ${plantNamed(plant)}`)
    .replace(/: its [\w.]+$/, '');

/** What to do next, with a link to the deposition that put the runbook where it stands. */
function StatePanel({ runbook, status, mine }: { runbook: Runbook; status: RunbookStatus; mine: Deposition[] }) {
  if (status === 'draft') {
    const locked = runbook.lockedAt != null;
    return (
      <Card className="p-4">
        {locked && <div className="text-caption uppercase tracking-wide text-ink-soft mb-1">Locked, no bench run yet</div>}
        <h2 className="font-serif text-section-title font-semibold leading-snug">
          {locked ? 'The predictions are locked. Start a deposition to test them.' : 'Lock the predictions, then start a deposition.'}
        </h2>
      </Card>
    );
  }

  // The latest outcome, for a compared runbook; else the deposition that is open or waits to be compared.
  const its = mine
    .filter((d) => depositionStatusOf(d) === status)
    .sort((a, b) => (b.reconciliation?.at ?? '').localeCompare(a.reconciliation?.at ?? ''))[0];
  const outcome = its.reconciliation;
  const [title, body, action] =
    status === 'needs_review'
      ? [
          'A bench run is ready to compare with the predictions.',
          'Open the deposition to compare its measurements with the predictions and record the outcome.',
          'Compare results',
        ]
      : status === 'running'
        ? ['A bench run is in progress.', 'After it is closed, compare its measurements with the predictions.', 'Open the deposition']
        : [`Outcome of the bench run: ${outcome?.outcome}.`, outcome?.note, 'Open the deposition'];
  return (
    <Card className={cx('p-4', status === 'needs_review' && '!border-signal-warn/40')} data-testid="runbook-bench-state">
      <h2 className="font-serif text-section-title font-semibold leading-snug">{title}</h2>
      {body && <p className="text-body text-ink-soft mt-1.5 max-w-3xl">{body}</p>}
      <div className="mt-3">
        <LinkButton to={`/runbooks/depositions/${its.id}`} variant={status === 'complete' ? 'default' : 'primary'}>
          {status === 'running' ? <Play size={14} /> : <FileCheck2 size={14} />} {action}
        </LinkButton>
      </div>
    </Card>
  );
}

/** Whether the predictions are locked, and whether they still match the hash they were locked with. */
function LockChip({ runbook }: { runbook: Runbook }) {
  if (!runbook.lockedAt) {
    return <span className="chip text-signal-warn border-signal-warn/40 text-[11px] py-0">not locked</span>;
  }
  const intact = lockIntact(runbook);
  return (
    <span
      className={cx(
        'chip text-[11px] py-0 inline-flex items-center gap-1',
        intact ? 'text-accent border-accent/40' : 'text-signal-error border-signal-error/40',
      )}
      title={
        intact
          ? `Locked ${runbook.lockedAt}. Content hash ${runbook.lockHash}.`
          : 'The content has changed since it was locked. It no longer matches the saved hash.'
      }
    >
      <Lock size={11} aria-hidden />
      {intact ? 'locked' : 'changed after lock'}
    </span>
  );
}

/**
 * The box a draft's prediction is edited in. It holds what is being typed until Enter or until focus leaves it, then
 * saves the number in the person's name; Escape, an empty box or no name leaves the saved value.
 */
function PredictedValue({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  const save = async () => {
    const v = Number(typed);
    if (typed && isFinite(v) && v !== value && (await askName())) onChange(v);
    setTyped(null);
  };
  return (
    <input
      type="number"
      step="any"
      className="input font-num w-[170px] text-right py-0.5"
      value={typed ?? value}
      aria-label={`${label} predicted value`}
      onChange={(e) => setTyped(e.target.value)}
      onBlur={() => void save()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') void save();
        if (e.key === 'Escape') setTyped(null);
      }}
    />
  );
}

/** What the runbook predicts, and what the bench will record against each prediction. */
function PredictionPanel({ runbook }: { runbook: Runbook }) {
  const lock = useStore((st) => st.lockRunbook);
  const revise = useStore((st) => st.reviseRunbookPrediction);
  const supersede = useStore((st) => st.supersedeRunbook);
  const plantNamed = usePlantNames();
  // A row served as kept leaves out a field it never set: a runbook with no lock time is unlocked, and a measure
  // that names no prediction is context nobody predicted.
  const locked = runbook.lockedAt != null;
  const predictions = predictionsOf(runbook);
  const measuresFor = (predictionId: string) => measuresOf(runbook).filter((m) => m.predictionId === predictionId);
  const unpredicted = measuresOf(runbook).filter((m) => m.predictionId == null);

  return (
    <Card className="p-4">
      {predictions.length === 0 ? (
        <EmptyState
          title="No predictions"
          body="A runbook needs a numerical prediction before it can be locked and tested. Draft another from a run's page or in Postdoc."
        />
      ) : (
        <ul className="space-y-3">
          {predictions.map((p) => {
            const tests = measuresFor(p.id);
            return (
              <li key={p.id}>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-body">{p.label}</span>
                  <span className="font-num text-body shrink-0 inline-flex items-baseline gap-1">
                    {locked ? (
                      num(p.value, 6)
                    ) : (
                      <PredictedValue label={p.label} value={p.value} onChange={(v) => revise(runbook.id, p.id, v)} />
                    )}
                    <span className="text-ink-soft text-caption">{p.unit}</span>
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                  <span
                    className={cx(
                      'text-caption',
                      p.confidence === 'high'
                        ? 'text-accent'
                        : p.confidence === 'low'
                          ? 'text-signal-warn'
                          : 'text-ink-soft',
                    )}
                  >
                    {p.confidence} confidence
                  </span>
                  <span className="text-caption text-ink-soft">
                    {tests.length === 0
                      ? 'no measurement planned'
                      : `measured at ${tests.map((m) => m.timepoint).join(', ')}`}
                  </span>
                </div>
                <div className="text-caption text-ink-soft mt-0.5">
                  {plainOrigin(p.basis, plantNamed)}
                  {p.artifactId && (
                    <>
                      {' '}
                      ·{' '}
                      {/* A prediction made from an engine run names that run by its artifact's id, which is the run's own. */}
                      <a
                        className="underline underline-offset-2 hover:text-accent"
                        href={href(p.basis.startsWith('engine run ') ? `/proforma/runs/${p.artifactId}` : artifactPath(p.artifactId))}
                        data-testid="prediction-artifact"
                      >
                        {p.basis.startsWith('engine run ') ? 'Open the run' : 'Open the computed result'}
                      </a>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {unpredicted.length > 0 && (
        <div className="mt-3 pt-3 border-t border-line">
          <div className="text-caption uppercase tracking-wide text-ink-soft mb-1">
            Measurements without predictions
          </div>
          <ul className="space-y-0.5">
            {unpredicted.map((m) => (
              <li key={m.id} className="text-caption text-ink-soft">
                <span className="text-ink">{m.label}</span> · {m.unit} · {m.timepoint}
              </li>
            ))}
          </ul>
          <p className="text-caption text-ink-soft mt-1">
            Recorded for information. They are not used to test the runbook.
          </p>
        </div>
      )}

      <div className="mt-3 pt-3 border-t border-line flex flex-wrap items-center gap-2">
        {locked ? (
          <>
            <Button onClick={async () => { const id = (await askName()) && supersede(runbook.id); if (id) navigate(`/runbooks/${id}`); }}>
              <GitBranch size={14} /> Create a revision
            </Button>
            <span className="text-caption text-ink-soft">
              Locked <span className="font-num">{runbook.lockedAt?.slice(0, 10)}</span>. Locked predictions can&rsquo;t be edited.
            </span>
          </>
        ) : (
          <>
            <Button
              variant="primary"
              onClick={async () => (await askName()) && lock(runbook.id)}
              disabled={predictions.length === 0}
            >
              <Lock size={14} /> Lock predictions
            </Button>
            <span className="text-caption text-ink-soft">
              {predictions.length > 0 && 'You can’t edit predictions after locking. To change them, create a revision.'}
            </span>
          </>
        )}
      </div>
    </Card>
  );
}

/**
 * The runbook's bench runs, and the start of one. A deposition is started from its runbook, which gives it the
 * predictions to compare with and the measures to record. One press opens it at the bench (DepositionBench), where a
 * reading a person confirms is one a scenario's value may name. A reading names the person who took it
 * (measurements.py), so the press asks for a name first.
 */
function StartDeposition({ runbook, mine }: { runbook: Runbook; mine: Deposition[] }) {
  const openDeposition = useStore((s) => s.openDeposition);
  const locked = runbook.lockedAt != null;

  return (
    <Card className="p-4">
      <h3 className="font-serif text-section-title font-semibold leading-snug">Test at the bench</h3>
      <p className="text-body text-ink-soft mt-1">
        A deposition records bench measurements so you can compare them with these predictions.
      </p>
      {!locked && <p className="text-body text-signal-warn mt-2">Lock the predictions before you start.</p>}
      <Button
        variant={mine.length === 0 ? 'primary' : 'default'}
        className="mt-3"
        disabled={!locked}
        data-testid="deposition-readings-alone"
        onClick={async () => {
          const started = (await askName()) && openDeposition(runbook.id, null, 1);
          if (started) navigate(`/runbooks/depositions/${encodeURIComponent(started.depositionId)}/bench`);
        }}
      >
        <Play size={14} /> Start a deposition
      </Button>

      {mine.length > 0 && (
        <ul className="mt-3 pt-3 border-t border-line space-y-1">
          {mine.map((d) => (
            <li key={d.id}>
              <a href={href(`/runbooks/depositions/${d.id}`)} className="text-body text-accent hover:underline">
                {RUNBOOK_STATUS_LABEL[depositionStatusOf(d)]} · <span className="font-num">{d.startedAt.slice(0, 10)}</span> ·{' '}
                <span className="font-num">{d.entries.length}</span> measured ·{' '}
                <span className="font-num">{d.observations.length}</span> observed
              </a>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// ── screen ─────────────────────────────────────────────────────────────

/** This runbook's predictions drawn against what its runs measured. */
function RunbookLedgerFigure({ runbook }: { runbook: Runbook }) {
  const depositions = useStore((s) => s.depositions);
  const tested = new Map(ledgerRows([runbook], depositions).map((r) => [r.prediction.id, r]));
  return (
    <div className="mb-4">
      <IntervalLedger
        title="Predicted and measured values"
        rows={predictionsOf(runbook).map((p) => ({
          key: p.id,
          label: p.label,
          prediction: p,
          lockedAt: runbook.lockedAt ?? null,
          observed: tested.get(p.id)?.observed ?? null,
          held: tested.get(p.id)?.held ?? null,
        }))}
        csvName={`ledger-${runbook.id}`}
      />
    </div>
  );
}

export default function RunbookDetail({ runbookId }: { runbookId: string }) {
  const runbooks = useStore((s) => s.runbooks);
  const depositions = useStore((s) => s.depositions);
  const products = useStore((s) => s.products);
  const strains = useStore((s) => s.strains);
  const plantNamed = usePlantNames();

  const runbook = runbooks.find((r) => r.id === runbookId);
  const product = runbook?.productId ? products.find((p) => p.id === runbook.productId) : undefined;
  const strain = runbook?.strainId ? strains.find((s) => s.id === runbook.strainId) : undefined;

  if (!runbook) {
    return (
      <>
        <PageHeader
          eyebrow="Runbooks"
          title="Runbook not found"
        />
        <Card>
          <EmptyState
            icon={<GitBranch size={22} aria-hidden />}
            title={`No runbook with the id “${runbookId}”`}
            body="The link may be from another project."
            action={<LinkButton to="/runbooks">All runbooks</LinkButton>}
          />
        </Card>
      </>
    );
  }

  const mine = depositions.filter((d) => d.runbookId === runbook.id);
  const status = runbookStatusOf(runbook, mine);
  // An industrial runbook has stages. A study's runbook and Postdoc's have none.
  const stages = stagesOf(runbook);

  return (
    <>
      <PageHeader
        eyebrow="Runbooks"
        title={runbook.title}
        actions={
          <LinkButton to="/runbooks">
            <ArrowRight size={14} className="rotate-180" /> All runbooks
          </LinkButton>
        }
      />

      <div className="flex flex-wrap items-center gap-2 mb-4">
        <span className="chip inline-flex items-center gap-1.5" data-testid="runbook-status">
          <RunbookStatusIcon status={status} size={13} />
          {RUNBOOK_STATUS_LABEL[status]}
        </span>
        {product && <span className="chip text-ink-soft">{product.name}</span>}
        {strain && (
          <a href={href(`/geneos/hosts/${strain.id}`)} className="chip text-ink-soft hover:border-accent/45">
            <FlaskConical size={12} aria-hidden />
            {strain.species && <span className="italic">{strain.species}</span>}
            <span>{strain.name}</span>
          </a>
        )}
      </div>

      <div className="mb-5">
        <StatePanel runbook={runbook} status={status} mine={mine} />
      </div>

      {runbook.note && (
        <Card className="p-4 mb-6">
          <div className="text-caption uppercase tracking-wide text-ink-soft mb-1">Origin</div>
          {/* A revision's note names its original by id; the page names it by its title. */}
          <p className="font-serif text-reading">
            {plainOrigin(runbook.note, plantNamed).replace(/^Revision of (\S+),/, (all, id: string) => {
              const original = runbooks.find((r) => r.id === id);
              return original ? `Revision of “${original.title}”,` : all;
            })}
          </p>
        </Card>
      )}

      {stages.length > 0 && (
        <section className="mb-6" aria-labelledby="band-stages">
          <SectionTitle>
            <span id="band-stages">Stages</span>
          </SectionTitle>
          <Card className="p-4">
            <ol className="space-y-3">
              {stages.map((s, i) => (
                <li key={`${s.name}-${i}`}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-medium leading-snug">{s.name}</span>
                    <span className="text-caption text-ink-soft shrink-0">{s.status}</span>
                  </div>
                  {s.detail && <div className="text-body text-ink-soft mt-0.5 leading-snug">{s.detail}</div>}
                  {s.value && <div className="font-num text-body mt-1">{s.value}</div>}
                </li>
              ))}
            </ol>
          </Card>
        </section>
      )}

      <section className="mb-6" aria-labelledby="band-predictions">
        <SectionTitle right={<LockChip runbook={runbook} />}>
          <span id="band-predictions">Predictions</span>
        </SectionTitle>
        <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-4 mb-4 items-start">
          <PredictionPanel runbook={runbook} />
          <StartDeposition runbook={runbook} mine={mine} />
        </div>
        {predictionsOf(runbook).length > 0 && <RunbookLedgerFigure runbook={runbook} />}
        <Dossier runbook={runbook} />
      </section>
    </>
  );
}
