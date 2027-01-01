# Find

One field in the bar finds anything the application holds, shows its value, and goes there. ⌘K or `/` puts the cursor in it
from every screen. A person gets an answer from the list itself: a price, a flow, a cost, with its unit.

![Find on the flowsheet, with values](find-price.png)
![Find on the map](find-world.png)
![A unit and its costs](find-unit.png)
![The field before typing](find-empty.png)

## What it finds

| Group on screen | Rows | Quiet words | Value at the right | Opens |
| --- | --- | --- | --- | --- |
| Results of this run | The 18 or so results of the open run | | The value with its unit | The value’s trace |
| On the flowsheet | Units, streams, areas, utility loops | Area, or “T703 → outside” | A stream’s mass flow, a loop’s load | The thing, selected and framed |
| Values of D402 | The named values of the unit typed: reflux, height, each installed cost | Cost, design input, result, utility | The value with its unit | The value’s trace |
| Glucose in the plant | Streams that carry the substance typed, the largest flow first | “M301 → R302” | The substance’s mass flow | The stream |
| Runs | Runs of the project | Plant and day | The run’s price | The run on the flowsheet |
| On the map | Plants, goods, countries | Place and feedstock | | The plant, or its page |
| Tools and views | Every card and view of the Directory | The card, or the one line | A count that asks for action | The screen |
| Papers and records | Papers, extracted values, strains, products | “Paper, 2019” | An extracted value with its unit | The page |
| Bench | Runbooks, protocols, depositions | Status | | The page |
| People and lessons | Skills, lessons | | | The page |
| Projects | Projects | “open now” on the open one | | The project’s flowsheet |
| Conversations | Conversations with Postdoc | Day | | The conversation |
| Commands | What can be done on this screen, and the settings that are one press | | The key | It happens |
| Planned | Planned surfaces | The card | “Planned” | Its row in the Directory |
| Search and ask | Search the papers for “…”, Ask Postdoc “…” | | | The search page, or the question box |

When a word matches values of several units, the heading reads “Values” and each row starts with its unit’s tag.

On a plant with 68 units the flowsheet holds 671 unit values and 18 results. Today Find reaches none of them.

## How it behaves

**The field.** It stands at the far right of the bar, 300 px wide, on every screen. Placeholder “Find or ask”, or “Find” with no
project open. The key hint “⌘K” stands at its right until something is typed; then a clear button takes its place.

**The panel.** It drops under the field, 580 px wide, its right edge on the field’s. The page behind keeps its light, so a
person sees what a row points at. It is at most 70 % of the window high and scrolls; “Search the papers for …” and “Ask Postdoc …”
stay in view at its foot, under a hairline. It closes on a choice, on Escape, and on a press outside. Words typed stay after a
press outside and go when the address changes.

**Keys.** ↓ and ↑ move, Enter opens, ⌘Enter opens a row’s address in a new tab. Escape clears the words, and pressed again
gives the focus back. Tab leaves the field.

**What Enter does.** It opens the lit row. The first row is lit when something is typed and a name matched it. Nothing is lit
before typing, and nothing is lit under “Close names”, so Enter never acts on a guess.

**Groups.** Each shows four rows, then one row “12 more runs” that opens the rest in place. Nothing is cut in silence. The
group with the best row stands first; Planned stands last, above the foot. When the words read as a question, “Ask Postdoc” is
the lit row.

**Preview.** On the flowsheet the lit row’s unit, stream or area is marked on the drawing with the frame that `pointed`
draws today. On the map the other plants dim while the words match a plant.

**Before typing.** “Recent” lists the last four things opened from Find in this project. “Commands on this flowsheet” (“on
this map”, “in Proforma”) lists up to six commands with their keys.

**Asking.** “Ask Postdoc” puts the words in the question box: beside the flowsheet in the side panel, elsewhere on Postdoc’s page
(`/postdoc?draft=…`). The person reads the question and sends it. Today the row opens `/postdoc?q=…`, which sends at once and
spends from the daily budget.

**Empty, loading, failed.**

| State | Words |
| --- | --- |
| Nothing matches by word, something is close | Group “Close names” |
| Nothing matches at all | “Nothing here is called ‘zebra’.” and the group “Search and ask” |
| The flowsheet is loading | Group “On the flowsheet” with the row “Reading the flowsheet” |
| The flowsheet could not be read | “The flowsheet could not be read.” in that group |
| Goods and countries are loading | The plants show; the rest joins as it arrives |
| The service does not answer | What the browser holds still shows. The notice over the page says the service is away |

