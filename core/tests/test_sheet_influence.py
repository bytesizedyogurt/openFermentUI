"""Whether one thing affected one value of a run (docs/api/sff.md, Influence;
engine/sheet_influence.py), offline.

The worker is a STAND-IN: test_runs.py's, with its own plant whose numbers follow the inputs a run sets, so
that two runs differ where a real simulator's would. Every number is a PLACEHOLDER, round and invented, and
every value a test expects is read back from the same files."""
from __future__ import annotations

from collections import OrderedDict
from pathlib import Path
from types import SimpleNamespace

import pytest

from conftest import TEST_PROJECT
from openferment_core import db, projects
from openferment_core.db import models as t
from openferment_core.db import rows
from openferment_core.engine import library, runs, scale_references, sheet, sheet_influence, simulator

from test_library import over
from test_runs import StandIn
from test_sff import COMPLETENESS, TAGS, VALIDATION, as_bytes, toolkit  # noqa: F401
from test_sheet import client, kept  # noqa: F401
from test_sheet_loops import tower

DUTY, PRICE, CANE = "unit:E2:derived.duty", "run:price.solvedPrice", "stream.feed.price"
STAY = 1e-5
PARAMETERS = [
    {"key": "unit.E2.T", "label": "E2: T", "group": "unit E2", "unit": "K", "value": 300.0, "note": "the outlet temperature", "kind": "number"},
    {"key": "unit.X1.dT", "label": "X1: dT", "group": "unit X1", "unit": "K", "value": 5.0, "note": "the approach", "kind": "number"},
    {"key": "unit.J1.hold", "label": "J1: hold", "group": "unit J1", "unit": "hr", "value": 2.0, "note": "the time held", "kind": "number"},
    {"key": CANE, "label": "feed: price", "group": "prices", "unit": "USD/kg", "value": 0.05, "note": "the feedstock's price", "kind": "number"},
    {"key": "unit.V1.kind", "label": "V1: kind", "group": "unit V1", "unit": "", "value": "a placeholder kind", "note": "in words", "kind": "text"},
]
DEFAULTS = {p["key"]: p["value"] for p in PARAMETERS}
# How far a plant solved again drifts from the one the package built.
DRIFT = 1e-4


def plant_for(given: dict) -> dict:
    """The tower's plant as a run solves it: E2's outlet, its duty and the
    tower's total follow E2.T, the approach of X1 moves the duty too, and a
    plant solved again drifts a little from the one the package built."""
    got = DEFAULTS | given
    doc = tower()
    drift = 1 + DRIFT if given else 1.0
    duty = -(50.0 + 2.0 * (300.0 - got["unit.E2.T"]) + (got["unit.X1.dT"] - 5.0)) * drift
    unit, stream = ({x["id"]: x for x in doc[k]} for k in ("units", "streams"))
    unit["E2"] |= {"utility_consumption_results": {"cooling_water": duty}, "design_input_specs": {"T": got["unit.E2.T"]}}
    unit["W1"]["utility_consumption_results"]["cooling_water"] = 70.0 - duty
    unit["W1"]["design_results"]["Flow rate"] = (70.0 - duty) / 20.0
    stream["done"]["stream_properties"] |= {"enthalpy_flow": 600.0 + duty, "temperature": got["unit.E2.T"]}
    stream["feed"]["price"] = got[CANE]
    doc["chemicals"] += [{"id": n, "molar_mass": 10.0} for n in ("One", "Two", "Unused")]
    return doc


PLANT_FOR = plant_for


class Plant(StandIn):
    """test_runs.py's stand-in, writing the plant above for the inputs the run was given."""

    given: dict = {}

    def __call__(self, op: str, args: dict):
        if op == "library_parameters":
            return super().__call__(op, args) | {"parameters": PARAMETERS}
        if op == "library_run":
            self.given = args["overrides"]
            price = 2 * (DEFAULTS | self.given)[CANE]
            return {"plant": args["plant"], "configuration": args["configuration"], "parameters": PARAMETERS, "libraryDefaults": DEFAULTS,
                    "overrides": self.given, "price": {"priced": True, "teaClass": "PlaceholderTEA", "IRR": 0.1, "solvedPrice": price, "product": "ethanol",
                                                       "units": {"IRR": "", "solvedPrice": "USD/kg"}}}
        if op == "sff_export":
            doc = plant_for(self.given)
            doc["metadata"]["openferment"] = args["metadata"]
            path = Path(args["path"])
            path.write_bytes(as_bytes(doc))
            return {"path": str(path), "sha256": "x", "bytes": path.stat().st_size, "validation": VALIDATION, "completeness": COMPLETENESS,
                    "tags": TAGS, "toolkit": "pisces_sff 0.2.4", "simulator": "BioSTEAM 2.54.0"}
        return super().__call__(op, args)


@pytest.fixture
def worker(monkeypatch):
    stand_in = Plant()
    monkeypatch.setattr(simulator, "call", stand_in)
    monkeypatch.setattr(library, "_PARAMETERS", {})
    monkeypatch.setattr(sheet, "_KEPT", OrderedDict())  # one run id stands for another plant in the next test
    return stand_in


