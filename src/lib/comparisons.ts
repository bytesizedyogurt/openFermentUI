// The output of a `study.comparison` artifact (core/openferment_core/studies/comparisons.py `_compare`), read for
// a comparison's page and for a list of comparisons. The values and each change are the artifact's own.
import type { ledgerRows } from '@/engine/ledger';
import { fmt } from '@/engine/units';
import type { Artifact } from './studies';

export interface ComparedRun {
  artifactId: string;
  plant: string;
  configuration: string | null;
  provenance: string;
}
export interface ComparedRow {
  key: string;
  unit: string | null;
  values: (number | string | null)[];
  change: (number | null)[];
}
export interface ComparedValue {
  key: string;
  /** Each run's value, its origin and who set it; a deposition's reading with its ref. */
  values: { value: number | string | null; unit: string | null; origin: string | null; by: string | null; ref?: string }[];
}

export function comparedOf(output: Artifact['output']): { runs: ComparedRun[]; rows: ComparedRow[]; values: ComparedValue[] } {
  return {
    runs: Array.isArray(output.runs) ? (output.runs as ComparedRun[]) : [],
    rows: Array.isArray(output.rows) ? (output.rows as ComparedRow[]) : [],
    values: Array.isArray(output.values) ? (output.values as ComparedValue[]) : [],
  };
}

/** An input's ends, which a Proforma run's basis names `<key> low` and `<key> high` (`_basis`, core/openferment_core/proforma.py). */
const END = / (low|high)$/;

/** A run's value of an input, with the range a scenario sampled it over. */
export type EndedValue = ComparedValue['values'][number] & { low?: number | string; high?: number | string };

/** Each input once, each run's value with the range it was sampled over where that has another end than the value. */
function withEnds(values: ComparedValue[]) {
  const by = new Map(values.map((v) => [v.key, v.values]));
  return values
    .filter((v) => !(END.test(v.key) && by.has(v.key.replace(END, ''))))
    .map(({ key, values: cells }) => ({
      key,
      values: cells.map((x, i): EndedValue => {
        const [low, high] = ['low', 'high'].map((end) => by.get(`${key} ${end}`)?.[i].value);
        return low != null && high != null && (low !== x.value || high !== x.value) ? { ...x, low, high } : x;
      }),
    }));
}

/**
 * A comparison as one row per run, in the order compared; the first is the baseline. `changed` holds the inputs
 * whose value, unit or range differs from the baseline's. Predictions are the locked ones that name the run.
 */
export function comparisonRows(output: Artifact['output'], ledger: ReturnType<typeof ledgerRows>) {
  const { runs, rows, values } = comparedOf(output);
  const inputs = withEnds(values);
  return runs.map(({ artifactId }, i) => {
    // Runs that state the price in two units have a row a unit, and each run's price is in one of them.
    const price = rows.find((r) => r.key === 'price.solvedPrice' && r.values[i] != null);
    return {
      artifactId,
      baseline: i === 0,
      changed: inputs.filter((v) => (['value', 'unit', 'low', 'high'] as const).some((f) => v.values[i][f] !== v.values[0][f])),
      price: price ? { unit: price.unit, value: price.values[i], change: price.change[i] } : null,
      predictions: ledger.filter((l) => l.prediction.artifactId === artifactId),
    };
  });
}

export const shown = (v: number | string | null | undefined) =>
  v == null ? '—' : typeof v === 'number' ? (Math.abs(v) >= 1000 ? Math.round(v).toLocaleString('en-US') : String(Number(v.toPrecision(6)))) : v;
/** A relative change in percent: two decimals, or two significant figures where two decimals would read zero. */
export const pct = (c: number | null) => {
  if (c == null) return '—';
  if (c === 0) return '0 %';
  return `${c > 0 ? '+' : ''}${Math.abs(c) < 5e-5 ? fmt(c * 100, 4) : (c * 100).toFixed(2)} %`;
};
