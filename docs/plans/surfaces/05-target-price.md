# Input at a target price

A person types a target price and reads the input value that gives it, with the simulated cases on either side. This tells them
which input to work on and how far it must move. The view replaces the planned entry Break-even price. Its address is
`/proforma/target-price`. Numbers in this file show the format.

## What a person sees

### Inside one scenario run

This is the card “Adjust inputs” on a scenario’s page and on its run’s page. The sliders open at the run’s base values.

- The field “Target price”, with the run’s price basis after it. It opens empty.
- Beside the field: “Base case, simulated: 2.3041”, linked to the run, and “Interpolated at the same values: 2.3187”. The difference
  is the interpolation error at the base case.
- On each slider, a tick where the price meets the target.
- Below the price, the table “Inputs that meet the target” with one row per slider.

| Column | What it reads |
| --- | --- |
| Input | `labels[key]` |
| Value in this run | `view.base[key]` and its unit |
| Value that meets the target | `Crossing.at` and the unit |
| Change | The difference from this run’s value, in the unit and in per cent |
| Simulated values on either side | “100 g/L at 2.41, 110 g/L at 2.22” (`low`, `lowPrice`, `high`, `highPrice`) |

Above the table: “Each row changes one input. The other sliders stay where they are, and inputs without a slider stay at their
base values. Prices between simulated values are interpolated.”

| State | Words |
| --- | --- |
| No target | The table is absent. |
| Met twice | Two lines in each cell, lowest value first |
| Never met | “The price stays between 2.10 and 2.74 over this input’s range.” across the last three columns |
| Some cases could not run | The row, then “2 of 5 values have no price, because a case there could not run.” |
| No price at any value | “No price here: the cases along this input could not run.” |
| Base case could not run | “Base case, simulated: no price” |
| Base value is zero | The change in the unit only |

### Across the runs of one plant

This is the page Input at a target price. Proforma’s tabs are “Plants and scenarios” and “Input at a target price”.

- Two controls: “Plant”, which lists every plant and configuration with a finished run, and “Target price” with the runs’ unit.
- **Price against one input.** One figure for each input that separates two or more runs. Each point is one run and links to it.
  Above the figure, the answer: “cornstover price meets $0.62/kg at $0.044/kg, between run 1a2b3c ($0.60/kg at $0.040/kg) and
  run 4d5e6f ($0.66/kg at $0.052/kg). The price is taken as linear between two runs.”
- **Finished runs.** One row per finished run of the plant.

| Column | What it reads |
| --- | --- |
| Run | `titleOfRun(run)` and the first six characters of the id, linked to `/proforma/runs/<id>` |
| Inputs set | `setWords(run, known)`, or “Package values” |
| Price | `solvedPriceOf(run)`, or “No price” |
| Price less target | The signed difference; empty until a target is typed |
| Meets the target at | Each input’s name and crossing, from the figures that hold the run. For a scenario run, the link “Adjust inputs” to its run page. For a run in no figure, “Needs a second run that changes one input”. |

| State | Words |
| --- | --- |
| Loading | “Loading the project’s runs” |
| Failed | The service’s words, with “Try again” |
| No finished run | “No finished runs yet”, “Run a plant to compare its price with a target.” and the link “Open Proforma” |
| One run, or no two runs that differ in one input | “Change one input and run the plant again to get a second point. Start with cornstover price.” and the link “Open it on the flowsheet”. The name is the feedstock’s price; without one, the first sentence and the link. |
| Target outside every run of a figure | “No run of this input reaches $0.62/kg. The prices run from $0.64/kg to $0.68/kg.” |

## Cards

### P-1 Keep a run’s base values and read its solved price

- **After:** nothing
- **Files:** `core/openferment_core/models.py`, `core/openferment_core/proforma.py`, `src/lib/proforma.ts`, `core/tests/test_proforma_ethanol.py`; generated: `pnpm gen:api`

**Steps.**

1. The artifact of a scenario run holds `"base": {key: value}` (`proforma.py`, beside `"basePrice"`). The answer of
   `POST /api/proforma/run` leaves it out, and the scenario page draws that answer. Add
   `base: dict[str, float] = Field(default_factory=dict)` to `ProformaRunResult`, with the comment “Each input’s base value, in the
   input’s unit”, and pass `base=o["base"]` where `run` builds the result.
