// A row of readings over a schematic, as a nameplate gives them: the service's own facts of the stop. A fact the sheet
// holds a value for is written the way the sheet writes it, in the units a person chose there.
import type { Units } from '../../format';
import { valueAt } from '../../bits';
import { useSheet } from '../../state';
import type { ScaleFact } from '../types';
import { say } from './read';
import { GROUND, INK, LINE, mono, short, SOFT, wide } from './ink';

export const PLATE_H = 50;

export interface Reading {
  label: string;
  text: string;
  /** Said after the figure where the file gives it no unit. */
  note: string;
  /** The figure as the record writes it. */
  title: string;
}

export function useReadings(facts: ScaleFact[]): Reading[] {
  const sheet = useSheet((s) => s.sheet);
  const units: Units = useSheet((s) => s.units);
  return facts.map((f) => {
    const v = sheet && f.ref ? valueAt(sheet, f.ref) : undefined;
    return { label: f.label, text: v ? say(v, units) : f.value.replace(/m\^?3\b/g, 'm³').replace(/m\^?2\b/g, 'm²'), note: v && !v.unit && f.value.includes('no unit') ? 'no unit stated' : '', title: `${f.label}: ${f.value}` };
  });
}

/** The readings that fit across `w`, each with its label over its value. */
export function Plate({ readings, w }: { readings: Reading[]; w: number }) {
  const own = (r: Reading) => Math.min(222, Math.max(wide(r.label, 11.5), wide(r.text, 13.5, true) + (r.note ? wide(r.note, 11.5) + 8 : 0)));
  // The cells close up a little where that lets one more reading in.
  const pad = readings.reduce((sum, r) => sum + own(r) + 28, 0) > w ? 19 : 28;
  const cells: { r: Reading; w: number }[] = [];
  let used = 0;
  for (const r of readings) {
    const need = own(r) + pad;
    if (used + need > w) break;
    cells.push({ r, w: need });
    used += need;
  }
  if (!cells.length) return null;
  // What is left over is shared out, so the plate ends with the picture under it.
  const more = Math.min(46, (w - used) / cells.length);
  const width = used + more * cells.length;
  const starts = cells.map((_, i) => cells.slice(0, i).reduce((s, c) => s + c.w + more, 0));
  return (
    <g data-testid="stop-plate">
      <rect x={0.5} y={0.5} width={width - 1} height={PLATE_H - 1} rx={5} fill={GROUND} stroke={LINE} strokeOpacity={0.4} />
      {cells.map(({ r, w: cell }, i) => (
        <g key={`${r.label}-${i}`}>
          {i > 0 && <path d={`M${starts[i]} 9V${PLATE_H - 9}`} stroke={LINE} strokeOpacity={0.22} />}
          <text x={starts[i] + pad / 2} y={19} fontSize={11.5} fill={SOFT}>{r.label}</text>
          <text x={starts[i] + pad / 2} y={38} fontSize={13.5} fontWeight={600} fill={INK} style={mono}>
            {short(r.text, 13.5, cell + more - 14, true)}
            <title>{r.title}</title>
          </text>
          {r.note && <text x={starts[i] + pad / 2 + 8 + wide(r.text, 13.5, true)} y={38} fontSize={11.5} fill={SOFT}>{r.note}</text>}
        </g>
      ))}
    </g>
  );
}
