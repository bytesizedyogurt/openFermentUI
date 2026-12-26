"""Whether one thing affected one value of a run (docs/api/sff.md, Influence).

Three rungs, climbed as far as the record allows:

    connected     the value's trace names it, a heating or cooling loop holds
                  both, or the file's streams run from it to the value
    used          the model read it for this value: an input of the run (set or
                  left at its default) or a value of the file that the trace
                  reaches; the words say how many of its steps are relations
                  that give the recorded number back
    demonstrated  two runs of this project, of one plant and configuration,
                  both solved again, differ in it alone and the value moved

A simulator solves a whole plant together, so an input of a unit upstream went
into the streams a value rests on. The record states no relation that carries
it through, so that is a connection until a trace or a pair of runs shows more.
Streams and loops carry material and heat, so a price, a cost or a size of a
unit's design is tied to a flow or a duty by a trace or a pair of runs alone.

A run that set nothing is read as the package built the plant. Any other is
solved again, which moves recycles and duties by itself, so a pair that mixes
the two shows no effect of the input, and stands in no list beside a pair that
shows one. One run stands for each value of the input tried.

A loop's load may hold while its parts move against each other. The answer then
gives the parts, for the total alone would read as no effect.

A run that was given a value its input cannot have (`params.limits_check`) is
evidence of nothing: the simulator answered it, and no plant stands behind the
answer. It is left out of every pair, and the words name the run, the input and
the value it holds.

What stands outside the plant (a context record a person kept, a general
reference) is excluded only when the record establishes it: the run is one of
ours, its parameter list is the plant's whole list as the run read it back,
nothing in it names a thing of that kind, and the file states the fixed values
that stand where such a reading would enter. A file with no run behind it
leaves the question open, and the answer names the missing link.

    GET /api/flowsheets/{id}/influence?of=&on=
"""
from __future__ import annotations

import re
from collections import deque
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy import and_, func, select

from .. import db
from ..basis import SET_ORIGINS, is_set
from ..db import models as t
from ..db import rows
from ..models import (Influence, InfluenceEnd, InfluenceQuantity, InfluenceRun, InfluenceStanding, InfluenceStep,
                      InfluenceTested, InfluenceVerdict, ProbeLoop)
from ..params import limits_check
from . import library
from .sheet import FIELDS, Read, RefRefused, Resolved, find, number, read as read_record, same_unit
from .sheet_loops import KJ_PER_HR_IN_MW, PIPES, common_loop, degrees, handed_words, heat, loops_reached, role_of
from .sheet_probe import _Graph, _listed, _path
from .sheet_trace import (BALANCE, CLOSES, _outlet_held, _param_origin, _param_ref, _property_basis, _who, draft, duty_of, follows, hands_on, rests_on,
                          said, share)

# A value moved when it changed by more than MOVED, the size the workspace marks a
# difference between two runs from, and held still when it changed by no more than
# STILL: two runs solved alike give a number an input has no part in back to within
# a few units of a float's last place. What lies between is said, and settles nothing.
MOVED = 1e-5
STILL = 1e-12
# Numbers this near nothing are what is left of larger ones that cancel.
NOTHING_THERE = 1e-9
MAX_WALK = 6000
MAX_REFS = 12
# The pairs of runs an answer lists, and how many are read before it is given.
MAX_PAIRS = 6
MAX_READ = 20
MAX_RUNS = 400

# What the parameters of a run would be called if one took a reading of the kind.
_KIND_WORDS = {
    "weather": r"weather|ambient|wet bulb|dry bulb|humidity|climate|season|rainfall|wind|solar|sun|sunlight|irradiance|insolation|outdoor",
    "place": r"site|city|location|latitude|longitude|region|district|altitude|elevation",
    "water": r"watershed|river|basin|aquifer|withdrawal|groundwater",
}
_KIND_OF = {"weather": "weather", "watershed": "water", "site": "place", "district": "place", "city": "place", "region": "place"}
# The unit of a rate: heat, power or a flow. Every other result of a unit's design is a size of the unit itself.
_RATE = re.compile(r"/(hr|h|s|min)$|^[kM]?W$|^(hp|gpm)$")


# ── words ───────────────────────────────────────────────────────────────


def _low(text: str) -> str:
    """A label inside a sentence: its first letter small, an acronym left as it is."""
    return text[:1].lower() + text[1:] if len(text) < 2 or not text[1].isupper() else text


def _up(text: str) -> str:
    """The start of a sentence: a word takes a capital, and a unit's or a stream's id stays as the file writes it."""
    return text[:1].upper() + text[1:] if re.match(r"(the|at|from|over) ", text) else text


def _down(text: str) -> str:
    """A sentence set inside another."""
    return text[:1].lower() + text[1:]


def tell(value: Any, unit: str) -> str:
    """A value as an engineer says it: a temperature in °C, a duty in MW, the rest in its own unit."""
    n = number(value)
    if n is None:
        return "no value" if value is None else str(value)
    if unit == "K":
        return degrees(n, unit)
    return f"{n / KJ_PER_HR_IN_MW:.4g} MW" if unit in ("kJ/hr", "kJ/h") else said(n, unit)


def _tell_change(read: Read, ref: str, a: float, b: float, unit: str) -> str:
    """How far a value moved from `a` to `b`. Heat that goes the same way in both is told by its size, in the words the
    workspace's comparison uses, for the sign of a duty says which way the heat goes."""
    size = abs(b - a)
    node, _, rest = ref.rpartition(":")
    duty = node.startswith("unit:") and rest == "derived.duty"
    if same_unit(unit) == "kJ/hr" and a * b > 0 and (duty or rest.startswith("utility.") or rest == "load"):
        passed = duty and (held := duty_of(read, node[len("unit:"):])) is not None and held.how in ("pair", "area")
        way = "" if not duty else " passed" if passed else " cooling" if a < 0 else " heating"
        return f"{tell(size, unit)} {'more' if abs(b) > abs(a) else 'less'}{way}"
    return f"a change of {'+' if b > a else '−'}{f'{size:.3g} K' if unit == 'K' else tell(size, unit)}"


def named(read: Read, ref: str) -> str:
    """What a ref names, inside a sentence."""
    at = find(read, ref)
    if ref == at.target:
        return f"the {_low(at.label)}" if ref.startswith("loop:") else at.label
    v = read.values.get(ref)
    kind, label = ref.partition(":")[0], _low(v.label) if v is not None else ""
    if kind == "run":
        return f"the {label}"
    if kind == "loop":
        loop = _low(at.label.partition(": ")[0])
        return f"the {loop.removesuffix(' loop')} {label}" if at.target.startswith("unit:") else f"the {loop}'s {label}"  # type: ignore[union-attr]
    if v is None:  # a component's flow in a stream
        return f"the {at.label.partition(': ')[2].removesuffix(' flow')} in {at.label.partition(': ')[0]}"
    who = at.target.partition(":")[2] if at.target.startswith("unit:") else at.label[: -len(v.label) - 2]  # type: ignore[union-attr]
    for end, verb in ((" used", "uses"), (" supplied to the site", "supplies"), (" produced", "makes"), (" saved by heat integration", "saves")):
        if ":utility." in ref and label.endswith(end):
            return f"the {label.removesuffix(end)} {who} {verb}"
    return f"{who}'s {label}"


def _param_named(read: Read, key: str) -> str:
    ref, label = _param_ref(read, key), _low(read.params[key][0].label.partition(", ")[0])
    return named(read, ref) if ref else f"the {label} in the dry feed" if key.startswith("feed.dry.") else f"the {label}"


# ── the value's trace, walked back ──────────────────────────────────────


@dataclass
class Walk:
    """Every value the trace of `on` leads to, each with the value whose trace
    named it, nearest first; and the run's parameters met on the way."""

    on: str
    came: dict[str, str | None]
    params: dict[str, str]

    def chain(self, ref: str) -> list[str]:
        """The values from `ref` to the one asked of."""
        out, at = [ref], self.came[ref]
        while at is not None:
            out.append(at)
            at = self.came[at]
        return out


def _walk(read: Read, on: str) -> Walk:
    out = Walk(on, {on: None}, {})
    todo = deque([on])
    while todo and len(out.came) < MAX_WALK:
        at = todo.popleft()
        d, held = draft(read, at), read.values.get(at)
        for key in (*sorted(d.params), *([held.settable] if held is not None and held.settable else [])):
            out.params.setdefault(key, at)
        if at == on or follows(read, at, out.came[at]):
            for ref in sorted(rests_on(read, at)):
                if ref not in out.came:
                    out.came[ref] = at
                    todo.append(ref)
    return out


# ── what is asked about ─────────────────────────────────────────────────


@dataclass
class Asked:
    """What is asked about, as the ladder reads it."""

    end: InfluenceEnd
    said: str
    # the values of the sheet it is, or that stand on it
    refs: set[str] = field(default_factory=set)
    # the units and streams it stands on
    nodes: set[str] = field(default_factory=set)
    # the run's parameters that are it, or that stand on it
    params: list[str] = field(default_factory=list)
    loops: set[str] = field(default_factory=set)
    whole: bool = False  # a unit, a stream, an area or a loop, with several values
    component: str | None = None
    # the stream whose state it is part of: a temperature, an amount, a part of the composition
    state: str | None = None
    # a price, a cost or a term of the cash flow: money, which no stream or loop carries
    money: bool = False
    # the unit whose design it is a size of, which no stream or loop carries either
    sized: str | None = None
    # the unit's utility that is the same heat as the duty asked about, or its duty when the utility was asked
    same: str | None = None
    # what it is of, outside the plant: weather, place, water or general
    outside: str | None = None
    names: tuple[str, ...] = ()


def _param_node(read: Read, key: str) -> str | None:
    """The unit or stream a run parameter stands on."""
    head, _, rest = key.partition(".")
    if head in ("unit", "rxn"):
        node = f"unit:{rest.partition('.')[0]}"
    elif head == "stream":
        node = f"stream:{rest.rpartition('.')[0]}"
    elif head == "feed" and read.feedstock:
        node = f"stream:{read.feedstock}"
    else:
        return None
    kind, _, at = node.partition(":")
    return node if at in (read.units if kind == "unit" else read.streams) else None


