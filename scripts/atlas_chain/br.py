"""Two plants of São Paulo. For cane fibre: Brazil's cane, ethanol and trade, from the energy planner's open files. For orange
peel: the country's oranges and the mills' part of them, from the United States' farm service. The towns of both from the
statistics office."""

from __future__ import annotations

import datetime
import io
import re
import subprocess
import zipfile

import openpyxl
import shapefile
from shapely.geometry import shape

from .common import US_GOV, Cache, areas, number, paper, slug, table

PAGE = "https://www.epe.gov.br/pt/publicacoes-dados-abertos/publicacoes/analise-de-conjuntura-dos-biocombustiveis-2025"
FILES = "https://www.epe.gov.br/sites-pt/publicacoes-dados-abertos/publicacoes/PublicacoesArquivos/publicacao-987/"
BY4 = "CC BY 4.0"
EPE = "Empresa de Pesquisa Energética (EPE)"


def sheet(cache: Cache, name: str) -> tuple[list[list], object]:
    source = cache.get("br/epe.xlsx", FILES + "An%C3%A1lise%20de%20Conjuntura%202025%20-%20Dados%20Abertos.xlsx")
    book = openpyxl.load_workbook(source, data_only=True, read_only=True)
    return [[c for c in r if c is not None] for r in book[name].iter_rows(values_only=True)], source


def years(cache: Cache, name: str, since: int) -> tuple[list[list], object]:
    rows, source = sheet(cache, name)
    return [r for r in rows if r and isinstance(r[0], int) and r[0] >= since], source


def who(what: str, source: object, changes: str) -> dict:
    return paper(f"Análise de Conjuntura dos Biocombustíveis, base year 2025, {what}", EPE, PAGE, "August 2026", "2026-08", BY4, EPE, [source], changes)


def made(cache: Cache) -> None:
    got, source = years(cache, "A-13", 2016)
    table(
        "br-ethanol-made", who("open data, chart 13", source, "Anhydrous and hydrous ethanol added up for cane and for corn, by year from 2016, to a million litres."),
        "Ethanol made in Brazil", "year", f"{got[0][0]} to {got[-1][0]}",
        [{"key": "cane", "says": "ethanol made from cane", "unit": "billion litres"}, {"key": "corn", "says": "ethanol made from corn", "unit": "billion litres"}, {"key": "all", "says": "ethanol made", "unit": "billion litres"}],
        [{"id": str(y), "name": str(y), "values": [number(round(ac + hc, 3)), number(round(am + hm, 3)), number(round(t, 3))]} for y, am, ac, hm, hc, t in got], good="ethanol",
    )


def cane(cache: Cache) -> None:
    got, source = years(cache, "A-5", 2016)
    table(
        "br-cane-milled", who("open data, chart 5", source, "Cane milled each year from 2016, to a thousand tonnes."),
        "Cane milled in Brazil", "year", f"{got[0][0]} to {got[-1][0]}", [{"key": "cane", "says": "sugarcane milled", "unit": "million tonnes"}],
        [{"id": str(r[0]), "name": str(r[0]), "values": [number(round(r[1], 3))]} for r in got], good="sugarcane",
    )


def trade(cache: Cache) -> None:
    got, source = years(cache, "A-55", 2014)
    table(
        "br-ethanol-trade", who("open data, chart 55", source, "Both series by year, to a million litres."),
        "Ethanol Brazil sends abroad and brings in", "year", f"{got[0][0]} to {got[-1][0]}",
        [{"key": "sent", "says": "ethanol sent abroad", "unit": "billion litres"}, {"key": "brought", "says": "ethanol brought in", "unit": "billion litres"}],
        [{"id": str(y), "name": str(y), "values": [number(round(out, 3)), number(round(inn, 3))]} for y, out, inn in got], good="ethanol",
    )


#: Where the map writes each country's figure.
AT = {"Coreia do Sul": ("South Korea", (127.8, 36.4)), "EUA": ("United States", (-98.6, 39.8)), "Países Baixos": ("Netherlands", (5.3, 52.2))}


def sent(cache: Cache) -> None:
    source = cache.get("br/epe.pdf", FILES + "NT-EPE-DPG-SDB-2026-05_An%C3%A1lise%20de%20Conjuntura_Ano%20base%202025.pdf")
    text = words(source)
    said = text[text.index("Os principais destinos do etanol exportado foram"):][:420]
    rows = []
    for name, (english, at) in AT.items():
        amount = re.search(rf"{name} \(([\d,]+) milhões", said)
        assert amount, (name, said)
        rows.append({"id": english.lower().replace(" ", "-"), "name": english, "at": list(at), "values": [number(amount[1].replace(",", "."))]})
    table(
        "br-ethanol-sent", who("page 60", source, "The three countries the report names, as its sentence gives them."),
        "Ethanol Brazil sent abroad, the three largest buyers", "country", "2025", [{"key": "sent", "says": "ethanol sent there", "unit": "million litres"}], rows, good="ethanol",
        note="The report names three countries and puts Brazil’s whole export at 1.7 billion litres. The rest it leaves unnamed.",
    )


