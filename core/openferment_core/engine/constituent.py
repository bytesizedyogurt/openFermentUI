"""One chemical of a flowsheet record, down to its molecule (docs/api/sff.md,
Scales).

    GET /api/flowsheets/{id}/constituent?component=&stream=

What it is comes from the file's own list of chemicals: its formula, its molar
mass and its registry number where one is written. A file rarely writes a
structure, so the structure and the properties of the pure chemical are looked
up in the open data packages `chemicals` and `thermo`, by the registry number,
or by the file's name for it. A chemical found by name is taken when it has the
formula and the molar mass the file states, and refused in words otherwise: a
file calls a repeat unit Glucan, and the package's glucan is another molecule.
A lump with no one molecule (an enzyme, an ash, a cell) has no structure, and
the answer says so.

Each property carries the method that gives it and the temperature it stands
at. Methods that work a property out from critical constants or from the groups
of a molecule are left out: for a sugar they are far from any measurement. A
table of melting and boiling points that mixes such estimates in and marks none
(Yaws) is left out with them. A melting or boiling point is given where the
tables agree on it, and `missing` says where they disagree. These are properties
of the pure chemical, read for this view. The run worked with its own property
package, which the answer names.

A salt, a metal's oxide or silica holds no separate molecule. Its structure is
one formula unit, and every word says so.
"""
from __future__ import annotations

import re
import threading
from collections.abc import Callable
from dataclasses import dataclass
from functools import lru_cache, wraps
from importlib import import_module, metadata
from typing import Any, ParamSpec, TypeVar

from ..models import Constituent, ConstituentProperty, MolecularSize, MolecularVolume
from . import molecule
from .sheet import Read, RefRefused, Stream, find, number, same_unit
from .sheet_trace import MODELS, model_words, off, said

P = ParamSpec("P")
Out = TypeVar("Out")
# Exact, by the definition of the mole in the SI.
AVOGADRO = 6.02214076e23
# Where a stream gives no temperature, properties are read at the reference temperature of tables.
STANDARD_K = 298.15
CAS = re.compile(r"\d{2,7}-\d\d-\d")
# How near the package's molar mass comes to the file's before the two are one chemical.
SAME_MASS = 1e-3
# Above this share of the critical temperature a liquid swells towards its vapour, and its volume tells little of a molecule.
STILL_LIQUID = 0.9
# How long the background loading leaves the sheet being drawn to itself.
WAIT_S = 0.5

_SOURCES = {
    "HEOS_FIT": "a fit to its reference equation of state", "DIPPR_PERRY_8E": "the DIPPR equation in Perry's Handbook, 8th edition",
    "VDI_PPDS": "the VDI Heat Atlas equation", "VDI_TABULAR": "the VDI Heat Atlas table", "WEBBOOK_SHOMATE": "the NIST WebBook's Shomate equation",
    "CRC_INORG_L": "the CRC Handbook's equation for the melt", "CRC_INORG_L_CONST": "the CRC Handbook's value",
    "CRC_INORG_S": "the CRC Handbook's value for the solid", "CRCSTD": "the CRC Handbook's value at 298.15 K",
    "PERRY151": "the equation in Perry's Handbook, table 2-151",
    "CRC_INORG": "the CRC Handbook's table of inorganic compounds", "CRC_ORG": "the CRC Handbook's table of organic compounds",
    "CRC_HVAP_TB": "the CRC Handbook's value at the boiling point", "CRC_HVAP_298": "the CRC Handbook's value at 298.15 K",
    "POLING_CONST": "the value at 298.15 K in Poling, Prausnitz and O'Connell", "POLING_POLY": "the equation in Poling, Prausnitz and O'Connell",
    "JANAF": "the JANAF tables", "JANAF_FIT": "a fit to the JANAF tables", "WAGNER_MCGARRY": "McGarry's Wagner equation",
    "WAGNER_POLING": "the Wagner equation in Poling, Prausnitz and O'Connell", "ANTOINE_POLING": "the Antoine equation in Poling, Prausnitz and O'Connell",
    "ANTOINE_WEBBOOK": "the NIST WebBook's Antoine equation", "IAPWS_PSAT": "the IAPWS equation for water",
    "LANDOLT": "the Antoine equation in Hall's Landolt-Börnstein volumes", "GHARAGHEIZI_HVAP_298": "the value at 298.15 K listed by Gharagheizi and others (2013)",
    "OPEN_NTBKM": "the Open Notebook melting points", "COMMON_CHEMISTRY": "CAS Common Chemistry", "WEBBOOK": "the NIST WebBook", "WIKIDATA": "Wikidata",
    "TRCIG": "the TRC equation for the ideal gas", "HEOS": "its reference equation of state"}

