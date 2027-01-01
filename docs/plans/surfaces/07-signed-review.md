# Signed review

- **After this plan:** Planned, with today’s state.
- **Where it shows:** Its page lists the review decisions the project holds.
- **Lane:** C, Review and access. **Cards:** SR-1 to SR-5.
- **Read first:** `docs/plans/surfaces/README.md`, the section Rules for every card.

## First form

Own page at /planned/signed-review, opened from its Directory card under Evidence. Under the four facts, a read-only section lists every review decision that stands in the open project: the value's field, its paper, the decision (verified, reference set, rejected, corrected), the reviewer's name as typed, and when. It says a name is typed and not checked, because there are no accounts, and that scope, dissent and appeal are not recorded. A row opens that value in the Review queue. A small read-only route then adds every decision row in order, undone ones included. With no decision it says "No decisions yet".

## Later

A stated scope, a signature on a named record version, a dissent and an appeal. Each needs accounts, so that a signature names a checked person, and new record types added by migration. Blocked on the owner's decisions.

## Decisions that wait for Sean

- Accounts: a signature needs a signer the service has checked (a new access decision replacing ADR-005).
- Who may review, whether a person may sign a value they corrected, and how many signatures a version needs.
- What a review's scope names and what is signed: a record version, a run, or an exported study.
- How a dissent is recorded, who hears an appeal, and what an appeal changes.

None of these blocks the cards below, unless a card says it waits.

## Traps

Until the route lands the table holds only the decision that stands on each record; a replaced or undone decision does not show, so the heading says "that stand". A decision queued in this browser and not yet sent (ADR-014) shows with this browser's time. Names are unverified. Reads are open to every reader the service answers, through Tailscale Funnel too (core/openferment_core/guard.py:18-20), so the new route serves reviewer names and undone decisions to the readers the overlay and audit routes already serve.

## What exists today

- Review queue screen: src/screens/Guild.tsx:154. Each decision is signed with a typed name (askName at lines 343 and 380, signer at 781). A link opens one value: /guild?record=<id> (Guild.tsx:173, used at src/screens/PaperReader.tsx:616).
- POST /api/biorepo/decisions (core/openferment_core/api.py:2300) calls biorepo.write (core/openferment_core/biorepo.py:286), which refuses an empty or placeholder reviewer (biorepo.py:72-73, 294-301).
- Table decisions (core/openferment_core/db/models.py:148-162): one row per decision, never rewritten; an undo is a row too. Columns seq, project_id, record_id, body (the ReviewDecision), record (the candidate as decided), created_by, created_at. No route serves the rows in order.
- Table records keeps one version per decision (db/models.py:125-146); biorepo.versions(record_id) reads them (biorepo.py:200). Only a test calls it (core/tests/test_biorepo.py:406).
- GET /api/biorepo/overlay (api.py:2282) serves the decision that stands on each record: ReviewDecision {status, provenance, gold, corrected, rejectReason, reviewer, recordId, at, quote, sectionId} (core/openferment_core/models.py:1116-1135).
- Client store: records (ExtractionRecord with reviewer, status, gold, corrected, rejectReason, original; src/lib/review.ts:50-58) and decisionAt, record id to ISO time (src/store.ts:829), filled by applyOverlay (src/store.ts:2397).
- No scope, dissent or appeal is stored anywhere in core/ or src/.

## Cards

### SR-1 Derive the standing decisions from the store's records

- **After:** the frame (F1 to F7) and the cards above it in this file
- **Files:** `src/lib/review.ts`, `scripts/check-state.ts`
- **Shared with other entries:** `scripts/check-state.ts`. Add your lines and leave the rest as they are.

**Steps.** In src/lib/review.ts export `interface DecisionLine { recordId: string; field: FieldId; paperId: string; outcome: 'verified' | 'reference' | 'rejected' | 'corrected'; reviewer: string | null; at: string | null; rejectReason: string | null; published: { value: number | string; unit: string }; corrected: { value: number | string; unit: string } | null }` and `standingDecisions(records: ExtractionRecord[], decisionAt: Record<string, string>): DecisionLine[]`. Keep a record when `r.status !== 'unverified' || r.gold || r.corrected`. `outcome`: `r.gold` gives 'reference', status 'rejected' gives 'rejected', 'verified' gives 'verified', anything else 'corrected'. `published` comes from `publishedOf(r)` (line 67), `reviewer` is `r.reviewer?.trim() || null`, `at` is `decisionAt[r.id] ?? null`. Sort by `at`, newest first, null last. In scripts/check-state.ts, after the `aCandidate` block (line 852), add three checks on records made with `recordOf(aCandidate(...))` with a status spread over them. Values stay placeholders.

**Done when.** `pnpm check:state` prints ✓ for `an undecided record is not a standing decision`, `a rejected record is a standing decision signed by its reviewer` and `standing decisions read newest first`.

### SR-2 Show the project's decisions on the Signed review page

- **After:** F6, SR-1
- **Files:** `src/screens/planned/signed-review.tsx`

