# Field to market: one story, one motion

A plan, written 27 December 2026 on `claude/field-to-market`, cut from `claude/site-zoom` at `bff9dff`. Nothing in it is
built yet. It follows `docs/SITE-ZOOM-PLAN.md`, whose six phases are in.

## 1. The brief

The owner's words of 27 December 2026:

> how to make it even better. the zooming, the fluidity, the animations, the graphics.

> add some of the stuff like where stuff is grown too and exported to. lets start growing the economy a bit. and
> articulate everything you said before too. make a big proper plan at your discretion. think like apple would design stuff.

The plan has three parts, and they ship as one experience.

| Part | In a sentence | Section |
|---|---|---|
| A. Motion | The picture stays under the hand through every level, and every level opens from the thing it is of | 6 |
| B. Graphics | Ground with relief, equipment drawn from its record, a layout with height, one quiet visual system | 7 |
| C. Land and market | Where a plant's feedstock grows, where it is gathered from, and where its products go | 8 |

Every idea of the message before this plan has a place in it:

| # | Idea, as it was said | Where it stands |
|---|---|---|
| 1 | The picture follows your fingers through each level | 6.1 |
| 2 | The plant unfolds on the way down | 6.6, 8.1 |
| 3 | A zoom rail with named stops | 6.5 |
| 4 | Things grow from themselves | 6.2 |
| 5 | Remove the blank frame | 6.3 |
| 6 | One camera feel everywhere | 6.4 |
| 7 | Streams that flow | 6.7 |
| 8 | Staged entrances | 6.6 |
| 9 | A guided descent | 6.8 |
| 10 | Equipment drawn from its record | 7.3 |
| 11 | A fuller layout | 7.4 |
| 12 | Ground with texture | 7.2 |
| 13 | Linked compare | 6.9 |
| new | Where it is grown, where it is exported to, the start of an economy | 8 |
| new | Designed with Apple's kind of care | 3 |

## 2. The idea

One gesture tells one story at eight scales.

From far away the map shows where a plant's products go. Closer, it shows the land that grows its crop. Closer again, the
area the plant gathers from, with the roads, rails and ports that serve it. Then the plant's published process, one step
of it, a model of the same process family, one unit of the model, and the inside of that unit. Each scale has one thing to
say. A hand moves between them, and the picture stays under the fingers the whole way.

**The measure is a single take.** A hand on a trackpad goes from the world to a tray at Jewell and back out to the world
in about twenty seconds. Every frame on the way shows something true, and at any moment the hand can stop, turn round or
go on.

## 3. How it should feel

Nine rules. Each has a meaning here and a check that holds it. Section 11 lists the checks.

| # | Rule | What it means here | Held by |
|---|---|---|---|
| 1 | **The hand leads** | The picture moves in the frame the fingers move, by as much as they moved. Letting go hands the motion to a spring that starts at the hand's own speed | `pass-tracks`, `pass-turns`, `pass-interrupts` |
| 2 | **One space** | A thing keeps its place and its shape from one scale to the next. The mark becomes the board, the card's icons become the steps, a unit on the sheet becomes its cutaway | `twins-stay` |
| 3 | **Something true in every frame** | Each view draws its first frame from what the browser already holds | `no-blank` |
| 4 | **Content first** | The largest thing on the screen is the subject. Controls are small, sit at the edges and rest as hairlines. One screen says one thing | The share of the stage under controls, measured in phase 0 and held or lowered after |
| 5 | **One motion language** | One spring family with four named settings, kept in one file. Distance sets duration | A lint that finds every duration in `src/lib/motion.ts` |
| 6 | **Motion carries meaning** | Motion follows the hand, or shows the model's own flow. A published statement arrives once and then stands still | `flows-rest`, a lint on the published lane |
| 7 | **Honest ink** | Published: solid ink with its source. Model: violet dashes. Drawn from a record by a rule: a hatched edge and the rule in words. Land and market statements follow the published lane | `site-apart` (exists), `cutaway-says`, `reach-apart` |
| 8 | **For everyone** | Every gesture has a key and a button. Reduced motion keeps the structure and trades travel for a short fade. Text stays at 12 px or more | `pass-keys`, `pass-reduced`, `site-keys` (exists) |
| 9 | **Tuned by hand** | The numbers of motion live in one file. A tuning sheet shows them as sliders, and the owner's hand sets the final values | The sheet at `?tune` (6.11) |

Three habits go with the rules. A screen is finished when one sentence says what it is for. A control earns its place by
use: where two do one job, one of them leaves (6.5). A detail a person feels before they can name it, such as a stop that
gives a little, counts as much as a feature.

## 4. The ladder, extended

| Level | Ground across the free map | What it says | New in this plan |
|---|---|---|---|
| 0 World | over 3,500 km | Where it goes: the four plants and the places their documents name for their products | Arcs to destinations (8.1) |
| 1 Region | 3,500 to 600 km | Where it grows: the land under the plant's crop, with the regional card | Growing areas (8.4), the card that unfolds (6.6) |
| 2 Supply | 600 to 120 km | Where it is gathered: the area the plant's documents name, with roads, rails and ports | The supply area (8.1), ports (7.2) |
| 3 Plant | 120 km and closer | The published process, with what comes in and what goes out | The From and To lines (8.6) |
| 4 Step | one push | What the documents say of one step | Twins (6.2) |
| 5 Model | one push | A general model, as a process and as a layout | Flow (6.7), height (7.4) |
| 6 Unit | one push | One unit to scale | Drawings for vessels, exchangers and pumps (7.3) |
| 7 Inside | one push | Trays, wall, metal | The camera travels between stops (6.4) |

The thresholds of the card (opens at 2,500 km, closes past 3,500) and of the board (opens at 120 km, closes past 180)
stay as `ladder.ts` has them.

## 5. What exists today, read from the code and measured

| Thing | Where | State |
|---|---|---|
| Passage between views | `src/atlas/site/passage.ts` | One fixed animation of 240 ms, played after a push completes. The leaving view is a copy |
| A push toward a level | `Push` in `src/atlas/site/ladder.ts`, `Pressure` in `src/lib/gesture.ts` | Fills the chip that names the next view. Through at ln 2.6 |
| One gesture, one view | `opened`, `mayOpen` in `src/lib/gesture.ts` | A flick opens one view. A steady hand goes on after 900 ms |
| Map camera | `src/atlas/map/view.ts` | Zoom holds the ground under the pointer. Flights, and steps of 180 ms. A drag ends where the hand lifts |
| Unit stops | `src/atlas/site/UnitView.tsx` | The camera changes at once |
| A unit's first opening | `src/atlas/site/UnitView.tsx` | An empty stage reading "Reading T501." until its record arrives |
| Layout | `src/atlas/site/Layout.tsx` | At Jewell, 3 of 71 units drawn to a recorded size |
| Unit shapes the service knows | `VesselData.shape` in `core/openferment_core/models.py` | `column`, `vessel`, `exchanger`, `other`. A column with a length and a diameter is drawn to scale |
| Ground | `scripts/atlas-base.mjs`, `src/atlas/base/` | Natural Earth land, lakes, rivers, borders, states and towns. Round each plant: urban areas, roads and rail. Hamilton County from TIGER. 378 kB for the world, 20 to 95 kB a region. Relief and ports are absent |
| Directory | `src/atlas/sites/sites.json` | 87 kB, edition 2026-12-27, 36 statements, each with its words, source, place in the source and how far it was checked |
| Statements of reach held already | the same file | Sarina: molasses "sourced from the Burdekin to Sarina", some exported through the Port of Townsville, dunder piped to Oonooie, a majority sold to the renewable energy market. Panipat: an open question, "Where the ethanol is blended." |
| Measured on `bff9dff` | `docs/SITE-ZOOM-PLAN.md` §14 | Frames of 17 ms at the 95th percentile, the longest 33 ms. 28 kB of script and style added, compressed. A kept preview in 26 to 40 ms |

