"""Where a value on the sheet comes from (docs/api/sff.md, The trace).

Each kind of value has the relations that could give it: a balance around a
unit, a heat transfer relation, a cost correlation, a sum. A relation is
worked from the record's own numbers and held against the number the record
states. It is given as the value's derivation only when it closes to one part
in a thousand (`CLOSES`); one that does not is shown as a check that failed,
and `ends` says where the evidence stops. Nothing is simulated.
"""
from __future__ import annotations

import math
import re
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field, replace
from typing import Any

from ..basis import is_set, origin_of
from ..models import (Origin, SheetFact, SheetValue, TraceAlternate, TraceContributor, TraceEquation, TraceGap, TraceSettable, TraceUse,
                      ValueTrace)
from .sheet import Read, Stream, Unit, _dict, _near, find, humanised, number, same_unit

CLOSES = 1e-3
# A recorded zero has no size to take a share of, so a relation gives it back when what it leaves is the rounding of the numbers it adds.
NOTHING_LEFT = 1e-9
# How near two of a record's numbers stand to be read as one quantity said
# twice (a design size that is a stream's flow).
SAME = 1e-6
# How far a unit's streams may stand from its utilities before they deny that
# the utilities' heat is what the process gains.
DENIES = 0.1
MAX_NUMBERED = 8
MAX_USES = 24
MAX_SETTABLE = 40
# BioSTEAM's own conversion factors, which its design results carry.
FT2_PER_M2 = 10.763
KJ_PER_GCAL = 4.184e6
BALANCE = ("The record holds flows the simulator solved together. A balance confirms this one from its neighbours; it "
           "does not say which was set first.")
NOTHING = "The simulator wrote this number, and the record holds no relation that reproduces it."
OWN = "Worked out here from the record's own numbers."


def fmt(v: Any) -> str:
    n = number(v)
    if n is None:
        return str(v)
    a = abs(n)
    if n == int(n) and a < 1e15:
        return f"{int(n):,}"
    if a >= 1e5:
        return f"{n:,.0f}"
    if a >= 1000:
        return f"{n:,.1f}"
    return f"{n:.6g}"


def said(v: Any, unit: str) -> str:
    return f"{fmt(v)} {unit}".strip()


def share(r: float) -> str:
    if r < 1e-9:
        return "less than one part in a billion"
    return f"{r * 100:.2g} %" if r < 0.1 else f"{r * 100:,.0f} %"


def off(result: float, recorded: float, scale: float = 0.0) -> float:
    """How far a result stands from the recorded number, a share of it; of the
    operands' own size where the record states zero."""
    if recorded == 0:
        return 0.0 if result == 0 else abs(result) / (scale or abs(result))
    return abs(result - recorded) / abs(recorded)


@dataclass
class Op:
    """One operand, before it is numbered."""

    label: str
    value: Any
    unit: str = ""
    ref: str | None = None
    source: str = "the record"
    target: str | None = None
    origin: Origin | None = None


@dataclass
class Relation:
    text: str
    put_in: str
    result: float
    unit: str
    residual: float
    ops: list[Op] = field(default_factory=list)
    check: str = ""
    # a balance around this unit
    at: str = ""
    # held against a recorded zero, so `residual` is a share of the numbers it adds up
    zero: bool = False

    @property
    def closes(self) -> bool:
        return self.residual <= (NOTHING_LEFT if self.zero else CLOSES)


@dataclass
class Draft:
    standing: str
    words: str
    relation: Relation | None = None
    ops: list[Op] = field(default_factory=list)
    others: list[Relation] = field(default_factory=list)
    ends: str | None = None
    gap: TraceGap | None = None
    basis: list[tuple[str, str]] = field(default_factory=list)
    params: set[str] = field(default_factory=set)
    # refs this value rests on beyond the operands listed
    deps: set[str] = field(default_factory=set)
    # whether a scenario's inputs are looked for behind the operands
    follow: bool = True


@dataclass(frozen=True)
class Duty:
    value: float
    note: str
    how: str  # pair | streams | utilities | area


# ── heat around a unit ──────────────────────────────────────────────────


def _h(s: Stream) -> float | None:
    return s.get("enthalpyFlow", "kJ/hr")


def heat_change(read: Read, u: Unit) -> float | None:
    """What the unit's streams gain in enthalpy, when the file states each and says whose they are."""
    if u.twins:
        return None
    ins, outs = [_h(read.streams[k]) for k in u.ins], [_h(read.streams[k]) for k in u.outs]
    if not ins or not outs or None in ins or None in outs:
        return None
    change = math.fsum(outs) - math.fsum(ins)  # type: ignore[arg-type]
    # What is left of large numbers that cancel is the arithmetic's own rounding.
    return 0.0 if abs(change) <= 1e-12 * math.fsum(abs(x) for x in (*ins, *outs)) else change  # type: ignore[arg-type]


def utility_heat(read: Read, u: Unit) -> float | None:
    """The heat a unit's utilities give its process: heating times the agent's
    stated efficiency, and cooling as written while its agent's is one."""
    if u.unread:
        return None
    total = 0.0
    for agent, q in u.heat.items():
        eta = read.efficiency(agent)
        if q > 0:
            if eta is None:
                return None
            total += q * eta
        elif q < 0:
            if eta not in (None, 1.0):
                return None
            total += q
    return total if u.heat else None


def pairs(read: Read, u: Unit) -> tuple[tuple[Stream, Stream], tuple[Stream, Stream]] | None:
    """An exchanger's two sides, each inlet with the outlet of the same mass
    and composition; None when the file leaves the pairing open."""
    if len(u.ins) != 2 or len(u.outs) != 2 or u.reactions or u.twins:
        return None
    ins, outs = [read.streams[k] for k in u.ins], [read.streams[k] for k in u.outs]

    def same(a: Stream, b: Stream) -> bool:
        ma, mb = a.get("massFlow", "kg/hr"), b.get("massFlow", "kg/hr")
        fa, fb = a.fractions, b.fractions
        return (_near(ma, mb, SAME) and a.basis == b.basis and bool(fa) and fa.keys() == fb.keys()
                and all(math.isclose(fa[c], fb[c], rel_tol=1e-6, abs_tol=1e-9) for c in fa))

    straight = same(ins[0], outs[0]) and same(ins[1], outs[1])
    crossed = same(ins[0], outs[1]) and same(ins[1], outs[0])
    if straight == crossed:
        return None
    return ((ins[0], outs[0]), (ins[1], outs[1])) if straight else ((ins[0], outs[1]), (ins[1], outs[0]))


def exchanged(read: Read, u: Unit) -> tuple[tuple[Stream, Stream], tuple[Stream, Stream], float] | None:
    """The side that is heated, the side that is cooled, and the heat the first
    gains; None where the file's enthalpies do not balance over the two."""
    two = pairs(read, u)
    if two is None:
        return None
    gains = []
    for a, b in two:
        ha, hb = _h(a), _h(b)
        if ha is None or hb is None:
            return None
        gains.append(hb - ha)
    if gains[0] * gains[1] >= 0 or abs(gains[0] + gains[1]) > CLOSES * max(abs(gains[0]), abs(gains[1])):
        return None  # what one side gains is not what the other gives up
    cold = 0 if gains[0] > 0 else 1
    return two[cold], two[1 - cold], gains[cold]


def _design(read: Read, u: Unit, key: str) -> tuple[float | None, str]:
    v = read.values.get(f"unit:{u.id}:result.{key}")
    return (number(v.value), v.unit) if v else (None, "")


_AREA, _U, _LMTD, _F = ("Area", "Overall heat transfer coefficient", "Log-mean temperature difference", "Fouling correction factor")


def by_area(read: Read, u: Unit) -> tuple[float, bool] | None:
    """U·A·F·ΔT in kJ/hr, and whether the file states the units it was read
    in. A file that states none is read in the units BioSTEAM designs in."""
    if not read.biosteam:
        return None
    (a, ua), (k, uk), (dt, ut), (f, _) = (_design(read, u, key) for key in (_AREA, _U, _LMTD, _F))
    if a is None or k is None or dt is None:
        return None
    units = (same_unit(ua), same_unit(uk), ut)
    if any(units) and units != ("ft^2", "kW/m^2/K", "K"):
        return None
    return a / FT2_PER_M2 * k * dt * (f if f is not None else 1.0) * 3600.0, all(units)


def _unstated_units_hold(read: Read) -> int:
    """How many exchangers of the file, whose utility duty it states, close on
    their area when read in BioSTEAM's design units; 0 when one does not."""
    n = 0
    for u in read.units.values():
        if len(u.heat) == 1 and len(u.ins) == 1 and "exchange" in (u.cls + str(u.raw.get("unit_type"))).lower() + ("exchange" if u.cls.startswith("HX") else ""):
            got = by_area(read, u)
            if got is None:
                continue
            if off(got[0], abs(next(iter(u.heat.values())))) > CLOSES:
                return 0
            n += 1
    return n


def _net(u: Unit) -> str:
    """Said of a unit both heated and cooled, a column's reboiler and condenser among them."""
    return " It is the net of the unit's heating and its cooling." if any(q > 0 for q in u.heat.values()) and any(q < 0 for q in u.heat.values()) else ""


def _unconfirmed(u: Unit, change: float | None) -> str:
    if u.twins:
        return f"The file gives the id {u.raw['id']} to {len(u.twins) + 1} units, so no stream can be held to one of them to confirm it."
    if u.reactions:
        return "The unit reacts, so its streams cannot confirm it."
    return "The file states no enthalpies to confirm it." if change is None else "Its streams change by a different amount."


def duty_of(read: Read, unit: str) -> Duty | None:
    """The heat added to the process in a unit, where the record says it. None
    for a unit that supplies a utility to the site, for a heat exchanger network,
    for a unit with a utility this service cannot read and for one no heat enters."""
    u = read.units[unit]
    if u.supplies or u.network or u.unread:
        return None
    if not any(u.heat.values()):
        two = exchanged(read, u)
        if two is not None:
            return Duty(two[2], f"The heat {two[0][0].key} takes from {two[1][0].key}, from the enthalpies the file states.", "pair")
        if pairs(read, u) is not None or (len(u.ins) == 2 and len(u.outs) == 2 and not u.twins and u.cls.startswith("HX")):
            got = by_area(read, u)
            if got is not None and (got[1] or _unstated_units_hold(read)):
                return Duty(got[0], "The heat passed between the two streams, from the exchanger's area; the file states no enthalpies.", "area")
        return None
    heat, change = utility_heat(read, u), heat_change(read, u)
    if heat is None:
        return None
    if change is not None and not u.reactions and off(change, heat, abs(heat)) <= CLOSES:
        return Duty(change, "Heat added to the process, from the enthalpies of the unit's streams; negative when heat is removed." + _net(u), "streams")
    if change is not None and not u.reactions and off(change, heat, abs(heat)) > DENIES:
        return None  # its own streams say the process does not gain this heat
    return Duty(heat, "Heat the unit's utilities give it; negative when they take heat away. " + _unconfirmed(u, change) + _net(u), "utilities")


# ── operands ────────────────────────────────────────────────────────────


def _op(read: Read, ref: str, source: str = "the record", label: str | None = None) -> Op:
    at = find(read, ref)
    return Op(label=label or at.label, value=at.value, unit=at.unit, ref=ref, source=source, target=at.target)


def _heat_op(read: Read, u: Unit, agent: str, source: str) -> Op:
    """A unit's utility as an operand, with the kJ/hr it was read as where the file writes another unit."""
    op = _op(read, f"unit:{u.id}:utility.{agent}", source)
    if same_unit(op.unit) != "kJ/hr":
        op.source += f"; {said(abs(u.heat[agent]), 'kJ/hr')}"
    return op


