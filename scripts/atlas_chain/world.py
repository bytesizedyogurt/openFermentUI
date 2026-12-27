"""Any good: who grows it, who sends it abroad, who brings it in and which ways carry most of it, for the goods of goods.json.

A good more is a line in goods.json and a run of this reader. Trade is CEPII's BACI, crops are FAO's, and where a country's
name stands on the map is Natural Earth's.
"""

from __future__ import annotations

import functools
import json
import zipfile

import polars as pl

from .common import CHAIN, Cache, paper, table

BACI = "https://www.cepii.fr/DATA_DOWNLOAD/baci/data/BACI_HS22_V202601.zip"
BACI_PAGE = "https://www.cepii.fr/CEPII/en/bdd_modele/bdd_modele_item.asp?id=37"
FAO = "https://bulks-faostat.fao.org/production/Production_Crops_Livestock_E_All_Data_(Normalized).zip"
PLACES = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson"
YEARS = [2022, 2023, 2024]
#: Of a good, the heaviest ways are kept, and the first few sellers and buyers of each country with a five-hundredth of its trade.
WAYS, FEW, LEAST = 14, 3, 1 / 500
SHORT = {"ATG": "Antigua and Barbuda", "CYM": "Cayman Islands", "COK": "Cook Islands", "FLK": "Falkland Islands", "FRO": "Faroe Islands", "KNA": "Saint Kitts and Nevis", "MNP": "Northern Mariana Islands", "PCN": "Pitcairn", "PYF": "French Polynesia", "TCA": "Turks and Caicos Islands", "VCT": "Saint Vincent", "VGB": "British Virgin Islands", "VIR": "Virgin Islands of the United States", "WLF": "Wallis and Futuna", "ESH": "Western Sahara", "SPM": "Saint Pierre and Miquelon", "IOT": "British Indian Ocean Territory", "ATF": "French Southern Lands", "SGS": "South Georgia", "HMD": "Heard Island", "CYN": "Northern Cyprus", "USA": "United States", "TWN": "Taiwan and other Asia", "COD": "DR Congo", "COG": "Congo", "CZE": "Czechia", "GBR": "United Kingdom", "KOR": "South Korea", "PRK": "North Korea", "BIH": "Bosnia and Herzegovina", "CAF": "Central African Republic", "DOM": "Dominican Republic", "GNQ": "Equatorial Guinea", "MKD": "North Macedonia", "MHL": "Marshall Islands", "SLB": "Solomon Islands", "SSD": "South Sudan"}
#: Two of BACI's own country codes, and the outline that stands for each.
OWN = {"S19": "TWN", "R20": "ROU"}


#: How far a way's price a tonne may move in a year beyond the world's own before its weight is doubted.
ODD = 1.8


def goods() -> list[dict]:
    return json.loads((CHAIN / "goods.json").read_text(encoding="utf-8"))


@functools.cache
def places(cache: Cache) -> dict[str, dict]:
    """Each country by its three letters: its name, the point its name stands at, its numeric code."""
    got = json.loads(cache.get("world/ne_50m_admin_0_countries.geojson", PLACES).read_text(encoding="utf-8"))
    out = {}
    for f in got["features"]:
        p = f["properties"]
        iso = p["ISO_A3_EH"] if p["ISO_A3_EH"] != "-99" else p["ADM0_A3"]
        out.setdefault(iso, {"name": SHORT.get(iso, p["NAME"]), "at": [p["LABEL_X"], p["LABEL_Y"]], "code": p["ISO_N3_EH"]})
    return out


