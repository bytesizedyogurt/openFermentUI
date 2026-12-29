// The air over the plant as a section at true height, with the plant's tallest recorded vessel on the same ground. At a
// width that shows the whole of it a column is far under a pixel, and the view says so.
import { useId } from 'react';
import type { ScaleFeature } from '@/lib/scales';
import { useSheet } from '../../state';
import { num } from '../../format';
import { FootNote, HI, INK, LINE, LO, PAPER, VIOLET, WATER, wide, Words } from '../inward/ink';
import { glassOf } from '../inward/glass';
import { lengthWords } from '../ladder';
import { useScale } from '../store';
import type { Metric } from '../types';
import { Mark, onGlass } from './Mark';
import { Pickable } from './Pickable';
import { TALLEST, tallestOf } from './tallest';

export function Air(p: Metric) {
  const { stop, ladder, size, clear, px, at, picked, pick } = p;
  const tall = tallestOf(useSheet((s) => s.sheet));
  const { w, h } = size;
  const ground = at(0, 0)[1];
  const levels = stop.features.filter((f) => f.key !== TALLEST).sort((a, b) => a.metres - b.metres);
  const y = (m: number) => at(0, -m)[1];
  const top = stop.span?.metres ?? 0;
  const edges = [0, ...levels.map((l) => l.metres), top].filter((m, i, all) => i === 0 || m > all[i - 1]);
  // A level keeps its words while they stand clear of the one over it; the rest wait for a closer look.
  const shown: ScaleFeature[] = [];
  // The row of words at the ground is kept free of them.
  let last = -Infinity;
  for (const l of [...levels].reverse()) {
    const at_ = y(l.metres);
    if (at_ < clear.y || at_ > clear.y + clear.h || at_ > ground - 40) continue;
    if (at_ - last >= 24 || l.key === picked) {
      shown.push(l);
      last = at_;
    }
  }
  const waiting = levels.filter((l) => !shown.includes(l) && y(l.metres) > clear.y && y(l.metres) < clear.y + clear.h).length;
  // Where a map is between the air and the plant, it takes the glass before the lowest levels part.
  const gives = useScale((s) => s.auto) && ladder.stops.some((s) => (s.view === 'map' || s.view === 'context') && s.span !== null && s.span.metres < top);
  const below = `${waiting} more ${waiting === 1 ? 'level' : 'levels'} below: ${gives ? 'select Fixed, then zoom in' : 'zoom in to separate them'}`;
  const flat = ground < h && w / px(1) > 2e5;
  const x0 = at(0, 0)[0];
  const [cw, ch] = tall ? [px(tall.across ?? tall.metres / 8), px(tall.metres)] : [0, 0];
  return (
    <g data-testid="air">
      {edges.slice(1).map((m, i) => {
        const [a, b] = [Math.max(-2, y(m)), Math.min(h + 2, y(edges[i]))];
        return b > a ? <rect key={m} x={0} y={a} width={w} height={b - a} fill={WATER} fillOpacity={(i % 2 ? 0.05 : 0.085) + 0.2 / (1 + i)} /> : null;
      })}
      {ground < h && (
        <g>
          <rect x={0} y={ground} width={w} height={h - ground} fill="rgb(var(--ink) / 0.1)" />
          <path d={`M0 ${ground}H${w}`} stroke={LINE} strokeWidth={2} />
          {/* The line about the flat ground names it where the view is wide. */}
          {!flat && (
            <text x={clear.x} y={Math.min(h - 84, ground + 19)} fontSize={12.5} fill={INK}>
              Ground
            </text>
          )}
        </g>
      )}
      {levels.map((l) => {
        const at_ = y(l.metres);
        return at_ > -2 && at_ < Math.min(h, ground) ? <path key={l.key} d={`M0 ${at_}H${w}`} stroke={l.key === picked ? VIOLET : LINE} strokeOpacity={l.key === picked ? 1 : 0.45} strokeWidth={l.key === picked ? 2 : 1} /> : null;
      })}
      {shown.map((l) => {
        const on = l.key === picked;
        const long = wide(l.label, 12.5) + 18;
        return (
          <Pickable key={l.key} id={l.key} on={on} pick={pick} label={`${l.label}, ${lengthWords(l.metres, 4)} up. ${l.words}`}>
            <rect className="sc-ring" x={clear.x} y={y(l.metres) - 11} width={long} height={22} rx={5} fill={on ? VIOLET : PAPER} stroke={on ? VIOLET : 'rgb(var(--ink) / 0.25)'} />
            <text x={clear.x + 9} y={y(l.metres) + 4.5} fontSize={12.5} fill={on ? PAPER : INK}>
              {l.label}
              <title>{l.words}</title>
            </text>
          </Pickable>
        );
      })}
      {waiting > 0 && ground > clear.y + 40 && (
        <g>
          <rect x={clear.x} y={Math.min(ground - 25, clear.y + clear.h - 21)} width={wide(below, 12.5) + 18} height={22} rx={5} fill={PAPER} fillOpacity={0.92} />
          <Words x={clear.x + 9} y={Math.min(ground - 9.5, clear.y + clear.h - 5.5)} size={12.5} soft halo={false}>
            {below}
          </Words>
        </g>
      )}
      {tall && ground > 0 && ground < h && x0 > 0 && x0 < w && (
        <>
          {ch >= 1.5 && <Vessel x={x0} y={ground} w={Math.max(1.5, cw)} h={Math.min(ch, h * 3)} />}
          <Pickable id={TALLEST} on={picked === TALLEST} pick={pick} label={`${tall.unitId}, the tallest vessel in this record: ${num(tall.value)} ${tall.unit} tall, ${onGlass(ch)}`}>
            <Mark
              x={x0 + (ch > 14 ? cw / 2 : 0)}
              y={ground - (ch > 14 ? ch / 2 : 0)}
              r={ch > 14 ? 3 : 11}
              w={w}
              asked={picked === TALLEST}
              to={[x0 + 54 + (ch > 14 ? cw / 2 : 0), Math.max(clear.y + 30, ground - Math.max(74, ch / 2))]}
              first={`${tall.unitId}, the tallest vessel in this record`}
              second={`${num(tall.value)} ${tall.unit} tall, ${onGlass(ch)}`}
            />
          </Pickable>
        </>
      )}
      {flat && <FootNote g={glassOf(p)} lines={['The ground is drawn flat. At this width, the Earth’s curvature is not shown.']} />}
    </g>
  );
}

/** A standing column by custom, its height and its width to scale: a body with two heads, in the sheet's own steel. */
function Vessel({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  const id = useId();
  const head = Math.min(w * 0.3, h / 4);
  const [l, r, top] = [x - w / 2, x + w / 2, y - h];
  return (
    <g aria-hidden>
      <linearGradient id={id} x1="0" x2="1" y1="0" y2="0">
        <stop offset="0" style={{ stopColor: LO }} />
        <stop offset="0.32" style={{ stopColor: HI }} />
        <stop offset="1" style={{ stopColor: LO }} />
      </linearGradient>
      <path d={`M${l} ${top + head}Q${l} ${top} ${x} ${top}Q${r} ${top} ${r} ${top + head}V${y}H${l}z`} fill={`url(#${id})`} stroke={LINE} strokeWidth={w > 6 ? 1.6 : 1} strokeLinejoin="round" />
    </g>
  );
}