def hands_on(u: Unit, agent: str) -> str | None:
    """The agent this unit supplies whose heat it gives on, whole, by its use of `agent`; None where the two duties it
    writes do not cancel to one part in a thousand, or it writes a third."""
    made = [a for a in u.supplies if a != agent and u.heat.get(a)]
    return made[0] if len(made) == 1 and len(u.heat) == 2 and u.heat.get(agent) and off(-u.heat[made[0]], u.heat[agent]) <= CLOSES else None


def _written(rel: Relation, v: SheetValue, q: float) -> Relation:
    """A relation worked in kJ/hr under BioSTEAM's sign, given in the unit and the sign the file writes the value `q` in."""
    k = float(v.value) / q  # type: ignore[arg-type]
    if math.isclose(k, 1.0):
        return rel
    per = 1 / abs(k)
    put = f"−({rel.put_in})" if k < 0 else rel.put_in
    return replace(rel, put_in=put if math.isclose(per, 1.0) else f"({put}) / {fmt(per)} kJ/hr per {v.unit}", result=rel.result * k, unit=v.unit)


def _param_ref(read: Read, key: str) -> str | None:
    """Where on the sheet a run parameter's value stands."""
    head, _, rest = key.partition(".")
    where, _, attr = rest.partition(".")
    ref = None
    if head == "unit":
        ref = f"unit:{where}:input.{attr}"
    elif head == "rxn":
        ref = f"unit:{where}:input.rxn.{attr}"
    elif head == "stream":
        name, _, attr = rest.rpartition(".")
        ref = f"stream:{name}:{'massFlow' if attr == 'F_mass' else attr}"
    elif key == "tea.IRR":
        ref = "run:price.IRR"
    return ref if ref in read.values else None


def _param_origin(read: Read, key: str) -> Origin | None:
    _, v = read.params[key]
    if v.source is None:
        return None
    if is_set(v.source):
        return origin_of(v.source)
    return Origin(kind="library-default", ref=v.source.id or "the plant's package", note=v.source.note)


def _param_op(read: Read, key: str, label: str | None = None, source: str | None = None) -> Op:
    spec, v = read.params[key]
    ref = _param_ref(read, key)
    origin = _param_origin(read, key)
    return Op(label=label or spec.label, value=v.value, unit=read.values[ref].unit if ref else spec.unit, ref=ref, origin=origin,
              target=find(read, ref).target if ref else None,
              source=source or (f"set for this run: {_who(origin)}" if v.source and is_set(v.source) else "the run's parameters, at the package's own value"))


def _who(origin: Origin | None) -> str:
    if origin is None:
        return "its source is not recorded"
    if origin.kind == "measurement":
        return f"a bench reading{f' by {origin.by}' if origin.by else ''}"
    if origin.kind == "model-estimate":
        return f"an estimate by the model {origin.by}"
    if origin.kind == "person-assumption":
        return f"{origin.by}'s assumption"
    return f"{origin.ref or 'the package'}"


def _sum_text(parts: Iterable[tuple[str, float]], unit: str) -> str:
    """Signed terms put in, the longest sums cut to their largest terms."""
    parts = list(parts)
    shown = sorted(parts, key=lambda p: -abs(p[1]))[:6] if len(parts) > 7 else parts
    total, most = math.fsum(v if s == "+" else -v for s, v in parts), max((abs(v) for _, v in parts), default=0.0)
    put = fmt
    if 1e-9 * most < abs(total) < 1e-2 * most:  # a small difference of large numbers needs their later digits to be seen
        places = min(6, max(0, math.ceil(4 - math.log10(abs(total)))))
        put = lambda v: f"{v:,.{places}f}"  # noqa: E731
    out = ""
    for sign, v in shown:
        out += (f" {sign} " if out else ("−" if sign == "−" else "")) + (put(v) if v >= 0 else f"({put(v)})")
    rest = [p for p in parts if p not in shown]
    if rest:
        left = math.fsum(v if s == "+" else -v for s, v in rest)
        out += f" {'+' if left >= 0 else '−'} {put(abs(left))} (the other {len(rest)})"
    return f"{out} {unit}".strip()


def _largest(ops: list[Op], what: str) -> list[Op]:
    """The largest operands, and one line for the rest together."""
    if len(ops) <= MAX_NUMBERED + 1:
        return ops
    ranked = sorted(ops, key=lambda o: -abs(number(o.value) or 0.0))
    rest = ranked[MAX_NUMBERED:]
    return [*ranked[:MAX_NUMBERED], Op(label=f"The other {len(rest)} {what}", unit=ops[0].unit, source="their sum",
                                       value=math.fsum(number(o.value) or 0.0 for o in rest))]


# ── streams ─────────────────────────────────────────────────────────────


def _balance(read: Read, key: str, name: str, at: str, symbol: str, extra: float = 0.0, extra_op: Op | None = None) -> Relation | None:
    """A stream's flow as what the other streams of one of its units leave for
    it. `name` is a stream field, or `component.<id>`."""
    u, s = read.units[at], read.streams[key]
    leaving = s.source == at
    if s.source == s.sink:
        return None

    def of(k: str) -> tuple[float, str] | None:
        if name.startswith("component."):
            c = name[len("component."):]
            got, x = read.streams[k].component(c), read.streams[k]
            if got is None and x.composition and c not in (x.holds if x.by_phase else x.fractions):
                whole = x.q.get("massFlow" if s.basis == "mass" else "molarFlow")
                return (0.0, whole[1]) if whole and (x.by_phase or x.basis == s.basis) else None
            if got is None and (read.streams[k].q.get("massFlow") or (1.0, ""))[0] == 0:
                return 0.0, (s.component(c) or (0, ""))[1]
            return got
        return read.streams[k].q.get(name)

    mine = of(key)
    if mine is None:
        return None
    same, other = (u.outs, u.ins) if leaving else (u.ins, u.outs)
    terms = [("+", k) for k in other] + [("−", k) for k in same if k != key]
    got = [(sign, k, of(k)) for sign, k in terms]
    if not other or any(v is None or same_unit(v[1]) != same_unit(mine[1]) for _, _, v in got):
        return None
    got = [g for g in got if g[2][0] != 0] or got[:1]  # type: ignore[index]
    result = math.fsum((v[0] if sign == "+" else -v[0]) for sign, _, v in got) + extra  # type: ignore[index]
    scale = math.fsum(abs(v[0]) for _, _, v in got)  # type: ignore[index]
    into, out = ("entering", "leaving") if leaving else ("leaving", "entering")
    ops = [_op(read, f"stream:{k}:{name}", f"{into if sign == '+' else out} {at}") if not name.startswith("component.") or name[10:] in read.streams[k].fractions
           else Op(f"{read.streams[k].id or k}: {name[10:]} flow", v[0], v[1], None, "the stream's composition does not list it", f"stream:{k}")  # type: ignore[index]
           for sign, k, v in got]
    parts = [(sign, v[0]) for sign, _, v in got]  # type: ignore[index]
    if extra_op is not None and extra:
        ops.append(extra_op)
        parts.append(("+" if extra > 0 else "−", abs(extra)))
    plain = len(got) == 1 and not extra
    text = (f"{symbol}({s.id or key}) = {symbol}({read.streams[got[0][1]].id or got[0][1]})" if plain else
            f"{symbol}({s.id or key}) = Σ{symbol} {into} {at}" + (f" − Σ{symbol} of the others {out}" if any(p[0] == "−" for p in terms) else "")
            + (" + Q" if extra else ""))
    return Relation(text, _sum_text(parts, mine[1]), result, mine[1], off(result, mine[0], scale), _largest(ops, "streams"), at=at, zero=mine[0] == 0)


def _balances(read: Read, key: str, name: str, symbol: str) -> list[Relation]:
    s, out = read.streams[key], []
    for at in (s.source, s.sink):
        if at in read.units and not (name.startswith("component.") and any(read.units[x].reactions for x in (at, *read.units[at].twins))):
            got = _balance(read, key, name, at, symbol)
            if got is not None:
                out.append(got)
    return out


def _with_balances(read: Read, key: str, name: str, symbol: str, what: str) -> Draft:
    found = _balances(read, key, name, symbol)
    closing = [r for r in found if r.closes]
    s = read.streams[key]
    if closing:
        return Draft("derived", f"{what}, confirmed by the balance around {closing[0].at}.", closing[0],
                     others=[r for r in found if r is not closing[0]], ends=BALANCE, follow=False)
    ends = NOTHING
    if found and found[0].zero:
        r = min(found, key=lambda r: r.residual)
        ends = (f"The balance around {r.at} leaves {said(r.result, r.unit)}, {share(r.residual)} of the flows it adds up. That is too coarse to confirm a zero, so the value stands as recorded.")
    elif found:
        at = " and ".join(x for x in (s.source, s.sink) if x in read.units)
        ends = (f"The other streams of {at} do not add up to it: the nearest balance is off by {share(min(r.residual for r in found))}. "
                "The record does not say where the difference goes.")
    elif name.startswith("component."):
        ends = "Its units react or state no composition for a stream, so no balance of this component can be drawn from the record."
    return Draft("recorded", f"{what}.", others=found, ends=ends, follow=False)


def _stream(read: Read, key: str, name: str) -> Draft:
    s, ref = read.streams[key], f"stream:{key}:{name}"
    who = s.id or key
    if name == "price":
        return _given(read, f"stream.{s.id}.price", ref, f"The price of {who}, in the record's own currency",
                      f"{humanised(who).lower()} price", default_words=f"The price the file states for {who}")
    if name.startswith("component."):
        return _component(read, key, name[len("component."):])
    v = s.q[name][0]
    if name == "massFlow":
        param = f"stream.{s.id}.F_mass"
        if param in read.params:
            out = _given(read, param, ref, f"The flow of {who} the run was made on", f"{humanised(who).lower()} feed rate biorefinery")
            out.others = _balances(read, key, name, "ṁ")
            return out
        what = f"The mass flow of {who} into the plant, as the file states it" if s.source is None else f"The mass flow of {who}, as the simulator solved it"
        return _with_balances(read, key, name, "ṁ", what)
    if name == "molarFlow":
        made = _molar(read, s)
        if made is not None and made.closes:
            return Draft("derived", f"The amount of {who} flowing: its mass flow divided through its components' molar masses.", made, follow=False)
        return Draft("recorded", f"The molar flow of {who}, as the file states it.", others=[made] if made else [],
                     ends="The file states the shares of each phase and no phase's flow, so its components' molar masses cannot be averaged over the stream." if s.by_phase else
                     "The file lacks a molar mass or a fraction for a component of this stream, or they do not reproduce the flow.")
    if name == "enthalpyFlow":
        u = read.units.get(s.source or "")
        words = f"The enthalpy {who} carries with it, sensible and latent, as the simulator's property package gives it."
        if u is not None and not u.reactions:
            heat = utility_heat(read, u) if u.heat or u.unread else 0.0
            if heat is not None:
                op = Op(f"{u.id}: heat from its utilities", heat, "kJ/hr", f"unit:{u.id}:derived.duty" if f"unit:{u.id}:derived.duty" in read.values else None,
                        "the unit's utilities, each times its efficiency", f"unit:{u.id}")
                got = _balance(read, key, name, u.id, "H", heat, op)
                if got is not None and got.closes:
                    return Draft("derived", f"{words} The heat balance around {u.id} gives the same number.", got, ends=BALANCE, follow=False)
        why = (f"{u.id} reacts, and the file leaves out heats of formation, so no heat balance around it can close."
               if u is not None and u.reactions else NOTHING)
        return Draft("recorded", words, ends=why, basis=_property_basis(read, s))
    # temperature, pressure, volumetric flow
    label = {"temperature": "The temperature", "pressure": "The pressure", "volumetricFlow": "The volumetric flow"}.get(name, "The value")
    if s.source is None:
        return Draft("given" if name != "volumetricFlow" else "recorded", f"{label} {who} arrives at, as the file states it for this feed."
                     if name != "volumetricFlow" else f"{label} of {who}, from its density at the feed's conditions.",
                     ends="The file does not say who set it or on what evidence." if name != "volumetricFlow" else
                     "The density model's own numbers are not in the record.")
    held = {"temperature": "T", "pressure": "P"}.get(name)
    if held:
        spec = f"unit:{s.source}:input.{held}"
        got = read.values.get(spec)
        if got is not None and _near(number(got.value), v):
            return Draft("derived", f"{label} {s.source} is set to hold at its outlet.",
                         Relation(f"{held}({who}) = {held} set on {s.source}", said(got.value, got.unit or s.q[name][1]), float(got.value),
                                  s.q[name][1], off(float(got.value), v), [_op(read, spec, "the unit's specification")]))
    return Draft("recorded", f"{label} of {who} where it leaves {s.source}, as the simulator solved it.",
                 ends=NOTHING if name != "volumetricFlow" else "It rests on the density the simulator's property package gives, which the record does not hold.",
                 basis=_property_basis(read, s))


