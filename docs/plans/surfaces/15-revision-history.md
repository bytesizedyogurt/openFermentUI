# Revision history

- **After this plan:** Working view.
- **Where it shows:** History in the flowsheet’s Runs drawer.
- **Lane:** E, Flowsheet results. **Cards:** RH-1 to RH-5.
- **Read first:** `docs/plans/surfaces/README.md`, the section Rules for every card.

## First form

A segment in the flowsheet's Runs drawer: All runs | History. History lists the runs of the plant and configuration on the sheet, oldest first. Under each run: the input values it set that the run before it did not (set, changed from a to b, or back to the package's value), read from EngineRun.inputs. Pressing a row opens that run. One action per row: Compare with the run before, which is the existing startCompare. A closing line says the order is by time, because the record does not name the run a scenario started from. A plant with one run says so. The address /sheet?drawer=history opens it.

## Later

A true lineage: the scenario stores the run it started from, and a study carries revision ids, so history becomes a tree with named revisions. Blocked by the missing field on ScenarioCreate (one migration) and by the Studies record's revision fields.

## Decisions that wait for Sean

- Whether a study scenario stores the run it started from (a base run id on ScenarioCreate and StudyScenario, one migration). Without it, History can only order runs by time.
- What a revision is: every run, or only a run a person names as one. This belongs with the Studies entry's question, decision and revision fields.

None of these blocks the cards below, unless a card says it waits.

## Traps

Time order interleaves separate lines of work on one plant, so 'the run before' is not always the run a scenario started from; the closing line must say this. Two runs at identical values show no change (RunCard already says 'Same input values as run …'). A refused run is a row with inputs and no flowsheet: it gets no Compare. `history` must reset with `choosing` on a project change and must not be written to the kept place. A registry address with a query string is new: check Find and smoke open it.

## What exists today

- src/workspace/Panels.tsx:95 RunsDrawer and :45 RunCard: the project's runs newest first from useSheet().runs, each with title, first six of its id, time, person, 'Inputs set', a Compare action (s.startCompare) and a Run report link. Test ids runs-drawer, run-row.
- src/workspace/state.ts:735 refreshLists loads GET /api/runs, /api/flowsheets and /api/studies/scenarios into runs, records, scenarios; :220 choosing; :1048 startCompare(baseRecord, otherRecord); :1161 changedInputs(compare).
- src/workspace/runNames.ts:88 givenTo(run) -> {plant, configuration, set:[{key, value, unit}]}; :22 setWords names and values each set input; :34 titleOfRun; :100 holding sorts runs by `at`.
- core/openferment_core/api.py:1553 GET /api/runs -> EngineRun (models.py:5574): id, engine, plant, configuration, status, inputs[{name, quantity{value, unit, origin{kind, by, at, note}}}], scenarioId, by, at, refused, sff.recordId.
- core/openferment_core/models.py:5928 StudyScenario.runIds (oldest first); :5917 ScenarioCreate has no field for the run a scenario started from. Draft.baseRunId (src/workspace/state.ts:98) is kept in the browser only.
- src/workspace/ComparePanel.tsx:248 the comparison panel (test id compare-panel) that startCompare opens.
- src/workspace/Chrome.tsx:184 Switch, the segment control (not exported); :278 DRAWERS.

## Cards

### RH-1 Add historyOf to order a plant's runs and name what each set

- **After:** the frame (F1 to F7) and the cards above it in this file
- **Files:** `src/workspace/runHistory.ts`, `scripts/check-state.ts`
- **Shared with other entries:** `scripts/check-state.ts`. Add your lines and leave the rest as they are.

**Steps.** Create src/workspace/runHistory.ts. Export `interface Step { run: EngineRun; before: EngineRun | null; changed: { key: string; from: unknown; to: unknown; unit?: string | null }[] }` and `historyOf(runs: EngineRun[] | null, plant: string | null | undefined, configuration: string | null | undefined): Step[]`. Keep runs whose `plant` equals plant and whose `configuration ?? null` equals `configuration ?? null`. Sort by `at` ascending with localeCompare, as `holding` does (runNames.ts:109). For each run compare `givenTo(run).set` (runNames.ts:88) with the previous run's, by key: a key that is new or has another value gives `{ key, from: previous value or undefined, to: value, unit }`; a key the previous run set and this one does not gives `{ key, from: previous value, to: undefined }`. The first run has `before: null` and lists everything it set. In scripts/check-state.ts, next to the `holding(` checks (line 4218), reuse those run literals and add three `check(...)` lines. Import nothing from React.

**Done when.** `pnpm check:state` prints ok for 'a plant's runs are listed oldest first', 'a run lists the values it set that the run before did not' and 'a value no longer set reads as returned to the package's'.

### RH-2 Add a History segment to the Runs drawer

- **After:** RH-1
- **Files:** `src/workspace/Panels.tsx`, `src/workspace/state.ts`, `src/workspace/Chrome.tsx`
- **Shared with other entries:** `src/workspace/Chrome.tsx`. Add your lines and leave the rest as they are.

