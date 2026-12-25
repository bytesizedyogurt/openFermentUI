"""SFF flowsheets, for Postdoc (alpha 2.1 stage B; ADR-003): the toolkit's
reference files, a reference file imported into the project, and a kept
record read back.

`flowsheet_library` lists the toolkit's reference flowsheets at the pinned
commit and which this machine holds. `flowsheet_import` brings one into the
project (`engine.sff.import_library`: fetched, its hash checked, checked by
the toolkit in the worker, drawn and kept with origin `library`) through
`writes.import_flowsheet`, which keeps it audited as its caller's.
`flowsheet_read` reads a record the project holds, or lists them by words.
`flowsheet_sheet`, `flowsheet_trace` and `flowsheet_probe` read a record's
sheet, where one of its values comes from and how two things on it relate
(`engine.sheet`); a value they give is one Evidence whose id is
`sheet:<record id>:<ref>`.

A RECORD'S EVIDENCE. What the file's graph counts (its units, the streams
between them, its feeds and its products) and each feed's and product's mass
flow as the file states it is one Evidence whose id is `sff:<record id>:<key>`,
its basis the record: computed for a reference file or a run's export, which a
simulation wrote; unverified for any other file.
"""
from __future__ import annotations

import json
from collections import Counter
from typing import Any

from pydantic import BaseModel, Field

from ..models import ComputedBasis, Evidence, SFFFlowsheet, ToolResult
from . import Tool, ToolContext, register

MAX_ROWS = 20
MAX_TYPES = 12


def _number(x: Any) -> bool:
    return isinstance(x, (int, float)) and not isinstance(x, bool)


def record_evidence(record: SFFFlowsheet) -> list[Evidence]:
    """What a record's graph counts, and its boundary's mass flows as the file states them."""
    graph = record.graph
    basis = ComputedBasis(tool="engine.sff", toolVersion=record.toolkit, artifactId=record.id, at=record.createdAt,
                          inputs=[])
    provenance = "computed" if record.origin in ("library", "run") else "unverified"
    out: list[Evidence] = []

    def add(key: str, label: str, value: float, unit: str) -> None:
        out.append(Evidence(id=f"sff:{record.id}:{key}", label=f"{record.title}: {label}", value=value, unit=unit,
                            provenance=provenance, basis=basis))

    add("units", "the units the file lists", record.units, "")
    add("streams", "the streams the file lists", record.streams, "")
    if graph is not None:
        add("feeds", "the feeds at the plant's boundary", len(graph.feeds), "")
        add("products", "the products at the plant's boundary", len(graph.products), "")
        for side, ends in (("feed", graph.feeds), ("product", graph.products)):
            for end in ends:
                if _number(end.massFlow):
                    add(f"{side}.{end.id}.massFlow", f"the {side} {end.name or end.id}'s mass flow, as the file states it",
                        end.massFlow, graph.massFlowUnit)
    return out


def record_result(record: SFFFlowsheet, *, state: str = "open") -> ToolResult:
    """A record in a tool's words: what the file is, whether it is valid, and what its graph holds."""
    graph = record.graph
    evidence = record_evidence(record)
    summary: dict[str, Any] = {
        "state": state,
        "recordId": record.id,
        "title": record.title,
        "origin": record.origin,
        "source": record.source,
        "libraryId": record.libraryId,
        "runArtifactId": record.runArtifactId,
        "sffVersion": record.sffVersion,
        "simulator": record.simulator,
        "valid": record.validation.valid,
        "schemaVersion": record.validation.schemaVersion,
        "findings": [f"{x.severity}: {x.message}"[:200] for x in record.validation.findings[:6]],
        "evidence": [{"id": e.id, "label": e.label.split(": ", 1)[-1], "value": e.value, "unit": e.unit}
                     for e in evidence[:MAX_ROWS]],
    }
    if graph is not None:
        kinds = Counter(n.type for n in graph.nodes)
        summary["unitTypes"] = [{"type": t, "units": n} for t, n in kinds.most_common(MAX_TYPES)]
        summary["feeds"] = [e.name or e.id for e in graph.feeds][:MAX_ROWS]
        summary["products"] = [e.name or e.id for e in graph.products][:MAX_ROWS]
        summary["dangling"] = len(graph.dangling)
    return ToolResult(summary=summary, evidence=evidence)


# ── flowsheet_library ───────────────────────────────────────────────────


class FlowsheetLibraryInput(BaseModel):
    words: str = Field(default="", max_length=200,
                       description="Words to narrow the reference files by: a plant, a product, a file's id; empty for all.")
    limit: int = Field(default=20, ge=1, le=MAX_ROWS, description="How many rows at most.")