**What the three models record about size**, counted on 27 December 2026 from `GET /api/library/<plant>/preview`:

| Model | Stands beside | Units | With a recorded diameter | With a diameter, a volume or an area | Adding pumps with a motor size |
|---|---|---|---|---|---|
| `corn` | Jewell | 71 | 3 | 34 | 53 |
| `sugarcane` | Sarina | 54 | 2 | 23 | 32 |
| `cornstover` | Costa Pinto, Panipat | 68 | 3 | 12 | 17 |

The same previews hold 108 streams for `corn`, each with a mass flow, and a main route of 25 units from feed to product.

## 6. Part A: motion

### 6.1 The passage: a level opens under the hand

Today a push fills a chip, and one fixed animation plays at the end of the push. In the new passage the push is the
animation.

- **Progress.** A passage between two views has a progress `p` from 0 to 1. A hand moves it: `p` rises by a turn's `ln`
  over `TRAVEL`. `TRAVEL` stays at ln 2.6, so a level costs the hand the travel it costs today.
- **Two views at once.** From the first turn toward a level, the coming view is mounted in a layer of its own and laid
  out at its final size. It is `inert` and hidden from assistive technology until it is the view. Both layers move by
  `transform` and `opacity` alone, each with `contain: layout paint style`.
- **Linear under the hand.** While fingers are down, what is drawn is a straight function of `p`. Easing belongs to the
  spring that takes over afterwards.
- **Letting go.** The passage goes to the end the hand was heading for: `p + speed × 180 ms`, taken to the nearer of 0
  and 1. A spring carries it there from the hand's own speed (`settle`, 6.4).
- **Turning round.** A turn the other way lowers `p` in the same frame. At 0 the coming view is unmounted, and the
  address, the focus and the history stand as they stood.
- **Taking hold again.** A turn during a spring stops the spring where it is, and the hand goes on from that `p`.
- **Arriving.** At `p = 1` the address changes as `into`, `out` and `across` change it today. Focus moves to the new
  view's heading, and the old layer is dropped.
- **One flick, one level.** The rule of `gesture.ts` stands. A flick opens one view and what is left of its run is spent.
  A steady hand goes on after 900 ms, and that rest is the moment a person reads the level they are passing.
- **Keys and buttons.** Enter, `+`, and a press on a chip, a crumb or the rail run the same passage from `p = 0` with the
  spring as its driver. Escape and `−` run it back.
- **The map and the board.** The board already opens and closes in a band, from 180 km across to 120 km. Inside the band
  `p = ln(180 / across) / ln(180 / 120)`. The ground keeps zooming under the hand as the board grows out of the plant's
  mark, and at 120 km the board is the view.
- **Reduced motion.** `p` still follows the hand. The two views trade places at `p = 0.5` by a fade of 120 ms, with no
  travel.

What is drawn at each `p`, going closer. Going wider runs the same table backwards.

| Layer | From `p = 0` to `p = 1` |
|---|---|
| The leaving view | Grows about its twin by up to 12 %, and fades out between 0.1 and 0.6 |
| The coming view | Grows from the twin's frame to its own. It is painted at its final size, so it arrives sharp. Fades in between 0.15 and 0.6 |
| Twins | Travel on a straight line from their old frame to their new one (6.2) |
| The map under a board | Dims to half, its labels first |

The engine is one module, `src/atlas/site/passage.ts`, rewritten. `usePassage` keeps its name and gains `p`. The old
animation of 240 ms stays behind a switch until phase 2 closes, so every case keeps passing while views move over one
at a time.

### 6.2 Twins: things grow from themselves

A twin is one thing that stands in two views. Each carries `data-twin` with the same name in both. At the start of a
passage the engine reads each twin's frame in the leaving view and in the coming view, and during the passage it draws
the coming one on the line between the two. `data-seat`, which gives a view one place to grow from today, becomes the
first twin of each pair.

| Passage | Twins, leaving → coming |
|---|---|
| Map → plant | The mark → the board's family sign. The name tag → the board's title. Each step icon of the card → the sign of its step card. The card's figure → the figure of the product card |
| Plant → step | The step card's frame → the step view's panel. Its sign → the large sign. Its label → the heading. Its source count → the head of the sources |
| Plant or step → model | A group of the model lane → the frame of that area on the sheet. A unit tag such as `V405` → the unit |
| Model → unit | The unit's drawing on the sheet → the unit's body. Its tag → the title |
| Unit → inside | One drawing and one camera. Dimension words appear as their size passes 12 px |
| Process ↔ layout | Every unit travels from its place on the flowsheet to its place on the ground, area by area, within 300 ms |
| Lane ↔ lane, two plants | A step of one plant ↔ the step doing the same job at the other |

Text that changes size between two views is drawn twice during the passage, once at each size, and the two cross-fade
inside the travelling frame. At rest one of them remains.

### 6.3 Something true in every frame

Each view names a first frame it can draw with no request.

| View | Its first frame comes from | What follows |
|---|---|---|
| Plant | The directory, in memory | Nothing to wait for |
| Step | The directory | Nothing to wait for |
| Model | The preview, where `previews.ts` holds it. Elsewhere the groups of the board's model lane, enlarged, with the line that says the simulator is building | The sheet, the moment it answers |
| Unit | The unit's own drawing and tag from the sheet, grown to the glass | Its sizes and stops, as they arrive |
| Inside | The unit as drawn | The parts the record names |
| Growing areas | The world grid, carried with the map | A region's grid on approach, as region ground loads today |

Asking ahead keeps those waits short. A model is asked for as its plant's card opens, where today the map waits two
seconds of stillness. A unit's record is asked for after the pointer rests on it for 150 ms, and for every unit a step
lights. Two requests may fly at a time, and none starts while a hand is moving.

### 6.4 One camera

One module, `src/lib/motion.ts`, holds the springs, the coasting and the soft ends. The map, the model's sheet, the
layout and the unit view each keep their own camera and take their motion from it.

