"""The heating and cooling loops of a sheet, and a value's share (docs/api/sff.md, The loops;
engine/sheet_loops.py), offline, over test_sheet's plant with its cooling tower given two its own
streams. Every number is a PLACEHOLDER, round and invented, chosen so that a relation closes or does
not."""
from __future__ import annotations

import math

import pytest

from openferment_core.engine import sheet

from test_sff import PROJECT, small_doc, toolkit  # noqa: F401
from test_sheet import CLOSES, client, inline, kept, plant  # noqa: F401

LOOP = "loop:cooling_water"
FILL, DRAIN = 10.0, 5.0  # kmol/hr of coolant in and out of W1
TOWER = 120.0  # kJ/hr, what the file writes on W1


def tower(flow: float = 6.0) -> dict:
    """plant() with the tower's own streams: `fill` enters at the supply
    temperature at 10 kJ/kmol, `drain` leaves at the return temperature at
    30, so 120 kJ/hr circulates 6 kmol/hr, which W1's design states. K2
    supplies chilled water to K3 and uses cooling water the total on W1
    leaves out."""
    doc = plant()
    doc["quantity_units_global"]["molar_flow"] = {"aliases": ["total_molar_flow"], "quantity_units": "kmol/hr"}
    doc["quantity_units_global"]["molar_mass"] = {"aliases": ["molar_mass"], "quantity_units": "g/mol"}
    doc["chemicals"] = [{"id": "Coolant", "molar_mass": 10.0}]
    unit = {u["id"]: u for u in doc["units"]}
    unit["W1"] |= {"design_results": {"Flow rate": flow}, "quantity_units_for_design_results": {"Flow rate": "kmol/hr"}}
    doc["units"] += [
        {"id": "K2", "unit_type": "Package", "utility_consumption_results": {"chilled_water": 30.0, "cooling_water": -30.0}},
        {"id": "K3", "unit_type": "Package", "utility_consumption_results": {"chilled_water": -30.0}},
    ]

    def coolant(sid, source, sink, molar, temperature, each):
        return {"id": sid, "source_unit_id": source, "sink_unit_id": sink,
                "stream_properties": {"total_mass_flow": 10.0 * molar, "total_molar_flow": molar, "temperature": temperature, "pressure": 100000.0,
                                      "enthalpy_flow": each * molar, "phases": {"l": {"composition": [{"component_name": "Coolant", "mass_fraction": 1.0}]}}}}

    doc["streams"] += [coolant("fill", "None", "W1", FILL, 290.0, 10.0), coolant("drain", "W1", "None", DRAIN, 300.0, 30.0)]
    made = [{"phase": "l", "component_name": "Coolant", "mass_fraction": 1.0}]
    for agent in doc["utilities"]["heat_utilities"]:
        if agent["id"] == "cooling_water":
            agent |= {"temperature": 290.0, "composition": made}
    doc["utilities"]["heat_utilities"].append({"id": "chilled_water", "temperature": 280.0, "heat_transfer_efficiency": 1.0, "composition": made,
                                               "quantity_units_for_utility_results": "kJ/hr"})
    return doc


@pytest.fixture
def held(toolkit) -> str:  # noqa: F811
    return kept(tower())


def loops(rid: str) -> dict:
    return {x.id: x for x in sheet.sheet(rid, project_id=PROJECT).loops}


def test_a_loop_names_its_supplier_its_users_by_size_and_their_shares(held):
    loop = loops(held)["cooling_water"]
    assert (loop.label, loop.kind, loop.supplier, loop.closes) == ("Cooling water loop", "cooling", "W1", True)
    assert [(u.unitId, abs(u.duty.value), u.counted) for u in loop.users] == [("K1", 70.0, True), ("E2", 50.0, True), ("K2", 30.0, False)]
    assert math.fsum(u.share for u in loop.users if u.counted) == pytest.approx(1.0)
    assert loop.users[1].share == pytest.approx(50.0 / TOWER)
    apart = loop.users[2]
    assert apart.share is None and apart.flow is None and "does not include it" in apart.words and "K2" in " ".join(loop.limits)
    assert (loop.load.value, loop.load.unit) == (TOWER, "kJ/hr") and "W1 supplies it" in loop.supplierWords
    # a heating agent one unit uses and none supplies is no loop
    assert "steam" not in loops(held)


