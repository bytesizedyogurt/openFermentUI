"""A run's train, read into the Builder.

    from_run(artifact_id, train_id=None) -> TrainFromRun

A saved run (a `proforma.run`, a `pureos.train_run`, a library plant's `library.run`, or
a `proforma.reference` saved from a retired reference entry) has its stream and unit
tables (`proforma.tables_of`). This reads them into a `TrainSpec` the Builder opens, as
data, and never computes a quantity:

    which units   every unit the product passes through: on the product's path
                  (pureOS's own reading of the path, by pass: `pureos._leads_on`)
                  with the product entering it in the run's stream table, in
                  run order, whose BioSTEAM class (or in-house class) is a
                  catalogue type's, the catalogue's id taking it; a unit off the
                  path, one the product does not enter (upstream of the broth,
                  the fermenter that forms it, a side line such as a blend's
                  other component), one whose class no type holds, or one whose
                  outlets the type's ports do not match one for one, is named in
                  `unmapped` with why, in words
    the inlet     the run's own stream carrying the most product into the
                  train from outside it, a `run-stream` inlet on that run: a stream
                  entering a unit taken comes from outside the train when it is a feed,
                  or its source is no unit taken and no unit the train's own outlets
                  reach going forward in run order (through units it leaves out, a
                  recycle back to an earlier unit read as no part of the train); of
                  those, the one whose product kg/hr the run's stream table has highest
                  (the earlier unit's, then the earlier inlet's, on a tie). The train
                  starts at the unit it enters, a unit taken before that one is named in
                  `unmapped`, and the notes name every other stream entering the train
                  from outside it with its product kg/hr. A run whose streams from
                  outside have no product starts at the first unit taken, on its first
                  inlet
    the outlets   each outlet routed as the run routed it, followed through the
                  units the train leaves out: on to the next unit taken (or, for the
                  last, to the product stream), back to an earlier one (a recycle, when
                  that unit's inlet takes several streams), else to waste; when two
                  outlets lead on, the one carrying the more product goes on and the
                  run's numbers say so (the product's kg/hr as its stream table has
                  them, compared, never made)
    the values    a run of a shelf flowsheet the worker builds case by case
                  (`proforma.run`) gives each unit taken `readFrom` that flowsheet's own
                  unit of the same id: its values are the package's, read in the worker
                  as `model` inputs naming its version when the train runs; a run of a
                  flowsheet built from parts (`custom_train_v1`, its shelf entry's
                  `builtFrom`) is not read so, since the worker reads no unit of it:
                  each unit of the train run its basis names takes that train's own
                  flowsheet unit and named records, and the notes name what a person
                  typed there (§5.R part a, findings 3, 14 and 24); any other run's
                  units stay at their classes' defaults, and what waits, waits
    the product   the chemical the run traced (pureOS's reading of the run) and
                  the product id `thermo.CHEMICALS` names for it; a run whose product no
                  id names here, or that names no product, is refused with a message, as
                  is one naming no chemical set, or with no unit to take; a library
                  plant's run names its plant and no program of pureOS's, so its train
                  names none and builds on the one chemical set pureOS holds

The train's structure is held to `validate` and its refusals are returned alongside it,
for a person to settle in the Builder. Nothing is kept: the Builder keeps the train when
a person saves it.

Rule 1: no number in this file. Every value a unit takes is the package's,
read in the worker, a class's default, a record's or a person's.
"""
from __future__ import annotations

from typing import Any, NamedTuple

from ..models import (
    Artifact,
    TrainFromRun,
    TrainInlet,
    TrainSpec,
    TrainUnitReadFrom,
    TrainUnitSpec,
    TrainUnmapped,
)
from . import catalogue
from .train_spec import ONWARD, RECYCLE, UNIT_ID, WASTE, TrainRefused, validate

# The runs whose tables a train is read from: a library plant's run among them,
# so a train can are based on one.
RUN = "proforma.run"
REFERENCE = "proforma.reference"
TRAIN_RUN = "pureos.train_run"
LIBRARY_RUN = "library.run"
RUN_TOOLS = (RUN, REFERENCE, TRAIN_RUN, LIBRARY_RUN)


