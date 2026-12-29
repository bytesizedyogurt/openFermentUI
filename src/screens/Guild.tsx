// Review queue. One record at a time, every decision on the home row. The
// target is twenty records mouse-free in under four minutes, so the keyboard
// path is the primary path and the mouse is the fallback.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Ban,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileDown,
  Gauge,
  Pencil,
  Undo2,
} from 'lucide-react';
import { ONTOLOGY_BY_ID, fieldName } from '@/data/ontology';
import { useStore, provenanceOf, reviewerName } from '@/store';
import { askName, useAsking } from '@/lib/askName';
import {
  blocks,
  decisionToCheck,
  locateQuote,
  paperHeld,
  publishedOf,
  refusalOf,
  writeRefusal,
  type Refusal,
  type DecisionCheck,
  type ExtractionRecord,
} from '@/lib/review';
import { useRoute, href } from '@/router';
import { checkDecision } from '@/lib/intake';
import { fmt } from '@/engine/units';
import { CitationChip } from '@/components/Chip';
import { ProvenanceBadge, type ProvKind } from '@/components/Provenance';
import { QuantityField, type QuantityValue } from '@/components/QuantityField';
import {
  Bar,
  Button,
  Callout,
  Card,
  EmptyState,
  LinkButton,
  PageHeader,
  SectionTitle,
  cx,
} from '@/components/ui';
import { DISCLOSURE, exportText } from '@/lib/csv';

// ── reject reasons (numbered so they are one keystroke away) ────────────

const REASONS: { key: string; label: string; hint: string }[] = [
  { key: 'wrong value', label: 'Wrong value', hint: 'The number does not match the source' },
  { key: 'wrong unit', label: 'Wrong unit', hint: 'The number is correct but the unit is wrong' },
  { key: 'wrong span', label: 'Wrong quote', hint: 'The quote is not where this number comes from' },
  { key: 'not this field', label: 'Not this field', hint: 'The value belongs to a different parameter' },
  { key: 'duplicate', label: 'Duplicate', hint: 'Another record already has this value' },
];

// ── span-in-context ────────────────────────────────────────────────────

interface SpanContext {
  before: string;
  quote: string;
  after: string;
  clippedStart: boolean;
  clippedEnd: boolean;
}

/**
 * Locate the quote inside the section text and return the surrounding
 * paragraph, clipped to a readable window. Returns null when the quote is not
 * present — that is a real failure mode and must be shown, not papered over.
 */
function spanContext(text: string, quote: string, radius = 440): SpanContext | null {
  if (!quote) return null;
  // Located the way the service locates it: a quote the model wrote with 'L-1' still sits in a
  // section that says 'L⁻¹'.
  const hit = locateQuote(text, quote);
  if (!hit) return null;
  const at = hit.start;
  const qEnd = hit.end;

  const paraStart = (() => {
    const i = text.lastIndexOf('\n', at);
    return i < 0 ? 0 : i + 1;
  })();
  const paraEnd = (() => {
    const i = text.indexOf('\n', qEnd);
    return i < 0 ? text.length : i;
  })();

  let start = paraStart;
  let end = paraEnd;
  let clippedStart = false;
  let clippedEnd = false;

  if (at - start > radius) {
    const raw = at - radius;
    const sp = text.indexOf(' ', raw);
    start = sp > -1 && sp < at ? sp + 1 : raw;
    clippedStart = true;
  }
  if (end - qEnd > radius) {
    const raw = qEnd + radius;
    const sp = text.lastIndexOf(' ', raw);
    end = sp > qEnd ? sp : raw;
    clippedEnd = true;
  }

  return {
    before: text.slice(start, at),
    quote: text.slice(at, qEnd),
    after: text.slice(qEnd, end),
    clippedStart,
    clippedEnd,
  };
}