@functools.cache
def flows(cache: Cache) -> tuple[pl.DataFrame, dict[int, str], object]:
    """Every way between two countries that carried one of the goods: year, from, to, good, tonnes, thousand dollars."""
    source = cache.get("world/baci22.zip", BACI)
    by = {int(c): g["id"] for g in goods() if "like" not in g for c in g["hs"]}
    kept = []
    with zipfile.ZipFile(source) as z:
        for year in YEARS:
            name = next(n for n in z.namelist() if f"_Y{year}_" in n)
            out = source.parent / name
            if not out.exists():
                z.extract(name, source.parent)
            kept.append(
                pl.scan_csv(out, schema_overrides={"q": pl.Utf8, "v": pl.Float64})
                .filter(pl.col("k").is_in(list(by)))
                .with_columns(pl.col("q").str.strip_chars().cast(pl.Float64, strict=False), pl.col("k").replace_strict(by, return_dtype=pl.Utf8).alias("good"))
                .group_by("t", "i", "j", "good").agg(pl.col("q").sum(), pl.col("v").sum())
                .sort("good", "i", "j")
                .collect()
            )
            out.unlink()
        names = pl.read_csv(z.read(next(n for n in z.namelist() if n.startswith("country_codes"))))
    codes = {r["country_code"]: (OWN.get(r["country_iso3"], r["country_iso3"]), r["country_name"]) for r in names.iter_rows(named=True)}
    return pl.concat(kept), codes, source


def baci(source: object, changes: str) -> dict:
    return paper("BACI, international trade at the product level, HS22, version 202601", "CEPII", BACI_PAGE, "Version 202601, 22 January 2026", "2026-01-22", "Etalab 2.0, the French Open Licence", "CEPII, BACI", [source], changes)


def doubts(got: pl.DataFrame) -> dict[tuple[int, int, str], float]:
    """The ways of the last year whose weight disagrees with its price: against the year before, a tonne costs far more or far
    less than the good's own price moved. The factor says by how much."""
    a, b = (got.filter((pl.col("t") == y) & (pl.col("q") > 0) & (pl.col("v") > 0)) for y in YEARS[-2:])
    world = {y: dict(f.group_by("good").agg((pl.col("v").sum() / pl.col("q").sum())).iter_rows()) for y, f in ((0, a), (1, b))}
    before = {(i, j, g): v / q for _, i, j, g, q, v in a.iter_rows()}
    out = {}
    for _, i, j, g, q, v in b.iter_rows():
        if (i, j, g) in before:
            by = (v / q) / (before[(i, j, g)] * world[1][g] / world[0][g])
            if not 1 / ODD < by < ODD:
                out[(i, j, g)] = by
    return out


def tidy(v: float) -> float | int:
    """Four figures of a number, whole from a hundred up."""
    # A sum's last digits hang on the order it was added in, so they are cut before it is rounded.
    v = round(v, 6)
    if v >= 100:
        n = 10 ** max(0, len(str(int(v))) - 5)
        return int(round(v / n) * n)
    return round(v, 1) or 0


def rows_of(cells: dict[str, dict[str, float]], columns: list[str], known: dict[str, dict], names: dict[str, str], fixed: dict[tuple[str, str], float] | None = None) -> list[dict]:
    """A row a country. Where ways of doubted weight could move a sum by a tenth, and the sum is a five-hundredth of the world's
    or more, the row says what it would come to."""
    out = []
    world = {c: sum(row.get(c, 0) for row in cells.values()) for c in columns}
    for iso in sorted(cells, key=lambda x: known.get(x, {}).get("name", names.get(x, x))):
        k = known.get(iso)
        doubt = {c: tidy(cells[iso][c] + by) for c in cells[iso] if cells[iso][c] > world[c] / 500 and abs(by := (fixed or {}).get((iso, c), 0)) > 0.1 * cells[iso][c]}
        out.append({"id": iso.lower(), "name": k["name"] if k else names.get(iso, iso), **({"doubt": doubt} if doubt else {}), "values": [tidy(cells[iso].get(c, 0)) for c in columns]})
    return [r for r in out if any(r["values"])]


SAID = "The codes of each good are added up. A way whose weight nobody reported adds nothing to the tonnes. Rounded to four or five figures."
ODDS = f" Each way’s dollars a tonne were set against its own of the year before, and where they moved more than {ODD:g} times what the world’s did, the row holds what it would have been at the old price."


