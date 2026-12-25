// The drawing. One SVG world under one camera: pipes, equipment, areas, and whatever is laid over them for a moment.
//
// The camera lives outside React. A gesture moves the world's transform directly and React draws again only when the
// scale passes a step that changes what is legible, so a plant of a hundred streams follows the hand. The store keeps
// the camera once the hand rests.
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { useStore } from '@/store';
import { parseRef, streamName, streamValue, type FlowsheetSheet, type ValueTrace } from '@/lib/sheet';
import type { RunReport } from '@/lib/studies';
import { cx } from '@/components/ui';
import { EQUIPMENT, Equipment, EquipmentDefs, EquipmentNozzles } from './Equipment';
import { plural, showValue, words, type Units } from './format';
import { longestRun, pathOf, type Box, type Pt } from './layout';
import { lensView, type Badge, type LensView } from './lens';
import { FRAME_PAD, LABEL_H, LINK_H, boundsOf, nodeFor, pipeFor, type Plan, type PlanNode, type PlanPipe } from './plan';
import { useSheet, type Camera } from './state';
import type { Marks } from './marks';

const MIN_K = 0.08;
const MAX_K = 4;
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

const clampK = (k: number) => Math.min(MAX_K, Math.max(MIN_K, k));
/** The step the text scale takes at camera scale k: 1 near full size, larger as the drawing shrinks, so words keep a readable size on the glass. */
const textScale = (k: number) => (k >= 0.86 ? 1 : Math.pow(1.09, Math.ceil(Math.log(0.86 / k) / Math.log(1.09))));

/** The legend's height in the lens with the most to say. */
const LEGEND_TALL = 196;

/** Past this text scale words would cover the drawing: a tag then shows for what is pointed at, selected or lit, and areas carry the names. */
const FAR = 2.9;

/** Under this height the free canvas is a strip: the drawing then fits its width and is panned, at no less than LEAST_K. */
const STRIP = 260;
const LEAST_K = 0.35;

/** The camera that shows `box` whole inside the free part of the canvas. */
function fitTo(box: Box, size: { w: number; h: number }, free: Insets, pad = 28, most = 1.25): Camera {
  const w = Math.max(80, size.w - free.left - free.right - 2 * pad);
  const h = Math.max(80, size.h - free.top - free.bottom - 2 * pad);
  const across = w / Math.max(1, box.w);
  const down = h / Math.max(1, box.h);
  const k = clampK(Math.min(across, h < STRIP - 2 * pad ? Math.max(down, LEAST_K) : down, most));
  return { k, x: free.left + pad + (w - box.w * k) / 2 - box.x * k, y: free.top + pad + (h - box.h * k) / 2 - box.y * k };
}

/** The same, clear of a panel that stands over the drawing: moved aside where there is slack, then made smaller. */
function fitClear(plan: Plan, box: Box, size: { w: number; h: number }, free: Insets, over: Box | null): Camera {
  const first = fitTo(box, size, free);
  if (!over) return first;
  const things: Box[] = [
    ...plan.nodes.map((n) => n.box),
    ...plan.pipes.flatMap((p) => p.points.slice(1).map((q, i) => ({ x: Math.min(q.x, p.points[i].x), y: Math.min(q.y, p.points[i].y), w: Math.abs(q.x - p.points[i].x), h: Math.abs(q.y - p.points[i].y) }))),
  ];
  const pad = 14;
  const clear = (c: Camera) =>
    !things.some((t) => t.x * c.k + c.x < over.x + over.w && (t.x + t.w) * c.k + c.x + pad > over.x && t.y * c.k + c.y < over.y + over.h && (t.y + t.h) * c.k + c.y + pad > over.y);
  if (clear(first)) return first;
  const steps = [0, -0.25, 0.25, -0.5, 0.5, -0.75, 0.75, -1, 1];
  for (let f = 1; f > 0.55; f *= 0.97) {
    const at = fitTo(box, size, free, 28, first.k * f);
    const sx = Math.max(0, (size.w - free.left - free.right - box.w * at.k) / 2 - pad);
    const sy = Math.max(0, (size.h - free.top - free.bottom - box.h * at.k) / 2 - 4);
    for (const dy of steps) for (const dx of steps) {
      const c = { ...at, x: at.x + dx * sx, y: at.y + dy * sy };
      if (clear(c)) return c;
    }
  }
  return first;
}

/** How wide a pipe is drawn at text scale s, and how large its arrows are. */
const drawnWidth = (width: number, s: number) => width * (s > 1 ? 1 + (s - 1) * 0.55 : 1);
const arrowSize = (width: number, s: number, far: boolean) =>
  Math.min(Math.max(7.5, width * 1.7) * (far ? 1.15 : s > 1 ? Math.sqrt(s) : 1), Math.max(14 * Math.sqrt(s), width * 1.35));

interface Label {
  x: number;
  y: number;
  text: string;
  anchor: 'middle' | 'start';
}

/** Words beside their pipes where they cover nothing: the ones that matter most first, and the rest left to a pointer. */
function placeLabels(plan: Plan, view: LensView, s: number, far: boolean, first: Set<string>): Map<string, Label> {
  // A unit's words are its tag and, close in, its type.
  const taken: Box[] = plan.nodes.map((n) => (n.kind === 'unit' ? { ...n.box, h: n.box.h - LABEL_H + 9 + (s < 1.35 ? 36 : 20) * s } : n.box));
  // An end's words, with the reading under its name.
  if (!far)
    for (const n of plan.nodes) {
      if (n.kind !== 'end' || !n.lines) continue;
      const reading = view.lens === 'process' ? '' : (view.pipe(n.streams!, { returns: false, main: false }).label ?? '');
      const w = Math.max(...n.lines.map((l) => l.length * 6.4), reading.length * 7.2) * s;
      taken.push({ x: n.side === 'in' ? n.box.x + n.box.w - 12 - w : n.box.x + 14, y: n.box.y + 11 - 8 * s, w, h: (n.lines.length * 13 + (reading ? 13.5 : 0) + 3) * s });
    }
  const hit = (b: Box) => taken.some((t) => b.x < t.x + t.w && b.x + b.w > t.x && b.y < t.y + t.h && b.y + b.h > t.y);
  // A pipe under the words of another would read as that other's.
  const segs = plan.pipes.flatMap((p) => {
    const half = drawnWidth(view.pipe(p.streams, p).width, s) / 2;
    return p.points.slice(1).map((q, i) => ({ a: p.points[i], b: q, half }));
  });
  const crossed = (b: Box) =>
    segs.some((g) => Math.min(g.a.x, g.b.x) - g.half < b.x + b.w && Math.max(g.a.x, g.b.x) + g.half > b.x && Math.min(g.a.y, g.b.y) - g.half < b.y + b.h && Math.max(g.a.y, g.b.y) + g.half > b.y);
  const out = new Map<string, Label>();
  const rank = (p: PlanPipe) => (first.has(p.id) ? 0 : p.main ? 1 : p.returns ? 2 : 3);
  const h = 13 * s;
  for (const p of [...plan.pipes].sort((a, b) => rank(a) - rank(b))) {
    const look = view.pipe(p.streams, p);
    if (!look.label || (far && !first.has(p.id))) continue;
    // An end carries its stream's name and reading, and a link its stream's name.
    if (p.from.startsWith('end:') || p.to.startsWith('end:')) continue;
    if (view.lens === 'process' && (p.from.startsWith('link:') || p.to.startsWith('link:'))) continue;
    const w = look.label.length * 6.9 * s + 6 * s;
    const spots: Label[] = [];
    const runs = p.points
      .slice(1)
      .map((b, i) => ({ a: p.points[i], b, len: Math.abs(b.x - p.points[i].x) + Math.abs(b.y - p.points[i].y) }))
      .sort((a, b) => b.len - a.len)
      .slice(0, 4);
    const width = drawnWidth(look.width, s);
    const off = width / 2 + 4 * s;
    // Words on a long run stand clear of the arrow at its middle.
    const arrow = arrowSize(width, s, far);
    const long = longestRun(p.points);
    const mid: Box | null = long.length > 190 ? { x: (long.a.x + long.b.x) / 2 - arrow * 1.6, y: (long.a.y + long.b.y) / 2 - arrow * 0.72, w: arrow * 3.2, h: arrow * 1.44 } : null;
    for (const r of runs) {
      if (Math.abs(r.a.y - r.b.y) < 0.5) {
        // A long run has its arrow at the middle.
        for (const f of r.len > 190 ? [0.3, 0.7, 0.5, 0.18, 0.82] : [0.5, 0.25, 0.75]) {
          const x = r.a.x + (r.b.x - r.a.x) * f;
          spots.push({ x, y: r.a.y - off, text: look.label, anchor: 'middle' }, { x, y: r.a.y + off + h * 0.78, text: look.label, anchor: 'middle' });
        }
      } else {
        for (const f of [0.5, 0.25, 0.75]) {
          const y = r.a.y + (r.b.y - r.a.y) * f;
          spots.push({ x: r.a.x + off, y: y + h * 0.35, text: look.label, anchor: 'start' }, { x: r.a.x - off - w, y: y + h * 0.35, text: look.label, anchor: 'start' });
        }
      }
    }
    for (const c of spots) {
      const b: Box = { x: c.anchor === 'middle' ? c.x - w / 2 : c.x, y: c.y - h * 0.82, w, h };
      if (hit(b) || crossed(b) || (mid && overlap(b, mid) > 0)) continue;
      taken.push(b);
      out.set(p.id, c);
      break;
    }
  }
  return out;
}