| Name | Value to start from | Used for |
|---|---|---|
| `settle` | Spring, response 0.30 s, damping 1.0 | A passage after the hand lets go |
| `snap` | Spring, response 0.20 s, damping 1.0 | Chips, the rail's thumb, the card as it grows |
| `drift` | Spring, response 0.55 s, damping 1.0, along the map's own flight path for long ways | A camera going to a stop, a unit or an area |
| `give` | Spring, response 0.35 s, damping 0.82 | The way back from a soft end |
| Coasting | Speed × 0.998 each millisecond | A drag by mouse or finger, let go |
| Soft end | `shown = (1 − 1 / (past × 0.55 / size + 1)) × size` | A drag or a zoom past an end |
| Heading | 180 ms | Where a passage let go is taken to be going |
| `TRAVEL` | ln 2.6 | The hand's way through one level |
| Rest | 900 ms | A steady hand goes on to the next level |

Each spring is solved in closed form from time, so it runs alike at 60 and at 120 frames a second, and any frame can
hand it a new start and speed.

- **Coasting.** A map, a sheet or a layout dragged and let go keeps moving and slows. Two fingers on a trackpad already
  coast by the system's own hand, and those events pass through as they come.
- **Soft ends.** At the widest and the closest a view can show, the picture follows the hand a little way further, more
  slowly the further it goes, and returns with `give`. Where a closer level stands beyond the end, the passage of 6.1
  takes the place of the soft end.
- **Stops.** In the unit view, the list of stops and the `Closer:` chip send the camera on one `drift`. A unit lit on
  the sheet from a step is reached the same way.

### 6.5 The rail

A slim rail on the right edge shows where a person is on the ladder.

- **At rest** it is a line 2 px wide at a third of full ink. During a zoom, under the pointer and under the keyboard it
  opens to the names of its stops: World, Region, Supply, Plant, Step, Model, Unit, Inside. It lists the stops that exist
  for the place in hand.
- **The thumb** moves smoothly. Over the map it reads the ground across. Deeper it reads the level and `p`.
- **A press on a stop** flies there through every level between, each passage in 220 ms and the whole way within 1.2 s.
- **A drag** on the thumb is a hand on the ladder: it scrubs the passages.
- **Keys.** It is a slider. Arrow keys go one level, Home and End go to the world and to the deepest stop, and its value
  is read as "Plant: POET Bioprocessing – Jewell, published process".
- **On a phone** it is a row of dots under the crumbs that shows the level, since two fingers do the travelling there.

Crumbs, two chips and a rail would be three controls for one axis. Phase 4 ends with a choice made on the build. Either
the rail takes over the chips' job, each neighbour stop showing its name as the hand nears a passage, or the rail stays
out. The crumbs stay in both cases, since they are the path in words.

### 6.6 Choreography

Everything here is a function of `p`, so it plays forwards and backwards under the hand.

| Moment | What happens |
|---|---|
| The card unfolds | The regional card has three sizes on the way down. At 2,500 km: name, feedstock and product, one figure, the row of step signs. At 900 km: each sign gains its word. At 300 km: the first and last steps gain their figures. Each change is a `snap`, anchored on the mark |
| The board arrives | Step cards land from left to right, card `i` on `(p − 0.10 − 0.07 i) / 0.5`. Each arrow draws itself after the card it leaves. The model lane lands last |
| The map steps back | Under a board the map dims to half. Its labels go first, then the marks of the other plants |
| A lens changes | Colours cross in 160 ms. The key trades in 120 ms. A figure trades whole, with no rolling digits |
| Process ↔ layout | Units travel (6.2) |

### 6.7 Flow

- **Where.** In the model's Flow lens, every stream in view carries dashes that move the way the stream goes. In the
  Process lens the main route alone does, from feed to product, which gives the eye a reading direction. In the Heat lens
  each utility loop carries a slow pulse round its users.
- **How fast.** Three speeds, by thirds of the mass flow of the streams in view. The key says so.
- **How.** One canvas over the sheet, with at most 40 streams moving at a time.
- **When it rests.** During any gesture, off the screen, in a hidden tab and under reduced motion, where each stream
  shows still arrowheads along its length.
- **Its guard.** With flow on, frames stay within the budget of section 10. Past it for half a second, the layer stops
  and stays still for the session.
- **What stays still.** The arrows of a published process and the arcs of 8.1. They draw themselves once as they arrive.

### 6.8 The way down, played

A small button, `Play the way down`, stands on the regional card and in the plant's panel. Its address is
`#/site/<id>/tour`.

- **The script is made from the data.** World, where the arcs draw. Region, where the growing land shows. Supply, where
  the area draws. The board. The step with the most sources. The model, lit for that step's job. The first unit drawn to
  a recorded size. Its inside. Then out to the board in one move. Each stop holds 2.5 to 4 s under one line of the words
  the views already say. About 35 s in all.
- **A person is always in charge.** Space pauses. Arrow keys step. Any pinch, press or key takes over at the stop in
  view, and the address is already that stop's.
- **Reduced motion** shows it as stills, each with its line and `Next`.
- It plays when asked, and at no other time.

### 6.9 Two plants, linked

In the two lanes of `#/compare/<a>/<b>/boards`, a job in hand in one lane is lit in the other, and both lanes keep it in
view. A push on a step opens that step at both plants side by side, each with its own documents. A push out returns to
the lanes.

### 6.10 Keys, and reduced motion

| A hand does | Keys | Under reduced motion |
|---|---|---|
| Pinch or scroll closer | Enter, `+` | The same ends, by a fade |
| Pinch or scroll wider | Escape, `−` | The same |
| Drag | Arrow keys | Moves in steps |
| Let go mid-passage | A key goes all the way | The nearer view shows |
| Drag the rail | Arrow keys on the rail, Home, End | Jumps by level |
| Play | Space, arrow keys | Stills with `Next` |

### 6.11 The tuning sheet

`?tune` in the address opens a small panel with a slider for each number of 6.4. A change takes hold at once. The values
stay in this browser, and `Copy values` gives them as text to paste back into `motion.ts`. The sheet shows in no other
case and sends nothing to the service.

## 7. Part B: graphics

### 7.1 Type and figures

IBM Plex Sans and IBM Plex Mono stay. Figures stand in tabular numerals wherever two of them share a column or change
in place. One scale of sizes serves every view: 12, 13.5, 15, 17, 22 and 28 px. Words on the map keep a halo of paper
2 px wide. Headings share one weight.

### 7.2 Ground

- **Relief.** Natural Earth's shaded relief, cut to a soft grey layer under the land colour: the world at one size and
  each plant's region closer in. It gives hills and valleys a presence and stays under every line and word.
- **Water.** Seas gain a slightly lighter shelf along the coast, drawn once for each sheet from the land's own outline.
- **Ways out.** Ports join the roads and rails that the region sheets hold. At the Supply level rails and ports are
  drawn a step stronger, since that level is about what comes in and goes out.
- **Night.** Each new layer has its ink in the night theme.

Section 8.4 says how the file is cut and credited. Natural Earth is in the public domain, as the ground is today.

### 7.3 Equipment drawn from its record

The tray cutaway of a column is the best picture in the product. Three more families get a drawing of their own.

