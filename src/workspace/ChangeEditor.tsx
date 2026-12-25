// Trying a change: a proposed value beside the baseline's, kept in a draft until a person runs it. The baseline run
// stays as it was; a run of the draft is a run of its own.
import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Loader2, Play, Redo2, Trash2, TriangleAlert, Undo2, X } from 'lucide-react';
import { useStore } from '@/store';
import { href } from '@/router';
import type { RunReport } from '@/lib/studies';
import { Tag } from './bits';
import { num, plural, prettyUnit, show, words } from './format';
import { parameterTarget } from './lens';
import { draftOf, draftTitle, useSheet, type Change } from './state';

type Spec = NonNullable<RunReport['parameters']>['specs'][number];

export function settable(report: RunReport | null, key: string): { spec: Spec; value: number } | null {
  const spec = report?.parameters?.specs.find((s) => s.key === key);
  const value = report?.parameters?.values.find((v) => v.key === key)?.value;
  return spec && spec.dimension !== 'words' && typeof value === 'number' ? { spec, value } : null;
}

/** Which stated bound a value lies past, in words; null when it lies inside them. */
export function outsideBounds(spec: Spec, value: unknown): string | null {
  if (typeof value !== 'number') return null;
  const past = spec.min !== null && value < spec.min ? (['Below', 'lower', spec.min] as const) : spec.max !== null && value > spec.max ? (['Above', 'upper', spec.max] as const) : null;
  if (!past) return null;
  const why = spec.boundsReason.trim().replace(/\.$/, '');
  return `${past[0]} the stated ${past[1]} bound, ${num(past[2])} ${prettyUnit(spec.unit)}.${why ? ` ${why.charAt(0).toUpperCase()}${why.slice(1)}.` : ''}`;
}

/** A number as a person types it: a point for the decimal, commas only between whole groups of three. */
export function readNumber(text: string): number {
  const t = text.trim().replace('−', '-');
  const grouped = /^[-+]?[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/.test(t);
  return grouped || /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t) ? Number(t.replace(/,/g, '')) : NaN;
}

