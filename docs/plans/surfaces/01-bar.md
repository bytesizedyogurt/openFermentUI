# The bar

One bar stands over every screen and never moves. It answers three questions from the same spot each time: where can I go,
which project is open, and what am I looking at.

![The bar on seven screens](bar.png)

The count beside Guild is an example.

## What a person sees

Left to right, 56 px high:

| Zone | What it holds | Width at 1,440 px |
| --- | --- | --- |
| Mark | The flask and “openFerment”. Under 1,320 px the flask alone | 150 |
| Places | Continuum, Directory, Guild, Settings. Always these four, in this order. Under 1,180 px each shows its icon, with its name in the tooltip | 430 |
| Project | The open project’s name, which opens its flowsheet, and a button that switches project | up to 200 |
| Path | Where a person stands inside that place. Each earlier step is a way back | what remains |
| Jobs | Drawn while there is something to say, as today. It stands left of Find, so Find keeps its place | 100 |
| Find | One field, at the far right. Under 1,320 px it is 230 px wide | 300 |

### Places

| Place | Icon | Opens | Lit on | Keys |
| --- | --- | --- | --- | --- |
| Continuum | `CircleDot` | Where the person last stood between the world and a unit; with nothing to return to, the open project’s flowsheet; with no project, the world map | The map, its pages, the flowsheet | G then C |
| Directory | `LayoutGrid` | `/directory` | The Directory and every tool | G then D |
| Guild | `Users` | `/guild` | Every page whose card is Guild, lessons included | G then G |
| Settings | `Settings` | `/settings` | `/settings/…` | G then S |

- **Continuum** is one scale: the world, a plant, a step or an area, a unit, the inside of a unit. The map and the
  flowsheet are its two halves, and Wider and Closer already join them. Its tooltip: “World map to unit, in one view (G then C)”.
- **Guild** carries a quiet count: the extracted values waiting for review in the open project. It is hidden at zero. Its
  accessible name is “Guild, 12 values waiting for review”.
- A lit place has the lime text and underline that the bar has now, and `aria-current="page"`.

### Project

- The name is a link to the flowsheet, `data-testid="go-project"`. Tooltip: “Flowsheet of Ethanol (G then H)”. A long name
  is cut at 180 px and the tooltip holds all of it.
- The button beside it (`ChevronsUpDown`, accessible name “Switch project”) opens a list: each project, a tick on the open
  one, and “All projects” last, which opens `/intake/projects`. Choosing one opens it on the same screen
  (`projectAddress`), or on its flowsheet from the map.
- With no project open the zone reads “Open a project” and opens the same list. With no project on the service it is a link to
  `/intake/projects`, “Create a project”.
- While the list of projects loads, nothing is drawn. When it could not be read, the name is the project’s id, as now.

### Path

| Where | Path |
| --- | --- |
| World map | World |
| A plant on the map | World › POET Jewell |
| A step, a model, a unit of that plant | World › POET Jewell › Fermentation |
| Goods, a country | World › Goods |
| Two plants compared | World › Jewell and Sarina |
| Flowsheet | World › Plant |
| An area, a loop, a unit, a stream | World › Plant › Area 400 › D402 |
| A tool | Proforma |
| A thing in a tool | Runbooks › Depositions › the reading’s name |
| A thing in Guild | Skills › the skill’s name |
| The Directory, Settings, a Guild list | none |

- The last step is where the person stands: plain text with `aria-current="location"`.
- On a tool’s own list the tool’s name is the only step. The tabs on the page name the view.
- A tag such as D402 is set in the number face, as on the drawing.
- Where the room runs out, the steps between the first and the last fold into one “…” button that lists them. “World” and the
  last step always show.
- The browser tab reads the same: thing, tool, project, openFerment. The project is the one the address names, so the map’s tab
  carries none.

## Problems this removes

| Today | After |
| --- | --- |
| The bar is built twice, in `Shell.tsx` and in `Atlas.tsx`, with different contents. Find jumps about 700 px between the map and a tool | One bar in `App.tsx` that stays mounted |
| A running job pushes Find to the left | Jobs opens to the left of Find |
| A tool page lights “Directory” and names neither the tool nor the record | The path names both |
| The project’s name opens its flowsheet, and nothing in the bar switches project | A switch button beside the name |
| Settings is at the foot of the Directory. Guild is in no menu | Both are places |
| `/` pressed at the bench opens Find out of sight, and it appears over the next screen | Keys rest at the bench (B-5) |
| Eyebrows and “Back to …” buttons repeat what a path says | Removed (B-4) |

