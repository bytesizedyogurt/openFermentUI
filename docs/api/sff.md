# SFF in openFerment

The PISCES Standard Flowsheet Format (SFF) is how a flowsheet travels in and out of openFerment
(ADR-003). This page is the contract: the schema version, the record openFerment keeps for a
file, what openFerment adds to a file it writes, and the routes. The code is
`core/openferment_core/engine/sff.py` (the service) and
`core/openferment_core/workers/sff_toolkit.py` (the toolkit, in the Proforma worker).

## The toolkit and the schema

- The toolkit is vendored unmodified at `core/vendor/pisces_sff/`, commit
  `e236e3250414f45cf9fd7b8b854f1afc67fc2cad` of
  [pisces-standard-flowsheet-format](https://github.com/sustainability-software-lab/pisces-standard-flowsheet-format)
  (MIT), recorded in `core/licences.toml` (`[vendored.pisces_sff]`).
- **Schema 0.2.4.** openFerment writes files at 0.2.4 and checks every file against the 0.2.4 schema and the toolkit's
  semantic checks (`core/vendor/pisces_sff/validate/sff_checks.md`), whatever version the file declares. A record
  stores both: `sffVersion` (what the file says) and `validation.schemaVersion` (what it was checked against).
- The toolkit imports BioSTEAM, so it runs in the Proforma worker only. Validation, scoring and export are worker ops
  (`docs/api/workers.md`); reading a file's graph is plain JSON, in the service.

## The record

`SFFFlowsheet` (`core/openferment_core/models.py`). Every field below the file is computed:

| Field | What it is |
|---|---|
| `id` | `run-<artifact id>` for a run's export; `sff-<first 16 hex of the file's sha256>` for any other file. The same file kept twice is one record; a run exported twice is one record |
| `origin` | `run` (exported by openFerment from a run of the project), `library` (the file's sha256 is one of the toolkit's reference flowsheets at the pinned commit, whichever route it came by), `imported` (any other file, uploaded or fetched by its address) |
| `title` | the file's `metadata.process_title`, else its named feedstocks and products (`Corn stover → Ethanol`), else the file's name |
| `source` | where the file came from, in words: a run's export says `exported from run <artifact id> of <flowsheet id>`, or `of train <train id>` for a train run; an uploaded file `the file <name>, imported`; a file fetched by its address `the file at <address>, imported`, with `served from <address>` before `imported` when a redirect led to another address; a reference flowsheet the toolkit's own words, followed by `fetched from <address>` (and `served from <address>`) when it came by its address |
| `sha256`, `bytes` | of the file as it came; the file is kept byte for byte (`GET …/file`) |
| `validation` | `valid` (no schema failure and no error-severity check failed), `summary` (every result counted by severity and status), `findings` (each result that did not pass: check id, severity, status, message, path) |
| `completeness` | the toolkit's completeness report: `score` (weighted over every scored criterion), `representableScore` (over the criteria the file's own version can state), per category and criticality, each criterion with what it found missing, the re-execution route it found, and the toolkit's text rendering |
| `tags` | each tag the toolkit knows: earned, declared, blocking. `reproducible` is never evaluated (`earned: null`): earning it runs the toolkit's conda harness, which openFerment does not run. openFerment's replay check is the verification that counts (ADR-003) |
| `graph` | what the UI draws (below); left out of a listing |
| `runArtifactId`, `libraryId` | the run a `run` record was exported from; the reference id (`SF_BST_15`) of a `library` record |
| `url` | the https address a file fetched by its address came from, as the person named it (below); null for every other interface |

A file that fails validation is kept, with its findings. Seventeen of the toolkit's eighteen
reference flowsheets declare SFF 0.0.3 and fail the 0.2.4 schema gate; refusing them would
refuse the toolkit's own corpus. A file is refused only when no graph can be read from it: not
UTF-8, not JSON, or not an object with a list of units and a list of streams (422), or larger
than 16 MB (413).

## A file by its address

`POST /api/flowsheets/import-url` takes `{"url", "by"}`: the public https address of an SFF file and the person who
names it (`engine/sff.py` `import_url`). This route is the only interface that fetches a flowsheet by its address: the
address is a person's to name, and the `flowsheet_import` tool takes a reference file's id only, so no model, over the
loop or MCP, has the service fetch an address. The service fetches the file the way Intake fetches a document
(`literature/collectors.py` `fetch_file`), with the collectors' manners: the throttle (at most two requests a second,
shared with every collector), the User-Agent naming the project and, when `OPENFERMENT_CONTACT` is set, somebody to
write to, a timeout of 20 s on connecting and on each read, and one retry on a 5xx. The whole exchange, from the
host's resolution through the TLS handshake and the headers to the file's last byte, is held to 120 s. Each of these
is a setting.

- **https only.** The address must be https and name a host; one that names a user or a password is refused too, since
  the record stores the address as its source. A redirect is followed to another https address only, held to every
  rule here, at most five times.
- **A public address alone** (D10's amendment at C.6). Before connecting, and again for each
  redirect's address, the host is read as an address when it names one by its digits (a dotted
  quad, an IPv6 address, or a short or numeric form such as `127.1` or `2130706433`, read as the
  system reads it), and resolved otherwise. The fetch is refused when any address the host names
  is loopback, private, link-local, multicast, reserved, unspecified or otherwise outside the
  public internet, as Python's `ipaddress` module decides, IPv4 and IPv6 alike, an IPv4-mapped
  IPv6 address read as its IPv4. The request then goes to a checked address by its digits, with
  the host's name in its Host header and as the TLS server name its certificate is checked
  against, so a second resolution cannot move it; the service connects itself, with no proxy.
  This narrows what the service reaches and adds no host to any list.
- **Streamed under the size an import takes.** The body is read as it arrives and refused once it
  passes 16 MB (for an uncompressed body, as soon as the host states a larger length), before the
  rest is read; a compressed body is held to the size it decompresses to.
- **Fixture mode.** With `OPENFERMENT_FIXTURES` set the network is refused, as every collector
  refuses it there, in the collectors' words.
- **Saved as an uploaded file is.** The bytes are read, checked by the toolkit in the worker, drawn and kept byte for
  byte with their sha256, under the same rules: `origin` is `imported`, or `library` when the file hashes as one of
  the reference flowsheets; `source` names the address (for a reference flowsheet, its own words followed by `fetched
  from <address>`) and `url` holds it. The address is saved whole, its query included, in `source` and in `url`, so a
  person names an address that has no secret. The same file saved again is the record already held, whichever address
  served it, so the same address serving the same bytes twice is one record; of two imports of one file in flight
  together, the first keeps its record and the second answers with it.

Each refusal is said a person reads: 413 for a file past the size; 422 for an address that is not https, that names a
user or a password, or that names an address outside the public internet (a redirect to any of these included), for
the network refused in fixture mode, and for a file no graph can be read from (the check's words, or, when the address
served something that is no JSON, what it served: `the address served an HTML page (text/html), and an SFF file is
JSON`); 502 when the host name could not be found, the host refused the connection, could not be reached, or was not
read in time, or it answered an error; 503 when the worker could not check the file. The log keeps each failure's
exception in its own words. A refused request saves nothing. The guard's list of hosts the service answers to is
unchanged: the fetch is outbound.

## The graph

`SFFGraph`: units as nodes, streams as edges, read from the file. `"None"` in a stream's
`source_unit_id` or `sink_unit_id` is the toolkit's boundary sentinel (check C-01).

- `nodes`: every unit, with its `unit_type`, the simulator class the file names
  (`design_simulation_method` up to " on "), and `rank`, its column when drawn left to right: a
  depth-first walk from the units the feeds enter sets aside the streams that close a recycle,
  and each unit stands one column right of the furthest unit feeding it.
- `edges`: every stream from one listed unit to another, with its total mass flow.
- `feeds` and `products`: every stream entering from or leaving to the boundary, with the unit it
  enters or leaves, the display name the metadata gives it (feedstocks and products named in
  `metadata`), its mass flow and its price.
- `dangling`: streams that name a unit the file does not list; counted, never drawn. A stream with both ends at the
  boundary is neither drawn nor counted (the toolkit has its flows at zero).
- Units: mass flow in kg/hr, price in USD/kg, read in either style a file writes them (a bare
  number under `quantity_units_global`, or an inline `{value, units}` in files of SFF 0.0.6 and
  before). A value stated in any other unit is left out, never converted.

## The sheet

`GET /api/flowsheets/{id}/sheet` answers `FlowsheetSheet` (`engine/sheet.py`): the record drawn as an engineering sheet, every value the file
states placed on the unit or stream it belongs to, and the outputs of the run alongside it when the run is held. Nothing is simulated and no
worker starts. A record never changes, so its parsed sheet is saved in memory. Both styles are read: 0.2.4's bare numbers under
`quantity_units_global`, and the inline `{value, units}` of 0.0.6 and before. A unit of measure is shown as the file writes it. A design
input the file writes as a bare number takes the unit BioSTEAM's source counts it in, for that class of unit and in a file BioSTEAM wrote
(`docs/api/runs.md`, Design inputs); `unitBasis` says which of the two a unit is, and a file of another simulator claims none.

- **Refs.** Everything on a sheet has a name the trace, the probe, a pin and a citation use:
  `unit:<id>`; `unit:<id>:<group>.<key>`, with group `input`, `result`, `utility`, `cost` or
  `derived`; `stream:<key>`; `stream:<key>:<field>`, with field `massFlow`, `molarFlow`,
  `volumetricFlow`, `temperature`, `pressure`, `enthalpyFlow`, `price` or `component.<name>`;
  `run:price.<key>` and `run:outputs.<key>`; `area:<id>`; and `loop:<agent>`, with
  `loop:<agent>:load`, `flow`, `supply`, `return` and `flow.<unit id>`. A stream's key is its id, or
  `#<index>` (its place in the file) when the id is empty, repeated or itself written `#<number>`. A ref names no record; the
  request does. A component's flow is worked out when it is asked for and is not listed in `values`.
- **Units.** Each has its symbol, its area, its values with their units, its reactions, its cost totals and, where the
  record says it, its `duty`: the heat added to the process, positive when heat goes in, with a note saying how it was read.
  A unit whose own streams deny that its utilities' heat reaches the process is given no duty. Its `heat` tells the same
  heat by the way it goes, in kJ/hr and each without a sign: `taken` from the heating utilities, `given` to the cooling
  ones, and `passed` between process streams where no utility is on the unit (what a heat exchanger network spares, or the
  duty of an exchanger with a stream on either side). A column takes and gives at once, so its `duty` is what is left of the
  two. What the units take adds up to the loads of the heating loops, and what they give to those of the cooling loops with
  the users the loads leave out; `passed` is in neither. Where the file gives one id to two units, the second is `<id>#2`,
  both have a `note`, and the streams, which say the id only, are on the first: each unit's utilities, costs and
  values are its own, no parameter sets either, and no stream confirms them.
- **Areas** come from the hundreds of the unit ids (`Area 400`), a unit with no such number joins the area all its connections lead to, and
  the rest are in `Site and shared`. The labels are openFerment's; the file states no areas.
- **Recycles** are the groups of units that each feed the others, with the streams that close them.
  **The main route** follows back from the named product by the widest mass flow entering each unit.
- **Findings** are the validation's, set on the units and streams their paths name, and one of the sheet's own:
  `INPUT-LIMITS`, an error on a unit that has an input at a value no unit of its class can have. The value itself says
  it in `impossible`.
- `settable` on a value is the run parameter a scenario may set for it. A record with no run alongside it has none,
  and `notRunnable` says why.
- **Loops** (`loops`) are the heating and cooling loops, below.

### The loops

`engine/sheet_loops.py`. Every heating or cooling agent of the file that two or more units use, or
one unit supplies, is a `UtilityLoop`. The supplier sends the agent out and each user returns it,
warmer from a cooling loop and cooler from a heating one. An SFF file writes a duty on each unit and
draws no pipe, so each number is read from those duties and from the supplier's own streams.

| Field | What it is |
|---|---|
| `id`, `label`, `kind` | the agent, its name, `cooling` or `heating` |
| `supplier`, `supplierWords` | the one unit that supplies it (null when the file names none, or several), and what the file writes on it |
| `users` | largest first, each with its `duty`, its `share` of the counted load, its `flow`, `counted`, `saves`, `returns` and `words` |
| `load` | the duties of the counted users in kJ/hr, added up, less what a heat exchanger network saves; `closes` says whether that gives back the total written on the supplier to one part in a thousand |
| `supply` | the temperature the file states for the agent |
| `return` | the temperature of the stream the supplier drains from the returned agent (a tower's blowdown) |
| `flow` | the load over the change in molar (or mass) enthalpy between the stream that makes up the losses, which enters at the supply temperature, and that drain |
| `words`, `limits` | how it was read, and what the file leaves out |

`flow`, each user's `flow` and a checked `return` are given only when the flow they imply equals the
flow the file states on the supplier to one part in a thousand; else `limits` says by how much it
misses or which statement is lacking. With no enthalpies to check it, a `return` is given alone and
its trace is `recorded`. A user the supplier's total leaves out stays in the list with `counted`
false, no share and no flow. Each value of a loop has a trace like any other.

A supplier may use a second agent to give away the heat of the one it supplies, as a chilled water
package gives its loop's heat to the cooling water. Where its two duties cancel to one part in a
thousand and it writes no third, the heat of a unit on the first loop is on the second as well: the
probe says by which supplier, and a trace of the second loop's load reads through to that unit.

BioSTEAM's `SteamMixer` puts its steam into the process. Such a user has `returns` false, and its
duty's trace gives back what the package writes there: the enthalpy of the steam and of the process
water it takes in, over the share of the agent's heat that reaches the process.

A `HeatExchangerNetwork` passes heat between the plant's own streams. BioSTEAM writes on it the new demand less the
units' own, so what it saves is under a turned sign: that user `saves`, its duty is taken off the load, and it has no
share and no flow. A duty in another unit of heat (kW, MJ/hr, BTU/hr) is converted for the sums and shown as the file
writes it. One in a unit the reader does not know stands as written, its trace says so, and no loop and no balance
adds it up. In a file BioSTEAM wrote, a duty's sign says who gives the heat. A positive number among the things a unit
makes is an amount given out, and one for cooling that another simulator writes among the things a unit uses is an
amount used.

## The trace

`GET /api/flowsheets/{id}/trace?ref=` answers `ValueTrace` (`engine/sheet_trace.py`): where one value
comes from. `standing` is one of four:

| `standing` | When |
|---|---|
| `derived` | a relation over other numbers of the record gives the value back to one part in a thousand; `equation` holds it in symbols and with its numbers, and `residual` its distance |
| `solved` | the run's solution gave it (the solved price: the cash-flow solve is where the evidence ends) |
| `given` | an input of the run, with its origin, or a statement of the file such as a feed's temperature |
| `recorded` | the file states it and nothing here gives it back; `ends` says where the evidence stops |

A relation that does not close is never the `equation`: it is under `alternates` with its distance, and the value is
`recorded`. `contributors` are the operands, each with its ref and the unit or stream to mark; `share` is the part a
value has in a larger one of the same kind, `{of, share, words}`: a unit's use of a utility, or a duty one utility
carries, in its loop's counted load (where the agent gives more heat than reaches the process, the share is of the
heat it gives, and the words name both), and a unit's installed or purchase cost in the sum over the units the file
prices; `gap` names what the record lacks with words to search for it; `usedBy` the values whose own trace names this
one; and `settable` the run parameters, `input` when the value depends on one by steps that close and `same-unit` when
it only is on the same unit or stream.

The relations are an exchanger's duty by its streams' enthalpies and by U·A·LMTD, a heater's or
condenser's against its utility with the utility's stated efficiency, a column's duties, a pump's
power, the mass, component and enthalpy balances of the units a stream joins, a utility's supply
against its users, the cost correlations and totals, and the run's economic outputs that close.

## The probe

`GET /api/flowsheets/{id}/probe?a=&b=` answers `ProbeResult` (`engine/sheet_probe.py`): how two refs relate. A value
is on its unit or stream.

| `relation` | When |
|---|---|
| `series` | the streams run from one to the other; up to four ways, shortest first. Two areas with streams both ways and no one recycle holding a unit of each read `series` too, with ways in both directions |
| `recycle` | they run both ways, within one recycle |
| `parallel` | neither feeds the other, and their branches part at `split`, meet at `join`, or both; `branches` set side by side what both state in one unit, and `branchWords` says so when nothing is |
| `shared` | no stream joins them, and both use one heating or cooling utility, or the traces of both values depend on one input |
| `none` | the record shows nothing; `noPath` is `disconnected` when every stream near them is resolved, `missing-data` when a stream names a unit the file does not list, a unit touches no stream, or a utility's pipes would be the tie |
| `same` | both are on one thing |

`loop` names the heating or cooling loop two units both are based on, `{id, label, words}`, whatever else relates
them; where they are on none together, the one their heat meets in because a supplier hands its own loop's heat
on. A loop is an end too: alongside a unit on it, or one whose heat reaches it that way, the answer is `shared`,
alongside another loop the units that are based on both, and alongside anything else the streams to the nearest unit
on it.

Utilities are duties on units in an SFF file, and `limits` says that their pipes are not drawn. Nearly
every unit of a plant draws electricity, so it is listed in `shared` and is no relation by itself. Two
equal numbers are never one.

The tools `flowsheet_sheet`, `flowsheet_trace` and `flowsheet_probe` answer the same, and a value they
give is cited as `sheet:<record id>:<ref>` (`docs/TOOLS.md`).

## Influence

`GET /api/flowsheets/{id}/influence?of=&on=` answers `Influence` (`engine/sheet_influence.py`):
whether one thing affected one value of the record. `on` is a ref that names one value. `of` is any
ref of the sheet, or one of these:

| `of` | What it names |
|---|---|
| `run-input:<parameter key>` | an input of the run, as its parameter panel keys it |
| `component:<id>` | a chemical of the file |
| `context:<id>` | a context record of the project: a site, a district, a city, a watershed, the weather, a region |
| `reference:<key>` | a general reference size (`engine/scale_references.py`) |

`steps` are three, always in this order, each `yes`, `no` or `unknown` with its words, its refs and,
for the last, the runs:

| `kind` | `yes` when |
|---|---|
| `connected` | the value's trace names it, a loop holds both, or the file's streams run from it to the value |
| `used` | the model read it for this value: an input of the run, set or left at the package's value, or a value of the file, that the trace reaches. A fixed input counts. For a chemical, a stream the trace names carries it, and the words name the property package |
| `demonstrated` | two runs of this project, both solved again, differ in it alone and the value moved |

`tested` is what those runs tried, as fields: `input`, the one input they differ in, with its ref and its name; `moved`, whether the value asked
of moved, held still (`no`) or is left open (`unknown`), with `leftOpen` for what leaves it so; `runs`, the pair told in words, each with its
value of the input and what it gave; and `here`, whether the open run is one of that `pair`, is in `another` pair of the same input, or is
`outside` them all, with `why`. A question about a whole unit is answered by the input of it the runs changed, and the verdict's title names that
input. `tested` is null where no two runs can be set side by side.

What stands upstream went into the solution of the whole plant, so it is `connected` and `used` stays `unknown` until
the trace reaches it. A relation that only balances a flow against its neighbours says nothing about which was set
first, and leaves `used` `unknown` too, as does a second way the trace holds a number against. A unit's duty and its
one utility are one heat when they are the same number, and are answered alike.

Streams and loops carry material and heat. A price, a cost or a term of the cash flow is tied to a flow
or a duty by a trace or a pair of runs alone. A unit the supplier's total leaves out of a loop is tied to
nothing by it: the file does not say what supplies that unit. One whose heat reaches the loop through a
supplier of another loop is tied to it, and the words give each step.

A value that is an input itself is held, and `used` is `no` for what stands upstream, when the run set
it, or when a run solved again left it alone and reads the package's own value. A unit may work such a
number out as the plant is solved, as an evaporator does its vapour share, and then the answer says so and
leaves the step `unknown`. So does an imported file, which states the input and names nobody who set it.

Runs are paired when they are of one engine, plant and configuration, on the same versions, and every input they were
given is the same but one, an input set to the package's own value reading as left alone. A run that was given a value
its input cannot have is left out of every pair, and the words name the run, the input and the value: the simulator
answered it, and no plant is behind the answer. A pair is `runs[]` rows: the first of a group has `against` null, and
each other names the run it is set `against` and its `change`, its value less that run's. Up to twenty pairs are read
and six listed, those that show the value move first; pairs left unread are counted, and with any unread a value that
held still stays `unknown`. A value moved when it changed by more than one part in a hundred thousand, and held still
when it came back the same to one part in 10¹², which two runs solved alike give for a number the input has no part
in. A change between the two is said with its size and settles nothing. Runs that change the input together with
others are left out and counted in the words.

A run that set nothing is read as the package built the plant, and any other is solved again. Solving again moves
recycles and the duties on them by itself, by any amount, so a pair that mixes the two shows no effect however far the
value moved. Where two runs solved again differ in the input, they are the evidence, and the words say that the run
read as built is in no pair. Where none do, the mixed pair is listed, and `missing` asks for one more run alongside
the one that was solved again. One run stands for each value of the input: one solved again before one read as built,
then the one that set it and the fewest others.

A loop's load can hold while its parts move against each other. The step is then `no`, for the load came
back the same, and the words give each part that moved, with what moved behind a supplier that hands its
own loop's heat on; the verdict stays `used`, and nothing is missing.

A size of a unit's design (a height, a wall, an area) is worked out by BioSTEAM once the streams are solved, so no
stream carries it on: `connected` is `no` alongside a duty or a flow. Alongside a cost it is `unknown`, since the file
does not say which sizes each cost depends on.

`verdict.standing` is one of five:

| `standing` | When |
|---|---|
| `demonstrated` | a pair of runs shows the value move |
| `used` | the model read it, and no pair shows a change |
| `connected` | something ties the two, and the record shows no more |
| `excluded` | the record rules it out: the runs changed it alone and the value held still over the values tried; the value is itself an input that is held; no stream has the chemical; or, for a context record or a reference, the run's whole parameter list names nothing of its kind and the file states the fixed values that stand where such a reading would enter |
| `unknown` | the record does not say |

A context record is never excluded for an imported file with no run alongside it: the inputs its model read are not
known here, and `missing` names that run. Nor is a place, when the trace of the value lists a price or a make-up of
the feedstock that a person set and whose source names no place: `missing` asks for that source. For a watershed the
words list the water that arrives from no unit of the file and the water that leaves to none, and the file does not
say whether one comes back as the other.

An input of the run whose source names the context record is the link, and the steps are then answered
for that input. `lastVerified` is the last step the record establishes, and `missing` what would settle
the next one.

## Scales

`GET /api/flowsheets/{id}/scales?ref=` answers `ScaleLadder` (`engine/scales.py`): the views, wider and
closer, that hold something for one thing on the sheet. `ref` is any ref of the sheet; an empty one is
the plant. It answers in well under a second, and the service reads the property tables in the
background when a sheet is opened, so that the first ladder is as quick as the rest.

A ladder has up to four `paths`, each with the question it answers. `site` goes outward; the other three
go inward from the sheet.

| `path` | Its stops, by `view` |
|---|---|
| `site` | `sheet`, `fence`, the project's context records (`map` or `context`), then `atmosphere`, `earth` and `sun`, by their span |
| `construction` | `vessel`, `internals`, `wall`, and a `material` stop with a typical crystal of the metal; the metal's name has its own `material` stop where the path has no wall or no crystal is kept |
| `contents` | `stream`, `constituent`, `molecule` |
| `calculation` | `calculation`: a value and what it is worked out from, four steps in, at most forty values |

A unit is looked into through its largest outlet, a value through the unit or stream it is based on, and a loop
through its supplier. `parent` names the stop one step nearer the sheet. `skipped` lists what a path lacks for this
focus, each with its reason, and a path with no stop is missing from `paths` and has its reason there.

A stop has a `span` only where a length is known, and `basis` says whose it is: `recorded` by the file,
`derived` from the file's numbers, `defined` by a standard, or `stated` by a source the stop names (the one a
person kept a context record from, or the open database's entry behind a crystal). Its `words` say what the
length runs between. A stop without one is a schematic. `standing` says whose picture it is:

| `standing` | What it means |
|---|---|
| `record` | read from this record |
| `context` | a context record a person kept (`docs/api/studies.md`), with its source, date and scope |
| `reference` | the same for every project, and the stop says so |
| `representative` | a typical structure of a material the record names; no sample of this vessel was looked at |

`features` are sizes inside a stop, `facts` what it states, each with the ref of its sheet value where it
has one, and `data` is what the view draws, told apart by its own `view`.

### How a length gets its unit

A file's length goes to metres through the unit the file writes. Some lengths are written as bare numbers, and a bare
one is used in two cases only, with the reason in its `words`:

- **A check on the record's own numbers proves a unit.** The volume of a vessel comes back from its length
  and diameter in feet, or the weight of a column from its height, diameter and wall in feet and inches
  with a steel density BioSTEAM holds, each to one part in a thousand.
- **BioSTEAM's source states what the number is counted in.** A column's `tray_spacing` is in millimetres
  and its `weir_height` is a fraction of that spacing (`units/distillation.py`; `docs/api/runs.md`, Design inputs).

A spacing that is missing, one no column can have and one whose unit is unknown are three things: the body's
`noSpacing` says which, `skipped` says why, and no tray is drawn from any of them.

Every other bare length is left out, and `skipped` gives the number the file writes. A unit with volumes or
areas and no length is a schematic whose `skipped` counts them and names the largest. A column's tray
spacings and the clear heights at its ends are given when they add up to the recorded height by the
package's own relation, which takes 3.28 feet for a metre: the recorded height is the file's, in feet, and
its metres are 0.3048 of them each. A nozzle is named by its stream; `end` is `top` or `bottom` when the stream's
composition is the one the column was asked for there. The record states no height and no bore for a nozzle.

### The fence

`FenceData` holds the feeds, products and wastes with their mass flows, largest first; the utilities bought, sold,
made and used, a use of zero included; the streams drawn with no flow (`still`); and `closure`, the mass in against
the mass out, added up by code. Where the two differ by more than one part in a thousand, `closure` names the unit
most of the difference is at. A product is a stream the file lists as one or gives a price above zero.

`within` holds water that goes round inside. BioSTEAM's `ProcessWaterCenter` writes each water it sends out as the sum
of the plant's own water feeds and draws no stream from the one to the others, so a file shows that water once as
leaving and once as entering. An outlet of the centre is in `within` when one set of the plant's feeds of water only,
and one only, adds up to it to one part in a thousand million; it and those feeds then cross no fence and are in
neither total. Where two sets could be it, the file's own picture stays.

### General references

`engine/scale_references.json` holds the layer heights of the U.S. Standard Atmosphere, 1976, the IAU's
nominal radii of Earth and the Sun, the astronomical unit, an outline of the land (Natural Earth, public
domain, drawn from `src/workspace/scale/land.json`) and two cubic cells of iron from the Crystallography
Open Database (CC0). Each entry has its source, its address and the day it was read. No run reads one.

### One constituent

`GET /api/flowsheets/{id}/constituent?component=&stream=` answers `Constituent` (`engine/constituent.py`),
the same one the ladder's `constituent` and `molecule` stops hold.

- **Identity** is the file's: formula and molar mass. The structure is looked up in the `chemicals` data
  package by the file's CAS number, or by the file's name for the chemical. A chemical found is used when
  its elements and its molar mass agree with the file's; `drawnFrom` says which, or why none is drawn. A
  lump, a polymer's repeat unit or an average composition has no structure here. `registryId` is a CAS
  number: the file's, else the one the chemical was found under, and the ladder's stop says which. Another
  word in the registry's place is given on the stop as the file's own entry.
- **`atoms` and `bonds`** are a structural formula laid out by `engine/molecule.py`: which atoms are joined and by
  what bond. Its angles and lengths are the drawing's own. A salt, a metal's oxide or silica has no separate molecule:
  its structure is one formula unit, and the stop's label, its sizes and `drawnFrom` say so. A sugar the package holds
  as an open chain says that it also closes into a ring.
- **`properties`** are the pure chemical's at the stream's temperature, from tables and from equations fitted to
  measurements, each with its method and the temperature it is at. Estimates from critical constants are left out, so
  a sugar has no liquid density and no size. Yaws' table of boiling points, which marks no estimate as one, is left
  out with them. A melting or boiling point is given where two tables agree to 2 %, or where one table alone lists it;
  a boiling point from CAS Common Chemistry or Wikidata alone has no pressure and is left out. `missing` says where
  the tables disagree.
- **`volumePerMolecule`** is the molar volume over Avogadro's constant, and `size` the edge of a cube of
  that volume, for one formula unit where there is no molecule.
- **`usedBy`** says how the run used it: its share and flow in the stream, the enthalpy balance it is
  counted in, and the property package the file names for the unit. `missing` lists what is not known.

## What openFerment adds to a file it writes

A run's export has one extra block in `metadata`, which the schema admits (`metadata.additionalProperties` is true)
and no check reads:

```json
"openferment": {
  "project_id": "the project the run belongs to",
  "run_artifact_id": "the run's artifact id",
  "origin": "run",
  "flowsheet": "the shelf flowsheet whose base case was written"
}
```

A pureOS train run's block names its train in that place:
`"train": "the id of the train whose run was written"`, and its file's process title is the
train's name.

The export writes the run's base case: a shelf flowsheet's warm plant set to the run's base values (with the price the
run solved on its product), a library plant built afresh and set as its run set it, or a pureOS train rebuilt from the
`train_run` request its run's basis gives and simulated whole as its run simulated it (`docs/api/workers.md`,
`sff_export`). A run saved from one of the shelf's two retired reference entries (a `proforma.reference` or
`proforma_benchmark` artifact) writes no file of its own: the library plant it built (`cornstover`, `corn`) writes the
same package's plant from its run, and the export is refused with a message naming it. A train has no TEA. The schema
the toolkit ships at `e236e32` requires every file's `metadata.TEA_year` (`sff_schema.json`), the year its costs are
reported in, which the exporter reads from the system's TEA (`tea.duration[0]`, `export/_export.py`), and a train run
computes no TEA and no TEA year. While the schema requires the year, the worker refuses a train's file in those words
before it builds anything; a train run stores them as its `sffRefused` (`docs/api/runs.md`, A train run), and the
record waits on the schema leaving the year to a file whose system no TEA prices. It does not write the grid or the
samples. A file openFerment imports is saved as it came; nothing is added to it.

