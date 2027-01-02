"""A record looked at wider and closer (docs/api/sff.md, Scales; engine/scales.py),
offline, over test_sheet's small plant grown with equipment that has sizes.
Every number is a PLACEHOLDER, round and invented: a weight or a height that
must close a check is worked out here by the relation the check uses, and
every length a test expects is read back from the file it wrote."""
from __future__ import annotations

import json
import math
import statistics
from pathlib import Path

import pytest

from openferment_core import db, project_state, projects
from openferment_core.db import models as t
from openferment_core.db import rows
from openferment_core.engine import scale_sizes, scales, sheet
from openferment_core.engine.scale_references import INDEPENDENT, REFERENCES, crystal_of, geometric
from openferment_core.models import LENGTH_METRES, ContextRecord

from test_sff import PROJECT, toolkit  # noqa: F401
from test_sheet import client, kept, plant  # noqa: F401

LAND = Path(__file__).resolve().parents[2] / "src" / "workspace" / "scale" / "land.json"
FT, IN = LENGTH_METRES["ft"], LENGTH_METRES["in"]
AT = "2026-12-01T08:00:00Z"
STAGES, SPACING = 10, 500.0
SPLIT = {"One": 0.8, "Two": 0.02}


def height_of(spacings: int, spacing: float = SPACING) -> float:
    """A tower's height in feet for a count of tray spacings in millimetres, by the package's relation."""
    return (spacings * spacing / 1000 + scale_sizes.ABOVE + scale_sizes.BELOW) * scale_sizes.PACKAGE_FEET


def tower_weight(diameter: float, height: float, wall: float, steel: str) -> float:
    """Pounds, for feet, feet and inches, by the relation the check reads backwards."""
    return scale_sizes.TOWER_STEEL[steel] / scale_sizes.tower_density(diameter, height, wall, 1.0)


def section(diameter: float, spacings: int, wall: float, prefix: str = "") -> dict:
    def named(what: str) -> str:
        return f"{prefix} {what}" if prefix else what.capitalize()

    height = height_of(spacings)
    return {named("height"): height, named("diameter"): diameter, named("wall thickness"): wall,
            named("weight"): tower_weight(diameter, height, wall, "carbon steel"), (f"{prefix} stages" if prefix else "Actual stages"): float(spacings + 1)}


UNITS = {"height": "ft", "diameter": "ft", "wall thickness": "in", "weight": "lb", "stages": ""}


def units_for(design: dict) -> dict:
    return {k: next(u for w, u in UNITS.items() if k.lower().endswith(w)) for k in design}


def built(bare: bool = False) -> dict:
    """The plant of test_sheet with a column, a divided column, a lying vessel, a tank that states a volume, an exchanger
    with an area (X1) and electricity (G1). `bare` writes no unit alongside a length."""
    doc = plant()
    column = section(10.0, STAGES - 1, 0.5)
    halves = section(12.0, 7, 0.5, "Rectifier") | section(6.0, 11, 0.25, "Stripper")
    length, across = 24.0, 8.0
    volume = math.pi / 4 * across**2 * length * FT**3
    wall = 0.5
    weight = scale_sizes.VESSEL_STEEL["stainless steel"] * (math.pi * across * length + 2 * scale_sizes.HEADS[0] * across**2) * wall / 12
    asked = {"LHK": ["One", "Two"], "y_top": SPLIT["One"], "x_bot": SPLIT["Two"], "vessel_material": "Carbon steel", "tray_material": "Carbon steel",
             "tray_type": "Sieve", "tray_spacing": SPACING, "weir_height": 0.1, "open_tray_area": 0.1}
    vessel = {"Vessel type": "Horizontal", "Length": length, "Diameter": across, "Reactor volume": volume, "Wall thickness": wall, "Weight": weight}
    said = {"Vessel type": "", "Length": "ft", "Diameter": "ft", "Reactor volume": "m3", "Wall thickness": "in", "Weight": "lb"}
    if bare:
        said = {k: "m3" if k == "Reactor volume" else "" for k in said}
    package = {"mixture": "a placeholder mixture", "gamma": "a placeholder model"}

    def distilled(uid: str, design: dict) -> dict:
        return {"id": uid, "unit_type": "Distillation Column", "design_simulation_method": "BinaryDistillation on x", "thermo_property_package": package,
                "design_input_specs": dict(asked), "design_results": design, "quantity_units_for_design_results": {k: "" for k in design} if bare else units_for(design)}

    doc["units"] += [
        distilled("D1", column), distilled("D2", halves),
        {"id": "T1", "unit_type": "Reactor", "design_simulation_method": "Reactor on x", "design_input_specs": {"vessel_material": "Stainless steel 304"},
         "design_results": vessel, "quantity_units_for_design_results": said},
        {"id": "T2", "unit_type": "Tank", "design_results": {"Total volume": 50.0}, "quantity_units_for_design_results": {"Total volume": "m3"}},
        {"id": "G1", "unit_type": "Boiler", "utility_production_results": {"grid": 90.0}, "utility_consumption_results": {"grid": 20.0, "gas": 0.0}},
    ]
    x1 = next(u for u in doc["units"] if u["id"] == "X1")
    x1 |= {"design_results": {"Area": 40.0, "Total tube length": 20.0}, "quantity_units_for_design_results": {"Area": "ft^2", "Total tube length": "" if bare else "ft"},
           "design_input_specs": {"material": "carbon steel/stainless steel"}}
    doc["utilities"]["power_utilities"] = [{"id": "grid", "quantity_units_for_utility_results": "kW"}]
    doc["utilities"]["other_utilities"] = [{"id": "gas", "quantity_units_for_utility_results": "kg/hr"}]
    doc["chemicals"] = [{"id": "One", "formula": "H2O", "molar_mass": 10.0}, {"id": "Two", "formula": "H2O", "molar_mass": 10.0}]

    def stream(sid, source, sink, mass, one):
        return {"id": sid, "source_unit_id": source, "sink_unit_id": sink, "stream_properties": {
            "total_mass_flow": mass, "temperature": 300.0, "pressure": 100000.0, "phases": {"l": {"composition": [
                {"component_name": n, "mass_fraction": x, "mol_fraction": x} for n, x in (("One", one), ("Two", 1 - one))]}}}}

    for uid in ("D1", "D2"):
        doc["streams"] += [stream(f"{uid}-in", "None", uid, 100.0, 0.5), stream(f"{uid}-over", uid, "None", 60.0, SPLIT["One"]),
                           stream(f"{uid}-under", uid, "None", 40.0, SPLIT["Two"])]
    doc["streams"] += [stream("T1-in", "None", "T1", 10.0, 0.995), stream("T1-out", "T1", "None", 10.0, 0.995)]
    return doc


