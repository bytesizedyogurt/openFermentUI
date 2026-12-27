"""No seeded science ships (alpha 2.0, acceptance A4; ADR-010).

The TypeScript seed, its projections and the program machinery were deleted
in stage 1. This holds the deletion: the modules are absent, no file under
src/data/ exports records, papers, products, strains, scenarios, protocols,
runbooks or lessons, no projection of the seed waits on disk for the service
to read, the shipped corpus is empty, and no seed record id is written into
the app or the service. One directory of five reference sites ships by the
owner's word (ADR-021), and the last tests hold it apart from all of this.
Public map data on land and trade stands beside it (ADR-023), and so do the
public tables and quoted statements of each plant's industry (ADR-024).
"""
from __future__ import annotations

import json
import re
import tomllib
from fnmatch import fnmatch
from pathlib import Path

import pytest
from pydantic import ValidationError

from openferment_core import module_stores
from openferment_core.guild import projection as shipped_guild_projection
from openferment_core.models import EngineInput, Override, ScenarioValue, SiteReference

ROOT = Path(__file__).resolve().parent.parent.parent
SRC = ROOT / "src"
PACKAGE = ROOT / "core" / "openferment_core"

DELETED = [
    # The TypeScript seed and the program machinery (5.1, 5.2).
    "src/data/corpus",
    "src/data/papers.ts",
    "src/data/records.ts",
    "src/data/strains.ts",
    "src/data/products.ts",
    "src/data/runbooks.ts",
    "src/data/protocols.ts",
    "src/data/scenarios.ts",
    "src/data/learn.ts",
    "src/data/flows.ts",
    "src/data/livePrompts.ts",
    "src/data/reference.ts",
    "src/data/figureSamples.json",
    "src/data/programs.ts",
    "src/data/skills.ts",
    "src/data/clearanceFindings.ts",
    "src/engine/grids.ts",
    "src/engine/clearance.ts",
    "src/lib/programShows.ts",
    "scripts/export-corpus.ts",
    "core/openferment_core/programs.py",
    "core/openferment_core/threadp.py",
    "core/openferment_core/identifiers.py",
    "core/openferment_core/evalo.py",
    "core/openferment_core/flowsheets/pha_sugar_v0.py",
    # The demo infrastructure and the bespoke retrieval (5.3, 5.4).
    "core/openferment_core/demo.py",
    "core/openferment_core/passages.py",
    "core/openferment_core/retrieve.py",
    "core/openferment_core/embed.py",
    "core/openferment_core/rerank.py",
    "core/openferment_core/expand.py",
    "core/openferment_core/rageval.py",
    "core/openferment_core/anchor_report.py",
    "core/openferment_core/corpus.py",
    "core/tests/fixtures/demo",
    "core/tests/fixtures/overlay-smoke.json",
    # Dominion (5.6).
    "src/screens/Dominion.tsx",
    "src/screens/Molecules.tsx",
    "src/screens/MoleculeDetail.tsx",
    "src/components/Clearance.tsx",
]

# What alpha 1.0 projected the seed into for the service to read. A checkout
# that ran alpha 1.0 still holds them (gitignored), so the service must read
# none of them, or a stale copy would feed it the deleted seed without a word.
PROJECTIONS = ["corpus.json", "modules.json", "skills.json"]

SEEDED_TYPES = ("ExtractionRecord", "Paper", "Product", "Strain", "Scenario", "Protocol", "Runbook", "Lesson",
                "LearnModule")
SEEDED_NAMES = re.compile(r"^(RECORDS|PAPERS|PRODUCTS|STRAINS|SCENARIOS|PROTOCOLS|RUNBOOKS|LESSONS|MODULES|LEARN)"
                          r"(_|$)")
EXPORT = re.compile(r"^export\s+const\s+(\w+)\s*(?::\s*([\w<>\[\], ]+?))?\s*=", re.MULTILINE)
SEED_RECORD_ID = re.compile(r"\br-[A-S]\d{1,2}-\d+\b")


@pytest.mark.parametrize("path", DELETED)
def test_a_deleted_module_is_absent(path):
    assert not (ROOT / path).exists(), f"{path} was deleted with the seed (ADR-010)"


@pytest.mark.parametrize("name", PROJECTIONS)
def test_the_service_reads_no_projection_of_the_seed(name):
    naming = [str(p.relative_to(ROOT)) for p in sorted(PACKAGE.rglob("*.py"))
              if "__pycache__" not in p.parts and name in p.read_text(encoding="utf-8")]
    assert naming == [], f"{name} is a projection of the deleted seed, and these name it: {naming}"


