"""How two things on the sheet relate (docs/api/sff.md, The probe): along the streams, in a
loop, on parallel branches, through a utility or an input both depend on, or by nothing
the record shows. The streams the file lists are the only pipes read; a utility is a
duty written on a unit, and what the record leaves out is said in `limits`. Two units on
one heating or cooling loop have it named in `loop`, whatever else joins them, and so do
two whose heat meets there because a supplier hands its own loop's heat on. Two equal
numbers are never a relation.
"""
from __future__ import annotations

import re
from collections import deque

from ..models import (ProbeBranch, ProbeEnd, ProbeFollowUp, ProbeLoop, ProbePath, ProbeQuantity, ProbeResult, ProbeShared)
from .sheet import Read, Resolved, find, humanised, number
from .sheet_loops import PIPES, Loop, common_loop, handed_words, loops_reached, role_of
from .sheet_trace import follows, inputs_of, rests_on, said, _param_ref

MAX_PATHS = 4
MAX_NAMED = 6
MAX_SHARED = 12


class _Graph:
    """Units and streams as one directed graph: a stream is between the unit it leaves and
    the unit it enters."""

    def __init__(self, read: Read) -> None:
        self.next: dict[str, list[str]] = {f"unit:{u}": [f"stream:{k}" for k in x.outs] for u, x in read.units.items()}
        self.back: dict[str, list[str]] = {f"unit:{u}": [f"stream:{k}" for k in x.ins] for u, x in read.units.items()}
        for k, s in read.streams.items():
            self.next[f"stream:{k}"] = [f"unit:{s.sink}"] if s.sink in read.units else []
            self.back[f"stream:{k}"] = [f"unit:{s.source}"] if s.source in read.units else []

    def reach(self, start: set[str], step: dict[str, list[str]]) -> dict[str, int]:
        seen = dict.fromkeys(start, 0)
        todo = deque(start)
        while todo:
            at = todo.popleft()
            for n in step[at]:
                if n not in seen:
                    seen[n] = seen[at] + 1
                    todo.append(n)
        return seen

    def shortest(self, start: list[str], goal: set[str], without: set[str], cut: set[tuple[str, str]]) -> list[str] | None:
        came: dict[str, str | None] = {s: None for s in start if s not in without}
        todo = deque(came)
        while todo:
            at = todo.popleft()
            for n in self.next[at]:
                if n in came or n in without or (at, n) in cut:
                    continue
                came[n] = at
                if n in goal:
                    out = [n]
                    while came[out[-1]] is not None:
                        out.append(came[out[-1]])  # type: ignore[arg-type]
                    return out[::-1]
                todo.append(n)
        return None

    def ways(self, start: set[str], goal: set[str], limit: int) -> list[list[str]]:
        """Up to `limit` ways that repeat nothing, shortest first (Yen's method)."""
        first = self.shortest(sorted(start), goal, set(), set())
        if first is None:
            return []
        found, waiting = [first], []
        while len(found) < limit:
            last = found[-1]
            for i in range(len(last) - 1):
                root = last[: i + 1]
                cut = {(p[i], p[i + 1]) for p in found if p[: i + 1] == root and len(p) > i + 1}
                spur = self.shortest([root[-1]], goal, set(root[:-1]) | (start - {root[-1]}), cut)
                if spur is not None and (way := root[:-1] + spur) not in found and way not in waiting:
                    waiting.append(way)
            if not waiting:
                break
            waiting.sort(key=len)
            found.append(waiting.pop(0))
        return found


def _name(read: Read, node: str) -> str:
    kind, _, key = node.partition(":")
    return (read.streams[key].id or key) if kind == "stream" else key


def _listed(names: list[str]) -> str:
    if len(names) > MAX_NAMED:
        return f"{', '.join(names[:MAX_NAMED])} and {len(names) - MAX_NAMED} more"
    return names[0] if len(names) == 1 else f"{', '.join(names[:-1])} and {names[-1]}"


