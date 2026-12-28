"""The heating and cooling loops of a sheet (docs/api/sff.md, The loops).

A loop is one heating or cooling agent of the file, the unit that supplies it
and the units that draw on it. The supplier sends the agent out at the
temperature the file states for it, and each user returns it warmer (a cooling
agent) or cooler (a heating one). An SFF file writes this as a duty on each
unit and draws no pipe, so everything here is read from those duties and from
the supplier's own streams:

    load    what the counted users take or give, added up, and held against
            the total the file writes on the supplier
    supply  the temperature the file states for the agent
    return  the temperature of the stream the supplier drains from the
            returned agent, a cooling tower's blowdown
    flow    the load over the rise in molar enthalpy between the stream that
            makes up the losses, which enters at the supply temperature, and
            that drain; given only when it gives back the flow the file states
            on the supplier to one part in a thousand

A user the supplier's total leaves out stays in the list, said so. What a heat exchanger network saves is in the list
too, its duty taken off the load and with no share, for the units' own duties are written as they were before it. Each
number has a ref (`loop:<agent>:load`, `flow`, `supply`, `return`, `flow.<unit>`) and a trace like any other value of
the sheet.

A supplier may take up the heat of its own loop and give all of it to another,
as a chilled water package gives its loop's heat to the cooling water. A unit
on the first loop then has its heat on the second as well (`loops_reached`).
A steam mixer puts its steam into the process, so no steam comes back from it
(`LoopUser.returns`).
"""
from __future__ import annotations

import math
from collections import deque
from collections.abc import Callable
from dataclasses import dataclass, field

from ..models import LoopUser, ProbeLoop, ShareOf, SheetValue, TraceGap, TraceShare, UtilityLoop
from .sheet import Read, Stream, Unit, _dict, _list, _near, _split, _stated, find, humanised, number, same_unit
from .sheet_trace import CLOSES, OWN, Draft, Op, Relation, _heat_op, _largest, _op, _sum_text, fmt, hands_on, off, said, share as percent

KJ_PER_HR_IN_MW = 3.6e6
PIPES = "The file writes utilities as duties on units and draws no pipes for them."
_FLOWS = {"kmol/hr": ("molarFlow", "kJ/kmol", "ṅ"), "kg/hr": ("massFlow", "kJ/kg", "ṁ")}


@dataclass
class Water:
    """How the supplier's own streams give the agent's way out and back:
    `feed` enters at the supply temperature, `drain` leaves at the return
    temperature, and `rise` is what each kmol (or kg) takes up between them.
    `flow` is the load over that rise, held against the flow the file states
    under `stated`."""

    feed: str
    drain: str
    basis: str = ""
    low: float = 0.0
    high: float = 0.0
    stated: str | None = None
    flow: float | None = None
    residual: float | None = None

    @property
    def rise(self) -> float:
        return abs(self.high - self.low)

    @property
    def closes(self) -> bool:
        return self.residual is not None and self.residual <= CLOSES


@dataclass
class Loop:
    """One loop as read, alongside the words and values the sheet shows of it."""

    agent: str
    name: str
    cooling: bool
    makers: list[Unit]
    users: list[tuple[Unit, float]]
    left_out: set[str]
    total: float | None
    # units whose duty runs against the loop: they take heat from a cooling agent, or give it to a heating one
    against: set[str] = field(default_factory=set)
    load: float = 0.0
    water: Water | None = None
    shown: UtilityLoop | None = None
    # unit id -> the agent it circulates, where the loop's flow closes
    flows: dict[str, float] = field(default_factory=dict)

    @property
    def id(self) -> str:
        return self.agent

    @property
    def counted(self) -> list[tuple[Unit, float]]:
        return [(u, q) for u, q in self.users if u.id not in self.left_out]

    @property
    def drawing(self) -> list[tuple[Unit, float]]:
        """The counted units whose own duty the loop carries."""
        return [(u, q) for u, q in self.counted if self.agent not in u.saves and u.id not in self.against]

    @property
    def returning(self) -> list[tuple[Unit, float]]:
        """The counted units whose duty takes some of the load off."""
        return [(u, q) for u, q in self.counted if u.id in self.against]

    @property
    def saving(self) -> list[tuple[Unit, float]]:
        """The counted units whose heat integration takes a duty off the load."""
        return [(u, q) for u, q in self.counted if self.agent in u.saves]

    @property
    def drawn(self) -> float:
        return math.fsum(abs(q) for _, q in self.drawing)

    @property
    def saved(self) -> float:
        return math.fsum(abs(q) for _, q in self.saving)

    @property
    def returned(self) -> float:
        return math.fsum(abs(q) for _, q in self.returning)

    @property
    def members(self) -> set[str]:
        return {u.id for u in self.makers} | {u.id for u, _ in self.users}


# ── words ───────────────────────────────────────────────────────────────