## Cards

### B-1 Draw one bar over the map and the tools

- **After:** D-1
- **Files:** `src/App.tsx`, `src/components/Shell.tsx`, `src/atlas/Atlas.tsx`, `src/atlas/AtlasScreen.tsx`, `src/atlas/pages/Find.tsx`,
  `src/workspace/scale/passage.ts`; new `src/find/state.ts`; test ids in `scripts/smoke.ts`, `scripts/walk.ts`, `scripts/check-flowsheet.ts`, `scripts/atlas-cases/study.ts`

The contents stay as they are in this card. Only the place where the bar is built changes.

**Steps.**

1. Add `src/find/state.ts`: a zustand store `useFind` with `query: string` and `open: boolean`, and a module variable with
   `pickPlant(id)` and `setPicker(f | null)`. Without a picker `pickPlant` goes to `at.site(id)`.
2. In `Atlas.tsx`, read `query` and `open` from `useFind` where `query` and `finding` are state now. Clear `family` in an
   effect when `query` becomes non-empty. Register `picker.current` through `setPicker` while the map is up. Remove
   `FrameBar` and `Find` from `Atlas`. Clear `query` and close the panel when `Atlas` unmounts, so words typed on the map are
   gone on the next visit.
3. In `App.tsx`, return one column: the bar, then a box `relative flex-1 min-h-0` that holds the shell and, over it,
   `<div className="absolute inset-0 z-[30] bg-surface-0">` with the map. The bar has `z-[40]` already, so its panels open over
   the map. It stays outside the element that gets `inert`. The bench still returns early, with no bar.
4. Give the bar its contents from the address: on the map, the map’s `Find`; on the flowsheet, `Path` and the Find button;
   elsewhere the Find button. `FrameBar`’s `on` comes from the same test. Delete `WorkspaceHeader`.
5. `AtlasScreen` passes `project.open` to the bar today. Keep the last flowsheet address in `App` (`stood.current`) and
   move the function `sheet()` of `AtlasScreen.tsx` to `src/workspace/scale/passage.ts` as `backToSheet(project, left)`.
   Both use it.
6. In the scripts, `getByTestId('atlas').getByTestId('go-project')` becomes `getByTestId('go-project')`.
7. `SetLocation` stays a full-window dialog with its own head.

**Done when.** `document.querySelectorAll('.of-frame-bar').length` is 1 on the map, a plant, the flowsheet, a tool and the
Directory, and the element is the same object before and after going from the flowsheet to the map and back (hold it in
`window.__bar` and compare). `pnpm typecheck`, `pnpm check:state`, `pnpm build && pnpm smoke`, `pnpm check:atlas` and
`pnpm check:flowsheet` pass.

### B-2 Put the four places in the bar

- **After:** B-1
- **Files:** `src/components/FrameBar.tsx`, `src/components/Shell.tsx`, `src/atlas/Atlas.tsx`, `src/App.tsx`, `src/data/shortcuts.ts`,
  `src/atlas/pages/words.ts`; new `src/components/places.ts`; the scripts of step 9

**Steps.**

1. Write `places.ts`:

   ```ts
   export type PlaceId = 'continuum' | 'directory' | 'guild' | 'settings';
   /** The place of the bar an address is under. */
   export function placeAt(r: Route): PlaceId {
     const [a] = r.segments;
     if (atlasOf(r) || (r.project && (!a || a === 'sheet'))) return 'continuum';
     if (a === 'settings') return 'settings';
     return cardOf(r.path)?.to === '/guild' ? 'guild' : 'directory';
   }
   /** Keeps the last address between the world and a unit. A flowsheet is kept as its project’s address. */
   export function stoodAt(r: Route): void
   /** Where Continuum opens: the kept address, unless it is another project’s; then the open project; then the world. */
   export function continuumAt(project: string | null): string
   ```

   Keep the address in a module variable. A reload starts at the open project, as the application does now. `App` calls
   `stoodAt` once the address has opened. While another project is opening, or when the service holds no such project
   (`opening.elsewhere`, `opening.unheld`), it calls nothing and no place is lit.
2. In `FrameBar`, draw the four places as links with the class `of-home` and the test ids `go-continuum`, `go-directory`,
   `go-guild`, `go-settings`. Each `title` names the place and its keys.
3. Count the waiting values once: `records.filter((r) => r.status === 'unverified').length`, the expression `Directory.tsx`
   uses now. Export it as `useWaiting()` from `places.ts` and use it in both.
