# Plan: one bar, two homes

A plan for the desktop interface, 29 December 2026. Nothing in it is built. Delete this file and `docs/ui-reform/` when
the work is done.

It rests on an audit of `main` at `6476537`. Every control on 73 screens was read in code and judged, and a second pass
tried to refute each removal. `docs/ui-reform/controls.md` is the ledger: 1,010 rows, each with its reason and its line.

## 1. Summary

- **One bar on every screen.** It holds `Map`, `Directory`, the open project's name and Find.
- **The rail goes.** Its five flowsheet buttons move onto the flowsheet. The Directory replaces `More`.
- **The Directory is one page of ten cards.** Each card opens one tool.
- **Projects move into Intake**, as a tab. The bar shows the open project's name. The word study leaves the controls.
- **Flowsheet buttons stand on the flowsheet.** `Compare` and `New scenario` leave the bar.
- **544 controls stay. 182 are removed, 60 moved, 75 merged and 149 renamed.** The second pass found 63 more faults.
- **Desktop.** Controls that render under 760 px go. The bench screen for a tablet stays as it is.
- **No file under `core/openferment_core/` changes.** No service route changes.

Sketches: `docs/ui-reform/1-frame.png` and `docs/ui-reform/2-directory.png`.

## 2. The test for a control

A control stays where it is when all four hold:

1. It does a real thing today. Its handler was read.
2. A person on that screen needs it on that screen.
3. Nothing else on the screen does the same thing.
4. Its label says what it does, in the words the application already uses.

A control that fails is moved, merged, renamed or removed. The same test applies to what crowds the controls: a disabled
button that never enables, a shelf of unbuilt features, a counter typed into the code, a subtitle under a button that
explains itself, a shell command or a file path on a screen, and a link into a screen that is set aside.

The second pass checked all 267 remove and merge rows against the code. 247 held and 20 were corrected.

## 3. The bar

![The bar on the map, the flowsheet and a tool](ui-reform/1-frame.png)

| Position | Control | What it does |
|---|---|---|
| 1 | The openFerment mark | Shows the name. It is plain text. |
| 2 | `Map` | Opens the map. Lit on the map and on a plant's pages. Key: G then M. |
| 3 | `Directory` | Opens the Directory. Lit in every tool. Key: G then D. |
| 4 | The open project's name | Opens its flowsheet. Lit on the flowsheet. Key: G then H. |
| 5 | The path | On the flowsheet, from the area inward: area, loop, unit. |
| 6 | `Find` | Opens Find. Keys: ⌘K or /. On the map, the map's own search field stands here. |
| 7 | `Jobs` | Shown while a job is running, or has failed since the page loaded. |

The bench, a protocol's run and a witnessed check keep their own full screen.

What leaves the frame:

| Today | Verdict |
|---|---|
| `Projects` and `Resume <name>` on the map's bar | `Directory` and the open project's name take their places. |
| The project chip and its panel | The project's name takes its place. Its list and its form move to Intake. |
| The one-word path off the flowsheet ("Settings", "fermOS") | Removed. It repeats the page's heading. |
| The plant's name in the path | Removed. It repeats the title directly beneath it. |
| `Compare` and the lime `New scenario` | Moved to the flowsheet. Today they also stand on Settings and the projects page. |
| `Run a plant` | Removed. Its press opens the flowsheet. |
| `Your name` and its menu | Moved to Settings. The name is asked at the first save, as today. |
| `Jobs`, while nothing runs | Hidden. Its list is held in memory and is empty after every reload. |
| Rail: `Map` | Merged with `Map` in the bar. |
| Rail: `Flowsheet`, `Streams`, `Runs`, `Sources`, `Pins` | Moved onto the flowsheet. In a tool they leave the page and open the flowsheet. |
| Rail: `More` and its 14 rows | Removed. The Directory takes its place. |
| Rail: `Help` | Removed. The ? key and a Find row open the key list. |
| The six-stop guided tour | Removed. It starts from a project page, and its stops point at nothing on screen. |
| Eleven chords, one for each tool (G then I, B, O, E, F, U, C, R, N, G, A) | Removed. Find opens any tool by name. |
| Three Proforma keys in the key list (P, C, [ ]) | Removed. No screen binds them. |

Postdoc has no button in the bar. It is reached from its Directory card, from Find's row "Ask Postdoc", and from the
flowsheet's edge tab, which attaches the selection.