def degrees(value: float, unit: str) -> str:
    """A temperature as an engineer says it; one in another unit than K as the file writes it."""
    return f"{round(value - 273.15, 1):g} °C" if unit == "K" else said(value, unit)


def heat(q: float) -> str:
    return f"{abs(q) / KJ_PER_HR_IN_MW:.4g} MW"


def _names(ids: list[str]) -> str:
    return ids[0] if len(ids) == 1 else f"{', '.join(ids[:-1])} and {ids[-1]}"


def _many(n: int, one: str) -> str:
    return f"{n} {one}{'s' if n != 1 else ''}"


def _savers(loop: Loop) -> str:
    return _names([u.id for u, _ in loop.saving])


def _back(loop: Loop) -> str:
    """What the units that run against the loop do, by name."""
    ids = [u.id for u, _ in loop.returning]
    return f"{_names(ids)} {'take' if loop.cooling else 'give'}{'s' if len(ids) == 1 else ''}"


def less(loop: Loop) -> str:
    """What is taken off the units' duties to give the load, as the rest of a sentence; nothing where they give it as
    they are."""
    parts = [*([f"what heat integration in {_savers(loop)} saves"] if loop.saving else []),
             *([f"what {_back(loop)} {'from it' if loop.cooling else 'back'}"] if loop.returning else [])]
    return f", less {' and '.join(parts)}" if parts else ""


# ── who is on a loop ────────────────────────────────────────────────────


# One step from a loop to the next: the loop a unit is based on, the supplier that gives all its heat on, and the loop
# it gives it to.
Step = tuple["Loop", Unit, "Loop"]


def loops_reached(read: Read, unit: str) -> dict[str, list[Step]]:
    """Every loop the heat of a unit is part of, with the steps that lead there: none for a loop it is based on, and one
    for each supplier that gives its own loop's heat on to another."""
    out: dict[str, list[Step]] = {x.agent: [] for x in read.loops.values() if unit in x.members - x.left_out}
    todo = deque(x for x in read.loops.values() if unit in {u.id for u, _ in x.drawing})
    while todo:
        first = todo.popleft()
        if len(first.makers) != 1:
            continue
        maker = first.makers[0]
        for second in read.loops.values():
            if second.agent not in out and hands_on(maker, second.agent) == first.agent and maker.id in {u.id for u, _ in second.drawing}:
                out[second.agent] = [*out[first.agent], (first, maker, second)]
                todo.append(second)
    return out


def handed_words(unit: str, steps: list[Step]) -> str:
    """How a unit's heat reaches a loop it does not are based on, step by step."""
    out = f"{role_of(steps[0][0], unit)}."
    for first, maker, second in steps:
        q = abs(maker.heat[second.agent])
        part = f", {percent(q / second.load)} of that loop's load" if second.load else ""
        out += (f" {maker.id} supplies the {first.name} and gives all the heat it takes up, {heat(q)}, to the {second.name}{part}." if second.cooling else
                f" {maker.id} supplies the {first.name} and takes all the heat it gives, {heat(q)}, from the {second.name}{part}.")
    return out


def takes_in(read: Read, agent: str, u: Unit) -> str | None:
    """The stream by which a unit puts the agent itself into the process: the steam port of BioSTEAM's SteamMixer
    (units/mixing.py), the one inlet the file writes as the agent only, in its phase, from no unit."""
    if not read.biosteam or u.cls != "SteamMixer":
        return None
    found = [k for k in u.ins if read.streams[k].source is None and _of_agent(read, agent, read.streams[k])]
    return found[0] if len(found) == 1 else None


def left_out_of(users: list[Unit]) -> list[list[Unit]]:
    """The ways a supplier's total may count its users, tried in this order:
    every user, then all but one unit that supplies a utility itself, then
    all but every such unit. A tower's total may leave out the cooling a
    boiler package writes on itself."""
    makers = [u for u in users if u.supplies]
    return [[], *([u] for u in makers), *([makers] if len(makers) > 1 else [])]


def _left_out(users: list[tuple[Unit, float]], total: float | None) -> tuple[set[str], bool]:
    """The users the supplier's total leaves out, and whether the rest add up to it."""
    if total is None:
        return set(), False
    for leave in left_out_of([u for u, _ in users]):
        ids = {u.id for u in leave}
        rest = [q for u, q in users if u.id not in ids]
        if rest and off(-math.fsum(rest), total) <= CLOSES:
            return ids, True
    return set(), False


