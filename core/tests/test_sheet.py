"""The sheet of a flowsheet record, a value's trace and the probe (docs/api/sff.md),
offline, over test_sff's small plant grown with PLACEHOLDER numbers: a file at
0.2.4 and the same shapes at 0.0.3's inline units. Nothing here is a plant's
number; each is chosen so that a relation closes, or does not."""
from __future__ import annotations

import copy

import pytest
from fastapi.testclient import TestClient

from openferment_core import api, tools
from openferment_core.engine import sff, sheet

from test_sff import PROJECT, as_bytes, small_doc, toolkit  # noqa: F401

CLOSES = 1e-3


def plant() -> dict:
    """small_doc with an exchanger alongside it (X1, its duty in both streams' enthalpies),
    a heater and a cooler on utilities (E1, E2), a package that uses cooling water and
    touches no stream (K1), the tower that supplies it (W1), and two branches from one
    splitter that meet again (V1 to J1)."""
    doc = small_doc()
    doc["quantity_units_global"] |= {
        "temperature": {"aliases": ["temperature"], "quantity_units": "K"},
        "pressure": {"aliases": ["pressure"], "quantity_units": "Pa"},
        "enthalpy_flow": {"aliases": ["enthalpy_flow"], "quantity_units": "kJ/hr"},
        "duty": {"aliases": ["duty"], "quantity_units": "kJ/hr"},
        "cost": {"aliases": ["installed_cost", "purchase_cost"], "quantity_units": "USD"},
    }

    def stream(sid, source, sink, mass, heat, of=(0.25, 0.75)):
        return {"id": sid, "source_unit_id": source, "sink_unit_id": sink,
                "stream_properties": {"total_mass_flow": mass, "temperature": 300.0, "pressure": 100000.0, "enthalpy_flow": heat,
                                      "phases": {"l": {"composition": [{"component_name": n, "mass_fraction": x}
                                                                       for n, x in zip(("One", "Two"), of)]}}}}

    doc["units"] += [
        {"id": "X1", "unit_type": "Heat exchanger", "design_simulation_method": "HXprocess on x",
         "installed_costs": {"Shell": 30.0, "Tubes": 12.0}},
        {"id": "E1", "unit_type": "Heat exchanger", "design_simulation_method": "HXutility on x",
         "utility_consumption_results": {"steam": 1000.0}},
        {"id": "E2", "unit_type": "Heat exchanger", "design_simulation_method": "HXutility on x",
         "utility_consumption_results": {"cooling_water": -50.0}},
        {"id": "K1", "unit_type": "Package", "utility_consumption_results": {"cooling_water": -70.0}},
        {"id": "W1", "unit_type": "Cooling tower", "design_simulation_method": "CoolingTower on x",
         "utility_consumption_results": {"cooling_water": 120.0}},
        {"id": "V1", "unit_type": "Splitter", "design_simulation_method": "Splitter on x"}, {"id": "B1", "unit_type": "Tank"},
        {"id": "B2", "unit_type": "Tank"}, {"id": "J1", "unit_type": "Mixer", "design_simulation_method": "Mixer on x"},
    ]
    doc["streams"] += [
        stream("cold", "None", "X1", 20.0, 100.0, (0.5, 0.5)), stream("warm", "X1", "E1", 20.0, 400.0, (0.5, 0.5)),
        stream("heated", "E1", "None", 20.0, 900.0, (0.5, 0.5)),
        stream("hot", "None", "X1", 10.0, 900.0), stream("cooled", "X1", "E2", 10.0, 600.0),
        stream("done", "E2", "V1", 10.0, 550.0), stream("v1", "V1", "B1", 6.0, 330.0), stream("v2", "V1", "B2", 4.0, 220.0),
        stream("j1", "B1", "J1", 6.0, 330.0), stream("j2", "B2", "J1", 4.0, 220.0), stream("out", "J1", "None", 10.0, 550.0),
    ]
    doc["utilities"] = {"heat_utilities": [
        {"id": "steam", "heat_transfer_efficiency": 0.5, "quantity_units_for_utility_results": "kJ/hr"},
        {"id": "cooling_water", "heat_transfer_efficiency": 1.0, "quantity_units_for_utility_results": "kJ/hr"}]}
    return doc


