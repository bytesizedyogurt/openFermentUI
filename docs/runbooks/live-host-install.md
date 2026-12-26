# Installing openFerment on the live host

Alpha 2.1, stage E (execution prompt of 2 November 2026, §3), held to the tree again at alpha 2.2,
stage G (8 November 2026): the live instance is one Mac mini serving its owner on loopback
(CLAUDE.md, working assumptions). Both sessions ran in a Linux container, so nothing here has run
on the Mini; the scripts it calls have run as `bash -n`, under ShellCheck 0.11.0 and against
stand-ins for Homebrew and the PostgreSQL tools on Linux's bash 5 (PROGRESS.md, Known debts). Follow it in order
the first time; afterwards `scripts/host/deploy.sh` alone brings the Mini to `main`.

Every step runs as yourself in Terminal; a command that needs root carries its own `sudo`, and
`install.sh` stops when started with `sudo`. Nothing here prints the key.

**The install waits for alpha 2.2's merge into `main`** (PROGRESS.md, Blockers): the branch
`claude/alpha-2-2-fixes`, which holds `claude/alpha-2-2-base`, the bug hunt of November 2026 and its
fixes. Until then `main` holds alpha 2.1, whose `install.sh` looks for `pg_isready` on the PATH,
where Homebrew's keg-only `postgresql@18` puts none, and stops at step 3 with "PostgreSQL is not
installed". Every `main` in this runbook is `main` after that merge.

## The quick path

The whole install in the order the steps below give it, for a Mini with Homebrew. Each line's step says
what it does and what to do when it stops. Until the merge into `main`, install from the branch the pull
request holds: a checkout on that branch takes every later fix with `scripts/host/deploy.sh`, and once the
merge lands, `git checkout main && git pull --ff-only` moves it to `main`.

```
setopt interactivecomments 2>/dev/null || true

# step 0: the tools, PostgreSQL at power-on, the checkout
brew install node pnpm uv postgresql@18 pgvector graphviz tailscale && uv python install 3.13
sudo brew services start --sudo-service-user="$(id -un)" postgresql@18
sudo brew services start tailscale && sudo tailscale up
# a Mini that ran alpha 1.0 holds ~/openferment: stop its jobs and keep a copy of its records
if [ -d ~/openferment ]; then
  cd ~/openferment && scripts/host/install.sh --uninstall
  [ -e ~/openferment-alpha-1.0-data ] || cp -Rp core/data ~/openferment-alpha-1.0-data
else
  git clone https://github.com/bytesizedyogurt/openFermentUI ~/openferment && cd ~/openferment
fi
# the branch of the pull request; after the merge, main
git fetch origin && git checkout claude/alpha-2-2-fixes && git pull --ff-only

# step 1: the key and the budgets
cd core && [ -e .env ] || (umask 077 && sed '/^OPENFERMENT_DATABASE_URL=/d' .env.example > .env); chmod 600 .env; cd ..
# then open core/.env and set ANTHROPIC_API_KEY, OPENFERMENT_DAILY_BUDGET_USD=150, OPENFERMENT_ASK_BUDGET_USD=8

# step 2: packages and the build
pnpm install --frozen-lockfile
(cd core && uv sync --frozen --all-extras --python 3.13)
pnpm geneos:fetch && pnpm build

# step 2a: the Ethanol project from the build, from the dump file in your home folder
# its SHA-256 is b5444a40bd490f674f0123c99b25df27b84d551f037f96e69862e55ba56ce633
shasum -a 256 ~/openferment-ethanol-2026-11-23.dump
bin="$(brew --prefix postgresql@18)/bin"
"$bin/createdb" -h 127.0.0.1 openferment
"$bin/pg_restore" -h 127.0.0.1 -d openferment --no-owner --no-privileges ~/openferment-ethanol-2026-11-23.dump

# step 3: the database line, the migration, the jobs, the network
# a Mini that ran alpha 1.0 stops here once: run step 5, then scripts/host/install.sh again
scripts/host/install.sh

# steps 4 and 6: check it, and name the project the nightly job extracts (ethanol, from step 2a)
pnpm ready
printf '\nOPENFERMENT_PROJECT=ethanol\n' >> core/.env
sudo launchctl kickstart -k system/com.umutuzo.openferment
```