# Tables of melting and boiling points that are estimates, or that mix estimates in and mark none.
_ESTIMATES = ("JOBACK", "YAWS")
# Tables that write a boiling point and no pressure with it. A value one of these gives alone may belong to a vacuum.
_NO_PRESSURE = ("COMMON_CHEMISTRY", "WIKIDATA")
# How near two tables come before they give one melting or boiling point.
SAME_POINT = 0.02
# What a structure is one of, and the words for one that is no molecule.
_WHOLE: dict[str | None, tuple[str, str]] = {
    None: ("molecule", ""), "ions": ("formula unit", " It is built of ions and holds no separate molecule, so this is one formula unit."),
    "network": ("formula unit", " It is a network of atoms and holds no separate molecule, so this is one formula unit."),
    "element": ("atom", " The data package writes this element as one atom.")}

# Tables of one value at one temperature. The package lends them to a wider range; here each keeps its own.
_AT_ONE = {"CRCSTD": 298.15, "POLING_CONST": 298.15, "CRC_INORG_L_CONST": 298.15, "CRC_HVAP_298": 298.15, "GHARAGHEIZI_HVAP_298": 298.15}


# ── the data packages ───────────────────────────────────────────────────


@lru_cache(maxsize=1)
def _packages() -> tuple[Any, Any] | None:
    """`chemicals` and `thermo`, or None where this service was installed without them.

    `thermo` would load CoolProp, two seconds of it, for equations whose fits the tables already hold. It is told that
    this process has none."""
    try:
        import chemicals
        import thermo
    except ImportError:
        return None
    vars(import_module("thermo.coolprop"))["_has_CoolProp"] = False
    return chemicals, thermo


_WARMING = threading.Event()
# One thread reads the packages' tables, and a request that comes meanwhile waits for them.
_TABLES = threading.RLock()


def _alone(work: Callable[P, Out]) -> Callable[P, Out]:
    @wraps(work)
    def inner(*args: P.args, **kwargs: P.kwargs) -> Out:
        with _TABLES:
            return work(*args, **kwargs)
    return inner


def _load() -> None:
    """Read every table a constituent is looked up in: a name nothing has goes through all the lists of names."""
    match("a name no list holds", None, None, None)
    if _packages() is not None:
        pure("7732-18-5", 18.0, STANDARD_K)


def warm() -> None:
    """Load the data packages in the background, once: their tables take about two seconds to read, and a person who has
    opened a sheet may look closer next."""
    if not _WARMING.is_set():
        _WARMING.set()
        timer = threading.Timer(WAIT_S, _load)
        timer.daemon = True
        timer.start()


def packages_said() -> str:
    return f"chemicals {metadata.version('chemicals')} and thermo {metadata.version('thermo')}" if _packages() else "no data package"


def _how(method: str | None) -> str:
    """A method in words, with the name the package calls it by."""
    if not method:
        return "the data package's own value"
    key = next((k for k in (method, method.partition("_SPLINE")[0]) if k in _SOURCES), None)
    words = _SOURCES[key] if key else "the Zabransky heat capacity tables" if method.startswith("ZABRANSKY") else None
    return f"{words} ({method})" if words else f"a method the data package calls {method}"


# ── which chemical it is ────────────────────────────────────────────────


@dataclass(frozen=True)
class Match:
    """The package's entry for a chemical, or the words for why none is taken."""

    cas: str | None = None
    name: str | None = None
    smiles: str | None = None
    mass: float | None = None
    by: str = ""
    why: str = ""


def _spelled(component: str) -> list[str]:
    """A file's name for a chemical, and the same name written as words: AceticAcid, Acetic Acid."""
    words = re.sub(r"(?<=[a-z])(?=[A-Z])", " ", component).replace("_", " ").strip()
    return list(dict.fromkeys([component, words]))


