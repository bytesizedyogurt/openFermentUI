// The plant's fence: what comes in, what leaves, and the power, fuel and steam it makes and uses, with the water that goes
// round inside. The record holds no plot plan, so this is a schematic, and the one thing drawn to a scale is the width of
// each flow, by mass.
import { useMemo } from 'react';
import type { FenceData, FenceStream, FenceUtility } from '@/lib/scales';
import { INK, LINE, MID, SOFT, VIOLET, wide } from '../inward/ink';
import type { Schematic } from '../types';
import { inUnits, showValue, words } from '../../format';
import { useSheet } from '../../state';
import { plantName } from '@/lib/sheet';
import { cutToFit } from '../words';
import { Pickable } from './Pickable';

const PIPE = 'rgb(var(--pipe))';
const WASTE = 'rgb(var(--pipe-quiet))';

type Side = 'feed' | 'product' | 'waste';
interface Row {
  s: FenceStream;
  side: Side;
  t: number;
  y: number;
  /** Where its band meets the plant. */
  at: number;
}
const HEADS: Record<Side, string> = { feed: 'Feeds', product: 'Products', waste: 'Wastes and vents' };
const COLOUR: Record<Side, string> = { feed: PIPE, product: PIPE, waste: WASTE };

/** Rows down one side, each as tall as its band or its words, the widest first. The page is as long as it is, and what
 *  finds no row on it is counted; magnifying makes rows for more. */
function lay(groups: { side: Side; list: FenceStream[] }[], per: number, pitch: number, top: number, room: number, head: number) {
  const rows: Row[] = [];
  const heads: { side: Side; y: number }[] = [];
  const more: { side: Side; list: FenceStream[]; y: number }[] = [];
  let y = top;
  const last = top + room;
  groups.forEach(({ side, list }, g) => {
    if (!list.length) return;
    if (groups.length > 1) {
      heads.push({ side, y: y + head * 0.6 });
      y += head;
    }
    // Every group still to come keeps the room for its head, one row and its count.
    const later = groups.slice(g + 1).filter((x) => x.list.length).reduce((n, x) => n + head + pitch * Math.min(3, x.list.length), 0);
    let i = 0;
    for (; i < list.length; i++) {
      const t = (list[i].mass ?? 0) * per;
      const h = Math.max(pitch, t + pitch * 0.35);
      const left = list.length - i;
      if (y + h + (left > 1 ? pitch : 0) > last - later + 0.5) break;
      rows.push({ s: list[i], side, t, y: y + h / 2, at: 0 });
      y += h;
    }
    if (i < list.length) {
      more.push({ side, list: list.slice(i), y: y + pitch / 2 });
      y += pitch;
    }
  });
  return { rows, heads, more, end: y };
}

