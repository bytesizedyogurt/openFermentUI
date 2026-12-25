"""One parameter panel (OF-BLD-020 §2.1, D2–D4), with no simulator.

Every spec, candidate, record and override here is a FIXTURE written in the
test: none is a measurement, a published value or a result. The Proforma
provider runs through the real binding code over demo.py's yeast STAND-IN
records, the pool the ethanol tests already use.
"""
from __future__ import annotations

import json
import math
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from openferment_core import basis, intake, params, proforma
import standins  # test-only stand-ins, moved out of demo.py (alpha 2.0 stage 1)
from openferment_core.flowsheets import shelf
from standins import resolve_json, resolve_request
from openferment_core.models import (
    BasisSource,
    ComputedBasis,
    Override,
    ParameterSpec,
    ParameterValue,
    ParamResolveRequest,
    ScenarioInput,
)

ETHANOL = "ethanol_glucose_v0"
BY = "openFerment test fixture"
MADE_HERE = "sc-k3x9q-1"  # an id as the browser's createScenario makes them
HELD = "sc-held-1"  # a scenario the service holds by its id, as the `held` fixture holds it
SCOPE = f"proforma:{HELD}"
RULE = ["fit", "record:growth_rate_mu", "artifact", "simulation", "assumption", "convention", "library-default"]


def spec(key="mu_max", rule=None, **kw) -> ParameterSpec:
    base = dict(key=key, label=f"{key} (a STAND-IN)", symbol="μmax", gloss="a STAND-IN parameter for a test",
                dimension="rate", unit="h-1", min=0.0, max=2.0, group="Growth", sourceRule=rule or RULE,
                boundsReason="a STAND-IN range written for this test", convention=None)
    base.update(kw)
    return ParameterSpec(**base)


def cand(value, origin="record", **kw) -> ParameterValue:
    source = kw.pop("source", BasisSource(kind="artifact", id=f"standin-{origin}"))
    return ParameterValue(key="ignored", value=value, source=source, origin=origin, **kw)


def override(key="mu_max", value=0.3, scope="fermos:family:batch_v1", **kw) -> Override:
    base = dict(scope=scope, key=key, value=value, low=None, high=None, by=BY, at="2026-10-21", note="a STAND-IN")
    base.update(kw)
    return Override(**base)


@pytest.fixture(autouse=True)
def held(monkeypatch):
    """One scenario the service holds by its id, on the ethanol flowsheet (the
    seed's went with the seed, alpha 2.0, ADR-010)."""
    row = {"id": HELD, "name": "A held test scenario", "kind": "biosteam", "modelId": ETHANOL}
    monkeypatch.setattr(proforma, "held_scenarios", lambda: [row])
    return row


@pytest.fixture()
def store(monkeypatch, tmp_path):
    monkeypatch.setattr(intake, "DATA_DIR", tmp_path)
    return tmp_path


@pytest.fixture()
def standin(monkeypatch, store):
    """The yeast STAND-IN records as the pool, and every road to a simulator
    or a kept artifact closed: the params endpoints bind and run nothing."""
    from openferment_core import artifacts, evidence_pool

    def no_worker(*_a, **_k):
        raise AssertionError("a parameter scope started the simulator")

    def no_compute(*_a, **_k):
        raise AssertionError("a parameter scope kept an artifact")

    monkeypatch.setattr(proforma, "call", no_worker)
    monkeypatch.setattr(artifacts, "compute", no_compute)
    rs = standins._standin_yeast_records()
    pool = SimpleNamespace(records=rs, records_by_id={r["id"]: r for r in rs})
    monkeypatch.setattr(evidence_pool, "load", lambda *a, **k: pool)
    return pool


@pytest.fixture()
def client(standin):
    from openferment_core import api

    return TestClient(api.app, base_url="http://127.0.0.1")


# ── scopes ─────────────────────────────────────────────────────────────


