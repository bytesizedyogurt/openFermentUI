"""The guidance files stay short, and every path they mention exists."""
from __future__ import annotations

import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
# Every session reads these files, so their length is a cost.
MAX_WORDS = {"CLAUDE.md": 1300, "docs/PROGRESS.md": 1000, "docs/DECISIONS.md": 2500}
PATH = re.compile(r"`((?:docs|core|src|scripts|examples)/[\w./-]+)`")
# Files a person creates, so a fresh clone lacks them.
CREATED_LATER = {"core/.env"}


@pytest.mark.parametrize("name", MAX_WORDS)
def test_guidance_file_is_short(name):
    words = len((ROOT / name).read_text(encoding="utf-8").split())
    assert words <= MAX_WORDS[name], f"{name} has {words} words. Cut it to {MAX_WORDS[name]}."


@pytest.mark.parametrize("name", ["CLAUDE.md", "docs/PROGRESS.md", "README.md"])
def test_paths_in_guidance_exist(name):
    text = (ROOT / name).read_text(encoding="utf-8")
    missing = [p for p in PATH.findall(text) if p not in CREATED_LATER and not (ROOT / p).exists()]
    assert not missing


def test_cited_decisions_exist():
    known = set(re.findall(r"^## (ADR-\d{3})", (ROOT / "docs/DECISIONS.md").read_text(encoding="utf-8"), re.M))
    cited = set()
    for folder in ("core/openferment_core", "src", "docs/api"):
        for path in (ROOT / folder).rglob("*"):
            if path.suffix in {".py", ".ts", ".tsx", ".md"}:
                cited |= set(re.findall(r"ADR-\d{3}", path.read_text(encoding="utf-8")))
    assert cited <= known, sorted(cited - known)
