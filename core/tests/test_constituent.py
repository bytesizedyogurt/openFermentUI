"""One chemical of a record, down to its molecule (docs/api/sff.md, Scales;
engine/constituent.py and engine/molecule.py), offline.

The files are test_sheet's small plant with a list of chemicals. Which atoms a
chemical has is written in its SMILES; its formula and molar mass are read
from the installed data package in the test, and every flow and temperature is
a PLACEHOLDER. The packages are the ones the simulator's extra installs."""
from __future__ import annotations

import math
import re
import subprocess
import sys
from collections import Counter

import pytest

from openferment_core.engine import constituent, molecule, sheet, sheet_trace

from test_sff import PROJECT, toolkit  # noqa: F401
from test_sheet import client, kept, plant  # noqa: F401

chemicals = pytest.importorskip("chemicals")

# Names a flowsheet of these plants writes, with the name the package lists each under.
NAMED = {"Ethanol": "ethanol", "Glucose": "D-glucose", "Xylose": "xylose", "Furfural": "furfural", "AceticAcid": "acetic acid",
         "LacticAcid": "lactic acid", "Glycerol": "glycerol", "Water": "water"}
BENDS = {"ring of six": "C1CCCCC1", "two rings joined": "c1ccc2ccccc2c1", "a spiro": "C1CCC2(CC1)CCCC2", "a cage": "C1CC2CCC1C2",
         "a cage of four rings": "O=P12OP3(=O)OP(=O)(O1)OP(=O)(O2)O3", "a cage of three-rings": "P12P3P1P23", "six bonds at one atom": "F[P-](F)(F)(F)(F)F",
         "five bonds at one atom": "FP(F)(F)(F)F", "three groups on a ring's atom": "FP1(F)(F)OCCO1",
         "a branch": "CC(C)(C)CC(=O)O", "a triple bond": "CC#N", "an ion pair": "[Na+].[Cl-]", "a long chain": "CCCCCCCCCCCCCCCC"}


def listed(name: str) -> dict:
    """A chemical as a file lists it, its formula and molar mass the package's own."""
    found = chemicals.search_chemical(NAMED[name])
    return {"id": name, "formula": found.formula, "molar_mass": found.MW}


def doc_with(*names: str, extra: list[dict] | None = None, temperature: float | None = 310.0) -> dict:
    doc = plant()
    ids = [*names, *(c["id"] for c in extra or [])]
    doc["chemicals"] = [listed(n) for n in names] + (extra or [])
    props = {"total_mass_flow": 100.0, "enthalpy_flow": 1000.0, "phases": {"l": {"composition": [
        {"component_name": n, "mass_fraction": 1 / len(ids), "mol_fraction": 1 / len(ids)} for n in ids]}}}
    if temperature is not None:
        props["temperature"] = temperature
    doc["streams"].append({"id": "mix", "source_unit_id": "V1", "sink_unit_id": "None", "stream_properties": props})
    next(u for u in doc["units"] if u["id"] == "V1")["thermo_property_package"] = {"mixture": "a placeholder mixture", "gamma": "a placeholder model"}
    return doc


def ask(rid: str, component: str, stream: str | None = "mix"):
    return constituent.constituent_of(rid, component, stream, project_id=PROJECT)


# ── reading a structure ─────────────────────────────────────────────────


@pytest.mark.parametrize("name", NAMED)
def test_a_structure_reads_back_to_the_formula_the_package_states(name):
    found = chemicals.search_chemical(NAMED[name])
    mol = molecule.read(found.smiles)
    count = Counter(a.element for a in mol.atoms)
    count["H"] += sum(mol.hydrogens(i) for i in range(len(mol.atoms)))
    stated = {e: int(n or 1) for e, n in re.findall(r"([A-Z][a-z]?)(\d*)", found.formula)}
    assert {e: n for e, n in count.items() if n} == stated


@pytest.mark.parametrize("smiles, held", [
    ("c1ccsc1", [1, 1, 1, 0, 1]), ("Cn1cccc1", [3, 0, 1, 1, 1, 1]), ("c1cc[nH]c1", [1, 1, 1, 1, 1]), ("c1ccncc1", [1, 1, 1, 0, 1, 1]), ("c1ccoc1", [1, 1, 1, 0, 1]),
    ("O=c1cc[nH]cc1", [0, 0, 1, 1, 1, 1, 1]), ("CS(=O)(=O)C", [3, 0, 0, 0, 3]), ("CS", [3, 1])])
