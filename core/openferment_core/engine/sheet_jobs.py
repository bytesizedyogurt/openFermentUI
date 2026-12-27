"""What job each unit of a sheet does in making the product, in one word of a
short fixed list, so a drawing can stand it under a plant's published step
that does the same job (docs/api/runs.md, A model before any project).

    feed         takes the feedstock in
    prepare      mills, mixes, cooks or clears it
    pretreat     opens fibre so that enzymes can reach it
    hydrolyse    frees sugar with enzymes
    ferment      turns sugar to product
    separate     takes the product out and dries it
    product      stores and sends the product
    coproduct    makes something else of what is left
    supply       steam, power, water, air and what is done with waste

A unit whose own type says its job has it (`_SAID`, and its symbol). The rest,
the pumps, mixers, tanks and exchangers between them, take the job of the
nearest such unit in their own area, by the streams that join them, the one
downstream first, else what their area is mostly for. The word is a reading of names and connections by openFerment:
no record states it, and no run reads it.
"""
from __future__ import annotations

import re
from collections import Counter, deque

from ..models import FlowsheetSheet, ProcessJob

# Read in order over a unit's type; the first that matches stands.
_SAID: tuple[tuple[str, ProcessJob], ...] = (
    (r"waste|\bcip\b|plant air|air distribution|fire water|cooling tower|chilled|boiler|turbogenerator|process water", "supply"),
    (r"pretreat|oligomer|blowdown|ammonia addition", "pretreat"),
    (r"ferment|seed", "ferment"),
    (r"saccharif|hydrolysis", "hydrolyse"),
    (r"distillation|molecular sieve", "separate"),
    (r"ddgs|dryer|crude oil", "coproduct"),
    (r"^cleaning|crush|shred|mill|cook|liquef|slurry|clarif", "prepare"),
)
_SYMBOLS: dict[str, ProcessJob] = {
    "feed-handling": "feed", "mill": "prepare", "clarifier": "prepare", "fermentor": "ferment", "seed-train": "ferment",
    "column": "separate", "sieve": "separate", "dryer": "coproduct", "boiler": "supply", "cooling-tower": "supply", "chiller": "supply",
    "water-package": "supply", "package": "supply", "digester": "supply", "aeration": "supply", "membrane": "supply",
}


def _reach(starts: set[str], step: dict[str, list[str]]) -> set[str]:
    seen, queue = set(starts), deque(starts)
    while queue:
        for n in step[queue.popleft()]:
            if n not in seen:
                seen.add(n)
                queue.append(n)
    return seen


def jobs_of(sheet: FlowsheetSheet) -> dict[str, ProcessJob]:
    """The job of every unit of a sheet, by its id."""
    units = {u.id: u for u in sheet.units}
    closing = {k for r in sheet.recycles for k in r.closing}
    down: dict[str, list[str]] = {u: [] for u in units}
    up: dict[str, list[str]] = {u: [] for u in units}
    for s in sheet.streams:
        if s.source in units and s.sink in units and s.source != s.sink and s.key not in closing:
            down[s.source].append(s.sink)
            up[s.sink].append(s.source)

    out: dict[str, ProcessJob] = {}
    for u in sheet.units:
        said = next((job for pattern, job in _SAID if re.search(pattern, u.type.lower())), None)
        job = said or _SYMBOLS.get(u.symbol)
        if job is not None:
            out[u.id] = job
    main = sheet.mainRoute.streamKeys if sheet.mainRoute else []
    # The unit the feedstock comes into takes it in, whatever it is called.
    first = next((s.sink for k in main[:1] for s in sheet.streams if s.key == k and s.source is None), None)
    if first in units:
        out[first] = "feed"

    at = {job: {u for u, j in out.items() if j == job} for job in ("ferment", "separate")}
    before = _reach(at["ferment"], up)
    toward_column = _reach(at["separate"], up)
    for u in sheet.units:
        if u.id in out:
            continue
        # A store the product or its denaturant stands in, past the last column.
        if u.symbol == "storage-tank" and at["separate"] and u.id not in before and u.id not in toward_column:
            out[u.id] = "product"
        elif u.symbol == "evaporator":
            out[u.id] = "prepare" if u.id in before else "coproduct"

    told = dict(out)
    areas = {u.id: u.area for u in sheet.units}

    # What an area is mostly for, where no stream inside it leads to a unit that says.
    mostly = {a.id: Counter(told[u] for u in a.unitIds if u in told).most_common(1) for a in sheet.areas}

    def nearest(start: str, within: bool) -> ProcessJob | None:
        seen, queue = {start}, deque([start])
        while queue:
            here = queue.popleft()
            for n in (*down[here], *up[here]):
                if n in seen or (within and areas[n] != areas[start]):
                    continue
                if n in told:
                    return told[n]
                seen.add(n)
                queue.append(n)
        return None

    for u in sheet.units:
        if u.id not in out:
            out[u.id] = nearest(u.id, True) or next((j for j, _ in mostly.get(u.area, [])), None) or nearest(u.id, False) or "supply"
    return out