def _asked(read: Read, of: str, project_id: str) -> Asked:
    kind, _, rest = of.partition(":")
    if kind == "context":
        body = _context(project_id, rest)
        if body is None:
            raise RefRefused(f"the project keeps no context record {rest!r}")
        name = str(body.get("name") or rest)
        return Asked(InfluenceEnd(ref=of, label=name), name, outside=_KIND_OF.get(str(body.get("kind")), "place"), names=(rest, name))
    if kind == "reference":
        label = _reference(rest)
        if label is None:
            raise RefRefused(f"there is no general reference {rest!r}")
        words = f"{rest} {label}".lower()
        about = "weather" if re.search(r"atmospher|\bair\b|weather|solar|\bsun|troposphere|stratosphere", words) else "general"
        return Asked(InfluenceEnd(ref=of, label=label), _low(label) if label.startswith("The ") else label, outside=about, names=(rest, label))
    if kind == "component":
        return _component(read, of, rest)
    if kind == "run-input":
        return _run_input(read, of, rest)
    if kind not in ("unit", "stream", "loop", "run", "area"):
        raise RefRefused(f"{of!r} names nothing to ask about: it starts with unit:, stream:, loop:, run:, area:, run-input:, component:, context: or reference:")
    at = find(read, of)
    if of == at.target:
        return _thing(read, at)
    params = [k for k in read.params if _param_ref(read, k) == of]
    same = _same_heat(read, of)
    return Asked(InfluenceEnd(ref=of, label=at.label, value=at.value, unit=at.unit), named(read, of), refs={of} | ({same} if same else set()), params=params, state=_state(at.target, of),
                 money=_is_money(read, of), sized=_sized(at), same=same,
                 nodes={at.target} if at.target and not at.target.startswith("loop:") else set(),
                 loops={at.target[5:]} if at.target and at.target.startswith("loop:") else set())


def _state(target: str | None, ref: str | None) -> str | None:
    """The stream a ref gives the temperature, the amount or a part of the composition of: what its enthalpy is worked out at."""
    if target is None or ref is None or not target.startswith("stream:"):
        return None
    held = ref[len(target) + 1:]
    return target[len("stream:"):] if held in ("temperature", "massFlow", "molarFlow") or held.startswith("component.") else None


def _sized(at: Resolved) -> str | None:
    """The unit whose design a value is a size of: a result of the design that is no rate of heat, power or flow."""
    if at.target is None or not at.ref.startswith("unit:"):
        return None
    result = at.ref.removeprefix(f"{at.target}:result.")
    return at.target[len("unit:"):] if result != at.ref and "duty" not in result.lower() and not _RATE.search(same_unit(at.unit)) else None


def _is_money(read: Read, ref: str) -> bool:
    """Whether a value is a price, a cost or a rate of return."""
    v = read.values.get(ref)
    return v is not None and ("USD" in v.unit or "$" in v.unit or ref == "run:price.IRR" or ":cost." in ref or ref.endswith(":price"))


def _same_heat(read: Read, ref: str) -> str | None:
    """The other name of a unit's heat: its duty and its one utility, when the two are the same number."""
    node, _, rest = ref.rpartition(":")
    u = read.units.get(node.removeprefix("unit:")) if node.startswith("unit:") else None
    if u is None or len(u.heat) != 1:
        return None
    pair = [f"{node}:derived.duty", f"{node}:utility.{next(iter(u.heat))}"]
    if ref not in pair or any(x not in read.values for x in pair):
        return None
    duty, used = number(read.values[pair[0]].value), next(iter(u.heat.values()))
    return pair[1 - pair.index(ref)] if duty and used and abs(abs(duty) - abs(used)) <= CLOSES * abs(used) else None


def _thing(read: Read, at: Resolved) -> Asked:
    """A unit, a stream, an area or a loop, with every value on it."""
    kind, _, key = at.ref.partition(":")
    out = Asked(InfluenceEnd(ref=at.ref, label=at.label), named(read, at.ref), whole=True)
    if kind == "loop":
        out.loops = {key}
        out.refs = {r for r in read.values if r.startswith(f"{at.ref}:")}
        return out
    out.nodes = {f"unit:{u}" for a in read.sheet.areas if a.id == key for u in a.unitIds} if kind == "area" else {at.ref}
    out.refs = {r for r in read.values if r.startswith(tuple(f"{n}:" for n in out.nodes)) and find(read, r).target in out.nodes and not r.startswith("loop:")}
    if kind == "stream":
        out.refs |= {f"{at.ref}:component.{c}" for c in read.streams[key].fractions}
    out.params = [k for k in read.params if _param_node(read, k) in out.nodes]
    return out


def _component(read: Read, of: str, name: str) -> Asked:
    """A chemical of the file: the streams that carry it, and what their composition enters."""
    if name not in {c.id for c in read.sheet.components} and not any(name in s.holds or name in s.fractions for s in read.streams.values()):
        raise RefRefused(f"the file lists no chemical {name!r}")
    carry = {k for k, s in read.streams.items() if name in s.holds}
    fields = [f for f in FIELDS if f != "price"]
    params = [k for k in (f"feed.dry.{name}", *(["feed.moisture"] if name == "Water" else [])) if k in read.params]
    return Asked(InfluenceEnd(ref=of, label=name), name, refs={f"stream:{k}:{f}" for k in carry for f in (f"component.{name}", *fields)},
                 nodes={f"stream:{k}" for k in carry}, params=params, component=name)


def _no_list(read: Read) -> str:
    """Why the inputs the model read are not all known."""
    return ("No run of this project stands behind this file, so the inputs its model read are not known here." if read.run is None else
            "The run behind this file keeps no list of its plant's parameters, so the inputs its model read are not all known here.")


def _run_input(read: Read, of: str, key: str) -> Asked:
    if key not in read.params:
        raise RefRefused(f"the run has no input {key!r}" if read.params else f"no run input can be named: {_down(_no_list(read)).rstrip('.')}")
    spec, v = read.params[key]
    ref, node = _param_ref(read, key), _param_node(read, key)
    return Asked(InfluenceEnd(ref=of, label=spec.label, value=v.value, unit=_param_unit(read, key)), _param_named(read, key), refs={ref} if ref else set(),
                 params=[key], nodes={node} if node else set(), state=_state(node, ref),
                 money=key.startswith("tea.") or "USD" in spec.unit or "$" in spec.unit or key.endswith("price"))


async def _one(project_id: str, table: Any, row_id: str) -> dict[str, Any] | None:
    async with db.session() as s:
        return await rows.body(s, table, project_id, row_id)


def _context(project_id: str, record_id: str) -> dict[str, Any] | None:
    """A context record of the project, as a person kept it (project_state.py, kind `contexts`)."""
    return db.run(_one(project_id, t.contexts, record_id))


def _reference(key: str) -> str | None:
    """The label of a general reference number (engine/scale_references.py)."""
    from .scale_references import REFERENCES

    held = REFERENCES.get(key)
    if held is None:
        return None
    return str(held["label"] if isinstance(held, dict) else held.label)


# ── connected ───────────────────────────────────────────────────────────


@dataclass
class Tie:
    """What ties the thing asked about to the value: the nearest place it
    stands in the trace, the way the streams run, and the loop both are on."""

    itself: bool = False  # it is the value asked of
    hit: str | None = None  # the value of the trace that is it, or where its parameter entered
    key: str | None = None  # the parameter, when it is one of the run's
    hits: int = 0
    chain: list[str] = field(default_factory=list)
    joined: bool = False  # a relation that ties the two and says nothing of which was set first
    state: bool = False  # it is part of the state the hit was worked out at
    way: list[str] | None = None  # the streams from it to the value
    away: list[str] | None = None  # the streams from the value to it
    loop: ProbeLoop | None = None
    handed: bool = False  # its heat reaches that loop because a supplier hands its own loop's heat on
    check: str | None = None  # the value of it that the trace holds the number against, as a second way
    apart: str | None = None  # why a loop both are written on ties nothing: the supplier's total leaves one out
    left: tuple[str, ...] = ()  # the units that total leaves out
    unsummed: bool = False  # the value is that loop's own sum, which leaves it out

    @property
    def traced(self) -> bool:
        return self.hit is not None


def _tie(read: Read, asked: Asked, at: Resolved, walk: Walk) -> Tie:
    out = Tie(itself=walk.on in asked.refs)
    met = [(len(walk.chain(r)), r, None) for r in walk.came if r in asked.refs] + [(len(walk.chain(walk.params[k])), walk.params[k], k) for k in asked.params if k in walk.params]
    if met:
        _, out.hit, out.key = min(met, key=lambda x: (x[0], x[2] is None, x[1]))
        out.hits, out.chain = len({r for _, r, _ in met}), walk.chain(out.hit)
        out.key = out.key or next((k for k in asked.params if _param_ref(read, k) == out.hit), None)
    elif asked.state and (h := f"stream:{asked.state}:enthalpyFlow") in walk.came:
        out.hit, out.hits, out.chain, out.state = h, 1, walk.chain(h), True
        out.key = asked.params[0] if asked.params else None
    if out.hit is not None and not out.itself:
        d = draft(read, walk.on)
        out.joined = not d.follow and (d.ends == BALANCE or d.relation is None)
    if out.hit is None:
        out.check = next((o.ref for rel in draft(read, walk.on).others if rel.closes for o in rel.ops if o.ref in asked.refs), None)
    if asked.money or asked.sized:
        return out  # streams and loops carry material and heat
    mine = {n[5:] for n in asked.nodes if n.startswith("unit:")}
    if at.target is None:
        return out
    if at.target.startswith("loop:"):
        x = read.loops[at.target[5:]]
        on_it = sorted(x.members & mine)
        if counted := [u for u in on_it if u not in x.left_out]:
            out.loop = ProbeLoop(id=x.agent, label=x.shown.label, words=f"{_up(role_of(x, counted[0]))}.")
        elif on_it:
            out.apart, out.left = ". ".join(role_of(x, u) for u in on_it[:3]) + ".", tuple(on_it)
            out.unsummed = at.ref.endswith((":load", ":flow")) or ":flow." in at.ref
        elif ways := [(len(steps), u, steps) for u in sorted(mine) if (steps := loops_reached(read, u).get(x.agent))]:
            _, one, steps = min(ways, key=lambda w: w[:2])
            out.loop, out.handed = ProbeLoop(id=x.agent, label=x.shown.label, words=handed_words(one, steps)), True
        return out
    if at.target not in asked.nodes and asked.nodes:
        graph = _Graph(read)
        out.way = graph.shortest(sorted(asked.nodes), {at.target}, set(), set())
        out.away = graph.shortest([at.target], asked.nodes, set(), set())
    if at.target.startswith("unit:"):
        here = at.target[5:]
        if asked.loops:
            on_it = [read.loops[a] for a in sorted(asked.loops) if here in read.loops[a].members]
            if x := next((x for x in on_it if here not in x.left_out), None):
                out.loop = ProbeLoop(id=x.agent, label=x.shown.label, words=f"{role_of(x, here)}.")
            elif on_it:
                out.apart, out.left = f"{role_of(on_it[0], here)}.", (here,)
        elif len(asked.nodes) == 1 and len(mine) == 1 and here not in mine:
            one = next(iter(mine))
            both = [x for x in read.loops.values() if {one, here} <= x.members]
            if any(not {one, here} & x.left_out for x in both):
                out.loop = common_loop(read, one, here)
            elif both:
                out.apart, out.left = f"{role_of(both[0], one)}. {role_of(both[0], here)}.", tuple(sorted({one, here} & both[0].left_out))
            elif beyond := common_loop(read, one, here):
                out.loop, out.handed = beyond, True
    return out


