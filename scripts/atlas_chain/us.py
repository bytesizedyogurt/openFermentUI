"""Corn, fuel ethanol and distillers grains in the United States: every table a work of its government, in the public domain."""

from __future__ import annotations

import collections
import csv
import gzip
import io
import json
import re
import zipfile

import openpyxl
import shapefile
import shapely
import xlrd
from shapely.geometry import shape

from .common import ROOT, US_GOV, Cache, areas, km, middle, number, paper, slug, table

NASS = "USDA National Agricultural Statistics Service"
EIA = "US Energy Information Administration"
ERS = "USDA Economic Research Service"
QUICK = "https://www.nass.usda.gov/datasets/qs.crops_20261226.txt.gz"
ESMIS = "https://esmis.nal.usda.gov/sites/default/release-files/"
CENSUS = "https://www2.census.gov/geo/"
#: The middle of the box of closer ground this country's plant stands in (scripts/atlas-land.py, region-a), and how far
#: from it a county is still read.
ROUND = (-93.7, 42.3)
FAR = 270

PADDS = {
    "1": ("East Coast", "ME VT NH MA RI CT NY NJ PA DE MD DC VA WV NC SC GA FL"),
    "2": ("Midwest", "ND SD NE KS OK MN IA MO WI IL MI IN OH KY TN"),
    "3": ("Gulf Coast", "TX NM AR LA MS AL"),
    "4": ("Rocky Mountain", "MT ID WY UT CO"),
    "5": ("West Coast", "WA OR CA NV AZ AK HI"),
}
#: Where a region's figure is written: a point inside it chosen for the drawing.
AT = {"1": (-77.6, 39.6), "2": (-90.3, 40.7), "3": (-96.3, 31.4), "4": (-107.3, 42.6), "5": (-119.6, 37.0), "canada": (-80.3, 44.6)}
OF = {code: padd for padd, (_, codes) in PADDS.items() for code in codes.split()}


def countries() -> dict[str, tuple[float, float]]:
    """Where the map writes each country's name (src/atlas/base/world.json, Natural Earth)."""
    words = json.loads((ROOT / "src" / "atlas" / "base" / "world.json").read_text(encoding="utf-8"))["words"]
    return {w[1]: (w[2], w[3]) for w in words if w[0] == "country"}


def shapes(cache: Cache, name: str) -> tuple[list, object]:
    source = cache.get(f"us/{name}.zip", f"{CENSUS}tiger/GENZ2025/shp/{'cb_2025_us_county_5m' if name.startswith('count') else 'cb_2025_us_state_5m'}.zip")
    z = zipfile.ZipFile(source)
    stem = next(n for n in z.namelist() if n.endswith(".shp"))[:-4]
    r = shapefile.Reader(**{x: io.BytesIO(z.read(f"{stem}.{x}")) for x in ("shp", "shx", "dbf")})
    return [(s.record.as_dict(), shape(s.shape.__geo_interface__)) for s in r.iterShapeRecords()], source


def census(source: object, what: str, changes: str) -> dict:
    return paper(f"Cartographic boundary files, {what}, 1:5,000,000", "US Census Bureau", "https://www.census.gov/geographies/mapping-files/time-series/geo/cartographic-boundary.html", "2025", "2025", US_GOV, "US Census Bureau", [source], changes)


# ── corn ──────────────────────────────────────────────────────────────────

