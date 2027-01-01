# More sites and industries

- **After this plan:** Planned, shown in place.
- **Where it shows:** A Coverage block under the map’s plant list.
- **Lane:** D, Map. **Cards:** MS-1 to MS-6.
- **Read first:** `docs/plans/surfaces/README.md`, the section Rules for every card.

## First form

A read-only Coverage block at the foot of the map's List panel, shown whenever the list is open. It counts the documented plants, the product families they cover, how many have industry views and an example model, and names the reference sites edition. Each plant's row gains one line: documents read of those listed, and its example model or none. The Goods page notes which goods a plant on the map names. One sentence states the need: another plant or industry needs sources under public domain, CC BY or Etalab 2.0 terms (ADR-024). Its only action is a link to Goods.

## Later

Further plants, products and industries, each with its documents, chain, tables and outlines, written by scripts/atlas-chain.py and held to the rules of scripts/chain-checks.ts. Blocked on choosing and reading sources under the allowed licences. ADR-021 names five plants, so a sixth changes that record.

## Decisions that wait for Sean

- Which plants, products or industries to document next: ADR-021 names the five the owner allowed.
- Any source whose terms fall outside public domain, CC0, CC BY and Etalab 2.0 (ADR-024, core/licences.toml).

None of these blocks the cards below, unless a card says it waits.

## Traps

Every count is computed from sites.json and goods.json at run time; none is typed into code. The List panel is 312 px wide, so the block must stay a few short lines. `hasChain` lives in a module tsx cannot load: keep it out of anything scripts/check-state.ts imports.

## What exists today

- src/atlas/sites/index.ts:11 `SITES` and :9 `EDITION`: the five reference sites of sites.json (ADR-021), each a `ReferenceSite` (src/atlas/sites/types.ts:142: id, name, country, family, facts[], sources[], model?).
- src/atlas/sites/index.ts:22 `FAMILIES` (four product families) and :139 `evidenceSpan(site)` -> { read, closed, first, last, undated }.
- src/atlas/pages/SiteList.tsx:34 `SiteList` and :8 `SiteRow`: the List panel (312 px wide), opened by the List button at src/atlas/Atlas.tsx:541 and drawn at :560.
- src/atlas/Atlas.tsx:551 Goods link to `#/good`; src/atlas/chain/world.ts:49 `group` builds the Goods page from goods.json (each `Good` at chain/types.ts:77 has kind crop, part or made, and `seen`: the plant views that name it).
- src/atlas/chain/index.ts:17 `hasChain(site)` and src/atlas/site/models.ts:9 `modelOf(site)`: whether a plant has industry views and a library model beside it.
- src/atlas/chain/trades.json: trades with their ISIC class, named by the `steps` parts of a chain.
- Licence rule: core/tests/test_no_seed.py:261 accepts Public domain, CC0, CC BY and Etalab 2.0 terms only; every table carries `paper.terms` (chain/types.ts:13 `Paper`).

## Cards

### MS-1 Add coverage rows for the documented plants

- **After:** the frame (F1 to F7) and the cards above it in this file
- **Files:** `src/atlas/sites/coverage.ts`, `scripts/check-state.ts`, `COMPONENTS.md`
- **Shared with other entries:** `scripts/check-state.ts`. Add your lines and leave the rest as they are.

**Steps.** Create src/atlas/sites/coverage.ts. Export `interface PlantCoverage { id: string; read: number; listed: number; chain: boolean; model: string | null }`, `plantCoverage(sites: ReferenceSite[], chained: (id: string) => boolean, model: (id: string) => { name: string } | null): PlantCoverage[]` and `coverageSummary(rows): { plants: number; chained: number; modelled: number }`. `read` is `evidenceSpan(site).read` and `listed` is `site.sources.length` (both from './index'). Take `chained` and `model` as arguments: src/atlas/chain/index.ts uses import.meta.glob and cannot load under tsx. Write neither `atlas/chain/` nor `sites.json` in coverage.ts, in a comment either: core/tests/test_no_seed.py lets one file of src/ alone hold each. In scripts/check-state.ts, inside the block that opens with the comment 'the directory: five reference sites' (line 4260), `await import('../src/atlas/sites/coverage')` and add `check('coverage: one row a plant, documents read never above listed', ...)` with `chained = (id) => id === SITES[0].id` and `model = () => null`: rows.length equals SITES.length, every read <= listed, summary.chained is 1, summary.modelled is 0. Run `pnpm gen:components`.

**Done when.** `pnpm check:state` ticks 'coverage: one row a plant, documents read never above listed'; `pnpm typecheck` and `pnpm gen:components --check` pass.

### MS-2 Show a Coverage block under the map's plant list

- **After:** MS-1
- **Files:** `src/atlas/pages/SiteList.tsx`