def _molar(read: Read, s: Stream) -> Relation | None:
    m, n = s.q.get("massFlow"), s.q.get("molarFlow")
    f = s.fractions
    if m is None or n is None or not f or any(c not in read.molar_mass for c in f) or same_unit(m[1]) != "kg/hr" or same_unit(n[1]) != "kmol/hr":
        return None
    ops = [_op(read, f"stream:{s.key}:massFlow"), Op(f"Shares and molar masses of {len(f)} components", None, source="the stream's composition and the file's chemicals", target=f"stream:{s.key}")]
    if s.basis == "mass":
        per = math.fsum(w / read.molar_mass[c] for c, w in f.items())
        return Relation("ṅ = ṁ × Σ(wᵢ / Mᵢ)", f"{said(m[0], m[1])} × {fmt(per)} kmol/kg", m[0] * per, n[1], off(m[0] * per, n[0]), ops)
    mean = math.fsum(x * read.molar_mass[c] for c, x in f.items())
    return Relation("ṅ = ṁ / Σ(xᵢ × Mᵢ)", f"{said(m[0], m[1])} / {fmt(mean)} kg/kmol", m[0] / mean if mean else 0.0, n[1], off(m[0] / mean if mean else 0.0, n[0]), ops)


def _component(read: Read, key: str, name: str) -> Draft:
    s = read.streams[key]
    flow, unit = s.component(name)  # type: ignore[misc]
    whole = "massFlow" if s.basis == "mass" else "molarFlow"
    w = s.fractions[name]
    sym = ("ṁ", "w") if s.basis == "mass" else ("ṅ", "x")
    base = s.q[whole]
    rel = Relation(f"{sym[0]}({name}) = {sym[0]} × {sym[1]}({name})", f"{said(base[0], base[1])} × {fmt(w)}", base[0] * w, unit, 0.0,
                   [_op(read, f"stream:{key}:{whole}"),
                    Op(f"{name}, share of the {'mass' if s.basis == 'mass' else 'amount'}", w, "", None, "the stream's composition", f"stream:{key}")], OWN)
    others = [r for r in _balances(read, key, f"component.{name}", sym[0])]
    return Draft("derived", f"The {name} {s.id or key} carries: its flow times the share of {name} the file states.", rel, others=others,
                 ends="The share is the simulator's result; the record holds no relation for it.", follow=False)


_CLASS = re.compile(r"([A-Z][a-z]+(?:[A-Z][a-z]+)+)(?:\((.*)\))?")
# The property models BioSTEAM's files name most, as a reader says them.
MODELS = {"IdealMixture(include_excess_energies=False)": "ideal mixing with no excess energies", "IdealMixture(include_excess_energies=True)": "ideal mixing with excess energies added",
          "DortmundActivityCoefficients": "activity coefficients by the Dortmund method", "IdealActivityCoefficients": "ideal activity coefficients",
          "IdealFugacityCoefficients": "ideal fugacity coefficients"}


def model_words(name: str) -> str:
    """A class of the simulator's as a reader says it: DortmundActivityCoefficients is "activity coefficients by the
    Dortmund method", and one with no words of its own is spelled out. A name of another shape stays as the file writes it."""
    m = _CLASS.fullmatch(name.strip())
    if name.strip() in MODELS or m is None:
        return MODELS.get(name.strip(), name)
    first, *rest = re.findall(r"[A-Z][a-z]+", m[1])
    out = " ".join([first.lower() if first in ("Ideal", "Exact") else first, *(w.lower() for w in rest)])
    if not m[2]:
        return out
    settings = [f"{k.strip().replace('_', ' ')}: {({'True': 'yes', 'False': 'no'}).get(v.strip(), v.strip())}" for k, _, v in (p.partition("=") for p in m[2].split(","))]
    return f"{out} ({', '.join(settings)})"


def _property_basis(read: Read, s: Stream) -> list[tuple[str, str]]:
    u = read.units.get(s.source or "") or read.units.get(s.sink or "")
    thermo = _dict(u.raw.get("thermo_property_package")) if u else {}
    out = [("Phase", ", ".join({"l": "liquid", "g": "gas", "s": "solid"}.get(p, p) for p in s.phases) or "not stated in the file")]
    if thermo:
        out.append(("Property method", ", ".join(model_words(str(thermo[k])) for k in ("mixture", "gamma", "phi") if k in thermo)))
    return out


# ── inputs ──────────────────────────────────────────────────────────────


def _given(read: Read, param: str, ref: str, words: str, query: str, default_words: str | None = None) -> Draft:
    """A value that was put in: by whom, where the run says, and what stands behind it."""
    if param in read.params:
        spec, v = read.params[param]
        origin = _param_origin(read, param)
        op = _param_op(read, param)
        op.ref = None
        out = Draft("given", "", ops=[op], params={param} if read.settable(param) else set())
        if v.source is not None and is_set(v.source):
            out.words = f"{words}, set for this run by {_who(origin)}."
            if origin and origin.kind == "measurement":
                out.ends = f"It ends at the reading {origin.ref}, kept with its deposition."
            else:
                out.ends = f"It ends at {_who(origin)}{f': {origin.note}' if origin and origin.note else ''}."
                out.gap = TraceGap(words="No measurement or publication stands behind this value in the record.", query=query)
        else:
            out.words = f"{words}. This run left it at the package's own value."
            out.ends = f"It ends at the package ({origin.ref if origin else 'its name is not recorded'}). The record names no measurement or publication for it."
            out.gap = TraceGap(words="The record does not say what the package's value rests on.", query=query)
        return out
    out = Draft("given", f"{default_words or words}.", ends="The file states it and does not say who set it or on what evidence.")
    out.gap = TraceGap(words="The file names no source for this value.", query=query)
    return out


def _input(read: Read, u: Unit, key: str) -> Draft:
    ref = f"unit:{u.id}:input.{key}"
    v = read.values[ref]
    param = f"rxn.{u.id}.{key[4:]}" if key.startswith("rxn.") else f"unit.{u.id}.{key}"
    kind = str(u.raw.get("unit_type") or u.cls)
    if v.value is None:
        return Draft("given", f"{v.label} of {u.id} was left open: the file states no value.", ends="The file does not say why it was left open.")
    what = f"The share converted by this reaction in {u.id}" if key.startswith("rxn.") else f"A design input of {u.id}"
    query = f"{v.label.split(':')[-1].strip()} conversion" if key.startswith("rxn.") else f"{kind} {v.label.lower()}"
    out = _given(read, param, ref, what, query, default_words=f"A design input of {u.id}, as the file states it")
    if v.impossible is not None:
        out.words += f" {v.impossible}"
    if (b := v.unitBasis) is not None:
        out.basis = [*out.basis, ("Unit", b.words + (f" Its source: {b.evidence}." if b.evidence else ""))]
    return out


# ── heat ────────────────────────────────────────────────────────────────


def _area_ops(read: Read, u: Unit, *, leave: str = "") -> list[Op]:
    return [_op(read, f"unit:{u.id}:result.{k}", "the unit's design results", None if k != _F else f"{u.id}: correction to the temperature difference")
            for k in (_U, _AREA, _F, _LMTD) if k != leave and f"unit:{u.id}:result.{k}" in read.values]


def _area_text(read: Read, u: Unit) -> str:
    (a, _), (k, _), (dt, _), (f, _) = (_design(read, u, key) for key in (_AREA, _U, _LMTD, _F))
    return f"{fmt(k)} kW/m²/K × {fmt((a or 0) / FT2_PER_M2)} m² × {fmt(f if f is not None else 1.0)} × {fmt(dt)} K × 3,600 s/hr"


def _area_relation(read: Read, u: Unit, against: float, eta: float = 1.0) -> Relation | None:
    got = by_area(read, u)
    if got is None or (not got[1] and not _unstated_units_hold(read)):
        return None
    q, stated = got
    text = "Q = U × A × F × ΔT_lm" + (" × η" if eta != 1.0 else "")
    check = f"The area is written in ft² and read at {FT2_PER_M2} ft² per m², BioSTEAM's own factor."
    if not stated:
        check += f" The file states no units for its design results; read in BioSTEAM's, {_unstated_units_hold(read)} exchangers of this file reproduce their utility duty."
    result = math.copysign(q * eta, against)
    return Relation(text, ("−(" if against < 0 else "") + _area_text(read, u) + (f" × {fmt(eta)}" if eta != 1.0 else "") + (")" if against < 0 else ""),
                    result, "kJ/hr", off(result, against), _area_ops(read, u), check)


def _outlet_held(read: Read, u: Unit) -> list[Op]:
    """The outlet temperature a unit was told to hold, when its outlet stands at it."""
    ref = f"unit:{u.id}:input.T"
    v = read.values.get(ref)
    if v is None or len(u.outs) != 1 or not _near(number(v.value), read.streams[u.outs[0]].get("temperature", "K")):
        return []
    return [_op(read, ref, f"what {u.id} was told to hold at its outlet")]


def _heat_ops(read: Read, u: Unit) -> list[Op]:
    return [_op(read, f"stream:{k}:enthalpyFlow", f"{'leaving' if k in u.outs else 'entering'} {u.id}") for k in (*u.outs, *u.ins)]


def _by_utilities(read: Read, u: Unit, against: float) -> Relation:
    parts, terms, ops = [], [], []
    for agent, q in u.heat.items():
        if not q:
            continue
        eta = read.efficiency(agent)
        name = humanised(agent).lower()
        op = _heat_op(read, u, agent, "the unit's utilities")
        if q > 0:
            terms.append(f"η × Q({name})")
            parts.append(f"{fmt(eta)} × {fmt(q)}")
            op.source += f"; the file states that {fmt((eta or 0) * 100)} % of its heat reaches the process"
        else:
            terms.append(f"Q({name})")
            parts.append(f"({fmt(q)})" if parts else fmt(q))
        ops.append(op)
    total = utility_heat(read, u) or 0.0
    return Relation("Q = " + " + ".join(terms), " + ".join(parts) + " kJ/hr", total, "kJ/hr", off(total, against, abs(total)), ops)


def _design_duties(read: Read, u: Unit, against: float) -> Relation | None:
    """The duties a reactor's design states, together, held against its utility."""
    found = [(r, v) for r, v in read.values.items() if r.startswith(f"unit:{u.id}:result.") and "duty" in r.lower()
             and number(v.value) and same_unit(v.unit) in ("kJ/hr", "")]
    if not found or not read.biosteam:
        return None
    total = math.fsum(number(v.value) or 0.0 for _, v in found)
    total = math.copysign(abs(total), against)
    return Relation("Q = " + " + ".join(f"Q({v.label.lower().removesuffix(' duty')})" for _, v in found),
                    " + ".join(f"({fmt(v.value)})" for _, v in found) + " kJ/hr", total, "kJ/hr", off(total, against),
                    [_op(read, r, "the unit's design results") for r, _ in found])


_SIGN = ("Sign", "positive when heat enters the process")


