"""A structural formula from a SMILES string (docs/api/sff.md, Scales).

`read` takes the atoms and bonds a SMILES string states, with the hydrogens
each atom carries by its usual valence, and `draw` lays them out on a page: a
ring as a regular polygon, a chain as a zigzag with 120 degrees at each atom, a
bond everywhere one length. A drawing says which atoms are joined and by what
bond. Its angles and lengths are the drawing's own, and the handedness a SMILES
string may state is left out.
"""
from __future__ import annotations

import math
from collections import deque
from dataclasses import dataclass, field

from ..models import MoleculeAtom, MoleculeBond

# The atoms SMILES writes without brackets, with the valences their hydrogens fill.
_VALENCES = {"B": (3,), "C": (4,), "N": (3, 5), "O": (2,), "P": (3, 5), "S": (2, 4, 6), "F": (1,), "Cl": (1,), "Br": (1,), "I": (1,)}
_ORDERS = {"-": 1.0, "=": 2.0, "#": 3.0, ":": 1.5, "/": 1.0, "\\": 1.0}
# Between two double bonds these hold a pair of electrons as well, which bends the angle: sulfur dioxide.
_BENT = ("O", "S", "Se", "Te")
# Two atoms with no bond between them, drawn nearer than this, stand on each other.
CLEAR = 0.75
# Two atoms as near as this read as one. A flat drawing that has such a pair is drawn as a cage is, its angles given up.
AS_ONE = 0.35
MOST_ATOMS = 80
Point = tuple[float, float]


class SmilesRefused(ValueError):
    """The string is no SMILES this reads, with the reason."""


@dataclass
class Atom:
    element: str
    aromatic: bool = False
    charge: int = 0
    # Hydrogens a bracketed atom states; None for one whose valence gives them.
    stated: int | None = None


@dataclass
class Molecule:
    atoms: list[Atom] = field(default_factory=list)
    bonds: list[tuple[int, int, float]] = field(default_factory=list)

    def near(self) -> list[dict[int, float]]:
        out: list[dict[int, float]] = [{} for _ in self.atoms]
        for a, b, order in self.bonds:
            out[a][b] = out[b][a] = order
        return out

    def hydrogens(self, i: int) -> int:
        """The hydrogens an atom carries: those its brackets state, else what its lowest fitting valence leaves open. An
        atom of an aromatic ring gives one electron to the ring alongside its bonds, and takes its lowest valence only:
        the sulfur of a thiophene and the nitrogen a chain hangs on carry none."""
        atom = self.atoms[i]
        if atom.stated is not None:
            return atom.stated
        orders = [order for a, b, order in self.bonds if i in (a, b)]
        if atom.aromatic:
            return max(0, _VALENCES[atom.element][0] - 1 - int(sum(1 if order == 1.5 else order for order in orders)))
        used = sum(orders)
        fits = next((v for v in _VALENCES[atom.element] if v >= used), None)
        return int(fits - used) if fits is not None else 0


# ── reading ─────────────────────────────────────────────────────────────


def _bracket(body: str) -> Atom:
    at = 0
    while at < len(body) and body[at].isdigit():  # an isotope, which a formula leaves out but for hydrogen's two
        at += 1
    isotope = body[:at]
    if at < len(body) - 1 and body[at].isupper() and body[at + 1].islower():
        element, at = body[at:at + 2], at + 2
    elif at < len(body) and body[at].isalpha():
        element, at = body[at], at + 1
    else:
        raise SmilesRefused(f"[{body}] names no element")
    aromatic = element.islower()
    while at < len(body) and body[at] == "@":
        at += 1
    held = 0
    if at < len(body) and body[at] == "H":
        at += 1
        digits = ""
        while at < len(body) and body[at].isdigit():
            digits, at = digits + body[at], at + 1
        held = int(digits or 1)
    charge = 0
    while at < len(body) and body[at] in "+-":
        sign, at = (1 if body[at] == "+" else -1), at + 1
        digits = ""
        while at < len(body) and body[at].isdigit():
            digits, at = digits + body[at], at + 1
        charge += sign * int(digits or 1)
    if at < len(body) and body[at] != ":":
        raise SmilesRefused(f"[{body}] holds {body[at]!r}, which this does not read")
    heavy = {"2": "D", "3": "T"}.get(isotope) if element == "H" else None
    return Atom(heavy or element.capitalize(), aromatic, charge, held)