def test_a_scope_names_one_of_four_kinds_and_anything_else_is_refused_in_words():
    assert params.parse_scope("fermos:family:batch_v1") == ("fermos-family", ("batch_v1",))
    assert params.parse_scope("fermos:vessel:0123456789abcdef") == ("fermos-vessel", ("0123456789abcdef",))
    assert params.parse_scope("pureos:unit:train-1:u2") == ("pureos-unit", ("train-1", "u2"))
    assert params.parse_scope(SCOPE) == ("proforma", (HELD,))
    assert params.scope_name("pureos-unit", "train-1", "u2") == "pureos:unit:train-1:u2"
    for bad in ("", "proforma:", "proforma", "proforma:sc 1", "proforma:sc/1", "fermos:vessel:a:b", "fermos:family",
                "pureos:unit:t", "geneos:model:x", "PROFORMA:sc-held-1", "proforma:-x"):
        with pytest.raises(params.ParamRefused, match="a parameter scope is fermos:family:<family id>"):
            params.parse_scope(bad)


# ── resolution ─────────────────────────────────────────────────────────


def test_the_first_source_in_the_rule_wins_in_order():
    order = ["fit", "record", "artifact", "simulation", "assumption", "convention", "library-default"]
    entries = dict(zip(order, RULE))
    for n, want in enumerate(order):
        sources = {"mu_max": {entries[o]: cand(0.1 * (i + 1), o, identified=True) for i, o in enumerate(order) if i >= n}}
        (v,) = params.resolve([spec()], sources, [])
        assert v.origin == want and v.value == pytest.approx(0.1 * (n + 1)) and v.key == "mu_max"
        # A fit alone says whether it identified the parameter; nothing else may.
        assert v.identified is (True if want == "fit" else None)
        assert v.overriddenBy is None
    (v,) = params.resolve([spec(rule=["record:growth_rate_mu", "fit"])], {"mu_max": {
        "fit": cand(0.5, "fit"), "record:growth_rate_mu": cand(0.2, "record", recordIds=["r1"])}}, [])
    assert v.origin == "record" and v.value == 0.2, "the rule's order decides, not the candidates'"


def test_an_override_wins_over_every_source_and_is_named_in_the_value_and_the_basis():
    sources = {"mu_max": {"fit": cand(0.5, "fit", identified=True), "library-default": cand(0.9, "library-default")}}
    o = override(value=0.3, low=0.2, high=0.4, note="read from a lab notebook")
    (v,) = params.resolve([spec()], sources, [o])
    assert (v.value, v.low, v.high, v.origin, v.overriddenBy) == (0.3, 0.2, 0.4, "assumption", BY)
    assert v.source.kind == "assumption" and v.source.by == BY
    assert v.source.note == "typed on 2026-10-21: read from a lab notebook"
    assert v.identified is None and v.libraryDefault == 0.9, "the library's default still shows beside a person's value"
    inputs = params.basis_inputs([spec()], [v])
    assert [i.name for i in inputs] == ["mu_max", "mu_max low", "mu_max high"]
    assert all(i.source.kind == "assumption" and i.source.by == BY and "lab notebook" in i.source.note for i in inputs)
    b = ComputedBasis(tool="t", toolVersion="1", inputs=inputs, artifactId="x", at="2026-10-21")
    assert basis.basis_provenance(b, {}, {}) == "assumed"
    # The same source Proforma's assumptions carry, so a run's basis reads alike.
    assert v.source == basis.assumption_source(BY, "2026-10-21", "read from a lab notebook")