def made(note: str | None = None, **given):
    """A run with the inputs named (`E2_T=305.0`), and its record's id."""
    names = {"E2_T": "unit.E2.T", "X1_dT": "unit.X1.dT", "J1_hold": "unit.J1.hold", "price": CANE}
    run = runs.run("sugarcane", None, [over(names[k], v, note=note) for k, v in given.items()], by="A. Reader").run
    return run, run.sff.recordId


def ask(rid: str, of: str, on: str = DUTY):
    got = sheet.influence(rid, of, on, project_id=TEST_PROJECT)
    assert [s.kind for s in got.steps] == ["connected", "used", "demonstrated"] and got.lastVerified and got.verdict.words
    return got


def rungs(got) -> list[str]:
    return [s.standing for s in got.steps]


def value_of(rid: str, ref: str) -> float:
    return sheet.trace(rid, ref, project_id=TEST_PROJECT).value


# ── used ────────────────────────────────────────────────────────────────


def test_an_input_the_trace_reaches_is_used_and_one_run_alone_shows_no_effect(worker):
    _, rid = made()
    for of in ("unit:E2:input.T", "run-input:unit.E2.T"):
        got = ask(rid, of)
        assert got.verdict.standing == "used" and rungs(got) == ["yes", "yes", "unknown"]
        assert "at the package's own value, 26.9 °C" in got.lastVerified and got.missing.startswith("Two runs that set E2's temperature to two values")
        assert (got.of.value, got.of.unit) == (DEFAULTS["unit.E2.T"], "K") and got.on.value == value_of(rid, DUTY)
    part = ask(rid, "unit:E2:utility.cooling_water", "unit:W1:utility.cooling_water")
    assert part.verdict.standing == "used" and "gives the recorded number back" in part.steps[1].words
    # what the total leaves out is no part of it
    assert ask(rid, "unit:K2:utility.cooling_water", "unit:W1:utility.cooling_water").verdict.standing == "unknown"


def test_a_fixed_input_of_a_file_is_used_with_no_run_behind_it(toolkit):  # noqa: F811
    rid = kept(plant_for({}))
    got = ask(rid, "loop:cooling_water:supply", "loop:cooling_water:flow")
    assert got.verdict.standing == "used" and "states the cooling water loop's supply temperature as a fixed input" in got.verdict.words
    assert "The run that wrote this file" in got.missing and got.steps[2].standing == "unknown"


def test_a_component_is_used_through_the_property_package_and_one_no_stream_carries_is_excluded(worker):
    _, rid = made()
    got = ask(rid, "component:Two")
    assert got.verdict.standing == "used" and "enthalpy" in got.verdict.words and "property package" in got.verdict.words
    absent = ask(rid, "component:Unused")
    # some streams state no composition, so the file leaves the question open and names them
    assert absent.verdict.standing == "unknown" and "states no composition for" in absent.steps[0].words and absent.missing
    with pytest.raises(sheet.RefRefused, match="no chemical"):
        ask(rid, "component:Nothing")


def test_a_chemicals_missing_run_changes_an_input_behind_the_stream_the_trace_names(worker):
    _, rid = made(price=0.06)
    got = ask(rid, "component:Two")
    # J1 is below the duty and carries it too; X1 fills the stream the trace of the duty names
    assert got.missing.startswith("A run with an input that affects it as the only change") and "X1" in got.missing and "J1" not in got.missing
    assert "No run input sets its amount" in got.steps[2].words


def test_a_component_no_stream_carries_is_excluded_when_every_stream_states_its_composition(toolkit):  # noqa: F811
    doc = plant_for({})
    for s in doc["streams"]:
        s["stream_properties"].setdefault("phases", {"l": {"composition": [{"component_name": "One", "mass_fraction": 1.0}]}})
    got = ask(kept(doc), "component:Unused")
    assert got.verdict.standing == "excluded" and rungs(got)[:2] == ["no", "no"] and got.missing is None


# ── connected ───────────────────────────────────────────────────────────


def test_what_stands_upstream_or_on_the_loop_is_connected_and_no_more(worker):
    _, rid = made()
    up = ask(rid, "unit:X1")
    assert up.verdict.standing == "connected" and rungs(up) == ["yes", "unknown", "unknown"]
    assert "It is upstream" in up.steps[1].words and "solved with the whole plant" in up.steps[1].words and up.steps[0].refs[0] == "unit:X1"
    assert "X1" in up.missing
    beside = ask(rid, "unit:W1")
    assert beside.verdict.standing == "connected" and "cooling water loop" in beside.steps[0].words
    assert ask(rid, "loop:cooling_water").verdict.standing == "connected"


def test_no_stream_carries_a_price_or_a_cost(worker, monkeypatch):
    def priced(given: dict) -> dict:
        doc = PLANT_FOR(given)
        next(u for u in doc["units"] if u["id"] == "R1")["installed_costs"] = {"Shell": 30.0}
        return doc
    monkeypatch.setitem(globals(), "plant_for", priced)
    _, rid = made()
    for of, on in ((f"run-input:{CANE}", "stream:s2:massFlow"), ("stream:feed:price", "stream:feed:massFlow"), ("unit:R1:cost.installed", "stream:s2:massFlow")):
        got = ask(rid, of, on)
        assert rungs(got) == ["no", "unknown", "unknown"] and got.verdict.standing == "unknown", of
        assert "carry material and heat" in got.steps[0].words and "part of that solution" not in got.verdict.words, of
    # the amount of the same feed does run there
    assert ask(rid, "stream:feed:massFlow", "stream:s2:massFlow").steps[0].standing == "yes"


