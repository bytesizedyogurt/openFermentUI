# /// script
# requires-python = ">=3.11"
# dependencies = ["h5py", "numpy", "pillow"]
# ///
"""The map's land and market (src/atlas/land/*), and the shape of its ground (src/atlas/base/relief-*, ports.json).

Run by hand when a source is raised: ``uv run scripts/atlas-land.py [cache folder] [land|trade|relief]``. It fetches public files once into
the cache, checks the large one against its publisher's own hash, cuts them to what the map shows, and writes the files the map imports.
Its three readers are tools of only this script and join none of openFerment's dependencies.

  CROPGRIDS 1.08, the year 2020 (Tang and others, 2024): CC BY 4.0, credited on the map.
  US Energy Information Administration, Fuel Ethanol Exports by Destination: a work of the United States government.
  Natural Earth, shaded relief and ports: public domain.

A crop's land is the cropped area of a cell over the area of the cell, in five classes. A row of classes is text: a letter
for the class, then how many cells it runs for in base 36, left out for one.
"""

from __future__ import annotations

import datetime
import hashlib
import html
import io
import json
import re
import subprocess
import sys
import zipfile
from pathlib import Path

import h5py
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
CACHE = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / ".cache" / "atlas-land"
LAND = ROOT / "src" / "atlas" / "land"
BASE = ROOT / "src" / "atlas" / "base"
READ = datetime.date.today().isoformat()

CROPS_URL = "https://ndownloader.figshare.com/files/44950942"
CROPS_MD5 = "2773d0b1f83518cf7a4e271a73e62a57"
TRADE_URL = "https://www.eia.gov/dnav/pet/pet_move_expc_a_EPOOXE_EEX_mbbl_a.htm"
RELIEF = {"sr50.zip": "https://naciscdn.org/naturalearth/50m/raster/SR_50M.zip", "sr10.zip": "https://naciscdn.org/naturalearth/10m/raster/SR_LR.zip"}
PORTS_URL = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_ports.geojson"

#: The least share of a cell each class above "none" begins at.
CLASSES = [0.01, 0.05, 0.15, 0.35]
#: The map's boxes of closer ground (scripts/atlas-base.mjs), and the crop the plant in each takes in.
REGIONS = {
    "region-a": ((-96.7, 39.8, -90.7, 44.8), "maize"),
    "region-b": ((-50.7, -25.1, -44.7, -20.1), "sugarcane"),
    "region-c": ((73.9, 27.0, 79.9, 32.0), "rice"),
    "region-d": ((146.2, -23.9, 152.2, -18.9), "sugarcane"),
}
#: A second crop of a region, for a plant that takes in something else than the one alongside it.
BESIDE = {"region-b-oranges": ("region-b", "orange")}
SAYS = {"maize": "Maize", "sugarcane": "Sugarcane", "rice": "Rice", "orange": "Oranges"}
#: A crop whose file is named otherwise than the grid it is cut from.
FILE = {"orange": "oranges"}
WINDOW = (30.0, 20.0)
#: How far north and south the relief goes: past these the map shows ice and open sea.
REACH = (-58.0, 80.0)
FLAT = 206


def fetched(name: str, url: str) -> Path:
    at = CACHE / name
    if not at.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        subprocess.run(["curl", "-sSfL", "-o", str(at), url], check=True)
    return at


def digest(path: Path, kind: str) -> str:
    with path.open("rb") as f:
        return hashlib.file_digest(f, kind).hexdigest()


