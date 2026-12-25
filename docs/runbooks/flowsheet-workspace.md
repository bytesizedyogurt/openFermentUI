# The flowsheet workspace: a walkthrough

Ten minutes on a project with one run of a plant. Every step works with no model key; step 9 asks
Postdoc, and with no key it says so and leaves the rest working. Decisions: ADR-019. What the
service answers: `docs/api/sff.md` (the sheet, the trace, the probe) and `docs/api/studies.md` (pins).

## Start it

```bash
pnpm install --frozen-lockfile && (cd core && uv sync --frozen --all-extras)
pnpm db:up          # or a local PostgreSQL named in core/.env
pnpm db:migrate     # 0011 adds the pins
pnpm build
cd core && uv run --frozen --all-extras uvicorn openferment_core.api:app --host 127.0.0.1 --port 8000
```

Open `http://127.0.0.1:8000`, make a project, and choose **Run a plant**. A run keeps a flowsheet
record, and the project then opens on it.

## Walk it

1. **Read the plant.** The project opens on the whole plant, grouped by area. Blue is the way from
   feedstock to product and orange closes a recycle. "Show every unit" draws all of them.
2. **Find a unit.** Press ⌘K (Ctrl+K), type its tag, Enter. Its area opens with the unit selected.
   F fits the drawing, B goes back to the view before, Esc backs out one step at a time.
3. **Read its streams.** S opens the stream table. A row selects the stream on the drawing, and the
   selection survives closing the table and reloading the page.
4. **Trace a value.** Select a value in the inspector. Numbered callouts on the drawing match the
   numbered rows beside it, and the trace says where the record's evidence ends.
5. **Probe a relation.** P, then two things. A dashed violet line joins them, and the panel says how
   the streams connect them, or that the record shows no connection. Either end can be changed.
6. **Look another way.** Keys 1 to 6 change the lens: process, temperature, flow, duty, cost and
   evidence. The drawing keeps its place.
7. **Try a change.** New scenario lists the plant's inputs; a value in the inspector offers the same.
   The change waits in a draft, marked violet, until **Run this scenario**. The run on the sheet stays as it is.
8. **Compare.** The finished run offers the comparison: what was set, what moved and by how much, one
   drawing for both runs. Step through the differences, or pin the comparison with a question.
9. **Ask Postdoc.** The question carries what is selected, the open trace and the open probe. The
   answer cites the record's values, and each one leads back to its place on the sheet.
10. **Come back to it.** A pin keeps its question, its places and its view, and opens on the record it
    was made on, whichever runs came later.

## Records with no model

A file imported from elsewhere draws, reads, traces and probes. The status bar says "Read only: no
model behind it", and the inspector says why its values cannot be varied and run.
