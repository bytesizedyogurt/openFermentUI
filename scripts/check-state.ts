/**
 * What a project stores of its pages, on the browser's side (alpha 2.0, stage 2; src/lib/projectState.ts): the writes
 * a change makes, the outbox they wait in, the rows laid over a load, and a flush that drops a refusal and keeps
 * everything from the first write the service did not answer; and the overlay a project's pages load
 * (src/lib/intake.ts), where a service that answers and refuses is running and says why, and a candidate it brings
 * enters the store as a record when the ontology names its field (src/lib/review.ts, `recordOf`); the configurations a
 * plant is offered in (src/lib/library.ts), and those a model of another engine is offered in on Proforma's Run a plant card,
 * each by the engine's title for it (src/lib/studies.ts, `offeredConfigurations`), as the pages outside the flowsheet
 * label its run (src/workspace/runNames.ts, `runLabel`); the refusals an SFF import answers in the
 * service's words (src/lib/http.ts), a refusal of a request's own fields among them, and an answer lost on the way,
 * which the service's health tells from a service that is down; and the unit each person's change is sent in
 * (src/lib/params.ts, `inputsOf`), a panel that shows part of its scope among them, a deposition's reading sent as the
 * reading it names, in its own value and unit where its row stores them, and a change saved with no origin sent as a
 * person's assumption; the bench's readings as the service's lookup reads them (src/engine/readings.ts: a correction,
 * the numbers that wait to be read back, a series); a train's changes named by their place (src/lib/pureos.ts,
 * `trainInputs`), a Proforma scenario's run carrying its changes as typed inputs (src/lib/proforma.ts, `runBody`) and
 * its ceiling check its typed yield (`ceilingQuery`), a reading among them in its own value and unit, the scenario
 * page's binding with a person's value and a reading laid on (`laidOn`) and the questions it asks
 * (`modellerQuestions`), the Proforma assumptions an older build reads holding a person's values alone (src/store.ts,
 * `assumptionOfOverride`), a scenario card's counts (`inputCounts`, an input the vessel design binds apart from a
 * chosen fit), the reference run a plant's page reads in its default configuration (`referenceRunOf`) and the
 * retired reference entry a saved run was made from (`retiredEntryOf`), and a run's grid read where it has a dimension at
 * one value (src/engine/interp.ts); and the runbooks a page makes (src/store.ts): a draft's predictions and measures
 * saved as the service wrote them, the lock taken over them, and a runbook adopted or revised on the page among the
 * rows the page sends; and the words every screen, component and module shows, which put a project's rows
 * with the service and keep in this browser its preferences and the writes that wait for the service (ADR-014); and a
 * reader's link to a record, which moves the page once, to the record's words, and brings its rail row into view
 * inside the rail (src/screens/PaperReader.tsx, `revealInList`); and a corrected record, which reads as published the
 * paper's value with the correction alongside it on the review card and in Intake, its trail rebuilt from the
 * service's decision on a reload, and a correction with no reviewer name, refused with a message with nothing kept
 * (src/lib/review.ts `publishedOf`; src/store.ts `editRecord`); and the fits fermOS → Forecast offers after a reload,
 * the project's saved fits read from the service alongside the session's (src/lib/fermos.ts `keptFits`,
 * `forecastFits`; src/screens/FermOSForecast.tsx); and the pins and views saved from a flowsheet's sheet, each told
 * apart by the place it was read in and opened there again, on a canvas of another size and on a run that has no such
 * loop among them, its save staying with its project (src/workspace/keepPin.ts, src/workspace/camera.ts), the tags of
 * an answer that point at it (src/lib/tags.ts), and a question asked from any surface as one turn, with what it points
 * at (src/lib/askPostdoc.ts); and the scale stage, whose views hand over in turn both ways and give the sheet back as
 * it was left (src/workspace/scale), with the context records a person keeps (src/lib/contexts.ts); and a draft over a
 * run, the one run it asks for, what became of that run whatever happens to its answer, and what two runs say against
 * each other (src/workspace/state.ts, src/workspace/compare.ts); and a project's stored conversations read as a row a
 * turn and as totals by model (src/lib/answers.ts). Run by `pnpm check:state`, offline: the service is a
 * stand-in for `fetch`. A fixture of a shape the service's models define is a whole value of its generated type
 * (src/api/types.gen.ts).
 */
import { chainChecks } from './chain-checks';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import {
  EMPTY_STATE,
  applyEntries,
  changes,
  conversationsHeld,
  enqueue,
  flush,
  sameOverrides,
  type OutboxEntry,
  type Pin,
  type ProjectState,
} from '../src/lib/projectState';
import type { Override, ParameterSpec } from '../src/lib/params';
import type { AnswerPlan, AskRequest, LiveConversation, RunbookDraft, TurnContext } from '../src/lib/postdoc';
import type { FlowsheetInfo, ProformaScenarioInfo, Scenario, ScenarioInput } from '../src/lib/proforma';
import type { Artifact, BasisSource, Deposition, EngineRun, EngineThing, Measure, Prediction, Runbook } from '../src/lib/studies';
import { offeredConfigurations } from '../src/lib/studies';
import { loadOverlay } from '../src/lib/intake';
import { publishedOf, recordOf, type Candidate, type Overlay, type ReviewDecision } from '../src/lib/review';
import { ONTOLOGY } from '../src/data/ontology';
import { bodyWords, edited, type CatalogueEntry } from '../src/lib/catalogues';
import { ServiceDown, ServiceRefused, call, detailWords } from '../src/lib/http';
import { NOT_RESPONDING, START_AGAIN } from '../src/lib/postdoc';
import { offered, runnable, type LibraryPlant, type LibraryShelf } from '../src/lib/library';
import { inputsOf, readingLeftTheList } from '../src/lib/params';
import { trainInputs, unitScope, type TrainSpec } from '../src/lib/pureos';
import {
  ceilingQuery,
  inputCounts,
  isReading,
  laidOn,
  modellerQuestions,
  changedSince,
  readBackRows,
  referenceRunOf,
  retiredEntryOf,
  runBody,
  plainNote,
  runSpecs,
  stamp,
  stampsIn,
} from '../src/lib/proforma';
import { HELD, TOOLS, VIEWS, cardOf, redirectFor } from '../src/data/nav';
import { atlasOf } from '../src/router';
import { askName, useAsking } from '../src/lib/askName';
import { siteRecord } from '../src/lib/location';
import { positionIn, positionWords, editionWords, siteWords } from '../src/lib/studyPlaces';
import { idTail, shortCite } from '../src/lib/cite';
import { hasDecimalComma, matchToSchema } from '../src/engine/capture';
import { fmt } from '../src/engine/units';
import { interpolate } from '../src/engine/interp';
import { awaitingReadBack, correctedBy, correctionOf } from '../src/engine/readings';
import { lockIntact, runbookLockHash } from '../src/engine/lock';
import { assumptionOfOverride, byMakers, projectStateOf, queueOwed, snapshotOf, useStore, watchProjectRows } from '../src/store';
import {
  EMPTY_SNAPSHOT,
  decisionKey,
  decisionsIn,
  emptyHeld,
  foldParting,
  hold,
  holdLoaded,
  mergeSnapshot,
  owedGuild,
  partingOf,
  type DurableReviewDecision,
  type DurableSnapshot,
  type GuildOwed,
} from '../src/lib/durable';
import type { Guild, GuildPerson, GuildWithdrawal } from '../src/lib/guild';

let fails = 0;
const check = (label: string, ok: boolean, extra = '') => {
  console.log((ok ? '✓' : '✗') + ' ' + label + (extra ? '  ' + extra : ''));
  if (!ok) fails++;
};

// ── whole values of the service's shapes (src/api/types.gen.ts) ────────
// A fixture of a shape the service's models define is a whole value of its
// generated type, each field a placeholder, so the typecheck holds every
// fixture to the service's shape; a check reads the fields it names.

const AT = '2026-11-03T00:00:00Z';
const aScenario = (id: string, more: Partial<Scenario> = {}): Scenario => ({
  id, modelId: 'placeholder-flowsheet', kind: 'biosteam', name: 'S', description: '', product: '', pinned: false, ...more,
});
const aSpec = (key: string, unit: string, group = 'parameters'): ParameterSpec => ({
  key, label: key, symbol: '', gloss: '', dimension: '', unit, min: null, max: null, step: null, scale: 'linear', group,
  sourceRule: ['assumption'], note: null, boundsReason: 'a placeholder bound', choices: null, convention: null, unitBasis: null, limits: null,
});
const anOverride = (scope: string, key: string, value: number | string, more: Partial<Override> = {}): Override => ({
  scope, key, value, by: 'Ada', at: AT, origin: 'person-assumption', ...more,
});
const aShelfInput = (key: string, unit: string): FlowsheetInfo['inputs'][number] => ({ key, name: key, unit, dimension: '', kind: 'process', fields: [], note: '' });
const aFlowsheet = (inputs: FlowsheetInfo['inputs']): FlowsheetInfo => ({
  id: 'placeholder-flowsheet', title: 'A placeholder flowsheet', description: '', source: '', inputs, outputs: [], gridInputs: [],
  leavesOut: [], priceBasis: null, priceOutput: null, program: null, brothStream: null, builtFrom: [],
});
const aConversation = (id: string): LiveConversation => ({ id, title: 'A placeholder conversation', startedAt: AT, turns: [] });
const aDeposition = (id: string, more: Partial<Deposition> = {}): Deposition => ({
  id, runbookId: 'rb-1', protocolId: null, operatorId: null, startedAt: AT, closedAt: null, state: 'running', entries: [],
  observations: [], reconciliation: null, ...more,
});

const dep = aDeposition('dep-1');
const scenario = aScenario('sc-1');
const talk = aConversation('lc-1');
const before: ProjectState = { ...EMPTY_STATE, depositions: [dep], scenarios: [scenario], conversations: [talk], fits: { 'sc-1': { mu: 'a'.repeat(16) } } };

// ── changes ────────────────────────────────────────────────────────────

check('nothing changed is nothing to send', changes(before, { ...before }, 'p', 'Ada').length === 0);
const moved: Deposition = { ...dep, state: 'closed', closedAt: AT };
const pinned: Scenario = { ...scenario, pinned: true };
const after: ProjectState = { ...before, depositions: [moved], scenarios: [pinned], fits: {} };
const sent = changes(before, after, 'p', 'Ada');
check(
  'a changed row is written whole and a row taken back is sent as nothing',
  JSON.stringify(sent.map((e) => [e.kind, e.id, e.value === null])) ===
    JSON.stringify([['depositions', 'dep-1', false], ['fits', 'sc-1', true], ['scenarios', 'sc-1', false]]),
  JSON.stringify(sent.map((e) => [e.kind, e.id, e.value === null])),
);
check('each write names its project and its signer', sent.every((e) => e.project === 'p' && e.by === 'Ada'));
const gone = changes(before, { ...before, depositions: [], conversations: [] }, 'p', 'Ada');
check('a deposition and a conversation that leave the page are never taken back', gone.length === 0, JSON.stringify(gone));

// ── the conversations a page has ─────────────────
// The service lists a project's conversations oldest first; the page had only the 30 newest, so stage C's 31
// evaluation runs left every earlier answer unreachable, and a link to one opened an empty pane.

const kept = Array.from({ length: 51 }, (_, i) => aConversation(`lc-${i}`));
const begun = aConversation('lc-new');
const held = conversationsHeld(kept, [begun]);
check(
  'every conversation the service keeps is held, newest first, after those the page began: a link to the oldest finds it',
  held.length === 52 && held[0] === begun && held[1].id === 'lc-50' && held[51].id === 'lc-0',
  JSON.stringify([held.length, held[0]?.id, held[1]?.id, held[held.length - 1]?.id]),
);
check('a conversation the page began and the service also keeps is held once', conversationsHeld([begun, ...kept], [begun]).length === 52);

// ── the outbox ─────────────────────────────────────────────────────────

const e = (id: string, value: unknown, project = 'p'): OutboxEntry => ({ project, kind: 'scenarios', id, value, by: 'Ada', at: '' });
const queued = enqueue([e('sc-1', 1), e('sc-2', 2)], [e('sc-1', 3)]);
check('a later write of a row replaces the one still unsent, and goes last', JSON.stringify(queued.map((x) => [x.id, x.value])) === '[["sc-2",2],["sc-1",3]]');
check('the same row in another project is another write', enqueue([e('sc-1', 1, 'a')], [e('sc-1', 2, 'b')]).length === 2);
const laid = applyEntries(before, [{ ...e('sc-1', null) }, { ...e('sc-9', pinned) }]);
check('an owed write is laid over the loaded rows, a take-back removes', laid.scenarios.length === 1 && laid.scenarios[0] === pinned);
const answered = { ...before, depositedBy: { 'dep-1': 'Ada' }, refused: [{ kind: 'runbooks', id: 'rb-old', why: 'a placeholder reason' }] };
const answeredLaid = applyEntries(answered, [e('sc-9', pinned)]);
check(
  'what the service answers beside the rows, who deposited each deposition and the rows it cannot read, stays as it answered',
  answeredLaid.depositedBy === answered.depositedBy && answeredLaid.refused === answered.refused && EMPTY_STATE.refused.length === 0,
);

// ── the flush ──────────────────────────────────────────────────────────

type Answer = { status: number; body?: unknown } | 'down';
async function flushAgainst(answers: Answer[], outbox: OutboxEntry[]) {
  const asked: string[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    asked.push(`${init?.method} ${url} ${new Headers(init?.headers).get('X-OpenFerment-Project')}`);
    const next = answers.shift() ?? { status: 200, body: {} };
    if (next === 'down') throw new TypeError('fetch failed');
    return new Response(JSON.stringify(next.body ?? { detail: 'refused in words' }), { status: next.status });
  }) as typeof fetch;
  try {
    return { result: await flush(outbox), asked };
  } finally {
    globalThis.fetch = real;
  }
}

const three = [e('sc-1', { id: 'sc-1' }), e('sc-2', null, 'q'), e('sc-3', { id: 'sc-3' })];
{
  const { result, asked } = await flushAgainst([{ status: 200 }, { status: 200 }, { status: 200 }], three);
  check('every row is sent in order, each naming its own project', result.left.length === 0 && result.sent === 3 &&
    asked[0] === 'PUT /api/state/scenarios/sc-1 p' && asked[1] === 'DELETE /api/state/scenarios/sc-2?by=Ada q', asked.join('; '));
}
{
  const { result } = await flushAgainst([{ status: 422, body: { detail: 'not a row' } }, { status: 200 }, { status: 200 }], three);
  check('a refusal is the service answering: dropped with its words, and the rest go', result.left.length === 0 &&
    result.refused.length === 1 && result.refused[0].why === 'not a row' && result.sent === 2);
}
{
  const { result } = await flushAgainst([{ status: 200 }, 'down'], three);
  check('a service that does not answer stops the flush, and everything from there stays', result.sent === 1 &&
    result.left.length === 2 && result.left[0] === three[1], `${result.left.length} left`);
}

// ── the browser's one snapshot, two tabs ──────────────────────
//
// Two tabs on one project while the service is away, each saving under the one key every tab shares
// (src/lib/durable.ts). A save merges: what the tab owes now, alongside every unsent write in the stored snapshot it
// has never held.
{
  const at = (n: number) => `2026-11-11T10:00:0${n}.000Z`;
  const deposition = (id: string, reading: string, n: number): OutboxEntry =>
    ({ project: 'p', kind: 'depositions', id, value: { id, entries: [reading] }, by: 'Ada', at: at(n) });
  const snap = (outbox: OutboxEntry[], extra: Partial<DurableSnapshot> = {}): DurableSnapshot =>
    ({ ...EMPTY_SNAPSHOT, savedAt: at(9), outbox, ...extra });
  const save = (held: ReturnType<typeof emptyHeld>, mine: DurableSnapshot, stored: DurableSnapshot | null) => {
    hold(held, mine);
    return mergeSnapshot(mine, stored, held);
  };
  const ids = (x: DurableSnapshot) => JSON.stringify((x.outbox ?? []).map((e) => `${e.id}@${e.at.slice(18, 19)}`));
  const tabA = emptyHeld();
  const tabB = emptyHeld();
  const fromA = deposition('dep-a', '5.5 USD/kg', 1);
  const fromB = deposition('dep-b', '6.6 USD/kg', 2);
  let stored = save(tabA, snap([fromA]), null);
  stored = save(tabB, snap([fromB]), stored);
  check('a tab that saves last keeps the other tab’s queued write beside its own, oldest first', ids(stored) === '["dep-a@1","dep-b@2"]', ids(stored));
  {
    const { result, asked } = await flushAgainst([{ status: 200 }, { status: 200 }], stored.outbox ?? []);
    check('once both tabs have closed, the page that opens next sends both tabs’ writes', result.sent === 2 &&
      asked[0] === 'PUT /api/state/depositions/dep-a p' && asked[1] === 'PUT /api/state/depositions/dep-b p', asked.join('; '));
  }
  const afterAnswer = save(tabA, snap([]), stored);
  check('a write the tab held and the service answered leaves the store, and the other tab’s stays', ids(afterAnswer) === '["dep-b@2"]', ids(afterAnswer));
  const againB = save(tabB, snap([fromB]), afterAnswer);
  check('a tab that saves again over its own earlier save keeps the write it still owes, once', ids(againB) === '["dep-b@2"]', ids(againB));
  const later = deposition('dep-a', '7.7 USD/kg', 3);
  const rewritten = save(tabB, snap([fromB, later]), stored);
  check('two writes of one row from tabs that never saw each other’s both stay, oldest first, for the service to rule on in order',
    ids(rewritten) === '["dep-a@1","dep-b@2","dep-a@3"]', ids(rewritten));
  const olderMine = save(tabA, snap([fromA]), rewritten);
  check('a stored write later than the tab’s own write of the row stays beside it, oldest first',
    ids(olderMine) === '["dep-a@1","dep-b@2","dep-a@3"]' && (olderMine.outbox ?? [])[2] === later, ids(olderMine));
  {
    // A page that loads the snapshot takes its writes as its own, then writes the row again: its later write
    // replaces the one it took, so the one it took leaves with it.
    const tabC = emptyHeld();
    holdLoaded(tabC, stored, 'p');
    const replaced = save(tabC, snap([fromB, deposition('dep-a', '8.8 USD/kg', 4)]), stored);
    check('a page that took a write at load and wrote the row again keeps its own write alone',
      ids(replaced) === '["dep-b@2","dep-a@4"]', ids(replaced));
  }

  const decision = (status: DurableReviewDecision['status'], n: number): DurableReviewDecision =>
    ({ status, provenance: 'unverified', reviewer: 'Ada', at: at(n) });
  const decA = emptyHeld();
  const decB = emptyHeld();
  let decided = save(decA, snap([], { reviewDecisions: { 'rec-1': decision('verified', 1) } }), null);
  decided = save(decB, snap([], { reviewDecisions: { 'rec-2': decision('rejected', 2) } }), decided);
  check('each tab’s review decision stays in the one snapshot', JSON.stringify(Object.keys(decided.reviewDecisions).sort()) === '["rec-1","rec-2"]');
  decided = save(decB, snap([], { reviewDecisions: { 'rec-1': decision('rejected', 3), 'rec-2': decision('rejected', 2) } }), decided);
  check('of two decisions on one record from two tabs, the later stands', decided.reviewDecisions['rec-1']?.status === 'rejected' &&
    decided.reviewDecisions['rec-1']?.at === at(3) && 'rec-2' in decided.reviewDecisions, JSON.stringify(decided.reviewDecisions));
  const answeredDecision = save(decA, snap([], { reviewDecisions: {} }), snap([], { reviewDecisions: { 'rec-1': decision('verified', 1), 'rec-3': decision('verified', 4) } }));
  check('a decision the tab held and the service answered leaves the store, and another tab’s stays',
    JSON.stringify(Object.keys(answeredDecision.reviewDecisions)) === '["rec-3"]', JSON.stringify(answeredDecision.reviewDecisions));
  {
    // A page that loads a decision on a record it has not loaded (another project's) leaves it in the store.
    const tabQ = emptyHeld();
    const loaded = snap([], { reviewDecisions: { 'rec-9': decision('verified', 5) } });
    holdLoaded(tabQ, loaded, 'p');
    const kept = save(tabQ, snap([], { reviewDecisions: {} }), loaded);
    check('a loaded decision on a record the page has not loaded stays in the store', 'rec-9' in kept.reviewDecisions, JSON.stringify(kept.reviewDecisions));
    const old = { ...loaded, savedAt: at(6), reviewDecisions: { 'rec-8': { status: 'verified', provenance: 'unverified', reviewer: 'Ada' } as DurableReviewDecision } };
    const carried = save(emptyHeld(), snap([], { reviewDecisions: {} }), old);
    check('a decision from before decisions carried their own time keeps its snapshot’s time when carried',
      carried.reviewDecisions['rec-8']?.at === at(6), JSON.stringify(carried.reviewDecisions));
  }
  {
    // Two projects have one paper, so a record id may be both projects': each project's offline decision on it stays.
    const inA = (n: number): DurableReviewDecision => ({ ...decision('verified', n), project: 'a', recordId: 'rec-x' });
    const inB = (n: number): DurableReviewDecision => ({ ...decision('rejected', n), project: 'b', recordId: 'rec-x' });
    let both = save(emptyHeld(), snap([], { reviewDecisions: { [decisionKey('b', 'rec-x')]: inB(1) } }), null);
    both = save(emptyHeld(), snap([], { reviewDecisions: { [decisionKey('a', 'rec-x')]: inA(2) } }), both);
    check('two projects’ offline decisions on a record of one id both stay, whichever is later',
      Object.keys(both.reviewDecisions).length === 2 && decisionsIn(both, 'b')['rec-x']?.status === 'rejected' &&
      decisionsIn(both, 'a')['rec-x']?.status === 'verified', JSON.stringify(both.reviewDecisions));
    const legacy = snap([], { reviewDecisions: { 'rec-y': decision('verified', 3), 'rec-z': { ...decision('verified', 4), project: 'b' } } });
    check('a page reads a decision saved before decisions named their project as its own, and another project’s as that project’s',
      'rec-y' in decisionsIn(legacy, 'a') && !('rec-z' in decisionsIn(legacy, 'a')) && 'rec-z' in decisionsIn(legacy, 'b'));
    const rekeyed = save(emptyHeld(), snap([], { reviewDecisions: { [decisionKey('a', 'rec-y')]: { ...decision('verified', 3), project: 'a', recordId: 'rec-y' } } }), legacy);
    check('a decision kept by its record alone leaves once the page saves it under its project',
      !('rec-y' in rekeyed.reviewDecisions) && decisionKey('a', 'rec-y') in rekeyed.reviewDecisions && 'rec-z' in rekeyed.reviewDecisions,
      JSON.stringify(Object.keys(rekeyed.reviewDecisions)));
  }
  {
    // A tab going away cannot read before it writes: it leaves its last snapshot and what it held under its own key,
    // and the next page to load lays them in as the tab's own save would have.
    const tabT = emptyHeld();
    const tabU = emptyHeld();
    const fromT = deposition('dep-t', '1.1 USD/kg', 1);
    const answered = deposition('dep-done', '2.2 USD/kg', 2);
    const fromU = deposition('dep-u', '3.3 USD/kg', 3);
    let main = save(tabT, snap([fromT, answered]), null);
    main = save(tabU, snap([fromU]), main);
    // T's last change: the service answered dep-done, and T owes a new reading, then T closes before its save lands.
    const fromT2 = deposition('dep-t2', '4.4 USD/kg', 4);
    const lastOfT = snap([fromT, fromT2]);
    hold(tabT, lastOfT);
    const folded = foldParting(main, [partingOf(lastOfT, tabT)]);
    check('a parting tab’s last writes are laid in, the other tab’s stay, and the write the service answered leaves',
      ids(folded!) === '["dep-t@1","dep-u@3","dep-t2@4"]', ids(folded!));
    check('a page with nothing stored lays in what a parting tab left', ids(foldParting(null, [partingOf(lastOfT, tabT)])!) === '["dep-t@1","dep-t2@4"]');
    check('a snapshot no tab left anything beside stays as it is', foldParting(main, []) === main);
    // A closed tab's choice of reviewer and of the person acted as is only when its record is the later.
    const owingOf = (_: string[]): GuildOwed =>
      ({ ledger: { version: 1, people: [], evidence: [], policy: {} } as unknown as Guild, pending: [], withdrawals: [], actingId: null });
    const closedEarly = { ...snap([fromT]), savedAt: at(1), reviewerName: 'Ada',
      guildOwed: { p: { ...owingOf([]), actingId: 'p-ada' } } } as DurableSnapshot;
    const savedSince = { ...main, savedAt: at(5), reviewerName: 'Bea', guildOwed: { p: { ...owingOf([]), actingId: 'p-bea' } } } as DurableSnapshot;
    const byTime = foldParting(savedSince, [partingOf(closedEarly, emptyHeld())])!;
    check('a closed tab’s older reviewer and acting person do not stand over a later save, and its owed writes are laid in',
      byTime.reviewerName === 'Bea' && byTime.guildOwed?.p?.actingId === 'p-bea' && byTime.savedAt === at(5) && ids(byTime).includes('dep-t@1'),
      JSON.stringify([byTime.reviewerName, byTime.guildOwed?.p?.actingId, byTime.savedAt]));
    const closedLate = { ...closedEarly, savedAt: at(9), reviewerName: 'Cy' } as DurableSnapshot;
    check('a closed tab’s later reviewer stands', foldParting(savedSince, [partingOf(closedLate, emptyHeld())])!.reviewerName === 'Cy');
    // A later save by a tab in another project carries this project's block as it was; the closed tab's newer choice
    // in its own project stands.
    const inY = (actingId: string, when: string): GuildOwed => ({ ...owingOf([]), actingId, at: when });
    const closedInY = { ...snap([]), savedAt: at(2), guildOwed: { y: inY('p-two', at(2)) } } as DurableSnapshot;
    const laterInX = { ...snap([]), savedAt: at(3), guildOwed: { y: inY('p-one', at(1)), x: inY('p-x', at(3)) } } as DurableSnapshot;
    const perProject = foldParting(laterInX, [partingOf(closedInY, emptyHeld())])!;
    check('a closed tab’s newer choice of who it acts as in its project stands over that project’s older block',
      perProject.guildOwed?.y?.actingId === 'p-two' && perProject.guildOwed?.x?.actingId === 'p-x',
      JSON.stringify([perProject.guildOwed?.y?.actingId, perProject.guildOwed?.x?.actingId]));
  }
  {
    // A person goes after the people who added and changed them, so a lead added offline is on the ledger first.
    const person = (id: string, addedBy: string | null, updatedBy: string | null = null) => ({ id, addedBy, updatedBy }) as unknown as GuildPerson;
    const order = byMakers([person('p-ann', 'p-lead', 'p-lead2'), person('p-lead2', 'p-lead'), person('p-lead', null), person('p-bo', 'p-lead')]);
    check('people are sent after the people who added and changed them',
      JSON.stringify(order.map((p) => p.id)) === '["p-lead","p-lead2","p-ann","p-bo"]', JSON.stringify(order.map((p) => p.id)));
  }

  const ledger = (people: [string, string][], evidence: string[]) =>
    ({ version: 1, people: people.map(([id, when]) => ({ id, addedAt: when })), evidence: evidence.map((id) => ({ id })), policy: {} }) as unknown as Guild;
  const owing = (people: [string, string][], evidence: string[], withdrawals: GuildWithdrawal[] = []): GuildOwed =>
    ({ ledger: ledger(people, evidence), pending: [...people.map(([id]) => id), ...evidence], withdrawals, actingId: null });
  const guildA = emptyHeld();
  const guildB = emptyHeld();
  let guilded = save(guildA, snap([], { guildOwed: { p: owing([['p-ada', at(1)]], []) } }), null);
  guilded = save(guildB, snap([], { guildOwed: { p: owing([], ['ev-b']) } }), guilded);
  check('each tab’s owed Guild writes stay in the project’s block, each with its ledger row',
    JSON.stringify(guilded.guildOwed?.p?.pending) === '["ev-b","p-ada"]' &&
    JSON.stringify(guilded.guildOwed?.p?.ledger.people.map((x) => x.id)) === '["p-ada"]' &&
    JSON.stringify(guilded.guildOwed?.p?.ledger.evidence.map((x) => x.id)) === '["ev-b"]', JSON.stringify(guilded.guildOwed));
  const guildAnswered = save(guildA, snap([], { guildOwed: { p: owing([], []) } }), guilded);
  check('a Guild write the tab held and the service answered leaves the store, and the other tab’s stays',
    JSON.stringify(guildAnswered.guildOwed?.p?.pending) === '["ev-b"]' && guildAnswered.guildOwed?.p?.ledger.people.length === 0,
    JSON.stringify(guildAnswered.guildOwed?.p));
  const changedLater = save(guildB, snap([], { guildOwed: { p: owing([['p-ada', at(5)]], ['ev-b']) } }), guildAnswered);
  const answeredAgain = save(guildA, snap([], { guildOwed: { p: owing([], []) } }), changedLater);
  check('a later change of a person another tab once owed is another write, and stays',
    JSON.stringify([...(answeredAgain.guildOwed?.p?.pending ?? [])].sort()) === '["ev-b","p-ada"]', JSON.stringify(answeredAgain.guildOwed?.p?.pending));
  const withdrawal = (by: string): GuildWithdrawal => ({ evidenceId: 'ev-x', by, at: '2026-11-11', reason: `a placeholder reason of ${by}` });
  let withdrawn = save(emptyHeld(), snap([], { guildOwed: { p: owing([], [], [withdrawal('p-ada')]) } }), null);
  withdrawn = save(emptyHeld(), snap([], { guildOwed: { p: owing([], [], [withdrawal('p-bo')]) } }), withdrawn);
  check('two withdrawals of one entry on one day by two people are two writes, and both stay',
    withdrawn.guildOwed?.p?.withdrawals.length === 2, JSON.stringify(withdrawn.guildOwed?.p?.withdrawals));
  const otherProject = save(emptyHeld(), snap([], { guildOwed: { q: owing([['p-cy', at(1)]], []) } }), guilded);
  check('another project’s owed Guild writes stay in its own block, and this project’s stay in theirs',
    JSON.stringify(otherProject.guildOwed?.q?.pending) === '["p-cy"]' && JSON.stringify(otherProject.guildOwed?.p?.pending) === '["ev-b","p-ada"]',
    JSON.stringify(otherProject.guildOwed));
  check('a page reads the Guild block of the project it has open, and another project’s stays out of it',
    JSON.stringify(owedGuild(otherProject, 'q')?.pending) === '["p-cy"]' && JSON.stringify(owedGuild(otherProject, 'p')?.pending) === '["ev-b","p-ada"]');
  {
    // Two tabs both owe one person: the later change stands, whichever tab saves.
    const mineA = emptyHeld();
    const theirsB = snap([], { guildOwed: { p: { ...owing([['p-ada', at(1)]], []),
      ledger: ({ version: 1, people: [{ id: 'p-ada', addedAt: at(1), updatedAt: at(4), title: 'later' }], evidence: [], policy: {} }) as unknown as Guild } } });
    const ownA: GuildOwed = { ...owing([['p-ada', at(1)]], []),
      ledger: ({ version: 1, people: [{ id: 'p-ada', addedAt: at(1), updatedAt: at(2), title: 'earlier' }], evidence: [], policy: {} }) as unknown as Guild };
    const settled = save(mineA, snap([], { guildOwed: { p: ownA } }), theirsB);
    check('of two tabs’ owed changes of one person, the later stands whichever tab saves',
      (settled.guildOwed?.p?.ledger.people[0] as unknown as { title: string })?.title === 'later', JSON.stringify(settled.guildOwed?.p?.ledger.people));
  }
  {
    // A page that took two tabs' writes of one row and writes the row again replaces the one its view was based on.
    const row = (n: number): OutboxEntry => ({ project: 'p', kind: 'scenarios', id: 'sc-1', value: n, by: 'Ada', at: at(n) });
    const queuedTwice = enqueue([row(1), row(3)], [row(5)]);
    check('a new write of a row replaces the row’s last queued write, and another tab’s earlier write of it stays',
      JSON.stringify(queuedTwice.map((x) => x.value)) === '[1,5]', JSON.stringify(queuedTwice.map((x) => x.value)));
    // A flush the service did not answer leaves the row's write owed; a change made while it ran replaces that write
    // (store.ts `flushProjectState`), so the page owes the row once, at its latest.
    const leftOver = [row(1)];
    const madeMeanwhile = [row(7)];
    const owedAfter = enqueue(leftOver, madeMeanwhile);
    check('a change made while an unanswered flush ran leaves one write of the row, the later',
      JSON.stringify(owedAfter.map((x) => x.value)) === '[7]', JSON.stringify(owedAfter.map((x) => x.value)));
  }
  {
    // The store's own flush (store.ts `flushProjectState`) against a stand-in service.
    const real = globalThis.fetch;
    const asked: string[] = [];
    const row = (id: string, n: number): OutboxEntry => ({ project: 'p', kind: 'scenarios', id, value: { id }, by: 'Ada', at: at(n) });
    try {
      // Every write of the round is refused, and a change is made while it runs: the change is sent.
      let calls = 0;
      globalThis.fetch = (async (url: string, init?: RequestInit) => {
        asked.push(`${init?.method} ${url}`);
        if (calls++ === 0) {
          useStore.setState((x) => ({ stateOutbox: enqueue(x.stateOutbox, [row('sc-made', 2)]) }));
          return new Response(JSON.stringify({ detail: 'refused in words' }), { status: 422 });
        }
        return new Response('{}', { status: 200 });
      }) as typeof fetch;
      useStore.setState({ stateOutbox: [row('sc-refused', 1)] });
      await useStore.getState().flushProjectState();
      check('a flush whose every write is refused sends a change made while it ran',
        asked.some((x) => x.includes('/sc-made')) && useStore.getState().stateOutbox.length === 0, asked.join('; '));
      // The browser's data is cleared while a flush is out, and the service never answers: nothing is put back.
      asked.length = 0;
      let cleared = false;
      globalThis.fetch = (async (url: string, init?: RequestInit) => {
        asked.push(`${init?.method} ${url}`);
        if (!cleared) {
          cleared = true;
          useStore.getState().clearBrowserData();
        }
        throw new TypeError('fetch failed');
      }) as typeof fetch;
      useStore.setState({ stateOutbox: [row('sc-cleared', 3)] });
      await useStore.getState().flushProjectState();
      check('a flush out when the browser’s data is cleared puts back nothing it took',
        cleared && useStore.getState().stateOutbox.length === 0, JSON.stringify(useStore.getState().stateOutbox.map((x) => x.id)));
      // Cleared while the first of two writes is out, and answered: the second, unsent at the clear, is not sent.
      asked.length = 0;
      let clearedTwo = false;
      globalThis.fetch = (async (url: string, init?: RequestInit) => {
        asked.push(`${init?.method} ${url}`);
        if (!clearedTwo && url.includes('/sc-first')) {
          clearedTwo = true;
          useStore.getState().clearBrowserData();
        }
        return new Response('{}', { status: 200 });
      }) as typeof fetch;
      useStore.setState({ stateOutbox: [row('sc-first', 4), row('sc-second', 5)] });
      await useStore.getState().flushProjectState();
      check('a write still unsent when the browser’s data is cleared is not sent after it',
        clearedTwo && !asked.some((x) => x.includes('/sc-second')), asked.join('; '));
    } finally {
      globalThis.fetch = real;
    }
  }
  {
    // An undo back to undecided, made after a decision the service holds, is owed to the service (snapshotOf).
    const base = useStore.getState();
    const record = { id: 'rec-undone', status: 'unverified', provenance: 'unverified', paperId: 'P-1' } as unknown as (typeof base.records)[number];
    const overlay = { ...(base.overlay ?? {}), records: { 'rec-undone': { recordId: 'rec-undone', at: at(1) } } } as unknown as NonNullable<typeof base.overlay>;
    const undoneLater = snapshotOf({ ...base, projectId: 'p', records: [record], overlay, decisionAt: { 'rec-undone': at(2) } });
    const notUndone = snapshotOf({ ...base, projectId: 'p', records: [record], overlay, decisionAt: { 'rec-undone': at(1) } });
    const neverDecided = snapshotOf({ ...base, projectId: 'p', records: [record], overlay: { ...overlay, records: {} }, decisionAt: {} });
    const key = decisionKey('p', 'rec-undone');
    check('an undo to undecided after a decision the service holds is kept until it is sent, and an untouched record is not',
      undoneLater.reviewDecisions[key]?.status === 'unverified' && !(key in notUndone.reviewDecisions) && !(key in neverDecided.reviewDecisions),
      JSON.stringify(Object.keys(undoneLater.reviewDecisions)));
  }
  {
    const legacySnap = snap([], { guild: owing([['p-old', at(1)]], []) });
    check('a page takes a snapshot’s legacy Guild block as the open project’s, and none when no project is open',
      JSON.stringify(owedGuild(legacySnap, 'p')?.pending) === '["p-old"]' && owedGuild(legacySnap, null) === undefined);
    const took = emptyHeld();
    holdLoaded(took, legacySnap, 'p');
    const afterTaking = save(took, snap([], { guildOwed: { p: owing([['p-old', at(1)]], []) } }), legacySnap);
    const untouched = save(emptyHeld(), snap([], { guildOwed: { q: owing([], []) } }), legacySnap);
    check('the legacy block leaves once the page that took it saves, and stays for a page that did not',
      afterTaking.guild === undefined && JSON.stringify(afterTaking.guildOwed?.p?.pending) === '["p-old"]' &&
      JSON.stringify(untouched.guild?.pending) === '["p-old"]');
  }
}

// ── a scope's overrides from two pages (bug hunt H7-04) ───────────────
// Two tabs on one Proforma scenario's panel, each from the scope as it loaded. A write of a scope's overrides names
// the rows the page's view was based on (`base`), so the service lays it on what it keeps key by key and another
// page's key stays (project_state.py `_merged`); the page takes the scope back as the service answered it.
{
  const scope = 'proforma:sc-h704';
  const a = anOverride(scope, 'titre', 5.678);
  const b = anOverride(scope, 'price', 1.25, { by: 'Ben' });
  const read: ProjectState = { ...before, overrides: { [scope]: [a] } };
  const made = changes(read, { ...read, overrides: { [scope]: [a, b] } }, 'p', 'Ada');
  check('a scope’s overrides changed carry the rows the scope held before the change',
    made.length === 1 && made[0].base === read.overrides[scope], JSON.stringify(made));
  const fresh = changes(before, { ...before, overrides: { [scope]: [b] } }, 'p', 'Ada');
  check('a scope’s first overrides carry no rows read, an empty list',
    fresh.length === 1 && JSON.stringify(fresh[0].base) === '[]', JSON.stringify(fresh));
  check('a write of another kind carries no rows read', sent.every((x) => !('base' in x)));
  const w = (value: Override[] | null, at: string, base?: Override[]): OutboxEntry =>
    ({ project: 'p', kind: 'overrides', id: scope, value, by: 'Ada', at, ...(base ? { base } : {}) });
  const queuedOnce = enqueue([w([a], '1', [])], [w([a, b], '2', [a])]);
  check('a later write of a scope, replacing one never sent, stands on what that write stood on',
    queuedOnce.length === 1 && JSON.stringify(queuedOnce[0].base) === '[]' && queuedOnce[0].value !== null,
    JSON.stringify(queuedOnce));
  const olderPage = enqueue([w([a], '1')], [w([a, b], '2', [a])]);
  check('a later write replacing one an older page queued with no rows read replaces the scope whole, as that one did',
    olderPage.length === 1 && !('base' in olderPage[0]), JSON.stringify(olderPage));
  const mayHave = enqueue([w([a], '1', [])], [w([a, b], '2', [a])], () => true);
  check('a later write of a scope whose last write may have reached the service follows it, on the rows it was made from',
    mayHave.length === 2 && JSON.stringify(mayHave[1].base) === JSON.stringify([a]), JSON.stringify(mayHave));
  check('a scenario’s later write replaces its last queued write, sent or not',
    enqueue([e('sc-1', 1)], [e('sc-1', 2)], () => true).length === 1);
  check('two lists of a scope’s overrides read alike in any order, a field’s place and a null aside',
    sameOverrides([a, { ...b, note: null }], [{ ...b }, { origin: a.origin, at: a.at, by: a.by, value: a.value, key: a.key, scope: a.scope }]) &&
      !sameOverrides([a], [{ ...a, value: 6 }]) && !sameOverrides([a], [a, b]));

  // The service is in, laying each write on what it keeps key by key as project_state._merged does, and answering the
  // scope as it then holds; a key both a write and another page changed refuses the write in words.
  const real = globalThis.fetch;
  type Body = { base?: Override[]; value: Override[] };
  const bodies: Body[] = [];
  let held: Record<string, Override[]> = {};
  let loseNext = 0;
  let getHeld: (() => void) | null = null;
  let deferGets = false;
  const like = (x?: Override, y?: Override) => (x === undefined || y === undefined ? x === y : sameOverrides([x], [y]));
  const service = () => {
    bodies.length = 0;
    held = {};
    loseNext = 0;
    deferGets = false;
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      const id = decodeURIComponent(String(url).split('/api/state/overrides/')[1] ?? '');
      if (!init?.method || init.method === 'GET') {
        const answer = () => new Response(JSON.stringify({ ...EMPTY_STATE, overrides: structuredClone(held) }), { status: 200 });
        if (!deferGets) return answer();
        const now = structuredClone(held);
        return new Promise<Response>((resolve) => {
          getHeld = () => resolve(new Response(JSON.stringify({ ...EMPTY_STATE, overrides: now }), { status: 200 }));
        });
      }
      const body = JSON.parse(String(init.body)) as Body;
      bodies.push(body);
      if (!id) return new Response('{}', { status: 200 });
      const kept = new Map((held[id] ?? []).map((o) => [o.key, o]));
      let rows = body.value;
      if (body.base !== undefined) {
        const read = new Map(body.base.map((o) => [o.key, o]));
        const sentRows = new Map(body.value.map((o) => [o.key, o]));
        const out = new Map(kept);
        const clashes: string[] = [];
        for (const key of [...read.keys(), ...[...sentRows.keys()].filter((k) => !read.has(k))]) {
          const was = read.get(key);
          const now = sentRows.get(key);
          if (like(was, now)) continue;
          const there = kept.get(key);
          if (like(there, was)) {
            if (now) out.set(key, now);
            else out.delete(key);
          } else if (!like(there, now)) clashes.push(key);
        }
        if (clashes.length)
          return new Response(JSON.stringify({ detail: `the overrides of ${id} changed since this page read them: ${clashes.join(', ')}` }), { status: 422 });
        rows = [...out.values()];
      }
      held = { ...held, [id]: rows };
      if (loseNext > 0) {
        loseNext -= 1;
        throw new TypeError('fetch failed');
      }
      return new Response(JSON.stringify({ kind: 'overrides', id, value: rows }), { status: 200 });
    }) as typeof fetch;
  };
  const settle = async () => {
    for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
  };
  // The page's view of the project's overrides, and a person's change as the store's subscription queues it.
  const page = (overrides: Record<string, Override[]>) => {
    useStore.setState({ projectId: 'p', parameterOverrides: overrides, stateOutbox: [], notices: [] });
    useStore.setState({ stateSeen: projectStateOf(useStore.getState()) });
  };
  const change = (id: string, rows: Override[]) =>
    useStore.setState((x) => {
      const next = { ...x, parameterOverrides: { ...x.parameterOverrides, [id]: rows } };
      return {
        parameterOverrides: next.parameterOverrides,
        stateOutbox: queueOwed(x.stateOutbox, changes(x.stateSeen!, projectStateOf(next), 'p', 'Ada')),
        stateSeen: projectStateOf(next),
      };
    });
  const view = (id = scope) => JSON.stringify(useStore.getState().parameterOverrides[id] ?? null);
  const kept = (id = scope) => JSON.stringify(held[id] ?? null);
  try {
    service();
    held = { [scope]: [a] };
    const flushed = await flush([w([b], '3', [])]);
    check('an overrides write sends the rows it read beside the rows it keeps, and takes back the scope as answered',
      JSON.stringify(bodies[0]?.base) === '[]' && JSON.stringify(flushed.kept[0]?.value) === JSON.stringify([a, b]),
      JSON.stringify({ bodies, kept: flushed.kept }));
    const scenarioFlush = await flush([e('sc-1', { id: 'sc-1' })]);
    check('a write of another kind sends no rows read', bodies.length === 2 && !('base' in bodies[1]) && scenarioFlush.sent === 1,
      JSON.stringify(bodies));

    // Tab A saved titre; this page, whose view of the scope held nothing, sets price: the service stores both, and
    // the page shows tab A's key alongside its own.
    service();
    held = { [scope]: [a] };
    page({});
    change(scope, [b]);
    await useStore.getState().flushProjectState();
    const laid = useStore.getState();
    check('the page shows the scope as the service answered it, another page’s key beside its own',
      kept() === JSON.stringify([a, b]) && view() === JSON.stringify([a, b]) &&
        laid.stateSeen?.overrides[scope] === laid.parameterOverrides[scope] && laid.stateOutbox.length === 0 &&
        (laid.proformaAssumptions['sc-h704'] ?? []).length === 2,
      JSON.stringify({ view: view(), kept: kept(), owed: laid.stateOutbox.length }));
    check('the scope laid in is no new write', laid.stateSeen !== null && changes(laid.stateSeen, projectStateOf(laid), 'p', 'Ada').length === 0);
    const own = useStore.getState().parameterOverrides[scope];
    change(scope, [...own.filter((o) => o.key !== 'price'), { ...b, value: 2.5 }]);
    const sentRows = useStore.getState().parameterOverrides[scope];
    await useStore.getState().flushProjectState();
    check('an answer holding the rows the page sent leaves the page’s rows as they stand',
      useStore.getState().parameterOverrides[scope] === sentRows && kept() === JSON.stringify([a, { ...b, value: 2.5 }]), view());

    // A change made while the scope's write is out, to the key the write set: it follows that write, on the rows the
    // write sent, so the service reads it as this page's own second change.
    service();
    const titreOne = anOverride(scope, 'titre', 1);
    const titreTwo = anOverride(scope, 'titre', 2);
    page({});
    change(scope, [titreOne]);
    let typed = false;
    const plain = globalThis.fetch;
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      if (!typed && init?.method === 'PUT') {
        typed = true;
        change(scope, [titreTwo]);
      }
      return plain(url, init);
    }) as typeof fetch;
    await useStore.getState().flushProjectState();
    check('a change made while its scope’s write was out follows that write, on the rows it sent',
      bodies.length === 2 && JSON.stringify(bodies[1].base) === JSON.stringify([titreOne]) &&
        view() === JSON.stringify([titreTwo]) && kept() === JSON.stringify([titreTwo]) && useStore.getState().stateOutbox.length === 0,
      JSON.stringify({ bodies, kept: kept() }));

    // The service stores a write and its answer is lost; the person then takes the key back before the page sends
    // again. The write the service kept goes again first, changing nothing, and the take-back follows it.
    service();
    page({});
    change(scope, [anOverride(scope, 'titre', 5)]);
    loseNext = 1;
    await useStore.getState().flushProjectState();
    const leftAfterLoss = useStore.getState().stateOutbox.length;
    change(scope, []);
    await useStore.getState().flushProjectState();
    check('a key taken back after a write whose answer was lost is taken back on the service and on the page',
      leftAfterLoss === 1 && kept() === '[]' && view() === '[]' && useStore.getState().stateOutbox.length === 0,
      JSON.stringify({ leftAfterLoss, kept: kept(), view: view(), bodies }));
    // The same with a value changed: the page's second value stands, and nothing is refused.
    service();
    page({});
    change(scope, [anOverride(scope, 'titre', 6)]);
    loseNext = 1;
    await useStore.getState().flushProjectState();
    change(scope, [anOverride(scope, 'titre', 7)]);
    await useStore.getState().flushProjectState();
    check('a value changed after a write whose answer was lost stands, and the page’s own write is never refused as another page’s',
      kept() === JSON.stringify([anOverride(scope, 'titre', 7)]) && useStore.getState().notices.length === 0,
      JSON.stringify({ kept: kept(), notices: useStore.getState().notices.map((x) => x.text) }));

    // The service is away: the first write's request goes out and gets no answer, and the person types on. Each later
    // write replaces the last one the flush never reached, so the page owes the scope twice at most.
    service();
    page({});
    globalThis.fetch = (async () => {
      throw new TypeError('fetch failed');
    }) as typeof fetch;
    change(scope, [anOverride(scope, 'titre', 1)]);
    await useStore.getState().flushProjectState();
    for (let n = 2; n <= 6; n++) {
      change(scope, [anOverride(scope, 'titre', n)]);
      await useStore.getState().flushProjectState();
    }
    const owedAway = useStore.getState().stateOutbox;
    check('while the service is away a scope’s writes stay two at most: the one that went out, and the latest',
      owedAway.length === 2 && JSON.stringify((owedAway[1].value as Override[])[0]?.value) === '6',
      JSON.stringify(owedAway.map((x) => (x.value as Override[])[0]?.value)));

    // Two tabs' queued writes of one scope, taken at load (another tab's may have been sent): Ada's titre lands, Ben's
    // is refused, and a price the person adds while the round is out lands without Ben's titre.
    service();
    page({});
    const titreAda = anOverride(scope, 'titre', 5);
    const titreBen = anOverride(scope, 'titre', 6, { by: 'Ben' });
    const loadedA = w([titreAda], '6', []);
    const loadedB = w([titreBen], '7', []);
    useStore.setState({ parameterOverrides: { [scope]: loadedB.value as Override[] }, stateOutbox: [loadedA, loadedB] });
    useStore.setState({ stateSeen: projectStateOf(useStore.getState()) });
    const price = anOverride(scope, 'price', 1.25);
    let added = false;
    const plainTwo = globalThis.fetch;
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      if (!added && init?.method === 'PUT') {
        added = true;
        change(scope, [titreBen, price]);
      }
      return plainTwo(url, init);
    }) as typeof fetch;
    await useStore.getState().flushProjectState();
    await settle();
    check('a refused write’s value stays refused when a change made while it was out follows it',
      kept() === JSON.stringify([titreAda, price]) && view() === JSON.stringify([titreAda, price]) &&
        useStore.getState().notices.some((x) => x.text.includes('changed since this page read them')),
      JSON.stringify({ kept: kept(), view: view(), bases: bodies.map((x) => x.base) }));

    // The service refuses a write in words: the page says so and reads the project's overrides again.
    service();
    held = { [scope]: [a] };
    page({});
    change(scope, [{ ...a, value: 9 }]);
    held = { [scope]: [{ ...a, value: 8 }] };
    await useStore.getState().flushProjectState();
    await settle();
    check('a refused write of a scope is said in the service’s words, and the page shows the scope as the service keeps it',
      useStore.getState().notices.some((x) => x.text.includes('changed since this page read them')) &&
        view() === JSON.stringify([{ ...a, value: 8 }]) && useStore.getState().stateSeen?.overrides === useStore.getState().parameterOverrides,
      JSON.stringify({ view: view(), notices: useStore.getState().notices.map((x) => x.text) }));

    // The read after a refusal is out while another scope's write is kept: the read predates that write, and the page
    // stores the scope as the service answered it.
    service();
    const other = 'proforma:sc-h704-other';
    const j = anOverride(other, 'j', 5);
    held = { [scope]: [a] };
    page({});
    change(scope, [{ ...a, value: 9 }]);
    held = { [scope]: [{ ...a, value: 8 }] };
    deferGets = true;
    let madeOther = false;
    const plainThree = globalThis.fetch;
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      if (!madeOther && init?.method === 'PUT') {
        madeOther = true;
        change(other, [j]);
      }
      return plainThree(url, init);
    }) as typeof fetch;
    await useStore.getState().flushProjectState();
    await settle();
    const before704 = view(other);
    (getHeld as (() => void) | null)?.();
    await settle();
    check('a read of the overrides that predates a write the service answered leaves that scope as answered',
      before704 === JSON.stringify([j]) && view(other) === JSON.stringify([j]) && view() === JSON.stringify([{ ...a, value: 8 }]) &&
        useStore.getState().stateSeen?.overrides === useStore.getState().parameterOverrides,
      JSON.stringify({ before704, after: view(other), view: view(), kept: kept(other) }));

    // A project's rows are read twice as it opens, the second time as new objects: none of them is a change to send.
    service();
    held = { [scope]: [a, b] };
    page({});
    const stop = watchProjectRows();
    await useStore.getState().hydrateProjectState();
    await useStore.getState().hydrateProjectState();
    await settle();
    check('a project’s rows read a second time are sent back to nobody',
      bodies.length === 0 && useStore.getState().stateOutbox.length === 0 && view() === JSON.stringify([a, b]),
      JSON.stringify({ sent: bodies.length, view: view() }));
    useStore.setState({ parameterOverrides: { [scope]: [a, { ...b, value: 4 }] } });
    await settle();
    stop();
    check('and a change made after it is sent once', bodies.length === 1 && kept() === JSON.stringify([a, { ...b, value: 4 }]), JSON.stringify(bodies));
  } finally {
    globalThis.fetch = real;
    useStore.setState({ projectId: null, parameterOverrides: {}, proformaAssumptions: {}, stateSeen: null, stateOutbox: [], notices: [] });
  }
}

// ── the overlay a project's pages load ───────────────────────────────

async function overlayAgainst(health: Answer, overlay: Answer) {
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const next = String(input).startsWith('/api/health') ? health : overlay;
    if (next === 'down') throw new TypeError('fetch failed');
    return new Response(JSON.stringify(next.body ?? {}), { status: next.status });
  }) as typeof fetch;
  try {
    return await loadOverlay();
  } finally {
    globalThis.fetch = real;
  }
}
{
  const got = await overlayAgainst('down', { status: 200 });
  check('a service that does not answer its health is down', 'down' in got, JSON.stringify(got));
}
{
  const got = await overlayAgainst({ status: 200, body: { ok: true } }, { status: 500, body: { detail: 'column decisions.record does not exist' } });
  check('a service that answers its health and refuses the overlay is running, and says why in its words',
    'refused' in got && got.refused.includes('500') && got.refused.includes('column decisions.record does not exist'), JSON.stringify(got));
}
{
  const got = await overlayAgainst({ status: 200, body: { ok: true } }, { status: 200, body: { papers: {}, records: {} } });
  check('an overlay that loads is the overlay', 'overlay' in got, JSON.stringify(got));
}

// A candidate the overlay brings enters the store as a record when its field
// is one the ontology names (src/lib/review.ts, `recordOf`).
const aCandidate = (id: string, field: string): Candidate => ({
  id, paperId: 'placeholder-paper', sectionId: 's1', quote: 'a placeholder sentence', field,
  value: 1, unit: 'placeholder-unit', si: { value: 1, unit: 'placeholder-unit' }, confidence: 0,
  status: 'unverified', provenance: 'unverified', extractorRun: 'claude-1', isPrimary: true,
  carbonSource: null, citesRecordId: null, comparativeBaseline: null, componentTag: null, curationRef: null,
  goldOnly: null, method: null, negativeResult: null, numbering: null, organism: null, organismText: null,
  range: null, rejectReason: null, valueBasis: null,
});
{
  const named = ONTOLOGY[0].id;
  const entered = recordOf(aCandidate('c-1', named));
  check('a candidate on a field the ontology names enters the store as a record of its values, its audit trail empty',
    entered !== null && entered.field === named && entered.value === 1 && entered.unit === 'placeholder-unit' && entered.audit.length === 0,
    JSON.stringify(entered && { field: entered.field, audit: entered.audit }));
  check('a candidate on a field the ontology does not name stays out of the records',
    recordOf(aCandidate('c-2', 'placeholder_field')) === null);
}

// ── what a person may run, and what an import's refusal says ──

{
  const plant = (builds: { configuration?: string | null; ok: boolean; error?: string | null }[], defaultConfiguration: string | null = null) =>
    ({ id: 'p', module: 'biorefineries.p', kind: 'flowsheet', defaultConfiguration, builds }) as unknown as LibraryPlant;
  const composed = runnable(
    plant(
      [
        { configuration: 'hot water, IB', ok: true },
        { configuration: 'dilute acid, IB', ok: true },
        { configuration: 'AFEX, IB', ok: false, error: 'infeasible here' },
      ],
      'dilute acid, IB',
    ),
  );
  check('a plant is offered in the configurations it built in, its default first', JSON.stringify(composed.configurations) === '["dilute acid, IB","hot water, IB"]', JSON.stringify(composed));
  check('a configuration that did not build is named with the package’s words', composed.failed.length === 1 && composed.failed[0].error === 'infeasible here', JSON.stringify(composed.failed));
  const own = runnable(plant([{ configuration: null, ok: true }]));
  check('a plant that takes no configuration runs in its own', JSON.stringify(own.configurations) === '[null]', JSON.stringify(own));
  check('a plant that never built is offered in none', runnable(plant([{ ok: false, error: 'no' }])).configurations.length === 0);
  const shelf = (...plants: [string, string, boolean][]) => ({ plants: plants.map(([id, kind, ok]) => ({ ...plant([{ ok }]), id, kind })) }) as unknown as LibraryShelf;
  const { plants, first } = offered(shelf(['library', 'plant', true], ['own', 'flowsheet', true], ['broken', 'flowsheet', false], ['part', 'module', true]));
  check('the plants offered are those that built here, openFerment’s own flowsheet first', plants.map((p) => p.id).join() === 'library,own' && first?.id === 'own' && offered(shelf(['library', 'plant', true])).first?.id === 'library' && offered(shelf()).first === null, `${plants.map((p) => p.id).join()} | ${first?.id}`);
}

// ── the configurations a model of another engine is offered in (src/lib/studies.ts) ──

{
  const aThing = (configurations: string[], defaultConfiguration: string | null, configurationTitles: Record<string, string> = {}): EngineThing => ({
    id: 'a-thing',
    title: 'A placeholder thing',
    kind: 'placeholder',
    configurations,
    defaultConfiguration,
    configurationTitles,
    precision: { rtol: 0, atol: 0 },
  });
  const shown = (t: EngineThing | null) => JSON.stringify(offeredConfigurations(t).map((o) => [o.configuration, o.words]));
  const titled = aThing(['one way', 'another way', 'a third way'], 'another way', { 'a third way': 'A placeholder way, in words' });
  check(
    'a thing of another engine is offered in its default first, then the rest in the engine’s order',
    JSON.stringify(offeredConfigurations(titled).map((o) => o.configuration)) === '["another way","one way","a third way"]',
    shown(titled),
  );
  check(
    'a configuration the engine titles reads its title, and one it titles none reads its name',
    shown(titled) === '[["another way","another way"],["one way","one way"],["a third way","A placeholder way, in words"]]',
    shown(titled),
  );
  const newestFirst = aThing(['a newer placeholder', 'an older placeholder'], null, {
    'a newer placeholder': 'A placeholder kind, kept at a placeholder time',
    'an older placeholder': 'Another placeholder kind, kept at a placeholder time',
  });
  check(
    'a thing with no default is offered in the engine’s order (the kinetics engine’s, newest first)',
    shown(newestFirst) ===
      '[["a newer placeholder","A placeholder kind, kept at a placeholder time"],["an older placeholder","Another placeholder kind, kept at a placeholder time"]]',
    shown(newestFirst),
  );
  const alike = aThing(['one', 'two'], null, { one: 'The same words', two: 'The same words' });
  check('two configurations of one title each read their name too', shown(alike) === '[["one","The same words · one"],["two","The same words · two"]]', shown(alike));
  check('a model that takes no configuration is offered in its default', shown(aThing([], null)) === '[[null,"default"]]', shown(aThing([], null)));
  const { runLabel } = await import('../src/workspace/runNames');
  const ran = { engine: 'a-placeholder-engine', plant: 'a-thing', configuration: 'a third way', inputs: [], at: AT } as unknown as EngineRun;
  const titles = titled.configurationTitles;
  check(
    'a run is labelled by its plant, its configuration as the chooser words it, its scenario and its date',
    runLabel(ran, { titles, scenario: 'A placeholder scenario' }) === `a-thing (A placeholder way, in words), A placeholder scenario, ${stamp(AT)}` &&
      runLabel({ ...ran, configuration: 'one way' }, { titles }) === `a-thing (one way), ${stamp(AT)}` &&
      runLabel(ran) === `a-thing (a third way), ${stamp(AT)}`,
    runLabel(ran, { titles, scenario: 'A placeholder scenario' }),
  );
}

async function callAgainst(answer: { status: number; body?: unknown }, healthy = true): Promise<unknown> {
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    if (String(input).startsWith('/api/health')) {
      if (!healthy) throw new TypeError('fetch failed');
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }
    return new Response(answer.body === undefined ? 'Bad Gateway' : JSON.stringify(answer.body), { status: answer.status });
  }) as typeof fetch;
  try {
    return await call('/api/flowsheets/import', { method: 'POST' });
  } catch (e) {
    return e;
  } finally {
    globalThis.fetch = real;
  }
}
{
  const big = await callAgainst({ status: 413, body: { detail: 'plant.json is larger than 8 MB' } });
  check('an upload past the size an import takes is refused in the service’s words', big instanceof ServiceRefused && big.message === 'plant.json is larger than 8 MB', String(big));
  const unfetched = await callAgainst({ status: 502, body: { detail: 'the reference file could not be fetched' } });
  check('a source the service could not fetch is its refusal, in its words', unfetched instanceof ServiceRefused && unfetched.status === 502, String(unfetched));
  const proxy = await callAgainst({ status: 502 }, false);
  check('a 502 with no words and no health is the service down', proxy instanceof ServiceDown, String(proxy));
}

/** A call whose answer is lost, before it begins or part of the way through one of status `partway`, with what is said of it and how often the service's health was asked. */
async function loseAnswer(healthy: boolean, init?: RequestInit, partway = 0): Promise<{ e: unknown; asked: number }> {
  const real = globalThis.fetch;
  let asked = 0;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    if (String(input).startsWith('/api/health') && ++asked && healthy) return new Response(JSON.stringify({ ok: true }), { status: 200 });
    if (!partway || asked) throw new TypeError('fetch failed');
    return new Response(new ReadableStream({ start: (c) => c.error(new TypeError('network error')) }), { status: partway });
  }) as typeof fetch;
  try {
    await call('/api/runs', init);
    return { e: null, asked };
  } catch (e) {
    return { e, asked };
  } finally {
    globalThis.fetch = real;
  }
}
{
  const kind = (r: { e: unknown }) => (r.e instanceof ServiceDown ? r.e.kind : null);
  const says = (r: { e: unknown }) => (r.e instanceof ServiceDown ? `${r.e.message} ${r.e.remedy}` : String(r.e));
  const [lost, partway, write] = [await loseAnswer(true), await loseAnswer(true, {}, 200), await loseAnswer(true, { method: 'POST' })];
  check(
    'an answer lost before it begins or part of the way through is said as lost, with the service running and nothing about starting it',
    [lost, partway, write].every((r) => kind(r) === 'lost' && r.asked === 1 && !says(r).includes(START_AGAIN) && !says(r).includes(NOT_RESPONDING)),
    [lost, partway].map(says).join(' | '),
  );
  const [unread, wordless] = [await loseAnswer(true, { method: 'POST' }, 422), await callAgainst({ status: 422 })];
  check('a refusal whose reason was cut off on the way is a lost answer, and one that came whole with no reason stands by its status',
    kind(unread) === 'lost' && unread.asked === 1 && wordless instanceof ServiceRefused && wordless.message === 'The service returned error 422.', `${says(unread)} | ${wordless}`);
  check('a write whose answer was lost may be done, and the words say to look first', /may have completed the request/.test(says(write)) && !/may have completed/.test(says(lost)), says(write));
  const down = await loseAnswer(false);
  check('a service whose health goes unanswered too is said to be down, with what to do', kind(down) === 'silent' && says(down).startsWith(NOT_RESPONDING) && says(down).includes(START_AGAIN), says(down));
  const left = new AbortController();
  left.abort();
  const late = AbortSignal.timeout(1);
  await new Promise((go) => setTimeout(go, 20));
  const [gaveUp, ranOut] = [await loseAnswer(true, { signal: left.signal }), await loseAnswer(true, { signal: late })];
  check('a call its page gave up asks nothing of the service, and one that ran out of time asks for its health', gaveUp.asked === 0 && gaveUp.e instanceof ServiceDown && ranOut.asked === 1 && kind(ranOut) === 'lost', `${gaveUp.asked} ${ranOut.asked}`);
}

// ── a request's own fields refused, and a page older than the service ──

{
  // FastAPI's 422 for a field the request does not hold: a page loaded before the service took inputs.
  const stale = await callAgainst({
    status: 422,
    body: { detail: [{ type: 'extra_forbidden', loc: ['body', 'overrides'], msg: 'Extra inputs are not permitted', input: [] }] },
  });
  check(
    'a refusal of the request’s own fields is said field by field, with what to do when the page is older than the service',
    stale instanceof ServiceRefused &&
      stale.message ===
        "Some fields are not valid: overrides: Extra inputs are not permitted. This page is out of date with the service. Reload the page." &&
      !stale.message.includes('[object Object]'),
    String(stale),
  );
  const missing = detailWords([{ type: 'missing', loc: ['body', 'inputs', 0, 'quantity'], msg: 'Field required' }]);
  check('a field the request lacks is named where it stands, and no reload is asked for', missing === "Some fields are not valid: inputs.0.quantity: Field required.", missing);
  check('the service’s own words stand as they are', detailWords('a placeholder refusal') === 'a placeholder refusal');
  // A catalogue entry's own refusal reaches the page as a field error, which Pydantic writes after "Value error, ".
  const own = detailWords([{ type: 'value_error', loc: ['body', 'entry'], msg: 'Value error, a placeholder refusal of the entry' }]);
  check('a model’s own refusal of a field is said in its own words', own === "Some fields are not valid: entry: a placeholder refusal of the entry.", own);
}

// ── the unit each change is sent in (src/lib/params.ts) ──

{
  const scope: ParameterSpec[] = [aSpec('x0', 'placeholder-unit-a', 'Start values'), aSpec('mu_max', 'placeholder-unit-b', 'Kinetics')];
  const shownOnly = scope.filter((s) => s.group === 'Start values');
  const typed = (key: string): Override => anOverride('a-scope', key, 1);
  const changes = [typed('x0'), typed('mu_max')];
  const units = (specs: ParameterSpec[]) => inputsOf(changes, specs).map((i) => `${i.name} ${i.quantity.unit}`).join(', ');
  // Each change is sent in the unit its own spec names, so the specs given are the whole scope's.
  check('a panel that shows part of its scope sends each change in the unit its scope’s every spec names', units(scope) === 'x0 placeholder-unit-a, mu_max placeholder-unit-b', units(scope));
  check('the shown specs alone would send a change typed elsewhere on the scope with no unit', units(shownOnly) === 'x0 placeholder-unit-a, mu_max ', units(shownOnly));
  const expanded = inputsOf([typed('split.Water')], [aSpec('split', 'placeholder-share', 'Separation')]);
  check('a key expanded per item is sent in its template’s unit', expanded[0]?.quantity.unit === 'placeholder-share', JSON.stringify(expanded));
  // A deposition's reading travels as the reading it is, its ref alongside its depositor and its time.
  const reading: Override = { ...typed('x0'), origin: 'measurement', ref: 'dep-1/de-1' };
  const [sentReading, sentTyped] = inputsOf([reading, typed('mu_max')], scope);
  check(
    'a reading is sent as a measurement naming its reading; a typed value is sent as a person’s assumption',
    sentReading?.quantity.origin?.kind === 'measurement' &&
      sentReading.quantity.origin.ref === 'dep-1/de-1' &&
      sentReading.quantity.origin.by === 'Ada' &&
      sentTyped?.quantity.origin?.kind === 'person-assumption' &&
      !('ref' in (sentTyped.quantity.origin ?? {})),
    JSON.stringify([sentReading, sentTyped]),
  );
  // The service serves a change as the page kept it, so a change saved before the page wrote its origin comes back
  // with none, and the generated type names an origin on every change.
  const keptBefore = { scope: 'a-scope', key: 'x0', value: 1, by: 'Ada', at: AT } as Override;
  const [sentKept] = inputsOf([keptBefore], scope);
  check('a change kept with no origin is sent as a person’s assumption, as the service reads it', sentKept?.quantity.origin?.kind === 'person-assumption', JSON.stringify(sentKept));
  // A reading Proforma's panel keeps holds the reading's own value and unit, which go as they are.
  const own: Override = { ...typed('x0'), value: 1000, unit: 'placeholder-unit-c', by: 'Grace', at: AT, origin: 'measurement', ref: 'dep-1/de-1' };
  const [sentOwn, sentBeside] = inputsOf([own, typed('mu_max')], scope);
  check(
    'a reading kept in its own unit goes in that value and unit, its ref, depositor and time beside it and no low or high; a person’s change beside it goes in its parameter’s unit',
    sentOwn?.quantity.value === 1000 &&
      sentOwn.quantity.unit === 'placeholder-unit-c' &&
      sentOwn.quantity.origin?.kind === 'measurement' &&
      sentOwn.quantity.origin.ref === 'dep-1/de-1' &&
      sentOwn.quantity.origin.by === 'Grace' &&
      sentOwn.quantity.origin.at === AT &&
      !('low' in sentOwn.quantity) &&
      !('high' in sentOwn.quantity) &&
      sentBeside?.quantity.unit === 'placeholder-unit-b',
    JSON.stringify([sentOwn, sentBeside]),
  );
}

// ── a typed line at the bench, read into a measure (src/engine/capture.ts) ──

{
  const measure = (id: string, label: string, unit: string) => ({ id, label, unit }) as Measure;
  const planned = [measure('titre', 'Ethanol titre', 'g/L'), measure('stir', 'Stir rate', 'rpm'), measure('diol', '2,3-Butanediol titre', 'g/L')];
  const read = (line: string) => {
    const m = matchToSchema(line, planned);
    return m ? `${m.measureId} ${m.value}` : hasDecimalComma(line, planned) ? 'unread' : 'observation';
  };
  const lines: [string, string][] = [
    ['titre came in at 7.4 g/L', 'titre 7.4'],
    ['titre came in at 7,4 g/L', 'unread'],
    ['titre came in at 0,74 g/L', 'unread'],
    ['titre came in at 0,740 g/L', 'unread'],
    ['wells 1,2,3 cloudy', 'observation'],
    ['sampled 30.12.2026', 'observation'],
    ['stir rate 1,200 rpm', 'stir 1200'],
    ['stir rate 1,234.5 rpm', 'stir 1234.5'],
    ['2,3-butanediol titre 5 g/L', 'diol 5'],
    ['foam, worse than usual', 'observation'],
  ];
  const got = lines.map(([line]) => read(line));
  check('the bench reads 1,200 as 1200, and leaves 7,4 and 0,74 as an observation', got.join('; ') === lines.map(([, want]) => want).join('; '), got.join('; '));
}

// ── the bench's readings, read as the service's lookup reads them (src/engine/readings.ts) ──

{
  const entry = (id: string, value: number, confirmed = false) =>
    ({ id, measureId: 'm-1', stepId: 'readings', at: '2026-11-03T09:00:00Z', value, unit: 'placeholder-unit', raw: `came in at ${value}`, confirmed });
  // "came in at 3", fixed to 2 at the bench: the correction appended, the 3 saved with its words.
  const first = entry('de-1', 3);
  const fixed = correctionOf(first, 'de-2', 2, '2026-11-03T11:30:00Z');
  const bench = aDeposition('dep-1', { entries: [first, fixed], sampleTimes: {} });
  check(
    'a correction keeps the time its reading was taken, says when it was typed, and stands confirmed',
    fixed.at === first.at && fixed.correctedAt === '2026-11-03T11:30:00Z' && fixed.confirmed && fixed.value === 2,
    JSON.stringify(fixed),
  );
  check(
    'after a correction, only the newest number waits to be read back, and the corrected one waits for nothing',
    correctedBy(bench, first) === 'de-2' && correctedBy(bench, fixed) === null && awaitingReadBack(bench).length === 0,
    JSON.stringify(awaitingReadBack(bench)),
  );
  // Then "came in at 5" and "came in at 7": only the 7 waits, the number the person said last.
  const later: Deposition = { ...bench, entries: [first, fixed, entry('de-3', 5), entry('de-4', 7)] };
  check(
    'of several numbers on one measure, the read-back box holds the newest alone',
    JSON.stringify(awaitingReadBack(later).map((e) => e.id)) === '["de-4"]',
    JSON.stringify(awaitingReadBack(later).map((e) => e.id)),
  );
  // A series: each reading at its own hour stands, and a later one at the same hour corrects it.
  const series: Deposition = {
    ...bench,
    entries: [entry('de-5', 1), entry('de-6', 2), entry('de-7', 1.5)],
    sampleTimes: { 'de-5': 1, 'de-6': 2, 'de-7': 1 },
  };
  check(
    'a reading in a series is its own, corrected by a later one at its hour alone',
    correctedBy(series, series.entries[0]) === 'de-7' && correctedBy(series, series.entries[1]) === null,
    JSON.stringify(series.entries.map((e) => [e.id, correctedBy(series, e)])),
  );
  check(
    'a basis source is a reading where it names one reading and when it was measured, and a series is no reading',
    isReading({ kind: 'deposition', id: 'dep-1/de-2', note: 'measured on 2026-11-03T09:00:00Z', by: 'Ada' }) &&
      !isReading({ kind: 'deposition', id: 'dep-1', note: 'the readings as the browser sent them', by: null }),
  );
}

// ── a train's changes, each named by its place (src/lib/pureos.ts) ──

{
  const train = { id: 'tr-1', units: [{ id: 'U1' }, { id: 'U2' }] } as unknown as TrainSpec;
  const typed = (place: string, key: string, trainId = 'tr-1'): Override => anOverride(unitScope(trainId, place), key, 1);
  const overrides = [typed('U2', 'b'), typed('inlet', 'a'), typed('U1', 'c'), typed('U1', 'a', 'tr-2')];
  const read = {
    [unitScope('tr-1', 'inlet')]: [aSpec('a', 'placeholder-unit-a')],
    [unitScope('tr-1', 'U2')]: [aSpec('b', 'placeholder-unit-b')],
  };
  const named = trainInputs(train, overrides, read).map((i) => `${i.name} ${i.quantity.unit}`).join(', ');
  check(
    'a train’s changes are named <place>.<key>, the inlet first and then each unit in order, each in its spec’s unit; a place whose specs are unread sends none yet, and another train’s change none',
    named === 'inlet.a placeholder-unit-a, U2.b placeholder-unit-b',
    named,
  );
  check('a train with nothing read sends nothing', trainInputs(train, overrides, {}).length === 0);
}

// ── a Proforma scenario's run, its changes sent as typed inputs (src/lib/proforma.ts) ──

{
  const typed = (key: string, value: number, low?: number): Override => anOverride('proforma:sc-1', key, value, low != null ? { low } : {});
  const changes = [typed('a', 1, 0.5), typed('b', 2)];
  const panel = { specs: [aSpec('a', 'placeholder-unit-a'), aSpec('b', 'placeholder-unit-b')] };
  const shelfOnly = aFlowsheet([aShelfInput('a', 'placeholder-unit-c')]);
  const ask = { scenarioId: 'sc-1', overrides: changes, by: 'Ada', host: null };
  const body = runBody({ ...ask, specs: runSpecs(panel, shelfOnly) }) as unknown as Record<string, unknown>;
  const sent = (body.inputs as { name: string; quantity: { unit: string; low?: number } }[]) ?? [];
  check(
    'a scenario’s run sends each change as a typed input in its panel spec’s unit, with its range, by the person asking, and neither older field',
    sent.map((i) => `${i.name} ${i.quantity.unit}`).join(', ') === 'a placeholder-unit-a, b placeholder-unit-b' &&
      sent[0]?.quantity.low === 0.5 && body.by === 'Ada' && !('overrides' in body) && !('assumptions' in body),
    JSON.stringify(body),
  );
  const early = (runBody({ ...ask, specs: runSpecs(null, shelfOnly) }).inputs ?? []).map((i) => `${i.name} ${i.quantity.unit}`).join(', ');
  check('before the panel answers, the shelf’s inputs name each unit, and a key they lack goes with none for the service to refuse', early === 'a placeholder-unit-c, b ', early);
  // Before the panel answers, the inputs as the service bound them name each unit, the shelf's a key they lack.
  const bound = { inputs: [{ key: 'a', unit: 'placeholder-unit-e' }, { key: 'b', unit: 'placeholder-unit-d' }] };
  const boundFirst = (runBody({ ...ask, specs: runSpecs(null, shelfOnly, bound) }).inputs ?? []).map((i) => `${i.name} ${i.quantity.unit}`).join(', ');
  check('before the panel answers, the inputs as bound name each unit, the shelf’s only a key they lack', boundFirst === 'a placeholder-unit-e, b placeholder-unit-d', boundFirst);
  const partly = (runBody({ ...ask, specs: runSpecs(null, shelfOnly, { inputs: [bound.inputs[1]] }) }).inputs ?? []).map((i) => `${i.name} ${i.quantity.unit}`).join(', ');
  check('a key the binding lacks takes the shelf’s unit', partly === 'a placeholder-unit-c, b placeholder-unit-d', partly);
  const neither = (runBody({ ...ask, specs: runSpecs(null, null, { inputs: [bound.inputs[1]] }) }).inputs ?? []).map((i) => `${i.name} ${i.quantity.unit}`).join(', ');
  check('with no shelf yet, the inputs as bound still name theirs', neither === 'a , b placeholder-unit-d', neither);
  // A composite's Finance value goes in the unit its panel names.
  const composite = { specs: [aSpec('a', 'placeholder-unit-a'), aSpec('fin', 'placeholder-unit-per-year')] };
  const fin = runBody({ ...ask, overrides: [typed('a', 1), typed('fin', 3)], specs: runSpecs(composite, shelfOnly, bound) });
  const finSent = (fin.inputs ?? []).map((i) => `${i.name} ${i.quantity.unit}`).join(', ');
  check('a composite’s Finance value goes in the unit its panel names', finSent === 'a placeholder-unit-a, fin placeholder-unit-per-year', finSent);
  // The ceiling check sends the yield's change as a typed input in its unit, and neither older field.
  const q = ceilingQuery({ scenarioId: 'sc-1', host: null, overrides: [typed('yield', 0.4)], specs: [{ key: 'yield', unit: 'placeholder-share' }] });
  const asked = JSON.parse(q.get('inputs') ?? '[]') as { name: string; quantity: { value: number; unit: string } }[];
  check(
    'the ceiling check sends the yield as a typed input in its unit, and neither older field',
    asked.length === 1 && asked[0].name === 'yield' && asked[0].quantity.unit === 'placeholder-share' && !q.has('overrides') && !q.has('assumptions'),
    q.toString(),
  );
  check('a ceiling check with no typed yield sends no inputs', !ceilingQuery({ scenarioId: 'sc-1', host: null }).has('inputs'));
  // A reading chosen on the panel goes in its own value and unit from the run and the ceiling check alike.
  const reading = anOverride('proforma:sc-1', 'yield', 0.5, { unit: 'placeholder-share-b', origin: 'measurement', ref: 'dep-1/de-1' });
  const ran = (runBody({ ...ask, overrides: [reading, typed('b', 2)], specs: runSpecs(panel, shelfOnly) }).inputs ?? []).map(
    (i) => `${i.name} ${i.quantity.value} ${i.quantity.unit} ${i.quantity.origin?.ref ?? ''}`.trim(),
  );
  check('a scenario’s run sends a reading in its own value and unit, with its ref', ran.join(', ') === 'yield 0.5 placeholder-share-b dep-1/de-1, b 2 placeholder-unit-b', ran.join(', '));
  const checked = JSON.parse(
    ceilingQuery({ scenarioId: 'sc-1', host: null, overrides: [reading], specs: [{ key: 'yield', unit: 'placeholder-share' }] }).get('inputs') ?? '[]',
  ) as { name: string; quantity: { value: number; unit: string; origin?: { ref?: string } } }[];
  check(
    'the ceiling check sends a yield set to a reading in the reading’s own value and unit',
    checked.length === 1 && checked[0].quantity.value === 0.5 && checked[0].quantity.unit === 'placeholder-share-b' && checked[0].quantity.origin?.ref === 'dep-1/de-1',
    JSON.stringify(checked),
  );
}

// ── the scenario page's binding with its overrides laid on (src/lib/proforma.ts `laidOn`) ──

{
  const input = (key: string, unit: string): ScenarioInput => ({
    key, label: key, unit, binding: 'waiting', value: null, low: null, high: null, sampling: null, source: null,
    recordIds: [], records: [], leftOutNoCarbon: 0, leftOutOtherCarbon: 0, flags: [],
  });
  const inputs = [input('a', 'placeholder-unit-a'), input('b', 'placeholder-unit-b'), input('c', 'placeholder-unit-c'), input('d', 'placeholder-unit-d')];
  const person = anOverride('proforma:sc-1', 'a', 2, { low: 1, note: 'a placeholder' });
  const inItsUnit = anOverride('proforma:sc-1', 'b', 3, { unit: 'placeholder-unit-b', origin: 'measurement', ref: 'dep-1/de-1', by: 'Grace' });
  const inAnother = anOverride('proforma:sc-1', 'c', 4, { unit: 'placeholder-unit-e', origin: 'measurement', ref: 'dep-1/de-2', by: 'Grace' });
  const [a, b, c, d] = laidOn(inputs, [person, inItsUnit, inAnother]);
  check(
    'a person’s value binds as their assumption with its interval',
    a.binding === 'assumption' && a.value === 2 && a.low === 1 && a.high === 2 && a.sampling === 'uniform' && a.source?.kind === 'assumption' && a.source.by === 'Ada' &&
      a.source.note === `typed on ${AT}: a placeholder`,
    JSON.stringify(a),
  );
  check(
    'a reading in the input’s unit binds as the reading it is: one value held fixed, its source the reading',
    b.binding === 'assumption' && b.value === 3 && b.low === 3 && b.high === 3 && b.sampling === 'fixed' && isReading(b.source) && b.source?.id === 'dep-1/de-1' && b.source.by === 'Grace',
    JSON.stringify(b),
  );
  check(
    'a reading in another unit binds as the reading with no value, which the service sets in the input’s unit',
    c.binding === 'assumption' && c.value === null && c.sampling === 'fixed' && isReading(c.source) && c.source?.id === 'dep-1/de-2',
    JSON.stringify(c),
  );
  check('an input no override names stands as the service bound it', d === inputs[3]);
  const asked = modellerQuestions([a, b, c, d], null, null).map((q) => q.key);
  check('the questions for a modeller ask of a person’s value and an input that waits, and of no reading', asked.join() === 'a,d', asked.join());
  check(
    'a Proforma assumption an older build reads holds a person’s value, and none for a reading',
    assumptionOfOverride(inItsUnit) === null && assumptionOfOverride(person)?.value === 2,
    JSON.stringify([assumptionOfOverride(inItsUnit), assumptionOfOverride(person)]),
  );
}

// ── a reading a panel row is set to, against the listing the service gave (alpha 2.2 E.debts; src/lib/params.ts) ──

{
  const set = anOverride('proforma:sc-1', 'yield', 0.5, { unit: 'placeholder-share-b', origin: 'measurement', ref: 'dep-1/de-1' });
  check('a reading the service’s listing names stands on the row', !readingLeftTheList(set, { readings: [{ ref: 'dep-1/de-1' }], problem: null }));
  check('a reading a listing that answered names nowhere has left it', readingLeftTheList(set, { readings: [{ ref: 'dep-1/de-2' }], problem: null }));
  check(
    'a listing the service could not give, or one still asked for, says nothing of the reading',
    !readingLeftTheList(set, { readings: [], problem: NOT_RESPONDING }) && !readingLeftTheList(set, { readings: null, problem: null }),
  );
  // A composite's Finance value set to a reading is credited to its depositor as a reading, a person's as theirs.
  const composite = { ...aFlowsheet([]), id: 'custom_train_v1' };
  const rows = readBackRows({ 'finance.a': 1, 'finance.b': 2 }, composite, [
    { name: 'finance.a', value: 1, unit: '', source: { kind: 'deposition', id: 'dep-1/de-1', by: 'Grace', note: null } },
    { name: 'finance.b', value: 2, unit: '', source: { kind: 'assumption', id: null, by: 'Ada', note: null } },
  ]);
  check(
    'a scenario page names the input a person changed after the run it shows, and none while they stand',
    [0.4, 0.5].map((value) => {
      const typed = { key: 'p', label: 'price', unit: 'USD/kg', binding: 'assumption', value, low: 0.4, high: value, recordIds: [] } as unknown as ScenarioInput;
      const basis = ['', ' low', ' high'].map((part) => ({ name: `p${part}`, value: 0.4, unit: 'USD/kg', source: { kind: 'assumption' as const, id: null, by: 'Ada', note: null } }));
      return changedSince([typed], [], basis).join();
    }).join('|') === '|price',
  );
  check(
    'a scenario page names an input whose record was corrected after the run',
    [0.4, 0.5].map((value) => {
      const bound = { key: 'p', label: 'price', unit: 'USD/kg', binding: 'records', value, recordIds: ['r-1'], records: [{ id: 'r-1', value }] } as unknown as ScenarioInput;
      return changedSince([bound], [], [{ name: 'p record', value: 0.4, unit: 'USD/kg', source: { kind: 'record' as const, id: 'r-1', by: null, note: null } }]).join();
    }).join('|') === '|price',
  );
  check(
    'a run’s read-back credits a reading a person chose to its depositor as a reading, and a person’s value to them',
    JSON.stringify(rows.map((r) => [r.key, r.origin, r.by, r.reading ?? false])) === '[["finance.a","person","Grace",true],["finance.b","person","Ada",false]]',
    JSON.stringify(rows),
  );
}

// ── a scenario card's counts, the reference runs a page reads (src/lib/proforma.ts) ──

{
  // A custom_train_v1 scenario's plant scale, bound from the vessel design it names, is counted by what binds it; an
  // input with a fit chosen is counted as a fit (the screens' review).
  const scenario = aScenario('sc-2', { modelId: 'custom_train_v1' });
  const fromArtifact = (id: string, note: string): BasisSource => ({ kind: 'artifact', id, note, by: null });
  const input = (key: string, binding: ScenarioInput['binding'], source: BasisSource | null): ScenarioInput => ({
    key, label: key, unit: '', binding, value: null, low: null, high: null, sampling: null, source,
    recordIds: [], records: [], leftOutNoCarbon: 0, leftOutOtherCarbon: 0, flags: [],
  });
  const info: ProformaScenarioInfo = {
    id: 'sc-2', name: 'S', product: '', flowsheet: 'custom_train_v1', host: null, hosts: [], waiting: [], leavesOut: [],
    priceBasis: '', refused: null,
    inputs: [
      input('plant_scale', 'artifact', fromArtifact('v'.repeat(16), 'the plant scale vessel design vvvv was designed at')),
      input('titre', 'artifact', fromArtifact('f'.repeat(16), 'a fit')),
      input('glucose_price', 'assumption', null),
    ],
  };
  const c = inputCounts(scenario, info, [], [], { titre: 'f'.repeat(16) });
  check(
    'a plant scale the vessel design binds is counted by what binds it, and a chosen fit as a fit',
    !!c && c.kept === 1 && c.keptBy.join() === 'the vessel design' && c.computed === 1 && c.assumed === 1,
    JSON.stringify(c),
  );
  const none = inputCounts(scenario, { ...info, inputs: [info.inputs[0]] }, [], [], {});
  check('with no fit chosen, no input is counted as a fit', !!none && none.computed === 0 && none.kept === 1, JSON.stringify(none));

  // A plant that takes configurations is run in its default, and its page finds that run on a reload.
  const run = (configuration: string | null, plant = 'placeholder-plant'): EngineRun => ({
    id: `run-${configuration}`, engine: 'biosteam', tool: 'library.run', toolVersion: '', plant, configuration, status: 'done',
    artifactId: 'a'.repeat(16), inputs: [], outputs: {}, provenance: null, refused: null, scenarioId: null, sff: null,
    sffRefused: null, versions: {}, diagnostics: [], by: 'Ada', at: AT, durationMs: null,
  });
  const runs = [run('S2'), run('S1'), run(null, 'other')];
  check('a plant’s reference run is its run in the default configuration', referenceRunOf('placeholder-plant', runs, 'S1')?.id === 'run-S1');
  check('and a plant that takes none is found with none', referenceRunOf('other', runs)?.id === 'run-null' && referenceRunOf('placeholder-plant', runs) === null);

  // A run saved from a retired reference entry names that entry.
  const art = (tool: string, flowsheet?: string): Artifact => ({
    id: `${tool}-${flowsheet ?? ''}`, tool, toolVersion: '', output: {}, outputHash: '', provenance: 'assumed', createdAt: AT,
    durationMs: 0, seed: null,
    inputs: flowsheet ? [{ name: 'flowsheet', value: flowsheet, unit: '', source: { kind: 'convention', id: null, note: null, by: null } }] : [],
  });
  const kept = [art('proforma.reference', 'corn_drygrind'), art('proforma_benchmark'), art('proforma.reference', 'cornstover_benchmark'), art('library.run')];
  check('a kept reference run names its retired entry, the benchmark the corn stover entry', retiredEntryOf(kept[0]) === 'corn_drygrind' && retiredEntryOf(kept[1]) === 'cornstover_benchmark' && retiredEntryOf(kept[3]) === null);
}

// ── the runbooks a page makes (src/store.ts) ───────────
// A runbook is the generated Runbook, served as kept: a draft's prediction may hold its kind, interval, artifact and
// records as null or leave them out, and a measure may leave its prediction out. lock.ts and runbook_lock.py read the
// two apart, so the page stores each as the service wrote it. Every runbook the page makes is one of the project's
// rows: adopted from a draft, or opened to revise a locked one.

{
  const S = () => useStore.getState();
  const aPrediction = (id: string, more: Partial<Prediction> = {}): Prediction => ({
    id, label: `A placeholder claim ${id}`, value: 1, unit: 'placeholder-unit', confidence: 'medium', basis: 'a placeholder basis', ...more,
  });
  const draft: RunbookDraft = {
    title: 'A placeholder draft',
    productId: '',
    strainId: '',
    predictions: [aPrediction('p1', { kind: null, interval: null, artifactId: null, recordIds: null }), aPrediction('p2')],
    measures: [
      { id: 'm1', label: 'A placeholder measure', unit: 'placeholder-unit', timepoint: 'harvest', predictionId: 'p1' },
      { id: 'm2', label: 'A placeholder context', unit: 'placeholder-unit', timepoint: 'harvest' },
    ],
  };
  const drafted = S().adoptRunbookDraft(draft);
  const adopted = S().runbooks.find((r) => r.id === drafted);
  check(
    'a draft’s predictions and measures enter the runbook as the service wrote them, each null and each field left out kept',
    JSON.stringify(adopted?.predictions) === JSON.stringify(draft.predictions) &&
      JSON.stringify(adopted?.measurementSchema) === JSON.stringify(draft.measures) &&
      adopted?.predictions?.[0].kind === null && !('kind' in (adopted?.predictions?.[1] ?? {})) &&
      !('predictionId' in (adopted?.measurementSchema?.[1] ?? {})),
    JSON.stringify(adopted?.predictions),
  );
  S().lockRunbook(drafted);
  const locked = S().runbooks.find((r) => r.id === drafted);
  check(
    'its lock is taken over the values as they arrived, and reads as intact',
    locked?.lockHash === runbookLockHash(draft.predictions, draft.measures) && locked !== undefined && lockIntact(locked) &&
      locked.lockHash !== runbookLockHash([aPrediction('p1'), aPrediction('p2')], draft.measures),
    String(locked?.lockHash),
  );
  const revised = S().supersedeRunbook(drafted);
  const sent = new Set(projectStateOf(S()).runbooks.map((r) => r.id));
  check(
    'a runbook adopted or revised on the page is among the rows the page sends, each under an id that holds across reloads',
    revised !== null && sent.has(drafted) && sent.has(revised) && /^rb-draft-[0-9a-z]+-\d+$/.test(drafted) && /^rb-[0-9a-z]+-\d+$/.test(revised),
    JSON.stringify([...sent]),
  );
  const revision = S().runbooks.find((r) => r.id === revised);
  check(
    'the revision keeps the locked runbook’s values as they were and is open to change; the original keeps its lock',
    JSON.stringify(revision?.predictions) === JSON.stringify(draft.predictions) && revision?.lockedAt === null &&
      S().runbooks.find((r) => r.id === drafted)?.lockHash === locked?.lockHash,
  );
  const [first] = draft.predictions;
  useStore.setState({ reviewer: 'Ada' });
  S().reviseRunbookPrediction(revised!, first.id, first.value + 1);
  const typed = S().runbooks.find((r) => r.id === revised)?.predictions?.[0];
  check(
    'a typed prediction names its person in place of the run',
    typed?.value === first.value + 1 && typed.basis === `Entered by Ada, in place of the value from ${first.basis}` && !typed.artifactId && !typed.recordIds && !typed.interval && typed.kind !== 'interval',
    JSON.stringify(typed),
  );
  useStore.setState({ reviewer: 'Grace' });
  S().reviseRunbookPrediction(revised!, first.id, first.value + 2);
  const again = S().runbooks.find((r) => r.id === revised)?.predictions?.[0];
  check('the last person to type a prediction is the one it names', again?.basis === `Entered by Grace, in place of the value from ${first.basis}`, again?.basis);
  useStore.setState({ reviewer: '' });
  check('a prediction typed with no name set is not saved', !S().reviseRunbookPrediction(revised!, first.id, first.value) && S().runbooks.find((r) => r.id === revised)?.predictions?.[0].value === first.value + 2);
  useStore.setState({ runbooks: [], adoptedRunbookIds: [], reviewer: '' });
}

// ── where a runbook stands (src/lib/studies.ts `runbookStatusOf`; RunbookDetail, Runbooks) ──
// A runbook a study or Postdoc makes keeps `draft` in its row, and the bench moves it on: an open deposition puts it at
// the bench, a closed one has it to compare, and a recorded outcome compares it. The runbook's page heads with where it
// stands, and the board files it in that column.

{
  const S = () => useStore.getState();
  const was = { depositions: S().depositions, measuredEvidence: S().measuredEvidence, depositedBy: S().depositedBy, reviewer: S().reviewer };
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { default: RunbookDetail } = await import('../src/screens/RunbookDetail');
  const { default: Runbooks } = await import('../src/screens/Runbooks');
  const studies = await import('../src/lib/studies');
  const derives = typeof studies.runbookStatusOf === 'function';
  S().setReviewerName('Ada');
  const id = S().adoptRunbookDraft({
    title: 'A placeholder study runbook',
    productId: '',
    strainId: '',
    predictions: [{ id: 'p1', label: 'A placeholder claim', value: 1, unit: 'placeholder-unit', confidence: 'low', basis: 'a placeholder basis' }],
    measures: [{ id: 'm1', label: 'A placeholder claim', unit: 'placeholder-unit', timepoint: 'harvest', predictionId: 'p1' }],
  });
  // A render in Node reads the store's first state (zustand's server snapshot), so each render lays the store's
  // present state over that first one and puts it back after.
  const rendered = (el: Parameters<typeof renderToStaticMarkup>[0]) => {
    const first = useStore.getInitialState();
    const kept = { ...first };
    Object.assign(first, S());
    try {
      return renderToStaticMarkup(el);
    } finally {
      Object.assign(first, kept);
    }
  };
  const page = () => rendered(createElement(RunbookDetail, { runbookId: id }));
  // The header's status chip, the page's first chip that has an icon alongside its words.
  const heading = (html: string) =>
    (html.match(/class="chip inline-flex items-center gap-1\.5"[^>]*>([\s\S]*?)<\/span>/)?.[1] ?? '').replace(/<[^>]+>/g, '');
  // The board's tabs read the address, so its render is on an address of the board's own.
  const columns = () => {
    const g = globalThis as { window?: unknown };
    g.window = { location: { hash: '#/runbooks' } };
    try {
      return [...rendered(createElement(Runbooks)).matchAll(/id="col-([a-z_]+)"/g)].map((m) => m[1]).join();
    } finally {
      delete g.window;
    }
  };
  const seen: string[] = [];
  const look = () => seen.push(`${heading(page())} in ${columns()}`);
  look();
  S().lockRunbook(id);
  const drawn = page();
  look();
  const started = S().openDeposition(id, null, 1);
  look();
  if (started) S().closeDeposition(started.depositionId);
  const held = page();
  look();
  if (started) S().reconcileDeposition(started.depositionId, 'confirmed', 'a placeholder note');
  const reconciled = page();
  look();
  check(
    'a runbook leaves Draft as the bench takes it: At the bench, To compare, then Compared, on its page and on the board',
    JSON.stringify(seen) ===
      JSON.stringify(['Draft in draft', 'Draft in draft', 'At the bench in running', 'To compare in needs_review', 'Compared in complete']),
    JSON.stringify(seen),
  );
  check(
    'a closed deposition’s page panel sends the person to compare it',
    started !== null && held.includes(`/runbooks/depositions/${started.depositionId}`) && held.includes('Compare results'),
  );
  check(
    'once compared the page says the outcome a person recorded, and no longer that no bench run exists',
    reconciled.includes('Outcome of the bench run: confirmed') && drawn.includes('no bench run yet') && !reconciled.includes('no bench run yet'),
  );
  const at = (state: Deposition['state'], reconciliation: Deposition['reconciliation'] = null) => aDeposition(`dep-${state}`, { runbookId: 'rb-s', state, reconciliation });
  const recorded = { at: AT, outcome: 'refuted' as const, deltas: [], note: '' };
  const lockedRow: Pick<Runbook, 'id' | 'status' | 'lockedAt'> = { id: 'rb-s', status: 'draft', lockedAt: AT };
  const read = (r: Pick<Runbook, 'id' | 'status' | 'lockedAt'>, ds: Deposition[]): string =>
    derives ? studies.runbookStatusOf(r, ds) : 'src/lib/studies.ts exports no runbookStatusOf';
  const got = JSON.stringify([
    read(lockedRow, [at('running'), at('closed')]),
    read(lockedRow, [at('staged'), { ...at('closed', recorded), id: 'dep-r' }]),
    read({ ...lockedRow, lockedAt: null }, [at('running')]),
    read({ ...lockedRow, status: 'awaiting_budget' }, [at('closed', recorded)]),
    read(lockedRow, [{ ...at('closed', recorded), runbookId: 'rb-other' }]),
  ]);
  check(
    'a closed deposition waiting for its reconciliation outranks an open one, an open one beside a reconciled one still runs, an unlocked row stays a draft, the bench decides whatever status the row holds, and another runbook’s deposition moves nothing',
    got === JSON.stringify(['needs_review', 'running', 'draft', 'complete', 'draft']),
    got,
  );
  useStore.setState({ runbooks: [], adoptedRunbookIds: [], ...was });
}

// ── Next in the review queue (src/store.ts `advanceReview`, `undoReview`) ──

{
  const S = () => useStore.getState();
  useStore.setState({ reviewQueue: ['r-first', 'r-second'], reviewIndex: 0, undoStack: [] });
  const decided = S().decisionAt;
  S().advanceReview(1);
  const moved = S().reviewIndex === 1 && S().decisionAt === decided;
  S().undoReview();
  check('Next moves on with no decision, and undo returns to that record', moved && S().reviewIndex === 0 && S().undoStack.length === 0);
  S().advanceReview(1);
  useStore.setState({ reviewQueue: ['r-second', 'r-first'], reviewIndex: 0 });
  S().undoReview();
  check('undo finds its record where the queue holds it now', S().reviewIndex === 1);
  useStore.setState({ reviewQueue: [], reviewIndex: 0, undoStack: [] });
}

// ── a run's grid with a dimension of one value (src/engine/interp.ts) ──

{
  // Two dimensions held at one value each and one swept over three: the base point reads the grid's own number.
  const grid = {
    dims: [
      { key: 'held-a', values: [45] },
      { key: 'held-b', values: [0.45] },
      { key: 'swept', values: [0.3, 0.4, 0.5] },
    ],
    data: [1.0, 1.5, 2.0],
  };
  const base = interpolate(grid, { 'held-a': 45, 'held-b': 0.45, swept: 0.4 });
  const between = interpolate(grid, { 'held-a': 45, 'held-b': 0.45, swept: 0.45 });
  check('a grid holding a dimension at one value reads its own number at the base point', base === 1.5, String(base));
  check('and interpolates along the dimension it sweeps', Math.abs(between - 1.75) < 1e-12, String(between));
  check('a point off a held dimension is held to its one value', interpolate(grid, { 'held-a': 50, 'held-b': 0.45, swept: 0.3 }) === 1.0);
}

// ── a catalogue entry as the catalogues screen's form keeps it (alpha 2.2 E.gate) ──

{
  // A lesson taken in from a file with its body (ADR-018), every word and number a placeholder.
  const lesson: CatalogueEntry = {
    kind: 'lesson',
    id: 'placeholder-lesson',
    name: 'A placeholder lesson',
    skills: ['placeholder-skill'],
    minutes: 5,
    blocks: [{ kind: 'prose', md: 'A placeholder paragraph.' }, { kind: 'embed', embed: 'mini-queue', arg: null }],
    checkpoint: [{ id: 'q1', prompt: 'A placeholder choice?', kind: 'mc', options: ['One', 'Two'], answerIndex: 1, explanation: '' }],
    by: 'Placeholder Keeper',
    at: '2026-11-01T00:00:00+00:00',
    agent: 'person',
    via: null,
  };
  const sent = edited(lesson, { name: 'A placeholder lesson, renamed', skills: [] });
  check(
    'a lesson edited on the catalogues form sends its minutes, its blocks and its checkpoint as it holds them',
    sent.minutes === 5 && JSON.stringify(sent.blocks) === JSON.stringify(lesson.blocks) && JSON.stringify(sent.checkpoint) === JSON.stringify(lesson.checkpoint),
    JSON.stringify(sent),
  );
  check('with the fields the form holds laid over them', sent.name === 'A placeholder lesson, renamed' && (sent.skills ?? []).length === 0 && sent.kind === 'lesson');
  check('and leaves its keeper, lane, door and time for the service to write', sent.by === '' && sent.at === '' && sent.agent === null && sent.via === null);
  check(
    "a lesson's body is said in words, and one with none says so",
    bodyWords(lesson) === '5 min, 2 blocks, 1 checkpoint question' && bodyWords({ minutes: null, blocks: [], checkpoint: [] }) === 'no content yet',
    bodyWords(lesson),
  );
}

// ── where the screens say a project's rows are kept (ADR-014) ──
// The service stores every row a project has, for every page that opens the project: its conversations, depositions,
// runbooks and their locks, scenarios, trains, overrides and fits, its ledger, records and decisions, catalogues and
// protocols. This browser stores its preferences and the writes the service has not yet acknowledged
// (src/lib/durable.ts). The words a person reads say so: a sentence that keeps something in this browser names a
// write that waits for the service or a preference, a browser owns no row, and a session has what it loaded and what
// lives on only the page (a run at the bench, an export, a proposal, an undo). A sentence here is a string or a
// template, a JSX attribute's words, or one JSX element's text with the strings of its expressions; the words of
// comments are the code's own.

{
  const SRC = join(import.meta.dirname, '..', 'src');
  /** Every source file under `dir` with words a person may read; the generated types hold the service's own. */
  const sourcesUnder = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
      const path = join(dir, d.name);
      if (d.isDirectory()) return sourcesUnder(path);
      return /\.tsx?$/.test(d.name) && !d.name.endsWith('.gen.ts') ? [path] : [];
    });
  const ENTITIES: Record<string, string> = {
    rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', mdash: '—', ndash: '–', amp: '&', nbsp: ' ', hellip: '…', middot: '·', rarr: '→', larr: '←', times: '×',
  };
  const plain = (text: string) =>
    text
      .replace(/&(#\d+|[a-z]+);/g, (whole, name: string) => (name.startsWith('#') ? String.fromCharCode(Number(name.slice(1))) : (ENTITIES[name] ?? whole)))
      .replace(/\s+/g, ' ')
      .trim();
  /** The sentences a file shows, each with its line and the test id of the element that draws it. */
  const sentencesOf = (path: string): { line: number; text: string; testid: string | null }[] => {
    const file = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true, path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const joined = new Map<ts.Node, string[]>();
    // A string joins the JSX attribute or element that shows it, or else the strings it is joined or chosen with.
    const sentenceOf = (node: ts.Node): ts.Node => {
      let words: ts.Node = node;
      let joining = true;
      for (let at = node.parent; at && !ts.isSourceFile(at); at = at.parent) {
        if (ts.isJsxAttribute(at) || ts.isJsxElement(at) || ts.isJsxFragment(at)) return at;
        const joins =
          ts.isTemplateExpression(at) || ts.isTemplateSpan(at) || ts.isConditionalExpression(at) || ts.isParenthesizedExpression(at) ||
          (ts.isBinaryExpression(at) && at.operatorToken.kind === ts.SyntaxKind.PlusToken);
        if (joining && joins) words = at;
        else joining = false;
      }
      return words;
    };
    const visit = (node: ts.Node) => {
      const text =
        ts.isJsxText(node) || ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node) ||
        ts.isTemplateMiddle(node) || ts.isTemplateTail(node)
          ? node.text
          : null;
      if (text && text.trim()) {
        const at = sentenceOf(node);
        joined.set(at, [...(joined.get(at) ?? []), text]);
      }
      ts.forEachChild(node, visit);
    };
    visit(file);
    const testidOf = (node: ts.Node): string | null => {
      const opening = ts.isJsxElement(node) ? node.openingElement : null;
      const id = opening?.attributes.properties.find((p) => ts.isJsxAttribute(p) && p.name.getText(file) === 'data-testid');
      return id && ts.isJsxAttribute(id) && id.initializer && ts.isStringLiteral(id.initializer) ? id.initializer.text : null;
    };
    return [...joined].map(([node, parts]) => ({
      line: file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1,
      text: plain(parts.join(' ')),
      testid: testidOf(node),
    }));
  };

  /** A sentence that keeps something in this browser, or has this browser have it. */
  const KEPT_IN_THIS_BROWSER =
    /\b(?:kept|keeps|held|holds|stored|stores|saved|saves|lives|waits)\b[^.;]{0,40}\bin (?:this|the) browser\b|\bthis browser (?:keeps|holds|stores|saves|kept|held|stored|saved)\b|\bthe store (?:keeps|holds)\b/i;
  /** What this browser keeps (ADR-014): a write the service has not yet acknowledged, or a preference (the reviewer's name, the person it acts as). */
  const WAITS_OR_PREFERS =
    /\buntil\b|\bnot yet\b|\bhas not\b|\bhad not\b|\bis away\b|\bwas away\b|\bstopped answering\b|\bstopped responding\b|\bis down\b|\bsent later\b|\bsending\b|\bare not in the project\b|\bsent when\b|\bbeing sent\b|\bsent only with\b|\bwould refuse\b|\bpreferences\b|\b(?:the|your|reviewer['’]s) name\b|\bacts as\b/i;
  /** A row as one browser's own, or as made in another: a project's rows are the project's on every page. */
  const A_BROWSERS_OWN = /\bof (?:this|that|another|each) browser\b|\b(?:in|from|by) (?:another|other|a different) browser\b|\banother browser['’]s\b/i;
  /** A session holding what the service keeps. */
  const KEPT_IN_THIS_SESSION =
    /\b(?:records?|extract(?:ed|ions?)|decisions?|decided|corrected|gold(?: set| annotations?)?|versions?|conversations?|trains?|ledger|depositions?|scenarios?|protocols?|lessons?)\b[^.;]*\b(?:in|of|from) this session\b|\bthis session['’]s (?:records?|extractions?|decisions?|gold set|ledger|conversations?|trains?|scenarios?|protocols?|versions?)\b/i;
  /** What a session holds of them: what it loaded. */
  const LOADED = /\bloaded\b/i;

  /**
   * A browser shown where a person's name stands: a row's maker drawn as `x || 'this browser'` (or `??`) on a screen.
   * The service's own word for a row saved with no reviewer name set (project_state.UNNAMED, src/store.ts
   * `decidedBy`) is a value it reads, and a screen names such a row's maker as nobody named.
   */
  const browserNamed = (path: string): number[] => {
    const file = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true, path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const lines: number[] = [];
    const shown = (node: ts.Node): boolean => {
      for (let at = node.parent; at && !ts.isSourceFile(at); at = at.parent) {
        if (ts.isJsxExpression(at) || ts.isTemplateSpan(at)) return true;
        if (ts.isFunctionLike(at)) return false;
      }
      return false;
    };
    const visit = (node: ts.Node) => {
      const p = node.parent;
      if (
        (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) &&
        /^this browser$/i.test(node.text.trim()) &&
        p && ts.isBinaryExpression(p) && p.right === node &&
        (p.operatorToken.kind === ts.SyntaxKind.BarBarToken || p.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken) &&
        shown(node)
      )
        lines.push(file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1);
      ts.forEachChild(node, visit);
    };
    visit(file);
    return lines;
  };

  const misplaced: string[] = [];
  let read = 0;
  for (const path of sourcesUnder(SRC)) {
    for (const { line, text } of sentencesOf(path)) {
      read++;
      const where = `${relative(join(SRC, '..'), path)}:${line}`;
      if (A_BROWSERS_OWN.test(text)) misplaced.push(`${where} gives a browser a row the project keeps: “${text}”`);
      else if (KEPT_IN_THIS_BROWSER.test(text) && !WAITS_OR_PREFERS.test(text)) misplaced.push(`${where} keeps in this browser what the service keeps: “${text}”`);
      else if (KEPT_IN_THIS_SESSION.test(text) && !LOADED.test(text)) misplaced.push(`${where} keeps in this session what the service keeps: “${text}”`);
    }
    for (const line of browserNamed(path)) misplaced.push(`${relative(join(SRC, '..'), path)}:${line} names this browser where a person’s name stands`);
  }
  check(
    'the words on every screen put a project’s rows with the service, and in this browser its preferences and the writes that wait for the service',
    misplaced.length === 0,
    misplaced.length ? misplaced.map((m) => `\n    ${m}`).join('') : `${read} sentences read`,
  );
  const none = sentencesOf(join(SRC, 'screens', 'Postdoc.tsx')).find((s) => s.testid === 'live-conversations-none');
  check(
    'Postdoc’s empty list says the service keeps each conversation with the project, for every page that opens it',
    !!none && /\bConversations are saved with the project\b/.test(none.text),
    none?.text ?? 'no live-conversations-none words in src/screens/Postdoc.tsx',
  );
}

// H.0, the sweep on the final tree: what a person reads where an address,
// a time, a document or a number stood raw.
{
  // Every link inside a project stores the project in its address (router.tsx `href`): a link written as a bare hash
  // drops it. The map's own `#/`, and a link naming a project's address (`#/p/<id>`), are the plain ones.
  const SRC = join(import.meta.dirname, '..', 'src');
  const sourcesUnder = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
      const path = join(dir, d.name);
      if (d.isDirectory()) return sourcesUnder(path);
      return /\.tsx?$/.test(d.name) && !d.name.endsWith('.gen.ts') ? [path] : [];
    });
  const bare: string[] = [];
  for (const path of sourcesUnder(SRC)) {
    const text = readFileSync(path, 'utf8');
    text.split('\n').forEach((line, i) => {
      if (/href=\{`#\$\{|href=\{`#\/(?!p\/)|href="#\/[^"]/.test(line)) bare.push(`${relative(join(SRC, '..'), path)}:${i + 1}`);
    });
  }
  check('every link inside a project goes through the router, so the address keeps the project', bare.length === 0, bare.map((b) => `\n    ${b}`).join(''));
  check(
    'an ISO time in a basis note reads as the page writes a time, the day and the minute in UTC',
    stampsIn('estimated on 2026-11-08T03:23:03.514708Z: a value') === 'estimated on 2026-11-08 03:23 UTC: a value' &&
      stampsIn('no time here') === 'no time here',
    stampsIn('estimated on 2026-11-08T03:23:03.514708Z: a value'),
  );
  const paper = { id: '2fc3d2a2a57446a6b9f1090a2a236bc6', title: 'A placeholder title', authors: ['Doe, Jane', 'Roe, Rick', 'Poe, Paul'], year: 2014 };
  check(
    'a document is named by its first author and year, and a long id by its last characters',
    shortCite(paper) === 'Doe et al. 2014' && shortCite({ ...paper, authors: [] }) === 'A placeholder title 2014' && idTail(paper.id) === '…2a236bc6',
    `${shortCite(paper)} · ${idTail(paper.id)}`,
  );
  check('a power of ten is written in superscript, never with a caret', fmt(88467389.96) === '8.85×10⁷' && fmt(6.88e-6) === '6.88×10⁻⁶', `${fmt(88467389.96)} · ${fmt(6.88e-6)}`);
}

// The names a screen reads, held to the Directory, the service and the build's own words.
{
  // A note the service keeps whole in a basis (its id hashes the words) reads on a screen with the build's decision
  // tags dropped: a decision, a build document, a rule's constant. A parenthesis of plain words stays.
  const said = [
    plainNote('No death or decay term: zero when absent, said so (D5).'),
    plainNote('Until the sugar runs out (Appendix 2 §A): the first hour (kinetics.RUN_OUT_SHARE). A run stops.'),
    plainNote('Absent: anaerobic. A record of biomass_yield_oxygen (OF-BLD-020 §3.2 added the field) binds it.'),
    plainNote('D8: the medium belongs to the experimenter (STRAIN_FREE).'),
    plainNote('Off when absent, said so, never Ki = 0 (D5 as built, 4). Left out (CARBON_RULE).'),
  ];
  check(
    'a kept note reads on a screen with its decision tags, build documents and constants dropped, each record field by its name, its plain parentheses kept',
    said.join(' | ') ===
      'No death or decay term: zero when absent. | Until the sugar runs out: the first hour. A run stops. | ' +
        'Absent: anaerobic. A record of biomass yield on oxygen binds it. | the medium belongs to the experimenter. | ' +
        'Off when absent, never Ki = 0. Left out.' &&
      plainNote("waits for a source: a fit a person chooses, a record of growth_rate_mu through the aggregate gate, a kept simulation, a named person's assumption. No record of growth_rate_mu on glucose binds") ===
        'Needs a value from a fit you choose, a record of specific growth rate, a saved simulation or your assumption. No matching record of specific growth rate on glucose was found' &&
      plainNote("waits for a source: a named person's assumption, a model's estimate or a reading deposited at the bench") ===
        "Needs a value from your assumption, a model's estimate or a bench measurement" &&
      plainNote("simulation 0123456789abcdef's own harvest hour; S0 of logistic_v0 kinetic fit 0123456789abcdef") === "a saved simulation's own harvest hour; S0 of a saved fit" &&
      plainNote('the Haldane term (Haldane) and 2026-11-08T03:23:03Z') === 'the Haldane term (Haldane) and 2026-11-08 03:23 UTC',
    said.join(' | '),
  );

  // A link back to a tool names it by the tool's own label (the reader's crumb said "Library" for BioRepo).
  const SRC = join(import.meta.dirname, '..', 'src');
  const filesUnder = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
      const path = join(dir, d.name);
      if (d.isDirectory()) return filesUnder(path);
      return /\.tsx$/.test(d.name) ? [path] : [];
    });
  const surfaces = [...TOOLS, ...VIEWS, ...HELD];
  const relabelled = surfaces.filter((p, i) => surfaces.some((q, j) => j < i && q.label === p.label));
  check('each surface has a label of its own', relabelled.length === 0, relabelled.map((p) => p.label).join(', '));
  // A view may open at its own card's address: the card opens on it.
  const cards = new Set<object>(TOOLS);
  const onItsCard = new Set<object>(VIEWS.filter((v) => v.to === v.in));
  const readdressed = surfaces.filter((p, i) => surfaces.some((q, j) => j < i && q.to === p.to && !(onItsCard.has(p) && cards.has(q))));
  check('each surface has its own address, card views aside', readdressed.length === 0, readdressed.map((p) => p.to).join(', '));
  const uncarded = [...VIEWS, ...HELD].filter((p) => !TOOLS.some((t) => t.to === p.in));
  check('each view and planned surface names a card', uncarded.length === 0, uncarded.map((p) => `${p.label}: ${p.in}`).join(', '));
  const nowhere = HELD.flatMap((p) => p.now).filter((to) => !/^\/settings(\/|$)/.test(to) && ![...TOOLS, ...VIEWS].some((x) => x.to === to));
  check('each use-now address opens a card, view or Settings', nowhere.length === 0, nowhere.join(', '));
  const elsewhere = HELD.filter((p) => redirectFor(p.to) || !p.to.startsWith('/planned/'));
  check('a planned surface keeps an address under /planned', elsewhere.length === 0, elsewhere.map((p) => p.to).join(', '));
  const numbered = HELD.filter((p) => /\d/.test([p.does, ...p.needs].join(' ')));
  check('a planned surface states no number', numbered.length === 0, numbered.map((p) => p.label).join(', '));
  const listing = ['/', '/proforma/runs/x', '/proforma/scenario/x', '/primer/x'].map((path) => cardOf(path)?.label).join();
  check('four paths give Map, All runs, Proforma and Guild', listing === 'Map,All runs,Proforma,Guild', listing);
  const labelOf = new Map(TOOLS.map((r) => [r.to, r.label]));
  const misnamed: string[] = [];
  const backFromTab: string[] = [];
  for (const path of filesUnder(SRC)) {
    const text = readFileSync(path, 'utf8');
    for (const m of text.matchAll(/<a href=\{href\('(\/[a-z-]+)'\)\}[^>]*>\s*<ArrowLeft[^>]*\/>\s*([^<{]+?)\s*<\/a>/g)) {
      const label = labelOf.get(m[1]);
      if (label && m[2] !== label) misnamed.push(`${relative(SRC, path)}: ${m[2]} for ${label}`);
    }
    // A tab of a destination sits alongside its siblings; its header sends nobody back elsewhere.
    if (text.includes('<OwnerTabs') && /actions=\{<LinkButton[^>]*>Back to /.test(text)) backFromTab.push(relative(SRC, path));
  }
  check('a link back to a tool names it as the Directory does', misnamed.length === 0, misnamed.join('; '));
  check("a destination's tab carries no link back to another destination in its header", backFromTab.length === 0, backFromTab.join(', '));
}

// The reader's link to a record (src/screens/PaperReader.tsx): the page moves once, to the record's words, and the
// rail's row comes into view inside the rail's own list. The link scrolled the text to the span and then the row into
// view, and the row's scroll moved the page too: alongside the sticky rail it stopped the text's scroll at the paper's
// top, and where the rail sits beneath the text it carried the page down to the rail.
{
  const READER = join(import.meta.dirname, '..', 'src', 'screens', 'PaperReader.tsx');
  const file = ts.createSourceFile(READER, readFileSync(READER, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const twice: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isFunctionLike(node)) {
      let calls = 0;
      const count = (n: ts.Node) => {
        if (ts.isFunctionLike(n)) return;
        if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === 'scrollIntoView') calls++;
        ts.forEachChild(n, count);
      };
      ts.forEachChild(node, count);
      if (calls > 1) twice.push(`src/screens/PaperReader.tsx:${file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  check('a function in the reader scrolls the page once: none calls scrollIntoView twice', twice.length === 0, twice.join(', '));

  const { revealInList } = await import('../src/screens/PaperReader');
  const listAt = (top: number, bottom: number, scrollTop: number) => ({ scrollTop, getBoundingClientRect: () => ({ top, bottom }) });
  const rowAt = (top: number, bottom: number) => ({ getBoundingClientRect: () => ({ top, bottom }) });
  const below = listAt(100, 400, 50);
  const above = listAt(100, 400, 200);
  const inside = listAt(100, 400, 70);
  const shown = typeof revealInList === 'function';
  if (shown) {
    revealInList(below, rowAt(420, 460));
    revealInList(above, rowAt(60, 90));
    revealInList(inside, rowAt(150, 190));
    revealInList(null, rowAt(0, 10));
    revealInList(inside, undefined);
  }
  check(
    "a rail row comes into view inside the rail's own list the nearest way, and a row in view moves nothing",
    shown && below.scrollTop === 110 && above.scrollTop === 160 && inside.scrollTop === 70,
    shown ? `${below.scrollTop} · ${above.scrollTop} · ${inside.scrollTop}` : 'src/screens/PaperReader.tsx exports no revealInList',
  );
}

// A corrected record on the review card and in the Intake table (src/lib/review.ts `publishedOf`; src/store.ts
// `applyDecision`, `editRecord`). The card labelled "As published" and Intake's "Value (as published)" column showed
// the correction, and after a reload the trail read that nothing had happened beyond the extraction; an edit with no
// reviewer name was kept, and sent later under the name set by then.
{
  const real = globalThis.fetch;
  const asked: string[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    asked.push(`${init?.method ?? 'GET'} ${url}`);
    return new Response(typeof init?.body === 'string' ? init.body : '{}', { status: 200 });
  }) as typeof fetch;
  const id = 'rec-mesp';
  const mine = () => useStore.getState().records.find((r) => r.id === id);
  try {
    const candidate: Candidate = {
      ...aCandidate(id, 'ethanol_mesp'), paperId: 'P-held', value: 2.32, unit: 'USD gal⁻¹', si: { value: 2.32, unit: 'USD gal⁻¹' },
    };
    // The service's decision as POST /api/biorepo/decisions keeps it and the overlay serves it, its quantity carrying
    // the fields the service adds.
    const corrected: ReviewDecision = {
      recordId: id, status: 'unverified', provenance: 'unverified', reviewer: 'Ada', at: '2026-11-20T10:00:00Z',
      corrected: { value: 2.5, unit: 'USD gal⁻¹', basis: null, high: null, low: null, origin: null },
      gold: null, rejectReason: null, quote: null, sectionId: null,
    };
    const held: Overlay['papers'][string] = {
      authors: [], doi: null, extraction: null, fetchedAt: null, ingest: '', journal: null, licenceClass: null, license: null,
      pmcid: null, reason: null, sections: [], source: 'upload', textSource: 'full-text', title: null, url: null, year: null,
    };
    const overlay: Overlay = { papers: { 'P-held': held }, records: { [id]: corrected }, candidates: [candidate], runs: [] };
    const fresh = {
      projectId: 'p', records: [], overlay: null, decisionAt: {}, durableReview: null,
      reviewQueue: [], reviewIndex: 0, undoStack: [], toasts: [], notices: [],
    };
    useStore.setState(fresh);
    useStore.getState().applyOverlay(overlay);
    const loaded = mine();
    const paper = loaded && publishedOf(loaded);
    check(
      'a corrected record loaded from the service reads as published the paper’s value, and carries the correction beside it',
      !!loaded && paper?.value === 2.32 && paper.unit === 'USD gal⁻¹' && paper.si?.value === 2.32 &&
        loaded.corrected?.value === 2.5 && loaded.value === 2.5,
      JSON.stringify(loaded && { published: paper, value: loaded.value, corrected: loaded.corrected }),
    );
    const edit = loaded?.audit.find((a) => a.action === 'edited value');
    check(
      'a reload rebuilds the trail from the service’s decision: who corrected, when, from the paper’s value to the correction',
      loaded?.audit.length === 1 && edit?.who === 'Ada' && edit.from === '2.32 USD gal⁻¹' && edit.to === '2.5 USD gal⁻¹' &&
        /^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(edit.at),
      JSON.stringify(loaded?.audit),
    );
    useStore.getState().applyOverlay(overlay);
    check('the same decision loaded again adds nothing to the trail', mine()?.audit.length === 1, JSON.stringify(mine()?.audit));
    const accepted: ReviewDecision = { ...corrected, status: 'verified', provenance: 'verified', reviewer: 'Ben', at: '2026-11-21T10:00:00Z' };
    useStore.getState().applyOverlay({ ...overlay, records: { [id]: accepted } });
    const trail = (mine()?.audit ?? []).map((a) => `${a.who} ${a.action}`).join('; ');
    check('a later decision on the record adds its own line, signed by its reviewer', trail === 'Ada edited value; Ben verified', trail);

    // The screens read the paper's value where they say "as published".
    const parse = (path: string) => ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const reads = (node: ts.Node): string[] => {
      const out: string[] = [];
      const visit = (n: ts.Node) => {
        if (ts.isPropertyAccessExpression(n)) out.push(n.getText());
        ts.forEachChild(n, visit);
      };
      visit(node);
      return out;
    };
    const find = (root: ts.Node, test: (n: ts.Node) => boolean): ts.Node[] => {
      const out: ts.Node[] = [];
      const visit = (n: ts.Node) => {
        if (test(n)) out.push(n);
        ts.forEachChild(n, visit);
      };
      visit(root);
      return out;
    };
    const guild = parse(join(import.meta.dirname, '..', 'src', 'screens', 'Guild.tsx'));
    const card = find(guild, (n) => ts.isJsxElement(n) && n.children.some((c) => ts.isJsxText(c) && c.text.trim() === 'As published'))[0]?.parent;
    const cardReads = card ? reads(card) : [];
    const logLine = find(guild, (n) => ts.isTemplateExpression(n) && n.head.text.trim().startsWith('as published:'))[0];
    const logReads = logLine ? reads(logLine) : [];
    check(
      'Guild’s “As published” card and its session log read the paper’s value (publishedOf), the record’s own value nowhere',
      cardReads.includes('published.value') && !cardReads.some((x) => /^record\.(value|unit)$/.test(x)) &&
        logReads.includes('published.value') && !logReads.some((x) => /^r\.(value|unit)$/.test(x)),
      JSON.stringify({ card: cardReads, log: logReads }),
    );
    const intake = parse(join(import.meta.dirname, '..', 'src', 'screens', 'Intake.tsx'));
    const column = find(intake, (n) =>
      ts.isObjectLiteralExpression(n) &&
      n.properties.some((p) => ts.isPropertyAssignment(p) && p.name.getText() === 'key' && p.initializer.getText() === "'value'"),
    )[0];
    const columnReads = column ? reads(column) : [];
    const csv = find(intake, (n) => ts.isCallExpression(n) && n.expression.getText() === 'exportCSV')[0] as ts.CallExpression | undefined;
    const headers = csv && ts.isArrayLiteralExpression(csv.arguments[1]) ? csv.arguments[1].elements.map((e) => (ts.isStringLiteral(e) ? e.text : '')) : [];
    const rowOf = csv && ts.isCallExpression(csv.arguments[2]) ? csv.arguments[2].arguments[0] : undefined;
    const row = rowOf && ts.isArrowFunction(rowOf) && ts.isArrayLiteralExpression(rowOf.body) ? rowOf.body.elements.map((e) => e.getText()) : [];
    const at = (header: string) => row[headers.indexOf(header)];
    check(
      'Intake’s “Value (as published)” column and its export read the paper’s value, and the export carries the correction in its own columns',
      columnReads.includes('published.value') && !columnReads.some((x) => /^rec\.(value|unit)$/.test(x)) &&
        at('Value (as published)') === 'published.value' && at('Unit (as published)') === 'published.unit' &&
        at('Corrected value')?.startsWith('rec.corrected') === true,
      JSON.stringify({ column: columnReads, published: at('Value (as published)'), corrected: at('Corrected value') }),
    );

    // An edit with no reviewer name is refused with a message, whether the service answers or not, and saves nothing.
    for (const serviceUp of [true, false]) {
      useStore.setState({ ...fresh, reviewer: '', serviceUp });
      useStore.getState().applyOverlay({ ...overlay, records: {} });
      asked.length = 0;
      const kept = useStore.getState().editRecord(id, 2.5, 'USD gal⁻¹');
      const after = mine();
      const said = useStore.getState().toasts.map((t) => t.text).join(' | ');
      const owed = snapshotOf(useStore.getState()).reviewDecisions;
      check(
        `an edit with no reviewer name is rejected and saves nothing (service ${serviceUp ? 'up' : 'down'})`,
        kept === false && after?.value === 2.32 && !after.corrected && after.audit.length === 0 &&
          !(id in useStore.getState().decisionAt) && Object.keys(owed).length === 0 && /Enter your name/.test(said) && asked.length === 0,
        JSON.stringify({ kept, value: after?.value, corrected: after?.corrected, audit: after?.audit, owed, said, asked }),
      );
    }
    // A name set after the refusal, on the page the snapshot reloads into, finds nothing to send under it.
    const saved = snapshotOf(useStore.getState());
    useStore.setState({ reviewer: 'Ben', serviceUp: true, durableReview: { savedAt: saved.savedAt, decisions: decisionsIn(saved, 'p') } });
    asked.length = 0;
    await useStore.getState().syncDecisions();
    check('a reviewer name set after a refused edit signs nothing', asked.length === 0 && mine()?.value === 2.32, asked.join('; '));
    // With a name the correction is under it, and the paper's value stays as published.
    useStore.setState({ ...fresh, reviewer: 'Ada', serviceUp: false });
    useStore.getState().applyOverlay({ ...overlay, records: {} });
    const keptNamed = useStore.getState().editRecord(id, 2.5, 'USD gal⁻¹');
    const named = mine();
    check(
      'an edit under a reviewer name stands, signed by that name, and the record still reads as published the paper’s value',
      keptNamed && named?.corrected?.value === 2.5 && named.reviewer === 'Ada' && named.audit[0]?.who === 'Ada' &&
        named.audit[0]?.from === '2.32 USD gal⁻¹' && publishedOf(named).value === 2.32,
      JSON.stringify(named && { corrected: named.corrected, reviewer: named.reviewer, audit: named.audit }),
    );

    // The service refuses a correction and the accept on it: the record reads as the service has it, waits at the end
    // of the queue, and the reviewer is told once.
    const answering = globalThis.fetch;
    globalThis.fetch = (async () => new Response(JSON.stringify({ detail: 'quote: the value is not in the quote' }), { status: 422 })) as typeof fetch;
    useStore.setState({ ...fresh, reviewer: 'Ada', serviceUp: true });
    useStore.getState().applyOverlay({ ...overlay, papers: { 'P-held': { ...held, sections: [{ id: 's1', heading: 'Results', text: candidate.quote }] } }, records: {} });
    useStore.setState({ reviewQueue: [id, 'rec-next'], reviewIndex: 0 });
    useStore.getState().editRecord(id, 2.5, 'USD gal⁻¹');
    useStore.getState().reviewDecide(id, 'accept');
    await new Promise((r) => setTimeout(r, 0));
    const back = mine();
    const state = useStore.getState();
    check(
      'a refused correction returns the record to its published value and to the queue',
      back?.status === 'unverified' && back.value === 2.32 && !back.corrected && back.audit.length === 0 &&
        state.reviewQueue.join() === `rec-next,${id}` && state.reviewIndex === 0 && state.toasts.length === 1 && state.undoStack.length === 0 &&
        Object.keys(snapshotOf(state).reviewDecisions).length === 0,
      JSON.stringify({ status: back?.status, value: back?.value, queue: state.reviewQueue, index: state.reviewIndex, toasts: state.toasts.map((t) => t.text) }),
    );
    globalThis.fetch = answering;

    // A decision the browser had is signed by the reviewer who made it (round 2's check of this fix): a correction an
    // older page had with no reviewer on it is never sent under a name set since, and the page says so; one held
    // under Ada is sent under Ada while Ben is reviewing.
    const heldAt = '2026-11-20T10:00:00.000Z';
    const heldAs = (reviewer: string | undefined) => ({
      [id]: { status: 'unverified', provenance: 'unverified', corrected: { value: 2.5, unit: 'USD gal⁻¹' }, rejectReason: null,
        reviewer, at: heldAt, project: 'p' } as DurableReviewDecision,
    });
    const sentBodies: ReviewDecision[] = [];
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      asked.push(`${init?.method ?? 'GET'} ${url}`);
      if (init?.method === 'POST' && typeof init.body === 'string') sentBodies.push(JSON.parse(init.body) as ReviewDecision);
      return new Response(typeof init?.body === 'string' ? init.body : '{}', { status: 200 });
    }) as typeof fetch;
    for (const [reviewer, want] of [[undefined, null], ['Ada', 'Ada']] as const) {
      useStore.setState({ ...fresh, reviewer: 'Ben', serviceUp: true, durableReview: { savedAt: heldAt, decisions: heldAs(reviewer) } });
      asked.length = 0;
      sentBodies.length = 0;
      useStore.getState().applyOverlay({ ...overlay, records: {} });
      await useStore.getState().syncDecisions();
      const said = useStore.getState().toasts.map((t) => t.text).join(' | ');
      const signers = sentBodies.map((b) => b.reviewer);
      check(
        want === null
          ? 'a correction an older page held unsigned is never sent under a name set since, and the page says it keeps it unsent'
          : 'a held decision is sent under the reviewer who made it, the name set since signing nothing',
        want === null ? signers.length === 0 && /without a reviewer name/.test(said) : signers.length === 1 && signers[0] === want,
        JSON.stringify({ asked, signers, said }),
      );
    }
  } finally {
    globalThis.fetch = real;
    useStore.setState({ records: [], overlay: null, decisionAt: {}, durableReview: null, reviewer: '', toasts: [] });
  }
}

// The fits fermOS → Forecast offers (src/lib/fermos.ts `keptFits`, `forecastFits`; src/screens/FermOSForecast.tsx).
// Forecast read the session's fits only, so after a reload it said "No fit to forecast from yet" while the service
// kept the project's fits and fermOS → Vessel listed them.
{
  type KineticFit = import('../src/lib/fermos').KineticFit;
  const fermos = await import('../src/lib/fermos');
  const shown = typeof fermos.keptFits === 'function' && typeof fermos.forecastFits === 'function';
  const param = (name: string, value: number) => ({ name, value, low: value / 2, high: value * 2, unit: 'placeholder-unit' });
  const fitted = (model: string): KineticFit => ({ model, params: [param('X0', 0.1), param('mu', 0.3), param('Xmax', 5)] });
  const unfitted: KineticFit = { model: 'logistic_v0', reason: 'a placeholder reason a run gives no fit' };
  const kept = (id: string, dep: string, output: KineticFit, tool = 'kinetic_fit'): Artifact => ({
    id,
    tool,
    toolVersion: 'placeholder-version',
    inputs: [{ name: 'biomass series: placeholder', value: '{}', unit: 'placeholder-unit', source: { kind: 'deposition', id: dep, note: null, by: null } }],
    output,
    outputHash: 'placeholder-hash',
    provenance: 'computed',
    createdAt: AT,
    durationMs: 1,
    seed: null,
  });
  // The service answers newest first; a stand-in that ignored the filter would send a forecast among them.
  const served = [
    kept('b000000000000002', 'dep-2', fitted('batch_v1')),
    kept('a000000000000001', 'dep-1', fitted('logistic_v0')),
    kept('c000000000000003', 'dep-3', unfitted),
    kept('d000000000000004', 'dep-1', fitted('logistic_v0'), 'growth_forecast'),
  ];
  const real = globalThis.fetch;
  const asked: string[] = [];
  const answering = (status: number, body: unknown, healthy = true) =>
    (async (input: RequestInfo | URL) => {
      if (String(input).startsWith('/api/health')) {
        if (!healthy) throw new TypeError('fetch failed');
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      asked.push(String(input));
      return new Response(JSON.stringify(body), { status });
    }) as typeof fetch;
  try {
    globalThis.fetch = answering(200, served);
    const read = shown ? await fermos.keptFits() : [];
    check(
      'Forecast reads the project’s kept kinetic fits from the service, each with its run and the artifact it is kept as, newest first',
      shown &&
        asked.join(' ') === '/api/biorepo/artifacts?tool=kinetic_fit' &&
        JSON.stringify(read.map((f) => [f.kineticArtifactId, f.depositionId, f.kinetic?.model])) ===
          '[["b000000000000002","dep-2","batch_v1"],["a000000000000001","dep-1","logistic_v0"],["c000000000000003","dep-3","logistic_v0"]]',
      shown ? `${asked.join(' ')} → ${JSON.stringify(read.map((f) => f.kineticArtifactId))}` : 'src/lib/fermos.ts exports no keptFits',
    );
    const reloaded = shown ? fermos.forecastFits({}, read) : [];
    check(
      'after a reload, with no fit in the session, Forecast offers every kept fit with fitted parameters, by its artifact id',
      JSON.stringify(reloaded.map(([key]) => key)) === '["b000000000000002","a000000000000001"]',
      JSON.stringify(reloaded.map(([key]) => key)),
    );
    const session = { 'dep-1': { depositionId: 'dep-1', kinetic: fitted('logistic_v0'), kineticArtifactId: 'a000000000000001' } };
    const both = shown ? fermos.forecastFits(session, read) : [];
    check(
      'a fit the session holds is offered once, under the session’s key, and the kept fits it lacks follow',
      JSON.stringify(both.map(([key]) => key)) === '["dep-1","b000000000000002"]',
      JSON.stringify(both.map(([key]) => key)),
    );
    globalThis.fetch = answering(502, 'Bad Gateway', false);
    const down = shown ? await fermos.keptFits().catch((e: unknown) => e) : null;
    check('a service that does not answer is said as down, for Forecast to say in words', down instanceof ServiceDown, String(down));
  } finally {
    globalThis.fetch = real;
  }
  // The first paint, before the service answers: the page says it reads the saved fits and never that there are none.
  const { default: FermOSForecast } = await import('../src/screens/FermOSForecast');
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const first = renderToStaticMarkup(createElement(FermOSForecast));
  check(
    'Forecast with no fit in the session says it reads the project’s kept fits, and keeps "No fit to forecast from yet" for after the read',
    first.includes('data-testid="forecast-reading"') && !first.includes('No fits yet'),
    first.slice(0, 200),
  );
}

// ── the jobs tray (src/store.ts `loadProjects`, `jobsAfterEvent`; src/components/JobsTray.tsx) ──
// The service says each engine run on the project's event stream as it starts and as it ends (`job.*`,
// core/openferment_core/engine/runs.py), whichever screen asked for it: a Proforma scenario, a library plant, a
// pureOS train. The page opens the stream once its project settles, and the tray
// lists each run while it runs and ends it as the stream says it ended. The stream here is a stand-in for
// EventSource, and the project list a stand-in for `fetch`.
{
  type Heard = (m: { data: string }) => void;
  const opened: string[] = [];
  const sources: { heard: Record<string, Heard[]> }[] = [];
  class StandInSource {
    heard: Record<string, Heard[]> = {};
    onopen: (() => void) | null = null;
    onerror: (() => void) | null = null;
    constructor(url: string) {
      opened.push(url);
      sources.push(this);
    }
    addEventListener(type: string, f: Heard) {
      (this.heard[type] ??= []).push(f);
    }
    close() {}
  }
  let said = 0;
  const say = (type: string, data: Record<string, unknown>) => {
    const event = { id: ++said, type, at: AT, project: 'p', data };
    for (const s of sources) for (const f of s.heard[type] ?? []) f({ data: JSON.stringify(event) });
  };
  const scenarioJob = { id: 'r-scenario', kind: 'engine.run', engine: 'biosteam', plant: 'placeholder-flowsheet', configuration: null, scenarioId: 'sc-tray', by: 'Ada' };
  const trainJob = { id: 'r-train', kind: 'engine.run', engine: 'train', plant: 'train-1', configuration: null, scenarioId: null, by: 'Ada' };
  const plantJob = { id: 'r-plant', kind: 'engine.run', engine: 'biosteam', plant: 'cornstover', configuration: 'default', scenarioId: null, by: 'Ada' };
  const g = globalThis as { EventSource?: unknown };
  const realSource = g.EventSource;
  const realFetch = globalThis.fetch;
  const listed = [{ id: 'p', name: 'P', description: '', createdBy: 'Ada', createdAt: AT }];
  g.EventSource = StandInSource;
  globalThis.fetch = (async () => new Response(JSON.stringify(listed), { status: 200 })) as typeof fetch;
  try {
    const was = useStore.getState();
    useStore.setState({ projectId: 'p', jobs: [], activeRunId: null, scenarios: [...was.scenarios, aScenario('sc-tray', { name: 'Stover at a placeholder price' })] });
    await useStore.getState().loadProjects();
    check('the page opens its project’s event stream once the project settles', opened.join(' ') === '/api/events?project=p', opened.join(' ') || 'no stream opened');
    const { componentOf } = await import('../src/components/JobsTray');
    const jobs = () => useStore.getState().jobs.map((j) => [j.id, j.status, j.title, j.engine ?? null]);
    say('job.queued', scenarioJob);
    say('job.running', scenarioJob);
    say('job.running', trainJob);
    say('job.running', plantJob);
    const running = useStore.getState().jobs;
    check(
      'a Proforma scenario run, a train run and a library plant run the service says running are each one running job, by its run id, named by its scenario where the page holds it',
      JSON.stringify(jobs()) ===
        JSON.stringify([
          ['run-r-scenario', 'running', 'Engine run · Stover at a placeholder price', 'biosteam'],
          ['run-r-train', 'running', 'Engine run · train-1', 'train'],
          ['run-r-plant', 'running', 'Engine run · cornstover (default)', 'biosteam'],
        ]),
      JSON.stringify(jobs()),
    );
    check(
      'the tray counts the three as running, each under the tool whose engine runs it, an extraction under Intake',
      running.filter((j) => j.status === 'running').length === 3 &&
        JSON.stringify(running.map(componentOf)) === '["Proforma","pureOS","Proforma"]' &&
        componentOf({ kind: 'simulation', engine: 'kinetics' }) === 'fermOS' &&
        componentOf({ kind: 'simulation', engine: 'mirror' }) === 'Proforma' &&
        componentOf({ kind: 'simulation', engine: 'constructor' }) === 'Proforma' &&
        componentOf({ kind: 'extraction' }) === 'Intake',
      JSON.stringify(running.map(componentOf)),
    );
    say('job.done', { ...scenarioJob, status: 'done', provenance: 'assumed', artifactId: 'r-scenario', sffRecordId: 'run-r-scenario' });
    say('job.failed', { ...trainJob, status: 'refused', words: 'a unit did not converge' });
    say('job.failed', { ...plantJob, status: 'failed', words: 'WorkerCrashed: the worker stopped' });
    const ended = useStore.getState().jobs;
    check(
      'each run leaves the running jobs when the stream says it ended: done with its run’s page to view, or failed in the service’s words',
      ended.every((j) => j.status !== 'running') &&
        ended.find((j) => j.id === 'run-r-scenario')?.href === '#/proforma/runs/r-scenario' &&
        ended.find((j) => j.id === 'run-r-scenario')?.status === 'done' &&
        ended.find((j) => j.id === 'run-r-train')?.failReason === 'The engine rejected the values: a unit did not converge' &&
        ended.find((j) => j.id === 'run-r-plant')?.failReason === 'WorkerCrashed: the worker stopped',
      JSON.stringify(ended.map((j) => [j.id, j.status, j.href, j.failReason])),
    );
    say('job.running', plantJob);
    say('job.done', { ...trainJob, status: 'done' });
    say('job.running', { id: 'r-other', kind: 'engine.run' });
    say('artifact.kept', { id: 'r-other', tool: 'library.run', provenance: 'assumed' });
    say('job.done', { id: 'r-unseen', status: 'done' });
    check(
      'a run asked again after it failed is running again, an end for a run that already ended or never started here changes nothing, and an event of another kind adds no job',
      JSON.stringify(useStore.getState().jobs.map((j) => [j.id, j.status])) ===
        '[["run-r-scenario","done"],["run-r-train","failed"],["run-r-plant","running"],["run-r-other","running"]]',
      JSON.stringify(useStore.getState().jobs.map((j) => [j.id, j.status])),
    );
  } finally {
    g.EventSource = realSource;
    globalThis.fetch = realFetch;
    useStore.setState({ jobs: [] });
  }
}

// ── one stream a page (src/lib/events.ts `watchEvents`) ──
// The service is plain HTTP/1.1, and a browser keeps six connections to one address across all its tabs; an open
// stream has one for as long as it is open. A tab had a stream per reader (the store's jobs and Postdoc's trace cards)
// and kept them while hidden, so a few tabs filled the pool and every request of every tab waited with no word (round
// 2's check of the jobs fix). A page now has one stream a project, shared by its readers, and none while hidden;
// shown again, it opens from the last event it read.
{
  type Heard = (m: { data: string }) => void;
  const opened: string[] = [];
  const sources: { heard: Record<string, Heard[]>; closed: boolean; url: string }[] = [];
  class StandInSource {
    heard: Record<string, Heard[]> = {};
    closed = false;
    onopen: (() => void) | null = null;
    onerror: (() => void) | null = null;
    url: string;
    constructor(url: string) {
      this.url = url;
      // The jobs tray's stream on project p, read by the store, opens and closes with the page too.
      if (url.includes('project=q')) {
        opened.push(url);
        sources.push(this);
      }
    }
    addEventListener(type: string, f: Heard) {
      (this.heard[type] ??= []).push(f);
    }
    close() {
      this.closed = true;
    }
  }
  let said = 100;
  const say = (type: string) => {
    const event = { id: ++said, type, at: AT, project: 'q', data: { id: `r-${said}` } };
    for (const src of sources) if (!src.closed) for (const f of src.heard[type] ?? []) f({ data: JSON.stringify(event) });
    return event.id;
  };
  const g = globalThis as { EventSource?: unknown; document?: unknown };
  const realSource = g.EventSource;
  const realDocument = g.document;
  const page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  g.EventSource = StandInSource;
  g.document = page;
  try {
    const { watchEvents } = await import('../src/lib/events');
    const a: number[] = [];
    const b: number[] = [];
    const stopA = watchEvents('q', (e) => a.push(e.id));
    const stopB = watchEvents('q', (e) => b.push(e.id));
    const first = say('job.running');
    check(
      'two readers of a project on one page share one stream, and each hears every event',
      opened.length === 1 && opened[0] === '/api/events?project=q' && a.join() === String(first) && b.join() === String(first),
      JSON.stringify({ opened, a, b }),
    );
    page.visibilityState = 'hidden';
    page.dispatchEvent(new Event('visibilitychange'));
    const meanwhile = say('job.done');
    check('a hidden page holds no stream', sources.every((src) => src.closed) && a.length === 1, JSON.stringify({ closed: sources.map((src) => src.closed), a }));
    page.visibilityState = 'visible';
    page.dispatchEvent(new Event('visibilitychange'));
    check(
      'shown again, the page opens one stream from the last event it read',
      opened.length === 2 && opened[1] === `/api/events?project=q&after=${first}`,
      JSON.stringify(opened),
    );
    const next = say('job.running');
    stopA();
    const after = say('job.done');
    check(
      'a reader that stops hears nothing more and the stream stays open for the other; the last to stop closes it',
      a.join() === `${first},${next}` && b.join() === `${first},${next},${after}` && !sources[1].closed &&
        (stopB(), sources[1].closed) && meanwhile > first,
      JSON.stringify({ a, b, closed: sources.map((src) => src.closed) }),
    );
  } finally {
    g.EventSource = realSource;
    g.document = realDocument;
  }
}

// ── one stream a browser (src/lib/events.ts, shared mode) ──
// Where the browser has Web Locks and BroadcastChannel, one tab has a project's stream for every tab: the tab holding
// the lock named for the project opens it and passes each event on, and a tab waiting for the lock hears the events
// from the channel with no stream of its own. Holding the lock later, it opens the stream from the last event it
// heard. The lock here is a stand-in the check grants by hand, the other tab a channel of the same name.
{
  type Heard = (m: { data: string }) => void;
  const opened: string[] = [];
  const sources: { heard: Record<string, Heard[]>; closed: boolean }[] = [];
  class StandInSource {
    heard: Record<string, Heard[]> = {};
    closed = false;
    onopen: (() => void) | null = null;
    onerror: (() => void) | null = null;
    constructor(url: string) {
      if (url.includes('project=r')) {
        opened.push(url);
        sources.push(this);
      }
    }
    addEventListener(type: string, f: Heard) {
      (this.heard[type] ??= []).push(f);
    }
    close() {
      this.closed = true;
    }
  }
  const waits: { name: string; grant: () => Promise<unknown> }[] = [];
  let released = 0;
  const locks = {
    request(name: string, _options: unknown, cb: () => unknown) {
      return new Promise((done) => {
        waits.push({
          name,
          grant: async () => {
            const held = cb();
            await held;
            released++;
            done(undefined);
          },
        });
      });
    },
  };
  const g = globalThis as { EventSource?: unknown };
  const realSource = g.EventSource;
  // Node 21 and later have a global navigator; Node 20 (CI's) has none, so the check brings its own.
  const hadNavigator = typeof globalThis.navigator === 'object' && globalThis.navigator !== null;
  if (!hadNavigator) Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true, writable: true });
  const nav = globalThis.navigator as unknown as Record<string, unknown>;
  Object.defineProperty(nav, 'locks', { value: locks, configurable: true });
  g.EventSource = StandInSource;
  const other = new BroadcastChannel('openferment-events:r');
  const relayed: unknown[] = [];
  other.onmessage = (m) => relayed.push(m.data);
  const tick = () => new Promise((r) => setTimeout(r, 20));
  try {
    const { watchEvents } = await import('../src/lib/events');
    const heard: number[] = [];
    const stop = watchEvents('r', (e) => heard.push(e.id));
    await tick();
    check(
      'a tab that waits for the project’s lock opens no stream and asks the tab holding it how the stream stands',
      opened.length === 0 && waits.length === 1 && waits[0].name === 'openferment-events:r' &&
        relayed.some((d) => (d as { type?: string }).type === 'hello'),
      JSON.stringify({ opened, waits: waits.map((w) => w.name), relayed }),
    );
    other.postMessage({ type: 'event', event: { id: 5, type: 'job.running', at: AT, project: 'r', data: {} } });
    await tick();
    check('it hears each event the tab holding the stream passes on', heard.join() === '5', JSON.stringify(heard));
    const held = waits[0].grant();
    await tick();
    check(
      'holding the lock, it opens the project’s one stream from the last event it heard',
      opened.length === 1 && opened[0] === '/api/events?project=r&after=5',
      JSON.stringify(opened),
    );
    relayed.length = 0;
    for (const f of sources[0].heard['job.done'] ?? []) f({ data: JSON.stringify({ id: 6, type: 'job.done', at: AT, project: 'r', data: {} }) });
    await tick();
    check(
      'it reads each event itself and passes it on to the other tabs',
      heard.join() === '5,6' && relayed.some((d) => (d as { event?: { id?: number } }).event?.id === 6),
      JSON.stringify({ heard, relayed }),
    );
    stop();
    await held;
    check('its last reader stopping closes the stream and gives the lock up', sources[0].closed && released === 1, JSON.stringify({ closed: sources[0].closed, released }));
  } finally {
    other.close();
    g.EventSource = realSource;
    delete nav.locks;
    if (!hadNavigator) delete (globalThis as { navigator?: unknown }).navigator;
  }
}

// ── pins, tags and asking about a sheet ────────────────────────────────
// A pin joins the project's rows as any does; an answer's tags point at the record it was asked about
// (src/lib/tags.ts, src/components/AnswerPlanView.tsx); and one question asked from any surface
// (src/lib/askPostdoc.ts) is one turn, whichever screen asked it.
{
  const pin: Pin = { id: 'pin-1', kind: 'pin', title: 'A placeholder pin', flowsheetId: 'sff-placeholder', refs: ['unit:R1'], by: 'Ada', at: AT };
  const view: Pin = { ...pin, id: 'pin-2', kind: 'view', refs: [], lens: 'heat' };
  const S = () => useStore.getState();
  const was = S().pins;
  S().keepPin(pin);
  S().keepPin(view);
  const noted: Pin = { ...pin, note: 'a note' };
  const earlier = projectStateOf(S());
  S().keepPin(noted);
  S().dropPin('pin-2');
  check('a pin kept again under its id is the pin changed, in its place, and one dropped leaves', S().pins.length === 1 && S().pins[0] === noted);
  const moved = changes(earlier, projectStateOf(S()), 'p', 'Ada');
  check('a changed pin is sent whole and a dropped one is taken back', JSON.stringify(moved.map((x) => [x.kind, x.id, x.value === null])) ===
    JSON.stringify([['pins', 'pin-1', false], ['pins', 'pin-2', true]]), JSON.stringify(moved));
  const over = applyEntries({ ...EMPTY_STATE, pins: [view] }, moved);
  check('an owed pin is laid over the loaded ones, a take-back removes', over.pins.length === 1 && over.pins[0] === noted);
  S().applyProjectState({ ...EMPTY_STATE, pins: [view] });
  check('the project’s pins load into the page', S().pins.length === 1 && S().pins[0] === view);
  useStore.setState({ pins: was });
  const source = readFileSync(join(import.meta.dirname, '../src/store.ts'), 'utf8');
  check('the subscriber that sends the project’s rows compares its pins', source.includes('s.pins === prev.pins'));
}
{
  const { taggedPieces } = await import('../src/lib/tags');
  const known = new Set(['unit:R1', 'unit:R1_1', 'unit:304_CSL', 'stream:s1', 'stream:34', 'stream:water', 'unit:U1.R3', 'unit:X1', 'stream:X1']);
  const refs = (text: string) => taggedPieces(text, known).flatMap((p) => (typeof p === 'string' ? [] : [p.ref])).join();
  const whole = (text: string) => taggedPieces(text, known).map((p) => (typeof p === 'string' ? p : p.text)).join('') === text;
  const said: [string, string][] = [
    ['The mash enters R1, then R1_1.', 'unit:R1,unit:R1_1'],
    ['304_CSL feeds U1.R3 through s1.', 'unit:304_CSL,unit:U1.R3,stream:s1'],
    ['Stream 34 carries water; 34 of them do.', 'stream:34'],
    ['The stream water is cold.', 'stream:water'],
    ['Unit X1 takes stream X1, and X1 stands.', 'unit:X1,stream:X1,unit:X1'],
    ['R12, r1, AR1 and R1-2 are none of them.', ''],
    ['stream 34.5 is a number', ''],
  ];
  check('an answer’s tags are the record’s own, whole and as written, a plain word or number only after its noun',
    said.every(([text, want]) => refs(text) === want && whole(text)), JSON.stringify(said.map(([text]) => refs(text))));
}
{
  const { contextAgain, startAsk, stopAsk, isAsking } = await import('../src/lib/askPostdoc');
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { AnswerPlanView } = await import('../src/components/AnswerPlanView');
  const S = () => useStore.getState();
  const was = { liveConversations: S().liveConversations, reviewer: S().reviewer };
  const real = globalThis.fetch;
  useStore.setState({ liveConversations: [] });
  const context: TurnContext = {
    flowsheetId: 'run-a placeholder', runId: null, title: 'A placeholder plant', trace: null, probe: null, unresolved: ['the record holds nothing under unit:X9'],
    refs: [{ ref: 'unit:R1', label: 'unit R1', value: null, unit: '', target: 'unit:R1' }],
  };
  const plan: AnswerPlan = {
    question: 'What limits this?', gaps: ['No record says what enters s1.'], declined: null, rejected: 0, rejectionReasons: [], evidence: [], passages: [], trace: [],
    stopped: 'done', coverage: null, rows: [], runbookDraft: null, conversationId: null, turnId: null, context,
    usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, costUsd: 0, models: [] },
    claims: [{ id: 'c1', text: 'R1 is fed by s1.', recordIds: [], paperIds: [], support: 'unsupported', provenance: 'unverified', passages: [], evidenceIds: [], moduleRefs: [], values: [] }],
  };
  const sse = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  const step = { n: 1, kind: 'coverage', tool: null, input: null, summary: 'Swept', ms: 0, ok: true };
  const turnOf = (c: string, t: string) => S().liveConversations.find((x) => x.id === c)?.turns.find((x) => x.id === t);
  let body: AskRequest | null = null;
  const serve = (answer: () => Response | Promise<Response>, health: () => Response) => {
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      if (String(url).startsWith('/api/health')) return health();
      body = JSON.parse(String(init?.body)) as AskRequest;
      if (init?.signal?.aborted) throw new DOMException('', 'AbortError');
      if (init?.signal) return Promise.race([answer(), new Promise<never>((_, no) => init.signal!.addEventListener('abort', () => no(new DOMException('', 'AbortError'))))]);
      return answer();
    }) as typeof fetch;
  };
  const up = () => new Response(JSON.stringify({ ok: true, service: 's', model: 'm', fallbackModel: '', hasKey: true }));
  try {
    serve(() => new Response(sse('turn', { conversationId: 'x', turnId: 'y', seq: 1, context }) + sse('step', step) + sse('plan', plan)), up);
    let reached = 0;
    const ask = { flowsheetId: 'run-a placeholder', refs: ['unit:R1', 'unit:X9'], trace: null, probe: null };
    const a = startAsk({ text: 'What limits this?', context: ask, onReached: () => (reached += 1) });
    const asked = turnOf(a.conversationId, a.turnId);
    check('a question asked is a running turn at once, in a conversation titled by it', asked?.status === 'running' && isAsking(a.turnId) &&
      S().liveConversations[0].title === 'What limits this?');
    const end = await a.ended;
    const kept = turnOf(a.conversationId, a.turnId);
    check('it sends what the person points at, refs alone, and keeps what the service read of it with the answer',
      end.status === 'answered' && JSON.stringify((body as AskRequest | null)?.context) === JSON.stringify(ask) && kept?.status === 'answered' &&
      kept.context?.title === context.title && kept.steps.length === 1 && kept.plan?.claims.length === 1 && reached === 2 && !isAsking(a.turnId),
      JSON.stringify(kept?.context));

    check('a question asked again points at what it pointed at, refs alone', contextAgain(null) === null &&
      JSON.stringify(contextAgain(context)) === JSON.stringify({ ...ask, refs: ['unit:R1'] }), JSON.stringify(contextAgain(context)));

    const known = new Set(['unit:R1', 'stream:s1']);
    const beside = renderToStaticMarkup(createElement(AnswerPlanView, { plan, context, known, onPoint: () => undefined }));
    check('an answer beside its sheet points: its tags in claims and gaps are buttons', (beside.match(/data-ref="(unit:R1|stream:s1)"/g) ?? []).length === 3);
    check('it names what it was asked about, what was not read, and the way back to it', beside.includes('A placeholder plant') && beside.includes('unit R1') &&
      beside.includes('nothing under unit:X9') && beside.includes('/sheet/run-a%20placeholder?ref=unit%3AR1'));
    const alone = renderToStaticMarkup(createElement(AnswerPlanView, { plan: { ...plan, context: null } }));
    check('an answer read elsewhere is its words alone', !alone.includes('data-ref=') && !alone.includes('asked-in') && alone.includes('R1 is fed by s1.'));

    serve(() => new Promise<Response>(() => undefined), up);
    const b = startAsk({ text: 'And this?', conversationId: a.conversationId });
    await new Promise((f) => setTimeout(f, 10));
    stopAsk(b.turnId);
    const stopped = await b.ended;
    check('a question is stopped from any surface by its turn, and a question that points at nothing sends no context', stopped.status === 'stopped' &&
      turnOf(b.conversationId, b.turnId)?.status === 'stopped' && b.conversationId === a.conversationId && !('context' in (body ?? {})));

    serve(() => new Response('{}', { status: 500 }), up);
    const c = startAsk({ text: 'Fails', conversationId: a.conversationId });
    const failed = await c.ended;
    check('a service that answers and fails leaves a failed turn with its words', failed.status === 'failed' && failed.health?.model === 'm' &&
      turnOf(c.conversationId, c.turnId)?.status === 'failed' && !!turnOf(c.conversationId, c.turnId)?.error?.remedy);

    serve(() => { throw new TypeError('fetch failed'); }, () => { throw new TypeError('fetch failed'); });
    const d = startAsk({ text: 'Unasked' });
    const unreachable = await d.ended;
    check('a question nothing received is taken back with the conversation begun for it', unreachable.status === 'unreachable' &&
      !S().liveConversations.some((x) => x.id === d.conversationId) && !isAsking(d.turnId));
  } finally {
    globalThis.fetch = real;
    useStore.setState(was);
  }

  // The same plan read as a row of the answers page (src/lib/answers.ts).
  const { answerRows, totalsByModel } = await import('../src/lib/answers');
  type Turn = LiveConversation['turns'][number];
  const aTurn = (id: string, more: Partial<Turn> = {}): Turn => ({
    id, question: plan.question, askedAt: AT, steps: [], plan, error: null, status: 'answered', by: null, artifactIds: [], context: null, ...more,
  });
  const rowsOf = (...turns: Turn[]) => answerRows([{ ...aConversation('lc-1'), turns }]);
  const used = (models: string[], costUsd = 0) => ({ ...plan.usage, models, costUsd });

  const two = rowsOf(aTurn('t-1', { plan: { ...plan, usage: used(['a', 'b']) } }));
  check('a plan by two models: one row, “a → b”', two.length === 1 && two[0].models === 'a → b' && two[0].answer === 'Answered' && two[0].kept === 1, JSON.stringify(two));

  const called = (tool: string) => ({ ...step, kind: 'tool' as const, tool });
  const [failed] = rowsOf(aTurn('t-2', { plan: null, status: 'failed', steps: [{ ...step, kind: 'coverage' }, called('y'), called('x'), called('y')] }));
  check('a failed turn: null counts, its steps’ tools counted', failed.answer === 'Failed' && failed.models === null && failed.kept === null &&
    failed.removed === null && failed.cost === null && JSON.stringify(failed.tools) === '[{"name":"y","calls":2},{"name":"x","calls":1}]', JSON.stringify(failed));

  const reasons = ['c1: a placeholder reason', 'a gap dropped: it holds a number', 'c3: another placeholder reason'];
  const [checked] = rowsOf(aTurn('t-3', { plan: { ...plan, claims: [], declined: 'A placeholder decline', rejected: 2, rejectionReasons: reasons } }));
  check('three reasons, one a dropped gap: two and one', checked.removed === 2 && checked.answer === 'Declined' &&
    JSON.stringify(checked.reasons) === '["a placeholder reason","another placeholder reason"]' &&
    JSON.stringify(checked.alsoRemoved) === '["a gap dropped: it holds a number"]', JSON.stringify(checked));

  const [uncalled] = rowsOf(aTurn('t-4'));
  check('an empty model list: “No model called”', uncalled.models === 'No model called' && uncalled.cost === 0, JSON.stringify(uncalled.models));

  const summed = rowsOf(
    aTurn('older', { plan: { ...plan, usage: used(['a'], 0.25), rejected: 2 } }),
    aTurn('newer', { askedAt: '2026-11-03T00:00:00.500Z', plan: { ...plan, claims: [...plan.claims, ...plan.claims], usage: used(['a'], 0.5), rejected: 1 } }),
    aTurn('dearest', { plan: { ...plan, usage: used(['b'], 1) } }),
    aTurn('unplanned', { plan: null, status: 'stopped' }),
  );
  const totals = totalsByModel(summed);
  check('two rows of one model: totals equal their sums', JSON.stringify(totals) ===
    '[{"model":"b","answers":1,"kept":1,"removed":0,"cost":1},{"model":"a","answers":2,"kept":3,"removed":3,"cost":0.75}]', JSON.stringify(totals));
  check('turns half a second apart: newest row first', summed[0].turnId === 'newer', summed.map((r) => r.turnId).join());
}

// ── a saved result and the place it was read in ─────────────────────────
//
// A pin is told from another by its record, its run, what is kept of them and where that stood: one quantity in its
// area and again on a loop is two pins, and each opens its own place (src/workspace/keepPin.ts). Its camera comes back
// as it was in the window it was saved in, and shows the same part of the drawing in any other
// (src/workspace/camera.ts).
{
  const { useSheet } = await import('../src/workspace/state');
  const { useHeld } = await import('../src/workspace/held');
  const { keepHeld, keepNow, keptAs, openResult, readingOf, reopen, scopeOf, whereWords } = await import('../src/workspace/keepPin');
  const { roomIs } = await import('../src/workspace/camera');
  type Sheet = import('../src/lib/sheet').FlowsheetSheet;
  type Value = import('../src/lib/sheet').SheetValue;
  const W = () => useSheet.getState();
  const H = () => useHeld.getState().held;
  const S = () => useStore.getState();
  const was = { sheet: W(), held: useHeld.getState(), pins: S().pins, reviewer: S().reviewer };
  const real = globalThis.fetch;
  const value = (ref: string, label: string, v: number): Value => ({ ref, label, value: v, unit: 'MW' }) as Value;
  const [duty, load] = ['unit:E1:derived.duty', 'loop:water:load'];
  const unit = (id: string, v: number) => ({ id, type: 'Placeholder', name: null, area: 'A', symbol: 'package', values: [], duty: value(`unit:${id}:derived.duty`, 'Heat duty', v), costs: { installed: null, purchase: null } }) as unknown as Sheet['units'][number];
  const water = { id: 'water', label: 'Water loop', kind: 'cooling', supplier: null, supply: null, return: null, flow: null, load: value(load, 'Load', 9), users: ['E1', 'E2'].map((unitId) => ({ unitId, flow: null })) } as unknown as Sheet['loops'][number];
  /** A run of one plant, by its duty; `loops` is what the record holds of them. */
  const sheetOf = (runId: string, v: number, loops = [water]): Sheet => ({
    recordId: `rec-${runId}`, title: 'A placeholder plant', source: '', origin: 'run', runId, plant: 'placeholder', configuration: null, scenarioId: null, scenarioTitle: null, simulator: null, sffVersion: null,
    provenance: null, runnable: true, notRunnable: null, valid: true, areas: [{ id: 'A', label: 'Area A', unitIds: ['E1', 'E2'], leading: [] }] as unknown as Sheet['areas'], components: [], findings: [], mainRoute: null, recycles: [], results: [], streams: [],
    units: [unit('E1', v), unit('E2', -1)], loops,
  });
  const sheets = new Map([sheetOf('k1', -4), sheetOf('k2', -5), sheetOf('k3', -4, []), sheetOf('k4', -6), sheetOf('k5', -7), sheetOf('k6', -8)].map((x) => [x.recordId, x]));
  const asked: string[] = [];
  /** A record asked for the first time waits here until the check lets it through. */
  let door = Promise.resolve();
  const shut = () => {
    let open = () => {};
    door = new Promise((go) => (open = go));
    return open;
  };
  globalThis.fetch = (async (url: string) => {
    const [, recordId, what] = /flowsheets\/([^/?]+)\/(\w+)/.exec(String(url)) ?? [];
    asked.push(String(url));
    if (what === 'sheet') await door;
    const body = what === 'sheet' ? (sheets.get(recordId) ?? { detail: 'This project holds no such record.' }) : what ? { ref: decodeURIComponent(String(url).split('ref=')[1] ?? '') } : { run: { inputs: [] } };
    return new Response(JSON.stringify(body), { status: 'detail' in body ? 404 : 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;
  /** The sheet as a person has it: a value open under a lens, on a loop or in an area, the paper where they left it. */
  const at = (run: string, scope: { area: string | null; loop?: string }, open: string, cam = { x: 24, y: 150, k: 0.5 }) =>
    useSheet.setState({ sheet: sheets.get(`rec-${run}`), recordId: `rec-${run}`, compare: null, probing: null, region: [], scope: { grouped: true, ...scope }, lens: 'duty', sel: open.split(':').slice(0, 2).join(':'), value: open, cams: { [scope.loop ? `loop:${scope.loop}` : `area:${scope.area}`]: { ...cam, of: '900x400', whole: false } } });
  /** A press on the pin, which holds what is open and saves it. */
  const keep = async () => (await keepNow('pin'), S().pins[S().pins.length - 1]);
  const mark = () => keptAs(S().pins, openResult(W()));
  const stood = () => JSON.stringify([W().recordId, W().scope.loop ?? W().scope.area, W().lens, W().sel, W().value]);
  /** A pin as the service gives back one saved before pins had the field. */
  const old = ({ loop: _loop, ...p }: Pin, refs: string[]): Pin => ({ ...p, id: `old-${refs.length}`, refs, camera: null });
  try {
    useStore.setState({ pins: [], reviewer: 'A. Placeholder' });
    useSheet.setState({ project: 'kept', runs: [], records: [], scenarios: [], past: [], drawer: null });
    roomIs({ x: 0, y: 120, w: 980, h: 620 });

    at('k1', { area: null, loop: 'water' }, duty);
    const onLoop = await keep();
    check('a value kept on a loop keeps the loop, by its field and last among its refs', onLoop.loop === 'water' && onLoop.refs.join() === `${duty},unit:E1,loop:water` && onLoop.lens === 'duty', JSON.stringify(onLoop));
    check('and with its camera the part of the drawing that was in sight', JSON.stringify(onLoop.camera?.box) === JSON.stringify({ x: -48, y: -60, w: 1960, h: 1240 }), JSON.stringify(onLoop.camera));
    const again = mark();
    useHeld.getState().drop();
    check('a saved result pinned again shows its card and stays one pin', (await keepNow('pin')) && S().pins.length === 1 && H()?.pinId === onLoop.id, `${S().pins.length} ${H()?.pinId}`);
    at('k1', { area: 'A' }, duty, { x: -30, y: 10, k: 1.1 });
    const [open, inArea] = [mark(), await keep()];
    check('the same value in its area is another pin, and each place finds its own', again === onLoop.id && open === null && S().pins.length === 2 && inArea.loop === null && inArea.area === 'A' && mark() === inArea.id && H()?.pinId === inArea.id, JSON.stringify([again, open, mark()]));
    useSheet.setState({ lens: 'flow', cams: {} });
    const looked = mark();
    at('k2', { area: 'A' }, duty);
    const otherRun = mark();
    at('k1', { area: 'A' }, 'unit:E2:derived.duty');
    check('another lens and another camera are the same pin, another run and another unit are none', looked === inArea.id && otherRun === null && mark() === null, JSON.stringify([looked, otherRun, mark()]));
    const says = (p: Pin, run: string) => `${whereWords(scopeOf(p), sheets.get(`rec-${run}`)!)}: ${readingOf(p, sheets.get(`rec-${run}`)!, 'plant')}`;
    check('each says where it stands, and gives its value off its own run alone', says(onLoop, 'k1') === 'on the water loop: −4 MW' && says(inArea, 'k1') === 'in Area A: −4 MW' && says(onLoop, 'k2') === 'on the water loop: null', [says(onLoop, 'k1'), says(inArea, 'k1'), says(onLoop, 'k2')].join(' | '));

    at('k2', { area: null, loop: 'water' }, load);
    const ofLoop = await keep();
    const opened = async (p: Pin) => ((await reopen(p)) ? stood() : 'gone');
    const went = [await opened(onLoop), await opened(inArea), await opened(ofLoop)];
    check('each opens on its own run, loop or area, lens, selection and value', went.join('\n') === [['rec-k1', 'water', 'duty', 'unit:E1', duty], ['rec-k1', 'A', 'duty', 'unit:E1', duty], ['rec-k2', 'water', 'duty', 'loop:water', load]].map((x) => JSON.stringify(x)).join('\n'), went.join(' '));
    await reopen(onLoop);
    const cam = W().cams['loop:water'];
    check('at the camera it was kept with, held again as the pin it is', cam.x === 24 && cam.y === 150 && cam.k === 0.5 && JSON.stringify(cam.box) === JSON.stringify(onLoop.camera!.box) && H()?.pinId === onLoop.id && H()?.reading === '−4 MW' && mark() === onLoop.id, JSON.stringify([cam, H()?.reading]));

    const [named, bare] = [old(onLoop, ['loop:water', duty, 'unit:E1']), old(onLoop, [duty, 'unit:E1'])];
    const before = [await opened(named), await opened({ ...bare, area: null })];
    check('a pin kept before opens on the loop its bare ref names, and over the plant where it names none', before[0] === went[0] && before[1] === JSON.stringify(['rec-k1', null, 'duty', 'unit:E1', duty]) && W().astray === null, before.join(' '));

    useHeld.getState().drop();
    useSheet.setState({ cams: {} });
    const lost = [await opened({ ...onLoop, flowsheetId: 'rec-k3', runId: 'k3' }), W().astray, H()?.reading];
    check('where the run holds no such loop the sheet opens in the unit’s area, and says so', lost[0] === JSON.stringify(['rec-k3', 'A', 'duty', 'unit:E1', duty]) && lost[1] === '“E1 heat duty” was saved on the water loop. Run k3 has no such loop, so the flowsheet opened in Area A, near E1.' && lost[2] === '−4 MW' && Object.keys(W().cams).length === 0, lost.join(' '));
    useHeld.getState().drop();
    asked.length = 0;
    const none = [await opened({ ...ofLoop, flowsheetId: 'rec-k3', runId: 'k3' }), W().astray];
    check('and of the loop’s own load it reads and holds nothing', none[0] === JSON.stringify(['rec-k3', null, 'duty', null, null]) && !!none[1]?.includes('so it can’t be shown here') && H() === null && !asked.some((u) => u.includes('/trace')), none.join(' '));

    // Two ends and two runs, saved on the loop.
    at('k1', { area: null, loop: 'water' }, duty);
    W().setTool('probe');
    await W().probeTo('unit:E2');
    const pair = await keep();
    check('a probe asked from an open value is kept as the relation the panel shows', pair.title === 'E1 heat duty and E2' && pair.probe?.a === duty && pair.probe.b === 'unit:E2' && pair.loop === 'water' && mark() === pair.id && readingOf(pair, W().sheet, 'plant') === null, JSON.stringify(pair));
    await reopen(inArea);
    await reopen(pair);
    const over = [W().scope.loop, W().probing?.a, W().probing?.b, H()?.pinId === pair.id].join(' ');
    W().clearProbe();
    check('and opens on the loop with both its ends, over the value it was asked from', over === `water ${duty} unit:E2 true` && W().value === duty && W().sel === 'unit:E1', `${over} ${W().value}`);
    useSheet.setState({ value: null });
    W().probeFrom('unit:E2');
    await W().probeTo('unit:E1');
    const turned = await keep();
    await reopen(inArea);
    await reopen(turned);
    check('the same two turned round are another relation, opened with the end selected that was', turned.id !== pair.id && [W().probing?.a, W().probing?.b, W().sel].join() === 'unit:E2,unit:E1,unit:E1', [turned.refs, W().probing?.a, W().probing?.b, W().sel].join(' '));
    const sides: string[] = [];
    for (const side of ['base', 'other'] as const) {
      at('k1', { area: null, loop: 'water' }, duty);
      await W().startCompare('rec-k1', 'rec-k2', side);
      await W().investigate(duty);
      const kept = await keep();
      await reopen(inArea);
      const ok = await reopen(kept);
      const c = W().compare;
      sides.push([ok, c?.base.recordId, c?.other.recordId, c?.showing, W().scope.loop, W().lens, W().value === duty, mark() === kept.id].join(' '));
    }
    check('a value read on either side of a comparison opens on the loop, on that side of the same two runs', sides.join() === ['base', 'other'].map((x) => `true rec-k1 rec-k2 ${x} water duty true true`).join(), sides.join());
    const settle = () => new Promise((go) => setTimeout(go, 5));
    await W().exitCompare();
    const left = stood();
    W().back();
    await settle();
    check('leaving it goes to that place on the run that was read, and one step back from there to where the pin was opened', left === JSON.stringify(['rec-k2', 'water', 'duty', 'unit:E1', duty]) && stood() === went[1], `${left} ${stood()}`);

    // An answer names the record it was asked on, which may be either side of a comparison or neither.
    at('k1', { area: null, loop: 'water' }, duty);
    await W().startCompare('rec-k1', 'rec-k2');
    const answered = async (runId: string) => (await keepNow('pin', { title: 'A placeholder question', turnId: 't-1', excerpt: 'A placeholder answer', flowsheetId: `rec-${runId}`, runId, refs: ['unit:E1'] }), S().pins[S().pins.length - 1]);
    const of = [await answered('k1'), await answered('k2'), await answered('k3')].map((p) => [p.flowsheetId, p.compareTo, p.runId, p.loop].join(' '));
    check('an answer about either side keeps both in their order, and one about another run keeps that run alone', of.join() === 'rec-k1 rec-k2 k1 water,rec-k1 rec-k2 k2 water,rec-k3  k3 water', of.join());

    // The last thing a person asked for stands, whatever comes late.
    at('k1', { area: 'A' }, 'unit:E2:derived.duty');
    useSheet.setState({ value: null });
    const spot = await keep();
    let letIn = shut();
    const two = [onLoop, spot].map((p) => reopen({ ...p, flowsheetId: 'rec-k4', runId: 'k4' }));
    letIn();
    const came = (await Promise.all(two)).join();
    check('of two pins asked for while their record comes, the later one opens whole and the earlier leaves nothing of its own', came === 'false,true' && stood() === JSON.stringify(['rec-k4', 'A', 'duty', 'unit:E2', null]) && H()?.pinId === spot.id && H()?.ref === 'unit:E2', `${came} ${stood()} ${H()?.label}`);
    const then = stood();
    letIn = shut();
    const opening = reopen({ ...onLoop, compareTo: 'rec-k5' });
    await settle();
    const waits = stood();
    letIn();
    await opening;
    check('a kept comparison comes up once both of its runs are at hand', waits === then && W().compare?.other.recordId === 'rec-k5' && stood() === went[0], `${waits} ${stood()}`);
    await W().exitCompare();
    const half = [await opened({ ...onLoop, compareTo: 'rec-gone' }), W().compare, W().problem];
    check('and where the other run is gone it opens on the one it was read on, and says so', half[0] === went[0] && half[1] === null && String(half[2]).includes('no such record'), JSON.stringify(half));
    letIn = shut();
    const comparing = W().startCompare('rec-k1', 'rec-k6');
    W().select('unit:E2');
    letIn();
    await comparing;
    check('a unit picked while a comparison is on its way stays picked', W().compare?.other.recordId === 'rec-k6' && W().sel === 'unit:E2' && W().value === null, stood());

    // Saved by somebody who has yet to give a name: asked at the press, and what is kept is what stood there then.
    await W().exitCompare();
    const { askName, useAsking } = await import('../src/lib/askName');
    useStore.setState({ pins: [], reviewer: '', guildHydrated: true, toasts: [] });
    useAsking.setState({ mounted: true, answer: null });
    /** Press, let what the dialog waits for come, do what may happen meanwhile, and answer it. */
    const answer = async (press: () => Promise<boolean>, name: string | null, meanwhile = () => {}) => {
      const going = press();
      await settle();
      const up = useAsking.getState().answer !== null;
      meanwhile();
      if (name) S().setReviewerName(name);
      useAsking.getState().answer?.(name);
      return `${up} ${await going}`;
    };
    const elsewhere = () => useSheet.setState({ scope: { area: 'A', grouped: true }, lens: 'flow', sel: 'unit:E2', value: null, cams: { 'area:A': { x: 1, y: 2, k: 3, of: '900x400' } } });
    at('k1', { area: null, loop: 'water' }, duty);
    useHeld.getState().drop();
    const holding = await answer(() => keepNow('pin'), null);
    check('a pin given no name shows its card and saves nothing', holding === 'true false' && H()?.ref === duty && H()?.pinId === null && !S().pins.length, holding);
    const [heldAs, stoodAs] = [JSON.stringify(H()), JSON.stringify(W())];
    const refused = [await answer(keepHeld, null), await answer(() => keepNow('view'), null), await answer(() => keepNow('pin', { title: 'A placeholder passage', excerpt: 'Words' }), null)];
    check('Cancel keeps nothing, says nothing, and leaves the held result and the view as they were', refused.join() === 'true false,true false,true false' && !S().pins.length && !S().toasts.length && JSON.stringify(H()) === heldAs && JSON.stringify(W()) === stoodAs, refused.join());
    const viewed = await answer(() => keepNow('view'), 'Ada', elsewhere);
    const [seen] = S().pins;
    check('a view is kept as it stood at the press, in the name given', viewed === 'true true' && S().pins.length === 1 && seen.kind === 'view' && seen.by === 'Ada' && seen.loop === 'water' && seen.lens === 'duty' && seen.trace === duty && seen.camera?.k === 0.5, JSON.stringify(seen));
    useStore.setState({ pins: [], reviewer: '' });
    const keptThen = await answer(keepHeld, 'Ada', elsewhere);
    const [own] = S().pins;
    check('a held result is kept with the place it was read in, and its card says so', keptThen === 'true true' && own?.by === 'Ada' && own.loop === 'water' && own.lens === 'duty' && own.trace === duty && own.camera?.k === 0.5 && H()?.pinId === own.id, JSON.stringify(own));
    useStore.setState({ pins: [], reviewer: '' });
    useHeld.getState().drop();
    at('k1', { area: null, loop: 'water' }, duty);
    const pressed = await answer(() => keepNow('pin'), 'Ada', elsewhere);
    const [once] = S().pins;
    check('one press on the pin holds the result and saves it', pressed === 'true true' && S().pins.length === 1 && once.by === 'Ada' && once.loop === 'water' && once.trace === duty && H()?.ref === duty && H()?.pinId === once.id, JSON.stringify(once));
    useStore.setState({ pins: [], reviewer: '' });
    const gone = await answer(() => keepNow('view'), 'Ada', () => useSheet.setState({ project: 'another' }));
    check('and what was pressed in one project is never kept in another', gone === 'true false' && !S().pins.length && (await askName()) === 'Ada', gone);
    useAsking.setState({ mounted: false, answer: null });
  } finally {
    globalThis.fetch = real;
    roomIs(null);
    useSheet.setState(was.sheet, true);
    useHeld.setState(was.held, true);
    useStore.setState({ pins: was.pins, reviewer: was.reviewer });
  }
}
{
  // The camera of a saved result, in the free canvas it was saved in and in others.
  const { bring, fitTo, freeBox, inSight, leastClear, MAX_K, roomIs, sameRoom } = await import('../src/workspace/camera');
  type Box = import('../src/workspace/layout').Box;
  const free = { top: 120, right: 0, bottom: 72, left: 0 };
  const [wide, small, tall] = [{ w: 980, h: 816 }, { w: 820, h: 716 }, { w: 566, h: 900 }];
  const glass = (b: Box, c: { x: number; y: number; k: number }) => ({ x: b.x * c.k + c.x, y: b.y * c.k + c.y, w: b.w * c.k, h: b.h * c.k });
  const inside = (a: Box, b: Box) => a.x >= b.x - 0.01 && a.y >= b.y - 0.01 && a.x + a.w <= b.x + b.w + 0.01 && a.y + a.h <= b.y + b.h + 0.01;
  const kept = { x: -200, y: 40, k: 0.7 };
  roomIs(freeBox(wide, free));
  const part = inSight(kept)!;
  roomIs(null);
  check('the window it was kept in is known by the part it showed, and a panel or another window is another', sameRoom(kept, part, wide, free) && !sameRoom(kept, part, small, free) && !sameRoom(kept, part, wide, { ...free, left: 340 }), JSON.stringify(part));
  const framed = [small, tall].map((size) => ({ room: freeBox(size, free), seen: glass(part, fitTo(part, size, free, 0, MAX_K)) }));
  check('another shows that part whole, as large as it fits', framed.every(({ room, seen }) => inside(seen, room) && Math.min(room.w - seen.w, room.h - seen.h) < 0.01), JSON.stringify(framed));
  const to = fitTo(part, small, free, 0, MAX_K);
  const [card, legend] = [{ x: 16, y: 122, w: 344, h: 84 }, { x: 574, y: 414, w: 230, h: 230 }];
  /** A thing on the drawing that is at this place on the glass. */
  const thing = (x: number, y: number): Box => ({ x: (x - to.x) / to.k, y: (y - to.y) / to.k, w: 80 / to.k, h: 60 / to.k });
  const moved = (b: Box) => {
    const c = leastClear(to, [b], small, free, () => [card, legend])!;
    const seen = glass(b, c);
    const clear = [card, legend].every((o) => seen.x >= o.x + o.w || seen.x + seen.w <= o.x || seen.y >= o.y + o.h || seen.y + seen.h <= o.y);
    return `${Math.round(c.x - to.x)},${Math.round(c.y - to.y)} ${c.k === to.k && clear && inside(seen, freeBox(small, free))}`;
  };
  const places = [thing(400, 300), thing(100, 170), thing(-30, 300), thing(600, 420)].map(moved);
  check('what was read stands in the free canvas, clear of the card and the legend, by the least move that gets it there', places.join(' ') === '0,0 true 0,50 true 44,0 true 0,-80 true', places.join(' '));

  // Several things at once: the two ends of a question with what lies between them.
  const seen = (boxes: Box[], c: { x: number; y: number; k: number } | null) => !!c && boxes.every((b) => {
    const g = glass(b, c);
    return inside(g, freeBox(small, free)) && [card, legend].every((o) => g.x >= o.x + o.w || g.x + g.w <= o.x || g.y >= o.y + o.h || g.y + g.h <= o.y);
  });
  const over = () => [card, legend];
  const [apart, edge, wideApart] = [[thing(400, 150), thing(420, 300)], [thing(300, 230), thing(780, 230)], [thing(-400, 230), thing(900, 230)]];
  const still = bring(to, () => apart, small, free, over);
  check('two ends that stand in sight leave the camera as it is', still === to);
  const slid = bring(to, () => edge, small, free, over);
  check('one that is cut at the edge brings both in by a move alone', seen(edge, slid) && slid!.k === to.k, JSON.stringify(slid));
  const drawn = bring(to, () => wideApart, small, free, over, 0.3);
  check('two that the room cannot hold are drawn smaller by the least that holds them, and by no more than is let', seen(wideApart, drawn) && drawn!.k < to.k && !seen(wideApart, bring({ ...drawn!, k: drawn!.k / 0.97 }, () => wideApart, small, free, over)) && bring(to, () => wideApart, small, free, over, 0.9) === null, JSON.stringify(drawn));

  // What stays whole on the way into a comparison.
  const { staysWhole } = await import('../src/workspace/camera');
  const [fit, aside, hand] = [{ x: 24, y: 156, k: 0.61 }, { x: 364, y: 118, k: 0.61 }, { x: -106, y: 196, k: 0.61 }];
  const push = { from: fit, to: aside };
  check('a fitted drawing stays fitted, and one that a panel pushed is fitted again as a comparison begins', staysWhole(fit, fit, null, false) && staysWhole(aside, fit, push, true) && !staysWhole(aside, fit, push, false));
  check('a view a person set stays theirs, a pushed one among them', !staysWhole(hand, fit, null, true) && !staysWhole(hand, fit, push, true) && !staysWhole(aside, fit, { from: hand, to: aside }, true) && !staysWhole(fit, null, null, true));
}
{
  // A pin on its way when another project opens goes to the project it was saved in, and shows there only.
  const { setOpenProjectId } = await import('../src/lib/project');
  const S = () => useStore.getState();
  const was = S();
  const real = globalThis.fetch;
  const rows: Record<string, Map<string, unknown>> = { first: new Map(), second: new Map() };
  const waiting: (() => void)[] = [];
  const sent: string[] = [];
  let shut = true;
  globalThis.fetch = (async (_url: string, init?: RequestInit) => {
    const project = new Headers(init?.headers).get('X-OpenFerment-Project')!;
    if (init?.method !== 'PUT') return new Response(JSON.stringify({ ...EMPTY_STATE, pins: [...rows[project].values()] }));
    sent.push(project);
    if (shut) await new Promise<void>((go) => waiting.push(go));
    const { value } = JSON.parse(String(init.body)) as { value: Pin };
    rows[project].set(value.id, value);
    return new Response(JSON.stringify({ kind: 'pins', id: value.id, value }));
  }) as typeof fetch;
  /** What a page that loads in a project does with what this browser still owes. */
  const load = async (project: string) => {
    setOpenProjectId(project);
    useStore.setState({ projectId: project, pins: [], stateSeen: null });
    await S().hydrateProjectState();
  };
  const settle = () => new Promise((go) => setTimeout(go, 5));
  const here = () => S().pins.map((p) => p.id).join();
  const stop = watchProjectRows();
  try {
    useStore.setState({ stateOutbox: [], stateLegacy: null });
    await load('first');
    S().keepPin({ id: 'pin-late', kind: 'pin', title: 'A placeholder pin', flowsheetId: 'rec-1', refs: ['unit:E1', 'loop:water'], loop: 'water', by: 'Ada', at: AT });
    await settle();
    await load('second');
    const during = [here(), S().stateOutbox.map((x) => x.project).join()].join('/');
    shut = false;
    waiting.forEach((go) => go());
    await settle();
    const after = [here(), S().stateOutbox.length].join('/');
    await load('first');
    check('a pin still on its way when another project opens lands in its own, shows in no other, and is there on the way back',
      sent.every((p) => p === 'first') && during === '/first' && after === '/0' && rows.second.size === 0 && rows.first.size === 1 && here() === 'pin-late', JSON.stringify({ sent, during, after, back: here() }));
  } finally {
    stop();
    globalThis.fetch = real;
    setOpenProjectId(was.projectId);
    useStore.setState(was, true);
  }
}

// ── the scale stage ────────────────────────────────────────────────────
//
// The views are on one line of metres. A hand that magnifies goes through each of them in turn, comes back through
// the same ones, and never flickers between two where they meet; the way home is the sheet exactly as it was left.
{
  const scale = await import('../src/workspace/scale/ladder');
  type Ladder = import('../src/lib/scales').ScaleLadder;
  type Stop = import('../src/lib/scales').ScaleStop;
  const rung = (id: string, path: Stop['path'], direction: Stop['direction'], view: Stop['view'], metres: number | null, features: number[] = []): Stop => ({
    id, path, direction, view, label: id, standing: 'record', ref: null, parent: null,
    span: metres === null ? null : { metres, words: `${metres} m`, basis: 'recorded' },
    features: features.map((m, i) => ({ key: `f${i}`, label: `f${i}`, metres: m, ref: null, words: '' })),
    resolution: null, facts: [], source: 'a placeholder', sourceUrl: null, date: null, scope: null, words: '', data: { view } as Stop['data'],
  });
  const paths = (['site', 'construction', 'contents', 'calculation'] as const).map((key) => ({ key, label: key, question: '' }));
  const ladder: Ladder = {
    recordId: 'run-a', focus: { ref: 'unit:V1', label: 'V1' }, sited: true, paths,
    stops: [
      rung('sheet', 'site', 'here', 'sheet', null),
      rung('fence', 'site', 'out', 'fence', null), rung('yard', 'site', 'out', 'map', 900), rung('basin', 'site', 'out', 'map', 5e4),
      rung('air-reading', 'site', 'out', 'context', null), rung('atmosphere', 'site', 'out', 'atmosphere', 1e6), rung('earth', 'site', 'out', 'earth', 1.27e7),
      rung('vessel', 'construction', 'in', 'vessel', 20), rung('internals', 'construction', 'in', 'internals', 0.6), rung('wall', 'construction', 'in', 'wall', 0.01),
      rung('metal', 'construction', 'in', 'material', null), rung('crystal', 'construction', 'in', 'material', 3e-10),
      rung('stream', 'contents', 'in', 'stream', null), rung('molecule', 'contents', 'in', 'molecule', 3e-10),
    ],
    skipped: [{ path: 'calculation', label: 'Calculation', why: 'No value is open.' }],
  };
  /** A hand that magnifies by even steps from one end of a route, as the stage follows it: the views it passes. */
  const walk = (route: Stop[], from: string, way: -1 | 1): string[] => {
    const seen = [from];
    let at = route.find((x) => x.id === from)!;
    let glass = scale.metresOf(at) ?? 1;
    for (let i = 0; i < 4000; i++) {
      glass = scale.metresOf(at) === null ? glass * (way > 0 ? 1.03 : 1 / 1.03) : glass * (way > 0 ? 1 / 1.03 : 1.03);
      const by = scale.crossed(route, at.id, scale.metresOf(at) === null ? { zoom: glass } : { span: glass });
      if (!by) continue;
      const next = scale.beside(route, at.id, by)!;
      // Two sizes keep the glass as it is; a view without one opens whole.
      glass = scale.metresOf(next) === null ? 1 : scale.metresOf(at) === null ? scale.metresOf(next)! : glass;
      at = next;
      seen.push(at.id);
      if (at.direction === 'here') break;
    }
    return seen;
  };
  const down = scale.routeOf(ladder, 'construction');
  check('a route runs from the widest view through the sheet to the smallest, a view without a size by its kind', down.map((x) => x.id).join() ===
    'earth,atmosphere,air-reading,basin,yard,fence,sheet,vessel,internals,wall,metal,crystal', down.map((x) => x.id).join());
  check('a hand passes every view on the way in to the sheet, and the same ones back out',
    walk(down, 'earth', 1).join() === 'earth,atmosphere,air-reading,basin,yard,fence,sheet' && walk(down, 'fence', -1).join() === 'fence,yard,basin,air-reading,atmosphere,earth', `${walk(down, 'earth', 1)} | ${walk(down, 'fence', -1)}`);
  check('and every view inside a unit, both ways', walk(down, 'vessel', 1).join() === 'vessel,internals,wall,metal,crystal' && walk(down, 'crystal', -1).join() === 'crystal,metal,wall,internals,vessel,sheet',
    `${walk(down, 'vessel', 1)} | ${walk(down, 'crystal', -1)}`);

  // A hand goes only where views run on into each other. Everything else is a press.
  const built = new Set(['vessel', 'internals', 'wall']);
  const same = (a: Stop, b: Stop) => built.has(a.id) && built.has(b.id);
  const byHand = (id: string, path: Stop['path'] = 'construction') => scale.handRoute(scale.routeOf(ladder, path), id, same).map((x) => x.id).join();
  check('a hand on the fence or inside a unit goes along one unbroken way, from the map to the wall', byHand('fence') === 'the-map,fence,sheet,vessel,internals,wall' && byHand('wall') === byHand('fence'), `${byHand('fence')} | ${byHand('wall')}`);
  check('the air, the planet, a crystal and a molecule open by a press alone', ['atmosphere', 'earth', 'yard', 'crystal', 'metal'].every((id) => byHand(id) === id) && byHand('stream', 'contents') === 'the-map,fence,sheet,stream' && byHand('molecule', 'contents') === 'molecule', ['atmosphere', 'crystal'].map((x) => byHand(x)).join(' | '));
  check('past the fence a press goes to the map, and from the planet back towards the plant', scale.pressed(down, 'fence', -1)?.id === 'the-map' && scale.pressed(down, 'earth', 1)?.id === 'atmosphere' && scale.pressed(down, 'earth', -1) === null);

  const meets = down.flatMap((wide, i) => {
    const near = down[i + 1];
    return near && scale.metresOf(wide) !== null && scale.metresOf(near) !== null ? [{ wide, near, out: scale.edgeSpan(down, near.id, -1)!, back: scale.edgeSpan(down, wide.id, 1)! }] : [];
  });
  check('two views meet between their sizes, and the way out is wider than the way back by the lag', meets.length === 4 &&
    meets.every((m) => m.back > scale.metresOf(m.near)! && m.out < scale.metresOf(m.wide)! && Math.abs(m.out / m.back - scale.LAG) < 1e-9), JSON.stringify(meets.map((m) => [m.near.id, m.wide.id, m.back, m.out])));
  const changes_ = meets.map((m) => {
    let at = m.near;
    let n = 0;
    for (let i = 0; i < 40; i++) {
      const by = scale.crossed(down, at.id, { span: (i % 2 ? 1.12 : 1 / 1.12) * Math.sqrt(m.out * m.back) * Math.sqrt(scale.LAG) });
      if (by) (n += 1), (at = scale.beside(down, at.id, by)!);
    }
    return n;
  });
  check('a hand that trembles where two views meet changes the view once', changes_.every((n) => n === 1), changes_.join());

  const flat = { ...ladder, stops: ladder.stops.filter((x) => !['yard', 'basin', 'air-reading', 'internals'].includes(x.id)) };
  const bare = scale.routeOf(flat, 'construction');
  check('a record that lacks a view passes straight to the next one it holds', walk(bare, 'earth', 1).join() === 'earth,atmosphere,fence,sheet' && walk(bare, 'vessel', 1).join() === 'vessel,wall,metal,crystal',
    `${walk(bare, 'earth', 1)} | ${walk(bare, 'vessel', 1)}`);
  check('a path the record cannot fill says why, and an open one says nothing', scale.whyNot(ladder, 'calculation') === 'No value is open.' && scale.whyNot(ladder, 'contents') === null && !scale.hasPath(ladder, 'calculation'));
  check('a held view goes past where the next one would have taken over', scale.boundsFor(down, 'vessel', false).least < 1e-9 && scale.boundsFor(down, 'vessel', false).most > 1e12);
  const { nearestWall } = await import('../src/workspace/scale/inward/world');
  const shellAt = (x: number, lying: boolean, wall: number | null) => ({ x, up: 1, length: 10, radius: 2, wall, lying, trays: [] });
  const wallsOf = (shells: unknown[]) => ({ shells }) as unknown as Parameters<typeof nearestWall>[0];
  const [one, two] = [wallsOf([shellAt(0, false, 0.1)]), wallsOf([shellAt(0, false, null), shellAt(20, false, 0.1)])];
  const spot = (w: typeof one, x: number, up: number) => { const a = nearestWall(w, { x, up }); return `${a.x.toFixed(2)},${a.up.toFixed(2)},${a.beyond}`; };
  check('from any place the nearest metal is found, on either side, within the shell’s height, and a place outside is told from one inside',
    spot(one, 9, 5) === '2.10,5.00,true' && spot(one, -9, 50) === '-2.10,11.00,true' && spot(one, -1, 3) === '-2.00,3.00,false' && spot(one, 2.05, 3) === '2.05,3.00,false'
      && spot(two, 0, 3) === '17.90,3.00,false' && spot(wallsOf([shellAt(0, true, 0.1)]), 0, -4) === '0.00,-1.10,true', [spot(one, 9, 5), spot(one, -9, 50), spot(two, 0, 3)].join(' '));
  check('the last view of a path stops while the smallest thing it draws is still on the glass', scale.boundsFor(down, 'crystal', true).least >= 0.5 * Math.min(scale.metresOf(down[down.length - 1])!, ...down[down.length - 1].features.map((x) => x.metres)));
  const across = (path: Stop['path'], span: number | null) => scale.landing(ladder, path, span);
  check('a change of path keeps the glass where the new one has a size near it, and opens on its first view where it has none',
    across('contents', 5e-10)?.stop.id === 'molecule' && across('contents', 5e-10)?.near === true && across('contents', 20)?.stop.id === 'stream' && across('site', 20)?.stop.id === 'fence' && across('construction', null)?.stop.id === 'vessel' && across('calculation', 1) === null);
  const empty = (id: string, span: number) => scale.emptyBetween(down, id, span);
  check('a wide gap in the record is told from both its sides, past a view without a length, and nowhere else',
    empty('wall', 1e-4)?.from === 0.01 && empty('wall', 1e-4)?.to === 3e-10 && empty('wall', 1e-4)?.way === 1 && empty('crystal', 1e-7)?.way === -1 && empty('wall', 0.009) === null && empty('vessel', 3) === null && empty('metal', 1e-5) === null,
    JSON.stringify([empty('wall', 1e-4), empty('crystal', 1e-7)]));
  check('a length is said in the unit a person would use', [scale.lengthWords(21.812), scale.lengthWords(0.0111125), scale.lengthWords(3.12e-10), scale.lengthWords(1.2756e7), scale.lengthWords(1.496e11), scale.lengthWords(0)].join() ===
    '21.8 m,11.1 mm,0.312 nm,12,800 km,150 million km,0 m', [scale.lengthWords(21.812), scale.lengthWords(0.0111125), scale.lengthWords(3.12e-10), scale.lengthWords(1.2756e7), scale.lengthWords(1.496e11), scale.lengthWords(0)].join());
  const { sizeWords } = await import('../src/workspace/scale/words');
  const sizes = ['71.5604 ft, 21.81 m.', '0.4375 in, 11.11 mm.', '450 mm', 'Height: 1,234.567 ft'].map(sizeWords);
  check('a size of the service’s is written with the figures of the drawing and no full stop', sizes.join('|') === '71.56 ft, 21.81 m|0.4375 in, 11.11 mm|450 mm|Height: 1,235 ft', sizes.join('|'));
  const { firstSentences } = await import('../src/workspace/scale/inward/ink');
  // With no page to measure in, a letter counts for half its size.
  const note = ['Heads are drawn by custom. The record states no shape for them.', 'The feed stands on its stage.'];
  const told = [60, 34, 18].map((letters) => firstSentences(note, 10, letters * 5, 2).join(' '));
  check('a note at the foot of a drawing keeps to two lines, in whole sentences', told[0] === note.join(' ') && told[1] === note[0] && told[2] === 'Heads are drawn by custom.', told.join(' | '));
  const { rowsOf } = await import('../src/workspace/scale/inward/Plate');
  const readings = ['Mass flow', 'Molar flow', 'Volumetric flow', 'Temperature', 'Pressure', 'Enthalpy flow'].map((label) => ({ label, text: '1,234 kmol/h', note: '', title: label }));
  const plates = [900, 420, 300].map((w) => rowsOf(readings, w).map((r) => r.length));
  check('a plate holds every reading, on as many lines as its width asks for', plates.every((r) => r.reduce((n, x) => n + x, 0) === 6) && plates.map((r) => r.length).join() === '1,2,3', JSON.stringify(plates));
  const tens = scale.ticks(-3.5, 3).map((t) => Math.log10(t.at));
  check('the ruler marks each power of ten in its range', tens.length === 7 && tens.every((e, i) => Math.abs(e - (i - 3)) < 1e-9), tens.join());

  // The store, over a stand-in service.
  const { useScale } = await import('../src/workspace/scale/store');
  const { useSheet } = await import('../src/workspace/state');
  const real = globalThis.fetch;
  const asked: string[] = [];
  globalThis.fetch = (async (url: string) => (asked.push(String(url)), new Response(JSON.stringify(ladder), { headers: { 'Content-Type': 'application/json' } }))) as typeof fetch;
  const before = useSheet.getState();
  const unit: import('../src/lib/sheet').FlowsheetSheet = {
    recordId: 'run-a', title: 'A placeholder plant', source: '', origin: 'run', runId: null, plant: null, configuration: null, scenarioId: null, scenarioTitle: null, simulator: null, sffVersion: null,
    provenance: null, runnable: false, notRunnable: null, valid: true, areas: [], components: [], findings: [], mainRoute: null, recycles: [], results: [], streams: [], units: [], loops: [],
  };
  const Z = () => useScale.getState();
  const still = () => JSON.stringify(Object.entries(useSheet.getState()).filter(([, v]) => typeof v !== 'function' && !(v instanceof Set)));
  try {
    useSheet.setState({ project: 'proof', sheet: unit });
    const left = still();
    await Z().open({ ref: 'unit:V1', way: 'in', path: 'construction' });
    check('a look inside opens the first view of the path, asked for by its ref', Z().stop === 'vessel' && asked.length === 1 && asked[0].endsWith('/api/flowsheets/run-a/scales?ref=unit%3AV1'), `${Z().stop} ${asked}`);
    /** A hand that brings the glass to a width in one turn, its own gesture each time. */
    let hand = 0;
    const span = (metres: number, id = (hand -= 1)) => Z().zoom({ x: 0, y: 0 }, Z().cam.span / metres, { id, at: performance.now(), coasting: false });
    // The placeholder draws nothing of its trays, so the hand holds there, and a press goes on.
    span(0.004);
    const unseen = Z().stop === 'vessel' && Z().cam.span > 1;
    Z().to('internals');
    const [near, kept] = [Z().stop, Z().cam.span];
    check('the glass goes on into nothing that is out of sight, a press goes there, and the step is on the trail', unseen && near === 'internals' && Z().trail.length === 1, `${near} ${kept}`);
    Z().setAuto(false);
    for (const m of [1e-9, 1e6, 0.5]) span(m);
    check('a held view stays through every size', Z().stop === 'internals' && Math.abs(Z().cam.span - 0.5) < 1e-9);
    span(2e7);
    Z().setAuto(true);
    check('Auto taken up again goes to the view that belongs at that width, and Back returns', Z().stop === 'earth' && Z().trail.length === 2, String(Z().stop));
    Z().back();
    Z().fit();
    Z().to('earth');
    Z().setPath('contents');
    check('a jump and a change of path are steps Back retraces', Z().stop === 'stream' && Z().landed === 'contents opens on stream.', String(Z().stop));
    Z().back();
    const one = Z().stop;
    Z().back();
    const two = Z().stop;
    Z().back();
    check('one at a time, to the view that was opened first', one === 'earth' && two === 'internals' && Z().stop === 'vessel' && Z().trail.length === 0, `${one} ${two} ${Z().stop}`);
    Z().to('atmosphere');
    useSheet.setState({ side: 'postdoc', sideOpen: !useSheet.getState().sideOpen });
    Z().close();
    check('the way home gives back the sheet exactly as it was left', Z().stop === null && still() === left);
    await Z().open({ ref: null, way: 'out' });
    check('the plant opens on its fence, with the ladder of the plant', Z().stop === 'fence' && asked.length === 2 && !asked[1].includes('ref='), `${Z().stop} ${asked[1]}`);
    useSheet.setState({ project: 'another', sheet: null });
    check('another project takes the ladder, the trail and the view with it', Z().stop === null && Z().ladder === null && Z().trail.length === 0 && Z().project === 'another');

    // Answers held at the interface and let through in any order, each a success or a failure.
    const door = new Map<string, { ok: () => void; fail: () => void }>();
    globalThis.fetch = ((url: string) =>
      new Promise<Response>((yes) => {
        const ref = new URL(String(url), 'http://x').searchParams.get('ref') ?? 'plant';
        const own = { ...ladder, focus: { ref, label: ref } };
        door.set(`${/flowsheets\/([^/]+)/.exec(String(url))![1]} ${ref}`, {
          ok: () => yes(new Response(JSON.stringify(own), { headers: { 'Content-Type': 'application/json' } })),
          fail: () => yes(new Response(JSON.stringify({ detail: `No views of ${ref}.` }), { status: 422, headers: { 'Content-Type': 'application/json' } })),
        });
      })) as typeof fetch;
    const settle = () => new Promise((r) => setTimeout(r, 5));
    const answer = async (what: string, how: 'ok' | 'fail' = 'ok') => {
      await settle();
      door.get(what)![how]();
      await settle();
    };
    const V = (id: string) => ({ id, type: 'Placeholder', area: 'A', symbol: 'unknown', connected: true, method: null, note: null, duty: null, values: [], costs: { purchase: [], other: [] }, findings: [], reactions: [], thermo: [] }) as unknown as import('../src/lib/sheet').SheetUnit;
    const plantOf = (recordId: string) => ({ ...unit, recordId, units: [V('V1'), V('V2')] });
    let n = 0;
    /** A fresh record, so no ladder is held for it yet. */
    const start = (project = 'late') => {
      door.clear();
      const recordId = `run-${++n}`;
      useSheet.setState({ project, sheet: plantOf(recordId), recordId, scope: { area: null, grouped: false }, sel: null, value: null, past: [], cams: {} });
      return recordId;
    };
    const S = () => useSheet.getState();
    const quiet = () => Z().stop === null && !Z().loading && Z().coming === null && Z().problem === null && Z().trail.length === 0;
    const look = (id: string) => (S().goTo(`unit:${id}`), Z().open({ way: 'in' }));

    let rec = start();
    void look('V1');
    const waits = Z().loading && /V1/.test(Z().coming ?? '');
    S().goTo('unit:V2');
    const called = quiet();
    const steps = S().past.length;
    await answer(`${rec} unit:V1`);
    check('a view asked for of one unit opens nothing once a person has gone to another: the sheet, its steps back and the wait stay as they are',
      waits && called && quiet() && S().sel === 'unit:V2' && S().past.length === steps, `${waits} ${called} ${Z().stop} ${S().sel} ${S().past.length}/${steps}`);

    rec = start();
    void look('V1');
    void look('V2');
    await answer(`${rec} unit:V1`);
    const held = Z().loading && Z().stop === null;
    await answer(`${rec} unit:V2`);
    check('of two views asked for, the first answer ends no wait and the second opens with its own name home', held && !Z().loading && Z().focus === 'unit:V2' && Z().ladder?.focus?.ref === 'unit:V2' && Z().home.ref === 'unit:V2' && /V2/.test(Z().home.words) && Z().trail.length === 0,
      JSON.stringify([held, Z().focus, Z().home]));
    Z().close();
    check('and Return comes back to that unit', S().sel === 'unit:V2' && Z().stop === null);

    for (const how of ['ok', 'fail'] as const) {
      rec = start();
      void look('V1');
      void look('V2');
      await answer(`${rec} unit:V2`);
      const shown = JSON.stringify([Z().stop, Z().focus, Z().home, Z().trail.length, Z().move.n]);
      await answer(`${rec} unit:V1`, how);
      check(`an older answer that comes after a newer view changes nothing: ${how === 'ok' ? 'a success' : 'a failure'}`, JSON.stringify([Z().stop, Z().focus, Z().home, Z().trail.length, Z().move.n]) === shown && Z().problem === null && !Z().loading, `${shown} ${Z().problem}`);
      Z().close();
    }

    rec = start();
    void look('V1');
    void look('V2');
    void look('V1');
    await answer(`${rec} unit:V2`, 'fail');
    const mute = Z().loading && Z().problem === null;
    await answer(`${rec} unit:V1`);
    check('from one unit to another and back, the last question is the one answered', mute && Z().focus === 'unit:V1' && Z().home.ref === 'unit:V1' && Z().trail.length === 0 && Z().problem === null, `${mute} ${Z().focus}`);
    Z().close();

    rec = start();
    void look('V1');
    const off = Z().callOff();
    await answer(`${rec} unit:V1`, 'fail');
    check('a view called off opens nothing and says nothing, and with none on its way there is none to call off', off && quiet() && !Z().callOff() && S().sel === 'unit:V1');
    void look('V1');
    await settle();
    await answer(`${rec} unit:V1`, 'fail');
    check('the failure of the last view asked for is said', Z().problem === 'No views of unit:V1.' && !Z().loading && Z().stop === null, String(Z().problem));

    rec = start();
    void look('V1');
    const gone = rec;
    rec = start();
    await settle();
    const run2 = quiet();
    void look('V1');
    start('elsewhere');
    await settle();
    check('another run and another project each call off the view asked for before', run2 && quiet() && gone !== rec && Z().project === 'elsewhere', `${run2} ${Z().loading} ${Z().project}`);

    rec = start();
    void look('V1');
    S().setCam({ x: 5, y: 6, k: 2 } as never);
    await answer(`${rec} unit:V1`);
    // The drawing lies still beneath the view, and writes where it came to rest a moment after the view has opened.
    S().setCam({ x: 5, y: 6, k: 3 } as never);
    Z().close();
    check('a drawing moved by hand while a view is read is the place Return comes back to', JSON.stringify(S().cams).includes('"k":3'), JSON.stringify(S().cams));

    rec = start();
    void look('V1');
    await answer(`${rec} unit:V1`);
    const [first, deep] = [Z().stop, Z().ladder];
    void Z().open({ ref: 'stream:s1', path: 'contents' });
    Z().closer();
    const moved = Z().stop;
    await answer(`${rec} stream:s1`);
    check('on the stage, a step made while a further view is read stands, and the late one leaves the trail alone', moved !== first && Z().stop === moved && Z().ladder === deep && Z().trail.length === 1 && !Z().loading, `${first} ${moved} ${Z().stop} ${Z().trail.length}`);
    void Z().open({ ref: 'stream:s2', path: 'contents' });
    S().goTo('unit:V2');
    await answer(`${rec} stream:s2`);
    check('and a step on the sheet puts the stage away for good', quiet() && S().sel === 'unit:V2');
  } finally {
    globalThis.fetch = real;
    useSheet.setState(before, true);
  }
}
{
  // What a person stores of the plant's surroundings goes to the project the way a pin does.
  const { draftProblems, emptyDraft, recordOf: contextRecordOf } = await import('../src/lib/contexts');
  const { readNumber } = await import('../src/lib/numbers');
  const S = () => useStore.getState();
  const was = S().contexts;
  const draft = { ...emptyDraft('site'), name: 'A placeholder yard', source: 'A placeholder survey', span: '1,200', spanUnit: 'm', latitude: '−10.5', longitude: '20', standing: 'assumed' as const, readings: [{ label: 'Mean air temperature', value: '9.5', unit: 'degC', period: '' }] };
  const row = contextRecordOf(draft, 'ctx-1', 'A. Placeholder', '2026-12-01T00:00:00Z');
  check('a context record keeps the numbers its form was given, each with its unit', row.span?.value === 1200 && row.span.unit === 'm' && row.latitude === -10.5 && row.readings?.[0].value === 9.5 && row.readings[0].unit === 'degC' && row.standing === 'assumed' && row.by === 'A. Placeholder', JSON.stringify(row));
  const wants = Object.keys(draftProblems(emptyDraft('site')));
  check('and is held back until it has a name, a source and an answer on its standing', ['name', 'source', 'standing'].every((k) => wants.includes(k)) && Object.keys(draftProblems(draft)).length === 0, wants.join());
  check('a number is read as one, and words are none', readNumber('1,200') === 1200 && readNumber('−3.5') === -3.5 && Number.isNaN(readNumber('about 3')) && Number.isNaN(readNumber('')));
  check('a comma that groups no thousands is refused', ['0,128', '1234,567', '-0,125', '1,20'].every((t) => Number.isNaN(readNumber(t))) && readNumber('51,507,000') === 51507000);
  check('and the form says so before it keeps a size', !!draftProblems({ ...emptyDraft('city'), name: 'A', source: 'B', span: '0,125' }).span);
  const moved = changes({ ...EMPTY_STATE, contexts: [row] }, { ...EMPTY_STATE, contexts: [] }, 'p', 'A. Placeholder');
  check('a record taken away is one write, and a load brings back what the project keeps', moved.length === 1 && moved[0].kind === 'contexts' && moved[0].id === 'ctx-1' && applyEntries({ ...EMPTY_STATE, contexts: [row] }, moved).contexts.length === 0, JSON.stringify(moved));
  S().applyProjectState({ ...EMPTY_STATE, contexts: [row] });
  check('the project’s context records load into the page', S().contexts.length === 1 && S().contexts[0] === row);
  useStore.setState({ contexts: was });
  check('the subscriber that sends the project’s rows compares its context records', readFileSync(join(import.meta.dirname, '../src/store.ts'), 'utf8').includes('s.contexts === prev.contexts'));
}

// ── how things move ────────────────────────────────────────────────────
// Springs, coasting, soft ends and a hand's speed (src/lib/motion.ts).
{
  const { coasted, MOTION, SHIPPED, soft, sound, Speed, spring, unsoft } = await import('../src/lib/motion');
  const at = (to: number, v: number, t: number, s = MOTION.settle) => spring(s, 0, v, to, t);
  check('motion: a spring starts where it was let go, at the speed it was let go at, and stands at its end', at(1, 3, 0).x === 0 && at(1, 3, 0).v === 3 && Math.abs(at(1, 3, 1.5).x - 1) < 1e-6);
  const way = Array.from({ length: 100 }, (_, i) => at(1, 0, i / 100).x);
  check('motion: the spring of a view goes there with no swing past it', way.every((x, i) => x <= 1 + 1e-9 && (!i || x >= way[i - 1] - 1e-9)));
  const [half, whole] = [at(1, 2, 0.05), at(1, 2, 0.1)];
  const then = spring(MOTION.settle, half.x, half.v, 1, 0.05);
  check('motion: a spring taken up again in the middle goes on as if it had been left alone', Math.abs(then.x - whole.x) < 1e-9 && Math.abs(then.v - whole.v) < 1e-9);
  const swings = Array.from({ length: 200 }, (_, i) => spring(MOTION.give, 1, 0, 0, i / 200).x);
  check('motion: the way back from an end swings past it by a hair, and stands', Math.min(...swings) < 0 && Math.min(...swings) > -0.05 && Math.abs(swings[199]) < 1e-3);
  check('motion: a coast slows by itself, and goes as far as its speed says', coasted(1, 100).gone < 100 && coasted(1, 5000).v < 0.001 && Math.abs(coasted(1, 1e5).gone - -1 / Math.log(MOTION.coast)) < 1e-6);
  check('motion: an end gives less the further it is pushed, never the whole glass, and says what push it shows', soft(100, 800) < 100 * MOTION.soft && soft(1e6, 800) < 800 && soft(-60, 800) === -soft(60, 800) && Math.abs(unsoft(soft(240, 800), 800) - 240) < 1e-6);
  const hand = new Speed();
  for (let i = 0; i <= 6; i++) hand.add(i * 16, 8);
  check('motion: a hand let go in motion has the speed of its last moments, and one that rested has none', Math.abs(hand.read(96).x - 0.5) < 0.05 && hand.read(300).x === 0);
  const notch = new Speed();
  for (const part of [0.11, 0.06, 0.05, 0.03]) notch.add(40, part);
  const lone = notch.read(40).x;
  notch.add(100, 0.25);
  check('motion: a notch of a wheel, taken in several frames, has no speed of its own, and two close together have', lone === 0 && Math.abs(notch.read(100).x - 0.25 / 60) < 1e-9);
  check('motion: a kept sheet gives only numbers that can be used', JSON.stringify(sound({ coast: 1.2, travel: 3, settle: { response: -1, damping: 1 }, restMs: Number.NaN })) === '{"travel":3}' && MOTION.travel === SHIPPED.travel);
}

// ── a hand's gestures ──────────────────────────────────────────────────
// One reading of the wheel, the trackpad and the fingers for every surface (src/lib/gesture.ts).
{
  const { readWheel, RESTING, Fingers, Pressure, THROUGH } = await import('../src/lib/gesture');
  type Way = [dx: number, dy: number, at: number, pinch?: boolean, mode?: number];
  const play = (turns: Way[]) => {
    let run = RESTING;
    return turns.map(([dx, dy, at, pinch = false, mode = 0]) => {
      const r = readWheel(run, { dx, dy, at, pinch, mode });
      run = r.run;
      return r.turn;
    });
  };
  const ids = (turns: Way[]) => new Set(play(turns).map((t) => t.id)).size;
  const slant: Way[] = Array.from({ length: 24 }, (_, i) => [i % 2 ? 9 : 7, i % 2 ? 7 : 8, i * 16]);
  check('a slide at a slant does one thing from where its way is settled', new Set(play(slant).slice(4).map((t) => t.way)).size === 1);
  check('a slide that is all but sideways pans, though its first turns lean the other way', play([[-1, 2, 0], [-6, 5, 16], [-9, 4, 32], [-9, 10, 48], [-9, 12, 64]]).slice(2).every((t) => t.way === 'pan'));
  check('a turn of the wheel after a rest sets out anew', play([[30, 0, 0], [0, 30, 100], [0, 30, 600]]).map((t) => t.way).join(' ') === 'pan pan zoom' && ids([[0, 30, 0], [0, 30, 600]]) === 2);
  // Fingers leave the pad and the run dies away over half a second.
  const fling: Way[] = [...[8, 24, 46, 60, 52], ...Array.from({ length: 30 }, (_, i) => 44 * Math.pow(0.9, i))].map((v, i) => [0, v, i * 16]);
  const flung = play(fling);
  check('a run that dies away is one gesture, and its tail is known for one', new Set(flung.map((t) => t.id)).size === 1 && !flung.slice(0, 5).some((t) => t.coasting) && flung.slice(14).every((t) => t.coasting));
  const turnedBack = play([...fling.slice(0, 12), [0, -6, 12 * 16], [0, -20, 13 * 16]]);
  check('a turn back is a new gesture in the event that makes it, and goes the other way at once', turnedBack[12].id === turnedBack[11].id + 1 && turnedBack[12].ln > 0 && !turnedBack[12].coasting);
  check('a stray event of under a pixel turns nothing round', ids([...fling.slice(0, 12), [0, -0.4, 12 * 16], [0, 9, 13 * 16]]) === 1);
  // The page is held up for 300 ms as the view a flick opened is laid out: what dwindles after it is the same flick.
  const paused = (has: boolean) => {
    let run = RESTING;
    for (const [dx, dy, at] of fling.slice(0, 14)) run = readWheel(run, { dx, dy, at, mode: 0, pinch: false }).run;
    const next = (dy: number) => readWheel(run, { dx: 0, dy, at: run.at + 300, mode: 0, pinch: false }, has).run.id - run.id;
    return [next(run.last * 0.9), next(run.last * 3), next(-6)].join();
  };
  check('a flick held up by the view it opened stays one flick, and a stronger push or a turn back after the pause is a new one', paused(true) === '0,1,1' && paused(false) === '1,1,1', `${paused(true)} ${paused(false)}`);
  const again = play([...fling.slice(0, 20), [0, 40, 20 * 16], [0, 60, 21 * 16]]);
  check('a fresh push in the middle of a run that dies away is a gesture of its own', again[20].id === again[19].id + 1 && !again[20].coasting);
  // A browser that is busy hands over two events as one, twice the size of its neighbours.
  const merged = (one: (i: number) => number, n: number): Way[] => Array.from({ length: n }, (_, i) => [0, i % 5 === 4 ? 2 * one(i) : one(i), i * 16]);
  check('two events that come as one leave a steady run one gesture', ids(merged(() => 60, 40)) === 1);
  check('and a run that dies away', ids(merged((i) => 60 * Math.pow(0.93, i), 40)) === 1);
  const [px, line, pinch, small] = [play([[0, 32, 0]]), play([[0, 2, 0, false, 1]]), play([[0, -4, 0, true]]), play([[0, 0.25, 0]])];
  check('lines and pixels turn alike, a pinch closes in, and a fraction of a pixel counts', px[0].ln === line[0].ln && pinch[0].ln > 0 && small[0].ln < 0 && small[0].ln > -0.001, `${px[0].ln} ${line[0].ln}`);
  check('there and back is the same size again', Math.abs(play(Array.from({ length: 40 }, (_, i): Way => [0, i < 20 ? 17 : -17, i * 16])).reduce((n, t) => n + t.ln, 0)) < 1e-12);

  const f = new Fingers();
  f.press(1, { x: 100, y: 100 });
  f.press(2, { x: 200, y: 100 });
  const did = f.move(2, { x: 300, y: 120 })!;
  check('two fingers are read by the place between them and how far apart they are', did.from.x === 150 && did.to.x === 200 && did.to.y === 110 && Math.abs(did.by - Math.hypot(200, 20) / 100) < 1e-12);
  f.lift(1);
  check('the finger that stays goes on as one, and a pointer that is up moves nothing', f.move(2, { x: 310, y: 120 })!.by === 1 && f.move(1, { x: 0, y: 0 }) === null);

  const p = new Pressure();
  const turn = (id: number, coasting = false) => ({ id, way: 'zoom' as const, ln: 0, dx: 0, dy: 0, coasting, at: 1e9 });
  const [one_, two_] = [p.add('a', THROUGH * 0.6, turn(-5)), p.add('a', THROUGH * 0.6, turn(-5))];
  p.clear();
  p.add('a', THROUGH * 0.9, turn(-6));
  const other = p.add('b', THROUGH * 0.6, turn(-6));
  p.clear();
  const tail = Array.from({ length: 40 }, () => p.add('a', THROUGH * 0.6, turn(-7, true))).some(Boolean);
  check('an end gives way to a push towards one place, starts again for another, and never to a dying run', !one_ && two_ && !other && !tail);
}

// ── keys, presses and slides on the sheet ───────────────────────────────
// What a hand means by what it does (src/workspace/hands.ts), and what Escape takes back (src/workspace/state.ts).
{
  const { goesOn, isDouble, keyOf } = await import('../src/workspace/hands');
  const { useSheet } = await import('../src/workspace/state');
  const key = (k: string, shiftKey = false) => keyOf({ key: k, shiftKey });
  check('Caps Lock leaves every letter its own key, and Shift goes on making another', key('S') === 's' && key('s') === 's' && key('S', true) === 'S' && key('+', true) === '+' && key('Escape') === 'Escape' && key('ArrowUp', true) === 'ArrowUp');
  check('a key held down goes on zooming and moving, and does anything else once', ['+', '=', '-', 'ArrowLeft', 'ArrowDown'].every(goesOn) && !['s', 'i', 'd', 'b', '0', 'Escape', '['].some(goesOn));

  const one = { t: 0, x: 10, y: 10 };
  check('two presses close in time and place are one double press, and a finger has more room', isDouble(one, { t: 350, x: 12, y: 11 }) && !isDouble(one, { t: 700, x: 10, y: 10 }) && !isDouble(one, { t: 90, x: 10, y: 18 }) && isDouble(one, { t: 90, x: 10, y: 18 }, true));

  const was = useSheet.getState();
  const S = () => useSheet.getState();
  try {
    const walk = { kind: 'upstream', from: 'unit:U1', title: '', words: '', unitIds: ['U1'], streamKeys: [], open: [] } as unknown as typeof was.walk;
    const asked = { a: 'unit:U1', b: null, result: null, problem: null };
    // What stands open, in the order Escape puts it away, one press each.
    const open = { reviewing: false, editing: null, tool: 'probe' as const, probing: null, drawer: 'streams' as const, choosing: false, walk, value: 'unit:U1:duty', sel: 'unit:U1', sideOpen: true, sheet: null };
    const stands = () => [S().tool === 'pick' ? '' : 'tool', S().drawer, S().walk && 'walk', S().value && 'value', S().sel && 'sel', S().sideOpen && 'panel'].filter(Boolean).join(' ');
    useSheet.setState(open);
    const steps = [stands()];
    while (steps.length < 9 && S().escape()) steps.push(stands());
    check('Escape puts away one thing at a time, and a drawer before the value under it',
      steps.join(' / ') === 'tool streams walk value sel panel / streams walk value sel panel / walk value sel panel / value sel panel / sel panel / panel / ', steps.join(' / '));
    useSheet.setState({ ...open, walk: null, drawer: 'runs', choosing: true });
    S().escape();
    check('choosing what to compare with is the first thing Escape calls off', S().drawer === null && !S().choosing && S().tool === 'probe');
    useSheet.setState({ ...open, walk: null, tool: 'probe', probing: asked, hover: 'unit:U2' });
    S().escape();
    const lit = S().hover;
    useSheet.setState({ hover: 'unit:U2' });
    S().setTool('probe');
    check('a probe called off, or begun, has no second end lit from the one before', lit === null && S().hover === null && S().drawer === 'streams', JSON.stringify({ lit, now: S().hover, drawer: S().drawer }));
  } finally {
    useSheet.setState(was, true);
  }
}

// ── a draft, its run and the comparison ─────────────────────────────────
//
// A draft holds proposed values over a run that stays as it is. Its history takes one step an edit, a run is asked for
// once, a refusal keeps every value, and two runs are compared by numbers their records state.
{
  const { useSheet, draftOf, isFinal, stageOf } = await import('../src/workspace/state');
  const { differenceOf, limitsOf, noEvidence, pairsAt } = await import('../src/workspace/compare');
  type Sheet = import('../src/lib/sheet').FlowsheetSheet;
  type Value = import('../src/lib/sheet').SheetValue;
  const W = () => useSheet.getState();
  const was = W();
  const reviewer = useStore.getState().reviewer;
  const real = globalThis.fetch;
  const sheetOf = (runId: string, plant = 'placeholder'): Sheet => ({
    recordId: `rec-${runId}`, title: 'A placeholder plant', source: '', origin: 'run', runId, plant, configuration: null, scenarioId: 'ssc-base', scenarioTitle: null, simulator: null, sffVersion: null,
    provenance: null, runnable: true, notRunnable: null, valid: true, areas: [], components: [], findings: [], mainRoute: null, recycles: [], results: [], streams: [], units: [], loops: [],
  });
  const put = (value: number, visit?: string, key = 'unit.V1.T') => W().startChange({ key, label: key, value, unit: 'K', written: 'K', base: 300, estimate: null }, visit);
  const values = () => draftOf(W())?.changes.map((c) => c.value).join();
  try {
    useStore.setState({ reviewer: 'A. Placeholder' });
    useSheet.setState({ project: 'drafts', sheet: sheetOf('r1'), recordId: 'rec-r1', drafts: {}, scenarios: [], runs: [], compare: null });
    put(301, 'keys/1');
    put(302, 'keys/1');
    put(303, 'keys/1');
    put(5, undefined, 'unit.V2.T');
    check('arrow keys pressed together are one step of the draft’s history', draftOf(W())!.past.length === 2 && values() === '303,5', `${draftOf(W())!.past.length} ${values()}`);
    W().undo();
    W().undo();
    const none = values();
    W().redo();
    check('Undo reaches the baseline and Redo leaves it again', none === '' && values() === '303', `${none} | ${values()}`);
    W().resetChange('unit.V1.T');
    check('one input put back at its baseline leaves the draft', values() === '');
    W().undo();

    // A draft under review gives the panel to whatever a person goes to next, and waits with its values.
    const vessel = (id: string) => ({ id, type: 'Placeholder', name: null, area: 'A', glyph: 'vessel', inlets: [], outlets: [], properties: [], findings: [] }) as unknown as Sheet['units'][number];
    useSheet.setState({ sheet: { ...sheetOf('r1'), units: [vessel('V1'), vessel('V2')] }, scope: { area: null, grouped: false } });
    const held = values();
    const shown = (go: () => void) => (W().set({ reviewing: true, side: 'inspector', sideOpen: true }), go(), `${W().sel} ${W().reviewing}`);
    const [found, picked, linked] = [shown(() => W().goTo('unit:V1')), shown(() => W().select('unit:V2')), shown(() => W().goTo('unit:V1', { keepReview: true }))];
    check('a unit gone to while a draft is under review takes the panel, a link inside the review keeps it, and the draft holds its values',
      found === 'unit:V1 false' && picked === 'unit:V2 false' && linked === 'unit:V1 true' && values() === held, `${found} | ${picked} | ${linked} | ${values()}`);
    const traced = () => W().set({ sel: 'unit:V1', value: 'unit:V1:duty.duty', reviewing: false });
    traced();
    W().goTo('unit:V1');
    const kept = W().value;
    traced();
    W().goTo('unit:V1', { itself: true });
    check('Find lands on the unit itself when one of its values is open, and a tag in the trace leaves the trace open', kept === 'unit:V1:duty.duty' && W().value === null && W().sel === 'unit:V1', `${kept} ${W().value}`);
    useSheet.setState({ sheet: sheetOf('r1'), sel: null, past: [], reviewing: false });

    // A link to the record on the sheet lands at once. What a person chooses while the project's lists are still on
    // their way stays chosen when they come.
    {
      const linked: Sheet = { ...sheetOf('r9'), units: [vessel('V1'), vessel('V2')] };
      let answer = () => {};
      const lists = new Promise<void>((go) => (answer = go));
      globalThis.fetch = (async (url: string) => {
        const drawing = /\/sheet$/.test(String(url).split('?')[0]);
        if (!drawing) await lists;
        return new Response(JSON.stringify(drawing ? linked : []), { headers: { 'Content-Type': 'application/json' } });
      }) as typeof fetch;
      const [project, sheet, recordId] = [W().project, W().sheet, W().recordId];
      useSheet.setState({ project: 'linked', sheet: linked, recordId: linked.recordId, sel: 'unit:V2', runs: [], records: [], scenarios: [] });
      const landed = W().arrive('linked', linked.recordId, { sel: null, value: null });
      await new Promise((go) => setTimeout(go, 20));
      const atOnce = W().sel;
      W().goTo('unit:V1');
      answer();
      await landed;
      await new Promise((go) => setTimeout(go, 20));
      check('a link to the record on the sheet lands at once, and a unit chosen before the lists come stays chosen', atOnce === null && W().sel === 'unit:V1', `${atOnce} ${W().sel}`);
      globalThis.fetch = real;
      useSheet.setState({ project, sheet, recordId, sel: null, past: [], runs: [], records: null, scenarios: [], report: null });
    }

    const sent: string[] = [];
    const bodies: { values?: { key: string; quantity: { value: number; unit: string } }[] }[] = [];
    let refuse = '';
    // The baseline was saved when its list gave the gap no unit, and it was given a bench reading too.
    const given = (key: string, unit: string, kind: string) => ({ key, quantity: { value: 450, unit, origin: { kind, by: 'A. Reader', at: '2026-01-01T00:00:00Z' } } });
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      const to = String(url);
      if (init?.method === 'POST') sent.push(to);
      if (init?.method === 'POST' && /scenarios$/.test(to)) bodies.push(JSON.parse(String(init.body)));
      const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
      if (/\/run$/.test(to)) return refuse ? reply({ detail: refuse }, 422) : reply({ run: { id: 'r2' } });
      if (init?.method === 'POST') return reply({ id: 'ssc-new', title: 'The alternative' });
      if (/\/runs\/r1$/.test(to)) return reply({ run: { id: 'r1', inputs: [] }, parameters: { specs: [{ key: 'unit.V2.gap', unit: 'mm' }, { key: 'unit.V2.read', unit: 'K' }], values: [] } });
      return reply(/scenarios$/.test(to) ? [{ id: 'ssc-base', values: [given('unit.V2.gap', '', 'person-assumption'), given('unit.V2.read', 'degC', 'measurement')] }] : []);
    }) as typeof fetch;
    refuse = 'V1 could not be solved at this temperature';
    await W().runDraft();
    const went = Object.fromEntries((bodies[0]?.values ?? []).map((v) => [v.key, `${v.quantity.value} ${v.quantity.unit}`]));
    check('what the baseline set goes in with the draft, in the unit its input is listed in now, and a bench reading in its own', went['unit.V2.gap'] === '450 mm' && went['unit.V2.read'] === '450 degC' && went['unit.V1.T'] === '303 K', JSON.stringify(went));
    check('a refused run keeps the draft and the service’s own words', draftOf(W())?.status === 'refused' && draftOf(W())?.kind === 'refused' && values() === '303' && draftOf(W())!.problem!.includes(refuse), JSON.stringify(draftOf(W())));
    refuse = '';
    sent.length = 0;
    await Promise.all([W().runDraft(), W().runDraft()]);
    check('a second press asks for no second run', sent.filter((u) => /\/run$/.test(u)).length === 1 && draftOf(W())?.status === 'done' && draftOf(W())?.resultRunId === 'r2', sent.join());
    check('and the run it started from is still the one on the sheet', W().sheet?.runId === 'r1' && W().recordId === 'rec-r1');
  } finally {
    globalThis.fetch = real;
    useSheet.setState(was, true);
    useStore.setState({ reviewer });
  }

  // The service may finish a run and its answer never arrive. The draft asks what became of its own scenario before it
  // says anything, says what is so meanwhile, and finds its run by itself. The run's own answer is let through, held or
  // cut as each check needs, and the pauses between looks pass a hundred times as fast.
  {
    const { setOpenProjectId, openProjectId, PROJECT_HEADER } = await import('../src/lib/project');
    const { DraftLine } = await import('../src/workspace/DraftLine');
    const { createElement } = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    /** A part of the sheet as it is drawn now. A render in Node reads a store's first state, so the present one is laid over it meanwhile. */
    const drawn = (part: Parameters<typeof renderToStaticMarkup>[0]) => {
      const now = [useSheet, useStore].map((store) => ({ first: store.getInitialState(), was: { ...store.getInitialState() }, is: store.getState() }));
      for (const { first, is } of now) Object.assign(first, is);
      try {
        return renderToStaticMarkup(part);
      } finally {
        for (const { first, was: before } of now) Object.assign(first, before);
      }
    };
    type Became = Pick<import('../src/lib/studies').ScenarioRunRead, 'state'> & { runId?: string; words?: string };
    const pause = globalThis.setTimeout;
    const until = async (ok: () => boolean) => {
      for (let i = 0; i < 400 && !ok(); i += 1) await new Promise((go) => pause(go, 5));
      return ok();
    };
    const browser = new Map<string, string>();
    const drafts = 'openferment.sheet.lost.drafts';
    const opened = openProjectId();
    const asks: { what: string; project: string | null }[] = [];
    const count = (what: string) => asks.filter((a) => a.what === what).length;
    const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    const cut = (): Promise<Response> => Promise.reject(new TypeError('connection reset'));
    const never = () => new Promise<Response>(() => {});
    let up = true;
    let run: () => Promise<Response> = cut;
    let make: (() => Promise<Response>) | null = null;
    let became: Became | typeof cut = { state: 'none' };
    // An older run of the same plant, made from another scenario, stands first in every list.
    const older = { id: 'r9', scenarioId: 'ssc-other', status: 'done', plant: 'placeholder', at: AT };
    let listed = [older];
    const door = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const to = String(input).split('?')[0];
      const what = to === '/api/health' ? 'health' : /\/run$/.test(to) ? 'run' : /\/run-state$/.test(to) ? 'look' : init?.method === 'POST' ? 'make' : 'read';
      asks.push({ what, project: new Headers(init?.headers).get(PROJECT_HEADER) });
      if (!up) return cut();
      if (what === 'run') return run();
      if (what === 'look') return typeof became === 'function' ? became() : reply({ scenarioId: 'ssc-new', runId: null, words: null, ...became });
      if (what === 'make') return make ? make() : reply({ id: 'ssc-new', title: 'The alternative' });
      if (/\/runs\/r1$/.test(to)) return reply({ run: { id: 'r1', inputs: [] }, parameters: { specs: [], values: [] } });
      return reply(what === 'health' ? { ok: true } : /\/runs$/.test(to) ? listed : /scenarios$/.test(to) ? [{ id: 'ssc-base', values: [], runIds: [] }, { id: 'ssc-other', values: [], runIds: ['r9'] }] : []);
    }) as typeof fetch;
    /** What the draft showed since its press, each change once. */
    const seen: string[] = [];
    const words: string[] = [];
    const stop = useSheet.subscribe((s) => {
      const d = draftOf(s);
      const now = d ? `${d.status}${d.kind ? ` (${d.kind})` : ''}` : 'no draft';
      if (seen[seen.length - 1] !== now) seen.push(now);
      if (d?.problem) words.push(d.problem);
    });
    const D = () => draftOf(W());
    /** A new draft of one value in the project \`lost\`, and the press that runs it. */
    const press = () => {
      asks.length = words.length = 0;
      browser.clear();
      setOpenProjectId('lost');
      useSheet.setState({ project: 'lost', sheet: sheetOf('r1'), recordId: 'rec-r1', drafts: {}, scenarios: [], runs: [], report: null, compare: null });
      put(301);
      seen.length = 0;
      return W().runDraft();
    };
    try {
      globalThis.fetch = door;
      globalThis.setTimeout = ((go: () => void, ms = 0) => pause(go, ms >= 1000 ? ms / 100 : ms)) as typeof setTimeout;
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => browser.get(k) ?? null, setItem: (k: string, v: string) => void browser.set(k, v), removeItem: (k: string) => void browser.delete(k) } });
      useStore.setState({ reviewer: 'A. Placeholder' });

      became = { state: 'done', runId: 'r2' };
      await press();
      check('a run whose answer was lost is found by its own scenario: the draft goes from running to done, with no word of trouble on the way',
        seen.join(', ') === 'running, done' && D()?.resultRunId === 'r2' && words.length === 0 && count('run') === 1 && count('look') === 1, `${seen.join(', ')} ${D()?.resultRunId} ${JSON.stringify(words)}`);

      became = { state: 'none' };
      await press();
      check('with no run kept and none under way the draft looks on until it has heard so twice, then says it, and that running it again is safe; an older run of another scenario is never taken for it',
        seen.join(', ') === 'running, running (unknown), editing (unknown)' && D()?.status === 'editing' && D()?.kind === 'unknown' && D()?.resultRunId === null && /has no run .* safely run it again/.test(D()?.problem ?? '') && count('look') === 2 && values() === '301', `${seen.join(', ')} ${D()?.problem}`);
      run = async () => reply({ run: { id: 'r3' } });
      await W().runDraft();
      check('and asked for once more it ends in its run, with the last remark gone', D()?.status === 'done' && D()?.resultRunId === 'r3' && D()?.problem === null && count('run') === 2);

      run = async () => reply({ detail: 'V1 was refused\nand why' }, 422);
      await press();
      const heard = JSON.stringify([D()?.status, D()?.kind, D()?.problem, count('look')]);
      [run, became] = [cut, { state: 'refused', runId: 'r4', words: 'V1 was refused\nand why' }];
      await press();
      const found = JSON.stringify([D()?.status, D()?.kind, D()?.problem, count('look') - 1]);
      check('a refusal is said in the service’s words, whether its own answer came or was lost', heard === '["refused","refused","V1 was refused\\nand why",0]' && found === heard && values() === '301', `${heard} ${found}`);
      const engines = isFinal(D()!);
      make = async () => reply({ detail: 'This page was loaded before the service changed: reload the page.' }, 422);
      await press();
      make = null;
      check('values the engine refused wait for a change, and a scenario the service would not make can be asked for again', engines && D()?.status === 'refused' && D()?.kind === 'refused' && !isFinal(D()!), `${engines} ${D()?.status} ${D()?.scenarioId}`);
      became = { state: 'failed', words: 'PlaceholderError: the solver stopped' };
      await press();
      check('a run that failed is told apart from values that were refused, since asking again may end otherwise', D()?.status === 'refused' && D()?.kind === 'failed' && !isFinal(D()!) && D()?.problem === 'PlaceholderError: the solver stopped', `${D()?.status} ${D()?.kind} ${D()?.problem}`);

      became = { state: 'done', runId: 'r2' };
      run = () => ((up = false), cut());
      const wait = press();
      const silent = (await until(() => D()?.kind === 'unreachable')) ? { ...D()! } : null;
      void W().runDraft();
      await until(() => count('health') > 3);
      const still = values() === '301' && W().sheet?.runId === 'r1' && D()?.status === 'running';
      up = true;
      await wait;
      check('while the service answers nothing the draft says that, with what to do, and keeps its values over the same run; a press meanwhile asks nothing, and the draft finds its run once the service answers',
        !!silent && silent.status === 'running' && /not responding/.test(silent.problem ?? '') && !!silent.problem?.includes(START_AGAIN) && still && D()?.status === 'done' && D()?.resultRunId === 'r2' && D()?.problem === null && count('run') === 1 && count('make') === 1,
        `${seen.join(', ')} ${silent?.problem} runs asked for ${count('run')}`);
      run = async () => reply({ run: { id: 'r2' } });
      const early = press();
      up = false;
      await until(() => D()?.kind === 'unreachable');
      up = true;
      await early;
      check('a press the service never heard goes through once it answers', D()?.status === 'done' && count('run') === 1, `${seen.join(', ')} ${count('make')} ${count('run')}`);

      await Promise.all([press(), W().runDraft(), W().runDraft()]);
      check('three presses at one moment make one scenario and ask for one run', count('make') === 1 && count('run') === 1 && D()?.status === 'done', `${count('make')} ${count('run')}`);

      let come = () => {};
      const held = () => new Promise<Response>((go) => (come = () => go(reply({ run: { id: 'r2' } }))));
      const slowly: [string, Became | typeof cut][] = [
        ['the service says it is under way', { state: 'running' }],
        ['the service says it is at the end of an earlier ask', { state: 'failed', words: 'an earlier ask that failed' }],
        ['each look at it is lost', cut],
      ];
      for (const [meanwhile, answers] of slowly) {
        [run, became] = [held, answers];
        const slow = press();
        await until(() => count('look') >= 3);
        const quiet = seen.join(', ');
        come();
        await slow;
        check(`a slow run stays running, with nothing said of it, until its answer comes: ${meanwhile}`, quiet === 'running' && D()?.status === 'done' && D()?.resultRunId === 'r2' && words.length === 0, `${quiet}, then ${seen.join(', ')}`);
      }
      [run, became] = [never, { state: 'done', runId: 'r2' }];
      await press();
      check('a run the service keeps ends the wait while its own answer is still out', D()?.status === 'done' && D()?.resultRunId === 'r2' && count('look') === 1);
      became = { state: 'none' };
      await press();
      check('and an answer that never comes, for a run the service has none of, ends in words too', D()?.status === 'editing' && D()?.kind === 'unknown' && count('look') === 5, `${count('look')} ${D()?.problem}`);
      {
        [run, became] = [cut, async () => reply({ detail: 'the project holds no scenario ssc-new' }, 404)];
        void press();
        await until(() => D()?.status !== 'running');
        const gone = `${D()?.status} ${count('look')}`;
        became = async () => reply({ detail: 'Not Found' }, 404);
        void press();
        await until(() => count('look') >= 4);
        const looking = `${D()?.status} ${D()?.kind}`;
        W().stopWaiting();
        check('a project that holds no such scenario keeps no run of it, and a 404 that names no scenario says nothing of the run', gone === 'editing 2' && looking === 'running unknown', `${gone}, ${looking}`);
      }

      // The wait can be over with the run's own answer out still: the person stopped it, or the service had no run yet.
      const inList = () => !!W().runs?.some((r) => r.id === 'r2');
      const stopped = async () => {
        [run, became, listed] = [held, { state: 'running' }, [older]];
        const given = press();
        await until(() => count('look') >= 1);
        W().stopWaiting();
        await given;
        listed = [{ ...older, id: 'r2', scenarioId: 'ssc-new' }, older];
      };
      await stopped();
      const [asIs, line] = [`${D()?.status} ${D()?.kind}`, drawn(createElement(DraftLine))];
      come();
      await until(() => D()?.status === 'done');
      check('a draft whose wait was stopped says that its run is waited for no longer, and has the run once its answer comes, with the list of runs read again',
        asIs === 'editing note' && /no longer waiting for the draft’s run/.test(line) && !/has not run/.test(line) && D()?.status === 'done' && D()?.resultRunId === 'r2' && D()?.problem === null && inList(), `${asIs} | ${line} | ${D()?.status} ${inList()}`);
      await stopped();
      put(302);
      come();
      await until(inList);
      check('one changed meanwhile keeps its new value, and the run is in the list', D()?.status === 'editing' && values() === '302' && D()?.resultRunId === null && inList(), `${D()?.status} ${values()} ${inList()}`);
      await stopped();
      run = async () => reply({ detail: 'V1 was refused' }, 422);
      const first = come;
      await W().runDraft();
      first();
      await until(inList);
      check('and one asked for again answers to its last ask alone', D()?.status === 'refused' && D()?.problem === 'V1 was refused' && inList(), `${D()?.status} ${D()?.problem}`);
      [run, became] = [held, { state: 'none' }];
      await press();
      const none = `${D()?.status} ${D()?.kind}`;
      come();
      await until(() => D()?.status === 'done');
      check('an answer that comes after the service said it had no run reaches the draft', none === 'editing unknown' && D()?.status === 'done' && D()?.resultRunId === 'r2' && D()?.problem === null, `${none}, then ${D()?.status}`);
      listed = [older];

      // Another project opened while the run is out. The draft waits on in its own, and every ask of the wait names it.
      [run, became] = [never, { state: 'running' }];
      const away = press();
      await until(() => count('look') >= 1);
      setOpenProjectId('elsewhere');
      await W().enter('elsewhere');
      const abroad = `${Object.keys(W().drafts).length} ${stageOf(W())}`;
      asks.length = 0;
      became = { state: 'done', runId: 'r2' };
      await away;
      const named = asks.filter((a) => a.what === 'look').map((a) => a.project).join();
      const there = Object.keys(W().drafts).length;
      setOpenProjectId('lost');
      await W().enter('lost');
      const back = W().drafts.r1;
      check('a draft whose run is out waits on in its own project while another is open, asks in its own name, and is done on the way back; the other project shows nothing of it',
        named === 'lost' && abroad === '0 none' && there === 0 && back?.status === 'done' && back.resultRunId === 'r2' && back.changes.length === 1, `${named} | ${abroad} | ${back?.status} ${back?.resultRunId}`);
      {
        // The same while the scenario is made, with the first answer to that lost.
        [run, became, make] = [cut, { state: 'done', runId: 'r2' }, () => ((make = null), cut())];
        const made = press();
        await until(() => D()?.kind === 'unknown');
        setOpenProjectId('elsewhere');
        await W().enter('elsewhere');
        await made;
        setOpenProjectId('lost');
        await W().enter('lost');
        const wrote = asks.filter((a) => /make|run|look/.test(a.what)).map((a) => `${a.what} ${a.project}`).join(', ');
        check('a scenario whose making went unanswered is asked for again, and then its run, in the draft’s own project whichever is open by then', wrote === 'make lost, make lost, run lost, look lost' && W().drafts.r1?.resultRunId === 'r2', `${wrote} | ${W().drafts.r1?.status}`);
      }
      {
        // The project read again on the same page, as its "Try again" does, with the scenario still being made and with a look out.
        const reread = async () => (useSheet.setState({ project: null }), W().enter('lost'));
        let answer = () => {};
        const waits = (body: unknown) => () => new Promise<Response>((go) => (answer = () => go(reply(body))));
        [run, make, became] = [never, waits({ id: 'ssc-new', title: 'The alternative' }), waits({ scenarioId: 'ssc-new', state: 'done', runId: 'r2', words: null })];
        void press();
        await until(() => count('make') === 1);
        await reread();
        const making = W().drafts.r1?.status;
        make = null;
        answer();
        await until(() => count('look') === 1);
        await reread();
        const looks = count('look');
        answer();
        await until(() => W().drafts.r1?.status === 'done');
        check('a project read again on the same page leaves its one wait as it is', making === 'running' && looks === 1 && W().drafts.r1?.status === 'done' && count('run') === 1, `${making} ${looks} ${W().drafts.r1?.status}`);
      }

      // The page loaded again while the run is out: its own module, with what the browser kept and no wait under way.
      const page = async (name: string) => ((await import(`../src/workspace/state.ts?${name}`)) as typeof import('../src/workspace/state')).useSheet;
      became = { state: 'running' };
      const gone = press();
      await until(() => count('look') >= 1);
      const left = browser.get(drafts)!;
      W().stopWaiting();
      await gone;
      browser.set(drafts, left);
      asks.length = 0;
      const again = await page('loaded-again');
      const now = () => again.getState().drafts.r1;
      const entering = again.getState().enter('lost');
      await until(() => count('look') >= 2);
      const waiting = `${now()?.status} ${now()?.scenarioId}`;
      became = { state: 'done', runId: 'r2' };
      await until(() => now()?.status === 'done');
      await entering;
      check('a page loaded again while the run is out looks for it by the scenario kept with the draft, and asks for no second run', waiting === 'running ssc-new' && now()?.status === 'done' && now()?.resultRunId === 'r2' && count('run') === 0 && count('make') === 0 && JSON.parse(browser.get(drafts)!).r1.status === 'done', `${waiting}, ${now()?.status} ${now()?.resultRunId}`);

      // What other pages left: a draft with no scenario to ask about, and an earlier page's word for a lost answer.
      const kept = JSON.parse(left).r1;
      browser.set(drafts, JSON.stringify({ r1: { ...kept, scenarioId: null }, r5: { ...kept, baseRunId: 'r5', status: 'refused', cut: true, problem: 'an older page said this', kind: undefined } }));
      const older_ = await page('left-by-others');
      const theirs = () => older_.getState().drafts;
      await older_.getState().enter('lost');
      await until(() => theirs().r5?.status === 'done');
      check('a draft left before its scenario had a name goes back to the person with a remark and no claim that nothing ran, and one an earlier page called cut off is looked for',
        theirs().r1?.status === 'editing' && theirs().r1.kind === 'note' && /safely run it now/.test(theirs().r1.problem ?? '') && !/nothing ran/i.test(theirs().r1.problem ?? '') && theirs().r5?.status === 'done' && theirs().r5.resultRunId === 'r2',
        `${theirs().r1?.problem} | ${theirs().r5?.status}`);

      // Two windows of one browser share its drafts. The other one finds the run, and this one hears of it.
      const hears: Record<string, (e: { key: string }) => void> = {};
      browser.set(drafts, left);
      became = { state: 'running' };
      Object.defineProperty(globalThis, 'window', { configurable: true, value: { location: { hash: '' }, addEventListener: (type: string, to: (e: { key: string }) => void) => void (hears[type] = to) } });
      const second = await page('second-window').finally(() => delete (globalThis as { window?: unknown }).window);
      await second.getState().enter('lost');
      asks.length = 0;
      up = false;
      hears.pagehide({ key: '' });
      await until(() => count('health') >= 2);
      const parting = second.getState().drafts.r1;
      hears.pageshow({ key: '' });
      await until(() => second.getState().drafts.r1?.kind === 'unreachable');
      check('a page on its way out says nothing of the calls that were cut off with it, and one that stayed says what it finds', parting?.status === 'running' && !parting.problem && second.getState().drafts.r1?.kind === 'unreachable', `${parting?.status} ${parting?.problem}`);
      up = true;
      const before = second.getState().runs?.some((r) => r.id === 'r2');
      listed = [{ ...older, id: 'r2', scenarioId: 'ssc-new' }, older];
      browser.set(drafts, JSON.stringify({ r1: { ...kept, status: 'done', problem: null, resultRunId: 'r2' } }));
      hears.storage({ key: drafts });
      await until(() => !!second.getState().runs?.some((r) => r.id === 'r2'));
      check('a run that another window found is in this window’s list as its draft is done here too', before === false && second.getState().drafts.r1?.status === 'done' && !!second.getState().runs?.some((r) => r.id === 'r2'));
      listed = [older];
      const elsewhere = (seconds: number) => {
        browser.set(drafts, JSON.stringify({ r1: { ...kept, scenarioId: null, startedAt: new Date(Date.now() - seconds * 1000).toISOString() } }));
        hears.storage({ key: drafts });
        return new Promise((go) => pause(go, 120)).then(() => second.getState().drafts.r1);
      };
      const [cold, old] = [await elsewhere(90), await elsewhere(900)];
      check('a draft whose scenario another window is still having made waits as long as a cold service may take, and one nobody named in a quarter of an hour was left',
        cold?.status === 'running' && old?.status === 'editing' && /page closed/.test(old.problem ?? ''), `${cold?.status} ${cold?.problem} | ${old?.status}`);

      // A person on another screen is told how it ended, with a message that are true of that ending.
      const told: string[] = [];
      const { toast, projectId } = useStore.getState();
      Object.defineProperty(globalThis, 'window', { configurable: true, value: { location: { hash: '#/p/lost/overview' } } });
      try {
        useStore.setState({ projectId: 'lost', toast: (t) => void told.push(`${t.kind}: ${t.text}`) });
        run = cut;
        for (const end of [{ state: 'done', runId: 'r2' }, { state: 'refused', words: 'V1' }, { state: 'failed', words: 'V1' }, { state: 'none' }] as Became[]) {
          became = end;
          await press();
        }
        // A look can find the run while its own answer is out, and that answer comes after.
        for (const end of [{ state: 'done', runId: 'r2' }, { state: 'refused', runId: 'r4', words: 'V1' }] as Became[]) {
          let late = () => {};
          run = () => new Promise<Response>((go) => (late = () => go(end.state === 'done' ? reply({ run: { id: 'r2' } }) : reply({ detail: 'V1' }, 422))));
          became = end;
          await press();
          late();
          await new Promise((go) => pause(go, 30));
        }
      } finally {
        delete (globalThis as { window?: unknown }).window;
        useStore.setState({ toast, projectId });
      }
      check('a person on another screen is told each ending for what it is, and once', told.length === 6 && /^success: Scenario complete/.test(told[0]) && /^warn: .*rejected/.test(told[1]) && /^warn: .*failed/.test(told[2]) && /^warn: .*has no run/.test(told[3]), told.join(' | '));
    } finally {
      stop();
      globalThis.fetch = real;
      globalThis.setTimeout = pause;
      delete (globalThis as { localStorage?: unknown }).localStorage;
      setOpenProjectId(opened);
      useSheet.setState(was, true);
      useStore.setState({ reviewer });
    }
  }

  const value = (v: number | null, unit = 'kg/hr'): Value => ({ ref: 'result:x', label: 'x', value: v, unit }) as Value;
  const moved = differenceOf({ a: value(8), b: value(10) }, 'recorded');
  check('a difference is the alternative minus the baseline, with its share of the baseline', moved.kind === 'moved' && moved.up && moved.share === '+25 %' && moved.exact === 'Alternative minus baseline: 10 − 8 = 2 kg/hr', JSON.stringify(moved));
  const zero = differenceOf({ a: value(0), b: value(10) }, 'recorded');
  check('a baseline of zero gives an amount and no percent', zero.kind === 'moved' && zero.zero && zero.share === null, JSON.stringify(zero));
  const lone = differenceOf({ a: value(null), b: value(0) }, 'recorded');
  check('a zero is a reading and a missing value is none: the side that states it is named', lone.kind === 'one' && lone.in === 'alternative', JSON.stringify(lone));
  const duty = (v: number): Value => ({ ref: 'unit:V1:derived.duty', label: 'Heat duty', value: v, unit: 'kW' }) as Value;
  const cooled = differenceOf({ a: duty(-20), b: duty(-25) }, 'recorded');
  check('a duty that takes out more heat reads as more cooling', cooled.kind === 'moved' && cooled.up && cooled.share === '+25 %' && cooled.by === '5 kW more cooling', JSON.stringify(cooled));
  const turned = differenceOf({ a: duty(-20), b: duty(5) }, 'recorded');
  check('and one that turns from cooling to heating keeps its signed amount', turned.kind === 'moved' && turned.up && turned.by.startsWith('+25'), JSON.stringify(turned));
  const used = (v: number, unit = 'kJ/hr', agent = 'cold'): Value => ({ ref: `unit:V1:utility.${agent}`, label: `${agent} used`, value: v, unit }) as Value;
  const colder = differenceOf({ a: used(-20), b: used(-25) }, 'recorded');
  check('so does the heat a unit gives to one utility, by its size and with no word for the way it goes', colder.kind === 'moved' && colder.up && colder.share === '+25 %' && colder.by === '5 kJ/h more', JSON.stringify(colder));
  {
    const column = (steam: number, water: number) => ({ ...sheetOf('r1'), units: [{ id: 'V1', duty: duty(steam + water), costs: { installed: null }, values: [value(3), used(steam, 'kJ/hr', 'steam'), used(water)] }] }) as unknown as Sheet;
    const at = pairsAt({ base: column(30, -20), other: column(34, -25) }, 'unit:V1');
    const net = differenceOf(at[0], 'recorded');
    check('a unit that heats and cools has a net duty, with the two it is made of right under it', net.kind === 'moved' && net.by === '1 kW less net heating' && at.map((x) => x.label).join() === 'Heat duty,steam used,cold used,x', `${JSON.stringify(net)} ${at.map((x) => x.label).join()}`);
    const plain = pairsAt({ base: column(0, -20), other: column(0, -25) }, 'unit:V1');
    check('one that only cools has a duty of its own', !plain[0].net, JSON.stringify(plain[0]));
  }
  const { boundsOf, entryOf, impossible, inputShown, inputWords, isCount, stepOf, unitWords } = await import('../src/workspace/inputs');
  const format = await import('../src/workspace/format');
  const { words } = format;
  type Spec = Parameters<typeof boundsOf>[0];
  /** An input as the service lists it (engine/library.py `_spec`): its unit with what that depends on, and what its value has to be. */
  const listed = (unit: string, limits: Partial<NonNullable<Spec['limits']>> | null, more: Partial<Spec> = {}): Spec =>
    ({ key: 'unit.X1.x', label: 'X1: x', unit, min: null, max: null, unitBasis: null, limits: limits && { above: null, atLeast: null, below: null, atMost: null, whole: false, words: '', why: null, ...limits }, boundsReason: 'BioSTEAM gives no bounds for this input', ...more }) as Spec;
  const shells = listed('', { atLeast: 1, whole: true, words: 'a whole number, one or more' }, { unitBasis: { source: 'engine', words: 'BioSTEAM treats it as dimensionless.', evidence: null, noun: 'shells' } });
  check('a count goes up by one, and a number that counts nothing by about a fiftieth', stepOf(2, isCount(shells)) === 1 && !isCount(listed('', null)) && stepOf(500, isCount(listed('', null))) === 10 && stepOf(1.4) !== 1);
  check('a count takes whole things alone, one or more', impossible(shells, 2.5) === 'has to be a whole number, one or more' && !!impossible(shells, 0) && impossible(shells, 3) === null);
  check('and it reads with what it counts', words(inputShown(2, shells, 'plant')) === '2 shells' && unitWords(shells, 3) === '3 shells. BioSTEAM treats it as dimensionless.', `${words(inputShown(2, shells, 'plant'))} | ${unitWords(shells, 3)}`);
  const spacing = listed('mm', { above: 0, words: 'above zero', why: 'it is the height from one tray to the next' }, { unitBasis: { source: 'engine', words: 'BioSTEAM uses mm.', evidence: '“Tray spacing”, a file', noun: null }, boundsReason: 'it has to be above zero: it is the height from one tray to the next' });
  check('a spacing of zero or under it is refused with its reason, and any length above it stands',
    impossible(spacing, 0) === 'has to be above zero: it is the height from one tray to the next' && !!impossible(spacing, -450) && [450.5, 1e-9, 5000].every((v) => impossible(spacing, v) === null));
  check('its unit and what it has to be are said beside the field', unitWords(spacing, 450) === 'BioSTEAM uses mm.' && boundsOf(spacing, entryOf(spacing, 500, 'plant')) === 'It has to be above zero: it is the height from one tray to the next.' && inputWords(450, spacing, 'plant') === '450 mm');
  const kelvin = listed('K', { above: 0, words: 'above absolute zero', why: 'the kelvin scale starts there' });
  check('a temperature at or under absolute zero is refused before a run, told in the degrees it is typed in', impossible(kelvin, 0) === 'has to be above absolute zero, −273.15 °C: the kelvin scale starts there' && impossible(kelvin, -5, 'recorded')?.startsWith('has to be above absolute zero: ') === true && !impossible(kelvin, 268));
  const hours = listed('hr', { atLeast: 0, words: 'zero or longer' });
  check('a zero stands wherever the input can be one: no time at all, no pressure lost', !!impossible(hours, -1) && !impossible(hours, 0) && !impossible(listed('Pa', null), 0) && !impossible(listed('Pa', null), -1));
  const { lacksUnit, showValue: shown } = format;
  const size = (unit: string, unitBasis: Value['unitBasis']) => ({ label: 'Tray spacing', value: 450, unit, unitBasis });
  check('a size no file and no engine gives a unit says so, one the engine counts in millimetres reads in them, and one the engine leaves open is told',
    lacksUnit(size('', null)) && !lacksUnit(size('mm', { source: 'engine', words: '', evidence: null, noun: null })) && lacksUnit(size('', { source: 'open', words: '', evidence: null, noun: null })) && !lacksUnit(size('', { source: 'engine', words: '', evidence: null, noun: 'of it' })));
  check('a share says what it is a share of, and a missing value says nothing of the kind',
    words(shown({ value: 0.1, unit: '', unitBasis: { source: 'engine', words: '', evidence: null, noun: 'of the tray spacing' } })) === '0.1 of the tray spacing' && words(shown({ value: null, unit: '', unitBasis: { source: 'engine', words: '', evidence: null, noun: 'shells' } })) === 'not stated');
  const said = [315.9, 321.15, 0.05158702927].map((v, i) => inputWords(v, { key: 'x', unit: i < 2 ? 'K' : 'USD/kg' }, 'plant')).join();
  check('an input stands as it was typed, and a longer number is rounded', said === '42.75 °C,48.0 °C,$0.05159/kg', said);
  check('two units are never subtracted', differenceOf({ a: value(1), b: value(1, 'K') }, 'recorded').kind === 'units');
  const c = { base: sheetOf('r1'), other: sheetOf('r2', 'another'), baseReport: null, otherReport: null } as unknown as Parameters<typeof limitsOf>[0];
  const apart = limitsOf(c, [], []);
  check('two plants are told apart in words, and no cause is claimed', apart.clear === null && /different plants/.test(apart.list[0]), JSON.stringify(apart));
  const held = (impossible: Record<string, string>) => ({ run: { engine: 'e', versions: {}, inputs: [] }, parameters: { specs: [], values: [], impossible } });
  const pairOf = (a: Record<string, string>, b: Record<string, string>) => ({ base: sheetOf('r1'), other: sheetOf('r2'), baseReport: held(a), otherReport: held(b) }) as unknown as Parameters<typeof noEvidence>[0];
  const bad = pairOf({ 'unit.V1.gap': 'V1 gap is 0 mm, and it has to be above zero.' }, {});
  check('a side given a value no unit can have is named as no evidence, and a comparison of two sound runs says nothing of it',
    noEvidence(bad).length === 1 && noEvidence(bad)[0].startsWith('The baseline has a physically impossible input. V1 gap is 0 mm') && limitsOf(bad, [], []).clear === null && noEvidence(pairOf({}, {})).length === 0 && limitsOf(pairOf({}, {}), [], []).clear !== null, JSON.stringify(noEvidence(bad)));
}

{
  // The weather view: a record's temperatures and the run's own, on one axis, in one unit.
  const { axisOf, celsius, placed, takenBy } = await import('../src/workspace/scale/outward/Weather');
  const { prettyUnit, inUnits } = await import('../src/workspace/format');
  check('the service’s words are read in the units of the sheet, and a difference of two temperatures stays one',
    inUnits('1,000,000 kg/hr enters at 283.15 K', 'plant') === '1,000 t/h enters at 10.0 °C' && inUnits('-7,200 kJ/hr', 'plant') === '−2 kW' && inUnits('283.15 K', 'plant', true) === '10.0 °C'
      && inUnits('10 K apart', 'plant') === '10 K apart' && inUnits('5 m3/hr', 'plant') === '5 m³/h' && inUnits('1,000,000 kg/hr', 'recorded') === '1,000,000 kg/h');
  check('two amounts in one sentence that differ are told apart, however close they lie', inUnits('at 1 it is 0.111112 USD/kg, and at 2 it is 0.111121 USD/kg, beside 0.2 USD/kg', 'plant') === 'at 1 it is $0.111112/kg, and at 2 it is $0.111121/kg, beside $0.2/kg'
    && inUnits('from 300.001 K to 300.002 K', 'plant') === 'from 26.851 °C to 26.852 °C' && inUnits('7,200 kJ/hr here and 7,200 kJ/hr there', 'plant') === '2 kW here and 2 kW there', inUnits('at 1 it is 0.111112 USD/kg, and at 2 it is 0.111121 USD/kg, beside 0.2 USD/kg', 'plant'));
  const { paired, putIn } = await import('../src/workspace/format');
  const eq = (text: string) => putIn(text, 'plant');
  check('an equation’s numbers are read in the units of the sheet: a sum on the unit of its largest term, a share of one amount as an amount',
    eq('0.5 × 7,200,000 kJ/hr') === '0.5 × 2 MW' && eq('7,200,000 − 360,000 kJ/hr') === '2 − 0.1 MW' && eq('−(3,600) kJ/hr') === '−(1) kW' && eq('4,000 + 500 kg/hr') === '4 + 0.5 t/h', [eq('0.5 × 7,200,000 kJ/hr'), eq('7,200,000 − 360,000 kJ/hr'), eq('−(3,600) kJ/hr'), eq('4,000 + 500 kg/hr')].join(' | '));
  check('any other form of equation, and one read in the record’s own units, stays as the service wrote it',
    eq('2 kW/m²/K × 3 m² × 4 K × 3,600 s/hr') === '2 kW/m²/K × 3 m² × 4 K × 3,600 s/hr' && eq('(3 + 4) / 2 kJ/hr') === '(3 + 4) / 2 kJ/h' && putIn('7,200 − 3,600 kJ/hr', 'recorded') === '7,200 − 3,600 kJ/h');
  const pair = (a: string, b: string, unit = 't/h') => paired({ text: a, unit }, { text: b, unit }).map((x) => x.text).join();
  check('two readings set side by side stand at the same places, as far as four figures carry them',
    pair('10', '10.25') === '10.00,10.25' && pair('−4.5', '−4.125') === '−4.500,−4.125' && pair('1,200', '980.5') === '1,200,980.5' && pair('yes', '2.5') === 'yes,2.5', [pair('10', '10.25'), pair('−4.5', '−4.125'), pair('1,200', '980.5')].join(' | '));
  const { caught, loopFrom } = await import('../src/workspace/lasso');
  const round = Array.from({ length: 24 }, (_, i) => ({ x: 100 + 60 * Math.cos((i * Math.PI) / 12), y: 100 + 60 * Math.sin((i * Math.PI) / 12) }));
  const unit = (x: number, y: number) => ({ x: x - 20, y: y - 20, w: 40, h: 40 });
  check('a loop drawn round a unit catches it wherever the hand set out from, and leaves the one beside it',
    caught(unit(100, 100), loopFrom(round)) && caught(unit(100, 100), loopFrom([...round.slice(9), ...round.slice(0, 9)])) && !caught(unit(190, 100), loopFrom(round)));
  check('a drag from corner to corner reads as the box between them', caught(unit(100, 100), loopFrom([{ x: 40, y: 40 }, { x: 90, y: 91 }, { x: 160, y: 160 }])) && !caught(unit(190, 60), loopFrom([{ x: 40, y: 40 }, { x: 160, y: 160 }])));
  check('a temperature reads in °C whatever unit it was written in, and another kind of value is none',
    celsius(273.15, 'K') === 0 && celsius(32, 'degF') === 0 && celsius(5, '°C') === 5 && celsius(5, '%') === null && celsius('5', 'K') === null);
  const loop = (id: string, kind: string, supply: number | null, back: number | null) => ({ id, label: `${id} loop`, kind,
    supply: supply === null ? null : { value: supply, unit: 'K' }, return: back === null ? null : { value: back, unit: 'K' } });
  const taken = takenBy({ loops: [loop('Two', 'cooling', 283.15, 293.15), loop('Steam', 'heating', 400, null), loop('One', 'cooling', 278.15, null), loop('Bare', 'cooling', null, null)] } as unknown as Parameters<typeof takenBy>[0]);
  check('the run’s cooling services stand coldest first, a heating one and one with no stated supply left out',
    taken.map((x) => `${x.label} ${x.from.toFixed(0)} ${x.to === null ? '-' : x.to.toFixed(0)}`).join() === 'One 5 -,Two 10 20', JSON.stringify(taken));
  const axis = axisOf([7, 24, 37]);
  check('the axis holds every temperature with room at both ends', axis.low < 7 && axis.high > 37 && (axis.high - axis.low) / axis.step <= 10, JSON.stringify(axis));
  // The words of three readings close together: none over another, and no line to the axis through words beneath it.
  const near = [{ x: 368, long: 160 }, { x: 608, long: 156 }, { x: 676, long: 122 }];
  const at = placed(near, 256, 1022);
  check('a reading’s line to the axis passes no other reading’s words', near.every((m, i) => near.every((o, j) => i === j || !(at[i].row > at[j].row && m.x > at[j].left && m.x < at[j].left + o.long)
    && !(at[i].row === at[j].row && at[i].left < at[j].left + o.long && at[j].left < at[i].left + m.long))), JSON.stringify(at));
  check('a reading alone stands centred on its line', placed([{ x: 600, long: 100 }], 0, 1000)[0].left === 550);
  check('an area’s unit takes its raised two', prettyUnit('km2') === 'km²' && prettyUnit('m2') === 'm²' && prettyUnit('m3/hr').startsWith('m³/h'));
}

{
  // A comparison's drawing answers the value the person came from, alongside what was set.
  const { askedOf, diffsOf, marksOf } = await import('../src/workspace/marks');
  type C = Parameters<typeof askedOf>[0];
  const sheet = (duty: number, held: number) => ({ plant: 'one', findings: [], streams: [], units: [{ id: 'X1', costs: { installed: null }, duty: { ref: 'unit:X1:derived.duty', value: duty, unit: 'MW' }, values: [{ ref: 'unit:X1:design.T', value: held, unit: 'K' }] }] });
  const pair = (value: string | null, other = sheet(-4, 300)) => ({ base: sheet(-2, 310), other, before: { view: { value } } }) as unknown as C;
  const asked = askedOf(pair('unit:X1:derived.duty'), 'plant');
  check('the value a person compared from stands on its unit with both readings', asked?.ref === 'unit:X1' && /^−2(\.0+)? → −4(\.0+)? MW$/.test(asked.badge.text), JSON.stringify(asked));
  check('with nothing open, or the same in both, it says nothing more', askedOf(pair(null), 'plant') === null && askedOf(pair('unit:X1:derived.duty', sheet(-2, 300)), 'plant') === null);
  const c = pair('unit:X1:design.T');
  const held = diffsOf(c, 'process', 'massFlow', 'plant');
  const set = [{ key: 'X1.T', target: 'unit:X1', label: 'T', unit: 'K', spec: { key: 'X1.T', unit: 'K' }, a: 310, b: 300 }] as unknown as Parameters<typeof marksOf>[5];
  const marks = marksOf(c.other, [], held, new Set(), 0, set, 'plant');
  check('an input a person had open is told once, as what was set', held.size === 1 && marks.set.size === 1 && marks.diff.size === 0, JSON.stringify([[...held], [...marks.set]]));
}

{
  // A utility loop: the units that take the agent are piped, the others are in their own frame, and every one of them
  // keeps its place whatever its load, whichever run of a comparison is on the sheet, and when one run lacks it.
  const { loopHere, loopPlan } = await import('../src/workspace/loopPlan');
  const { loopChange, exactly } = await import('../src/workspace/loopCompare');
  const { sayChange } = await import('../src/workspace/LoopChanges');
  const { differenceOf, inOther, limitsOf, movedOn } = await import('../src/workspace/compare');
  const { diffsOf, dutySizes, marksOf } = await import('../src/workspace/marks');
  const { WHOLE, lensView, originsOn } = await import('../src/workspace/lens');
  const { sayLoop } = await import('../src/workspace/loopSays');
  const { textScale } = await import('../src/workspace/camera');
  const { column, columnsOf, inUnits, num, putIn, show, showChange, showValue, words: write } = await import('../src/workspace/format');
  const { entryOf, inputWords } = await import('../src/workspace/inputs');
  type Sheet = Parameters<typeof loopPlan>[0];
  type Pair = Parameters<typeof diffsOf>[0] & object;
  const MW = 3_600_000;
  const AREA: Record<string, string> = { E1: 'one', E2: 'one', E3: 'two', E10: 'two', N1: 'two', B1: 'one', P1: 'three' };
  const user = (unitId: string, mw: number, more: object = {}) => ({ unitId, duty: { ref: `unit:${unitId}:utility.water`, label: 'Water used', value: mw * MW, unit: 'kJ/hr' }, share: 0.5, flow: null, counted: true, saves: false, returns: true, words: '', ...more });
  type User = ReturnType<typeof user>;
  /** One run: its loops, each user list in the order the service gives it, the largest duty first. */
  const run = (loops: Record<string, User[]>, supplier: Record<string, string> = { water: 'W1', cold: 'P1' }) => ({
    plant: 'one', configuration: null, title: 'A plant', findings: [], streams: [], recycles: [], mainRoute: null, areas: ['one', 'two', 'three'].map((id) => ({ id, label: id, unitIds: [], leading: [] })), results: [],
    units: ['W1', ...Object.keys(AREA)].map((id) => ({ id, type: 'Placeholder unit', symbol: 'package', area: AREA[id] ?? null, values: [], duty: null, costs: { installed: null, purchase: null } })),
    loops: Object.entries(loops).map(([id, users]) => ({
      id, label: `${id.charAt(0).toUpperCase()}${id.slice(1)} loop`, kind: 'cooling', supplier: supplier[id] ?? null, supplierWords: '', words: '', limits: [], supply: null, return: null, flow: null, closes: true,
      load: { ref: `loop:${id}:load`, label: 'Loop heat load', unit: 'kJ/hr', value: Math.abs(exactly(users.filter((u) => u.counted).map((u) => u.duty.value))) },
      users: [...users].sort((a, b) => Math.abs(b.duty.value) - Math.abs(a.duty.value)),
    })),
  }) as unknown as Sheet;
  const both = (base: Sheet, other: Sheet, showing: 'base' | 'other' = 'other') => ({ base, other, showing, baseReport: null, otherReport: null, before: { view: { value: null } } }) as unknown as Pair;
  /** Where each unit stands and where its branches begin and end, by its id. */
  const places = (sheet: Sheet, beside: Sheet | null, id = 'water', aspect = 1.5) => {
    const plan = loopPlan(sheet, beside, id, aspect);
    const out: Record<string, string> = {};
    for (const n of plan.nodes) out[n.ref] = `${n.body.x + n.body.w / 2},${n.body.y + n.body.h / 2}`;
    for (const p of plan.pipes) if (p.line?.branch) out[`${p.line.side}:${p.line.branch.unit}`] = [p.line.branch.riser, p.line.branch.port].map((q) => `${q.x},${q.y}`).join(' ');
    return { plan, out };
  };
  const alone = run({ water: [user('E1', -5), user('E2', -4), user('N1', -1, { saves: true, share: null }), user('B1', -3, { counted: false, share: null })] });
  {
    const { plan } = places(alone, null);
    const seat = (id: string) => plan.nodes.find((n) => n.ref === `unit:${id}`)?.user;
    const lined = new Set(plan.pipes.flatMap((p) => p.line?.users ?? []));
    check('what heat integration saves is drawn beside its loop, with no pipe to it',
      plan.nodes.length === 5 && [...lined].sort().join() === 'E1,E2' && !seat('N1')!.counted && !seat('B1')!.counted && seat('N1')!.words.join() !== seat('B1')!.words.join(), JSON.stringify([[...lined], seat('N1'), seat('B1')]));
  }

  for (const [who, users] of [['the lowest of its column', ['E1', 'E2', 'E3', 'E10', 'P1']], ['the only one', ['E1']]] as const) {
    // Steam that goes into the process: every unit draws, and nothing comes back from the one that mixes it in.
    const all = (mixes: string | null) => places(run({ water: users.map((id) => user(id, -2, id === mixes ? { returns: false } : {})) }), null);
    const plain = all(null);
    for (const mixes of users) {
      const { plan, out } = all(mixes);
      const back = new Set(plan.pipes.filter((p) => p.line!.side === 'return').flatMap((p) => p.line!.users));
      const rest = users.filter((u) => u !== mixes);
      const ends = plan.pipes.filter((p) => p.line!.side === 'return').map((p) => p.points[p.points.length - 1]);
      const starts = new Set(plan.pipes.filter((p) => p.line!.side === 'return').map((p) => `${p.points[0].x},${p.points[0].y}`));
      const loose = ends.filter((q) => !starts.has(`${q.x},${q.y}`)).length;
      check(`a unit that mixes the agent into the process has a branch in and none back, and the others keep theirs (${mixes} of ${users.length}, ${who})`,
        !!out[`supply:${mixes}`] && !out[`return:${mixes}`] && [...back].sort().join() === [...rest].sort().join() && loose === (rest.length ? 1 : 0)
          && rest.every((u) => out[`return:${u}`] && out[`supply:${u}`]) && plan.nodes.find((n) => n.ref === `unit:${mixes}`)!.user!.counted, JSON.stringify({ back: [...back], loose, out }));
    }
    check(`and with every unit sending it back, each has both (${users.length})`, users.every((u) => plain.out[`return:${u}`]));
  }

  // The loads change places in the ranking between the two runs, and offset each other in the total.
  const list = (e1: number, e3: number, more: User[] = []) => [user('E1', e1), user('E2', -4.25), user('E3', e3), user('E10', -0.31), user('B1', -8.5, { counted: false, share: null }), ...more];
  const [first, second] = [run({ water: list(-19.87, -20.81), cold: [user('E2', -1)] }), run({ water: list(-21.18, -19.5), cold: [user('E2', -1)] })];
  const order = (s: Sheet) => s.loops[0].users.map((u) => u.unitId).join();
  const drift = (a: Record<string, string>, b: Record<string, string>) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]);
  for (const aspect of [0.8, 1.2, 1.7, 2.4]) {
    const [shown, swapped] = [places(first, second, 'water', aspect).out, places(second, first, 'water', aspect).out];
    if (aspect === 1.7) check('the two runs of this check rank their loads in another order', order(first) !== order(second), `${order(first)} | ${order(second)}`);
    check(`on a loop every unit and both ends of its branch keep one place in both runs, at aspect ${aspect}`, drift(shown, swapped).length === 0 && Object.keys(shown).length === 6 + 8, drift(shown, swapped).join());
    check(`and one run alone sets them where the comparison does, at aspect ${aspect}`, drift(places(first, null, 'water', aspect).out, shown).length === 0);
  }
  {
    // A branch, and then a whole loop, that one of the runs lacks.
    const more = run({ water: list(-21.18, -19.5, [user('P1', -2)]), cold: [user('E2', -1)] });
    const [without, withIt] = [places(first, more), places(more, first)];
    const seat = (p: typeof without) => p.plan.nodes.find((n) => n.ref === 'unit:P1')!.user!;
    check('a branch one run lacks keeps its seat there, says so, and has no line; every other unit stands where it stood',
      !seat(without).counted && seat(without).words.join(' ') === 'No water in this run' && !without.out['supply:P1'] && !!withIt.out['supply:P1'] && seat(withIt).counted
        && drift(without.out, withIt.out).every((k) => /P1$/.test(k) && k !== 'unit:P1'), JSON.stringify([seat(without), drift(without.out, withIt.out)]));
    const change = loopChange({ base: first, other: more }, 'water')!;
    const p1 = change.branches.find((b) => b.unitId === 'P1')!;
    check('a branch one run lacks counts whole in the change, and its missing side stays missing', p1.a === null && p1.b === 2 * MW && p1.change === 2 * MW && p1.moved);
    const dry = run({ water: list(-19.87, -20.81) });
    const gone = places(dry, first, 'cold');
    check('a loop one run lacks is drawn from the other with nothing piped, and both runs keep its places',
      loopHere(dry, first, 'cold')!.gone && gone.plan.pipes.length === 0 && gone.plan.nodes.every((n) => n.user!.role === 'supplier' || !n.user!.counted) && drift(gone.out, places(first, dry, 'cold').out).every((k) => /^(supply|return):/.test(k))
        && loopHere(dry, null, 'cold') === null && loopChange({ base: dry, other: first }, 'cold')!.a === null, JSON.stringify(gone.out));
  }

  // The arithmetic, at full precision.
  const c = loopChange({ base: first, other: second }, 'water')!;
  const by = (id: string) => c.branches.find((b) => b.unitId === id)!;
  check('the branches’ changes add up to the change of the load at full precision, the furthest moved first',
    Math.abs(c.sum - c.change) <= 1e-9 * c.a! && !c.moved && c.branches.filter((b) => b.moved).map((b) => b.unitId).sort().join() === 'E1,E3' && Math.abs(by('E1').change - 1.31 * MW) < 1e-3 && Math.abs(by('E3').change + 1.31 * MW) < 1e-3 && !c.branches.some((b) => b.unitId === 'B1'), JSON.stringify(c));
  const back = loopChange({ base: second, other: first }, 'water')!;
  check('swapping the runs turns every change round and moves nothing else', back.branches.every((b) => b.change === -by(b.unitId).change && b.a === by(b.unitId).b && b.b === by(b.unitId).a) && back.a === c.b && back.sum === -c.sum);
  const saving = loopChange({ base: run({ water: [user('E1', -6), user('N1', 1, { saves: true })] }), other: run({ water: [user('E1', -6), user('N1', 2, { saves: true })] }) }, 'water')!;
  check('what runs against a loop comes off its load', saving.a === 5 * MW && saving.b === 4 * MW && saving.sum === -MW && saving.branches.find((b) => b.unitId === 'N1')!.b === -2 * MW, JSON.stringify(saving));
  check('a sum keeps what each addition would round away', exactly([1e16, 1, -1e16, 1]) === 2 && exactly([]) === 0);
  const words = sayChange(c, 'plant');
  check('a load that stands the same names the branches that moved against each other', words === 'E1 places 1.310 MW more load on the loop and E3 1.310 MW less, so its load is the same in both runs.', words);
  const rising = sayChange(loopChange({ base: first, other: run({ water: list(-21.18, -20.81), cold: [user('E2', -1)] }) }, 'water')!, 'plant');
  check('a load that moved says by how much, with the branch it came from', rising === 'E1 places 1.310 MW more load on the loop, so its load rises by 1.310 MW.', rising);
  const listed = (lens: Parameters<typeof movedOn>[1]) => movedOn(both(first, second), lens, 'massFlow', 'water').map((m) => m.label).sort().join();
  check('the list beside a loop names the branches its drawing marks, and none where the lens reads no amount', listed('process') === 'E1,E3' && listed('duty') === 'E1,E3' && listed('evidence') === '', [listed('process'), listed('duty'), listed('evidence')].join(' | '));
  const on = (showing: 'base' | 'other') => [...diffsOf(both(first, second, showing), 'process', 'massFlow', 'plant', 'water')].map(([ref, b]) => `${ref} ${b.pair?.from}→${b.pair?.to} ${b.text}`).sort().join('; ');
  check('either side of a comparison marks the same two readings and the same change on the same unit', on('base') === on('other') && on('base') === 'unit:E1 19.87→21.18 +1.310 MW; unit:E3 20.81→19.50 −1.310 MW', on('base'));
  const size = (key: string, a: number, b: number) => dutySizes({ ref: `unit:E1:${key}`, value: a, unit: 'kJ/hr' } as never, { ref: `unit:E1:${key}`, value: b, unit: 'kJ/hr' } as never);
  check('every duty of a unit moves the same way: more cooling is more, on a net duty and on a batch one', ['derived.duty', 'result.Duty', 'result.Batch duty'].every((k) => size(k, -4, -5)?.to === 5 && size(k, -4, -5)?.way === 'cooling') && size('result.Height', -4, -5) === null);
  const zero = differenceOf({ a: { ref: 'unit:E1:cost', label: 'Cost', value: 0, unit: 'USD' }, b: { ref: 'unit:E1:cost', label: 'Cost', value: 4, unit: 'USD' } } as never, 'plant');
  check('a baseline of nothing has no percent', zero.kind === 'moved' && zero.share === null && zero.zero, JSON.stringify(zero));
  const v = (value: number) => ({ ref: 'unit:E1:utility.water', label: 'Water used', value, unit: 'kJ/hr' }) as never;
  check('a sum that turns a duty’s sign reads the other run’s the same way round', inOther(5, v(-5), v(-6))?.value === 6 && inOther(-5, v(-5), v(-6))?.value === -6 && inOther(-5, v(-5), v(-5))?.differs === false && inOther(7, v(-5), v(-6)) === null);
  const col = column([75.75 * MW], 'kJ/hr', 'plant');
  const told = { parameters: { values: [['unit.E1.T', 'library-default'], ['unit.gone.T', 'library-default'], ['tea.IRR', 'assumption'], ['utility.price', 'library-default']].map(([key, origin]) => ({ key, origin, value: 1 })), specs: [] } } as never;
  const origins = originsOn(first, told);
  const evidence = lensView(first, 'evidence', 'massFlow', 'plant', told);
  check('every input of a run is counted once, and one that stands on no unit is counted on the plant and said in the legend', [...origins.values()].reduce((n, e) => n + e.total, 0) === 4 && origins.get(WHOLE)?.set.join() === 'tea.IRR' && origins.get(WHOLE)?.total === 3 && /The 3 plant-wide inputs.*◆ 1 set/.test(evidence.note), evidence.note);
  const flows = columnsOf([430232.8, 1076, 133.7].map((value) => ({ value, unit: 'kg/hr' })), 'plant');
  const said = (value: number, unit = 'kg/hr') => write(flows({ value, unit })!);
  check('a list of flows stands in one unit at the same places, with one place more for its smallest', [430232.8, 1076, 133.7].map((n) => said(n)).join() === '430.23 t/h,1.08 t/h,0.13 t/h' && flows({ value: 1, unit: 'm3' }) === undefined, said(133.7));
  const wide = column([1333763, 362.7, 0.4958, 0], 'kg/hr', 'plant', undefined, { fine: true });
  check('an amount too small for its column says what it lies under, and nothing is nothing', [1333763, 362.7, 0.4958, 0].map((n) => wide.write(n)).join(' ') === '1,333.8 0.4 <0.1 0.0', [1333763, 362.7, 0.4958, 0].map((n) => wide.write(n)).join(' '));
  check('a column of money stands in whole dollars', column([1613993.2, 40.6], 'USD', 'plant').write(40.6) === '$41' && column([1613993.2, 40.6], 'USD', 'plant').write(-1613993.2, true) === '−$1,613,993');
  const parts = [21.6664, 41.4877, -37.4996].map((n) => n * MW);
  const adds = column(parts, 'kJ/hr', 'plant', undefined, { sum: 25.6545 * MW });
  const at = (n: number) => Number(adds.write(n).replace('−', '-'));
  check('the figures of a sum add up as they are shown', Math.abs(parts.reduce((n, x) => n + at(x), 0) - at(25.6545 * MW)) < 1e-9, [...parts, 25.6545 * MW].map((n) => adds.write(n)).join(' '));
  const step = (a: number, b: number, unit: string) => write(showChange(b - a, unit, 'plant', a));
  check('a change between two shown figures is the one they give, and a small one keeps its own digits', step(320292.4, 334898.6, 'USD') === '+$14,607' && step(145587.4, 152226.6, 'USD') === '+$6,640' && step(0.65891, 0.66492, 'USD/kg') === '+$0.00601/kg' && step(19.8708 * MW, 19.8704 * MW, 'kJ/hr').startsWith('−'), [step(320292.4, 334898.6, 'USD'), step(145587.4, 152226.6, 'USD'), step(0.65891, 0.66492, 'USD/kg')].join(' '));
  check('a very small number is a power of ten as it is written by hand', num(-9.476e-5) === '−9.48 × 10⁻⁵' && num(3.9106e-6) === '3.91 × 10⁻⁶' && num(1.2e12) === '1.2 × 10¹²' && inUnits('It is off by 3.1e-10.', 'plant') === 'It is off by 3.1 × 10⁻¹⁰.', num(-9.476e-5));
  check('a rate of return is a percentage, and typed as one', write(showValue({ value: 0.1, unit: '', ref: 'run:price.IRR' })) === '10 %' && entryOf({ key: 'tea.IRR', unit: '' }, 0.1, 'plant').from(12) === 0.12 && inputWords(0.1, { key: 'tea.IRR', unit: '' }, 'plant') === '10 %' && write(showValue({ value: 0.35, unit: '', label: 'Income tax' })) === '0.35');
  check('a duty in gigacalories an hour is written as the other heat flows are', write(show(1, 'Gcal/hr')) === '1.162 MW' && write(show(-17.09726024, 'Gcal/hr')) === '−19.87 MW' && write(show(1, 'Gcal/hr', 'recorded')) === '1 Gcal/h', write(show(-17.09726024, 'Gcal/hr')));
  check('a sum over a share is put in whole', putIn('(94,417,469 + 45,026,084) / 0.9 kJ/hr', 'plant') === '(26.23 + 12.51) / 0.9 MW', putIn('(94,417,469 + 45,026,084) / 0.9 kJ/hr', 'plant'));
  check('a column of amounts stands in one unit at the same places', col.unit === 'MW' && [19.87, 5.71, 75.748].map((n) => col.write(n * MW)).join() === '19.87,5.71,75.75' && column([1.31 * MW], 'kJ/hr', 'plant', 75 * MW).write(-1.31 * MW, true) === '−1.310' && column([1.31 * MW], 'kJ/hr', 'plant', 75 * MW).write(0, true) === '0.000');

  // The words of a loop keep their size in a small window, and none is based on another.
  const seven = run({ water: ['E1', 'E2', 'E3', 'E10', 'P1'].map((id, i) => user(id, -3 - i)).concat(user('B1', -8.5, { counted: false, share: null })) });
  const eight = run({ water: ['E1', 'E2', 'E3', 'E10', 'P1'].map((id, i) => user(id, i ? -3 - i + (i === 2 ? 1.5 : 0) : -4.5)).concat(user('B1', -8.5, { counted: false, share: null })) });
  const crowd: string[] = [];
  for (const [w, h] of [[776, 456], [936, 560], [604, 330]]) {
    const plan = loopPlan(eight, seven, 'water', w / h);
    const k = Math.min(w / plan.w, h / plan.h, 1);
    const s = Math.min(textScale(k), plan.words);
    if (12 * s * k < 12 - 1e-6) crowd.push(`${w}×${h}: words stand ${(12 * s * k).toFixed(1)} px tall`);
    const pair = both(seven, eight);
    const marks = marksOf(eight, [], diffsOf(pair, 'process', 'massFlow', 'plant', 'water'), new Set(), 0, [], 'plant', 'other');
    const said = sayLoop(plan, lensView(eight, 'process', 'massFlow', 'plant', null, plan.loop!.loop), marks, s, { sel: 'unit:E1', trace: null, change: loopChange(pair, 'water'), areas: new Map(), units: 'plant' });
    const boxes = [...said.units].flatMap(([id, u]) => [{ id: `${id} tag`, box: u.tag }, ...(u.card ? [{ id: `${id} card`, box: u.card.box }] : []), ...(u.name ? [{ id: `${id} name`, box: u.name.box }] : [])]).concat(said.words.map((x) => ({ id: x.key, box: x.box })));
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => {
      const [x, y] = [Math.min(a.box.x + a.box.w, b.box.x + b.box.w) - Math.max(a.box.x, b.box.x), Math.min(a.box.y + a.box.h, b.box.y + b.box.h) - Math.max(a.box.y, b.box.y)];
      if (x > 0.5 && y > 0.5) crowd.push(`${w}×${h}: ${a.id} on ${b.id}`);
    }));
    for (const id of ['E1', 'E3']) if (!said.units.get(`unit:${id}`)?.card?.card.rows.flat().some((r) => /[▲▼]/.test(r.text))) crowd.push(`${w}×${h}: ${id} moved and shows no change`);
    if (said.units.size !== plan.nodes.length) crowd.push(`${w}×${h}: a unit has no tag`);
  }
  check('in a small window a loop’s words stay 12 px tall or more, clear of each other, with a tag on every unit and the change on each branch that moved', crowd.length === 0, crowd.slice(0, 6).join('; '));

  // What a comparison with the package's own run can show.
  const report = (held: object[]) => ({ run: { engine: 'e', versions: {} }, parameters: { values: held, specs: [], impossible: {} } });
  const spec = { key: 'unit.E1.T', label: 'E1: T', unit: 'K' };
  const input = { key: spec.key, target: 'unit:E1', a: 321.15, b: 318.15, unit: 'K', spec, aOrigin: 'library-default', bOrigin: 'assumption' };
  const compared = (a: string, b: string) => ({ ...both(first, second), baseReport: report([{ key: spec.key, value: 321.15, origin: a }]), otherReport: report([{ key: spec.key, value: 318.15, origin: b }]) }) as never;
  const own = limitsOf(compared('library-default', 'assumption'), [input] as never, []);
  check('beside the package’s own run a comparison says what solving again does, and which run leaves it out', own.clear === null && own.list.some((w) => /Solving again can change many values/.test(w) && /set E1.* back to 48\.0 °C/.test(w)), JSON.stringify(own));
  const twice = limitsOf(compared('assumption', 'assumption'), [input] as never, []);
  check('two runs solved with one input apart are read as that input’s effect', twice.list.length === 0 && /One of the inputs compared differs/.test(twice.clear ?? ''), JSON.stringify(twice));

  // On the plant, heat is told by the way it goes: a column takes steam and gives to water at once, an exchanger between
  // two streams reaches no utility, and what moved between two runs is on its unit first.
  const { heatIn, waysOf } = await import('../src/workspace/heat');
  const { crowded, endDiffers, overUnit } = await import('../src/workspace/place');
  const { differences } = await import('../src/workspace/cards');
  const V = (ref: string, label: string, value: number, unit: string) => ({ ref, label, value, unit });
  /** A plant of four units in two areas: a column on both utilities, a cooler, an exchanger between streams, a tank that hands its feed on. */
  const heated = (cooler: number, column: number, feed: number, runId: string | null = 'r') => {
    const used = (id: string, agent: string, mw: number) => V(`unit:${id}:utility.${agent}`, `${agent === 'steam' ? 'Steam' : 'Cooling water'} used`, mw * MW, 'kJ/hr');
    const unit = (id: string, area: string, heat: object | null, values: object[], duty: number | null) => ({ id, area, type: 'Placeholder unit', symbol: 'package', heat, values, duty: duty === null ? null : V(`unit:${id}:derived.duty`, 'Heat duty', duty * MW, 'kJ/hr'), costs: { installed: null, purchase: null } });
    const stream = (key: string, from: string | null, to: string | null, flow: number) => ({ key, name: key, from, to, values: [V(`stream:${key}:massFlow`, 'Mass flow', flow, 'kg/hr')] });
    return {
      plant: 'one', configuration: null, title: 'A plant', runId, findings: [], recycles: [], mainRoute: null, results: [],
      areas: [{ id: 'one', label: 'one', unitIds: ['K1', 'X1'], leading: [] }, { id: 'two', label: 'two', unitIds: ['C1', 'T1'], leading: [] }],
      units: [
        unit('K1', 'one', { taken: 30 * MW, given: column * MW, passed: 0 }, [used('K1', 'steam', 30), used('K1', 'water', -column)], 30 - column),
        unit('X1', 'one', { taken: 0, given: 0, passed: 50 * MW }, [], 50),
        unit('C1', 'two', { taken: 0, given: cooler * MW, passed: 0 }, [used('C1', 'water', -cooler)], -cooler),
        unit('T1', 'two', null, [], null),
      ],
      streams: [stream('feed', null, 'T1', feed), stream('handed_on', 'T1', 'C1', feed), stream('other', null, 'K1', 7)],
      loops: [
        { id: 'steam', kind: 'heating', supplier: null, users: [{ unitId: 'K1', duty: used('K1', 'steam', 30), counted: true, saves: false, returns: true }], load: V('loop:steam:load', 'Load', 30 * MW, 'kJ/hr') },
        { id: 'water', kind: 'cooling', supplier: null, users: [['K1', column], ['C1', cooler]].map(([id, mw]) => ({ unitId: id, duty: used(id as string, 'water', -(mw as number)), counted: true, saves: false, returns: true })), load: V('loop:water:load', 'Load', (column + cooler) * MW, 'kJ/hr') },
      ],
    } as unknown as Sheet;
  };
  const [cold, warm] = [heated(20, 5, 100), heated(21.3, 3.7, 90)];
  const read = (sheet: Sheet) => lensView(sheet, 'duty', 'massFlow', 'plant', null);
  const over = (id: string) => read(cold).unit(cold.units.find((u) => u.id === id)!);
  check('a column wears what it takes and what it gives apart, and an exchanger between streams what it passes',
    over('K1')?.text === '+30.00 −5.000 MW' && over('K1')?.say === 'takes 30.00 MW and gives 5.000 MW' && over('C1')?.text === '−20.00 MW' && over('X1')?.text === '⇄ 50.00 MW' && over('T1') === null, JSON.stringify(['K1', 'C1', 'X1', 'T1'].map(over)));
  const load = (id: string) => cold.loops.find((l) => l.id === id)!.load!.value as number;
  const areas = cold.areas.map((a) => heatIn(cold.units.filter((u) => a.unitIds.includes(u.id))));
  check('what the areas take and give adds up to the loads of the loops, and heat passed between streams is in neither',
    areas.reduce((n, a) => n + a.taken!, 0) === load('steam') && areas.reduce((n, a) => n + a.given!, 0) === load('water') && read(cold).area(cold.areas[0])?.text === '+30.00 −5.000 MW' && waysOf(areas[0]).length === 2, JSON.stringify(areas));
  check('a file nothing was run for says its heat is the file’s', /^From this run\./.test(read(cold).note ?? '') && /^From this file\./.test(read(heated(20, 5, 100, null)).note ?? ''));

  const held = both(cold, warm);
  const marked = (lens: Parameters<typeof diffsOf>[1]) => [...diffsOf(held, lens, 'massFlow', 'plant')].map(([ref, b]) => `${ref} ${b.mark} ${b.text}${b.pair?.of ? ` ${b.pair.of}` : ''}`);
  check('two offsetting changes of heat are marked first on the plain drawing, each on its unit, and the flows after them',
    marked('process').slice(0, 2).sort().join('; ') === 'unit:C1 ▲ +1.300 MW cooling; unit:K1 ▼ −1.300 MW cooling' && marked('process').length === 4 && marked('duty').length === 2 && marked('evidence').length === 0, marked('process').join('; '));
  const lines = (lens: Parameters<typeof movedOn>[1]) => movedOn(held, lens, 'massFlow').map((m) => `${m.ref} ${m.of ?? ''}`.trim());
  check('the list beside it names the utility of each, and one change along a chain of streams once',
    lines('process').slice(0, 2).sort().join('; ') === 'unit:C1:utility.water cooling water; unit:K1:utility.water cooling water' && lines('process').slice(2).join() === 'stream:feed and downstream in handed_on' && lines('evidence').length === 0, lines('process').join('; '));

  // Closed areas and shared ends name what moved inside them; an open drawing shortens a change before it drops one.
  const marks = marksOf(warm, [], diffsOf(held, 'process', 'massFlow', 'plant'), new Set(), 0, [], 'plant', 'other');
  const first2 = [...marks.inside].map(([id, x]) => `${id}: ${x.tag} ${x.badge.mark} ${x.badge.text}, ${x.n}`).sort().join('; ');
  check('a closed area names the largest change inside it and counts the rest', first2 === 'one: K1 ▼ −1.300 MW, 1; two: C1 ▲ +1.300 MW, 2', first2);
  check('an end that stands for several streams says how many of them differ', endDiffers(warm.streams.filter((x) => !x.from), marks) === '1 differs' && endDiffers(warm.streams.slice(0, 1), marks) === '▼ −10 %' && endDiffers(warm.streams.slice(2), marks) === null, String(endDiffers(warm.streams.slice(0, 1), marks)));
  const node = (id: string, x: number) => ({ id, kind: 'unit', label: id, lines: [], ref: `unit:${id}`, unit: warm.units.find((u) => u.id === id), body: { x, y: 200, w: 60, h: 50 }, box: { x: x - 10, y: 150, w: 80, h: 130 }, scale: 1 });
  const room = (gap: number) => {
    const plan = { nodes: [node('C1', 100), node('K1', 100 + gap), node('T1', 100 + 2 * gap)], pipes: [], route: { nodes: new Set(), pipes: new Set() }, words: 9, w: 800, h: 500 } as unknown as Parameters<typeof crowded>[0];
    const view = lensView(warm, 'process', 'massFlow', 'plant', null);
    const out = crowded(plan, view, 2, false, marks, false).quiet;
    return ['C1', 'K1'].map((id) => (out.has(`over:${id}`) ? 'left out' : overUnit(plan.nodes.find((n) => n.id === id)!, view, marks, null, 2, out.has(`short:${id}`))!.card.rows.map((r) => r.map((p) => p.text).join('')).join(' / '))).join(' | ');
  };
  check('far off, two moved units say which way their heat goes, and where they stand close one says its change alone before either is left out',
    room(400) === '▲ +1.300 MW cooling | ▼ −1.300 MW cooling' && room(230) === '▲ +1.300 MW | ▼ −1.300 MW cooling', [room(400), room(230)].join('; '));
  const ways = differences({ text: '+1.300 MW', tone: 'plain', mark: '▲', pair: { from: '20.00', to: '21.30', bare: '▲ +1.300', of: 'cooling' } }, 'other').map((x) => x.rows.map((r) => r.map((p) => p.text).join('')).join(' / '));
  check('a change of heat says which way it goes while there is room, and keeps its unit to the last', ways.join(' | ') === '20.00 → 21.30 / ▲ +1.300 MW cooling | ▲ +1.300 MW cooling | ▲ +1.300 MW', ways.join(' | '));
}

{
  // Two splitters, each with a pipe to two vessels: pipes turn between the same columns, and none hides another's bend.
  const { layered } = await import('../src/workspace/layout');
  const unit = (id: string, h: number) => ({ id, w: 60, h, band: [10, h - 10] as [number, number] });
  const at = layered([unit('F', 50), unit('G', 50), unit('S1', 50), unit('S2', 50), unit('V', 110), unit('W', 110), unit('P', 60)],
    [['F', 'S1'], ['G', 'S2'], ['S1', 'V'], ['S1', 'W'], ['S2', 'V'], ['S2', 'W'], ['P', 'V'], ['V', 'W']].map(([from, to]) => ({ id: `${from}-${to}`, from, to, main: to === 'V' && from === 'P' })), { aspect: 1.6 });
  const runs = [...at.routes.values()].flatMap((r) => r.points.slice(1).map((b, i) => ({ id: r.id, a: r.points[i], b })));
  const hidden = runs.flatMap((h) => runs.filter((v) => {
    if (v.id === h.id || h.a.y !== h.b.y || v.a.x !== v.b.x) return false;
    const [l, r, t, b] = [Math.min(h.a.x, h.b.x), Math.max(h.a.x, h.b.x), Math.min(v.a.y, v.b.y), Math.max(v.a.y, v.b.y)];
    return v.a.x > l + 0.5 && v.a.x < r - 0.5 && h.a.y > t + 0.5 && h.a.y < b - 0.5 && Math.min(v.a.x - l, r - v.a.x, h.a.y - t, b - h.a.y) < 9;
  }).map((v) => `${h.id} over ${v.id}`));
  check('no crossing falls on the bend of a pipe', hidden.length === 0, hidden.join(', '));
  const steps = [...at.routes.values()].filter((r) => r.points.some((p, i) => i > 0 && i + 2 < r.points.length && p.x === r.points[i + 1].x && Math.abs(p.y - r.points[i + 1].y) < 8)).map((r) => r.id);
  check('no pipe takes a step too small to read as a bend', steps.length === 0, steps.join(', '));
}

{
  // Whole-plant views of dense plants: every pipe on its own line, square, and clear of every name and its reading.
  const { LEAST_WORDS, overview } = await import('../src/workspace/overview');
  const { endWidth, LEADING } = await import('../src/workspace/text');
  type O = Parameters<typeof overview>;
  const wrong: string[] = [];
  for (let seed = 1; seed <= 12; seed++) {
    let x = seed * 7919;
    const upTo = (n: number) => (x = (x * 48271) % 2147483647) % n;
    const ids = Array.from({ length: 5 + (seed % 6) }, (_, i) => `A${i}`);
    const stream = (key: string, name: string) => ({ key, id: key, name });
    const ties: { id: string; from: string | null; to: string | null; streams: ReturnType<typeof stream>[]; main: boolean; returns: boolean }[] = [];
    const main = ids.slice(0, 4);
    main.slice(1).forEach((to, i) => ties.push({ id: `m${i}`, from: main[i], to, streams: [stream(`m${i}`, 'm')], main: true, returns: false }));
    for (let i = 0; i < ids.length + 3; i++) {
      const [from, to] = [ids[upTo(ids.length)], ids[upTo(ids.length)]];
      if (from !== to && !ties.some((t) => t.from === from && t.to === to)) ties.push({ id: `t${i}`, from, to, streams: [stream(`t${i}`, 't')], main: false, returns: false });
    }
    for (const id of ids) for (let i = 0; i < 4; i++) if (upTo(3)) ties.push({ id: `e${id}${i}`, from: i % 2 ? id : null, to: i % 2 ? null : id, streams: [stream(`e${id}${i}`, upTo(2) ? 'a name in two lines' : 'short')], main: false, returns: false });
    const sheet = { areas: ids.map((id) => ({ id, label: id, unitIds: [`U${id}`], leading: [] })), units: ids.map((id) => ({ id: `U${id}`, area: id, type: 'Placeholder', symbol: 'package' })), streams: [], mainRoute: { unitIds: main.map((id) => `U${id}`), streamKeys: [] } };
    for (const [wide, aspect, words] of [[1.25, 1.25, LEAST_WORDS], [1.85, 1.4, LEAST_WORDS], [2.35, 1.6, 3]]) {
      const plan = overview(sheet as unknown as O[0], ties as unknown as O[1], wide, aspect, words);
      const said = `${seed} at ${aspect}, words at ${words}`;
      const runs = plan.pipes.flatMap((p) => p.points.slice(1).map((b, i) => ({ id: p.id, a: p.points[i], b })));
      const span = (g: (typeof runs)[number], k: 'x' | 'y') => [Math.min(g.a[k], g.b[k]), Math.max(g.a[k], g.b[k])];
      for (const g of runs) if (Math.abs(g.a.x - g.b.x) > 0.5 && Math.abs(g.a.y - g.b.y) > 0.5) wrong.push(`${said}: ${g.id} slants`);
      runs.forEach((g, i) => runs.slice(i + 1).forEach((o) => {
        for (const [k, n] of [['x', 'y'], ['y', 'x']] as const) {
          if (g.id === o.id || span(g, k)[1] - span(g, k)[0] > 0.5 || span(o, k)[1] - span(o, k)[0] > 0.5 || Math.abs(g.a[k] - o.a[k]) > 4) continue;
          if (Math.min(span(g, n)[1], span(o, n)[1]) - Math.max(span(g, n)[0], span(o, n)[0]) > 4) wrong.push(`${said}: ${g.id} on the line of ${o.id}`);
        }
      }));
      const ends = plan.nodes.filter((n) => n.kind === 'end').map((n) => {
        const w = endWidth(n.lines!, words) - 18;
        const top = n.at! - (n.lines!.length * LEADING * words) / 2;
        const left = n.side === 'in' ? n.box.x + n.box.w - 12 - w : n.box.x + 14;
        return { id: n.id, x0: left, x1: left + w, y0: top, y1: top + (n.lines!.length + 1) * LEADING * words };
      });
      ends.forEach((e, i) => {
        for (const o of ends.slice(i + 1)) if (Math.min(e.x1, o.x1) > Math.max(e.x0, o.x0) && Math.min(e.y1, o.y1) > Math.max(e.y0, o.y0)) wrong.push(`${said}: ${e.id} over ${o.id}`);
        for (const g of runs) if (span(g, 'x')[1] > e.x0 && span(g, 'x')[0] < e.x1 && span(g, 'y')[1] > e.y0 && span(g, 'y')[0] < e.y1) wrong.push(`${said}: ${g.id} through ${e.id}`);
      });
    }
  }
  check('in a whole-plant view every pipe keeps a line of its own, square, and clear of the names and their readings', wrong.length === 0, `${wrong.length}: ${wrong.slice(0, 6).join('; ')}`);
}

{
  // A saved comparison is known by its two records in their order, wherever on the sheet it was kept, and its page
  // names each output as the sheet does.
  const { pinOfPair } = await import('../src/workspace/keepPin');
  type Kept = Parameters<typeof pinOfPair>[0][number];
  const pin = (id: string, at: string, more: object = {}) => ({ id, kind: 'pin', title: id, refs: [], flowsheetId: 'run-a', compareTo: 'run-b', area: null, grouped: true, loop: null, by: 'A person', at, ...more }) as unknown as Kept;
  const pins = [pin('plant', '2026-01-01'), pin('loop', '2026-01-03', { loop: 'water' }), pin('later', '2026-01-02'), pin('answer', '2026-01-09', { turnId: 't' }), pin('swapped', '2026-01-09', { flowsheetId: 'run-b', compareTo: 'run-a' }), pin('view', '2026-01-09', { kind: 'view' }), pin('alone', '2026-01-09', { compareTo: null })];
  const pair = { base: 'run-a', other: 'run-b' };
  const on = (scope?: Parameters<typeof pinOfPair>[2]) => pinOfPair(pins, pair, scope)?.id;
  check('a comparison is kept as its newest pin, on the part of the sheet asked about, and swapped it is another', on() === 'loop' && on({ area: null, grouped: true, loop: null }) === 'later' && on({ area: null, grouped: true, loop: 'water' }) === 'loop' && on({ area: 'one', grouped: true, loop: null }) === undefined && pinOfPair(pins, { base: 'run-b', other: 'run-a' })?.id === 'swapped');
  const { readFileSync } = await import('node:fs');
  const words = (file: string, from: string, quote: RegExp) => new Map([...readFileSync(new URL(`../${file}`, import.meta.url), 'utf8').split(from)[1].split(/\n\};?\n/)[0].matchAll(quote)].map((m) => [m[1], m[2].replace(/’/g, "'")]));
  const [page, sheet] = [words('src/lib/studies.ts', 'const OUTPUT_WORDS', /'([\w.]+)': '([^']+)'/g), words('core/openferment_core/engine/sheet.py', '_RUN_LABELS = {', /"([\w.]+)": "([^"]+)"/g)];
  check('a comparison’s page calls each output what the sheet calls it', sheet.size > 10 && page.size === sheet.size && [...sheet].every(([k, w]) => page.get(k) === w), [...sheet].filter(([k, w]) => page.get(k) !== w).map(([k]) => k).join());
}

{
  // One name for a run, wherever it is named: the scenario's, or what is behind it where no scenario made it.
  const { givenTo, holding, plantOf, ranOn, setWords, titleOfId, titleOfRun, titleOnSheet } = await import('../src/workspace/runNames');
  type Known = Parameters<typeof titleOfRun>[1] & object;
  type Run = Parameters<typeof titleOfRun>[0];
  const given = (name: string, value: number, kind = 'person-assumption', unit = 'K') => ({ name, quantity: { value, unit, origin: { kind } } });
  const run = (id: string, inputs: object[] = [], more: object = {}) =>
    ({ id, engine: 'biosteam', plant: 'one', configuration: null, status: 'done', at: `2026-01-0${id}T00:00:00Z`, by: 'A person', scenarioId: null, inputs: [given('basis', 1, 'convention'), ...inputs], sff: { recordId: `run-${id}` }, ...more }) as unknown as Run;
  const [own, named, again, unnamed, other] = [run('1'), run('2', [given('unit.E1.T', 320)], { scenarioId: 's' }), run('3', [given('unit.E1.T', 320)], { scenarioId: 's' }), run('4', [given('unit.E1.T', 300)]), run('5', [], { plant: 'two' })];
  const known = (runs: Run[]) => ({ runs, scenarios: [{ id: 's', title: 'A warmer outlet' }], records: [{ id: 'run-5', title: 'Another plant (made for a test): with words' }], sheet: null, report: null, units: 'plant' }) as unknown as Known;
  const all = known([own, named, again, unnamed]);
  const sheet = (runId: string | null, more: object = {}) => ({ runId, scenarioTitle: null, origin: runId ? 'run' : 'imported', title: 'A plant (with a long title)', ...more }) as unknown as Parameters<typeof titleOnSheet>[0];
  check(
    'a run has one name on its sheet, in a list and by its id alone',
    titleOfRun(own, all) === 'Package default run' && titleOnSheet(sheet('1'), all) === titleOfRun(own, all) && titleOfId('1', all) === titleOfRun(own, all) && titleOfRun(named, all) === 'A warmer outlet' && titleOnSheet(sheet('2', { scenarioTitle: 'A warmer outlet' }), all) === titleOfId('2', all) && titleOnSheet(sheet(null), all) === 'Imported file' && titleOfId('9', all) === null,
  );
  check('a run somebody set values for outside a scenario is named by them, on its sheet too', titleOfRun(unnamed, all) === setWords(unnamed, all) && /^E1 T 26/.test(titleOfRun(unnamed, all)) && titleOnSheet(sheet('4'), all) === titleOfRun(unnamed, all), titleOfRun(unnamed, all));
  const { useStore } = await import('../src/store');
  const before = useStore.getState().scenarios;
  useStore.setState({ scenarios: [{ id: 'p', name: 'A Proforma scenario' }] as never });
  check('a run of a Proforma scenario is named by the scenario', titleOfRun(run('6', [given('unit.E1.T', 300)], { scenarioId: 'p' }), all) === 'A Proforma scenario');
  useStore.setState({ scenarios: before });
  const parts = run('7', [], { configuration: 'vessel a1b2, train run c3d4' });
  check('a flowsheet built from a vessel and a train is named without their ids', plantOf(parts, known([own, parts])) === 'one' && ranOn(parts) === 'one', ranOn(parts));
  check('the plant is said beside a run where the project has run more than one', plantOf(own, all) === null && plantOf(other, known([own, other])) === 'Another plant' && plantOf(own, known([own, other])) === 'one');
  const draft = (value: number, unit = 'K') => ({ plant: 'one', configuration: null, set: [{ key: 'unit.E1.T', value, unit }] });
  check(
    'values solved already are known by the first run that holds them, in one unit, and a value of the package’s own leaves an input as it was',
    holding(givenTo(again), all.runs, { but: '3' })?.id === '2' && holding(draft(300), all.runs)?.id === '4' && holding(draft(300, 'degC'), all.runs) === null && holding(draft(301), all.runs) === null && holding(draft(280), all.runs, { own: () => 280 })?.id === '1' && holding({ ...draft(300), plant: 'two' }, all.runs) === null,
  );
}

{
  // From far off, tags and readings take turns: none is based on another, and the unit in hand keeps its own.
  const { crowded } = await import('../src/workspace/place');
  type Q = Parameters<typeof crowded>;
  const unit = (id: string, x: number) => ({ id, ref: `unit:${id}`, kind: 'unit', label: id, unit: { id }, box: { x, y: 0, w: 40, h: 40 }, body: { x, y: 0, w: 40, h: 40 } });
  const plan = { nodes: [unit('LONG-ONE', 0), unit('LONG-TWO', 60), unit('L3', 400)], pipes: [], frames: [{}], loop: undefined } as unknown as Q[0];
  const [view, marks] = [{ lens: 'process', unit: () => null, pipe: () => ({}) } as unknown as Q[1], { diff: new Map(), set: new Map() } as unknown as Q[4]];
  const left = (s: number, first: string | null) => [...crowded(plan, view, s, false, marks, true, first ? { s, refs: [first], traced: null } : undefined).quiet].join();
  check('a tag with no room waits for a closer view, and the unit in hand keeps its tag', left(1, null) === '' && left(2.4, null) === 'LONG-TWO' && left(2.4, 'unit:LONG-TWO') === 'LONG-ONE', [left(1, null), left(2.4, null), left(2.4, 'unit:LONG-TWO')].join(' | '));
  const size = (s: number, large: number, refs: string[]) => [...crowded(plan, view, s, false, marks, true, { s: large, refs, traced: null }).size].map(([id, z]) => `${id} ${z}`).join();
  check('what is in hand stands at its full size where that has room, and at the drawing’s where a word stands in its way',
    size(1.2, 1.6, ['unit:L3']) === 'L3 1.6' && size(1.2, 1.6, []) === '' && size(1.2, 1.6, ['unit:LONG-ONE', 'unit:LONG-TWO']) === '' && size(2.4, 3, ['unit:L3', 'unit:LONG-ONE']) === 'L3 3,LONG-ONE 3', [size(1.2, 1.6, ['unit:L3']), size(1.2, 1.6, ['unit:LONG-ONE', 'unit:LONG-TWO']), size(2.4, 3, ['unit:L3', 'unit:LONG-ONE'])].join(' | '));
}

{
  // A short pipe of the main route between two units has no room for its words: they are apart with a leader, clear of
  // both units, of every pipe and of every other word. A quiet pipe's words wait, and several streams say how many.
  const { overlap, placeApart, placeLabels, speaks } = await import('../src/workspace/place');
  type A = Parameters<typeof placeApart>;
  const unit = (id: string, x: number) => ({ id, ref: `unit:${id}`, kind: 'unit', label: id, unit: { id }, box: { x, y: 100, w: 60, h: 60 }, body: { x, y: 100, w: 60, h: 60 } });
  const stream = (key: string) => ({ key, id: key, from: null, to: null });
  const pipe = (id: string, y: number, main: boolean, n = 1) => ({ id, streams: Array.from({ length: n }, (_, i) => stream(`${id}${n > 1 ? i : ''}`)), from: 'unit:P1', to: 'unit:P2', points: [{ x: 60, y }, { x: 100, y }], returns: false, main });
  const nodes = [unit('P1', 0), unit('P2', 100)];
  const plan = { nodes, pipes: [pipe('leading', 120, true), pipe('minor', 145, false)], frames: [], w: 160, h: 200, words: 3 } as unknown as A[0];
  const { lensView } = await import('../src/workspace/lens');
  const sheet = { streams: plan.pipes.flatMap((p) => p.streams), units: [], areas: [], recycles: [], loops: [], mainRoute: null, findings: [] } as unknown as Parameters<typeof lensView>[0];
  const view = lensView(sheet, 'process', 'massFlow', 'plant', null);
  const held = nodes.map((n) => ({ box: n.body, w: 14 })) as unknown as A[3];
  const said = placeLabels(plan, view, 1, false, held, new Set());
  const apart = placeApart(plan, view, 1, held, [], said, new Set(), 1);
  const lines = plan.pipes.map((p) => ({ x: p.points[0].x, y: p.points[0].y - 2, w: 40, h: 4 }));
  check('words of the main route with no room along their pipe stand apart with a leader, clear of units and pipes, and a quiet pipe’s wait',
    said.size === 0 && apart.map((c) => c.id).join() === 'apart:leading' && !!apart[0].leader && ![...held.map((h) => h.box), ...lines].some((b) => overlap(b, apart[0].box) > 0), JSON.stringify([[...said.keys()], apart]));
  const many = pipe('several', 120, false, 3) as unknown as Parameters<typeof speaks>[0];
  check('several streams drawn as one say how many they are, and an end’s pipe leaves the words to its end', speaks(many, view) === '3 streams' && speaks({ ...many, from: 'end:in:x' }, view) === null, String(speaks(many, view)));
}

{
  // ── the directory: five reference sites, each statement with its source ──
  const { ABOUT, DIRECTORY, SITES, dated, evidenceSpan, factOf, familyWord, find, howExact, madeWord, operatorWords, quantitiesOf, quantityRows, rounded, dateWord } = await import('../src/atlas/sites');
  const each = <T,>(of: (s: (typeof SITES)[number]) => T[]) => SITES.flatMap((s) => of(s).map((v) => [s, v] as const));
  const bad = (rows: readonly (readonly [{ id: string }, unknown])[]) => rows.map(([s, v]) => `${s.id}: ${typeof v === 'string' ? v : JSON.stringify(v).slice(0, 90)}`).join(' | ');
  const day = /^\d{4}(-\d{2}(-\d{2})?)?$/;
  check('the directory holds the five places its owner allowed, each with an id of its own', DIRECTORY.sites.map((s) => s.id).sort().join() === 'costa-pinto,jewell,limeira,panipat,sarina' && /^\d{4}-\d{2}-\d{2}(\.\d+)?$/.test(DIRECTORY.edition));
  const facts = each((s) => s.facts);
  const loose = facts.filter(([s, f]) => {
    const source = s.sources.find((x) => x.id === f.source);
    return !source || !f.locator || !f.says || !f.label || !(f.date === null || day.test(f.date)) || !ABOUT.includes(f.about) || (f.review === 'read in the document') !== (source.readOn !== null) || (f.review === 'read in the document' && !f.quote);
  });
  check('every statement names a source of its site that was read, where in it, a date or none, its words and how far it was checked', facts.length > 0 && !loose.length, bad(loose));
  const adrift = facts.filter(([s, f]) => (f.date === s.sources.find((x) => x.id === f.source)?.date) === !!f.datedBy);
  check('a statement has the date of its document, and one with a date of its own says why', !adrift.length && facts.some(([, f]) => f.datedBy), bad(adrift));
  const told = [dated(SITES.find((s) => s.id === 'panipat')!, factOf(SITES.find((s) => s.id === 'panipat')!, 'commissioned')!), dated(SITES.find((s) => s.id === 'jewell')!, factOf(SITES.find((s) => s.id === 'jewell')!, 'production')!)];
  check('an undated page is said to be undated whenever the event was, and a page’s stamp is called one', told.join() === 'Operator’s page, no date stated,Operator’s page, stamped 22 December 2026', told.join());
  const summed = each((s) => [...s.rests.feedstock, ...s.rests.route].filter((k) => !factOf(s, k)));
  check('the lines on feedstock and route rest on statements that exist, and an operator is named with a document that was read', !summed.length && SITES.every((s) => s.rests.feedstock.length && s.rests.route.length && s.sources.some((x) => x.id === s.operator.source && x.readOn && x.date === s.operator.asOf) && operatorWords(s).startsWith(`${s.operator.name}, `)), bad(summed));
  const stood = facts.filter(([, f]) => f.state !== undefined && (f.about !== 'unit' || !/\b20\d\d\b.*\.$/.test(f.state)));
  check('a statement of how a unit stood is about the unit and says when', !stood.length && facts.some(([, f]) => f.state), bad(stood));
  const many = each((s) => (s.facts.length < 6 || s.facts.length > 12 || new Set(s.facts.map((f) => f.key)).size !== s.facts.length || !['feedstock', 'route'].every((k) => s.facts.some((f) => f.key === k)) ? [s.facts.length] : []));
  check('a site has six to twelve statements, each under a key of its own, its feedstock and its route among them', !many.length, bad(many));
  // Where things come from and go to (ADR-023): each depends on a statement, and each dot is where the ground has its
  // name.
  const reaches = each((s) => s.reach);
  const [baseWorld, ...baseParts] = ['world', 'region-a', 'region-b', 'region-c', 'region-d'].map((n) => JSON.parse(readFileSync(join(import.meta.dirname, '..', 'src', 'atlas', 'base', `${n}.json`), 'utf8')) as { words: [string, string, number, number, ...unknown[]][] });
  const harbours = (JSON.parse(readFileSync(join(import.meta.dirname, '..', 'src', 'atlas', 'base', 'ports.json'), 'utf8')) as { ports: [string, number, number][] }).ports;
  const groundWords = [...[baseWorld, ...baseParts].flatMap((g) => g.words), ...harbours.map((p) => ['port', ...p] as const)];
  const adriftReach = reaches.filter(([s, r]) => !factOf(s, r.fact) || !r.short || !['in', 'out'].includes(r.way) || (r.draw.as !== 'words' && !r.draw.places.length) || !s.pathway.some((p) => p.facts.includes(r.fact)));
  check('what a plant takes in and sends out rests on a statement the plant’s pathway opens, and a plant with no way out keeps that among its open questions', reaches.length > 0 && SITES.every((s) => s.reach.some((r) => r.way === 'in') && (s.reach.some((r) => r.way === 'out') || s.open.some((o) => /name no destination/.test(o)))) && !adriftReach.length, bad(adriftReach));
  const spots = reaches.flatMap(([s, r]) => (r.draw.as === 'words' ? [] : [...r.draw.places, ...(r.draw.as === 'places' && r.draw.via ? [r.draw.via] : [])].map((p) => [s, p] as const)));
  const kmTo = (p: { latitude: number; longitude: number }, lon: number, lat: number) => Math.hypot((p.longitude - lon) * Math.cos((lat * Math.PI) / 180), p.latitude - lat) * 111.3;
  const unmoored = spots.filter(([, p]) => {
    const on = groundWords.filter(([, name]) => name === p.onGround);
    // A country's dot is at the country's own word, a town's within a town's breadth, a river's district along the river.
    const near = on.some(([, , lon, lat]) => kmTo(p, lon, lat) < (p.kind === 'country' ? 700 : p.kind === 'district' ? 120 : 40));
    return p.onGround ? !near : !p.note;
  });
  check('each place stands where the map’s ground has its name, or says where its dot stands and why', spots.length > 0 && !unmoored.length, bad(unmoored));
  const overlong = reaches.filter(([, r]) => r.short.length > 70 || /\d/.test(r.short));
  check('a line of reach is short and carries no figure', !overlong.length, bad(overlong));
  const owned = reaches.filter(([s, r]) => (factOf(s, r.fact)?.about === 'company') !== /company/.test(r.short));
  check('a line of reach that rests on a statement about the company says so', !owned.length && reaches.some(([, r]) => /company/.test(r.short)), bad(owned));
  const long = each((s) => [...s.facts, s.position].flatMap((f) => [f.quote, f.translated ?? '']).filter((q) => q.split(/\s+/).length >= 40));
  check('a quotation stays under forty words', !long.length, bad(long));
  const sources = each((s) => s.sources);
  const wrong = sources.filter(([, x]) => !/^https?:\/\//.test(x.url) || !x.title || !x.publisher || !(x.date === null || day.test(x.date)) || !(x.readOn === null || day.test(x.readOn)));
  check('a source has its address, its publisher, a date or none, and the day it was read or that it stayed closed', !wrong.length && new Set(sources.map(([s, x]) => `${s.id}/${x.id}`)).size === sources.length, bad(wrong));
  const placed = SITES.filter((s) => {
    const p = s.position;
    const source = s.sources.find((x) => x.id === p.source);
    return !source || (source.readOn === null) !== (p.review !== 'read in the document') || !p.asWritten || !p.pointIs || !p.uncertaintyWhy || (p.uncertaintyKm === null) !== p.uncertaintyWhy.startsWith('Unknown.') || (p.uncertaintyKm === null) !== howExact(s).endsWith('accuracy unknown') || Math.abs(p.latitude) > 90 || Math.abs(p.longitude) > 180 || p.others.some((o) => !s.sources.some((x) => x.id === o.source));
  });
  check('a point says what it marks, as it was written, how far off it may be or that this is unknown, and by which document', !placed.length, placed.map((s) => s.id).join());
  const amounts = facts.flatMap(([s, f]) => quantitiesOf(f).map((q) => [s, q] as const));
  const digits = (n: number) => String(n).replace(/\D/g, '');
  const changed = amounts.filter(([, q]) => !digits(Number(q.asWritten.replace(/(\d),(\d{3})/g, '$1$2').replace(/(\d),(\d)/, '$1.$2').match(/[\d.]+/)?.[0] ?? NaN)).startsWith(digits(q.value)) || !q.unit || !q.measures || !['ethanol', 'pectin', 'feedstock', 'power'].includes(q.counts));
  check('every quantity keeps the figure its source wrote, in the unit it wrote it in, and says what it counts', amounts.length > 0 && !changed.length, bad(changed));
  const off = amounts.filter(([, q]) => q.converted && Math.abs((q.value * q.converted.factor) / q.converted.value - 1) > 0.005);
  check('a converted figure is the written one times its factor, rounded by less than half a hundredth', !off.length && amounts.some(([, q]) => rounded(q)), bad(off));
  const named = each((s) => [...s.answer.map((a) => a.facts), ...s.pathway.map((p) => p.facts), ...(s.sideBySide?.rows.flatMap((r) => r.cells.map((c) => c.facts)) ?? [])]);
  const lost = named.filter(([s, keys]) => !keys.length || keys.some((k) => k !== 'position' && !s.facts.some((f) => f.key === k)));
  check('every part of an answer, a pathway and a pair set side by side opens statements that exist', !lost.length, bad(lost));
  const strays = each((s) => [...s.pathway.filter((p) => (p.role === 'aside') !== !!p.beside || (p.beside?.step !== undefined && !s.pathway.some((q) => q.id === p.beside!.step && q.role !== 'aside'))).map((p) => p.id)]);
  check('what stands beside a pathway names the step it joins, or serves the plant as a whole', !strays.length && SITES.some((s) => s.pathway.some((p) => p.beside && !p.beside.step)), bad(strays));
  const sides = each((s) => s.differ.flatMap((d) => d.sides));
  const vague = sides.filter(([s, d]) => {
    if ('fact' in d) return !factOf(s, d.fact);
    if ('point' in d) return !s.position.others.some((o) => o.source === d.point);
    return !d.says || !s.sources.some((x) => x.id === d.source && x.readOn) || d.locator === '' || d.quote === '' || (d.quote ?? '').split(/\s+/).length >= 40 || Object.keys(d).sort().join() !== 'locator,quote,says,source';
  });
  check('each side of a difference is a statement, a published point, or a document that was read with its words and its place in it, or none said', SITES.every((s) => s.differ.length > 0 && s.differ.every((d) => d.sides.length > 1)) && !vague.length, bad(vague));
  check('each page asks a question of its own, and names what is open and what to ask next', new Set(SITES.map((s) => s.question)).size === SITES.length && SITES.every((s) => s.open.length && s.nextQuestion.endsWith('?') && s.answer.length));
  // A run takes inputs as { name, quantity: { value, unit, origin } } (docs/api/runs.md), and a scenario as assumptions and overrides.
  const keys = new Set<string>();
  JSON.stringify(DIRECTORY, (k, v) => (keys.add(k), v));
  const inputs = ['inputs', 'origin', 'overrides', 'assumptions', 'parameters', 'settable', 'default', 'plant', 'engine', 'configuration'].filter((k) => keys.has(k));
  check('nothing in the directory has a shape a run could read as an input', !inputs.length, inputs.join());
  const finds: [string, string][] = [['Iowa', 'jewell'], ['Jewell', 'jewell'], ['corn', 'jewell'], ['sugarcane', 'costa-pinto,sarina'], ['bagasse', 'costa-pinto'], ['rice straw', 'panipat'], ['molasses', 'sarina'], ['Sao Paulo', 'costa-pinto,limeira'], ['são paulo', 'costa-pinto,limeira'], ['orange peel', 'limeira'], ['pectin', 'limeira'], ['laranja', 'limeira'], ['RAIZEN', 'costa-pinto'], ['usina', 'costa-pinto'], ['bagaco', 'costa-pinto'], ['Haryana', 'panipat'], ['parali', 'panipat'], ['IOCL', 'panipat'], ['queensland', 'sarina'], ['Horizon Ethanol', 'jewell'], ['cellulosic', 'costa-pinto,panipat'], ['usa', 'jewell'], ['zebra', '']];
  const missed = finds.flatMap(([words, ids]) => {
    const got = find(words).map((f) => f.site.id).sort().join();
    return got === ids ? [] : [`${words}: ${got || 'nothing'}`];
  });
  check('search finds a place by its name, region, feedstock and other names, whatever the case and the accents', !missed.length && find('').length === SITES.length, missed.join(' | '));
  check('a place found by a word the list leaves out says which word', find('parali')[0].by === 'parali' && find('Iowa')[0].by === null);
  const [a, b] = [SITES.find((s) => s.id === 'costa-pinto')!, SITES.find((s) => s.id === 'panipat')!];
  const rows = quantityRows(a, b);
  check('two sites side by side keep capacity, ethanol made and a goal apart, and show every figure once',
    rows.map((r) => r.head).join() === 'Ethanol capacity,Ethanol made,Ethanol goal,Other figures' && rows.flatMap((r) => r.cells.flat().flatMap((c) => c.quantities)).length === [a, b].flatMap((s) => s.facts.flatMap(quantitiesOf)).length && rows.every((r) => r.cells.flat().every((c) => c.quantities.every((q) => q.counts === 'ethanol' === r.made))));
  const orange = SITES.find((s) => s.id === 'limeira')!;
  check('a plant that makes something else stands under a head of its own, and a plant with no model beside it says so nowhere as one',
    quantityRows(a, orange).map((r) => r.head).join() === 'Ethanol capacity,Ethanol made,Pectin capacity,Other figures' && !orange.model && madeWord(orange.family) === 'pectin' && familyWord(orange.family) === 'Citrus pectin' && SITES.filter((s) => !s.model).length === 1, quantityRows(a, orange).map((r) => r.head).join());
  const mixed = SITES.flatMap((x) => SITES.filter((y) => y !== x).flatMap((y) => quantityRows(x, y).flatMap((r) => r.cells.filter((c) => c.some((d, i) => i > 0 && ABOUT.indexOf(c[i - 1].fact.about) > ABOUT.indexOf(d.fact.about))).map(() => `${x.id}/${y.id} ${r.head}`))));
  check('the unit’s own figures stand before the mill’s and the company’s', !mixed.length, mixed.join());
  const span = evidenceSpan(SITES.find((s) => s.id === 'sarina')!);
  const cane = evidenceSpan(SITES.find((s) => s.id === 'costa-pinto')!);
  check('the dates of the evidence are those of documents on the unit: a register beside it widens nothing', cane.first === '2016-04-28' && cane.last === '2026-04-30' && cane.read === 12, JSON.stringify(cane));
  check('the span of the evidence counts what has no date and what stayed closed', span.closed === 1 && span.undated === 3 && span.read === 6 && span.first === '2025-06' && span.last === '2026-08-27' && dateWord(null) === 'no date stated' && dateWord('2025-06') === 'June 2025' && dateWord('2022-08-10') === '10 August 2022', JSON.stringify(span));
}

// ── the named sizes (tailwind.config.js), drawn at /settings/kit ──

{
  const src = join(import.meta.dirname, '..', 'src');
  const literal = /text-\[[\d.]+px\]|font-size: *[\d.]+px|fontSize: *\d/g;
  const held = (readdirSync(src, { recursive: true }) as string[]).filter((f) => /\.(tsx?|css)$/.test(f)).flatMap((f) => (readFileSync(join(src, f), 'utf8').match(literal) ?? []).map(() => f));
  // Sizes with no named step. Lower this when one takes a name.
  const LITERAL_SIZES = 57;
  check(`${LITERAL_SIZES} type sizes in src are written in pixels, and no more`, held.length === LITERAL_SIZES, `${held.length}: ${[...new Set(held)].join(', ')}`);

  const serif = (readdirSync(join(src, 'screens')) as string[]).concat((readdirSync(join(src, 'components')) as string[]).map((f) => `../components/${f}`)).filter((f) => f.endsWith('.tsx') && /font-serif text-(page|section)-title/.test(readFileSync(join(src, 'screens', f), 'utf8')));
  check('interface titles are Plex Sans, and a paper keeps its own headings in Spectral', serif.join() === 'PaperReader.tsx', serif.join(', '));

  const { theme } = (await import('../tailwind.config.js' as string)).default as { theme: { borderRadius: object; boxShadow: object; extend: { fontSize: object } } };
  const kit = readFileSync(join(src, 'screens/SettingsKit.tsx'), 'utf8');
  const names = [...Object.keys(theme.extend.fontSize).map((n) => `text-${n}`), ...Object.keys(theme.borderRadius).map((n) => `rounded-${n}`), ...Object.keys(theme.boxShadow).map((n) => `shadow-${n}`)];
  const undrawn = names.filter((n) => !/-(none|full)$/.test(n) && !kit.includes(`'${n}'`));
  check('the kit page draws every named size, radius and shadow', undrawn.length === 0, undrawn.join(', '));
}

// ── a study and its place, an address and what it shows, and a name asked as something is signed (ADR-021) ──
{
  const addressOf = (hash: string, project: string | null, path: string) => atlasOf({ path, segments: path.split('/').filter(Boolean), query: new URLSearchParams(), hash, project });
  const shows = (['/', '/map', '/site/jewell', '/case/panipat', '/compare/jewell', '/compare/jewell/sarina', '/projects', '/settings', '/overview'] as const).map((p) => `${p} ${JSON.stringify(addressOf(p, null, p))}`);
  check(
    'the bare address, a site, its case and a comparison are the map’s, and the projects and settings are screens of their own',
    shows.join(' ') === '/ {"view":"map"} /map {"view":"map"} /site/jewell {"view":"site","a":"jewell"} /case/panipat {"view":"case","a":"panipat"} /compare/jewell {"view":"compare","a":"jewell"} /compare/jewell/sarina {"view":"compare","a":"jewell","b":"sarina"} /projects null /settings null /overview null',
    shows.join(' '),
  );
  const inside = ['/', '/map', '/sheet/r', '/site/jewell'].map((p) => JSON.stringify(addressOf(`/p/x${p}`, 'x', p)));
  check('inside a project its map is the map, and its sheet and every other address stay the project’s', inside.join() === 'null,{"view":"map"},null,null', inside.join());

  const { EDITION, SITES } = await import('../src/atlas/sites');
  const site = SITES[0];
  const from = site.sources.find((x) => x.id === site.position.source)!;
  const kept = siteRecord({ recordId: 'ctx-1', ground: { site, edition: EDITION }, note: ' why ' }, 'Ada', '2026-12-26T00:00:00Z');
  check(
    'a project placed at a plant keeps the plant and its edition, the point’s own document, and the word assumed',
    kept.kind === 'site' && kept.standing === 'assumed' && kept.reference?.site === site.id && kept.reference.edition === EDITION && kept.latitude === site.position.latitude && kept.longitude === site.position.longitude && kept.sourceUrl === from.url && !!kept.source.includes(from.title) && kept.by === 'Ada' && kept.note === 'why',
    JSON.stringify(kept),
  );
  const facts = new Set(site.facts.flatMap((f) => (f.quantity ? [f.quantity.asWritten, String(f.quantity.value)] : [])));
  check('and none of the site’s figures goes with it', !kept.readings?.length && kept.span === null && ![...facts].some((f) => JSON.stringify(kept.note ?? '').includes(f)));
  const near = siteRecord({ recordId: 'ctx-2', ground: { at: { latitude: site.position.latitude + 0.0001, longitude: site.position.longitude }, name: 'Field' }, note: '' }, 'Ada', '2026-12-26T00:00:00Z');
  check('a point beside a plant is joined to nothing, and names the person as its source', near.reference === null && near.sourceUrl === null && near.source === 'Chosen on the map by Ada' && !JSON.stringify(near).includes(site.name), JSON.stringify(near));

  const now = siteWords({ name: site.name, standing: 'assumed', reference: { site: site.id, edition: EDITION } });
  const older = siteWords({ name: site.name, standing: 'assumed', reference: { site: site.id, edition: '2000-01-01' } });
  const gone = siteWords({ name: 'A mill', standing: 'assumed', reference: { site: 'a-mill', edition: '2000-01-01' } });
  check(
    'a project names its plant with the edition it was read in, and says when the directory has a newer one of that site',
    now.newer === null && now.says.includes(`one of the ${editionWords(EDITION)}`) && editionWords('2026-12-26.2') === 'reference sites of 26 December 2026 (edition 2 of that day)' && older.says.includes('1 January 2000') && !!older.newer?.startsWith('The reference sites have a newer edition.') && gone.newer === null && gone.says.includes('A mill'),
    JSON.stringify([now, older, gone]),
  );

  const typed = ['42.36, -93.63', '42.36,−93.63', '-12.5 130.25', '91, 0', '0, 181', 'Lagos', '42.36'].map((w) => JSON.stringify(positionIn(w)));
  check(
    'a typed latitude and longitude are read with either minus sign, and one off the globe is no place',
    typed.join() === '{"latitude":42.36,"longitude":-93.63},{"latitude":42.36,"longitude":-93.63},{"latitude":-12.5,"longitude":130.25},null,null,null,null',
    typed.join(),
  );
  check('a position is said with its half of the globe', positionWords({ latitude: -21.34, longitude: 149.2 }) === '21.3400° S, 149.2000° E', positionWords({ latitude: -21.34, longitude: 149.2 }));

  // The question is asked once at a time, a name this browser holds answers it, and a page with nothing to ask with
  // saves nothing.
  const was = useStore.getState().reviewer;
  useStore.setState({ reviewer: '', guildHydrated: true });
  useAsking.setState({ mounted: false, answer: null });
  const nobody = await askName();
  useAsking.setState({ mounted: true });
  const first = askName();
  await new Promise((r) => setTimeout(r, 0));
  const second = await askName();
  useAsking.getState().answer?.(null);
  const cancelled = await first;
  const third = askName();
  await new Promise((r) => setTimeout(r, 0));
  useAsking.getState().answer?.('Ada');
  const given = await third;
  useStore.setState({ reviewer: 'Ben' });
  const known = await askName();
  check('a name is asked once at a time; a cancel, a second press and a page with no dialog answer nobody', nobody === null && second === null && cancelled === null && given === 'Ada' && known === 'Ben' && useAsking.getState().answer === null, JSON.stringify([nobody, second, cancelled, given, known]));
  useStore.setState({ reviewer: was });
  useAsking.setState({ mounted: false, answer: null });

  // Nobody is sent to another page for a name, and no control waits for one with a word about it.
  const src = join(import.meta.dirname, '..', 'src');
  const files = (readdirSync(src, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !/^api\//.test(f)).map((f) => ({ f, text: readFileSync(join(src, f), 'utf8') }));
  const where = (says: RegExp) => files.filter((x) => says.test(x.text)).map((x) => x.f).sort().join(', ');
  const sends = where(/(set|enter|give) your (reviewer )?name\b.{0,8}\b(first|then|in Settings)|reviewer name in Settings/i);
  check('no screen sends a person to Settings for a name', !sends && files.some((x) => x.f.startsWith('workspace')), sends);
  // Find and the planned accounts row lead to that page, and it holds the one field alongside the dialog's.
  const [links, fields] = [where(/['"`]\/settings\/corpus/), where(/autoComplete="name"|(aria-label|placeholder)="Your name/)];
  check('one dialog asks for a name, and nothing a person keeps is linked to Settings for one', links === 'components/CommandPalette.tsx, data/nav.ts' && fields === 'components/AskName.tsx, screens/Settings.tsx', `${links} | ${fields}`);
}

// ── the map ──────────────────────────────────────────────────────────
{
  const P = await import('../src/atlas/map/project');
  const { apart, meets, placeTags, placeWords, sideBox, stepAside } = await import('../src/atlas/map/place');
  const { setAside } = await import('../src/atlas/map/shapes');
  const { read: readGround, unpack } = await import('../src/atlas/map/ground');
  const base = await import('../src/atlas/base');
  type MapPoint = import('../src/atlas/contract').MapPoint;
  const { cellsOf } = await import('../src/atlas/map/cloth');
  type Ground = import('../src/atlas/map/ground').Ground;
  const near = (a: number, b: number, by: number) => Math.abs(a - b) <= by;
  const at = (id: string, latitude: number, longitude: number, uncertaintyKm: number | null = null): MapPoint => ({ id, kind: 'site', name: id, tag: '', family: 'grain', precision: 'facility point', uncertaintyKm, latitude, longitude });
  const four = [at('a', 42.33, -93.66, 0.4), at('b', -22.64, -47.68, 1.1), at('c', 29.48, 76.89), at('d', -21.43, 149.22)];
  const none = { top: 0, right: 0, bottom: 0, left: 0 };
  const wide = { w: 1280, h: 800 };

  // The projection.
  const back = four.map((p) => P.toEarth(P.placeOf(p)));
  check('the map: a place comes back from the projection where it was', back.every((e, i) => near(e.latitude, four[i].latitude, 1e-9) && near(e.longitude, four[i].longitude, 1e-9)), JSON.stringify(back));
  check('the map: the equator and Greenwich cross in its middle, and 85.05 degrees north is its top edge', P.toMap(0, 0).x === 0.5 && near(P.toMap(0, 0).y, 0.5, 1e-15) && near(P.toMap(0, 85.0511287798).y, 0, 1e-9));
  check('the map: a pixel is shorter ground at 60 degrees than on the equator, by half', near(P.metresPer(P.toMap(0, 60).y, 4096) / P.metresPer(0.5, 4096), 0.5, 1e-9));
  const bars = [[0.5, 1280], [P.toMap(0, 42.33).y, 1.3e8], [P.toMap(0, 60).y, 4e5]].map(([y, k]) => ({ ...P.scaleBar(y, k, 110), per: P.metresPer(y, k) }));
  check('the map: the scale bar is a round length, no longer than its room, and as long as it says', bars.every((b) => {
    const [n, unit] = b.words.split(' ');
    const metres = Number(n.replace(/,/g, '')) * (unit === 'km' ? 1000 : 1);
    return b.px <= 110 && b.px >= 40 && near(metres / b.per, b.px, 1e-6) && /^[125]0*$/.test(String(metres));
  }), JSON.stringify(bars));

  // A hand.
  let cam = P.putAt(P.placeOf(four[0]), { x: 400, y: 300 }, 5e6, wide);
  const hand = { x: 933, y: 171 };
  const under = P.underGlass(hand, cam, wide);
  for (let i = 0; i < 400; i++) cam = P.zoomTo(cam, wide, hand, cam.k * Math.exp(Math.sin(i * 1.7) * 0.4));
  const strayed = P.onGlass(under, cam, wide);
  check('the map: four hundred zooms round one place leave its ground there', Math.hypot(strayed.x - hand.x, strayed.y - hand.y) < 1e-4, JSON.stringify(strayed));
  const low = P.held({ x: 1.25, y: 0.01, k: 200 }, wide);
  check('the map: at its widest the world fills the glass, side to side and top to foot', low.k === 1280 && low.x === 0.25 && low.y * low.k >= 400 - 1e-9, JSON.stringify(low));
  const phone = { w: 390, h: 844 };
  check('the map: a tall glass shows the whole world and keeps it on the glass', P.held({ x: 0.5, y: 3, k: 390 }, phone).k === 390 && P.held({ x: 0.5, y: 3, k: 390 }, phone).y * 390 <= 422 + 1e-9);

  // How close it goes.
  const across = (p: { x: number; y: number }, points: MapPoint[]) => (P.closest(p, 900, base.HELD, points) > 0 ? (900 * P.EQUATOR * Math.cos((P.latitudeOf(p.y) * Math.PI) / 180)) / P.closest(p, 900, base.HELD, points) : 0);
  const [iowa, brazil, , sea] = four.map(P.placeOf);
  const spans = [across(iowa, four), across(brazil, four), across(brazil, []), across(sea, four), across(P.toMap(10, 50), four)];
  check('the map: it goes as close as its ground bears: streets, a point’s own circle three times over, roads, coasts', spans.map((v) => Math.round(v)).join() === '300,6600,20000,20000,100000', spans.join());
  const off = P.toMap(-47.68, -22.8);
  check('the map: a point’s circle lets the map in at the point alone', Math.round(across(off, four)) === 20000, String(across(off, four)));

  // Showing every point.
  const windows: [number, number, typeof none][] = [[1280, 800, { ...none, top: 60, bottom: 60 }], [1440, 900, { ...none, top: 60 }], [1024, 640, { top: 64, right: 12, bottom: 64, left: 12 }], [390, 844, { ...none, top: 100, bottom: 60 }]];
  check('the map: every point stands in the free map at each window', windows.every(([w, h, room]) => P.allShown(four.map(P.placeOf), P.showing(four.map(P.placeOf), { w, h }, room), { w, h }, room, 20)));
  const pacific = [at('e', 0, 170), at('f', 5, -170)];
  check('the map: two places either side of the date line are shown the short way', P.showing(pacific.map(P.placeOf), wide, none).k > 3000, String(P.showing(pacific.map(P.placeOf), wide, none).k));

  // A flight.
  const [from, to] = [P.framed(four[0], wide, none, base.HELD, four), P.framed(four[2], wide, none, base.HELD, four)];
  const path = P.flight(from, to, wide);
  const steps = Array.from({ length: 121 }, (_, i) => path.at(i / 120));
  const jumps = steps.slice(1).map((c, i) => Math.abs(Math.log(c.k / steps[i].k)));
  const ends = [steps[0], steps[120]];
  check('the map: a flight between continents starts and ends exactly, stays inside the world, never jumps, and lasts at most 600 ms',
    path.ms <= 600 && near(ends[0].x, from.x, 1e-9) && near(ends[0].k / from.k, 1, 1e-6) && ends[1].x === to.x && ends[1].k === to.k && steps.every((c) => c.k >= 1280 - 1e-6) && Math.max(...jumps) < 0.35, `${path.ms} ${Math.max(...jumps)}`);
  const short = P.leastMove({ x: 1000, y: 300 }, { x: 0, y: 0, w: 900, h: 800 }, 40);
  check('the map: a covered point comes back by the least move', !!short && short.x === -140 && short.y === 0 && P.leastMove({ x: 500, y: 300 }, { x: 0, y: 0, w: 900, h: 800 }, 40) === null);

  // Words.
  const spots = [{ x: 100, y: 100 }, { x: 100, y: 100 }, { x: 118, y: 104 }, { x: 400, y: 90 }];
  const stood = apart(spots, 30, 1);
  check('the map: marks on one spot part until each can be pressed, the one in hand stays, and one with room is on its point',
    stood.every((p, i) => stood.every((q, j) => i === j || Math.hypot(p.x - q.x, p.y - q.y) > 29)) && stood[1].x === 100 && stood[3].x === 400, JSON.stringify(stood));
  const tags = [{ x: 60, y: 60 }, { x: 150, y: 62 }, { x: 860, y: 60 }].map((p, i) => ({ id: String(i), at: p, r: 14, w: 110, h: 36, first: i === 1 }));
  const sides = placeTags(tags, { x: 0, y: 0, w: 900, h: 500 });
  const said = tags.filter((t) => sides.get(t.id)).map((t) => sideBox(t, sides.get(t.id)!));
  check('the map: words of points stand clear of each other, of every mark and of the edge', said.length === 3 && said.every((b, i) => b.x >= 0 && b.x + b.w <= 900 && said.every((c, j) => i === j || !meets(b, c))) && sides.get('2') === 'left', JSON.stringify([...sides]));
  const ground = placeWords([{ x: 200, y: 62 }, { x: 500, y: 300 }, { x: 520, y: 304 }].map((p, i) => ({ id: String(i), at: p, w: 60, h: 15, beside: false })), said, 10);
  check('the map: a name of the ground gives way to a point’s words, and to a weightier name', ground.map((g) => g.id).join() === '1', ground.map((g) => g.id).join());
  check('the map: a country’s name steps aside no further than its country reaches, and from the height of the world stays put', stepAside(2, 2.5) === 0 && stepAside(2, 4) === 24 && stepAside(2, 9) === 34);
  const [one, two, alone] = [[-94.2, 42.5], [-94.2, 42.5], [-90, 41]].map(([longitude, latitude], i) => ({ id: String(i), name: '', at: { longitude, latitude }, share: 0.25, short: '', says: '' }));
  const parted = setAside([one, two, alone]);
  check('the map: two plants on one spot touch side by side, each to be seen and pressed, and one alone stands on its place', parted.size === 2 && !parted.has('2') && Math.abs(Math.hypot(parted.get('0')!.x - parted.get('1')!.x, parted.get('0')!.y - parted.get('1')!.y) - 13) < 1e-9, JSON.stringify([...parted]));
  check('the map: a point says what its coordinate is worth, and says so where nobody knows', P.accuracy(four[1]) === 'facility point, within 1.1 km' && /unknown/.test(P.accuracy(four[3])), four.map((p) => P.accuracy(p)).join(' | '));

  // Its own ground, as scripts/atlas-base.mjs wrote it.
  const folder = join(import.meta.dirname, '..', 'src', 'atlas', 'base');
  const files = readdirSync(folder).filter((f) => f.endsWith('.json') && f !== 'ports.json');
  const held = files.map((f) => ({ f, size: readFileSync(join(folder, f)).length, g: JSON.parse(readFileSync(join(folder, f), 'utf8')) as Ground }));
  check('the map: every file of its ground names its source, version, licence, address and the day it was read',
    held.every(({ g }) => g.about.length > 0 && g.about.every((a) => a.source && a.version && /public domain/i.test(a.licence) && a.url.startsWith('https://') && a.credit && /^\d{4}-\d\d-\d\d$/.test(a.read))));
  check('the map: the world is under 450 KB and each closer file under 250 KB', held.every(({ f, size }) => size < (f === 'world.json' ? 450_000 : 250_000)), held.map(({ f, size }) => `${f} ${size}`).join());
  check('the map: a file for each closer box, and a box round each file', base.HELD.length === files.length - 1 && base.HELD.every((b) => held.some(({ g }) => g.box.join() === b.box.join())));
  // Its shape and its land, as scripts/atlas-land.py wrote them.
  const ports = JSON.parse(readFileSync(join(folder, 'ports.json'), 'utf8')) as { about: Record<string, string>; relief: Record<string, { box: number[] }>; ports: [string, number, number][] };
  const sizeOf = (list: string[]) => list.reduce((n, f) => n + readFileSync(f).length, 0);
  const relief = readdirSync(folder).filter((f) => f.endsWith('.webp'));
  check('the map: the ports say whose they are and stand on the globe, and each relief has its box',
    /public domain/i.test(ports.about.licence) && ports.about.url.startsWith('https://') && /^\d{4}-\d\d-\d\d$/.test(ports.about.read) && ports.ports.every(([n, x, y]) => n && Math.abs(x) <= 180 && Math.abs(y) <= 90) && relief.map((f) => f.slice(7, -5)).sort().join() === Object.keys(ports.relief).sort().join());
  const landAt = join(folder, '..', 'land');
  const lands = readdirSync(landAt).filter((f) => f.endsWith('.json') && f !== 'trade.json').map((f) => join(landAt, f));
  check('the map: relief is under 250 KB in all, growing land under 250 KB, and the ports under 10 KB',
    sizeOf(relief.map((f) => join(folder, f))) < 250_000 && sizeOf(lands) < 250_000 && sizeOf([join(folder, 'ports.json')]) < 10_000);
  check('the map: a grid of growing land has a class for every cell of its box',
    lands.every((f) => {
      const g = JSON.parse(readFileSync(f, 'utf8')) as { box: number[]; step: number; cells: string; classes: number[] };
      const classes = cellsOf(g, Math.round((g.box[2] - g.box[0]) / g.step) * Math.round((g.box[3] - g.box[1]) / g.step));
      return classes.some((c) => c > 0) && classes.every((c) => c <= g.classes.length);
    }));
  const strays = held.filter(({ g }) => {
    const lines = [...(g.states ?? []), ...(g.land ?? []).flat(), ...(g.roads ?? []).flatMap((r) => r.lines.map((l) => (typeof l === 'string' ? l : l[0])))];
    return lines.some((l) => {
      const xy = unpack(l, g.step);
      return xy.some((v, i) => (i % 2 ? v < g.box[1] - 0.01 || v > g.box[3] + 0.01 : v < g.box[0] - 0.01 || v > g.box[2] + 0.01) || Number.isNaN(v));
    });
  });
  check('the map: every line unpacks to places inside its own box', strays.length === 0, strays.map(({ f }) => f).join());
  const world = held.find(({ f }) => f === 'world.json')!.g;
  const names = new Set(readGround('world', world).words.map((w) => w.name));
  check('the map: the world names its countries, states and towns', ['Brazil', 'India', 'Australia', 'Iowa', 'Queensland', 'São Paulo'].every((n) => names.has(n)) && world.words.every((w, i) => !i || w[4] >= world.words[i - 1][4]));
}

// ── a specification’s Markdown (src/components/Markdown.tsx) ──

{
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { Markdown, headingsOf } = await import('../src/components/Markdown');
  const drawn = (md: string, heading?: () => null) => renderToStaticMarkup(createElement(Markdown, { md, heading }));
  for (const name of ['engines.md', 'sff.md']) {
    const md = readFileSync(join(import.meta.dirname, '..', 'docs', 'api', name), 'utf8');
    const slugs = headingsOf(md).map((h) => h.slug);
    const html = drawn(md, () => null);
    const ids = [...html.matchAll(/<h[23] id="([^"]*)"/g)].map((m) => m[1]);
    check(`${name}: heading slugs are unique, each an id`, slugs.length > 0 && new Set(slugs).size === slugs.length && ids.join() === slugs.join());
    const fences = (md.match(/^ *```/gm) ?? []).length / 2;
    const pres = html.split('<pre').length - 1;
    check(`${name}: each fenced block draws one pre, no \`\`\``, fences > 0 && pres === fences && !html.includes('```'), `${pres} of ${fences}`);
  }

  const lesson = [
    '## A placeholder heading', 'A first line of **bold** words', 'and a second with `code` and *stress*.', '',
    '- one item', '- another item', '', '1. first step', '2. second step', '',
    '| Name | Count |', '|---|---:|', '| a | 1 |', '', '### A smaller heading', '> a quoted line',
  ].join('\n');
  const asBefore =
    '<div class="text-body"><div class="font-semibold mt-4 mb-1 text-section-title">A placeholder heading</div><p class="my-2 leading-relaxed">A first line of <strong class="font-semibold">bold</strong> words and a second with <code class="font-num text-[0.92em] bg-surface-0 px-1 rounded-input">code</code> and <em class="italic">stress</em>.</p><ul class="list-disc pl-5 my-2 space-y-1"><li>one item</li><li>another item</li></ul><ol class="list-decimal pl-5 my-2 space-y-1"><li>first step</li><li>second step</li></ol><div class="overflow-x-auto my-3"><table class="w-full border-collapse text-body"><thead><tr class="border-b border-line"><th class="text-caption font-medium text-ink-soft px-2 py-1.5 text-left">Name</th><th class="text-caption font-medium text-ink-soft px-2 py-1.5 text-right">Count</th></tr></thead><tbody><tr class="border-b border-line/60"><td class="px-2 py-1.5 align-top">a</td><td class="px-2 py-1.5 align-top text-right font-num">1</td></tr></tbody></table></div><div class="font-semibold mt-4 mb-1 text-reading">A smaller heading</div><blockquote class="border-l-2 border-line pl-3 my-2 text-ink-soft font-serif italic">a quoted line</blockquote></div>';
  const now = drawn(lesson);
  check('a lesson’s list, table and heading: markup as before', now === asBefore, now === asBefore ? '' : now);

  const item = drawn(['- an item that', '  wraps and exits', '  2. here', '  - nested item', '', '  ```bash', '  first', '    second', '  ```', '- next'].join('\n'));
  const inside = /<li>an item that wraps and exits 2\. here<ul [^>]*><li>nested item<\/li><\/ul><pre [^>]*>first\n {2}second<\/pre><\/li><li>next<\/li>/.test(item);
  check('a list item: wrapped line, nested list, fence stay inside', inside, inside ? '' : item);

  const table = drawn(['| `a \\| b` | [words](https://example.org/(x)) [other](docs/x.md) |', '|---|---|'].join('\n'));
  const linked = table.includes('>a | b</code>') && /<a href="https:\/\/example\.org\/\(x\)" target="_blank"[^>]*>words<\/a> \[other\]\(docs\/x\.md\)/.test(table);
  check('a table header: \\| is a pipe, https alone links', linked, linked ? '' : table);

  const twice = headingsOf(['## A `b`, c.', '```', '## inside', '```', '### A b c', '## A b c'].join('\n')).map((h) => `${h.depth} ${h.slug}`);
  check('a repeated heading outside fences: slugs end -1, -2', twice.join() === '2 a-b-c,3 a-b-c-1,2 a-b-c-2', twice.join());
}

// ── the installed engines (src/screens/Engines.tsx) ──

{
  type EngineInfo = import('../src/lib/studies').EngineInfo;
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { EngineCard } = await import('../src/screens/Engines');
  const engine = (name: string, more: Partial<EngineInfo> = {}): EngineInfo => ({
    name,
    entryPoint: `placeholder.${name}:ENGINE`,
    version: { 'placeholder-package': '1' },
    worker: null,
    workerStatus: 'none',
    heavy: [],
    things: [],
    thingsAre: null,
    conformance: null,
    conformanceCurrent: null,
    checkCommand: `python -m placeholder ${name}`,
    checkNote: null,
    error: null,
    ...more,
  });
  const verdict = (failing: number[]) => ({
    engine: 'placeholder',
    version: 'placeholder-version-1',
    ok: failing.length === 0,
    checks: [1, 2, 3, 4, 5, 6, 7, 8].map((number) => ({ number, check: `placeholder check ${number}`, ok: !failing.includes(number), said: `said ${number}` })),
    by: 'Ada',
    at: AT,
  });
  const drawn = (e: EngineInfo) => renderToStaticMarkup(createElement(EngineCard, { engine: e }));
  const words = (html: string) => html.replace(/<[^>]+>/g, '');
  const says = (label: string, ok: boolean, seen: string) => check(label, ok, ok ? '' : seen);

  const unchecked = words(drawn(engine('unchecked')));
  says('no verdict: “Never checked here” and the command', unchecked.includes('Never checked here') && unchecked.includes('uv run python -m placeholder unchecked'), unchecked);

  const passed = drawn(engine('kinetics', { conformance: verdict([]), conformanceCurrent: true }));
  says(
    'eight passed checks: the count, time, person, tool link',
    words(passed).includes('All 8 checks passed, 2026-11-03 00:00 UTC by Ada') && words(passed).includes('Open fermOS') && !words(passed).includes('unchecked'),
    words(passed),
  );

  const failed = words(drawn(engine('failing', { conformance: verdict([3, 6]), conformanceCurrent: true })));
  const order = [...failed.matchAll(/placeholder check (\d)/g)].map((m) => m[1]).join('');
  says('two of eight failed: the count, failed rows first', failed.includes('2 of 8 checks failed') && order === '36124578', order);

  const moved = words(drawn(engine('moved', { conformance: verdict([]), conformanceCurrent: false })));
  says('another version’s verdict: the installed version is said unchecked', moved.includes('Checked at version placeholder-version-1. The installed version is unchecked.'), moved);

  const unusable = words(drawn(engine('unusable', { conformance: verdict([]), checkCommand: null, error: 'a placeholder reason' })));
  says('an unloaded engine: name, refusal and error alone', unusable === 'unusableThis engine cannot be used.a placeholder reason', unusable);

  const noted = words(drawn(engine('noted', { checkCommand: 'python -m placeholder noted --inputs <file>', checkNote: 'a placeholder note' })));
  says('a command with a placeholder: the note names it', noted.includes('&lt;file&gt;: a placeholder note'), noted);

  const partly = words(drawn(engine('partly', { error: 'a placeholder reason' })));
  says(
    'a loaded engine with an error: its command and error',
    partly.includes('a placeholder reason') && partly.includes('uv run python -m placeholder partly') && !partly.includes('cannot be used') && !partly.includes('Open '),
    partly,
  );
}

chainChecks(check);

console.log(fails ? `\n✗ ${fails} check(s) failed` : '\n✓ The project rows are sent as the page changes them, and kept until the service answers; a refusal is never an outage.');
process.exit(fails ? 1 : 0);