2. In `proforma.ts`, add `base: Record<string, number>` to `RunView`. `viewOf` reads `rec<number>(o.base)`; `runViewOfResult` reads `r.base`.
3. Add `solvedPriceOf(run: EngineRun): { value: number; unit: string; basis: string } | null`. It finds the entry named
   `price.solvedPrice` in `run.outputs.values` and returns null for a missing or non-finite value. Library runs and scenario
   runs both save that entry. Run history (`06-flowsheet.md`) uses the same function.
4. In `test_a_scenario_made_here_runs_its_flowsheet_bound_as_bind_binds_it`, assert that every key of `r.grid.dims` is in `r.base`.

**Done when.** The named test passes. `pnpm typecheck` and `pnpm gen:api --check` pass.

### P-2 Find where a price meets a target

- **After:** P-1
- **Files:** `src/lib/targetPrice.ts` (new), `scripts/check-state.ts`

**Steps.** Write two pure functions and hold them in `check-state.ts` beside the check of `interpolate`.

```ts
/** Where a price meets a target along one input: linear between two neighbouring values, and equal at both ends on a value that meets it. */
export interface Crossing { at: number; low: number; high: number; lowPrice: number; highPrice: number }
export function crossings(values: number[], prices: number[], target: number): { met: Crossing[]; min: number | null; max: number | null; unread: number }

/** Finished library runs that differ in one input. `value` is null for a run that leaves the input at the package’s value. */
export interface Series { key: string; input: string; priceUnit: string; points: { run: EngineRun; value: number | null; price: number }[] }
export function seriesOf(runs: EngineRun[]): Series[]
```

- `crossings` sorts by value, skips an interval with a non-finite end, and reports a value that meets the target once.
  `min` and `max` cover the finite prices; `unread` counts the others.
- `seriesOf` takes runs with status `done`, tool `LIBRARY_RUN_TOOL` and a `solvedPriceOf`. For each numeric input that
  `givenTo(run).set` holds in any run, it groups the runs that have the same `toolVersion`, price unit, and name and value of
  every other entry of `run.inputs`. The input’s unit comes from its parameter’s spec, because a run of a kept scenario may
  record a former unit name. It keeps a group with two or more distinct values, null counting as one. `run.inputs` holds the
  plant, the configuration and the simulator, so a group stays inside one plant.

**Done when.** `pnpm check:state` passes with these cases, using placeholder names and round numbers:

- prices 5, 3, 2, 4, 6 at values 1 to 5 with target 3.5 give two crossings, at 1.75 and 3.75;
- a target equal to one price gives one crossing with `low === high`;
- prices 5, NaN, 1 with target 3 give no crossing and `unread` 1;
- three runs, where one changes two inputs at once, give one series of two points.

### P-3 Add the target price to Adjust inputs

- **After:** P-2
- **Files:** `src/screens/ProformaBiosteam.tsx`

**Steps.** All of this is in `Sliders`.

1. Start each slider at `view.base[d.key]`, or at the middle value when the key is missing. Keep that first point as `start`. Set
   `step="any"`, so a slider can hold a base value that lies between two steps.
2. Read an input’s unit from `view.basis.inputs`: the entry whose name is the key or starts with the key and a space.
   Write values as `fmt(value, 4)` and the unit.
3. Add the field, the two base-case prices and the table from “What a person sees”. Use `atPoint(grid, start)` for the
   interpolated price. For each slider, compute
   `crossings(d.values, d.values.map((v) => atPoint(grid, { ...point, [d.key]: v }).msp), target)`.
4. Draw the tick as an absolutely placed 2 px line over the range input at `(at - min) / (max - min)`, with the title
   “Meets the target at 104 g/L”. The table says the same value to a screen reader, so mark the tick `aria-hidden`.
5. Link the simulated price to `/proforma/runs/${view.artifactId}`. Leave the link off when `useRoute().path` is that page.
6. Test ids: `target-price`, `target-price-row`.

**Done when.** On a scenario run, the interpolated base price typed as the target puts each row’s change within rounding of zero.
Moving one slider changes the other rows. A target below every price gives the “stays between” words in every row.
`pnpm typecheck` and `pnpm build && pnpm smoke` pass.

### P-4 Draw price against one input

