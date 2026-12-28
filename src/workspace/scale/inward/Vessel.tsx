// A vessel cut down the middle, to scale, from the whole of it to the metal of its wall. One drawing serves the three
// stops: going closer moves the camera, and what fits on the glass is drawn.
import type { Metric } from '../types';
import { plural } from '../../format';
import { clipRect, glassOf, useShown, type Glass } from './glass';
import { CUSTOM, CutMetal, DARK, Dim, FILL, FootNote, INSIDE, LINE, LO, Leader, MID, Person, Rule, SizeLabel, SOFT, Steel, wide, Words } from './ink';
import { lengthWords, type Len, type Nozzle } from './read';
import { Trays, type TrayDetail } from './Trays';
import { worldOf, type Shell } from './world';
import { spread } from '../ladder';

const ELBOW = 34;

export function VesselWorld(p: Metric) {
  const g = glassOf(p);
  const w = worldOf(p.stop);
  const spacing = Math.max(0, ...(w?.shells.map((s) => (s.trays.length ? s.b.spacing!.metres : 0)) ?? [])) * g.k;
  const thick = Math.max(0, ...(w?.shells.map((s) => s.wall ?? 0) ?? [])) * g.k;
  const trays = useShown(spacing, 6);
  const detail: TrayDetail = { downcomers: useShown(spacing, 15), liquid: useShown(spacing, 34), holes: useShown(spacing, 52) };
  const solid = useShown(thick, 3);
  const hatched = useShown(thick, 8);
  if (!w) return <g />;
  /** The pixels between a shell and the next one, where the sizes of both have to stand. */
  const gapAt = (i: number) => (i >= 0 && i < w.shells.length - 1 ? (w.shells[i + 1].x - w.shells[i + 1].radius - w.shells[i].x - w.shells[i].radius) * g.k : null);
  const cut: Cut = { trays, detail, solid, hatched };
  return (
    <g data-testid="vessel-world">
      <Ground g={g} left={w.left} right={w.right} />
      <g data-seat="">
        {w.shells.map((s) => (
          <ShellDrawing key={s.b.key} g={g} s={s} cut={cut} />
        ))}
      </g>
      {w.shells.map((s, i) => (
        <Nozzles key={s.b.key} g={g} s={s} list={nozzlesOf(w.vessel.nozzles, i, w.shells.length)} />
      ))}
      <Person x={g.X(w.shells[0].lying ? w.right + 1.1 : w.left - 1.2)} y={g.Y(0)} k={g.k} />
      {w.shells.map((s, i) => (
        <Sizes key={s.b.key} p={p} g={g} s={s} cut={cut} material={w.vessel.material?.value ?? null} gap={gapAt(i)} before={gapAt(i - 1)} feeds={nozzlesOf(w.vessel.nozzles, i, w.shells.length).filter((n) => n.into)} />
      ))}
      {w.shells.map((s, i) => (
        <Nozzles key={s.b.key} g={g} s={s} list={nozzlesOf(w.vessel.nozzles, i, w.shells.length)} named />
      ))}
      <FootNote g={g} {...footnotes(w.shells, cut, g, w.vessel.material !== null, w.vessel.nozzles.find((n) => n.down !== null)?.words ?? null, w.vessel.orientation === null)} />
    </g>
  );
}

/** What is on the glass at this size. */
interface Cut {
  trays: boolean;
  detail: TrayDetail;
  solid: boolean;
  hatched: boolean;
}

