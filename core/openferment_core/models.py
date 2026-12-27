"""AnswerPlan.

The only representation of an answer in the system, defined here with every
other shape the service serves. The browser's types are generated from the
OpenAPI document the service writes from these models (`docs/api/openapi.json`
and `src/api/types.gen.ts`, `pnpm gen:api`; ADR-007), and verify fails the
build when either file drifts from them (`gen:api --check`).

THE PLAN IS NOT A TRANSCRIPT. The scripted path this replaces replayed prose a
human wrote. A plan is a set of claims, each one a sentence with no number in
it and a list of records it rests on. The browser renders the value from the
record, never from the model's text — which is what makes the model
structurally incapable of originating a quantity (§5).
"""
from __future__ import annotations

import math
import re
from typing import Annotated, Any, Literal

from pydantic import (BaseModel, ConfigDict, Field, FiniteFloat, ValidationInfo, field_validator, model_serializer,
                      model_validator)

# The provenance classes, strongest first and weakest last; the browser's union
# is generated from this one (`src/api/types.gen.ts`). The order IS the ranking:
# `weakest_provenance` walks PROVENANCE_ORDER below, which `check:plan` holds to
# these classes, so adding a class in the wrong place silently changes what a
# claim claims.
Provenance = Literal[
    "measured",
    "gold",
    "verified",
    "curated",
    "computed",
    "unverified",
    "user",
    "industry-estimate",
    "assumed",
]

# The same order as PROVENANCE_RANK in src/store.ts, member for member;
# `check:plan` parses both and fails on any difference (OF-BLD-014 §3.1, E.4).
# `computed` follows every experimental class, because no experiment stands
# behind it, and precedes `unverified`, because anyone can reproduce it from
# its basis.
PROVENANCE_ORDER: list[str] = [
    "measured",
    "gold",
    "verified",
    "curated",
    "computed",
    "unverified",
    "user",
    "industry-estimate",
    "assumed",
]

# Alpha 1.0 named `assumed` `demo` (ADR-006). Where an older store's rows
# enter (import_alpha1; migration 0003 for this schema's own rows), each
# `provenance` holding an old name is read under the new one; nothing writes
# an old name.
RENAMED_PROVENANCE = {"demo": "assumed"}


def renamed_provenance(value: Any) -> Any:
    """A JSON value with every `provenance` key that holds an old name set to
    its new one (RENAMED_PROVENANCE); every other value as it was."""
    if isinstance(value, dict):
        return {k: RENAMED_PROVENANCE.get(v, v) if k == "provenance" and isinstance(v, str)
                else renamed_provenance(v) for k, v in value.items()}
    if isinstance(value, list):
        return [renamed_provenance(v) for v in value]
    return value


Support = Literal["direct", "inferred", "unsupported"]


class Claim(BaseModel):
    """One assertion, and everything it rests on."""

    id: str
    text: str = Field(
        description=(
            "Prose with NO number in it. Name what was measured and under what "
            "conditions; the interface renders the value from the cited record."
        )
    )
    recordIds: list[str] = Field(default_factory=list)
    paperIds: list[str] = Field(default_factory=list)
    support: Support = "direct"
    # Computed server-side as the weakest of the cited records, never chosen by
    # the model. A model that grades its own evidence grades it generously.
    provenance: Provenance = "unverified"
    # OF-BLD-014 §5.1: sentences the claim quotes, each checked verbatim
    # against its passage, and computed values it rests on, by evidence id.
    passages: list[PassageRef] = Field(default_factory=list)
    evidenceIds: list[str] = Field(default_factory=list)
    # OF-BLD-015 §7.2: module rows it rests on, as `<module>/<kind>/<id>`,
    # each returned by a module's read tool in this run.
    moduleRefs: list[str] = Field(default_factory=list)
    # ADR-006: the numbers it states, each typed with its origin; its text holds none.
    values: list[ClaimValue] = Field(default_factory=list)


class PassageRef(BaseModel):
    """A sentence a claim quotes, and the passage it stands in."""

    passageId: str
    quote: str


TraceKind = Literal["coverage", "tool", "restart", "final"]
StopReason = Literal["done", "rounds", "calls", "cost", "time"]


class TraceStep(BaseModel):
    """One step of Postdoc's loop, as the browser shows it."""

    n: int
    kind: TraceKind
    tool: str | None = None
    input: dict[str, Any] | None = None
    # One line, written by code.
    summary: str
    ms: int
    ok: bool


class Usage(BaseModel):
    inputTokens: int = 0
    outputTokens: int = 0
    # Prompt tokens read from and written to the prompt cache (OF-BLD-014
    # §3.3). `inputTokens` excludes both, as the API reports it.
    cacheReadTokens: int = 0
    cacheWriteTokens: int = 0
    # Computed from the response's own token counts, not estimated. Surfaced in
    # the UI because a visible per-query cost is what makes budget gating real
    # rather than theoretical.
    costUsd: float = 0.0
    # The models that answered, in order: one, or the primary and the model it
    # fell back to (llm.py). Empty for a saved fixture that never called one.
    models: list[str] = Field(default_factory=list)


# ── Coverage (OF-BLD-015 §7.1) ─────────────────────────────────────────
#
# Before Postdoc's first turn, code sweeps every module store for what the
# question names, so Postdoc never calls a thing absent that a screen shows.

# The one state every module row reads as (OF-BLD-015 §7.2). It is computed
# in `module_stores.py` from the module's own word (a record's provenance, a
# runbook's status and lock, a check's state), never chosen by a model.
ModuleState = Literal["open", "fenced", "approved", "locked", "proposed", "retired"]
ModuleName = Literal["runbooks", "geneos", "fermos", "pureos", "proforma", "biorepo", "guild", "primer", "intake",
                     "home"]


class CoverageHit(BaseModel):
    """One row of one module that the question names."""

    # `<module>/<kind>/<id>`, the id a claim cites it by.
    ref: str
    id: str
    kind: str
    label: str
    state: ModuleState


class ModuleCoverage(BaseModel):
    """What the sweep found in one module."""

    module: ModuleName
    label: str
    # How many rows match; `hits` lists at most COVERAGE_HITS of them.
    count: int = 0
    hits: list[CoverageHit] = Field(default_factory=list)
    # The question names the module itself ("what is open in Runbooks").
    named: bool = False
    # Set when a read leaves part of the module out (module_stores.PARTIAL), in words.
    partial: str | None = None
    # Set when the module's store could not be read, in words.
    error: str | None = None


class ModuleRow(BaseModel):
    """One row a module's read tool returns: what the
    module holds, where it stands, and how it is marked."""

    module: ModuleName
    kind: str
    id: str
    # `<module>/<kind>/<id>`, what a claim cites.
    ref: str
    label: str
    # Computed from `status` by module_stores, never by a model.
    state: ModuleState
    # The module's own word: a record's provenance, a runbook status, an ingest state.
    status: str
    # The row's provenance mark when the module keeps one; null for a row
    # that carries none (a lesson, a unit operation).
    provenance: Provenance | None = None
    detail: dict[str, Any] = Field(default_factory=dict, description=(
        "A few named fields of the row, each text cut at 300 characters and each list at its first ten. Each kind's "
        "fields are its own, named kind by kind in docs/TOOLS.md (Module reads; module_stores.DETAIL)."))


class ModuleRead(BaseModel):
    """What a module's read tool (`<module>_read`) answers as
    its summary, beside the rows themselves on the result's `rows`."""

    module: str = Field(description="The module, by the name the rail gives it (BioRepo, fermOS).")
    count: int = Field(description="How many of the module's rows the read matches, every one.")
    returned: int = Field(description="How many of those `rows` holds, the read's limit at most, in the order the "
                                      "read ranks them.")
    states: dict[str, int] = Field(description="Every match counted by its state (open, fenced, approved, locked, "
                                               "proposed, retired); a state no match holds is left out.")
    rows: list[dict[str, Any]] = Field(description="The rows returned, each a ModuleRow with its module left out.")
    note: str | None = Field(default=None, description=(
        "Present when rows were left out so that the result stays readable: a sentence saying so, and how to read the "
        "rest."))
    partial: str | None = Field(default=None, description=(
        "Present when the read leaves part of the module out, in every read of that module: a sentence naming what "
        "the read leaves out and where that waits (module_stores.PARTIAL). BioRepo's read holds one."))


class AuditEntry(BaseModel):
    """One row of the audit table: a write a model, an MCP
    client or a named person made, a proposal a person carried out or
    dismissed, or a request that named its own key. `agent` is `model` for a
    model's or an assistant's write and `person` for a person's; `who` names
    it, an MCP client by its `<name>/<version>`. A row of the model's lane
    names the door its write came in by in `detail.via`: `postdoc` (Postdoc's
    loop), `mcp` (the MCP server in its own process) or `http` (the tool
    door's X-OpenFerment-Assistant header)."""

    at: str = Field(description="When the row was written, ISO 8601 in UTC (`+00:00`).")
    agent: Literal["model", "person"]
    # The model id, an assistant's declared name, or the person's name.
    who: str
    module: ModuleName
    action: str
    # The state the write left behind, or `proposed`, `done`, `dismissed`.
    state: str
    target: str | None = Field(default=None, description=(
        "What the write was on, by its id (a catalogue entry's as `<kind>/<id>`); left out for a write that names "
        "none."))
    askId: str | None = Field(default=None, description=(
        "The ask of Postdoc's the write was part of; left out for a write from outside an ask."))
    effort: str | None = Field(default=None, description=(
        "The effort the service's model ran at, for a write of Postdoc's; left out for a person's write and for an "
        "outside assistant's, since no model of the service ran for it."))
    detail: dict[str, Any] = Field(default_factory=dict, description=(
        "What the write was, in the action's own names: the tool and the kind of what it kept, the ids it made, and "
        "the note its call carried, where the call takes one (a module write, a catalogue entry, a study scenario, "
        "an engine run, a flowsheet import); a gated write's row names its proposal (`proposalId`) and gate, and the "
        "proposal keeps the call's note. For a write of the model's lane, the door it came in by (`via`: postdoc, "
        "mcp or http)."))


class AuditRow(AuditEntry):
    """One row of the project's audit log as `GET /api/audit` serves it: the
    entry its write left, under the row's own id, its null fields left out as
    an answer over MCP leaves them out."""

    id: str = Field(description=(
        "The row's id, a string of digits, the id the answer of the write that made it names (a tool's `auditIds`)."))
    # Every row the log serves holds its detail, `{}` for a write that names nothing more.
    detail: dict[str, Any] = Field(description=AuditEntry.model_fields["detail"].description)


ProposalState = Literal["proposed", "done", "dismissed"]


class Proposal(BaseModel):
    """What a model asked for at a gate, until a person
    carries it out or dismisses it on Home."""

    id: str
    at: str
    module: ModuleName
    action: str
    gate: str
    title: str
    why: str
    # What the button does, in words, and where it takes the person when the
    # server cannot act itself.
    how: str
    route: str | None = None
    server: bool = False
    target: str | None = None
    fields: dict[str, str] = Field(default_factory=dict)
    note: str = ""
    # The model that proposed it.
    by: str
    askId: str | None = None
    state: ProposalState = "proposed"
    carriedOutBy: str | None = None
    carriedOutAt: str | None = None
    result: str | None = None


class Proposals(BaseModel):
    """The project's proposals, as `proposals.read` gives them."""

    version: Literal[1] = 1
    proposals: list[Proposal] = Field(default_factory=list)


class ProposalAction(BaseModel):
    """A person carrying out or dismissing a proposal."""

    person: str
    reason: str = ""
    # The Guild person id the browser is acting as: a check is asked for by a
    # person on Guild, which knows people by id, never by the reviewer name
    # (OF-BLD-016 §1.R finding 11). None when nobody is chosen.
    actingId: str | None = None


class CoverageMap(BaseModel):
    """The sweep, module by module, in the order the rail lists them."""

    # Names the question was found to hold, in its own words.
    entities: list[str] = Field(default_factory=list)
    searched: int = 0
    found: int = 0
    modules: list[ModuleCoverage] = Field(default_factory=list)


class AnswerPlan(BaseModel):
    question: str
    claims: list[Claim] = Field(default_factory=list)
    gaps: list[str] = Field(default_factory=list, description="What evidence is missing.")
    declined: str | None = Field(
        default=None,
        description="Set when the corpus cannot support an answer. Says what is missing.",
    )
    usage: Usage = Field(default_factory=Usage)

    # Not part of §3's shape and deliberately additive: how many claims the
    # validator dropped, and why. §5 requires rejections to be counted, and a
    # count that only reaches a log file is a count nobody looks at.
    rejected: int = 0
    rejectionReasons: list[str] = Field(default_factory=list)

    # OF-BLD-014 §5.1: what the agent's claims may cite beyond records — the
    # computed values and the passages its tools returned and its claims
    # cite — and how the loop ran and why it stopped.
    evidence: list[Evidence] = Field(default_factory=list)
    passages: list[Passage] = Field(default_factory=list)
    trace: list[TraceStep] = Field(default_factory=list)
    stopped: StopReason = "done"
    # OF-BLD-015 §7.1: the modules swept before the first turn, and what each
    # held. The answer's footer reads it; null when no sweep ran.
    coverage: CoverageMap | None = None
    # OF-BLD-015 §7.2: the module rows the claims cite.
    rows: list[ModuleRow] = Field(default_factory=list)
    # OF-BLD-014 §9.2: a runbook the agent drafted, its numbers written by the
    # service (runbook_draft.py), for a person to adopt and lock.
    runbookDraft: "RunbookDraft | None" = None
    # The conversation and the turn the service kept this answer as
    # (postdoc/conversations.py); None when none was kept.
    conversationId: str | None = None
    turnId: str | None = None
    # What the person was pointing at on a flowsheet's sheet when they asked,
    # as the service read it (sheet_context.py); null for a question asked
    # with nothing pointed at.
    context: TurnContext | None = None


# ── what a question points at on a sheet (sheet_context.py) ────────────


class ProbePair(BaseModel):
    """The two ends of a probe, each a ref of the sheet's grammar
    (docs/api/sff.md)."""

    a: str = Field(min_length=1, max_length=400)
    b: str = Field(min_length=1, max_length=400)


class AskContext(BaseModel):
    """What the person is pointing at as they ask: the flowsheet record, the
    refs selected on its sheet, the value whose trace is open and the probe
    whose answer is. Refs alone: the service reads every label and value from
    its own record."""

    flowsheetId: str = Field(min_length=1, max_length=200)
    refs: list[Annotated[str, Field(min_length=1, max_length=400)]] = Field(default_factory=list, max_length=12)
    trace: str | None = Field(default=None, max_length=400)
    probe: ProbePair | None = None


class ContextRef(BaseModel):
    """One thing pointed at, as the record states it: a value with its unit,
    or a unit, a stream or an area, which holds no value of its own.
    `target` is the unit or the stream it stands on."""

    ref: str
    label: str
    value: bool | float | str | None = None
    unit: str = ""
    target: str | None = None


class TurnContext(BaseModel):
    """What a question was pointing at, resolved from the service's own
    record and kept with its turn. `trace` and `probe` are the ones that
    resolved; `unresolved` says in words what did not."""

    flowsheetId: str
    runId: str | None = None
    title: str
    refs: list[ContextRef] = Field(default_factory=list)
    trace: str | None = None
    probe: ProbePair | None = None
    unresolved: list[str] = Field(default_factory=list)


def weakest_provenance(provenances: list[str]) -> str:
    """The weakest class among cited records — provenance propagation (§3).

    A claim is worth exactly as much as its worst evidence. Citing one gold
    record and one industry estimate does not make a claim gold; it makes it an
    industry estimate with a gold record standing next to it.

    Unknown classes are treated as the weakest thing there is rather than
    ignored, because an unrecognised provenance is not a reason for confidence.
    """
    if not provenances:
        return "unverified"
    ranked = [
        PROVENANCE_ORDER.index(p) if p in PROVENANCE_ORDER else len(PROVENANCE_ORDER)
        for p in provenances
    ]
    worst = max(ranked)
    return PROVENANCE_ORDER[worst] if worst < len(PROVENANCE_ORDER) else "assumed"


class PriorTurn(BaseModel):
    """One earlier turn of the conversation a follow-up belongs to, in words:
    the question as the person asked it, and the claims' text, the gaps and
    the decline of the plan that answered it. The validator already held each
    of these to Rule 1; the loop drops any that still holds a number. No
    value or quote travels: a follow-up searches again before it cites.
    `context` is one line naming what the question pointed at on a sheet, by
    ref, so "this one" in a later question can be read."""

    question: str
    context: str | None = None
    claims: list[str] = Field(default_factory=list)
    gaps: list[str] = Field(default_factory=list)
    declined: str | None = None


class AskRequest(BaseModel):
    question: str
    # The earlier turns of the same conversation, oldest first, for a caller
    # that names no conversation. A follow-up in a conversation the service
    # keeps reads the service's history, and this is not read.
    history: list[PriorTurn] = Field(default_factory=list)
    # The conversation this question continues or starts, and the turn it is,
    # by the ids the page made (or the service makes them): the service keeps
    # the turn under them (postdoc/conversations.py).
    conversationId: str | None = Field(default=None, max_length=200)
    turnId: str | None = Field(default=None, max_length=200)
    # Who asks.
    by: str = Field(default="", max_length=200)
    # What the person is pointing at on a flowsheet's sheet as they ask.
    context: AskContext | None = None


TurnStatus = Literal["running", "answered", "failed", "stopped", "interrupted"]


class TurnError(BaseModel):
    message: str
    remedy: str


class LiveTurn(BaseModel):
    """One turn of a Postdoc conversation (the browser's `LiveTurn`,
    src/lib/postdoc.ts): the question, its loop's steps, the validated plan or
    the failure in words, and its status. The service keeps it
    (postdoc/conversations.py) with who asked and the artifacts its tool calls
    produced; a turn the service was answering when it stopped reads
    `interrupted`."""

    id: str
    question: str
    askedAt: str
    steps: list[TraceStep] = Field(default_factory=list)
    plan: AnswerPlan | None = None
    error: TurnError | None = None
    status: TurnStatus
    by: str | None = None
    artifactIds: list[str] = Field(default_factory=list)
    # What the question pointed at on a sheet, as the service read it when it was asked.
    context: TurnContext | None = None


class LiveConversation(BaseModel):
    """A Postdoc conversation, its turns oldest first (the browser's
    `LiveConversation`, src/lib/postdoc.ts; GET /api/conversations/{id})."""

    id: str
    title: str
    startedAt: str
    turns: list[LiveTurn] = Field(default_factory=list)


class ToolCallRecord(BaseModel):
    """One tool call a turn made (GET /api/conversations/{id}/turns/{turn}/calls):
    the tool, what it was asked, what it answered the model, and what it
    offered to cite, by id."""

    seq: int
    turnId: str
    tool: str
    input: dict[str, Any]
    summary: dict[str, Any] = Field(default_factory=dict)
    error: str | None = None
    evidenceIds: list[str] = Field(default_factory=list)
    recordIds: list[str] = Field(default_factory=list)
    passageIds: list[str] = Field(default_factory=list)
    artifactIds: list[str] = Field(default_factory=list)
    by: str
    at: str


# ── Intake (OF-BLD-012 §2.5, §5) ────────────────────────────────────────


class FetchedSection(BaseModel):
    """One section of a paper's own text."""

    id: str
    heading: str
    text: str


class FetchLicense(BaseModel):
    """What the JATS <license> element said, or what an OSTI report or an SGD
    strain entry states of itself. Stored beside every fetched text, because
    Europe PMC's open-access subset spans several licences and the text is
    kept local partly on that account (§2.2)."""

    href: str | None = None
    text: str | None = None


FetchStatus = Literal["complete", "failed:fetch", "failed:parse"]
# Who served a fetched text: Europe PMC's JATS, an OSTI report's PDF, or a
# Saccharomyces Genome Database strain entry. A file cached before
# the field existed was fetched from Europe PMC, and reads as such.
FetchSource = Literal["europepmc", "osti", "sgd", "upload", "paste"]


class FetchResult(BaseModel):
    """What a collector's split produced (literature/collectors.py), before it
    becomes Markdown for Sci RAG Kit. A failure is a result with a reason, and
    the collector says it in words (`NotCollected`)."""

    paperId: str
    pmcid: str | None = None
    status: FetchStatus
    reason: str | None = None
    fetchedAt: str
    license: FetchLicense | None = None
    sections: list[FetchedSection] = Field(default_factory=list)
    # Size of the document as received: the XML, the PDF or the JSON. A sanity
    # figure for the batch table and the quickest tell that a "success" was
    # actually an error page.
    bytes: int = 0
    source: FetchSource = "europepmc"


CollectStatus = Literal["ingested", "linked", "held", "failed"]


class CollectOutcome(BaseModel):
    """What Intake did with one document (ADR-002): `ingested`, stored in the
    kit for the first time; `linked`, the kit held the same text already and
    the project now holds it too; `held`, the project held it before;
    `failed`, nothing stored, and `reason` says why. `transient` marks a
    failure that was the network's condition, worth asking again."""

    status: CollectStatus
    documentId: str | None = None
    collector: str
    identifier: str
    title: str
    licenceClass: str
    licence: FetchLicense | None = None
    sections: int = 0
    tables: int = 0
    chunks: int = 0
    reason: str | None = None
    transient: bool = False


class CollectRequest(BaseModel):
    """POST /api/intake/collect: a paper, a report or a strain entry by its
    identifier (a PMCID, a DOI, `PMID:<id>`, `OSTI:<id>`, `SGD:<SGDID>`, an
    osti.gov or a yeastgenome.org address), who asked, and why."""

    identifier: str = Field(min_length=1, max_length=500)
    by: str = Field(min_length=1, max_length=200)
    reason: str = Field(default="", max_length=2000)


class PasteRequest(BaseModel):
    """POST /api/intake/paste: text a person pasted, its title, where it came
    from, the licence class they chose and what they say of the licence."""

    title: str = Field(min_length=1, max_length=500)
    text: str = Field(min_length=1, max_length=2_000_000)
    by: str = Field(min_length=1, max_length=200)
    url: str = Field(default="", max_length=2000)
    licenceClass: str = Field(default="unknown", max_length=40)
    licence: str = Field(default="", max_length=2000)
    reason: str = Field(default="", max_length=2000)


class LiteratureDocument(BaseModel):
    """One document a project holds (GET /api/literature/documents)."""

    documentId: str
    title: str
    authors: list[str] = Field(default_factory=list)
    year: int | None = None
    doi: str | None = None
    journal: str | None = None
    citation: str | None = None
    source: str
    sourceRef: str | None = None
    licenceClass: str
    chunks: int
    collector: str | None = None
    selection: dict[str, Any] = Field(default_factory=dict)
    linkedBy: str
    linkedAt: str


class SearchHit(BaseModel):
    """One passage of the project's documents a search found
    (GET /api/literature/search): where it stands, its words, and how it was
    found. `passageId` is the passage the reader opens and a quote anchors to."""

    documentId: str
    passageId: str
    title: str
    text: str
    sectionPath: str | None = None
    citation: str | None = None
    licenceClass: str
    year: int | None = None
    score: float
    layers: list[str] = Field(default_factory=list)
    isTable: bool = False


class SearchResponse(BaseModel):
    """GET /api/literature/search: the hits, best first, and the retrieval
    layers that timed out or failed, so a narrow result says why."""

    query: str
    profile: str
    hits: list[SearchHit] = Field(default_factory=list)
    degradedStages: list[str] = Field(default_factory=list)


class LiteratureStats(BaseModel):
    """GET /api/literature/stats, in the kit's own names: the project's
    documents, their chunks and their citations, counted by licence class,
    source and embedding version, and the project's concept graph, the
    entities its passages name and the relationships they hold
    (literature/graph.py). Communities stay unbuilt, so they count 0."""

    documents: int
    chunks: int
    citations: int
    entities: int
    relationships: int
    communities: int
    license_classes: dict[str, int]
    sources: dict[str, int]
    embedding_versions: dict[str, int]


class LiteratureQuestion(BaseModel):
    """POST /api/literature/answer: a question for a cited answer over the
    project's documents."""

    question: str = Field(min_length=1, max_length=2000)
    topK: int = Field(default=8, ge=1, le=20)


class ExtractionSummary(BaseModel):
    """What a document's kept extraction found, for the page that lists the
    document: when it ran, the candidates anchoring kept and refused, and the
    models that answered (the primary, then any it fell back to)."""

    at: str
    kept: int
    refused: int
    models: list[str] = Field(default_factory=list)


class OverlayPaper(BaseModel):
    """One document the project holds, as the overlay carries it (§2.1;
    ADR-002): its passages in the kit as its sections, its citation, its
    licence and who served it, and what its kept extraction found. The
    browser makes a paper of it, which BioRepo, the review card, the reader
    and Witness read."""

    ingest: str
    textSource: Literal["full-text"]
    sections: list[FetchedSection] = Field(default_factory=list)
    license: str | None = None
    fetchedAt: str | None = None
    reason: str | None = None
    # Who served the text, so the reader names its source.
    source: FetchSource = "europepmc"
    # The citation the kit holds for it, and its licence class.
    title: str | None = None
    authors: list[str] = Field(default_factory=list)
    year: int | None = None
    journal: str | None = None
    doi: str | None = None
    pmcid: str | None = None
    url: str | None = None
    licenceClass: str | None = None
    # None when no extraction of this run is kept: never extracted, or an
    # extraction that found nothing, which is not kept (extract.extract_paper).
    extraction: ExtractionSummary | None = None


class Overlay(BaseModel):
    """GET /api/biorepo/overlay (§2.1). The browser's store applies it in one
    action when it arrives; a project's records reach the page through it.

    `papers`, the documents the project holds in the kit (ADR-002); `runs`
    and `candidates` recomputed from the project's candidates against the
    values reviewers typed by `witness.py` (§6.2); `records` from the
    project's decisions (§7).

    `candidates` and `runs` are a LIST OR NULL. The service
    always sends the full list, so an empty list means the extractor produced
    nothing and the store drops what it had. `None` means "not supplied" and
    the store keeps what it had — nothing here sends it, and it exists so that
    "empty" and "unknown" can never be the same value again."""

    papers: dict[str, OverlayPaper] = Field(default_factory=dict)
    records: dict[str, "ReviewDecision"] = Field(default_factory=dict)
    candidates: list["Candidate"] | None = Field(default_factory=list)
    runs: list["ExtractRun"] | None = Field(default_factory=list)


# ── Extraction and review (OF-BLD-012 §2.5, §6, §7) ──────────────────────

RecordStatus = Literal["unverified", "verified", "rejected"]
# The browser names it `ExtractorRun` too (src/lib/review.ts). 'claude-1' is the
# first run that runs for real: Claude Opus 5.5, with Claude Sonnet 5.5 where
# Opus declined (llm.py).
ExtractorRun = Literal["claude-1"]
Outcome = Literal["match", "value_mismatch", "unit_error", "span_error", "miss"]


class AuditEvent(BaseModel):
    """One entry in a record's audit trail. Mirrors the browser's AuditEvent."""

    at: str
    who: str
    action: str
    from_: Any | None = Field(default=None, alias="from")
    to: Any | None = None

    model_config = {"populate_by_name": True}


# ── typed quantities with origins (ADR-006; execution prompt §4.6) ─────
#
# Every number a model, a person or a library supplies enters as a
# `Quantity` with an `Origin`. Provenance is computed from origins by code
# (`basis.basis_provenance`), never set by a model or a person. A model's
# number is an estimate: its origin names the model, whatever rests on it is
# `assumed`, it is never averaged into evidence, and no record store takes it
# (`basis.refuse_estimates`).

OriginKind = Literal["record", "artifact", "person-assumption", "model-estimate", "measurement", "library-default",
                     "convention"]
# The origins a value set for one run can have (an `Override`'s `origin`): a
# named person's assumption, a model's estimate, and a reading a person
# deposited at the bench (a measurement, ADR-006).
OverrideOrigin = Literal["person-assumption", "model-estimate", "measurement"]
# A deposition's reading as a measurement names it: `<deposition id>/<entry id>`.
READING_REF = re.compile(r"^[^/\s]{1,200}/[^/\s]{1,200}$")
# The validation context a request form sets (EngineInput, ScenarioValue, a
# tool's quantity): a measurement there may leave its reading's time and its
# depositor to the service, which fills both from the deposition before
# anything runs (measurements.py).
READING_TO_FILL = "reading-to-fill"


