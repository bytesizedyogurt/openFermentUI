"""A record looked at wider and closer (docs/api/sff.md, Scales).

    GET /api/flowsheets/{id}/scales?ref=

One ladder of stops for one thing on a sheet, or for the plant when nothing is
named. Outward from the sheet: what crosses the plant's fence, the context
records a person kept, then general references (the atmosphere, Earth, the
Sun). Inward, up to three ways: how a unit is built, down to its material; what
a stream holds, down to a molecule; and what a value is worked out from.

A stop states whose picture it is. A length is the file's, or follows from the
file's numbers, or is a source's the person named, or a standard's; a stop with
none of these has no span and is a schematic. Nothing stands in for a size the
record leaves out: `skipped` says what is missing and why, and a path with no
stop is closed with its reason. Context records and references set the scene
alone, and no run reads one.
"""
from __future__ import annotations

import math
import re
from collections import deque
from importlib import metadata
from typing import Any

from pydantic import ValidationError

from .. import db
from ..db import models as t
from ..db import rows
from ..models import (CalculationData, CalculationEdge, CalculationNode, Constituent, ConstituentData, ContextData, ContextRecord,
                      FenceClosure, FenceData, FenceStream, FenceUtility, MaterialData, ReferenceData, ScaleBody, ScaleCrystal, ScaleFact,
                      ScaleFeature, ScaleFocus, ScaleLadder, ScaleLength, ScalePath, ScalePathKey, ScalePlace, ScaleResolution, ScaleSkip,
                      ScaleSpan, ScaleStop, SheetData, SheetValue, StreamData, StreamOther, StreamPart)
from . import constituent as chemicals
from .scale_references import INDEPENDENT, REFERENCES, Reference, crystal_of
from .scale_sizes import Sizes, sizes_of
from .sheet import Read, Resolved, Stream, find, number, read as read_record, same_unit
from .sheet_loops import less as off_the_duties
from .sheet_probe import _listed
from .sheet_trace import CLOSES, draft, off, said, share as percent, traced

# The share of a stream above which a component is drawn by name; the rest are counted.
FLOOR = 0.01
# How far a calculation is followed, and how many values it may hold.
DEPTH, MOST_VALUES = 4, 40
# BioSTEAM's class for the unit that sends water to the plant's feeds, and how many sets of feeds are tried for one of its outlets.
WATER_CENTRE, MAX_SETS = "ProcessWaterCenter", 200_000
# The kinds of context record from the plant outward: where one whose source states no size takes its place.
_OUTWARD = ("site", "district", "city", "watershed", "weather", "region")
_KIND = {"site": "The plant's site", "district": "The district round the plant", "city": "The city near the plant",
         "watershed": "The watershed the plant draws on", "weather": "Weather kept for the plant", "region": "The region round the plant"}
_QUESTIONS: dict[ScalePathKey, str] = {"site": "Where does the plant stand, and what is round it?", "construction": "What is it built of, and how big is it?",
                                       "contents": "What is in it, down to a molecule?", "calculation": "What is the number worked out from?"}
_LABELS: dict[ScalePathKey, str] = {"site": "Site", "construction": "Construction", "contents": "Contents", "calculation": "Calculation"}


# ── lengths in words ────────────────────────────────────────────────────


def metres(m: float) -> str:
    """A length in the unit a person would say it in."""
    size, unit = next(((size, unit) for size, unit in ((1e3, "km"), (1.0, "m"), (1e-3, "mm"), (1e-6, "µm")) if abs(m) >= size), (1e-9, "nm"))
    return f"{m / size:,.0f} {unit}" if abs(m / size) >= 1000 else f"{m / size:.4g} {unit}"


def _written(x: ScaleLength) -> str:
    """The figure the file writes, and the metres it comes to."""
    first, second = said(x.value, x.unit), metres(x.metres)
    return second if x.unit == "m" or first == second else f"{first}, {second}"


def _low(words: str) -> str:
    """A label inside a sentence: small letters, an acronym left as it is."""
    return " ".join(w if len(w) > 1 and w[1:] != w[1:].lower() else w.lower() for w in words.split(" "))


def _span(x: ScaleLength, what: str) -> ScaleSpan:
    return ScaleSpan(metres=x.metres, words=f"{what}: {_written(x)}." + (f" {x.words}" if x.words else ""), basis="derived" if x.words else "recorded")


def _feature(key: str, label: str, x: ScaleLength) -> ScaleFeature:
    return ScaleFeature(key=key, label=label, metres=x.metres, ref=x.ref, words=_written(x) + "." + (f" {x.words}" if x.words else ""))


# ── one ladder being built ──────────────────────────────────────────────


class _Ladder:
    def __init__(self, held: Read, title: str) -> None:
        self.read, self.title = held, title
        self.stops: list[ScaleStop] = []
        self.skipped: list[ScaleSkip] = []
        run = held.run
        simulator = f", written by {held.record.simulator}" if held.record.simulator else ""
        self.source = f"Run {run.id} of this project{simulator}" if run is not None else f"The flowsheet file {held.record.title}{simulator}"
        self.date = (held.record.createdAt or "")[:10] or None
        self.who = "the run" if run is not None else "the model behind this file"

    def add(self, **said_: Any) -> ScaleStop:
        """A stop of this record, unless it says whose else it is."""
        mine = said_.get("standing", "record") == "record"
        stop = ScaleStop(**{"standing": "record", "source": self.source, "date": self.date, "scope": "This plant, as the record states it" if mine else None, **said_})
        self.stops.append(stop)
        return stop

    def skip(self, path: ScalePathKey, label: str, why: str) -> None:
        self.skipped.append(ScaleSkip(path=path, label=label, why=why))

    def fact(self, label: str, ref: str) -> ScaleFact | None:
        """A sheet value as a fact, when the record states it."""
        v = self.read.values.get(ref)
        return ScaleFact(label=label, value=said(v.value, v.unit), ref=ref) if v is not None and v.value is not None else None


# ── outward: the sheet and its fence ────────────────────────────────────


def _sheet(out: _Ladder) -> None:
    s = out.read.sheet
    out.add(id="sheet", path="site", label=out.title, direction="here", view="sheet",
            facts=[ScaleFact(label="Units", value=str(len(s.units))), ScaleFact(label="Streams", value=str(len(s.streams))),
                   ScaleFact(label="Areas", value=str(len(s.areas)))],
            words="The flowsheet the record holds. It states what joins what. It states no distances, so this view has no length.",
            data=SheetData(units=len(s.units), streams=len(s.streams), areas=len(s.areas)))