4. Add `to?: string` to `Step` in `Shell.tsx`. On the map and the flowsheet the path begins with “World”, a link to `#/` with
   `data-testid="go-map"`. On the flowsheet “Plant” follows, also before a first run exists. When the steps fold, “World”
   stays.
5. In `App.tsx`, the chord table gains `c`, `g` and `s`. `m` stays the world map and `h` the flowsheet.
6. Delete `leftAt` and `mapLeft`; `stoodAt` does their work. “World” always opens the whole world.
7. In `shortcuts.ts`, list “G then C Continuum”, “G then M World map”, “G then H Flowsheet of the open project”,
   “G then D Directory”, “G then G Guild”, “G then S Settings”. Rename the group “Continuum: wider and closer views” to
   “Wider and closer views”.
8. Under 1,320 px the word “openFerment” is hidden (`max-[1319px]:hidden`). Under 1,180 px the names of the places are
   `max-[1179px]:sr-only`: a screen reader still reads them, and the tooltip shows them.
9. In `scripts/walk.ts`, `smoke.ts` and `atlas-cases/study.ts`, `go-map` is pressed from the flowsheet and still works. In
   `atlas-cases/pages.ts` the press of `go-map` from the Directory becomes `go-continuum`, which returns to the plant.

**Done when.** A check in `check-state.ts` gives `placeAt` for `/`, `/site/x`, `/p/a`, `/p/a/sheet/r`, `/p/a/map`,
`/directory`, `/p/a/proforma`, `/p/a/guild/matrix`, `/p/a/primer/l1`, `/settings/about`, and `continuumAt` after a plant, after
a flowsheet, and after a change of project. From a plant, Directory then Continuum returns to the same plant. At 1,440,
1,280, 1,100 and 1,024 px, on the flowsheet with a unit selected, `scrollWidth <= clientWidth` on the bar and its last step
is readable in full. `pnpm build && pnpm smoke`, `pnpm check:atlas` and
`pnpm check:flowsheet` pass.

### B-3 Give the open project a fixed place and a switch

- **After:** B-2
- **Files:** `src/components/FrameBar.tsx`; new `src/components/ProjectSwitch.tsx`; `src/components/Shell.tsx`

**Steps.**

1. Draw a hairline, the project zone, a second hairline when the path has a step, then the path.
2. `ProjectSwitch` is a `Popover` (280 px, `openOnHover={false}`, label “Switch project”) with the projects as links
   (`projectAddress(id)`), a `Check` on the open one with `aria-current="true"`, a scroll at 50 % of the window height, and
   “All projects” under a hairline.
3. On the project’s own map (`/p/<id>/map`) a plain press of the name calls `backToSheet`, as it does now. Elsewhere it is a
   plain link.
4. Write the states “Open a project” and “Create a project” from the section above.
5. The smoke reads the text of `go-project` and compares it with the project’s name. Keep the icon and the button outside
   that element’s text.

6. Opening a project from the Directory or from the map opens its flowsheet, because those two addresses belong to no project
   (`projectAddress`). From a tool the same tool opens in the other project.

**Done when.** The left edge of `go-project` is at the same x on the map, the flowsheet, a tool, Guild and Settings
(a check in `smoke.ts` reads `boundingBox().x` on five screens). Switching from `/p/a/biorepo` opens `/p/b/biorepo`.
`pnpm typecheck`, `pnpm check:state`, `pnpm build && pnpm smoke` pass.

### B-4 Name the tool and the record in the path

- **After:** B-3
- **Files:** new `src/find/things.ts`, `src/components/Path.tsx` (from `Shell.tsx`), `src/atlas/pages/steps.ts`; `src/App.tsx`,
  `src/atlas/Atlas.tsx`, `src/atlas/pages/useWorld.ts`, `scripts/check-state.ts`

**Steps.**

1. `things.ts` is the one list of a project’s records that have a page. Find uses it too (F-2).

   ```ts
   export interface Thing { key: string; kind: string; name: string; to: string; also: string[] }
   export function thingsOf(s: StoreState, runs: EngineRun[] | null): Thing[]
   /** The record a path opens: the one with the longest address that holds it. A record whose address is a view’s own, such as a
    *  product, opens the view and is left out. */
   export function thingAt(path: string, things: Thing[]): Thing | undefined
   ```

   | Kind | From | Name | Address |
   | --- | --- | --- | --- |
   | paper | `papers` | `title`, or the id | `/biorepo/paper/<id>` |
   | strain | `strains` | `strainWords(s)` | `/geneos/hosts/<id>` |
   | product | `products` | its name | `/catalogues/products` |
   | scenario | `scenarios` | `name` | `/proforma/scenario/<id>` |
   | run | `useSheet.runs` | `titleOfRun(r)` | `/proforma/runs/<id>` |
   | runbook | `runbooks` | `title` | `/runbooks/<id>` |
   | deposition | `depositions` | the words `Depositions.tsx` lists it by | `/runbooks/depositions/<id>` |
   | protocol | `protocols` | `title` | `/runbooks/protocols/<id>` |
   | train | `trainsMade` | the train’s name | `/pureos/build/<id>` |
   | lesson | `lessons` | `title` | `/primer/<id>` |
   | skill | `skills` | its name | `/guild/skills/<id>` |
   | conversation | `liveConversations` | the title the Postdoc list shows | `/postdoc/<id>` |