export function ChangeEditor({ paramKey, onDone }: { paramKey: string; onDone: () => void }) {
  const sheet = useSheet((s) => s.sheet);
  const report = useSheet((s) => s.report);
  const draft = useSheet(draftOf);
  const startChange = useSheet((s) => s.startChange);
  const setTyped = useSheet((s) => s.setTyped);
  const units = useSheet((s) => s.units);
  const held = settable(report, paramKey);
  const store = `${sheet?.runId}/${paramKey}`;
  const typed = useSheet((s) => s.typed[store]);
  const now = draft?.changes.find((c) => c.key === paramKey);
  const text = typed?.value ?? String(now?.value ?? held?.value ?? '');
  const note = typed?.note ?? now?.note ?? '';
  const leave = () => {
    setTyped(store, null);
    onDone();
  };

  if (!held) return <p className="text-caption text-ink-soft">This run’s inputs are still loading, or the input is a word that a scenario leaves as it is.</p>;
  const { spec, value: base } = held;
  const n = readNumber(text);
  const unit = prettyUnit(spec.unit);
  const wrong = Number.isFinite(n) ? null : text.includes(',') ? 'Write the decimal with a point, such as 4.5.' : 'Write a plain number, such as the one the run holds.';
  const outside = wrong ? null : outsideBounds(spec, n);
  const running = draft?.status === 'running';
  const put = () => {
    if (wrong || running) return;
    startChange({ key: paramKey, label: spec.label, value: n, unit: spec.unit, base, note: note.trim() });
    leave();
  };
  const said = show(n, spec.unit, units);
  const converted = !wrong && units === 'plant' && said.unit !== unit;
  const readAs = [text.includes(',') && `Read as ${num(n, 12).replace(/,/g, '')} ${unit}.`, converted && `That is ${words(said)}.`].filter(Boolean).join(' ');
  return (
    <form
      className="rounded-lg border border-violet/50 bg-violet-wash/60 p-3 space-y-2.5"
      data-testid="change-editor"
      onSubmit={(e) => {
        e.preventDefault();
        put();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          leave();
        }
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="of-label">{spec.label}</div>
        <button type="button" className="p-1 -m-1 text-ink-soft hover:text-ink" aria-label="Leave this input as it is" onClick={leave}>
          <X size={14} />
        </button>
      </div>
      <p className="text-[12.5px] text-ink-soft">
        This run holds{' '}
        <span className="font-num text-ink">{num(base, 6)}</span> {unit}
        {units === 'plant' && show(base, spec.unit, units).unit !== unit && <>, {words(show(base, spec.unit, units))}</>}.
      </p>
      <label className="block">
        <span className="text-[12px] text-ink-soft">Proposed value</span>
        <span className="flex items-center gap-2 mt-0.5">
          <input
            autoFocus
            className="input font-num flex-1 min-w-0"
            inputMode="decimal"
            value={text}
            onChange={(e) => setTyped(store, { value: e.target.value, note })}
            onFocus={(e) => e.target.select()}
            aria-invalid={!!wrong}
            aria-describedby={`${paramKey}-said`}
            data-testid="change-value"
          />
          <span className="text-[13px] text-ink-soft whitespace-nowrap">{unit}</span>
        </span>
      </label>
      <p id={`${paramKey}-said`} className="text-[12px] min-h-[16px]" aria-live="polite">
        {wrong ? (
          <span className="text-signal-error">{wrong}</span>
        ) : (
          <>
            {readAs && <span className="text-ink-soft">{readAs} </span>}
            {outside && <span className="text-signal-warn">{outside} The model may still accept it.</span>}
          </>
        )}
      </p>
      <label className="block">
        <span className="text-[12px] text-ink-soft">Why (optional, kept with the run)</span>
        <input className="input mt-0.5 w-full" value={note} maxLength={400} onChange={(e) => setTyped(store, { value: text, note: e.target.value })} />
      </label>
      <div className="flex items-center gap-2">
        <button type="submit" className="btn btn-sm btn-violet" disabled={!!wrong || running} data-testid="change-keep">
          {n === base && now ? 'Back to the run’s value' : now ? 'Update the draft' : 'Add to the draft'}
        </button>
        <span className="text-[12px] text-ink-soft">{running ? 'The draft is running.' : 'Nothing runs yet.'}</span>
      </div>
    </form>
  );
}

const outsideOf = (report: RunReport | null, c: Change) => {
  const held = settable(report, c.key);
  return held && outsideBounds(held.spec, c.value);
};

/** Shares of a feed's dry matter must still make a whole. */
function feedShares(changes: Change[], report: RunReport | null): number | null {
  if (!changes.some((c) => c.key.startsWith('feed.dry.'))) return null;
  const by = new Map(changes.map((c) => [c.key, c.value]));
  return (report?.parameters?.values ?? [])
    .filter((v) => v.key.startsWith('feed.dry.') && typeof v.value === 'number')
    .reduce((n, v) => n + (by.get(v.key) ?? (v.value as number)), 0);
}

function Elapsed() {
  const [s, setS] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setS((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);
  return <span className="font-num">{s} s</span>;
}

/** The run's own inputs by name, unit or stream, each a step from its editor. The feed and prices come first; the rest wait for a word. */
export function InputFinder() {
  const sheet = useSheet((s) => s.sheet)!;
  const report = useSheet((s) => s.report);
  const units = useSheet((s) => s.units);
  const goTo = useSheet((s) => s.goTo);
  const set = useSheet((s) => s.set);
  const [q, setQ] = useState('');
  const all = useMemo(() => (report?.parameters?.specs ?? []).flatMap((p) => { const v = settable(report, p.key); return v ? [{ ...v, at: parameterTarget(p.key, sheet) }] : []; }), [report, sheet]);
  if (!report) return <p className="text-[13px] text-ink-soft">{sheet.runId ? 'Reading the run’s inputs' : 'This record has no run behind it, so it has no inputs to change.'}</p>;
  if (!all.length) return <p className="text-[13px] text-ink-soft">This run lists no numeric input a scenario may set.</p>;
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  const first = (k: string) => (k.startsWith('feed.') ? 0 : k.endsWith('.price') ? 1 : k.startsWith('tea.') ? 2 : 3);
  const found = all.filter((p) => terms.every((t) => `${p.spec.label} ${p.spec.key} ${p.at ?? ''}`.toLowerCase().includes(t))).sort((a, b) => first(a.spec.key) - first(b.spec.key));
  return (
    <div data-testid="input-finder">
      <input className="input w-full" placeholder={`Find among ${all.length} inputs`} aria-label="Find an input" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="mt-2">
        {found.slice(0, 40).map((p) => (
          <button
            key={p.spec.key}
            type="button"
            className="of-row !grid-cols-[minmax(0,1fr)_auto]"
            data-testid="input-row"
            onClick={() => {
              if (p.at) goTo(p.at);
              set({ editing: p.spec.key, reviewing: true });
            }}
          >
            <span>{p.spec.label}</span>
            <span className="font-num text-ink-soft whitespace-nowrap">{words(show(p.value, p.spec.unit, units))}</span>
          </button>
        ))}
        {found.length === 0 && <p className="text-[13px] text-ink-soft py-2">No input of this run matches.</p>}
        {found.length > 40 && <p className="text-[12px] text-ink-soft py-2">{found.length - 40} more: add a word to narrow them.</p>}
      </div>
    </div>
  );
}

export function DraftReview() {
  const sheet = useSheet((s) => s.sheet)!;
  const report = useSheet((s) => s.report);
  const runs = useSheet((s) => s.runs);
  const draft = useSheet(draftOf);
  const s = useSheet();
  const reviewer = useStore((x) => x.reviewer.trim());
  const [dropping, setDropping] = useState(false);
  const sum = useMemo(() => feedShares(draft?.changes ?? [], report), [draft, report]);
  if (!draft || (!draft.changes.length && !draft.past.length && !draft.future.length))
    return (
      <div className="p-4 space-y-3">
        <Head title="New scenario" onClose={() => s.set({ reviewing: false })} />
        <p className="text-[13px] text-ink-soft">
          Choose an input to change. The run on the sheet stays as it is, and nothing runs until you say so.
        </p>
        {s.editing ? <ChangeEditor key={s.editing} paramKey={s.editing} onDone={() => s.set({ editing: null })} /> : <InputFinder />}
      </div>
    );
  const running = draft.status === 'running';
  const past = new Map(draft.changes.map((c) => [c.key, outsideOf(report, c)]));
  const outside = [...past.values()].filter(Boolean).length;
  const beyond = outside > 0 && (
    <p className="text-[12.5px] leading-[18px] text-signal-warn flex gap-1.5" data-testid="draft-outside">
      <TriangleAlert size={13} className="shrink-0 mt-[3px]" aria-hidden />
      {`${plural(outside, 'value')} ${outside === 1 ? 'is outside its' : 'are outside their'} stated bounds. ${draft.status === 'done' ? 'Read the result with that in mind.' : 'The model may still accept it.'}`}
    </p>
  );
  const uneven = sum !== null && Math.abs(sum - 1) > 1e-6;
  const why = !reviewer
    ? 'A scenario is made in a person’s name.'
    : !draft.changes.length
      ? 'Every proposal was taken back.'
      : uneven
        ? `The dry composition adds to ${num(sum!, 5)}; the shares must add to 1.`
        : null;
  const result = draft.resultRunId ? runs?.find((r) => r.id === draft.resultRunId) : null;
  const steps = (
    <div className="flex items-center gap-1.5">
      <button type="button" className="btn btn-sm" disabled={!draft.past.length || running} onClick={s.undo}>
        <Undo2 size={13} aria-hidden /> Undo
      </button>
      <button type="button" className="btn btn-sm" disabled={!draft.future.length || running} onClick={s.redo}>
        <Redo2 size={13} aria-hidden /> Redo
      </button>
      <span className="flex-1" />
      {dropping ? (
        <>
          <button type="button" className="btn btn-sm text-signal-error" onClick={s.discardDraft}>
            Discard it
          </button>
          <button type="button" className="btn btn-sm" onClick={() => setDropping(false)}>
            Keep it
          </button>
        </>
      ) : (
        <button type="button" className="btn btn-sm" disabled={running} onClick={() => setDropping(true)}>
          <Trash2 size={13} aria-hidden /> Discard…
        </button>
      )}
    </div>
  );
  return (
    <div className="p-4 space-y-4" data-testid="draft-review">
      <Head onClose={() => s.set({ reviewing: false })} />
      <p className="text-[13px] text-ink-soft">
        Starts from <b className="text-ink font-medium">{sheet.scenarioTitle ?? sheet.title}</b>. That run stays as it is; running this makes a scenario and a run of its own.
      </p>
      {draft.changes.length > 0 && <table className="w-full text-[13px]">
        <thead>
          <tr className="text-left text-[12px] text-ink-soft">
            <th className="font-medium pb-1">Input</th>
            <th className="font-medium pb-1 text-right">Now</th>
            <th className="font-medium pb-1 pl-3 text-right">Proposed</th>
            <th className="w-6">
              <span className="sr-only">Take back</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {draft.changes.map((c) => {
            const at = parameterTarget(c.key, sheet);
            return (
              <tr key={c.key} className="border-t border-line align-top">
                <td className="py-2 pr-2">
                  <button type="button" className="text-left hover:underline" disabled={running} onClick={() => { if (at) s.goTo(at); s.set({ reviewing: true, editing: c.key }); }}>
                    {c.label}
                  </button>
                  {at && (
                    <div className="mt-1">
                      <Tag to={at} quiet>
                        {at.split(':')[1]}
                      </Tag>
                    </div>
                  )}
                  {c.note && <div className="text-[12px] text-ink-soft mt-1">{c.note}</div>}
                  {past.get(c.key) && <div className="text-[12px] leading-[17px] text-signal-warn mt-1">{past.get(c.key)}</div>}
                </td>
                <td className="py-2 text-right whitespace-nowrap">
                  <span className="font-num">{num(c.base, 6)}</span> <span className="text-[12px] text-ink-soft">{prettyUnit(c.unit)}</span>
                </td>
                <td className="py-2 pl-3 text-right whitespace-nowrap text-violet">
                  <span className="font-num font-semibold">{num(c.value, 6)}</span> <span className="text-[12px]">{prettyUnit(c.unit)}</span>
                </td>
                <td className="py-1.5 text-right">
                  <button type="button" className="p-1 text-ink-soft hover:text-ink disabled:opacity-40" disabled={running} aria-label={`Take back the change to ${c.label}`} onClick={() => s.resetChange(c.key)}>
                    <X size={13} />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>}
      {s.editing ? (
        <>
          {!draft.changes.length && steps}
          <ChangeEditor key={s.editing} paramKey={s.editing} onDone={() => s.set({ editing: null })} />
        </>
      ) : !draft.changes.length ? (
        <>
          {steps}
          <InputFinder />
        </>
      ) : (
        !running && (
          <details className="text-[13px]">
            <summary className="cursor-pointer text-ink-soft hover:text-ink py-0.5">Change another input</summary>
            <div className="mt-2">
              <InputFinder />
            </div>
          </details>
        )
      )}
      {draft.changes.length > 0 && steps}
      <label className="block">
        <span className="text-[12px] text-ink-soft">Name</span>
        <input className="input w-full mt-0.5" maxLength={200} disabled={running} placeholder={draft.changes.length ? draftTitle(draft.changes) : ''} value={draft.title} onChange={(e) => s.patchDraft({ title: e.target.value })} />
      </label>
      <label className="block">
        <span className="text-[12px] text-ink-soft">What this is meant to show (optional)</span>
        <textarea className="input w-full mt-0.5 min-h-[58px] font-sans" maxLength={1800} disabled={running} value={draft.note} onChange={(e) => s.patchDraft({ note: e.target.value })} />
      </label>

      {draft.problem && (
        <div className="rounded-lg border border-signal-warn/50 p-3 text-[13px]" role="alert" data-testid="draft-problem">
          <div className="font-semibold">{draft.status === 'refused' ? 'The run did not go through' : 'About this draft'}</div>
          <p className="mt-1 break-words">{draft.problem}</p>
          {draft.status === 'refused' && <p className="mt-1 text-ink-soft">Your proposals are still here. Change one and run it again.</p>}
        </div>
      )}
      {draft.status === 'done' && result?.sff ? (
        <div className="rounded-lg border border-line bg-surface-0 p-3 space-y-2" data-testid="draft-done">
          <div className="of-label">The run finished.</div>
          {beyond}
          <button type="button" className="btn btn-sm of-lime" onClick={() => void s.startCompare(sheet.recordId, result.sff!.recordId)}>
            Compare it with this run <ArrowRight size={13} aria-hidden />
          </button>
          <button type="button" className="btn btn-sm ml-1.5" onClick={() => void s.open(result.sff!.recordId)}>
            Open it
          </button>
        </div>
      ) : draft.status === 'done' ? (
        <p className="text-[13px] text-ink-soft">
          The run finished and wrote no drawing. <a className="underline" href={href(`/proforma/runs/${draft.resultRunId}`)}>Read its report</a>.
        </p>
      ) : (
        <div className="space-y-1.5">
          {beyond}
          <button type="button" className="btn of-lime w-full justify-center" disabled={!!why || running} onClick={() => void s.runDraft()} data-testid="draft-run">
            {running ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Play size={14} aria-hidden />}
            {running ? (
              <>
                Running, <Elapsed />
              </>
            ) : (
              'Run this scenario'
            )}
          </button>
          <p className="text-[12px] text-ink-soft" aria-live="polite">
            {running
              ? 'The first run after a start takes about half a minute while the simulator loads. You can keep reading the sheet; a run that has started finishes.'
              : why ?? 'The simulator solves the whole plant again with these values.'}
            {!reviewer && (
              <>
                {' '}
                <a className="underline" href={href('/settings/corpus')}>
                  Set your reviewer name
                </a>
                ; the draft stays here.
              </>
            )}
          </p>
        </div>
      )}
    </div>
  );
}

function Head({ onClose, title = 'Review the draft' }: { onClose: () => void; title?: string }) {
  return (
    <div className="flex items-start justify-between gap-2">
      <div>
        <h2 className="text-[17px] leading-[22px] font-semibold">{title}</h2>
      </div>
      <button type="button" className="p-1 text-ink-soft hover:text-ink" aria-label="Close the review; the draft stays" onClick={onClose}>
        <X size={16} />
      </button>
    </div>
  );
}
