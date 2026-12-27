# ADR-022 — A library plant can be drawn before any project, as a cached preview

- **Status**: accepted (the owner's word of 26 December 2026 to carry out `docs/SITE-ZOOM-PLAN.md`; the owner may
  reverse it)
- **Date**: 2026-12-27

## Context

A person who zooms in on one of the four plants of the map (ADR-021) should come straight to its process, and then to
equipment, sizes and trays. The public documents carry the process. They carry no equipment list, and no verified model
of any of the four exists. The BioSTEAM library holds a general plant close to each: `corn` for Jewell, `sugarcane` for
Sarina, `cornstover` for Costa Pinto and Panipat.

Everything the engines compute is a run, and a run belongs to a project (ADR-005). The map is read before a person has a
project or has given a name.

## Options considered

1. **Make a project on the way in** and run the plant there. Looking would then leave rows behind and ask for a name.
2. **Ship the drawings with the client.** They would hold a package's numbers in the repository and go stale with a version.
3. **Build the plant on the service when first looked at, and keep the file as a cache** that belongs to no project.

## Decision

Option 3.

- **`GET /api/library/{plant}/preview`** answers the plant's sheet at the package's own values, or says that it is being
  built, for how long, and how long one may take. `GET /api/library/{plant}/preview/scales?ref=` answers one unit wider and
  closer. Both are unscoped, as the list of projects is, and both read alone.
- **It is a cache of software output.** The worker builds the plant once and writes its SFF file into
  `library-preview/` in the data directory, named by the plant, its configuration, the package, the simulator and the
  shape of the kept file. It writes no row. It takes no input. No run, scenario, record or tool reads it. Deleting the
  folder costs one build.
- **One build at a time**, in the background; a request answers at once. The map asks for the models one after another
  once it has been still for two seconds, so a model is usually ready before a person comes to it.
- **Each unit gets one of nine jobs** (`engine/sheet_jobs.py`), read from its type, its name and its streams. The client
  uses the same words for the published steps, which is how the two lanes stand in line.
- **Published and modelled stay apart on the page.** A published statement is ink with a solid edge. A modelled one is
  violet with a dashed edge, under a band that says the model describes no facility. No number, bar or axis joins the two,
  and `check:atlas` holds that (`site-apart`).
- **How well a model fits a site is openFerment's own judgement**, one sentence and one badge for each site,
  kept with the site in the directory as `model` and shown as such.
- **The one way on is a study of a person's own.** `Open as my own study` asks for a name where none is known, makes a
  private project and runs the same plant there as an ordinary run, open on the unit the person was looking at. The
  site's name and facts stay behind.
- **The layout is openFerment's arrangement.** It draws each unit at the diameter and length its record states, hatches
  what states none, and says that no plot plan of the plant is published.

**Note of 27 December 2026 (field to market, phase 6).** A drawing rule may give a unit an outline its record leaves out:
a vessel from its volume, an exchanger from its tubes and area, a pump as one of three pictures
(`engine/drawings.py`). Such a side is hatched, the drawing prints the rule in words, and `Recorded sizes alone` puts every
one of them away. The rule's metres serve the picture. No run, record or tool reads them. Where at least 40 % of a model's
units have an outline the layout stands up, seen from above and to one side; it stays openFerment's arrangement.

## Consequences

- The first look at a model after an install or an upgrade waits for a build: 34 s for `corn` with the simulator's own
  start, one to two seconds for each of the other two after it. The published lane is whole meanwhile.
- A package upgrade makes new files, and the old ones stay until the folder is cleared.
- The values a preview shows are those of the package at the pinned version. A person who needs to change one opens a study.

## A plant with no model (27 December 2026)

The fifth site makes pectin, and the BioSTEAM library holds no plant that does. Its record names no model; its board, its case page
and its saved file say in words that openFerment holds none, the way closer ends at its steps, and an address of a model there
lands on its board. A model of ethanol from cane, drawn near by, would have been a wrong drawing of this works.

## Revisit condition

The owner declines it; a verified model of one of the four sites exists; an operator publishes a plot plan; or a preview
is asked to take an input or to feed a run.
