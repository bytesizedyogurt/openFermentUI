// The question box at the foot of the side panel. Above the words stand the labels of what will go with them, each with
// a way to take it off; a suggested question lands in the box for a person to change, and only Send asks it.
import { useEffect, useMemo, useRef, useState } from 'react';
import { CirclePlus, Pin, Send, Square, X } from 'lucide-react';
import { useStore } from '@/store';
import { cx } from '@/components/ui';
import { isAsking, startAsk, stopAsk } from '@/lib/askPostdoc';
import { postdocHealth, type Health } from '@/lib/postdoc';
import type { FlowsheetSheet } from '@/lib/sheet';
import { attachedNow, contextOf, inWords, limitWords, provisional, suggest, useAsking, type Attached } from './asking';
import { placeNow, runWords, toSheet, useHeld, type Place } from './held';
import { useScale } from './scale/store';
import { useSheet } from './state';

/** What the service last said of itself. Asked again when the person comes back to the page, and now and then while it cannot answer. */
let said: { health: Health | 'down'; at: number } | null = null;
const FRESH_MS = 15_000;
export function useCannot(turns: number): string | null {
  const [health, setHealth] = useState<Health | null | 'down'>(said?.health ?? null);
  const asked = useRef(turns);
  const cannot = health === 'down' ? 'The service is not answering, so Postdoc cannot either.' : health && !health.hasKey ? 'The service has no model key, so Postdoc cannot answer.' : null;
  useEffect(() => {
    const ac = new AbortController();
    const hear = (health: Health | 'down') => {
      said = { health, at: Date.now() };
      setHealth(health);
    };
    const look = () =>
      void postdocHealth(ac.signal)
        .then(hear)
        .catch(() => !ac.signal.aborted && hear('down'));
    // The box is built again at every record, and what was heard a moment ago still holds; a turn since may have changed it.
    if (asked.current !== turns || !said || Date.now() - said.at > FRESH_MS) look();
    asked.current = turns;
    window.addEventListener('focus', look);
    const timer = cannot ? setInterval(look, FRESH_MS) : undefined;
    return () => {
      ac.abort();
      window.removeEventListener('focus', look);
      clearInterval(timer);
    };
  }, [turns, cannot]);
  return cannot;
}

/** What each question of this visit was asked with, by turn: its labels in the person's words, and the place it was asked from. */
export const askedFrom = new Map<string, { place: Place | null; words: Map<string, string> }>();

/** Words typed and not sent, by project and record, for as long as this tab is open: changing projects loads the page again. */
const unsentKey = (home: string) => `openferment.unsent.${home}`;
const unsent = {
  get: (home: string) => {
    try {
      return sessionStorage.getItem(unsentKey(home)) ?? '';
    } catch {
      return '';
    }
  },
  set: (home: string, text: string) => {
    try {
      if (text) sessionStorage.setItem(unsentKey(home), text);
      else sessionStorage.removeItem(unsentKey(home));
    } catch {
      /* a closed store keeps nothing, and the box works without it */
    }
  },
};

/** What will go with a question asked now, read again as the person moves. */
export function useAttached(): ReturnType<typeof attachedNow> {
  const s = useSheet();
  const held = useHeld((h) => h.held);
  const off = useAsking((a) => a.off);
  const heldAlone = useAsking((a) => a.heldAlone);
  const stop = useScale((x) => x.stop);
  const picked = useScale((x) => x.picked);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => attachedNow(s, held, { off, heldAlone }), [s.sheet, s.value, s.sel, s.probing, s.region, s.scope, held, off, heldAlone, stop, picked]);
}

/** Whether an answer under this conversation is on the screen now. */
const reading = (conversationId: string) => {
  const s = useSheet.getState();
  return s.sideOpen && s.side === 'postdoc' && !!s.sheet && s.talks[s.sheet.recordId] === conversationId;
};