class Origin(BaseModel):
    """Where a number came from (ADR-006)."""

    kind: OriginKind
    # The record, the artifact or the library entry it was read from; a
    # measurement's reading, `<deposition id>/<entry id>`.
    ref: str | None = None
    # The person who typed it, the id of the model that estimated it, or the
    # person who deposited the reading.
    by: str | None = None
    # The day it was typed, the moment it was estimated, or the time the
    # reading was taken.
    at: str | None = None
    # What it rests on, in words.
    note: str | None = None

    @model_validator(mode="after")
    def _names_its_source(self, info: ValidationInfo) -> "Origin":
        if self.kind in ("person-assumption", "model-estimate") and not (self.by or "").strip():
            who = "the person who typed it" if self.kind == "person-assumption" else "the model that estimated it"
            raise ValueError(f"a {self.kind} names {who} (by)")
        if self.kind in ("record", "artifact", "library-default") and not (self.ref or "").strip():
            raise ValueError(f"a {self.kind} origin names what it was read from (ref)")
        if self.kind == "measurement":
            if not READING_REF.fullmatch((self.ref or "").strip()):
                raise ValueError("a measurement names the reading it is as <deposition id>/<entry id> (ref)")
            if not (self.at or "").strip() and not (info.context or {}).get(READING_TO_FILL):
                raise ValueError("a measurement names the time its reading was taken (at)")
        return self


def _reading_may_wait(value: Any, handler: Any, info: ValidationInfo) -> Any:
    """A request form's quantity (EngineInput, ScenarioValue, a tool's
    quantity): one whose origin is a measurement is validated with the
    context that lets its reading's time and its depositor wait for the
    service, which fills both from the deposition (measurements.py); every
    other quantity is validated as it stands."""
    origin = value.get("origin") if isinstance(value, dict) else None
    if isinstance(origin, dict) and origin.get("kind") == "measurement":
        return Quantity.model_validate(value, context={**(info.context or {}), READING_TO_FILL: True})
    return handler(value)


class Quantity(BaseModel):
    """A value and its unit; a categorical field carries a string value. A
    number a model, a person or a library supplies carries its origin
    (ADR-006); a value code derives from another (the SI form of a record's
    value) carries none, the thing it was derived from being its source."""

    value: float | str
    unit: str
    # What the value is reckoned on, in words (dry basis, per litre of
    # broth); None when the unit says it all.
    basis: str | None = None
    low: float | None = None
    high: float | None = None
    origin: Origin | None = None

    @model_serializer(mode="wrap")
    def _as_before_when_bare(self, handler: Any):
        # A quantity with no basis, range or origin is written as it was
        # before they existed, so a stored output's hash and a stored
        # record's row read the same (ADR-006). Left without a return
        # annotation, its JSON schema is its fields', the shape it writes
        # with the unset ones left out.
        out = handler(self)
        if isinstance(out, dict):
            for k in ("basis", "low", "high", "origin"):
                if out.get(k) is None:
                    out.pop(k, None)
        return out


class RunInput(BaseModel):
    """One input of an engine run: its name, and its value as a quantity
    with its origin (ADR-006)."""

    name: str
    quantity: Quantity


def non_finite(q: Quantity) -> str | None:
    """Which of a quantity's numbers is NaN or infinite, in words (`its value
    is NaN`, `its high is infinite`); None when each is finite. A JSON
    request can carry either (Python reads `NaN`, `Infinity` and a number
    past a float's range), and every door that takes a run's values refuses
    one before anything computes (alpha 2.2 D0.6)."""
    for k in ("value", "low", "high"):
        v = getattr(q, k)
        if isinstance(v, float) and not math.isfinite(v):
            return f"its {k} is {'NaN' if math.isnan(v) else 'infinite'}"
    return None


# The smallest integer a float cannot hold: the midpoint between a float's
# largest value (2**1024 - 2**971) and 2**1024, which rounds up past the range.
FLOAT_EDGE = 2**1024 - 2**970


def float_holds(n: int) -> bool:
    """Whether a JSON integer fits a float, as every number the service
    keeps does: Python reads an integer literal of any length, and one past
    a float's range is no number a run's output, a diagnostic or a quantity
    can hold (`float(n)` raises OverflowError exactly when this is False)."""
    return abs(n) < FLOAT_EDGE


# What a quantity and its origin hold, and nothing beside: a request that
# carries any other field, a number among them, is refused (docs/api/engines.md).
QUANTITY_FIELDS = frozenset({"value", "unit", "basis", "low", "high", "origin"})
ORIGIN_FIELDS = frozenset({"kind", "ref", "by", "at", "note"})


class EngineInput(RunInput):
    """A value a run sets: a parameter's key and a typed quantity in that
    parameter's unit (the shape a run's inputs have), carrying the person or
    the model that set it and the day it was set (`origin.at`), as an
    Override and a scenario's value carry theirs; or a reading a person
    deposited at the bench (a `measurement`, its `ref` the reading's
    `<deposition id>/<entry id>`), its value and unit the reading's own,
    which the service looks up in the project's depositions before anything
    runs, filling the reading's time and its depositor where the request
    leaves them out (measurements.py). It holds those fields alone, and a
    value, low or high that is true or false is refused, as an Override
    refuses one."""

    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=200)

    @field_validator("quantity", mode="wrap")
    @classmethod
    def _a_reading_may_wait_for_its_time(cls, value: Any, handler: Any, info: ValidationInfo) -> Any:
        return _reading_may_wait(value, handler, info)

    @model_validator(mode="before")
    @classmethod
    def _a_quantity_holds_its_own_fields(cls, data: Any) -> Any:
        if not isinstance(data, dict) or not isinstance(data.get("quantity"), dict):
            return data
        name, q = data.get("name"), data["quantity"]
        stray = sorted(set(q) - QUANTITY_FIELDS)
        if isinstance(q.get("origin"), dict):
            stray += [f"origin.{k}" for k in sorted(set(q["origin"]) - ORIGIN_FIELDS)]
        if stray:
            raise ValueError(f"{name}: a quantity holds {', '.join(sorted(QUANTITY_FIELDS))} and its origin "
                             f"{', '.join(sorted(ORIGIN_FIELDS))}; {', '.join(stray)} is none of them")
        for k in ("value", "low", "high"):
            if isinstance(q.get(k), bool):
                raise ValueError(f"{name}: a quantity's {k} is a number or words, never true or false")
        return data

    @model_validator(mode="after")
    def _names_who_set_it(self) -> "EngineInput":
        infinite = non_finite(self.quantity)
        if infinite:
            raise ValueError(f"{self.name}: {infinite}, and a number a run sets is finite; nothing runs on it")
        origin = self.quantity.origin
        if origin is None or origin.kind not in ("person-assumption", "model-estimate", "measurement"):
            raise ValueError(f"{self.name}: a value a run sets is a person's assumption or a model's estimate, its "
                             "origin naming who set it (person-assumption or model-estimate, with by), or a "
                             "deposition's reading, its origin naming the reading (measurement, with ref)")
        if origin.kind != "measurement" and not (origin.at or "").strip():
            raise ValueError(f"{self.name}: a value a run sets says when it was set (quantity.origin.at), and the "
                             "day enters the run's basis")
        return self


class ClaimValue(BaseModel):
    """A number a claim states, apart from its words (ADR-006): what it is,
    and the quantity with its origin, which the validator computes from what
    the plan names. A value read from a computed value or a record names it
    in `source` and carries that origin; the answering model's estimate
    carries `model-estimate` with the model's id, and the claim that states
    it is `assumed`."""

    label: str
    quantity: Quantity
    # The evidence id or the record id the value was read from; None for an estimate.
    source: str | None = None


class Range(BaseModel):
    low: float
    high: float


# How §2.4 rule 3 found the value in the sentence (OF-BLD-012.1 F1.2).
# Computed by the anchoring rules; never set by a model or a reviewer.
ValueBasis = Literal[
    "exact", "converted", "range-midpoint", "range-low", "range-high", "negation"
]


class Candidate(BaseModel):
    """An extraction the anchoring rules accepted (§2.4), before any human has
    looked at it. Mirrors the browser's ExtractionRecord minus the four fields
    review owns — audit, gold, corrected, reviewer — because a candidate has
    no review history yet and must not be able to claim one.

    Provenance and status are fixed at 'unverified' by construction. The model
    does not get a slot to set either.
    """

    id: str
    paperId: str
    sectionId: str
    quote: str
    field: str
    value: float | str
    unit: str
    si: Quantity
    confidence: float = 0.0
    status: RecordStatus = "unverified"
    provenance: Provenance = "unverified"
    # OF-BLD-014 §2.1. `organism` is the strain id when anchoring resolved the
    # extractor's wording to one (`validate.strain_id`), the wording otherwise;
    # `organismText` keeps the wording when it was resolved.
    organism: str | None = None
    organismText: str | None = None
    # What the cells were fed, in the paper's words. Kept only when the words
    # stand in the cited section and carry no number; dropped otherwise, with
    # the candidate kept and the drop counted (`ExtractResponse.fieldDrops`).
    carbonSource: str | None = None
    componentTag: str | None = None
    goldOnly: bool | None = None
    extractorRun: ExtractorRun = "claude-1"
    rejectReason: str | None = None
    isPrimary: bool = True
    citesRecordId: str | None = None
    method: str | None = None
    numbering: str | None = None
    curationRef: str | None = None
    range: Range | None = None
    comparativeBaseline: str | None = None
    negativeResult: bool | None = None
    valueBasis: ValueBasis | None = None


# The rules `biorepo.write` refuses a decision under (OF-BLD-012.1 §2.3),
# `biorepo.RULES` in this order: no such record, no reviewer named, no full
# text to verify against, a quote that fails anchoring, a paper with no
# identifier, a value that does not convert into its field's unit, a status
# the decision cannot hold, and a model's estimate (ADR-006).
DecisionRule = Literal["record", "reviewer", "fulltext", "quote", "paper", "unit", "status", "estimate"]


class DecisionCheck(BaseModel):
    """What `POST /api/biorepo/check` answers: whether
    `biorepo.write` would store this decision, and the rule it would refuse
    it under, with why (both null when it would store it). The browser asks
    before the reviewer presses the key, so the screen says what the service
    would say."""

    ok: bool
    rule: DecisionRule | None = None
    why: str | None = None


# The rules `guild.write_evidence` refuses an entry under, `guild.RULES` in
# this order.
GuildRule = Literal["name", "role", "added", "duplicate", "person", "skill", "source", "observer", "authority",
                    "outcome", "note", "date", "evidence", "policy"]


class EvidenceCheck(BaseModel):
    """What `POST /api/guild/check` answers: whether `guild.write_evidence`
    would keep this entry, and the rule it would refuse it under, with why
    (both null when it would keep it). The sign-off sheet asks before anyone
    signs, so it says what the service would say."""

    ok: bool
    rule: GuildRule | None = None
    why: str | None = None


class DroppedCandidate(BaseModel):
    """A candidate anchoring refused (§2.4), kept beside the survivors so the
    run can be scored honestly (§6.2): a candidate whose value agreed with a
    value a reviewer typed and whose quote failed is a `span_error` in
    Witness — the extractor
    produced it, and dropping it from BioRepo does not undo that. Never enters
    BioRepo; never repaired."""

    paperId: str
    sectionId: str
    field: str
    value: float | str | None = None
    unit: str = ""
    rule: str
    detail: str = ""


class ExtractRunResult(BaseModel):
    """One reference, a value a reviewer typed, scored against a run (§6.2)."""

    goldRecordId: str
    outcome: Outcome
    extracted: Quantity | None = None


class ExtractRunFalsePositive(BaseModel):
    """A candidate a reviewer rejected — the only way one gets here (§6.2)."""

    id: str
    paperId: str
    field: str
    extracted: Quantity
    note: str


class ExtractRun(BaseModel):
    """Mirrors the browser's RunOutput: what Witness computes metrics from."""

    run: ExtractorRun
    results: list[ExtractRunResult] = Field(default_factory=list)
    falsePositives: list[ExtractRunFalsePositive] = Field(default_factory=list)
    # The models that answered the run's papers, from their usage records.
    models: list[str] = Field(default_factory=list)


class ReviewDecision(BaseModel):
    """What a reviewer decided about one record (§7.1).

    The first six fields are exactly the browser's DurableReviewDecision — the
    shape the Durable tier already persists — so a decision made offline and a
    decision posted to the service are the same object. The rest say which
    record, when, and, for a decision that re-anchors the record to another
    sentence of the paper, the replacement span.
    """

    status: RecordStatus
    provenance: Provenance
    gold: Quantity | None = None
    corrected: Quantity | None = None
    rejectReason: str | None = None
    reviewer: str | None = None
    recordId: str
    at: str
    quote: str | None = None
    sectionId: str | None = None


class BioRepo(BaseModel):
    """A project's standing review decisions (§2.2, §7.1), as `biorepo.read`
    replays them from the decision rows: human decisions and the short quotes
    that anchor them. This IS the project's records growing.

    `decisions` is keyed by recordId. `records` holds the candidates those
    decisions were made about — accepted ones, which are new records, and
    rejected ones, which Witness lists as false positives — kept with each
    decision, because a later extraction run replaces the candidates and a
    decision about a candidate nobody can see any more would be a decision
    about nothing. The copy keeps the candidate's own status; the decision
    is the authority.
    """

    version: Literal[1] = 1
    decisions: dict[str, ReviewDecision] = Field(default_factory=dict)
    records: list[Candidate] = Field(default_factory=list)


class ExtractResponse(BaseModel):
    """What one extraction produced (§6.1, §6.3), and what
    `candidates/{paperId}.json` holds.

    `candidates` are the survivors of anchoring. `audit` is the event every
    one of them shares — the Candidate model carries none (§2.5), so it lives
    beside them here and is copied onto a record at promotion (§7).
    `rejectionReasons` is keyed by anchoring rule; a rising count is the
    signal that the prompt has drifted."""

    paperId: str
    run: ExtractorRun = "claude-1"
    extractedAt: str
    candidates: list[Candidate] = Field(default_factory=list)
    audit: list[AuditEvent] = Field(default_factory=list)
    rejected: int = 0
    rejectionReasons: dict[str, int] = Field(default_factory=dict)
    rejectionDetails: list[str] = Field(default_factory=list)
    dropped: list[DroppedCandidate] = Field(default_factory=list)
    usage: Usage = Field(default_factory=Usage)
    notes: list[str] = Field(default_factory=list)
    # How many model calls this took, and which sections still would not fit
    # (OF-BLD-012.1 F8). One call is the ordinary case; more means the paper
    # was halved because the response hit the token limit. `truncatedSections`
    # is what even splitting could not reach — the honest gap in this paper's
    # extraction, rather than a silent zero.
    calls: int = 1
    truncatedSections: list[str] = Field(default_factory=list)
    # Fields anchoring removed from a candidate it KEPT, by reason (OF-BLD-014
    # §2.1). Not rejections, and not in `rejected`: the candidate is in
    # `candidates` without the field. Today the one reason is `carbonSource`.
    fieldDrops: dict[str, int] = Field(default_factory=dict)


# ── Guild (OF-BLD-013) ───────────────────────────────────────────────────
#
# Who may verify, extended from records to the people running protocol steps.
# The ledger is the project's rows of `guild_people` and `guild_evidence`,
# written only by `guild.write_*`; a competence ledger is personnel data and
# never enters the public repository. The browser names the ledger's types in
# src/lib/guild.ts, each a generated twin of one here.

GuildRole = Literal["member", "lead", "auditor"]

# Every kind the ledger will ever hold. Sign-offs and designations come from
# Guild; runs alone, cosigned runs and deviations from Deposition as a step is
# completed; a lesson passed and a practice session from Primer, each with
# nobody watching.
EvidenceKind = Literal[
    "witnessed",
    "supervised",
    "independent",
    "deviation",
    "scenario",
    "knowledge",
    "designation",
]

EvidenceSourceKind = Literal["signoff", "lead", "deposition", "lesson", "scenario", "check"]


class GuildPerson(BaseModel):
    """One person on the ledger. `id` is chosen by the browser so a person
    added offline keeps their id when it is posted later."""

    id: str
    name: str
    role: GuildRole = "member"
    title: str = ""
    joinedAt: str
    active: bool = True
    addedBy: str | None = None
    addedAt: str
    updatedBy: str | None = None
    updatedAt: str | None = None


class EvidenceSource(BaseModel):
    """Where an entry came from. For a sign-off, `ref` is what the assessor
    names (a protocol id, or a paper training record), and `stepId` the step
    when there is one."""

    kind: EvidenceSourceKind
    ref: str
    stepId: str | None = None


class GuildEvidence(BaseModel):
    """One thing a person did that bears on one skill. Append-only: a mistake
    is withdrawn, never edited, and the withdrawal stays on the entry."""

    id: str
    personId: str
    skillId: str
    kind: EvidenceKind
    outcome: Literal["pass", "fail"] = "pass"
    # When it happened. A sign-off may be backdated to the day it was seen.
    at: str
    observerId: str | None = None
    source: EvidenceSource
    # The observer's own words, kept verbatim and never rewritten.
    raw: str
    # When the service stored it, stamped by the service.
    recordedAt: str | None = None
    withdrawnAt: str | None = None
    withdrawnBy: str | None = None
    withdrawReason: str | None = None


class GuildWithdrawal(BaseModel):
    """A request to withdraw one entry: who, when, and why."""

    evidenceId: str
    by: str
    at: str
    reason: str


GateMode = Literal["advise", "enforce"]


class GuildPolicy(BaseModel):
    """The lead's choices for the team. In advise mode the
    run-mode gate warns and records a deviation; in enforce mode it holds the
    step until a cosigner is recorded, or someone qualified takes over. Set
    per criticality: a routine skill and a critical one can differ."""

    routineGate: GateMode = "advise"
    criticalGate: GateMode = "enforce"
    # The witnessed checks each holder of a critical skill gets at least,
    # every quarter. Fewer puts them in the assessors' queue.
    checksPerQuarter: int = 1
    updatedBy: str | None = None
    updatedAt: str | None = None


class Guild(BaseModel):
    """A project's ledger — the people and everything recorded about them."""

    version: Literal[1] = 1
    people: list[GuildPerson] = Field(default_factory=list)
    evidence: list[GuildEvidence] = Field(default_factory=list)
    policy: GuildPolicy = Field(default_factory=GuildPolicy)


# ── Practice (OF-BLD-013 §4) ────────────────────────────────────────────
#
# A practice scenario is drafted by the model from protocol steps and bench
# runs, and a tutor questions the trainee's reasoning in short turns. The
# model writes words and cites sources; every value a trainee sees is copied
# by the service from the source it cites, so no quantity in a scenario comes
# from model weights. The project's rows hold the scenarios and the
# sessions (ADR-001), never the repository: a session is a person's own words.

PracticeSourceKind = Literal["step", "material", "entry", "observation"]
PracticeMove = Literal["why", "change", "next", "close"]


class PracticeStepRef(BaseModel):
    protocolId: str
    stepId: str


class PracticeSource(BaseModel):
    """What a value in the evidence pane was copied from: a protocol step or
    material, or a Deposition's entry or observation."""

    kind: PracticeSourceKind
    protocolId: str | None = None
    stepId: str | None = None
    material: str | None = None
    depositionId: str | None = None
    itemId: str | None = None


class PracticeValue(BaseModel):
    """One item in a scenario's evidence pane. `label` is the model's words
    naming it; `text`, `value`, `unit` and `at` are the source's, copied by
    the service."""

    id: str
    label: str
    source: PracticeSource
    text: str
    value: float | None = None
    unit: str | None = None
    at: str | None = None
    # For a run's entry, the runbook's name for what was measured.
    measure: str | None = None
    # For a protocol's step or material, the batch its amounts are written for.
    basis: str | None = None


class PracticeScenario(BaseModel):
    id: str
    skillId: str
    title: str
    # The situation and the question, as the trainee reads them. [v1] marks
    # where an item of the evidence pane belongs.
    situation: str
    prompt: str
    # What a sound answer would reach. The tutor reads it; the trainee does not.
    watchFor: list[str] = Field(default_factory=list)
    evidence: list[PracticeValue] = Field(default_factory=list)
    steps: list[PracticeStepRef] = Field(default_factory=list)
    depositionIds: list[str] = Field(default_factory=list)
    model: str
    usage: Usage = Field(default_factory=Usage)
    createdAt: str


class PracticeDepositionEntry(BaseModel):
    id: str
    stepId: str
    at: str
    value: float
    unit: str
    raw: str
    label: str | None = None
    # An entry nobody has confirmed may be a misheard number ("four two" as
    # forty-two), so Practice never teaches from one.
    confirmed: bool = True


class PracticeDepositionObservation(BaseModel):
    id: str
    stepId: str
    at: str
    raw: str


class PracticeDeposition(BaseModel):
    """A Deposition as the page sends it for drafting: the project keeps its
    depositions as rows (project_state.py), and a draft reads the ones the
    page sends."""

    id: str
    protocolId: str
    startedAt: str
    entries: list[PracticeDepositionEntry] = Field(default_factory=list)
    observations: list[PracticeDepositionObservation] = Field(default_factory=list)


class PracticeDraftRequest(BaseModel):
    skillId: str
    depositions: list[PracticeDeposition] = Field(default_factory=list, max_length=40)


class PracticeTurn(BaseModel):
    role: Literal["trainee", "tutor"]
    text: str
    move: PracticeMove | None = None
    steps: list[PracticeStepRef] = Field(default_factory=list)
    at: str


class PracticeObservation(BaseModel):
    """What the tutor observed, in plain words, with the steps it bears on.
    No grade: the schema has no field for one."""

    text: str
    steps: list[PracticeStepRef] = Field(default_factory=list)


class PracticeSession(BaseModel):
    id: str
    scenarioId: str
    skillId: str
    # A person on Guild's ledger, or None for a session nobody's record keeps
    # (nobody chosen as learning).
    personId: str | None = None
    turns: list[PracticeTurn] = Field(default_factory=list)
    observed: list[PracticeObservation] = Field(default_factory=list)
    startedAt: str
    closedAt: str | None = None
    # The ledger entry written when the session closed, when there is one.
    evidenceId: str | None = None
    usage: Usage = Field(default_factory=Usage)


class PracticeTurnRequest(BaseModel):
    scenarioId: str
    sessionId: str | None = None
    personId: str | None = None
    answer: str


class Practice(BaseModel):
    """A project's Practice — every scenario drafted and every session held."""

    version: Literal[1] = 1
    scenarios: list[PracticeScenario] = Field(default_factory=list)
    sessions: list[PracticeSession] = Field(default_factory=list)


# ── Checks (OF-BLD-013 §5) ──────────────────────────────────────────────
#
# A check is proposed by fixed rules over the ledger (checks.py, mirroring
# src/engine/checks.ts), or asked for by the person or an assessor, then
# scheduled and run at the bench by an assessor. Running it writes one
# witnessed entry per skill through guild.write_evidence, with the check as
# its source. The checks are the project's rows of `guild_checks`.

CheckState = Literal["proposed", "scheduled", "done", "dismissed"]
CheckReasonKind = Literal["suspended", "lapsed", "lapsing", "ready", "deviation", "confidence", "rate", "requested"]


class CheckReason(BaseModel):
    """Why a check is proposed, written by fixed rules from the ledger."""

    kind: CheckReasonKind
    skillId: str
    text: str


class CheckCriterion(BaseModel):
    """One of a skill's mastery criteria, by its place in the skill's list
    (Guild's skills; none ship with alpha 2.0)."""

    skillId: str
    index: int


class CheckBrief(BaseModel):
    """What the model suggests the assessor watch for. Steps and criteria are
    references the service resolves; questions are words with no number."""

    steps: list[PracticeStepRef] = Field(default_factory=list)
    criteria: list[CheckCriterion] = Field(default_factory=list)
    questions: list[str] = Field(default_factory=list)
    model: str
    usage: Usage = Field(default_factory=Usage)
    draftedAt: str


class CheckResult(BaseModel):
    """The assessor's call on one criterion, with their own words."""

    skillId: str
    criterion: int
    meets: bool
    note: str = ""


class Check(BaseModel):
    id: str
    personId: str
    skillIds: list[str]
    reasons: list[CheckReason] = Field(default_factory=list)
    state: CheckState = "proposed"
    score: int = 0
    proposedAt: str
    # None for the nightly ranking; otherwise who asked for it.
    proposedBy: str | None = None
    # Who scheduled or ran it.
    assessorId: str | None = None
    # The day the assessor picked. The person is not told.
    scheduledFor: str | None = None
    brief: CheckBrief | None = None
    results: list[CheckResult] = Field(default_factory=list)
    evidenceIds: list[str] = Field(default_factory=list)
    closedAt: str | None = None
    dismissedBy: str | None = None
    dismissReason: str | None = None


class Checks(BaseModel):
    """A project's checks — every check proposed, asked for, run or dismissed."""

    version: Literal[1] = 1
    checks: list[Check] = Field(default_factory=list)


class CheckRequest(BaseModel):
    personId: str
    skillIds: list[str]
    by: str


class CheckSchedule(BaseModel):
    by: str
    scheduledFor: str


class CheckDismiss(BaseModel):
    by: str
    reason: str


class CheckNote(BaseModel):
    """The assessor's own words on one skill, kept verbatim as the entry's raw."""

    skillId: str
    text: str


class CheckRecord(BaseModel):
    by: str
    at: str
    results: list[CheckResult]
    notes: list[CheckNote]


# ── computed values (OF-BLD-014 §3.1, E.4) ─────────────────────────────
#
# A number no paper states: a converted value, a yield ceiling, a fitted rate,
# a price. It carries the calculation that produced it, and every input names
# where it came from. Its provenance is `basis.basis_provenance(...)`, never a
# model's or a person's choice.

# `assumption` is a named person's value (ADR-006's person-assumption);
# `model-estimate` a model's, its id in `by`. Either makes whatever rests on
# it `assumed`.
BasisSourceKind = Literal["record", "deposition", "artifact", "model", "convention", "assumption", "model-estimate"]


class BasisSource(BaseModel):
    kind: BasisSourceKind
    # The record, deposition, artifact or model file the input was read from.
    id: str | None = None
    # What the convention is, or what the assumption rests on.
    note: str | None = None
    # The named person, for an assumption; the model's id, for an estimate.
    by: str | None = None


class BasisInput(BaseModel):
    name: str
    value: float | str
    unit: str
    source: BasisSource


class ComputedBasis(BaseModel):
    tool: str
    # Package versions and model file hash, joined.
    toolVersion: str
    inputs: list[BasisInput]
    artifactId: str
    at: str
    # For anything sampled.
    seed: int | None = None


class Evidence(BaseModel):
    """A computed value a plan may cite. Its label is built by code."""

    id: str
    label: str
    value: float | str
    unit: str
    interval: Range | None = None
    provenance: Provenance
    basis: ComputedBasis
    # Which figure draws this artifact: 'ceiling', 'frontier', 'trajectory',
    # 'distribution'.
    figure: str | None = None


# ── artifacts (OF-BLD-014 §3.2, E.5) ───────────────────────────────────


class Artifact(BaseModel):
    """What was computed, kept so it can be read and replayed."""

    # First 16 hex of sha256 over tool, toolVersion, canonical inputs (and the
    # seed, when there is one).
    id: str
    tool: str
    toolVersion: str
    inputs: list[BasisInput]
    # Tool-specific; small enough to read on a page.
    output: dict[str, Any]
    # sha256 of the canonical output JSON.
    outputHash: str
    provenance: Provenance
    createdAt: str
    durationMs: int
    seed: int | None = None


class ReplayDifference(BaseModel):
    """One place a replayed output differs from the stored one."""

    # Where in the output, as `a.b[2]`; empty for the output as a whole.
    path: str
    stored: Any = None
    replayed: Any = None


class ReplayTolerance(BaseModel):
    """How near a replayed number must come to the stored one to count as
    the same: within `atol + rtol·|stored|` (numpy's allclose), the precision
    the tool's basis states."""

    rtol: float
    atol: float
    why: str


class ReplayResult(BaseModel):
    artifactId: str
    identical: bool
    storedHash: str
    replayedHash: str
    differences: list[ReplayDifference] = Field(default_factory=list)
    durationMs: int
    # The precision the tool's basis states, when it states one, and whether
    # every difference is a number within it (true for an identical replay).
    tolerance: ReplayTolerance | None = None
    withinTolerance: bool = False


