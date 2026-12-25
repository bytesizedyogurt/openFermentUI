// The browser's side of Postdoc (OF-BLD-007 §8).
//
// No key here. The service holds the key, runs Postdoc's loop of tools and
// the model calls, and validates the plan; this asks it a question and gets
// back the plan, or watches the loop's steps arrive (`askPostdocStream`). The
// service keeps each question as a turn of its conversation, and a follow-up
// reads the earlier turns from what the service keeps (`fetchConversation`).
//
// NO SILENT FALLBACK. When the service is unreachable this says so and says how
// to start it. An answer on the screen always came from the service (§9).
//
// Every shape here is the service's own, generated from its models into
// src/api/types.gen.ts (ADR-007): the health it answers, the question as
// asked, the plan with all it rests on, and the conversation the plan is
// kept in. The screens and components that draw a plan read these names.
import type { components } from '@/api/types.gen';
import { apiFetch } from './project';

type S = components['schemas'];

/** `GET /api/health`: the service answering, the model a call goes to and the one it falls back to, and whether the service holds a key. */
export type Health = S['Health'];
/** What `POST /api/ask` and `/api/ask/stream` take: the question, who asks, and the conversation and turn it is kept as. */
export type AskRequest = S['AskRequest'];
/** What a person points at on a flowsheet's sheet as they ask: the record and refs of its sheet, no label or value. */
export type AskContext = S['AskContext'] & HeldRef;
/** What a question pointed at, as the service read it from its own record and keeps it with the turn. */
export type TurnContext = S['TurnContext'] & HeldRef;
// The service holds no model of these two yet: `on`, which it passes over today, and `changes`, which no answer carries
// (ADR-020, what is left open). The page sends the one and draws the other where it stands.
interface HeldRef {
  /** The result the person holds while they ask, by ref: what the question is asked of. */
  on?: string | null;
}
/** A change to one input of the turn's own run that an answer proposes; accepting it opens a draft, and nothing runs. */
export interface ProposedChange {
  recordId: string;
  /** The parameter's key in the run. */
  key: string;
  label: string;
  /** What it stands on, on the sheet. */
  target: string | null;
  base: { value: number; unit: string };
  value: number | null;
  unit: string;
  rationale: string;
  bounds: string | null;
}
/** An earlier turn sent with a follow-up asked outside a conversation the service keeps: the question and the plan's words. */
export type PriorTurn = S['PriorTurn'];
/** The validated answer (models.py `AnswerPlan`): claims whose words hold no number, each with what it rests on. */
export type AnswerPlan = S['AnswerPlan'] & { changes?: ProposedChange[] };
/** The tokens a plan took, the share the prompt cache served, its cost and the models that answered. */
type AnswerPlanUsage = S['Usage'];
/** One claim, each number it states typed with its origin (`ClaimValue`), and each sentence it quotes from a passage (`PassageRef`). */
export type Claim = S['Claim'];
export type ClaimValue = S['ClaimValue'];
export type PassageRef = S['PassageRef'];
/** A piece of a paper's own text, as a search returns it. */
export type Passage = S['Passage'];
/** A computed value a claim may cite, with its basis; a geneOS ceiling and a fermOS forecast answer one too. */
export type Evidence = S['Evidence'];
/** One row of one module a claim rests on, and the sweep of every module before the loop's first turn. */
export type ModuleRow = S['ModuleRow'];
export type CoverageMap = S['CoverageMap'];
/** A runbook Postdoc drafted, its numbers written by the service, for a person to adopt and lock. */
export type RunbookDraft = S['RunbookDraft'];
/** One step of the loop as the service completed it, and why the loop stopped. */
export type TraceStep = S['TraceStep'];
export type StopReason = AnswerPlan['stopped'];
/** A conversation as the service keeps it, its turns oldest first (postdoc/conversations.py). */
export type LiveTurn = S['LiveTurn'] & { plan?: AnswerPlan | null; context?: TurnContext | null };
export type LiveConversation = Omit<S['LiveConversation'], 'turns'> & { turns: LiveTurn[] };

/** Exactly what to type to start the service and the app: the project's own command, run from the repository root. */
export const START_COMMAND = 'pnpm prototype:up';

export class PostdocDown extends Error {
  constructor(
    message: string,
    /** How to fix it, when there is a fix the reader can carry out. */
    readonly remedy: string = `Start it with ${START_COMMAND} from the repository root.`,
  ) {
    super(message);
    this.name = 'PostdocDown';
  }
}

/**
 * Is the service there, and can it actually answer?
 *
 * Separated from asking because "not running" and "running without a key"
 * need different sentences, and a screen that collapses them into
 * "unavailable" sends somebody to restart a process that is running fine.
 */
export async function postdocHealth(signal?: AbortSignal): Promise<Health> {
  let response: Response;
  try {
    response = await fetch('/api/health', { signal });
  } catch {
    throw new PostdocDown('Postdoc service not running.');
  }
  if (!response.ok) {
    throw new PostdocDown(`Postdoc service answered ${response.status}.`);
  }
  return (await response.json()) as Health;
}

/** What a question names besides its words: the conversation and the turn the
 * service keeps it as (a follow-up's history is the conversation's), and who asked. */
