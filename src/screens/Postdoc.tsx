// Postdoc: the project's conversations, and the open one with its questions and
// answers.
//
// Every answer on this screen comes from the service: Postdoc's bounded loop in
// openferment-core, its steps drawn as they arrive. With the service down the
// screen says so and what to do, the conversations stay where they were, and a
// question typed meanwhile stays in the box.
import { useEffect, useRef, useState } from 'react';
import { MessageSquarePlus, RefreshCw, Send, Sparkles, Square } from 'lucide-react';
import { useStore } from '@/store';
import { href, navigate, useRoute } from '@/router';
import { Button, Card, cx, StateBlock, Callout } from '@/components/ui';
import { useAway } from '@/components/ServiceNotice';
import { AnswerPlanView, PostdocDownNotice } from '@/components/AnswerPlanView';
import {
  fetchConversation,
  postdocHealth,
  type AskContext,
  type Health,
  type LiveConversation,
  type LiveTurn,
} from '@/lib/postdoc';
import { contextAgain, isAsking, startAsk, stopAsk } from '@/lib/askPostdoc';
import { PlanTrace } from '@/components/PlanTrace';
import { TraceCards } from '@/components/TraceCards';
import { stamp } from '@/lib/proforma';

/**
 * A conversation of questions, each answered by Postdoc's bounded loop, its steps
 * drawn as the service completes them: what was searched, what came back, how
 * long it took.
 *
 * A turn is a question and the AnswerPlan the service returned (LiveTurn), in its
 * own list (`liveConversations`), saved in the open project's rows
 * (lib/projectState.ts): a citation followed and returned from, or a reload,
 * finds the conversation where it was. Each question names its conversation and
 * its turn, and the service keeps it as that turn (postdoc/conversations.py): a
 * follow-up's history is what the service stores of the conversation, and a turn
 * the service is still answering after a reload is followed there until it ends
 * (`fetchConversation`).
 */

/** How often a turn the service is answering for another page, or from before a reload, is looked at. */
const FOLLOW_MS = 2000;

const TURN_NOTE: Record<Exclude<LiveTurn['status'], 'running' | 'answered' | 'failed'>, string> = {
  stopped: 'Stopped before the answer was complete. The steps so far are saved.',
  interrupted: 'Interrupted before the answer was complete. The service stopped or the page closed. Ask again.',
};

function LiveTurnView({
  turn,
  latest,
  room,
  onAskAgain,
}: {
  turn: LiveTurn;
  latest: boolean;
  /** At least the view's height, so that a short last turn can scroll its question to the top. */
  room: boolean;
  onAskAgain: (turn: LiveTurn) => void;
}) {
  const running = turn.status === 'running' && isAsking(turn.id);
  const steps = turn.plan?.trace ?? turn.steps;
  return (
    <article className={cx('space-y-3', room && 'min-h-[100cqh]')} data-testid="live-turn" data-turn={turn.id}>
      <div className="flex items-baseline gap-2">
        <span className="text-caption uppercase tracking-wide text-ink-soft shrink-0">Asked</span>
        <p className="text-reading text-ink flex-1">{turn.question}</p>
        <span className="font-num text-caption text-ink-soft shrink-0">{shownAt(turn.askedAt)}</span>
      </div>

      {(running || steps.length > 0) && (
        <Card className="px-4 py-2">
          <div className="text-caption uppercase tracking-wide text-ink-soft mb-1">Steps</div>
          {latest || running ? (
            <PlanTrace steps={steps} running={running} />
          ) : (
            <details>
              <summary className="cursor-pointer text-caption text-ink-soft py-1">
                {steps.length} {steps.length === 1 ? 'step' : 'steps'}
              </summary>
              <PlanTrace steps={steps} running={false} />
            </details>
          )}
        </Card>
      )}

      {turn.status === 'failed' && turn.error && (
        <PostdocDownNotice message={turn.error.message} remedy={turn.error.remedy}>
          <button className="btn btn-sm mt-2" onClick={() => onAskAgain(turn)}>
            <RefreshCw size={12} /> Ask again
          </button>
        </PostdocDownNotice>
      )}
      {(turn.status === 'stopped' || turn.status === 'interrupted') && (
        <Callout kind="info" title={turn.status === 'stopped' ? 'Stopped' : 'No answer received'}>
          <p className="text-ink">{TURN_NOTE[turn.status]}</p>
          <button className="btn btn-sm mt-2" onClick={() => onAskAgain(turn)}>
            <RefreshCw size={12} /> Ask again
          </button>
        </Callout>
      )}
      {turn.status === 'running' && !running && (
        // A running turn with no stream behind it: the page reloaded mid-answer.
        <Callout kind="info" title="No answer received">
          <p className="text-ink">{TURN_NOTE.interrupted}</p>
          <button className="btn btn-sm mt-2" onClick={() => onAskAgain(turn)}>
            <RefreshCw size={12} /> Ask again
          </button>
        </Callout>
      )}

      {turn.plan && !running && <AnswerPlanView plan={turn.plan} context={turn.context} />}
    </article>
  );
}

