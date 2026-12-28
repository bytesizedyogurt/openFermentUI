"""What BioSTEAM counts a unit's design inputs in, and what a value of each has
to be for the model to mean anything by it (docs/api/runs.md, Design inputs).

The toolkit's registry names every class's design inputs and states no unit (sff_toolkit.design_spec_registry), and an
SFF file writes them as bare numbers. The unit is in the simulator's own source, alongside the attribute or in the
class's list of parameters. Each entry below gives that unit with the words it was read from and the file they are in,
and `core/tests/test_design_inputs.py` finds the words again in the installed package, so a version that changes them
fails the test.

One name can mean two things in two classes: `V` is a vapour share on an
exchanger and a volume on a crystallizer. An entry with `of` holds for those
classes and for the ones the packages build on them (`BUILT_ON`); an entry
without it holds for every class that has the name.

`limits` say what makes a value impossible: what BioSTEAM refuses itself, and what the quantity's own meaning rules
out, such as a spacing of zero, a temperature at absolute zero or two and a half shells. BioSTEAM solves some of these
without a word: a spacing of zero, and a heat transfer coefficient below zero, which it takes off the capital. A
customary range, such as the one BioSTEAM writes alongside a tray spacing, is `advice`: BioSTEAM holds no value to it,
and a value outside it runs.

`SETTINGS` says the same of the plant's own settings: its finance, its feed
and its conversions.

The worker reads these when it sets a value, and the service when it lists a parameter, checks a request and reads a
saved record, so one rule answers at every interface. It imports nothing alongside the standard library.
"""
from __future__ import annotations

import math
import re
from dataclasses import dataclass


@dataclass(frozen=True)
class Limits:
    """What a value has to be, with a message that finish “it has to be …”, and why."""

    words: str
    why: str | None = None
    above: float | None = None
    at_least: float | None = None
    below: float | None = None
    at_most: float | None = None
    whole: bool = False

    def holds(self, value: float) -> bool:
        """Whether a number can be a value of the input."""
        return (math.isfinite(value)
                and (self.above is None or value > self.above) and (self.at_least is None or value >= self.at_least)
                and (self.below is None or value < self.below) and (self.at_most is None or value <= self.at_most)
                and (not self.whole or float(value).is_integer()))


@dataclass(frozen=True)
class DesignInput:
    """One design input as a class of the simulator holds it."""

    # The unit, "" for a share, a ratio or a count, and None where the simulator's own words leave it open.
    unit: str | None
    # The simulator's words for it, as its source writes them, and where: a file of the installed package.
    quote: str
    where: str
    # What stands where a unit would, for a number that has none: “0.1 of the tray spacing”, “2 shells”.
    noun: str | None = None
    # What the unit depends on where only the quote does not name it.
    why: str | None = None
    limits: Limits | None = None
    advice: str | None = None
    # The classes it holds for; empty for every class that has the name.
    of: tuple[str, ...] = ()


COLUMN = "biosteam/units/distillation.py"
EXCHANGER = "biosteam/units/heat_exchange.py"
FLASH = "biosteam/units/_flash.py"
TANK = "biosteam/units/tank.py"
REACTOR = "biosteam/units/abstract_stirred_tank_reactor.py"
BATCH = "biosteam/units/nrel_bioreactor.py"
DRYER = "biosteam/units/drying.py"
STATE = "thermosteam/units_of_measure.py"
CELLULOSIC = "biorefineries/cellulosic/units.py"

_EXCHANGERS = ("HX", "HXutility", "HXutilities", "HXprocess")
_FLASHES = ("Flash", "SplitFlash")
_BATCH = ("NRELAnaerobicBatchBioreactor", "NRELEthanolFermentation", "NRELBatchBioreactor")