class Entering(NamedTuple):
    """A stream entering a unit of the train from outside it: its product
    flow, the unit's place among the units taken, the inlet's place among
    the unit's, the stream and the unit."""

    flow: float
    place: int
    inlet: int
    stream: str
    unit: Any


class RunNotOnFile(LookupError):
    """No saved artifact by that id (a 404)."""


def _by_class() -> dict[str, catalogue.Entry]:
    """Each catalogue type by the class it builds: BioSTEAM's name, or the
    in-house class's."""
    return {e.cls: e for e in catalogue.UNIT_TYPES}


def _product_id(chemical: str) -> str | None:
    from .. import thermo

    return next((pid for pid, chem in thermo.CHEMICALS.items() if chem == chemical), None)


def _read(art: Artifact) -> tuple[Any, str | None, str | None, str | None, str | None, str]:
    """(the tables, the product stream, the chemical traced, the product id, the program,
    what the run is called) for a saved run."""
    from .. import proforma
    from . import _train_product, product_of, program_of, program_of_run, scenario_of, held_scenarios

    t = proforma.tables_of(art)
    o = art.output if isinstance(art.output, dict) else {}
    if art.tool == TRAIN_RUN:
        stream_id, chem, _ = _train_product(art, t)
        pid = str(o.get("productId") or "") or (_product_id(chem) if chem else None)
        program = program_of_run(art)
        spec = o.get("train") or {}
        label = str(spec.get('name') or spec.get('id') or art.id)
    else:
        stream_id, chem, how = product_of(t)
        if not chem:
            raise TrainRefused(f"run {art.id} has no product to trace ({how}), so a train can't be made from it")
        pid = _product_id(chem)
        scenarios = held_scenarios() if art.tool == RUN else []
        sid, sname = scenario_of(art, scenarios) if art.tool == RUN else (None, None)
        program = program_of(art, sid, scenarios)
        label = sname or t.flowsheet or art.id
    if art.tool == LIBRARY_RUN:
        # A library plant's run names its plant and builds on the plant's own
        # chemicals, which no program of pureOS's names: its train names no
        # program, as a train made in the Builder names none, and builds on the
        # one set pureOS holds (train_spec.chemical_set); a run of it refuses
        # with a message a chemical of the inlet that set does not hold.
        plant = next((str(i.value) for i in art.inputs if i.name == "plant"), None)
        configuration = next((str(i.value) for i in art.inputs if i.name == "configuration"), None)
        program = ""
        label = f"{plant} ({configuration})" if plant and configuration else plant or art.id
    if not chem or not stream_id:
        raise TrainRefused(f"run {art.id} has no product stream, so a train can't be made from it")
    if not pid:
        from .. import thermo

        raise TrainRefused(f"run {art.id} traces {chem}, which is not a product pureOS can trace "
                           f"({', '.join(f'{k}: {v}' for k, v in thermo.CHEMICALS.items())})")
    if not program and art.tool != LIBRARY_RUN:
        raise TrainRefused(f"run {art.id} has no chemical set, so a train can't be made from it")
    return t, stream_id, chem, pid, program or "", label


def _reads_from(art: Artifact, flowsheet: str | None) -> str | None:
    """The shelf flowsheet whose own units a train read from this run takes
    its values from: a run of one the worker builds case by case. The worker
    reads no unit of a flowsheet built from parts (§5.R part a)."""
    from ..flowsheets import shelf

    if art.tool != RUN or not flowsheet:
        return None
    try:
        info = shelf.info(flowsheet)
    except shelf.NotOnShelf:
        return None
    return None if info.builtFrom else info.id


def _parts_train(art: Artifact, flowsheet: str | None) -> tuple[str | None, TrainSpec | None, str | None]:
    """For a run of a flowsheet built from parts: the train run its basis
    names, that run's train as data, and why it is not read when it is not."""
    from .. import artifacts
    from ..flowsheets import shelf

    if art.tool != RUN or not flowsheet:
        return None, None, None
    try:
        if not shelf.info(flowsheet).builtFrom:
            return None, None, None
    except shelf.NotOnShelf:
        return None, None, None
    named = next((i for i in art.inputs if i.name == "train run" and i.source.kind == "artifact"), None)
    if named is None:
        return None, None, f"run {art.id} does not name its train run"
    rid = str(named.source.id or named.value)
    try:
        tr = artifacts.get(rid)
        return rid, TrainSpec.model_validate((tr.output or {})["train"]), None
    except artifacts.ArtifactNotFound:
        return rid, None, f"train run {rid}, used by run {art.id}, was not found"
    except (artifacts.ArtifactDamaged, KeyError, TypeError, ValueError):
        return rid, None, f"train run {rid}, used by run {art.id}, can't be read"


