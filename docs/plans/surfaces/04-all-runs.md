# All runs, comparisons, ranges, rechecks and exports

A person opens All runs to find a result, compare it, see its range, learn which results used a record that has since changed, and check a file they exported. These views help them decide which result to use and which one to run again.

## What a person sees

Every page below has its PageHeader, then one strip: **All runs** (`/proforma/studies`), **Comparisons** (`/proforma/studies/comparisons`), **Result ranges** (`/proforma/studies/ranges`), **Results to recheck** (`/proforma/studies/recheck`), **Check an export** (`/proforma/studies/check`). Each page loads with `StateBlock state="loading"` and fails with `state="failed"`, the service's message and a **Try again** button. With no project open, each shows `NoProject`.

**All runs.** Subtitle "Every run in this project." It holds Runs and Scenarios. The header's actions read "Export all runs (.zip)" and "Flowsheet files". A run whose source has changed carries one mark under its name, "A source was corrected after this run", linked to Results to recheck. When the record was rejected, the mark reads "A source was rejected after this run".

**Comparisons.** Subtitle "Runs set side by side, with the predictions made from each." One card per comparison, newest first: its title (a link to the comparison's page), its provenance badge, who made it and when. Empty: title "No comparisons yet", body "In All runs, select two or more runs, then choose Compare runs.", button "All runs". Inside a card, one row per run:

| Column | Reads | Words when there is no value |
|---|---|---|
| Run | the run's name, a link to its page; the first row adds "Baseline"; a changed source adds the mark All runs shows | |
| Inputs set against the baseline | each differing input as "label: value, baseline value", with units, a sampled value with "(low to high)" after it; four at most, then "N more" linked to the comparison's page; empty for the baseline | "No set input differs from the baseline" |
| Price | the solved price with its unit; a sampled run adds "base case", its 5th to 95th percentile and the basis | "No price" |
| Change from the baseline | percent with its sign; empty for the baseline | "Not available" |
| Locked predictions | label, predicted value or range with unit, then the observed value with unit (a link to its deposition) and "Met" or "Missed" | "Not measured yet" for an untested one, "None locked" for a run with none |

**Result ranges.** Subtitle "The stored range of each result, and the inputs that rank with the price." First an interval plot: one line per run from its 5th to its 95th percentile, a tick at the median, the run's name on the left (a link), the three values on the right. Lines share an axis only when quantity, unit and basis agree, so each such group is its own figure with the unit and basis in its heading. Below the plot, the table "Inputs by rank correlation with the price" for the run chosen in the plot (the newest sampled Proforma run at first). Its columns are **Input**, **Low to high sampled** (two values and the unit), **Rank correlation** (the stored Spearman value with its sign) and **Rests on** (record, assumption, AI model estimate, bench measurement or saved result, with its link; an input from several records shows each record's value beside its citation), in the run's stored order. The chosen run carries the changed-source mark All runs shows. The first row that rests on an assumption or an AI model estimate carries the mark "Highest-ranked assumption" or "Highest-ranked estimate". Under the table: "Rank correlation orders the inputs of this run. It is computed over the sampled ranges shown."

Two kinds of run store a range today. A Proforma scenario's run (`proforma.run`) stores price percentiles, and its artifact stores `output.sensitivity`. A fermOS forecast (`growth_forecast`) stores the 5th percentile, median and 95th percentile of each final state, with no price. A plant run (`library.run`) solves one case. Empty: title "No run has a stored range yet", body "A Proforma scenario samples every input that has a low and a high, and stores the range of its price. A plant run solves one case and stores one price.", buttons "Open Proforma" (`/proforma`) and "fermOS forecast" (`/fermos/forecast`). For a chosen forecast: "This result is a forecast and has no price, so its inputs have no correlation with one." For a run with every input held at one value: "Every input of this run is held at one value."