def test_a_unit_the_suppliers_total_leaves_out_is_not_said_to_stand_on_its_water(worker):
    _, rid = made()
    for on in ("loop:cooling_water:load", "loop:cooling_water:flow"):
        got = ask(rid, "unit:K2", on)
        assert got.steps[0].standing == "no" and "leaves K2 out" in got.steps[0].words, on
    beside = ask(rid, "unit:K2")
    assert beside.steps[0].standing == "unknown" and beside.verdict.standing == "unknown" and "does not say what supplies K2" in beside.steps[0].words
    assert ask(rid, "loop:cooling_water", "unit:K2:utility.cooling_water").steps[0].standing == "unknown"
    # one it counts is there
    assert ask(rid, "unit:K1").verdict.standing == "connected"


def test_a_duty_and_the_one_utility_that_carries_it_answer_alike(worker):
    _, rid = made()
    for on in ("loop:cooling_water:flow", "unit:W1:utility.cooling_water"):
        duty, utility = ask(rid, DUTY, on), ask(rid, "unit:E2:utility.cooling_water", on)
        assert rungs(duty) == rungs(utility) == ["yes", "yes", "unknown"] and "the same heat" in duty.steps[0].words, on


def test_a_second_way_to_a_number_is_a_tie_and_shows_no_order(worker):
    _, rid = made()
    got = ask(rid, "unit:W1:utility.cooling_water", "loop:cooling_water:load")
    assert rungs(got) == ["yes", "unknown", "unknown"] and "calculated another way" in got.steps[0].words


def test_what_stands_downstream_alone_is_said_to_run_the_other_way(worker):
    _, rid = made()
    got = ask(rid, "unit:J1")
    assert got.verdict.standing == "unknown" and rungs(got) == ["no", "unknown", "unknown"] and "run the other way" in got.steps[0].words


def test_an_input_the_run_set_is_held_whatever_stands_upstream(worker):
    _, rid = made(E2_T=303.0)
    got = ask(rid, "unit:X1", "unit:E2:input.T")
    assert got.verdict.standing == "excluded" and "is an input" in got.verdict.title and "an input with the value given to the run" in got.verdict.words


def test_an_input_left_alone_is_held_when_a_run_solved_again_reads_the_same_value(worker):
    _, rid = made()
    alone = ask(rid, "unit:X1", "unit:E2:input.T")
    assert alone.verdict.standing == "connected" and "No run here solved the plant again without setting it" in alone.steps[1].words
    made(price=0.06)
    got = ask(rid, "unit:X1", "unit:E2:input.T")
    assert got.verdict.standing == "excluded" and "1 run in this project did not set it" in got.steps[1].words


class Reckons(Plant):
    """A plant whose model works E2's outlet out as it solves, as an evaporator does its vapour share."""

    def __call__(self, op: str, args: dict):
        out = super().__call__(op, args)
        if op == "library_run" and self.given and "unit.E2.T" not in self.given:
            self.given = self.given | {"unit.E2.T": 301.0}
            out = out | {"parameters": [p | ({"value": 301.0} if p["key"] == "unit.E2.T" else {}) for p in PARAMETERS]}
        return out


def test_an_input_the_model_works_out_is_no_input_held(worker, monkeypatch):
    monkeypatch.setattr(simulator, "call", Reckons())
    _, rid = made()
    other, moved = made(price=0.06)
    for one in (rid, moved):
        got = ask(one, "unit:X1", "unit:E2:input.T")
        assert got.verdict.standing == "connected" and got.steps[1].standing == "unknown" and "calculates it when it solves the plant" in got.steps[1].words, one
    assert other.id[:6] in ask(rid, "unit:X1", "unit:E2:input.T").steps[1].words
    # and the run that has it so says where the number came from
    assert "the package starts from" in ask(moved, "unit:E2:input.T").steps[1].words


def test_an_input_an_imported_file_states_says_nothing_of_what_set_it(toolkit):  # noqa: F811
    got = ask(kept(plant_for({})), "unit:X1", "unit:E2:input.T")
    assert got.verdict.standing == "connected" and "states E2's temperature as an input" in got.steps[1].words and "simulator solved" not in got.verdict.words


def test_a_parameter_read_back_and_never_set_is_offered_to_no_scenario(worker, monkeypatch):
    more = [*PARAMETERS, {"key": "unit.J1.turnover", "label": "J1: turnover", "group": "unit J1", "unit": "hr", "value": 1.0, "kind": "number",
                          "note": "Placeholder.turnover, computed by the unit: read back, not set"}]
    monkeypatch.setitem(globals(), "PARAMETERS", more)
    monkeypatch.setitem(DEFAULTS, "unit.J1.turnover", 1.0)
    _, rid = made(price=0.06)
    held, _ = sheet.read(rid, project_id=TEST_PROJECT)
    assert held.settable("unit.J1.hold") and not held.settable("unit.J1.turnover")
    assert "a scenario can't set it" in ask(rid, "run-input:unit.J1.turnover").steps[2].words


