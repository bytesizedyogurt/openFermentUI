"""Sarina: Queensland's sugar mills and the cane railways that feed them, and where ethanol meets petrol in Australia."""

from __future__ import annotations

import csv
import json
import re
import subprocess
from pathlib import Path

import shapely
from shapely.geometry import shape

from .common import US_GOV, Cache, areas, number, pack, paper, slug, table

QLD = "https://spatial-gis.information.qld.gov.au/arcgis/rest/services/"
BY4 = "CC BY 4.0"
STATE = "© State of Queensland"
#: From Townsville to south of Sarina: the four districts whose molasses can reach the distillery.
BOX = (146.0, -21.85, 149.6, -18.4)
PLANT = (149.21547, -21.42979)


def ask(cache: Cache, name: str, layer: str, **query: str) -> Path:
    """The answer of the state's map service, in pages of 2,000, saved as one file."""
    at = cache.folder / name
    if not at.exists():
        at.parent.mkdir(parents=True, exist_ok=True)
        found: list = []
        while True:
            asked = {"where": "1=1", "outFields": "*", "outSR": "4326", "f": "geojson", "resultOffset": str(len(found)), **query}
            words = [w for k, v in asked.items() for w in ("--data-urlencode", f"{k}={v}")]
            got = subprocess.run(["curl", "-sSfL", "--retry", "2", "-G", f"{QLD}{layer}/query", *words], check=True, capture_output=True).stdout
            page = json.loads(got)["features"]
            found += page
            if len(page) < 2000:
                break
        at.write_text(json.dumps({"type": "FeatureCollection", "features": found}), encoding="utf-8")
    return at


def mills(cache: Cache) -> None:
    source = ask(cache, "au/mills.geojson", "Farming/Agriculture/MapServer/2")
    rows = []
    for f in json.loads(source.read_text())["features"]:
        p, (x, y) = f["properties"], f["geometry"]["coordinates"][:2]
        name = re.sub(r" (Central |Sugar )?Mill$", "", p["name"])
        rows.append({"id": slug(name), "name": name, "of": p["company"], "at": [x, y], "in": p["lga"], "values": [1]})
    rows.sort(key=lambda r: -r["at"][1])
    table(
        "au-sugar-mills",
        paper("Sugar mills, Queensland", "Queensland Department of Primary Industries", "https://www.data.qld.gov.au/dataset/sugar-mills-queensland", "Published 17 May 2013", "2013-05-17", BY4, f"{STATE}, Department of Primary Industries", [source], "Name, company, council area and point, as listed; points rounded to 0.001 degrees."),
        "Raw sugar mills in Queensland", "sugar mill", "2013", [{"key": "mill", "says": "sugar mills", "unit": "sugar mills"}], rows, measured="the mill", good="molasses",
        note="The list is from 2013 and says nothing of a mill’s size. Some of these mills have changed hands or closed since.",
    )


def railways(cache: Cache) -> None:
    source = ask(cache, "au/cane-rail.geojson", "Transportation/OtherTransport/MapServer/156", where="function='Sugar Cane Railway'", geometry=",".join(str(v) for v in BOX), geometryType="esriGeometryEnvelope", inSR="4326", outFields="function,railway_owner")
    lines = [shape(f["geometry"]) for f in json.loads(source.read_text())["features"] if f["geometry"]]
    # The stretches are surveyed one by one and their ends miss each other by metres. On a grid of 200 m they meet.
    step = 0.002
    grid = shapely.set_precision(shapely.union_all(lines), step)
    parts = [g.simplify(step) for g in shapely.get_parts(shapely.line_merge(grid))]
    # A siding or a spur shorter than a kilometre that leads nowhere further is left out.
    met: dict = {}
    for g in parts:
        for end in (g.coords[0], g.coords[-1]):
            met[end] = met.get(end, 0) + 1
    long = [g for g in parts if g.length > 0.01 or (met[g.coords[0]] > 1 and met[g.coords[-1]] > 1)]
    print(f"  {len(lines)} stretches, {len(parts)} joined, {len(long)} kept, {sum(g.length for g in long) / sum(g.length for g in parts):.0%} of the length")
    areas(
        "au-cane-rail",
        paper("Railways, Queensland: sugar cane railway", "Queensland Department of Natural Resources and Mines, Manufacturing, and Regional and Rural Development", "https://www.data.qld.gov.au/dataset/railways-queensland", "Read as served", None, BY4, STATE, [source], "Lines marked Sugar Cane Railway between Townsville and Sarina, joined on a grid of about 200 m, dead ends shorter than about a kilometre left out."),
        [], step, lines=[{"id": "cane-rail", "name": "Cane railway", "packed": [pack(list(g.coords), step) for g in long]}],
    )


