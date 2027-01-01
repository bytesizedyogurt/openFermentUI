# Standards

- **After this plan:** Working tool.
- **Where it shows:** `/standards`.
- **Lane:** B, Standards and Postdoc. **Cards:** SD-1 to SD-5.
- **Read first:** `docs/plans/surfaces/README.md`, the section Rules for every card.

## First form

A page at /standards with a Directory card under Exchange and two tabs. Specifications lists the four documents an engine builder reads (engine contract, SFF, runs, worker protocol) as bundled with this build: title, first paragraph, section count and repository path; each opens and reads in the page. Conformance shows, for every engine GET /api/engines lists, its last verdict: the eight checks, each held or failed with the check's own words, who ran it, when and at which version, or 'Never checked on this service'. It prints the command that runs the checks. Read-only: it says it cannot start a check and that no test files are published yet.

## Later

A control that starts a conformance run and follows it, and test files an outside engine can be checked against. Blocked by: no route runs the checks (the command makes and drops its own database), and no test files exist or have a licence.

## Decisions that wait for Sean

- Whether the service may start a conformance run from the page: the command creates and drops a scratch database on the configured PostgreSQL server.
- What the published test files are, where they are published and under which licence. Choosing a licence is the owner's.

None of these blocks the cards below, unless a card says it waits.

## Traps