def test_an_exchangers_vapour_share_is_told_with_no_volumes_unit(worker, monkeypatch):
    more = [*PARAMETERS, {"key": "unit.E1.V", "label": "E1: V", "group": "unit E1", "unit": "m3", "value": 0.5, "note": "a placeholder", "kind": "number"}]
    monkeypatch.setitem(globals(), "PARAMETERS", more)
    monkeypatch.setitem(DEFAULTS, "unit.E1.V", 0.5)
    _, rid = made(price=0.06)
    got = ask(rid, "run-input:unit.E1.V", "stream:heated:enthalpyFlow")
    assert got.of.unit == "" and "the package's own value, 0.5." in got.steps[1].words and "m3" not in got.verdict.words


def test_the_value_itself_is_named_as_itself(worker):
    _, rid = made()
    assert ask(rid, DUTY).verdict.title == "This is the value itself"


# ── demonstrated ────────────────────────────────────────────────────────


def test_two_runs_that_differ_in_the_input_alone_show_it_with_the_signed_change(worker):
    first, one = made(E2_T=302.0)
    second, two = made(E2_T=304.0)
    made(E2_T=306.0, price=0.07)
    got = ask(one, "unit:E2:input.T")
    assert got.verdict.standing == "demonstrated" and rungs(got) == ["yes", "yes", "yes"] and got.missing is None
    step = got.steps[2]
    assert [(r.runId, r.setTo.value, r.gave.value, r.against) for r in step.runs] == [
        (first.id, 302.0, value_of(one, DUTY), None), (second.id, 304.0, value_of(two, DUTY), first.id)]
    assert step.runs[1].change.value == pytest.approx(value_of(two, DUTY) - value_of(one, DUTY)) and step.runs[1].change.unit == "kJ/hr"
    assert "1 other run changes it together with other inputs" in step.words
    # a unit is shown by the input of it that the runs changed
    assert ask(one, "unit:E2").verdict.standing == "demonstrated"


def test_an_input_that_moved_nothing_over_the_values_tried_is_excluded(worker):
    _, one = made(price=0.06)
    made(price=0.08)
    got = ask(one, f"run-input:{CANE}")
    assert got.verdict.standing == "excluded" and got.steps[2].standing == "no" and "stays at" in got.lastVerified
    assert all(abs(r.change.value) <= STAY for r in got.steps[2].runs if r.change)
    priced = ask(one, f"run-input:{CANE}", PRICE)
    assert priced.verdict.standing == "demonstrated"


def test_one_input_of_a_unit_that_moved_nothing_leaves_its_others_open(worker, monkeypatch):
    more = [*PARAMETERS, {"key": "unit.J1.speed", "label": "J1: speed", "group": "unit J1", "unit": "", "value": 1.0, "note": "a placeholder", "kind": "number"}]
    monkeypatch.setitem(globals(), "PARAMETERS", more)
    monkeypatch.setitem(DEFAULTS, "unit.J1.speed", 1.0)
    _, one = made(J1_hold=3.0)
    made(J1_hold=4.0)
    got = ask(one, "unit:J1")
    assert got.verdict.standing == "unknown" and got.steps[2].standing == "unknown" and got.steps[2].runs and "1 other input" in got.steps[2].words


@pytest.mark.parametrize("of, given", [(f"run-input:{CANE}", {"price": 0.08}), ("unit:E2:input.T", {"E2_T": 310.0})])
def test_a_run_read_as_built_beside_one_solved_again_shows_no_effect_however_far_the_value_moved(worker, of, given):
    built, rid = made()
    changed, _ = made(**given)
    got = ask(rid, of)
    step = got.steps[2]
    assert step.standing == "unknown" and got.verdict.standing not in ("demonstrated", "excluded")
    assert built.id[:6] in step.words and "uses the package's first solution" in step.words
    assert [r.runId for r in step.runs] == [built.id, changed.id] and step.runs[1].change.value
    # the pair as fields says which of the two leaves it open
    assert got.tested.moved == "unknown" and got.tested.leftOpen.startswith(f"Run {built.id[:6]} has no changed inputs")
    # the run that was solved again needs one more alongside it, and its own value is no other one
    assert got.missing.startswith("One more run") and changed.id[:6] in got.missing and "Compare two runs that both have changed inputs" in got.missing


def test_two_runs_solved_again_settle_what_a_run_read_as_built_seems_to_show(worker, monkeypatch):
    monkeypatch.setitem(globals(), "DRIFT", 0.05)
    _, rid = made()
    made(price=0.06)
    _, two = made(price=0.08)
    for one in (rid, two):
        got = ask(one, f"run-input:{CANE}")
        assert got.verdict.standing == "excluded" and got.steps[2].standing == "no", one
        assert "olving again can itself change a value" in got.steps[2].words


def test_a_run_solved_again_with_the_same_inputs_stands_for_the_one_read_as_built(worker):
    built, rid = made()
    again, two = made(E2_T=DEFAULTS["unit.E2.T"])
    far, three = made(E2_T=310.0)
    for one in (rid, two, three):
        step = ask(one, "unit:E2:input.T").steps[2]
        assert step.standing == "yes" and {r.runId for r in step.runs} == {again.id, far.id}, one
        assert "One pair of runs differs" in step.words and built.id[:6] not in step.words
    mine = ask(rid, "unit:E2:input.T").steps[2].words
    assert "This run has no changed inputs" in mine and f"Run {again.id[:6]} has the same inputs and was solved again" in mine


