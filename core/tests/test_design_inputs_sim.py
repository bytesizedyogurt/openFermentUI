"""A design input's unit held to what BioSTEAM computes with it, in the real
worker (workers/design_inputs.py; docs/api/runs.md, Design inputs).

Marked `sim`. openFerment's cellulosic ethanol flowsheet is solved twice with
the tray spacings of its two ethanol columns set to different values, and
each column's kept height is worked out again from the spacing in
millimetres, by the package's own function read from its file and never
imported, with the package's 3.28 feet to the metre. The weir follows its
share of the spacing and the wall stays. A value no column can have never
reaches the solver through the service, and the worker refuses it by itself.
"""
from __future__ import annotations

import ast
import re
from importlib.metadata import distribution
from pathlib import Path

import pytest

from conftest import TEST_PROJECT
from openferment_core import proforma
from openferment_core.engine import library, runs, scales, sheet, simulator
from openferment_core.models import LENGTH_METRES, Override
from openferment_core.workers import WorkerError

pytestmark = pytest.mark.sim

FLOWSHEET = "cellulosic_ethanol_v0"
COLUMNS = ("D402", "D403")
# What the numbers are held to: the arithmetic of ten kept digits, in metres.
CLOSE = 1e-6


@pytest.fixture(scope="module")
def warm():
    proforma.start(background=False)
    assert proforma.status()["status"] == "ready", proforma.status()


def source(path: str) -> str:
    return Path(str(distribution("biosteam").locate_file(path))).read_text(encoding="utf-8")


@pytest.fixture(scope="module")
def tower_height():
    """BioSTEAM's compute_tower_height, from its file: millimetres and a count to metres."""
    tree = ast.parse(source("biosteam/units/design_tools/column_design.py"))
    found = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == "compute_tower_height")
    found.decorator_list = []  # numba compiles it for speed; the arithmetic is the body's
    held: dict = {}
    exec(compile(ast.Module([found], []), "column_design.py", "exec"), held)  # noqa: S102: the pinned package's own function
    return held["compute_tower_height"]


def person(key: str, value: float) -> Override:
    return Override(scope=f"library:{FLOWSHEET}", key=key, value=value, by="Ada Moreno", at="2026-12-01T08:00:00Z")


def solved(**spacing: float):
    return runs.run(FLOWSHEET, None, [person(f"unit.{uid}.tray_spacing", mm) for uid, mm in spacing.items()], by="Ada Moreno").run


# How BioSTEAM writes a column's height: the stages of the part, less the ends that have no spacing, and the feet it
# takes for a metre.
RELATION = re.compile(r"Design\['((?:Rectifier |Stripper )?)[Hh]eight'\] = H\w* = design\.compute_tower_height\(TS, [RS]stages(?:\+Sstages)?-(\d)\) \* ([\d.]+)")


def test_two_columns_heights_follow_their_spacing_in_millimetres(warm, tower_height):
    relation = {part.strip(): (int(ends), float(feet)) for part, ends, feet in RELATION.findall(source("biosteam/units/distillation.py"))}
    assert set(relation) == {"", "Rectifier", "Stripper"}, "one shell, or two for a column the package divides"
    # The two columns move the other way about, and one is set to half a millimetre: each follows its own.
    given = [{"D402": 450, "D403": 500}, {"D402": 500, "D403": 450.5}]
    drawn = [(g, solved(**g)) for g in given]
    for spacing, run in drawn:
        held, _ = sheet.read(run.sff.recordId, project_id=TEST_PROJECT)
        for uid in COLUMNS:
            def at(ref: str):
                return held.values.get(f"unit:{uid}:{ref}")

            assert (at("input.tray_spacing").value, at("input.tray_spacing").unit) == (spacing[uid], "mm")
            assert at("input.weir_height").unitBasis.noun == "of the tray spacing"
            ladder = scales.scales(run.sff.recordId, f"unit:{uid}", project_id=TEST_PROJECT)
            bodies = {b.label: b for b in next(s.data.bodies for s in ladder.stops if s.id == "vessel")}
            parts = [""] if at("result.Actual stages") else ["Rectifier", "Stripper"]
            assert len(bodies) == len(parts)
            for part in parts:
                named = f"{part} " if part else ""
                (ends, feet), stages = relation[part], at(f"result.{named or 'Actual '}stages").value
                height = at(f"result.{f'{part} height' if part else 'Height'}")
                metres = tower_height(spacing[uid], stages - ends)
                assert height.unit == "ft" and height.value == pytest.approx(metres * feet, rel=1e-9)
                body = bodies[part or "Shell"]
                # A recorded foot is 0.3048 m, and the package wrote 3.28 of them for a metre.
                assert body.length.metres == pytest.approx(metres * feet * LENGTH_METRES["ft"], abs=CLOSE) and body.trays == stages - ends
                assert body.spacing.metres == pytest.approx(spacing[uid] / 1000, abs=CLOSE)
                assert body.weir.metres == pytest.approx(at("input.weir_height").value * spacing[uid] / 1000, abs=CLOSE)
    walls = {sheet.read(r.sff.recordId, project_id=TEST_PROJECT)[0].values["unit:D402:result.Wall thickness"].value for _, r in drawn}
    assert len(walls) == 1, "D402's wall is a catalogue thickness, and these two spacings leave it as it is"
    assert not any(runs.report(run.id).parameters.impossible for _, run in drawn)


def test_a_count_a_zero_and_an_open_unit_are_each_read_as_what_they_are(warm):
    specs = {s.key: s for s in library.parameters(FLOWSHEET).specs}
    count = next(s for k, s in specs.items() if k.endswith(".N_shells"))
    drop = next(s for k, s in specs.items() if k.endswith(".dP0"))
    open_ = next(s for k, s in specs.items() if k.endswith(".furnace_pressure"))
    assert (count.unit, count.unitBasis.noun, count.limits.whole) == ("", "shells", True)
    assert (drop.unit, drop.unitBasis.source, drop.limits) == ("Pa", "engine", None), "no pressure drop is a pressure drop of zero"
    assert (open_.unit, open_.unitBasis.source, open_.limits) == ("", "open", None)
    held = {v.key: v.value for v in library.parameters(FLOWSHEET).values}
    assert held[drop.key] == 0 and library.limits_check(drop, 0) is None and library.limits_check(count, 0)


@pytest.mark.parametrize("value", [0, -450])
def test_an_impossible_spacing_never_reaches_the_solver(warm, monkeypatch, value):
    asked: list[str] = []
    real = simulator.call
    monkeypatch.setattr(simulator, "call", lambda op, args: (asked.append(op), real(op, args))[1])
    for uid in COLUMNS:
        with pytest.raises(library.LibraryRefused, match=f"{uid} tray spacing is {value} mm, and it has to be above zero"):
            solved(**{uid: value})
    assert "library_run" not in asked


def test_the_worker_refuses_an_impossible_value_by_itself(warm):
    """A caller that reaches the worker with no service before it meets the same table."""
    args = {"plant": FLOWSHEET, "configuration": None, "digits": library.DIGITS}
    for key, value, said in (("unit.D402.tray_spacing", 0, "is 0 mm, and it has to be above zero"),
                             ("unit.D403.weir_height", 1, "is 1, and it has to be above 0 and below 1"),
                             ("unit.H401.N_shells", 1.5, "is 1.5, and it has to be a whole number, one or more")):
        with pytest.raises(WorkerError, match=re.escape(f"{key} {said}")):
            simulator.call("library_run", {**args, "overrides": {key: value}})
