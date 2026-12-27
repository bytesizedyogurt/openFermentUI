# openFerment — working guidance

- C: Labels: **R** a requirement, its source named; **P** the owner's preference; **C** a provisional choice, its revisit condition in the decision record named. `core/tests/test_guidance.py` holds this file under 250 lines with every line labelled.
- C: `docs/PROGRESS.md` is the resume point: read its **Resume** section first, then `git log --oneline -30`.

## Mission and scope

- R: openFerment is an open platform in which a person directs Postdoc, an AI research coordinator, through bioprocess engineering work, and every claim, number and result stays inspectable back to its source, its calculation and its assumptions (execution prompt of 29 October 2026, §1).
- R: The first domain is cellulosic ethanol from characterized biomass, served by BioSTEAM's `biorefineries` library plants (§1).
- R: Four components carry it: PostgreSQL is the one store, Sci RAG Kit the literature layer, BioSTEAM the first engine behind one engine contract, and SFF the flowsheet record (§1; ADR-001 to ADR-004; alpha 2.2 prompt §1, ADR-015).
- R: The repository holds software alone: no composition, yield, price, titre, strain fact or paper's finding is typed in code or seed, and science arrives at run time through Intake and the library plants (§1 item 7; `core/tests/test_no_seed.py`, acceptance A4).
- R: One exception: a directory of five reference sites, `src/atlas/sites/sites.json`, authorized by the owner on 26 December 2026 for this directory alone, the fifth on 27 December 2026; what public documents say of each stands there with its source, the map alone reads it, and none of it reaches a record or a run (ADR-021; `core/tests/test_no_seed.py`).
- R: A second exception: public map data on growing land and on one country's ethanol trade, `src/atlas/land/`, on the owner's word of 27 December 2026; each file names its source, licence and credit, the map alone reads it, and none of it reaches a record or a run (ADR-023; `core/tests/test_no_seed.py`).
- R: A third exception: public statistics and quoted public statements on each plant's industry, `src/atlas/chain/`, on the owner's word of 27 December 2026; each table arrives with its paper, each statement with its words, the map alone reads them, and none of it reaches a record or a run (ADR-024; `core/tests/test_no_seed.py`).
- R: Versions, ports, tolerances, unit-conversion factors, file hashes and the library's own regression values read at run time count as software (§1 item 7).
- R: Out of scope for alpha 2.0: accounts and multi-user access (a membership stub only), kinetic response models, optimization, bench execution, a public licence, engines beyond BioSTEAM, specialist or fine-tuned agents, a visual redesign (§1). Alpha 2.2 registers `kinetics` and `train` beside BioSTEAM through the engine contract and holds the tree to these three scientific engines (alpha 2.2 prompt §1 item 1 and its scope).
- R: Keep Guild, Primer, Deposition and the kinetics families as they are, beyond the store and type changes that reach them (§11.5).
- R: A project's catalogues (strains with their aliases, products, Guild's skills, Primer's lessons) have a screen at `/catalogues`, Primer's lessons come from the lesson catalogue, and Guild's protocol steps name skills from the skill catalogue (alpha 2.2 prompt §1 item 4, §6.5).
- C: The catalogues screen sits in the project's address with a tab a kind, and geneOS reads its strains and products from the project's catalogue (alpha 2.2 E.8, E.9; `docs/PROGRESS.md`).

## Run and test

