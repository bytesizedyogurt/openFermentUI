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

const own = (r: Reading) => Math.min(222, Math.max(wide(r.label, 11.5), wide(r.text, 13.5, true) + (r.note ? wide(r.note, 11.5) + 8 : 0)));
/** The cells close up a little where one line would not hold them all. */
const padOf = (readings: Reading[], w: number) => (readings.reduce((sum, r) => sum + own(r) + 28, 0) > w ? 19 : 28);

interface Laid {
  r: Reading;
  w: number;
}
/** The readings in lines no wider than `w`, each with the room its words need. */
export function rowsOf(readings: Reading[], w: number): Laid[][] {
  const pad = padOf(readings, w);
  const cells = readings.map((r) => ({ r, w: own(r) + pad }));
  const lay = (most: number) =>
    cells.reduce<Laid[][]>((rows, c) => {
      const last = rows[rows.length - 1];
      if (last && last.length < most && last.reduce((n, x) => n + x.w, 0) + c.w <= w) last.push(c);
      else rows.push([c]);
      return rows;
    }, []);
  // Lines of even length, so the last one stands full.
  const tight = lay(cells.length);
  const even = lay(Math.ceil(cells.length / Math.max(1, tight.length)));
  return even.length === tight.length ? even : tight;
}
/** How tall the plate is: one line has more air than two. */
const lineOf = (rows: unknown[]) => (rows.length > 1 ? 38 : PLATE_H);
export const plateHeight = (readings: Reading[], w: number) => {
  const rows = rowsOf(readings, w);
  return Math.max(PLATE_H, rows.length * lineOf(rows));
};

/** Each reading with its label over its value, in as many lines as they need. */
export function Plate({ readings, w }: { readings: Reading[]; w: number }) {
  const rows = rowsOf(readings, w);
  if (!rows.length) return null;
  const used = (row: Laid[]) => row.reduce((n, c) => n + c.w, 0);
  // What is left over is shared out, so the plate ends with the picture under it and its lines end together.
  const fewest = Math.min(...rows.map((r) => r.length));
  const width = Math.min(w, Math.max(...rows.map(used)) + 46 * fewest);
  const line = lineOf(rows);
  const pad = padOf(readings, w);
  const two = rows.length > 1;
  return (
    <g data-testid="stop-plate">
      <rect x={0.5} y={0.5} width={width - 1} height={rows.length * line - 1} rx={5} fill={GROUND} stroke={LINE} strokeOpacity={0.4} />
      {rows.map((row, n) => {
        const more = (width - used(row)) / row.length;
        const top = n * line + (two ? -5 : 0);
        return row.map(({ r, w: cell }, i) => {
          const x = row.slice(0, i).reduce((s, c) => s + c.w + more, 0);
          return (
            <g key={`${r.label}-${i}`}>
              {i > 0 && <path d={`M${x} ${n * line + 8}V${(n + 1) * line - 8}`} stroke={LINE} strokeOpacity={0.22} />}
              <text x={x + pad / 2} y={top + 19} fontSize={11.5} fill={SOFT}>{r.label}</text>
              <text x={x + pad / 2} y={top + (two ? 36 : 38)} fontSize={13.5} fontWeight={600} fill={INK} style={mono}>
                {short(r.text, 13.5, cell + more - 14, true)}
                <title>{r.title}</title>
              </text>
              {r.note && <text x={x + pad / 2 + 8 + wide(r.text, 13.5, true)} y={top + (two ? 36 : 38)} fontSize={11.5} fill={SOFT}>{r.note}</text>}
            </g>
          );
        });
      })}
    </g>
  );
}
