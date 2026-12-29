"""A study's scenarios (studies/scenarios.py; execution prompt §9.1 step 5;
ADR-006), offline.

The worker is test_runs.py's STAND-IN (the sugarcane plant's parameters, a small SFF file). A scenario is checked
against its plant's parameters and kept, one per plant, configuration and values; it refuses what the plant
cannot take; running it is an engine run whose basis names each value's author and which is `assumed`; a refused
run is saved with the scenario as a receipt; the Proforma screens' scenarios in the same table stay theirs. What
became of a scenario's run is said at every moment (`run_state`): none kept, under way, done, refused or failed
with a message, from that scenario's own runs in that project only; a scenario made again as its run ends keeps
the run.
"""
from __future__ import annotations

import threading

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from conftest import TEST_PROJECT
from openferment_core import db, llm, project_state, projects
from openferment_core.api import app
from openferment_core.engine import library, runs, simulator
from openferment_core.models import Origin, ProjectCreate, Quantity, ScenarioCreate, ScenarioValue
from openferment_core.studies import scenarios
from openferment_core.workers import WorkerCrashed, WorkerError

from test_runs import StandIn

# The model the service calls first: the one whose estimates these are.
MODEL = llm.DEFAULT_PRIMARY


@pytest.fixture
def worker(monkeypatch):
    stand_in = StandIn()
    monkeypatch.setattr(simulator, "call", stand_in)
    monkeypatch.setattr(library, "_PARAMETERS", {})
    return stand_in


def person(key: str, value: float, unit: str) -> ScenarioValue:
    return ScenarioValue(key=key, quantity=Quantity(value=value, unit=unit, origin=Origin(
        kind="person-assumption", by="Ada Moreno", at="2026-10-30", note="a delivered price quoted to us")))


def estimate(key: str, value: float, unit: str) -> ScenarioValue:
    return ScenarioValue(key=key, quantity=Quantity(value=value, unit=unit, origin=Origin(
        kind="model-estimate", by=MODEL, at="2026-10-30T12:00:00Z", note="a typical mill's crushing rate")))


def asked(**kw) -> ScenarioCreate:
    base = dict(title="A dearer cane", plant="sugarcane", by="Ada Moreno",
                values=[person("stream.sugarcane.price", 0.05, "USD/kg"),
                        estimate("stream.sugarcane.F_mass", 300000.0, "kg/hr")])
    return ScenarioCreate(**{**base, **kw})


def test_a_scenario_is_checked_against_its_plant_and_kept(worker):
    made = scenarios.make(asked())
    assert made.id.startswith("ssc-") and len(made.id) == 16 and made.kind == "engine"
    assert (made.plant, made.configuration, made.by, made.runIds) == ("sugarcane", None, "Ada Moreno", [])
    assert [v.quantity.origin.kind for v in made.values] == ["person-assumption", "model-estimate"]
    assert scenarios.listed() == [made] and scenarios.get(made.id) == made
    assert worker.calls == ["library_parameters"], "checking a scenario reads the plant's parameters and runs nothing"


def test_the_same_values_on_the_same_plant_are_one_scenario(worker):
    first = scenarios.make(asked())
    again = scenarios.make(asked(title="Dearer cane, renamed", by="Grace Hopper",
                                 values=list(reversed(first.values))))
    assert again.id == first.id and again.title == "Dearer cane, renamed" and again.by == "Ada Moreno"
    assert [s.id for s in scenarios.listed()] == [first.id]