function mmss(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function provOf(r: ExtractionRecord): ProvKind {
  return r.status === 'rejected' ? 'rejected' : provenanceOf(r);
}

/** Key hint rendered on a button — fades once the reviewer is using the keyboard. */
function Hint({ k, faded }: { k: string; faded: boolean }) {
  return (
    <span
      className={cx('kbd transition-opacity duration-500', faded ? 'opacity-30' : 'opacity-100')}
      aria-hidden
    >
      {k}
    </span>
  );
}


// ── screen ─────────────────────────────────────────────────────────────

export default function Guild() {
  const records = useStore((s) => s.records);
  const papers = useStore((s) => s.papers);
  const queue = useStore((s) => s.reviewQueue);
  const index = useStore((s) => s.reviewIndex);
  const startedAt = useStore((s) => s.reviewStartedAt);
  const undoDepth = useStore((s) => s.undoStack.length);
  const startReview = useStore((s) => s.startReview);
  const reviewDecide = useStore((s) => s.reviewDecide);
  const editRecord = useStore((s) => s.editRecord);
  const undoReview = useStore((s) => s.undoReview);
  const advanceReview = useStore((s) => s.advanceReview);
  const focusReview = useStore((s) => s.focusReview);
  const toast = useStore((s) => s.toast);
  // Whether the service is up, which decides what the queue is for.
  const serviceUp = useStore((s) => s.serviceUp);
  // The reader's "pending verification" rail links here with ?record=<id>, and
  // the card it names must be the one on screen.
  const route = useRoute();
  const focusId = route.query.get('record');

  const [origin, setOrigin] = useState<'extract' | 'session'>('extract');
  const [usedKeyboard, setUsedKeyboard] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editBase, setEditBase] = useState<QuantityValue>({ value: 0, unit: '' });
  const [draft, setDraft] = useState<QuantityValue | null>(null);
  const [frozenEnd, setFrozenEnd] = useState<number | null>(null);

  const lastAt = useRef(Date.now());
  const timings = useRef<number[]>([]);

  // `biorepo.write` refuses every decision about a record on a document the project does not
  // hold, so such a record can be reviewed here and never reach the service. A reviewer working
  // towards the project's decisions should not be shown them: with the service up this filter is
  // ON, and the strip says how many it is hiding and why. Off, the queue is everything, and those
  // records are still reviewable in this browser, which keeps the decisions in its outbox.
  //
  // `null` until the reviewer touches the box: the default FOLLOWS the
  // service rather than being copied out of it once, because `serviceUp` is
  // `null` until /api/health answers and an effect that copied it then would
  // land a render too late — after the queue had already been seeded with the
  // records the service will refuse.
  const [filterChoice, setFilterChoice] = useState<boolean | null>(null);
  const keepableOnly = filterChoice ?? serviceUp === true;

  const keepable = useCallback(
    (r: ExtractionRecord) => paperHeld(papers.find((p) => p.id === r.paperId)),
    [papers],
  );

  const waiting = useMemo(() => records.filter((r) => r.status === 'unverified'), [records]);
  /** The unverified values whose paper is not saved here, which are the ones the filter acts on. */
  const unkeepable = useMemo(() => waiting.filter((r) => !keepable(r)).length, [waiting, keepable]);
  const hiddenByFilter = keepableOnly ? unkeepable : 0;

  // Arriving without a queue (deep link, refresh) fills it with everything
  // still unverified, so the screen is never a dead end. Re-run whenever the
  // queue is empty and records change: an overlay that lands after this
  // mounted can bring new candidates to review.
  useEffect(() => {
    if (queue.length > 0) return;
    // Hold until /api/health has answered: what the queue is FOR depends on
    // the answer, and a queue seeded before it arrives is the wrong queue
    // with the filter above it claiming otherwise.
    if (serviceUp === null) return;
    const ids = waiting.filter((r) => !keepableOnly || keepable(r)).map((r) => r.id);
    if (ids.length > 0) {
      startReview(ids);
      setOrigin('session');
    }
  }, [queue.length, waiting, keepable, keepableOnly, serviceUp, startReview]);

  /** Changing what the queue is FOR rebuilds it; the session counters restart with it. */
  const setFilter = useCallback(
    (only: boolean) => {
      setFilterChoice(only);
      const ids = useStore
        .getState()
        .records.filter((r) => r.status === 'unverified')
        .filter((r) => !only || keepable(r))
        .map((r) => r.id);
      startReview(ids);
      setOrigin('session');
    },
    [keepable, startReview],
  );

  // Declared after the seeding effect above so it runs after it in the same
  // flush: the queue exists by the time this looks for the record in it.
  // Once per deep link, not once per queue change: the hash keeps carrying
  // `?record=` after the reviewer has decided that card and moved on, and an
  // overlay landing then (a fetch, an extraction) would snap them back to it.
  const focused = useRef<string | null>(null);
  useEffect(() => {
    if (!focusId || queue.length === 0 || focused.current === focusId) return;
    focused.current = focusId;
    focusReview(focusId);
  }, [focusId, focusReview, queue.length]);

  // On the record, so a card that only changes its place in the queue keeps what is being typed on it.
  const under = queue[index];
  useEffect(() => {
    lastAt.current = Date.now();
    setRejecting(false);
    setEditing(false);
  }, [under]);

  const byId = useMemo(() => new Map(records.map((r) => [r.id, r])), [records]);
  const queueRecords = useMemo(
    () => queue.map((id) => byId.get(id)).filter((r): r is ExtractionRecord => Boolean(r)),
    [queue, byId],
  );

  const complete = queue.length > 0 && index >= queue.length;
  const record = complete ? undefined : byId.get(queue[index]);

  useEffect(() => {
    if (complete && frozenEnd === null) setFrozenEnd(Date.now());
    if (!complete && frozenEnd !== null) setFrozenEnd(null);
  }, [complete, frozenEnd]);

  const elapsed = (frozenEnd ?? Date.now()) - startedAt;

  // ── what the service would say  ───────────────────
  //
  // `biorepo.write` owns the rules; the card asks it rather than mirroring
  // them. Keyed on what a decision about this record would carry, so the
  // question is re-asked when the reviewer edits the value and not when some
  // unrelated part of the store moves. Debounced 300 ms: a reviewer on the
  // home row passes through cards faster than a round trip.
  const reviewer = useStore((s) => s.reviewer);
  const gateKey = record
    ? [record.id, record.status, record.value, record.unit, record.quote, record.gold ? 'gold' : '', reviewer].join('|')
    : '';
  const [checked, setChecked] = useState<{ key: string; accept: DecisionCheck; gold: DecisionCheck }>({
    key: '',
    accept: { ok: true, rule: null, why: null },
    gold: { ok: true, rule: null, why: null },
  });
  // Read inside the effect rather than depended on: these change identity on
  // every store update, and the question only changes when gateKey does.
  const asking = useRef({ record });
  asking.current = { record };
  useEffect(() => {
    if (!serviceUp || !gateKey) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const { record: r } = asking.current;
      const who = reviewerName();
      // Nothing to ask while nobody has said who is deciding: the fallback
      // already says so, and the service would refuse on 'reviewer' anyway.
      if (!r || !who) return;
      void Promise.all([
        checkDecision(decisionToCheck('accept', r, who), controller.signal),
        checkDecision(decisionToCheck('gold', r, who), controller.signal),
      ])
        .then(([accept, gold]) => setChecked({ key: gateKey, accept, gold }))
        // The service went away mid-question. The predicate in review.ts is
        // the fallback and already says something sensible; a reviewer who
        // has decided nothing does not need an error about it.
        .catch(() => undefined);
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [serviceUp, gateKey]);

  // ── decisions ────────────────────────────────────────────────────────

  const recordTiming = useCallback(() => {
    timings.current.push(Date.now() - lastAt.current);
    lastAt.current = Date.now();
  }, []);

  // The gate the shortcuts obey. The buttons are `disabled`; a keystroke is
  // not, and it reaches `decide` directly.
  const blocked = useRef<Partial<Record<'accept' | 'reject' | 'gold', Refusal | null>>>({});

  const decide = useCallback(
    async (action: 'accept' | 'reject' | 'gold', reason?: string) => {
      const target = useStore.getState();
      const id = target.reviewQueue[target.reviewIndex];
      if (!id) return;
      if (blocks(blocked.current[action] ?? null)) {
        toast({ text: blocked.current[action]!.why, kind: 'error' });
        return;
      }
      if (!(reviewerName() ?? (await askName()))) return;
      recordTiming();
      reviewDecide(id, action, reason ? { reason } : undefined);
      setRejecting(false);
      setEditing(false);
    },
    [recordTiming, reviewDecide, toast],
  );

  /** Leave the record undecided and go to the next one, which Undo takes back. */
  const next = useCallback(() => {
    recordTiming();
    advanceReview(1);
  }, [advanceReview, recordTiming]);

  const openEdit = useCallback(() => {
    const state = useStore.getState();
    const target = state.records.find((r) => r.id === state.reviewQueue[state.reviewIndex]);
    if (!target) return;
    // Inline editing is numeric-only; categorical records (kinase_identity,
    // glycan_species) are corrected by rejecting with a reason, not by typing
    // a number into a unit-aware field.
    if (typeof target.value !== 'number') return;
    setEditBase({ value: target.value, unit: target.unit });
    setDraft({ value: target.value, unit: target.unit });
    setRejecting(false);
    setEditing(true);
  }, []);

  const saveEdit = useCallback(
    async (thenAccept: boolean) => {
      const state = useStore.getState();
      const id = state.reviewQueue[state.reviewIndex];
      if (!id || !draft) return;
      const before = state.records.find((r) => r.id === id);
      const changed = !before || before.value !== draft.value || before.unit !== draft.unit;
      // A correction is signed like every decision, and its editor waits as it is for the name.
      if ((changed || thenAccept) && !(reviewerName() ?? (await askName()))) return;
      // A refused correction leaves the record as it was and the editor open:
      // nothing is accepted on a value the reviewer did not mean.
      if (changed && !editRecord(id, draft.value, draft.unit)) return;
      if (thenAccept) {
        recordTiming();
        reviewDecide(id, 'accept');
      } else if (!changed) {
        toast({ text: 'The value was not changed', kind: 'info' });
      }
      setEditing(false);
    },
    [draft, editRecord, recordTiming, reviewDecide, toast],
  );

  const doUndo = useCallback(() => {
    if (useStore.getState().undoStack.length === 0) {
      toast({ text: 'Nothing to undo', kind: 'info' });
      return;
    }
    undoReview();
    timings.current.pop();
    lastAt.current = Date.now();
    setRejecting(false);
    setEditing(false);
  }, [toast, undoReview]);

  // ── keyboard (capture phase, so a key used here stops before the page's own) ─

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (useAsking.getState().answer) return;
      // The editor's own field has the focus while a value is edited, so its Escape is read before the fields' rule.
      if (editing && e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setEditing(false);
        return;
      }
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const own = (fn: () => void) => {
        e.preventDefault();
        e.stopPropagation();
        setUsedKeyboard(true);
        fn();
      };

      if (complete) {
        if (e.key.toLowerCase() === 'u' && undoDepth > 0) own(doUndo);
        return;
      }
      if (!record) return;

      if (editing) return;

      if (rejecting) {
        const n = Number(e.key);
        if (Number.isInteger(n) && n >= 1 && n <= REASONS.length) {
          own(() => void decide('reject', REASONS[n - 1].key));
          return;
        }
        if (e.key === 'Escape' || e.key.toLowerCase() === 'r') {
          own(() => setRejecting(false));
          return;
        }
        return;
      }

      switch (e.key.toLowerCase()) {
        case 'a':
          return own(() => void decide(e.shiftKey ? 'gold' : 'accept'));
        case 'r':
          return own(() => setRejecting(true));
        case 'e':
          return own(openEdit);
        case 'u':
          return own(doUndo);
        case 'j':
          return own(next);
        case 'k':
          return own(() => advanceReview(-1));
        default:
          return;
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [advanceReview, complete, decide, doUndo, editing, next, openEdit, record, rejecting, undoDepth]);

  // ── session log ──────────────────────────────────────────────────────

  const exportLog = () => {
    const med = median(timings.current);
    const lines: string[] = [
      'openFerment: extraction review session log',
      ...DISCLOSURE,
      '',
      `Queue length            ${queue.length}`,
      `Queue position reached  ${index}`,
      `Session duration        ${mmss(elapsed)}`,
      `Median per record       ${med === null ? '—' : `${(med / 1000).toFixed(1)} s`}`,
      '',
      'Queue outcome',
      `  verified              ${queueRecords.filter((r) => r.status === 'verified').length}`,
      `  rejected              ${queueRecords.filter((r) => r.status === 'rejected').length}`,
      `  still unverified      ${queueRecords.filter((r) => r.status === 'unverified').length}`,
      `  corrected             ${queueRecords.filter((r) => r.corrected).length}`,
      `  in reference set      ${queueRecords.filter((r) => r.gold).length}`,
      '',
      '--- Records -------------------------------------------------------',
    ];
    for (const r of queueRecords) {
      const published = publishedOf(r);
      lines.push('');
      lines.push(`[${r.id}] ${fieldName(r.field)} — ${r.paperId} §${r.sectionId}`);
      lines.push(
        `  as published: ${fmt(published.value)} ${published.unit}    SI: ${fmt(published.si.value)} ${published.si.unit}    confidence ${r.confidence.toFixed(2)}`,
      );
      lines.push(
        `  status: ${r.gold ? 'verified · reference set' : r.status}${r.reviewer ? ` (reviewer ${r.reviewer})` : ''}${
          r.rejectReason ? ` — ${r.rejectReason}` : ''
        }`,
      );
      if (r.corrected) {
        lines.push(`  correction: ${fmt(r.corrected.value)} ${r.corrected.unit}`);
      }
      lines.push(
        r.extractorRun
          ? `  origin: extractor run ${r.extractorRun}`
          : '  origin: no extractor run recorded',
      );
      lines.push(`  quote: “${r.quote}”`);
      for (const a of r.audit) {
        const delta =
          a.from !== undefined || a.to !== undefined
            ? `  (${a.from === undefined ? '—' : String(a.from)} → ${a.to === undefined ? '—' : String(a.to)})`
            : '';
        lines.push(`  audit: ${a.at}  ${a.who}  ${a.action}${delta}`);
      }
    }
    lines.push('');
    lines.push("End of log. It lists values extracted from this project's documents and the review");
    lines.push('decisions from one session.');
    exportText('openferment-review-session.txt', lines.join('\n'));
  };

  // ── empty queue ──────────────────────────────────────────────────────

  if (queue.length === 0) {
    // The queue is filled once the service has answered; until then nothing is known to be missing.
    if (serviceUp === null) return <PageHeader title="Review queue" />;
    return (
      <>
        <PageHeader
          title="Review queue"
          subtitle="Compare each extracted value with its source. Accept, edit or reject it."
        />
        <Card className="max-w-2xl">
          <EmptyState
            icon={<ClipboardCheck size={22} />}
            title="No values to review"
            body={
              records.length === 0
                ? 'This project has no extracted values. Add a document in Intake and extract its values.'
                : hiddenByFilter > 0
                  ? `${hiddenByFilter} unverified value${hiddenByFilter === 1 ? ' is' : 's are'} from papers not saved here, so the service cannot save a decision on ${hiddenByFilter === 1 ? 'it' : 'them'}.`
                  : 'Every extracted value in this project has been reviewed.'
            }
            action={
              <div className="flex gap-2">
                <LinkButton to="/intake" variant="primary">
                  Open Intake
                </LinkButton>
                {hiddenByFilter > 0 && <Button onClick={() => setFilter(false)}>Review in this browser</Button>}
                {records.length > 0 && <LinkButton to="/biorepo/witness">Extraction scores</LinkButton>}
              </div>
            }
          />
        </Card>
      </>
    );
  }

  // ── top strip ────────────────────────────────────────────────────────

  const papersInQueue = new Set(queueRecords.map((r) => r.paperId)).size;
  const fieldsInQueue = new Set(queueRecords.map((r) => r.field)).size;

  const topStrip = (
    <Card className="p-3 mb-4">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="min-w-[150px]">
          <div className="text-caption uppercase tracking-wide text-ink-soft">Progress</div>
          <div className="font-num text-section-title leading-tight">
            {Math.min(index + (complete ? 0 : 1), queue.length)} / {queue.length}
          </div>
          <div className="mt-1 w-[150px]">
            <Bar value={index} max={queue.length} />
          </div>
        </div>

        <div className="min-w-[220px] flex-1">
          <div className="text-caption uppercase tracking-wide text-ink-soft">This queue</div>
          <div className="text-body">
            <span className="font-num">{queue.length}</span> value{queue.length === 1 ? '' : 's'} ·{' '}
            <span className="font-num">{papersInQueue}</span> paper{papersInQueue === 1 ? '' : 's'} ·{' '}
            <span className="font-num">{fieldsInQueue}</span> field{fieldsInQueue === 1 ? '' : 's'}
          </div>
          <div className="text-caption text-ink-soft">
            {origin === 'extract'
              ? 'The unverified rows shown in Extracted values.'
              : 'Unverified values in the project.'}
          </div>
          {unkeepable > 0 && (
            <label className="mt-1.5 flex items-start gap-2 text-caption">
              <input
                type="checkbox"
                id="keepable-only"
                checked={keepableOnly}
                onChange={(e) => setFilter(e.target.checked)}
                className="mt-0.5"
              />
              <span className="text-ink-soft">
                Only values whose paper is saved here
                {hiddenByFilter > 0 && (
                  <>
                    {' '}
                    · <span className="font-num">{hiddenByFilter}</span> hidden
                  </>
                )}
              </span>
            </label>
          )}
        </div>

        <Button
          onClick={doUndo}
          disabled={undoDepth === 0}
          title={
            undoDepth === 0
              ? 'Nothing to undo yet'
              : `Undo the last of ${undoDepth} action${undoDepth === 1 ? '' : 's'} and restore the queue position`
          }
        >
          <Undo2 size={14} /> Undo
          <Hint k="U" faded={usedKeyboard} />
        </Button>
      </div>
    </Card>
  );

  // ── queue complete ───────────────────────────────────────────────────

  if (complete) {
    const med = median(timings.current);
    const outcome: { label: string; n: number; tone?: string }[] = [
      { label: 'Verified', n: queueRecords.filter((r) => r.status === 'verified').length, tone: 'text-accent' },
      { label: 'Rejected', n: queueRecords.filter((r) => r.status === 'rejected').length, tone: 'text-signal-error' },
      { label: 'Corrected', n: queueRecords.filter((r) => r.corrected).length },
      { label: 'In reference set', n: queueRecords.filter((r) => r.gold).length, tone: 'text-gold' },
      { label: 'Still unverified', n: queueRecords.filter((r) => r.status === 'unverified').length, tone: 'text-ink-soft' },
    ];

    return (
      <>
        <PageHeader
          title="Review queue"
          subtitle="You have reached the end of the queue."
        />
        {topStrip}

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px] items-start">
          <Card className="p-4">
            <SectionTitle>Session summary</SectionTitle>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mt-3">
              {outcome.map((t) => (
                <div key={t.label} className="rounded-card border border-line p-2.5">
                  <div className={cx('font-num text-display leading-tight', t.tone)}>{t.n}</div>
                  <div className="text-caption text-ink-soft">{t.label}</div>
                </div>
              ))}
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="rounded-card border border-line p-2.5">
                <div className="font-num text-section-title leading-tight">
                  {med === null ? '—' : `${(med / 1000).toFixed(1)} s`}
                </div>
                <div className="text-caption text-ink-soft">
                  Median per record
                  {med === null ? ' — no decisions timed' : ` · ${timings.current.length} timed`}
                </div>
              </div>
              <div className="rounded-card border border-line p-2.5">
                <div className="font-num text-section-title leading-tight">{mmss(elapsed)}</div>
                <div className="text-caption text-ink-soft">Session duration</div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 mt-5 pt-4 border-t border-line">
              <Button onClick={exportLog}>
                <FileDown size={14} /> Export session log
              </Button>
              <LinkButton to="/biorepo/witness" variant="primary">
                <Gauge size={14} /> Extraction scores
              </LinkButton>
              <Button onClick={() => advanceReview(-1)} title="Return to the last record">
                <ChevronLeft size={14} /> Back to the last record
              </Button>
              <LinkButton to="/intake">Back to Intake</LinkButton>
            </div>
          </Card>

          <Card className="p-4">
            <SectionTitle>What changed</SectionTitle>
            <p className="text-body text-ink-soft mb-3">
              Extraction scores are recalculated from the current reference set, so records added here change them.
            </p>
            <div className="space-y-1.5 max-h-[46vh] overflow-y-auto pr-1">
              {queueRecords
                .filter((r) => r.status !== 'unverified' || r.gold)
                .map((r) => (
                  <div
                    key={r.id}
                    className={cx(
                      'rounded-input border border-line px-2 py-1.5',
                      r.gold && 'border-gold/40',
                    )}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-body">{fieldName(r.field)}</span>
                    </div>
                    <div className="flex items-baseline justify-between gap-2 text-caption">
                      <span className="font-num">
                        {fmt(r.value)} {r.unit}
                      </span>
                      <span
                        className={cx(
                          r.gold
                            ? 'text-gold'
                            : r.status === 'verified'
                              ? 'text-accent'
                              : 'text-signal-error',
                        )}
                      >
                        {r.gold ? 'in reference set' : r.status}
                      </span>
                    </div>
                  </div>
                ))}
              {queueRecords.every((r) => r.status === 'unverified' && !r.gold) && (
                <div className="text-body text-ink-soft">
                  No records changed. Every record is still unverified.
                </div>
              )}
            </div>
          </Card>
        </div>
      </>
    );
  }

  // ── missing record (defensive) ───────────────────────────────────────

  if (!record) {
    return (
      <>
        <PageHeader title="Review queue" />
        {topStrip}
        <Card className="p-4 max-w-2xl">
          <Callout kind="warn" title="Record not found">
            <p className="mb-2">
              This record is in the queue but no longer exists in this project. Decisions you already made are saved.
            </p>
            <Button size="sm" onClick={next}>
              Next <ChevronRight size={13} />
            </Button>
          </Callout>
        </Card>
      </>
    );
  }

  // ── the record ───────────────────────────────────────────────────────

  const def = ONTOLOGY_BY_ID[record.field];
  const paper = papers.find((p) => p.id === record.paperId);
  const section = paper?.sections.find((s) => s.id === record.sectionId);
  const ctx = section ? spanContext(section.text, record.quote) : null;
  const prov = provOf(record);
  // What the paper published, which a correction leaves as it is; the
  // correction shows alongside it.
  const published = publishedOf(record);

  // What the service would refuse. The predicate in review.ts is the fallback; while the service is
  // up the card asks it directly (F1.5), so the screen is gated on the rules themselves rather than
  // on a copy. Whose decision it is gets asked at the press, so a name nobody has given yet stops
  // nothing here.
  const signer = reviewer.trim() || 'the reviewer';
  const localAccept = writeRefusal('accept', record, paper, serviceUp, signer);
  const rejectBlocked = writeRefusal('reject', record, paper, serviceUp, signer);
  const localGold = writeRefusal('gold', record, paper, serviceUp, signer);
  const asked = checked.key === gateKey ? checked : null;
  const acceptBlocked = asked ? refusalOf(asked.accept, localAccept) : localAccept;
  const goldBlocked = asked ? refusalOf(asked.gold, localGold) : localGold;
  blocked.current = { accept: acceptBlocked, reject: rejectBlocked, gold: goldBlocked };

  return (
    <>
      <PageHeader
        title="Review queue"
        subtitle="Compare each extracted value with its source. Accept, edit or reject it."
        actions={
          <>
            <Button
              onClick={() => advanceReview(-1)}
              disabled={index === 0}
              title="Previous value, without deciding (K)"
            >
              <ChevronLeft size={14} /> Previous
              <Hint k="K" faded={usedKeyboard} />
            </Button>
            <Button
              onClick={next}
              title="Next value, without deciding (J)"
            >
              Next <ChevronRight size={14} />
              <Hint k="J" faded={usedKeyboard} />
            </Button>
          </>
        }
      />

      {topStrip}

      <p className="sr-only" aria-live="polite">
        {`Record ${index + 1} of ${queue.length}. ${fieldName(record.field)}, ${fmt(record.value)} ${
          record.unit
        }, confidence ${record.confidence.toFixed(2)}, from ${paper?.title ?? 'a paper that is not saved here'}.`}
      </p>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px] items-start">
        {/* ── centre card ────────────────────────────────────────────── */}
        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-serif text-section-title font-semibold">{def.name}</h2>
            <ProvenanceBadge
              p={prov}
              confidence={record.status === 'unverified' ? record.confidence : undefined}
            />
          </div>
          <p className="text-body text-ink-soft mt-1 max-w-2xl">{def.definition}</p>
          <p className="text-caption text-ink-soft mt-1">
            Canonical unit <span className="font-num">{def.canonicalUnit || '(dimensionless)'}</span>
          </p>

          {/* value block */}
          <div className="grid grid-flow-col auto-cols-fr gap-3 mt-4">
            <div className="rounded-card border border-line p-3" data-testid="review-as-published">
              <div className="text-caption uppercase tracking-wide text-ink-soft">As published</div>
              <div className="font-num text-display leading-tight">
                {fmt(published.value)}
                {published.unit && <span className="text-section-title text-ink-soft ml-1">{published.unit}</span>}
              </div>
            </div>
            {record.corrected && (
              <div className="rounded-card border border-accent/45 p-3" data-testid="review-corrected">
                <div className="text-caption uppercase tracking-wide text-ink-soft">Corrected to</div>
                <div className="font-num text-display leading-tight">
                  {fmt(record.corrected.value)}
                  {record.corrected.unit && (
                    <span className="text-section-title text-ink-soft ml-1">{record.corrected.unit}</span>
                  )}
                </div>
              </div>
            )}
            {record.si.unit !== record.unit && (
              <div className="rounded-card border border-line p-3">
                <div className="text-caption uppercase tracking-wide text-ink-soft">
                  {record.corrected ? 'Corrected, in SI units' : 'In SI units'}
                </div>
                <div className="font-num text-display leading-tight">
                  {fmt(record.si.value)}
                  {record.si.unit && (
                    <span className="text-section-title text-ink-soft ml-1">{record.si.unit}</span>
                  )}
                </div>
              </div>
            )}
            <div className="rounded-card border border-line p-3">
              <div className="text-caption uppercase tracking-wide text-ink-soft">Confidence</div>
              <div className="font-num text-display leading-tight">
                {record.confidence.toFixed(2)}
              </div>
              <div className="mt-1.5">
                <Bar
                  value={record.confidence}
                  className={cx(
                    record.confidence < 0.7 && 'bg-signal-warn',
                    record.confidence > 0.85 && 'bg-accent',
                  )}
                />
              </div>
            </div>
          </div>

          {/* inline editor */}
          {editing && (
            <div className="mt-4 rounded-card border border-accent/45 bg-accent-wash/40 p-3 anim-in">
              <div className="text-caption uppercase tracking-wide text-ink-soft mb-1.5">
                Correct the value
              </div>
              <div className="max-w-sm">
                <QuantityField
                  field={record.field}
                  value={editBase}
                  onChange={setDraft}
                  onSubmit={() => saveEdit(true)}
                  autoFocus
                  id={`edit-${record.id}`}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2 mt-3">
                <Button variant="primary" onClick={() => saveEdit(true)} disabled={!draft}>
                  <Check size={14} /> Save &amp; accept
                </Button>
                <Button onClick={() => saveEdit(false)} disabled={!draft}>
                  Save correction only
                </Button>
                <Button onClick={() => setEditing(false)}>
                  Cancel <span className="kbd">Esc</span>
                </Button>
              </div>
              <p className="text-caption text-ink-soft mt-2">
                The original value,{' '}
                <span className="font-num">
                  {fmt(published.value)} {published.unit}
                </span>
                , stays in the audit trail.
              </p>
            </div>
          )}

          {/* span in context */}
          <div className="mt-5 pt-4 border-t border-line">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2">
                <CitationChip paperId={record.paperId} />
                <span className="text-caption text-ink-soft">
                  {paper ? paper.title : 'Source unavailable'}
                  {section && section.heading !== paper?.title ? ` · ${section.heading}` : ''}
                </span>
              </div>
              <a
                href={href(`/biorepo/paper/${record.paperId}?span=${record.id}`)}
                className="text-caption text-accent hover:underline"
              >
                Open in the reader
              </a>
            </div>

            {ctx ? (
              <div className="prose-reading">
                <p style={{ whiteSpace: 'pre-line' }}>
                  {ctx.clippedStart && <span className="text-ink-soft">… </span>}
                  {ctx.before}
                  <mark className="span-unverified">{ctx.quote}</mark>
                  {ctx.after}
                  {ctx.clippedEnd && <span className="text-ink-soft"> …</span>}
                </p>
              </div>
            ) : (
              <Callout kind="warn" title="Quote not found in the section">
                <p className="mb-2">
                  The quoted text was not found in{' '}
                  {section ? (
                    <>
                      <span className="font-serif">{section.heading}</span>
                    </>
                  ) : (
                    <span className="font-num">§{record.sectionId}</span>
                  )}
                  . Reject with <em>Wrong quote</em> unless you can confirm it in the reader.
                </p>
                <div className="font-serif italic rounded-input border border-line bg-surface-0 p-2">
                  “{record.quote}”
                </div>
              </Callout>
            )}
          </div>

        </Card>

        {/* ── right rail: audit + origin ─────────────────────────────── */}
        <Card className="p-4">
          <SectionTitle>Audit trail</SectionTitle>
          {record.audit.length === 0 ? (
            <p className="text-body text-ink-soft">
              No reviews or changes since extraction.
            </p>
          ) : (
            <ol className="space-y-2.5 max-h-[42vh] overflow-y-auto pr-1">
              {record.audit.map((a, i) => (
                <li key={`${a.at}-${i}`} className="border-l border-line pl-2.5">
                  <div className="text-caption font-num text-ink-soft">{a.at}</div>
                  <div className="text-body">
                    <span className="font-medium">{a.who}</span> — {a.action}
                  </div>
                  {(a.from !== undefined || a.to !== undefined) && (
                    <div className="text-caption font-num mt-0.5">
                      <span className="text-ink-soft line-through">
                        {a.from === undefined ? '—' : String(a.from)}
                      </span>
                      <span className="mx-1 text-ink-soft" aria-hidden>
                        →
                      </span>
                      <span className="text-accent">
                        {a.to === undefined ? '—' : String(a.to)}
                      </span>
                    </div>
                  )}
                </li>
              ))}
            </ol>
          )}

          {record.absentFromRun && (
            <p className="text-caption text-ink-soft mt-4 pt-3 border-t border-line" data-testid="absent-from-run">
              The latest extraction did not return this value. Your decision is still saved.
            </p>
          )}

          {(record.organism || record.carbonSource) && (
            <div className="mt-4 pt-3 border-t border-line">
              <div className="text-caption uppercase tracking-wide text-ink-soft mb-1">Context</div>
              {/* What the cells were fed sits alongside the organism, in the
                  paper's own words. */}
              <div className="flex flex-wrap items-baseline gap-x-3">
                {record.organism && <span className="text-body italic">{record.organism}</span>}
                {record.carbonSource && (
                  <span className="text-caption text-ink-soft" data-testid="review-carbon-source">
                    carbon source · <span className="text-body text-ink">{record.carbonSource}</span>
                  </span>
                )}
              </div>
            </div>
          )}
        </Card>
      </div>

      {record.confidence < 0.7 && !editing && (
        <div className="mt-4 max-w-3xl">
          <Callout kind="warn" title="Low confidence">
            Confidence <span className="font-num">{record.confidence.toFixed(2)}</span> is below{' '}
            <span className="font-num">0.70</span>. Check the source text and the unit before accepting.
          </Callout>
        </div>
      )}

      {/* ── action bar, away while the editor has its own ─────────────── */}
      <div className={cx('sticky bottom-0 mt-4 z-20', editing && 'hidden')}>
        <Card className="p-3">
          {rejecting ? (
            <div className="anim-in">
              <div className="text-caption uppercase tracking-wide text-ink-soft mb-2">
                Reason for rejecting
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {REASONS.map((r, i) => (
                  <button
                    key={r.key}
                    className="chip hover:bg-signal-error/10 hover:border-signal-error/40"
                    onClick={() => decide('reject', r.key)}
                    title={r.hint}
                  >
                    <span className="kbd">{i + 1}</span>
                    {r.label}
                  </button>
                ))}
                <Button onClick={() => setRejecting(false)}>
                  Cancel <span className="kbd">Esc</span>
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                onClick={() => decide('accept')}
                disabled={blocks(acceptBlocked)}
                title={acceptBlocked?.why ?? 'Accept this value as verified (A)'}
              >
                <Check size={14} /> Accept
                <Hint k="A" faded={usedKeyboard} />
              </Button>
              <Button
                onClick={() => setRejecting(true)}
                disabled={blocks(rejectBlocked)}
                title={rejectBlocked?.why ?? 'Reject and select a reason (R)'}
              >
                <Ban size={14} /> Reject
                <Hint k="R" faded={usedKeyboard} />
              </Button>
              <Button
                onClick={openEdit}
                title="Correct the value (E)"
              >
                <Pencil size={14} /> Edit value
                <Hint k="E" faded={usedKeyboard} />
              </Button>
              <Button
                onClick={() => decide('gold')}
                disabled={blocks(goldBlocked)}
                title={goldBlocked?.why ?? 'Accept this value and add it to the reference set used for extraction scores (⇧A)'}
              >
                <Award size={14} /> Add to reference set
                <Hint k="⇧A" faded={usedKeyboard} />
              </Button>
            </div>
          )}
          {!rejecting && (rejectBlocked || acceptBlocked || goldBlocked) && (
            <p className="text-caption text-ink-soft mt-2" data-testid="gold-blocked">
              {rejectBlocked
                ? `Decisions are unavailable for this record: ${rejectBlocked.why}`
                : acceptBlocked
                  ? `Accept and Add to reference set are unavailable: ${acceptBlocked.why}`
                  : `Add to reference set is unavailable: ${goldBlocked?.why}`}
            </p>
          )}
        </Card>
      </div>
    </>
  );
}
