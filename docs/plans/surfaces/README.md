# One bar, one Find, and every surface in the Directory

This plan finishes the interface of openFerment. A person goes anywhere from one bar, finds any value by typing it, and sees
every surface of the application on one page, the planned ones included.

It is written for one coordinating session that hands one card at a time to a small agent. A card names its files, its steps
and the check that shows it is done. The application code is unchanged by this plan. The cards were checked against the code
at commit `0cfceca2`. Where a line has moved, find the code by its name.

## What a person sees at the end

![The bar on seven screens](bar.png)

- **The bar** holds Continuum, Directory, Guild and Settings, then the open project, then the path to where the person stands,
  then Find at the far right. It is the same on every screen and stays still. `01-bar.md`
- **Find** reaches units, streams, values, runs, plants, papers, tools and commands, and shows each value with its unit.
  `02-find.md`

![Find on the flowsheet](find-price.png)

- **The Directory** lists 13 tools with their views on one screen. 16 planned surfaces stand on the cards they belong to,
  marked “Planned”, each with what it will do, what to use now and what it waits for. `00-directory.md`, `10-planned.md`

![The Directory](directory.png)

- **Six working screens that no menu lists today join the Directory**: Goods, Protocols, Skills matrix, Lessons, Edit skills and
  Edit lessons.
- **Five planned surfaces become working screens**: Results to recheck, Check an export, Input at a target price, Engines and
  Specifications.
- **Seven new views do part of a planned surface’s job**: Comparisons, Result ranges, Run history, Equipment list, Answers in
  this project, Decision log and Activity. The planned row links to them under “Use now”.

The counts in the pictures are examples. The flows, costs and prices come from a run of the test project.

## Files

| File | What it holds | Cards |
| --- | --- | --- |
| [`00-directory.md`](00-directory.md) | The registry and the Directory | D-1 to D-3 |
| [`01-bar.md`](01-bar.md) | The bar, the project switch and the path | B-1 to B-6 |
| [`02-find.md`](02-find.md) | Find | F-1 to F-6 |
| [`03-guild.md`](03-guild.md) | Guild, Settings and the remaining tabs | G-1 to G-11 |
| [`04-all-runs.md`](04-all-runs.md) | Comparisons, ranges, rechecks, exports | A-1 to A-11 |
| [`05-target-price.md`](05-target-price.md) | Input at a target price | P-1 to P-6 |
| [`06-flowsheet.md`](06-flowsheet.md) | Stream table, equipment list, run history | H-1 to H-8 |
| [`07-engines.md`](07-engines.md) | Engines and specifications | E-1 to E-5 |
| [`08-answers.md`](08-answers.md) | Answers in this project | Q-1 to Q-3 |
| [`09-map.md`](09-map.md) | Figures and places on the map | M-1 to M-3 |
| [`10-planned.md`](10-planned.md) | The 16 surfaces that stay planned, and why | none |

## Rules for every card

1. Read `CLAUDE.md`. Its rules hold here.
2. Change the files the card lists and the generated files its steps name. Where a test id or an address changes, change the
   scripts that read it in the same commit.
3. Show what the service or the record holds. An empty list says “No … yet” and gives the next step. Type no sample value, no
   count and no scientific value into code, fixtures or registry text.
4. Every control does something. A working screen says what it shows. Missing features, decisions and plans are named in the
   Directory alone, and a dashed ring with the word “Planned” appears there and in Find alone.
5. A planned surface leaves the planned list when its screen does what its `does` line says. A view that does part of the job
   ships under the plain name of what it shows, and its address joins the planned row’s `now`.
6. Use the quantity’s name, value and unit together, with the sign and the basis where they matter.
7. Write for a desktop window, 1,024 px wide and up.
8. Leave these unbuilt: proposed changes inside Postdoc’s answers, a `ProposedChange` type, an `on` field on `AskContext`, an
   influence tool for Postdoc. Leave `src/workspace/ProposedChanges.tsx` as it is. Every map figure stays on the map
   (ADR-024).
9. Stop and report before any step that changes how keys are stored or read, changes `guard.py`, exposes the service beyond
   `127.0.0.1`, adds a dependency outside `core/licences.toml`, or deletes a person’s data.
10. Regenerate a generated file with its command: `pnpm gen:surfaces` after `nav.ts`, `pnpm gen:components` after adding a file
    under `src/` or `core/`, `pnpm gen:api` after a route, a model or a docstring. Settle a conflict in a generated file by
    running its command again.
11. Write a link inside the application as `href('/address')` from `@/router`, or `linkTo` for a registry address.
    `pnpm check:state` refuses a link typed as `#/…`, except the map’s own `#/`.
12. Outside `src/atlas/`, name no plant and write no path into `src/atlas/sites`, `src/atlas/land` or `src/atlas/chain`, even in a
    comment. `core/tests/test_no_seed.py` reads every file for them.
13. Reuse `PageHeader`, `Card`, `StateBlock`, `SectionTitle`, `OwnerTabs`, `DataTable`, `NoProject`, `ProjectRead`, and the clients
    in `src/lib/`. `COMPONENTS.md` lists them.
14. Words on screen, in docs and in commit messages say what is so, in plain sentences. Name a thing by what it is, and leave
    out constructions that set it against what it is not.
15. A test name gives the input and the expected result in ten words or fewer. A commit subject starts with a verb and is under
    70 characters. The card’s title is a good subject.
16. When a step and the code disagree, find the code by name. When it is still absent, stop and report what you found.

## Order of work

**First the frame, one card at a time:**

D-1, D-2, D-3, B-1, B-2, B-3, B-4, B-5, F-1, F-2, F-3, F-4, F-5, F-6, B-6.

The owner can use the bar after B-3, the Directory after D-3 and Find after F-3. Show the running application at each.