def test_the_flow_follows_from_the_towers_own_streams_and_closes_on_the_flow_it_states(held):
    loop = loops(held)["cooling_water"]
    rise = 150.0 / DRAIN - 100.0 / FILL
    assert (loop.supply.value, loop.returned.value) == (290.0, 300.0)
    assert loop.flow.value == pytest.approx(TOWER / rise) and loop.flow.unit == "kmol/hr"
    assert "60 kg/hr of coolant" in loop.flow.note
    flows = {u.unitId: u.flow.value for u in loop.users if u.flow}
    assert flows == {"K1": pytest.approx(70.0 / rise), "E2": pytest.approx(50.0 / rise)}
    t = sheet.trace(held, f"{LOOP}:flow", project_id=PROJECT)
    assert t.standing == "derived" and abs(t.equation.residual) <= CLOSES
    assert sheet.trace(held, "unit:W1:result.Flow rate", project_id=PROJECT).standing == "derived"


def test_a_stated_flow_the_streams_do_not_give_back_leaves_flow_and_return_unsaid(toolkit):  # noqa: F811
    loop = loops(kept(tower(flow=7.0)))["cooling_water"]
    assert loop.flow is None and loop.returned is None and all(u.flow is None for u in loop.users)
    assert loop.closes and any("so flow and return temperature are not shown" in x and "14 %" in x for x in loop.limits)


def test_with_no_enthalpies_the_return_is_read_and_said_to_be_unchecked(toolkit):  # noqa: F811
    doc = tower()
    for s in doc["streams"]:
        if s["id"] in ("fill", "drain"):
            s["stream_properties"].pop("enthalpy_flow")
    rid = kept(doc)
    loop = loops(rid)["cooling_water"]
    assert loop.returned.value == 300.0 and loop.flow is None and "no other data to check it" in loop.words
    t = sheet.trace(rid, f"{LOOP}:return", project_id=PROJECT)
    assert t.standing == "recorded" and t.equation is None and "to check this value" in t.ends


def test_a_total_the_users_do_not_add_up_to_is_said(toolkit):  # noqa: F811
    doc = tower()
    next(u for u in doc["units"] if u["id"] == "W1")["utility_consumption_results"]["cooling_water"] = 200.0
    loop = loops(kept(doc))["cooling_water"]
    assert not loop.closes and all(u.counted for u in loop.users) and loop.flow is None
    assert "does not explain the difference" in loop.supplierWords


def test_an_agent_two_units_use_and_none_supplies_is_a_loop_with_no_supplier(toolkit):  # noqa: F811
    doc = small_doc()
    doc["units"] += [{"id": u, "unit_type": "Package", "utility_consumption_results": {"steam": q}} for u, q in (("K1", 30.0), ("K2", 10.0))]
    doc["utilities"] = {"heat_utilities": [{"id": "steam", "heat_transfer_efficiency": 0.9, "quantity_units_for_utility_results": "kJ/hr"}]}
    loop = loops(kept(doc))["steam"]
    assert (loop.supplier, loop.kind, loop.closes, loop.supply) == (None, "heating", False, None)
    assert [u.share for u in loop.users] == [0.75, 0.25] and "does not identify the unit that supplies" in loop.supplierWords


def test_the_older_inline_style_reads_the_same_loop(toolkit):  # noqa: F811
    loop = loops(kept(inline(plant())))["cooling_water"]
    assert loop.supplier == "W1" and [u.unitId for u in loop.users] == ["K1", "E2"] and loop.flow is None


def test_every_value_of_a_loop_has_a_trace_and_stands_among_what_its_units_enter(held):
    for loop in loops(held).values():
        values = [v for v in (loop.load, loop.supply, loop.returned, loop.flow, *(u.flow for u in loop.users)) if v]
        for v in values:
            t = sheet.trace(held, v.ref, project_id=PROJECT)
            assert (t.value, t.unit) == (v.value, v.unit) and t.words
            assert t.equation is None or abs(t.equation.residual) <= CLOSES
    used = sheet.trace(held, "unit:E2:utility.cooling_water", project_id=PROJECT).usedBy
    assert {f"{LOOP}:load", f"{LOOP}:flow.E2", "unit:W1:utility.cooling_water"} <= {u.ref for u in used}
    assert f"{LOOP}:load" not in {u.ref for u in sheet.trace(held, "unit:K2:utility.cooling_water", project_id=PROJECT).usedBy}