def _bare(text: str, at: int) -> tuple[Atom, int] | None:
    """An atom written without brackets, and where it ends."""
    if text[at:at + 2] in ("Cl", "Br"):
        return Atom(text[at:at + 2]), at + 2
    if text[at] in "BCNOPSFI":
        return Atom(text[at]), at + 1
    if text[at] in "bcnops":
        return Atom(text[at].upper(), aromatic=True), at + 1
    return None


def read(smiles: str) -> Molecule:
    """The atoms and bonds a SMILES string states; SmilesRefused in words for one it cannot read."""
    out = Molecule()
    branches: list[int | None] = []
    open_rings: dict[int, tuple[int, float | None]] = {}
    last: int | None = None
    bond: float | None = None
    at = 0

    def join(a: int, b: int, order: float | None) -> None:
        if order is None:
            order = 1.5 if out.atoms[a].aromatic and out.atoms[b].aromatic else 1.0
        if a == b or any({a, b} == {x, y} for x, y, _ in out.bonds):
            raise SmilesRefused("two bonds join one pair of atoms")
        out.bonds.append((a, b, order))

    while at < len(smiles):
        c = smiles[at]
        if c == "[":
            end = smiles.find("]", at)
            if end < 0:
                raise SmilesRefused("a bracket is left open")
            got: tuple[Atom, int] | None = (_bracket(smiles[at + 1:end]), end + 1)
        else:
            got = _bare(smiles, at)
        if got is not None:
            atom, at = got
            out.atoms.append(atom)
            if last is not None:
                join(last, len(out.atoms) - 1, bond)
            last, bond = len(out.atoms) - 1, None
            continue
        if c in _ORDERS:
            if bond is not None or last is None:
                raise SmilesRefused("a bond stands with no atom before it")
            bond = _ORDERS[c]
        elif c == "(":
            branches.append(last)
        elif c == ")":
            if not branches:
                raise SmilesRefused("a branch closes that was never opened")
            last = branches.pop()
        elif c == ".":
            last, bond = None, None
        elif c.isdigit() or c == "%":
            digits = smiles[at + 1:at + 3] if c == "%" else c
            if not (digits.isascii() and digits.isdigit()):
                raise SmilesRefused("a ring is numbered by no number")
            number, at = int(digits), at + (2 if c == "%" else 0)
            if last is None:
                raise SmilesRefused("a ring closes on no atom")
            if number in open_rings:
                other, order = open_rings.pop(number)
                join(other, last, bond if bond is not None else order)
            else:
                open_rings[number] = (last, bond)
            bond = None
        else:
            raise SmilesRefused(f"{c!r} is no SMILES this reads")
        at += 1
    if bond is not None:
        raise SmilesRefused("the string ends in a bond that leads to no atom")
    if open_rings or branches or not out.atoms:
        raise SmilesRefused("the string ends with a ring or a branch left open" if out.atoms else "the string names no atom")
    return out


# ── what the atoms say of the whole ─────────────────────────────────────


_NOBLE = frozenset("He Ne Ar Kr Xe Rn".split())
_NONMETALS = _NOBLE | frozenset("H D T B C N O F Si P S Cl Ge As Se Br Te I At".split())


def lattice(mol: Molecule) -> str | None:
    """`ions` for a salt or a metal's oxide and `network` for silica: a solid of these holds no separate molecule, and
    their structure is one formula unit. `element` for one written as a lone atom. None for a molecule."""
    near = mol.near()
    if len(mol.atoms) == 1 and not mol.hydrogens(0) and not mol.atoms[0].charge and mol.atoms[0].element not in _NOBLE:
        return "element"
    if len(_pieces(mol)) > 1 and any(a.charge for a in mol.atoms):
        return "ions"
    for atom, by in zip(mol.atoms, near):
        # A metal held by carbon only, as in a metal alkyl, is part of a molecule.
        if atom.element not in _NONMETALS and any(mol.atoms[y].element != "C" for y in by):
            return "ions"
        if atom.element == "Si" and any(order == 2 and mol.atoms[y].element == "O" for y, order in by.items()):
            return "network"
    return None


