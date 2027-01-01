# Physical fit

- **After this plan:** Planned, with today’s state.
- **Where it shows:** An Equipment sizes table on its page and in the plant panel.
- **Lane:** G, Flowsheet records. **Cards:** PF-1 to PF-6.
- **Read first:** `docs/plans/surfaces/README.md`, the section Rules for every card.

## First form

A read-only table 'Equipment sizes': every unit of one flowsheet record with its type, recorded length or height, diameter, whether it stands or lies and its volume, each as the file writes it, and 'not recorded' where the file gives none. A foot line counts the units with a recorded size and says no fit is checked because openFerment reads no plot plan from a flowsheet file. It shows on its page at /planned/physical-fit, with a select over the project's flowsheet files, and as a folded section in the Inspector's plant panel. One real action: a unit's name goes to that unit on the flowsheet. Needs one small read-only route over the stored file.

## Later

A fit check per unit against a recorded space, with the reason it fails, and nozzle heights for reach. Blocked: no space or plot record exists, nozzle elevations are not in the file (scales.py:503), and no fit rule is written.

## Decisions that wait for Sean

- Decide where geometry lives: a space record (plot, bay, clearance, access route) typed by a person with a source, or an imported layout file, which may need a dependency outside core/licences.toml.
- Decide what 'fits' means before a check is written: envelope against a bay, clearance around it, or reach for maintenance.

None of these blocks the cards below, unless a card says it waits.

## Traps

A file that leaves a length without a unit gets one by inference; the cell must keep `words` as its title so the basis stays visible. Outlines from engine/drawings.py are drawing rules and must never appear as sizes. The Inspector is 384 px wide, so the dense form keeps three columns.

## What exists today

- Registry entry: src/data/nav.ts:512-521 (kind path, slot 'Construction path', needs geometry stored apart from the drawing and a fit check in the service).
- Per-unit recorded sizes: core/openferment_core/engine/scale_sizes.py:385 sizes_of(read, uid) returns Sizes (:45) with data: VesselData (models.py:4988: shape, orientation, bodies[ScaleBody], volume, nozzles), main body (:57), missing[(label, why)].
- ScaleLength (models.py:4928): {metres, value, unit, ref, words}; ScaleBody (:4948): length, diameter, wall, spacing; ScaleVolume (:4937).
- A whole-plant list already exists only for library previews: core/openferment_core/engine/preview.py:125-141 _sizes(read) returns PreviewSize (models.py:5475), mixed with rule outlines from engine/drawings.py that no record states.
- Per-unit route: GET /api/flowsheets/{id}/scales?ref= (core api.py:1169) gives the Construction stops (scales.py:485 _construction, :507 _vessel_stops) and ladder.skipped reasons such as 'The record names the streams but does not give nozzle heights or diameters'. The fence stop says 'There is no plot plan' (scales.py:248).
- Client: src/lib/scales.ts:43 getScales; src/workspace/scale/StopPanel.tsx:83-97 'Sizes' section; src/workspace/scale/inward/Vessel.tsx draws a vessel to scale; useScale.open({ref, path:'construction'}) at src/workspace/scale/store.ts:309.
- Tests to copy: core/tests/test_scales.py:111 record fixture (column D1, divided column, lying vessel, tank, exchanger), :646-659 route test.

## Cards

### PF-1 Add plant_sizes to the scale sizes module

- **After:** the frame (F1 to F7) and the cards above it in this file
- **Files:** `core/openferment_core/models.py`, `core/openferment_core/engine/scale_sizes.py`, `core/tests/test_scales.py`
- **Shared with other entries:** `core/openferment_core/models.py`. Add your lines and leave the rest as they are.

**Steps.** In models.py after PreviewSize (line 5475) add `class UnitSize(BaseModel)` with a one-line docstring and fields: unitId: str; type: str; body: str | None = None; length: ScaleLength | None = None; diameter: ScaleLength | None = None; orientation: Literal['vertical', 'horizontal'] | None = None; bodies: int = 0; volume: ScaleVolume | None = None. In scale_sizes.py after sizes_of (line 385) add `def plant_sizes(read: Read) -> list[UnitSize]`: for each `u in read.sheet.units`, `s = sizes_of(read, u.id)`, `b = s.main`; body, length and diameter come from b or None; orientation is 'vertical' when `s.data.shape == 'column'`, else `s.data.orientation` (the rule at engine/preview.py:139-140); bodies counts the bodies that have a length or a diameter; volume is `s.data.volume`. Do not call engine/drawings.py. Test `test_plant_sizes_give_each_unit_its_recorded_length` with the `record` fixture: read it with `sheet.read(record, project_id=PROJECT)[0]`; one row per sheet unit; D1's `length.metres == pytest.approx(height_of(STAGES - 1) * FT)`; a unit without sizes has length and diameter None.

**Done when.** `cd core && uv run --all-extras pytest tests/test_scales.py -q -k plant_sizes` passes.

### PF-2 Serve a record's equipment sizes

- **After:** PF-1
- **Files:** `core/openferment_core/api.py`, `core/tests/test_scales.py`, `docs/api/sff.md`
- **Shared with other entries:** `core/openferment_core/api.py`. Add your lines and leave the rest as they are.

