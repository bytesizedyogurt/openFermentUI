"""The three plants the first screen draws, each built once in the real worker
at the library's own values (engine/preview.py; ADR-022): legible as a sheet,
sorted into jobs, and with a size for what a layout draws."""
from __future__ import annotations

from collections import Counter

import pytest

from openferment_core import proforma
from openferment_core.engine import preview

pytestmark = pytest.mark.sim

# The jobs each plant has a unit for. No number of a plant's own stands here.
JOBS = {
    "corn": {"feed", "prepare", "ferment", "separate", "product", "coproduct", "supply"},
    "sugarcane": {"feed", "prepare", "ferment", "separate", "product", "supply"},
    "cornstover": {"feed", "pretreat", "hydrolyse", "ferment", "separate", "product", "supply"},
}


# How many units of each plant are drawn to a size: from a recorded outline, and by each drawing rule. They are counts of
# what openFerment draws, watched so that a change of the package or of a rule shows itself here.
DRAWN = {
    "corn": {"recorded": 3, "vessel": 22, "exchanger": 8, "pump": 19},
    "sugarcane": {"recorded": 2, "vessel": 11, "exchanger": 6, "pump": 9},
    "cornstover": {"recorded": 3, "vessel": 6, "exchanger": 3, "pump": 5},
}


@pytest.fixture(scope="module", autouse=True)
def built(tmp_path_factory):
    proforma.start(background=False)
    assert proforma.status()["status"] == "ready", proforma.status()
    kept, preview.root = preview.root, lambda: tmp_path_factory.getbasetemp() / "library-preview"
    yield
    preview.root = kept


@pytest.mark.parametrize("plant", sorted(JOBS))
def test_a_plant_the_first_screen_draws_is_built_sorted_and_sized(plant):
    key = preview._asked(plant, None)
    preview._build(key)
    got = preview.preview(plant)
    assert got.status == "ready", got.words
    units = {u.id: u for u in got.sheet.units}
    assert set(got.jobs) == set(units) and set(got.jobs.values()) == JOBS[plant]
    route = [got.jobs[u] for u in got.sheet.mainRoute.unitIds]
    assert route[0] == "feed" and route.index("ferment") < len(route) - 1 - route[::-1].index("separate")
    for u in units.values():
        if u.symbol == "fermentor" and "ferment" in u.type.lower():
            assert got.jobs[u.id] == "ferment", u.id
        if u.symbol == "column":
            assert got.jobs[u.id] == "separate", u.id
    columns = {s.unitId: s for s in got.sizes if units[s.unitId].symbol == "column"}
    assert columns and all(s.diameter.metres > 0 and s.length.metres > s.diameter.metres and s.lying is False for s in columns.values())
    drawn = Counter("recorded" if s.diameter and s.length else s.drawing.family for s in got.sizes if s.drawing or s.diameter and s.length)
    assert drawn == DRAWN[plant]
    ladder = preview.ladder(plant, None, f"unit:{next(iter(columns))}")
    assert {"construction"} <= {s.path for s in ladder.stops}
