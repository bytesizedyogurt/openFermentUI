# ADR-024 — The map shows a plant's whole industry, from public tables and quoted statements

- **Status**: accepted (the owner's message of 27 December 2026, "yes to all, execute the plan in its entirety", in answer to the
  nine decisions of `docs/INDUSTRY-MAP-PLAN.md`, section 9; the owner may reverse it)
- **Date**: 2026-12-27

## Context

ADR-023 drew each plant's supply and its markets as widely as the plant's own sentences reach. A plant says little about
either, so the map said little. The owner asked for the general picture: where a feedstock comes from, how it is grown,
stored and hauled, and which cities and industries take the products.

Governments publish that picture. Counties, statistical regions and customs offices count crops, stocks, plants, rail
movements and exports every year. These tables describe a region and name no buyer.

## Options considered

1. **Keep to the plant's own words** (ADR-023 as it stood). Exact, and nearly silent on the industry.
2. **Estimate the plant's own flows** from the region's. It would state what nobody has said.
3. **Two voices side by side**: what the plant said, and what the public record counts for the place it stands in, each with a
   mark of its own, every figure opening to its row, its page or its arithmetic.

## Decision

Option 3, under nine rules.

1. **Each figure names what it speaks of and its year.** A county's harvest is the county's, and a country's exports are the
   country's.
2. **Five marks**: a statement by the plant or its owner, the public record, worked out here, an "if", and unknown. "Public
   record" covers statistics and the quoted public words of anyone other than the owner. A sentence marked said or record has one voice,
   and a figure of another voice inside a line carries its own mark.
3. **A statistic's shape starts at its own area.** A stretch from the Midwest starts in the Midwest. The plant's own lines keep
   one width, and a statistic's stretch may be as wide as its figure.
4. **"Worked out here" is arithmetic on named inputs**, each of which opens. A row the publisher withheld is named beside the sum
   that lacks it, and the sum says "at least".
5. **An "if" holds one assumption**, written in its own sentence and drawn in its own colour. What rests on it stays an "if".
6. **How work is done is a quotation** with its source.
7. **A table arrives with its paper**: publisher, title, address, edition, terms, credit, hash, the day it was read and what was
   changed. A new edition is a run of `scripts/atlas-chain.py`.
8. **What is unknown and what disagrees is kept in view**, with what would settle it.
9. **None of it reaches a record, a scenario or a run.** `core/tests/test_no_seed.py` holds the directory to one door in the
   client and to no name in the service.

**The directory.** `src/atlas/chain/`: `sites/` holds a chain for each plant, written by hand on its sources; `tables/` and
`areas/` are cut by the script; `goods.json` and `trades.json` name what moves and the kinds of work that move it. The page
knows no crop, country or product: a made-up industry draws with no new code, and `pnpm check:state` holds it to that.

**Terms.** Public domain, CC BY and Etalab 2.0 are taken, each credited on the map and entered in `core/licences.toml`. Data
under share-alike, no-derivatives or permission-only terms stays out. A single figure may be quoted from a reserved
document, with its page.

**Reading.** A publisher's own documented data service or file address may be read where its front page refuses. An address that
refuses is left alone.

**The other plants of an industry** stand as small dots with a name and a capacity. They have no page, and the directory of
ADR-021 keeps its own rule.

**Any good, any country** (phase 5). `#/good/<id>` says who grows, sells and buys a good and draws its heaviest ways;
`#/country/<iso>` is a ledger of what a country grows, sends and brings in; `#/country/<iso>/make/<good>` sets out what a works
there would stand in for, what there is to start from, and what nobody has published, and starts a study with the question and
the place. `src/atlas/chain/world.ts` makes every one of these pages from the trade record (CEPII, BACI) and the harvest
record (FAOSTAT), and `pnpm check:state` opens every good and every country. Where the weight and the price reported for a way
disagree by more than 1.8 times the world's own change, the number stays as published, is marked "in doubt", and its page
gives the weight last year's price would imply.

**Water** (phase 6). A fourth view, `#/site/<id>/water/m05`, colours each river basin round a plant by the part of a month's
renewed water that is drawn there (WRI, Aqueduct 4.0), and twelve bars choose the month, which the address keeps. It opens on
the plant's hardest month. What a permit, a sworn balance or a company's report says of the plant's own water stands beside it.
The library's general model has a box of its own, in its own colour: its flows are read from the model's sheet as it stands and
are no figures of the chain, so none of them opens, adds up or shares a bar with a published one (ADR-022).

**As of a day** (phase 7). A case can be seen as it stood on any day, and an address carries the day (`?asof=2026-01-31`). A
document of a year or a month counts from its last day. What came later is held back and counted, a page without a date is held
back and named apart, a table goes whole, and a list keeps what had come out; a person can ask any one part for what it holds.
The map draws no later table. The ground, the process board and the general model stay as they are today, and the control says
so. The rule is `src/atlas/chain/asof.ts`, and the check builds every plant's case on five days and looks for a later source.

**A question beside a figure** (phase 7). A question is a person's words beside one figure, with the figure as it read then. It
stays in the browser until its writer moves it into a study of that plant, where it is a row of kind `questions`
(migration 0013) that the map reads back with the study's place. No run, record or module reads one. It leaves as a message
its writer copies, or as a GitHub issue filled in for them to submit; the app sends nothing, and the message leaves out the
writer's name.

**A case to take away** (phase 7). "Save this case" makes one HTML file in the page: every view with its picture, every figure
linked to its row, its quotation or its arithmetic, the tables whole with their publishers' terms, the questions raised, and
the general model's record in a section and a colour of its own. It opens from a disk with no network, calls out to nothing,
and holds the same data at its end for a program to read. On a chosen day it holds what had come out by then. The questions in
it leave out who asked (`src/atlas/chain/casefile.ts`, `picture.ts`).

**A fifth case, of another industry** (decision 8 of the plan, the owner's word of 27 December 2026). The works at Limeira makes
pectin from the peel that juice mills leave behind. It tests whether the views hold for an industry with other goods, other
measures and no engine model: the same four views, the same five marks and the same checks draw it. What it asked of the code:

- a plant may stand with no library model beside it. Its board says so in words, the way closer ends at its steps, and no
  model is asked for;
- a capacity is counted in the plant's own product, so two plants that make different things stand in rows of their own;
- a named place may be in the ink of growing land or in that of trade, so growers and mills read apart;
- a plant may have a crop of its own drawn beneath it where another plant's crop shares the ground (oranges beside sugarcane, both
  from CROPGRIDS, ADR-023);
- lanes of the world's trade may stand in a plant's own view, from the tables the pages of goods already read.

What no document says stays a question on the page: which mills send the peel, whether any of it is promised to other buyers, and
in which months the works runs.

## Consequences

- The three nearest heights of the map become Supply, Industry and Markets, each with an address, and a plant's card carries its
  chain in three lines.
- The tables age. The figure's page says its year, its edition and the day it was read.
- A reader could take a region's figure for the plant's. The marks, the headings and the figure's page each say whose it is, and
  a reading test with people who have never seen the page is part of the work's proof.

## Revisit condition

The owner declines it; a source changes its terms; a figure of the chain is asked to feed a run; an operator publishes its own
buyers or suppliers; or a share-alike source is wanted for what it alone holds.
