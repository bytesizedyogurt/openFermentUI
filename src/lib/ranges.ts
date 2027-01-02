// The ranges the service has stored: the percentiles a run reports (`values_of`, core/openferment_core/engine/runs.py)
// and the range each input of a scenario run was sampled over (`_specs`, core/openferment_core/proforma.py).
import { isReading, RUN_TOOL } from './proforma';
import type { BasisInput, BasisSource, EngineRun, Provenance, Quantity } from './studies';

export interface RangeLine {
  runId: string;
  provenance: Provenance;
  /** The 5th percentile. */
  low: number;
  median: number;
  /** The 95th percentile. */
  high: number;
}
/** Lines that may share an axis. `quantity` is `price`, or a forecast's `finals.<role>`. */
export interface RangeGroup {
  quantity: string;
  unit: string;
  basis: string | null;
  lines: RangeLine[];
}

/** Each done run's price percentiles or forecast finals, grouped by quantity, unit and basis. */
export function storedRanges(runs: EngineRun[]): RangeGroup[] {
  const groups = new Map<string, RangeGroup>();
  for (const run of runs) {
    // A done run states its provenance.
    if (run.status !== 'done' || !run.provenance) continue;
    const { id: runId, provenance } = run;
    const values = (Array.isArray(run.outputs.values) ? run.outputs.values : []) as { name: string; quantity: Quantity }[];
    const add = (quantity: string, median: Quantity | undefined, low: unknown, high: unknown) => {
      if (typeof low !== 'number' || typeof median?.value !== 'number' || typeof high !== 'number') return;
      const { unit, basis = null } = median;
      const key = JSON.stringify([quantity, unit, basis]);
      const group = groups.get(key) ?? { quantity, unit, basis, lines: [] };
      group.lines.push({ runId, provenance, low, median: median.value, high });
      groups.set(key, group);
    };
    if (run.tool === RUN_TOOL) {
      const at = (p: string) => values.find((v) => v.name === `quantiles.${p}`)?.quantity;
      add('price', at('p50'), at('p5')?.value, at('p95')?.value);
    } else if (run.tool === 'growth_forecast') {
      for (const v of values) if (v.name.startsWith('finals.')) add(v.name, v.quantity, v.quantity.low, v.quantity.high);
    }
  }
  return [...groups.values()];
}

export interface SampledRange {
  low: number;
  high: number;
  unit: string;
  /** The source of the low end. */
  source: BasisSource;
  /** Every record of an input that records give, low to high, each with the value the run used; empty for any other input. */
  records: { id: string; value: number }[];
}

// The names of a fermOS fit's input and a vessel design's (`_FIT_NAME`, `_VESSEL_NAME`), and the prefixes of what a
// composite run builds and never samples (composite.PREFIXES).
const FITTED = /^(\w+) (?:fit|vessel)(?: (low|high))?$/;
const BUILT = /^(fermenter|train|finance)\./;

/** The range each input of a scenario run was sampled over, from its artifact's basis; an input held at one value has none. */
export function sampledRanges(inputs: BasisInput[]): Record<string, SampledRange> {
  const records: Record<string, BasisInput[]> = {};
  const set: Record<string, Record<string, BasisInput>> = {};
  const fitted: Record<string, Record<string, BasisInput>> = {};
  for (const i of inputs) {
    if (BUILT.test(i.name)) continue;
    const fit = i.source.kind === 'artifact' ? FITTED.exec(i.name) : null;
    if (fit) (fitted[fit[1]] ??= {})[fit[2] ?? 'value'] = i;
    else if (i.name.endsWith(' record')) (records[i.name.slice(0, -' record'.length)] ??= []).push(i);
    else if (i.source.kind === 'assumption' || i.source.kind === 'model-estimate' || isReading(i.source)) {
      const [key, part = 'value'] = i.name.split(' ');
      (set[key] ??= {})[part] = i;
    }
  }
  const ends: Record<string, { a: BasisInput; b: BasisInput; used: SampledRange['records'] }> = {};
  for (const [key, of] of Object.entries(records)) {
    const sorted = [...of].sort((x, y) => Number(x.value) - Number(y.value));
    ends[key] = { a: sorted[0], b: sorted[sorted.length - 1], used: sorted.flatMap((i) => (i.source.id ? { id: i.source.id, value: Number(i.value) } : [])) };
  }
  // As the sampler reads a basis, a value the run set stands in place of the records, and a fit's in place of both.
  for (const [key, of] of [...Object.entries(set), ...Object.entries(fitted)]) ends[key] = { a: of.low, b: of.high, used: [] };
  const out: Record<string, SampledRange> = {};
  for (const [key, { a, b, used }] of Object.entries(ends)) {
    const [x, y] = [Number(a.value), Number(b.value)];
    if (x !== y) out[key] = { low: Math.min(x, y), high: Math.max(x, y), unit: a.unit, source: a.source, records: used };
  }
  return out;
}