_KELVIN = Limits("above absolute zero", "a temperature in kelvins starts there", above=0.0)
_PASCAL = Limits("above zero", "it is counted from a perfect vacuum", above=0.0)
_TIME = Limits("zero or longer", at_least=0.0)
_CUT = Limits("above 0 and below 1", "BioSTEAM refuses any other share here", above=0.0, below=1.0)
_VAPOUR = Limits("from 0, all liquid, to 1, all vapour", at_least=0.0, at_most=1.0)

TABLE: dict[str, tuple[DesignInput, ...]] = {
    # columns
    "tray_spacing": (DesignInput(
        "mm", "Tray spacing (225-600 mm).", COLUMN,
        limits=Limits("above zero", "it is the height from one tray to the next", above=0.0),
        advice="BioSTEAM writes 225 to 600 mm beside it in one place and 152 to 915 mm in another, and holds a value to neither"),),
    "weir_height": (DesignInput(
        "", "Weir height as a fraction tray spacing.", COLUMN, noun="of the tray spacing",
        limits=Limits("above 0 and below 1", "it is a share of the tray spacing, and BioSTEAM refuses any other", above=0.0, below=1.0)),),
    "foaming_factor": (DesignInput(
        "", "Foaming factor (0 to 1).", COLUMN,
        limits=Limits("from 0 to 1", "BioSTEAM refuses any other", at_least=0.0, at_most=1.0)),),
    "open_tray_area": (DesignInput(
        "", "Ratio of open area, A_h, to active area, A_a.", COLUMN, noun="of the active area",
        limits=Limits("from 0.06 to 1", "BioSTEAM sizes a column with no other share", at_least=0.06, at_most=1.0)),),
    "velocity_fraction": (DesignInput(
        "", "Fraction of actual velocity to maximum velocity allowable before flooding.", COLUMN, noun="of the flooding velocity",
        limits=Limits("above zero", "the column's width comes from dividing by it", above=0.0)),),
    "k": (DesignInput(
        "", "Ratio of reflux to minimum reflux.", COLUMN, noun="times the least reflux",
        limits=Limits("above 1", "at the least reflux itself a column needs trays without end", above=1.0),
        of=("BinaryDistillation", "ShortcutColumn", "Distillation")),),
    "Rmin": (DesignInput("", "User enforced minimum reflux ratio.", COLUMN),),
    "y_top": (DesignInput("", "light key composition in the distillate must be a fraction", COLUMN, limits=_CUT),),
    "x_bot": (DesignInput("", "light key composition in the bottoms product must be a fraction", COLUMN, limits=_CUT),),
    "Lr": (DesignInput("", "light key recovery in the distillate must be a fraction", COLUMN, limits=_CUT),),
    "Hr": (DesignInput("", "heavy key recovery in the bottoms product must be a fraction", COLUMN, limits=_CUT),),
    # the state of a stream or a vessel, in the property engine's own units
    "T": (DesignInput("K", "'T': UnitsOfMeasure('K')", STATE, limits=_KELVIN),),
    "P": (DesignInput("Pa", "'P': UnitsOfMeasure('Pa')", STATE, limits=_PASCAL),),
    "Q": (DesignInput("kJ/hr", "#: Duty (kJ/hr)", FLASH, of=_FLASHES),),
    "V": (
        DesignInput("", "Vapor fraction of outlet stream.", EXCHANGER, noun="of it vapour", limits=_VAPOUR, of=("HXutility", "HXutilities")),
        DesignInput("", "Molar vapor fraction.", FLASH, noun="of it vapour", limits=_VAPOUR, of=_FLASHES),
        DesignInput("", "#: [float] Molar fraction evaporated.", "biosteam/units/_multi_effect_evaporator.py", noun="of it evaporated",
                    of=("MultiEffectEvaporator",)),
        DesignInput("m3", "Target volume of vessels [m^3].", "biosteam/units/_batch_crystallizer.py", of=("BatchCrystallizer",)),
    ),
    # exchangers
    "U": (DesignInput(
        "kW/m^2/K", "#: [float] Enforced overall heat transfer coefficent (kW/m^2/K)", EXCHANGER,
        limits=Limits("above zero", "the exchanger's area comes from dividing by it", above=0.0), of=_EXCHANGERS),),
    "dT": (DesignInput(
        "K", "#: [float] Pinch temperature difference.", EXCHANGER, why="a difference of two of its temperatures, which are in K",
        limits=Limits("above zero", "heat crosses an exchanger from the warmer side to the cooler", above=0.0), of=("HXprocess",)),),
    "dP0": (DesignInput("Pa", "self.outs[0].P = self.ins[0].P - self.dP0", EXCHANGER, why="taken from a stream's pressure, which is in Pa", of=("HXprocess",)),),
    "dP1": (DesignInput("Pa", "self.outs[1].P = self.ins[1].P - self.dP1", EXCHANGER, why="taken from a stream's pressure, which is in Pa", of=("HXprocess",)),),
    "N_shells": (DesignInput(
        "", "#: [int] Number of shells for LMTD correction factor method.", EXCHANGER, noun="shells",
        limits=Limits("a whole number, one or more", at_least=1.0, whole=True), of=_EXCHANGERS),),
    "furnace_pressure": (DesignInput(
        None, "furnace_pressure=None,  # [Pa] equivalent to 500 psig", EXCHANGER,
        why="BioSTEAM's own comment says Pa and 500 psig, and the value it holds is 500, which its cost relation divides by 500", of=_EXCHANGERS),),
    # vessels, tanks and reactors
    "holdup_time": (DesignInput("min", "#: [float] Time it takes to raise liquid to half full (min)", FLASH, limits=_TIME, of=_FLASHES),),
    "surge_time": (DesignInput("min", "#: [float] Time it takes to reach from normal to maximum liquied level (min)", FLASH, limits=_TIME, of=_FLASHES),),
    "tau": (DesignInput("hr", "Residence time [hr].", TANK, limits=_TIME),),
    "tau_0": (DesignInput("hr", "Cleaning and unloading time (if batch mode). Defaults to 3 hr.", REACTOR, limits=_TIME),),
    "tau_batch": (DesignInput("hr", "#: Cycle time for each batch (hr)", CELLULOSIC, limits=_TIME),),
    "tau_turnover": (DesignInput("hr", "Turnover time (hr) calculated by batch time divided by number of trains.", CELLULOSIC, limits=_TIME),),
    "tau_tank": (DesignInput("hr", "#: Residence time of countinuous saccharification tanks (hr)", CELLULOSIC, limits=_TIME),),
    "tau_saccharification": (DesignInput("hr", "#: Saccharification time (hr)", CELLULOSIC, limits=_TIME),),
    "tau_cofermentation": (DesignInput("hr", "#: Co-Fermentation time (hr)", CELLULOSIC, limits=_TIME),),
    "V_max": (
        DesignInput("m3", "maximum reactor volume must be greater than 1 m3", BATCH,
                    limits=Limits("above 1 m3", "BioSTEAM refuses a smaller batch reactor", above=1.0), of=_BATCH),
        DesignInput("m3", "Maximum volume of a reactor [m3]. Defaults to 355.", REACTOR,
                    limits=Limits("above zero", "it is the most one vessel holds", above=0.0)),
    ),
    "V_wf": (DesignInput(
        "", "Fraction of working volume over total volume.", TANK, noun="of the vessel",
        limits=Limits("above 0 and no more than 1", "it is the share of a vessel its contents fill", above=0.0, at_most=1.0)),),
    "kW_per_m3": (DesignInput(
        "kW/m3", "Electricity requirement per unit volume [kW/m^3].", TANK,
        limits=Limits("zero or more", "it is the power a stirrer draws", at_least=0.0)),),
    "dT_hx_loop": (DesignInput("K", "Maximum change in temperature for the heat exchanger loop. Defaults to 5 K.", REACTOR),),
    "jacket_annular_diameter": (DesignInput("m", "Annular diameter of heat exchanger jacket to vessel [m]. Defaults to 0.1 m.", REACTOR),),
    "cooler_pressure_drop": (DesignInput("Pa", "Pressure drop at the cooler [Pa].", "biosteam/units/aerated_bioreactor.py"),),
    "N": (DesignInput(
        "", "number of reactors must be greater than 1", BATCH, noun="reactors",
        limits=Limits("a whole number above 1", "BioSTEAM refuses a single batch reactor", above=1.0, whole=True), of=_BATCH),),
    "Nmin": (DesignInput("", "Minimum number of fermentors.", BATCH, noun="reactors",
                         limits=Limits("a whole number, one or more", at_least=1.0, whole=True), of=_BATCH),),
    "Nmax": (DesignInput("", "Maximum number of fermentors.", BATCH, noun="reactors",
                         limits=Limits("a whole number, one or more", at_least=1.0, whole=True), of=_BATCH),),
    # pumps
    "dP_design": (DesignInput("Pa", "Design pressure change for pump.", "biosteam/units/_pump.py",
                              why="the rise a pump is sized for between two pressures, which are in Pa", of=("Pump",)),),
    # solids
    "moisture_content": (DesignInput(
        "", "Moisture content of solids [wt / wt].", DRYER, noun="of it water, by mass",
        limits=Limits("from 0 to below 1", "at 1 no solids are left to hold the water", at_least=0.0, below=1.0)),),
    "solids_loading": (DesignInput(
        "", "Final solids loading after mixing in process water.", "biosteam/units/mixing.py", noun="of it solids, by mass",
        limits=Limits("above 0 and no more than 1", "the water to mix in comes from dividing by it", above=0.0, at_most=1.0), of=("SteamMixer",)),),
    "duty_per_kg": (DesignInput("kJ/kg", "Duty per kg of feed. Defaults to 105858 kJ / kg.", DRYER, of=("ThermalOxidizer",)),),
    "H": (DesignInput("kg/hr/m3", "Specific evaporation rate [kg/hr/m3].", DRYER, of=("DrumDryer",)),),
}