**Under a dialog.** While a dialog is open, ⌘K and `/` do nothing. A person finishes the dialog or closes it first.

## How words match

These rules were run over the registry, the plants, goods and countries of the map, and one real run with its units, streams,
results and values: 1,221 rows and 89 typed words. The first row of every word was read and is the one the word asks for. A word
took about 4 ms.

**Words.**

1. Words are compared with accents, capitals and punctuation removed (`plain`). A plural counts as its singular: a word of four
   letters or more that ends in “s” loses it, except after s, u or i.
2. These spellings count as one word: fermenter, fermentor, bioreactor; titre, titer; litre, liter; fibre, fiber; sulphuric, sulfuric.
3. show, open, the, a, of, in, for, to, on, my, me, find and go are left out while other words remain.
4. Every remaining word must begin a word of the row: its tag, its name, its other names or its description.

**Score.** For each typed word, take the best place it matches; the score is the mean over the words, plus the additions.

| Place | Whole word | Beginning of a word |
| --- | --- | --- |
| Tag: a unit’s, such as D402 or BT, and a stream’s that holds a digit, such as s22 | 100 | 50 |
| Name | 60 | 50 |
| Other name | 40 | 32 |
| Description | 15 | 10 |

Of the first three additions, the largest that holds counts.

| Addition | Points |
| --- | --- |
| The typed words are the whole tag or the whole name | 100 |
| The typed words are the whole of one other name | 80 |
| The name begins with the typed words | 20 |
| The row belongs to the open screen | 10 |
| The row is in “Recent” | 8 |

**Special rows.**

5. A stream named by its maker, such as `boiler_makeup_water`, has no tag. Its name counts as a name.
6. A whole tag typed with more words gives the unit 100, and its values are matched on the other words alone. “D402 cost” lists the
   unit, then its costs. “D402 reflux” lists its reflux first.
7. A unit’s value shows when a typed word is its unit’s tag, or matches the value’s own name. “Cost” alone finds results and tools
   and leaves out the 250 costs of the units.
8. A substance row appears when the typed words are the substance’s whole name (`LacticAcid` is read as “lactic acid”). It counts
   as a whole name.
9. Plants come from the map’s own search (`find` in `src/atlas/sites/`), which reads “the Iowa corn plant”. Its rows skip rule 4. A
   plant counts 160 when its whole name is typed, 75 when a word of its name is typed, and 45 for its place, feedstock or product;
   the open screen adds its 10.
10. A command shows only on the screens where it works.

**Order.** Equal scores keep the order of the table “What it finds”, then the order of the record. A row that scores 25 or less is
left out when another row scores above 30; a unit’s values are exempt.

**Close names.** Only when no row matches, names within one slip (five letters or more) or two slips (eight or more) show as
“Close names”. A slip is a letter added, left out, changed or swapped with its neighbour. The present second look, which accepts
any name holding the typed letters in order, goes.

**Other names of results.** A short form is an other name of the row it means, so it matches in full.

| Result | Other names |
| --- | --- |
| `price.solvedPrice` | mesp, msp, price, minimum selling price, and both with the product’s name: “minimum ethanol selling price”, “ethanol price” |
| `price.TCI` | capex, capital cost, tci |
| `price.FCI` | fci |
| `price.VOC` | opex, operating cost, variable cost |
| `price.FOC` | fixed cost |
| `price.IRR`, `price.NPV` | irr, npv |
| `price.sales` | revenue |
| the yield on dry feedstock | yield |

## Cards

### F-1 Write the matching rules

- **After:** D-1
- **Files:** new `src/lib/plain.ts`, `src/find/match.ts`, `src/find/words.ts`; `src/atlas/sites/index.ts`, `src/atlas/SetLocation.tsx`,
  `src/atlas/pages/Find.tsx`, `scripts/check-state.ts`

**Steps.**

1. Move `plain` from `src/atlas/sites/index.ts` to `src/lib/plain.ts` and import it there, in `src/atlas/SetLocation.tsx` and in
   `src/atlas/pages/Find.tsx`.