def blends(cache: Cache) -> None:
    source = cache.get("au/eth.csv", "https://www.data.qld.gov.au/dataset/fuel-seller-reporting-statistics-queensland")
    rows = []
    first = {"Jan": 1, "Apr": 2, "Jul": 3, "July": 3, "Oct": 4}
    for r in csv.reader(source.read_text(encoding="utf-8-sig").splitlines()):
        if (m := re.fullmatch(r"(\w+) to (\w+) (\d{4})", r[0].strip())):
            rows.append({"id": f"{m[3]}-q{first[m[1]]}", "name": f"{m[1][:3]} to {m[2][:3]} {m[3]}", "values": [number(r[1]), number(r[2]), number(r[3].rstrip("%")), number(round(float(r[1]) * float(r[3].rstrip("%")) / 100, 2))]})
    table(
        "au-queensland-blends",
        paper("Fuel seller reporting statistics, Queensland", "Queensland Treasury", "https://www.data.qld.gov.au/dataset/fuel-seller-reporting-statistics-queensland", "To April to June 2026, updated 30 September 2026", "2026-09-30", BY4, f"{STATE}, Queensland Treasury", [source], "Every quarter as reported, and a last column worked out from two of them: the ethanol, as its share of the regular petrol and blends sold. The file holds no row for April to December 2016."),
        "Petrol sold in Queensland with ethanol in it", "quarter", f"{rows[0]['name']} to {rows[-1]['name']}",
        [{"key": "regular", "says": "regular petrol and its blends sold", "unit": "million litres"}, {"key": "blends", "says": "petrol sold with ethanol in it, E10 and E85", "unit": "million litres"}, {"key": "share", "says": "of regular petrol and its blends that is ethanol", "unit": "%"}, {"key": "ethanol", "says": "ethanol in it, worked out from the share", "unit": "million litres"}],
        rows, good="ethanol", note="A litre of E10 holds at most a tenth of a litre of ethanol, so the ethanol itself is about a tenth of these volumes.",
    )


#: Where a state's figure stands: a point inside it, chosen for the drawing.
AT = {"New South Wales": (147.0, -32.4), "Queensland": (144.6, -23.2), "Victoria": (144.2, -36.9), "South Australia": (135.6, -30.2), "Western Australia": (121.8, -26.2), "Tasmania": (146.6, -42.0), "Northern Territory": (133.6, -20.2)}


def usda(cache: Cache) -> None:
    source = cache.get("au/gain.pdf", "https://apps.fas.usda.gov/newgainapi/api/Report/DownloadReportByFileName?fileName=Biofuels+Annual_Canberra_Australia_AS2022-0029.pdf")
    text = subprocess.run(["pdftotext", "-layout", str(source), "-"], check=True, capture_output=True, text=True).stdout
    lines = text.splitlines()
    who = lambda what: paper(f"Biofuels Annual, Australia (AS2022-0029), {what}", "USDA Foreign Agricultural Service", "https://apps.fas.usda.gov/newgainapi/api/Report/DownloadReportByFileName?fileName=Biofuels+Annual_Canberra_Australia_AS2022-0029.pdf", "15 December 2022", "2022-12-15", US_GOV, "USDA Foreign Agricultural Service", [source], "The rows named here, as printed.")
    rows = []
    for state, at in AT.items():
        cells = next(re.sub(rf"^\s*{state}\s+", "", ln).split() for ln in lines if re.match(rf"\s*{state}\s+[\d,.]+\s+[\d,.]+", ln))
        rows.append({"id": slug(state), "name": state, "at": list(at), "values": [number(cells[3]), number(cells[4])]})
    table(
        "au-petrol-states", who("table 3"), "Petrol sold with ethanol in it, by state", "state", "2021",
        [{"key": "blend", "says": "petrol sold with ethanol in it", "unit": "million litres"}, {"key": "all", "says": "petrol of every kind sold", "unit": "million litres"}], rows, good="ethanol",
        note="USDA took the figures from the Australian Petroleum Statistics. A blend holds a tenth of ethanol or less, so these are litres of petrol.",
    )
    head = next(i for i, ln in enumerate(lines) if "Calendar Year" in ln and "2013" in ln)
    years = re.findall(r"\d{4}f?", lines[head])
    def row(name: str) -> list:
        return next(re.split(r"\s{2,}", ln.strip())[1:] for ln in lines[head:] if ln.strip().startswith(name))
    made = row("Fuel Production")
    assert len(made) == len(years) == 10
    table(
        "au-fuel-ethanol", who("table 4"), "Fuel ethanol made in Australia", "year", "2013 to 2021",
        [{"key": "made", "says": "fuel ethanol made", "unit": "million litres"}], [{"id": y, "name": y, "values": [number(v)]} for y, v in zip(years, made) if not y.endswith("f")], good="ethanol",
    )


PARTS = (mills, railways, blends, usda)
