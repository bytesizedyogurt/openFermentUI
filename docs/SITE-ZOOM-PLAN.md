# Site zoom: from the world to a tray, at each of the four plants

A plan, written 27 December 2026 on `claude/four-places` at `7f67d44`. Nothing in it is built yet.

## 1. The goal in one sentence

A person scrolls toward a plant on the map, and with each deliberate push the plant opens one level further: its card, its
published process, one step's evidence, a matching model flowsheet, the model's equipment at true size, and a vessel's trays.

## 2. What exists today, read from the code

| Thing | Where | State |
|---|---|---|
| Map camera, gesture owner, one-view-per-push (`Pressure`) | `src/atlas/map/view.ts`, `src/lib/gesture` | Works, 0.00 px anchor drift |
| "Closer" door at the map's last scale (`next`, `onEnter`) | `AtlasMapProps` in `src/atlas/contract.ts` | Used by studies only |
| Published pathway, 6 to 8 steps a site, each naming its facts | `src/atlas/sites/sites.json`, `PathwayStep` | Drawn on the case page only (`pages/Pathway.tsx`) |
| Facts with quote, source, date, footing, quantity | `SiteFact`, 9 a site | All 36 read in their documents |
| Open questions, 4 a site | `ReferenceSite.open` | Plain sentences, tied to no step |
| Position precision | `position.precision`, `uncertaintyKm` | Jewell 0.4 km, Panipat 0.6 km, Costa Pinto and Sarina unstated |
| Library plants | `engine/library.py` shelf | `corn`, `sugarcane`, `cornstover`, `cellulosic_ethanol_v0` all on the shelf |
| Sheet, loops, scale views of a record | `engine/sheet*.py`, `scales.py`, `scale_sizes.py` | Need a project and a run today |
| Unit to trays zoom | `src/workspace/scale/ScaleStage.tsx` | Works inside a project |

The gap: the map stops at a marker, and everything deeper needs a press on `View evidence` or a project of your own.

## 3. The ladder

Width means the ground across the free part of the map.

| # | Level | Opens going in | Closes going out | What fills the glass |
|---|---|---|---|---|
| 0 | World | start | — | Four markers with names |
| 1 | Region card | 2,500 km | 3,500 km | Marker grows into a card |
| 2 | Site board | 120 km | 180 km | The published process, with the map faint behind |
| 3 | Step | one push on a block | one push out | One step: facts, quotes, open questions, the model units that do this job |
| 4 | Model flowsheet | one push on the model lane | one push out | The matching library plant, read-only |
| 5 | Unit and inside | existing scale stage | existing | Vessel, trays, wall |

Rules that hold at every level:

- **One push, one level.** Momentum from a swipe stops at the next level. This is the `Pressure` rule the map and the scale
  stage already share.
- **Two thresholds a level.** The opening width is smaller than the closing width, so a hand resting at a boundary sees one view.
- **The seat.** Each view opens out of the thing it belongs to and returns into it: the board from the marker, a step from
  its block, the flowsheet from the model lane. `workspace/scale/passage.ts` does this already for units.
- **Which site opens.** The one nearest the pointer, when it stands within a third of the glass from it. With a touch pinch,
  the one nearest the midpoint of the fingers.
- **The old drawing stays under the new** until the new one covers it (`useUnder`, added on 26 December).

## 4. Each level in detail

### Level 1: region card

```
┌──────────────────────────────────────┐
│ ■ POET Bioprocessing – Jewell        │
│   Corn grain → ethanol               │
│   Capacity 90 MGY · 7 sources        │
│   ▸▸▸▸▸  Grain · Cook · Ferment · …  │
└──────────────────────────────────────┘
```

- Lines: name; feedstock and product; the capacity fact as its source writes it, with the source count; a strip of the
  pathway's main steps as small glyphs.
- Where a plant publishes two capacity figures of different footing (Panipat: a goal and a permit), the card shows the
  permit and says "permit".
- The card is the marker's own label grown larger, placed by the existing `placeTags`, so cards never overlap.
- One press on the card does what one more push does: opens the board.
- At this level the inspector panel stays closed. The card is the summary.

### Level 2: site board

