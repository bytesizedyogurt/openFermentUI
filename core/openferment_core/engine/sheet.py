"""The sheet of a flowsheet record: a kept SFF file as the workspace draws and reads it, from the record only. Nothing
here starts a worker or simulates.

`sheet` reads a record's file, in either style it may be written in (SFF 0.2.4 with one unit per quantity, SFF 0.0.3
with a unit alongside each number), into units, streams, areas, recycles, a main route and every value the file
states, each under a ref (docs/api/sff.md). For a file a run wrote it adds the run's outputs and says which values a
scenario may set. `trace` (engine/sheet_trace.py) says where one value comes from, and `probe` (engine/sheet_probe.py)
how two things on the sheet relate. The heating and cooling loops the units share are read by engine/sheet_loops.py,
and engine/sheet_influence.py says whether one thing affected one value of a run. `resolve` reads any ref as a label,
a value and the unit, stream or loop it is based on.

    GET /api/flowsheets/{id}/sheet
    GET /api/flowsheets/{id}/trace?ref=
    GET /api/flowsheets/{id}/probe?a=&b=
    GET /api/flowsheets/{id}/influence?of=&on=

A record's file never changes under one hash, so what was read of it is saved in this process, keyed by the project,
the record, the file's hash and the run.
"""
from __future__ import annotations

import itertools
import json
import math
import re
import threading
from collections import OrderedDict
from dataclasses import dataclass, field
from functools import cached_property
from typing import Any, Literal

from sqlalchemy import select

from .. import artifacts, db, projects
from ..db import models as t
from ..db import rows
from ..models import (Artifact, EngineRun, FlowsheetSheet, Influence, ParameterSpec, ParameterValue, ProbeResult, SFFFlowsheet,
                      SheetArea, SheetComponent, SheetCosts, SheetFact, SheetFinding, SheetFraction, SheetReaction,
                      SheetRecycle, SheetRoute, SheetStream, SheetUnit, SheetValue, UnitBasis, UnitHeat, ValueTrace)
from ..workers import design_inputs
from . import library, sff
from .sheet_symbols import symbol_of

BOUNDARY = sff.BOUNDARY
SITE = "site"
KEPT = 24
# How a sheet writes heat, for a reader who meets the numbers only.
SIGNS = ("A heat utility is written as the heat its agent gives the unit: positive when the unit takes heat, negative when it gives "
         "heat up. What heat integration saves is written with that sign turned round, and a file from another simulator may write amounts "
         "with no sign: the label says which way the heat goes. A heat duty is positive when heat is added to the process.")
# The two spellings files use for one unit, brought to one for arithmetic only; a value keeps the file's own spelling.
_SAME_UNIT = {"kg/h": "kg/hr", "kJ/h": "kJ/hr", "kmol/h": "kmol/hr", "m3/h": "m3/hr", "m^3/hr": "m3/hr",
              "$/kg": "USD/kg", "$/kWh": "USD/kWh", "ft2": "ft^2", "kW/m2/K": "kW/m^2/K"}
# How many kJ/hr one of a unit of heat in a time is. Every duty is added up in kJ/hr; a value keeps the file's own unit.
_KJ_PER_HR = {"kJ/hr": 1.0, "MJ/hr": 1e3, "GJ/hr": 1e6, "W": 3.6, "kW": 3600.0, "kJ/s": 3600.0, "MW": 3.6e6, "kcal/hr": 4.184, "Gcal/hr": 4.184e6,
              "Btu/hr": 1.05505585262, "MMBtu/hr": 1.05505585262e6}
FIELDS = {"massFlow": ("total_mass_flow", "mass_flow", "Mass flow"),
          "molarFlow": ("total_molar_flow", "molar_flow", "Molar flow"),
          "volumetricFlow": ("total_volumetric_flow", "volumetric_flow", "Volumetric flow"),
          "temperature": ("temperature", "temperature", "Temperature"),
          "pressure": ("pressure", "pressure", "Pressure"),
          "enthalpyFlow": ("enthalpy_flow", "enthalpy_flow", "Enthalpy flow")}
# What BioSTEAM's design attributes are called in words.
_INPUT_LABELS = {"T": "Temperature", "P": "Pressure", "V": "Volume", "tau": "Residence time", "U": "Overall heat transfer coefficient",
                 "dT": "Least temperature approach", "dP": "Pressure change", "dP0": "Pressure drop, first stream",
                 "dP1": "Pressure drop, second stream", "dP_design": "Design pressure rise", "k": "Reflux over the least reflux",
                 "Rmin": "Least reflux allowed", "LHK": "Light and heavy keys", "y_top": "Light key in the distillate",
                 "x_bot": "Light key in the bottoms", "V_wf": "Working share of the volume",
                 "kW_per_m3": "Agitation power per volume", "N_shells": "Shells", "N": "Number of vessels", "tau_0": "Cleaning and unloading time"}
_RUN_LABELS = {
    "price.solvedPrice": "Solved selling price", "price.packagePrice": "Product price in the package",
    "price.IRR": "Internal rate of return", "price.sales": "Sales in a year", "price.material_cost": "Material cost in a year",
    "price.utility_cost": "Utility cost in a year", "price.installed_equipment_cost": "Installed equipment cost",
    "price.TCI": "Total capital investment", "price.FCI": "Fixed capital investment",
    "price.FOC": "Fixed operating cost in a year", "price.VOC": "Variable operating cost in a year",
    "price.NPV": "Net present value at the package's price", "price.feedstockKgPerH": "Feedstock flow",
    "outputs.mespUsdPerKg": "Least selling price, per kg", "outputs.mespUsdPerGal": "Least selling price, per gallon",
    "outputs.ethanolKgPerH": "Ethanol product flow", "outputs.dryFeedKgPerH": "Dry feedstock flow",
    "outputs.ethanolKgPerKgDryFeed": "Ethanol yield on dry feedstock",
    "outputs.ethanolDensityKgPerGal": "Ethanol density in the package",
}
_LEADING = ["price.solvedPrice", "outputs.ethanolKgPerH", "price.installed_equipment_cost", "price.TCI",
            "outputs.ethanolKgPerKgDryFeed", "outputs.dryFeedKgPerH", "price.feedstockKgPerH"]
_TAG = re.compile(r"^[A-Za-z]+[_-]?(\d{3,4})[A-Za-z]?$")
_QUOTED = re.compile(r"'([^']*)'|\"([^\"]*)\"")


class RefRefused(ValueError):
    """The ref names nothing on this sheet, with the reason."""


@dataclass(frozen=True)
class Resolved:
    """What a ref names: its label, its value where it has one, and the unit, stream or loop it is based on (None for a
    run's output that is based on none)."""

    ref: str
    label: str
    value: Any = None
    unit: str = ""
    target: str | None = None


# ── numbers ─────────────────────────────────────────────────────────────


def number(x: Any) -> float | None:
    """A finite number, or None; a boolean is no number."""
    if isinstance(x, bool) or not isinstance(x, (int, float)):
        return None
    return float(x) if math.isfinite(x) else None


def same_unit(unit: str) -> str:
    return _SAME_UNIT.get(unit, unit)