def unit(doc: dict, uid: str) -> dict:
    return next(u for u in doc["units"] if u["id"] == uid)


@pytest.fixture
def record(toolkit) -> str:  # noqa: F811
    return kept(built())


def ask(rid: str, ref: str = ""):
    return scales.scales(rid, ref, project_id=PROJECT)


def stops(got) -> dict:
    return {s.id: s for s in got.stops}


def inward(got, path: str) -> list[str]:
    return [s.id for s in got.stops if s.path == path and s.direction == "in"]


def why(got, path: str, label: str) -> str:
    return next(s.why for s in got.skipped if s.path == path and s.label == label)


def keep(**said) -> dict:
    row = {"id": said["kind"], "name": f"A placeholder {said['kind']}", "source": "A placeholder source", "standing": "assumed", "by": "Ada Moreno", "at": AT, **said}
    with projects.using(PROJECT):
        return project_state.put("contexts", row["id"], row, "Ada Moreno")


# ── how a unit is built ─────────────────────────────────────────────────


def test_a_column_goes_from_its_shell_to_its_trays_its_wall_and_the_crystal_of_its_metal(record):
    got = ask(record, "unit:D1")
    at = stops(got)
    assert inward(got, "construction") == ["vessel", "internals", "wall", "crystal"]
    assert [at[i].parent for i in inward(got, "construction")] == ["sheet", "vessel", "vessel", "wall"]
    [body] = at["vessel"].data.bodies
    design = unit(built(), "D1")["design_results"]
    assert body.length.metres == pytest.approx(design["Height"] * FT) and body.diameter.metres == pytest.approx(design["Diameter"] * FT)
    assert body.wall.metres == pytest.approx(design["Wall thickness"] * IN)
    assert at["vessel"].span.metres == body.length.metres and at["wall"].span.metres == body.wall.metres
    assert (at["vessel"].span.basis, at["wall"].span.basis) == ("recorded", "recorded"), "the file writes these units"
    assert (at["vessel"].data.shape, at["vessel"].data.orientation, body.stages.value) == ("column", "vertical", str(STAGES))
    named = next(f for f in at["wall"].facts if f.value == "Carbon steel")
    assert named.ref == "unit:D1:input.vessel_material" and "carbon steel" in at["wall"].words and "no heat treatment or test results" in at["wall"].words
    assert [m.part for m in at["crystal"].data.materials] == ["Vessel", "Trays"]


def test_a_bare_tray_spacing_is_read_in_the_unit_the_package_states_and_the_words_say_so(record):
    body = stops(ask(record, "unit:D1"))["internals"].data.bodies[0]
    assert body.spacing.metres == pytest.approx(SPACING / 1000) and "BioSTEAM uses mm" in body.spacing.words and "Tray spacing" in body.spacing.words
    assert body.weir.metres == pytest.approx(0.1 * SPACING / 1000) and "fraction of tray spacing" in body.weir.words
    assert body.trays == STAGES - 1
    rebuilt = body.trays * body.spacing.metres + body.above.metres + body.below.metres
    assert rebuilt == pytest.approx(body.length.metres, rel=1e-3), "the drawing's parts add up to the height"


def test_another_simulators_bare_spacing_has_no_known_unit(toolkit):  # noqa: F811
    doc = built()
    doc["metadata"]["process_simulator"]["name"] = "Another simulator"
    got = ask(kept(doc), "unit:D1")
    assert "internals" not in stops(got) and stops(got)["vessel"].data.bodies[0].spacing is None
    assert "The unit is unknown" in why(got, "construction", "Shell: tray spacing")


def test_a_length_with_no_unit_is_drawn_when_the_records_own_numbers_prove_one(toolkit):  # noqa: F811
    stated, bare = built(), built(bare=True)
    a, b = ask(kept(stated), "unit:D1"), ask(kept(bare), "unit:D1")
    [first], [second] = stops(a)["vessel"].data.bodies, stops(b)["vessel"].data.bodies
    for name in ("length", "diameter", "wall"):
        assert getattr(second, name).metres == pytest.approx(getattr(first, name).metres)
        assert "reproduce the recorded weight" in getattr(second, name).words and getattr(first, name).words is None
    assert stops(b)["vessel"].span.basis == "derived"


def test_a_length_with_no_unit_stays_out_when_nothing_proves_one(toolkit):  # noqa: F811
    doc = built(bare=True)
    unit(doc, "D1")["design_results"]["Weight"] *= 1.5
    got = ask(kept(doc), "unit:D1")
    assert stops(got)["vessel"].span is None and "wall" not in stops(got)
    assert "The unit could not be determined from the other recorded values" in why(got, "construction", "Height")
    assert "drawn to its recorded" not in stops(got)["vessel"].words and "this view is not to scale" in stops(got)["vessel"].words


