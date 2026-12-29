"""pureOS proposes a train by rules that each name the property they read
(E.4‴).

`propose(product, host, inlet_ref=None, *)` reads a
product's class and the properties its class's rule splits on, and answers a
`TrainProposal`: a `TrainSpec` (pureos/train_spec.py) whose units are catalogue
types in order (pureos/catalogue.py), each with one reason naming the rule,
the property it read and the artifact that holds it; what is missing, by
property; and notes. It is re-exported as `pureos.propose`. (The module is
`proposer`, not `propose`: a submodule of that name would be shadowed by the
function the package re-exports, as `pureos.train` was in §5.2.)

A PROPOSAL TYPES NO VALUE. Every unit's `params` and `records` are empty: a parameter
with a library default keeps it, and one with none waits for a record or a person in
pureOS's Builder, where a train runs only once a person fills what waits. The one thing
a rule writes besides the unit's type is where an outlet goes (`onward`, `waste`), a
word, where the catalogue's default would send the product the wrong way (a harvest's
cake has an intracellular product on). `validate(proposal.train)` passes for every
proposal; nothing here runs a train.

WHAT A RULE READS, AND WHERE IT IS HELD.

- The product's CLASS. An entry of the project's products catalogue
  (`_catalogue().products`, catalogues.py) states it as its `category`, read as a word
  by `CLASS_OF_CATEGORY` (each protein category a protein; a human milk oligosaccharide,
  a terpene and a glycoside a small molecule; a biopolymer a polymer); the catalogue
  stores a category of only these twelve (`catalogues.ProductCategory`), and an entry
  may state none. A product the catalogue has no entry for but thermosteam's library is
  asked about by name (`thermo.CHEMICALS`, ethanol tonight) is a small molecule when the
  library gives it a normal boiling point (`Tb`, the `volatility` artifact's
  `boilingPoint`): a chemical that boils as a pure compound. A class nobody states is
  missing, never guessed from a name. The host is a strain the catalogue has
  (`_catalogue().strains`).
- SECRETED OR INTRACELLULAR (`location`), as a catalogue entry states it; an
  entry that states none leaves a protein or a polymer naming it missing.
- VOLATILITY: thermosteam's answer, one `volatility` artifact (`thermo.volatility`):
  which of the product and water boils first (`lighter`, a word read from the two normal
  boiling points the same answer has), and whether the library's own vapour-liquid
  equilibrium gives the pair a minimum-boiling azeotrope (`azeotrope`). What counts as
  volatile is that word, never a typed temperature. A product the library is not asked
  about here is missing (`VolatilityMissing`).
- MOLECULAR WEIGHT AND ISOELECTRIC POINT: Biopython's ProtParam on the sequence the
  product's entry carries, one `protparam` artifact (`protparam.of_product`). No
  sequence: missing (`ProtParamMissing`).
- THE INLET'S pH, which decides with the isoelectric point which exchanger a protein
  binds. No inlet has one here: a simulation's states are cells, sugar and product, a
  run's stream table stores no pH, and a typed inlet takes concentrations, a temperature
  and a pressure. So a capture step's mode waits, and its reason says why.

THE RULES (`RULES`, each with its basis in words):

- small molecule, lighter than water → separate by boiling (`distillation`,
  the beer column); a flash drum (`flash`) is the single-stage step the rule
  also names, a person's choice in the Builder;
- and when thermosteam finds a minimum-boiling azeotrope with water → a
  dehydration step after it (`molecular-sieve`): the column's top cannot pass
  the azeotrope;
- small molecule, heavier than water → extraction into a solvent (`lle`), the
  rule's first; crystallisation (`crystallisation`) is its second, and no
  property read here (a solubility is not) says which, so the first is
  proposed and the reason names the other;
- secreted protein → clarify (`centrifugation`, the liquid on; a clarifier the settling
  alternative), concentrate (`uf-df`, alongside the molecular weight), capture
  (`chromatography`, its mode keyed on the isoelectric point against the inlet's pH;
  with no pH it waits), polish (`chromatography` again, alongside the molecular weight,
  its mode waiting), formulate (`spray-dry`);
- intracellular protein → harvest (`centrifugation`, the cake on), disrupt
  (`cell-disruption`), clarify (`centrifugation`, the liquid on), then as
  secreted from concentrate on;
- intracellular polymer → harvest (`centrifugation`, the cake on), digest
  (`cell-disruption`, the cells broken to free the granules; extraction, `lle`,
  is the other step the rule names), wash (`centrifugation`, the solids on),
  dry (`drying-drum`, a wet solid's dryer).

A product whose class is not stated, or whose class's deciding property is
missing, proposes nothing (`train` is null) and names each missing property.
A rule that would need a typed number is left out: no membrane cut-off is
chosen from the molecular weight (it would need a typed ratio), and no
polishing mode is chosen from it (a size threshold would be typed).

KEPT: nothing but the property artifacts §7.1's functions keep (`volatility`,
`protparam`), each computed once and read back after. Rule 1 holds: no number
in this file, and no number in a reason's words.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from types import SimpleNamespace
from typing import Any

from ..models import ProposalMissing, ProposalReason, TrainInlet, TrainProposal, TrainSpec, TrainUnitSpec

PROTEIN, SMALL, POLYMER = "protein", "small molecule", "polymer"
SECRETED, INTRACELLULAR = "secreted", "intracellular"
LOCATIONS = (SECRETED, INTRACELLULAR)
SIMULATION = "fermos.simulation"
AID = re.compile(r"[0-9a-f]{16}")
ONWARD, WASTE = "onward", "waste"

# The products catalogue's categories, read as a class (a word a category names).
CLASS_OF_CATEGORY = {
    "molecular_biology_enzyme": PROTEIN,
    "diagnostic": PROTEIN,
    "research_protein": PROTEIN,
    "food_protein": PROTEIN,
    "sweet_protein": PROTEIN,
    "structural_protein": PROTEIN,
    "industrial_enzyme": PROTEIN,
    "therapeutic_protein": PROTEIN,
    "hmo": SMALL,
    "terpene": SMALL,
    "glycoside": SMALL,
    "biopolymer": POLYMER,
}

# A unit's id in a proposal: a letter-led prefix by catalogue type and a count
# (BioSTEAM's ids take letters, digits and underscores). Structural words.
PREFIX = {"centrifugation": "C", "clarifier": "C", "distillation": "D", "flash": "F", "molecular-sieve": "MS",
          "lle": "X", "crystallisation": "K", "uf-df": "UF", "chromatography": "CH", "spray-dry": "SD",
          "cell-disruption": "H", "drying-drum": "DD"}


class ProposeUnknown(LookupError):
    """No such product: a 404."""


class ProposeRefused(ValueError):
    """A proposal that cannot be asked as asked, in words: a 422."""


@dataclass(frozen=True)
class Rule:
    id: str
    unit: str
    # What the rule does and why, in words; the basis of every reason it gives.
    words: str


RULES: dict[str, Rule] = {r.id: r for r in (
    Rule("volatile-separate", "distillation",
         "The product boils at a lower temperature than water, so a distillation column (BioSTEAM's "
         "BinaryDistillation) separates it from the broth. A single-stage flash drum is an alternative in "
         "the Builder."),
    Rule("azeotrope-dehydrate", "molecular-sieve",
         "The product and water form a minimum-boiling azeotrope, which limits the purity of the "
         "distillate. A molecular sieve removes the remaining water."),
    Rule("nonvolatile-extract", "lle",
         "The product boils at a higher temperature than water, so it stays in the liquid when water is "
         "boiled off. Solvent extraction captures it. Crystallization is an alternative, but the proposal "
         "has no solubility data to compare the two."),
    Rule("secreted-clarify", "centrifugation",
         "The product is secreted, so it stays in the liquid when a solids centrifuge removes the cells. A"
         " clarifier is an alternative."),
    Rule("intracellular-harvest", "centrifugation",
         "The product stays inside the cells. A solids centrifuge collects the cells, and the spent liquid"
         " goes to waste."),
    Rule("intracellular-disrupt", "cell-disruption",
         "A homogenizer or bead mill breaks the cells and releases the product into the liquid."),
    Rule("disrupted-clarify", "centrifugation",
         "A centrifuge removes the cell debris from the liquid that contains the product."),
    Rule("protein-concentrate", "uf-df",
         "Ultrafiltration retains the protein while water and small solutes pass through the membrane, and"
         " diafiltration washes it. The sieving coefficients need values from a record or a person. The "
         "proposal does not choose a membrane cut-off from the molecular weight."),
    Rule("protein-capture", "chromatography",
         "An ion-exchange column captures the protein by its charge. If the isoelectric point (ProtParam) "
         "is above the inlet pH, the protein is positively charged and binds a cation exchanger. If it is "
         "below the inlet pH, the protein is negatively charged and binds an anion exchanger."),
    Rule("protein-polish", "chromatography",
         "A second column removes the remaining impurities. The molecular weight (ProtParam) is shown for "
         "separation by size. Select the column mode in the Builder."),
    Rule("protein-formulate", "spray-dry",
         "A spray dryer turns the purified liquid into a dry powder."),
    Rule("polymer-harvest", "centrifugation",
         "The polymer is stored inside the cells. A solids centrifuge collects the cells, and the spent "
         "liquid goes to waste."),
    Rule("polymer-digest", "cell-disruption",
         "The cells are broken open to release the polymer granules. Solvent extraction is an alternative."),
    Rule("polymer-wash", "centrifugation",
         "A centrifuge separates the granules from the cell residue and washes them. The liquid goes to "
         "waste."),
    Rule("polymer-dry", "drying-drum",
         "A drum dryer dries the washed granules. A spray dryer is for liquids."),
)}


# ── what is on file ─────────────────────────────────────────────────────


def _catalogue() -> Any:
    """The products and strains on file, from the open project's catalogues
    (catalogues.py): a proposal's host is a strain kept there."""
    from .. import catalogues

    return SimpleNamespace(products=tuple(catalogues.as_products()), strains=tuple(catalogues.as_hosts()))


