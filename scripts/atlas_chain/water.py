"""Water: how much of what each river basin renews is drawn, month by month, round each plant, and what industry draws from
the wells and rivers of the counties round Jewell."""

from __future__ import annotations

import csv
import json
import subprocess
import zipfile
from pathlib import Path

import numpy
import pyogrio
import shapely

from .common import CHAIN, US_GOV, Cache, areas, km, paper, table

MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
#: Each plant's place comes from the directory, and its region is a window round it, in degrees.
REGIONS = {"jewell": "us", "sarina": "au", "panipat": "in", "costa-pinto": "br"}
WIDE, TALL = 3.0, 2.2


def places() -> dict[str, tuple[float, float]]:
    sites = json.loads((CHAIN.parent / "sites" / "sites.json").read_text(encoding="utf-8"))["sites"]
    return {s["id"]: (s["position"]["longitude"], s["position"]["latitude"]) for s in sites}


def basins(cache: Cache) -> None:
    source = cache.get("world/aqueduct.zip", "https://files.wri.org/aqueduct/aqueduct-4-0-water-risk-data.zip")
    folder = cache.folder / "world" / "aqueduct"
    if not folder.exists():
        with zipfile.ZipFile(source) as z:
            z.extractall(folder, [n for n in z.namelist() if ".gdb/" in n])
    gdb = next(folder.glob("*/GDB/*.gdb"))
    for site, (x, y) in places().items():
        meta, _, shapes, cells = pyogrio.raw.read(gdb, layer="baseline_monthly", bbox=(x - WIDE, y - TALL, x + WIDE, y + TALL))
        of = {name: cells[i] for i, name in enumerate(meta["fields"])}
        outlines = shapely.make_valid(shapely.from_wkb(shapes))
        rows, drawn = [], []
        for i in numpy.argsort(of["pfaf_id"]):
            pfaf = f"{int(of['pfaf_id'][i])}"
            months = [float(of[f"bws_{m:02d}_raw"][i]) for m in range(1, 13)]
            # The publisher writes 9999 for a basin that is arid and draws little.
            values = [None if not numpy.isfinite(v) or v < 0 or v >= 9999 else round(v * 100, 1) for v in months]
            g = outlines[i]
            c = max(getattr(g, "geoms", [g]), key=lambda p: p.area).representative_point()
            rows.append({"id": pfaf, "name": f"Basin {pfaf}", "at": [c.x, c.y], "values": values})
            drawn.append((pfaf, f"Basin {pfaf}", g))
        home = [p for p, _, g in drawn if g.contains(shapely.Point(x, y))]
        print(f"  {site}: {len(rows)} basins, its own {home}")
        who = paper(
            "Aqueduct 4.0, current and future global maps data", "World Resources Institute", "https://www.wri.org/data/aqueduct-global-maps-40-data",
            "Version 4.0, data of 5 July 2023", "2023-08-16", "CC BY 4.0", "WRI, Aqueduct 4.0", [source],
            f"The basins that touch a window of {2 * WIDE:g} by {2 * TALL:g} degrees round the plant. Baseline water stress by month, times 100, to a tenth. Outlines cut to about a kilometre and a half.",
        )
        region = REGIONS[site]
        table(
            f"water-{region}", who, "Water drawn in a month, against what that month renews", "river basin", "a usual year, 1979 to 2019",
            [{"key": f"m{i:02d}", "says": f"of the water renewed in {m} is drawn", "unit": "%"} for i, m in enumerate(MONTHS, 1)], rows, measured="the middle of the basin", blank="arid, and little drawn",
            note="A model’s estimate for a whole basin, by the World Resources Institute with Utrecht University. It counts farms, towns and industry together. Above 100 % the basin draws on what fell earlier or elsewhere: from a reservoir, a canal or the ground.",
        )
        areas(f"water-{region}", who, drawn, 0.01, 0.015, 0.01)


def industry(cache: Cache) -> None:
    release = "https://doi.org/10.5066/P14WTLVD"
    all_, wells = cache.get("us/industrial-tot.csv", release), cache.get("us/industrial-gw.csv", release)
    ground = {r["fips"].zfill(5): float(r["Annual_GW"]) for r in csv.DictReader(wells.open(encoding="utf-8-sig"))}
    near = json.loads((CHAIN / "areas" / "us-corn.json").read_text(encoding="utf-8"))["areas"]
    at = {a["id"]: a for a in near}
    x, y = places()["jewell"]
    rows = []
    for r in csv.DictReader(all_.open(encoding="utf-8-sig")):
        fips = r["fips"].zfill(5)
        if fips in at and km((x, y), tuple(at[fips]["at"])) <= 90:
            whole = float(r["Annual"])
            rows.append({"id": fips, "name": at[fips]["name"], "at": at[fips]["at"], "values": [*(round(float(r[m[:3]]), 3) for m in MONTHS), round(whole, 3), round(ground[fips], 3)]})
    table(
        "us-industrial-water",
        paper("Industrial water use for 2020 by county, HUC12, month, and year for the conterminous United States", "U.S. Geological Survey", release, "Data release, 22 April 2026", "2026-04-22", "CC0 1.0", "USGS", [all_, wells], "The counties whose middles stand within 90 km of the plant. Million gallons a day, to a thousandth. The last two columns are the year’s mean and the part of it from wells."),
        "Water that factories draw for themselves", "county", "2020",
        [*({"key": f"m{i:02d}", "says": f"drawn by industry in {m}", "unit": "million gallons a day"} for i, m in enumerate(MONTHS, 1)), {"key": "year", "says": "drawn by industry over the year", "unit": "million gallons a day"}, {"key": "wells", "says": "of it from wells", "unit": "million gallons a day"}],
        rows, measured="the middle of the county",
        note="An estimate by a model of the Geological Survey, for what factories draw themselves. Water they buy from a town is left out.",
    )


def watershed(cache: Cache) -> None:
    x, y = places()["jewell"]
    at = cache.folder / "us" / "watershed.json"
    if not at.exists():
        ask = {"geometry": f"{x},{y}", "geometryType": "esriGeometryPoint", "inSR": "4326", "outSR": "4326", "outFields": "name,huc8,states,areasqkm", "f": "geojson"}
        subprocess.run(["curl", "-sSfL", "-G", "-o", str(at), "https://hydro.nationalmap.gov/arcgis/rest/services/wbd/MapServer/4/query", *(w for k, v in ask.items() for w in ("--data-urlencode", f"{k}={v}"))], check=True)
    found = json.loads(at.read_text())["features"][0]
    p = {k.lower(): v for k, v in found["properties"].items()}
    outline = shapely.geometry.shape(found["geometry"])
    c = outline.representative_point()
    who = paper("Watershed Boundary Dataset", "U.S. Geological Survey", "https://www.usgs.gov/national-hydrography/watershed-boundary-dataset", "Read as served", None, US_GOV, "USGS, Watershed Boundary Dataset", [at], "The one subbasin the plant stands in.")
    table("us-watershed", who, "The subbasin the plant stands in", "subbasin", "read 2026", [{"key": "km2", "says": "of land drain into it", "unit": "km²"}], [{"id": p["huc8"], "name": p["name"], "at": [c.x, c.y], "values": [round(p["areasqkm"])]}], measured="the middle of the subbasin")


PARTS = (basins, industry, watershed)
