// The browser's side of the literature layer (ADR-002): a document collected
// into the open project's corpus in Sci RAG Kit, by its identifier, as a file
// or as pasted text, and the list of what the project has.
//
// Not collected is an answer, not an error: the service returns the outcome
// with `status: 'failed'` and the reason, and the Intake card shows it as it
// is. Only a service that cannot be reached throws (IntakeDown).
import type { components } from '@/api/types.gen';
import { IntakeDown, explain } from './intake';
import { NOT_RESPONDING } from './postdoc';
import { apiFetch } from './project';

type S = components['schemas'];

/** What Intake did with one document: ingested, linked, held already, or failed with its reason (ADR-002). */
export type CollectOutcome = S['CollectOutcome'];
/** POST /api/intake/collect: an identifier, in a person's name, with the reason it belongs here. */
export type CollectRequest = S['CollectRequest'];
/** POST /api/intake/paste: text under its title, in a person's name, with its licence class and licence. */
export type PasteRequest = S['PasteRequest'];
/** One document a project has (GET /api/literature/documents). */
export type LiteratureDocument = S['LiteratureDocument'];
/** GET /api/literature/search: the passages that best answer a question, best first. */
export type SearchResponse = S['SearchResponse'];

async function asked<T>(input: string, init: RequestInit = {}, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await apiFetch(input, { ...init, signal });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    throw new IntakeDown(NOT_RESPONDING);
  }
  if (!response.ok) await explain(response, signal);
  return (await response.json()) as T;
}

const json = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

/** A paper, a report or a strain entry by its identifier: a PMCID, a DOI, PMID:…, OSTI:…, or an osti.gov or yeastgenome.org address. */
export function collect(request: CollectRequest, signal?: AbortSignal): Promise<CollectOutcome> {
  return asked<CollectOutcome>('/api/intake/collect', json(request), signal);
}

/** A file: PDF, JATS XML, Markdown, HTML or plain text. */
export function uploadDocument(
  file: File,
  fields: { by: string; title?: string; licenceClass?: string; licence?: string; reason?: string },
  signal?: AbortSignal,
): Promise<CollectOutcome> {
  const form = new FormData();
  form.append('file', file, file.name);
  for (const [name, value] of Object.entries(fields)) if (value) form.append(name, value);
  return asked<CollectOutcome>('/api/intake/upload', { method: 'POST', body: form }, signal);
}

/** Text pasted under its title. */
export function pasteDocument(request: PasteRequest, signal?: AbortSignal): Promise<CollectOutcome> {
  return asked<CollectOutcome>('/api/intake/paste', json(request), signal);
}

/** Every document the open project has, newest first. */
export function projectDocuments(signal?: AbortSignal): Promise<LiteratureDocument[]> {
  return asked<LiteratureDocument[]>('/api/literature/documents', {}, signal);
}

/** The kit's licence classes, as a person may choose one for what they add. */
export const LICENCE_CLASSES: { value: string; label: string }[] = [
  { value: 'unknown', label: 'Not stated' },
  { value: 'public', label: 'Public domain' },
  { value: 'open_commercial', label: 'Open, commercial use allowed (CC BY, CC BY-SA)' },
  { value: 'open_noncommercial', label: 'Open, non-commercial only (CC BY-NC…)' },
  { value: 'restricted', label: 'In the project, not to be shared (paywalled, private)' },
];

/** What an outcome's status means, in the reader's words. */
export function outcomeWords(outcome: CollectOutcome): string {
  switch (outcome.status) {
    case 'ingested':
      return `stored in ${outcome.chunks} passage${outcome.chunks === 1 ? '' : 's'}`;
    case 'linked':
      return 'already stored, and now added to this project';
    case 'held':
      return 'this project already has it';
    default:
      return outcome.reason ?? 'not added';
  }
}

/** The passages of the open project's documents that best answer `q`, best first. */
export function searchLiterature(q: string, opts: { topK?: number; signal?: AbortSignal } = {}): Promise<SearchResponse> {
  const params = new URLSearchParams({ q, topK: String(opts.topK ?? 10) });
  return asked<SearchResponse>(`/api/literature/search?${params}`, {}, opts.signal);
}
