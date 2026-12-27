# Interaction audit

This page lists each primary control of openFerment, with the state it shows in, its effect, the feedback a person sees, the way out and the browser test that presses it. It was read on 26 December 2026 by pressing the controls in Chromium on the production build of commit `c1e9124`, at 1280 by 800 and at 390 by 844 with touch. The test column and the last two sections were brought up to date the same day, after the repairs that reading led to.

How to read the last column:

- **A** is a case of `pnpm check:atlas` (`scripts/check-atlas.ts` with `scripts/atlas-cases/`).
- **F** is a case of `pnpm check:flowsheet` (`scripts/check-flowsheet.ts`).
- **W** is a step of the walk (`scripts/walk.ts`, `scripts/walk-view.ts`), which `pnpm prove` runs.
- "By key" means the test uses the keyboard shortcut and leaves the button itself unpressed.
- "None" means no test in these files presses the control.

Labels are written as they stand on screen. An icon has its spoken name in brackets.

## Click paths walked

| Task | Path | Presses |
| --- | --- | --- |
| Open a plant | its marker on the map | 1 |
| Reach the source of a fact | marker, `Source` | 2 |
| Compare two plants | marker, `Compare sites`, the second plant | 3 |
| Project to the map | `Map` | 1 |
| Map to the same project | `Back to the sheet` | 1 |
| Reach a value's calculation, from the open H301 panel | `Heat duty` | 1 |
| Test a change, from that calculation | `Try a change`, a value typed, `Add to the draft`, `Review the draft (1)`, `Run this scenario`, `Compare with run 0c9ed1`, `Back to run 0c9ed1` | 6, and a name the first time |

The last path ended on the calculation it began from, on the same run.

## World

| Control | When it shows | What it does | Feedback | Way out | Test |
| --- | --- | --- | --- | --- | --- |
| A plant's marker, name and feedstock | On the map | Opens the plant's panel | Marker is marked, panel opens, address changes | ×, Escape, Back | A `evidence`, `history`; by key `map-keyboard` |
| `Find a plant, place or feedstock` | Header of every map page | Lists matches as you type | Matches under the field, other markers dim | Escape empties it | A `search`, `map-gives-back` |
| `Clear the search` | A search that finds nothing | Empties the field | All four plants return | It is the way out | A `search` |
| `List` | On the map | Opens the plants and studies as rows | Panel with a row for each | ×, `List` again, Escape | A `escape`, `filters` (closed by Escape) |
| `Grain`, `Cellulosic`, `Molasses` | On the map | Keeps one family of plants | "2 of 4", other markers dim | `Clear filter` | A `filters` |
| `Clear filter` | A filter is on | Shows every plant | The count goes | It is the way out | A `filters` |
| `Show all 4 plants` | A filter and a search share nothing | Clears both | The four plants return | It is the way out | A `filters` |
| `Show all` | On the map | Returns the whole world view | Map moves to the first view | Zoom or drag again | A `return`, `study-at-a-point`; by key `map-keyboard` |
| − and + (Zoom out, Zoom in) | On the map | One step of zoom about the middle | Map scales | The other button, `Show all` | A `ways-back`; by key `map-keyboard` |
| Wheel, pinch, drag | On the map | Zooms at the pointer, moves the map | The point under the pointer stays | `Show all` | A `map-anchor`, `map-pinch`, `map-drag`, `map-reversal` |
| `Place a study` | On the map | Starts choosing a point | Panel with a search, map takes a press | `Cancel`, Escape | A `study-at-a-point`, `point-again`, `double-press` |
| `Projects` | Header of every map page | Opens the list of projects | Projects page | `openFerment`, Back | A `name-cancelled`; W "Home" |
| `Resume` and a project's name | A project was open before | Opens that project where it was left | The sheet, same selection | `Map` | A `sheet-and-map` |
| `openFerment` | Header everywhere | Opens the map | The world view | `Resume`, Back | A `study-from-a-site`, `sheet-and-map` |
| `Go to` and the nearest plant's name, or `Show the 2 plants` under a filter | No plant is in view | Brings the map to it | Map moves, the button goes | Zoom or drag again | A `ways-back` |
| "Scroll or pinch to zoom · Select a plant" | First look at the map | Text alone; touch reads "Pinch to zoom" | It is read | None needed | A `first-screen` |