def open_sugar(mol: Molecule) -> bool:
    """Whether a structure shows a sugar's open chain: an aldehyde or a ketone on a chain whose carbons each have an
    oxygen, three of them a hydroxyl. Such a chain closes into a ring."""
    near = mol.near()
    ringed = {x for r in rings_of(mol) for x in r}

    def oxygens(c: int, order: float) -> list[int]:
        return [y for y, o in near[c].items() if o == order and mol.atoms[y].element == "O"]

    chain = {i for i, a in enumerate(mol.atoms) if a.element == "C" and i not in ringed}
    for start in chain:
        if not oxygens(start, 2) or oxygens(start, 1) or any(mol.atoms[y].element not in ("C", "O") for y in near[start]):
            continue
        reached, todo = {start}, [start]
        while todo:
            for y in near[todo.pop()]:
                if y in chain and y not in reached and oxygens(y, 1) and not oxygens(y, 2):
                    reached.add(y)
                    todo.append(y)
        if sum(any(mol.hydrogens(o) == 1 for o in oxygens(c, 1)) for c in reached) >= 3:
            return True
    return False


# ── rings ───────────────────────────────────────────────────────────────


def _way(near: list[dict[int, float]], a: int, b: int) -> list[int] | None:
    """The shortest way from a to b that leaves their own bond out."""
    came: dict[int, int | None] = {a: None}
    todo = deque([a])
    while todo:
        x = todo.popleft()
        for y in near[x]:
            if y in came or {x, y} == {a, b}:
                continue
            came[y] = x
            if y == b:
                path = [y]
                while came[path[-1]] is not None:
                    path.append(came[path[-1]])  # type: ignore[arg-type]
                return path
            todo.append(y)
    return None


def rings_of(mol: Molecule) -> list[list[int]]:
    """The smallest ring through each bond, each ring once, smallest first."""
    near = mol.near()
    found: dict[frozenset[int], list[int]] = {}
    for a, b, _ in mol.bonds:
        ring = _way(near, a, b)
        if ring is not None:
            found.setdefault(frozenset(ring), ring)
    return sorted(found.values(), key=len)


# ── laying out ──────────────────────────────────────────────────────────


def _polygon(a: Point, b: Point, n: int, side: int) -> list[Point]:
    """A regular polygon of n unit sides whose first two corners are a and b, turning to the left (+1) or the right (-1)."""
    out = [a, b]
    turn = side * math.tau / n
    way = math.atan2(b[1] - a[1], b[0] - a[0])
    while len(out) < n:
        way += turn
        out.append((out[-1][0] + math.cos(way), out[-1][1] + math.sin(way)))
    return out


def _turned(ring: list[int], first: int, second: int) -> list[int]:
    """A ring read from `first` on, going by `second`."""
    i = ring.index(first)
    on = ring[i:] + ring[:i]
    return on if on[1] == second else [on[0], *reversed(on[1:])]


