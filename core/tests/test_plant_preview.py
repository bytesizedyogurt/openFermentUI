"""A library plant before any project (engine/preview.py, sheet_jobs.py; ADR-022),
offline: the worker is test_sff's stand-in toolkit, which writes its small
placeholder plant. The three plants the first screen draws are built in the
real worker by test_plant_preview_sim.py."""
from __future__ import annotations

import json
import threading
import time

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from openferment_core import api, db
from openferment_core.db.models import metadata
from openferment_core.engine import preview, simulator
from openferment_core.engine.sheet_jobs import jobs_of
from openferment_core.models import FlowsheetSheet
from openferment_core.workers import WorkerError

from test_sff import StandInToolkit

ROUTE = "/api/library/corn/preview"


@pytest.fixture
def client() -> TestClient:
    return TestClient(api.app, base_url="http://127.0.0.1")


@pytest.fixture(autouse=True)
def alone(tmp_path, monkeypatch):
    monkeypatch.setattr(preview, "root", lambda: tmp_path / "library-preview")
    for name in ("_READ", "_BUILDING", "_FAILED"):
        monkeypatch.setattr(preview, name, type(getattr(preview, name))())


class Worker(StandInToolkit):
    """The stand-in toolkit, counting the plants it builds; `gate` has a build until it
    is set."""

    def __init__(self, gate: threading.Event | None = None):
        super().__init__()
        self.asked: list[dict] = []
        self.gate = gate

    def __call__(self, op, args):
        if op == "sff_export":
            self.asked.append(args)
            assert self.gate is None or self.gate.wait(10)
        return super().__call__(op, args)


def until(client: TestClient, status: str, route: str = ROUTE) -> dict:
    for _ in range(400):
        got = client.get(route).json()
        if got["status"] == status:
            return got
        time.sleep(0.02)
    raise AssertionError(f"the preview never became {status}: {got['status']}, {got['words']}")


def rows() -> dict[str, int]:
    async def count():
        async with db.session() as s:
            return {t.name: (await s.execute(select(func.count()).select_from(t))).scalar_one() for t in metadata.sorted_tables}

    return db.run(count())


def test_the_first_request_begins_one_build_and_answers_at_once(client, monkeypatch):
    gate = threading.Event()
    worker = Worker(gate)
    monkeypatch.setattr(simulator, "call", worker)
    first, second = client.get(ROUTE).json(), client.get(ROUTE).json()
    assert (first["status"], second["status"]) == ("building", "building")
    assert first["sheet"] is None and first["mayTakeSeconds"] > 0 and second["forSeconds"] >= first["forSeconds"]
    gate.set()
    ready = until(client, "ready")
    assert len(worker.asked) == 1 and worker.asked[0]["library"] == "corn" and worker.asked[0]["overrides"] == {}
    assert ready["sheet"]["units"] and set(ready["jobs"]) == {u["id"] for u in ready["sheet"]["units"]}
    assert ready["package"].startswith("biorefineries ") and ready["simulator"].startswith("biosteam ") and ready["builtAt"]


def test_a_build_that_ends_while_a_request_is_looking_serves_that_request(client, monkeypatch):
    worker = Worker()
    monkeypatch.setattr(simulator, "call", worker)
    until(client, "ready")
    held, looks = preview._held, []

    def late(key):
        looks.append(key)
        return None if len(looks) == 1 else held(key)

    monkeypatch.setattr(preview, "_held", late)
    assert client.get(ROUTE).json()["status"] == "ready"
    assert len(looks) == 2 and len(worker.asked) == 1


def test_the_kept_file_serves_another_process_and_a_new_version_builds_anew(client, monkeypatch):
    worker = Worker()
    monkeypatch.setattr(simulator, "call", worker)
    first = until(client, "ready")
    preview._READ.clear()
    again = client.get(ROUTE).json()
    assert again["status"] == "ready" and again["builtAt"] == first["builtAt"] and again["sheet"] == first["sheet"] and len(worker.asked) == 1
    monkeypatch.setattr(preview, "_versions", lambda: ("9.9.9", "9.9.9", "9.9.9"))
    assert client.get(ROUTE).json()["status"] == "building"
    until(client, "ready")
    assert len(worker.asked) == 2 and len(list(preview.root().iterdir())) == 2


def test_a_file_that_does_not_read_is_built_again(client, monkeypatch):
    monkeypatch.setattr(simulator, "call", Worker())
    until(client, "ready")
    preview._READ.clear()
    [kept] = preview.root().iterdir()
    kept.write_text("{", encoding="utf-8")
    assert client.get(ROUTE).json()["status"] == "building"
    until(client, "ready")
    assert json.loads(kept.read_text(encoding="utf-8"))["record"]["id"] == "preview-corn"


def test_a_preview_writes_no_row_and_needs_no_project(client, monkeypatch):
    monkeypatch.setattr(simulator, "call", Worker())
    before = rows()
    until(client, "ready")
    assert client.get(f"{ROUTE}/scales", params={"ref": "unit:R1"}).status_code == 200
    assert rows() == before


def test_a_build_that_fails_says_so_and_is_left_a_while(client, monkeypatch):
    calls = []

    def refusing(op, args):
        calls.append(op)
        raise WorkerError("the placeholder column has no solution")

    monkeypatch.setattr(simulator, "call", refusing)
    client.get(ROUTE)
    said = until(client, "unavailable")
    assert "the placeholder column has no solution" in said["words"] and said["sheet"] is None
    client.get(ROUTE)
    assert len(calls) == 1
    monkeypatch.setattr(preview, "AGAIN_S", 0.0)
    monkeypatch.setattr(simulator, "call", Worker())
    client.get(ROUTE)
    until(client, "ready")


def test_refusals_are_in_words(client, monkeypatch):
    monkeypatch.setattr(simulator, "call", Worker())
    assert client.get("/api/library/nowhere/preview").status_code == 404
    for route in ("/api/library/ethanol/preview", f"{ROUTE}?configuration=Z9"):
        got = client.get(route)
        assert got.status_code == 422 and " " in got.json()["detail"], route
    early = client.get(f"{ROUTE}/scales", params={"ref": "unit:R1"})
    assert early.status_code == 404 and "not built yet" in early.json()["detail"]
    until(client, "ready")
    assert client.get(f"{ROUTE}/scales", params={"ref": "unit:none"}).status_code == 422


def test_every_unit_has_one_job_and_the_feedstocks_own_unit_takes_it_in(client, monkeypatch):
    monkeypatch.setattr(simulator, "call", Worker())
    got = until(client, "ready")
    sheet = FlowsheetSheet.model_validate(got["sheet"])
    jobs = jobs_of(sheet)
    assert jobs == got["jobs"] and jobs_of(sheet) == jobs
    first = next(s for s in sheet.streams if s.key == sheet.mainRoute.streamKeys[0])
    assert jobs[first.sink] == "feed"