def _crossing(s: Stream, words: str | None) -> FenceStream:
    flow = s.q.get("massFlow")
    return FenceStream(ref=f"stream:{s.key}", label=s.id or s.key, unitId=s.source if s.sink is None else s.sink, mass=flow[0] if flow else None,
                       unit=flow[1] if flow else "", words=words if flow else "The file states no mass flow for it.")


def _outlet(read: Read, s: Stream, products: set[str]) -> tuple[bool, str | None]:
    """Whether what leaves is a product: the file lists it as one, or gives it a price above zero."""
    if s.key in products or s.id in products:
        return True, "The file names it a product."
    price = s.q.get("price")
    if price and price[0] > 0:
        return True, f"The file gives it a price, {said(*price)}."
    return False, f"The file gives it a cost to be rid of, {said(*price)}." if price and price[0] < 0 else None


def _summing(feeds: list[tuple[str, float]], total: float) -> list[str] | None:
    """The one set of feeds whose flows add up to `total`, to one part in a thousand million; None where there is none, or
    more than one, or too many feeds to try them all."""
    feeds, near = sorted(feeds, key=lambda f: -f[1]), 1e-9 * total
    left = [math.fsum(q for _, q in feeds[i:]) for i in range(len(feeds) + 1)]
    found: list[list[str]] = []
    todo, tries = [(0, 0.0, [])], 0  # type: ignore[var-annotated]
    while todo and len(found) < 2:
        tries += 1
        if tries > MAX_SETS:
            return None
        i, held, names = todo.pop()
        if abs(held - total) <= near:
            found.append(names)
        elif i < len(feeds) and held < total and held + left[i] >= total - near:
            key, q = feeds[i]
            todo += [(i + 1, held, names), (i + 1, held + q, [*names, key])]
    return found[0] if len(found) == 1 else None


def _water_centre(read: Read) -> dict[str, list[str]]:
    """What BioSTEAM's ProcessWaterCenter sends out, each outlet with the feeds of the plant it supplies. The package
    writes an outlet as the sum of those feeds (facilities/_process_water_center.py) and draws no stream from the one to
    the others, so a file shows the same water leaving the plant and entering it. An outlet stands here when one set of
    the feeds that are water alone adds up to it, and no feed is in two."""
    if not read.biosteam:
        return {}
    water = {k: q for k, s in read.streams.items() if s.source is None and s.sink in read.units and read.units[s.sink].cls != WATER_CENTRE
             and s.holds == {"Water"} and (q := s.get("massFlow", "kg/hr"))}
    out: dict[str, list[str]] = {}
    for u in read.units.values():
        if u.cls != WATER_CENTRE:
            continue
        for k in u.outs:
            s = read.streams[k]
            total = s.get("massFlow", "kg/hr")
            if s.sink is None and s.holds == {"Water"} and total and (fed := _summing(list(water.items()), total)):
                out[k] = fed
    named = [f for fed in out.values() for f in fed]
    return out if len(named) == len(set(named)) else {}


def _shared(rows_: list[FenceStream], total: float) -> list[FenceStream]:
    for r in rows_:
        r.share = r.mass / total if r.mass is not None and total > 0 else None
    return sorted(rows_, key=lambda r: (-(r.mass or 0.0), r.label))


def _fence(out: _Ladder) -> None:
    """What crosses the plant boundary, and whether the mass in answers to the mass out."""
    read = out.read
    named = {key: {i["stream_id"] for i in (read.doc.get("metadata") or {}).get(key) or [] if isinstance(i, dict) and isinstance(i.get("stream_id"), str)} for key in ("feedstocks", "products")}
    products = {p for p in (*named["products"], read.product) if p}
    feedstocks = {f for f in (*named["feedstocks"], read.feedstock) if f}
    data, unknown, sent = FenceData(), [], _water_centre(read)
    inside = {*sent, *(f for fed in sent.values() for f in fed)}
    for key, fed in sorted(sent.items(), key=lambda x: -(read.streams[x[0]].q["massFlow"][0])):
        same = "whose flows add up to it" if len(fed) > 1 else "whose flow is the same"
        data.within.append(_crossing(read.streams[key], f"Goes to {_listed([read.streams[f].id or f for f in fed])}, {same}. The file draws no stream between them, so it writes this water once as leaving and once as entering."))
    for s in read.streams.values():
        if s.key in inside or (s.source is None) == (s.sink is None):
            continue
        flow = s.q.get("massFlow")
        if flow is not None and flow[0] == 0:
            data.still.append(s.id or s.key)
            continue
        if flow is None:
            unknown.append(s.id or s.key)
        if s.source is None:
            data.feeds.append(_crossing(s, "The file names it a feedstock." if s.key in feedstocks or s.id in feedstocks else None))
        else:
            is_product, words = _outlet(read, s, products)
            (data.products if is_product else data.wastes).append(_crossing(s, words))
    moving = [*data.feeds, *data.products, *data.wastes]
    units = {same_unit(r.unit) for r in moving if r.mass is not None}
    facts: list[ScaleFact] = []
    if len(units) == 1:
        unit = next(r.unit for r in moving if r.mass is not None)
        into = math.fsum(r.mass or 0.0 for r in data.feeds)
        made, lost = (math.fsum(r.mass or 0.0 for r in side) for side in (data.products, data.wastes))
        data.feeds, data.products, data.wastes = _shared(data.feeds, into), _shared(data.products, made + lost), _shared(data.wastes, made + lost)
        facts += [ScaleFact(label="Mass in", value=said(into, unit)), ScaleFact(label="Products out", value=said(made, unit)),
                  ScaleFact(label="Wastes and vents out", value=said(lost, unit))]
        if data.within:
            facts.append(ScaleFact(label="Water that goes round inside", value=said(math.fsum(r.mass or 0.0 for r in data.within), unit)))
        apart = off(made + lost, into)
        words = f"{said(into, unit)} enters and {said(made + lost, unit)} leaves."
        at = None
        if apart <= CLOSES:
            words += " The two agree to one part in a thousand."
        else:
            words += f" They differ by {percent(apart)}."
            at, gap = _unbalanced(read)
            if at is not None and abs(gap) * 2 >= abs(into - made - lost):
                words += f" Most of it stands at {at}, where the record's streams take {said(abs(gap), unit)} more {'in than out' if gap > 0 else 'out than in'}."
            else:
                at, words = None, words + " No one unit of the record accounts for most of it."
        if unknown:
            words += f" The file states no mass flow for {', '.join(unknown[:6])}, so the sum leaves {'it' if len(unknown) == 1 else 'them'} out."
        data.closure = FenceClosure(massIn=into, massOut=made + lost, unit=unit, off=apart, closes=apart <= CLOSES and not unknown, unitId=at, words=words)
        facts.append(ScaleFact(label="Mass in against mass out", value=words))
    data.utilities = [*_power(out), *_bought(out), *_heat(out)]
    facts += [ScaleFact(label=u.label, value=said(u.value, u.unit), ref=u.refs[0] if len(u.refs) == 1 else None) for u in data.utilities]
    if data.still:
        facts.append(ScaleFact(label="Drawn with no flow", value=", ".join(data.still)))
    out.add(id="fence", path="site", label="Plant fence", direction="out", view="fence", facts=facts, data=data,
            words="What crosses the plant boundary on this record: feeds, products, wastes and utilities. The record holds no plot plan, so the fence has no length.")
    out.skip("site", "Plot plan", "The record holds no plot plan: the fence and the distances between units have no length.")


