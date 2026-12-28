// The tallest standing vessel the open record gives a height for, to are based on the ground of a wider view.
import type { FlowsheetSheet } from '@/lib/sheet';

/** Metres in the record's own unit of length; a height whose file names no unit is left out. */
const METRES: Record<string, number> = { m: 1, ft: 0.3048, in: 0.0254 };

/** The key of the feature that stands for it. */
export const TALLEST = 'tallest';

export interface Tall {
  unitId: string;
  ref: string;
  /** As the record writes it. */
  value: number;
  unit: string;
  metres: number;
  across: number | null;
}

export function tallestOf(sheet: FlowsheetSheet | null): Tall | null {
  let best: Tall | null = null;
  for (const u of sheet?.units ?? []) {
    const length = (name: RegExp) => u.values.find((v) => name.test(v.label) && typeof v.value === 'number' && v.value > 0 && METRES[v.unit]);
    const h = length(/(^|\s)height$/i);
    if (!h || /weir/i.test(h.label)) continue;
    const metres = (h.value as number) * METRES[h.unit];
    const d = length(/(^|\s)diameter$/i);
    if (!best || metres > best.metres) best = { unitId: u.id, ref: h.ref, value: h.value as number, unit: h.unit, metres, across: d ? (d.value as number) * METRES[d.unit] : null };
  }
  return best;
}
