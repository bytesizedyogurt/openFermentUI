"""The outline a unit is drawn with where its record gives a volume, an area or a
motor and leaves the outline out (docs/api/runs.md, A model before any project;
ADR-022).

Three rules, each a drawing convention with its note. None of them is a size of a plant: a rule's result goes to a
picture alongside the sentence that says so, and no run, scenario or record reads it. A unit whose record states its
diameter and its length is drawn from those and needs no rule.

    vessel      the recorded volume, in a cylinder half again as tall as wide
    exchanger   the recorded tube length, and a shell as wide as the recorded
                area needs with tubes of one bore set in triangles
    pump        one of three pictures, chosen by the recorded motor
"""
from __future__ import annotations

import math
import re

from ..models import LENGTH_METRES, PreviewDrawing, SheetValue
from .scale_sizes import Sizes
from .sheet import Read, number

# A drawing's own proportions. How much taller than wide a vessel of unstated outline is drawn.
TALL = 1.5
# The tube an exchanger is drawn with: 19 mm outside, a common size, and the space from tube to tube over it.
TUBE, PITCH = 0.019, 1.25
# The three pictures of a pump: the largest motor each serves, in hp, and how long and how wide it is drawn, in metres.
PUMPS = (("small", 10.0, 0.9, 0.35), ("middle", 100.0, 1.6, 0.6), ("large", math.inf, 2.6, 0.95))
_AREA = {"m2": 1.0, "m^2": 1.0, "ft2": LENGTH_METRES["ft"] ** 2, "ft^2": LENGTH_METRES["ft"] ** 2}
_SPELLED = {"m^3": "m³", "m3": "m³", "ft^3": "ft³", "ft3": "ft³", "m^2": "m²", "m2": "m²", "ft^2": "ft²", "ft2": "ft²"}


def _written(value: object, unit: str) -> str:
    """A recorded number as a sentence says it, to four figures."""
    n = number(value) or 0.0
    n = round(n, 3 - math.floor(math.log10(abs(n)))) if n else n
    return f"{n:,.10g} {_SPELLED.get(unit, unit)}".strip()


def _results(read: Read, uid: str) -> dict[str, SheetValue]:
    """A unit's results by the name the file gives them."""
    head = f"unit:{uid}:result."
    return {ref.removeprefix(head): v for ref, v in read.values.items() if ref.startswith(head) and number(v.value)}


def _several(held: dict[str, SheetValue]) -> tuple[int, str]:
    """How many of a vessel the record counts, and the words for it."""
    for name, v in held.items():
        what = re.fullmatch(r"number of (reactors|vessels|tanks)", name, re.IGNORECASE)
        n = number(v.value)
        if what and n and n > 1:
            return int(n), f" The record counts {int(n):,} {what[1].lower()}, and one is drawn."
    return 1, ""


def _effects(read: Read, uid: str) -> int:
    """How many effects an evaporator boils in, by the pressures the record lists. BioSTEAM adds the volume of each
    effect's vessel into the one it records."""
    at = read.values.get(f"unit:{uid}:input.P")
    kind = next((u.type for u in read.sheet.units if u.id == uid), "")
    return len(str(at.value).split(",")) if at is not None and at.value is not None and "multi-effect" in kind.lower() else 1


def drawing(read: Read, uid: str, sizes: Sizes) -> PreviewDrawing | None:
    """The outline a rule gives a unit, or none where the record states one or says too little."""
    data, body = sizes.data, sizes.main
    held = _results(read, uid)
    motor = next((v for name, v in held.items() if name.lower() == "motor size" and v.unit == "hp"), None)
    symbol = next((u.symbol for u in read.sheet.units if u.id == uid), "")
    if body is not None and body.diameter and body.length:
        return None
    if symbol == "pump" and motor is not None:
        size, _, long, wide = next(p for p in PUMPS if (number(motor.value) or 0.0) <= p[1])
        return PreviewDrawing(family="pump", diameter=wide, length=long, lying=True, derived=["diameter", "length"], size=size, refs=[motor.ref],
                              words=f"One of three drawings, chosen by its recorded motor size of {_written(motor.value, motor.unit)}. The record states no size of the pump itself.")
    if data.shape == "exchanger":
        area = next((v for name, v in held.items() if name.lower() == "area" and v.unit in _AREA), None)
        if area is None or body is None or body.length is None or body.length.ref is None:
            return None
        tubes = max(1, round((number(area.value) or 0.0) * _AREA[area.unit] / (math.pi * TUBE * body.length.metres)))
        across = max(PITCH * TUBE, math.sqrt(4 / math.pi * tubes * math.sqrt(3) / 2) * PITCH * TUBE)
        return PreviewDrawing(family="exchanger", diameter=across, length=body.length.metres, lying=True, derived=["diameter"], tubes=tubes, refs=[body.length.ref, area.ref],
                              words=f"Tubes at their recorded length of {_written(body.length.value, body.length.unit)}. The shell's width follows from the recorded area of "
                                    f"{_written(area.value, area.unit)} at a tube of {TUBE * 1000:g} mm, drawn as one shell. The record states no width.")
    volume = data.volume
    if body is None and data.shape == "vessel" and volume is not None and volume.metres3:
        across = (4 * volume.metres3 / (math.pi * TALL)) ** (1 / 3)
        count, more = _several(held)
        if (effects := _effects(read, uid)) > 1:
            more = f" That volume is the sum over {effects} effects, and one vessel of the whole of it is drawn.{more}"
        called = read.values[volume.ref].label.lower() if volume.ref in read.values else "volume"
        return PreviewDrawing(family="vessel", diameter=across, length=TALL * across, lying=False, derived=["diameter", "length"], count=count, refs=[volume.ref] if volume.ref else [],
                              words=f"Drawn from its recorded {called} of {_written(volume.value, volume.unit)} at a height one and a half times its width. "
                                    f"The record states no diameter.{more}")
    return None