const toneClass: Record<Badge['tone'], string> = {
  in: 'of-badge-in',
  out: 'of-badge-out',
  plain: 'of-badge-plain',
  person: 'of-badge-plain',
  measured: 'of-badge-plain',
  estimate: 'of-badge-plain',
  package: 'of-badge-quiet',
  missing: 'of-badge-quiet',
};

function Chip({ x, y, s, badge, kind }: { x: number; y: number; s: number; badge: Badge; kind?: string }) {
  const text = `${badge.mark ? `${badge.mark} ` : ''}${badge.text}`;
  const w = text.length * 6.6 * s + 14 * s;
  return (
    <g className={cx('of-badge', kind ?? toneClass[badge.tone])} transform={`translate(${x - w / 2} ${y})`}>
      <rect width={w} height={21 * s} rx={5 * s} />
      <text x={w / 2} y={14.6 * s} fontSize={12 * s} textAnchor="middle">
        {text}
      </text>
      {badge.share !== undefined && <rect className="of-badge-track" x={0} y={23.5 * s} width={w} height={3 * s} rx={1.5 * s} />}
      {badge.share !== undefined && <rect className="of-badge-bar" x={0} y={23.5 * s} width={Math.max(1.5 * s, w * badge.share)} height={3 * s} rx={1.5 * s} />}
    </g>
  );
}

/** What was set differently between two runs, over the unit or the pipe it belongs to. */
function SetChip({ x, y, s, texts, side = 0 }: { x: number; y: number; s: number; texts: string[]; /** Which way it runs from x: left, right or both. */ side?: -1 | 0 | 1 }) {
  const text = `${texts[0]}${texts.length > 1 ? `, ${texts.length - 1} more` : ''}`;
  return <Chip x={x + side * (text.length * 3.3 + 7) * s} y={y} s={s} badge={{ text, tone: 'plain' }} kind="of-badge-set" />;
}

function Arrow({ at, dx, dy, size, colour }: { at: Pt; dx: number; dy: number; size: number; colour: string }) {
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  return <path d={`M0 0L${-size * 1.5} ${-size * 0.72}L${-size * 1.18} 0L${-size * 1.5} ${size * 0.72}Z`} transform={`translate(${at.x.toFixed(1)} ${at.y.toFixed(1)}) rotate(${angle})`} fill={colour} />;
}

interface PipeProps {
  pipe: PlanPipe;
  view: LensView;
  label: Label | undefined;
  s: number;
  dim: boolean;
  lit: boolean;
  selected: boolean;
  violet: boolean;
  proposed: boolean;
  /** An input of its stream differs between two compared runs. */
  outlined: boolean;
  far: boolean;
}

const Pipe = memo(function Pipe({ pipe, view, label, s, dim, lit, selected, violet, proposed, outlined, far }: PipeProps) {
  const look = view.pipe(pipe.streams, pipe);
  // The pipe runs on behind the bodies it joins, which are opaque there.
  const pts = pipe.points;
  const d = pathOf(pts, 9);
  const colour = violet ? 'rgb(var(--violet))' : look.colour;
  const width = Math.max(drawnWidth(look.width, s), selected || lit ? 5 * Math.sqrt(s) : 0);
  const run = longestRun(pts);
  const end = pts[pts.length - 1];
  const before = pts[pts.length - 2] ?? end;
  const size = arrowSize(width, s, far);
  const toUnit = !pipe.to.startsWith('end:');
  const tip = { x: end.x - (toUnit ? 5 : 1), y: end.y };
  const at = { x: (run.a.x + run.b.x) / 2, y: (run.a.y + run.b.y) / 2 };
  const mid = run.length > 190 ? at : null;
  const one = pipe.streams.length === 1 ? pipe.streams[0] : null;
  return (
    <g className={cx('of-pipe', dim && 'of-dim')} data-pick={one ? `stream:${one.key}` : pipe.id} data-testid="sheet-pipe">
      <path d={d} fill="none" stroke="rgb(var(--sheet))" strokeWidth={width + 6} />
      {outlined && <path className="of-set" d={d} strokeWidth={width + 7 * Math.sqrt(s)} />}
      {selected && <path d={d} fill="none" stroke="rgb(var(--ink) / 0.16)" strokeWidth={width + 10 * Math.sqrt(s)} strokeLinejoin="round" />}
      <path d={d} fill="none" stroke={colour} strokeWidth={width} strokeLinejoin="round" strokeDasharray={look.missing ? `${7 * s} ${6 * s}` : undefined} />
      {pipe.streams.length > 1 && <path d={d} fill="none" stroke="rgb(var(--sheet))" strokeWidth={Math.max(1, width * 0.22)} />}
      <Arrow at={tip} dx={end.x - before.x || 1} dy={end.y - before.y} size={size} colour={colour} />
      {mid && <Arrow at={mid} dx={run.b.x - run.a.x} dy={run.b.y - run.a.y} size={size} colour={colour} />}
      {label && (
        <text className={cx('of-pipe-label', selected && 'of-strong')} x={label.x} y={label.y} fontSize={12 * s} textAnchor={label.anchor}>
          {label.text}
        </text>
      )}
      {proposed && <circle cx={at.x} cy={at.y} r={6 * s} fill="rgb(var(--violet))" stroke="rgb(var(--sheet))" strokeWidth={2 * s} />}
      <path d={d} fill="none" stroke="transparent" strokeWidth={Math.max(16, width + 10) * Math.max(1, s * 0.9)} />
    </g>
  );
});

const cut = (text: string, room: number) => (text.length <= room ? text : `${text.slice(0, Math.max(1, room - 1))}…`);

interface NodeProps {
  node: PlanNode;
  view: LensView;
  s: number;
  detail: 'full' | 'plain' | 'mark';
  dim: boolean;
  violet: boolean;
  mark: Marks;
  /** The plant with every unit open, too far off for words. */
  far: boolean;
  /** Named whatever the distance: selected, pointed at or lit. */
  named?: boolean;
  /** The value being traced, over the unit it belongs to. */
  lead?: string | null;
  ports?: Ports;
}
interface Ports {
  left: number[];
  right: number[];
}

const UnitNode = memo(function UnitNode({ node, view, s, detail, dim, violet, mark, far, named, lead, ports }: NodeProps) {
  const u = node.unit!;
  const { body, box } = node;
  const badge = view.unit(u);
  const w = u.id.length * 7.3 * s + 14 * s;
  const cxm = body.x + body.w / 2;
  const name = detail === 'full' && s < 1.35 ? cut(u.type, Math.floor(((box.w + 70) / s) / 6.6)) : null;
  const proposed = mark.draft.has(node.ref);
  const diff = mark.diff.get(node.ref);
  const set = mark.set.get(node.ref);
  const said = !far || named || violet;
  // One reading stands over a unit; close in, a difference between two runs stands over the reading.
  const over: { badge: Badge; kind?: string }[] = lead
    ? [{ badge: { text: lead, tone: 'plain' }, kind: 'of-badge-lead' }]
    : [...(badge && (!diff || s < 1.3) ? [{ badge }] : []), ...(diff ? [{ badge: diff, kind: 'of-badge-diff' }] : [])];
  // Marks flank the tag, and stay small beside the equipment from far off.
  const near = Math.min(s, 1.8);
  let top = body.y;
  const chips = over.map((o) => ({ ...o, y: (top -= (o.badge.share !== undefined ? 31 : 27) * s) }));
  return (
    <g className={cx('of-unit', dim && 'of-dim', violet && 'of-violet')} data-pick={node.ref} data-testid="sheet-unit" data-unit={u.id}>
      <rect x={box.x - 6} y={box.y - 6} width={box.w + 12} height={box.h + 8} fill="transparent" />
      <g transform={`translate(${body.x} ${body.y})`}>
        <Equipment symbol={u.symbol} detail={detail} />
        {ports && <EquipmentNozzles symbol={u.symbol} detail={detail} left={ports.left} right={ports.right} />}
      </g>
      {said && (
        <g transform={`translate(${cxm - w / 2} ${body.y + body.h + 7})`} className="of-tag">
          <rect width={w} height={19 * s} rx={4 * s} />
          <text x={w / 2} y={13.6 * s} fontSize={12 * s} textAnchor="middle">
            {u.id}
          </text>
        </g>
      )}
      {name && (
        <text className="of-unit-name" x={cxm} y={body.y + body.h + 7 + 19 * s + 13 * s} fontSize={11.5 * s} textAnchor="middle">
          {name}
        </text>
      )}
      {set && <rect className="of-set" x={body.x - 8} y={body.y - 8} width={body.w + 16} height={body.h + 14} rx={8} strokeWidth={2 * s} />}
      {said && chips.map((c, i) => <Chip key={i} x={cxm} y={c.y} s={s} badge={c.badge} kind={c.kind} />)}
      {said && set && <SetChip x={cxm} y={top - 30 * s} s={s} texts={set} />}
      {proposed && <rect className="of-proposed" x={body.x - 9} y={body.y - 9} width={body.w + 18} height={body.h + 18} rx={8} strokeWidth={2 * s} strokeDasharray={`${3 * s} ${4 * s}`} />}
      {mark.finding.has(node.ref) && (
        <path className="of-finding" transform={`translate(${said ? cxm + w / 2 + 12 * near : body.x + body.w} ${said ? body.y + body.h + 7 + 10 * s : body.y}) scale(${near})`} d="M0 -8L8 6H-8Z" strokeWidth={1.4}>
          <title>The validator has a finding here</title>
        </path>
      )}
      {mark.pinned.has(node.ref) && <path className="of-pinned" transform={`translate(${said ? cxm - w / 2 - 14 * near : body.x - 12 * near} ${said ? body.y + body.h + 7 + 9.5 * s : body.y}) scale(${near})`} d="M0 -7H10V7L5 3L0 7Z" />}
    </g>
  );
});

