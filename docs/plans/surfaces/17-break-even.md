# Break-even price

- **After this plan:** Working view.
- **Where it shows:** A view of Proforma, `/proforma/break-even`.
- **Lane:** E, Flowsheet results. **Cards:** BE-1 to BE-5.
- **Read first:** `docs/plans/surfaces/README.md`, the section Rules for every card.

## First form

A card, Break-even, under Adjust inputs in a Proforma scenario run's report, and a view of Proforma at /proforma/break-even that shows the card for a chosen run. The person types a target price in the run's price unit. For each input the run walked, the card gives the value at which the price meets the target and the two simulated cases it lies between, or says that no walked value meets it and gives the price range there. Other inputs stand at the middle of their walked ranges. The card says the value is interpolated between the run's simulated cases and is not saved.

## Later

A solve in the worker: search one input, re-solving the plant each step until the price meets the target, kept as a computed result with its basis and shown on the Cost lens. Blocked: no worker op or artifact tool exists, and the owner must set the bounds, tolerance and plants.

## Decisions that wait for Sean

- Whether a break-even value becomes a computed result kept with its basis (a new artifact tool and a worker op that re-solves the plant), and for which plants: shelf flowsheets only, or library plants too.
- The bounds the solve searches (the input's limits, or its stated low and high), its tolerance, and what it reports when the price meets the target at more than one value or at none.

None of these blocks the cards below, unless a card says it waits.

## Traps

Five cases per input are a coarse line: the card must name the two cases it reads between. The price may cross the target twice, or a case in between may not have run; `crossings` reports both. The middle of the walked range is not the base case, so say 'at the middle of their walked ranges'. Use atPoint's price so the card agrees with the sliders above it. The typed target is never stored and never sent. The flowsheet link task shares PlantView with Uncertainty's Inspector task.

## What exists today

- core/openferment_core/proforma.py:673-675 a scenario run walks a grid: each of the flowsheet's gridInputs (flowsheets/shelf.py:110, :179) at GRID_POINTS = 5 values (:254) between its low and high; :716-725 the kept grid {dims:[{key, values}], msp:[price per case or null], costLines, infeasible}.
- core/openferment_core/models.py:2081 ProformaGrid; it arrives in POST /api/proforma/run (ProformaRunResult.grid) and in GET /api/runs/{id} as artifact.output.grid.
- src/lib/proforma.ts:62 ResultGrid, :854 asResultGrid, :671 RunView.grid; src/engine/interp.ts:37 interpolate(grid, point), multilinear, NaN where a case could not run.
- src/screens/ProformaBiosteam.tsx:347 atPoint (price at a point of the grid), :355 Sliders ('Adjust inputs', test id proforma-sliders), :662 RunReport, which the scenario page and /proforma/runs/:id both draw.
- src/workspace/lens.ts:240 the Cost lens (installed equipment cost per unit); src/components/figures/CostWaterfall.tsx and Tornado.tsx.
- core/openferment_core/workers/proforma_worker.py:1314 worker ops evaluate, grid, montecarlo, run; workers/library_plants.py:738 tea.solve_price solves the price at the stated rate of return. No op solves an input for a target price.
- core/openferment_core/tools/proforma.py:61 selling_price reads the price a run produced.

## Cards

### BE-1 Add crossings to find where a walked price meets a target

- **After:** the frame (F1 to F7) and the cards above it in this file
- **Files:** `src/engine/breakEven.ts`, `scripts/check-state.ts`
- **Shared with other entries:** `scripts/check-state.ts`. Add your lines and leave the rest as they are.

**Steps.** Create src/engine/breakEven.ts. Export `interface Crossing { at: number; low: number; high: number }` and `crossings(values: number[], prices: number[], target: number): { met: Crossing[]; min: number | null; max: number | null; unread: number }`. `values` ascend; `prices[i]` is the price at `values[i]`, NaN where the case could not run. For each neighbouring pair with both prices finite: when the target lies between them (inclusive), push `{ low: values[i], high: values[i + 1], at }` with `at` on the straight line between the two; equal prices equal to the target give `at: values[i]`. Do not report the same `at` twice when the target sits exactly on a case. `min` and `max` are over the finite prices, null when none; `unread` counts the NaN prices. In scripts/check-state.ts, after the interp block (lines 1527-1543), add checks in the same style with placeholder numbers.

**Done when.** `pnpm check:state` prints ok for 'a target between two cases is met between them', 'a target outside every case is met nowhere', 'a case that could not run breaks the line' and 'a price that crosses twice is met twice'.

### BE-2 Add the Break-even card to a scenario run's report

- **After:** BE-1
- **Files:** `src/screens/ProformaBiosteam.tsx`

**Steps.** In ProformaBiosteam.tsx add `export function BreakEven` after Sliders (line 408) with Sliders' props and guards (lines 356-362). State: `const [typed, setTyped] = useState('')`; `target = Number(typed)`; `asked = typed.trim() !== '' && Number.isFinite(target)`. `mid` is Sliders' starting point (line 359). For each moved dim `d`: `prices = d.values.map((v) => atPoint(grid, { ...mid, [d.key]: v }).msp)`, then `crossings(d.values, prices, target)`. Render `<Card className="p-4" data-testid="break-even">`, heading 'Break-even', an `<input className="input" inputMode="decimal" aria-label={'Target price (' + priceBasis + ')'} data-testid="break-even-target">` followed by priceBasis, and a table, one `<tr data-testid="break-even-row" data-key={d.key}>` per dim: label; walked range; price range (min to max); and the answer: no target, 'No target yet'; met, each `fmt(at, 4)` with 'between the simulated cases at low and high'; not met, 'No walked value meets it'; `unread > 0` adds how many cases could not run. Footer: 'Interpolated between this run's simulated cases, other inputs at the middle of their walked ranges. Not solved, and not saved.' Render it in RunReport after `<Sliders …/>` (line 665) with the same props.

**Done when.** `pnpm typecheck` and `pnpm check:figures` pass; `grep -c 'data-testid="break-even' src/screens/ProformaBiosteam.tsx` counts three.

### BE-3 Add the Break-even view of Proforma

- **After:** BE-2
- **Files:** `src/screens/ProformaBreakEven.tsx`

**Steps.** Create src/screens/ProformaBreakEven.tsx with a default export. Load `listRuns()` and `proformaShelf()` as ProformaRun.tsx does (its load effect near line 569 and the view at line 620). Keep runs with `tool === RUN_TOOL && status === 'done'`. The chosen run is `useRoute().query.get('run')`, else the newest. Load `runReport(id)`, then `view = report.artifact ? runViewOfArtifact(report.artifact) : null`. Find the shelf entry whose `id` equals `view.flowsheet`; labels are `inputLabels(null, entry, true)` and the price unit is `entry?.priceBasis ?? 'price basis not available'` (the entry's value can be null), as ProformaScenario.tsx:766 reads it. Root `<div data-testid="proforma-break-even">`, `<PageHeader title="Break-even price" />`, a `<select aria-label="Run">` of the runs by `runLabel(run)` whose change calls `navigate('/proforma/break-even?run=' + id)`, then `<BreakEven view labels priceBasis scenarioId={view.scenarioId ?? ''} />`. No such run: StateBlock 'No Proforma scenario has run in this project' with a LinkButton to /proforma. `view.grid === null`: StateBlock 'This run walked no grid, so it has no cases to read between.'

**Done when.** `pnpm typecheck` passes and `grep -n 'proforma-break-even' src/screens/ProformaBreakEven.tsx` finds the root test id.

### BE-4 Route and list Break-even price as a view of Proforma

- **After:** BE-3
- **Files:** `src/App.tsx`, `src/data/nav.ts`, `scripts/smoke.ts`, `docs/SURFACES.md`
- **Shared with other entries:** `src/App.tsx`, `src/data/nav.ts`, `scripts/smoke.ts`. Add your lines and leave the rest as they are.

**Steps.** App.tsx, case 'proforma' (line ~289): import ProformaBreakEven and add `if (b === 'break-even') return <ProformaBreakEven />;` before `return <Proforma />`. nav.ts: in PATTERN_REDIRECTS (line 626) add `break-even` to the group `(?:scenario|reference|studies|runs|comparisons)` and to its comment; without this the address redirects to a scenario page. Delete the 'Break-even price' object from HELD (lines 492-501). Add to VIEWS `{ label: 'Break-even price', state: 'working', home: 'directory', kind: 'view', group: 'Model', to: '/proforma/break-even', does: 'The input value at which a run’s price meets a target', aliases: ['breakeven', 'target price', 'goal seek', 'minimum selling price'], icon: Coins }`. scripts/smoke.ts DRAWS (line 61): add `'/proforma/break-even': 'proforma-break-even'`. Run `pnpm gen:surfaces`; do not edit docs/SURFACES.md by hand. Give the new VIEWS entry `card: true`, so the Directory keeps its card (card F7). Add `'/planned/break-even': '/proforma/break-even'` to `REDIRECTS` in src/data/nav.ts, so an old address still opens the screen.

**Done when.** `pnpm check:state` passes 'each surface has its own name and address'; `pnpm gen:surfaces --check` passes; `pnpm build && pnpm smoke` opens 'Break-even price' and finds test id proforma-break-even on an empty project.

### BE-5 Link Break-even from the flowsheet's Run results

- **After:** BE-4
- **Files:** `src/workspace/Inspector.tsx`
- **Shared with other entries:** `src/workspace/Inspector.tsx`. Add your lines and leave the rest as they are.

**Steps.** In PlantView (Inspector.tsx:590), only when `s.report?.run.tool === 'proforma.run'` and `s.report.run.status === 'done'`, add one link after the top results block (line ~615): `<a className="inline-flex items-center gap-1 min-h-6 text-table-dense text-ink-soft hover:text-ink underline decoration-dotted underline-offset-2" href={href('/proforma/break-even?run=' + s.report.run.id)} data-testid="to-break-even">Break-even price</a>`. `href` is already imported from '@/router' (line 7). A library plant's run walked no grid, so it shows no link; add no disabled control and no explanation there. Do not add a lens or change src/workspace/lens.ts. If the Uncertainty task has already added a Range section to PlantView, place the link above it.

**Done when.** `pnpm typecheck` passes and `grep -n 'to-break-even' src/workspace/Inspector.tsx` finds the link; `pnpm build && pnpm check:flowsheet` still passes.
