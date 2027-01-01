"""biorepo.write — one write function and its refusals (§7.1–7.2).

Every rule that keeps a bad decision out of the project's decisions has a test that
presents that decision and reads the refusal's rule. Then the paths a good decision
takes: a candidate a reviewer accepted or rejected is copied alongside the decision, a
rejection reaches Witness as a false positive, and an accepted record survives a later
extraction run that drops it. Offline: the papers are fictional documents linked to the
test's project, the candidates the rules are tried on are planted in the project's
extraction rows with the structure anchoring reads (a range the source states, a
recorded absence), the structural JATS fixture stands in for T5's text, and the model
call is stubbed.
"""
from __future__ import annotations

import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, func, select

from openferment_core import biorepo, db, extract, projects, witness
from openferment_core.db import models as t
from openferment_core.api import app
from openferment_core.literature import kit
from openferment_core.units import to_si

from conftest import structural_passages
from openferment_core.models import (
    BioRepo,
    Candidate,
    ExtractResponse,
    FetchedSection,
    Overlay,
    Quantity,
    ReviewDecision,
    Usage,
)

REPO_ROOT = Path(__file__).parent.parent.parent

# The extractor found a titre in T5's table, a new candidate.
NEW_TITRE = {
    "candidates": [
        {
            "sectionId": "t1", "field": "titer_secreted", "value": 7, "unit": "mg L-1",
            "quote": "Placeholder A | 7 | mg L-1", "isPrimary": True, "confidence": 0.8,
        }
    ]
}


# The candidates the rules are tried on, by paper, each with what anchoring
# reads: the sentence, its value and unit, and what was recorded about the
# value. Fictional, like the papers.
PLANTED: dict[str, list[dict]] = {
    "T5": [
        # The source states a range, 7-10 days; the value is its midpoint.
        {"id": "cl1-T5-00000001", "field": "time_to_colony", "value": 8.5, "unit": "d",
         "quote": "colonies appear on selection in 7–10 days for strain ab12", "range": {"low": 7, "high": 10}},
        {"id": "cl1-T5-00000003", "field": "time_to_colony", "value": 17.5, "unit": "d",
         "quote": "versus 15–20 days for strain cd34", "range": {"low": 15, "high": 20}},
    ],
    # 0.015 g/L, which the paper wrote as "15 mg/L".
    "T2": [{"id": "cl1-T2-00000001", "field": "titer_secreted", "value": 0.015, "unit": "g L⁻¹",
            "quote": "reaching a maximum of 15 mg/L"}],
    # A recorded absence: value 0, and no digit in the sentence.
    "T3": [{"id": "cl1-T3-00000003", "field": "secreted_fraction", "value": 0, "unit": "% of total expressed",
            "quote": "the knockout strain hardly secreted any product at all and kept it in the cells",
            "negativeResult": True}],
    # A rate of 0.24 h-1 read off "0.12 h-1": arithmetic the sentence did not do.
    "T4": [{"id": "cl1-T4-00000001", "field": "growth_rate_mu", "value": 0.24, "unit": "h⁻¹",
            "quote": "a specific growth rate of 0.12 h-1 in the first phase"}],
    # On a paper the project does not hold.
    "T9": [{"id": "cl1-T9-00000001", "field": "final_biomass_density", "value": 3, "unit": "g L⁻¹",
            "quote": "the biomass reached 3 g/L by the end of the run"}],
}
# The documents the project has; T9 is not one of them.
LINKED = ("T5", "T2", "T3", "T4")

HELD: dict[str, list[dict]] = {}


@pytest.fixture(autouse=True)
def _offline(monkeypatch, tmp_path, held_documents):
    monkeypatch.setenv("OPENFERMENT_FIXTURES", "1")
    monkeypatch.setattr(extract, "FIXTURE_DIR", tmp_path / "no-saved-responses")
    global HELD
    HELD = held_documents
    for paper_id in LINKED:
        db.run(kit._link(projects.current(), paper_id, {}, "test"))