Then open the address `install.sh` printed from your phone or laptop on the tailnet. It opens on the
map, and **My projects** lists the Ethanol project.

## 0. What the Mini needs first

| Need | How | Check |
|---|---|---|
| A Mac with Apple Silicon on macOS 15 (Sequoia) or later, with Homebrew | https://brew.sh | `uname -m` prints `arm64`, `sw_vers -productVersion` 15 or later, `brew --version` |
| Node and pnpm | `brew install node pnpm` | `node --version` (the build has run on Node 22 in this build's container and on Node 20 in CI; Homebrew's `node` is Node 26 on 8 November 2026, unrun in this build); `pnpm --version` inside `~/openferment` prints `10.33.0`, the version `package.json` names in `packageManager`, which pnpm runs inside the checkout |
| uv, with Python 3.13 | `brew install uv && uv python install 3.13` | `uv python find 3.13` names it; the service has run on 3.12 and 3.13 |
| PostgreSQL 18 with pgvector, started at power-on | `brew install postgresql@18 pgvector && sudo brew services start --sudo-service-user="$(id -un)" postgresql@18` | `"$(brew --prefix postgresql@18)/bin/pg_isready" -h 127.0.0.1` answers "accepting connections" |
| Graphviz, for Proforma's flowsheet diagrams | `brew install graphviz` | `dot -V`; without it Proforma lists a flowsheet's units in run order |
| Tailscale's background service, signed in | `brew install tailscale && sudo brew services start tailscale && sudo tailscale up` | `tailscale status` lists the Mini |
| The checkout at `~/openferment`, outside Desktop, Documents, Downloads and iCloud Drive | `git clone https://github.com/bytesizedyogurt/openFermentUI ~/openferment`; a Mini that ran alpha 1.0 has it already (below) | macOS privacy protection stops background jobs reading those four places, and `install.sh` checks |

Homebrew keeps `postgresql@18` keg-only, so its tools live under `$(brew --prefix postgresql@18)/bin`,
where `install.sh` finds them. `sudo brew services` installs the service as a LaunchDaemon, which
runs from power-on, before anyone logs in, as the server's own LaunchDaemon runs, and
`--sudo-service-user` runs it as you, the owner of its data directory (PostgreSQL refuses to run as
root). This build read the flag in Homebrew's source and could not run it: confirm it on the Mini
with `brew services --help`, which lists `--sudo-service-user`. A Mini that started PostgreSQL with
`brew services start postgresql@18` runs it from your login; `install.sh` says so, and `brew services
stop postgresql@18` followed by the `sudo` line above moves it. Tailscale's background service likewise
runs from power-on, and `install.sh` says so when it finds the Tailscale app running.