function footnotes(shells: Shell[], cut: Cut, g: Glass, metal: boolean, feed: string | null, wayOpen: boolean): { lines: string[]; dash?: boolean } {
  // Close in, the note speaks of a wall that is on the glass, and past it of nothing.
  if (cut.hatched && !shells.some((x) => x.wall && wallOnGlass(g, x))) return { lines: [] };
  if (cut.hatched) {
    const tray = cut.trays && shells.some((x) => x.trays.some((t) => g.Y(x.up + t) > g.t - 60 && g.Y(x.up + t) < g.b + (x.b.weir?.metres ?? 0) * g.k));
    return {
      lines: [
        metal ? 'The thickness and the metal are the record’s. It states no lining, cladding or insulation.' : 'The thickness is from the record, which does not give a metal, lining, cladding or insulation.',
        ...(tray ? ['The tray’s plate, its ring and its liquid follow a typical pattern.'] : []),
      ],
    };
  }
  const s = shells.find((x) => x.trays.length) ?? shells[0];
  if (cut.trays && cut.detail.holes) {
    const area = Number(s.b.openArea?.value);
    return {
      lines: [
        `Holes, plate, downcomers and liquid follow a typical pattern${Number.isFinite(area) && area > 0 ? `, open over ${+(area * 100).toFixed(1)} % of the tray as recorded` : ''}.`,
        'The record states no hole size and no downcomer width.',
      ],
    };
  }
  const open = [shells.some((x) => x.openLength) && (s.lying ? 'length' : 'height'), shells.some((x) => x.openDiameter) && 'diameter'].filter(Boolean);
  const lines = [`Dashed: heads, ${s.lying ? 'saddles' : 'skirt'} and nozzles, drawn by custom. The record states no shape or height for them.`];
  if (feed && bore(shells[0]) * g.k >= 3) lines.push(feed);
  if (wayOpen) lines.push('It also does not say whether this is upright or on its side.');
  if (cut.trays && cut.detail.downcomers) lines.push('Downcomers and liquid follow a typical pattern. The record states no downcomer width.');
  if (s.radius * g.k > 6) {
    if (open.length) lines.push(`The record states no ${open.join(' and no ')}, so the outline is one that fits what it does state.`);
    else if (cut.trays && s.trays.length && !s.traysPlaced) lines.push('The record counts the stages and gives their spacing. The stack is drawn in the middle of the shell.');
  }
  return { lines, dash: true };
}

/** The two cuts through a shell's wall, across it: from its outer to its inner face on the glass, the far side first. */
function wallCuts(g: Glass, s: Shell): [[number, number], [number, number]] {
  const t = (s.wall ?? 0) * g.k;
  const [a, b] = s.lying ? [g.Y(s.up + s.radius), g.Y(s.up - s.radius)] : [g.X(s.x - s.radius), g.X(s.x + s.radius)];
  return [[a - t, a], [b, b + t]];
}
/** Whether some of a shell's wall is based on the clear glass. */
function wallOnGlass(g: Glass, s: Shell): boolean {
  const [lo, hi] = s.lying ? [g.t, g.b] : [g.l, g.r];
  const ends = s.lying ? [g.X(s.x - s.length / 2), g.X(s.x + s.length / 2)] : [g.Y(s.up + s.length), g.Y(s.up)];
  const [from, to] = s.lying ? [g.l, g.r] : [g.t, g.b];
  return ends[1] > from && ends[0] < to && wallCuts(g, s).some(([a, b]) => b > lo && a < hi);
}
/** The cut a close look is at: the right or the top one, or the other when that alone is on the glass. */
const cutSeen = (g: Glass, s: Shell): { side: 0 | 1; a: number; b: number } => {
  const [first, last] = wallCuts(g, s);
  const [lo, hi] = s.lying ? [g.t, g.b] : [g.l, g.r];
  const on = ([a, b]: [number, number]) => b > lo && a < hi;
  const side = s.lying ? (on(first) || !on(last) ? 0 : 1) : on(last) || !on(first) ? 1 : 0;
  const [a, b] = side ? last : first;
  return { side, a, b };
};

function Ground({ g, left, right }: { g: Glass; left: number; right: number }) {
  const y = g.Y(0);
  if (y < -20 || y > g.h + 20) return null;
  const a = Math.max(-40, Math.min(g.X(left) - 90, g.X(left - 1)));
  const b = Math.min(g.w + 40, Math.max(g.X(right) + 90, g.X(right + 2.4)));
  if (b <= a) return null;
  let d = '';
  for (let x = Math.ceil(a / 9) * 9; x < b; x += 9) d += `M${x} ${y + 1}l-6 6`;
  return (
    <g fill="none" stroke={LINE}>
      <path d={d} strokeWidth={0.8} strokeOpacity={0.45} />
      <path d={`M${a} ${y}H${b}`} strokeWidth={1.5} />
    </g>
  );
}

// ── one shell ──