def _duty(read: Read, u: Unit) -> Draft:
    duty = duty_of(read, u.id)
    assert duty is not None
    basis = [_SIGN, ("Time", "per hour, at steady state")]
    if duty.how == "pair":
        cold, hot, q = exchanged(read, u)  # type: ignore[misc]
        a, b = _h(cold[0]), _h(cold[1])
        rel = Relation(f"Q = H({cold[1].key}) − H({cold[0].key})", f"{fmt(b)} − {fmt(a)} kJ/hr", q, "kJ/hr", 0.0,
                       [_op(read, f"stream:{cold[1].key}:enthalpyFlow", f"the heated side, leaving {u.id}"),
                        _op(read, f"stream:{cold[0].key}:enthalpyFlow", f"the heated side, entering {u.id}")], OWN)
        ha, hb = _h(hot[0]) or 0.0, _h(hot[1]) or 0.0
        others = [Relation(f"Q = H({hot[0].key}) − H({hot[1].key})", f"{fmt(ha)} − {fmt(hb)} kJ/hr", ha - hb, "kJ/hr", off(ha - hb, q),
                           [_op(read, f"stream:{hot[0].key}:enthalpyFlow", f"the cooled side, entering {u.id}"),
                            _op(read, f"stream:{hot[1].key}:enthalpyFlow", f"the cooled side, leaving {u.id}")], "What the cooled side gives up.")]
        area = _area_relation(read, u, q)
        if area:
            others.append(area)
        return Draft("derived", f"The heat {hot[0].key} gives to {cold[0].key} in {u.id}. The file states no duty; it is what the heated side gains.",
                     rel, others=others, basis=[("Sign", "the heat passed from the hot side to the cold side"), basis[1],
                                                ("Sides", "paired here by equal mass and composition; the file does not name them")],
                     ends="The streams' enthalpies are the simulator's, from its property package.")
    if duty.how == "area":
        area = _area_relation(read, u, duty.value)
        return Draft("derived", f"The heat passed between the two streams of {u.id}, from its area. The file states no duty and no enthalpies.",
                     Relation(**{**area.__dict__, "check": OWN + " " + area.check}) if area else None,
                     basis=[("Sign", "the heat passed from the hot side to the cold side"), basis[1]],
                     ends="The file states no enthalpies, so the streams cannot confirm it.")
    held = _outlet_held(read, u)
    util = _by_utilities(read, u, duty.value)
    change = heat_change(read, u)
    others: list[Relation] = []
    if len(u.heat) == 1:
        agent, q = next(iter(u.heat.items()))
        area = _area_relation(read, u, duty.value, (read.efficiency(agent) or 1.0) if q > 0 else 1.0)
        if area:
            others.append(area)
    if duty.how == "streams":
        outs, ins = " + ".join(f"H({k})" for k in u.outs), " − ".join(f"H({k})" for k in u.ins)
        parts = [("+", _h(read.streams[k]) or 0.0) for k in u.outs] + [("−", _h(read.streams[k]) or 0.0) for k in u.ins]
        rel = Relation(f"Q = {outs} − {ins}", _sum_text(parts, "kJ/hr"), duty.value, "kJ/hr", 0.0, _heat_ops(read, u), OWN)
        return Draft("derived", f"The heat {'given to' if duty.value > 0 else 'taken from'} the process in {u.id}: what its streams {'gain' if duty.value > 0 else 'lose'}. "
                                "Its utilities give the same number." + _net(u), rel, ops=held, others=[util, *others], basis=basis,
                     ends="The streams' enthalpies are the simulator's, from its property package.")
    util.check = OWN
    design = _design_duties(read, u, duty.value) if u.reactions else None
    if design is not None and design.closes:
        others.append(design)
    if u.reactions:
        ends = ("Its reactions release or take heat, and the file's enthalpies leave out heats of formation, so its streams cannot confirm the duty."
                if change is not None else "The file states no enthalpies, so its streams cannot confirm the duty.")
    elif change is None:
        ends = "The file states no enthalpies, so its streams cannot confirm the duty."
    else:
        ends = (f"Its streams change by {said(change, 'kJ/hr')} between inlet and outlet, which is a different amount. The file does not say where the rest goes.")
        others.append(Relation("ΔH = ΣH leaving − ΣH entering", _sum_text([("+", _h(read.streams[k]) or 0.0) for k in u.outs] + [("−", _h(read.streams[k]) or 0.0) for k in u.ins], "kJ/hr"),
                               change, "kJ/hr", off(change, duty.value), [], "The streams do not confirm the utilities."))
    return Draft("derived", f"The heat the utilities of {u.id} {'give it' if duty.value > 0 else 'take from it'}, as the file states them." + _net(u),
                 util, ops=held, others=others, basis=basis, ends=ends)


def _utility(read: Read, u: Unit, key: str) -> Draft:
    ref = f"unit:{u.id}:utility.{key}"
    held = read.values[ref]
    agent = key.removesuffix(" (produced)")
    name = humanised(agent).lower()
    out = held.label.endswith("supplied to the site")
    if agent in u.unread:
        return Draft("recorded", f"The {name} {u.id} {'supplies to the site' if out else 'uses'}, as the file writes it.",
                     ends=f"{u.unread[agent]} The record holds no relation that reproduces it.")
    if agent in u.heat:
        # Worked in kJ/hr under BioSTEAM's sign, and given in the unit and the sign the file writes.
        v = u.heat[agent]
        basis = [("Sign", (held.note or "").lower().rstrip(".") if (held.note or "").startswith("Written as an amount") else "positive when the agent gives heat to the unit"),
                 ("Time", "per hour, at steady state")]
        if u.network:
            return _integrated(u, agent, v, held)
        if number(held.value) == 0:
            return Draft("recorded", f"{u.id} exchanges no heat with {name}.", ends=NOTHING, basis=basis)
        if all(f"unit:{u.id}:utility.{agent}{x}" in read.values for x in ("", " (produced)")):
            return Draft("recorded", f"The {name} {u.id} {'supplies to the site' if out else 'uses'}, as the file writes it.", basis=basis,
                         ends="The file writes what the unit takes in and what it gives out apart, and the record holds no relation that gives one of the two alone.")
        if agent in u.supplies:
            return _supply(read, u, agent, v, held, basis)
        if made := hands_on(u, agent):
            passed = -u.heat[made]
            return Draft("derived", f"The {name} {u.id} uses: it passes on the heat it takes from the {humanised(made).lower()} it supplies.",
                         _written(Relation(f"Q({name}) = −Q({humanised(made).lower()})", f"−({fmt(u.heat[made])}) kJ/hr", passed, "kJ/hr", off(passed, v),
                                           [_heat_op(read, u, made, "what the unit supplies")]), held, v), basis=basis)
        if (mixed := _mixed_in(read, u, agent, v)) is not None and mixed.closes:
            return Draft("derived", f"The {name} {u.id} uses: the heat its steam and its hot water bring in, over the share that reaches the process.", _written(mixed, held, v), basis=basis,
                         ends=f"BioSTEAM writes both on its steam mixer as {name}, and the steam itself goes into the process. The streams' enthalpies are the simulator's, from its property package.")
        # the energy balance, solved for this agent
        change, others = heat_change(read, u), {a: q for a, q in u.heat.items() if a != agent and q}
        eta = read.efficiency(agent)
        factor = (eta if v > 0 else 1.0)
        rest = 0.0
        known = factor is not None and factor > 0 and (v > 0 or eta in (None, 1.0))
        for a, q in others.items():
            e = read.efficiency(a) if q > 0 else 1.0
            known = known and e is not None
            rest += q * (e or 0.0)
        tried: list[Relation] = []
        if len(u.heat) == 1:
            area = _area_relation(read, u, v)
            if area:
                tried.append(_written(area, held, v))
        if change is not None and not u.reactions and known:
            result = (change - rest) / factor  # type: ignore[operator]
            text = "Q = " + ("(" if others else "") + "ΔH" + "".join(f" − {'η' if q > 0 else ''}Q({humanised(a).lower()})" for a, q in others.items()) + (")" if others else "") + (" / η" if factor != 1.0 else "")
            put = f"({fmt(change)}" + "".join(f" − ({fmt(q * ((read.efficiency(a) or 1.0) if q > 0 else 1.0))})" for a, q in others.items()) + ")" + (f" / {fmt(factor)}" if factor != 1.0 else "") + " kJ/hr"
            ops = [*_heat_ops(read, u), *(_heat_op(read, u, a, "the unit's other utility") for a in others)]
            if factor != 1.0:
                ops.append(Op(f"Share of the heat of {name} that reaches the process", factor, "", None, "the file's utilities"))
            rel = _written(Relation(text, put, result, "kJ/hr", off(result, v), ops), held, v)
            if rel.closes:
                part = (" It serves the reboiler, as the column's only heating." if v > 0 else " It serves the condenser, as the column's only cooling.") if read.values.get(f"unit:{u.id}:result.Reflux") and len(u.heat) == 2 else ""
                return Draft("derived", f"The {name} {u.id} uses: what its streams {'gain' if v > 0 else 'lose'}"
                             + (", with its other utility set against it" if others else "") + (", over the share that reaches the process." if factor != 1.0 else ".") + part,
                             rel, ops=_outlet_held(read, u), others=tried, basis=basis, ends="The streams' enthalpies are the simulator's, from its property package.")
            tried.append(rel)
        closing = next((r for r in tried if r.closes), None)
        design = _design_duties(read, u, v) if len(u.heat) == 1 else None
        if closing is None and design is not None and design.closes:
            closing = _written(design, held, v)
            word = f"The {name} {u.id} uses: the duties its own design states, together."
        else:
            word = f"The {name} {u.id} uses, from the exchanger's area."
        why = (f"{u.id} reacts, and the file's enthalpies leave out heats of formation, so its streams cannot confirm this." if u.reactions and change is not None else
               "The file states no enthalpies, so its streams cannot confirm this." if change is None else
               f"The unit's streams change by {said(change, 'kJ/hr')}, which this does not match. The file does not say where the difference goes.")
        if closing is not None:
            return Draft("derived", word, closing, ops=_outlet_held(read, u), others=[r for r in tried if r is not closing], basis=basis, ends=why)
        return Draft("recorded", f"The {name} {u.id} uses, as the simulator wrote it.", others=tried, basis=basis, ends=why)
    v = float(held.value)  # type: ignore[arg-type]
    if agent in read.power_agents:
        return _power(read, u, key, v)
    s = read.streams.get(agent)
    if s is not None and s.sink == u.id and _near(s.get("massFlow", "kg/hr"), v):
        return Draft("derived", f"The {name} {u.id} takes in, which the file also draws as a stream.",
                     Relation(f"ṁ({agent}, used) = ṁ({agent}, stream)", said(v, held.unit), s.q["massFlow"][0], held.unit,
                              off(s.q["massFlow"][0], v), [_op(read, f"stream:{agent}:massFlow", f"entering {u.id}")]))
    return Draft("recorded", f"The {name} {u.id} uses, as the simulator wrote it.", ends=NOTHING)


def _mixed_in(read: Read, u: Unit, agent: str, against: float) -> Relation | None:
    """What BioSTEAM's SteamMixer writes as steam used: the enthalpy of the steam and of the process water it takes in
    (units/mixing.py, `_design`), over the share of the agent's heat that reaches the process."""
    from .sheet_loops import takes_in

    if takes_in(read, agent, u) is None or not (eta := read.efficiency(agent)):
        return None
    pure = read.streams[takes_in(read, agent, u)].holds  # type: ignore[index]
    fed = [s for s in (read.streams[k] for k in u.ins) if s.source is None and s.holds == pure]
    heats = [_h(s) for s in fed]
    if None in heats:
        return None
    result = math.fsum(heats) / eta  # type: ignore[arg-type]
    text = " + ".join(f"H({s.key})" for s in fed)
    return Relation(f"Q = ({text}) / η", f"({_sum_text([('+', h) for h in heats], '')}) / {fmt(eta)} kJ/hr", result, "kJ/hr", off(result, against),  # type: ignore[misc]
                    [*(_op(read, f"stream:{s.key}:enthalpyFlow", f"mixed into the process in {u.id}") for s in fed),
                     Op(f"Share of the heat of {humanised(agent).lower()} that reaches the process", eta, "", None, "the file's utilities")])