def _beside(read: Read, parent: str, child: str) -> str | None:
    """What a trace says of a value it names outside its relation; None for one the relation puts in."""
    d = draft(read, parent)
    if d.relation is not None and child in {o.ref for o in d.relation.ops}:
        return None
    return next((o.source for o in d.ops if o.ref == child), None)


def _reads(read: Read, chain: list[str], on: str) -> str:
    """How the trace of `on` takes in the first value of `chain`, in words that hold it to what each step shows."""
    steps = [_beside(read, parent, child) for child, parent in zip(chain, chain[1:])]
    named_so = [s for s in steps if s is not None]
    if not named_so:
        return f"The trace of {on} reads it, by {'a relation that gives' if len(steps) == 1 else f'{len(steps)} relations that give'} the recorded number{'s' if len(steps) != 1 else ''} back."
    if len(steps) == 1:
        if draft(read, chain[-1]).standing == "solved":
            return f"The trace of {on} lists it among the numbers that value was solved from."
        return f"The trace of {on} lists it: {named_so[0]}."
    closed = len(steps) - len(named_so)
    relations = f"{closed} {'is a relation that gives the recorded number' if closed == 1 else 'are relations that give the recorded numbers'} back, and " if closed else ""
    return f"The trace of {on} reaches it in {len(steps)} steps: {relations}{len(named_so)} {'is' if len(named_so) == 1 else 'are'} named in words in the traces between."


def _open_streams(read: Read, asked: Asked, target: str) -> list[str]:
    """The streams that leave the file's list of units below the thing asked
    about, or enter it above the value: where a path the file does not show could run."""
    graph = _Graph(read)
    near = set(graph.reach(set(asked.nodes), graph.next)) | set(graph.reach({target}, graph.back))
    return [s.id or s.key for s in read.sheet.streams if s.role == "unresolved" and f"stream:{s.key}" in near]


def _same_words(read: Read, asked: Asked, ref: str | None) -> str:
    """That a unit's duty and its one utility are one heat, when the trace names the other of the two."""
    return f"{_up(asked.said)} is the same heat as {named(read, ref)}. " if ref is not None and ref == asked.same else ""


def _trace_words(read: Read, asked: Asked, tie: Tie, on: str) -> str:
    """How the trace leads to it."""
    hit, between = tie.hit, [named(read, r) for r in reversed(tie.chain[1:-1])]
    if tie.state:
        return f"It is part of the state of {read.streams[asked.state].id or asked.state}, whose enthalpy flow the trace of {on} names."  # type: ignore[index]
    what = _param_named(read, tie.key) if tie.key and _param_ref(read, tie.key) != hit else named(read, hit)  # type: ignore[arg-type]
    if tie.key and _param_ref(read, tie.key) != hit and hit != tie.chain[-1]:
        between.append(named(read, hit))  # type: ignore[arg-type]
    through = f", by way of {_listed(between[:4])}{f' and {len(between) - 4} steps more' if len(between) > 4 else ''}" if between else ""
    if asked.component:
        return f"{_carried(read, asked.component, tie)} The trace of {on} names {named(read, hit)}{through}."  # type: ignore[arg-type]
    if asked.whole:
        return f"{'One value' if tie.hits == 1 else f'{tie.hits} values'} of {asked.said} stand{'s' if tie.hits == 1 else ''} in the trace of {on}. The nearest is {what}{through}."
    return f"{_same_words(read, asked, hit)}The trace of {on} names {what}{through}."


def _carried(read: Read, name: str, tie: Tie) -> str:
    key = find(read, tie.hit).target[len("stream:"):]  # type: ignore[index,arg-type]
    s = read.streams[key]
    if name not in s.fractions:
        return f"{s.id or key} carries {name}. The file states its share of each phase and no phase's flow, so its part of the whole stream is open."
    return f"{s.id or key} carries {name}, {share(s.fractions[name])} of its {'mass' if s.basis == 'mass' else 'amount'}."


def _connected(read: Read, asked: Asked, at: Resolved, tie: Tie, on: str) -> InfluenceStep:
    if tie.itself:
        return InfluenceStep(kind="connected", standing="yes", words=f"This is {on} itself.", refs=[at.ref])
    refs, words = [], []
    if tie.traced:
        refs, words = tie.chain[:MAX_REFS], [_trace_words(read, asked, tie, on)]
    if tie.way:
        refs = refs or [n for n in tie.way][:MAX_REFS]
        if not tie.traced:
            words.append(f"The file's streams lead there: {_down(_path(read, tie.way, 'a-to-b').words)}")
    if tie.loop is not None:
        refs = refs or [f"loop:{tie.loop.id}"]
        if not tie.traced:
            told = tie.loop.words.removesuffix(PIPES).rstrip()
            words.append(told if tie.handed else f"Both stand on the {_low(tie.loop.label)}. {told}")
    if tie.check is not None:
        refs = refs or [tie.check]
        words.append(f"{_same_words(read, asked, tie.check)}The trace of {on} holds the number against {named(read, tie.check)}, a second way to it.")
    if words:
        return InfluenceStep(kind="connected", standing="yes", words=" ".join(words), refs=refs)
    if asked.money and at.target is not None:
        return InfluenceStep(kind="connected", standing="no", words=f"It is a term of the plant's costs or cash flow, and the file's streams and loops carry material and heat. The trace of {on} does not name it.")
    if asked.sized:
        return _size_apart(read, asked, at, on)
    if tie.apart is not None:
        end = f"The sum behind {on} leaves {_listed(list(tie.left))} out." if tie.unsummed else f"The file does not say what supplies {_listed(list(tie.left))}, so whether the two share it is open."
        return InfluenceStep(kind="connected", standing="no" if tie.unsummed else "unknown", words=f"{tie.apart} {end}")
    if not asked.nodes or at.target is None or at.target.startswith("loop:"):
        where = "It stands on no unit or stream" if not asked.nodes else f"{_up(on)} stands on no one unit"
        return InfluenceStep(kind="connected", standing="unknown", words=f"{where}, and the trace of {on} does not name it. The trace ends at values the simulator solved, and the record does not say what entered them.")
    if at.target in asked.nodes:
        return InfluenceStep(kind="connected", standing="yes", refs=[at.target], words=f"It stands on {find(read, at.target).label}, as {on} does. The trace of {on} does not name it.")
    where = asked.said if asked.whole or len(asked.nodes) != 1 else find(read, next(iter(asked.nodes))).label
    start = f"No stream that carries {asked.component} runs" if asked.component else f"No stream runs from {where}"
    out = f"{start} to {find(read, at.target).label}, no loop holds both, and the trace of {on} does not name it."
    if tie.away:
        out += f" The streams run the other way: {_down(_path(read, tie.away, 'a-to-b').words)}"
    if lost := _open_streams(read, asked, at.target):
        return InfluenceStep(kind="connected", standing="unknown", words=f"{out} {_listed(lost)} name{'s' if len(lost) == 1 else ''} a unit the file does not list, so a tie beyond is open.")
    return InfluenceStep(kind="connected", standing="no", words=out)


def _size_apart(read: Read, asked: Asked, at: Resolved, on: str) -> InfluenceStep:
    """A size of a unit's design beside a value whose trace does not name it."""
    of, standing = f"{_up(asked.said)} is a result of {asked.sized}'s design", "unknown"
    first = f"{of}, which BioSTEAM works out once the streams are solved, so no stream carries it on." if read.biosteam else f"{of}, and no stream of the file carries it on."
    if _is_money(read, at.ref):
        first += " A cost is worked out from the sizes of a design, and the file does not say which of them each cost rests on."
    elif _sized(at) == asked.sized:
        first += f" {_up(on)} is another, and the file does not say whether one rests on the other."
    elif read.biosteam:
        standing = "no"
    return InfluenceStep(kind="connected", standing=standing, words=f"{first} The trace of {on} does not name it.")  # type: ignore[arg-type]


# ── used ────────────────────────────────────────────────────────────────


def _param_unit(read: Read, key: str) -> str:
    """The unit of a run's input, as the sheet shows the value where it holds it."""
    ref = _param_ref(read, key)
    return read.values[ref].unit if ref else read.params[key][0].unit


def _input_words(read: Read, key: str) -> str:
    """How the run came by one of its inputs."""
    v, unit = read.params[key][1], _param_unit(read, key)
    value, name = tell(v.value, unit), _param_named(read, key)
    if _set_here(read, key):
        return f"The run was given {value} for {name} ({_who(_param_origin(read, key))})."
    if v.libraryDefault is not None and _apart(v.value, v.libraryDefault) > STILL:
        return f"The run read {name} at {value}, as the plant was solved; the package starts from {tell(v.libraryDefault, unit)}."
    return f"The run read {name} at the package's own value, {value}."


def _set_here(read: Read, key: str) -> bool:
    source = read.params[key][1].source
    return source is not None and is_set(source)


def _solved_near(read: Read, walk: Walk) -> list[str]:
    """The streams nearest the value in its trace whose numbers the simulator solved."""
    keys = [find(read, r).target for r in walk.came if r.startswith("stream:")]
    return list(dict.fromkeys(read.streams[k[7:]].id or k[7:] for k in keys if k and read.streams[k[7:]].source))[:3]