def _molecules() -> dict[str, dict[str, Any]]:
    return {str(m["id"]): m for m in _catalogue().products}


def _hosts() -> dict[str, dict[str, Any]]:
    return {str(h["id"]): h for h in _catalogue().strains}


def _program(product: str, entry: dict[str, Any] | None, host: dict[str, Any]) -> tuple[str, str | None]:
    """The chemical set the train builds on (`train_spec.chemical_set`): the
    one the product's entry or the host names when pureOS holds it, else the
    one pureOS holds, with words saying so."""
    from .train_spec import TrainRefused, chemical_set

    named = (entry or {}).get("program") or host.get("program")
    try:
        program = chemical_set(named)
    except TrainRefused as e:
        raise ProposeRefused(str(e)) from None
    if named == program:
        return program, None
    return program, (f"Neither product {product} nor host {host['id']} specifies a chemical set. The train uses "
                     f"{program}, the only set available in pureOS.")


def _inlet(product: str, inlet_ref: str | None) -> tuple[TrainInlet, str]:
    """The inlet a proposal names, as `TrainInlet`, with words for the notes: none (typed
    by a person in the Builder), a saved simulation's harvest by its artifact id, or a
    saved run's stream as `<artifact id>/<stream id>`, the form pureos_build's
    `inletRef` takes (`build.STREAM_SEP`)."""
    from .. import artifacts, proforma
    from . import train_spec
    from .build import STREAM_SEP

    ref = (inlet_ref or "").strip()
    if not ref:
        return TrainInlet(kind="typed"), ("No inlet is selected. Enter its broth flow and composition in the Builder.")
    aid, sep, stream = ref.partition(STREAM_SEP)
    if not AID.fullmatch(aid):
        raise ProposeRefused(f"the inlet must be the id of a saved artifact, or a saved run and one of its streams as "
                             f"<artifact id>{STREAM_SEP}<stream id>. {ref!r} is neither")
    try:
        art = artifacts.get(aid)
    except artifacts.ArtifactNotFound:
        raise ProposeRefused(f"there is no saved artifact {aid} to use as the train's inlet") from None
    try:
        if art.tool == SIMULATION:
            if sep:
                raise ProposeRefused(f"the inlet is the whole harvest of simulation {aid}. Enter its id without a stream")
            made = (art.output or {}).get("product") if isinstance(art.output, dict) else None
            if made and made != product:
                raise ProposeRefused(f"simulation {aid} makes {made}, but the proposal is for {product}")
            return TrainInlet(kind="simulation", ref=aid), (f"The inlet is the broth at harvest from simulation {aid}. Its "
                                                            "flow needs a vessel design for that simulation or a value entered in the Builder.")
        if art.tool in train_spec.STREAM_TOOLS:
            if not stream:
                raise ProposeRefused(f"select a stream of run {aid}. Enter it as {aid}{STREAM_SEP}<stream id>")
            if not any(s.id == stream for s in proforma.tables_of(art).streams):
                raise ProposeRefused(f"run {aid} has no stream {stream}")
            return TrainInlet(kind="run-stream", ref=aid, streamId=stream), (
                f"The inlet is stream {stream} of run {aid}.")
    except train_spec.TrainRefused as e:
        raise ProposeRefused(str(e)) from None
    raise ProposeRefused(f"artifact {aid} is a {art.tool} artifact. The inlet must be the harvest of a saved fermOS simulation "
                         f"({SIMULATION}) or a stream of a saved run ({', '.join(train_spec.STREAM_TOOLS)})")


