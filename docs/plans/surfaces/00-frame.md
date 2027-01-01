# Frame, relisting and recipes

Read `docs/plans/surfaces/README.md` first. These cards run one at a time, in order, before any entry’s cards. Line numbers are those of commit `a0007c2e`.

## Frame

### F1 Draw every surface in the Directory with no switch

- **After:** nothing; this is the first card
- **Files:** `src/screens/Directory.tsx`, `src/App.tsx`, `scripts/smoke.ts`, `scripts/check-state.ts`

**Steps.** Directory.tsx: delete line 14 (the `ui.planned` read). Replace the ternary at lines 45-57 with `headed.filter((g) => g.tools.length + g.held.length > 0).map(...)`, keeping the `<section>` of lines 47-53. App.tsx: delete line 189; line 330 becomes `const planned = plannedAt(route.path);`; line 502 becomes `const place = placeNamed(address.path) ?? plannedAt(address.path)?.label ?? null;`. smoke.ts `plannedView` (158-183): delete lines 167-173 (the off count, the not-found wait, the Settings switch, the reload); keep one count, `${TOOLS.length},${HELD.length}`, and the loop; reword its comment, and the label at line 333 to `Planned and set-aside surfaces in the Directory (${HELD.length})`. Line 58 becomes `...HELD`, so each planned page gets the screen checks. check-state.ts after line 1793: `check('every tool stands under a Directory heading', TOOLS.every((t) => !!t.group));`.

**Done when.** `pnpm typecheck && pnpm check:state` pass. After `pnpm build`, `pnpm smoke` prints `✓ Planned and set-aside surfaces in the Directory (24)` and a ✓ line for every `#/planned/...` address, in a browser that never opened Settings.

### F2 Open a planned page from its strip and its tab

- **After:** F1
- **Files:** `src/components/PlannedCard.tsx`, `src/components/OwnerTabs.tsx`, `src/screens/SettingsKit.tsx`

**Steps.** PlannedCard.tsx: in `PlannedTools` (23-26) delete `shown` and `shown &&`, and the `useStore` import. `PlannedTool` (28-34) becomes `<a className="of-tool !h-8 !min-w-8 !px-2 border border-dashed border-line" href={href(place.to)} data-testid="planned-tool">` with the same `title`, `aria-label` and icon; import `href` from '@/router'. Reword the comments at lines 1-2 and 22. OwnerTabs.tsx 49-62: the planned tab becomes `<a href={href(tab.to)} role="tab" aria-selected={false} title={tab.planned}>` with classes `px-3 py-1.5 text-body border-b-2 -mb-px border-dashed border-line text-ink-soft hover:text-ink`; the comment at line 12 says the tab opens its page. SettingsKit.tsx: line 36 drops the `!`; delete line 67 and the `useStore` import; line 176 passes `href={href(PLANNED.to)}`; draw the planned tab (145) and the Planned row (176) only when `PLANNED` is defined. If check:flowsheet reports the lens strip overlapping or cut off, stop and report; do not edit the suite.

**Done when.** `pnpm typecheck` passes and `grep -rn "ui.planned" src/components src/screens/SettingsKit.tsx` prints nothing. After `pnpm build`: `pnpm smoke`, `pnpm check:flowsheet` and `pnpm check:atlas` pass.

### F3 Delete the planned switch

- **After:** F1, F2
- **Files:** `src/screens/Settings.tsx`, `src/store.ts`, `src/lib/durable.ts`

**Steps.** Settings.tsx: delete line 196 and the 'Planned work' section (296-314). Give its link to the Theme title at line 204: `<SectionTitle right={<a className="text-table-dense text-accent hover:underline" href={href('/settings/kit')}>Interface kit</a>}>Theme</SectionTitle>`, so the kit keeps its one link. store.ts: delete lines 585-586 (`planned` in `ui`) and line 1054 (`planned: keptSwitch('planned')`). durable.ts: line 772 becomes `type Switch = 'calm';`; reword the comments at 25-26 and 768-771 to name less motion alone. Leave a browser's stored `openferment.planned` key; nothing reads it.