def inline(doc: dict) -> dict:
    """The same file as 0.0.3 writes it: each number a value with its units."""
    old = copy.deepcopy(doc)
    old["metadata"]["sff_version"] = "0.0.3"
    said = {"total_mass_flow": "kg/h", "temperature": "K", "pressure": "Pa", "enthalpy_flow": "kJ/hr"}
    for s in old["streams"]:
        held = s["stream_properties"]
        mixed = held.pop("phases", {"l": {"composition": []}})["l"]["composition"]
        s["stream_properties"] = {**{k: {"value": v, "units": said[k]} for k, v in held.items()},
                                  "composition": [{"phase": "l", **c} for c in mixed]}
        if "price" in s:
            s["price"] = {"value": s["price"], "units": "$/kg"}
    old.pop("quantity_units_global")
    return old


def kept(doc: dict, name: str = "plant.sff.json") -> str:
    return sff.import_sff(as_bytes(doc), name, project_id=PROJECT, by="A. Reader").id


@pytest.fixture
def held(toolkit) -> str:  # noqa: F811
    return kept(plant())


@pytest.fixture
def client() -> TestClient:
    return TestClient(api.app, base_url="http://127.0.0.1", headers={"X-OpenFerment-Project": PROJECT})


def every_ref(s) -> list[str]:
    units = [v.ref for u in s.units for v in [*u.values, *([u.duty] if u.duty else []), *(c for c in (u.costs.installed, u.costs.purchase) if c)]]
    return units + [v.ref for x in s.streams for v in x.values] + [v.ref for v in s.results]


@pytest.mark.parametrize("style, flow, price", [(lambda d: d, "kg/hr", "USD/kg"), (inline, "kg/h", "$/kg")], ids=["0.2.4", "0.0.3"])
def test_the_sheet_reads_either_style_with_its_units_as_written(toolkit, style, flow, price):  # noqa: F811
    doc = plant()
    s = sheet.sheet(kept(style(doc)), project_id=PROJECT)
    assert [u.id for u in s.units] == [u["id"] for u in doc["units"]] and len(s.streams) == len(doc["streams"])
    feed = next(x for x in s.streams if x.id == "feed")
    assert (feed.role, feed.source, feed.sink) == ("feed", None, "M1")
    values = {v.ref: (v.value, v.unit) for x in s.streams for v in x.values}
    assert values["stream:feed:massFlow"] == (1000.0, flow) and values["stream:feed:price"] == (0.05, price)
    assert sheet.trace(s.recordId, "stream:done:massFlow", project_id=PROJECT).standing == "derived"
    assert next(x for x in s.streams if x.id == "lost").role == "unresolved"
    assert [(set(r.unitIds), r.closing) for r in s.recycles if "M1" in r.unitIds] == [({"M1", "R1", "S1"}, ["recycle"])]
    assert {u.id for u in s.units if not u.connected} == {"P1", "K1", "W1"}
    assert {u for a in s.areas for u in a.unitIds} == {u.id for u in s.units}
    assert s.mainRoute.unitIds[0] == "M1" and s.mainRoute.streamKeys[-1] == "ethanol"


@pytest.mark.parametrize("cls, label", [("MultiEffectEvaporator", "Vapor fraction"), ("WasteVaporCondenser", "Vapor fraction"), ("Flash", "Vapor fraction"),
                                        ("HXutility", "Vapor fraction at the outlet"), ("StorageTank", "Volume")])