# ── tools (OF-BLD-014 §3.4, E.6) ───────────────────────────────────────


class ToolInfo(BaseModel):
    """One tool as `GET /api/tools` lists it."""

    name: str
    description: str
    inputSchema: dict[str, Any]


class ToolResult(BaseModel):
    """What a tool returns to whoever called it: Postdoc's loop, the HTTP
    endpoint or the MCP server (E.6)."""

    # What the model reads; at most 9,000 characters as JSON.
    summary: dict[str, Any] = Field(default_factory=dict)
    # Computed values a plan may cite.
    evidence: list[Evidence] = Field(default_factory=list)
    # Records a plan may cite.
    recordIds: list[str] = Field(default_factory=list)
    # Passages a plan may quote (OF-BLD-014 §5.2).
    passages: list[Passage] = Field(default_factory=list)
    # A refusal or an unavailable tool, in words.
    error: str | None = None
    # What the tool spent on models (a search lane that calls one), charged
    # to the question that called it (OF-BLD-014 §5.R).
    usage: Usage = Field(default_factory=Usage)
    # A runbook draft the service assembled (OF-BLD-014 §9.2, E.6).
    draft: "RunbookDraft | None" = None
    # Module rows a plan may cite (OF-BLD-015 §7.2).
    rows: list[ModuleRow] = Field(default_factory=list)
    # The whole of what a summary cuts to the cap, for the HTTP endpoint and
    # the MCP server: a model reads `summary` alone (OF-BLD-019 §6.1:
    # `stream_table`'s whole stream table). Nothing here is citable.
    data: dict[str, Any] | None = None
    auditIds: list[str] = Field(default_factory=list, description=(
        "The audit rows the call wrote, oldest first, each by the id `GET /api/audit` serves it under: the row of "
        "each thing a write kept, and of the proposal a gated write made. A read writes none."))


# ── geneOS (OF-BLD-014 §6.3) ───────────────────────────────────────────


class GeneosModelInfo(BaseModel):
    """One model on geneOS's shelf, as the browser lists it."""

    id: str
    name: str
    # The strain id the model describes, when the catalogue has one.
    host: str | None = None
    scope: str
    route: str
    licence: str
    source: str
    # Why it cannot be loaded here (its file is not fetched), or None.
    unavailable: str | None = None
    # The sugar a view opens on: one the model can take up.
    feed: str
    notes: list[str] = Field(default_factory=list)
    # The product a view opens on, and every product the shelf names a route
    # to in this model ("ethanol", or a placeholder id); the worker decides what it makes.
    product: str
    products: list[str] = Field(default_factory=list)


GeneosKind = Literal["ceiling", "frontier", "mix"]


class GeneosResult(BaseModel):
    """A ceiling, a frontier or a sugar mix: an artifact and its evidence, or
    a finding in words with no number."""

    kind: GeneosKind
    modelId: str
    product: str
    substrates: list[str]
    finding: str | None = None
    artifactId: str | None = None
    evidence: Evidence | None = None
    # The worker's output as the artifact stores it.
    output: dict[str, Any] = Field(default_factory=dict)


# ── fermOS (OF-BLD-014 §7.2) ───────────────────────────────────────────

SeriesRole = Literal["biomass", "product", "substrate"]


class FermosPoint(BaseModel):
    # Hours into the run.
    t: float
    value: float
    entryId: str
    confirmed: bool = False


class FermosSeries(BaseModel):
    """One measure's readings in time order, as the browser's `seriesOf` makes them."""

    measureId: str
    label: str
    unit: str
    role: SeriesRole | None = None
    points: list[FermosPoint] = Field(default_factory=list)


class FermosFitRequest(BaseModel):
    depositionId: str
    series: list[FermosSeries]
    # The sample run: computed inline, kept nowhere (§7.4).
    sample: bool = False
    # The model fitted (OF-BLD-020 §3.1): the closed-form logistic,
    # `logistic_v0`, as before, or a kinetics family by id (`batch_v1`).
    family: str = "logistic_v0"


class FitParam(BaseModel):
    """One fitted parameter, its 95 % interval and its unit."""

    name: str
    value: float
    low: float
    high: float
    unit: str
    # μ and Xmax: the interval excludes zero. A rate coefficient: the interval
    # includes zero, so the run cannot tell it from nothing.
    identified: bool | None = None
    indistinguishableFromZero: bool | None = None
    # Why a kinetics family's fit reports it unidentified (OF-BLD-020 §3.R,
    # finding 3), in the order a reader names them: the run's lack of a
    # biomass series held X0 at a gauge it scales with ("gauge"), μmax by rule
    # ("rule"), the optimizer's budget ("budget"), the Jacobian's null space
    # ("null-space"), the interval reaching zero ("interval"). Left out of a
    # parameter it does not apply to, so a logistic fit's file is unchanged.
    unidentifiedBy: list[Literal["gauge", "rule", "budget", "null-space", "interval"]] | None = Field(
        default=None, exclude_if=lambda v: v is None)


class GrowthFit(BaseModel):
    """ln X against t over the best window of four or more readings."""

    measureId: str
    unit: str
    mu: FitParam | None = None
    doublingTimeH: float | None = None
    r2: float | None = None
    window: list[float] = Field(default_factory=list)
    points: int = 0
    reason: str | None = None


class SeriesFitQuality(BaseModel):
    measureId: str
    role: SeriesRole
    r2: float
    # The residual scatter, in the measure's unit, under the constant-scatter assumption.
    scatter: float
    residuals: list[float] = Field(default_factory=list)


class KineticFit(BaseModel):
    """Logistic growth, Luedeking–Piret production and the substrate balance
    (`logistic_v0`), or a kinetics family fitted to the same series."""

    params: list[FitParam] = Field(default_factory=list)
    quality: list[SeriesFitQuality] = Field(default_factory=list)
    # The covariance of `params`, in their order, for a forecast to draw from.
    covariance: list[list[float]] = Field(default_factory=list)
    series: list[FermosSeries] = Field(default_factory=list)
    reason: str | None = None
    # The model fitted. A fit kept before OF-BLD-020 holds no `model` and
    # reads as `logistic_v0`, which it is.
    model: str = "logistic_v0"
    # What the fit says of itself in words: the terms it held, a parameter
    # reported unidentified by rule, the optimizer's passes.
    notes: list[str] = Field(default_factory=list)


class FermosFitResponse(BaseModel):
    depositionId: str
    growth: GrowthFit | None = None
    kinetic: KineticFit | None = None
    growthArtifactId: str | None = None
    kineticArtifactId: str | None = None
    # The share of the readings a person confirmed.
    confirmedShare: float
    sample: bool = False
    notes: list[str] = Field(default_factory=list)


class StartValues(BaseModel):
    """A forecast's starting values; unset ones are the fitted run's own."""

    X0: float | None = None
    P0: float | None = None
    S0: float | None = None


class ForecastRequest(BaseModel):
    """POST /api/fermos/forecast: a band for the next run, drawn from a fit.
    Its start values and length are the values of the forecast's scope
    `fermos:forecast:<fit id>`, each keyed as the scope names it (x0, s0, p0
    and t_end, fermos.FORECAST_KEYS) and typed as a quantity with its
    origin, the person or the model that set it and the day it was set;
    the ones left unset are the fitted run's own. It holds these fields and
    no other: a field it does not name is refused."""

    model_config = ConfigDict(extra="forbid")

    # A kept kinetic fit, or the fit itself inline for the sample run.
    fitArtifactId: str | None = None
    fit: KineticFit | None = None
    # The start values and the length a person or a model sets (alpha 2.2 D2).
    inputs: list[EngineInput] = Field(default_factory=list)
    # The person or the model asking.
    by: str = Field(default="", max_length=200)
    sample: bool = False


class Band(BaseModel):
    """One series' band for readings: the 5th to 95th percentile, and the median."""

    role: SeriesRole
    unit: str
    low: list[float]
    median: list[float]
    high: list[float]


class Interval(BaseModel):
    role: str
    unit: str
    low: float
    median: float
    high: float


class ForecastResult(BaseModel):
    times: list[float]
    bands: list[Band]
    finals: list[Interval]
    # Product made per substrate used, when the two share a mass unit.
    yieldInterval: Interval | None = None
    # Where the median substrate curve reaches zero, the forecast ends.
    substrateRunsOutH: float | None = None
    draws: int
    seed: int
    artifactId: str | None = None
    evidence: Evidence | None = None
    sample: bool = False
    notes: list[str] = Field(default_factory=list)


# ── passages (OF-BLD-014 §4.1) ─────────────────────────────────────────

PassageKind = Literal["abstract", "prose", "table", "figure"]


class Passage(BaseModel):
    """A piece of a fetched paper's own text, as a search returns it."""

    # `<paperId>:<sectionId>:<n>`
    id: str
    paperId: str
    sectionId: str
    heading: str
    kind: PassageKind
    text: str
    # Offsets into the section's text.
    start: int
    end: int


# ── Proforma's BioSTEAM scenario (OF-BLD-014 §8.3) ──────────────────────


class BoundRecord(BaseModel):
    """One record an input was bound to, in the input's unit."""

    id: str
    paperId: str
    value: float
    organism: str | None = None
    carbonSource: str | None = None
    provenance: Provenance


class ScenarioInput(BaseModel):
    key: str
    label: str
    unit: str
    # 'records': the median and range of bound records; 'assumption': a named
    # person typed it; 'artifact': a fermOS fit or forecast a person chose
    # computes it (OF-BLD-019 §5.1, D10), its source naming the artifact;
    # 'waiting': none of these yet, so the scenario cannot run.
    binding: Literal["records", "assumption", "artifact", "waiting"]
    value: float | None = None
    low: float | None = None
    high: float | None = None
    # 'triangular' over min, median, max; 'uniform' over a pair or an
    # assumption's range; 'fixed' for a single source.
    sampling: Literal["triangular", "uniform", "fixed"] | None = None
    source: BasisSource | None = None
    recordIds: list[str] = Field(default_factory=list)
    records: list[BoundRecord] = Field(default_factory=list)
    # Records of the field left out because they name no carbon source, or
    # one that is not a sugar or a hydrolysate.
    leftOutNoCarbon: int = 0
    leftOutOtherCarbon: int = 0
    # Words the inputs table prints: 'single source', a clip to the ceiling,
    # a refused conversion.
    flags: list[str] = Field(default_factory=list)


class InputAssumption(BaseModel):
    """A named value of a scenario's input, as the binding lays it on: a
    person's assumption, a model's estimate (`by` the model's id), or a
    deposition's reading (`by` its depositor, `ref` the reading), with the
    range the run's samples draw over."""

    key: str
    value: float
    low: float
    high: float
    by: str
    at: str
    note: str | None = None
    origin: OverrideOrigin = "person-assumption"
    # The reading a measurement is, `<deposition id>/<entry id>`.
    ref: str | None = None


class ProformaScenarioInfo(BaseModel):
    id: str
    name: str
    product: str
    flowsheet: str
    host: str | None = None
    hosts: list[str] = Field(default_factory=list)
    inputs: list[ScenarioInput]
    waiting: list[str] = Field(default_factory=list)
    leavesOut: list[str] = Field(default_factory=list)
    priceBasis: str
    # The words a kept scenario's binding was refused in (a part of a
    # custom_train_v1 scenario that cannot stand, or a flowsheet the shelf no
    # longer holds), its inputs then empty; None for a scenario that binds.
    refused: str | None = None


class ProformaRunRequest(BaseModel):
    """POST /api/proforma/run. It holds these fields alone: a field it does
    not name is refused."""

    model_config = ConfigDict(extra="forbid")

    scenarioId: str
    # The values a person or a model sets (alpha 2.2 D2): each an input's key
    # of the scenario's flowsheet, or a key of the Finance group of a
    # flowsheet built from a vessel and a train, with a typed quantity in that
    # parameter's unit and its origin; its low and high are the range the
    # run's samples draw over. Proforma converts each at its door into the
    # Override of `proforma:<scenarioId>` its binding takes
    # (proforma.overrides_of): a named assumption that wins over the records
    # and any fermOS fit for its input, and that the run's basis names with
    # the person. The page sends the scenario's own, which the project keeps
    # (project_state.py); `project_state.run_request` reads them for a run
    # Postdoc makes.
    inputs: list[EngineInput] = Field(default_factory=list)
    # The person or the model asking: the run's row is created by them.
    by: str = Field(default="", max_length=200)
    host: str | None = None
    seed: int = 0
    # How many Latin hypercube samples the run draws (OF-BLD-019 D7). The
    # default is proforma.SAMPLES, held equal by test_proforma, and
    # proforma.run refuses more than proforma.MAX_SAMPLES, in words.
    samples: int = 500
    # The shelf flowsheet the scenario runs (OF-BLD-019 §2.3, D6): a scenario
    # the project keeps runs its own and needs none (another is refused); a
    # scenario not yet saved runs this one, bound as
    # GET /api/proforma/bind binds it. The toy or an id the shelf does not
    # hold is refused in words.
    flowsheet: str | None = None
    # The fermOS fits a person chose, by input key: titre, yield and
    # productivity, each the id of a kept `kinetic_fit` or `growth_forecast`
    # artifact (OF-BLD-019 §5.1, D10). The service computes each value from
    # the artifact; a model never picks one. A fit that cannot feed an input
    # is refused in words naming the parameter.
    fits: dict[str, str] = Field(default_factory=dict)
    # OF-BLD-020 §6.1 (D11): what a scenario on `custom_train_v1` is built
    # from, as the scenario keeps them: the kept
    # `fermos.vessel` design its fermenter is rebuilt from, and the kept
    # `pureos.train_run` whose units follow it. Both are needed for that
    # flowsheet and refused for any other; each refused in words when it is
    # not on file, is another tool's, is damaged, or is of another program.
    vessel: str | None = None
    trainRun: str | None = None


class HistogramBin(BaseModel):
    low: float
    high: float
    count: int


class InputSensitivity(BaseModel):
    key: str
    rho: float
    sourceKind: str


class GridDim(BaseModel):
    """One axis of a run's grid: the input it walks, by key, and the values
    it takes, in the input's unit."""

    key: str
    values: list[float]


class ProformaGrid(BaseModel):
    dims: list[GridDim]
    msp: list[float | None]
    costLines: dict[str, list[float | None]]
    infeasible: int


class ProformaRunResult(BaseModel):
    scenarioId: str
    artifactId: str
    provenance: Provenance
    inputs: list[ScenarioInput]
    basePrice: float | None
    baseCostLines: dict[str, float] | None
    baseInfeasible: str | None = None
    quantiles: dict[str, float]
    histogram: list[HistogramBin]
    sensitivity: list[InputSensitivity]
    samples: int
    feasible: int
    infeasible: dict[str, int]
    grid: ProformaGrid
    readBack: dict[str, float]
    leavesOut: list[str]
    priceBasis: str
    evidence: Evidence
    # OF-BLD-019 §2.1 (D1): the base case's tables, as the one run artifact
    # holds them; `ProformaTables` says what each is. All defaulted, so a run
    # stored before them still reads.
    flowsheet: str | None = None
    tablesSource: str | None = None
    tea: TeaBreakdown | None = None
    streams: list[StreamRow] = Field(default_factory=list)
    units: list[UnitRow] = Field(default_factory=list)
    utilities: UtilityDuties | None = None
    diagram: str | None = None
    diagramNote: str | None = None
    unitOrder: list[str] = Field(default_factory=list)
    tableUnits: dict[str, str] = Field(default_factory=dict)


# ── A fermOS fit feeds the fermenter (OF-BLD-019 §5.1, D10) ─────────────


class FitFeed(BaseModel):
    """What one fermOS artifact gives one input of a flowsheet: the value in
    the input's unit, with the 5th and 95th percentile of the forecast's band
    for readings, or why it gives nothing, in words naming the parameter."""

    key: str
    unit: str
    value: float | None = None
    low: float | None = None
    high: float | None = None
    # How the value is computed from the artifact, in words.
    derivation: str
    # Why it gives nothing; None when it gives the value.
    refused: str | None = None


class FermosFitInfo(BaseModel):
    """A kinetic fit or a forecast fermOS keeps, and what it can feed one
    shelf flowsheet (GET /api/fermos/fits). A person picks it; a model never
    does."""

    artifactId: str
    # 'kinetic_fit' or 'growth_forecast'.
    tool: str
    provenance: Provenance
    createdAt: str
    flowsheet: str
    # The run the fit was made on, and the kinetic fit a forecast rests on
    # (a kinetic fit's own id for a fit).
    depositionId: str | None = None
    fitArtifactId: str | None = None
    # The product and sugar series, by the labels the run gave them.
    productSeries: str | None = None
    substrateSeries: str | None = None
    # The batch time a productivity is the titre over: the hour a forecast's
    # median sugar runs out, or a simulation's harvest hour.
    batchTimeH: float | None = None
    # How that hour was found, in words chosen by the tool that kept it (a
    # forecast's grid or a simulation's harvest, OF-BLD-020 §8.R): what the
    # run's `fit batch time` input and the page say of it.
    batchTimeNote: str | None = None
    feeds: list[FitFeed] = Field(default_factory=list)
    # Words printed beside it, such as a product series that names no product.
    flags: list[str] = Field(default_factory=list)
    # Why it feeds nothing at all, in words.
    refused: str | None = None


# ── The geneOS ceiling check (OF-BLD-019 §5.2, D11) ─────────────────────
#
# A scenario's fermenter yield read against the newest stored geneOS
# ceiling of each shelf model of its organism, on its flowsheet's sugar.
# A flag, never a bound: nothing is clamped, and the binding and the run
# are untouched. Computed on read (GET /api/proforma/ceiling-check) and
# kept nowhere; every number is the ceiling artifact's, a record's, a
# person's assumption's or a fit's, converted through units.py and the
# conventions the ceiling's own basis names.


class CeilingRow(BaseModel):
    """One stored ceiling beside the scenario's yield, both on the ceiling's
    own footing, grams of product per gram of sugar and mol per mol."""

    modelId: str
    # The model as geneOS's shelf names it, and as the ceiling's basis names it.
    modelName: str
    modelBasis: str
    # The strain the reconstruction describes, and how the scenario's organism
    # maps to it: 'strain' (the same strain) or 'species' (another strain of
    # its species), with the words that say so.
    host: str | None = None
    match: Literal["strain", "species"]
    matchWords: str
    product: str
    substrate: str
    # The newest stored `geneos.ceiling` of this model, product and sugar, and
    # how many older ones it stands in front of.
    artifactId: str
    provenance: Provenance
    createdAt: str
    older: int = 0
    # The ceiling as its artifact holds it.
    ceilingGPerG: float
    ceilingMolPerMol: float | None = None
    # The product and sugar conventions the ceiling's basis names, in its words.
    conventions: list[str] = Field(default_factory=list)
    # The scenario's yield in the ceiling's basis: g per g through units.py,
    # and mol per mol at the ceiling's own conventions (its molPerMol over its
    # gPerG); None where the yield waits or the ceiling is zero.
    yieldGPerG: float | None = None
    yieldLowGPerG: float | None = None
    yieldHighGPerG: float | None = None
    yieldMolPerMol: float | None = None
    # 'above' when the yield or its high end exceeds the ceiling; 'within' at
    # or under it; 'no-yield' when the yield waits for a source.
    flag: Literal["above", "within", "no-yield"]
    words: str
    # The bound records whose own value is above the ceiling, each for a
    # reviewer to check its basis.
    recordsAbove: list[str] = Field(default_factory=list)


class CeilingCheck(BaseModel):
    """GET /api/proforma/ceiling-check: one scenario's fermenter yield beside
    every stored ceiling of its organism's shelf models on its sugar."""

    scenarioId: str
    flowsheet: str
    # What the flowsheet makes and the sugar its feed is, as geneOS names them.
    product: str
    substrate: str
    sugarWords: str
    # The scenario's organism: its host filter, else the strains its yield's
    # records name; and how that was read.
    host: str | None = None
    strains: list[str] = Field(default_factory=list)
    species: list[str] = Field(default_factory=list)
    organismWords: str
    # The shelf models of that organism with a route to the product.
    models: list[str] = Field(default_factory=list)
    # The yield as the scenario binds it, in the input's unit.
    yieldBinding: Literal["records", "assumption", "artifact", "waiting"]
    yieldValue: float | None = None
    yieldLow: float | None = None
    yieldHigh: float | None = None
    yieldUnit: str
    yieldSource: BasisSource | None = None
    # The tool of the artifact a yield bound to one came from ('kinetic_fit',
    # 'growth_forecast', 'fermos.simulation'), so the page names it as what
    # it is (§8.R); None for any other binding.
    yieldTool: str | None = None
    yieldRecords: int = 0
    yieldWords: str
    rows: list[CeilingRow] = Field(default_factory=list)
    flagged: bool = False
    # With no ceiling on file: what is missing, and where one is computed.
    empty: str | None = None
    computeAt: str
    # Sugars other stored ceilings of these models are on, left aside here.
    otherSugars: list[str] = Field(default_factory=list)
    notes: list[str] = Field(default_factory=list)


# ── Proforma's shelf and the run's tables (OF-BLD-019 §2.1) ─────────────
#
# The shelf is data (flowsheets/shelf.py, D2). A run is one `proforma.run`
# artifact (D1) holding the price, the sensitivity and, for its base case,
# every table below, each read by the Proforma worker from BioSTEAM's own
# objects; nothing recomputes them on read. Units are BioSTEAM's: a
# stream's T in K and P in Pa, flows in kg/hr, a unit's duties in kJ/hr and
# its power in kW, costs in USD, annual amounts in USD/yr; `tableUnits` in
# the artifact names them, and UtilityDuties carries each unit as the
# UnitGroup states it.


class FlowsheetInput(BaseModel):
    """One input a shelf flowsheet takes. It names the ontology fields whose
    records bind it; with none, a named person's assumption or a stated
    convention sets it. The file of the flowsheet holds no value for it."""

    key: str
    name: str
    # The unit table's family where the unit has one (src/engine/units.ts:
    # massConc, yield, volProd, costUSD), else a word: massFlow, fraction.
    dimension: str
    unit: str
    fields: list[str] = Field(default_factory=list)
    kind: Literal["process", "economic", "convention"]
    note: str


class FlowsheetInfo(BaseModel):
    id: str
    title: str
    description: str
    # The package and version it comes from ('biorefineries 2.35.1,
    # cornstover'), or 'this repository'.
    source: str
    # The chemical-set key (`yeast`, train_spec.PROGRAM_CHEMICALS); None for a general flowsheet.
    program: str | None = None
    inputs: list[FlowsheetInput] = Field(default_factory=list)
    # The names its evaluation (or its whole run) reports.
    outputs: list[str] = Field(default_factory=list)
    # Which output is the price, and what it is a price of.
    priceOutput: str | None = None
    priceBasis: str | None = None
    leavesOut: list[str] = Field(default_factory=list)
    # The inputs a run's grid walks, for the sliders; none, no grid.
    gridInputs: list[str] = Field(default_factory=list)
    # OF-BLD-020 §6.1 (D11): the kept artifacts a scenario on this flowsheet
    # names besides the flowsheet, by tool, in the order the flowsheet builds
    # on them (`custom_train_v1`: a `fermos.vessel` design and a
    # `pureos.train_run`); empty for a flowsheet that is whole on its own.
    builtFrom: list[str] = Field(default_factory=list)
    # OF-BLD-020 §6.2 (D10): the stream the flowsheet names as its fermenter's
    # broth (its beer), by the id its run's stream table gives it: what a
    # train's inlet takes from a scenario's newest run. None: it names none,
    # and such an inlet names its stream.
    brothStream: str | None = None


# ── A plant held to its package's own test (OF-BLD-019 §2.2; ADR-013) ──────
#
# A library plant run whole on its package's defaults (engine/library.py) is
# set beside the values its package's own test asserts, as this installation
# computed them. The test's values come from the installed test file,
# parsed, with the file and test named; a `proforma.reference` artifact kept
# from the shelf's retired reference entries holds the same (alpha 2.2 D8).


class RegressionValue(BaseModel):
    """One value a package's own test asserts, as its test file writes it."""

    # The expression the test asserts on ('tea.IRR', 'units.get_heating_duty()').
    expression: str
    label: str
    unit: str
    # The value the test asserts, and the relative tolerance it allows.
    package: float
    rtol: float


class PackageRegression(BaseModel):
    """A plant's regression values, read from its package's installed test
    file: which package, which file, which test."""

    package: str
    file: str
    test: str
    values: list[RegressionValue] = Field(default_factory=list)


class RegressionCheck(BaseModel):
    """One of the package test's values beside what this installation computed."""

    expression: str
    label: str
    unit: str
    measured: float | None = None
    package: float
    rtol: float
    # |measured − package| / |package|; None when the package's value is zero
    # (the check is then |measured| within rtol of nothing, as numpy's allclose
    # with its default absolute tolerance has it).
    relDiff: float | None = None
    within: bool


class StreamRow(BaseModel):
    """One stream of the base case, as BioSTEAM holds it after the run."""

    id: str
    # The unit it leaves and the unit it enters; None for a feed or a product.
    source: str | None = None
    sink: str | None = None
    phase: str
    T: float
    P: float
    massFlow: float
    # Mass flow by component, the components that flow alone.
    massFlows: dict[str, float] = Field(default_factory=dict)
    # USD/kg, when the stream carries a price.
    price: float | None = None


class UnitRow(BaseModel):
    """One unit operation, in run order."""

    id: str
    # The BioSTEAM class, and BioSTEAM's own name for its line.
    unitClass: str
    line: str | None = None
    order: int
    ins: list[str] = Field(default_factory=list)
    outs: list[str] = Field(default_factory=list)
    installedCost: float
    purchaseCost: float
    # None where the unit has no heat utility, or draws no power.
    heatingDuty: float | None = None
    coolingDuty: float | None = None
    power: float | None = None


class UtilityDuties(BaseModel):
    """BioSTEAM's UnitGroup over the plant's units: each total with the unit
    the UnitGroup states for it."""

    group: str
    heating: float
    heatingUnit: str
    cooling: float
    coolingUnit: str
    electricityConsumption: float
    electricityConsumptionUnit: str
    electricityProduction: float
    electricityProductionUnit: str


class TeaLine(BaseModel):
    """One line of the price, per year and per unit of the price's basis.
    The lines sum to the main product's revenue by construction."""

    key: Literal["feedstock", "otherMaterials", "utilities", "otherVariable", "fixedOperating",
                 "capitalRecovery", "coproductCredits"]
    label: str
    usdPerYear: float
    perUnit: float | None = None
    # Which attribute or method of the TEA object it is read from, in words.
    reads: str


class TeaBreakdown(BaseModel):
    """The TEA object's own numbers for the base case, read through its
    attributes and methods, never recomputed."""

    teaClass: str
    product: str
    feedstock: str | None = None
    # The product's price per kg of the flow `basisFlow` names, as the run
    # solved it (or as the package left it), and that flow in kg/hr, which the
    # per-unit lines divide by.
    productPrice: float | None = None
    basisFlow: float | None = None
    basis: str | None = None
    operatingHours: float
    sales: float
    materialCost: float
    feedstockCost: float | None = None
    otherMaterialCost: float
    utilityCost: float
    purchaseCost: float
    installedEquipmentCost: float
    FCI: float
    TCI: float
    FOC: float
    laborCost: float | None = None
    # Sales less the annual operating cost: at a solved price, the return
    # on and of the capital and the tax on it, as the cash-flow analysis
    # requires.
    capitalRecovery: float
    coproductCredits: float
    IRR: float | None = None
    incomeTax: float | None = None
    lines: list[TeaLine] = Field(default_factory=list)


class ProformaTables(BaseModel):
    """What a reader takes from a `proforma.run` artifact (proforma.tables_of):
    the flowsheet, what made the tables, and the tables themselves."""

    flowsheet: str | None = None
    # 'BioSTEAM <version>, thermosteam <version>', or the stand-in's label.
    tablesSource: str | None = None
    tea: TeaBreakdown | None = None
    streams: list[StreamRow] = Field(default_factory=list)
    units: list[UnitRow] = Field(default_factory=list)
    utilities: UtilityDuties | None = None
    # SVG text when Graphviz's dot is on the path (D8); else None, the words
    # why, and the units in run order.
    diagram: str | None = None
    diagramNote: str | None = None
    unitOrder: list[str] = Field(default_factory=list)
    tableUnits: dict[str, str] = Field(default_factory=dict)