**Steps.** state.ts: add `history: boolean` to SheetState under `choosing` (line 220); set `history: false` where `choosing: false` is initialised and reset (lines 656, 695). Chrome.tsx: add `export` to `Switch` (line 184). Panels.tsx RunsDrawer (line 95): when `!s.choosing && s.sheet?.runId`, render `<Switch label="Runs shown" on={s.history} of={[[false, 'All runs'], [true, 'History']]} onChoose={(history) => s.set({ history })} testid="runs-history-toggle" />` above the find input. When `s.history && !s.choosing && s.sheet?.runId`, render in place of the find input, the groups and 'Records without a run' an `<ol data-testid="run-history">` over `historyOf(s.runs, s.sheet.plant, s.sheet.configuration)`. Each `<li data-testid="history-row" data-run={run.id}>` holds a button that opens the run as RunCard does (line 59) with `titleOfRun`, the id's first six, `day(run.at)` and `by`, then one line per change worded as `setWords` words a value (runNames.ts:22-30). First row: 'First run of this plant and configuration.' Last line: 'In order of time. The record does not name the run a scenario started from.'

**Done when.** `pnpm typecheck` passes, and `grep -c 'runs-history-toggle\|data-testid="run-history"\|data-testid="history-row"' src/workspace/Panels.tsx` counts three or more.

### RH-3 Add Compare with the run before to each history row

- **After:** RH-2
- **Files:** `src/workspace/Panels.tsx`

**Steps.** In the history row added to Panels.tsx, under the changes, add one button when both `step.before?.sff?.recordId` and `step.run.sff?.recordId` exist. Copy the Compare button of RunCard (Panels.tsx:79-83, class `link`, the ArrowLeftRight icon): `onClick={() => void s.startCompare(step.before!.sff!.recordId, step.run.sff!.recordId)}`, text `Compare with run ${step.before.id.slice(0, 6)}`, `data-testid="history-compare"`. The earlier run is the baseline, so the comparison reads forward in time. Where the run has no flowsheet, show RunCard's words instead: a refused run shows 'Did not finish: …' (line 70), a run with no file shows 'No flowsheet available.' (line 71). Render no button in those rows and none in the first row. Add nothing else: the comparison panel, its Back button and its Keep action already exist (ComparePanel.tsx:248).

**Done when.** `pnpm typecheck` passes and `grep -n 'history-compare' src/workspace/Panels.tsx` finds the button; pressing it in `pnpm prototype:up` shows test id compare-panel.

### RH-4 Open History from an address and list it as a view

- **After:** RH-2
- **Files:** `src/App.tsx`, `src/screens/SheetScreen.tsx`, `src/data/nav.ts`, `docs/SURFACES.md`
- **Shared with other entries:** `src/App.tsx`, `src/data/nav.ts`. Add your lines and leave the rest as they are.

**Steps.** App.tsx line 236: pass `drawer={route.query.get('drawer') ?? undefined}` to SheetScreen. A `/sheet` address that names no project draws Page not found, and the smoke and Find open this view by such an address. So line 193 becomes `const redirect = redirectFor(route.path) ?? (!route.project && a === 'sheet' && projectId ? `/p/${encodeURIComponent(projectId)}${route.path}` : null);`; the effect under it keeps the query. SheetScreen.tsx line 51: add the prop `drawer?: string`, and an effect: `useEffect(() => { if (drawer !== 'history' || !sheet?.runId) return; useSheet.getState().set({ drawer: 'runs', choosing: false, history: true }); if (!atlasOf(parseHash())) navigate('/', { replace: true }); }, [drawer, sheet?.recordId])`. The address drops the query as line 83 does; with the query left in, the drawer opens again over every run and comparison opened afterwards. nav.ts: delete the 'Revision history' object from HELD (lines 472-481) and add to VIEWS `{ label: 'Revision history', state: 'working', home: 'flowsheet', kind: 'drawer', group: 'Model', to: '/sheet?drawer=history', does: 'The runs of a plant in order, with what each changed', aliases: ['history', 'revisions', 'versions', 'changes between runs'], icon: History }`. Run `pnpm gen:surfaces`; do not edit docs/SURFACES.md by hand. Give the new VIEWS entry `card: true`, so the Directory keeps its card (card F7). Add `'/planned/revision-history': '/sheet?drawer=history'` to `REDIRECTS` in src/data/nav.ts, so an old address still opens the screen.

**Done when.** `pnpm check:state` passes 'each surface has its own name and address' and 'a planned surface keeps an address under /planned'; `pnpm gen:surfaces --check` passes; `pnpm build && pnpm smoke` opens 'Revision history' with no error.

### RH-5 Cover History in the flowsheet browser check

- **After:** RH-3
- **Files:** `scripts/check-flowsheet.ts`

**Steps.** In scripts/check-flowsheet.ts find a case that already has two finished runs of one plant (search `pair(` near line 2604, or the case that opens `runs-drawer` at line 1448). After it, add steps in the same style (`v.t(id)` is a test-id locator): open the drawer with `v.t('runs').click()` or the run line (`run-line`), wait for `runs-drawer`, click the 'History' radio inside `runs-history-toggle`, wait for `run-history`. Assert that `history-row` count is at least two and that the `data-run` ids are in ascending order of the runs' `at` (read the runs from the service as the case already does). Click the last row's `history-compare` and wait for `compare-panel`; then click `compare-back` and wait for the panel to detach. Report with the file's own `seen(...)` or check helper.

**Done when.** `pnpm build && pnpm check:flowsheet` passes, and its output names the History step.