def test_a_lying_vessels_unit_is_proved_by_its_volume_and_its_walls_by_its_weight(toolkit):  # noqa: F811
    doc = built(bare=True)
    design = unit(doc, "T1")["design_results"]
    got = ask(kept(doc), "unit:T1")
    vessel = stops(got)["vessel"]
    [body] = vessel.data.bodies
    assert vessel.data.orientation == "horizontal" and body.length.metres == pytest.approx(design["Length"] * FT)
    assert "recorded volume" in body.length.words and body.wall.metres == pytest.approx(design["Wall thickness"] * IN) and "inches" in body.wall.words
    assert vessel.data.volume.metres3 == design["Reactor volume"]
    design["Reactor volume"] *= 2
    got = ask(kept(doc), "unit:T1")
    assert stops(got)["vessel"].span is None and "The units could not be determined from the other recorded values" in why(got, "construction", "Units")


def test_a_length_with_no_unit_is_proved_by_its_ratio_to_a_diameter_that_has_one(toolkit):  # noqa: F811
    doc = built()
    vessel = unit(doc, "T1")
    vessel["design_results"] = {"Length": 24.0, "Diameter": 8.0}
    vessel["quantity_units_for_design_results"] = {"Length": "", "Diameter": "m"}
    vessel["design_input_specs"]["length_to_diameter"] = 3.0
    [body] = stops(ask(kept(doc), "unit:T1"))["vessel"].data.bodies
    assert body.length.metres == 24.0 and "length-to-diameter ratio, 3" in body.length.words
    vessel["design_input_specs"]["length_to_diameter"] = 4.0
    [body] = stops(ask(kept(doc), "unit:T1"))["vessel"].data.bodies
    assert body.length is None


def test_a_columns_feed_stands_on_the_stage_the_record_puts_it_on(toolkit):  # noqa: F811
    doc = built()
    for uid, at in (("D1", 2.0), ("D2", 4.0)):
        unit(doc, uid)["design_results"] |= {"Theoretical feed stage": at, "Theoretical stages": 10.0}
    doc["streams"].append({**next(s for s in doc["streams"] if s["id"] == "D1-in"), "id": "D2-in", "sink_unit_id": "D2"})
    rid = kept(doc)
    whole, divided = (next(n for n in stops(ask(rid, f"unit:{u}"))["vessel"].data.nozzles if n.direction == "in") for u in ("D1", "D2"))
    assert whole.down == pytest.approx(0.15) and "stage 2 of 10, counted from the top" in whole.words
    assert divided.down == 1.0 and "where the column is divided" in divided.words
    assert "stage 2 of 10" in why(ask(rid, "unit:D1"), "construction", "Nozzles")
    unit(doc, "D1")["design_results"]["Theoretical feed stage"] = "?"
    assert next(n for n in stops(ask(kept(doc), "unit:D1"))["vessel"].data.nozzles if n.direction == "in").down is None


def test_a_divided_column_is_two_bodies_each_with_its_own_sizes(record):
    data = stops(ask(record, "unit:D2"))["vessel"].data
    design = unit(built(), "D2")["design_results"]
    assert [b.key for b in data.bodies] == ["rectifier", "stripper"]
    for b in data.bodies:
        assert b.length.metres == pytest.approx(design[f"{b.label} height"] * FT) and b.diameter.metres == pytest.approx(design[f"{b.label} diameter"] * FT)
        assert float(b.stages.value) == design[f"{b.label} stages"] and b.trays == int(float(b.stages.value)) - 1


def test_a_column_names_the_end_a_product_leaves_only_where_its_composition_is_the_one_asked_for(toolkit):  # noqa: F811
    doc = built()
    doc["streams"].append({**next(s for s in doc["streams"] if s["id"] == "D1-in"), "id": "D1-side", "source_unit_id": "D1", "sink_unit_id": "None"})
    got = ask(kept(doc), "unit:D1")
    ends = {n.label: n.end for n in stops(got)["vessel"].data.nozzles}
    assert ends == {"D1-in": None, "D1-over": "top", "D1-under": "bottom", "D1-side": None}
    assert "does not give nozzle heights or diameters" in why(got, "construction", "Nozzles")


def test_an_exchanger_has_an_area_and_a_tube_length_and_says_what_is_missing(record):
    got = ask(record, "unit:X1")
    vessel = stops(got)["vessel"]
    assert vessel.data.shape == "exchanger" and vessel.data.area.value.startswith("40") and "wall" not in stops(got)
    assert [b.key for b in vessel.data.bodies] == ["tubes"] and vessel.data.bodies[0].length.metres == pytest.approx(20.0 * FT)
    assert "no shell diameter" in why(got, "construction", "Shell and tubes")
    assert [(m.part, m.name) for m in stops(got)["material"].data.materials] == [("Shell", "Carbon steel"), ("Tubes", "Stainless steel")]
    assert stops(got)["crystal"].parent == "material", "with no wall to name it, the metal has a view of its own"


def test_a_unit_with_a_volume_alone_is_a_schematic_with_no_length(record):
    got = ask(record, "unit:T2")
    vessel = stops(got)["vessel"]
    assert vessel.span is None and "this view is not to scale" in vessel.words and vessel.data.volume.metres3 == 50.0
    assert "but no height, length or diameter" in why(got, "construction", "Shape")


def test_a_unit_with_no_size_closes_the_path_in_words(toolkit):  # noqa: F811
    doc = built()
    unit(doc, "M1")["unit_type"] = "Enzyme mixer"
    got = ask(kept(doc), "unit:M1")
    assert "construction" not in {p.key for p in got.paths}
    assert why(got, "construction", "Construction") == "The file has no dimensions for M1 (enzyme mixer)."


def test_an_area_of_one_unit_names_the_unit(toolkit):  # noqa: F811
    doc = built()
    doc["units"].append({"id": "U101", "unit_type": "Mixer"})
    got = ask(kept(doc), "area:100")
    for path, label in (("construction", "Construction"), ("contents", "Contents")):
        assert "contains one unit, U101. Open U101" in why(got, path, label)