# ProformaRunResult names the table models defined after it.
ProformaRunResult.model_rebuild()


class ScenarioRunsResponse(BaseModel):
    """GET /api/proforma/runs: a scenario's newest run on this service, or
    None when it has none."""

    scenarioId: str
    artifact: Artifact | None


class SimulatorStatus(BaseModel):
    """GET /api/proforma/status: where the Proforma worker is (cold,
    starting, ready or failed), and the words of a start that failed."""

    status: Literal["cold", "starting", "ready", "failed"]
    error: str | None


# ── pureOS reads the train (OF-BLD-019 §4.1, D1) ────────────────────────
#
# A train is read from one `proforma.run` artifact's stream and unit tables
# (pureos.train_of) and never typed: the product is the component the run's
# price is per, else the largest component of its product stream, and every
# mass below is that component's kg/hr in the run's base case. A unit's
# outlets that lead on toward the product stream (directly, through later
# units, or round a recycle) carry the product onward; the others lose it.


class TrainUnit(BaseModel):
    """One unit of a run's train, in run order, with the product's flow
    through it as the stream table states it."""

    id: str
    unitClass: str
    line: str | None = None
    order: int
    ins: list[str] = Field(default_factory=list)
    outs: list[str] = Field(default_factory=list)
    # Whether any of its outlets leads on to the product stream.
    onPath: bool
    # Every component, kg/hr, summed over its inlets and its outlets.
    massIn: float
    massOut: float
    # The product's kg/hr; None when the run names no product.
    productIn: float | None = None
    productOut: float | None = None
    # Of productOut: what leaves by an outlet leading on, and what does not.
    productOnward: float | None = None
    productLost: float | None = None
    # The outlets that carry product off the path.
    lostTo: list[str] = Field(default_factory=list)
    # productOnward / productIn; None, with `note` saying why, when no
    # product enters the unit or the unit is off the path.
    recovery: float | None = None
    # 1 less the product lost at this unit and every on-path unit before it,
    # over everything the path delivers or loses; None off the path.
    cumulative: float | None = None
    note: str | None = None


class Train(BaseModel):
    """A run's train as pureOS reads it, for `/pureos/train/:scenarioId`
    and `pureos_read`."""

    # The scenario the run belongs to (the basis's `scenario`, else the one
    # kept scenario whose modelId is the run's flowsheet); None when no
    # scenario claims it, and the train is then known by its artifact id.
    scenarioId: str | None = None
    scenarioName: str | None = None
    artifactId: str
    flowsheet: str | None = None
    createdAt: str
    provenance: Provenance
    program: str | None = None
    tablesSource: str | None = None
    # The stream the run's TEA prices, and the component traced through it.
    productStream: str | None = None
    product: str | None = None
    # How the product was read from the run, in words.
    productBasis: str
    # The product's kg/hr in the product stream, the sum of every unit's
    # productLost, and productOut over the two together.
    productOut: float | None = None
    productLost: float | None = None
    overallRecovery: float | None = None
    units: list[TrainUnit] = Field(default_factory=list)
    streams: list[StreamRow] = Field(default_factory=list)
    tableUnits: dict[str, str] = Field(default_factory=dict)
    # How many runs of this scenario are on file; the newest is read.
    runs: int = 1
    note: str | None = None
    # OF-BLD-020 §5.2: the artifact a train is read from, a Proforma run or
    # a `pureos.train_run`, and for a train run the train it ran (its id and
    # name as the project keeps it, D9); None for a Proforma run.
    tool: str = "proforma.run"
    trainId: str | None = None
    trainName: str | None = None


class TrainSummary(BaseModel):
    """One train on file, for pureOS's index: the newest run of a scenario."""

    scenarioId: str | None = None
    scenarioName: str | None = None
    artifactId: str
    flowsheet: str | None = None
    createdAt: str
    provenance: Provenance
    program: str | None = None
    product: str | None = None
    unitCount: int
    overallRecovery: float | None = None
    runs: int = 1
    note: str | None = None
    # As Train's (OF-BLD-020 §5.2).
    tool: str = "proforma.run"
    trainId: str | None = None
    trainName: str | None = None


# ── thermosteam answers property questions (OF-BLD-019 §4.2, D9) ───────
#
# A question names a mixture already on file, never a number: a stream of a
# Proforma run (its artifact id and the stream's id), or a preset the service
# fills — `ethanol-water-azeotrope` (the composition the library's own VLE
# gives) or `beer-at-titre-of` an ethanol titre record (the record's value
# through units.py into a water–ethanol mass fraction). thermo.py keeps the
# answer as one `thermo_props` artifact.


class ThermoPropsRequest(BaseModel):
    """`POST /api/thermo/props`: a run's stream, or a preset (with its
    record for `beer-at-titre-of`). Ids and words only."""

    artifactId: str | None = None
    streamId: str | None = None
    preset: str | None = None
    recordId: str | None = None


class ThermoProps(BaseModel):
    """What a `thermo_props` artifact holds (its `output`): thermosteam's
    answer for one mixture, every number the library's, in its units."""

    # stream, ethanol-water-azeotrope or beer-at-titre-of.
    kind: str
    # The mixture in words, as a page and a label say it.
    subject: str
    runArtifactId: str | None = None
    streamId: str | None = None
    preset: str | None = None
    recordId: str | None = None
    # "thermosteam <version>", read in the worker.
    library: str
    T: float
    P: float
    phase: str
    # "given" (the stream's own) or "thermosteam's Stream default".
    TSource: str
    PSource: str
    # kg/kg, as the library holds the mixture.
    massFractions: dict[str, float] = Field(default_factory=dict)
    density: float | None = None
    Cp: float | None = None
    viscosity: float | None = None
    # Temperatures at the mixture's own pressure.
    bubblePoint: float | None = None
    dewPoint: float | None = None
    # The first bubble's mole fractions.
    vapourAtBubble: dict[str, float] | None = None
    # The library's units for each key above.
    units: dict[str, str] = Field(default_factory=dict)
    # A preset's solve: what was found, and how, in words.
    solved: dict[str, Any] | None = None
    # A property the library could not compute, with its reason; and what
    # the mixture leaves out.
    notes: list[str] = Field(default_factory=list)


class ThermoPropsStored(BaseModel):
    """GET /api/thermo/props: the answer stored for the same question, its
    artifact with what the artifact holds, or both None when nobody has
    asked it here."""

    artifact: Artifact | None
    props: ThermoProps | None


class ThermoPropsAnswer(BaseModel):
    """POST /api/thermo/props: thermosteam's answer to the question, its
    artifact beside what the artifact holds, read as `ThermoProps`, the same
    pair a later GET reads back as `ThermoPropsStored`."""

    artifact: Artifact
    props: ThermoProps


# ── a product's properties (OF-BLD-020 §7.1, D12) ───────────────────────
#
# What pureOS's proposer reads about a product: from its sequence, through
# Biopython's ProtParam (protparam.py, one `protparam` artifact), and from its
# thermodynamics, through thermosteam in the Proforma worker (thermo.py, one
# `volatility` artifact). A question names a product by id, never a sequence
# or a number.


class ProductPropertyRequest(BaseModel):
    """`POST /api/protparam` and `POST /api/thermo/volatility`: the product,
    by its id. Nothing else is taken, a sequence least of all."""

    model_config = ConfigDict(extra="forbid")

    product: str


class ProtParam(BaseModel):
    """What a `protparam` artifact holds (its `output`): Biopython's
    ProtParam on one sequence, every number the library's."""

    # "the sequence of product <id>", "the sequence of record <id>".
    subject: str
    product: str | None = None
    # Where the sequence was read, in words (the product entry's
    # sequenceSource, or the record).
    sequenceSource: str
    # Residues in the chain.
    length: int
    # "Biopython <version>".
    library: str
    molecularWeight: float
    isoelectricPoint: float
    # At 280 nm: every cysteine reduced, and every pair of cysteines a cystine.
    extinctionReduced: float
    extinctionCystines: float
    gravy: float
    # The unit of each key above ("" for none).
    units: dict[str, str] = Field(default_factory=dict)
    # How the library computes each, in words.
    how: dict[str, str] = Field(default_factory=dict)
    notes: list[str] = Field(default_factory=list)


class Volatility(BaseModel):
    """What a `volatility` artifact holds (its `output`): thermosteam's
    normal boiling points for a product's chemical and its partner (water),
    and whether the library's own vapour-liquid equilibrium gives the pair a
    minimum-boiling azeotrope, every number the library's."""

    product: str
    # The library's own name for the product, and the partner it is asked with.
    chemical: str
    partner: str
    subject: str
    # "thermosteam <version>", read in the worker.
    library: str
    P: float
    # "given", or "thermosteam's Stream default".
    PSource: str
    # The library's normal boiling point (Tb) of each; null when it holds none.
    boilingPoint: float | None = None
    partnerBoilingPoint: float | None = None
    # Which of the two boils lower, the one whose mole fraction is scanned.
    lighter: str | None = None
    # true: found; false: none on the grid `searched`; null: not searched, or
    # the library could not say (the notes say why).
    azeotrope: bool | None = None
    # The azeotrope's liquid as the chemical's mole and mass fractions, and the
    # temperature it boils at, at P.
    azeotropeMoleFraction: float | None = None
    azeotropeMassFraction: float | None = None
    azeotropeT: float | None = None
    # The grid searched: the lighter chemical's mole fraction from, to, the
    # points, and the halvings that refine a bracket.
    searched: dict[str, Any] | None = None
    # The library's unit for each key above.
    units: dict[str, str] = Field(default_factory=dict)
    how: str = ""
    notes: list[str] = Field(default_factory=list)


class StoredAnswer(BaseModel):
    """GET /api/protparam and GET /api/thermo/volatility: the answer stored
    for the same product, or None when it has not been asked here."""

    artifact: Artifact | None


# ── Runbook drafts (OF-BLD-014 §9.2) ────────────────────────────────────


class Prediction(BaseModel):
    """What a runbook predicts before the run: a labelled value in its unit,
    with its confidence and its basis (§9.1; the browser's `Prediction`,
    src/lib/studies.ts)."""

    id: str
    label: str
    value: float
    unit: str
    confidence: Literal["high", "medium", "low"]
    basis: str
    kind: Literal["point", "interval", "bound"] | None = None
    interval: Range | None = None
    artifactId: str | None = None
    recordIds: list[str] | None = None


class Measure(BaseModel):
    """What the bench measures for a runbook: a labelled reading in its unit
    at its timepoint, and the prediction it tests where it tests one (the
    browser's `Measure`, src/lib/studies.ts)."""

    id: str
    label: str
    unit: str
    timepoint: str
    predictionId: str | None = None


DraftTimepoint = Literal["start", "mid-run", "harvest", "after recovery"]


class DraftItem(BaseModel):
    """One prediction the agent asks for: one computed evidence item, or
    records of one field. The pair it leaves unused is empty."""

    model_config = ConfigDict(extra="forbid")

    label: str
    evidenceId: str = ""
    field: str = ""
    recordIds: list[str] = Field(default_factory=list)


class DraftMeasure(BaseModel):
    model_config = ConfigDict(extra="forbid")

    label: str
    unit: str
    timepoint: DraftTimepoint
    itemLabel: str


class RunbookDraft(BaseModel):
    title: str
    # Empty for a runbook of a plant's run, which names no product or strain.
    productId: str = ""
    strainId: str = ""
    predictions: list[Prediction]
    measures: list[Measure]


# ── Runbooks (OF-BLD-006 §3) ────────────────────────────────────────────

RunbookKind = Literal["industrial", "research"]
RunbookStatus = Literal["draft", "running", "complete", "awaiting_budget", "cache_hit", "needs_review",
                        "blocked_unverified"]
RunbookStageStatus = Literal["done", "running", "queued", "pending", "review", "blocked", "draft"]


class RunbookStage(BaseModel):
    """One stage of a runbook and where it stands (the browser's
    `RunbookStage`, src/lib/studies.ts)."""

    name: str
    status: RunbookStageStatus
    detail: str | None = None
    value: str | None = None


class Runbook(BaseModel):
    """A row of the project's `runbooks`, a person's or a study's
    (studies/runbooks.py; the browser's `Runbook`, src/lib/studies.ts). It is
    read and written with `exclude_unset`, so a row comes back as it was
    kept: the lock's digest reads a prediction's absent field and a null one
    differently (runbook_lock.py)."""

    id: str
    kind: RunbookKind
    title: str
    status: RunbookStatus
    stages: list[RunbookStage] = Field(default_factory=list)
    note: str = ""
    eta: str | None = None
    outputs: list[str] = Field(default_factory=list)
    productId: str | None = None
    progressPct: float = 0
    estCostUsd: float | None = None
    strainId: str | None = None
    predictions: list[Prediction] = Field(default_factory=list)
    measurementSchema: list[Measure] = Field(default_factory=list)
    # When the predictions and measures were frozen, and their digest.
    lockedAt: str | None = None
    lockHash: str | None = None


# ── One parameter panel (OF-BLD-020 §2.1, D2–D4) ────────────────────────
#
# Every model family, vessel design, catalogue unit and shelf flowsheet
# declares its parameters once, in Python, as `ParameterSpec`s; the service
# resolves each to a `ParameterValue` naming where its value came from, in
# the order its `sourceRule` gives. A person's change is an `Override`: a
# named assumption the project keeps (D3) and a run carries, which the
# basis names as an `assumption`, so the result's provenance is `assumed`.
# Bounds are conventions with a written reason (D4): a value outside them
# is kept and flagged in words, never clamped. `params.py` holds the rules.

# The chip a value shows: finer than BasisSource.kind, because a fit and a
# simulation are both artifacts and a library's default is a model source.
# `not-read`: a parameter the request's other choices leave unread (a
# fed-batch's mu_set under a constant feed), which waits for nothing
# (OF-BLD-020 §3.R, finding 16).
# `assumption` is a person's value set by an Override, `model-estimate` a
# model's (ADR-006), `measurement` a reading a person deposited at the bench.
ParamOrigin = Literal["fit", "record", "artifact", "simulation", "assumption", "model-estimate", "measurement",
                      "convention", "library-default", "waiting", "not-read"]
# What a scope parameterises: a fermOS model family, a vessel designed for
# a simulation, one unit of a pureOS train, a Proforma scenario, or a library
# plant (an engine run's parameters, engine/runs.py `parameters_of`).
ParamScopeKind = Literal["fermos-family", "fermos-vessel", "fermos-forecast", "pureos-unit", "proforma", "library"]
# The entries a sourceRule may hold besides a record's, which names its
# field as "record:<ontology field id>".
SOURCE_RULE_ENTRIES = ("fit", "artifact", "simulation", "assumption", "convention", "library-default")


class UnitBasis(BaseModel):
    """What the unit beside an input rests on. `file`: the record's file writes
    it beside the value. `engine`: the engine's own source states what it
    counts the input in, and `evidence` is the phrase that says so with the
    file it stands in, while a record the engine wrote holds a bare number.
    `open`: the engine's own words leave the unit unsettled, so none is given
    and `words` say why. `noun` stands where a unit would for a number that
    has none: `of the tray spacing`, `shells`."""

    source: Literal["file", "engine", "open"]
    words: str
    evidence: str | None = None
    noun: str | None = None


class ValueLimits(BaseModel):
    """What a value has to be to be one of the input's at all, in the
    parameter's own unit: what its engine refuses, and what the quantity's
    meaning rules out. A value outside is refused before anything runs, and one
    a record kept is named where it is read. A spec's `min` and `max` are its
    customary bounds, and a value past those is flagged and runs. `words`
    finish “it has to be …”, and `why` says what makes it so. `customary` is a
    range the engine's own source gives and holds no value to, in words."""

    above: float | None = None
    atLeast: float | None = None
    below: float | None = None
    atMost: float | None = None
    whole: bool = False
    words: str
    why: str | None = None
    customary: str | None = None


class ParameterSpec(BaseModel):
    """One parameter as its model, unit or flowsheet declares it. No value
    lives here but the stated convention, the bounds and the limits, each with
    its reason."""

    key: str
    label: str
    # As written in the equations, plain Unicode; empty when it has none.
    symbol: str
    # What the symbol means, in words: the panel's Why.
    gloss: str
    # A units.ts family (massConc, yield, volProd, costUSD) or a word.
    dimension: str
    # Empty for a share, a dimensionless number or a choice.
    unit: str
    # What that unit rests on, where the engine's own source was read for it.
    unitBasis: UnitBasis | None = None
    min: float | None = None
    max: float | None = None
    limits: ValueLimits | None = None
    step: float | None = None
    scale: Literal["linear", "log"] = "linear"
    group: str
    # Ordered: fit, record:<field id>, artifact, simulation, assumption,
    # convention, library-default. The first with a value wins; an Override
    # wins over all of them.
    sourceRule: list[str]
    note: str | None = None
    # Required (D4): a physical limit, an ontology plausibility range, or
    # the library's validity range, said in words.
    boundsReason: str
    # A parameter chosen from words (a feed profile, a kLa method, a vessel
    # material); None for a number.
    choices: list[str] | None = None
    # The stated convention, when the rule holds "convention"; its reason
    # is in `note`.
    convention: float | str | None = None

    @field_validator("boundsReason")
    @classmethod
    def _bounds_have_a_reason(cls, v: str) -> str:
        if not (v or "").strip():
            raise ValueError("every parameter's bounds carry a written reason")
        return v

    @field_validator("sourceRule")
    @classmethod
    def _rule_is_known(cls, v: list[str]) -> list[str]:
        if not v:
            raise ValueError("a parameter names where its value comes from")
        for entry in v:
            if entry in SOURCE_RULE_ENTRIES or (entry.startswith("record:") and entry[len("record:"):].strip()):
                continue
            raise ValueError(f"{entry!r} is not a source: a rule holds fit, record:<field id>, artifact, simulation, "
                             "assumption, convention or library-default")
        return v


class ParameterValue(BaseModel):
    """A parameter's value in one scope, with where it came from."""

    key: str
    # None while it waits.
    value: float | str | None
    low: float | None = None
    high: float | None = None
    # None while it waits.
    source: BasisSource | None
    origin: ParamOrigin
    # Set only when the origin is a fit.
    identified: bool | None = None
    # The person's name, when an Override set it.
    overriddenBy: str | None = None
    # BioSTEAM's default read from its code at import, else None.
    libraryDefault: float | str | None = None
    # The records behind it, when its origin is records.
    recordIds: list[str] = Field(default_factory=list)
    # Words: how many records and their range, or why it waits and which
    # field would bind it.
    detail: str | None = None
    # The warning in words when the value lies outside the bounds; the value
    # is kept, never clamped.
    outOfBounds: str | None = None


class Override(BaseModel):
    """A change to one parameter of one scope for a run (D3): a named
    person's assumption, a model's estimate (ADR-006), `by` naming the
    person or the model, or a deposition's reading (a measurement), `by` the
    person who deposited it, `at` the time it was taken and `ref` the
    reading, `<deposition id>/<entry id>`.

    Its value is in its parameter's own unit, as a person's assumption, a
    model's estimate and every Override a resolver takes are, and `unit`
    stays empty. A reading a page keeps (a Proforma scenario's parameter
    panel) names its own unit: its value and `unit` are the reading's as
    deposited, which the door it is sent to sets in the parameter's unit
    (measurements.py), the conversion stated in the value's note. It names
    the person who chose it for the parameter in `chosenBy`, the row's maker
    (project_state.py), `by` staying its depositor."""

    scope: str
    key: str
    value: float | str
    low: float | None = None
    high: float | None = None
    by: str
    at: str
    note: str | None = None
    origin: OverrideOrigin = "person-assumption"
    # The reading a measurement is; None for a person's or a model's value.
    ref: str | None = None
    # The unit a reading's own value is in, as deposited, when a page keeps a
    # reading so; None for a value in its parameter's own unit, as a person's
    # assumption, a model's estimate and every Override a resolver takes are.
    unit: str | None = None
    # Who set the parameter to a deposition's reading, when a page keeps one
    # (a Proforma scenario's panel, the reviewer who chose it): the row's
    # maker. None for a person's or a model's value, whose `by` names who set
    # it, and for every Override a resolver takes.
    chosenBy: str | None = None

    @field_validator("value", "low", "high", mode="before")
    @classmethod
    def _no_true_or_false(cls, v: Any) -> Any:
        # OF-BLD-020 §2.R (finding 6): pydantic reads a JSON true or false as
        # 1.0 or 0.0 before any check sees it, a number nobody typed.
        if isinstance(v, bool):
            raise ValueError("an override's value, low and high are numbers or words, never true or false")
        return v

    @model_validator(mode="after")
    def _a_measurement_names_its_reading(self) -> "Override":
        if self.origin == "measurement" and not READING_REF.fullmatch((self.ref or "").strip()):
            raise ValueError(f"the measurement of {self.key} names its reading as <deposition id>/<entry id> (ref)")
        if self.unit is not None and self.origin != "measurement":
            said = "a model's estimate" if self.origin == "model-estimate" else "a person's assumption"
            raise ValueError(f"the override of {self.key} keeps a unit of its own for a deposition's reading alone, "
                             f"and {said} is in its parameter's unit")
        if self.chosenBy is not None and self.origin != "measurement":
            said = "a model's estimate names its model" if self.origin == "model-estimate" else \
                "a person's assumption names its person"
            raise ValueError(f"the override of {self.key} names who chose it (chosenBy) for a deposition's reading "
                             f"alone, and {said} in by")
        if self.chosenBy is not None and (not self.chosenBy.strip() or not self.chosenBy.isprintable()):
            raise ValueError(f"the measurement of {self.key} names who chose it on one line (chosenBy)")
        return self


class ParamScope(BaseModel):
    """GET /api/params/{scope}: a scope's specs with their current values."""

    scope: str
    kind: ParamScopeKind
    title: str
    specs: list[ParameterSpec]
    values: list[ParameterValue]
    # The keys with no source yet.
    waiting: list[str]
    notes: list[str] = Field(default_factory=list)
    # The keys a kept run holds at a value outside their limits, each with
    # what it would have to be, in words with its name: no request sets one
    # now, and a run kept before may hold one. It stands here, beside the
    # values, since a computation's kept output writes its values as they are.
    impossible: dict[str, str] = Field(default_factory=dict)


class ParamResolveRequest(BaseModel):
    """POST /api/params/{scope}/resolve. Runs nothing. It holds these
    fields alone: a field it does not name is refused."""

    model_config = ConfigDict(extra="forbid")

    # The values a person or a model sets, each a parameter's key and a typed
    # quantity in its unit with its origin, laid on the scope the route names
    # (alpha 2.2 D2).
    inputs: list[EngineInput] = Field(default_factory=list)
    # The shelf flowsheet a Proforma scenario not yet saved runs, as
    # ProformaRunRequest.flowsheet names it; a scenario the project keeps
    # needs none.
    flowsheet: str | None = None
    # A strain filter on the records, as GET /api/proforma/bind takes it.
    host: str | None = None
    # The fermOS fits a person chose, by parameter key (artifact ids), as
    # ProformaRunRequest.fits carries them.
    fits: dict[str, str] = Field(default_factory=dict)
    # fermOS's vessel scope (OF-BLD-020 §4.1): the aerated design a scope is
    # for; None is BioSTEAM's own default design. An anaerobic design takes none.
    vesselType: Literal["stirred-tank", "bubble-column"] | None = None
    # fermOS's family scope (OF-BLD-020 §3.2), bound as a simulation binds:
    # the strain whose records bind (None: every strain the evidence pool
    # holds), the product, the sugar the records must name, the fit a person
    # chose, where the simulation starts (`records`, `fit` or
    # `simulation:<artifact id>`), and the run-length preset.
    strain: str | None = None
    product: str | None = None
    sugar: str | None = None
    fit: str | None = None
    startFrom: str | None = None
    durationPreset: Literal["until-sugar-runs-out", "fit-length"] | None = None
    # pureOS's unit scope (OF-BLD-020 §5.1): the catalogue id of the unit's
    # type, when no train is sent; with a train it must agree with the unit's.
    unitType: str | None = None
    # pureOS's unit scope (§5.2): the whole train, as the project keeps it
    # (D9), so the unit's per-component keys expand over the train's
    # chemicals and its records bind from the evidence pool by field; the
    # scope `pureos:unit:<train id>:inlet` is the train's inlet. A resolve
    # lays on its `inputs` alone, so a page sends a unit's typed values among
    # them.
    train: TrainSpec | None = None
    # A Proforma scenario on `custom_train_v1` (OF-BLD-020 §6.1): the kept
    # vessel design and train run it is built from, as ProformaRunRequest
    # carries them.
    vessel: str | None = None
    trainRun: str | None = None


class ParamResolveResult(BaseModel):
    scope: str
    values: list[ParameterValue]
    waiting: list[str]
    # What the overrides would add to a run's basis, each an `assumption`
    # naming the person and what it rests on: the inputs a run of the scope
    # writes for them, built by the function the run builds them with (a
    # Proforma scope's value, low and high, and the line saying the run read
    # overrides; OF-BLD-020 §2.R).
    basisInputs: list[BasisInput]
    # A value outside its bounds, in words.
    warnings: list[str]
    # What the scope's provider says of its values (as ParamScope.notes).
    notes: list[str] = Field(default_factory=list)


# ── fermOS's vessel on BioSTEAM (OF-BLD-020 §4.1, D7) ──────────────────
#
# A vessel is designed for a kept simulation (or, anaerobic only, a kinetic
# fit or forecast) in the Proforma worker: BioSTEAM's AeratedBioreactor or
# NRELAnaerobicBatchBioreactor, every design parameter a ParameterValue with
# its source, and one `fermos.vessel` artifact.


class VesselRequest(BaseModel):
    """POST /api/fermos/vessel. Exactly one of `simulation` and `fit`. It
    holds these fields alone: a field it does not name is refused."""

    model_config = ConfigDict(extra="forbid")

    # A `fermos.simulation` artifact id.
    simulation: str | None = None
    # A `kinetic_fit` or `growth_forecast` artifact id, read through
    # proforma.fit_info for titre, yield and batch time: anaerobic only.
    fit: str | None = None
    # The aerated design; None is BioSTEAM's own default. An anaerobic
    # design takes none. A person's override of `design` in the panel says
    # the same in BioSTEAM's words, and the two must agree (§4.2).
    vesselType: Literal["stirred-tank", "bubble-column"] | None = None
    # A kLa correlation by the name BioSTEAM registers it ('Riet', 'Dewes'),
    # one its class runs for the design; a convention of this request, as
    # fermos_vessel names it (OF-BLD-020 §4.2, D13). None is the class's own.
    klaMethod: str | None = None
    # The values a person or a model sets, each a design parameter's key and
    # a typed quantity in its unit with its origin, laid on the scope
    # `fermos:vessel:<simulation or fit id>` (alpha 2.2 D2).
    inputs: list[EngineInput] = Field(default_factory=list)
    # The person or the model asking.
    by: str = Field(default="", max_length=200)


class VesselDesignRow(BaseModel):
    """One line of the design table, read from BioSTEAM's objects."""

    label: str
    value: float | str | bool | None
    # BioSTEAM's unit for it ('m3', 'hr', 'kW', 'kJ/hr'); empty for a count or a word.
    unit: str
    # Where it was read: a design_results key, an auxiliary unit, an attribute.
    readFrom: str