**Steps.** Create src/screens/planned/signed-review.tsx, default export `SignedReview`. From `useStore` read `projectId`, `records`, `decisionAt`, `papers`. With no project return `<NoProject />`; otherwise wrap everything in `<ProjectRead parts={['records']}>` (both from '@/components/ServiceNotice'). Draw `<SectionTitle>Decisions that stand</SectionTitle>`; `<p data-testid="signed-review-names">` saying each decision carries the name its reviewer typed and that openFerment has no accounts to check it; a `DataTable` (columns as in src/screens/BioRepo.tsx line 61) over `standingDecisions(records, decisionAt)`: Value (`fieldName`), Paper (`shortCite` of the matching paper, else the paper id), Decision, Reviewer (`Not named` for null), Decided (`stamp` from '@/lib/proforma', `Not recorded` for null); `onOpen` calls `navigate('/guild?record=' + encodeURIComponent(recordId))`; `emptyTitle="No decisions yet"`. Then `<ul data-testid="signed-review-missing">`: Scope, Dissent, Appeal, each `not recorded`. Run `pnpm gen:components`. The file’s name registers it: the planned page loads src/screens/planned/signed-review.tsx for the address /planned/signed-review (card F6). Edit no registry and no smoke map.

**Done when.** `pnpm typecheck` passes. After `pnpm build`, `pnpm smoke` prints ✓ for `#/planned/signed-review`, and its planned case finds test id `planned-today` on that page.

### SR-3 Serve every decision row of the project in order

- **After:** the frame (F1 to F7) and the cards above it in this file
- **Files:** `core/openferment_core/models.py`, `core/openferment_core/biorepo.py`, `core/openferment_core/api.py`, `core/tests/test_biorepo.py`
- **Shared with other entries:** `core/openferment_core/models.py`, `core/openferment_core/api.py`. Add your lines and leave the rest as they are.

**Steps.** models.py, after `ReviewDecision` (line 1116): `class DecisionRow(BaseModel)` with `seq: int`, `decision: ReviewDecision`, `withdrawal: bool` (true for an undo). biorepo.py: `async def _log(project_id)` selecting `t.decisions.c.seq` and `t.decisions.c.body` in `seq` order (copy the query in `_standing`, line 103), and `def decision_log() -> list[DecisionRow]` (the module’s logger already has the name `log`, line 63) building each row with `ReviewDecision.model_validate(body)` and `_is_withdrawal(decision)` (line 260). api.py, beside `biorepo_decisions` (line 2300): `@app.get("/api/biorepo/decisions", response_model=list[DecisionRow])` returning `biorepo.decision_log()`; docstring: every decision and undo of the project, oldest first; it writes nothing. test_biorepo.py: `test_the_log_serves_every_decision_and_undo_in_order(client)`, with the three writes of the test at line 381, asserting three rows, rising `seq`, and `withdrawal` true on the last alone. Then run `pnpm gen:api`, which rewrites docs/api/openapi.json and src/api/types.gen.ts.

**Done when.** `cd core && uv run --all-extras pytest tests/test_biorepo.py tests/test_openapi.py tests/test_route_models.py -q` passes, and `pnpm gen:api --check` passes.

### SR-4 List every decision row on the Signed review page

- **After:** SR-2, SR-3
- **Files:** `src/lib/intake.ts`, `src/screens/planned/signed-review.tsx`

**Steps.** In src/lib/intake.ts, beside `loadOverlay` (line 204), export `type DecisionRow = components['schemas']['DecisionRow']` and `decisionLog = (signal?: AbortSignal) => call<DecisionRow[]>('/api/biorepo/decisions', { signal })`, importing `call` from './http'. In src/screens/planned/signed-review.tsx (the file SR-2 made), under the first table, add `<SectionTitle>Every decision, in order</SectionTitle>` and a section with `data-testid="signed-review-log"`. Load in a `useEffect` with an `AbortController`, keyed on `projectId` (copy `useRead`, src/screens/Settings.tsx line 400). Loading: `<StateBlock state="loading" title="Loading the decisions." />`. Failure: `<StateBlock state="failed" title="The decisions did not load." body={message} />`. Empty: `None yet.` Otherwise a plain table (markup of src/screens/BioRepoArtifacts.tsx line 112), in the order served: Order (`seq`), Value (`fieldName` of the matching record, else `idTail(recordId)`), Decision (`Undone` when `withdrawal`, `reference set` when `decision.gold`, else the status), Reviewer, Decided (`stamp(decision.at)`).

**Done when.** `pnpm typecheck` passes, and `/#/planned/signed-review` in a project draws `[data-testid="signed-review-log"]`, reading `None yet.` before any decision.

### SR-5 State the Signed review page in the surface registry

- **After:** SR-2
- **Files:** `src/data/nav.ts`
- **Shared with other entries:** `src/data/nav.ts`. Add your lines and leave the rest as they are.

**Steps.** In src/data/nav.ts, in the `Signed review` entry of `HELD` (line 383), change `today` to `The review queue records who accepted or rejected each value. The Signed review page lists the decisions that stand.` Leave `state: 'planned'`, `to`, `needs` and `slot` as they are: scripts/check-state.ts line 1790 holds a planned surface under /planned, and line 1792 refuses a digit in these lines. Run `pnpm gen:surfaces`, which rewrites docs/SURFACES.md. Do not edit docs/SURFACES.md by hand.

**Done when.** `pnpm gen:surfaces --check` and `pnpm check:state` pass.
