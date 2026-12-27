// One molecule at the size it takes up in its liquid: the cube the service gives it, in nanometres, with the structural
// formula inside. Where no density is known the formula stands without a size.
import type { Constituent } from '@/lib/scales';
import type { Metric, Schematic, ScaleStop } from '../types';
import { glassOf } from './glass';
import { GROUND, CUSTOM, Dim, FootNote, LINE, Tiny, WATER, Words } from './ink';
import { metric } from './read';
import { boxOf, skeletal, Structure } from './Structure';

/** The back of the cube stands this share of an edge up and to the right of its front. */
const DEEP = 0.32;

export const constituentOf = (stop: ScaleStop): Constituent | null => (stop.data as { constituent?: Constituent }).constituent ?? null;

/** Liquid through glass: water over the light of a steel face. */
const tint = (share: number) => `color-mix(in srgb, ${WATER} ${share}%, ${GROUND})`;

const stateOf = (c: Constituent) => (c.size && /pure solid/.test(c.size.words) ? 'solid' : 'liquid');

function captions(c: Constituent): string[] {
  const lines = [`A representation: atoms and bonds as drawn${c.size ? `, size from the ${stateOf(c)}’s molar volume.` : '.'}`];
  if (skeletal(c)) lines.push('Corners and open ends are carbon atoms. The hydrogens on them are left out.');
  return lines;
}

export function moleculeHome(stop: ScaleStop) {
  const edge = constituentOf(stop)?.size?.metres ?? stop.span?.metres ?? 5e-10;
  return { cx: (edge * DEEP) / 2, cy: (-edge * DEEP) / 2 + edge * 0.05, span: edge * 1.95 };
}

export function MoleculeWorld(p: Metric) {
  const g = glassOf(p);
  const c = constituentOf(p.stop);
  const edge = c?.size?.metres ?? p.stop.span?.metres;
  if (!c || !edge) return <g />;
  const s = edge * g.k;
  if (s < 12) return <Tiny g={g} x={g.X(0)} y={g.Y(0)} words={`One molecule of ${c.name ?? c.id}, ${metric(edge)} across`} />;
  const [l, r, b, t] = [g.X(-edge / 2), g.X(edge / 2), g.Y(-edge / 2), g.Y(edge / 2)];
  const d = DEEP * s;
  const box = boxOf(c);
  const bond = Math.min((s * 0.78) / box.w, (s * 0.7) / box.h, s * 0.27);
  const feature = p.stop.features.find((f) => Math.abs(f.metres - edge) < edge * 1e-6) ?? p.stop.features[0];
  const key = feature?.key ?? 'edge';
  return (
    <g data-testid="molecule-world">
      <g stroke={LINE} strokeWidth={1.4} strokeLinejoin="round">
        <path d={`M${l} ${t}L${l + d} ${t - d}H${r + d}L${r} ${t}z`} fill={tint(12)} />
        <path d={`M${r} ${t}L${r + d} ${t - d}V${b - d}L${r} ${b}z`} fill={tint(46)} />
        <rect x={l} y={t} width={s} height={s} fill={tint(22)} />
        <path d={`M${l + d} ${t}V${b - d}H${r}M${l + d} ${b - d}L${l} ${b}`} fill="none" strokeWidth={1} strokeDasharray="4 4" strokeOpacity={0.42} />
      </g>
      {c.atoms.length > 0 ? (
        <Structure d={c} x={(l + r) / 2} y={(t + b) / 2} bond={bond} />
      ) : (
        <Words x={(l + r) / 2} y={(t + b) / 2} anchor="middle">No structure is known</Words>
      )}
      <Dim g={g} dir="h" a={l} b={r} at={Math.min(b + 40, g.b - 38)} edge={b < g.b - 50 ? [b, b] : null} first={metric(edge)} second="edge of its cube" name={feature?.label ?? 'Edge of the cube'} on={p.picked === key} pick={() => p.pick(key)} />
      <FootNote g={g} lines={captions(c)} />
    </g>
  );
}

/** The formula with no size to stand at: a schematic, said to be one. */
export function MoleculeSketch(p: Schematic) {
  const c = constituentOf(p.stop);
  if (!c) return <g />;
  const { w, h } = p.size;
  const box = boxOf(c);
  const bond = Math.min((w * 0.62) / box.w, (h * 0.5) / box.h, 92);
  const [bw, bh] = [box.w * bond + 90, box.h * bond + 90];
  const [cx, cy] = [w / 2, h * 0.44];
  const why = c.missing.find((m) => /size/i.test(m)) ?? 'The record and the data packages give no size for it.';
  return (
    <g data-testid="molecule-sketch">
      <rect x={cx - bw / 2} y={cy - bh / 2} width={bw} height={bh} rx={10} fill={GROUND} fillOpacity={0.7} {...CUSTOM} />
      <Structure d={c} x={cx} y={cy} bond={bond} />
      {[...captions(c), why].map((l, i) => (
        <Words key={l} x={cx} y={cy + bh / 2 + 30 + i * 19} anchor="middle" size={13} soft={i < captions(c).length}>{l}</Words>
      ))}
    </g>
  );
}