def _used(read: Read, asked: Asked, at: Resolved, tie: Tie, walk: Walk, on: str, held: tuple[str, str] | None) -> InfluenceStep:
    def step(standing: str, words: str, refs: list[str]) -> InfluenceStep:
        return InfluenceStep(kind="used", standing=standing, words=words, refs=refs)  # type: ignore[arg-type]

    if tie.traced and tie.joined:
        two = f"{named(read, tie.hit)} and {on}"  # type: ignore[arg-type]
        words = f"A balance joins {two}. {BALANCE}" if draft(read, at.ref).ends == BALANCE else f"The record states {two}, and does not say which was set from the other."
        return step("unknown", words, tie.chain[:2])
    if tie.traced:
        ref = tie.hit or ""
        if tie.state:
            first = f"{_input_words(read, tie.key)} " if tie.key else ""
            return step("yes", f"{first}{_state_words(read, asked.state or '', ref, on)}", [ref])
        if tie.key:
            own = _param_ref(read, tie.key)
            if own is None:
                how = f"The trace of {named(read, ref)} lists it among the run's parameters." + (f" {_reads(read, tie.chain, on)}" if len(tie.chain) > 1 else "")
            else:
                how = "It is an input of the run." if tie.itself else _reads(read, tie.chain if own == ref else [own, *tie.chain], on)
            return step("yes", f"{_input_words(read, tie.key)} {how}", [own or ref])
        if tie.itself:
            return step("unknown", f"{_up(on)} is a result of the run." if draft(read, ref).standing != "given" else f"{_up(on)} is stated by the file as an input.", [ref])
        if asked.component:
            return step("yes", _composition_words(read, asked.component, ref, on), [ref])
        what, value = named(read, ref), tell(find(read, ref).value, find(read, ref).unit)
        stated = f"The file states {what} as a fixed input, {value}." if draft(read, ref).standing == "given" else f"{_same_words(read, asked, ref)}{_up(what)} is {value} in this record."
        return step("yes", f"{stated} {_reads(read, tie.chain, on)}", [ref])
    if held is not None:
        return step(held[0], held[1], [at.ref])
    if tie.check is not None:
        return step("unknown", f"{_up(named(read, tie.check))} is a second way to the same number, and the record does not say which of the two was set from the other.", [tie.check])
    return _upstream(read, asked, at, tie, walk, on, step)


def _package(read: Read, key: str) -> str | None:
    return next((v for k, v in _property_basis(read, read.streams[key]) if k == "Property method"), None)


def _state_words(read: Read, key: str, ref: str, on: str) -> str:
    package = _package(read, key)
    how = f"the property package works that out from the stream's temperature, amount and composition ({package})" if package else "an enthalpy is worked out from the stream's temperature, amount and composition"
    return f"The trace of {on} reads {named(read, ref)}, and {how}."


def _composition_words(read: Read, name: str, ref: str, on: str) -> str:
    package = _package(read, find(read, ref).target[len("stream:"):])  # type: ignore[index]
    quantity = named(read, ref)
    if ref.endswith((":enthalpyFlow", ":volumetricFlow", ":temperature", ":pressure")):
        how = f"The property package worked with that composition ({package})." if package else "The file names no property package for it."
        return f"The trace of {on} reads {quantity}, a property of the stream as mixed, with {name} in it. {how}"
    return f"The trace of {on} reads {quantity}, and {name} is part of that flow."


def _upstream(read: Read, asked: Asked, at: Resolved, tie: Tie, walk: Walk, on: str, step: Any) -> InfluenceStep:
    """What can be said when the trace does not reach it: a simulator solves
    the plant whole, so what stands upstream went into the solved streams."""
    solved = _solved_near(read, walk)
    first = ""
    if asked.params and not asked.whole:
        first = _input_words(read, asked.params[0]) + " "
    elif asked.whole and asked.params:
        first = f"The run's parameter list holds {len(asked.params)} input{'s' if len(asked.params) != 1 else ''} of {asked.said}. "
    if tie.way:
        what = f"{on} rests on {_listed(solved)}, which the simulator solved with the whole plant." if solved else f"the simulator solved {on} with the whole plant."
        words = f"{first}It stands upstream, and {what} So it went into that solution. No relation in the record carries it through to this value, and the size of its part is open."
    elif asked.sized:
        words = "The record shows no place where the model read it for this value."
    else:
        words = f"{first}The trace of {on} does not reach it, and the record shows no other place where the model read it for this value."
    return step("unknown", words, [f"stream:{k}" for k, s in read.streams.items() if (s.id or k) in solved][:MAX_REFS] if tie.way else [])


# ── demonstrated ────────────────────────────────────────────────────────


@dataclass
class Sibling:
    """Another run of the same plant and configuration, as its row states it."""

    id: str
    record: str | None
    title: str | None
    given: dict[str, tuple[Any, str]]
    # everything else that must be the same: versions, settings, precision
    rest: frozenset[tuple[str, str]]
    outputs: dict[str, tuple[Any, str]]
    # an input it was given at a value the input cannot have, in words; such a run is no evidence
    impossible: str | None = None

    @property
    def as_built(self) -> bool:
        """A run that set nothing is read as the package built the plant; any other is solved again."""
        return not self.given


async def _runs_of(project_id: str, engine: str, plant: str, configuration: str | None) -> list[tuple[Any, ...]]:
    r, c = t.runs.c, t.scenarios.c
    q = (select(r.id, r.body["inputs"], r.body["sff"]["recordId"].astext, r.body["outputs"]["values"], r.body["versions"], r.body["toolVersion"].astext, c.body["title"].astext)
         .select_from(t.runs.outerjoin(t.scenarios, and_(c.project_id == r.project_id, c.id == r.body["scenarioId"].astext)))
         .where(r.project_id == project_id, r.status == "done", r.engine == engine, r.body["plant"].astext == plant,
                func.coalesce(r.body["configuration"].astext, "") == (configuration or ""))
         .order_by(r.created_at.desc(), r.id).limit(MAX_RUNS))
    async with db.session() as s:
        return [tuple(x) for x in (await s.execute(q)).all()]


def _siblings(read: Read, project_id: str) -> list[Sibling]:
    """Every run of this plant and configuration in the project, oldest first, this one among them."""
    assert read.run is not None
    out = []
    for rid, inputs, record, values, versions, tool_version, title in _runs_ordered(read, project_id):
        given, rest = {}, {("tool version", str(tool_version))} | {(k, str(v)) for k, v in (versions or {}).items()}
        for i in inputs or []:
            q = i.get("quantity") or {}
            if (q.get("origin") or {}).get("kind") in SET_ORIGINS:
                given[i.get("name")] = (q.get("value"), str(q.get("unit") or ""))
            else:
                rest.add((str(i.get("name")), str(q.get("value"))))
        out.append(Sibling(rid, record, title, given, frozenset(rest), {v["name"]: (v["quantity"].get("value"), str(v["quantity"].get("unit") or "")) for v in values or []},
                           _impossible(read, given)))
    return out


def _impossible(read: Read, given: dict[str, tuple[Any, str]]) -> str | None:
    """The first input a run was given at a value the input cannot have, in words; None when there is none."""
    for key, (value, unit) in given.items():
        spec = read.params[key][0] if key in read.params else None
        said_ = limits_check(spec, value) if spec is not None and library.kept_in(spec, unit) else None
        if said_:
            return said_
    return None


def _runs_ordered(read: Read, project_id: str) -> list[tuple[Any, ...]]:
    run = read.run
    assert run is not None
    return db.run(_runs_of(project_id, run.engine, run.plant, run.configuration))[::-1]


def _mark(value: Any) -> str:
    n = number(value)
    return f"{n:.10g}" if n is not None else str(value)


@dataclass
class Pairs:
    """The runs that differ in one input alone, one for each value of it, set beside one of them."""

    key: str
    anchor: Sibling
    others: list[Sibling]
    # the run that stands for this one: it holds the same inputs and was solved again, as the run beside it was
    instead: Sibling | None = None


def _held_at(read: Read, run: Sibling, key: str) -> tuple[Any, str]:
    """What a run had for an input: what it was given, else the package's own value."""
    if key in run.given:
        value, unit = run.given[key]
        return value, _param_unit(read, key) if library.kept_in(read.params[key][0], unit) else unit
    return read.params[key][1].libraryDefault, _param_unit(read, key)


def _others_same(read: Read, run: Sibling, key: str) -> frozenset[tuple[str, str]]:
    """A run's every other input, one it set to the package's own value read as left alone."""
    own = {k: _mark(v) for k, (v, _) in run.given.items() if k != key and not (k in read.params and _mark(read.params[k][1].libraryDefault) == _mark(v))}
    return frozenset(own.items()) | run.rest


def _paired(read: Read, runs: list[Sibling], key: str, mine: str) -> tuple[list[Pairs], int]:
    """The groups of runs that differ in `key` alone, this run's own group
    first, and how many runs change it together with something else."""
    groups: dict[frozenset, list[Sibling]] = {}
    for r in runs:
        groups.setdefault(_others_same(read, r, key), []).append(r)
    found, held = [], set()
    for members in groups.values():
        at: dict[str, list[Sibling]] = {}
        for r in members:
            at.setdefault(_mark(_held_at(read, r, key)[0]), []).append(r)
        if len(at) < 2:
            continue
        held |= {r.id for r in members}
        # One run stands for each value: solved again before one read as built, and then the one that set this input and the fewest others.
        told = {v: min(rs, key=lambda r: (r.as_built, key not in r.given, len(r.given))) for v, rs in at.items()}
        solved = [v for v, r in told.items() if not r.as_built]
        own = next((r for r in members if r.id == mine), None)
        first = next((v for v, rs in at.items() if own in rs), None)
        # Two runs solved again compare cleanly, so one of them is set first when this run was read as built.
        if own is not None and not (own.as_built and len(solved) > 1):
            told[first] = own  # type: ignore[index]
        elif first not in solved:
            first = (solved or list(told))[0]
        anchor = told[first]  # type: ignore[index]
        found.append(Pairs(key, anchor, [r for v, r in told.items() if v != first], anchor if own is not None and own not in told.values() else None))
    found.sort(key=lambda p: (p.instead is None and mine not in {p.anchor.id, *(r.id for r in p.others)}, p.anchor.as_built or all(r.as_built for r in p.others), -len(p.others)))
    here = next((r for r in runs if r.id == mine), None)
    apart = sum(1 for r in runs if r.id not in held and here is not None and _mark(_held_at(read, r, key)[0]) != _mark(_held_at(read, here, key)[0]))
    return found, apart


