// What is around the plant, as a person kept it: each record a shape of its stated span, set where its source puts it. A
// record has a span and a place and no outline, so a shape says how large and where, and nothing of the edge.
import type { ContextData, ScaleStop } from '@/lib/scales';
import type { ContextKind, ContextRecord } from '@/lib/contexts';
import { glassOf } from '../inward/glass';
import { FootNote, INK, LINE, MID, PAPER, SOFT, wide, Words } from '../inward/ink';
import { lengthWords, metresOf, spread } from '../ladder';
import type { Metric, ScaleCam } from '../types';
import { num, prettyUnit } from '../../format';
import { cutToFit } from '../words';
import { circle, cutTo, groundFrom, pathOf, type LatLon, type Pt } from './geo';
import { Pickable } from './Pickable';

const EARTH = 6.3781e6;
const BOX: ReadonlySet<ContextKind> = new Set(['site', 'district', 'region']);
const dataOf = (s: ScaleStop) => s.data as ContextData;
export const isAround = (s: ScaleStop) => s.view === 'map' || s.view === 'context';

const ownPlace = (r: ContextRecord): LatLon | null => (r.latitude != null && r.longitude != null ? { latitude: r.latitude, longitude: r.longitude } : null);

/** The place every map is drawn round: the plant's site, else the record's own. */
const originOf = (stop: ScaleStop): LatLon | null => dataOf(stop).site ?? ownPlace(dataOf(stop).record);

/** Where a record's middle is based on this stop's map; null when it has no position. */
function middleOf(record: ContextRecord, origin: LatLon | null): { x: number; y: number } | null {
  const at = ownPlace(record);
  return at && origin ? groundFrom(origin, at, EARTH) : null;
}

export function homeAround(stop: ScaleStop): ScaleCam {
  const m = middleOf(dataOf(stop).record, originOf(stop)) ?? { x: 0, y: 0 };
  return { cx: m.x, cy: m.y, span: (metresOf(stop) ?? 1000) * 1.34 };
}

const edgeOf = (r: ContextRecord) => `Edge of ${r.name}`;
interface Round {
  x: number;
  y: number;
  r: number;
  record: ContextRecord;
}

/** Whether a plate is based on the outline of a shape. */
function cuts(a: Round, b: Box): boolean {
  const [dx, dy] = [Math.max(b.x - a.x, 0, a.x - b.x - b.w), Math.max(b.y - a.y, 0, a.y - b.y - b.h)];
  const [fx, fy] = [Math.max(Math.abs(b.x - a.x), Math.abs(b.x + b.w - a.x)), Math.max(Math.abs(b.y - a.y), Math.abs(b.y + b.h - a.y))];
  const [near, far] = BOX.has(a.record.kind) ? [Math.max(dx, dy), Math.max(fx, fy)] : [Math.hypot(dx, dy), Math.hypot(fx, fy)];
  return near < a.r + 4 && far > a.r - 4;
}
const meet = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** The place for the name of an edge that crosses the clear glass: as far from what the view is of as the names already
 *  there and the outline of the view's own shape allow. The name is based on the edge, or alongside it. */
