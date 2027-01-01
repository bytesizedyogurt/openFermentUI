# Uncertainty

- **After this plan:** Working view.
- **Where it shows:** A view of Proforma, `/proforma/uncertainty`.
- **Lane:** E, Flowsheet results. **Cards:** UN-1 to UN-5.
- **Read first:** `docs/plans/surfaces/README.md`, the section Rules for every card.

## First form

A view of Proforma at /proforma/uncertainty. One table of every result in the project's runs that has a range, read from GET /api/runs: the run (a link to its page, where the tornado and the distribution are drawn), the result, its value, low, high and unit, and how the range was made (a Proforma scenario: median with the 5th to 95th percentile of its samples; a fermOS forecast: median with its 5th to 95th percentile). Below it, the number of runs that solved one case and have no range. It only reads, and says so. On the flowsheet, Run results gains a Range section for a sampled run, and one sentence for a one-case run.

## Later

An Uncertainty lens on the flowsheet: each stream's and unit's result with its range, and the inputs ranked by effect. Blocked: a library plant's run solves one case and refuses a range, and Proforma's input keys name no unit. Needs a sampling method in the worker and ADR-006 revised.

## Decisions that wait for Sean

- The method for a result's range on a library plant's run (ADR-006 says to look again): sample each input that a person gives a low and a high, as Proforma does, or another method; whether inputs are sampled independently; which percentiles are reported.
- Whether a library plant's run may take a range at all. engine/library.py:303 refuses one today.

None of these blocks the cards below, unless a card says it waits.

## Traps

Spearman rank correlation says which inputs move with the price. It gives no measure of how much each widens the range: use the Tornado's own words ('rank correlation between each sampled input and the price'), never 'widens'. A run whose samples had no price has no quantiles (ProformaStudies.tsx:48 holdsNoPrice) and must count as having no range. `outputs.values` is typed loosely: filter by shape as runOutputs does. The Inspector task shares PlantView with Break-even's link task: run them one after the other.

## What exists today

- core/openferment_core/proforma.py:660 _run_scenario: a Proforma scenario run draws 500 Latin hypercube samples (:252) over each input's low and high (_specs :560) and keeps the price's quantiles p5, p25, p50, p75, p95 (:256, :702), a histogram, the Spearman rank correlation of each sampled input with the price and its source kind (:706-714), and counts of samples that could not run.
- core/openferment_core/engine/runs.py:243 values_of: a Proforma run's row carries outputs.values named price.solvedPrice and quantiles.p<n> as Quantity; :233 a fermOS forecast's finals.<role> carry low and high (5th and 95th percentile). FORECAST_TOOL = 'growth_forecast' (:95).
- core/openferment_core/api.py:1553 GET /api/runs (list of EngineRun); :1559 GET /api/runs/{id} -> RunReport {run, artifact, flowsheet, parameters}.
- src/lib/proforma.ts:671 RunView (quantiles, histogram, sensitivity[{key, rho, sourceKind}], samples, feasible, infeasible); :737 runViewOfArtifact; :664 RUN_TOOL.
- src/screens/ProformaBiosteam.tsx:292 Sensitivity (Tornado) and :307 PriceDistribution (Distribution), drawn on /proforma/runs/:id and the scenario page; src/screens/ProformaRun.tsx:149 runOutputs reads outputs.values.
- core/openferment_core/models.py:843 Quantity.low/high; docs/DECISIONS.md:45-55 ADR-006, 'Look again if a task needs a formal uncertainty method'.
- core/openferment_core/engine/library.py:303 a library plant's run refuses a range ('a range is a study's to sample'); engine/runs.py:799 a contract engine refuses low and high. A flowsheet run of a library plant solves one case.
- src/workspace/Inspector.tsx:590 PlantView ('Run results'); useSheet().report is the run's RunReport with its artifact.

## Cards

### UN-1 Add rangedResults to read the results that have a range

- **After:** the frame (F1 to F7) and the cards above it in this file
- **Files:** `src/lib/ranges.ts`, `scripts/check-state.ts`
- **Shared with other entries:** `scripts/check-state.ts`. Add your lines and leave the rest as they are.