# ── the properties (§7.1's functions keep their artifacts) ─────────────


def _volatility(product: str) -> tuple[Any | None, str | None]:
    """(the volatility artifact, None), or (None, why it is missing)."""
    from .. import thermo

    try:
        return thermo.volatility(product), None
    except thermo.VolatilityMissing as e:
        return None, str(e)
    except thermo.ThermoRefused as e:
        raise ProposeRefused(str(e)) from None


def _protparam(product: str) -> tuple[Any | None, str | None]:
    from .. import protparam

    try:
        return protparam.of_product(product), None
    except protparam.ProtParamMissing as e:
        return None, str(e)
    except protparam.ProtParamRefused as e:
        raise ProposeRefused(str(e)) from None


def capture_mode(isoelectric_point: float, ph: float | None) -> tuple[str | None, str]:
    """The capture rule on the isoelectric point against the inlet's pH: the
    mode word it would choose and its words, or (None, why it waits). Two read
    numbers compared; no threshold of the proposer's own."""
    if ph is None:
        return None, ("The inlet has no pH value, so the exchanger type could not be determined. Select the mode in "
                      "the Builder")
    if isoelectric_point > ph:
        return "iex", ("The isoelectric point is above the inlet pH, so the protein has a net positive charge and "
                       "binds a cation exchanger (iex)")
    if isoelectric_point < ph:
        return "iex", ("The isoelectric point is below the inlet pH, so the protein has a net negative charge and "
                       "binds an anion exchanger (iex)")
    return None, "The isoelectric point equals the inlet pH, so the protein has no net charge and does not bind an ion exchanger"


