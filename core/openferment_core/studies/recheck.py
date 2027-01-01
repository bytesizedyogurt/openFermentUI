"""Results that used a record which has since changed.

A result's basis names each record it used and the value it took. That value is
set against the record as its newest review decision leaves it (`biorepo.latest`).
A result that reads an affected result is affected too. Nothing is saved or
computed again.
"""
from __future__ import annotations

from collections import Counter
from collections.abc import Iterator, Mapping, Sequence
from datetime import UTC, datetime
from typing import Any

from .. import artifacts, biorepo, project_state, units
from ..engine import runs as _runs
from ..models import BasisInput, ComputedBasis, EngineRun, StudyComparison
from . import comparisons as _comparisons
from . import runbooks as _runbooks

NO_CONVERSION = "The two units do not convert"
ZERO_USED = "The value used was zero"
AS_TEXT = "The value is kept as text"
# `units.quantity_equals` tolerance, in percent: absorbs the rounding of a unit conversion.
SAME_PCT = 1e-6
# A pureOS train binds a record of these fields as a share, the percentage over PER_CENT, and in one
# case as one less that share, which its note says with ONE_LESS. All three repeat pureos/train_spec.py,
# which studies/ may not import; a test holds them equal.
PERCENT_FIELDS = ("step_recovery", "product_purity", "cake_moisture", "disruption_protein_yield")
PER_CENT = 100.0  # per cent in one
ONE_LESS = "then one less it"


def _uses(inputs: Sequence[BasisInput]) -> Iterator[tuple[str, BasisInput | None, int]]:
    """(record id, the input holding its value, records sharing that value) for each record a basis names."""
    named = {i.name: i for i in inputs}
    records = [i for i in inputs if i.source.kind == "record" and i.source.id]
    sharing = Counter(i.name for i in records)
    for i in records:
        if i.unit or i.value != i.source.id:
            yield i.source.id, i, 1
            continue
        # `params.basis_inputs` writes the record's id here and the number in the sibling input.
        sibling = named.get(i.name.removesuffix(" record"))
        if sibling is None:
            # A vessel design of one batch volume drops V_max, so it used none of the record.
            continue
        n = sharing[i.name]
        yield i.source.id, sibling if n == 1 else None, n


def _as_recorded(record: Mapping[str, Any], held: BasisInput) -> tuple[float | str, str]:
    """The value used, in the record's terms."""
    if record["field"] in PERCENT_FIELDS and not held.unit and isinstance(held.value, float):
        share = 1 - held.value if ONE_LESS in (held.source.note or "") else held.value
        return share * PER_CENT, record["unit"]
    return held.value, held.unit


def _value(record: Mapping[str, Any]) -> float | str:
    return record["value"] if record["value"] is not None else record["value_text"]


def _second(when: datetime) -> datetime:
    """A decision's time, cut to the second as a result's is."""
    return when.astimezone(UTC).replace(microsecond=0)


def _stood(record: Mapping[str, Any], at: datetime) -> tuple[float | str, str]:
    """The record's value and unit at `at`: as the last decision by then left it, or as extracted."""
    versions = [*record["earlier"], record]
    by_then = [v for v in versions if _second(v["created_at"]) <= at]
    if by_then:
        return _value(by_then[-1]), by_then[-1]["unit"] or ""
    extracted = versions[0]["body"]["candidate"]
    return extracted["value"], extracted["unit"]


def _against(record: Mapping[str, Any], used: float | str | None, unit: str, n: int) -> dict[str, Any] | None:
    """One used value set against the record now; None when they agree and the record stands.
    `change` is a share of the used value. A temperature has a `difference` in its unit."""
    rejected = record["status"] == "rejected"
    now = _value(record)
    now_unit = record["unit"] or ""
    same, reason, change, difference, size = False, None, None, None, None
    if used is None:
        reason = f"The result stores one value for its {n} records"
    elif isinstance(used, str) or isinstance(now, str):
        same = str(used) == str(now)
        reason = None if rejected else AS_TEXT
    else:
        try:
            if unit != now_unit:
                used, unit = units.convert(used, unit, now_unit), now_unit
        except units.UnitError as e:
            reason = None if rejected else e.reason or NO_CONVERSION
        else:
            # Equal numbers first: `quantity_equals` is false for a unit the tables lack.
            same = used == now or units.quantity_equals((used, unit), (now, now_unit), SAME_PCT)
            if rejected or same:
                pass
            elif units.family(now_unit) == "temp":
                difference = now - used
                kelvin = units.convert(used, now_unit, "K")
                size = abs(units.convert(now, now_unit, "K") - kelvin) / abs(kelvin) if kelvin else float("inf")
            elif used == 0:
                reason = ZERO_USED
            else:
                change = (now - used) / abs(used)
                size = abs(change)
    if same and not rejected:
        return None
    return {"used": used, "usedUnit": unit, "now": None if rejected else now, "unit": now_unit,
            "rejected": rejected, "change": change, "difference": difference, "reason": reason, "size": size}