def test_a_v_is_a_vapour_share_on_an_evaporator_and_a_volume_on_a_vessel(toolkit, cls, label):  # noqa: F811
    doc = plant()
    doc["units"].append({"id": "F9", "unit_type": "Placeholder", "design_simulation_method": f"{cls} on x", "design_input_specs": {"V": 0.5}})
    held = next(u for u in sheet.sheet(kept(doc), project_id=PROJECT).units if u.id == "F9")
    assert [(v.label, v.unit) for v in held.values if v.ref == "unit:F9:input.V"] == [(label, "")]


def test_a_stream_with_no_id_or_a_repeated_one_is_keyed_by_its_place(toolkit):  # noqa: F811
    doc = small_doc()
    doc["streams"][1]["id"] = ""
    doc["streams"][3]["id"] = "s2"
    rid = kept(doc)
    keys = [x.key for x in sheet.sheet(rid, project_id=PROJECT).streams]
    assert len(set(keys)) == len(keys) and "#1" in keys
    assert sheet.trace(rid, "stream:#1:massFlow", project_id=PROJECT).value == 1200.0


def test_an_id_that_holds_a_colon_or_reads_as_an_index_names_one_stream(toolkit):  # noqa: F811
    doc = small_doc()
    doc["streams"][0]["id"] = ""
    doc["streams"][1]["id"] = "#0"
    doc["streams"][3]["id"] = "a"
    doc["streams"][4]["id"] = "a:b"
    rid = kept(doc)
    s = sheet.sheet(rid, project_id=PROJECT)
    assert len({x.key for x in s.streams}) == len(doc["streams"]) and [x.key for x in s.streams[:2]] == ["#0", "#1"]
    for x in s.streams:
        for v in x.values:
            assert sheet.trace(rid, v.ref, project_id=PROJECT).target == f"stream:{x.key}"


def test_a_trace_says_derived_only_where_its_relation_closes(held):
    s = sheet.sheet(held, project_id=PROJECT)
    standings = set()
    for ref in every_ref(s):
        t = sheet.trace(held, ref, project_id=PROJECT)
        standings.add(t.standing)
        if t.standing == "derived":
            assert t.equation is not None and t.equation.residual <= CLOSES, ref
        elif t.standing == "recorded":
            assert t.equation is None and t.ends, ref
    assert {"derived", "recorded", "given"} <= standings


def test_an_exchangers_duty_is_read_from_its_streams(held):
    t = sheet.trace(held, "unit:X1:derived.duty", project_id=PROJECT)
    assert (t.standing, abs(t.value), t.unit, t.target) == ("derived", 300.0, "kJ/hr", "unit:X1")
    assert {c.ref for c in t.contributors} >= {"stream:cold:enthalpyFlow", "stream:warm:enthalpyFlow"}


def test_a_heaters_duty_carries_its_utilitys_efficiency_and_a_coolers_is_its_streams(held):
    s = {u.id: u for u in sheet.sheet(held, project_id=PROJECT).units}
    assert (s["E1"].duty.value, s["E2"].duty.value) == (500.0, -50.0), "heat into the process is positive"
    steam = sheet.trace(held, "unit:E1:utility.steam", project_id=PROJECT)
    assert steam.standing == "derived" and "0.5" in steam.equation.substituted
    supplied = sheet.trace(held, "unit:W1:utility.cooling_water", project_id=PROJECT)
    assert supplied.standing == "derived" and supplied.equation.result == pytest.approx(120.0)
    assert {c.target for c in supplied.contributors} >= {"unit:E2", "unit:K1"}