def _read_loop(read: Read, agent: str) -> Loop | None:
    """The agent's supplier and users; None when one unit alone uses it and none supplies it, and when the file writes
    its duties in a unit that is not read as heat."""
    makers = [u for u in read.units.values() if agent in u.supplies and agent in u.heat]
    users = [(u, u.heat[agent]) for u in read.units.values() if u.heat.get(agent) and agent not in u.supplies]
    if all(agent in u.saves for u, _ in users):
        users = []
    if not makers and len(users) < 2:
        return None
    hot = read.heating(agent)
    if hot is None:
        hot = math.fsum(q for _, q in users) > 0
    total = math.fsum(u.heat[agent] for u in makers) if makers else None
    ids, _ = _left_out(users, total)
    loop = Loop(agent=agent, name=humanised(agent).lower(), cooling=not hot, makers=makers,
                users=sorted(users, key=lambda x: -abs(x[1])), left_out=ids, total=total)
    loop.load = abs(math.fsum(q for _, q in loop.counted))
    against = {u.id for u, q in loop.users if agent not in u.saves and (q > 0) == loop.cooling}
    if any(agent not in u.saves and u.id not in against for u, _ in loop.counted):
        loop.against = against
    return loop


# ── the agent's way out and back ────────────────────────────────────────


def supply_of(read: Read, agent: str) -> tuple[float, str] | None:
    """The temperature the file states for an agent."""
    value, unit = _stated(_dict(read.agents.get(agent)).get("temperature"), read.unit_of("temperature"))
    return (number(value), unit) if number(value) is not None else None  # type: ignore[return-value]


def _of_agent(read: Read, agent: str, s: Stream) -> bool:
    """Whether a stream is the agent itself: its phase only, and no component the agent lacks."""
    made = [c for c in _list(_dict(read.agents.get(agent)).get("composition")) if isinstance(c, dict)]
    names, phases = {c.get("component_name") for c in made}, {c.get("phase") for c in made}
    return bool(names and s.holds) and s.holds <= names and set(s.phases) <= phases


def _stated_flow(read: Read, unit: str) -> SheetValue | None:
    """The circulating flow the file states on a supplier: its one design result named a flow rate, in kmol/hr or kg/hr."""
    found = [v for r, v in read.values.items() if r.startswith(f"unit:{unit}:result.") and "flow rate" in r.lower()
             and number(v.value) is not None]
    return found[0] if len(found) == 1 else None


def _water(read: Read, loop: Loop) -> Water | None:
    """The supplier's two streams that show the agent going out and coming
    back, and the flow they give; None when the file draws no such pair."""
    at = supply_of(read, loop.agent)
    if len(loop.makers) != 1 or at is None:
        return None
    maker = loop.makers[0]

    def pick(keys: list[str], stands: Callable[[float], bool]) -> Stream | None:
        found = [s for s in (read.streams[k] for k in keys) if (t := s.q.get("temperature")) and t[1] == at[1] and stands(t[0])
                 and _of_agent(read, loop.agent, s) and s.q.get("massFlow", (0.0, ""))[0] > 0]
        return max(found, key=lambda s: s.q["massFlow"][0]) if found else None

    feed = pick(maker.ins, lambda t: _near(t, at[0]))
    drain = pick(maker.outs, lambda t: not _near(t, at[0]) and (t > at[0]) == loop.cooling)
    if feed is None or drain is None:
        return None
    out = Water(feed=feed.key, drain=drain.key)
    flow = _stated_flow(read, maker.id)
    if flow is None or not number(flow.value) or same_unit(flow.unit) not in _FLOWS:
        return out
    basis = _FLOWS[same_unit(flow.unit)][0]
    amounts = [s.get(basis, same_unit(flow.unit)) for s in (feed, drain)]
    heats = [s.get("enthalpyFlow", "kJ/hr") for s in (feed, drain)]
    if None in heats or not all(amounts):
        return out
    out.basis, out.stated = basis, flow.ref
    out.low, out.high = (h / n for h, n in zip(heats, amounts))  # type: ignore[operator]
    if (out.high > out.low) != loop.cooling or not out.rise:
        return out
    out.flow = loop.load / out.rise
    out.residual = off(out.flow, float(flow.value))  # type: ignore[arg-type]
    return out


# ── what the sheet shows ────────────────────────────────────────────────


def loops_of(read: Read, put: Callable[..., SheetValue]) -> list[UtilityLoop]:
    """Every loop of the file, each of its values saved under its ref by `put`."""
    out = []
    for agent in read.agents:
        loop = _read_loop(read, agent)
        if loop is None:
            continue
        loop.water = _water(read, loop)
        read.loops[agent] = loop
        loop.shown = _shown(read, loop, put)
        out.append(loop.shown)
    return out


def drawn_from(read: Read) -> dict[str, str]:
    """The streams that are a loop's own agent on its way into the process, each with the unit that supplies the loop."""
    return {key: loop.makers[0].id for loop in read.loops.values() if len(loop.makers) == 1
            for u, _ in loop.users if (key := takes_in(read, loop.agent, u))}