```
 World › Iowa › Jewell                                   [Published] [Example model] [Layout]
┌────────────────────────────────────────────────────────────────────────────────────────────┐
│  PUBLISHED  what the documents say                                                         │
│  ┌────────┐   ┌──────────────┐   ┌─────────┐   ┌───────────────┐   ┌──────────┐            │
│  │ Corn   │ → │ Grind & cook │ → │ Ferment │ → │ Distil & dry  │ → │ Ethanol  │            │
│  │ grain  │   │              │   │         │   │               │   │ 90 MGY   │            │
│  │ 26M bu │   │ 1 source     │   │ 1 source│   │ 1 source      │   │ 2 figures│            │
│  └───┬────┘   └──────────────┘   └─────────┘   └───────────────┘   └──────────┘            │
│      ↑ Kernel fibre (possible second source)        ? 3 open questions                      │
│ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─  │
│  EXAMPLE MODEL  corn dry-grind, BioSTEAM library · a general model of no facility          │
│  [ 2 units ]    [ 9 units ]      [ 4 units ]   [ 11 units ]        [ model's own size ]     │
└────────────────────────────────────────────────────────────────────────────────────────────┘
 Jewell stands within 0.4 km of its published point.                     Wider: Iowa  Closer: Ferment
```

- **Published lane.** One block a pathway step, laid left to right in the order `sites.json` gives. A block carries its
  label, its one-line words, and the single most telling figure among its facts, written as the source writes it.
  Asides hang under the step they join or leave.
- **Model lane.** Under each published block, a chip counts the model units that do the same job. Model-only jobs
  (wastewater, boiler) stand at the right under "In the model, unpublished for this plant".
- **Marks.** Published things are drawn in ink with a solid edge. Modelled things are drawn in the violet the workspace
  already uses for a general model, with a dashed edge. Colour is doubled by the edge and by the lane's heading.
- **Open questions.** A `?` pin on the block each one concerns, with a count. Questions about the plant as a whole sit
  in the board's corner.
- **Behind the board.** The map stays at 12 % ink with the site's uncertainty ring, so the place is still in sight.
  The sentence about precision stands under the board.
- **Lens.** `Published` shows the top lane alone at full height. `Example model` jumps to level 4. `Layout` jumps to
  the layout lens of level 4.
- **Phone.** The lanes run top to bottom, one block a row, 44 px targets, the model chip to the right of each block.

### Level 3: one step

```
 World › Iowa › Jewell › Ferment
┌──────────────────────────────┬────────────────────────────────────────────┐
│  Ferment                     │  WHAT THE DOCUMENTS SAY                    │
│  Yeast turns the mash to     │  Dry-mill process          EPA, 2010       │
│  ethanol, carbon dioxide     │  "…"                       read 26 Dec     │
│  and solids.                 │                                            │
│                              │  OPEN                                      │
│  ◀ Grind & cook   Distil ▶   │  ? Whether Jewell cooks its mash as EPA's  │
│                              │    general definition has it…              │
│                              │                                            │
│                              │  IN THE EXAMPLE MODEL                      │
│                              │  4 units do this job: R301 R302 T301 …     │
│                              │  [ Open the model here ]                   │
└──────────────────────────────┴────────────────────────────────────────────┘
```

- Every fact the step names, each with its quote, publisher, date, footing and how it was checked.
- A quantity shows as written, with its SI conversion under it where the directory holds one.
- Differences between documents that touch these facts stand in their own group, both sides shown.
- Left and right arrows, and a sideways swipe, go to the neighbouring step at the same level.
- `Open the model here` and one more push both go to level 4 framed on this job's units.

### Level 4: example model, read-only

- The workspace's own sheet canvas, given a preview sheet. All lenses that read a record alone work: Process,
  Temperature, Flow, Duty, Cost.
- A band along the top, always in sight: "Example model: corn dry-grind from the BioSTEAM library, at the library's
  own values. A general model that describes no facility."
- A fit badge beside it, with one sentence of why (section 6).
- Actions that need a project (New scenario, Compare, Pin, Probe, Ask) are replaced by one button: `Open as my own study`.
  It runs the existing name-then-make flow and lands on the same plant, same unit, in a project.