def _elements(formula: str | None) -> dict[str, float] | None:
    """A formula by its elements, so that NaOH and HNaO are one; None for one that is no formula."""
    if not formula or not re.fullmatch(r"([A-Z][a-z]?\d*\.?\d*)+", formula):
        return None
    out: dict[str, float] = {}
    for element, n in re.findall(r"([A-Z][a-z]?)(\d*\.?\d*)", formula):
        out[element] = out.get(element, 0.0) + (float(n) if n else 1.0)
    return out


@lru_cache(maxsize=1024)
@_alone
def match(component: str, formula: str | None, mass: float | None, registry: str | None) -> Match:
    """The package's chemical that is the file's: by its CAS number, else by a name whose formula and molar mass agree."""
    got = _packages()
    if got is None:
        return Match(why="The packages that hold structures and properties, chemicals and thermo, are not installed with this service.")
    chemicals, _ = got
    elements = _elements(formula)
    if elements and any(n != int(n) for n in elements.values()):
        return Match(why=f"The file writes {component} as {formula}, an average composition with parts of atoms. No one molecule has it, so none is drawn.")
    registered = registry if registry and CAS.fullmatch(registry) else None
    other: Any = None
    for query, by in ([(registered, f"the file's CAS number {registered}")] if registered else []) + [(n, f"the name {n}") for n in _spelled(component)]:
        try:
            found = chemicals.search_chemical(query)
        except ValueError:
            continue
        agrees = _elements(found.formula) == elements if elements else query == registered
        if agrees and (mass is None or abs(found.MW - mass) <= SAME_MASS * mass):
            held = "" if query == registered and not elements else ", held to the file's formula and molar mass"
            return Match(found.CASs, found.common_name, found.smiles or None, found.MW, f"{by}{held}")
        other = other or found
    if other is not None:
        states = f"the formula {formula} and the molar mass {said(mass, 'g/mol')}" if formula else "no formula"
        return Match(why=f"The data package knows the name {component} as {other.common_name}, {other.formula}, and the file states {states}. "
                         "The two do not agree, so no structure is taken from it.")
    states = f"the file's formula {formula}" if formula else "that name, and the file states no formula"
    return Match(why=f"The data package lists no chemical called {component} with {states}, and the file states no structure for it."
                 if formula else f"The data package lists no chemical of {states}. No structure is known for it.")


# ── the pure chemical's properties ──────────────────────────────────────


@dataclass(frozen=True)
class Reading:
    value: float
    method: str
    T: float


def _of(kind: str, cas: str, mass: float, T: float) -> Reading | None:
    """A property that changes with temperature, by the first of the package's methods that holds at T; where none does, by
    the one whose range ends nearest, at that end."""
    thermo = _packages()[1]  # type: ignore[index]
    cls = getattr(thermo, kind)
    model = cls(CASRN=cas, extrapolation=None, **({} if kind in ("VaporPressure", "EnthalpyVaporization") else {"MW": mass}))
    def nearest(method: str) -> float:
        low, high = (_AT_ONE[method],) * 2 if method in _AT_ONE else model.T_limits[method]
        return min(max(T, low), high)

    methods = dict.fromkeys(m for m in [model.method, *model.ranked_methods] if m and m in model.T_limits)
    for method in sorted(methods, key=lambda m: abs(nearest(m) - T)):  # a stable sort: the package's own order stands among those that hold at T
        try:
            value = number(model.calculate(nearest(method), method))
        except Exception:  # noqa: BLE001 — one table that does not answer leaves the others
            continue
        if value is not None and value > 0:
            return Reading(value, method, nearest(method))
    return None


@dataclass(frozen=True)
class Pure:
    """The pure chemical near one temperature."""

    volume: Reading | None  # m3/mol, of the condensed state named
    state: str
    properties: tuple[ConstituentProperty, ...]
    missing: tuple[str, ...] = ()


@dataclass(frozen=True)
class Point:
    """A melting or a boiling point as the tables give it: the first table's value with one that agrees, or the words for
    why none is given."""

    value: float | None = None
    method: str = ""
    why: str = ""


