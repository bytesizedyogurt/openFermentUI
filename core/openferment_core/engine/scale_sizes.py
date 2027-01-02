"""The sizes a record gives a piece of equipment, in metres (docs/api/sff.md,
Scales).

A file writes a column's height in feet and its wall in inches, a tray spacing as a bare number, and some lengths with
no unit at all. A length is read here in one of three ways, and has the words for which:

    stated    the file writes its unit
    proved    the file writes no unit, and the record's own numbers close in
              one: a reactor's volume comes back from its length and diameter
              in feet, a shell's weight from its wall in inches
    package   the file writes a bare number, and BioSTEAM's own source says
              what it is counted in: tray spacing in millimetres, a weir as a
              share of the spacing

A length none of these reaches is left out, and `missing` says what the file
writes. The relations are BioSTEAM's own (units/distillation.py and
units/design_tools). They check a unit; a size the file leaves out stays missing.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field

from ..models import (LENGTH_METRES, ScaleBody, ScaleLength, ScaleMaterial, ScaleNozzle, ScaleSaid, ScaleVolume, SheetValue,
                      UnitSize, VesselData)
from .sheet import Read, Unit, _dict, humanised, number, same_unit
from .sheet_trace import CLOSES, off, said

FOOT = LENGTH_METRES["ft"]
# design_tools/column_design.py, compute_tower_height: a tower is its tray spacings, 1.2672 m above the top tray and 3 m under
# the bottom one; units/distillation.py turns the metres into feet by 3.28.
ABOVE, BELOW, PACKAGE_FEET = 1.2672, 3.0, 3.28
# design_tools/specification_factors.py: what the package weighs its steels by, lb per cubic inch for a tower and lb per cubic
# foot for a vessel.
TOWER_STEEL = {"carbon steel": 0.284, "stainless steel": 0.289}
VESSEL_STEEL = {"carbon steel": 490.0, "stainless steel": 499.4}
# design_tools/flash_vessel_design.py: the surface of one head over the square of the diameter: elliptical, hemispherical, dished.
HEADS = (1.09, 1.571, 0.842)
# How near a composition stands to a column's specification before the stream is taken for that product.
SAME_CUT = 1e-3
_VOLUME = {"m3": 1.0, "m^3": 1.0, "L": 1e-3, "ft3": FOOT**3, "ft^3": FOOT**3, "gal": 231 * LENGTH_METRES["in"] ** 3}


@dataclass
class Sizes:
    """What a record says about one unit's build."""

    unit: str
    data: VesselData
    materials: list[ScaleMaterial] = field(default_factory=list)
    # what a drawing would need and the record leaves out: a label and the words for it
    missing: list[tuple[str, str]] = field(default_factory=list)
    # whether every length drawn has a unit the file wrote
    stated: bool = True
    # each body's height or length and diameter, by the names of the results that give them
    dims: list[tuple[str, ...]] = field(default_factory=list)

    @property
    def main(self) -> ScaleBody | None:
        """The body a closer look goes into: the first with a wall, else the first with a length."""
        bodies = self.data.bodies
        return next((b for b in bodies if b.wall), None) or next((b for b in bodies if b.length or b.diameter), None)

    @property
    def any(self) -> bool:
        """Whether the record says anything a vessel is drawn from."""
        d = self.data
        return bool(self.main or d.volume or d.area or d.orientation) or any(m.part in ("Vessel", "Shell") for m in self.materials)


