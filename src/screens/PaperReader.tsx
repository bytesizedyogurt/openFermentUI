// Paper reader (OF-DES-001 §8.4). The left pane renders the paper with every
// extraction anchored to the exact quoted substring; the right rail lists the
// same records. Selection is synchronised in both directions.
//
// SILENT DROPPING ENDS HERE (OF-BLD-012 §5.4). `locateSpans` finds each
// record's quote with indexOf and, until this increment, a quote that failed
// to anchor simply vanished from the text and sank to the bottom of the rail.
// A section is the paper's own text, so a quote that is not in the paper is
// exactly the record a reviewer needs to look at. So on a fetched paper the rail lists those
// records under their own heading — pending verification — with a link to
// the review card, and the count is in the heading where nobody can miss it.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Loader2,
  MessageSquare,
  Sheet as SheetIcon,
} from 'lucide-react';
import { fieldName, type FieldId } from '@/data/ontology';
import { useStore, provenanceOf, tickClass, type Job } from '@/store';
import { href, navigate } from '@/router';
import { Quantity } from '@/components/QuantityField';
import { ProvenanceLegend, provMeta, type ProvKind } from '@/components/Provenance';
import {
  Button,
  Callout,
  Card,
  EmptyState,
  LinkButton,
  SectionTitle,
  cx,
} from '@/components/ui';
import { locateQuote, type ExtractionRecord, type Paper } from '@/lib/review';
import { fetchSourceName, licenceWords } from '@/lib/intake';
import { idTail, shortCite } from '@/lib/cite';
import { useSheet } from '@/workspace/state';

const STAGE_KEYS = ['fetch', 'parse', 'chunk', 'embed', 'extract'] as const;
const STAGE_LABELS = ['Fetch', 'Parse', 'Chunk', 'Embed', 'Extract'];

interface Span {
  record: ExtractionRecord;
  start: number;
  end: number;
}

/** Locate each quote in the section text; drop overlaps, keep source order. */
function locateSpans(text: string, recs: ExtractionRecord[]): Span[] {
  const found: Span[] = [];
  for (const r of recs) {
    if (!r.quote) continue;
    // The way the service anchors (OF-BLD-012 §2.4 rule 2): normalised on
    // both sides, then mapped back onto the paper's own characters.
    const hit = locateQuote(text, r.quote);
    if (!hit) continue;
    found.push({ record: r, start: hit.start, end: hit.end });
  }
  found.sort((a, b) => a.start - b.start || b.end - a.end);
  const kept: Span[] = [];
  let lastEnd = -1;
  for (const s of found) {
    if (s.start >= lastEnd) {
      kept.push(s);
      lastEnd = s.end;
    }
  }
  return kept;
}

/**
 * Bring a rail row into view inside the rail's own list, the nearest way, and
 * move no other scroller. A row's scrollIntoView scrolls the page as well: beside
 * the sticky rail it stopped a deep link's scroll to the text at the paper's
 * top, and where the rail sits beneath the text it carried the page down to it.
 */
export function revealInList(
  list: { scrollTop: number; getBoundingClientRect(): { top: number; bottom: number } } | null,
  row: { getBoundingClientRect(): { top: number; bottom: number } } | null | undefined,
): void {
  if (!list || !row) return;
  const l = list.getBoundingClientRect();
  const r = row.getBoundingClientRect();
  if (r.top < l.top) list.scrollTop -= l.top - r.top;
  else if (r.bottom > l.bottom) list.scrollTop += r.bottom - l.bottom;
}

function provOf(r: ExtractionRecord): ProvKind {
  return r.status === 'rejected' ? 'rejected' : provenanceOf(r);
}

function markClass(r: ExtractionRecord): string {
  if (r.gold) return 'span-gold';
  if (r.status === 'verified') return 'span-verified';
  return 'span-unverified';
}

function ingestJobFor(jobs: Job[], paperId: string): Job | undefined {
  for (let i = jobs.length - 1; i >= 0; i--) {
    const j = jobs[i];
    if (j.kind !== 'ingest') continue;
    if (j.href?.endsWith(`/${paperId}`) || j.subject === paperId) return j;
  }
  return undefined;
}

