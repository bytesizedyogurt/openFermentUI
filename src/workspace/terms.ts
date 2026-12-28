// How the contributors of a value add up to it. A sum the service writes as one symbol (Q = ΔH) says little alongside
// its result, so the panel sets out the contributors themselves, each with the sign it enters with, and keeps the
// arrangement only when it gives the service's own result back.
import type { ValueTrace } from '@/lib/sheet';

export interface Term {
  n: number;
  label: string;
  /** What it adds to the result: its own value, or that value taken away. */
  adds: number;
  unit: string;
}

const CLOSE = 1e-9;

/** The first contributors that add up to the result, each added or taken away; null when none do. */
export function termsOf(trace: ValueTrace): Term[] | null {
  const eq = trace.equation;
  if (!eq) return null;
  const list = trace.contributors.filter((c) => c.n !== null && c.unit === eq.resultUnit && typeof c.value === 'number').slice(0, 12);
  for (let k = 1; k <= list.length; k++) {
    const values = list.slice(0, k).map((c) => c.value as number);
    const near = CLOSE * Math.max(...values.map(Math.abs), Math.abs(eq.result));
    for (const signs of trySigns(k)) {
      if (Math.abs(values.reduce((sum, v, i) => sum + signs[i] * v, 0) - eq.result) > near) continue;
      return list.slice(0, k).map((c, i) => ({ n: c.n!, label: c.label, adds: signs[i] * values[i], unit: c.unit }));
    }
  }
  return null;
}

/** Every way to give `k` numbers a sign, all alike first. */
function* trySigns(k: number): Generator<number[]> {
  yield Array(k).fill(1);
  yield Array(k).fill(-1);
  for (let bits = 1; bits < 2 ** k - 1; bits++) yield Array.from({ length: k }, (_, i) => ((bits >> i) & 1 ? -1 : 1));
}