class _Of:
    """One unit's design values, by the names the file gives them."""

    def __init__(self, read: Read, unit: Unit) -> None:
        self.read, self.unit = read, unit
        self.package = read.biosteam

    def value(self, name: str, group: str = "result") -> SheetValue | None:
        return self.read.values.get(f"unit:{self.unit.id}:{group}.{name}")

    def number(self, name: str, group: str = "result") -> float | None:
        v = self.value(name, group)
        return number(v.value) if v is not None else None

    def said(self, name: str, group: str = "result") -> ScaleSaid | None:
        v = self.value(name, group)
        if v is None or v.value is None or isinstance(v.value, bool) or v.value == "":
            return None
        n = number(v.value)
        return ScaleSaid(value=str(v.value) if n is None else f"{n:g}", ref=v.ref)

    def length(self, name: str, unit: str | None = None, words: str | None = None) -> ScaleLength | None:
        """A length the file states, or one a check gave `unit`."""
        v = self.value(name)
        n = number(v.value) if v is not None else None
        if v is None or n is None or n <= 0:
            return None
        if v.unit in LENGTH_METRES:
            return ScaleLength(metres=n * LENGTH_METRES[v.unit], value=n, unit=v.unit, ref=v.ref)
        return ScaleLength(metres=n * LENGTH_METRES[unit], value=n, unit=unit, ref=v.ref, words=words) if unit and not v.unit else None

    def bare(self, *names: str) -> bool:
        """Whether the file writes one of these as a number with no unit."""
        return any((v := self.value(n)) is not None and number(v.value) is not None and not v.unit for n in names)


def _with_unit(value: object, unit: str) -> str:
    return said(value, unit) if unit else f"{said(value, '')} (the file states no unit)"


# ── checks that prove a unit ────────────────────────────────────────────


def tower_density(diameter: float, height: float, wall: float, weight: float) -> float:
    """The density, in lb per cubic inch, that a tower's weight answers to: feet, feet, inches and pounds
    (design_tools/column_design.py, compute_tower_weight)."""
    d, h = diameter * 12, height * 12
    return weight / (math.pi * (d + wall) * (h + 0.8 * d) * wall)


def _tower_weighs(diameter: float | None, height: float | None, wall: float | None, weight: float | None) -> str | None:
    """The steel a recorded weight closes on with these sizes in feet and inches."""
    if not (diameter and height and wall and weight):
        return None
    density = tower_density(diameter, height, wall, weight)
    return next((name for name, rho in TOWER_STEEL.items() if off(density, rho) <= CLOSES), None)


def _vessel_weighs(diameter: float | None, length: float | None, wall: float | None, weight: float | None) -> str | None:
    """The same for a vessel with two heads, in feet, inches and pounds (compute_vessel_weight_and_wall_thickness)."""
    if not (diameter and length and wall and weight):
        return None
    for head in HEADS:
        density = weight / ((math.pi * diameter * length + 2 * head * diameter**2) * wall / 12)
        for name, rho in VESSEL_STEEL.items():
            if off(density, rho) <= CLOSES:
                return name
    return None


def spacings(height: float, spacing: float, stages: float | None) -> int | None:
    """How many tray spacings a tower's height holds, when its height is what the package's relation gives for its stages: all
    of them, or one or two fewer, as the package counts them."""
    if not stages or stages != int(stages):
        return None
    for n in (int(stages), int(stages) - 1, int(stages) - 2):
        if n > 0 and off((n * spacing + ABOVE + BELOW) * PACKAGE_FEET * FOOT, height) <= CLOSES:
            return n
    return None


# ── columns ─────────────────────────────────────────────────────────────