class VesselOxygen(BaseModel):
    """The oxygen balance over the batch: the simulated uptake against the
    transfer the vessel BioSTEAM sized gives (D7)."""

    # Hours, and the simulated uptake at each, in `unit`.
    t: list[float]
    our: list[float]
    # The transfer while the vessel reacts: kLa times the log-mean driving
    # force the class sizes with, in `unit`.
    otr: float
    unit: str
    # [[from, to], …] hours the simulated uptake rises above `otr`.
    short: list[list[float]]
    # kLa achieved and what the peak would need, in `kLaUnit`; None with no aeration.
    kLa: float | None
    kLaNeededAtPeak: float | None
    kLaUnit: str
    # BioSTEAM's correlation, by its registered name ('Riet', 'Dewes').
    method: str | None
    aerated: bool
    # 'peak' or 'batch-average': what the air was sized for.
    oxygenBasis: str | None = None
    # The uptake the air was sized for, and the one the reaction's yields
    # balance (before the scale), per working volume, in `unit`.
    targetUptake: float | None = None
    sized: float | None = None
    balancedUptake: float | None = None
    # The factor the reaction's oxygen was scaled by.
    scale: float
    # Oxygen saturation at the sparged gas, the broth at θ of it, and the
    # log-mean driving force, mmol L⁻¹.
    cStar: float | None = None
    cL: float | None = None
    drivingForce: float | None = None
    # The reaction's oxygen as its yields balance it, kmol h⁻¹.
    reactionO2KmolPerH: float | None = None
    # OF-BLD-020 §4.R. The oxygen the vessel's reaction consumes as designed
    # (after the scale), kmol h⁻¹; the oxygen the simulation took up, per
    # hour of the plant (the trapezoid integral of its uptake over the batch
    # to harvest, times each vessel's working volume and the vessels, over
    # the cycle), kmol h⁻¹; and the floor at or below which BioSTEAM's
    # AeratedBioreactor sizes no air, read from its code, kmol h⁻¹.
    scaledO2KmolPerH: float | None = None
    simulatedO2KmolPerH: float | None = None
    floorKmolPerH: float | None = None


class VesselHeat(BaseModel):
    """The vessel's duty as BioSTEAM found it, beside a cross-check from the
    oxygen the simulation took up at a stated convention (D7, §4.R)."""

    bst: float
    convention: float | None = None
    conventionNote: str
    unit: str = "kJ/hr"
    # OF-BLD-020 §4.R. How BioSTEAM found `bst`: 'heats-of-formation' (the
    # enthalpy and heats of formation out less in) or 'forced-per-oxygen'
    # (a person's Q_O2_consumption times the oxygen the vessel consumed,
    # `consumedKmolPerH`, kmol h⁻¹); None on a design kept before §4.R.
    method: str | None = None
    consumedKmolPerH: float | None = None
    # The oxygen the convention's estimate rests on, kmol h⁻¹: the
    # simulation's (VesselOxygen.simulatedO2KmolPerH).
    oxygenKmolPerH: float | None = None
    # BioSTEAM's duty in words: which way it was found, and whose heat per
    # oxygen when a person forced one.
    dutyNote: str | None = None


class VesselCostItem(BaseModel):
    purchase: float
    installed: float


class VesselCost(BaseModel):
    """BioSTEAM's own cost correlations, read; nothing summed here."""

    purchase: float
    installed: float
    byItem: dict[str, VesselCostItem]
    # USD per hour.
    utility: float
    costIndex: float
    # The year BioSTEAM's source says its default index is of; None when the
    # index set is not that default.
    costIndexYear: int | None = None
    note: str


class VesselDesign(BaseModel):
    """POST /api/fermos/vessel: one `fermos.vessel` artifact, read."""

    artifactId: str
    provenance: Provenance
    createdAt: str
    # The simulation or fit the vessel was designed for, and its tool.
    source: str
    sourceTool: str
    aerobic: bool
    # BioSTEAM's class, and the unit id it was built under.
    unitClass: str
    unitId: str
    # 'stirred-tank' or 'bubble-column' for an aerated vessel; None anaerobic.
    vesselType: str | None = None
    design: list[VesselDesignRow]
    # None for an anaerobic vessel, and `oxygenNote` says so.
    oxygen: VesselOxygen | None = None
    oxygenNote: str | None = None
    heat: VesselHeat
    cost: VesselCost
    # Every design parameter with its source (D2).
    parameters: list[ParameterValue]
    # What the unit held when it was simulated, read back.
    used: dict[str, float | str | bool | None]
    # How the broth fed per hour was found (plant scale or batch volume).
    scale: dict[str, Any]
    # The reaction set built from what the batch made.
    reaction: dict[str, Any]
    flags: list[str] = Field(default_factory=list)
    versions: dict[str, str]
    # The design as one citable value with its basis (OF-BLD-020 §4.2): its
    # id is the artifact's, as fermos_vessel returns it to Postdoc; the
    # screen reads the basis from it.
    evidence: Evidence


class VesselSummary(BaseModel):
    """GET /api/fermos/vessels: one kept `fermos.vessel` artifact."""

    artifactId: str
    provenance: Provenance
    createdAt: str
    source: str
    sourceTool: str
    unitClass: str
    vesselType: str | None = None
    vessels: float | None = None
    volume: float | None = None
    installed: float | None = None


# ── fermOS simulates (OF-BLD-020 §3.1, D1, D5) ─────────────────────────
#
# A model family (kinetics.py) is code with its equations in its docstring
# and its parameters declared as ParameterSpecs; a simulation resolves them
# with their sources (params.resolve), integrates on scipy, and keeps one
# `fermos.simulation` artifact whose basis names every parameter, start
# value and override, and whose provenance is basis_provenance over them
# (a person's override makes it `assumed`).


class FamilyInfo(BaseModel):
    """GET /api/fermos/families: a model family as the panel shows it."""

    id: str
    title: str
    # One plain line: what it is.
    what: str
    # Its equations, plain Unicode, as its docstring writes them.
    equations: str
    states: list[str]
    # g L⁻¹ for a concentration, L for V.
    stateUnits: dict[str, str]
    # A socket is declared with its parameters and refuses to run.
    socket: bool
    specs: list[ParameterSpec]
    # The panel's groups this family's specs fall into, in order.
    groups: list[str]


class SimulationRequest(BaseModel):
    """POST /api/fermos/simulate. It holds these fields alone: a field it
    does not name is refused."""

    model_config = ConfigDict(extra="forbid")

    family: str
    strain: str | None = None
    product: str | None = None
    sugar: str | None = None
    # The values a person or a model sets, each a parameter's key and a typed
    # quantity in its unit with its origin, laid on the scope
    # `fermos:family:<family>` (alpha 2.2 D2).
    inputs: list[EngineInput] = Field(default_factory=list)
    # The person or the model asking.
    by: str = Field(default="", max_length=200)
    fitArtifact: str | None = None
    # `records`, `fit`, or `simulation:<artifact id>`.
    startFrom: str = "records"
    durationPreset: Literal["until-sugar-runs-out", "fit-length"] = "until-sugar-runs-out"
    # A parameter bound to exactly these records of the evidence pool, by
    # spec key (OF-BLD-020 §3.4, D13): each must be in the pool, carry a
    # field the parameter binds from, pass the aggregate gate and convert
    # into its unit, or the request is refused in words. Ids, never values.
    recordsByParam: dict[str, list[str]] = Field(default_factory=dict)


class FermosBinding(BaseModel):
    """GET /api/fermos/bind: a family's parameters bound
    for a strain, product and sugar from a fit, the records, a kept
    simulation and the conventions, starting no integration."""

    values: list[ParameterValue]
    # The keys a simulation would refuse for, each named with the field that
    # would bind it in its value's detail.
    waiting: list[str]
    # What the family would refuse these values for though nothing waits (a
    # start value below zero, a yield of zero, a run length of none), in the
    # words the run refuses with (OF-BLD-020 §8.R, findings 12 and 14);
    # None when a run would go ahead.
    refused: str | None = None
    # What bound from where: the evidence pool's papers, whose records, the sugar,
    # the fit and the kept simulation, and what they could not give.
    notes: list[str] = Field(default_factory=list)


class OxygenUptake(BaseModel):
    """OUR(t) = qO2·X on the time course's hours, and its peak read on the
    solver's own steps."""

    t: list[float]
    value: list[float]
    unit: str
    peak: float
    peakH: float | None = None
    # Why it is zero, when the culture is anaerobic.
    note: str | None = None


class MassBalance(BaseModel):
    # The larger relative error of the two checks (kinetics.mass_balance).
    closure: float
    ok: bool
    note: str


class SimulationCeilingRow(BaseModel):
    """Yp/s beside the newest stored geneOS ceiling of one host model on
    the sugar, read and never clamped."""

    modelId: str
    modelName: str
    match: Literal["strain", "species"]
    matchWords: str
    artifactId: str
    provenance: Provenance
    ceilingGPerG: float
    ypsGPerG: float | None = None
    yieldAchievedGPerG: float | None = None
    above: bool
    words: str


class SimulationCeiling(BaseModel):
    product: str
    sugar: str
    strain: str
    rows: list[SimulationCeilingRow] = Field(default_factory=list)
    flagged: bool = False
    # Why no row, in words: no host model, or no ceiling on file yet.
    empty: str | None = None
    # Where a ceiling is computed (geneOS → Model).
    computeAt: str


class SteadyState(BaseModel):
    """chemostat_v1's steady state and washout (D5 as built, 6)."""

    washout: bool
    dilutionRate: float
    # The general washout rate, μ(Sf, P = 0) − kd, and D5's expression.
    dWashout: float
    dWashoutD5: float
    X: float
    S: float
    P: float
    # D·P at the steady state, g L⁻¹ h⁻¹; None at washout.
    productivity: float | None = None
    words: str
    # OF-BLD-020 §3.R (finding 1): the most μ(S, P = 0) − kd reaches over S
    # from 0 to Sf, at or above which no culture holds; whether a culture
    # holds and washout is stable too (D ≥ dWashout), so a run reaches one or
    # the other by where it starts; and which one this run's path reached
    # by its end (None: still on its way to one).
    dWashoutMax: float | None = None
    bistable: bool = False
    reached: Literal["culture", "washout"] | None = None


class SimulationResult(BaseModel):
    """One kept `fermos.simulation` artifact as every reader reads it."""

    artifactId: str
    provenance: Provenance
    family: str
    title: str
    strain: str | None = None
    product: str | None = None
    sugar: str | None = None
    parameters: list[ParameterValue]
    start: list[ParameterValue]
    # {"t": hours, "<state>": values} in `units`.
    series: dict[str, list[float]]
    units: dict[str, str]
    our: OxygenUptake
    # The state where the integration ended, and its hour as "t".
    end: dict[str, float]
    sugarRunsOutH: float | None = None
    harvestH: float
    # The product (the store, for storage_v1) at harvest, g L⁻¹.
    finalTitre: float | None = None
    # Product made over sugar used to harvest, g g⁻¹.
    yieldAchieved: float | None = None
    # The final titre over the harvest hour, g L⁻¹ h⁻¹.
    productivity: float | None = None
    massBalance: MassBalance
    ceiling: SimulationCeiling | None = None
    flags: list[str] = Field(default_factory=list)
    aerobic: bool
    steadyState: SteadyState | None = None
    notes: list[str] = Field(default_factory=list)
    basis: ComputedBasis


class SimulationSummary(BaseModel):
    """GET /api/fermos/simulations: one kept simulation, newest first."""

    artifactId: str
    family: str
    title: str
    strain: str | None = None
    product: str | None = None
    sugar: str | None = None
    finalTitre: float | None = None
    harvestH: float | None = None
    createdAt: str
    provenance: Provenance


# ── The harvest stream (OF-BLD-020 §6.2, D10) ───────────────────────────
#
# A kept simulation's broth at an hour, read from the series the artifact
# keeps (fermos.harvest): nothing is integrated again and nothing is kept.
# The broth that leaves fermOS is the stream that enters pureOS: a train's
# simulation inlet reads its composition through the same read.

HarvestHourSource = Literal["the simulation's harvest hour", "a person's hour"]


class HarvestState(BaseModel):
    """One state of the simulation at the hour read, in the unit it keeps."""

    # The family's state: X (cells), S (sugar), P (product), V, N, Q.
    state: str
    value: float
    unit: str


class FermosHarvest(BaseModel):
    """GET /api/fermos/harvest: a kept simulation's broth at an hour."""

    artifactId: str
    family: str
    strain: str | None = None
    product: str | None = None
    sugar: str | None = None
    provenance: Provenance
    # The hour asked: the simulation's own harvest hour, or a person's.
    asked: float
    hourSource: HarvestHourSource
    # Why that hour, in words (the hour its sugar runs out, its run's end, an
    # hour a person named).
    how: str
    # The kept point the states are read at, and whether it is the hour asked.
    hour: float
    exact: bool
    # How the states were read, in words: the kept point at the hour, or the
    # nearest kept point to it (the artifact keeps its series on a grid, not
    # the solver's dense output, and nothing is integrated again).
    read: str
    # The simulation's own harvest hour, and the last hour it keeps.
    harvestH: float
    runEndH: float
    # Every state the simulation keeps a series of, in its family's order.
    states: list[HarvestState]
    # What the family does not model is absent from the broth, in words.
    absent: str


# ── pureOS's unit catalogue (OF-BLD-020 §5.1, D8) ──────────────────────
#
# Each entry is one unit type a train can hold: a BioSTEAM class, or one of
# the three in-house `bst.Unit` subclasses BioSTEAM lacks, with every
# parameter its constructor takes either declared as a ParameterSpec or named
# as not offered, with why. Its id is the vocabulary's (src/data/vocabulary.ts
# UNIT_OPERATIONS). pureos/catalogue.py holds the data; BioSTEAM's defaults
# are read in the Proforma worker and never typed.

# Where a unit sits in a train, fermenter to product.
UnitStage = Literal["harvest", "disruption", "clarification", "concentration", "capture", "polish", "formulation",
                    "drying", "utility"]


class UnitPort(BaseModel):
    """One inlet or outlet of a catalogue unit, in words."""

    side: Literal["in", "out"]
    index: int
    name: str
    what: str
    # An outlet the product goes on by, by default; a train may route another.
    onward: bool = False
    # An inlet's stream: from the unit before ("upstream"), one the train
    # supplies beside the line ("side": a solvent), or one the unit sizes
    # itself ("unit": a buffer, air, fuel). None for an outlet.
    source: Literal["upstream", "side", "unit"] | None = None
    # Takes any number of streams here, which the class mixes.
    many: bool = False


class NotOffered(BaseModel):
    """A parameter the class's constructor takes that the panel does not
    offer, and why, in words."""

    name: str
    why: str


class UnitNeed(BaseModel):
    """What a unit needs set before it runs: one of `alternatives`, each a
    list of keys that must all hold a value."""

    alternatives: list[list[str]]
    why: str


class UnitType(BaseModel):
    """A catalogue entry without its specs (GET /api/pureos/catalogue)."""

    id: str
    name: str
    # What it does, in words.
    line: str
    stage: UnitStage
    biosteamClass: str | None = None
    inhouseClass: str | None = None
    insOuts: list[UnitPort]
    # Whether BioSTEAM costs it; the in-house units have no cost model.
    costModel: bool
    notes: list[str] = Field(default_factory=list)
    notOffered: list[NotOffered] = Field(default_factory=list)
    needs: list[UnitNeed] = Field(default_factory=list)
    # The vocabulary ids it stands for beside its own (cell disruption:
    # homogenisation and bead milling; chromatography: one per mode).
    maps: list[str] = Field(default_factory=list)
    specCount: int


class UnitDefault(BaseModel):
    """A parameter's default as the class gives it, read from its code in
    the worker, and where it was read; None when the class gives none or
    decides at run time."""

    key: str
    value: float | str | None = None
    readFrom: str


class UnitParamMap(BaseModel):
    """How one spec reaches the class: under which of the class's own names,
    as a constructor argument or an attribute set after construction, and
    whether its key is a template expanded per component or per effect
    (`split` → `split.<chemical>`, `P` → `P.<effect>`)."""

    key: str
    name: str
    via: Literal["argument", "attribute"]
    per: Literal["component", "effect"] | None = None
    how: str | None = None


class UnitSpecs(BaseModel):
    """GET /api/pureos/catalogue/{id}/specs: an entry's ParameterSpecs with
    the choices and bounds the class gives, each parameter's default read
    from the class, and how each reaches it."""

    id: str
    biosteamClass: str | None = None
    inhouseClass: str | None = None
    specs: list[ParameterSpec]
    defaults: list[UnitDefault]
    params: list[UnitParamMap]
    notOffered: list[NotOffered]
    needs: list[UnitNeed]
    # The chemicals a chemical-valued parameter chooses from: the yeast
    # program's set, until a train names its own (§5.2).
    chemicals: list[str] = Field(default_factory=list)
    versions: dict[str, str] = Field(default_factory=dict)
    notes: list[str] = Field(default_factory=list)


# ── pureOS builds the train (OF-BLD-020 §5.2, D9, D10, E.2‴) ──────────
#
# A train is data: an inlet, then units in order, each a catalogue type with
# the values a person typed (Override-shaped, D3), the records named for a
# parameter, the routing of each outlet (onward, waste, or back to an earlier
# unit), and optionally a shelf flowsheet's own unit whose values it reads.
# pureos/train_spec.py validates it and resolves every parameter with its source;
# the Proforma worker builds and runs it; one `pureos.train_run` artifact
# keeps it, and pureos.train_of reads it as it reads a Proforma run.


class TrainParam(BaseModel):
    """A value a person typed for one parameter of a train's unit or inlet:
    an Override without its scope and key, which its place in the train
    names (D3, D9)."""

    model_config = ConfigDict(extra="forbid")

    value: float | str
    low: float | None = None
    high: float | None = None
    by: str
    at: str
    note: str | None = None

    @field_validator("value", "low", "high", mode="before")
    @classmethod
    def _no_true_or_false(cls, v: Any) -> Any:
        if isinstance(v, bool):
            raise ValueError("a typed value, low and high are numbers or words, never true or false")
        return v


class TrainInlet(BaseModel):
    """Where the broth a train takes comes from (D10): a kept fermOS
    simulation's harvest, a stream of a kept run, or a composition typed
    under a person's name."""

    model_config = ConfigDict(extra="forbid")

    kind: Literal["simulation", "run-stream", "typed"]
    # The artifact: a `fermos.simulation`, or a `proforma.run`, `library.run`
    # or `pureos.train_run` whose stream is the inlet (or a `proforma.reference`
    # kept from a retired reference entry); None for a typed inlet.
    ref: str | None = None
    # The stream of that run (run-stream alone).
    streamId: str | None = None
    # A `fermos.vessel` design of the simulation, whose working volume, vessels
    # and cycle time give the broth flow (simulation alone).
    vessel: str | None = None
    # The inlet's own values a person typed, by key (broth_flow,
    # harvest_hour, conc.<chemical>, T, P): scope `pureos:unit:<train>:inlet`.
    params: dict[str, TrainParam] = Field(default_factory=dict)


class TrainUnitReadFrom(BaseModel):
    """A shelf flowsheet's own unit whose values a train's unit takes, as
    the flowsheet's package builds it: read from the built unit in the
    worker, never typed."""

    model_config = ConfigDict(extra="forbid")

    flowsheet: str
    unit: str


class TrainUnitSpec(BaseModel):
    """One unit of a train, in order (D9)."""

    model_config = ConfigDict(extra="forbid")

    # The BioSTEAM unit id it is built under: a letter, then letters, digits
    # or underscores.
    id: str
    # A catalogue id (pureos/catalogue.py).
    type: str
    # What a person typed, by key: `split.<chemical>` and the other
    # per-component and per-effect keys expanded (catalogue.expand), and a
    # side inlet's `<port>.<chemical>` flows in kg/hr.
    params: dict[str, TrainParam] = Field(default_factory=dict)
    # Outlet name → `onward`, `waste` or `recycle:<an earlier unit's id>`;
    # an outlet not named takes the catalogue's default (its onward port on,
    # the rest to waste).
    outlets: dict[str, str] = Field(default_factory=dict)
    # Record ids named for a parameter, by key: they bind it, and no other
    # record does.
    records: dict[str, list[str]] = Field(default_factory=dict)
    readFrom: TrainUnitReadFrom | None = None


class TrainSpec(BaseModel):
    """A train as data (D9): the project keeps a person's train as a row
    (pureOS's Builder), and the page sends it whole with a run; the service
    keeps the runs."""

    model_config = ConfigDict(extra="forbid")

    id: str
    name: str
    program: str
    # A product id (thermo.CHEMICALS names the library's chemical it is).
    product: str
    inlet: TrainInlet
    units: list[TrainUnitSpec] = Field(default_factory=list)


class TrainValidation(BaseModel):
    """POST /api/pureos/train/validate: every refusal at once, in words;
    runs nothing. POST /api/pureos/train/check answers in the same shape
    with everything the run would refuse."""

    ok: bool
    refusals: list[str] = Field(default_factory=list)
    # The same refusals by the place they belong to: a unit's id, `inlet`,
    # or `train` for the train as a whole (§5.3: the Builder shows a unit's
    # on its card).
    places: dict[str, list[str]] = Field(default_factory=dict)


class TrainRunRequest(BaseModel):
    """POST /api/pureos/train/run and POST /api/pureos/train/check. It holds
    these fields alone: a field it does not name is refused."""

    model_config = ConfigDict(extra="forbid")

    train: TrainSpec
    # The values a person or a model sets in a unit's or the inlet's panel,
    # each named `<unit id>.<key>` or `inlet.<key>` with a typed quantity in
    # that parameter's unit and its origin (alpha 2.2 D2). pureOS converts
    # each into the Override of `pureos:unit:<train id>:<unit id | inlet>`
    # (train_spec.overrides_of), laid over the values the train carries: an
    # input replaces the train's value of its key.
    inputs: list[EngineInput] = Field(default_factory=list)
    # The person or the model asking: the run's row is created by them.
    by: str = Field(default="", max_length=200)


class StreamImpurity(BaseModel):
    chemical: str
    massFraction: float


class StreamPurity(BaseModel):
    """One stream of a train run: the product's share of its mass, and its
    largest other components by mass, read from the stream table."""

    stream: str
    massFlow: float
    # None for a stream that carries nothing.
    productFraction: float | None = None
    impurities: list[StreamImpurity] = Field(default_factory=list)


class TrainPurity(BaseModel):
    # The chemical traced (the library's name for the train's product).
    product: str
    productStream: str | None = None
    productFraction: float | None = None
    streams: list[StreamPurity] = Field(default_factory=list)
    # How many of each stream's largest other components are named (a
    # reading convention).
    impuritiesShown: int
    note: str


class TrainUnitCost(BaseModel):
    """One unit's cost as BioSTEAM gives it, or why there is none."""

    unit: str
    type: str
    unitClass: str
    # Whether the catalogue's class carries a cost model (the in-house
    # units do not).
    costModel: bool
    purchaseCost: float | None = None
    installedCost: float | None = None
    # BioSTEAM's purchase cost by item (Unit.purchase_costs), USD.
    items: dict[str, float] = Field(default_factory=dict)
    note: str | None = None


class TrainInletRead(BaseModel):
    """What a train run's inlet was and where it came from (D10)."""

    kind: Literal["simulation", "run-stream", "typed"]
    ref: str | None = None
    refTool: str | None = None
    streamId: str | None = None
    vessel: str | None = None
    chemicals: list[str] = Field(default_factory=list)
    # g L⁻¹ by chemical (a simulation's harvest, or typed), water aside.
    concentrations: dict[str, float] | None = None
    # kg/hr by chemical as the worker built the stream, water included.
    flows: dict[str, float] = Field(default_factory=dict)
    # The water the balance gave, kg/hr, and how.
    water: float | None = None
    waterNote: str | None = None
    # m³/hr.
    brothFlow: float | None = None
    harvestHour: float | None = None
    T: float
    P: float
    phase: str
    # What the simulation's family does not model, in words.
    absent: str | None = None
    notes: list[str] = Field(default_factory=list)


class TrainUnitParameters(BaseModel):
    """One unit's parameters as its run's basis holds them, each with its
    source."""

    unit: str
    type: str
    unitClass: str
    values: list[ParameterValue] = Field(default_factory=list)


class TrainRun(BaseModel):
    """POST /api/pureos/train/run: the one `pureos.train_run` artifact, read."""

    artifactId: str
    provenance: Provenance
    createdAt: str
    spec: TrainSpec
    train: Train
    purity: TrainPurity
    costs: list[TrainUnitCost] = Field(default_factory=list)
    inlet: TrainInletRead
    parameters: list[TrainUnitParameters] = Field(default_factory=list)
    notes: list[str] = Field(default_factory=list)
    flags: list[str] = Field(default_factory=list)
    basis: ComputedBasis
    # The run's own tables beside the train (OF-BLD-020 §5.3), as
    # proforma.tables_of reads them: the unit table (duties and power), the
    # utilities, the diagram (SVG text when Graphviz drew it) or the words
    # why not and the units in run order.
    units: list[UnitRow] = Field(default_factory=list)
    utilities: UtilityDuties | None = None
    diagram: str | None = None
    diagramNote: str | None = None
    unitOrder: list[str] = Field(default_factory=list)


class TrainFromRunRequest(BaseModel):
    """POST /api/pureos/train/from-run: a run's units read
    into a train, each by its class."""

    model_config = ConfigDict(extra="forbid")

    # A `proforma.run`, `library.run` or `pureos.train_run` artifact (or a
    # `proforma.reference` kept from a retired reference entry).
    artifactId: str
    # The id the train takes; by default `from-<artifact id>`.
    trainId: str | None = None


class TrainUnmapped(BaseModel):
    """A unit of the run the train does not take, and why, in words."""

    unitId: str
    unitClass: str
    why: str


class TrainFromRun(BaseModel):
    """A run's train as data: every unit on the product's path whose class is
    a catalogue type, in run order, each outlet routed as the run routed it;
    the units it does not take; what it says of itself; and the refusals
    its structure meets (validate's), which a person settles in the
    Builder."""

    train: TrainSpec
    unmapped: list[TrainUnmapped] = Field(default_factory=list)
    notes: list[str] = Field(default_factory=list)
    refusals: list[str] = Field(default_factory=list)


# ── a train a model built (OF-BLD-020 §5.4) ──────────────────────────────
#
# A person's trains are the project's rows the Builder keeps (D9; stage 2). A
# model building a train across tool calls, and an outside assistant over MCP
# (which has no ask), needs the service to hold its draft too: rows of the
# `trains` table marked `kept`, written through `pureos.kept.keep_train` alone.


class KeptTrain(BaseModel):
    """A train a model built with `pureos_build` or `pureos_write`, kept by
    the service with who made it and when: the train as data (D9). Its runs
    are `pureos.train_run` artifacts, found by the train's id."""

    spec: TrainSpec
    # A model, always: a person's trains live in their browser.
    agent: Literal["model"] = "model"
    # The model that made it (the one answering the run, after any fallback).
    madeBy: str
    effort: str | None = None
    # The ask that made it; None for a call from the endpoint or the MCP server.
    askId: str | None = None
    # When it was made and when it last changed, ISO 8601 in UTC.
    at: str
    updatedAt: str


class KeptTrains(BaseModel):
    """The trains a model built, as `pureos.kept` reads them from their rows."""

    trains: list[KeptTrain] = Field(default_factory=list)


# ── pureOS proposes a train (OF-BLD-020 §7.2, D12) ──────────────────────
#
# pureos/proposer.py reads a product's class and the properties its class's
# rule splits on (thermosteam's volatility, ProtParam on its sequence, where
# the products catalogue says it is), and proposes a TrainSpec whose units are catalogue
# types in order, every parameter at its library default or waiting, each
# unit with one reason naming the rule, the property and its artifact.


class ProposeRequest(BaseModel):
    """POST /api/pureos/propose: ids and words, never a number."""

    model_config = ConfigDict(extra="forbid")

    # A products catalogue id, or a product thermosteam's library is asked
    # about by name (thermo.CHEMICALS: ethanol).
    product: str
    # A geneOS host (strain) id: the cells the product is made in.
    host: str
    # A kept fermOS simulation's artifact id, or a kept run's id and one of its
    # streams as `<artifact id>/<stream id>`; none, and the inlet is typed.
    inletRef: str | None = None


class ProposalReason(BaseModel):
    """Why one unit of a proposal is there: the rule, the property it read,
    the artifact that holds that property (None when the products
    catalogue states it), and the words, which carry no number."""

    unitId: str
    rule: str
    # A property name: `boilingPoint`, `azeotrope`, `molecularWeight`,
    # `isoelectricPoint` (each an evidence key of its artifact), or `class`,
    # `location` (the products catalogue's).
    property: str
    artifactId: str | None = None
    words: str


class ProposalMissing(BaseModel):
    """A property the rules needed and nothing holds, and why."""

    property: str
    why: str


