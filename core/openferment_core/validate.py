"""Rule 1 enforcement.

THE PART THAT MATTERS. Claim text may not contain a number. The model writes
prose and cites a record; the interface renders the value from that record.
This is the strongest available implementation of Rule 1, because the model is
not being asked to be careful with quantities — it has no slot to put one in.

    model emits   "Ethanol yield on glucose in cenpk113-7d under anaerobic conditions"  + [its record id]
    UI renders    Ethanol yield on glucose in cenpk113-7d under anaerobic conditions — <the record's value and unit> (verified)

A claim of the agent's plan is rejected when any of `validate_plan`'s six
rules holds: among them, its text contains a number, in digits or in words; a
cited record id does not resolve against the evidence pool; it cites what no
tool returned in the run; and it cites nothing while its support is not
`unsupported`. Its papers come from what it cites.

REJECTED CLAIMS ARE DROPPED AND COUNTED, NEVER REPAIRED. Stripping the number
out of a bad claim would produce a sentence the model never wrote, attached to
citations chosen to support the sentence it did write. A validator that patches
model output is a validator that hides model failure, and the rejection count
is the only signal that a prompt has drifted — a rate that climbs is the alarm.

Built and tested against hand-written good and bad plans before the first API
call, so it is trusted before any model output reaches it.
"""
from __future__ import annotations

import hashlib
import json
import re
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path
from typing import Any, Iterable

from .models import (
    Candidate,
    Claim,
    ClaimValue,
    DroppedCandidate,
    Origin,
    PassageRef,
    Quantity,
    Range,
    weakest_provenance,
)
from .units import (
    SCHEMA,
    UnitError,
    convert,
    field as ontology_field,
    normalize as normalize_unit,
    to_canonical,
    to_si,
)

# Digits in any form a model might reach for: 4, 4.2, 4,200, 1e6, ½, ٤ (Arabic
# -Indic), Ⅳ (Roman numeral forms), ² (superscript). `\d` in Python is already
# Unicode-aware, which covers most non-ASCII digit sets on its own.
_DIGIT = re.compile(r"[\d¼-¾⅐-↏⁰-₟¹²³]")  # ¹ ² ³ sit in Latin-1, outside ⁰-₟ (bug hunt H3-02)

# Written numerals, and the words that turn them into quantities. Bounded with
# explicit boundaries rather than \b so that "oneself", "tension" and "often"
# do not trip it — a validator with false positives gets switched off, which is
# the one failure mode worse than a missed number.
_WORD_NUMBERS = (
    "zero one two three four five six seven eight nine ten eleven twelve "
    "thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty "
    "thirty forty fifty sixty seventy eighty ninety hundred thousand million "
    "billion trillion half quarter third dozen "
    "first second third fourth fifth sixth seventh eighth ninth tenth "
    "once twice thrice"
).split()
_WORD_NUMBER = re.compile(
    r"(?<![a-z])(" + "|".join(_WORD_NUMBERS) + r")(?![a-z])", re.IGNORECASE
)

# The plurals of counting words state a quantity as their singular does: "two
# thirds", "hundreds of litres" (bug hunt H3-02). A closed list, so "seconds"
# (a unit word in a sentence that states no number) and "ones" still pass.
_PLURAL_NUMBERS = (
    "tens dozens hundreds thousands millions billions trillions halves thirds quarters fourths fifths sixths "
    "sevenths eighths ninths tenths twenties thirties forties fifties sixties seventies eighties nineties"
).split()
_PLURAL_NUMBER = re.compile(r"(?<![a-z])(" + "|".join(_PLURAL_NUMBERS) + r")(?![a-z])", re.IGNORECASE)

# A multiplying verb states a quantity: "the titre doubled", "halved",
# "quadrupling" (bug hunt H9-04; the plan prompt's own example of a discarded
# claim). The verb's forms alone, so "a double mutant" and "a triple knockout"
# name strains and pass.
_MULTIPLYING = re.compile(r"(?<![a-z])(?:doubl|tripl|quadrupl|halv)(?:ed|es|ing)(?![a-z])", re.IGNORECASE)

# A table or figure numbered in Roman numerals states its number as "Table 4"
# does (H9-04). Held to the reference words, so "photosystem II" and "type IV
# secretion" name things and pass.
_ROMAN_REFERENCE = re.compile(
    r"(?<![A-Za-z])(?:Tables?|Figs?\.?|Figures?|Schemes?)\s+([IVX]{1,5})(?![A-Za-z])"
)

# A pH or a multiplier written against its number reads as an identifier's
# letters-then-digit ("pH7", "pH-4", "x10") and is a quantity (H9-04). Read
# before identifiers are blanked; the strain X33 keeps its capital.
_PH_OR_TIMES = re.compile(r"(?<![A-Za-z])(?:pH\s*-?\s*\d+(?:\.\d+)?|x\s?\d+)")

# Ranges and comparisons written without digits are quantities too: "roughly
# an order of magnitude higher" is a number wearing a coat.
# "-fold" is a count only after a count: a number word, or several, many,
# multi, n or x. Scaffold, manifold, unfold and billfold are words.
_FOLD_COUNTS = (*_WORD_NUMBERS, "several", "many", "multi", "n", "x")
_MAGNITUDE = re.compile(
    r"(?<![a-z])(an?\s+order\s+of\s+magnitude|orders\s+of\s+magnitude|"
    r"(?:" + "|".join(_FOLD_COUNTS) + r")-?fold)(?![a-z])",
    re.IGNORECASE,
)


# Identifiers carry digits and are not quantities. Strain designations
# (cenpk113-7d, S288C, cw15, UVM4, CC-4350), model names (iMM904, Yeast9),
# assay names (OD600), proteins (CK2) and corpus ids (T5, r-T5-1) all contain
# digits, and a claim that cannot name the strain it is about is useless —
# "Ethanol yield on glucose in cenpk113-7d under anaerobic conditions" is a
# GOOD claim (the specification's own worked example named cw15 the same way).
#
# The distinguishing feature is position: an identifier's digits are attached to
# letters, letters first. A quantity's digits stand alone or lead — "4.2 g/L",
# "0.2%", "12-fold", "1e6". So identifier-shaped spans are blanked before the
# digit search, and everything else still trips it.
#
# This is deliberately narrow. "titre4200" would slip through, and that is an
# accepted cost: it is not a sentence a model writes, and widening the carve-out
# to catch it would start admitting real quantities.
_IDENTIFIER = re.compile(r"(?<![0-9.])[A-Za-z][A-Za-z]*(?:[-\u2013][A-Za-z]*)*\d[A-Za-z0-9-]*")

# Chemistry names lead with a digit and are names all the same, so they are
# blanked like identifiers (live test, 2026-10-16). Three forms, each held to
# its own shape so that a quantity cannot pass as one:
#   a monomer abbreviation: a locant, H, then a capital \u2014 3HB, 3HV, 4HB, 3HHx,
#     inside a polymer name or not, as in P(3HB-co-3HV);
#   a glycosidic linkage: \u03b1 or \u03b2, then two positions \u2014 \u03b12,6, \u03b21,4, \u03b1-2,3,
#     \u03b2(1\u21924);
#   the locants of a compound name: positions and a hyphen, then a chemistry
#     morpheme from a closed list \u2014 4-hydroxybenzoic, 2,3-butanediol,
#     poly(3-hydroxybutyrate). "10-mL" and "12-fold" are not in the list, so
#     they still trip the rule.
_LOCANT_MORPHEMES = (
    "hydroxy methoxy ethoxy methyl ethyl propyl butyl amino keto oxo chloro "
    "fluoro bromo iodo nitro phospho sulfo deoxy dehydro dihydro carboxy "
    "acetyl mercapto propane butane pentane hexane heptane octane propene "
    "butene pentene hexene"
).split()
_CHEMISTRY = re.compile(
    r"(?<![\w.])\d{1,2}H[A-Z][a-z]?(?![A-Za-z0-9])"
    r"|[\u03b1\u03b2]\s?-?\(?\d\s?(?:,|\u2192|->|-)\s?\d\)?(?!\d)"
    r"|(?<![\w.])\d{1,2}(?:,\d{1,2})*-(?=(?i:" + "|".join(_LOCANT_MORPHEMES) + r"))",
)


