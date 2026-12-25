// Postdoc beside the sheet. The question goes with what the person points at, the answer points back at the drawing,
// and everything else on the sheet works the same when Postdoc cannot answer.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Loader2, Pin as PinIcon, RotateCcw, Send, Square, X } from 'lucide-react';
import { useStore } from '@/store';
import { href } from '@/router';
import { AnswerPlanView } from '@/components/AnswerPlanView';
import { PlanTrace } from '@/components/PlanTrace';
import { contextAgain, isAsking, startAsk, stopAsk } from '@/lib/askPostdoc';
import { fetchConversation, postdocHealth, type AskContext, type Health, type LiveTurn } from '@/lib/postdoc';
import { streamRef, unitRef, type FlowsheetSheet } from '@/lib/sheet';
import { refWords } from './bits';
import { realRef } from './graph';
import { keepNow } from './keepPin';
import { useSheet, type SheetState } from './state';

/** What a question asked now points at. A bundle is a way of drawing, so its streams stand for it. */
export function pointingAt(s: SheetState): string[] {
  const refs = [s.value, ...(s.probing ? [s.probing.a, s.probing.b] : [s.sel]), ...s.region].map((r) => realRef(r ?? null)).filter((r): r is string => !!r);
  const most = refs.filter((r) => !refs.some((q) => q !== r && q.startsWith(`${r}:`)));
  return [...new Set(most)].slice(0, 12);
}

function contextOf(s: SheetState): AskContext | null {
  if (!s.sheet) return null;
  return {
    flowsheetId: s.sheet.recordId,
    refs: pointingAt(s),
    trace: s.value,
    probe: s.probing?.b ? { a: s.probing.a, b: s.probing.b } : null,
  };
}

/** The words of a question about this place, offered for a person to send or change. */
function suggestions(s: SheetState): string[] {
  const refs = pointingAt(s);
  if (s.probing?.b) return ['Why are these two related this way?', 'What would a change to one do to the other?'];
  if (s.value) return ['What does this value depend on most?', 'Do the project’s papers support this value?'];
  if (refs[0]?.startsWith('unit:')) return ['What does this unit do in the process?', 'What do the project’s papers say about this step?'];
  if (refs[0]?.startsWith('stream:')) return ['Why does this stream carry what it carries?'];
  return ['Which steps matter most to the price?', 'Which assumptions here have the weakest evidence?'];
}

/** What the service last said of itself. Asked again when the person comes back to the page, and now and then while it cannot answer. */
function useCannot(turns: number): string | null {
  const [health, setHealth] = useState<Health | null | 'down'>(null);
  const cannot = health === 'down' ? 'The service is not answering.' : health && !health.hasKey ? 'The service has no model key, so Postdoc cannot answer.' : null;
  useEffect(() => {
    const ac = new AbortController();
    const look = () =>
      void postdocHealth(ac.signal)
        .then(setHealth)
        .catch(() => !ac.signal.aborted && setHealth('down'));
    look();
    window.addEventListener('focus', look);
    const timer = cannot ? setInterval(look, 15_000) : undefined;
    return () => {
      ac.abort();
      window.removeEventListener('focus', look);
      clearInterval(timer);
    };
  }, [turns, cannot]);
  return cannot;
}

const unsent = new Map<string, string>();