- C: Install: `pnpm install --frozen-lockfile`, then `cd core && uv sync --frozen --all-extras`; this container runs Python 3.13.17, and CI the Python its runner holds (`setup-uv` names none; 3.12.3 at the close).
- C: Database: PostgreSQL 16 or later with pgvector. `pnpm db:up` starts `compose.yaml`'s `pgvector/pgvector:pg17`, or `OPENFERMENT_DATABASE_URL` in `core/.env` names a local server (`core/.env.example` has the development address); then `pnpm db:migrate` migrates both schemas, `openferment` and the kit's `sci_rag` (ADR-001).
- C: The tests make databases of their own on the server `OPENFERMENT_TEST_DATABASE_URL` names (default: the compose role on 127.0.0.1:5432) and drop them after; `pnpm db:reset openferment_dev` remakes the development database, and the command refuses the production database `openferment`.
- C: `pnpm verify` is the gate: sixteen stages in ADR-011's order, `check:secrets` first, nine to eighteen minutes here, 12 min 11 s at the close; CI runs it with a pgvector service, then `pnpm prove`.
- C: `pnpm test:core`: offline, no key, no network, about five to six minutes; it leaves out the markers `sim`, `lit`, `slow` and `live`.
- C: `pnpm test:sim` (marker `sim`) starts the real BioSTEAM worker: a cold BioSTEAM import takes about 31 s and a reference plant builds in about 17 s; the suite takes about five minutes.
- C: `pnpm test:lit` (marker `lit`) runs Sci RAG Kit with FastEmbed's model over the kit's demo corpus; the model file comes from Hugging Face once and stays cached in `~/.cache/fastembed` (`FASTEMBED_CACHE_PATH` moves it, and CI keeps it in the workspace's `.cache/fastembed`).
- C: `pnpm test:slow` (marker `slow`) and `pnpm test:live` (marker `live`: a real network call, most needing the key and spending) run by hand, outside verify.
- C: `pnpm prove` runs the proof (`scripts/prove.py`, steps 1 to 10) on a database of its own, with no key and the network refused; run `pnpm build` first, since step 9 walks the built app in Chromium; `--steps 3,8` proves the steps named with what they stand on.
- C: `pnpm ready` (or `pnpm ready --offline`) says in rows whether the service can run: the database, both schemas, pgvector, the embedder, the workers, each registered engine, the model routes and the key; `pnpm ready --probe` adds one minimal call on the `index` route, the one row that sees the account's own usage limit, and it spends.
- C: `pnpm eval seed` and `pnpm eval run [--live]` keep and score Postdoc's evaluation set in the project `OPENFERMENT_PROJECT` names; `--suite ethanol` is the owner's twelve and the base's two, fourteen in all, `--tag` names a route table, `--only` names questions, `--judge` and `pnpm eval judge` add the `judge` route's scores, and `pnpm eval summary` sets the tags side by side (`docs/api/postdoc.md`).
- C: `pnpm gen:api`, `pnpm gen:tools` and `pnpm gen:components` write `docs/api/openapi.json` with `src/api/types.gen.ts`, `docs/TOOLS.md` and `COMPONENTS.md`; verify fails on drift, so regenerate a generated file and leave it unedited by hand.
- C: `pnpm smoke` opens every rail entry against the real service and needs a build; `pnpm dev` serves the client on Vite.
- R: `pnpm test:core` green before every commit; push after every step; never force-push; never commit `core/.env` or a database dump (§11.2).
- C: `test:sim` and `test:lit` green before a push that touches what they test (§11.2 held them to each stage gate of the build).
- C: Run a long suite in the background with its log in a file and wait for it; edit no Python while a suite runs.
- C: A builder working from a handoff brief in a worktree of its own reads the files the brief names, keeps its work under `examples/`, and commits and pushes nothing, as the brief settles, which sets aside for it the Resume read and the commit and push rules above; every other rule here, each R rule and stop condition among them, holds for its work too.

## Verified constraints and sources

- R: BioSTEAM 2.54.0, thermosteam 0.54.2 and biorefineries 2.35.1 are pinned in `core/uv.lock`, under the NCSA licence (§3.2).
- R: BioSTEAM, thermosteam, biorefineries, the vendored SFF toolkit and cobra run in worker processes (`core/openferment_core/workers/`), one JSON request a line; the service process imports none of them (§7.1; `core/tests/test_boundaries.py`).
- R: The corn stover plant holds nine of its package test's eleven values on these pins; installed equipment cost and electricity consumption fail the package's own test here too, and the proof holds each to what the package's code measures (ADR-013; `docs/reports/library-regression.md`).
- R: Sci RAG Kit 0.5.0 (`sustainability-software-lab/sci-rag-kit` at `26b3990`, BSD-3-Clause) runs in process; its suite passed on Python 3.13.17, and its migrations are vendored in `core/openferment_core/literature/kit_alembic/` (ADR-002).
- R: The kit embeds locally with FastEmbed's `BAAI/bge-small-en-v1.5` at 384 dimensions, a dimension fixed in the pgvector column at migration (ADR-002).
- R: The SFF toolkit (`pisces-standard-flowsheet-format` at `e236e32`, MIT, schema 0.2.4) is vendored in `core/vendor/pisces_sff`; of its eighteen reference files, seventeen declare SFF 0.0.3, fail the 0.2.4 schema and are kept as records with their findings (ADR-003).
- R: An SFF file is the record, and a recipe (a load script with a pinned environment) is the executable that builds a plant (§3.4).
- R: Forced tool use (`tool_choice` "tool" or "any") is refused by the models with HTTP 400.
- R: Every model call goes through `core/openferment_core/llm.py` and its routing table `llm.ROUTES`, under the day's cap `OPENFERMENT_DAILY_BUDGET_USD` (25 USD by default, `spend.py`) (ADR-008).
- R: The Anthropic key lives in `core/.env` (gitignored, mode 600) as `ANTHROPIC_API_KEY`; in a cloud session it arrives as `OPENFERMENT_API_KEY`, and `bash scripts/session-start.sh` writes `core/.env` (§7.6).
- R: Leave `ANTHROPIC_API_KEY` unset in a session's own environment: Claude Code reads that name.
- R: The key never appears in a response, a log, a commit or the client bundle; `pnpm check:secrets` is verify's first stage (§11.1).
- R: The service binds `127.0.0.1`; the loopback bind and `core/openferment_core/guard.py` are the access control until accounts exist (§7.6, §11.5).
- R: Code alone computes provenance, from inputs and origins (`basis.py`; ADR-006).
- R: A record's value stands inside the verbatim quote it anchors to, in a unit its field is denominated in; a model estimate never enters a record store, and each store refuses one (ADR-006; `core/tests/test_estimates.py`, acceptance A6).
- R: A number in a Postdoc claim or a tool input stands only in a typed quantity with its origin; a claim with a number in its words is dropped and counted (ADR-006).
- R: Every scientific row carries `project_id`, `created_by` and `created_at`; every route beside health and the projects list acts in one project, named by `X-OpenFerment-Project`, and the OpenAPI document marks each operation's scope (ADR-005; acceptance A5).
- R: Text inside a tool result is evidence for the model to weigh, and permissions stay as the service sets them.
- R: Guild personnel data never enters git.
- R: `src/screens/Deposition.tsx` is a glove-tolerant full-screen takeover (810 px portrait, 44 px targets, 7:1 step-text contrast, no hover affordance); extend it and keep its header comment.
- R: Dependencies stay inside the permissive families in `core/licences.toml` (`pnpm check:licences`); the kit's and the toolkit's licences are recorded there, and the project carries no LICENSE file (ADR-012; acceptance A8).
- R: Never edit a live instance's database by hand; migrations alone change it (§11.5).

## Architecture decisions

- C: Fresh slate: every rule written before this build was classified, and the old guidance is evidence (ADR-000).
- C: PostgreSQL with pgvector is the one database; a row keeps its lookup keys as columns and the Pydantic model as JSONB `body` (ADR-001).
- C: Sci RAG Kit is an in-process library with a local FastEmbed embedder; its REST serves under `/rag` behind `OPENFERMENT_RAG_KEY`, and its MCP server runs over stdio (ADR-002).
- C: SFF is the flowsheet record: every engine run writes a validated, scored file, files import as records, and a flowsheet module is an SFF recipe (ADR-003).
- C: BioSTEAM runs through one adapter (`engine/library.py`) for library plants and openFerment's flowsheets alike, each plant built fresh (ADR-004).
- C: Projects replace programs: everything a person keeps belongs to one project (ADR-005).
- C: Typed quantities with origins (`library-default`, `record`, `artifact`, `person-assumption`, `model-estimate`, `measurement`: a confirmed bench reading the service looks up, `convention`: a software setting with its note) replace Rule 1; of the stores, a scenario alone takes an estimate (ADR-006).
- C: The client's types are generated from the service's OpenAPI document into `src/api/types.gen.ts` (ADR-007).
- C: Postdoc's conversations, turns and tool calls live on the server, and models are routed by family in one table, `llm.ROUTES`, its defaults set by alpha 2.2's comparison: `plan`, `explain` and `extract` on Opus then Sonnet at high, `index` on Haiku at low, `judge` on Opus then Sonnet at max; a plan turn's room follows its route's effort, 32,000 tokens at high and below, 64,000 at xhigh, 128,000 at max (ADR-008, Implementations 16 and 17).
- C: The UI is the existing React application, kept and wired to the server, with each project at its own address `/p/:project`, its overview at `/overview` (ADR-019, ADR-009).
- C: Deleted: programs, the TypeScript seed and its projection, the demo infrastructure, the bespoke retrieval stack, the file stores and Dominion (ADR-010).
- C: The guards and verify's sixteen stages (ADR-011).
- C: The licence stays undecided, and no LICENSE file is added until the owner chooses (ADR-012).
- C: The corn stover plant's two values its package's own test fails on these pins are held to the package's own measurement (ADR-013).
- C: The browser's Durable snapshot keeps preferences and the writes the service has not acknowledged (ADR-014).
- C: Engines register through the entry-point group `openferment.engines` behind one contract: the core's `biosteam`, `kinetics` (fermOS) and `train` (pureOS), every run one `runs` row with its `engine`, each held by `conform` (kinetics with `--inputs`, train with `--project`) (ADR-015).
- C: The bench records a locked runbook's readings alone beside a protocol's steps, the readings a scenario's `measurement` value names (ADR-016).
- C: A project keeps its protocols, made once and each version kept as it was kept, each step's skills held to the skill catalogue; Guild, Practice and the module reads read their steps (ADR-017).
- C: A lesson keeps its body in the lesson catalogue: its minutes, its blocks (prose and the nine named embeds) and its checkpoint, a numeric answer a value, a unit and a tolerance a person writes (ADR-018).
- C: A project opens on its flowsheet: the service reads the SFF record into a sheet, a trace and a probe (`engine/sheet*.py`), one ref names a thing everywhere, `src/workspace/` draws it, pins are project rows, and drafts and views are the browser's (ADR-019).
- C: The sheet reads utility loops, answers whether one thing affected another in three steps (a connection, an input the model used, an effect two solved runs show), and builds a ladder of scales from what the record, a person's context records and cited references hold; code computes each verdict and says each gap in words (`engine/sheet_loops.py`, `sheet_influence.py`, `scales.py`, ADR-020).
- C: The bare address is the map (`src/atlas/`), with five reference sites and a person's studies on it; the projects stand at `/projects`; a name is asked as something is first signed (`src/lib/askName.ts`); a study is a private project with one site record, which names the reference site and its edition (ADR-021).
- C: Closer than the map stand a plant's published process, one step of it, and a general library model drawn, laid out and opened to its trays (`src/atlas/site/`); the model is a cached preview outside every project, and a published figure and a modelled one never share a number, a bar or an axis (`engine/preview.py`, ADR-022).
- C: The map says where a plant's feedstock comes from and where its products go, each shape as wide as its document's words, with growing land beneath and a country's trade in a lane of its own; every view between the map and a unit's trays opens under the hand, on the springs of `src/lib/motion.ts`, and a tour plays the way down when asked (`src/atlas/site/Tour.tsx`; ADR-023, `docs/FIELD-TO-MARKET-PLAN.md`).

- C: A plant's industry stands in three views, Supply, Industry and Markets, drawn from public tables and quoted statements; five marks say whose word a figure is, every figure opens to its row, its page or its arithmetic, a statistic starts at its own area, and a made-up industry draws with no new code (`src/atlas/chain/`, `scripts/atlas-chain.py`, `scripts/chain-checks.ts`; ADR-024, `docs/INDUSTRY-MAP-PLAN.md`).

## Communication contracts

- C: REST: FastAPI routes in `core/openferment_core/api.py`; `docs/api/openapi.json` is generated and marks each operation's project scope (`x-openferment-scope`); a refusal is a 422 in words.
- C: SSE: `GET /api/events?project=` streams `job.*`, `tool.call` and `tool.result`, `artifact.kept` and `turn.*`, with ids a page resumes from (`docs/api/postdoc.md`).
- C: Postdoc: conversations, turns, a claim's typed values, the routing table and the evaluation set (`docs/api/postdoc.md`).
- C: A request may name its own Anthropic key in `X-OpenFerment-Key`: its calls, openFerment's and the kit's, run on it, never stored, logged or echoed, and the audit row says an override was used (owner question 10; ADR-008, Implementation 10; `core/tests/test_key_override.py`).
- C: The worker protocol: JSON lines, every op with its request and result schema (`docs/api/workers.md`).
- C: Engines: what a package declares and its worker answers, and the eight conformance checks (`docs/api/engines.md`; `python -m openferment_core.engine.conform <name>`).
- C: Engine runs: a run's inputs with their origins, its outputs, tables, SFF file and versions (`docs/api/runs.md`).
- C: SFF: the schema version, the record kept for a file, and what openFerment adds in `metadata` (`docs/api/sff.md`).
- C: Studies: scenarios, comparisons, runbooks, a project's protocols and the export package (`docs/api/studies.md`).
- C: Intake: the collectors, the `CorpusEntry` fields and the routes documents enter by (`docs/api/intake.md`).
- C: The tool registry: `core/openferment_core/tools/__init__.py` is the one place a tool exists, and `docs/TOOLS.md` is generated from it (`pnpm gen:tools`).
- C: MCP: the `openferment` server over the registry and the `sci-rag` server (the kit's tools, its two graph tools openFerment's, reading the project's graph alone), both in `.mcp.json`, each acting in the project `--project` names and refusing in words without one (`docs/TOOLS.md`; ADR-002).
- C: The package map: `COMPONENTS.md`, generated from `core/tests/test_boundaries.py` (`pnpm gen:components`).

## Working assumptions

- C: The live instance is one Mac mini serving its owner on loopback (`scripts/host/`); accounts wait as a membership stub (ADR-005).
- C: Anthropic is the served provider, beside a local model behind an OpenAI-compatible endpoint `core/.env` names (`OPENFERMENT_LOCAL_BASE_URL`), which answers single calls through the kit's adapter; a route naming another provider's model is passed over in words (ADR-008, Implementations 6.3 and 11).
- C: A library plant carries its package's own numbers; a person's value or a model's estimate enters as an override with its origin (ADR-004, ADR-006).
- C: The local embedder serves a project's corpus at this scale; `pnpm lit:report` measures retrieval against the kit's seed questions, and with `--project` over a project's corpus, its questions built by code from its kept candidates, its model lanes counted in a tally; `pnpm lit:graph --project` builds the project's concept graph (ADR-002, Implementation F).
- C: Every screen, component and `src/lib` module reads the generated `src/api/types.gen.ts`, each lib naming the schemas it answers, and the browser's own types live with their owners; `check:plan` holds the provenance ranking, `PROVENANCE_RANK` in `src/store.ts` in models.py's `PROVENANCE_ORDER` (ADR-007, ADR-011).
- C: A review decision keeps alpha 1.0's shape; BioRepo computes its provenance from what it decides (`biorepo.provenance_of`: gold, verified or unverified) and refuses `assumed` and any estimate (ADR-006).

## Open questions

- R: The owner answered questions 1 to 9 on 2 November 2026, confirming each default below, and authorized question 10 (alpha 2.1 execution prompt §3; `docs/PROGRESS.md`).
- R: Q1 PostgreSQL as the one database — yes. Q2 the kit in process with a local embedder — yes. Q3 delete thread Q's TypeScript list and keep `docs/corpus/ethanol-sources.txt` — yes.
- R: Q4 delete Dominion with its return condition recorded — yes. Q5 rename `demo` to `assumed` — yes. Q6 a Python pin — none needed: the kit's suite passed on 3.13.17.
- R: Q7 the kit's REST under `/rag` on the same port — yes, behind `OPENFERMENT_RAG_KEY`. Q8 a licence — none added (ADR-012). Q9 accounts — tables and a membership stub only.
- R: Q10 the per-request key override — authorized: a key sent on a request serves that request's model calls, openFerment's and the kit's, and is never stored, logged or echoed; the audit row says an override was used (prompt §3).
- R: A local model behind an OpenAI-compatible endpoint named in `core/.env` may stand in a route through the kit's adapter; nothing else about keys changes (prompt §3).

## Revisit conditions

- C: ADR-000: any rule may be re-classified when new evidence arrives, with its own decision record.
- C: ADR-001: the schema split, if the two migration trees fight. ADR-007: none; generation is how the drift stops.
- C: ADR-002: the kit drops async SQLAlchemy or changes its ingestion contract, a second literature engine is needed, or the upstream pull request lands.
- C: ADR-003: the toolkit ships an importer or packaging, or the schema reaches 1.0. ADR-004: a second engine, or NSKinetics once a kinetic model exists.
- C: ADR-005: accounts and multi-user access. ADR-009: a design pass after alpha 2.0. ADR-012: the owner adopts terms.
- C: ADR-006: a task needs a formal decision rule or uncertainty method, justified and evaluated for that task. ADR-008: the evaluation that lets the simple system compete; the routing defaults, the second judge's reading and the plan's larger room measured once the account answers (Implementations 16 and 17).
- C: ADR-010: a deleted piece proves needed, restored from `alpha-1.0` with a decision record. ADR-011: a guard proves necessary again and returns with a negative test.
- C: ADR-013: biosteam, thermosteam or biorefineries changes version, or the package's test values change upstream. ADR-014: the owner asks for the queue to go, or accounts give pending writes a home on the service.
- C: ADR-015: a second scientific engine beyond the three in the tree, or the SFF toolkit ships an importer (ADR-003).
- C: ADR-016: the owner asks for the bench to stay protocol-only; a project's protocols (ADR-017) stand beside the readings-alone mode.
- C: ADR-017: the owner declines it, a protocol needs a review state before a version becomes current, or a protocol's own fields need to change after it is made.
- C: ADR-018: the owner declines it, a lesson needs a block beyond the nine embeds, or lessons need an order and a grouping of their own.
- C: ADR-019: the owner declines it, a plant outgrows an SVG drawing, a record states positions of its own, or accounts give drafts a home on the service.
- C: ADR-020: the owner declines it, a record begins to state pipes, a plot plan or a site, or a context record is asked to feed a run.
- C: ADR-021: the owner declines it or asks for a sixth site, a verified model of one of the five exists, or a study's place is asked to feed a run.
- C: ADR-022: the owner declines it, a verified model of a site exists, an operator publishes a plot plan, or a preview is asked to take an input or to feed a run.
- C: ADR-023: the owner declines it or CROPGRIDS' licence, a source changes its terms, reach or land is asked to feed a run, or Comex Stat's licence becomes clear.
- C: ADR-024: the owner declines it, a source changes its terms, a figure of the chain is asked to feed a run, an operator publishes its own buyers or suppliers, or a share-alike source is wanted for what it alone holds.

## Stop conditions (ask the owner first; execution prompt §11.1)

- R: Deleting a person's entry, decision or artifact from a live instance.
- R: Widening network exposure or weakening `core/openferment_core/guard.py`; the service keeps its loopback bind.
- R: Any licence choice for the project (ADR-012), or a dependency outside the permissive families in `core/licences.toml`.
- R: A change to how keys are stored or read, the per-request key override among them (owner question 10).
- R: Spend above the daily cap.
- C: A consequential departure from the execution prompt gets a decision record and a line in `docs/PROGRESS.md` before it lands.

## Where the history lives

- R: `docs/history/` holds the guidance written before this build, dated 2026-10-21 (`CLAUDE`, `STATE`, `README`, `COMPONENTS`, `THIRD_PARTY`, `BUILD-SPEC`, `OF-COR-001`, `DEMO`, `build/`); grep it for facts about the tree, since it carries no authority (ADR-000).
- R: Tag `alpha-1.0` marks `d19224f`, the tree before this build, and a deleted piece returns from it (ADR-010); the tag's push waits on the owner (`docs/PROGRESS.md`, Blockers).
- C: `docs/handoff/2026-10/` holds the owner's handoff documents (white paper, development plan, reference atlas), with extracted text in `txt/`, and `docs/handoff/2026-12/` the white paper on the plants of the last generation.
- C: A citation such as OF-BLD-012 §2.3, OF-DES or OF-COR-001 in code or tests names an alpha 1.0 document; those kept are in `docs/history/`, and none carries authority.
- C: `docs/decisions/` holds ADR-000 to ADR-024; `docs/PROGRESS.md` holds the log of every stage, the departures, the debts and the blockers; `docs/reports/` holds measured reports.
