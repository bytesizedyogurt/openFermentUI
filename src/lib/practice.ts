// The browser's side of Practice.
//
// Three calls, no key: read the scenarios and sessions, draft a scenario,
// answer the tutor. Both writes are model calls, so Practice needs the
// service; with it down there is nothing to draft and nobody to ask, and the
// screens say so. The rules live in `core/openferment_core/practice.py`; a
// refusal comes back as the rule and the reason, and nothing here repeats
// them.
//
// Every shape here is the service's own, generated from its models into
// src/api/types.gen.ts (ADR-007).
import type { components } from '@/api/types.gen';
import type { Deposition, Runbook } from './studies';
import { IntakeDown } from './intake';
import { NOT_RESPONDING } from './postdoc';
import { apiFetch } from './project';
import { detailWords } from './http';

type S = components['schemas'];

/** `GET /api/practice`: every scenario drafted and every session held in the project. */
export type Practice = S['Practice'];
/** A protocol's step a scenario or a turn bears on. */
export type PracticeStepRef = S['PracticeStepRef'];
/** What a value in the evidence pane was copied from. */
export type PracticeSource = S['PracticeSource'];
/** One item in the evidence pane: the model's label, the source's words and number. */
export type PracticeValue = S['PracticeValue'];
/** A drafted scenario: the situation, the prompt, what a sound answer reaches, and the evidence it cites. */
export type PracticeScenario = S['PracticeScenario'];
/** One turn of a session, the trainee's or the tutor's. */
export type PracticeTurn = S['PracticeTurn'];
/** What the tutor observed, with the steps it bears on. No grade. */
export type PracticeObservation = S['PracticeObservation'];
/** One tutor session on a scenario, with its turns and what was observed. */
export type PracticeSession = S['PracticeSession'];
/** A deposition as the browser sends it for drafting. */
export type PracticeDeposition = S['PracticeDeposition'];
/** `POST /api/practice/draft`: the skill to practise and the depositions a scenario may draw on. */
export type PracticeDraftRequest = S['PracticeDraftRequest'];
/** `POST /api/practice/turn`: the trainee's answer, in a session or to begin one. */
export type PracticeTurnRequest = S['PracticeTurnRequest'];

/** The service refused what the model wrote, or the request, and said which rule held. */
export class PracticeRefused extends Error {
  constructor(
    readonly rule: string,
    readonly why: string,
  ) {
    super(why);
    this.name = 'PracticeRefused';
  }
}

async function call<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await apiFetch(
      path,
      body === undefined
        ? { signal }
        : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal },
    );
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    throw new IntakeDown(NOT_RESPONDING);
  }
  let detail = '';
  if (!response.ok) {
    try {
      detail = detailWords(((await response.json()) as { detail?: unknown }).detail);
    } catch {
      /* the status is the message */
    }
  }
  if (response.status === 422) {
    const m = /^([a-z]+): (.*)$/s.exec(detail);
    throw new PracticeRefused(m ? m[1] : 'unknown', m ? m[2] : detail || 'rejected without a reason');
  }
  // 503: no key, no network, or every model declined. The detail says which.
  if (!response.ok) throw new IntakeDown(detail || `The service returned error ${response.status}.`);
  return (await response.json()) as T;
}

/** Every scenario and session, or null when there is no service to ask. */
export async function loadPractice(signal?: AbortSignal): Promise<Practice | null> {
  try {
    return await call<Practice>('/api/practice', undefined, signal);
  } catch {
    return null;
  }
}

export const draftScenario = (r: PracticeDraftRequest) => call<PracticeScenario>('/api/practice/draft', r);
export const takeTurn = (r: PracticeTurnRequest) => call<PracticeSession>('/api/practice/turn', r);
/** Ask the ledger again for a closed session it has no entry for. */
export const recordSession = (sessionId: string) => call<PracticeSession>('/api/practice/record', { sessionId });

/**
 * A Deposition as the service reads it for drafting: what was recorded, at which step, in the
 * operator's words, with the measure's name from the runbook as its label. The project stores
 * its depositions; a draft reads the ones the page sends.
 */
export function forDrafting(d: Deposition, runbooks: Runbook[]): PracticeDeposition {
  const schema = runbooks.find((r) => r.id === d.runbookId)?.measurementSchema ?? [];
  return {
    id: d.id,
    // Readings recorded with no protocol's steps name no protocol, and so no step to practise.
    protocolId: d.protocolId ?? '',
    startedAt: d.startedAt,
    entries: d.entries.map((e) => ({
      id: e.id,
      stepId: e.stepId,
      at: e.at,
      value: e.value,
      unit: e.unit,
      raw: e.raw,
      label: schema.find((m) => m.id === e.measureId)?.label ?? null,
      confirmed: e.confirmed,
    })),
    observations: d.observations.map((o) => ({ id: o.id, stepId: o.stepId, at: o.at, raw: o.raw })),
  };
}

/** Text the model wrote, split where it marks an evidence item: [v1] and so on. */
export function splitMarkers(text: string): (string | { marker: string })[] {
  const out: (string | { marker: string })[] = [];
  let last = 0;
  for (const m of text.matchAll(/\[(v\d+)\]/g)) {
    if (m.index! > last) out.push(text.slice(last, m.index));
    out.push({ marker: m[1] });
    last = m.index! + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