def test_no_file_under_src_data_exports_seeded_content():
    found = []
    for path in sorted((SRC / "data").rglob("*.ts")):
        for m in EXPORT.finditer(path.read_text(encoding="utf-8")):
            name, annotation = m.group(1), (m.group(2) or "")
            typed = any(re.search(rf"\b{t}\b\s*\[\]", annotation) for t in SEEDED_TYPES)
            if SEEDED_NAMES.match(name) or typed:
                found.append(f"{path.relative_to(ROOT)}: {name}")
    assert found == [], found


def test_the_shipped_stores_are_empty():
    projection = module_stores._projection()
    assert all(not rows for module in projection.values() for rows in module.values())


def test_guild_ships_no_skill():
    shipped = shipped_guild_projection()
    assert not any(shipped.values()), shipped


def test_no_seed_record_id_is_written_into_the_app_or_the_service():
    found = []
    for base, suffixes in ((SRC, {".ts", ".tsx"}), (PACKAGE, {".py", ".json", ".yaml"})):
        for path in sorted(base.rglob("*")):
            if path.suffix not in suffixes or "__pycache__" in path.parts or not path.is_file():
                continue
            for m in SEED_RECORD_ID.finditer(path.read_text(encoding="utf-8")):
                found.append(f"{path.relative_to(ROOT)}: {m.group(0)}")
    assert found == [], found


# ── the one directory of content that ships (ADR-021) ──────────────────
#
# The owner authorized it on 26 December 2026 for four sites, and a fifth on 27 December 2026. These tests hold it to one file
# of the client's, read by the map, named by nothing else and out of every run's reach.

ATLAS = SRC / "atlas"
SITES_FILE = ATLAS / "sites" / "sites.json"
SITE_IDS = ["costa-pinto", "jewell", "limeira", "panipat", "sarina"]
#: The map's own lines: towns and rivers a public-domain atlas names, with no word of any plant (src/atlas/base/index.ts).
MAP_LINES = ATLAS / "base"
#: Public map data on growing land and one country's trade, on the owner's word of 27 December 2026 (ADR-023).
LAND = ATLAS / "land"
#: Public statistics and quoted statements on each plant's industry, on the owner's word of 27 December 2026 (ADR-024).
CHAIN = ATLAS / "chain"
CHAIN_FOLDERS = ("areas", "sites", "tables")
#: What the service keeps of a study's reference: two words it looks up nowhere (models.SiteReference).
REFERENCE_FIELDS = {"site", "edition"}


def _directory() -> dict:
    return json.loads(SITES_FILE.read_text(encoding="utf-8"))


def _code(*suffixes: str) -> list[Path]:
    """The files the application runs on: the client's, the page and the service's, the map's lines and the directory left out."""
    files = [ROOT / "index.html"]
    for base in (SRC, PACKAGE, ROOT / "public"):
        files += [p for p in sorted(base.rglob("*")) if p.is_file() and p.suffix in suffixes]
    return [p for p in files if "__pycache__" not in p.parts and p != SITES_FILE
            and not (p.suffix == ".json" and (p.parent in (MAP_LINES, LAND) or p.is_relative_to(CHAIN)))]


CODE = (".ts", ".tsx", ".css", ".html", ".py", ".json", ".yaml", ".toml", ".svg", ".md")


def _names() -> list[str]:
    """Each site's id, its name, its other names, and the words of its name that are its own."""
    common = {"bioprocessing", "bioethanol"}
    found: set[str] = set()
    for site in _directory()["sites"]:
        found |= {site["id"], site["id"].replace("-", " "), site["name"], *site["aliases"]}
        found |= {w for w in re.findall(r"\w{4,}", site["name"]) if w.lower() not in common}
    return sorted(found)


def _spelled(value: float) -> str:
    """A coordinate as code could write it: its degrees and the first two decimals, whatever follows."""
    whole, _, rest = str(abs(value)).partition(".")
    return rf"(?<![\d.]){whole}\.{rest[:2]}"


def test_the_directory_is_one_file_with_the_five_sites_the_owner_allowed():
    directory = _directory()
    assert sorted(directory) == ["edition", "sites"]
    assert sorted(site["id"] for site in directory["sites"]) == SITE_IDS
    beside = [str(p.relative_to(ROOT)) for p in sorted(ATLAS.rglob("*.json")) if p != SITES_FILE and p.parent not in (MAP_LINES, LAND) and not p.is_relative_to(CHAIN)]
    assert beside == [], f"content beside the directory: {beside}"


def test_no_other_file_names_a_site():
    naming = re.compile("|".join(rf"(?<!\w){re.escape(n)}(?!\w)" for n in _names()), re.IGNORECASE)
    found = [f"{p.relative_to(ROOT)}: {m.group(0)}" for p in _code(*CODE)
             for m in naming.finditer(p.read_text(encoding="utf-8"))]
    assert found == [], found