def test_a_units_heat_stands_apart_by_the_way_it_goes(held, toolkit):  # noqa: F811
    s = {u.id: u.heat for u in sheet.sheet(held, project_id=PROJECT).units}
    ways = {k: (h.taken, h.given, h.passed) for k, h in s.items() if h is not None}
    assert ways["E1"] == (1000.0, 0.0, 0.0), "what the steam gives it, before the efficiency takes its part"
    assert ways["E2"] == (0.0, 50.0, 0.0) and ways["K1"] == (0.0, 70.0, 0.0)
    assert ways["X1"] == (0.0, 0.0, 300.0), "an exchanger between two streams takes from no utility and gives to none"
    assert s["W1"] is None, "what a unit supplies to the site is its loop's total"
    doc = plant()
    next(u for u in doc["units"] if u["id"] == "K1")["utility_consumption_results"]["steam"] = 400.0
    both = next(u for u in sheet.sheet(kept(doc), project_id=PROJECT).units if u.id == "K1")
    assert (both.heat.taken, both.heat.given, both.heat.passed) == (400.0, 70.0, 0.0)


def test_an_exchanger_that_does_not_balance_is_given_no_duty(toolkit):  # noqa: F811
    doc = plant()
    next(x for x in doc["streams"] if x["id"] == "cooled")["stream_properties"]["enthalpy_flow"] = 50.0
    s = sheet.sheet(kept(doc), project_id=PROJECT)
    assert next(u for u in s.units if u.id == "X1").duty is None


def test_a_stream_closes_the_mass_balance_of_its_unit_or_is_said_to_be_recorded(toolkit):  # noqa: F811
    doc = plant()
    rid = kept(doc)
    t = sheet.trace(rid, "stream:done:massFlow", project_id=PROJECT)
    assert t.standing == "derived" and t.equation.result == pytest.approx(10.0)
    next(x for x in doc["streams"] if x["id"] == "s2")["stream_properties"]["total_mass_flow"] = 1777.0
    bent = kept(doc)
    open_ = sheet.trace(bent, "stream:s2:massFlow", project_id=PROJECT)
    assert open_.standing == "recorded" and open_.equation is None and open_.ends


def test_the_probe_names_each_relation(held):
    def ask(a, b):
        return sheet.probe(held, a, b, project_id=PROJECT)

    series = ask("unit:X1", "unit:V1")
    assert series.relation == "series" and series.paths[0].unitIds == ["X1", "E2", "V1"]
    assert series.paths[0].streamKeys == ["cooled", "done"] and series.paths[0].direction == "a-to-b"
    assert ask("unit:V1", "unit:X1").paths[0].direction == "b-to-a"
    loop = ask("unit:M1", "unit:S1")
    assert loop.relation == "recycle" and {p.direction for p in loop.paths} == {"a-to-b", "b-to-a"}
    beside = ask("unit:B1", "unit:B2")
    assert (beside.relation, beside.split, beside.join) == ("parallel", "unit:V1", "unit:J1")
    assert [b.quantities[0].value for b in beside.branches] == [6.0, 4.0]
    assert len({q.unit for b in beside.branches for q in b.quantities}) == 1
    assert ask("unit:R1", "unit:R1").relation == "same"
    cooled = ask("unit:E2", "unit:K1")
    assert (cooled.relation, cooled.noPath) == ("shared", "missing-data") and "W1" in cooled.words
    assert [(x.kind, x.ref) for x in cooled.shared] == [("utility", "unit:W1:utility.cooling_water")]
    assert ask("stream:v1:massFlow", "unit:B1").relation == "series"


def test_the_probe_tells_a_plant_drawn_apart_from_one_the_record_leaves_open(held):
    missing = sheet.probe(held, "unit:P1", "unit:B1", project_id=PROJECT)
    assert (missing.relation, missing.noPath) == ("none", "missing-data") and "touches no stream" in missing.words
    # S1 sends a stream to a unit the file does not list
    open_end = sheet.probe(held, "unit:R1", "unit:B1", project_id=PROJECT)
    assert (open_end.relation, open_end.noPath) == ("none", "missing-data")
    assert any("lost" in x for x in open_end.limits)


def test_two_parts_with_every_stream_resolved_are_disconnected(toolkit):  # noqa: F811
    doc = plant()
    doc["streams"] = [x for x in doc["streams"] if x["id"] != "lost"]
    apart = sheet.probe(kept(doc), "unit:R1", "unit:B1", project_id=PROJECT)
    assert (apart.relation, apart.noPath, apart.paths) == ("none", "disconnected", [])