The map keeps its own search field. It filters the map as a person types and flies to the plant chosen, and Find has
no such behaviour. Its rows that name projects go. The map's own keys stay as they are.

## 4. The Directory

![The Directory, and Projects in Intake](ui-reform/2-directory.png)

One page at `/directory`, outside every project. One grid of ten cards, in this order:

| Card | One line |
|---|---|
| Proforma | Cost a plant and run library plants |
| All runs | Every run of every engine, with comparisons and the export |
| fermOS | Fit, forecast and simulate a fermentation; size the vessel |
| pureOS | Build a downstream train and run it |
| geneOS | Maximum yield from a metabolic model; strains |
| Intake | Add documents and flowsheet files; projects |
| BioRepo | Papers, search and computed results |
| Review queue | Check an extracted value against its source |
| Runbooks | Lock predictions, take readings, compare the outcome |
| Postdoc | Conversations and their cited answers |

- A card shows a name and one line. The Review queue card adds the number of values waiting.
- A card opens the tool in the open project.
- With no project open, the page's first line reads "No project is open. Open or create one in Projects." The last word
  links to Intake's tab.
- The foot holds two links: Settings, and Keyboard shortcuts.
- A new tool adds one card.
- The cards replace five lists that name the tools today: the More menu, the Tools band of the projects page, the
  overview's chips, the Architecture page and Find's rows.

Two pages have no card. Strains and products are edited from geneOS. Flowsheet files is a tab of Intake.

## 5. The flowsheet

The flowsheet keeps every action it has today. Its buttons gather in its own rows.

| Row | Controls |
|---|---|
| Title row | The plant's name. The run line, which opens the runs list. `Compare`. `New scenario` (lime). |
| Table row | `Results`, `Utilities`, `Streams`, `Sources`, `Pins`. |
| Views | Process, Temperature, Flow, Duty, Cost, Evidence. A switch `By area · Every unit`. |
| Foot | Zoom, Fit, Wider, Closer, Back. Tools: Pick, Probe. Legend. Units. |
| Edge | `Inspector`. `Postdoc`. |

- **Postdoc has one door here.** Eleven controls open the same question box today. The edge tab stays, with the A key.
  The pill "Ask about this plant" and eight menu rows go.
- **One name for one action.** "Open site view" is `Wider`. "Open detail view" is `Closer`. "Related to…" and "How is this
  related to…" are `Probe`.
- **`Pan` and `Circle` go.** A drag pans, and Shift-drag selects several units. The key list gains the Shift-drag line.
- **Labels that mislead are fixed.** "Every unit" names the other view. "Units: plant" names no unit. The legend's
  heading reads "Process".
- **File findings move to Sources.** "5 format findings" and "Format check results" describe the file.
- **Developer text goes.** The Sources table prints a sixteen-character run hash and an internal plant id.
- **Two ways to compare stay.** `Compare` draws two runs on the flowsheet. The tick-boxes on All runs save a table.
- **The form on a run's page stays.** It is the form that sets a bench reading on a plant run.

## 6. Projects, in Intake

Intake holds every way in. Its tabs: Documents, Extracted values, Extraction scores, Flowsheet files, Projects.

- **Projects** lists each project: its name, its description, the day it was begun, and Open. The service returns these
  fields today.
- One form makes a project: a name, an optional description, then Create. Three forms do this today.
- A new project opens on its flowsheet. That page already offers three starts: run a plant, import a flowsheet file,
  set a place on the map.
- The tab stands at `/intake/projects`, outside every project, as `/projects` does today. Intake opens on it when no
  project is open.
- The project last open in this browser opens by itself, as today.
- `/projects` forwards to the tab.

Six buttons on the map make a project today, under five wordings. One stays: the button on a plant's example model,
renamed `Run and edit this model`. It leads to a working flowsheet. The other five make a map location with no
flowsheet, and they move to Projects.

## 7. Words

`Map` is the code's word today. A search of `src/` and `core/` finds no use of `Continuum`. The new words are below,
each with its reason.

