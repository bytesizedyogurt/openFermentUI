# Checks on a figure

- **After this plan:** Planned, shown in place.
- **Where it shows:** A Checks section on every figure’s page.
- **Lane:** D, Map. **Cards:** FC-1 to FC-6.
- **Read first:** `docs/plans/surfaces/README.md`, the section Rules for every card.

## First form

A Checks section on every figure's page, between Source and Questions, read-only. The browser computes it with the rules `pnpm check:state` holds every chain to. Rows: Source (the written figure stands in its quoted words; or the cells were read from a named table and edition; or the document could not be opened), Arithmetic (worked again from its inputs: the same result), Assumptions (the one it rests on, or none), Outcome (sources that disagree, a weight in doubt, or none recorded), Person (no person's check is recorded; signing one needs accounts). Each row says Holds, Open or None in words. It has no control.

## Later

A person signs a check of a figure's arithmetic, assumptions or outcome, with a name, a date and room for a dissent. Blocked on accounts (ADR-005) and on a record type for a check. The case file a person takes away (chain/casefile.ts) could then carry the same rows.

## Decisions that wait for Sean

- Accounts (ADR-005): who may sign a check, and what a signature means.
- Where a person's check on a public map figure is stored: the map's files are read-only and belong to no project (ADR-021, ADR-024).

None of these blocks the cards below, unless a card says it waits.

## Traps

The rows are computed by the code that draws the figure, so 'Holds' means the record is consistent with itself. No person has confirmed it: the section says so and the Person row says none. Moving `miscounted` must leave its result unchanged; the existing check with a broken chain guards that.

## What exists today

- src/atlas/pages/ChainParts.tsx:514 `FigurePage`: a figure's mark, assumption (:528), Calculation with its inputs (:550), Source with publisher, edition, date read and terms (:569-602), Questions (:603), Used by (:604).
- src/atlas/chain/work.ts:19 `Figure` { mark, inputs[], sum, holes[], supposes, since, undated, read }; :15 `Read` is a table cell, quoted words (with `opened`: whether the document was read, and `asWritten`) or a given number; :253 `Book.raw`.
- scripts/chain-checks.ts:62 `rootless` (the written figure stands in its quote), :82 `miscounted` (worked again, same result), :103 `unsaid` (one assumption). `pnpm check:state` runs them over every chain (:253-255); no reader sees the result.
- src/atlas/chain/types.ts:230 `Differ` (sources that disagree, by figure id) and :62 `Row.doubt` (a weight at odds with its value, read by `doubtOf` at ChainParts.tsx:46).
- src/atlas/sites/types.ts:25 `Review` and :20 `SiteSource.readOn`; `Paper.readOn` and `sha256` (chain/types.ts:22-26).
- src/lib/questions.ts:50 `raise`: a question carries a name and a date. No record of a check exists, and there are no accounts (ADR-005, docs/DECISIONS.md:39).

## Cards

### FC-1 Move the rework of one figure into src/atlas/chain/checks.ts

- **After:** the frame (F1 to F7) and the cards above it in this file
- **Files:** `src/atlas/chain/checks.ts`, `scripts/chain-checks.ts`, `COMPONENTS.md`
- **Shared with other entries:** `scripts/chain-checks.ts`. Add your lines and leave the rest as they are.

**Steps.** Create src/atlas/chain/checks.ts, importing types `Book` and `Figure` from './work'. Export `reworked(book: Book, id: string): { want: number; got: number; same: boolean } | null`. Return null when `book.chain.figures[id]` is missing or has no `work`, or when `book.raw(book.figure(id)).value` is null. Otherwise move in, unchanged, the arithmetic of `miscounted` (scripts/chain-checks.ts:91-98): `raw`, `size`, `full`, `got`, `mine`, `w`, `want` and the tolerance test; return `{ want, got: mine, same }`. Rewrite `miscounted` to call it: keep its try/catch around the call, keep the message `${id} is empty with nothing missing` for a null value whose inputs all have values, and report `${id} is ${r.got}, and works out at ${r.want}` when `r.same` is false. Delete the moved lines from the script. Move `plain` (chain-checks.ts:41) into checks.ts as an export and import it back. Run `pnpm gen:components`.

**Done when.** `pnpm check:state` still ticks 'the chain: a figure worked out here comes out the same worked again' and 'the chain: every figure ends in a cell of a public table or in the words of a document'; `pnpm gen:components --check` passes.

### FC-2 Add checksOf with the source and arithmetic rows

- **After:** FC-1
- **Files:** `src/atlas/chain/checks.ts`, `scripts/chain-checks.ts`
- **Shared with other entries:** `scripts/chain-checks.ts`. Add your lines and leave the rest as they are.

**Steps.** In checks.ts export `interface FigureCheck { kind: 'source' | 'arithmetic' | 'assumption' | 'outcome' | 'person'; state: 'holds' | 'open' | 'none'; says: string }` and `checksOf(book: Book, f: Figure): FigureCheck[]`. Source rows come from the leaves of f: f and its inputs, recursively, that have no inputs. A `words` leaf: not `read.opened` -> open, 'Its document could not be opened. The figure came from a citation.'; empty `asWritten` -> holds, 'Quoted from its document.'; `asWritten` found in `quote` (both through `plain`, dropping the ' (column heading: ...)' suffix as chain-checks.ts:73 does) -> holds, `“${asWritten}” stands in the quoted words.`; otherwise open, `“${asWritten}” is absent from the quoted words.` Table leaves, grouped by `read.id`: holds, `${n} cells read from ${paper.title}, ${paper.edition}.` Add an arithmetic row only when `reworked(book, f.id)` is not null: holds, `Worked again from ${f.inputs.length} inputs: the same result.`, else open. In `chainChecks` add `check('a figure’s checks: its source and its arithmetic, worked here', ...)` on `madeUp()`: 'near' has a source row naming 'Sand pits' and an arithmetic row that holds; 'takes' has a source row with '30,000 tonnes'.

