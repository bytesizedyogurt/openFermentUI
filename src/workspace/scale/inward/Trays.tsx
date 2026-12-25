// The trays of a column in section. Their number and spacing are the record's. A plate's holes, its thickness and the
// downcomers are a typical pattern that keeps one place in the metal while the glass comes closer.
import { clip, type Glass } from './glass';
import { DARK, FILL, HI, LINE, MID, WATER } from './ink';
import type { Shell } from './world';

/** The typical pattern, in metres: a hole, a plate, the gap a downcomer leaves over the tray below. */
const HOLE = 0.012;
const PLATE = 0.003;
const FOOT = 0.06;
/** The share of the diameter a downcomer takes. */
const DOWN = 0.14;

/** How much of a cut through a row of holes is hole, for a triangular pitch with this open area. */
const openShare = (area: number | null) => Math.sqrt((area ?? 0.1) / 0.9069);

export interface TrayDetail {
  downcomers: boolean;
  liquid: boolean;
  holes: boolean;
}

export function Trays({ g, s, detail }: { g: Glass; s: Shell; detail: TrayDetail }) {
  const spacing = s.b.spacing!.metres;
  const across = 2 * s.radius;
  const wide = across * DOWN;
  const weir = s.b.weir?.metres ?? null;
  const area = s.b.openArea ? Number(s.b.openArea.value) : NaN;
  const pitch = HOLE / openShare(Number.isFinite(area) && area > 0 && area < 0.9 ? area : null);
  const thick = Math.max(detail.holes ? 2.4 : detail.downcomers ? 1.7 : 1.15, PLATE * g.k);

  let plates = '';
  let aprons = '';
  let pools = '';
  let surfaces = '';
  let rings = '';
  const perforated: { d: string; offset: number }[] = [];
  s.trays.forEach((tray, i) => {
    const y = g.Y(s.up + tray);
    const reach = spacing * g.k;
    if (y < -reach - 60 || y > g.h + reach + 60) return;
    // The liquid leaves over a weir on one side, and on the other side of the next tray.
    const out = (s.trays.length - 1 - i) % 2 === 0 ? 1 : -1;
    const wall = g.X(s.x + out * s.radius);
    const lip = g.X(s.x + out * (s.radius - wide));
    const far = g.X(s.x - out * s.radius);
    const on = clip(far, lip, g.w);
    const top = y - thick / 2;
    if (on && y > -60 && y < g.h + 60) {
      plates += `M${on[0].toFixed(2)} ${y.toFixed(2)}H${on[1].toFixed(2)}`;
      if (detail.holes) {
        // Between the landing under the downcomer from above and a plain strip before the weir.
        const from = Math.min(s.x - out * (s.radius - wide * 1.2), s.x + out * (s.radius - wide * 1.35));
        const to = Math.max(s.x - out * (s.radius - wide * 1.2), s.x + out * (s.radius - wide * 1.35));
        const run = clip(g.X(from), g.X(to), g.w);
        if (run) perforated.push({ d: `M${run[0].toFixed(2)} ${y.toFixed(2)}H${run[1].toFixed(2)}`, offset: (((run[0] - g.X(from)) / g.k) % pitch) * g.k });
        rings += `M${far} ${y + thick / 2}h${out * 0.05 * g.k}v${Math.max(2, 0.008 * g.k)}h${-out * 0.05 * g.k}z`;
      }
      if (detail.liquid && weir) {
        const h = weir * g.k;
        pools += `M${on[0].toFixed(2)} ${top.toFixed(2)}H${on[1].toFixed(2)}V${(top - h).toFixed(2)}H${on[0].toFixed(2)}z`;
        surfaces += `M${on[0].toFixed(2)} ${(top - h).toFixed(2)}H${on[1].toFixed(2)}`;
      }
    }
    if (!detail.downcomers) return;
    const below = i === 0 ? tray - Math.min(spacing, tray * 0.4) : s.trays[i - 1];
    const upper = weir && detail.liquid ? top - weir * g.k : y;
    const foot = g.Y(s.up + below + FOOT);
    const v = clip(upper, foot, g.h);
    if (v && lip > -20 && lip < g.w + 20) aprons += `M${lip.toFixed(2)} ${v[0].toFixed(2)}V${v[1].toFixed(2)}`;
    if (detail.liquid && i > 0) {
      // The liquid standing in the downcomer, drawn near half its height.
      const pool = clip(g.Y(s.up + below + spacing * 0.42), g.Y(s.up + below), g.h);
      const side = clip(lip, wall, g.w);
      if (pool && side) {
        pools += `M${side[0].toFixed(2)} ${pool[0].toFixed(2)}H${side[1].toFixed(2)}V${pool[1].toFixed(2)}H${side[0].toFixed(2)}z`;
        surfaces += `M${side[0].toFixed(2)} ${pool[0].toFixed(2)}H${side[1].toFixed(2)}`;
      }
    }
  });
  const hole = HOLE * g.k;
  const bar = pitch * g.k - hole;
  return (
    <g fill="none">
      {pools && <path d={pools} fill={WATER} fillOpacity={0.34} />}
      {surfaces && <path d={surfaces} stroke={WATER} strokeWidth={1.3} />}
      <path d={plates} stroke={LINE} strokeWidth={thick} />
      {detail.holes && (
        <>
          {thick > 4 && <path d={plates} stroke={MID} strokeWidth={thick - 2.2} />}
          {perforated.map((r) => (
            <path key={r.d} d={r.d} stroke={FILL} strokeWidth={thick + 0.6} strokeDasharray={`${hole} ${bar}`} strokeDashoffset={r.offset - bar / 2} />
          ))}
          <path d={rings} fill={HI} stroke={LINE} strokeWidth={0.8} />
        </>
      )}
      {aprons && <path d={aprons} stroke={detail.holes ? LINE : DARK} strokeWidth={detail.holes ? 2 : 1.2} />}
    </g>
  );
}
