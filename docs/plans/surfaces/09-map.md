# Figures and places on the map

A person who opens a figure on the map sees the documents it depends on, where two sources disagree, and that its arithmetic gives the same value again. A person who reads a plant’s supply or markets sees which listed plants stand closest to it. They decide how far to trust a figure before they quote it.

## What a person sees

**A figure’s page**, in the panel beside the map. Two sections join it, and one line joins Calculation. Each is drawn when it has something to say.

- **Assumptions.** At the top, one line for each assumption the figure depends on, found through the whole tree of its inputs: “Assumption:” and its words.
- **Sources disagree.** Drawn when a recorded disagreement names this figure. It holds the sentence of the disagreement, then one row for each side: the mark, the figure, and who states it. The other side’s figure opens its own page. This page’s own figure is plain text.
- **Calculation.** After the sum: “Worked again from its inputs: same value.” When the second result differs, the line is in the error colour: “Worked again from its inputs: a different value.”
- **Rests on.** Drawn for a calculated figure. First the summary: “3 documents, the oldest published” and its date, or “1 document, published” and its date. When some give no date and one is dated: “3 documents. 1 published” and its date, “, 2 state no date.” When some give no date and several are dated: “4 documents, the oldest dated one published” and its date, then “1 states no date.” When none gives a date: “3 documents state no date.” Then one row for each document: its title as a link that opens in a new tab, its publisher, its edition when it has one, and “Published” with the date, or “No date stated”. Eight rows show, then “Show all” and the count.

A figure read straight from one document keeps its **Source** section as it is. With a date set under “As of”, a disagreement whose second side came out later is held back with the same words as in the views.

**Nearest places**, in a view that draws a table of plants or mills as dots. It stands after the view’s own parts. The heading is “Nearest” and the table’s name, for example “Nearest fuel ethanol plants”. Under it: “Straight-line distance to” and what the table’s point marks, such as “the middle of its town.”, then “This plant’s point:” and how exact that point is. Five rows at most: the name, with the firm first when there is one, and the distance at the right. Under 1 km the distance reads “under 1 km”. A row opens the entry’s own page. The page of an entry in a list of places is headed by its name. With a day under “As of” before the table came out, the heading stays, over “Hidden: 5 places from later sources. Show”.

**The list of plants.** Each plant has one more line: “9 documents read”, or “7 of 8 documents read” when some could not be opened.

**Goods** (`/good`). Beside a good that a plant’s views name: “1 plant on this map” or “2 plants on this map”. The other goods show their name alone.

## Cards

### M-1 Show what a figure rests on and where sources disagree

- **After:** nothing
- **Files:** `src/atlas/chain/rests.ts` (new), `src/atlas/pages/ChainParts.tsx`, `src/atlas/pages/Chain.tsx`, `scripts/chain-checks.ts`; generated: `COMPONENTS.md`

**Steps.**

1. In `rests.ts` write three functions over `Figure` and `Book`:
   - `restsOn(f)`: the documents at the leaves of the tree, each once by address and edition, as `{ title, publisher, edition, url, published }`. A table gives its `paper` with `released`; a statement gives its `source` with `date` and no edition.
   - `assumptionsOf(f)`: every `supposes` in the tree, each once.
   - `reworked(book, id)`: null for a figure whose definition has no `work`, whose work is `apart`, or whose value is null. Otherwise true or false, from the arithmetic that `miscounted` in `scripts/chain-checks.ts` does now.
2. In `reworked`, scale each raw value by the word its unit starts with (thousand, million, billion) for a sum, a share, a difference, and a ratio of two like units. Compare a product, and a ratio of two different units, in raw values with `book.raw(f)`. Accept a relative difference of 1e-9. `miscounted` then calls `reworked`, and its allowance for a power of ten goes.
3. In `ChainParts.tsx` build `evidenceOf` from `restsOn`, with the same words and the same limit of eight. Draw one `supposes` line for each entry of `assumptionsOf(f)`. Add the line after the sum (test id `reworked`) and the section **Rests on** after Calculation (test id `rests-on`). Write dates with `dateWord`, and find the oldest with `endOf` from `asof.ts`, which closes a year or a month given alone.
4. Move `Differs` from `Chain.tsx` to `ChainParts.tsx` and export it as `Differs({ book, of, here, onOpen })`, where `of` is a list of `Differ` and `here` is the figure whose page it is on. `Chain.tsx` passes the disagreements of the open view. `FigurePage` passes those with a side that is `f.id`, or that reads the same table cell, because a cell opened from the map is named by its table, row and column.
5. Run `pnpm gen:components`.