def planted(record_id: str) -> dict:
    """The candidate a test decides on, planted with the rest of its paper's
    in the project's extraction row, as it was planted."""
    paper_id = record_id.split("-")[1]
    rows = PLANTED[paper_id]
    if extract.cached(paper_id) is None:
        candidates = []
        for row in rows:
            sv, su = to_si(row["value"], row["unit"])
            candidates.append(Candidate(paperId=paper_id, sectionId="s1", si=Quantity(value=sv, unit=su),
                                        confidence=0.8, **row))
        extract._persist(ExtractResponse(paperId=paper_id, extractedAt="2026-09-14T12:00:00Z",
                                         candidates=candidates, audit=[], usage=Usage(), calls=0))
    return next(r for r in rows if r["id"] == record_id)


def decision_rows() -> list[dict]:
    """The project's decision rows, in the order made."""

    async def read() -> list[dict]:
        async with db.session() as s:
            q = select(t.decisions.c.body).where(t.decisions.c.project_id == projects.current())
            return list((await s.execute(q.order_by(t.decisions.c.seq))).scalars())

    return db.run(read())


def nothing_decided() -> bool:
    return decision_rows() == []


def drop_candidates() -> None:
    """Every candidate row of the project goes, as a later extraction run
    replaces them."""

    async def drop() -> None:
        async with db.session() as s:
            await s.execute(delete(t.candidates).where(t.candidates.c.project_id == projects.current()))

    db.run(drop())


def fetch_t5():
    # The structural fixture's sections, and the passage the planted T5 records
    # cite, which holds their quotes as a saved candidate's paper does: a plain
    # accept anchors the record's own quote again (round 3 of H3-01).
    said = ", ".join(row["quote"] for row in PLANTED["T5"])
    HELD["T5"] = [
        {**p, "text": f"{p['text']} In our hands {said}."} if p["id"] == "s1" else p for p in structural_passages()
    ]


def extract_t5(monkeypatch):
    fetch_t5()
    monkeypatch.setattr(extract, "call_model", lambda *_: (NEW_TITRE, extract.Usage()))
    return extract.extract_paper("T5")


def decision(record_id: str, status: str = "verified", **overrides) -> ReviewDecision:
    base = dict(
        status=status,
        provenance="curated",
        reviewer="sean",
        recordId=record_id,
        at="2026-09-14T12:00:00Z",
    )
    base.update(overrides)
    return ReviewDecision(**base)


def fetch_saying(paper_id: str, record_id: str, sentence: str) -> None:
    """A held document whose passage says this, under the passage id the
    record cites. Used where the test is about the anchoring rules and not
    about the kit."""
    planted(record_id)
    HELD[paper_id] = [FetchedSection(id="s1", heading="Results", text=sentence).model_dump()]


def unfetched_record() -> str:
    """A candidate on a document the project has and this test has not fetched the text of."""
    return planted("cl1-T2-00000001")["id"]


def unheld_record() -> str:
    """A candidate on a paper the project does not hold."""
    return planted("cl1-T9-00000001")["id"]


# ── the file ───────────────────────────────────────────────────────────


def test_a_project_nobody_has_decided_in_is_an_empty_repository():
    assert biorepo.read() == BioRepo()
    assert biorepo.decisions() == {} and biorepo.records() == []


def test_the_committed_file_is_the_model_and_starts_empty():
    raw = json.loads((REPO_ROOT / "core" / "data" / "biorepo.json").read_text(encoding="utf-8"))
    assert list(raw) == ["version", "decisions", "records"]
    assert BioRepo.model_validate(raw).version == 1


# ── the four refusals ──────────────────────────────────────────────────


def test_refuses_a_record_that_resolves_to_nothing():
    with pytest.raises(biorepo.WriteRefused) as caught:
        biorepo.write(decision("cl1-T5-0000dead", "rejected"))
    assert caught.value.rule == "record"
    assert nothing_decided(), "a refusal writes nothing"


