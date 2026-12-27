# ADR-023 — The map shows where feedstock grows and where products go, from named public sources

- **Status**: accepted (the owner's message of 27 December 2026: "add some of the stuff like where stuff is grown too and
  exported to", and then "Execute the plan in its entirety. Use your discretion in an open sense where uncertain"; the
  owner may reverse it)
- **Date**: 2026-12-27

## Context

The map holds four plants and what their public documents say of them (ADR-021). A plant stands in an economy: land that
grows its feedstock, roads and ports, and places that take its products. The owner asked for a start on that.

Three kinds of knowledge are in play, and they differ in how far they reach. A plant's own documents say a little about its
own supply and its own customers. A public dataset says how much of a crop grows in a cell of land, for the whole world, and
names no plant. A country's statistics say where the country's exports went, and name no plant either.

## Options considered

1. **Draw one picture from all three**, with flows sized by estimate. It would read well and would state what nobody said.
2. **Text alone**, on each plant's case page.
3. **Three lanes, each with its own source, ink and key**, each as wide as its source allows.

## Decision

Option 3, under seven rules.

1. **A plant's reach stands in the directory.** Each statement is one of the site's `facts`, with its words, its source and
   its date. A site's `reach` list says what the map draws for it, and names the fact.
2. **A drawn shape is as wide as the words.** A stated distance is a ring of that radius. A named place is a dot where the
   base ground names it, or where a named document puts it. A statement too general to draw is said in words. A statement
   about a time that has ended carries its years.
3. **A figure appears as its source wrote it.** The width and the strength of a plant's arc carry no quantity.
4. **The growing land is ground.** It comes from one named public dataset, CROPGRIDS 1.08 (CC BY 4.0, data year 2020), cut
   and coarsened by `scripts/atlas-land.py` into `src/atlas/land/`, with its year and its credit on the map. It belongs to
   the map alone, as coasts and rivers do.
5. **A country's trade stands apart from a plant's statements**, in a lane of its own, dotted, with its own key and year.
   The United States' fuel ethanol exports by destination come from the Energy Information Administration.
6. **None of it reaches a record, a scenario or a run.** `core/tests/test_no_seed.py` holds the files to one door in the
   client and to no name in the service.
7. **A file arrives with its paper**: source, edition, address, licence, credit, what was changed, the hash of the file it
   was cut from, and the day it was read.

**The licence.** CROPGRIDS asks for credit, and `core/licences.toml` lists permissive families alone, so this was the
owner's to allow. It was put to the owner on 27 December 2026, and the answer handed uncertain choices to the builder. The
plan's own recommendation was then followed. The land stands in files of its own: `src/atlas/land/`, its script, one entry
in the ledger. Taking them out leaves the rest of the map whole.

**Left out for its licence.** Brazil's exports by destination: the ministry's page names two licences that disagree. UN
Comtrade, EarthStat, SPAM and GAEZ v4, each for the reason in the plan's section 8.4.

## Consequences

- Two of the four plants name destinations for their ethanol. The other two say that their documents name none.
- The shaded land says how much of a crop was harvested in a cell in 2020. It says nothing of who bought it, and the key
  tells the reader so.
- A new edition of a source is a run of its script and a new `about`, by hand.

## Revisit condition

The owner declines it or the licence; a source changes its terms; a statement of reach, the land or a trade figure is asked
to feed a run; or Comex Stat's licence becomes clear.

## Note, 27 December 2026: the industry beside the plant

ADR-024 adds the public record of the region a plant stands in. Rule 3 above goes on holding for a plant's own lines: one
width, no quantity. A statistic's stretch may be as wide as its figure, since it starts at the area the statistic counts.
Rule 5's lane for a country's trade gives way to the Markets view wherever a plant has a chain.

## Note, 27 December 2026: oranges

The fifth site (ADR-021) takes in orange peel and stands on ground whose finer map was drawn for cane. CROPGRIDS holds oranges as a
crop of its own, so its cropped area joins the land under rule 4, cut and classed as the others are
(`src/atlas/land/world-oranges.json`, `region-b-oranges.json`), and a plant may name the crop that lies beneath it.
