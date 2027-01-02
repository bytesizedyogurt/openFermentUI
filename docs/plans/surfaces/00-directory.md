# The registry and the Directory

The Directory becomes the index of the whole application: 13 cards, each listing its views as links and its planned
surfaces as rows marked “Planned”. Everything fits one 1,440 by 900 screen. A person decides where to go, and sees what
will come.

![The Directory](directory.png)

The picture shows the Directory once every card of this plan is done. The count 12 is an example.

## What a person sees

Four columns, with no group headings. Each card has an icon, a name, one line on what a person does there, then its rows.

| Column | Cards, in order |
| --- | --- |
| 1 | Map, Flowsheet, Engines |
| 2 | Intake, BioRepo, Postdoc, Runbooks |
| 3 | Proforma, All runs, fermOS |
| 4 | geneOS, pureOS, Guild |

- **The head of a card** is a link to the card’s address. Its line takes a second line where the column is narrow.
- **A working view** is a link, 26 px high, in the text colour. A count that asks for action stands at its right:
  “12 waiting” beside Review queue, “2 records changed” beside Results to recheck. No count is drawn at zero.
- **A planned surface** is a button, 26 px high, in the quiet colour, with a dashed ring in the gutter, the word
  “Planned” and a chevron at the right. A press opens three lines under the row, in a dashed box:
  - what it will do (`does`);
  - “Use now:” and links to the views that do part of the job (`now`). This line is left out where nothing does;
  - “Waiting for:” and what it needs (`needs`), joined with “, ”.
- One row is open at a time. Its address is `/planned/<slug>`, so a planned surface can be linked and found.
- Under 1,280 px the four columns become two: columns 1 and 3, then 2 and 4.
- With no project open the notice `NoProject` stands under the title, as today.

The dashed ring and the word are the only mark of planned work. It appears in the Directory and in Find. No drawing, tab
or tool strip carries it.

## The registry

`src/data/nav.ts` keeps one entry for each card, view and planned surface:

```ts
interface Surface {
  label: string;
  to: string;
  /** What a person does there, in one line. */
  does: string;
  /** Other words a person looks for it by. */
  aliases: string[];
}
/** A card of the Directory. */
export interface Tool extends Surface { state: 'working'; icon: LucideIcon; column: 1 | 2 | 3 | 4 }
/** A screen inside a tool, listed on the card at `in`. */
export interface View extends Surface { state: 'working'; in: string }
/** A surface with no screen yet. */
export interface Planned extends Surface {
  state: 'planned';
  in: string;
  /** Working views that do part of its job. */
  now: string[];
  /** What must exist before it can be built. */
  needs: [string, ...string[]];
}
export const TOOLS: Tool[] = [/* … */];
export const VIEWS: View[] = [/* … */];
export const HELD: Planned[] = [/* … */];
```

Two addresses need care. `/` is the world map and belongs to no project. `/sheet` is the open project’s flowsheet.