export function Fence({ stop, ladder, size, zoom, picked, pick, go }: Schematic) {
  const d = stop.data as FenceData;
  const units = useSheet((s) => s.units);
  const title = useSheet((s) => s.sheet?.title ?? '');
  const here = ladder.stops.find((s) => s.direction === 'here');
  const closes = d.closure ? inUnits(d.closure.words, units) : '';
  // Words keep one size on the glass however far it is magnified, so a closer look has room for more rows.
  const u = 1 / Math.max(1, zoom);
  const fs = 12.5 * u;
  const pitch = 24 * u;
  const head = 26 * u;
  const { w } = size;
  const strip: Kept[] = [...d.utilities, ...d.within.map((x) => ({ key: x.ref, label: x.label.replace(/_/g, ' '), direction: 'within' as const, value: x.mass ?? 0, unit: x.unit, words: x.words ?? '' }))];
  const power = strip.length ? 34 * u + Math.ceil(strip.length / (w > 760 ? 4 : 3)) * 44 * u : 0;
  const room = size.h - power - (d.closure ? 40 * u : 0);
  const sides = useMemo(() => {
    const total = (list: FenceStream[]) => list.reduce((n, x) => n + (x.mass ?? 0), 0);
    // One width for a tonne on both sides, so the two can be set beside each other.
    const per = (0.3 * size.h) / Math.max(total(d.feeds), total([...d.products, ...d.wastes]), 1e-9);
    const L = lay([{ side: 'feed', list: d.feeds }], per, pitch, head, room - head, head);
    const R = lay([{ side: 'product', list: d.products }, { side: 'waste', list: d.wastes }], per, pitch, 0, room, head);
    const mid = room / 2 + head / 4;
    for (const { rows } of [L, R]) {
      const gap = 1.5;
      let y = mid - rows.reduce((n, r) => n + Math.max(1.2, r.t) + gap, 0) / 2;
      for (const r of rows) {
        const t = Math.max(1.2, r.t);
        r.at = y + t / 2;
        y += t + gap;
      }
    }
    const tall = Math.max(...[L, R].map(({ rows }) => (rows.length ? rows[rows.length - 1].at - rows[0].at + (rows[0].t + rows[rows.length - 1].t) / 2 : 0)));
    return { L, R, mid, tall };
  }, [d, size.h, pitch, head, room]);

  const plant = { w: w * 0.14, h: Math.max(130, sides.tall + 36), x: w * 0.43 };
  const box = { x: plant.x, y: sides.mid - plant.h / 2, w: plant.w, h: plant.h };
  const fence = { x0: box.x - w * 0.03, x1: box.x + box.w + w * 0.03, y0: Math.max(4, box.y - 30), y1: Math.min(room - 2, box.y + box.h + 22) };
  const lead = { left: w * 0.345, right: w * 0.655 };
  const say = (s: FenceStream) => (s.mass === null ? 'no flow stated' : words(showValue({ value: s.mass, unit: s.unit }, units)));

  const line = (r: Row) => {
    const t = Math.max(1.2 * u, r.t);
    const inward = r.side === 'feed';
    const [x0, y0, x1, y1] = inward ? [lead.left, r.y, box.x, r.at] : [box.x + box.w, r.at, lead.right, r.y];
    const m = (x0 + x1) / 2;
    // A band with upright ends: its two edges bend alike, so its height is the flow wherever it is measured.
    const band = `M${x0} ${y0 - t / 2}C${m} ${y0 - t / 2} ${m} ${y1 - t / 2} ${x1} ${y1 - t / 2}V${y1 + t / 2}C${m} ${y1 + t / 2} ${m} ${y0 + t / 2} ${x0} ${y0 + t / 2}z`;
    const on = picked === r.s.ref;
    const c = on ? VIOLET : COLOUR[r.side];
    const tag = r.s.label.replace(/_/g, ' ');
    const value = say(r.s);
    const [a, b] = inward ? [0, lead.left - 20 * u] : [lead.right + 20 * u, w];
    const shown = cutToFit(tag, fs, b - a - wide(value, fs * 0.96, true) - 10 * u);
    // Which way it goes, beside its words, where the arrows stand in one column.
    const [ax, s] = [inward ? lead.left - 9 * u : lead.right + 9 * u, 4.5 * u];
    return (
      <Pickable key={r.s.ref} id={r.s.ref} on={on} pick={pick} label={`${{ feed: 'Feed', product: 'Product', waste: 'Waste or vent' }[r.side]}: ${tag}, ${value}${r.s.words ? `. ${r.s.words}` : ''}`}>
        <rect x={a} y={r.y - Math.max(pitch, t) / 2} width={b - a} height={Math.max(pitch, t)} rx={4 * u} className="sc-hit" />
        <path d={band} fill="none" stroke="transparent" strokeWidth={12 * u} />
        <path className="sc-ring" d={band} fill={c} fillOpacity={on ? 0.8 : 0.6} stroke={c} strokeOpacity={on ? 1 : 0.5} strokeWidth={0.8 * u} />
        <path d={`M${ax - s} ${r.y - s}L${ax + s} ${r.y}L${ax - s} ${r.y + s}z`} fill={on ? VIOLET : LINE} />
        <text x={a + 2 * u} y={r.y + fs * 0.35} fontSize={fs} fontWeight={on ? 600 : 400} fill={on ? VIOLET : INK}>
          {shown}
          {shown !== tag && <title>{tag}</title>}
        </text>
        <text x={b - 2 * u} y={r.y + fs * 0.35} fontSize={fs * 0.96} textAnchor="end" className="sc-mono" fill={on ? VIOLET : INK}>
          {value}
        </text>
      </Pickable>
    );
  };
  const rest = ({ side, list, y }: { side: Side; list: FenceStream[]; y: number }) => {
    const x = side === 'feed' ? 2 * u : lead.right + 22 * u;
    const many = `${list.length} smaller ${side === 'feed' ? 'feeds' : side === 'product' ? 'products' : 'wastes'}`;
    return (
      <text key={side} x={x} y={y + fs * 0.35} fontSize={fs} fill={SOFT}>
        {many}, in the panel
        <title>{list.map((s) => `${s.label}: ${say(s)}`).join('\n')}</title>
      </text>
    );
  };

  return (
    <g data-testid="fence">
      <path d={`M${fence.x0} ${fence.y0}H${fence.x1}V${fence.y1}H${fence.x0}z`} fill="rgb(var(--ink) / 0.025)" stroke={LINE} strokeWidth={1.4} strokeDasharray="9 5" />
      <text x={(fence.x0 + fence.x1) / 2} y={fence.y0 + 17} textAnchor="middle" fontSize={12} fill={SOFT}>
        Plant fence
      </text>
      <text x={2 * u} y={head * 0.6} fontSize={fs} fontWeight={600} fill={INK}>
        {HEADS.feed}
      </text>
      {sides.R.heads.map((x) => (
        <text key={x.side} x={lead.right + 22 * u} y={x.y} fontSize={fs} fontWeight={600} fill={INK}>
          {HEADS[x.side]}
        </text>
      ))}
      {[...sides.L.rows, ...sides.R.rows].map(line)}
      {[...sides.L.more, ...sides.R.more].map(rest)}

      <Pickable id="here" on={false} pick={() => here && go(here.id)} label={`${plantName(title)}. Go back to the sheet`}>
        <rect className="sc-ring" {...{ x: box.x, y: box.y, width: box.w, height: box.h }} rx={6} fill="rgb(var(--surface-1))" stroke={LINE} strokeWidth={1.6} />
        <Skyline x={box.x + box.w / 2} y={sides.mid + 8} w={Math.min(96, box.w * 0.8)} />
        {plantName(title)
          .split(' ')
          .reduce<string[]>((rows, word) => {
            const last = rows[rows.length - 1];
            if (last && wide(`${last} ${word}`, 13) < box.w - 12) rows[rows.length - 1] = `${last} ${word}`;
            else rows.push(word);
            return rows;
          }, [])
          .slice(0, 3)
          .map((row, i) => (
            <text key={i} x={box.x + box.w / 2} y={sides.mid + 30 + i * 16} textAnchor="middle" fontSize={13} fontWeight={600} fill={INK}>
              {row}
            </text>
          ))}
      </Pickable>

      {strip.length > 0 && <Power title={d.within.length ? 'Power, fuel, steam and the water that goes round inside' : 'Power, fuel and steam'} list={strip} y={room + 10 * u} w={w} u={u} fs={fs} picked={picked} pick={pick} say={(x) => words(showValue({ value: x.value, unit: x.unit }, units))} />}
      {d.closure && (
        <text x={0} y={size.h - 6 * u} fontSize={fs * 0.96} fill={SOFT}>
          {closes.length * fs * 0.5 > w ? closes.split(/(?<=\.)\s/)[0] : closes}
          <title>{closes}</title>
        </text>
      )}
    </g>
  );
}