def test_an_atom_of_an_aromatic_ring_carries_the_hydrogens_its_ring_leaves_it(smiles, held):
    mol = molecule.read(smiles)
    assert [mol.hydrogens(i) for i in range(len(mol.atoms))] == held


def test_two_double_bonds_are_straight_at_a_carbon_and_bent_at_a_sulfur():
    def angle(smiles: str) -> float:
        a, b, c = molecule.draw(smiles)[0]
        ways = [math.atan2(p.y - b.y, p.x - b.x) for p in (a, c)]
        return abs(math.degrees(math.remainder(ways[0] - ways[1], math.tau)))

    assert angle("O=C=O") == pytest.approx(180, abs=0.2) and angle("O=S=O") == pytest.approx(120, abs=0.2)


def test_heavy_hydrogen_keeps_its_own_letter():
    assert sorted(a.element for a in molecule.draw("[2H]O[2H]")[0]) == ["D", "D", "O"]


@pytest.mark.parametrize("smiles, one", [("[Na+].[Cl-]", "formula unit"), ("O=[Ca]", "formula unit"), ("O=[Si]=O", "formula unit"), ("[Fe]", "atom"),
                                         ("[He]", "molecule"), ("CC[Pb](CC)(CC)CC", "molecule"), ("C[N+](C)(C)CC(=O)[O-]", "molecule"), ("CCO", "molecule"), (None, "molecule")])
def test_a_salt_an_oxide_and_an_element_are_no_molecule(smiles, one):
    assert constituent.whole(smiles)[0] == one


@pytest.mark.parametrize("smiles, chain", [("O=CC(O)C(O)C(O)CO", True), ("O=C(CO)C(O)C(O)CO", True), ("OCC(O)C(O)C(O)CO", False), ("OC1OCC(O)C(O)C1O", False),
                                           ("OC(=O)C(O)C(O)C(O)CO", False), ("O=CC(O)CO", False),
                                           ("O=CC(O)C(O)C(OC1OCCCC1)CO", True), ("O=C(CO)C1(O)CCC(O)C1O", False)])
def test_an_open_sugar_is_told_from_its_ring_its_acid_and_its_alcohol(smiles, chain):
    assert molecule.open_sugar(molecule.read(smiles)) is chain


@pytest.mark.parametrize("smiles", ["C(", "C1CC", "C)", "[C", "Xx", "", "C%", "C%ab", "C==C", "CC=", "=C", "C²", "C" * (molecule.MOST_ATOMS + 1)])
def test_what_is_no_structure_is_refused_in_words(smiles):
    with pytest.raises(molecule.SmilesRefused, match=r"\w+ \w+"):
        molecule.draw(smiles)


@pytest.mark.parametrize("smiles", [*(pytest.param(None, id=n) for n in NAMED), *(pytest.param(s, id=n) for n, s in BENDS.items())])
def test_a_drawing_keeps_its_atoms_apart_and_its_bonds_one_length(smiles, request):
    text = smiles or chemicals.search_chemical(NAMED[request.node.callspec.id]).smiles
    atoms, bonds = molecule.draw(text)
    joined = {frozenset((b.a, b.b)) for b in bonds}
    for i, a in enumerate(atoms):
        for j in range(i):
            apart = math.dist((a.x, a.y), (atoms[j].x, atoms[j].y))
            assert apart >= molecule.CLEAR, (text, i, j)
            if frozenset((i, j)) in joined and "cage" not in request.node.callspec.id:
                assert apart == pytest.approx(1.0, abs=0.02), (text, i, j)


def test_a_ring_is_a_regular_polygon_and_a_chain_turns_by_sixty_degrees():
    atoms, _ = molecule.draw(BENDS["ring of six"])
    cx, cy = sum(a.x for a in atoms) / 6, sum(a.y for a in atoms) / 6
    assert [math.dist((a.x, a.y), (cx, cy)) for a in atoms] == pytest.approx([1.0] * 6, abs=1e-3)
    atoms, bonds = molecule.draw("CCCC")
    ways = [math.atan2(atoms[b.b].y - atoms[b.a].y, atoms[b.b].x - atoms[b.a].x) for b in bonds]
    turns = [abs(math.degrees(math.remainder(b - a, 2 * math.pi))) for a, b in zip(ways, ways[1:])]
    assert turns == pytest.approx([60.0] * 2, abs=0.1), "an angle of 120 degrees at each atom"


def test_a_double_bond_an_aromatic_bond_and_a_charge_are_kept():
    _, bonds = molecule.draw("CC(=O)O")
    assert sorted(b.order for b in bonds) == [1.0, 1.0, 2.0]
    atoms, bonds = molecule.draw("c1ccccc1")
    assert {b.order for b in bonds} == {1.5} and {a.hydrogens for a in atoms} == {1}
    atoms, _ = molecule.draw("[NH4+]")
    assert [a.charge for a in atoms if a.element == "N"] == [1]