@pytest.mark.parametrize("ref", ["loop:", "loop:none", f"{LOOP}:", f"{LOOP}:none", f"{LOOP}:flow.", f"{LOOP}:flow.NONE", f"{LOOP}:flow.K2", "loop:steam", "loop:\x00"])
def test_a_loop_ref_that_names_nothing_is_refused_in_words(held, client, ref):  # noqa: F811
    for path, params in (("trace", {"ref": ref}), ("probe", {"a": ref, "b": "unit:E2"}), ("influence", {"of": ref, "on": "unit:E2:derived.duty"}),
                         ("influence", {"of": "unit:E2", "on": ref})):
        got = client.get(f"/api/flowsheets/{held}/{path}", params=params)
        assert got.status_code == 422 and got.json()["detail"], (path, ref)


def test_the_route_writes_a_loop_as_the_contract_names_it(held, client):  # noqa: F811
    loop = next(x for x in client.get(f"/api/flowsheets/{held}/sheet").json()["loops"] if x["id"] == "cooling_water")
    assert set(loop) == {"id", "label", "kind", "supplier", "supplierWords", "users", "load", "supply", "return", "flow", "closes", "words", "limits"}
    assert loop["return"]["ref"] == f"{LOOP}:return"
    assert set(loop["users"][0]) == {"unitId", "duty", "share", "flow", "counted", "saves", "returns", "words"}


def test_a_duty_and_the_utility_behind_it_say_their_part_of_the_loops_load(held):
    for ref in ("unit:E2:derived.duty", "unit:E2:utility.cooling_water"):
        part = sheet.trace(held, ref, project_id=PROJECT).share
        assert part.of.ref == f"{LOOP}:load" and part.share == pytest.approx(50.0 / part.of.value)
    for ref in ("unit:K2:utility.cooling_water", "unit:W1:utility.cooling_water", "stream:cold:massFlow"):
        assert sheet.trace(held, ref, project_id=PROJECT).share is None, ref


def test_a_heated_units_duty_is_told_apart_from_the_steam_that_carries_it(toolkit):  # noqa: F811
    doc = tower()
    doc["units"].append({"id": "K4", "unit_type": "Package", "utility_consumption_results": {"steam": 1000.0}})
    rid = kept(doc)
    duty, used = (sheet.trace(rid, f"unit:E1:{x}", project_id=PROJECT) for x in ("derived.duty", "utility.steam"))
    assert duty.value == pytest.approx(0.5 * used.value) and duty.share.share == used.share.share == 0.5
    assert "This duty is E1's use" not in duty.share.words and "is what E1 passes on of the" in duty.share.words


def test_a_units_cost_says_its_part_of_the_plants(toolkit):  # noqa: F811
    doc = tower()
    for u in doc["units"]:
        if u["id"] == "E1":
            u["installed_costs"] = {"Shell": 58.0}
    part = sheet.trace(kept(doc), "unit:X1:cost.installed", project_id=PROJECT).share
    assert part.of.value == 100.0 and part.share == pytest.approx(0.42) and part.of.ref is None
    assert "2 units with costs in the file" in part.words


def test_the_probe_names_the_loop_two_units_stand_on(held):
    def ask(a, b):
        return sheet.probe(held, a, b, project_id=PROJECT)

    both = ask("unit:E2", "unit:K1")
    assert both.relation == "shared" and both.loop.id == "cooling_water" and "W1 supplies it to both" in both.loop.words
    assert [(x.kind, x.ref) for x in both.shared] == [("utility", "unit:W1:utility.cooling_water")]
    direction = ask("unit:E2", "unit:W1").loop.words
    assert "Heat goes from E2 to W1" in direction
    assert ask("unit:M1", "unit:S1").loop is None and ask("unit:B1", "unit:B2").loop is None