# ── the proposal ───────────────────────────────────────────────────────


class _Train:
    """Units and reasons as the rules add them."""

    def __init__(self) -> None:
        self.units: list[TrainUnitSpec] = []
        self.reasons: list[ProposalReason] = []
        # The units under each id prefix so far: the next one's count is how many.
        self._by_prefix: dict[str, list[str]] = {}

    def add(self, rule_id: str, prop: str, artifact_id: str | None, words: str,
            outlets: dict[str, str] | None = None) -> None:
        rule = RULES[rule_id]
        prefix = PREFIX[rule.unit]
        same = self._by_prefix.setdefault(prefix, [])
        same.append(rule.unit)
        uid = f"{prefix}{len(same)}"
        self.units.append(TrainUnitSpec(id=uid, type=rule.unit, outlets=dict(outlets or {})))
        self.reasons.append(ProposalReason(unitId=uid, rule=rule.id, property=prop, artifactId=artifact_id,
                                           words=f"{rule.words} Basis: {words}."))


def _small(t: _Train, vol: Any, missing: list[ProposalMissing], notes: list[str]) -> bool:
    """The small-molecule rules on a volatility answer; False when its
    deciding property is missing."""
    from .. import thermo

    o = thermo.volatility_of(vol)
    if o.lighter is None:
        missing.append(ProposalMissing(property="boilingPoint", why=(
            f"it is unknown whether {o.chemical} or {o.partner} boils first, because thermosteam has no normal "
            f"boiling point for one of them ({vol.id})")))
        return False
    if o.lighter == o.chemical:
        t.add("volatile-separate", "boilingPoint", vol.id,
              f"thermosteam gives {o.chemical} a lower normal boiling point than {o.partner}")
        if o.azeotrope is True:
            t.add("azeotrope-dehydrate", "azeotrope", vol.id,
                  f"thermosteam found a minimum-boiling azeotrope of {o.chemical} and {o.partner}")
        elif o.azeotrope is False:
            notes.append(f"thermosteam found no minimum-boiling azeotrope of {o.chemical} and {o.partner} at the "
                         "compositions it checked, so the train has no dehydration step after the column.")
        else:
            missing.append(ProposalMissing(property="azeotrope", why=(
                f"thermosteam ({vol.id}) did not determine whether {o.chemical} and {o.partner} form an azeotrope, so it "
                "is unknown whether the train needs a dehydration step after the column")))
        return True
    t.add("nonvolatile-extract", "boilingPoint", vol.id,
          f"thermosteam gives {o.chemical} a higher normal boiling point than {o.partner}")
    return True