const AreaNode = memo(function AreaNode({ node, view, s, dim, violet, mark }: NodeProps) {
  const a = node.area!;
  const { box } = node;
  const badge = view.area(a);
  const units = mark.unitsOf.get(a.id) ?? [];
  const shown = units.slice(0, 3);
  const step = (box.w - 18) / 3;
  const inside = a.unitIds.filter((u) => mark.draft.has(`unit:${u}`)).length;
  const differ = a.unitIds.filter((u) => mark.diff.has(`unit:${u}`)).length;
  const set = a.unitIds.reduce((n, u) => n + (mark.set.get(`unit:${u}`)?.length ?? 0), 0);
  return (
    <g className={cx('of-area', dim && 'of-dim', violet && 'of-violet')} data-pick={node.ref} data-enter={a.id} data-testid="sheet-area" data-area={a.id}>
      <rect className="of-area-back" x={box.x + 5} y={box.y - 5} width={box.w} height={box.h} rx={8} />
      <rect className="of-area-face" x={box.x} y={box.y} width={box.w} height={box.h} rx={8} />
      <text className="of-area-title" x={box.x + 13} y={box.y + 11 + 12 * s} fontSize={Math.min(14 * s, (box.w - 24) / (a.label.length * 0.54))}>
        {a.label}
      </text>
      <text className="of-area-sub" x={box.x + 13} y={box.y + 12 + 26 * s} fontSize={badge && differ ? Math.min(11 * s, (box.w - 24) / ((badge.text.length + 14) * 0.54)) : 11 * s}>
        {badge ? <tspan className="of-strong">{`${badge.mark ? `${badge.mark} ` : ''}${badge.text}`}</tspan> : differ ? null : plural(units.length, 'unit')}
        {differ > 0 && <tspan className="of-differ">{`${badge ? ', ' : ''}${differ} ${differ === 1 ? 'differs' : 'differ'}`}</tspan>}
      </text>
      {badge?.share !== undefined && <rect className="of-badge-track" x={box.x + 13} y={box.y + 12 + 32 * s} width={box.w - 26} height={3.5 * s} rx={1.7 * s} />}
      {badge?.share !== undefined && <rect className="of-badge-bar" x={box.x + 13} y={box.y + 12 + 32 * s} width={Math.max(1.5 * s, (box.w - 26) * badge.share)} height={3.5 * s} rx={1.7 * s} />}
      <g transform={`translate(${box.x + 12} ${box.y + box.h - 88})`} className="of-area-marks">
        {shown.map((u, i) => (
          <g key={u.id} transform={`translate(${i * step} 0)`}>
            <Fitted symbol={u.symbol} w={step - 8} h={76} />
          </g>
        ))}
      </g>
      {inside > 0 && <rect className="of-proposed" x={box.x - 5} y={box.y - 5} width={box.w + 10} height={box.h + 10} rx={11} strokeWidth={2 * s} strokeDasharray={`${3 * s} ${4 * s}`} />}
      {set > 0 && <rect className="of-set" x={box.x - 5} y={box.y - 5} width={box.w + 10} height={box.h + 10} rx={11} strokeWidth={2 * s} />}
      {set > 0 && <SetChip x={box.x + box.w / 2} y={box.y + box.h - 24 * s} s={s} texts={[set === 1 ? '1 input differs' : `${set} inputs differ`]} />}
    </g>
  );
});

function Fitted({ symbol, w, h }: { symbol: Parameters<typeof Equipment>[0]['symbol']; w: number; h: number }) {
  const e = EQUIPMENT[symbol];
  const k = Math.min(w / e.w, h / e.h);
  return (
    <g transform={`translate(${(w - e.w * k) / 2} ${h - e.h * k}) scale(${k})`}>
      <Equipment symbol={symbol} detail="plain" />
    </g>
  );
}

const EndNode = memo(function EndNode({ node, s, dim, far, reading, diff }: { node: PlanNode; s: number; dim: boolean; far: boolean; reading: string | null; diff?: Badge }) {
  const { box } = node;
  const incoming = node.side === 'in';
  const one = node.streams?.length === 1;
  if (node.kind === 'link') {
    // An off-sheet link: a pennant that points the way the material goes, with the area at its other end. It grows with its words, away from its pipe.
    const h = Math.max(LINK_H, 18 * s);
    const room = box.w + 24 * s;
    const name = cut(node.label, Math.floor((room - 24 * s) / (12 * s * 0.6)));
    const w = Math.min(room, Math.max(66 * s, name.length * 12 * s * 0.6 + 26 * s));
    const x = incoming ? box.x + box.w - w : box.x;
    const y = box.y + (LINK_H - h) / 2;
    return (
      <g className={cx('of-link', dim && 'of-dim')} data-pick={node.ref} data-to={node.toArea} data-testid="sheet-link">
        <path d={`M${x} ${y}H${x + w - h * 0.42}L${x + w} ${y + h / 2}L${x + w - h * 0.42} ${y + h}H${x}Z`} />
        <text x={x + 8 * s} y={y + h / 2 + 4.2 * s} fontSize={12 * s}>
          {name}
        </text>
        <text className="of-link-area" x={x + 1} y={y + h + 12.5 * s} fontSize={12 * s}>
          {`${incoming ? 'from ' : 'to '}${node.toArea === 'site' ? 'Site and shared' : `Area ${node.toArea}`}`}
        </text>
      </g>
    );
  }
  const unresolved = node.streams?.some((x) => x.unresolved);
  const x = incoming ? box.x + box.w - 12 : box.x + 14;
  return (
    <g className={cx('of-end', dim && 'of-dim', unresolved && 'of-unresolved')} data-pick={one ? node.ref : `ends:${node.id}`} data-testid="sheet-end">
      <rect x={box.x} y={box.y - 4} width={box.w} height={box.h + 8} fill="transparent" />
      {unresolved ? (
        <text x={incoming ? box.x + box.w - 4 : box.x + 4} y={box.y + 16} fontSize={14 * s} textAnchor={incoming ? 'end' : 'start'}>
          ?
        </text>
      ) : (
        <circle cx={incoming ? box.x + box.w : box.x} cy={box.y + 11} r={3.4 * Math.sqrt(s)} />
      )}
      {!far && (
        <text x={x} y={box.y + 11 + 4 * s} fontSize={12 * s} textAnchor={incoming ? 'end' : 'start'}>
          {node.lines?.map((l, i) => (
            <tspan key={i} x={x} dy={i ? 13 * s : 0}>
              {l}
            </tspan>
          ))}
          {(diff || reading) && (
            <tspan className={diff ? 'of-differ' : 'of-end-reading'} x={x} dy={13.5 * s}>
              {diff ? `${diff.mark} ${diff.text}` : reading}
            </tspan>
          )}
        </text>
      )}
    </g>
  );
});

/** Corner brackets round a selection, clear of the equipment. */
function Brackets({ box, s, violet }: { box: Box; s: number; violet: boolean }) {
  const p = 10;
  const l = 15 * s;
  const [x0, y0, x1, y1] = [box.x - p, box.y - p, box.x + box.w + p, box.y + box.h + 4];
  return (
    <g className={cx('of-brackets', violet && 'of-violet')} pointerEvents="none">
      <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} />
      <path
        d={`M${x0} ${y0 + l}V${y0}H${x0 + l}M${x1 - l} ${y0}H${x1}V${y0 + l}M${x1} ${y1 - l}V${y1}H${x1 - l}M${x0 + l} ${y1}H${x0}V${y1 - l}`}
        strokeWidth={3 * s}
      />
    </g>
  );
}

interface Callout {
  box: Box;
  rows: { n: number; text: string }[];
  /** Numbers alone, in a line: the values stand in the panel. */
  bare: boolean;
  /** From what it speaks of to the box, when the box stands apart from it. */
  leader: [Pt, Pt] | null;
}

const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

const labelBox = (l: Label, s: number): Box => ({ x: l.x - (l.anchor === 'middle' ? l.text.length * 3.5 * s : 0), y: l.y - 11 * s, w: l.text.length * 7 * s, h: 14 * s });