| Shape | Units in `corn` with what the drawing needs | Drawn from | Its sentence |
|---|---|---|---|
| Column | 3 | Recorded height and diameter, tray spacing, weir, wall | As today |
| Vessel: tanks, fermenters | 24 with a volume | The recorded volume, at a height one and a half times the width | "Drawn from its recorded volume of … at a height one and a half times its width. The record states no diameter." |
| Exchanger | 8 with an area and a tube length | The recorded tube length and area | "Tubes at their recorded length of …. The shell's width follows from the recorded area at a tube of 19 mm." |
| Pump | 19 with a motor size | One drawing in three sizes, by the motor size | "One of three drawings, chosen by its recorded motor size of …" |
| Anything else | the rest | Its sign, enlarged, with its recorded values | As today |

A proportion such as "one and a half times" is a drawing convention. Each lives in one file with its note, each drawing
prints its sentence, and a derived edge is hatched. A switch in the unit view, `Recorded sizes alone`, shows the units as
they are shown today.

### 7.4 A layout with height

With the rules of 7.3 the layout can size 34 of `corn`'s 71 units from a record, and 53 with pumps. `sugarcane` reaches
32 of 54. `cornstover` reaches 17 of 68 and stays the sparsest.

- **The view.** One fixed view from above and to one side. Each area is a low pad. Vessels and columns stand as
  cylinders and the rest as boxes. A recorded height is drawn as recorded, and a unit with none stands at one low height
  with a hatched top.
- **Scale.** A scale bar, and a figure 1.8 m tall beside the tallest unit.
- **Shadows** are short and soft, and fall one way.
- **Words.** The five tallest units carry their tags. Every unit says its name, its sizes and their rule under the
  pointer and under the keyboard.
- **Its standing sentence stays:** "Arranged by openFerment so sizes can be read. No plot plan of this plant is
  published."
- **Going in.** A push on a unit opens it (6.2): the cylinder turns to face the reader and becomes its elevation.

**Go or no-go, at the start of phase 6.** The 2.5D view goes ahead for a model where at least 40 % of units have a size
from a record. `corn` and `sugarcane` pass on today's counts. `cornstover` keeps the flat layout, with derived sizes.

### 7.5 Surfaces and depth

Three heights. The ground: map and sheet. Cards: the panel, the card and the board, each with a hairline and a soft
shadow. Things that float: the rail, the chips and the tour's line, on paper that lets the ground show through as a
blur where the browser can do it, and on solid paper elsewhere. Corners come in three radii: 6, 10 and 14 px. A shadow
belongs to something that floats.

### 7.6 Signs

The nine job signs are redrawn on one grid at two sizes, 16 px for the card's row and 48 px for the board, with one
stroke weight at each size. Four signs are new: land, rail, ship and a destination.

### 7.7 Colour

Ink for what is published, violet for the model and lime for the one action stay. The land gains one green in four
steps at low strength. Water gains one blue tint. Relief is neutral. An arc is ink at reduced strength with a dot at its
far end. Every pair of text and ground passes 4.5 to 1 in both themes.

## 8. Part C: land and market

The owner asked for where things are grown and where they are exported to, and for a start on the economy round each
plant. This part starts small and true: what each plant's own documents say first, then the land, then a country's trade.

### 8.1 What a person sees

| Scale | Layer | Drawn as | Says |
|---|---|---|---|
| World | Where it goes | From a plant, an arc along the earth's curve to each place its documents name for a product, with a dot at the far end and the product's sign beside it | Under the pointer or the keyboard: the statement's words, its source and the day it was read |
| Region | Where it grows | The land under the plant's crop, in four steps of green, beneath roads and words | In the credit line: the crop, the year and the dataset |
| Supply | Where it is gathered | What the documents state, as they state it. A stated distance is a ring of that radius. Named places stand where the ground names them. "From A to B" is the stretch between the two | Along the shape, the statement in short |
| Plant | From and To | One line under the first step and one under the last | A press flies out to the scale that shows it, the board folding into its mark |

At rest the arcs of all four plants stand at a fifth of full ink, and the plant in hand has its own at full. A plant
whose documents name no destination has no arc, and "Its documents name no destination" stands among its open
questions. One small menu beside the feedstock filter, `Show`, holds `Where it grows` and `Where it goes`. Both are on
from the start.

### 8.2 Three helpings

| Helping | What | Where it lives | Phase |
|---|---|---|---|
| 1 | Each plant's own statements of reach: where its feedstock comes from, where its products go | The directory, as statements like every other | 3 |
| 2 | The growing land of maize, sugarcane and rice | Ground, beside coasts and rivers | 5 |
| 3 | A country's trade in fuel ethanol, from its own public statistics: the United States | A lane of its own on the world map, with its own key | 5 |

**What each plant's documents give**, read in full on 27 December 2026.

