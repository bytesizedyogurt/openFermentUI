# Site layout in three dimensions

- **After this plan:** Planned, shown in place.
- **Where it shows:** A Geometry table in the Layout lens.
- **Lane:** D, Map. **Cards:** SL-1 to SL-4.
- **Read first:** `docs/plans/surfaces/README.md`, the section Rules for every card.

## First form

In the Layout lens of a site's example model, a Geometry button opens a read-only table over the drawing. One row a unit: area, body, diameter, length or height, how it stands, and whether its size is recorded, estimated from its record by a drawing rule, or not recorded. Position on site reads Not recorded for every unit. A line counts the three cases and states that a three-dimensional site layout needs a position and an elevation for each unit, and that none is recorded. Pressing a unit's name selects it in the drawing and opens its card.

## Later

A view that turns, with each unit at its recorded place and elevation. Blocked on geometry records (footprint, position, elevation) in the service, shared with Physical fit. Today's positions are openFerment's own arrangement, and no plot plan is published.

## Decisions that wait for Sean

- Whether equipment position and elevation become a record type, and whose source they take. Physical fit needs the same records.
- A rendering library would be a new dependency: check core/licences.toml before adding one.

None of these blocks the cards below, unless a card says it waits.

## Traps

The sizes are those of a library model at default values, so the table says 'example model'. The Layout's glass takes every tap and the Enter key (src/atlas/site/fingers.ts:61, Layout.tsx:307), so the table is mounted in ModelStage, outside it. After the frame, PlannedTools draws a dashed link to this entry’s page in the site’s view strip.

## What exists today