def test_an_override_needs_a_person_a_number_or_a_choice_and_its_own_range():
    s = spec()
    for bad, words in (
        (override(by="me"), "placeholder"),
        (override(by="  "), "needs a person's name"),
        (override(key="nothing"), "there is no parameter nothing here"),
        (override(value="fast"), "takes a number, not words"),
        (override(value=math.inf), "finite"),
        (override(value=0.3, low=0.4), "within its own low and high"),
        (override(value=0.3, high=0.2), "within its own low and high"),
        (override(at=""), "says when it was typed"),
    ):
        with pytest.raises(params.ParamRefused, match=words):
            params.resolve([s], {}, [bad])
    with pytest.raises(params.ParamRefused, match="two overrides of mu_max"):
        params.resolve([s], {}, [override(), override(value=0.4)])
    # A name the request gives stands in for an override that names nobody.
    (v,) = params.resolve([s], {}, [override(by="")], by=BY)
    assert v.overriddenBy == BY and v.source.by == BY
    # A choice a person may make (the vessel's kLa correlation takes a person's
    # value over the library's default; §2.R: a rule with no assumption takes none).
    choice = spec(key="method", rule=["assumption", "library-default"], unit="", min=None, max=None,
                  choices=["Riet", "Dewes"], boundsReason="a choice of words: the library's own list")
    (v,) = params.resolve([choice], {"method": {"library-default": cand("Riet", "library-default")}},
                          [override(key="method", value="Dewes")])
    assert (v.value, v.origin, v.libraryDefault) == ("Dewes", "assumption", "Riet")
    for bad, words in ((override(key="method", value="Labik"), "one of Riet, Dewes"),
                       (override(key="method", value=1.0), "one of Riet, Dewes"),
                       (override(key="method", value="Riet", low=1.0), "takes no low or high")):
        with pytest.raises(params.ParamRefused, match=words):
            params.resolve([choice], {}, [bad])


def test_a_value_outside_its_bounds_is_kept_and_flagged_in_words():
    s = spec()
    assert params.bounds_check(s, 1.0) is None and params.bounds_check(s, "words") is None
    assert params.bounds_check(spec(min=None, max=None), 1e9) is None
    (v,) = params.resolve([s], {}, [override(value=3.0, low=1.0, high=3.5)])
    assert v.value == 3.0 and v.high == 3.5, "kept as given, never clamped"
    assert "the value, 3 h-1 and its high end, 3.5 h-1" in v.outOfBounds and s.boundsReason in v.outOfBounds
    assert "0 to 2 h-1" in v.outOfBounds and "kept as given" in v.outOfBounds
    (v,) = params.resolve([s], {"mu_max": {"record:growth_rate_mu": cand(-1.0, "record", recordIds=["r1"])}}, [])
    assert v.value == -1.0 and "the value, -1 h-1" in v.outOfBounds, "a bound source is flagged the same way"
    assert "at least 0" in params.bounds_check(spec(max=None), -1.0)


def test_a_waiting_parameter_names_the_field_that_would_bind_it():
    s = spec(rule=["fit", "record:ethanol_productivity", "record:volumetric_productivity", "assumption"])
    (v,) = params.resolve([s], {"mu_max": {"waiting": cand(None, "waiting", source=None, detail="14 records name no carbon source")}}, [])
    assert (v.value, v.source, v.origin) == (None, None, "waiting")
    assert "a record of ethanol_productivity or volumetric_productivity through the aggregate gate" in v.detail
    assert "a fit a person chooses" in v.detail and "a named person's assumption" in v.detail
    assert v.detail.endswith("14 records name no carbon source")
    # A panel that offers no reading (fermOS's, pureOS's) keeps its words, held in a kinetics run's outputs.
    assert "a model's estimate" not in v.detail and "reading" not in v.detail
    (offered,) = params.resolve([s], {}, [], readings=True)
    assert "a named person's assumption, a model's estimate or a reading deposited at the bench" in offered.detail
    assert params.basis_inputs([s], [v]) == [], "a waiting value adds nothing to a basis"


def test_a_convention_takes_the_stated_value_with_its_reason():
    s = spec(key="n_inhibition", rule=["fit", "assumption", "convention"], unit="", convention=1.0,
             note="a STAND-IN convention: its reason in words")
    (v,) = params.resolve([s], {}, [])
    assert (v.value, v.origin, v.source.kind, v.source.note) == (1.0, "convention", "convention", s.note)
    (v,) = params.resolve([spec(rule=["convention"])], {}, [])
    assert v.origin == "waiting", "a convention rule with nothing stated waits, it does not invent"