**Done when.** `grep -rn "ui.planned\|Show planned\|'planned')" src/store.ts src/lib/durable.ts src/screens/Settings.tsx` prints nothing. `pnpm typecheck && pnpm check:state` pass. After `pnpm build`, `pnpm smoke` prints ✓ for `#/settings` and `#/settings/kit`.

### F4 List planned and set-aside surfaces in Find

- **After:** F1
- **Files:** `src/components/CommandPalette.tsx`, `scripts/smoke.ts`, `src/data/nav.ts`

**Steps.** CommandPalette.tsx: import `HELD` at line 36. Add `planned?: boolean` to `Item` (53-64). After the TOOLS and VIEWS rows (182-190) add `...HELD.map((p) => ({ id: `n-${p.to}`, group: 'Navigate' as const, label: p.label, hint: p.state === 'planned' ? 'Planned' : p.does, icon: p.icon, planned: true, run: () => navigate(p.to) }))`. `scoreItem` (71-78) returns `Math.max(direct, viaAlias) * (it.planned ? 0.85 : 1)`, so a working tool found by an older name stays above a planned surface of that name. smoke.ts `plannedView`: after the loop, when a planned entry exists, open the Directory, press `/`, type the first entry's label, wait for `getByRole('option', { name: new RegExp(label) }).first()` and click it, wait for its level-1 heading. Do not open it with Enter: Enter runs the top row, and a working tool found by an alias stands above the planned surface (All runs has the alias 'studies'). nav.ts comments at lines 1-3 and 61: the Directory draws HELD as dashed cards, Find lists all three lists, a planned surface has a page.

**Done when.** `pnpm typecheck` passes. After `pnpm build`, `pnpm smoke` passes its planned case, which now finds the first planned entry by name in Find and opens it with a click on its row.

### F5 Record the default in ADR-025 and the surface list

- **After:** F1
- **Files:** `docs/DECISIONS.md`, `docs/PROGRESS.md`, `scripts/gen-surfaces.ts`, `docs/SURFACES.md`

**Steps.** DECISIONS.md ADR-025 (lines 174-175): replace 'A switch in Settings, off by default, also draws planned and set-aside surfaces as dashed cards.' with 'The Directory also draws each surface that is not yet working as a dashed card under its group. A planned card opens a page of what it does, what covers part of it today and what it needs.' Keep the 'Look again' sentence. PROGRESS.md lines 51-52: replace the sentence about the switch with 'The Directory draws each as a dashed card.' gen-surfaces.ts legend (lines 24-25): 'Set aside: its screens open at their addresses. The Directory draws it as a dashed card.' and 'Planned: the Directory draws it as a dashed card. Its page states what it does, what covers part of it today and what it needs.' Run `pnpm gen:surfaces`. Do not edit docs/SURFACES.md by hand.

**Done when.** `pnpm gen:surfaces --check` prints ✓. `cd core && uv run --all-extras pytest tests/test_guidance.py -q` passes (DECISIONS.md under 2,500 words, PROGRESS.md under 1,000).

### F6 Show today’s state on a planned page

- **After:** F1
- **Files:** `src/screens/Planned.tsx`, `scripts/smoke.ts`, `scripts/check-state.ts`

**Steps.** Planned.tsx: under the imports add `const TODAY = import.meta.glob<{ default: ComponentType }>('./planned/*.tsx', { eager: true });` and import `type ComponentType` from 'react'. In `Planned`, add `const Today = TODAY[`./planned/${place.to.slice('/planned/'.length)}.tsx`]?.default;`. Keep `data-testid="planned"` on the root div and move `max-w-[760px]` from the root div to the `<dl>`. After `</dl>` add `{Today && <section className="mt-6" data-testid="planned-today"><Today /></section>}`. Under that, for an entry whose `home` is `map`, add a paragraph with one link, `<a className="text-accent underline underline-offset-2" href="#/">Open the map</a>`. Reword the file’s first comment to name both parts. A file named src/screens/planned/<slug>.tsx then draws on the page at /planned/<slug>; no list registers it. smoke.ts, in the loop of `plannedView` after the facts check: `if (existsSync(join(ROOT, 'src/screens/planned', `${p.to.slice('/planned/'.length)}.tsx`))) await page.getByTestId('planned-today').waitFor();`. check-state.ts, after the check named 'a set-aside or planned surface states no number': add `existsSync` to the 'node:fs' import (line 45), and read the file names of `join(SRC, 'screens', 'planned')` with `readdirSync` when `existsSync` finds the folder, and add `check('each planned page body is named for a planned address', …)`, true when every name is `<slug>.tsx` for a HELD entry whose `to` is `/planned/<slug>`.