def _path(read: Read, way: list[str], direction: str) -> ProbePath:
    units = [n[5:] for n in way if n.startswith("unit:")]
    streams = [n[7:] for n in way if n.startswith("stream:")]
    between = [_name(read, n) for n in way[1:-1] if n.startswith("unit:")]
    ends = f"From {_name(read, way[0])} to {_name(read, way[-1])}"
    if between:
        words = f"{ends} through {_listed(between)}."
    elif len(way) == 3:
        words = f"{ends} by {_name(read, way[1])}." if way[1].startswith("stream:") else f"{ends} through {_name(read, way[1])}."
    else:
        words = f"{ends}, directly."
    return ProbePath(direction=direction, unitIds=units, streamKeys=streams, words=words)  # type: ignore[arg-type]


def _nodes(read: Read, at: Resolved) -> set[str]:
    if at.target is None:
        return set()
    if at.target.startswith("area:"):
        area = next(a for a in read.sheet.areas if a.id == at.target[5:])  # type: ignore[index]
        return {f"unit:{u}" for u in area.unitIds}
    if at.target.startswith("loop:"):
        return {f"unit:{u}" for u in read.loops[at.target[5:]].members}
    return {at.target}


def _units_of(read: Read, nodes: set[str]) -> set[str]:
    """The ids of the units among these, and of both ends of a stream."""
    out: set[str] = set()
    for n in nodes:
        kind, _, key = n.partition(":")
        out |= {u for u in (read.streams[key].source, read.streams[key].sink) if u} if kind == "stream" else {key}
    return out


def _is_value(at: Resolved) -> bool:
    return at.ref != at.target


def _behind(read: Read, ref: str) -> set[str]:
    """Every value a value's trace leads to by steps that close."""
    seen: set[str] = set()
    todo: list[tuple[str, str | None]] = [(ref, None)]
    while todo:
        at, parent = todo.pop()
        if at == ref or follows(read, at, parent):
            for r in rests_on(read, at):
                if r not in seen:
                    seen.add(r)
                    todo.append((r, at))
    return seen - {ref}


def _utility(read: Read, agent: str, words: str) -> ProbeShared:
    """One heating or cooling agent both ends use, under the ref of what its supplier gives."""
    held = next((v for u, x in read.units.items() if agent in x.supplies and (v := read.values.get(f"unit:{u}:utility.{agent}"))), None)
    return ProbeShared(label=humanised(agent), value=held.value if held else None, unit=held.unit if held else "", ref=held.ref if held else None,
                       kind="utility", words=words)


def _shared_utilities(read: Read, a: str, b: str) -> list[ProbeShared]:
    """The utilities two units both touch, heat first, then electricity."""
    ua, ub = read.units[a], read.units[b]
    out = []
    for agent in ua.heat:
        if not ua.heat[agent] or not ub.heat.get(agent):
            continue
        name = humanised(agent).lower()
        makers = [u for u, x in read.units.items() if agent in x.supplies]
        parts = []
        for u in (ua, ub):
            q = said(abs(u.heat[agent]), "kJ/hr")
            parts.append(f"{u.id} supplies {q} of it" if agent in u.supplies else f"heat integration in {u.id} saves {q} of it" if agent in u.saves else
                         f"{u.id} takes {q} of heat from it" if u.heat[agent] > 0 else f"{u.id} gives {q} of heat to it")
        if makers and a not in makers and b not in makers:
            parts.append(f"{_listed(makers)} suppl{'ies' if len(makers) == 1 else 'y'} it")
        said_so = re.sub("^heat", "Heat", "; ".join(parts))
        out.append(_utility(read, agent, f"{said_so}. The file writes {name} as a duty on each unit and draws no pipe for it."))
    for agent in read.power_agents:
        refs = [next((r for r in (f"unit:{u}:utility.{agent}", f"unit:{u}:utility.{agent} (produced)")
                      if r in read.values and number(read.values[r].value)), None) for u in (a, b)]
        if None in refs:
            continue
        users = sum(1 for u in read.units.values() if u.power)
        out.append(ProbeShared(label="Electricity", value=None, unit="", ref=None, kind="utility",
                               words=f"Both are on the site's electricity, with {users} of the plant's {len(read.units)} units drawing from it. "
                                     "The file writes it as a power on each unit."))
    return out