def _stated(raw: Any, unit: str = "") -> tuple[Any, str]:
    """A value and its unit, from either style of file."""
    if isinstance(raw, dict) and "value" in raw:
        return raw.get("value"), str(raw.get("units") or unit or "")
    return raw, unit


def kj_per_hr(unit: str) -> float | None:
    """How many kJ/hr one of a unit is; None for a unit that is no heat in a time known here."""
    plain = re.sub(r"/(h|hour)$", "/hr", unit.replace(" ", ""))
    return _KJ_PER_HR.get(re.sub("btu", "Btu", plain, flags=re.IGNORECASE))


def _text(x: Any) -> str | None:
    """What a file writes where words belong, as words: a number by its digits, a list by its items; None for nothing."""
    if isinstance(x, (list, tuple)):
        return ", ".join(t for i in x if (t := _text(i))) or None
    if isinstance(x, bool) or not isinstance(x, (str, int, float)):
        return None
    return str(int(x)) if isinstance(x, float) and x.is_integer() and abs(x) < 1e15 else str(x) or None


def humanised(key: str) -> str:
    said = key.replace("_", " ").strip()
    return said[:1].upper() + said[1:] if said else key


def _input_label(key: str) -> str | None:
    """What a design attribute is called in words; one residence time of several keeps the word that tells it apart."""
    return _INPUT_LABELS.get(key) or (f"Residence time ({humanised(key[4:]).lower()})" if key.startswith("tau_") else None)


# ── what is read of a record ────────────────────────────────────────────


@dataclass
class Stream:
    key: str
    id: str
    source: str | None
    sink: str | None
    # field -> (number, the file's unit); only what the file states as a number
    q: dict[str, tuple[float, str]]
    phases: list[str]
    composition: list[SheetFraction]
    basis: str | None
    # the shares are of each phase and the file states no phase's flow, so they add up to no share of the whole stream
    by_phase: bool = False

    def get(self, name: str, unit: str) -> float | None:
        """A quantity, when the file states it in this unit."""
        got = self.q.get(name)
        return got[0] if got and same_unit(got[1]) == unit else None

    @cached_property
    def holds(self) -> set[str]:
        """The components with a share above zero, of the stream or of one of its phases."""
        return {c.component for c in self.composition if (c.massFraction or c.molFraction or 0) > 0}

    @cached_property
    def fractions(self) -> dict[str, float]:
        """Each component's share of the stream, on the basis `basis` names. Shares `by_phase` give one only where a single
        component fills every phase, so that it is the whole."""
        if self.by_phase:
            return dict.fromkeys(self.holds, 1.0) if len(self.holds) == 1 else {}
        out: dict[str, float] = {}
        for c in self.composition:
            f = c.massFraction if self.basis == "mass" else c.molFraction
            if f is not None:
                out[c.component] = out.get(c.component, 0.0) + f
        return out

    def component(self, name: str) -> tuple[float, str] | None:
        """A component's flow: the stream's flow times the component's share."""
        share = self.fractions.get(name)
        flow = self.q.get("massFlow" if self.basis == "mass" else "molarFlow")
        return (flow[0] * share, flow[1]) if share is not None and flow else None


@dataclass
class Unit:
    """One unit the file lists. `id` is its place on the sheet: the file's own id, and `<id>#2` onward for a unit whose id
    an earlier one holds. `twins` are the other units the file gives that id."""

    id: str
    raw: dict[str, Any]
    cls: str
    twins: list[str] = field(default_factory=list)
    ins: list[str] = field(default_factory=list)
    outs: list[str] = field(default_factory=list)
    reactions: int = 0
    # agent -> kJ/hr, positive when the agent gives heat to the unit
    heat: dict[str, float] = field(default_factory=dict)
    # agents this unit supplies to the site
    supplies: set[str] = field(default_factory=set)
    # agents the plant's units need less of because heat integration in this unit passes heat between its streams
    saves: set[str] = field(default_factory=set)
    # agent -> why the duty the file writes stays out of `heat`
    unread: dict[str, str] = field(default_factory=dict)
    power: float = 0.0

    @property
    def network(self) -> bool:
        """Whether this is BioSTEAM's heat exchanger network, whose utilities are the new demand less the units' own
        (hensmith/_heat_exchanger_network.py), so that a demand it takes away is with the sign turned round."""
        return self.cls == "HeatExchangerNetwork"


@dataclass
class Read:
    """One record as read, and the run that wrote it, if one did."""

    record: SFFFlowsheet
    doc: dict[str, Any]
    run: EngineRun | None
    art: Artifact | None
    sheet: FlowsheetSheet
    units: dict[str, Unit]
    streams: dict[str, Stream]
    values: dict[str, SheetValue]
    # run parameter key -> its spec and its value in this run
    params: dict[str, tuple[ParameterSpec, ParameterValue]]
    agents: dict[str, dict[str, Any]]
    power_agents: set[str]
    molar_mass: dict[str, float]
    biosteam: bool
    closing: set[str]
    # agent -> its loop (sheet_loops.Loop)
    loops: dict[str, Any] = field(default_factory=dict)
    traces: dict[str, Any] = field(default_factory=dict)
    used_by: dict[str, list[str]] | None = None
    lock: Any = field(default_factory=threading.RLock)

    def settable(self, key: str) -> bool:
        """Whether a scenario may set a run parameter: a number, and one the plant takes as well as reads back."""
        got = self.params.get(key)
        return bool(got) and got[0].dimension != "words" and number(got[1].value) is not None and not self.unset(key)

    def unset(self, key: str) -> bool:
        """Whether the plant's own note on a parameter says it is read back and lets no scenario set it (workers/library_plants.py)."""
        got = self.params.get(key)
        return got is not None and "read back, not set" in f"{got[0].gloss} {got[1].detail or ''}"

    def efficiency(self, agent: str) -> float | None:
        return number(self.agents.get(agent, {}).get("heat_transfer_efficiency"))

    def heating(self, agent: str) -> bool | None:
        """Whether an agent heats, by the temperature the file states for it, else by its name."""
        value, unit = _stated(self.agents.get(agent, {}).get("temperature"), self.unit_of("temperature"))
        at = number(value)
        if at is not None and unit == "K":
            return at > 330.0
        said = agent.lower()
        if "steam" in said or "furnace" in said or "hot" in said:
            return True
        return False if any(w in said for w in ("cool", "chill", "brine", "refriger")) else None

    def unit_of(self, quantity: str) -> str:
        return sff._global_unit(self.doc, quantity) or ""

    @property
    def product(self) -> str | None:
        """The key of the product stream: the run's own, else the first the file names."""
        said = (self.art.output.get("price") or {}).get("product") if self.art else None
        return self._boundary(said, "products")

    @property
    def feedstock(self) -> str | None:
        said = (self.art.output.get("price") or {}).get("feedstock") if self.art else None
        return self._boundary(said, "feedstocks")

    def _boundary(self, said: Any, key: str) -> str | None:
        named = [said] + [i.get("stream_id") for i in (self.doc.get("metadata") or {}).get(key) or [] if isinstance(i, dict)]
        return next((n for n in named if isinstance(n, str) and n in self.streams), None)


# ── reading a file ──────────────────────────────────────────────────────