def test_no_heat_is_said_to_reach_a_supplier_from_a_unit_its_total_leaves_out(held):
    def words(a, b):
        return sheet.probe(held, a, b, project_id=PROJECT).loop.words

    pair = words("unit:K2", "unit:W1")
    assert "Heat goes" not in pair and "does not say what supplies K2" in pair
    beside = words("unit:E2", "unit:K2")
    assert "W1 supplies it to E2." in beside and "does not say what supplies K2" in beside and "to both" not in beside


def test_a_loop_is_an_end_of_the_probe(held):
    def ask(a, b):
        return sheet.probe(held, a, b, project_id=PROJECT)

    on = ask(LOOP, "unit:E2")
    assert on.relation == "shared" and on.loop.id == "cooling_water" and on.shared
    assert ask("unit:W1", LOOP).title.startswith("W1 supplies")
    joined = ask(LOOP, "loop:chilled_water")
    assert joined.relation == "shared" and "K2" in joined.words
    assert ask(LOOP, f"{LOOP}:load").relation == "same"
    fed = ask(LOOP, "unit:J1")
    assert fed.relation == "series" and fed.paths and "E2" in fed.words
    # S1 sends a stream to a unit the file does not list, so R1's part of the plant is open at that end
    apart = ask("unit:R1", LOOP)
    assert (apart.relation, apart.noPath) == ("none", "missing-data") and "so a connection beyond it is unknown" in apart.words


# ── heat that reaches a loop through a supplier of another ──────────────


RELAY = 30.0  # kJ/hr, what K3 gives the chilled water, and K2 gives on to the cooling water


def relayed() -> dict:
    """tower() with K2's cooling water in the total on W1, as BioSTEAM's chilled water package is in
    its tower's."""
    doc = tower()
    w1 = next(u for u in doc["units"] if u["id"] == "W1")
    w1["utility_consumption_results"]["cooling_water"] = TOWER + RELAY
    w1["design_results"]["Flow rate"] = (TOWER + RELAY) / 20.0
    return doc


def test_a_units_heat_reaches_a_second_loop_where_a_supplier_gives_its_own_on(toolkit):  # noqa: F811
    rid = kept(relayed())
    got = sheet.probe(rid, "unit:K3", LOOP, project_id=PROJECT)
    assert (got.relation, got.title, got.loop.id) == ("shared", "K3's heat reaches the cooling water loop through K2", "cooling_water")
    assert "K2 supplies the chilled water and gives all the heat it takes up" in got.words and "20 % of that loop's load" in got.words
    pair = sheet.probe(rid, "unit:K3", "unit:E2", project_id=PROJECT)
    assert pair.relation == "shared" and pair.loop.id == "cooling_water" and "meets in the cooling water loop" in pair.title
    met = sheet.influence(rid, "unit:K3", f"{LOOP}:load", project_id=PROJECT)
    assert [s.standing for s in met.steps[:2]] == ["yes", "yes"] and "by way of" in met.steps[0].words
    # K1 is on the cooling water only, and gives the chilled water nothing
    assert sheet.probe(rid, "unit:K1", "loop:chilled_water", project_id=PROJECT).relation != "shared"


def test_a_supplier_whose_two_duties_differ_gives_nothing_on(toolkit):  # noqa: F811
    doc = relayed()
    unit = {u["id"]: u for u in doc["units"]}
    unit["K2"]["utility_consumption_results"]["cooling_water"] = -40.0
    unit["W1"]["utility_consumption_results"]["cooling_water"] = TOWER + 40.0
    rid = kept(doc)
    assert sheet.probe(rid, "unit:K3", LOOP, project_id=PROJECT).loop is None or "gives all" not in sheet.probe(rid, "unit:K3", LOOP, project_id=PROJECT).words
    assert sheet.influence(rid, "unit:K3", f"{LOOP}:load", project_id=PROJECT).steps[1].standing == "unknown"


# ── steam that goes into the process ────────────────────────────────────


ETA = 0.5