def _gave(run: Sibling, on: str, project_id: str) -> tuple[Any, str] | None:
    """What a run gave for the value asked of; None when it states none."""
    if on.startswith("run:") and on[4:] in run.outputs:
        return run.outputs[on[4:]]
    if run.record is None:
        return None
    from .sff import FlowsheetNotFound

    try:
        at = find(read_record(run.record, project_id=project_id)[0], on)
    except (FlowsheetNotFound, RefRefused):
        return None
    return (at.value, at.unit) if at.value is not None else None


@dataclass
class Shown:
    """What the project's runs show of one input."""

    step: InfluenceStep
    key: str | None = None
    # what the pairs establish, in words, when they do
    fact: str | None = None
    # this run is in the pairs that show it, and every input of the thing asked about was tried
    settled: bool = False
    # the pairs are there and leave it open: a change less than reads as a move, or one under other settings alone
    open: bool = False
    # the value is a loop's load that held while its parts moved against each other
    traded: bool = False
    # the one run of a pair that was solved again, where the other was read as the package built the plant
    alone: InfluenceRun | None = None
    # the input the pairs differ in, the pair told in words, and where this run stands
    tested: InfluenceTested | None = None


@dataclass
class Beside:
    """One run beside the anchor: how far its value moved, and whether one of
    the two was read as the package built the plant while the other was solved
    again. Solving again moves recycles and the duties on them by itself, by
    any amount, so a mixed pair that moved shows nothing of the input."""

    run: Sibling
    moved: float
    mixed: bool

    @property
    def shows(self) -> bool:
        """The input moved the value: two runs solved alike differ in it alone."""
        return self.moved > MOVED and not self.mixed

    @property
    def small(self) -> bool:
        """The value changed between two runs solved alike, by less than reads as a move."""
        return STILL < self.moved <= MOVED and not self.mixed

    @property
    def still(self) -> bool:
        return self.moved <= STILL


def _apart(a: Any, b: Any) -> float:
    x, y = number(a), number(b)
    if x is None or y is None:
        return 0.0 if a == b else 1.0
    if x == y:
        return 0.0
    size = max(abs(x), abs(y))
    return abs(y - x) / size if size > NOTHING_THERE else MOVED


Group = tuple[Pairs, list[InfluenceRun], list[Beside]]


@dataclass
class Together:
    """The groups of runs set beside each other for one input: how many pairs
    were left unread, and how many state no value to compare."""

    key: str
    groups: list[Group] = field(default_factory=list)
    unread: int = 0
    silent: int = 0


def _set_beside(read: Read, key: str, pairs: list[Pairs], on: str, project_id: str) -> Together:
    """Each group with both results read, up to `MAX_READ` pairs in all."""
    out, left = Together(key), MAX_READ
    for p in pairs:
        base = _gave(p.anchor, on, project_id) if left else None
        if base is None:
            if left:
                out.silent += len(p.others)
            else:
                out.unread += len(p.others)
            continue
        shown, beside = [_row(read, p.key, p.anchor, base)], []
        for r in p.others:
            if not left:
                out.unread += 1
                continue
            left -= 1
            got = _gave(r, on, project_id)
            if got is None or got[1] != base[1]:
                out.silent += 1
                continue
            row = _row(read, p.key, r, got)
            row.against = p.anchor.id
            a, b = number(base[0]), number(got[0])
            row.change = InfluenceQuantity(value=b - a, unit=got[1]) if a is not None and b is not None else None
            shown.append(row)
            beside.append(Beside(r, _apart(base[0], got[0]), p.anchor.as_built != r.as_built))
        if beside:
            out.groups.append((p, shown, beside))
    return out


def _listing(groups: list[Group], told: Beside) -> list[InfluenceRun]:
    """The rows of an answer, `MAX_PAIRS` pairs at most: the pair told in
    words, then those that show the value move, each under the run it is set beside."""
    every = [(i, j, b) for i, (_, _, bs) in enumerate(groups) for j, b in enumerate(bs)]
    kept = {(i, j) for i, j, _ in sorted(every, key=lambda x: (x[2] is not told, not x[2].shows, x[0], x[1]))[:MAX_PAIRS]}
    out: list[InfluenceRun] = []
    for i, (_, rows_, bs) in enumerate(groups):
        here = [rows_[j + 1] for j in range(len(bs)) if (i, j) in kept]
        out += [rows_[0], *here] if here else []
    return out


def _row(read: Read, key: str, r: Sibling, gave: tuple[Any, str]) -> InfluenceRun:
    value, unit = _held_at(read, r, key)
    plain = f"{read.run.plant}{f', {read.run.configuration}' if read.run and read.run.configuration else ''}"  # type: ignore[union-attr]
    return InfluenceRun(runId=r.id, recordId=r.record, title=r.title or (f"{plain}, as the package sets it" if r.as_built else f"{plain}, run {r.id[:6]}"),
                        setTo=InfluenceQuantity(value=value, unit=unit), gave=InfluenceQuantity(value=gave[0], unit=gave[1]))


def _tested_named(read: Read, key: str) -> str:
    """An input by itself, away from the sheet that shows where it stands: a temperature held at the outlet says so."""
    ref = _param_ref(read, key)
    unit = read.units.get(ref.split(":")[1]) if ref and ref.startswith("unit:") else None
    if unit is not None and any(op.ref == ref for op in _outlet_held(read, unit)):
        return f"{unit.id}'s outlet temperature"
    return _param_named(read, key)


def _why_outside(read: Read, key: str, pair: Pairs, runs: list[Sibling], mine: str) -> str | None:
    """Why the open run is in no pair of the input."""
    own = next((r for r in runs if r.id == mine), None)
    if own is None:
        return None
    if own.impossible is not None:
        return own.impossible
    if own.as_built:
        again = f" Run {pair.instead.id[:6]} holds the same inputs and was solved again." if pair.instead is not None else ""
        return f"It set nothing, so it was read as the package built the plant, and solving again can move a value by itself.{again}"
    unlike = [k for k in read.params if k != key and _mark(_held_at(read, own, k)[0]) != _mark(_held_at(read, pair.anchor, k)[0])]
    if unlike:
        return f"It differs from them in {_listed([_param_named(read, k) for k in unlike])} as well."
    return "It was solved with other versions or settings." if own.rest != pair.anchor.rest else None


def _left_out(read: Read, runs: list[Sibling], keys: list[str], mine: str) -> str:
    """The runs that would stand in a pair of `keys` and are no evidence, each with why; empty when there are none."""
    paired = {r.id for k in keys for p in _paired(read, runs, k, mine)[0] for r in (p.anchor, *p.others)}
    bad = [r for r in runs if r.impossible is not None and r.id in paired and r.id != mine]
    own = next((r for r in runs if r.id == mine and r.impossible is not None), None)
    out = f" This run is no evidence of an effect: {own.impossible}" if own is not None else ""
    if not bad:
        return out
    if len(bad) == 1:
        return f"{out} Run {bad[0].id[:6]} is left out: {bad[0].impossible}"
    held = list(dict.fromkeys(str(r.impossible) for r in bad))
    return f"{out} {len(bad)} runs are left out ({_listed([r.id[:6] for r in bad[:4]])}{', and more' if len(bad) > 4 else ''}): {' '.join(held[:3])}"


def _demonstrated(read: Read, asked: Asked, at: Resolved, on: str, every_run: list[Sibling], project_id: str) -> Shown:
    def none(words: str) -> Shown:
        return Shown(InfluenceStep(kind="demonstrated", standing="unknown", words=words))

    if read.run is None or not read.params:
        return none(f"{_no_list(read)} So no two runs can be set side by side here.")
    keys = [k for k in asked.params if read.settable(k)]
    if not keys:
        why = ("The plant reads it back, and no scenario sets it." if asked.params and not asked.whole else
               "No input of the run sets how much of it there is." if asked.component else
               f"No input a scenario sets stands on {asked.said}." if asked.whole else f"{_up(asked.said)} is no input of the run, so no run sets it by itself.")
        return none(f"{why} No pair of runs can show its effect alone.")
    mine = read.run.id
    runs, unsound = [r for r in every_run if r.impossible is None], _left_out(read, every_run, keys, mine)
    # A unit or a stream may carry many inputs; one no run has changed has no pair.
    tried = [k for k in keys if len({_mark(_held_at(read, r, k)[0]) for r in runs}) > 1]
    left_out, silent, best = 0, 0, None
    for key in tried:
        pairs, apart = _paired(read, runs, key, mine)
        left_out = max(left_out, apart)
        got = _set_beside(read, key, pairs, at.ref, project_id)
        silent = max(silent, got.silent)
        if got.groups:
            every = [b for _, _, bs in got.groups for b in bs]
            rank = (not any(b.shows for b in every), not any(b.small for b in every), not any(b.still for b in every))
            if best is None or rank < best[0]:
                best = (rank, got)
    apart_words = (f" {left_out} other run{'s' if left_out != 1 else ''} change{'s' if left_out == 1 else ''} it together with other inputs and {'is' if left_out == 1 else 'are'} left out." if left_out else "") + unsound
    if best is None:
        what = f"an input of {asked.said}" if asked.whole and len(keys) > 1 else _param_named(read, keys[0])
        if silent:
            return none(f"The runs of this project that differ in {what} alone include one that states no value for {on}, so none can be set side by side.{apart_words}")
        return none(f"No two runs of this project differ in {what} alone.{apart_words}")
    out = _shown(read, best[1], at, on, mine, apart_words, every_run, project_id)
    if len(keys) > 1 and out.step.standing == "no" and not out.traded:
        # One input of a unit that moved nothing says nothing of its others.
        out.settled, out.step.standing = False, "unknown"
        out.step.words += f" {asked.said} has {len(keys) - 1} other input{'s' if len(keys) > 2 else ''}, and no pair here shows any of them move the value."
    return out


@dataclass
class Part:
    """One unit's part in a loop's load, and how much more heat it gives (a cooling loop) or takes (a heating one) in the second of two runs."""

    unit: str
    more: float