# Step labels and counting determiners (live test, 2026-10-16). WHY THIS LIST
# EXISTS: a protocol names its steps with small integers ("a stage 1 culture
# on Day 3") and prose counts the things it names ("one of the strains", "two
# studies"); neither is a quantity from a paper, and both dropped claims and
# practice drafts whole. The list is closed on purpose. A label is one of
# these six words and an integer from 1 to 20; a determiner is one through
# ten before a word. Either still fails when the next word is a unit, so
# "3 g/L on day 3", "day 3 g/L" and "two days" keep tripping the rule.
STEP_WORDS = ("stage", "step", "day", "phase", "round", "pass")
DETERMINER_WORDS = ("one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten")
_UNIT_WORDS = frozenset(
    "second seconds sec secs minute minutes min mins hour hours hr hrs day days week weeks month months "
    "year years gram grams milligram milligrams microgram micrograms kilogram kilograms litre litres liter "
    "liters millilitre millilitres milliliter milliliters mole moles percent fold times degree degrees "
    # A score is a measure too: "two of the three points" is a grade, and a
    # grade the tutor gives is a number of its own (test_practice).
    "point points mark marks score scores "
    # Money and mass a sentence counts in words: "two dollars per gallon",
    # "Ten per cent", "Ten tonnes" (bug hunt H3-02).
    "dollar dollars cent cents euro euros pound pounds yen per tonne tonnes ton tons gallon gallons".split()
)
_STEP_LABEL = re.compile(
    r"(?<![A-Za-z])(?i:" + "|".join(STEP_WORDS) + r")\s+(?:20|1[0-9]|[1-9])(?![\d.,])(?P<rest>\s*\S*)"
)
_DETERMINER = re.compile(
    r"(?<![A-Za-z-])(?i:" + "|".join(DETERMINER_WORDS) + r")(?=\s+(?P<next>[A-Za-z][A-Za-z-]*))"
)


def _is_unit_word(word: str) -> bool:
    w = word.strip().strip(".,;:()").lower()
    if not w:
        return False
    if w in _UNIT_WORDS:
        return True
    try:
        return normalize_unit(w) is not None
    except (FileNotFoundError, ValueError):
        return False


def _blank_prose_counts(text: str) -> str:
    def label(m: re.Match) -> str:
        if _is_unit_word(m.group("rest")):
            return m.group(0)
        end = m.start("rest")
        return " " * (end - m.start()) + m.group("rest")

    def determiner(m: re.Match) -> str:
        return m.group(0) if _is_unit_word(m.group("next")) else " " * len(m.group(0))

    return _DETERMINER.sub(determiner, _STEP_LABEL.sub(label, text))


# The names of kinetic models and their constants that carry a number word
# (ethanol kinetics papers, 2026-10-20): "the half-saturation constant" is Ks's name, and
# "first-order kinetics" names a model, neither a quantity. The list is closed
# and each entry is a whole hyphenated term, so "half the titre", "first of
# the strains" and "a half-saturating dose" still trip the rule.
_NAMED_TERMS = re.compile(
    r"(?<![A-Za-z-])(?:half-saturation|half-velocity|zero-order|first-order|second-order)(?![A-Za-z-])",
    re.IGNORECASE,
)


def find_number(text: str) -> str | None:
    """The first number-like thing in the text, or None.

    Returns what it found rather than a bool, so a rejection can say what
    tripped it. "Rejected: contains a number" is unactionable when the prompt
    needs tightening; "Rejected: contains 'twofold'" is a prompt edit.
    """
    # Blank rather than delete, so the remaining spans keep their boundaries and
    # a word-numeral straddling an identifier cannot be created by the removal.
    # Chemistry names first: an identifier span can start inside one
    # ("HB-co-3HV" in P(3HB-co-3HV)) and strand its leading locant.
    masked = _CHEMISTRY.sub(lambda m: " " * len(m.group(0)), text)
    masked = _NAMED_TERMS.sub(lambda m: " " * len(m.group(0)), masked)
    if m := _PH_OR_TIMES.search(masked):
        return m.group(0)
    if m := _ROMAN_REFERENCE.search(masked):
        return m.group(1)
    masked = _IDENTIFIER.sub(lambda m: " " * len(m.group(0)), masked)
    masked = _blank_prose_counts(masked)
    for pattern in (_DIGIT, _WORD_NUMBER, _PLURAL_NUMBER, _MAGNITUDE, _MULTIPLYING):
        if m := pattern.search(masked):
            return m.group(0)
    return None


# The words that name a thing on a flowsheet's sheet before its tag.
_TAG_NOUN = r"(?i:units?|streams?)"
# After a bare tag ("stream 34"), a word that would make the number a
# measure, beside the units the ontology knows.
_MEASURE_WORDS = frozenset("% x × percent square cubic metre metres meter meters °c °f degrees".split())


def _reads_as_quantity(tag: str) -> bool:
    """A tag that alone reads as a quantity: a number against a unit or a
    count ("5kg", "3x", "2-fold"), a pH, a multiplier ("x2")."""
    try:
        float(tag)  # "1e6"
        return True
    except ValueError:
        pass
    if _PH_OR_TIMES.match(tag) or _MAGNITUDE.search(tag):
        return True
    m = re.match(r"[\d.,]+\s*[-_ ]?\s*(.*)$", tag)
    return bool(m and m.group(1) and (_is_unit_word(m.group(1)) or m.group(1).lower() in _MEASURE_WORDS))


def _no_measure(m: re.Match) -> str:
    rest = m.group("rest").strip()
    return m.group(0) if _is_unit_word(rest) or rest.lower().strip(".,;:()") in _MEASURE_WORDS else \
        " " * (m.start("rest") - m.start()) + m.group("rest")


def blank_tags(text: str, tags: Iterable[str] = (), areas: Iterable[str] = ()) -> str:
    """`text` with the tags of the sheet a question was asked on blanked, so
    `find_number`, whose rule for an identifier stays as narrow as it is,
    reads "304_CSL" or "U1.R303" in a claim as the name it is. A tag is
    blanked only as the record writes it and only as a whole word:

    a tag of letters and digits, unless it alone reads as a quantity
    (`_reads_as_quantity`), which stays refused;
    a tag of digits alone, and an area's, only straight after the word
    unit, stream or area, and only when no unit of measure follows."""
    named = {t for t in tags if t and any(c.isdigit() for c in t)}
    lettered = sorted((t for t in named if any(c.isalpha() for c in t) and not _reads_as_quantity(t)), key=len, reverse=True)
    bare = sorted((t for t in named if not any(c.isalpha() for c in t)), key=len, reverse=True)
    after = r"(?![\w])(?![.,]\d)(?!-\w)"
    if lettered:
        text = re.sub(r"(?<![\w.-])(?:" + "|".join(map(re.escape, lettered)) + ")" + after,
                      lambda m: " " * len(m.group(0)), text)
    for noun, ids in ((_TAG_NOUN, bare), (r"(?i:areas?)", sorted((a for a in areas if a and a.isdigit()), key=len, reverse=True))):
        if ids:
            text = re.sub(r"(?<![A-Za-z])" + noun + r"\s+(?:" + "|".join(map(re.escape, ids)) + ")" + after + r"(?P<rest>\s*\S*)",
                          _no_measure, text)
    return text


@dataclass
class ValidationResult:
    claims: list[Claim] = field(default_factory=list)
    rejected: int = 0
    reasons: list[str] = field(default_factory=list)


# ── the agent's plan (OF-BLD-014 §5.1) ─────────────────────────────────

# The longest quote a claim may carry: a sentence, never a page. A convention.
MAX_QUOTE_CHARS = 300


# The kept runs a claim cites by their artifact id (OF-BLD-020 §3.4): the
# artifact's tool, and the module and kind of the row a read returns for one.
# The tool that keeps one returns it as one Evidence whose id is the
# artifact's; a read returns it as a row, cited by its ref. A simulation
# (fermos_simulate, §3.4), a vessel design (fermos_vessel, §4.2) and a train
# run (pureos_build's run, §5.4) alike.
KEPT_RUNS = {"fermos.simulation": ("fermos", "simulation"), "fermos.vessel": ("fermos", "vessel"),
             "pureos.train_run": ("pureos", "train-run")}


@dataclass
class SeenSet:
    """What this run's tool calls returned. A claim may cite only these: a
    record, passage or computed value the model never retrieved is one it
    cannot have read. A vessel design is learned as the
    evidence fermos_vessel returns, by its `fermos.vessel` artifact id, and as
    the `fermos/vessel/<id>` row fermos_read returns (a kept run, KEPT_RUNS,
    as a simulation is); a refused call teaches it nothing, so a design
    nobody returned in this run is not citable. A train run (§5.4) is learned
    the same way: the evidence pureos_build's run returns, by its
    `pureos.train_run` artifact id, and the `pureos/train-run/<id>` row
    pureos_read returns."""

    records: set[str] = field(default_factory=set)
    passages: dict[str, Any] = field(default_factory=dict)
    evidence: dict[str, Any] = field(default_factory=dict)
    # Module rows by ref (OF-BLD-015 §7.2).
    rows: dict[str, Any] = field(default_factory=dict)
    # The kept runs this run's tools returned (KEPT_RUNS: a simulation, a
    # vessel design or a train run), by artifact id, to the ref of the row a
    # read returns for it: learned from the Evidence the tool that keeps one
    # returns, and from a read's row (OF-BLD-020 §3.4, §4.2, §5.4).
    runs: dict[str, str] = field(default_factory=dict)
    # The tags of the sheet the question was asked on (sheet_context.py): the
    # units' and streams' ids, and the areas', which a claim may write.
    tags: tuple[str, ...] = ()
    areas: tuple[str, ...] = ()

    def number_in(self, text: str) -> str | None:
        """`find_number`, the sheet's own tags read as names."""
        return find_number(blank_tags(text, self.tags, self.areas) if self.tags or self.areas else text)

    def add(self, result: Any) -> None:
        # A refused result was read as a refusal: nothing in it is citable.
        if getattr(result, "error", None):
            return
        self.records.update(getattr(result, "recordIds", None) or [])
        for p in getattr(result, "passages", None) or []:
            self.passages[p.id] = p
        for e in getattr(result, "evidence", None) or []:
            self.evidence[e.id] = e
            kind = KEPT_RUNS.get(getattr(getattr(e, "basis", None), "tool", None) or "")
            if kind:
                self.runs[e.id] = f"{kind[0]}/{kind[1]}/{e.id}"
        for r in getattr(result, "rows", None) or []:
            self.rows[r.ref] = r
            if (r.module, r.kind) in KEPT_RUNS.values():
                self.runs[r.id] = r.ref