def write(path: Path, body: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(body, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"  {path.relative_to(ROOT)}  {path.stat().st_size / 1000:.1f} kB")


# ── growing land ────────────────────────────────────────────────────────

def base36(n: int) -> str:
    digits, s = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ", ""
    while n:
        n, d = divmod(n, 36)
        s = digits[d] + s
    return s


def packed(grid: np.ndarray) -> str:
    flat = grid.ravel()
    edges = np.flatnonzero(np.diff(flat)) + 1
    starts = np.concatenate([[0], edges])
    runs = np.diff(np.concatenate([starts, [flat.size]]))
    return "".join("abcde"[flat[s]] + (base36(int(n)) if n > 1 else "") for s, n in zip(starts, runs))


def crop(archive: zipfile.ZipFile, name: str) -> tuple[np.ndarray, np.ndarray]:
    """Hectares under a crop and hectares of each cell, north first, on 0.05 degrees."""
    member = next(n for n in archive.namelist() if n.endswith(f"_{name}.nc"))
    with h5py.File(io.BytesIO(archive.read(member))) as f:
        area, lat = f["croparea"][:], f["lat"][:]
    if lat[0] < lat[-1]:
        area, lat = area[::-1], lat[::-1]
    r = 6371.0072
    band = 2 * np.pi * r * r * np.abs(np.sin(np.radians(lat + 0.025)) - np.sin(np.radians(lat - 0.025))) * (0.05 / 360) * 100
    land = area >= 0
    return np.where(land, area, 0), np.where(land, band[:, None], 0)


def classes(area: np.ndarray, cell: np.ndarray, by: int) -> np.ndarray:
    def total(a: np.ndarray) -> np.ndarray:
        return a.reshape(a.shape[0] // by, by, a.shape[1] // by, by).sum(axis=(1, 3))

    ground = total(cell)
    share = np.divide(total(area), ground, out=np.zeros_like(ground), where=ground > 0)
    return np.digitize(share, CLASSES).astype(np.uint8)


def land() -> None:
    source = fetched("cg.zip", CROPS_URL)
    if digest(source, "md5") != CROPS_MD5:
        raise SystemExit("the CROPGRIDS file differs from the one its publisher lists (md5)")
    about = {
        "source": "CROPGRIDS v1.08, cropped area", "year": "2020", "url": "https://doi.org/10.6084/m9.figshare.22491997.v9",
        "paper": "Tang, F.H.M. and others, CROPGRIDS: a global geo-referenced dataset of 173 crops, Scientific Data 11, 413 (2024)",
        "licence": "CC BY 4.0", "credit": "CROPGRIDS, CC BY 4.0", "read": READ, "sha256": digest(source, "sha256"),
        "changes": "Cropped area summed over larger cells, divided by the land in each, and sorted into five classes.",
    }
    with zipfile.ZipFile(source) as archive:
        grids = {name: crop(archive, name) for name in SAYS}
    for name, (area, cell) in grids.items():
        write(LAND / f"world-{FILE.get(name, name)}.json", {"about": about, "crop": SAYS[name], "classes": CLASSES, "box": [-180, -90, 180, 90], "step": 0.5, "cells": packed(classes(area, cell, 10))})
    for file, (box, name) in {**REGIONS, **{file: (REGIONS[of][0], name) for file, (of, name) in BESIDE.items()}}.items():
        area, cell = grids[name]
        west = round((box[0] + box[2]) / 2 - WINDOW[0] / 2)
        south = round((box[1] + box[3]) / 2 - WINDOW[1] / 2)
        east, north = west + int(WINDOW[0]), south + int(WINDOW[1])
        rows, cols = slice((90 - north) * 20, (90 - south) * 20), slice((west + 180) * 20, (east + 180) * 20)
        write(LAND / f"{file}.json", {"about": about, "crop": SAYS[name], "classes": CLASSES, "box": [west, south, east, north], "step": 0.1, "cells": packed(classes(area[rows, cols], cell[rows, cols], 2))})


# ── a country's trade ───────────────────────────────────────────────────

def trade() -> None:
    source = fetched("eia.htm", TRADE_URL)
    page = source.read_text(encoding="utf-8", errors="replace")
    years = re.findall(r'<th class="Series5"[^>]*>\s*(\d{4})\s*</th>', page)
    released = re.search(r"Release Date: (\d+)/(\d+)/(\d{4})", page)
    rows = []
    for part in page.split('<tr class="DataRow">')[1:]:
        name = re.search(r'class="DataStub1">(.*?)</td>', part, re.S)
        cells = [html.unescape(c).strip() for c in re.findall(r'class="(?:DataB|Current2)">(.*?)</td>', part, re.S)]
        if name and "<" not in name.group(1) and re.fullmatch(r"[\d,]+", cells[len(years) - 1]):
            rows.append((html.unescape(name.group(1)).strip(), cells[len(years) - 1]))
    rows.sort(key=lambda r: -int(r[1].replace(",", "")))
    words = {w[1]: (w[2], w[3]) for w in json.loads((BASE / "world.json").read_text())["words"] if w[0] == "country"}
    ground = {"United States": "United States of America"}
    at = lambda n: dict(zip(("longitude", "latitude"), words[ground.get(n, n)]))  # noqa: E731
    month, day, year = (int(released.group(i)) for i in (1, 2, 3))
    write(LAND / "trade.json", {
        "about": {
            "source": "Fuel Ethanol Exports by Destination", "publisher": "US Energy Information Administration", "url": TRADE_URL,
            "year": years[-1], "released": f"{year}-{month:02d}-{day:02d}", "unit": "thousand barrels",
            "licence": "public domain, a work of the United States government (17 U.S.C. 105)",
            "credit": f"EIA, {years[-1]}", "read": READ, "sha256": digest(source, "sha256"),
            "changes": "The five largest destinations of the latest full year, each figure as the table has it.",
        },
        "from": {"name": "United States", **at("United States")},
        "to": [{"name": n, "asWritten": v, **at(n)} for n, v in rows[:5]],
    })


# ── the shape of the ground ─────────────────────────────────────────────

def mercator(lat: np.ndarray | float) -> np.ndarray | float:
    return 0.5 - np.arcsinh(np.tan(np.radians(lat))) / (2 * np.pi)


def relief() -> None:
    Image.MAX_IMAGE_PIXELS = None

    def shade(name: str) -> np.ndarray:
        with zipfile.ZipFile(fetched(name, RELIEF[name])) as z:
            return np.asarray(Image.open(io.BytesIO(z.read(next(n for n in z.namelist() if n.endswith(".tif"))))))

    def cut(from_: np.ndarray, box: tuple[float, float, float, float], width: int, name: str, quality: int) -> dict:
        west, south, east, north = box
        top, foot = mercator(north), mercator(south)
        height = round(width * (foot - top) / ((east - west) / 360))
        ys = top + (np.arange(height) + 0.5) / height * (foot - top)
        lats = np.degrees(np.arctan(np.sinh((0.5 - ys) * 2 * np.pi)))
        per = from_.shape[1] / 360
        by = max(1, int(round((east - west) * per / width)))
        small = from_[: from_.shape[0] // by * by, : from_.shape[1] // by * by].reshape(from_.shape[0] // by, by, from_.shape[1] // by, by).mean(axis=(1, 3)) if by > 1 else from_
        lons = west + (np.arange(width) + 0.5) / width * (east - west)
        r = np.clip(((90 - lats) * per / by).astype(int), 0, small.shape[0] - 1)
        c = np.clip(((lons + 180) * per / by).astype(int), 0, small.shape[1] - 1)
        grey = np.clip(128 + (small[np.ix_(r, c)].astype(float) - FLAT) * 1.5, 0, 255).round().astype(np.uint8)
        out = BASE / f"relief-{name}.webp"
        Image.fromarray(grey, "L").save(out, quality=quality, method=6)
        print(f"  {out.relative_to(ROOT)}  {width}x{height}  {out.stat().st_size / 1000:.1f} kB")
        return {"box": [west, south, east, north]}

    boxes = {"world": cut(shade("sr50.zip"), (-180, REACH[0], 180, REACH[1]), 2160, "world", 34)}
    fine = shade("sr10.zip")
    for file, (box, _) in REGIONS.items():
        boxes[file] = cut(fine, box, 540, file, 50)
    ports = json.loads(fetched("ports.geojson", PORTS_URL).read_text())["features"]
    held = lambda p: any(b[0] <= p[0] <= b[2] and b[1] <= p[1] <= b[3] for b, _ in REGIONS.values())  # noqa: E731
    keep = sorted(
        [f["properties"]["name"], round(f["geometry"]["coordinates"][0], 3), round(f["geometry"]["coordinates"][1], 3)]
        for f in ports if held(f["geometry"]["coordinates"]) or f["properties"]["scalerank"] <= 5
    )
    write(BASE / "ports.json", {"about": {"source": "Natural Earth 5.1.2, ports, 1:10 million; shaded relief 3.2.0, 1:50 million and 1:10 million", "url": "https://www.naturalearthdata.com", "licence": "public domain", "credit": "Made with Natural Earth", "read": READ,
                                               "sha256": {name: digest(fetched(name, url), "sha256") for name, url in {"ports.geojson": PORTS_URL, **RELIEF}.items()},
                                               "changes": "Ports of rank 5 or higher, and every port in the four regions, to three decimals. Relief cut to the map's own boxes, laid on its projection and raised in contrast."}, "relief": boxes, "ports": keep})


if __name__ == "__main__":
    LAND.mkdir(parents=True, exist_ok=True)
    parts = {"land": land, "trade": trade, "relief": relief}
    for name in sys.argv[2:] or parts:
        parts[name]()
