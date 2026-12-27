"""Panipat: India's fuel ethanol, what it is made from and how much petrol holds of it."""

from __future__ import annotations

import re
import subprocess

from .common import US_GOV, Cache, number, paper, table

URL = "https://apps.fas.usda.gov/newgainapi/api/Report/DownloadReportByFileName?fileName=Biofuels%20Annual_New%20Delhi_India_IN2024-0024.pdf"
#: What the report prints, and what the map calls it.
FEEDS = {"Molasses (C-heavy)": "Final molasses", "Molasses (B-heavy)": "Molasses with more sugar left in it", "Sugarcane syrup": "Cane syrup", "Damaged food grains": "Damaged food grain", "Rice": "Rice", "Maize": "Corn"}


def ethanol(cache: Cache) -> None:
    source = cache.get("in/in_gain.pdf", URL)
    lines = subprocess.run(["pdftotext", "-layout", str(source), "-"], check=True, capture_output=True, text=True).stdout.splitlines()
    head = next(i for i, ln in enumerate(lines) if "Calendar Year" in ln and "2015" in ln)
    years = re.findall(r"\d{4}f?", lines[head])

    def row(name: str) -> list:
        ln = next(ln.strip() for ln in lines[head:] if ln.strip().startswith(name))
        cells = [number(c) for c in ln[len(name):].split()]
        assert len(cells) == len(years), (name, cells)
        return cells

    who = lambda what: paper("Biofuels Annual, India (IN2024-0024), table 7", "USDA Foreign Agricultural Service", URL, "24 July 2024", "2024-07-24", US_GOV, "USDA Foreign Agricultural Service", [source], what)
    kept = [i for i, y in enumerate(years) if not y.endswith("f") and int(y) >= 2016]
    fuel, share, all_ = row("Fuel Production"), row("Blend Rate %"), row("Production")
    table(
        "in-ethanol", who("Fuel ethanol made and its share of petrol, 2016 to 2023. The projection for 2024 is left out."), "Fuel ethanol in India", "year", "2016 to 2023",
        [{"key": "made", "says": "fuel ethanol made", "unit": "million litres"}, {"key": "share", "says": "of petrol that is ethanol", "unit": "%"}],
        [{"id": years[i], "name": years[i], "values": [fuel[i], share[i]]} for i in kept], good="ethanol", note="USDA’s estimate from research and official figures.",
    )
    at = years.index("2023")
    table(
        "in-ethanol-feedstock", who("The rows for feedstock in 2023."), "What India’s fuel ethanol was made from", "feedstock", "2023",
        [{"key": "used", "says": "made into fuel ethanol", "unit": "thousand tonnes"}], [{"id": n.lower().replace(" ", "-"), "name": n, "values": [row(k)[at]]} for k, n in FEEDS.items()], good="ethanol",
        note="The report has no row for straw. Tonnes of syrup, molasses and grain hold very different amounts of sugar or starch, so the lengths compare weights alone.",
    )


PARTS = (ethanol,)