def _shown(read: Read, loop: Loop, put: Callable[..., SheetValue]) -> UtilityLoop:
    ref, water = f"loop:{loop.agent}", loop.water
    duties = {u.id: read.values[f"unit:{u.id}:utility.{loop.agent}"] for u, _ in loop.users}
    unit = next((d.unit for d in duties.values() if same_unit(d.unit) == "kJ/hr"), "kJ/hr")  # the load is added up in kJ/hr, whatever unit a duty is written in
    at = supply_of(read, loop.agent)
    supply = put(f"{ref}:supply", "Supply temperature", at[0], at[1], "utility", "As the file states it with its utilities.") if at else None
    load = put(f"{ref}:load", "Load", loop.load, unit, "utility",
               f"The heat {'given to' if loop.cooling else 'taken from'} the {loop.name} by the units counted, added up here."
               + (f" {off_it[0].upper()}{off_it[1:]} is taken off." if (off_it := less(loop).removeprefix(", less ")) else "")) if loop.counted else None
    returned = flow = None
    if water is not None and (water.closes or water.flow is None):
        t = read.streams[water.drain].q["temperature"]
        returned = put(f"{ref}:return", "Return temperature", t[0], t[1], "utility", f"Read from {_name(read, water.drain)}.")
    if water is not None and water.closes:
        held = read.values[water.stated]  # type: ignore[index]
        flow = put(f"{ref}:flow", "Circulating flow", held.value, held.unit, "utility", _by_mass(read, loop, float(held.value), held.unit))  # type: ignore[arg-type]
        loop.flows = {u.id: abs(q) / water.rise for u, q in loop.drawing}
    users = []
    for u, q in loop.users:
        counted = u.id not in loop.left_out
        users.append(LoopUser(
            unitId=u.id, duty=duties[u.id], share=abs(q) / loop.load if counted and loop.load and loop.agent not in u.saves and u.id not in loop.against else None, counted=counted, saves=loop.agent in u.saves,
            returns=takes_in(read, loop.agent, u) is None, words=_user_words(read, loop, u),
            flow=put(f"{ref}:flow.{u.id}", f"Flow through {u.id}", loop.flows[u.id], flow.unit, "utility",
                     _by_mass(read, loop, loop.flows[u.id], flow.unit)) if flow is not None and u.id in loop.flows else None))
    closes = loop.total is not None and bool(loop.counted) and off(loop.load, abs(loop.total)) <= CLOSES
    return UtilityLoop(id=loop.agent, label=f"{humanised(loop.agent)} loop", kind="cooling" if loop.cooling else "heating",
                       supplier=loop.makers[0].id if len(loop.makers) == 1 else None, supplierWords=_supplier_words(loop, closes), users=users,
                       load=load, supply=supply, returned=returned, flow=flow, closes=closes, words=_words(read, loop, at), limits=_limits(read, loop))


def _name(read: Read, key: str) -> str:
    return read.streams[key].id or key


def _by_mass(read: Read, loop: Loop, flow: float, unit: str) -> str | None:
    """A molar flow said by mass, when the file states the molar mass of the agent's one component."""
    made = {c.get("component_name") for c in _list(_dict(read.agents.get(loop.agent)).get("composition")) if isinstance(c, dict)}
    mass = read.molar_mass.get(next(iter(made))) if len(made) == 1 else None
    if mass is None or same_unit(unit) != "kmol/hr":
        return None
    return f"{fmt(flow * mass)} kg/hr of {next(iter(made)).lower()}, at the molar mass the file states."  # type: ignore[union-attr]


def _supplier_words(loop: Loop, closes: bool) -> str:
    if not loop.makers:
        return f"The file names no unit that supplies {loop.name}."
    ids = [u.id for u in loop.makers]
    total = said(abs(loop.total or 0.0), "kJ/hr")
    if len(ids) > 1:
        return f"{_names(ids)} each supply it, {total} together. The file does not say which of them serves which unit."
    if not loop.users:
        return f"{ids[0]} supplies it, {total}. The file writes no use of it on any unit."
    if closes:
        n = len(loop.drawing)
        added = f"the sum of the duties of the {n} units counted here" if n > 1 else f"the duty of {loop.drawing[0][0].id}"
        return f"{ids[0]} supplies it: the file writes {total} on {ids[0]}, which is {added}{less(loop)}."
    rest = f"{less(loop)}," if less(loop) else ""
    return (f"{ids[0]} supplies it: the file writes {total} on {ids[0]}. The units that use it{rest} add up to {said(loop.load, 'kJ/hr')}, "
            "and the file does not say where the difference goes.")