2. Move `Path`, `stepsOf` and the `Step` type from `Shell.tsx` to `Path.tsx`. A step has `label`, `title?`, `tag?`, and one
   of `to`, `go` or `menu`. Keep the folding.
3. `stepsFor(route, state)` returns the path: `mapSteps` on the map; World, Plant and `stepsOf` on the flowsheet; elsewhere
   the card (`cardOf`), the view when a record is open in it and the view has an address of its own, then the record. A
   record that is still loading or unknown shows its id in the number face. Under Guild the card is left out.
4. `steps.ts` in `src/atlas/pages/` writes `mapSteps(route: AtlasRoute)`, because only the map reads plants. A plant is
   `siteOf(id)?.name`, a step the name on its board, a view the word on its segment, a model “Example model”, a unit its tag.
5. `document.title` joins the record, the tool or the plant, the name of the project the address names, and “openFerment” with
   “ · ”. Remove the effects that set it in `Atlas.tsx` and in `src/atlas/pages/useWorld.ts`.

**Done when.** `check-state.ts` holds `stepsFor` against a small made-up state for one address of each row in the “Path”
table. The row “Skills › the skill’s name” joins with G-10, which adds the view Skills. `atlas-cases/pages.ts` still reads “Directory · openFerment” as the title. `pnpm build && pnpm smoke`,
`pnpm check:atlas` and `pnpm check:flowsheet` pass.

### B-5 Remove what the path repeats, and rest the keys at the bench

- **After:** B-4
- **Files:** the screens with `eyebrow=` (`git grep -n "eyebrow=" src`), `src/workspace/Chrome.tsx`, `src/App.tsx`

**Steps.**

1. Remove an `eyebrow` that names the tool: Intake, BioRepo, Runbooks, Depositions, Primer, Guild, Settings, “geneOS · Strains”,
   Scenario. Keep one that says something else: a protocol’s id with its version. Delete `eyebrow` from `PageHeader` only if
   no use is left.
2. Remove the “Back to …” buttons at the head of a page that the path now offers: the strain’s, the runbook’s. Keep the
   ones inside a message about a missing record (“Protocol not found”), and every button at the bench.
3. In `Chrome.tsx`, remove the “Whole plant” button (`whole-plant`). The path’s “Plant” step takes over its action: whole plant,
   with the area just left selected, framed to fit.
4. In `App.tsx`, the key handler returns at once while the bench is up. Use the condition that draws the bench,
   `!atlas && (inDeposition || inBenchCheck)`, and add it to the effect’s dependencies. Today `/` there sets `paletteOpen`, which
   shows on the next screen, and G then D leaves a step half read.

**Done when.** `git grep -n 'eyebrow="' src` lists only the kept uses. In a browser at a bench address, `/` and G then D change
nothing, and the next screen opens with no panel over it. `pnpm typecheck`, `pnpm check:state`, `pnpm build && pnpm smoke`,
`pnpm check:flowsheet` pass.

### B-6 Record the bar, the Directory and Find in the decisions

- **After:** B-5, D-3, F-5
- **Files:** `docs/DECISIONS.md`, `docs/PROGRESS.md`, `CLAUDE.md` if a path in it changed

**Steps.** Rewrite ADR-025 and the last paragraph of ADR-026 to say what is so:

- the bar holds Continuum, Directory, Guild and Settings, the open project, the path, Jobs and one Find field;
- Continuum is the visible name of the scale from the world map to the inside of a unit;
- the Directory lists every tool, view and planned surface on one page; a planned surface is a row with a dashed ring and
  the word “Planned”, there and in Find;
- a screen states what it shows. Missing features are named in the Directory alone;
- look again when the Directory needs a second screen at 1,440 by 900.

**Done when.** `cd core && uv run --all-extras pytest tests/test_guidance.py -q` passes.