def _point(what: str, tables: dict[str, float]) -> Point:
    """The value of the first table another one backs. Tables that disagree give none, and nor does a boiling point from
    one table alone that writes no pressure with it."""
    held = {m: v for m, v in tables.items() if m not in _ESTIMATES}
    if not held:
        return Point()
    if len(held) == 1:
        [(method, value)] = held.items()
        if what == "boiling point" and method in _NO_PRESSURE:
            return Point(why=f"Its boiling point: {_SOURCES[method]} alone gives one, {said(value, 'K')}, and states no pressure for it.")
        return Point(value, method)
    for method, value in held.items():
        if any(off(other, value) <= SAME_POINT for m, other in held.items() if m != method):
            return Point(value, method)
    return Point(why=f"Its {what}: the tables give from {said(min(held.values()), 'K')} to {said(max(held.values()), 'K')}, and no two agree.")


@lru_cache(maxsize=512)
@_alone
def pure(cas: str, mass: float, T: float) -> Pure:
    """The properties of a pure chemical at T: those a table or an equation fitted to measurements gives."""
    chemicals, _ = _packages()  # type: ignore[misc]

    def tables(name: str) -> dict[str, float]:
        """What each table that lists the chemical gives, in the package's own order."""
        held = {m: number(getattr(chemicals, name)(cas, method=m)) for m in getattr(chemicals, f"{name}_methods")(cas) if m != "JOBACK"}
        return {m: v for m, v in held.items() if v is not None}

    melting, boiling = tables("Tm"), tables("Tb")
    # Which state it is in at T is settled by the first table; what is shown of a point waits for a second to agree.
    melts, boils, critical = (next(iter(x.values()), None) for x in (melting, boiling, tables("Tc")))
    out: list[ConstituentProperty] = []

    def add(key: str, label: str, got: Reading | None, unit: str, scale: float = 1.0) -> None:
        if got is not None:
            out.append(ConstituentProperty(key=key, label=label, value=got.value * scale, unit=unit, method=_how(got.method), temperature=got.T))

    solid = melts is not None and T < melts
    volume = _of("VolumeSolid", cas, mass, T) if solid else None
    state = "solid"
    if volume is None:
        # A gas at T, or a liquid near its critical point, is read where it is a plain liquid.
        at = T if critical is None or T <= STILL_LIQUID * critical else max(boils or 0.0, melts or 0.0) or T
        volume, state = _of("VolumeLiquid", cas, mass, max(at, melts or 0.0)), "liquid"
    if volume is not None:
        add("density", f"Density of the pure {state}", Reading(mass / 1000 / volume.value, volume.method, volume.T), "kg/m3")
    heat = _of("HeatCapacitySolid", cas, mass, T) if solid else None
    if heat is not None:
        add("heatCapacity", "Heat capacity of the pure solid", heat, "kJ/kg/K", 1 / mass)
    elif critical is not None and T > STILL_LIQUID * critical:
        add("heatCapacity", "Heat capacity of the gas", _of("HeatCapacityGas", cas, mass, T), "kJ/kg/K", 1 / mass)
    else:
        add("heatCapacity", "Heat capacity of the pure liquid", _of("HeatCapacityLiquid", cas, mass, T), "kJ/kg/K", 1 / mass)
    if critical is None or T < critical:
        add("vapourPressure", "Vapour pressure", _of("VaporPressure", cas, mass, T), "kPa", 1e-3)
        add("heatOfVaporisation", "Heat of vaporisation", _of("EnthalpyVaporization", cas, mass, T), "kJ/kg", 1 / mass)
    boil, melt = _point("boiling point", boiling), _point("melting point", melting)
    # One that leaves the solid under its melting point turns to a gas without a liquid between.
    dry = boil.value is not None and melt.value is not None and boil.value < melt.value
    for key, label, point in (("boilingPoint", "Sublimation point at one atmosphere" if dry else "Boiling point at one atmosphere", boil),
                              ("meltingPoint", "Melting point", melt)):
        if point.value is not None:
            out.append(ConstituentProperty(key=key, label=label, value=point.value, unit="K", method=_how(point.method)))
    return Pure(volume, state, tuple(out), tuple(p.why for p in (boil, melt) if p.why))


# ── what the run did with it ────────────────────────────────────────────


def _package(read: Read, s: Stream) -> str | None:
    """The property package the file names for the unit a stream leaves, else for the one it enters."""
    for uid in (s.source, s.sink):
        held = read.units.get(uid or "")
        named = {k: v for k, v in ((held.raw.get("thermo_property_package") or {}) if held else {}).items() if isinstance(v, str)}
        if named:
            parts = [MODELS.get(named[k]) or f"{w} {model_words(named[k])}" for k, w in (("mixture", "the mixture rule"), ("gamma", "the activity model")) if k in named]
            return f"{uid}'s property package ({' and '.join(parts)})" if parts else f"{uid}'s property package"
    return None


