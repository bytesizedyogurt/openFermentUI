# The flowsheet workspace: a five-minute walkthrough

One path through four things: the drawing a project opens on, a result traced and pinned, an alternative run and compared,
and the view taken outward to the site and inward to a molecule. Every step works with no model key. Decisions: ADR-019 and
ADR-020. What the service answers: `docs/api/sff.md` (the sheet, its loops, the trace, the probe, the influence, the scales)
and `docs/api/studies.md` (pins and context records).

## Start it on the proof's records

The proof makes a project of its own, runs its plants and leaves the service up. The numbers below come out the same on another
machine with the same pins. A run is named by what went into it, and the one below holds a reading taken during the proof, so
its short id is new each time.

```bash
pnpm install --frozen-lockfile && (cd core && uv sync --frozen --all-extras)
pnpm db:up                 # or a local PostgreSQL 16+ with pgvector, named in core/.env
pnpm build
pnpm prove --keep          # some four minutes, no key, no network; prints the address and how to stop it
```

Open the address it prints and choose the project. It works on a database of its own, and your own projects stay as they are.

To walk your own project instead: `pnpm db:migrate` (0011 adds pins, 0012 context records, 0013 questions raised on the map), start the service, make a
project, and choose **Run a plant**.

```bash
cd core && uv run --frozen --all-extras uvicorn openferment_core.api:app --host 127.0.0.1 --port 8000
```

## Walk it

1. **Which plant, which run, where does it go.** The project opens on the whole plant by area, with the plant's name and the
   run's under it. Blue runs from feedstock to product. Inside an area, and with **Every unit** drawn, an orange pipe with two
   arrowheads closes a recycle. If another record is open, choose "On the bench's reading" from the run's name at the top left.
2. **Find a cooler and ask why.** Ctrl+K (⌘K), type `H301`, Enter. Select **Heat duty**. Four numbered callouts on the drawing
   match four rows beside it: the two streams' enthalpies, the outlet temperature it was told to hold, and the cooling water it
   used. Point at a number on the drawing and its row lights; select it and the keyboard goes to that row; point at a row and
   its number lights. The bar says how much of the cooling water loop's load this one duty is.
3. **See the loop.** **Utilities**, then **Cooling water loop**: the tower, its supply and return, and each user with its load.
   The Temperature lens colours the two sides. B goes back. On the plant, the **Duty** lens tells the same heat by the way it
   goes: `+` taken from steam, `−` given to cooling, `⇄` passed between two process streams.
4. **Pin the duty.** With the trace open, press the pin beside its name. The card reads "H301 heat duty −19.87 MW" with its run,
   and stays wherever you go. Select anything else and the card offers the question between the two; **Return** brings back
   the view, the lens and the selection. **Keep** puts it under Pins with the project, for another day or another window, and
   it opens where it was read: kept on the loop, on the loop.
5. **Look outward.** W, or the outward arrows by the zoom. The ruler at the left is in metres, a factor of ten a mark; 1-2-5
   adds the parts between. Go to **The standard atmosphere**: "No: this run read no weather", with the cooling water temperature
   the run was given and the last step that could be verified. Go on to **Earth** and **Sun and Earth**, marked as general
   reference.
6. **Add what stands round the plant.** The button of that name takes a city, a watershed, a climate record or a site, each with the
   source you name. A climate record in °C is drawn on one axis with the temperatures the run was given. A site is marked
   verified or assumed, and an assumed one says so wherever it is used.
7. **Look inward.** **Return to H301 heat duty**, then D (closer). **Contents** goes to H301's stream, a constituent and a molecule;
   **Calculation** to the working. H301's record holds its duty, its material and two shells, and no size, so its
   **Construction** is a schematic and says so. `D402`, a distillation column, has its diameter, height, trays and wall on
   record: closer there is drawn to scale, down to the wall in millimetres. The holes of a tray follow a typical pattern, and
   a typical structure is hatched and labelled as one. **Auto** changes the
   view as you zoom, and **Held** magnifies the one in front of you.
8. **Try a change.** Back on the duty's trace, **Try a change** offers the input it rests on. Type a word: the field refuses it.
   Type `45` for the outlet temperature, add it, then **Review the draft**. The baseline, the one changed input and
   everything that stays fixed are listed before anything runs.
9. **Run it once and compare.** **Run this scenario**, then **Compare**. The drawing carries the input that changed (48 to 45 °C)
   and the duty you came from (−19.87 to −21.18 MW). A closed area names the largest change inside it, and **Where heat and
   flow moved** steps through them, the largest first: H301 gives 1.307 MW more, R303 and the chilled water plant 1.307 MW
   less each. The panel gives each difference with its share, and says what limits the comparison. If the run's answer is lost
   on the way, the draft asks the service what became of it and finds its run by itself, after a reload too. Your values and
   the first run stay as they are meanwhile, and **Run it again** is offered where the project keeps no run of the draft.
10. **One press back.** **Back to run** (with the first run's id) returns to the same trace, the same view and the same numbers.

Two questions worth asking:

- Pin H301's duty, open its **temperature**, and press **Did it matter to this run?** on the card: an input the run used,
  verified in the file, and an effect two runs show once step 9 has run the alternative.
- Probe (P), then `R303` and `H301`: what connects them, the last step the record verifies, and the link it lacks.

## Records with no model

A file imported from elsewhere draws, reads, traces, probes and looks closer. The line under its title says "Read only: trace
and pin it here. To change it, open a run.", and **New scenario** gives the reason its values cannot be varied. Whether one
thing affected another then reads as unknown, since no run stands behind the file.

## Postdoc

**Ask** carries what is selected, the pinned result and the open trace as labels you can take off before sending. A late answer
stays with the question it was asked about. With no key the panel says so and everything above still works.