def _unbalanced(read: Read) -> tuple[str | None, float]:
    """The unit whose streams are furthest from giving out the mass they take in, and by how much."""
    def mass(keys: list[str]) -> float:
        return math.fsum(q[0] for k in keys if (q := read.streams[k].q.get("massFlow")) is not None)

    gaps = {u.id: mass(u.ins) - mass(u.outs) for u in read.units.values() if u.ins and u.outs}
    worst = max(gaps, key=lambda u: abs(gaps[u]), default=None)
    return worst, gaps[worst] if worst is not None else 0.0


def _values_of(read: Read, agent: str, made: bool = False) -> list[tuple[str, float, str]]:
    """What each unit writes for one utility: the value's ref, its number and its unit."""
    name = f"{agent} (produced)" if made else agent
    got = [(v.ref, n, v.unit) for uid in read.units if (v := read.values.get(f"unit:{uid}:utility.{name}")) is not None and (n := number(v.value)) is not None]
    return sorted(got, key=lambda x: -abs(x[1]))


def _power(out: _Ladder) -> list[FenceUtility]:
    """Electricity made, used, and the difference that crosses the fence."""
    rows_ = []
    for agent in sorted(out.read.power_agents):
        used, made = _values_of(out.read, agent), _values_of(out.read, agent, made=True)
        if not used and not made:
            continue
        unit = (used or made)[0][2]
        uses, makes = math.fsum(n for _, n, _ in used), math.fsum(n for _, n, _ in made)
        by = ", ".join(r.split(":")[1] for r, n, _ in made if n)
        net = makes - uses
        words = f"What the site makes, less what its units use. The file's grid is {agent}."
        rows_ += [FenceUtility(key="electricity", label="Electricity sold" if net > 0 else "Electricity bought", direction="out" if net > 0 else "in",
                               value=abs(net), unit=unit, refs=[r for r, _, _ in [*made, *used]][:12], words=words),
                  FenceUtility(key="electricity-made", label="Electricity made on site", direction="within", value=makes, unit=unit,
                               refs=[r for r, _, _ in made], words=f"Made by {by}." if by else "No unit of the record makes any."),
                  FenceUtility(key="electricity-used", label="Electricity used on site", direction="within", value=uses, unit=unit,
                               refs=[r for r, _, _ in used][:12], words=f"Drawn by {len([1 for _, n, _ in used if n])} units, the largest first.")]
    return rows_


def _bought(out: _Ladder) -> list[FenceUtility]:
    """Fuels and other utilities a unit takes from outside, zero ones included: the file says none was used."""
    rows_ = []
    listed = (out.read.doc.get("utilities") or {}).get("other_utilities") or []
    for agent in sorted(a["id"] for a in listed if isinstance(a, dict) and isinstance(a.get("id"), str)):
        used = _values_of(out.read, agent)
        if not used:
            continue
        total = math.fsum(n for _, n, _ in used)
        name = agent.replace("_", " ").capitalize()
        by = ", ".join(r.split(":")[1] for r, n, _ in used if n)
        rows_.append(FenceUtility(key=agent, label=name, direction="in" if total >= 0 else "out", value=abs(total), unit=used[0][2],
                                  refs=[r for r, _, _ in used][:12], words=f"Used by {by}." if by else f"The file writes a use of zero for {', '.join(r.split(':')[1] for r, _, _ in used)}."))
    return rows_


def _heat(out: _Ladder) -> list[FenceUtility]:
    """Heating and cooling agents: supplied by a unit of the site, or from outside where none does. A loop's amounts are the
    loop's own, added up in kJ/hr whatever unit each duty is written in."""
    read, rows_ = out.read, []
    for agent in read.agents:
        loop, got = read.loops.get(agent), _values_of(read, agent)
        makers = [u.id for u in read.units.values() if agent in u.supplies]
        if loop is not None:
            unit = next((x for _, _, x in got if same_unit(x) == "kJ/hr"), "kJ/hr")
            name, made, drawn = loop.shown.label, abs(loop.total or 0.0), loop.load  # type: ignore[union-attr]
            users, less = {u.id for u, _ in loop.counted}, off_the_duties(loop)
            apart = [(u.id, abs(q)) for u, q in loop.users if u.id in loop.left_out]
            if apart:
                less += f". The total on {', '.join(makers)} leaves out {', '.join(x for x, _ in apart)}, on which the file writes {said(math.fsum(q for _, q in apart), unit)}"
        else:
            got = [x for x in got if x[1]]
            if not got or len({x[2] for x in got}) > 1:
                continue
            unit, name, made = got[0][2], agent.replace("_", " ").capitalize(), math.fsum(abs(n) for r, n, _ in got if r.split(":")[1] in makers)
            savers = [u.id for u in read.units.values() if agent in u.saves]
            users = {r.split(":")[1] for r, _, _ in got} - set(makers)
            drawn = math.fsum(-abs(n) if r.split(":")[1] in savers else abs(n) for r, n, _ in got if r.split(":")[1] in users)
            less = f", less what heat integration in {', '.join(savers)} saves" if savers else ""
        if not makers and not users:
            continue
        rows_.append(FenceUtility(
            key=agent, label=name, direction="within" if makers else "in", value=made if makers else drawn, unit=unit,
            refs=[r for r, _, _ in got if r.split(":")[1] in (makers or users)][:12],
            words=(f"Supplied on site by {', '.join(makers)}; the units that draw on it write {said(drawn, unit)}{less}." if makers
                   else f"No unit of the record supplies it, so it comes from outside. The value is what the units draw{less}.")))
    return sorted(rows_, key=lambda r: (r.direction != "in", -r.value))