def test_records_enter_a_basis_one_by_one_so_their_provenance_counts():
    (v,) = params.resolve([spec()], {"mu_max": {"record:growth_rate_mu": cand(
        0.2, "record", low=0.1, high=0.3, recordIds=["r1", "r2"], source=BasisSource(kind="record", note="2 records"),
        detail="2 records of growth_rate_mu")}}, [])
    inputs = params.basis_inputs([spec()], [v])
    assert [i.name for i in inputs] == ["mu_max", "mu_max low", "mu_max high", "mu_max record", "mu_max record"]
    assert [i.source.id for i in inputs if i.source.kind == "record"] == ["r1", "r2"]
    assert inputs[0].source.kind == "convention" and "2 records of growth_rate_mu" in inputs[0].source.note
    b = ComputedBasis(tool="t", toolVersion="1", inputs=inputs, artifactId="x", at="2026-10-21")
    assert basis.basis_provenance(b, {"r1": {"provenance": "verified"}, "r2": {"provenance": "unverified"}}, {}) == "unverified"


# ── D4: every spec carries the reason for its bounds ──────────────────


def test_a_spec_without_a_bounds_reason_or_with_an_unknown_source_is_refused():
    for blank in ("", "   "):
        with pytest.raises(ValidationError, match="written reason"):
            spec(boundsReason=blank)
    with pytest.raises(ValidationError, match="is not a source"):
        spec(rule=["fit", "a paper I remember"])
    with pytest.raises(ValidationError, match="is not a source"):
        spec(rule=["record:"])
    with pytest.raises(ValidationError, match="names where its value comes from"):
        spec(sourceRule=[])


def test_the_check_reads_every_declared_spec_and_names_one_with_no_reason(monkeypatch, capsys):
    n, problems = params.check()
    assert problems == []
    from openferment_core import fermos, kinetics, vessel
    from openferment_core.pureos import catalogue

    # The shelf's inputs, fermOS's family specs (OF-BLD-020 §3.1), its
    # vessel declarations (§4.1), a forecast's start values and length
    # (§3.3), every unit type of pureOS's catalogue (§5.1), and the group
    # Finance of each flowsheet built from a vessel and a train (§6.1).
    from openferment_core import composite

    assert n == (sum(len(info.inputs) + (len(composite.finance_specs()) if info.builtFrom else 0)
                     for info in shelf.SHELF.values())
                 + sum(len(f.specs()) for f in kinetics.FAMILIES.values())
                 + sum(len(s) for _, s in vessel._static())
                 + sum(len(s) for _, s in fermos._forecast_static())
                 + sum(len(s) for _, s in catalogue._static()))
    assert "pureos-unit" in params.providers()
    assert params.check()[1] == []
    unreasoned = ParameterSpec.model_construct(**{**spec().model_dump(), "boundsReason": " "})
    monkeypatch.setitem(params._STATIC, "fermos-family", lambda: [("a STAND-IN family", [spec(), unreasoned])])
    n, problems = params.check()
    assert any("a STAND-IN family: mu_max has no boundsReason" in p for p in problems)
    assert any("two parameters named mu_max" in p for p in problems)

    def broken():
        yield "a STAND-IN family", [spec(boundsReason="")]

    monkeypatch.setitem(params._STATIC, "fermos-family", broken)
    assert any("the specs could not be read" in p and "written reason" in p for p in params.check()[1])


# ── Proforma's scenarios (`proforma:<scenario id>`) ────────────────────


def test_a_flowsheets_inputs_are_its_specs_with_bounds_and_their_reasons():
    specs = {s.key: s for s in params.flowsheet_specs(shelf.info(ETHANOL))}
    assert list(specs) == [i.key for i in shelf.info(ETHANOL).inputs]
    feed, titre, scale, purity = specs["feed_glucose_conc"], specs["titre"], specs["plant_scale"], specs["ethanol_purity"]
    assert feed.sourceRule == ["record:medium_component_conc", "assumption"]
    assert titre.sourceRule == ["fit", "simulation", "record:ethanol_titre", "assumption"], \
        "a chosen fit or kept simulation (§8.R: served as a simulation) replaces the records"
    # A record field carries no range (alpha 2.0, ADR-010): a bound is a physical limit.
    assert (titre.min, titre.max) == (0.0, None) and titre.boundsReason == "a physical limit: no negative ethanol titre at harvest"
    assert (scale.min, scale.max, scale.sourceRule) == (0.0, None, ["assumption"])
    assert scale.boundsReason == "a physical limit: no negative ethanol fermented in a year"
    assert purity.sourceRule == ["convention"] and purity.convention == "fuel grade" and purity.min is None
    assert purity.note == shelf.info(ETHANOL).inputs[-1].note