function LivePanel({
  conversation,
  missing,
  namedTurn,
  onAsk,
}: {
  conversation: LiveConversation | null;
  missing: boolean;
  namedTurn: string | undefined;
  onAsk: (turn: LiveTurn) => void;
}) {
  const turns = conversation?.turns ?? [];
  return (
    <div className="space-y-3 pt-1">
      {turns.map((t, i) => (
        <div key={t.id} className={cx(i > 0 && 'pt-4 border-t border-line')}>
          <LiveTurnView turn={t} latest={i === turns.length - 1} room={t.id === namedTurn && i === turns.length - 1} onAskAgain={onAsk} />
        </div>
      ))}

      {turns.length === 0 && (
        <div className="pt-6">
          <StateBlock
            title={missing ? 'Conversation not found' : 'New conversation'}
            body={
              missing
                ? 'The conversation this address names is not in this project. A question asked here starts a new one.'
                : "Ask about this project's documents or results."
            }
            icon={<Sparkles size={28} />}
          />
        </div>
      )}
    </div>
  );
}

/** A conversation's or a turn's time on the page: an ISO time to the minute,
 *  marked UTC; a time an earlier page wrote as a local minute, as it was written. */
function shownAt(at: string): string {
  return at.includes('T') ? stamp(at) : at;
}

/** What `activeId` holds after "New conversation", before its first question. */
const NEW_CONVERSATION = 'new';

