# Permits and operating history

- **After this plan:** Planned, with today’s state.
- **Where it shows:** Its page lists site data records; a unit’s panel gains a section.
- **Lane:** G, Flowsheet records. **Cards:** OH-1 to OH-3.
- **Read first:** `docs/plans/surfaces/README.md`, the section Rules for every card.

## First form

Two read-only places. Its own page at /planned/operating-history lists the project's site data records in a table (name, kind, verified or assumed, source with link, number of readings, who saved it and when) from the store's contexts, with 'No site data records yet' when empty and one sentence saying the project holds no permit, maintenance or failure records because no record type exists. In the flowsheet Inspector, a unit's panel gains a folded section 'Permits and operating history' that says none is recorded for that unit and lists the same site records by kind and name. No button: both are read-only and say so.

## Later

A unit's panel lists its permits, maintenance and failures with source, date and standing, and a form adds one. Blocked by the record type: a model, a unit ref, project_state validation, and keeping the new kinds out of the wider views in engine/scales.py.

## Decisions that wait for Sean

- Decide the record: three new kinds of the site data record (permit, maintenance, failure) with a unit ref, or a table of their own by migration.
- Decide where such a record may come from: typed by a named person only, or also extracted from a document through the Review queue.
- Confirm these records never enter a run, as ADR-020 says of site records.
- Decide whether a maintenance or failure record may name the person who did the work (personnel data is never committed).

None of these blocks the cards below, unless a card says it waits.

## Traps

The Inspector section states an absence on every unit; it is folded by default to stay quiet. The page shows only while planned pages route (App.tsx:330 reads the Settings switch); making that the default belongs to the shared work (card F1).

## What exists today

- Registry entry: src/data/nav.ts:502-511 (home flowsheet, kind panel, slot 'Side panel', to /planned/operating-history).
- Site data record type: core/openferment_core/models.py:6276 ContextKind = site, district, city, watershed, weather, region; model at :6336. No permit, maintenance or failure kind exists anywhere in the service.
- Client shape src/lib/contexts.ts:8-22: ContextRecord {id, kind, name, standing 'verified'|'assumed', source, sourceUrl?, date?, scope?, note?, span?, latitude?, longitude?, readings?[{label,value,unit,period}], by, at}; kindWords() at :22.
- Store: src/store.ts:523 contexts: ContextRecord[], filled from GET /api/state (store.ts:1262). Writes go through PUT /api/state/contexts/{id} (src/lib/location.ts:62, core api.py:2933).
- One record is shown, edited and removed in src/workspace/scale/StopPanel.tsx:20-106; the form is src/workspace/scale/ContextForm.tsx, opened by useScale.write (src/workspace/scale/store.ts:521).
- Service reads them only for the wider views: core/openferment_core/engine/scales.py:347 contexts_of, :381 _context_stop. ADR-020 (docs/DECISIONS.md:136): site records never enter a run.
- Unit side panel: src/workspace/Inspector.tsx:134-253 UnitView; its only per-unit history today is the format check (Findings, :245 and :438). Section component: src/workspace/bits.tsx:118.
- Project-gating helpers for a page: NoProject and ProjectRead in src/components/ServiceNotice.tsx:33 and :57.

## Cards

### OH-1 Show site data records on the Permits page

- **After:** F6
- **Files:** `src/screens/planned/operating-history.tsx`

**Steps.** Create src/screens/planned/operating-history.tsx with the default export OperatingHistory. Render `<NoProject />` then `<ProjectRead parts={['rows']}>` (src/components/ServiceNotice.tsx) around a `<Card className="p-4" data-testid="operating-history">` with h2 'Site data records'. Read `useStore((s) => s.contexts)`. Empty: `<StateBlock title="No site data records yet" body="A site record is saved from the map or from the flowsheet’s wider view." />`. Else a plain table, markup copied from src/screens/FlowsheetPage.tsx:31-53, columns Name, Kind (`kindWords(r.kind)` from '@/lib/contexts'), Standing ('Verified' or 'Assumed'), Source (an `<a target="_blank" rel="noreferrer">` when `r.sourceUrl`), Readings (`(r.readings ?? []).length`), Saved (`${r.by}, ${stamp(r.at)}`, stamp from '@/lib/proforma'). Under the table: `<p data-testid="operating-history-need">Read only. This project holds no permit, maintenance or failure records. openFerment has no record type for them.</p>`. The file’s name registers it: the planned page loads src/screens/planned/operating-history.tsx for the address /planned/operating-history (card F6). Edit no registry and no smoke map.

**Done when.** `pnpm typecheck` passes. After `pnpm build`, `pnpm smoke` prints ✓ for `#/planned/operating-history`, and its planned case finds test id `planned-today` on that page.

### OH-2 Add the permits section to a unit's Inspector panel

- **After:** the frame (F1 to F7) and the cards above it in this file
- **Files:** `src/workspace/Inspector.tsx`
- **Shared with other entries:** `src/workspace/Inspector.tsx`. Add your lines and leave the rest as they are.

**Steps.** In UnitView (src/workspace/Inspector.tsx:134), just before `<Findings sheet={sheet} at={u.findings} />` at line 245, add `<Section title="Permits and operating history" open={false}>`. Inside: `<p className="text-label text-ink-soft" data-testid="unit-history">No permit, maintenance or failure is recorded for {u.id}. openFerment has no record type for them.</p>`, then the project's site data from `useStore((x) => x.contexts)` (useStore is already imported at line 5): one `<div className="of-row">` per record with `<span className="text-ink-soft break-words">{kindWords(c.kind)}</span>` and `<span className="text-right break-words">{c.name}, {c.standing === 'verified' ? 'verified' : 'assumed'}</span>`; with none, `<p className="text-label text-ink-soft">No site data records yet.</p>`. Import kindWords from '@/lib/contexts'. Add no button and no link.

**Done when.** `pnpm typecheck` and `pnpm check:state` pass; with a unit selected on a flowsheet, `[data-testid=unit-panel]` holds a button named 'Permits and operating history' with aria-expanded=false, and pressing it shows `[data-testid=unit-history]`.

### OH-3 Update the Permits entry's Today line

- **After:** OH-1, OH-2
- **Files:** `src/data/nav.ts`, `docs/SURFACES.md`
- **Shared with other entries:** `src/data/nav.ts`. Add your lines and leave the rest as they are.

**Steps.** In src/data/nav.ts:506 set `today: 'Its page lists the project’s site data records, each marked verified or assumed. A unit’s panel says that none is recorded for it.'`. Keep `to`, `state: 'planned'` and `needs` as they are: scripts/check-state.ts:1790 keeps a planned address under /planned, and :1792 refuses a digit in does, today or needs. Run `pnpm gen:surfaces` to rewrite docs/SURFACES.md; never edit that file by hand.

**Done when.** `pnpm gen:surfaces --check` and `pnpm check:state` pass.
