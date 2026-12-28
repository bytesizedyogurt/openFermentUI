# The frame after IGASE: three suggestions

A planning paper of 28 December 2026, in answer to the owner's note of 27 December 2026 on the interface. Nothing in it is
built. Five independent readers tested a first draft against the code, the note, the IGASE paper, usability and the
owner's rule on writing, and this version carries their corrections.

## 1. The three suggestions in brief

The three are steps of one programme. The first answers the note directly, and the other two rest on it.

1. **One frame, two homes.** One bar on every screen holds two homes: the Continuum, first as today, and the Directory, a
   page of every working software, two presses from anywhere on a desktop and on a phone. The Directory has a second view,
   By scale, that orders the softwares as the Continuum is ordered and names what the owner's atlas plans for later.
   Projects and studies leave the primary controls, and the laboratory's screens are set aside for now.
   *Sketches: `docs/ui-reform/1-two-homes.png`, `docs/ui-reform/2-directory-by-scale.png`.*
2. **A tool opens on the thing in hand.** A plant, an area or a unit on the Continuum lists the softwares that can take
   it, and the software opens knowing what it was handed. A software says which model it is working on and offers the way
   back. The paper's Probe and Tracer stand on every rung under their own names. A person's work is listed in Intake.
   *Sketch: `docs/ui-reform/3-open-on-the-thing.png`.*
3. **The record goes with the thing.** A When control carries the month and the as-of day across every rung. Every plant,
   model and run gains one Record with three parts: Sources, Judgments, and Take away. These are the paper's own ideas
   (season beside scale, the record of judgments beside the claim, teaching from a dated case, leaving with a model). Most
   of their parts exist today in scattered places.
   *Sketch: `docs/ui-reform/4-the-record.png`.*

| Journey | Today | After suggestion 1 |
|---|---|---|
| The map to a working software, desktop | 3 presses through `More` | 2 |
| The map to a working software, phone | Find and typing | 2 |
| One software to another | 2 | 1 for the softwares the rail lists, 2 for the rest |
| The map to yesterday's work | 1 (`Resume`) | 2 through Find's Recent, or 1 from "Your work here" at its plant |
| A software, change the work it acts on | the project chip, then the list | the crumb's last part, then the list |

**Words used here.** A *rung* is one level of the zoom. The *shell* is the frame around every screen except the map. The
*rail* is the strip of icons down the left edge. The *crumb* is the line in the bar that says where a person stands.
The *dock* is Postdoc's panel at the side of the sheet. An *engine* is a calculating package the service runs. An *ADR* is
one of the repository's decision records, and *the atlas* is the owner's ranked list of 279 software components of October.

## 2. Suggestion 1: one frame, two homes

![One frame, two homes: the Continuum, the Directory, a phone, and a software](ui-reform/1-two-homes.png)

### 2.1 The bar

One bar stands on every screen, the map included. The bench, a protocol's run and a witnessed check keep their own full
screen, as the working rules require. From left to right:

- **The mark.** It always goes to the world.
- **Two links, `Continuum` and `Directory`**, in one group. A press returns a person to where they last stood on that
  side, and a second press goes to that side's top. The lit link shows the side a person stands on, and a person's own
  sheet lights `Continuum`.
- **The crumb.** On the Continuum it reads the world, the region, the plant, the area, the unit. In a software it reads
  the software, its view, and a last part that names the work in hand: "on Corn stover → Ethanol, 27 Dec". That last
  part is a control. It opens the list of a person's work and changes it in place, as the project chip does today. With
  nothing kept it reads "nothing kept yet".
- **Find.** Opened with nothing typed, it lists Recent first: the last four places, each a model, a software and a day.
- **Ask.** It opens Postdoc's dock. On a public page the dock says in one line, "Postdoc answers from your own models and
  papers. It cannot read this page yet", and offers "Work on this model" where a model is in view. Decision 6 asks
  whether Postdoc may read the map's public figures.
- **Jobs**, and **the person's name** once one is given. The map asks no name (ADR-021).

**Keys.** G then M opens the Continuum, as today. G then D opens the Directory. Proforma keeps G then C.

### 2.2 The rail

The rail holds two labelled groups, and each keeps its place on every screen of the shell.

