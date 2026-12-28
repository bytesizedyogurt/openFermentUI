// Postdoc alongside the sheet. Each question wears the labels it was asked with and the run it belongs to, its answer
// points back at the drawing, and everything else on the sheet works the same when Postdoc cannot answer.
import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, CornerUpLeft, Pin as PinIcon, RotateCcw, X } from 'lucide-react';
import { useStore } from '@/store';
import { href } from '@/router';
import { cx } from '@/components/ui';
import { AnswerPlanView } from '@/components/AnswerPlanView';
import { PlanTrace } from '@/components/PlanTrace';
import { contextAgain, isAsking, startAsk } from '@/lib/askPostdoc';
import { fetchConversation, type LiveTurn } from '@/lib/postdoc';
import { loopRef, streamRef, targetOf, unitRef, type FlowsheetSheet } from '@/lib/sheet';
import { elsewhere, useAsking } from './asking';
import { valueAt } from './bits';
import { askedFrom, useCannot } from './Composer';
import { showValue, words } from './format';
import { realRef } from './graph';
import { goPlace, named, placeNow, runWords } from './held';
import { keepNow } from './keepPin';
import { ProposedChanges } from './ProposedChanges';
import { useSheet } from './state';

export { Composer } from './Composer';

export function PostdocDock({ sheet }: { sheet: FlowsheetSheet }) {
  const s = useSheet();
  const list = useStore((x) => x.liveConversations);
  const talk = list.find((c) => c.id === s.talks[sheet.recordId]) ?? null;
  const earlier = useMemo(() => list.filter((c) => c.id !== talk?.id && c.turns.some((t) => t.context?.flowsheetId === sheet.recordId)).slice(0, 5), [list, talk, sheet.recordId]);
  const cannot = useCannot(talk?.turns.length ?? 0);
  const known = useMemo(() => new Set([...sheet.units.map((u) => unitRef(u.id)), ...sheet.streams.map((x) => streamRef(x.key)), ...sheet.loops.map((l) => loopRef(l.id))]), [sheet]);
  // The newest question comes to the head of the panel as it is asked and as it is answered, and its answer reads down from there.
  const newest = talk?.turns[talk.turns.length - 1];
  useEffect(() => {
    if (newest) document.getElementById(`turn-${newest.id}`)?.scrollIntoView({ block: 'start' });
  }, [newest?.id, newest?.status]); // eslint-disable-line react-hooks/exhaustive-deps
  // An answer on the screen has arrived.
  const arrived = useAsking((a) => a.arrived);
  useEffect(() => {
    if (talk && arrived.some((a) => a.conversationId === talk.id)) useAsking.setState({ arrived: arrived.filter((a) => a.conversationId !== talk.id) });
  }, [arrived, talk]);
  // A turn the service is answering from before a reload is followed there.
  const waiting = (talk?.turns ?? []).filter((t) => t.status === 'running' && !isAsking(t.id)).map((t) => t.id).join(' ');
  const talkId = talk?.id;
  useEffect(() => {
    if (!waiting || !talkId) return;
    const timer = setInterval(() => {
      fetchConversation(talkId)
        .then((h) => h.turns.forEach((t) => waiting.split(' ').includes(t.id) && t.status !== 'running' && useStore.getState().patchLiveTurn(talkId, t.id, t)))
        .catch(() => undefined);
    }, 2500);
    return () => clearInterval(timer);
  }, [waiting, talkId]);

  return (
    <div className="p-4 space-y-4" data-testid="postdoc-dock">
      {!talk && (
        <div>
          <h2 className="text-[19px] leading-[25px] font-semibold text-balance">Ask about what you see</h2>
          <p className="mt-1.5 text-[13.5px] leading-[20px]">
            Select a unit, a stream or a value, and it goes with your question as a label below. Postdoc reads this record and the project’s papers, and shows what each answer rests on.
          </p>
          {!cannot && <p className="mt-1.5 text-[12.5px] leading-[18px] text-ink-soft">Each question uses the day’s model budget.</p>}
        </div>
      )}
      {talk && (
        <div className="flex items-center justify-between text-[12.5px]">
          <a className="underline decoration-dotted underline-offset-2 text-ink-soft hover:text-ink inline-flex items-center gap-1 min-h-[24px]" href={href(`/postdoc/${talk.id}`)}>
            Open as a page <ArrowUpRight size={12} aria-hidden />
          </a>
          <button
            type="button"
            className="text-ink-soft hover:text-ink inline-flex items-center gap-1 min-h-[24px]"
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
  const running = t.status === 'running';
  // An answer is about the record it was asked on, whichever one is open now.
  const here = !t.context || t.context.flowsheetId === sheet.recordId;
  const last = t.plan?.trace?.[t.plan.trace.length - 1];
  const answered = !!t.plan && (t.plan.claims.length > 0 || !(last?.kind === 'final' && !last.ok));
  const [tip, setTip] = useState<{ words: string; left: number; top: number } | null>(null);

  // Resting on a tag or a value lights it on the drawing; one the open view leaves out says where it is.
  const rest = useMemo(
    () => (ref: string | null, at?: HTMLElement) => {
      const s = useSheet.getState();
      s.set({ pointed: ref ? [targetOf(ref) ?? ref] : [] });
      const where = ref && s.sheet ? elsewhere(s, s.sheet, ref) : null;
      const r = at?.getBoundingClientRect();
      setTip(ref && r ? { words: where ? `${named(s.sheet!, targetOf(ref) ?? ref)} is ${where}. Press to show it.` : 'Press to show it on the sheet.', left: Math.max(8, Math.min(r.left, window.innerWidth - 268)), top: r.top } : null);
    },
    [],
  );
  const show = useMemo(
    () => (ref: string) => {
      const s = useSheet.getState();
      const { answer } = useAsking.getState();
      const place = placeNow();
      setTip(null);
      // Following one reference after another keeps the first way back.
      if (place) useAsking.setState({ answer: { place: answer?.turnId === t.id ? answer.place : place, turnId: t.id, ref } });
      s.set({ pointed: [] });
      s.goTo(ref, { focus: true });
      if (targetOf(ref) !== ref) void s.investigate(ref);
      // The answer stays open alongside what it points at.
      s.set({ side: 'postdoc' });
    },
    [t.id],
  );

  const units = useSheet((s) => s.units);
  const reads = useMemo(
    () => (ref: string) => {
      const v = valueAt(sheet, ref);
      return v ? words(showValue(v, units)) : null;
    },
    [sheet, units],
  );

  return (
    <article id={`turn-${t.id}`} tabIndex={-1} className="border-t border-line pt-3 space-y-2.5 outline-none" data-testid="dock-turn" data-status={t.status} aria-label={t.question}>
      <p className="text-[14.5px] leading-[21px] font-semibold">{t.question}</p>
      <AskedAbout t={t} sheet={sheet} here={here} />
      {running && (
        <div aria-live="polite">
          <PlanTrace steps={t.steps} running />
        </div>
      )}
      {t.status === 'stopped' && <p className="text-[13px] text-ink-soft">Stopped before an answer came back.</p>}
      {t.status === 'interrupted' && <p className="text-[13px] text-ink-soft">Cut short before an answer came back.</p>}
      {t.status === 'failed' && t.error && (
        <p className="text-[13px] leading-[19px]" role="alert">
          {t.error.message} <span className="text-ink-soft">{t.error.remedy}</span>
        </p>
      )}
      {t.plan && !running && (
        <>
          <AnswerPlanView plan={t.plan} beside known={here ? known : undefined} onPoint={here ? show : undefined} onRest={here ? rest : undefined} recordId={here ? sheet.recordId : undefined} reads={reads} />
          <ProposedChanges list={t.plan.changes ?? []} model={t.plan.usage.models?.[t.plan.usage.models.length - 1] ?? 'Postdoc'} />
          {answered && (
            <button type="button" className="btn btn-sm" onClick={() => pinAnswer(t, talkId)}>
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
          onClick={() => {
            const { turnId } = startAsk({ text: t.question, conversationId: talkId, context: contextAgain(t.context), shown: t.context });
            const asked = askedFrom.get(t.id);
            if (asked) askedFrom.set(turnId, asked);
          }}
          data-testid="ask-again"
        >
          <RotateCcw size={13} aria-hidden /> Ask again
        </button>
      )}
      {tip && (
        <div role="tooltip" className="fixed z-[60] of-float px-2.5 py-1.5 text-[12px] leading-[16px] max-w-[260px] pointer-events-none -translate-y-full" style={{ left: tip.left, top: tip.top - 6 }} data-testid="answer-tip">
          {tip.words}
        </div>
      )}
    </article>
  );
}

/** What a question went with and the run it belongs to, for good. Once the person has moved on, the way back is alongside it. */
function AskedAbout({ t, sheet, here }: { t: LiveTurn; sheet: FlowsheetSheet; here: boolean }) {
  const s = useSheet();
  const c = t.context;
  if (!c) return null;
  const from = askedFrom.get(t.id);
  const say = (ref: string, label: string) => from?.words.get(ref) ?? (here ? named(sheet, ref) : label);
  const refs = c.refs.map((r) => ({ ref: r.ref, words: say(r.ref, r.label) }));
  // What the question set alongside a held result says where the person stood; the held result goes with them.
  const about = refs.filter((r) => r.ref !== c.on).map((r) => targetOf(r.ref) ?? r.ref);
  const stood = about.length ? about : refs.map((r) => targetOf(r.ref) ?? r.ref);
  const now = [s.value, realRef(s.sel), s.probing?.a, s.probing?.b, ...s.region, s.scope.loop ? loopRef(s.scope.loop) : null].map((r) => (r ? (targetOf(r) ?? r) : null));
  const moved = !here || (stood.length > 0 && !stood.some((r) => now.includes(r)));
  const back = async () => {
    if (from?.place && (await goPlace(from.place))) return useSheet.getState().set({ side: 'postdoc' });
    if (!here) await s.open(c.flowsheetId);
    if (useSheet.getState().sheet?.recordId !== c.flowsheetId || !refs[0]) return;
    useSheet.getState().goTo(refs[0].ref);
    if (targetOf(refs[0].ref) !== refs[0].ref) void useSheet.getState().investigate(refs[0].ref);
    useSheet.getState().set({ side: 'postdoc' });
  };
  return (
    <div className={cx('text-[12.5px] leading-[19px]', moved && 'rounded-md border border-line bg-surface-0 px-2.5 py-1.5')} data-testid="asked-about" data-moved={moved}>
      <span className="text-ink-soft">Asked about </span>
      {refs.map((r, i) => (
        <span key={r.ref}>
          {i > 0 && <span className="text-ink-soft">{i === refs.length - 1 ? ' and ' : ', '}</span>}
          <span className="font-medium text-violet">{r.words}</span>
        </span>
      ))}
      {!refs.length && 'the plant'}
      <span className="text-ink-soft">
        {' '}
        on <span className="font-num text-ink whitespace-nowrap">{runWords(c.runId)}</span>
      </span>
      {c.unresolved.length > 0 && <span className="block text-ink-soft">Left unread: {c.unresolved.join('; ')}</span>}
      {moved && (
        <button type="button" className="mt-0.5 flex items-center gap-1 min-h-[24px] font-medium underline decoration-dotted underline-offset-2 hover:decoration-solid" onClick={() => void back()} data-testid="asked-back">
          <CornerUpLeft size={12} aria-hidden /> {here ? 'Show what it was asked about' : `Open ${runWords(c.runId)}`}
        </button>
      )}
    </div>
  );
}

const pinAnswer = (t: LiveTurn, talkId: string) =>
  keepNow('pin', {
    title: t.question.slice(0, 120),
    question: t.question,
    conversationId: talkId,
    turnId: t.id,
    excerpt: (t.plan!.claims[0]?.text ?? t.plan!.declined ?? '').slice(0, 1200) || null,
    ...(t.context ? { flowsheetId: t.context.flowsheetId, runId: t.context.runId, refs: t.context.refs.map((r) => r.ref), trace: t.context.trace, probe: t.context.probe } : {}),
  });