**Done when.** `pnpm typecheck && pnpm check:state` pass. After `pnpm build`, `pnpm smoke` passes its planned case and still reads `Does,Today,Needs,Attaches` on every planned page.

### F7 Keep a Directory card for a view that left the planned list

- **After:** F1
- **Files:** `src/data/nav.ts`, `src/screens/Directory.tsx`, `scripts/smoke.ts`

**Steps.** nav.ts: in the `Surface` interface add `/** A view the Directory also draws as a card. */ card?: true;`. Directory.tsx: import `VIEWS`; in `headed`, the tools of a group become `[...TOOLS, ...VIEWS.filter((v) => v.card)].filter((t) => t.group === g)`. A carded view draws with the same `card` function as a tool. smoke.ts `plannedView`: the expected count of `tool-card` becomes `TOOLS.length + VIEWS.filter((v) => v.card).length`. No entry carries `card` yet, so nothing changes on screen in this card.

**Done when.** `pnpm typecheck && pnpm check:state` pass. After `pnpm build`, `pnpm smoke` passes its planned case with the same counts as before.

## Relisting Protocols, Primer and Guild

### R1 Move Protocols from HELD to VIEWS

- **After:** F7
- **Files:** `src/data/nav.ts`, `docs/SURFACES.md`

**Steps.** nav.ts: cut the Protocols object from `HELD` (lines 302-311). Add it to `VIEWS` after 'Prediction ledger' (ends line 281) as `{ label: 'Protocols', state: 'working', home: 'directory', kind: 'view', group: 'Bench', to: '/runbooks/protocols', does: 'Write a bench protocol, keep its versions and run it', aliases: ['protocol', 'procedure', 'method', 'sop', 'bench steps'], icon: GitBranch }`. Delete `today`, `needs` and `slot`. Run `pnpm gen:surfaces`. No route changes: App.tsx:296-300 already serves it, and Find and the smoke read VIEWS. Give the Protocols entry `card: true`, so the Directory keeps its card under Bench.

**Done when.** `pnpm typecheck && pnpm check:state && pnpm gen:surfaces --check` pass. After `pnpm build`, `pnpm smoke` prints `✓ Protocols` for `#/runbooks/protocols` and its closing line counts 18 views.

### R2 Show the Protocols tab on every Runbooks page

- **After:** R1
- **Files:** `src/data/tabs.ts`, `src/screens/Runbooks.tsx`, `src/screens/Depositions.tsx`, `src/screens/RunbookLedger.tsx`

**Steps.** tabs.ts: delete lines 26-27 (`RUNBOOK_VIEW_TABS` and its comment) and reword the comment at line 19 to 'The tabs of Runbooks.'. In Runbooks.tsx (lines 12, 55), Depositions.tsx (lines 8, 26) and RunbookLedger.tsx (lines 11, 50) import and pass `RUNBOOK_TABS` in place of `RUNBOOK_VIEW_TABS`. Protocols.tsx:871 already draws `RUNBOOK_TABS`.

**Done when.** `grep -rn RUNBOOK_VIEW_TABS src` prints nothing. `pnpm typecheck && pnpm check:state` pass. After `pnpm build`, `pnpm smoke` passes, and `#/runbooks` shows four tabs, one named Protocols.

### R3 Move Primer and Guild from HELD to TOOLS

- **After:** R1
- **Files:** `src/data/nav.ts`, `scripts/check-state.ts`, `docs/SURFACES.md`, `docs/PROGRESS.md`