- src/atlas/site/Layout.tsx:169 `Layout`: the Layout lens. Units are drawn to size by area; they stand up in an oblique view when two units in five have an outline (src/atlas/site/layout25.ts:94 `STANDS`, :18 `see`), else lie flat. Its note (:421): 'Equipment positions were arranged by openFerment to show sizes. No plot plan of this plant is published.'
- src/atlas/site/previews.ts:10 `Preview` = `LibraryPreview` from GET /api/library/{plant}/preview (core/openferment_core/api.py:1416). `preview.sizes` is `PreviewSize[]` (models.py:5475: unitId, label, diameter and length as `ScaleLength` { metres, value, unit, ref, words }, lying, count, drawing); `PreviewDrawing` (:5457) is the outline a drawing rule gives; `preview.sheet.units` and `.areas`.
- core/openferment_core/engine/preview.py:125 `_sizes`: which units get a recorded size or a rule's outline.
- src/atlas/site/ModelStage.tsx:152 `UnitCard` (one selected unit's recorded sizes) and :108-116 the float of the process lens, the pattern for a float beside a lens.
- src/atlas/site/SiteStage.tsx:344 `Lenses` and :357 `PlannedTools home="map" kind="lens"`: the greyed button for this entry.
- No record holds a unit's position or elevation on a site.

## Cards

### SL-1 Add geometryOf: each unit's recorded outline

- **After:** the frame (F1 to F7) and the cards above it in this file
- **Files:** `src/atlas/site/unitGeometry.ts`, `scripts/check-state.ts`, `COMPONENTS.md`
- **Shared with other entries:** `scripts/check-state.ts`. Add your lines and leave the rest as they are.

**Steps.** Create src/atlas/site/unitGeometry.ts (type `Preview` from './previews'). Keep this name: SL-2 adds Geometry.tsx to the same folder, and a file system that ignores case reads geometry.ts and Geometry.tsx as one name. Export `interface UnitGeometry { id: string; type: string; area: string; body: string | null; diameter: number | null; length: number | null; stands: 'upright' | 'lying' | null; from: 'recorded' | 'rule' | 'none' }` and `geometryOf(preview: Preview): { units: UnitGeometry[]; recorded: number; ruled: number; none: number }`. For each unit of `preview.sheet!.units` find its entry of `preview.sizes` by `unitId`. With `size.diameter` or `size.length`: from 'recorded', metres from `.metres`, body `size.label`, stands from `size.lying` (true lying, false upright, null null). Else with `size.drawing`: from 'rule', diameter and length from the drawing, stands from `drawing.lying`. Else from 'none' and nulls. `area` is the label of the `sheet.areas` entry whose `unitIds` holds the id. In scripts/check-state.ts add a block before line 4259 with a made-up preview of units U1, U2 and U3, cast `as unknown as Preview` as line 2561 casts, and `check('the layout: each unit’s size is recorded, estimated by a rule, or absent', ...)`: froms 'recorded,rule,none', each count 1. Run `pnpm gen:components`.

**Done when.** `pnpm check:state` ticks 'the layout: each unit’s size is recorded, estimated by a rule, or absent'; `pnpm gen:components --check` passes.

### SL-2 Draw the Geometry table beside the Layout lens

- **After:** SL-1
- **Files:** `src/atlas/site/Geometry.tsx`, `src/atlas/site/ModelStage.tsx`, `src/atlas/site/site.css`, `COMPONENTS.md`

**Steps.** Create src/atlas/site/Geometry.tsx exporting `Geometry({ preview, sel, onSel })`. It keeps `open` in state and renders a `<div className="of-float st-geometry">` with a button (class `of-tool`, `aria-expanded`, test id `geometry-toggle`) 'Geometry' and, when open, a `<section>` with test id `geometry`: a `<p>` 'Read only. From the example model’s record.'; a `<table>` headed Unit, Area, Body, Diameter, Length or height, Stands, Size, Position on site; one `<tr>` per `geometryOf(preview).units` with test id `geometry-row`, `data-unit`, `data-from` and `aria-selected={sel === u.id}`, its Unit cell a button calling `onSel(u.id)`. Lengths go through `lengthWords` ('@/workspace/scale/ladder'); a null reads 'Not recorded'; Size reads 'Recorded', 'Estimated from its record' or 'Not recorded'; Position always reads 'Not recorded'. Foot `<p>` with test id `geometry-needs`: `${recorded} with a recorded size, ${ruled} estimated, ${none} without. No unit has a recorded position or elevation. A three-dimensional site layout needs both.` In ModelStage.tsx after line 116 add `{sheet && preview && !unit && deep.lens === 'layout' && <Geometry preview={preview} sel={sel} onSel={setSel} />}`. In site.css after `.st-reads` (line 681) add `.st-geometry`: absolute, left 12px, top 52px, max-width calc(100% - 360px), max-height calc(100% - 120px), overflow auto. Run `pnpm gen:components`.

**Done when.** `pnpm typecheck` and `pnpm gen:components --check` pass; `grep -o 'geometry-[a-z]*' src/atlas/site/Geometry.tsx | sort -u | wc -l` prints 3.

### SL-3 Add a browser case for the Geometry table

- **After:** SL-2
- **Files:** `scripts/atlas-cases/draw.ts`

**Steps.** In scripts/atlas-cases/draw.ts add the case 'geometry-lists', opening as 'recorded-alone' does (line 137): `await open(page); const { sizes, units } = await sizesOf(page, 'jewell'); await open(page, '/site/jewell/model?lens=layout');` then wait for `layout` and `await settle(page)`. Add `length` to the file's local `Size` type if it lacks it. Click `geometry-toggle`. With `say` assert: `geometry-row` counts `units`; rows with `data-from` recorded count `sizes.filter((s) => s.diameter || s.length).length`; rows with `data-from` rule count the sizes that have a `drawing` and neither; `geometry-needs` holds 'No unit has a recorded position or elevation'. Click the button in the first row; assert that a `[data-testid=token][data-on]` carries that row's `data-unit` and that `unit-card` shows. Return one sentence with the three counts.

**Done when.** `pnpm build && pnpm check:atlas --only geometry-lists` passes.

### SL-4 Update the Site layout in three dimensions Today line

- **After:** SL-3
- **Files:** `src/data/nav.ts`, `docs/SURFACES.md`
- **Shared with other entries:** `src/data/nav.ts`. Add your lines and leave the rest as they are.

**Steps.** In src/data/nav.ts, in the HELD entry labelled 'Site layout in three dimensions' (line 463), set `today` to: 'The Layout lens of a library model arranges its equipment on a plan, and a table lists each unit’s recorded geometry. No position on a site is recorded.' Keep `state`, `to`, `needs` and `slot`. Write no digit in the line: check-state refuses one. Then run `pnpm gen:surfaces`, which rewrites docs/SURFACES.md. Never edit that file by hand.

**Done when.** `pnpm gen:surfaces --check` passes; `pnpm check:state` ticks 'a planned surface states no number' (card R3 gave the check this name).