- **This plant**: Sheet, Streams, Runs, Sources, Pins, as today.
- **Softwares**: the softwares last used, six at most, then `All`, which opens the Directory.

`Map` and `More` leave the rail, since the two links do their work. Help stays at the foot. The map keeps its whole window.

### 2.3 A phone

- **Top bar, one row**: the mark, a crumb of two parts (the parent with a back chevron, then the present place), Jobs, the
  name. A press on the crumb opens the whole ladder as a sheet from the foot.
- **Foot bar**: Continuum, Directory, Find, Ask. Each target is at least 48 pixels high above the device's safe inset. The
  bar hides while the keyboard is up, while a takeover runs, and while a panel from the foot shows its own actions.
- The sheet's tool strip floats above the foot bar. The sheet's four drawers become a row of tabs under the lens tabs.
- With Find at the foot, the map's bar takes one row, so the map gains height.

### 2.4 The Directory

A page at `/directory` that belongs to no project. It shows one list in two views.

**Working**, the default view. It fits one screen at 1440 by 900 without a scroll.

1. **Go on with.** What this browser last had open: a model and the software used on it.
2. **Ask and inspect.** Postdoc. Probe and Tracer.
3. **Softwares.** Plant models, Proforma, fermOS, pureOS, geneOS, All runs, Model files.
4. **Sources and records.** Intake, BioRepo, Review queue.
5. **Tested against experience.** Runbooks (the plan and its lock), Readings, Prediction ledger.
6. At the foot: Settings, Help, the tour, and Set aside.

A row shows three things: the name, one line of what the software is for, and its state. Opening a row shows the rest in
a panel at the side (a sheet from the foot on a phone):

- what is inside, with versions;
- how a person meets it: Computes here, Opens as a view, Opens elsewhere, A source, or A file format;
- what it needs before it is useful, with the first step on the button when the need is unmet ("Start with a plant model");
- what its result leaves open. The atlas wrote such a sentence for nearly every entry. For the flux model it says the
  result is feasibility, and that measured productivity and reactor kinetics are separate questions;
- the rights it carries: the licence of what is inside, from `core/licences.toml`.

A row's live line (how many runs, how many records) shows for the work this browser has open.

**By scale**, the second view. It orders the softwares as the Continuum is ordered and holds what is planned.

![The Directory by scale](ui-reform/2-directory-by-scale.png)

- Four shelves follow the Continuum's stops: Industry and markets, Site and supply, Plant, Unit operation.
- Two shelves extend the axis beneath where the Continuum reaches today: Organism and Molecule. The paper's journey in
  reverse begins at a molecular property. The ladder's line is solid to Unit operation and dotted beneath it, with the
  words "The Continuum does not reach here yet".
- Five shelves serve every scale and stand in a column at the left: Ask and inspect, Sources and records, Tested against
  experience, Methods over any run, Take away and publish.
- A shelf's name flies the Continuum to that stop where a stop exists and a plant is in hand. Otherwise it opens the world.
- Each shelf ends with one line, "n planned", that opens a plain list of names, each with the atlas's line. The list has
  two parts: Next and Deferred. A shelf with nothing on it says so in words.

Three states, each defined by a test. **Working**: in the tree and passing its checks. **Partly built**: in the tree, with
a part that is a placeholder. **Planned**: named in the owner's atlas and absent from the tree.

