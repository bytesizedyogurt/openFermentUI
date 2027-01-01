# Regional capability

- **After this plan:** Planned, shown in place.
- **Where it shows:** A plant’s layers listed in the Layers menu.
- **Lane:** D, Map. **Cards:** RC-1 to RC-4.
- **Read first:** `docs/plans/surfaces/README.md`, the section Rules for every card.

## First form

In the Layers menu, under the two switches, a read-only list for the plant in hand: every layer its record holds, grouped by view (Supply, Industry, Markets, Water), each with its publisher. A row is a link that opens that view on the map. Below it, one sentence: Regional capability: suppliers, repair, water connections and shared utilities have no layer yet; each needs a public dataset with its source. With no plant in hand it reads: Select a plant to list the layers its record holds.

## Later

Layers of suppliers, repair shops, water connections and shared utilities near a site, each total opening to its table. Blocked on public datasets under the allowed licences, added through scripts/atlas-chain.py with a paper and a hash, and on a tag that says which need a layer serves.

## Decisions that wait for Sean

- Which datasets and which regions to add. Any whose terms fall outside public domain, CC0, CC BY and Etalab 2.0 needs the owner (ADR-024, core/licences.toml).

None of these blocks the cards below, unless a card says it waits.

## Traps

The keys were written as map legends, so a row reads as a legend, for example 'A raw sugar mill on Queensland’s list of 2013'. No layer is classed as a supplier or a utility, so all four needs read 'no layer yet' even where a mill does supply the plant. The menu grows long for a plant with many layers, so it must scroll.

## What exists today