@pytest.mark.parametrize("values, said", [
    ([person("stream.sugarcane.nothing", 1.0, "USD/kg")], "has no parameter stream.sugarcane.nothing"),
    ([person("stream.sugarcane.price", 0.05, "USD/t")], "must be in USD/kg"),
    ([person("unit.T202.vessel_type", 1.0, "")], "is a text result and can't be set"),
    ([person("stream.sugarcane.price", 0.05, "USD/kg"), estimate("stream.sugarcane.price", 0.04, "USD/kg")], "only once"),
    ([ScenarioValue(key="stream.sugarcane.price", quantity=Quantity(value=0.05, unit="USD/kg", basis="a placeholder basis",
                                                                    origin=Origin(kind="person-assumption", by="Ada Moreno",
                                                                                  at="2026-10-30")))],
     "remove the basis 'a placeholder basis'"),
])
def test_a_scenario_refuses_what_its_plant_cannot_take(worker, values, said):
    with pytest.raises(scenarios.ScenarioRefused, match=said):
        scenarios.make(asked(values=values))
    assert scenarios.listed() == []


def test_a_scenarios_value_is_an_assumption_or_an_estimate_with_its_moment():
    with pytest.raises(ValidationError, match="person's assumption or a model's estimate"):
        ScenarioValue(key="k", quantity=Quantity(value=1.0, unit="", origin=Origin(kind="record", ref="r-1")))
    with pytest.raises(ValidationError, match="needs the date it was set"):
        ScenarioValue(key="k", quantity=Quantity(value=1.0, unit="", origin=Origin(kind="model-estimate", by=MODEL)))
    with pytest.raises(ValidationError, match="one value per parameter"):
        ScenarioValue(key="k", quantity=Quantity(value=1.0, unit="", low=0.5, origin=Origin(
            kind="person-assumption", by="Ada Moreno", at="2026-10-30")))
    with pytest.raises(ValidationError, match="finite number"):
        ScenarioValue(key="k", quantity=Quantity(value="dear", unit="", origin=Origin(
            kind="person-assumption", by="Ada Moreno", at="2026-10-30")))


def test_a_plant_not_on_the_shelf_is_refused(worker):
    with pytest.raises(scenarios.ScenarioRefused, match="nosuch"):
        scenarios.make(asked(plant="nosuch"))


def test_running_a_scenario_is_an_engine_run_naming_each_values_author(worker):
    made = scenarios.make(asked())
    rep = scenarios.run(made.id, by="Ada Moreno")
    assert rep.run.status == "done" and rep.run.scenarioId == made.id and rep.run.provenance == "assumed"
    origins = {i.name: (i.quantity.origin.kind, i.quantity.origin.by) for i in rep.run.inputs}
    assert origins["stream.sugarcane.price"] == ("person-assumption", "Ada Moreno")
    assert origins["stream.sugarcane.F_mass"] == ("model-estimate", MODEL)
    assert scenarios.get(made.id).runIds == [rep.run.id]
    again = scenarios.run(made.id, by="Ada Moreno")
    assert again.run.id == rep.run.id and scenarios.get(made.id).runIds == [rep.run.id]
    # The scenario's run takes the library's one path: its values, sent as inputs at the library's interface, are
    # the same run.
    inputs = [i.model_dump(mode="json", exclude_none=True) for i in scenarios.inputs(made)]
    routed = TestClient(app).post("/api/library/sugarcane/run", json={"inputs": inputs, "by": "Grace Hopper"})
    assert routed.status_code == 200 and routed.json()["run"]["id"] == rep.run.id


def test_a_refused_run_is_kept_with_its_scenario_as_a_receipt(worker, monkeypatch):
    made = scenarios.make(asked())

    def refusing(op, args):
        if op == "library_run":
            raise WorkerError("Refused: infeasible here (BioSTEAM's InfeasibleRegion): M1 over 100 %")
        return worker(op, args)

    monkeypatch.setattr(simulator, "call", refusing)
    with pytest.raises(library.LibraryRefused, match="InfeasibleRegion"):
        scenarios.run(made.id, by="Ada Moreno")
    (receipt,) = scenarios.get(made.id).runIds
    assert runs.get(receipt).status == "refused" and runs.get(receipt).scenarioId == made.id