function stageLabelOf(paper: Paper, job: Job | undefined): string {
  if (job && job.status === 'running') {
    return STAGE_LABELS[Math.min(job.stageIndex, STAGE_LABELS.length - 1)];
  }
  const key = paper.ingest.startsWith('stage:') ? paper.ingest.slice(6) : 'fetch';
  const idx = Math.max(0, STAGE_KEYS.indexOf(key as (typeof STAGE_KEYS)[number]));
  return STAGE_LABELS[idx];
}

export default function PaperReader({
  paperId,
  spanId,
  sectionId,
  quote,
}: {
  paperId: string;
  /** A record to select and scroll to. */
  spanId?: string;
  /** A section to scroll to — the review card's link to where the extractor read (OF-BLD-012 §7.3). */
  sectionId?: string;
  /**
   * A sentence to find in that section and mark — BioRepo search's link to a
   * passage (OF-BLD-014 §4.4). Found the way span location finds a quote.
   */
  quote?: string;
}) {
  const paper = useStore((s) => s.papers.find((p) => p.id === paperId));
  const records = useStore((s) => s.records);
  const jobs = useStore((s) => s.jobs);
  const unitMode = useStore((s) => s.ui.unitMode);
  const reducedMotion = useStore((s) => s.ui.reducedMotion);
  const setUI = useStore((s) => s.setUI);

  // A plant of this project stands open: a passage read for one of its values leads back to it.
  const project = useStore((s) => s.projectId);
  const fromSheet = useSheet((s) => s.project === project && s.sheet !== null);

  const [activeId, setActiveId] = useState<string | null>(spanId ?? null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [pulseId, setPulseId] = useState<string | null>(null);

  const spanRefs = useRef<Record<string, HTMLElement | null>>({});
  const quoteRef = useRef<HTMLElement | null>(null);
  const rowRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const railListRef = useRef<HTMLDivElement | null>(null);
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});

  const behavior: ScrollBehavior = reducedMotion ? 'auto' : 'smooth';

  const recs = useMemo(() => records.filter((r) => r.paperId === paperId), [records, paperId]);

  const sectionSpans = useMemo(() => {
    const map = new Map<string, Span[]>();
    if (!paper) return map;
    for (const s of paper.sections) {
      map.set(
        s.id,
        locateSpans(
          s.text,
          recs.filter((r) => r.sectionId === s.id),
        ),
      );
    }
    return map;
  }, [paper, recs]);

  /** Rail order follows reading order; records whose quote is missing sink last. */
  const railRecords = useMemo(() => {
    if (!paper) return [] as { record: ExtractionRecord; located: boolean }[];
    const order = new Map<string, number>();
    paper.sections.forEach((s, i) => order.set(s.id, i));
    const offsetOf = (r: ExtractionRecord) => {
      const spans = sectionSpans.get(r.sectionId) ?? [];
      const hit = spans.find((s) => s.record.id === r.id);
      return hit ? hit.start : Number.MAX_SAFE_INTEGER;
    };
    const anchorable = paper.ingest !== 'failed:parse';
    return [...recs]
      .map((record) => ({
        record,
        located: anchorable && offsetOf(record) !== Number.MAX_SAFE_INTEGER,
      }))
      .sort((a, b) => {
        const sa = order.get(a.record.sectionId) ?? 999;
        const sb = order.get(b.record.sectionId) ?? 999;
        if (sa !== sb) return sa - sb;
        return offsetOf(a.record) - offsetOf(b.record);
      });
  }, [paper, recs, sectionSpans]);

  // Each anchored entry's place in the rail, the number its mark carries in the text.
  const railNumber = useMemo(() => {
    const m = new Map<string, number>();
    railRecords.filter((x) => x.located).forEach((x, i) => m.set(x.record.id, i + 1));
    return m;
  }, [railRecords]);

  // Deep link to a sentence (OF-BLD-014 §4.4): where it sits in its section,
  // or null when the section's text does not hold it.
  const quoted = useMemo(() => {
    if (!quote || !sectionId || !paper) return null;
    const section = paper.sections.find((s) => s.id === sectionId);
    if (!section) return null;
    return locateQuote(section.text, quote);
  }, [quote, sectionId, paper]);

  useEffect(() => {
    if (!quoted) return;
    const t = window.setTimeout(() => quoteRef.current?.scrollIntoView({ behavior, block: 'center' }), 60);
    return () => window.clearTimeout(t);
  }, [quoted, paperId, behavior]);

  // A deep link scrolls once, when what it names has drawn: on a fresh load
  // the document's sections and its records arrive after the first render,
  // so each scroll waits for its element and runs again as they arrive.
  const drawn = (paper?.sections.length ?? 0) + recs.length;
  const scrolledTo = useRef<string | null>(null);

  // Deep link to a section: scroll to its heading, nothing selected.
  useEffect(() => {
    if (!sectionId || spanId || quoted) return;
    const key = `${paperId}#${sectionId}`;
    if (scrolledTo.current === key) return;
    const t = window.setTimeout(() => {
      const el = sectionRefs.current[sectionId];
      if (!el) return;
      scrolledTo.current = key;
      el.scrollIntoView({ behavior, block: 'start' });
    }, 60);
    return () => window.clearTimeout(t);
  }, [sectionId, spanId, quoted, paperId, behavior, drawn]);

  // Deep link: select, scroll into view, pulse once. The rail's row comes into
  // view inside the rail's list, and the text's scroll is the page's one scroll.
  // It waits for the text's fonts: a face that arrives after the scroll sets out
  // rewraps the paper and moves the span away from where the scroll ends.
  useEffect(() => {
    if (!spanId) return;
    setActiveId(spanId);
    const key = `${paperId}?${spanId}`;
    if (scrolledTo.current === key) return;
    let live = true;
    const t = window.setTimeout(() => {
      void (document.fonts?.ready ?? Promise.resolve()).then(() => {
        const el = spanRefs.current[spanId];
        if (!live || !el || scrolledTo.current === key) return;
        scrolledTo.current = key;
        revealInList(railListRef.current, rowRefs.current[spanId]);
        el.scrollIntoView({ behavior, block: 'center' });
        setPulseId(spanId);
      });
    }, 60);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [spanId, paperId, behavior, drawn]);

  useEffect(() => {
    if (!pulseId) return;
    const t = window.setTimeout(() => setPulseId(null), 1500);
    return () => window.clearTimeout(t);
  }, [pulseId]);

  const topField = useMemo(() => {
    const counts = new Map<FieldId, number>();
    for (const r of recs) counts.set(r.field, (counts.get(r.field) ?? 0) + 1);
    // The field most of the paper's records name; none for a paper with no record, and the ask then names none.
    let best: FieldId | null = null;
    let bestN = 0;
    for (const [f, n] of counts) {
      if (n > bestN) {
        bestN = n;
        best = f;
      }
    }
    return best;
  }, [recs]);

  if (!paper) {
    return (
      <div className="max-w-2xl">
        <Card className="p-6">
          <EmptyState
            title="No such paper"
            body={`${paperId} is not a document this project holds.`}
            action={<LinkButton to="/biorepo">Back to BioRepo</LinkButton>}
            icon={<AlertTriangle size={22} />}
          />
        </Card>
      </div>
    );
  }

  // ── actions ──────────────────────────────────────────────────────────
  const selectFromText = (id: string) => {
    setActiveId(id);
    rowRefs.current[id]?.scrollIntoView({ behavior, block: 'nearest' });
  };

  const selectFromRail = (id: string) => {
    setActiveId(id);
    spanRefs.current[id]?.scrollIntoView({ behavior, block: 'center' });
  };

  const askQuery = topField
    ? `What does ${paper.id} report for ${fieldName(topField)}, and under what culture conditions?`
    : `Summarise the quantitative claims in ${paper.id} and flag anything still unverified.`;

  const parseFailed = paper.ingest === 'failed:parse';
  const ingesting = paper.ingest.startsWith('stage:');
  const onShelf = paper.ingest === 'shelf';
  const fullText = paper.textSource === 'full-text';
  /** On a fetched paper: the records whose quote the text does not contain. */
  const pending = fullText ? railRecords.filter((x) => !x.located) : [];

  const totalChars = paper.sections.reduce((n, s) => n + s.text.length, 0) || 1;

  // ── left pane ────────────────────────────────────────────────────────
  /**
   * A section's text with the searched sentence marked. Record spans that
   * overlap it stay in the rail and are not drawn inside it; the rest draw
   * as usual on either side.
   */
  const renderWithQuote = (text: string, spans: Span[], q: { start: number; end: number }): ReactNode => {
    const before = spans.filter((sp) => sp.end <= q.start);
    const after = spans
      .filter((sp) => sp.start >= q.end)
      .map((sp) => ({ ...sp, start: sp.start - q.end, end: sp.end - q.end }));
    return [
      <span key="before">{renderWithSpans(text.slice(0, q.start), before)}</span>,
      <mark
        key="quote"
        ref={(el) => {
          quoteRef.current = el;
        }}
        data-testid="quote-mark"
        className="span-active"
        title="The sentence the search found"
      >
        {text.slice(q.start, q.end)}
      </mark>,
      <span key="after">{renderWithSpans(text.slice(q.end), after)}</span>,
    ];
  };

  const renderWithSpans = (text: string, spans: Span[]): ReactNode => {
    if (spans.length === 0) return text;
    const out: ReactNode[] = [];
    let cursor = 0;
    for (const s of spans) {
      if (s.start > cursor) out.push(text.slice(cursor, s.start));
      const r = s.record;
      const isActive = activeId === r.id || hoverId === r.id;
      out.push(
        <mark
          key={r.id}
          id={`span-${r.id}`}
          ref={(el) => {
            spanRefs.current[r.id] = el;
          }}
          role="button"
          tabIndex={0}
          aria-pressed={activeId === r.id}
          aria-label={`Extraction ${r.id}: ${fieldName(r.field)}, ${r.value} ${r.unit}. Select to show in the extraction rail.`}
          title={`${r.id} · ${fieldName(r.field)} · ${r.value} ${r.unit}`}
          className={cx(
            markClass(r),
            isActive && 'span-active',
            pulseId === r.id && 'pulse-once',
            r.status === 'rejected' && 'opacity-60',
            'cursor-pointer',
          )}
          onClick={() => selectFromText(r.id)}
          onMouseEnter={() => setHoverId(r.id)}
          onMouseLeave={() => setHoverId(null)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              selectFromText(r.id);
            }
          }}
        >
          {text.slice(s.start, s.end)}
          {railNumber.has(r.id) && <sup>{railNumber.get(r.id)}</sup>}
        </mark>,
      );
      cursor = s.end;
    }
    if (cursor < text.length) out.push(text.slice(cursor));
    return out;
  };

  const miniMap = (
    <nav
      className="hidden lg:flex w-[14px] shrink-0 sticky top-0 self-start flex-col gap-[2px] h-[62vh] min-h-[280px]"
      aria-label="Section map — extraction density"
    >
      {paper.sections.map((s) => {
        const count = (sectionSpans.get(s.id) ?? []).length;
        const alpha = count === 0 ? 0 : Math.min(0.8, 0.16 + count * 0.14);
        return (
          <button
            key={s.id}
            onClick={() => sectionRefs.current[s.id]?.scrollIntoView({ behavior, block: 'start' })}
            className="w-full rounded-[2px] border border-line hover:border-accent transition-colors"
            style={{
              flexGrow: Math.max(1, s.text.length / totalChars * 100),
              background: alpha === 0 ? 'rgb(var(--surface-1))' : `rgb(var(--accent) / ${alpha})`,
            }}
            title={`${s.heading} — ${count} extraction${count === 1 ? '' : 's'}`}
            aria-label={`Jump to ${s.heading}, ${count} extraction${count === 1 ? '' : 's'}`}
          />
        );
      })}
    </nav>
  );

  const article = (
    <article className="flex-1 min-w-0 max-w-[760px]">
      <div className="mb-3 flex items-center gap-2 text-caption text-ink-soft">
        <a href={href('/biorepo')} className="inline-flex items-center gap-1 hover:text-accent">
          <ArrowLeft size={12} /> BioRepo
        </a>
        <span aria-hidden>/</span>
        <span className="truncate" title={paper.id}>
          {shortCite(paper, 40)}
        </span>
        {fromSheet && (
          <a href={href('/')} className="ml-auto shrink-0 inline-flex items-center gap-1 min-h-[24px] hover:text-accent" data-testid="back-to-sheet">
            <SheetIcon size={13} aria-hidden /> Back to the sheet
          </a>
        )}
      </div>

      <h1 className="font-serif text-page-title font-semibold leading-snug">{paper.title}</h1>

      {(paper.authors.length > 0 || paper.year || paper.journal) && (
        <div className="mt-2 text-body text-ink-soft">
          {[
            paper.authors.length > 0 ? <span key="authors">{paper.authors.join('; ')}</span> : null,
            paper.year ? <span key="year" className="font-num">{paper.year}</span> : null,
            paper.journal ? <span key="journal" className="italic">{paper.journal}</span> : null,
          ]
            .filter((part) => part !== null)
            .flatMap((part, i) => (i === 0 ? [part] : [<span key={`sep-${i}`}>{' · '}</span>, part]))}
        </div>
      )}

      {paper.textSource === 'full-text' && (
        <div className="mt-2 text-caption text-accent flex items-start gap-1.5">
          <span className="inline-block w-[3px] h-3 rounded-[1px] shrink-0 mt-[3px] bg-accent" aria-hidden />
          <span>
            {paper.source === 'paste' ? 'The full text as it was pasted' : `Full text from ${fetchSourceName(paper.source)}`}
            {' · '}
            {licenceWords(paper.licenceClass ?? 'unknown')}
            {paper.license && /^https?:\/\//.test(paper.license) ? (
              <>
                {' · '}
                <a className="underline underline-offset-2" href={paper.license} target="_blank" rel="noreferrer">
                  source page
                </a>
              </>
            ) : paper.license ? (
              <>: {paper.license.trim().replace(/\.+$/, '')}</>
            ) : null}
            .
            The sections below are the document&rsquo;s own words; a record whose quote is not found in
            them is listed in the rail as pending verification.
          </span>
        </div>
      )}

      {onShelf && (
        <div className="mt-4">
          <Callout kind="info" title="Not ingested yet">
            <p className="mb-2">
              <span className="font-num">{paper.id}</span> is still in the ingest queue, so it is not part of
              the searchable corpus and carries no extractions.
            </p>
            <div className="flex gap-2">
              <LinkButton to="/intake/ingest" size="sm">
                Open ingest board
              </LinkButton>
            </div>
          </Callout>
        </div>
      )}

      {ingesting && (
        <div className="mt-4">
          <Callout kind="info" title="Ingest in progress">
            <span className="inline-flex items-center gap-1.5">
              <Loader2 size={13} className="animate-spin" />
              Currently at <strong>{stageLabelOf(paper, ingestJobFor(jobs, paper.id))}</strong>. Extractions
              appear once the pipeline reaches Extract.
            </span>
          </Callout>
        </div>
      )}

      {parseFailed && (
        <div className="mt-4">
          <Callout kind="error" title="Section boundaries not detected — full text unavailable">
            <p className="mb-2">
              The parser could not segment this paper into sections, so extraction spans cannot be anchored.
            </p>
            <div className="flex gap-2">
              <LinkButton to="/intake/ingest" size="sm">
                Open ingest board
              </LinkButton>
            </div>
          </Callout>
        </div>
      )}

      <>
          {quote && sectionId && !paper.sections.some((s) => s.id === sectionId) && (
            <p className="mt-4 text-caption text-signal-warn" data-testid="quote-missing">
              The passage from the search is in section {sectionId} of the fetched text, which this
              reader does not hold.
              Fetch the paper in Intake to read it here.
            </p>
          )}
          {parseFailed ? (
            <section className="mt-4">
              <h2 className="font-serif text-section-title font-semibold mb-1">
                Raw text — unsegmented
              </h2>
              <p className="text-caption text-ink-soft mb-2">
                Recovered character stream from the fetch stage. Headings were not identified, so no
                extraction spans are anchored here.
              </p>
              <div className="card p-3 bg-surface-0 font-num text-caption leading-relaxed whitespace-pre-line max-h-[420px] overflow-y-auto">
                {paper.sections.map((s) => `${s.heading}\n${s.text}`).join('\n\n')}
              </div>
            </section>
          ) : (
            paper.sections.map((s) => (
              <section
                key={s.id}
                ref={(el) => {
                  sectionRefs.current[s.id] = el;
                }}
                className={cx('mt-6 scroll-mt-4', !quote && !spanId && s.id === sectionId && 'border-l-[3px] border-accent bg-accent-wash/40 pl-3 -ml-3 py-1')}
              >
                {!quote && !spanId && s.id === sectionId && (
                  <p className="text-caption text-ink-soft mb-1" data-testid="section-asked">
                    The passage you opened
                  </p>
                )}
                {/* A passage with no heading of its own carries the document's
                    title as one (literature/kit.py); the page's title says it already. */}
                {s.heading !== paper.title && (
                  <h2 className="font-serif text-section-title font-semibold mb-1">{s.heading}</h2>
                )}
                {quote && s.id === sectionId && !quoted && (
                  <p className="text-caption text-signal-warn mb-1" data-testid="quote-missing">
                    The sentence from the search is not in this section&rsquo;s text as shown here. The
                    section is open at its heading.
                  </p>
                )}
                <div className="prose-reading">
                  <p style={{ whiteSpace: 'pre-line' }}>
                    {quoted && s.id === sectionId
                      ? renderWithQuote(s.text, sectionSpans.get(s.id) ?? [], quoted)
                      : renderWithSpans(s.text, sectionSpans.get(s.id) ?? [])}
                  </p>
                </div>
              </section>
            ))
          )}
      </>
    </article>
  );

  // ── right rail ───────────────────────────────────────────────────────
  const rail = (
    <aside className="w-full xl:w-[360px] shrink-0 xl:sticky xl:top-0 self-start flex flex-col gap-3">
      <Card className="p-3">
        <SectionTitle
          right={
            <div
              className="flex rounded-input border border-line overflow-hidden"
              role="group"
              aria-label="Unit display"
            >
              {(['published', 'si'] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setUI({ unitMode: m })}
                  aria-pressed={unitMode === m}
                  className={cx(
                    'px-2 py-[2px] text-[11px]',
                    unitMode === m
                      ? 'bg-accent-wash text-ink font-medium'
                      : 'text-ink-soft hover:text-ink',
                  )}
                >
                  {m === 'published' ? 'Published' : 'SI'}
                </button>
              ))}
            </div>
          }
        >
          Extractions <span className="font-num text-ink-soft">{railRecords.length}</span>
        </SectionTitle>

        {railRecords.length === 0 ? (
          <EmptyState
            title="No extractions yet"
            body={
              parseFailed
                ? 'Nothing can be extracted until the paper parses into sections. Retry the ingest, or continue with abstract-only text from the ingest board.'
                : 'Nothing has been pulled from this paper yet. Extract on the ingest board runs it through the service.'
            }
            action={
              <LinkButton to="/intake/ingest" size="sm">
                Open ingest board
              </LinkButton>
            }
          />
        ) : (
          <div ref={railListRef} className="max-h-[46vh] overflow-y-auto -mx-1 px-1">
            {(fullText ? railRecords.filter((x) => x.located) : railRecords).map(({ record: r, located }) => {
              const p = provOf(r);
              const isActive = activeId === r.id;
              return (
                <button
                  key={r.id}
                  ref={(el) => {
                    rowRefs.current[r.id] = el;
                  }}
                  onClick={() => (located ? selectFromRail(r.id) : setActiveId(r.id))}
                  onMouseEnter={() => setHoverId(r.id)}
                  onMouseLeave={() => setHoverId(null)}
                  onFocus={() => setHoverId(r.id)}
                  onBlur={() => setHoverId(null)}
                  aria-pressed={isActive}
                  title={
                    located
                      ? `Scroll to the quoted span for ${r.id}`
                      : parseFailed
                        ? `${r.id}: spans cannot be anchored while the paper is unparsed`
                        : `${r.id}: the quoted text was not found in this paper's sections`
                  }
                  className={cx(
                    'w-full text-left rounded-input pr-1.5 py-1.5 mb-0.5 border transition-colors',
                    tickClass(p),
                    isActive
                      ? 'border-accent/50 bg-accent-wash'
                      : hoverId === r.id
                        ? 'border-line bg-ink-soft/[0.05]'
                        : 'border-transparent hover:bg-ink-soft/[0.05]',
                  )}
                >
                  <span className="sr-only">{`${provMeta(p).label}. `}</span>
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0 flex-1 truncate">{fieldName(r.field)}</span>
                    <span className="font-num text-caption text-ink-soft" title={r.id}>
                      {idTail(r.id)}
                    </span>
                  </span>
                  <span className="flex items-baseline justify-between gap-2 mt-0.5">
                    <Quantity value={r.value} unit={r.unit} si={r.si} mode={unitMode} />
                    <span className="text-caption text-ink-soft font-num shrink-0">
                      {r.status === 'unverified'
                        ? `conf ${r.confidence.toFixed(2)}`
                        : r.status === 'rejected'
                          ? 'rejected'
                          : r.gold
                            ? 'gold'
                            : 'verified'}
                    </span>
                  </span>
                  {!located && (
                    <span className="mt-1 text-caption text-signal-warn flex items-center gap-1">
                      <AlertTriangle size={11} />
                      {parseFailed ? 'No anchor — paper is unparsed' : 'Quote not located in the text'}
                    </span>
                  )}
                </button>
              );
            })}

            {/* §5.4 — the records the paper's own text does not contain. */}
            {fullText && pending.length > 0 && (
              <section className="mt-3 pt-3 border-t border-line" aria-labelledby="pending-verification">
                <h3
                  id="pending-verification"
                  className="text-caption font-medium text-signal-warn flex items-center gap-1.5 mb-1"
                >
                  <AlertTriangle size={12} aria-hidden />
                  Quote not found in source text — pending verification
                  <span className="font-num ml-auto">{pending.length}</span>
                </h3>
                <p className="text-caption text-ink-soft mb-2">
                  These quotes do not appear verbatim in the document&rsquo;s text as the project holds it.
                  Each stays unverified until a reviewer anchors it to the paper&rsquo;s words or rejects
                  it.
                </p>
                {pending.map(({ record: r }) => {
                  const p = provOf(r);
                  const isActive = activeId === r.id;
                  return (
                    <div
                      key={r.id}
                      className={cx(
                        'rounded-input pr-1.5 py-1.5 mb-0.5 border',
                        tickClass(p),
                        isActive ? 'border-accent/50 bg-accent-wash' : 'border-transparent',
                      )}
                    >
                      <button
                        className="w-full text-left"
                        onClick={() => setActiveId(r.id)}
                        aria-pressed={isActive}
                        title={`${r.id}: the quoted text was not found in this paper's sections`}
                      >
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="min-w-0 flex-1 truncate">{fieldName(r.field)}</span>
                          <span className="font-num text-caption text-ink-soft" title={r.id}>
                            {idTail(r.id)}
                          </span>
                        </span>
                        <span className="flex items-baseline justify-between gap-2 mt-0.5">
                          <Quantity value={r.value} unit={r.unit} si={r.si} mode={unitMode} />
                        </span>
                        {r.quote && (
                          <span className="block mt-1 text-caption text-ink-soft italic line-clamp-2">
                            &ldquo;{r.quote}&rdquo;
                          </span>
                        )}
                      </button>
                      <a
                        href={href(`/guild?record=${encodeURIComponent(r.id)}`)}
                        className="mt-1 inline-flex items-center gap-1 text-caption text-accent hover:underline"
                      >
                        Open review card <ArrowRight size={11} aria-hidden />
                      </a>
                    </div>
                  );
                })}
              </section>
            )}
          </div>
        )}

        <div className="pt-2 mt-2 border-t border-line">
          <ProvenanceLegend />
        </div>
      </Card>

      <Card className="p-3">
        <div className="text-caption uppercase tracking-wide text-ink-soft mb-2">Paper actions</div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            onClick={() =>
              navigate(`/postdoc?q=${encodeURIComponent(askQuery)}&scope=${encodeURIComponent(paper.id)}`)
            }
            title={askQuery}
          >
            <MessageSquare size={13} /> Ask about this paper
          </Button>
        </div>
        <p className="text-caption text-ink-soft mt-2">
          Extract on the ingest board runs extraction through the service.
        </p>
      </Card>
    </aside>
  );

  return (
    <div className="flex flex-col xl:flex-row gap-5 items-start">
      <div className="flex gap-5 items-start w-full min-w-0">
        {miniMap}
        {article}
      </div>
      {rail}
    </div>
  );
}
