// A deposition's record: where it is read, closed and compared with its
// runbook. An open one that has no protocol goes back to its bench from here
// (DepositionBench, src/screens/Deposition.tsx).
//
// A closed record opens with the comparison. Measured values sit above
// observations, because the measurements are what can be reconciled and the
// observations are what nobody predicted.
import { useEffect, useMemo, useState } from 'react';
import { Check, ClipboardList, Eye, GitBranch, Ruler } from 'lucide-react';
import { stamp } from '@/lib/proforma';
import { depositionStatusOf, predictionsOf, type Deposition } from '@/lib/studies';
import { liveRunOf, useStore } from '@/store';
import { useRoute } from '@/router';
import { num } from '@/workspace/format';
import { RUNBOOK_STATUS_LABEL } from '@/data/labels';
import { awaitingReadBack, correctedBy } from '@/engine/readings';
import { seriesOf } from '@/engine/series';
import { RunbookStatusIcon } from '@/components/RunbookBits';
import { TimeSeriesPanel } from '@/components/TimeSeriesPanel';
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
  LinkButton,
  Modal,
  PageHeader,
  SectionTitle,
  cx,
} from '@/components/ui';

/** A number with every digit it was recorded with, thousands grouped. */
const exact = (n: number) => n.toLocaleString('en-US', { maximumSignificantDigits: 15 });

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
                    <span className="text-ink-soft">predicted {num(d.predicted, 6)}, measured</span>{' '}
                    <span className="text-ink font-medium">{exact(d.observed)}</span>{' '}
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
                  {num(p.value, 6)} {p.unit}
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
          <div className="text-caption text-ink-soft mt-1 font-num">{stamp(done.at)}</div>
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
            aria-label="Notes on this outcome"
          />
          <div className="flex flex-wrap gap-2 mt-2">
            {(['confirmed', 'refuted', 'inconclusive'] as const).map((o) => (
              <Button
                key={o}
                variant={o === suggestion.outcome ? 'primary' : 'default'}
                // The suggestion's reason is the note of the outcome it was given for, and of no other.
                onClick={() => reconcile(deposition.id, o, note.trim() || (o === suggestion.outcome ? suggestion.why : ''))}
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
  // The runs at the bench in this page's memory: closing a deposition here ends the one that writes into it.
  const runs = useStore((s) => s.runs);
  const closeDeposition = useStore((s) => s.closeDeposition);
  const finishRun = useStore((s) => s.finishRun);
  const toast = useStore((s) => s.toast);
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
  const runbook = runbooks.find((r) => r.id === deposition?.runbookId);
  const protocol = protocols.find((p) => p.id === deposition?.protocolId);

  const measureById = useMemo(
    () => Object.fromEntries((runbook?.measurementSchema ?? []).map((m) => [m.id, m])),
    [runbook],
  );

  if (!deposition && loading) {
    return (
      <>
        <PageHeader eyebrow="Depositions" title="Bench run" />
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
          eyebrow="Depositions"
          title="Deposition not found"
        />
        <Card>
          <EmptyState
            icon={<ClipboardList size={22} aria-hidden />}
            title={`No deposition with the id “${depositionId}”`}
            body="The link may be from another project."
            action={<LinkButton to="/runbooks">All runbooks</LinkButton>}
          />
        </Card>
      </>
    );
  }

  const status = depositionStatusOf(deposition);
  // A number a later entry corrects waits for nothing: the correction stands (engine/readings.ts).
  const unconfirmed = awaitingReadBack(deposition).length;

  return (
    <>
      <PageHeader
        eyebrow="Depositions"
        title={runbook?.title ?? 'Bench run'}
        wrap
        actions={
          <>
            {deposition.protocolId === null && deposition.state !== 'closed' && (
              <LinkButton to={`/runbooks/depositions/${encodeURIComponent(deposition.id)}/bench`} variant="primary" className="min-h-[44px]">
                <Ruler size={14} /> Continue at the bench
              </LinkButton>
            )}
            {deposition.state !== 'closed' && (
              <Button className="min-h-[44px]" data-testid="deposition-close" onClick={() => setClosing(true)}>
                <Check size={14} /> Close the deposition
              </Button>
            )}
            {runbook && (
              <LinkButton to={`/runbooks/${runbook.id}`} className={deposition.state === 'closed' ? undefined : 'min-h-[44px]'}>
                <GitBranch size={14} /> Open the runbook
              </LinkButton>
            )}
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2 mb-4">
        <span className="chip inline-flex items-center gap-1.5">
          <RunbookStatusIcon status={status} size={13} />
          {RUNBOOK_STATUS_LABEL[status]}
        </span>
        <span className="chip text-ink-soft">
          started <span className="font-num">{stamp(deposition.startedAt)}</span>
        </span>
        {deposition.closedAt && (
          <span className="chip text-ink-soft">
            closed <span className="font-num">{stamp(deposition.closedAt)}</span>
          </span>
        )}
        {depositor && (
          <span className="chip text-ink-soft" data-testid="deposition-depositor">
            recorded by {depositor}
          </span>
        )}
        {operatorName && <span className="chip text-ink-soft">operator {operatorName}</span>}
        {deposition.protocolId !== null && (
          <span className="chip text-ink-soft">protocol {protocol?.title ?? deposition.protocolId}</span>
        )}
      </div>

      {unconfirmed > 0 && (
        <div className="mb-4">
          <Callout kind="warn" title={`${unconfirmed} value${unconfirmed === 1 ? '' : 's'} not confirmed`}>
            {deposition.state === 'closed'
              ? `Nobody read ${unconfirmed === 1 ? 'this number' : 'these numbers'} back at the bench. Check ${unconfirmed === 1 ? 'it' : 'them'} before you use ${unconfirmed === 1 ? 'it' : 'them'}.`
              : `Confirm ${unconfirmed === 1 ? 'it' : 'them'} at the bench before you close the deposition.`}
          </Callout>
        </div>
      )}

      {deposition.state === 'closed' && runbook && (
        <section className="mb-6" aria-labelledby="band-reconcile">
          <SectionTitle>
            <span id="band-reconcile">Comparison with the predictions</span>
          </SectionTitle>
          <ReconciliationPanel deposition={deposition} />
        </section>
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
            <p className="text-body text-ink-soft">No measurements.</p>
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
                        {measureById[e.measureId]?.label ?? e.measureId}
                        {linked && <span className="text-caption text-accent"> · linked measurement</span>}
                      </span>
                      <span className="font-num text-body shrink-0">
                        {exact(e.value)} <span className="text-ink-soft text-caption">{e.unit}</span>
                        {newer !== null ? (
                          <span className="text-ink-soft text-caption"> · corrected by a later entry</span>
                        ) : e.confirmed ? (
                          <span className="text-accent text-caption"> · confirmed</span>
                        ) : (
                          <span className="text-signal-warn text-caption"> · unconfirmed</span>
                        )}
                      </span>
                    </div>
                    <div className="text-caption text-ink-soft mt-0.5">
                      <span className="font-num">{e.at.slice(11, 16)} UTC</span>
                      {e.correctedAt && (
                        <>
                          {' '}
                          · corrected at <span className="font-num">{e.correctedAt.slice(11, 16)} UTC</span>
                        </>
                      )}{' '}
                      · entered as &ldquo;{e.raw}&rdquo;
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </section>

      {/* ── time series: where the times are typed while the run is open, and what they drew after ── */}
      {runbook && (deposition.state === 'running' || seriesOf(deposition, runbook).length > 0) && (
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
        {deposition.observations.length > 0 && (
          <p className="text-caption text-ink-soft mb-2 max-w-3xl">Reports that don&rsquo;t match a planned measurement.</p>
        )}
        <Card className="p-4">
          {deposition.observations.length === 0 ? (
            <p className="text-body text-ink-soft">No observations.</p>
          ) : (
            <ul className="space-y-3">
              {deposition.observations.map((o) => (
                <li key={o.id}>
                  <div className="tick tick-user">
                    <p className="font-serif text-reading">{o.raw}</p>
                    <div className="font-num text-caption text-ink-soft mt-0.5">{o.at.slice(11, 16)} UTC</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </section>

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