**Steps.** nav.ts: cut Primer and Guild from `HELD` (312-331) and append to `TOOLS`, each `state: 'working', home: 'directory', kind: 'tool', group: 'People'`, same `label`, `to`, `does` and icon, without `today`, `needs`, `slot`. Aliases: Primer `['learn', 'lessons', 'training', 'my path', 'practice']`; Guild `['matrix', 'competence', 'skills matrix', 'sign-off', 'assessors', 'bench check']`. Add three `VIEWS` (`kind: 'view'`, group People, icon `Users`, `aliases: []`): 'People' `/guild/people` 'Everyone on the ledger, their skills and their latest entry'; 'Skills' `/guild/skills` 'Skills required by protocol steps'; 'Checks' `/guild/checks` 'Witnessed checks of a skill at the bench'. check-state.ts line 1793: the label becomes 'a planned surface states no number'. PROGRESS.md: line 13 'twelve tools', line 15 reads 'Twelve tools' and adds Primer and Guild, the heading at line 49 becomes '## Planned' and its sentence drops 'and set-aside'. Run `pnpm gen:surfaces`.

**Done when.** `pnpm typecheck && pnpm check:state && pnpm gen:surfaces --check` pass. `cd core && uv run --all-extras pytest tests/test_guidance.py -q` passes. After `pnpm build`, `pnpm smoke` ends with '12 tools' and its planned case counts 13 tool cards: the 12 tools and the Protocols view.

### R4 Show the Skills and Lessons tabs on Catalogues

- **After:** R3
- **Files:** `src/data/tabs.ts`, `src/screens/Catalogues.tsx`, `src/App.tsx`

**Steps.** tabs.ts lines 59-68: `CATALOGUE_TABS` holds all four tabs (Strains, Products, Skills `/catalogues/skills`, Lessons `/catalogues/lessons`); delete `ALL_CATALOGUE_TABS` and its comment. Catalogues.tsx: line 45 imports `CATALOGUE_TABS` alone; line 567 draws `<OwnerTabs tabs={CATALOGUE_TABS} />`; the subtitle (559-564) is the one sentence 'Strains, products, skills and lessons for this project. An entry can be replaced. None can be deleted.'; delete `all` (line 556) if nothing else reads it; reword the header comment at lines 4-5. App.tsx lines 239-240: the comment names all four tabs and drops 'at their addresses alone'. scripts/smoke.ts keeps opening both addresses (lines 56-57).

**Done when.** `grep -rn ALL_CATALOGUE_TABS src` prints nothing. `pnpm typecheck` passes. After `pnpm build`, `pnpm smoke` prints ✓ for `#/catalogues`, `#/catalogues/skills` and `#/catalogues/lessons`, each drawing test id `catalogues`.

### R5 Delete the set-aside state

- **After:** R3, F1
- **Files:** `src/data/nav.ts`, `src/components/PlannedCard.tsx`, `scripts/gen-surfaces.ts`, `scripts/smoke.ts`, `docs/SURFACES.md`

**Steps.** Only when `HELD` holds no set-aside entry. nav.ts: line 63 becomes `state: 'planned';`; the comment at line 61 describes a planned surface alone; the comment at line 300 reads 'The planned areas. One that starts working moves to TOOLS or VIEWS, or joins its strip.' PlannedCard.tsx: line 16 prints 'Planned' with no ternary; reword the comments at lines 1 and 6. gen-surfaces.ts: delete the 'Set aside' legend bullet (line 24) and the '## Set aside' section (lines 35-37); line 63 logs `${HELD.length} planned`. smoke.ts: the planned case's label becomes `Planned surfaces in the Directory (${HELD.length})`, and the comment on `plannedView` names planned surfaces alone. Fix every place `pnpm typecheck` then names: each is a comparison with 'set-aside' that can no longer be true. Run `pnpm gen:surfaces`.

**Done when.** `grep -rn "set-aside\|Set aside" src scripts docs/SURFACES.md` prints nothing. `pnpm typecheck && pnpm check:state && pnpm gen:surfaces --check` pass. After `pnpm build`, `pnpm smoke` passes.

## Recipes

The entry files already spell out each card. Use a recipe when a card leaves a detail open.

### Recipe A, a working tool or view: the registry