def _whole_sentences(quote: str, passage: Any) -> bool:
    from .quotes import is_whole_sentence  # quotes imports this module

    return is_whole_sentence(quote, passage)


def _number(x: Any) -> bool:
    import math

    return isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(float(x))


def claim_values(raw: Any, seen: SeenSet, pool: Any, model: str, at: str) -> tuple[list[ClaimValue], str | None]:
    """A claim's `values` as typed quantities with their origins (ADR-006),
    or the reason they cannot stand. Each names one source: a computed value
    a tool returned (its evidence id), a record a tool returned (its id), or
    the answering model's estimate, with its unit, its range when it has one
    and in words what it rests on. The number of an evidence or a record is
    read from it, never from the plan."""
    if raw is None:
        return [], None
    if not isinstance(raw, list):
        return [], "its values are not a list"
    out: list[ClaimValue] = []
    for n, v in enumerate(raw, start=1):
        if not isinstance(v, dict):
            return [], f"value {n} is not an object"
        label = str(v.get("label") or "").strip()
        if not label:
            return [], f"value {n} has no label"
        if found := seen.number_in(label):
            return [], f"value {n}'s label holds a number ({found!r}); the number goes in the value"
        evidence_id = str(v.get("evidenceId") or "").strip()
        record_id = str(v.get("recordId") or "").strip()
        estimate = v.get("estimate")
        named = [k for k, x in (("evidenceId", evidence_id), ("recordId", record_id), ("estimate", estimate)) if x]
        if len(named) != 1:
            return [], f"value {n} ({label}) names {' and '.join(named) or 'no source'}; it names one: evidenceId, recordId or estimate"
        if evidence_id:
            e = seen.evidence.get(evidence_id)
            if e is None:
                return [], f"value {n} ({label}) reads {evidence_id}, which no tool returned in this run"
            q = Quantity(value=e.value, unit=e.unit, low=e.interval.low if e.interval else None,
                         high=e.interval.high if e.interval else None,
                         origin=Origin(kind="artifact", ref=e.basis.artifactId))
            out.append(ClaimValue(label=label, quantity=q, source=e.id))
        elif record_id:
            rec = pool.record(record_id)
            if rec is None:
                return [], f"value {n} ({label}) reads a record that does not exist: {record_id}"
            if record_id not in seen.records:
                return [], f"value {n} ({label}) reads {record_id}, which no tool returned in this run"
            value, unit = rec.get("value"), rec.get("unit")
            if value is None or not isinstance(unit, str):
                return [], f"value {n} ({label}) reads {record_id}, which holds no value with a unit"
            q = Quantity(value=value, unit=unit, origin=Origin(kind="record", ref=record_id))
            out.append(ClaimValue(label=label, quantity=q, source=record_id))
        else:
            if not isinstance(estimate, dict):
                return [], f"value {n} ({label}): an estimate is an object of value, unit, low, high and basis"
            value, unit = estimate.get("value"), str(estimate.get("unit") or "").strip()
            low, high = estimate.get("low"), estimate.get("high")
            basis = str(estimate.get("basis") or "").strip()
            if not _number(value):
                return [], f"value {n} ({label}): an estimate's value is a finite number"
            if not unit:
                return [], f"value {n} ({label}): an estimate names its unit"
            if any(x is not None and not _number(x) for x in (low, high)):
                return [], f"value {n} ({label}): an estimate's low and high are finite numbers, or null"
            if (low is not None and low > value) or (high is not None and high < value):
                return [], f"value {n} ({label}): an estimate stands inside its own range"
            if not basis:
                return [], f"value {n} ({label}): an estimate says in words what it rests on (basis)"
            if found := seen.number_in(basis):
                return [], f"value {n} ({label}): an estimate's basis holds a number ({found!r})"
            q = Quantity(value=value, unit=unit, low=low, high=high,
                         origin=Origin(kind="model-estimate", by=model or "the answering model", at=at, note=basis))
            out.append(ClaimValue(label=label, quantity=q))
    return out, None


def validate_plan(raw_claims: list[dict[str, Any]], seen: SeenSet, pool: Any, *, model: str = "",
                  at: str = "") -> ValidationResult:
    """The agent's claims, each held to six rules; a claim that breaks one is
    dropped whole and counted with its reason, never repaired.

    1. Its text holds a number.
    2. A record id does not resolve in the evidence pool.
    3. A record, passage, evidence id or module ref was never returned by a
       tool call in this run. A kept run (a simulation, a vessel design or a
       train run, KEPT_RUNS) a read returned only as a row is cited by that
       row's ref, and a claim citing it by evidence id is told so.
    4. A quote is longer than MAX_QUOTE_CHARS, or is not one whole sentence
       or table row of its passage, or a run of them, after `normalize_text`
       (§5.R: a fragment can lift a number out of its negation).
    5. It cites nothing, and its support is not `unsupported`.
    6. A value it states (ADR-006) names no single source, reads an id no
       tool returned in this run, or is an estimate without a finite value,
       a unit, a range it stands in, or words that say what it rests on
       (`claim_values`). A value read from a computed value or a record is
       cited by the claim with it.

    Its provenance is the weakest of its records, computed values and module
    rows that carry a mark, and `assumed` when it states the model's
    estimate (`model`, at `at`); a claim resting on quotes or unmarked rows
    alone is `unverified`. Its papers are derived from its records and
    passages, never taken from the model.
    """
    from datetime import datetime, timezone

    at = at or datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    out = ValidationResult()
    for index, raw in enumerate(raw_claims):
        if not isinstance(raw, dict):
            out.rejected += 1
            out.reasons.append(f"c{index + 1}: not a claim")
            continue
        claim_id = str(raw.get("id") or f"c{index + 1}")
        text = str(raw.get("text") or "").strip()
        record_ids = [str(r) for r in (raw.get("recordIds") or [])]
        evidence_ids = [str(e) for e in (raw.get("evidenceIds") or [])]
        module_refs = [str(m) for m in (raw.get("moduleRefs") or [])]
        refs = [r for r in (raw.get("passages") or []) if isinstance(r, dict)]
        support = raw.get("support") or "direct"
        if support not in ("direct", "inferred", "unsupported"):
            support = "direct"

        def reject(why: str) -> None:
            out.rejected += 1
            out.reasons.append(f"{claim_id}: {why}")

        if not text:
            reject("empty claim text")
            continue
        if found := seen.number_in(text):
            reject(f"claim text contains a number ({found!r}) — values come from the record")
            continue
        ghost = [r for r in record_ids if pool.record(r) is None]
        if ghost:
            reject(f"cites records that do not exist: {', '.join(ghost)}")
            continue
        by_row = [e for e in evidence_ids if e not in seen.evidence and e in seen.runs]
        if by_row:
            reject(f"cites {', '.join(by_row)} by evidence id, which a read returned only as a row: cite "
                   f"{', '.join(seen.runs[e] for e in by_row)} in moduleRefs, or the evidence id the tool that keeps it "
                   "returns")
            continue
        unseen = (
            [r for r in record_ids if r not in seen.records]
            + [str(r.get("passageId")) for r in refs if str(r.get("passageId")) not in seen.passages]
            + [e for e in evidence_ids if e not in seen.evidence]
            + [m for m in module_refs if m not in seen.rows]
        )
        if unseen:
            reject(f"cites what no tool returned in this run: {', '.join(unseen)}")
            continue
        bad_quote = None
        for r in refs:
            quote = str(r.get("quote") or "")
            passage = seen.passages[str(r.get("passageId"))]
            if not quote.strip():
                bad_quote = f"an empty quote of {passage.id}"
            elif len(quote) > MAX_QUOTE_CHARS:
                bad_quote = f"a quote of {passage.id} longer than {MAX_QUOTE_CHARS} characters"
            elif not _whole_sentences(quote, passage):
                bad_quote = f"a quote that is not a whole sentence or row of {passage.id}"
            if bad_quote:
                break
        if bad_quote:
            reject(bad_quote)
            continue
        values, why = claim_values(raw.get("values"), seen, pool, model, at)
        if why:
            reject(why)
            continue
        for v in values:
            if v.quantity.origin.kind == "artifact" and v.source not in evidence_ids:
                evidence_ids.append(v.source)
            elif v.quantity.origin.kind == "record" and v.source not in record_ids:
                record_ids.append(v.source)
        estimated = any(v.quantity.origin.kind == "model-estimate" for v in values)
        if not (record_ids or refs or evidence_ids or module_refs) and support != "unsupported":
            reject(f"cites nothing, so its support must be 'unsupported'; it says '{support}'")
            continue

        classes = [pool.record(r).get("provenance", "unverified") for r in record_ids]
        classes += [seen.evidence[e].provenance for e in evidence_ids]
        classes += [seen.rows[m].provenance for m in module_refs if seen.rows[m].provenance]
        if not classes and (refs or module_refs):
            classes = ["unverified"]
        if estimated:
            classes.append("assumed")
        papers = {pool.record(r)["paperId"] for r in record_ids}
        papers |= {seen.passages[str(r.get("passageId"))].paperId for r in refs}
        out.claims.append(
            Claim(
                id=claim_id,
                text=text,
                recordIds=record_ids,
                paperIds=sorted(papers),
                support=support,
                provenance=weakest_provenance(classes) if classes else "unverified",
                passages=[PassageRef(passageId=str(r.get("passageId")), quote=str(r.get("quote"))) for r in refs],
                evidenceIds=evidence_ids,
                moduleRefs=module_refs,
                values=values,
            )
        )
    return out