def _shared_inputs(read: Read, a: Resolved, b: Resolved) -> list[ProbeShared]:
    """What the traces of two values both depend on: run parameters, and values of the
    record that enter both, as the traces name them."""
    if not (_is_value(a) and _is_value(b)):
        return []
    out = []
    both = inputs_of(read, a.ref) & inputs_of(read, b.ref)
    refs = set()
    for key in (k for k in read.params if k in both):
        spec, v = read.params[key]
        ref = _param_ref(read, key)
        refs.add(ref)
        out.append(ProbeShared(label=spec.label, value=v.value, unit=spec.unit, ref=ref, kind="input",
                               words="One parameter of the run, which the traces of both lead back to."))
    of_a, of_b = _behind(read, a.ref), _behind(read, b.ref)
    if b.ref in of_a or a.ref in of_b:
        return out[:MAX_SHARED]  # one rests on the other, which `_entering` says; what lies under both is that one's own
    for ref in sorted((of_a & of_b) - refs):
        at = find(read, ref)
        out.append(ProbeShared(label=at.label, value=at.value, unit=at.unit, ref=ref, kind="input", words="One value of the record, which the traces of both name."))
    return out[:MAX_SHARED]


def _entering(read: Read, value: Resolved, other: Resolved) -> str:
    """Whether what is based on `other` enters `value`'s trace."""
    if not _is_value(value):
        return ""
    behind = _behind(read, value.ref)
    if _is_value(other):
        return f" The trace of {value.label} rests on {other.label}." if other.ref in behind else ""
    on = [r for r in behind if find(read, r).target == other.target]
    return f" {len(on)} value{'s' if len(on) != 1 else ''} on {other.label} enter{'s' if len(on) == 1 else ''} the trace of {value.label}." if on else ""


def _quantity(read: Read, ref: str, label: str) -> ProbeQuantity | None:
    v = read.values.get(ref)
    return ProbeQuantity(label=label, value=number(v.value), unit=v.unit, ref=ref) if v is not None and number(v.value) is not None else None


def _branches(read: Read, graph: _Graph, ends: list[tuple[Resolved, set[str]]], split: str | None, join: str | None) -> tuple[list[ProbeBranch], str | None]:
    out, rows = [], []
    for at, nodes in ends:
        before = graph.shortest([split], nodes, set(), set()) if split else None
        after = graph.shortest(sorted(nodes), {join}, set(), set()) if join else None
        keys = [n[7:] for n in (*(before or []), *(after or [])) if n.startswith("stream:")]
        keys = list(dict.fromkeys(keys))
        row: dict[str, ProbeQuantity | None] = {}
        if before and keys:
            row["split"] = _quantity(read, f"stream:{next(n for n in before if n.startswith('stream:'))[7:]}:massFlow", f"Mass flow leaving {_name(read, split)}")  # type: ignore[arg-type]
        if after:
            row["join"] = _quantity(read, f"stream:{[n for n in after if n.startswith('stream:')][-1][7:]}:massFlow", f"Mass flow entering {_name(read, join)}")  # type: ignore[arg-type]
        if at.target and at.target.startswith("unit:"):
            row["duty"] = _quantity(read, f"{at.target}:derived.duty", "Heat duty of the unit")
            row["cost"] = _quantity(read, f"{at.target}:cost.installed", "Installed cost of the unit")
        rows.append(row)
        out.append(ProbeBranch(ref=at.target or at.ref, label=_name(read, at.target) if at.target else at.label, streamKeys=keys))
    common = [k for k in ("split", "join", "duty", "cost") if all(r.get(k) is not None for r in rows)]
    common = [k for k in common if rows[0][k].unit == rows[1][k].unit]  # type: ignore[union-attr]
    for branch, row in zip(out, rows):
        branch.quantities = [row[k] for k in common]  # type: ignore[misc]
    if not common:
        return out, "The record states no quantity in one unit for both branches, so they are not set side by side."
    same = rows[0].get("split") and rows[1].get("split") and rows[0]["split"].ref == rows[1]["split"].ref  # type: ignore[union-attr]
    if same:
        return out, "Both branches leave in one stream, so the flow leaving is the same for both."
    return out, "Both are stated for the same run, per hour of steady operation; the streams' compositions differ." if any(k in common for k in ("split", "join")) else "Both are stated for the same run."


