// Rendering an AnswerPlan (OF-BLD-007 §8).
//
// THIS COMPONENT IS WHERE ADR-006 BECOMES VISIBLE. The model wrote the sentence
// and cited a record; every number on this screen is read out of that record, or
// out of a claim's typed values (a computed value or a record the service read,
// or the model's own estimate, marked as one with the model that made it), by
// the code below. Nothing here prints model prose containing a quantity,
// because the validator guarantees the prose has none:
//
//   plan says    "Ethanol yield on glucose in cenpk113-7d under anaerobic conditions"  <record id>
//   this renders  Ethanol yield on glucose in cenpk113-7d under anaerobic conditions
//                 <the record's value and unit> · <its provenance> · <its paper>
//
// The provenance tick is the one the rest of the app uses: a claim is evidence,
// and evidence in this system is ticked.
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { AlertTriangle, Crosshair, ExternalLink, HelpCircle, Quote, SearchX } from 'lucide-react';
import type { ExtractionRecord, Paper } from '@/lib/review';
import type { AnswerPlan, Claim, ClaimValue, CoverageMap, Evidence, ModuleRow, Passage, RunbookDraft, TurnContext } from '@/lib/postdoc';
import { taggedPieces } from '@/lib/tags';
import { useStore, provenanceOf } from '@/store';
import { askName } from '@/lib/askName';
import { navigate, href } from '@/router';
import { fmt } from '@/engine/units';
import { ProvenanceBadge, Tick } from './Provenance';
import { ComponentTag } from './ComponentTag';
import { Callout, Card } from './ui';
import { cachedShare, formatCost } from '@/lib/postdoc';
import { PassageQuote } from './PassageQuote';
import { EvidenceCard } from './EvidenceCard';
import { STOPPED_WORDS } from './PlanTrace';
import { depositionPath } from './ReadingOrigin';

/** How an answer read beside the sheet it is about points at it. */
export interface PointsAt {
  /** The refs of the units and streams the record holds. */
  known: ReadonlySet<string>;
  /** Show a thing on the sheet: the one act that moves the drawing. */
  onPoint: (ref: string) => void;
  /** The hand or the keyboard rests on a thing, or leaves it: it lights up on the drawing. */
  onRest?: (ref: string | null, at?: HTMLElement) => void;
  /** The record the answer is about: its values in the answer point too. */
  recordId?: string;
  /** One of its values as the sheet writes it. */
  reads?: (ref: string) => string | null;
}
const Pointing = createContext<PointsAt | null>(null);

/** What a thing in the answer does as the hand or the keyboard comes to it. */
const resting = (at: PointsAt, ref: string) => ({
  onMouseEnter: (e: { currentTarget: HTMLElement }) => at.onRest?.(ref, e.currentTarget),
  onMouseLeave: () => at.onRest?.(null),
  onFocus: (e: { currentTarget: HTMLElement }) => at.onRest?.(ref, e.currentTarget),
  onBlur: () => at.onRest?.(null),
});

/** An answer's own words, each unit and stream of the record it was asked about a button that points at it. */
function Said({ text }: { text: string }) {
  const at = useContext(Pointing);
  if (!at) return <>{text}</>;
  return (
    <>
      {taggedPieces(text, at.known).map((piece, i) =>
        typeof piece === 'string' ? (
          piece
        ) : (
          <button
            key={i}
            type="button"
            className="font-num text-accent underline decoration-dotted underline-offset-2 hover:decoration-solid"
            onClick={() => at.onPoint(piece.ref)}
            {...resting(at, piece.ref)}
            title={at.onRest ? undefined : `Show ${piece.ref.startsWith('unit:') ? 'unit' : 'stream'} ${piece.text} on the sheet`}
            aria-label={`${piece.text}, show on sheet`}
            data-ref={piece.ref}
          >
            {piece.text}
          </button>
        ),
      )}
    </>
  );
}