**Results to recheck.** Subtitle "Records corrected or rejected after a result used them." Columns: **Record** (field name and a citation link), **Value the result used**, **Value now**, **Change** (percent, or the difference in degrees for a temperature), **Runs**, **Comparisons**, **Runbooks** (each a link; a locked runbook adds "Locked"). Rejected records come first and "Value now" reads "Rejected" with the reason and the reviewer. The rest sort by the size of the relative change. Where no change can be computed, both values stand and the Change cell gives the reason: the unit tables' own reason or "The two units do not convert", "The value used was zero", or "The result stores one value for its N records". Empty: title "No result needs a recheck", body "Every record used by a saved result still has the value the result used."

**Check an export.** Subtitle "Compare an exported file with the manifest inside it." One file chooser, "Export file (.zip)". The results appear once a file is chosen. A match reads "All N files match the manifest." A mismatch reads "M files differ from the manifest." in the warn tone. Both are followed by the project, the export's time, who exported it, and "The manifest travels inside the same file. A match shows the files are complete and unchanged since the manifest was written." Files that differ come first in a table (File, Problem, In the manifest, In the file), with the problem "Missing", "Size differs", "SHA-256 differs" or "Not listed in the manifest". Matching files fold under "N matching files". A file of another kind reads "This file is not an openFerment export." with the service's reason. A zip that does not open, one with a damaged member, and one that unpacks past 512 MB read "This file could not be checked." with the reason. The service's 422 message holds both sentences, and the page shows it as it comes. Nothing is saved.

## Cards

### A-1 Read a comparison as one row per run
- **After:** nothing.
- **Files:** `src/lib/comparisons.ts` (new), `src/screens/ProformaComparison.tsx`, `src/lib/artifacts.ts`, `scripts/check-state.ts`.

**Steps.** Move `ComparedRun`, `ComparedRow`, `ComparedValue`, `comparedOf`, `shown` and `pct` out of `ProformaComparison.tsx` into `src/lib/comparisons.ts`, export them and import them back. Change `comparedOf` to take the artifact's output, so a list of artifacts can use it. Add `comparisonRows(output, ledger)`, where `ledger` is what `ledgerRows(runbooks, depositions)` returns (`src/engine/ledger.ts`; type it `ReturnType<typeof ledgerRows>`). Per run `i` it returns `{ artifactId, baseline, changed, price, predictions }`: `changed` holds each entry of `output.values` whose cell `i` differs from cell 0 in value or unit; `price` is the `rows` entry with key `price.solvedPrice`, its unit, `values[i]` and `change[i]`, or null; `predictions` are the ledger rows with `prediction.artifactId === artifactId`. Give `listArtifacts` in `src/lib/artifacts.ts` an optional `tools: string[]`, sent as repeated `tool` parameters (`GET /api/biorepo/artifacts?tool=study.comparison`).

**Done when.** New `check(...)` lines beside "each surface has its own name and address" pass with placeholder keys and unit `u`: an equal input is left out, a run with no price row gives null, a zero baseline keeps a null change, and an untested prediction keeps `held` null. `pnpm typecheck` passes and a comparison's page looks the same as before.

### A-2 Build the Comparisons page
- **After:** A-1.
- **Files:** `src/screens/Comparisons.tsx` (new), `src/App.tsx`, `src/data/tabs.ts`.

**Steps.** In `tabs.ts` add `STUDIES_TABS` with All runs and Comparisons. The page has root test id `comparisons` and `<OwnerTabs tabs={STUDIES_TABS} />` under its PageHeader. Load `listComparisons`, `listRuns`, `listScenarios` and `listArtifacts(signal, ['study.comparison'])` together in one effect, as `ProformaStudies.tsx` loads its lists; an artifact's id is its comparison's id. Read `runbooks` and `depositions` from `useStore`. Name runs with `runLabel` and `usePlantNames`, as `ProformaStudies.tsx` does; name an input with `inputLabel(key)` from `@/lib/params`; write values with `inputWords(value, { key, unit }, 'plant')` and the price with `words(show(value, unit))`. Link an observed value with `depositionPath`. Draw each table in a `Card` with the columns and words above. A comparison whose artifact is absent reads "The result of this comparison could not be read." In `App.tsx`, case 'proforma', add `if (b === 'studies' && c === 'comparisons') return <Comparisons />;` above the 'studies' line, and give `/proforma/comparisons` with no id the same component.

**Done when.** In the test project, `/#/proforma/studies/comparisons` lists one card per comparison, each with its runs in the order compared, the baseline first, and a price with its unit.