def _limits(read: Read) -> list[str]:
    streams = read.sheet.streams
    lost = [s.id or s.key for s in streams if s.role == "unresolved"]
    alone = [u.id for u in read.sheet.units if not u.connected and not read.units[u.id].twins]
    out = [f"The search follows the {len(streams)} streams the file lists between {len(read.units)} units."]
    if lost:
        out.append(f"{len(lost)} stream{'s' if len(lost) != 1 else ''} ({_listed(lost)}) name{'s' if len(lost) == 1 else ''} a unit the file does not list, so what lies beyond is unknown.")
    if alone:
        out.append(f"{_listed(alone)} touch{'es' if len(alone) == 1 else ''} no stream in the file.")
    for name in sorted({x.raw["id"] for x in read.units.values() if x.twins}):
        out.append(f"The file gives the id {name} to more than one unit, and its streams do not say which of them they touch.")
    makers = sorted({u for u, x in read.units.items() if x.supplies})
    if makers:
        out.append(f"Heating and cooling utilities are written as duties on units, with no pipes: what ties {_listed(makers)} to the units they serve is not drawn.")
    out.append(f"Up to {MAX_PATHS} ways are shown, shortest first by the number of streams.")
    return out


def _open_ended(read: Read) -> set[str]:
    """The units with a stream whose other end is a unit the file does not list."""
    return {f"unit:{u}" for s in read.streams.values() for u in (s.source, s.sink)
            if (s.source and s.source not in read.units) or (s.sink and s.sink not in read.units) if u in read.units}


def _loop_of(read: Read, at: Resolved) -> Loop | None:
    return read.loops[at.target[5:]] if at.target and at.target.startswith("loop:") else None


def _beside_loop(read: Read, graph: _Graph, loop: Loop, other: Resolved, nodes: set[str]) -> dict:
    """How a loop relates to something else on the sheet: a unit that is based on it,
    another loop, or something the streams tie to one of its units."""
    label = loop.shown.label  # type: ignore[union-attr]
    said_so = label[:1].lower() + label[1:]
    second = _loop_of(read, other)
    if second is not None:
        both = sorted(loop.members & second.members)
        if not both:
            return {"relation": "none", "title": "No unit stands on both loops", "noPath": "disconnected",
                    "words": f"The file writes no unit that uses or supplies both {loop.name} and {second.name}."}
        one = both[0]
        return {"relation": "shared", "title": f"{_listed(both)} stand{'s' if len(both) == 1 else ''} on both loops",
                "words": f"{role_of(loop, one)}. {role_of(second, one)}." + (f" {len(both)} units stand on both." if len(both) > 1 else "") + f" {PIPES}"}
    units = {n[5:] for n in nodes if n.startswith("unit:")}
    on = sorted(units & loop.members)
    savers = {u.id for u, _ in loop.saving}
    if len(units) == 1 and len(nodes) == 1 and on:
        verb = "supplies" if any(u.id == on[0] for u in loop.makers) else "takes load off" if on[0] in savers else "draws on"
        shown = loop.shown
        return {"relation": "shared", "title": f"{on[0]} {verb} the {said_so}", "words": f"{role_of(loop, on[0])}. {PIPES}",
                "shared": [_utility(read, loop.agent, f"{role_of(loop, on[0])}. {PIPES}")],
                "loop": ProbeLoop(id=shown.id, label=shown.label, words=f"{shown.supplierWords} {shown.words}")}  # type: ignore[union-attr]
    if on:
        return {"relation": "shared", "title": f"{_listed(on)} in {_short(read, other)} stand{'s' if len(on) == 1 else ''} on the {said_so}",
                "words": f"{'. '.join(role_of(loop, u) for u in on)}. {PIPES}"}
    if len(units) == 1 and len(nodes) == 1 and (steps := loops_reached(read, one := next(iter(units))).get(loop.agent)):
        shown, words = loop.shown, f"{handed_words(one, steps)} {PIPES}"
        return {"relation": "shared", "title": f"{one}'s heat reaches the {said_so} through {_listed([maker.id for _, maker, _ in steps])}", "words": words,
                "loop": ProbeLoop(id=shown.id, label=shown.label, words=f"{shown.supplierWords} {shown.words}")}  # type: ignore[union-attr]
    members, name = {f"unit:{u}" for u in loop.members}, _short(read, other)
    ways = [(w, d) for w, d in ((graph.shortest(sorted(members), nodes, set(), set()), "out"), (graph.shortest(sorted(nodes), members, set(), set()), "in")) if w]
    first_words = f"The file writes no {loop.name} on {name}." if units else f"{name} is a stream of the plant's material."
    if not ways:
        lost = any(_open_ended(read) & (group | set(graph.reach(group, graph.next)) | set(graph.reach(group, graph.back))) for group in (nodes, members))
        more = " A stream near one of them names a unit the file does not list, so a tie beyond it is open." if lost else ""
        return {"relation": "none", "title": f"No tie between {name} and the {said_so}", "words": f"{first_words} No stream joins it to a unit on the loop.{more}",
                "noPath": "missing-data" if lost else "disconnected"}
    way, direction = min(ways, key=lambda x: len(x[0]))
    near = _name(read, way[0] if direction == "out" else way[-1])
    path = _path(read, way, "a-to-b")
    return {"relation": "series", "title": f"{name} meets the {said_so} at {near}", "way": (way, direction),
            "words": f"{first_words} The nearest unit on the loop is {near}. {path.words} {role_of(loop, near)}."}