def _user_words(read: Read, loop: Loop, u: Unit) -> str | None:
    if u.id in loop.left_out:
        maker = loop.makers[0].id if loop.makers else "the supplier"
        return (f"The file writes this duty on {u.id}, and the total on {maker} leaves it out. It has no share here, and the file does not say "
                f"what supplies it.")
    if loop.agent in u.saves:
        return f"Heat integration in {u.id} saves this much {loop.name}: its exchangers pass heat between the plant's own streams. It is taken off the load."
    if u.id in loop.against:
        return f"{u.id} {'takes heat from' if loop.cooling else 'gives heat to'} the {loop.name}, the other way round from the units that use it. This is taken off the load."
    if passed := hands_on(u, loop.agent):
        return f"{u.id} passes on the heat of the {humanised(passed).lower()} it supplies."
    if key := takes_in(read, loop.agent, u):
        flow = read.streams[key].q.get("massFlow")
        return (f"{u.id} mixes this {loop.name} into the process by {_name(read, key)}{f', {said(*flow)}' if flow else ''}. It leaves with the process stream, and none comes back to the supplier.")
    return None


def _words(read: Read, loop: Loop, at: tuple[float, str] | None) -> str:
    """What the loop does and how each number was read."""
    who = loop.makers[0].id if len(loop.makers) == 1 else None
    n, water, whole = len(loop.drawing), loop.water, heat(loop.drawn)
    takes = f"{_many(n, 'unit')} give{'s' if n == 1 else ''} it {whole}" if loop.cooling else f"{_many(n, 'unit')} take{'s' if n == 1 else ''} {whole} from it"
    out = f"{who} sends {loop.name} out" if who else f"The file supplies {loop.name}"
    out += (f" at {degrees(*at)}" if at else "") + (f", and {takes}." if loop.users else ".")
    if apart := _apart(loop):
        out += f" {apart}, so the load is {heat(loop.load)}."
    pressure, unit = _stated(_dict(read.agents.get(loop.agent)).get("pressure"), read.unit_of("pressure"))
    if not loop.cooling and number(pressure) is not None and unit == "Pa":
        out += f" The file states {number(pressure) / 1e5:g} bar for it."  # type: ignore[operator]
    if water is None:
        return out
    feed, drain = _name(read, water.feed), _name(read, water.drain)
    t = read.streams[water.drain].q["temperature"]
    if water.closes:
        return (f"{out} It returns at {degrees(*t)}. {feed} enters {who} at the supply temperature and {drain} leaves it at the return "
                f"temperature; the load over the {'rise' if loop.cooling else 'fall'} in enthalpy between the two gives back the flow the file states on {who} to "
                f"{percent(water.residual or 0.0)}.")
    if water.flow is None:
        return f"{out} The return temperature, {degrees(*t)}, is read from {drain}, which {who} drains; the file states nothing that checks it."
    return out


def _apart(loop: Loop) -> str:
    """How much is taken off the units' duties, and by whom."""
    return ", and ".join([*([f"Heat integration in {_savers(loop)} saves {heat(loop.saved)} of that"] if loop.saving else []),
                          *([f"{_back(loop)} {heat(loop.returned)} {'from it' if loop.cooling else 'back'}"] if loop.returning else [])])


def _limits(read: Read, loop: Loop) -> list[str]:
    out, water = [PIPES], loop.water
    who = loop.makers[0].id if len(loop.makers) == 1 else None
    if loop.left_out:
        ids = [u.id for u, _ in loop.users if u.id in loop.left_out]
        q = math.fsum(abs(x) for u, x in loop.users if u.id in loop.left_out)
        out.append(f"The total on {_names([u.id for u in loop.makers])} leaves out {_names(ids)}, on which the file writes {said(q, 'kJ/hr')} ({heat(q)}) of {loop.name}.")
    if loop.saving:
        out.append(f"The units' own duties are written as they were before heat integration in {_savers(loop)}, so their shares of the load add up to {percent(loop.drawn / loop.load)}."
                   if loop.load else f"Heat integration in {_savers(loop)} saves all of it, so no unit has a share of the load.")
    elif loop.returning and loop.load:
        out.append(f"The load is what is left once {_back(loop)} {'its heat' if loop.cooling else 'some back'}, so the other units' shares of it add up to {percent(loop.drawn / loop.load)}.")
    if water is not None and water.closes:
        out.append("Each unit's flow is its duty over the loop's one change in enthalpy. The file states no return temperature for a unit alone.")
        return out
    if water is not None and water.flow is not None:
        out.append(f"The load over the change in enthalpy from {_name(read, water.feed)} to {_name(read, water.drain)} gives {said(water.flow, read.values[water.stated].unit)}, "  # type: ignore[index]
                   f"{percent(water.residual or 0.0)} away from the flow the file states on {who}, so no flow and no return temperature are given.")
        return out
    held = _stated_flow(read, who) if who else None
    if water is not None:
        lacks = [_name(read, k) for k in (water.feed, water.drain) if read.streams[k].get("enthalpyFlow", "kJ/hr") is None]
        out.append((f"The file states no enthalpies for {_names(lacks)}, so no flow can be worked out." if lacks else
                    f"The file states no circulating flow on {who} to hold one against, so none is given.")
                   + (f" The flow it states on {who} is {said(held.value, held.unit)}{'' if held.unit else ', with no unit'}." if lacks and held else ""))
    else:
        out.append(f"The file states no temperature at which the {loop.name} returns, and no flow of it on the units.")
        if held is not None:
            out.append(f"{who}'s design states a flow rate of {said(held.value, held.unit)}. The file does not say how much of it goes to these units.")
    return out