def trade(cache: Cache) -> None:
    got, codes, source = flows(cache)
    known = places(cache)
    ids = [g["id"] for g in goods() if "like" not in g]
    named = {g["id"]: g["name"].lower() for g in goods()}
    names = {iso: name for iso, name in codes.values()}
    last = got.filter(pl.col("t") == YEARS[-1])
    odd = doubts(got)
    # What a country's sum would be, each doubted weight taken at the price its way had.
    fixed: dict[str, dict[tuple[str, str], float]] = {"i": {}, "j": {}}
    for (i, j, good), by in odd.items():
        q = last.filter((pl.col("i") == i) & (pl.col("j") == j) & (pl.col("good") == good))["q"][0]
        for side, code in (("i", i), ("j", j)):
            at = (codes[code][0], good)
            fixed[side][at] = fixed[side].get(at, 0) + q * by - q
    for file, side, says, verb in (("world-sent", "i", "What each country sent abroad", "sent abroad"), ("world-brought", "j", "What each country brought in", "brought in")):
        cells: dict[str, dict[str, float]] = {}
        for code, good, q in last.group_by(side, "good", maintain_order=True).agg(pl.col("q").sum()).iter_rows():
            iso = codes[code][0]
            cells.setdefault(iso, {})[good] = cells.get(iso, {}).get(good, 0) + q
        table(file, baci(source, f"Added up over every partner of a country in {YEARS[-1]}. {SAID}{ODDS}"), says, "country", str(YEARS[-1]), [{"key": g, "says": f"{named[g]} {verb}", "unit": "tonnes"} for g in ids], rows_of(cells, ids, known, names, fixed[side]))
    # The world by year: what crossed a border, and what was paid for it.
    for file, col, says, tail, unit in (("world-traded", "q", "What crossed a border", "that crossed a border", "tonnes"), ("world-paid", "v", "What was paid for it", "that crossed a border, in money", "thousand US dollars")):
        sums = {(t, g): v for t, g, v in got.group_by("t", "good", maintain_order=True).agg(pl.col(col).sum()).iter_rows()}
        table(file, baci(source, f"Added up over every way between two countries, by year. {SAID}"), says, "year", f"{YEARS[0]} to {YEARS[-1]}", [{"key": g, "says": f"{named[g]} {tail}", "unit": unit} for g in ids], [{"id": str(y), "name": str(y), "values": [tidy(sums.get((y, g), 0)) for g in ids]} for y in YEARS])
    iso = {c: known_as for c, (known_as, _) in codes.items() if known_as in known}
    two = [{"key": "tonnes", "says": "carried", "unit": "tonnes"}, {"key": "paid", "says": "paid for it", "unit": "thousand US dollars"}]
    path = lambda i, j: f"{known[iso[i]]['name']} to {known[iso[j]]['name']}"  # noqa: E731
    for good in ids:
        mine = [(i, j, q, v) for _, i, j, _, q, v in last.filter((pl.col("good") == good) & (pl.col("q") > 0)).sort("q", descending=True).iter_rows() if i in iso and j in iso and tidy(q)]
        whole = sum(q for _, _, q, _ in mine)
        sums: dict[tuple[int, int], float] = {}
        for i, j, q, _ in mine:
            for at in ((0, i), (1, j)):
                sums[at] = sums.get(at, 0) + q
        seen: dict[tuple[int, int], int] = {}
        rows = []
        for n, (i, j, q, v) in enumerate(mine):
            first = [at for at in ((0, i), (1, j)) if sums[at] >= LEAST * whole and seen.get(at, 0) < FEW]
            for at in ((0, i), (1, j)):
                seen[at] = seen.get(at, 0) + 1
            if n < WAYS or first:
                rows.append({"id": f"{iso[i]}-{iso[j]}".lower(), "name": path(i, j), "in": iso[j].lower(), **({"doubt": {"tonnes": tidy(q * odd[(i, j, good)])}} if tidy(q * odd.get((i, j, good), 0)) >= 1 else {}), "values": [tidy(q), tidy(v)]})
        table(f"ways-{good}", baci(source, f"The {WAYS} heaviest ways in {YEARS[-1]}, and the first {FEW} sellers and buyers of each country with a five-hundredth of the trade. {SAID}{ODDS}"), f"{named[good].capitalize()} between two countries", "way", str(YEARS[-1]), two, rows, good=good)
    # What each country's trade in these goods is mostly worth, whichever good it is.
    kept, seen = [], {}
    for _, i, j, good, q, v in last.filter(pl.col("v") > 0).sort("v", descending=True).iter_rows():
        if i not in iso or j not in iso or not tidy(v):
            continue
        if any(seen.get(at, 0) < 4 for at in ((0, i), (1, j))):
            kept.append({"id": f"{good}-{iso[i]}-{iso[j]}".lower(), "name": path(i, j), "of": next(g["name"] for g in goods() if g["id"] == good), "values": [tidy(q), tidy(v)]})
        for at in ((0, i), (1, j)):
            seen[at] = seen.get(at, 0) + 1
    table("world-ways", baci(source, f"For each country, the four ways in and the four ways out worth most in {YEARS[-1]}, over the goods of the list. {SAID}"), "The ways worth most to each country", "way", str(YEARS[-1]), two, kept)
    with zipfile.ZipFile(source) as z:
        says = {r["code"]: r["description"] for r in pl.read_csv(z.read(next(n for n in z.namelist() if n.startswith("product_codes"))), schema_overrides={"code": pl.Utf8}).iter_rows(named=True)}
    table("world-codes", baci(source, "The descriptions as BACI’s list of products has them, for the codes of the list."), "What each customs code holds", "code", "2022 edition of the Harmonized System", [], [{"id": c, "name": says[c], "in": g["id"], "values": []} for g in goods() if "like" not in g for c in g["hs"]])
    table("world-countries", paper("Admin 0, countries, 1:50m", "Natural Earth", "https://www.naturalearthdata.com/downloads/50m-cultural-vectors/50m-admin-0-countries-2/", "The map’s own edition", None, "Public domain", "Made with Natural Earth", [cache.get("world/ne_50m_admin_0_countries.geojson", PLACES)], "The name and the point it is written at. Some names are written out."), "Countries and territories, each at the point its name is written at", "country", "today", [], [{"id": i.lower(), "name": k["name"], "at": k["at"], "values": []} for i, k in sorted(known.items(), key=lambda x: x[1]["name"])])