# The classes the packages build on one of BioSTEAM's, where a name's meaning is that class's.
BUILT_ON = {"HydrolysateHeatExchanger": "HXutility", "WasteVaporCondenser": "HXutility", "PretreatmentFlash": "Flash",
            "Saccharification": "NRELAnaerobicBatchBioreactor", "CoFermentation": "NRELAnaerobicBatchBioreactor",
            "SimultaneousSaccharificationFermentation": "NRELAnaerobicBatchBioreactor"}

# The unit each input was listed in before this table, by its name only. The worker writes it still, in the parameters a
# run keeps: a replay holds a saved run to its own words. A scenario kept before carries it too, and the simulator was
# handed its number as it is, so a reader takes a value in it as one in the unit above.
FORMER = {"T": "K", "P": "Pa", "tau": "hr", "tau_0": "hr", "V": "m3", "V_max": "m3", "kW_per_m3": "kW/m3",
          "dT_hx_loop": "K", "T_condenser": "K", "Q": "kJ/hr", "power": "kW"}

# What a value in one of the simulator's own units has to be, for an input no entry above names. A difference of two
# temperatures or pressures may be anything.
_BY_UNIT = {"K": _KELVIN, "Pa": _PASCAL, "hr": _TIME}
_DIFFERENCE = re.compile(r"^d[TP]|difference|drop", re.IGNORECASE)