/** A trace's numbered inputs beside what they belong to. Each takes, of the places round its pipe or unit, the one that covers least and stands nearest. */
function placeCallouts(plan: Plan, trace: ValueTrace, areas: Map<string, string>, units: Units, s: number, said: Map<string, Label>): Callout[] {
  const groups = new Map<string, { node: PlanNode | undefined; pipe: PlanPipe | undefined; own: boolean; rows: Callout['rows'] }>();
  for (const c of trace.contributors) {
    if (c.n === null || !c.target) continue;
    const node = nodeFor(plan, c.target, areas);
    const pipe = node ? undefined : pipeFor(plan, c.target);
    const key = node?.id ?? pipe?.id;
    if (!key) continue;
    const g = groups.get(key) ?? { node, pipe, own: true, rows: [] };
    g.own = g.own && c.target === trace.target;
    g.rows.push({ n: c.n, text: words(showValue(c, units)) });
    groups.set(key, g);
  }
  const taken: { box: Box; w: number }[] = plan.nodes.map((n) => ({
    box: n.kind === 'unit' ? { x: Math.min(n.body.x, n.body.x + n.body.w / 2 - (n.label.length * 3.7 + 7) * s), y: n.body.y, w: Math.max(n.body.w, (n.label.length * 7.3 + 14) * s), h: n.body.h + 7 + 19 * s } : n.box,
    w: n.kind === 'unit' ? 6 : 4,
  }));
  const own = plan.nodes.find((x) => x.ref === trace.target);
  if (own) {
    const n = own;
    taken.push({ box: { x: n.body.x + n.body.w / 2 - 45 * s, y: n.body.y - 30 * s, w: 90 * s, h: 30 * s }, w: 8 });
  }
  for (const l of said.values()) taken.push({ box: labelBox(l, s), w: 2 });
  for (const p of plan.pipes) p.points.slice(1).forEach((q, i) => {
    const a = p.points[i];
    taken.push({ box: { x: Math.min(a.x, q.x) - 3, y: Math.min(a.y, q.y) - 3, w: Math.abs(a.x - q.x) + 6, h: Math.abs(a.y - q.y) + 6 }, w: 2.5 });
  });
  const out: Callout[] = [];
  // What has the least choice goes first: a unit's callout, then the shorter pipes'.
  const order = [...groups.values()].sort((a, b) => Number(!!b.node) - Number(!!a.node) || (a.pipe && b.pipe ? longestRun(a.pipe.points).length - longestRun(b.pipe.points).length : 0));
  for (const g of order) {
    // The parts of the traced unit's own arithmetic are read in the panel.
    const bare = g.rows.length > (g.own ? 2 : 4);
    const w = bare ? (g.rows.length * 21 + 7) * s : Math.max(...g.rows.map((r) => r.text.length)) * 7.1 * s + 36 * s;
    const h = bare ? 26 * s : (g.rows.length * 23 + 5) * s;
    const spots: { at: Pt; box: Box; far: number }[] = [];
    const put = (at: Pt, x: number, y: number, far: number) => spots.push({ at, box: { x, y, w, h }, far });
    if (g.node) {
      const b = g.node.kind === 'unit' ? g.node.body : g.node.box;
      const foot = g.node.kind === 'unit' ? 9 + 19 * s : 0;
      const mid = b.x + b.w / 2;
      for (const d of [8, 40, 80]) {
        const gap = d * s;
        for (const dx of [0, -0.7, 0.7]) {
          put({ x: mid, y: b.y }, mid - w / 2 + dx * w, b.y - gap - h, d);
          put({ x: mid, y: b.y + b.h }, mid - w / 2 + dx * w, b.y + b.h + foot + gap, d + 6);
        }
        for (const dy of [0, -0.6, 0.6]) {
          put({ x: b.x, y: b.y + b.h / 2 }, b.x - gap - w, b.y + b.h / 2 - h / 2 + dy * b.h, d + 4);
          put({ x: b.x + b.w, y: b.y + b.h / 2 }, b.x + b.w + gap, b.y + b.h / 2 - h / 2 + dy * b.h, d + 4);
        }
      }
    } else if (g.pipe) {
      const pts = g.pipe.points;
      for (let i = 1; i < pts.length; i++) {
        const [a, b] = [pts[i - 1], pts[i]];
        const level = Math.abs(a.y - b.y) < 0.5;
        const len = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
        if (len < 24) continue;
        for (const f of [0.5, 0.25, 0.75])
          for (const d of [7, 30, 60, 95]) {
            const at = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
            const gap = d * s;
            const extra = d + (len < 80 ? 10 : 0);
            if (level) for (const dx of [0, -0.6, 0.6]) {
              put(at, at.x - w / 2 + dx * w, at.y - gap - h, extra + Math.abs(dx) * 14);
              put(at, at.x - w / 2 + dx * w, at.y + gap, extra + 3 + Math.abs(dx) * 14);
            }
            else {
              put(at, at.x + gap, at.y - h / 2, extra);
              put(at, at.x - gap - w, at.y - h / 2, extra + 3);
            }
          }
      }
    }
    const cost = (c: (typeof spots)[number]) => c.far / 90 + taken.reduce((n, t) => n + overlap(c.box, t.box) * t.w, 0) / (w * h);
    let best = spots[0];
    let least = Infinity;
    for (const c of spots) {
      const v = cost(c);
      if (v < least) [best, least] = [c, v];
    }
    if (!best) continue;
    const b = best.box;
    const inside = (p: Pt, r: Box): Pt => ({ x: Math.min(r.x + r.w, Math.max(r.x, p.x)), y: Math.min(r.y + r.h, Math.max(r.y, p.y)) });
    // A leader leaves a unit at the edge of its drawing, clear of its tag and its reading.
    const from = g.node ? inside({ x: b.x + b.w / 2, y: b.y + b.h / 2 }, g.node.body) : best.at;
    const near = inside(from, b);
    taken.push({ box: { x: b.x - 4 * s, y: b.y - 4 * s, w: b.w + 8 * s, h: b.h + 8 * s }, w: 14 });
    out.push({ box: b, rows: g.rows, bare, leader: Math.hypot(near.x - from.x, near.y - from.y) > (g.node ? 34 : 5) * s ? [from, near] : null });
  }
  return out;
}

export interface CanvasHandle {
  fit: () => void;
  zoom: (by: number) => void;
  to: (k: number) => void;
}