## Site selected

| Control | When it shows | What it does | Feedback | Way out | Test |
| --- | --- | --- | --- | --- | --- |
| `Source` beside a fact | Panel, page and comparison | Opens the quote and a link to the document | The quote, its publisher and date | `Source` again, Escape | A `evidence`, `escape`, `phone`, `offline` |
| `View evidence` | Panel | Opens the plant's own page | Page with its facts and pathway | `Back to the map`, Back | A `history`, `map-gives-back`, `offline` |
| `Compare sites` | Panel and page | Asks for a second plant | Strip "Compare X with…" | `Stop comparing` ×, Back | A `compare`, `phone`, `offline` |
| `Start a study here` | Panel and page | Opens the study form | Form with the plant's place filled in | `Cancel`, ×, Escape | A `study-from-a-site`, `study-and-back` |
| `Open study` | `Studies here` has a study | Opens that project | The study's page or sheet | `Map` | A `study-from-a-site` |
| × (Close and the plant's name) | Panel | Closes the panel | The earlier view of the map returns | Press the marker again | A `map-gives-back`; Escape in `escape` |
| `Back to` and the plant's name | The marker was moved out of sight | Brings the marker back | Map moves to the plant | `Show all` | A `return` |
| `Back to the map` | Plant's page | Returns to the map with the plant selected | Map and panel | `View evidence` | A `ways-back` |
| A step of the pathway | Plant's page | Shows what the step rests on | Evidence panel at the side | ×, Escape | A `case-pages` |
| `Sources (2)` | A fact two sources state differently | Opens each source with its own words | Both quotes | Escape | A `differ` |
| `Show on the map` | Plant's page | Opens the map close to the plant | Map at the plant's point | `Show all` | A `case-pages` |
| `2 other published points` | Plant's page, a plant with several | Lists the other points with distances | The list opens | Press it again | None |
| `Explore an example model` | Page of Jewell | Opens the example form | Form "Corn stover to ethanol" | `Cancel`, ×, Escape | A `example-model` |

## Comparing places

| Control | When it shows | What it does | Feedback | Way out | Test |
| --- | --- | --- | --- | --- | --- |
| A plant's row under `Choose a second plant` | One plant chosen | Opens the comparison | Two columns of the same rows | `Back to` the first plant | A `compare`, `phone`, `offline` |
| A marker on the map | One plant chosen | The same | The same | The same | A `compare`, `map-second-plant` |
| × (Stop comparing) | A second plant is being chosen | Returns to the first plant | Its panel | `Compare sites` | A `ways-back` |
| `Swap` | Comparison | Trades the two columns | Names and rows change sides | `Swap` again | A `compare` |
| `Change plant` | Each column | Keeps the other plant and asks again | The choice returns | Choose the same plant | A `compare` |
| `Map` | Each column | Opens the map close to that plant | Map and its panel | Back | None |
| `Source` | A cell with a published value | Opens its quote | The quote in the cell | `Source` again, Escape | A `compare` |
| `Back to` and the first plant | Comparison | Returns to the first plant | Its panel on the map | Back | A `compare` |

## Closer than the map

Added on 27 December 2026 with `docs/SITE-ZOOM-PLAN.md`, read on the production build at 1280 by 800 and at 390 by 844 with touch. A case named below is one of `pnpm check:atlas`. The readings are of a script and of the person who wrote it; no one else has been watched using it.

| Task | Path | Presses |
| --- | --- | --- |
| World to a plant's process | its marker, `See the process` | 2 |
| World to a plant's process, by wheel | wheel in on the marker | 23 notches; the card shows at 10 |
| Process to one step | the step | 1 |
| Step to the units that do the same job | `Open the model here` | 1 |
| A unit's trays from the drawing | the unit, `Look inside` | 2 |
| Any closer view to the world | `World` in the path | 1 |

| Control | When it shows | What it does | Feedback | Way out | Test |
| --- | --- | --- | --- | --- | --- |
| Wheel or pinch in, on a plant | Closer than 120 km across | Opens the process; one push goes one level | The chip fills as the hand pushes; the view grows from the marker | Wheel or pinch out, Escape, Back, `Wider:` | `site-opens`, `site-one-push`, `site-rest`, `site-phone` |
| The card beside a marker | Closer than 2,500 km across, until 3,500 | Says the feedstock, the capacity as written and the steps; a press opens the process | The process | Zoom out | `site-card` |
| `See the process` | A plant's panel | Opens the process | The same | Escape returns to the panel and to this button | `site-keys`, `site-address` |
| `Wider:` and `Closer:` | Every closer view | Name the next view each way and go there | They fill under a push | Each other | `site-glass`, `site-offline` |
| The path (`World › Iowa › …`) | Every closer view | Goes to any level above | The level | `Closer:` | `site-address` by Back; by press, none |
| `Published`, `Example model`, `Layout` | Process and model | Trade what is looked at | The pressed one is dark | The other two | `site-model`, `site-model-wait` |
| `Ground` | The process | Shows the ground round the plant with nothing over it | The map, close | `Show all`, Back | `map-ends` by address; by press, none |
| A step of the process | The process | Opens the step | What it rests on, what is open, which units do its job | Escape, `Wider:` | `site-step` |
| `?` and a count on a step | A step with open questions | Counts them; the step lists them | "Still open" | Escape | `site-pins` |
| Left, Right, or the two buttons under a step | A step | The neighbouring step | The strip of steps marks it | The other way | `site-keys` |
| A unit of the drawing | The model | Selects it | Its card, with values as recorded | × or Escape | `site-model` |
| `Process`, `Temperature`, `Flow`, `Heat`, `Cost` | The model | What the drawing reads | The pressed one is dark | `Process` | `site-model` |
| `Look inside` | A unit's card | The unit at its size, its trays, its wall | A stop for each scale | `Wider:`, Escape | `site-model`, `site-keys` |
| `Open as my own study` | The model | Asks for the study's name, and for yours where none is known; makes the project and runs the plant there | The project, open on the same unit | `Cancel`, Escape | `site-own` |
| `Compare the processes` | Comparison | Two processes, lane over lane, a job in each column | The two lanes | `Back to`, Escape | `site-lanes` |

What was found by looking and is settled: a passage from a step to the model used to show the bare map for a tenth of a second, a pinch on a step used to magnify the whole page, and Escape from a process opened by the keyboard used to leave the keyboard nowhere. The recording of the descent then showed two more: a card stayed out of sight where studies crowded its plant, and `Closer:` opened the trays beside the glass. Each has a case.

## Field to market

Added on 27 December 2026 with `docs/FIELD-TO-MARKET-PLAN.md`, read on the production build at 1440 by 900 and at 390 by 844. A case named below is one of `pnpm check:atlas`. The readings are of a script and of the program that wrote it; no one else has been watched using it, and no trackpad or phone has been held to it.

| Task | Path | Presses |
| --- | --- | --- |
| World to the inside of a unit, watched | the plant's marker, `Take the tour` | 2 |
| World to any depth | the stop on the rail | 1, and a plant in hand |
| Where a plant's ethanol goes, and its source | the plant's marker, `Source` beside `To` | 2 |
| One job at two plants | `Compare sites`, the second plant, `Compare the processes`, the step | 5 with the first marker |

| Control | When it shows | What it does | Feedback | Way out | Test |
| --- | --- | --- | --- | --- | --- |
| Pinch or wheel between any two views | Everywhere from the map to a unit | The next view opens out of its place under the hand and follows it both ways | The view itself, at every size between | Turn back, Escape, Back | `pass-tracks`, `pass-turns`, `pass-settles`, `pass-interrupts` |
| Escape, `+`, `-` | The same | The same passage without a hand | The same | Each other | `pass-keys`; with motion reduced `pass-reduced` |
| The rail, eight stops | The foot of the map and of every closer view, on a wide screen | Shows the depth; a press, a drag or an arrow goes there | The thumb moves with the view, and names show under a hand | Another stop, Escape | `rail-reads`, `rail-flies`, `rail-keys` |
| Eight dots | A phone, in place of the rail | Show the depth | The lit dot | None needed | None by itself |
| The end of a line, `To Europe` | A plant with a stated destination or supply | Opens the statement with its source | The document's words | Escape, a press elsewhere | `arcs-open` |
| `From` and `To` beside the process | The process | Say what the documents say of supply and sale, or that they name none | `Show on the map` moves the map to hold every place | `Closer:`, Back | `from-and-to`, `reach-silent` |
| `Show`, with `Where it grows` and `Where it goes` | On the map | Turns supply and growing land, or sales and trade, on or off | The map, at once | The same box, Escape | `land-shows` |
| `The United States, fuel ethanol, 2025, EIA` | The world, with trade shown | Opens the figures the lines stand for | A table with its source | Escape, a second press | `land-credit` |
| `CROPGRIDS, CC BY 4.0` | Growing land in view | Opens the source | A new tab | It is a link | `land-credit` reads the address |
| `Show details` | A plant's panel folded under a closer look | Unfolds the panel | The panel | × | `card-unfolds` |
| `Recorded sizes alone` | The layout and a unit with a side a rule worked out | Puts away every side the record leaves out | The drawing, at once | The same box | `recorded-alone` |
| Moving marks along streams | The model | Run the way each stream runs, at three speeds by mass | The key says what the marks stand for | They rest under a hand; still with motion reduced | `flows-rest`, `flows-yield` |
| `Take the tour` | A plant's panel; the foot of the map near a plant | Plays nine stops from the world to the inside of a unit and back | One line a stop, and a count | ×, Escape, a press or a scroll anywhere | `tour-plays`, `tour-hands-over` |
| Pause, `Next`, Space, the arrows | While it plays | Hold it, or go a stop either way | The count | Play | `tour-hands-over`; with motion reduced `tour-stills` |
| A step or a job in the two lanes | Two processes compared | Lit in both lanes under the pointer; a press or a push opens the job at both plants | The sheet unfolds from the job's column | `Both processes`, a push out, Escape | `lanes-linked`, `site-lanes` |
| `Open this step at` and a plant's name | A job open at two plants | Opens that plant's step | The step | Back | None |
| The tuning sheet | `/?tune` in the address | Changes how things move, in this browser | The next movement | `As shipped` | `tune-sheet` |

What was found by looking and is settled: the tour's bar was hidden under the first closer view, its line for a column read "null high", it covered the map's credit on a phone, and a plant's outlined name could not be read in the dark theme, on the comparison too. The sheet of two plants cut its words on the left while it opened.

## Industry map

Added on 27 December 2026 with `docs/INDUSTRY-MAP-PLAN.md`, read on the production build at 1280 by 800 and at 390 by 844. A case named below is one of `pnpm check:atlas`. Five AI readers with no brief have used these screens for the reading test (§12 of the plan). No person has been watched using them.

| Task | Path | Presses |
| --- | --- | --- |
| Where a plant's feedstock comes from | the plant's marker, `Comes from` | 2 |
| Who else buys it there | the plant's marker, `Comes from`, then down the page | 2 |
| Where its products go | the plant's marker, `Goes to` | 2 |
| What a figure rests on | the figure | 1 |
| Who makes and trades a good, anywhere | `Goods`, the good | 2 |

| Control | When it shows | What it does | Feedback | Way out | Test |
| --- | --- | --- | --- | --- | --- |
| `Comes from`, `Made here`, `Goes to` | A plant's card | Opens Supply, Industry or Markets, and the map goes to that view's height | The page, its shapes on the map, the address | The link with the plant's name, Escape, Back | `card-three-lines`, `views-by-press` |
| `9 questions nobody has answered in public` | A plant's card | Opens the list, each with what would settle it | The list under the line | The same press | `readers-stumbled` |
| `Supply`, `Industry`, `Markets`, `Water` | At the top of each view | Changes the view, which opens at its top | The marked tab, the map, the address | Another tab, Back | `views-by-press`, `every-view-stands` |
| Wheel or pinch over the map | The same | Goes from Supply through Industry to Markets by height | The tab and the address follow | The other way | `views-by-hand` |
| `Ethanol`, `Feed` and the other products | Markets | Shows where that product goes | The page and the map | Another tab, the arrow keys | `product-tabs` |
| Any number | Every view | Opens its row, its page or its arithmetic, with the sentences that rest on it | The figure's page | The link names the page it returns to; Escape | `supply-reads`, `rings-add-up`, `chain-keys` |
| `Source` | Beside a line | Opens the statement or the figures under it | The quoted words with their document | The same | `supply-reads` |
| A county, a dot, a road on the map | Where a view draws them | Opens its row in the public table | The figure's page | The same | `county-opens`, `plants-sized`, `withheld-shows` |
| A bar, a row of the year, a month | Supply, Markets, Water | Opens the figure; a month also colours the basins | The figure's page, or the month in the address | The same | `product-tabs`, `water-by-month` |
| `Show on the map` | A phone, and a page over the map | Folds the page away | The map | `Show details` opens it where it was left | `unfolds-where-it-was`, `chain-phone` |
| `Open the model` | Water, at a plant with a library model | Opens the general model | Its page | Back | `water-model-apart` |
| `Goods`, and a good, a country or a way in the search | The map's list; the search | Opens the good's page, the country's or the lane between two | A page and the map's lanes | Close, Back | `goods-list`, `finds-anything`, `way-opens`, `country-ledger` |
| A good under `What would it take to make this here?` | A country's page | Opens `Making` that good in that country: what it would stand in for, what there is to start from, what is unknown | The page, with each assumption marked | Back | `make-it-here` opens it by address |
| `Start a study with this question` | That page | Opens the study form with the question and the place filled in | The study's note leads back to the figures | `Cancel` | `make-it-here` |
| `See this as it stood on an earlier day` | The foot of a view, a card and a case | Holds back what came out later, by a slider, a date or the document before and after | A count of what is held back, the day in the address and on the map | `Back to today` | `as-of-holds`, `as-of-link`, `as-of-map` |
| `Raise a question`, `Keep it here` | A figure's page | Keeps a person's words beside the figure, in this browser until it moves to a study | The question under the figure, and a mark on the figure | `Cancel`, `Remove` | `question-kept` |
| `Copy as a message`, `Open on GitHub`, `Keep in` a study | A kept question | Copies it, opens a filled-in issue, or keeps it in the study once a name is given | `Copied.`, a new tab, or the study's name | `Remove` | `question-kept`, `question-in-study` |
| `Save this case` | A case page and a plant's card | Makes one file with every view, figure and table | `Making the file…`, then the download | None needed | `case-taken-away` |

## Starting a study

| Control | When it shows | What it does | Feedback | Way out | Test |
| --- | --- | --- | --- | --- | --- |
| `Name of the study`, `Notes (optional)` | Study form | Take typed words | "What this makes" states the result | Words stay when the form closes | A `study-and-back`, `name-cancelled` |
| `Make the study` | Study form for a plant | Makes the project with its place | "Making it", then the study | `Map` | A `study-from-a-site`, `study-holds`, `double-press` |
| `Cancel` or × | Study form | Closes the form, makes nothing | The page behind returns | Open the form again | None by press; Escape in `name-cancelled` |
| `Save and continue` | First time something is signed | Keeps your name and carries on | The study is made | `Cancel` | A `study-from-a-site`; F `names` |
| `Cancel` under `Your name` | The same | Returns to the form | Focus returns, typed words stay | It is the way out | A `name-cancelled`; F `names` |
| "A town, a region, or 42.36, −93.63" | Choosing a point | Finds a place or a coordinate | Matches, then a pin | Escape | A `study-at-a-point`, `point-again` |
| A press on the map | Choosing a point | Sets the pin | The pin and its coordinates | Press elsewhere | A `study-at-a-point` |
| − and + (Farther, Closer) | Choosing a point | Zooms the map | Map scales | The other button | None |
| `Use the middle of the map` | Choosing a point | Sets the pin at the middle | The pin and its coordinates | Press elsewhere | None |
| `Use this point`, or `Use` and a plant's name | A pin is set | Opens the study form at that point | Form with the coordinates | `Choose another point` | A `study-at-a-point`, `point-again` |
| `Cancel` | Choosing a point | Stops choosing | The map returns | `Place a study` | None by press; Escape in `point-again` |
| `Choose another point` | Form reached from a point | Returns to the pin | The pin where it was | `Use this point` | None by press; Escape in `point-again` |
| `Open the example` | Example form | Makes a study and opens its first page | The page with `Run the plant` | `Map` | A `example-model` |
| `Place this study on the map` | A project with no place | Starts choosing a point for it | The point chooser | `Cancel`, Escape | A `place-a-project`, `place-moves` |
| `Move this place` | A study with a place | Chooses a new point | Form states what gives way | `Cancel` | A `place-moves` |
| `Place it here`, `Move it here` | Those two forms | Keeps the place | Panel: "The place is assumed" | `Move this place` | A `place-a-project`, `place-moves` |
| `Create project` | Projects page | Makes a project with no place | Waits with "Type a name for the project." | Clear the field | F `first-run`; Enter in A `name-saved` |

## Project or run

| Control | When it shows | What it does | Feedback | Way out | Test |
| --- | --- | --- | --- | --- | --- |
| `Run the plant` | A study with no run | Solves the plant once | "BioSTEAM is running", with seconds | Leave; it stays one run | F `first-run`; A `example-model` |
| `Choose another plant` | The same page | Opens the list of plants | The list | Back | F `first-run` |
| `Import a flowsheet file` | The same page | Opens the import page | The page | Back | None |
| `Map` | Rail of every project page | Opens the map at the study's place | Map, study named | `Back to the sheet` | A `sheet-and-map`, `ways-back`; W "Home" |
| `Back to the sheet` | Map opened from a project | Returns to the sheet | Same selection, trace and camera | `Map` | A `sheet-and-map`; F `map-passage` |
| Wheel or pinch past the fence | Outer view of a plant with a place | Passes to the map at that place | A line names what comes next | Zoom in, `Back to the sheet` | F `map-passage` |
| The run line, "H301 temperature 47.0 °C / RUN 0c9ed1" | Under the title | Opens the runs | Drawer with a row for each run | ×, Escape | F `lists` |
| `Runs` | Rail | The same drawer | The same | The same | F `by-hand` |
| `Streams` | Rail | Opens the table of streams | Drawer with a search and sorts | ×, Escape | F `lists`, `by-hand` |
| `Sources` | Rail | Lists what the run rests on | Drawer | ×, Escape | None |
| `Pins`, then a pin's row | Rail | Opens a kept result | Its run, view, selection and calculation | (Back to the view before) | F `reopen`, `lists` |
| `Find` | Header | Searches equipment, streams and commands | List narrows as you type | Escape | By key F `keys`, `late-zoom`, W |
| `Compare` | Header | Opens the runs to choose a second | Drawer | ×, Escape | By key F `compare-framed`, `keys` |
| `New scenario` | Header | Opens the inputs that can change | List in the inspector | ×, Escape | F `lost-reply`; W "The sheet" |
| `Process`, `Temperature`, `Flow`, `Duty`, `Cost`, `Evidence` | Over the sheet | Changes what the drawing shows | Colours, words and legend change | `Process` | F `lists`, `reopen`, `names` (Temperature, Duty, Evidence) |
| `Utilities`, then a loop | By the title | Shows one utility loop with its loads | Loop drawn, each load named | `Whole plant` | F `compare-framed`, `loop-places`; W "A utility loop" |
| `Every unit`, `By area` | By the title | Opens or folds the areas | The drawing changes | The other one | F `by-hand` |
| `Whole plant` | An area or loop is open | Returns to the plant | Title and drawing return | (Back to the view before) | None |
| An area's arrow or a double press | Plant drawn by area | Opens the area | Its equipment | `Whole plant` | W "The sheet" (double press) |
| − and + by the percentage | Under the sheet | Zooms the drawing | The percentage changes | `Fit` | F `by-hand` |
| `Fit` | Under the sheet | Fits the drawing in the window | The first view returns | Zoom again | F `by-hand`; by key A `sheet-and-map` |
| `Wider` | Under the sheet | Goes one view out | Plant fence, then its surroundings | `Closer`, `Return to` | F `map-passage`; W "A result held, outward and inward" |
| `Closer` | Under the sheet | Goes one view into the selection | Construction of the equipment | `Wider`, `Return to` | F `zoom`; A `sparse-record`; W |
| Arrow icon (Back to the view before) | Under the sheet | Undoes the last move of the view | The earlier view | Move again | F `by-hand`; by key F `keys` |
| `Pick`, `Pan`, `Circle` | Under the sheet | Chooses what a press does | The tool is marked | `Pick`, Escape | None |
| `Probe` | Under the sheet | Asks how two things are related | Each step is asked for in words | Escape, × | W "The sheet"; by key F `probe-framed` |

## Equipment

| Control | When it shows | What it does | Feedback | Way out | Test |
| --- | --- | --- | --- | --- | --- |
| A drawn piece of equipment | On the sheet | Selects it | Outline, panel with its results | Escape, press the paper | A `sheet-and-map`; W "The sheet" |
| `Heat duty` and other values | Panel | Opens the value's calculation | Numbered rows, each found on the sheet | `Back to H301`, Escape | F `trace-first`, `evidence-said`; W |
| `Back to H301` | A calculation is open | Returns to the panel | The panel | `Heat duty` | None |
| Arrow at the end of a row | A calculation is open | Follows that input | The next calculation | (Back to the view before) | None |
| `Did an input of H301 move this?` | A calculation is open | Compares solved runs | "Yes: H301's heat duty moved with…" and both runs | × | F `moved-by` |
| `How is this related to…` | A calculation is open | Waits for a second thing | Words ask for the second one | ×, Escape | F `moved-by` |
| `Related to…` | Panel | The same, from the equipment | The same | ×, Escape | None by press; `Probe` by key F `keys` |
| Pin icon (Pin H301 heat duty) | Panel and calculation | Holds the result in view | A card with value and run | `Let go` | F `reopen`, `lists`, `scales`; W |
| `Keep` | Held card | Keeps it with the project | Reads `Kept`, listed under `Pins` | `Remove` under `Pins` | F `reopen`, `names` |
| `Return` | Held card | Goes back to where it was read | Same calculation and view | It is the way back | F `by-hand` |
| `Ask`, `Let go` | Held card | Asks about it; drops it | Question field; card goes | Close it; pin again | `Let go`: F `by-hand`; `Ask`: none |
| `Look inside` | Panel of a unit with construction | Opens its construction | Drawing with sizes and sources | `Return to H301 heat duty` | None by press; `Closer` does the same, F `zoom` |
| `Return to H301 heat duty` | Any view of the scale | Returns to the held result | Same calculation, run and view | It is the way back | F `late-zoom`; W |
| `Construction`, `Contents`, `Calculation`, `Site` | Any view of the scale | Shows another account of the equipment | Title and drawing change | `Return to` | F `scales` and W (`Contents`) |
| A stop on the ruler | Any view of the scale | Opens the view of that size | Title and drawing change | `Return to` | F `scales`; W |
| `Wider` and `Closer` with the next view's name | Any view of the scale | One view out or in | The next view | The other one | By key F `scales`, `late-zoom` |
| `Auto`, `Held` | Any view of the scale | Lets zoom change the view, or holds it | The choice is marked | The other one | `Held`: F `by-hand` |
| `More` | Panel | Neighbours, streams, recycle, copy a link | Menu; an item that waits says why | Escape | None |

## Change in progress

| Control | When it shows | What it does | Feedback | Way out | Test |
| --- | --- | --- | --- | --- | --- |
| `Try a change` | A calculation with an input | Opens the input's editor | Baseline 47 °C beside the proposed value | × (Close this input), Escape | F `spacing`; W "An alternative run and compared" |
| The proposed value | Editor | Takes a number in the unit shown | "Write a plain number…", or the limit it breaks | `Reset` | F `spacing`; W "The sheet" |
| `Add to the draft` | Editor, once the value is sound and new | Adds the proposal | Sheet reads "The draft has not run." | `Undo` | F `spacing`, `lost-reply`; W |
| `Review the draft (1)` | A proposal waits | Shows the whole draft | Baseline, proposal and what stays fixed | `Back to the sheet`, × | W; F `lost-reply` opens it by `Review draft` |
| `Undo`, `Redo`, `Reset all` | Draft | Steps through the proposals | The list changes | Each undoes the other | F `by-hand` |
| `Discard…` | Draft | Asks, then drops the draft | "Discard 1 proposed value?" | `Keep it` | F `by-hand` |
| `Run this scenario` | Draft with a sound proposal | Solves the plant with it | "Running", with seconds; the sheet stays usable | `Back to the sheet`; it keeps running | F `lost-reply`, `names`; W |
| `Compare with run 0c9ed1` | The run has finished | Lays the two runs side by side | Two titles, changes on the drawing | `Back to run 0c9ed1` | F `lost-reply`; W |
| `Open it` | The run has finished | Opens the new run alone | Its number in the run line | The runs drawer | None |
| `Baseline`, `Alternative` in the title | Comparison | Changes which run the sheet shows | The title marks it | The other one | F `loop-places` |
| `Swap` | Comparison | Trades baseline and alternative | The titles trade places | `Swap` again | F `loop-places`, `compare-framed` |
| `Keep` | Comparison | Keeps the comparison | A line names it, with its page | It stays in the project | F `lists`, `names`, `reopen` |
| `Change the draft` | Comparison of a draft's run | Opens the draft again | Values as they were | `Compare result` | None |
| `Back to run 0c9ed1` | Comparison | Closes it on the baseline | The calculation it began from | `Compare` | W |

## No data or failed action

| Control | When it shows | What it does | Feedback | Way out | Test |
| --- | --- | --- | --- | --- | --- |
| "The openFerment service is out of reach…" with × | The service stops, on the map | × closes the note | Map, plants and quotes keep working | × | A `offline`, `network-lost` (the words); × none |
| "The openFerment service is out of reach." over a project | The service or the network goes while a project is open | Text alone; the page asks again every few seconds | It goes once the service answers | None needed | A `network-lost` |
| `Try again` in the study form | The study was refused or unreachable | Sends it again | "Nothing was made…"; words stay | `Cancel` | A `study-from-a-site`, `study-holds` |
| `Finish it: keep the place` | The project was made and its place was refused | Keeps the place alone | One project, with its place | `Open it without a place` | A `study-holds` |
| `Try again` under a calculation | The service stops, on a sheet | Asks again | "The service is not running." | `Back to H301` | None |
| `Try again` on the projects page | The service stops there | Asks again at once | It also asks every few seconds | `openFerment` | None |
| `Close` on a view that failed to open | The service stops as `Closer` is pressed | Closes the note | The sheet as it was | It is the way out | F `late-zoom` (the note) |
| "The answer to this run was lost on the way…" | The reply to a run is lost | The page looks for the run itself | "Looking for the run", then the finished run | `Stop waiting` | F `lost-reply` |
| `Stop waiting` | The same | Ends the wait | The draft with its values | `Run this scenario` | None |
| `Choose another plant` | The first run was refused | Opens the list of plants | The refusal in words | Back | F `first-run` |
| "No finer detail in this record" | `Closer` on equipment with no more to show | Text alone | The view stays | None needed | A `sparse-record` |
| `Open the map` | An address with no plant | Opens the map | "No plant at this address" | It is the way out | A `history` |
| `Back to the open project` | An address with no project | Opens the last project | "The service holds no project…" and the ones it holds | It is the way out | None |
| Greyed `Streams`, `Runs`, `Sources`, `Pins` | A project with no run | They wait | "These open once a plant has run" | `Run the plant` | F `first-run` |

## Gaps

1. **Buttons no test presses.** Every row marked None. These matter most: `Map` in the comparison, `Use the middle of the map`, `Choose another point`, `Whole plant`, `Pan`, `Circle`, `Sources` on the rail, `Open it` and `Stop waiting`. Each worked when pressed by hand in the first reading.
2. **Icons with a hidden name.** The back arrow, the pin and the jobs tray are always icons. Each has a spoken name and a title.
3. **Text size.** The letters are set in pixels, so a larger default text size in the browser leaves them as they are. The browser's own zoom enlarges them.
4. **Limits of this audit.** Every press was played into Chromium. A physical trackpad, a phone in the hand and a person new to the page remain untried here.

## Repaired after the first reading

- `Wider`, `Closer`, `Site`, `Construction`, `Contents` and `Calculation` keep their words beside an open inspector at 1024 pixels and above.
- A greyed path, `Return` and the back arrow say their reason in words when pressed.
- Links on a plant's page and the `openFerment` mark reach 44 pixels on a phone.
- `Find` lists its colourings as "view, 1" to "view, 6". The first page of a study says "A flowsheet file opens as a drawing". The projects page says "Protocols → the bench".
- `Add to the draft` stays grey on the baseline's own value, and the words beside it say "Same as the baseline. Type another value."
- Moving the map into empty country offers the nearest plant by name.
