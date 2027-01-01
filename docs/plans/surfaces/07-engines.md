# Engines and specifications

A person sees which engines this service can run, what each one models, and whether it passed its conformance checks here. They decide whether to rely on an engine, or read the specification before they write one.

## What a person sees

The Directory card **Engines** opens `/engines`. Its page has the title “Engines” and two tabs, **Engines** and **Specifications**. Both tabs work with no project open.

**Engines** (`/engines`). One card for each installed engine, in the order the service lists them.

| Part of the card | Words | Reads (`EngineInfo`) |
| --- | --- | --- |
| Title | the engine’s name; at the right “Open Proforma”, “Open fermOS” or “Open pureOS” | `name`, `toolOf(name)` |
| Versions | each package with its version, joined with “ · ” | `version` |
| Worker | the worker’s module, then “running”, “starts at the first request”, “starting” or “failed to start”. With no worker: “Computes in the service’s process” | `worker`, `workerStatus` |
| What it models | “10 models”, folded; opened, one line for each title. With none listed, the words of `thingsAre` | `things`, `thingsAre` |
| Conformance | one of the verdicts below; the eight checks folded under it | `conformance`, `conformanceCurrent` |
| To run the checks | “In the folder core, run:”, then `uv run ` and the command in the number font, its note after it, and **Copy command** | `checkCommand`, `checkNote` |

The verdicts:

- “Never checked here”
- “All 8 checks passed”, or “2 of 8 checks failed” in the error colour, then the time (`stamp(at)`), “by” and the person. The numbers are `checks.length` and the count of failed rows.
- For a verdict at another version (`conformanceCurrent === false`), a second line: “Checked at version”, `conformance.version`, “The installed version is unchecked.”

An opened check reads its number, its name, “Passed” or “Failed”, and the sentence the check wrote (`said`). Failed checks come first. An engine the service could not load, or set aside, shows its name, “This engine cannot be used.” and `error` alone.
Such an engine has an `error`, and its `checkCommand` and `checkNote` are both null. A loaded engine with an `error`
has the whole card, with the `error` words under its title.

Loading: “Loading the engines. A worker that is starting takes longer.” Failed: “The engines did not load.” with the service’s words. Empty: “No engines installed yet.”

**Specifications** (`/engines/specifications`). Two documents to choose from at the top: **Engine contract** (`/engines/specifications/engine-contract`, `docs/api/engines.md`) and **File format (SFF)** (`/engines/specifications/file-format`, `docs/api/sff.md`). The first opens by default. At the left, 240 px wide, a contents list of the document’s headings stays in view. At the right, the text, at most 760 px wide. Each heading has the button “Copy link to” and its words; the toast reads “Link copied.” Above the text: “This text comes with this copy of the application.” Loading: “Loading the specification.” Failed: “The specification did not load. Reload the page.”

## Cards

### E-1 Serve the command that checks each engine

- **After:** nothing
- **Files:** `core/openferment_core/models.py`, `core/openferment_core/ready.py`, `core/openferment_core/api.py`, `core/tests/test_engines.py`; generated: `docs/api/openapi.json`, `src/api/types.gen.ts`

**Steps.**

1. Add to `EngineInfo`: `conformanceCurrent: bool | None = None` (whether the verdict was made at the installed version; None with no verdict), `checkCommand: str | None = None` and `checkNote: str | None = None`.
2. In `ready.py`, split `conform_command(name)` into `conform_parts(name) -> tuple[str, str | None]`, the command and its note, and let `conform_command` join them with “, ”. Its text stays the same: `pnpm ready` prints it and two tests compare it.
3. In `engines_list` (`api.py`), fill the three fields for each engine that loaded, one with an `error` among them. Current is `conformance.version == contract.version_string(engine)`. Where `conform.unrested(engine)` returns words, the command stays None and the note is those words. Import `ready` in `api.py`: the package map lets `engine/` import only its own row (`core/tests/test_boundaries.py`), so `registry.info` cannot call it.
4. Run `pnpm gen:api`.

**Done when.** In `test_engines.py`: the sample engine has `checkCommand` ending in `conform sample` and `conformanceCurrent` None; after `conform.keep(...)` it is True; with a kept verdict whose `version` is another string it is False; `broken` has no command; kinetics has `--inputs <file>` and a note; train has `--project <id>` and a note. `pnpm test:core` passes.

### E-2 Draw a specification’s Markdown in full

- **After:** nothing
- **Files:** `src/components/Markdown.tsx`, `scripts/check-state.ts`

**Steps.**

1. Draw fenced code as `<pre className="my-3 overflow-x-auto rounded-input bg-surface-0 p-3 font-num text-table-dense">`, with the fence’s own indent removed. A fence inside a list item stays in that item.
2. Join a list item’s indented lines to the item, and nest an indented list under its item. Split table rows at `/(?<!\\)\|/` and write `\|` as `|`. Draw `[words](https://…)` as a link in a new tab; other addresses stay as text.
3. Export `headingsOf(md)`, which returns `{ depth, text, slug }` for every `##` and `###` outside a fence. The slug is the text in lower case, punctuation removed, spaces as hyphens; a repeated slug gets `-1`, `-2`.
4. Give `Markdown` an optional `heading?: (h) => ReactNode`. With it, `##` and `###` are real `h2` and `h3` elements with `id={slug}` and the returned control at the right. Without it, lessons and protocols draw as they do now.

