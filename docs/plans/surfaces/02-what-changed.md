# What changed

- **After this plan:** Working view.
- **Where it shows:** A tab of All runs, `/proforma/studies/changed`.
- **Lane:** A, All runs. **Cards:** WC-1 to WC-4.
- **Read first:** `docs/plans/surfaces/README.md`, the section Rules for every card.

## First form

A tab of All runs at /proforma/studies/changed, also in Find. It reads every saved result (GET /api/biorepo/artifacts) and the project's records. For each record a result's basis names by id, where the record now has a correction or a rejection and its current decision is later than the result, it lists the record, the decision and its time, the results computed before it, and the runs, comparisons and runbooks that rest on those results, each linked. Empty states distinguish no saved results, no result naming a record, and nothing changed since. Read-only: it marks nothing and re-runs nothing; a run is run again from its own page.

## Later

A service index (records to artifacts to runs to comparisons, runbooks and decisions) served per record, so a record's card and Postdoc can ask what rests on it; the value the run used set against the record's value now in one unit; decisions once Studies stores them. Blocked on the study record.

## Decisions that wait for Sean

- Whether a correction should mark dependent runs in the service (a stored 'superseded' state) or stay a computed view.
- What counts as a decision to follow to; depends on the Studies record.

None of these blocks the cards below, unless a card says it waits.

## Traps

`decisionAt` is the time of the record's current decision, so a later re-verification moves it; the heading says 'Current decision' for that reason. The list endpoint returns every artifact whole, which is heavy in a large project (the Computed results view already does this). A basis that says 'record' without an id cannot be followed; the page counts those. Record ids absent from the store are skipped.

## What exists today

- Every saved result names the records it used: Artifact.inputs[] are BasisInput {name, value, unit, source {kind, id, note, by}} (core/openferment_core/models.py:1568-1626). Rows named '<key> record' carry source.kind 'record' and source.id = the record id (core/openferment_core/params.py:565, proforma.py:521, thermo.py:252, tools/units.py:78).
- Results rest on results: source.kind 'artifact' with source.id (fermos.py:814); a comparison's inputs are its runs' artifacts (core/openferment_core/studies/comparisons.py:307).
- GET /api/biorepo/artifacts (api.py:2547) returns every Artifact whole, with inputs and createdAt (ISO, UTC); client listArtifacts src/lib/artifacts.ts:66, artifactPath :86, toolName :114.
- Runs, comparisons and runbooks point at artifacts: EngineRun.artifactId (models.py:5594), StudyComparison.artifactId (:5988), Prediction.artifactId and recordIds (:2792-2793).
- Records in the browser store: src/store.ts:234 `records` (ExtractionRecord, src/lib/review.ts:50: status unverified/verified/rejected, corrected, rejectReason, reviewer, field) and src/store.ts:829 `decisionAt` (ISO time of the decision now applied to each record).
- Influence is a different question: GET /api/flowsheets/{id}/influence?of=&on= (api.py:1149; core/openferment_core/engine/sheet_influence.py; src/lib/influence.ts:27; src/workspace/InfluencePanel.tsx) says whether an input affected a value within one flowsheet. It does not index records.
- Record links exist: CitationChip (src/components/Chip.tsx:13), fieldName (src/data/ontology.ts:393), BasisSourceWords (src/components/figures/FigureFrame.tsx:38).
- No index from record to run exists in the service; no 'decision' record exists (see Studies).

## Cards

### WC-1 Add record-to-result index over saved artifacts

- **After:** the frame (F1 to F7) and the cards above it in this file
- **Files:** `src/lib/dependents.ts`, `scripts/check-state.ts`, `COMPONENTS.md`
- **Shared with other entries:** `scripts/check-state.ts`. Add your lines and leave the rest as they are.

**Steps.** Create src/lib/dependents.ts; `import type { Artifact } from './studies'`. Export four pure functions. `namingRecord(a, recordId)`: `a.inputs` where `source.kind === 'record' && source.id === recordId`. `recordsNamed(artifacts): Map<string, Artifact[]>`: every record id an input names that way, with the artifacts naming it. `restingOn(ids: Set<string>, artifacts): Artifact[]`: artifacts outside `ids` with an input whose `source.kind === 'artifact'` and whose `source.id` is in `ids` or is an artifact already reached; repeat until none is added, with a seen set so a cycle ends. `unnamedRecordUse(artifacts)`: those with an input of `source.kind === 'record'` and no `source.id`. Match on `source.id` only: a run input's `origin.ref` can join several ids with ', ' (core/openferment_core/proforma.py:1511). In scripts/check-state.ts, after line 1789, add `check('what changed: a record reaches the results that rest on it', ...)`: artifacts A (names record r1), B (names artifact A), C (names B), D (neither), ids only; expect r1 -> [A] and restingOn({A}) -> [B, C]. Run `pnpm gen:components`.

