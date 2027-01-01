// Where a price meets a target: along one input of a run's grid, and across a project's library runs. Every price is
// one the simulator saved or a value interpolated from its grid, and a target is in the same unit.
import { LIBRARY_RUN_TOOL, solvedPriceOf } from '@/lib/proforma';
import type { EngineRun } from '@/lib/studies';
import { givenTo } from '@/workspace/runNames';

/** Where a price meets a target along one input: linear between two neighbouring values, and equal at both ends on a value that meets it. */
export interface Crossing { at: number; low: number; high: number; lowPrice: number; highPrice: number }

/** `prices[i]` is the price at `values[i]`. A case with no price there has a non-finite one, which `unread` counts. */
export function crossings(values: number[], prices: number[], target: number): { met: Crossing[]; min: number | null; max: number | null; unread: number } {
  const points = values.map((value, i) => [value, prices[i]] as const).sort((a, b) => a[0] - b[0]);
  const met: Crossing[] = [];
  points.forEach(([low, lowPrice], i) => {
    if (lowPrice === target) met.push({ at: low, low, high: low, lowPrice, highPrice: lowPrice });
    if (i + 1 === points.length) return;
    const [high, highPrice] = points[i + 1];
    // Strictly opposite sides: an end on the target is the point read above.
    if (Number.isFinite(lowPrice) && Number.isFinite(highPrice) && (lowPrice - target) * (highPrice - target) < 0)
      met.push({ at: low + ((target - lowPrice) / (highPrice - lowPrice)) * (high - low), low, high, lowPrice, highPrice });
  });
  const read = prices.filter(Number.isFinite);
  return { met, min: read.length ? Math.min(...read) : null, max: read.length ? Math.max(...read) : null, unread: prices.length - read.length };
}

/** Finished library runs that differ in one input. `value` is null for a run that leaves the input at the package’s value. */
export interface Series { key: string; input: string; unit: string; priceUnit: string; points: { run: EngineRun; value: number | null; price: number }[] }

/** `input` is the input's key, and `key` names the series. Points keep the order of `runs`. */
export function seriesOf(runs: EngineRun[]): Series[] {
  const priced = runs.flatMap((run) => {
    const price = run.status === 'done' && run.tool === LIBRARY_RUN_TOOL ? solvedPriceOf(run) : null;
    return price ? [{ run, price, set: givenTo(run).set }] : [];
  });
  const inputs = new Set(priced.flatMap((p) => p.set.filter((x) => typeof x.value === 'number').map((x) => x.key)));
  return [...inputs].flatMap((input) => {
    const groups = new Map<string, Series>();
    for (const { run, price, set } of priced) {
      const own = set.find((x) => x.key === input);
      // Two runs hold another input alike when its value and unit match, whoever set it and on whatever day.
      const others = run.inputs.filter((i) => i.name !== input).map((i) => JSON.stringify([i.name, i.quantity.value, i.quantity.unit])).sort();
      const key = JSON.stringify([input, run.toolVersion, price.unit, others]);
      const series = groups.get(key) ?? { key, input, unit: '', priceUnit: price.unit, points: [] };
      // One toolVersion has one unit for an input; an older name of it labels the same number (library.kept_in).
      if (own) series.unit = own.unit ?? '';
      series.points.push({ run, value: own ? Number(own.value) : null, price: price.value });
      groups.set(key, series);
    }
    return [...groups.values()].filter((s) => new Set(s.points.map((p) => p.value)).size > 1);
  });
}
