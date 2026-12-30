# openFerment

openFerment is a platform for bioprocess engineering. A person directs Postdoc, an AI assistant, to
collect papers, extract values, and simulate plants. Every number links back to its source.
The first use case is ethanol from cellulosic biomass, simulated with BioSTEAM.

Read `docs/PROGRESS.md` for current status. Read `docs/DECISIONS.md` before changing a design.

## Writing

Write for an engineer learning this application. Use the established name of the quantity, object or
operation. Explain unfamiliar concepts once, near first use.

Use nouns for objects and headings, verbs for commands, and short factual statements for status.
Address the reader directly when giving instructions. A control that already explains itself needs no
subtitle.

Before adding a sentence, identify the decision it helps someone make. Remove repetition, promotional
claims, design commentary and explanations of the software's good intentions. Keep warnings,
assumptions, limitations and recovery steps.

Match the message to the condition that triggers it. Give a cause only when the evidence establishes
it. Distinguish missing, zero, undefined, pending and failed. Preserve units, sign conventions,
precision, basis, uncertainty and source.

Match visible labels, accessible names, shortcuts, tooltips and documentation. Read the finished screen
aloud, including dynamic values. Prefer a clear sentence over a rigid word limit or synonym rule.

In code:

- A comment explains the code under it: a source, a unit, an assumption, or a trap. Put dates, stage
  names and decision history in the commit message.
- A docstring is shorter than the code it describes.
- A test name gives the input and the expected result in ten words or fewer.
- A commit subject starts with a verb and is under 70 characters: "Add water view to plant page".

## Working habits

- Make the smallest change that solves the problem. Use an existing function before writing a new one.
- When you replace code, delete the old version in the same commit.
- Fail loudly. Raise an error with the variable, its value and its unit. A silent default in a
  simulator becomes a wrong published result.
- Give every constant a unit and a source where it is defined.
- Test numbers against something outside the code: a hand calculation, a published case, or a mass balance.
- State your assumptions in your reply before the code.
- Report failed or skipped checks first.
- Delete plans and working notes when the work is done. Git keeps them.

## Rules that protect the science

- No scientific values in code, seeds or fixtures: no yields, prices, titres, compositions or strain
  facts. They arrive at run time from documents, library plants or people. `core/tests/test_no_seed.py`.
- Three exceptions, read only by the map and never by a run: `src/atlas/sites/`, `src/atlas/land/`,
  `src/atlas/chain/`.
- Every number has a typed origin (`Quantity` with `Origin`). Only code computes provenance (`basis.py`).
- A model's estimate makes any result `assumed`. BioRepo and the other record stores reject estimates.
- A record's value must appear in the quote it came from, in a compatible unit.
- Postdoc's claims contain no bare numbers. Numbers go in typed values.
- Some notes are hashed into artifact ids (`core/tests/test_engine_pins.py`). Editing those strings
  changes the ids. If a pin fails after a wording change, restore the string.

## Architecture

- `core/openferment_core/`: the FastAPI service. Routes in `api.py`, models in `models.py`.
- PostgreSQL with pgvector is the only database. Change it only through migrations.
- Simulators run in worker processes (`workers/`). The service never imports BioSTEAM, thermosteam,
  biorefineries, cobra or the SFF toolkit. `core/tests/test_boundaries.py`.
- Three engines share one contract: `biosteam`, `kinetics` (fermOS) and `train` (pureOS).
  `docs/api/engines.md`.
- SFF is the flowsheet file format. The toolkit is vendored unmodified in `core/vendor/pisces_sff`.
- Sci RAG Kit handles papers: storage, search and cited answers (`literature/`).
- Every model call goes through `llm.py`, its `ROUTES` table and the daily budget in `spend.py`.
- Models return HTTP 400 for forced tool use (`tool_choice` "tool" or "any").
- `tools/__init__.py` is the only tool registry.
- `src/`: the React app. `src/atlas/` is the map, `src/workspace/` the flowsheet, `src/screens/` the rest.
- Every row and route belongs to one project, set by the `X-OpenFerment-Project` header.
- `src/screens/Deposition.tsx` is used with gloves at the bench: 44 px targets, 7:1 contrast, no hover.

## Commands

```
pnpm install --frozen-lockfile
cd core && uv sync --frozen --all-extras && cd ..
pnpm db:up && pnpm db:migrate   # PostgreSQL 16+ with pgvector, or set OPENFERMENT_DATABASE_URL in core/.env
pnpm prototype:up               # service on :8000, app on :4173
pnpm test:core                  # offline tests, run before every commit
pnpm test:sim                   # BioSTEAM tests, run after changing workers or flowsheets
pnpm test:lit                   # literature tests, run after changing literature/
pnpm check:state                # client rules, run after changing src/
pnpm verify                     # everything CI runs
pnpm build && pnpm prove        # end-to-end proof, offline
pnpm check:atlas                # browser tests for the map (after pnpm build)
pnpm check:flowsheet            # browser tests for the workspace (after pnpm build)
```

- Generated files: `docs/api/openapi.json` and `src/api/types.gen.ts` (`pnpm gen:api`), `docs/TOOLS.md`
  (`pnpm gen:tools`), `COMPONENTS.md` (`pnpm gen:components`), `docs/SURFACES.md` (`pnpm gen:surfaces`),
  `THIRD_PARTY.md` (`pnpm check:licences`). Regenerate them after changing a docstring, route, tool, dependency or
  an entry in `src/data/nav.ts`.
- In a cloud session, `bash scripts/session-start.sh` writes `core/.env` from `OPENFERMENT_API_KEY`.
  Leave `ANTHROPIC_API_KEY` unset in the shell, because Claude Code reads it.
- Never commit `core/.env`, a database dump, or Guild personnel data. Never force-push.

## Ask Sean first

- Deleting a person's data from a live instance.
- Exposing the service beyond `127.0.0.1`, or weakening `guard.py`.
- Choosing a licence, or adding a dependency outside the families in `core/licences.toml`.
- Changing how keys are stored or read.
- Spending above the daily budget.