export function Composer({ sheet }: { sheet: FlowsheetSheet }) {
  const s = useSheet();
  const refs = pointingAt(s);
  const [text, setText] = useState(() => unsent.get(sheet.recordId) ?? '');
  const box = useRef<HTMLTextAreaElement>(null);
  const talk = useStore((x) => x.liveConversations.find((c) => c.id === s.talks[sheet.recordId]));
  const running = talk?.turns.find((t) => t.status === 'running' && isAsking(t.id));
  useEffect(() => {
    unsent.set(sheet.recordId, text);
  }, [sheet.recordId, text]);
  const cannot = useCannot(talk?.turns.length ?? 0);
  const about = refs.length === 1 ? refWords(sheet, refs[0]) : refs.length > 1 ? `these ${refs.length}` : 'this plant';
  const send = (q: string) => {
    const words = q.trim();
    if (!words || running || cannot) return;
    const now = useSheet.getState();
    setText('');
    const { conversationId, ended } = startAsk({ text: words, conversationId: talk?.id ?? null, context: contextOf(now) });
    now.set({ side: 'postdoc', sideOpen: true, talks: { ...now.talks, [sheet.recordId]: conversationId } });
    void ended.then((end) => {
      if (end.status !== 'unreachable') return;
      unsent.set(sheet.recordId, words);
      setText((t) => t || words);
      useStore.getState().toast({ kind: 'warn', text: 'The service is not answering, so the question was not sent. It is back in the box.' });
    });
  };
  return (
    <div className="border-t border-line p-3 bg-surface-1 shrink-0">
      {s.side === 'postdoc' && !text && !running && (
        <div className="flex flex-wrap gap-1.5 mb-2" aria-label="Questions to start from">
          {suggestions(s).map((q) => (
            <button
              key={q}
              type="button"
              className="text-[12px] leading-[16px] rounded-md border border-line px-2 py-1 text-left hover:border-ink/50"
              onClick={() => {
                setText(q);
                box.current?.focus();
              }}
            >
              {q}
            </button>
          ))}
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
        className="flex items-end gap-1.5 rounded-lg border border-line bg-surface-1 focus-within:border-ink/50 pl-2.5 pr-1.5 py-1.5"
      >
        <textarea
          id="sheet-ask"
          ref={box}
          rows={1}
          className="flex-1 min-w-0 bg-transparent resize-none outline-none text-[13.5px] leading-[20px] py-1.5 max-h-[120px]"
          style={{ height: Math.min(120, 32 + 20 * (text.split('\n').length - 1 + Math.floor(text.length / 44))) }}
          placeholder={`Ask about ${about}`}
          aria-label={`Ask Postdoc about ${about}`}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              send(text);
            }
            if (e.key === 'Escape') {
              e.stopPropagation();
              e.currentTarget.blur();
            }
          }}
          data-testid="sheet-ask"
        />
        {running ? (
          <button type="button" className="btn btn-sm" onClick={() => stopAsk(running.id)} data-testid="sheet-ask-stop">
            <Square size={12} aria-hidden /> Stop
          </button>
        ) : (
          <button type="submit" className="w-9 h-9 grid place-items-center rounded-md bg-ink text-surface-1 disabled:opacity-35" disabled={!text.trim() || !!cannot} title={cannot ?? undefined} aria-label="Send to Postdoc">
            <Send size={15} />
          </button>
        )}
      </form>
      {cannot && text.trim() && (
        <p className="text-[12px] leading-[17px] text-ink-soft mt-1.5" data-testaria-live="polite">
          {cannot} Your question is kept here until it can.
        </p>
      )}
    </div>
  );
}

