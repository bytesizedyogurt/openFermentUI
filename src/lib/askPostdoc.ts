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
import { reviewerName, timeId, useStore } from '@/store';
import { askPostdocStream, postdocHealth, PostdocDown, type AskContext, type Health, type TurnContext } from './postdoc';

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

/** Stop waiting for a turn's answer; the service stops before its next model call. */
export function stopAsk(turnId: string): void {
  inflight.get(turnId)?.abort();
}

/** What a turn was asked about, to ask it again: the refs the service read, and none of the values it read then. */
export const contextAgain = (context: TurnContext | null | undefined): AskContext | null =>
  context ? { flowsheetId: context.flowsheetId, refs: context.refs.map((r) => r.ref), trace: context.trace, probe: context.probe, ...(context.on ? { on: context.on } : {}) } : null;

/**
 * Ask one question, in the conversation named or in a new one titled by it.
 * `context` is what the person points at on a sheet, refs alone: the service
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
        remedy: 'Check the service log: it names what went wrong.',
      },
    });
    return { status: 'failed', health: null };
  } finally {
    inflight.delete(turnId);
  }
}