def decline_reason(result: ValidationResult, model_declined: str | None) -> str | None:
    """What to put in `declined`, if anything.

    The model's own decline wins when it gave one: it knows what it was missing
    and can say so specifically. Otherwise, if every claim was rejected, the
    plan declines rather than returning empty — a plan with no claims and no
    explanation renders as a blank screen, which reads as "no answer" when the
    truth is "the answer was thrown away for failing validation".
    """
    if model_declined:
        return model_declined
    if result.claims:
        return None
    if result.rejected:
        return (
            f"Postdoc produced {result.rejected} "
            f"claim{'s' if result.rejected != 1 else ''}, none of which passed "
            "validation, so none of them are shown. This is a fault in the "
            "answer, not in the corpus — the evidence may well be there."
        )
    return (
        "The corpus does not contain evidence that bears on this question, so "
        "there is nothing to answer from."
    )


# ── Anchoring — the mirror of Rule 1 (OF-BLD-012 §2.4) ───────────────────
#
# Rule 1 says the model originates no quantity. Its mirror for extraction: A
# QUANTITY ENTERS BIOREPO ONLY WHEN IT IS STANDING INSIDE A SENTENCE THE PAPER
# ACTUALLY WROTE. A candidate names a section, a verbatim quote, and a value;
# it is accepted only when the quote is in that section, the value is in that
# quote, the unit is one the field is denominated in, the converted value is
# inside the field's range, and a field that needs a method has one.
#
# Six rules, each with a code, so the rejection counts say WHICH rule is
# tripping. A rising rejection rate is the only signal that the extraction
# prompt has drifted, and "rejected: 40" is not a signal anybody can act on;
# "rejected: 40, all `quote`" is a prompt edit.
#
# REJECTED CANDIDATES ARE DROPPED AND COUNTED, NEVER REPAIRED. Trimming a quote
# until it matches, or rounding a value until it agrees, would produce an
# extraction the model never made from a sentence the paper may not contain.

# The normalisation both sides of a comparison go through before the quote is
# looked for in the section. Quotes arrive with a dozen dashes, superscript
# digits, soft hyphens from PDF-derived text and runs of whitespace; none of
# those is a difference in what the paper said.
# Superscripts are two different things and are folded two different ways.
# On a unit they are an exponent spelled with a minus: 'L⁻¹' becomes 'L-1',
# the spelling the JATS split writes. On a NUMBER they are a power of ten:
# '10⁶' must become '10^6', not '106' — the first version folded both the
# same way and a titre of 2 × 10⁶ could never anchor, while a value of 106
# anchored falsely. `parse_numbers` reads the caret form below.
_SUP_DIGITS = "\u2070\u00b9\u00b2\u00b3\u2074\u2075\u2076\u2077\u2078\u2079"
_SUPERSCRIPTS = str.maketrans(_SUP_DIGITS, "0123456789")
_POWER = re.compile(rf"(?<=\d) ?(\u207b?)([{_SUP_DIGITS}]+)")  # after a digit: an exponent
_UNIT_EXP = re.compile(rf"\u207b([{_SUP_DIGITS}]+)")  # superscript minus: a unit exponent
_DASHES = dict.fromkeys(map(ord, "\u2212\u2010\u2011\u2012\u2013\u2014\u2015\u207b"), "-")
_SOFT_HYPHEN = "\u00ad"
_SPACES = re.compile(r"\s+")

MAX_QUOTE_CHARS = 300
# §2.4 rule 3: tolerates 4.2 against 4.20, refuses 4.2 against 42.
VALUE_TOLERANCE = 0.005


def normalize_text(text: str) -> str:
    """§2.4 rule 2's normalisation, applied to quotes and sections alike."""
    out = text.replace(_SOFT_HYPHEN, "")
    out = _POWER.sub(lambda m: "^" + ("-" if m.group(1) else "") + m.group(2).translate(_SUPERSCRIPTS), out)
    out = _UNIT_EXP.sub(lambda m: "-" + m.group(1).translate(_SUPERSCRIPTS), out)
    out = out.translate(_DASHES).translate(_SUPERSCRIPTS)
    return _SPACES.sub(" ", out).strip()


# A number as a paper writes one: 4.2, 4,200, 0.15, 1e6, 12%, 7-10 (both).
# A leading minus counts only when nothing numeric precedes it, so the '-10'
# in '7-10' is ten, not minus ten. Commas are thousands separators. A digit
# glued to a letter ('OD600') is an identifier, and a digit after a letter and
# a hyphen ('L-1', 'h-1', 'm-2') is a unit exponent — neither is a value, and
# the first version of this read every 'g L-1' as containing the number one.
_NUMBER = re.compile(r"(?<![\w.])(?<![A-Za-z]-)-?\d[\d,]*(?:\.\d+)?(?:[eE][-+]?\d+)?")
# Scientific notation as a paper writes it after normalisation: '2 × 10^6',
# '2 x 10^6', '2·10^-3', or a bare '10^6'. The caret comes from
# normalize_text folding a superscript on a number. Matched first, and the
# span it covers is not re-read as the plain numbers 2, 10 and 6.
_SCI = re.compile(
    r"(?<![\w.])(?:(-?\d[\d,]*(?:\.\d+)?)\s*[×x*·]\s*)?10\^(-?\d+)(?![\w.])"
)


def parse_numbers(text: str) -> list[float]:
    """Every number in a (normalised) quote, as floats, in order."""
    found: list[tuple[int, float]] = []
    taken: list[tuple[int, int]] = []
    for m in _SCI.finditer(text):
        mantissa = float(m.group(1).replace(",", "")) if m.group(1) else 1.0
        found.append((m.start(), mantissa * 10.0 ** int(m.group(2))))
        taken.append(m.span())
    for m in _NUMBER.finditer(text):
        if any(a <= m.start() < b for a, b in taken):
            continue
        raw = m.group(0).replace(",", "")
        try:
            found.append((m.start(), float(raw)))
        except ValueError:
            continue
    return [v for _, v in sorted(found, key=lambda t: t[0])]


# ── the quantities a sentence states (OF-BLD-012.1 F1.2) ───────────────
#
# Rule 3 asks whether the sentence says this number. Read as bare numbers it
# cannot see three things a record carries and the papers write plainly:
# a number in another unit ("15 mg/L" for 0.015 g/L), a range ("7-10 days",
# whose midpoint the record holds), and a number written in words ("all
# eight sites"). So the quote is parsed into QUANTITIES — a number, and the
# unit token the sentence attached to it — and into the RANGES those
# quantities form. Both lists below are closed: adding to either is a commit
# with a test (OF-BLD-012.1 §7).

# Cardinals only. Ordinals ('second', 'third'), fractions ('half', 'quarter')
# and 'once/twice' are deliberately absent: 'the second impeller' is not the
# number two, and a validator that reads it as one gets switched off.
_CARDINAL_VALUE = {
    "zero": 0.0, "one": 1.0, "two": 2.0, "three": 3.0, "four": 4.0, "five": 5.0,
    "six": 6.0, "seven": 7.0, "eight": 8.0, "nine": 9.0, "ten": 10.0,
    "eleven": 11.0, "twelve": 12.0, "thirteen": 13.0, "fourteen": 14.0,
    "fifteen": 15.0, "sixteen": 16.0, "seventeen": 17.0, "eighteen": 18.0,
    "nineteen": 19.0, "twenty": 20.0, "thirty": 30.0, "forty": 40.0,
    "fifty": 50.0, "sixty": 60.0, "seventy": 70.0, "eighty": 80.0,
    "ninety": 90.0, "hundred": 100.0,
}
# A scale word multiplies the number beside it: 'USD 1 million/kg' is 1e6.
_SCALE_VALUE = {"thousand": 1e3, "million": 1e6, "billion": 1e9, "trillion": 1e12}
_WORD_VALUE = {**_CARDINAL_VALUE, **_SCALE_VALUE}
_WORD_QUANTITY = re.compile(
    r"(?<![A-Za-z])(" + "|".join(sorted(_WORD_VALUE, key=len, reverse=True)) + r")(?![A-Za-z])",
    re.IGNORECASE,
)
# A cardinal that is not counting anything: 'one of the highest titres' states
# no titre of 1, and 'a two-step purification' states no 2. A partitive ('of'
# straight after) and a hyphenated compound ('two-step', 'three-dimensional')
# are left alone; '-fold' is the one compound that IS a number.
_NOT_COUNTING = re.compile(r"\s+of(?![A-Za-z])|-(?!fold(?![A-Za-z]))[A-Za-z]", re.IGNORECASE)

