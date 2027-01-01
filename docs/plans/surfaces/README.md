# Show every surface

The Directory lists ten tools today. The registry in `src/data/nav.ts` holds 24 more surfaces: 21 planned and 3 set aside. A switch in Settings hides them. The owner wants every one of them on screen by default, each in a real form.

This folder is the plan. It is written for one coordinating session that hands one card at a time to a small agent. A card names at most four files, the exact steps, and a check that shows it is done.

Nothing in this plan was run. Seven readers read the code at commit `a0007c2e` and wrote the cards; line numbers are from that commit. Where a line has moved, find the code by its name.

## What the owner sees at the end

The Directory draws 34 cards under seven headings, with no switch: 13 tools, 9 views that keep a card, and 12 planned surfaces as dashed cards. Find lists all of them.

Each of the 24 surfaces takes one of three forms.

1. **Working.** The first form does part of the surface’s job with data the service already holds. The entry leaves the planned list and gets a solid card. Nine planned surfaces and the three set-aside ones end here.
2. **Planned, with today’s state.** The full surface waits on a decision or on new records. Its page keeps the four facts and gains a read-only section of what the project holds today. Seven surfaces end here.
3. **Planned, shown in place.** The surface belongs on the map. A read-only section appears where it will live, and its planned page says where to find it. Five surfaces end here.

| Surface | After this plan | Where it shows | Cards |
| --- | --- | --- | --- |
| Protocols | Working view | A tab on every Runbooks page | `00-frame.md`, R1 and R2 |
| Primer | Working tool | Its own card under People | `00-frame.md`, R3 and R4 |
| Guild | Working tool | Its own card under People | `00-frame.md`, R3 and R4 |
| Studies | Working view | A tab of All runs, `/proforma/studies/compared` | `01-studies.md` |
| What changed | Working view | A tab of All runs, `/proforma/studies/changed` | `02-what-changed.md` |
| Check an exported study | Working view | A tab of All runs, `/proforma/studies/check` | `03-export-check.md` |
| Standards | Working tool | `/standards` | `04-standards.md` |
| Installed engines | Working view | A tab of Standards, `/standards/engines` | `05-engines.md` |
| Model evaluation | Working view | A view of Postdoc, `/postdoc/evaluation` | `06-evaluation.md` |
| Signed review | Planned, with today’s state | Its page lists the review decisions the project holds | `07-signed-review.md` |
| Findings | Planned, with today’s state | Its page lists corrected values and kept comparisons | `08-findings.md` |
| Accounts and permissions | Planned, with today’s state | An Access section in Settings, drawn on its page too | `09-accounts.md` |
| More sites and industries | Planned, shown in place | A Coverage block under the map’s plant list | `10-more-sites.md` |
| Checks on a figure | Planned, shown in place | A Checks section on every figure’s page | `11-figure-checks.md` |
| Map figure as an assumption | Planned, shown in place | A Runs section on every figure’s page | `12-figure-to-scenario.md` |
| Regional capability | Planned, shown in place | A plant’s layers listed in the Layers menu | `13-regional-capability.md` |
| Site layout in three dimensions | Planned, shown in place | A Geometry table in the Layout lens | `14-site-layout.md` |
| Revision history | Working view | History in the flowsheet’s Runs drawer | `15-revision-history.md` |
| Uncertainty | Working view | A view of Proforma, `/proforma/uncertainty` | `16-uncertainty.md` |
| Break-even price | Working view | A view of Proforma, `/proforma/break-even` | `17-break-even.md` |
| Permits and operating history | Planned, with today’s state | Its page lists site data records; a unit’s panel gains a section | `18-operating-history.md` |
| Physical fit | Planned, with today’s state | An Equipment sizes table on its page and in the plant panel | `19-physical-fit.md` |
| Place and connect units | Planned, with today’s state | Its page lists unit types; a saved run links to a train | `20-connect-units.md` |
| Scenario changes from Postdoc | Planned, with today’s state | Scenarios with Postdoc’s estimates, on its page and in the Postdoc tab | `21-scenario-changes.md` |

## Rules for every card