@dataclass(frozen=True)
class Setting:
    """What a setting of the whole plant has to be, with the line that shows it: of the simulator's cash flow, or of the
    flowsheet openFerment composes, which refuses the same value in its own words once the plant is built."""

    limits: Limits
    quote: str
    where: str


TEA = "biosteam/_tea.py"
COMPOSED = "openferment_core/flowsheets/cellulosic_ethanol_v0.py"
# By the start of the key; one that ends in a dot is a family of them. BioSTEAM answers a year of fewer than no days with
# a price below zero, and start-up and loan times below zero with a price like any other.
SETTINGS: dict[str, Setting] = {
    "tea.operating_days": Setting(Limits("above zero and no more than 366", "a year has no more days, and a plant that runs on none of them "
                                         "makes nothing to price", above=0, at_most=366), "Number of operating days per year.", TEA),
    "tea.startup_months": Setting(Limits("zero or longer", "a time is not negative", at_least=0), "Startup time in months.", TEA),
    "tea.finance_years": Setting(Limits("a whole number, one or more", "BioSTEAM pays the loan back in that many yearly payments",
                                        at_least=1, whole=True), "LP[start:start + years] = solve_payment(", TEA),
    "feed.moisture": Setting(Limits("zero or more and below 1", "it is a share of the feed's mass, and some of the feed is dry",
                                    at_least=0, below=1), "if not 0 <= moisture < 1:", COMPOSED),
    "feed.dry.": Setting(Limits("from 0 to 1", "it is a share of the dry feed", at_least=0, at_most=1),
                         "a component's share of the dry feed is not negative", COMPOSED),
    "rxn.": Setting(Limits("from 0 to 1", "a reactant converts at most all of itself", at_least=0, at_most=1),
                    "a reactant converts at most all of", COMPOSED),
}