class _Page:
    """One connected piece being laid out."""

    def __init__(self, mol: Molecule, piece: list[int], rings: list[list[int]]) -> None:
        self.mol, self.piece, self.near, self.rings = mol, piece, mol.near(), rings
        self.at: dict[int, Point] = {}
        self.tangled = False
        self.ringed = {x for r in rings for x in r}

    def place_rings(self, start: int, middle_way: float) -> None:
        """Every ring joined to `start`, by a shared atom or a shared side. `start` stands already, and the first ring lies
        towards `middle_way`."""
        todo = [r for r in self.rings if start in r]
        done: list[frozenset[int]] = []
        while todo:
            ring = todo.pop(0)
            if frozenset(ring) in done:
                continue
            done.append(frozenset(ring))
            held = [x for x in ring if x in self.at]
            side = [(ring[i - 1], ring[i]) for i in range(len(ring)) if ring[i - 1] in self.at and ring[i] in self.at]
            if len(held) > 2 or (len(held) == 2 and not side):
                self.tangled = self.tangled or any(x not in self.at for x in ring)
                continue
            if side:
                a, b = side[0]
                order = _turned(ring, a, b)
                filled = [self.at[x] for x in self.at if x not in ring]
                corners = max((_polygon(self.at[a], self.at[b], len(ring), s) for s in (1, -1)),
                              key=lambda ps: min((math.dist(p, q) for p in ps[2:] for q in filled), default=9.0))
            else:
                a = held[0]
                way = middle_way if a == start and len(done) == 1 else self._open_way(a)
                order = _turned(ring, a, ring[(ring.index(a) + 1) % len(ring)])
                half = math.pi * (0.5 - 1 / len(ring))
                p = self.at[a]
                corners = _polygon(p, (p[0] + math.cos(way - half), p[1] + math.sin(way - half)), len(ring), 1)
            for x, p in zip(order, corners):
                self.at.setdefault(x, p)
            todo += [r for r in self.rings if frozenset(r) not in done and set(r) & set(ring)]

    def _open_way(self, a: int) -> float:
        """The direction with the most room at an atom: away from the middle of its placed neighbours."""
        ways = [math.atan2(self.at[b][1] - self.at[a][1], self.at[b][0] - self.at[a][0]) for b in self.near[a] if b in self.at]
        if not ways:
            return 0.0
        x, y = sum(map(math.cos, ways)), sum(map(math.sin, ways))
        return math.atan2(-y, -x) if math.hypot(x, y) > 1e-6 else ways[0] + math.pi / 2

    def _depth(self, x: int, came: int) -> int:
        """How far a branch reaches past `came`."""
        seen, todo, far = {came, x}, [(x, 1)], 1
        while todo:
            y, d = todo.pop()
            far = max(far, d)
            for z in self.near[y]:
                if z not in seen:
                    seen.add(z)
                    todo.append((z, d + 1))
        return far

    def _ways(self, x: int, came: int | None, turn: int, n: int) -> list[float]:
        """The directions n further atoms leave x in, the longest branch's first."""
        placed = [math.atan2(self.at[y][1] - self.at[x][1], self.at[y][0] - self.at[x][0]) for y in self.near[x] if y in self.at]
        if came is None or x in self.ringed:
            level = len(self.piece) == 2 or any(self._straight(y) for y in (x, *self.near[x]))
            on = self._open_way(x) if placed else 0.0 if level else math.pi / 6
            if not placed:
                return [on + k * math.tau / max(n, 3 if n > 1 else 1) for k in range(n)] if n != 2 or not self._straight(x) else [0.0, math.pi]
            return [on] if n == 1 else [on + math.pi / 6, on - math.pi / 6] if n == 2 else self._fan(placed, n)
        on = placed[0] + math.pi
        if n == 1:
            return [on if self._straight(x) else on + turn * math.pi / 3]
        if n == 2:
            return [on + turn * math.pi / 3, on - turn * math.pi / 3]
        return [on, on + math.pi / 2, on - math.pi / 2] if n == 3 else self._fan(placed, n)

    def _fan(self, placed: list[float], n: int) -> list[float]:
        """n directions spread evenly over the widest gap between the bonds already drawn, its middle first."""
        ways = sorted(w % math.tau for w in placed)
        gap, low = max(((b - a) or math.tau, a) for a, b in zip(ways, [*ways[1:], ways[0] + math.tau]))
        return sorted((low + gap * k / (n + 1) for k in range(1, n + 1)), key=lambda w: round(abs(w - low - gap / 2), 6))

    def _straight(self, x: int) -> bool:
        """A triple bond makes a straight line, and so do two double bonds at an atom with no electrons left over."""
        orders = sorted(self.near[x].values())
        return len(orders) == 2 and (orders[1] == 3 or (orders == [2, 2] and self.mol.atoms[x].element not in _BENT))

    def grow(self, start: int) -> None:
        self.at[start] = (0.0, 0.0)
        if start in self.ringed:
            self.place_rings(start, 0.0)
        todo: deque[tuple[int, int | None, int]] = deque((x, None, 1) for x in list(self.at))
        while todo:
            x, came, turn = todo.popleft()
            further = sorted((y for y in self.near[x] if y not in self.at), key=lambda y: (-self._depth(y, x), y))
            for y, way in zip(further, self._ways(x, came, turn, len(further))):
                before = set(self.at)
                self.at[y] = (self.at[x][0] + math.cos(way), self.at[x][1] + math.sin(way))
                if y in self.ringed:
                    self.place_rings(y, way)
                    todo.extend((z, None, 1) for z in self.at if z not in before and z != y)
                here = math.remainder(way - (self._from(x, came) or way), math.tau)
                todo.append((y, x, -1 if here >= 0 else 1))

    def _from(self, x: int, came: int | None) -> float | None:
        if came is None:
            return None
        return math.atan2(self.at[x][1] - self.at[came][1], self.at[x][0] - self.at[came][0])

    def stretched(self) -> bool:
        """Whether a bond came out longer than one length: the side of a ring that its neighbours' polygons left open."""
        return any(math.dist(self.at[a], self.at[b]) > 1.01 for a in self.at for b in self.near[a])

    # ── putting right what stands on something else ─────────────────────

    def crowding(self) -> float:
        """How much of the drawing stands on itself: nothing when every pair with no bond is clear."""
        ids = list(self.at)
        out = 0.0
        for i, a in enumerate(ids):
            for b in ids[i + 1:]:
                if b not in self.near[a]:
                    out += max(0.0, CLEAR - math.dist(self.at[a], self.at[b]))
        return out

    def closest(self) -> float:
        """How near two atoms with no bond between them come."""
        ids = list(self.at)
        return min((math.dist(self.at[a], self.at[b]) for i, a in enumerate(ids) for b in ids[i + 1:] if b not in self.near[a]), default=math.inf)

    def _beyond(self, a: int, b: int) -> set[int]:
        """The atoms on b's side of the bond a to b."""
        seen, todo = {a, b}, [b]
        while todo:
            for y in self.near[todo.pop()]:
                if y not in seen:
                    seen.add(y)
                    todo.append(y)
        return seen - {a}

    def clear(self) -> None:
        """Turn or mirror one side of a bond at a time while that leaves less of the drawing on itself."""
        rings = {frozenset((r[i - 1], r[i])) for r in self.rings for i in range(len(r))}
        free = [(a, b) for a, b, _ in self.mol.bonds if a in self.at and frozenset((a, b)) not in rings]
        now = self.crowding()
        for _ in range(12):
            if now < 1e-9:
                return
            best: tuple[float, dict[int, Point]] | None = None
            for a, b in [*free, *((b, a) for a, b in free)]:
                far = self._beyond(a, b)
                for changed in (self._mirrored(a, b, far), self._swung(a, far, math.pi / 3), self._swung(a, far, -math.pi / 3)):
                    held, self.at = self.at, {**self.at, **changed}
                    if not self._stacked(a) and (best is None or self.crowding() < best[0] - 1e-9):
                        best = (self.crowding(), changed)
                    self.at = held
            if best is None or best[0] >= now - 1e-9:
                return
            now = best[0]
            self.at.update(best[1])

    def _stacked(self, a: int) -> bool:
        """Whether two bonds of an atom were swung onto each other."""
        ways = sorted(math.atan2(self.at[y][1] - self.at[a][1], self.at[y][0] - self.at[a][0]) for y in self.near[a])
        return any((q - p) < 0.6 for p, q in zip(ways, ways[1:])) or (len(ways) > 1 and ways[0] + math.tau - ways[-1] < 0.6)

    def _mirrored(self, a: int, b: int, far: set[int]) -> dict[int, Point]:
        (ax, ay), (bx, by) = self.at[a], self.at[b]
        dx, dy = bx - ax, by - ay
        out = {}
        for x in far:
            px, py = self.at[x][0] - ax, self.at[x][1] - ay
            k = 2 * (px * dx + py * dy)
            out[x] = (ax + k * dx - px, ay + k * dy - py)
        return out

    def _swung(self, a: int, far: set[int], by: float) -> dict[int, Point]:
        ax, ay = self.at[a]
        c, s = math.cos(by), math.sin(by)
        return {x: (ax + c * (self.at[x][0] - ax) - s * (self.at[x][1] - ay), ay + s * (self.at[x][0] - ax) + c * (self.at[x][1] - ay)) for x in far}

    def relax(self) -> None:
        """For a cage no polygons lie flat in: pull every pair towards the distance of its shortest way, from a circle,
        then push apart what still stands on something else."""
        ids = self.piece
        steps = {a: self._steps(a) for a in ids}
        self.at = {x: (len(ids) / 5 * math.cos(math.tau * i / len(ids)), len(ids) / 5 * math.sin(math.tau * i / len(ids))) for i, x in enumerate(ids)}
        for _ in range(400):
            for a in ids:
                x = y = weight = 0.0
                for b in ids:
                    if a == b:
                        continue
                    want, w = steps[a][b] ** 0.9, 1 / steps[a][b] ** 2
                    d = math.dist(self.at[a], self.at[b]) or 1e-9
                    x += w * (self.at[b][0] + want * (self.at[a][0] - self.at[b][0]) / d)
                    y += w * (self.at[b][1] + want * (self.at[a][1] - self.at[b][1]) / d)
                    weight += w
                self.at[a] = (x / weight, y / weight)
        self._push()

    def _push(self) -> None:
        """Move two atoms with no bond between them apart until they are clear, each bond held near one length."""
        ids = self.piece
        for k in range(300):
            still = True
            for i, a in enumerate(ids):
                for b in ids[i + 1:]:
                    (ax, ay), (bx, by) = self.at[a], self.at[b]
                    d = math.hypot(bx - ax, by - ay)
                    if b in self.near[a]:
                        by_, still = (1.0 - d) * 0.2, still
                    elif d < CLEAR * 1.1:
                        by_, still = (CLEAR * 1.1 - d) * 0.5, still and d >= CLEAR
                    else:
                        continue
                    # Two atoms on one spot have no direction between them, so each pair is given one of its own.
                    ux, uy = ((bx - ax) / d, (by - ay) / d) if d > 1e-6 else (math.cos(a + 2.4 * b), math.sin(a + 2.4 * b))
                    self.at[a], self.at[b] = (ax - ux * by_ / 2, ay - uy * by_ / 2), (bx + ux * by_ / 2, by + uy * by_ / 2)
            if still and k > 20:
                return

    def _steps(self, a: int) -> dict[int, int]:
        out, todo = {a: 0}, deque([a])
        while todo:
            x = todo.popleft()
            for y in self.near[x]:
                if y not in out:
                    out[y] = out[x] + 1
                    todo.append(y)
        return out