@pytest.mark.parametrize("reviewer", [None, "", "   "])
def test_refuses_an_empty_reviewer(reviewer):
    with pytest.raises(biorepo.WriteRefused) as caught:
        biorepo.write(decision(unfetched_record(), "rejected", reviewer=reviewer))
    assert caught.value.rule == "reviewer"


def test_refuses_a_promotion_on_a_paper_with_no_full_text():
    rid = unfetched_record()
    with pytest.raises(biorepo.WriteRefused) as caught:
        biorepo.write(decision(rid, "verified"))
    assert caught.value.rule == "fulltext"
    # A rejection needs no text: it is not claiming the paper said anything.
    stored = biorepo.write(decision(rid, "rejected", rejectReason="duplicate of another record"))
    assert stored.status == "rejected" and biorepo.decisions()[rid] == stored


def test_refuses_a_promotion_whose_quote_fails_anchoring():
    fetch_t5()
    planted("cl1-T5-00000001")
    with pytest.raises(biorepo.WriteRefused) as caught:
        biorepo.write(decision("cl1-T5-00000001", "verified", quote="a sentence the paper never wrote"))
    assert caught.value.rule == "quote" and "rule 'quote'" in str(caught.value)


def test_gold_needs_a_quote_that_anchors_its_own_will_not_do_here():
    # The candidate's quote is about colonies; the structural fixture standing
    # in for T5's text says nothing about the kind. Gold means "this sentence
    # in this paper says this number", so without one, it is refused.
    HELD["T5"] = structural_passages()
    planted("cl1-T5-00000001")
    with pytest.raises(biorepo.WriteRefused) as caught:
        biorepo.write(decision("cl1-T5-00000001", "verified", provenance="gold", gold=Quantity(value=8.5, unit="d")))
    assert caught.value.rule == "quote"


def test_refuses_any_decision_on_a_paper_the_project_does_not_hold():
    # A decision is based on a text a reader can look up: for a rejection as
    # much as a promotion.
    rid = unheld_record()
    for status in ("rejected", "verified"):
        with pytest.raises(biorepo.WriteRefused) as caught:
            biorepo.write(decision(rid, status, rejectReason="x"))
        assert caught.value.rule == "paper"
    assert nothing_decided()


def test_refuses_a_typed_value_whose_unit_does_not_convert():
    # §2.4 rule 4 for what a reviewer typed: a unit that does not normalise,
    # or one of another family than the field's, is refused. Status does not
    # matter.
    fetch_t5()
    planted("cl1-T5-00000001")
    for status in ("verified", "unverified"):
        with pytest.raises(biorepo.WriteRefused) as caught:
            biorepo.write(decision("cl1-T5-00000001", status, corrected=Quantity(value=8.5, unit="furlongs")))
        assert caught.value.rule == "unit", status
    with pytest.raises(biorepo.WriteRefused) as caught:
        biorepo.write(decision("cl1-T5-00000001", "verified", corrected=Quantity(value=8.5, unit="g/L")))
    assert caught.value.rule == "unit"
    # In a unit of the field AND in the record's sentence (a typed number
    # anchors like any other), it is stored — with the correction.
    rec = planted("cl1-T5-00000001")
    fetch_saying("T5", "cl1-T5-00000001", f"In our hands, {rec['quote']}.")
    stored = biorepo.write(decision("cl1-T5-00000001", "verified", corrected=Quantity(value=7, unit="d")))
    assert stored.corrected == Quantity(value=7, unit="d")


