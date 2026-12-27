"""The `openferment` schema's tables (execution prompt §7.4; migration 0001).

Every scientific row carries `project_id`, `created_by` (a person, a model id
or `system`) and `created_at`. The keys a store looks a row up by are columns;
the rest of the row is `body`, the Pydantic model of `models.py` dumped as
JSON, so the Pydantic models stay the one description of a record's content
and these tables hold and index it. The content columns are `json`, which
keeps the text as written: an object's keys keep their order (a simulation's
series are drawn in it) and a negative zero stays one. Nothing here queries
inside a body. Artifact ids keep the sha256 of their
canonical inputs, so replay works unchanged.

Tables are SQLAlchemy Core: the stores read and write whole rows by key and
need no object mapping.
"""
from __future__ import annotations

from sqlalchemy import (
    BigInteger,
    Boolean,
    Column,
    Date,
    Float,
    ForeignKey,
    ForeignKeyConstraint,
    Identity,
    Index,
    Integer,
    MetaData,
    Numeric,
    Table,
    Text,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSON, TIMESTAMP

from .engine import SCHEMA

metadata = MetaData(
    schema=SCHEMA,
    naming_convention={
        "ix": "ix_%(table_name)s_%(column_0_N_name)s",
        "uq": "uq_%(table_name)s_%(column_0_N_name)s",
        "fk": "fk_%(table_name)s_%(column_0_N_name)s",
        "pk": "pk_%(table_name)s",
    },
)


def _when(name: str = "created_at") -> Column:
    # The moment the row is written: now() would give every row of one
    # transaction its start.
    return Column(name, TIMESTAMP(timezone=True), nullable=False, server_default=func.clock_timestamp())


def _project(primary: bool = False) -> Column:
    return Column(
        "project_id",
        Text,
        ForeignKey(f"{SCHEMA}.projects.id", ondelete="RESTRICT"),
        nullable=False,
        primary_key=primary,
        index=not primary,
    )


def _body() -> Column:
    return Column("body", JSON, nullable=False)


def _scoped(name: str, *columns: Column | Index | ForeignKeyConstraint, updated: bool = False) -> Table:
    """A project's table of rows kept whole by id: (project_id, id) is the key."""
    extra = [_when("updated_at")] if updated else []
    return Table(
        name,
        metadata,
        _project(primary=True),
        Column("id", Text, primary_key=True),
        *columns,
        _body(),
        Column("created_by", Text, nullable=False),
        _when(),
        *extra,
    )


# ── Projects (ADR-005) ─────────────────────────────────────────────────────

projects = Table(
    "projects",
    metadata,
    Column("id", Text, primary_key=True),
    Column("name", Text, nullable=False),
    Column("description", Text, nullable=False, server_default=""),
    # What a project sets for itself: Guild's policy, today.
    Column("settings", JSON, nullable=False, server_default=text("'{}'::json")),
    Column("created_by", Text, nullable=False),
    _when(),
)

# A stub until accounts exist (§13 question 9).
project_members = Table(
    "project_members",
    metadata,
    _project(primary=True),
    Column("person", Text, primary_key=True),
    Column("role", Text, nullable=False, server_default="member"),
    _when(),
)

# ── Literature (stage 3 fills these) ──────────────────────────────────────

documents_link = Table(
    "documents_link",
    metadata,
    _project(primary=True),
    # The kit's document id, in schema sci_rag.
    Column("document_id", Text, primary_key=True),
    # The selection that stored it: who chose it, from what, and why.
    Column("selection", JSON, nullable=False),
    Column("created_by", Text, nullable=False),
    _when(),
)

records = Table(
    "records",
    metadata,
    _project(primary=True),
    Column("id", Text, primary_key=True),
    Column("version", Integer, primary_key=True, server_default="1"),
    Column("document_id", Text, nullable=False),
    Column("field", Text, nullable=False),
    Column("value", Float),
    Column("value_text", Text),
    Column("unit", Text),
    Column("basis", Text),
    Column("quote", Text, nullable=False),
    Column("section", Text),
    Column("status", Text, nullable=False),
    Column("provenance", Text, nullable=False),
    _body(),
    Column("created_by", Text, nullable=False),
    _when(),
    Index(None, "project_id", "field"),
    Index(None, "project_id", "document_id"),
)

# One row per decision, in the order made; the newest for a record holds.
decisions = Table(
    "decisions",
    metadata,
    Column("seq", BigInteger, Identity(), primary_key=True),
    _project(),
    Column("record_id", Text, nullable=False),
    _body(),
    # The candidate the decision was about, as it stood when decided: a
    # later extraction run replaces the candidates, and a decision about a
    # candidate nobody can see any more would be a decision about nothing.
    Column("record", JSON),
    Column("created_by", Text, nullable=False),
    _when(),
    Index(None, "project_id", "record_id"),
)

# An extraction run's output for one document, awaiting review.
candidates = Table(
    "candidates",
    metadata,
    _project(primary=True),
    Column("document_id", Text, primary_key=True),
    # `model` for the extraction model's run, `hand` for a person's entries.
    Column("source", Text, primary_key=True),
    _body(),
    Column("created_by", Text, nullable=False),
    _when(),
    _when("updated_at"),
)

# ── Engine and studies (stages 4 and 5 fill these) ────────────────────────

# An SFF flowsheet record (ADR-003, engine/sff.py): the record in `body`, the
# file whole and as it came in `document`, and what a listing filters on.
# `schema_version` is the SFF version the file declares ("unstated" when it
# declares none); `origin` is run, library or imported; `sha256` is the file's.
flowsheets = _scoped(
    "flowsheets",
    Column("schema_version", Text, nullable=False),
    Column("recipe", Text),
    Column("origin", Text, nullable=False),
    Column("sha256", Text, nullable=False),
    Column("document", Text, nullable=False),
)

runs = _scoped(
    "runs",
    Column("flowsheet_id", Text),
    Column("scenario_id", Text),
    Column("status", Text, nullable=False),
    # The engine that ran it (migration 0008; docs/api/engines.md).
    Column("engine", Text, nullable=False, server_default="biosteam"),
    Index(None, "project_id", "scenario_id"),
    Index(None, "project_id", "engine"),
)

artifacts = _scoped(
    "artifacts",
    Column("tool", Text, nullable=False),
    Column("version", Text, nullable=False),
    Column("output_hash", Text, nullable=False),
    Index(None, "project_id", "tool"),
)

# Two kinds of scenario share the table (migration 0004): `proforma`, the
# rows the Proforma screens keep (project_state.py), and `engine`, a study's
# scenario on a library plant or an openFerment flowsheet (studies/).
scenarios = _scoped("scenarios", Column("pinned", Boolean, nullable=False, server_default="false"),
                    Column("kind", Text, nullable=False, server_default="proforma"),
                    Index(None, "project_id", "kind"), updated=True)

comparisons = _scoped("comparisons")

# A parameter override (D3): one value per key within a scope.
overrides = Table(
    "overrides",
    metadata,
    _project(primary=True),
    Column("scope", Text, primary_key=True),
    Column("key", Text, primary_key=True),
    _body(),
    Column("created_by", Text, nullable=False),
    _when(),
)

fits = _scoped("fits")

# pureOS trains: `made` in the Builder, `kept` from a model's run.
trains = _scoped("trains", Column("kind", Text, nullable=False), updated=True)

runbooks = _scoped("runbooks", updated=True)

runbook_locks = Table(
    "runbook_locks",
    metadata,
    _project(primary=True),
    Column("runbook_id", Text, primary_key=True),
    Column("lock_hash", Text, nullable=False),
    Column("locked_at", TIMESTAMP(timezone=True), nullable=False),
    Column("created_by", Text, nullable=False),
    _when(),
)

depositions = _scoped("depositions", Column("runbook_id", Text), Index(None, "project_id", "runbook_id"))

measured_evidence = _scoped("measured_evidence")

# ── Postdoc ───────────────────────────────────────────────────────────────

conversations = _scoped("conversations", Column("title", Text, nullable=False, server_default=""), updated=True)

turns = _scoped(
    "turns",
    Column("conversation_id", Text, nullable=False),
    Column("seq", Integer, nullable=False),
    Column("status", Text, nullable=False),
    ForeignKeyConstraint(
        ["project_id", "conversation_id"],
        [f"{SCHEMA}.conversations.project_id", f"{SCHEMA}.conversations.id"],
        ondelete="CASCADE",
    ),
    Index(None, "project_id", "conversation_id", "seq"),
    updated=True,
)

tool_calls = Table(
    "tool_calls",
    metadata,
    Column("seq", BigInteger, Identity(), primary_key=True),
    _project(),
    Column("turn_id", Text),
    Column("tool", Text, nullable=False),
    Column("input", JSON, nullable=False),
    Column("result", JSON),
    Column("created_by", Text, nullable=False),
    _when(),
)

proposals = _scoped("proposals", Column("state", Text, nullable=False), updated=True)

# Postdoc's evaluation set (execution prompt §10 stage 6.4): a project's
# questions, each with what a good answer does, and each scored run of one.
eval_questions = _scoped("eval_questions")
eval_runs = _scoped("eval_runs", Column("question_id", Text, nullable=False),
                    Index(None, "project_id", "question_id"))

# A project's catalogues (alpha 2.1; catalogues.py): strains, products, Guild's
# skills and Primer's lessons, one row an entry, kept whole by `<kind>/<id>`.
catalogue = _scoped("catalogue", Column("kind", Text, nullable=False), Index(None, "project_id", "kind"),
                    updated=True)

# A project's protocols (alpha 2.2 E.12a, ADR-017; protocols.py): one row a
# protocol, kept whole by its id, its versions appended and each kept as it
# was kept.
protocols = _scoped("protocols", updated=True)

# What people pinned on a flowsheet's sheet and the views they saved
# (project_state.py): one row a pin, kept whole by its id.
pins = _scoped("pins", updated=True)

# What stands round a plant, as a person keeps it with its source
# (project_state.py): one row a record, kept whole by its id.
contexts = _scoped("contexts", updated=True)
# What a person asked beside a figure on the map (ADR-024): the figure by its key and the words, whole in the body.
questions = _scoped("questions", updated=True)

jobs = _scoped("jobs", Column("kind", Text, nullable=False), Column("state", Text, nullable=False), updated=True)

# ── Guild and Primer ──────────────────────────────────────────────────────

guild_people = _scoped("guild_people", updated=True)

guild_evidence = _scoped(
    "guild_evidence",
    Column("person_id", Text, nullable=False),
    Column("skill_id", Text, nullable=False),
    Index(None, "project_id", "person_id"),
    updated=True,
)

guild_checks = _scoped("guild_checks", Column("state", Text, nullable=False), updated=True)

practice_scenarios = _scoped("practice_scenarios")

practice_sessions = _scoped("practice_sessions", updated=True)

# ── Every write, and every model call's cost ──────────────────────────────

audit = Table(
    "audit",
    metadata,
    Column("seq", BigInteger, Identity(), primary_key=True),
    # Null for what belongs to no project: a project's own creation, the budget.
    Column("project_id", Text, ForeignKey(f"{SCHEMA}.projects.id", ondelete="RESTRICT"), index=True),
    # `model`, `person` or `system`; `who` is the model id or the person's name.
    Column("agent", Text, nullable=False),
    Column("who", Text, nullable=False),
    Column("module", Text, nullable=False),
    Column("action", Text, nullable=False),
    Column("state", Text, nullable=False),
    Column("target", Text),
    # The whole AuditEntry.
    _body(),
    _when(),
)

# The day's spend against the cap (spend.py): reservations, then what they cost.
spend = Table(
    "spend",
    metadata,
    Column("seq", BigInteger, Identity(), primary_key=True),
    Column("day", Date, nullable=False, index=True),
    Column("role", Text, nullable=False),
    Column("usd", Numeric(14, 6), nullable=False),
    # `reserved` until settled; `settled` and `charged` are spent.
    Column("state", Text, nullable=False),
    Column("reservation", Text, unique=True),
    # The project the call was made in, when there was one: an attribution,
    # kept without a foreign key, because the cap is the machine's and a call
    # is charged even where its project is not a row (a live test's).
    Column("project_id", Text),
    _when(),
    Column("expires_at", TIMESTAMP(timezone=True)),
)

# Each engine's last conformance verdict (engine/conform.py; docs/api/engines.md,
# Conformance): the machine's, as the engines installed here are, so it belongs
# to no project. One row per engine, replaced by its next check.
engine_checks = Table(
    "engine_checks",
    metadata,
    Column("engine", Text, primary_key=True),
    Column("version", Text, nullable=False),
    Column("ok", Boolean, nullable=False),
    Column("body", JSON, nullable=False),
    Column("created_by", Text, nullable=False),
    _when(),
)