def _pieces(mol: Molecule) -> list[list[int]]:
    near, seen, out = mol.near(), set(), []
    for i in range(len(mol.atoms)):
        if i in seen:
            continue
        piece, todo = [], [i]
        seen.add(i)
        while todo:
            x = todo.pop()
            piece.append(x)
            for y in near[x]:
                if y not in seen:
                    seen.add(y)
                    todo.append(y)
        out.append(sorted(piece))
    return out


def _end(page: _Page) -> int:
    """Where a drawing starts: an end of its longest way, or an atom of its first ring."""
    if page.rings:
        return page.rings[0][0]
    far = max(page.piece, key=lambda x: (page._steps(page.piece[0])[x], -x))
    return max(page.piece, key=lambda x: (page._steps(far)[x], -x))


def places(mol: Molecule) -> list[Point]:
    """Where each atom stands, in lengths of a bond, the middle of the drawing at the origin."""
    out: dict[int, Point] = {}
    left = 0.0
    rings = rings_of(mol)
    for piece in _pieces(mol):
        page = _Page(mol, piece, [r for r in rings if r[0] in piece])
        page.grow(_end(page))
        if page.tangled or len(page.at) < len(piece) or page.stretched():
            page.relax()
        else:
            page.clear()
            if page.closest() < AS_ONE:
                before, closest = page.at, page.closest()
                page.relax()
                if page.closest() <= closest:
                    page.at = before
        xs = [p[0] for p in page.at.values()]
        ys = [p[1] for p in page.at.values()]
        for x, p in page.at.items():
            out[x] = (p[0] - min(xs) + left, p[1] - (min(ys) + max(ys)) / 2)
        left += max(xs) - min(xs) + 1.6
    middle = (max(p[0] for p in out.values()) + min(p[0] for p in out.values())) / 2
    return [(out[i][0] - middle, out[i][1]) for i in range(len(mol.atoms))]


def with_hydrogens(mol: Molecule) -> Molecule:
    """A molecule of one heavy atom with its hydrogens drawn, so that water shows its two bonds."""
    if len(mol.atoms) != 1 or not (n := mol.hydrogens(0)):
        return mol
    return Molecule([Atom(mol.atoms[0].element, charge=mol.atoms[0].charge, stated=0), *(Atom("H", stated=0) for _ in range(n))],
                    [(0, i + 1, 1.0) for i in range(n)])


def draw(smiles: str) -> tuple[list[MoleculeAtom], list[MoleculeBond]]:
    """The atoms and bonds of a structural formula, laid out."""
    mol = with_hydrogens(read(smiles))
    if len(mol.atoms) > MOST_ATOMS:
        raise SmilesRefused(f"the molecule has {len(mol.atoms)} atoms beside its hydrogens, and a drawing takes {MOST_ATOMS}")
    at = places(mol)
    return ([MoleculeAtom(element=a.element, x=round(p[0], 3) + 0.0, y=round(p[1], 3) + 0.0, hydrogens=mol.hydrogens(i), charge=a.charge)
             for i, (a, p) in enumerate(zip(mol.atoms, at))],
            [MoleculeBond(a=a, b=b, order=order) for a, b, order in mol.bonds])