**Steps.** In api.py after flowsheets_scales (line 1169-1183) add `@app.get("/api/flowsheets/{record_id}/sizes", response_model=list[UnitSize])` `def flowsheets_sizes(record_id: str) -> list[UnitSize]`, docstring: the recorded length, diameter, position and volume of every unit of a record, null where the file gives none; nothing is simulated or checked; 404 as the trace's. Body: `from .engine import scale_sizes, sff, sheet`; `held, _ = sheet.read(record_id, project_id=projects.current())`; `return scale_sizes.plant_sizes(held)`; map `sff.FlowsheetNotFound` to 404 exactly as line 1181 does. Import UnitSize where api.py imports ScaleLadder. Copy the route test at tests/test_scales.py:646-659: 200 with one row per unit, 404 for `sff-0000000000000000`, 404 under another project's header. Add one row to the Routes table in docs/api/sff.md (line 508). Then run `pnpm gen:api`, which rewrites docs/api/openapi.json and src/api/types.gen.ts.

**Done when.** `cd core && uv run --all-extras pytest tests/test_scales.py tests/test_route_models.py tests/test_boundaries.py -q` passes and `pnpm gen:api --check` passes.

### PF-3 Add the equipment sizes table component

- **After:** PF-2
- **Files:** `src/lib/scales.ts`, `src/components/EquipmentSizes.tsx`

**Steps.** In src/lib/scales.ts add `export type UnitSize = S['UnitSize'];` and `export const getSizes = (recordId: string, signal?: AbortSignal) => call<UnitSize[]>(`/api/flowsheets/${id(recordId)}/sizes`, { signal });`. New component `EquipmentSizes({ recordId, onUnit, dense }: { recordId: string; onUnit?: (unitId: string) => void; dense?: boolean })`: fetch in an effect with an AbortController, copied from src/screens/FlowsheetPage.tsx:62-73; loading and failed states use StateBlock. Table (markup from FlowsheetPage.tsx:31-53), root `data-testid="equipment-sizes"`: Unit (a `<button>` calling onUnit when given, else `<a href={href(`/sheet/${recordId}?ref=unit:${u.unitId}`)}>`), Type, Length or height, Diameter, Position, Volume; dense keeps Unit, Length or height and Diameter. A length cell shows `${x.value} ${x.unit}` with `title={x.words ?? lengthWords(x.metres)}` (lengthWords from '@/workspace/scale/ladder'); null shows `<span className="italic text-ink-soft">not recorded</span>`. Foot: 'Read only. {n} of {m} units have a recorded length or diameter. No fit is checked: openFerment reads no plot plan from a flowsheet file.'

**Done when.** `pnpm typecheck` passes.

### PF-4 Show equipment sizes on the Physical fit page

- **After:** F6, PF-3
- **Files:** `src/screens/planned/physical-fit.tsx`

**Steps.** Create src/screens/planned/physical-fit.tsx with the default export PhysicalFit, root `data-testid="physical-fit"`. Render `<NoProject />`. With a projectId (`useStore((s) => s.projectId)`), call `listFlowsheets(signal)` (src/lib/studies.ts:239) in an effect. None: `<StateBlock title="No flowsheet files yet" body={<>Run a library plant in Proforma, or import a file in <a className="text-accent underline" href={href('/flowsheets')}>Flowsheet files</a>.</>} />`. Else a labelled `<select className="input" aria-label="Flowsheet file">` over the files, newest `createdAt` first, each option `${fileTitle(f.title)}, ${stamp(f.createdAt)}` (fileTitle from '@/lib/studies', stamp from '@/lib/proforma'), defaulting to the newest, and `<EquipmentSizes recordId={chosen} />` under it. A failed list says the error in a StateBlock with state 'failed'. The file’s name registers it: the planned page loads src/screens/planned/physical-fit.tsx for the address /planned/physical-fit (card F6). Edit no registry and no smoke map.

**Done when.** `pnpm typecheck` passes. After `pnpm build`, `pnpm smoke` prints ✓ for `#/planned/physical-fit`, and its planned case finds test id `planned-today` on that page.

### PF-5 Show equipment sizes in the Inspector's plant panel

- **After:** PF-3
- **Files:** `src/workspace/Inspector.tsx`
- **Shared with other entries:** `src/workspace/Inspector.tsx`. Add your lines and leave the rest as they are.

**Steps.** In PlantView (src/workspace/Inspector.tsx:590), after the 'Recycles' Section at line 634, add `<Section title="Equipment sizes" open={false}><EquipmentSizes recordId={sheet.recordId} dense onUnit={(id) => s.goTo(unitRef(id), { focus: true })} /></Section>`. Section (src/workspace/bits.tsx:118) mounts its children only while open, so the request is made when a person opens it. Import EquipmentSizes from '@/components/EquipmentSizes'; unitRef is already imported at line 8. Add nothing else.

**Done when.** `pnpm typecheck` passes; on a flowsheet with nothing selected, opening 'Equipment sizes' in `[data-testid=plant-panel]` draws `[data-testid=equipment-sizes]`, and pressing a unit's name selects it (`[data-testid=unit-panel]` appears).

### PF-6 Update the Physical fit entry's Today line

- **After:** PF-4, PF-5
- **Files:** `src/data/nav.ts`, `docs/SURFACES.md`
- **Shared with other entries:** `src/data/nav.ts`. Add your lines and leave the rest as they are.

**Steps.** In src/data/nav.ts:516 set `today: 'Its page lists each unit’s recorded length, diameter and volume, and the plant’s panel its length and diameter. A closer view draws a vessel to scale. No fit is checked.'`. Keep `to`, `state` and `needs`. No digits (scripts/check-state.ts:1792). Run `pnpm gen:surfaces`.

**Done when.** `pnpm gen:surfaces --check` and `pnpm check:state` pass.