type Kept = Pick<FenceUtility, 'key' | 'label' | 'direction' | 'value' | 'unit' | 'words'>;

/** Power, fuel, steam and the site's own water in a row under the fence: an arrow in, an arrow out, or a ring for what stays inside. */
function Power({ title, list, y, w, u, fs, picked, pick, say }: { title: string; list: Kept[]; y: number; w: number; u: number; fs: number; picked: string | null; pick: (k: string) => void; say: (x: Kept) => string }) {
  const per = w > 760 ? 4 : 3;
  const each = w / per;
  return (
    <g>
      <path d={`M0 ${y}H${w}`} stroke="rgb(var(--ink) / 0.18)" strokeWidth={u} />
      <text x={0} y={y + 19 * u} fontSize={fs} fontWeight={600} fill={INK}>
        {title}
      </text>
      {list.map((x, i) => {
        const [cx, cy] = [(i % per) * each, y + 28 * u + Math.floor(i / per) * 44 * u];
        const on = picked === x.key;
        const c = on ? VIOLET : LINE;
        const m = { x: cx + 13 * u, y: cy + 18 * u, r: 11 * u };
        const way = { in: 'comes in', out: 'goes out', within: 'stays inside' }[x.direction];
        return (
          <Pickable key={x.key} id={x.key} on={on} pick={pick} label={`${x.label}: ${say(x)}, ${way}. ${x.words}`}>
            <rect className="sc-ring" x={cx} y={cy} width={each - 10 * u} height={38 * u} rx={6 * u} fill="transparent" stroke="transparent" />
            <circle cx={m.x} cy={m.y} r={m.r} fill={on ? 'rgb(var(--violet) / 0.12)' : MID} stroke={c} strokeWidth={1.2 * u} />
            {x.direction === 'within' ? (
              <path d={`M${m.x + 5 * u} ${m.y - 2 * u}A${5.2 * u} ${5.2 * u} 0 1 0 ${m.x + 4.6 * u} ${m.y + 2.8 * u}M${m.x + 5.6 * u} ${m.y - 6 * u}V${m.y - 1.6 * u}H${m.x + 1.2 * u}`} fill="none" stroke={c} strokeWidth={1.5 * u} />
            ) : (
              <path d={x.direction === 'in' ? `M${m.x - 6 * u} ${m.y}H${m.x + 5 * u}M${m.x + 1 * u} ${m.y - 4 * u}L${m.x + 5.4 * u} ${m.y}L${m.x + 1 * u} ${m.y + 4 * u}` : `M${m.x} ${m.y + 5 * u}V${m.y - 5 * u}M${m.x - 4 * u} ${m.y - 1 * u}L${m.x} ${m.y - 5.4 * u}L${m.x + 4 * u} ${m.y - 1 * u}`} fill="none" stroke={c} strokeWidth={1.6 * u} />
            )}
            <text x={cx + 31 * u} y={cy + 15 * u} fontSize={fs * 0.94} fill={on ? VIOLET : SOFT}>
              {x.label.length * fs * 0.5 > each - 46 * u ? `${x.label.slice(0, Math.floor((each - 50 * u) / (fs * 0.5)))}…` : x.label}
              <title>{x.words}</title>
            </text>
            <text x={cx + 31 * u} y={cy + 31 * u} fontSize={fs} className="sc-mono" fontWeight={500} fill={on ? VIOLET : INK}>
              {say(x)}
            </text>
          </Pickable>
        );
      })}
    </g>
  );
}

/** A plant's outline by custom: two columns, a tank and a stack, standing for the drawing inside. */
function Skyline({ x, y, w }: { x: number; y: number; w: number }) {
  const s = w / 96;
  const at = (dx: number, dy: number) => `${(x + (dx - 48) * s).toFixed(1)} ${(y + dy * s).toFixed(1)}`;
  return (
    <g fill={MID} stroke={LINE} strokeWidth={1.2} strokeLinejoin="round" aria-hidden>
      <path d={`M${at(8, 0)}V${y - 50 * s}Q${at(13, -56)} ${at(18, -50)}V${y}z`} />
      <path d={`M${at(24, 0)}V${y - 36 * s}Q${at(30, -42)} ${at(36, -36)}V${y}z`} />
      <path d={`M${at(42, 0)}V${y - 20 * s}Q${at(55, -27)} ${at(68, -20)}V${y}z`} />
      <path d={`M${at(77, 0)}L${at(79, -58)}H${(x + 36 * s).toFixed(1)}L${at(86, 0)}z`} />
      <path d={`M${at(2, 0)}H${(x + 46 * s).toFixed(1)}`} strokeWidth={1.6} />
    </g>
  );
}
