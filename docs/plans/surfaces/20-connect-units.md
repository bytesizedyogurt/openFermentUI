# Place and connect units

- **After this plan:** Planned, with today’s state.
- **Where it shows:** Its page lists unit types; a saved run links to a train.
- **Lane:** G, Flowsheet records. **Cards:** CU-1 to CU-3.
- **Read first:** `docs/plans/surfaces/README.md`, the section Rules for every card.

## First form

Its page at /planned/connect-units lists the unit types the service can place today, from the pureOS catalogue: name, stage, inlets, outlets and whether it has a cost model, with a link to New train and one sentence saying a flowsheet itself cannot gain a unit. On the flowsheet, the tool strip beside Pick and Probe gains one link, 'Open as train', drawn only when the sheet is a saved run: it opens the pureOS Builder reading that run's product path into a train, where units are added, removed and connected. The Builder already says which units it left out and why. Nothing on the flowsheet is edited.

## Later

Add a unit on the canvas, drag a stream between ports, validate and run. Blocked by the builder in the service: a unit catalogue for whole plants, a validate route for topology, and a worker op that builds the edited system.

## Decisions that wait for Sean

- Decide how an edited flowsheet runs: a worker op that builds a system from an edited SFF or recipe (no arbitrary code), or pureOS trains as the only editable topology.
- Decide whether an edit writes a new immutable flowsheet record with its parent named, as imports are insert-only.
- Decide whether adding a unit may move the drawing: ADR-019 says the layout depends only on connections.

None of these blocks the cards below, unless a card says it waits.

## Traps

from-run reads only the units on the product path whose class is a catalogue type; the Builder lists the rest as left out, and may refuse a run. The link's title says 'product path' so it does not promise the whole plant. The catalogue route needs an open project.

## What exists today

- Registry entry: src/data/nav.ts:522-531 (kind tool, slot 'Canvas tools', needs a flowsheet builder in the service).
- A flowsheet record is immutable: imports are insert-only (engine/sff.py), and a sheet without a model says 'Read only. You can trace and pin values.' (src/workspace/Chrome.tsx:342-354 ReadOnly). A runnable plant changes inputs only (Inspector.tsx:230 'Inputs you can change').
- Canvas tools today: Pick and Probe (src/workspace/Chrome.tsx:358-392 TOOLS, ToolStrip).
- pureOS Builder does add, remove and connect units in a train: src/screens/PureOSBuilder.tsx (unitOf, routeChoices in src/lib/pureos.ts:323, :335); routes POST /api/pureos/train/validate, /check, /run (core api.py:2669-2718).
- Unit catalogue, data with no simulator: GET /api/pureos/catalogue (api.py:2787), client pureosCatalogue() src/lib/pureos.ts:148; UnitType {id, name, stage, insOuts[{side,name,onward,what}], costModel, specCount, notes}.
- A run's units read into a train: POST /api/pureos/train/from-run (api.py:2699) answers {train, unmapped[{unitId, unitClass, why}], notes, refusals}; address builderFromRunPath(artifactId) = /pureos/build/new?from=… (src/lib/pureos.ts:217). The flowsheet has no link to it; PureOSTrain.tsx:144 and the Builder's own chooser (PureOSBuilder.tsx:1307) do.
- The open run's artifact: useSheet().report.run.artifactId (src/workspace/state.ts:184; EngineRun.artifactId).

## Cards

### CU-1 List placeable unit types on the Place and connect page

- **After:** F6
- **Files:** `src/screens/planned/connect-units.tsx`

**Steps.** Create src/screens/planned/connect-units.tsx with the default export ConnectUnits, root `data-testid="connect-units"`. Render `<NoProject />`. With a projectId, call `pureosCatalogue(signal)` (src/lib/pureos.ts:148) in an effect with an AbortController (pattern: src/screens/FlowsheetPage.tsx:62-73). First a paragraph: 'A flowsheet cannot gain a unit here. You can add and connect these unit types in a pureOS train. A library plant’s inputs can be changed; an imported file is read only.' then `<LinkButton to="/pureos/build/new">New train</LinkButton>` (src/components/ui.tsx:140). Then a `<Card className="p-4">` with a plain table (markup from FlowsheetPage.tsx:31-53): Unit type (`t.name`), Stage (`t.stage`), Inlets and Outlets (`t.insOuts.filter((p) => p.side === 'in').map((p) => p.name).join(', ') || 'none'`, and 'out'), Cost model ('Yes' or 'No' from `t.costModel`). Loading, failed and empty ('The catalogue lists no unit types.') use StateBlock. The file’s name registers it: the planned page loads src/screens/planned/connect-units.tsx for the address /planned/connect-units (card F6). Edit no registry and no smoke map.

**Done when.** `pnpm typecheck` passes. After `pnpm build`, `pnpm smoke` prints ✓ for `#/planned/connect-units`, and its planned case finds test id `planned-today` on that page.

### CU-2 Link a run's flowsheet to a train of its units

- **After:** the frame (F1 to F7) and the cards above it in this file
- **Files:** `src/workspace/Chrome.tsx`
- **Shared with other entries:** `src/workspace/Chrome.tsx`. Add your lines and leave the rest as they are.

**Steps.** In ToolStrip (src/workspace/Chrome.tsx:370-392), after `TOOLS.map(...)`, compute `const from = s.sheet && s.report && !s.compare && s.report.run.id === s.sheet.runId ? s.report.run.artifactId : null;` and render, only when `from` is set: `<a className="of-tool" href={href(builderFromRunPath(from))} title="Read this run’s product path into a pureOS train. Add, remove and connect units there." aria-label="Open as train" data-testid="tool-train"><Workflow size={16} aria-hidden />{!tight && 'Open as train'}</a>`. Import `href` from '@/router' and `builderFromRunPath` from '@/lib/pureos'; Workflow is already imported at line 29. Draw nothing when there is no artifact (an imported file, a library record, a comparison): no disabled control.

**Done when.** `pnpm typecheck` passes; on a saved run's flowsheet `[data-testid=tool-train]` has an href ending `/pureos/build/new?from=<that run's artifactId>` and following it shows `[data-testid=builder-from-run]` or `[data-testid=builder-from-run-refused]`; on an imported file the element count is 0.

### CU-3 Update the Place and connect entry's Today line

- **After:** CU-1, CU-2
- **Files:** `src/data/nav.ts`, `docs/SURFACES.md`
- **Shared with other entries:** `src/data/nav.ts`. Add your lines and leave the rest as they are.

**Steps.** In src/data/nav.ts:526 set `today: 'Its page lists the unit types a pureOS train can place. A run’s flowsheet opens as a train, where units are added and connected. An imported file is read only.'`. Keep `to`, `state` and `needs`. No digits. Run `pnpm gen:surfaces`.

**Done when.** `pnpm gen:surfaces --check` and `pnpm check:state` pass.