**Steps.** Create src/lib/ranges.ts. Export `interface Ranged { run: EngineRun; name: string; value: number; low: number; high: number; unit: string; basis: string | null; made: 'samples' | 'forecast' | 'stated' }`, `rangedResults(runs: EngineRun[]): Ranged[]` and `oneCase(runs: EngineRun[]): EngineRun[]`. Read `run.outputs.values` with the shape filter of `runOutputs` (ProformaRun.tsx:149). For `run.tool === RUN_TOOL` (lib/proforma.ts:664): when `quantiles.p5`, `quantiles.p50` and `quantiles.p95` are all numbers, give one row named 'Minimum selling price' with value p50, low p5, high p95, the quantity's unit and basis, made 'samples'. For any other run: each value whose quantity has a numeric `low` and `high` gives a row named `outputName(name)` (lib/studies.ts:330), made 'forecast' when `run.tool === 'growth_forecast'`, else 'stated'. `oneCase` returns the runs with `status === 'done'`, a tool other than RUN_TOOL and no row: a Proforma scenario's run kept with no price solved no case (ProformaStudies.tsx:48 `holdsNoPrice`). In scripts/check-state.ts add three run literals with placeholder names and the unit 'u' (no plant's own values) and three `check(...)` lines.

**Done when.** `pnpm check:state` prints ok for 'a sampled run reads as its median between its 5th and 95th percentiles', 'a result with a low and a high reads as its own range' and 'a run of one case has no range'.

### UN-2 Add the Uncertainty screen

- **After:** UN-1
- **Files:** `src/screens/ProformaUncertainty.tsx`

**Steps.** Create src/screens/ProformaUncertainty.tsx with a default export. Copy the load pattern of ProformaStudies.tsx (lines 14-35: `listRuns` in a useEffect with an AbortController, `problemOf`, `usePlantNames()`). Root `<div data-testid="proforma-uncertainty">` with `<PageHeader title="Uncertainty" />`. While loading and on a problem use StateBlock as ProformaStudies does. Table of `rangedResults(runs)`, one `<tr data-testid="range-row" data-run={run.id}>` each: Run (an `<a href={href('/proforma/runs/' + run.id)}>` with `runLabel(run)` from workspace/runNames.ts:60), Result, Value, Low, High (each `fmt(v, 3)` from '@/engine/units', full value in `title`), Unit (unit, then 'per ' + basis when set), Range (samples: '5th to 95th percentile of its samples'; forecast: '5th to 95th percentile of the forecast'; stated: 'as the run states it'). No row: StateBlock titled 'No run in this project has a range yet' with 'A Proforma scenario samples each input that has a low and a high.' and a LinkButton to /proforma. Below: `<p data-testid="one-case-count">` '{n} runs solved one case and have no range.' and 'This view only reads.'

**Done when.** `pnpm typecheck` passes and `grep -c 'proforma-uncertainty\|range-row\|one-case-count' src/screens/ProformaUncertainty.tsx` counts three.

### UN-3 Route and list Uncertainty as a view of Proforma

- **After:** UN-2
- **Files:** `src/App.tsx`, `src/data/nav.ts`, `scripts/smoke.ts`, `docs/SURFACES.md`
- **Shared with other entries:** `src/App.tsx`, `src/data/nav.ts`, `scripts/smoke.ts`. Add your lines and leave the rest as they are.

**Steps.** App.tsx, case 'proforma' (line ~289): import ProformaUncertainty and add `if (b === 'uncertainty') return <ProformaUncertainty />;` before `return <Proforma />`. nav.ts: in PATTERN_REDIRECTS (line 626) add `uncertainty` to the group `(?:scenario|reference|studies|runs|comparisons)` and to the comment above it; without this the address redirects to a scenario page. Delete the 'Uncertainty' object from HELD (lines 482-491). Add to VIEWS `{ label: 'Uncertainty', state: 'working', home: 'directory', kind: 'view', group: 'Model', to: '/proforma/uncertainty', does: 'Results that have a range, and the run each came from', aliases: ['range', 'percentile', 'sensitivity', 'tornado', 'distribution', 'monte carlo'], icon: ChartSpline }`. scripts/smoke.ts DRAWS (line 61): add `'/proforma/uncertainty': 'proforma-uncertainty'`. Run `pnpm gen:surfaces`; do not edit docs/SURFACES.md by hand. Give the new VIEWS entry `card: true`, so the Directory keeps its card (card F7). Add `'/planned/uncertainty': '/proforma/uncertainty'` to `REDIRECTS` in src/data/nav.ts, so an old address still opens the screen.

**Done when.** `pnpm check:state` passes 'each surface has its own name and address'; `pnpm gen:surfaces --check` passes; `pnpm build && pnpm smoke` opens 'Uncertainty' and finds test id proforma-uncertainty on an empty project.

### UN-4 Show a run's range in the flowsheet's Run results

- **After:** UN-1
- **Files:** `src/workspace/Inspector.tsx`
- **Shared with other entries:** `src/workspace/Inspector.tsx`. Add your lines and leave the rest as they are.

**Steps.** In PlantView (Inspector.tsx:590), after the 'Other results' Section, read `const run = s.report?.run` and `const ranged = run ? rangedResults([run]) : []`. When `ranged.length`: `<Section title="Range" count={ranged.length}>` wrapped in `<div data-testid="plant-range">`; one line per row: name, then 'low to high unit', then 'median value' in soft ink, numbers through `fmt(v, 3)`. Then, when `s.report?.artifact` gives `runViewOfArtifact(artifact)?.sensitivity` with rows, the heading 'Rank correlation of each sampled input with the price' and the five rows with the largest `Math.abs(rho)`: the key with '_' as spaces, and `fmt(rho, 2)`. End with a link 'Open the run report' to `href('/proforma/runs/' + run.id)`, styled as Panels.tsx:86. When `sheet.runId && run?.status === 'done' && !ranged.length`: `<p className="text-caption text-ink-soft" data-testid="plant-range-none">This run solved one case, so its results have no range.</p>`. A record with no run shows nothing.

**Done when.** `pnpm typecheck` passes and `grep -c 'plant-range' src/workspace/Inspector.tsx` counts two; `pnpm build && pnpm check:flowsheet` still passes.

### UN-5 Link Uncertainty from All runs

- **After:** UN-3
- **Files:** `src/screens/ProformaStudies.tsx`
- **Shared with other entries:** `src/screens/ProformaStudies.tsx`. Add your lines and leave the rest as they are.

**Steps.** In src/screens/ProformaStudies.tsx, in the `Runs` card (line ~77, `data-testid="studies-runs"`), under the `<h2>` 'Runs' and only when `runs.length > 0`, add one line: `<a className="text-accent underline underline-offset-2" href={href('/proforma/uncertainty')} data-testid="to-uncertainty">Results with a range</a>`. `href` is already imported from '@/router' (line 16). Add no count and no other words: the link's own page says how many runs have a range. Do not change the table, the compare action or the export.

**Done when.** `pnpm typecheck` passes and `grep -n 'to-uncertainty' src/screens/ProformaStudies.tsx` finds the link; `pnpm build && pnpm smoke` still opens All runs.