def test_equal_numbers_are_no_relation(toolkit):  # noqa: F811
    doc = plant()
    doc["streams"] = [x for x in doc["streams"] if x["id"] != "lost"]
    rid = kept(doc)
    p = sheet.probe(rid, "stream:s1:massFlow", "stream:j1:massFlow", project_id=PROJECT)
    q = sheet.probe(rid, "stream:v1:temperature", "stream:s1:massFlow", project_id=PROJECT)
    assert p.shared == [] and p.relation == "none" and q.shared == []


def test_two_areas_with_streams_both_ways_and_no_common_loop_are_no_recycle(toolkit):  # noqa: F811
    doc = small_doc()
    doc["units"] = [{"id": u, "unit_type": "Tank"} for u in ("T101", "T102", "T201", "T202")]
    doc["streams"] = [{"id": i, "source_unit_id": a, "sink_unit_id": b, "stream_properties": {"total_mass_flow": 1.0}}
                      for i, a, b in (("in", "None", "T101"), ("over", "T101", "T201"), ("again", "T202", "T102"), ("off", "T102", "None"))]
    rid = kept(doc)
    apart = sheet.probe(rid, "area:100", "area:200", project_id=PROJECT)
    assert apart.relation == "series" and {p.direction for p in apart.paths} == {"a-to-b", "b-to-a"} and "recycle" not in apart.title
    assert sheet.probe(rid, "unit:T101", "unit:T102", project_id=PROJECT).relation == "none"


def test_the_probe_says_which_way_heat_goes(held):
    p = sheet.probe(held, "unit:E2", "unit:K1", project_id=PROJECT)
    assert "E2 gives" in p.shared[0].words and "heat to it" in p.shared[0].words


def test_a_net_or_unconfirmed_duty_says_so(toolkit):  # noqa: F811
    doc = plant()
    k1 = next(u for u in doc["units"] if u["id"] == "K1")
    k1["utility_consumption_results"]["steam"] = 400.0
    s = sheet.sheet(kept(doc), project_id=PROJECT)
    duty = next(u.duty for u in s.units if u.id == "K1")
    assert duty.value == 130.0 and "net" in duty.note and "no enthalpies to confirm" in duty.note


@pytest.mark.parametrize("ref", ["", ":", "unit", "unit:", "unit::", "unit:X1:", "unit:X1:.", "unit:X1:derived", "unit:X1:derived.", "stream:cold:",
                                 "stream:cold:component", "stream:cold:component.", "stream:#999:massFlow", "stream::massFlow", "run:", "run:price.",
                                 "area:", "area:site:x", "unit:X1\x00", "stream:cold:massFlow:", "<b>", "\u202eunit:X1", "%00"])
def test_a_ref_that_is_malformed_is_refused_in_words(held, client, ref):
    for path, params in (("trace", {"ref": ref}), ("probe", {"a": ref, "b": "unit:X1"}), ("probe", {"a": "unit:X1", "b": ref})):
        got = client.get(f"/api/flowsheets/{held}/{path}", params=params)
        assert got.status_code == 422 and got.json()["detail"], (path, ref)


