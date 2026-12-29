# openFerment

An open platform for bioprocess engineering. You direct **Postdoc**, an AI assistant, to collect papers,
extract values from them, and simulate plants. Every number links back to its source.

The first use case is ethanol from cellulosic biomass, simulated with BioSTEAM.

## Start it on a Mac

You need Apple Silicon (M1 or later), macOS 14 or later, and about 5 GB of free space. You do not need
developer tools, Git or an API key.

1. Install [Docker Desktop for Apple Silicon](https://desktop.docker.com/mac/main/arm64/Docker.dmg)
   ([instructions](https://docs.docker.com/desktop/setup/install/mac-install/)). Open it and finish the setup
   screens. It runs the database that stores your projects.
2. Download the openFerment ZIP from GitHub (**Code**, then **Download ZIP**) and open it.
3. Open **Terminal**. Type `bash` and a space, drag **Start openFerment.command** into the window, and press
   Return. The line looks like this:

   ```
   bash "$HOME/Downloads/openFermentUI-main/Start openFerment.command"
   ```

The first start takes five to fifteen minutes. It asks before downloading anything, then opens the app in your
browser. If Terminal asks to use your Downloads folder, allow it. Later starts take under a minute.

| To | Do this |
|---|---|
| Run your first plant | Press **Directory**, then **Intake**, create a project under **Projects**, and press **Run the plant**. It takes a minute or two. The app asks for your name the first time you save something. |
| Stop | Press Control-C in Terminal, or run the same line with ` --stop` at the end. |
| Open it again | Run the same line. Add ` --shortcut` once to put an icon on your Desktop. |
| Find your projects | Docker stores them in the volume `openferment-preview-db`. They survive restarts and new versions. |
| Fix a problem | The error message says what to do and where the log is. `--help` lists the options. |

The app runs only on your Mac, usually at <http://127.0.0.1:8000/>.
[More about the Mac launcher](docs/runbooks/mac-preview.md).

## What you can do

- **Explore the map.** See five real plants, where their feedstock comes from and where their products go.
- **Collect papers.** Import them through Intake, search them, and review the values extracted from them.
- **Run plants.** Run library plants, your own flowsheets, fermentations and separation trains.
- **Work on a flowsheet.** Trace a value to its inputs, change one, and compare the two runs.
  ([five-minute walkthrough](docs/runbooks/flowsheet-workspace.md))
- **Plan experiments.** Write a runbook with predictions, record measurements at the bench, and compare them.
- **Ask Postdoc.** It answers with citations. This needs an Anthropic API key. Everything else works without one.

The repository contains only software. Scientific values arrive from papers, plant libraries and people. The
map's public figures are the exception, and no simulation uses them.

## Run it as a developer

```
pnpm install --frozen-lockfile
cd core && uv sync --frozen --all-extras && cd ..
pnpm geneos:fetch                 # the metabolic models geneOS calculates maximum yields on, once
pnpm db:up && pnpm db:migrate     # PostgreSQL 16+ with pgvector, or name a server in core/.env
pnpm prototype:up                 # service on 127.0.0.1:8000, app on 127.0.0.1:4173
```

Copy `core/.env.example` to `core/.env` and add your API key there. Git ignores that file.

## Test it

```
pnpm test:core                    # offline tests
pnpm verify                       # everything CI runs
pnpm build && pnpm prove          # end-to-end proof, offline, on its own database
```

## Extend it

- **Add an engine.** Write a Python package that follows [the engine contract](docs/api/engines.md).
  `examples/engines/openferment-engine-mirror/` is a small working example. Install it and check it:

  ```
  cd core
  uv pip install --python .venv/bin/python \
      -c <(uv export --frozen --all-extras --no-hashes --no-emit-project --quiet) \
      -e ../examples/engines/openferment-engine-mirror
  uv run python -m openferment_core.engine.conform mirror
  ```

- **Connect an AI agent.** Use the REST API or the MCP server. [The tool list](docs/TOOLS.md) says how to
  connect. `examples/agents/record-reader/` is a working client.

## Read more

- [`docs/PROGRESS.md`](docs/PROGRESS.md): current status and next steps
- [`docs/KNOWN-ISSUES.md`](docs/KNOWN-ISSUES.md): open defects
- [`docs/DECISIONS.md`](docs/DECISIONS.md): design decisions and why
- [`docs/api/`](docs/api/): the API and file formats
- [`COMPONENTS.md`](COMPONENTS.md): the code map
- [`docs/papers/`](docs/papers/): the white papers and development plan

There is no licence yet. `core/licences.toml` and `THIRD_PARTY.md` list the licences of the dependencies.