def _dict(x: Any) -> dict[str, Any]:
    return x if isinstance(x, dict) else {}


def _list(x: Any) -> list[Any]:
    return x if isinstance(x, list) else []


def _composition(props: dict[str, Any], total: dict[str, float | None]) -> tuple[list[str], list[SheetFraction], str | None, bool]:
    """A stream's phases, each component's share of the whole stream with its basis, and whether the file states shares of
    each phase and leaves out a phase's flow, so that they add up to no share of the whole."""
    out: list[SheetFraction] = []
    phases = _dict(props.get("phases"))
    if phases:
        def share(phase: dict[str, Any], kind: str, field_name: str) -> float | None:
            if len(phases) == 1:
                return 1.0
            part, whole = number(_stated(phase.get(field_name))[0]), total.get(kind)
            return part / whole if part is not None and whole else None

        parts = [(share(_dict(p), "massFlow", "total_mass_flow"), share(_dict(p), "molarFlow", "total_molar_flow")) for p in phases.values()]
        alone = len(phases) > 1 and any(all(number(_stated(_dict(p).get(f))[0]) is None for f in ("total_mass_flow", "total_molar_flow")) for p in phases.values())
        for (name, phase), (by_mass, by_mol) in zip(phases.items(), parts if not alone else [(1.0, 1.0)] * len(parts)):
            phase = _dict(phase)
            for c in _list(phase.get("composition")):
                if not isinstance(c, dict) or not isinstance(c.get("component_name"), str):
                    continue
                w, x = number(c.get("mass_fraction")), number(c.get("mol_fraction"))
                out.append(SheetFraction(component=c["component_name"], phase=str(name),
                                         massFraction=w * by_mass if w is not None and by_mass is not None else None,
                                         molFraction=x * by_mol if x is not None and by_mol is not None else None))
        said = [str(p) for p in phases]
        if alone:
            return said, out, None, True
    else:
        for c in _list(props.get("composition")):
            if isinstance(c, dict) and isinstance(c.get("component_name"), str):
                out.append(SheetFraction(component=c["component_name"], phase=_text(c.get("phase")),
                                         massFraction=number(c.get("mass_fraction")), molFraction=number(c.get("mol_fraction"))))
        said = list(dict.fromkeys(c.phase for c in out if c.phase))
        # Each phase's fractions sum to one in this style, and the file states no phase flows. Shares of a whole come to one at most.
        if len(said) > 1 and max(math.fsum(c.massFraction or 0 for c in out), math.fsum(c.molFraction or 0 for c in out)) > 1.01:
            return said, out, None, True
    mass = bool(out) and all(c.massFraction is not None for c in out)
    mol = bool(out) and all(c.molFraction is not None for c in out)
    return said, out, "mass" if mass else "mol" if mol else None, False


# An ideal gas fills R·T/P for each kmol: kPa·m³/(kmol·K), with the pressure in Pa.
_R = 8314.462618
# A liquid fills far less than the ideal gas does at its state, and a gas far more than a twentieth of it. A liquid under
# great pressure comes near that volume too, so one is told by its own volume as well, m³/kmol.
_GAS_FILLS, _LIQUID_FILLS, _LIQUID_AT_MOST = 0.5, 0.05, 0.5


def _density_of(s: Stream) -> Literal["gas", "liquid"] | None:
    """The phase a stream's molar volume speaks for, where it is another than the one phase the file writes."""
    n, volume, t, p = s.get("molarFlow", "kmol/hr"), s.get("volumetricFlow", "m3/hr"), s.get("temperature", "K"), s.get("pressure", "Pa")
    if not (n and volume and t and p) or min(n, volume, t, p) <= 0 or len(s.phases) != 1:
        return None
    each = volume / n
    filled = each * p / (_R * t)
    if s.phases[0] in ("l", "L") and filled > _GAS_FILLS and each > _LIQUID_AT_MOST:
        return "gas"
    return "liquid" if s.phases[0] == "g" and filled < _LIQUID_FILLS else None


def _tag_area(unit_id: str) -> str | None:
    m = _TAG.match(unit_id)
    return f"{int(m.group(1)) // 100}00" if m else None


def _areas(units: dict[str, Unit], streams: dict[str, Stream], docs: dict[str, SheetUnit]) -> list[SheetArea]:
    """The units grouped for drawing: by the hundreds in their tags, a unit
    with no such tag joining the area every one of its connections leads to."""
    area = {u: a for u, x in units.items() if (a := _tag_area(x.raw["id"]))}
    tagged = set(area)
    near: dict[str, set[str]] = {u: set() for u in units}
    for s in streams.values():
        if s.source in units and s.sink in units and s.source != s.sink:
            near[s.source].add(s.sink)
            near[s.sink].add(s.source)
    while True:
        joined = {}
        for u in units:
            if u not in area and near[u] and all(n in area for n in near[u]) and len({area[n] for n in near[u]}) == 1:
                joined[u] = area[next(iter(near[u]))]
        if not joined:
            break
        area.update(joined)
    groups: dict[str, list[str]] = {}
    for u in units:
        groups.setdefault(area.get(u, SITE), []).append(u)
    out = []
    for a in sorted(groups, key=lambda x: (x == SITE, int(x) if x != SITE else 0)):
        ids = groups[a]
        for u in ids:
            docs[u].area = a
        cost: dict[str, float] = {}
        for u in ids:
            c = docs[u].costs.installed
            cost[docs[u].type] = cost.get(docs[u].type, 0.0) + (number(c.value) or 0.0 if c else 0.0)
        if any(cost.values()):
            leading = [k for k, v in sorted(cost.items(), key=lambda kv: -kv[1]) if v > 0][:2]
        else:
            count: dict[str, int] = {}
            for u in ids:
                count[docs[u].type] = count.get(docs[u].type, 0) + 1
            leading = [k for k, _ in sorted(count.items(), key=lambda kv: -kv[1])][:2]
        if a == SITE:
            words = ("These units carry no area number in their tags, and their connections lead to more than one area "
                     "or to none. The file names no areas.")
            out.append(SheetArea(id=a, label="Site and shared", basis="none", basisWords=words, unitIds=ids, leading=leading))
            continue
        by_connection = [u for u in ids if u not in tagged]
        n = len(ids) - len(by_connection)
        words = f"The {'tag' if n == 1 else 'tags'} of {n} unit{'s' if n != 1 else ''} here carr{'ies' if n == 1 else 'y'} this number. The file names no areas."
        if by_connection:
            words += (f" {', '.join(by_connection)} {'carries' if len(by_connection) == 1 else 'carry'} no number and "
                      f"{'stands' if len(by_connection) == 1 else 'stand'} here because every unit connected to "
                      f"{'it' if len(by_connection) == 1 else 'them'} does.")
        out.append(SheetArea(id=a, label=f"Area {a}", basis="tags", basisWords=words, unitIds=ids, leading=leading))
    return out


