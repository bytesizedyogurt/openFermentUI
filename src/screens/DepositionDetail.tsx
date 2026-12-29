// A Deposition, as a record.
//
// RunMode is where a deposition is written; this is where it is read. The
// distinction matters because a Deposition outlives the session that produced
// it: the run state died with the tab, and this did not. So an open one is
// taken up again from here, at its own bench or its protocol's run (store
// `benchOf`, `resumeDeposition`), and closed here.
//
// The page is organised around the one thing that makes the record worth
// keeping — measured values sit above observations, because the measurements
// are what can be reconciled and the observations are what nobody predicted.
import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, ClipboardList, Eye, FlaskConical, GitBranch, Play, Ruler, Scale as ScaleIcon } from 'lucide-react';
import { predictionsOf, type Deposition } from '@/lib/studies';
import { benchOf, liveRunOf, useStore } from '@/store';
import { href, navigate, useRoute } from '@/router';
import { awaitingReadBack, correctedBy } from '@/engine/readings';
import { ComponentTag } from '@/components/ComponentTag';
import { TimeSeriesPanel } from '@/components/TimeSeriesPanel';
import { ProvenanceBadge, Tick } from '@/components/Provenance';
import { IntervalLedger } from '@/components/figures';
import {
  computeDeltas,
  deltaLabel,
  suggestOutcome,
  unmeasured,
} from '@/engine/reconcile';
import {
  Button,
  Callout,
  Card,
  EmptyState,
  Explain,
  LinkButton,
  Modal,
  PageHeader,
  SectionTitle,
  cx,
} from '@/components/ui';

const STATE_COPY: Record<Deposition['state'], { label: string; note: string; tone: string }> = {
  staged: {
    label: 'Staged',
    note: 'Ready to start. Nothing has been recorded yet.',
    tone: 'text-ink-soft',
  },
  running: {
    label: 'Running',
    note: 'Accepting entries. Corrections are added as new entries.',
    tone: 'text-signal-info',
  },
  closed: {
    label: 'Closed',
    note: 'No new entries can be added.',
    tone: 'text-accent',
  },
};

/**
 * Predicted alongside observed, with the delta.
 *
 * The outcome is proposed here and recorded by a person. 'Refuted' is the
 * valuable one and is styled to say so rather than to apologise: it is the
 * only ground truth the platform ever gets about its own models.
 */