# ── outward: the context a person kept ──────────────────────────────────


async def _kept(project_id: str) -> list[dict[str, Any]]:
    async with db.session() as s:
        return list(await rows.bodies(s, t.contexts, project_id))


def contexts_of(project_id: str) -> list[ContextRecord]:
    """The project's context records, as people kept them. One that does not read is named where the project's rows are
    loaded (`GET /api/state`, `refused`), and stands on no ladder."""
    out = []
    for body in db.run(_kept(project_id)):
        try:
            out.append(ContextRecord.model_validate(body))
        except ValidationError:
            continue
    return out


def _site_of(kept: list[ContextRecord]) -> ContextRecord | None:
    """The site that places the others: the last verified one, else the last a study assumed."""
    sites = [r for r in kept if r.kind == "site"]
    return max(sites, key=lambda r: (r.standing == "verified", r.at), default=None)


def _place(record: ContextRecord, site: ContextRecord | None) -> ScalePlace | None:
    """Where a record is centred: at its own coordinates, else at the site's."""
    at = record if record.latitude is not None else site if site is not None and site.latitude is not None else None
    if at is None or at.latitude is None or at.longitude is None:
        return None
    if at.kind == "site":
        words = f"{at.name}, a site a study assumes. The flowsheet file names no place." if at.standing == "assumed" else f"{at.name}, the plant's site, verified by {at.by}."
    else:
        words = f"At the coordinates kept for {at.name}."
    return ScalePlace(latitude=at.latitude, longitude=at.longitude, name=at.name, contextId=at.id, standing=at.standing, words=words)


def _reading(label: str, value: float, unit: str, period: str | None) -> ScaleFact:
    return ScaleFact(label=label, value=said(value, unit) + (f", {period}" if period else ""))


def _context_stop(out: _Ladder, record: ContextRecord, site: ContextRecord | None) -> ScaleStop:
    place = _place(record, site)
    assumed = record.standing == "assumed"
    rests = place is not None and place.contextId != record.id
    words = _KIND[record.kind] + (", as a study assumes it." if assumed else f", verified by {record.by}.")
    words += " Its source states no size, so it takes its place by its kind." if record.span is None else ""
    words += f" It is centred on {place.words[:1].upper()}{place.words[1:]}" if rests and place else ""
    words += " A person kept it, and no run reads it."
    facts = [ScaleFact(label="Standing", value="A study's assumption" if assumed else "Verified"),
             *(_reading(r.label, r.value, r.unit, r.period) for r in record.readings)]
    if record.latitude is not None and record.longitude is not None:
        facts.append(ScaleFact(label="Latitude and longitude", value=f"{record.latitude:g}°, {record.longitude:g}°"))
    if record.note:
        facts.append(ScaleFact(label="Note", value=record.note))
    span = record.span
    return ScaleStop(
        id=f"context:{record.id}", path="site", label=record.name, direction="out", ref=f"context:{record.id}", standing="context",
        view="map" if place is not None and span is not None and record.kind != "weather" else "context",
        span=ScaleSpan(metres=span.metres, words=f"{said(span.value, span.unit)} across, as {record.source} states it.", basis="stated") if span else None,
        facts=facts, source=record.source, sourceUrl=record.sourceUrl, date=record.date, scope=record.scope, words=words,
        data=ContextData(view="map" if place is not None and span is not None and record.kind != "weather" else "context", record=record, place=place))


def _reference_stop(ref: Reference, site: ContextRecord | None) -> ScaleStop:
    """A general reference. It is the same for every project, and says so."""
    place = _place(site, site) if site is not None and ref.view == "earth" else None
    land = REFERENCES["land"] if ref.view == "earth" else None
    words = f"{INDEPENDENT} {ref.words}"
    if place is not None:
        # The globe carries a mark for a verified site alone, and says so of an assumed one.
        words += f" The mark on it is {place.words}" if place.standing == "verified" else f" {place.name} is a site a study assumes, so the globe carries no mark for it."
    return ScaleStop(
        id=ref.key, path="site", label=ref.label, direction="out", view=ref.view, standing="reference", ref=f"reference:{ref.key}",  # type: ignore[arg-type]
        span=ScaleSpan(metres=ref.metres, words=ref.measures.format(length=metres(ref.metres)), basis="defined") if ref.metres else None,
        features=[ScaleFeature(key=f.key, label=f.label, metres=f.metres, words=f.words) for f in ref.features],
        resolution=ScaleResolution(metres=land.more["resolutionMetres"], words=land.more["resolutionWords"]) if land else None,
        facts=[ScaleFact(label=f.label, value=metres(f.metres)) for f in ref.features]
        + ([ScaleFact(label="Outline of the land", value=land.source)] if land else []),
        source=ref.source, sourceUrl=ref.sourceUrl, date=ref.read, scope="The same for every project", words=words,
        data=ReferenceData(view=ref.view, key=ref.key, place=place,  # type: ignore[arg-type]
                           outline=ScaleFact(label=land.label, value=land.source, ref=f"reference:{land.key}") if land else None))


def _outward(out: _Ladder, kept: list[ContextRecord]) -> None:
    site = _site_of(kept)
    made = [(r.kind, _context_stop(out, r, site)) for r in kept]
    sized = sorted((x for x in made if x[1].span is not None), key=lambda x: x[1].span.metres)  # type: ignore[union-attr]
    order: list[tuple[str | None, ScaleStop]] = [*sized]
    for key in ("atmosphere", "earth", "sun-earth"):
        stop = _reference_stop(REFERENCES[key], site)
        at = next((i for i, (_, x) in enumerate(order) if x.span and stop.span and x.span.metres > stop.span.metres), len(order))
        order.insert(at, (None, stop))
    for kind, stop in sorted((x for x in made if x[1].span is None), key=lambda x: _OUTWARD.index(x[0])):
        after = [i for i, (k, _) in enumerate(order) if k is not None and _OUTWARD.index(k) <= _OUTWARD.index(kind)]
        order.insert(after[-1] + 1 if after else 0, (kind, stop))
    out.stops += [stop for _, stop in order]
    if site is None:
        out.skip("site", "The plant's site", "This project keeps no site, and the record names no place. A person can keep one with its source; the land and the weather round "
                                             "the plant are unknown until then.")
    elif site.standing == "assumed":
        out.skip("site", "A verified site", f"{site.name} is a site a study assumes. No one has verified that the plant stands there.")
    if not any(r.kind == "weather" for r in kept):
        out.skip("site", "Weather", "This project keeps no weather record, and the flowsheet file states no weather.")