def _parts_moved(one: Read, other: Read, agent: str) -> list[Part]:
    """The parts of a loop's load that differ between two runs while the load is the same, largest first."""
    a, b = one.loops.get(agent), other.loops.get(agent)
    if a is None or b is None or a.cooling != b.cooling:
        return []
    was, now = ({u.id: -q if x.cooling else q for u, q in x.counted} for x in (a, b))
    all_ = [Part(u, now.get(u, 0.0) - was.get(u, 0.0)) for u in was | now]
    moved = sorted((p for p in all_ if abs(p.more) > MOVED * a.load), key=lambda p: -abs(p.more))
    return moved if abs(b.load - a.load) <= MOVED * a.load else []


def _traded(read: Read, one: Sibling, other: Sibling, ref: str, project_id: str) -> str:
    """What moved behind a loop's load that held between two runs, in words: each part that moved, and for a supplier that
    hands its own loop's heat on, what moved on that loop. Empty for any other value, and where no part moved."""
    from .sff import FlowsheetNotFound

    agent = next((a for a, x in read.loops.items() if ref == f"loop:{a}:load" or ref in {f"unit:{m.id}:utility.{a}" for m in x.makers}), None)
    if agent is None or one.record is None or other.record is None:
        return ""
    try:
        a, b = (read_record(r.record, project_id=project_id)[0] for r in (one, other))
    except FlowsheetNotFound:
        return ""
    parts = _parts_moved(a, b, agent)
    if len(parts) < 2:
        return ""

    def told(of: Any, some: list[Part]) -> str:
        verb = "gives" if of.cooling else "takes"
        return _listed([f"{p.unit} {verb if i == 0 else ''}{' ' if i == 0 else ''}{heat(p.more)} {'more' if p.more > 0 else 'less'}" for i, p in enumerate(some[:4])]
                       + ([f"{len(some) - 4} more units"] if len(some) > 4 else []))

    out = f"{told(read.loops[agent], parts)}."
    for p in parts:
        first = hands_on(a.units[p.unit], agent) if p.unit in a.units else None
        if first is not None and first in a.loops and first in b.loops:
            was, now = ({u.id: abs(q) for u, q in x.loops[first].drawing} for x in (a, b))
            behind = sorted((Part(u, now.get(u, 0.0) - was.get(u, 0.0)) for u in was | now), key=lambda x: -abs(x.more))
            if behind := [x for x in behind if abs(x.more) > MOVED * a.loops[first].load]:
                out += f" {p.unit} passes on the heat of the {a.loops[first].name}, where {told(a.loops[first], behind)}."
    return out


def _shown(read: Read, got: Together, at: Resolved, on: str, mine: str, apart_words: str, runs: list[Sibling], project_id: str) -> Shown:
    """The step the pairs support, the pair that shows most said in numbers."""
    key, groups = got.key, got.groups
    # Where two runs solved alike differ in the input, a pair that mixes the two kinds of run is no evidence beside them.
    built = next((r for p, _, bs in groups for b in bs if b.mixed for r in (p.anchor, b.run) if r.as_built), None)
    if any(not b.mixed for _, _, bs in groups for b in bs):
        kept = [(p, [(b, row) for b, row in zip(bs, rows_[1:]) if not b.mixed], rows_[0]) for p, rows_, bs in groups]
        groups = [(p, [first, *(row for _, row in some)], [b for b, _ in some]) for p, some, first in kept if some]
    else:
        built = None
    every = [(p, rows_, b, row) for p, rows_, bs in groups for b, row in zip(bs, rows_[1:])]
    shows, small, still = [x for x in every if x[2].shows], [x for x in every if x[2].small], [x for x in every if x[2].still]
    held_still = bool(still) and not shows and not small
    # The pairs this run is in, solved alike: where each held still, a move shown under other settings is no answer for this run.
    here_too = [x for x in every if mine in {x[0].anchor.id, *(r.id for r in x[0].others)} and not x[2].mixed]
    split = bool(shows) and bool(here_too) and all(x[2].still for x in here_too)
    standing = "unknown" if split else "yes" if shows else "no" if held_still and not got.unread else "unknown"
    # The pair told in words: this run's own first, two runs solved alike before a mixed pair, and the nearest setting.
    pair, rows_, beside, row = min(shows or small or still or every, key=lambda x: (mine not in {x[0].anchor.id, x[2].run.id}, x[2].mixed, _apart(x[1][0].setTo.value, x[3].setTo.value)))
    name, n = _param_named(read, key), len(every)
    a, b = rows_[0], row
    traded = "" if shows or beside.mixed else _traded(read, pair.anchor, beside.run, at.ref, project_id)
    if traded:
        standing = "no"
        fact = f"from {tell(a.setTo.value, a.setTo.unit)} to {tell(b.setTo.value, b.setTo.unit)} {on} stays at {tell(a.gave.value, a.gave.unit)}, and its parts move: {traded.rstrip('.')}"
    elif held_still:
        held = sorted([a, *(r for p, _, _, r in still if p is pair)], key=lambda r: number(r.setTo.value) or 0.0)
        fact = f"at each value tried from {tell(held[0].setTo.value, held[0].setTo.unit)} to {tell(held[-1].setTo.value, held[-1].setTo.unit)}, {on} stays at {tell(a.gave.value, a.gave.unit)} to the solver's last figures"
    else:
        fact = f"at {tell(a.setTo.value, a.setTo.unit)} {on} is {tell(a.gave.value, a.gave.unit)}, and at {tell(b.setTo.value, b.setTo.unit)} it is {tell(b.gave.value, b.gave.unit)}"
    if (shows or small) and not traded and b.change is not None:
        fact += f", {_tell_change(read, at.ref, float(a.gave.value), float(b.gave.value), b.change.unit)}"  # type: ignore[arg-type]
    words = f"{'One pair' if n == 1 else f'{n} pairs'} of runs differ{'s' if n == 1 else ''} in {name} alone: {fact}."
    if small and not shows and not traded:
        words += " That is less than one part in a hundred thousand, which the input or the solver's own tolerance could leave, so the effect is open."
    if beside.mixed:
        first = pair.anchor if pair.anchor.as_built else beside.run
        words += f" One of the two ({first.id[:6]}) set nothing, so it was read as the package built the plant, and the other was solved again."
        if not held_still:
            words += f" Solving again can move a value by itself, by any amount, so the pair does not show what {name} did."
    elif built is not None or pair.instead is not None:
        who = "This run" if pair.instead is not None or built is not None and built.id == mine else f"Run {built.id[:6]}"  # type: ignore[union-attr]
        words += f" {who} set nothing, so it was read as the package built the plant. Solving again can move a value by itself, so {'it' if who != 'This run' else 'this run'} stands in no pair here."
        if pair.instead is not None:
            words += f" Run {pair.instead.id[:6]} holds the same inputs and was solved again."
    if n > MAX_PAIRS:
        words += f" {MAX_PAIRS} of them are listed."
    if got.unread:
        words += f" {got.unread} more pair{'s were' if got.unread != 1 else ' was'} not read" + (", so a move among those is open." if not shows else ".")
    if got.silent:
        words += f" {got.silent} more run{'s' if got.silent != 1 else ''} state{'s' if got.silent == 1 else ''} no value for {on}."
    own = pair.instead is not None or mine in {pair.anchor.id, *(r.id for r in pair.others)}
    if not own:
        here = next((r for r in runs if r.id == mine), None)
        unlike = [k for k in read.params if here is not None and k != key and _mark(_held_at(read, here, k)[0]) != _mark(_held_at(read, pair.anchor, k)[0])]
        if unlike:
            words += f" Both differ from this run in {_listed([_param_named(read, k) for k in unlike])} as well."
    if split:
        words += f" In the {'pair' if len(here_too) == 1 else f'{len(here_too)} pairs'} set beside this run, {on} held still, so the effect at this run's own settings is open."
    step = InfluenceStep(kind="demonstrated", standing=standing, words=f"{words.strip()}{apart_words}", runs=_listing(groups, beside),  # type: ignore[arg-type]
                         refs=[x for x in (_param_ref(read, key), at.ref) if x])
    left_open = None
    if split:
        left_open = f"In the {'pair' if len(here_too) == 1 else f'{len(here_too)} pairs'} set beside this run, {on} held still."
    elif standing == "unknown" and beside.mixed:
        first = pair.anchor if pair.anchor.as_built else beside.run
        left_open = f"Run {first.id[:6]} set nothing, so it was read as the package built the plant, and solving again can move a value by itself."
    elif standing == "unknown" and small:
        left_open = "The change is less than one part in a hundred thousand, which the solver's own tolerance could leave."
    elif standing == "unknown" and got.unread:
        left_open = f"{got.unread} more pair{'s were' if got.unread != 1 else ' was'} not read."
    inside = [{p.anchor.id, b.run.id} for p, _, b, _ in every]
    here = "pair" if mine in {pair.anchor.id, beside.run.id} else "another" if any(mine in x for x in inside) else "outside"
    tested = InfluenceTested(input=InfluenceEnd(ref=_param_ref(read, key) or f"run-input:{key}", label=_tested_named(read, key)), moved=standing, leftOpen=left_open, runs=[a, b],  # type: ignore[arg-type]
                             here=here, why=_why_outside(read, key, pair, runs, mine) if here == "outside" else None)  # type: ignore[arg-type]
    return Shown(step, key, _up(fact) + "." if standing != "unknown" else None, own, tested=tested, open=split or bool(small) and not shows and not traded, traded=bool(traded),
                 alone=(b if pair.anchor.as_built else a) if beside.mixed else None)


# ── a value that is an input itself ─────────────────────────────────────


