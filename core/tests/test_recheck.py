"""Which results used a record that has since changed. Fields and numbers are placeholders."""
from __future__ import annotations

from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient
from test_train import _record as _pool_record
from test_train import (  # noqa: F401  (pureOS's stand-ins and fixtures)
    spec_of,
    stand_in_pool,
    store,
    worker,
)

from openferment_core import api, artifacts, biorepo, db, params, project_state, projects
from openferment_core.engine import runs as engine_runs
from openferment_core.models import (
    BasisInput,
    BasisSource,
    Candidate,
    ComputedBasis,
    EngineRun,
    ParameterSpec,
    ParameterValue,
    ParamResolveRequest,
    Quantity,
    ReviewDecision,
    StudyComparison,
)
from openferment_core.pureos import train_spec
from openferment_core.studies import recheck

MADE = "2000-01-01T00:00:00Z"
DECIDED = datetime(2000, 1, 2, tzinfo=UTC)


def _record(value, unit="g L-1", status="verified", at=DECIDED, earlier=(), **decision):
    """A record's newest row, as `biorepo.latest` gives it; extracted as 20 g L-1."""
    return {"document_id": "D1", "field": "a-field", "value": value, "value_text": None, "unit": unit,
            "status": status, "created_at": at, "earlier": list(earlier),
            "body": {"decision": {"reviewer": "Ada Moreno", **decision},
                     "candidate": {"value": 20.0, "unit": "g L-1"}}}


def _used(value, unit="g L-1", rid="rec-1", name="x record"):
    return BasisInput(name=name, value=value, unit=unit, source=BasisSource(kind="record", id=rid))


def _reads(aid):
    return BasisInput(name="run 1", value=aid, unit="", source=BasisSource(kind="artifact", id=aid))


def _basis(aid, *inputs, at=MADE):
    return ComputedBasis(tool="a-tool", toolVersion="1", inputs=list(inputs), artifactId=aid, at=at)


def _run(run_id, aid):
    return EngineRun(id=run_id, plant="placeholder", tool="a-tool", toolVersion="1", inputs=[], overrides=[],
                     status="done", artifactId=aid, provenance="unverified", at=MADE, by="Ada Moreno")


def _rows(latest, *bases, runs=(), comparisons=(), books=()):
    return recheck.rows(latest, list(bases), list(runs), list(comparisons), list(books))


def test_equal_value_in_another_unit_is_dropped():
    assert _rows({"rec-1": _record(20.0)}, _basis("a", _used(20000, "mg L-1"))) == []


def test_correction_reaches_a_run_two_results_away():
    comparison = StudyComparison(id="c", title="t", runIds=["run-c"], artifactId="c", provenance="unverified",
                                 by="Ada Moreno", at=MADE)
    books = [{"id": "rb-artifact", "title": "By result", "lockedAt": MADE, "predictions": [{"artifactId": "c"}]},
             {"id": "rb-record", "title": "By record", "predictions": [{"recordIds": ["rec-1"]}]},
             {"id": "rb-other", "title": "Neither", "predictions": [{"artifactId": "z"}]}]
    (row,) = _rows({"rec-1": _record(30.0)}, _basis("a", _used(20)), _basis("b", _reads("a")),
                   _basis("c", _reads("b")), _basis("z"), runs=[_run("run-c", "c")],
                   comparisons=[comparison], books=books)
    assert (row["used"], row["now"], row["unit"], row["change"]) == (20.0, 30.0, "g L-1", 0.5)
    assert (row["runs"], row["comparisons"], row["results"]) == (["run-c"], ["c"], ["a", "b"])
    assert row["runbooks"] == [{"id": "rb-artifact", "title": "By result", "lockedAt": MADE},
                               {"id": "rb-record", "title": "By record", "lockedAt": None}]


def test_rejected_record_sorts_first():
    latest = {"rec-1": _record(40.0), "rec-2": _record(20.0, status="rejected", rejectReason="a reason")}
    first, second = _rows(latest, _basis("a", _used(20)), _basis("b", _used(20, rid="rec-2")))
    assert (first["recordId"], first["rejected"], first["used"], first["now"], first["change"]) == (
        "rec-2", True, 20.0, None, None)
    assert (first["rejectReason"], first["reviewer"]) == ("a reason", "Ada Moreno")
    assert (second["recordId"], second["change"]) == ("rec-1", 1.0)


def test_units_that_do_not_convert_keep_both_values():
    (row,) = _rows({"rec-1": _record(5.0, "h")}, _basis("a", _used(20)))
    assert (row["used"], row["usedUnit"], row["now"], row["unit"]) == (20.0, "g L-1", 5.0, "h")
    assert (row["change"], row["reason"]) == (None, recheck.NO_CONVERSION)


def test_zero_used_value_has_no_change():
    (row,) = _rows({"rec-1": _record(5.0)}, _basis("a", _used(0)))
    assert (row["change"], row["reason"]) == (None, recheck.ZERO_USED)


def test_temperature_change_gives_degrees_and_sorts_in_kelvin():
    latest = {"rec-1": _record(20.0, "°C"), "rec-2": _record(110.0)}
    first, second = _rows(latest, _basis("a", _used(10, "°C"), _used(100, rid="rec-2", name="y record")))
    # By hand: 10 / 100 = 0.1 outranks 10 K / 283.15 K = 0.035.
    assert (first["recordId"], second["recordId"]) == ("rec-2", "rec-1")
    assert (second["difference"], second["change"]) == (10.0, None)