def _column(of: _Of, out: Sizes) -> None:
    divided = of.value("Rectifier height") is not None
    names = [("rectifier", "Rectifier", "Rectifier "), ("stripper", "Stripper", "Stripper ")] if divided else [("shell", "Shell", "")]
    other_wall = of.number("Stripper wall thickness") if divided else None
    for key, label, prefix in names:
        def named(what: str) -> str:
            return f"{prefix}{what}" if prefix else what.capitalize()

        height, diameter, wall = named("height"), named("diameter"), named("wall thickness")
        feet = inches = None
        words = ""
        if of.package and of.bare(height, diameter, wall):
            sizes = of.number(diameter), of.number(height)
            weight = of.number(named("weight"))
            steel, with_wall = _tower_weighs(*sizes, of.number(wall), weight), ""
            if steel:
                feet, inches = "ft", "in"
            else:
                steel, with_wall = _tower_weighs(*sizes, other_wall, weight), " and the stripper wall, which BioSTEAM uses to weigh both sections,"
                feet = "ft" if steel else None
            words = (f"The file gives no unit. In feet and inches, these sizes{with_wall} reproduce the recorded weight in pounds at BioSTEAM's "
                     f"density for {steel}.") if steel else ""
        body = ScaleBody(key=key, label=label, length=of.length(height, feet, words), diameter=of.length(diameter, feet, words),
                         wall=of.length(wall, inches, words), stages=of.said(named("stages") if prefix else "Actual stages"),
                         trayType=of.said("tray_type", "input"), trayMaterial=of.said("tray_material", "input"),
                         openArea=of.said("open_tray_area", "input"))
        _trays(of, body, out)
        out.data.bodies.append(body)
        out.dims.append((height, diameter))
        for what, held in ((height, body.length), (diameter, body.diameter), (wall, body.wall)):
            if held is None:
                n = of.number(what)
                out.missing.append((humanised(what), f"The file gives {n:g} without a unit. The unit could not be determined from the other recorded values."
                                    if n is not None else f"The file has no {what.lower()} for {of.unit.id}."))
    out.data.shape, out.data.orientation = "column", "vertical"
    if out.data.bodies[0].openArea:
        out.missing.append(("Holes and downcomers", "The file gives the open area of a tray as a fraction, but no hole size or downcomer width."))


def _trays(of: _Of, body: ScaleBody, out: Sizes) -> None:
    """A body's tray spacing, its weir and where its trays stand."""
    v = of.value("tray_spacing", "input")
    n = number(v.value) if v is not None else None
    what = f"{body.label}: tray spacing"
    if v is None or n is None:
        body.noSpacing = "no spacing recorded" if body.stages else None
        if body.stages:
            out.missing.append((what, f"The file gives {body.stages.value} stages but no tray spacing."))
        return
    if n <= 0:
        body.noSpacing = f"spacing recorded as {said(n, v.unit)}"
        out.missing.append((what, f"The file gives {said(n, v.unit)}. Tray spacing must be above zero, so no trays are drawn."))
        return
    unit = v.unit if v.unit in LENGTH_METRES else None
    if unit is None:
        body.noSpacing = f"spacing recorded as {said(n, v.unit)}, unit unknown"
        out.missing.append((what, f"The file gives {said(n, v.unit)}. The unit is unknown."))
        return
    metres = n * LENGTH_METRES[unit]
    held = spacings(body.length.metres, metres, number(float(body.stages.value))) if body.length and body.stages and of.package else None
    b = v.unitBasis
    words = f"{b.words} Source: {b.evidence}." if b is not None and b.source == "engine" else None
    if held is not None:
        body.trays = held
        clear = (f"BioSTEAM calculates tower height as the tray spacings plus {ABOVE:g} m above the top tray and {BELOW:g} m below the bottom tray. "
                 f"With {held} spacings, this reproduces the recorded height.")
        body.above = ScaleLength(metres=ABOVE, value=ABOVE, unit="m", words=clear)
        body.below = ScaleLength(metres=BELOW, value=BELOW, unit="m", words=clear)
        words = f"{words} {held} spacings plus the clear height at each end reproduce the recorded height." if words else None
    body.spacing = ScaleLength(metres=metres, value=n, unit=unit, ref=v.ref, words=words)
    weir = of.value("weir_height", "input")
    share = number(weir.value) if weir is not None else None
    if weir is not None and share and of.package and not weir.unit and 0 < share < 1:
        body.weir = ScaleLength(metres=share * metres, value=share, unit="of the tray spacing", ref=weir.ref,
                                words=f"The file gives {share:g}. BioSTEAM states weir height as a fraction of tray spacing.")


# ── vessels, tanks and exchangers ───────────────────────────────────────


def _results(of: _Of, what: str) -> list[SheetValue]:
    """The results of one kind the file gives a unit, by the end of their names, largest first."""
    held = [v for v in of.read.values.values() if v.ref.startswith(f"unit:{of.unit.id}:result.") and v.label.lower().endswith(what) and number(v.value)]
    return sorted(held, key=lambda v: -(number(v.value) or 0.0))