def test_the_routes_answer_and_refuse(held, client):
    s = client.get(f"/api/flowsheets/{held}/sheet")
    assert s.status_code == 200 and {"from", "to"} <= set(s.json()["streams"][0])
    assert client.get(f"/api/flowsheets/{held}/trace", params={"ref": "unit:X1:derived.duty"}).json()["standing"] == "derived"
    assert client.get(f"/api/flowsheets/{held}/probe", params={"a": "unit:B1", "b": "unit:B2"}).json()["relation"] == "parallel"
    for path, params in (("trace", {"ref": "unit:NONE"}), ("trace", {"ref": "price"}), ("probe", {"a": "unit:X1", "b": "stream:none"})):
        assert client.get(f"/api/flowsheets/{held}/{path}", params=params).status_code == 422
    assert client.get("/api/flowsheets/nonesuch/sheet").status_code == 404
    for path in ("", "/file", "/sheet", "/trace?ref=unit:X1", "/probe?a=unit:X1&b=unit:E1"):
        assert client.get(f"/api/flowsheets/a%00b{path}").status_code == 404
    elsewhere = client.post("/api/projects", json={"id": "elsewhere", "name": "Elsewhere", "by": "A. Reader"})
    assert elsewhere.status_code < 300
    other = {"X-OpenFerment-Project": "elsewhere"}
    for path, params in (("sheet", {}), ("trace", {"ref": "unit:X1"}), ("probe", {"a": "unit:X1", "b": "unit:E1"})):
        assert client.get(f"/api/flowsheets/{held}/{path}", params=params, headers=other).status_code == 404


def test_the_tools_read_the_sheet_and_cite_it(held):
    ctx = tools.ToolContext(model="a-model", project=PROJECT)
    whole = tools.run("flowsheet_sheet", {"record": held}, ctx)
    assert whole.error is None and whole.summary["matched"]["units"] == 13 and whole.summary["recycles"]
    one = tools.run("flowsheet_sheet", {"record": held, "words": "X1"}, ctx)
    assert [u["ref"] for u in one.summary["units"]] == ["unit:X1"]
    duty = f"sheet:{held}:unit:X1:derived.duty"
    assert duty in [e.id for e in one.evidence]
    traced = tools.run("flowsheet_trace", {"record": held, "ref": "unit:X1:derived.duty"}, ctx)
    assert traced.summary["evidenceId"] == duty and traced.summary["standing"] == "derived"
    assert all(e.provenance == "unverified" for e in traced.evidence), "an imported file rests on nothing checked here"
    probed = tools.run("flowsheet_probe", {"record": held, "a": "unit:B1", "b": "unit:B2"}, ctx)
    assert probed.summary["relation"] == "parallel" and len(probed.evidence) == 4
    for name, inp in (("flowsheet_sheet", {"record": "nonesuch"}), ("flowsheet_trace", {"record": held, "ref": "unit:NONE"}),
                      ("flowsheet_probe", {"record": held, "a": "unit:X1", "b": "x"})):
        got = tools.run(name, inp, ctx)
        assert got.error and "refused" in got.error


# ── files another simulator wrote, and files with an odd field ──────────


@pytest.mark.parametrize("unit, each", [("kW", 3600.0), ("MJ/h", 1000.0), ("BTU/hr", 1.05505585262)])
def test_a_duty_in_another_unit_is_added_up_in_kj_and_shown_as_the_file_writes_it(toolkit, unit, each):  # noqa: F811
    doc = plant()
    for agent in doc["utilities"]["heat_utilities"]:
        agent["quantity_units_for_utility_results"] = unit
    s = sheet.sheet(kept(doc), project_id=PROJECT)
    shown = {v.ref: (v.value, v.unit) for u in s.units for v in u.values}
    assert shown["unit:E2:utility.cooling_water"] == (-50.0, unit)
    [loop] = [x for x in s.loops if x.id == "cooling_water"]
    assert (loop.supplier, loop.load.unit) == ("W1", "kJ/hr") and loop.load.value == pytest.approx(120.0 * each)
    for ref in every_ref(s):
        t = sheet.trace(s.recordId, ref, project_id=PROJECT)
        assert (t.value, t.unit) == shown.get(ref, (t.value, t.unit)) and (t.equation is None or t.equation.resultUnit == t.unit)