class TrainProposal(BaseModel):
    """POST /api/pureos/propose: a train proposed by the written rules, or
    none, with what is missing. (Named apart from `Proposal`, a write a
    model proposed at a gate)"""

    product: str
    host: str
    program: str | None = None
    # protein, small molecule, polymer; None when nothing states it.
    productClass: str | None = None
    # Null when nothing is proposed. Every unit's params and records are empty.
    train: TrainSpec | None = None
    # One a unit, in the train's order.
    reasons: list[ProposalReason] = Field(default_factory=list)
    missing: list[ProposalMissing] = Field(default_factory=list)
    # The property artifacts read (`volatility`, `protparam`), by id.
    artifacts: list[str] = Field(default_factory=list)
    notes: list[str] = Field(default_factory=list)


# ── Projects (alpha 2.0, ADR-005) ─────────────────────────────────────────

# A project's id: lower case, digits and dashes, as it appears in an address.
PROJECT_ID = r"^[a-z0-9][a-z0-9-]{0,62}$"


class Project(BaseModel):
    """What scopes a lab's documents, records, flowsheets, runs, artifacts,
    runbooks, depositions, conversations and Guild entries: every row the
    service keeps belongs to one."""

    id: str
    name: str
    description: str = ""
    createdBy: str
    createdAt: str


class ProjectCreate(BaseModel):
    """POST /api/projects. `id` is made from the name when left out."""

    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=2000)
    id: str | None = Field(default=None, pattern=PROJECT_ID)
    # The person creating it, as the reviewer name they sign with.
    by: str = Field(min_length=1, max_length=120)


# Claim and AnswerPlan name Passage and Evidence, which are defined further
# down; resolve the names now that every model exists.
Claim.model_rebuild()
# ParamResolveRequest names TrainSpec, defined further down (OF-BLD-020 §5.2).
ParamResolveRequest.model_rebuild()
AnswerPlan.model_rebuild()
ToolResult.model_rebuild()


# ── SFF flowsheet records (alpha 2.0, ADR-003; engine/sff.py) ─────────────
#
# A flowsheet travels in and out as an SFF file (the PISCES Standard
# Flowsheet Format). A record holds the file, what the vendored toolkit said
# of it, the graph the UI draws, and where it came from. Every field below
# the file is computed: the toolkit's verdicts in the worker, the graph and
# the origin from the file itself.

SFFOrigin = Literal["run", "library", "imported"]


class SFFFinding(BaseModel):
    """One result of the toolkit's validator that did not pass: the check's
    id in its catalogue (validate/sff_checks.md), how severe a failure is,
    whether it failed or was skipped, and its words."""

    checkId: str
    severity: str
    status: str
    message: str
    path: str


class SFFValidation(BaseModel):
    """The toolkit's verdict against the schema it ships: valid unless the
    schema gate or an error-severity check fails. `summary` counts every
    result by severity and status; `findings` lists those that did not pass."""

    valid: bool
    schemaVersion: str
    summary: dict[str, dict[str, int]] = Field(default_factory=dict)
    findings: list[SFFFinding] = Field(default_factory=list)


class SFFCriterion(BaseModel):
    """One criterion of the toolkit's completeness registry, as it scored."""

    id: str
    category: str
    criticality: str
    weight: float
    representable: bool
    status: str
    score: float | None = None
    message: str
    missing: list[str] = Field(default_factory=list)


class SFFCompleteness(BaseModel):
    """The toolkit's completeness report: how much of what BioSTEAM needs to
    rebuild, simulate and cost the plant the file states. `score` weighs
    every scored criterion; `representableScore` those the file's own SFF
    version can state. `report` is the toolkit's plain-text rendering."""

    score: float | None = None
    representableScore: float | None = None
    categories: dict[str, float | None] = Field(default_factory=dict)
    criticalities: dict[str, float | None] = Field(default_factory=dict)
    criteria: list[SFFCriterion] = Field(default_factory=list)
    sffVersion: str | None = None
    recipe: dict[str, Any] = Field(default_factory=dict)
    report: str = ""


class SFFTag(BaseModel):
    """One of the toolkit's tags: whether the file earns it (None: not
    evaluated; the reproducible tag needs the toolkit's conda harness, which
    openFerment does not run), whether the file declares it, and what blocks it."""

    earned: bool | None = None
    declared: bool
    blocking: list[str] = Field(default_factory=list)


class SFFNode(BaseModel):
    """A unit operation: a node of the graph. `rank` is its column when the
    graph is drawn left to right, counted from the feeds."""

    id: str
    type: str
    method: str | None = None
    rank: int


class SFFEdge(BaseModel):
    """A stream from one unit to another: an edge of the graph."""

    id: str
    source: str
    sink: str
    massFlow: float | None = None


class SFFBoundary(BaseModel):
    """A stream crossing the plant's boundary: a feed enters `unit`, a
    product leaves it. `name` is the display name the file's metadata gives
    the feedstock or product it names; streams it does not name have none."""

    id: str
    unit: str
    name: str | None = None
    massFlow: float | None = None
    price: float | None = None


class SFFGraph(BaseModel):
    """The flowsheet as the UI draws it, read from the file's units and
    streams (`"None"` is the toolkit's boundary sentinel). A stream naming a
    unit the file does not list is counted in `dangling`, never drawn."""

    nodes: list[SFFNode] = Field(default_factory=list)
    edges: list[SFFEdge] = Field(default_factory=list)
    feeds: list[SFFBoundary] = Field(default_factory=list)
    products: list[SFFBoundary] = Field(default_factory=list)
    dangling: list[str] = Field(default_factory=list)
    massFlowUnit: str = "kg/hr"


class SFFFlowsheet(BaseModel):
    """An SFF flowsheet record (GET /api/flowsheets/{id}).

    `origin` is computed: `run` for a run of this project exported by
    openFerment; `library` for a file whose sha256 is one of the toolkit's
    reference flowsheets at the pinned commit, whichever door it came
    through; `imported` for any other file. `sffVersion` is what the file
    declares; `validation.schemaVersion` is the schema it was checked
    against. `url` is the https address a file fetched by its address came
    from (POST /api/flowsheets/import-url), None for every other door.
    `graph` is left out of a listing."""

    id: str
    title: str
    origin: SFFOrigin
    source: str
    sffVersion: str | None = None
    sha256: str
    bytes: int
    simulator: str | None = None
    runArtifactId: str | None = None
    libraryId: str | None = None
    url: str | None = None
    units: int
    streams: int
    validation: SFFValidation
    completeness: SFFCompleteness
    tags: dict[str, SFFTag] = Field(default_factory=dict)
    graph: SFFGraph | None = None
    toolkit: str
    createdBy: str
    createdAt: str


class SFFLibraryEntry(BaseModel):
    """One of the toolkit's reference flowsheets at the pinned commit
    (GET /api/flowsheets/library): what the manifest says of it, and whether
    this machine has fetched it."""

    id: str
    title: str
    sffVersion: str | None = None
    sha256: str
    bytes: int
    url: str
    model: str | None = None
    fetched: bool


class SFFExportRequest(BaseModel):
    """POST /api/flowsheets/export: the run whose base case is written as an
    SFF file, and who asked."""

    artifactId: str = Field(min_length=1, max_length=64)
    by: str = Field(min_length=1, max_length=200)


class SFFLibraryImport(BaseModel):
    """POST /api/flowsheets/library/{id}: who keeps the reference flowsheet
    in the project."""

    by: str = Field(min_length=1, max_length=200)


class SFFUrlImport(BaseModel):
    """POST /api/flowsheets/import-url: the public https address of an SFF
    file to fetch and keep in the project, kept whole as the record's
    source, query included, and the person who names it."""

    url: str = Field(min_length=1, max_length=2048)
    by: str = Field(min_length=1, max_length=200)


# ── The sheet of a flowsheet record (engine/sheet.py) ─────────────────────
#
# What the workspace draws and reads of a kept SFF file: its units, streams,
# areas and recycles with every value the file states, and two questions
# answered from that record alone: where a value comes from (the trace), and
# how two things on the sheet relate (the probe).
#
# One grammar of refs names a thing everywhere: `unit:<id>`,
# `unit:<id>:<group>.<key>`, `stream:<key>`, `stream:<key>:<field>`,
# `run:<price|outputs>.<key>`, `area:<id>` (docs/api/sff.md).

SheetGroup = Literal["input", "result", "utility", "cost", "derived", "stream", "run"]
SheetSymbol = Literal[
    "feed-handling", "conveyor", "mill", "screen", "separator", "mixer", "splitter", "tank", "agitated-tank",
    "storage-tank", "silo", "pump", "compressor", "exchanger", "condenser", "heater", "column", "scrubber", "flash",
    "evaporator", "reactor", "fermentor", "seed-train", "digester", "aeration", "membrane", "centrifuge", "filter",
    "clarifier", "sieve", "dryer", "cooling-tower", "boiler", "chiller", "water-package", "package", "unknown",
]


class SheetValue(BaseModel):
    """One value on the sheet, in the file's own unit (or the run's), under
    the ref that names it. `settable` is the run parameter a scenario may set
    to vary this value, when the run's parameters name one."""

    ref: str
    label: str
    value: bool | float | str | None = None
    unit: str = ""
    # On an input: whether the file or its engine's source gives the unit.
    unitBasis: UnitBasis | None = None
    group: SheetGroup
    note: str | None = None
    settable: str | None = None
    # On an input: what it would have to be, in words with its name, when the
    # record holds a value no unit of its class can have.
    impossible: str | None = None
    # On a result: the ref of the one it says again in another unit, so a list
    # of results says the quantity once.
    again: str | None = None


class SheetReaction(BaseModel):
    """A reaction the file lists for a unit."""

    equation: str
    reactant: str | None = None
    conversion: float | None = None


class SheetFact(BaseModel):
    """A labelled statement in words."""

    label: str
    value: str


class SheetCosts(BaseModel):
    """A unit's cost totals, each the sum of its cost items (group `cost`)."""

    installed: SheetValue | None = None
    purchase: SheetValue | None = None


class UnitHeat(BaseModel):
    """The heat a unit exchanges, in kJ/hr, each way by itself and none of
    them negative: `taken` from the agents that heat it, `given` to the
    agents that cool it, and `passed` from one process stream to another
    with no agent between them. An agent the unit supplies to the site counts
    in none of the three."""

    taken: float = 0.0
    given: float = 0.0
    passed: float = 0.0


class SheetUnit(BaseModel):
    """A unit operation with every value the file states for it. `findings`
    are indexes into the sheet's findings; `connected` is false for a unit
    no stream touches. `duty` is the heat added to the process, positive
    when heat goes in; its note says how it was read. `heat` is what its
    utilities bring and take, apart, and null for a unit that exchanges
    none. `note` says what an id the file gives to two units leaves unknown
    of this one."""

    id: str
    type: str
    method: str | None = None
    symbol: SheetSymbol
    area: str
    values: list[SheetValue] = Field(default_factory=list)
    reactions: list[SheetReaction] = Field(default_factory=list)
    thermo: list[SheetFact] = Field(default_factory=list)
    costs: SheetCosts = Field(default_factory=SheetCosts)
    duty: SheetValue | None = None
    heat: UnitHeat | None = None
    connected: bool = True
    note: str | None = None
    findings: list[int] = Field(default_factory=list)


class SheetFraction(BaseModel):
    """One component of a stream, its fraction of the whole stream's mass
    or amount; a fraction the file does not state is null."""

    component: str
    phase: str | None = None
    massFraction: float | None = None
    molFraction: float | None = None


SheetStreamRole = Literal["internal", "feed", "product", "unresolved"]


class SheetStream(BaseModel):
    """A stream. `key` is its id, or `#<index>` in the file's list when the
    id is empty or repeated. `unresolved` says, in words, which unit it names
    that the file does not list. `suppliedBy` is the unit whose utility loop
    a stream with no source is drawn from. `density` is the phase the
    stream's own volume speaks for, stated only where it contradicts the one
    in `phases`."""

    model_config = ConfigDict(populate_by_name=True)

    key: str
    id: str
    name: str | None = None
    source: str | None = Field(default=None, alias="from")
    sink: str | None = Field(default=None, alias="to")
    role: SheetStreamRole
    phases: list[str] = Field(default_factory=list)
    values: list[SheetValue] = Field(default_factory=list)
    composition: list[SheetFraction] = Field(default_factory=list)
    compositionBasis: Literal["mass", "mol"] | None = None
    unresolved: str | None = None
    suppliedBy: str | None = None
    density: Literal["gas", "liquid"] | None = None
    findings: list[int] = Field(default_factory=list)


class SheetArea(BaseModel):
    """A group of units openFerment draws together. The file names no areas:
    `basis` says whether the units' tags place them, their connections do, or
    nothing does."""

    id: str
    label: str
    basis: Literal["tags", "connections", "none"]
    basisWords: str
    unitIds: list[str] = Field(default_factory=list)
    leading: list[str] = Field(default_factory=list)


class SheetRecycle(BaseModel):
    """Units each reachable from the others: a loop, or loops that share a
    unit. `closing` are the streams that return, read left to right."""

    id: str
    closing: list[str] = Field(default_factory=list)
    unitIds: list[str] = Field(default_factory=list)
    streamKeys: list[str] = Field(default_factory=list)


class SheetRoute(BaseModel):
    """The way from the feedstock to the product through the widest flow."""

    unitIds: list[str] = Field(default_factory=list)
    streamKeys: list[str] = Field(default_factory=list)
    words: str


class SheetComponent(BaseModel):
    """A chemical the file lists."""

    id: str
    formula: str | None = None
    registryId: str | None = None
    molarMass: float | None = None


class SheetFinding(BaseModel):
    """A validator's finding, placed on the units and streams its words name,
    or the sheet's own (`INPUT-LIMITS`): an input the record holds at a value
    no unit of its class can have."""

    severity: str
    status: str
    checkId: str
    message: str
    unitIds: list[str] = Field(default_factory=list)
    streamKeys: list[str] = Field(default_factory=list)


# The heating and cooling loops of a sheet (engine/sheet_loops.py).


class LoopUser(BaseModel):
    """A unit that draws on a loop. `duty` is the utility value the file
    writes on it, under its own ref; `share` its part of the loop's counted
    load, null for a unit the supplier's total leaves out (`counted` false,
    `words` saying so); `flow` the agent it circulates, where the record
    gives the loop's flow back. A unit that `saves` passes heat between the
    plant's own streams: its duty is taken off the load, and it has no
    share and no flow. So does one whose duty runs the other way from the
    loop's other users, its `words` saying so. A unit that puts the agent
    itself into the process sends none back (`returns` false)."""

    unitId: str
    duty: SheetValue
    share: float | None = None
    flow: SheetValue | None = None
    counted: bool = True
    saves: bool = False
    returns: bool = True
    words: str | None = None


class UtilityLoop(BaseModel):
    """One heating or cooling agent of the file with the unit that supplies
    it and the units that draw on it, largest first. The supplier sends the
    agent out at `supply` and each user returns it at `return`. The file
    writes duties on units and draws no pipe, so `words` say how each number
    was read and `limits` what the file leaves open. `closes` is true when
    the counted users add up to the total the file writes on the supplier."""

    model_config = ConfigDict(populate_by_name=True)

    id: str
    label: str
    kind: Literal["cooling", "heating"]
    supplier: str | None = None
    supplierWords: str
    users: list[LoopUser] = Field(default_factory=list)
    load: SheetValue | None = None
    supply: SheetValue | None = None
    returned: SheetValue | None = Field(default=None, alias="return")
    flow: SheetValue | None = None
    closes: bool
    words: str
    limits: list[str] = Field(default_factory=list)


class FlowsheetSheet(BaseModel):
    """GET /api/flowsheets/{id}/sheet: a kept record as the workspace draws
    and reads it. `runId`, `plant`, `scenarioId`, `provenance` and `results`
    are the run's, null and empty for a file no run wrote."""

    recordId: str
    title: str
    origin: SFFOrigin
    source: str
    runId: str | None = None
    plant: str | None = None
    configuration: str | None = None
    scenarioId: str | None = None
    scenarioTitle: str | None = None
    provenance: Provenance | None = None
    simulator: str | None = None
    sffVersion: str | None = None
    valid: bool
    runnable: bool
    notRunnable: str | None = None
    units: list[SheetUnit] = Field(default_factory=list)
    streams: list[SheetStream] = Field(default_factory=list)
    areas: list[SheetArea] = Field(default_factory=list)
    recycles: list[SheetRecycle] = Field(default_factory=list)
    loops: list[UtilityLoop] = Field(default_factory=list)
    mainRoute: SheetRoute | None = None
    components: list[SheetComponent] = Field(default_factory=list)
    findings: list[SheetFinding] = Field(default_factory=list)
    results: list[SheetValue] = Field(default_factory=list)


class TraceEquation(BaseModel):
    """A relation recomputed from the record's own numbers: in symbols, with
    the numbers put in, and how far its result stands from the recorded
    value (`residual`, a share of it)."""

    text: str
    substituted: str
    result: float
    resultUnit: str
    residual: float
    check: str


class TraceAlternate(BaseModel):
    """A second, independent way to the same value, held against it."""

    text: str
    substituted: str
    result: float
    resultUnit: str
    residual: float
    words: str = ""


class TraceContributor(BaseModel):
    """One operand. `n` numbers it when `target` places it on the sheet."""

    n: int | None = None
    label: str
    value: bool | float | str | None = None
    unit: str = ""
    ref: str | None = None
    target: str | None = None
    origin: Origin | None = None
    source: str


class TraceGap(BaseModel):
    """What the record does not hold, and a query to look for it with."""

    words: str
    query: str


class TraceUse(BaseModel):
    """A value whose own trace names this one."""

    ref: str
    label: str


class TraceSettable(BaseModel):
    """A run parameter a scenario may set. `relation` is `input` when the
    traced value rests on it by a verified step or it is the parameter
    itself, `same-unit` when it only stands on the same unit or stream."""

    key: str
    label: str
    value: float | str | None = None
    unit: str = ""
    ref: str | None = None
    relation: Literal["input", "same-unit"]


class ShareOf(BaseModel):
    """The whole a share is taken of. `ref` is null when no value of the
    sheet states the whole."""

    ref: str | None = None
    label: str
    value: float
    unit: str = ""


class TraceShare(BaseModel):
    """The part one unit's value has in a whole: its utility or duty in the
    loop's load, its cost in the plant's sum."""

    of: ShareOf
    share: float
    words: str


class ValueTrace(BaseModel):
    """GET /api/flowsheets/{id}/trace: where a value comes from. `standing`
    is `derived` only when `equation` closes on the recorded value to one
    part in a thousand; `solved` when a run's solution gave it; `given` when
    it is an input or a statement of the file; `recorded` when the file
    states it and nothing here reproduces it, `ends` saying why."""

    ref: str
    label: str
    value: bool | float | str | None = None
    unit: str = ""
    target: str | None = None
    standing: Literal["derived", "recorded", "solved", "given"]
    words: str
    equation: TraceEquation | None = None
    contributors: list[TraceContributor] = Field(default_factory=list)
    alternates: list[TraceAlternate] = Field(default_factory=list)
    basis: list[SheetFact] = Field(default_factory=list)
    ends: str | None = None
    gap: TraceGap | None = None
    usedBy: list[TraceUse] = Field(default_factory=list)
    settable: list[TraceSettable] = Field(default_factory=list)
    share: TraceShare | None = None


class ProbeEnd(BaseModel):
    """One end of a probe: what was named, and the unit or stream it stands on."""

    ref: str
    label: str
    target: str | None = None


class ProbePath(BaseModel):
    """One way along the streams, in the direction they run."""

    direction: Literal["a-to-b", "b-to-a"]
    unitIds: list[str] = Field(default_factory=list)
    streamKeys: list[str] = Field(default_factory=list)
    words: str


class ProbeQuantity(BaseModel):
    """One quantity of a branch, on the basis both branches share."""

    label: str
    value: float | None = None
    unit: str = ""
    ref: str | None = None


class ProbeBranch(BaseModel):
    """One of two parallel branches between the split and the junction."""

    ref: str
    label: str
    streamKeys: list[str] = Field(default_factory=list)
    quantities: list[ProbeQuantity] = Field(default_factory=list)


class ProbeShared(BaseModel):
    """Something both ends rest on: a utility agent, a value the run set, or
    a feed. Two equal numbers are never one."""

    label: str
    value: bool | float | str | None = None
    unit: str = ""
    ref: str | None = None
    kind: Literal["utility", "input", "supply"]
    words: str


class ProbeFollowUp(BaseModel):
    """A question that may follow, both ends kept."""

    id: Literal["rejoin", "shared-assumption", "compare-branches", "reverse", "first-common-supply", "why-no-path"]
    label: str


class ProbeLoop(BaseModel):
    """The heating or cooling loop both ends stand on."""

    id: str
    label: str
    words: str


class ProbeResult(BaseModel):
    """GET /api/flowsheets/{id}/probe: how two things on the sheet relate, as
    far as the record shows. `limits` says what the search could not see."""

    a: ProbeEnd
    b: ProbeEnd
    relation: Literal["series", "recycle", "parallel", "shared", "none", "same"]
    title: str
    words: str
    paths: list[ProbePath] = Field(default_factory=list)
    split: str | None = None
    join: str | None = None
    branches: list[ProbeBranch] = Field(default_factory=list)
    branchWords: str | None = None
    shared: list[ProbeShared] = Field(default_factory=list)
    limits: list[str] = Field(default_factory=list)
    noPath: Literal["disconnected", "missing-data"] | None = None
    followUps: list[ProbeFollowUp] = Field(default_factory=list)
    loop: ProbeLoop | None = None


# Whether one thing affected one value of a run (engine/sheet_influence.py).

InfluenceStanding = Literal["demonstrated", "used", "connected", "excluded", "unknown"]


class InfluenceEnd(BaseModel):
    """What is asked about (`of`), or the value it is asked of (`on`). `value`
    is null for a thing with no one value: a unit, a stream, a context record,
    a general reference, a chemical."""

    ref: str
    label: str
    value: bool | float | str | None = None
    unit: str = ""


class InfluenceQuantity(BaseModel):
    """A value with its unit, as one run holds it."""

    value: bool | float | str | None = None
    unit: str = ""


class InfluenceRun(BaseModel):
    """One run of a demonstration: what it set the input to and what it gave
    for the value asked of. `against` names the run it is set beside and
    `change` is what it gave minus what that run gave; both are null for the
    run the others are set beside."""

    runId: str
    recordId: str | None = None
    title: str
    setTo: InfluenceQuantity
    gave: InfluenceQuantity
    against: str | None = None
    change: InfluenceQuantity | None = None


class InfluenceStep(BaseModel):
    """One rung of the answer. `connected`: the streams, a loop or a trace
    lead from one to the other. `used`: the model read it for this value.
    `demonstrated`: two comparable runs differ in it alone. `standing` is
    `yes` or `no` when the record settles the rung and `unknown` when it
    does not."""

    kind: Literal["connected", "used", "demonstrated"]
    standing: Literal["yes", "no", "unknown"]
    words: str
    refs: list[str] = Field(default_factory=list)
    runs: list[InfluenceRun] = Field(default_factory=list)


class InfluenceTested(BaseModel):
    """What the runs of the last rung tried: `input`, the one input they differ
    in, whatever was asked about, and `runs`, the pair told in words, each with
    its value of that input and what it gave. `moved` is `yes` when the value
    asked of moved, `no` when it held still and `unknown` when the runs leave
    it open, with `leftOpen` for what leaves it so. `here` is where the open run stands: in that `pair`, in `another`
    pair of the same input, or `outside` them all, with `why`."""

    input: InfluenceEnd
    moved: Literal["yes", "no", "unknown"]
    leftOpen: str | None = None
    runs: list[InfluenceRun]
    here: Literal["pair", "another", "outside"]
    why: str | None = None


class InfluenceVerdict(BaseModel):
    """The furthest rung the record supports. `excluded` only when the record
    establishes that it had no part in the value."""

    standing: InfluenceStanding
    title: str
    words: str


class Influence(BaseModel):
    """GET /api/flowsheets/{id}/influence: whether one thing affected one
    value of a run, as far as the record shows. `steps` are always the three
    rungs in one order; `lastVerified` is the last step the record
    establishes and `missing` what would settle the next one. `tested` is what
    the comparable runs tried, null when no two can be set side by side."""

    of: InfluenceEnd
    on: InfluenceEnd
    verdict: InfluenceVerdict
    steps: list[InfluenceStep] = Field(default_factory=list)
    lastVerified: str
    missing: str | None = None
    tested: InfluenceTested | None = None


# ── Scales: a record looked at wider and closer (engine/scales.py) ───────
#
# One ladder of stops for one thing on a sheet, from the setting of the plant
# down to a molecule. A stop's `data` is what its view draws, one model a
# view, told apart by `view`. A stop whose record states no length has no
# span, and is a schematic.

ScalePathKey = Literal["site", "construction", "contents", "calculation"]
ScaleView = Literal["sheet", "fence", "map", "context", "atmosphere", "earth", "sun", "vessel", "internals", "wall",
                    "material", "stream", "constituent", "molecule", "calculation"]


class ScaleSpan(BaseModel):
    """How far across a stop is. `basis` says whose number it is: `recorded`
    by the file, `derived` from its numbers here, `defined` by a standard, or
    `stated` by a source the stop names: the one a person kept a context record
    from, or an open database's entry."""

    metres: float
    words: str
    basis: Literal["recorded", "derived", "defined", "stated"]


class ScaleFeature(BaseModel):
    """A size inside a stop, with its ref where the sheet holds the value."""

    key: str
    label: str
    metres: float
    ref: str | None = None
    words: str


class ScaleResolution(BaseModel):
    """The finest detail a stop's source carries."""

    metres: float
    words: str


class ScaleFact(BaseModel):
    """Something a stop states, its number written with its unit."""

    label: str
    value: str
    ref: str | None = None


class ScaleSaid(BaseModel):
    """A word or a count the record states, and the value it stands in."""

    value: str
    ref: str | None = None


class ScaleLength(BaseModel):
    """A length in metres beside the figure and the unit it is read from.
    `words` say how a length the file leaves without a unit got one."""

    metres: float
    value: float
    unit: str
    ref: str | None = None
    words: str | None = None


class ScaleVolume(BaseModel):
    """A volume the record states."""

    value: float
    unit: str
    ref: str | None = None
    metres3: float | None = None


class ScaleBody(BaseModel):
    """One shell drawn to scale: a column, a section of a divided one, a
    reactor. `length` runs along its axis; `trays` is how many tray spacings
    its height holds, with the clear heights under and over them, given where
    they give the recorded height back. `noSpacing` says in a few words why a
    body with counted stages has no `spacing`."""

    key: str
    label: str
    length: ScaleLength | None = None
    diameter: ScaleLength | None = None
    wall: ScaleLength | None = None
    spacing: ScaleLength | None = None
    noSpacing: str | None = None
    weir: ScaleLength | None = None
    above: ScaleLength | None = None
    below: ScaleLength | None = None
    trays: int | None = None
    stages: ScaleSaid | None = None
    trayType: ScaleSaid | None = None
    trayMaterial: ScaleSaid | None = None
    openArea: ScaleSaid | None = None


class ScaleNozzle(BaseModel):
    """A stream that enters or leaves a vessel. `end` is `top` or `bottom`
    where the record's numbers say which product it is, and `down` how far
    down the column a feed comes in, its feed stage over the theoretical
    stages, counted from the top. The record gives no nozzle an elevation or a
    bore."""

    ref: str
    label: str
    direction: Literal["in", "out"]
    phases: list[str] = Field(default_factory=list)
    end: Literal["top", "bottom"] | None = None
    down: float | None = None
    words: str | None = None


class VesselData(BaseModel):
    """What the construction views draw, the same for a vessel, its internals
    and its wall, so the three are one drawing."""

    view: Literal["vessel", "internals", "wall"]
    shape: Literal["column", "vessel", "exchanger", "other"]
    orientation: Literal["vertical", "horizontal"] | None = None
    bodies: list[ScaleBody] = Field(default_factory=list)
    material: ScaleSaid | None = None
    volume: ScaleVolume | None = None
    # The area the record states, the largest of several: an exchanger's is its heat transfer area. And its count of shells.
    area: ScaleSaid | None = None
    shells: ScaleSaid | None = None
    nozzles: list[ScaleNozzle] = Field(default_factory=list)


class ScaleMaterial(BaseModel):
    """A material the record names, and the part it names it for."""

    part: str
    name: str
    ref: str | None = None


