"""A design input's unit and the values it can have (workers/design_inputs.py;
docs/api/runs.md, Design inputs), offline.

The words each unit was read from are found again in the installed package, whose files
are read and never imported. The plant is a STAND-IN: test_scales' column, solved for
the spacing a run is given by the package's own height relation, with an exchanger that
has a count, a pressure drop of zero and an input whose unit BioSTEAM leaves open. A
value no unit of its class can have is refused at every interface, with a message that
name the field, before the simulator is asked anything; a run that was saved before the
refusal opens as it was kept, names the field and the value it holds, and is no evidence
of an effect. The real solves are test_design_inputs_sim.py.
"""
from __future__ import annotations

import re
from collections import OrderedDict
from importlib.metadata import distribution
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from conftest import TEST_PROJECT
from openferment_core import api, db, params, project_state
from openferment_core.engine import library, runs, scales, sheet, simulator
from openferment_core.models import ComparisonCreate, Origin, Override, Quantity, ScenarioValue, StudyScenario
from openferment_core.studies import comparisons, scenarios
from openferment_core.workers import design_inputs

from test_library import over
from test_runs import StandIn
from test_scales import SPACING, STAGES, built, height_of, unit
from test_sff import COMPLETENESS, TAGS, VALIDATION, as_bytes, toolkit  # noqa: F401
from test_sheet import kept  # noqa: F401

GAP, WEIR, SHELLS, DROP, FURNACE = "unit.D1.tray_spacing", "unit.D1.weir_height", "unit.X1.N_shells", "unit.X1.dP0", "unit.X1.furnace_pressure"


def listed(key: str, value: float, note: str) -> dict:
    """A parameter as the worker writes it: its name's former unit, which is none for these."""
    uid, name = key.split(".")[1:]
    return {"key": key, "label": f"{uid}: {name}", "group": f"unit {uid}", "unit": design_inputs.FORMER.get(name, ""), "value": value, "note": note, "kind": "number"}


PARAMETERS = [listed(GAP, SPACING, "BinaryDistillation.tray_spacing"), listed(WEIR, 0.1, "BinaryDistillation.weir_height"),
              listed(SHELLS, 2, "HXprocess.N_shells"), listed(DROP, 0.0, "HXprocess.dP0"), listed(FURNACE, 500.0, "HXprocess.furnace_pressure"),
              {"key": "stream.feed.price", "label": "feed: price", "group": "prices", "unit": "USD/kg", "value": 0.05, "note": "a placeholder price", "kind": "number"}]
DEFAULTS = {p["key"]: p["value"] for p in PARAMETERS}


class Column(StandIn):
    """test_runs.py's stand-in with a column in the plant: a run's file has the inputs
    it was given and the height they make."""

    given: dict = {}

    def __call__(self, op: str, args: dict):
        if op == "library_parameters":
            return super().__call__(op, args) | {"parameters": PARAMETERS}
        if op == "library_run":
            self.calls.append(op)
            self.given = args["overrides"]
            return {"plant": args["plant"], "configuration": args["configuration"], "parameters": PARAMETERS, "libraryDefaults": DEFAULTS,
                    "overrides": self.given, "price": {"priced": True, "solvedPrice": 1.0, "units": {"solvedPrice": "USD/kg"}}}
        if op == "sff_export":
            got = DEFAULTS | self.given
            doc = built()
            column, exchanger = unit(doc, "D1"), unit(doc, "X1")
            column["design_input_specs"] |= {"tray_spacing": got[GAP], "weir_height": got[WEIR]}
            column["design_results"]["Height"] = height_of(STAGES - 1, got[GAP])
            exchanger["design_input_specs"] |= {"N_shells": got[SHELLS], "dP0": got[DROP], "furnace_pressure": got[FURNACE]}
            doc["metadata"]["openferment"] = args["metadata"]
            path = Path(args["path"])
            path.write_bytes(as_bytes(doc))
            return {"path": str(path), "sha256": "x", "bytes": path.stat().st_size, "validation": VALIDATION, "completeness": COMPLETENESS,
                    "tags": TAGS, "toolkit": "pisces_sff 0.2.4", "simulator": "BioSTEAM 2.54.0"}
        return super().__call__(op, args)

    def solved(self) -> int:
        return self.calls.count("library_run")