def is_difference(key: str) -> bool:
    """Whether a parameter is the difference of two temperatures or pressures, by its name: one of those has no floor."""
    return _DIFFERENCE.search(key.rpartition(".")[2]) is not None


def held(name: str, cls: str | None) -> DesignInput | None:
    """How a class of the simulator holds a design input; None where nothing here names it."""
    known = BUILT_ON.get(cls or "", cls)
    return next((d for d in TABLE.get(name, ()) if not d.of or known in d.of), None)


def _place(key: str, note: str) -> tuple[str, str | None] | None:
    """A parameter's design input and the class it was read from: `unit.D402.tray_spacing`, noted
    `BinaryDistillation.tray_spacing` by the worker that read it. None for a parameter of anything else."""
    head, _, rest = key.partition(".")
    if head != "unit" or "." not in rest:
        return None
    said = re.match(r"([A-Za-z_]\w*)\.", note or "")
    return rest.partition(".")[2], said[1] if said else None


def of_parameter(key: str, note: str) -> DesignInput | None:
    """The entry for a plant's parameter, by its key and the note the worker reads it back with."""
    at = _place(key, note)
    return held(*at) if at else None


def formerly(key: str) -> str | None:
    """The unit a plant's design input was listed in before this table; None for a parameter of anything else."""
    at = _place(key, "")
    return FORMER.get(at[0], "") if at else None


def limits_of(key: str, note: str, unit: str) -> Limits | None:
    """What a plant's parameter has to be: its entry's limits, or the setting's; for one that neither names, what its unit
    rules out."""
    known = of_parameter(key, note)
    if known is not None:
        return known.limits
    own = next((s for start, s in SETTINGS.items() if key == start or (start.endswith(".") and key.startswith(start))), None)
    return own.limits if own else None if is_difference(key) else _BY_UNIT.get(unit)


def refused(limits: Limits | None, value: float, unit: str) -> str | None:
    """Why a number cannot be a value of the input, with a message that follow its name; None when it can."""
    if limits is None or limits.holds(value):
        return None
    said = "no finite number" if not math.isfinite(value) else f"{value:.10g} {unit}".strip()
    return f"is {said}, and it has to be {limits.words}" + (f": {limits.why}" if limits.why else "")


def read_from(d: DesignInput) -> tuple[str, str]:
    """What an input's unit depends on: in words, what the simulator counts it in, and the phrase of its source that says
    so with the file it is in."""
    said = ("BioSTEAM leaves its unit open" if d.unit is None else f"BioSTEAM counts it in {d.unit}" if d.unit else
            "BioSTEAM holds it as a number with no unit")
    quote = re.sub(r"^#:\s*|\[(?:float|int)\]\s*", "", d.quote).rstrip(".")
    return f"{said}: {d.why}." if d.why else f"{said}.", f"“{quote}”, {d.where}"