def _back_edges(units: dict[str, Unit], streams: dict[str, Stream]) -> set[str]:
    """The streams that return, read left to right: a depth-first walk from
    the units the feeds enter, in the file's order (sff._ranks reads its
    columns the same way)."""
    starts = [s.sink for s in streams.values() if s.source is None and s.sink in units]
    succ = {u: [(k, streams[k].sink) for k in x.outs if streams[k].sink in units] for u, x in units.items()}
    state: dict[str, int] = {}
    back: set[str] = set()
    for root in [*dict.fromkeys(starts), *units]:
        if root in state:
            continue
        state[root] = 1
        stack = [(root, iter(succ[root]))]
        while stack:
            node, it = stack[-1]
            step = next(it, None)
            if step is None:
                state[node] = 2
                stack.pop()
            elif step[1] not in state:
                state[step[1]] = 1
                stack.append((step[1], iter(succ[step[1]])))
            elif state[step[1]] == 1:
                back.add(step[0])
    return back


def _components(units: dict[str, Unit], streams: dict[str, Stream]) -> list[list[str]]:
    """The groups of units each reachable from the others (Tarjan's strongly
    connected components), in the file's order; a unit alone is a group only
    when a stream runs from it to itself."""
    succ = {u: [streams[k].sink for k in x.outs if streams[k].sink in units] for u, x in units.items()}
    index: dict[str, int] = {}
    low: dict[str, int] = {}
    on: set[str] = set()
    stack: list[str] = []
    out: list[list[str]] = []
    for root in units:
        if root in index:
            continue
        work = [(root, iter(succ[root]))]
        index[root] = low[root] = len(index)
        stack.append(root)
        on.add(root)
        while work:
            node, it = work[-1]
            nxt = next(it, None)
            if nxt is not None:
                if nxt not in index:
                    index[nxt] = low[nxt] = len(index)
                    stack.append(nxt)
                    on.add(nxt)
                    work.append((nxt, iter(succ[nxt])))
                elif nxt in on:
                    low[node] = min(low[node], index[nxt])
                continue
            work.pop()
            if work:
                low[work[-1][0]] = min(low[work[-1][0]], low[node])
            if low[node] == index[node]:
                group = []
                while True:
                    u = stack.pop()
                    on.discard(u)
                    group.append(u)
                    if u == node:
                        break
                if len(group) > 1 or node in succ[node]:
                    out.append(group)
    order = {u: i for i, u in enumerate(units)}
    return sorted((sorted(g, key=order.__getitem__) for g in out), key=lambda g: order[g[0]])


def _main_route(read: Read) -> SheetRoute | None:
    """From the product back to the feedstock, taking at each unit the widest
    stream arriving among those the feedstock reaches."""
    feed, product = read.feedstock, read.product
    if feed is None or product is None or read.streams[feed].sink not in read.units or read.streams[product].source not in read.units:
        return None
    reach = {read.streams[feed].sink}
    todo = [read.streams[feed].sink]
    while todo:
        for k in read.units[todo.pop()].outs:
            s = read.streams[k]
            if k not in read.closing and s.sink in read.units and s.sink not in reach:
                reach.add(s.sink)
                todo.append(s.sink)
    at = read.streams[product].source
    if at not in reach:
        return None
    unit_ids, keys = [at], [product]
    while at != read.streams[feed].sink:
        arriving = [k for k in read.units[at].ins if k not in read.closing and read.streams[k].source in reach]
        if not arriving:
            return None
        k = max(arriving, key=lambda x: read.streams[x].q.get("massFlow", (0.0, ""))[0])
        at = read.streams[k].source
        keys.append(k)
        unit_ids.append(at)
    keys.append(feed)
    said = [read.streams[feed].id or feed, read.streams[product].id or product]
    return SheetRoute(unitIds=unit_ids[::-1], streamKeys=keys[::-1],
                      words=(f"From {said[0]} to {said[1]}, following back from the product the widest mass flow arriving "
                             "at each unit, over streams that close no recycle."))


def _vapour_share(cls: str) -> str | None:
    """What `V` is on a unit that boils or condenses, by its class: a share. On a vessel BioSTEAM's `V` is a volume."""
    return "Vapour share at the outlet" if cls.startswith("HX") else "Vapour share" if re.search("Evaporator|Condenser|Flash", cls) else None


def _counted(read: Read, u: Unit, key: str, value: Any, stated: str, param: ParameterSpec | None, *, bare: str) -> tuple[str, UnitBasis | None]:
    """An input's unit and what it depends on: the file's own, else what BioSTEAM's source counts that class's input in
    (workers/design_inputs.py) for a file BioSTEAM wrote, `bare` saying first what the file has, else what the run's
    list of parameters gives. A file another simulator wrote claims no unit it leaves out."""
    if stated:
        return stated, UnitBasis(source="file", words="The file writes this unit beside the value.")
    known = design_inputs.held(key, u.cls) if read.biosteam and number(value) is not None else None
    if known is not None:
        basis = library.unit_basis(known)
        return known.unit or "", basis.model_copy(update={"words": f"{bare} {basis.words}"})
    return (param.unit, param.unitBasis) if param is not None else ("", None)


def _impossible(read: Read, u: Unit, key: str, label: str, value: Any, unit: str) -> str | None:
    """What an input BioSTEAM was given would have to be, in words with its name, when no unit of its class can have the
    value the record has. A value in a unit the file states itself is held to nothing: the limits are in the engine's."""
    n, known = number(value), design_inputs.held(key, u.cls)
    if n is None or not read.biosteam or unit != ((known.unit or "") if known is not None else unit):
        return None
    said = design_inputs.refused(design_inputs.limits_of(f"unit.{u.id}.{key}", f"{u.cls}.{key}", unit), n, unit)
    return f"{u.id} {label[:1].lower()}{label[1:]} {said}." if said else None


def _cost_unit(read_doc: dict[str, Any]) -> tuple[str, str | None]:
    said = _dict(read_doc.get("metadata")).get("TEA_currency")
    if isinstance(said, str) and said:
        return said, None
    for s in _list(read_doc.get("streams")):
        if isinstance(s, dict) and _stated(s.get("price"))[1].startswith("$"):
            return "$", "The file prices its streams in $ and states no currency for its costs."
    return "", "The file states no currency for its costs."


def _param_input(key: str) -> tuple[str, str] | None:
    """The unit a run parameter is based on, and the input key it reads as."""
    head, _, rest = key.partition(".")
    if head not in ("unit", "rxn") or "." not in rest:
        return None
    unit, _, attr = rest.partition(".")
    return unit, attr if head == "unit" else f"rxn.{attr}"


def _called(spec: ParameterSpec) -> ParameterSpec:
    """A run parameter under the sheet's own words where its label ends in the attribute's key: R303: residence time tau_0."""
    at = _param_input(spec.key)
    label = _input_label(at[1]) if at and at[1].startswith("tau_") and spec.label.endswith(at[1]) else None
    return spec.model_copy(update={"label": f"{at[0]}: {label}"}) if at and label else spec