def test_the_pair_that_answers_for_a_unit_names_the_input_it_tried_and_where_the_open_run_stands(worker):
    built, as_built = made()
    first, one = made(E2_T=302.0)
    second, two = made(E2_T=304.0)
    third, three = made(E2_T=309.0)
    _, elsewhere = made(E2_T=306.0, price=0.07)
    for rid in (one, two):
        got = ask(rid, "unit:E2")
        tried = got.tested
        assert (tried.input.ref, tried.moved, tried.leftOpen, tried.here, tried.why) == ("unit:E2:input.T", "yes", None, "pair", None)
        assert got.verdict.title == f"Yes: E2's heat duty moved with {tried.input.label}"
        # the pair holds the values the two runs read and gave, and the same rows are under the last rung
        assert {(r.runId, r.setTo.value, r.gave.value) for r in tried.runs} == {(first.id, 302.0, value_of(one, DUTY)), (second.id, 304.0, value_of(two, DUTY))}
        assert tried.runs[1].against == tried.runs[0].runId and all(r in got.steps[2].runs for r in tried.runs)
    assert ask(three, "unit:E2").tested.here == "pair" and third.id in {r.runId for r in ask(three, "unit:E2").tested.runs}
    # a run that set nothing, and one with another input changed as well, are outside, and it says why
    left = ask(as_built, "unit:E2").tested
    assert left.here == "outside" and "no changed inputs" in left.why and built.id not in {r.runId for r in left.runs}
    apart = ask(elsewhere, "unit:E2").tested
    assert apart.here == "outside" and "as well" in apart.why
    # asked of the input itself, the title says "it"
    assert ask(one, "unit:E2:input.T").verdict.title == "Yes: E2's heat duty moved with it"


def test_a_temperature_a_unit_holds_at_its_outlet_is_named_by_it(worker, monkeypatch):
    from openferment_core.engine import sheet_influence

    _, one = made(E2_T=302.0)
    made(E2_T=304.0)
    assert ask(one, "unit:E2").tested.input.label == "E2's outlet temperature"
    monkeypatch.setattr(sheet_influence, "_outlet_held", lambda read, u: [])
    assert ask(one, "unit:E2").tested.input.label == "E2's temperature"


def test_a_thing_no_two_runs_try_has_no_test_to_show(worker):
    _, one = made(E2_T=302.0)
    got = ask(one, "unit:E2")
    assert got.tested is None and "No two runs in this project differ only in E2's temperature" in got.steps[2].words
    # a pair that left the value where it was says so of the one input tried
    made(E2_T=302.0, price=0.09)
    still = ask(one, f"run-input:{CANE}").tested
    assert still.moved == "no" and still.input.label.endswith("price") and still.input.ref.endswith(CANE.rpartition(".")[2])


def handed_on(given: dict) -> dict:
    """The plant with K2's cooling water in the tower's total, and K3 giving the chilled water as much less heat as E2 gives
    the cooling water more, so the total on W1 stays where it is."""
    doc = PLANT_FOR(given)
    unit = {u["id"]: u for u in doc["units"]}
    chilled = 80.0 + unit["E2"]["utility_consumption_results"]["cooling_water"]
    unit["K2"]["utility_consumption_results"] = {"chilled_water": chilled, "cooling_water": -chilled}
    unit["K3"]["utility_consumption_results"] = {"chilled_water": -chilled}
    unit["W1"]["utility_consumption_results"]["cooling_water"] = 150.0
    unit["W1"]["design_results"]["Flow rate"] = 7.5
    return doc


def test_a_total_that_held_while_its_parts_moved_says_which_parts_and_asks_for_no_run(worker, monkeypatch):
    monkeypatch.setitem(globals(), "plant_for", handed_on)
    _, one = made(E2_T=302.0)
    made(E2_T=304.0)
    for of, moved_by in (("unit:E2:input.T", "It"), ("unit:E2", "E2's outlet temperature")):
        got = ask(one, of, "loop:cooling_water:load")
        assert got.verdict.standing == "used" and got.verdict.title == f"{moved_by} moved the parts of the cooling water loop's load, and the total held", of
        assert got.steps[2].standing == ("no" if of != "unit:E2" else got.steps[2].standing) and got.missing is None
        assert "E2 gives" in got.lastVerified and "less and K2" in got.lastVerified and "K2 passes on the heat of the chilled water, where K3 gives" in got.lastVerified
    # the same two runs still show the duty itself move
    assert ask(one, "unit:E2:input.T").verdict.standing == "demonstrated"


def test_a_total_that_held_with_every_part_in_place_is_a_value_that_held(worker):
    _, one = made(price=0.06)
    made(price=0.08)
    got = ask(one, f"run-input:{CANE}", "loop:cooling_water:load")
    assert got.verdict.standing == "excluded" and "its parts" not in got.steps[2].words


def sized(given: dict) -> dict:
    doc = PLANT_FOR(given)
    e2 = next(u for u in doc["units"] if u["id"] == "E2")
    e2 |= {"design_results": {"Area": 12.0}, "quantity_units_for_design_results": {"Area": "m^2"}}
    return doc