def _integrated(u: Unit, agent: str, q: float, held: SheetValue) -> Draft:
    """What a heat exchanger network changes in the plant's demand of one agent."""
    name, ends = humanised(agent).lower(), "The file writes the net change in demand and lists none of the network's own exchangers, so the number cannot be worked again from it."
    basis = [("Sign", "turned round, as the file writes it: positive for cooling saved, negative for heating saved" if agent in u.saves else "positive when the agent gives heat to the unit"),
             ("Time", "per hour, at steady state")]
    if not q:
        return Draft("recorded", f"Heat integration in {u.id} leaves the plant's use of {name} as it was" + (", to the rounding of the simulator's own sums." if held.value else "."), ends=ends, basis=basis)
    if agent in u.saves:
        return Draft("recorded", f"The {name} that heat integration in {u.id} saves: its exchangers pass heat between the plant's own streams, so the units need this much less.", ends=ends, basis=basis)
    return Draft("recorded", f"The {name} that heat integration in {u.id} adds to what the plant's units use.", ends=ends, basis=basis)


def _supply(read: Read, u: Unit, agent: str, v: float, held: SheetValue, basis: list[tuple[str, str]]) -> Draft:
    """What a facility supplies, held against what the file's units use of it, less what heat integration saves."""
    from .sheet_loops import left_out_of

    name = humanised(agent).lower()
    users = [(x, x.heat[agent]) for x in read.units.values() if x.id != u.id and x.heat.get(agent) and agent not in x.supplies]
    words, savers = f"The {name} {u.id} supplies to the site", [x.id for x, _ in users if agent in x.saves]
    less = f", less what heat integration in {', '.join(savers)} saves" if savers else ""
    tried = []
    for leave in left_out_of([x for x, _ in users]):
        left = [x.id for x in leave]
        chosen = [(x, q) for x, q in users if x.id not in left]
        if all(agent in x.saves for x, _ in chosen):
            continue
        total = -math.fsum(q for _, q in chosen)
        ops = _largest([_heat_op(read, x, agent, "what its heat integration saves" if agent in x.saves else "what the unit uses") for x, _ in chosen], "units")
        rel = _written(Relation(f"Q(supplied) = −Σ Q({name}) over the units that use it" + less + (f", {', '.join(left)} left out" if left else ""),
                                f"−({_sum_text([('+', q) for _, q in chosen], 'kJ/hr')})", total, "kJ/hr", off(total, v), ops), held, v)
        if rel.closes:
            n, every = len(chosen) - len(savers), len(users) - len(savers)
            more = (f" {', '.join(left)} also uses {name} and is left out of this sum; the file does not say what supplies it." if left else "")
            took = f"{n} of the {every} units" if left else f"the {n} unit{'s' if n != 1 else ''}"
            return Draft("derived", f"{words}: what {took} that use{'s' if n == 1 and not left else ''} it take{'s' if n == 1 else ''}{', together' if n > 1 else ''}{less}.", rel, others=tried, basis=basis, follow=False,
                         deps={f"unit:{x.id}:utility.{agent}" for x, _ in chosen},
                         ends=f"The file writes utilities as duties on units and draws no pipes for them.{more}")
        tried.append(rel)
    return Draft("recorded", f"{words}, as the simulator wrote it.", others=tried, basis=basis,
                 ends="The units that use it do not add up to it, and the file draws no pipes for utilities." if users else "No other unit of the file uses it.")


def _power(read: Read, u: Unit, key: str, v: float) -> Draft:
    produced = key.endswith("(produced)")
    if produced:
        work = read.values.get(f"unit:{u.id}:result.Work")
        ops = [_op(read, f"unit:{u.id}:result.Work", "the unit's design results state the same number")] if work and _near(number(work.value), v) else []
        return Draft("recorded", f"The electricity {u.id} generates, as the simulator wrote it.", ops=ops, ends=NOTHING)
    words = f"The electricity {u.id} draws"
    p = read.values.get(f"unit:{u.id}:result.Power")
    if p is not None and number(p.value) is not None and read.biosteam and p.unit in ("hp", ""):
        kw = float(p.value) * 0.7457  # type: ignore[arg-type]
        rel = Relation("P(electric) = P(shaft)", f"{said(p.value, 'hp')} × 0.7457 kW/hp", kw, "kW", off(kw, v), [_op(read, f"unit:{u.id}:result.Power", "the pump's design")])
        if rel.closes:
            return Draft("derived", f"{words}: the power its design states, turned into kilowatts.", rel,
                         ends="Losses in the motor are not stated apart in the record.")
    terms = []
    for item, c in _dict(u.raw.get("purchase_cost_correlations")).items():
        c = _dict(c)
        rate, size, by = number(c.get("power_rate")), number(c.get("reference_size")), c.get("basis")
        s = read.values.get(f"unit:{u.id}:result.{by}")
        if rate and size and s is not None and number(s.value) is not None:
            terms.append((item, rate, float(s.value) / size, f"unit:{u.id}:result.{by}"))  # type: ignore[arg-type]
    if terms:
        total = math.fsum(r * x for _, r, x, _ in terms)
        ops = [_op(read, r, "the size its equipment scales on") for r in dict.fromkeys(r for *_, r in terms)]
        ops += [Op(f"{item}: power at the reference size", r, "kW", None, "the file's cost correlation for this item", f"unit:{u.id}") for item, r, _, _ in terms]
        rel = Relation("P = Σ P_ref × S / S_ref", " + ".join(f"{fmt(r)} × {fmt(x)}" for _, r, x, _ in terms) + " kW", total, "kW", off(total, v), ops)
        if rel.closes:
            return Draft("derived", f"{words}: each item's reference power scaled by its size.", rel, ends="The reference powers are the package's own; the record names no source for each.")
        return Draft("recorded", f"{words}, as the simulator wrote it.", others=[rel],
                     ends=f"Scaling each item's reference power by its size gives {said(total, 'kW')}. The file does not state how many items run in parallel, which could make the difference.")
    return Draft("recorded", f"{words}, as the simulator wrote it.", ends=NOTHING)


# ── design results ──────────────────────────────────────────────────────


def _lmtd(read: Read, u: Unit) -> Relation | None:
    """The log-mean difference between a unit's two sides, counter-current,
    from the four temperatures; against steam, whose temperature holds."""
    v, _ = _design(read, u, _LMTD)
    if v is None:
        return None
    two = exchanged(read, u)
    if two is not None:
        (ci, co), (hi, ho), _ = two
        ts = [x.get("temperature", "K") for x in (hi, co, ho, ci)]
        if None in ts:
            return None
        d1, d2 = ts[0] - ts[1], ts[2] - ts[3]  # type: ignore[operator]
        ops = [_op(read, f"stream:{x.key}:temperature", w) for x, w in
               ((hi, "the hot side, entering"), (co, "the cold side, leaving"), (ho, "the hot side, leaving"), (ci, "the cold side, entering"))]
    elif len(u.heat) == 1 and len(u.ins) == 1 and len(u.outs) == 1 and next(iter(u.heat.values())) > 0:
        agent = next(iter(u.heat))
        raw = read.agents.get(agent, {}).get("temperature")
        at = number(raw.get("value") if isinstance(raw, dict) else raw)
        ti, to = read.streams[u.ins[0]].get("temperature", "K"), read.streams[u.outs[0]].get("temperature", "K")
        if at is None or ti is None or to is None:
            return None
        d1, d2 = at - to, at - ti
        ops = [Op(f"{humanised(agent)}: temperature", at, "K", f"loop:{agent}:supply" if f"loop:{agent}:supply" in read.values else None, "the file's utilities", f"unit:{u.id}"),
               _op(read, f"stream:{u.outs[0]}:temperature", "leaving"), _op(read, f"stream:{u.ins[0]}:temperature", "entering")]
    else:
        return None
    if d1 <= 0 or d2 <= 0:
        return None
    mean = d1 if math.isclose(d1, d2, rel_tol=1e-9) else (d1 - d2) / math.log(d1 / d2)
    return Relation("ΔT_lm = (ΔT₁ − ΔT₂) / ln(ΔT₁ / ΔT₂)", f"({fmt(d1)} − {fmt(d2)}) / ln({fmt(d1)} / {fmt(d2)}) K", mean, "K", off(mean, v), ops)