| Today | After | Why |
|---|---|---|
| project, study | project | One object carries both names. The word stays in Intake and in body text. |
| Studies (Proforma's page) | All runs | It lists the runs of all three engines. 25 links lead to it. |
| Flowsheets, SFF flowsheets, Flowsheet files | Flowsheet files | One page carries four names. |
| Ingest, Ingest papers, Open import page, ingest board | Documents | One page carries five names. |
| Extract (Intake's tab) | Extracted values | The tab lists values already extracted. |
| Witness | Extraction scores | It scores Intake's extraction. It moves to Intake. |
| Artifacts | Computed results | Its own subtitle translates the word. |
| Hosts | Strains | The page says strains everywhere else. |
| Model (geneOS's tab) | Maximum yield | "Model" has six meanings in the application. |
| Show (the map) | Layers | Its accessible name is already "Map layers". |
| Show all (the map) | Fit all plants | "Show all" has four meanings on the map. |
| site, reference site | plant | The two alternate for one thing. |
| lens | view | The controls already say view. |
| Heat (the example model's view) | Duty | The flowsheet calls the same view Duty. |
| Bench, Night Shift (themes) | Light, Dark | Coined names with a subtitle to translate them. |
| tools, components, views, screens, destinations | tool | Five words for one kind of thing. |
| Guild, Review, Guild — queue | Review queue | One page has three headings. |

Trace and Probe keep today's meanings.

## 8. What changes in each area

The ledger has every row. These are the changes a person will notice.

**The map and a plant's pages**

- The four family filters move into the List. They filter five plants that are all named on the map.
- With no plant chosen, the scale rail is hidden. Today it reads "Markets" under a world map. With a plant chosen it
  runs Map, Plant, Step, Model, Unit, Inside, and the Supply, Industry and Markets tabs do their own switching.
- `Wider:` and `Closer:` stay. They show the progress of the zoom gesture.
- A plant's panel keeps three buttons at its foot: See the process, View evidence, Compare with another plant.
- "No verified facility model linked" goes from the panel, the evidence page and the compare table. It is a constant.
- The evidence page's example-model card is hard-coded to corn stover at every plant. It becomes a link to the plant's
  own example model.
- One tour button stays, at the map's foot. The panel's copy goes.
- "Open on GitHub" and the second copies of "Back to the map" go.
- Controls that render under 760 px go: "Show details", "Show on the map" inside a view, the dots under a card.

**Intake, BioRepo and Postdoc**

- BioRepo drops what a removed import pipeline left behind: the Status column, the "Ingest status" filter, the
  "Importing now" card and three notices in the paper reader. The service marks every document complete.
- Extraction scores drops a "Run" selector with one option, a "Method" chip that does nothing, and a correction-note
  form that saves nothing.
- Intake's shelf "1 planned, not built, intake.instrument" goes.
- Postdoc's no-key notice names two file paths and a shell command. It becomes one plain sentence. Send is disabled
  with no key. The token counts under an answer go.

**geneOS, fermOS and pureOS**

- Every shelf of unbuilt parts goes, with every status footer and every notice that explains how one tool relates to
  another.
- geneOS: the Pathway tab goes. It is a placeholder with one button. Two tabs remain: Strains and Maximum yield.
- fermOS: "Light-limited (not built)" is hidden. Broth properties gets a tab of its own; today it repeats under all four.
- pureOS: the 45-entry glossary of the protein years goes, with "Planned features 0/2 built" and the counter that
  contradicts the Builder. The tab strip goes: one page, with `New train` and `Propose a train` at its head.
- The strain page drops five links into Protocols, and the "coverage" chip that counts protocols.
- Model ids, class names and bare hashes leave the cards and the option lists.

**Proforma, All runs and Flowsheet files**

- All runs is a tool of its own. Its "Run a plant" card moves to Proforma, where plants are run.
- The pin on a scenario and the page at `/biorepo/compare` go. Section 11 names what is lost.
- `Rerun` goes after the first run. It returns the saved run.
- Flowsheet files folds eighteen "Fetch and save" buttons for toolkit examples into one closed list.
- File names used as button labels become "Download flowsheet file".

**Runbooks, Depositions, the ledger, the review queue and Catalogues**

- The runbook pages carry a compute pipeline that was never built. These go: the "$0.00 estimated compute cost"
  counter, the progress bars, three empty board columns, the Stages section, the Process train section, and four
  panels that cannot be reached (missing source, budget approval, patent boundary, cache).
- The board keeps four columns, named for what a person does: Draft, At the bench, To compare, Compared.
- `Start a deposition` takes one press. Its dialog offers one choice once Protocols is set aside.
- The review queue drops its strip of one tab, the "Powers, not built" shelf and the session stopwatch.
- Catalogues shows Strains and Products.

**Settings**

- Three tabs: Appearance, Your name and data, About.
- The Units tab empties: its switch merges with Intake's own, and its field table moves to Intake.
- The tabs Architecture, Guild policy, Export center and Figure grammar leave the menu. The badge OWNER goes, since
  there are no accounts.

## 9. Set aside

These screens are hidden from the bar, the Directory and Find. Each stays at its address, unchanged, and each of its
files stays.

- Protocols, and a protocol's walk at the bench.
- Primer.
- Guild's Matrix, People, Skills and Checks, and the Guild policy tab of Settings.
- The skill and lesson catalogues.

Thirty-seven links lead into them from screens that stay. The ledger lists each one. They are removed or become plain
text.

Three pages are deleted, since the Directory and Intake replace them: the projects page, the project overview and the
Architecture page. The overview's cards of Postdoc's tool calls move to Postdoc's page. `/projects` forwards to
Projects, and the other two forward to the Directory.

## 10. Order of work

Each pass ends with `pnpm verify`, `pnpm build && pnpm prove`, `pnpm check:atlas` and `pnpm check:flowsheet` green.

1. **The frame.** The bar on every screen, with `Directory` and the project's name on the map's bar too. The Directory.
   Projects in Intake, with one form. The flowsheet's rows. The rail, the More menu, the chip, the name menu, the
   six-stop tour, the projects page and the overview are deleted in the same commits. Old addresses forward.
2. **The map.** The controls of section 8. Controls for narrow windows and the narrow-window cases of the browser
   checks are deleted.
3. **The tools**, one area a commit: Intake, BioRepo and Postdoc; geneOS, fermOS and pureOS; Proforma, All runs and
   Flowsheet files; Runbooks and the rest; Settings.

For pass 1, in the client:

- `directory` and `intake/projects` join the addresses outside every project (`src/router.tsx:37`,
  `src/lib/project.ts:41`).
- The no-project card gives way to one link to Projects (`src/App.tsx:596`).
- The tab's title reads the tool and the project (`src/App.tsx:472`).
- A card links to `#/p/<open id>/<tool>`.
- G then H opens Projects when no project is open.
- In the review queue ⇧A accepts a value and adds it to the reference set. G was that key, and pressing G then M there
  added the value on the way to the map.

Checks that move with the frame. A test id moves with its control (`new-scenario-draft`, `compare`, `crumbs`).

- `scripts/check-state.ts` pins the rail's entries, the back-link labels, and `/projects`, `/settings` and `/overview`
  as screens. It also checks `src/data/subsystems.ts`, which the unbuilt shelves read.
- `scripts/smoke.ts` walks the rail list and expects a project switch on every screen.
- `scripts/walk.ts` visits `/overview`, presses the reading dialog on a run's page, and waits on Intake's list of the
  newest documents. Proof step 9 runs it.
- `scripts/check-flowsheet.ts` presses `project-switch`, `tool-pan`, `place-this-study`, `my-projects`, `rail-waits`,
  `rail-runs` and `rail-streams`.
- `scripts/atlas-cases/` presses `place-a-study`, `explore-example` and the study forms.
- `pnpm gen:components` runs in every pass, since `COMPONENTS.md` lists the files under `src/`.

`docs/DECISIONS.md` gains one entry with pass 1, for the bar, the Directory and Projects in Intake. ADR-021's sentence
on studies is edited in the same commit.

Wording that stays: CSV column names, API fields, stored values, and the notes hashed into artifact ids
(`core/tests/test_engine_pins.py`).

## 11. Decisions for Sean

Two choices:

1. **`Map` or `Continuum`** for the first link. Suggested: `Map`, the word the application uses today.
2. **No rail.** Suggested as written. Every tool is then two presses from anywhere, or one through Find.

Seven removals that cost something. Each is suggested, and each can stay:

| Removed | What is lost |
|---|---|
| The pin-and-compare page (`/biorepo/compare`) | A table of pinned scenarios with each run's cost by TEA line |
| The unit converter in Settings | A quick check of a conversion |
| Recent activity on the projects page | A list of what was done since the page opened. Its notices of unreadable rows move to Jobs. |
| The six-stop guided tour | A first walk through six screens |
| The protocol choice in "Start a deposition" | Starting a deposition with a protocol. Protocols is set aside. |
| "Create industrial runbook" | Seven fixed stage names that nothing runs, and two extra measures in the bench schema |
| The project overview | One page with Postdoc and its tool calls side by side. The cards move to Postdoc's page. |