def _protein(t: _Train, location: str, pp: Any) -> None:
    from .. import protparam

    o = protparam.output_of(pp)
    if location == INTRACELLULAR:
        t.add("intracellular-harvest", "location", None, "the products catalogue says the product stays in the cells",
              outlets={"cake": ONWARD, "liquid": WASTE})
        t.add("intracellular-disrupt", "location", None, "the products catalogue says the product stays in the cells")
        t.add("disrupted-clarify", "location", None, "the product is in the liquid after the cells are broken")
    else:
        t.add("secreted-clarify", "location", None, "the products catalogue says the product is secreted")
    t.add("protein-concentrate", "molecularWeight", pp.id, "molecular weight of the product chain, from ProtParam")
    _, why = capture_mode(o.isoelectricPoint, None)
    t.add("protein-capture", "isoelectricPoint", pp.id, f"isoelectric point of the product chain, from ProtParam. {why}")
    t.add("protein-polish", "molecularWeight", pp.id, "molecular weight of the product chain, from ProtParam")
    t.add("protein-formulate", "class", None, "the products catalogue classes the product as a protein")


def _polymer(t: _Train) -> None:
    said = "the products catalogue says the polymer stays in the cells"
    t.add("polymer-harvest", "location", None, said, outlets={"cake": ONWARD, "liquid": WASTE})
    t.add("polymer-digest", "location", None, said)
    t.add("polymer-wash", "class", None, "the products catalogue classes the product as a polymer",
          outlets={"cake": ONWARD, "liquid": WASTE})
    t.add("polymer-dry", "class", None, "the products catalogue classes the product as a polymer")