def test_the_proforma_screens_scenarios_stay_theirs_in_the_same_table(worker):
    project_state.put("scenarios", "sc-made-1", {"id": "sc-made-1", "modelId": "a-placeholder-flowsheet",
                                                 "kind": "biosteam", "name": "n", "description": "", "product": "",
                                                 "pinned": False}, "Ada Moreno")
    made = scenarios.make(asked())
    assert [s["id"] for s in project_state.load()["scenarios"]] == ["sc-made-1"]
    assert [s.id for s in scenarios.listed()] == [made.id]


def test_the_routes_make_read_run_and_refuse(worker):
    client = TestClient(app)
    made = client.post("/api/studies/scenarios", json=asked().model_dump(mode="json"))
    assert made.status_code == 200
    sid = made.json()["id"]
    assert [s["id"] for s in client.get("/api/studies/scenarios").json()] == [sid]
    assert client.get(f"/api/studies/scenarios/{sid}").json()["title"] == "A dearer cane"
    ran = client.post(f"/api/studies/scenarios/{sid}/run", json={"by": "Ada Moreno"})
    assert ran.status_code == 200 and ran.json()["run"]["scenarioId"] == sid
    assert client.get("/api/studies/scenarios/ssc-000000000000").status_code == 404
    bad = client.post("/api/studies/scenarios", json=asked(
        values=[person("stream.sugarcane.price", 0.05, "USD/t")]).model_dump(mode="json"))
    assert bad.status_code == 422 and "must be in USD/kg" in bad.json()["detail"]


def test_a_kept_value_its_plant_no_longer_reads_is_refused_in_words_at_the_route_and_the_tool(worker, monkeypatch):
    """A saved scenario whose value the plant's parameters refuse before anything runs (a key the plant no longer
    reads, as a package change would leave one) is a 422 with a message at its run route and the tool's refusal
    with a message, and nothing is kept (docs/api/studies.md)."""
    from openferment_core import tools
    from test_library import SUGARCANE_PARAMETERS

    made = scenarios.make(asked())
    fewer = [p for p in SUGARCANE_PARAMETERS if p["key"] != "stream.sugarcane.price"]

    def moved(op, args):
        answer = worker(op, args)
        return {**answer, "parameters": fewer} if op == "library_parameters" else answer

    monkeypatch.setattr(simulator, "call", moved)
    monkeypatch.setattr(library, "_PARAMETERS", {})
    ran = TestClient(app, raise_server_exceptions=False).post(f"/api/studies/scenarios/{made.id}/run",
                                                              json={"by": "Ada Moreno"})
    assert ran.status_code == 422, ran.text
    assert "stream.sugarcane.price" in ran.json()["detail"] and "no parameter" in ran.json()["detail"]
    tool = tools.run("engine_run", {"scenario": made.id}, tools.ToolContext(person="Ada Moreno"))
    assert tool.error.startswith("engine_run refused: ") and "stream.sugarcane.price" in tool.error, tool.error
    assert runs.listed() == [] and scenarios.get(made.id).runIds == [] and "library_run" not in worker.calls


def test_a_scenario_on_a_plant_that_takes_configurations_runs_in_its_default(worker):
    """A plant that takes configurations, a scenario naming none: made, checked against the parameters of the
    plant's default (engine/biosteam.py `default_configuration`) and run there, as every interface runs it."""
    from openferment_core.engine import biosteam

    default = biosteam.default_configuration("cane", None)
    assert default is not None
    client = TestClient(app)
    made = client.post("/api/studies/scenarios", json=asked(plant="cane", values=[
        person("stream.sugarcane.price", 0.05, "USD/kg")]).model_dump(mode="json"))
    assert made.status_code == 200, made.json()
    assert made.json()["configuration"] is None
    asked_for = [args.get("configuration") for op, args in worker.library.calls if op == "library_parameters"]
    assert asked_for == [default], "the parameters read are the default's"
    ran = client.post(f"/api/studies/scenarios/{made.json()['id']}/run", json={"by": "Ada Moreno"})
    assert ran.status_code == 200 and ran.json()["run"]["configuration"] == default


