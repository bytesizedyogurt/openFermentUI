# Map figure as an assumption

- **After this plan:** Planned, shown in place.
- **Where it shows:** A Runs section on every figure’s page.
- **Lane:** D, Map. **Cards:** FS-1 to FS-2.
- **Read first:** `docs/plans/surfaces/README.md`, the section Rules for every card.

## First form

A Runs section on every figure's page, under Checks, read-only. Three facts. Read by: the map only; no run, record or study reads this figure (ADR-024). Kept in a project: the number of questions about this figure that a project of yours keeps, read from the service, or Nothing. As your assumption: planned; copying a figure into a scenario needs a decision to change ADR-024. It holds no copy control, no link and no input.

## Later

A Copy control that writes a figure into a scenario input as the person's own assumption, with its source as a note, so the run reads `assumed` (ADR-006). Nothing of it is built until the owner changes ADR-024.

## Decisions that wait for Sean

- Whether ADR-024 changes so that a person may copy a map figure into a scenario.
- If it does: the origin the copy carries (`person-assumption` under ADR-006), whether its source travels as a note, and whether a figure calculated with an assumption may be copied.
- How the credit that CC BY and Etalab 2.0 terms require stays with a copied figure.

None of these blocks the cards below, unless a card says it waits.

## Traps

The section must not read as an instruction to retype the figure into a scenario: it states what is so and what is undecided. It edits the same lines of ChainParts.tsx as Checks on a figure, so it lands after that task. Its check asserts that it holds no control.

## What exists today

- ADR-024 (docs/DECISIONS.md:160): 'No run reads it.' The chain's one door says the same (src/atlas/chain/index.ts:2-4), and core/tests/test_no_seed.py holds the map's three folders to being read by the map alone.
- src/atlas/pages/ChainParts.tsx:514 `FigurePage`: the figure's value and unit (`f.words`), the time it speaks of (`f.when`), its SI form (`f.si`), its mark and its source.
- src/lib/questions.ts:52 `keepInStudy`: the one thing of a figure a project keeps today is a question (`FigureQuestion`, core/openferment_core/models.py:6383: 'no run reads one'). src/atlas/pages/Questions.tsx:12 `Asked` gives a figure page its questions, each with `study` once a project keeps it.
- ADR-006 (docs/DECISIONS.md:45): origin kinds include `person-assumption`, and any assumption makes a result `assumed`.
- src/atlas/pages/Inspector.tsx:126 `YourProjects`: the projects that name a plant as their place.

## Cards

### FS-1 Say on a figure's page that no run reads it

- **After:** FC-4
- **Files:** `src/atlas/pages/FigureRuns.tsx`, `src/atlas/pages/ChainParts.tsx`, `scripts/chain-checks.ts`, `COMPONENTS.md`
- **Shared with other entries:** `src/atlas/pages/ChainParts.tsx`, `scripts/chain-checks.ts`. Add your lines and leave the rest as they are.

**Steps.** Create src/atlas/pages/FigureRuns.tsx exporting `FigureRuns({ figure }: { figure: string })`. Read `useContext(Asked)` from './Questions' (a Map from figure id to its questions) and count those for `figure` that have a `study`. Render a `<section>` with test id `figure-runs`: `<h3>Runs</h3>` and a `<dl>` of three rows in the `ch-fact` markup of `Fact` (ChainParts.tsx:427). 'Read by': 'The map only. No run, record or study reads this figure (ADR-024).' 'Kept in a project': `${plural(n, 'question')}, each with the figure as it read when it was asked. No run reads a question.`, or 'Nothing.' for none. 'As your assumption': 'Planned. Copying a figure into a scenario needs a decision to change ADR-024.' Add no button, link or input. In ChainParts.tsx insert `<FigureRuns figure={f.id} />` directly before `<Questions` in `FigurePage`. In scripts/chain-checks.ts add `check('a figure’s page says no run reads it and offers no control there', ...)`: render `FigurePage` as line 346 does, bare and inside `Asked.Provider` with one question that has a `study`; assert the sentences, '1 question', and no '<button', '<a ' or '<input' in the section. Run `pnpm gen:components`.

**Done when.** `pnpm check:state` ticks 'a figure’s page says no run reads it and offers no control there'; `pnpm gen:components --check` passes.

### FS-2 Update the Map figure as an assumption Today line

- **After:** FS-1
- **Files:** `src/data/nav.ts`, `docs/SURFACES.md`
- **Shared with other entries:** `src/data/nav.ts`. Add your lines and leave the rest as they are.

**Steps.** In src/data/nav.ts, in the HELD entry labelled 'Map figure as an assumption' (line 443), set `today` to: 'No run reads a map figure (ADR-024). A figure’s page says so, and says what a project keeps of it.' Keep `state`, `to`, `needs` and `slot`. Write no digit beyond the ADR number: check-state refuses one. Then run `pnpm gen:surfaces`, which rewrites docs/SURFACES.md. Never edit that file by hand.

**Done when.** `pnpm gen:surfaces --check` passes; `pnpm check:state` ticks 'a planned surface states no number' (card R3 gave the check this name).