### A-3 Give All runs its strip and list Comparisons once
- **After:** A-2, D-1 in `00-directory.md`.
- **Files:** `src/screens/ProformaStudies.tsx`, `src/data/nav.ts`, `scripts/smoke.ts`.

**Steps.** In `ProformaStudies.tsx` draw `<OwnerTabs tabs={STUDIES_TABS} />` under the PageHeader, delete the `studies-comparisons` card, `listComparisons` and the `comparisons` state, and set the subtitle above. In `nav.ts` take `studies` and `comparisons` out of the aliases of All runs and add `scenarios`. Add to VIEWS Comparisons: to `/proforma/studies/comparisons`, in `/proforma/studies`, does "See runs side by side, with the predictions made from each", aliases `['compare', 'compare runs', 'baseline', 'difference']`. Keep the planned Studies entry and set its `now: ['/proforma/studies/comparisons']`. Add `'/proforma/studies/comparisons': 'comparisons'` to DRAWS. Run `pnpm gen:surfaces` and `pnpm gen:components`.

**Done when.** The comparisons stand on one page only, the strip marks the open tab, `pnpm check:state` passes, and `pnpm build && pnpm smoke` opens both addresses on an empty project.

### A-4 Read the stored ranges and draw the interval plot
- **After:** nothing.
- **Files:** `src/lib/ranges.ts` (new), `src/components/figures/IntervalPlot.tsx` (new), `src/components/figures/index.ts`, `scripts/check-state.ts`.

**Steps.** `storedRanges(runs)` reads `outputs.values` of each run with `status === 'done'`. For `tool === 'proforma.run'` take `quantiles.p5`, `quantiles.p50` and `quantiles.p95`, each with its unit and basis. For `growth_forecast` take each `finals.<role>` value with a `low` and a `high`; its value is the median. Return groups `{ quantity, unit, basis, lines: [{ runId, low, median, high }] }` keyed by quantity, unit and basis; skip a run that lacks one of the three numbers. `sampledRanges(inputs)` reads an artifact's basis inputs as `_specs` in `core/openferment_core/proforma.py` does: several `<key> record` values give their smallest and largest; `<key> low` and `<key> high`, `<key> fit low` and `<key> fit high`, `<key> vessel low` and `<key> vessel high` give the pair; equal ends are held and left out. It returns `{ [key]: { low, high, unit, source } }`. `IntervalPlot` takes one group, its run names and `chosen`, and draws inside `FigureFrame` with the row layout of `IntervalLedger.tsx`, `markColor` and the dash of each run's provenance. Export its `toTable` (Run, Low, Median, High, Unit, Basis).

**Done when.** `check(...)` lines with placeholder names and unit `u` hold: two bases give two groups, a run with one value is skipped, three record inputs give their ends, equal ends are left out. `pnpm check:figures` and `pnpm typecheck` pass.

### A-5 Build the Result ranges page
- **After:** A-3, A-4.
- **Files:** `src/screens/ResultRanges.tsx` (new), `src/App.tsx`.

**Steps.** Root test id `result-ranges`, `STUDIES_TABS` under the PageHeader, address part `ranges`. Load `listRuns`. Draw one `IntervalPlot` per group. Choosing a line sets `?run=<id>` in the address; the line's name opens `/proforma/runs/<id>`. For the chosen run read `runReport(id)` and take `output.sensitivity` and the basis inputs from its artifact. Label inputs with `inputLabels` from `src/screens/ProformaBiosteam.tsx` over the flowsheet that `proformaShelf` returns. Show sources with `SOURCE_WORDS` and `BasisSourceWords` from `FigureFrame.tsx`; several records of one input show as that many `CitationChip`s. Put the mark on the first row whose `sourceKind` is `assumption` or `model-estimate`. Write the empty and no-table sentences exactly as above.

**Done when.** The page shows the empty state with both buttons in a project whose runs are all plant runs. In a project with a run of a Proforma scenario, the plot's three values equal the percentiles on the run's page and the table's order equals its "Price sensitivity to inputs" figure.