interface AskOptions {
  signal?: AbortSignal;
  /** Earlier turns, for a question asked outside a conversation the service keeps. */
  history?: PriorTurn[];
  conversationId?: string;
  turnId?: string;
  /** Who asks, by the reviewer name the page signs with; null when nobody is named. */
  by?: string | null;
  /** What the person points at on a sheet. */
  context?: AskContext | null;
  /** Told of the stream's first event: the turn the service took, and what it read of what the question points at. */
  onTurn?: (turn: { conversationId: string; turnId: string; context?: TurnContext | null }) => void;
}

async function post(path: string, question: string, opts: AskOptions): Promise<Response> {
  // `by` is sent with every question, empty when nobody is named: the
  // service's own default.
  const body: AskRequest = {
    question,
    history: opts.history ?? [],
    ...(opts.conversationId ? { conversationId: opts.conversationId } : {}),
    ...(opts.turnId ? { turnId: opts.turnId } : {}),
    by: opts.by ?? '',
    ...(opts.context ? { context: opts.context } : {}),
  };
  let response: Response;
  try {
    response = await apiFetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: opts.signal,
    });
  } catch (e) {
    // An aborted request is a person changing their mind, and it passes as one.
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    throw new PostdocDown('Postdoc service not running.');
  }

  if (!response.ok) {
    // The Vite dev proxy answers 500 when it cannot reach the service, so the
    // fetch above resolves and its catch is passed by.
    //
    // 422 is the one status our own service produces, for a malformed request
    // body. Everything else is ambiguous between "the service crashed" and
    // "the proxy could not reach it", so ask health which it was: one
    // extra request tells "start it" from "look at why it fell over".
    if (response.status !== 422) {
      try {
        await postdocHealth(opts.signal);
      } catch {
        throw new PostdocDown('Postdoc service not running.');
      }
    }
    throw new PostdocDown(
      `Postdoc service answered ${response.status} ${response.statusText}.`,
      'The service is running, and its log says what went wrong.',
    );
  }
  return response;
}

/** One server-sent event: its name and its parsed data. */
interface StreamEvent {
  event: string;
  data: unknown;
}

/** Split a buffer of server-sent events into whole events and the rest. */
export function parseEvents(buffer: string): { events: StreamEvent[]; rest: string } {
  const events: StreamEvent[] = [];
  const blocks = buffer.replace(/\r\n/g, '\n').split('\n\n');
  const rest = blocks.pop() ?? '';
  for (const block of blocks) {
    let event = 'message';
    const data: string[] = [];
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
    }
    if (data.length) events.push({ event, data: JSON.parse(data.join('\n')) });
  }
  return { events, rest };
}

/**
 * Ask through the loop and watch it work (OF-BLD-014 §5.3). `onStep` is
 * called with each step as the service completes it; the promise resolves
 * with the validated plan. An `error` event, or a stream that ends without a
 * plan, throws PostdocDown with the service's words. The stream's first
 * event, `turn`, names the conversation and the turn the service keeps the
 * question as (the ids the page sent, or ids the service made) and what it
 * read of what the question points at; `onTurn` is told of it.
 */
export async function askPostdocStream(
  question: string,
  onStep: (step: TraceStep) => void,
  opts: AskOptions = {},
): Promise<AnswerPlan> {
  const response = await post('/api/ask/stream', question, opts);
  const checkLog = 'The service is running, and its log says what went wrong.';
  if (!response.body) throw new PostdocDown('Postdoc answered with no stream.', checkLog);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const parsed = parseEvents(done ? `${buffer}\n\n` : buffer);
    buffer = parsed.rest;
    for (const e of parsed.events) {
      if (e.event === 'step') onStep(e.data as TraceStep);
      else if (e.event === 'turn') opts.onTurn?.(e.data as Parameters<NonNullable<AskOptions['onTurn']>>[0]);
      else if (e.event === 'plan') return e.data as AnswerPlan;
      else if (e.event === 'error') throw new PostdocDown(String((e.data as { message?: string }).message ?? 'Postdoc failed.'), checkLog);
    }
    if (done) throw new PostdocDown('The stream from Postdoc ended before its answer.', checkLog);
  }
}

/** Per-query cost, at the precision the number actually has. */
export function formatCost(usd: number): string {
  if (usd === 0) return '$0';
  if (usd < 0.01) return `$${usd.toFixed(4)}`;
  return `$${usd.toFixed(3)}`;
}

/**
 * The share of the prompt the cache served, as a whole percent, or null when
 * it served none (OF-BLD-014 §3.3). The prompt is the uncached input plus the
 * cache reads and writes, which the API counts apart.
 */
export function cachedShare(u: AnswerPlanUsage): number | null {
  const read = u.cacheReadTokens ?? 0;
  const prompt = u.inputTokens + read + (u.cacheWriteTokens ?? 0);
  if (read <= 0 || prompt <= 0) return null;
  return Math.round((read / prompt) * 100);
}

/**
 * A conversation as the service keeps it, its turns in order, each with its
 * steps, its plan and who asked (`GET /api/conversations/{id}`).
 */
export async function fetchConversation(id: string, signal?: AbortSignal): Promise<LiveConversation> {
  const response = await apiFetch(`/api/conversations/${encodeURIComponent(id)}`, { signal });
  if (!response.ok) throw new PostdocDown(`Postdoc answered ${response.status} for conversation ${id}.`);
  return (await response.json()) as LiveConversation;
}