def grown(cache: Cache) -> None:
    source = cache.get("world/fao.zip", FAO)
    want = {g["fao"]: g["id"] for g in goods() if "fao" in g}
    name = "Production_Crops_Livestock_E_All_Data_(Normalized).csv"
    out = source.parent / name
    with zipfile.ZipFile(source) as z:
        z.extract(name, source.parent)
    got = (
        pl.scan_csv(out, encoding="utf8-lossy", infer_schema=False)
        .with_columns(pl.col("Item Code (CPC)").str.strip_chars("'").alias("item"), pl.col("Area Code (M49)").str.strip_chars("'").alias("code"))
        .filter(pl.col("item").is_in(list(want)) & (pl.col("Element") == "Production") & (pl.col("Year") == str(YEARS[-1])) & (pl.col("Unit") == "t"))
        .select("code", "Area", "item", pl.col("Value").cast(pl.Float64, strict=False), "Flag")
        .collect()
    )
    out.unlink()
    known = places(cache)
    iso = {k["code"]: i for i, k in known.items() if k["code"] != "-99"}
    ids = [g["id"] for g in goods() if "fao" in g]
    cells: dict[str, dict[str, float]] = {}
    lost: dict[str, float] = {}
    for code, area, item, value, _ in got.iter_rows():
        if value is None:
            continue
        if code not in iso:
            lost[area] = lost.get(area, 0) + value
        else:
            cells.setdefault(iso[code], {})[want[item]] = value
    print("  outside the list of countries:", ", ".join(sorted(lost, key=lambda a: -lost[a])[:45]))
    named = {g["id"]: g["name"].lower() for g in goods()}
    who = paper("FAOSTAT, crops and livestock products", "Food and Agriculture Organization of the United Nations", "https://www.fao.org/faostat/en/#data/QCL", "Bulk file of 31 December 2025", "2025-12-31", "CC BY 4.0", "FAO, FAOSTAT", [source], f"Tonnes made in {YEARS[-1]}, by country, for the crops and foods of the list. FAO’s sums over continents are left out. Rounded to four or five figures.")
    table("world-grown", who, "What each country grew or made", "country", str(YEARS[-1]), [{"key": g, "says": f"{named[g]} grown or made", "unit": "tonnes"} for g in ids], rows_of(cells, ids, known, {}), note="Some countries’ figures are FAO’s own estimates.", blank="FAO has no figure")


PARTS = [trade, grown]