# An absence is a measurement the paper made. A record marked
# negativeResult says this sentence states one; these are the spellings
# papers use for it. Closed, and matched case-insensitively.
NEGATION_MARKERS = (
    "no detectable", "not detected", "not phosphorylated", "non-phosphorylated",
    "unphosphorylated", "dephosphorylated", "did not", "no ", "none", "absent",
    "unsuccessful", "hardly", "failed to",
)
# Matched as WORDS: 'none' is not in 'nonetheless' and 'absent' is not in
# 'absentee'. The list above is the closed list; this is only how it is read.
_NEGATION = re.compile(
    "|".join(r"(?<![a-z])" + re.escape(m.strip()) + r"(?![a-z])" for m in NEGATION_MARKERS),
    re.IGNORECASE,
)

# How far past a number a unit may sit, and how many whitespace-separated
# tokens it may span: 'g L-1' is two, '% of total protein' is four.
# Whitespace, an approximation mark, and the pipe a fetched table row puts
# between its cells ('Fed-batch | 4200 | mg L-1'). No wider: a wider gap
# would swallow the unit it is looking for, because in '45-50%' the '%' IS
# the unit.
_UNIT_GAP = re.compile(r"[\s~\u2248|]{0,3}")
_UNIT_TOKENS = 4
# A currency a sentence writes before its number: '$2.15/gal' is 2.15 in
# USD gal⁻¹, and 'USD 12 thousand/kg' is 12000 in USD kg⁻¹. The mark joins
# the unit written after the number, and the unit table reads the two as one.
_CURRENCY_BEFORE = re.compile(r"(?:(?<![A-Za-z])(?:US\$|USD|EUR|GBP)|\$|€|£) ?$")
# A unit the table reads can stop short of the unit the sentence wrote. In
# 'g ethanol per litre', 'g DCW/L', 'g EtOH L-1' or '12% of total soluble
# protein' the table reads the first token alone, and the words after it say
# what the gram weighs or what the share is of. The sentence's unit runs on
# when, after up to three label words, a '/', a 'per' or a unit token comes
# ('L-1', 'h'), or when 'of' follows a percentage. A bracketed qualifier
# ('45% (v/v)') qualifies the unit read and ends it.
_UNIT_LABEL_WORDS = 3
_LABEL_WORD = re.compile(r"[A-Za-z][A-Za-z0-9-]*")
_UNIT_FACTOR = re.compile(r"[A-Za-zµ]+-\d+")  # 'L-1', 'h-1', 'g-1': a unit and its exponent
_RUNS_ON = re.compile(r"\s*/|\s+per(?![A-Za-z])", re.IGNORECASE)
_PERCENT_OF = re.compile(r"\s+of(?![A-Za-z])", re.IGNORECASE)
# A denominator the sentence wrote in brackets after the label words, with
# its exponent or a slash: 'g ethanol (g glucose)-1', 'g (DCW)/L',
# 'g glucose (g DCW)-1 h-1'. A bracket closed with nothing after it
# ('45% (v/v)') is a qualifier, and ends the unit as before.
_BRACKET_DENOMINATOR = re.compile(
    r"(?:\s+[A-Za-z][A-Za-z0-9-]*){0,3}?\s*\([^()]{1,40}\)\s*(?:[-\u2212\u207b^]\s*[\d\u00b9\u00b2\u00b3\u2070-\u2079]|/)"
)
# A product the sentence joined with a middle dot: 'g ethanol·L-1'.
_MIDDLE_DOT = re.compile(r"[\u00b7\u22c5\u2219]")
_RANGE_CONNECTOR = re.compile(r"\s*(?:-|to|through)\s*", re.IGNORECASE)
_BETWEEN = re.compile(r"between\s*$", re.IGNORECASE)
_AND_CONNECTOR = re.compile(r"\s*and\s*", re.IGNORECASE)


@dataclass(frozen=True)
class QuoteQuantity:
    """One number the sentence states, with the unit token it wrote beside it.

    `unit` is None when the sentence gave none — then it compares as a bare
    number, which is what rule 3 did for every number before F1.2."""

    value: float
    unit: str | None
    start: int
    end: int
    """Where the number ends; `unitEnd` is where its unit token ends."""
    unitEnd: int
    unitWhole: bool = True
    """Whether `unit` is the whole unit the sentence wrote. False where the
    sentence's unit runs on past it ('g ethanol per litre'): the number then
    compares bare (`_unit_compared`)."""


@dataclass(frozen=True)
class QuoteRange:
    """Two quantities the sentence joined: '7-10 days', '0.6 mg/L to 1 g/L'."""

    low: QuoteQuantity
    high: QuoteQuantity


def _numbers_with_spans(text: str) -> list[tuple[int, int, float]]:
    """Every number in a normalised text, with the span it occupies."""
    found: list[tuple[int, int, float]] = []
    taken: list[tuple[int, int]] = []
    for m in _SCI.finditer(text):
        mantissa = float(m.group(1).replace(",", "")) if m.group(1) else 1.0
        found.append((m.start(), m.end(), mantissa * 10.0 ** int(m.group(2))))
        taken.append(m.span())
    for m in _NUMBER.finditer(text):
        if any(a <= m.start() < b for a, b in taken):
            continue
        try:
            found.append((m.start(), m.end(), float(m.group(0).replace(",", ""))))
        except ValueError:
            continue
    return sorted(found, key=lambda t: t[0])


def _unit_after(text: str, end: int, currency: str = "") -> tuple[str | None, int]:
    """The unit token a sentence attached to the number ending at `end`.

    Longest first, so 'g L-1' wins over 'g'. Nothing is read as a unit when
    the next thing is another number — in '12-15 mg/L' the 12 is bare, and
    reading '-15' as its unit would be reading the range as a unit.
    `currency` is the mark the sentence wrote before the number, read with
    the token after it: '$' and '/gal' are USD gal⁻¹."""
    gap = _UNIT_GAP.match(text, end)
    at = gap.end() if gap else end
    rest = text[at:]
    if not rest or _NUMBER.match(rest) or _SCI.match(rest):
        return None, end
    tokens = rest.split()
    for n in range(min(_UNIT_TOKENS, len(tokens)), 0, -1):
        spelled = " ".join(tokens[:n]).rstrip(".,;:)]")
        if not spelled:
            continue
        if currency:
            joined = f"{currency}{spelled}" if spelled.startswith("/") else f"{currency} {spelled}"
            normalised = normalize_unit(joined)
        else:
            normalised = normalize_unit(spelled)
        if normalised:
            return normalised, at + len(spelled)
    return None, end


def _is_unit_token(token: str) -> bool:
    return bool(token) and (normalize_unit(token) is not None or bool(_UNIT_FACTOR.fullmatch(token)))


def _unit_runs_on(text: str, unit: str, unit_end: int) -> bool:
    """Whether the unit the sentence wrote runs on past the part `_unit_after`
    read, which ends at `unit_end`: a '/', a 'per' or a unit token after up to
    three label words ('g EtOH L-1', 'g DCW/L'), or 'of' after a percentage.
    Punctuation ends the unit."""
    rest = text[unit_end:]
    if _RUNS_ON.match(rest) or (unit == "%" and _PERCENT_OF.match(rest)):
        return True
    if _BRACKET_DENOMINATOR.match(rest):
        return True
    if not rest[:1].isspace():
        return False
    for i, token in enumerate(rest.split()[: _UNIT_LABEL_WORDS + 1]):
        bare = token.rstrip(".,;:)]")
        if bare.lower() == "per" or bare.startswith("/") or _is_unit_token(bare):
            return True
        parts = _MIDDLE_DOT.split(bare)
        if len(parts) > 1 and any(_is_unit_token(p) for p in parts[1:]):
            return True
        # A share the sentence names in words: '12% total soluble protein'.
        # It compares bare, and only into a candidate unit that is itself a
        # percentage (`_states_nothing_in`).
        if i == 0 and unit == "%" and bare == token and _LABEL_WORD.fullmatch(bare):
            return True
        word, slash, _ = bare.partition("/")
        if not _LABEL_WORD.fullmatch(word):
            return False
        if slash:
            return True
        if bare != token:
            return False
    return False


