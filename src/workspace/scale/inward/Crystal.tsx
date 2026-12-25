// The metal's own end. Where the ladder carries a typical arrangement of atoms, one cell of it at true size, its front
// face square to the glass so the edge can be measured on it. Where it carries none, the material's name and an end.
import { useId } from 'react';
import type { Metric, Schematic, ScaleStop } from '../types';
import { glassOf } from './glass';
import { GROUND, CUSTOM, DARK, Dim, FootNote, HI, INK, LINE, LO, MID, SOFT, Tiny, Words, wide } from './ink';
import { list, metric, nr, str } from './read';

/** How far the back of the cell stands up and to the right of its front, as a share of the edge. */
const DEEP: [number, number] = [0.42, 0.3];

interface Crystal {
  cell: string;
  element: string;
  edge: number;
  sites: [number, number, number][];
}

function crystalOf(stop: ScaleStop): Crystal | null {
  const c = (stop.data as { crystal?: Record<string, unknown> | null }).crystal;
  const edge = nr(c?.edge);
  if (!c || !edge) return null;
  const sites = Array.isArray(c.sites) ? c.sites.filter((s): s is [number, number, number] => Array.isArray(s) && s.length === 3 && s.every((n) => typeof n === 'number')) : [];
  return { cell: str(c.cell) ?? 'unit cell', element: str(c.element) ?? '', edge, sites };
}

export function crystalHome(stop: ScaleStop) {
  const edge = crystalOf(stop)?.edge ?? stop.span?.metres ?? 4e-10;
  return { cx: (edge * DEEP[0]) / 2, cy: (-edge * DEEP[1]) / 2 + edge * 0.13, span: edge * 2.2 };
}

/** Every place of a site in one cell, its faces and corners shared with the cells beside it. */
function placed(sites: Crystal['sites']): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (const s of sites)
    for (const dx of s[0] === 0 ? [0, 1] : [0])
      for (const dy of s[1] === 0 ? [0, 1] : [0]) for (const dz of s[2] === 0 ? [0, 1] : [0]) out.push([s[0] + dx, s[1] + dy, s[2] + dz]);
  // The far ones first, so a near atom stands over them. z runs from the front face to the back.
  return out.sort((a, b) => b[2] - a[2] || a[1] - b[1]);
}

export function CrystalWorld(p: Metric) {
  const g = glassOf(p);
  const id = useId();
  const c = crystalOf(p.stop);
  if (!c) return <g />;
  const s = c.edge * g.k;
  if (s < 12) return <Tiny g={g} x={g.X(0)} y={g.Y(0)} words={`One cell of the metal, ${metric(c.edge)} across`} />;
  const at = (x: number, y: number, z: number): [number, number] => [g.X((x - 0.5 + z * DEEP[0]) * c.edge), g.Y((y - 0.5 + z * DEEP[1]) * c.edge)];
  const to = (q: [number, number, number]) => at(...q).map((n) => n.toFixed(2)).join(' ');
  const r = s * 0.082;
  const front = `M${to([0, 0, 0])}L${to([1, 0, 0])}L${to([1, 1, 0])}L${to([0, 1, 0])}z`;
  const [l, b] = at(0, 0, 0);
  const [right, top] = at(1, 1, 0);
  const feature = p.stop.features[0];
  const key = feature?.key ?? 'cell-edge';

  // The face goes on past this cell: the front plane, faint, as far as the glass reaches.
  const [i0, i1] = [Math.floor((0 - l) / s) - 1, Math.ceil((g.w - l) / s) + 1];
  const [j0, j1] = [Math.floor((b - g.h) / s) - 1, Math.ceil(b / s) + 1];
  const flat = c.sites.filter((q) => q[2] === 0);
  let beyond = '';
  let dots = '';
  if (s > 26) {
    for (let i = i0; i <= i1; i++) beyond += `M${(l + i * s).toFixed(2)} 0V${g.h}`;
    for (let j = j0; j <= j1; j++) beyond += `M0 ${(b - j * s).toFixed(2)}H${g.w}`;
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++)
        for (const q of flat) dots += `M${(l + (i + q[0]) * s).toFixed(2)} ${(b - (j + q[1]) * s).toFixed(2)}h0`;
  }
  const atoms = placed(c.sites);
  return (
    <g data-testid="crystal-world">
      <defs>
        <radialGradient id={id} cx={0.36} cy={0.32} r={0.75}>
          <stop offset={0} style={{ stopColor: HI }} />
          <stop offset={0.45} style={{ stopColor: MID }} />
          <stop offset={1} style={{ stopColor: DARK }} />
        </radialGradient>
      </defs>
      <path d={beyond} fill="none" stroke={LO} strokeWidth={0.8} strokeOpacity={0.5} />
      <path d={dots} fill="none" stroke={LO} strokeWidth={r * 1.5} strokeLinecap="round" strokeOpacity={0.42} />
      <g stroke={LINE} strokeLinejoin="round">
        <path d={`M${to([0, 1, 0])}L${to([0, 1, 1])}L${to([1, 1, 1])}L${to([1, 1, 0])}z`} fill={GROUND} fillOpacity={0.82} strokeWidth={1.4} />
        <path d={`M${to([1, 0, 0])}L${to([1, 0, 1])}L${to([1, 1, 1])}L${to([1, 1, 0])}z`} fill={MID} fillOpacity={0.6} strokeWidth={1.4} />
        <path d={front} fill={GROUND} fillOpacity={0.82} strokeWidth={1.4} />
        <path d={`M${to([0, 0, 0])}L${to([0, 0, 1])}L${to([1, 0, 1])}M${to([0, 0, 1])}L${to([0, 1, 1])}`} fill="none" strokeWidth={1} strokeDasharray="4 4" strokeOpacity={0.6} />
        {atoms.map((q) => {
          const [x, y] = at(...q);
          const back = q[2] > 0.99 && q[0] < 0.99 && q[1] < 0.99;
          return <circle key={q.join()} cx={x} cy={y} r={r} fill={`url(#${id})`} strokeWidth={1.2} opacity={back ? 0.55 : q[2] > 0.2 && q[2] < 0.8 ? 0.9 : 1} />;
        })}
      </g>
      {r > 15 && (
        <text x={l} y={b + r * 0.27} textAnchor="middle" fontSize={r * 0.78} fontWeight={600} fill={INK}>
          {c.element}
        </text>
      )}
      <Dim g={g} dir="h" a={l} b={right} at={Math.min(b + r + 34, g.b - 78)} edge={b < g.b - 100 ? [b + r, b + r] : null} first={metric(c.edge)} second="edge of the cell" name={feature?.label ?? 'Edge of the cell'} on={p.picked === key} pick={() => p.pick(key)} />
      {top > g.t + 8 && <Words x={(l + right) / 2 + (s * DEEP[0]) / 2} y={Math.max(g.t + 16, top - s * DEEP[1] - r - 14)} anchor="middle" strong size={13}>{`${c.cell.charAt(0).toUpperCase()}${c.cell.slice(1)} cell`}</Words>}
      <FootNote g={g} lines={['The edge is to scale, and the atoms are drawn small. A piece of metal is many such crystals, turned every way.']} />
    </g>
  );
}