1. Read `CLAUDE.md`. Its rules hold here.
2. Change only the files the card lists, plus the generated files its steps name.
3. Show what the service or the record holds. Where it holds nothing, say “No … yet”. Type no sample value, no count and no scientific value into code, fixtures or registry text.
4. Add no control that does nothing. A first form that only reads says “Read only.” and draws links.
5. Write for a desktop window.
6. Leave these unbuilt: proposed changes inside Postdoc’s answers, a `ProposedChange` type, an `on` field on `AskContext`, an influence tool for Postdoc. Leave `src/workspace/ProposedChanges.tsx` as it is. No map figure enters a study, a record or a run (ADR-024).
7. Stop and report before any step that changes how keys are stored or read, changes `guard.py`, exposes the service beyond `127.0.0.1`, adds a dependency outside `core/licences.toml`, or deletes a person’s data.
8. Regenerate a generated file with its command: `pnpm gen:surfaces` after `nav.ts`, `pnpm gen:components` after adding a file under `src/` or `core/`, `pnpm gen:api` after a route, a model or a docstring. A conflict in a generated file is settled by running its command again.
9. Write an in-app link as `href('/address')` from `@/router`. `pnpm check:state` refuses a link typed as `#/…`, except the map’s own `#/`.
10. In a file outside `src/atlas/`, name no plant and write no path into `src/atlas/sites`, `src/atlas/land` or `src/atlas/chain`, even in a comment. `core/tests/test_no_seed.py` reads every file for them.
11. Reuse what exists: `PageHeader`, `Card`, `StateBlock`, `SectionTitle`, `OwnerTabs`, `DataTable`, `NoProject`, `ProjectRead`, and the clients in `src/lib/`.
12. Words on screen, in docs and in commit messages state what is so, in plain sentences. Use the established name of each quantity. Keep “X, not Y” and “rather than” constructions out.
13. A test name gives the input and the expected result in ten words or fewer. A commit subject starts with a verb and is under 70 characters. The card’s title is a good subject.
14. When a step and the code disagree, find the code by name. When it is still absent, stop and report what you found. Guess nothing.

## Order of work

| Stage | Cards | How |
| --- | --- | --- |
| 0. Frame | F1 to F7 in `00-frame.md` | One at a time, in order. Every later card depends on them. |
| 1. Relisting | R1 to R5 in `00-frame.md` | One at a time, in order. |
| 2. Entries | Six lanes, below | Lanes side by side. Inside a lane, one card at a time, in file order. |
| 3. Close | C1 to C3, below | One at a time. |

### Lanes

| Lane | Area | Entries | Cards | Count | Suites at the lane’s merge |
| --- | --- | --- | --- | --- | --- |
| A | All runs | Studies, What changed, Check an exported study | ST-1 to ST-4, WC-1 to WC-4, EC-1 to EC-6 | 14 | `pnpm test:core`, `pnpm build && pnpm smoke` |
| B | Standards and Postdoc | Standards, Installed engines, Model evaluation | SD-1 to SD-5, EN-1 to EN-3, EV-1 to EV-6 | 14 | `pnpm test:core`, `pnpm build && pnpm smoke` |
| C | Review and access | Signed review, Findings, Accounts and permissions | SR-1 to SR-5, FI-1 to FI-3, AC-1 to AC-6 | 14 | `pnpm test:core`, `pnpm build && pnpm smoke` |
| D | Map | More sites and industries, Checks on a figure, Map figure as an assumption, Regional capability, Site layout in three dimensions | MS-1 to MS-6, FC-1 to FC-6, FS-1 to FS-2, RC-1 to RC-4, SL-1 to SL-4 | 22 | `pnpm build && pnpm check:atlas`, `pnpm smoke` |
| E | Flowsheet results | Revision history, Uncertainty, Break-even price | RH-1 to RH-5, UN-1 to UN-5, BE-1 to BE-5 | 15 | `pnpm build && pnpm check:flowsheet`, `pnpm smoke` |
| G | Flowsheet records | Permits and operating history, Physical fit, Place and connect units, Scenario changes from Postdoc | OH-1 to OH-3, PF-1 to PF-6, CU-1 to CU-3, SC-1 to SC-5 | 17 | `pnpm test:core`, `pnpm build && pnpm check:flowsheet`, `pnpm smoke` |