- **After:** P-2
- **Files:** `src/components/figures/PriceAgainstInput.tsx` (new), `src/components/figures/index.ts`, `scripts/check-figures.ts`; generated: `pnpm gen:components`

**Steps.** Follow `PurityByStream.tsx`: a `toTable`, marks from `ENCODING` with each run’s own `provenance`, and `FigureFrame` with a
title, axes with units, a table and a CSV name. Props: the `Series`, the package value for a null point, the input’s name and
unit, and the target or null. Draw one point per run as a link to `/proforma/runs/<id>`, a line through the points in order of
value, and a dashed horizontal line at the target. Where two runs share a value, draw both points; the line uses the run that
sets the input, then the newest. Export `linePoints`, which makes that choice, for P-5. Table columns: Run, the input with its unit, Price with its unit, Provenance.

**Done when.** `pnpm check:figures` holds that the table has one row per run and that two runs at one value give two points and
one place on the line. `pnpm gen:components --check` passes.

### P-5 Build the page Input at a target price

- **After:** P-4
- **Files:** `src/screens/ProformaTargetPrice.tsx` (new), `src/App.tsx`, `src/data/tabs.ts`, `src/data/nav.ts`; generated: `pnpm gen:components`

**Steps.**

1. `nav.ts`: add `target-price` to the excluded names in the `/proforma/<id>` pattern of `PATTERN_REDIRECTS`, and to the comment above it.
2. `tabs.ts`: add `PROFORMA_TABS` with “Plants and scenarios” (`/proforma`) and “Input at a target price” (`/proforma/target-price`).
3. `App.tsx`: in the `proforma` case, `if (b === 'target-price') return <ProformaTargetPrice />;` before the last line.
4. The screen: `PageHeader` with the title, `OwnerTabs` with `PROFORMA_TABS`, test id `proforma-target-price`. Read `listRuns`
   once; call `usePlantNames`. Name a plant with `ranOn(run)`.
5. Read `runReport(id)` for the newest finished library run of the chosen plant. Its `parameters.values` gives the package value
   (`libraryDefault`) for a null point, and its `parameters.specs` gives the labels and units. Name an input with `inputName(key, label, sheet)`,
   as `ProformaRun.tsx` does after `sheetOf`.
6. For each series of the plant, draw the answer sentence and the figure. Compute the crossing with `crossings` over `linePoints`.
   Write prices with `show` and differences with `showChange` from `src/workspace/format.ts`.
7. Draw Finished runs with `DataTable`, `exportName` “target-price”.
8. For the one-run words, take the first spec whose group is `prices` and whose stream is the first stream of `sheet.mainRoute`.
   Link to `/sheet/<recordId>?ref=<ref>` with `parameterTarget(key, sheet)` as the ref.

**Done when.** On a project with three library runs, two of which set one input to different values, the page draws one figure
and a table of three rows, and every run name opens its run. A project with no runs shows “No finished runs yet”.
`/proforma/target-price` stays in the address bar. `pnpm typecheck` and `pnpm build` pass.

### P-6 List Input at a target price

- **After:** P-5, D-1
- **Files:** `src/data/nav.ts`, `src/screens/Proforma.tsx`, `scripts/smoke.ts`; generated: `docs/SURFACES.md`

**Steps.**

1. `VIEWS`: “Input at a target price”, `to` `/proforma/target-price`, `in` `/proforma`, does “The input value that gives a price
   you choose”, aliases break-even, breakeven, break even, target price, goal seek, minimum selling price target.
2. Delete “Break-even price” from `HELD`, and its icon import if nothing else uses it. Add
   `'/planned/break-even': '/proforma/target-price'` to `REDIRECTS`.
3. `Proforma.tsx`: draw `<OwnerTabs tabs={PROFORMA_TABS} />` under `PageHeader`.
4. `smoke.ts`: add `'/proforma/target-price': 'proforma-target-price'` to `DRAWS`. Run `pnpm gen:surfaces`.

**Done when.** `#/planned/break-even` opens the page. The Directory lists the view on the Proforma card. `pnpm check:state` and
`pnpm build && pnpm smoke` pass. `git grep -n "Break-even price" src` finds nothing.

## Later

A solve in the simulator for the exact input value, saved as a computed result. It needs the owner’s answer on which plants it
covers, the search bounds for an input with none, and the tolerance.