# ── inward: how a unit is built ─────────────────────────────────────────


def _long(b: ScaleBody) -> str:
    """Whether the file calls a body's long side its height or its length."""
    return "height" if b.length is not None and (b.length.ref or "").lower().endswith("height") else "length"


def _shell_features(bodies: list[ScaleBody], kinds: tuple[str, ...]) -> list[ScaleFeature]:
    """The recorded sizes of some kinds, body by body."""
    said_ = {"length": "length", "diameter": "diameter", "wall": "wall thickness", "spacing": "tray spacing", "weir": "weir height",
             "above": "clear height over the top tray", "below": "clear height under the bottom tray"}
    out = []
    for b in bodies:
        for kind in kinds:
            x = getattr(b, kind)
            if x is not None:
                name = _long(b) if kind == "length" else said_[kind]
                out.append(_feature(f"{b.key}:{kind}", f"{b.label} {name}" if len(bodies) > 1 else "Tube length" if b.key == "tubes" else name.capitalize(), x))
    return out


def _build_facts(out: _Ladder, uid: str, sizes: Sizes) -> list[ScaleFact]:
    """What the file states of a unit's size and build, in its own words."""
    wanted = re.compile(r"height|length|diameter|thickness|volume|stages|area|weight|number of|vessel type|^type$|material|tray|weir|shells", re.IGNORECASE)
    dims = [v for u in out.read.sheet.units if u.id == uid for v in u.values if v.group in ("result", "input") and v.value not in (None, "") and wanted.search(v.ref.partition(f"unit:{uid}:")[2].partition(".")[2])]
    dims.sort(key=lambda v: v.group != "result")
    lengths = {x.ref: x for b in sizes.data.bodies for x in (b.length, b.diameter, b.wall, b.spacing, b.weir) if x is not None and x.ref}
    share = {b.openArea.ref for b in sizes.data.bodies if b.openArea is not None and out.read.biosteam}

    def words(v: SheetValue) -> str:
        if v.ref in lengths:
            return _written(lengths[v.ref])
        sized = re.search(r"height|length|diameter|thickness|volume|area|weight", v.label, re.IGNORECASE)
        return said(v.value, "of the tray's active area" if v.ref in share else "(no unit stated)" if sized and not v.unit and number(v.value) is not None else v.unit)

    return [ScaleFact(label=v.label, value=words(v), ref=v.ref) for v in dims]


def _construction(out: _Ladder, uid: str) -> None:
    sizes = sizes_of(out.read, uid)
    data = sizes.data
    kind = next((u.type for u in out.read.sheet.units if u.id == uid), "unit")
    before = "sheet"
    if sizes.any:
        before = _vessel_stops(out, uid, kind, sizes)
    if sizes.materials:
        _material_stops(out, uid, sizes, before)
    else:
        sizes.missing.append(("Material", f"The record names no material for {uid}."))
    if not sizes.any:
        why = f"The record states no size for {uid} ({_low(kind)})."
        out.skip("construction", "Construction" if not sizes.materials else "Sizes", why)
        return
    for label, why in sizes.missing:
        out.skip("construction", label, why)
    if data.nozzles:
        out.skip("construction", "Nozzles", " ".join([f"The record names the {len(data.nozzles)} streams at {uid} and gives no nozzle a height or a bore.",
                                                     *dict.fromkeys(n.words for n in data.nozzles if n.down is not None and n.words)]))


def _vessel_stops(out: _Ladder, uid: str, kind: str, sizes: Sizes) -> str:
    """The shell, what stands inside it and its wall; the id of the last stop."""
    data = sizes.data
    bodies = data.bodies
    along = "Tubes" if data.shape == "exchanger" else "Tallest section" if len(bodies) > 1 else None
    sized = [(x, name) for b in bodies for x, name in ((b.length, along or _long(b).capitalize()), (b.diameter, "Widest section" if len(bodies) > 1 else "Diameter"))
             if x is not None]
    longest, what = max(sized, key=lambda x: x[0].metres, default=(None, ""))
    schematic = "" if longest else " No length of it is known, so this view is a schematic."
    drawn = data.shape == "column" and all(b.length and b.diameter for b in bodies)
    words = f"{uid} ({_low(kind)}), " + ("drawn to its recorded height and diameter." if drawn else "as far as the record describes it.")
    if len(bodies) > 1:
        words += f" Its {' and '.join(b.label.lower() for b in bodies)} are two separate columns, which the record sizes one by one."
    if not sizes.stated and longest:
        words += " The file writes these lengths with no unit, and the words of each say how its unit was proved."
    out.add(id="vessel", path="construction", label=uid, direction="in", view="vessel", ref=f"unit:{uid}", parent="sheet",
            span=_span(longest, what) if longest else None, features=_shell_features(bodies, ("length", "diameter", "wall", "spacing")),
            facts=_build_facts(out, uid, sizes), words=words + schematic, data=data)
    spaced = [b for b in bodies if b.spacing]
    if spaced:
        b = spaced[0]
        counted = " and ".join(f"{x.stages.value} stages{f' in the {x.label.lower()}' if len(bodies) > 1 else ''}" for x in bodies if x.stages)
        fits = "; ".join(f"the {x.label.lower() if len(bodies) > 1 else 'height'} holds {x.trays} tray spacings" for x in bodies if x.trays)
        out.add(id="internals", path="construction", label="Stages and trays", direction="in", view="internals", ref=f"unit:{uid}", parent="vessel",
                span=_span(b.spacing, "One tray spacing"),  # type: ignore[arg-type]
                features=_shell_features(bodies, ("spacing", "weir", "diameter", "above", "below")),
                facts=[f for f in _build_facts(out, uid, sizes) if re.search(r"stage|tray|weir", f.label, re.IGNORECASE)],
                words=f"The record counts {counted}" + (f"; {fits}." if fits else ".") if counted else "The trays, by their recorded spacing.",
                data=data.model_copy(update={"view": "internals"}))
    walled = sizes.main if sizes.main and sizes.main.wall else None
    if walled is None:
        return "vessel"
    out.add(id="wall", path="construction", label="Shell wall", direction="in", view="wall", ref=walled.wall.ref, parent="vessel",  # type: ignore[union-attr]
            span=_span(walled.wall, f"{walled.label} wall" if len(bodies) > 1 else "Wall"), features=_shell_features(bodies, ("wall",)),  # type: ignore[arg-type]
            facts=[f for f in _build_facts(out, uid, sizes) if re.search(r"thickness|weight|vessel material", f.label, re.IGNORECASE)],
            words="The shell cut through, to its recorded thickness. The record states no lining, cladding or insulation."
                  + (f" It names the metal, {sizes.data.material.value[:1].lower() + sizes.data.material.value[1:]}. {UNTESTED}" if sizes.data.material else ""),
            data=data.model_copy(update={"view": "wall"}))
    return "wall"


