# Decisions

What was decided, why, and when to look again. The number is what code comments cite.
The full original records are at commit `67035be`, in `docs/decisions/`.
To add one: write under 150 words, and edit the old entry when a decision changes.

## ADR-000: Start fresh

Rules written before alpha 2.0 have no authority. Only `CLAUDE.md` and this file do.

## ADR-001: PostgreSQL is the only database

One server, two schemas: `openferment` for our tables and `sci_rag` for the literature kit. Each row stores
its lookup keys as columns and the full Pydantic model as `json` in `body`. We use `json` instead of `jsonb`
because key order and negative zero must survive. Artifact ids are the SHA-256 of their inputs, so a run
can be replayed.
Look again if the two sets of migrations conflict.

## ADR-002: Sci RAG Kit handles papers

It runs inside the service, wrapped by `literature/kit.py`. Embeddings are local (FastEmbed,
`BAAI/bge-small-en-v1.5`, 384 dimensions). The dimension is fixed in the database column. Its REST API is at
`/rag` and needs `OPENFERMENT_RAG_KEY`. A document is stored once and linked to each project that uses it, so
every search must filter by project. Only one concept graph build runs at a time (`graph.GRAPH_LOCK`).
Look again if the kit changes how it ingests documents.

## ADR-003: SFF is the flowsheet format

Every plant run writes an SFF file, which is validated and scored. The toolkit is vendored unmodified at
commit `e236e32`, schema 0.2.4. Train runs have no SFF file, because the schema requires a TEA year and a
train has no TEA.
Look again when the toolkit adds an importer or reaches schema 1.0.

## ADR-004: One adapter for BioSTEAM

`engine/library.py` runs the library plants and our own flowsheets. Each plant is built fresh. Defaults come
from the package. A changed input is recorded as an override with its origin.

## ADR-005: Everything belongs to a project

Tables have `project_id` and routes take `X-OpenFerment-Project`. There are no accounts yet. The loopback
address and `guard.py` control access.
Look again when accounts are built.

## ADR-006: Every number has an origin

A number is a `Quantity` with an `Origin`: `library-default`, `record`, `artifact`, `person-assumption`,
`model-estimate`, `measurement` or `convention`. Code computes provenance from those origins.

- Any assumption or estimate makes a result `assumed`.
- Otherwise a bench measurement makes it `measured`.
- Record stores reject estimates.
- Postdoc's claim is dropped if its text contains a number.

Look again if a task needs a formal uncertainty method.

## ADR-007: Client types are generated

`models.py` is the source. `pnpm gen:api` writes the OpenAPI document and `src/api/types.gen.ts`.
Never edit those by hand.

## ADR-008: Postdoc and model routing

Postdoc is one loop over one tool registry. Conversations are stored on the server. `llm.ROUTES` picks models
by task:

| Task | Models | Effort |
|---|---|---|
| plan, explain, extract | Opus, then Sonnet | high |
| index | Haiku | low |
| judge | Opus, then Sonnet | max |

Sonnet is second because Opus's biology safety filter sometimes declines yeast papers. The answer limit is
32,000 tokens at high effort, 64,000 at xhigh and 128,000 at max. A request can bring its own Anthropic key in
`X-OpenFerment-Key`, which is never stored or logged. A local model can serve single calls.
Look again when the model comparison is finished, or when tests show one loop is not enough.

## ADR-009: Keep the React app

React, Vite, Tailwind and zustand, with a hash router. Each project has its own address.

## ADR-010: Deleted in alpha 2.0

The old programs, seed data, demo code, search stack, file stores and Dominion. Restore from commit
`d19224f` if one is needed.

## ADR-011: What `pnpm verify` runs

Seventeen stages, secrets first. `package.json` has the list.

## ADR-012: No licence yet

No LICENSE file until Sean chooses. Dependencies must be permissive (`core/licences.toml`).

## ADR-013: Two corn stover values differ from the package's own test

With the pinned versions, the package fails its own test on installed equipment cost (7.9% low) and
electricity use (5.2% low). `scripts/prove.py` compares those two to the measured values, 192,647,846.35 USD
and 20.91491944732716 MW, and compares the other nine to the package.
Look again when BioSTEAM or biorefineries changes version.