def test_both_typed_values_are_unit_checked_not_just_the_first():
    # A decision may have a gold value AND a correction. Rule 4 applies to
    # each: a correction in the field's unit does not launder a gold in
    # another, and the other way round. The message names which one failed.
    fetch_t5()
    planted("cl1-T5-00000001")
    with pytest.raises(biorepo.WriteRefused) as caught:
        biorepo.write(decision("cl1-T5-00000001", "verified", provenance="gold",
                               gold=Quantity(value=9, unit="furlongs"), corrected=Quantity(value=9, unit="d")))
    assert caught.value.rule == "unit" and "gold" in caught.value.why
    with pytest.raises(biorepo.WriteRefused) as caught:
        biorepo.write(decision("cl1-T5-00000001", "verified", provenance="gold",
                               gold=Quantity(value=9, unit="d"), corrected=Quantity(value=9, unit="furlongs")))
    assert caught.value.rule == "unit" and "corrected" in caught.value.why
    assert nothing_decided()


def test_refuses_gold_that_is_not_verified():
    fetch_t5()
    planted("cl1-T5-00000001")
    with pytest.raises(biorepo.WriteRefused) as caught:
        biorepo.write(decision("cl1-T5-00000001", "unverified", provenance="gold", gold=Quantity(value=8.5, unit="d")))
    assert caught.value.rule == "status"


# ── what a good decision does ──────────────────────────────────────────


def test_accept_without_a_quote_proceeds_on_a_fetched_paper():
    # A plain accept places the record's own number on the record's own quote
    # (round 3 of H3-01), so the paper's text holds that quote here.
    fetch_saying("T5", "cl1-T5-00000001",
                 "Results. In our hands colonies appear on selection in 7–10 days for strain ab12 on plates.")
    stored = biorepo.write(decision("cl1-T5-00000001", "verified"))
    assert stored.quote is None and stored.status == "verified", "the decision is kept as sent"
    assert biorepo.read().decisions["cl1-T5-00000001"] == stored
    assert [c.id for c in biorepo.read().records] == ["cl1-T5-00000001"], "the candidate is kept beside its decision"


def test_a_plain_accept_on_a_record_whose_quote_the_paper_does_not_hold_is_refused():
    # The record's own quote is anchored again on a plain accept: a record
    # whose quote is nowhere in the paper's text promotes nothing.
    HELD["T5"] = structural_passages()
    planted("cl1-T5-00000001")
    for dry_run in (True, False):
        with pytest.raises(biorepo.WriteRefused) as refused:
            biorepo.write(decision("cl1-T5-00000001", "verified"), dry_run=dry_run)
        assert refused.value.rule == "quote" and "rule 'quote'" in refused.value.why
    assert biorepo.decisions() == {}


def test_gold_on_a_candidate_anchors_on_its_quote_and_keeps_both(monkeypatch):
    extract_t5(monkeypatch)
    stored = biorepo.write(
        decision("cl1-T5-276fbb61", "verified", provenance="gold", gold=Quantity(value=7, unit="mg L⁻¹"))
    )
    # The candidate's own quote and section were copied onto the decision,
    # so `check:biorepo`'s "every gold decision has a quote" holds by
    # construction.
    assert stored.quote == "Placeholder A | 7 | mg L-1" and stored.sectionId == "t1"
    repo = biorepo.read()
    assert [c.id for c in repo.records] == ["cl1-T5-276fbb61"]
    assert repo.records[0].status == "unverified", "the copy is the candidate; the decision is the authority"


def test_a_rejected_candidate_is_a_false_positive_in_the_run(monkeypatch):
    extract_t5(monkeypatch)
    biorepo.write(decision("cl1-T5-276fbb61", "rejected", rejectReason="a placeholder row, not a measurement"))
    runs = witness.runs()
    assert [fp.id for fp in runs[0].falsePositives] == ["cl1-T5-276fbb61"]
    fp = runs[0].falsePositives[0]
    assert fp.field == "titer_secreted" and fp.extracted == Quantity(value=7, unit="mg L⁻¹")
    assert fp.note == "a placeholder row, not a measurement"
    # Still in the overlay's candidates, with its decision alongside it, so the
    # browser can show what was decided rather than a hole.
    overlay = Overlay.model_validate(TestClient(app).get("/api/biorepo/overlay").json())
    assert [c.id for c in overlay.candidates] == ["cl1-T5-276fbb61"]
    assert overlay.records["cl1-T5-276fbb61"].status == "rejected"