def propose(product: str, host: str, inlet_ref: str | None = None) -> TrainProposal:
    """A train for `product` made in `host`, proposed by the written rules:
    every unit at its library defaults or waiting, each with its reason; or
    none, naming what is missing. `ProposeUnknown` for a product neither the
    products catalogue nor thermo.CHEMICALS holds; `ProposeRefused` in words
    otherwise (an unknown host, an inlet that is not one, a sequence ProtParam
    cannot read, a chemical the library lacks).
    A worker that cannot answer raises its own error (the endpoint's 503)."""
    from .. import thermo
    from . import train_spec

    pid, hid = (product or "").strip(), (host or "").strip()
    if not pid:
        raise ProposeRefused("enter the id of the product")
    if not hid:
        raise ProposeRefused("enter the id of the host, the strain that makes the product")
    entry = _molecules().get(pid)
    chemical = thermo.CHEMICALS.get(pid)
    if entry is None and chemical is None:
        named = ", ".join(sorted(thermo.CHEMICALS))
        raise ProposeUnknown(f"there is no product {pid!r} in the products catalogue, and it is not one of the chemicals "
                             f"thermosteam looks up here ({named})")
    hosts = _hosts()
    h = hosts.get(hid)
    if h is None:
        raise ProposeRefused(f"there is no host {hid!r} among the available strains. Enter the id of the strain that makes "
                             "the product")
    program, program_words = _program(pid, entry, h)
    inlet, inlet_words = _inlet(pid, inlet_ref)
    missing: list[ProposalMissing] = []
    notes: list[str] = [program_words] if program_words else []
    read: list[str] = []
    t = _Train()
    product_class: str | None = None
    vol = None
    if entry is not None:
        product_class = CLASS_OF_CATEGORY.get(str(entry.get("category") or ""))
        if product_class is None and not entry.get("category"):
            missing.append(ProposalMissing(property="class", why=(
                f"{pid} has no category in the products catalogue. The category determines whether it is treated as a "
                "protein, a small molecule or a polymer")))
        elif product_class is None:
            missing.append(ProposalMissing(property="class", why=(
                f"the category of {pid}, {entry.get('category')!r}, does not identify it as a protein, a small molecule "
                "or a polymer")))
        else:
            notes.append(f"{pid} is treated as a {product_class}, based on its category in the products catalogue.")
    else:
        vol, why = _volatility(pid)
        if vol is None:  # unreachable while CHEMICALS names it, said all the same
            missing.append(ProposalMissing(property="volatility", why=str(why)))
        else:
            read.append(vol.id)
            if thermo.volatility_of(vol).boilingPoint is None:
                missing.append(ProposalMissing(property="class", why=(
                    f"{pid} is not in the products catalogue, and thermosteam ({vol.id}) has no normal boiling point for "
                    "it, so its class is unknown")))
            else:
                product_class = SMALL
                notes.append(f"{pid} is treated as a {SMALL} because thermosteam has a normal boiling point for it. It is "
                             "not in the products catalogue.")
    location = str(entry.get("location") or "") if entry else ""
    if product_class == SMALL:
        if vol is None:
            vol, why = _volatility(pid)
            if vol is None:
                missing.append(ProposalMissing(property="volatility", why=str(why)))
            else:
                read.append(vol.id)
        if vol is not None:
            _small(t, vol, missing, notes)
    elif product_class in (PROTEIN, POLYMER):
        if location not in LOCATIONS:
            missing.append(ProposalMissing(property="location", why=(
                f"the products catalogue does not say whether {pid} is secreted or stays in the cells (`location`). Add "
                "it with its source in Catalogues")))
        if product_class == PROTEIN:
            pp, why = _protparam(pid)
            if pp is None:
                missing.append(ProposalMissing(property="sequence", why=str(why)))
            else:
                read.append(pp.id)
                if location in LOCATIONS:
                    _protein(t, location, pp)
        elif location == SECRETED:
            missing.append(ProposalMissing(property="location", why=(
                f"{pid} is a secreted polymer. The proposal rules only cover polymers stored inside cells")))
        elif location == INTRACELLULAR:
            _polymer(t)
    train = None
    if t.units:
        name = (entry or {}).get("name") or pid
        train = TrainSpec(id=f"proposed-{pid}", name=f"Proposed train for {name}", program=program, product=pid,
                          inlet=inlet, units=t.units)
        said = train_spec.validate(train)
        if said:  # a defect in a rule, never a person's: said whole
            raise ProposeRefused("the proposed train is not valid: " + "; ".join(said))
        notes += [inlet_words,
                  "Every unit uses its library defaults. A parameter with no default needs a value from a record or "
                  "a person in the Builder before the train can run."]
    else:
        notes.append("No train is proposed because the properties listed as missing are needed.")
    return TrainProposal(product=pid, host=hid, program=program, productClass=product_class, train=train,
                    reasons=t.reasons if train is not None else [], missing=missing, artifacts=read, notes=notes)


def evidence(proposal: TrainProposal) -> list[Any]:
    """The properties a proposal read, each its own `Evidence`
    (`<artifact id>:<property>`), from the artifacts it names."""
    from .. import artifacts, protparam, thermo

    out = []
    for aid in proposal.artifacts:
        art = artifacts.get(aid)
        if art.tool == thermo.VOLATILITY:
            out += thermo.volatility_evidence(art)
        elif art.tool == protparam.TOOL:
            out += protparam.evidence_of(art)
    return out