def _result(read: Read, u: Unit, key: str) -> Draft:
    ref = f"unit:{u.id}:result.{key}"
    held = read.values[ref]
    v, unit = number(held.value), held.unit
    plain = Draft("recorded", f"{held.label} of {u.id}, as its design routine wrote it.", ends=NOTHING)
    if v is None or not read.biosteam:
        return plain
    words = f"{held.label} of {u.id}"
    tried: list[tuple[str, Relation]] = []
    if key == _LMTD and (rel := _lmtd(read, u)):
        tried.append((f"The mean temperature difference that drives the heat in {u.id}, taken counter-current from the temperatures at its two ends.", rel))
    if key == _AREA:
        k, dt, f = _design(read, u, _U)[0], _design(read, u, _LMTD)[0], _design(read, u, _F)[0]
        two = exchanged(read, u)
        q_ref = (f"unit:{u.id}:utility.{next(iter(u.heat))}" if len(u.heat) == 1 else f"unit:{u.id}:derived.duty" if two else None)
        got = by_area(read, u)
        if k and dt and q_ref in read.values and got is not None and (got[1] or _unstated_units_hold(read)):
            q = abs(next(iter(u.heat.values())) if len(u.heat) == 1 else float(read.values[q_ref].value))  # type: ignore[index,arg-type]
            f = f if f is not None else 1.0
            area = q / 3600 / k / dt / f * FT2_PER_M2
            tried.append((f"The area {u.id} needs to pass its duty.", Relation("A = Q / (U × F × ΔT_lm)", f"{fmt(q / 3600)} kW / ({fmt(k)} kW/m²/K × {fmt(f)} × {fmt(dt)} K) × {FT2_PER_M2} ft²/m²",
                          area, unit, off(area, v), [_op(read, q_ref, "the heat to pass"), *_area_ops(read, u, leave=_AREA)])))  # type: ignore[arg-type]
    if "duty" in key.lower() and unit in ("Gcal/hr", "kJ/hr"):
        k = KJ_PER_GCAL if unit == "Gcal/hr" else 1.0
        # A design duty may be written with the utility's sign or the other one; the agent whose sign it has is read first.
        for agent, q in sorted(u.heat.items(), key=lambda kv: (kv[1] > 0) != (v > 0)):
            if q and off(abs(q) / k, abs(v)) <= CLOSES:
                turned = (q > 0) != (v > 0)
                result = (-q if turned else q) / k
                tried.append((f"{words}: the heat it exchanges with {humanised(agent).lower()}" + (", in Gcal." if k != 1 else "."),
                              Relation(f"Q(design) = {'−' if turned else ''}Q(utility)", (f"−({fmt(q)}) kJ/hr" if turned else said(q, "kJ/hr")) + (" / 4,184,000 kJ/Gcal" if k != 1 else ""), result, unit, off(result, v),
                                       [_heat_op(read, u, agent, "the unit's utilities")])))
                break
    if key == "Power" and (ideal := _design(read, u, "Ideal power")[0]) is not None and (eff := _design(read, u, "Efficiency")[0]):
        tried.append((f"The power {u.id}'s shaft needs: the ideal power over the pump's efficiency.",
                      Relation("P = P_ideal / η", f"{said(ideal, unit)} / {fmt(eff)}", ideal / eff, unit, off(ideal / eff, v),
                               [_op(read, f"unit:{u.id}:result.Ideal power", "the pump's design"), _op(read, f"unit:{u.id}:result.Efficiency", "the pump's design")])))
    if key == "Ideal power" and len(u.ins) == 1 and len(u.outs) == 1:
        a, b = read.streams[u.ins[0]], read.streams[u.outs[0]]
        flow, p1, p2 = a.get("volumetricFlow", "m3/hr"), a.get("pressure", "Pa"), b.get("pressure", "Pa")
        if flow is not None and p1 is not None and p2 is not None and unit in ("hp", ""):
            if p1 == p2:
                plain.ends = (f"Pressure is the same on both sides of {u.id} in the record, so its streams give no power. The design priced a head the streams do not show.")
            else:
                hp = flow / 3600 * (p2 - p1) / 1000 / 0.7457
                tried.append((f"The power that lifts the flow through {u.id} by its pressure rise, with no losses.",
                              Relation("P_ideal = V̇ × ΔP", f"{said(flow, 'm3/hr')} / 3,600 × ({fmt(p2)} − {fmt(p1)}) Pa / 745.7 W/hp", hp, unit, off(hp, v),
                                       [_op(read, f"stream:{a.key}:volumetricFlow", "entering"), _op(read, f"stream:{b.key}:pressure", "leaving"), _op(read, f"stream:{a.key}:pressure", "entering")])))
    if key == "Total volume" and len(u.ins) >= 1:
        tau, wf = read.values.get(f"unit:{u.id}:input.tau"), read.values.get(f"unit:{u.id}:input.V_wf")
        flows = [read.streams[k].get("volumetricFlow", "m3/hr") for k in u.ins]
        if tau is not None and wf is not None and number(tau.value) is not None and number(wf.value) and None not in flows:
            total = math.fsum(flows)  # type: ignore[arg-type]
            result = total * float(tau.value) / float(wf.value)  # type: ignore[arg-type]
            tried.append((f"The volume that holds {u.id}'s flow for its residence time, with the vessel filled to its working share.",
                          Relation("V = V̇ × τ / f", f"{said(total, 'm3/hr')} × {said(tau.value, 'hr')} / {fmt(wf.value)}", result, unit, off(result, v),
                                   [*(_op(read, f"stream:{k}:volumetricFlow", "entering") for k in u.ins), _op(read, tau.ref, "the unit's specification"), _op(read, wf.ref, "the unit's specification")])))
    if key == "Residence time" and (tau := read.values.get(f"unit:{u.id}:input.tau")) is not None and _near(number(tau.value), v):
        tried.append((f"The residence time {u.id} was given.", Relation("τ = τ set", said(tau.value, unit), float(tau.value), unit, 0.0, [_op(read, tau.ref, "the unit's specification")])))  # type: ignore[arg-type]
    if "flow rate" in key.lower():
        got = _as_flow(read, u, v, unit)
        if got:
            tried.append((f"{words}: {got[0]}.", got[1]))
        tried += [(f"The {x.name} {u.id} circulates: the heat of the units it serves, over the change in enthalpy between supply and return.", rel)
                  for x, rel in _circulated(read, ref)]
    for w, rel in tried:
        if rel.closes:
            return Draft("derived", w, rel, others=[r for _, r in tried if r is not rel], ends="" or None)
    plain.others = [r for _, r in tried]
    if tried:
        plain.ends = f"The relation that would give it is off by {share(tried[0][1].residual)}, and the record does not say why."
    elif not unit and not isinstance(held.value, str) and held.note:
        plain.ends = f"{NOTHING} The file states no unit for it."
    return plain


def _circulated(read: Read, ref: str) -> list[tuple[Any, Relation]]:
    """The loop whose circulating flow the file states under this ref, with the relation that gives it."""
    from .sheet_loops import flow_relation

    held = [x for x in read.loops.values() if x.water is not None and x.water.stated == ref]
    return [(x, rel) for x in held if (rel := flow_relation(read, x)) is not None]


def _as_flow(read: Read, u: Unit, v: float, unit: str) -> tuple[str, Relation] | None:
    """A design size that is what enters or leaves the unit, in the unit it states."""
    kinds = {"kg/hr": ("massFlow", "kg/hr", 1.0, "ṁ"), "kmol/hr": ("molarFlow", "kmol/hr", 1.0, "ṅ"), "m3/hr": ("volumetricFlow", "m3/hr", 1.0, "V̇"),
             "gpm": ("volumetricFlow", "m3/hr", 4.403, "V̇")}
    if same_unit(unit) not in kinds or not v:
        return None
    name, base, k, sym = kinds[same_unit(unit)]
    for side, keys in (("enters", u.ins), ("leaves", u.outs)):
        flows = [read.streams[x].get(name, base) for x in keys]
        if not flows or None in flows:
            continue
        sums = [(keys, math.fsum(flows))]  # type: ignore[arg-type]
        sums += [([x], f) for x, f in zip(keys, flows)] if len(keys) > 1 else []  # type: ignore[misc]
        for chosen, total in sums:
            if off(total * k, v) <= (SAME if k == 1.0 else CLOSES):
                text = f"S = Σ{sym} {'entering' if side == 'enters' else 'leaving'}" if len(chosen) > 1 else f"S = {sym}({chosen[0]})"
                return (f"what {side} it" if len(chosen) == len(keys) else f"the flow of {chosen[0]}",
                        Relation(text, said(total, base) + (f" × {k} gpm per m3/hr" if k != 1.0 else ""), total * k, unit, off(total * k, v),
                                 [_op(read, f"stream:{x}:{name}", "entering" if side == "enters" else "leaving") for x in chosen]))
    return None


# ── costs ───────────────────────────────────────────────────────────────


def _cost_basis(read: Read) -> list[tuple[str, str]]:
    meta = _dict(read.doc.get("metadata"))
    index = read.params.get("utility.CEPCI")
    return [("Currency", str(meta.get("TEA_currency") or "not stated in the file")),
            ("Cost year", str(meta.get("TEA_year") or "not stated in the file")),
            ("Plant cost index", f"{fmt(index[1].value)} (CEPCI, the run's)" if index else "not stated in the file")]


def _cost(read: Read, u: Unit, key: str) -> Draft:
    kind, _, item = key.partition(".")
    ref = f"unit:{u.id}:cost.{key}"
    v = float(read.values[ref].value)  # type: ignore[arg-type]
    unit, basis = read.values[ref].unit, _cost_basis(read)
    word = "Installed" if kind == "installed" else "Purchase"
    if not item:
        prefix = f"unit:{u.id}:cost.{kind}."
        ops = [_op(read, r, "the unit's cost items") for r in read.values if r.startswith(prefix)]
        rel = Relation(f"C = Σ {kind} costs of its {len(ops)} items" if len(ops) > 1 else f"C = the {kind} cost of its one item",
                       _sum_text([("+", float(o.value)) for o in ops], unit), v, unit, 0.0, _largest(ops, "items"), OWN)
        others = []
        row = next((x for x in (read.art.output.get("units") or [] if read.art else []) if isinstance(x, dict) and x.get("id") == u.id), None)
        theirs = number((row or {}).get(f"{kind}Cost"))
        if theirs is not None:
            others.append(Relation(f"C in the run's own unit table", said(theirs, unit), theirs, unit, off(theirs, v, abs(v)), [], "The run's artifact states the total as well."))
        return Draft("derived", f"{word} cost of {u.id}: its items added up. The file prices each item and states no total.", rel, others=others, basis=basis,
                     deps={o.ref for o in ops if o.ref})
    corr = _dict(_dict(u.raw.get("purchase_cost_correlations")).get(item))
    bought = read.values.get(f"unit:{u.id}:cost.purchase.{item}")
    if kind == "installed":
        factor = number(corr.get("installation_factor"))
        if bought is None or not number(bought.value):
            return Draft("recorded", f"Installed cost of {item} in {u.id}, as the simulator wrote it.", ends=NOTHING, basis=basis)
        paid = float(bought.value)  # type: ignore[arg-type]
        if factor is not None:
            rel = Relation("C(installed) = C(purchased) × f", f"{said(paid, unit)} × {fmt(factor)}", paid * factor, unit, off(paid * factor, v),
                           [_op(read, bought.ref, "the unit's cost items"), Op(f"{item}: installation factor", factor, "", None, "the file's cost correlation", f"unit:{u.id}")])
            if rel.closes:
                return Draft("derived", f"Installed cost of {item}: what it costs to buy, times its installation factor.", rel, basis=basis,
                             ends="The factor is the package's own; the record names no source for it.")
            return Draft("recorded", f"Installed cost of {item} in {u.id}, as the simulator wrote it.", others=[rel], basis=basis,
                         ends=f"The record's own two costs stand at a ratio of {fmt(v / paid)}, and the factor it states is {fmt(factor)}. It does not say why they differ.")
        return Draft("recorded", f"Installed cost of {item} in {u.id}, as the simulator wrote it.", ops=[_op(read, bought.ref, f"the same item bought; this is {fmt(v / paid)} times it")],
                     ends="The file states no installation factor for this item.", basis=basis)
    index = read.params.get("utility.CEPCI")
    size_ref = f"unit:{u.id}:result.{corr.get('basis')}"
    size, ref_size, ref_cost, n, ce = (number(x) for x in (read.values[size_ref].value if size_ref in read.values else None, corr.get("reference_size"),
                                                          corr.get("reference_cost"), corr.get("exponent"), corr.get("reference_CE_index")))
    plain = Draft("recorded", f"Purchase cost of {item} in {u.id}, as the simulator wrote it.", basis=basis,
                  ends="The file holds no cost correlation for this item." if not corr else "The file's correlation for this item leaves out a number it needs.")
    if None in (size, ref_size, ref_cost, n, ce) or not ref_size:
        return plain
    if index is None or number(index[1].value) is None:
        plain.ends = "The file states the correlation and leaves out the plant cost index it was brought to, so the cost cannot be worked again from it."
        return plain
    now = float(index[1].value)  # type: ignore[arg-type]
    one = now / ce * ref_cost * abs(size / ref_size) ** n  # type: ignore[operator]
    # A duty is a size that may be written negative; the correlation takes the ratio's magnitude.
    open_, close = ("|", "|") if size / ref_size < 0 else ("(", ")")  # type: ignore[operator]
    rel = Relation(f"C = C_ref × {open_}S / S_ref{close}ⁿ × CE / CE_ref", f"{said(ref_cost, unit)} × {open_}{fmt(size)} / {fmt(ref_size)}{close}^{fmt(n)} × {fmt(now)} / {fmt(ce)}",
                   one, unit, off(one, v), [_op(read, size_ref, "the size the cost scales on"), _param_op(read, "utility.CEPCI"),
                                            Op(f"{item}: cost at the reference size", ref_cost, unit, None, "the file's cost correlation", f"unit:{u.id}"),
                                            Op(f"{item}: reference size", ref_size, read.values[size_ref].unit, None, "the file's cost correlation", f"unit:{u.id}"),
                                            Op(f"{item}: scaling exponent", n, "", None, "the file's cost correlation", f"unit:{u.id}"),
                                            Op(f"{item}: cost index of the reference", ce, "", None, "the file's cost correlation", f"unit:{u.id}")])
    if rel.closes:
        return Draft("derived", f"Purchase cost of {item}: a reference cost scaled by size and brought to the run's cost index.", rel, basis=basis,
                     params={"utility.CEPCI"}, ends="The reference cost is the package's own; the record names no source for it.")
    plain.others = [rel]
    times = v / one if one else 0.0
    if times > 1.5 and abs(times - round(times)) < 1e-3 * times:
        plain.ends = (f"The file's correlation gives the cost of one, {said(one, unit)}, and the recorded cost is {round(times)} times it. "
                      "A count of parallel items would explain that, and the file states none for this cost.")
    else:
        plain.ends = f"The file's correlation gives {said(one, unit)}, and the record does not say why it differs."
    return plain