A run of openFerment's own flowsheet (`cellulosic_ethanol_v0`) also has its recipe, embedded as the toolkit's runner
embeds a model's: `metadata.reproducibility` holds the recipe's `load.py`, its `environment.yaml` and its
`extended_metadata.yaml`, each with its sha256, the simulator and flowsheet packages pinned in that environment, and
what ran (Python, platform, package versions); the recipe's authored metadata (source DOI, designers, the organism) is
written alongside it. The toolkit's checks find the recipe present and its digests valid. `exported-from-simulator` is
still not earned: one warning-severity check (UNIT-07, two of the package's facilities attached to no stream) blocks
it, and the `reproducible` tag is never evaluated.

One adaptation, for openFerment's exports only: the toolkit's design-spec registry names design inputs whose values
are thermosteam objects (`NRELEthanolFermentation`'s `fermentation_reaction` and `cell_growth_reaction`,
`MassBalance`'s stream lists), and its JSON writer refuses them, so at `e236e32` it could not write the sugarcane,
lipidcane, oilcane and cane plants. While openFerment exports, the writer also writes a reaction as thermosteam writes
it (equation, reactant, conversion and basis) and a stream by its id; anything else still fails closed, and the
vendored files are unchanged (`workers/sff_toolkit.py`, `_writes_objects`). To be offered upstream.

## The reference flowsheets

The toolkit's eighteen exported BioSTEAM flowsheets (`SF_BST_01` to `SF_BST_18`) and its model registry are never
committed. `core/openferment_core/engine/sff_library.json` names each file at the pinned commit with its sha256, size,
title, declared version and paired model. `fetch` brings one from `raw.githubusercontent.com` at that commit into
`core/data/sff-library/<commit>/` (`OPENFERMENT_SFF_LIBRARY` moves it; git ignores it), and refuses a file that does
not hash as pinned, setting it aside as `<name>.mismatch`. The toolkit's verdict on a fetched file is kept alongside
it (`<name>.checked.json`), keyed by its hash and the schema, so a file is checked once.

```
python -m openferment_core.engine.sff fetch              every reference file, checked against its hash
python -m openferment_core.engine.sff manifest <clone>   the manifest rewritten from a clone at a new commit
```

## Routes

All act in the project the request names (ADR-005).

| Route | What it does |
|---|---|
| `GET /api/flowsheets` | the project's records, newest first, without graphs |
| `GET /api/flowsheets/{id}` | one record with its graph; 404 when the project has none |
| `GET /api/flowsheets/{id}/file` | the file as held (`application/json`, as an attachment) |
| `GET /api/flowsheets/{id}/sheet` | the record as an engineering sheet (above). 404 |
| `GET /api/flowsheets/{id}/trace?ref=` | where one value on the sheet comes from (above). 404; 422 when the ref names nothing on the sheet |
| `GET /api/flowsheets/{id}/probe?a=&b=` | how two things on the sheet relate (above). 404; 422 |
| `GET /api/flowsheets/{id}/influence?of=&on=` | whether one thing affected one value (above). 404; 422 when `of` names nothing or `on` names no one value |
| `GET /api/flowsheets/{id}/scales?ref=` | the views wider and closer that hold something for a ref, or for the plant (above). 404; 422 when the ref names nothing on the sheet |
| `GET /api/flowsheets/{id}/sizes` | for every unit, in the sheet's order: the refs of its governing sizes on the sheet, its count of reactors, shells or columns, and its material. A unit with no recorded size has an empty list. 404 |
| `GET /api/flowsheets/{id}/constituent?component=&stream=` | one chemical of the file, in one stream when `stream` names one by its key or its ref (above). 404; 422 when the file has no such chemical or stream |
| `POST /api/flowsheets/import` | multipart: `file`, `by`. Checked in the worker, drawn, kept. 413, 422, 503 |
| `POST /api/flowsheets/import-url` | `{"url", "by"}`: the file a public https address serves, fetched as Intake fetches a document and saved as an uploaded file is, the address its source (above). 413, 422, 502, 503 |
| `GET /api/flowsheets/library` | the reference flowsheets and which are fetched here; fetches nothing |
| `POST /api/flowsheets/library/{id}` | `{"by"}`: fetched (or found here), hash checked, checked in the worker, saved with origin `library`. 404, 502 (fetch or hash), 503 |
| `POST /api/flowsheets/export` | `{"artifactId", "by"}`: a saved run (a shelf run, a library run or a pureOS train run) exported, checked and saved with origin `run`. 404, 409 in the worker's words (the run's base case cannot be built; for a train run, the toolkit wrote no file, at `e236e32` for want of a TEA year), 422 (no run, or a run saved from a retired reference entry, the refusal naming its library plant), 503 |

## Measured (2026-10-30, BioSTEAM 2.54.0, biorefineries 2.35.1)

- The corn stover reference plant, measured at alpha 2.0's step 4.1 through the retired
  `cornstover_benchmark` entry's export (that path now refuses; the library plant's run writes
  its own file): export 0.3 s, validation 0.1 s, completeness scoring 2.0 s,
  tags 0.1 s after the plant is built; valid; completeness 0.741, representable 0.851 (system and
  TEA settings, 0.157, are the weakest category). `exported-from-simulator` is not earned without
  a reproducibility recipe (MET-07) and is blocked by UNIT-07.
- The reference corpus: `SF_BST_01` (SFF 0.2.3, corn dry-grind) valid, completeness 0.805; the
  seventeen at 0.0.3 invalid under 0.2.4 (the schema gate, among 4 to 10 error findings each),
  completeness 0.627 to 0.734. Every one draws: 54 to 133 units; four (`SF_BST_02` to `05`) carry
  one stream into a unit the file does not list.