def from_run(artifact_id: str, train_id: str | None = None) -> TrainFromRun:
    """POST /api/pureos/train/from-run: the run's units, each by its class, into a train
    (module docstring); nothing is saved."""
    from .. import artifacts
    from . import EPS, _leads_on, passes

    try:
        art = artifacts.get(artifact_id)
    except artifacts.ArtifactNotFound:
        raise RunNotOnFile(f"there is no saved artifact {artifact_id}. A train is made from a saved run (a Proforma run, a "
                           "library plant run or a pureOS train run)") from None
    if art.tool not in RUN_TOOLS:
        raise TrainRefused(f"artifact {art.id} is a {art.tool} artifact. A train is made from a run ("
                           f"{', '.join(RUN_TOOLS)})")
    t, stream_id, chem, pid, program, label = _read(art)
    streams = {s.id: s for s in t.streams}
    leads = _leads_on(stream_id, t.streams, t.units)
    by_class = _by_class()
    unmapped: list[TrainUnmapped] = []
    taken: list[tuple[Any, catalogue.Entry]] = []

    def carries(sid: str) -> float:
        row = streams.get(sid)
        return float(row.massFlows.get(chem or "", 0.0)) if row is not None else 0.0

    for u in sorted(t.units, key=lambda x: x.order):
        if not any(o in leads for _, outs in passes(u) for o in outs):
            unmapped.append(TrainUnmapped(unitId=u.id, unitClass=u.unitClass, why=(
                f"no outlet of {u.id} leads to the product stream, {stream_id}")))
            continue
        # A train is what the product passes through: a unit the run's stream
        # table shows no product entering is upstream of the broth, or forms
        # the product (a fermenter), or has a side line (a blend's other
        # component) into the path, and the train starts where the product
        # enters (pureOS's own reading, as train_of says "formed here").
        if not any(carries(s) > EPS for s in u.ins):
            unmapped.append(TrainUnmapped(unitId=u.id, unitClass=u.unitClass, why=(
                f"no {chem} enters {u.id} in the run. The train includes only units that {chem} passes through")))
            continue
        e = by_class.get(u.unitClass)
        if e is None:
            unmapped.append(TrainUnmapped(unitId=u.id, unitClass=u.unitClass, why=(
                f"pureOS has no unit type for {u.unitClass}, so the train bypasses it")))
            continue
        ports = [p for p in e.ports if p.side == "out"]
        if len(ports) != len(u.outs):
            unmapped.append(TrainUnmapped(unitId=u.id, unitClass=u.unitClass, why=(
                f"{u.id} has {len(u.outs)} outlet{'' if len(u.outs) == 1 else 's'} in the run, but pureOS's "
                f"{e.id} has {len(ports)}, so the outlets can't be matched")))
            continue
        taken.append((u, e))
    if not taken:
        raise TrainRefused(f"pureOS has no unit type for any unit that the product of run {art.id} passes through, so a "
                           "train can't be made from it: "
                           + "; ".join(f"{m.unitId} ({m.unitClass}): {m.why}" for m in unmapped))
    flow_unit = t.tableUnits.get("massFlow") or ""

    def kg(value: float) -> str:
        return f"{value:g} {flow_unit}".strip()

    units = {u.id: u for u in t.units}

    def from_outside() -> list[Entering]:
        """Each stream entering a unit taken from outside the train (module
        docstring)."""
        held = {u.id for u, _ in taken}
        # The units the train's own outlets reach going forward in run order,
        # through units it leaves out.
        reached: set[str] = set()
        stack = [units[uid] for uid in held]
        while stack:
            u = stack.pop()
            for sid in u.outs:
                row = streams.get(sid)
                x = units.get(row.sink) if row is not None and row.sink else None
                if x is not None and x.id not in held and x.id not in reached and x.order > u.order:
                    reached.add(x.id)
                    stack.append(x)
        out = []
        for k, (u, _) in enumerate(taken):
            for n, sid in enumerate(u.ins):
                row = streams.get(sid)
                source = row.source if row is not None else None
                if source is None or (source not in held and source not in reached):
                    out.append(Entering(carries(sid), k, n, sid, u))
        return out

    # The train starts where the most product enters it from outside it
    # (module docstring): the run's stream table compared, never made.
    entering = from_outside()
    best = max(entering, key=lambda x: (x.flow, -x.place, -x.inlet), default=None)
    if best is not None and best.flow > EPS:
        start, inlet_id = best.place, best.stream
    else:
        start = 0
        first = taken[0][0]
        if not first.ins:
            raise TrainRefused(f"unit {first.id}, the first unit of the train in run {art.id}, has no inlet")
        inlet_id = first.ins[0]
    first = taken[start][0]
    for u, _ in taken[:start]:
        took_in = sum(carries(s) for s in u.ins)
        unmapped.append(TrainUnmapped(unitId=u.id, unitClass=u.unitClass, why=(
            f"{u.id} is before {first.id}, where the train starts. The largest {chem} flow from outside the train, "
            f"{kg(best.flow)}, enters {first.id} in {inlet_id}. {kg(took_in)} of {chem} enters {u.id}")))
    taken = taken[start:]
    ids = [u.id for u, _ in taken]
    notes: list[str] = []

    def reaches(sid: str) -> tuple[set[str], bool]:
        """The units taken that a stream reaches first, through units the
        train leaves out (by pass), and whether it reaches the product
        stream."""
        found: set[str] = set()
        product = False
        stack, seen = [sid], {sid}
        while stack:
            s = stack.pop()
            product = product or s == stream_id
            row = streams.get(s)
            sink = row.sink if row is not None else None
            if not sink:
                continue
            if sink in ids:
                found.add(sink)
                continue
            u = units.get(sink)
            if u is None:
                continue
            nexts = next((outs for ins, outs in passes(u) if s in ins), list(u.outs))
            for n in nexts:
                if n not in seen:
                    seen.add(n)
                    stack.append(n)
        return found, product

    def own_id(uid: str, n: int) -> str:
        return uid if UNIT_ID.fullmatch(uid) and uid != "inlet" else f"U{n + 1}"

    names = {uid: own_id(uid, n) for n, uid in enumerate(ids)}
    reads = _reads_from(art, t.flowsheet)
    # §5.R (part a): a composite's train units are its train run's own.
    parts_id, parts, parts_why = _parts_train(art, t.flowsheet)
    own = {x.id: x for x in parts.units} if parts is not None else {}
    carried: list[str] = []
    typed: list[str] = []
    spec_units: list[TrainUnitSpec] = []
    for k, (u, e) in enumerate(taken):
        nxt = ids[k + 1] if k + 1 < len(ids) else None
        ports = [p for p in e.ports if p.side == "out"]
        routes: dict[str, str] = {}
        onward: list[tuple[str, str]] = []
        for p, sid in zip(ports, u.outs):
            found, product = reaches(sid)
            if (nxt is not None and nxt in found) or (nxt is None and product):
                onward.append((p.name, sid))
                routes[p.name] = ONWARD
                continue
            back = [x for x in ids[:k] if x in found]
            if back:
                target = back[-1]
                te = next(entry for tu, entry in taken if tu.id == target)
                up = next((q for q in te.ports if q.side == "in" and q.source == "upstream"), None)
                if up is not None and up.many:
                    routes[p.name] = f"{RECYCLE}{names[target]}"
                    continue
                notes.append(f"Unit {names[u.id]}'s outlet {p.name} ({sid}) returns to {names[target]} in the run, but "
                             f"pureOS's {te.id} accepts only one inlet stream. In the train, this outlet goes to waste.")
            routes[p.name] = WASTE
        if len(onward) > 1:
            keep = max(onward, key=lambda x: carries(x[1]))
            for name, sid in onward:
                if name != keep[0]:
                    routes[name] = WASTE
            notes.append(f"Unit {names[u.id]}: outlets {', '.join(n for n, _ in onward)} all go to later units in the run. In the "
                         f"train, {keep[0]} ({keep[1]}), which has the most {chem}, goes to the next unit and the others go "
                         "to waste.")
        elif not onward:
            on_path = [(p.name, sid) for p, sid in zip(ports, u.outs) if sid in leads]
            if on_path:
                keep = max(on_path, key=lambda x: carries(x[1]))
                routes[keep[0]] = ONWARD
                notes.append(f"Unit {names[u.id]}: no outlet goes directly to "
                             f"{'the next unit in the train, ' + names[nxt] if nxt else 'the product stream'} in the run. "
                             f"The train uses {keep[0]} ({keep[1]}), which leads to the product.")
        between = []
        if nxt is not None:
            order = {x.id: x.order for x in t.units}
            between = [x for x in sorted(t.units, key=lambda y: y.order)
                       if order[u.id] < x.order < order[nxt] and x.id not in ids
                       and any(o in leads for _, outs in passes(x) for o in outs)]
        if between:
            notes.append(f"Unit {names[u.id]} connects directly to {names[nxt]} in the train. The run has these units "
                         "between them, which are not included: " + ", ".join(f"{x.id} ({x.unitClass})" for x in between)
                         + ".")
        theirs = own.get(u.id)
        if theirs is not None and theirs.type == e.id:
            carried.append(names[u.id])
            typed += [f"{names[u.id]}.{key} ({tp.by})" for key, tp in theirs.params.items()]
            spec_units.append(TrainUnitSpec(id=names[u.id], type=e.id, outlets=routes, records=dict(theirs.records),
                                            readFrom=theirs.readFrom))
            continue
        spec_units.append(TrainUnitSpec(
            id=names[u.id], type=e.id, outlets=routes,
            readFrom=TrainUnitReadFrom(flowsheet=reads, unit=u.id) if reads else None))
    others = [x for x in from_outside() if x.stream != inlet_id]
    if best is not None and best.flow > EPS:
        notes.append(f"The inlet is {inlet_id}, which enters {first.id}. It has the largest {chem} flow into the train "
                     f"from outside, {kg(best.flow)}."
                     + (f" The {start} unit{'s' if start != 1 else ''} before {first.id} "
                        f"{'are' if start != 1 else 'is'} not included ("
                        + ", ".join(m.unitId for m in unmapped[-start:]) + ")." if start else ""))
    else:
        notes.append(f"The inlet is {inlet_id}, the first inlet of {first.id} in the run. No stream from outside the "
                     f"train contains {chem}.")
    if others:
        notes.append("Other streams from outside the train in the run, not included: " + "; ".join(
            f"{x.stream} into {x.unit.id} ({kg(x.flow)} of {chem})" for x in others) + ".")
    renamed = [f"{uid} as {names[uid]}" for uid in ids if names[uid] != uid]
    if renamed:
        notes.append(f"Unit ids that BioSTEAM does not accept were renamed: {', '.join(renamed)}.")
    if parts_id is not None or parts_why is not None:
        notes.append(f"Run {art.id} uses {t.flowsheet}, built from a vessel design and a train run. Values can't be read "
                     "from its units. " + (
                         (f"{', '.join(carried)} {'uses' if len(carried) == 1 else 'use'} the flowsheet units and records "
                          f"set in train run {parts_id}. " if carried else f"No unit uses values from train run {parts_id}. ")
                         + (f"Values entered by a person were not copied: {', '.join(typed)}. " if typed else "")
                         + "Other values start at the unit class's defaults."
                         if parts is not None else f"Its train run could not be used ({parts_why}), so each unit starts at "
                                                   "the unit class's defaults."))
    else:
        notes.append(f"Each unit takes its values from the unit with the same id in {reads}, as the package builds it. The "
                     "run records the package version." if reads else
                     "Each unit starts at its class's defaults. A required value with no default needs a record or a person "
                     "in the Builder.")
    spec = TrainSpec(
        id=train_id or f"from-{art.id}", name=f"Train from {label}", program=program, product=pid,
        inlet=TrainInlet(kind="run-stream", ref=art.id, streamId=inlet_id), units=spec_units)
    return TrainFromRun(train=spec, unmapped=unmapped, notes=notes, refusals=validate(spec))
