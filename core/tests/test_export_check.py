"""An export package checked against its manifest (studies/export_check.py), offline.

Each case starts from test_exports.py's study, exported, then zipped again with one thing changed.
"""
from __future__ import annotations

import hashlib
import io
import json
import subprocess
import sys
import zipfile

import pytest
from fastapi.testclient import TestClient

from openferment_core import projects
from openferment_core.api import app
from openferment_core.studies import export_check, exports

from test_exports import a_study, worker  # noqa: F401  (the study and its stand-in worker)


@pytest.fixture
def package(worker) -> bytes:  # noqa: F811
    a_study()
    return exports.package(by="Ada Moreno")


def members(data: bytes) -> dict[str, bytes]:
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        return {name: z.read(name) for name in z.namelist()}


def zipped(files: dict[str, bytes], compression: int = zipfile.ZIP_DEFLATED) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression) as z:
        for name, content in files.items():
            z.writestr(name, content)
    return buf.getvalue()


def problems(data: bytes) -> dict[str, str]:
    return {f["path"]: f["result"] for f in export_check.check(data)["files"] if f["result"] != "same"}


def test_the_format_equals_the_export_writers():
    assert export_check.FORMAT == exports.FORMAT


def test_an_untouched_package_matches(package):
    found = export_check.check(package)
    assert {f["result"] for f in found["files"]} == {"same"}
    assert sorted(f["path"] for f in found["files"]) == sorted(set(members(package)) - {"manifest.json"})
    assert (found["projectId"], found["exportedBy"]) == (projects.current(), "Ada Moreno")


def test_a_changed_byte_is_named_with_both_hashes(package):
    files = members(package)
    before = files["study.md"]
    files["study.md"] = before[:-1] + b"!"
    data = zipped(files)
    assert problems(data) == {"study.md": "sha256"}
    (changed,) = [f for f in export_check.check(data)["files"] if f["path"] == "study.md"]
    assert changed["manifestBytes"] == changed["fileBytes"] == len(before)
    assert changed["manifestSha256"] == hashlib.sha256(before).hexdigest()
    assert changed["fileSha256"] == hashlib.sha256(files["study.md"]).hexdigest()


def test_a_longer_file_is_named_as_size_differs(package):
    files = members(package)
    files["study.json"] += b" "
    assert problems(zipped(files)) == {"study.json": "size"}


def test_a_removed_file_is_named_as_missing(package):
    files = members(package)
    del files["versions.json"]
    assert problems(zipped(files)) == {"versions.json": "missing"}


def test_an_added_file_is_named_as_unlisted(package):
    files = {**members(package), "notes.txt": b"added"}
    assert problems(zipped(files)) == {"notes.txt": "unlisted"}


@pytest.mark.parametrize("path", ["study.md", "manifest.json"])
def test_a_repeated_path_is_a_problem(package, path):
    buf = io.BytesIO(package)
    with pytest.warns(UserWarning, match="Duplicate name"), zipfile.ZipFile(buf, "a") as z:
        z.writestr(path, members(package)[path])
    assert problems(buf.getvalue()) == {path: "repeated"}


@pytest.mark.parametrize("data, reason", [
    (b"%PDF-1.7 placeholder", "could not be opened as a zip archive"),
    (zipped({"a.txt": b"a"}), "holds no manifest.json"),
    (zipped({"manifest.json": b"not json"}), "has no readable format"),
    (zipped({"manifest.json": b'{"format": "other"}'}), "has the format 'other'"),
    (zipped({"manifest.json": f'{{"format": "{export_check.FORMAT}"}}'.encode()}), "lacks the project"),
    (zipped({"manifest.json": b"{}"}), "has no readable format"),
    (zipped({"manifest.json": json.dumps({
        "format": export_check.FORMAT, "project": {"id": "p", "name": "\ud800"}, "exportedAt": "t",
        "exportedBy": "b", "files": []}).encode()}), "unpaired surrogate"),
], ids=["pdf", "plain-zip", "bad-json", "other-format", "no-project", "no-format", "surrogate"])
def test_another_file_is_refused_with_its_reason(data, reason):
    with pytest.raises(export_check.NotAnExport, match=reason):
        export_check.check(data)


def damaged(package: bytes) -> bytes:
    """The package with one byte of study.md changed under its stored CRC-32."""
    data = zipped(members(package), zipfile.ZIP_STORED)
    changed = data.replace(b"# ", b"#!", 1)
    assert changed != data
    return changed


def test_a_damaged_member_is_refused_by_name(package):
    with pytest.raises(export_check.Unreadable, match="could not be read: Bad CRC-32"):
        export_check.check(damaged(package))


def test_a_cut_export_gets_no_verdict_on_its_kind(package):
    with pytest.raises(export_check.Unreadable, match="could not be opened as a zip") as refused:
        export_check.check(package[: len(package) // 2])
    assert refused.value.headline == "This file could not be checked."


def test_a_package_past_the_unpacked_limit_is_refused(package, monkeypatch):
    monkeypatch.setattr(export_check, "MAX_UNPACKED", sum(map(len, members(package).values())) - 1)
    with pytest.raises(export_check.Unreadable, match="unpacks to more than"):
        export_check.check(package)


def test_the_file_alone_gives_the_same_verdict(package, tmp_path):
    changed = members(package)
    changed["study.md"] += b"x"
    count = len(changed) - 1

    def run(name: str, data: bytes) -> tuple[int, str]:
        (tmp_path / name).write_bytes(data)
        done = subprocess.run([sys.executable, "-I", "-S", export_check.__file__, str(tmp_path / name)],
                              cwd=tmp_path, capture_output=True, text=True, timeout=60)
        return done.returncode, done.stdout + done.stderr

    code, said = run("same.zip", package)
    assert code == 0 and said.startswith(f"All {count} files match the manifest.\n"), said
    assert said.endswith("The manifest travels inside the same file. A match shows the files are complete and "
                         "unchanged since the manifest was written.\n"), said
    code, said = run("changed.zip", zipped(changed))
    assert code == 1 and said.startswith("1 file differs from the manifest.\nstudy.md: Size differs\n"), said
    code, said = run("plain.zip", zipped({"a.txt": b"a"}))
    assert code == 2 and "This file is not an openFerment export. It holds no manifest.json." in said, said
    code, said = run("damaged.zip", damaged(package))
    assert code == 2 and said.startswith("This file could not be checked. study.md could not be read:"), said


def test_the_route_answers_the_check_or_422(package):
    client = TestClient(app)

    def posted(data: bytes):
        return client.post("/api/studies/export/check", files={"file": ("x.zip", data, "application/zip")})

    answer = posted(package)
    assert answer.status_code == 200 and answer.json() == export_check.check(package)
    refused = posted(zipped({"a.txt": b"a"}))
    assert refused.status_code == 422
    assert refused.json()["detail"] == "This file is not an openFerment export. It holds no manifest.json."
    refused = posted(damaged(package))
    assert refused.status_code == 422
    assert refused.json()["detail"].startswith("This file could not be checked. study.md could not be read:")


def test_the_route_refuses_an_oversized_upload_with_413(monkeypatch):
    monkeypatch.setattr(export_check, "MAX_UPLOAD", 1024 * 1024)
    answer = TestClient(app).post("/api/studies/export/check",
                                  files={"file": ("big.zip", b"0" * (1024 * 1024 + 1), "application/zip")})
    assert answer.status_code == 413 and answer.json()["detail"] == "big.zip is larger than 1 MB."
