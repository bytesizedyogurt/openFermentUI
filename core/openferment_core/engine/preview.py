"""A library plant before any project: its flowsheet at the library's own values, saved as a file alongside the service
(ADR-022; docs/api/runs.md, A model before any project).

The first screen shows a general model alongside a plant's published process before a person has given a name or made
a project. A run belongs to a project (ADR-005), so this is none: the worker builds the plant once at the package's
own values and writes its SFF file, and the file is saved under the data directory, named by the plant, its
configuration and the versions that built it. It is a cache of software output. It writes no row, it takes no input,
and no run, scenario or record reads it. Deleting the folder costs one build.

    GET /api/library/{plant}/preview?configuration=            the sheet, or that it is on its way
    GET /api/library/{plant}/preview/scales?configuration=&ref=  one thing on it, wider and closer

One build runs at a time, in the background; a request answers at once and says
where the build stands.
"""
from __future__ import annotations

import json
import re
import tempfile
import threading
import time
from collections import OrderedDict
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from ..models import LibraryPreview, PreviewSize, ScaleLadder, SFFFlowsheet
from ..workers import WorkerCrashed, WorkerError, WorkerTimeout
from . import drawings, library, scales, sff, sheet, simulator
from .scale_sizes import sizes_of
from .sheet_jobs import jobs_of

# The shape of the saved file; raised when it changes.
SHAPE = 1
# The longest a first build has taken here, with the simulator's own start in it; a setting that a wait is worded by.
MAY_TAKE_S = 60.0
# How long a build that failed is left before another request tries it again.
AGAIN_S = 120.0
KEPT = 6

Key = tuple[str, str | None]

_READ: OrderedDict[str, tuple[sheet.Read, str]] = OrderedDict()
_BUILDING: dict[Key, float] = {}
_FAILED: dict[Key, tuple[float, str]] = {}
_LOCK = threading.Lock()
# One plant is built at a time, whoever asks.
_TURN = threading.Lock()


def root() -> Path:
    """Alongside the fetched reference flowsheets, in the data directory."""
    return sff.library_root().parent / "library-preview"


def _versions() -> tuple[str, str, str]:
    return tuple(library._installed(d) for d in ("biosteam", "thermosteam", "biorefineries"))  # type: ignore[return-value]


def _name(key: Key) -> str:
    said = "-".join([key[0], key[1] or "own", *_versions(), sff.manifest().schema, str(SHAPE)])
    return re.sub(r"[^A-Za-z0-9._-]", "_", said)


def _asked(plant: str, configuration: str | None) -> Key:
    """The plant and the configuration a run of it would take, refused with a message when it cannot be built."""
    from . import biosteam

    configuration = biosteam.default_configuration(plant, configuration)
    library._runnable(plant, configuration)
    return plant, configuration


def _build(key: Key) -> None:
    """The plant built once in the worker and its file kept. A failure is remembered in words."""
    plant, configuration = key
    try:
        with _TURN, tempfile.TemporaryDirectory(prefix="openferment-preview-") as tmp:
            path = Path(tmp) / "preview.sff.json"
            out = simulator.call("sff_export", {
                "library": plant, "flowsheet": f"library:{plant}", "configuration": configuration, "overrides": {},
                "path": str(path), "metadata": {"origin": "preview", "flowsheet": f"library:{plant}"}, "title": None})
            data = path.read_bytes()
            text, doc = sff.parsed(data, f"the preview of {plant}")
            record = sff._record(
                doc, data, {k: out[k] for k in ("validation", "completeness", "tags", "toolkit")},
                record_id=f"preview-{plant}" + (f"-{configuration}" if configuration else ""), origin="library",
                source=f"built by openFerment from {library.plant(plant).module} at the package's own values",
                fallback_title=plant, by="openFerment", simulator_said=out.get("simulator"))
        kept = {"builtAt": datetime.now(UTC).isoformat(timespec="seconds"), "record": record.model_dump(mode="json"), "document": text}
        sff._write(root() / f"{_name(key)}.json", json.dumps(kept, ensure_ascii=False).encode("utf-8"))
    except (WorkerError, WorkerCrashed, WorkerTimeout, sff.SFFRefused, OSError, ValueError, KeyError) as e:
        with _LOCK:
            _FAILED[key] = (time.monotonic(), str(e).removeprefix("Refused: ") or type(e).__name__)
    finally:
        with _LOCK:
            _BUILDING.pop(key, None)