def _held(read: Read, at: Resolved, runs: list[Sibling], project_id: str) -> tuple[str, str] | None:
    """Whether the value asked of is an input that the rest of the plant
    leaves as it was set, with the words for it; None when it is a result. A
    file lists the inputs of a unit's design as the solved plant holds them,
    and a unit may work one out as it is solved (an evaporator its vapour
    share), so an input the run left alone is held only when a run solved
    again reads the package's own value for it."""
    with read.lock:
        if draft(read, at.ref).standing != "given":
            return None
    name, key = named(read, at.ref), next((k for k in read.params if _param_ref(read, k) == at.ref), None)
    if key is None:
        if at.target is None or not at.target.startswith("unit:"):
            return None
        return "unknown", f"The file states {name} as an input, {tell(at.value, at.unit)}. It does not say what set it, or whether the model works it out as the plant is solved."
    first, v, own = _input_words(read, key), read.params[key][1], read.params[key][1].libraryDefault
    if _set_here(read, key):
        if _apart(v.value, at.value) > CLOSES:
            return "unknown", f"{first} The file states {tell(at.value, at.unit)} for it once the plant was solved, and does not say what moved it."
        return "no", f"{first} It is an input, held at what the run was given."
    works = "The model works it out as the plant is solved"
    if own is not None and _apart(v.value, own) > STILL:
        return "unknown", f"{first} {works}, so what stands behind it is open."
    if read.unset(key):
        return "unknown", f"{first} The plant reads it back and lets no scenario set it, so whether the model works it out is open."
    mine = read.run.id if read.run is not None else ""
    again = [r for r in runs if not r.as_built and key not in r.given]
    same = 0
    for r in [*(x for x in again if x.id == mine), *(x for x in again if x.id != mine)][:MAX_PAIRS]:
        got = _gave(r, at.ref, project_id)
        if got is None:
            continue
        if _apart(got[0], at.value) > STILL:
            return "unknown", f"{first} {works}: run {r.id[:6]} left it alone and has {tell(*got)}. What stands behind it is open."
        same += 1
    if same:
        return "no", f"{first} It is an input that holds: {same} run{'s' if same != 1 else ''} of this project left it alone, solved the plant again and read the same value."
    return "unknown", f"{first} No run here left it alone and solved the plant again, so whether the model works it out is open."


# ── the answer ──────────────────────────────────────────────────────────


def _nearest_inputs(read: Read, nodes: set[str]) -> list[str]:
    """The inputs of the run nearest behind a result: those on its unit, else those on the nearest unit upstream."""
    by_unit: dict[str, list[str]] = {}
    for k in read.params:
        node = _param_node(read, k)
        if node and read.settable(k) and not k.endswith(".price"):  # a price stands behind no flow and no state
            by_unit.setdefault(node, []).append(k)
    graph, seen, todo = _Graph(read), set(nodes), deque(sorted(nodes))
    while todo:
        at = todo.popleft()
        if at in by_unit:
            return by_unit[at]
        for n in graph.back.get(at, []):
            if n not in seen:
                seen.add(n)
                todo.append(n)
    return []


ALONE = "A run that sets nothing is read as the package built the plant, and two runs that each set a value are both solved again, so those compare cleanly."


def _missing(read: Read, asked: Asked, on: str, tie: Tie, shown: Shown, built: bool, runs: list[Sibling]) -> str:
    """What would settle the next rung."""
    if read.run is None:
        return f"The run that wrote this file, with its inputs, and a second run with {asked.said} changed alone. No engine here holds the file's model."
    if not read.sheet.runnable:
        return f"A second run of this plant with {asked.said} changed alone. {read.sheet.notRunnable or ''}".strip()
    keys = [k for k in asked.params if read.settable(k)]
    if shown.alone is not None and shown.key:
        tried = tell(shown.alone.setTo.value, shown.alone.setTo.unit)
        return f"One more run that sets {_param_named(read, shown.key)}, and nothing else, to a value other than {tried}, to stand beside run {shown.alone.runId[:6]}. {ALONE}"
    if shown.open and shown.key:
        return f"Two runs with {_param_named(read, shown.key)} further apart, each with this run's other inputs."
    if keys and not asked.whole:
        name = _param_named(read, keys[0])
        return f"Two runs that set {name} to two values, and nothing else. {ALONE}" if built else f"A run with {name} changed alone, set beside this one."
    if keys:
        first = _param_named(read, min(keys, key=lambda k: (k == shown.key, k != tie.key)))
        return (f"Two runs that set one input of {asked.said} to two values, and nothing else: {first}, for one. {ALONE}" if built else
                f"A run with one input of {asked.said} changed alone, set beside this one: {first}, for one.")
    # A chemical may stand in many streams, and the one the trace names is the one that counts.
    met = find(read, tie.hit).target if asked.component and tie.hit else None
    near = _nearest_inputs(read, {met} if met else asked.nodes) if asked.nodes else []
    if near:
        name = _param_named(read, near[0])
        if tried := [k for k in near if _paired(read, runs, k, read.run.id)[0]]:
            many = len(tried) > 1
            return (f"The effect of {_listed([_param_named(read, k) for k in tried])}, {'inputs' if many else 'the nearest input' if tried == near[:1] else 'an input'} behind it, on {on}. "
                    f"Runs of this project already change {'each of those inputs' if many else 'that input'} alone: ask whether {'one' if many else 'it'} mattered to see what they show.")
        return (f"Two runs that set an input behind it to two values, and nothing else: {name}, the nearest, for one. {ALONE}" if built else
                f"A run with an input behind it changed alone, set beside this one: {name}, the nearest, for one.")
    return f"A relation in the record that carries {asked.said} to {on}, or a run that changes it alone."


def _verdict(steps: list[InfluenceStep], pairs: Shown, tie: Tie, on: str, whole: bool) -> InfluenceVerdict:
    linked, used, shown = steps
    # Asked of a whole unit or stream, the runs answer for the one input of it they changed.
    it = pairs.tested.input.label if whole and pairs.tested is not None else "it"
    standing: InfluenceStanding
    if tie.itself:
        standing, title, words = "used" if used.standing == "yes" else "connected", "This is the value itself", used.words
    elif pairs.traded:
        standing = "used" if used.standing == "yes" else "connected" if linked.standing == "yes" else "unknown"
        title, words = f"{_up(it) if it != 'it' else 'It'} moved the parts of {on}, and the total held", shown.words
    elif shown.standing == "yes":
        standing, title, words = "demonstrated", f"Yes: {on} moved with {it}", shown.words
    elif shown.standing == "no" and used.standing != "yes" and pairs.settled:
        standing, title, words = "excluded", f"No: {on} held still over the values tried", shown.words
    elif used.standing == "no":
        standing, title, words = "excluded", f"No: {on} is an input of the run", used.words
    elif used.standing == "yes":
        standing, title = "used", f"The model read it for {on}"
        words = f"{used.words} {shown.words if shown.runs else 'How far the value moves with it is not shown by any pair of runs here.'}"
    else:
        standing, title = ("connected", f"It is connected to {on}, and no effect is shown") if linked.standing == "yes" else ("unknown", "The record does not say")
        words = f"{linked.words} {used.words}{f' {shown.words}' if shown.runs else ''}"
    return InfluenceVerdict(standing=standing, title=title, words=words)


def _last(steps: list[InfluenceStep], shown: Shown, on: str, at: Resolved) -> str:
    linked, used, _ = steps
    if shown.fact and (used.standing != "yes" or shown.step.standing == "yes" or shown.traded):
        return shown.fact
    if used.standing != "unknown":
        return used.words
    if linked.standing != "unknown":
        return linked.words
    return f"The record states {on}, {tell(at.value, at.unit)}."


def influenced(record_id: str, of: str, on: str, *, project_id: str) -> Influence:
    """The answer for one thing and one value of a kept record."""
    held, _ = read_record(record_id, project_id=project_id)
    at = find(held, on)
    if on == at.target:
        first = next((v for v in (f"{on}:derived.duty", f"{on}:massFlow", f"{on}:load") if v in held.values), None)
        raise RefRefused(f"{at.label} holds several values, and the question is asked of one" + (f": {first} is one of them" if first else ""))
    if at.value is None:
        raise RefRefused(f"the record states no value for {at.label}")
    if "\0" in of:
        raise RefRefused(f"{of!r} names nothing on this sheet")
    asked, value = _asked(held, of, project_id), InfluenceEnd(ref=on, label=at.label, value=at.value, unit=at.unit)
    if asked.whole:
        asked.refs.discard(on)  # the question is what else on it reached the value
    said_on = named(held, on)
    with held.lock:
        walk = _walk(held, on)
        if asked.outside:
            answer = _outside(held, asked, at, walk, said_on, value)
            if answer is not None:
                return answer
        if asked.component and not asked.nodes:
            return _absent(held, asked, said_on, value)
    # The other runs are read with this record's lock free: a thread that reads the two the other way round would wait for ever.
    every_run = _siblings(held, project_id) if held.run is not None and held.params else []
    runs = [r for r in every_run if r.impossible is None]
    kept = _held(held, at, runs, project_id)
    with held.lock:
        tie = _tie(held, asked, at, walk)
        linked, used = _connected(held, asked, at, tie, said_on), _used(held, asked, at, tie, walk, said_on, kept)
    shown = _demonstrated(held, asked, at, said_on, every_run, project_id)
    if used.standing == "no" and shown.step.standing == "yes":
        # The runs that show it left the value to the model, and this one was given it.
        shown.step.standing, shown.fact = "unknown", None
        shown.step.words += f" This run was given {said_on}, so what those runs show does not reach it."
        if shown.tested is not None:
            shown.tested.moved, shown.tested.leftOpen, shown.tested.here, shown.tested.why = "unknown", None, "outside", f"It was given {said_on}."
    built = next((r.as_built for r in every_run if held.run is not None and r.id == held.run.id), False)
    steps = [linked, used, shown.step]
    verdict = _verdict(steps, shown, tie, said_on, asked.whole)
    return Influence(of=asked.end, on=value, verdict=verdict, steps=steps, lastVerified=_last(steps, shown, said_on, at),
                     missing=None if verdict.standing in ("demonstrated", "excluded") or shown.traded else _missing(held, asked, said_on, tie, shown, built, runs),
                     tested=shown.tested)


def _absent(read: Read, asked: Asked, on: str, value: InfluenceEnd) -> Influence:
    """A chemical the file lists and no stream carries."""
    bare = [s.id or k for k, s in read.streams.items() if not s.fractions and not s.by_phase and s.q.get("massFlow", (0.0, ""))[0] > 0]
    fact = f"The file lists {asked.said} among its chemicals, and no stream whose composition it states carries any."
    if bare:
        steps = [InfluenceStep(kind="connected", standing="unknown", words=f"{fact} It states no composition for {_listed(bare)}."),
                 InfluenceStep(kind="used", standing="unknown", words="Whether the model met it in those streams is open."), _no_pair("No input of the run sets how much of it there is.")]
        return Influence(of=asked.end, on=value, verdict=InfluenceVerdict(standing="unknown", title="The record does not say", words=steps[0].words), steps=steps,
                         lastVerified=fact, missing=f"The composition of {_listed(bare)}.")
    steps = [InfluenceStep(kind="connected", standing="no", words=fact), InfluenceStep(kind="used", standing="no", words=f"With none of it in any stream, no property or flow behind {on} holds a part of it."),
             _no_pair("No input of the run sets how much of it there is.")]
    return Influence(of=asked.end, on=value, verdict=InfluenceVerdict(standing="excluded", title=f"No: no stream of this plant carries {asked.said}", words=f"{fact} {steps[1].words}"), steps=steps,
                     lastVerified=fact, missing=None)