def _library(inp: FlowsheetLibraryInput, ctx: ToolContext) -> ToolResult:
    from ..engine import sff

    words = [w for w in inp.words.lower().split() if w]
    rows = []
    for f in sff.library():
        said = f"{f.id} {f.title} {f.model or ''}".lower()
        if words and not all(w in said for w in words):
            continue
        rows.append({"id": f.id, "title": f.title, "sffVersion": f.sffVersion, "model": f.model, "fetched": f.fetched})
    return ToolResult(summary={"matched": len(rows), "files": rows[: inp.limit],
                               "note": "flowsheet_import brings one into the project by its id."})


# ── flowsheet_import ────────────────────────────────────────────────────


class FlowsheetImportInput(BaseModel):
    file: str = Field(max_length=80, description="A reference file's id, as flowsheet_library gives it (e.g. SF_BST_15).")
    note: str = Field(default="", max_length=600, description="Why it is imported, in words.")


def _import(inp: FlowsheetImportInput, ctx: ToolContext) -> ToolResult:
    from .writes import import_flowsheet

    return import_flowsheet("flowsheet_import", inp.file, inp.note, ctx)


# ── flowsheet_read ──────────────────────────────────────────────────────


class FlowsheetReadInput(BaseModel):
    record: str = Field(default="", max_length=80,
                        description="A kept record's id (flowsheet_import or engine_run gives it); empty to list them.")
    words: str = Field(default="", max_length=200, description="Words to narrow the list by, when no record is named.")
    limit: int = Field(default=20, ge=1, le=MAX_ROWS, description="How many rows at most.")


def _read(inp: FlowsheetReadInput, ctx: ToolContext) -> ToolResult:
    from .. import projects
    from ..engine import sff

    project = ctx.project or projects.current()
    if inp.record.strip():
        try:
            return record_result(sff.get(inp.record.strip(), project_id=project))
        except sff.FlowsheetNotFound as e:
            return ToolResult(error=f"flowsheet_read refused: {str(e).strip(chr(39))} (flowsheet_read with no record lists them)")
    words = [w for w in inp.words.lower().split() if w]
    rows = []
    for r in sff.listed(project_id=project):
        said = f"{r.id} {r.title} {r.origin} {r.libraryId or ''}".lower()
        if words and not all(w in said for w in words):
            continue
        rows.append({"recordId": r.id, "title": r.title, "origin": r.origin, "libraryId": r.libraryId,
                     "valid": r.validation.valid})
    return ToolResult(summary={"matched": len(rows), "records": rows[: inp.limit]})


LIBRARY_TOOL = register(Tool(
    name="flowsheet_library",
    description=(
        "List the SFF toolkit's reference flowsheet files at the pinned commit (their ids, titles, the schema version "
        "each declares, the simulator model each comes from) and which this machine holds. Narrow by words. Returns "
        "ids and words; flowsheet_import brings one into the project."
    ),
    input_model=FlowsheetLibraryInput, run=_library, strict=False,
))

IMPORT_TOOL = register(Tool(
    name="flowsheet_import",
    description=(
        "Import one of the toolkit's reference SFF files into the project by its id: fetched at the pinned commit, its "
        "hash checked, checked by the toolkit against the schema it ships, drawn, and kept as a record marked as yours. "
        "Returns the record's id, whether the file is valid and what the checks found, the unit types its graph holds, "
        "its feeds and its products by name, and what the graph counts as evidence ids to cite. A file already kept "
        "answers from its record."
    ),
    input_model=FlowsheetImportInput, run=_import, strict=False, writes=True,
))

READ_TOOL = register(Tool(
    name="flowsheet_read",
    description=(
        "Read an SFF flowsheet record the project holds by its id (an imported file, or the one an engine run writes): "
        "what the file is, whether it is valid, the unit types its graph holds, its feeds and its products, and what "
        "the graph counts as evidence ids to cite. With no id, list the project's records, narrowed by words."
    ),
    input_model=FlowsheetReadInput, run=_read, strict=False,
))


# ── the sheet, a value's trace, and how two things relate ───────────────

MAX_VALUES = 40  # values the whole sheet, or two or three things together, carry as evidence; one alone carries what ROOM holds
MAX_WORDS = 160  # characters of one value the file writes in words
MAX_REFS = 60  # refs named in place of the values one thing has no room for
ROOM = 8_800  # characters a summary takes, under the registry's own limit


