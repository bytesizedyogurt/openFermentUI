# Studies

- **After this plan:** Working view.
- **Where it shows:** A tab of All runs, `/proforma/studies/compared`.
- **Lane:** A, All runs. **Cards:** ST-1 to ST-4.
- **Read first:** `docs/plans/surfaces/README.md`, the section Rules for every card.

## First form

A tab of All runs at /proforma/studies/compared, also listed in Find. It shows each saved comparison as one study: title, provenance, who made it and when; the runs it compares in order with the baseline marked, each linked to its page with its scenario's title and note; and the runbooks whose predictions came from those runs, each draft or locked. Runs in no comparison are counted with a link to All runs. Everything is read from /api/studies/comparisons, /api/runs, /api/studies/scenarios and the project's runbooks, joined by id. It is read-only and says that no question, decision or revision is recorded yet. Links only, no buttons.

## Later

A study record: a question, the scenarios and comparisons that answer it, a decision with who and when, and revision ids. Needs a new table and migration, routes, a Postdoc read, and the export to carry it. Then Studies can replace All runs as the tool. Blocked on the owner's definition of a study and a decision.

## Decisions that wait for Sean

- What a study record is: one question with its alternatives and one decision, and whether it may hold several comparisons. This is a new table and needs an ADR (docs/DECISIONS.md has none for it).
- Whether a decision can be edited or only superseded by a new revision (the Revision history lens needs the same revision ids).
- Who may record a decision. Today a person is a typed name; accounts are undecided (ADR-005).
- Whether Studies replaces All runs on the Directory card once the record exists.

None of these blocks the cards below, unless a card says it waits.

## Traps

A comparison's title is generated from run names (ProformaStudies.tsx:340), so a study card reads as a list of runs. The page never calls it a question. Removing the HELD entry drops its Needs line from docs/SURFACES.md; the page's subtitle then carries it. S3 and S4 edit files the other two entries also edit.

## What exists today

