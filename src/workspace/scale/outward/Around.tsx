// What stands round the plant, as a person kept it: each record a shape of its stated span, set where its source puts it.
// A record holds a span and a place and no outline, so a shape says how large and where, and nothing of the edge.
import type { ContextData, ScaleStop } from '@/lib/scales';
import type { ContextKind, ContextRecord } from '@/lib/contexts';
import { glassOf } from '../inward/glass';
import { FootNote, INK, LINE, MID, PAPER, SOFT, wide } from '../inward/ink';
import { lengthWords, metresOf, spread } from '../ladder';
import type { Metric, ScaleCam } from '../types';
import { num, prettyUnit } from '../../format';
import { cutToFit } from '../words';
import { circle, cutTo, groundFrom, pathOf, type LatLon, type Pt } from './geo';
import { Pickable } from './Pickable';

const EARTH = 6.3781e6;
const BOX: ReadonlySet<ContextKind> = new Set(['site', 'district', 'region']);
const dataOf = (s: ScaleStop) => s.data as unknown as ContextData;
export const isAround = (s: ScaleStop) => s.view === 'map' || s.view === 'context';

const ownPlace = (r: ContextRecord): LatLon | null => (r.latitude != null && r.longitude != null ? { latitude: r.latitude, longitude: r.longitude } : null);

/** The place every map is drawn round: the plant's site, else the record's own. */
const originOf = (stop: ScaleStop): LatLon | null => dataOf(stop).place ?? ownPlace(dataOf(stop).record);

/** Where a record's middle stands on this stop's map; null when it keeps no position. */
function middleOf(record: ContextRecord, origin: LatLon | null): { x: number; y: number } | null {
  const at = ownPlace(record);
  return at && origin ? groundFrom(origin, at, EARTH) : null;
}

export function homeAround(stop: ScaleStop): ScaleCam {
  const m = middleOf(dataOf(stop).record, originOf(stop)) ?? { x: 0, y: 0 };
  return { cx: m.x, cy: m.y, span: (metresOf(stop) ?? 1000) * 1.34 };
}

export function Around(p: Metric) {
  const { stop, ladder, size, clear, px, at, go } = p;
  const origin = originOf(stop);
  const { w, h } = size;
  const shapes = ladder.stops
    .filter((s) => isAround(s) && metresOf(s) !== null)
    .sort((a, b) => metresOf(b)! - metresOf(a)!)
    .map((s) => {
      const { record } = dataOf(s);
      const m = middleOf(record, origin);
      const [x, y] = at(m?.x ?? 0, m?.y ?? 0);
      return { s, record, placed: !!m, x, y, r: px(metresOf(s)! / 2), on: s.id === stop.id };
    });
  const seen = shapes.filter((a) => a.x + a.r > 0 && a.x - a.r < w && a.y + a.r > 0 && a.y - a.r < h);
  // A label stands over its shape; one whose top is off the glass is left to the ruler.
  const labelled = seen.filter((a) => a.y - a.r > clear.y - 4 && a.x > 40 && a.x < w - 40);
  const set = spread(labelled.map((a) => (a.r < 5 ? a.y - 18 : a.y - a.r - 11)), 21, clear.y + 6, clear.y + clear.h);
  const mine = shapes.find((a) => a.on);
  const placedSome = !!origin && shapes.some((a) => a.placed);
  // Without a position a shape stands round the middle. Its edge is dashed where the glass shows it; from wholly inside,
  // the tint on the ground is all there is of it.
  const loose = seen.filter((a) => !a.placed && !a.on);
  const inside = loose.filter((a) => (BOX.has(a.record.kind) ? Math.max(a.x, w - a.x, a.y, h - a.y) < a.r : Math.hypot(Math.max(a.x, w - a.x), Math.max(a.y, h - a.y)) < a.r));
  const notes = [
    'Drawn to its stated span. No outline is kept.',
    ...(mine && !mine.placed ? ['No position is kept, so it stands round the middle.'] : loose.length > inside.length ? ['Dashed: no position is kept, so it stands round the middle.'] : []),
    ...inside.slice(0, 1).map((a) => `The tint is ${a.record.name}, which keeps no position.`),
  ];
  return (
    <g data-testid="around">
      {shapes.map((a) => {
        const ring: Pt[] = BOX.has(a.record.kind) ? [[a.x - a.r, a.y - a.r], [a.x + a.r, a.y - a.r], [a.x + a.r, a.y + a.r], [a.x - a.r, a.y + a.r]] : circle(a.x, a.y, a.r, w, h);
        const d = pathOf(cutTo(ring, -60, -60, w + 60, h + 60));
        if (!d) return null;
        const water = a.record.kind === 'watershed';
        return (
          <path
            key={a.s.id}
            d={d}
            fill={water ? `rgb(var(--pipe) / ${a.on ? 0.13 : 0.06})` : `rgb(var(--ink) / ${a.on ? 0.055 : 0.03})`}
            stroke={water ? 'rgb(var(--pipe))' : LINE}
            strokeWidth={a.on ? 2.4 : 1.3}
            strokeOpacity={a.on ? 1 : 0.65}
            strokeDasharray={a.placed || (a.on && shapes.length === 1) ? undefined : '7 5'}
            strokeLinejoin="round"
          />
        );
      })}
      {seen.filter((a) => a.r < 5).map((a) => <Spot key={a.s.id} x={a.x} y={a.y} />)}
      {origin && !shapes.some((a) => a.record.kind === 'site' && a.r >= 5) && <Spot x={at(0, 0)[0]} y={at(0, 0)[1]} />}
      {labelled.map((a, i) => {
        const text = a.record.name;
        const sub = lengthWords(metresOf(a.s)!);
        const long = wide(text, 13) + wide(sub, 12, true) + 26;
        const x = Math.max(clear.x + long / 2, Math.min(clear.x + clear.w - long / 2, a.x));
        const y = set[i];
        const body = (
          <>
            <rect className="sc-ring" x={x - long / 2} y={y - 11} width={long} height={22} rx={5} fill={a.on ? 'rgb(var(--frame))' : PAPER} stroke={a.on ? 'rgb(var(--frame))' : 'rgb(var(--ink) / 0.3)'} />
            <text x={x - long / 2 + 8} y={y + 4.5} fontSize={13} fontWeight={600} fill={a.on ? 'rgb(var(--frame-ink))' : INK}>
              {text}
            </text>
            <text x={x + long / 2 - 8} y={y + 4.5} textAnchor="end" fontSize={12} className="sc-mono" fill={a.on ? 'rgb(var(--frame-ink))' : SOFT}>
              {sub}
            </text>
          </>
        );
        return a.on ? (
          <g key={a.s.id}>{body}</g>
        ) : (
          <Pickable key={a.s.id} id={a.s.id} on={false} pick={go} label={`${text}, ${sub} across. Go to it`}>
            {body}
          </Pickable>
        );
      })}
      {mine && <Readings record={mine.record} x={clear.x} y={clear.y + 6} />}
      {placedSome && <North x={w - 34} y={clear.y + 42} />}
      <FootNote g={glassOf(p)} lines={notes} />
    </g>
  );
}

