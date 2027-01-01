# Model evaluation

- **After this plan:** Working view.
- **Where it shows:** A view of Postdoc, `/postdoc/evaluation`.
- **Lane:** B, Standards and Postdoc. **Cards:** EV-1 to EV-6.
- **Read first:** `docs/plans/surfaces/README.md`, the section Rules for every card.

## First form

A page at /postdoc/evaluation, linked under Postdoc's conversation list and found in Find. Three read-only parts. Models in use: each task's models in order and its effort, from the routing table the service reads now. Spending today: the UTC day's total against the daily cap, the amount reserved, the calls, spend by role and the cap on one question, across every project on the service. Evaluation runs: for each suite and tag `pnpm eval` saved in the project, the models, mean code scores, each judge's mean scores, claims kept and dropped, median seconds and cost; 'none yet' where the project holds no run.

## Later

Per-question rows with each judge's verdict, the judges' disagreement, and a run started from the page. Blocked by: the comparison is unfinished (docs/reports/model-routing-2026-11.md), and a run spends on models.

## Decisions that wait for Sean

- Whether to finish the comparison: the remaining live runs and the second judge spend on models and wait on the Anthropic account's usage limit (docs/reports/model-routing-2026-11.md).
- Whether a page may start an evaluation run, since one press spends on models.
- Whether the routing defaults in `llm.ROUTES` change once the comparison is finished.

None of these blocks the cards below, unless a card says it waits.

## Traps

Spend is the total for the whole machine, across every project, while the route is project-scoped like every route; the page must say so. Offline runs name the model `openferment-standin`; label them so nobody reads them as a model's scores. Means over few questions rank nothing: show the question count beside every mean. The written report's figures come from another database and are not shown. Neither new route may return a key, or any setting beyond model names, efforts and the two budgets.

## What exists today

- core/openferment_core/postdoc/evaluate.py: `EvalQuestion` :107, `EvalScores` :127 (tools, citations, estimates, bareNumbers), `Judgement` :134, `EvalRun` :165; readers `questions()` :361, `runs()` :396, `newest()` :950; `_tag()` :1170, `summary()` :1203 and `rows()` :1220 return plain dicts.
- Tables `eval_questions` and `eval_runs`, one project each (core/openferment_core/db/models.py:291-292). `pnpm eval` (package.json:47, core/openferment_core/evaluation.py) seeds, runs, judges and summarises. No HTTP route serves any of it.
- core/openferment_core/spend.py: `state()` :140 gives day, byRole, calls, totalUsd, reservedUsd; `daily_budget()` :62, `ask_budget()` :66. The `spend` table (db/models.py:356) is the machine's, across projects. No route.
- core/openferment_core/llm.py: `ROUTES` :195, `routes()` :246, `FAMILIES` :144, `chain()` :475. No route lists the table.
- GET /api/health, core/openferment_core/api.py:482: `Health {model, fallbackModel, hasKey}`, the plan route only; shown in Settings, About (src/screens/Settings.tsx:413 `PostdocModel`).
- core/openferment_core/ready.py:396 `check_spend` and :485 `check_roles`: the same facts as rows of `pnpm ready`.
- docs/reports/model-routing-2026-11.md: the written comparison, unfinished (one table part-asked, the second judge never asked). docs/api/postdoc.md:92 explains the evaluation set and :213 the routing table.
- Postdoc's screen src/screens/Postdoc.tsx:160, routed at src/App.tsx:263; it has no tab strip.

## Cards

### EV-1 Add GET /api/evaluation with each suite's tag summaries

- **After:** the frame (F1 to F7) and the cards above it in this file
- **Files:** `core/openferment_core/postdoc/evaluate.py`, `core/openferment_core/api.py`, `core/tests/test_evaluate.py`
- **Shared with other entries:** `core/openferment_core/api.py`. Add your lines and leave the rest as they are.

