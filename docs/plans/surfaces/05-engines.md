# Installed engines

- **After this plan:** Working view.
- **Where it shows:** A tab of Standards, `/standards/engines`.
- **Lane:** B, Standards and Postdoc. **Cards:** EN-1 to EN-3.
- **Read first:** `docs/plans/surfaces/README.md`, the section Rules for every card.

## First form

The third tab of Standards, at /standards/engines, also found by name in Find. One card per engine from GET /api/engines: name, entry point, installed versions, worker and its state, the modules kept out of the service, the models it runs in the open project with their configurations, its last conformance verdict (linking to the Conformance tab), and the error that keeps it from use, in the service's words. Below, Postdoc's tools from GET /api/tools: name, description and input names, with the table's own search and CSV export. Read-only. With no project open it says to open one.

## Later

Each tool's family and whether it writes, and each engine's exact check command with a flag when the verdict is for an older version. Blocked by: ToolInfo and EngineInfo lack those fields (`Tool.writes` in tools/__init__.py and `conform_command` in ready.py hold them).

## Decisions that wait for Sean

- Installing or removing an engine from the screen would add or drop a dependency, which the owner decides (core/licences.toml). Not part of the first form.

None of these blocks the cards below, unless a card says it waits.

## Traps

GET /api/engines starts a cold worker and can take tens of seconds, so the loading state must stand until it answers. The train engine lists a project's trains, so with no project it reports an error; hence the no-project state. `inputSchema` is typed as an open object, so reading `properties` needs one narrow typed read. `version` is a map and the verdict's version is a string in the service's own format; do not compare them in the client.

## What exists today

- GET /api/engines, core/openferment_core/api.py:1481, built by core/openferment_core/engine/registry.py `info()` :251 and `infos()` :292.
- `EngineInfo` core/openferment_core/models.py:5825: name, entryPoint, version (distribution to version), worker, workerStatus (ready, cold, starting, failed, none), heavy[], things[], thingsAre, conformance, error. `EngineThing` :5663: id, title, kind, configurations[], defaultConfiguration, configurationTitles, precision {rtol, atol}.
- Client: `listEngines` src/lib/studies.ts:217; `toolOf(engine)` src/components/JobsTray.tsx:22 names an engine's tool. Read today by Proforma's Run a plant card (src/screens/Proforma.tsx:209-325) and src/lib/library.ts:51, never as a list of engines.
- GET /api/tools, core/openferment_core/api.py:2818, answers `ToolInfo[]` (models.py:1668): name, description, inputSchema. Built by `tools.infos()` core/openferment_core/tools/__init__.py:562. No client function calls it.
- `Tool` dataclass tools/__init__.py:252 also holds `writes`, `strict` and `scope`, which `ToolInfo` leaves out; docs/TOOLS.md (generated, 51 tools) lists family, kind and scope.
- src/components/DataTable.tsx:53: search, sort and CSV export for a list of rows.
- core/openferment_core/ready.py:330 `check_engines`: the same facts as rows of `pnpm ready`.

## Cards

### EN-1 Add the Installed engines view under Standards

- **After:** SD-5
- **Files:** `src/screens/StandardsEngines.tsx`, `src/data/tabs.ts`, `src/App.tsx`
- **Shared with other entries:** `src/data/tabs.ts`, `src/App.tsx`. Add your lines and leave the rest as they are.

**Steps.** Create default export `StandardsEngines`, root `data-testid="installed-engines"`: `PageHeader title="Standards"`, `OwnerTabs tabs={STANDARDS_TABS}`, and the no-project, loading and unavailable states copied from src/screens/StandardsConformance.tsx. Read `useRead(listEngines)`. One `Card` per engine (`data-testid="engine"`) holding a `dl` of rows: Engine (`toolOf(name)` from '@/components/JobsTray', then `name`); Entry point; Versions (each pair of `version`); Worker (`worker`, `workerStatus`; null reads 'None. It computes in the service’s process.'); Kept out of the service (`heavy`, or 'Nothing'); Models (each thing's `title`, `id`, `kind`, configurations; with none and `thingsAre` set, 'None in this project. Its models are {thingsAre}.'); Conformance ('Every check held', 'A check failed' or 'Never checked on this service', a link to `/standards/conformance`). An `error` reads 'Cannot be used: {error}' in `text-signal-warn`. Add `{ label: 'Installed engines', to: '/standards/engines' }` to `STANDARDS_TABS` (src/data/tabs.ts) and `if (b === 'engines') return <StandardsEngines />;` to the 'standards' case in src/App.tsx.

**Done when.** `pnpm typecheck` passes and `grep -c "b === 'engines'" src/App.tsx` prints 1.

### EN-2 Add Postdoc's tools table to Installed engines

- **After:** EN-1
- **Files:** `src/lib/studies.ts`, `src/screens/StandardsEngines.tsx`
- **Shared with other entries:** `src/lib/studies.ts`. Add your lines and leave the rest as they are.

**Steps.** src/lib/studies.ts: beside `listEngines` (line 217) add `export type ToolInfo = components['schemas']['ToolInfo'];` and `export const listTools = (signal?: AbortSignal) => call<ToolInfo[]>('/api/tools', { signal });`, and name the route in the file's header list. In StandardsEngines.tsx, under the engine cards, add `SectionTitle` 'Postdoc’s tools' with the count on the right, the sentence 'Postdoc, the HTTP endpoint and the MCP server call this one registry. docs/TOOLS.md gives each tool’s inputs and outputs.', and a `DataTable` (src/components/DataTable.tsx:53) inside `data-testid="tools"`: `rows` from `useRead(listTools)`, `rowKey` the name, columns Tool (`name` in `font-num`), Description (`description`) and Inputs (the keys of `inputSchema.properties` joined by commas, 'none' when it has none), `searchOf` the name and description, `exportName="openferment-tools"`, `emptyTitle="No tools are registered"`. Loading and failure read as the engines' do. Every `Column` needs both `render` and `value`.

**Done when.** `pnpm typecheck` passes and `grep -c 'listTools' src/screens/StandardsEngines.tsx` prints 1 or more.

### EN-3 List Installed engines as a view

- **After:** EN-2
- **Files:** `src/data/nav.ts`, `scripts/smoke.ts`, `docs/SURFACES.md`
- **Shared with other entries:** `src/data/nav.ts`, `scripts/smoke.ts`. Add your lines and leave the rest as they are.

**Steps.** src/data/nav.ts: delete the Installed engines object from `HELD` (lines 372-381) and add to `VIEWS`: label 'Installed engines', state 'working', home 'directory', kind 'view', group 'Exchange', to '/standards/engines', does 'The engines and Postdoc’s tools on this service', aliases ['engines', 'engine registry', 'tools', 'tool registry', 'mcp', 'workers'], icon Cpu. scripts/smoke.ts: add `'/standards/engines': 'installed-engines'` to `DRAWS` (line 61). Run `pnpm gen:surfaces`; do not edit docs/SURFACES.md by hand. Give the new VIEWS entry `card: true`, so the Directory keeps its card (card F7). Add `'/planned/engines': '/standards/engines'` to `REDIRECTS` in src/data/nav.ts, so an old address still opens the screen. Run `pnpm gen:components`: COMPONENTS.md lists the screen EN-1 added.

**Done when.** `pnpm check:state` and `pnpm gen:surfaces --check` pass; `pnpm build && pnpm smoke` exits 0 with a passing line for Installed engines.