_PHASES = {"l": "liquid", "L": "second liquid", "g": "gas", "s": "solid", "S": "second solid"}


def _in_each_phase(s: Stream, component: str) -> str:
    """A constituent's share of each phase of a stream, for a file that states no phase's flow."""
    moles = any(c.molFraction is not None for c in s.composition if c.component == component)
    held = [(c.phase, c.molFraction if moles else c.massFraction) for c in s.composition if c.component == component]
    parts = [f"{100 * f:.3g} % of its {_PHASES.get(p or '', f'phase {p}')}" for p, f in held if f]
    return (f"It is in {s.id or s.key}: {' and '.join([', '.join(parts[:-1]), parts[-1]] if len(parts) > 1 else parts)} by {'moles' if moles else 'mass'}. "
            "The file states no phase's flow, so how much of it the stream carries is open.")


def _largest(carry: dict[str, tuple[float, str]], molar_mass: float | None) -> str | None:
    """The stream that carries the most of a constituent. Flows by mass and by moles meet through its molar mass, and none
    is named where the file states no molar mass to compare them with."""
    if len({same_unit(u) for _, u in carry.values()}) < 2:
        return max(carry, key=lambda k: carry[k][0], default=None)
    kg = {"kg/hr": 1.0, "kmol/hr": molar_mass}
    mass = {k: q * per for k, (q, u) in carry.items() if (per := kg.get(same_unit(u))) is not None}
    return max(mass, key=lambda k: mass[k]) if len(mass) == len(carry) else None


def used_by(read: Read, component: str, s: Stream | None) -> str:
    """How the run used a constituent, from the file: its share of a stream and the energy balance it is counted in."""
    if s is None:
        held = [k for k, x in read.streams.items() if component in x.holds and (x.q.get("massFlow") or x.q.get("molarFlow") or (1.0, ""))[0] > 0]
        carry = {k: f for k in held if (f := read.streams[k].component(component)) is not None and f[0] > 0}
        if not held:
            return f"The file lists {component}, and none of its streams holds any."
        out = f"It is in {len(held)} of the file's {len(read.streams)} streams"
        apart = sum(not read.streams[k].fractions for k in held)
        most = _largest(carry, read.molar_mass.get(component))
        if most is not None:
            out += f"{'. The largest flow that can be worked out is' if apart else ', the largest flow'} in {read.streams[most].id or most}: {said(*carry[most])}"
        return f"{out}." + (f" {'One stream states' if apart == 1 else f'{apart} streams state'} its share of each phase and no phase's flow, so how much {'that one carries' if apart == 1 else 'they carry'} is open." if apart else "")
    name = s.id or s.key
    share, flow = s.fractions.get(component), s.component(component)
    if s.by_phase and not share and component in s.holds:
        out = _in_each_phase(s, component)
    elif share:
        out = f"It is {100 * share:.3g} % of {name} by {'mass' if s.basis == 'mass' else 'moles'}" + (f", {said(*flow)}." if flow else ".")
    else:
        return f"The record gives {name} no {component}."
    enthalpy, who = s.q.get("enthalpyFlow"), "the run" if read.run is not None else "the model behind this file"
    package = _package(read, s)
    if enthalpy is not None:
        out += (f" Its enthalpy is part of the stream's enthalpy flow, {said(*enthalpy)}, which the energy balance of {who} uses"
                + (f". {who[:1].upper()}{who[1:]} worked it out with {package}." if package else "."))
    elif package:
        out += f" {who[:1].upper()}{who[1:]} worked with {package}. The file writes no enthalpy flow for the stream."
    return out


# ── the answer ──────────────────────────────────────────────────────────


def stream_of(read: Read, named: str) -> Stream:
    """A stream by its key or its ref; RefRefused in words for one the sheet has not."""
    key = named if named in read.streams else named.removeprefix("stream:")
    find(read, f"stream:{key}")
    if key not in read.streams:
        raise RefRefused(f"{named!r} is a value: a constituent is asked for in a stream")
    return read.streams[key]