def parse_quantities(text: str) -> list[QuoteQuantity]:
    """Every quantity a (normalised) sentence states, in order.

    Numbers as digits, numbers written in words, and a number multiplied by
    the scale word beside it. The unit is the token the sentence wrote after
    the number, when that token is one the unit engine knows."""
    norm = normalize_text(text)
    atoms: list[tuple[int, int, float, bool]] = [
        (a, b, v, False) for a, b, v in _numbers_with_spans(norm)
    ]
    for m in _WORD_QUANTITY.finditer(norm):
        word = m.group(1).lower()
        if word not in _SCALE_VALUE and _NOT_COUNTING.match(norm, m.end()):
            continue
        atoms.append((m.start(), m.end(), _WORD_VALUE[word], word in _SCALE_VALUE))
    atoms.sort(key=lambda t: t[0])

    out: list[QuoteQuantity] = []
    i = 0
    while i < len(atoms):
        start, end, value, is_scale = atoms[i]
        # A number followed by a scale word is one quantity: '1 million'.
        if not is_scale and i + 1 < len(atoms) and atoms[i + 1][3]:
            nxt = atoms[i + 1]
            if norm[end : nxt[0]].strip() == "":
                value, end = value * nxt[2], nxt[1]
                i += 1
        unit, unit_end = _unit_after(norm, end)
        if unit is None and (mark := _CURRENCY_BEFORE.search(norm, 0, start)):
            unit, unit_end = _unit_after(norm, end, mark.group(0).strip())
        whole = unit is None or not _unit_runs_on(norm, unit, unit_end)
        out.append(QuoteQuantity(value=value, unit=unit, start=start, end=end, unitEnd=unit_end, unitWhole=whole))
        i += 1
    return out


def parse_ranges(text: str) -> list[QuoteRange]:
    """The ranges a (normalised) sentence states: adjacent quantities joined
    by a dash, by 'to', or by 'and' after 'between'."""
    norm = normalize_text(text)
    quantities = parse_quantities(norm)
    out: list[QuoteRange] = []
    for a, b in zip(quantities, quantities[1:]):
        gap = norm[a.unitEnd : b.start]
        joined = bool(_RANGE_CONNECTOR.fullmatch(gap)) or (
            bool(_AND_CONNECTOR.fullmatch(gap)) and bool(_BETWEEN.search(norm[: a.start]))
        )
        if joined:
            out.append(QuoteRange(low=a, high=b))
    return out


def _unconvertible(unit: str, candidate_unit: str) -> str | None:
    """Why a quote's unit does not convert into the candidate's, in the unit
    engine's words, or None when it converts."""
    try:
        convert(1.0, unit, candidate_unit)
    except UnitError as e:
        return e.reason or str(e)
    except (ValueError, TypeError) as e:
        return str(e)
    return None


def _rule_4_takes(number: float, unit: str, field_id: str) -> bool:
    """Whether rule 4 takes the candidate's unit for its field: the unit
    normalises and stands in the field's family."""
    if not unit:
        return False
    try:
        to_canonical(number, unit, field_id)
    except (UnitError, ValueError, TypeError):
        return False
    return True


def _as_candidate_unit(
    value: float, unit: str | None, candidate_unit: str, *, unit_accepted: bool = True
) -> tuple[float, bool] | None:
    """A quote's number in the candidate's unit, and whether `convert` moved
    it there. Bare when either side has no unit. When the quote's unit does
    not convert into the candidate's, the sentence states no number in the
    candidate's unit, and the answer is None: rule 3 finds nothing there.
    With `unit_accepted` False (a candidate unit rule 4 refuses in its own
    words) the number compares bare, so rule 4 gives its reason."""
    if not unit or not candidate_unit:
        return value, False
    try:
        moved = convert(value, unit, candidate_unit)
    except (UnitError, ValueError, TypeError):
        return None if unit_accepted else (value, False)
    return moved, unit != normalize_unit(candidate_unit)


def _unit_compared(*quantities: QuoteQuantity) -> str | None:
    """The unit a stated number is compared in: that of the first of
    `quantities` with one, when it is the whole unit the sentence wrote.
    Where the sentence's unit runs on past it ('g ethanol per litre'), none:
    the number compares bare, as rule 3 compared it before F1.2, so nothing
    is converted from a unit read in part and nothing is refused on one."""
    for q in quantities:
        if q.unit:
            return q.unit if q.unitWhole else None
    return None


def _states_nothing_in(q: QuoteQuantity, candidate_unit: str, *, unit_accepted: bool) -> bool:
    """Whether a percentage read in part ('12% total soluble protein', '90%
    of theoretical') states nothing in the candidate's unit. It says a share
    of something, so it compares bare into a candidate unit that is itself a
    percentage ('% TSP', '%') and into none other: '12% total soluble
    protein' states no 12 g/L. With no candidate unit, or one rule 4 refuses,
    the number compares bare as before, so rule 4 gives its reason."""
    if q.unit != "%" or q.unitWhole or not candidate_unit or not unit_accepted:
        return False
    return not (normalize_unit(candidate_unit) or candidate_unit).startswith("%")


def _close(a: float, b: float) -> bool:
    if b == 0:
        return a == 0
    return abs(a - b) / abs(b) <= VALUE_TOLERANCE


def recorded_range(raw: Any) -> tuple[float, float] | None:
    """The range a record carries, from a dict or a Range."""
    r = raw.get("range") if isinstance(raw, dict) else getattr(raw, "range", None)
    if r is None:
        return None
    low = r.get("low") if isinstance(r, dict) else getattr(r, "low", None)
    high = r.get("high") if isinstance(r, dict) else getattr(r, "high", None)
    try:
        return float(low), float(high)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return None


def value_basis(
    number: float,
    quote: str,
    candidate_unit: str,
    *,
    recorded_range: tuple[float, float] | None = None,
    negative_result: bool = False,
    unit_accepted: bool = True,
) -> str | None:
    """How this sentence says this number, or None when it does not (§2.4
    rule 3 as F1.2 rewrites it). Computed here and nowhere else: no model
    output and no reviewer sets it. A number the sentence writes in a unit
    that does not convert into the candidate's states nothing in it;
    `unit_accepted` False (rule 4 refuses the candidate's unit) compares
    such a number bare, so rule 4 gives its reason. A number whose unit the
    sentence writes past what the unit table reads ('g DCW/L') compares bare
    too (`_unit_compared`)."""
    norm = normalize_text(quote)

    # A range the record carries, stated by the sentence in whatever units
    # the paper used. The value is then the midpoint or an endpoint of it.
    if recorded_range is not None:
        low, high = recorded_range
        for r in parse_ranges(norm):
            if any(_states_nothing_in(e, candidate_unit, unit_accepted=unit_accepted) for e in (r.low, r.high)):
                continue
            said_low = _as_candidate_unit(r.low.value, _unit_compared(r.low, r.high), candidate_unit,
                                          unit_accepted=unit_accepted)
            said_high = _as_candidate_unit(r.high.value, _unit_compared(r.high, r.low), candidate_unit,
                                           unit_accepted=unit_accepted)
            if said_low is None or said_high is None:
                continue
            a, b = said_low[0], said_high[0]
            if not (_close(a, low) and _close(b, high)):
                continue
            if _close(number, (a + b) / 2):
                return "range-midpoint"
            if _close(number, a):
                return "range-low"
            if _close(number, b):
                return "range-high"

    # An absence the record carries. Zero is the reading; the sentence has
    # to say the absence in one of the words papers use for it.
    if negative_result and number == 0 and _NEGATION.search(norm):
        return "negation"

    for q in parse_quantities(norm):
        if _states_nothing_in(q, candidate_unit, unit_accepted=unit_accepted):
            continue
        said = _as_candidate_unit(q.value, _unit_compared(q), candidate_unit, unit_accepted=unit_accepted)
        if said is None or not _close(said[0], number):
            continue
        # 'converted' names a conversion `convert` made; a number compared
        # in the unit the sentence wrote, or bare, is 'exact'.
        return "converted" if said[1] else "exact"
    return None


# Rule codes, in rule order. The counts are keyed by these.
ANCHOR_RULES = ("field", "section", "quote", "value", "unit", "method")

# Fields anchoring may drop from a candidate it KEEPS (OF-BLD-014 §2.1), each
# its own reason. A drop is not a rejection: the candidate stays, without the
# field, and the drop is counted here rather than in ANCHOR_RULES.
FIELD_DROP_REASONS = ("carbonSource",)


# ── the paper's wording, resolved (OF-BLD-014 §2.1) ────────────────────
#
# Two vocabularies resolve a paper's wording: a project's strain aliases
# (each kept strain's name and other names, from the project's strain
# catalogue) and the carbon sources with their
# spellings (`schema/vocabulary.yaml`, mirrored by `CARBON_SOURCES` in
# src/data/vocabulary.ts). The rule that reads them is `matchWholeWord` in
# vocabulary.ts, and this is its mirror, step for step: the fixture
# `scripts/export-unit-fixtures.ts` records what the TypeScript answers and
# tests/test_validate.py asserts the same here.


def vocabulary(path: str | None = None) -> dict[str, dict[str, str]]:
    """The strain aliases and the carbon-source spellings: two maps from a
    lower-case spelling to an id. With no path, the open project's strain
    aliases (`strain_aliases`) and the carbon sources this package ships
    (`schema/vocabulary.yaml`). A path names a JSON file holding
    `strainAliases` and `carbonSources`."""
    if path:
        return _vocabulary_file(path)
    return {"strains": strain_aliases(), "carbon": _carbon_spellings()}