- src/atlas/pages/ShowMenu.tsx:16 `ShowMenu` and :11 `ROWS`: the Layers menu's two switches (Feedstock origins, Product destinations), drawn at src/atlas/Atlas.tsx:555.
- src/atlas/chain/layers.ts:64 `drawn(book, view, tab, day)` returns `keys: Key[]` (:34: says, by { name, url }) for every layer of one view.
- src/atlas/chain/sites/*.json: each plant's chain holds layers by view (chain/types.ts:163 `Layer`): other plants and mills as dots, railways as lines, ports and towns a statement names, rings, and in the Water view the river basin and water withdrawn by month (tables water-*, World Resources Institute, CC BY 4.0).
- src/atlas/Atlas.tsx:255 `inHand` (the plant in hand) and :256 `chain.book` (its `Book`, from src/atlas/pages/useChainView.ts:32).
- src/atlas/site/ladder.ts:18 `to.view(site, view, { tab })`: the address of a view; :60 `into`.
- chain/types.ts:224 `Unknown`: every chain asks, under `w-draw`, how much water the plant draws.
- No table of suppliers, repair shops, water connections or shared utilities exists in src/atlas/chain/tables.

## Cards

### RC-1 List every layer a plant's record holds, by view

- **After:** the frame (F1 to F7) and the cards above it in this file
- **Files:** `src/atlas/chain/layers.ts`, `scripts/chain-checks.ts`
- **Shared with other entries:** `scripts/chain-checks.ts`. Add your lines and leave the rest as they are.

**Steps.** In src/atlas/chain/layers.ts export `interface LayerRow { view: ViewId; tab?: string; title: string; says: string; by?: string }` and `layersHeld(book: Book, day: string | null = null): LayerRow[]`. For each view of `book.chain.views`, and for each tab of `view.tabs ?? [undefined]`, take `drawn(book, view, tab?.id, day).keys` (line 64) and emit one row per key: `view: view.id`, `tab: tab?.id`, `title: tab?.title ?? view.title`, `says: key.says`, `by: key.by?.name`. Skip a row whose view and says already stand: a view's own layers repeat under each of its tabs. In scripts/chain-checks.ts, in `chainChecks`, add `check('a plant’s layers are listed by view, each once', ...)`: for `madeUp()` the rows' `says` join to 'Sand dug,A pit,Bottles sent', their views to 'supply,supply,markets', and the first `by` is 'Bureau of Pits'; every book of `books` gives at least one row, and no two of its rows share view and says.

**Done when.** `pnpm check:state` ticks 'a plant’s layers are listed by view, each once'.

### RC-2 Show a plant's layers in the Layers menu

- **After:** RC-1
- **Files:** `src/atlas/pages/ShowMenu.tsx`, `src/atlas/Atlas.tsx`, `src/atlas/pages/atlas.css`

**Steps.** Give `ShowMenu` (src/atlas/pages/ShowMenu.tsx:16) the props `{ site: { id: string; name: string } | null; book: Book | null | false }`. In src/atlas/Atlas.tsx:555 pass `site={inHand}` and `book={chain.book}` (`useChain` in src/atlas/chain/index.ts: null while the chain loads, false where it could not be read). Inside the open menu, after the ROWS buttons, add a `<section className="at-capability">` with test id `capability`. No site: a `<p>` 'Select a plant to list the layers its record holds.' A site and a book of null: `Loading the layers of ${site.name}.` where `hasChain(site.id)` (from '../chain') is true, else `No layers are recorded for ${site.name}.` A book of false: `The layers of ${site.name} could not be read.` Otherwise an `<h3>` with `site.name` and a `<ul>` of `layersHeld(book, day)` (`day` from `useDay((s) => s.day)`, './day'). Each `<li>` holds an `<a>` with test id `capability-layer` and `href={to.view(site.id, row.view, { tab: row.tab })}`, showing `row.says`, then `row.title` and `row.by` in a soft span; on a plain click call `into(href)` and close the menu, as ChainParts.tsx:106 does. Last, a `<p>` with test id `capability-none`: 'Regional capability: suppliers, repair, water connections and shared utilities have no layer yet. Each needs a public dataset with its source.' In atlas.css add `.at-capability` (top border, 8px padding, control font size) and give `.at-shows` (line 100) `max-height: 70vh; overflow-y: auto`.

**Done when.** `pnpm typecheck` passes and `grep -o 'capability[a-z-]*' src/atlas/pages/ShowMenu.tsx | sort -u | wc -l` prints 3 or more.

### RC-3 Add a browser case for a plant's layers in the menu

- **After:** RC-2
- **Files:** `scripts/atlas-cases/chain.ts`
- **Shared with other entries:** `scripts/atlas-cases/chain.ts`. Add your lines and leave the rest as they are.

**Steps.** In scripts/atlas-cases/chain.ts add the case 'capability-lists', using the file's `open`, `say` and `hash` helpers. `await open(page, '/')`; click `show-menu`; assert `capability` holds 'Select a plant'. Then `await open(page, '/site/sarina')`; wait for `site-panel` and for `card-lines`; click `show-menu`; wait for the first `capability-layer`. Assert: three or more rows; one row's text holds 'railway'; `capability-none` holds 'have no layer yet'; the two switches `show-grows` and `show-goes` are still there. Click the row whose text holds 'Water withdrawn'; assert `await hash(page)` is '/site/sarina/water' and that the element with test id `shows` is gone. Return one sentence with the number of rows.

**Done when.** `pnpm build && pnpm check:atlas --only capability-lists` passes.

### RC-4 Update the Regional capability Today line

- **After:** RC-3
- **Files:** `src/data/nav.ts`, `docs/SURFACES.md`
- **Shared with other entries:** `src/data/nav.ts`. Add your lines and leave the rest as they are.

**Steps.** In src/data/nav.ts, in the HELD entry labelled 'Regional capability' (line 453), set `today` to: 'The Layers menu lists the layers a plant’s record holds, each with its publisher. None covers suppliers, repair, water connections or shared utilities.' Keep `state`, `to`, `needs` and `slot`. Write no digit in the line: check-state refuses one. Then run `pnpm gen:surfaces`, which rewrites docs/SURFACES.md. Never edit that file by hand.

**Done when.** `pnpm gen:surfaces --check` passes; `pnpm check:state` ticks 'a planned surface states no number' (card R3 gave the check this name).