Markdown.tsx is shared with Primer lessons and protocols, so the three additions must leave text that draws today unchanged. The specifications are bundled at build time and can differ from a service running another commit; the page says 'As bundled with this build.' Relative links in docs/api/*.md draw as text and nested lists draw flat. GET /api/engines waits for a cold worker, so the Conformance tab needs its loading state. `?raw` imports belong in src/lib/standards.ts only: nav.ts and tabs.ts are imported by Node scripts.

## What exists today

- docs/api/engines.md (1088 lines): the engine contract as Markdown; its Conformance section is lines 763-897. docs/api/sff.md, docs/api/runs.md and docs/api/workers.md are the three other documents it names (engines.md lines 9-13).
- core/openferment_core/engine/conform.py:60-69 `CHECKS`: the eight checks by number and words. `keep()` :595 and `latest()` :613 write and read one row per engine in `engine_checks`, the machine's and no project's.
- core/openferment_core/models.py:5784-5801: `EngineCheck {number, check, ok, said}` and `EngineConformance {engine, version, ok, checks[], by, at}`.
- GET /api/engines, core/openferment_core/api.py:1481, answers `EngineInfo[]` (models.py:5825), each with `conformance` (the last verdict or null) and `error`.
- Client: `listEngines` src/lib/studies.ts:217, type `EngineInfo` :135. src/screens/Proforma.tsx:271 already warns when an engine's last check failed.
- src/components/Markdown.tsx:55: tables, lists, h2 to h4, blockquotes; no fenced code, no wrapped list items, no escaped pipes. Used by PrimerLesson, ProtocolDetail, Catalogues.
- src/components/OwnerTabs.tsx and src/data/tabs.ts: the tab strip every tool uses (FermOS.tsx:336-344 is the pattern).
- core/openferment_core/ready.py:312 `conform_command` and :330 `check_engines`: `pnpm ready` prints each engine's verdict and the command that checks it again.
- src/screens/Settings.tsx:400 `useRead`: the read-with-failure hook, local to Settings today.

## Cards

### SD-1 Move useRead from Settings to src/lib/useRead.ts

- **After:** the frame (F1 to F7) and the cards above it in this file
- **Files:** `src/lib/useRead.ts`, `src/screens/Settings.tsx`
- **Shared with other entries:** `src/screens/Settings.tsx`. Add your lines and leave the rest as they are.

**Steps.** Create src/lib/useRead.ts exporting `useRead<T extends object>(ask: ((signal: AbortSignal) => Promise<T>) | null): T | string | null`, moved from src/screens/Settings.tsx lines 399-411 with its comment and the imports it needs (`useEffect`, `useState`, `ServiceDown` from '@/lib/http', `PostdocDown` from '@/lib/postdoc'). One change: any other failure that is an `Error` reads `e.message` in place of `String(e)`, so a refusal shows the service's words without the class name. Delete the function from Settings.tsx, import it from '@/lib/useRead', and remove the imports Settings no longer uses (tsc names them). Callers pass a stable function such as the module-level `listEngines`, because the effect runs again when `ask` changes.

**Done when.** `pnpm typecheck` passes; `grep -c 'function useRead' src/screens/Settings.tsx` prints 0; `pnpm build && pnpm smoke` still passes the About screen (testid `about`).

### SD-2 Render fenced code, wrapped list items and escaped pipes in Markdown

- **After:** the frame (F1 to F7) and the cards above it in this file
- **Files:** `src/components/Markdown.tsx`, `scripts/check-state.ts`
- **Shared with other entries:** `scripts/check-state.ts`. Add your lines and leave the rest as they are.

**Steps.** In `Markdown` (src/components/Markdown.tsx:55): (1) before the table branch, a line whose trim starts with three backticks opens a block: collect lines up to the next such line, skip both fences, and push `<pre className="my-3 overflow-x-auto rounded-input bg-surface-0 p-3 font-num text-table-dense">` holding the lines joined by newlines, unformatted; add the same test to the paragraph loop's stop conditions. (2) In the bullet and numbered branches, after an item's line, append each following line that starts with two or more spaces, is not blank, and is neither a list item nor a fence, joined by a space. (3) Split table rows on `/(?<!\\)\|/` and turn `\|` into `|` in each cell. In scripts/check-state.ts add one `check('markdown draws fenced code, wrapped items and escaped pipes', ...)` that renders `Markdown` with `renderToStaticMarkup` (as scripts/chain-checks.ts:9) and looks for one `<pre>`, one `<li>` for a two-line item and a cell reading `a | b`.

**Done when.** `pnpm check:state` prints the line `markdown draws fenced code, wrapped items and escaped pipes` as passed, and `pnpm typecheck` passes.

### SD-3 Add the Specifications reader and the Standards tabs

- **After:** SD-2
- **Files:** `src/lib/standards.ts`, `src/screens/Standards.tsx`, `src/data/tabs.ts`, `scripts/check-state.ts`
- **Shared with other entries:** `src/data/tabs.ts`, `scripts/check-state.ts`. Add your lines and leave the rest as they are.

**Steps.** src/lib/standards.ts: first line `/// <reference types="vite/client" />` (as src/atlas/chain/index.ts:1). Export `SPECS`, four entries with ids engines, sff, runs, workers: `{ id, file: 'docs/api/<id>.md', load: () => import('../../docs/api/<id>.md?raw').then((m) => m.default) }`. Export `outline(md)` returning `{ title, intro, sections }`: the first `# ` line, the first paragraph after it, every `## ` heading. src/data/tabs.ts: `STANDARDS_TABS` with Specifications `/standards` and Conformance `/standards/conformance`. src/screens/Standards.tsx: default export `Standards({ doc }: { doc?: string })`, root `data-testid="standards"`, `PageHeader title="Standards"`, `OwnerTabs`, one effect loading the four texts. Without `doc`: a `Card` per document with its title linking to `/standards/spec/<id>`, intro, section count and `file`, under the line 'As bundled with this build.' With `doc`: the text after its title line in `Markdown`, `data-testid="spec-text"`; an unknown id draws `StateBlock` 'No specification has this address.' scripts/check-state.ts: one `check` of `outline` on a literal string.

**Done when.** `pnpm typecheck` passes and `pnpm check:state` prints the new `outline` check as passed (label: `a specification's outline gives its title, first paragraph and sections`).

### SD-4 Add the Conformance tab of Standards

- **After:** SD-1, SD-3
- **Files:** `src/screens/StandardsConformance.tsx`

**Steps.** Create default export `StandardsConformance`, root `data-testid="standards-conformance"`, with `PageHeader title="Standards"` and `OwnerTabs tabs={STANDARDS_TABS}`. With no open project (`useStore((s) => s.projectId)`) say 'Open a project to list the engines.' and ask nothing. Otherwise `useRead(listEngines)` (src/lib/studies.ts:217): null draws `StateBlock state="loading"` 'Loading the engines.'; a string draws `StateBlock state="unavailable"` with it. Per engine, a `Card` (`data-testid="conformance-engine"`): its name; `conformance` null reads 'Never checked on this service.'; else 'Every check held' or 'A check failed', `stamp(at)` (src/lib/proforma.ts:184), `by`, `version`, and a table of `checks`: number, `check`, 'Held' or 'Failed', `said`. Above the cards: 'Checks run from the command line: `cd core && uv run python -m openferment_core.engine.conform <engine>`. `pnpm ready` prints the full command for an engine whose checks are missing, out of date or failing. This page shows the last result and cannot start a check. Published test files: none yet.'

**Done when.** `pnpm typecheck` passes and `grep -c 'conformance-engine' src/screens/StandardsConformance.tsx` prints 1 or more. The smoke case added by the routing task opens it.

### SD-5 Route Standards and list it as a tool

- **After:** SD-3, SD-4
- **Files:** `src/App.tsx`, `src/data/nav.ts`, `scripts/smoke.ts`, `docs/SURFACES.md`
- **Shared with other entries:** `src/App.tsx`, `src/data/nav.ts`, `scripts/smoke.ts`. Add your lines and leave the rest as they are.

**Steps.** src/App.tsx: import both screens; in `Screen`'s switch (before `case 'settings'`, line 327) add `case 'standards': if (b === 'conformance') return <StandardsConformance />; return <Standards doc={b === 'spec' ? c : undefined} />;`. Add 'standards' to the 'page' list in `widthOf` (line 143) and to the two lists beside `<NoProject />` (lines 624 and 626): the specifications need no project and no service. src/data/nav.ts: delete the Standards object from `HELD` (lines 362-371) and add to `TOOLS` after Postdoc: label 'Standards', state 'working', home 'directory', kind 'tool', group 'Exchange', to '/standards', does 'Read the file format and the engine contract; see each engine’s last conformance result', aliases ['specification', 'engine contract', 'file format', 'conformance', 'worker protocol'], icon ScrollText. scripts/smoke.ts: add `{ label: 'Conformance', to: '/standards/conformance' }` to `ALSO` (line 48), and `'/standards': 'standards'` and `'/standards/conformance': 'standards-conformance'` to `DRAWS` (line 61). Add `'/planned/standards': '/standards'` to `REDIRECTS` in src/data/nav.ts, so an old address still opens the screen. Run `pnpm gen:surfaces` and `pnpm gen:components`; do not edit docs/SURFACES.md or COMPONENTS.md by hand.

**Done when.** `pnpm check:state` and `pnpm gen:surfaces --check` pass; `pnpm build && pnpm smoke` exits 0 with passing lines for Standards and Conformance.