@pytest.fixture
def worker(monkeypatch):
    stand_in = Column()
    monkeypatch.setattr(simulator, "call", stand_in)
    monkeypatch.setattr(library, "_PARAMETERS", {})
    monkeypatch.setattr(sheet, "_KEPT", OrderedDict())
    return stand_in


@pytest.fixture
def client(worker) -> TestClient:
    return TestClient(api.app, base_url="http://127.0.0.1", headers={"X-OpenFerment-Project": TEST_PROJECT})


def solve(former: bool = False, **given):
    """A run with the inputs named, as this version keeps it; `former`, as one was saved
    before a unit was named."""
    keys = {"gap": GAP, "weir": WEIR, "shells": SHELLS, "drop": DROP, "price": "stream.feed.price"}
    values = [over(keys[k], v) for k, v in given.items()]
    return runs.run("sugarcane", None, values, by="A. Reader", as_kept={o.key: "" for o in values if former and o.key != "stream.feed.price"}).run


def before(monkeypatch, **given):
    """A run saved before the limits: the number reached the simulator, and its answer was
    saved."""
    with monkeypatch.context() as m:
        m.setattr(params, "refused", lambda *a: None)
        return solve(former=True, **given)


def asked(key: str, value: float, unit_: str) -> dict:
    return {"key": key, "quantity": {"value": value, "unit": unit_, "origin": {"kind": "person-assumption", "by": "Ada Moreno", "at": "2026-12-01T08:00:00Z"}}}


def scenario(client: TestClient, key: str, value: float, unit_: str):
    return client.post("/api/studies/scenarios", json={"title": "A changed column", "plant": "sugarcane", "by": "Ada Moreno", "values": [asked(key, value, unit_)]})


def library_run(client: TestClient, key: str, value: float, unit_: str):
    said = asked(key, value, unit_)
    return client.post("/api/library/sugarcane/run", json={"inputs": [{"name": key, "quantity": said["quantity"]}], "by": "Ada Moreno"})


def column(record_id: str):
    ladder = scales.scales(record_id, "unit:D1", project_id=TEST_PROJECT)
    return next(s.data.bodies[0] for s in ladder.stops if s.id == "vessel"), {s.id for s in ladder.stops}, {s.label: s.why for s in ladder.skipped if s.path == "construction"}


# ── the table ───────────────────────────────────────────────────────────


def flat(text: str) -> str:
    return re.sub(r"\s+", " ", text)


def source(where: str) -> str:
    """The text of a file of an installed package, or of this one."""
    package = where.partition("/")[0]
    at = Path(library.__file__).parents[2] / where if package == "openferment_core" else Path(str(distribution(package).locate_file(where)))
    return flat(at.read_text(encoding="utf-8"))


def test_every_unit_is_found_in_the_words_of_the_installed_package():
    files = {d.where for entries in design_inputs.TABLE.values() for d in entries}
    words = {f: source(f) for f in files}
    missing = [f"{name}: “{d.quote}” in {d.where}" for name, entries in design_inputs.TABLE.items() for d in entries if flat(d.quote) not in words[d.where]]
    assert not missing, "the package changed the words a unit was read from: read them again"


def test_a_name_that_means_two_things_is_read_by_its_class():
    share, volume = design_inputs.held("V", "HXutility"), design_inputs.held("V", "BatchCrystallizer")
    assert (share.unit, share.noun, volume.unit, volume.limits) == ("", "of it vapour", "m3", None)
    assert design_inputs.held("V", "WasteVaporCondenser") is share, "a class a package builds on another holds what that one holds"
    assert design_inputs.held("V", "Mixer") is None and design_inputs.held("no_such_input", "HXutility") is None
    assert design_inputs.of_parameter(GAP, "BinaryDistillation.tray_spacing").unit == "mm"
    assert design_inputs.of_parameter("stream.feed.price", "a placeholder price") is None


