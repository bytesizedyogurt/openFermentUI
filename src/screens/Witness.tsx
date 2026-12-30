// Intake → Extraction scores. Every number is measured or marked undefined. The scores are
// computed from the reference set as it stands: add a record to it in the review queue and
// they change.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  ScrollText,
  ArrowUpDown,
} from 'lucide-react';
import { locateQuote, type Candidate, type ExtractionRecord, type ReviewDecision } from '@/lib/review';
import type { Quantity } from '@/lib/studies';
import { fieldName, ONTOLOGY, type FieldId } from '@/data/ontology';
import { provenanceOf, useStore } from '@/store';
import { computeRunMetrics, type FieldMetrics } from '@/engine/metrics';
import { convert, fmt, sameFamily, toSI } from '@/engine/units';
import { href } from '@/router';
import { CitationChip } from '@/components/Chip';
import { Unread, useUnread } from '@/components/NoProject';
import { ProvenanceBadge, Tick } from '@/components/Provenance';
import {
  Bar,
  Button,
  Callout,
  Card,
  EmptyState,
  Explain,
  LinkButton,
  PageHeader,
  SectionTitle,
  Sheet,
  cx,
} from '@/components/ui';
import { exportCSV } from '@/lib/csv';
import { OwnerTabs } from '@/components/OwnerTabs';
import { INTAKE_TABS } from '@/data/tabs';

const NO_CANDIDATES: Candidate[] = [];
const NO_DECISIONS: Record<string, ReviewDecision> = {};

const INSUFFICIENT_N = 5;

const OUTCOME_LABEL: Record<string, string> = {
  value_mismatch: 'Value mismatch',
  unit_error: 'Incompatible unit',
  span_error: 'Quote not found',
  miss: 'Missed',
  spurious: 'Rejected value',
};

const OUTCOME_EXPLAIN: Record<string, string> = {
  value_mismatch:
    'The run returned a value for this field, but it does not match the annotation within 2%. Counts as one wrong and one missed.',
  unit_error:
    'The run returned a value for this field, but its unit is not compatible with the annotation. Counts as one wrong and one missed.',
  span_error:
    'The run found a matching value, but its quote was not found in the document text, so the value was refused. Counts as one wrong and one missed.',
  miss: 'The run returned no value for this field. Counts as one missed.',
  spurious:
    'A reviewer rejected this extracted value. Counts as one wrong.',
};

/** Severity colouring for the extracted side of a diff — never a provenance hue. */
function extractedTone(outcome: string): string {
  return outcome === 'value_mismatch' || outcome === 'unit_error'
    ? 'text-signal-warn'
    : 'text-signal-error';
}

// ── span-in-context (local, mirrors the reader's anchoring) ─────────────

interface SpanContext {
  before: string;
  quote: string;
  after: string;
  clipped: boolean;
}

function spanContext(text: string, quote: string, radius = 260): SpanContext | null {
  const hit = quote ? locateQuote(text, quote) : null;
  if (!hit) return null;
  const { start: at, end: qEnd } = hit;
  const start = Math.max(0, at - radius);
  const end = Math.min(text.length, qEnd + radius);
  return {
    before: text.slice(start, at),
    quote: text.slice(at, qEnd),
    after: text.slice(qEnd, end),
    clipped: start > 0 || end < text.length,
  };
}

// ── small display helpers ──────────────────────────────────────────────

const pct = (x: number) => `${(x * 100).toFixed(1)}`;

function MetricValue({ value, defined }: { value: number | null; defined: boolean }) {
  if (!defined || value === null)
    return (
      <span className="font-num text-display leading-tight text-ink-soft" title="Undefined because the denominator is zero">
        —
      </span>
    );
  return (
    <span className="font-num text-display leading-tight">
      {pct(value)}
      <span className="text-section-title text-ink-soft ml-1">%</span>
    </span>
  );
}

// ── mismatch rows ──────────────────────────────────────────────────────