export function PostdocDock({ sheet }: { sheet: FlowsheetSheet }) {
  const s = useSheet();
  const list = useStore((x) => x.liveConversations);
  const talk = list.find((c) => c.id === s.talks[sheet.recordId]) ?? null;
  const earlier = useMemo(() => list.filter((c) => c.id !== talk?.id && c.turns.some((t) => t.context?.flowsheetId === sheet.recordId)).slice(0, 5), [list, talk, sheet.recordId]);
  const cannot = useCannot(talk?.turns.length ?? 0);
  const known = useMemo(() => new Set([...sheet.units.map((u) => unitRef(u.id)), ...sheet.streams.map((x) => streamRef(x.key))]), [sheet]);
  const foot = useRef<HTMLDivElement>(null);
  const refs = pointingAt(s);
  useEffect(() => {
    foot.current?.scrollIntoView({ block: 'end' });
  }, [talk?.turns.length]);
  // A turn the service is answering from before a reload is followed there.
  const waiting = (talk?.turns ?? []).filter((t) => t.status === 'running' && !isAsking(t.id)).map((t) => t.id).join(' ');
  useEffect(() => {
    if (!waiting || !talk) return;
    const id = talk.id;
    const timer = setInterval(() => {
      fetchConversation(id)
        .then((h) => h.turns.forEach((t) => waiting.split(' ').includes(t.id) && t.status !== 'running' && useStore.getState().patchLiveTurn(id, t.id, t)))
        .catch(() => undefined);
    }, 2500);
    return () => clearInterval(timer);
  }, [waiting, talk]);

  return (
    <div className="p-4 space-y-4" data-testid="postdoc-dock">
      <div className="flex flex-wrap items-center gap-1.5 text-[12.5px]">
        <span className="text-ink-soft">Your question goes with</span>
        {refs.map((r) => (
          <span key={r} className="rounded bg-violet-wash text-violet px-1.5 py-px font-medium">
            {refWords(sheet, r)}
          </span>
        ))}
        <span className="text-ink-soft">{refs.length ? `in ${sheet.scenarioTitle ?? sheet.title}` : (sheet.scenarioTitle ?? sheet.title)}</span>
      </div>
      {cannot && (
        <div className="rounded-lg border border-line bg-surface-0 p-3 text-[13px] leading-[19px]" data-testid="postdoc-unavailable">
          <div className="of-label">Postdoc is unavailable</div>
          <p className="mt-0.5">
            {cannot} Tracing a value, relating two things, trying a change and comparing runs all work without it: they read the record itself.
          </p>
          <button type="button" className="btn btn-sm mt-2" onClick={() => s.set({ side: 'inspector' })}>
            Back to the inspector
          </button>
        </div>
      )}
      {!talk && !cannot && (
        <p className="text-[13px] leading-[19px] text-ink-soft">
          Postdoc reads this record and the project’s papers, and cites what it rests on. Its answer’s tags point back at the sheet. Each question uses the day’s model budget.
        </p>
      )}
      {talk && (
        <div className="flex items-center justify-between text-[12.5px]">
          <a className="underline decoration-dotted text-ink-soft hover:text-ink inline-flex items-center gap-1" href={href(`/postdoc/${talk.id}`)}>
            Open as a page <ArrowUpRight size={12} aria-hidden />
          </a>
          <button
            type="button"
            className="text-ink-soft hover:text-ink inline-flex items-center gap-1"
            onClick={() => {
              const talks = { ...s.talks };
              delete talks[sheet.recordId];
              s.set({ talks });
            }}
          >
            <X size={12} aria-hidden /> New conversation
          </button>
        </div>
      )}
      {talk?.turns.map((t) => <Turn key={t.id} t={t} sheet={sheet} known={known} talkId={talk.id} cannot={cannot} busy={talk.turns.some((x) => x.status === 'running')} />)}
      <div ref={foot} />
      {!talk && earlier.length > 0 && (
        <div>
          <div className="of-label mb-1">Asked about this record before</div>
          {earlier.map((c) => (
            <button key={c.id} type="button" className="of-row" onClick={() => s.set({ talks: { ...s.talks, [sheet.recordId]: c.id } })}>
              <span className="truncate">{c.title}</span>
              <span className="text-ink-soft font-num text-[12px]">{c.turns.length}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Turn({ t, sheet, known, talkId, cannot, busy }: { t: LiveTurn; sheet: FlowsheetSheet; known: Set<string>; talkId: string; cannot: string | null; busy: boolean }) {
  const s = useSheet();
  const running = t.status === 'running';
  // An answer is about the record it was asked on, whichever one is open now.
  const here = !t.context || t.context.flowsheetId === sheet.recordId;
  const last = t.plan?.trace?.[t.plan.trace.length - 1];
  const answered = !!t.plan && (t.plan.claims.length > 0 || !(last?.kind === 'final' && !last.ok));
  return (
    <article className="border-t border-line pt-3 space-y-2.5" data-testid="dock-turn">
      <p className="text-[14.5px] leading-[21px] font-semibold">{t.question}</p>
      {!here && (
        <p className="text-[12.5px] rounded-md border border-line px-2.5 py-1.5">
          Asked about {t.context!.title}.{' '}
          <button type="button" className="underline" onClick={() => void s.open(t.context!.flowsheetId)}>
            Open that record
          </button>
        </p>
      )}
      {running && (
        <div aria-live="polite">
          <PlanTrace steps={t.steps} running />
          {t.steps.length === 0 && (
            <p className="text-[12.5px] text-ink-soft flex items-center gap-2">
              <Loader2 size={13} className="animate-spin" aria-hidden /> Reading the record
            </p>
          )}
        </div>
      )}
      {t.status === 'stopped' && <p className="text-[13px] text-ink-soft">Stopped before an answer came back.</p>}
      {t.status === 'interrupted' && <p className="text-[13px] text-ink-soft">Cut short before an answer came back.</p>}
      {t.status === 'failed' && t.error && (
        <p className="text-[13px]" role="alert">
          {t.error.message} <span className="text-ink-soft">{t.error.remedy}</span>
        </p>
      )}
      {t.plan && !running && (
        <>
          <AnswerPlanView plan={t.plan} context={t.context} known={here ? known : undefined} onPoint={here ? s.goTo : undefined} />
          {answered && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() =>
                keepNow('pin', {
                  title: t.question.slice(0, 120),
                  question: t.question,
                  conversationId: talkId,
                  turnId: t.id,
                  excerpt: (t.plan!.claims[0]?.text ?? t.plan!.declined ?? '').slice(0, 1200) || null,
                  ...(t.context
                    ? { flowsheetId: t.context.flowsheetId, runId: t.context.runId, refs: t.context.refs.map((r) => r.ref), trace: t.context.trace, probe: t.context.probe }
                    : {}),
                })
              }
            >
              <PinIcon size={13} aria-hidden /> Pin this answer
            </button>
          )}
        </>
      )}
      {!running && !answered && (
        <button
          type="button"
          className="btn btn-sm"
          disabled={!!cannot || busy}
          title={cannot ?? undefined}
          onClick={() => startAsk({ text: t.question, conversationId: talkId, context: contextAgain(t.context) })}
          data-testid="ask-again"
        >
          <RotateCcw size={13} aria-hidden /> Ask again
        </button>
      )}
    </article>
  );
}