@pytest.mark.parametrize("name, cls, can, cannot", [
    ("tray_spacing", "BinaryDistillation", [0.001, 450, 450.5, 5000], [0, -0.0, -450, float("nan"), float("inf")]),
    ("weir_height", "ShortcutColumn", [0.001, 0.999], [0, 1, -0.1]),
    ("open_tray_area", "BinaryDistillation", [0.06, 1], [0.059, 1.001, 0]),
    ("k", "BinaryDistillation", [1.0001], [1, 0.9]),
    ("U", "HXutility", [0.01], [0, -1.28]),
    ("V", "HXutility", [0, 0.5, 1], [-0.01, 1.01]),
    ("N_shells", "HXprocess", [1, 2.0], [0, -1, 2.5]),
    ("N", "NRELAnaerobicBatchBioreactor", [2], [1, 2.5]),
    ("tau", "StorageTank", [0, 12], [-1]),
    ("T", "HXutility", [0.1, 300], [0, -5]),
    ("dP0", "HXprocess", [0, -1000, 1000], []),
    ("Rmin", "BinaryDistillation", [0], []),
])
def test_a_limit_holds_at_its_edge_and_zero_is_judged_input_by_input(name, cls, can, cannot):
    held = design_inputs.held(name, cls)
    for v in can:
        assert design_inputs.refused(held.limits, v, held.unit or "") is None, v
    for v in cannot:
        assert design_inputs.refused(held.limits, v, held.unit or ""), v


def refused(key: str, note: str, unit_: str, value: float) -> str | None:
    return design_inputs.refused(design_inputs.limits_of(key, note, unit_), value, unit_)


def test_an_input_no_entry_names_is_held_to_what_its_unit_rules_out():
    def of(name: str, unit_: str, value: float):
        return refused(f"unit.X9.{name}", f"Placeholder.{name}", unit_, value)

    assert of("T_condenser", "K", 0) == "is 0 K, and it has to be above absolute zero: a temperature in kelvins starts there"
    assert of("dT_approach", "K", -5) is None and of("pressure_drop", "Pa", -5) is None, "a difference may be below zero"
    assert of("share", "", -3) is None, "nothing is known of it, so nothing is claimed"


@pytest.mark.parametrize("key, unit_, can, cannot", [
    ("tea.operating_days", "d/yr", [0.5, 330, 350.4, 366], [0, -10, 400]),
    ("tea.startup_months", "month", [0, 3, 4.5], [-1]),
    ("tea.finance_years", "yr", [1, 10], [0, -1, 10.5]),
    ("feed.moisture", "", [0, 0.2], [-0.1, 1, 1.2]),
    ("feed.dry.Placeholder", "", [0, 1], [-0.1, 1.1]),
    ("rxn.R1.reactions.0", "", [0, 0.5, 1], [-0.1, 1.2]),
    # A price may lie below zero and a share the package holds as 1 may be less of it.
    ("stream.placeholder.price", "USD/kg", [0, 0.02, -0.02], []),
    ("tea.startup_FOCfrac", "", [1, 0.9], []),
])
def test_a_setting_of_the_plant_is_held_to_what_it_means(key, unit_, can, cannot):
    assert [v for v in can if refused(key, "", unit_, v)] == [] and [v for v in cannot if not refused(key, "", unit_, v)] == []


@pytest.mark.parametrize("start", design_inputs.SETTINGS)
def test_the_line_behind_each_setting_stands_in_the_file_named(start):
    at = design_inputs.SETTINGS[start]
    assert flat(at.quote) in source(at.where)


# ── what the plant's list says about each input ────────────────────────────


def test_each_input_is_listed_with_its_unit_what_it_rests_on_and_what_it_has_to_be(worker):
    specs = {s.key: s for s in library.parameters("sugarcane").specs}
    gap, share, shells, drop, open_ = (specs[k] for k in (GAP, WEIR, SHELLS, DROP, FURNACE))
    assert (gap.unit, gap.unitBasis.source, gap.unitBasis.words) == ("mm", "engine", "BioSTEAM counts it in mm.")
    assert gap.unitBasis.evidence == "“Tray spacing (225-600 mm)”, biosteam/units/distillation.py"
    assert (gap.limits.above, gap.limits.words, gap.limits.why) == (0, "above zero", "it is the height from one tray to the next")
    assert "225 to 600 mm" in gap.limits.customary and (gap.min, gap.max) == (None, None), "a customary range is told and holds no value"
    assert (share.unit, share.unitBasis.noun) == ("", "of the tray spacing") and (shells.unitBasis.noun, shells.limits.whole) == ("shells", True)
    assert (drop.unit, drop.limits) == ("Pa", None)
    assert (open_.unit, open_.unitBasis.source) == ("", "open") and "leaves its unit open" in open_.unitBasis.words and open_.limits is None
    assert specs["stream.feed.price"].unitBasis is None


# ── refused before anything is solved ───────────────────────────────────