def test_an_area_by_any_name_counts_as_a_size_the_record_gives(toolkit):  # noqa: F811
    doc = built()
    unit(doc, "T2").update(design_results={"Settling area": 30.0}, quantity_units_for_design_results={"Settling area": "m^2"})
    got = ask(kept(doc), "unit:T2")
    assert stops(got)["vessel"].data.area.value == "30 m^2" and stops(got)["vessel"].span is None
    assert why(got, "construction", "Shape").startswith("For T2, the file gives a settling area of 30 m^2, but no height")


def test_several_volumes_are_counted_and_the_largest_named(toolkit):  # noqa: F811
    doc = built()
    unit(doc, "T2").update(design_results={"First volume": 5.0, "Second volume": 50.0}, quantity_units_for_design_results={"First volume": "m3", "Second volume": "m3"})
    got = ask(kept(doc), "unit:T2")
    assert "two volumes (the largest 50 m3, Second volume)" in why(got, "construction", "Shape")
    assert stops(got)["vessel"].data.volume.metres3 == 50.0


def test_a_vessel_wider_than_it_is_long_names_its_diameter(toolkit):  # noqa: F811
    doc = built()
    design = unit(doc, "T1")["design_results"]
    design |= {"Length": 6.0, "Diameter": 18.0}
    span = stops(ask(kept(doc), "unit:T1"))["vessel"].span
    assert span.metres == pytest.approx(design["Diameter"] * FT) and span.words.startswith("Diameter: 18 ft")


def test_a_height_with_no_unit_is_read_as_a_length_is(toolkit):  # noqa: F811
    doc = built(bare=True)
    t1 = unit(doc, "T1")
    for held in (t1["design_results"], t1["quantity_units_for_design_results"]):
        held["Height"] = held.pop("Length")
    got = ask(kept(doc), "unit:T1")
    assert stops(got)["vessel"].span.words.startswith("Height: 24 ft") and "the height and diameter reproduce" in stops(got)["vessel"].span.words
    assert stops(got)["vessel"].features[0].label == "Height"
    t1["design_results"]["Reactor volume"] *= 2
    assert "height, diameter" in why(ask(kept(doc), "unit:T1"), "construction", "Units"), "the file writes a height, and no word says it states none"


def test_a_material_no_reference_speaks_for_ends_the_path_at_its_name(toolkit):  # noqa: F811
    doc = built()
    unit(doc, "D1")["design_input_specs"] |= {"vessel_material": "A placeholder alloy", "tray_material": "A placeholder alloy"}
    got = ask(kept(doc), "unit:D1")
    assert inward(got, "construction")[-1] == "material" and "is not available" in why(got, "construction", "Structure of the material")


def test_a_typical_crystal_is_named_typical_and_carries_its_entry(record):
    stop = stops(ask(record, "unit:D1"))["crystal"]
    held = crystal_of("Carbon steel")
    assert stop.standing == "representative" and stop.sourceUrl == held.sourceUrl and INDEPENDENT in stop.words
    assert "Typical structure" in stop.words and "not measured on D1 itself" in stop.words
    assert stop.span.metres == stop.data.crystal.edge == held.metres and stop.data.crystal.sites == held.more["sites"]


# ── what crosses the fence ──────────────────────────────────────────────


def test_the_fence_adds_up_what_the_file_lets_in_and_out(record):
    fence = stops(ask(record))["fence"]
    flows = {s["id"]: s["stream_properties"]["total_mass_flow"] for s in built()["streams"]}
    ends = {s["id"]: (s["source_unit_id"], s["sink_unit_id"]) for s in built()["streams"]}
    feeds = {k: flows[k] for k, (a, b) in ends.items() if a == "None" and b != "None"}
    assert {f.label: f.mass for f in fence.data.feeds} == feeds
    assert [f.mass for f in fence.data.feeds] == sorted(feeds.values(), reverse=True)
    assert sum(f.share for f in fence.data.feeds) == pytest.approx(1.0)
    # the stream to a unit the file does not list crosses no fence it states
    leaving = {k: flows[k] for k, (a, b) in ends.items() if a != "None" and b == "None"}
    assert {f.label: f.mass for f in [*fence.data.products, *fence.data.wastes]} == leaving
    assert [p.label for p in fence.data.products] == ["ethanol"] and fence.span is None and "no plot plan" in fence.words
    closure = fence.data.closure
    assert (closure.massIn, closure.massOut) == (pytest.approx(sum(feeds.values())), pytest.approx(sum(leaving.values())))
    assert closure.closes is (abs(closure.massIn - closure.massOut) <= 1e-3 * closure.massIn)


def watered(*fed: float) -> dict:
    """built() with BioSTEAM's water centre: `fed` are three feeds of water only, and the centre's loose outlet is written
    as the sum of the first two, alongside one more water feed of its own and what it gives off."""
    doc = built()

    def water(sid, source, sink, mass, of="Water"):
        return {"id": sid, "source_unit_id": source, "sink_unit_id": sink, "stream_properties": {
            "total_mass_flow": mass, "phases": {"l": {"composition": [{"component_name": of, "mass_fraction": 1.0}]}}}}

    doc["units"].append({"id": "PW", "unit_type": "Water centre", "design_simulation_method": "ProcessWaterCenter on x"})
    doc["streams"] += [*(water(f"water-{i}", "None", sink, q) for i, (sink, q) in enumerate(zip(("D1", "D2", "T1"), fed))),
                       water("centre-in", "None", "PW", 9.0), water("centre-out", "PW", "None", fed[0] + fed[1]), water("excess", "PW", "None", 9.0)]
    return doc