def _heat_utility(read: Read, u: Unit, agent: str, n: float, unit: str, made: bool) -> tuple[str, str]:
    """One heating or cooling utility a file writes on a unit, taken into the unit's heat: its label and its note.

    BioSTEAM writes the heat an agent gives a unit, under a sign, in either of the two fields, and what is among the
    things a unit makes is zero or below. A positive number there is an amount given out, and in a file another simulator
    wrote a positive number for cooling among the things a unit uses is an amount used."""
    name, hot, why = humanised(agent), read.heating(agent), None
    amount = n > 0 and not u.network and (made or (hot is False and not read.biosteam))
    supplied = made if amount else hot is not None and n != 0 and (n < 0) == hot
    if u.network and supplied:
        u.saves.add(agent)
        label, note = f"{name} saved by heat integration", ("Exchangers here pass heat between the plant's own streams, so its units need this much less. "
                                                             "The file writes it as a duty with the sign turned round.")
    else:
        if supplied:
            u.supplies.add(agent)
        label = f"{name} supplied to the site" if supplied else f"{name} used"
        note = (f"Written as an amount the unit {'gives out' if made else 'uses'}." if amount else
                "Written as heat the agent gives to the unit: positive when the unit takes heat, negative when it gives heat up.")
    if (k := kj_per_hr(unit)) is None:
        why = f"{f'It is written in {unit}, which is not converted to kJ/hr here' if unit else 'The file states no unit for it'}, so no loop and no balance adds it up."
    elif amount and hot is None:
        why = "The file does not say whether it heats or cools, so no loop and no balance adds it up."
    if why is None and agent not in u.unread:
        u.heat[agent] = u.heat.get(agent, 0.0) + (-n if amount and hot == made else n) * k  # type: ignore[operator]
        return label, note
    u.unread[agent] = u.unread.get(agent) or why  # type: ignore[assignment]
    u.heat.pop(agent, None)
    return label, f"{note} {u.unread[agent]}"


def _settle_heat(read: Read, u: Unit) -> None:
    """What a unit supplies, by the net of what it takes in and gives out of each agent, and a network's rounding set to nothing."""
    most = max((abs(q) for q in u.heat.values()), default=0.0)
    for agent, q in u.heat.items():
        if u.network and abs(q) <= 1e-9 * most:
            u.heat[agent] = 0.0
            u.saves.discard(agent)
        elif not u.network and read.heating(agent) is not None:
            (u.supplies.add if q and (q < 0) == read.heating(agent) else u.supplies.discard)(agent)


def _heat_of(read: Read, u: Unit, duty: float | None) -> UnitHeat | None:
    """What a unit takes from the agents that heat it, gives to the ones that cool it, and passes between streams.

    A network's exchangers pass what they save: the cooling water it spares is that heat, and the steam it spares is
    that heat over the steam's transfer efficiency (hensmith/_heat_exchanger_network.py), so the cooling is read first."""
    own = [q for agent, q in u.heat.items() if agent not in u.supplies and agent not in u.saves]
    saved = {hot: math.fsum(abs(u.heat[a]) for a in u.saves if read.heating(a) is hot) for hot in (False, True)}
    got = UnitHeat(taken=math.fsum(q for q in own if q > 0), given=math.fsum(-q for q in own if q < 0),
                   passed=saved[False] or saved[True] or (abs(duty) if duty is not None and not any(u.heat.values()) else 0.0))
    return got if got.taken or got.given or got.passed else None