def mixing(cls: str = "SteamMixer") -> dict:
    """tower() with a steam loop: BT8 supplies it to E1 and to SM1, which mixes its steam and a hot stream of the same
    chemical into a third, and writes both as steam used, over the share of the agent's heat that reaches the process."""
    doc = tower()

    def stream(sid, source, sink, phase, heat, of):
        return {"id": sid, "source_unit_id": source, "sink_unit_id": sink,
                "stream_properties": {"total_mass_flow": 10.0, "temperature": 400.0, "pressure": 100000.0, "enthalpy_flow": heat,
                                      "phases": {phase: {"composition": [{"component_name": n, "mass_fraction": x} for n, x in of]}}}}

    doc["streams"] += [stream("solids", "None", "SM1", "l", 40.0, [("One", 1.0)]), stream("live", "None", "SM1", "g", 300.0, [("Coolant", 1.0)]),
                       stream("hot-in", "None", "SM1", "l", 200.0, [("Coolant", 1.0)]), stream("mixed", "SM1", "None", "l", 540.0, [("One", 0.5), ("Coolant", 0.5)])]
    used = (300.0 + 200.0) / ETA
    doc["units"] += [{"id": "SM1", "unit_type": "Mixer", "design_simulation_method": f"{cls} on x", "utility_consumption_results": {"steam": used}},
                     {"id": "BT8", "unit_type": "Boiler", "utility_consumption_results": {"steam": -(used + 1000.0)}}]
    for agent in doc["utilities"]["heat_utilities"]:
        if agent["id"] == "steam":
            agent |= {"heat_transfer_efficiency": ETA, "temperature": 420.0, "phase": "g", "composition": [{"phase": "g", "component_name": "Coolant", "mass_fraction": 1.0}]}
    return doc


def test_steam_mixed_into_the_process_comes_back_to_no_supplier(toolkit):  # noqa: F811
    rid = kept(mixing())
    users = {u.unitId: u for u in loops(rid)["steam"].users}
    assert {k: u.returns for k, u in users.items()} == {"E1": True, "SM1": False}
    assert "mixes this steam into the process through live, 10 kg/hr" in users["SM1"].words and "does not return to the supplier" in users["SM1"].words
    t = sheet.trace(rid, "unit:SM1:utility.steam", project_id=PROJECT)
    assert t.standing == "derived" and abs(t.equation.residual) <= CLOSES and {c.ref for c in t.contributors if c.ref} == {"stream:live:enthalpyFlow", "stream:hot-in:enthalpyFlow"}
    # another class that takes the same streams keeps the return its loop draws
    other = {u.unitId: u.returns for u in loops(kept(mixing("Mixer")))["steam"].users}
    assert other == {"E1": True, "SM1": True}


def test_the_steam_a_unit_mixes_in_names_the_unit_that_supplies_it(toolkit):  # noqa: F811
    drawn = {s.key: s.suppliedBy for s in sheet.sheet(kept(mixing()), project_id=PROJECT).streams if s.suppliedBy}
    assert drawn == {"live": "BT8"}, "the hot stream beside it is the file's own inlet"
    assert not [s for s in sheet.sheet(kept(mixing("Mixer")), project_id=PROJECT).streams if s.suppliedBy]


def test_a_steam_mixer_whose_number_its_streams_do_not_give_back_is_recorded(toolkit):  # noqa: F811
    doc = mixing()
    next(s for s in doc["streams"] if s["id"] == "live")["stream_properties"]["enthalpy_flow"] = 400.0
    assert sheet.trace(kept(doc), "unit:SM1:utility.steam", project_id=PROJECT).standing == "recorded"


# ── heat integration, and utilities another simulator writes ────────────


def integrated() -> dict:
    """tower() with a heat exchanger network that saves 20 kJ/hr of the cooling water and 40 of the steam. BioSTEAM writes
    each as the new demand less the units' own, so the sign stands turned round, and the total on W1 is what is left."""
    doc = tower()
    unit = {u["id"]: u for u in doc["units"]}
    unit["W1"]["utility_consumption_results"]["cooling_water"] = TOWER - 20.0
    unit["W1"]["design_results"]["Flow rate"] = 5.0
    doc["units"] += [
        {"id": "HX9", "unit_type": "Heat exchanger network", "design_simulation_method": "HeatExchangerNetwork on x",
         "utility_consumption_results": {"cooling_water": 20.0, "steam": -40.0}},
        {"id": "BT9", "unit_type": "Boiler", "utility_consumption_results": {"steam": -960.0}},
    ]
    return doc