def _held(key: Key) -> tuple[sheet.Read, str] | None:
    """The saved file as the sheet reads it, from this process when it holds it. A file that does not read is set aside."""
    name = _name(key)
    with _LOCK:
        got = _READ.get(name)
        if got is not None:
            _READ.move_to_end(name)
            return got
    path = root() / f"{name}.json"
    try:
        kept: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
        got = sheet._build(SFFFlowsheet.model_validate(kept["record"]), json.loads(kept["document"]), None, None), str(kept["builtAt"])
    except FileNotFoundError:
        return None
    except (OSError, ValueError, KeyError, TypeError):
        path.unlink(missing_ok=True)
        return None
    with _LOCK:
        _READ[name] = got
        while len(_READ) > KEPT:
            _READ.popitem(last=False)
    return got


def _sizes(held: sheet.Read) -> list[PreviewSize]:
    """The body of each unit that a plan view draws, where the file gives one a diameter or a length, and the outline a
    drawing rule gives the others."""
    out = []
    for u in held.sheet.units:
        s = sizes_of(held, u.id)
        body = s.main
        rule = drawings.drawing(held, u.id, s)
        if body is None or not (body.diameter or body.length):
            if rule is not None:
                out.append(PreviewSize(unitId=u.id, label=rule.family.capitalize(), count=1, drawing=rule))
            continue
        lying = None if s.data.orientation is None else s.data.orientation == "horizontal"
        # A column stands: that is what makes it one.
        out.append(PreviewSize(unitId=u.id, label=body.label, diameter=body.diameter, length=body.length,
                               lying=False if s.data.shape == "column" else lying, count=max(1, len(s.data.bodies)), drawing=rule))
    return out


def preview(plant: str, configuration: str | None = None) -> LibraryPreview:
    """The preview as it is. One nobody has built is begun, and the answer says so."""
    key = _asked(plant, configuration)
    entry = library.plant(plant)
    versions = _versions()
    said: dict[str, Any] = {"plant": plant, "configuration": key[1], "package": f"biorefineries {versions[2]}",
                            "simulator": f"biosteam {versions[0]}", "changes": [c.change for c in entry.compat]}
    held = _held(key)
    if held is not None:
        read, at = held
        return LibraryPreview(**said, status="ready", words="Built at the library's own values.", builtAt=at, sheet=read.sheet,
                              jobs=jobs_of(read.sheet), sizes=_sizes(read))
    now = time.monotonic()
    with _LOCK:
        failed = _FAILED.get(key)
        if failed is not None and now - failed[0] < AGAIN_S:
            return LibraryPreview(**said, status="unavailable", words=f"The simulator could not build this plant here: {failed[1]}")
        _FAILED.pop(key, None)
        begun = _BUILDING.get(key)
        # A build keeps its file before it leaves `_BUILDING`, so a file that stands here now came after `_held` looked.
        ended = begun is None and (root() / f"{_name(key)}.json").exists()
        if begun is None and not ended:
            _BUILDING[key] = begun = now
            threading.Thread(target=_build, args=(key,), name=f"preview-{plant}", daemon=True).start()
    if ended or begun is None:
        return preview(plant, configuration)
    return LibraryPreview(**said, status="building", words="The simulator is building this plant. The first build on a machine takes up to a minute.",
                          forSeconds=round(now - begun, 1), mayTakeSeconds=MAY_TAKE_S)


class NotBuilt(LookupError):
    """The preview is asked about before it stands, with the reason."""


def ladder(plant: str, configuration: str | None, ref: str) -> ScaleLadder:
    """One thing on a preview, wider and closer, as `scales` gives it for a saved record. No context record is alongside it."""
    held = _held(_asked(plant, configuration))
    if held is None:
        raise NotBuilt(f"the preview of {plant} is not built yet")
    return scales.ladder(held[0], ref, held[0].sheet.title, [])