# ── traces ──────────────────────────────────────────────────────────────


def _ends(loop: Loop) -> str:
    ids = [u.id for u, _ in loop.users if u.id in loop.left_out]
    return PIPES + (f" {_names(ids)} also use{'s' if len(ids) == 1 else ''} {loop.name} and {'is' if len(ids) == 1 else 'are'} left out of this sum, as the "
                    "supplier's total leaves it out." if ids else "")


def _pair_ops(read: Read, name: str, water: Water) -> list[Op]:
    """The two streams' enthalpies and amounts, which give the enthalpy each kmol takes up."""
    who = {water.drain: "at the return temperature", water.feed: "at the supply temperature"}
    return [_op(read, f"stream:{k}:{f}", f"the {name} {who[k]}") for k in (water.drain, water.feed) for f in ("enthalpyFlow", water.basis)]


def flow_relation(read: Read, loop: Loop) -> Relation | None:
    """The circulating flow from the load, held against the flow the file states on the supplier."""
    water = loop.water
    if water is None or water.flow is None or water.stated is None:
        return None
    held = read.values[water.stated]
    _, per, sym = _FLOWS[same_unit(held.unit)]
    ends = ("return", "supply", water.high, water.low) if loop.cooling else ("supply", "return", water.low, water.high)
    return Relation(f"{sym} = Q / (h_{ends[0]} − h_{ends[1]})", f"{fmt(loop.load)} kJ/hr / ({fmt(ends[2])} − {fmt(ends[3])}) {per}",
                    water.flow, held.unit, water.residual or 0.0, [_op(read, f"loop:{loop.agent}:load", "what the counted units exchange with it"), *_pair_ops(read, loop.name, water)],
                    f"h_return is the enthalpy of {_name(read, water.drain)} over its amount, h_supply that of {_name(read, water.feed)}.")


def loop_draft(read: Read, ref: str) -> Draft:
    """The trace of one value of a loop."""
    agent, part = _split(ref[len("loop:"):], read.loops)  # type: ignore[misc]
    loop: Loop = read.loops[agent]
    if part == "load":
        return _load(read, loop, ref)
    if part == "supply":
        return _supply_draft(read, loop)
    if part == "return":
        return _return_draft(read, loop, ref)
    if part == "flow":
        states = [_op(read, f"loop:{agent}:{x}", f"where h_{x} is taken") for x in ("return", "supply")]
        return Draft("derived", f"The {loop.name} that circulates: the heat of the units counted, over the change in enthalpy between supply and return. "
                                f"The file states the same flow on {loop.makers[0].id}.", flow_relation(read, loop), ops=states, ends=_ends(loop))
    return _user_flow(read, loop, part[len("flow."):])


def _load(read: Read, loop: Loop, ref: str) -> Draft:
    unit = read.values[ref].unit
    refs = [f"unit:{u.id}:utility.{loop.agent}" for u, _ in loop.counted]
    drawn, n = [f"unit:{u.id}:utility.{loop.agent}" for u, _ in loop.drawing], len(loop.drawing)
    rel = Relation(f"Q = Σ |Q({loop.name})| over {'the unit' if n == 1 else f'the {n} units'} counted" + (f" − |Q({loop.name})| saved by {_savers(loop)}" if loop.saving else "")
                   + (f" − |Q({loop.name})| that {_back(loop)} {'from it' if loop.cooling else 'back'}" if loop.returning else ""),
                   _sum_text([("+", abs(q)) for _, q in loop.drawing] + [("−", abs(q)) for _, q in [*loop.saving, *loop.returning]], unit), loop.load, unit, 0.0,
                   _largest([_heat_op(read, u, loop.agent, "the duty the file writes on the unit" if loop.agent not in u.saves else "what its heat integration saves") for u, _ in loop.counted], "units"), OWN)
    others = []
    if loop.total is not None:
        ops = [_heat_op(read, u, loop.agent, "what the supplier's own total says") for u in loop.makers]
        others.append(Relation(f"Q = Q written on {_names([u.id for u in loop.makers])}", said(abs(loop.total), unit), abs(loop.total), unit, off(abs(loop.total), loop.load), ops,
                               "The file's own total."))
    return Draft("derived", f"The heat the {loop.name} {'takes up' if loop.cooling else 'gives'} each hour: the duties of the units counted, added up{less(loop)}.", rel, others=others,
                 basis=[("Sign", "each unit's duty is negative when it gives heat up; the load is their size" if loop.cooling and all((number(read.values[r].value) or 0) <= 0 for r in drawn) else
                                 f"positive, the heat the units {'give' if loop.cooling else 'take'}"),
                        ("Time", "per hour, at steady state")], ends=_ends(loop), deps=set(refs))


