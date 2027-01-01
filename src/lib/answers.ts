// A project's questions to Postdoc, read from its stored conversations (lib/postdoc.ts): a row a turn, with
// what the answer kept, what the checks removed and what it cost. A turn with no plan records no counts and no
// cost: they are null there.
import type { LiveConversation, LiveTurn } from './postdoc';

const STATUS_WORDS = {
  answered: 'Answered',
  running: 'Running',
  failed: 'Failed',
  stopped: 'Stopped',
  interrupted: 'Interrupted',
} as const satisfies Record<LiveTurn['status'], string>;

export interface AnswerRow {
  conversationId: string;
  turnId: string;
  question: string;
  askedAt: string;
  answer: (typeof STATUS_WORDS)[LiveTurn['status']] | 'Declined';
  /** The models that answered, in order. */
  models: string | null;
  /** Claims. */
  kept: number | null;
  /** Claims. */
  removed: number | null;
  /** USD. */
  cost: number | null;
  /** Why each removed claim was removed. */
  reasons: string[];
  /** Why a gap or the decline was dropped; `removed` counts claims alone. */
  alsoRemoved: string[];
  /** In the order first called. */
  tools: { name: string; calls: number }[];
}

export interface ModelTotal {
  model: string;
  answers: number;
  kept: number;
  removed: number;
  /** USD. */
  cost: number;
}

/** A reason as it is read, without the id of its claim. */
export const reasonWords = (reason: string): string => reason.replace(/^c\d+: /, '');

// The service's words for prose it dropped (`held_to_rule_one`, postdoc_agent.py).
const beyondClaims = (reason: string) => reason.startsWith('a gap dropped') || reason.startsWith('the decline dropped');

function toolsOf(steps: LiveTurn['steps']): AnswerRow['tools'] {
  const calls = new Map<string, number>();
  for (const s of steps) if (s.kind === 'tool' && s.tool !== null) calls.set(s.tool, (calls.get(s.tool) ?? 0) + 1);
  return [...calls].map(([name, n]) => ({ name, calls: n }));
}

function rowOf(conversationId: string, turn: LiveTurn): AnswerRow {
  const plan = turn.plan ?? null;
  const reasons = plan?.rejectionReasons ?? [];
  const declined = turn.status === 'answered' && !!plan?.declined && plan.claims.length === 0;
  return {
    conversationId,
    turnId: turn.id,
    question: turn.question,
    askedAt: turn.askedAt,
    answer: declined ? 'Declined' : STATUS_WORDS[turn.status],
    models: plan ? plan.usage.models.join(' → ') || 'No model called' : null,
    kept: plan ? plan.claims.length : null,
    removed: plan ? plan.rejected : null,
    cost: plan ? plan.usage.costUsd : null,
    reasons: reasons.filter((r) => !beyondClaims(r)).map(reasonWords),
    alsoRemoved: reasons.filter(beyondClaims),
    tools: toolsOf(plan ? plan.trace : turn.steps),
  };
}

/** Every turn of the conversations, newest first. */
export function answerRows(conversations: LiveConversation[]): AnswerRow[] {
  return conversations
    .flatMap((c) => c.turns.map((t) => rowOf(c.id, t)))
    .sort((a, b) => Date.parse(b.askedAt) - Date.parse(a.askedAt));
}

/** The rows with a plan summed by their models, the highest cost first. */
export function totalsByModel(rows: AnswerRow[]): ModelTotal[] {
  const totals = new Map<string, ModelTotal>();
  for (const { models, kept, removed, cost } of rows) {
    if (models === null || kept === null || removed === null || cost === null) continue;
    const held = totals.get(models) ?? { model: models, answers: 0, kept: 0, removed: 0, cost: 0 };
    totals.set(models, {
      model: models,
      answers: held.answers + 1,
      kept: held.kept + kept,
      removed: held.removed + removed,
      cost: held.cost + cost,
    });
  }
  return [...totals.values()].sort((a, b) => b.cost - a.cost);
}