def test_a_decided_candidate_outlives_its_extraction(monkeypatch):
    extract_t5(monkeypatch)
    biorepo.write(decision("cl1-T5-276fbb61", "verified"))
    drop_candidates()
    # No run — the extraction is gone — but the record is still a record, saved
    # with its decision, and a later decision about it still resolves.
    assert witness.runs() == []
    assert [c.id for c in biorepo.records()] == ["cl1-T5-276fbb61"]
    again = biorepo.write(decision("cl1-T5-276fbb61", "rejected", rejectReason="on reflection, a placeholder"))
    assert again.status == "rejected" and len(biorepo.read().records) == 1


def test_a_decision_is_kept_as_sent_one_row_each_signed_by_its_reviewer():
    fetch_t5()
    planted("cl1-T5-00000001")
    biorepo.write(decision("cl1-T5-00000001", "verified"))
    [row] = decision_rows()
    assert row["recordId"] == "cl1-T5-00000001" and list(biorepo.decisions()) == ["cl1-T5-00000001"]
    assert "quote" not in row, "None is left out, not written as null"

    async def signed() -> list[str]:
        async with db.session() as s:
            return list((await s.execute(select(t.decisions.c.created_by))).scalars())

    assert db.run(signed()) == ["sean"]


def test_every_decision_and_every_undo_stays_a_row_and_the_newest_holds():
    fetch_t5()
    planted("cl1-T5-00000001")
    biorepo.write(decision("cl1-T5-00000001", "verified"))
    biorepo.write(decision("cl1-T5-00000001", "rejected", rejectReason="on reflection"))
    biorepo.write(decision("cl1-T5-00000001", "unverified", provenance="unverified"))
    assert [r["status"] for r in decision_rows()] == ["verified", "rejected", "unverified"]
    assert "cl1-T5-00000001" not in biorepo.decisions()

    async def count() -> int:
        async with db.session() as s:
            return (await s.execute(select(func.count()).select_from(t.decisions))).scalar_one()

    assert db.run(count()) == 3


def test_two_decisions_then_undo_are_two_undone_rows(client):
    fetch_t5()
    planted("cl1-T5-00000001")
    biorepo.write(decision("cl1-T5-00000001", "verified"))
    biorepo.write(decision("cl1-T5-00000001", "rejected", rejectReason="on reflection"))
    biorepo.write(decision("cl1-T5-00000001", "unverified", provenance="unverified",
                           reviewer="avery", at="2026-09-15T08:00:00Z"))
    rows = client.get("/api/biorepo/decisions").json()
    assert [r["decision"]["status"] for r in rows] == ["verified", "rejected"]
    assert rows[0]["seq"] < rows[1]["seq"]
    assert [(r["undoneAt"], r["undoneBy"]) for r in rows] == [("2026-09-15T08:00:00Z", "avery")] * 2
    assert [r["record"]["id"] for r in rows] == ["cl1-T5-00000001"] * 2

    biorepo.write(decision("cl1-T5-00000001", "verified"))
    again = biorepo.decision_log()
    assert [r.decision.status for r in again] == ["verified", "rejected", "verified"]
    assert [r.undoneBy for r in again] == ["avery", "avery", None]
    assert again[-1].undoneAt is None


def test_each_decision_leaves_the_record_as_the_next_version_of_its_row():
    # Alpha 2.1: `openferment.records` was written by no code. Each decision
    # now writes the record as it leaves it, and an undo the candidate as
    # extracted; the newest version is the record as it is.
    fetch_t5()
    planted("cl1-T5-00000001")
    biorepo.write(decision("cl1-T5-00000001", "verified"))
    biorepo.write(decision("cl1-T5-00000001", "rejected", rejectReason="on reflection"))
    biorepo.write(decision("cl1-T5-00000001", "unverified", provenance="unverified"))
    rows = biorepo.versions("cl1-T5-00000001")
    assert [(r["version"], r["status"], r["provenance"]) for r in rows] == [
        (1, "verified", "verified"), (2, "rejected", "unverified"),
        (3, "unverified", "unverified")]
    first = rows[0]
    held = first["body"]["candidate"]
    assert first["document_id"] == "T5" and first["quote"]
    assert (first["field"], first["value"], first["unit"], first["quote"]) == (
        held["field"], held["value"], held["unit"], held["quote"])
    assert first["created_by"] == "sean" and first["body"]["decision"]["status"] == "verified"
    assert biorepo.versions("cl1-T5-99999999") == [], "a record nobody decided has no row"