UNTESTED = "It states no heat treatment and no test of a sample."


def _material_stops(out: _Ladder, uid: str, sizes: Sizes, before: str) -> None:
    """The material the record names, then a typical arrangement of its atoms where a verified reference holds one. A
    wall names its own metal, so the name takes a view of its own only where the path has no wall or ends there."""
    names = list(dict.fromkeys(m.name for m in sizes.materials))
    main = sizes.data.material.value if sizes.data.material else names[0]
    found = crystal_of(main)
    if before != "wall" or found is None:
        out.add(id="material", path="construction", label=names[0] if len(names) == 1 else " and ".join([names[0], *(n[:1].lower() + n[1:] for n in names[1:])]),
                direction="in", view="material", ref=sizes.materials[0].ref, parent=before,
                facts=[ScaleFact(label=m.part, value=m.name, ref=m.ref) for m in sizes.materials],
                words=f"The material the record names for {uid}. {UNTESTED}", data=MaterialData(materials=sizes.materials))
        before = "material"
    if found is None:
        out.skip("construction", "Structure of the material", f"No verified reference for the crystal structure of {main} is kept here, so the path ends at its name.")
        return
    out.add(id="crystal", path="construction", label=found.label, direction="in", view="material", ref=f"reference:{found.key}", parent=before, standing="representative",
            span=ScaleSpan(metres=found.metres, words=f"The edge of one cell: {metres(found.metres or 0)}.", basis="stated") if found.metres else None,
            features=[ScaleFeature(key=f.key, label=f.label, metres=f.metres, words=f.words) for f in found.features],
            facts=[ScaleFact(label="Cell", value=str(found.more["cell"])), ScaleFact(label="Atoms shown", value=str(found.more["element"]))],
            source=found.source, sourceUrl=found.sourceUrl, date=found.read, scope=f"Typical of {main[:1].lower() + main[1:]}",
            words=f"A typical structure of the material. No specimen of {uid} was looked at. {INDEPENDENT} {found.words}",
            data=MaterialData(materials=sizes.materials, crystal=ScaleCrystal(key=found.key, cell=found.more["cell"], element=found.more["element"], edge=found.metres or 0.0,
                                                                              sites=found.more["sites"])))


# ── inward: what a stream holds ─────────────────────────────────────────


def _named(s: Stream) -> str:
    return s.id or s.key


def _widest(read: Read, uid: str) -> str | None:
    """The stream a unit is looked into through: its largest outlet by mass, else its largest inlet."""
    unit = read.units[uid]

    def flow(k: str) -> float:
        got = read.streams[k].q.get("massFlow") or read.streams[k].q.get("molarFlow")
        return got[0] if got else -1.0

    return max(unit.outs or unit.ins, key=flow, default=None)


def _parts(read: Read, s: Stream) -> tuple[list[StreamPart], int, float]:
    """The components above the floor, largest first, and how many lie under it with their share together."""
    by: dict[str, StreamPart] = {}
    for c in s.composition:
        p = by.setdefault(c.component, StreamPart(component=c.component, ref=f"stream:{s.key}:component.{c.component}" if s.component(c.component) else None))
        for name in ("massShare", "molShare"):
            f = c.massFraction if name == "massShare" else c.molFraction
            if s.by_phase:
                setattr(p, name, s.fractions.get(c.component))
            elif f is not None:
                setattr(p, name, (getattr(p, name) or 0.0) + f)
        if c.phase and c.phase not in p.phases and (c.massFraction or c.molFraction):
            p.phases.append(c.phase)
    whole = "massShare" if s.basis == "mass" else "molShare"
    ordered = sorted((p for p in by.values() if (getattr(p, whole) or 0.0) > 0), key=lambda p: -(getattr(p, whole) or 0.0))
    shown = [p for p in ordered if (getattr(p, whole) or 0.0) >= FLOOR]
    under = ordered[len(shown):]
    return shown, len(under), math.fsum(getattr(p, whole) or 0.0 for p in under)