@lru_cache(maxsize=4)
def _vocabulary_file(path: str) -> dict[str, dict[str, str]]:
    raw = json.loads(Path(path).read_text())
    if "strainAliases" not in raw or "carbonSources" not in raw:
        raise ValueError(f"{path} carries no `strainAliases` or `carbonSources` key")
    carbon = raw["carbonSources"]
    return {"strains": dict(raw["strainAliases"]),
            "carbon": {sp: c["id"] for c in carbon for sp in c["spellings"]}}


@lru_cache(maxsize=1)
def _carbon_spellings() -> dict[str, str]:
    """Each carbon source's spellings, lower-cased, to its id (`schema/vocabulary.yaml`)."""
    import yaml

    carbon = yaml.safe_load((SCHEMA / "vocabulary.yaml").read_text(encoding="utf-8"))["carbonSources"]
    return {sp: c["id"] for c in carbon for sp in c["spellings"]}


def strain_aliases() -> dict[str, str]:
    """The open project's strain aliases: each kept strain's name and other
    names, lower-cased, to its id, as the strain catalogue holds them
    (`catalogues.as_strain_aliases`, which reads them once a project and
    afresh after a keep). Where no project is open there are none, so a
    wording read outside a project stays as the paper wrote it."""
    from . import catalogues, projects

    if projects.current_or_none() is None:
        return {}
    return catalogues.as_strain_aliases()


def unit_operations() -> list[dict[str, Any]]:
    """The downstream unit operations (`schema/vocabulary.yaml`): each step's
    id, label, stage, note and the BioSTEAM unit classes it stands for."""
    import yaml

    raw = yaml.safe_load((SCHEMA / "vocabulary.yaml").read_text(encoding="utf-8"))
    return [dict(u) for u in raw.get("unitOperations") or []]


_WORD_CHAR = re.compile(r"[a-z0-9]")


def _contains_word(haystack: str, needle: str) -> bool:
    """Whether `needle` occurs in `haystack` with no letter or digit touching it."""
    at = haystack.find(needle)
    while at != -1:
        before = haystack[at - 1] if at > 0 else ""
        end = at + len(needle)
        after = haystack[end] if end < len(haystack) else ""
        if not _WORD_CHAR.match(before) and not _WORD_CHAR.match(after):
            return True
        at = haystack.find(needle, at + 1)
    return False


def match_whole_word(text: str, aliases: dict[str, str]) -> str | None:
    """`matchWholeWord`: an exact alias, or the one id every alias standing
    in the wording as a whole word names. No hit, or hits naming two ids, is
    None — two organisms in one wording are not resolved to either."""
    wording = _SPACES.sub(" ", text.strip()).lower()
    if wording == "":
        return None
    if wording in aliases:
        return aliases[wording]
    hits = {i for alias, i in aliases.items() if alias != "" and _contains_word(wording, alias)}
    return next(iter(hits)) if len(hits) == 1 else None


def strain_id(text: str) -> str | None:
    """`normalizeStrain`: the strain id a paper's wording names, or None,
    by the open project's strain catalogue (`strain_aliases`)."""
    return match_whole_word(text, strain_aliases())


def carbon_source_id(text: str) -> str | None:
    """`carbonSourceId`: the carbon source a paper's wording names, or None."""
    return match_whole_word(text, _carbon_spellings())


def content_id(
    prefix: str,
    paper_id: str,
    section_id: str,
    field_id: str,
    value: Any,
    unit: str,
    quote: str,
    *,
    method: str | None = None,
    is_primary: bool = True,
) -> str:
    """The id of an anchored candidate: '<run>-<paperId>-<8 hex of its content>'.

    Content-addressed, not positional. A reviewer's decision is about a
    sentence and a number; keyed by position it would follow the id onto
    whatever a re-extraction put there next. Keyed by content, a re-run that
    produces the same candidate produces the same id and the decision holds,
    and a different candidate gets a different id and starts undecided.

    The content is the NORMALISED form, so spelling the model varies does
    not split one candidate into two: the quote after §2.4 rule 2's
    normalisation (a superscript or a double space is the same sentence),
    the number to nine significant digits (a string '1.1 × 10⁻⁵' and a JSON
    1.1e-5 differ by an ulp after parsing), the canonical unit, a categorical
    value lower-cased. Method and primacy are in, because on a field that
    requires a method they are what the record is.
    """
    number = f"{value:.9g}" if isinstance(value, (int, float)) and not isinstance(value, bool) else str(value).strip().lower()
    material = "\x1f".join(
        (paper_id, section_id, field_id, number, unit, normalize_text(quote), method or "", "1" if is_primary else "0")
    )
    return f"{prefix}-{paper_id}-{hashlib.sha1(material.encode('utf-8')).hexdigest()[:8]}"


@dataclass
class AnchorResult:
    accepted: list[Candidate] = field(default_factory=list)
    rejected: int = 0
    reasons: dict[str, int] = field(default_factory=lambda: {r: 0 for r in ANCHOR_RULES})
    details: list[str] = field(default_factory=list)
    # What was refused, with the rule — for `match_run` (§6.2), never BioRepo.
    dropped: list[DroppedCandidate] = field(default_factory=list)
    # Emissions that collapsed onto an earlier one under the same content id.
    duplicates: int = 0
    # Fields removed from candidates that were KEPT (OF-BLD-014 §2.1), by
    # reason, and what each removal said.
    field_drops: dict[str, int] = field(default_factory=lambda: {r: 0 for r in FIELD_DROP_REASONS})
    field_drop_details: list[str] = field(default_factory=list)


def _why_not_in_quote(
    number: float,
    norm_quote: str,
    recorded: tuple[float, float] | None,
    negative: bool,
    candidate_unit: str = "",
) -> str:
    """Why rule 3 refused, said so a reviewer knows what to do about it."""
    head = f"no number in the quote equals {number} within {VALUE_TOLERANCE:.1%}"
    if recorded is not None:
        low, high = recorded
        return f"{head}; the quote does not state the recorded range {low:g}-{high:g} either"
    if negative and number == 0:
        return (
            f"{head}; the record is marked a negative result, and the quote does not "
            "state an absence in any of the words the corpus uses for one"
        )
    for q in parse_quantities(norm_quote) if candidate_unit else []:
        if q.unit and _close(q.value, number) and (why := _unconvertible(q.unit, candidate_unit)):
            return (
                f"the quote states {q.value:g} {q.unit}, and {q.unit} does not convert into {candidate_unit} "
                f"({why}); a record's value stands in the quote in the candidate's unit"
            )
    if parse_quantities(norm_quote):
        return (
            f"{head}; the value is derived from the quote's numbers; edit it to the "
            "paper's spelling or record the derivation"
        )
    return f"{head}; the quote states no quantity at all"


# A mean a paper gives with its spread, as a model may copy it whole:
# "0.15 ± 0.01", "0.15 +/- 0.01", with a trailing label such as "(A)".
_MEAN_AND_SPREAD = re.compile(
    r"^\s*([-+]?\d[\d,]*(?:\.\d+)?)\s*(?:±|\+/-|\+-)\s*\d[\d,]*(?:\.\d+)?(?:\s*\([^)]*\))?\s*$"
)


def _one_value(text: str) -> tuple[float, tuple[float, float] | None] | None:
    """The one value in a (normalised) value string a model copied whole from
    the paper: a mean with its spread is the mean; a range is its low end with
    the range beside it, as the extraction's schema asks for one. None for
    anything else, which rule 3 refuses."""
    if m := _MEAN_AND_SPREAD.match(text):
        return float(m.group(1).replace(",", "")), None
    ranges = parse_ranges(text)
    if len(ranges) == 1 and len(parse_numbers(text)) == 2:
        low, high = ranges[0].low.value, ranges[0].high.value
        return low, (low, high)
    return None


