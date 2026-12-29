# Known issues

Open defects and accepted limits. Delete an entry when you fix it.

The defects come from a review in November 2026. The serious ones (S1) are fixed. The rest were not
rechecked against today's code, so confirm each one before fixing it. Each id has a reproduction script at
commit `67035be`, in `bughunt/repro/<id>/`, and a full write-up in `docs/reports/bug-hunt-2026-11.md`.
Ids that start with UI were found by hand in December 2026 and have no script.

S2 breaks a main feature. S3 is an edge case with a workaround. S4 is minor.

## Fix first

| Id | Level | Problem | Where |
|---|---|---|---|
| H9-01 | S2 | A cited literature answer uses the service's API key when the request sent its own. Ask Sean first: it changes how keys are read. | `literature/kit.py` |
| H14-07 | S3 | The bench reads "7,4 g/L" as 74 g/L, because it removes every comma. | `src/engine/capture.ts` |
| H3-09 | S3 | All percentages convert 1:1, so 42% of dry weight becomes 42% of total protein. | `schema/units.json`, `src/engine/units.ts` |
| H8-07 | S3 | The literature report counts a passage as relevant when two documents share a title. | `literature/report.py` |
| H2-02 | S3 | A saved ethanol run can replay with different last digits after a restart. | `workers/proforma_worker.py` |

## Runs and engines

| Id | Level | Problem | Where |
|---|---|---|---|
| H1-01 | S3 | Four identical requests at once can save a run under two different names. | `engine/runs.py`, `keep_run` |
| H1-03 | S3 | `conform biosteam --thing ethanol_glucose_v0` fails unless `OPENFERMENT_PROJECT` is set. | `engine/conform.py`, `_inside` |
| H1-05 | S3 | The BioSTEAM routes accept a configuration the engine does not list. | `engine/biosteam.py` |
| H1-06 | S3 | An engine that states an infinite tolerance causes a 500. | `models.py`, `EnginePrecision` |
| H1-08 | S3 | A configuration name with outer spaces is listed but can't be run. | `models.py`, `EngineThing` |
| H2-06 | S3 | The oilcane reference page says its test is missing before the first run. | `api.py`, `library_regression` |
| H4-04 | S3 | A fed-batch with no sugar uptake reports that its mass balance fails. | `kinetics.py`, `mass_balance` |
| H5-05 | S3 | A forecast with an unknown fit id returns a 500. | `fermos.py` |
| H1-10 | S4 | A crashed worker still shows as ready. | `engine/simulator.py`, `status` |

## Bench and screens

| Id | Level | Problem | Where |
|---|---|---|---|
| H3-05 | S3 | Changing the hour of a corrected reading brings back the wrong value. | `measurements.py`, `TimeSeriesPanel` |
| H3-14 | S3 | Unconfirmed readings show the "Measured" badge. | `DepositionDetail.tsx` |
| H7-02 | S3 | If Proforma, All runs or pureOS loads while the service is down, its runs and plants stay missing until a reload. | `Proforma.tsx`, `ProformaStudies.tsx`, `PureOS.tsx` |
| H7-06 | S3 | With the service down, some pages say an item does not exist. | `RunbookDetail`, `DepositionDetail`, `GuildSkills` |
| H7-07 | S3 | Two bench buttons are smaller than 44 px. | `Deposition.tsx` |
| UI-01 | S3 | Leaving or reloading the Builder loses an unsaved train without a warning. | `PureOSBuilder.tsx` |
| UI-02 | S3 | A train started from a cellulosic plant's run cannot run, because the train's chemical set lacks some of its inlet's chemicals. | `pureos/` |
| UI-03 | S3 | Search returns ten passages for any words, because no lower limit on relevance is set. | `literature/` |
| UI-04 | S4 | A comparison cannot be renamed. | `studies/comparisons.py` |
| UI-05 | S4 | Reloading Simulate returns to the model in the address, and choosing another model leaves the address as it was. | `FermOSSimulate.tsx` |
| UI-06 | S4 | Tables inside a paper's text show as raw markdown. | `PaperReader.tsx`, `BioRepoSearch.tsx` |

## Postdoc, tools and spending