def test_water_the_centre_sends_to_the_plants_own_feeds_crosses_no_fence(toolkit):  # noqa: F811
    bare = stops(ask(kept(built())))["fence"].data
    fence = stops(ask(kept(watered(20.0, 12.5, 4.0))))["fence"]
    held = fence.data
    assert [(r.label, r.mass) for r in held.within] == [("centre-out", 32.5)]
    assert "water-0 and water-1, whose flows add up to this flow" in held.within[0].words and "once as an outlet and once as an inlet" in held.within[0].words
    assert {r.label for r in held.feeds} - {r.label for r in bare.feeds} == {"water-2", "centre-in"}
    assert {r.label for r in held.wastes} - {r.label for r in bare.wastes} == {"excess"}
    assert held.closure.massIn == pytest.approx(bare.closure.massIn + 4.0 + 9.0) and held.closure.massOut == pytest.approx(bare.closure.massOut + 9.0)
    assert next(f.value for f in fence.facts if f.label == "Recirculated water") == "32.5 kg/hr"
    assert sum(r.share for r in held.feeds) == pytest.approx(1.0)


@pytest.mark.parametrize("fed", [(20.0, 12.5, 12.5), (20.0, 12.5, 32.5)], ids=["one feed as large as another", "one feed as large as two"])
def test_water_that_two_sets_of_feeds_could_be_stands_on_the_fence_as_the_file_writes_it(toolkit, fed):  # noqa: F811
    held = stops(ask(kept(watered(*fed))))["fence"].data
    assert not held.within and {"water-0", "water-1", "water-2"} <= {r.label for r in held.feeds} and "centre-out" in {r.label for r in held.wastes}


def test_water_from_another_simulators_unit_is_no_centre(toolkit):  # noqa: F811
    doc = watered(20.0, 12.5, 4.0)
    doc["metadata"]["process_simulator"] = {"name": "Another simulator", "version": "1"}
    assert not stops(ask(kept(doc)))["fence"].data.within


def test_a_fence_that_does_not_close_names_the_unit_the_difference_stands_at(toolkit):  # noqa: F811
    doc = built()
    doc["streams"] = [s for s in doc["streams"] if s["id"] != "lost"]
    next(s for s in doc["streams"] if s["id"] == "T1-out")["stream_properties"]["total_mass_flow"] = 510.0
    closure = stops(ask(kept(doc)))["fence"].data.closure
    assert not closure.closes and closure.unitId == "T1" and "500" in closure.words and "more out than in" in closure.words


def test_the_fence_adds_heat_written_in_different_units_as_the_loop_does(toolkit):  # noqa: F811
    doc = plant()
    unit(doc, "K1")["utility_consumption_results"]["cooling_water"] = {"value": -70.0 / 3600.0, "units": "kW"}
    fence = stops(ask(kept(doc)))["fence"]
    water = next(u for u in fence.data.utilities if u.key == "cooling_water")
    assert (water.value, water.unit) == (120.0, "kJ/hr") and "take 120 kJ/hr" in water.words


def test_the_fence_names_the_use_the_suppliers_total_leaves_out(toolkit):  # noqa: F811
    doc = plant()
    doc["units"] += [{"id": "K2", "unit_type": "Package", "utility_consumption_results": {"chilled_water": 30.0, "cooling_water": -30.0}},
                     {"id": "K3", "unit_type": "Package", "utility_consumption_results": {"chilled_water": -30.0}}]
    doc["utilities"]["heat_utilities"].append({"id": "chilled_water", "heat_transfer_efficiency": 1.0, "quantity_units_for_utility_results": "kJ/hr"})
    water = next(u for u in stops(ask(kept(doc)))["fence"].data.utilities if u.key == "cooling_water")
    assert water.value == 120.0 and "take 120 kJ/hr" in water.words and "leaves out K2, for which the file gives 30 kJ/hr" in water.words


def test_the_fence_tells_a_zero_flow_from_one_the_file_leaves_out(toolkit):  # noqa: F811
    doc = built()
    next(s for s in doc["streams"] if s["id"] == "hot")["stream_properties"]["total_mass_flow"] = 0.0
    del next(s for s in doc["streams"] if s["id"] == "cold")["stream_properties"]["total_mass_flow"]
    fence = stops(ask(kept(doc)))["fence"].data
    assert fence.still == ["hot"] and "hot" not in {f.label for f in fence.feeds}
    cold = next(f for f in fence.feeds if f.label == "cold")
    assert (cold.mass, cold.share) == (None, None) and "no mass flow" in cold.words
    assert not fence.closure.closes and "cold" in fence.closure.words


def test_electricity_is_what_is_made_less_what_is_used_and_a_fuel_of_zero_is_said(record):
    use = {u.key: u for u in stops(ask(record))["fence"].data.utilities}
    made, used = (unit(built(), "G1")[f"utility_{k}_results"]["grid"] for k in ("production", "consumption"))
    assert (use["electricity"].value, use["electricity"].direction) == (made - used, "out")
    assert (use["electricity-made"].value, use["electricity-used"].value) == (made, used)
    assert use["gas"].value == 0 and "zero" in use["gas"].words
    assert use["cooling_water"].direction == "within" and "W1" in use["cooling_water"].words
    assert use["steam"].direction == "in" and "comes from outside" in use["steam"].words


# ── what a stream has ─────────────────────────────────────────────────


def test_a_stream_shows_the_parts_above_the_floor_and_counts_the_rest(record):
    got = ask(record, "stream:T1-out")
    data = stops(got)["stream"].data
    assert [p.component for p in data.parts] == ["One"] and data.rest == 1 and data.restShare == pytest.approx(1 - 0.995)
    assert stops(got)["stream"].span is None and "no diameter" in why(got, "contents", "Pipe")
    assert "no pipe diameter, wall thickness or material" in why(got, "construction", "Construction")
    under = stops(ask(record, "stream:T1-out:component.Two"))["stream"].data
    assert under.chosen == "Two" and "Two" in [p.component for p in under.parts], "one asked for by name is shown under the floor"
    assert under.rest == 0 and under.restShare == 0, "and it leaves the rest it was counted among"
    assert sum(p.massShare or p.molShare or 0.0 for p in under.parts) + under.restShare == pytest.approx(1.0)