/** The edge of a head by custom, a flat ellipse, cut to the glass: `end` 1 is the top or the right one. */
function headPoints(g: Glass, s: Shell, end: 1 | -1): string {
  const mid = s.lying ? s.up : s.x;
  const place = (v: number) => (s.lying ? g.Y(mid + v) : g.X(mid + v));
  const size = s.lying ? g.h : g.w;
  const [lo, hi] = [-60, size + 60];
  const steps = 72;
  const angle = (px: number) => {
    // Pixels back to the share of the radius, then to the ellipse's own angle.
    const t = (px - place(0)) / (place(s.radius) - place(0) || 1);
    return Math.acos(Math.max(-1, Math.min(1, t)));
  };
  const [a, b] = [angle(lo), angle(hi)].sort((p, q) => p - q);
  const at = end > 0 ? (s.lying ? s.x + s.length / 2 : s.up + s.length) : s.lying ? s.x - s.length / 2 : s.up;
  const pts: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const th = a + ((b - a) * i) / steps;
    const v = s.radius * Math.cos(th);
    const u = at + end * s.head * Math.sin(th);
    pts.push(s.lying ? `${g.X(u).toFixed(2)} ${g.Y(mid + v).toFixed(2)}` : `${g.X(mid + v).toFixed(2)} ${g.Y(u).toFixed(2)}`);
  }
  return `M${pts.join('L')}`;
}

function ShellDrawing({ g, s, cut }: { g: Glass; s: Shell; cut: Cut }) {
  const half = s.lying ? s.length / 2 : s.radius;
  const [xl, xr] = [g.X(s.x - half), g.X(s.x + half)];
  const [yt, yb] = s.lying ? [g.Y(s.up + s.radius), g.Y(s.up - s.radius)] : [g.Y(s.up + s.length), g.Y(s.up)];
  const t = (s.wall ?? 0) * g.k;
  const body = clipRect(g, xl - t, xr + t, yt - t - 1, yb + t + 1);
  // Past this size only the wall and the trays are based on the glass, and the parts drawn by custom are far off it.
  const near = s.radius * g.k > 40000;
  const heads = !near && ([1, -1] as const).map((end) => headPoints(g, s, end));
  const wallLine = s.openDiameter ? { ...CUSTOM } : { stroke: LINE, strokeWidth: 1.7 };
  const endLine = s.openLength ? { ...CUSTOM } : { stroke: DARK, strokeWidth: 1 };
  return (
    <g>
      {!near && (s.lying ? <Saddles g={g} s={s} /> : <Skirt g={g} s={s} />)}
      {heads && heads.map((d, i) => <path key={i} d={d} fill={FILL} fillOpacity={0.75} strokeLinejoin="round" {...CUSTOM} />)}
      {body && (
        <>
          <Steel g={g} x0={xl} x1={xr} y0={yt} y1={yb} shade={INSIDE} dir={s.lying ? 'y' : 'x'} opacity={s.openDiameter || s.openLength ? 0.55 : 1} />
          {cut.trays && s.trays.length > 0 && <Trays g={g} s={s} detail={cut.detail} />}
          {s.lying ? (
            <>
              <Rule g={g} dir="v" at={xl} from={yt} to={yb} {...endLine} />
              <Rule g={g} dir="v" at={xr} from={yt} to={yb} {...endLine} />
            </>
          ) : (
            <>
              <Rule g={g} dir="h" at={yt} from={xl} to={xr} {...endLine} />
              <Rule g={g} dir="h" at={yb} from={xl} to={xr} {...endLine} />
            </>
          )}
          {s.wall && cut.solid ? (
            <Walls g={g} s={s} hatched={cut.hatched} edges={[xl, xr, yt, yb]} t={t} />
          ) : s.lying ? (
            <>
              <Rule g={g} dir="h" at={yt} from={xl} to={xr} {...wallLine} />
              <Rule g={g} dir="h" at={yb} from={xl} to={xr} {...wallLine} />
            </>
          ) : (
            <>
              <Rule g={g} dir="v" at={xl} from={yt} to={yb} {...wallLine} />
              <Rule g={g} dir="v" at={xr} from={yt} to={yb} {...wallLine} data-edge={`${s.b.key}:wall`} />
            </>
          )}
        </>
      )}
      {!near && <Axis g={g} s={s} />}
    </g>
  );
}

