# Findings

- **After this plan:** Planned, with today’s state.
- **Where it shows:** Its page lists corrected values and kept comparisons.
- **Lane:** C, Review and access. **Cards:** FI-1 to FI-3.
- **Read first:** `docs/plans/surfaces/README.md`, the section Rules for every card.

## First form

Own page at /planned/findings, opened from its Directory card under Evidence. Under the four facts it says that no finding is published and that openFerment keeps no finding record. Two read-only lists show what the project holds that a finding would cite: the values a reviewer corrected (as published, corrected to, reviewer, when), each opening in the Review queue, where a value is challenged today; and the comparisons kept (title, number of runs, provenance, who, when), each opening its comparison page. Each list says "None yet" when empty. There is no publish control.

## Later

A finding record: a conclusion, the records, runs and comparisons it cites, its corrections, and an address to challenge it, published to named readers. Blocked on accounts, permission to publish and a new table.

## Decisions that wait for Sean

- Accounts, and who may publish a finding.
- Who a finding is published to: readers of this service only, or readers beyond 127.0.0.1, which is an exposure decision.
- What a finding record holds (conclusion, cited records and runs, version, corrections, challenge address); it needs a new table by migration.
- Whether a finding's text follows Postdoc's rule of no bare numbers, with numbers as typed values with origins.
- A licence for published content (ADR-012 records that there is none yet).

None of these blocks the cards below, unless a card says it waits.

## Traps

A corrected value or a comparison is not a finding: headings name them as what they are, and the page says none is published. The corrected list shows the corrections that stand. A withdrawn correction is left out. Rows differ in unit, so each value carries its unit in the cell. A comparison's provenance is the weakest of its runs (ADR-006); show it as served.

## What exists today

- No finding record, table, route or screen exists. The only mentions are the registry entry (src/data/nav.ts:392-401) and docs/SURFACES.md:64.
- Corrected values: store records carry corrected {value, unit}, original (the value as published), reviewer and rejectReason (src/lib/review.ts:50-58; publishedOf at line 67); decisionAt gives the time (src/store.ts:829). The service keeps each correction as a decision row and a record version (core/openferment_core/db/models.py:125-162).
- Where a value is challenged today: the Review queue at /guild?record=<id> (src/screens/Guild.tsx:173), where a reviewer rejects, corrects or undoes; each is a signed row (core/openferment_core/biorepo.py:286).
- Comparisons: GET /api/studies/comparisons (core/openferment_core/api.py:1645) returns StudyComparison {id, title, runIds, artifactId, provenance, by, at} (core/openferment_core/models.py:5982-5993). Client: listComparisons (src/lib/studies.ts:206). Page: /proforma/comparisons/<id> (src/App.tsx:291).
- Export: GET /api/studies/export (api.py:1715), downloadExport(by) (src/lib/studies.ts:282), writes study.json, study.md and the SFF files. It is the only way work leaves the service today.
- Nothing is published beyond the service: a changing request must come from a host the service answers to (core/openferment_core/guard.py:109).

## Cards

### FI-1 Show corrected values on the Findings page

- **After:** F6, SR-1
- **Files:** `src/screens/planned/findings.tsx`

**Steps.** Create src/screens/planned/findings.tsx, default export `Findings`. Read `projectId`, `records`, `decisionAt`, `papers` from `useStore`. With no project return `<NoProject />`; otherwise wrap in `<ProjectRead parts={['records']}>` ('@/components/ServiceNotice'). Draw `<p data-testid="findings-published">` saying no finding is published and openFerment keeps no finding record; `<SectionTitle>Corrected values</SectionTitle>`; one sentence: a value is challenged in the Review queue, where a reviewer rejects it, corrects it again or undoes the decision. Then, in a div with `data-testid="findings-corrections"`, `None yet.` or a plain table (markup of src/screens/BioRepoArtifacts.tsx line 112) over `standingDecisions(records, decisionAt).filter((l) => l.corrected)`: Value (`fieldName`, a link `href('/guild?record=' + encodeURIComponent(recordId))`), Paper (`shortCite`), As published and Corrected to (value and unit, `font-num`), Reviewer, Decided (`stamp` from '@/lib/proforma'). Run `pnpm gen:components`. The file’s name registers it: the planned page loads src/screens/planned/findings.tsx for the address /planned/findings (card F6). Edit no registry and no smoke map.

**Done when.** `pnpm typecheck` passes. After `pnpm build`, `pnpm smoke` prints ✓ for `#/planned/findings`, and its planned case finds test id `planned-today` on that page.

### FI-2 List the project's comparisons on the Findings page

- **After:** FI-1
- **Files:** `src/screens/planned/findings.tsx`

**Steps.** In src/screens/planned/findings.tsx (the file FI-1 made) add `<SectionTitle>Comparisons</SectionTitle>` and a section with `data-testid="findings-comparisons"`. Load `listComparisons(signal)` from '@/lib/studies' in a `useEffect` with an `AbortController`, keyed on `projectId` (copy `useRead`, src/screens/Settings.tsx line 400). Loading: `<StateBlock state="loading" title="Loading the comparisons." />`. Failure: `<StateBlock state="failed" title="The comparisons did not load." body={message} />`. Empty: `None yet.` Otherwise a plain table, newest `at` first: Comparison (`title`, a link `href('/proforma/comparisons/' + id)`), Runs (`runIds.length`, `font-num`), the title link wrapped in `<Tick p={provenance}>…</Tick>` from '@/components/Provenance', which needs children, as src/screens/BioRepoArtifacts.tsx line 129 does, Kept by (`by`, `Not named` when empty), Kept (`stamp(at)`). Add no button: a comparison is made in All runs.

**Done when.** `pnpm typecheck` passes, and `/#/planned/findings` in a project draws `[data-testid="findings-comparisons"]`, reading `None yet.` before any comparison is kept.

### FI-3 State the Findings page in the surface registry

- **After:** FI-2
- **Files:** `src/data/nav.ts`
- **Shared with other entries:** `src/data/nav.ts`. Add your lines and leave the rest as they are.

**Steps.** In src/data/nav.ts, in the `Findings` entry of `HELD` (line 393), change `today` from `No screen does this.` to `No finding is published. The Findings page lists the corrected values and the comparisons a finding would cite.` Leave `state: 'planned'`, `to`, `needs` and `slot` as they are: scripts/check-state.ts line 1790 holds a planned surface under /planned, and line 1792 refuses a digit in these lines. Run `pnpm gen:surfaces`, which rewrites docs/SURFACES.md. Do not edit docs/SURFACES.md by hand.

**Done when.** `pnpm gen:surfaces --check` and `pnpm check:state` pass.