def test_what_heat_integration_saves_is_taken_off_the_load_and_supplies_nothing(toolkit):  # noqa: F811
    rid = kept(integrated())
    s = sheet.sheet(rid, project_id=PROJECT)
    network = next(u for u in s.units if u.id == "HX9")
    assert network.duty is None and {v.label for v in network.values if ":utility." in v.ref} == {"Cooling water saved by heat integration", "Steam saved by heat integration"}
    assert (network.heat.taken, network.heat.given, network.heat.passed) == (0.0, 0.0, 20.0), "its exchangers pass what they spare the cooling water"
    got = loops(rid)
    cold, hot = got["cooling_water"], got["steam"]
    assert (cold.supplier, cold.closes, cold.load.value) == ("W1", True, 100.0) and (hot.supplier, hot.closes, hot.load.value) == ("BT9", True, 960.0)
    assert "less what heat integration in HX9 saves" in cold.supplierWords and "HX9" in cold.words
    row = next(u for u in cold.users if u.unitId == "HX9")
    assert row.saves and row.share is None and row.flow is None and "saves" in row.words
    assert [u.unitId for loop in got.values() for u in loop.users if u.saves] == ["HX9", "HX9"]
    assert next(u for u in cold.users if u.unitId == "K1").share == pytest.approx(70.0 / 100.0)
    assert cold.returned.value == 300.0, "the loop still reads its one supplier's streams"
    for ref in (f"{LOOP}:load", "unit:W1:utility.cooling_water", "unit:BT9:utility.steam"):
        t = sheet.trace(rid, ref, project_id=PROJECT)
        assert t.standing == "derived" and abs(t.equation.residual) <= CLOSES and "HX9" in t.words
    assert "saves" in sheet.trace(rid, "unit:HX9:utility.steam", project_id=PROJECT).words
    said = sheet.probe(rid, "unit:HX9", "unit:E1", project_id=PROJECT)
    assert "HX9 supplies" not in said.words and "saves" in said.words


def test_a_total_that_leaves_a_unit_out_names_every_supplier(toolkit):  # noqa: F811
    doc = tower()
    next(u for u in doc["units"] if u["id"] == "W1")["utility_consumption_results"]["cooling_water"] = 70.0
    doc["units"].append({"id": "W2", "unit_type": "Cooling tower", "utility_consumption_results": {"cooling_water": 50.0}})
    limits = " ".join(loops(kept(doc))["cooling_water"].limits)
    assert "The total on W1 and W2 does not include K2" in limits and "None" not in limits


def test_a_utility_a_unit_is_said_to_produce_is_given_out(toolkit):  # noqa: F811
    doc = plant()
    next(u for u in doc["units"] if u["id"] == "K1")["utility_production_results"] = {"steam": 1000.0}
    rid = kept(doc)
    made = next(v for u in sheet.sheet(rid, project_id=PROJECT).units if u.id == "K1" for v in u.values if v.ref == "unit:K1:utility.steam")
    assert (made.label, made.value) == ("Steam supplied to the site", 1000.0) and "Amount the unit gives out" in made.note
    steam = loops(rid)["steam"]
    assert (steam.supplier, [u.unitId for u in steam.users], steam.closes) == ("K1", ["E1"], True)
    assert "supplies" in sheet.trace(rid, made.ref, project_id=PROJECT).words
    assert "K1 supplies" in sheet.probe(rid, "unit:K1", "unit:E1", project_id=PROJECT).words


def test_a_positive_amount_of_cooling_another_simulator_writes_is_an_amount_used(toolkit):  # noqa: F811
    doc = plant()
    doc["metadata"]["process_simulator"] = "A placeholder simulator"
    for uid, q in (("E2", 50.0), ("K1", 70.0)):
        next(u for u in doc["units"] if u["id"] == uid)["utility_consumption_results"]["cooling_water"] = q
    unit = next(u for u in doc["units"] if u["id"] == "W1")
    unit["utility_production_results"] = unit.pop("utility_consumption_results")
    loop = loops(kept(doc))["cooling_water"]
    assert (loop.supplier, loop.closes, {u.unitId for u in loop.users}) == ("W1", True, {"E2", "K1"})