- Pushing in on a unit enters the existing scale stage. Pushing out returns to the step or board it was opened from.

**Layout lens at level 4**

- A plan view on metric paper with a scale bar. Vessels and columns with a recorded diameter are circles at true size.
  Units whose record states no length are hatched tokens of one standard size, marked "size unstated".
- Areas are plots along one spine in process order. Inside a plot, units stand in rows.
- A standing note on the drawing: "Arranged by openFerment so sizes can be read. No plot plan of this plant is
  published." The drawing states no total area and no distance between units.
- Press a unit to read its sizes with their trace. Push in to enter its scale stage.

## 5. Movement, keys and addresses

| Input | Result |
|---|---|
| Wheel or pinch in, over a site | Next level in, anchored at the pointer |
| Wheel or pinch out | Next level out, into the seat |
| `+` / `-` | The same, round the selected thing |
| Enter on a focused marker, card, block or chip | Opens it |
| Escape, or the browser's Back | One level out |
| Left / Right at level 3 | Neighbouring step |
| `Wider:` and `Closer:` chips, bottom right | Name the next view each way; one press goes there |
| Breadcrumb at top left | Any level above, in one press |

Addresses, so a reload and a shared link both return to the same view:

```
#/site/jewell                      card or panel, as today
#/site/jewell/board                level 2
#/site/jewell/step/ferment         level 3
#/site/jewell/model                level 4
#/site/jewell/model?lens=layout    layout lens
#/site/jewell/model/unit/R301      level 5
```

Motion: 240 ms from seat to full glass, the hand taking over at any frame. With reduced motion asked for, views trade
in one frame.

## 6. Which model stands beside which plant

| Site | Library plant | Fit badge | Why, as the screen will say it |
|---|---|---|---|
| Jewell | `corn` | Same process family | A conventional dry-grind corn ethanol plant |
| Costa Pinto | `cornstover` | Same route, another feedstock | Dilute acid and enzymes on corn stover; Costa Pinto feeds bagasse |
| Panipat | `cornstover` | Analogue | Enzymatic cellulosic ethanol from a field residue; Panipat feeds rice straw and its pretreatment is unpublished |
| Sarina | `sugarcane` | Part of the model | The model starts at cane; Sarina starts at molasses, so its milling units match no published step |

Alignment between published steps and model units is computed, from two things:

1. Each pathway step gains one word from a short fixed list saying what job it does: `feed`, `prepare`, `pretreat`,
   `hydrolyse`, `ferment`, `separate`, `product`, `coproduct`, `supply`.
2. The service classifies each model unit into the same list from the unit's own class in the record
   (`sheet_symbols.py` already sorts units by kind).

A published step with no model unit says "The model has no such step". Model units with no published step are listed
as such. No arithmetic ever joins a published figure and a modelled one: no difference, no ratio, no shared axis.

## 7. Service work

**A model preview outside any project.** Today a sheet belongs to a run in a project, and the first screen must write
nothing before a name is given.

- New route, scope `none`: `GET /api/library/{plant}/preview?configuration=`.
- Answer: `{ status: "ready" | "building" | "unavailable", sheet, jobs, sizes, versions, builtAt, words }`.
  `sheet` is the existing `FlowsheetSheet`. `jobs` maps each unit to its job word. `sizes` is what `scale_sizes.py` reads.
- The first call starts one build in a worker at the library's own values and answers `building` with a rough wait.
  The result is kept as a file under the data directory, keyed by plant, configuration, the three package versions and
  the sheet code's version. Later calls read the file.
- The map asks for the previews of plants in view once it has been idle for two seconds, one build at a time, so the
  model is usually ready before a person reaches level 4.
- Second route for depth: `GET /api/library/{plant}/preview/scale?ref=`, the record-only half of the existing scales read.
- The preview is a cache of software output. It is no row, belongs to no project, and no run reads it.

Measured costs to plan round: a cold BioSTEAM import takes about 31 s and a plant build about 17 s in this container.
Three plants built one after another come to roughly 80 s once per install, then milliseconds.

## 8. Client work, by file