# ── which chemical it is ────────────────────────────────────────────────


def test_a_chemical_is_found_by_its_name_when_its_formula_and_mass_agree(toolkit):  # noqa: F811
    rid = kept(doc_with("AceticAcid"))
    got = ask(rid, "AceticAcid")
    found = chemicals.search_chemical(NAMED["AceticAcid"])
    assert (got.registryId, got.smiles, got.name) == (found.CASs, found.smiles, found.common_name)
    assert "the name Acetic Acid" in got.drawnFrom and "Angles and lengths are not to scale" in got.drawnFrom and found.CASs in got.drawnFrom


def test_a_name_that_means_another_chemical_is_refused_with_both_formulas(toolkit):  # noqa: F811
    found = chemicals.search_chemical("water")
    rid = kept(doc_with(extra=[{"id": "Water", "formula": "CH4", "molar_mass": found.MW}]))
    got = ask(rid, "Water")
    assert got.smiles is None and got.atoms == [] and got.properties == [] and got.size is None
    assert found.formula in got.drawnFrom and "CH4" in got.drawnFrom and "do not match" in got.drawnFrom


@pytest.mark.parametrize("raw, words", [
    ({"id": "Enzyme", "formula": "CH1.5O0.5", "molar_mass": 20.0}, "average composition"),
    ({"id": "A placeholder lump", "molar_mass": 20.0}, "Its structure is unknown"),
    ({"id": "A placeholder solid", "formula": "CaO", "molar_mass": 20.0}, "has no chemical called A placeholder solid with the file's formula CaO"),
])
def test_a_lump_stops_in_words(toolkit, raw, words):  # noqa: F811
    got = ask(kept(doc_with(extra=[raw])), raw["id"])
    assert got.atoms == [] and words in got.drawnFrom and got.missing and got.usedBy
    assert "mixture" not in got.drawnFrom, "the file says nothing of a mixture"


def test_a_name_in_the_registrys_place_is_given_as_no_cas_number(toolkit):  # noqa: F811
    rid = kept(doc_with("Ethanol", extra=[{"id": "Lump", "registry_id": "Lump", "molar_mass": 20.0}]))
    assert ask(rid, "Lump").registryId is None
    doc = doc_with("Ethanol")
    doc["chemicals"][0]["registry_id"] = "Ethanol"
    assert ask(kept(doc), "Ethanol").registryId == chemicals.search_chemical("ethanol").CASs


# ── its properties and its size ─────────────────────────────────────────


@pytest.mark.parametrize("what, tables, value, said", [
    ("boiling point", {}, None, ""),
    ("boiling point", {"CRC_ORG": 400.0}, 400.0, ""),
    ("boiling point", {"COMMON_CHEMISTRY": 400.0}, None, "has no stated pressure"),
    ("melting point", {"COMMON_CHEMISTRY": 400.0}, 400.0, ""),
    ("boiling point", {"CRC_ORG": 600.0, "COMMON_CHEMISTRY": 400.0, "YAWS": 400.0}, None, "The tables disagree, with values from 400 K to 600 K"),
    ("melting point", {"OPEN_NTBKM": 380.0, "CRC_ORG": 400.0, "WIKIDATA": 401.0}, 400.0, ""),
    ("boiling point", {"YAWS": 400.0, "JOBACK": 401.0}, None, ""),
])
def test_a_melting_or_boiling_point_waits_for_the_tables_to_agree(what, tables, value, said):
    got = constituent._point(what, tables)
    assert got.value == value and (said in got.why if said else not got.why)


def test_no_boiling_point_stands_on_a_table_of_estimates_or_on_one_value_with_no_pressure(toolkit):  # noqa: F811
    """Carbon dioxide has none at one atmosphere, and hydroxymethylfurfural's one listed value names no pressure."""
    found = {n: chemicals.search_chemical(q) for n, q in (("CO2", "carbon dioxide"), ("HMF", "5-hydroxymethylfurfural"))}
    rid = kept(doc_with(extra=[{"id": n, "formula": f.formula, "molar_mass": f.MW, "registry_id": f.CASs} for n, f in found.items()]))
    for name in found:
        got = ask(rid, name)
        assert got.atoms and "boilingPoint" not in {p.key for p in got.properties}, name
    assert any(m.startswith("Boiling point") for m in ask(rid, "HMF").missing)