| Plant | Comes in | Goes out | The map draws |
|---|---|---|---|
| Jewell | Corn, by truck and by rail: the state's air permit lists "Three Grain Receiving Pits via Truck and Rail" (Iowa DNR, 18-TV-004-M001, 26 August 2019). No place and no distance is named | Ethanol, by truck and by rail, with up to 70 million gallons in twelve months by rail (the same permit). No destination is named | The rail and the road beside the plant, drawn stronger. Words for the rest |
| Costa Pinto | About half of the company's cane comes from partner farmers, a statement for the whole company. No catchment is named | "já chegamos a exportar mais de 78 milhões de litros de E2G para a Europa e Estados Unidos" (Raízen, prospectus of 3 August 2021, page 23). AgFeed, 19 June 2024, writes of this plant's exports to Europe since 2016 | Two arcs in the past tense, to Europe and to the United States, with their years. The plant's second generation line has closed |
| Panipat | Straw "is collected from 89,000 farmers in the vicinity of the Plant" (IndianOil's reply to the National Green Tribunal, 2026). The Tribune, 1 November 2023, names five collection yards in Karnal district | No place is named for the ethanol | Karnal district as a place, with the yards' names in words. Two newspapers give a radius of 50 and of 60 km: they disagree and neither says who measured, so no ring is drawn |
| Sarina | Molasses "sourced from the Burdekin to Sarina", all of it from Queensland's raw sugar mills | "Wilmar also moves 20,000mt of bioethanol from Mackay to Melbourne and Kwinana annually" (Wilmar, submission to the Productivity Commission, 11 February 2022, page 3). The majority of its fuel ethanol goes to petrol stations in Queensland. Dunder is piped to Oonooie | The stretch from the Burdekin to Sarina, and two arcs by sea from Mackay's port |

Three consequences follow. Sarina is the plant that shows this layer best. Jewell's world view rests on the lane of its
country's trade (8.4), and says that its own documents name no destination. A place can be as wide as a continent, and
the shape in 8.3 allows for one. A place with a wide name gets a dot inside it and a sentence that says so.

### 8.3 The shapes in the directory

A statement of reach is a statement like every other in the directory: its words, its source, its place in the source,
its date and how far it was checked. It stands in `facts`. A site's new list, `reach`, says what the map draws for it.

```ts
/** What the map draws for one statement of where things come from or go to. */
export interface Reach {
  id: string;
  way: 'in' | 'out';
  /** What travels, in short: "corn", "ethanol", "dunder". */
  what: string;
  /** The statement that says so: a key of `facts`. */
  fact: string;
  draw:
    | { as: 'ring'; distance: { value: number; unit: 'km' | 'mi'; asWritten: string } }
    | { as: 'places'; places: ReachPlace[] }
    | { as: 'between'; places: [ReachPlace, ReachPlace] }
    /** Too general to draw: said in words on the board and in the panel. */
    | { as: 'words' };
  /** How it travels, where the statement says. */
  by?: ('road' | 'rail' | 'sea' | 'pipe' | 'belt')[];
  /** A statement about a time that has ended, with the years as the source gives them. */
  past?: string;
}
export interface ReachPlace {
  name: string;
  kind: 'continent' | 'country' | 'state' | 'district' | 'town' | 'port' | 'mill';
  /** The name as the map's own ground has it. The map puts the place there. */
  onGround?: string;
  /** For a place the ground has no name for: a point, with the document that gives it. */
  position?: { latitude: number; longitude: number; source: string; locator: string };
}
```

`scripts/check-state.ts` holds four things. Every `fact` exists. A ring's `asWritten` stands inside the words of its
statement. Every `onGround` finds one name in the base ground. Every `position` names a source that was read. The
directory's edition rises with the reading.

### 8.4 The data, source by source

A first search on 27 December 2026 opened each publisher's own page where the page allowed it. "Opened" says the licence
was read there. The rest were refused to an automated reader, and stay unread.

| Use | Source | Data year | Licence, as its publisher writes it | Opened |
|---|---|---|---|---|
| Relief and ports | Natural Earth: shaded relief 3.2.0 (11 MB at 1:50 million, 24 MB at 1:10 million), ports at 1:10 million (51 kB) | None | "All versions of Natural Earth raster + vector map data found on this website are in the public domain." | Yes |
| Growing land, three crops, the world and each region | CROPGRIDS 1.08 (Tang and others, Scientific Data 11, 413, 2024): 0.05°, NetCDF, 807 MB | 2020 | CC BY 4.0: "Data can be freely downloaded for research, study, or teaching, as well as modified and redistributed, but must be acknowledged appropriately." | Yes |
| The same, a second choice | GAEZ v5 harvested area (FAO and IIASA, 2025), about 10 km | 2020 | CC BY 4.0 | Yes |
| Growing land, the United States | USDA NASS Cropland Data Layer | 2025 | "… is considered public domain and free to redistribute." | Yes |
| Fuel ethanol leaving the United States, by destination | US Energy Information Administration, Fuel Ethanol Exports by Destination | 2010 to 2025 | "U.S. government publications are in the public domain and are not subject to copyright protection." It asks for a dated source line | Yes |
| Distillers' grains leaving the United States, by destination | USDA Economic Research Service, Feed Grains Yearbook, tables 32 and 34 | December 2026 | A work of the United States government (17 U.S.C. 105). The tables were opened, and the page shows no licence sentence | In part |
| Fuel ethanol leaving Brazil, by destination | Comex Stat (MDIC) | to November 2026 | Two texts: Decree 8.777 of 2016 gives free use, and the page's footer names CC BY-ND 3.0 | Yes |

Left out, each for its reason: GAEZ v4 (non-commercial and share-alike). UN Comtrade (redistribution needs written
permission). EarthStat (two texts that disagree). SPAM (its terms page refused the reader). The CC0 labels on GAEZ+ 2015
and GGCP10 (a registry entry alone, and FAO's own copy of the first says otherwise).

**Two paths for the growing land.**

- **Public domain alone.** Relief and ports everywhere. Growing land shaded in the United States, round Jewell. The other
  three regions show unshaded land and their plants' own statements.
- **With one licence that asks for credit.** CROPGRIDS shades maize, sugarcane and rice from one source and one year, for
  the world and all four regions. The map's credit line names it. `core/licences.toml` gains an entry under `[maps]` in
  the owner's name, as `[data.Yeast9]` was entered under CC BY 4.0 on 20 October 2026.

The second is taken. The owner was asked on 27 December 2026, and answered "Execute the plan in its entirety. Use your
discretion in an open sense where uncertain". The layer stands in files of its own, so it can be taken out in one commit.

**How a file is made.** `scripts/atlas-land.mjs [cache folder]`, in the manner of `scripts/atlas-base.mjs`, run by hand
when a source is raised. It fetches the public file once into the cache and reads the harvested share of land for maize,
sugarcane and rice. It writes a world grid at 0.5° for each crop, and for each plant a grid at 0.1° over a window of 30°
by 20°, for that plant's crop. Each cell falls in one of five classes, and a file is run-length text, as the base lines
are. Each file carries its `about`: source, edition, address, licence, credit, the changes made, the hash of the file it
was cut from and the day it was read. A NetCDF reader runs as a tool of the script alone and joins none of the
project's dependencies. Relief is cut the same way into soft grey grids by `scripts/atlas-base.mjs`.

**A country's trade.** The United States' fuel ethanol exports by destination, for the latest full year in the table,
stand on the world map as arcs from the country's own name, in a dotted line of their own, with a key that says "The
United States, fuel ethanol, 2025, EIA". The five largest destinations are drawn, in three widths by volume: one
source, one unit and one year, so the widths compare like with like. Each figure reads as EIA wrote it. Brazil waits
for a clear licence from Comex Stat, whose two texts disagree (decision 5). India's blending programme and Australia's fuel ethanol
are home markets, and the map shows what their plants' documents say.

### 8.5 The rules, for ADR-023

1. **A plant's reach stands in the directory.** Each statement keeps its words and its source. The existing
   authorization covers it: what public documents say of each of the four sites. A note on ADR-021 records the new list.
2. **A drawn shape is as wide as the words.** A ring has the stated radius and says whose statement it is. A named place
   stands where the ground names it or where a named document puts it. A statement too general to draw is said in words.
3. **A figure appears as its source wrote it.** The width and the strength of an arc carry no quantity. A quantity is
   text, with its unit and its source.
4. **The growing land is ground.** It comes from one named public dataset, cut and coarsened by a script, with its year
   and its credit on the map. It belongs to the map alone, as coasts and rivers do.
5. **A country's trade stands apart from a plant's statements**, in its own lane with its own key and its own year.
6. **None of it reaches a record, a scenario or a run.** `test_no_seed.py` holds the new files as it holds the directory:
   one door in the client, no name of them in the service, no shape an input could take.
7. **A file arrives with its paper.** Each data file carries its source, edition, address, licence, credit and the hash
   of the file it was cut from, as the base ground does today.

`CLAUDE.md` gains one R line for the land directory, naming the owner's word of 27 December 2026, and one C line for
ADR-023.

### 8.6 From and To on the board

The board's first card says what comes in and its last says what goes out. Each gains one line beneath: `From` with the
statement in short and its count of sources, and `To` likewise. A press on either flies out to the scale that shows it.
The board folds into its mark, the map comes up, and the area or the arcs draw. A push in returns to the board. Where a
plant has no statement, the line names the open question.

### 8.7 Where this leads

This plan is the first step of an economy round each plant. The steps after it, each with the record it would need:

| Step | What it adds | What it needs |
|---|---|---|
| Time | Capacity, production and trade by year, where sources give a series | The directory's shapes gain a period. No new rule |
| Prices in a study | A price a person or a document gives enters a study through Intake, with its origin, and the model's economics run on it | ADR-006 covers it. It lives in a project, apart from the map |
| Distance in a study | A study's own supply area feeds its feedstock cost | ADR-021 names this as a revisit condition. It needs a decision record of its own |
| Co-products and energy | Where distillers grains, power, lignin and fertiliser go | More reading, the same shapes |
| More places | A fifth site and beyond | ADR-021: the owner's call |

## 9. Where the work lands

| Area | Files |
|---|---|
| Motion | `src/lib/motion.ts` (new). `src/atlas/site/passage.ts` (rewritten). `src/atlas/site/twins.ts`, `posters.ts`, `Rail.tsx`, `Tour.tsx`, `Tune.tsx` (new). `SiteStage.tsx`, `Board.tsx`, `StepView.tsx`, `ModelStage.tsx`, `ReadSheet.tsx`, `Layout.tsx`, `UnitView.tsx`, `SiteCard.tsx`, `Lanes.tsx`, `site.css`. `src/atlas/map/view.ts` for coasting, soft ends and the band |
| Graphics | `scripts/atlas-base.mjs` for relief, shelf and ports. `src/atlas/map/ground.ts`. `src/atlas/site/Glyph.tsx`. `src/atlas/site/draw/` (new) for vessel, exchanger and pump. `Layout.tsx` and `layout25.ts` (new). `core/openferment_core/engine/scales.py` and `preview.py` for the sizes a drawing needs, with `docs/api/runs.md` |
| Land and market | `src/atlas/sites/sites.json` and `types.ts`. `src/atlas/land/` (new) with `scripts/atlas-land.mjs`. `src/atlas/map/reach.ts` (new) for arcs, areas and their words. `Board.tsx` for From and To. `Inspector.tsx` |
| Records | `docs/decisions/ADR-023-land-and-market.md`, a note on ADR-021 and on ADR-022. `CLAUDE.md`. `docs/INTERACTION-AUDIT.md`. `docs/PROGRESS.md`. `core/tests/test_no_seed.py`, `core/tests/test_guidance.py`. `scripts/check-state.ts`. `scripts/atlas-cases/` |

The service changes in one place: the sizes a unit's drawing needs (7.3). Everything else is the client's.

## 10. Budgets

| What | Budget | Today |
|---|---|---|
| A frame during any passage, 95th percentile | 16.7 ms | 17 ms |
| The longest frame during any passage | 33 ms | 33 ms |
| The picture behind the hand | One frame at most | Unmeasured: the picture moves after the push |
| The first frame of a view after its passage begins | One frame | A unit's first opening waits for its record |
| Script and style added by this plan, compressed | 45 kB, each part in a chunk of its own: motion 7, twins and first frames 5, rail and tour 8, land and market 8, drawings 10, layout 7 | The site zoom added 28 |
| Directory | 25 kB more | 87 kB |
| Relief | 250 kB in all, a region's share loaded on approach | None |
| Growing areas | 250 kB in all, a region's share loaded on approach | None |
| Ports | 10 kB | None |
| Views alive at once | Two | One, and a copy |
| A kept preview | Under 150 ms | 26 to 40 ms |

On a display of 120 frames a second the springs and the hand run at the display's rate. Measurements here are taken at 60.

## 11. Proof before each phase is called done

New cases for `pnpm check:atlas`, beside the 60 that stand:

| Group | Cases |
|---|---|
| The passage | `pass-tracks` (the picture's scale against the hand's, frame by frame), `pass-turns` (a turn back mid-way), `pass-settles` (let go at 0.3 and at 0.7, slow and fast), `pass-interrupts` (a hand during the spring), `pass-one-flick`, `pass-goes-on`, `pass-keys`, `pass-reduced` |
| One space | `twins-stay` (no twin jumps between two frames), `no-blank` (ink in every frame of the way down), `process-to-layout` |
| One camera | `drag-coasts`, `soft-ends`, `stops-fly` |
| Controls | `rail-reads`, `rail-flies`, `rail-keys`, `card-unfolds`, `board-arrives` |
| Land and market | `land-shows`, `land-credit`, `area-as-stated` (a drawn distance equals the stated one within a pixel), `arcs-open` (an arc opens its words and source), `from-and-to`, `reach-silent` (a plant with no statement says so) |
| Flow and drawings | `flows-rest`, `flows-yield`, `cutaway-says` (every derived drawing prints its rule), `recorded-alone`, `layout-sizes` |
| The tour and two plants | `tour-plays`, `tour-hands-over`, `tour-stills`, `lanes-linked` |

Beside them:

- `core/tests/test_no_seed.py` holds the new directory and the new keys to the rules of 8.5, and `scripts/check-state.ts`
  holds each statement of reach to its words.
- A test of the size counts of section 5, so the drawings' coverage is a number that is watched.
- Each phase ends with a recording of the Jewell descent and matched frames, before and after.
- `pnpm verify`, `pnpm prove` and `pnpm check:flowsheet` stay as they are and stay green.

**What a script cannot say.** A script can show that the picture tracks a played gesture. How a passage feels under a
real hand is the owner's to judge, with the tuning sheet. No trackpad, phone or tablet is in reach of this container.

## 12. Phases

| # | Phase | Contents | Size | Done when |
|---|---|---|---|---|
| 0 | Ground rules | ADR-023 and the lines in `CLAUDE.md`. The licence choice of 8.4 recorded. `motion.ts` with its tests. The tuning sheet. The motion harness. A first reading of each plant's documents for statements of reach, and a written go or no-go for each plant's arcs and area | Small | The records are in, the harness measures today's build, and the reading is written up |
| 1 | The hand leads | The passage of 6.1 on map ↔ plant and the four passages below it. One camera: coasting, soft ends, stops (6.4) | Large | The passage and camera cases pass, and the tuning sheet is there for the owner's hand |
| 2 | One space | Twins on every passage (6.2). First frames and asking ahead (6.3). Process ↔ layout. The old 240 ms animation is removed | Large | `twins-stay`, `no-blank`, `process-to-layout` pass |
| 3 | Land and market, the first helping | Statements of reach in the directory, read in their documents. Arcs, the supply area, From and To, ports (8.1, 8.3, 8.6) | Medium | The land and market cases pass for every plant that has a statement, and each plant without one says so |
| 4 | Quiet controls | The rail and its choice (6.5). The card that unfolds, the board's arrival, the map stepping back (6.6). Type, surfaces, signs and colour (7.1, 7.5 to 7.7) | Medium | The control cases pass and the choice of 6.5 is written down |
| 5 | Ground | Relief, shelf, stronger ways out (7.2). Growing areas (8.4), behind the licence choice | Medium | `land-shows`, `land-credit` pass, and the data budgets hold |
| 6 | Drawn from the record | Vessels, exchangers and pumps (7.3). The layout with height, after its go or no-go (7.4). Flow (6.7) | Large | The flow and drawing cases pass |
| 7 | The way down, and the finish | The tour (6.8). Two plants, linked (6.9). The audit, the records, every gate, the recording, the hand-off | Medium | Every case passes, `pnpm verify` and `pnpm prove` are green, CI is green |

Phases 1 and 2 change every moment of use, so they come first. Phase 3 brings the new subject the owner asked for, on
the motion that phases 1 and 2 built. Each phase ends pushed, with CI green, and leaves the product whole: the work can
stop after any of them.

## 13. Risks, and what answers each

| Risk | Answer |
|---|---|
| Two live views cost frames | Layers that move by `transform` and `opacity` alone, each contained. First frames that are cheap. On a slow frame the leaving view is shown as the copy `passage.ts` makes today |
| Text blurs while it travels | The coming view is painted at its final size. Text of two sizes cross-fades (6.2) |
| A trackpad's own coasting fights the spring | After a hand lets go, coasting events move nothing in a passage, as `gesture.ts` already treats them |
| The 60 cases assume a view changes at once | Each case moves with its view, in the phase that changes it. The old animation stays behind a switch until phase 2 closes |
| A plant's documents say little about its reach | The plant shows what they say and names the rest as an open question. An empty map is an honest one |
| A licence stands in the way of the growing areas | The choice of 8.4, with a path that uses public-domain sources alone |
| A derived drawing reads as a measured one | Its sentence, its hatched edge, and `Recorded sizes alone` |
| A played tour reads as a film about the plant | The model's band and the fit badge stay on screen through the tour, as they do today |
| Safari and Firefox differ in pinch events and in blur | Chromium is walked by script. Safari is the owner's own browser, tried by hand at each phase. Solid paper stands in for blur |
| The plan is large | Seven phases that each stand alone |

## 14. Decisions

Each has a default the plan goes ahead on. The owner can turn any of them.

| # | Decision | The plan goes ahead on | Whose |
|---|---|---|---|
| 1 | Land and market data enter the repository under the rules of 8.5 | Yes. The owner's message of 27 December 2026 asks for it. ADR-023 and two lines in `CLAUDE.md` record it | Taken on the owner's word |
| 2 | One data licence that asks for credit: CROPGRIDS under CC BY 4.0, entered in `core/licences.toml` (8.4) | Yes, credited on the map, on the owner's message of 27 December 2026 that hands uncertain choices to the builder. One commit takes it out | Taken on the owner's word |
| 3 | A drawing made from a recorded volume or area at a drawing proportion (7.3) | Yes, each with its sentence, behind `Recorded sizes alone` | The plan's |
| 4 | A steady hand goes on past one level after 900 ms (6.1) | As today. The tuning sheet changes it | The plan's, tuned by the owner's hand |
| 5 | A country's trade on the world map (8.4) | The United States, from EIA, in a lane of its own. Brazil stays out until Comex Stat's licence is clear | The plan's. Brazil: the owner's |
| 6 | The rail or the chips (6.5) | Chosen on the build at the end of phase 4, and said in the hand-off | The plan's, and the owner's to turn |
| 7 | The tour plays when asked (6.8) | A button | The plan's |
| 8 | Blur behind floating controls (7.5) | Where frames hold, and solid paper elsewhere | The plan's |

Decision 2 touches a stop condition of `CLAUDE.md`, a licence outside the listed families, so the owner was asked first.
The other seven touch none.

## 15. Left out on purpose

A turning globe. Satellite pictures and street maps. Live prices and feeds. Sound. Haptics, which Safari on a phone
gives a web page no way to make. Particle effects and counting numbers. A fifth site. A statement of reach feeding a
run. Any change to Postdoc.

## 16. How it came out

Written as each phase closes.

### Phases 0 to 2: motion

- Views open and close under the hand (`src/atlas/site/passage.ts`), with one set of springs (`src/lib/motion.ts`). Things
  that stand in two views travel between them, and a unit goes from its place on the flowsheet to its place on the ground
  (`carry.ts`).
- The modules `twins.ts` and `posters.ts` named above became part of `passage.ts` and `UnitView.tsx`.
- The tuning sheet's address is `/?tune#/`, since the part after `#` belongs to the views.
- Soft ends stand on the map. The sheet and the layout hand their ends to the passage. Coasting works on all three.
- **A fault found on the way.** One flick crossed two levels in about half of the runs. The page paused for more than 200 ms
  while a view mounted, and the rest of the flick then read as a new one. A run is now timed by its events' own clock, and a
  run that dwindles after it opened a view stays one run (`src/lib/gesture.ts`). The case `site-one-push` holds it.

### Phase 3: where things come from and go

- Each site has a `reach` list in the directory, edition 2026-12-27.3, and each entry names one of the site's statements.
  What the documents gave:

| Plant | Comes in | Goes out |
|---|---|---|
| Jewell | Corn, by road and by rail. Said in words | Ethanol, by road and by rail. Where it goes is an open question |
| Costa Pinto | Bagasse from cane milled for sugar and ethanol. Said in words | Ethanol to Europe, 2016 to June 2024. The company's ethanol to the United States, by August 2021 |
| Panipat | Rice straw from yards in Karnal district, November 2023, and from farmers in the vicinity | No destination named, an open question |
| Sarina | Molasses from the Burdekin, a stretch on the map | The company's ethanol to Melbourne and Kwinana by sea. Most of its fuel ethanol to petrol stations in Queensland and dunder to Oonooie, both in words |

- A place's point stands in the directory with `onGround` where the map's own ground names it, and with a `note` where the
  dot is openFerment's choice. `pnpm check:state` holds each entry to one of the two.
- On a phone the plant's panel folds to its head while the map shows the routes.
- Ports move to phase 5, with the rest of the ground.

### Phase 4: a steady hand, and one hand's graphics

- The rail lies along the foot of the glass, between the two chips. The right edge holds the panel and the flowsheet's
  own reading, and a line that reads from left to right matches the crumbs above it. The chips stay as the rail's two
  ends, each with the name of what is next (decision 6).
- A press on a stop beyond the step passes the step by. From the map to the inside of a column took 1.4 s in the case
  `rail-flies`. A phone shows the eight levels as dots in the crumbs' card, since a finger already zooms by pinching.
- The card has its three sizes. Each opens at its own width of ground and folds 12 % further out, so a card between two
  sizes holds still. Beside an open card, a route whose words have no clear place keeps its dot alone.
- The board's blocks land one after another from the same number the hand moves, forwards and back (`board-arrives`).
- Type stands at 12, 13.5, 15, 17, 22 and 28 px, corners at 6, 10 and 14 px, on the map and under it.
- The rail's open paper is blurred. The buttons that stand on the map all the time keep solid paper, since a blur over a
  moving map is drawn again in every frame.
- Every pair of text and paper measured on eight pages passes 4.5 to 1 in both themes.
- The signs for rail and ship are drawn and wait for a place that needs them.
- **A fault found on the way.** On glass too short for the whole board, a turn back during a passage scrolled the board
  underneath, and the view stood still under the hand. While a hand holds a passage, each turn is the passage's
  (`SiteStage.tsx`). The case `pass-turns` now runs on glass 640 px high.

### Phase 5: ground

- The map has shaded relief, a shelf of lighter water along each coast, 298 ports, growing land for maize, sugarcane and
  rice, and the United States' five largest destinations for fuel ethanol in 2025. The `Show` menu puts the land and the
  trade away one by one. In a project and while two plants are compared, neither is drawn.
- `scripts/atlas-land.py` cuts all of it. It runs by hand, with its three readers of its own, and checks the large file
  against its publisher's hash. Relief takes 110 kB in all, growing land 62 kB, trade 1 kB, ports under 10 kB.
- From the height of the world the three crops stand together in one green. Nearer, the crop of the plant in hand stands
  alone, then fades as roads take over at the height of a town. The key's four greens fade with it, so key and ground agree
  at every height.
- A trade lane bows northward. The shortest way over the globe from the United States to India leaves this map at its top
  edge.
- **A cost found and paid.** Drawn afresh in every frame, relief, land and shelf tripled the frame time of a zoom into
  Jewell. They are now printed together on a sheet a little larger than the glass, ahead of the hand, and a frame moves the
  sheet without drawing it (`Plate` in `ground.ts`). At one pixel of the screen for one of the page, 95 frames in 100 take
  17 ms, as before this phase. The longest took 50 to 67 ms, over the budget of 33. At two for one, on this container's
  software renderer, 95 in 100 take 117 ms against 100 before. A machine with a graphics chip is unmeasured.
- On a phone with a plant's panel open, the strip of map left has no room for the key and its credit, so the land waits
  until the panel folds.
- Brazil's lane stays out, as section 8.4 says.

### Phase 6: drawn from the record

- **The rules** stand in one file, `core/openferment_core/engine/drawings.py`, each with its note, and travel with the
  preview as `sizes[].drawing`. A vessel stands at one and a half times its width, an exchanger's shell holds its recorded
  area in tubes of 19 mm, and a pump is one of three pictures. Each drawing prints its sentence and hatches the side a
  rule worked out (`cutaway-says`).
- **What the records gave.** `corn` sizes 52 of 71 units: 3 as recorded, 22 vessels, 8 exchangers and 19 pumps.
  `sugarcane` sizes 28 of 54, 19 of them without the pumps. Section 7.4 expected 32. `cornstover` sizes 17 of 68.
- **Go for two, as section 7.4 set it.** `corn` (73 %) and `sugarcane` (52 %) stand up. `cornstover` (25 %) lies flat with
  its worked-out sizes. Turning the plan 18 degrees keeps heights and widths true to one scale bar, so a ruler works on
  the picture (`layout-sizes`).
- `Recorded sizes alone` is one switch for the layout and the unit. It gives back the views of `ADR-022` as they were
  (`recorded-alone`).
- **Flow.** Marks run along every stream with a mass in the Flow reading and along the main route in the Process reading,
  at three speeds by thirds of the mass flow in view, at most 40 at a time. They rest under a hand, during a passage, in
  a hidden tab and with motion reduced, where arrowheads stand (`flows-rest`). Frames above 22 ms on average for half a
  second stop them for the session (`flows-yield`).
- **Left out.** The pulse round a utility loop in the Heat reading: the model's sheet draws no loops, and the project's
  workspace, which does, stays as it is.
- **A cost.** The first two frames of the way from process to layout take 50 to 66 ms on this container's software
  renderer, over the budget of 33. They took 33 and 18 with the flat layout. The rest run at 17.

### Phase 7: the way down, and the finish

- **The tour** plays nine stops in about 35 s: the world with every place the documents name for the plant's ethanol, the
  region with its growing land, the supply, the process, its best-sourced step, the model lit for that step's job, a unit
  at its recorded size, its inside, and the process again. Each stop is an ordinary address, so a person who takes over
  stands where they are (`tour-plays`, `tour-hands-over`). With motion reduced it is nine stills (`tour-stills`).
- **Its lines are made from the directory and the model's record.** Where a plant's documents name no destination, the line
  says so. No line is written for one plant.
- **A departure.** The regional card is one large button, so the tour's own button stands at the foot of the map beside it,
  and in the plant's panel. While the tour plays, its bar takes the place of the rail and of the chips.
- **Two plants, linked.** A job under the hand is lit in both lanes. A push or a press opens it at both plants side by side,
  each with its own documents, out of the job's own column and under the hand. A push out returns (`lanes-linked`). A press
  on a step used to leave for one plant; that way on now stands beside each side, as `Open this step at` and its name.
- **Found on the way.** A plant's outlined name could not be read in the dark theme, on the comparison too. Many studies at
  one point stood in a row and ran off a phone's edge; they now part into a cluster.
- **One notch opened a whole level.** A mouse's notch is taken in a few frames, and the speed read across those frames made a
  flick of it. One notch now shows what is next and gives it back, and two open it (`pass-notch`). A busy machine found
  this: its notches arrived one at a time.
- **The audit** has a section for this work, `docs/INTERACTION-AUDIT.md`, "Field to market".

### The review of the whole branch

Four readers went over the branch in parts (motion, screens, truth, service and records), and each finding was held against
the running app or the code by another. Of 37 findings 36 held. All are mended, and these are the ones a person would have met:

- **The map drew itself without end while nothing moved**, about 45 times a second, until each plant had been chosen once.
  It now draws nothing at rest (`map-rests`).
- **Two fingers held still let go by themselves** after 140 ms. The view now waits for them to leave (`touch-holds`).
- **A press on a block on its way back** changed the address over a view that went on closing. It turns and opens
  (`pass-pressed`). A press on a stop during a coast was lost to the coast (`unit-flies`).
- **The way back.** The levels are read from the browser's own history, so `Back` after a tour gives the map, and the rail's
  `Step` gives the step a person came by.
- **The tour** went on when a person pressed the browser's Back, jumped to another stop when the model arrived late, spoke of
  green land while that layer was off, and stood on another view of the world when started from a plant's panel
  (`tour-plays`, `tour-hands-over`).
- **The linked lanes took keys from the search field**, and a wheel that scrolled to a list's end closed the job
  (`lanes-linked`).
- **Words.** A document that speaks of a company's ethanol is now drawn and said as the company's, and `check:state` holds
  that. The dot for Kwinana stands at Perth, the nearest port on this ground, and its note says so. A label on the layout
  could read "null". An evaporator of several effects is drawn as one vessel, and its sentence says that its volume is their
  sum. The ports' file names its edition, the hashes of what it was made from and what was changed.
- **On a phone** the note about the service and the way in covered the map's key (`foot-reads`).

The size, against `bff9dff`, each file compressed: the entry script 30.0 kB more with the directory's growth in it, the
model's stage 6.8 and the styles 2.8, about 40 kB of the 45 set aside. The map's own data load apart, 35 kB.

Section 11 names checks under names that changed or went unwritten. `site-one-push` stands for `pass-one-flick`. No case
named `reach-apart` was written; the directory's rules in `check:state` and the case `area-as-stated` hold its substance in part. A lint
on durations and one on the published lane were not written, and a few short fades in the styles keep times of their own.

### What stays unproven

- No trackpad, phone or tablet was in reach. Every gesture here was played by a script in Chromium. How it feels is the
  owner's to say, with the tuning sheet at `/?tune`.
- Safari and Firefox were not tried.
- The longest frames stay over the budget of 33 ms on this container, which draws without a graphics card.