| Id | Level | Problem | Where |
|---|---|---|---|
| P-01 | S3 | A route with only a local model fails when no Anthropic key is set. | `llm.py`, `_call` |
| H9-02 | S3 | An extraction stopped by the budget leaves no proposal in Intake. | `extract.py`, `call_model` |
| H9-05 | S3 | One question can overspend its budget by one answer. | `postdoc_agent.py` |
| H9-06 | S3 | An invalid `OPENFERMENT_ROUTES` returns a 500 with no explanation. | `postdoc_agent.py`, `extract.py` |
| H9-08 | S3 | The budget settings accept `nan` and `inf`. | `spend.py`, `_setting` |
| H9-09 | S3 | A call that crosses midnight UTC can take the new day over budget. | `spend.py`, `_settle` |
| H9-10 | S3 | Postdoc tries at most two models from a longer route. | `postdoc_agent.py` |
| H9-11 | S3 | A question asked through MCP without `--service` is not saved. | `mcp_server.py` |
| H9-12 | S3 | A 400-digit integer in a tool call returns a 500. | `tools/`, `numbers_in` |
| H9-13 | S4 | Broken Unicode in a tool call returns a 500. | `api.py` |
| H9-15 | S4 | Two MCP tools return plain text instead of JSON for bad arguments. | `mcp_server.py` |
| H5-08 | S3 | The literature MCP server treats an unknown project as an empty one. | `literature_mcp.py` |

## Intake and literature

| Id | Level | Problem | Where |
|---|---|---|---|
| H10-02 | S3 | A NUL character in an id or text field returns a 500 on 20 routes. | `api.py` |
| H8-03 | S3 | A NUL in an uploaded file name returns a 500 after the file is saved. | `literature/collectors.py` |
| H8-05 | S3 | A redirect with a malformed address may still return a 500. | `literature/collectors.py`, `_fetch` |
| H8-06 | S3 | Deep search does not say when its model steps failed. | `literature/kit.py`, `search` |
| H8-08 | S3 | With no key, the answer stream hides the reason. | `literature/kit.py`, `answer` |
| H10-03 | S4 | Four `/rag` routes respond without a key. | `literature/kit.py`, `rest_app` |
| H8-11 | S4 | A catalogue entry loses the name of the file it came from. | `catalogues.py`, `intake` |
| H5-06 | S4 | A few routes treat a missing project header as an empty catalogue. | `catalogues.py`, `protocols.py` |
| H13-02 | S4 | `pnpm lit:report` deletes hand-written sections of its own report. | `literature/report.py` |

## Setup scripts

| Id | Level | Problem | Where |
|---|---|---|---|
| H11-01 | S3 | `/api/health` treats the placeholder key as a real key. | `api.py`, `checks.py` |
| H11-03 | S3 | `install.sh` can finish without writing the database line. | `scripts/host/lib.sh`, `ensure_database` |
| H11-05 | S3 | `session-start.sh` can join a setting onto the key line. | `scripts/session-start.sh` |
| H11-06 | S3 | `session-start.sh` misses an `export`ed database line. | `scripts/session-start.sh` |
| H11-09 | S3 | The host scripts fail when `CDPATH` is exported. | `scripts/host/lib.sh`, `REPO` |
| H13-01 | S3 | On a fresh clone with no key, the README steps leave the app without a database. | `scripts/session-start.sh` |
| H11-08 | S4 | `install.sh` misreads a file with two key lines. Ask Sean first. | `scripts/host/lib.sh`, `has_key` |

## Tests that pass when the code is broken

| Id | Level | What is not tested | Where |
|---|---|---|---|
| H12-05 | S3 | A yield or price typed into the code. | `test_no_seed.py` |
| H12-02 | S3 | Five of the eight engine checks. | `test_conform*.py` |
| H12-03 | S3 | The lock on the daily budget. | `test_phase3_review.py` |
| H12-04 | S3 | A forged forwarded host. | `test_request_guard.py` |
| H12-06 | S3 | An import of biorefineries inside the service. | `test_workers.py` |
| H12-11 | S3 | A literature database one migration behind. | `test_ready.py` |
| H9-03 | S3 | The real path of a budget refusal. | `test_writes.py`, `test_proposals_review.py` |
| H11-07 | S4 | The nightly backup actually running. | `test_host.py` |
| H12-08 | S4 | A key sent through Tailscale Funnel on a GET. | `test_key_override.py` |
| H12-09 | S4 | A hostile `.net` host. | `test_request_guard.py` |
| H12-12 | S4 | A reading corrected twice. | `test_measurements.py` |
| H12-13 | S4 | A fit whose id looks like a reading. | `test_basis.py` |

## Accepted limits

- Two browser pages that edit the same saved item can overwrite each other. Fixing it needs a version number
  on each write.
- Building the concept graph for two projects at once can pay twice for a shared passage.
- `units.json` maps `wt%` to `% CDW`, from the old PHA program. Changing it alters saved records.
- A bench reading can set any parameter whose unit converts. Nothing ties a measure to its parameter.
- A library plant runs only its default scenario fields, such as its feedstock.
- pureOS stores its chemical set under the key `program`. The name is hashed into run ids.
- A reload loses a Postdoc question's second pinned item and its suggested inputs.
- A flowsheet scale view has no link of its own.
- No offline test uses a published genome-scale model.