function ReconciliationPanel({ deposition }: { deposition: Deposition }) {
  const runbooks = useStore((s) => s.runbooks);
  const runs = useStore((s) => s.runs);
  const reconcile = useStore((s) => s.reconcileDeposition);
  const runbook = runbooks.find((r) => r.id === deposition.runbookId);
  const [note, setNote] = useState('');

  if (!runbook) return null;
  const deltas = computeDeltas(deposition, runbook);
  const missing = unmeasured(deposition, runbook);
  const deviationCount = Object.values(runs).find((r) => r.depositionId === deposition.id)
    ?.deviations.length ?? 0;
  const suggestion = suggestOutcome(deltas, deviationCount);
  const done = deposition.reconciliation;

  const TONE = {
    confirmed: 'text-accent',
    refuted: 'text-signal-warn',
    inconclusive: 'text-ink-soft',
  } as const;

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2">
        <div className="text-caption uppercase tracking-wide text-ink-soft inline-flex items-center gap-1.5">
          <ScaleIcon size={13} aria-hidden /> Predicted and measured
        </div>
        {done && (
          <span className={cx('chip', TONE[done.outcome])}>{done.outcome}</span>
        )}
      </div>

      {/* The reconciliation drawn, above the table. */}
      {deltas.length > 0 && (
        <div className="mb-3">
          <IntervalLedger
            title="Predicted and measured values"
            rows={deltas.flatMap((d) => {
              // A delta names a prediction of its runbook; one whose prediction the runbook no longer lists draws no row.
              const p = predictionsOf(runbook).find((x) => x.id === d.predictionId);
              return p ? [{ key: d.predictionId, label: d.label, prediction: p, lockedAt: runbook.lockedAt ?? null, observed: { value: d.observed, unit: d.unit }, held: d.held }] : [];
            })}
            csvName={`reconciliation-${deposition.id}`}
          />
        </div>
      )}
      {deltas.length === 0 ? (
        <EmptyState
          title="Nothing to compare"
          body="No measurement in this run matches a prediction in the runbook."
        />
      ) : (
        <ul className="space-y-3">
          {deltas.map((d) => {
            const held = d.held;
            return (
              <li key={d.predictionId}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-body">{d.label}</span>
                  <span className="font-num text-body shrink-0">
                    <span className="text-ink-soft">{d.predicted}</span>
                    <span className="text-ink-soft mx-1.5">→</span>
                    <span className="text-ink font-medium">{d.observed}</span>{' '}
                    <span className="text-ink-soft text-caption">{d.unit}</span>
                    <span className={cx('ml-2', held ? 'text-accent' : 'text-signal-warn')}>
                      {deltaLabel(d)}
                    </span>
                  </span>
                </div>
                {!d.confirmed && (
                  <div className="text-caption text-signal-warn mt-0.5">
                    not confirmed by the operator
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {missing.length > 0 && (
        <div className="mt-3 pt-3 border-t border-line">
          <div className="text-caption uppercase tracking-wide text-ink-soft mb-1">
            Predicted, not measured
          </div>
          <ul className="space-y-0.5">
            {missing.map((p) => (
              <li key={p.id} className="text-caption text-ink-soft">
                <span className="text-ink">{p.label}</span> · predicted{' '}
                <span className="font-num">
                  {p.value} {p.unit}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-caption text-ink-soft mt-1">
            Missing measurements are not counted as failed predictions.
          </p>
        </div>
      )}

      {done ? (
        <div className="mt-3 pt-3 border-t border-line">
          <div className={cx('font-medium', TONE[done.outcome])}>
            Outcome recorded: {done.outcome}
          </div>
          {done.note && <p className="text-body text-ink-soft mt-1">{done.note}</p>}
          <div className="text-caption text-ink-soft mt-1 font-num">{done.at.slice(0, 16).replace('T', ' ')}</div>
        </div>
      ) : (
        <div className="mt-3 pt-3 border-t border-line">
          <div className="text-body text-ink">
            Suggested: <span className={cx('font-medium', TONE[suggestion.outcome])}>{suggestion.outcome}</span>
          </div>
          <p className="text-body text-ink-soft mt-0.5">{suggestion.why}</p>
          <p className="text-caption text-ink-soft mt-1">
            Decide whether deviations during the run make the comparison invalid, then record the outcome.
          </p>
          <textarea
            className="input mt-2"
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Notes on this outcome, such as deviations or equipment problems"
            aria-label="Reconciliation note"
          />
          <div className="flex flex-wrap gap-2 mt-2">
            {(['confirmed', 'refuted', 'inconclusive'] as const).map((o) => (
              <Button
                key={o}
                variant={o === suggestion.outcome ? 'primary' : 'default'}
                onClick={() => reconcile(deposition.id, o, note.trim() || suggestion.why)}
              >
                Record as {o}
              </Button>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}

export default function DepositionDetail({ depositionId }: { depositionId: string }) {
  const depositions = useStore((s) => s.depositions);
  const runbooks = useStore((s) => s.runbooks);
  const protocols = useStore((s) => s.protocols);
  const protocolsRead = useStore((s) => s.protocolsRead);
  const structure = useStore((s) => s.structureObservation);
  // The runs at the bench in this page's memory: the record takes a deposition up again at one, and closes it.
  const runs = useStore((s) => s.runs);
  const resumeDeposition = useStore((s) => s.resumeDeposition);
  const closeDeposition = useStore((s) => s.closeDeposition);
  const finishRun = useStore((s) => s.finishRun);
  const toast = useStore((s) => s.toast);
  const [takingUp, setTakingUp] = useState(false);
  const [scale, setScale] = useState(1);
  const [closing, setClosing] = useState(false);

  const deposition = depositions.find((d) => d.id === depositionId);
  // The operator as Guild's ledger names them.
  const operatorName = useStore((s) => s.guild.people.find((p) => p.id === deposition?.operatorId)?.name);
  // The person who deposited it, as the service stores its row's maker: the one a measurement on its readings names.
  const depositor = useStore((s) => s.depositedBy[depositionId]);
  // The project's rows still on their way from the service.
  const loading = useStore((s) => s.projectId !== null && s.stateSeen === null && s.stateProblem === null);
  // A link to one reading (a run's measurement origin) opens the record at it, marked.
  const marked = useRoute().query.get('entry');
  const markedHere = Boolean(deposition && marked && deposition.entries.some((e) => e.id === marked));
  useEffect(() => {
    if (!markedHere || !marked) return;
    document.querySelector(`[data-entry="${CSS.escape(marked)}"]`)?.scrollIntoView({ block: 'center' });
  }, [markedHere, marked]);
  const evidence = useStore((s) => s.measuredEvidence).filter(
    (e) => e.depositionId === depositionId,
  );
  const runbook = runbooks.find((r) => r.id === deposition?.runbookId);
  const protocol = protocols.find((p) => p.id === deposition?.protocolId);

  const measureById = useMemo(
    () => Object.fromEntries((runbook?.measurementSchema ?? []).map((m) => [m.id, m])),
    [runbook],
  );

  if (!deposition && loading) {
    return (
      <>
        <PageHeader eyebrow="Assay · Deposition" title={depositionId} />
        <p className="text-body text-ink" role="status">
          Loading the project&rsquo;s depositions from the service&hellip;
        </p>
      </>
    );
  }
  if (!deposition) {
    return (
      <>
        <PageHeader
          eyebrow="Assay"
          title="Deposition not found"
          subtitle="This project has no deposition with this id."
        />
        <Card>
          <EmptyState
            icon={<ClipboardList size={22} aria-hidden />}
            title={`No deposition with the id “${depositionId}”`}
            body="Start a deposition from a locked runbook."
            action={<LinkButton to="/runbooks">Open the runbook board</LinkButton>}
          />
        </Card>
      </>
    );
  }

  const state = STATE_COPY[deposition.state];
  // A number a later entry corrects waits for nothing: the correction stands (engine/readings.ts).
  const unconfirmed = awaitingReadBack(deposition).length;
  // Only the readings resume at their own bench; a protocol's steps at the run in this page's memory, or, once a
  // reload or a closed tab ended it, at a run that takes the deposition up again.
  const bench = benchOf(deposition, runs, protocols);

  return (
    <>
      <PageHeader
        eyebrow="Assay · Deposition"
        title={protocol?.title ?? (deposition.protocolId === null ? 'Measurements only' : 'Bench run')}
        subtitle={state.note}
        wrap
        actions={
          <>
            {(bench.kind === 'readings' || bench.kind === 'run') && (
              <LinkButton to={bench.to} variant="primary" className="min-h-[44px]">
                <Ruler size={14} /> Continue at the bench
              </LinkButton>
            )}
            {bench.kind === 'take-up' && (
              <Button variant="primary" className="min-h-[44px]" data-testid="deposition-take-up" onClick={() => setTakingUp(true)}>
                <Play size={14} /> Continue at the bench
              </Button>
            )}
            {deposition.state !== 'closed' && (
              <Button className="min-h-[44px]" data-testid="deposition-close" onClick={() => setClosing(true)}>
                <Check size={14} /> Close the deposition
              </Button>
            )}
            {runbook && (
              <LinkButton to={`/runbooks/${runbook.id}`}>
                <GitBranch size={14} /> {runbook.title}
              </LinkButton>
            )}
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2 mb-4">
        <span className={cx('chip', state.tone)}>{state.label}</span>
        <span className="chip text-ink-soft font-num">{deposition.id}</span>
        <span className="chip text-ink-soft">
          started <span className="font-num">{deposition.startedAt.slice(0, 16).replace('T', ' ')}</span>
        </span>
        {deposition.closedAt && (
          <span className="chip text-ink-soft">
            closed{' '}
            <span className="font-num">{deposition.closedAt.slice(0, 16).replace('T', ' ')}</span>
          </span>
        )}
        {depositor && (
          <span className="chip text-ink-soft" data-testid="deposition-depositor">
            recorded by {depositor}
          </span>
        )}
        {deposition.operatorId === null ? (
          <span className="chip text-ink-soft" title="No one was selected as the operator for this run">
            operator not recorded
          </span>
        ) : (
          <a className="chip text-ink-soft hover:text-accent" href={href(`/guild/people/${deposition.operatorId}`)}>
            operator {operatorName ?? deposition.operatorId}
          </a>
        )}
      </div>

      {bench.kind === 'none' && bench.why === 'no-protocol' && protocolsRead && (
        <div className="mb-4" data-testid="deposition-no-protocol">
          <Callout kind="warn" title="Protocol not found">
            Protocol {deposition.protocolId} is not in this project, so this run can&rsquo;t continue. You can close
            the deposition and compare its measurements with the runbook.
          </Callout>
        </div>
      )}

      {unconfirmed > 0 && (
        <div className="mb-4">
          <Callout kind="warn" title={`${unconfirmed} value${unconfirmed === 1 ? '' : 's'} not confirmed`}>
            The operator did not confirm these values, so a spoken number may have been misheard. Check them before
            you use them.
          </Callout>
        </div>
      )}

      {/* ── measured ─────────────────────────────────────────────────────── */}
      <section className="mb-6" aria-labelledby="band-measured">
        <SectionTitle
          right={<span className="font-num text-caption text-ink-soft">{deposition.entries.length}</span>}
        >
          <span id="band-measured" className="inline-flex items-center gap-2">
            <Ruler size={15} aria-hidden /> Measured
          </span>
        </SectionTitle>
        <Card className="p-4">
          {deposition.entries.length === 0 ? (
            <EmptyState
              title="No measurements"
              body="No reported value matches a planned measurement yet."
            />
          ) : (
            <ul className="space-y-3">
              {deposition.entries.map((e) => {
                const newer = correctedBy(deposition, e);
                const linked = markedHere && e.id === marked;
                return (
                  <li
                    key={e.id}
                    data-testid="deposition-entry"
                    data-entry={e.id}
                    data-confirmed={e.confirmed ? 'true' : 'false'}
                    data-stands={newer === null && e.confirmed ? 'true' : 'false'}
                    data-marked={linked ? 'true' : undefined}
                    className={cx(linked && 'rounded-input border border-accent bg-accent-wash/40 p-2 -m-2')}
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="text-body">
                        {measureById[e.measureId]?.label ?? e.measureId}{' '}
                        {/* The reading's id: a measurement names it as <deposition id>/<entry id>. */}
                        <span className="font-num text-caption text-ink-soft whitespace-nowrap">{e.id}</span>
                        {linked && <span className="text-caption text-accent"> · linked measurement</span>}
                      </span>
                      <span className="font-num text-body shrink-0">
                        {e.value} <span className="text-ink-soft text-caption">{e.unit}</span>
                        {newer !== null ? (
                          <span className="text-ink-soft text-caption">
                            {' '}
                            · corrected by <span className="whitespace-nowrap">{newer}</span>
                          </span>
                        ) : e.confirmed ? (
                          <span className="text-accent text-caption"> · used for comparison</span>
                        ) : (
                          <span className="text-signal-warn text-caption"> · unconfirmed</span>
                        )}
                      </span>
                    </div>
                    <div className="text-caption text-ink-soft mt-0.5">
                      <span className="font-num">{e.at.slice(11, 16)}</span>
                      {e.correctedAt && (
                        <>
                          {' '}
                          · corrected at <span className="font-num">{e.correctedAt.slice(11, 16)}</span>
                        </>
                      )}{' '}
                      · reported as &ldquo;{e.raw}&rdquo;
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </section>

      {/* ── time series ───────────────────────────────── */}
      {runbook && (
        <section className="mb-6" aria-labelledby="band-series">
          <SectionTitle>
            <span id="band-series" className="inline-flex items-center gap-2">
              <Ruler size={15} aria-hidden /> Time series
            </span>
          </SectionTitle>
          <Card className="p-4">
            <TimeSeriesPanel deposition={deposition} runbook={runbook} />
          </Card>
        </section>
      )}

      {/* ── observed ─────────────────────────────────────────────────────── */}
      <section className="mb-6" aria-labelledby="band-observed">
        <SectionTitle
          right={
            <span className="font-num text-caption text-ink-soft">
              {deposition.observations.length}
            </span>
          }
        >
          <span id="band-observed" className="inline-flex items-center gap-2">
            <Eye size={15} aria-hidden /> Observed
          </span>
        </SectionTitle>
        <p className="text-caption text-ink-soft mb-2 max-w-3xl">
          Reports that don&rsquo;t match a planned measurement.{' '}
          <Explain label="About observations">
            Observations are saved word for word. Structured values added later are stored separately, so the original
            text does not change.
          </Explain>
        </p>
        <Card className="p-4">
          {deposition.observations.length === 0 ? (
            <EmptyState
              title="No observations"
              body="Record anything that differs from the plan."
            />
          ) : (
            <ul className="space-y-3">
              {deposition.observations.map((o) => (
                <li key={o.id}>
                  <div className="tick tick-user">
                    <p className="font-serif text-reading">{o.raw}</p>
                    <div className="text-caption text-ink-soft mt-0.5">
                      <span className="font-num">{o.at.slice(11, 16)}</span>
                      {o.structured ? (
                        <>
                          {' · read as '}
                          <span className="text-ink">{o.structured}</span>
                        </>
                      ) : (
                        <>
                          {' · not yet structured'}
                          {deposition.state === 'closed' && (
                            <button
                              className="text-accent hover:underline ml-2"
                              onClick={() =>
                                structure(deposition.id, o.id, 'flagged for follow-up')
                              }
                            >
                              flag for follow-up
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </section>

      {deposition.state === 'closed' && (
        <section className="mb-6" aria-labelledby="band-reconcile">
          <SectionTitle>
            <span id="band-reconcile">Reconciliation</span>
          </SectionTitle>
          <p className="text-caption text-ink-soft mb-2 max-w-3xl">
            Compares measurements with the runbook&rsquo;s predictions.
          </p>
          <ReconciliationPanel deposition={deposition} />
        </section>
      )}

      {evidence.length > 0 && (
        <section className="mb-6" aria-labelledby="band-evidence">
          <SectionTitle
            right={<span className="font-num text-caption text-ink-soft">{evidence.length}</span>}
          >
            <span id="band-evidence">Released to BioRepo</span>
          </SectionTitle>
          <Card className="p-4">
            <div className="mb-2">
              <ProvenanceBadge p="measured" />
            </div>
            <ul className="space-y-3">
              {evidence.map((e) => (
                <li key={e.id}>
                  <Tick p="measured">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="text-body">{e.label}</span>
                      <span className="font-num text-body shrink-0">
                        {e.value} <span className="text-ink-soft text-caption">{e.unit}</span>
                      </span>
                    </div>
                    <div className="text-caption text-ink-soft mt-0.5">
                      {e.conditions.protocolId === null ? (
                        'without a protocol'
                      ) : (
                        <>
                          under {e.conditions.protocolId} at <span className="font-num">{e.conditions.scale}×</span> scale
                        </>
                      )}
                      {e.conditions.strainId && ` · ${e.conditions.strainId}`}
                      {e.deviations.length > 0 &&
                        ` · ${e.deviations.length} deviation${e.deviations.length === 1 ? '' : 's'} logged`}
                      {!e.confirmed && ' · unconfirmed'}
                    </div>
                  </Tick>
                </li>
              ))}
            </ul>
            <Callout kind="info" title="How these records are used">
              Each record includes the conditions of this run. Records from this run are combined with other records
              under the same rules, so one result does not replace a model input by itself.
            </Callout>
          </Card>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <ComponentTag
          component="Deposition"
          action={`${deposition.entries.length} measured · ${deposition.observations.length} observed`}
        />
        {protocol && (
          <a
            href={href(`/runbooks/protocols/${protocol.id}`)}
            className="text-caption text-accent hover:underline inline-flex items-center gap-1"
          >
            <FlaskConical size={12} aria-hidden /> {protocol.title} <ArrowRight size={12} />
          </a>
        )}
      </div>

      {bench.kind === 'take-up' && (
        <Modal open={takingUp} onClose={() => setTakingUp(false)} title="Continue at the bench" width={520}>
          <p className="text-body text-ink mb-3">
            The previous run ended when its page closed. Continue with{' '}
            {bench.protocol.title} v{bench.protocol.currentVersion}:{' '}
            {deposition.state === 'staged'
              ? 'recording starts when you begin.'
              : `its ${deposition.entries.length} measured and ${deposition.observations.length} observed entries are saved. The run opens at the step of the latest entry. Completed steps from the previous run are not marked.`}
          </p>
          <label className="block text-caption text-ink-soft mb-1" htmlFor="take-up-scale">
            Scale relative to the protocol&rsquo;s base batch (from the previous run)
          </label>
          <input
            id="take-up-scale"
            className="input font-num mb-3"
            style={{ minHeight: 44 }}
            type="number"
            min={0.1}
            step={0.1}
            value={scale}
            onChange={(e) => setScale(Math.max(0.1, Number(e.target.value) || 1))}
            aria-label="Scale multiplier"
          />
          <div className="flex justify-end gap-2 flex-wrap">
            <Button className="min-h-[44px]" onClick={() => setTakingUp(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              className="min-h-[44px]"
              data-testid="deposition-take-up-confirm"
              onClick={() => {
                setTakingUp(false);
                const runId = resumeDeposition(deposition.id, scale);
                if (runId) navigate(`/runbooks/protocols/${bench.protocol.id}/run/${runId}`);
                else toast({ text: `Deposition ${deposition.id} can’t continue. It is closed, or its protocol is not in this project.`, kind: 'error' });
              }}
            >
              <Play size={15} /> Continue
            </Button>
          </div>
        </Modal>
      )}

      <Modal open={closing && deposition.state !== 'closed'} onClose={() => setClosing(false)} title="Close this deposition?">
        <p className="text-body text-ink mb-3">
          <span className="font-num">{deposition.entries.length}</span> measurement{deposition.entries.length === 1 ? '' : 's'} and{' '}
          <span className="font-num">{deposition.observations.length}</span> observation{deposition.observations.length === 1 ? '' : 's'} recorded.
          {unconfirmed > 0 && (
            <span className="text-signal-warn">
              {' '}
              {unconfirmed} value{unconfirmed === 1 ? ' was' : 's were'} not read back and will be recorded as unconfirmed.
            </span>
          )}{' '}
          Closing ends any active bench run and prevents new entries. You can then compare the results with the
          runbook.
        </p>
        <div className="flex justify-end gap-2 flex-wrap">
          <Button className="min-h-[44px]" onClick={() => setClosing(false)}>
            Stay open
          </Button>
          <Button
            variant="primary"
            className="min-h-[44px]"
            data-testid="deposition-close-confirm"
            onClick={() => {
              setClosing(false);
              const live = liveRunOf(runs, deposition.id);
              closeDeposition(deposition.id);
              if (live) finishRun(live.id);
              toast({ text: 'Deposition closed. You can now compare it with the runbook', kind: 'success' });
            }}
          >
            <Check size={15} /> Close the deposition
          </Button>
        </div>
      </Modal>
    </>
  );
}