export function Canvas({
  plan,
  sheet,
  report,
  areas,
  free,
  marks,
  handle,
  onScale,
}: {
  plan: Plan;
  sheet: FlowsheetSheet;
  report: RunReport | null;
  areas: Map<string, string>;
  free: Insets;
  marks: Marks;
  handle: (h: CanvasHandle) => void;
  onScale: (k: number) => void;
}) {
  const st = useSheet();
  const reduced = useStore((x) => x.ui.reducedMotion);
  const wrap = useRef<HTMLDivElement>(null);
  const world = useRef<SVGGElement>(null);
  const paper = useRef<SVGPatternElement>(null);
  const cam = useRef<Camera>({ x: 0, y: 0, k: 1 });
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [steps, setS] = useState(1);
  const s = Math.min(steps, plan.words);
  const [detail, setDetail] = useState<'full' | 'plain' | 'mark'>('full');
  const [resting, setResting] = useState<Camera>(cam.current);
  const [tip, setTip] = useState<{ x: number; y: number; ref: string } | null>(null);
  const [band, setBand] = useState<Box | null>(null);
  const [loose, setLoose] = useState<Pt | null>(null);
  const [space, setSpace] = useState(false);
  const raf = useRef(0);
  const settle = useRef<number>();
  const sizeRef = useRef(size);
  sizeRef.current = size;
  const freeRef = useRef(free);
  freeRef.current = free;

  const wholeRef = useRef<(c: Camera) => boolean>(() => false);

  // ── the camera ─────────────────────────────────────────────────────
  const apply = useCallback(
    (c: Camera) => {
      cam.current = c;
      world.current?.setAttribute('transform', `translate(${c.x} ${c.y}) scale(${c.k})`);
      const step = 24 * c.k * (c.k < 0.35 ? 4 : c.k < 0.7 ? 2 : 1);
      paper.current?.setAttribute('patternTransform', `translate(${c.x % step} ${c.y % step})`);
      paper.current?.setAttribute('width', String(step));
      paper.current?.setAttribute('height', String(step));
      setS(textScale(c.k));
      setDetail(c.k > 0.5 ? 'full' : c.k > 0.2 ? 'plain' : 'mark');
      window.clearTimeout(settle.current);
      settle.current = window.setTimeout(() => {
        useSheet.getState().setCam({ ...cam.current, whole: wholeRef.current(cam.current) });
        setResting(cam.current);
        onScale(cam.current.k);
      }, 90);
    },
    [onScale],
  );
  const glide = useCallback(
    (to: Camera) => {
      cancelAnimationFrame(raf.current);
      const from = cam.current;
      if (reduced || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        apply(to);
        return;
      }
      const t0 = performance.now();
      const tick = (t: number) => {
        const f = Math.min(1, (t - t0) / 300);
        const e = 1 - Math.pow(1 - f, 3);
        // The scale moves by ratio, so a long zoom keeps an even pace.
        const k = from.k * Math.pow(to.k / from.k, e);
        const w = to.k === from.k ? e : (k - from.k) / (to.k - from.k);
        apply({ k, x: from.x + (to.x - from.x) * w, y: from.y + (to.y - from.y) * w });
        if (f < 1) raf.current = requestAnimationFrame(tick);
      };
      raf.current = requestAnimationFrame(tick);
    },
    [apply, reduced],
  );
  const whole = useCallback((): Box => ({ x: 0, y: -30, w: plan.w, h: plan.h + 50 }), [plan]);
  /** The camera that last showed the drawing whole. While it still stands, the drawing stays whole as panels open and close; a camera a person has moved is left alone. */
  const roomRef = useRef(size);
  const fitted = useRef<Camera | null>(null);
  const isWhole = useCallback((c: Camera) => {
    const f = fitted.current;
    return !!f && Math.abs(f.k - c.k) <= 1e-4 * f.k && Math.abs(f.x - c.x) <= 1 && Math.abs(f.y - c.y) <= 1;
  }, []);
  wholeRef.current = isWhole;
  const fitCam = useCallback((): Camera => {
    // The legend stands over the drawing's corner. Open, it counts at the height of the tallest lens, so a lens moves nothing.
    const r = wrap.current?.parentElement?.querySelector('[data-testid=sheet-legend]')?.getBoundingClientRect();
    const w = wrap.current?.getBoundingClientRect();
    const h = r ? Math.max(r.height, r.height > 60 ? LEGEND_TALL : 0) : 0;
    const over = r && w ? { x: r.left - w.left, y: r.bottom - w.top - h, w: r.width, h } : null;
    return fitClear(plan, whole(), sizeRef.current, freeRef.current, over);
  }, [plan, whole]);
  const fitNow = useCallback(() => (fitted.current = fitCam()), [fitCam]);
  const zoomAt = useCallback(
    (p: Pt, by: number, smooth = false) => {
      const c = cam.current;
      const k = clampK(c.k * by);
      const next = { k, x: p.x - ((p.x - c.x) / c.k) * k, y: p.y - ((p.y - c.y) / c.k) * k };
      if (smooth) glide(next);
      else {
        cancelAnimationFrame(raf.current);
        apply(next);
      }
    },
    [apply, glide],
  );
  /** Keyboard and button zoom favour the selection, then the middle of the free canvas. */
  const zoomPoint = useCallback((): Pt => {
    const f = freeRef.current;
    const z = sizeRef.current;
    const mid = { x: f.left + (z.w - f.left - f.right) / 2, y: f.top + (z.h - f.top - f.bottom) / 2 };
    const sel = useSheet.getState().sel;
    const b = sel ? boundsOf(plan, [sel], areas) : null;
    if (!b) return mid;
    const c = cam.current;
    const p = { x: (b.x + b.w / 2) * c.k + c.x, y: (b.y + b.h / 2) * c.k + c.y };
    return p.x > 0 && p.y > 0 && p.x < z.w && p.y < z.h ? p : mid;
  }, [plan, areas]);

  useEffect(() => {
    handle({
      fit: () => {
        useSheet.getState().remember();
        glide(fitNow());
      },
      zoom: (by) => zoomAt(zoomPoint(), by, true),
      to: (k) => zoomAt(zoomPoint(), k / cam.current.k, true),
    });
  }, [handle, glide, fitNow, zoomAt, zoomPoint]);

  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    read();
    const o = new ResizeObserver(read);
    o.observe(el);
    return () => o.disconnect();
  }, []);

  // A new scope or record takes its own kept camera, or shows itself whole; a request then frames what it names.
  const drawn = useRef<{ key: string; ask: number }>({ key: '', ask: -1 });
  const ready = size.w > 0;
  const key = `${sheet.recordId}/${plan.key}`;
  useLayoutEffect(() => {
    if (!ready) return;
    const was = drawn.current;
    const asked = st.ask;
    const plantSame = was.key.split('/')[1] === plan.key;
    const fresh = was.key !== key;
    drawn.current = { key, ask: asked.n };
    if (fresh) {
      const kept = useSheet.getState().cams[plan.key];
      cancelAnimationFrame(raf.current);
      const f = fitNow();
      apply(!kept || kept.whole ? f : kept);
      if (plantSame && was.ask === asked.n) return;
    }
    if (was.ask === asked.n || (was.ask === -1 && asked.frame !== 'focus')) return;
    if (asked.frame === 'fit') {
      glide(fitNow());
      return;
    }
    const b = boundsOf(plan, asked.refs, areas);
    if (!b) return;
    const c = cam.current;
    if (asked.frame === 'focus') {
      // The thing with its surroundings: about two units' width of context on each side.
      const around = { x: b.x - 260, y: b.y - 170, w: b.w + 520, h: b.h + 340 };
      const to = fitTo(around, size, free, 10, 1.15);
      if (fresh) apply(to);
      else glide(to);
      return;
    }
    // Reveal: the least move that uncovers it, and none when it is already in sight.
    const [x0, y0, x1, y1] = [b.x * c.k + c.x, b.y * c.k + c.y, (b.x + b.w) * c.k + c.x, (b.y + b.h) * c.k + c.y];
    const pad = 24;
    const L = free.left + pad;
    const R = size.w - free.right - pad;
    const T = free.top + pad;
    const B = size.h - free.bottom - pad;
    const slide = (lo: number, hi: number, min: number, max: number) => (hi - lo > max - min ? (lo > max || hi < min ? (min + max) / 2 - (lo + hi) / 2 : 0) : lo < min ? min - lo : hi > max ? max - hi : 0);
    const dx = slide(x0, x1, L, R);
    const dy = slide(y0, y1, T, B);
    if (dx || dy) glide({ ...c, x: c.x + dx, y: c.y + dy });
    // Size and insets are read as they stand when a request comes; a panel that opens moves nothing by itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, key, st.ask.n]);
  useEffect(() => {
    const c = cam.current;
    const grew = roomRef.current;
    roomRef.current = size;
    if (!ready || !isWhole(c)) return;
    const to = fitCam();
    // A drawer laid over the canvas moves nothing; the drawing grows back when one leaves, and follows the window.
    if (to.k < c.k && grew.w === size.w && grew.h === size.h) return;
    fitted.current = to;
    if (Math.abs(to.k - c.k) > 1e-4 * c.k || Math.abs(to.x - c.x) > 0.5 || Math.abs(to.y - c.y) > 0.5) glide(to);
  }, [ready, size, free, isWhole, fitCam, glide]);

  // The kept camera changed under the canvas: a step back.
  const keptCam = st.cams[plan.key];
  useEffect(() => {
    if (!keptCam || !ready) return;
    const c = cam.current;
    if (Math.abs(keptCam.x - c.x) + Math.abs(keptCam.y - c.y) + Math.abs(keptCam.k - c.k) * 100 > 0.5) glide(keptCam);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keptCam]);

  // A panel that opens over the selection makes way for it.
  const covers = `${free.left}/${free.bottom}/${size.w}`;
  const covered = useRef(covers);
  useEffect(() => {
    if (covered.current === covers) return;
    covered.current = covers;
    const sel = useSheet.getState().sel;
    if (sel && ready) useSheet.setState((x) => ({ ask: { n: x.ask.n + 1, frame: 'reveal', refs: [sel] } }));
  }, [covers, ready]);

  // ── what is lit ────────────────────────────────────────────────────
  const view = useMemo(() => lensView(sheet, st.lens, st.basis, st.units, report), [sheet, st.lens, st.basis, st.units, report]);
  const lit = useMemo(() => {
    const units = new Set<string>();
    const streams = new Set<string>();
    let on = false;
    const r = st.probing?.result;
    if (r) {
      on = true;
      for (const p of r.paths.slice(marks.pathShown, marks.pathShown + 1)) {
        p.unitIds.forEach((u) => units.add(`unit:${u}`));
        p.streamKeys.forEach((k) => streams.add(k));
      }
      for (const b of r.branches) b.streamKeys.forEach((k) => streams.add(k));
      for (const ref of [r.split, r.join, r.a.target, r.b.target]) if (ref) units.add(ref);
    } else if (st.walk) {
      on = true;
      st.walk.unitIds.forEach((u) => units.add(`unit:${u}`));
      st.walk.streamKeys.forEach((k) => streams.add(k));
    } else if (st.region.length) {
      on = true;
      st.region.forEach((u) => units.add(u));
      for (const x of sheet.streams) if (st.region.includes(`unit:${x.from}`) || st.region.includes(`unit:${x.to}`)) streams.add(x.key);
    }
    return { on, units, streams };
  }, [st.probing, st.walk, st.region, sheet, marks.pathShown]);

  const selUnit = st.sel?.startsWith('unit:') ? st.sel.slice(5) : null;
  const near = useMemo(() => new Set(selUnit ? sheet.streams.filter((x) => x.from === selUnit || x.to === selUnit).map((x) => x.key) : []), [sheet, selUnit]);
  const violetRefs = useMemo(() => {
    const out = new Set<string>();
    for (const c of st.trace?.contributors ?? []) if (c.n !== null && c.target) out.add(c.target);
    return out;
  }, [st.trace]);
  const pointedPipes = useMemo(() => new Set(st.pointed.map((r) => pipeFor(plan, r)?.id).filter(Boolean)), [st.pointed, plan]);

  const far = s > FAR && plan.frames.length > 0;
  const isSelected = (p: PlanPipe) => st.sel === p.id || (!!st.sel?.startsWith('stream:') && p.streams.some((x) => `stream:${x.key}` === st.sel));
  const labels = useMemo(() => {
    const first = new Set(plan.pipes.filter((p) => (st.sel === p.id || p.streams.some((x) => `stream:${x.key}` === st.sel || near.has(x.key)))).map((p) => p.id));
    return placeLabels(plan, view, s, far, first);
  }, [plan, view, s, far, st.sel, near]);
  const ports = useMemo(() => {
    const out = new Map<string, Ports>(plan.nodes.filter((n) => n.kind === 'unit').map((n) => [n.id, { left: [], right: [] }]));
    const tops = new Map(plan.nodes.map((n) => [n.id, n.body.y]));
    for (const p of plan.pipes) {
      out.get(p.from)?.right.push(p.points[0].y - tops.get(p.from)!);
      out.get(p.to)?.left.push(p.points[p.points.length - 1].y - tops.get(p.to)!);
    }
    return out;
  }, [plan]);

  const pipeOrder = useMemo(() => [...plan.pipes].sort((a, b) => Number(a.main) - Number(b.main)), [plan]);
  const nodeLit = (n: PlanNode) => {
    if (!lit.on) return true;
    if (n.kind === 'unit') return lit.units.has(n.ref);
    if (n.kind === 'area') return lit.units.has(n.ref) || n.area!.unitIds.some((u) => lit.units.has(`unit:${u}`));
    return !!n.streams?.some((x) => lit.streams.has(x.key));
  };

  // ── hands ──────────────────────────────────────────────────────────
  const pointers = useRef(new Map<number, Pt>());
  const drag = useRef<{ from: Pt; cam: Camera; pick: string | null; enter: string | null; to: string | null; mode: 'maybe' | 'pan' | 'probe' | 'region'; moved: boolean } | null>(null);
  /** The last two presses. The first of a double press may open the panel and refit the drawing, so what it pressed on is what the pair names. */
  const presses = useRef<{ el: Element | null; p: Pt; t: number }[]>([]);
  const at = (e: { clientX: number; clientY: number }): Pt => {
    const r = wrap.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const inWorld = (p: Pt): Pt => ({ x: (p.x - cam.current.x) / cam.current.k, y: (p.y - cam.current.y) / cam.current.k });
  const under = (e: { target: EventTarget | null }) => (e.target as Element | null)?.closest?.('[data-pick]') as HTMLElement | SVGElement | null;
  const pickAt = (e: { clientX: number; clientY: number }) => document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-pick]')?.getAttribute('data-pick') ?? null;
  /** A probe asks about units and streams; a bundle or a closed area has first to be opened. */
  const probable = (ref: string | null): ref is string => !!ref && (ref.startsWith('unit:') || ref.startsWith('stream:'));

  const down = (e: RPointerEvent) => {
    if (e.button === 2) return;
    wrap.current?.focus({ preventScroll: true });
    wrap.current?.setAttribute('data-by', 'pointer');
    const p = at(e);
    pointers.current.set(e.pointerId, p);
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    cancelAnimationFrame(raf.current);
    setTip(null);
    const el = under(e);
    presses.current = [...presses.current.slice(-1), { el, p, t: performance.now() }];
    const pick = el?.getAttribute('data-pick') ?? null;
    const tool = st.tool;
    const mode = e.button === 1 || space || tool === 'pan' ? 'pan' : tool === 'region' || (e.shiftKey && !pick) ? 'region' : tool === 'probe' && probable(pick) ? 'probe' : 'maybe';
    drag.current = { from: p, cam: cam.current, pick, enter: el?.getAttribute('data-enter') ?? null, to: el?.getAttribute('data-to') ?? null, mode, moved: false };
    if (mode === 'probe' && !st.probing) st.probeFrom(pick!);
  };
  const move = (e: RPointerEvent) => {
    const p = at(e);
    const d = drag.current;
    if (pointers.current.size === 2 && pointers.current.has(e.pointerId)) {
      const [i, j] = [...pointers.current.keys()];
      const was = [pointers.current.get(i)!, pointers.current.get(j)!];
      pointers.current.set(e.pointerId, p);
      const now = [pointers.current.get(i)!, pointers.current.get(j)!];
      const mid = (q: Pt[]) => ({ x: (q[0].x + q[1].x) / 2, y: (q[0].y + q[1].y) / 2 });
      const dist = (q: Pt[]) => Math.hypot(q[0].x - q[1].x, q[0].y - q[1].y) || 1;
      const [a, b] = [mid(was), mid(now)];
      const k = clampK(cam.current.k * (dist(now) / dist(was)));
      const w = inWorld(a);
      apply({ k, x: b.x - w.x * k, y: b.y - w.y * k });
      if (d) d.moved = true;
      return;
    }
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, p);
    if (!d) {
      if (st.tool === 'probe' && st.probing && !st.probing.b) setLoose(inWorld(p));
      if (e.pointerType === 'touch') return;
      const pick = pickAt(e);
      if (pick !== st.hover) st.set({ hover: pick });
      setTip(pick ? { ...p, ref: pick } : null);
      return;
    }
    if (!d.moved && Math.hypot(p.x - d.from.x, p.y - d.from.y) < 4) return;
    if (!d.moved) {
      d.moved = true;
      if (d.mode === 'maybe') d.mode = 'pan';
      if (d.mode === 'pan') useSheet.getState().remember();
    }
    if (d.mode === 'pan') apply({ ...d.cam, x: d.cam.x + p.x - d.from.x, y: d.cam.y + p.y - d.from.y });
    else if (d.mode === 'probe') setLoose(inWorld(p));
    else if (d.mode === 'region') {
      const [a, b] = [inWorld(d.from), inWorld(p)];
      setBand({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });
    }
  };
  const up = (e: RPointerEvent) => {
    const d = drag.current;
    pointers.current.delete(e.pointerId);
    if (pointers.current.size) {
      if (d) d.moved = true;
      return;
    }
    drag.current = null;
    if (!d) return;
    if (d.mode === 'region') {
      const b = band;
      setBand(null);
      if (d.moved && b) {
        const hit = plan.nodes.filter((n) => (n.kind === 'unit' || n.kind === 'area') && n.body.x < b.x + b.w && n.body.x + n.body.w > b.x && n.body.y < b.y + b.h && n.body.y + n.body.h > b.y);
        const refs = hit.flatMap((n) => (n.kind === 'unit' ? [n.ref] : n.area!.unitIds.map((u) => `unit:${u}`)));
        st.set({ region: refs, sel: null, value: null, trace: null, walk: null, tool: 'pick', side: 'inspector', sideOpen: true });
      }
      return;
    }
    if (d.mode === 'probe') {
      setLoose(null);
      const live = useSheet.getState();
      const target = d.moved ? pickAt(e) : d.pick;
      if (probable(target) && live.probing && target !== live.probing.a) void live.probeTo(target!);
      return;
    }
    if (d.moved) return;
    if (d.mode === 'pan' && st.tool === 'pan') return;
    if (st.tool === 'probe') return;
    st.select(d.pick);
  };
  const cancel = (e: RPointerEvent) => {
    pointers.current.delete(e.pointerId);
    drag.current = null;
    setBand(null);
    setLoose(null);
  };
  const twice = (e: React.MouseEvent) => {
    const [one, two] = presses.current;
    const pair = two && two.t - one.t < 700 && Math.hypot(two.p.x - one.p.x, two.p.y - one.p.y) < 8;
    const el = pair ? one.el : document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-pick]');
    const enter = el?.getAttribute('data-enter');
    const to = el?.getAttribute('data-to');
    const pick = el?.getAttribute('data-pick');
    if (enter) st.goScope({ area: enter, grouped: st.scope.grouped }, { sel: null });
    else if (to && pick) crossTo(pick, to);
    else if (pick?.startsWith('unit:')) st.goTo(pick, { focus: true });
  };
  /** Through an off-sheet link to the same stream on the other side. */
  const crossTo = (ref: string, area: string) => {
    st.goScope({ area, grouped: st.scope.grouped }, { sel: ref });
    useSheet.setState((x) => ({ ask: { n: x.ask.n + 1, frame: 'reveal', refs: [ref] } }));
  };

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    let last = 0;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const now = performance.now();
      if (now - last > 500) useSheet.getState().remember();
      last = now;
      setTip(null);
      cancelAnimationFrame(raf.current);
      const unit = e.deltaMode === 1 ? 16 : 1;
      if (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        apply({ ...cam.current, x: cam.current.x - e.deltaX * unit });
        return;
      }
      zoomAt(at(e), Math.exp(-Math.max(-120, Math.min(120, e.deltaY * unit)) * (e.ctrlKey ? 0.01 : 0.0022)));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [apply, zoomAt]);

  useEffect(() => {
    const typing = (e: KeyboardEvent) => /^(INPUT|TEXTAREA|SELECT|BUTTON|A|SUMMARY)$/.test((e.target as HTMLElement)?.tagName ?? '') || (e.target as HTMLElement)?.isContentEditable;
    const dn = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !typing(e)) {
        e.preventDefault();
        setSpace(true);
      }
    };
    const off = (e: KeyboardEvent) => e.code === 'Space' && setSpace(false);
    const blur = () => setSpace(false);
    window.addEventListener('keydown', dn);
    window.addEventListener('keyup', off);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', dn);
      window.removeEventListener('keyup', off);
      window.removeEventListener('blur', blur);
    };
  }, []);

  /** Arrow keys go to the nearest object that way; with Shift they move the paper. */
  const keys = (e: React.KeyboardEvent) => {
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (e.key === 'Enter') {
      const el = st.hover && !st.sel ? st.hover : st.sel;
      const aim = probable(st.hover) ? st.hover : probable(st.sel) ? st.sel : null;
      if (st.tool === 'probe' && aim && (!st.probing || (!st.probing.b && aim !== st.probing.a))) {
        e.preventDefault();
        if (st.probing) void st.probeTo(aim);
        else st.probeFrom(aim);
      } else if (el?.startsWith('area:')) {
        e.preventDefault();
        st.goScope({ area: el.slice(5), grouped: st.scope.grouped }, { sel: null });
      } else if (el) st.set({ sideOpen: true });
      return;
    }
    if (!dir || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    if (e.shiftKey) {
      apply({ ...cam.current, x: cam.current.x - dir[0] * 80, y: cam.current.y - dir[1] * 80 });
      return;
    }
    const probing = st.tool === 'probe' && st.probing && !st.probing.b;
    const here = probing ? (st.hover ?? st.probing!.a) : st.sel;
    const list = plan.nodes.filter((n) => n.kind === 'unit' || n.kind === 'area');
    const b = here ? boundsOf(plan, [here], areas) : null;
    const from = b ? { x: b.x + b.w / 2, y: b.y + b.h / 2 } : null;
    let best: PlanNode | null = null;
    let score = Infinity;
    for (const n of list) {
      if (n.ref === here) continue;
      if (!from) {
        const sc = n.box.x + n.box.y * 0.5;
        if (sc < score) [best, score] = [n, sc];
        continue;
      }
      const v = { x: n.body.x + n.body.w / 2 - from.x, y: n.body.y + n.body.h / 2 - from.y };
      const along = v.x * dir[0] + v.y * dir[1];
      const across = Math.abs(v.x * dir[1]) + Math.abs(v.y * dir[0]);
      if (along < 12) continue;
      const sc = along + across * 2.2;
      if (sc < score) [best, score] = [n, sc];
    }
    if (!best) return;
    if (probing) {
      st.set({ hover: best.ref });
      const b2 = best;
      setLoose({ x: b2.body.x + b2.body.w / 2, y: b2.body.y + b2.body.h / 2 });
      useSheet.setState((x) => ({ ask: { n: x.ask.n + 1, frame: 'reveal', refs: [b2.ref] } }));
    } else st.select(best.ref, { reveal: true });
  };

  // ── the overlays' places ───────────────────────────────────────────
  const callouts = useMemo(() => (st.trace ? placeCallouts(plan, st.trace, areas, st.units, s, labels) : []), [st.trace, plan, areas, st.units, s, labels]);
  /** A pipe's words half under a callout read as something else, so they give way to it. */
  const labelOf = (id: string) => {
    const l = labels.get(id);
    return l && !callouts.some((c) => overlap(c.box, labelBox(l, s)) > 0) ? l : undefined;
  };

  const question = useMemo(() => {
    const p = st.probing;
    if (!p) return null;
    const mid = (ref: string): Pt | null => {
      const n = nodeFor(plan, ref.split(':').slice(0, 2).join(':'), areas);
      if (n) return { x: n.body.x + n.body.w / 2, y: n.body.y + n.body.h / 2 };
      const pipe = pipeFor(plan, ref.split(':').slice(0, 2).join(':'));
      if (!pipe) return null;
      const run = longestRun(pipe.points);
      return { x: (run.a.x + run.b.x) / 2, y: (run.a.y + run.b.y) / 2 };
    };
    const a = mid(p.a);
    const b = p.b ? mid(p.b) : loose;
    return { a, b };
  }, [st.probing, loose, plan, areas]);

  // A probe that starts, ends or is answered leaves no loose end behind.
  const [probeA, probeB] = [st.probing?.a, st.probing?.b];
  useEffect(() => setLoose(null), [probeA, probeB]);

  const selected = st.sel ? (nodeFor(plan, st.sel, areas) ?? null) : null;
  const frameSel = st.sel?.startsWith('area:') ? plan.frames.find((f) => `area:${f.area.id}` === st.sel) : undefined;
  const violetSel = !!st.value || !!st.probing;
  /** What a person who moves by keyboard has come to, in words. */
  const heard = useMemo(() => {
    const say = (ref: string): string => {
      const p = parseRef(ref);
      const area = (id: string | null | undefined) => sheet.areas.find((a) => a.id === id)?.label;
      if (p?.kind === 'unit') {
        const u = sheet.units.find((x) => x.id === p.id);
        if (!u) return '';
        const b = view.unit(u);
        const [i, o] = [sheet.streams.filter((x) => x.to === u.id).length, sheet.streams.filter((x) => x.from === u.id).length];
        return `${[u.id, u.type, area(u.area)].filter(Boolean).join(', ')}. ${plural(i, 'stream')} in, ${o} out.${b ? ` ${view.title}: ${b.mark ?? ''} ${b.text}.` : ''}`;
      }
      if (p?.kind === 'area') {
        const a = sheet.areas.find((x) => x.id === p.id);
        const b = a && view.area(a);
        return a ? `${a.label}, ${plural(a.unitIds.length, 'unit')}.${b ? ` ${view.title}: ${b.text}.` : ''} Enter opens it.` : '';
      }
      const x = p?.kind === 'stream' && sheet.streams.find((y) => y.key === p.id);
      if (!x) return '';
      const v = view.pipe([x], { returns: false, main: false }).label;
      return `Stream ${streamName(x)}, from ${x.from ?? 'outside'} to ${x.to ?? 'outside'}.${v && view.lens !== 'process' ? ` ${view.title}: ${v}.` : ''}`;
    };
    if (st.tool === 'probe' && !st.probing) return `Choose the first of two things to relate. ${probable(st.sel) ? `${say(st.sel)} Enter chooses it.` : ''}`;
    if (st.probing && !st.probing.b) return `First: ${say(st.probing.a.split(':').slice(0, 2).join(':'))} ${probable(st.hover) && st.hover !== st.probing.a ? `Second: ${say(st.hover)} Enter chooses it.` : 'Choose the second.'}`;
    return st.sel ? say(st.sel) : '';
  }, [sheet, view, st.sel, st.hover, st.tool, st.probing]);
  const cursor = st.tool === 'pan' || space ? 'grab' : st.tool === 'probe' || st.tool === 'region' ? 'crosshair' : 'default';
  const off = resting.x < 0 || resting.y < 0 || plan.w * resting.k + resting.x > size.w - free.right || plan.h * resting.k + resting.y > size.h;

  return (
    <div
      ref={wrap}
      className="of-sheet absolute inset-0 overflow-hidden outline-none"
      tabIndex={0}
      role="application"
      aria-label={`${sheet.title}: the drawing. Arrow keys move between equipment, Enter opens an area, P asks how two things are related.`}
      data-testid="sheet-canvas"
      data-scope={plan.key}
      onKeyDown={(e) => {
        wrap.current?.removeAttribute('data-by');
        keys(e);
      }}
      onBlur={() => wrap.current?.removeAttribute('data-by')}
      style={{ cursor, touchAction: 'none' }}
    >
      <svg
        width="100%"
        height="100%"
        className="block select-none"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={cancel}
        onPointerLeave={() => {
          if (!drag.current) {
            setTip(null);
            if (st.hover && st.tool !== 'probe') st.set({ hover: null });
          }
        }}
        onDoubleClick={twice}
      >
        <defs>
          <pattern id="ofw-paper" patternUnits="userSpaceOnUse" width={24} height={24} ref={paper}>
            <circle cx={1.2} cy={1.2} r={1.1} className="of-dot" />
          </pattern>
          <EquipmentDefs />
        </defs>
        <rect width="100%" height="100%" fill="url(#ofw-paper)" />
        <g ref={world}>
          {plan.frames.map((f) => (
            <g key={f.area.id} className={cx('of-frame', lit.on && 'of-dim')} data-pick={`area:${f.area.id}`} data-enter={f.area.id}>
              <rect x={f.box.x} y={f.box.y} width={f.box.w} height={f.box.h} rx={12} />
            </g>
          ))}
          {pipeOrder.map((p) => (
            <Pipe
              key={p.id}
              pipe={p}
              view={view}
              label={labelOf(p.id)}
              s={s}
              far={far}
              outlined={p.streams.some((x) => marks.set.has(`stream:${x.key}`))}
              dim={lit.on && !p.streams.some((x) => lit.streams.has(x.key))}
              lit={pointedPipes.has(p.id) || p.streams.some((x) => near.has(x.key)) || st.hover === p.id || (!!st.hover?.startsWith('stream:') && p.streams.some((x) => `stream:${x.key}` === st.hover))}
              selected={isSelected(p) || pointedPipes.has(p.id)}
              violet={p.streams.some((x) => violetRefs.has(`stream:${x.key}`))}
              proposed={p.streams.some((x) => marks.draft.has(`stream:${x.key}`))}
            />
          ))}
          {plan.frames.map((f) => (
            <g key={f.area.id} className={cx('of-frame', lit.on && 'of-dim')} pointerEvents="none">
              <text x={f.box.x + 18} y={f.box.y + 14 + 13 * Math.min(s, 5)} fontSize={Math.min(16 * Math.min(s, 5), FRAME_PAD.top - 18)}>
                {f.area.label}
              </text>
            </g>
          ))}
          {frameSel && <Brackets box={frameSel.box} s={s} violet={violetSel} />}
          {selected && <Brackets box={selected.box} s={s} violet={violetSel} />}
          {st.region.length > 0 &&
            plan.nodes.filter((n) => n.kind === 'unit' && st.region.includes(n.ref)).map((n) => <Brackets key={n.id} box={n.box} s={s * 0.7} violet={false} />)}
          {plan.nodes.map((n) => {
            const dim = !nodeLit(n);
            if (n.kind === 'unit') return <UnitNode key={n.id} node={n} view={view} s={s} detail={detail} dim={dim} violet={violetRefs.has(n.ref) || (violetSel && st.sel === n.ref)} mark={marks} far={far} lead={st.trace && st.trace.target === n.ref ? words(showValue(st.trace, st.units)) : null} ports={ports.get(n.id)} named={st.sel === n.ref || st.hover === n.ref || (lit.on && !dim)} />;
            if (n.kind === 'area') return <AreaNode key={n.id} node={n} view={view} s={s} detail={detail} dim={dim} violet={n.area!.unitIds.some((u) => violetRefs.has(`unit:${u}`))} mark={marks} far={far} />;
            return <EndNode key={n.id} node={n} s={s} dim={dim} far={far} reading={n.kind === 'end' && view.lens !== 'process' ? view.pipe(n.streams!, { returns: false, main: false }).label : null} diff={n.kind === 'end' && n.streams!.length === 1 ? marks.diff.get(`stream:${n.streams![0].key}`) : undefined} />;
          })}
          {st.pointed.map((r) => {
            const n = nodeFor(plan, r, areas);
            return n ? <rect key={r} className="of-pointed" x={n.box.x - 8} y={n.box.y - 8} width={n.box.w + 16} height={n.box.h + 12} rx={8} strokeWidth={2 * s} /> : null;
          })}
          {question && (
            <g className="of-question" pointerEvents="none" data-testid="sheet-question">
              {question.a && question.b && (
                <path
                  d={`M${question.a.x} ${question.a.y}Q${(question.a.x + question.b.x) / 2} ${Math.min(question.a.y, question.b.y) - Math.abs(question.a.x - question.b.x) * 0.18 - 30} ${question.b.x} ${question.b.y}`}
                  strokeWidth={2.4 * s}
                  strokeDasharray={`${1.5 * s} ${7 * s}`}
                />
              )}
              {[question.a, question.b].map((p, i) => p && (
                <g key={i} transform={`translate(${p.x} ${p.y}) scale(${s})`}>
                  <circle r={11} />
                  <text y={4} textAnchor="middle" fontSize={12}>
                    {i === 0 ? 'A' : 'B'}
                  </text>
                </g>
              ))}
            </g>
          )}
          {callouts.map((c) => (
            <g key={c.rows[0].n} className="of-callout" pointerEvents="none" data-testid="sheet-callout">
              {c.leader && (
                <>
                  <path d={`M${c.leader[0].x} ${c.leader[0].y}L${c.leader[1].x} ${c.leader[1].y}`} strokeWidth={1.4 * s} />
                  <circle cx={c.leader[0].x} cy={c.leader[0].y} r={3 * s} />
                </>
              )}
              <rect x={c.box.x} y={c.box.y} width={c.box.w} height={c.box.h} rx={6 * s} strokeWidth={1.4 * s} />
              {c.rows.map((r, j) => (
                <g key={r.n} transform={`translate(${c.box.x + (c.bare ? (14 + 21 * j) * s : 14 * s)} ${c.box.y + (c.bare ? 13 * s : (14 + 23 * j) * s)}) scale(${s})`}>
                  <circle r={8.5} />
                  <text className="of-n" y={4} fontSize={11.5} textAnchor="middle">
                    {r.n}
                  </text>
                  {!c.bare && (
                    <text x={14} y={4.3} fontSize={12.5}>
                      {r.text}
                    </text>
                  )}
                </g>
              ))}
            </g>
          ))}
          {plan.pipes.map((p) => {
            const d = p.streams.length === 1 ? marks.diff.get(`stream:${p.streams[0].key}`) : undefined;
            // An end writes the difference under its stream's name.
            if (!d || (s > 1.7 && !isSelected(p)) || p.from.startsWith('end:') || p.to.startsWith('end:')) return null;
            const run = longestRun(p.points);
            return <Chip key={p.id} x={(run.a.x + run.b.x) / 2} y={(run.a.y + run.b.y) / 2 + 6 * s} s={s * 0.92} badge={d} kind="of-badge-diff" />;
          })}
          {!far &&
            plan.pipes.map((p) => {
              const set = p.streams.map((x) => marks.set.get(`stream:${x.key}`)).find(Boolean);
              if (!set) return null;
              // Over the stream's name where it has one, clear of what the pipe joins.
              const end = plan.nodes.find((n) => n.kind === 'end' && (n.id === p.from || n.id === p.to));
              const run = longestRun(p.points);
              return <SetChip key={p.id} side={!end ? 0 : end.side === 'in' ? -1 : 1} x={!end ? (run.a.x + run.b.x) / 2 : end.side === 'in' ? p.points[p.points.length - 1].x - 3 * s : p.points[0].x + 3 * s} y={(end ? end.box.y : (run.a.y + run.b.y) / 2) - (end ? 26 : 30) * s} s={end ? s * 0.84 : s} texts={set} />;
            })}
          {band && <rect className="of-band" x={band.x} y={band.y} width={band.w} height={band.h} strokeWidth={1.5 * s} />}
        </g>
      </svg>
      <p className="sr-only" aria-live="polite" data-testid="sheet-heard">
        {heard}
      </p>
      {tip && !drag.current && <Tip tip={tip} sheet={sheet} size={size} plan={plan} />}
      {off && ready && <OverviewMap plan={plan} cam={resting} size={size} free={free} onMove={(c) => apply(c)} onStart={() => useSheet.getState().remember()} />}
    </div>
  );
}

