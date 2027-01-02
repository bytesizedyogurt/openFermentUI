// Asking Postdoc from anywhere in the app: the Postdoc screen and the sheet's
// workspace ask the same way, and either can stop or follow what the other
// asked.
//
// `startAsk` keeps the question as a turn of a Live conversation in the store,
// asks the service through its stream, and writes each step, the answer or the
// failure into that turn. Every write goes through the store, so an answer
// lands in its conversation whichever screen is open when it comes. The
// streams in flight are held here once, by turn id, so `isAsking` and
// `stopAsk` answer for every surface.
//
// NO FALLBACK when it fails: every answer on the page is the service's own.
// When nothing answers at all, the question never reached a
// service: its turn is taken back, and the conversation with it when it was
// begun for this question, and `ended` says `unreachable` so the surface can
// put the question back in its box.
import { useEffect } from 'react';
import { reviewerName, timeId, useStore } from '@/store';
import { askPostdocStream, fetchConversation, postdocHealth, PostdocDown, type AskContext, type Health, type LiveConversation, type TurnContext } from './postdoc';

/** How an ask ended. `failed` carries what the service's health read right after, `unreachable` that nothing answers. */
export type AskEnd =
  | { status: 'answered' | 'stopped' }
  | { status: 'failed'; health: Health | null }
  | { status: 'unreachable' };

export interface Asked {
  conversationId: string;
  turnId: string;
  /** Settles when the turn has ended, however it ended; it never rejects. */
  ended: Promise<AskEnd>;
}

/** The streams in flight, by turn id. Module-level, so Stop reaches a question
 * asked before the surface last mounted, from any surface. */
const inflight = new Map<string, AbortController>();

/** Whether this page is waiting on the turn's answer. */
export const isAsking = (turnId: string): boolean => inflight.has(turnId);

/** How often a turn the service is answering for another page, or from before a reload, is looked at. */
const FOLLOW_MS = 2000;

/**
 * A turn running with no stream in this page (asked before a reload, or in another tab) is being answered on the
 * service: follow it there, and take the service's turn once it ends.
 */
export function useFollowTurns(conversations: LiveConversation[]): void {
  // One "conversation turn" line each, so the timer restarts only when the set changes.
  const followed = conversations
    .flatMap((c) => c.turns.filter((t) => t.status === 'running' && !isAsking(t.id)).map((t) => `${c.id} ${t.id}`))
    .join('\n');
  useEffect(() => {
    if (!followed) return;
    const waiting = followed.split('\n').map((line) => line.split(' '));
    const ac = new AbortController();
    const timer = setInterval(() => {
      for (const id of new Set(waiting.map(([c]) => c)))
        fetchConversation(id, ac.signal)
          .then((held) => {
            for (const t of held.turns)
              if (waiting.some(([c, turnId]) => c === id && turnId === t.id) && t.status !== 'running')
                useStore.getState().patchLiveTurn(id, t.id, t);
          })
          .catch(() => undefined);
    }, FOLLOW_MS);
    return () => {
      ac.abort();
      clearInterval(timer);
    };
  }, [followed]);
}

/** Stop waiting for a turn's answer; the service stops before its next model call. */
export function stopAsk(turnId: string): void {
  inflight.get(turnId)?.abort();
}

/** What a turn was asked about, to ask it again: by the refs the service read, whose values it reads anew. */
export const contextAgain = (context: TurnContext | null | undefined): AskContext | null =>
  context ? { flowsheetId: context.flowsheetId, refs: context.refs.map((r) => r.ref), trace: context.trace, probe: context.probe, ...(context.on ? { on: context.on } : {}) } : null;

/**
 * Ask one question, in the conversation named or in a new one titled by it.
 * `context` is what the person points at on a sheet, refs only: the service
 * reads it from its own record and the turn keeps what it read. `shown` is the
 * same as the person saw it on their labels, which the turn wears until the
 * service says what it read. `onReached` is called as the service is heard from.
 */
export function startAsk({
  text,
  conversationId,
  context,
  shown,
  onReached,
}: {
  text: string;
  conversationId?: string | null;
  context?: AskContext | null;
  shown?: TurnContext | null;
  onReached?: () => void;
}): Asked {
  const store = useStore.getState();
  const convId = conversationId ?? store.startLiveConversation(text.slice(0, 60));
  const turnId = timeId('lt');
  const by = reviewerName();
  const ac = new AbortController();
  inflight.set(turnId, ac);
  store.addLiveTurn(convId, {
    id: turnId,
    question: text,
    // Written as the service writes a time: ISO, in UTC.
    askedAt: new Date().toISOString(),
    steps: [],
    plan: null,
    error: null,
    status: 'running',
    by,
    artifactIds: [],
    context: shown ?? null,
  });
  return { conversationId: convId, turnId, ended: follow(text, convId, turnId, by, ac, context ?? null, onReached) };
}

async function follow(
  text: string,
  convId: string,
  turnId: string,
  by: string | null,
  ac: AbortController,
  context: AskContext | null,
  onReached?: () => void,
): Promise<AskEnd> {
  const patch = useStore.getState().patchLiveTurn;
  try {
    const plan = await askPostdocStream(
      text,
      (step) => {
        onReached?.();
        patch(convId, turnId, { step });
      },
      {
        signal: ac.signal,
        conversationId: convId,
        turnId,
        by,
        context,
        onTurn: (turn) => {
          if (turn.context) patch(convId, turnId, { context: turn.context });
        },
      },
    );
    onReached?.();
    patch(convId, turnId, { plan, status: 'answered' });
    return { status: 'answered' };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      patch(convId, turnId, { status: 'stopped' });
      return { status: 'stopped' };
    }
    if (err instanceof PostdocDown) {
      const health = await postdocHealth().catch(() => null);
      if (health === null) {
        // Nothing answers, so the question was never asked.
        useStore.getState().dropLiveTurn(convId, turnId);
        return { status: 'unreachable' };
      }
      patch(convId, turnId, { status: 'failed', error: { message: err.message, remedy: err.remedy } });
      return { status: 'failed', health };
    }
    patch(convId, turnId, {
      status: 'failed',
      error: {
        message: 'The request to Postdoc failed.',
        remedy: 'Check the service log for details.',
      },
    });
    return { status: 'failed', health: null };
  } finally {
    inflight.delete(turnId);
  }
}