def test_a_size_of_a_units_design_stands_apart_from_its_heat_and_leaves_its_cost_open(worker, monkeypatch):
    monkeypatch.setitem(globals(), "plant_for", sized)
    _, rid = made(E2_T=302.0)
    made(E2_T=304.0)
    got = ask(rid, "unit:E2:result.Area")
    assert got.steps[0].standing == "no" and "a result of E2's design" in got.steps[0].words and "after it solves the streams" in got.steps[0].words
    assert got.verdict.standing == "unknown" and got.missing.startswith("The effect of E2's temperature")
    priced = ask(rid, "unit:E2:result.Area", PRICE)
    assert priced.steps[0].standing == "unknown" and "does not say which sizes each cost uses" in priced.steps[0].words
    # what a unit gives off is no size of it
    assert ask(rid, "unit:W1:result.Flow rate").steps[0].words.count("design") == 0


def held_until(hold: float):
    """The plant with a duty that J1's time moves from `hold` on."""
    def solved(given: dict) -> dict:
        far = given.get("unit.J1.hold", 0.0) >= hold
        return PLANT_FOR(given | ({"unit.X1.dT": 9.0} if far else {}))
    return solved


def test_a_change_the_solver_could_have_left_is_neither_shown_nor_ruled_out(worker, monkeypatch):
    def nudged(given: dict) -> dict:
        return PLANT_FOR(given | {"unit.X1.dT": DEFAULTS["unit.X1.dT"] + 1e-6 * given.get("unit.J1.hold", 0.0)})
    monkeypatch.setitem(globals(), "plant_for", nudged)
    _, one = made(J1_hold=3.0)
    _, two = made(J1_hold=4.0)
    moved = value_of(two, DUTY) - value_of(one, DUTY)
    assert 0 < abs(moved) < STAY * abs(value_of(one, DUTY))
    got = ask(one, "run-input:unit.J1.hold")
    assert got.steps[2].standing == "unknown" and got.verdict.standing not in ("demonstrated", "excluded")
    assert got.steps[2].runs[1].change.value == pytest.approx(moved) and "less than 0.001 %" in got.steps[2].words
    assert got.tested.moved == "unknown" and "less than 0.001 %" in got.tested.leftOpen
    assert "further apart" in got.missing


def test_a_move_under_other_settings_is_no_answer_for_a_run_whose_own_pairs_held_still(worker, monkeypatch):
    def solved(given: dict) -> dict:
        reached = given.get("unit.J1.hold", 0.0) if given.get("unit.E2.T") else 0.0
        return PLANT_FOR(given | {"unit.X1.dT": DEFAULTS["unit.X1.dT"] + reached})
    monkeypatch.setitem(globals(), "plant_for", solved)
    _, own = made(J1_hold=3.0)
    made(J1_hold=4.0)
    _, there = made(J1_hold=3.0, E2_T=302.0)
    made(J1_hold=4.0, E2_T=302.0)
    assert ask(there, "run-input:unit.J1.hold").verdict.standing == "demonstrated"
    got = ask(own, "run-input:unit.J1.hold")
    assert got.steps[2].standing == "unknown" and got.verdict.standing not in ("demonstrated", "excluded")
    assert "Both differ from this run in E2's temperature" in got.steps[2].words and "did not change, so the effect at this run's settings is unknown" in got.steps[2].words
    assert (got.tested.moved, got.tested.leftOpen) == ("unknown", "In the pair that includes this run, E2's heat duty did not change.")


def test_two_numbers_the_arithmetic_leaves_near_nothing_show_no_effect():
    assert sheet_influence._apart(1e-14, 3e-14) <= sheet_influence.MOVED and sheet_influence._apart(1.0, 3.0) > sheet_influence.MOVED


def test_a_move_in_the_seventh_pair_is_found_and_listed(worker, monkeypatch):
    monkeypatch.setitem(globals(), "plant_for", held_until(10.0))
    made_ = [made(J1_hold=float(h)) for h in range(3, 11)]
    got = ask(made_[0][1], "run-input:unit.J1.hold")
    step = got.steps[2]
    assert got.verdict.standing == "demonstrated" and len([r for r in step.runs if r.against]) == sheet_influence.MAX_PAIRS
    assert made_[-1][0].id in {r.runId for r in step.runs} and "6 of them are listed" in step.words


def test_pairs_left_unread_leave_a_value_that_held_still_open(worker, monkeypatch):
    monkeypatch.setattr(sheet_influence, "MAX_READ", 2)
    runs_ = [made(J1_hold=float(h)) for h in range(3, 7)]
    got = ask(runs_[0][1], "run-input:unit.J1.hold")
    assert got.steps[2].standing == "unknown" and "1 more pair" in got.steps[2].words and got.verdict.standing != "excluded"
    assert (got.tested.moved, got.tested.leftOpen) == ("unknown", "1 more pair was not read.")


def test_runs_that_differ_in_the_input_and_state_no_such_value_are_said_so(worker, monkeypatch):
    def without(given: dict) -> dict:
        doc = PLANT_FOR(given)
        if given.get("unit.J1.hold") == 4.0:
            doc["units"] = [u for u in doc["units"] if u["id"] != "K3"]
        return doc
    monkeypatch.setitem(globals(), "plant_for", without)
    _, one = made(J1_hold=3.0)
    made(J1_hold=4.0)
    got = ask(one, "run-input:unit.J1.hold", "unit:K3:utility.chilled_water")
    assert got.steps[2].standing == "unknown" and "states no value" in got.steps[2].words


