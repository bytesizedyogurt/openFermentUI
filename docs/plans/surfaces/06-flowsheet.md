# Flowsheet views

The flowsheet gains three addresses a person can open from the Directory or Find: the stream table, the history of the plant’s
runs and the equipment list. They tell a person which input change moved the price, and what size, count and cost each unit has.

## What a person sees

### Addresses

| Address | What opens |
| --- | --- |
| `/sheet?drawer=streams` or `equipment` | That table, under the drawing |
| `/sheet?drawer=runs` or `history` | The Runs drawer, on All runs or on Run history |
| `/sheet?drawer=sources` or `pins` | That drawer |
| `history`, where the flowsheet on screen has no run | The Runs drawer on All runs |
| Any of them where the project has no flowsheet, and any other name | The Runs drawer on All runs, with its words “This project has no runs yet.” |

`/sheet/<record>?drawer=…` does the same for one record. The address drops the query once the drawer is open.

### Run history

The Runs drawer has two segments, “All runs” and “Run history”, when the flowsheet on screen has a run. Run history lists the runs of
that plant and configuration, oldest first.

- **Price line.** A step line of price over the sequence, above the list, with the lowest and highest price written at its ends.
  A run with no price leaves its place empty. It shows with two or more prices.
- **One row per run.** The numbers here show the format.

| Part | Words and data |
| --- | --- |
| Heading | “Run a09681, 2 Nov, 14:05”. Opens the run, and is disabled for a run with no flowsheet. The run on screen says “On the flowsheet”. |
| Inputs changed | One line each: “H301 temperature: 46 °C to 44 °C”, “D402 tray spacing: package value to 450 mm”, “D402 tray spacing: 450 mm to package value” |
| No set input changed | “Same set inputs as run 850d74” |
| Another version | “Software: ” and `run.toolVersion`, when it differs from the reference run’s |
| Price | “$0.6580/kg, −$0.0005/kg from run 850d74” |
| Without a price | “Did not finish: ” and the service’s reason for a refused run, “No price” for a finished one |
| First run | “First run of this plant”, with its price and the inputs set |
| Links | “Compare with run 850d74”, “Run report” |

The reference run of a row is the last earlier run that has a price. Inputs, price and comparison all use it, and the row names it.
A refused run is never a reference. With one run: “One run so far. Change an input and run the plant again to see its effect.”

### Equipment list

A table under the drawing, opened by “Equipment” beside “Streams”. One row per unit.

| Column | What it reads |
| --- | --- |
| Unit | `unit.id`. Opens the unit on the drawing. |
| Type | `unit.type` |
| Plant area | The name of `unit.area` in `sheet.areas` |
| Governing size | Each size with its name: “Height 36.14 ft”, “Diameter 9.2 ft”, “Area 1210 ft²”, “Tank volume 66.23 m³”. Press one to see where it comes from. |
| Bodies | The number of reactors, shells or columns the unit has |
| Material | The material the record names |
| Duty | `unit.duty`, with its sign: heat added to the process is positive |
| Installed cost | `unit.costs.installed`. A recorded zero shows as $0. |

An empty cell says “Not recorded”. A filter finds a unit by id, type, area or material. “CSV” exports the recorded values, each with its unit.

| State | Words |
| --- | --- |
| Sizes still loading | “Loading sizes” in the three size columns |
| Sizes failed | “Sizes could not be loaded.”, the service’s words and “Try again”. The other columns stay. |
| No unit on the record | “This record lists no units.” |

### Open as train

A button in the plant panel’s Actions, beside “Feedstock to product”. It shows when pureOS reads a train from the run. It opens
the pureOS builder with that run’s separation units; the builder names each unit it left out.

## Cards

### H-1 Open a drawer from an address

- **After:** D-1
- **Files:** `src/App.tsx`, `src/screens/SheetScreen.tsx`, `src/data/nav.ts`, `scripts/smoke.ts`; generated: `docs/SURFACES.md`

**Steps.**

1. `App.tsx`: pass `drawer={route.query.get('drawer') ?? undefined}` to `SheetScreen`. An address under `/sheet` with no project falls
   through to “Page not found”. Extend `redirect` for it: to `/p/<projectId>` plus `route.path` when a project is open, to `PROJECTS`
   when none is, and draw nothing while `projects` is null. The effect under it keeps the query.