_COUNT = {2: "two", 3: "three", 4: "four", 5: "five", 6: "six", 7: "seven", 8: "eight", 9: "nine"}


def _article(words: str) -> str:
    return f"{'an' if words[:1].lower() in 'aeiou' else 'a'} {words}"


def _held_words(held: list[SheetValue], what: str) -> str:
    """The volumes or the areas a record gives, as a sentence names them: one, or how many and the largest."""
    top = held[0]
    if len(held) == 1:
        return f"{_article(top.label.lower())} of {_with_unit(top.value, top.unit)}"
    called = "" if top.label.lower() == what else f", {top.label}"
    return f"{_COUNT.get(len(held), str(len(held)))} {what}s (the largest {_with_unit(top.value, top.unit).replace(' (', ', ').rstrip(')')}{called})"


def _volume(of: _Of) -> ScaleVolume | None:
    """The volume the record states: a vessel's own, else the largest of several."""
    held = _results(of, "volume")
    if not held:
        return None
    v, n = held[0], number(held[0].value) or 0.0
    return ScaleVolume(value=n, unit=v.unit, ref=v.ref, metres3=n * _VOLUME[v.unit] if v.unit in _VOLUME else None)


def _vessel(of: _Of, out: Sizes) -> None:
    out.data.volume = volume = _volume(of)
    kind = of.said("Vessel type") or of.said("vessel_type", "input")
    lies = kind.value.lower() if kind else ""
    out.data.orientation = "horizontal" if lies == "horizontal" else "vertical" if lies == "vertical" else None
    out.data.shape = "vessel"
    long = "Length" if of.value("Length") is not None else "Height"  # by the name the file gives it
    length, diameter = of.number(long), of.number("Diameter")
    unit = inches = None
    words = wall_words = ""
    if of.bare(long, "Diameter") and length and diameter and volume and volume.metres3:
        for name, spelled in (("ft", "feet"), ("m", "meters")):
            metres3 = math.pi / 4 * diameter**2 * length * LENGTH_METRES[name] ** 3
            if off(metres3, volume.metres3) <= CLOSES:
                unit, words = name, f"The file gives no unit. In {spelled}, the {long.lower()} and diameter reproduce the recorded volume of {said(volume.value, volume.unit)}."
    ratio, across = of.number("length_to_diameter", "input"), of.length("Diameter")
    if unit is None and of.bare(long) and length and ratio and across and off(ratio * across.value, length) <= CLOSES:
        unit, words = across.unit, f"The file gives no unit. This value equals the recorded length-to-diameter ratio, {ratio:g}, times the diameter, which is in {across.unit}."
    if of.package and of.bare("Wall thickness") and (unit == "ft" or same_unit(getattr(of.value(long), "unit", "")) == "ft"):
        steel = _vessel_weighs(diameter, length, of.number("Wall thickness"), of.number("Weight"))
        if steel:
            inches, wall_words = "in", (f"The file gives no unit. In inches, this wall thickness reproduces the recorded weight in pounds at BioSTEAM's density for {steel}.")
    body = ScaleBody(key="shell", label="Shell", length=of.length(long, unit, words),
                     diameter=of.length("Diameter", unit, words), wall=of.length("Wall thickness", inches, wall_words))
    out.data.bodies.append(body)
    out.dims.append((long, "Diameter"))
    uid = of.unit.id
    unread = [humanised(n) for n in (long, "Diameter", "Wall thickness") if of.bare(n) and of.length(n, unit if n != "Wall thickness" else inches) is None]
    if unread:
        out.missing.append(("Units", f"The file gives {', '.join(unread).lower()} for {uid} without units. The units could not be determined from the other recorded values."))
    if body.length is None and body.diameter is None and not unread:
        holds = [_held_words(held, what) for what in ("volume", "area") if (held := _results(of, what))] + (["a material"] if out.materials else [])
        out.missing.append(("Shape", f"For {uid}, the file gives {', '.join(holds[:-1]) + ' and ' if holds[1:] else ''}{holds[-1]}, but no height, length or diameter." if holds
                            else f"The file has no size or material for {uid}."))
    elif body.wall is None and not unread:
        out.missing.append(("Wall", f"The file has no wall thickness for {uid}."))
    if body.length is not None or body.diameter is not None:
        out.missing.append(("Internals", f"The file does not describe the internals of {uid}."))