# ── what became of a scenario's run (`scenarios.run_state`) ─────────────


@pytest.fixture
def state():
    """`GET /api/studies/scenarios/{id}/run-state` as a page reads it: the state, the run and the words. How another
    test's asks ended is forgotten, as its rows are."""
    scenarios._KEPT_NONE.clear()
    client = TestClient(app)

    def read(sid: str, project: str = TEST_PROJECT) -> tuple[str, str | None, str | None]:
        answer = client.get(f"/api/studies/scenarios/{sid}/run-state", headers={projects.HEADER: project})
        assert answer.status_code == 200, answer.text
        got = answer.json()
        assert set(got) == {"scenarioId", "state", "runId", "words"} and got["scenarioId"] == sid
        return got["state"], got["runId"], got["words"]

    return read


class Held:
    """The stand-in worker, one op of it held from when it is asked (`came`) until the test lets it go."""

    def __init__(self, worker, op: str):
        self.worker, self.op, self.came, self.go = worker, op, threading.Event(), threading.Event()

    def __call__(self, op: str, args: dict):
        if op == self.op:
            self.came.set()
            assert self.go.wait(20), "the test never let the worker go"
        return self.worker(op, args)


def failing(worker, said: str):
    def call(op: str, args: dict):
        if op == "library_run":
            raise WorkerCrashed(said)
        return worker(op, args)

    return call


@pytest.mark.parametrize("op", ["library_parameters", "library_run", "sff_export"])
def test_a_scenarios_run_is_under_way_from_the_ask_until_it_is_kept(worker, state, monkeypatch, op):
    made = scenarios.make(asked())
    assert state(made.id) == ("none", None, None)
    held = Held(worker, op)
    monkeypatch.setattr(simulator, "call", held)
    monkeypatch.setattr(library, "_PARAMETERS", {})
    ask = threading.Thread(target=scenarios.run, args=(made.id,), kwargs={"by": "Ada Moreno"})
    ask.start()
    assert held.came.wait(20) and state(made.id) == ("running", None, None)
    held.go.set()
    ask.join(30)
    (run,) = runs.listed()
    assert state(made.id) == ("done", run.id, None) and scenarios.get(made.id).runIds == [run.id]


def test_a_refusal_says_the_plants_words_and_its_receipt(worker, state, monkeypatch):
    made = scenarios.make(asked())
    said = "infeasible here (BioSTEAM's InfeasibleRegion): M1 over 100 %"

    def refusing(op, args):
        if op == "library_run":
            raise WorkerError(f"Refused: {said}")
        return worker(op, args)

    monkeypatch.setattr(simulator, "call", refusing)
    with pytest.raises(runs.RunRefused) as refused:
        scenarios.run(made.id, by="Ada Moreno")
    assert state(made.id) == ("refused", refused.value.run_id, said)


def test_a_refusal_before_anything_runs_and_a_failure_say_their_words_until_the_next_ask(worker, state, monkeypatch):
    made = scenarios.make(asked())
    monkeypatch.setattr(simulator, "call", failing(worker, "the stand-in worker ended as it solved"))
    with pytest.raises(WorkerCrashed):
        scenarios.run(made.id, by="Ada Moreno")
    assert state(made.id) == ("failed", None, "WorkerCrashed: the stand-in worker ended as it solved")

    from test_library import SUGARCANE_PARAMETERS

    fewer = [p for p in SUGARCANE_PARAMETERS if p["key"] != "stream.sugarcane.price"]
    monkeypatch.setattr(simulator, "call", lambda op, args: {**worker(op, args), "parameters": fewer})
    monkeypatch.setattr(library, "_PARAMETERS", {})
    with pytest.raises(scenarios.ScenarioRefused) as refused:
        scenarios.run(made.id, by="Ada Moreno")
    assert state(made.id) == ("refused", None, str(refused.value)) and runs.listed() == []

    monkeypatch.setattr(simulator, "call", worker)
    monkeypatch.setattr(library, "_PARAMETERS", {})
    report = scenarios.run(made.id, by="Ada Moreno")
    assert state(made.id) == ("done", report.run.id, None), "the next ask's outcome stands in their place"