2. `SheetScreen.tsx`: add the prop `drawer?: string` and the function below. In the first effect, `await enter(project)` when there is no
   record, then call it in both branches while `live`, and let the existing `navigate('/', { replace: true })` run for a drawer too.
   Add `drawer` to the dependencies.
   ```ts
   function openDrawer(name: string) {
     const { sheet, set } = useSheet.getState();
     const known = ['streams', 'sources', 'pins'].includes(name);
     set({ drawer: sheet && known ? (name as Drawer) : 'runs', choosing: false });
   }
   ```
   H-3 adds `history` to it, and H-6 adds `equipment`.
3. With no sheet, draw `<div className="relative h-full"><Start project={project} />{s.drawer === 'runs' && <RunsDrawer />}</div>`.
4. `nav.ts`, `VIEWS`: “Stream table”, `to` `/sheet?drawer=streams`, `in` `/sheet`, does “Every stream’s flow, temperature, pressure and
   composition”, aliases streams, mass balance, heat and mass balance, flows.
5. `smoke.ts`: a project with no runs opens the Runs drawer for each of these addresses, so the test id is
   `to.startsWith('/sheet?drawer=') ? 'runs-drawer' : DRAWS[to]`. Run `pnpm gen:surfaces`.

**Done when.** `#/sheet?drawer=streams` opens the stream table of the open project, and the runs list on a project with no runs.
`?drawer=anything` opens the runs list. After the drawer opens, closing it and opening another run leaves it closed. `pnpm typecheck`,
`pnpm check:state` and `pnpm build && pnpm smoke` pass.

### H-2 Work out what each run changed

- **After:** P-1 (`05-target-price.md`)
- **Files:** `src/workspace/runNames.ts`, `src/workspace/state.ts`, `src/workspace/Chrome.tsx`, `scripts/check-state.ts`

**Steps.**

1. `runNames.ts`: move the inner function `name` of `setWords` to the module as `inputCalled(key, run, known)`, and use it there.
2. Add:
   ```ts
   export interface Step {
     run: EngineRun;
     /** The last earlier run with a price; null for the first. */
     from: EngineRun | null;
     /** `was` and `now` are null where the run leaves the input at the package’s value. */
     changed: { key: string; name: string; was: string | null; now: string | null }[];
     price: { value: number; unit: string } | null;
     /** Null without a reference, without a price, or where the two prices have different units. */
     change: number | null;
     software: string | null;
   }
   export function historyOf(known: Known): Step[]
   ```
   Take `known.runs` whose plant and configuration equal the sheet’s, sort them by `at`, and read prices with `solvedPriceOf`. Compare
   the `set` lists of `givenTo`, in key order. Write values with `inputWords`, as `setWords` does.
3. `state.ts`: add `history: boolean` beside `choosing`, “The runs drawer shows the plant’s runs in order”. Set it false where `choosing` is
   initialised and reset. Leave it out of `keep`.
4. `Chrome.tsx`: export `Switch`.

**Done when.** `pnpm check:state` holds, with placeholder runs beside the existing `runNames` checks: an input added, changed and returned to
the package’s value; a refused run between two finished ones, where the later row’s `from` is the earlier finished run; a finished run
with no price; a run of another configuration left out; two price units giving `change` null. `pnpm typecheck` passes.

### H-3 Show Run history in the Runs drawer

- **After:** H-1, H-2
- **Files:** `src/workspace/RunHistory.tsx` (new), `src/workspace/Panels.tsx`, `src/screens/SheetScreen.tsx`, `src/data/nav.ts`; generated: `docs/SURFACES.md`, `pnpm gen:components`

**Steps.**

1. `RunHistory.tsx`: draw the price line and the rows from `historyOf(useSheet())`. Test ids `run-history`, `history-row` (with `data-run`), `price-line`.
   The line is an SVG path across the drawer’s width, 56 px high, with `role="img"` and the label “Price over 12 runs, from $0.6580/kg to
   $0.6763/kg”. Reuse `day`, `show`, `showChange` and the link class of `RunCard`. A heading calls `s.open(recordId)`; Compare calls
   `s.startCompare(from.sff.recordId, run.sff.recordId)` when both runs have a record.