def words(source: object) -> str:
    return re.sub(r"\s+", " ", subprocess.run(["pdftotext", "-layout", str(source), "-"], check=True, capture_output=True, text=True).stdout)


def months(cache: Cache) -> None:
    rows, source = sheet(cache, "A-14")
    got = [r for r in rows if r and isinstance(r[0], datetime.datetime)][-24:]
    names = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()
    table(
        "br-ethanol-months", who("open data, chart 14", source, "Ethanol from cane and from corn in the last 24 months of the file, to a million litres."),
        "Ethanol made in Brazil each month", "month", f"{names[got[0][0].month - 1]} {got[0][0].year} to {names[got[-1][0].month - 1]} {got[-1][0].year}",
        [{"key": "cane", "says": "ethanol made from cane", "unit": "billion litres"}, {"key": "corn", "says": "ethanol made from corn", "unit": "billion litres"}],
        [{"id": f"{r[0]:%Y-%m}", "name": f"{names[r[0].month - 1]} {r[0].year}", "values": [number(round(r[3], 3)), number(round(r[2], 3))]} for r in got], good="ethanol",
    )


GAIN = "https://apps.fas.usda.gov/newgainapi/api/Report/DownloadReportByFileName?fileName=Biofuels%20Annual_Brasilia_Brazil_BR2025-0030.pdf"


def cellulosic(cache: Cache) -> None:
    source = cache.get("br/gain.pdf", GAIN)
    lines = subprocess.run(["pdftotext", "-layout", str(source), "-"], check=True, capture_output=True, text=True).stdout.splitlines()
    head = next(i for i, ln in enumerate(lines) if "Calendar Year" in ln and "2016" in ln and "2025f" in ln)
    years = re.findall(r"\d{4}f?", lines[head])
    made = re.findall(r"\d+", next(ln for ln in lines[head:] if "cellulosic (a)" in ln))
    assert len(made) == len(years), made
    table(
        "br-cellulosic", paper("Biofuels Annual, Brazil (BR2025-0030), table 11", "USDA Foreign Agricultural Service", GAIN, "30 September 2025", "2025-09-30", US_GOV, "USDA Foreign Agricultural Service", [source], "The row for cellulosic ethanol, 2016 to 2024. The forecast for 2025 is left out."),
        "Cellulosic ethanol made in Brazil", "year", "2016 to 2024", [{"key": "made", "says": "cellulosic ethanol made", "unit": "million litres"}],
        [{"id": y, "name": y, "values": [number(v)]} for y, v in zip(years, made) if not y.endswith("f")], good="ethanol",
    )


MESH = "https://geoftp.ibge.gov.br/organizacao_do_territorio/malhas_territoriais/malhas_municipais/municipio_2025/UFs/"
TOWNS = ("Piracicaba", "Limeira")


def towns(cache: Cache, state: str) -> tuple[dict, object]:
    source = cache.get(f"br/{state.lower()}.zip", f"{MESH}{state}/{state}_Municipios_2025.zip")
    with zipfile.ZipFile(source) as z:
        part = lambda end: io.BytesIO(z.read(next(n for n in z.namelist() if n.lower().endswith(end))))
        read = shapefile.Reader(shp=part(".shp"), shx=part(".shx"), dbf=part(".dbf"), encoding="utf-8")
        return {r.record["NM_MUN"]: (r.record["CD_MUN"], shape(r.shape.__geo_interface__)) for r in read.iterShapeRecords()}, source