/** A record with no span: its readings and its words on a card, since nothing in it can be drawn to a size. */
export function Card({ stop, size }: { stop: ScaleStop; size: { w: number; h: number } }) {
  const { record } = dataOf(stop);
  const list = record.readings ?? [];
  const wide_ = Math.min(560, size.w - 20);
  const h = 74 + Math.max(1, list.length) * 34 + 26;
  const [x, y] = [(size.w - wide_) / 2, Math.max(0, (size.h - h) / 2)];
  return (
    <g>
      <rect x={x} y={y} width={wide_} height={h} rx={9} fill="rgb(var(--surface-1))" stroke={LINE} strokeOpacity={0.5} />
      <text x={x + 22} y={y + 34} fontSize={16} fontWeight={600} fill={INK}>
        {record.name}
      </text>
      <text x={x + 22} y={y + 54} fontSize={12.5} fill={SOFT}>
        {record.scope ? record.scope.slice(0, 80) : 'The record states no area it speaks for.'}
      </text>
      {list.length === 0 && (
        <text x={x + 22} y={y + 96} fontSize={13.5} fill={INK}>
          No reading is kept.
        </text>
      )}
      {list.map((r, i) => (
        <g key={i}>
          <path d={`M${x + 22} ${y + 72 + i * 34}H${x + wide_ - 22}`} stroke="rgb(var(--ink) / 0.14)" />
          <text x={x + 22} y={y + 94 + i * 34} fontSize={13.5} fill={INK}>
            {r.label}
            {r.period && <tspan fill={SOFT}>{`, ${r.period}`}</tspan>}
          </text>
          <text x={x + wide_ - 22} y={y + 94 + i * 34} fontSize={14} textAnchor="end" className="sc-mono" fontWeight={600} fill={INK}>
            {num(r.value)} {prettyUnit(r.unit)}
          </text>
        </g>
      ))}
      <text x={x + 22} y={y + h - 14} fontSize={12} fill={SOFT}>
        No span is kept, so this view has no scale.
      </text>
    </g>
  );
}

function Spot({ x, y }: { x: number; y: number }) {
  return (
    <g aria-hidden>
      <circle cx={x} cy={y} r={7} fill={PAPER} stroke={LINE} strokeWidth={1.8} />
      <circle cx={x} cy={y} r={2.6} fill={LINE} />
    </g>
  );
}

function North({ x, y }: { x: number; y: number }) {
  return (
    <g role="img" aria-label="North is up">
      <path d={`M${x} ${y - 20}L${x + 7} ${y + 4}L${x} ${y - 1}L${x - 7} ${y + 4}z`} fill={MID} stroke={LINE} strokeWidth={1.3} strokeLinejoin="round" />
      <path d={`M${x} ${y - 20}L${x + 7} ${y + 4}L${x} ${y - 1}z`} fill={LINE} />
      <text x={x} y={y + 19} textAnchor="middle" fontSize={12.5} fontWeight={600} fill={INK}>
        N
      </text>
    </g>
  );
}

/** The first readings beside the shape they speak for; the panel has them all. */
function Readings({ record, x, y }: { record: ContextRecord; x: number; y: number }) {
  const list = (record.readings ?? []).slice(0, 4);
  if (!list.length) return null;
  const say = (r: (typeof list)[number]) => `${num(r.value)} ${prettyUnit(r.unit)}`;
  const label = (r: (typeof list)[number]) => (r.period ? `${r.label}, ${r.period}` : r.label);
  const w = Math.min(340, Math.max(...list.map((r) => wide(label(r), 12) + wide(say(r), 12, true) + 34)));
  return (
    <g>
      <rect x={x} y={y} width={w} height={14 + list.length * 21} rx={7} fill="rgb(var(--surface-1) / 0.94)" stroke="rgb(var(--ink) / 0.25)" />
      {list.map((r, i) => (
        <g key={i}>
          <text x={x + 10} y={y + 21 + i * 21} fontSize={12} fill={INK}>
            {cutToFit(label(r), 12, w - 32 - wide(say(r), 12, true))}
            <title>{label(r)}</title>
          </text>
          <text x={x + w - 10} y={y + 21 + i * 21} fontSize={12} textAnchor="end" className="sc-mono" fontWeight={600} fill={INK}>
            {say(r)}
          </text>
        </g>
      ))}
    </g>
  );
}