**Steps.** In `SiteList` (src/atlas/pages/SiteList.tsx:34) add a `<footer>` after the list or its empty state, inside the `<section>`, with test id `coverage` and classes `flex-none border-t border-line px-4 py-2.5 text-control leading-[18px]`. Compute `rows = plantCoverage(SITES, hasChain, modelOf)` and `coverageSummary(rows)`. Import SITES, EDITION and FAMILIES from '../sites', hasChain from '../chain', modelOf from '../site/models', `page` from '../chain/world', plural from '@/workspace/format'. Content: an `<h3>` 'Coverage'; a `<p>` with test id `coverage-counts` reading `${plural(plants, 'plant')} in ${families} of ${FAMILIES.length} product families. ${chained} with industry views, ${modelled} with an example model. Reference sites edition ${EDITION}.`, where `families` counts the FAMILIES entries that some site has; a `<p>` with test id `coverage-needs`: 'No other plant or industry is documented yet. Adding one needs sources under public domain, CC BY or Etalab 2.0 terms (ADR-024).'; and `<a href={page.goods}>Goods</a>`. Add no button.

**Done when.** `pnpm typecheck` passes, and `grep -o 'data-testid="coverage[a-z-]*"' src/atlas/pages/SiteList.tsx | sort -u | wc -l` prints 3.

### MS-3 Say on each plant's row how many documents were read

- **After:** MS-2
- **Files:** `src/atlas/pages/SiteList.tsx`

**Steps.** Give `SiteRow` (src/atlas/pages/SiteList.tsx:8) an optional prop `coverage?: PlantCoverage`. When it is present, add one more `<span className="block text-ink-soft">` with test id `row-coverage` under the `howExact` line: `${coverage.read} of ${plural(coverage.listed, 'document')} read`, then ' · industry views' when `coverage.chain`, then ` · example model: ${coverage.model}` or ' · no example model'. In `SiteList` pass `coverage={rows.find((r) => r.id === s.id)}`, using the rows already computed for the Coverage block. Leave the `SiteRow` call in src/atlas/pages/Inspector.tsx:171 (ChooseSecond) as it is: it passes no coverage and draws no extra line.

**Done when.** `pnpm typecheck` passes and `grep -c 'row-coverage' src/atlas/pages/SiteList.tsx` prints 1 or more.

### MS-4 Note on the Goods page which goods a plant names

- **After:** the frame (F1 to F7) and the cards above it in this file
- **Files:** `src/atlas/chain/world.ts`, `scripts/chain-checks.ts`
- **Shared with other entries:** `scripts/chain-checks.ts`. Add your lines and leave the rest as they are.

**Steps.** In `worldBook`, src/atlas/chain/world.ts:49, the `group` helper builds one 'leads' part for each kind of good. Give each lead a note when a chain names the good: `const n = new Set((g.seen ?? []).map((s) => s.split('/')[0])).size`, then `note: n === 0 ? undefined : n === 1 ? '1 plant on this map' : `${n} plants on this map``. Give the part `note: `${named} of ${listed} named by a plant on this map``, where `listed` counts the goods of that kind and `named` those with a non-empty `seen`. `Lead` and the 'leads' `Part` already carry `note` (chain/types.ts:205 and :198), and `Leads` draws it (ChainParts.tsx:108). In scripts/chain-checks.ts, after the check at line 321, add `check('the list of goods says which a plant on the map names', ...)`: build `pageBook({ goods: true })`, collect the leads of its parts, and assert that the leads with a note number `goodsHeld.filter((g) => g.seen?.length).length` and more than zero.

**Done when.** `pnpm check:state` ticks 'the list of goods says which a plant on the map names'.

### MS-5 Add a browser case for the Coverage block

- **After:** MS-3
- **Files:** `scripts/atlas-cases/pages.ts`

**Steps.** In scripts/atlas-cases/pages.ts add a case `coverage` to `cases`, written like `escape` (line 244): `await onMap(page); await t(page, 'open-list').click();`. Wait for `t(page, 'coverage')`. With the file's `need(ok, words)` assert: its text holds 'No other plant or industry is documented yet' and 'Etalab 2.0'; the first integer in `coverage-counts` equals `await t(page, 'site-row').count()`; every `site-row` holds a `row-coverage` line matching /\d+ of \d+ documents? read/; `t(page, 'coverage').locator('button')` counts 0; its Goods link has href '#/good'. Return one sentence that names the counts, as the other cases do.

**Done when.** `pnpm build && pnpm check:atlas --only coverage` passes.

### MS-6 Update the More sites and industries Today line

- **After:** MS-5
- **Files:** `src/data/nav.ts`, `docs/SURFACES.md`
- **Shared with other entries:** `src/data/nav.ts`. Add your lines and leave the rest as they are.

**Steps.** In src/data/nav.ts, in the HELD entry labelled 'More sites and industries' (line 423), set `today` to: 'The map lists its documented sites, and Goods lists their products. The list of plants states what is covered and what another site needs.' Keep `state`, `to`, `needs` and `slot`. Write no digit in the line: check-state refuses one. Then run `pnpm gen:surfaces`, which rewrites docs/SURFACES.md. Never edit that file by hand.

**Done when.** `pnpm gen:surfaces --check` passes; `pnpm check:state` ticks 'a planned surface states no number' (card R3 gave the check this name).