def test_no_other_file_writes_a_site_s_coordinate():
    points = [p for s in _directory()["sites"] for p in (s["position"], *s["position"].get("others", []))]
    # The two stand near each other, in either order: a coastline's long lists hold any two numbers somewhere.
    pairs = [(_spelled(p["latitude"]), _spelled(p["longitude"])) for p in points]
    naming = re.compile("|".join(rf"{a}[\s\S]{{0,60}}{b}|{b}[\s\S]{{0,60}}{a}" for a, b in pairs))
    found = [str(p.relative_to(ROOT)) for p in _code(*CODE) if naming.search(p.read_text(encoding="utf-8"))]
    assert found == [], found


def test_the_directory_is_read_by_the_client_s_one_door_and_never_written():
    reading = [str(p.relative_to(ROOT)) for p in _code(*CODE) if "sites.json" in p.read_text(encoding="utf-8")]
    assert reading == ["src/atlas/sites/index.ts"], reading
    door = (ATLAS / "sites" / "index.ts").read_text(encoding="utf-8")
    assert not re.search(r"\bfetch\(|/api/|localStorage|indexedDB|\.push\(json|DIRECTORY\.\w+\s*=[^=]", door)


def test_each_file_of_land_and_trade_arrives_with_its_paper():
    files = sorted(LAND.iterdir())
    data = [p for p in files if p.suffix == ".json"]
    assert [p.name for p in files if p not in data] == ["index.ts"]
    assert len(data) == 10
    ledger = (ROOT / "core" / "licences.toml").read_text(encoding="utf-8")
    for path in data:
        about = json.loads(path.read_text(encoding="utf-8"))["about"]
        for key in ("source", "year", "url", "licence", "credit", "changes", "read", "sha256"):
            assert str(about.get(key, "")).strip(), f"{path.name}: its about lacks {key}"
        assert re.fullmatch(r"[0-9a-f]{32,64}", about["sha256"]), path.name
    assert "[maps.cropgrids]" in ledger and "[maps.eia]" in ledger


def test_land_and_trade_name_no_site():
    naming = re.compile("|".join(rf"(?<!\w){re.escape(n)}(?!\w)" for n in _names()), re.IGNORECASE)
    found = [p.name for p in sorted(LAND.glob("*")) if naming.search(p.read_text(encoding="utf-8"))]
    assert found == [], found


def test_land_and_trade_are_read_by_the_map_s_one_door():
    names = re.compile("|".join(rf"atlas/land/{re.escape(p.name)}|['\"]\./{re.escape(p.name)}" for p in sorted(LAND.glob("*.json"))))
    reading = [str(p.relative_to(ROOT)) for p in _code(*CODE)
               if names.search(p.read_text(encoding="utf-8")) and p.parent != MAP_LINES]
    assert reading == ["src/atlas/land/index.ts"], reading
    door = re.compile(r"""from\s+['"][./@\w-]*/land['"]""")
    outside = [str(p.relative_to(ROOT)) for p in _code(".ts", ".tsx")
               if door.search(p.read_text(encoding="utf-8")) and not p.is_relative_to(ATLAS)]
    assert outside == [], f"the land is read outside the map: {outside}"


def test_the_chain_holds_tables_with_their_papers_and_statements_with_their_words():
    data = [p for p in sorted(CHAIN.rglob("*.json")) if p.parent != CHAIN]
    assert {p.parent.name for p in data} <= set(CHAIN_FOLDERS)
    assert {p.name for p in CHAIN.glob("*.json")} == {"goods.json", "trades.json"}
    ledger = tomllib.loads((ROOT / "core" / "licences.toml").read_text(encoding="utf-8"))["maps"]
    listed = [one.strip().removeprefix("src/atlas/chain/") for entry in ledger.values() for one in entry["path"].split(",")]
    for path in data:
        body = json.loads(path.read_text(encoding="utf-8"))
        if path.parent.name == "sites":
            assert body["site"] == path.stem and path.stem in SITE_IDS
            assert body["statements"] and all(str(s.get(k, "")).strip() for s in body["statements"] for k in ("quote", "source", "locator"))
            continue
        for key in ("title", "publisher", "url", "edition", "readOn", "terms", "credit", "sha256", "changes"):
            assert str(body["paper"].get(key, "")).strip(), f"{path.name}: its paper lacks {key}"
        assert re.fullmatch(r"[0-9a-f]{64}", body["paper"]["sha256"]), path.name
        terms = body["paper"]["terms"]
        assert re.match(r"Public domain|CC0|CC BY (?:3\.0|4\.0)|Etalab 2\.0|Licence Ouverte 2\.0", terms), f"{path.name}: {terms}"
        assert not re.search(r"share.?alike|BY-SA|NoDeriv|-ND|NonCommercial|-NC", terms, re.IGNORECASE), f"{path.name}: {terms}"
        assert any(fnmatch(f"{path.parent.name}/{path.name}", one) for one in listed), f"{path.name} is absent from core/licences.toml"