def plants(cache: Cache) -> None:
    source = cache.get("br/epe.pdf", FILES + "NT-EPE-DPG-SDB-2026-05_An%C3%A1lise%20de%20Conjuntura_Ano%20base%202025.pdf")
    text = words(source)
    text = text[text.index("O etanol de segunda geração (E2G) é aquele produzido"):][:3600]
    sp, _ = towns(cache, "SP")
    al, _ = towns(cache, "AL")
    find = lambda pattern: number((re.search(pattern, text) or [None, None])[1])
    new = find(r"quatro novas unidades de (\d+) milhões")
    rows = []
    for town, firm, state, shapes, litres in (
        ("Guariba", "Raízen, Bonfim", "running", sp, find(r"Guariba \(SP\)\. Ela possui capacidade nominal de (\d+) milhões")),
        ("Piracicaba", "Raízen, Costa Pinto", "stopped selling in 2025", sp, find(r"Piracicaba \(SP\), com capacidade nominal de (\d+) milhões")),
        ("São Miguel dos Campos", "GranBio", "no such ethanol since 2021/22", al, find(r"GranBio possui uma unidade de produção de E2G de (\d+) milhões")),
        ("Barra Bonita", "Raízen", "being started up", sp, new), ("Morro Agudo", "Raízen", "being started up", sp, new),
        ("Valparaíso", "Raízen", "being built", sp, new), ("Andradina", "Raízen", "being built", sp, new),
    ):
        assert town in text and litres, town
        rows.append({"id": slug(town), "name": town, "of": f"{firm}: {state}", "at": list(shapes[town][1].representative_point().coords[0]), "values": [litres]})
    table(
        "br-cellulosic-plants", who("pages 72 and 73", source, "The seven plants the section names, each with the capacity its sentence gives; the point is one inside the town’s area."),
        "Plants built or being built for ethanol from cane fibre in Brazil", "plant", "2025", [{"key": "capacity", "says": "ethanol a year it is built for", "unit": "million litres"}], rows, measured="a point inside the town’s area", good="ethanol",
        note="The report was closed in August 2026. A company’s own word on when a plant sells can differ.",
    )


def around(cache: Cache) -> None:
    sp, source = towns(cache, "SP")
    for town in TOWNS:
        areas(
            f"br-{slug(town)}", paper("Malha Municipal Digital, São Paulo", "Instituto Brasileiro de Geografia e Estatística (IBGE)", "https://www.ibge.gov.br/geociencias/organizacao-do-territorio/malhas-territoriais/15774-malhas.html", "2025", "2025", BY4, "IBGE", [source], "The plant’s own municipality, edges cut simpler, corners rounded to 0.002 degrees. IBGE gives the mesh under a licence it calls compatible with CC BY 4.0."),
            [(sp[town][0], town, sp[town][1])], 0.002, simple=0.002,
        )


CITRUS = "https://apps.fas.usda.gov/newgainapi/api/Report/DownloadReportByFileName?fileName=Citrus%20Annual_Brasilia_Brazil_BR2025-0052.pdf"


def oranges(cache: Cache) -> None:
    source = cache.get("br/citrus.pdf", CITRUS)
    lines = subprocess.run(["pdftotext", "-layout", "-f", "2", "-l", "2", str(source), "-"], check=True, capture_output=True, text=True).stdout.splitlines()
    begins = re.findall(r"Jul (\d{4})", next(ln for ln in lines if "Market Year Begins" in ln))
    # Two columns a year, the office's own the second of each; the last year has its own alone.
    own = lambda name: [int(v) for v in re.findall(r"\d+", next(ln for ln in lines if ln.startswith(f"{name} (1000 MT)")).split(")", 1)[1])][1::2] + [int(re.findall(r"\d+", next(ln for ln in lines if ln.startswith(f"{name} (1000 MT)")))[-1])]  # noqa: E731
    cells = [own(n) for n in ("Production", "Imports", "Fresh Dom. Consumption", "For Processing")]
    assert len(begins) == 3 and all(len(c) == 3 for c in cells), (begins, cells)
    assert all(crop + brought == fresh + mills for crop, brought, fresh, mills in zip(*cells)), cells
    said = ("", "an estimate", "a forecast")
    table(
        "br-oranges", paper("Citrus Annual, Brazil (BR2025-0052), table 1", "USDA Foreign Agricultural Service", CITRUS, "6 January 2026", "2026-01-06", US_GOV, "USDA Foreign Agricultural Service", [source], "The office’s own column for each of three years, July to June, named by the months they run rather than by the report’s year, which stands one behind."),
        "Oranges grown in Brazil, and where they went", "year", "July 2024 to June 2027",
        [{"key": "crop", "says": "oranges grown", "unit": "thousand tonnes"}, {"key": "brought", "says": "oranges brought in", "unit": "thousand tonnes"}, {"key": "fresh", "says": "oranges eaten fresh", "unit": "thousand tonnes"}, {"key": "mills", "says": "oranges sent to be processed", "unit": "thousand tonnes"}],
        [{"id": f"{y}-{int(y) % 100 + 1}", "name": f"July {y} to June {int(y) + 1}", **({"of": s} if s else {}), "values": [number(c[i]) for c in cells]} for i, (y, s) in enumerate(zip(begins, said))], good="oranges",
        note="The report says there are no official data on how many oranges are eaten, so the split is the office’s estimate.",
    )


PARTS = (made, cane, trade, sent, months, cellulosic, plants, around, oranges)
