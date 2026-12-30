# Flowsheet walkthrough

This walkthrough takes about five minutes. You trace a heat duty to its inputs, pin it, change one input, run the plant again
and compare the two runs. You also open the views around the plant and inside one unit. No model key is needed.

The service's responses are described in `docs/api/sff.md` (flowsheet, utility loops, trace, probe, influence and scales) and
`docs/api/studies.md` (pins and site data).

## Start with the proof's project

The proof creates a project, runs its plants and leaves the service running on a separate database. Your own projects do not
change.

```bash
pnpm install --frozen-lockfile && (cd core && uv sync --frozen --all-extras)
pnpm db:up                 # or a local PostgreSQL 16+ with pgvector, named in core/.env
pnpm build
pnpm prove --keep          # about four minutes; no key; prints the address and how to stop it
```

Open the address it prints and choose the project. The numbers below come from the pinned package versions in `core/uv.lock`.
Run ids will differ, because the proof includes a new bench measurement each time.

To use your own project, run `pnpm db:migrate`, start the service, create a project and press **Run the plant**:

```bash
cd core && uv run --frozen --all-extras uvicorn openferment_core.api:app --host 127.0.0.1 --port 8000
```

## Steps

1. **Check the plant and run.** The project opens on the whole plant, drawn by area. The plant name and run are at the top left.
   Blue pipes run from feedstock to product. Open an area or select **Every unit** to see single units. An orange pipe with two
   arrowheads closes a recycle. If another record is open, select the run name and choose "On the bench's reading".
2. **Trace a heat duty.** Press Ctrl+K (⌘K), type `H301` and press Enter. In the inspector, select **Heat duty**. The panel shows
   the equation and four numbered inputs: the enthalpy flows of the two streams, the outlet temperature setpoint, and the
   cooling water used, which checks the result. The same numbers appear on the flowsheet. Select a number to go to its row.
   The bar shows this duty as a share of the cooling water loop's load.
3. **Pin the duty.** Select the pin icon beside the unit name. A card shows "H301 heat duty −19.87 MW" and its run, and stays
   open as you move. The pin is
   saved to **Pins** in this project, and the first save asks for your name. **Return** restores the view and selection.
   **Close** removes the card.
4. **Open the cooling water loop.** Select **Utilities**, then **Cooling water loop**. The view shows the cooling tower, supply
   and return temperatures, and the load of each unit. Press B to go back. On the plant, the **Duty** lens marks heat added
   from steam with `+`, heat removed by cooling with `−`, and heat exchanged between two process streams with `⇄`.
5. **Open a wider view.** Press W. The plant boundary shows feeds, products, wastes and utilities. The ruler on the left is in
   metres. Select **The standard atmosphere**. With the duty pinned, the panel says "No: this run did not use weather" and shows
   the supply temperature the run used for the cooling water loop. **Earth** and **Sun and Earth** are general reference views.
6. **Add site data.** Select **Add site data** to record a site, city, watershed, weather record or region, with its source.
   Mark a site as verified or assumed. Simulations do not use these records as inputs.
7. **Open a closer view.** Select **Return to H301 heat duty**, then press D. **Contents** shows the stream leaving H301 and its
   composition, down to a molecule. **Calculation** shows the values behind the duty. The record gives H301 no dimensions, so
   **Construction** is a schematic with no length scale. For a unit drawn to scale, find `D402`, a distillation column with a
   recorded height, diameter, tray spacing and wall thickness, and press D. Dashed shapes are typical and are not in the
   record. Under **When zooming**, **Change view** moves to the next view as you zoom, and **Stay here** keeps the
   current one.
8. **Edit an input.** Return to the duty and select **Edit input**. H301 temperature opens with its baseline, unit and bounds.
   Type a word, and the field asks for a number. Enter `45`, select **Add to draft**, then **Review draft**. The review lists
   the baseline run, the changed input and the inputs that stay the same.
9. **Run and compare.** Select **Run this scenario**. When the draft is complete, select **Compare with run** followed by the
   baseline's id. H301 temperature changes from 48.0 to 45.0 °C and the duty from −19.87 to −21.18 MW. Under **Differences in
   heat and flow**, H301 rejects 1.307 MW more to the cooling water, while R303 and the chilled water package CWP each reject
   1.307 MW less. Read **Limits of this comparison** before you use the differences.
10. **Go back.** Select **Back to run** followed by the baseline's id. The trace, view and selection return as they were.

If the service stops answering during a run, the draft checks whether the run was saved and opens it if it was. This also works
after you reload the page. **Run it again** appears when no saved run is found. The draft values and the baseline do not change.

## Two questions to try

- Pin H301's duty, trace its **Temperature**, and select **Did it affect this result?** on the card. The answer shows whether the
  two are connected, whether the model used the temperature, and whether two runs show an effect.
- Press P, then select `R303` and `H301`. The panel shows the path between them, the utility loops they share, and what the
  record does not establish.

## Imported flowsheets

A flowsheet imported from a file has no model, so its inputs cannot be edited. The line under the title says "Read only. You can
trace and pin values. To edit inputs, open a run." You can still use Probe and the closer views. No run is linked to the file,
so the record cannot show whether one item affected another.

## Postdoc

The **Postdoc** tab adds the selected item, the pinned result and the open trace to your question. Remove any you do not want to send. An
answer that arrives late stays with its question. Without a model key, the panel says that Postdoc is unavailable, and the rest
of the flowsheet still works.