def test_the_chain_is_read_by_the_map_s_one_door():
    door = re.compile(r"""['"]\./(?:sites|tables|areas)/\*\.json['"]|['"]\./(?:goods|trades)\.json['"]|atlas/chain/""")
    reading = [str(p.relative_to(ROOT)) for p in _code(*CODE) if door.search(p.read_text(encoding="utf-8"))]
    assert reading == ["src/atlas/chain/index.ts"], reading
    entering = re.compile(r"""from\s+['"][./@\w-]*/chain(?:/\w+)?['"]""")
    outside = [str(p.relative_to(ROOT)) for p in _code(".ts", ".tsx")
               if entering.search(p.read_text(encoding="utf-8")) and not p.is_relative_to(ATLAS)]
    assert outside == [], f"the chain is read outside the map: {outside}"
    written = (CHAIN / "index.ts").read_text(encoding="utf-8")
    assert not re.search(r"\bfetch\(|/api/|localStorage|indexedDB", written)


def test_no_figure_of_the_chain_has_the_shape_of_an_input_or_a_result():
    for path in sorted(CHAIN.rglob("*.json")):
        body = json.loads(path.read_text(encoding="utf-8"))
        assert not _keys(body) & {"origin", "provenance", "ref", "low", "high", "basis"}, path.name


def test_the_service_knows_no_directory():
    naming = re.compile(r"src/atlas|atlas[/.](?:sites|land|chain)|sites\.json|cropgrids", re.IGNORECASE)
    found = [str(p.relative_to(ROOT)) for p in sorted((ROOT / "core").rglob("*.py"))
             if not {"__pycache__", ".venv", "tests"} & set(p.parts) and naming.search(p.read_text(encoding="utf-8"))]
    assert found == [], found


def test_a_study_s_reference_carries_two_words_and_no_value():
    assert set(SiteReference.model_fields) == REFERENCE_FIELDS
    kept = SiteReference.model_validate({"site": "a", "edition": "b", "capacity": 1})
    assert set(kept.model_dump()) == REFERENCE_FIELDS, "a figure sent beside the two words is kept nowhere"


def _keys(value) -> set[str]:
    if isinstance(value, dict):
        return set(value) | {k for v in value.values() for k in _keys(v)}
    return {k for v in value for k in _keys(v)} if isinstance(value, list) else set()


def test_no_figure_of_the_directory_has_the_shape_of_an_input_or_a_result():
    """An engine's input, a scenario's value and a result each carry a typed quantity with its origin (ADR-006). The
    directory's figures carry none, and each door refuses one as it stands."""
    assert not _keys(_directory()) & {"origin", "provenance", "ref", "low", "high", "basis"}
    quantities = [q for s in _directory()["sites"] for f in s["facts"] if (q := f.get("quantity"))]
    assert quantities
    for q in quantities:
        for model, sent in ((EngineInput, {"name": "x", "quantity": q}), (ScenarioValue, {"key": "x", "quantity": q}), (Override, q)):
            with pytest.raises(ValidationError):
                model.model_validate(sent)


def test_a_side_of_a_difference_is_named_or_said_in_words_and_carries_no_quantity():
    """A figure that stands in a difference alone enters no comparison, so it has no field of its own there."""
    sides = [(s, side) for s in _directory()["sites"] for d in s["differ"] for side in d["sides"]]
    assert sides
    for site, side in sides:
        if "source" in side:
            assert set(side) == {"source", "says", "locator", "quote"}
            assert side["source"] in {x["id"] for x in site["sources"] if x["readOn"]}
        else:
            [(kind, name)] = side.items()
            held = {"fact": {f["key"] for f in site["facts"]}, "point": {o["source"] for o in site["position"]["others"]}}
            assert name in held[kind]


def test_only_the_study_s_own_making_reads_a_site_outside_the_map():
    """Beside the map, the client's readers of the directory are the ones that make and name a study's place."""
    door = re.compile(r"""from\s+['"](?:@/|\.\./|\./)+atlas/sites(?:/\w+)?['"]""")
    outside = sorted(str(p.relative_to(SRC)) for p in _code(".ts", ".tsx")
                     if ATLAS not in p.parents and SRC in p.parents and door.search(p.read_text(encoding="utf-8")))
    assert outside == ["lib/startStudy.ts", "lib/studyPlaces.ts"], outside