/** A value of the record in an answer, with its way to the sheet. A value from anywhere else stands as it is. */
function OnSheet({ id, children }: { id: string | null | undefined; children: ReactNode }) {
  const at = useContext(Pointing);
  const head = `sheet:${at?.recordId}:`;
  if (!at?.recordId || !id?.startsWith(head)) return <>{children}</>;
  const ref = id.slice(head.length);
  const { onMouseEnter, onMouseLeave, onFocus, onBlur } = resting(at, ref);
  return (
    <div onMouseEnter={onMouseEnter} onMouseLeave={onMouseLeave} data-testid="answer-value">
      {children}
      <button type="button" className="ml-2.5 mt-0.5 inline-flex items-center gap-1 min-h-[24px] text-caption font-medium text-accent underline decoration-dotted underline-offset-2 hover:decoration-solid" onClick={() => at.onPoint(ref)} onFocus={onFocus} onBlur={onBlur} data-ref={ref}>
        <Crosshair size={12} aria-hidden /> Show on sheet
      </button>
    </div>
  );
}

/** A computed value, written the way the sheet beside it writes it. */
function EvidenceOnSheet({ evidence }: { evidence: Evidence }) {
  const at = useContext(Pointing);
  const head = `sheet:${at?.recordId}:`;
  return <EvidenceCard evidence={evidence} reads={at?.recordId && evidence.id.startsWith(head) ? at.reads?.(evidence.id.slice(head.length)) : null} />;
}

/** What the question pointed at when it was asked, as the service read it, with the way back to it. */
function AskedIn({ context }: { context: TurnContext }) {
  const named = context.refs.map((r) => r.label);
  if (context.trace) named.push('the open trace');
  if (context.probe) named.push('the relation of two things');
  const ref = context.refs[0]?.ref ?? context.trace ?? context.probe?.a ?? null;
  const to = `/sheet/${encodeURIComponent(context.flowsheetId)}${ref ? `?ref=${encodeURIComponent(ref)}` : ''}`;
  return (
    <p className="text-caption text-ink-soft" data-testid="asked-in">
      Asked on{' '}
      <a href={href(to)} className="hover:text-accent underline decoration-dotted underline-offset-2">
        {context.title}
      </a>
      {named.length > 0 && <>, about {named.join(', ')}</>}
      {context.unresolved.length > 0 && <>. Not read: {context.unresolved.join('; ')}</>}
    </p>
  );
}

/** The value, rendered from the record. */
function RecordValue({ record }: { record: ExtractionRecord }) {
  const prov = provenanceOf(record);
  return (
    <Tick p={prov} className="py-1 pl-2.5" title={`${record.id} · ${record.quote}`}>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span className="font-num text-reading text-ink">
          {fmt(record.value)} {record.unit}
        </span>
        <ProvenanceBadge p={prov} compact />
        <button
          className="font-num text-caption text-ink-soft hover:text-accent inline-flex items-center gap-1"
          onClick={() => navigate(`/biorepo/paper/${record.paperId}?span=${record.id}`)}
          title="Open the span in the source"
        >
          {record.id} <ExternalLink size={10} aria-hidden />
        </button>
      </div>
      <div className="text-caption text-ink-soft mt-0.5 line-clamp-2">
        <Quote size={10} className="inline mr-1 -mt-0.5" aria-hidden />
        {record.quote}
      </div>
    </Tick>
  );
}

/**
 * ADR-006: the numbers a claim states, each with where it came from, as the
 * validator typed them. A model's estimate is marked as one wherever it
 * appears: the model that made it and what it rests on, under the assumed mark.
 */
function ClaimValues({ values, carded }: { values: ClaimValue[]; /** The computed values the claim shows on cards of their own, which point at the sheet there. */ carded: string[] }) {
  if (!values.length) return null;
  return (
    <ul className="mt-2 space-y-1" data-testid="claim-values">
      {values.map((v) => {
        const q = v.quantity;
        const o = q.origin;
        const range = q.low != null && q.high != null ? ` (${fmt(q.low)} to ${fmt(q.high)})` : '';
        return (
          <li key={`${v.label}-${v.source ?? 'estimate'}`}>
            <OnSheet id={v.source && !carded.includes(v.source) ? v.source : null}>
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-caption text-ink-soft">{v.label}</span>
            <span className="font-num text-reading text-ink">
              {fmt(q.value)} {q.unit}
              {range}
            </span>
            {o?.kind === 'model-estimate' ? (
              <span className="inline-flex flex-wrap items-baseline gap-1 text-caption text-ink-soft">
                <ProvenanceBadge p="assumed" compact />
                <span>
                  an estimate by {o.by}
                  {o.note ? `, resting on ${o.note}` : ''}
                </span>
              </span>
            ) : (
              <span className="font-num text-caption text-ink-soft">
                {o?.kind === 'record' ? 'record' : 'computed'} {v.source}
              </span>
            )}
            </div>
            </OnSheet>
          </li>
        );
      })}
    </ul>
  );
}