**Done when.** `pnpm check:state` ticks 'a figure’s checks: its source and its arithmetic, worked here'.

### FC-3 Add the assumption, outcome and person rows to checksOf

- **After:** FC-2
- **Files:** `src/atlas/chain/checks.ts`, `scripts/chain-checks.ts`
- **Shared with other entries:** `scripts/chain-checks.ts`. Add your lines and leave the rest as they are.

**Steps.** Append three kinds of row in `checksOf`, after the arithmetic row. Assumption: `f.supposes` -> holds, `Rests on one assumption: ${f.supposes}`; else none, 'Rests on no assumption.' Outcome: each entry `d` of `book.chain.differ` that has a side with `figure === f.id` -> open, `d.says`; a table figure whose `f.read.row.doubt?.[f.read.column.key]` is defined -> open, 'Its reported weight and value are inconsistent.'; with neither, one row: none, 'No outcome is recorded.' Person: always one row, none, 'No person’s check is recorded. Signing a check needs accounts.' In `chainChecks` add `check('a figure’s checks: one assumption said, and no person’s check claimed', ...)` on `madeUp()`: figure 'twice' has an assumption row holding 'A second works melts as much as this one.'; figure 'near' has an assumption row of state none; for each of 'near', 'twice' and 'takes' the last row has kind person and state none.

**Done when.** `pnpm check:state` ticks 'a figure’s checks: one assumption said, and no person’s check claimed'.

### FC-4 Show the Checks section on a figure's page

- **After:** FC-3
- **Files:** `src/atlas/pages/FigureChecks.tsx`, `src/atlas/pages/ChainParts.tsx`, `scripts/chain-checks.ts`, `COMPONENTS.md`
- **Shared with other entries:** `src/atlas/pages/ChainParts.tsx`, `scripts/chain-checks.ts`. Add your lines and leave the rest as they are.

**Steps.** Create src/atlas/pages/FigureChecks.tsx exporting `FigureChecks({ book, of }: { book: Book; of: Figure })`. Render a `<section>` with test id `figure-checks`: `<h3>Checks</h3>`, a `<p className="ch-soft">` 'Worked out in this browser from the record. Read only.', and a `<ul className="space-y-1.5">` with one `<li>` per row of `checksOf(book, of)`, carrying test id `figure-check`, `data-kind` and `data-state`. In each: a `<b>` with the kind's label (Source, Arithmetic, Assumptions, Outcome, Person), then the state as a word ('Holds.', 'Open.' or 'None.') so it is never colour alone, then `c.says`. Add no button or link. In ChainParts.tsx insert `<FigureChecks book={book} of={f} />` on the line before `<Questions` in `FigurePage` (line 603). In scripts/chain-checks.ts, after the check at line 347, add `check('a figure’s page lists its checks and offers no control among them', ...)`: the same `page` holds 'data-testid="figure-checks"' and 'No person’s check is recorded', and the text from that test id to the next '</section>' holds no '<button' and no '<a '. Run `pnpm gen:components`.

**Done when.** `pnpm check:state` ticks 'a figure’s page lists its checks and offers no control among them'; `pnpm gen:components --check` passes.

### FC-5 Add a browser case for a figure's checks

- **After:** FC-4
- **Files:** `scripts/atlas-cases/chain.ts`
- **Shared with other entries:** `scripts/atlas-cases/chain.ts`. Add your lines and leave the rest as they are.

**Steps.** In scripts/atlas-cases/chain.ts add the case 'figure-checks'. Open a worked figure as 'rings-add-up' does (line 94): `await view(page, '/site/jewell/supply?figure=corn-50')`, then wait for `figure-page`. With the file's `say(ok, words)` assert: `figure-checks` is visible; `figure-check` rows number four or more; their `data-kind` values include source, arithmetic, assumption, outcome and person; the arithmetic row has `data-state` holds; the person row's text holds 'No person’s check is recorded'; `page.getByTestId('figure-checks').locator('button, a')` counts 0. Then click the first `input` row of the figure's page, as line 103 does, wait for the address to hold 'us-corn-county', and assert the cell's page has a source row and no arithmetic row. Return one sentence with the number of rows seen on each page.

**Done when.** `pnpm build && pnpm check:atlas --only figure-checks` passes.

### FC-6 Update the Checks on a figure Today line

- **After:** FC-5
- **Files:** `src/data/nav.ts`, `docs/SURFACES.md`
- **Shared with other entries:** `src/data/nav.ts`. Add your lines and leave the rest as they are.

**Steps.** In src/data/nav.ts, in the HELD entry labelled 'Checks on a figure' (line 433), set `today` to: 'Every figure opens to its source or its arithmetic. Its page lists the checks that openFerment’s rules make on it. No person’s check is recorded.' Keep `state`, `to`, `needs` and `slot`. Write no digit in the line: check-state refuses one. Then run `pnpm gen:surfaces`, which rewrites docs/SURFACES.md. Never edit that file by hand.

**Done when.** `pnpm gen:surfaces --check` passes; `pnpm check:state` ticks 'a planned surface states no number' (card R3 gave the check this name).