No card in one lane depends on a card in another lane. Every lane depends on the frame.

Two cards wait for the owner: AC-5 and AC-6 in `09-accounts.md`. Skip them until he answers question 4 below.

### Shared files

These files are edited by more than one entry: `core/openferment_core/api.py`, `core/openferment_core/models.py`, `docs/api/studies.md`, `scripts/atlas-cases/chain.ts`, `scripts/chain-checks.ts`, `scripts/check-state.ts`, `scripts/smoke.ts`, `src/App.tsx`, `src/atlas/pages/ChainParts.tsx`, `src/data/nav.ts`, `src/data/tabs.ts`, `src/lib/studies.ts`, `src/screens/ProformaStudies.tsx`, `src/screens/Settings.tsx`, `src/workspace/Chrome.tsx`, `src/workspace/Inspector.tsx`.

Each edit is a few added lines: a registry entry, a route branch, a tab, a test id, a check. When two lanes are merged, keep the lines of both. Then run the generators, `pnpm typecheck` and `pnpm check:state`.

### Running a lane

1. Start the lane on its own branch and, when lanes run side by side, in its own git worktree. A fresh worktree needs `pnpm install --frozen-lockfile`, and `cd core && uv sync --frozen --all-extras` before a card that edits `core/`.
2. Give each card to one agent with the brief below. Wait for its report before the next card.
3. After each card, run `pnpm gen:components` when the card added a file, then `pnpm typecheck && pnpm check:state`, then the card’s own check where it is quick. Commit the card alone.
4. When the lane’s last card is in, merge the lane into the integration branch, settle the shared files, regenerate, and run the lane’s suites from the table.
5. Run heavy suites one at a time. The build machine has four cores: three lanes side by side is the limit, and `pnpm smoke`, `pnpm test:core`, `pnpm check:flowsheet` and `pnpm check:atlas` never run together.

### The brief for one card

> Do card `<ID>` in `docs/plans/surfaces/<file>`. First read “Rules for every card” in `docs/plans/surfaces/README.md` and the sections above the cards in that file. Change only the files the card lists. Follow the steps as written. Run the commands under “Done when”. Commit with the card’s title as the subject. Report the files you changed, each command you ran with its result, and every place where the card disagreed with the code.

### Close

- **C1. Record the result.** Update `docs/PROGRESS.md`: the count of tools, the list of what works today, and the planned section. Keep it under 1,000 words. Run `cd core && uv run --all-extras pytest tests/test_guidance.py -q`.
- **C2. Run the whole gate.** `pnpm verify`, then `pnpm build && pnpm prove`, `pnpm check:atlas` and `pnpm check:flowsheet`. Report a failed or skipped check first.
- **C3. Remove this folder.** `CLAUDE.md` asks that a finished plan is deleted. Git keeps it.

Open a pull request only when the owner asks. Merge only on his word. Never force-push.

## Decisions for Sean

The plan takes a default for the first three, so no card waits on them. Say so if a default is wrong.

1. **The three set-aside surfaces are listed again.** Protocols becomes a tab of Runbooks. Primer and Guild get cards under People.
2. **Planned lenses and paths show in their strips** on the flowsheet and the map, each as a dashed link to its page.
3. **A first form counts as working** when it does part of the surface’s job with real data. Its page says what is still missing.
4. **May a read-only route report what the guard says of a change sent from this address?** It changes nothing in `guard.py`. Cards AC-5 and AC-6 wait on this.
5. **May a page show the day’s model spending and the routing table?** Card EV-2 adds the two read-only routes. The figures cover every project on the service.

Each entry file lists the larger decisions that hold its full version: accounts, the study record, a method for uncertainty, geometry records, a change to ADR-024, and others.

## Outside this plan

- The full version of each surface. Each entry file says what it needs under “Later”.
- The cause of GitHub cancelling the `mac-preview` job on `main` after 15 minutes with no step recorded. It passed on the branch on 30 December 2026.