def _build(record: SFFFlowsheet, doc: dict[str, Any], run: EngineRun | None, art: Artifact | None) -> Read:
    from . import runs

    read = Read(record=record, doc=doc, run=run, art=art, sheet=None, units={}, streams={}, values={}, params={},  # type: ignore[arg-type]
                agents={}, power_agents=set(), molar_mass={}, biosteam="biosteam" in (record.simulator or "").lower(),
                closing=set())
    values = read.values

    def value(ref: str, label: str, v: Any, unit: str, group: str, note: str | None = None,
              settable: str | None = None, **more: Any) -> SheetValue:
        if isinstance(v, float) and not math.isfinite(v):
            v, note = None, f"The file writes {v}."
        out = SheetValue(ref=ref, label=label, value=v, unit=unit, group=group, note=note, settable=settable, **more)  # type: ignore[arg-type]
        values[ref] = out
        return out

    if run is not None and art is not None:
        scope = runs.parameters_of(run, art)
        if scope is not None:
            held = {v.key: v for v in scope.values}
            read.params = {s.key: (_called(s), held[s.key]) for s in scope.specs if s.key in held}
    utilities = _dict(doc.get("utilities"))
    for a in _list(utilities.get("heat_utilities")):
        if isinstance(a, dict) and isinstance(a.get("id"), str):
            read.agents[a["id"]] = a
    power = {a["id"]: a for a in _list(utilities.get("power_utilities")) if isinstance(a, dict) and isinstance(a.get("id"), str)}
    other = {a["id"]: a for a in _list(utilities.get("other_utilities")) if isinstance(a, dict) and isinstance(a.get("id"), str)}
    read.power_agents = set(power)

    components = []
    for c in _list(doc.get("chemicals")):
        if isinstance(c, dict) and isinstance(c.get("id"), str):
            mass = number(_stated(c.get("molar_mass"))[0])
            mass = mass if mass is not None and mass > 0 else None  # a chemical weighs something, so a zero states no molar mass
            components.append(SheetComponent(id=c["id"], formula=_text(c.get("formula")), registryId=_text(c.get("registry_id")), molarMass=mass))
            if mass is not None:
                read.molar_mass[c["id"]] = mass

    # Two units may share an id. Each has its own place here, and the streams, which say the id only, are based on the
    # first.
    raw_units = {i: u for i, u in enumerate(_list(doc.get("units"))) if isinstance(u, dict) and isinstance(u.get("id"), str)}
    taken, places = {u["id"] for u in raw_units.values()}, {}
    for i, u in raw_units.items():
        uid = u["id"]
        if uid in read.units:
            uid = next(x for n in itertools.count(2) if (x := f"{u['id']}#{n}") not in taken and x not in read.units)
        read.units[uid] = Unit(id=uid, raw=u, cls=sff._method(u) or "")
        places[i] = uid
    for uid, u in read.units.items():
        u.twins = [x for x, o in read.units.items() if o.raw["id"] == u.raw["id"] and x != uid]

    # streams
    raw_streams = [(i, s) for i, s in enumerate(_list(doc.get("streams"))) if isinstance(s, dict)]
    seen: dict[str, int] = {}
    for _, s in raw_streams:
        seen[str(s.get("id") or "")] = seen.get(str(s.get("id") or ""), 0) + 1
    names = {i["stream_id"]: _text(i.get("display_name")) for key in ("feedstocks", "products")
             for i in _list(_dict(doc.get("metadata")).get(key)) if isinstance(i, dict) and isinstance(i.get("stream_id"), str)}
    out_streams: list[SheetStream] = []
    keys: dict[int, str] = {}
    for i, s in raw_streams:
        sid = str(s.get("id") or "")
        # An id written like an index ("#3") would be taken for one.
        key = sid if sid and seen[sid] == 1 and not re.fullmatch(r"#\d+", sid) else f"#{i}"
        keys[i] = key
        props = _dict(s.get("stream_properties"))
        q: dict[str, tuple[float, str]] = {}
        listed: list[SheetValue] = []
        said_id = sid or "a stream with no name"
        for name, (raw_key, quantity, label) in FIELDS.items():
            v, unit = _stated(props.get(raw_key), sff._global_unit(doc, quantity) or "")
            if number(v) is None:
                continue
            q[name] = (number(v), unit)  # type: ignore[assignment]
            param = f"stream.{sid}.F_mass" if name == "massFlow" else ""
            note = ("Sensible and latent heat above 298.15 K, as BioSTEAM writes it; heats of formation are left out."
                    if name == "enthalpyFlow" and read.biosteam else None)
            listed.append(value(f"stream:{key}:{name}", label, number(v), unit, "stream", note,
                                param if param and read.settable(param) else None))
        src, sink = (None if x in (None, BOUNDARY) else str(x) for x in (s.get("source_unit_id"), s.get("sink_unit_id")))
        missing = [x for x in (src, sink) if x is not None and x not in read.units]
        role = "unresolved" if missing else "internal" if src and sink else "feed" if sink else "product"
        price, unit = _stated(s.get("price"), sff._global_unit(doc, "price") or "")
        if number(price) is not None and (role != "internal" or number(price)):
            q["price"] = (number(price), unit)  # type: ignore[assignment]
            param = f"stream.{sid}.price"
            listed.append(value(f"stream:{key}:price", "Price", number(price), unit, "stream",
                                None if number(price) else "The file writes 0, which is also how it writes a stream no price was set for.",
                                param if read.settable(param) else None))
        phases, composition, basis, by_phase = _composition(props, {k: v[0] for k, v in q.items()})
        read.streams[key] = Stream(key=key, id=sid, source=src, sink=sink, q=q, phases=phases, composition=composition,
                                   basis=basis, by_phase=by_phase)
        out_streams.append(SheetStream(**{"from": src, "to": sink}, key=key, id=sid, name=names.get(sid), role=role,
                                       phases=phases, values=listed, composition=composition, compositionBasis=basis,
                                       density=_density_of(read.streams[key]),
                                       unresolved=(f"{said_id} names {' and '.join(missing)}, which the file does not list "
                                                   "among its units.") if missing else None))
        if src in read.units:
            read.units[src].outs.append(key)
        if sink in read.units:
            read.units[sink].ins.append(key)

    # units
    by_unit: dict[str, dict[str, str]] = {}
    for key in read.params:
        at = _param_input(key)
        if at and at[0] in read.units:
            by_unit.setdefault(at[0], {})[at[1]] = key
    currency, currency_note = _cost_unit(doc)
    docs: dict[str, SheetUnit] = {}
    for uid, u in read.units.items():
        raw, ref = u.raw, f"unit:{uid}"
        listed = []
        mine = by_unit.get(uid, {}) if not u.twins else {}  # the run's parameters say the id alone, too
        specs = _dict(raw.get("design_input_specs"))
        for k, held in specs.items():
            v, unit = _stated(held)
            note = None
            param = mine.get(k)
            unit, rests = _counted(read, u, k, v, unit, read.params[param][0] if param else None, bare="The file writes a bare number.")
            if rests is not None and rests.source != "file":
                note = rests.words
            label = (_vapour_share(u.cls) if k == "V" else None) or _input_label(k) or humanised(k)
            impossible = _impossible(read, u, k, label, v, unit)
            if isinstance(v, (list, tuple)):
                v = ", ".join(str(x) for x in v)
            elif isinstance(v, dict):
                v = json.dumps(v, ensure_ascii=False)
            if v is None:
                note = "The file states no value: this specification was left open."
            matched = bool(param) and read.settable(param) and number(v) is not None and _near(number(v), number(read.params[param][1].value))  # type: ignore[index,arg-type]
            listed.append(value(f"{ref}:input.{k}", label, number(v) if number(v) is not None else v, unit, "input", note,
                                param if matched else None, unitBasis=rests, impossible=impossible))
        for k, param in mine.items():
            if k in specs:
                continue
            spec, held_value = read.params[param]
            label = re.sub(rf"^{re.escape(uid)}\s*:?\s*", "", spec.label)
            label = (_vapour_share(u.cls) if k == "V" else None) or _input_label(k) or label[:1].upper() + label[1:]
            note = "Read back from the plant by the run; the SFF file does not state it."
            unit, rests = _counted(read, u, k, held_value.value, "", spec, bare=note)
            listed.append(value(f"{ref}:input.{k}", label, held_value.value, unit, "input", rests.words if rests is not None else note,
                                param if read.settable(param) else None, unitBasis=rests,
                                impossible=_impossible(read, u, k, label, held_value.value, unit)))
        design_units = _dict(raw.get("quantity_units_for_design_results"))
        for k, held in _dict(raw.get("design_results")).items():
            v, unit = _stated(held, str(design_units.get(k) or ""))
            note = None
            if number(v) is not None and not unit:
                note = "The file states no unit for this."
            if k == "Fouling correction factor":
                note = "BioSTEAM writes the correction to the log-mean temperature difference under this name."
            v = v if number(v) is not None or isinstance(v, (str, bool)) or v is None else json.dumps(v, ensure_ascii=False)
            listed.append(value(f"{ref}:result.{k}", humanised(k), number(v) if number(v) is not None else v, unit, "result", note))
        used, made = _dict(raw.get("utility_consumption_results")), _dict(raw.get("utility_production_results"))
        for side, held_side in ((False, used), (True, made)):
            for agent, held in held_side.items():
                v, unit = _stated(held)
                n = number(v)
                if n is None:
                    continue
                k = agent
                if agent in read.agents or (agent not in power and agent not in other):
                    a = read.agents.get(agent, {})
                    unit = unit or str(a.get("quantity_units_for_utility_results") or a.get("units_for_utility_results") or "")
                    if agent in used and side:
                        k = f"{agent} (produced)"
                    label, note = _heat_utility(read, u, agent, n, unit, side)
                elif agent in power:
                    a = power[agent]
                    unit = unit or str(a.get("quantity_units_for_utility_results") or a.get("units_for_utility_results") or "")
                    k = f"{agent} (produced)" if side else agent
                    label, note = ("Electricity produced" if side else "Electricity used"), None
                    if not side and unit == "kW":
                        u.power += n
                else:
                    a = other[agent]
                    unit = unit or str(a.get("quantity_units_for_utility_results") or a.get("units_for_utility_results") or "")
                    label, note = f"{humanised(agent)} used", None
                listed.append(value(f"{ref}:utility.{k}", label, n, unit, "utility", note))
        _settle_heat(read, u)
        costs = SheetCosts()
        for kind in ("installed", "purchase"):
            items = {k: number(_stated(v)[0]) for k, v in _dict(raw.get(f"{kind}_costs")).items()}
            items = {k: v for k, v in items.items() if v is not None}
            for k, v in items.items():
                listed.append(value(f"{ref}:cost.{kind}.{k}", f"{k}, {'installed' if kind == 'installed' else 'purchased'}", v,
                                    currency, "cost", currency_note))
            if items:
                total = value(f"{ref}:cost.{kind}", "Installed cost" if kind == "installed" else "Purchase cost",
                              math.fsum(items.values()), currency, "cost", currency_note)
                setattr(costs, kind, total)
        reactions = []
        for r in _list(raw.get("reactions")):
            if isinstance(r, dict) and isinstance(r.get("equation"), str):
                reactions.append(SheetReaction(equation=r["equation"], reactant=_text(r.get("reactant")), conversion=number(_stated(r.get("conversion"))[0])))
        u.reactions = len(_list(raw.get("reactions")))
        thermo = [SheetFact(label={"mixture": "Mixture", "gamma": "Activity coefficients", "phi": "Fugacity coefficients",
                                   "PCF": "Poynting correction"}.get(k, humanised(k)), value=str(v))
                  for k, v in _dict(raw.get("thermo_property_package")).items() if isinstance(v, (str, int, float))]
        docs[uid] = SheetUnit(id=uid, type=str(raw.get("unit_type") or u.cls or "Unit"), method=u.cls or None, symbol="unknown", area=SITE,
                              values=listed, reactions=reactions, thermo=thermo, costs=costs,
                              connected=bool(u.ins or u.outs), note=_shared_id(u))

    from .sheet_trace import duty_of

    for uid, u in read.units.items():
        duty = duty_of(read, uid)
        if duty is not None:
            docs[uid].duty = value(f"unit:{uid}:derived.duty", "Heat duty", duty.value, "kJ/hr", "derived", duty.note)
        docs[uid].heat = _heat_of(read, u, duty.value if duty is not None else None)
        docs[uid].symbol = symbol_of(u.cls, docs[uid].type, set(_dict(u.raw.get("purchase_costs"))),
                                     duty.value if duty is not None else None,
                                     [read.streams[k].phases for k in u.ins], [read.streams[k].phases for k in u.outs])

    from .sheet_loops import drawn_from, loops_of

    loops = loops_of(read, value)
    drawn = drawn_from(read)
    for s in out_streams:
        s.suppliedBy = drawn.get(s.key)

    areas = _areas(read.units, read.streams, docs)
    back = _back_edges(read.units, read.streams)
    read.closing = back
    recycles = []
    for n, group in enumerate(_components(read.units, read.streams), 1):
        inside = set(group)
        within = [k for k, s in read.streams.items() if s.source in inside and s.sink in inside]
        recycles.append(SheetRecycle(id=f"recycle-{n}", closing=[k for k in within if k in back], unitIds=group, streamKeys=within))

    findings = []
    for n, f in enumerate(record.validation.findings):
        named = {a or b for a, b in _QUOTED.findall(f.message)}
        at_units = [u for u, x in read.units.items() if x.raw["id"] in named]
        at_streams = [k for k, s in read.streams.items() if s.id and s.id in named and s.id not in read.units]
        for kind, index in re.findall(r"\b(units|streams)\[(\d+)\]", f.path):
            if kind == "units" and int(index) in places and places[int(index)] not in at_units:
                at_units.append(places[int(index)])
            elif kind == "streams" and int(index) in keys and keys[int(index)] not in at_streams:
                at_streams.append(keys[int(index)])
        findings.append(SheetFinding(severity=f.severity, status=f.status, checkId=f.checkId, message=f.message,
                                     unitIds=at_units, streamKeys=at_streams))
        for u in at_units:
            docs[u].findings.append(n)
        for s in out_streams:
            if s.key in at_streams:
                s.findings.append(n)
    # The schema passes any number. One no unit of its class can have is a finding of the sheet's own.
    for uid, shown in docs.items():
        for v in shown.values:
            if v.impossible is not None:
                shown.findings.append(len(findings))
                findings.append(SheetFinding(severity="error", status="fail", checkId="INPUT-LIMITS", message=v.impossible, unitIds=[uid]))

    results: list[SheetValue] = []
    if art is not None:
        said = {}
        for v in runs.values_of(art):
            name, quantity = v["name"], v["quantity"]
            key = {"price.IRR": "tea.IRR"}.get(name)
            said[name] = value(f"run:{name}", _RUN_LABELS.get(name) or humanised(name.partition(".")[2] or name),
                               quantity["value"], quantity["unit"], "run", quantity.get("basis"),
                               key if key and read.settable(key) else None)
        order = [k for k in _LEADING if k in said] + [k for k in said if k not in _LEADING]
        if "price.solvedPrice" in said and "outputs.mespUsdPerKg" in said and said["price.solvedPrice"].value == said["outputs.mespUsdPerKg"].value:
            order = [k for k in order if k != "outputs.mespUsdPerKg"]
        if _per_gallon(*(v.value if (v := said.get(k)) else None for k in ("price.solvedPrice", "outputs.ethanolDensityKgPerGal", "outputs.mespUsdPerGal"))):
            said["outputs.mespUsdPerGal"].again = "run:price.solvedPrice"
        results = [said[k] for k in order]
        product = read.product
        flow = values.get(f"stream:{product}:massFlow") if product else None
        if flow is not None and results and "outputs.ethanolKgPerH" not in said:
            results.insert(1, flow.model_copy(update={"label": f"Product flow, {read.streams[product].id}"}))  # type: ignore[index]

    runnable = run is not None and run.tool == library.LIBRARY_RUN and bool(read.params)
    not_runnable = None
    if not runnable:
        if record.origin != "run":
            not_runnable = "This file is a record of a plant. No engine here holds its model, so its values cannot be varied and run again."
        elif run is None:
            not_runnable = "The run that wrote this file is not among the project's runs, so nothing here can be varied from it."
        else:
            not_runnable = f"This file was written by a run of {run.plant} through {run.tool}, whose parameters are set on that run's own page."
    read.sheet = FlowsheetSheet(
        recordId=record.id, title=record.title, origin=record.origin, source=record.source, runId=run.id if run else None,
        plant=run.plant if run else None, configuration=run.configuration if run else None,
        scenarioId=run.scenarioId if run else None, provenance=run.provenance if run else art.provenance if art else None,
        simulator=record.simulator, sffVersion=record.sffVersion, valid=record.validation.valid, runnable=runnable,
        notRunnable=not_runnable, units=list(docs.values()), streams=out_streams, areas=areas, recycles=recycles, loops=loops,
        mainRoute=_main_route(read), components=components, findings=findings, results=results)
    return read