def test_the_provider_binds_what_bind_inputs_binds(standin):
    bound = {i.key: i for i in proforma.bind_inputs(ETHANOL, standin.records)}
    for got in (params.scope(SCOPE),
                params.scope(f"proforma:{MADE_HERE}", ParamResolveRequest(flowsheet=ETHANOL))):
        assert got.kind == "proforma" and [s.key for s in got.specs] == [i.key for i in shelf.info(ETHANOL).inputs]
        values = {v.key: v for v in got.values}
        assert set(bound) < set(values) and values["ethanol_purity"].value == "fuel grade"
        for key, inp in bound.items():
            v = values[key]
            if inp.binding == "records":
                assert (v.origin, v.value, v.low, v.high, v.recordIds) == ("record", inp.value, inp.low, inp.high, inp.recordIds)
                assert v.source == inp.source
            else:
                assert inp.binding == "waiting" and v.origin == "waiting" and v.value is None
        assert got.waiting == [k for k, i in bound.items() if i.binding == "waiting"] == ["plant_scale", "glucose_price"]
        # A Proforma panel offers a reading on the row, and the words of a value that waits name it (alpha 2.2 E.debts).
        assert values["glucose_price"].detail == ("waits for a source: a named person's assumption, a model's estimate or "
                                                   "a reading deposited at the bench")
        assert values["feed_glucose_conc"].detail.startswith("3 records of medium_component_conc, 20 to 100 g L-1, median 60")
    assert params.scope(SCOPE).title.endswith(f"({shelf.info(ETHANOL).title})")
    narrowed = params.scope(SCOPE, ParamResolveRequest(host="nobody"))
    assert "titre" in narrowed.waiting


def test_a_fit_a_person_chose_is_the_first_source_of_titre():
    fitted = ScenarioInput(key="titre", label="titre", unit="g L-1", binding="artifact", value=80.0, low=70.0, high=90.0,
                           source=BasisSource(kind="artifact", id="0123456789abcdef", note="the forecast's median titre"),
                           flags=["chosen in place of the 9 records it bound"])
    cands = params._input_sources(fitted, SimpleNamespace(records_by_id={}), "glucose")
    titre = next(s for s in params.flowsheet_specs(shelf.info(ETHANOL)) if s.key == "titre")
    (v,) = params.resolve([titre], {"titre": cands}, [])
    assert (v.origin, v.identified, v.value, v.source.id) == ("fit", True, 80.0, "0123456789abcdef")
    assert "the forecast's median titre" in v.detail and "chosen in place of the 9 records" in v.detail


def test_an_override_of_a_proforma_input_is_an_assumption_in_the_basis(standin):
    o = override(key="glucose_price", value=0.4, low=0.3, high=0.5, scope=SCOPE)
    r = params.resolve_scope(SCOPE, resolve_request(SCOPE, overrides=[o]))
    values = {v.key: v for v in r.values}
    assert values["glucose_price"].origin == "assumption" and values["glucose_price"].overriddenBy == BY
    assert r.waiting == ["plant_scale"] and r.warnings == []
    # What a run adds for it (§2.R): the value, its low and high, and the line saying the run set values.
    assert [i.name for i in r.basisInputs] == ["glucose_price", "glucose_price low", "glucose_price high",
                                               proforma.ASSUMPTIONS_READ]
    assert all(i.unit == "USD kg-1" and i.source.kind == "assumption" and i.source.by == BY for i in r.basisInputs[:3])
    # D4: a person may type outside the bounds; it is kept and said.
    far = params.resolve_scope(SCOPE, resolve_request(SCOPE, overrides=[
        override(key="titre", value=-5.0, scope=SCOPE)]))
    titre = next(v for v in far.values if v.key == "titre")
    assert titre.value == -5.0 and titre.origin == "assumption" and far.warnings == [titre.outOfBounds]
    assert "no negative ethanol titre at harvest" in titre.outOfBounds
    # A value is laid on the scope the route names (alpha 2.2 D2): it carries no scope of its own to stray to.
    with pytest.raises(ValidationError, match="Extra inputs are not permitted"):
        ParamResolveRequest.model_validate({"inputs": [{**resolve_json(SCOPE, [o])[0], "scope": "proforma:sc-other-1"}]})


