// A structural formula from the service's atoms and bonds, at any size. It says which atoms are joined and by what bond;
// its lengths and angles are the drawing's own.
import type { MoleculeAtom, MoleculeBond } from '@/lib/scales';
import { INK, wide } from './ink';

/** A small molecule reads better with its carbons written out; a larger one keeps to corners and ends. */
const SPELT = 4;

export interface Drawn {
  atoms: MoleculeAtom[];
  bonds: MoleculeBond[];
}

const heavy = (d: Drawn) => d.atoms.filter((a) => a.element !== 'H').length;
/** True when corners and ends stand for carbon atoms, which a caption then says. */
export const skeletal = (d: Drawn) => heavy(d) > SPELT && d.atoms.some((a) => a.element === 'C');

const near = (d: Drawn, i: number) => d.bonds.flatMap((b) => (b.a === i ? [d.atoms[b.b]] : b.b === i ? [d.atoms[b.a]] : []));

interface Mark {
  element: string;
  hydrogens: number;
  charge: number;
  /** Where the hydrogens stand: alongside the letter, or over or under it where a bond leaves on both sides. */
  side: 'left' | 'right' | 'over' | 'under';
}

function markOf(d: Drawn, i: number): Mark | null {
  const a = d.atoms[i];
  const joined = near(d, i);
  if (a.element === 'C' && !a.charge && joined.length > 0 && heavy(d) > SPELT) return null;
  const [left, right] = [joined.some((b) => b.x - a.x < -0.3), joined.some((b) => b.x - a.x > 0.3)];
  const side = !right ? 'right' : !left ? 'left' : joined.reduce((s, b) => s + b.y - a.y, 0) > 0 ? 'under' : 'over';
  return { element: a.element, hydrogens: a.hydrogens, charge: a.charge, side };
}

/** The box a drawing fills, in lengths of a bond, with room for its letters. */
export function boxOf(d: Drawn): { x: number; y: number; w: number; h: number } {
  if (!d.atoms.length) return { x: 0, y: 0, w: 1, h: 1 };
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  d.atoms.forEach((a, i) => {
    const m = markOf(d, i);
    const [plain, more] = m ? [0.24, 0.24 + (m.hydrogens ? 0.42 : 0) + (m.charge ? 0.12 : 0)] : [0.08, 0.08];
    const has = m && m.hydrogens > 0 ? m.side : null;
    x0 = Math.min(x0, a.x - (has === 'left' ? more : plain));
    x1 = Math.max(x1, a.x + (has === 'right' || (m && m.charge) ? more : plain));
    y0 = Math.min(y0, a.y - (has === 'under' ? 0.62 : m ? 0.28 : 0.08));
    y1 = Math.max(y1, a.y + (has === 'over' ? 0.62 : m ? 0.28 : 0.08));
  });
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
}