## ADR-014: The browser queues unsent changes

If the service is down, changes wait in the browser and are sent later. The browser stores only that queue and
preferences. All tabs share one queue, so a save merges it (`durable.ts`, `mergeSnapshot`).
Look again when accounts exist.

## ADR-015: One engine contract

An engine is a Python package registered under the `openferment.engines` entry point. Every run is one row in
`runs`. `python -m openferment_core.engine.conform <name>` runs the eight checks. `docs/api/engines.md` is
the contract.

## ADR-016: Bench readings without a protocol

A locked runbook can take measurements directly, with no protocol steps. A scenario can then use them as
`measurement` inputs.

## ADR-017: Protocols belong to a project

A saved version never changes. An edit makes a new version. Each skill a step uses must be in the project's
skill catalogue.

## ADR-018: Lessons store their content in the catalogue

A lesson has minutes, content blocks (text or one of nine embeds) and a quiz. A numeric answer has a value, a
unit and a tolerance.

## ADR-019: A project opens on its flowsheet

The service computes the drawing, traces and probes from the SFF file. The browser draws them.
One id format (`unit:<id>`, `stream:<key>`) names a thing everywhere. The layout depends only on connections,
so changing a value moves nothing. The camera moves only when the person asks to see something.
Look again if a plant needs several hundred units on screen.

## ADR-020: Loops, influence and scale

The workspace shows utility loops, checks whether one value affects another, and zooms from the site down to a
molecule. Influence has three steps in order: a connection, an input the model used, and a difference between
two solved runs. Code decides the result and says what is missing. Site records from a person never enter a
run.

## ADR-021: The map is the first screen

`src/atlas/` opens without a project or a name. It shows five documented plants. Each statement links to its
source. The app asks for a name the first time something is signed. A project may have one site record, which
puts it on the map. Plants: Jewell, Costa Pinto, Panipat, Sarina and Limeira. Limeira has no library model.

## ADR-022: Model previews on the map

Zooming into a plant shows its published process, then a general library model. The preview is a cached build
that takes no inputs and feeds no run. Published and modelled figures never share a number, bar or axis.

## ADR-023: Where feedstock comes from and products go

A shape on the map is only as precise as its source. Cropland comes from CROPGRIDS 1.08 (CC BY 4.0). US
ethanol exports come from the EIA. Each file records its source, licence, credit and hash. No run reads it.
Look again if a source changes its terms.

## ADR-024: Industry views

Supply, Industry, Markets and Water views use public tables and quoted statements (`src/atlas/chain/`). Each
figure is marked as one of five: the owner's statement, public record, worked out here, an "if", or unknown.
Every figure opens to its source or its arithmetic. Only public domain, CC BY and Etalab 2.0 data is used.
No run reads it.

## ADR-025: One bar over every screen

One bar holds the map, the Directory and the open project, then Find and Jobs. The Directory (`src/data/nav.ts`)
lists every tool as a card, and a new tool adds one. It is always reached in one press. The left rail, its More
menu, the Home page, the project overview and the guided tour are gone, because each repeated what the bar and
the Directory do. The project list is a tab of Intake. A project's name in the bar opens its flowsheet.
A control stays on a screen when it does something today, the screen needs it, and nothing else there does the
same. The application is for a desktop window. Each card lists its views, and its planned surfaces as rows marked
“Planned” that open in place. Look again when the Directory passes twenty tools.

## ADR-026: One look

The map and the flowsheet set the look, and the tools follow it. Interface titles are IBM Plex Sans; Spectral
is for reading text. Type sizes, radii and shadows are named in `tailwind.config.js` and drawn at
`/settings/kit`. A screen has at most one lime action, its next step; every other action is a plain button. Segments
change the mode of one view, and tabs change the page inside a tool. A dashed line marks what the record lacks:
an estimate, a typical shape or a planned surface. Surfaces stay still; only what changed moves.

Continuum is the name in code and documents for the flowsheet's lenses with its wider and closer views. The
controls say Wider, Closer and each lens's own name. Look again when a third switch is needed.