2. `words.ts` holds the lists of rules 2 and 3, `SAME: string[][]` and `FILLER: Set<string>`, and the other names of results.
3. `match.ts` is pure and imports nothing of the store:

   ```ts
   export interface Row {
     key: string;
     group: Group;
     label: string;
     tag?: string;
     also?: string[];
     /** Quiet words after the name; matched at the weight of a description. */
     says?: string;
     /** The tag of the unit a value belongs to (rules 6 and 7). */
     of?: string;
     /** A score from a search of its own, which replaces the word test (rule 9). */
     score?: number;
     /** What the row is, drawn as `data-kind`. */
     kind?: string;
     value?: string;
     keys?: string;
     /** An address makes the row a link. */
     to?: string;
     run?: () => void;
     /** What the drawing marks while the row is lit. */
     mark?: string[];
     /** Belongs to the screen that is open. */
     here?: boolean;
   }
   export interface Found { group: Group; head: string; rows: Row[]; more: number }
   export function match(typed: string, rows: Row[], recent: string[]): { found: Found[]; close: boolean }
   export const asksSomething = (typed: string): boolean
   ```

   `match` returns every row in order and `more` as the count past four. `asksSomething` is true when the words end with “?”, or
   have three or more words and begin with what, why, how, which, when, where, who, is, are, does, do, can, should or compare.
4. Compute each row’s word lists once per list of rows, in a `WeakMap`, so a key press matches about 1,500 rows in under 10 ms.

**Done when.** `check-state.ts` holds one check per rule above on made-up rows, among them: “fermentor” finds “fermenter”; “lesson”
against “CSL storage tank” finds nothing; “orange” against “Ammonia storage” finds nothing; “oranges” finds “orange”; “fementer”
gives a close name; “U101 cost” gives the unit U101, then its costs, and no other unit’s; a whole tag comes before a longer name
that holds it; a whole other name of a tool comes before a stream whose name begins with the word.

### F-2 List everything that can be found

- **After:** F-1, B-4
- **Files:** new `src/find/rows.ts`, `src/find/commands.ts`, `src/atlas/pages/found.ts`; `scripts/check-state.ts`

**Steps.**

1. `rows.ts` exports one pure function per source and `rowsOf(state)`, which joins them. Move the code that reads the
   sheet and the store from `CommandPalette.tsx` and keep its aliases (cooler and heater by the sign of a duty, older names of tools).
   - Registry: each `TOOLS` and `VIEWS` entry, `to` from `linkTo`; each `HELD` entry in the group Planned. Review queue and
     Results to recheck show the counts the Directory shows.
   - Records: `thingsOf` (B-4), by kind; extracted values that are accepted, with `showValue`.
   - Projects, from the store, `to: '#/p/<id>'`.
   - Flowsheet: units (`tag: u.id`, label `u.type`), streams, areas, loops. A stream whose key has a digit has it as its tag; any
     other stream has its name alone. Results: `sheet.results`, each with `also` from `words.ts`. Unit values: `u.values`, with
     `of: u.id`, the unit’s type in `also` and the group word in `says`.
   - Substances: when the typed words are the `id` of a `sheet.components` entry, the streams that hold it. A stream’s
     `composition` has one row per phase, and each `massFraction` is a fraction of the whole stream, so the flow is the stream’s
     mass flow times the sum over the phases. Largest first, four shown. Where `massFraction` is null the row shows no flow and
     stands last. A stream with no composition is left out.
   - A value reads through `showValue` and `words` in `src/workspace/format.ts`. A value that is missing has no row.
2. `commands.ts` holds the commands of today’s palette with `on: 'flowsheet' | 'map' | 'anywhere' | <card address>` and a `keys`
   column. Keys are the ones in `src/data/shortcuts.ts`. Leave out a command whose screen the registry lists: once
   `06-flowsheet.md` adds Stream table, Equipment list and Run history as views, their commands go and the view’s row shows
   the key. New rows, all `anywhere`: “Switch project” (opens the switch in the bar; other words: change project), “Dark appearance” and “Light appearance” (the one
   that applies; other words: dark mode, night, theme), “Directory” and “Settings”, “Your name and data” and “About”. “Compare with
   another run”, on the flowsheet, also answers to “compare runs”.
3. `found.ts`, in the map’s own folder because only the map reads plants, exports `mapRows(typed)`: `find(typed)` from the
   plants, then goods and countries through `named()`. A plant’s `run` is `pickPlant(id)`, so a plant chosen while comparing
   becomes the second one. Goods and countries have addresses. Each row has `score` by rule 9 and
   the `kind` “plant”, “good” or “country”.