def _reached(start: set[str], readers: Mapping[str, set[str]]) -> set[str]:
    """`start` and every result that reads one of them, directly or through another."""
    seen, todo = set(start), list(start)
    while todo:
        new = readers.get(todo.pop(), set()) - seen
        seen |= new
        todo += new
    return seen


def _order(row: Mapping[str, Any]) -> tuple[Any, ...]:
    """Rejected first, then the larger change, then rows with no change."""
    size = row["size"]
    group = 0 if row["rejected"] else 1 if size is not None else 2
    return group, -(size or 0), row["recordId"], str(row["used"])


def rows(latest: Mapping[str, Mapping[str, Any]], bases: Sequence[ComputedBasis], runs: Sequence[EngineRun],
         comparisons: Sequence[StudyComparison], runbooks: Sequence[Mapping[str, Any]]) -> list[dict[str, Any]]:
    """One row per changed record and distinct used value, with what it reached."""
    readers: dict[str, set[str]] = {}
    found: dict[tuple[Any, ...], tuple[dict[str, Any], set[str]]] = {}
    for base in bases:
        for i in base.inputs:
            if i.source.kind == "artifact" and i.source.id:
                readers.setdefault(i.source.id, set()).add(base.artifactId)
        for rid, held, n in _uses(base.inputs):
            record = latest.get(rid)
            if record is None:
                continue
            used, unit = (None, "") if held is None else _as_recorded(record, held)
            row = _against(record, used, unit, n)
            if row is None:
                continue
            # With no used value, the record as it stood when the result was made is set against it now.
            if (used is None and not row["rejected"]
                    and _against(record, *_stood(record, datetime.fromisoformat(base.at)), 1) is None):
                continue
            decided = _second(record["created_at"])
            decision = record["body"]["decision"]
            row |= {"recordId": rid, "documentId": record["document_id"], "field": record["field"],
                    "rejectReason": decision.get("rejectReason"), "reviewer": decision.get("reviewer"),
                    "decidedAt": decided.isoformat().replace("+00:00", "Z")}
            shown = f"{row['used']:.12g}" if isinstance(row["used"], float) else row["used"]
            found.setdefault((rid, shown, row["usedUnit"], row["reason"]), (row, set()))[1].add(base.artifactId)

    named_above = {x.artifactId for x in (*runs, *comparisons)}
    out = []
    for row, direct in found.values():
        affected = _reached(direct, readers)
        row["runs"] = [r.id for r in runs if r.artifactId in affected]
        row["comparisons"] = [c.id for c in comparisons if c.artifactId in affected]
        row["results"] = [b.artifactId for b in bases if b.artifactId in affected - named_above]
        row["runbooks"] = [
            {"id": b["id"], "title": b["title"], "lockedAt": b.get("lockedAt")} for b in runbooks
            if any(p.get("artifactId") in affected or row["recordId"] in (p.get("recordIds") or [])
                   for p in b.get("predictions") or [])]
        out.append(row)
    out.sort(key=_order)
    for row in out:
        del row["size"]
    return out


def listed() -> list[dict[str, Any]]:
    """The current project's rows. With nothing decided, no artifact is read."""
    latest = biorepo.latest()
    if not latest:
        return []
    state = project_state.load()
    books = [_runbooks._laid(b, state["runbookLocks"]) for b in state["runbooks"]]
    return rows(latest, artifacts.bases(), _runs.listed(), _comparisons.listed(), books)