def _per_gallon(price: object, density: object, gallon: object) -> bool:
    """Whether a price for a gallon is the price for a kilogram again, through the density the run has."""
    held = [x for x in (price, density, gallon) if isinstance(x, (int, float)) and not isinstance(x, bool)]
    return len(held) == 3 and math.isclose(held[0] * held[1], held[2], rel_tol=1e-6)


def _shared_id(u: Unit) -> str | None:
    """What an id two units share leaves unknown of one of them."""
    if not u.twins:
        return None
    name, n = u.raw["id"], len(u.twins) + 1
    said_so = f"The file gives the id {name} to {n} units, and its streams say {name} alone."
    if u.id != name:
        return f"{said_so} They are drawn on the first, so what flows through this one is unknown here."
    return f"{said_so} They are all drawn on this one, and some may belong to {' or '.join(u.twins)}."


def _near(a: float | None, b: float | None, rel: float = 1e-8) -> bool:
    return a is not None and b is not None and math.isclose(a, b, rel_tol=rel, abs_tol=1e-12)


# ── the record, read once ───────────────────────────────────────────────

_KEPT: OrderedDict[tuple[str, ...], Read] = OrderedDict()
_LOCK = threading.Lock()


async def _head(project_id: str, record_id: str) -> tuple[str, str | None, dict[str, Any] | None, str | None] | None:
    """The record's hash, the run it names, that run's row and its scenario's title."""
    async with db.session() as s:
        f = t.flowsheets.c
        q = select(f.sha256, f.body["runArtifactId"].astext).where(f.project_id == project_id, f.id == record_id)
        got = (await s.execute(q)).first()
        if got is None:
            return None
        sha, run_id = got
        body = await rows.body(s, t.runs, project_id, run_id) if run_id else None
        title = None
        if body and body.get("scenarioId"):
            c = t.scenarios.c
            title = (await s.execute(select(c.body["title"].astext).where(
                c.project_id == project_id, c.id == body["scenarioId"]))).scalar_one_or_none()
    return sha, run_id, body, title