@pytest.mark.parametrize("door", [scenario, library_run])
@pytest.mark.parametrize("key, value, unit_, said", [
    (GAP, 0, "mm", "D1 tray spacing is 0 mm, and it has to be above zero: it is the height from one tray to the next."),
    (GAP, -450, "mm", "D1 tray spacing is -450 mm, and it has to be above zero"),
    (WEIR, 0, "", "D1 weir height is 0, and it has to be above 0 and below 1"),
    (SHELLS, 2.5, "", "X1 N shells is 2.5, and it has to be a whole number, one or more."),
    (GAP, 450, "", "mm"), (GAP, 0.45, "m", "mm"), (GAP, 450, "degC", "mm"),
])
def test_a_value_the_input_cannot_have_is_refused_in_words_and_never_reaches_the_solver(client, worker, door, key, value, unit_, said):
    answer = door(client, key, value, unit_)
    assert answer.status_code == 422 and key in answer.json()["detail"] and said in answer.json()["detail"], answer.text
    assert worker.solved() == 0 and runs.listed() == [] and scenarios.listed() == []


@pytest.mark.parametrize("text", ["NaN", "Infinity", "-Infinity", "1e999"])
@pytest.mark.parametrize("path, body", [
    ("/api/studies/scenarios", '{"title":"t","plant":"sugarcane","by":"Ada Moreno","values":[{"key":"%s","quantity":%s}]}'),
    ("/api/library/sugarcane/run", '{"by":"Ada Moreno","inputs":[{"name":"%s","quantity":%s}]}'),
])
def test_a_number_that_is_not_finite_is_refused_at_both_doors(client, worker, path, body, text):
    quantity = '{"value":%s,"unit":"mm","origin":{"kind":"person-assumption","by":"Ada Moreno","at":"2026-12-01T08:00:00Z"}}' % text
    answer = client.post(path, content=body % (GAP, quantity), headers={"content-type": "application/json"})
    assert answer.status_code == 422 and worker.solved() == 0, answer.text


def test_a_valid_value_and_a_zero_that_means_something_are_solved(client, worker):
    for key, value, unit_ in ((GAP, 450.5, "mm"), (DROP, 0, "Pa"), (DROP, -10, "Pa"), (SHELLS, 3, "")):
        made = scenario(client, key, value, unit_)
        assert made.status_code == 200, made.text
        ran = client.post(f"/api/studies/scenarios/{made.json()['id']}/run", json={"by": "Ada Moreno"})
        assert ran.status_code == 200, ran.text
        (given,) = [i for i in ran.json()["run"]["inputs"] if i["name"] == key]
        assert (given["quantity"]["value"], given["quantity"]["unit"]) == (value, unit_)
        assert ran.json()["parameters"]["impossible"] == {}
    assert worker.solved() == 4


def test_a_reading_from_the_bench_is_held_to_the_same_limits(client, worker):
    """A deposited reading is checked at the value it converts to, in the parameter's own unit."""
    entry = {"id": "de-1", "measureId": "m-gap", "stepId": "s-1", "at": "2026-12-01T08:00:00Z", "value": 0.0, "unit": "mm", "raw": "a placeholder reading", "confirmed": True}
    project_state.put("depositions", "dep-1", {
        "id": "dep-1", "runbookId": "rb-1", "protocolId": "pr-1", "operatorId": None, "state": "running", "startedAt": "2026-12-01T08:00:00Z", "closedAt": None,
        "entries": [entry], "observations": [], "reconciliation": None, "sampleTimes": {}}, by="Ada Moreno")
    quantity = {"value": 0.0, "unit": "mm", "origin": {"kind": "measurement", "ref": "dep-1/de-1"}}
    for path, body in (("/api/studies/scenarios", {"title": "t", "plant": "sugarcane", "by": "Ada Moreno", "values": [{"key": GAP, "quantity": quantity}]}),
                       ("/api/library/sugarcane/run", {"by": "Ada Moreno", "inputs": [{"name": GAP, "quantity": quantity}]})):
        answer = client.post(path, json=body)
        assert answer.status_code == 422 and "D1 tray spacing is 0 mm" in answer.json()["detail"], answer.text
    assert worker.solved() == 0


# ── a scenario the project saved before ──────────────────────────────────


