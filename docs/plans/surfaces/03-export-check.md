# Check an exported study

- **After this plan:** Working view.
- **Where it shows:** A tab of All runs, `/proforma/studies/check`.
- **Lane:** A, All runs. **Cards:** EC-1 to EC-6.
- **Read first:** `docs/plans/surfaces/README.md`, the section Rules for every card.

## First form

A tab of All runs at /proforma/studies/check, also in Find. One real action: choose an exported .zip. The service opens it with Python's zipfile, compares every file's size and SHA-256 with manifest.json, and checks that each run's SFF file and artifact, each comparison's runs and artifact, and each reading's deposition are inside. The page shows the project, export time and person from the manifest, counts of runs, scenarios, comparisons and runbooks, a table of files reading matches, missing, differs or unlisted, and each finding as a sentence. Nothing is kept. The checker is one standard-library file that also runs alone on a computer without openFerment.

## Later

An importer that writes an exported study into a project so its runs, comparisons and runbooks open on the screens, and a replay that recomputes each run where the packages are installed. The checker file could also travel inside the zip. Blocked on how imported runs are marked and where they land.

## Decisions that wait for Sean

- Whether an import creates a new project or writes into the open one, and how an imported run is marked when this computer cannot replay it.
- The size cap for an uploaded package (the plan sets 64 MB as a setting; the SFF import cap is 16 MB).
- Whether export_check.py ships inside the zip. That changes the package's file list and manifest, which core/tests/test_exports.py pins.

None of these blocks the cards below, unless a card says it waits.

## Traps

The route reads a file a person chose; cap both the upload and the declared unpacked sizes before reading members. `FORMAT` is duplicated because the checker cannot import the package; one test holds the two equal. The check proves that the package matches its own manifest. It proves nothing about who wrote the manifest: the page must say 'matches the manifest', never 'authentic'. The route acts in the open project and reads none of its rows.

## What exists today

- The export: core/openferment_core/studies/exports.py. FORMAT 'openferment study export 1' (line 50); study() (line 85) builds study.json {format, project, runs, flowsheets, scenarios, proformaScenarios, comparisons, runbooks, artifacts, depositions}; files() (line 362) adds study.md, versions.json, sff/<run>.sff.json and manifest.json {format, project, exportedAt, exportedBy, files[{path, bytes, sha256}]}.
- GET /api/studies/export?by= (core/openferment_core/api.py:1715) returns the zip; client downloadExport (src/lib/studies.ts) behind the 'Export all runs (.zip)' button (src/screens/ProformaStudies.tsx:368).
- A completeness check already exists only as test code: READER in core/tests/test_exports.py:42-68 opens the zip under `python -I -S`, compares every file's size and sha256 with the manifest and looks for every id in study.md.
- Upload pattern to copy: POST /api/flowsheets/import with UploadFile and a size cap (api.py:983-998; sff.MAX_FILE core/openferment_core/engine/sff.py:84); client importFlowsheet with FormData (src/lib/studies.ts:244).
- No importer, no check route and no screen exist. The service has no path that reads an export back.

## Cards

### EC-1 Write the standard-library export checker

- **After:** the frame (F1 to F7) and the cards above it in this file
- **Files:** `core/openferment_core/studies/export_check.py`, `COMPONENTS.md`

**Steps.** Create export_check.py importing only hashlib, io, json, sys and zipfile, with no relative import, so `python -I -S export_check.py PACKAGE.zip` runs it alone. Define `FORMAT` (the same string as exports.py:50), `MAX_PACKAGE = 64 * 1024 * 1024  # bytes; a setting, as sff.MAX_FILE is`, `class ExportUnreadable(ValueError)`, `check(data: bytes) -> dict` and `main(argv)`. `check` returns `format`, `project`, `exportedAt`, `exportedBy` from manifest.json; `files` (`path`, `bytes`, `sha256`, `state`: matches, missing, differs or unlisted); `counts` of runs, scenarios, comparisons, runbooks, depositions, artifacts and sffFiles; `findings`, one sentence each naming the id or path; `complete`, true with no finding. Findings: another format; a file missing, differing or unlisted; a run with `sff` and no `sff/<id>.sff.json`; a run's or comparison's `artifactId` absent from `artifacts`; a `runIds` entry absent from `runs`; a measurement origin whose deposition is absent. Raise ExportUnreadable, in words, for bytes that are no zip, no manifest.json, or declared sizes above MAX_PACKAGE. `main` prints the JSON and exits 0, 1 or 2. Run `pnpm gen:components`.