class FlowsheetSheetInput(BaseModel):
    record: str = Field(max_length=80, description="A kept record's id (flowsheet_read lists them).")
    words: str = Field(default="", max_length=200,
                       description="A unit's or stream's id, a unit type or an area to narrow by; empty for the whole sheet.")


class FlowsheetTraceInput(BaseModel):
    record: str = Field(max_length=80, description="A kept record's id (flowsheet_read lists them).")
    ref: str = Field(max_length=300, description="The value's ref, as flowsheet_sheet gives it (e.g. unit:R1:derived.duty, "
                                                 "stream:feed:massFlow, run:price.solvedPrice).")


class FlowsheetProbeInput(BaseModel):
    record: str = Field(max_length=80, description="A kept record's id (flowsheet_read lists them).")
    a: str = Field(max_length=300, description="One end: a unit, stream, area or value by its ref (e.g. unit:R1).")
    b: str = Field(max_length=300, description="The other end, by its ref.")


def _refused(tool: str, e: Exception, hint: str = "flowsheet_read with no record lists them") -> ToolResult:
    return ToolResult(error=f"{tool} refused: {e.args[0] if e.args else e} ({hint})")


def _sheet_evidence(record: SFFFlowsheet, provenance: str | None, rows: list[tuple[str, str, Any, str]]) -> list[Evidence]:
    """Values as the record states them, each cited by its ref: `sheet:<record id>:<ref>`."""
    mark = provenance or "unverified" if record.origin == "run" else "computed" if record.origin == "library" else "unverified"
    basis = ComputedBasis(tool="engine.sheet", toolVersion=record.toolkit, artifactId=record.runArtifactId or record.id,
                          at=record.createdAt, inputs=[])
    out: dict[str, Evidence] = {}
    for ref, label, value, unit in rows:
        if _number(value):
            out.setdefault(ref, Evidence(id=f"sheet:{record.id}:{ref}", label=f"{record.title}: {label}", value=value, unit=unit,
                                         provenance=mark, basis=basis))  # type: ignore[arg-type]
    return list(out.values())