function edgeSpot(a: Round, ring: Pt[], c: Metric['clear'], from: Round | null, long: number, taken: Box[]): Pt | null {
  const [x0, y0, x1, y1] = [c.x, c.y + 24, c.x + c.w, c.y + c.h - 44];
  const mid = from ?? { x: c.x + c.w / 2, y: c.y + c.h / 2 };
  const sides: Pt[] = [];
  if (BOX.has(a.record.kind)) {
    for (let x = Math.max(x0, a.x - a.r); x <= Math.min(x1, a.x + a.r); x += 20) sides.push([x, a.y - a.r], [x, a.y + a.r]);
    for (let y = Math.max(y0, a.y - a.r); y <= Math.min(y1, a.y + a.r); y += 20) sides.push([a.x - a.r, y], [a.x + a.r, y]);
  }
  let best: Pt | null = null;
  let far = 0;
  for (const [x, y] of sides.length ? sides : ring) {
    if (x < x0 || x > x1 || y < y0 || y > y1) continue;
    const d = Math.hypot(x - mid.x, y - mid.y);
    if (d <= far) continue;
    for (const shift of [0, long / 2 + 8, -long / 2 - 8]) {
      const box = { x: x + shift - long / 2, y: y - 9, w: long, h: 18 };
      if (box.x < x0 || box.x + long > x1 || taken.some((b) => meet(b, box)) || (from && cuts(from, box))) continue;
      [best, far] = [[x + shift, y], d];
      break;
    }
  }
  return best;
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
  // A label is over its shape; one whose top is off the glass is left to the ruler.
  const labelled = seen.filter((a) => a.y - a.r > clear.y - 4 && a.x > 40 && a.x < w - 40);
  const set = spread(labelled.map((a) => (a.r < 5 ? a.y - 18 : a.y - a.r - 11)), 21, clear.y + 6, clear.y + clear.h);
  const mine = shapes.find((a) => a.on);
  const card = mine ? readingsAt(mine.record, clear.x, clear.y + 6) : null;
  const names = labelled.map((a, i) => {
    const sub = lengthWords(metresOf(a.s)!);
    const long = wide(a.record.name, 13) + wide(sub, 12, true) + 26;
    let x = Math.max(clear.x + long / 2, Math.min(clear.x + clear.w - long / 2, a.x));
    let y = set[i];
    // A name keeps off the readings: past their right edge where the glass has the room, else under them.
    if (card && y - 11 < card.y + card.h + 6 && x - long / 2 < card.x + card.w + 8) {
      if (card.x + card.w + 8 + long <= clear.x + clear.w) x = card.x + card.w + 8 + long / 2;
      else y = card.y + card.h + 18;
    }
    return { a, sub, x, y, long };
  });
  // An edge that crosses the glass while its shape's name is off it says whose it is.
  const north = { x: w - 54, y: clear.y + 14, w: 40, h: 54 };
  const taken = [...names.map((n) => ({ x: n.x - n.long / 2, y: n.y - 11, w: n.long, h: 22 })), ...(card ? [card] : []), north];
  const edges = seen
    .filter((a) => !a.on && !labelled.includes(a) && a.r >= 5)
    .map((a) => ({ a, spot: edgeSpot(a, circle(a.x, a.y, a.r, w, h), clear, mine ?? null, wide(edgeOf(a.record), 12) + 8, taken) }))
    .filter((e): e is { a: (typeof seen)[number]; spot: Pt } => e.spot !== null);
  const site = dataOf(stop).site ?? null;
  // The plant's own spot, where no shape on the glass is its site.
  const spot = site && !shapes.some((a) => a.record.id === site.contextId && a.r >= 5) ? at(0, 0) : null;
  const placedSome = !!origin && shapes.some((a) => a.placed);
  // Without a position a shape is around the middle. Its edge is dashed where the glass shows it; from wholly inside,
  // the tint on the ground is all there is of it.
  const loose = seen.filter((a) => !a.placed && !a.on);
  const inside = loose.filter((a) => (BOX.has(a.record.kind) ? Math.max(a.x, w - a.x, a.y, h - a.y) < a.r : Math.hypot(Math.max(a.x, w - a.x), Math.max(a.y, h - a.y)) < a.r));
  const notes = [
    'Drawn to its stated span. It has no outline.',
    ...(mine && !mine.placed ? ['It has no position, so it is drawn round the middle.'] : loose.length > inside.length ? ['Dashed: it has no position, so it is drawn round the middle.'] : []),
    ...inside.slice(0, 1).map((a) => `The tint is ${a.record.name}, which has no position.`),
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
      {spot && site && (
        <g>
          <Spot x={spot[0]} y={spot[1]} />
          {!shapes.some((a) => a.record.id === site.contextId) && (
            <Words x={spot[0]} y={spot[1] + 24} anchor="middle" size={12.5} strong>{`${site.name}, the plant’s site${site.name.toLowerCase().includes(site.standing) ? '' : `, ${site.standing}`}`}</Words>
          )}
        </g>
      )}
      {edges.map(({ a, spot: [x, y] }) => (
        <Words key={a.s.id} x={x} y={y + 4} anchor="middle" size={12} soft>{edgeOf(a.record)}</Words>
      ))}
      {names.map(({ a, sub, x, y, long }) => {
        const text = a.record.name;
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
      {mine && card && <Readings record={mine.record} at={card} />}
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

type Reading = NonNullable<ContextRecord['readings']>[number];
const firstReadings = (record: ContextRecord): Reading[] => (record.readings ?? []).slice(0, 4);
const sayReading = (r: Reading) => `${num(r.value)} ${prettyUnit(r.unit)}`;
const labelReading = (r: Reading) => (r.period ? `${r.label}, ${r.period}` : r.label);
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** The plate the first readings are based on; null when none is saved. */
function readingsAt(record: ContextRecord, x: number, y: number): Box | null {
  const list = firstReadings(record);
  return list.length ? { x, y, w: Math.min(340, Math.max(...list.map((r) => wide(labelReading(r), 12) + wide(sayReading(r), 12, true) + 34))), h: 14 + list.length * 21 } : null;
}

/** The first readings alongside the shape they speak for; the panel has them all. */
function Readings({ record, at: { x, y, w, h } }: { record: ContextRecord; at: Box }) {
  const list = firstReadings(record);
  const [say, label] = [sayReading, labelReading];
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={7} fill="rgb(var(--surface-1) / 0.94)" stroke="rgb(var(--ink) / 0.25)" />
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
