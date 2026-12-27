// A unit the record gives no length: its usual shape in dashed line, with what the record does state written on it, and
// in words what it leaves open.
import { useId } from 'react';
import { inUnits, num, prettyUnit } from '../../format';
import { useSheet } from '../../state';
import type { Schematic } from '../types';
import { GROUND, CUSTOM, HI, INK, LINE, LO, MID, OUTSIDE, SOFT, wide, Words, wrap } from './ink';
import { vesselOf, type Nozzle, type Vessel } from './read';
import { Plate, plateHeight, useReadings } from './Plate';

/** The least height that holds a unit with the names of its streams. */
const LEAST = 80;

export function VesselSketch(p: Schematic) {
  const v = vesselOf(p.stop);
  const readings = useReadings(p.stop.facts);
  const id = useId();
  if (!v) return <g />;
  const { w, h } = p.size;
  const units = useSheet((s) => s.units);
  const open = p.ladder.skipped.filter((s) => s.path === p.stop.path).map((s) => inUnits(s.why, units));
  const all = open.flatMap((o) => wrap(o, 13, Math.min(w, 660), 2));
  const top = readings.length ? plateHeight(readings, w) + 26 : 10;
  // Where the words would take the drawing's own room, they stand in the panel alone, under the same name.
  const lines = h - all.length * 19 - 26 - top < LEAST ? wrap('The inspector lists what is not in this record.', 13, w, 2) : all;
  const foot = h - lines.length * 19 - 26;
  // The names of its streams stand whole at both sides.
  const names = Math.max(0, ...v.nozzles.map((n) => wide(`${n.label} out`, 13))) + ARROW + 16;
  // On a low glass the drawing takes the air round it, and stays above the words.
  const room = foot - top;
  const box = { x: w / 2, y: (top + foot) / 2, w: Math.max(120, Math.min(w * 0.6, 560, w - 2 * names)), h: Math.max(LEAST - 6, room - 30, Math.min(90, room - 6)) };
  return (
    <g data-testid="vessel-sketch">
      <defs>
        {(['x', 'y'] as const).map((d) => (
          <linearGradient key={d} id={`${id}${d}`} x1={0} y1={0} x2={d === 'x' ? 1 : 0} y2={d === 'y' ? 1 : 0}>
            {OUTSIDE.map(([o, c]) => (
              <stop key={o} offset={o} style={{ stopColor: c }} />
            ))}
          </linearGradient>
        ))}
      </defs>
      <Plate readings={readings} w={w} />
      {v.shape === 'exchanger' ? <Exchanger v={v} box={box} steel={`url(#${id}y)`} /> : <Tank v={v} box={box} steel={`url(#${id}x)`} />}
      <text x={w / 2} y={foot + 14} textAnchor="middle" fontSize={13.5} fontWeight={600} fill={INK}>Dashed: the usual shape, drawn by custom.</text>
      {lines.map((l, i) => (
        <text key={i} x={w / 2} y={foot + 36 + i * 19} textAnchor="middle" fontSize={13} fill={SOFT}>{l}</text>
      ))}
    </g>
  );
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** How far the arrow of a name reaches from the unit. */
const ARROW = 54;

/** A name with an arrow: into the unit or out of it. `x` is the unit's side the line touches. */
function Side({ n, x, y, way }: { n: Nozzle; x: number; y: number; way: -1 | 1 }) {
  const far = x + way * ARROW;
  const [tip, tail] = n.into ? [x + way * 3, far] : [far, x + way * 3];
  const back = Math.sign(tail - tip) * 9;
  return (
    <g>
      <path d={`M${tail} ${y}H${tip}`} stroke={LINE} strokeWidth={1.5} />
      <path d={`M${tip} ${y}l${back} -4v8z`} fill={LINE} />
      <Words x={far + way * 8} y={y + 4.5} anchor={way < 0 ? 'end' : 'start'} size={13}>{`${n.label} ${n.into ? 'in' : 'out'}`}</Words>
    </g>
  );
}

const spread = (n: number, i: number, gap: number) => (i - (n - 1) / 2) * gap;

function Exchanger({ v, box, steel }: { v: Vessel; box: Box; steel: string }) {
  // As many shells as the record counts, up to four drawn; the plate gives the count.
  const n = Math.min(4, v.shells);
  const pitch = Math.min(150, box.h / n);
  const d = Math.min(94, pitch * 0.66);
  // Nozzles and flanges keep to the shell's own share of the height, so two shells stand apart.
  const k = Math.min(1, (pitch - d) / 32);
  const [l, r] = [box.x - box.w / 2, box.x + box.w / 2];
  const [sheet, end] = [l + box.w * 0.15, r - box.w * 0.1];
  const [ins, outs] = [v.nozzles.filter((x) => x.into), v.nozzles.filter((x) => !x.into)];
  return (
    <g>
      {Array.from({ length: n }, (_, i) => {
        const y = box.y + spread(n, i, pitch);
        const [t, b] = [y - d / 2, y + d / 2];
        const tubes = Array.from({ length: Math.max(3, Math.floor(d / 11)) }, (_, j) => t + d * 0.16 + (j * d * 0.68) / (Math.max(3, Math.floor(d / 11)) - 1));
        const stub = (x: number, up: boolean) => {
          const from = up ? t : b;
          const way = up ? -1 : 1;
          return <path key={`${x}${up}`} d={`M${x - 8} ${from}v${way * 11 * k}h-5v${way * 5 * k}h26v${-way * 5 * k}h-5v${-way * 11 * k}`} fill={MID} fillOpacity={0.6} {...CUSTOM} />;
        };
        return (
          <g key={i} strokeLinejoin="round">
            {/* the channel at the left, the shell, the far head */}
            <path d={`M${sheet} ${t}H${l + d * 0.24}Q${l} ${t} ${l} ${y}Q${l} ${b} ${l + d * 0.24} ${b}H${sheet}z`} fill={steel} fillOpacity={0.85} {...CUSTOM} />
            <path d={`M${end} ${t}H${r - d * 0.3}Q${r} ${t} ${r} ${y}Q${r} ${b} ${r - d * 0.3} ${b}H${end}z`} fill={steel} fillOpacity={0.85} {...CUSTOM} />
            <rect x={sheet} y={t} width={end - sheet} height={d} fill={steel} fillOpacity={0.85} {...CUSTOM} />
            {/* the shell opened along its middle: tubes and baffles */}
            <rect x={sheet + 14} y={t + d * 0.08} width={end - sheet - 28} height={d * 0.84} rx={3} fill={HI} {...CUSTOM} />
            <path d={tubes.map((q) => `M${sheet + 14} ${q}H${end - 14}`).join('')} stroke={LO} strokeWidth={2.6} strokeOpacity={0.75} />
            <path d={[0.2, 0.4, 0.6, 0.8].map((q, j) => `M${sheet + (end - sheet) * q} ${j % 2 ? b - d * 0.08 : t + d * 0.08}v${(j % 2 ? -1 : 1) * d * 0.62}`).join('')} fill="none" {...CUSTOM} />
            {[sheet, end].map((x) => (
              <rect key={x} x={x - 4} y={t - 7 * k} width={8} height={d + 14 * k} rx={1.5} fill={MID} {...CUSTOM} />
            ))}
            {[stub(l + box.w * 0.08, true), stub(l + box.w * 0.08, false), stub(sheet + (end - sheet) * 0.1, false), stub(end - (end - sheet) * 0.1, true)]}
          </g>
        );
      })}
      {ins.map((x, i) => (
        <Side key={x.label} n={x} x={l} y={box.y + spread(n, 0, pitch) + spread(ins.length, i, 26)} way={-1} />
      ))}
      {outs.map((x, i) => (
        <Side key={x.label} n={x} x={r} y={box.y + spread(n, n - 1, pitch) + spread(outs.length, i, 26)} way={1} />
      ))}
    </g>
  );
}

function Tank({ v, box, steel }: { v: Vessel; box: Box; steel: string }) {
  const lying = v.orientation === 'horizontal';
  const tall = v.shape === 'column';
  const long = lying ? Math.min(box.w, box.h * 1.7) : box.h;
  const across = lying ? long / 2.4 : Math.min(box.w * 0.6, long / (tall ? 4.5 : 1.35));
  const [bw, bh] = lying ? [long, across] : [across, long];
  const [l, r, t, b] = [box.x - bw / 2, box.x + bw / 2, box.y - bh / 2, box.y + bh / 2];
  const e = (lying ? bh : bw) * 0.16;
  const outline = lying
    ? `M${l + e} ${t}H${r - e}A${e} ${bh / 2} 0 0 1 ${r - e} ${b}H${l + e}A${e} ${bh / 2} 0 0 1 ${l + e} ${t}z`
    : `M${l} ${t + e}A${bw / 2} ${e} 0 0 1 ${r} ${t + e}V${b - e}A${bw / 2} ${e} 0 0 1 ${l} ${b - e}z`;
  const [ins, outs] = [v.nozzles.filter((x) => x.into), v.nozzles.filter((x) => !x.into)];
  const volume = v.volume && `${num(v.volume.value)}${v.volume.unit ? ` ${prettyUnit(v.volume.unit).replace('m3', 'm³')}` : ''}`;
  const plate = volume ? Math.max(wide(volume, 20, false, 600), wide(v.volume!.unit ? 'volume' : 'volume, no unit stated', 12.5)) + 32 : 0;
  // On a low tank the streams stand closer, so each arrow meets its side.
  const gap = (n: number) => Math.min(26, Math.max(16, (bh * 0.72) / n));
  return (
    <g>
      <path d={outline} fill={steel} fillOpacity={0.85} strokeLinejoin="round" {...CUSTOM} />
      <path d={lying ? `M${l + e} ${t}V${b}M${r - e} ${t}V${b}` : `M${l} ${t + e}H${r}M${l} ${b - e}H${r}`} {...CUSTOM} />
      {volume && (
        <g>
          <rect x={box.x - plate / 2} y={box.y - 27} width={plate} height={54} rx={8} fill={GROUND} fillOpacity={0.92} />
          <text x={box.x} y={box.y + 1} textAnchor="middle" fontSize={20} fontWeight={600} fill={INK}>{volume}</text>
          <text x={box.x} y={box.y + 18} textAnchor="middle" fontSize={12.5} fill={SOFT}>{v.volume!.unit ? 'volume' : 'volume, no unit stated'}</text>
        </g>
      )}
      {ins.map((x, i) => (
        <Side key={x.label} n={x} x={l} y={box.y - bh * 0.14 + spread(ins.length, i, gap(ins.length))} way={-1} />
      ))}
      {outs.map((x, i) => (
        <Side key={x.label} n={x} x={r} y={box.y + bh * 0.14 + spread(outs.length, i, gap(outs.length))} way={1} />
      ))}
    </g>
  );
}