/** The name, the direction and one relevant value of what the pointer is over; it takes no focus and moves nothing. */
function Tip({ tip, sheet, size, plan }: { tip: { x: number; y: number; ref: string }; sheet: FlowsheetSheet; size: { w: number; h: number }; plan: Plan }) {
  const lens = useSheet((x) => x.lens);
  const basis = useSheet((x) => x.basis);
  const units = useSheet((x) => x.units);
  const areas = sheet.areas;
  const p = parseRef(tip.ref);
  let title = '';
  let line = '';
  let more = '';
  if (p?.kind === 'unit') {
    const u = sheet.units.find((x) => x.id === p.id);
    if (!u) return null;
    title = u.id;
    line = u.type;
  } else if (p?.kind === 'area') {
    const a = areas.find((x) => x.id === p.id);
    if (!a) return null;
    title = a.label;
    line = `${plural(a.unitIds.length, 'unit')}${a.leading.length ? `, ${a.leading.join(' and ')}` : ''}`;
    more = plan.scope.area === null ? 'Double-click to open' : '';
  } else if (p?.kind === 'stream') {
    const s = sheet.streams.find((x) => x.key === p.id);
    if (!s) return null;
    title = streamName(s);
    line = s.unresolved ?? `${s.from ?? 'Outside'} → ${s.to ?? 'outside'}`;
    const v = streamValue(s, lens === 'temperature' ? 'temperature' : lens === 'flow' ? basis : 'massFlow');
    more = v ? words(showValue(v, units)) : 'No flow stated';
  } else {
    const list = tip.ref.startsWith('ends:') ? plan.nodes.find((n) => `ends:${n.id}` === tip.ref)?.streams : plan.pipes.find((x) => x.id === tip.ref)?.streams;
    if (!list) return null;
    title = plural(list.length, 'stream');
    line = list.slice(0, 4).map(streamName).join(', ') + (list.length > 4 ? ` and ${list.length - 4} more` : '');
  }
  return (
    <div className="of-tip" style={{ left: Math.min(tip.x + 16, size.w - 250), top: Math.min(tip.y + 18, size.h - 80) }} aria-hidden>
      <b>{title}</b>
      <span>{line}</span>
      {more && <em>{more}</em>}
    </div>
  );
}