| Shelf | Working today | Planned next in the atlas | Deferred in the atlas |
|---|---|---|---|
| Industry and markets | The Continuum's Markets and Industry views; goods and countries; "Making X in Y". Public reading that feeds no run. | A ledger of dated prices and quotes (C176); a model of markets and offtake (C121); public price and trade series as dated inputs to Proforma (C078, C264, C251) | Patent sources |
| Site and supply | The Continuum's Supply and Water views; a place of your own | A verified model of a reference site (the revisit condition of ADR-021 and ADR-022); delivered cost of a material (C021); energy prices for a site (C062) | |
| Plant | Plant models (BioSTEAM 2.54.0 with its library of plants); Proforma; Model files (flowsheet format 0.2.4) | A feedstock profile and a pretreatment response model (the atlas's six-month path); a cash-flow model (C170); a second simulator, DWSIM (C059); AutoSynthesis (C273) | The hosted PISCES platform as a link out (C271) |
| Unit operation | fermOS (the `kinetics` engine); pureOS (the `train` engine) | NSKinetics (C272); chromatography for one declared step, CADET (C030); a cell model in a vessel, dfba (C050); control (C036) | Fluid dynamics as linked results (C152) |
| Organism | geneOS's model (flux balance on COBRApy 0.32.1). Partly built: Hosts is a list and Pathway a placeholder. The strain and product catalogues. | | Strain design (C236); maps of flux, Escher (C067); a model's quality report, MEMOTE (C124) |
| Molecule | Nothing opens here yet. Chemical properties and a protein's properties are panels inside fermOS and pureOS. | A structure viewer, Mol* (C131) | A sequence editor (C144); primer choice (C177); reaction energies (C066) |
| Ask and inspect | Postdoc (51 tools); Probe and Tracer | A review of what a revision made stale (C210) | |
| Sources and records | Intake (the literature kit 0.5.0 with its local embedder); BioRepo; Review queue | Readers that keep a page's layout (C055); the source page shown with its passage marked (C165); figures read into numbers (C262) | |
| Tested against experience | Runbooks' plan and lock; Readings; Prediction ledger | A registry of how far each model is qualified (C127); a reconciliation engine (C206) | |
| Methods over any run | All runs; Compare | Sensitivity, SALib (C215); optimisation, Pyomo (C191) | |
| Take away and publish | The export package of All runs; a model's file; a case to take away | Reports and study packages (C013, C198); tables in standard forms (C008, C260) | A run packed with its inputs and code (C213); a ledger of releases with the rights each carries (C208) |

Two rules shape the shelves. Code outside `src/atlas/` may name no reference site (`core/tests/test_no_seed.py`), so a row
names a stop of the Continuum, and the plants keep their names inside the map's own code. The atlas asks that one software
own each number, so each step has one software that computes, and every alternative carries the label Planned.

A name on a shelf adds no dependency. Each candidate's licence is checked against the working guidance before a list names
it, and the atlas itself flags the terms of some entries.

### 2.5 What leaves the frame, and where it goes

| Leaves | Goes to |
|---|---|
| `Projects` and `Resume <project>` on the map's bar | The two links. Recent work stands in Find and in the Directory's "Go on with". |
| `Place a study` at the map's foot | Intake's Begin, which opens the map ready to place. Two doors stay on the map itself: section 3.3. |
| The project chip, "No project open", the card "No project is open" | The crumb's last part. |
| The `More` menu | The Directory, and the rail's Softwares group. |
| `Project overview` | Its trace of Postdoc's tool calls moves to Postdoc's page, and `/overview` forwards there. |
| The lime button in the bar (`New scenario`, `Run a plant`) | Beside the plant's title on the sheet, worded "Try a change". On a phone it stays in the top bar. |
| The tab's title "Projects" | The software and the work in hand: "fermOS, Corn stover → Ethanol". |
| "The directory" as the on-screen word for the list of reference plants | "The collection", the paper's word, so Directory has one meaning. |

**Intake becomes every way in.** Its line reads "What comes in, and what you have begun". Its tabs: Documents (today's
Ingest), Extracted (today's Extract), Model files, Your work. Your work lists what a person has kept, and its Begin offers
three starts: from a plant on the Continuum, from a model's file, a place of your own. `/projects` forwards there. On a
new installation Your work shows Begin and one line of welcome.

### 2.6 Set aside for now

The note says "remove, for now". The suggested course sets these screens aside: Protocols and a protocol's walk at the
bench, Primer, Guild's Matrix, People, Skills and Checks, and the skill and lesson catalogues.

Set aside means three things. The screen is absent from the Directory, the rail and Find's first results. It stays as it
is at its own address, so the rule that keeps Guild, Primer and the bench as they are still holds. Settings lists it once
under "Set aside", with the condition for its return, which is the owner's word.

Three things stay in view because working softwares rest on them. The strain and product catalogues feed geneOS, fermOS
and pureOS, and stand on the Organism shelf. The bench for readings is how a measurement reaches the ledger and a run.
Runbooks' plan and lock feed the Prediction ledger.

### 2.7 A software opened with nothing kept

- Proforma shows the library's plants as previews. geneOS shows its models, fermOS its model families, and pureOS its
  unit catalogue. These read no store today.
- Every other software opens with one plain line that says what it needs, and one button for the first step.
- The work this browser last held opens without being asked.
- The first thing a person keeps begins the work and asks their name once. The map does this today in one write that
  names the new work and then moves the page (`src/lib/startStudy.ts`). Each software's first keep follows that pattern.
- The word "ProjectRequired" and the developer's command printed as a remedy (`pnpm prototype:up`) give way to plain words.

### 2.8 One list of softwares

Three files describe the softwares today, each for its own readers (`src/data/nav.ts`, `components.ts`,
`subsystems.ts`). One list takes over the description: name, line, shelf, state, how a person meets it, needs, what is
inside, addresses, other names, key, rights, and the atlas number of a planned entry. The Directory, the rail, Find and
the tour read it. `nav.ts` keeps its table of old addresses, and the unbuilt parts that `subsystems.ts` lists become
Planned entries.

Postdoc runs in the service, so the list is one JSON file that the service serves and the client reads, at a path of
its own outside every project: `GET /api/softwares`. Until that route lands the list lives in the client. The engine
registry gives versions for three softwares today (`biosteam`, `kinetics`, `train`), and for the rest "what is inside"
is the list's own text.

A new software joins in up to three steps. One entry places it on its shelf. A software that computes registers as an
engine (ADR-015): it enters the lock, passes `conform` and the licence check, and the service restarts. A software with a
screen of its own adds that screen and a build.

### 2.9 Two passes

- **Pass 1a, a move and new words.** The Directory's Working view at its address. The two links on the map's bar and
  the shell's bar. The rail's two groups. The crumb's last part. Find's rows for All runs and Model files. Intake's Your
  work, with `/projects` forwarding. Set aside. The words of section 2.5. All of it is work in the client.
- **Pass 1b, the structure.** One bar shared by the map and the shell, with Find, the keys, Help and the tour lifted out
  of the shell so they work on the map. Softwares usable with nothing kept (section 2.7), which is the largest item.
  The phone's frame. The By scale view and the one list, then the service's route.

## 3. Suggestion 2: a tool opens on the thing in hand

![A selected area lists the softwares that can take it](ui-reform/3-open-on-the-thing.png)

### 3.1 The paper's instruments, under their own names

The paper says: "Probe would let the engineer select the figure for annual output and ask where it came from. Tracer
would follow it back to the document that supplied it and forward to every calculation and report known to rely on it."

| Instrument | What it does | Stands today as |
|---|---|---|
| **Probe** | The act: press any figure, on either ladder, and ask where it came from. It opens the figure's Tracer. | A press on a value on the sheet; a press on a figure on the map |
| **Tracer** | The path, in one panel with two labelled directions: "Back to its source" and "Forward to what relies on it" | The Trace panel on the sheet, which holds both directions; the figure page with "Used by" on the map |
| **Relate** | How two things are related | The sheet's tool called Probe |
| **Ask** | Postdoc, with the place as its context | The dock on the sheet |
| **Question** | Raise a question or an objection beside the thing in hand | A question beside a figure, on the map |
| **Pin** | Keep the place, the question or the view | Pins on the sheet |

- The strip of instruments stands in the same order on every rung.
- On a public rung Probe, Tracer and Question work, since they read the published sources. Ask opens with its plain line
  (section 2.1). Relate and Pin show in place, each with its reason in words: "Pins are kept with your own work. Work on
  this model to keep one."
- Relate takes the key R. The key P passes to Probe after one release in which P shows both names.
- Tracer's forward reach is one record today. The atlas's review of what a revision made stale (C210) would widen it.
- The service's two tool names (`flowsheet_trace`, `flowsheet_probe`) move in the same pass, so Postdoc's tool cards
  and the screen say the same words.

### 3.2 "Open with"

A selected thing lists the softwares that can take it.

| The thing in hand | Opens | Handed over | Stands today |
|---|---|---|---|
| A plant's model | Proforma; All runs; Model files | The model and its run | Built |
| A separation area or unit | pureOS's Builder | The run | Built for a run (`src/screens/PureOSBuilder.tsx:198-204`). Naming the stream is new work. |
| A fermentation area or vessel | fermOS: Simulate, Vessel | The unit, its volume and its feed | Needs a join in the service. The values enter as inputs whose origin is the run (ADR-006). A person still chooses the rates, since fermOS's rates carry no default by rule. |
| A fermenter and its product | geneOS's yield ceiling | The product and the sugar | Needs a join through the strain and product catalogue and its other names. No typed field names a fermenter's organism today. |
| A stream or a value | BioRepo's records of the same quantity; Intake | The quantity and its unit | Needs one more word in the address |
| A published figure | Its Tracer; the questions beside it | The figure | Built on the map |

- Each software reads one more part of its address, `on=`, which carries the record and the service's name for the thing.
- The software's heading then reads "Working on", with the model, the area and the unit, and a button "Show in the
  Continuum" that flies to that rung.
- A row in the Directory offers "Open on" the model in hand.
- The sheet takes a deep address today and discards it after landing (`src/screens/SheetScreen.tsx:82`). Keeping it lets
  a link land where it was made.

### 3.3 Your work, in a person's own words

- **One door at a plant's model: "Work on this model".** It opens the model for change. The work is made at the first
  change or the first thing kept, and the person's name is asked then, once. An idle press makes nothing.
- **Where work on that plant exists**, the door reads "Go on with your work of 27 Dec", with "Begin another" as a smaller
  link beneath it.
- **The work carries its model's name**, "Corn stover → Ethanol", with a line "opened from this plant's page". The
  sentence "A general model that describes no facility" stays beside it. The paper asks that a visitor always know where
  the public record ends.
- **The plant's panel shows "Your work here: 27 Dec, 3 runs. Go on".** For that, the door keeps the two reference words
  (the plant and its edition) that "Start a study here" keeps today.
- **A software opened cold from the Directory** keeps into one standing work named for the person.
- **Two doors stay on the map**, each a line in a panel. At a plant with no library model and at an empty place: "Work
  here". On the "Making X in Y" page: "Work on this question", the paper's closing scene.
- **Intake's Your work is the complete list.** Each row gives the name, what the work was begun from, its runs and the
  day it was last opened, with Open, Rename, Set aside and Take away.
- **The service stores each work as a project** (ADR-005). Five controls make one today under four wordings: "Start a
  study here", "Place a study", "Open as my own study", "Explore an example model", "Start a study with this question".
- **Words.** "Study" on the map becomes "your work". Proforma's "Studies" becomes "All runs". The sheet's drawer reads
  "Runs of this plant".

Two additions to the service make the list livable. **Rename** is a new write under `/api/projects`, kept in the audit;
the address keeps its first name. **Set aside** is a mark in the settings the projects table already holds, honoured by
the list, the map's places, the rule that opens the one work a service holds, and the two MCP servers. Nothing is
deleted, since deleting a person's rows on a live instance is a stop condition.

## 4. Suggestion 3: the record goes with the thing

![A model's Record beside its drawing, and the When control](ui-reform/4-the-record.png)

The paper asks for four more things. A change of season counts as much as a change of scale. Who checked the arithmetic, who examined the assumptions and how the prediction fared stand beside the claim.
A class receives a case as it stood on a day. An engineer leaves with the model. Most of the parts exist today, and
this suggestion attaches them to the thing in view.

### 4.1 When

A control in the bar, beside the crumb: the month, in twelve steps, and the as-of day. Both ride in the address on every
rung, cross between the two homes, and travel into a person's work as a label. A rung with no monthly record says "no
monthly record at this rung". Today the month lives in the Water view and the as-of day on the map.

### 4.2 Record

Every plant, model, run and figure gains one Record with three parts.

1. **Sources.** Probe and Tracer for the thing: where its figures came from and what relies on them.
2. **Judgments.** Who repeated the arithmetic. Who examined the assumptions. How the prediction fared against what was
   measured. Each line names a person and a day. Open questions show beside the claim they concern.
3. **Take away.** One control: the model's file, the run's export package, the case file. Each says what it holds and
   the rights it carries. No name is asked.

On the map the Record is a tab of the plant's case page. On the sheet it is a tab of the Inspector. In All runs it is
each run's page. What comes from the public record and what comes from a person's own work stand in two bands that share
no number (ADR-022, ADR-024).

### 4.3 Hold the outcome

The paper's classroom move. An instructor opens a case as of a day. Each student locks a prediction. The instructor then
opens the later record. On screen it is one button on a case's Record, "Teach from this case".

### 4.4 What stands today, and what each part needs

| Part | Stands today | Needs |
|---|---|---|
| When: the month | The Water view, month by month | The control in the bar, and the label carried across |
| When: the as-of day | The map's as-of control | The same control on the board and the model, and the label in a person's work |
| Sources | The Trace panel on the sheet; figure pages with "Used by" on the map | One name and one place |
| Judgments: the arithmetic | A run replays within tolerance | A line on the Record: "replayed by a named person on a day" |
| Judgments: the assumptions | Review queue decisions; questions beside figures | A place beside the claim on both ladders |
| Judgments: prediction against experience | Runbooks' lock; Readings; the Prediction ledger | A link from the model's Record |
| Objections with a reviewer's reply; who checked what across people | | Accounts, which wait under ADR-005. Shown as Planned. |
| Take away | The export package; a model's file; a case file on the map | One control, and a line of rights |
| Hold the outcome | A case as of a day; the lock | The join between them. Shown as Planned. |

The When control and the gathering of the Record are work in the client over what the service holds today. The Planned
rows need new rows in the service and, for two of them, accounts.

## 5. Decisions for the owner

**1. The reading of "before IGASE".** The paper names Postdoc, uses Guild for the institution, and names none of the
other ten entries of the More menu. The note calls them "the softwares that exist within the framework". This paper reads
the instruction as applying to the framings of the earlier visions: the project as the home, the study as the container,
and the laboratory's training. Each entry of the screenshot, with its suggested course:

| Entry | Suggested course | Agreed? |
|---|---|---|
| Project overview | Leaves. Its trace of tool calls moves to Postdoc's page. | |
| Intake | Stays. Opens on documents coming in. Gains Model files and Your work. | |
| BioRepo | Stays, under Sources and records. | |
| Postdoc | Stays. Ask stands in the bar on every screen. | |
| geneOS | Stays on the Organism shelf, marked Partly built. | |
| fermOS | Stays on the Unit operation shelf. | |
| pureOS | Stays on the Unit operation shelf. Its product classes of the protein years are corrected on screen. | |
| Proforma | Stays on the Plant shelf. Its Studies page becomes All runs, a software of its own. | |
| Runbooks | Split. The plan and its lock, Readings and the Prediction ledger stay. Protocols is set aside. The board's three empty columns and its compute, cache and patent panels leave the page. | |
| Primer | Set aside for now. | |
| Guild | Split. Its first tab stays as Review queue. Matrix, People, Skills and Checks are set aside. The words "Guild of Applied Life" leave. | |
| Catalogues | Split. Strains and products stay. Skills and lessons are set aside. | |

**2. How far "remove" goes.** Suggested: set aside (section 2.6), which changes no screen and breaks no rule. A second
course lists the set in one row of the Directory, "Laboratory", that opens a page of its own. A third course takes the
set out of the tree. It breaks two requirements of the working guidance, the walk through those screens, and the proof's
measured scenario, whose value is a reading at the bench.

**3. Names in the frame.** `Continuum` and `Directory`, with "the collection" for the list of reference plants. The
softwares keep their names with a plain line beneath, as today. The other course leads each row with plain words and
carries the name second.

**4. The instruments' names.** Trace becomes Tracer. Today's Probe becomes Relate. Probe becomes the press on a figure.

**5. The word Guild.** Suggested: it names the institution of the paper, and the tool's first tab reads Review queue.

**6. What Postdoc may read.** May Postdoc read the map's public tables and statements when a person asks on a public
page? This joins the question still open from the industry map: may a public figure be carried into a person's own
work (ADR-024). Both need a clear yes.

**7. The first screen for a returning person.** Suggested: the Continuum for everyone, with the two links remembering
where each side was left.

**8. Which suggestions, and in what order.** Suggested: all three, in the order of section 6.

## 6. Order of work, and a test of success

1. Suggestion 1, pass 1a, then pass 1b.
2. Suggestion 2: the instruments' names and Your work, then "Open with".
3. Suggestion 3: When and the Record, then Hold the outcome.

Each step leaves the application whole, with `pnpm verify` and `pnpm prove` green.

**A test in the paper's own terms.** A person new to a kept case opens it through the new frame, reproduces a
figure, takes one new piece of evidence, revises, and finds what relied on the old figure, with no help. The walk is
timed at 1440 and at 390 pixels, before the reform and after each step.

## Appendix A. What stands today

Read from the code on `origin/main` at `67035be` and from captures of the built application at 1440 and 390 pixels wide.

1. **Two frames.** The map at the bare address has a bar of its own: the mark, a field that finds a plant, a good or a
   country, and `Projects` (`src/atlas/Atlas.tsx:191-205`). Every other screen stands in the shell, a rail and a top bar
   (`src/components/Shell.tsx`). The two frames share the mark.
2. **The first screen names no tool.** The ways on from the map are `Projects`, `Resume <name>` once the browser
   remembers a project, and `Place a study` at the foot.
3. **In the shell the eleven tools sit behind `More`.** The rail's five other places (Sheet, Streams, Runs, Sources,
   Pins) belong to one screen, the sheet (`Shell.tsx:64-70`).
4. **A phone has no rail.** Under 768 pixels the rail is hidden and nothing stands in for it (`Shell.tsx:83`). On a phone
   a person reaches a tool through Find.
5. **The tools are listed six times under differing labels**: the More menu, a band of eleven cards headed "The
   destinations" on `/projects` (`src/screens/Home.tsx:814-871`), the band "Start something" beneath it, a row of chips on
   the Project overview, the Architecture page, and Find. The band of cards draws while a project is open, and five of
   its eleven live lines are fixed words.
6. **All runs and the flowsheet files stand in neither the More menu nor Find.** All runs is `/proforma/studies`: every
   run of every engine, and the export package. The overview's row of chips is the one list that names them.
7. **The Continuum is two ladders in code.**
   - *The public zoom* (`src/atlas/`) runs World, Markets, Industry, Supply, Plant, Step, Model, Unit, Inside. Each rung
     down to a unit has an address, and no rung belongs to a project. Its figures carry Source and "Used by".
   - *A person's own zoom* (`src/workspace/`) runs the sheet, an area or loop, a unit or value, and on down to trays. The
     browser remembers where a person stands on it. Trace, Probe, Pin and the Postdoc dock stand there.
   - No rung of either ladder opens geneOS, fermOS or pureOS.
8. **The paper's names and the screen's names differ.** The sheet's Trace panel is the paper's Tracer: it holds the way
   back and, under "What rests on it", the way forward (`src/workspace/TracePanel.tsx:321-323`). The sheet's Probe asks
   how two things are related. The words IGASE, Continuum and Tracer stand nowhere in `src/`.
9. **"Project" and "study" stand in 380 strings a person can read, across 98 files.** On primary controls they are few:
   the map's `Projects` and `Place a study`, the bar's project chip and its "No project open", six titles on the rail,
   and the tab's title.
10. **"Study" means two things on screen**: a place a person keeps on the map, which is a project underneath (ADR-021),
    and Proforma's Studies page of runs, scenarios and comparisons.
11. **A person who presses a tool with nothing open sees a card, "No project is open", above an empty screen**
    (`src/components/ProjectSwitch.tsx:117-133`). This happens when the service holds several projects and the browser
    remembers none. A service that holds one project opens it unasked.
12. **The service files everything under a project.** 136 of its 143 operations name one (ADR-005). No route renames,
    hides, merges or deletes a project. Three softwares are engines behind the engine contract (ADR-015): `biosteam`
    for the plant and Proforma, `kinetics` for fermOS, `train` for pureOS. geneOS computes on COBRApy outside the
    contract. Postdoc holds 51 tools.

## Appendix B. Three layers of vision in the interface

The definition is this paper's own, since the repository's records are silent on the phrase "before IGASE".

- **The laboratory.** An operating system for a laboratory's programme: the bench, a ledger of who is competent to
  verify, lessons for operators, protocols, and invented names with a line of gloss under each.
- **The project.** The October papers: a person leads a project, Postdoc coordinates, and the home is "a conversation
  with Postdoc in a chosen project". Project and Study are the containers.
- **The Continuum.** The map, five reference plants, the views of an industry, a case as of a day, and the IGASE paper.

## Appendix C. For the builder

**Records before anything lands.** One new record, ADR-025. It restates ADR-009 (whose revisit condition is "a design
pass after alpha 2.0"), ADR-019 (the frame, "its overview at `/overview`"), ADR-021 (the first screen, "the projects
stand at `/projects`") and ADR-022 (the one way on, for the two reference words of section 3.3). It adds a note to
ADR-005 for the routes outside a project: `GET /api/softwares`, and the rename and set-aside writes. Retiring the
overview departs from the execution prompt's section 8.5 and takes a line in `docs/PROGRESS.md`.

**What the guidance test asks** (`core/tests/test_guidance.py:47-57`): a file `docs/decisions/ADR-025-*.md` with the
headings "Decision" and "Revisit condition"; `RECORDS = range(0, 26)`; and one new line under "Architecture decisions"
whose last-named record is ADR-025, with every existing line keeping its own last-named record.

**Requirements that need the owner's word.** "Keep Guild, Primer, Deposition and the kinetics families as they are".
Set aside changes no screen, and removing the words "Guild of Applied Life" touches Guild's heading. "A project's
catalogues have a screen at `/catalogues`": the screen keeps its address.

**Kept as written.** The loopback bind and `guard.py`. No licence choice. No seeded science beyond the map's three
exceptions. Generated files regenerated. The bench's takeover with its header. Guild's personnel data out of git. The
project scope of every route that exists today.

**No stop condition is touched.** Nothing is deleted, no exposure widens, no key or licence changes, and nothing spends.

**Checks that move with the frame.**

- `scripts/check-state.ts`, a stage of verify: rail destinations as named components (`:1726-1728`), back-link labels
  (`:1738-1751`), `/projects`, `/settings` and `/overview` as screens (`:4283-4287`), the link to `/settings/corpus` in two
  named files (`:4355`).
- `scripts/smoke.ts`: it walks `RAIL` (`:69`), asserts a project switch on every screen (`:248-250`), and fails the map
  on a rail or on the words "your name" (`:196-214`).
- `scripts/walk.ts`: `/overview` and its trace cards (`:197-210`). Proof step 9 runs this walk.
- `scripts/check-flowsheet.ts`, `scripts/atlas-cases/study.ts` and `pages.ts`, run by hand.
- `core/tests/test_openapi.py:25-27` for each new route, with `pnpm gen:api`.
- `pnpm gen:components` in every pass, since `COMPONENTS.md` lists the files under `src/`. `pnpm gen:tools` when the two
  tool names move.

**Files, by suggestion.**

- Suggestion 1: `src/components/Shell.tsx`, `src/atlas/Atlas.tsx`, `src/atlas/pages/atlas.css`, a new
  `src/screens/Directory.tsx` from the two bands of `src/screens/Home.tsx`, `src/components/HomeStart.tsx`,
  `src/components/ProjectSwitch.tsx`, `src/router.tsx:37`, `src/lib/project.ts:41`, `src/data/nav.ts`,
  `src/data/shortcuts.ts`, `src/components/CommandPalette.tsx`, `src/components/GuidedTour.tsx`, `src/screens/Intake.tsx`,
  `src/screens/ProjectHome.tsx`, `src/App.tsx`, `src/store.ts:1156-1213`, `src/styles.css`; later
  `core/openferment_core/api.py` for the one route.
- Suggestion 2: `src/workspace/` (the strip, the list "Open with", the address beneath the sheet), `src/atlas/site/`
  (the door), the heading of each software's screens, `src/lib/startStudy.ts`, `src/screens/Intake.tsx`, the tool
  registry for the two names, and two writes in `core/openferment_core/api.py`.
- Suggestion 3: the bar (When), `src/atlas/pages/AsOf.tsx`, `src/atlas/pages/CasePage.tsx`, `src/workspace/Inspector.tsx`,
  the run page of All runs, `src/atlas/pages/TakeAway.tsx`.

**The frame for people who use a keyboard or a screen reader.** A link "Skip to the page" comes first. The two homes
are links that carry `aria-current`. On a change of address the page's heading takes focus and the tab's title follows.
Each navigation group carries a label. The lit link shows its state by a filled ground and an underline as well as by
its colour.
