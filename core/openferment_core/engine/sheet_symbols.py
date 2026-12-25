"""Which drawing symbol a unit operation takes on the sheet, read from the
simulator's class, the unit's type in words and its cost items; `unknown`
when none of them says. A symbol says what kind of equipment a unit is and
nothing of its construction."""
from __future__ import annotations

import re

# The simulator's classes whose words alone would mislead.
_CLASSES = {
    "FeedStockHandling": "feed-handling", "HXprocess": "exchanger", "HeatExchangerNetwork": "package",
    "PretreatmentReactorSystem": "reactor", "ContinuousPresaccharification": "reactor",
    "SaccharificationAndCoFermentation": "fermentor", "MembraneBioreactor": "membrane", "FireWaterTank": "water-package",
    "ProcessWaterCenter": "water-package", "WastewaterSystemCost": "package", "CIPpackage": "package",
    "AirDistributionPackage": "package", "ChilledWaterPackage": "chiller",
}
# Read in order over the class and the type; the first that matches stands.
_WORDS = (
    (r"seed ?train", "seed-train"), (r"anaerobic|digester", "digester"), (r"aerobic|aeration|aerat", "aeration"),
    (r"boiler|turbogenerator", "boiler"), (r"cooling ?tower", "cooling-tower"), (r"chill", "chiller"),
    (r"scrubber|absorber|stripper", "scrubber"), (r"evaporator", "evaporator"), (r"molecular ?sieve|adsorp", "sieve"),
    (r"distillation|column", "column"), (r"flash", "flash"), (r"condenser", "condenser"),
    (r"heat ?exchanger|hxutility|hxprocess", "exchanger"), (r"centrifuge", "centrifuge"), (r"clarifier|settler|thickener", "clarifier"),
    (r"membrane|reverse ?osmosis|ultrafilt|nanofilt", "membrane"), (r"filter|filtration", "filter"),
    (r"dryer|dryin", "dryer"), (r"screen", "screen"), (r"mill|shredder|crush|grind", "mill"),
    (r"conveyor|conveying|belt", "conveyor"), (r"silo|hopper|bin\b", "silo"), (r"ferment", "fermentor"),
    (r"pump", "pump"), (r"compressor|blower|\bfan\b|turbine", "compressor"), (r"mixer", "mixer"), (r"splitter", "splitter"),
    (r"mix ?tank|agitat", "agitated-tank"), (r"storage|hold ?tank|beer ?tank", "storage-tank"), (r"tank|vessel", "tank"),
    (r"separator|cyclone|magnet", "separator"), (r"reactor|reaction|digestion|saccharif|hydrolysis", "reactor"),
    (r"feed ?stock", "feed-handling"), (r"package|system", "package"),
)


def symbol_of(cls: str, said: str, cost_items: set[str], duty: float | None, ins: list[list[str]], outs: list[list[str]]) -> str:
    if cls in _CLASSES:
        return _CLASSES[cls]
    words = f"{re.sub(r'(?<=[a-z])(?=[A-Z])', ' ', cls)} | {said}".lower()
    found = next((s for pattern, s in _WORDS if re.search(pattern, words)), "unknown")
    if found in ("tank", "storage-tank") and any("agitator" in c.lower() for c in cost_items):
        return "agitated-tank"
    if found == "exchanger" and duty:
        if duty > 0:
            return "heater"
        gas_in, liquid_out = any("g" in p for p in ins), bool(outs) and all(p == ["l"] for p in outs)
        if gas_in and liquid_out:
            return "condenser"
    return found
