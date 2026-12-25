// Where one value comes from: what it is, the relation it closes, what went into it, and where the record stops.
// The numbers beside each contributor are the numbers on the sheet.
import { useState } from 'react';
import { ArrowLeft, ArrowUpRight, Check, Loader2, Maximize, Pin as PinIcon, Search } from 'lucide-react';
import { href } from '@/router';
import { useStore } from '@/store';
import { searchLiterature, type SearchResponse } from '@/lib/literature';
import type { FlowsheetSheet, ValueTrace } from '@/lib/sheet';
import { cx } from '@/components/ui';
import { Actions, Reading, Section, refWords, valueAt } from './bits';
import { ChangeEditor, settable } from './ChangeEditor';
import { num, prettyUnit, showValue } from './format';
import { outside, wholeFor } from './graph';
import { keepNow } from './keepPin';
import { draftOf, useSheet } from './state';

const STANDING: Record<ValueTrace['standing'], string> = {
  derived: 'Checks against the record’s own numbers',
  recorded: 'Recorded by the simulator',
  solved: 'Solved for by the simulator',
  given: 'An input to the run',
};

/** A label as it stands inside a sentence. */
const midway = (label: string) => (/^[A-Z][a-z]/.test(label) ? label.charAt(0).toLowerCase() + label.slice(1) : label);

export function TracePanel({ sheet }: { sheet: FlowsheetSheet }) {
  const s = useSheet();
  const { trace, tracing, traceProblem, value } = s;
  const v = value ? valueAt(sheet, value) : undefined;
  const label = value ? refWords(sheet, value) : '';
  const from = s.trail[s.trail.length - 1];
  const back = from ? midway(refWords(sheet, from)) : s.sel ? refWords(sheet, s.sel) : 'the plant’s results';
  return (
    <div className="p-4" data-testid="trace-panel">
      <button type="button" className="inline-flex items-center gap-1.5 text-[12.5px] text-left text-ink-soft hover:text-ink mb-3" onClick={() => (from ? s.traceBack() : void s.investigate(null))} data-testid="trace-back">
        <ArrowLeft size={13} className="shrink-0" aria-hidden /> Back to {back}
      </button>
      <h2 className="text-[19px] leading-[25px] font-semibold text-balance">{trace?.standing === 'given' ? 'What sets this' : 'Where this comes from'}: {midway(label)}</h2>
      {v && (
        <div className="mt-1.5 text-[24px] leading-[30px]" data-testid="trace-value">
          <Reading v={v} strong />
        </div>
      )}
      {tracing && !trace && (
        <p className="mt-3 text-[13px] text-ink-soft flex items-center gap-2" aria-live="polite">
          <Loader2 size={14} className="animate-spin" aria-hidden /> Reading the record
        </p>
      )}
      {traceProblem && (
        <div className="mt-3 text-[13px]" role="alert">
          <p>{traceProblem}</p>
          <button type="button" className="btn btn-sm mt-2" onClick={() => void s.investigate(value)}>
            Try again
          </button>
        </div>
      )}
      {trace && <Body trace={trace} sheet={sheet} />}
    </div>
  );
}