function Walls({ g, s, hatched, edges, t }: { g: Glass; s: Shell; hatched: boolean; edges: [number, number, number, number]; t: number }) {
  const [xl, xr, yt, yb] = edges;
  const bands: [number, number, number, number][] = s.lying
    ? [[xl, xr, yt - t, yt], [xl, xr, yb, yb + t]]
    : [[xl - t, xl, yt, yb], [xr, xr + t, yt, yb]];
  return (
    <>
      {bands.map(([x0, x1, y0, y1], i) => (
        <g key={i}>
          <CutMetal g={g} x0={x0} x1={x1} y0={y0} y1={y1} hatched={hatched} />
          {s.lying ? (
            <>
              <Rule g={g} dir="h" at={y0} from={x0} to={x1} strokeWidth={hatched ? 1.7 : 1.1} />
              <Rule g={g} dir="h" at={y1} from={x0} to={x1} strokeWidth={hatched ? 1.7 : 1.1} />
            </>
          ) : (
            <>
              <Rule g={g} dir="v" at={x0} from={y0} to={y1} strokeWidth={hatched ? 1.7 : 1.1} data-edge={i ? `${s.b.key}:wall` : undefined} />
              <Rule g={g} dir="v" at={x1} from={y0} to={y1} strokeWidth={hatched ? 1.7 : 1.1} />
            </>
          )}
        </g>
      ))}
    </>
  );
}

/** The axis, in a drawing's own dash and dot. */
function Axis({ g, s }: { g: Glass; s: Shell }) {
  const past = 14;
  const style = { stroke: SOFT, strokeWidth: 0.9, strokeDasharray: '16 4 2 4', strokeOpacity: 0.75 };
  return s.lying ? (
    <Rule g={g} dir="h" at={g.Y(s.up)} from={g.X(s.x - s.length / 2 - s.head) - past} to={g.X(s.x + s.length / 2 + s.head) + past} {...style} />
  ) : (
    <Rule g={g} dir="v" at={g.X(s.x)} from={g.Y(s.up + s.length + s.head) - past} to={g.Y(s.up - s.head) + 6} {...style} />
  );
}

function Skirt({ g, s }: { g: Glass; s: Shell }) {
  const r = s.radius;
  const x = (dx: number) => g.X(s.x + dx).toFixed(2);
  const y = (up: number) => g.Y(up).toFixed(2);
  const plate = Math.max(2.5, 0.08 * g.k);
  const door = Math.min(0.32, r * 0.42);
  const tall = Math.min(1.5, s.up * 0.72);
  return (
    <g fill={MID} fillOpacity={0.42} strokeLinejoin="round" {...CUSTOM}>
      <path d={`M${x(-r)} ${y(s.up)}L${x(-r * 1.07)} ${y(0)}H${x(r * 1.07)}L${x(r)} ${y(s.up)}z`} />
      <path d={`M${x(-door)} ${y(0)}V${y(tall - door)}A${door * g.k} ${door * g.k} 0 0 1 ${x(door)} ${y(tall - door)}V${y(0)}z`} fill={DARK} fillOpacity={0.34} />
      <rect x={g.X(s.x - r * 1.16)} y={g.Y(0) - plate} width={r * 2.32 * g.k} height={plate} fill={LO} />
    </g>
  );
}

function Saddles({ g, s }: { g: Glass; s: Shell }) {
  return (
    <g fill={MID} fillOpacity={0.5} strokeLinejoin="round" {...CUSTOM}>
      {[-0.29, 0.29].map((at) => {
        const x = s.x + at * s.length;
        const w = Math.max(0.5, s.radius * 0.36);
        const top = g.Y(s.up - s.radius * 0.72);
        return (
          <g key={at}>
            <path d={`M${g.X(x - w * 0.7)} ${top}L${g.X(x - w)} ${g.Y(0.12)}H${g.X(x + w)}L${g.X(x + w * 0.7)} ${top}z`} />
            <rect x={g.X(x - w * 1.18)} y={g.Y(0.12)} width={w * 2.36 * g.k} height={0.12 * g.k} fill={LO} />
          </g>
        );
      })}
    </g>
  );
}

// ── where the streams join ──

/** The nozzles a shell carries: of two shells side by side the first takes what enters and the top product, the last the
 *  bottom one. */
const nozzlesOf = (all: Nozzle[], i: number, of: number) => all.filter((n) => (n.end === 'bottom' ? i === of - 1 : i === 0));

/** The bore a nozzle is drawn with, for want of a recorded one. */
const bore = (s: Shell) => Math.min(0.5, s.radius * 0.24);
const REACH = 0.34;

/** A flanged stub where each stream joins, or, `named`, the stream's name alongside it: names are over the dimension lines.
 *  The record names the streams and gives no nozzle a height; a column's feed stands by its recorded stage. */