The Mini needs Apple Silicon and macOS 15 or later. Homebrew carries bottles of every formula above
for Apple Silicon on macOS 15 and later alone, and the service's Python packages ship for Apple
Silicon alone (onnxruntime, which the embedder runs on, has no Intel macOS wheel; numba and llvmlite,
which BioSTEAM's thermodynamics run on, none either), so an Intel Mini stops at `uv sync`.
`brew info postgresql@18` says `bottled` beside the version when a bottle serves this Mac.

PostgreSQL 18 is the Mini's database because Homebrew's `pgvector` builds its extension for
`postgresql@18` and `postgresql@19` alone (its formula, 23 November 2026): with `postgresql@17`
the `vector` extension is missing, step 2a's restore fails at `CREATE EXTENSION vector` and
`install.sh` stops at its pgvector check. A Mini that already runs `postgresql@17` for something of
its own stops it first (`brew services stop postgresql@17`), since both listen on port 5432. The
service runs on PostgreSQL 16 or later (CLAUDE.md), and the dump, made by PostgreSQL 16's
`pg_dump`, reads into 18.

The quick path runs in macOS's own shell, zsh, whose interactive sessions read `#` as a comment once
`setopt interactivecomments` has run, the block's first line.

A Mini that ran alpha 1.0 holds its checkout at `~/openferment` already (alpha 1.0's README cloned
it there), and `core/data/` there holds every alpha 1.0 record step 5 carries. Run no alpha 1.0
deploy before this block: its `scripts/host/deploy.sh --keep-decisions` commits the decisions and
pushes them to GitHub, and the block's pull replaces that script with alpha 2.2's. Stop alpha 1.0's
two jobs with its own install script, keep a copy of its records, and bring the checkout to `main`:

```
cd ~/openferment
scripts/host/install.sh --uninstall
[ -e ~/openferment-alpha-1.0-data ] || cp -Rp core/data ~/openferment-alpha-1.0-data
git pull --ff-only
```

`--uninstall` keeps the checkout and `core/data`, and step 3 installs both jobs again. The copy is
made once, so a second run of the block keeps the first copy as it stands. `main` has left
`core/data/biorepo.json` as alpha 1.0 committed it, so the pull keeps the review decisions in the
file for step 5. When the pull stops with `fatal: Not possible to fast-forward, aborting.` (the
checkout holds commits of its own), or with `error: Your local changes to the following files would
be overwritten by merge` or `error: The following untracked working tree files would be overwritten
by merge`, bring the checkout to `main` with `git fetch origin && git reset --hard origin/main` (the
copy keeps every record) and give step 5's import the copy (step 5 says how).

## 1. The key, and the account's limit

1. Make an API key in the Anthropic console for the workspace openFerment should spend in.
2. In the console's limits, set a monthly limit you mean to keep. **The account's own limit is
   separate from openFerment's daily cap**: on 2 November 2026 the account behind this build's key
   reached its limit, and every call answered HTTP 400 until the date it named (PROGRESS.md,
   Blockers). openFerment now says so in those words.
3. Write `core/.env` (it is gitignored; keep it mode 600). The block makes it from the example when
   it is absent, leaving out the example's database line, which names a developer's database
   (`openferment_dev`), and keeps a `core/.env` already there, such as the one an alpha 1.0 Mini
   holds with its key; `install.sh` writes the live database line in step 3:

   ```
   cd ~/openferment/core
   [ -e .env ] || (umask 077 && sed '/^OPENFERMENT_DATABASE_URL=/d' .env.example > .env)
   chmod 600 .env
   ```

   Write the key on the file's `ANTHROPIC_API_KEY=` line, the one line of that name, and set the
   two budgets:

   ```
   ANTHROPIC_API_KEY=<the key>
   OPENFERMENT_DAILY_BUDGET_USD=150
   OPENFERMENT_ASK_BUDGET_USD=8
   ```

   Every task family runs on its default route while the model settings stay out of `core/.env`;
   `core/.env.example` lists each default and the measure it rests on. A model setting lays over
   the defaults once it is set: `OPENFERMENT_MODEL` with `OPENFERMENT_FALLBACK_MODEL` sets the
   models of `plan`, `explain` and `extract`, `OPENFERMENT_EFFORT` their effort, and
   `OPENFERMENT_INDEX_MODEL` the first model of `index`; `judge` and `index` keep their effort
   under all three. `OPENFERMENT_ROUTES` (the routing table as JSON, `core/.env.example` shows its
   shape) sets the families it names, their effort among them. A `core/.env` kept from alpha 1.0
   may hold model settings of its own (alpha 1.0's example offered `OPENFERMENT_EFFORT=medium`, for
   one): take out its `OPENFERMENT_MODEL`, `OPENFERMENT_FALLBACK_MODEL`, `OPENFERMENT_INDEX_MODEL`,
   `OPENFERMENT_EFFORT` and `OPENFERMENT_ROUTES` lines to keep the defaults.
   `grep -nE '^[[:space:]]*(export[[:space:]]+)?OPENFERMENT_([A-Z_]*MODEL|EFFORT|ROUTES)[[:space:]]*=' .env`
   lists them, an `export` or spaced line among them, and prints no key, and
   `pnpm ready`'s `model` row names the plan route's models and its effort. The install script
   writes the database line in step 3, and step 6 says which project `OPENFERMENT_PROJECT` names.

## 2. Install the packages and build

```
cd ~/openferment
pnpm install --frozen-lockfile
cd core && uv sync --frozen --all-extras --python 3.13 && cd ..
pnpm geneos:fetch
pnpm build
```

`uv sync --frozen --all-extras` installs `core/uv.lock` as committed, with every extra: `sim`
(BioSTEAM and the workers), `lit` (Sci RAG Kit with FastEmbed, and the kit's OpenAI-compatible
adapter for a local model), `agent` (the MCP servers) and `dev` (the tests `deploy.sh --verify`
runs). `--python 3.13` makes `core/.venv` on Python 3.13, replacing an environment alpha 1.0 made
on another Python, and every later sync keeps it (step 7 says how to make it again). `pnpm geneos:fetch`
fetches the genome-scale models geneOS computes on into `core/data/models/`; the nightly job checks
each against its pinned hash and fails the night while one is missing. The first FastEmbed use
fetches the embedding model from Hugging Face once into `~/.cache/fastembed`
(`FASTEMBED_CACHE_PATH` moves it).

## 2a. The Ethanol project from the build, once (optional)

The build's container holds the Ethanol project of alpha 2.2's stage F: its 22 documents with their
814 indexed chunks, the extraction candidates, 6 engine runs with their artifacts, and Postdoc's 35
conversations with the evaluation runs and the spend they cost. A dump of that database, made on
23 November 2026 at both schemas' newest revisions (`openferment` 0010, `sci_rag` 0006), carries it
to the Mini so nothing is paid for twice. It holds no key, no Guild person and no engine verdict.
It goes from the session to you as a file, never through git. Skip this step for a Mini that starts
with no project.

Put the file in your home folder as `~/openferment-ethanol-2026-11-23.dump`, check it arrived whole
(the hash below is the session's), and read it into the live database before step 3:

```
shasum -a 256 ~/openferment-ethanol-2026-11-23.dump
# b5444a40bd490f674f0123c99b25df27b84d551f037f96e69862e55ba56ce633
bin="$(brew --prefix postgresql@18)/bin"
"$bin/createdb" -h 127.0.0.1 openferment
"$bin/pg_restore" -h 127.0.0.1 -d openferment --no-owner --no-privileges ~/openferment-ethanol-2026-11-23.dump
```

Step 3 then finds the database `openferment`, names it in `core/.env` and migrates it (nothing to
do at these revisions); step 5 adds the alpha 1.0 records as a project of their own beside it.
`OPENFERMENT_PROJECT=ethanol` in `core/.env` (step 6) points the nightly extraction at it. A
`createdb` that answers "already exists" means a database is there: read it with
`"$bin/psql" -h 127.0.0.1 -d openferment -c 'select id, name from openferment.projects'` before
going on, and restore into it only when it holds no project.

## 3. The database, the jobs, the network

```
scripts/host/install.sh
```

In order, it: checks the tools and where the checkout lives; finds Homebrew's PostgreSQL, checks
that it answers on `127.0.0.1`, says so when it starts at your login (step 0), and, when no
database is named in `core/.env`, checks for pgvector, makes the database `openferment` and names
it there; runs `deploy.sh --no-pull --no-restart`, which installs the packages and each engine
`core/engines.local` names (step 7), fetches a genome-scale model the shelf gained, builds the app
and migrates both schemas (`openferment` and the kit's `sci_rag`), so step 2 is done again here and
does no harm; sets the power settings an always-on machine needs (never sleep, restart after a
power failure, wake for network access); installs two LaunchDaemons, the server (at power-on,
before anyone logs in) and the 03:00 nightly job (the database's dump into `~/openferment-backups/`,
the night's extraction, the nightly checks, and Guild's check proposals with their briefs); waits for `/api/health`; publishes the port to your own
devices with `tailscale serve`; and runs `pnpm ready` (step 4). The service binds `127.0.0.1` and
nothing else; `tailscale serve` is how your phone and laptop reach it, and a request through
Tailscale Funnel, from the public internet, changes nothing and may not name a key.

On a Mini that ran alpha 1.0, `install.sh` stops at its deploy step while `core/data/biorepo.json`
holds review decisions made on this Mini (the committed file holds none). Step 5 carries them into
a project and runs `install.sh` again; step 4 follows it.

`scripts/host/install.sh --uninstall` stops both jobs, removes them and turns off `tailscale
serve`'s HTTPS port; the checkout, `core/.env` and the database stay.

## 4. Check it

```
pnpm ready
```

reads, one row a check, whether the service can run: `✓` ready, `!` works with a gap worth
knowing, `✗` the live loop fails here, `·` skipped. Each `!` and `✗` says what to do, and the
command exits 1 on any `✗`. The rows: `key`; `app`, the build; `data`, the `openferment` schema at
its newest revision, which the row names; `intake`; `literature`, pgvector and the kit's `sci_rag`
schema at its newest revision; `embedder`; `rag`; `models`, the files `pnpm geneos:fetch` fetched;
`artifacts`; `spend`, against the daily cap; `workers`; `graphviz`; one `engine <name>` row for
each engine of the entry-point group `openferment.engines` (`biosteam`, `kinetics` and `train`,
with each engine `core/engines.local` keeps); `model` and `roles`, the routes' models through the
Models API; `europepmc`; `huggingface`; and `service`, the server on `127.0.0.1:8000`. A fresh Mini
shows `!` on `embedder` until the first document is collected (FastEmbed fetches its model file
then), on `intake` until a project holds a document, on `rag` until `core/.env` holds an
`OPENFERMENT_RAG_KEY` (a program that searches the literature through `/rag` sends that key), and
on each engine row until its checks have run here. On the Mini, PostgreSQL starts with `sudo brew
services start --sudo-service-user="$(id -un)" postgresql@18`, the command the `data` row names
beside `pnpm db:up` (the development database in Docker); its address is the one `install.sh`
wrote in `core/.env`. The last line names the lane: `full` with a
key the Models API accepted and Europe PMC answering, `model-only` with that key alone, `none`
otherwise.

The `model` row asks the free Models API, which an account past its own usage limit still
answers. `pnpm ready --probe` adds the `probe` row: one minimal call on the `index` route, the one
row that sees that limit, and it spends a few tokens.

Each engine row names the command that checks it here. Run them once from `core/`, and again when
an engine's version moves:

```
cd ~/openferment/core
.venv/bin/python -m openferment_core.engine.conform biosteam
.venv/bin/python -c 'from openferment_core.fermos_engine import write_placeholder_inputs as w; w("/tmp/kinetics-inputs.json", by="<your name>")'
.venv/bin/python -m openferment_core.engine.conform kinetics --inputs /tmp/kinetics-inputs.json
```

and, once a project holds a train (saved in pureOS's Builder), `.venv/bin/python -m
openferment_core.engine.conform train --project <the project's id>`. Each makes the eight checks of
`docs/api/engines.md` on a database of its own, made on the same server and dropped after, and
keeps its verdict as one row of `openferment`, where the engine's row reads it.

Then, from another device on your tailnet, open the address `install.sh` printed (`https://<the
Mini's name>.<your tailnet>.ts.net`). It opens on the map, and **My projects** lists the projects.

## 5. Carry alpha 1.0's records, once

If the Mini ran alpha 1.0, its review decisions are in `core/data/biorepo.json`, which the service
no longer reads, and `install.sh` stops at its deploy step while the file differs from its committed
version. By then it has made the database and named it in `core/.env`. Keep a copy of the file,
migrate the database and carry the records:

```
cd ~/openferment
cp core/data/biorepo.json ~/biorepo-alpha-1.0.json
pnpm db:migrate && pnpm db:import-alpha1 --name "Alpha 1.0 records" --by "<your name>"
```

The import prints the new project's id and what it carried, one count a kind; the decisions count
is the number of decisions in the file. A line beginning `refused:` says why, and the import has
written nothing. Once it has carried them, put the file back as committed and install again:

```
git checkout -- core/data/biorepo.json
scripts/host/install.sh
```

Then go to step 4, open the project from Home and check that it reads right; step 6 says which
project `OPENFERMENT_PROJECT` names. The copy in your home folder keeps the decisions as alpha 1.0
left them, and the other files the import read stay under `core/data/`, where git ignores them.

A checkout step 0 brought to `main` with `git reset --hard` holds the committed file, so
`install.sh` runs through, its migration done; carry the records from step 0's copy with `pnpm
db:import-alpha1 --name "Alpha 1.0 records" --by "<your name>" --data ~/openferment-alpha-1.0-data`.

## 6. The first real project

Press **My projects** on the map and make a project, or start a study at a place on the map; its address ends in `#/p/<its id>`. Set `OPENFERMENT_PROJECT=<its id>` in
`core/.env` for the project whose documents the nightly job extracts: the extraction waits while
none is named, and once one is named the extraction, the nightly checks, Guild's check proposals
and their briefs act in that project alone; while none is named, the checks and proposals act in
every project. The night's dump holds the whole database. On the project's Intake page collect the documents by identifier
(the ethanol sources are `docs/corpus/ethanol-sources.txt`), extract each from the documents list,
and review the candidates in BioRepo. Studies runs the things of every engine registered here (the
library's plants and the composed flowsheet on `biosteam`, and each other engine's) and lists every
engine run; a run's page makes a scenario of your own values and a runbook; Flowsheets imports SFF
files; the catalogues screen (`#/p/<its id>/catalogues`) keeps the project's strains, products,
Guild's skills and Primer's lessons. `docs/reports/live-questions-2026-11.md` is a worked example,
done in a container.

## 7. Afterwards

| Task | Command |
|---|---|
| Bring the Mini to `main` and restart | `scripts/host/deploy.sh` (pulls, installs the packages and each engine `core/engines.local` names, fetches a genome-scale model the shelf gained, builds, migrates, restarts, checks health, runs `pnpm ready`) |
| The same, with the full offline gate before the migration and the restart | `scripts/host/deploy.sh --verify` (`pnpm verify`'s sixteen stages, about twenty minutes in this build's container; its tests make their databases on the server `OPENFERMENT_TEST_DATABASE_URL` names, else on the live database's server, else on this Mac's PostgreSQL as you) |
| Keep an engine installed beside the lock | its package directory, one a line, in `core/engines.local` (git ignores the file), each directory outside Desktop, Documents, Downloads and iCloud Drive, as the checkout is; `scripts/host/deploy.sh` then installs it again after each sync and restarts the service (`docs/api/engines.md`) |
| The proof, on a database of its own | from `~/openferment`: `pnpm exec playwright install chromium` once, then `pnpm build && OPENFERMENT_TEST_DATABASE_URL="postgresql://$(id -un)@127.0.0.1:5432/openferment_test" pnpm prove` (steps 1 to 10, offline; step 9 walks the built app in Chromium, step 10 makes every engine's conformance checks). For its run it installs each package under `examples/engines/` into `core/.venv` and leaves the environment as it found it, so run it while no deploy runs |
| Restart the service by hand, after a change to `core/.env` among other times | `sudo launchctl kickstart -k system/com.umutuzo.openferment`; the nightly job is `com.umutuzo.openferment.nightly`, and `scripts/host/nightly.sh` runs its work by hand |
| Make `core/.venv` again, after it was removed | `cd ~/openferment/core && uv sync --frozen --all-extras --python 3.13 && bash ../scripts/engines-local.sh`, which installs each engine `core/engines.local` names beside the lock; a deploy's sync keeps the environment's Python, and one made with no `--python` takes the newest Python uv finds |
| The service's log, and the nightly job's | `~/Library/Logs/openferment/server.log`, `~/Library/Logs/openferment/nightly.log` |
| A backup | the nightly job's first step, in the place the alpha 2.2 prompt's §3 names: the keg's `pg_dump` (`backup_database` in `scripts/host/lib.sh`; Homebrew keeps `pg_dump` off the jobs' PATH) dumps the database `openferment` at 03:00 into `~/openferment-backups/openferment-<date>.dump`, in PostgreSQL's custom format, the folder and its files yours alone, and the newest seven are kept; `scripts/host/nightly.sh` makes one by hand. To read one back, into a database of its own: `bin="$(brew --prefix postgresql@18)/bin"; "$bin/createdb" -h 127.0.0.1 openferment_restored && "$bin/pg_restore" -h 127.0.0.1 -d openferment_restored ~/openferment-backups/openferment-<date>.dump`. The first night after the owner's first install runs the step on macOS for the first time (PROGRESS.md, Known debts) |
| The tags alpha 1.0 and alpha 2.1 | once, from any clone: `git fetch origin && git push origin d19224ff0b6eb809b21492d1b7a2e8fd895a0f44:refs/tags/alpha-1.0 fa1b7448a5b5e5a2b943b3fc9546f8a420a8ef10:refs/tags/alpha-2.1`, which runs the same in a clone that holds the tags already (PROGRESS.md, Blockers) |

## What is not covered

- `pnpm db:up` (compose.yaml, Docker's `pgvector/pgvector:pg17`) has never run in this build; CI
  runs the same image as a service container. On the Mini, Homebrew's PostgreSQL is the database.
- No step here has run on macOS in this build. The first install is the test of `install.sh`'s
  PostgreSQL steps (the keg's path, the service started at power-on, pgvector); a failure there
  says what it needs in words, and its fix belongs in `scripts/host/` with a line in PROGRESS.md.