def test_a_result_no_run_sets_names_the_input_behind_it(worker):
    _, rid = made()
    got = ask(rid, "stream:warm:temperature", "stream:heated:enthalpyFlow")
    assert got.steps[2].standing == "unknown" and "is not a run input" in got.steps[2].words and "X1" in got.missing


def test_what_is_missing_asks_for_no_run_the_project_holds(worker):
    made(E2_T=305.0, X1_dT=6.0)
    _, rid = made(E2_T=310.0, X1_dT=6.0)
    # done carries what E2 was told to reach, and the two runs above change that input only
    got = ask(rid, "stream:done:enthalpyFlow", "unit:W1:utility.cooling_water")
    assert got.missing.startswith("The effect of E2's temperature") and "Runs of this project already change that input only" in got.missing
    assert ask(rid, "unit:E2:input.T", "unit:W1:utility.cooling_water").verdict.standing == "demonstrated"


def test_runs_of_another_project_are_no_evidence(worker, client):  # noqa: F811
    _, one = made(E2_T=302.0)
    assert client.post("/api/projects", json={"id": "elsewhere", "name": "Elsewhere", "by": "A. Reader"}).status_code < 300
    with projects.using("elsewhere"):
        runs.run("sugarcane", None, [over("unit.E2.T", 304.0)], by="A. Reader")
    assert ask(one, "unit:E2:input.T").verdict.standing == "used"


# ── what is outside the plant ───────────────────────────────────────


def record(rid: str, kind: str, name: str) -> str:
    async def put():
        async with db.session() as s:
            await rows.put(s, t.contexts, TEST_PROJECT, rid, {"id": rid, "kind": kind, "name": name}, by="A. Reader")
    db.run(put())
    return f"context:{rid}"


@pytest.mark.parametrize("kind, words", [("weather", "regardless of the weather"), ("city", "regardless of the plant location"), ("region", "regardless of the plant location")])
def test_a_reading_of_the_place_is_excluded_when_the_runs_whole_list_names_none(worker, kind, words):
    _, rid = made()
    got = ask(rid, record(f"c-{kind}", kind, "Placeholder ground"))
    assert got.verdict.standing == "excluded" and rungs(got) == ["no", "no", "unknown"]
    assert words in got.verdict.words and "cooling water at 16.9 °C" in got.verdict.words and "loop:cooling_water:supply" in got.steps[1].refs
    assert f"The run read {len(PARAMETERS)} parameters" in got.lastVerified and got.of.label == "Placeholder ground"
    flow = ask(rid, f"context:c-{kind}", "loop:cooling_water:flow")
    assert "depends on the cooling water loop's supply temperature" in flow.verdict.words


def test_a_price_a_person_set_leaves_the_place_open_for_what_rests_on_it(worker):
    of = record("c-6", "city", "Placeholder city")
    _, rid = made(note="a quote with no place in it", price=0.09)
    got = ask(rid, of, PRICE)
    assert got.verdict.standing == "unknown" and rungs(got) == ["unknown", "unknown", "unknown"]
    assert "feed's price" in got.verdict.words and "names no place" in got.verdict.words and "source" in got.missing
    # the duty depends on no price, and the package's own price came from no person
    assert ask(rid, of).verdict.standing == "excluded"
    _, built = made()
    assert ask(built, of, PRICE).verdict.standing == "excluded"


def test_a_file_with_no_run_behind_it_leaves_the_weather_open_and_names_the_missing_run(toolkit):  # noqa: F811
    got = ask(kept(plant_for({})), record("c-1", "weather", "Placeholder station"))
    assert got.verdict.standing == "unknown" and rungs(got) == ["unknown"] * 3
    assert "The run that wrote this file" in got.missing and "16.9 °C" in got.lastVerified
    # Each step is read by itself on a panel, so it names what it speaks of.
    assert "does not say whether its model read" in got.verdict.words and got.steps[2].words == "The inputs for this file are not known, so two runs can't be compared."


def test_a_watershed_is_open_when_the_file_states_no_water_drawn(worker):
    _, rid = made()
    got = ask(rid, record("c-2", "watershed", "Placeholder basin"))
    assert got.verdict.standing == "unknown" and "water drawn from outside the plant" in got.missing


def test_a_watersheds_answer_says_what_water_arrives_and_what_leaves_and_claims_no_draw(worker, monkeypatch):
    def watered(given: dict) -> dict:
        doc = PLANT_FOR(given)
        doc["chemicals"].append({"id": "Water", "molar_mass": 10.0})
        for sid, source, sink, mass in (("makeup", "None", "M1", 40.0), ("spent", "S1", "None", 30.0)):
            doc["streams"].append({"id": sid, "source_unit_id": source, "sink_unit_id": sink, "stream_properties": {
                "total_mass_flow": mass, "temperature": 300.0, "pressure": 100000.0, "phases": {"l": {"composition": [{"component_name": "Water", "mass_fraction": 1.0}]}}}})
        return doc
    monkeypatch.setitem(globals(), "plant_for", watered)
    _, rid = made()
    got = ask(rid, record("c-7", "watershed", "Placeholder basin"))
    assert got.verdict.standing == "excluded" and "makeup at 40 kg/hr" in got.verdict.words and "spent at 30 kg/hr" in got.verdict.words
    assert "does not say whether" in got.verdict.words and "drew" not in got.verdict.words