class ScaleCrystal(BaseModel):
    """A typical crystal arrangement: the edge of its cubic cell and the
    places of its atoms, as fractions of the edge."""

    key: str
    cell: str
    element: str
    edge: float
    sites: list[list[float]]


class MaterialData(BaseModel):
    """The materials a unit is said to be built of, or, on a representative
    stop, the arrangement of atoms typical of one."""

    view: Literal["material"] = "material"
    materials: list[ScaleMaterial] = Field(default_factory=list)
    crystal: ScaleCrystal | None = None


class SheetData(BaseModel):
    """The sheet itself, by its counts."""

    view: Literal["sheet"] = "sheet"
    units: int
    streams: int
    areas: int


class FenceStream(BaseModel):
    """A stream with one end outside the plant."""

    ref: str
    label: str
    unitId: str | None = None
    # kg/hr as the file writes it, and its share of the mass on its side of the fence.
    mass: float | None = None
    unit: str = ""
    share: float | None = None
    words: str | None = None


class FenceUtility(BaseModel):
    """Power, fuel or steam: what crosses the fence, and what is made and
    used inside it (`within`). `refs` are the values it is added up from."""

    key: str
    label: str
    direction: Literal["in", "out", "within"]
    value: float
    unit: str
    refs: list[str] = Field(default_factory=list)
    words: str


class FenceClosure(BaseModel):
    """The mass entering the plant against the mass leaving it, added up here
    from the file's streams. `off` is their distance over the mass in, and
    `unitId` the unit most of it stands at, where one accounts for it."""

    massIn: float
    massOut: float
    unit: str
    off: float
    closes: bool
    unitId: str | None = None
    words: str


class FenceData(BaseModel):
    """What crosses the plant boundary on this record, largest first on each
    side. The record holds no plot plan, so the fence has no length."""

    view: Literal["fence"] = "fence"
    feeds: list[FenceStream] = Field(default_factory=list)
    products: list[FenceStream] = Field(default_factory=list)
    wastes: list[FenceStream] = Field(default_factory=list)
    # What the site's water centre sends out to feeds of the plant with no stream drawn between them; it crosses no fence.
    within: list[FenceStream] = Field(default_factory=list)
    utilities: list[FenceUtility] = Field(default_factory=list)
    closure: FenceClosure | None = None
    # The streams the file draws across the fence with no flow.
    still: list[str] = Field(default_factory=list)


class ScalePlace(BaseModel):
    """Where a stop is centred on Earth, and the context record that says so."""

    latitude: float
    longitude: float
    name: str
    contextId: str
    standing: Literal["verified", "assumed"]
    words: str


class ContextData(BaseModel):
    """A context record a person kept: a `map` where a place is known for it,
    a `context` card where none is."""

    view: Literal["map", "context"]
    record: ContextRecord
    place: ScalePlace | None = None


class ReferenceData(BaseModel):
    """A general reference: its key, the plant's place where a site is kept,
    and the outline a globe is drawn with."""

    view: Literal["atmosphere", "earth", "sun"]
    key: str
    place: ScalePlace | None = None
    outline: ScaleFact | None = None


class StreamPart(BaseModel):
    """One component of a stream. `structured` says whether a molecule can be
    drawn for it."""

    component: str
    ref: str | None = None
    massShare: float | None = None
    molShare: float | None = None
    phases: list[str] = Field(default_factory=list)
    structured: bool = False


class StreamOther(BaseModel):
    """Another stream of the same unit, to look into in its place."""

    ref: str
    label: str
    direction: Literal["in", "out"]


class StreamData(BaseModel):
    """A stream by its constituents on the basis the file states: those above
    `floor` of the whole, largest first, and the rest counted."""

    view: Literal["stream"] = "stream"
    ref: str
    label: str
    basis: Literal["mass", "mol"] | None = None
    floor: float
    parts: list[StreamPart] = Field(default_factory=list)
    rest: int = 0
    restShare: float = 0.0
    chosen: str | None = None
    others: list[StreamOther] = Field(default_factory=list)


class MoleculeAtom(BaseModel):
    """An atom of a structural formula, its place in lengths of a drawn bond
    from the middle of the drawing, with the hydrogens and the charge its
    label carries."""

    element: str
    x: float
    y: float
    hydrogens: int = 0
    charge: int = 0


class MoleculeBond(BaseModel):
    """A bond between two atoms by their places in the list; order 1.5 is an
    aromatic bond."""

    a: int
    b: int
    order: float


class ConstituentProperty(BaseModel):
    """A property of the pure constituent, with the method that gives it and
    the temperature it is given at, in K; null for one that has none, such as
    a boiling point."""

    key: str
    label: str
    value: float
    unit: str
    method: str
    temperature: float | None = None


class MolecularVolume(BaseModel):
    """The volume one molecule takes up in the pure liquid or solid, or one
    formula unit of a salt."""

    metres3: float
    words: str


class MolecularSize(BaseModel):
    """A length for a molecule or a formula unit: the edge of a cube of its
    volume."""

    metres: float
    words: str


class Constituent(BaseModel):
    """GET /api/flowsheets/{id}/constituent: one component of a record's file.
    `formula` and `molarMass` (g/mol) are the file's, and `registryId` is a CAS
    number, the file's or the one it was found by. The structure and the
    properties come from the `chemicals` and `thermo` data packages, for a
    name or a registry number whose formula and molar mass are the file's
    own; `missing` says in words what could not be given."""

    id: str
    name: str | None = None
    formula: str | None = None
    registryId: str | None = None
    molarMass: float | None = None
    smiles: str | None = None
    atoms: list[MoleculeAtom] = Field(default_factory=list)
    bonds: list[MoleculeBond] = Field(default_factory=list)
    drawnFrom: str
    properties: list[ConstituentProperty] = Field(default_factory=list)
    volumePerMolecule: MolecularVolume | None = None
    size: MolecularSize | None = None
    usedBy: str
    missing: list[str] = Field(default_factory=list)
    streamRef: str | None = None


class ConstituentData(BaseModel):
    """A constituent of a stream (`constituent`) and its molecule
    (`molecule`): the same reading of it, drawn at two sizes."""

    view: Literal["constituent", "molecule"]
    constituent: Constituent


class CalculationNode(BaseModel):
    """One value of a calculation: `text` is the relation that gives it, and
    `depth` its steps from the value asked about."""

    id: str
    ref: str | None = None
    label: str
    value: bool | float | str | None = None
    unit: str = ""
    target: str | None = None
    standing: Literal["derived", "recorded", "solved", "given", "listed"]
    text: str | None = None
    depth: int


class CalculationEdge(BaseModel):
    """One value entering another's relation, by their ids."""

    source: str
    target: str


class CalculationData(BaseModel):
    """A value's trace followed inward, each value once. `cut` is true when
    more stands behind the last values than is drawn."""

    view: Literal["calculation"] = "calculation"
    ref: str
    nodes: list[CalculationNode] = Field(default_factory=list)
    edges: list[CalculationEdge] = Field(default_factory=list)
    cut: bool = False


ScaleData = Annotated[
    SheetData | FenceData | ContextData | ReferenceData | VesselData | MaterialData | StreamData | ConstituentData | CalculationData,
    Field(discriminator="view")]


class ScaleStop(BaseModel):
    """One view of a ladder. `standing` says whose picture it is: this
    project's own `record`, a `context` record a person kept, a general
    `reference` independent of the project, or a `representative` structure
    typical of a material the record names. `ref` names it for a question of influence
    where the thing has a name; `parent` is the stop beside it on the way back
    to the sheet."""

    id: str
    path: ScalePathKey
    label: str
    direction: Literal["out", "here", "in"]
    view: ScaleView
    standing: Literal["record", "context", "reference", "representative"]
    ref: str | None = None
    span: ScaleSpan | None = None
    features: list[ScaleFeature] = Field(default_factory=list)
    resolution: ScaleResolution | None = None
    facts: list[ScaleFact] = Field(default_factory=list)
    source: str
    sourceUrl: str | None = None
    date: str | None = None
    scope: str | None = None
    words: str
    parent: str | None = None
    data: ScaleData


class ScalePath(BaseModel):
    """A question a ladder can follow."""

    key: ScalePathKey
    label: str
    question: str


class ScaleSkip(BaseModel):
    """What a ladder lacks for this focus, and why. The first entry of a path
    with no stop says why the path is closed."""

    path: ScalePathKey
    label: str
    why: str


class ScaleFocus(BaseModel):
    """What a ladder was asked for: a unit, a stream, an area, a loop or a
    value, by its ref."""

    ref: str
    label: str


class ScaleLadder(BaseModel):
    """GET /api/flowsheets/{id}/scales: the views that hold something for one
    thing on a sheet, or for the plant when nothing is named. `sited` is true
    when a person kept the plant's site as verified. `paths` are those with a
    stop, and `skipped` says what the record lacks."""

    recordId: str
    focus: ScaleFocus | None = None
    sited: bool = False
    paths: list[ScalePath] = Field(default_factory=list)
    stops: list[ScaleStop] = Field(default_factory=list)
    skipped: list[ScaleSkip] = Field(default_factory=list)


# ── Library plants (alpha 2.0, ADR-004; engine/library.py) ───────────────
#
# Every subpackage of the installed `biorefineries`, as discovery read it in
# the worker (workers/library_plants.py) and as `engine/library_shelf.json`
# holds it, regenerated by `pnpm library:discover`. A plant is run whole,
# built afresh, its parameters read back as `library-default` values.


class LibraryEntryParameter(BaseModel):
    """One parameter of a plant's entry point, as its signature states it."""

    name: str
    kind: str
    required: bool
    default: Any = None


class LibraryScenarioField(BaseModel):
    """One field of a ProcessModel's scenario, with the package's default."""

    name: str
    type: str | None = None
    default: Any = None


class LibraryCompat(BaseModel):
    """A change a plant needs to build under the pinned BioSTEAM, and why;
    stated in the basis of every run of the plant."""

    change: str
    why: str


class LibraryBuild(BaseModel):
    """Whether a plant built here in one configuration (None: its own), as
    the discovery command found when it built each: its units and whether a
    TEA prices it, or the package's own error."""

    configuration: str | None = None
    ok: bool
    units: int | None = None
    priced: bool | None = None
    error: str | None = None


class LibraryPlant(BaseModel):
    """One subpackage of the installed `biorefineries` (GET /api/library):
    a plant with an entry point, a package of subsystem factories alone, or
    one that offers neither; or one of openFerment's own flowsheets
    (`flowsheet`), composed from a package's factories by its recipe and run
    through the same adapter."""

    id: str
    module: str
    kind: Literal["plant", "subsystems", "none", "unimportable", "flowsheet"]
    # A composed flowsheet: the package it is composed from, its recipe
    # directory, and the configuration a run takes when it names none.
    composedFrom: str | None = None
    recipe: str | None = None
    defaultConfiguration: str | None = None
    title: str | None = None
    readme: str | None = None
    entry: str | None = None
    parameters: list[LibraryEntryParameter] = Field(default_factory=list)
    processModel: bool = False
    scenario: list[LibraryScenarioField] = Field(default_factory=list)
    requiresConfiguration: bool = False
    configurations: list[str] = Field(default_factory=list)
    configurationsFrom: str | None = None
    takesCache: bool = False
    # The package test's functions for this plant (one per configuration).
    tests: list[str] = Field(default_factory=list)
    testNames: dict[str, Any] | None = None
    compat: list[LibraryCompat] = Field(default_factory=list)
    factories: list[str] = Field(default_factory=list)
    error: str | None = None
    builds: list[LibraryBuild] = Field(default_factory=list)


class LibraryShelf(BaseModel):
    """What discovery read of the installed package, and when."""

    package: str
    simulator: str
    thermosteam: str
    testFile: str
    testTables: dict[str, Any] = Field(default_factory=dict)
    plants: list[LibraryPlant] = Field(default_factory=list)


class LibraryParameters(BaseModel):
    """A library plant's parameters as the package builds it
    (GET /api/library/{plant}/parameters): each as a ParameterSpec, its
    value read back with origin `library-default`, and how the plant's
    system, TEA, feedstock and product were found."""

    plant: str
    configuration: str | None = None
    scope: str
    found: dict[str, str] = Field(default_factory=dict)
    specs: list[ParameterSpec] = Field(default_factory=list)
    values: list[ParameterValue] = Field(default_factory=list)
    simulator: str
    package: str


ProcessJob = Literal["feed", "prepare", "pretreat", "hydrolyse", "ferment", "separate", "product", "coproduct", "supply"]


class PreviewDrawing(BaseModel):
    """The outline a drawing rule gives a unit whose record leaves it out
    (engine/drawings.py), in metres. `derived` names the sides the rule worked
    out, `refs` the recorded values it started from, and `words` says the rule.
    It is a picture's proportion: no run, scenario or record reads it."""

    family: Literal["vessel", "exchanger", "pump"]
    diameter: float
    length: float
    lying: bool
    derived: list[Literal["diameter", "length"]]
    tubes: int | None = None
    size: Literal["small", "middle", "large"] | None = None
    count: int = 1
    refs: list[str] = Field(default_factory=list)
    words: str


class PreviewSize(BaseModel):
    """The one body of a unit that a layout draws to size, in metres. A
    length the file leaves out is null. `lying` says that its length runs
    along the ground; null where the file states no way it stands. `drawing`
    is the outline a rule gives a unit whose record states none."""

    unitId: str
    label: str
    diameter: ScaleLength | None = None
    length: ScaleLength | None = None
    lying: bool | None = None
    count: int | None = None
    drawing: PreviewDrawing | None = None


class LibraryPreview(BaseModel):
    """GET /api/library/{plant}/preview: a library plant at the library's own
    values, drawn before any project (ADR-022). `building` while the first
    build is under way, with how long it has taken and how long one may take;
    `unavailable` with the reason in `words`. It is a cache of software output:
    no row, in no project, and no run reads it. `jobs` says in one word what
    each unit does, a reading by openFerment that no record states."""

    plant: str
    configuration: str | None = None
    status: Literal["ready", "building", "unavailable"]
    words: str
    package: str
    simulator: str
    changes: list[str] = Field(default_factory=list)
    builtAt: str | None = None
    forSeconds: float | None = None
    mayTakeSeconds: float | None = None
    sheet: FlowsheetSheet | None = None
    jobs: dict[str, ProcessJob] = Field(default_factory=dict)
    sizes: list[PreviewSize] = Field(default_factory=list)


class LibraryRunRequest(BaseModel):
    """POST /api/library/{plant}/run: the configuration (None: the plant's
    default, as the biosteam engine names it), the values set for the run,
    and who asks for the run. It holds these fields alone: a field it does
    not name is refused."""

    model_config = ConfigDict(extra="forbid")

    configuration: str | None = Field(default=None, max_length=40)
    # The values a person or a model sets, each a parameter's key and a typed
    # quantity in its unit with its origin (alpha 2.2 D2), checked and
    # converted as the biosteam engine's own run checks and converts them
    # (engine/biosteam.py `run_plant`).
    inputs: list[EngineInput] = Field(default_factory=list)
    by: str = Field(default="", max_length=200)


# ── engine runs (execution prompt §7.4; engine/runs.py) ─────────────────

RunStatus = Literal["done", "refused"]


class RunSFF(BaseModel):
    """The SFF file a run wrote: its flowsheet record and what the toolkit
    said of it."""

    recordId: str
    valid: bool
    score: float | None = None
    # The tags the file earns.
    tags: list[str] = Field(default_factory=list)


# The most diagnostics one run keeps, and the longest name each may have (an
# output's longest, engine/contract.py MAX_OUTPUT_NAME).
MAX_DIAGNOSTICS = 50
MAX_DIAGNOSTIC_NAME = 200


class RunDiagnostic(BaseModel):
    """A value a run's computation reports about itself, the time it took or
    the iterations it made, as a contract engine's worker answers it beside
    its outputs (docs/api/workers.md, `run`): a name, a finite number or
    words, and a unit. The run keeps it beside its outputs; its artifact,
    its replay and every reader of `outputs.values` leave it out, so a
    replay compares the outputs alone."""

    name: str = Field(min_length=1, max_length=MAX_DIAGNOSTIC_NAME)
    value: float | str
    unit: str

    @field_validator("value", mode="before")
    @classmethod
    def _finite_number_or_words(cls, v: Any) -> Any:
        if isinstance(v, bool):
            raise ValueError("a diagnostic's value is a finite number or words; a boolean is refused")
        if isinstance(v, float) and not math.isfinite(v):
            raise ValueError("a diagnostic's number is finite")
        if isinstance(v, int) and not float_holds(v):
            raise ValueError("a diagnostic's number is finite, inside a float's range")
        return v


class EngineRun(BaseModel):
    """One engine run in a project: a row of `runs` (GET /api/runs)."""

    # Its computation's id: the artifact id of its basis.
    id: str
    # The engine that ran it (docs/api/engines.md), the `runs.engine` column's
    # value; a row kept before engines were registered was BioSTEAM's.
    engine: str = "biosteam"
    # What the engine ran: a plant or flowsheet for BioSTEAM, one of the
    # engine's things for any other.
    plant: str
    configuration: str | None = None
    status: RunStatus
    tool: str
    toolVersion: str
    inputs: list[RunInput]
    # The artifact's, computed on its basis; None for a refused run.
    provenance: Provenance | None = None
    artifactId: str | None = None
    # `values`, each output a typed quantity whose origin is the run's
    # artifact (engine/runs.py `values_of`); a library run's price, a
    # flowsheet's own outputs and how the package's test held it beside them.
    outputs: dict[str, Any] = Field(default_factory=dict)
    versions: dict[str, str] = Field(default_factory=dict)
    sff: RunSFF | None = None
    # Why no SFF file could be written, in the toolkit's or the worker's words.
    sffRefused: str | None = None
    # The plant's own words, for a refused run.
    refused: str | None = None
    # The study scenario that asked for it first (studies/scenarios.py).
    scenarioId: str | None = None
    by: str
    at: str
    durationMs: int | None = None
    # What its computation reported about itself (the time it took, the
    # iterations it made), as its engine's worker answered it beside the
    # outputs, kept from the computation that made the row. They stand on
    # the run beside its outputs, and a replay compares the outputs alone.
    # Empty for a run whose engine reports none, the core's three among them.
    diagnostics: list[RunDiagnostic] = Field(default_factory=list)


class RunReport(BaseModel):
    """GET /api/runs/{id}: a run with its computation, its SFF record, and
    its parameters as the parameter panel reads them (each value the run's,
    with its origin; None for a refused run)."""

    run: EngineRun
    artifact: Artifact | None = None
    flowsheet: SFFFlowsheet | None = None
    parameters: ParamScope | None = None


# ── engines (alpha 2.2 stage B; docs/api/engines.md, ADR-015) ──────────
# The shapes an engine's things, parameters and run values have, and what the
# service says of each engine it found. A number travels only inside a
# Quantity, with its origin (ADR-006).

ENGINE_NAME = r"^[a-z][a-z0-9-]{0,39}$"
ENGINE_NAME_MAX = 40
THING_ID = r"^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$"
# The longest name a thing's configuration may have, at every door: the
# route, the tools and the thing's own list.
CONFIGURATION_MAX = 80
ConfigurationName = Annotated[str, Field(min_length=1, max_length=CONFIGURATION_MAX)]
# The longest words a thing may give one of its configurations
# (`EngineThing.configurationTitles`): an output's or a diagnostic's longest name.
CONFIGURATION_TITLE_MAX = MAX_DIAGNOSTIC_NAME
ConfigurationTitle = Annotated[str, Field(min_length=1, max_length=CONFIGURATION_TITLE_MAX)]
# What a thing's default may rest on (`EngineParameter.origin`): a package's
# own value or a stated convention, and for a thing the project holds, a
# record, an artifact or a person's typed value. A model's estimate reaches a
# run as a value the run sets (ADR-006); a default rests on one of these five.
DEFAULT_ORIGINS = ("library-default", "convention", "record", "artifact", "person-assumption")
# The source-rule entry a default's origin stands for, when a parameter names
# no rule of its own; a record's names the field it binds from
# (`record:<field id>`), which only the parameter can say.
RULE_OF_ORIGIN = {"library-default": "library-default", "convention": "convention", "artifact": "artifact",
                  "person-assumption": "assumption"}


class EnginePrecision(BaseModel):
    """How near a replayed output must come to the run's: within
    `atol + rtol·|stored|`."""

    rtol: float = Field(ge=0)
    atol: float = Field(ge=0)


class EngineThing(BaseModel):
    """One thing an engine can run, with the configurations it runs in and,
    where the engine gives them, the words a person reads for each."""

    id: str = Field(pattern=THING_ID)
    title: str
    kind: str | None = None
    # [] when the thing takes no configuration; each name at most
    # CONFIGURATION_MAX characters.
    configurations: list[ConfigurationName] = Field(default_factory=list)
    defaultConfiguration: str | None = None
    # Words a person reads for a configuration, by its name (the kinetics
    # engine's: the kind of artifact the configuration names and when the
    # project kept it). {} when the engine gives none, left out or null, and a
    # configuration with no title is read by its name. A run, its basis, its
    # id and its replay name a configuration by its name alone.
    configurationTitles: dict[str, ConfigurationTitle] = Field(default_factory=dict, description=(
        "Words a person reads for a configuration, by its name: each key one of `configurations`, each title 1 to "
        f"{CONFIGURATION_TITLE_MAX} characters. A configuration with no title is read by its name; `{{}}` when the "
        "engine gives none."))
    precision: EnginePrecision

    @field_validator("configurationTitles", mode="before")
    @classmethod
    def _null_titles_none(cls, v: Any) -> Any:
        # A worker may answer null for "none", as it answers a thing's
        # defaultConfiguration: it reads as a thing that titles none.
        return {} if v is None else v

    @model_validator(mode="after")
    def _default_is_one_of_them(self) -> "EngineThing":
        if self.defaultConfiguration is not None and self.defaultConfiguration not in self.configurations:
            raise ValueError(f"{self.id}'s default configuration {self.defaultConfiguration!r} is not one of its own")
        return self

    @model_validator(mode="after")
    def _each_title_names_one_of_them(self) -> "EngineThing":
        stray = [c for c in self.configurationTitles if c not in self.configurations]
        if stray:
            held = ", ".join(map(repr, self.configurations))
            raise ValueError(f"{self.id}'s configurationTitles name {', '.join(map(repr, stray))}, and "
                             + (f"each title names one of its configurations: {held}" if held else
                                "it takes no configuration to title"))
        blank = [c for c, words in self.configurationTitles.items() if not words.strip()]
        if blank:
            raise ValueError(f"{self.id}'s title for {', '.join(map(repr, blank))} is blank: a title is words a "
                             "person reads")
        return self


class EngineParameter(ParameterSpec):
    """One parameter a thing takes: a `ParameterSpec` (the panel's shape,
    its bounds with their written reason) with its default value and where
    the default comes from, `library-default` naming the package it was read
    from or a `convention` saying what the setting is. A thing the project
    holds (the train engine's trains) has defaults the project holds too: a
    `record` naming the records that bound it, an `artifact` naming the
    run, simulation or design it was read from, or a `person-assumption`
    naming the person who typed it into the thing. A parameter with no
    default has `value` and `origin` null: a run sets it, the engine binds it
    from what the project holds (the kinetics engine binds a family's
    parameter from the project's records), or the thing fills it itself when
    a run leaves it unset, which its `note` then says with the reason (the
    train engine's: a value the unit's class decides at run time, a component
    the inlet does not carry, a split left to the class). A run that leaves
    unset a parameter none of these gives is refused in words, keeping
    nothing. The panel's fields an
    engine may leave unset default here; `sourceRule` is the rule entry the
    origin's kind stands for (`assumption` for a person's), and `assumption`
    (a run's value) for a parameter with no default; a record's default
    names its field in the rule (`record:<field id>`)."""

    key: str = Field(min_length=1, max_length=200)
    symbol: str = ""
    gloss: str = ""
    dimension: str = ""
    group: str = "parameters"
    sourceRule: list[str] = Field(default_factory=list)
    # The default a run uses when it sets none; null for a parameter with no default.
    value: float | str | None
    # Where the default comes from; null exactly when there is no default.
    origin: Origin | None

    @model_validator(mode="before")
    @classmethod
    def _rule_from_origin(cls, data: Any) -> Any:
        if isinstance(data, dict):
            origin = data.get("origin")
            kind = origin.get("kind") if isinstance(origin, dict) else getattr(origin, "kind", None)
            if kind is not None and kind not in DEFAULT_ORIGINS:
                raise ValueError(f"{data.get('key')}'s default names the origin {kind}, and a default's origin is a "
                                 "library-default, a convention, a record, an artifact or a person's assumption")
            if not data.get("sourceRule"):
                if kind == "record":
                    raise ValueError(f"{data.get('key')}'s default is a record's: its sourceRule names the field it "
                                     "binds from (record:<field id>)")
                data = {**data, "sourceRule": [RULE_OF_ORIGIN[kind]] if kind else ["assumption"]}
        return data

    @model_validator(mode="after")
    def _default_has_its_origin(self) -> "EngineParameter":
        if (self.value is None) != (self.origin is None):
            raise ValueError(f"{self.key}: a default carries its origin, and a parameter with no default has value "
                             "and origin null")
        if self.origin is not None and self.origin.kind == "convention" and not (self.origin.note or "").strip():
            raise ValueError(f"{self.key}'s convention says what it is (note)")
        if self.choices is not None and self.value is not None and self.value not in self.choices:
            raise ValueError(f"{self.key}'s default {self.value!r} is none of its choices")
        return self


class EngineRunRequest(BaseModel):
    """POST /api/engines/{name}/run: one thing, in one configuration, with
    the values a person or a model sets, and nothing beside: a field it does
    not name, a stray number among them, is refused."""

    model_config = ConfigDict(extra="forbid")

    thing: str = Field(min_length=1, max_length=80)
    configuration: str | None = Field(default=None, max_length=CONFIGURATION_MAX)
    inputs: list[EngineInput] = Field(default_factory=list)
    by: str = ""


class EngineCheck(BaseModel):
    """One conformance check (docs/api/engines.md, Conformance)."""

    number: int
    check: str
    ok: bool
    said: str


class EngineConformance(BaseModel):
    """An engine's last conformance verdict, at the version it was checked."""

    engine: str
    version: str
    ok: bool
    checks: list[EngineCheck]
    by: str
    at: str


class Refusal(BaseModel):
    """The body of a refusal the service answers in words: a 404 for what is
    not here, a 422 for what cannot be run, a 503 for an engine or a worker
    that cannot answer (the engine routes declare each)."""

    detail: str


class Health(BaseModel):
    """GET /api/health: the service answering, the plan route's models
    (the first a Postdoc answer starts on, and those it falls back to, in
    order), and whether it holds a key, so a page can say the service is up
    with no key to call a model with."""

    ok: bool
    service: str
    model: str
    fallbackModel: str
    hasKey: bool


class EngineInfo(BaseModel):
    """GET /api/engines: one engine as the service found it."""

    name: str
    # The entry point the object was loaded from, `package.module:ENGINE`.
    entryPoint: str
    version: dict[str, str] = Field(default_factory=dict)
    # The worker's dotted module, or None for an engine computing in the
    # service's process (kinetics), and the worker's state.
    worker: str | None = None
    workerStatus: str = "cold"
    heavy: list[str] = Field(default_factory=list)
    things: list[EngineThing] = Field(default_factory=list)
    # What the engine's things are, in words, for an engine every one of
    # whose things is a project's own (the train engine's: a project's
    # trains); None for any other. A project holding none of them lists no
    # thing, and these words say what one would be.
    thingsAre: str | None = None
    conformance: EngineConformance | None = None
    # Why the engine cannot be used, in words: it failed to load, or a
    # declared method failed. The service runs on without it.
    error: str | None = None


# ── studies (execution prompt §7.2, §9.1 step 5; studies/) ──────────────