| File | Change |
|---|---|
| `src/atlas/sites/sites.json`, `types.ts` | `PathwayStep.does`; `open` entries gain an optional step; edition raised |
| `src/atlas/site/models.ts` (new) | Site to library plant, fit badge and its sentence |
| `src/atlas/site/SiteStage.tsx` (new) | Levels 2 and 3: lanes, blocks, pins, lens, chips, breadcrumb |
| `src/atlas/site/ladder.ts` (new) | Thresholds, hysteresis, which site opens, addresses |
| `src/atlas/site/ModelStage.tsx` (new) | Level 4: preview sheet in the workspace canvas, band, layout lens |
| `src/atlas/map/view.ts` | Reports the width and the site under the pointer; draws the faint map behind a board |
| `src/atlas/map/Mark.tsx`, `place.ts` | The card at level 1 |
| `src/atlas/Atlas.tsx` | Routes for the new addresses; the door (`next`, `onEnter`) set for sites |
| `src/workspace/` sheet canvas | Accepts a sheet handed in, with project actions switched off |
| `src/workspace/scale/` | Reads the preview's scale route when no project is open |
| `src/lib/api`, `types.gen.ts` | Regenerated |

`test_no_seed.py` already confines the site directory to `src/atlas`, which is where all of this lives.

## 9. Proof before each phase is called done

New cases in `check:atlas`, each on the production build against the real service:

| Case | Holds |
|---|---|
| `site-card` | Card appears and leaves at its two widths at all four sites; cards never overlap |
| `site-opens` | One wheel stream from the region opens the board, and the first frame of it is under 32 ms |
| `site-one-push` | A hard swipe with momentum crosses one level, at every boundary |
| `site-rest` | A hand resting at each boundary for 2 s sees one view, never two in turn |
| `site-anchor` | Ten cycles in and out leave the map camera within 0.5 px |
| `site-glass` | Ink on the glass stays at or above 60 % in every frame of every passage |
| `site-step` | Each of the 28 steps opens, and every figure on screen equals `asWritten` in the directory |
| `site-pins` | Each of the 16 open questions is reachable in two presses from the board |
| `site-model-wait` | A model still building says so with a wait, and the published lane stays usable |
| `site-model` | Level 4 opens for all four, band and fit badge in sight, no project action offered |
| `site-layout` | Circles match recorded diameters to 1 px at three scales; unstated sizes are hatched |
| `site-apart` | No element on any level sets a published figure and a modelled figure in one number, bar or axis |
| `site-keys` | Every level reached and left by keyboard alone, focus ring in sight throughout |
| `site-address` | Each address reloads to its own view; Back leaves one level at a time |
| `site-phone` | 390 px wide: lanes stack, all targets 44 px, pinch moves one level |
| `site-own` | `Open as my own study` asks a name once and lands on the same unit in a project |
| `site-offline` | With the service down, levels 1 to 3 work whole and level 4 says why it waits |

Service tests: the preview route (marker `sim`) for all three plants, its cache key, its refusal words, and that it
writes no row. Existing gates stay as they are: `pnpm verify`, `pnpm prove`, `check:flowsheet`.

Budgets: frame time 95th percentile at or under 20 ms on every passage; a cached preview in under 150 ms; the map
page's script grows by at most 40 kB compressed.

A recording of the whole descent at Jewell, and matched before and after frames, go with each phase.

## 10. Phases

| # | Phase | Contents | Size | Done when |
|---|---|---|---|---|
| 0 | Spike | Build `corn` and `sugarcane` through the sheet code; screenshot all three drawings; measure build times; confirm the canvas can take a handed-in sheet | Small | A written go or no-go for levels 4 and 5, with pictures |
| 1 | Card and board | Levels 1 and 2 with the published lane, thresholds, seat, addresses, keys, phone | Medium | `site-card` to `site-glass`, `site-keys`, `site-address`, `site-phone` pass |
| 2 | Step | Level 3, pins, neighbours, the `does` words and question links in the directory | Medium | `site-step`, `site-pins`, `site-offline` pass |
| 3 | Model | Preview route and cache, model lane, level 4 read-only, descent to trays, `Open as my own study` | Large | `site-model*`, `site-apart`, `site-own` and the service tests pass |
| 4 | Layout | Layout lens at true sizes | Medium | `site-layout` passes |
| 5 | Two plants at depth | Compare two boards lane over lane, aligned by job | Medium | A compare case at levels 2 and 3 passes |

