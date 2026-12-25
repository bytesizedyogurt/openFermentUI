# ADR-019 — The project opens on its flowsheet

- **Status**: accepted (the owner's design brief of December 2026; the owner may reverse it)
- **Date**: 2026-12-25

## Context

A project opened on a page of conversations, and its plant was a run's appendix: a graph of boxes at
the foot of a report. The owner's design brief asks for a workspace in which an engineer opens a
plant, points at equipment, a stream or a value, asks where it comes from and how two things are
related, tries a change and compares the two runs, all on one drawing, with every step readable
without Postdoc. Its reference image sets the look: a graphite frame, a light drafting surface,
equipment as engineering symbols, blue supply and orange return, violet for questions and proposals,
lime for the primary action.

## Options considered

1. **Extend the run report's graph.** It draws one box a unit in a fixed panel, and has no place for
   an inspector, a second run or a draft.
2. **A graph or canvas library.** It brings its own nodes, ports and selection to undo, and one more
   dependency to license and carry.
3. **A drawing of our own over a typed sheet the service computes**: the service reads the SFF record
   and answers units, streams, areas, recycles, a trace and a probe; the browser lays the drawing out
   and shows it.

## Decision

Option 3.

- **The record is the source.** `engine/sheet.py`, `sheet_trace.py` and `sheet_probe.py` read a kept
  SFF record and the run behind it. A trace and a probe are computed by code from the record's own
  numbers and connections, start no worker and call no model, and say where the evidence ends
  (`docs/api/sff.md`). The browser follows connections to light them, and works out nothing else but
  the differences between two runs it shows.
- **One name for each thing.** A ref (`unit:<id>`, `stream:<key>`, `stream:<key>:<field>`,
  `run:<price or outputs>.<key>`, `area:<id>`) names it in the drawing, the inspector, a trace, a
  pin, a link and a question to Postdoc.
- **The sheet is the project's address.** `/p/:project` opens the sheet; the page of conversations
  and the live trace moves to `/overview`. A plant of more than twenty-four units with areas of its
  own opens grouped by area; an area opens alone, and "Every unit" draws the whole.
- **The drawing holds still.** The layout is computed from the record's connections alone, so a value,
  a lens, a selection or a run of the same plant moves nothing. A fitted drawing follows the window
  and grows back when a drawer leaves; a camera a person has moved stays where they put it.
- **The camera has one rule.** A person moves it, and so does a request to see something: Find, a
  numbered input, the two ends of a probe. A request moves it by the least that brings what was asked
  for whole into the canvas no panel, legend or pinned card covers, and draws it smaller where moving
  alone falls short. A probe brings both ends and the way between them. A pointer, a lens and a late
  answer move nothing. A panel that hides the selection pushes the drawing aside and gives the place
  back when it closes (`src/workspace/camera.ts`, `useCamera.ts`; `pnpm check:flowsheet`,
  `probe-framed`).
- **Words keep their size and take turns.** The layout leaves room for words that stand about 12 px
  tall when the drawing is fitted. What a person has in hand (the selection, a trace, a probe's ends, a
  change between two runs) is set at full size first. Another reading that has no room waits, the main
  route's stands apart with a leader where one is clear, and the status bar counts what is hidden
  (`src/workspace/place.ts`; `readable`).
- **The frame.** A graphite bar and rail stand round every screen: Sheet, Streams, Runs, Sources and
  Pins on the rail, the specialist screens under More.
- **What is kept where.** Pins are project rows (`openferment.pins`, migration 0011) with their refs
  and their view, reopened on the record they were made on. The view is the run, the lens, the area or
  the utility loop, and the camera with the part of the drawing in sight. The place belongs to what a
  pin is: one quantity kept in its area and again on a loop is two pins, and each opens its own. A
  canvas of another size shows the same part whole, moved by the least that keeps what was read in
  sight, and a run that holds no such loop says so. Drafts, the camera and the open panel are
  preferences of the browser, a set for each project (ADR-014). A draft that runs is an ordinary
  scenario and run (ADR-006), and its baseline is untouched.
- **Symbols are generic.** A unit's drawing comes from its simulator class or its type
  (`sheet_symbols.py`); one nothing names is drawn as an unknown unit. The legend says that position
  and size carry no physical meaning.

## Consequences

- Departures from the reference image, each because the record holds no such thing: the share bar
  under a traced value (drawn since ADR-020, where a loop's recorded users give the share), a numbered run ("RUN 024"; a run is named
  by its id and title), and a drawn heat-integration subsystem (a plant whose record has one draws
  it). The lens control carries six lenses where the image shows three.
- A record with no run reads, traces and probes, and says why it cannot run.
- Out of the live workspace until their data exists: free editing of the process, dynamic
  simulation, plant tags and shared editing.
- No dependency is added.

## Revisit condition

The owner declines it; a plant outgrows an SVG drawing (some hundreds of units on screen at once); a
record begins to state positions of its own; or accounts give drafts a home on the service (ADR-014).
