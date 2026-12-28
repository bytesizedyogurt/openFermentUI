// One utility loop in two runs: what each branch adds to its load in either, how that moved, and what the moves come to.
// A loop's load is the sum of its branches, so the change of the load is the sum of theirs. Both are worked out from the
// two records at full precision, and rounded only where they are written. A load that stands the same can depend on
// branches that moved against each other, so the moves are told whatever they come to.
import { loopOf, type FlowsheetSheet, type UtilityLoop } from '@/lib/sheet';

/** A relative change too small to read as one: rounding in the solver's last figures. */
const STILL = 1e-5;
export const changed = (a: number, b: number) => Math.abs(b - a) > STILL * Math.max(Math.abs(a), Math.abs(b), 1e-12);

/** A sum that keeps what each addition would round away. */
export function exactly(list: number[]): number {
  let sum = 0;
  let lost = 0;
  for (const n of list) {
    const next = sum + n;
    lost += Math.abs(sum) >= Math.abs(n) ? sum - next + n : n - next + sum;
    sum = next;
  }
  return sum + lost;
}

/** What each counted unit adds to its loop's load, by unit id: its duty taken the way the loop runs, so what heat
 *  integration saves, and a duty that runs against the loop, comes off. Together they are the load. */
export function partsOf(loop: UtilityLoop | undefined): Map<string, number> {
  const list = (loop?.users ?? []).flatMap((u) => (u.counted && typeof u.duty.value === 'number' ? [[u.unitId, u.duty.value] as const] : []));
  const way = exactly(list.map(([, q]) => q)) < 0 ? -1 : 1;
  return new Map(list.map(([id, q]) => [id, q * way]));
}

export interface Branch {
  unitId: string;
  ref: string;
  /** What it adds to the load in each run; null where that run counts no such branch. */
  a: number | null;
  b: number | null;
  /** The alternative's less the baseline's, a branch that one run lacks counted as nothing there. */
  change: number;
  moved: boolean;
}
export interface LoopChange {
  id: string;
  label: string;
  unit: string;
  /** The load each run's record states; null where that run has no such loop. */
  a: number | null;
  b: number | null;
  change: number;
  moved: boolean;
  /** Every branch of either run, the one that moved furthest first. */
  branches: Branch[];
  /** What the branches' changes add up to. */
  sum: number;
}

/** The loop in both runs; null where neither has it, or where they write its duties in units that cannot be set side by side. */
export function loopChange({ base, other }: { base: FlowsheetSheet; other: FlowsheetSheet }, id: string | null | undefined): LoopChange | null {
  const [p, q] = [loopOf(base, id), loopOf(other, id)];
  const one = q ?? p;
  if (!one) return null;
  const units = new Set([p, q].flatMap((l) => (l ? [l.load?.unit, ...l.users.filter((u) => u.counted).map((u) => u.duty.unit)] : [])).filter((u) => u !== undefined));
  if (units.size !== 1) return null;
  const [mine, theirs] = [partsOf(p), partsOf(q)];
  const branches = [...new Set([...mine.keys(), ...theirs.keys()])].map((unitId): Branch => {
    const [a, b] = [mine.get(unitId) ?? null, theirs.get(unitId) ?? null];
    const ref = [p, q].flatMap((l) => l?.users ?? []).find((u) => u.unitId === unitId)!.duty.ref;
    return { unitId, ref, a, b, change: (b ?? 0) - (a ?? 0), moved: a === null || b === null || changed(a, b) };
  });
  const load = (l: UtilityLoop | undefined) => (typeof l?.load?.value === 'number' ? l.load.value : null);
  const [a, b] = [load(p), load(q)];
  return {
    id: one.id,
    label: one.label,
    unit: [...units][0]!,
    a,
    b,
    change: (b ?? 0) - (a ?? 0),
    moved: a === null || b === null || changed(a, b),
    branches: branches.sort((x, y) => Number(y.moved) - Number(x.moved) || Math.abs(y.change) - Math.abs(x.change) || x.unitId.localeCompare(y.unitId, 'en', { numeric: true })),
    sum: exactly(branches.map((x) => x.change)),
  };
}