2. `Panels.tsx`, `RunsDrawer`: when `!s.choosing && s.sheet?.runId`, draw `Switch` with the label “Runs shown” above the filter. On Run
   history, draw `RunHistory` where the filter, the groups and the records stand.
3. `SheetScreen.tsx`, `openDrawer`: `set({ …, history: name === 'history' && !!sheet?.runId })`.
4. `nav.ts`, `VIEWS`: “Run history”, `to` `/sheet?drawer=history`, `in` `/sheet`, does “The plant’s runs in order, with what each changed in
   inputs and price”, aliases history, versions, previous runs. Set `now: ['/sheet?drawer=history']` on “Revision history”.

**Done when.** On a plant with three finished runs and one refused between them, each price change equals the difference of the two prices
on their run pages, and the row after the refused run names the run before it. Compare opens those two runs. The segment is absent on an
imported file. Revision history’s Directory row links to Run history. `pnpm check:state` and `pnpm build && pnpm smoke` pass.

### H-4 Serve the sizes of every unit

- **After:** nothing
- **Files:** `core/openferment_core/models.py`, `core/openferment_core/engine/scale_sizes.py`, `core/openferment_core/api.py`, `core/tests/test_scales.py`; generated: `pnpm gen:api`

**Steps.**

1. `models.py`: `UnitSize` with `unitId: str`, `size: list[str]` (the refs of its governing sizes on the sheet), `count: ScaleSaid | None`
   and `material: ScaleSaid | None`.
2. `scale_sizes.py`: `plant_sizes(read: Read) -> list[UnitSize]`, one per unit of `read.sheet.units` in order, from `sizes_of(read, unit.id).data`.
   The size is the first of these that the record states:
   - shape `column`: the height and diameter refs of each body;
   - shape `exchanger`: `area.ref`;
   - `volume.ref`;
   - the length and diameter refs of each body;
   - `area.ref`;
   - the unit’s `result` value labelled “Power”, else “Flow rate”, which the package costs pumps and packaged units by.

   A height, length or diameter that the file writes without a unit keeps its ref, and the sheet marks it “unit not recorded”.

   The count is the `result` value “Number of reactors”, else `shells`, else the `input` value `N_columns`, else the number of
   bodies with a size. A tube bundle is left out of that number. Otherwise the count is null.
3. `api.py`: `GET /api/flowsheets/{record_id}/sizes`, `response_model=list[UnitSize]`, after the scales route. Read the record with
   `sheet.read(record_id, project_id=projects.current())[0]` and answer 404 as the scales route does.

**Done when.** `core/tests/test_scales.py` holds, on its `record` fixture: every ref in `size` names a value on the sheet; the columns give their
heights and diameters; `T2` gives its volume; `G1`, which states no size, gives an empty list; another project gets 404. That file and
`core/tests/test_route_models.py` pass.

### H-5 Build the equipment list

- **After:** H-4
- **Files:** `src/workspace/EquipmentDrawer.tsx` (new), `src/lib/scales.ts`, `src/workspace/state.ts`, `docs/api/sff.md`; generated: `pnpm gen:components`

**Steps.**

1. `scales.ts`: `getSizes(recordId, signal)` beside `getScales`, and the type `UnitSize`.
2. `state.ts`: add `'equipment'` to `Drawer`.
3. `EquipmentDrawer.tsx`, props `{ sheet, height }` like `StreamsDrawer`, test id `equipment-drawer`, heading “Equipment list”, a close button, and
   `useReturnedFocus` as the other drawers have. Draw the rows with `DataTable`: `dense`, `maxHeight` from `height`,
   `exportName` “equipment”, and the columns above. Read each ref with `valueAt(sheet, ref)` and draw it with its label and `Reading`.
   A size calls `s.investigate(ref)`; the unit’s name calls `s.goTo(unitRef(id), { focus: true })`.
4. For the CSV, write the sizes as “Height 36.136 ft; Diameter 9.2 ft”. Add `alwaysExported` columns for the unit of the duty and of the cost.
5. `docs/api/sff.md`: add the route to the Routes table under `/scales`.

**Done when.** `pnpm typecheck` and `pnpm gen:components --check` pass.

### H-6 Open the equipment list from the flowsheet

- **After:** H-1, H-5
- **Files:** `src/workspace/Chrome.tsx`, `src/screens/SheetScreen.tsx`, `src/data/nav.ts`; generated: `docs/SURFACES.md`