def _exchanger(of: _Of, out: Sizes) -> None:
    uid = of.unit.id
    out.data.shape = "exchanger"
    area, tubes = of.value("Area"), of.length("Total tube length") or of.length("Tube length")
    if area is not None and number(area.value):
        out.data.area = ScaleSaid(value=_with_unit(area.value, area.unit), ref=area.ref)
    out.data.shells = of.said("N_shells", "input")
    out.data.bodies.append(ScaleBody(key="tubes", label="Tubes", length=tubes))
    out.dims.append(("Total tube length",) if of.value("Total tube length") else ("Tube length",))
    has = " and ".join(w for w, held in (("a heat transfer area", out.data.area), ("a tube length", tubes)) if held)
    out.missing.append(("Shell and tubes", (
        f"For {uid}, the file gives {has}, but no shell diameter, tube diameter, wall thickness or tube count." if has
        else f"The file has no heat transfer area, tube length or shell size for {uid}.")))
    if of.bare("Total tube length"):
        out.missing.append(("Tube length", f"The file gives {of.number('Total tube length'):g} without a unit. The unit could not be determined from the other recorded values."))


# ── materials and streams ───────────────────────────────────────────────


def _materials(of: _Of) -> list[ScaleMaterial]:
    """The materials the file names for a unit. An exchanger's is written shell over tubes."""
    out: list[ScaleMaterial] = []
    for name, part, group in (("vessel_material", "Vessel", "input"), ("tray_material", "Trays", "input"), ("material", "Body", "input"),
                              ("Material", "Body", "result")):
        held = of.said(name, group)
        if held is None or number(held.value) is not None:
            continue
        parts = [p.strip() for p in held.value.split("/") if p.strip()]
        if name == "material" and len(parts) == 2:
            out += [ScaleMaterial(part=p, name=said_[:1].upper() + said_[1:], ref=held.ref) for p, said_ in zip(("Shell", "Tubes"), parts)]
        else:
            out.append(ScaleMaterial(part=part, name=held.value.strip(), ref=held.ref))
    return out


def _cut(of: _Of, stream: str) -> tuple[str, str] | None:
    """Which end of a column a product leaves, by the share of the light key the column was asked for there."""
    keys = _dict(of.unit.raw.get("design_input_specs")).get("LHK")
    s = of.read.streams[stream]
    if not of.package or not isinstance(keys, list) or len(keys) != 2:
        return None

    def moles(name: str) -> float:
        share = s.fractions.get(name, 0.0)
        mass = of.read.molar_mass.get(name)
        return share if s.basis == "mol" else share / mass if mass else 0.0

    light, heavy = moles(keys[0]), moles(keys[1])
    if light + heavy <= 0:
        return None
    for name, end, words in (("y_top", "top", "distillate"), ("x_bot", "bottom", "bottoms product")):
        asked = of.number(name, "input")
        if asked and off(light / (light + heavy), asked) <= SAME_CUT:
            return end, f"The {words}. Its {keys[0]} fraction, counting only {keys[0]} and {keys[1]}, matches the value set for the column."
    return None


def feed_place(of: _Of) -> tuple[float, str] | None:
    """How far down a column its feed comes in, by the stage the package puts it on: it counts them from the top."""
    at, of_all = of.number("Theoretical feed stage"), of.number("Theoretical stages")
    if not of.package or not at or not of_all or not 0 < at <= of_all:
        return None
    words = f"The file puts the feed on theoretical stage {at:g} of {of_all:g}, counted from the top"
    if of.value("Rectifier height") is not None:
        return 1.0, f"{words}, where the column is divided."
    return (at - 0.5) / of_all, f"{words}."