**Then the lanes.** Inside a lane, one card at a time in the order given. Up to three lanes run side by side.

| Lane | Cards in order | Suites when the lane is merged |
| --- | --- | --- |
| Engines and answers | E-1, E-2, E-3, E-4, E-5, Q-1, Q-2, Q-3 | `pnpm test:core`, `pnpm build && pnpm smoke` |
| Guild | G-7, G-11, G-1, G-2, G-3, G-4, G-5, G-6, G-8, G-9, G-10 | `pnpm test:core`, `pnpm check:guild`, `pnpm build && pnpm smoke` |
| All runs | A-1, A-2, A-3, A-4, A-5, A-6, A-7, A-8, A-9, A-10, A-11 | `pnpm test:core`, `pnpm build && pnpm smoke` |
| Price and flowsheet | P-1, P-2, P-3, P-4, P-5, P-6, H-1, H-2, H-3, H-4, H-5, H-6, H-7, H-8 | `pnpm test:core`, `pnpm build && pnpm check:flowsheet`, `pnpm smoke` |
| Map | M-1, M-2, M-3 | `pnpm build && pnpm check:atlas` |

One card in one lane waits for another lane: G-6 and G-8 use the file E-3 makes. After each lane, run F-6 again with the words
of its new views.

Cards marked “After: nothing” can start beside the frame, in a worktree of their own: A-1, A-4, A-6, A-7, A-9, E-1, E-2, E-3,
G-7, G-11, H-4, H-7, M-1, M-2, M-3, P-1, P-2, Q-1.

### Shared files

Several cards add a few lines to the same files: `src/App.tsx`, `src/data/nav.ts`, `src/data/tabs.ts`, `scripts/check-state.ts`,
`scripts/smoke.ts`, `core/openferment_core/api.py`, `core/openferment_core/models.py`. When two lanes are merged, keep the lines
of both. Then run the generators, `pnpm typecheck` and `pnpm check:state`.

### Running the work

1. Work on the branch `claude/surface-registry`. Give each lane that runs beside another its own branch and git worktree. A
   fresh worktree needs `pnpm install --frozen-lockfile`, and `cd core && uv sync --frozen --all-extras` before a card that
   edits `core/`.
2. Give each card to one agent with the brief below. Wait for its report before the next card of the same lane.
3. After each card, run `pnpm typecheck && pnpm check:state` and the card’s own check. Commit the card alone.
4. For a card that changes what a person sees, open the screen in a browser at 1,440 by 900 and look at it beside the picture
   or the table in the card’s file before the commit.
5. Run heavy suites one at a time. The build machine has four cores: `pnpm smoke`, `pnpm test:core`, `pnpm check:flowsheet` and
   `pnpm check:atlas` never run together.

### The brief for one card

> Do card `<ID>` in `docs/plans/surfaces/<file>`. First read “Rules for every card” in `docs/plans/surfaces/README.md` and
> everything above the cards in that file. Follow the steps as written. Run the commands under “Done when”. Commit with the
> card’s title as the subject. Report the files you changed, each command you ran with its result, and every place where the
> card disagreed with the code.

### Close

- **C-1. Record the result.** Update `docs/PROGRESS.md`: the count of tools, what works today, and the planned section. Keep it
  under 1,000 words. Run `cd core && uv run --all-extras pytest tests/test_guidance.py -q`.
- **C-2. Run every gate.** `pnpm verify`, then `pnpm build && pnpm prove`, `pnpm check:atlas` and `pnpm check:flowsheet`. Report a
  failed or skipped check first.
- **C-3. Remove this folder.** `CLAUDE.md` asks that a finished plan is deleted. Git keeps it.

Open a pull request when the owner asks for one. Merge on the owner’s word. Never force-push.

## Decisions for Sean

The plan takes a default for the first two, so no card waits for them.

1. **Guild** holds people, skills, lessons and the review queue. The count beside it is the values waiting for review.
2. **Continuum** is the visible name for the one scale that runs from the world map, through the flowsheet, to the inside of a
   unit.

These hold back planned surfaces. `10-planned.md` lists which.

3. **Accounts.** Should openFerment have a sign-in, and who may read or change a project? Four planned surfaces wait for this.
4. **A review.** May a person review a value they extracted or corrected, and how many names must sign?
5. **A study.** What should its record hold, and who may record its decision?
6. **A range for a plant run.** Which method should give it? Uncertainty waits for this.
7. **Map figures.** May a person copy a figure from the map into a scenario as their own assumption? ADR-024 says no today.
8. **Map data.** Which further plants and public datasets may be added, under which licences?
9. **Spending.** May a page show the day’s model spending? The total covers every project on the machine.
10. **Engine checks.** May a page start an engine’s checks? They create and drop a database, so the page shows the command.
11. **An exact target price.** Should the simulator solve for the input and save the result? Which plants, what bounds and what
    tolerance?

## Found on the way

- `GET /api/audit` returns who a proposed skill check names, which `GET /api/proposals` hides. G-11 closes it.
- `/guild?record=<id>` opens an empty queue once every value is decided. G-1 fixes it.
- Find’s row “Ask Postdoc” from a tool page sends the question at once and spends from the daily budget. F-3 puts the words in
  the question box.
- At the bench, `/` opens Find out of sight, and it appears over the next screen. B-5 fixes it.
- The corn stover plant’s fermenter R303 is recorded as 3,669 vessels of 0.9 m³, because `biorefineries` 2.35.1 passes the
  arguments of `size_batch` in an order `biosteam` 2.54.0 no longer has. Passed by name, the plant has 12 vessels of 4,001 m³,
  and its price goes from $0.659/kg to $0.687/kg. This needs its own change in the simulator’s worker before H-6 puts the count
  in a table.