def _artifact(run_id: str | None) -> Artifact | None:
    if not run_id:
        return None
    try:
        return artifacts.get(run_id)
    except (artifacts.ArtifactNotFound, artifacts.ArtifactDamaged):
        return None


def read(record_id: str, *, project_id: str) -> tuple[Read, str | None]:
    """The record as read, from this process when it holds it, and the title
    of the scenario its run was asked for by, which a person may change."""
    head = db.run(_head(project_id, record_id)) if "\0" not in record_id else None
    if head is None:
        raise sff.FlowsheetNotFound(f"this project has no flowsheet {record_id}")
    sha, run_id, body, title = head
    key = (project_id, record_id, sha, run_id or "", "run" if body else "", str((body or {}).get("scenarioId")))
    with _LOCK:
        held = _KEPT.get(key)
        if held is not None:
            _KEPT.move_to_end(key)
            return held, title
    with projects.using(project_id):  # the artifact is read from the record's own project, whichever is current
        built = _build(sff.get(record_id, project_id=project_id), json.loads(sff.document(record_id, project_id=project_id)),
                       EngineRun.model_validate(body) if body else None, _artifact(run_id))
    with _LOCK:
        _KEPT[key] = built
        while len(_KEPT) > KEPT:
            _KEPT.popitem(last=False)
    return built, title


# ── refs ────────────────────────────────────────────────────────────────


def _split(rest: str, known: dict[str, Any]) -> tuple[str, str] | None:
    """An id the sheet has and what follows it, `rest` being `<id>[:<more>]`; an id may hold a colon, so the longest one
    the sheet has is taken."""
    if rest in known:
        return rest, ""
    at = rest.rfind(":")
    while at != -1:
        if rest[:at] in known:
            return rest[:at], rest[at + 1:]
        at = rest.rfind(":", 0, at)
    return None


def find(held: Read, ref: str) -> Resolved:
    """What a ref names on this sheet; RefRefused with a message when nothing does."""
    kind, _, rest = ref.partition(":")
    if kind == "unit":
        got = _split(rest, held.units)
        if got is None:
            raise RefRefused(f"the sheet has no unit {rest.partition(':')[0]!r}")
        unit, more = got
        target = f"unit:{unit}"
        if ref == target:
            return Resolved(ref, unit, target=target)
        v = held.values.get(ref)
        if v is None:
            raise RefRefused(f"the record states no {more or 'value with an empty name'} for {unit}")
        return Resolved(ref, f"{unit}: {v.label}", v.value, v.unit, target)
    if kind == "stream":
        got = _split(rest, held.streams)
        if got is None:
            raise RefRefused(f"the sheet has no stream {rest.partition(':')[0]!r}")
        key, more = got
        target, said = f"stream:{key}", held.streams[key].id or key
        if ref == target:
            return Resolved(ref, said, target=target)
        if more.startswith("component."):
            name = more[len("component."):]
            flow = held.streams[key].component(name)
            if flow is None and held.streams[key].by_phase and name in held.streams[key].holds:
                raise RefRefused(f"the record states the share of {name} in each phase of {said} and no phase's flow, so how much of it {said} carries is open")
            if flow is None:
                raise RefRefused(f"the record states no share of {name} in {said}")
            return Resolved(ref, f"{said}: {name} flow", flow[0], flow[1], target)
        v = held.values.get(ref)
        if v is None:
            raise RefRefused(f"the record states no {more or 'value with an empty name'} for {said}")
        return Resolved(ref, f"{said}: {v.label}", v.value, v.unit, target)
    if kind == "run":
        v = held.values.get(ref)
        if v is None:
            raise RefRefused(f"no run output {rest!r} is saved with this record")
        at = None
        if rest in ("price.solvedPrice", "price.packagePrice", "price.sales", "outputs.mespUsdPerKg", "outputs.mespUsdPerGal",
                    "outputs.ethanolKgPerH"):
            at = held.product
        elif rest in ("price.feedstockKgPerH", "outputs.dryFeedKgPerH"):
            at = held.feedstock
        return Resolved(ref, v.label, v.value, v.unit, f"stream:{at}" if at else None)
    if kind == "area":
        found = next((a for a in held.sheet.areas if a.id == rest), None)
        if found is None:
            raise RefRefused(f"the sheet has no area {rest!r}")
        return Resolved(ref, found.label, target=ref)
    if kind == "loop":
        return _find_loop(held, ref, rest)
    raise RefRefused(f"{ref!r} is no ref: one starts with unit:, stream:, loop:, run: or area:")


def _find_loop(held: Read, ref: str, rest: str) -> Resolved:
    """A loop, or one of its values. The flow through one unit is based on that unit."""
    got = _split(rest, held.loops)
    if got is None:
        raise RefRefused(f"the sheet has no heating or cooling loop {rest.partition(':')[0]!r}")
    agent, more = got
    label, target = held.loops[agent].shown.label, f"loop:{agent}"
    if ref == target:
        return Resolved(ref, label, target=target)
    v = held.values.get(ref)
    if v is None:
        raise RefRefused(f"the record gives no {more or 'value with an empty name'} for the {label[:1].lower() + label[1:]}")
    return Resolved(ref, f"{label}: {v.label}", v.value, v.unit, f"unit:{more[len('flow.'):]}" if more.startswith("flow.") else target)


# ── what the routes, the tools and Postdoc ask ──────────────────────────


def sheet(record_id: str, *, project_id: str) -> FlowsheetSheet:
    held, title = read(record_id, project_id=project_id)
    return held.sheet.model_copy(update={"scenarioTitle": title})


def resolve(record_id: str, ref: str, *, project_id: str) -> Resolved:
    """What a ref names on a saved record's sheet."""
    return find(read(record_id, project_id=project_id)[0], ref)


def trace(record_id: str, ref: str, *, project_id: str) -> ValueTrace:
    from .sheet_trace import traced

    return traced(read(record_id, project_id=project_id)[0], ref)


def probe(record_id: str, a: str, b: str, *, project_id: str) -> ProbeResult:
    from .sheet_probe import probed

    return probed(read(record_id, project_id=project_id)[0], a, b)


def influence(record_id: str, of: str, on: str, *, project_id: str) -> Influence:
    from .sheet_influence import influenced

    return influenced(record_id, of, on, project_id=project_id)