def corn_rows(cache: Cache) -> list[dict]:
    """The corn rows of the whole crops file, kept beside it once they are found: the file holds 1.1 GB."""
    kept = cache.folder / "us" / "corn.csv"
    if not kept.exists():
        with gzip.open(cache.get("us/qs.crops.txt.gz", QUICK), "rt", encoding="latin-1", newline="") as f, kept.open("w", encoding="utf-8", newline="") as out:
            head = next(f).rstrip("\n").split("\t")
            w = csv.writer(out)
            w.writerow(head)
            for line in f:
                if "\tCORN\t" in line and line.startswith("SURVEY"):
                    w.writerow(line.rstrip("\r\n").split("\t"))
    with kept.open(encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def corn(cache: Cache) -> None:
    rows = corn_rows(cache)
    source = cache.folder / "us" / "qs.crops.txt.gz"
    counties, borders = shapes(cache, "counties5m")
    near = sorted(((r["GEOID"], r["NAME"], r["STUSPS"], s) for r, s in counties if km(ROUND, middle(s)) <= FAR), key=lambda c: c[0])
    kinds = {"CORN, GRAIN - PRODUCTION, MEASURED IN BU": "p", "CORN, GRAIN - ACRES HARVESTED": "a", "CORN, GRAIN - YIELD, MEASURED IN BU / ACRE": "y"}
    held: dict[tuple[str, str], float] = {}
    loaded = ""
    for r in rows:
        kind = kinds.get(r["SHORT_DESC"])
        if kind and r["AGG_LEVEL_DESC"] == "COUNTY" and r["DOMAIN_DESC"] == "TOTAL" and r["COUNTY_ANSI"] and r["YEAR"] >= "2023":
            held[(r["STATE_FIPS_CODE"] + r["COUNTY_ANSI"], kind + r["YEAR"])] = number(r["VALUE"])
            if kind == "p" and r["YEAR"] == "2025":
                loaded = max(loaded, r["LOAD_TIME"][:10])
    keys = ["p2025", "a2025", "y2025", "p2024", "p2023"]
    says = {"p": ("corn for grain", "bushels"), "a": ("corn harvested for grain", "acres"), "y": ("yield", "bushels an acre")}
    columns = [{"key": k, "says": f"{says[k[0]][0]}, {k[1:]}", "unit": says[k[0]][1], "when": k[1:]} for k in keys]
    table(
        "us-corn-county",
        paper("Quick Stats, crops: corn, county estimates", NASS, "https://www.nass.usda.gov/datasets/", "The crops file of 26 December 2026; the 2025 county estimates in it", loaded, US_GOV, "USDA NASS", [source], f"Counties whose middle lies within {FAR} km of a point in central Iowa; survey rows for all corn harvested for grain. Each figure as the file has it."),
        "Corn for grain, by county", "county", "2025", columns,
        [{"id": g, "name": f"{n} County", "in": st, "at": middle(s), "values": [held.get((g, k)) for k in keys]} for g, n, st, s in near],
        good="corn", measured="the middle of the county", blank="USDA published no estimate for this county",
        note="USDA publishes a county’s estimate when enough farms answered for it, and folds the rest into “other counties”.",
    )
    areas("us-corn", census(borders, "counties", f"Counties whose middle lies within {FAR} km of a point in central Iowa, corners rounded to 0.01 degrees."), [(g, f"{n} County", s) for g, n, _, s in near], 0.01, least=0.01)

    # A state's grain in store, four times a year.
    stock = {"CORN, ON FARM, GRAIN - STOCKS, MEASURED IN BU": 0, "CORN, OFF FARM, GRAIN - STOCKS, MEASURED IN BU": 1}
    names = {"FIRST OF SEP": ("09", "1 September"), "FIRST OF DEC": ("12", "1 December"), "FIRST OF MAR": ("03", "1 March"), "FIRST OF JUN": ("06", "1 June")}
    held2: dict[str, list] = collections.defaultdict(lambda: [None, None])
    last = ""
    for r in rows:
        if r["SHORT_DESC"] in stock and r["STATE_ALPHA"] == "IA" and r["REFERENCE_PERIOD_DESC"] in names and r["YEAR"] >= "2025":
            held2[f"{r['YEAR']}-{names[r['REFERENCE_PERIOD_DESC']][0]}"][stock[r["SHORT_DESC"]]] = number(r["VALUE"])
            last = max(last, r["LOAD_TIME"][:10])
    dates = sorted(held2)[-4:]
    say = {v[0]: v[1] for v in names.values()}
    table(
        "us-corn-stocks-iowa",
        paper("Quick Stats, crops: corn stocks", NASS, "https://www.nass.usda.gov/datasets/", "The crops file of 26 December 2026; the last four counts in it", last, US_GOV, "USDA NASS", [source], "Iowa’s rows for corn, on farms and off farms, at each quarter’s first day."),
        "Corn in store in Iowa", "day of the count", f"{say[dates[0][5:]]} {dates[0][:4]} to {say[dates[-1][5:]]} {dates[-1][:4]}",
        [{"key": "on", "says": "corn stored on farms", "unit": "bushels"}, {"key": "off", "says": "corn stored off farms", "unit": "bushels"}],
        [{"id": d, "name": f"{say[d[5:]]} {d[:4]}", "values": held2[d]} for d in dates], good="corn",
    )


def corn_use(cache: Cache) -> None:
    source = cache.get("us/ers/feedgrains.xlsx", "https://www.ers.usda.gov/media/5764/feed-grains-yearbook-tables-all-years.xlsx")
    book = openpyxl.load_workbook(source, data_only=True, read_only=True)

    def years(sheet: str) -> tuple[list[str], dict[str, list], str]:
        rows = [list(r) for r in book[sheet].iter_rows(values_only=True)]
        head = next([str(c or "") for c in r] for r in rows if str(r[1] or "").startswith("Quarter"))
        out, year = {}, ""
        for r in rows:
            if re.fullmatch(r"\d{4}/\d{2}", str(r[0] or "").strip()):
                year = str(r[0]).strip()
            if str(r[1] or "").startswith("MY"):
                out[year] = r
        ran = next(str(r[0]) for r in rows if str(r[0] or "").startswith("Date run"))
        return head, out, ran

    head4, use, ran = years("FGYearbookTable04")
    head31, food, _ = years("FGYearbookTable31")
    got = ["2025/26", "2024/25"]
    c4 = {h: i for i, h in enumerate(head4)}
    c31 = {h: i for i, h in enumerate(head31)}
    fuel = next(h for h in c31 if h.startswith("Alcohol for fuel"))
    lines = [
        ("begin", "In store at the start", lambda y: use[y][c4["Beginning stocks"]]),
        ("grown", "Grown", lambda y: use[y][c4["Production"]]),
        ("imports", "Brought in", lambda y: use[y][c4["Imports"]]),
        ("fuel", "Fuel alcohol", lambda y: food[y][c31[fuel]]),
        ("feed", "Feed, and what no survey places", lambda y: use[y][c4["Feed and residual use"]]),
        ("exports", "Sent abroad", lambda y: use[y][c4["Exports"]]),
        ("other", "Syrup, starch, drink, cereals and seed", lambda y: food[y][c31["Total food, seed, and industrial use"]] - food[y][c31[fuel]]),
        ("end", "In store at the end", lambda y: use[y][c4["Ending stocks"]] if "Ending stocks" in c4 else use[y][max(i for i, v in enumerate(use[y]) if isinstance(v, (int, float)))]),
    ]
    released = re.search(r"(\w+) (\d+), (\d{4})", ran)
    month = "January February March April May June July August September October November December".split().index(released[1]) + 1
    table(
        "us-corn-use",
        paper("Feed Grains Yearbook, tables 4 and 31", ERS, "https://www.ers.usda.gov/data-products/feed-grains-database/feed-grains-yearbook-tables", ran.replace("Date run: ", "Run "), f"{released[3]}-{month:02d}-{int(released[2]):02d}", US_GOV, "USDA ERS", [source], "The marketing year’s rows of each use, rounded to a thousand bushels. The line for syrup, starch, drink, cereals and seed is the table’s total for food, seed and industry less its figure for fuel alcohol."),
        "The country’s corn, by use", "use", "2025/26", [{"key": "y" + y[:4], "says": "corn", "unit": "million bushels", "when": f"{y}, September to August"} for y in got],
        [{"id": i, "name": n, "values": [number(round(f(y), 3)) for y in got]} for i, n, f in lines],
        good="corn", note="The marketing year runs from September to August. USDA calls its latest figures preliminary.",
    )
    # Distillers grains sent abroad.
    rows = [list(r) for r in book["FGYearbookTable34"].iter_rows(values_only=True)]
    head = next(r for r in rows if any(str(c or "").startswith("Geography") for c in r))
    col = max(i for i, h in enumerate(head) if re.fullmatch(r"\d{4}/\d{2}", str(h or "")))
    name_at = next(i for i, h in enumerate(head) if str(h or "").startswith("Geography"))
    where = countries()
    known = {"European Union-27": (10.4, 50.4), "Turkey": where["Turkey"]}
    out = []
    for r in rows[rows.index(head) + 1:]:
        name, v = str(r[name_at] or "").strip(), number(r[col]) if len(r) > col else None
        at = known.get(name) or where.get(name)
        if v and at and v >= 40:
            out.append({"id": slug(name), "name": name.replace("-27", ""), "at": at, "values": [round(v, 3)]})
    world = next(number(r[col]) for r in rows if str(r[name_at] or "").strip().lower().startswith(("world", "total")))
    out.sort(key=lambda r: -r["values"][0])
    out.append({"id": "world", "name": "The whole world", "apart": True, "values": [round(world, 3)]})
    table(
        "us-ddgs-exports",
        paper("Feed Grains Yearbook, table 34", ERS, "https://www.ers.usda.gov/data-products/feed-grains-database/feed-grains-yearbook-tables", ran.replace("Date run: ", "Run "), f"{released[3]}-{month:02d}-{int(released[2]):02d}", US_GOV, "USDA ERS", [source], "Destinations of 40,000 tonnes and more in the latest marketing year, and the table’s own total."),
        "Brewers’ and distillers’ grains sent abroad", "country", str(head[col]), [{"key": "sent", "says": "distillers grains sent", "unit": "thousand tonnes"}], out, good="ddgs",
        note="The trade code holds brewers’ grains as well. USDA counts them as minor.",
    )
    source8 = cache.get("us/ers/bioenergy.xlsx", "https://www.ers.usda.gov/media/6477/us-bioenergy-statistics.xlsx")
    rows = [list(r) for r in openpyxl.load_workbook(source8, data_only=True, read_only=True)["Table008a"].iter_rows(values_only=True)]
    latest = max((r for r in rows if isinstance(r[0], int)), key=lambda r: r[0])
    vals = [c for c in latest if c is not None]
    table(
        "us-ddgs-use",
        paper("US Bioenergy Statistics, table 8a", ERS, "https://www.ers.usda.gov/data-products/us-bioenergy-statistics", "Updated 16 October 2026", "2026-10-16", US_GOV, "USDA ERS", [source8], "The latest marketing year’s row, to a thousand tonnes."),
        "Distillers grains, by use", "use", f"{vals[0]}/{(vals[0] + 1) % 100}", [{"key": "amount", "says": "distillers grains", "unit": "million tonnes"}],
        [{"id": i, "name": n, "values": [round(v, 3)]} for i, n, v in (("made", "Made", vals[1]), ("exports", "Sent abroad", vals[4]), ("home", "Fed at home", vals[5]))], good="ddgs",
    )


#: The monthly releases of Grain Crushings by their number at USDA's library, oldest first.
CRUSH = ["795714/cagc0126", "795755/cagc0226", "795803/cagc0326", "795846/cagc0426", "795890/cagc0526", "795927/cagc0626", "795967/cagc0726", "796005/cagc0726", "796045/cagc0926", "796092/cagc1026", "796134/cagc1126", "796176/cagc1226"]


def crushings(cache: Cache) -> None:
    lines = {"fuel": ("Fuel alcohol", "corn made into fuel alcohol", "thousand bushels"), "ddgs": ("Distillers dried grains with solubles", "dried distillers grains made", "short tons"), "wet": ("Distillers wet grains (DWG) 65%", "wet distillers grains made", "short tons"), "oil": ("Corn oil (Corn Distillers Oil", "corn oil made at dry mills", "short tons"), "co2": ("Carbon dioxide captured", "carbon dioxide captured", "short tons")}
    held: dict[str, dict[str, float]] = collections.defaultdict(dict)
    months = "January February March April May June July August September October November December".split()
    files = []
    for name in CRUSH:
        source = cache.get(f"us/crush/{name.split('/')[0]}.txt", f"{ESMIS}{name}.txt")
        files.append(source)
        text = source.read_text(encoding="latin-1")
        heads = re.search(r"Purpose\s*:\s*(\w+) (\d{4})\s*:\s*(\w+) (\d{4})\s*:\s*(\w+) (\d{4})", text)
        at = [f"{heads[i + 1]}-{months.index(heads[i]) + 1:02d}" for i in (1, 3, 5)]
        for key, (word, _, _) in lines.items():
            row = next(ln for ln in text.splitlines() if ln.strip().startswith(word) and ":" in ln)
            cells = [number(c) for c in row.split(":")[1].split()]
            for when, v in list(zip(at, cells))[1:]:
                # A later release corrects the month before it.
                held[when][key] = v
    last = sorted(held)[-12:]
    said = lambda m: f"{months[int(m[5:]) - 1]} {m[:4]}"  # noqa: E731
    table(
        "us-coproducts",
        paper("Grain Crushings and Co-Products Production", NASS, "https://esmis.nal.usda.gov/concern/publications/n583xt96p", "The twelve monthly releases of 2026", "2026-12-01", US_GOV, "USDA NASS", files, "Five lines of the monthly tables, each month from the last release that prints it."),
        "What the country’s mills made, by month", "month", f"{said(last[0])} to {said(last[-1])}",
        [{"key": k, "says": says, "unit": unit} for k, (_, says, unit) in lines.items()],
        [{"id": m, "name": said(m), "values": [held[m].get(k) for k in lines]} for m in last],
    )


# ── ethanol ───────────────────────────────────────────────────────────────

#: Towns as the edition of 1 January 2025 gives them, for facilities its successor names some other way, in the gazetteer's spelling.
TOWNS = {
    ("CA", "KEYES PLANT"): "Keyes", ("IL", "PEKIN WET MILL"): "Pekin", ("IL", "PEKIN DRY MILL"): "Pekin", ("ID", "MAGIC VALLEY FUEL ETHANOL"): "Burley",
    ("NE", "COLUMBUS WET MILL"): "Columbus", ("IA", "CARGILL CORN MILLING FT DODGE"): "Fort Dodge", ("ND", "RED TRAIL"): "Richardton",
    ("SD", "GLACIAL LAKES"): "Watertown", ("SD", "BIG STONE"): "Big Stone City", ("PA", "PGP"): "Clearfield", ("IA", "PINE LAKE"): "Steamboat Rock",
    ("IA", "JEWELL"): "Jewell Junction", ("MN", "ETHANOL2000"): "Bingham Lake", ("IA", "QUAD"): "Galva",
}


def plants(cache: Cache) -> None:
    """The newest edition names a facility; the edition before it names the town, which gives a plant its place."""
    new = cache.get("us/eia/biofuelscapacity.xlsx", "https://www.eia.gov/biofuels/capacity/biofuelscapacity.xlsx")
    old = cache.get("us/eia/ethanolcapacity.xlsx", "https://www.eia.gov/petroleum/ethanolcapacity/ethanolcapacity.xlsx")
    gaz = cache.get("us/places.zip", f"{CENSUS}docs/maps-data/data/gazetteer/2025_Gazetteer/2025_Gaz_place_national.zip")
    z = zipfile.ZipFile(gaz)
    towns: dict[tuple[str, str], tuple[float, float]] = {}
    for line in z.read(z.namelist()[0]).decode("utf-8-sig").splitlines()[1:]:
        c = line.split("|")
        bare = re.sub(r" (city|town|village|CDP|borough|municipality|city and borough|\(balance\))$", "", c[4])
        towns.setdefault((c[0], bare.lower().replace("saint ", "st ").replace("st. ", "st ")), (float(c[12]), float(c[11])))
    names = {r["NAME"]: r["STUSPS"] for r, _ in shapes(cache, "states5m")[0]}
    plain = lambda s: re.sub(r"[^a-z0-9]", "", re.sub(r"\b(llc|inc|lp|llp|co|company|corp|corporation|the)\b", "", str(s).lower()))  # noqa: E731
    before: dict[tuple[str, str], list[str]] = collections.defaultdict(list)
    state = ""
    for r in openpyxl.load_workbook(old, data_only=True).worksheets[0].iter_rows(values_only=True):
        state = names.get(str(r[0] or "").strip(), state)
        if r[1] and r[2] and r[3] and state:
            before[(state, plain(r[1]))].append(str(r[2]).strip())
    rows, lost = [], []
    for entity, facility, st, _, gallons, _, kind in list(openpyxl.load_workbook(new, data_only=True).worksheets[0].iter_rows(values_only=True))[1:]:
        if kind != "Ethanol":
            continue
        find = lambda t: towns.get((st, str(t).lower().replace("saint ", "st ").replace("st. ", "st ")))  # noqa: E731
        listed = sorted(set(before.get((st, plain(entity)), [])))
        named = [t for t in listed if t.lower() == str(facility).lower()]
        town = next((t for t in [TOWNS.get((st, str(facility))), *(named or (listed if len(listed) == 1 else [])), facility] if t and find(t)), None)
        if town is None:
            town = next((w for w in (re.sub(r"^.*[-–] ?", "", str(entity)), " ".join(str(facility).split()[-1:])) if find(w)), None)
        place = find(town) if town else None
        firm = " ".join(w if w in ("LLC", "LP", "LLP", "LLLP", "ADM", "POET", "USA", "II", "III", "IV", st) else "-".join(x.capitalize() for x in w.split("-")) for w in str(entity).split())
        row = {"id": slug(f"{entity} {facility}"), "name": (town or str(facility)).title().replace("Jewell Junction", "Jewell"), "of": firm, "in": st, "values": [number(gallons)]}
        if place:
            row["at"] = place
        else:
            lost.append((entity, facility, st, gallons))
        rows.append(row)
    seen: collections.Counter = collections.Counter()
    for r in rows:
        seen[r["id"]] += 1
        if seen[r["id"]] > 1:
            r["id"] += f"-{seen[r['id']]}"
    print(f"  {len(rows)} plants, {len(lost)} without a place: {lost}")
    table(
        "us-ethanol-plants",
        paper("US Biofuels Plant Production Capacity", EIA, "https://www.eia.gov/biofuels/capacity/", "As of 1 January 2026", "2026-09-24", US_GOV, "EIA", [new, old, gaz], f"The list’s ethanol plants. A plant stands at the middle of its town, by the Census gazetteer; where this edition names a facility, the town is the one the edition of 1 January 2025 gives the same firm." + (f" {len(lost)} rows name no town we could place and stay in every sum." if lost else "")),
        "Fuel ethanol plants", "plant", "1 January 2026", [{"key": "capacity", "says": "ethanol a year at capacity", "unit": "million gallons"}], sorted(rows, key=lambda r: -r["values"][0]), good="ethanol", measured="the middle of its town",
    )


def eia(cache: Cache, file: str, sheet: str) -> tuple[list[str], list, str, object]:
    source = cache.get(f"us/eia/{file}.xls", f"https://www.eia.gov/dnav/pet/xls/{file}.xls")
    book = xlrd.open_workbook(source)
    contents = book.sheet_by_name("Contents")
    released = next(contents.row_values(i) for i in range(contents.nrows) if "Release Date:" in contents.row_values(i))
    m, d, y = next(c for c in released if re.match(r"\d+/\d+/\d{4}", str(c))).split("/")
    data = book.sheet_by_name(sheet)
    return data.row_values(2), data.row_values(data.nrows - 1), f"{y}-{int(m):02d}-{int(d):02d}", source


def moved(cache: Cache) -> None:
    head, last, released, source = eia(cache, "PET_MOVE_RAILNA_A_EPOOXE_RAIL_MBBL_A", "Data 3")
    year = str(xlrd.xldate_as_datetime(last[0], 0).year)
    rows, total = [], None
    for h, v in list(zip(head, last))[1:]:
        to = re.match(r"([A-Z][\w ]+?) \(PADD (\d)\) (?:Receipts|Intra)", h)
        if to:
            rows.append({"id": to[2], "name": to[1], "at": AT[to[2]], "values": [number(v)]})
        elif h.startswith("Canada"):
            rows.append({"id": "canada", "name": "Canada", "at": AT["canada"], "values": [number(v)]})
        elif h.startswith("Total"):
            total = number(v)
    rows.sort(key=lambda r: -(r["values"][0] or 0))
    if total is not None:
        rows.append({"id": "all", "name": "All of it", "apart": True, "values": [total]})
    page = "https://www.eia.gov/dnav/pet/pet_move_railna_a_epooxe_rail_mbbl_a.htm"
    table(
        "us-ethanol-rail",
        paper("Fuel Ethanol Movements by Rail", EIA, page, f"Annual, {year}", released, US_GOV, "EIA", [source], "The rows from the Midwest (the Petroleum Administration for Defense District 2) in the latest full year. The Midwest’s own row is ethanol moved by rail inside it."),
        "Fuel ethanol moved by rail from the Midwest", "region", year, [{"key": "rail", "says": "ethanol moved there by rail from the Midwest", "unit": "thousand barrels"}], rows, good="ethanol",
    )
    head, last, released, source = eia(cache, "PET_PNP_INPT_A_EPOOXE_YIR_MBBL_A", "Data 1")
    rows = []
    for h, v in zip(head, last):
        at = re.match(r"([\w ]+?) \(PADD (\d)\) Refinery", h)
        if at:
            rows.append({"id": at[2], "name": at[1], "at": AT[at[2]], "values": [number(v)]})
        elif h.startswith("U.S. Refinery"):
            total = number(v)
    rows.append({"id": "all", "name": "The United States", "apart": True, "values": [total]})
    table(
        "us-ethanol-blended",
        paper("Refinery and Blender Net Input of Fuel Ethanol", EIA, "https://www.eia.gov/dnav/pet/pet_pnp_inpt_a_epooxe_yir_mbbl_a.htm", f"Annual, {year}", released, US_GOV, "EIA", [source], "The country and its five regions in the latest full year; the refining districts inside them are left out."),
        "Fuel ethanol blended into petrol", "region", year, [{"key": "blended", "says": "ethanol blended into petrol there", "unit": "thousand barrels"}], rows, good="ethanol",
    )
    head, last, released, source = eia(cache, "PET_MOVE_EXPC_A_EPOOXE_EEX_MBBL_A", "Data 1")
    where, rows = countries(), []
    known = {"Korea": "South Korea", "Czech Republic": "Czechia", "Dominican Republic": "Dominican Rep.", "Bahama Islands": "Bahamas", "Burma": "Myanmar", "Trinidad and Tobago": "Trinidad and Tobago"}
    for h, v in zip(head, last):
        to = re.match(r"U\.S\. Exports to (.+?) of Fuel Ethanol", h)
        if h.startswith("U.S. Exports of Fuel Ethanol"):
            total = number(v)
        elif to and number(v) and number(v) >= 100:
            at = where.get(to[1]) or where.get(known.get(to[1], ""))
            if at is None:
                print("    no place for", to[1], v)
            rows.append({"id": slug(to[1]), "name": to[1], **({"at": at} if at else {}), "values": [number(v)]})
    rows.sort(key=lambda r: -r["values"][0])
    rows.append({"id": "world", "name": "The whole world", "apart": True, "values": [total]})
    table(
        "us-ethanol-exports",
        paper("Fuel Ethanol Exports by Destination", EIA, "https://www.eia.gov/dnav/pet/pet_move_expc_a_epooxe_eex_mbbl_a.htm", f"Annual, {year}", released, US_GOV, "EIA", [source], "Destinations of 100,000 barrels and more in the latest full year, and the table’s own total."),
        "Fuel ethanol sent abroad", "country", year, [{"key": "sent", "says": "ethanol sent there", "unit": "thousand barrels"}], rows, good="ethanol",
    )


def regions(cache: Cache) -> None:
    states, source = shapes(cache, "states5m")
    main = [(r["STUSPS"], r["NAME"], s) for r, s in states if r["STUSPS"] in OF and r["STUSPS"] not in ("AK", "HI")]
    areas("us-states", census(source, "states", "The 48 joined states and the District of Columbia, edges cut simpler, corners rounded to 0.02 degrees."), main, 0.02, simple=0.12, least=0.05)
    joined = [(p, PADDS[p][0], shapely.coverage_union_all([s for code, _, s in main if OF[code] == p])) for p in PADDS]
    areas("us-regions", census(source, "states", "States joined into the five regions the energy statistics count by; Alaska and Hawaii left out of the drawing. Edges cut simpler, corners rounded to 0.02 degrees."), joined, 0.02, simple=0.12, least=0.05)


PARTS = (corn, corn_use, crushings, plants, moved, regions)