- No study record exists: a 'study' today is the project's runs, scenarios, comparisons and runbooks. No model, table or route holds a question, decision or revision (core/openferment_core/models.py:5928 StudyScenario, :5982 StudyComparison; docs/api/studies.md:1-4).
- GET /api/studies/comparisons (core/openferment_core/api.py:1645) -> StudyComparison[] {id, title, runIds (first is the baseline), artifactId, provenance, by, at}; client listComparisons in src/lib/studies.ts.
- GET /api/studies/scenarios (api.py:1572) -> StudyScenario[] {id, title, note, plant, configuration, values[{key, quantity with origin}], runIds, by, at}; client listScenarios.
- GET /api/runs (api.py:1553) -> EngineRun[] {id (equal to its artifact's id, models.py:5577), engine, plant, configuration, status, provenance, artifactId, scenarioId, refused, by, at}; client listRuns.
- Runbooks made from a run: each prediction carries artifactId = the run's artifact (core/openferment_core/studies/runbooks.py:126; Prediction.artifactId models.py:2792). The browser holds every project runbook in the store (src/store.ts:484 `runbooks`), with lockedAt.
- src/screens/ProformaStudies.tsx: All runs at /proforma/studies. Runs table (line 58), Scenarios (line 209), a flat list of comparisons (line 393), Export all runs button (line 368). It has no tabs and does not show which runs, scenarios and runbooks belong to one comparison.
- src/workspace/runNames.ts:56 runLabel(run, {scenario, titles}) names a run as every list does; src/lib/proforma.ts:184 stamp(iso).
- Tabs already exist for other tools: src/components/OwnerTabs.tsx:37 and src/data/tabs.ts (BIOREPO_TABS, RUNBOOK_TABS).

## Cards

### ST-1 Add studyGroups join of comparisons, runs and runbooks

- **After:** the frame (F1 to F7) and the cards above it in this file
- **Files:** `src/lib/studyGroups.ts`, `scripts/check-state.ts`, `COMPONENTS.md`
- **Shared with other entries:** `scripts/check-state.ts`. Add your lines and leave the rest as they are.

**Steps.** Create src/lib/studyGroups.ts. Import `predictionsOf` and the types EngineRun, Runbook, StudyComparison, StudyScenario from './studies'. Export `interface StudyGroup { comparison: StudyComparison; runs: (EngineRun | null)[]; scenarios: StudyScenario[]; runbooks: Runbook[] }` and `studyGroups(comparisons, runs, scenarios, runbooks): { groups: StudyGroup[]; loose: EngineRun[] }`. Per comparison, in the order given: `runs` is each id of `comparison.runIds` as the run of that id, or null; `scenarios` are those whose `runIds` share an id with it; `runbooks` are those where `predictionsOf(b)` has an `artifactId` in `comparison.runIds` (a run's id is its artifact's id, core/openferment_core/models.py:5577). `loose` is the runs in no comparison. No sorting, no arithmetic. In scripts/check-state.ts, after the check at line 1789, add `check('studies: a comparison gathers its runs, scenarios and runbooks', ...)` over objects that hold ids only, cast `as unknown as`. Run `pnpm gen:components` (COMPONENTS.md lists every file under src/).

**Done when.** `pnpm typecheck && pnpm check:state && pnpm gen:components --check` pass, and check:state prints the check named 'studies: a comparison gathers its runs, scenarios and runbooks'.

### ST-2 Build the Studies screen

- **After:** ST-1
- **Files:** `src/screens/Studies.tsx`, `COMPONENTS.md`

**Steps.** Create src/screens/Studies.tsx, default export `Studies()`. Copy `problemOf` (src/screens/ProformaStudies.tsx:36) and the loading effect (lines 325-332: `listRuns`, `listScenarios`, `listComparisons`); read runbooks with `useStore((s) => s.runbooks)` and scenario names as line 335 does. Root `<div data-testid="studies">`. `PageHeader title="Studies" subtitle="Each comparison with its runs, their scenarios and the runbooks made from them. Read-only. openFerment does not record a study's question, decision or revisions yet."`. One `Card data-testid="study"` per group of `studyGroups`: title linked to `/proforma/comparisons/<id>`, `ProvenanceBadge p compact`, `by`, `stamp(at)`; an ordered list of runs (`data-testid="study-run"`), each linked to `/proforma/runs/<id>`, named by `runLabel(run, { scenario })`, the first marked 'Baseline', a null run as 'Run not in this project', with its scenario's note; runbooks linked to `/runbooks/<id>` reading `Locked <stamp(lockedAt)>` or 'Draft', else 'No runbook made from these runs yet.' No groups: `StateBlock title="No comparisons yet"` linking to `/proforma/studies`. Below, when above zero: `plural(loose.length, 'run')` + ' in no comparison'. No buttons. Run `pnpm gen:components`.

**Done when.** `pnpm typecheck && pnpm gen:components --check` pass; `grep -c '<Button' src/screens/Studies.tsx` prints 0; the file contains data-testid values studies, study and study-run.

### ST-3 Route Studies and add tabs to All runs

- **After:** ST-2
- **Files:** `src/data/tabs.ts`, `src/App.tsx`, `src/screens/ProformaStudies.tsx`, `src/screens/Studies.tsx`
- **Shared with other entries:** `src/data/tabs.ts`, `src/App.tsx`, `src/screens/ProformaStudies.tsx`. Add your lines and leave the rest as they are.

**Steps.** In src/data/tabs.ts add `export const STUDIES_TABS: OwnerTab[] = [{ label: 'All runs', to: '/proforma/studies' }, { label: 'Studies', to: '/proforma/studies/compared' }];`. In src/App.tsx import Studies from '@/screens/Studies' and change line 288 to `if (b === 'studies') return c === 'compared' ? <Studies /> : <ProformaStudies />;`. Render `<OwnerTabs tabs={STUDIES_TABS} />` (import from '@/components/OwnerTabs' and '@/data/tabs') directly under the PageHeader in src/screens/ProformaStudies.tsx (the PageHeader starts at line 363) and in src/screens/Studies.tsx, as src/screens/Runbooks.tsx:55 does. Change nothing else in All runs.

**Done when.** `pnpm typecheck && pnpm build && pnpm smoke` pass (smoke still finds test id proforma-studies at /proforma/studies). In the built app `#/proforma/studies/compared` draws test id studies and the tab 'Studies' has aria-current="page".

### ST-4 List Studies as a working view

- **After:** ST-3
- **Files:** `src/data/nav.ts`, `scripts/smoke.ts`, `docs/SURFACES.md`, `docs/api/studies.md`
- **Shared with other entries:** `src/data/nav.ts`, `scripts/smoke.ts`, `docs/api/studies.md`. Add your lines and leave the rest as they are.

**Steps.** In src/data/nav.ts delete the HELD entry labelled 'Studies' (lines 332-341) and add to the end of VIEWS (starts line 161): `{ label: 'Studies', state: 'working', home: 'directory', kind: 'view', group: 'Model', to: '/proforma/studies/compared', does: 'Each comparison with its runs, scenarios and runbooks', aliases: ['study', 'compared runs', 'alternatives'], icon: NotebookText }`. In scripts/smoke.ts add `'/proforma/studies/compared': 'studies'` to DRAWS (line 61). Run `pnpm gen:surfaces`; never edit docs/SURFACES.md by hand. In docs/api/studies.md add a row to the Screens table (line 305): `#/proforma/studies/compared`, `Studies.tsx`, 'Each comparison with its runs, scenarios and runbooks, joined by id in the browser. No question, decision or revision is stored.' Give the new VIEWS entry `card: true`, so the Directory keeps its card (card F7). Add `'/planned/studies': '/proforma/studies/compared'` to `REDIRECTS` in src/data/nav.ts, so an old address still opens the screen.

**Done when.** `pnpm gen:surfaces --check && pnpm check:state` pass ('each surface has its own name and address' holds); `pnpm build && pnpm smoke` opens Studies and finds test id studies.