function Nozzles({ g, s, list, named }: { g: Glass; s: Shell; list: Nozzle[]; named?: boolean }) {
  const w = bore(s);
  if (w * g.k < 3 || s.radius * g.k > 40000) return null;
  const feeds = list.filter((n) => n.into);
  const outs = list.filter((n) => !n.into);
  const half = s.length / 2;
  /** Where one is based on the shell, and the way it looks. */
  const spot = (n: Nozzle): { x: number; up: number; dir: 'up' | 'down' | 'left' | 'right' } => {
    if (s.lying) {
      if (n.into) return { x: s.x - half * 0.72 + feeds.indexOf(n) * w * 3.4, up: s.up + s.radius, dir: 'up' };
      const side = outs.filter((o) => o.gas === n.gas).indexOf(n);
      return { x: s.x + half * (n.gas ? 0.72 : -0.14) + side * w * 3.4, up: n.gas ? s.up + s.radius : s.up - s.radius, dir: n.gas ? 'up' : 'down' };
    }
    if (n.into) {
      if (n.down === null) return { x: s.x - s.radius, up: s.up + s.length * (0.6 - feeds.indexOf(n) * 0.14), dir: 'left' };
      // On its recorded stage, among the trays where they are drawn. More than one are apart, away from the nearer end.
      const [hi, lo] = s.trays.length ? [s.trays[s.trays.length - 1], s.trays[0]] : [s.length, 0];
      const apart = feeds.indexOf(n) * Math.max(w * 2.4, 18 / g.k) * (n.down > 0.5 ? 1 : -1);
      return { x: s.x - s.radius, up: s.up + hi - n.down * (hi - lo) + apart, dir: 'left' };
    }
    if (n.end === 'top' || (n.gas && !outs.some((o) => o.end === 'top'))) return { x: s.x, up: s.up + s.length + s.head - 0.03, dir: 'up' };
    // What leaves at the bottom comes out through the skirt.
    if (n.end === 'bottom') return { x: s.x + s.radius * 1.05, up: s.up * 0.42, dir: 'right' };
    return { x: s.x + s.radius, up: s.up + s.length * (0.12 + outs.indexOf(n) * 0.14), dir: 'right' };
  };
  const at = (x: number, up: number) => `${g.X(x).toFixed(2)} ${g.Y(up).toFixed(2)}`;
  const plate = Math.max(0.05, 3 / g.k);
  return (
    <g data-testid={named ? 'nozzle-names' : 'nozzles'}>
      {list.map((n) => {
        const { x, up, dir } = spot(n);
        const [dx, dy] = { up: [0, 1], down: [0, -1], left: [-1, 0], right: [1, 0] }[dir];
        const p = (along: number, across: number) => at(x + dx * along + dy * across, up + dy * along - dx * across);
        const [a, f] = [w / 2, w * 0.85];
        const [ex, ey] = [g.X(x + dx * (REACH + plate)), g.Y(up + dy * (REACH + plate))];
        const key = `${n.label}-${n.into}`;
        if (!named) return <path key={key} d={`M${p(0, -a)}L${p(REACH, -a)}L${p(REACH, -f)}L${p(REACH + plate, -f)}L${p(REACH + plate, f)}L${p(REACH, f)}L${p(REACH, a)}L${p(0, a)}z`} fill={MID} fillOpacity={0.5} strokeLinejoin="round" {...CUSTOM} />;
        const words = `${n.label} ${n.into ? 'in' : 'out'}`;
        if (ex < g.l + 20 || ex > g.r - 20 || ey < g.t || ey > g.b) return null;
        // Close in, the height's line is at the edge of the glass, and a name that would cross it goes.
        if (dir === 'left' && ex - 6 - wide(words, 12) < g.l + 70) return null;
        // Over a nozzle that looks up, alongside one that looks down, past the end of one at the side. On a standing
        // shell a name wider than the shell stands to the left, clear of the lines that have the diameter up.
        const wideFor = !s.lying && wide(words, 12) > s.radius * 2 * g.k - 12;
        const [tx, ty, anchor] = dir === 'up' ? (wideFor ? ([g.X(s.x - s.radius) - 10, ey + 6, 'end'] as const) : ([ex, ey - 6, 'middle'] as const)) : dir === 'down' ? ([ex + f * g.k + 6, ey - 2, 'start'] as const) : ([ex + dx * 6, ey + 4, dir === 'left' ? 'end' : 'start'] as const);
        return <Words key={key} x={tx} y={ty} size={12} anchor={anchor} soft>{words}</Words>;
      })}
    </g>
  );
}