# ── the endpoints ──────────────────────────────────────────────────────


def test_get_serves_a_scope_and_refuses_in_words(client):
    r = client.get(f"/api/params/{SCOPE}")
    assert r.status_code == 200
    body = r.json()
    assert set(body) == {"scope", "kind", "title", "specs", "values", "waiting", "notes", "impossible"}
    assert body["scope"] == SCOPE and body["kind"] == "proforma"
    assert all(s["boundsReason"].strip() for s in body["specs"]) and len(body["specs"]) == len(body["values"])
    assert set(body["values"][0]) == set(ParameterValue.model_fields)
    made = client.get(f"/api/params/proforma:{MADE_HERE}?flowsheet={ETHANOL}")
    assert made.status_code == 200 and made.json()["waiting"] == body["waiting"]
    for path, status, words in (
        ("/api/params/proforma:nowhere", 404, "there is no scenario nowhere"),
        ("/api/params/fermos:family:nowhere", 404, "there is no model family nowhere"),
        ("/api/params/fermos:vessel:0123456789abcdef", 404, "no artifact '0123456789abcdef' is on file here"),
        ("/api/params/pureos:unit:t1:u1", 404, "pureOS's train units"),
        ("/api/params/nothing-at-all", 422, "a parameter scope is"),
        (f"/api/params/{SCOPE}/resolve", 422, "a parameter scope is"),
        (f"/api/params/proforma:{MADE_HERE}?flowsheet=cornstover_benchmark", 422,
         "there is no flowsheet cornstover_benchmark on the shelf"),
        (f"/api/params/{SCOPE}?flowsheet=custom_train_v1", 422, f"{HELD} runs ethanol_glucose_v0"),
        (f"/api/params/{SCOPE}?fits=[1]", 422, "fits is a JSON object"),
        (f"/api/params/{SCOPE}?fits=" + '{"plant_scale":"0123456789abcdef"}', 422, "a fermOS fit feeds"),
    ):
        r = client.get(path)
        assert r.status_code == status and words in r.json()["detail"], (path, r.status_code, r.json())


def test_post_resolves_overrides_and_runs_nothing(client, store):
    (o,) = resolve_json(SCOPE, [override(key="plant_scale", value=100000.0, scope=SCOPE)])
    r = client.post(f"/api/params/{SCOPE}/resolve", json={"inputs": [o]})
    assert r.status_code == 200
    body = r.json()
    assert set(body) == {"scope", "values", "waiting", "basisInputs", "warnings", "notes"}
    assert body["waiting"] == ["glucose_price"] and body["warnings"] == []
    # As a run writes it (§2.R): held at itself, so its low and high are the value.
    assert [(i["name"], i["value"]) for i in body["basisInputs"]] == [
        ("plant_scale", 100000.0), ("plant_scale low", 100000.0), ("plant_scale high", 100000.0),
        (proforma.ASSUMPTIONS_READ, "overrides")]
    assert body["basisInputs"][0]["source"] == {"kind": "assumption", "id": None, "note": "typed on 2026-10-21: a STAND-IN", "by": BY}
    assert not any(store.rglob("*.json")), "the service keeps no override and no artifact"
    q = o["quantity"]
    for payload, status, words in (
        ({"inputs": [{**o, "quantity": {**q, "origin": {**q["origin"], "by": "me"}}}]}, 422, "placeholder"),
        ({"inputs": [{**o, "name": "sugarFeed"}]}, 422, "there is no parameter sugarFeed here"),
        ({"inputs": [{**o, "quantity": {**q, "unit": "a-placeholder-unit"}}]}, 422,
         "plant_scale is set in 'a-placeholder-unit'"),
        ({"inputs": [{**o, "quantity": {**q, "value": "a lot"}}]}, 422, "takes a number, not words"),
    ):
        r = client.post(f"/api/params/{SCOPE}/resolve", json=payload)
        assert r.status_code == status and words in r.json()["detail"], (payload, r.json())
    # A value names no scope of its own, and the overrides the route took before alpha 2.2 are refused in words.
    for payload in ({"inputs": [{**o, "scope": "proforma:sc-other-1"}]}, {"overrides": []}):
        r = client.post(f"/api/params/{SCOPE}/resolve", json=payload)
        assert r.status_code == 422 and "Extra inputs are not permitted" in str(r.json()["detail"]), r.json()
    assert client.post("/api/params/proforma:nowhere/resolve", json={}).status_code == 404
    assert client.post("/api/params/bogus/resolve", json={}).status_code == 422