```ts
/** A registry address as a link, inside the open project unless it belongs to none. */
export function linkTo(to: string, project: string | null): string {
  if (!project && to.startsWith('/sheet')) return `#${PROJECTS}`;
  if (to === '/sheet') return `#/p/${encodeURIComponent(project!)}`;
  return `#${project && to !== '/' && !outside(to) ? `/p/${encodeURIComponent(project)}` : ''}${to}`;
}
/** The card a path is under: the longest registry address that holds it, then the card that lists it. */
export function cardOf(path: string): Tool | undefined
```

`cardOf` reads `TOOLS` and `VIEWS`. An address holds a path that equals it or that starts with it and a slash, so `/` holds only
itself. `/proforma/runs/…` and `/proforma/comparisons/…` belong to All runs, which lists them.

A screen opens a `linkTo` address as a link, or by setting `window.location.hash`. `navigate('#/')` opens the project’s
flowsheet, because `navigate` puts the open project into every address.

### Cards

| Card | Address | Line | New aliases |
| --- | --- | --- | --- |
| Map | `/` | Documented plants, their supply and markets | world, atlas, places, sites, earth, locations |
| Flowsheet | `/sheet` | The plant of the open project | sheet, drawing, process flow diagram, pfd, home, start |
| Intake | `/intake/ingest` | Add documents and flowsheet files | pdf, add a paper |
| BioRepo | `/biorepo` | Papers and computed results | literature |
| Postdoc | `/postdoc` | Questions and their cited answers | question, llm |
| Runbooks | `/runbooks` | Lock predictions and compare the outcome | experiment, bench |
| Proforma | `/proforma` | Cost a plant and run library plants | price, selling price, capital cost, operating cost, mesp, msp, capex, opex, techno-economic analysis, tea |
| All runs | `/proforma/studies` | Every run in the project, and the export | history of runs |
| fermOS | `/fermos` | Fit and forecast a fermentation | titre |
| geneOS | `/geneos` | Strains and their maximum yields | microbe |
| pureOS | `/pureos` | Build a downstream train and run it | separation |
| Guild | `/guild` | People, skills and review | team |

Keep the aliases each entry has now, with four changes, so that a word finds the screen it means:

- Proforma loses “cost”, which the results of a run answer better.
- Vessel loses “bioreactor” and gains “fermenter size”, so “bioreactor” opens fermOS. Find reads fermenter, fermentor and
  bioreactor as one word.
- All runs loses “comparisons” and “studies” when Comparisons joins (`04-all-runs.md`) and Studies has its own row.
- Guild loses “review”, “triage” and “unverified”, which go to Review queue.

Engines joins as the thirteenth card in `07-engines.md`.

### Views

| Card | Views after D-1 | Joined later by |
| --- | --- | --- |
| Map | Goods | |
| Flowsheet | | Stream table, Equipment list, Run history (`06-flowsheet.md`) |
| Intake | Extracted values, Extraction scores, Flowsheet files, Projects | |
| BioRepo | Search the papers, Computed results | |
| Postdoc | | Answers in this project (`08-answers.md`) |
| Runbooks | Protocols, Depositions, Prediction ledger | |
| Proforma | | Input at a target price (`05-target-price.md`) |
| All runs | | Comparisons, Result ranges, Results to recheck, Check an export (`04-all-runs.md`) |
| fermOS | Forecast, Simulate, Vessel, Broth properties | |
| geneOS | Strains, Maximum yield, Edit strains, Edit products | |
| pureOS | New train | |
| Guild | Review queue, Skills matrix, Lessons, Edit skills, Edit lessons | Decision log, People, Skills, Checks, Activity (`03-guild.md`) |

D-1 adds seven of them. Their screens work today, and no menu lists them.

| View | Card | Address | Line | Other words |
| --- | --- | --- | --- | --- |
| Goods | Map | `/good` | Producers, exporters and importers of each good | trade, commodity, exporters, importers |
| Protocols | Runbooks | `/runbooks/protocols` | Write a bench protocol, keep its versions and run it | method, procedure, sop |
| Review queue | Guild | `/guild` | Check an extracted value against its source | review, triage, unverified |
| Skills matrix | Guild | `/guild/matrix` | See who can run a protocol | matrix, competence, training matrix |
| Lessons | Guild | `/primer` | Read a lesson, follow a path and practise | primer, learn, training, practice, my path |
| Edit skills | Guild | `/catalogues/skills` | Add a skill and set its policy | skill catalogue |
| Edit lessons | Guild | `/catalogues/lessons` | Add a lesson and its questions | lesson catalogue |

Review queue shares its address with the Guild card, because that card opens on it. Every other address is used once.

### Planned surfaces

The 16 entries that stay planned, with their cards, links and needs, are in [`10-planned.md`](10-planned.md).

## Cards

### D-1 Give each registry entry its card

- **After:** nothing
- **Files:** `src/data/nav.ts`, `src/components/CommandPalette.tsx`, `src/screens/Directory.tsx`, `scripts/check-state.ts`,
  `scripts/gen-surfaces.ts`, `scripts/smoke.ts`; generated: `docs/SURFACES.md`

**Steps.**

1. In `nav.ts`, add `in` to every `VIEWS` and `HELD` entry, `column` to every `TOOLS` entry, and `aliases` and `now` to every
   `HELD` entry, from the tables above and in `10-planned.md`. Keep `home`, `kind`, `group`, `slot` and `today` for this
   card; D-3 removes them.
2. Add the cards Map and Flowsheet, each with `group: 'Model'` while the present Directory draws by group. Rename the card
   “Review queue” to “Guild”. Add the seven views of the second table. Order `TOOLS` by column.
3. Remove the three set-aside entries (Protocols, Primer, Guild) from `HELD`: step 2 lists their screens. `HELD` then holds
   planned surfaces only. Remove `'set-aside'` from the type, from `gen-surfaces.ts`, and from `ALSO` in `smoke.ts`, with its
   rows for `/catalogues/skills` and `/catalogues/lessons`. In `check-state.ts` the check reads “a planned surface states no
   number”. The redirects from `/learn`, `/review` and `/protocols` stay.
4. The five planned entries that other files will build keep their `/planned` addresses. What changed and Check an exported
   study get `in: '/proforma/studies'`; Break-even price `in: '/proforma'`; Standards and Installed engines
   `in: '/sheet'` until `07-engines.md` adds their card.
5. Add `linkTo` and `cardOf`. Import `outside` from `@/lib/project`.
6. `placeNamed` returns a view’s label before a card’s where the two share an address, so `/guild` is “Review queue”. `App`
   asks it for `/sheet` when the path is `/` inside a project; otherwise the flowsheet’s title would read “Map”.
7. In `gen-surfaces.ts`, write one table per card: the card, its views, then its planned surfaces with “Use now” and
   “Waiting for”.
8. In `check-state.ts`, replace the check of names and addresses with these:
   - each label is used once;
   - each address is used once, except a view at its own card’s address;
   - every `in` is the address of a card;
   - every `now` is the address of a card or a view, or an address under `/settings`;
   - a planned surface keeps an address under `/planned` and states no number in `does` and `needs`;
   - `cardOf` gives Map for `/`, All runs for `/proforma/runs/x`, Proforma for `/proforma/scenario/x`, and Guild for
     `/primer/x`.
9. `10-planned.md` links Accounts and permissions to `/settings/corpus`. The check “one dialog asks for a name” in
   `check-state.ts` lists the files that hold that address: add `data/nav.ts`.
10. In `smoke.ts`, leave `/`, `/sheet` and `/good` out of `SCREENS`: they belong to the map and the flowsheet, which have cases of
    their own there. Add `/good` to `MAPS`, where its page draws `chain-panel`.
11. In `CommandPalette.tsx`, remove the rows `n-sheet` and `n-map`, and open a registry row by its `linkTo` address as the section
    above says. F-3 deletes the file later. In `Directory.tsx`, give each card `href={linkTo(tool.to, project)}`.

**Done when.** `pnpm gen:surfaces && pnpm typecheck && pnpm check:state` pass, and `pnpm build && pnpm smoke` passes. In the
running application the cards Map and Flowsheet open the world and the project’s plant, from the Directory and from Find.

### D-2 Draw the Directory as an index

- **After:** D-1
- **Files:** `src/screens/Directory.tsx`, `src/App.tsx`, `src/router.tsx`, `src/lib/project.ts`, `scripts/smoke.ts`

**Steps.**

1. Rewrite `Directory.tsx` as `Directory({ open }: { open?: string })`. Keep `data-testid="directory"` and, on each card’s
   head link, `data-testid="tool-card"`, because the walk and the flowsheet check press a card by its name. A view’s link is
   `data-testid="view-row"`, a planned row `data-testid="planned-row"`.
2. Lay out with `grid gap-3 items-start grid-cols-2 xl:grid-cols-4`. Each column is a flex column of its cards. Below 1,280 px
   columns 3 and 4 fall under 1 and 2, so the first two columns of the small window read 1 over 3 and 2 over 4.
3. Export `PlannedRow` from the same file: a button with `aria-expanded` and `aria-controls`. A press goes to the row’s
   address, or back to `/directory` when it is open, and replaces the address, so Back leaves the Directory. `navigate` scrolls
   the page to its top; give it an option `still: true` that leaves the scroll as it is, and use it here.
4. On arrival at `/planned/<slug>`, scroll the open row into view with `block: 'nearest'` and give it the focus.
5. In `App.tsx`, both `directory` and `planned` draw `<Directory open={…} />`, under one `ScreenBoundary` key, so opening a row
   keeps the page that is there. An unknown `/planned/…` address draws the Directory with no row open. `widthOf` gives both
   `wide`. Remove the `planned` branch in the default case. The browser tab names the open row (`plannedAt`), otherwise
   “Directory”.
6. In `project.ts`, add `planned` to the addresses `outside` accepts, so opening a row keeps the address form.
7. In `smoke.ts`, replace `plannedView`. Open the Directory once: one `tool-card` per `TOOLS`, one `view-row` per `VIEWS`,
   one `planned-row` per `HELD`. Then open every planned address: its row is expanded and shows `does` and “Waiting for:”.
8. Leave the foot of the page (Settings and Keyboard shortcuts) as it is. G-6 in `03-guild.md` gives the shortcuts a place in
   Settings and removes it.
9. A count comes from the store or from a hook that reads once: Review queue from the expression `Directory.tsx` uses now,
   Results to recheck from `useRecheck()` (A-7 in `04-all-runs.md` writes it, and A-11 adds the count).

**Done when.** At 1,440 by 900, with every row closed, the last card ends above the foot of the window
(`getBoundingClientRect().bottom` of each `tool-card`’s card is under 900). `pnpm typecheck`, `pnpm check:state`,
`pnpm build && pnpm smoke` pass. A screenshot at 1,440 and one at 1,280 show no name cut off. A press on a planned row
far down the page leaves the page where it is.

### D-3 Remove the older marks of planned work

- **After:** D-2
- **Files (deletions):** `src/screens/Planned.tsx`, `src/components/PlannedCard.tsx`; their uses in `src/workspace/Chrome.tsx`,
  `src/atlas/site/SiteStage.tsx`, `src/components/OwnerTabs.tsx`, `src/screens/Settings.tsx`, `src/screens/SettingsKit.tsx`;
  `src/workspace/scale/Paths.tsx`; the switch in `src/store.ts` and `src/lib/durable.ts`; the old fields in `src/data/nav.ts`; the words that
  read them in `src/App.tsx` and `src/screens/Directory.tsx`

**Steps.**

1. Find each use with `git grep -nE "PlannedCard|PlannedTools|plannedWords|ui\.planned|showsPlanned|'planned'" -- src scripts`.
2. Delete both files, the `planned` field of `OwnerTab` with the branch that draws it, the Settings switch with its
   section, `ui.planned`, and `'planned'` from the `Switch` type.
3. In the interface kit draw `PlannedRow` in the row named “Planned”.
4. Delete `home`, `kind`, `group`, `slot`, `today`, `GROUPS`, `plannedWords` and every icon a view or planned entry no
   longer uses.
5. Run `pnpm gen:surfaces` and `pnpm gen:components`.

**Done when.** The `git grep` above finds only `state: 'planned'` in the registry and the address segment `'planned'` in `App.tsx`
and `project.ts`. `pnpm typecheck`, `pnpm check:state`, `pnpm build && pnpm smoke` pass.