### A-6 Find the results that used a changed record
- **After:** nothing.
- **Files:** `core/openferment_core/studies/recheck.py` (new), `core/openferment_core/artifacts.py`, `core/openferment_core/biorepo.py`, `core/tests/test_recheck.py` (new).

**Steps.** In `biorepo.py` add `latest()`: the newest row of each record id in `openferment.records`, with its field, value, unit, status and the decision in `body`. In `artifacts.py` add `bases()`: id, tool, `createdAt` and the basis inputs of each artifact, read as columns so the large outputs stay in the database. In `recheck.py` write a pure `rows(latest, bases, runs, comparisons, runbooks)` and `listed()`, which returns no rows and reads no artifact when nothing was decided.
- A basis input names a record through `source.kind == "record"` and `source.id`. Its value is the value used. `params.basis_inputs` writes the record's id as that value with an empty unit: then take the sibling input (the name with " record" removed), and only when that name has one record. With several, the row has no used value and the reason "The result stores one value for its N records", and it is listed when the decision is later than the result.
- Convert the used value to the record's present unit with `units.convert` and drop the row when `units.quantity_equals(used, now, 1e-6)` holds. A rejected record is always listed. A value kept as text is compared as text. Where the units do not convert, keep both values and the reason from `units.explain_refusal`.
- Follow `source.kind == "artifact"` through every later result, with a set of seen ids, to collect the affected runs, comparisons and other results. A runbook is affected when a prediction's `artifactId` is in that set or its `recordIds` holds the record; keep its `lockedAt`.
- Write one row per record and distinct used value. Change is `(now - used) / abs(used)`; a zero used value has none. For the family `temp` return the difference and sort by the ratio in kelvin. Order: rejected, then by size of change, then rows with no change.

**Done when.** `uv run --all-extras pytest tests/test_recheck.py` passes offline with placeholder fields and round numbers: an equal value in another unit is dropped, a correction reaches a run two results away, an undone correction is listed for the run made between the two decisions, a rejected record is first, and incompatible units keep both values and a reason.

### A-7 Serve the recheck list and read it once in the browser
- **After:** A-6.
- **Files:** `core/openferment_core/models.py`, `core/openferment_core/api.py`, `src/lib/recheck.ts` (new), `docs/api/studies.md`.

**Steps.** Add `RecheckRow`, `RecheckRunbook` and `Recheck { rows, records }` after `ComparisonReport`; `records` is the number of distinct records listed. Add `GET /api/studies/recheck` beside `study_comparisons`. Run `pnpm gen:api`. In `recheck.ts` write `useRecheck()`, a small zustand store that reads the route once per project and again after a decision changes `decisionAt` in the main store, in the manner of `usePlantNames` in `src/lib/library.ts`. It returns `{ state, rows, count, sourceOf(runId, at) }`; `sourceOf` gives `corrected`, `rejected` or null and counts a decision only when it is later than the run. `count` is null until the read succeeds, and the Directory row and Find read the same hook and show a number only when it is above zero. In `docs/api/studies.md` describe this route and, in the Screens table, the four new addresses.

**Done when.** A test in `test_recheck.py` reads the route in an empty project and gets no rows and `records` 0. `pnpm gen:api --check` and `pnpm typecheck` pass.

### A-8 Build Results to recheck and mark the runs
- **After:** A-3, A-7.
- **Files:** `src/screens/ResultsToRecheck.tsx` (new), `src/App.tsx`, `src/screens/ProformaStudies.tsx`, `src/screens/ProformaRun.tsx`.

**Steps.** Root test id `results-to-recheck`, `STUDIES_TABS`, address part `recheck`. Draw the rows with `DataTable` and the columns above; show values with `words(show(…))`, a temperature's difference with `showChange`, and the record with `CitationChip`. Call `retry()` from `useRecheck()` when the page mounts, so the links list the runs, comparisons and runbooks made since the last read. Show three links per cell, then "N more" which opens the rest. Export `SourceChanged({ runId, at })` from the same file: it draws the mark in the warn tone as a link, and draws nothing when `sourceOf` is null. Place it under the run's name in `Runs` and in the subtitle of `ProformaRun`.