def test_a_method_is_said_in_words(toolkit):  # noqa: F811
    rid = kept(doc_with(*NAMED))
    for name in NAMED:
        for p in ask(rid, name).properties:
            assert re.search(r"[a-z]+ [a-zA-Z]+", p.method), (name, p.key, p.method)
    assert constituent._how("A_METHOD_WITH_NO_WORDS").startswith("data package method")


def test_a_salts_size_is_a_formula_units(toolkit):  # noqa: F811
    found = chemicals.search_chemical("sodium chloride")
    got = ask(kept(doc_with(extra=[{"id": "Salt", "formula": found.formula, "molar_mass": found.MW, "registry_id": found.CASs}])), "Salt")
    assert got.size and "one formula unit" in got.size.words and "molecule" not in got.size.words
    assert got.volumePerMolecule.words.startswith("Volume per formula unit") and "has no separate molecules" in got.drawnFrom


def test_a_sugar_drawn_open_says_that_it_closes(toolkit):  # noqa: F811
    rid = kept(doc_with("Glucose", "Glycerol"))
    assert "open-chain form" in ask(rid, "Glucose").drawnFrom and "also forms a ring" in ask(rid, "Glucose").drawnFrom
    assert "open chain" not in ask(rid, "Glycerol").drawnFrom



def test_each_property_names_its_method_and_the_temperature_it_stands_at(toolkit):  # noqa: F811
    got = ask(kept(doc_with("Ethanol", "Water")), "Ethanol")
    held = {p.key: p for p in got.properties}
    assert {"density", "heatCapacity", "vapourPressure", "heatOfVaporisation", "boilingPoint"} <= set(held)
    assert all(p.method and p.unit and math.isfinite(p.value) and p.value > 0 for p in got.properties)
    assert held["density"].temperature == held["heatCapacity"].temperature == 310.0


def test_a_molecules_volume_is_the_molar_volume_over_avogadros_constant(toolkit):  # noqa: F811
    got = ask(kept(doc_with("Ethanol", "Water")), "Ethanol")
    density = next(p.value for p in got.properties if p.key == "density")
    molar = got.molarMass / 1000 / density
    assert got.volumePerMolecule.metres3 == pytest.approx(molar / constituent.AVOGADRO)
    assert got.size.metres == pytest.approx(got.volumePerMolecule.metres3 ** (1 / 3)) and "cube" in got.size.words


def test_a_chemical_with_no_measured_density_has_no_size_and_says_so(toolkit):  # noqa: F811
    got = ask(kept(doc_with("Xylose")), "Xylose")
    assert got.atoms and got.size is None and got.volumePerMolecule is None
    assert any(m.startswith("Molecule size") for m in got.missing)


def test_a_stream_with_no_temperature_is_read_at_the_tables_reference_and_says_so(toolkit):  # noqa: F811
    got = ask(kept(doc_with("Ethanol", temperature=None)), "Ethanol")
    assert next(p.temperature for p in got.properties if p.key == "density") == constituent.STANDARD_K
    assert any(str(constituent.STANDARD_K) in m and "mix" in m for m in got.missing)


def test_no_property_comes_from_critical_constants(toolkit):  # noqa: F811
    rid = kept(doc_with(*NAMED))
    estimates = ("YAMADA_GUNN", "RACKETT", "COSTALD", "LEE_KESLER", "BOILING_CRITICAL", "ROWLINSON", "JOBACK", "AMBROSE_WALTON", "PITZER")
    for name in NAMED:
        for p in ask(rid, name).properties:
            called = p.method.rpartition("(")[2].rstrip(")").upper()
            assert called != "EOS" and not any(e in called for e in estimates), (name, p.key, p.method)


def test_the_answer_says_how_the_run_used_it(toolkit):  # noqa: F811
    rid = kept(doc_with("Ethanol", "Water"))
    got = ask(rid, "Ethanol")
    assert "50 % of mix by mass" in got.usedBy and "50 kg/hr" in got.usedBy, "a share and a flow of the file's own numbers"
    assert "energy balance" in got.usedBy and "V1's property package" in got.usedBy and "a placeholder model" in got.usedBy
    assert "streams" in ask(rid, "Ethanol", None).usedBy


def test_a_class_of_the_simulators_is_said_in_words():
    assert sheet_trace.model_words("IdealMixture(include_excess_energies=False)") == "ideal mixing with no excess energies"
    assert sheet_trace.model_words("DortmundActivityCoefficients") == "activity coefficients by the Dortmund method"
    # one with no words of its own is spelled out, its settings with it
    assert sheet_trace.model_words("PlaceholderMixture(keep_all_terms=False)") == "Placeholder mixture (keep all terms: no)"
    for kept in ("a placeholder model", "NRTL", "Mixture(", ""):
        assert sheet_trace.model_words(kept) == kept, "another shape stays as the file writes it"