**Steps.** In evaluate.py after `summary` (line 1203) add Pydantic models: `EvalJudgeMean` (model; answers, grounded, labelled, coverage: `float | None`; answersJudged; declined: list[str]; costUsd), `EvalTagSummary` (tag; modes; models; questions; tools, citations, estimates, bareNumbers: `float | None`; claimsKept; claimsDropped; secondsMedian: `float | None`; answersUsd; judgesUsd; judges: list[EvalJudgeMean]) and `EvalSuiteSummary` (suite; questions; tags). Add `compared() -> list[EvalSuiteSummary]`: for each suite in `SUITES`, group `newest(suite)` by tag as `summary` does, fill each tag from `_tag(group)` (its `code`, `claims`, `seconds['answer']`, `cost`, `judges`), set `modes` to the group's sorted run modes and the suite's `questions` to `len(questions(suite))`. In api.py beside `/api/witness/runs` (line 2537) add `@app.get("/api/evaluation", response_model=list[EvalSuiteSummary])` returning `evaluate.compared()`. In test_evaluate.py add `test_get_api_evaluation_gives_each_suite_its_tags`: after `_two_judges()` (line 415) the route, read with `TestClient(api.app)`, gives the ethanol suite tags t and u; a suite with no run gives no tags.

**Done when.** `cd core && uv run pytest tests/test_evaluate.py -k get_api_evaluation` passes, and `uv run pytest tests/test_route_models.py` still passes.

### EV-2 Add GET /api/spend and GET /api/models/routes

- **After:** EV-1
- **Files:** `core/openferment_core/api.py`, `core/openferment_core/models.py`, `core/tests/test_spend.py`, `core/tests/test_llm.py`
- **Shared with other entries:** `core/openferment_core/api.py`, `core/openferment_core/models.py`. Add your lines and leave the rest as they are.

