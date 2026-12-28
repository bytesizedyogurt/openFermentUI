# /// script
# requires-python = ">=3.11"
# dependencies = ["openpyxl", "polars", "pyogrio", "pyshp", "shapely>=2.1", "xlrd"]
# ///
"""The public tables and outlines a plant's chain depends on (src/atlas/chain/tables,
src/atlas/chain/areas; ADR-024).

Run by hand when a source is raised: ``uv run scripts/atlas-chain.py [cache folder] [country[.part] …]``. It fetches public files
once into the cache, reads them, and writes the tables the map imports, each with its paper: title, publisher, address,
edition, terms, credit, hash, the day it was read, and what was done to it. Then it lists every cell a new edition changed;
``pnpm atlas:changed`` names the sentences that changed with them. Its readers join none of openFerment's dependencies.
"""

from __future__ import annotations

import importlib
import json
import sys
from pathlib import Path

from atlas_chain.common import CHANGED, ROOT, Cache

COUNTRIES = ["us", "au", "br", "india", "world", "water"]

if __name__ == "__main__":
    cache = Cache(Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / ".cache" / "atlas-chain")
    for asked in sys.argv[2:] or COUNTRIES:
        name, _, part = asked.partition(".")
        print(asked)
        for read in importlib.import_module(f"atlas_chain.{name}").PARTS:
            if part in ("", read.__name__):
                read(cache)
    kept = cache.folder / "changed.json"
    kept.write_text(json.dumps(CHANGED, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(CHANGED)} cells changed ({kept})" + "".join(f"\n  {c}" for c in CHANGED[:40]))