/** The formula with `bond` pixels to a bond, its box centred on x, y. */
export function Structure({ d, x, y, bond, ink = INK }: { d: Drawn; x: number; y: number; bond: number; ink?: string }) {
  const box = boxOf(d);
  const at = (a: MoleculeAtom): [number, number] => [x + (a.x - box.x) * bond, y - (a.y - box.y) * bond];
  const marks = d.atoms.map((_, i) => markOf(d, i));
  const size = bond * 0.42;
  const line = Math.max(1.2, bond * 0.045);
  let solid = '';
  let dashed = '';
  for (const b of d.bonds) {
    const [ax, ay] = at(d.atoms[b.a]);
    const [bx, by] = at(d.atoms[b.b]);
    const long = Math.hypot(bx - ax, by - ay) || 1;
    const [ux, uy] = [(bx - ax) / long, (by - ay) / long];
    const from = marks[b.a] ? size * 0.68 : 0;
    const to = long - (marks[b.b] ? size * 0.68 : 0);
    const one = (off: number, cut = 0) => `M${(ax + ux * (from + cut) - uy * off).toFixed(2)} ${(ay + uy * (from + cut) + ux * off).toFixed(2)}L${(ax + ux * (to - cut) - uy * off).toFixed(2)} ${(ay + uy * (to - cut) + ux * off).toFixed(2)}`;
    if (b.order === 2 || b.order === 1.5) {
      // Within a ring or a chain the second line keeps to the side the rest of the molecule is on.
      const rest = [...near(d, b.a), ...near(d, b.b)].filter((n) => n !== d.atoms[b.a] && n !== d.atoms[b.b]);
      const side = rest.reduce((s, n) => s + Math.sign((at(n)[0] - ax) * -uy + (at(n)[1] - ay) * ux), 0);
      const gap = bond * 0.13;
      const open = side === 0 || marks[b.a] || marks[b.b];
      if (open && b.order === 2) solid += one(-gap / 2) + one(gap / 2);
      else {
        solid += one(0);
        if (b.order === 2) solid += one(Math.sign(side) * gap, bond * 0.12);
        else dashed += one(Math.sign(side || 1) * gap, bond * 0.12);
      }
    } else if (b.order === 3) solid += one(0) + one(-bond * 0.12) + one(bond * 0.12);
    else solid += one(0);
  }
  return (
    <g>
      <path d={solid} fill="none" stroke={ink} strokeWidth={line} strokeLinecap="round" />
      {dashed && <path d={dashed} fill="none" stroke={ink} strokeWidth={line} strokeDasharray={`${line * 2.4} ${line * 2.2}`} />}
      {size > 3 &&
        d.atoms.map((a, i) => {
          const m = marks[i];
          if (!m) return null;
          const [ax, ay] = at(a);
          const base = ay + size * 0.355;
          const half = wide(m.element, size, false, 600) / 2;
          const count = m.hydrogens > 1 ? String(m.hydrogens) : '';
          const sub = size * 0.66;
          const gap = size * 0.03;
          const hx = m.side === 'left' ? ax - half - gap : m.side === 'right' ? ax + half + gap : ax;
          const hy = m.side === 'over' ? base - size * 0.92 : m.side === 'under' ? base + size * 0.92 : base;
          const past = ax + half + gap + (m.hydrogens > 0 && m.side === 'right' ? wide(`H`, size, false, 600) + (count ? wide(count, sub, false, 600) : 0) : 0);
          return (
            <g key={i} fill={ink} fontSize={size} fontWeight={600}>
              <text x={ax} y={base} textAnchor="middle">{m.element}</text>
              {m.hydrogens > 0 && (
                <text x={hx} y={hy} textAnchor={m.side === 'left' ? 'end' : m.side === 'right' ? 'start' : 'middle'}>
                  H{count && <tspan fontSize={sub} dy={size * 0.18}>{count}</tspan>}
                </text>
              )}
              {m.charge !== 0 && (
                <text x={past} y={base - size * 0.44} fontSize={sub}>
                  {`${Math.abs(m.charge) > 1 ? Math.abs(m.charge) : ''}${m.charge > 0 ? '+' : '−'}`}
                </text>
              )}
            </g>
          );
        })}
    </g>
  );
}

/** A formula with its counts set low, for a line of text. */
export function Formula({ text, x, y, size, anchor = 'start', weight = 600, fill = INK }: { text: string; x: number; y: number; size: number; anchor?: 'start' | 'middle' | 'end'; weight?: number; fill?: string }) {
  const parts = text.match(/[A-Za-z()[\]]+|[\d.]+/g) ?? [text];
  let low = false;
  return (
    <text x={x} y={y} fontSize={size} textAnchor={anchor} fontWeight={weight} fill={fill}>
      {parts.map((p, i) => {
        const sub = /^[\d.]+$/.test(p) && i > 0;
        const dy = sub === low ? 0 : sub ? size * 0.2 : -size * 0.2;
        low = sub;
        return (
          <tspan key={i} dy={dy} fontSize={sub ? size * 0.7 : size}>
            {p}
          </tspan>
        );
      })}
    </text>
  );
}