# ── the endpoint ───────────────────────────────────────────────────────


@pytest.fixture
def client():
    return TestClient(app)


def test_decisions_endpoint_stores_or_refuses_with_the_rule(client):
    rid = unfetched_record()
    ok = client.post("/api/biorepo/decisions", json=decision(rid, "rejected", rejectReason="x").model_dump())
    assert ok.status_code == 200 and ok.json()["recordId"] == rid

    bad = client.post("/api/biorepo/decisions", json=decision("cl1-T5-0000dead", "rejected").model_dump())
    assert bad.status_code == 422 and bad.json()["detail"].startswith("record:")

    empty = client.post("/api/biorepo/decisions", json=decision(rid, "rejected", reviewer="").model_dump())
    assert empty.status_code == 422 and empty.json()["detail"].startswith("reviewer:")


# ── the structure recorded about a value  ───────────
#
# `write` builds the raw dict anchoring reads. Until F1.3 it passed the
# value, the unit and the quote and nothing else, so a promotion on a record
# whose source states a range met a midpoint that is not in the sentence.


def test_gold_on_a_record_whose_source_states_a_range_anchors_on_that_range():
    # The source states 7-10 days, and the value is its midpoint.
    rec = planted("cl1-T5-00000001")
    assert rec["range"] == {"low": 7, "high": 10} and rec["value"] == 8.5
    fetch_saying("T5", "cl1-T5-00000001", f"In our hands, {rec['quote']}.")
    stored = biorepo.write(
        decision("cl1-T5-00000001", "verified", provenance="gold", gold=Quantity(value=8.5, unit="d"))
    )
    assert stored.status == "verified"
    assert biorepo.decisions()["cl1-T5-00000001"].quote == rec["quote"]


def test_gold_on_a_record_the_paper_wrote_in_another_unit_anchors():
    # 0.015 g/L; the paper wrote "a maximum of 15 mg/L".
    rec = planted("cl1-T2-00000001")
    assert rec["value"] == 0.015 and rec.get("range") is None
    fetch_saying("T2", "cl1-T2-00000001", f"Secretion improved, {rec['quote']}.")
    stored = biorepo.write(
        decision("cl1-T2-00000001", "verified", provenance="gold", gold=Quantity(value=0.015, unit="g L\u207b\u00b9"))
    )
    assert stored.status == "verified"


def test_gold_on_a_recorded_absence_reads_its_zero_from_the_sentence():
    # Value 0, negativeResult, and a quote with no digit anywhere in it — the
    # negation rule is the only thing that can anchor it.
    rec = planted("cl1-T3-00000003")
    assert rec["value"] == 0 and rec["negativeResult"] is True
    assert not any(ch.isdigit() for ch in rec["quote"])
    fetch_saying("T3", "cl1-T3-00000003", f"Even after prolonged incubation, {rec['quote']}.")
    stored = biorepo.write(decision("cl1-T3-00000003", "verified", provenance="gold",
                                    gold=Quantity(value=0, unit="% of total expressed")))
    assert stored.status == "verified"