/** The material as the record names it, and the end of what it says. */
export function MaterialEnd(p: Schematic) {
  const { w, h } = p.size;
  const id = useId();
  const named = list((p.stop.data as { materials?: unknown }).materials).map((m) => ({ part: str(m.part) ?? 'Vessel', name: str(m.name) ?? '', ref: str(m.ref) }));
  const first = named[0]?.name ?? p.stop.label;
  const closer = p.ladder.stops.find((s) => s.path === p.stop.path && s.view === 'material' && s.id !== p.stop.id);
  const [bw, bh] = [Math.min(430, w * 0.62), 150];
  const [x, y] = [(w - bw) / 2, h * 0.16];
  return (
    <g data-testid="material-end">
      {/* A piece of plate in section, broken off on both sides: the metal goes on, and nothing more is known of it. */}
      <defs>
        <pattern id={id} width={11} height={11} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <path d="M0 0V11" stroke={DARK} strokeWidth={1.1} />
        </pattern>
      </defs>
      <path d={`M${x} ${y}H${x + bw}l-9 ${bh * 0.28}l18 ${bh * 0.2}l-9 ${bh * 0.52}H${x}l9 ${-bh * 0.3}l-18 ${-bh * 0.2}z`} fill={MID} stroke="none" />
      <path d={`M${x} ${y}H${x + bw}l-9 ${bh * 0.28}l18 ${bh * 0.2}l-9 ${bh * 0.52}H${x}l9 ${-bh * 0.3}l-18 ${-bh * 0.2}z`} fill={`url(#${id})`} fillOpacity={0.65} stroke="none" />
      <path d={`M${x} ${y}H${x + bw}M${x} ${y + bh}H${x + bw}`} stroke={LINE} strokeWidth={1.8} />
      <path d={`M${x + bw} ${y}l-9 ${bh * 0.28}l18 ${bh * 0.2}l-9 ${bh * 0.52}M${x} ${y + bh}l9 ${-bh * 0.3}l-18 ${-bh * 0.2}L${x} ${y}`} fill="none" strokeLinejoin="round" {...CUSTOM} />
      <rect x={w / 2 - (wide(first, 21) + 40) / 2} y={y + bh / 2 - 22} width={wide(first, 21) + 40} height={44} rx={8} fill={MID} />
      <Words x={w / 2} y={y + bh / 2 + 7.5} anchor="middle" size={21} strong halo={false}>{first}</Words>
      {named.length > 0 && (
        <g>
          {named.slice(0, 4).map((m, i) => (
            <g key={m.part}>
              <text x={w / 2 - 12} y={y + bh + 38 + i * 21} textAnchor="end" fontSize={13} fill={SOFT}>{m.part}</text>
              <text x={w / 2} y={y + bh + 38 + i * 21} fontSize={13} fontWeight={500} fill={INK}>{m.name}</text>
            </g>
          ))}
        </g>
      )}
      <Words x={w / 2} y={y + bh + 64 + Math.min(named.length, 4) * 21} anchor="middle" size={15} strong>The record names the material and stops here.</Words>
      <Words x={w / 2} y={y + bh + 88 + Math.min(named.length, 4) * 21} anchor="middle" size={13} soft>
        {closer ? 'The next view shows how the atoms of this metal are typically arranged. No specimen of it was looked at.' : 'A closer look needs a specification, a mill certificate or a micrograph of this metal.'}
      </Words>
    </g>
  );
}