def _from_params(*record_ids):
    """What a run's basis takes from a value bound to these records, as `params` writes it."""
    spec = ParameterSpec(key="k", label="k", symbol="", gloss="", dimension="concentration", unit="g L-1",
                         group="Process", sourceRule=["record:a-field"], boundsReason="a placeholder")
    value = ParameterValue(key="k", value=20.0, origin="record", recordIds=list(record_ids),
                           source=BasisSource(kind="record"))
    return params.basis_inputs([spec], [value])


def test_one_record_id_value_takes_the_sibling_number():
    (row,) = _rows({"rec-1": _record(25.0)}, _basis("a", *_from_params("rec-1")))
    assert (row["used"], row["usedUnit"], row["change"]) == (20.0, "g L-1", 0.25)


def test_shared_value_lists_results_made_before_the_decision():
    inputs = _from_params("rec-1", "rec-2")
    (row,) = _rows({"rec-1": _record(25.0)}, _basis("old", *inputs), _basis("new", *inputs, at="2000-01-03T00:00:00Z"))
    assert (row["used"], row["reason"]) == (None, "The result stores one value for its 2 records")
    assert row["results"] == ["old"]


def test_plain_accept_of_shared_records_gives_no_rows():
    latest = {"rec-1": _record(20.0), "rec-2": _record(20.0)}
    assert _rows(latest, _basis("a", *_from_params("rec-1", "rec-2"))) == []


def test_shared_value_compares_the_record_as_it_stood():
    corrected = _record(25.0, at=datetime(1999, 12, 31, tzinfo=UTC))
    base = _basis("a", *_from_params("rec-1", "rec-2"))
    assert _rows({"rec-1": _record(25.0, earlier=[corrected])}, base) == []
    (row,) = _rows({"rec-1": _record(20.0, earlier=[corrected])}, base)
    assert row["results"] == ["a"]


@pytest.mark.parametrize("outlets", [{}, {"cake": "onward", "liquid": "waste"}])
def test_train_share_of_a_percentage_compares_as_percent(store, worker, monkeypatch, outlets):  # noqa: F811
    """A share bound from a percentage, or one less it where the split is the other outlet."""
    pool = stand_in_pool(_pool_record("rec-1", "step_recovery", 90.0, "%", "after centrifugation the broth kept"))
    monkeypatch.setattr(train_spec, "_pool", lambda: pool)
    unit = {"id": "C1", "type": "centrifugation", **({"outlets": outlets} if outlets else {})}
    got = params.scope("pureos:unit:t1:C1", ParamResolveRequest(train=spec_of(units=[unit])))
    base = _basis("a", *params.basis_inputs(got.specs, [v for v in got.values if v.key == "split.Ethanol"]))
    assert _rows({"rec-1": _record(90.0, "%") | {"field": "step_recovery"}}, base) == []
    (row,) = _rows({"rec-1": _record(45.0, "%") | {"field": "step_recovery"}}, base)
    assert (row["used"], row["usedUnit"], row["change"]) == (pytest.approx(90.0), "%", pytest.approx(-0.5))


def test_repeated_percentage_rule_equals_the_trains():
    assert (recheck.PERCENT_FIELDS, recheck.PER_CENT) == (train_spec.PERCENT_FIELDS, train_spec.PER_CENT)


def test_nothing_decided_reads_no_artifact(monkeypatch):
    monkeypatch.setattr(artifacts, "bases", lambda: 1 / 0)
    assert recheck.listed() == []


def _read_route():
    return TestClient(api.app).get("/api/studies/recheck").json()


def test_empty_project_route_gives_no_rows_and_zero_records():
    assert _read_route() == {"rows": [], "records": 0}


def _decide(value=None):
    """A decision on the placeholder record, kept as `biorepo.write` keeps one:
    a corrected value, or the undo of it."""
    candidate = Candidate(id="rec-1", paperId="D1", sectionId="s", quote="a quote", field="a-field", value=20,
                          unit="g L-1", si=Quantity(value=20, unit="g L-1"))
    decision = ReviewDecision(
        recordId="rec-1", at=MADE, reviewer="Ada Moreno", status="unverified", provenance="unverified",
        corrected=None if value is None else Quantity(value=value, unit="g L-1"))
    db.run(biorepo._keep(projects.current(), decision, None if value is None else candidate,
                         undo=value is None, candidate=candidate))


def test_undone_correction_lists_the_run_made_while_it_stood(monkeypatch):
    monkeypatch.setitem(artifacts._REGISTRY, "a-tool", artifacts.Registered("a-tool", "1", lambda i, s: {}))
    project_state.put("runbooks", "rb-1", {"id": "rb-1", "kind": "research", "title": "By record", "status": "draft",
                                           "predictions": [{"id": "p1", "label": "a", "value": 20, "unit": "g L-1",
                                                            "confidence": "low", "basis": "a basis",
                                                            "recordIds": ["rec-1"]}]}, "Ada Moreno")
    before = artifacts.compute("a-tool", [_used(20)], records_by_id={})
    _decide(30)
    between = artifacts.compute("a-tool", [_used(30)], records_by_id={})
    db.run(engine_runs._put(projects.current(), _run("run-between", between.id), "Ada Moreno"))
    (row,) = recheck.listed()
    assert (row["used"], row["now"], row["results"], row["runs"]) == (20.0, 30.0, [before.id], [])
    assert _read_route() == {"rows": [row], "records": 1}
    _decide()
    held = biorepo.latest()["rec-1"]
    assert ([v["value"] for v in held["earlier"]], held["value"]) == ([30.0], 20.0)
    (row,) = recheck.listed()
    assert (row["used"], row["now"], row["results"], row["runs"]) == (30.0, 20.0, [], ["run-between"])
    assert (row["documentId"], row["field"], row["reviewer"]) == ("D1", "a-field", "Ada Moreno")
    assert [b["id"] for b in row["runbooks"]] == ["rb-1"]
