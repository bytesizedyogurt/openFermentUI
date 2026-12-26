# ADR-020 — One continuous view: utility loops, the influence ladder, and scales

- **Status**: accepted (the owner's holiday brief of December 2026; the owner may reverse it)
- **Date**: 2026-12-25

## Context

The flowsheet workspace (ADR-019) opens a project on its plant. The owner's second brief asks for one
experience on it: click a cooler's duty and see which inputs explain it, hold that result while looking
outward at the site and inward at a stream's property, ask whether either mattered to the run, change an
input, compare on the same drawing, and return to the first result in one action. Three things were
missing: a drawing of a utility service, which the record writes as duties with no pipes; an answer to
"did this affect my run?" that keeps a connection, a used input and a shown effect apart; and a way to
look at the plant at other sizes that says whose record each view comes from.

## Options considered

1. **Zoom the schematic.** A magnified symbol tells nothing new, and the brief says so.
2. **Fill the missing scales with general knowledge**: pipe schedules, site layouts, molecular pictures.
   Every one would read as the project's own record.
3. **A ladder of views the service builds from what is recorded**, with context a person keeps and
   general references told apart from both, and gaps said in words.

## Decision

Option 3.

- **Loops.** `engine/sheet_loops.py` reads each heating or cooling agent as a loop: its supplier, its
  users with their recorded duties, and, where the record's own streams give the agent's enthalpy rise,
  the flow each user's duty implies. A loop has refs (`loop:<agent>`, `loop:<agent>:load`, …) and is
  traced, probed and pinned like anything else. The drawing says that the file holds no pipes for it.
- **Influence.** `GET /api/flowsheets/{id}/influence` answers for any two refs with three steps, always
  in this order: a physical connection, an input the executed model used, an effect shown by runs that
  differ in that input alone. It names the last step the record establishes and the link that is
  missing. An effect is shown by two runs that were both solved again: a run read as its package built
  it differs from any solved run by the solving alone, so such a pair is listed and settles nothing.
  "Excluded" needs the record to establish it: a complete parameter list with no such input and the
  fixed value that stands in its place, or runs that change the input and give the value back the same
  to one part in a million million. Code computes the verdict.
- **Scales.** `GET /api/flowsheets/{id}/scales` gives a ladder of stops on four paths (site,
  construction, contents, calculation), each with its length where one is recorded, its source and its
  standing: this project's record, a context record a person keeps, a general reference, or a typical
  structure. Stops the record cannot support are listed with the reason. The browser draws each in
  metres on a logarithmic ruler, and says "schematic" where no length exists.
- **Context records.** A project keeps records of its site and surroundings (`openferment.contexts`,
  migration 0012) with their source, date, extent and readings, each marked verified or assumed by a
  person. They never enter a run, and no model writes one.
- **General references** live in one file (`engine/scale_references.json`, read by `scale_references.py`) with a source, an address and
  the date read for every number. They are definitions and standards, and count as software in the
  sense of the execution prompt's §1 item 7, as unit factors do.
- **Left open.** Two parts of the design have no service side yet: an answer that carries a proposed
  change for the open run's inputs, and an influence tool Postdoc can call. The browser shows a proposal
  when an answer carries one, and today none does; the influence ladder works on the sheet with Postdoc
  offline, since code computes it (`docs/PROGRESS.md`, Known debts).

## Notes after the review of PR #19

- **One run a value, and one kind of run.** The ladder first listed every pair, so a run read as built
  could stand beside runs solved again and blur a clean pair. A value of the input now has one run, and a
  pair of runs solved alike is the evidence wherever the project holds one.
- **A total that holds while its parts move is an answer.** On the corn stover plant H301's temperature
  moves its duty and the chilled water package's by the same amount in opposite directions, and the
  cooling water load comes back the same. The step reads `no` for the load and names the parts.
- **Heat that passes through a second loop.** A supplier that gives all of its loop's heat to another ties
  the units of the first to the second, in the trace, the probe and the ladder.
- **What crosses the fence.** BioSTEAM's water centre writes one water as leaving and as entering. The
  fence sets it inside when the file's own flows single out which feeds it is, and says so.

## Notes after the flowsheet repairs

The repairs of December 2026 (`docs/PROGRESS.md`, Resume) settled five rules this decision had left to the code.

- **A zoom lands where it was asked for.** A look wider or closer asks the service, and the person goes on
  working meanwhile. Each ask takes a turn (`scale/store.ts`), and whatever a person chooses next, a unit, a
  run, a loop, a press of Escape or the Cancel beside the wait, ends that turn. An answer whose turn is over
  opens nothing. While an ask is out, the screen names what it is for.
- **An impossible design value is refused before a solve.** A run's inputs are checked by the unit each one
  is stated in and the range in which its formula has a meaning (`workers/design_inputs.py`), at every door
  a run enters by. A column's plate spacing is in millimetres and greater than zero. Ranges that BioSTEAM's
  own words call usual are shown as advice and refuse nothing.
- **A loop is drawn once for both runs.** A comparison seats every unit that either run puts on the loop, in
  one order, so a swap moves figures and no equipment. A total that holds is shown with the parts that moved.
- **A lost reply is a question for the record.** The service keeps a run under the scenario that asked for it,
  so a browser that lost the answer asks what became of it (`GET /api/studies/scenarios/{id}/run-state`) and
  joins the draft to the run it finds. A second solve is offered only where the project holds none.
- **A stream supplied by a unit names it.** Where a loop's supplier feeds a stream the file draws from outside
  the plant, `suppliedBy` carries the supplier. Where a stream's volume speaks for another phase than the one
  written, `density` says so and the record's phase stands.

## Consequences

- A share of a loop's load is now the record's to give, so the share bar ADR-019 left out stands under a
  cooler's duty.
- A unit with no recorded sizes has a short ladder. No pipe in these records states a diameter, so no
  pipe is drawn to scale.
- A demonstration costs a run. The answer names the run that would settle a question.
- No dependency is added.

## Revisit condition

The owner declines it; a record begins to state pipes, a plot plan or a site; a second reader needs
context records to feed a run, which takes a decision of its own; or the typical structures grow past a
handful and want a store.