**Done when.** New checks in `check-state.ts` read both files of `docs/api`: every slug in a document is unique, and `renderToStaticMarkup` of each document holds one `<pre` for each fenced block and no “```”. A lesson’s text with a list, a table and a heading gives the same markup as before the change. `pnpm typecheck` passes.

### E-3 Draw the installed engines

- **After:** E-1
- **Files:** `src/screens/Engines.tsx` (new), `src/lib/useRead.ts` (new), `src/screens/Settings.tsx`, `scripts/check-state.ts`; generated: `COMPONENTS.md`

**Steps.**

1. Move `useRead` from `Settings.tsx` to `src/lib/useRead.ts`, with its comment, and import it back.
2. In `Engines.tsx`, `InstalledEngines` reads `listEngines` (`src/lib/studies.ts`) with `useRead` and draws the three states with `StateBlock`. Export `EngineCard({ engine })`, drawn in a `Card` with the words above.
3. Use `toolOf` from `src/components/JobsTray.tsx` for the tool, and find its address with `TOOLS.find((t) => t.label === …)`. Draw no link where no tool has that name. Use `plural`, and `stamp` from `src/lib/proforma.ts` for the time.
4. Fold with `<details>` and `<summary>`, as `Settings.tsx` does. Copy with `navigator.clipboard?.writeText`, and show the command in the toast when the browser refuses, as `src/workspace/Inspector.tsx` does.
5. Run `pnpm gen:components`.

**Done when.** `check-state.ts` renders `EngineCard` for six made-up engines and finds: “Never checked here” with a command; “All 8 checks passed”; “2 of 8 checks failed” with the two failed rows first; the second line for another version; “This engine cannot be used.” with no verdict; and for a loaded engine with an `error`, its command and the error words. `pnpm typecheck` passes and Settings, About looks the same.

### E-4 Draw the specifications beside the engines

- **After:** E-2, E-3
- **Files:** `src/lib/specs.ts` (new), `src/screens/Specifications.tsx` (new), `src/screens/Engines.tsx`, `src/data/tabs.ts`; generated: `COMPONENTS.md`

**Steps.**

1. `specs.ts` starts with `/// <reference types="vite/client" />` and lists the two documents: slug, name and `load: () => import('../../docs/api/engines.md?raw')`. The build puts each text in its own file, read when it is opened. Keep `?raw` out of `nav.ts` and `tabs.ts`, which Node scripts import.
2. `Specifications({ doc })` loads the text, drops its `#` line, and draws the contents from `headingsOf` beside `<Markdown md heading />`. An unknown `doc` draws the first document.
3. A heading’s address is `/engines/specifications/<doc>?section=<slug>`. Scroll to it in an effect once the text is drawn, with `scrollIntoView({ block: 'start' })`, as `src/screens/PaperReader.tsx` does for its `?section=`. An unknown section stays at the top. The button beside a heading copies the full address, made as `src/workspace/Inspector.tsx` makes its link.
4. Add `ENGINE_TABS` to `tabs.ts`: Engines `/engines`, Specifications `/engines/specifications`. The default export of `Engines.tsx` draws `PageHeader`, `<OwnerTabs tabs={ENGINE_TABS} />` and the tab of the path’s second part, the way `FermOS.tsx` does. Root test ids: `engines` and `specifications`.

**Done when.** `pnpm typecheck` passes, and `pnpm build` writes the two documents as files of their own in `dist/assets`.

### E-5 Open Engines from the Directory

- **After:** E-4, D-3
- **Files:** `src/App.tsx`, `src/data/nav.ts`, `scripts/smoke.ts`; generated: `docs/SURFACES.md`

**Steps.**

1. In `App.tsx`, add `case 'engines': return <Engines />;`. Add `engines` to the `page` widths in `widthOf`, and to the list beside `<NoProject />` with its comment. The list under it, for screens that read nothing, stays as it is.
2. Add to `TOOLS`, third in column 1: label “Engines”, to `/engines`, does “Installed engines and their checks”, aliases `['simulator', 'biosteam', 'conformance', 'plugin', 'worker']`, icon `Cpu`. Add to `VIEWS`: label “Specifications”, to `/engines/specifications`, in `/engines`, does “The engine contract and the file format”, aliases `['standards', 'sff', 'file format', 'contract', 'documentation', 'api']`.
3. Delete Standards and Installed engines from `HELD`. Add `'/planned/engines': '/engines'` and `'/planned/standards': '/engines/specifications'` to `REDIRECTS`.
4. Add `'/engines': 'engines'` and `'/engines/specifications': 'specifications'` to `DRAWS`. Run `pnpm gen:surfaces`.

**Done when.** `pnpm check:state` and `pnpm build && pnpm smoke` pass. In a browser: each engine of `GET /api/engines` has a card, with a project open and with none; `/planned/standards` opens the contract; a copied heading link opened in a new tab shows that heading at the top of the text.

## Later

- **Test files for an engine’s author.** The checks run from this repository today. Published files need an owner and a licence.
- **Start the checks from the page.** The command creates and drops a database, so a button needs the owner’s agreement.
- **Postdoc’s tools.** `docs/TOOLS.md` lists them, and `GET /api/tools` leaves out which ones write.