interface MismatchRow {
  key: string;
  outcome: 'value_mismatch' | 'unit_error' | 'span_error' | 'miss' | 'spurious';
  /** A record's field, or the field the service wrote on a false positive (named by `fieldName`). */
  field: string;
  paperId: string;
  recordId?: string;
  gold?: Quantity;
  extracted?: Quantity;
  note?: string;
}

function relativeGap(
  gold: { value: number; unit: string },
  extracted: { value: number; unit: string },
): string | null {
  if (!sameFamily(gold.unit, extracted.unit)) return null;
  try {
    const e = convert(extracted.value, extracted.unit, gold.unit);
    if (gold.value === 0) return null;
    const d = ((e - gold.value) / Math.abs(gold.value)) * 100;
    if (!isFinite(d)) return null;
    return `${d > 0 ? '+' : ''}${d.toFixed(1)}% from the annotation`;
  } catch {
    return null;
  }
}

// ── screen ─────────────────────────────────────────────────────────────

type SortKey = 'field' | 'nGold' | 'precision' | 'recall' | 'f1' | 'topFailure';

/** The records reviewers added to the reference set, by field: what the extracted values are compared with. */
function ReferenceSet({ gold }: { gold: ExtractionRecord[] }) {
  const paperCount = useStore((s) => s.papers.length);
  const byField = useMemo(() => {
    const counts = new Map<FieldId, number>();
    for (const r of gold) counts.set(r.field, (counts.get(r.field) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1]);
  }, [gold]);
  const covered: [string, number, number | null][] = [
    ['Records', gold.length, null],
    ['Papers covered', new Set(gold.map((r) => r.paperId)).size, paperCount],
    ['Fields covered', byField.length, ONTOLOGY.length],
  ];

  return (
    <section className="mt-6">
      <SectionTitle>Reference set</SectionTitle>
      <Card className="p-3">
        {gold.length === 0 ? (
          <p className="text-body text-ink-soft">
            No records in the reference set. To add one, press <span className="kbd">⇧A</span> in the review queue.
          </p>
        ) : (
          <>
            <div className="grid gap-3 grid-cols-3">
              {covered.map(([label, n, of]) => (
                <div key={label}>
                  <div className="text-caption uppercase tracking-wide text-ink-soft">{label}</div>
                  <div className="font-num text-display leading-tight">
                    {n}
                    {of !== null && <span className="text-section-title text-ink-soft ml-1.5">/ {of}</span>}
                  </div>
                </div>
              ))}
            </div>
            <ul className="mt-3 space-y-1.5" aria-label="Records in the reference set by field">
              {byField.map(([f, n]) => (
                <li key={f} className="grid grid-cols-[minmax(0,1fr)_120px_36px] items-center gap-2">
                  <span className="text-body truncate">{fieldName(f)}</span>
                  <Bar value={n} max={byField[0][1]} className="bg-gold" />
                  <span className="font-num text-caption text-right">{n}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>
    </section>
  );
}

export default function Witness() {
  // One extractor runs, so the service sends one run for the project, and none before a document is extracted.
  const run = useStore((s) => s.runOutputs[0]);
  const records = useStore((s) => s.records);
  const gold = useMemo(() => records.filter((r) => r.gold), [records]);
  const papers = useStore((s) => s.papers);
  // The project's candidates nobody has decided: unscored until a reviewer does.
  const overlayCandidates = useStore((s) => s.overlay?.candidates ?? NO_CANDIDATES);
  const overlayRecords = useStore((s) => s.overlay?.records ?? NO_DECISIONS);
  // A candidate a reviewer has decided is a record or a false positive now, not an unscored
  // one.
  const unscored = useMemo(() => {
    const local = new Map(records.map((r) => [r.id, r]));
    return overlayCandidates.filter((c) => {
      if (overlayRecords[c.id]) return false;
      const mine = local.get(c.id);
      return !mine || (mine.status === 'unverified' && !mine.gold);
    });
  }, [overlayCandidates, overlayRecords, records]);

  // The service matches the run with the typed values: a value typed since the page loaded is scored by reading them again.
  const unread = useUnread();
  const hydrateOverlay = useStore((s) => s.hydrateOverlay);
  useEffect(() => {
    if (useStore.getState().overlay) void hydrateOverlay();
  }, [hydrateOverlay]);

  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'nGold', dir: -1 });
  const [tag, setTag] = useState<string>('all');
  const [open, setOpen] = useState<MismatchRow | null>(null);

  const metrics = useMemo(() => (run ? computeRunMetrics(run, records) : null), [run, records]);

  const recordById = useMemo(
    () => new Map<string, ExtractionRecord>(records.map((r) => [r.id, r])),
    [records],
  );

  const mismatches = useMemo<MismatchRow[]>(() => {
    if (!run) return [];
    const out: MismatchRow[] = [];
    for (const res of run.results) {
      if (res.outcome === 'match') continue;
      const rec = recordById.get(res.goldRecordId);
      // The value the run is scored against: a gold value, or a correction (witness.py's reviewed_records).
      const typed = rec?.gold ?? rec?.corrected;
      if (!rec || !typed) continue;
      out.push({
        key: `${run.run}:${res.goldRecordId}`,
        outcome: res.outcome,
        field: rec.field,
        paperId: rec.paperId,
        recordId: rec.id,
        gold: typed,
        extracted: res.extracted ?? undefined,
      });
    }
    for (const fp of run.falsePositives) {
      out.push({
        key: `${run.run}:fp:${fp.id}`,
        outcome: 'spurious',
        field: fp.field,
        paperId: fp.paperId,
        recordId: recordById.has(fp.id) ? fp.id : undefined,
        extracted: fp.extracted,
        note: fp.note,
      });
    }
    return out;
  }, [run, recordById]);

  const tagCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of mismatches) m.set(r.outcome, (m.get(r.outcome) ?? 0) + 1);
    return m;
  }, [mismatches]);

  const visibleMismatches = tag === 'all' ? mismatches : mismatches.filter((r) => r.outcome === tag);

  const sortedFields = useMemo<FieldMetrics[]>(() => {
    if (!metrics) return [];
    const rows = [...metrics.perField];
    rows.sort((a, b) => {
      const dir = sort.dir;
      switch (sort.key) {
        case 'field':
          return fieldName(a.field).localeCompare(fieldName(b.field)) * dir;
        case 'topFailure':
          return a.topFailure.localeCompare(b.topFailure) * dir;
        case 'nGold':
          return (a.nGold - b.nGold) * dir;
        default:
          return (a[sort.key] - b[sort.key]) * dir;
      }
    });
    return rows;
  }, [metrics, sort]);

  const toggleSort = useCallback((key: SortKey) => {
    setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: -1 }));
  }, []);

  const exportScores = () => {
    if (!metrics) return;
    const m = metrics;
    const basis = 'values reviewers typed';
    const rows: unknown[][] = [
      [
        m.run,
        m.run,
        basis,
        'micro (all fields)',
        '',
        m.goldSize,
        m.micro.tp,
        m.micro.fp,
        m.micro.fn,
        m.goldSize > 0 && m.micro.tp + m.micro.fp > 0 ? m.micro.precision.toFixed(4) : 'undefined',
        m.micro.tp + m.micro.fn > 0 ? m.micro.recall.toFixed(4) : 'undefined',
        m.micro.tp + m.micro.fp > 0 && m.micro.tp + m.micro.fn > 0 ? m.micro.f1.toFixed(4) : 'undefined',
        '',
        m.papersCovered,
      ],
    ];
    for (const f of m.perField) {
      const thin = f.nGold < INSUFFICIENT_N;
      rows.push([
        m.run,
        m.run,
        basis,
        'field',
        fieldName(f.field),
        f.nGold,
        f.tp,
        f.fp,
        f.fn,
        thin ? 'insufficient gold data' : f.precision.toFixed(4),
        thin ? 'insufficient gold data' : f.recall.toFixed(4),
        thin ? 'insufficient gold data' : f.f1.toFixed(4),
        f.topFailure,
        '',
      ]);
    }
    exportCSV(
      'openferment-validation-metrics.csv',
      [
        'Run',
        'Run label',
        'Gold basis',
        'Scope',
        'Field',
        'n (gold)',
        'TP',
        'FP',
        'FN',
        'Precision',
        'Recall',
        'F1',
        'Most-common failure',
        'Papers covered',
      ],
      rows,
    );
  };

  // ── states ───────────────────────────────────────────────────────────

  const header = (actions?: ReactNode) => (
    <>
    <PageHeader
      eyebrow="Intake"
      title="Extraction scores"
      subtitle="Precision and recall of the extracted values, against the values reviewers typed."
      actions={actions}
    />
    <OwnerTabs tabs={INTAKE_TABS} />
    </>
  );

  // With no document extracted, or no value a reviewer typed or rejected, there is nothing to score, and the screen
  // shows no number.
  if (!run || !metrics || (metrics.goldSize === 0 && mismatches.length === 0)) {
    return (
      <>
        {header()}
        <Card>
          {unread ? (
            <Unread />
          ) : (
            <EmptyState
              title="No scores yet"
              body={
                run ? (
                  <>
                    {unscored.length > 0 && (
                      <>
                        <span className="font-num">{unscored.length}</span> extracted value
                        {unscored.length === 1 ? ' waits' : 's wait'} for review.{' '}
                      </>
                    )}
                    Scores need values reviewers typed. In the review queue, correct a value, or press{' '}
                    <span className="kbd">⇧A</span> to add one to the reference set.
                  </>
                ) : (
                  'Scores need extracted values and values reviewers typed. Add documents and extract them first.'
                )
              }
              action={run ? <LinkButton to="/guild">Review queue</LinkButton> : <LinkButton to="/intake/ingest">Add documents</LinkButton>}
            />
          )}
        </Card>
        {gold.length > 0 && <ReferenceSet gold={gold} />}
      </>
    );
  }

  // Precision is undefined until a reviewer types a value: rejected values alone would score it as zero.
  const precisionDefined = metrics.goldSize > 0 && metrics.micro.tp + metrics.micro.fp > 0;
  const recallDefined = metrics.micro.tp + metrics.micro.fn > 0;
  const partial = run.results.length < metrics.goldSize;
  const headline: { label: string; value: ReactNode; title: string }[] = [
    {
      label: 'Precision',
      value: <MetricValue value={metrics.micro.precision} defined={precisionDefined} />,
      title: 'The share of the scored extracted values that are correct, over all fields',
    },
    {
      label: 'Recall',
      value: <MetricValue value={metrics.micro.recall} defined={recallDefined} />,
      title: 'The share of the reviewer annotations that were extracted correctly, over all fields',
    },
    {
      label: 'F1 (micro)',
      value: <MetricValue value={metrics.micro.f1} defined={precisionDefined && recallDefined} />,
      title: 'The harmonic mean of precision and recall, over all fields',
    },
    {
      label: 'Reviewer annotations',
      value: <div className="font-num text-display leading-tight">{metrics.goldSize}</div>,
      title: 'Values in the reference set and corrected values',
    },
    {
      label: 'Papers covered',
      value: <div className="font-num text-display leading-tight">{metrics.papersCovered}</div>,
      title: 'Papers with at least one reviewer annotation',
    },
  ];

  return (
    <>
      {header(
        <>
          <Button onClick={exportScores} title="Export the overall scores and the scores by field">
            <Download size={14} /> Export scores CSV
          </Button>
          <LinkButton to="/guild">
            <ScrollText size={14} /> Review queue
          </LinkButton>
        </>,
      )}

      <div className="flex items-center gap-1.5 mb-4 text-caption text-ink-soft">
        {run.models?.length ? `Extracted by ${run.models.join(', then ')}.` : 'The extraction model was not recorded.'}
        <Explain label="About these scores">
          Scores compare extracted values with values in the reference set and with corrected values, on papers that
          have been extracted. Values match if they differ by no more than 2% after unit conversion. Accepted values
          that are not in the reference set are not scored.
        </Explain>
      </div>

      {partial && (
        <div className="mb-4">
          <Callout kind="warn" title="Partial results">
            Not scored: <span className="font-num">{metrics.goldSize - run.results.length}</span> of{' '}
            <span className="font-num">{metrics.goldSize}</span> reviewer annotations. An annotation that is not scored does
            not count as missed.
          </Callout>
        </div>
      )}

      {metrics.goldSize === 0 && (
        <div className="mb-4">
          <Callout kind="warn" title="No reviewer annotations yet">
            Precision and recall are undefined without reviewer annotations. In the review queue, correct values or add
            them to the reference set.
          </Callout>
        </div>
      )}

      {/* ── band 1: headline ─────────────────────────────────────────── */}
      <div className="grid gap-3 grid-cols-5 mb-2">
        {headline.map((h) => (
          <Tick key={h.label} p="gold" className="card py-3 pr-3" title={h.title}>
            <div className="text-caption uppercase tracking-wide text-ink-soft">{h.label}</div>
            {h.value}
          </Tick>
        ))}
      </div>

      <p className="text-caption text-ink-soft mb-6 max-w-4xl">
        <span className="font-num">{metrics.micro.tp}</span> correct,{' '}
        <span className="font-num">{metrics.micro.fp}</span> wrong,{' '}
        <span className="font-num">{metrics.micro.fn}</span> missed. A value mismatch, an incompatible unit or a quote
        not found counts as one wrong and one missed.
      </p>

      {unscored.length > 0 && (
        <div className="mb-6 max-w-4xl">
          <Callout
            kind="info"
            title={`${unscored.length} value${unscored.length === 1 ? '' : 's'} not scored`}
          >
            These values have no reviewer annotation. Decide them in the review queue. A rejected value counts as
            wrong.
          </Callout>
        </div>
      )}

      {/* ── band 2: per-field ────────────────────────────────────────── */}
      <SectionTitle
        right={
          <span className="text-caption text-ink-soft">
            Scores require at least <span className="font-num">{INSUFFICIENT_N}</span> annotations per field
          </span>
        }
      >
        Per-field performance
      </SectionTitle>

      <Card className="overflow-x-auto mb-6">
        {sortedFields.length === 0 ? (
          <EmptyState
            title="No fields scored"
            body="No extracted value has a reviewer annotation."
          />
        ) : (
          <table className="w-full border-collapse" style={{ fontSize: 'var(--table-fs)' }}>
            <caption className="sr-only">
              Precision, recall and F1 by field
            </caption>
            <thead>
              <tr className="border-b border-line">
                {(
                  [
                    ['field', 'Field', false],
                    ['nGold', 'Annotations', true],
                    ['precision', 'Precision', true],
                    ['recall', 'Recall', true],
                    ['f1', 'F1', true],
                    ['topFailure', 'Most common failure', false],
                  ] as [SortKey, string, boolean][]
                ).map(([key, label, numeric]) => (
                  <th
                    key={key}
                    scope="col"
                    className={cx(
                      'text-caption font-medium text-ink-soft px-3 py-2 whitespace-nowrap',
                      numeric ? 'text-right' : 'text-left',
                    )}
                    aria-sort={
                      sort.key === key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'
                    }
                  >
                    <button
                      className="inline-flex items-center gap-1 hover:text-ink"
                      onClick={() => toggleSort(key)}
                      title={`Sort by ${label}`}
                    >
                      {label}
                      {sort.key === key ? (
                        sort.dir === 1 ? (
                          <ArrowUp size={11} />
                        ) : (
                          <ArrowDown size={11} />
                        )
                      ) : (
                        <ArrowUpDown size={11} className="opacity-40" />
                      )}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sortedFields.map((f) => {
                const thin = f.nGold < INSUFFICIENT_N;
                return (
                  <tr key={f.field} className={cx('border-b border-line/70', thin && 'text-ink-soft')}>
                    <td className="px-3 py-1.5">{fieldName(f.field)}</td>
                    <td className="px-3 py-1.5 text-right font-num">{f.nGold}</td>
                    {thin ? (
                      <td className="px-3 py-1.5 text-ink-soft italic" colSpan={3}>
                        Not enough annotations (n &lt; {INSUFFICIENT_N})
                      </td>
                    ) : (
                      <>
                        <td className="px-3 py-1.5 text-right font-num">{pct(f.precision)}%</td>
                        <td className="px-3 py-1.5 text-right font-num">{pct(f.recall)}%</td>
                        <td className="px-3 py-1.5">
                          <span className="flex items-center gap-2 justify-end">
                            <span className="w-16 shrink-0">
                              <Bar value={f.f1} />
                            </span>
                            <span className="font-num w-12 text-right">{pct(f.f1)}%</span>
                          </span>
                        </td>
                      </>
                    )}
                    <td className="px-3 py-1.5">
                      {thin ? (
                        <span className="text-ink-soft">
                          {f.tp + f.fp + f.fn === 0 ? 'not scored' : f.topFailure}
                        </span>
                      ) : (
                        <span title={`${f.tp} correct, ${f.fp} wrong, ${f.fn} missed`}>{f.topFailure}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>

      {/* ── band 3: mismatch browser ─────────────────────────────────── */}
      <SectionTitle
        right={
          tag !== 'all' && (
            <span className="text-caption text-ink-soft font-num">
              {visibleMismatches.length} of {mismatches.length}
            </span>
          )
        }
      >
        Differences
      </SectionTitle>

      {tagCounts.size > 1 && (
        <div className="flex flex-wrap items-center gap-1.5 mb-2">
          <button
            className={cx('chip', tag === 'all' && 'chip-active')}
            onClick={() => setTag('all')}
            aria-pressed={tag === 'all'}
          >
            All <span className="font-num">{mismatches.length}</span>
          </button>
          {Object.keys(OUTCOME_LABEL)
            .filter((k) => (tagCounts.get(k) ?? 0) > 0)
            .map((k) => (
              <button
                key={k}
                className={cx('chip', tag === k && 'chip-active')}
                onClick={() => setTag(k)}
                aria-pressed={tag === k}
                title={OUTCOME_EXPLAIN[k]}
              >
                {OUTCOME_LABEL[k]} <span className="font-num">{tagCounts.get(k)}</span>
              </button>
            ))}
        </div>
      )}

      <Card className="overflow-x-auto">
        {mismatches.length === 0 ? (
          <EmptyState
            title="No differences"
            body="All scored annotations match, and no extracted values were rejected."
          />
        ) : visibleMismatches.length === 0 ? (
          <EmptyState
            title="No matching differences"
            body={`No ${(OUTCOME_LABEL[tag] ?? tag).toLowerCase()} results.`}
            action={<Button onClick={() => setTag('all')}>Show all differences</Button>}
          />
        ) : (
          <table className="w-full border-collapse" style={{ fontSize: 'var(--table-fs)' }}>
            <caption className="sr-only">
              Extracted values that differ from the reviewer annotations
            </caption>
            <thead>
              <tr className="border-b border-line">
                <th scope="col" className="text-left text-caption font-medium text-ink-soft px-3 py-2">
                  Field
                </th>
                <th scope="col" className="text-left text-caption font-medium text-ink-soft px-3 py-2">
                  Annotation
                </th>
                <th scope="col" className="text-left text-caption font-medium text-ink-soft px-3 py-2">
                  Extracted
                </th>
                <th scope="col" className="text-left text-caption font-medium text-ink-soft px-3 py-2">
                  Source
                </th>
                <th scope="col" className="text-left text-caption font-medium text-ink-soft px-3 py-2">
                  Failure
                </th>
                <th scope="col" className="px-3 py-2">
                  <span className="sr-only">Show source</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visibleMismatches.map((m) => (
                <tr
                  key={m.key}
                  className="border-b border-line/70 hover:bg-ink-soft/[0.04] cursor-pointer"
                  onClick={() => setOpen(m)}
                >
                  <td className="px-3 py-1.5">
                    <span className="block truncate max-w-[220px]" title={fieldName(m.field)}>
                      {fieldName(m.field)}
                    </span>
                  </td>
                  <td className="px-3 py-1.5 font-num">
                    {m.gold ? (
                      <span className="text-accent">
                        {fmt(m.gold.value)} {m.gold.unit}
                      </span>
                    ) : (
                      <span className="text-ink-soft">no annotation</span>
                    )}
                  </td>
                  <td className="px-3 py-1.5 font-num">
                    {m.extracted ? (
                      <span className={extractedTone(m.outcome)}>
                        {fmt(m.extracted.value)} {m.extracted.unit}
                      </span>
                    ) : (
                      <span className="text-signal-error">no extracted value</span>
                    )}
                  </td>
                  <td className="px-3 py-1.5">
                    <span onClick={(e) => e.stopPropagation()}>
                      <CitationChip paperId={m.paperId} recordId={m.recordId} />
                    </span>
                  </td>
                  <td className="px-3 py-1.5">
                    <span
                      className={cx(
                        'chip',
                        m.outcome === 'value_mismatch' || m.outcome === 'unit_error'
                          ? 'text-signal-warn border-signal-warn/40'
                          : 'text-signal-error border-signal-error/40',
                      )}
                      title={OUTCOME_EXPLAIN[m.outcome]}
                    >
                      {OUTCOME_LABEL[m.outcome]}
                    </span>
                  </td>
                  <td className="px-3 py-1.5 text-right">
                    <button
                      className="btn btn-sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpen(m);
                      }}
                    >
                      Show source
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      {metrics.goldSize > 0 && <ReferenceSet gold={gold} />}

      {/* ── comparison sheet ─────────────────────────────────────────── */}
      <Sheet
        open={open !== null}
        onClose={() => setOpen(null)}
        width={720}
        title={open ? fieldName(open.field) : 'Source'}
      >
        {open && (
          <ComparisonBody
            row={open}
            record={open.recordId ? recordById.get(open.recordId) : undefined}
            paperSectionText={(() => {
              if (!open.recordId) return null;
              const rec = recordById.get(open.recordId);
              if (!rec) return null;
              const paper = papers.find((p) => p.id === rec.paperId);
              const section = paper?.sections.find((s) => s.id === rec.sectionId);
              return section ? { heading: section.heading, text: section.text } : null;
            })()}
          />
        )}
      </Sheet>
    </>
  );
}

// ── sheet body ─────────────────────────────────────────────────────────

function SpanBlock({
  text,
  quote,
  markClass,
  emptyNote,
}: {
  text: string | null;
  quote: string;
  markClass: string;
  emptyNote: string;
}) {
  const ctx = text ? spanContext(text, quote) : null;
  if (!ctx) {
    return (
      <div className="text-caption text-ink-soft rounded-input border border-line bg-surface-0 p-2">
        {emptyNote}
      </div>
    );
  }
  return (
    <div className="rounded-input border border-line bg-surface-0 p-2 font-serif text-body leading-relaxed max-h-56 overflow-y-auto">
      {ctx.clipped && <span className="text-ink-soft">… </span>}
      {ctx.before}
      <mark className={markClass}>{ctx.quote}</mark>
      {ctx.after}
      {ctx.clipped && <span className="text-ink-soft"> …</span>}
    </div>
  );
}

function ComparisonBody({
  row,
  record,
  paperSectionText,
}: {
  row: MismatchRow;
  record?: ExtractionRecord;
  paperSectionText: { heading: string; text: string } | null;
}) {
  const goldSI = row.gold && typeof row.gold.value === 'number' ? toSI(row.gold.value, row.gold.unit) : null;
  // A categorical value has a string, which converts to nothing and compares to nothing.
  const extracted = row.extracted && typeof row.extracted.value === 'number' ? { value: row.extracted.value, unit: row.extracted.unit } : null;
  const extractedSI = extracted ? toSI(extracted.value, extracted.unit) : null;
  const gap =
    row.gold && extracted && typeof row.gold.value === 'number'
      ? relativeGap({ value: row.gold.value, unit: row.gold.unit }, extracted)
      : null;
  const showExtractedSpan = row.outcome === 'value_mismatch' || row.outcome === 'unit_error' || (row.outcome === 'spurious' && !!record);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={cx(
            'chip',
            row.outcome === 'value_mismatch' || row.outcome === 'unit_error'
              ? 'text-signal-warn border-signal-warn/40'
              : 'text-signal-error border-signal-error/40',
          )}
        >
          {OUTCOME_LABEL[row.outcome]}
        </span>
        <CitationChip paperId={row.paperId} recordId={row.recordId} />
        {record && (
          <a
            href={href(`/biorepo/paper/${record.paperId}?span=${record.id}`)}
            className="text-caption text-accent hover:underline"
          >
            Open in the reader
          </a>
        )}
      </div>

      <p className="text-body text-ink-soft">{OUTCOME_EXPLAIN[row.outcome]}</p>

      <div className="grid sm:grid-cols-2 gap-3">
        {/* gold side */}
        <div className="card p-3">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <div className="text-caption uppercase tracking-wide text-ink-soft">Reviewer annotation</div>
            {row.gold && <ProvenanceBadge p={record ? provenanceOf(record) : 'gold'} compact />}
          </div>
          {row.gold ? (
            <>
              <div className="font-num text-section-title text-accent leading-tight">
                {fmt(row.gold.value)} <span className="text-ink-soft">{row.gold.unit}</span>
              </div>
              {goldSI && goldSI.unit !== row.gold.unit && (
                <div className="font-num text-caption text-ink-soft">
                  = {fmt(goldSI.value)} {goldSI.unit}
                </div>
              )}
            </>
          ) : (
            <div className="text-body text-ink-soft">
              No reviewer annotation.
            </div>
          )}

          {row.gold && (
            <>
              <div className="text-caption uppercase tracking-wide text-ink-soft mt-3 mb-1">
                Source text{paperSectionText ? ` · ${paperSectionText.heading}` : ''}
              </div>
              <SpanBlock
                text={paperSectionText?.text ?? null}
                quote={record?.quote ?? ''}
                markClass="span-gold"
                emptyNote={
                  record
                    ? 'The quote was not found in this paper\u2019s saved text.'
                    : 'No source text is available for this row.'
                }
              />
            </>
          )}
        </div>

        {/* extraction side */}
        <div className="card p-3">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <div className="text-caption uppercase tracking-wide text-ink-soft">
              Extracted value
            </div>
            <ProvenanceBadge p={row.outcome === 'spurious' ? 'rejected' : 'unverified'} compact />
          </div>
          {row.extracted ? (
            <>
              <div
                className={cx('font-num text-section-title leading-tight', extractedTone(row.outcome))}
              >
                {fmt(row.extracted.value)}{' '}
                <span className="text-ink-soft">{row.extracted.unit}</span>
              </div>
              {extractedSI && extractedSI.unit !== row.extracted.unit && (
                <div className="font-num text-caption text-ink-soft">
                  = {fmt(extractedSI.value)} {extractedSI.unit}
                </div>
              )}
              {gap && <div className="text-caption text-ink-soft mt-0.5">{gap}</div>}
            </>
          ) : (
            <div className="text-body text-signal-error">
              No value extracted.
            </div>
          )}

          <div className="text-caption uppercase tracking-wide text-ink-soft mt-3 mb-1">
            Source text used by the run
          </div>
          {showExtractedSpan ? (
            <SpanBlock
              text={paperSectionText?.text ?? null}
              quote={record?.quote ?? ''}
              markClass="span-unverified"
              emptyNote="The quote was not found in the section text."
            />
          ) : (
            <div className="text-caption text-ink-soft rounded-input border border-line bg-surface-0 p-2">
              {row.outcome === 'span_error'
                ? 'The quote returned by the run was not found in the document text and was not saved.'
                : row.outcome === 'miss'
                  ? 'The run returned no value, so there is no source text.'
                  : 'This value is no longer among the extracted values, so its source text is not shown.'}
            </div>
          )}

          {row.note && (
            <p className="text-caption text-ink-soft mt-2">
              <span className="font-medium">Note:</span> {row.note}
            </p>
          )}
        </div>
      </div>

    </div>
  );
}
