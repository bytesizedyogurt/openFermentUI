"""An export package checked against the manifest inside it.

A package is the zip studies/exports.py writes. This file needs the standard library alone, so the same check
runs without the service:

    python -I export_check.py <file>

It exits 0 when every file matches, 1 when one differs and 2 when the file cannot be checked. The manifest
travels inside the package: a match shows the files are as the manifest lists them.
"""
import hashlib
import io
import json
import sys
import zipfile

FORMAT = "openferment study export 1"  # exports.FORMAT, repeated so this file runs alone
MANIFEST = "manifest.json"
MAX_UPLOAD = 64 * 1024 * 1024  # bytes of the zip the service takes
MAX_UNPACKED = 512 * 1024 * 1024  # bytes of all members unpacked
BLOCK = 1024 * 1024  # bytes read at a time

PROBLEMS = {"missing": "Missing", "size": "Size differs", "sha256": "SHA-256 differs",
            "unlisted": "Not listed in the manifest", "repeated": "Path appears more than once"}


class Unreadable(ValueError):
    """A file the check gives no verdict on, with the reason. `headline` goes before the reason."""
    headline = "This file could not be checked."


class NotAnExport(Unreadable):
    """A file of another kind."""
    headline = "This file is not an openFerment export."


def _measured(z, info):
    """A member's size in bytes and its sha256."""
    digest, size = hashlib.sha256(), 0
    with z.open(info) as member:
        while block := member.read(BLOCK):
            digest.update(block)
            size += len(block)
    return size, digest.hexdigest()


def _manifest(raw):
    """The manifest's project, time and person, and its files as (path, bytes, sha256)."""
    try:
        manifest = json.loads(raw)
        found = manifest["format"]
    except Exception as e:  # bad UTF-8, bad JSON, no format, nesting too deep
        raise NotAnExport(f"Its manifest.json has no readable format: {e!r}.") from e
    if found != FORMAT:
        raise NotAnExport(f"Its manifest.json has the format {found!r}; an export has {FORMAT!r}.")
    lacks = "Its manifest.json lacks the project, the time, the person, or a file's path, size or SHA-256."
    try:
        head = {"projectId": manifest["project"]["id"], "projectName": manifest["project"]["name"],
                "exportedAt": manifest["exportedAt"], "exportedBy": manifest["exportedBy"]}
        files = [(f["path"], f["bytes"], f["sha256"]) for f in manifest["files"]]
    except (KeyError, TypeError) as e:
        raise NotAnExport(lacks) from e
    if not (all(isinstance(v, str) for v in head.values())
            and all(isinstance(p, str) and type(n) is int and isinstance(h, str) for p, n, h in files)):
        raise NotAnExport(lacks)
    try:
        for text in [*head.values(), *(p for p, _, _ in files), *(h for _, _, h in files)]:
            text.encode()  # JSON accepts an unpaired surrogate, which no answer or printed line can carry
    except UnicodeEncodeError as e:
        raise NotAnExport("Its manifest.json holds text with an unpaired surrogate.") from e
    return head, files


def check(data):
    """The manifest's project, time and person, and one entry per file: `same` or its problem, with the size and
    sha256 on each side. Nothing is written to disk."""
    try:
        z = zipfile.ZipFile(io.BytesIO(data))
    except Exception as e:  # zipfile raises several types for a damaged archive
        # A zip starts with PK, so one that does not open may be an export cut short or damaged.
        kind = Unreadable if data.startswith(b"PK") else NotAnExport
        raise kind(f"It could not be opened as a zip archive: {e}.") from e
    with z:
        if sum(i.file_size for i in z.infolist()) > MAX_UNPACKED:
            raise Unreadable(f"It unpacks to more than {MAX_UNPACKED // (1024 * 1024)} MB.")
        copies = {}
        for info in z.infolist():
            if not (info.is_dir() and info.file_size == 0):
                copies.setdefault(info.filename, []).append(info)
        if MANIFEST not in copies:
            raise NotAnExport("It holds no manifest.json.")
        held, path = {}, MANIFEST
        try:
            head, listed = _manifest(z.read(copies[MANIFEST][-1]))
            for path, infos in copies.items():
                if path != MANIFEST or len(infos) > 1:
                    held[path] = _measured(z, infos[-1])
        except NotAnExport:
            raise
        except Exception as e:  # a bad CRC, a cut stream, encryption, an unknown compression
            raise Unreadable(f"{path} could not be read: {e}.") from e

    expected = {}
    for path, size, sha in listed:
        expected.setdefault(path, []).append((size, sha))
    files = []
    for path in dict.fromkeys([*expected, *held]):
        size, sha = expected[path][0] if path in expected else (None, None)
        found_size, found_sha = held.get(path, (None, None))
        if len(expected.get(path, ())) > 1 or len(copies.get(path, ())) > 1:
            result = "repeated"
        elif found_sha is None:
            result = "missing"
        elif sha is None:
            result = "unlisted"
        elif found_size != size:
            result = "size"
        elif found_sha != sha:
            result = "sha256"
        else:
            result = "same"
        files.append({"path": path, "result": result, "manifestBytes": size, "manifestSha256": sha,
                      "fileBytes": found_size, "fileSha256": found_sha})
    return {**head, "files": files}


def main(argv):
    if len(argv) != 1:
        print(__doc__, file=sys.stderr)
        return 2
    try:
        with open(argv[0], "rb") as f:
            found = check(f.read())
    except OSError as e:
        print(f"The file could not be read: {e}", file=sys.stderr)
        return 2
    except Unreadable as e:
        print(f"{e.headline} {e}", file=sys.stderr)
        return 2
    differ = [f for f in found["files"] if f["result"] != "same"]
    if not differ:
        print(f"All {len(found['files'])} files match the manifest.")
    else:
        print(f"{len(differ)} {'file differs' if len(differ) == 1 else 'files differ'} from the manifest.")
    for f in differ:
        print(f"{f['path']}: {PROBLEMS[f['result']]}")
    print(f"Project {found['projectName']} ({found['projectId']}), exported {found['exportedAt']} "
          f"by {found['exportedBy']}.")
    print("The manifest travels inside the same file. A match shows the files are complete and unchanged since the "
          "manifest was written.")
    return 1 if differ else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