def _supply_draft(read: Read, loop: Loop) -> Draft:
    ops = [_op(read, f"stream:{loop.water.feed}:temperature", "makes up what the loop loses, and enters at this temperature")] if loop.water else []
    ends = "The file states it with its utilities and does not say who set it or on what evidence."
    if read.params:
        ends += " None of the run's parameters sets it, so it is a fixed value of this plant's model."
    return Draft("given", f"The temperature at which the file supplies {loop.name}.", ops=ops, ends=ends,
                 gap=TraceGap(words="The file names no site, season or source for this temperature.", query=f"{loop.name} supply temperature plant design"), follow=False)


def _return_draft(read: Read, loop: Loop, ref: str) -> Draft:
    water, held = loop.water, read.values[ref]
    assert water is not None
    op = _op(read, f"stream:{water.drain}:temperature", f"drained from the returned {loop.name}")
    who = loop.makers[0].id
    if not water.closes:
        return Draft("recorded", f"The temperature of {_name(read, water.drain)}, which {who} drains, read here as the temperature the {loop.name} returns at.", ops=[op],
                     ends="The file states no enthalpies and no circulating flow that would check this reading. " + PIPES)
    rel = Relation(f"T(return) = T({_name(read, water.drain)})", said(held.value, held.unit), float(held.value), held.unit, 0.0, [op],  # type: ignore[arg-type]
                   f"{OWN} With it, the load gives back the flow the file states on {who} to {percent(water.residual or 0.0)}.")
    return Draft("derived", f"The temperature at which the {loop.name} comes back to {who}: that of {_name(read, water.drain)}, which {who} drains from it.", rel, ends=PIPES)


def _user_flow(read: Read, loop: Loop, unit: str) -> Draft:
    water = loop.water
    assert water is not None
    held = read.values[f"loop:{loop.agent}:flow.{unit}"]
    user, q = next((u, abs(x)) for u, x in loop.users if u.id == unit)
    _, per, sym = _FLOWS[same_unit(held.unit)]
    rel = Relation(f"{sym}({unit}) = |Q({unit})| / |h_return − h_supply|", f"{fmt(q)} kJ/hr / {fmt(water.rise)} {per}", float(held.value), held.unit, 0.0,  # type: ignore[arg-type]
                   [_heat_op(read, user, loop.agent, "the duty the file writes on the unit"), *_pair_ops(read, loop.name, water)], OWN)
    states = [_op(read, f"loop:{loop.agent}:{x}", f"where h_{x} is taken") for x in ("return", "supply")]
    return Draft("derived", f"The {loop.name} {unit} needs for its duty, at the loop's one change in enthalpy.", rel, ops=states,
                 ends=f"The file states no return temperature for {unit} alone. One that returns the {loop.name} at another temperature would circulate another amount.")


# ── shares ──────────────────────────────────────────────────────────────


def share_of(read: Read, ref: str) -> TraceShare | None:
    """The part a unit's utility or duty has in its loop's load, or its cost
    in the plant's sum; None for any other value."""
    at = find(read, ref)
    if at.target is None or not at.target.startswith("unit:") or at.ref == at.target:
        return None
    u = read.units[at.target[len("unit:"):]]
    group, _, key = ref[len(at.target) + 1:].partition(".")
    if group == "cost" and key in ("installed", "purchase"):
        return _cost_share(read, u, key)
    if group == "utility" and key in read.loops:
        return _loop_share(read, u, read.loops[key], "")
    if group == "derived" and key == "duty":
        used = [a for a, q in u.heat.items() if q]
        if len(used) == 1 and used[0] in read.loops:
            loop, q = read.loops[used[0]], u.heat[used[0]]
            duty = number(read.values[ref].value) or 0.0
            same = off(abs(duty), abs(q)) <= CLOSES
            return _loop_share(read, u, loop, "" if same else
                               f"This duty, {heat(duty)}, is what {u.id} passes on of the {heat(q)} it {'takes from' if q > 0 else 'gives to'} the {loop.name}. ")
    return None


def _loop_share(read: Read, u: Unit, loop: Loop, first: str) -> TraceShare | None:
    row = next((x for x in loop.shown.users if x.unitId == u.id), None) if loop.shown else None
    if row is None or row.share is None or loop.shown is None or loop.shown.load is None:
        return None
    load = loop.shown.load
    does, way = ("gives", "to") if loop.cooling else ("takes", "from")
    many, all_do = _many(len(loop.drawing), "unit"), f"{does if len(loop.drawing) == 1 else does[:-1]} {way}"
    words = (f"{u.id} {does} {percent(row.share)} of the {heat(loop.load)} that {many} {all_do} the {loop.name}." if not less(loop) else
             f"{u.id} {does} {percent(row.share)} of the loop's load, {heat(loop.load)}: {many} {all_do} the {loop.name} {heat(loop.drawn)}. {_apart(loop)}.")
    return TraceShare(of=ShareOf(ref=load.ref, label=find(read, load.ref).label, value=float(load.value), unit=load.unit), share=row.share,  # type: ignore[arg-type]
                      words=f"{first}{words}")