def test_the_post_is_guarded_like_every_changing_request(client):
    r = client.post(f"/api/params/{SCOPE}/resolve", json={},
                    headers={"host": "127.0.0.1:8000", "origin": "https://evil.example.com"})
    assert r.status_code == 403 and "evil.example.com" in r.json()["detail"]
    assert client.get(f"/api/params/{SCOPE}", headers={"origin": "https://evil.example.com"}).status_code == 200


# ── OF-BLD-020 §2.R: the review's findings, held ───────────────────────


def test_a_parameter_whose_rule_takes_no_persons_value_refuses_an_override():
    """§2.R findings 2 and 18: an override was laid on whatever the source
    rule said; a convention or a library's default alone takes none."""
    stated = spec(key="purity", rule=["convention"], unit="", min=None, max=None, convention="fuel grade",
                  boundsReason="a STAND-IN convention stated in words")
    with pytest.raises(params.ParamRefused, match="purity is a convention, fuel grade, .*takes no person's value"):
        params.resolve([stated], {}, [override(key="purity", value=0.5)])
    package = spec(key="V_wf", rule=["library-default"])
    with pytest.raises(params.ParamRefused, match="V_wf is the library's own default, read from its code, and takes no person's value"):
        params.resolve([package], {"V_wf": {"library-default": cand(0.8, "library-default")}}, [override(key="V_wf", value=0.9)])
    # Shown, never edited: with no override both still resolve to their source.
    (v,) = params.resolve([stated], {}, [])
    assert (v.value, v.origin) == ("fuel grade", "convention")


def test_a_json_true_or_false_is_never_read_as_a_number():
    """§2.R finding 6: pydantic read `true` as 1.0 before any check saw it."""
    base = override(scope=SCOPE, key="glucose_price").model_dump()
    for field in ("value", "low", "high"):
        for flag in (True, False):
            with pytest.raises(ValidationError, match="true or false"):
                Override.model_validate_json(json.dumps({**base, field: flag}))
    assert Override.model_validate_json(json.dumps({**base, "value": 1})).value == 1


def test_the_left_out_words_name_the_flowsheets_own_feed(monkeypatch, standin):
    """§2.R finding 15: the left-out line a person sees is the service's; it
    names glucose for the ethanol flowsheet."""
    from openferment_core import evidence_pool

    other = [{**r, "id": f"{r['id']}-other", "carbonSource": "xylose"}
             for r in [next(r for r in standin.records if r["field"] == "ethanol_titre")]]
    rs = standin.records + other
    monkeypatch.setattr(evidence_pool, "load", lambda *a, **k: SimpleNamespace(
        records=rs, records_by_id={r["id"]: r for r in rs}))
    yeast = next(v for v in params.scope(SCOPE).values if v.key == "titre")
    assert "1 record left out for naming a carbon source other than glucose" in yeast.detail and "hydrolysate" not in yeast.detail


def test_an_artifact_damaged_on_disk_under_a_vessel_scope_is_a_409_in_words(client, store):
    """§2.R finding 17: the params endpoints answered a bare 500 where the
    vessel's own route answers 409 in words."""
    from standins import plant_damaged

    aid = "0123456789abcdef"
    plant_damaged(aid)
    scope = f"fermos:vessel:{aid}"
    for r in (client.get(f"/api/params/{scope}"), client.post(f"/api/params/{scope}/resolve", json={})):
        assert r.status_code == 409 and f"artifact {aid} is damaged in its row" in r.json()["detail"], (r.status_code, r.text)