// ── sizes and words ──

function Sizes({ p, g, s, cut, material, gap, before, feeds }: { p: Metric; g: Glass; s: Shell; cut: Cut; material: string | null; gap: number | null; before: number | null; feeds: Nozzle[] }) {
  const b = s.b;
  const named = gap !== null || before !== null;
  const half = s.lying ? s.length / 2 : s.radius;
  const t = (s.wall ?? 0) * g.k;
  const [xl, xr] = [g.X(s.x - half) - t, g.X(s.x + half) + t];
  const [yt, yb] = s.lying ? [g.Y(s.up + s.radius) - t, g.Y(s.up - s.radius) + t] : [g.Y(s.up + s.length), g.Y(s.up)];
  if (xr < -10 || xl > g.w + 10 || yb < -10 || yt > g.h + 10) return null;

  /** The stop's feature this length is, so picking the line puts it on the ruler. */
  const keyOf = (l: Len, kind: string) => {
    const all = p.ladder.stops.flatMap((x) => (x.path === p.stop.path ? x.features : [])).concat(p.stop.features);
    return (all.find((f) => f.ref !== null && f.ref === l.ref) ?? all.find((f) => f.key === `${b.key}:${kind}` || f.key === kind))?.key ?? `${b.key}:${kind}`;
  };
  const size = (l: Len, kind: string, name: string) => {
    const key = keyOf(l, kind);
    const { first, second } = lengthWords(l);
    return { first, second, name: `${named ? `${b.label} ` : ''}${name}`, on: p.picked === key, pick: () => p.pick(p.picked === key ? null : key) };
  };
  const small = s.radius * g.k < 9;
  /** A height on the shell for a leader: its own when that is on the glass, else a place on the clear glass. */
  const hold = (share: number, glass: number): number | null => {
    const y = yb + (yt - yb) * share;
    if (y > g.t + 14 && y < g.b - 4) return y;
    const held = g.t + (g.b - g.t) * glass;
    return yt < held && yb > held ? held : null;
  };
  const wall = b.wall && size(b.wall, 'wall', 'Wall thickness');
  // Close in, the words stand by whichever cut through the wall is on the glass.
  const cutAt = cutSeen(g, s);

  if (s.lying) {
    const above = Math.max(yt - REACH * g.k - 52, g.t + 38);
    const side = Math.max(xl - s.head * g.k - 40, g.l + 44);
    const x = xr - 60 > g.l && xr - 60 < g.r ? Math.max(xl + 40, xl + (xr - xl) * 0.42) : g.l + (g.r - g.l) * 0.6;
    return (
      <g>
        {b.length && <Dim g={g} dir="h" a={g.X(s.x - half)} b={g.X(s.x + half)} at={above} edge={yt > g.t ? [yt, yt] : null} {...size(b.length, 'length', 'Length')} />}
        {b.diameter && <Dim g={g} dir="v" a={yt + t} b={yb - t} at={side} edge={xl > g.l ? [xl, xl] : null} aside={-1} {...size(b.diameter, 'diameter', 'Diameter')} first={`Ø ${lengthWords(b.diameter).first}`} />}
        {wall && cut.solid && <Dim g={g} dir="v" a={cutAt.a} b={cutAt.b} at={g.l + (g.r - g.l) * 0.36} aside={-1} {...wall} />}
        {wall && !cut.solid && yt > g.t && (
          <Leader from={[x, yt]} to={[x + 30, yt + 34]} on={wall.on}>
            <SizeLabel x={x + 32} y={yt + 34} anchor="start" bare {...wall} first={`Wall ${wall.first}`} />
          </Leader>
        )}
        {cut.hatched && t > 24 && (
          <>
            {[`Inside the ${b.label ? b.label.toLowerCase() : 'vessel'}`, 'Outside'].map((words, i) => (
              <Words key={words} x={g.l + (g.r - g.l) * 0.6} y={i === cutAt.side ? cutAt.b + 24 : cutAt.a - 14}>{words}</Words>
            ))}
            {material && <MetalName g={g} x={g.l + (g.r - g.l) * 0.6} y={(cutAt.a + cutAt.b) / 2} name={material} t={t} />}
          </>
        )}
        {named && <Words x={(xl + xr) / 2} y={Math.min(g.Y(0) + 24, g.b - 10)} anchor="middle" strong>{b.label}</Words>}
      </g>
    );
  }

  const roomRight = xr + ELBOW + 96 < g.r;
  const chain = roomRight ? xr + ELBOW : Math.min(xr - 60, g.r - 74);
  // The height stands clear of the names on the way in.
  const names = bore(s) * g.k >= 3 ? Math.max(0, ...feeds.map((n) => wide(`${n.label} in`, 12) + REACH * g.k + 14)) : 0;
  const beside = xl - Math.max(44, names + 40);
  const heightAt = beside > g.l + 34 ? beside : g.l + 34;
  const over = Math.max(yt - (s.head + REACH) * g.k - 50, g.t + 38);
  // The pair of trays nearest the middle of the clear glass has the spacing.
  const middle = (g.t + g.b) / 2;
  const between = (i: number) => g.Y(s.up + (s.trays[i] + s.trays[i - 1]) / 2);
  let pair = -1;
  for (let i = 1; i < s.trays.length; i++) if (pair < 0 || Math.abs(between(i) - middle) < Math.abs(between(pair) - middle)) pair = i;
  const words = g.t + (g.b - g.t) * 0.2;
  const inside = !cut.hatched && !small;
  // Between two shells the clear heights at the ends wait until the glass has room for them.
  const ends = inside && (gap === null || gap > 300);
  const stacked = cut.trays && !cut.hatched && s.trays.length > 0;
  const lowest = s.trays[0];
  const highest = s.trays[s.trays.length - 1];

  // What is in the column of words alongside the shell, each at the height it speaks of until two would touch.
  const seen = (y: number) => y > g.t && y < g.b;
  const middleOf = (a: number, b2: number) => (Math.max(Math.min(a, b2), g.t) + Math.min(Math.max(a, b2), g.b)) / 2;
  const top = ends && stacked && b.above ? middleOf(yt, g.Y(s.up + highest)) : null;
  const foot = ends && stacked && b.below ? middleOf(yb, g.Y(s.up + lowest)) : null;
  const mid = stacked && b.spacing && pair > 0 ? between(pair) : null;
  const wallAt = wall && !cut.solid && !small ? hold(0.27, 0.72) : null;
  const stageAt = !cut.hatched && !small && b.stages && roomRight ? hold(0.73, 0.2) : null;
  const rows = ([['top', top], ['stage', stageAt], ['mid', mid], ['wall', wallAt], ['foot', foot]] as [string, number | null][]).filter((r): r is [string, number] => r[1] !== null && seen(r[1]));
  const at = new Map(spread(rows.map((r) => r[1] - (r[0] === 'stage' || r[0] === 'wall' ? 16 : 0)), 42, g.t + 20, g.b - 18).map((y, i) => [rows[i][0], y]));
  const col = (id: string) => (roomRight ? { x: xr + ELBOW + 12, y: at.get(id)! } : undefined);
  return (
    <g>
      {b.length && !cut.hatched && <Dim g={g} dir="v" a={yt} b={yb} at={heightAt} edge={heightAt < xl ? [xl, xl] : null} along={before !== null && before <= 300 ? 0.12 : undefined} {...size(b.length, 'length', 'Height')} />}
      {b.diameter && !cut.hatched && (
        <Dim g={g} dir="h" a={xl + t} b={xr - t} at={over} edge={yt > g.t + 40 ? [yt, yt] : null} {...size(b.diameter, 'diameter', 'Diameter')} first={`Ø ${lengthWords(b.diameter).first}`} aside={-1} />
      )}
      {foot !== null && at.has('foot') && (
        <Dim g={g} dir="v" a={yb} b={g.Y(s.up + lowest)} at={chain} edge={[xr, xr]} quiet column={col('foot')} {...size(b.below!, 'below', 'Under the lowest tray')} second="under the trays" />
      )}
      {top !== null && at.has('top') && <Dim g={g} dir="v" a={yt} b={g.Y(s.up + highest)} at={chain} edge={[xr, xr]} quiet column={col('top')} {...size(b.above!, 'above', 'Over the top tray')} second="over the top tray" />}
      {mid !== null && at.has('mid') && (
        <Dim
          g={g}
          dir="v"
          a={g.Y(s.up + s.trays[pair])}
          b={g.Y(s.up + s.trays[pair - 1])}
          at={chain}
          edge={roomRight ? [xr, xr] : null}
          column={col('mid')}
          {...size(b.spacing!, 'spacing', 'Tray spacing')}
          second="tray to tray"
        />
      )}
      {cut.detail.holes && !cut.hatched && b.weir && pair > 0 && <Weir g={g} s={s} tray={pair - 1} {...size(b.weir, 'weir', 'Weir height')} />}
      {wall && cut.solid && b.wall && (
        <Dim g={g} dir="h" a={cutAt.a} b={cutAt.b} at={Math.min(Math.max(yt + 30, g.t + (g.b - g.t) * (cut.hatched ? 0.5 : 0.84)), yb - 30)} {...wall} />
      )}
      {wall && wallAt !== null && at.has('wall') && (
        <Leader from={[xr, wallAt]} to={roomRight ? [xr + ELBOW + 11, at.get('wall')!] : [xr - 40, wallAt - 22]} on={wall.on}>
          <SizeLabel x={roomRight ? xr + ELBOW + 12 : xr - 42} y={roomRight ? at.get('wall')! : wallAt - 22} anchor={roomRight ? 'start' : 'end'} {...wall} first={`Wall ${wall.first}`} />
        </Leader>
      )}
      {stageAt !== null && at.has('stage') && (
        <Leader from={[Math.max(g.X(s.x + s.radius * 0.45), xr - 90), stageAt]} to={[xr + ELBOW + 11, at.get('stage')!]}>
          <Words x={xr + ELBOW + 19} y={at.get('stage')! - 2} strong>{plural(Number(b.stages!.value), 'actual stage')}</Words>
          {(b.trayType || !stacked) && <Words x={xr + ELBOW + 19} y={at.get('stage')! + 13} size={12} soft>{s.trays.length ? `${b.trayType?.value ?? ''} trays`.trim() : (b.noSpacing ?? 'no spacing recorded')}</Words>}
        </Leader>
      )}
      {cut.hatched && t > 24 && (
        <>
          {[`Inside the ${s.trays.length ? 'column' : 'vessel'}`, 'Outside'].map((said, i) => {
            const right = i === cutAt.side;
            return <Words key={said} x={right ? cutAt.b + 16 : cutAt.a - 16} y={words} anchor={right ? 'start' : 'end'} size={13.5} strong halo={i === 1}>{said}</Words>;
          })}
          {/* on the part of the wall that is on the glass */}
          {material && cutAt.a < g.r - 40 && cutAt.b > g.l + 40 && <MetalName g={g} x={(Math.max(cutAt.a, g.l) + Math.min(cutAt.b, g.r)) / 2} y={g.t + (g.b - g.t) * 0.76} name={material} t={Math.min(cutAt.b, g.r) - Math.max(cutAt.a, g.l)} upright />}
        </>
      )}
      {named && !small && <Words x={(xl + xr) / 2} y={Math.min(g.Y(0) + 24, g.b - 10)} anchor="middle" strong size={13}>{b.label}</Words>}
    </g>
  );
}