def _cost_share(read: Read, u: Unit, kind: str) -> TraceShare | None:
    rows = [v for x in read.units if (v := read.values.get(f"unit:{x}:cost.{kind}")) is not None]
    total, mine = math.fsum(float(v.value) for v in rows), read.values[f"unit:{u.id}:cost.{kind}"]  # type: ignore[arg-type]
    if not total or mine.value is None:
        return None
    word = "installed" if kind == "installed" else "purchase"
    stated = read.values.get("run:price.installed_equipment_cost") if kind == "installed" else None
    ref = stated.ref if stated is not None and number(stated.value) and off(total, float(stated.value)) <= CLOSES else None  # type: ignore[arg-type]
    part = float(mine.value) / total  # type: ignore[arg-type]
    return TraceShare(of=ShareOf(ref=ref, label=f"{'Installed' if kind == 'installed' else 'Purchase'} cost of the plant's equipment", value=total, unit=mine.unit), share=part,
                      words=f"{u.id} is {percent(part)} of the {word} cost of the {_many(len(rows), 'unit')} the file prices, added up.")


# ── two units on one loop ───────────────────────────────────────────────


def role_of(loop: Loop, unit: str) -> str:
    """What one unit does on the loop."""
    maker = next((u for u in loop.makers if u.id == unit), None)
    if maker is not None:
        return f"{unit} supplies the {loop.name}, {heat(maker.heat[loop.agent])} in all"
    q = next(x for u, x in loop.users if u.id == unit)
    if unit in {u.id for u, _ in loop.saving}:
        return f"Heat integration in {unit} saves {heat(q)} of the {loop.name}"
    part = (", which is taken off its load" if unit in loop.against else
            f", {percent(abs(q) / loop.load)} of its load" if unit not in loop.left_out and loop.load else
            f", which the total on {_names([u.id for u in loop.makers])} leaves out")
    return f"{unit} {'gives' if q < 0 else 'takes'} {heat(q)} {'to' if q < 0 else 'from'} the {loop.name}{part}"


def _loop_beyond(read: Read, a: str, b: str) -> ProbeLoop | None:
    """The loop the heat of two units meets in, where a supplier hands the heat of its own loop on to it."""
    ways = [(u, loops_reached(read, u)) for u in (a, b)]
    met = [x for x in read.loops.values() if all(x.agent in way for _, way in ways)]
    if not met:
        return None
    loop = min(met, key=lambda x: sum(len(way[x.agent]) for _, way in ways))
    said_so = " ".join(handed_words(u, way[loop.agent]) if way[loop.agent] else f"{role_of(loop, u)}." for u, way in ways)
    return ProbeLoop(id=loop.agent, label=loop.shown.label if loop.shown else loop.name, words=f"{said_so} {PIPES}")


def common_loop(read: Read, a: str, b: str) -> ProbeLoop | None:
    """The loop two units both are based on; when they share two, one whose total counts both, and then the one that
    carries most of their heat. Where they share none, the one their heat meets in."""
    both = [x for x in read.loops.values() if a in x.members and b in x.members]
    if not both:
        return _loop_beyond(read, a, b)

    def carried(loop: Loop) -> float:
        return math.fsum(abs(q) for u, q in loop.users if u.id in (a, b))

    loop = max(both, key=lambda x: (not {a, b} & x.left_out, carried(x)))
    maker = loop.makers[0].id if len(loop.makers) == 1 else None
    words = f"{role_of(loop, a)}. {role_of(loop, b)}."
    out = [u for u in (a, b) if u in loop.left_out]
    if out:
        fed = [u for u in (a, b) if u not in out and u != maker]
        words += (f" {maker} supplies it to {fed[0]}." if maker and fed else "") + f" The file does not say what supplies {_names(out)}."
    elif maker and {a, b} & {u.id for u, _ in loop.saving}:
        words += f" {maker} supplies that much less."
    elif maker and maker not in (a, b):
        words += f" {maker} supplies it to both."
    elif maker:
        other = b if maker == a else a
        words += (f" Heat goes from {other} to {maker} with the returning {loop.name}." if loop.cooling else f" Heat goes from {maker} to {other} with it.")
    more = [x.name for x in both if x is not loop]
    if more:
        words += f" Both are on the {_names(more)} loop{'s' if len(more) > 1 else ''} too."
    return ProbeLoop(id=loop.agent, label=loop.shown.label if loop.shown else loop.name, words=f"{words} {PIPES}")