@pytest.mark.parametrize("unit, said", [("", "states no unit"), ("tonne/hr", "is not converted to kJ/hr")])
def test_a_duty_in_a_unit_that_is_no_heat_stands_as_written_and_is_added_to_nothing(toolkit, unit, said):  # noqa: F811
    doc = plant()
    for agent in doc["utilities"]["heat_utilities"]:
        agent["quantity_units_for_utility_results"] = unit
    s = sheet.sheet(kept(doc), project_id=PROJECT)
    assert not s.loops and next(u for u in s.units if u.id == "E1").duty is None
    for ref in every_ref(s):
        assert sheet.trace(s.recordId, ref, project_id=PROJECT).words
    t = sheet.trace(s.recordId, "unit:W1:utility.cooling_water", project_id=PROJECT)
    assert t.standing == "recorded" and said in t.ends and "supplies to the site" in t.words


def odd(change) -> dict:
    doc = plant()
    doc["quantity_units_global"]["molar_flow"] = {"aliases": ["total_molar_flow"], "quantity_units": "kmol/hr"}
    doc["chemicals"] = [{"id": "One", "molar_mass": 10.0, "registry_id": "placeholder"}, {"id": "Two", "molar_mass": 20.0}]
    next(s for s in doc["streams"] if s["id"] == "done")["stream_properties"]["total_molar_flow"] = 0.6
    change(doc)
    return doc


@pytest.mark.parametrize("change", [
    lambda d: d["chemicals"][0].update(molar_mass=0), lambda d: d["chemicals"][0].update(registry_id=12), lambda d: d["chemicals"][0].update(formula=["A", 2]),
    lambda d: d["units"][0].update(reactions=[{"equation": "One -> Two", "reactant": ["One"], "conversion": 0.5}]),
], ids=["a zero molar mass", "a number for a registry id", "a list for a formula", "a list for a reactant"])
def test_one_odd_field_leaves_every_other_value_readable(toolkit, change):  # noqa: F811
    s = sheet.sheet(kept(odd(change)), project_id=PROJECT)
    refs = every_ref(s)
    assert len(refs) > 40 and all(sheet.trace(s.recordId, r, project_id=PROJECT).ref == r for r in refs)


def test_a_phase_written_as_a_number_is_read_as_its_digits(toolkit):  # noqa: F811
    doc = inline(plant())
    for s in doc["streams"]:
        for c in s["stream_properties"].get("composition", []):
            c["phase"] = 1
    assert {p for s in sheet.sheet(kept(doc), project_id=PROJECT).streams for p in s.phases} == {"1"}


def test_a_stream_whose_volume_contradicts_its_phase_says_which_it_speaks_for(toolkit):  # noqa: F811
    """At 300 K and 100 kPa an ideal gas fills 24.94 m3/kmol, and a liquid a small part of one."""
    def read(phase: str, volume: float, pressure: float = 100000.0) -> str | None:
        doc = plant()
        doc["quantity_units_global"] |= {"molar_flow": {"aliases": ["total_molar_flow"], "quantity_units": "kmol/hr"},
                                         "volumetric_flow": {"aliases": ["total_volumetric_flow"], "quantity_units": "m3/hr"}}
        held = next(s for s in doc["streams"] if s["id"] == "cold")["stream_properties"]
        held |= {"total_molar_flow": 2.0, "total_volumetric_flow": volume, "pressure": pressure, "phases": {phase: held["phases"]["l"]}}
        got = next(s for s in sheet.sheet(kept(doc), project_id=PROJECT).streams if s.key == "cold")
        assert got.phases == [phase], "the record's own phase stands"
        return got.density

    assert (read("l", 49.0), read("g", 0.036)) == ("gas", "liquid")
    assert (read("l", 0.036), read("g", 49.0)) == (None, None)
    assert read("l", 0.036, pressure=1e8) is None, "a liquid under great pressure keeps its phase"