**Done when.** `pnpm typecheck && pnpm check:state && pnpm gen:components --check` pass, and check:state prints 'what changed: a record reaches the results that rest on it'.

### WC-2 Build the What changed screen

- **After:** WC-1
- **Files:** `src/screens/WhatChanged.tsx`, `COMPONENTS.md`

**Steps.** Default export `WhatChanged()`, root test id `what-changed`. In one effect load `listArtifacts` (src/lib/artifacts.ts:66), `listRuns` and `listComparisons`, as src/screens/ProformaStudies.tsx:325 does; read `records`, `decisionAt` and `runbooks` from `useStore`. For each entry of `recordsNamed(artifacts)` find the record; it changed when `record.corrected` is set or `record.status === 'rejected'`; `before` is the naming artifacts with `Date.parse(createdAt) < Date.parse(decisionAt[id])`. Draw a row (`data-testid="what-changed-row"`) when it changed and `before` is not empty: `CitationChip recordId`, `fieldName(record.field)`, 'Corrected' or 'Rejected: <rejectReason>', `stamp(decisionAt[id])` under the heading 'Current decision'; each result as `toolName(a.tool)` linked with `artifactPath(a.id)` and `stamp(a.createdAt)`; then the runs (`artifactId`), comparisons (`artifactId`) and runbooks (`predictionsOf(b)` artifactId) found among `before` plus `restingOn`, each linked. PageHeader subtitle: 'Saved results computed before the current decision on a record they name. Read-only.' StateBlocks for: no saved results; no result names a record; none changed since. State the `unnamedRecordUse` count when above zero. No buttons. Run `pnpm gen:components`.

**Done when.** `pnpm typecheck && pnpm gen:components --check` pass; `grep -c '<Button' src/screens/WhatChanged.tsx` prints 0; the file contains data-testid values what-changed and what-changed-row and three StateBlock titles.

### WC-3 Route What changed and add its tab

- **After:** WC-2, ST-3
- **Files:** `src/App.tsx`, `src/data/tabs.ts`, `src/screens/WhatChanged.tsx`
- **Shared with other entries:** `src/App.tsx`, `src/data/tabs.ts`. Add your lines and leave the rest as they are.

**Steps.** In src/data/tabs.ts append `{ label: 'What changed', to: '/proforma/studies/changed' }` to STUDIES_TABS. In src/App.tsx import WhatChanged and, in the `b === 'studies'` branch (line 288), return `<WhatChanged />` when `c === 'changed'`. Change `partsOf` (line 131) to destructure `[a, b, c]` and return `['rows', 'records']` for `a === 'proforma' && b === 'studies' && c === 'changed'`, so ProjectRead waits for the records before the screen says none changed; every other proforma path keeps `['rows']`. Render `<OwnerTabs tabs={STUDIES_TABS} />` directly under the PageHeader in src/screens/WhatChanged.tsx.

**Done when.** `pnpm typecheck && pnpm build && pnpm smoke` pass. In the built app `#/proforma/studies/changed` draws test id what-changed with the tab 'What changed' aria-current="page".

### WC-4 List What changed as a working view

- **After:** WC-3
- **Files:** `src/data/nav.ts`, `scripts/smoke.ts`, `docs/SURFACES.md`, `docs/api/studies.md`
- **Shared with other entries:** `src/data/nav.ts`, `scripts/smoke.ts`, `docs/api/studies.md`. Add your lines and leave the rest as they are.

**Steps.** In src/data/nav.ts delete the HELD entry labelled 'What changed' (lines 342-351) and add to the end of VIEWS: `{ label: 'What changed', state: 'working', home: 'directory', kind: 'view', group: 'Model', to: '/proforma/studies/changed', does: 'Saved results computed before a record they name was corrected or rejected', aliases: ['affected', 'corrected record', 'stale results', 'depends on'], icon: GitCompareArrows }`. In scripts/smoke.ts add `'/proforma/studies/changed': 'what-changed'` to DRAWS (line 61). Run `pnpm gen:surfaces`; never edit docs/SURFACES.md by hand. In docs/api/studies.md add a Screens row (line 305): `#/proforma/studies/changed`, `WhatChanged.tsx`, 'Records a saved result names whose current decision is later than the result, with the runs, comparisons and runbooks resting on it; joined by id in the browser from GET /api/biorepo/artifacts.' Give the new VIEWS entry `card: true`, so the Directory keeps its card (card F7). Add `'/planned/what-changed': '/proforma/studies/changed'` to `REDIRECTS` in src/data/nav.ts, so an old address still opens the screen.

**Done when.** `pnpm gen:surfaces --check && pnpm check:state` pass; `pnpm build && pnpm smoke` opens What changed and finds test id what-changed.