export default function Postdoc({ sessionId, initialQuery }: { sessionId?: string; initialQuery?: string }) {
  const liveConversations = useStore((s) => s.liveConversations);
  const projectId = useStore((s) => s.projectId);
  const rowsRead = useStore((s) => s.stateSeen !== null);
  const route = useRoute();

  const [activeId, setActiveId] = useState<string | null>(sessionId ?? null);
  const [input, setInput] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);
  const handledQuery = useRef<string | null>(null);
  const draft = route.query.get('draft');

  // The live turns are in the store (`liveConversations`), so this component has
  // only what it is showing and whether the service answers.
  const [health, setHealth] = useState<Health | null>(null);
  const [healthChecked, setHealthChecked] = useState(false);
  // An answer streamed since the page loaded: the service is there, whatever
  // the health probe last said.
  const [reached, setReached] = useState(false);
  const away = useAway();

  // Lets the screen tell "not running" from "running without a key" — two
  // different problems with two different fixes.
  const probeHealth = (signal?: AbortSignal) =>
    postdocHealth(signal)
      .then((h) => {
        setHealth(h);
        return h;
      })
      .catch(() => {
        setHealth(null);
        // The page looks for the service again, and says that it is away.
        void useStore.getState().loadProjects();
        return null;
      })
      .finally(() => setHealthChecked(true));

  useEffect(() => {
    const ac = new AbortController();
    void probeHealth(ac.signal);
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [away]);

  // A link to a conversation opens it.
  useEffect(() => {
    if (sessionId) setActiveId(sessionId);
  }, [sessionId]);

  // With nothing chosen, the latest conversation is resumed; "New
  // conversation" shows an empty one until its first question.
  const conversation =
    liveConversations.find((c) => c.id === activeId) ?? (activeId === null ? (liveConversations[0] ?? null) : null);
  const running = !!conversation?.turns.some((t) => t.status === 'running' && isAsking(t.id));
  // An address that names a conversation the project does not have.
  const missing = rowsRead && !conversation && activeId !== null && activeId !== NEW_CONVERSATION;
  // The question the address names (?turn=), when the open conversation holds it.
  const namedTurn = conversation?.turns.find((t) => t.id === route.query.get('turn'))?.id;
  const down = healthChecked && health === null && !reached;
  // The service is there and its model cannot be asked.
  const noKey = !!health?.ok && !health.hasKey;

  // A turn running with no stream in this page (asked before a reload, or in
  // another tab) is being answered on the service: follow it there, and take
  // the service's turn once it ends.
  const followed = (conversation?.turns ?? [])
    .filter((t) => t.status === 'running' && !isAsking(t.id))
    .map((t) => t.id)
    .join(' ');
  useEffect(() => {
    const id = conversation?.id;
    if (!followed || !id) return;
    const ac = new AbortController();
    const timer = setInterval(() => {
      fetchConversation(id, ac.signal)
        .then((held) => {
          for (const t of held.turns)
            if (followed.split(' ').includes(t.id) && t.status !== 'running') useStore.getState().patchLiveTurn(id, t.id, t);
        })
        .catch(() => undefined);
    }, FOLLOW_MS);
    return () => {
      ac.abort();
      clearInterval(timer);
    };
  }, [followed, conversation?.id]);

  // A question handed over in the address (?q=) is asked once, after the
  // health probe has settled, and then leaves the address so a reload or
  // Back does not ask it again.
  useEffect(() => {
    if (!initialQuery) {
      handledQuery.current = null;
      return;
    }
    if (!healthChecked || handledQuery.current === initialQuery) return;
    handledQuery.current = initialQuery;
    void ask(initialQuery, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery, healthChecked]);

  // A question handed over to be finished (?draft=) goes in the box of a new conversation, for the person to send.
  useEffect(() => {
    if (!draft) return;
    setInput(draft);
    navigate(`/postdoc/${NEW_CONVERSATION}`, { replace: true });
  }, [draft]);

  const steps = conversation?.turns.reduce((n, t) => n + t.steps.length + (t.plan ? 1 : 0), 0) ?? 0;
  useEffect(() => {
    const named = namedTurn ? document.querySelector(`[data-turn="${CSS.escape(namedTurn)}"]`) : null;
    if (named) named.scrollIntoView({ behavior: 'smooth', block: 'start' });
    else bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [conversation?.id, conversation?.turns.length, steps, namedTurn]);

  /**
   * One question, asked through `startAsk` (lib/askPostdoc.ts), which keeps it as
   * a turn in the store and writes its answer there, whichever screen is open by
   * then. This screen shows the conversation it is in.
   *
   * When nothing answers at all, the question never reached a service:
   * `startAsk` takes its turn back, and here the page goes back to where it
   * was and the question goes back in the box to send once the service is
   * started. With no API key nothing is asked, and the question waits in the
   * box.
   */
  async function ask(text: string, fresh: boolean, context: AskContext | null = null) {
    if (noKey) {
      setInput((typed) => (typed.trim() ? typed : text));
      if (fresh) navigate(`/postdoc/${NEW_CONVERSATION}`, { replace: true });
      return;
    }
    const before = { activeId, path: route.path };
    const current = fresh ? null : conversation;
    const { conversationId: convId, ended } = startAsk({ text, conversationId: current?.id, context, onReached: () => setReached(true) });
    setActiveId(convId);
    if (route.path !== `/postdoc/${convId}` || route.query.has('q') || route.query.has('turn'))
      navigate(`/postdoc/${convId}`, { replace: true });

    const end = await ended;
    if (end.status === 'failed' && end.health) {
      setHealth(end.health);
      setHealthChecked(true);
    } else if (end.status === 'unreachable') {
      setHealth(null);
      setHealthChecked(true);
      setReached(false);
      setInput((typed) => (typed.trim() ? typed : text));
      if (!current) {
        setActiveId(before.activeId);
        navigate(before.path === `/postdoc/${convId}` ? '/postdoc' : before.path, { replace: true });
      }
    }
  }

  const stop = () => {
    for (const t of conversation?.turns ?? []) stopAsk(t.id);
  };

  const submit = () => {
    const text = input.trim();
    if (!text || running || noKey) return;
    setInput('');
    void ask(text, false);
  };

  return (
    <div className="flex gap-4 items-start" style={{ height: 'calc(100vh - 96px)' }}>
      {/* Conversations, newest first, saved with the project. */}
      <aside className="w-[240px] shrink-0 flex flex-col h-full" aria-label="Conversations">
        <Button
          className="w-full justify-center mb-2"
          onClick={() => {
            setActiveId(NEW_CONVERSATION);
            navigate(`/postdoc/${NEW_CONVERSATION}`);
          }}
        >
          <MessageSquarePlus size={14} /> New conversation
        </Button>
        {liveConversations.length > 0 && (
          <a className="block w-full text-left px-2.5 py-2 mb-1 rounded-btn text-body hover:bg-ink-soft/[0.06]" href={href('/postdoc/answers')}>
            Answers in this project
          </a>
        )}
        <div className="flex-1 overflow-y-auto space-y-1" data-testid="live-conversations">
          {rowsRead && liveConversations.length === 0 && (
            <p className="text-caption text-ink-soft px-2.5 py-2" data-testid="live-conversations-none">
              No conversations yet. Conversations are saved with the project.
            </p>
          )}
          {liveConversations.map((c) => (
            <button
              key={c.id}
              onClick={() => {
                setActiveId(c.id);
                navigate(`/postdoc/${c.id}`);
              }}
              className={cx(
                'w-full text-left px-2.5 py-2 rounded-btn',
                c.id === conversation?.id ? 'bg-accent-wash' : 'hover:bg-ink-soft/[0.06]',
              )}
            >
              <div className="text-body truncate" title={c.title}>
                {c.title}
              </div>
              <div className="text-caption text-ink-soft">
                <span className="font-num">{shownAt(c.startedAt)}</span> · <span className="font-num">{c.turns.length}</span>{' '}
                {c.turns.length === 1 ? 'question' : 'questions'}
              </div>
            </button>
          ))}
        </div>
      </aside>

      {/* Conversation */}
      <div className="flex-1 min-w-0 flex flex-col h-full">
        <h1 className="text-page-title font-semibold truncate mb-2">{conversation?.title ?? 'Postdoc'}</h1>

        <div className="flex-1 overflow-y-auto pr-1 space-y-3 [container-type:size]">
          <LivePanel
            conversation={conversation}
            missing={missing}
            namedTurn={namedTurn}
            onAsk={(turn) => void ask(turn.question, false, contextAgain(turn.context))}
          />
          <div ref={bottomRef} />
        </div>

        {/* Composer */}
        <div className="pt-3 mt-2 border-t border-line">
          {noKey && (
            <div className="mb-2" data-testid="postdoc-no-key">
              <Callout kind="warn" title="Postdoc has no API key">
                Whoever runs the service adds one and restarts it.
              </Callout>
            </div>
          )}
          {down && (
            <p className="mb-2 text-body text-ink-soft" data-testid="postdoc-down">
              Your question stays in the box until the service responds.
            </p>
          )}

          <div className="flex items-end gap-2">
            <div className="flex-1">
              <textarea
                className="input block font-sans resize-none"
                rows={2}
                placeholder={
                  conversation && conversation.turns.length > 0
                    ? 'Ask a follow-up question'
                    : 'Ask a question'
                }
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    submit();
                  }
                }}
                aria-label="Ask a question"
              />
            </div>
            {running ? (
              <Button onClick={stop} style={{ minHeight: 40 }} data-testid="stop-ask">
                <Square size={13} /> Stop
              </Button>
            ) : (
              <Button variant="primary" onClick={submit} disabled={!input.trim() || noKey} style={{ minHeight: 40 }}>
                <Send size={14} /> Send
              </Button>
            )}
          </div>
        </div>
      </div>

      {projectId && (
        <aside className="w-[320px] shrink-0 h-full overflow-y-auto" aria-label="Tool calls and runs">
          <TraceCards project={projectId} />
        </aside>
      )}
    </div>
  );
}