# ── the run's outputs ───────────────────────────────────────────────────


def _hours(read: Read) -> tuple[float, Op] | None:
    if "tea.operating_days" not in read.params:
        return None
    days = number(read.params["tea.operating_days"][1].value)
    return (days * 24, _param_op(read, "tea.operating_days")) if days is not None else None


def _yearly(read: Read, keys: list[str], v: float, text: str, what: str) -> Relation | None:
    """Price times flow over the year, summed over streams."""
    got = _hours(read)
    if got is None:
        return None
    hours, op = got
    terms = []
    for k in keys:
        s = read.streams[k]
        p, m = s.get("price", "USD/kg"), s.get("massFlow", "kg/hr")
        if p and m:
            terms.append((k, p, m))
    if not terms:
        return None
    total = math.fsum(p * m for _, p, m in terms) * hours
    ranked = sorted(terms, key=lambda x: -x[1] * x[2])
    ops: list[Op] = []
    for k, _, _ in ranked[: MAX_NUMBERED // 2]:
        ops += [_op(read, f"stream:{k}:price", what), _op(read, f"stream:{k}:massFlow", what)]
    if len(ranked) > MAX_NUMBERED // 2:
        rest = ranked[MAX_NUMBERED // 2:]
        ops.append(Op(f"The other {len(rest)} priced streams", math.fsum(p * m for _, p, m in rest) * hours, "USD/yr", None, "their price times flow over the year"))
    shown = " + ".join(f"{fmt(p)} × {fmt(m)}" for _, p, m in ranked[:4]) + (f" + {fmt(math.fsum(p * m for _, p, m in ranked[4:]))}" if len(ranked) > 4 else "")
    return Relation(text, f"({shown}) USD/hr × {fmt(hours)} hr/yr", total, "USD/yr", off(total, v), [*ops, op])


_CASH = ("The price is the one at which the plant's net present value is zero at its rate of return. The record keeps the figures that enter that "
         "cash flow and leaves out its year-by-year lines, so this last step cannot be worked again from the record. Replaying the run repeats it.")


def _run_output(read: Read, name: str) -> Draft:
    v = number(read.values[f"run:{name}"].value)
    unit = read.values[f"run:{name}"].unit
    label = read.values[f"run:{name}"].label
    has = lambda n: f"run:{n}" in read.values  # noqa: E731
    val = lambda n: float(read.values[f"run:{n}"].value)  # type: ignore[arg-type]  # noqa: E731
    plain = Draft("recorded", f"{label}, an output of the run.", ends="The run's artifact holds the result; the record holds no relation that reproduces it. Replaying the run repeats it.")
    if v is None or not name.startswith(("price.", "outputs.")) or read.art is None:
        if name in ("price.solvedPrice",):
            plain.standing = "solved"
        return plain
    product, feed = read.product, read.feedstock
    got: tuple[str, Relation, set[str], str | None] | None = None
    if name in ("price.solvedPrice", "outputs.mespUsdPerKg"):
        ops = [_param_op(read, k) for k, (_, x) in read.params.items() if x.source is not None and is_set(x.source)]
        if feed and f"stream:{feed}:price" in read.values and f"stream.{feed}.price" not in {k for k, (_, x) in read.params.items() if x.source and is_set(x.source)}:
            ops.append(_op(read, f"stream:{feed}:price", "the feedstock's price"))
        for r, why in ((f"stream:{feed}:massFlow", "the feedstock bought"), (f"stream:{product}:massFlow", "the product sold, over which costs are spread")):
            if r in read.values:
                ops.append(_op(read, r, why))
        for r, why in (("price.material_cost", "enters the yearly cash flow"), ("price.utility_cost", "enters the yearly cash flow"),
                       ("price.FOC", "enters the yearly cash flow"), ("price.TCI", "the capital to be paid back"), ("price.IRR", "the rate the price is solved at")):
            if has(r):
                ops.append(_op(read, f"run:{r}", why))
        params = {k for k in read.params if k.startswith("tea.") and read.settable(k)}
        d = Draft("solved", "The product price at which the plant just earns its rate of return, solved over the plant's life by the run's economic model."
                  + ("" if name == "price.solvedPrice" else " The run states the same number as its solved price."), ops=ops, params=params, ends=_CASH,
                  basis=[*_cost_basis(read), ("Per", f"kg of the {read.streams[product].id} stream" if product else "not stated"),
                         ("Economic model", str((read.art.output.get("price") or {}).get("teaClass") or "not stated"))])
        package = number((read.art.output.get("price") or {}).get("packagePrice"))
        if package is not None and v is not None:
            d.words += (f" The {read.streams[product].id} stream's own price in the file, {said(package, unit)}, is the package's own quantity, set by the package." if product and not _near(package, v) else
                        " It equals the price the package holds for the product, whose rate of return the package solved at that price." if product and has("price.NPV") and val("price.NPV") == 0 else "")
        return d
    if name == "price.IRR":
        if "tea.IRR" in read.params:
            return _given(read, "tea.IRR", f"run:{name}", "The rate of return the plant must earn", "biorefinery internal rate of return techno-economic analysis")
    elif name == "price.installed_equipment_cost":
        parts = [(x, read.values[f"unit:{x}:cost.installed"]) for x in read.units if f"unit:{x}:cost.installed" in read.values]
        if parts:
            total = math.fsum(float(p.value) for _, p in parts)  # type: ignore[arg-type]
            ops = _largest([_op(read, p.ref, "the unit's installed cost") for _, p in parts], "units")
            got = (f"The installed cost of the plant's equipment: the {len(parts)} units the file prices, added up.",
                   Relation("C = Σ installed cost over the units", _sum_text([("+", float(p.value)) for _, p in parts], unit), total, unit, off(total, v), ops),  # type: ignore[arg-type]
                   {p.ref for _, p in parts}, None)
        lang, bought = read.params.get("tea.lang_factor"), [read.values[r] for x in read.units if (r := f"unit:{x}:cost.purchase") in read.values]
        if got is not None and not got[1].closes and lang and bought and number(lang[1].value):
            f, paid = float(lang[1].value), math.fsum(float(p.value) for p in bought)  # type: ignore[arg-type]
            got = (f"The installed cost as this economic model reckons it: what the {len(bought)} units cost to buy, times one factor for the whole plant.",
                   Relation("C = f × Σ purchase cost over the units", f"{fmt(f)} × {fmt(paid)} {unit}", f * paid, unit, off(f * paid, v),
                            [_param_op(read, "tea.lang_factor"), *_largest([_op(read, p.ref, "the unit's purchase cost") for p in bought], "units")]),
                   {p.ref for p in bought}, "The file prices each unit's installation as well; this model leaves those figures out.")
    elif name == "price.TCI" and has("price.FCI") and "tea.WC_over_FCI" in read.params:
        w = number(read.params["tea.WC_over_FCI"][1].value) or 0.0
        got = ("The whole investment: the fixed capital and the working capital beside it.",
               Relation("TCI = FCI × (1 + working capital share)", f"{said(val('price.FCI'), unit)} × (1 + {fmt(w)})", val("price.FCI") * (1 + w), unit,
                        off(val("price.FCI") * (1 + w), v), [_op(read, "run:price.FCI", "the run"), _param_op(read, "tea.WC_over_FCI")]), set(),
               "The fixed capital adds factors of the economic model to the installed cost, which the record does not list.")
    elif name == "price.FCI" and has("price.installed_equipment_cost"):
        plain.ops = [_op(read, "run:price.installed_equipment_cost", f"the equipment it is built on; the fixed capital is {fmt(v / val('price.installed_equipment_cost'))} times it")]
        plain.ends = "The factors the economic model adds to the installed cost are not all in the record, so the step between the two cannot be worked again."
        lang = read.params.get("tea.lang_factor")
        if lang and number(lang[1].value) and _near(number(lang[1].value) * val("price.installed_equipment_cost"), v, CLOSES):  # type: ignore[operator]
            f = float(lang[1].value)  # type: ignore[arg-type]
            got = ("The fixed capital: the equipment's cost times the economic model's factor.", Relation("FCI = C × f", f"{fmt(val('price.installed_equipment_cost'))} × {fmt(f)} {unit}",
                   val("price.installed_equipment_cost") * f, unit, off(val("price.installed_equipment_cost") * f, v), [*plain.ops, _param_op(read, "tea.lang_factor")]), set(), None)
        elif _near(val("price.installed_equipment_cost"), v):
            got = ("The fixed capital, which this economic model takes as the installed equipment cost.", Relation("FCI = C(installed)", said(val("price.installed_equipment_cost"), unit),
                   val("price.installed_equipment_cost"), unit, off(val("price.installed_equipment_cost"), v), plain.ops), set(), None)
    elif name == "price.VOC" and has("price.material_cost") and has("price.utility_cost"):
        total = val("price.material_cost") + val("price.utility_cost")
        got = ("What the plant spends in proportion to what it makes: its materials and its utilities.",
               Relation("VOC = materials + utilities", f"{fmt(val('price.material_cost'))} + ({fmt(val('price.utility_cost'))}) {unit}", total, unit, off(total, v),
                        [_op(read, "run:price.material_cost", "the run"), _op(read, "run:price.utility_cost", "the run")]), set(), None)
    elif name in ("price.material_cost", "price.sales"):
        role = [k for k, s in read.streams.items() if (s.source is None) == (name == "price.material_cost") and (s.sink is None) == (name == "price.sales")]
        rel = _yearly(read, role, v, "C = Σ price × ṁ × hours", "a feed bought" if name == "price.material_cost" else "a product sold")
        if rel is not None:
            deps = {f"stream:{k}:{f}" for k in role for f in ("price", "massFlow") if read.streams[k].get("price", "USD/kg") and read.streams[k].get("massFlow", "kg/hr")}
            got = ("What the plant pays for its feeds in a year." if name == "price.material_cost" else "What the plant earns in a year at the prices the file states for its products.", rel, deps,
                   None if name == "price.material_cost" else "It uses the package's own product price, and the solved price is a separate output.")
    elif name == "price.utility_cost":
        hours, price = _hours(read), read.params.get("utility.electricity_price")
        used = math.fsum(float(x.value) for r, x in read.values.items() if r.startswith("unit:") and ":utility." in r and r.split(":utility.", 1)[1] in read.power_agents)  # type: ignore[arg-type]
        made = math.fsum(float(x.value) for r, x in read.values.items() if ":utility." in r and r.endswith(" (produced)") and r.split(":utility.", 1)[1].removesuffix(" (produced)") in read.power_agents)  # type: ignore[arg-type]
        if hours and price and number(price[1].value) is not None:
            p = float(price[1].value)  # type: ignore[arg-type]
            net = (used - made) * p * hours[0]
            rel = Relation("C = (electricity used − electricity made) × price × hours", f"({fmt(used)} − {fmt(made)}) kW × {fmt(p)} USD/kWh × {fmt(hours[0])} hr/yr", net, unit, off(net, v),
                           [Op("Electricity used on the site", used, "kW", None, "the sum over the units"), Op("Electricity made on the site", made, "kW", None, "the sum over the units"),
                            _param_op(read, "utility.electricity_price"), hours[1]])
            if rel.closes:
                got = ("What the plant pays for utilities in a year: the electricity it buys, less what it sells.", rel, set(), None)
            else:
                plain.others = [rel]
                plain.ops = rel.ops
                plain.params = {"utility.electricity_price", "tea.operating_days"}
                plain.words = "What the plant pays for utilities in a year, negative when it earns more from electricity than it spends."
                plain.ends = (f"Net electricity accounts for {said(net, unit)}. The record does not say what the remaining {said(v - net, unit)} is, so the total cannot be worked again from it.")
    elif name in ("price.feedstockKgPerH", "outputs.ethanolKgPerH", "price.packagePrice"):
        field_name = "price" if name == "price.packagePrice" else "massFlow"
        k = feed if name == "price.feedstockKgPerH" else product
        x = read.values.get(f"stream:{k}:{field_name}") if k else None
        if x is not None and number(x.value) is not None:
            what = {"price.feedstockKgPerH": "The feedstock the plant takes", "outputs.ethanolKgPerH": "The product the plant makes: the whole stream, with the water and denaturant in it",
                    "price.packagePrice": "The price the package holds for the product. The solved price is a separate output"}[name]
            sym = "price" if field_name == "price" else "ṁ"
            got = (f"{what}.", Relation(f"{sym} = {sym}({read.streams[k].id})", said(x.value, unit), float(x.value), unit, off(float(x.value), v), [_op(read, x.ref, "the file's stream")]), set(), None)  # type: ignore[index,arg-type]
    elif name == "outputs.dryFeedKgPerH" and feed and "Water" in read.streams[feed].fractions and read.streams[feed].basis == "mass":
        s = read.streams[feed]
        m, w = s.q["massFlow"][0], s.fractions["Water"]
        got = ("The feedstock with its water taken off.", Relation("ṁ(dry) = ṁ × (1 − w(water))", f"{said(m, unit)} × (1 − {fmt(w)})", m * (1 - w), unit, off(m * (1 - w), v),
               [_op(read, f"stream:{feed}:massFlow", "the feedstock"), Op("Water, share of the feedstock's mass", w, "", f"stream:{feed}:component.Water", "the stream's composition", f"stream:{feed}")]), set(), None)
    elif name == "outputs.ethanolKgPerKgDryFeed" and has("outputs.ethanolKgPerH") and has("outputs.dryFeedKgPerH") and val("outputs.dryFeedKgPerH"):
        a, b = val("outputs.ethanolKgPerH"), val("outputs.dryFeedKgPerH")
        got = ("The product made from each kilogram of dry feedstock. The product is the whole stream, with the water and denaturant in it.",
               Relation("Y = ṁ(product) / ṁ(dry feedstock)", f"{said(a, 'kg/hr')} / {said(b, 'kg/hr')}", a / b, unit, off(a / b, v),
                        [_op(read, "run:outputs.ethanolKgPerH", "the run"), _op(read, "run:outputs.dryFeedKgPerH", "the run")]), set(), None)
    elif name == "outputs.mespUsdPerGal" and has("outputs.mespUsdPerKg") and has("outputs.ethanolDensityKgPerGal"):
        a, b = val("outputs.mespUsdPerKg"), val("outputs.ethanolDensityKgPerGal")
        kg = "run:price.solvedPrice" if has("price.solvedPrice") and val("price.solvedPrice") == a else "run:outputs.mespUsdPerKg"
        got = ("The least selling price for a gallon.", Relation("price(gal) = price(kg) × ρ", f"{said(a, 'USD/kg')} × {said(b, 'kg/gal')}", a * b, unit, off(a * b, v),
               [_op(read, kg, "the run"), _op(read, "run:outputs.ethanolDensityKgPerGal", "the density the package holds")]), set(), None)
    if got is None or not got[1].closes:
        if got is not None:
            plain.others = [got[1]]
            plain.ends = f"The relation that would give it is off by {share(got[1].residual)}, and the record does not say why."
        return plain
    words, rel, deps, ends = got
    params = {k for k in ("tea.operating_days", "tea.WC_over_FCI", "tea.lang_factor", "utility.electricity_price") if k in read.params and any(o.label == read.params[k][0].label for o in rel.ops)}
    return Draft("derived", words, rel, deps=deps, ends=ends, params=params)


# ── one trace ───────────────────────────────────────────────────────────


def draft(read: Read, ref: str) -> Draft:
    held = read.traces.get(ref)
    if held is not None:
        return held
    at = find(read, ref)
    kind = ref.partition(":")[0]
    if kind == "unit" and at.target != ref:
        u = read.units[at.target[len("unit:"):]]  # type: ignore[index]
        group, _, key = ref[len(at.target) + 1:].partition(".")  # type: ignore[arg-type]
        by: dict[str, Callable[[], Draft]] = {
            "input": lambda: _input(read, u, key), "result": lambda: _result(read, u, key), "utility": lambda: _utility(read, u, key),
            "cost": lambda: _cost(read, u, key), "derived": lambda: _duty(read, u)}
        out = by[group]()
    elif kind == "stream" and at.target != ref:
        out = _stream(read, at.target[len("stream:"):], ref[len(at.target) + 1:])  # type: ignore[index,arg-type]
    elif kind == "run":
        out = _run_output(read, ref[len("run:"):])
    elif kind == "loop" and ref in read.values:
        from .sheet_loops import loop_draft

        out = loop_draft(read, ref)
    else:
        from .sheet import RefRefused

        raise RefRefused(f"{at.label} is a {'unit' if kind == 'unit' else kind}: a trace starts from one of its values")
    if out.relation is not None and not out.relation.closes:
        out.others.insert(0, out.relation)
        out.ends = out.ends or f"The relation that would give it is off by {share(out.relation.residual)}."
        out.relation, out.standing = None, "recorded"
    read.traces[ref] = out
    return out


def rests_on(read: Read, ref: str) -> set[str]:
    """The refs a value's trace names, itself left out."""
    d = draft(read, ref)
    ops = [*(d.relation.ops if d.relation else []), *d.ops]
    return ({o.ref for o in ops if o.ref} | d.deps) - {ref}


def follows(read: Read, ref: str, parent: str | None) -> bool:
    """Whether what stands behind a value is looked through, met from `parent`. What a facility supplies rests on every
    unit that draws on it, and stops the way, except where the facility gives that heat on and `parent` is what it gives."""
    if draft(read, ref).follow:
        return True
    node, _, agent = ref.partition(":utility.")
    onto = (parent or "").removeprefix(f"{node}:utility.")
    return bool(agent) and onto != (parent or "") and hands_on(read.units[node[len("unit:"):]], onto) == agent


def inputs_of(read: Read, ref: str) -> set[str]:
    """The run parameters a value rests on by steps that close: its own, and
    those behind its operands. A stream's balance is not followed: it joins a
    flow to its neighbours and says nothing of what set it."""
    out: set[str] = set()
    seen: set[str] = set()
    todo: list[tuple[str, str | None]] = [(ref, None)]
    while todo:
        at, parent = todo.pop()
        if at in seen:
            continue
        seen.add(at)
        d = draft(read, at)
        out |= {k for k in d.params if read.settable(k)}
        held = read.values.get(at)
        if held is not None and held.settable:
            out.add(held.settable)
        if follows(read, at, parent):
            todo += [(r, at) for r in rests_on(read, at)]
    return out


def _uses(read: Read) -> dict[str, list[str]]:
    with read.lock:
        if read.used_by is None:
            out: dict[str, list[str]] = {}
            for ref in read.values:
                for on in rests_on(read, ref):
                    out.setdefault(on, []).append(ref)
            read.used_by = out
        return read.used_by


def _settables(read: Read, ref: str, target: str | None) -> list[TraceSettable]:
    if not read.params:
        return []
    direct = inputs_of(read, ref)
    near: list[str] = []
    if target and target.startswith("unit:"):
        uid = target[len("unit:"):]
        near = [k for k in read.params if k.startswith((f"unit.{uid}.", f"rxn.{uid}."))]
    elif target and target.startswith("stream:"):
        key = target[len("stream:"):]
        near = [k for k in read.params if k.startswith(f"stream.{read.streams[key].id}.") or (key == read.feedstock and k.startswith("feed."))]
    own = read.values[ref].settable if ref in read.values else None
    ordered = sorted((k for k in read.params if k in direct), key=lambda k: k != own) + [k for k in near if k not in direct and read.settable(k)]
    return [TraceSettable(key=k, label=read.params[k][0].label, value=read.params[k][1].value, unit=read.params[k][0].unit,
                          ref=_param_ref(read, k), relation="input" if k in direct else "same-unit") for k in ordered[:MAX_SETTABLE]]


def _agrees(r: Relation) -> str:
    """How a second way to a value stands to it."""
    if r.zero and not r.closes:
        return f"That is {share(r.residual)} of the flows it adds up, too coarse to confirm a zero."
    return ("It gives 0 as well." if r.zero else f"It agrees to {share(r.residual)}.") if r.closes else f"It does not close: it is off by {share(r.residual)}."


def traced(read: Read, ref: str) -> ValueTrace:
    """A value's trace, whole."""
    at = find(read, ref)
    with read.lock:
        d = draft(read, ref)
    n = 0
    contributors: list[TraceContributor] = []
    seen: set[str] = set()
    ops = [(o, "") for o in (d.relation.ops if d.relation else [])] + [(o, "") for o in d.ops]
    ops += [(o, f"{'a second check' if r.closes else 'a check that does not close'}: ") for r in d.others for o in r.ops]
    for o, prefix in ops:
        mark = o.ref or f"{o.label}|{o.target}"
        if mark in seen or o.ref == ref:
            continue
        seen.add(mark)
        numbered = None
        if o.target and not o.target.startswith("loop:"):  # a loop is lit whole, and has no one place for a number
            n += 1
            numbered = n
        origin = o.origin
        if origin is None and o.ref and (held := read.values.get(o.ref)) is not None and held.settable:
            origin = _param_origin(read, held.settable)
        contributors.append(TraceContributor(n=numbered, label=o.label, value=o.value, unit=o.unit, ref=o.ref, target=o.target,
                                             origin=origin, source=prefix + o.source))
    equation = None
    if d.relation is not None:
        r = d.relation
        check = (r.check if r.check.startswith(OWN) else
                 ("It gives 0 as well." if r.result == 0 else f"What it leaves is {share(r.residual)} of the flows it adds up, so it gives 0 as well.") if r.zero else
                 f"It differs from the recorded value by {share(r.residual)}." + (f" {r.check}" if r.check else ""))
        equation = TraceEquation(text=r.text, substituted=r.put_in, result=r.result, resultUnit=r.unit, residual=r.residual, check=check)
    facts = []
    if read.run is not None:
        facts.append(SheetFact(label="Run", value=read.run.plant + (f", {read.run.configuration}" if read.run.configuration else "") + f" ({read.run.id})"))
    else:
        facts.append(SheetFact(label="File", value=read.record.title))
    if read.record.simulator:
        facts.append(SheetFact(label="Written by", value=read.record.simulator))
    if at.unit and at.unit.endswith(("/hr", "/h")) and not any(k == "Time" for k, _ in d.basis):
        facts.append(SheetFact(label="Time", value="per hour, at steady state"))
    if at.unit.endswith("/yr") and "tea.operating_days" in read.params:
        facts.append(SheetFact(label="Year", value=f"{fmt(read.params['tea.operating_days'][1].value)} operating days"))
    elif at.unit.startswith(("USD", "$")) and not d.basis:
        d_basis = _cost_basis(read)
        facts += [SheetFact(label=a, value=b) for a, b in d_basis]
    facts += [SheetFact(label=a, value=b) for a, b in d.basis]
    doi = _dict(read.doc.get("metadata")).get("source_doi")
    if isinstance(doi, str) and doi:
        facts.append(SheetFact(label="Source the file names for the plant", value=doi))
    alternates = [TraceAlternate(text=r.text, substituted=r.put_in, result=r.result, resultUnit=r.unit, residual=r.residual, words=(r.check + " " if r.check else "") + _agrees(r))
                  for r in d.others]
    from .sheet_loops import share_of

    uses = _uses(read).get(ref, [])
    return ValueTrace(ref=ref, label=at.label, value=at.value, unit=at.unit, target=at.target, standing=d.standing, words=d.words,  # type: ignore[arg-type]
                      equation=equation, contributors=contributors, alternates=alternates, basis=facts, ends=d.ends, gap=d.gap,
                      usedBy=[TraceUse(ref=r, label=find(read, r).label) for r in uses[:MAX_USES]],
                      settable=_settables(read, ref, at.target), share=share_of(read, ref))