def as_kept_before(value: float) -> str:
    """A scenario as the project had it before the unit was named: a bare number, its
    row written straight to the table."""
    values = [ScenarioValue(key=GAP, quantity=Quantity(value=value, unit="", origin=Origin(kind="person-assumption", by="Ada Moreno", at="2026-12-01T08:00:00Z")))]
    row = StudyScenario(id=scenarios.scenario_id("sugarcane", None, values), title="Kept before", plant="sugarcane", values=values, by="Ada Moreno", at="2026-12-01T08:00:00Z")
    db.run(scenarios._put(TEST_PROJECT, row, "Ada Moreno"))
    return row.id


@pytest.mark.parametrize("value, said", [(0, "is 0 mm"), (-450, "is -450 mm")])
def test_an_impossible_scenario_kept_before_opens_and_is_refused_when_it_is_run_again(client, worker, value, said):
    sid = as_kept_before(value)
    assert client.get(f"/api/studies/scenarios/{sid}").json()["values"][0]["quantity"]["value"] == value
    again = client.post(f"/api/studies/scenarios/{sid}/run", json={"by": "Ada Moreno"})
    assert again.status_code == 422 and "D1 tray spacing" in again.json()["detail"] and said in again.json()["detail"], again.text
    assert worker.solved() == 0 and runs.listed() == []
    assert client.get(f"/api/studies/scenarios/{sid}").json()["runIds"] == [], "a refused value keeps no run and leaves the record as it was"


def test_a_valid_scenario_kept_before_runs_as_the_run_it_had(client, worker):
    value = Override(scope="library:sugarcane", key=GAP, value=450, by="Ada Moreno", at="2026-12-01T08:00:00Z")
    was = runs.run("sugarcane", None, [value], by="Ada Moreno", as_kept={GAP: ""}).run
    ran = client.post(f"/api/studies/scenarios/{as_kept_before(450)}/run", json={"by": "Ada Moreno"})
    assert ran.status_code == 200 and ran.json()["run"]["id"] == was.id and worker.solved() == 1, "one run, answered from its row"
    fresh = scenario(client, GAP, 450, "mm").json()["id"]
    now = client.post(f"/api/studies/scenarios/{fresh}/run", json={"by": "Ada Moreno"}).json()["run"]
    assert now["id"] != was.id and [i["quantity"]["unit"] for i in now["inputs"] if i["name"] == GAP] == ["mm"]


# ── a run the project saved before ───────────────────────────────────────


def test_a_kept_run_names_the_field_and_the_value_it_holds_and_no_other(worker, monkeypatch):
    run = before(monkeypatch, gap=0, drop=0)
    read = runs.report(run.id).parameters
    assert next(v.value for v in read.values if v.key == GAP) == 0 and list(read.impossible) == [GAP], "a pressure drop of zero is a value like any other"
    assert read.impossible[GAP].startswith("D1 tray spacing is 0 mm, and it has to be above zero")

    held, _ = sheet.read(run.sff.recordId, project_id=TEST_PROJECT)
    shown = held.values["unit:D1:input.tray_spacing"]
    assert (shown.value, shown.unit, shown.unitBasis.source) == (0, "mm", "engine") and shown.impossible == read.impossible[GAP]
    assert held.values["unit:X1:input.dP0"].impossible is None and held.values["unit:X1:input.dP0"].value == 0
    found = [f for f in held.sheet.findings if f.checkId == "INPUT-LIMITS"]
    assert [(f.unitIds, f.status, f.severity, f.message) for f in found] == [(["D1"], "fail", "error", shown.impossible)]
    assert [held.sheet.findings.index(f) for f in found] == [n for n in next(u for u in held.sheet.units if u.id == "D1").findings if held.sheet.findings[n] in found]

    traced = sheet.trace(run.sff.recordId, "unit:D1:input.tray_spacing", project_id=TEST_PROJECT)
    assert traced.value == 0 and traced.unit == "mm" and shown.impossible in traced.words
    assert any(b.label == "Unit" and "Tray spacing (225-600 mm)" in b.value for b in traced.basis)


def test_a_sound_run_has_no_such_finding_and_an_open_unit_is_said_to_be_open(worker):
    held, _ = sheet.read(solve(gap=450).sff.recordId, project_id=TEST_PROJECT)
    assert not [f for f in held.sheet.findings if f.checkId == "INPUT-LIMITS"] and not [r for r, v in held.values.items() if v.impossible]
    open_ = held.values["unit:X1:input.furnace_pressure"]
    assert (open_.unit, open_.unitBasis.source) == ("", "open") and "500 psig" in open_.unitBasis.words
    assert (held.values["unit:X1:input.N_shells"].unit, held.values["unit:X1:input.N_shells"].unitBasis.noun) == ("", "shells")