**Done when.** In a scratch project, correcting a record that a run used adds one row with both values, one mark in All runs and one on the run's page. Undoing the correction removes all three.

### A-9 Check an export against its manifest
- **After:** nothing.
- **Files:** `core/openferment_core/studies/export_check.py` (new), `core/tests/test_export_check.py` (new), `core/openferment_core/models.py`, `core/openferment_core/api.py`.

**Steps.** `export_check.py` imports only `hashlib`, `io`, `json`, `sys` and `zipfile`. `check(data)` opens the zip in memory, requires `manifest.json` with `format` equal to `exports.FORMAT` (repeat the constant; a test holds the two equal), and returns the manifest's project, time and person with one entry per file: path, `same` or the problem, and the size and SHA-256 on each side. It writes nothing to disk, reads each member in blocks, lists a repeated path as a problem, and raises `NotAnExport` with a reason for anything it cannot read or whose unpacked size passes `MAX_UNPACKED` (512 MB). `main(argv)` prints the verdict and returns 0 for a match, 1 for a difference, 2 for a file it cannot read. Add models `ExportFileCheck` and `ExportCheck`, and `POST /api/studies/export/check` in the pattern of `flowsheets_import`: 413 past `MAX_UPLOAD` (64 MB), 422 for `NotAnExport`. Run `pnpm gen:api`.

**Done when.** Starting from `a_study()` in `test_exports.py`, tests show that an untouched package matches, a changed byte, a missing file and an added file are each named, a plain zip is refused, and `python -I -S export_check.py <file>` gives the same verdict without the service.

### A-10 Build Check an export
- **After:** A-3, A-9.
- **Files:** `src/screens/ExportCheck.tsx` (new), `src/lib/studies.ts`, `src/App.tsx`, `src/screens/ProformaStudies.tsx`.

**Steps.** Add `checkExport(file)` beside `importFlowsheet`, with the same `FormData`. Root test id `export-check`, `STUDIES_TABS`, address part `check`. Use the file input of `src/screens/Flowsheets.tsx`; choosing a file starts the check and the page reads "Checking…". Write the verdict, table and fold as above, and a caption: "The same check runs with Python alone: `python -I export_check.py <file>`, from `core/openferment_core/studies/`." The strip's tab is the way to the page.

**Done when.** A file downloaded with "Export all runs (.zip)" reads "All N files match the manifest." A copy with one file edited names that file first. A PDF reads "This file is not an openFerment export."

### A-11 List the three new views
- **After:** A-5, A-8, A-10, D-2 in `00-directory.md`. To list one view earlier, use its lines alone.
- **Files:** `src/data/nav.ts`, `src/data/tabs.ts`, `scripts/smoke.ts`, `src/screens/Directory.tsx`.

**Steps.** Add the three tabs to `STUDIES_TABS`, their test ids to DRAWS, and these to VIEWS, each with `in: '/proforma/studies'`:
- Result ranges, does "See the stored range of each result and how its inputs rank with the price", aliases `['uncertainty', 'monte carlo', 'percentile', 'sensitivity', 'rank correlation', 'interval']`.
- Results to recheck, does "Find results that used a record corrected or rejected since", aliases `['what changed', 'stale', 'outdated', 'corrected']`.
- Check an export, does "Compare an exported file with its manifest", aliases `['check an exported study', 'manifest', 'verify', 'zip']`.
- Delete What changed and Check an exported study from HELD. Add `'/planned/what-changed': '/proforma/studies/recheck'` and `'/planned/export-check': '/proforma/studies/check'` to REDIRECTS. Keep Uncertainty planned with `now: ['/proforma/studies/ranges']`. In `Directory.tsx` the row Results to recheck shows "N records changed" from `useRecheck().count`, in the place where Review queue shows its count. Run `pnpm gen:surfaces` and `pnpm gen:components`.

**Done when.** Both old addresses open their new pages, Find returns each view by its name and aliases, `pnpm check:state` passes, and `pnpm build && pnpm smoke` opens all five tabs.

## Later

- **Studies and Uncertainty** stay planned. Their needs are in `10-planned.md`. Plant runs refuse a low and a high today.
- **Importing an export.** Read a checked export into a project and run its results again.