def test_without_the_packages_the_file_still_answers(toolkit, monkeypatch):  # noqa: F811
    monkeypatch.setattr(constituent, "_packages", lambda: None)
    constituent.match.cache_clear()
    try:
        got = ask(kept(doc_with("Ethanol")), "Ethanol")
        assert got.formula and got.molarMass and got.atoms == [] and "not installed" in got.drawnFrom
    finally:
        constituent.match.cache_clear()


def test_the_packages_are_read_without_coolprop_and_without_the_simulator():
    """Their tables have the fits, so the slow library stays out, and BioSTEAM and
    thermosteam with it."""
    code = ("import sys\nfrom openferment_core.engine import constituent as c\nc._load()\n"
            "print([m for m in ('CoolProp', 'biosteam', 'thermosteam', 'biorefineries') if m in sys.modules], c.pure('64-17-5', 46.0, 300.0).volume is not None)")
    said = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True, timeout=120, check=True).stdout
    assert said.strip().endswith("[] True")


# ── the route ───────────────────────────────────────────────────────────


def test_the_route_answers_one_constituent_and_refuses_in_words(toolkit, client):  # noqa: F811
    rid = kept(doc_with("Ethanol", "Water"))
    url = f"/api/flowsheets/{rid}/constituent"
    r = client.get(url, params={"component": "Water", "stream": "mix"})
    assert r.status_code == 200 and r.json() == ask(rid, "Water").model_dump(mode="json")
    assert client.get(url, params={"component": "Water", "stream": "stream:mix"}).json() == r.json(), "a stream is named by its key or its ref"
    assert client.get(url, params={"component": "Water"}).json()["streamRef"] is None
    for asked in ({"component": "Nothing"}, {"component": ""}, {"component": "Water", "stream": "nope"}, {"component": "Water", "stream": "stream:mix:massFlow"},
                  {"component": "\x00"}):
        r = client.get(url, params=asked)
        assert r.status_code == 422 and isinstance(r.json()["detail"], str), asked
    assert client.get("/api/flowsheets/sff-0000000000000000/constituent", params={"component": "Water"}).status_code == 404
    assert client.post("/api/projects", json={"id": "elsewhere", "name": "Elsewhere", "by": "Ada Moreno"}).status_code < 300
    assert client.get(url, params={"component": "Water"}, headers={"X-OpenFerment-Project": "elsewhere"}).status_code == 404


def test_every_chemical_of_a_file_has_an_answer(toolkit):  # noqa: F811
    rid = kept(doc_with(*NAMED, extra=[{"id": "Enzyme", "formula": "CH1.5O0.5", "molar_mass": 20.0}]))
    held = sheet.read(rid, project_id=PROJECT)[0]
    for c in held.sheet.components:
        got = constituent.constituent(held, c.id, held.streams["mix"])
        assert got.id == c.id and got.drawnFrom and got.usedBy and bool(got.atoms) == constituent.structured(held, c.id)


@pytest.mark.parametrize("molar_mass,largest", [(10.0, "by_moles: 20 kmol/hr"), (None, None)])
def test_the_largest_flow_compares_mass_and_moles_through_the_molar_mass(toolkit, molar_mass, largest):  # noqa: F811
    doc = plant()
    doc["quantity_units_global"]["molar_flow"] = {"aliases": ["total_molar_flow"], "quantity_units": "kmol/hr"}
    doc["chemicals"] = [{"id": "Third", **({"molar_mass": {"value": molar_mass, "units": "g/mol"}} if molar_mass else {})}]
    doc["streams"] += [
        {"id": "by_mass", "source_unit_id": "None", "sink_unit_id": "B1", "stream_properties": {
            "total_mass_flow": 80.0, "phases": {"l": {"composition": [{"component_name": "Third", "mass_fraction": 1.0}]}}}},
        {"id": "by_moles", "source_unit_id": "B1", "sink_unit_id": "None", "stream_properties": {
            "total_molar_flow": 20.0, "phases": {"l": {"composition": [{"component_name": "Third", "mol_fraction": 1.0}]}}}}]
    words = constituent.used_by(sheet.read(kept(doc), project_id=PROJECT)[0], "Third", None)
    assert "in 2 of the file's" in words
    assert largest in words if largest else "largest flow" not in words