def test_a_unit_is_looked_into_through_its_largest_outlet(record):
    data = stops(ask(record, "unit:D1"))["stream"].data
    assert data.label == "D1-over" and {(o.label, o.direction) for o in data.others} == {("D1-in", "in"), ("D1-under", "out")}


def test_a_cas_number_the_file_leaves_out_is_the_data_packages(toolkit):  # noqa: F811
    held = pytest.importorskip("chemicals")
    water, salt = held.search_chemical("water"), held.search_chemical("sodium chloride")

    def facts(listed: list[dict], component: str) -> tuple[dict, dict]:
        doc = built()
        doc["chemicals"] = listed
        at = stops(ask(kept(doc), f"stream:T1-out:component.{component}"))
        return {f.label: f.value for f in at["constituent"].facts}, at

    said, at = facts([{"id": "One", "formula": water.formula, "molar_mass": water.MW, "registry_id": water.CASs}, {"id": "Two", "registry_id": "Two"}], "One")
    assert said["CAS number"] == water.CASs and at["molecule"].label == "A molecule of water"
    assert "Properties are for the pure chemical and are the same in every project" in at["constituent"].scope, "a table's property is told from the record's own number"
    assert at["molecule"].scope.startswith("The structure is the same for every project") and "temperature" in at["molecule"].scope, "its size is read at this stream's"
    said, _ = facts([{"id": "One", "molar_mass": 10.0}, {"id": "Two", "registry_id": "Two"}], "Two")
    assert "CAS number" not in said and said["Registry entry in the file"] == "Two, which is not a CAS number"
    # Found by its name, for the file writes none.
    doc = built()
    doc["chemicals"] = [{"id": "Salt", "formula": salt.formula, "molar_mass": salt.MW}]
    name = salt.common_name
    doc["chemicals"][0]["id"] = name
    for s in doc["streams"]:
        for phase in s["stream_properties"].get("phases", {}).values():
            for c in phase["composition"]:
                c["component_name"] = name if c["component_name"] == "One" else c["component_name"]
    at = stops(ask(kept(doc), "stream:T1-out"))
    assert "from the data package; not given in the file" in next(f.value for f in at["constituent"].facts if f.label == "CAS number")
    assert at["molecule"].label == f"A formula unit of {name}" and "Volume of one formula unit" in {f.label for f in at["molecule"].facts}


def test_a_stream_with_no_composition_says_so(record):
    got = ask(record, "stream:feed")
    assert inward(got, "contents") == ["stream"] and "states no composition" in why(got, "contents", "Constituents")


# ── what a value is worked out from ─────────────────────────────────────


def test_a_calculation_holds_each_value_once_and_joins_it_to_what_it_feeds(record):
    ref = "unit:X1:derived.duty"
    data = stops(ask(record, ref))["calculation"].data
    ids = [n.id for n in data.nodes]
    assert ids[0] == ref and len(ids) == len(set(ids)) <= scales.MOST_VALUES
    assert all(e.source in ids and e.target in ids and e.source != e.target for e in data.edges)
    assert {e.source for e in data.edges if e.target == ref} >= {"stream:cold:enthalpyFlow", "stream:warm:enthalpyFlow"}
    assert max(n.depth for n in data.nodes) <= scales.DEPTH


def test_a_value_that_rests_on_no_other_closes_the_path(record):
    got = ask(record, "stream:cold:temperature")
    assert "calculation" not in {p.key for p in got.paths} and "does not depend on other values" in why(got, "calculation", "Calculation")


# ── every focus ─────────────────────────────────────────────────────────


@pytest.mark.parametrize("bare", [False, True], ids=["units stated", "units left out"])
def test_every_ref_of_a_sheet_has_a_ladder_that_holds_together(toolkit, bare):  # noqa: F811
    rid = kept(built(bare))
    held, _ = scales.read_record(rid, project_id=PROJECT)
    s = held.sheet
    refs = ["", *(f"unit:{u.id}" for u in s.units), *(f"stream:{x.key}" for x in s.streams), *(f"area:{a.id}" for a in s.areas),
            *(f"loop:{x.id}" for x in s.loops), *held.values]
    for ref in refs:
        got = scales.ladder(held, ref, s.title, [])
        ids = [x.id for x in got.stops]
        assert len(ids) == len(set(ids)) and ids[0] == "sheet", ref
        assert all(x.parent in ids[:i] for i, x in enumerate(got.stops) if i), ref
        assert all(x.words and x.source for x in got.stops), ref
        assert all(x.span is None or (math.isfinite(x.span.metres) and x.span.metres > 0) for x in got.stops), ref
        for path in ("site", "construction", "contents", "calculation"):
            reached = any(x.path == path and x.direction != "here" for x in got.stops)
            assert reached == (path in {p.key for p in got.paths}), (ref, path)
            assert reached or any(k.path == path and k.why for k in got.skipped), (ref, path)
        for x in got.stops:
            for named in [*(f.ref for f in x.features), *(f.ref for f in x.facts)]:
                assert named is None or named in held.values or named.startswith("reference:"), (ref, named)


# ── the general references ──────────────────────────────────────────────


def test_a_reference_names_its_source_its_day_and_its_independence(record):
    got = ask(record)
    for key in ("atmosphere", "earth", "sun-earth"):
        stop, held = stops(got)[key], REFERENCES[key]
        assert stop.standing == "reference" and stop.words.startswith(INDEPENDENT) and stop.ref == f"reference:{key}"
        assert stop.span.metres == held.metres and (stop.source, stop.sourceUrl, stop.date) == (held.source, held.sourceUrl, held.read)
    assert [i for i in stops(got) if i in ("atmosphere", "earth", "sun-earth")] == ["atmosphere", "earth", "sun-earth"]
    assert all(r.sourceUrl.startswith("https://") and r.read for r in REFERENCES.values())