Phase 1 alone delivers "zoom in and see the flowchart" for all four plants. Each phase ends pushed, with CI green.

## 11. Risks, and what answers each

| Risk | Answer |
|---|---|
| The sheet drawing was tuned on one plant; `corn` and `sugarcane` may draw badly | Phase 0 looks before anything is promised; phase 3 budgets layout repair |
| `corn` builds only with a compatibility change on these pins | The change is already in `library_plants.py` and stated in every run's basis; the band repeats it |
| A model beside a real plant reads as a claim about that plant | Separate lanes, separate marks, the standing band, the fit badge, and the no-arithmetic rule held by `site-apart` |
| An invented layout reads as a plot plan | The standing note, no totals, no distances, hatched tokens for unstated sizes |
| First model takes over a minute on a new install | Builds start while the person is still reading the map; the published levels never wait |
| The board hides the map and a person loses the place | Faint map and ring behind, breadcrumb, `Wider:` chip, Escape |
| Two sites close together at one zoom | Nearest-to-pointer rule; none of the four stand within 5,000 km of another |

## 12. Decisions taken, and the record they need

1. **Model previews live outside projects, as a cache.** New ADR-022, since ADR-005 puts every scientific row in a project
   and this is deliberately no row.
2. **The map shows a library model beside a reference site.** A note on ADR-021. Its rule stands unchanged: nothing from
   the site directory reaches a record or a run.
3. **The directory gains job words and question links.** Editorial tags on what is already there; no new fact, edition raised.
4. **No satellite imagery and no OpenStreetMap outlines.** The app stays offline with no new licence.
5. **The fit badges and their sentences are software's own judgement**, kept in `src/atlas/site/models.ts` and said as such.

None of these touches a stop condition in `CLAUDE.md`.

## 13. Out of this plan

Real plot plans, imagery, a fifth site, a verified model of any of the four, site facts feeding a run, and any change
to Postdoc.

## 14. How it came out

Built on `claude/site-zoom`, 27 December 2026. All six phases are in.

**Phase 0, the go or no-go: go.** All three plants build through the sheet code and draw. On a fresh service `corn` was
ready 34 s after it was first asked for, with the simulator's own start in that time, and `sugarcane` and `cornstover` took
about a second each. In a second trial all three stood 22 s after the first request. A kept preview answers in 26 to 40 ms and
is 400 to 580 kB.

| Budget | Set | Measured |
|---|---|---|
| Frame time, 95th percentile, map to board | 20 ms | 17 ms (longest frame 33 ms) |
| A kept preview | 150 ms | 26 to 40 ms |
| Script and style added, compressed | 40 kB | 28 kB: 15 in the page's script, 3 in its style, 10 in the model's own part |
| Ink on the glass in a passage | 60 % of the emptier view | 94 % at the least, over six passages |

The longest frame, 33 ms, is one over the 32 ms asked for the board's first frame.

**Where it departs from this plan**

- The model matches stand in the directory, one `model` for each site. The plan put them in `src/atlas/site/models.ts`, and
  `test_no_seed.py` holds that no file beside the directory names a site.
- The map's camera holds still under a closer view, so one push out returns exactly the view a person left. The plan let it
  follow. `site-anchor` reads ten cycles at 0 px.
- `#/site/<id>/ground` was added: the ground close to a plant, with no board over it.
- The model's address also carries `?job=` and `?area=`, so a model opened from a step comes up lit and Back returns to
  the step.
- A step, the board's own model lane and the model each say "The model has no such step" where that is so. For the two
  cellulosic plants the badge is the plan's; each says which feedstock the model was built on.
- Most units of the three models state no diameter, so most tokens of a layout are hatched. The layout says so in its key.
  It is the weakest of the views for that reason: of 71 units at Jewell, two are drawn to a recorded size and one to a size its record leaves in doubt.

**What no script can say.** Every gesture above was made by a script in Chromium, trackpad flicks and two-finger pinches
among them. No trackpad, phone or tablet has been in a hand, and nobody but its maker has been watched using it.