def structured(read: Read, component: str) -> bool:
    """Whether a structure is known for a chemical of the file."""
    c = next((c for c in read.sheet.components if c.id == component), None)
    return c is not None and match(c.id, c.formula, c.molarMass, c.registryId).smiles is not None


def whole(smiles: str | None) -> tuple[str, str]:
    """What a structure is one of, a molecule or a formula unit, and the words for one that is no molecule."""
    try:
        return _WHOLE[molecule.lattice(molecule.read(smiles))] if smiles else _WHOLE[None]
    except molecule.SmilesRefused:
        return _WHOLE[None]


def constituent(read: Read, component: str, stream: Stream | None = None) -> Constituent:
    """One chemical of the file, whole."""
    listed = next((c for c in read.sheet.components if c.id == component), None)
    if listed is None and not any(component in s.holds or component in s.fractions for s in read.streams.values()):
        raise RefRefused(f"the file lists no chemical {component!r}")
    formula, mass, registry = (listed.formula, listed.molarMass, listed.registryId) if listed else (None, None, None)
    # A file may write any name in the registry's place. Only a CAS number is given as one.
    out = Constituent(id=component, formula=formula, molarMass=mass, registryId=registry if registry and CAS.fullmatch(registry) else None,
                      drawnFrom="", usedBy=used_by(read, component, stream),
                      streamRef=f"stream:{stream.key}" if stream else None)
    got = match(component, formula, mass, registry)
    if got.cas is None:
        out.drawnFrom = got.why
        out.missing = ["Its structure, its properties and the size of a molecule."]
        return out
    out.name, out.registryId, out.smiles = got.name, got.cas, got.smiles
    source = f"the chemicals data package ({metadata.version('chemicals')})"
    one, aside = whole(got.smiles)
    if got.smiles is None:
        out.drawnFrom = f"Found in {source} as CAS {got.cas} by {got.by}; it holds no structure for it."
        out.missing.append("Its structure.")
    else:
        try:
            out.atoms, out.bonds = molecule.draw(got.smiles)
            out.drawnFrom = (f"Drawn from the structure {source} holds for CAS {got.cas}, found by {got.by}. A representation: it shows which atoms "
                             f"are joined and by what bond. Its angles and lengths are the drawing's own.{aside}")
            if molecule.open_sugar(molecule.read(got.smiles)):
                out.drawnFrom += " The package's entry is an open chain. A sugar like this one also closes into a ring, which is not drawn."
        except molecule.SmilesRefused as e:
            out.drawnFrom = f"{source[:1].upper()}{source[1:]} holds the structure {got.smiles} for CAS {got.cas}, and it cannot be drawn here: {e}."
            out.missing.append("A drawing of its structure.")
    stated = stream.get("temperature", "K") if stream else None
    held = pure(got.cas, mass or got.mass or 0.0, stated if stated is not None else STANDARD_K)
    out.properties = list(held.properties)
    out.missing += held.missing
    if stated is None:
        out.missing.append(f"{f'A temperature for {stream.id or stream.key}' if stream else 'A stream, and so a temperature'}: these properties are read at {STANDARD_K} K.")
    if held.volume is None:
        out.missing.append(f"The size of {'an atom' if one == 'atom' else f'a {one}'}: the data packages hold no measured density for the pure solid or liquid.")
        return out
    v = held.volume
    each = v.value / AVOGADRO
    out.volumePerMolecule = MolecularVolume(metres3=each, words=(
        f"One {one}'s share of the pure {held.state} at {said(v.T, 'K')}: its molar volume, {said(v.value * 1e6, 'cm3/mol')}, over Avogadro's constant."))
    out.size = MolecularSize(metres=each ** (1 / 3), words=(
        f"The edge of a cube of the volume one {one} takes up in the pure {held.state} at {said(v.T, 'K')}. "
        + ("A measure of size: a molecule has a shape of its own." if one == "molecule" else "A measure of its share of the solid." if held.state == "solid" else "A measure of its share of the liquid.")))
    return out


def constituent_of(record_id: str, component: str, stream: str | None, *, project_id: str) -> Constituent:
    """What the route answers."""
    from .sheet import read as read_record

    held = read_record(record_id, project_id=project_id)[0]
    return constituent(held, component, stream_of(held, stream) if stream else None)