/** The metal's name, on the metal where it fits and alongside it on a leader where it does not. */
function MetalName({ g, x, y, name, t, upright }: { g: Glass; x: number; y: number; name: string; t: number; upright?: boolean }) {
  const w = wide(name, 12.5) + 18;
  const fits = upright ? t > w + 12 : t > 40;
  if (x < g.l - 200 || x > g.r + 200) return null;
  if (fits)
    return (
      <g>
        <rect x={x - w / 2} y={y - 12} width={w} height={24} rx={4} fill={MID} />
        <Words x={x} y={y + 4.3} anchor="middle" halo={false}>{name}</Words>
      </g>
    );
  const to: [number, number] = upright ? [x + t / 2 + 40, y - 20] : [x + 40, y - t / 2 - 34];
  return (
    <Leader from={[x, y]} to={to}>
      <Words x={to[0] + 6} y={to[1] + 4}>{name}</Words>
    </Leader>
  );
}

function Weir({ g, s, tray, ...rest }: { g: Glass; s: Shell; tray: number; first: string; second: string | null; name: string; on: boolean; pick: () => void }) {
  const out = (s.trays.length - 1 - tray) % 2 === 0 ? 1 : -1;
  const y = g.Y(s.up + s.trays[tray]);
  const x = g.X(s.x + out * s.radius * 0.72) - out * 30;
  const h = s.b.weir!.metres * g.k;
  if (x < g.l || x > g.r || y < g.t || y > g.b) return null;
  return <Dim g={g} dir="v" a={y - h} b={y} at={x} aside={out > 0 ? -1 : 1} {...rest} first={`Weir ${rest.first}`} />;
}