def test_a_run_of_the_plant_or_of_another_scenario_never_stands_for_a_scenarios_own(worker, state):
    runs.run("sugarcane", by="Ada Moreno")
    older = scenarios.make(asked(values=[person("stream.sugarcane.price", 0.04, "USD/kg")]))
    scenarios.run(older.id, by="Ada Moreno")
    made = scenarios.make(asked())
    assert len(runs.listed()) == 2 and state(made.id) == ("none", None, None)
    report = scenarios.run(made.id, by="Ada Moreno")
    assert state(made.id) == ("done", report.run.id, None)
    assert state(older.id) == ("done", scenarios.get(older.id).runIds[0], None)


def test_a_run_kept_before_its_scenario_was_told_is_found_by_the_scenario_its_row_names(worker, state):
    made = scenarios.make(asked())
    report = scenarios.run(made.id, by="Ada Moreno")
    db.run(scenarios._put(TEST_PROJECT, made, "Ada Moreno"))
    assert scenarios.get(made.id).runIds == [] and state(made.id) == ("done", report.run.id, None)


def test_a_run_another_scenario_of_the_same_values_asked_for_first_is_this_scenarios_too(worker, state):
    from openferment_core.engine import biosteam

    price = [person("stream.sugarcane.price", 0.05, "USD/kg")]
    unnamed = scenarios.make(asked(plant="cane", values=price))
    named = scenarios.make(asked(plant="cane", configuration=biosteam.default_configuration("cane", None), values=price))
    first = scenarios.run(unnamed.id, by="Ada Moreno")
    assert named.id != unnamed.id and state(named.id) == ("none", None, None)
    second = scenarios.run(named.id, by="Ada Moreno")
    assert second.run.id == first.run.id and second.run.scenarioId == unnamed.id
    assert state(named.id) == state(unnamed.id) == ("done", first.run.id, None)


def test_one_scenario_in_two_projects_has_a_run_state_in_each(worker, state, monkeypatch):
    other = projects.create(ProjectCreate(name="Another project", by="Ada Moreno")).id
    made = scenarios.make(asked())
    with projects.using(other):
        assert scenarios.make(asked()).id == made.id
    held = Held(worker, "library_run")
    monkeypatch.setattr(simulator, "call", held)
    ask = threading.Thread(target=scenarios.run, args=(made.id,), kwargs={"by": "Ada Moreno"})
    ask.start()
    assert held.came.wait(20)
    assert state(made.id)[0] == "running" and state(made.id, other) == ("none", None, None)
    held.go.set()
    ask.join(30)
    assert state(made.id)[0] == "done" and state(made.id, other) == ("none", None, None)


def test_a_scenario_the_project_does_not_hold_has_no_run_state(worker, state):
    answer = TestClient(app).get("/api/studies/scenarios/ssc-000000000000/run-state")
    assert answer.status_code == 404 and answer.json()["detail"] == "this project has no scenario ssc-000000000000"


def test_a_scenario_made_again_while_its_run_is_under_way_keeps_its_new_title_and_the_run(worker, state, monkeypatch):
    made = scenarios.make(asked())
    held = Held(worker, "library_run")
    monkeypatch.setattr(simulator, "call", held)
    ask = threading.Thread(target=scenarios.run, args=(made.id,), kwargs={"by": "Ada Moreno"})
    ask.start()
    assert held.came.wait(20)
    assert scenarios.make(asked(title="Dearer cane, renamed")).id == made.id
    held.go.set()
    ask.join(30)
    now = scenarios.get(made.id)
    assert now.title == "Dearer cane, renamed" and now.runIds == [state(made.id)[1]]