def test_a_unit_the_file_states_is_the_files_and_another_simulators_bare_number_claims_none(toolkit):  # noqa: F811
    doc = built()
    unit(doc, "D1")["design_input_specs"]["tray_spacing"] = {"value": 0.0, "units": "ft"}
    stated, _ = sheet.read(kept(doc, "stated.sff.json"), project_id=TEST_PROJECT)
    v = stated.values["unit:D1:input.tray_spacing"]
    assert (v.unit, v.unitBasis.source, v.impossible) == ("ft", "file", None), "the limits are in the engine's unit, and this one is the file's"
    doc = built()
    doc["metadata"]["process_simulator"] = {"name": "Another simulator", "version": "1"}
    other, _ = sheet.read(kept(doc, "other.sff.json"), project_id=TEST_PROJECT)
    v = other.values["unit:D1:input.tray_spacing"]
    assert (v.value, v.unit, v.unitBasis, v.impossible) == (SPACING, "", None, None)


def test_a_missing_an_impossible_and_an_unknown_spacing_are_three_things(toolkit):  # noqa: F811
    def drawn(change, name: str):
        doc = built()
        change(doc, unit(doc, "D1")["design_input_specs"])
        return column(kept(doc, name))

    body, _, why = drawn(lambda doc, s: s.pop("tray_spacing"), "missing.sff.json")
    assert body.noSpacing == "no spacing recorded" and "states no tray spacing" in why["Shell: tray spacing"]
    body, ids, why = drawn(lambda doc, s: s.update(tray_spacing=0), "zero.sff.json")
    assert body.noSpacing == "spacing recorded as 0 mm" and "above zero" in why["Shell: tray spacing"] and "internals" not in ids
    body, _, why = drawn(lambda doc, s: doc["metadata"].update(process_simulator={"name": "Another simulator", "version": "1"}), "unknown.sff.json")
    assert body.noSpacing == "spacing recorded as 500, unit unknown" and "its unit is unknown" in why["Shell: tray spacing"]
    body, ids, _ = drawn(lambda doc, s: None, "sound.sff.json")
    assert body.noSpacing is None and body.trays == STAGES - 1 and "internals" in ids


# ── evidence ────────────────────────────────────────────────────────────


def test_an_impossible_run_is_no_evidence_of_an_effect_and_the_words_name_it(worker, monkeypatch):
    base, tall, bad = solve(gap=450), solve(gap=500), before(monkeypatch, gap=0)
    height = "unit:D1:result.Height"

    def shown(run):
        got = sheet.influence(run.sff.recordId, "unit:D1:input.tray_spacing", height, project_id=TEST_PROJECT)
        return next(s for s in got.steps if s.kind == "demonstrated")

    step = shown(base)
    assert step.standing == "yes" and f"Run {bad.id[:6]} is left out: D1 tray spacing is 0 mm" in step.words
    assert {r.runId for r in step.runs} == {base.id, tall.id}
    step = shown(bad)
    assert "This run is no evidence of an effect: D1 tray spacing is 0 mm" in step.words


def test_with_one_sound_run_and_an_impossible_one_nothing_is_demonstrated(worker, monkeypatch):
    base, bad = solve(gap=450), before(monkeypatch, gap=0)
    got = sheet.influence(base.sff.recordId, "unit:D1:input.tray_spacing", "unit:D1:result.Height", project_id=TEST_PROJECT)
    step = next(s for s in got.steps if s.kind == "demonstrated")
    assert step.standing == "unknown" and f"Run {bad.id[:6]} is left out" in step.words


# ── a comparison ────────────────────────────────────────────────────────


def compared(*of) -> list[dict]:
    made = comparisons.make(ComparisonCreate(title="Two columns", runIds=[r.id for r in of], by="Ada Moreno"))
    return next(v["values"] for v in made.artifact.output["values"] if v["key"] == GAP)


def test_a_comparison_reads_one_input_in_one_unit(worker):
    built_as_is, now, then = solve(), solve(gap=450), solve(former=True, gap=600)
    assert [(c["value"], c["unit"]) for c in compared(built_as_is, now, then)] == [(SPACING, "mm"), (450, "mm"), (600, "mm")]
    assert [(c["value"], c["unit"]) for c in compared(built_as_is, then)] == [(SPACING, ""), (600, "")], "a comparison of older runs reads as it did"
