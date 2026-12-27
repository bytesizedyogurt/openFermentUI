# ADR-021 — The map is the first screen, with a directory of four reference sites

- **Status**: accepted (the owner's brief of 26 December 2026; the owner may reverse it)
- **Date**: 2026-12-26

## Context

The application opened on a list of projects and a field for a person's name. Somebody who had just
installed it met two questions before anything to look at, and nothing on the page said where in the
world a study belongs. The owner's brief asks for a map as the first screen: four real ethanol plants on
it, each with what its public documents say, open to anyone at once, and a study that starts from one of
them or from a point a person chooses.

The repository holds software alone (execution prompt, §1 item 7; ADR-010), and `test_no_seed.py` holds
it to that. What public documents say of a named plant is content. The owner authorized it on
26 December 2026, for this directory alone.

## Options considered

1. **Keep the list of projects first** and put the map behind it. The first questions stay, and the map
   is found by those who already have a project.
2. **Ship the four sites as rows of a first project.** They would then stand where a person's own
   records stand, could be edited, and could reach a run.
3. **Read the sites from a service on the web.** A first screen would need the network, and what it said
   would change under a study.
4. **A directory shipped with the client**, read by the map alone, with the projects one press away.

## Decision

Option 4.

- **The map is the bare address.** `#/`, `#/site/<id>`, `#/case/<id>` and `#/compare/<a>/<b>` belong to
  no project and ask for no name. The projects stand at `#/projects`. A project a browser had open last
  is offered by name as Resume, and changes nothing about what an address shows.
- **A project's map is over its sheet.** `#/p/<project>/map` shows the project's own place and what a
  person kept round it. The sheet stays mounted beneath, out of sight and out of reach, so the way back
  gives the same drawing, camera, selection and held result.
- **The directory is one file**, `src/atlas/sites/sites.json`: four sites, `jewell`, `costa-pinto`,
  `panipat` and `sarina`. Each statement keeps the document it was read in, where in the document, its
  words, its date or that none is stated, and how far it was checked. Where two documents differ, each side
  opens its words and its place in the document, or the page says which of them it lacks. The directory carries
  an edition, the day it was made, with `.2` and on for another of the same day.
- **It stays apart from seeds.** The file belongs to the client and is read there alone. No module of the
  service imports it or names a site. No screen writes one in its code. Its figures have no shape a run,
  a scenario or a record could take, and the client changes none of it. `test_no_seed.py` holds each of
  these, and every earlier test there stands as it stood.
- **The map's lines are carried too**: coasts, borders, roads, water and towns from Natural Earth, in the
  public domain, drawn in the browser. No tile, key or address outside the service is asked for.
- **A name is asked where something is signed.** Reading, searching, drafting and typing need none. An
  action the service signs asks in one small dialog, then goes on with what was typed. Cancel leaves
  everything as it stood. The service goes on refusing a row that names nobody (ADR-006).
- **What a study keeps.** A study is a private project and one record of its site (ADR-020's context
  records), marked assumed: a name, a point, and the document the point was read in. One started from a
  reference site also keeps `reference: {site, edition}`. The record is a copy, so a later directory
  leaves it as it was, and the page says when a newer edition stands. One placed at a point of the map
  names the person as its source. Nothing near a point is joined to it. The service keeps the two words
  of a reference and looks neither up.
- **No facility model comes with a site.** None has been verified. An example plant is offered by its own
  name, with the sentence that it belongs to no facility.
- **`GET /api/places`** answers where the studies of every project stand, for the map outside a project.
  It is unscoped, as the list of projects is (ADR-005).

## Consequences

- The first screen paints from what ships with the application, before the service answers and also with
  the service away.
- A fifth site, or a figure of these four
  used as an input, needs the owner's word first.
- A quoted document changes or goes. The directory says when each was read, and a new reading is a new
  edition.
- The application carries about 650 kB of map lines, read a part at a time as a person comes closer.

## A fifth site (27 December 2026)

The owner asked for a fifth case from another industry (`docs/INDUSTRY-MAP-PLAN.md` §9, decision 8, answered "yes to all"): the
CP Kelco works at Limeira, which makes pectin from orange peel. The directory holds five sites from edition `2026-12-27.4`, under
the same rules: each fact with its source and its words, the map alone reads it, and none of it reaches a record or a run. Its
point is one the national register of water permits gives for the company at Limeira, and the page says that how exact it is stays
unknown. The library has no plant that makes pectin, so no model stands beside it (ADR-022).

## Revisit condition

The owner declines it or asks for a fifth site; a site's own operator asks for a change; a verified model
of one of the four exists; a study's place is asked to feed a run; or accounts (ADR-005) decide who sees
which study's place.

## Note, 27 December 2026: closer than the map

Zooming in on a plant now opens its published process, one step of it, and a general library model beside it
(`docs/SITE-ZOOM-PLAN.md`; the model's side is ADR-022). The rules above stand:

- `#/site/<id>/board`, `/step/<step>`, `/model` and `/model/unit/<unit>` join the map's addresses, with
  `#/compare/<a>/<b>/boards`. None asks for a name or a project.
- Each step of a pathway carries `does`, one of nine jobs, and `asks`, the open questions it bears on. `model` names the library
  plant that stands beside the site and how near it comes. All three are openFerment's own marks on what the directory
  already says, read by the client alone. No fact was added. The edition is `2026-12-27`.
- A request for a model carries the library's own name for its plant, and nothing the documents say of a site. A study opened
  from a model carries the same name and the title a person gives it.

## Note, 27 December 2026: the way down, played

`#/site/<id>/tour` joins the addresses (`docs/FIELD-TO-MARKET-PLAN.md`, 6.8). It plays the map and the closer views in turn,
gives way to the address of each stop, and starts when a person asks. Its lines are made from what the directory and the
model's record hold, and no line is written for one plant. In `#/compare/<a>/<b>/boards` a job opens at both plants at once,
and each side keeps its own documents.

## Note, 27 December 2026: where things come from and go

The directory's edition is `2026-12-27.3`. It adds statements with their sources, and a `reach` list for each site whose
entries name those statements. ADR-023 holds the rules for them. A statement about a company stands as the company's.

## Note, 27 December 2026: supply, industry and markets

`#/site/<id>/supply`, `/industry` and `/markets[/<product>]` join the addresses, and `?figure=<key>` opens a figure's page over any
of them (ADR-024). The other plants of an industry stand on the map as small dots with a name and a capacity from a public
list. They have no page, no address and no case, so the directory keeps its four.
