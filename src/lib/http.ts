// One call to the service, with its two failures named.
//
// `ServiceDown`: no answer came that a person can read here. A fetch that
// failed says one thing, that its answer did not arrive; whether the service
// is up is a second question, which its health answers (`noAnswer`). Its
// `kind` says what the two came to, and the remedy names the command that
// starts the service only where health was silent too. `ServiceRefused`: the
// service answered and said no, in words (a 404 with a reason, a 409, a 422,
// a 503). Nothing stands in for a result. Moved out of the retired
// passage-search client (lib/rag.ts) when Sci RAG Kit became the literature
// layer (alpha 2.0, ADR-002); every service client shares it.
import { START_COMMAND, postdocHealth } from './postdoc';
import { apiFetch } from './project';

/** What a ServiceDown says when nothing answered, its health among it: the service is not running, and a write waits in this browser's outbox. */
export const NOT_RUNNING = 'The service is not running.';
/** What it says when one answer was lost on the way and the service's health still answers. */
const NO_ANSWER = 'The service’s answer did not arrive.';

export class ServiceDown extends Error {
  constructor(
    message: string,
    readonly remedy: string = `Start it with ${START_COMMAND} from the repository root.`,
    /** `silent`: the call and the service's health both went unanswered. `lost`: the call did, and health answers. `error`: the service answered an error with no its own words. */
    readonly kind: 'silent' | 'lost' | 'error' = 'silent',
  ) {
    super(message);
    this.name = 'ServiceDown';
  }
}

/** The service answered and said no, with the reason. */
export class ServiceRefused extends Error {
  constructor(
    readonly status: number,
    why: string,
  ) {
    super(why);
    this.name = 'ServiceRefused';
  }
}

/**
 * A refusal's detail in words. The service's own words stand as they are. A
 * request whose fields the service refused answers a list of field errors
 * (FastAPI's 422, each with the field's place and why), said here field by
 * field, each in a model's own words (Pydantic writes a model's refusal after
 * the words "Value error, ", which are left off); a field the service does not
 * hold means this page was loaded before the service changed, and the words
 * say to reload it.
 */
export function detailWords(detail: unknown): string {
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    const fields = detail.map((d) => {
      const e = (d ?? {}) as { loc?: unknown; msg?: unknown };
      const where = Array.isArray(e.loc) ? e.loc.filter((x) => x !== 'body').join('.') : '';
      return `${where ? `${where}: ` : ''}${typeof e.msg === 'string' && e.msg ? e.msg.replace(/^Value error, /, '') : 'refused'}`;
    });
    const older = detail.some((d) => (d as { type?: unknown } | null)?.type === 'extra_forbidden');
    return (
      `The service refused the request's fields: ${fields.join('; ')}.` +
      (older ? ' This page was loaded before the service changed what it takes: reload the page.' : '')
    );
  }
  if (detail == null) return '';
  return typeof detail === 'object' ? JSON.stringify(detail) : String(detail);
}

/** How long the service has to say that it is up. */
const HEALTH_MS = 4000;

/**
 * The failure of a call whose answer did not come. The connection may have been cut with the service up and the work
 * done, so its health is asked before anything is said of it. A call its own page gave up asks nothing more; one that
 * ran out of the time it was given is an answer that did not come.
 */
export async function noAnswer(init?: RequestInit): Promise<ServiceDown> {
  const given = init?.signal;
  const gaveUp = !!given?.aborted && (given.reason as { name?: string } | undefined)?.name !== 'TimeoutError';
  if (!gaveUp) {
    try {
      await postdocHealth(AbortSignal.timeout(HEALTH_MS));
    } catch {
      return new ServiceDown(NOT_RUNNING);
    }
  }
  const reads = !init?.method || init.method === 'GET';
  return new ServiceDown(NO_ANSWER, `The service is running${reads ? ', so ask it again.' : ' and may have done what was asked: look for that before asking again.'}`, 'lost');
}

export async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await apiFetch(path, init);
    if (response.ok) return (await response.json()) as T;
  } catch (e) {
    // An answer that is no JSON came whole; any other failure cut it off, before it began or part of the way through.
    if (e instanceof SyntaxError) throw e;
    throw await noAnswer(init);
  }
  // 413 is an upload past the size an import takes, 502 a source the service
  // could not fetch (an SFF reference file, or a file named by its address);
  // like 404, a 502 is the service's only when it says why, since a proxy in
  // front of it answers 502 too.
  if ([404, 409, 413, 422, 502, 503].includes(response.status)) {
    // With no JSON in it the status is the message. A body cut off on the way may have held the reason.
    const body = (await response.json().catch(async (e: unknown) => {
      if (e instanceof SyntaxError) return null;
      throw await noAnswer(init);
    })) as { detail?: unknown } | null;
    const detail = detailWords(body?.detail);
    if ((response.status !== 404 && response.status !== 502) || detail)
      throw new ServiceRefused(response.status, detail || `The service answered ${response.status}.`);
  }
  try {
    await postdocHealth(init?.signal ?? undefined);
  } catch {
    throw new ServiceDown(NOT_RUNNING);
  }
  throw new ServiceDown(`The service answered ${response.status}.`, 'The service is running, so check its log — it will name what went wrong.', 'error');
}