def test_a_references_length_says_what_it_runs_between(record):
    at = stops(ask(record))
    assert "from sea level" in at["atmosphere"].span.words and "across" not in at["atmosphere"].span.words
    assert "from the Sun to Earth" in at["sun-earth"].span.words and "at the equator" in at["earth"].span.words


def test_the_standards_geopotential_heights_are_worked_into_metres():
    air = REFERENCES["atmosphere"]
    heights = [f.metres for f in air.features]
    assert heights == sorted(heights) and heights[-1] < air.metres
    # The standard says where its lower part ends in both scales: 84.852 geopotential kilometres are 86 geometric ones.
    assert geometric(84852, air.more["earthRadiusMetres"]) == pytest.approx(86000, abs=1)


def test_the_outline_of_the_land_is_the_file_the_reference_describes():
    raw = LAND.read_text(encoding="utf-8")
    assert len(raw.encode("utf-8")) < 90_000
    rings = [ring for polygon in json.loads(raw)["polygons"] for ring in polygon]
    steps, radius = [], REFERENCES["earth"].metres / 2
    for ring in rings:
        assert len(ring) >= 4 and all(-180 <= lon <= 180 and -90 <= lat <= 90 for lon, lat in ring)
        for (lon, lat), (lon2, lat2) in zip(ring, ring[1:]):
            north = math.radians(lat2 - lat)
            east = math.radians(lon2 - lon) * math.cos(math.radians((lat + lat2) / 2))
            steps.append(radius * math.hypot(north, east))
    assert statistics.median(steps) == pytest.approx(REFERENCES["land"].more["resolutionMetres"], rel=0.02)


# ── the context a person keeps ──────────────────────────────────────────


def test_context_records_stand_by_their_span_and_an_unsized_one_by_its_kind(record):
    keep(kind="site", span={"value": 1, "unit": "km"}, latitude=10, longitude=20)
    keep(kind="district")
    keep(kind="city", span={"value": 10, "unit": "km"})
    keep(kind="weather", readings=[{"label": "A placeholder reading", "value": 5, "unit": "degC", "period": "a placeholder month"}])
    keep(kind="region", span={"value": 2000, "unit": "km"})
    got = ask(record)
    out = [s for s in got.stops if s.direction == "out"]
    assert [s.id for s in out] == ["fence", "context:site", "context:district", "context:city", "context:weather", "atmosphere", "context:region", "earth", "sun-earth"]
    assert [s.parent for s in out] == ["sheet", *(s.id for s in out[:-1])]
    at = stops(got)
    assert at["context:district"].span is None and "it is placed by record type" in at["context:district"].words
    assert at["context:weather"].view == "context" and any(f.value == "5 degC, a placeholder month" for f in at["context:weather"].facts)
    assert at["context:city"].span.metres == 10_000 and at["context:city"].span.basis == "stated"


def test_an_assumed_site_is_named_a_studys_assumption_wherever_a_stop_rests_on_it(record):
    keep(kind="site", latitude=10, longitude=20)
    keep(kind="city", span={"value": 10, "unit": "km"})
    got = ask(record)
    at = stops(got)
    assert not got.sited and "has not been verified" in why(got, "site", "Verified site")
    for i in ("context:site", "context:city", "earth"):
        assert "assumed for a study" in at[i].words, i
        assert at[i].data.place.standing == "assumed" and at[i].data.place.contextId == "site"
    assert at["earth"].standing == "reference" and at["atmosphere"].data.place is None
    assert "it is not marked on the globe" in at["earth"].words and "The mark on it" not in at["earth"].words
    keep(kind="site", standing="verified", latitude=10, longitude=20)
    got = ask(record)
    assert got.sited and "The mark on it is" in stops(got)["earth"].words and "verified by Ada Moreno" in stops(got)["earth"].words and "Verified site" not in {s.label for s in got.skipped}


def test_with_no_context_the_ladder_says_what_is_unknown(record):
    got = ask(record)
    assert not got.sited and "This project has no site record" in why(got, "site", "Plant site") and "no weather" in why(got, "site", "Weather")
    assert stops(got)["earth"].data.place is None


def test_a_context_record_that_does_not_read_stands_on_no_ladder(record):
    async def put() -> None:
        async with db.session() as s:
            await rows.put(s, t.contexts, PROJECT, "old", {"id": "old", "kind": "a kind no longer read"}, by="Ada Moreno")

    db.run(put())
    assert not any(s.standing == "context" for s in ask(record).stops)


def test_a_context_record_reads_only_where_its_numbers_can_be_so():
    good = {"id": "c", "kind": "site", "name": "A placeholder site", "source": "A placeholder source", "standing": "assumed", "by": "Ada Moreno", "at": AT}
    assert ContextRecord.model_validate({**good, "span": {"value": 2, "unit": "mi"}}).span.metres == pytest.approx(2 * LENGTH_METRES["mi"])
    for bad in ({"latitude": 1}, {"latitude": 91, "longitude": 0}, {"latitude": 0, "longitude": 181}, {"span": {"value": 0, "unit": "m"}},
                {"span": {"value": 1, "unit": "a placeholder"}}, {"span": {"value": 1e9, "unit": "km"}}, {"source": "  "}, {"kind": "planet"},
                {"standing": "likely"}, {"by": " "}, {"sourceUrl": "a page"}, {"readings": [{"label": "x", "value": 1}]}):
        with pytest.raises(ValueError):
            ContextRecord.model_validate({**good, **bad})


# ── the route ───────────────────────────────────────────────────────────