def shared_id() -> dict:
    """tower() with a second unit the file calls E2, which takes 25 kJ/hr of the cooling water W1 supplies."""
    doc = tower()
    unit = {u["id"]: u for u in doc["units"]}
    unit["W1"]["utility_consumption_results"]["cooling_water"] = TOWER + 25.0
    unit["W1"]["design_results"]["Flow rate"] = 7.25
    doc["units"].append({"id": "E2", "unit_type": "Heat exchanger", "design_simulation_method": "HXutility on x",
                         "utility_consumption_results": {"cooling_water": -25.0}})
    return doc


def test_two_units_with_one_id_both_stand_on_the_sheet_and_on_their_loop(toolkit):  # noqa: F811
    rid = kept(shared_id())
    s = sheet.sheet(rid, project_id=PROJECT)
    first, second = (next(u for u in s.units if u.id == uid) for uid in ("E2", "E2#2"))
    loop = loops(rid)["cooling_water"]
    assert loop.closes and loop.load.value == TOWER + 25.0
    assert {u.unitId: u.duty.value for u in loop.users if u.counted} == {"K1": -70.0, "E2": -50.0, "E2#2": -25.0}
    # the streams say the id only, so they are on the first and confirm the heat of neither
    assert (first.connected, second.connected) == (True, False) and "E2#2" in first.note and "the flows for this one are unknown" in second.note
    assert (first.duty.value, second.duty.value) == (-50.0, -25.0)
    assert all("gives the id E2 to 2 units" in u.duty.note for u in (first, second))


def test_a_probe_settles_nothing_about_a_unit_whose_id_another_unit_has(toolkit):  # noqa: F811
    rid = kept(shared_id())
    got = sheet.probe(rid, "unit:E2#2", "unit:X1", project_id=PROJECT)
    assert (got.relation, got.noPath) != ("none", "disconnected")
    apart = sheet.probe(rid, "unit:E2#2", "unit:E1", project_id=PROJECT)
    assert apart.noPath == "missing-data" and "gives the id E2 to more than one unit" in apart.words


def test_a_second_unit_with_one_id_stands_in_the_area_its_tag_names(toolkit):  # noqa: F811
    doc = shared_id()
    for u in doc["units"]:
        u["id"] = "E201" if u["id"] == "E2" else u["id"]
    for s in doc["streams"]:
        for end in ("source_unit_id", "sink_unit_id"):
            s[end] = "E201" if s[end] == "E2" else s[end]
    assert {u.id: u.area for u in sheet.sheet(kept(doc), project_id=PROJECT).units if u.id.startswith("E201")} == {"E201": "200", "E201#2": "200"}


def test_one_unit_alone_on_a_loop_is_said_in_the_singular(toolkit):  # noqa: F811
    said = sheet.trace(kept(tower()), "unit:K3:utility.chilled_water", project_id=PROJECT).share.words
    assert "that 1 unit gives to the chilled water" in said
    assert "that 2 units give to the cooling water" in sheet.trace(kept(tower()), "unit:K1:utility.cooling_water", project_id=PROJECT).share.words


def test_a_unit_that_runs_against_its_loop_is_taken_off_the_load(toolkit):  # noqa: F811
    doc = plant()
    doc["utilities"]["heat_utilities"].append({"id": "fluid", "heat_transfer_efficiency": 1.0, "quantity_units_for_utility_results": "kJ/hr"})
    doc["units"] += [{"id": uid, "unit_type": "Package", "utility_consumption_results": {"fluid": q}} for uid, q in (("T1", 36.0), ("T2", -9.0))]
    rid = kept(doc)
    loop = loops(rid)["fluid"]
    assert (loop.load.value, {u.unitId: u.share for u in loop.users}) == (27.0, {"T1": pytest.approx(36 / 27), "T2": None})
    assert "1 unit takes" in loop.words and "T2 gives" in loop.words and "opposite to the units that use it" in next(u.words for u in loop.users if u.unitId == "T2")
    load = sheet.trace(rid, "loop:fluid:load", project_id=PROJECT).equation
    assert (load.substituted, load.result) == ("36 − 9 kJ/hr", 27.0)
    assert "T2 gives" in sheet.trace(rid, "unit:T1:utility.fluid", project_id=PROJECT).share.words
    assert sheet.trace(rid, "unit:T2:utility.fluid", project_id=PROJECT).share is None