**Steps.**

1. `Chrome.tsx`, `DRAWERS`: “Equipment” after “Streams”, does “Size, count, material and cost of every unit”.
2. `SheetScreen.tsx`: the stream table and the equipment list sit under the drawing; the other drawers sit on the left. Name that
   test once, `const low = s.drawer === 'streams' || s.drawer === 'equipment'`, and use it in `leftOpen`, `under` and `EdgeTabs`. Draw
   `EquipmentDrawer`, and add `equipment` to the known names in `openDrawer`.
3. `nav.ts`, `VIEWS`: “Equipment list”, `to` `/sheet?drawer=equipment`, `in` `/sheet`, does “Size, count, material, duty and cost of every unit”, aliases
   equipment, unit list, sizes, vessels, materials. Set `now: ['/sheet?drawer=equipment']` on “Physical fit”.

**Done when.** A column’s row reads the same height and diameter as its own panel. A unit with no material says “Not recorded”. A unit whose installed cost is
zero says $0. The unit’s name selects and frames it. The title row stays on one line in a 1280 px window. `pnpm check:state` and
`pnpm build && pnpm smoke` pass.

### H-7 Open a run as a train

- **After:** nothing
- **Files:** `src/workspace/Inspector.tsx`

**Steps.** In `PlantView`, when no comparison is open, `s.report?.run.id === sheet.runId` and the run has an `artifactId`, call
`trainFromRun({ artifactId })`. `POST /api/pureos/train/from-run` keeps nothing and starts no simulator. Show the action when it
answers with a train; a refusal or a failed read leaves it out. The builder’s rule covers the traced chemical, the units the
product enters and each unit’s outlet count, so the panel asks the builder. Keep each yes outside the component. Draw `Actions`
when either action exists, with `{ label: 'Open as train', run: () => navigate(builderFromRunPath(artifactId)) }` second.

**Done when.** On a run with a distillation column on its product path, the action opens `/pureos/build/new?from=<artifact>` with that column
placed. On an imported file, and on a run the builder refuses, the action is absent. `pnpm typecheck` passes.

### H-8 Hold the flowsheet views in a browser

- **After:** H-3, H-6, H-7
- **Files:** `scripts/check-flowsheet.ts`

**Steps.** Add a case `views` to `CASES`, built from `openRun`, `g.warm()` and `g.cool()`. Open each address in the first table and hold the drawer’s test id and
the address without its query. In Run history, hold the named reference run and the sign of the price change between the two exchanger runs.
In the equipment list, hold the exchanger’s area against its value on the sheet, and the drawing’s selection after its name is pressed. Hold that
“Open as train” shows. Add `['equipment', 'equipment-drawer']` to the keyboard loop in `byHand`.

**Done when.** `pnpm build && pnpm check:flowsheet` passes.

### H-9 Open a flowsheet link that names no project

- **After:** nothing
- **Files:** `src/App.tsx`, `scripts/smoke.ts`

**Steps.** An address such as `#/sheet/<record>` shows "Page not found", because a sheet opens only at an address that names its
project. A run page reached without the `/p/` prefix writes such a link. In `App.tsx`, when an address names no project and starts
with `sheet`, replace it with the same path and query inside the open project, or with the list of projects when none is open.

**Done when.** `pnpm build && pnpm smoke` passes with two new cases: with a project open, a bare flowsheet address lands on that
flowsheet; with none, on the list of projects. `pnpm check:state` passes.

### H-10 Count every kind of body in the equipment list

- **After:** H-4, H-5
- **Files:** `core/openferment_core/engine/scale_sizes.py`, `core/tests/test_scales.py`

**Steps.** The count reads "Number of reactors", shells, `N_columns` and the sized bodies, so a unit whose record says "Number of
centrifuges" reads "Not recorded". After "Number of reactors", read the first of the results "Number of centrifuges", "Number of
vessels", "Number of crystallizers", "Number of tanks", "Number of thickeners", "Number of screens", "Number of conveyors" and
"Number of turbines" that the record states. "Number of agitators" counts parts of a vessel and stays out. A recorded zero reads 0.

**Done when.** `core/tests/test_scales.py` shows on placeholder units that each of these gives the count with its ref and that a
unit with only a number of agitators gives none. That file and `core/tests/test_route_models.py` pass.