def _contents(out: _Ladder, key: str, component: str | None, uid: str | None, why: str = "") -> None:
    """A stream by its constituents, one of them, and its molecule. `uid` is the unit looked into through the stream, and
    `why` the words for the choice."""
    read = out.read
    s = read.streams[key]
    name = _named(s)
    parts, rest, rest_share = _parts(read, s) if s.basis or s.fractions else ([], 0, 0.0)
    chosen = component or (parts[0].component if parts else None)
    named = bool(component) and component not in {p.component for p in parts}
    if component and named:
        # One asked for by name leaves the rest it was counted among, so the shares still make up the whole.
        for p in _parts_named(read, s, component):
            parts.append(p)
            share = p.massShare if s.basis == "mass" else p.molShare
            if share and rest:
                rest, rest_share = rest - 1, max(0.0, rest_share - share) if rest > 1 else 0.0
    for p in parts:
        p.structured = chemicals.structured(read, p.component)
    near = [(k, d) for u in ([uid] if uid else []) for d, ks in (("out", read.units[u].outs), ("in", read.units[u].ins)) for k in ks if k != key]
    basis = "mass" if s.basis == "mass" else "moles"
    words = (f"{name} by its constituents, by {basis}: those above {FLOOR * 100:.0f} % of it, largest first{f', and {component}' if named else ''}." + (f" {rest} more make{'s' if rest == 1 else ''} up {percent(rest_share)}." if rest else "") if parts
             else f"The file states the shares of each phase of {name} and no phase's flow, so its shares of the whole stream are open." if s.by_phase
             else f"The file leaves out shares of {name}, so its composition adds up to no whole." if s.composition else f"The file states no composition for {name}.")
    words += f" {why}" if why else ""
    flows = any(v.value is not None for x in read.sheet.streams if x.key == key for v in x.values if v.ref.endswith(("massFlow", "molarFlow", "volumetricFlow")))
    out.add(id="stream", path="contents", label=name, direction="in", view="stream", ref=f"stream:{key}", parent="sheet",
            facts=[ScaleFact(label=v.label, value=said(v.value, v.unit), ref=v.ref) for x in read.sheet.streams if x.key == key for v in x.values if v.value is not None],
            words=words + (" The record gives a stream a flow and a state and no diameter, so this view has no length." if flows
                           else " The file states no flow and no diameter for it, so this view has no length."),
            data=StreamData(ref=f"stream:{key}", label=name, basis=s.basis, floor=FLOOR, parts=parts, rest=rest, restShare=rest_share, chosen=chosen,  # type: ignore[arg-type]
                            others=[StreamOther(ref=f"stream:{k}", label=_named(read.streams[k]), direction=d) for k, d in near]))  # type: ignore[arg-type]
    out.skip("contents", "Pipe", f"The record holds no pipe schedule: {name} has {'a flow and a state, and no diameter' if flows else 'no stated flow and no diameter'}.")
    if chosen is None:
        out.skip("contents", "Constituents", f"The file states no phase's flow for {name}, so no constituent has a share of the whole stream." if s.by_phase else f"The file states no composition for {name}.")
        return
    c = chemicals.constituent(read, chosen, s)
    _constituent_stops(out, c, name)


def _parts_named(read: Read, s: Stream, component: str) -> list[StreamPart]:
    """A component asked for by name that lies under the floor."""
    share = s.fractions.get(component)
    if share is None:
        return []
    return [StreamPart(component=component, ref=f"stream:{s.key}:component.{component}", massShare=share if s.basis == "mass" else None,
                       molShare=share if s.basis == "mol" else None, phases=list(dict.fromkeys(c.phase for c in s.composition if c.component == component and c.phase)))]


def _constituent_stops(out: _Ladder, c: Constituent, stream: str) -> None:
    facts = [ScaleFact(label="Formula", value=c.formula or "The file states none"),
             ScaleFact(label="Molar mass", value=said(c.molarMass, "g/mol") if c.molarMass is not None else "The file states none")]
    listed = next((x.registryId for x in out.read.sheet.components if x.id == c.id), None)
    if c.registryId:
        facts.append(ScaleFact(label="CAS number", value=c.registryId if c.registryId == listed else f"{c.registryId}, by the data package. The file states none"))
    elif listed:
        facts.append(ScaleFact(label="Registry entry in the file", value=f"{listed}, which is no CAS number"))
    facts += [ScaleFact(label=p.label, value=said(p.value, p.unit) + (f" at {said(p.temperature, 'K')}" if p.temperature is not None else "")) for p in c.properties]
    structured = bool(c.atoms)
    out.add(id="constituent", path="contents", label=c.id, direction="in", view="constituent", ref=f"component:{c.id}", parent="stream", facts=facts,
            words=f"{c.id} in {stream}. {c.usedBy}" + (" The properties are of the pure chemical, each by the method it names." if c.properties else ""),
            source=out.source + (f"; its properties from {chemicals.packages_said()}" if c.properties else ""),
            scope="This plant, as the record states it" + ("; the properties are the pure chemical's, the same for every project" if c.properties else ""), data=ConstituentData(view="constituent", constituent=c))
    if not structured:
        out.skip("contents", "Molecule", c.drawnFrom)
        return
    size = c.size
    if size is None:
        out.skip("contents", "Size of a molecule", next((m for m in c.missing if m.startswith("The size")), "The data packages give none."))
    # The drawing leaves handedness out, and so does its name.
    name = re.sub(r"^(dl|d|l)-", "", c.name or c.id, flags=re.IGNORECASE)
    name = name[:1].lower() + name[1:] if name[1:] == name[1:].lower() else name
    one, _ = chemicals.whole(c.smiles)
    out.add(id="molecule", path="contents", label=f"{'An' if one == 'atom' else 'A'} {one} of {name}", direction="in", view="molecule", standing="reference", ref=f"component:{c.id}", parent="constituent",
            span=ScaleSpan(metres=size.metres, words=f"{metres(size.metres)}. {size.words}", basis="derived") if size else None,
            features=[ScaleFeature(key="molecule", label="Edge of the cube it fills", metres=size.metres, words=size.words)] if size else [],
            facts=[ScaleFact(label="Structure, as SMILES", value=c.smiles or ""), ScaleFact(label="CAS number", value=c.registryId or "")]
            + ([ScaleFact(label=f"Volume of one {one}", value=f"{c.volumePerMolecule.metres3 * 1e27:.4g} nm³")] if c.volumePerMolecule else []),
            source=f"The chemicals data package, {metadata.version('chemicals')}", sourceUrl=_home("chemicals"), date=None,
            scope="The structure is the same for every project" + (". Its size is read at the temperature its words name" if size else ""),
            words=f"{INDEPENDENT} {c.drawnFrom}", data=ConstituentData(view="molecule", constituent=c))


def _home(package: str) -> str | None:
    """The address a data package gives for itself."""
    urls = metadata.metadata(package).get_all("Project-URL") or []
    return next((u.partition(",")[2].strip() for u in urls if u.lower().startswith("homepage,")), None)


# ── inward: what a value is worked out from ─────────────────────────────