def test_the_route_answers_a_ladder_and_refuses_in_words(record, client):  # noqa: F811
    r = client.get(f"/api/flowsheets/{record}/scales", params={"ref": "unit:D1"})
    assert r.status_code == 200 and r.json() == ask(record, "unit:D1").model_dump(mode="json")
    assert client.get(f"/api/flowsheets/{record}/scales").json()["focus"] is None
    for ref in ("unit:NOPE", "stream:nope", "a:b", "unit:D1:result.Nope", "\x00"):
        r = client.get(f"/api/flowsheets/{record}/scales", params={"ref": ref})
        assert r.status_code == 422 and isinstance(r.json()["detail"], str), ref
    assert client.get("/api/flowsheets/sff-0000000000000000/scales").status_code == 404


def test_another_projects_record_and_its_context_stay_there(record, client):  # noqa: F811
    keep(kind="site", latitude=10, longitude=20)
    assert client.post("/api/projects", json={"id": "elsewhere", "name": "Elsewhere", "by": "Ada Moreno"}).status_code < 300
    other = {projects.HEADER: "elsewhere"}
    assert client.get(f"/api/flowsheets/{record}/scales", headers=other).status_code == 404
    assert scales.contexts_of("elsewhere") == [] and [c.id for c in scales.contexts_of(PROJECT)] == ["site"]


# ── the sizes of every unit ─────────────────────────────────────────────


def sized(rid: str) -> dict:
    return {u.unitId: u for u in scale_sizes.plant_sizes(sheet.read(rid, project_id=PROJECT)[0])}


def refs(uid: str, *names: str) -> list[str]:
    return [f"unit:{uid}:result.{n}" for n in names]


def test_every_size_ref_names_a_value_on_the_sheet(record):
    got = sized(record)
    held = sheet.sheet(record, project_id=PROJECT)
    assert list(got) == [u.id for u in held.units]
    assert {r for u in got.values() for r in u.size} <= {v.ref for u in held.units for v in u.values}


def test_columns_give_the_height_and_diameter_of_each_body(record):
    got = sized(record)
    assert got["D1"].size == refs("D1", "Height", "Diameter")
    assert got["D2"].size == refs("D2", "Rectifier height", "Rectifier diameter", "Stripper height", "Stripper diameter")
    assert (got["D1"].count.value, got["D2"].count.value) == ("1", "2")


def test_a_tank_and_an_exchanger_give_volume_and_area(record):
    got = sized(record)
    assert got["T2"].size == refs("T2", "Total volume") and got["T1"].size == refs("T1", "Reactor volume")
    assert got["X1"].size == refs("X1", "Area")
    assert (got["T1"].material.value, got["T1"].material.ref) == ("Stainless steel 304", "unit:T1:input.vessel_material")


def test_a_unit_with_no_size_gives_an_empty_list(record):
    got = sized(record)["G1"]
    assert (got.size, got.count, got.material) == ([], None, None)


def test_reactor_and_shell_counts_are_read_as_recorded(toolkit):  # noqa: F811
    doc = built()
    unit(doc, "T1")["design_results"]["Number of reactors"] = 3
    unit(doc, "X1")["design_input_specs"]["N_shells"] = 2
    got = sized(kept(doc))
    assert (got["T1"].count.value, got["T1"].count.ref) == ("3", "unit:T1:result.Number of reactors")
    assert (got["X1"].count.value, got["X1"].count.ref) == ("2", "unit:X1:input.N_shells")


def test_a_unit_rated_by_power_or_flow_gives_power_first(toolkit):  # noqa: F811
    doc = built()
    doc["units"] += [{"id": "P7", "unit_type": "Pump", "design_results": {"Flow rate": 5.0, "Power": 2.0}},
                     {"id": "P8", "unit_type": "Package", "design_results": {"Flow rate": 5.0}}]
    got = sized(kept(doc))
    assert got["P7"].size == refs("P7", "Power") and got["P8"].size == refs("P8", "Flow rate")


def test_an_exchanger_with_no_shell_count_gives_none(record):
    assert sized(record)["X1"].count is None


def test_a_unit_with_two_columns_counts_them(toolkit):  # noqa: F811
    doc = built()
    unit(doc, "T1")["design_input_specs"]["N_columns"] = 2
    got = sized(kept(doc))["T1"].count
    assert (got.value, got.ref) == ("2", "unit:T1:input.N_columns")


def test_null_design_inputs_on_a_unit_still_give_sizes(toolkit):  # noqa: F811
    doc = built()
    unit(doc, "D1")["design_input_specs"] = None
    assert sized(kept(doc))["D1"].size == refs("D1", "Height", "Diameter")


def test_an_area_alone_on_another_unit_is_its_size(toolkit):  # noqa: F811
    doc = built()
    doc["units"].append({"id": "S5", "unit_type": "Settler", "design_results": {"Area": 5.0, "Flow rate": 2.0}})
    assert sized(kept(doc))["S5"].size == refs("S5", "Area")


def test_sizes_with_no_unit_are_listed_and_counted(toolkit):  # noqa: F811
    doc = built()
    doc["units"].append({"id": "V6", "unit_type": "Vessel", "design_results": {"Height": 5.0, "Diameter": 2.0}})
    got = sized(kept(doc))["V6"]
    assert got.size == refs("V6", "Height", "Diameter") and got.count.value == "1"


def test_the_sizes_route_answers_404_to_another_project(record, client):  # noqa: F811
    r = client.get(f"/api/flowsheets/{record}/sizes")
    assert r.status_code == 200 and {u["unitId"]: u["size"] for u in r.json()} == {k: v.size for k, v in sized(record).items()}
    assert client.post("/api/projects", json={"id": "elsewhere", "name": "Elsewhere", "by": "Ada Moreno"}).status_code < 300
    assert client.get(f"/api/flowsheets/{record}/sizes", headers={projects.HEADER: "elsewhere"}).status_code == 404
