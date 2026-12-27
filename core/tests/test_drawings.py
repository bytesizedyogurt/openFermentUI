"""The outline a drawing rule gives a unit whose record leaves one out
(engine/drawings.py): each rule gives its recorded value back, says itself, and
steps aside where the record states the outline. Every number is a PLACEHOLDER,
round and invented."""
from __future__ import annotations

import math

import pytest

from openferment_core.engine import drawings, sheet
from openferment_core.engine.scale_sizes import sizes_of
from openferment_core.models import LENGTH_METRES

from test_scales import built, unit
from test_sff import PROJECT, toolkit  # noqa: F401
from test_sheet import kept


def pump(uid: str, motor: float | None) -> dict:
    said = {} if motor is None else {"Motor size": motor}
    return {"id": uid, "unit_type": "Pump", "design_simulation_method": "Pump on x", "design_results": said, "quantity_units_for_design_results": dict.fromkeys(said, "hp")}


@pytest.fixture
def drawn(toolkit):  # noqa: F811
    def of(doc: dict):
        read, _ = sheet.read(kept(doc), project_id=PROJECT)
        return lambda uid: drawings.drawing(read, uid, sizes_of(read, uid))

    return of


def test_a_vessel_holds_its_recorded_volume_and_says_its_proportion(drawn):
    got = drawn(built())("T2")
    assert got.family == "vessel" and got.lying is False and got.length == pytest.approx(got.diameter * drawings.TALL)
    assert math.pi / 4 * got.diameter**2 * got.length == pytest.approx(50.0)
    assert got.derived == ["diameter", "length"] and got.refs == ["unit:T2:result.Total volume"]
    assert "total volume of 50 m³" in got.words and "one and a half times its width" in got.words and "states no diameter" in got.words


def test_a_recorded_outline_needs_no_rule(drawn):
    of = drawn(built())
    assert of("T1") is None and of("D1") is None and of("G1") is None


def test_an_exchanger_keeps_its_length_and_its_tubes_give_the_area_back(drawn):
    got = drawn(built())("X1")
    foot = LENGTH_METRES["ft"]
    assert got.family == "exchanger" and got.lying and got.length == pytest.approx(20 * foot) and got.derived == ["diameter"]
    one = math.pi * drawings.TUBE * got.length
    assert abs(got.tubes * one - 40 * foot**2) <= one and got.diameter > drawings.TUBE
    assert "recorded length of 20 ft" in got.words and "tube of 19 mm" in got.words
    assert got.refs == ["unit:X1:result.Total tube length", "unit:X1:result.Area"]


def test_a_length_or_an_area_with_no_unit_draws_nothing(drawn):
    assert drawn(built(bare=True))("X1") is None
    doc = built()
    unit(doc, "T2")["quantity_units_for_design_results"] = {"Total volume": ""}
    assert drawn(doc)("T2") is None


def test_a_pump_is_one_of_three_by_its_motor(drawn):
    doc = built()
    doc["units"] += [pump("PU1", 5.0), pump("PU2", 60.0), pump("PU3", 400.0), pump("PU4", None)]
    of = drawn(doc)
    assert [of(u).size for u in ("PU1", "PU2", "PU3")] == ["small", "middle", "large"] and of("PU4") is None
    assert of("PU1").length < of("PU2").length < of("PU3").length
    assert "One of three drawings" in of("PU2").words and "60 hp" in of("PU2").words


def test_one_of_several_is_drawn_and_the_count_is_said(drawn):
    doc = built()
    t2 = unit(doc, "T2")
    t2["design_results"] |= {"Number of vessels": 6}
    got = drawn(doc)("T2")
    assert got.count == 6 and "counts 6 vessels, and one is drawn" in got.words


def test_an_evaporators_volume_is_said_to_be_the_sum_over_its_effects(drawn):
    doc = built()
    t2 = unit(doc, "T2")
    t2["unit_type"] = "Multi-effect evaporator"
    t2["design_input_specs"] = {"P": [30000, 20000, 10000]}
    assert "the sum over 3 effects, and one vessel of the whole of it is drawn" in drawn(doc)("T2").words
    t2["unit_type"] = "Storage tank"
    assert "effects" not in drawn(doc)("T2").words