def test_an_input_that_names_the_record_as_its_source_is_the_link(worker):
    of = record("c-3", "weather", "Placeholder station")
    _, rid = made(note="read from Placeholder station", E2_T=303.0)
    got = ask(rid, of)
    assert got.verdict.standing == "used" and got.of.ref == of and "E2's temperature" in got.verdict.words


def test_a_parameter_of_that_kind_leaves_the_question_open(worker, monkeypatch):
    more = [*PARAMETERS, {"key": "unit.W1.wet_bulb", "label": "W1: wet bulb", "group": "unit W1", "unit": "K", "value": 285.0, "note": "the air's wet bulb temperature",
                          "kind": "number"}]
    monkeypatch.setitem(globals(), "PARAMETERS", more)
    _, rid = made(price=0.09)
    got = ask(rid, record("c-4", "weather", "Placeholder station"))
    assert got.verdict.standing == "unknown" and "W1" in got.verdict.words


def test_a_general_reference_is_no_input_of_a_run(worker, monkeypatch):
    monkeypatch.setitem(scale_references.REFERENCES, "placeholder", SimpleNamespace(label="A placeholder size"))
    _, rid = made()
    got = ask(rid, "reference:placeholder")
    assert got.verdict.standing == "excluded" and got.of.label == "A placeholder size" and "the same for every plant" in got.verdict.words


def test_the_sun_is_asked_of_as_sunlight_and_weather(worker, monkeypatch):
    monkeypatch.setitem(scale_references.REFERENCES, "placeholder", SimpleNamespace(label="Sun and a placeholder"))
    _, rid = made()
    got = ask(rid, "reference:placeholder")
    assert got.verdict.standing == "excluded" and got.verdict.title == "No: this run did not use sunlight or weather"
    assert "none of them names sunlight or weather" in got.steps[1].words


# ── the ladder as a whole ───────────────────────────────────────────────


def test_no_answer_contradicts_its_own_steps(worker):
    """Every thing on the sheet against a value of each kind, over runs that differ in one input."""
    _, rid = made()
    made(E2_T=302.0)
    _, two = made(E2_T=304.0)
    made(X1_dT=6.0)
    for one in (rid, two):
        held, _ = sheet.read(one, project_id=TEST_PROJECT)
        things = [*held.values, *(f"unit:{u}" for u in held.units), *(f"stream:{k}" for k in held.streams), *(f"loop:{x}" for x in held.loops), *(f"run-input:{k}" for k in held.params)]
        for on in (DUTY, "stream:out:massFlow", "loop:cooling_water:flow", "unit:E2:input.T", PRICE, "stream:feed:price"):
            for of in things:
                got = ask(one, of, on)
                linked, used, shown = rungs(got)
                assert not (used == "no" and shown == "yes"), (of, on)
                assert got.verdict.standing != "excluded" or used != "yes" and shown != "yes" and got.missing is None, (of, on)
                assert got.verdict.standing != "demonstrated" or shown == "yes" and got.steps[2].runs, (of, on)
                assert got.verdict.standing != "used" or used == "yes", (of, on)
                assert got.verdict.standing != "connected" or linked == "yes", (of, on)
                assert got.verdict.standing in ("demonstrated", "excluded") or got.missing or got.verdict.title == "This is the value itself", (of, on)


# ── the route ───────────────────────────────────────────────────────────


def test_the_route_answers_and_refuses_in_words(worker, client):  # noqa: F811
    _, rid = made()
    path = f"/api/flowsheets/{rid}/influence"
    got = client.get(path, params={"of": "unit:E2:input.T", "on": DUTY})
    assert got.status_code == 200 and set(got.json()) == {"of", "on", "verdict", "steps", "lastVerified", "missing", "tested"}
    for of in ("", "x", "unit:NONE", "context:none", "context:", "reference:none", "component:", "run-input:none", "run-input:", "context:\x00", "unit:E2\x00", "component:\x00"):
        bad = client.get(path, params={"of": of, "on": DUTY})
        assert bad.status_code == 422 and bad.json()["detail"], of
    assert all(f"{x}:" in client.get(path, params={"of": "x", "on": DUTY}).json()["detail"] for x in ("unit", "loop", "run-input", "component", "context", "reference"))
    for on in ("", "unit:E2", "stream:done", "context:none", "run-input:unit.E2.T", "loop:cooling_water", "\x00"):
        bad = client.get(path, params={"of": "unit:E2", "on": on})
        assert bad.status_code == 422 and bad.json()["detail"], on
    assert client.get(path, params={"of": "unit:E2"}).status_code == 422
    assert client.get(path, params={"of": "x" * 500, "on": DUTY}).status_code == 422
    assert client.get("/api/flowsheets/nonesuch/influence", params={"of": "unit:E2", "on": DUTY}).status_code == 404
    record("c-5", "city", "Placeholder city")
    client.post("/api/projects", json={"id": "elsewhere", "name": "Elsewhere", "by": "A. Reader"})
    away = {"X-OpenFerment-Project": "elsewhere"}
    assert client.get(path, params={"of": "unit:E2", "on": DUTY}, headers=away).status_code == 404