function Body({ trace, sheet }: { trace: ValueTrace; sheet: FlowsheetSheet }) {
  const s = useSheet();
  const report = s.report;
  const draft = useSheet(draftOf);
  const eq = trace.equation;
  const options = trace.settable.filter((x) => settable(report, x.key));
  const inputs = options.filter((x) => x.relation === 'input');
  const near = options.filter((x) => x.relation !== 'input');
  const numbered = trace.contributors.filter((c) => c.n !== null).map((c) => c.target);
  const away = numbered.some((ref) => outside(sheet, s.scope, ref).length > 0);
  return (
    <>
      <p className="mt-2 text-[13.5px] leading-[20px]">{trace.words}</p>
      <div className="mt-3">
        <Actions
          first={[
            { label: 'Pin', icon: <PinIcon size={13} aria-hidden />, run: () => void keepNow('pin') },
            { label: 'How is this related to…', keys: 'P', run: () => s.setTool('probe') },
          ]}
        />
      </div>

      {eq && (
        <div className="mt-4 rounded-lg border border-line bg-surface-0 p-3" data-testid="trace-equation">
          <div className="font-num text-[13.5px] leading-[20px]">{eq.text}</div>
          <div className="font-num text-[12.5px] leading-[19px] text-ink-soft mt-1.5 break-words">{eq.substituted}</div>
          <div className="mt-2 pt-2 border-t border-line text-[12.5px] flex gap-1.5">
            <Check size={14} className="text-accent shrink-0 mt-0.5" aria-hidden />
            <span>
              Gives <Reading v={{ value: eq.result, unit: eq.resultUnit }} />. {eq.check}
            </span>
          </div>
        </div>
      )}

      {trace.contributors.length > 0 && (
        <div className="mt-4">
          <div className="flex items-center justify-between gap-2 mb-1">
            <div className="of-label">{numbered.length ? 'On the sheet' : 'What went into it'}</div>
            {away && (
              <button type="button" className="btn btn-sm" onClick={() => s.goScope(wholeFor(sheet, numbered, s.scope.grouped), { frame: 'fit' })} data-testid="trace-whole">
                <Maximize size={12} aria-hidden /> Show all on the whole plant
              </button>
            )}
          </div>
          <ol data-testid="trace-rows">
            {trace.contributors.map((c, i) => {
              const place = c.ref ?? c.target;
              const at = outside(sheet, s.scope, c.target);
              return (
                <li key={`${c.ref}-${i}`} className="border-b border-line last:border-0">
                  <button
                    type="button"
                    className="of-row !grid-cols-[26px_minmax(0,1fr)_auto] py-2"
                    disabled={!place}
                    onClick={() => (c.ref ? void s.investigate(c.ref) : c.target && s.goTo(c.target))}
                    onMouseEnter={() => c.target && s.set({ pointed: [c.target] })}
                    onMouseLeave={() => s.set({ pointed: [] })}
                    onFocus={() => c.target && s.set({ pointed: [c.target] })}
                    onBlur={() => s.set({ pointed: [] })}
                    title={c.ref ? 'Follow this value' : undefined}
                  >
                    <span className={cx('w-[19px] h-[19px] rounded-full grid place-items-center text-[11.5px] font-semibold', c.n === null ? 'border border-line text-ink-soft' : at.length ? 'border border-violet text-violet' : 'bg-violet text-surface-1')}>
                      {c.n ?? '·'}
                    </span>
                    <span className="min-w-0">
                      <span className="block">{c.label}</span>
                      <span className="block text-[12px] leading-[16px] text-ink-soft">{c.source}</span>
                      {at.length > 0 && <span className="block text-[12px] leading-[16px]">In {at.map((id) => sheet.areas.find((a) => a.id === id)?.label ?? id).join(' and ')}</span>}
                    </span>
                    <Reading v={c} />
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      )}

      {trace.ends && (
        <p className="mt-3 text-[13px] leading-[19px] border-l-2 border-ink/30 pl-3" data-testid="trace-ends">
          {trace.ends}
        </p>
      )}
      {trace.gap && <Gap trace={trace} words={trace.gap.words} query={trace.gap.query} />}

      {sheet.runnable && options.length > 0 && (
        <div className="mt-4 border-t border-line pt-3" data-testid="try-change">
          <div className="of-label text-violet">Try a change</div>
          {s.editing && options.some((o) => o.key === s.editing) ? (
            <div className="mt-2">
              <ChangeEditor key={s.editing} paramKey={s.editing} onDone={() => s.set({ editing: null })} />
            </div>
          ) : (
            <>
              {inputs.length > 0 && <Settables list={inputs} />}
              {near.length > 0 && (
                <>
                  <p className="text-[12px] text-ink-soft mt-1.5">{inputs.length ? 'Other inputs of this unit' : 'Inputs of this unit. Run a change to see how far each one moves this value.'}</p>
                  <Settables list={near.slice(0, 5)} />
                </>
              )}
            </>
          )}
          {draft && draft.changes.length > 0 && !s.editing && (
            <button type="button" className="btn btn-sm btn-violet mt-2" onClick={() => s.set({ reviewing: true })}>
              Review the draft ({draft.changes.length})
            </button>
          )}
        </div>
      )}
      {!sheet.runnable && sheet.notRunnable && trace.standing === 'given' && <p className="mt-4 text-[12.5px] text-ink-soft">{sheet.notRunnable}</p>}

      <div className="mt-3">
        {trace.alternates.length > 0 && (
          <Section title="A second way to reach it" open={false}>
            {trace.alternates.map((a) => (
              <div key={a.text} className="text-[12.5px] leading-[19px] mb-2">
                <div className="font-num">{a.text}</div>
                <div className="font-num text-ink-soft break-words">{a.substituted}</div>
                <div>
                  Gives <Reading v={{ value: a.result, unit: a.resultUnit }} />, {num(Math.abs(a.residual) * 100, 2)} % from the recorded value. {a.words}
                </div>
              </div>
            ))}
          </Section>
        )}
        {trace.usedBy.length > 0 && (
          <Section title="What rests on it" count={trace.usedBy.length} open={false}>
            {trace.usedBy.map((u) => (
              <button key={u.ref} type="button" className="of-row" onClick={() => void s.investigate(u.ref)}>
                <span>{u.label}</span>
                <ArrowUpRight size={13} className="text-ink-soft" aria-hidden />
              </button>
            ))}
          </Section>
        )}
        {trace.basis.length > 0 && (
          <Section title="Conditions and basis" open={false}>
            <dl className="text-[12.5px] leading-[18px] space-y-1">
              {trace.basis.map((b) => (
                <div key={b.label} className="grid grid-cols-[112px_minmax(0,1fr)] gap-2">
                  <dt className="text-ink-soft">{b.label}</dt>
                  <dd>{b.value}</dd>
                </div>
              ))}
            </dl>
          </Section>
        )}
      </div>
      <p className="text-[12px] text-ink-soft border-t border-line pt-2">{STANDING[trace.standing]}</p>
    </>
  );
}

function Settables({ list }: { list: ValueTrace['settable'] }) {
  const s = useSheet();
  const draft = useSheet(draftOf);
  return (
    <ul className="mt-1">
      {list.map((o) => {
        const now = draft?.changes.find((c) => c.key === o.key);
        const at = showValue({ value: o.value, unit: o.unit }, s.units);
        return (
          <li key={o.key}>
            <button type="button" className="of-row" onClick={() => s.set({ editing: o.key })} data-testid="settable">
              <span>{o.label}</span>
              <span className="text-right">
                <span className="font-num">{at.text}</span> <span className="text-ink-soft">{at.unit || prettyUnit(o.unit)}</span>
                {now && (
                  <span className="block text-violet">
                    → <Reading v={now} />
                  </span>
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** What the record leaves out, with a look for it in the project's papers. A passage kept here stands beside the gap; the record keeps saying what it said. */
function Gap({ trace, words, query }: { trace: ValueTrace; words: string; query: string }) {
  const pins = useStore((s) => s.pins);
  const recordId = useSheet((s) => s.sheet?.recordId);
  const [found, setFound] = useState<SearchResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [q, setQ] = useState(query);
  const beside = pins.filter((p) => p.flowsheetId === recordId && p.excerpt && p.refs.includes(trace.ref));
  const look = async () => {
    setBusy(true);
    setProblem(null);
    try {
      setFound(await searchLiterature(q, { topK: 5 }));
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-3 rounded-lg border border-dashed border-ink/35 p-3" data-testid="trace-gap">
      <div className="of-label">Missing from this record</div>
      <p className="text-[13px] leading-[19px] mt-0.5">{words}</p>
      {beside.length > 0 && (
        <div className="mt-2.5 space-y-2" data-testid="gap-kept">
          <div className="text-[12px] text-ink-soft">Kept beside it later. The run and its value stay as recorded.</div>
          {beside.map((p) => (
            <blockquote key={p.id} className="text-[12.5px] leading-[18px] border-l-2 border-violet pl-2.5">
              {p.excerpt}
              <footer className="text-ink-soft mt-0.5">
                {p.note} · {p.by}, {p.at.slice(0, 10)}
              </footer>
            </blockquote>
          ))}
        </div>
      )}
      <form
        className="mt-2.5 flex gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          void look();
        }}
      >
        <input className="input flex-1 min-w-0" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Words to look for in the project’s papers" />
        <button className="btn btn-sm" disabled={busy || !q.trim()}>
          {busy ? <Loader2 size={13} className="animate-spin" aria-hidden /> : <Search size={13} aria-hidden />} Look in papers
        </button>
      </form>
      {problem && <p className="text-[12.5px] text-signal-error mt-2">{problem}</p>}
      {found && found.hits.length === 0 && (
        <p className="text-[12.5px] mt-2">
          The project’s papers hold no passage for these words. <a className="underline" href={href('/intake')}>Add papers in Intake</a>, then look again.
        </p>
      )}
      {found && found.hits.length > 0 && (
        <ul className="mt-2 space-y-2.5">
          {found.hits.map((r) => (
            <li key={r.passageId ?? r.text.slice(0, 40)} className="text-[12.5px] leading-[18px]">
              <p className="line-clamp-4">{r.text}</p>
              <div className="flex items-center gap-2 mt-1 text-ink-soft">
                <a className="truncate underline decoration-dotted" href={href(`/biorepo/paper/${r.documentId}${r.passageId ? `?section=${encodeURIComponent(r.passageId)}` : ''}`)}>
                  {r.title || r.documentId}
                </a>
                <button
                  type="button"
                  className="btn btn-sm ml-auto"
                  onClick={() => keepNow('pin', { refs: [trace.ref], trace: trace.ref, question: words, excerpt: r.text.slice(0, 1200), note: r.title || r.documentId, title: `A source for ${trace.label.toLowerCase()}` })}
                >
                  Keep beside
                </button>
              </div>
            </li>
          ))}
          <li className="text-[12px] text-ink-soft">Found by their words. Whether a passage applies to this plant is yours to judge.</li>
        </ul>
      )}
    </div>
  );
}
