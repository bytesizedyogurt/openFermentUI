# openFerment on a Mac

`Start openFerment.command` starts the whole application on one Mac: the database, the service and the app. The README's first
section has the short instructions. This page says what the start does, what it keeps, and what to do when it stops.

## What a start does

In this order: it looks for Docker, gets the tools and packages that are missing, builds the app, starts the database, brings
both schemas up to date, starts the service, reads the projects through it, and opens the browser. It says "ready" only when
that last read has answered. A step with nothing to do is passed over.

| Kept | Where |
|---|---|
| Your projects | the Docker volume `openferment-preview-db` |
| Node, uv, pnpm, Python and a small C compiler, where the Mac has none that fit | `~/Library/Application Support/openFerment Preview` |
| What was downloaded for them, the port, the chosen database and the last ten logs | the same folder: `cache`, `settings`, `logs` |
| The app's packages and its build | the folder you extracted |

Every download is held to a hash written in `scripts/preview/start.sh`. The start asks for no password, changes no shell
profile, and only reads `core/.env`. It ends the service it started, and the database's container when it started that. It
deletes no volume.

## When it stops

| It says | Do this |
|---|---|
| Docker Desktop is needed | Install it from the link it names, open it once, start openFerment again |
| Docker Desktop has not come up | Look at Docker's window, which may be asking something, then start again |
| Port 8000 is in use | Close the program it names, or start with `--port 8001`. The browser keeps unsent drafts and your name by address, so keep one port |
| Another version is running | Answer y to stop it, or run the line it gives |
| This Docker holds openFerment databases from before | Type the name of the one to open, or `n` for an empty one. The choice is saved; `--database NAME` changes it |
| The storage that held your projects is missing | Docker was reset or changed. Go back to the earlier Docker, or start with `--new-database` |
| The projects were last opened by a newer version | Start the newer version. Nothing was changed |
| "Apple could not verify…" on opening the file in Finder | macOS says this of any script from a browser. Use the Terminal line in the README |

A start that was interrupted can be started again; what had arrived is used.

## A database of your own

When `core/.env` or the environment names `OPENFERMENT_DATABASE_URL`, that database is used exactly as named, Docker or
otherwise. If it is the database from this folder's `compose.yaml` and Docker Desktop is closed, the launcher opens Docker
Desktop and starts the database. If any other database is unavailable, the launcher stops and tells you which one. It never
uses the always-on host's database, `openferment`.

## Checked where

`core/tests/test_preview.py` runs the launcher against real databases, with stand-ins for the downloads.
`.github/workflows/mac-preview.yml` runs it on GitHub's Apple Silicon Mac from an extracted copy with no `.git`: the real
downloads, the build, a plant, a stop and a restart. That Mac has no Docker, so its database is Homebrew's PostgreSQL, and
Docker Desktop itself is checked by hand.