def _short(read: Read, at: Resolved) -> str:
    if at.target is None or at.target.startswith(("area:", "loop:")):
        return at.label
    return _name(read, at.target)


def probed(read: Read, a: str, b: str) -> ProbeResult:
    at_a, at_b = find(read, a), find(read, b)
    graph = _Graph(read)
    na, nb = _nodes(read, at_a), _nodes(read, at_b)

    ta, tb = _short(read, at_a), _short(read, at_b)
    ends = {"a": ProbeEnd(ref=a, label=at_a.label, target=at_a.target), "b": ProbeEnd(ref=b, label=at_b.label, target=at_b.target)}
    with read.lock:
        inputs = _shared_inputs(read, at_a, at_b)
        entering = _entering(read, at_a, at_b) + _entering(read, at_b, at_a)
    units = [n[5:] for t in (na, nb) for n in t if n.startswith("unit:")] if len(na) == len(nb) == 1 else []
    utilities = _shared_utilities(read, *units) if len(units) == 2 and units[0] != units[1] else []
    shared = inputs + utilities
    limits = _limits(read)
    on_loop = common_loop(read, *units) if len(units) == 2 and units[0] != units[1] else None
    follow: list[tuple[str, str]] = []
    if inputs or (_is_value(at_a) and _is_value(at_b)):
        follow.append(("shared-assumption", "Which assumption do they share?"))

    def result(relation: str, title: str, words: str, **more) -> ProbeResult:
        more.setdefault("loop", on_loop)
        return ProbeResult(a=ends["a"], b=ends["b"], relation=relation, title=title, words=words + entering, shared=shared, limits=limits,  # type: ignore[arg-type]
                           followUps=[ProbeFollowUp(id=i, label=w) for i, w in dict(follow).items()], **more)  # type: ignore[arg-type]

    first, second = _loop_of(read, at_a), _loop_of(read, at_b)
    if (first or second) and first is not second and na and nb:
        found = _beside_loop(read, graph, first, at_b, nb) if first else _beside_loop(read, graph, second, at_a, na)  # type: ignore[arg-type]
        relation, title, words, way = found.pop("relation"), found.pop("title"), found.pop("words"), found.pop("way", None)
        shared += found.pop("shared", [])
        if way is not None:
            outward = (way[1] == "out") == bool(first)  # whether the way runs from a to b
            found["paths"] = [_path(read, way[0], "a-to-b" if outward else "b-to-a")]
        return result(relation, title, words, **found)
    if a == b or (na and na & nb):
        if a == b:
            return result("same", f"Both are {at_a.label}", "Both ends name one thing.")
        if na == nb:
            return result("same", f"Both stand on {f'the {ta[:1].lower()}{ta[1:]}' if first else ta}", f"{at_a.label} and {at_b.label} are read from one {at_a.target.partition(':')[0]}.")  # type: ignore[union-attr]
        inner, outer = (ta, tb) if len(na) < len(nb) else (tb, ta)
        return result("same", f"{inner} stands in {outer}", f"{inner} is one of the units drawn in {outer}.")
    if not na or not nb:
        nowhere = [at.label for at, n in ((at_a, na), (at_b, nb)) if not n]
        words = f"{_listed(nowhere)} {'is' if len(nowhere) == 1 else 'are'} an output of the whole run and stand{'s' if len(nowhere) == 1 else ''} on no unit or stream."
        if entering:
            first = _entering(read, at_a, at_b)
            inner, outer = (at_b, at_a) if first else (at_a, at_b)
            return result("shared", f"{inner.label} enters the trace of {outer.label}", words)
        if inputs:
            return result("shared", "They rest on the same inputs", f"{words} The traces of both lead back to {_listed([s.label for s in inputs])}.")
        follow.append(("why-no-path", "Why is there no path?"))
        return result("none", "No relation the record shows", f"{words} Their traces name nothing in common.", noPath="missing-data")

    electric = [s for s in shared if s.kind == "utility" and s.label == "Electricity"]
    ab, ba = graph.ways(na, nb, MAX_PATHS), graph.ways(nb, na, MAX_PATHS)
    if ab or ba:
        shared = [s for s in shared if s not in electric]  # the streams say more than the site's one electricity supply
    held = [_units_of(read, n) for n in (na, nb)]
    loops = [r for r in read.sheet.recycles if all(h & set(r.unitIds) for h in held)]
    if ab and ba and not loops:  # two areas may each feed the other through units no one loop joins
        paths = [_path(read, w, "a-to-b") for w in ab[:2]] + [_path(read, w, "b-to-a") for w in ba[:2]]
        follow.insert(0, ("reverse", f"What runs from {tb} to {ta}?"))
        return result("series", f"Material runs both ways between {ta} and {tb}",
                      f"Streams run from {ta} to {tb} and others from {tb} to {ta}. No one recycle holds a unit of each.", paths=paths)
    if ab and ba:
        paths = [_path(read, w, "a-to-b") for w in ab[:2]] + [_path(read, w, "b-to-a") for w in ba[:2]]
        loop = next((r for r in read.sheet.recycles if all(n.startswith("stream:") or n[5:] in r.unitIds for n in ab[0] + ba[0])), None)
        closing = f" The loop holds {len(loop.unitIds)} units and returns by {_listed(loop.closing)}." if loop and loop.closing else ""
        follow.insert(0, ("reverse", f"What runs from {tb} to {ta}?"))
        return result("recycle", f"{ta} and {tb} stand in one recycle", f"Material runs from {ta} to {tb} and returns from {tb} to {ta}, so each feeds the other.{closing}", paths=paths)
    if ab or ba:
        ways, first, last, direction = (ab, ta, tb, "a-to-b") if ab else (ba, tb, ta, "b-to-a")
        n = sum(x.startswith("stream:") for x in ways[0])
        between = [_name(read, x) for x in ways[0][1:-1] if x.startswith("unit:")]
        through = f" through {_listed(between)}" if between else f" by {_name(read, ways[0][1])}" if len(ways[0]) == 3 else ""
        more = f" {len(ways)} ways are shown, the shortest first." if len(ways) > 1 else ""
        verb = "leaves" if ways[0][-1].startswith("stream:") and len(ways[0]) == 2 else "enters" if ways[0][0].startswith("stream:") and len(ways[0]) == 2 else "comes before"
        title = f"{last} leaves {first}" if verb == "leaves" else f"{first} {verb} {last}"
        words = f"Material runs from {first} to {last}{through}, over {n} stream{'s' if n != 1 else ''}. No stream returns from {last} to {first}.{more}"
        follow.insert(0, ("reverse", f"What runs from {tb} to {ta}?"))
        return result("series", title, words, paths=[_path(read, w, direction) for w in ways])

    ups, downs = [graph.reach(n, graph.back) for n in (na, nb)], [graph.reach(n, graph.next) for n in (na, nb)]

    def nearest(maps: list[dict[str, int]]) -> str | None:
        both = [n for n in maps[0] if n in maps[1] and n.startswith("unit:") and n not in na | nb]
        return min(both, key=lambda n: (maps[0][n] + maps[1][n], n)) if both else None

    split, join = nearest(ups), nearest(downs)
    if split or join:
        shared = [s for s in shared if s not in electric]
        branches, branch_words = _branches(read, graph, [(at_a, na), (at_b, nb)], split, join)
        if split:
            shared.append(ProbeShared(label=_name(read, split), ref=split, kind="supply", words=f"The nearest unit upstream of both {ta} and {tb}."))
        words = f"Neither {ta} nor {tb} feeds the other. "
        words += (f"Their branches part at {_name(read, split)} and meet again at {_name(read, join)}." if split and join else
                  f"Their branches part at {_name(read, split)}, and the streams the file lists do not join them again." if split else
                  f"Their branches meet at {_name(read, join)}, and no unit upstream feeds both.")  # type: ignore[arg-type]
        follow[:0] = ([("compare-branches", "How do the branches compare?")]
                      + ([("rejoin", "Where do they rejoin?")] if split else []) + ([("first-common-supply", "What is the first supply they share?")] if split else []))
        title = (f"{ta} and {tb} stand on parallel branches" if split and join else f"{ta} and {tb} part at {_name(read, split)}" if split else
                 f"{ta} and {tb} meet at {_name(read, join)}")  # type: ignore[arg-type]
        return result("parallel", title, words, split=split, join=join, branches=branches, branchWords=branch_words)

    # nothing joins them along the streams
    lost = _open_ended(read)
    around = [graph.reach(set(n) | set(u) | set(d), graph.next) | graph.reach(set(n) | set(u) | set(d), graph.back) for n, u, d in zip((na, nb), ups, downs)]
    met = {read.units[n[5:]].raw["id"] for x in around for n in x if n.startswith("unit:") and read.units[n[5:]].twins}
    alone = [_name(read, n) for t in (na, nb) for n in t if n.startswith("unit:") and not graph.next[n] and not graph.back[n]
             and not read.units[n[5:]].twins]
    makers = [n[5:] for t in (na, nb) if len(t) == 1 for n in t if n.startswith("unit:") and read.units[n[5:]].supplies]
    heat = [s for s in utilities if s.label != "Electricity"]
    missing = bool(alone or met or makers or any(lost & set(x) for x in around))
    why = ("missing-data" if missing else "disconnected")
    reason = (f"{_listed(alone)} touch{'es' if len(alone) == 1 else ''} no stream in the file" if alone else
              f"the file gives the id {_listed(sorted(met))} to more than one unit, and its streams do not say which of them they touch" if met else
              f"the file draws no pipes for the utilities {_listed(makers)} suppl{'ies' if len(makers) == 1 else 'y'}" if makers else
              "a stream near one of them names a unit the file does not list" if missing else "")
    follow.append(("why-no-path", "Why is there no path?"))
    if heat or inputs:
        what = _listed([s.label.lower() if s.kind == "utility" else s.label for s in (heat or inputs)])
        tied = on_loop.words if heat and on_loop is not None else f"Both are tied to the site's {what}. {heat[0].words}" if heat else f"The traces of both lead back to {what}."
        follow.insert(0, ("shared-assumption", "What do they share?"))
        given = read.loops[on_loop.id] if on_loop is not None and len(heat) == 1 else None
        maker, user = next(((x, y) for x, y in (units, units[::-1]) if x in {m.id for m in given.makers} and y in given.members - given.left_out), (None, None)) if given else (None, None)
        return result("shared", f"{maker} supplies {user} with {what}" if maker else f"{ta} and {tb} share {what}", f"No stream of the file joins {ta} and {tb}. {tied}", noPath=why)
    if on_loop is not None:
        follow.insert(0, ("shared-assumption", "What do they share?"))
        return result("shared", f"The heat of {ta} and {tb} meets in the {on_loop.label[:1].lower()}{on_loop.label[1:]}", f"No stream of the file joins {ta} and {tb}. {on_loop.words}", noPath=why)
    words = f"No stream of the file joins {ta} and {tb}, and none reaches or leaves both. "
    words += f"The record cannot settle whether they are connected: {reason}." if missing else "Every stream near them is resolved, so the file draws them as separate."
    if utilities:
        words += f" {utilities[0].words}"
    return result("none", f"No path between {ta} and {tb}", words, noPath=why)