const SUPPORT_NOTE: Record<Claim['support'], string | null> = {
  direct: null,
  inferred: 'Inferred: it follows from the cited records together.',
  unsupported: 'Stated as an absence: the claim names what the project holds none of.',
};

/** OF-BLD-015 §7.2: where a module row lives in the app, when it has a page. */
function rowHref(row: ModuleRow): string {
  const at: Record<string, string> = {
    'runbooks/runbook': `/runbooks/${row.id}`,
    'runbooks/protocol': `/runbooks/protocols/${row.id}`,
    // A deposition's record, and a reading or a released value on it.
    'runbooks/deposition': depositionPath(row.id),
    'fermos/deposition': depositionPath(row.id),
    'runbooks/reading': depositionPath(String(row.detail?.depositionId ?? ''), String(row.detail?.entryId ?? '')),
    'runbooks/measured-evidence': depositionPath(String(row.detail?.depositionId ?? '')),
    'geneos/host': `/geneos/hosts/${row.id}`,
    'geneos/model': '/geneos/model',
    'proforma/scenario': `/proforma/scenario/${row.id}`,
    'primer/lesson': `/primer/${row.id}`,
    'intake/source': `/biorepo/paper/${row.id}`,
    'biorepo/artifact': '/biorepo/artifacts',
    'biorepo/witness-run': '/biorepo/witness',
  };
  return at[`${row.module}/${row.kind}`] ?? `/${row.module === 'home' ? '' : row.module}`;
}

/** The module rows a claim rests on, each with the state the service computed. */
function ModuleRowChips({ refs, rows }: { refs: string[]; rows: Map<string, ModuleRow> }) {
  const cited = refs.map((r) => rows.get(r)).filter((r): r is ModuleRow => Boolean(r));
  if (cited.length === 0) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1" data-testid="claim-module-rows">
      {cited.map((row) => (
        <a
          key={row.ref}
          href={href(rowHref(row))}
          className="text-caption text-ink-soft hover:text-accent inline-flex items-baseline gap-1"
          title={`${row.ref} · ${row.status}`}
        >
          <span className="font-num">{row.module}</span>
          <span className="truncate max-w-[28ch]">{row.label}</span>
          <span className="opacity-70">· {row.state}</span>
        </a>
      ))}
    </div>
  );
}

