# openFerment

## Start it on a Mac

For a Mac with Apple Silicon (M1 or later) and macOS 14 or later, with about 5 GB free. No developer tools, Git or
model key are needed.

1. **Once:** install [Docker Desktop for Apple Silicon](https://desktop.docker.com/mac/main/arm64/Docker.dmg)
   ([Docker's own instructions](https://docs.docker.com/desktop/setup/install/mac-install/)), open it, and finish its first
   screens. It runs the database that keeps your projects.
2. Download openFerment's ZIP from GitHub (**Code**, then **Download ZIP**) and open it in Finder, which extracts a folder.
3. Open **Terminal**, type `bash` and a space, drag **Start openFerment.command** from that folder into the window, and press
   Return. The line reads like this one:

   ```
   bash "$HOME/Downloads/openFermentUI-main/Start openFerment.command"
   ```

The first start asks before it downloads anything, takes five to fifteen minutes, and opens the app in your browser. Terminal
may ask to use your Downloads folder; allow it. Later starts take well under a minute.

| | |
|---|---|
| **First plant** | the app opens on a map. Press **Projects**, create a project, and run `cellulosic_ethanol_v0`. Your name is asked as you first keep something. The first run takes a minute or two |
| **Stop** | press Control-C in the Terminal window, or run the same line with ` --stop` after it |
| **Open it again** | run the same line. Adding ` --shortcut` once puts an openFerment icon on the Desktop to open each day |
| **Where projects are kept** | in Docker, in the volume `openferment-preview-db`. They outlive a stop, a restart and the folder: a newer version in another folder opens the same projects |
| **Something went wrong** | the message says what to do and names the log. `--help` lists the options |

The app answers at the address the start prints, usually <http://127.0.0.1:8000/>, on this Mac alone.
[More on what it installs, and what to do when it stops](docs/runbooks/mac-preview.md).

## What it is

openFerment is an open platform in which a person directs **Postdoc**, an AI research
coordinator, through bioprocess engineering work, and every claim, number and result stays
inspectable back to its source, its calculation and its assumptions. The first domain is
cellulosic ethanol from characterized biomass, served by BioSTEAM's `biorefineries` library
plants.

The repository holds software alone. The science arrives at run time through the platform's
own doors: documents through Intake, plants and their numbers through the library, values
through people and models, each value carrying where it came from.

**Alpha 2.2** seals the base. Engines register behind one written contract and its eight checks,
and every run of every engine is one row of one shape. A reading deposited at the bench enters a
scenario as a `measurement`, and a run resting on readings and the package's defaults reads `measured`.
The screens read the types the service generates, and a project's catalogues have a screen of their own.
A project opens on its flowsheet: trace a value, probe two things, try a change and compare the runs on one drawing
([walkthrough](docs/runbooks/flowsheet-workspace.md)).
Two builders who read the contract pages alone added an engine and an agent with no edit to the base: [`docs/BASE.md`](docs/BASE.md).

The app opens on a **map** with five documented plants. For each one it shows where the feedstock comes from, who else buys
it, where the products go and what water the region draws. The figures come from public tables and quoted statements, each open
to its source, and they stay on the map: no run or record reads them. Zoom in on a plant to reach its published process, then,
where the library has one of that kind, a general model down to the trays of a column ([the plan and how it came out](docs/INDUSTRY-MAP-PLAN.md)).

## What it is made of

| Part | What it does |
|---|---|
| **PostgreSQL** with pgvector | the one store: projects, records, decisions, runs, artifacts, studies, conversations, the audit and the spend |
| **Sci RAG Kit** | the literature layer: documents chunked, embedded locally, searched, cited and answered |
| **The engines** | one contract, each engine a registered Python entry point checked by eight conformance checks (`docs/api/engines.md`): `biosteam` runs any library plant, openFerment's flowsheet or a Proforma scenario in its worker, every parameter read back with its origin; `kinetics` runs fermOS's fermentation families, forecasts and vessel designs; `train` runs pureOS's separation trains. Every run is one row with its basis, its outputs and its provenance |
| **SFF** | the flowsheet record: every run exports a validated, scored file, and files import as records |
| **Postdoc** | one loop over one typed tool registry, by REST, server-sent events and MCP, with its conversations kept on the server |
| **The app** | React, wired to the service for every record; each project at its own address |

A project's path: Intake collects papers, reports, uploads and pasted text into the kit;
extraction anchors candidate values to the stored words and a reviewer decides on them in
BioRepo; the engines run plants, flowsheets, fermentations and trains; studies keep scenarios, comparisons, runbooks
and an export package; Postdoc reads all of it through its tools and states each number with
its origin, an estimate marked as one.

## Run it as a developer

```
pnpm install --frozen-lockfile
cd core && uv sync --frozen --all-extras && cd ..
pnpm db:up && pnpm db:migrate     # PostgreSQL 16 or later with pgvector; or name a server in core/.env
pnpm prototype:up                 # the service on 127.0.0.1:8000, the app on 127.0.0.1:4173
```

The model key goes in `core/.env` (gitignored; `core/.env.example` shows the key's line and the
settings an install sets most). The service binds `127.0.0.1` alone. Without a key the app runs
whole, and the steps that need a model say so.

## Test it

```
pnpm verify      # the gate: secrets first, types, generated files, the suites, licences, build, smoke
pnpm build && pnpm prove      # the end-to-end proof, offline, on a database of its own
```

`pnpm test:core` runs offline in about five minutes; `pnpm test:sim` starts the BioSTEAM worker
(a cold import takes about 31 s); `pnpm test:lit` embeds the kit's demo corpus.

## Read further

- [`docs/BASE.md`](docs/BASE.md): the base, what a module is, the two handoff tests and the pinned versions.
- [`docs/PROGRESS.md`](docs/PROGRESS.md): where things stand, how to resume, the debts and the blockers.
- [`CLAUDE.md`](CLAUDE.md): the working guidance, every line labelled.
- [`docs/decisions/`](docs/decisions/): the decision records, ADR-000 to ADR-020.
- [`docs/api/`](docs/api/): the contracts (OpenAPI, events, engines, workers, runs, SFF, studies, Intake);
  [`docs/TOOLS.md`](docs/TOOLS.md): the tool registry; [`COMPONENTS.md`](COMPONENTS.md): the package map.
- [`docs/history/`](docs/history/): the guidance written before alpha 2.0, kept as evidence.

The repository declares no licence yet: the choice is the owner's (ADR-012). The licences of
its dependencies are recorded in `core/licences.toml`.