**Steps.** models.py beside `Health` (line 5812): `SpendByRole` (role, usd), `SpendToday` (day, totalUsd, reservedUsd, calls, byRole: list[SpendByRole], dailyCapUsd, askCapUsd), `ModelRoute` (family, models: list[str], effort). api.py after `health` (line 482): `GET /api/spend` builds `SpendToday` from `spend.state()`, `spend.daily_budget()` and `spend.ask_budget()` (spend.py:62-143); `spend.SpendUnknown` and `spend.BudgetSettingInvalid` become `HTTPException(503, detail=str(e))`, declared `responses={503: {"model": Refusal}}`. Its docstring says the day is UTC and the total is the machine's, across every project. `GET /api/models/routes` returns one `ModelRoute` per name in `llm.FAMILIES` from `llm.routes()` (llm.py:246); `llm.RoutesInvalid` becomes a 503 the same way. Neither returns a key. Tests: `test_get_api_spend_gives_todays_total_and_the_caps` in test_spend.py (after `spend.charge("answer", 0.25)` the route's `totalUsd` is 0.25 and `dailyCapUsd` equals `spend.daily_budget()`); `test_get_api_models_routes_lists_each_family` in test_llm.py (`plan`'s models equal `llm.chain("plan")`).

**Done when.** `cd core && uv run pytest tests/test_spend.py tests/test_llm.py tests/test_route_models.py` passes with the two new tests among them.

### EV-3 Regenerate the API document and client types for evaluation and spend

- **After:** EV-1, EV-2
- **Files:** `docs/api/openapi.json`, `src/api/types.gen.ts`, `docs/api/postdoc.md`

**Steps.** Run `pnpm gen:api`. It writes docs/api/openapi.json and src/api/types.gen.ts; edit neither by hand. In docs/api/postdoc.md add three rows to the Routes table (line 253): `GET /api/evaluation` (each suite's newest runs by tag, with mean scores and cost), `GET /api/spend` (the UTC day's spend across every project of the service, and the two caps), `GET /api/models/routes` (each family's models in order and its effort). If another task changed a route since the last regeneration, its changes land in the same two generated files; that is expected.

**Done when.** `pnpm gen:api --check` passes; `grep -c 'EvalSuiteSummary\|SpendToday\|ModelRoute' src/api/types.gen.ts` prints 3 or more; `cd core && uv run pytest tests/test_openapi.py` passes.

### EV-4 Add the Model evaluation screen with models and spending

- **After:** EV-3, SD-1
- **Files:** `src/lib/evaluation.ts`, `src/screens/PostdocEvaluation.tsx`, `scripts/smoke.ts`
- **Shared with other entries:** `scripts/smoke.ts`. Add your lines and leave the rest as they are.

**Steps.** src/lib/evaluation.ts: types `ModelRoute`, `SpendToday`, `EvalSuiteSummary` from `components['schemas']` (as src/lib/studies.ts:135) and `modelRoutes`, `spendToday`, `evaluationSummary`, each `call<...>(path, { signal })` from '@/lib/http' on `/api/models/routes`, `/api/spend`, `/api/evaluation`. src/screens/PostdocEvaluation.tsx: default export, root `data-testid="model-evaluation"`, a back link `<a href={href('/postdoc')}><ArrowLeft size={14} /> Postdoc</a>`, `PageHeader title="Model evaluation"`, and two `Card`s read with `useRead`, each drawing `StateBlock` loading while null and unavailable with the words on a string. 'Models in use' (`data-testid="model-routes"`): a table of Task (`family`), Models (in order, joined by ' then ') and Effort. 'Spending today' (`data-testid="spend-today"`): '$X spent of the $Y daily cap', the UTC day, the amount reserved, the calls, each role's amount, the cap on one question, and 'The total covers every project on this service.' Dollars to two decimals. scripts/smoke.ts: add `'/postdoc/evaluation': 'model-evaluation'` to `DRAWS` (line 61).

**Done when.** `pnpm typecheck` passes and `grep -c 'spend-today' src/screens/PostdocEvaluation.tsx` prints 1.

### EV-5 Add the saved evaluation runs to Model evaluation

- **After:** EV-4
- **Files:** `src/screens/PostdocEvaluation.tsx`

**Steps.** Under the two cards add a section 'Evaluation runs' (`data-testid="evaluation-runs"`) read with `useRead(evaluationSummary)`; with no project open say 'Open a project to list its evaluation runs.' and ask nothing. When every suite's `tags` is empty draw `StateBlock`: title 'No evaluation run is saved in this project', body '`pnpm eval run` asks the project’s questions and saves the scores.' Otherwise, per suite with tags, a heading (suite name, question count) and a table, one row per tag (`data-testid="evaluation-tag"`): Tag (empty reads 'untagged'), Mode, Models, Questions, Tools, Citations, Estimates, No bare numbers, Claims kept and dropped, Median seconds to the answer, Answers USD, Judging USD. Under each row, one line per judge: model, four means, answers judged, answers given no score. A null mean reads 'not scored'. Below, explain the four code scores once in the words of docs/api/postdoc.md lines 100-105, and add 'A run in mode offline was answered by the evaluation’s stand-in. No model was called.'

**Done when.** `pnpm typecheck` passes and `grep -c 'evaluation-tag' src/screens/PostdocEvaluation.tsx` prints 1.

### EV-6 Route Model evaluation, list it and link it from Postdoc

- **After:** EV-5
- **Files:** `src/App.tsx`, `src/data/nav.ts`, `src/screens/Postdoc.tsx`, `docs/SURFACES.md`
- **Shared with other entries:** `src/App.tsx`, `src/data/nav.ts`. Add your lines and leave the rest as they are.

**Steps.** src/App.tsx: import `PostdocEvaluation`; in `case 'postdoc'` (line 263) add `if (b === 'evaluation') return <PostdocEvaluation />;` before the `Postdoc` return, with a comment that 'evaluation' is a reserved second segment, as 'new' is. src/data/nav.ts: delete the Model evaluation object from `HELD` (lines 402-411) and add to `VIEWS`: label 'Model evaluation', state 'working', home 'directory', kind 'view', group 'Evidence', to '/postdoc/evaluation', does 'The models Postdoc uses, today’s spending and the saved evaluation scores', aliases ['models', 'routing', 'budget', 'spend', 'cost', 'eval', 'judge'], icon Gauge. src/screens/Postdoc.tsx: inside the `aside`, after the conversation list's `div` (before line 362), add `<a className="px-2.5 py-2 text-caption text-accent hover:underline" href={href('/postdoc/evaluation')} data-testid="postdoc-evaluation-link">Model evaluation</a>`, adding `href` to the import from '@/router' (line 11). Run `pnpm gen:surfaces`; do not edit docs/SURFACES.md by hand. Give the new VIEWS entry `card: true`, so the Directory keeps its card (card F7). Add `'/planned/evaluation': '/postdoc/evaluation'` to `REDIRECTS` in src/data/nav.ts, so an old address still opens the screen. Run `pnpm gen:components`: COMPONENTS.md lists the two files EV-4 added.

**Done when.** `pnpm check:state` and `pnpm gen:surfaces --check` pass; `pnpm build && pnpm smoke` exits 0 with passing lines for Model evaluation and Postdoc.