export function Composer({ sheet }: { sheet: FlowsheetSheet }) {
  const s = useSheet();
  const held = useHeld((h) => h.held);
  const { on, off, over } = useAttached();
  const home = `${s.project}/${sheet.recordId}`;
  const [text, setText] = useState(() => unsent.get(home));
  const box = useRef<HTMLTextAreaElement>(null);
  const talk = useStore((x) => x.liveConversations.find((c) => c.id === s.talks[sheet.recordId]));
  const running = talk?.turns.find((t) => t.status === 'running' && isAsking(t.id));
  useEffect(() => {
    unsent.set(home, text);
  }, [home, text]);
  // Words typed in Find land here for a person to add to, and Send still asks them.
  const given = useAsking((a) => a.words);
  useEffect(() => {
    if (given === null) return;
    // What stands in the box unsent is the person's own, and stays over the words that arrive.
    setText((t) => (t.trim() && t.trim() !== given.trim() ? `${t.trimEnd()}\n${given}` : given));
    useAsking.setState({ words: null });
    box.current?.focus();
  }, [given]);
  const cannot = useCannot(talk?.turns.length ?? 0);
  const names = on.map(inWords);
  const about = names.length === 0 ? 'this plant' : names.length < 3 ? names.join(' and ') : `these ${names.length}`;

  const send = (q: string) => {
    const words = q.trim();
    if (!words || running || cannot) return;
    const now = useSheet.getState();
    const { project } = now;
    const place = placeNow();
    setText('');
    const { conversationId, turnId, ended } = startAsk({ text: words, conversationId: talk?.id ?? null, context: contextOf(now, held, on), shown: provisional(now, held, on) });
    askedFrom.set(turnId, { place, words: new Map(on.map((x) => [x.ref, x.words])) });
    now.set({ side: 'postdoc', sideOpen: true, talks: { ...now.talks, [sheet.recordId]: conversationId } });
    void ended.then((end) => {
      if (useSheet.getState().project !== project) return;
      if (end.status === 'unreachable') {
        unsent.set(home, words);
        setText((t) => t || words);
        useStore.getState().toast({ kind: 'warn', text: 'The service is not answering, so the question was not sent. It is back in the box.' });
      } else if (end.status !== 'stopped' && !reading(conversationId))
        useAsking.setState((a) => ({ arrived: [...a.arrived, { conversationId, turnId, about: `${names[0] ?? 'the plant'} on ${runWords(sheet.runId)}` }] }));
    });
  };

  return (
    <div className="border-t border-line p-3 bg-surface-1 shrink-0" data-testid="composer">
      {s.side === 'postdoc' && !text && !running && (
        <div className="flex flex-wrap gap-1.5 mb-2" role="group" aria-label="Questions to start from">
          {suggest(s, on).map((q) => (
            <button
              key={q}
              type="button"
              className="text-[12.5px] leading-[17px] rounded-md border border-line px-2 py-[3px] min-h-[26px] text-left hover:border-ink/50 hover:bg-ink/[0.04]"
              onClick={() => {
                setText(q);
                box.current?.focus();
              }}
              data-testid="suggested"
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
        className="rounded-lg border border-line bg-surface-1 has-[textarea:focus-visible]:border-accent has-[textarea:focus-visible]:ring-2 has-[textarea:focus-visible]:ring-accent/40"
      >
        <Labels on={on} off={off} box={box} />
        <div className="flex items-end gap-1.5 pl-2.5 pr-1.5 py-1.5">
          <textarea
            id="sheet-ask"
            ref={box}
            rows={1}
            className="flex-1 min-w-0 bg-transparent resize-none !outline-none text-[13.5px] leading-[20px] py-1.5 max-h-[120px]"
            style={{ height: Math.min(120, 32 + 20 * (text.split('\n').length - 1 + Math.floor(text.length / 44))) }}
            placeholder={about.length > 32 ? `Ask about ${on.length === 1 ? 'this' : 'these'}` : `Ask about ${about}`}
            aria-label={`Ask Postdoc about ${about}`}
            aria-describedby="sheet-ask-note"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send(text);
              }
              if (e.key === 'Backspace' && !text && on.length) {
                e.preventDefault();
                takeOff(on[on.length - 1].ref);
              }
              if (e.key === 'Escape') {
                // The keyboard goes to the sheet, where the next Escape puts away what is open there.
                e.stopPropagation();
                toSheet();
              }
            }}
            data-testid="sheet-ask"
          />
          {running ? (
            <button type="button" className="btn btn-sm !h-9" onClick={() => stopAsk(running.id)} data-testid="sheet-ask-stop">
              <Square size={12} aria-hidden /> Stop
            </button>
          ) : (
            <button type="submit" className="w-9 h-9 grid place-items-center rounded-md bg-ink text-surface-1 disabled:opacity-35 shrink-0" disabled={!text.trim() || !!cannot} title={cannot ?? 'Send (Enter)'} aria-label="Send to Postdoc">
              <Send size={15} />
            </button>
          )}
        </div>
      </form>
      <div id="sheet-ask-note" className="text-[12px] leading-[17px] text-ink-soft" aria-live="polite">
        {over.length > 0 && <p className="mt-1.5">{limitWords(over)}</p>}
        <HeldElsewhere sheet={sheet} />
        {cannot && (s.side === 'postdoc' || !!text.trim()) && (
          <p className="mt-1.5" data-testid="postdoc-unavailable">
            {cannot} {text.trim() ? 'Your question is kept here until it can.' : 'Everything else on the sheet reads the record itself and works.'}
          </p>
        )}
      </div>
    </div>
  );
}

const takeOff = (ref: string) => useAsking.setState((a) => ({ off: [...a.off, ref] }));

/** What goes with the question: a label each, with a button that takes it off. Backspace in the empty box takes off the last. */
function Labels({ on, off, box }: { on: Attached[]; off: Attached[]; box: React.RefObject<HTMLTextAreaElement> }) {
  const row = useRef<HTMLDivElement>(null);
  if (!on.length && !off.length) return null;
  const remove = (x: Attached, i: number) => {
    takeOff(x.ref);
    // The keyboard goes on from where it was: the next label, or the box.
    requestAnimationFrame(() => (row.current?.querySelectorAll<HTMLButtonElement>('[data-off]')[i] ?? box.current)?.focus());
  };
  return (
    <div ref={row} className="flex flex-wrap gap-1 px-1.5 pt-1.5" role="group" aria-label="What your question goes with" data-testid="ask-labels">
      {on.map((x, i) => (
        <span key={x.ref} className="inline-flex items-center max-w-full h-6 rounded-md bg-violet-wash text-violet text-[12.5px] font-medium pl-2" data-testid="ask-label" data-ref={x.ref} data-role={x.role}>
          {x.role === 'held' && <Pin size={11} className="shrink-0 mr-1" aria-label="Held:" />}
          {(x.role === 'a' || x.role === 'b') && <span className="shrink-0 mr-1 font-semibold" aria-label={x.role === 'a' ? 'First:' : 'Second:'}>{x.role.toUpperCase()}</span>}
          <span className="truncate" title={x.words}>
            {x.words}
          </span>
          <button type="button" className="shrink-0 w-6 h-6 grid place-items-center rounded-md hover:bg-violet/15" aria-label={`Leave ${x.words} out of the question`} title="Leave out of the question" onClick={() => remove(x, i)} data-off>
            <X size={12} aria-hidden />
          </button>
        </span>
      ))}
      {off.length > 0 && (
        <button
          type="button"
          className={cx('inline-flex items-center gap-1 h-6 rounded-md border border-dashed border-ink/40 px-1.5 text-[12.5px] text-ink-soft hover:text-ink hover:border-ink')}
          onClick={() => {
            useAsking.setState({ off: [] });
            box.current?.focus();
          }}
          title={`Add ${off.map((x) => x.words).join(', ')}`}
          data-testid="ask-add"
        >
          <CirclePlus size={12} aria-hidden /> Add what is selected
        </button>
      )}
    </div>
  );
}

/** A result held from another run stays out of a question about this one, and can be asked about by itself. */
function HeldElsewhere({ sheet }: { sheet: FlowsheetSheet }) {
  const held = useHeld((h) => h.held);
  const { heldAlone, set } = useAsking();
  const side = useSheet((s) => s.side);
  if (!held || held.recordId === sheet.recordId || side !== 'postdoc') return null;
  return (
    <p className="mt-1.5" data-testid="ask-held-elsewhere">
      {heldAlone ? `This question is read on ${runWords(held.runId)}, which the held result belongs to.` : `${held.label} is held from ${runWords(held.runId)}, so it stays out of a question about ${runWords(sheet.runId)}.`}{' '}
      <button type="button" className="underline decoration-dotted underline-offset-2 hover:decoration-solid text-ink" onClick={() => set({ heldAlone: !heldAlone, off: [] })}>
        {heldAlone ? `Ask about ${runWords(sheet.runId)}` : 'Ask about it by itself'}
      </button>
    </p>
  );
}