4. `rowsOf` calls `useSheet.getState().enter(project)` once when the field is first focused and the open project’s
   flowsheet is not loaded. Today a reload on a tool page leaves Find with no unit, stream or run.
5. `commands.ts` holds `'/settings/corpus'` as `CommandPalette.tsx` does. Add it to the list of files in the check “one dialog asks
   for a name” in `check-state.ts`.

**Done when.** `check-state.ts` builds rows from the fixture sheet it already has, with a result, a unit cost, a component and a
composition of two phases added as made-up values. It finds a unit by tag, the result by a short form, the cost by its unit’s tag,
the stream by substance with its flow worked by hand, and a planned surface.
`core/.venv/bin/python -m pytest core/tests/test_no_seed.py -q` passes.

### F-3 Put the field in the bar and remove the two older ones

- **After:** F-2, B-3
- **Files:** new `src/components/Find.tsx`; `src/components/FrameBar.tsx`, `src/components/ui.tsx`, `src/App.tsx`,
  `src/screens/SheetScreen.tsx`, `src/workspace/scale/ScaleStage.tsx`, `src/store.ts`, `src/styles.css`, `src/atlas/atlas.css`;
  deleted: `src/components/CommandPalette.tsx`, `src/atlas/pages/Find.tsx`; the scripts of step 8

**Steps.**

1. Build the field as the map’s `Find` is built now: an `input` with `role="combobox"`, `aria-controls`,
   `aria-activedescendant`, `data-testid="find"`. The panel is a `listbox` with a `group` per heading, each row an `option`
   with `data-testid="find-row"` and `data-group`. A row with an address is an `<a>`, so ⌘ with a press opens a tab. Enter sets
   `window.location.hash` to that address; `navigate` would put the open project into the map’s address.
2. Move `.at-find`, `.at-field`, `.at-clear`, `.at-results` from `atlas.css` to `styles.css` as `.of-find…`. Rows are 32 px high. The
   value stands at the right in the number face, a key in `.kbd`, “Planned” in the quiet colour after a dashed ring.
3. Replace `ui.paletteOpen` with `useFind.open` in `src/components/ui.tsx`, `src/screens/SheetScreen.tsx`,
   `src/workspace/scale/ScaleStage.tsx`, `src/store.ts` and `src/App.tsx`. ⌘K and `/` focus `[data-testid=find]` on every screen
   with a bar, and do nothing while an element with `aria-modal="true"` is on the page. In `ui.tsx`, delete the early return in
   `useDialogKeys` for a palette drawn over a dialog.
4. Keep the palette’s rule for the focus: a choice on the drawing gives the focus to the drawing; otherwise it goes back
   to where it was, or to the page that opened.
5. Escape inside the field stops there, so the map and the flowsheet keep what they have open.
6. Say the count to a screen reader: a `role="status"` line, “12 matches”.
7. “Ask Postdoc” puts the words in the question box. On the flowsheet it opens the side panel with them, as the command does now.
   Elsewhere it opens `/postdoc?draft=…`, which fills the box on Postdoc’s page and sends nothing.
8. Scripts.
   - `atlas-find` becomes `find`; `find-result` and `find-page` become `find-row` with `data-kind`.
   - In `atlas-cases/pages.ts` and `atlas-cases/world.ts`, the cases that read the order of rows follow the new order, and the case
     for “zebra” reads the new words.
   - In `check-flowsheet.ts`, the helper `find()` and the cases at Control+k wait for `find-row`. The scene “Find over the
     shortcuts” becomes “Control+k does nothing under the shortcuts”: the field stays empty and the dialog keeps the focus.
   - In `check-state.ts`, the list of files that hold `'/settings/corpus'` loses `components/CommandPalette.tsx`.

**Done when.** `git grep -n "paletteOpen\|CommandPalette\|atlas-find" -- src scripts` finds nothing. The field’s left edge is at the
same x on the map, the flowsheet, a tool and Settings. With a running job, a project name of 40 letters and a count of three
digits beside Guild, `scrollWidth <= clientWidth` holds on the bar at 1,440, 1,280, 1,100 and 1,024 px. `pnpm typecheck`,
`pnpm check:state`, `pnpm build && pnpm smoke`, `pnpm check:atlas`, `pnpm check:flowsheet` pass.

