"""General reference sizes for the views wider and finer than a record
(docs/api/sff.md, Scales): the standard atmosphere, Earth, the distance to the
Sun, an outline of the land, and the crystal arrangement of a material a
record may name.

Every number stands in `scale_references.json` with the source it was read at,
its address and the day it was read. Each is a definition, a standard or an
entry of an open database, the same for every project, and none is a value of
a plant. `REFERENCES` holds them by key, and a ref `reference:<key>` names one.
"""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

DATA = Path(__file__).with_suffix(".json")
INDEPENDENT = "General reference, independent of this project."


@dataclass(frozen=True)
class ReferenceFeature:
    """A size inside a reference, with where it was read when that is
    another page than the entry's own."""

    key: str
    label: str
    metres: float
    words: str
    sourceUrl: str | None = None


@dataclass(frozen=True)
class Reference:
    """One entry. `metres` is the length its view spans, or None for an entry
    that is drawn on another (the outline of the land on Earth), and
    `measures` the words for what that length runs between; `read` the day its
    source was opened; `more` what one view draws and no other entry has (a
    crystal's sites)."""

    key: str
    label: str
    view: str
    metres: float | None
    source: str
    sourceUrl: str
    read: str
    words: str
    measures: str = "{length} across."
    features: tuple[ReferenceFeature, ...] = ()
    more: dict[str, Any] = field(default_factory=dict)


def geometric(geopotential: float, radius: float) -> float:
    """A geopotential height as a height above sea level, by the relation the
    U.S. Standard Atmosphere, 1976 uses: Z = r H / (r - H)."""
    return radius * geopotential / (radius - geopotential)


def _feature(raw: dict[str, Any], entry: dict[str, Any]) -> ReferenceFeature:
    metres = raw["metres"] if "metres" in raw else geometric(raw["geopotentialMetres"], entry["earthRadiusMetres"])
    return ReferenceFeature(raw["key"], raw["label"], float(metres), raw["words"], raw.get("sourceUrl"))


def _entries() -> dict[str, Reference]:
    doc = json.loads(DATA.read_text(encoding="utf-8"))
    named = {"key", "label", "view", "metres", "source", "sourceUrl", "words", "measures", "features"}
    return {e["key"]: Reference(
        key=e["key"], label=e["label"], view=e["view"], metres=None if e["metres"] is None else float(e["metres"]),
        source=e["source"], sourceUrl=e["sourceUrl"], read=e.get("read", doc["read"]), words=e["words"], measures=e.get("measures", Reference.measures),
        features=tuple(_feature(f, e) for f in e["features"]),
        more={k: v for k, v in e.items() if k not in named}) for e in doc["entries"]}


REFERENCES: dict[str, Reference] = _entries()


def crystal_of(material: str) -> Reference | None:
    """The typical crystal arrangement of a material a record names, or None
    where no entry speaks for it."""
    said = " ".join(material.lower().split())
    return next((r for r in REFERENCES.values() if said in r.more.get("materials", ())), None)