def test_gold_on_a_value_derived_from_the_quote_still_refuses_with_a_reason():
    # A rate of 0.24 h-1 read off "0.12 h-1". Doubling is arithmetic the
    # sentence did not do, and no recorded structure licenses it — the
    # reviewer is told to edit the value or record the derivation.
    rec = planted("cl1-T4-00000001")
    fetch_saying("T4", "cl1-T4-00000001", f"The particle was {rec['quote']}.")
    with pytest.raises(biorepo.WriteRefused) as caught:
        biorepo.write(decision("cl1-T4-00000001", "verified", provenance="gold", gold=Quantity(value=0.24, unit="h⁻¹")))
    assert caught.value.rule == "quote"
    assert "derived from the quote" in caught.value.why


def test_a_verified_decision_labelled_gold_with_no_gold_value_is_kept_and_served_verified():
    """Bug hunt P-02: only the gold value makes a record gold; the label a request carries
    is the browser's, and the service computes the class."""
    fetch_t5()
    planted("cl1-T5-00000003")
    stored = biorepo.write(decision("cl1-T5-00000003", "verified", provenance="gold"))
    assert stored.status == "verified" and stored.provenance == "verified" and stored.gold is None
    assert biorepo.provenance_of(decision("cl1-T5-00000003", "verified", provenance="gold")) == "verified"


# ── the check the browser asks before the keystroke (F1.5) ─────────────


def test_a_dry_run_answers_the_same_and_writes_nothing():
    fetch_t5()
    planted("cl1-T5-00000003")
    good = decision("cl1-T5-00000003", "verified")
    assert biorepo.write(good, dry_run=True).status == "verified"
    assert nothing_decided(), "a dry run is a question, not a decision"
    with pytest.raises(biorepo.WriteRefused) as caught:
        biorepo.write(decision(unfetched_record(), "verified"), dry_run=True)
    assert caught.value.rule == "fulltext"
    assert nothing_decided()
    # And the real write still stores it.
    biorepo.write(good)
    assert "cl1-T5-00000003" in biorepo.decisions()


def test_the_check_endpoint_answers_ok_or_the_rule(client):
    fetch_t5()
    planted("cl1-T5-00000003")
    ok = client.post("/api/biorepo/check", json=decision("cl1-T5-00000003", "verified").model_dump()).json()
    assert ok == {"ok": True, "rule": None, "why": None}
    bad = client.post(
        "/api/biorepo/check",
        json=decision(unfetched_record(), "verified").model_dump(),
    )
    assert bad.status_code == 200, "a refusal is an answer, not an error"
    assert bad.json()["ok"] is False and bad.json()["rule"] == "fulltext"
    assert "does not have" in bad.json()["why"]
    assert biorepo.decisions() == {}, "asking must never write"


# ── a decision is signed by a person  ─────────────────


@pytest.mark.parametrize("name", ["you", "me", "Reviewer", "USER", "test", "x", " "])
def test_refuses_a_reviewer_who_is_not_a_person(name):
    # "A verified record is one a named reviewer promoted against a quote in
    # the paper's own text." A record signed 'you' is signed by nobody, and
    # the decisions are the record of who decided what.
    fetch_t5()
    planted("cl1-T5-00000003")
    with pytest.raises(biorepo.WriteRefused) as caught:
        biorepo.write(decision("cl1-T5-00000003", "verified", reviewer=name))
    assert caught.value.rule == "reviewer"
    assert nothing_decided()


def test_a_named_reviewer_is_stored():
    fetch_t5()
    planted("cl1-T5-00000003")
    stored = biorepo.write(decision("cl1-T5-00000003", "verified", reviewer="Sean Creighton"))
    assert stored.reviewer == "Sean Creighton"
    assert biorepo.decisions()["cl1-T5-00000003"].reviewer == "Sean Creighton"


# ── A typed number is held to the sentence like any other ────────