def _calculation(out: _Ladder, ref: str) -> None:
    """A value's trace followed inward, each value once, nearest first."""
    read = out.read
    at = find(read, ref)
    data = CalculationData(ref=ref)
    trace = traced(read, ref)
    todo: deque[tuple[str, int]] = deque([(ref, 0)])
    nodes: dict[str, CalculationNode] = {}
    edges: dict[tuple[str, str], None] = {}

    def node(ref_: str, depth: int) -> CalculationNode:
        r, d = find(read, ref_), draft(read, ref_)
        return CalculationNode(id=ref_, ref=ref_, label=r.label, value=r.value if isinstance(r.value, (bool, int, float, str)) else None, unit=r.unit, target=r.target,
                               standing=d.standing, text=d.relation.text if d.relation else None, depth=depth)  # type: ignore[arg-type]

    with read.lock:
        nodes[ref] = node(ref, 0)
        while todo:
            here, depth = todo.popleft()
            d = draft(read, here)
            ops = [*(d.relation.ops if d.relation else []), *d.ops]
            if depth >= DEPTH or (depth and not d.follow):
                data.cut = data.cut or bool(ops)
                continue
            for op in ops:
                key = op.ref or f"{here}|{op.label}"
                if key == here or (op.ref and nodes.get(op.ref) and nodes[op.ref].depth == 0):
                    continue
                if key not in nodes:
                    if len(nodes) >= MOST_VALUES:
                        data.cut = True
                        continue
                    if op.ref:
                        nodes[key] = node(op.ref, depth + 1)
                        todo.append((op.ref, depth + 1))
                    else:
                        nodes[key] = CalculationNode(id=key, label=op.label, value=op.value, unit=op.unit, target=op.target, standing="listed", depth=depth + 1)
                edges[(key, here)] = None
    data.nodes = list(nodes.values())
    data.edges = [CalculationEdge(source=a, target=b) for a, b in edges]
    if len(data.nodes) == 1:
        out.skip("calculation", _LABELS["calculation"], f"{at.label} rests on no other value of the record. {trace.words}")
        return
    out.add(id="calculation", path="calculation", label=at.label, direction="in", view="calculation", ref=ref, parent="sheet",
            facts=[ScaleFact(label=at.label, value=said(at.value, at.unit), ref=ref)]
            + ([ScaleFact(label="Relation", value=trace.equation.text), ScaleFact(label="Check", value=trace.equation.check)] if trace.equation else [])
            + [ScaleFact(label=n.label, value=said(n.value, n.unit), ref=n.ref) for n in data.nodes if n.depth == 1 and n.value is not None],
            words=trace.words + (" More stands behind the last values than is drawn." if data.cut else ""), data=data)


# ── what is looked at ───────────────────────────────────────────────────


def _inward(out: _Ladder, at: Resolved | None) -> None:
    """The three inward paths, for the unit, stream or value a focus stands on."""
    read = out.read
    unit: str | None = None
    stream: str | None = None
    component: str | None = None
    value: str | None = None
    if at is None:
        value = next((v.ref for v in read.sheet.results if v.ref in read.values), None)
        closed = "The plant is looked at whole. Open a unit to see how it is built.", "The plant is looked at whole. Open a unit or a stream to see what is in it."
    else:
        kind, _, rest = (at.target or "").partition(":")
        value = at.ref if at.ref != at.target else None
        if kind == "loop":
            unit = read.loops[rest].shown.supplier
        elif kind == "unit":
            unit = rest
        elif kind == "stream":
            stream = rest
            component = at.ref.partition(":component.")[2] or None
        closed = _closed(out, at, kind, rest)
        if value is None:
            value = {"unit": f"unit:{rest}:derived.duty", "stream": f"stream:{rest}:massFlow", "loop": f"loop:{rest}:load"}.get(kind)
            value = value if value in read.values else None
    if unit is not None:
        _construction(out, unit)
    else:
        out.skip("construction", _LABELS["construction"], closed[0])
    through, why = stream, ""
    if through is None and unit is not None:
        drain = read.loops[rest].water.drain if at is not None and kind == "loop" and read.loops[rest].water is not None else None
        through = drain or _widest(read, unit)
        if drain:
            why = f"It is what {unit} drains from the water that comes back to it."
        elif through is not None:
            way, same = ("leaving", read.units[unit].outs) if through in read.units[unit].outs else ("entering", read.units[unit].ins)
            why = f"It is the {'one' if len(same) == 1 else 'largest'} stream {way} {unit}."
    if through is not None:
        _contents(out, through, component, unit, why)
    else:
        out.skip("contents", _LABELS["contents"], f"{unit} joins no stream of the record." if unit else closed[1])
    if value is not None:
        _calculation(out, value)
    else:
        what = "The plant" if at is None else at.label
        out.skip("calculation", _LABELS["calculation"], f"{what} has no one value to follow. Open a value to see what it is worked out from.")


def _closed(out: _Ladder, at: Resolved, kind: str, rest: str) -> tuple[str, str]:
    """Why a focus has no construction or no contents, for one that has none."""
    if kind == "stream":
        name = _named(out.read.streams[rest])
        return f"{name} is a stream, and the record holds no pipe schedule for it: a flow and a state, and no diameter, wall or material.", ""
    if kind == "area":
        held = next(a.unitIds for a in out.read.sheet.areas if a.id == rest)
        if len(held) == 1:
            return f"{at.label} holds one unit, {held[0]}. Open {held[0]} to see how it is built.", f"{at.label} holds one unit, {held[0]}. Open {held[0]} to see what is in it."
        return (f"{at.label} is {len(held)} units drawn together. Open one of them to see how it is built.",
                f"{at.label} is {len(held)} units drawn together. Open a unit or a stream to see what is in it.")
    if kind == "loop":
        return (f"The record names no unit that supplies the {at.label[:1].lower() + at.label[1:]}, and draws no pipe for it.",
                f"The record gives the {at.label[:1].lower() + at.label[1:]} duties and draws no stream for it.")
    return f"{at.label} is a result of the whole plant, and stands on no one unit.", f"{at.label} is a result of the whole plant, and stands on no one stream."


def ladder(held: Read, ref: str, title: str, kept: list[ContextRecord]) -> ScaleLadder:
    """One ladder for one thing on a sheet; an empty ref is the plant."""
    at = find(held, ref) if ref else None
    out = _Ladder(held, title)
    _sheet(out)
    _fence(out)
    _outward(out, kept)
    outward = [s for s in out.stops if s.direction == "out"]
    for before, stop in zip(["sheet", *(s.id for s in outward)], outward):
        stop.parent = before
    _inward(out, at)
    reached = {s.path for s in out.stops if s.direction != "here"}
    return ScaleLadder(recordId=held.record.id, focus=ScaleFocus(ref=ref, label=at.label) if at else None,
                       sited=any(r.kind == "site" and r.standing == "verified" for r in kept),
                       paths=[ScalePath(key=k, label=_LABELS[k], question=_QUESTIONS[k]) for k in _LABELS if k in reached], stops=out.stops, skipped=out.skipped)


def scales(record_id: str, ref: str, *, project_id: str) -> ScaleLadder:
    """What the route answers."""
    held, _ = read_record(record_id, project_id=project_id)
    return ladder(held, ref, held.sheet.title, contexts_of(project_id))