/** Where the window stands on a drawing larger than it; dragging moves it. */
function OverviewMap({ plan, cam, size, free, onMove, onStart }: { plan: Plan; cam: Camera; size: { w: number; h: number }; free: Insets; onMove: (c: Camera) => void; onStart: () => void }) {
  const k = Math.min(168 / plan.w, 96 / plan.h);
  const box = { x: -cam.x / cam.k, y: -cam.y / cam.k, w: (size.w - free.right) / cam.k, h: size.h / cam.k };
  const go = (e: RPointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    const [x, y] = [(e.clientX - r.left) / k, (e.clientY - r.top) / k];
    onMove({ ...cam, x: size.w / 2 - x * cam.k, y: size.h / 2 - y * cam.k });
  };
  return (
    <div className="of-map" style={{ left: free.left + 16, bottom: free.bottom - 4 }} data-testid="sheet-map">
      <svg
        width={plan.w * k}
        height={plan.h * k}
        role="img"
        aria-label="Overview map: the part of the drawing in view"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          onStart();
          go(e);
        }}
        onPointerMove={(e) => e.buttons === 1 && go(e)}
      >
        {plan.pipes.filter((p) => p.main).map((p) => (
          <path key={p.id} d={pathOf(p.points.map((q) => ({ x: q.x * k, y: q.y * k })), 2)} fill="none" stroke="rgb(var(--pipe))" strokeWidth={1} />
        ))}
        {plan.nodes.filter((n) => n.kind === 'unit' || n.kind === 'area').map((n) => (
          <rect key={n.id} x={n.body.x * k} y={n.body.y * k} width={n.body.w * k} height={n.body.h * k} className="of-map-node" />
        ))}
        <rect x={box.x * k} y={box.y * k} width={box.w * k} height={box.h * k} className="of-map-view" />
      </svg>
    </div>
  );
}