**Done when.** In `chain-checks.ts`, with `madeUp` and `renderToStaticMarkup(h(FigurePage, …))`: the page of `near` has “Rests on” and “1 document”; the page of `part` lists two documents; the page of `pits/b/dug` has neither “Rests on” nor “Sources disagree”; with a disagreement added between `takes` and `near`, both pages show it, and each links the other. With the raw value of `near` multiplied by ten in the test, `reworked` returns false and the page reads “a different value.” Every calculated figure of every shipped chain returns true. `pnpm typecheck`, `pnpm check:state`, and `pnpm build && pnpm check:atlas --only rings-add-up,readers-stumbled,every-view-stands` pass.

### M-2 List the places nearest to a plant

- **After:** M-1
- **Files:** `src/atlas/chain/layers.ts`, `src/atlas/pages/Chain.tsx`, `scripts/chain-checks.ts`, `scripts/atlas-cases/chain.ts`

**Steps.**

1. Add `nearest(book, view, tabId, day, n = 5)` to `layers.ts`. It takes the layers of the view and its open tab with `as: 'dots'`, each table once, and returns `{ table, rows: { key, name, km }[] }[]`. Measure with `book.apart(row)`. Leave out the layer’s `own` row, a row marked `apart`, and a row with no point. Leave out a table whose edition came out after the day set, with `restsOf` and `stands`, as `drawn` does. `key` is `<table>/<row>/<column>`, which a press on the dot opens too.
2. In `ChainPanel`, draw the result after the parts and before `Differs`, in the section style `ch-part` with test id `nearest`. The heading is `Nearest ${low(table.says)}` (`low` from `world.ts`). Draw the rows as `ch-input` buttons in a `ch-inputs` list, each calling `onOpen(key)`.
3. Write a distance with `distance` from `src/atlas/sites`, and “under 1 km” below one. For this plant’s point use `howExact(siteOf(book.site.id))`. Where a table has no `measured`, write “Straight-line distance.” Draw nothing where `siteOf` returns null, as on the pages of goods and countries.

**Done when.** In `chain-checks.ts`, the made-up supply view gives Ash, Birch, Cedar and Far parish in that order; with `own: 'a'` Ash is left out; a day before the paper was released gives no list. A new browser case `nearest-places` opens a plant’s industry view, reads five rows with distances that do not decrease, presses the first and reads that entry’s page. The view of a plant with no dot layer shows no such section. `pnpm check:atlas --only nearest-places,plants-sized,product-tabs` passes after `pnpm build`.

### M-3 Count documents beside a plant and plants beside a good

- **After:** nothing
- **Files:** `src/atlas/pages/SiteList.tsx`, `src/atlas/chain/world.ts`, `scripts/chain-checks.ts`, `scripts/atlas-cases/pages.ts`

**Steps.**

1. In `SiteRow`, add a last line in the quiet colour (test id `documents-read`). `read` is `evidenceSpan(site).read` and `all` is `site.sources.length`. Write `plural(read, 'document')` and “read” when the two agree, or `${read} of ${plural(all, 'document')} read`. The same row serves the list, the choice of a second plant and the inspector.
2. In `group` of `worldBook`, give each lead a `note`. Count the plants with `new Set((g.seen ?? []).map((s) => s.split('/')[0])).size`, and write `${plural(count, 'plant')} on this map`. Leave the note out at zero.

**Done when.** In `chain-checks.ts`, `pageBook({ goods: true })` gives a note to each good whose `seen` names a plant and to those alone, and a good with two views of the same plant counts it once. A browser case in `pages.ts` reads the line on every row of the list and compares it with the plant’s record. `pnpm check:state`, and `pnpm build && pnpm check:atlas --only goods-list,good-reads` with the new case pass.

## Later

These stay in the list of planned surfaces, in [`10-planned.md`](10-planned.md):

- **Checks on a figure.** Who checked a figure, with their name, waits for accounts.
- **Regional capability.** Suppliers, water connections and shared utilities wait for public datasets under accepted licences.
- **More sites and industries.** Another plant waits for its documents under the licences the map accepts.
- **Map figure as an assumption.** This waits for the owner’s decision to let a map figure enter a scenario.
- **Site layout in three dimensions.** This waits for geometry records.

### M-4 Keep the end of the plant list clear of the compare chooser

- **After:** M-3
- **Files:** `src/atlas/pages/atlas.css`, and the map case that fits in `scripts/atlas-cases/`

**Steps.** At `#/compare/<plant>` with the plant list open, the chooser strip at the bottom covers the end of the list, so the last
row cannot be scrolled into view at 1280x800 or 1024x640. The list's `max-height` (`.at-list`) takes no account of the strip. Give
the list the height that stays above the strip, by layout or by the strip's own height, without a fixed guess.

**Done when.** A map case opens that address at 1280x800 and at 1024x640, scrolls the list to its end and finds the last row wholly
above the strip. `pnpm build && pnpm check:atlas --only <that case>` passes.