def anchor_candidate(
    raw: dict[str, Any],
    sections: list[dict[str, Any]],
    *,
    paper_id: str,
    candidate_id: str | None = None,
    id_prefix: str = "cl1",
    field_drops: list[tuple[str, str]] | None = None,
) -> tuple[Candidate | None, str | None, str | None]:
    """One candidate against §2.4. Returns (candidate, None, None) when it
    anchors, or (None, rule, detail) naming the rule that refused it.

    `raw` is what the extractor emitted — sectionId, field, value, unit, quote,
    and optionally method, organism, carbonSource, isPrimary, confidence.
    `sections` are the document's passages in the kit. The record fields and
    the unit tables come from `schema/` through `units`.

    A candidate that anchors may still lose a field: a
    carbon source whose words are not in the cited section, or carry a number,
    is dropped and the candidate kept. Each drop is appended to `field_drops`
    as (reason, detail) when the caller passes a list to count them in.
    """
    field_id = str(raw.get("field") or "").strip()
    spec = ontology_field(field_id)
    if spec is None:
        return None, "field", f"{field_id!r} is not an ontology field"

    # 1. The passage exists in the document's text.
    section_id = str(raw.get("sectionId") or "").strip()
    section = next((s for s in sections if s.get("id") == section_id), None)
    if section is None:
        return None, "section", f"sectionId {section_id!r} is not a passage of {paper_id}"

    # 2. The quote is verbatim, and short enough to be a quote.
    quote = str(raw.get("quote") or "").strip()
    if not quote:
        return None, "quote", "empty quote"
    if len(quote) > MAX_QUOTE_CHARS:
        return None, "quote", f"quote is {len(quote)} characters; the limit is {MAX_QUOTE_CHARS}"
    norm_quote = normalize_text(quote)
    if norm_quote not in normalize_text(str(section.get("text") or "")):
        return None, "quote", f"quote is not in section {section_id} after normalisation"

    # 3. The value is inside the quote — as the sentence states it (F1.2):
    #    in the units the paper used, as the range the record carries, as
    #    the absence it reports, or written in words.
    value = raw.get("value")
    categorical = bool(spec.get("categorical"))
    # The unit is normalised HERE, before the value is checked, because rule 3
    # reads the quote in the units the paper wrote and converts them into the
    # candidate's. The unit REFUSALS stay where they were, in rule 4 below, so
    # a candidate with both a bad unit and a bad value still refuses on the
    # value, exactly as it did before.
    unit_raw = str(raw.get("unit") or "")
    unit_normalised = normalize_unit(unit_raw) or ""
    basis: str | None = "exact"
    if categorical:
        if not isinstance(value, str) or not value.strip():
            return None, "value", "categorical field needs a string value"
        if normalize_text(value).lower() not in norm_quote.lower():
            return None, "value", f"value {value!r} does not appear in the quote"
        unit = ""
        si = Quantity(value=value.strip(), unit="")
    else:
        # The tool asks for the number as the paper wrote it, and a paper
        # writes '4,200', '12.5%' or '1.5 × 10⁶'. A string is read the way a
        # quote is; it has to hold exactly one number.
        if isinstance(value, bool):
            return None, "value", f"value {value!r} is not a number"
        if isinstance(value, str):
            said = normalize_text(value)
            numbers = parse_numbers(said)
            if len(numbers) == 1:
                number = numbers[0]
            else:
                # A paper writes a mean with its spread or a range, and a
                # model can copy either whole: the one value is read from it,
                # and a range joins the candidate, still held to the quote.
                read = _one_value(said)
                if read is None:
                    return None, "value", f"value {value!r} is not a single number"
                number, stated = read
                if stated is not None and recorded_range(raw) is None:
                    raw = {**raw, "range": {"low": stated[0], "high": stated[1]}}
        else:
            try:
                number = float(value)  # type: ignore[arg-type]
            except (TypeError, ValueError):
                return None, "value", f"value {value!r} is not a number"
        if number != number:  # NaN
            return None, "value", "value is NaN"
        recorded = recorded_range(raw)
        negative = bool(raw.get("negativeResult"))
        # A quote's number in a unit that does not convert into the
        # candidate's states nothing in the candidate's unit, and rule 3
        # refuses it, once rule 4 below would take the candidate's unit.
        # A unit rule 4 refuses keeps rule 4's own words.
        basis = value_basis(
            number, norm_quote, unit_normalised, recorded_range=recorded, negative_result=negative,
            unit_accepted=_rule_4_takes(number, unit_normalised, field_id),
        )
        if basis is None:
            return None, "value", _why_not_in_quote(number, norm_quote, recorded, negative, unit_normalised)

        # 4. The unit normalises, into the field's family.
        unit = unit_normalised
        if not unit and unit_raw.strip():
            return None, "unit", f"unit {unit_raw!r} does not normalise"
        if not unit and spec["canonicalUnit"]:
            return None, "unit", f"field {field_id} is denominated in {spec['canonicalUnit']!r}; no unit given"
        try:
            to_canonical(number, unit, field_id)
        except UnitError as e:
            why = e.reason or str(e)
            return None, "unit", f"unit {unit!r} is not in the family of {spec['canonicalUnit']!r}: {why}"

        si_value, si_unit = to_si(number, unit)
        si = Quantity(value=si_value, unit=si_unit)

    # 6. A field that needs a method has one. 'undetermined' is a legitimate
    #    answer — the analysis was not done — and is not the same as absent.
    method = raw.get("method")
    method = str(method).strip() if method is not None else ""
    if spec.get("requiresMethod") and not method:
        return None, "method", f"{field_id} requires a method and none was given"

    confidence = raw.get("confidence", 0.0)
    try:
        confidence = max(0.0, min(1.0, float(confidence)))
    except (TypeError, ValueError):
        confidence = 0.0

    # OF-BLD-014 §2.1 — the organism, resolved to a strain id where the
    # wording names one (an exact alias, or an alias standing in it as a
    # whole word). The id is what every screen matches on; the wording stays
    # beside it. No match leaves the wording as the paper wrote it.
    organism_text = (str(raw["organism"]).strip() or None) if raw.get("organism") else None
    resolved_strain = strain_id(organism_text) if organism_text else None

    # OF-BLD-014 §2.1 — the carbon source, kept only when its words stand in
    # the cited section (the quote's normalisation, case aside, as for a
    # categorical value) and state no number (Rule 1's detector). Otherwise
    # the field goes, the candidate stays, and the drop is counted.
    carbon_source: str | None = None
    carbon_raw = raw.get("carbonSource")
    if carbon_raw is not None and not (isinstance(carbon_raw, str) and not carbon_raw.strip()):
        why: str | None = None
        if not isinstance(carbon_raw, str):
            why = f"carbonSource {carbon_raw!r} is not text"
        elif found := find_number(carbon_raw):
            why = f"carbonSource {carbon_raw.strip()!r} contains a number ({found!r})"
        elif normalize_text(carbon_raw).lower() not in normalize_text(str(section.get("text") or "")).lower():
            why = f"carbonSource {carbon_raw.strip()!r} is not in section {section_id} after normalisation"
        else:
            carbon_source = carbon_raw.strip()
        if why is not None and field_drops is not None:
            field_drops.append(("carbonSource", why))

    anchored_value = value.strip() if categorical else number  # type: ignore[union-attr]
    # §2.4 rule 3's answer, computed here and nowhere else (OF-BLD-012.1 §7):
    # no model output and no reviewer sets it.
    is_primary = bool(raw.get("isPrimary", True))
    recorded_span = recorded_range(raw)
    recorded_low, recorded_high = recorded_span or (0.0, 0.0)
    return (
        Candidate(
            id=candidate_id
            or content_id(
                id_prefix, paper_id, section_id, field_id, anchored_value, unit, quote,
                method=method or None, is_primary=is_primary,
            ),
            paperId=paper_id,
            sectionId=section_id,
            quote=quote,
            field=field_id,
            value=anchored_value,
            unit=unit,
            si=si,
            confidence=confidence,
            organism=resolved_strain or organism_text,
            organismText=organism_text if resolved_strain else None,
            carbonSource=carbon_source,
            isPrimary=is_primary,
            method=method or None,
            valueBasis=basis,
            range=Range(low=recorded_low, high=recorded_high) if recorded_span else None,
            negativeResult=bool(raw.get("negativeResult")) or None,
        ),
        None,
        None,
    )


def anchor_all(
    raws: list[dict[str, Any]],
    sections: list[dict[str, Any]],
    *,
    paper_id: str,
    id_prefix: str = "cl1",
) -> AnchorResult:
    """Every candidate through `anchor_candidate`; survivors keep document
    order under content-addressed ids (`content_id`), exact duplicates
    collapse, rejections are counted per rule. The counts are the response's
    rejection report and the log line."""
    out = AnchorResult()
    by_id: dict[str, int] = {}
    # The fields each kept candidate lost, beside it: a drop is counted once
    # per candidate kept, so an emission that collapses into a duplicate or
    # is rejected leaves no count behind (OF-BLD-014 §2.R).
    kept_drops: list[list[tuple[str, str]]] = []
    for raw in raws:
        drops: list[tuple[str, str]] = []
        candidate, rule, detail = anchor_candidate(
            raw, sections, paper_id=paper_id, id_prefix=id_prefix, field_drops=drops
        )
        if candidate is not None:
            # Content-addressed ids: the same sentence, field and number
            # emitted twice is one candidate, not two. The more confident
            # emission is the one kept, and the collapse is counted.
            at = by_id.get(candidate.id)
            if at is not None:
                out.duplicates += 1
                if candidate.confidence > out.accepted[at].confidence:
                    out.accepted[at] = candidate
                    kept_drops[at] = drops
                continue
            by_id[candidate.id] = len(out.accepted)
            out.accepted.append(candidate)
            kept_drops.append(drops)
        else:
            out.rejected += 1
            out.reasons[rule or "quote"] += 1
            out.details.append(f"{rule}: {detail}")
            value = raw.get("value")
            out.dropped.append(
                DroppedCandidate(
                    paperId=paper_id,
                    sectionId=str(raw.get("sectionId") or ""),
                    field=str(raw.get("field") or ""),
                    value=value if isinstance(value, (int, float, str)) and not isinstance(value, bool) else None,
                    unit=str(raw.get("unit") or ""),
                    rule=rule or "quote",
                    detail=detail or "",
                )
            )
    for drops in kept_drops:
        for reason, why in drops:
            out.field_drops[reason] = out.field_drops.get(reason, 0) + 1
            out.field_drop_details.append(f"{reason}: {why}")
    return out
