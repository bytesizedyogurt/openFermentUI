"""What every reader shares: a file fetched once and hashed, a table with its paper, an outline cut small."""

from __future__ import annotations

import datetime
import functools
import hashlib
import json
import math
import subprocess
from pathlib import Path

import shapely
from shapely.geometry import mapping
from shapely.geometry.base import BaseGeometry

ROOT = Path(__file__).resolve().parents[2]
CHAIN = ROOT / "src" / "atlas" / "chain"
READ = datetime.date.today().isoformat()
#: The map's packed text: a zigzag difference in base 32, the sixth bit saying another letter follows (map/ground.ts).
DIGITS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"

US_GOV = "Public domain: a work of the United States government"


class Cache:
    """Public files kept between runs. A file already there is read again as it stands."""

    def __init__(self, folder: Path) -> None:
        self.folder = folder

    def get(self, name: str, url: str) -> Path:
        at = self.folder / name
        if not at.exists():
            at.parent.mkdir(parents=True, exist_ok=True)
            subprocess.run(["curl", "-sSfL", "--retry", "2", "-o", str(at), url], check=True)
        return at


@functools.cache
def _hash(path: Path, _written: int) -> str:
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def sha256(*paths: Path) -> str:
    """One file's hash, or the hash of several files' hashes in the order they were read."""
    each = [_hash(path, path.stat().st_mtime_ns) for path in paths]
    return each[0] if len(each) == 1 else hashlib.sha256("\n".join(each).encode()).hexdigest()


def paper(title: str, publisher: str, url: str, edition: str, released: str | None, terms: str, credit: str, files: list[Path], changes: str) -> dict:
    return {"title": title, "publisher": publisher, "url": url, "edition": edition, "released": released, "readOn": READ, "terms": terms, "credit": credit, "sha256": sha256(*files), "changes": changes}


#: Every cell that differs from the file it takes the place of: what a new edition changed.
CHANGED: list[str] = []


def _keep(path: Path, body: dict) -> None:
    text = json.dumps(body, ensure_ascii=False, separators=(",", ":"))
    if path.exists():
        before = json.loads(path.read_text(encoding="utf-8"))
        # A day read moves only with what was read.
        if "paper" in before and before["paper"]["sha256"] == body["paper"]["sha256"]:
            body["paper"]["readOn"] = before["paper"]["readOn"]
            text = json.dumps(body, ensure_ascii=False, separators=(",", ":"))
        differ(path.stem, before, body)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text + "\n", encoding="utf-8")
    print(f"  {path.relative_to(ROOT)}  {path.stat().st_size / 1000:.1f} kB")


def differ(name: str, before: dict, after: dict) -> None:
    def cells(t: dict) -> dict:
        keys = [c["key"] for c in t.get("columns", [])]
        return {(r["id"], k): v for r in t.get("rows", []) for k, v in zip(keys, r["values"])}

    was, now = cells(before), cells(after)
    for at in sorted(set(was) | set(now)):
        if was.get(at) != now.get(at) or (at in was) != (at in now):
            CHANGED.append(f"{name}/{at[0]}/{at[1]}: {was.get(at, 'no cell')} → {now.get(at, 'no cell')}")


def table(name: str, paper: dict, says: str, row: str, when: str, columns: list[dict], rows: list[dict], **more: object) -> None:
    for r in rows:
        assert len(r["values"]) == len(columns), (name, r)
        if "at" in r:
            r["at"] = [round(r["at"][0], 3), round(r["at"][1], 3)]
    ids = [r["id"] for r in rows]
    assert len(ids) == len(set(ids)), (name, [i for i in ids if ids.count(i) > 1])
    extra = {k: v for k, v in more.items() if v is not None}
    _keep(CHAIN / "tables" / f"{name}.json", {"paper": paper, "says": says, "row": row, "when": when, **extra, "columns": columns, "rows": rows})


def slug(text: str) -> str:
    out = "".join(c.lower() if c.isalnum() else "-" for c in text)
    while "--" in out:
        out = out.replace("--", "-")
    return out.strip("-")


def number(cell: object) -> float | int | None:
    """A cell as a number, whole where it is whole. What a publisher marks as withheld, or leaves out, is None."""
    if cell is None:
        return None
    if isinstance(cell, str):
        cell = cell.strip().replace(",", "")
        if not cell or not any(c.isdigit() for c in cell):
            return None
        cell = float(cell)
    v = float(cell)  # type: ignore[arg-type]
    return int(v) if v.is_integer() else round(v, 6)


# ── outlines ──────────────────────────────────────────────────────────────

def pack(points: list[tuple[float, float]], step: float) -> str:
    out: list[str] = []
    last = [0, 0]
    before: tuple[int, int] | None = None
    for x, y in points:
        q = (round(x / step), round(y / step))
        if q == before:
            continue
        before = q
        for axis in (0, 1):
            v = q[axis] - last[axis]
            last[axis] = q[axis]
            n = v * 2 if v >= 0 else -v * 2 - 1
            while True:
                n, d = divmod(n, 32)
                out.append(DIGITS[d + (32 if n else 0)])
                if not n:
                    break
    return "".join(out)


def rings(shape: BaseGeometry, step: float, least: float) -> list[str]:
    """The outer edges of a shape, largest first, islands smaller than ``least`` square degrees left out."""
    parts = sorted((p for p in getattr(shape, "geoms", [shape]) if p.geom_type == "Polygon"), key=lambda p: -p.area)
    kept = [p for i, p in enumerate(parts) if i == 0 or p.area >= least]
    return [pack(list(mapping(p)["coordinates"][0]), step) for p in kept]


def middle(shape: BaseGeometry) -> tuple[float, float]:
    """The centre of a shape's largest part."""
    largest = max(getattr(shape, "geoms", [shape]), key=lambda p: p.area)
    c = largest.centroid
    return (c.x, c.y)


def areas(name: str, paper: dict, shapes: list[tuple[str, str, BaseGeometry]], step: float, simple: float = 0, least: float = 0, lines: list[dict] | None = None) -> None:
    """Outlines that share their edges still share them after they are cut simpler."""
    if simple:
        cut = shapely.coverage_simplify([s for _, _, s in shapes], simple)
        shapes = [(i, n, c) for (i, n, _), c in zip(shapes, cut)]
    body = {"paper": paper, "step": step, "areas": [{"id": i, "name": n, "at": [round(v, 3) for v in middle(s)], "rings": rings(s, step, least)} for i, n, s in shapes]}
    if lines:
        body["lines"] = lines
    _keep(CHAIN / "areas" / f"{name}.json", body)


def km(a: tuple[float, float], b: tuple[float, float]) -> float:
    rad = math.radians
    h = math.sin(rad(b[1] - a[1]) / 2) ** 2 + math.cos(rad(a[1])) * math.cos(rad(b[1])) * math.sin(rad(b[0] - a[0]) / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(h))