def nozzles(read: Read, unit: Unit) -> list[ScaleNozzle]:
    """The streams at a unit. The file gives none a height or a bore."""
    of = _Of(read, unit)
    out = []
    place = feed_place(of)
    for direction, keys in (("in", unit.ins), ("out", unit.outs)):
        for k in keys:
            s = read.streams[k]
            got = _cut(of, k) if direction == "out" else None
            out.append(ScaleNozzle(ref=f"stream:{k}", label=s.id or k, direction=direction, phases=s.phases,  # type: ignore[arg-type]
                                   end=got[0] if got else None, down=place[0] if place and direction == "in" else None,  # type: ignore[arg-type]
                                   words=got[1] if got else place[1] if place and direction == "in" else None))
    return out


def sizes_of(read: Read, uid: str) -> Sizes:
    """What the record says about one unit's build."""
    unit = read.units[uid]
    of = _Of(read, unit)
    out = Sizes(uid, VesselData(view="vessel", shape="other"), materials=_materials(of))
    symbol = next((u.symbol for u in read.sheet.units if u.id == uid), "")
    if of.value("Rectifier height") is not None or (of.value("Height") is not None and of.value("Actual stages") is not None):
        _column(of, out)
    elif unit.cls.startswith("HX") or symbol in ("exchanger", "heater", "condenser"):
        _exchanger(of, out)
    else:
        _vessel(of, out)
        areas = _results(of, "area")
        if areas:
            out.data.area = ScaleSaid(value=_with_unit(areas[0].value, areas[0].unit), ref=areas[0].ref)
            out.data.shape = "vessel" if out.data.volume or out.data.bodies[0].length else "other"
    named = {m.part: m for m in out.materials}
    main = named.get("Vessel") or named.get("Shell") or named.get("Body")
    out.data.material = ScaleSaid(value=main.name, ref=main.ref) if main else None
    out.data.nozzles = nozzles(read, unit)
    out.stated = not any(x.words for b in out.data.bodies for x in (b.length, b.diameter, b.wall) if x)
    return out


# ── every unit ──────────────────────────────────────────────────────────


def _stated_dims(of: _Of, sizes: Sizes) -> list[list[str]]:
    """The refs of each body's dimensions the file writes, with a unit or without one."""
    return [[v.ref for n in names if (v := of.value(n)) and (number(v.value) or 0) > 0] for names in sizes.dims]


def _governing(of: _Of, data: VesselData, dims: list[list[str]]) -> list[str]:
    """The refs of a unit's governing size: the first of these the record states."""
    lengths = [ref for body in dims for ref in body]
    column = lengths if data.shape == "column" else []
    area = [data.area.ref] if data.area and data.area.ref else []
    exchange = area if data.shape == "exchanger" else []
    volume = [data.volume.ref] if data.volume and data.volume.ref else []
    # the package costs pumps and packaged units by these
    rating = [v.ref for name in ("Power", "Flow rate") if of.number(name) is not None and (v := of.value(name))]
    return column or exchange or volume or lengths or area or rating[:1]


def plant_sizes(read: Read) -> list[UnitSize]:
    """The size, count and material of every unit, in the sheet's order."""
    out = []
    for unit in read.sheet.units:
        of, sizes = _Of(read, read.units[unit.id]), sizes_of(read, unit.id)
        data, dims = sizes.data, _stated_dims(of, sizes)
        # a tube bundle is no reactor, shell or column
        sized = 0 if data.shape == "exchanger" else sum(1 for body in dims if body)
        count = (of.said("Number of reactors") or data.shells or of.said("N_columns", "input")
                 or (ScaleSaid(value=str(sized)) if sized else None))
        out.append(UnitSize(unitId=unit.id, size=_governing(of, data, dims), count=count, material=data.material))
    return out