def by_phase() -> dict:
    """plant() at 0.0.3 with `done` in two phases, each phase's shares adding up to one and no phase's flow stated."""
    doc = inline(plant())
    done = next(s for s in doc["streams"] if s["id"] == "done")
    done["stream_properties"]["composition"] = [
        {"phase": "l", "component_name": "One", "mass_fraction": 0.4}, {"phase": "l", "component_name": "Two", "mass_fraction": 0.6},
        {"phase": "g", "component_name": "One", "mass_fraction": 0.9}, {"phase": "g", "component_name": "Two", "mass_fraction": 0.1}]
    return doc


def test_shares_of_each_phase_with_no_phase_flow_give_no_share_of_the_stream(toolkit):  # noqa: F811
    rid = kept(by_phase())
    done = next(s for s in sheet.sheet(rid, project_id=PROJECT).streams if s.id == "done")
    assert done.compositionBasis is None and done.phases == ["l", "g"] and len(done.composition) == 4
    with pytest.raises(sheet.RefRefused, match="each phase"):
        sheet.trace(rid, "stream:done:component.One", project_id=PROJECT)
    # the neighbour's balance leaves the stream out, so nothing is said to be off
    beside = sheet.trace(rid, "stream:cooled:component.One", project_id=PROJECT)
    assert all(abs(a.residual) <= CLOSES for a in beside.alternates) and "off by" not in (beside.ends or "")


def test_a_recorded_zero_is_confirmed_by_a_balance_that_gives_zero_alone(toolkit):  # noqa: F811
    doc = plant()
    for sid, sink, mass in (("spare", "V1", 0.0), ("bleed", "B1", 0.0)):
        doc["streams"].append({"id": sid, "source_unit_id": "None", "sink_unit_id": sink, "stream_properties": {"total_mass_flow": mass}})
    next(s for s in doc["streams"] if s["id"] == "v1")["stream_properties"]["total_mass_flow"] = 6.002
    next(s for s in doc["streams"] if s["id"] == "j1")["stream_properties"]["total_mass_flow"] = 6.002
    rid = kept(doc)
    exact = sheet.trace(rid, "stream:bleed:massFlow", project_id=PROJECT)
    assert exact.standing == "derived" and exact.equation.result == 0 and exact.equation.check == "It also gives 0."
    left = sheet.trace(rid, "stream:spare:massFlow", project_id=PROJECT)
    assert left.standing == "recorded" and left.equation is None and "not precise enough to confirm a value of zero" in left.ends
    assert "not precise enough to confirm a value of zero" in left.alternates[0].words and "recorded value" not in left.alternates[0].words


def test_one_units_values_are_all_given_and_what_a_summary_leaves_out_is_counted(toolkit, monkeypatch):  # noqa: F811
    doc = plant()
    next(u for u in doc["units"] if u["id"] == "X1").update(
        purchase_costs={f"Placeholder part {n}": float(n) for n in range(1, 61)}, design_input_specs={"vessel_material": "placeholder steel"})
    rid, ctx = kept(doc), tools.ToolContext(project=PROJECT)
    one = tools.run("flowsheet_sheet", {"record": rid, "words": "X1"}, ctx)
    held = sum(1 for u in sheet.sheet(rid, project_id=PROJECT).units if u.id == "X1" for v in u.values)
    assert held > 40 and len(one.summary["values"]) + one.summary.get("leftOut", {}).get("values", 0) >= held
    assert {v["evidenceId"] for v in one.summary["values"]} == {e.id for e in one.evidence}
    # a value the file writes in words is given in words, and is no evidence for a number
    assert one.summary["stated"] == [{"ref": "unit:X1:input.vessel_material", "label": "X1, Vessel material", "value": "placeholder steel"}]
    from openferment_core.tools import flowsheets
    monkeypatch.setattr(flowsheets, "ROOM", 3000)
    cut = tools.run("flowsheet_sheet", {"record": rid, "words": "X1"}, ctx).summary
    assert cut["leftOut"]["values"] > 0 and cut["leftOut"]["refs"].startswith("unit:X1:") and "flowsheet_trace" in cut["leftOut"]["note"]