def test_a_correction_with_no_quote_anchors_on_the_records_own_sentence():
    # A decision that carried a corrected value and no quote once skipped
    # anchoring altogether, so a reviewer-typed number was kept without
    # appearing in any sentence the paper wrote. The record's own sentence is
    # the one it has to sit in, whatever the decision's status.
    rec = planted("cl1-T5-00000001")
    fetch_saying("T5", "cl1-T5-00000001", f"In our hands, {rec['quote']}.")
    assert "9.9" not in rec["quote"]
    for status in ("verified", "unverified"):
        with pytest.raises(biorepo.WriteRefused) as caught:
            biorepo.write(decision("cl1-T5-00000001", status, corrected=Quantity(value=9.9, unit="d")))
        assert caught.value.rule == "quote", status
    # An endpoint of the range the sentence states is in the sentence.
    stored = biorepo.write(decision("cl1-T5-00000001", "verified", corrected=Quantity(value=7, unit="d")))
    assert stored.corrected == Quantity(value=7, unit="d")
    assert stored.quote == rec["quote"], "the sentence the correction stands on is stored with it"


def test_a_correction_on_an_unfetched_paper_is_refused_for_want_of_words():
    rid = unfetched_record()
    rec = planted(rid)
    with pytest.raises(biorepo.WriteRefused) as caught:
        biorepo.write(decision(rid, "unverified", corrected=Quantity(value=rec["value"], unit=rec["unit"])))
    assert caught.value.rule == "fulltext"


def test_an_undecided_decision_withdraws_the_one_it_replaces(monkeypatch):
    # An undo posts the record as it was before the decision: status
    # 'unverified', nothing typed. That is a withdrawal, not a decision to keep
    # — the file stored it as one, and the candidate copy alongside it, so
    # Witness counted an undone rejection as decided on every checkout.
    extract_t5(monkeypatch)
    biorepo.write(decision("cl1-T5-276fbb61", "rejected", rejectReason="a placeholder row"))
    assert "cl1-T5-276fbb61" in biorepo.decisions() and len(biorepo.records()) == 1
    echoed = biorepo.write(decision("cl1-T5-276fbb61", "unverified", provenance="unverified"))
    assert echoed.status == "unverified"
    assert "cl1-T5-276fbb61" not in biorepo.decisions()
    assert biorepo.records() == [], "the copy goes with the decision it sat beside"
    # Withdrawing what was never decided is nothing, not an error; and
    # dry_run answers without adding a row.
    before = decision_rows()
    biorepo.write(decision("cl1-T5-276fbb61", "unverified", provenance="unverified"))
    biorepo.write(decision("cl1-T5-276fbb61", "unverified", provenance="unverified"), dry_run=True)
    assert decision_rows() == before


def test_resolving_a_candidate_reads_its_own_papers_row_and_no_other(monkeypatch):
    # The id names the paper — 'cl1-T5-276fbb61' — so there is one row to
    # read. `_resolve` once read and validated every paper's candidates on
    # every call, and Guild asks /check twice per card.
    extract_t5(monkeypatch)
    monkeypatch.setattr(extract, "all_cached", lambda: pytest.fail("scanned the whole cache"))
    stored = biorepo.write(decision("cl1-T5-276fbb61", "rejected", rejectReason="a placeholder row"))
    assert stored.recordId == "cl1-T5-276fbb61"
    # Another paper's candidate is read from that paper's row only.
    fetch_saying("T2", "cl1-T2-00000001", "Secretion improved, reaching a maximum of 15 mg/L.")
    assert biorepo.write(decision("cl1-T2-00000001", "verified")).status == "verified"


def test_a_candidate_id_names_a_paper_id_and_nothing_else(monkeypatch):
    # The paper segment of a candidate id picks the paper whose candidates
    # are read. Read as `.+` it would have let 'cl1-../../x-deadbeef' ask for
    # a paper id no paper can have.
    fetch_t5()
    opened: list[str] = []
    real = extract.cached

    def watching(paper_id):
        opened.append(paper_id)
        return real(paper_id)

    monkeypatch.setattr(extract, "cached", watching)
    with pytest.raises(biorepo.WriteRefused) as caught:
        biorepo.write(decision("cl1-../../x-deadbeef", "rejected", rejectReason="no"))
    assert caught.value.rule == "record"
    assert opened == [], "no paper's candidates were even asked for"