def _cut(summary: dict[str, Any], keys: tuple[str, ...]) -> dict[str, Any]:
    """The lists of a summary shortened from the longest until it fits, and what was left out said, with what `leftOut`
    counts already."""
    full = {k: len(summary[k]) for k in keys}
    while len(json.dumps(summary, ensure_ascii=False, default=str)) > ROOM and any(summary[k] for k in keys):
        longest = max(keys, key=lambda k: len(json.dumps(summary[k], ensure_ascii=False, default=str)))
        summary[longest] = summary[longest][: -max(1, len(summary[longest]) // 10)]
    before = summary.get("leftOut") or {}
    left = {k: n for k in keys if (n := full[k] - len(summary[k]) + before.get(k, 0))}
    if left:
        summary["leftOut"] = {**left, "note": "Narrow by words to read the rest."}
    return summary


def _cut_one(summary: dict[str, Any]) -> dict[str, Any]:
    """The values of one unit or stream shortened until they fit. No word narrows one thing further, so the refs of what
    was left out are given in its place, as many as fit."""
    refs: list[str] = []
    while len(json.dumps(summary, ensure_ascii=False, default=str)) > ROOM and summary["values"]:
        keep = len(summary["values"]) - max(1, len(summary["values"]) // 20)
        refs = [v["evidenceId"].split(":", 2)[2] for v in summary["values"][keep:]] + refs
        summary["values"] = summary["values"][:keep]
        listed = refs[:MAX_REFS]
        summary["leftOut"] = {"values": len(refs), "refs": ", ".join(listed), "note": "flowsheet_trace reads each by its ref." + (
            f" {len(refs) - len(listed)} more refs are left out here." if len(refs) > len(listed) else "")}
    return summary


def _sheet(inp: FlowsheetSheetInput, ctx: ToolContext) -> ToolResult:
    from .. import projects
    from ..engine import sff, sheet as sheets

    project, rid = ctx.project or projects.current(), inp.record.strip()
    try:
        record, sheet = sff.get(rid, project_id=project), sheets.sheet(rid, project_id=project)
    except sff.FlowsheetNotFound as e:
        return _refused("flowsheet_sheet", e)
    words = [w for w in inp.words.lower().split() if w]
    area = {u: a.label for a in sheet.areas for u in a.unitIds}
    units = [u for u in sheet.units if all(w in f"{u.id} {u.type} {u.type} {area.get(u.id, '')}".lower() for w in words)]
    streams = [s for s in sheet.streams if all(w in f"{s.id or s.key} {s.name or ''}".lower() for w in words)]
    exact = inp.words.strip().lower()
    if any(u.id.lower() == exact for u in units) or any((s.id or s.key).lower() == exact for s in streams):
        units, streams = [u for u in units if u.id.lower() == exact], [s for s in streams if (s.id or s.key).lower() == exact]
    into, out = {}, {}
    for s in sheet.streams:
        into.setdefault(s.sink, []).append(s.id or s.key)
        out.setdefault(s.source, []).append(s.id or s.key)
    rows = [(v.ref, v.label, v.value, v.unit) for v in sheet.results] if not words else []
    if words and len(units) + len(streams) <= 3:
        for u in units:
            totals = [c for c in (u.costs.installed, u.costs.purchase) if c]
            rows += [(v.ref, f"{u.id}, {v.label}", v.value, v.unit) for v in [*([u.duty] if u.duty else []), *totals, *u.values]]
        for s in streams:
            rows += [(v.ref, f"{s.id or s.key}, {v.label}", v.value, v.unit) for v in s.values]
    every, one = _sheet_evidence(record, sheet.provenance, rows), len(units) + len(streams) == 1
    evidence = every if one else every[:MAX_VALUES]
    summary: dict[str, Any] = {
        "recordId": rid, "title": sheet.title, "matched": {"units": len(units), "streams": len(streams)},
        "units": [{"ref": f"unit:{u.id}", "type": u.type, "area": area.get(u.id), "in": into.get(u.id, []), "out": out.get(u.id, [])}
                  for u in units] if words else
                 [f"{u.id}, {u.type}: in {', '.join(into.get(u.id, [])) or 'none'}; out {', '.join(out.get(u.id, [])) or 'none'}" for u in units],
        "streams": [{"ref": f"stream:{s.key}", **({"id": s.id} if s.id and s.id != s.key else {}), "from": s.source, "to": s.sink}
                    for s in streams] if words else [],
        "values": [{"evidenceId": e.id, "label": e.label.removeprefix(f"{record.title}: "), "value": e.value, "unit": e.unit} for e in evidence],
    }
    said = [{"ref": ref, "label": label, "value": str(value)[:MAX_WORDS]} for ref, label, value, _ in rows if value is not None and not _number(value)]
    if said:
        summary["stated"] = said  # what the file says in words: a material, a tray type
    if len(every) > len(evidence):
        summary["leftOut"] = {"values": len(every) - len(evidence)}  # `_cut` adds what it drops itself, and the note
    if any(":utility." in e.id or e.id.endswith(":derived.duty") for e in evidence):
        summary["signs"] = sheets.SIGNS
    if not words:
        summary["areas"] = [{"ref": f"area:{a.id}", "label": a.label, "units": ", ".join(a.unitIds)} for a in sheet.areas]
        summary["recycles"] = [f"{', '.join(r.unitIds)}; returns by {', '.join(r.closing)}" for r in sheet.recycles]
        if sheet.mainRoute:
            summary["mainRoute"] = ", ".join(sheet.mainRoute.unitIds)
        summary["note"] = ("A unit's ref is unit:<id> and a stream's stream:<id>. Narrow by one unit's or stream's id to read its values, "
                           "each by the ref flowsheet_trace takes.")
    summary = _cut_one(summary) if one else _cut(summary, ("units", "streams", "values"))
    shown = {v["evidenceId"] for v in summary["values"]}
    return ToolResult(summary=summary, evidence=[e for e in evidence if e.id in shown])


def _trace(inp: FlowsheetTraceInput, ctx: ToolContext) -> ToolResult:
    from .. import projects
    from ..engine import sff, sheet as sheets

    project, rid = ctx.project or projects.current(), inp.record.strip()
    try:
        record, trace = sff.get(rid, project_id=project), sheets.trace(rid, inp.ref.strip(), project_id=project)
        mark = sheets.sheet(rid, project_id=project).provenance
    except sff.FlowsheetNotFound as e:
        return _refused("flowsheet_trace", e)
    except sheets.RefRefused as e:
        return _refused("flowsheet_trace", e, "flowsheet_sheet gives a record's refs")
    evidence = _sheet_evidence(record, mark, [(trace.ref, trace.label, trace.value, trace.unit),
                                              *((c.ref, c.label, c.value, c.unit) for c in trace.contributors if c.ref)])
    ids = {e.id for e in evidence}

    def cited(ref: str | None) -> str | None:
        name = f"sheet:{rid}:{ref}"
        return name if name in ids else None

    summary: dict[str, Any] = {
        "recordId": rid, "evidenceId": cited(trace.ref), "label": trace.label, "value": trace.value, "unit": trace.unit,
        "standing": trace.standing, "words": trace.words, "basis": [f"{b.label}: {b.value}" for b in trace.basis],
        "relation": {"text": trace.equation.text, "withNumbers": trace.equation.substituted, "check": trace.equation.check}
        if trace.equation else None,
        "restsOn": [{"evidenceId": cited(c.ref), "ref": c.ref, "label": c.label, "value": c.value, "unit": c.unit, "source": c.source,
                     **({"origin": c.origin.kind} if c.origin else {})} for c in trace.contributors],
        "otherWays": [{"text": a.text, "result": a.result, "unit": a.resultUnit, "shareApart": a.residual, "words": a.words}
                      for a in trace.alternates],
        "evidenceEnds": trace.ends, "lacks": trace.gap.words if trace.gap else None,
        "settable": [{"key": s.key, "label": s.label, "relation": s.relation} for s in trace.settable],
        "usedBy": [u.ref for u in trace.usedBy],
    }
    return ToolResult(summary=_cut(summary, ("restsOn", "otherWays", "settable", "usedBy")), evidence=evidence)


def _probe(inp: FlowsheetProbeInput, ctx: ToolContext) -> ToolResult:
    from .. import projects
    from ..engine import sff, sheet as sheets

    project, rid = ctx.project or projects.current(), inp.record.strip()
    try:
        record, probe = sff.get(rid, project_id=project), sheets.probe(rid, inp.a.strip(), inp.b.strip(), project_id=project)
        mark = sheets.sheet(rid, project_id=project).provenance
    except sff.FlowsheetNotFound as e:
        return _refused("flowsheet_probe", e)
    except sheets.RefRefused as e:
        return _refused("flowsheet_probe", e, "flowsheet_sheet gives a record's refs")
    evidence = _sheet_evidence(record, mark, [
        *((s.ref, s.label, s.value, s.unit) for s in probe.shared if s.ref),
        *((q.ref, f"{b.label}, {q.label}", q.value, q.unit) for b in probe.branches for q in b.quantities if q.ref)])
    ids = {e.id for e in evidence}

    def cited(ref: str | None) -> str | None:
        name = f"sheet:{rid}:{ref}"
        return name if name in ids else None

    summary: dict[str, Any] = {
        "recordId": rid, "a": probe.a.ref, "b": probe.b.ref, "relation": probe.relation, "title": probe.title, "words": probe.words,
        "paths": [{"direction": p.direction, "units": p.unitIds, "streams": p.streamKeys} for p in probe.paths],
        "split": probe.split, "join": probe.join,
        "branches": [{"end": b.label, "streams": b.streamKeys,
                      "quantities": [{"evidenceId": cited(q.ref), "label": q.label, "value": q.value, "unit": q.unit} for q in b.quantities]}
                     for b in probe.branches],
        "branchWords": probe.branchWords,
        "shared": [{"kind": s.kind, "label": s.label, "ref": s.ref, "evidenceId": cited(s.ref), "words": s.words} for s in probe.shared],
        "noPath": probe.noPath, "limits": probe.limits,
    }
    return ToolResult(summary=_cut(summary, ("shared", "paths")), evidence=evidence)


SHEET_TOOL = register(Tool(
    name="flowsheet_sheet",
    description=(
        "Read a kept flowsheet record as a sheet: its units with the streams into and out of each, its areas, its recycles "
        "and its main route, and a run's results. Narrow by words: one unit's or stream's id gives its values, each with the "
        "ref flowsheet_trace takes and an evidence id to cite."
    ),
    input_model=FlowsheetSheetInput, run=_sheet, strict=False,
))

TRACE_TOOL = register(Tool(
    name="flowsheet_trace",
    description=(
        "Say where one value of a kept flowsheet record comes from: derived when a relation over the record's own numbers "
        "gives it back, solved by the run, given as an input, or recorded with nothing here to reproduce it. Returns the "
        "relation, what it rests on as evidence ids to cite, where the evidence ends, and the run parameters behind it."
    ),
    input_model=FlowsheetTraceInput, run=_trace, strict=False,
))

PROBE_TOOL = register(Tool(
    name="flowsheet_probe",
    description=(
        "Say how two units, streams, areas or values of a kept flowsheet record relate: in series, in one recycle, on "
        "parallel branches with where they part and meet, through a shared utility or run input, or by nothing the record "
        "shows. Returns the ways between them by unit and stream id, what they share, and what the record leaves out."
    ),
    input_model=FlowsheetProbeInput, run=_probe, strict=False,
))