function ClaimRow({
  claim,
  index,
  passages,
  evidence,
  rows,
}: {
  claim: Claim;
  index: number;
  passages: Map<string, Passage>;
  evidence: Map<string, Evidence>;
  rows: Map<string, ModuleRow>;
}) {
  const records = useStore((s) => s.records);
  const papers = useStore((s) => s.papers);
  const byId = new Map(records.map((r) => [r.id, r]));
  const paperById = new Map(papers.map((p) => [p.id, p]));

  const cited = claim.recordIds.map((id) => byId.get(id)).filter(Boolean) as ExtractionRecord[];
  const citedPapers = claim.paperIds
    .map((id) => paperById.get(id))
    .filter(Boolean) as Paper[];
  const note = SUPPORT_NOTE[claim.support];

  return (
    <li className="py-3 border-b border-line/70 last:border-0">
      <div className="flex items-baseline gap-2.5">
        <span className="font-num text-caption text-ink-soft shrink-0 mt-0.5">{index + 1}</span>
        <div className="min-w-0 flex-1">
          {/* The claim, exactly as written. The service's validator keeps
              numbers out of it. */}
          <p className="text-reading text-ink">
            <Said text={claim.text} />
          </p>

          <ClaimValues values={claim.values ?? []} carded={claim.evidenceIds ?? []} />

          {cited.length > 0 && (
            <div className="mt-2 space-y-1.5">
              {cited.map((record) => (
                <RecordValue key={record.id} record={record} />
              ))}
            </div>
          )}

          {/* OF-BLD-014 §5.4: sentences the claim quotes, checked word for
              word against their passages, and computed values it rests on. */}
          {(claim.passages ?? []).length > 0 && (
            <div className="mt-2 space-y-1.5">
              {(claim.passages ?? []).map((cite) => (
                <PassageQuote key={`${cite.passageId}-${cite.quote}`} cite={cite} passage={passages.get(cite.passageId)} />
              ))}
            </div>
          )}

          {(claim.evidenceIds ?? []).length > 0 && (
            <div className="mt-2 space-y-1.5">
              {(claim.evidenceIds ?? [])
                .map((id) => evidence.get(id))
                .filter((e): e is Evidence => Boolean(e))
                .map((e) => (
                  <OnSheet key={e.id} id={e.id}>
                    <EvidenceOnSheet evidence={e} />
                  </OnSheet>
                ))}
            </div>
          )}

          <ModuleRowChips refs={claim.moduleRefs ?? []} rows={rows} />

          {note && <p className="text-caption text-ink-soft mt-1.5">{note}</p>}

          {citedPapers.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
              {citedPapers.map((paper) => (
                <a
                  key={paper.id}
                  href={href(`/biorepo/paper/${paper.id}`)}
                  className="text-caption text-ink-soft hover:text-accent inline-flex items-baseline gap-1"
                  title={`${paper.title} (${paper.id})`}
                >
                  <span className="truncate max-w-[48ch]">{paper.title}</span>
                </a>
              ))}
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

/** A runbook the agent drafted (OF-BLD-014 §9.2): its numbers were written by the service. */
function DraftCard({ draft }: { draft: RunbookDraft }) {
  const adopt = useStore((s) => s.adoptRunbookDraft);
  // A measure names the prediction it tests; one that tests none holds null or leaves the field out.
  const predictionLabel = (id?: string | null) => draft.predictions.find((p) => p.id === id)?.label ?? 'nothing predicted';
  return (
    <Card className="p-4" data-testid="runbook-draft">
      <div className="text-caption uppercase tracking-wide text-ink-soft">Runbook draft</div>
      <div className="font-serif text-section-title font-semibold">{draft.title}</div>
      <p className="text-caption text-ink-soft mb-2">
        Postdoc chose what to predict and measure; every value and interval below was written by the service from the
        artifact or records each prediction names. Adopting it opens an unlocked research runbook for you to read and lock.
      </p>
      <ul className="space-y-1 text-body">
        {draft.predictions.map((p) => (
          <li key={p.id}>
            <span className="font-medium">{p.label}</span>{' '}
            <span className="font-num">
              {p.kind === 'interval' && p.interval
                ? `${fmt(p.interval.low)} to ${fmt(p.interval.high)}`
                : p.kind === 'bound'
                  ? `at most ${fmt(p.value)}`
                  : fmt(p.value)}{' '}
              {p.unit}
            </span>
            <div className="text-caption text-ink-soft">{p.basis}</div>
          </li>
        ))}
      </ul>
      {draft.measures.length > 0 && (
        <div className="text-caption text-ink-soft mt-2">
          Measured: {draft.measures.map((m) => `${m.label} (${m.unit}, ${m.timepoint}) for ${predictionLabel(m.predictionId)}`).join('; ')}.
        </div>
      )}
      <button
        className="btn btn-primary mt-3"
        onClick={async () => {
          const id = (await askName()) && adopt(draft);
          if (id) navigate(`/runbooks/${id}`);
        }}
      >
        Turn into a runbook
      </button>
    </Card>
  );
}

/**
 * `context` is what the turn was asked about, shown in a line with the way back
 * to it. With `known` and `onPoint` the answer stands beside the sheet of the
 * record it is about: each tag in its words is a button that points there.
 * `beside` is for a panel that says around the answer what was asked and keeps
 * what the answer took to make behind a line.
 */
export function AnswerPlanView({
  plan,
  context,
  known,
  onPoint,
  onRest,
  recordId,
  reads,
  beside = false,
}: Partial<PointsAt> & {
  plan: AnswerPlan;
  context?: TurnContext | null;
  beside?: boolean;
}) {
  const points = useMemo(() => (known && onPoint ? { known, onPoint, onRest, recordId, reads } : null), [known, onPoint, onRest, recordId, reads]);
  return (
    <Pointing.Provider value={points}>
      <Answer plan={plan} context={context ?? null} beside={beside} />
    </Pointing.Provider>
  );
}

function Answer({ plan, context, beside }: { plan: AnswerPlan; context: TurnContext | null; beside: boolean }) {
  const hasClaims = plan.claims.length > 0;
  const passages = new Map((plan.passages ?? []).map((p) => [p.id, p]));
  const evidence = new Map((plan.evidence ?? []).map((e) => [e.id, e]));
  const rows = new Map((plan.rows ?? []).map((r) => [r.ref, r]));
  const toolCalls = (plan.trace ?? []).filter((t) => t.kind === 'tool').length;
  // The loop answered only when its last step is a kept plan; a question no
  // model answered, or an answer that was not a plan, says so (§5.R).
  const last = plan.trace?.[plan.trace.length - 1];
  const answered = last?.kind === 'final' && last.ok;
  const foot = (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1">
      <ComponentTag
        component="Postdoc"
        action={
          last?.kind === 'final' && !last.ok
            ? 'no answer'
            : plan.declined
              ? 'declined'
              : `${plan.claims.length} claim${plan.claims.length === 1 ? '' : 's'}`
        }
      />
      {/* Cost is quiet but present: a person who spends the budget sees each
          question's price. The models, the tokens with their cached share, and
          why the loop stopped sit beside it (OF-BLD-014 §5.4). */}
      <span
        className="font-num text-caption text-ink-soft inline-flex flex-wrap items-center gap-x-1 gap-y-0.5"
        data-testid="plan-footer"
        title={`${plan.usage.inputTokens} in / ${plan.usage.outputTokens} out`}
      >
        {plan.usage.models && plan.usage.models.length > 0 && (
          <>
            {plan.usage.models.join(' → ')}
            <span className="opacity-45">·</span>
          </>
        )}
        {plan.usage.inputTokens.toLocaleString()} tokens in / {plan.usage.outputTokens.toLocaleString()} out
        {/* OF-BLD-014 §3.3: how much of the prompt the cache served. */}
        {cachedShare(plan.usage) !== null && (
          <>
            <span className="opacity-45">·</span>
            <span
              title={`${(plan.usage.cacheReadTokens ?? 0).toLocaleString()} prompt tokens read from the cache, ${(plan.usage.cacheWriteTokens ?? 0).toLocaleString()} written to it`}
            >
              {cachedShare(plan.usage)}% of the prompt cached
            </span>
          </>
        )}
        <span className="opacity-45">·</span>
        {formatCost(plan.usage.costUsd)}
        {plan.trace && plan.trace.length > 0 && (
          <>
            <span className="opacity-45">·</span>
            <span className="font-sans">
              {toolCalls} tool {toolCalls === 1 ? 'call' : 'calls'};{' '}
              {answered ? STOPPED_WORDS[plan.stopped ?? 'done'] : 'no answer came back'}
            </span>
          </>
        )}
      </span>
      {plan.coverage && <CoverageFooter coverage={plan.coverage} />}
    </div>
  );

  return (
    <div className="space-y-4">
      {context && !beside && <AskedIn context={context} />}
      {/* A decline is an ANSWER, and rendered as one. The tone follows
          explainRefusal() in src/engine/units.ts: say what is missing and what
          would establish it. */}
      {plan.declined && (
        // A decline the model chose is an answer. A question no model could
        // take up (no key, a spent budget, an answer cut short on its way)
        // ends on a failed final step, and is titled as a failure.
        <Callout kind="info" title={last?.kind === 'final' && !last.ok ? 'Postdoc could not answer this' : 'Postdoc declined to answer this'}>
          <p className="text-ink">
            <Said text={plan.declined} />
          </p>
          {hasClaims && (
            <p className="text-ink-soft mt-1.5">
              What follows is what the corpus does support, which is less than the question
              asked for.
            </p>
          )}
        </Callout>
      )}

      {hasClaims && (
        <Card className="px-4 py-1">
          <ul>
            {plan.claims.map((claim, i) => (
              <ClaimRow key={claim.id} claim={claim} index={i} passages={passages} evidence={evidence} rows={rows} />
            ))}
          </ul>
        </Card>
      )}

      {!hasClaims && !plan.declined && (
        <Callout kind="info" title="Nothing to show">
          Postdoc returned no claims and no reason. The fault is in the answer.
        </Callout>
      )}

      {/* Gaps are a section of their own: naming what is absent is the answer
          §6 asks for most often. */}
      {plan.runbookDraft && <DraftCard draft={plan.runbookDraft} />}

      {plan.gaps.length > 0 && (
        <section aria-labelledby="plan-gaps">
          <div className="flex items-center gap-2 mb-1.5">
            <SearchX size={beside ? 13 : 15} className="text-ink-soft shrink-0" aria-hidden />
            <span id="plan-gaps" className={beside ? 'of-label' : 'font-medium text-reading'}>
              {beside ? 'What is missing' : 'Gaps in the corpus'}
            </span>
          </div>
          <ul className="space-y-1">
            {plan.gaps.map((gap) => (
              <li key={gap} className="text-body text-ink flex items-baseline gap-2">
                <span className="w-1 h-1 rounded-full bg-ink-soft shrink-0 mt-1.5" aria-hidden />
                <span>
                  <Said text={gap} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* §5: rejections are shown. A rate that climbs is the signal that the
          prompt has drifted, and a person sees it here first. */}
      {plan.rejected > 0 && (
        <div className="rounded-card border border-signal-warn/45 bg-signal-warn/[0.08] p-3">
          <div className="flex items-center gap-2 mb-1">
            <AlertTriangle size={14} className="text-signal-warn shrink-0" aria-hidden />
            <span className="font-medium text-ink">
              <span className="font-num">{plan.rejected}</span>{' '}
              {plan.rejected === 1 ? 'claim was' : 'claims were'} dropped by the validator
            </span>
          </div>
          <p className="text-body text-ink-soft">
            A claim that fails validation is dropped whole. Numbers stand in the record&rsquo;s typed
            values.
          </p>
          <ul className="mt-1.5 space-y-0.5">
            {plan.rejectionReasons.map((reason) => (
              <li key={reason} className="font-num text-caption text-ink-soft">
                {reason}
              </li>
            ))}
          </ul>
        </div>
      )}

      {!beside && (plan.changes?.length ?? 0) > 0 && (
        <p className="text-body" data-testid="answer-changes">
          This answer proposes {inWords(plan.changes!.length)} change{plan.changes!.length === 1 ? '' : 's'} to the run.{' '}
          <a className="text-accent underline decoration-dotted underline-offset-2" href={href(`/sheet/${encodeURIComponent(plan.changes![0].recordId)}`)}>
            Open its sheet to try {plan.changes!.length === 1 ? 'it' : 'them'}
          </a>
        </p>
      )}

      {beside ? (
        <details>
          <summary className="cursor-pointer text-caption text-ink-soft hover:text-ink">What this answer took</summary>
          {foot}
        </details>
      ) : (
        foot
      )}
    </div>
  );
}

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const inWords = (n: number) => WORDS[n] ?? String(n);

/**
 * OF-BLD-015 §7.1: which modules the coverage pass searched and where it
 * found what the question names, with the modules read only in part.
 */
function CoverageFooter({ coverage }: { coverage: CoverageMap }) {
  const found = coverage.modules.filter((m) => m.count > 0);
  const partial = coverage.modules.filter((m) => m.partial);
  return (
    <span className="text-caption text-ink-soft" data-testid="plan-coverage">
      Searched {inWords(coverage.searched)} module{coverage.searched === 1 ? '' : 's'}, found it in {coverage.found ? inWords(coverage.found) : 'none'}
      {found.length > 0 && <>: {found.map((m) => `${m.label} (${m.count})`).join(', ')}</>}
      {partial.length > 0 && (
        <span title={partial.map((m) => `${m.label}: ${m.partial}`).join('\n')}>
          {' '}
          · read in part: {partial.map((m) => m.label).join(', ')}
        </span>
      )}
    </span>
  );
}

/** A question the service took and could not answer. Says exactly what to do. */
export function PostdocDownNotice({ message, remedy }: { message: string; remedy: string }) {
  // A remedy writes a command between backticks; show it as one.
  const parts = remedy.split('`');
  return (
    <Callout kind="error" title={message}>
      <p className="text-ink">
        {parts.map((part, i) =>
          i % 2 === 1 ? (
            <code key={i} className="font-num text-caption bg-surface-1 rounded px-1">
              {part}
            </code>
          ) : (
            part
          ),
        )}
      </p>
      <p className="text-ink-soft mt-1.5 inline-flex items-start gap-1.5">
        <HelpCircle size={13} className="shrink-0 mt-0.5" aria-hidden />
        <span>
          Nothing answers in the service's place, so what you read here is always the service's own.
        </span>
      </p>
    </Callout>
  );
}