class ScenarioValue(BaseModel):
    """One value a scenario sets on its plant: the parameter's key, and the
    value as a quantity whose origin is a named person's assumption, a
    model's estimate (ADR-006), or a reading a person deposited at the bench
    (a `measurement`: `{"kind": "measurement", "ref": "<deposition id>/<entry
    id>"}`, its value and unit the reading's own, which the service looks up
    in the project's depositions, filling the reading's time and its
    depositor where the value leaves them out, measurements.py)."""

    key: str
    quantity: Quantity

    @field_validator("quantity", mode="wrap")
    @classmethod
    def _a_reading_may_wait_for_its_time(cls, value: Any, handler: Any, info: ValidationInfo) -> Any:
        return _reading_may_wait(value, handler, info)

    @model_validator(mode="after")
    def _a_value_set_for_a_run(self) -> "ScenarioValue":
        q = self.quantity
        if q.origin is None or q.origin.kind not in ("person-assumption", "model-estimate", "measurement"):
            raise ValueError(f"{self.key}: a scenario's value is a person's assumption or a model's estimate, or a "
                             "deposition's reading, and names which (quantity.origin)")
        if q.origin.kind != "measurement" and not (q.origin.at or "").strip():
            raise ValueError(f"{self.key}: a scenario's value says when it was set (quantity.origin.at)")
        if isinstance(q.value, bool) or not isinstance(q.value, (int, float)) or not math.isfinite(float(q.value)):
            raise ValueError(f"{self.key}: a scenario's value is a finite number")
        if q.low is not None or q.high is not None:
            raise ValueError(f"{self.key}: an engine run sets one value per parameter; a range is for sampling")
        return self


class DepositionReading(BaseModel):
    """GET /api/depositions/readings: one reading a run may take as a
    measurement (measurements.py): an entry of one of the project's
    depositions that a person confirmed and that stands for its measure,
    with the runbook and the measure it was recorded against, the person
    who deposited it and the time it was taken. Asked with a unit, a reading
    whose unit is that unit or converts into it, its value in that unit
    beside its own. A scenario's value names it as `{"value": value, "unit":
    unit, "origin": {"kind": "measurement", "ref": ref}}`."""

    # What a measurement names: `<deposition id>/<entry id>`.
    ref: str
    depositionId: str
    entryId: str
    # The runbook the deposition tests, and its title as the project keeps it.
    runbookId: str | None = None
    runbook: str | None = None
    # The measure of the runbook's schema the reading is of, and its label.
    measureId: str
    measure: str | None = None
    # The reading's own value and unit, as the bench kept them.
    value: float
    unit: str
    # The time it was taken, and the person who deposited it (the deposition row's maker).
    at: str
    by: str
    # Hours into the run for a reading in a series; None for a reading with no sample time.
    hours: float | None = None
    # Asked with a unit: the value in that unit (units.convert where the reading's own unit differs).
    inUnit: float | None = None
    # The conversion in words, as a run's basis writes it; None where the units are one.
    note: str | None = None


class ScenarioCreate(BaseModel):
    """POST /api/studies/scenarios."""

    title: str = Field(min_length=1, max_length=200)
    plant: str
    configuration: str | None = Field(default=None, max_length=40)
    values: list[ScenarioValue] = Field(default_factory=list)
    note: str | None = Field(default=None, max_length=2000)
    by: str = Field(default="", max_length=200)


class StudyScenario(BaseModel):
    """A study's scenario (GET /api/studies/scenarios/{id}): a plant, its
    configuration and the values it sets, and the engine runs made of it."""

    id: str
    kind: Literal["engine"] = "engine"
    title: str
    plant: str
    configuration: str | None = None
    values: list[ScenarioValue]
    note: str | None = None
    # The engine runs made of it, oldest first (engine/runs.py ids).
    runIds: list[str] = Field(default_factory=list)
    by: str
    at: str


# What became of a study scenario's run (studies/scenarios.py `run_state`).
ScenarioRunState = Literal["running", "done", "refused", "failed", "none"]


class ScenarioRunRead(BaseModel):
    """GET /api/studies/scenarios/{id}/run-state: what became of the
    scenario's run, as the service can say it now, for a page that asked for
    the run and lost the answer. It is this scenario's alone: a run of any
    other scenario stays out."""

    scenarioId: str
    # `running`: an ask for the run is under way in the service's process.
    # `done`: the project keeps the run. `refused`: the values were refused,
    # by the plant as it solved or before anything ran. `failed`: the last ask
    # this process saw failed and kept no run. `none`: the project keeps no
    # run of the scenario and none is under way.
    state: ScenarioRunState
    # The run the project keeps, done or the receipt of a refusal.
    runId: str | None = None
    # Why, for a refusal or a failure: the plant's words, or the error's type and words.
    words: str | None = None


class StudyRequest(BaseModel):
    """Who asks: a run of a scenario, a lock."""

    by: str = Field(default="", max_length=200)


class ComparisonCreate(BaseModel):
    """POST /api/studies/comparisons: the engine runs to set side by side, in
    the order the comparison reads them (the first is the one each change is
    reckoned from)."""

    title: str = Field(min_length=1, max_length=200)
    runIds: list[str] = Field(min_length=2, max_length=12)
    by: str = Field(default="", max_length=200)


class StudyComparison(BaseModel):
    """A comparison of engine runs: a row of `comparisons` under the id of
    the `study.comparison` artifact that computes it."""

    id: str
    title: str
    runIds: list[str]
    artifactId: str
    # The artifact's: the weakest of the runs' (ADR-006).
    provenance: Provenance
    by: str
    at: str


class ComparisonReport(BaseModel):
    """GET /api/studies/comparisons/{id}: the comparison and its artifact,
    whose output holds the runs, the rows and the values each run set."""

    comparison: StudyComparison
    artifact: Artifact


class PredictedOutput(BaseModel):
    """One output of an engine run a runbook predicts: its key (`values.<name>`
    of the run's outputs.values, for a run of any engine; for a library run
    `outputs.<key>` of a flowsheet's outputs or `price.<key>` of the price as
    well) and what the bench calls it."""

    model_config = ConfigDict(extra="forbid")

    output: str = Field(min_length=1, max_length=120)
    label: str = Field(min_length=1, max_length=200)


class RunbookCreate(BaseModel):
    """POST /api/studies/runbooks: a runbook predicting outputs of one engine
    run, each in the run's unit, measured at harvest."""

    title: str = Field(min_length=1, max_length=200)
    runId: str = Field(min_length=1, max_length=64)
    predict: list[PredictedOutput] = Field(min_length=1, max_length=24)
    by: str = Field(default="", max_length=200)


# ── What a project keeps of its pages (project_state.py; alpha 2.2 E.0b) ─
#
# Each kind of row a page writes through `PUT /api/state/{kind}/{id}`, in the
# shape the page's generated types give it (src/api/types.gen.ts, written
# from these models). A row keeps every field the page sent, those named here
# and any other (`extra="allow"`), and `GET /api/state` serves it as kept
# (`response_model_exclude_unset`, api.AS_KEPT): a field the page left out
# stays out of the answer. A field a row may leave out defaults to None or to
# an empty collection, so the generated type names it as one a row may lack.


class DepositionEntry(BaseModel):
    """One reading taken at the bench against a runbook's measure (the
    browser's `DepositionEntry`, src/lib/studies.ts): the words the operator
    said or typed (`raw`), the number read from them, and whether a person
    read it back. A correction is a new entry on the same measure, keeping
    the `at` of the reading it corrects and saying when it was typed
    (`correctedAt`)."""

    model_config = ConfigDict(extra="allow")

    id: str
    measureId: str
    stepId: str
    at: str
    value: float
    unit: str
    raw: str
    confirmed: bool
    correctedAt: str | None = None


class DepositionObservation(BaseModel):
    """Something the operator reported that fits no measure (one of a
    deposition's `observations`): the words kept as they were said,
    and a structured reading of them, None until a person adds one."""

    model_config = ConfigDict(extra="allow")

    id: str
    stepId: str
    at: str
    raw: str
    structured: str | None


class ReconciliationDelta(BaseModel):
    """One prediction of a runbook beside the reading that tests it, in the
    measure's unit, and the change in percent."""

    model_config = ConfigDict(extra="allow")

    predictionId: str
    predicted: float
    observed: float
    unit: str
    pctDelta: float


class Reconciliation(BaseModel):
    """A deposition's readings set beside the runbook's predictions (a
    deposition's `reconciliation`), made once and kept as it was made."""

    model_config = ConfigDict(extra="allow")

    at: str
    outcome: Literal["confirmed", "refuted", "inconclusive"]
    deltas: list[ReconciliationDelta]
    note: str


DepositionState = Literal["staged", "running", "closed"]


class Deposition(BaseModel):
    """The bench's record of a run against a runbook (the browser's
    `Deposition`, src/lib/studies.ts): its readings and observations,
    appended as they are taken, its state from staged to running to closed,
    and its reconciliation. A write to one the project keeps is held to what
    the bench does (`project_state.deposition_refusal`)."""

    model_config = ConfigDict(extra="allow")

    id: str
    runbookId: str
    # The protocol whose steps the bench walks; None for readings taken
    # against the runbook's measures alone.
    protocolId: str | None
    operatorId: str | None
    startedAt: str
    closedAt: str | None
    state: DepositionState
    entries: list[DepositionEntry]
    observations: list[DepositionObservation]
    reconciliation: Reconciliation | None
    # Hours into the run, by entry id: an entry with a time is a reading in a series.
    sampleTimes: dict[str, float] = Field(default_factory=dict)
    # What each measure's series is, by measure id, as a person named it.
    seriesRoles: dict[str, SeriesRole] = Field(default_factory=dict)


class MeasuredConditions(BaseModel):
    """What a measured value was true under: the protocol it was run under
    (None for readings taken with no protocol's steps), the scale and the
    strain the runbook names."""

    model_config = ConfigDict(extra="allow")

    protocolId: str | None
    scale: float
    strainId: str | None


class MeasuredEvidence(BaseModel):
    """A measured value a reconciliation released (the browser's
    `MeasuredEvidence`, src/lib/studies.ts): evidence about the run that
    produced it, kept with its conditions and the run's deviations, and
    linked to the prediction it tests."""

    model_config = ConfigDict(extra="allow")

    id: str
    depositionId: str
    runbookId: str
    productId: str | None
    predictionId: str
    label: str
    value: float
    unit: str
    provenance: Provenance
    conditions: MeasuredConditions
    deviations: list[str]
    # False while the operator has not read the value back.
    confirmed: bool
    at: str


class ProformaScenario(BaseModel):
    """A scenario a person made in Proforma (the browser's `Scenario`,
    src/lib/proforma.ts): the shelf flowsheet it runs (`modelId`), its name,
    whether it is pinned, and, on `custom_train_v1`, the kept vessel design
    and train run it is built from. A row an earlier page wrote keeps the
    fields it carried beside these, alpha 1.0's `dims`, `point` and
    `assumptions` among them."""

    model_config = ConfigDict(extra="allow")

    id: str
    modelId: str
    kind: Literal["biosteam"]
    name: str
    description: str
    product: str
    pinned: bool
    # The shelf flowsheet New scenario made it on (GET /api/proforma/shelf).
    flowsheetId: str | None = None
    # The newest run the page saw of it; None while it has none.
    lastRunId: str | None = None
    createdAt: str | None = None
    # What a scenario on `custom_train_v1` is built from, by artifact id: a
    # kept `fermos.vessel` design and a kept `pureos.train_run`.
    vessel: str | None = None
    trainRun: str | None = None


class TrainMade(BaseModel):
    """A train a person built in pureOS's Builder and saved (the browser
    reads it as `TrainMade`, src/lib/durable.ts): the train as data, when it
    was saved, and the name it was saved under."""

    model_config = ConfigDict(extra="allow")

    train: TrainSpec
    savedAt: str
    by: str


class RunbookLock(BaseModel):
    """A runbook's lock as the project keeps it: when its predictions and
    measures were frozen, and their digest (runbook_lock.py)."""

    lockedAt: str
    lockHash: str


class PinBox(BaseModel):
    """A part of a drawing, in the drawing's own coordinates."""

    x: float
    y: float
    w: float
    h: float


class PinCamera(BaseModel):
    """Where a sheet was looked at from: its offset and its scale, the size of
    the drawing they were taken over (`of`, which a window of another shape
    changes), whether the drawing was fitted `whole`, and the part of it in
    sight between the panels (`box`), which a canvas of another size shows
    again. A camera kept before `box` was has none."""

    x: float
    y: float
    k: float
    of: str | None = None
    whole: bool | None = None
    box: PinBox | None = None


class Pin(BaseModel):
    """Something a person kept from a flowsheet's sheet: a `pin` (what was
    pointed at, with the question it answers and a note) or a `view` (how the
    sheet was looked at: its lens, its area, its grouping, its utility loop,
    its camera). It names things by ref and copies no value: opening one reads
    the record again. `excerpt` holds words kept from an answer, whose turn it
    names."""

    id: str
    kind: Literal["pin", "view"]
    title: str = Field(min_length=1, max_length=300)
    question: str | None = None
    note: str | None = None
    flowsheetId: str = Field(min_length=1, max_length=200)
    runId: str | None = None
    refs: list[str]
    lens: str | None = None
    area: str | None = None
    grouped: bool | None = None
    # The utility loop its drawing showed, by its agent's id. A pin kept before
    # this field was leaves it out and names its loop by the bare ref
    # `loop:<id>` among its refs, which every pin on a loop still lists.
    loop: str | None = None
    camera: PinCamera | None = None
    trace: str | None = None
    probe: ProbePair | None = None
    # The record this one is set beside.
    compareTo: str | None = None
    conversationId: str | None = None
    turnId: str | None = None
    excerpt: str | None = None
    # Where an excerpt kept from a paper stands: its document and passage.
    documentId: str | None = None
    passageId: str | None = None
    by: str
    at: str


# What stands round a plant, as a person keeps it (project_state.py, kind
# `contexts`; read by engine/scales.py).

# The units a length is written in here, each in metres and exact by its
# definition: what a context record's span and a file's sizes are read with.
LENGTH_METRES: dict[str, float] = {"mm": 1e-3, "cm": 1e-2, "m": 1.0, "km": 1e3, "in": 0.0254, "ft": 0.3048, "mi": 1609.344}
ContextKind = Literal["site", "district", "city", "watershed", "weather", "region"]


class ContextSpan(BaseModel):
    """How far across a thing is, in a unit of length."""

    value: FiniteFloat = Field(gt=0)
    unit: str

    @field_validator("unit")
    @classmethod
    def _a_length(cls, v: str) -> str:
        if v not in LENGTH_METRES:
            raise ValueError(f"a span is a length in one of {', '.join(LENGTH_METRES)}, and this one names {v!r}")
        return v

    @model_validator(mode="after")
    def _on_earth(self) -> "ContextSpan":
        if self.metres > 5e7:
            raise ValueError("a span is a distance on Earth, and this one is longer than a way round it")
        return self

    @property
    def metres(self) -> float:
        return self.value * LENGTH_METRES[self.unit]


class ContextReading(BaseModel):
    """One number a context record's source states, with its unit and the
    time it speaks of (a month, a year, a span of years)."""

    label: str = Field(min_length=1, max_length=200)
    value: FiniteFloat
    unit: str = Field(min_length=1, max_length=40)
    period: str | None = Field(default=None, max_length=200)

    @field_validator("label", "unit")
    @classmethod
    def _said(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("a reading names what it is and its unit")
        return v.strip()


class SiteReference(BaseModel):
    """The reference site a study was started from, and the edition of the
    application's directory it was read in (ADR-021). The directory belongs to
    the page: the service keeps the two words and looks neither up."""

    site: str = Field(min_length=1, max_length=100, pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$")
    edition: str = Field(min_length=1, max_length=40, pattern=r"\S")


class ContextRecord(BaseModel):
    """Something that stands round a plant, as a person keeps it from a
    source they name: its site, a district, a city, a watershed, the weather,
    a region. `standing` is the person's word: `verified` when they checked
    it is this plant's, `assumed` when a study takes it for one. A person
    alone keeps one, and no run reads one."""

    id: str = Field(min_length=1, max_length=200)
    kind: ContextKind
    name: str = Field(min_length=1, max_length=200)
    span: ContextSpan | None = None
    # Degrees, north and east positive; both or neither.
    latitude: FiniteFloat | None = Field(default=None, ge=-90, le=90)
    longitude: FiniteFloat | None = Field(default=None, ge=-180, le=180)
    source: str = Field(min_length=1, max_length=1000)
    sourceUrl: str | None = Field(default=None, max_length=2000)
    # The date the source carries, as it writes it.
    date: str | None = Field(default=None, max_length=100)
    # The ground the record speaks for, in words.
    scope: str | None = Field(default=None, max_length=1000)
    readings: list[ContextReading] = Field(default_factory=list, max_length=60)
    note: str | None = Field(default=None, max_length=4000)
    standing: Literal["verified", "assumed"]
    # The reference site a study's own site was started from; left out for a place a person chose.
    reference: SiteReference | None = None
    by: str
    at: str

    @field_validator("name", "source", "by")
    @classmethod
    def _says_something(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("a context record has a name, names its source and says who kept it")
        return v

    @field_validator("sourceUrl")
    @classmethod
    def _a_web_address(cls, v: str | None) -> str | None:
        if v is not None and not re.match(r"^https?://[^\s/]+", v, re.IGNORECASE):
            raise ValueError("a source's address starts with http:// or https://")
        return v

    @model_validator(mode="after")
    def _a_place_has_both(self) -> "ContextRecord":
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("a place is a latitude and a longitude, and this record gives one of them")
        return self

    @model_validator(mode="after")
    def _a_site_alone_refers(self) -> "ContextRecord":
        if self.reference is not None and self.kind != "site":
            raise ValueError("a reference site belongs to the study's own site, and this record is of another kind")
        return self


class FigureQuestion(BaseModel):
    """A question a person raised beside a figure on the map (ADR-024): the
    page it was raised on, the figure by its key there, how the figure read
    at that moment, and the question in their words. It is a person's note,
    and no run reads one."""

    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1, max_length=200)
    # The reference site, or the good or the country, whose page it was raised on.
    subject: str = Field(min_length=1, max_length=200)
    figure: str = Field(min_length=1, max_length=600)
    # The address of the page, so the question opens where it stands.
    address: str = Field(min_length=1, max_length=1200, pattern=r"^#/")
    about: str = Field(min_length=1, max_length=2000)
    words: str = Field(min_length=1, max_length=4000)
    by: str
    at: str

    @field_validator("words", "by")
    @classmethod
    def _says_something(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("a question has words, and says who asks it")
        return v


class StudyPlace(BaseModel):
    """GET /api/places: where one project's study stands, from the site record
    a person kept in it (`ContextRecord`): the project, the record, its
    coordinates, whether a person verified the place or assumed it, and the
    reference site it was started from, with the questions the study keeps."""

    projectId: str
    projectName: str
    recordId: str
    name: str
    latitude: float
    longitude: float
    standing: Literal["verified", "assumed"]
    reference: SiteReference | None = None
    at: str
    questions: list[FigureQuestion] = Field(default_factory=list)


class RefusedRow(BaseModel):
    """A row the project keeps that does not read as its kind: the kind, the
    id the page wrote it under, and why, in words."""

    kind: str
    id: str
    why: str


class ProjectState(BaseModel):
    """GET /api/state: everything the project keeps of the work done in its
    pages, keyed as the page keeps it (src/lib/projectState.ts), each row read
    as its kind's model. A row that does not read is named in `refused` with
    why, and every other row is served beside it."""

    depositions: list[Deposition]
    measuredEvidence: list[MeasuredEvidence]
    # The runbooks a page adopted from a draft and those studies made; a
    # page's lock rides in runbookLocks.
    runbooks: list[Runbook]
    runbookLocks: dict[str, RunbookLock]
    # The parameter panel's overrides, by scope.
    overrides: dict[str, list[Override]]
    # The fermOS fits chosen for a scenario's inputs: scenario id, then input
    # key, then the fit's artifact id.
    fits: dict[str, dict[str, str]]
    scenarios: list[ProformaScenario]
    # The trains built in pureOS's Builder, by train id.
    trains: dict[str, TrainMade]
    # Postdoc's Live conversations, each served whole (postdoc/conversations.py).
    conversations: list[LiveConversation]
    # What people pinned on a flowsheet's sheet, and the views they saved.
    pins: list[Pin]
    # What stands round the plant, as a person keeps it.
    contexts: list[ContextRecord]
    # What a person asked beside a figure on the map.
    questions: list[FigureQuestion]
    # Who deposited each deposition, by id: its row's maker, which no page sends.
    depositedBy: dict[str, str]
    refused: list[RefusedRow]


class StateKept(BaseModel):
    """PUT /api/state/{kind}/{id}: the row the project keeps now, under its
    kind and id: as the page sent it, or, for a scope's overrides sent with
    the rows the page read, the scope as it holds once the write was laid on
    key by key, another page's keys among them (project_state.py)."""

    kind: str
    id: str
    value: Any


class StateTakenBack(BaseModel):
    """DELETE /api/state/{kind}/{id}: the row a person took back, by its kind
    and id; `removed` says the project holds no such row now."""

    kind: str
    id: str
    removed: bool


# ── A project's protocols (protocols.py; alpha 2.2 E.12a, ADR-017) ──────
#
# A protocol as the lab writes it, kept whole as a row of `protocols`
# (migration 0010) and served whole: its own fields, written when it is made,
# and its versions, each kept as it was kept and never replaced. Its numbers
# are what the protocol says, written for its base batch (an amount, a stock's
# concentration, a timer, the minutes a run takes); a material that rests on a
# record names the record by its id.

ProtocolCategory = Literal["media", "culture", "analytics", "harvest", "fermentation", "sop"]
# How a material's amount moves when the batch is scaled: with the batch's
# volume, with the biomass, or not at all.
ScalingClass = Literal["per_batch_volume", "fixed", "per_unit_biomass"]
# A protocol's id, a version's and a step's: a letter or a digit first, then
# letters, digits, '.', '_' or '-'. Practice names a step as
# "<protocol>:<step>", so neither holds a colon.
PROTOCOL_ID = r"^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$"
PART_ID = r"^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$"
# A step's placeholders: a material's amount at the batch's scale, and the
# volume of its stock that holds that amount (src/engine/scale.ts).
PLACEHOLDER = re.compile(r"\{\{(qty|stock):([^}]+)\}\}")


class MaterialStock(BaseModel):
    """The stock solution a material is drawn from: how much of the material
    one of `unit` of stock holds, in the material's own unit."""

    conc: FiniteFloat = Field(gt=0)
    unit: str = Field(min_length=1, max_length=40)


class Material(BaseModel):
    """One material of a version, its amount written for the base batch."""

    name: str = Field(min_length=1, max_length=200)
    amount: FiniteFloat = Field(ge=0)
    unit: str = Field(max_length=40)
    scaling: ScalingClass
    # The increment an amount is rounded to at a scale, so a scaled amount
    # stays one the bench can measure; 0 rounds nothing.
    precision: FiniteFloat = Field(ge=0)
    stock: MaterialStock | None = None
    # The record the amount rests on, by its id.
    sourceRecordId: str | None = Field(default=None, max_length=120)

    @field_validator("name")
    @classmethod
    def _a_name_a_step_can_bind(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("a material has a name")
        if "{" in v or "}" in v:
            raise ValueError(f"a material's name is one a step binds with {{{{qty:name}}}}, and {v!r} holds a brace")
        return v


class Step(BaseModel):
    """One step of a version: what the person does, with `{{qty:<material>}}`
    where a material's amount stands and `{{stock:<material>}}` where the
    volume of its stock does, each at the batch's scale."""

    id: str = Field(pattern=PART_ID)
    text: str = Field(min_length=1, max_length=4000)
    timerSec: FiniteFloat | None = Field(default=None, gt=0)
    timerLabel: str | None = Field(default=None, max_length=200)
    # The checks the person ticks off within the step.
    multiCheck: list[str] = Field(default_factory=list, max_length=40)
    # Why the step is done as written.
    note: str | None = Field(default=None, max_length=2000)
    # The records and papers the step rests on, by id.
    refs: list[str] = Field(default_factory=list, max_length=40)
    # The skills a person needs to do the step, by their ids in the project's
    # skill catalogue, which a keep holds them to: Guild's matrix and the
    # run's gate read them (guild.step_skills).
    skills: list[str] = Field(default_factory=list, max_length=20)

    @field_validator("text")
    @classmethod
    def _says_something(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("a step says what the person does")
        return v

    @field_validator("skills", "refs")
    @classmethod
    def _ids(cls, v: list[str]) -> list[str]:
        return list(dict.fromkeys(s.strip() for s in v if s and s.strip()))


class BaseBatch(BaseModel):
    """The batch a version's amounts are written for: its size, its unit and
    what it is called."""

    value: FiniteFloat = Field(gt=0)
    unit: str = Field(min_length=1, max_length=40)
    label: str = Field(max_length=200)


class EstMinutes(BaseModel):
    """How long a run of the version takes, hands on and in all, in minutes."""

    active: FiniteFloat = Field(ge=0)
    total: FiniteFloat = Field(ge=0)


class ProtocolReference(BaseModel):
    """A paper or a record the version rests on, by id, with what it gives."""

    paperId: str | None = Field(default=None, max_length=120)
    recordId: str | None = Field(default=None, max_length=120)
    note: str | None = Field(default=None, max_length=2000)


class ProtocolVersion(BaseModel):
    """One version of a protocol, kept as it was kept: its base batch, its
    materials, equipment and safety notes, its steps, the minutes a run takes
    and what it rests on. The service writes who kept it (`by`) and when
    (`at`, ISO 8601 in UTC) over what a version sends."""

    version: str = Field(pattern=PART_ID)
    # What changed from the version before, in words.
    changelog: str | None = Field(default=None, max_length=4000)
    baseBatch: BaseBatch
    materials: list[Material] = Field(default_factory=list, max_length=200)
    equipment: list[str] = Field(default_factory=list, max_length=100)
    safety: list[str] = Field(default_factory=list, max_length=100)
    steps: list[Step] = Field(default_factory=list, max_length=500)
    estMinutes: EstMinutes
    references: list[ProtocolReference] = Field(default_factory=list, max_length=100)
    by: str = Field(default="", max_length=200)
    at: str = ""

    @model_validator(mode="after")
    def _its_steps_bind_its_materials(self) -> "ProtocolVersion":
        materials: dict[str, Material] = {}
        for m in self.materials:
            if m.name in materials:
                raise ValueError(f"version {self.version} names the material {m.name!r} twice")
            materials[m.name] = m
        seen: set[str] = set()
        for st in self.steps:
            if st.id in seen:
                raise ValueError(f"version {self.version} has two steps {st.id}")
            seen.add(st.id)
            for kind, name in PLACEHOLDER.findall(st.text):
                held = materials.get(name)
                if held is None:
                    raise ValueError(f"step {st.id} binds {name!r}, which is no material of version {self.version}")
                if kind == "stock" and held.stock is None:
                    raise ValueError(f"step {st.id} asks for a volume of the stock of {name!r}, and {name!r} names "
                                     "no stock solution")
        return self


class Protocol(BaseModel):
    """A protocol a project keeps (the browser's `Protocol`,
    src/lib/protocols.ts): its own fields, written when it is made, and its
    versions, the current one named by `currentVersion`."""

    id: str = Field(pattern=PROTOCOL_ID)
    title: str = Field(min_length=1, max_length=200)
    category: ProtocolCategory
    # The organisms it is written for, in words.
    organisms: list[str] = Field(default_factory=list, max_length=40)
    bsl: Literal[1, 2]
    purpose: str = Field(default="", max_length=4000)
    versions: list[ProtocolVersion] = Field(min_length=1, max_length=200)
    currentVersion: str
    # Where the protocol comes from, in words.
    provenanceNote: str = Field(default="", max_length=2000)

    @model_validator(mode="after")
    def _current_is_one_of_its_versions(self) -> "Protocol":
        held = [v.version for v in self.versions]
        twice = sorted({v for v in held if held.count(v) > 1})
        if twice:
            raise ValueError(f"{self.id} holds version {twice[0]} twice; a version is kept once")
        if self.currentVersion not in held:
            raise ValueError(f"{self.id}'s current version {self.currentVersion!r} is none of its versions "
                             f"({', '.join(held)})")
        return self


class ProtocolKeep(BaseModel):
    """POST /api/protocols: a protocol the project does not keep yet, with its
    versions, and the name of the person who keeps it."""

    protocol: Protocol
    by: str = ""


class ProtocolVersionKeep(BaseModel):
    """POST /api/protocols/{id}/versions: a new version of a protocol the
    project keeps, under a version of its own, and the name of the person who
    keeps it; it becomes the protocol's current version."""

    version: ProtocolVersion
    by: str = ""