def _no_pair(why: str) -> InfluenceStep:
    return InfluenceStep(kind="demonstrated", standing="unknown", words=f"{why} No pair of runs can show its effect alone.")


# ── what stands outside the plant ───────────────────────────────────────


def _naming(read: Read, asked: Asked) -> tuple[list[str], list[str]]:
    """The run's inputs given with a word of this record in their source, and
    the parameters whose own name is of its kind."""
    assert read.run is not None
    marks = [re.compile(rf"\b{re.escape(n.lower())}\b") for n in asked.names if len(n) >= 4]
    given = []
    for i in read.run.inputs:
        o = i.quantity.origin
        if o is not None and o.kind in SET_ORIGINS and i.name in read.params:
            words = f"{o.ref or ''} {o.note or ''}".lower()
            if any(m.search(words) for m in marks):
                given.append(i.name)
    pattern = _KIND_WORDS.get(asked.outside or "")
    named_so = [k for k, (spec, _) in read.params.items() if pattern and re.search(rf"\b({pattern})\b", re.sub(r"[._-]", " ", f"{k} {spec.label} {spec.gloss}").lower())]
    return given, named_so


def _water_of(read: Read, role: str) -> list[tuple[str, str]]:
    """The streams of water alone that arrive from no unit the file lists (`feed`) or leave to none (`product`), largest first."""
    out = []
    for s in read.sheet.streams:
        held = read.streams[s.key]
        flow = held.q.get("massFlow", (0.0, ""))
        if s.role == role and flow[0] > 0 and held.fractions.get("Water", 0.0) > 0.999:
            out.append((flow[0], f"stream:{s.key}:massFlow", f"{s.id or s.key} at {said(*flow)}"))
    out.sort(reverse=True)
    return [(ref, words) for flow, ref, words in out if flow >= out[0][0] / 100]  # a dosed chemical the file writes as water is no supply


def _fixed(read: Read, about: str, at: Resolved) -> list[tuple[str, str]]:
    """The fixed values that stand where a reading of this kind would enter:
    the supply temperature of each cooling agent for weather and for a place,
    the prices a place would set, the water that arrives from no unit of the
    file for a watershed. The agents the value's own unit stands on come first."""
    if about == "water":
        return _water_of(read, "feed")
    out = [(ref, f"{x.name} at {degrees(float(read.values[ref].value), read.values[ref].unit)}")  # type: ignore[arg-type]
           for x in sorted(read.loops.values(), key=lambda x: (at.target or "") not in {f"loop:{x.agent}", *(f"unit:{u}" for u in x.members)}) if x.cooling and (ref := f"loop:{x.agent}:supply") in read.values]
    if about == "place" and out:
        for key, word in (("utility.electricity_price", "electricity"), *((f"stream.{read.feedstock}.price", read.feedstock or "") for _ in [0] if read.feedstock)):
            if key in read.params:
                spec, v = read.params[key]
                out.append((_param_ref(read, key) or "", f"{word} at {tell(v.value, spec.unit)}"))
    return out


def _water_back(read: Read) -> str:
    """The water that leaves to no unit of the file, which a plant may take back."""
    out = _water_of(read, "product")
    return f" Water also leaves to no unit it lists: {_listed([w for _, w in out])}. The file does not say whether any of that comes back as the water that arrives." if out else ""


def _of_the_place(read: Read, key: str) -> bool:
    """Whether a run's input is one a place would set: a price, or the feedstock's own make-up."""
    return key.endswith("price") or key.startswith("feed.")


def _outside(read: Read, asked: Asked, at: Resolved, walk: Walk, on: str, value: InfluenceEnd) -> Influence | None:
    """The answer for a context record or a general reference; None when an
    input of the run names it, and the ladder is climbed for that input."""
    about, name = asked.outside or "general", asked.said
    fixed = _fixed(read, about, at) if about != "general" else []
    refs, listed = [r for r, _ in fixed if r][:MAX_REFS], _listed([w for _, w in fixed]) if fixed else ""

    def answer(standing: InfluenceStanding, title: str, words: str, steps: list[InfluenceStep], last: str, missing: str | None) -> Influence:
        return Influence(of=asked.end, on=value, verdict=InfluenceVerdict(standing=standing, title=title, words=words), steps=steps, lastVerified=last, missing=missing)

    if read.run is None or not read.params:
        fact = f"The file states {listed}." if fixed else f"The file states {on}, {tell(at.value, at.unit)}."
        link = _no_list(read)
        steps = [InfluenceStep(kind="connected", standing="unknown", words=f"Nothing in the file names {name}." + (f" {fact}" if fixed else ""), refs=refs),
                 InfluenceStep(kind="used", standing="unknown", words=link), InfluenceStep(kind="demonstrated", standing="unknown", words="Without the inputs behind this file, no two runs can be set side by side here.")]
        return answer("unknown", "The record does not say", f"{fact} {link} The file does not say whether its model read {name}." if fixed else f"{link} {fact}", steps, fact,
                      f"{'The run that wrote this file, with its' if read.run is None else 'The'} whole list of inputs the model read.")
    given, named_so = _naming(read, asked)
    if given:
        asked.params, asked.refs = given, {r for k in given if (r := _param_ref(read, k))}
        asked.nodes = {n for k in given if (n := _param_node(read, k))}
        asked.said = f"{_param_named(read, given[0])}, which names {name} as its source"
        return None
    n = len(read.params)
    inputs = sum(1 for i in read.run.inputs if i.quantity.origin is not None and i.quantity.origin.kind in SET_ORIGINS)
    checked = f"The run read {n} parameters of this plant back" + (f" and was given {inputs} value{'s' if inputs != 1 else ''}" if inputs else "") + ", and none of them names "
    sunny = about == "weather" and re.search(r"\bsun\b|\bsolar\b", asked.end.label.lower()) is not None
    kind = {"weather": "sunlight or weather" if sunny else "weather", "place": "a place", "water": "a watershed or a limit on water", "general": "it"}[about]
    if named_so:
        words = f"The run takes {_listed([_param_named(read, k) for k in named_so])}, and the record does not say whether {name} stands behind it."
        steps = [InfluenceStep(kind="connected", standing="unknown", words=words, refs=[r for k in named_so if (r := _param_ref(read, k))]), InfluenceStep(kind="used", standing="unknown", words="The input's own source does not name this record."),
                 _no_pair("No input of the run is set from it by name.")]
        return answer("unknown", "The record does not say", words, steps, words, "The source of that input, naming the reading it was taken from.")
    if about != "general" and not fixed:
        what = {"weather": "a supply temperature for a cooling agent", "place": "a supply temperature for a cooling agent", "water": "water drawn from outside the plant"}[about]
        words = f"{checked}{kind}. The file states no {what.removeprefix('a ')}, so the place where such a reading would enter is not in the record."
        steps = [InfluenceStep(kind="connected", standing="unknown", words=f"No stream, loop or trace of the file names {name}."), InfluenceStep(kind="used", standing="unknown", words=words), _no_pair("No input of the run stands for it.")]
        return answer("unknown", "The record does not say", words, steps, f"{checked}{kind}.", f"A file that states {what}.")
    if about == "place" and (priced := [k for k in walk.params if _of_the_place(read, k) and _set_here(read, k)]):
        # A person set a number a place would set, and its source names none.
        many = len(priced) > 1
        words = f"{_listed([_input_words(read, k).rstrip('.') for k in priced])}. {'Their sources name' if many else 'Its source names'} no place, so whether {'any of them was' if many else 'it was'} taken from {name} is open."
        steps = [InfluenceStep(kind="connected", standing="unknown", words=f"The trace of {on} lists {_listed([_param_named(read, k) for k in priced])} among the run's parameters. {'Their sources name' if many else 'Its source names'} no place.",
                               refs=[r for k in priced if (r := _param_ref(read, k))]),
                 InfluenceStep(kind="used", standing="unknown", words=words), _no_pair("No input of the run is set from it by name.")]
        return answer("unknown", "The record does not say", words, steps, f"{checked}{kind}.", f"The source of {_param_named(read, priced[0])}, naming the place it was taken from.")
    rests = [r for r in refs if r in walk.came and r != at.ref]
    took = {"weather": f"This run took its {listed}, whatever the weather.", "place": f"This run was given no place. It took its {listed}, wherever the plant stands.",
            "water": f"The file draws this water arriving from no unit it lists: {listed}. It states no limit on it and no source for it.{_water_back(read)}", "general": f"{asked.end.label} is general reference, the same for every plant."}[about]
    real = {"weather": " At a real site a tower's supply follows the outdoor air, and a reading of that would be a new input to this model.",
            "place": " A real site would bring its own weather and prices, and each would be an input to set.", "water": " What a real watershed can give would be a new input to this model.", "general": ""}[about]
    also = f" {_up(on)} rests on {named(read, rests[0])}, a fixed value here." if rests and about != "water" else ""
    stands = {"water": " The file states how much water arrives, and no limit on it.", "general": ""}.get(about, " Where such a reading would enter, the file states a fixed value.")
    steps = [InfluenceStep(kind="connected", standing="no", words=f"No stream, loop or trace of the file leads from {name} to {on}.{stands}", refs=refs),
             InfluenceStep(kind="used", standing="no", words=f"{checked}{kind}. {took}", refs=refs), _no_pair("No input of the run stands for it.")]
    title = {"weather": f"No: this run read no {'sunlight and no ' if sunny else ''}weather", "place": "No: this run was made for no place", "water": "No: this run read no watershed", "general": "No: this run read no such number"}[about]
    settle = {"weather": "A supply temperature taken from a site reading. The plant offers no input for one, so the model itself would need it.", "place": "A run whose prices and supply temperatures are set from this place, each naming it as its source.",
              "water": "A run with a limit on the water it may draw, set from this record.", "general": None}[about]
    return answer("excluded", title, f"{took}{also}{real}", steps, f"{checked}{kind}." + (f" The file states {listed}." if fixed else ""), settle)