**Done when.** `python -I -S core/openferment_core/studies/export_check.py /dev/null` exits 2 and prints words saying the file is not a zip; `pnpm gen:components --check` passes; `grep -c '^from \.' core/openferment_core/studies/export_check.py` prints 0.

### EC-2 Test the checker against a real export

- **After:** EC-1
- **Files:** `core/tests/test_export_check.py`

**Steps.** Create core/tests/test_export_check.py. Import `a_study` and the `worker` fixture from test_exports (as test_exports imports from test_studies), plus `exports` and `export_check` from openferment_core.studies. Tests, each named by input and result: `test_a_fresh_export_is_complete` (`export_check.check(exports.package(by=...))` has complete True, no findings, counts.runs equal to the runs made); `test_an_altered_file_reads_differs` (rewrite the zip with study.md changed; its file state is 'differs', complete False); `test_a_removed_sff_file_reads_missing`; `test_an_added_file_reads_unlisted`; `test_bytes_that_are_no_zip_are_refused` (pytest.raises ExportUnreadable); `test_the_checker_runs_alone` (run the module's file with `[sys.executable, '-I', '-S', path, package]` from an empty directory, as `opened` does at test_exports.py:90; return code 0); `test_format_matches_the_export` (`export_check.FORMAT == exports.FORMAT`). Use no scientific values: the stand-in worker supplies the runs.

**Done when.** `cd core && uv run --all-extras pytest tests/test_export_check.py -q` passes with seven tests.

### EC-3 Add the ExportCheck model and upload route

- **After:** EC-2
- **Files:** `core/openferment_core/models.py`, `core/openferment_core/api.py`, `core/tests/test_export_check.py`
- **Shared with other entries:** `core/openferment_core/models.py`, `core/openferment_core/api.py`. Add your lines and leave the rest as they are.

**Steps.** In models.py after ComparisonReport (line 5996) add `ExportFileCheck` {path: str, bytes: int | None, sha256: str | None, state: Literal['matches','missing','differs','unlisted']} and `ExportCheck` {format: str | None, project: dict[str, str] | None, exportedAt: str | None, exportedBy: str | None, files: list[ExportFileCheck], counts: dict[str, int], findings: list[str], complete: bool}. In api.py import `export_check as _export_check` beside line 179 and, after `study_export` (line 1726), add `@app.post('/api/studies/export/check', response_model=ExportCheck)` taking `file: UploadFile = File(...)`. Copy the size check of `flowsheets_import` (lines 990-992) with `_export_check.MAX_PACKAGE` (413), return `ExportCheck(**_export_check.check(data))`, and turn ExportUnreadable into a 422 with its words. The docstring says it keeps nothing. Add two tests to test_export_check.py: the route answers 200 and complete for a fresh package; 422 with words for bytes that are no zip.

**Done when.** `cd core && uv run --all-extras pytest tests/test_export_check.py tests/test_route_models.py -q` passes.

### EC-4 Regenerate API types and add checkExport

- **After:** EC-3
- **Files:** `docs/api/openapi.json`, `src/api/types.gen.ts`, `src/lib/studies.ts`
- **Shared with other entries:** `src/lib/studies.ts`. Add your lines and leave the rest as they are.

**Steps.** Run `pnpm gen:api`; it rewrites docs/api/openapi.json and src/api/types.gen.ts. Do not edit either by hand. In src/lib/studies.ts add `export type ExportCheck = S['ExportCheck'];` beside the other types and, below `downloadExport`, add `export function checkExport(file: File): Promise<ExportCheck>` that builds a FormData with the file under the name `file` and returns `call<ExportCheck>('/api/studies/export/check', { method: 'POST', body: form })`, copying `importFlowsheet` (line 244). Add the route to the comment list at the top of the file: `POST /api/studies/export/check   an exported package checked against its manifest`.

**Done when.** `pnpm gen:api --check && pnpm typecheck` pass; `grep -n 'checkExport' src/lib/studies.ts` finds the function.

### EC-5 Build the export check screen, route and tab

- **After:** EC-4, ST-3
- **Files:** `src/screens/ExportCheck.tsx`, `src/App.tsx`, `src/data/tabs.ts`, `COMPONENTS.md`
- **Shared with other entries:** `src/App.tsx`, `src/data/tabs.ts`. Add your lines and leave the rest as they are.

**Steps.** Create src/screens/ExportCheck.tsx, default export, root test id `export-check`. PageHeader title 'Check an exported study', subtitle 'Choose a package exported from All runs. openFerment compares every file with the package's manifest and keeps nothing.'; then `<OwnerTabs tabs={STUDIES_TABS} />`. One control: a labelled `<input type="file" accept=".zip" data-testid="export-check-file">`, copied from the file picker in src/screens/Flowsheets.tsx; on change call `checkExport(file)`, show 'Checking…' meanwhile and a refusal in `Callout kind="warn"` with `problemOf` (ProformaStudies.tsx:36). With a result show `data-testid="export-check-verdict"` reading 'Complete. Every file matches the manifest.' or 'Not complete.', the findings as a list, the project name, `stamp(exportedAt)`, exportedBy, format, the counts, and a table of files (path, bytes, state). Draw no table before a file is chosen. In src/data/tabs.ts append `{ label: 'Check an exported study', to: '/proforma/studies/check' }` to STUDIES_TABS. In src/App.tsx's `b === 'studies'` branch return `<ExportCheck />` when `c === 'check'`. Run `pnpm gen:components`.

**Done when.** `pnpm typecheck && pnpm gen:components --check && pnpm build` pass. The file contains data-testid values export-check, export-check-file and export-check-verdict. Do not run `pnpm prototype:up` for this card: it serves the live database until stopped. EC-3's tests hold the route, and the coordinator chooses a real export in a browser after EC-6.

### EC-6 List Check an exported study as a working view

- **After:** EC-5
- **Files:** `src/data/nav.ts`, `scripts/smoke.ts`, `docs/SURFACES.md`, `docs/api/studies.md`
- **Shared with other entries:** `src/data/nav.ts`, `scripts/smoke.ts`, `docs/api/studies.md`. Add your lines and leave the rest as they are.

**Steps.** In src/data/nav.ts delete the HELD entry labelled 'Check an exported study' (lines 352-361) and add to the end of VIEWS: `{ label: 'Check an exported study', state: 'working', home: 'directory', kind: 'view', group: 'Model', to: '/proforma/studies/check', does: 'Check that an exported study holds every file its manifest lists', aliases: ['export', 'zip', 'manifest', 'checksum', 'verify'], icon: PackageCheck }`. In scripts/smoke.ts add `'/proforma/studies/check': 'export-check'` to DRAWS (line 61). Run `pnpm gen:surfaces`; never edit docs/SURFACES.md by hand. In docs/api/studies.md, under Exports (line 296), add rows for `POST /api/studies/export/check` and for `python -I -S export_check.py PACKAGE.zip`, saying what each checks and that nothing is kept; add a Screens row for `#/proforma/studies/check`, `ExportCheck.tsx`. Give the new VIEWS entry `card: true`, so the Directory keeps its card (card F7). Add `'/planned/export-check': '/proforma/studies/check'` to `REDIRECTS` in src/data/nav.ts, so an old address still opens the screen.

**Done when.** `pnpm gen:surfaces --check && pnpm check:state` pass; `pnpm build && pnpm smoke` opens Check an exported study and finds test id export-check.