Cut the entry's object from `HELD` (301-542). A tool with its own Directory card goes at the end of `TOOLS` (77-158) with `kind: 'tool'` and a `group` from `GROUPS`. A screen inside a tool goes into `VIEWS` (161-298) with `kind: 'view'` and its tool's group. Set `state: 'working'`, `home: 'directory'`, and `to` to the real address: under its tool's first segment (`/proforma/…`, `/postdoc/…`), or one new word for a new tool. Delete `today`, `needs` and `slot`. Add `aliases`: five to ten lowercase words a person would type, older names among them. `does` states only what the screen does today, with no digit. Keep the icon import. Add `'/planned/<slug>': '<new address>'` to `REDIRECTS` (561), pointing at a screen, never at another redirect. Do not commit yet: the smoke fails until recipe 2 adds the screen. A view that had a planned card gets `card: true` (card F7).

### Recipe A, continued: the route

Screen file: first line a comment naming what it shows and its source. Root `<div data-testid="<slug>">`; `PageHeader` (a view's eyebrow is its tool's label); `StateBlock` (src/components/ui.tsx:86) for `loading`, `failed` with the service's words, `unavailable`, and an empty block titled 'No … yet'. Read through a client in src/lib/ built on `apiFetch` (src/lib/project.ts:100) with types from src/api/types.gen.ts; copy `call` in src/lib/artifacts.ts:36. A read-only screen says 'Read only.' and draws no button. App.tsx: import the screen (20-62); add its branch in `Screen` (242-346) under its first segment; add the project parts it lists to `partsOf` (131-141); change `widthOf` (143) only if it is not the 1,600 px default; add it to the arrays at 624 and 626 only if it needs no project and reads nothing. A view: add `{ label, to }` to its tool's list in src/data/tabs.ts and draw `<OwnerTabs tabs={…} />` under the header.

### Recipe A, continued: the pins and the generated lists

smoke.ts `DRAWS` (61-73): add `'<new address>': '<slug>'`, the test id on the screen's root. If the screen has a pure function (a sort, a filter, a sum), export it and add one `check('<input> gives <result>', …)` to check-state.ts beside line 1793, against a value worked by hand, with no scientific value in the fixture. Run `pnpm gen:surfaces` and `pnpm gen:components`; after a new route, model or docstring also `pnpm gen:api`; after a tool change `pnpm gen:tools`. Never edit a generated file. A new tool also changes the count and the list at docs/PROGRESS.md lines 13 and 15. Run `pnpm typecheck && pnpm check:state && pnpm gen:surfaces --check && pnpm gen:components --check && pnpm test:core && pnpm build && pnpm smoke`. Commit recipes 1 to 3 as one commit, for example 'Add installed engines to Standards'.

### Recipe B, still planned: today’s state on the entry’s page

Use this when the full surface waits on an owner decision or new records. The entry stays in `HELD`. Create src/screens/planned/<slug>.tsx with a default export: a `SectionTitle` naming what is shown, then the rows the service or the store holds today in a `DataTable` or a plain table. If it reads the project, start with `<NoProject />` and wrap the rows in `<ProjectRead parts={[…]}>` (src/components/ServiceNotice.tsx); the frame draws neither on a planned page. Nothing held: a `StateBlock` titled 'No … yet'. Say 'Read only.' and draw links. The file’s name registers it (card F6). If `today` in nav.ts now says less than the page shows, reword it with no digit and run `pnpm gen:surfaces`. Run `pnpm gen:components`.

### Recipe C, in place on the flowsheet or the map

Use this when the entry's `home` is `flowsheet` or `map` and it works in place. Add the working control where its `slot` says: a lens to `LENSES` (src/workspace/Chrome.tsx:59) with its id in `Lens` (src/workspace/state.ts:52) and its reason in `lensesOf` (src/workspace/lens.ts:70); a path to `PATHS` (src/workspace/scale/Paths.tsx:10); a site view to `all` (src/atlas/site/SiteStage.tsx:345). A control the record cannot fill stays disabled with its reason, as `why[l.id]` does at Chrome.tsx:159-160. Then delete the entry from `HELD`: `PlannedTools` stops drawing its dashed link and the Directory its card. Delete its lucide import from nav.ts if nothing else uses it. Add `'/planned/<slug>': DIRECTORY` to `REDIRECTS`. Run `pnpm gen:surfaces`. No map figure enters a study, record or run (ADR-024). Leave src/workspace/ProposedChanges.tsx untouched.