### F-4 Point at the thing while its row is lit

- **After:** F-3
- **Files:** `src/components/Find.tsx`, `src/atlas/Atlas.tsx`, `scripts/check-flowsheet.ts`

**Steps.**

1. On the flowsheet, set `useSheet.setState({ pointed: row.mark })` as a row is lit, and `[]` when the panel closes or the row
   has no mark. A unit’s row marks the unit and its area, so a folded area shows where it is. A value marks its unit. A
   substance’s heading row marks every stream listed.
2. On the map, `query` reaches the map’s filter only while it finds a plant, so “proforma” leaves the map as it is.
3. Opening a row leaves no mark behind.

**Done when.** A case in `check-flowsheet.ts` types a tag, reads one `.of-pointed` on that unit, presses Escape and reads none. A
case in `atlas-cases/pages.ts` types “proforma” and every plant stays lit.

### F-5 Show recent things and this screen’s commands before typing

- **After:** F-3
- **Files:** `src/components/Find.tsx`, `src/lib/durable.ts`, `src/store.ts`

**Steps.**

1. Keep the keys of the last eight rows opened, per project, in `localStorage` under `openferment.recent.<project>`, with the
   helpers beside `keptSwitch`. Keep keys alone: a row’s name and value are read fresh, and a key with no row is skipped.
2. “Clear this browser’s data” removes them too (`clearDurable`).
3. Show up to four recent rows, then up to six rows of the open screen: its commands, and the views of its card that have a key.
   With neither, show the Directory’s cards.
4. Nothing is lit until ↓ is pressed. Today Enter on the empty panel runs the first command.

**Done when.** A case in `smoke.ts` opens Find on a tool page, presses Enter, and the address and the screen stay as they were.
A record opened from Find is the first row the next time. After “Clear this browser’s data” the list is gone.

### F-6 Hold the words that must find something

- **After:** F-3, and again after each entry file lands
- **Files:** new `scripts/find-words.ts`; `scripts/check-state.ts`

**Steps.** Write a table of what people type, the screen they type it on and the row that must come first. Check it through `match`
in `check:state`, with rows from the registry, the map and a made-up project. A row whose screen a later card builds joins the
table with that card. Start with these:

| Typed | On | First row |
| --- | --- | --- |
| fermentor, bioreactor, fermentation | any | fermOS |
| vessel | a tool | Vessel |
| MESP, MSP, price, minimum ethanol selling price | flowsheet, a tool | Calculated minimum selling price |
| capital cost, capex | flowsheet, a tool | Total capital investment |
| opex | flowsheet | Annual variable operating cost |
| a unit’s tag; a unit’s tag and “cost” | any | that unit |
| a unit’s tag and “reflux” | flowsheet | that unit’s reflux, with its value |
| a substance that no good and no stream is named after | any | the stream that carries the most of it |
| a product, such as ethanol | map | the good |
| a product, such as ethanol | flowsheet | the product stream |
| dark mode | any | Dark appearance |
| switch project | any | Switch project |
| compare runs | flowsheet | Compare with another run |
| compare runs | a tool | Comparisons |
| uncertainty, monte carlo | any | Result ranges, and Uncertainty under Planned |
| break even, target price | any | Input at a target price |
| permits | any | Permits and operating history, under Planned |
| protocol, skill, lesson | any | Protocols, Skills, Lessons |
| streams, mass balance | any | Stream table |
| equipment | flowsheet | Equipment list |
| what changed | a tool | Results to recheck |
| audit | a tool | Activity |
| standards | a tool | Specifications |
| papers; search papers | a tool | BioRepo; Search the papers |
| settings, directory, proforma, map, on the map | any | that place or tool |
| a word of a plant’s name; its place and crop | flowsheet | that plant |
| orange | flowsheet | the good of that name, and no storage tank |
| zebra | any | nothing, and “Search and ask” |

Write no plant, strain or substance of the record into the script: take the plant and the good from the map’s own lists and the
substance from the made-up project.

**Done when.** `pnpm check:state` prints each word with the row it found and fails on a miss.

## Later

- Words inside papers in the panel itself. Today the row “Search the papers for …” opens the search page; a live list needs a
  route that answers in under 200 ms.
- A value typed with a unit, such as “450 mm”, finding the inputs set to it.
