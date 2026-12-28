// The inward views' drawing kit: the sheet's graphite and steel (Equipment.tsx) laid on the glass at any magnification,
// and an engineer's marks over it: dimension lines, leaders, a scale bar, a person for size.
import { useId, type KeyboardEvent, type ReactNode } from 'react';
import { cx } from '@/components/ui';
import { clip, clipRect, hatch, STRIP, type Glass, type Rect } from './glass';

export const LINE = 'var(--eq-line,#26323a)';
export const HI = 'var(--eq-hi,#fafcfc)';
export const MID = 'var(--eq-mid,#ccd6db)';
export const LO = 'var(--eq-lo,#93a3ac)';
export const DARK = 'var(--eq-dark,#5c6d77)';
export const WATER = 'var(--eq-water,#5eaad3)';
export const FILL = 'var(--eq-fill,#e4eaeb)';
export const INK = 'rgb(var(--ink))';
export const SOFT = 'rgb(var(--ink-soft))';
export const PAPER = 'rgb(var(--sheet))';
/** What is under words: the theme's own card, light by day and dark by night. */
export const GROUND = 'rgb(var(--surface-1))';
export const VIOLET = 'rgb(var(--violet))';
export const ON_VIOLET = 'rgb(var(--surface-1))';

/** What a drawing shows by custom, where the record is silent: lighter, and dashed. */
export const CUSTOM = { stroke: LINE, strokeWidth: 1.1, strokeDasharray: '5 3.5', strokeOpacity: 0.62 } as const;

type Shade = [at: number, colour: string][];
/** Light on the outside of a round wall, as the sheet's equipment has it. */
export const OUTSIDE: Shade = [[0, LO], [0.1, MID], [0.3, HI], [0.42, HI], [0.74, MID], [1, LO]];
/** Light on the far wall of a shell cut open: the shadow falls on the side the light comes from. */
export const INSIDE: Shade = [[0, LO], [0.05, MID], [0.2, FILL], [0.62, HI], [0.84, FILL], [0.97, MID], [1, LO]];

/** The colour a shade has at `t`, mixed by the page so a theme's own colours carry through. */
function shadeAt(shade: Shade, t: number): string {
  const i = shade.findIndex(([at]) => at >= t);
  if (i <= 0) return i === 0 ? shade[0][1] : shade[shade.length - 1][1];
  const [a, from] = shade[i - 1];
  const [b, to] = shade[i];
  const f = Math.round(((t - a) / (b - a)) * 100);
  return f <= 0 ? from : f >= 100 ? to : `color-mix(in srgb, ${to} ${f}%, ${from})`;
}

/**
 * A rounded surface between two edges on the glass, shaded across `dir`. The gradient is cut to the glass with the
 * surface, so its colours stay true when the edges stand kilometres of pixels away.
 */
export function Steel({ g, x0, x1, y0, y1, shade, dir, opacity }: { g: Glass; x0: number; x1: number; y0: number; y1: number; shade: Shade; dir: 'x' | 'y'; opacity?: number }) {
  const id = useId();
  const r = clipRect(g, x0, x1, y0, y1);
  if (!r) return null;
  const [a, b] = dir === 'x' ? [Math.min(x0, x1), Math.max(x0, x1)] : [Math.min(y0, y1), Math.max(y0, y1)];
  const [lo, hi] = dir === 'x' ? [r.x, r.x + r.w] : [r.y, r.y + r.h];
  const at = (p: number) => (p - a) / (b - a);
  const stops = [[at(lo), null] as const, ...shade.filter(([t]) => t > at(lo) && t < at(hi)), [at(hi), null] as const];
  const place = (t: number) => (at(hi) === at(lo) ? 0 : (t - at(lo)) / (at(hi) - at(lo)));
  return (
    <>
      <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={dir === 'x' ? lo : 0} x2={dir === 'x' ? hi : 0} y1={dir === 'y' ? lo : 0} y2={dir === 'y' ? hi : 0}>
        {stops.map(([t, c], i) => (
          <stop key={i} offset={place(t)} style={{ stopColor: c ?? shadeAt(shade, t) }} />
        ))}
      </linearGradient>
      <rect x={r.x} y={r.y} width={r.w} height={r.h} fill={`url(#${id})`} opacity={opacity} />
    </>
  );
}

/** Metal cut through: steel with the section hatching a drawing gives it. */
export function CutMetal({ g, x0, x1, y0, y1, hatched, soft }: { g: Glass; x0: number; x1: number; y0: number; y1: number; hatched: boolean; soft?: boolean }) {
  const r = clipRect(g, x0, x1, y0, y1);
  if (!r) return null;
  return (
    <g>
      <rect x={r.x} y={r.y} width={r.w} height={r.h} fill={hatched ? MID : LO} opacity={soft ? 0.5 : 1} />
      {hatched && <Hatching g={g} r={r} />}
    </g>
  );
}

export function Hatching({ g, r, stroke = DARK, gap }: { g: Glass; r: Rect; stroke?: string; gap?: number }) {
  const h = hatch(g, r, gap);
  return (
    <g fill="none" stroke={stroke} strokeWidth={0.9}>
      <path d={h.main} />
      {h.between && <path d={h.between} strokeOpacity={h.fade} />}
    </g>
  );
}

/** A straight line on the glass, clipped to it. `v` runs down, `h` across. */
export function Rule({ g, dir, at, from, to, ...rest }: { g: Glass; dir: 'v' | 'h'; at: number; from: number; to: number; stroke?: string; strokeWidth?: number; strokeDasharray?: string; strokeOpacity?: number; 'data-edge'?: string }) {
  const c = clip(from, to, dir === 'v' ? g.h : g.w);
  if (!c || at < -20 || at > (dir === 'v' ? g.w : g.h) + 20) return null;
  return <path d={dir === 'v' ? `M${at} ${c[0]}V${c[1]}` : `M${c[0]} ${at}H${c[1]}`} fill="none" stroke={LINE} strokeWidth={1.3} {...rest} />;
}

const SANS = "'IBM Plex Sans', -apple-system, system-ui, sans-serif";
const MONO = "'IBM Plex Mono', ui-monospace, monospace";
export const mono = { fontFamily: MONO };

let pen: CanvasRenderingContext2D | null = null;
const widths = new Map<string, number>();
/** The width of a line of text in the page's own faces. */
export function wide(text: string, size: number, inMono = false, weight = 400): number {
  if (inMono) return text.length * size * 0.6;
  const key = `${weight}/${text}`;
  let w = widths.get(key);
  if (w === undefined) {
    pen ??= typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
    if (!pen) return text.length * size * 0.5;
    pen.font = `${weight} 100px ${SANS}`;
    w = pen.measureText(text).width / 100;
    // Until the face has loaded the width is another face's, so it is read again.
    if (document.fonts.check(`${weight} 12px 'IBM Plex Sans'`)) widths.set(key, w);
  }
  return w * size;
}

/** A text cut into lines no wider than `room`; the last one ends in an ellipsis where more was said. */
export function wrap(text: string, size: number, room: number, most = 9, inMono = false, weight = 400): string[] {
  const lines: string[] = [];
  let line = '';
  const words = text.split(' ');
  for (let i = 0; i < words.length; i++) {
    const next = line ? `${line} ${words[i]}` : words[i];
    if (!line || wide(next, size, inMono, weight) <= room) line = next;
    else {
      lines.push(line);
      line = words[i];
    }
    if (lines.length === most) break;
  }
  if (lines.length < most) lines.push(line);
  else if (line) lines[most - 1] = short(`${lines[most - 1]} ${line}`, size, room, inMono, weight, true);
  return lines.map((l) => short(l, size, room, inMono, weight));
}
/** The first of some sentences, whole, in as many lines as there are; one too long for them ends in an ellipsis. */
export function firstSentences(said: string[], size: number, room: number, most: number): string[] {
  let lines: string[] = [];
  for (const line of said.flatMap((x) => x.split(/(?<=\.)\s+/)).map((_, i, all) => all.slice(0, i + 1).join(' '))) {
    const next = wrap(line, size, room);
    if (next.length > most) break;
    lines = next;
  }
  return lines.length || !said.length ? lines : wrap(said[0], size, room, most);
}
/** A line cut to its room with an ellipsis. */
export function short(text: string, size: number, room: number, inMono = false, weight = 400, always = false): string {
  if (!always && wide(text, size, inMono, weight) <= room) return text;
  let t = text;
  while (t.length > 1 && wide(`${t}…`, size, inMono, weight) > room) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

const onKey = (run: () => void) => (e: KeyboardEvent) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  e.preventDefault();
  e.stopPropagation();
  run();
};
/** What makes a group a button on the glass. The stage's drag leaves a press on `data-pick` alone. */
export const button = (run: () => void, on?: boolean) =>
  ({ role: 'button', tabIndex: 0, 'data-pick': '', 'aria-pressed': on, onClick: run, onKeyDown: onKey(run) }) as const;

/** A size's label. It is a button: choosing it puts the size on the ruler. */
export function SizeLabel({ x, y, first, second, name, on, pick, anchor = 'middle', bare }: { x: number; y: number; first: string; second?: string | null; name: string; on: boolean; pick?: () => void; anchor?: 'start' | 'middle' | 'end'; bare?: boolean }) {
  const w = Math.max(wide(first, 12.5, true), second ? wide(second, 11.5, true) : 0) + 14;
  const h = second ? 36 : 24;
  const left = anchor === 'middle' ? x - w / 2 : anchor === 'start' ? x : x - w;
  const tx = anchor === 'middle' ? x : anchor === 'start' ? left + 7 : left + w - 7;
  return (
    <g {...(pick ? button(pick, on) : {})} className={pick && 'cursor-pointer group outline-none'} aria-label={`${name}: ${first.replace(/^(Ø|Wall|Weir) /, '')}${second ? `, ${second}` : ''}`} data-size-label={name}>
      <rect
        x={left}
        y={y - h / 2}
        width={w}
        height={h}
        rx={5}
        fill={on ? VIOLET : bare ? 'transparent' : PAPER}
        className={cx(pick && !on && 'group-hover:[stroke:rgb(var(--ink-soft))]', 'group-focus-visible:[stroke:rgb(var(--violet))] group-focus-visible:[stroke-width:2.5px]')}
        stroke={on ? VIOLET : 'transparent'}
      />
      <text x={tx} y={second ? y - 2.5 : y + 4.3} textAnchor={anchor} fontSize={12.5} fontWeight={600} fill={on ? ON_VIOLET : INK} style={mono}>
        {first}
      </text>
      {second && (
        <text x={tx} y={y + 12} textAnchor={anchor} fontSize={11.5} fill={on ? ON_VIOLET : SOFT} style={mono}>
          {second}
        </text>
      )}
    </g>
  );
}

const arrow = (x: number, y: number, dx: number, dy: number) => {
  // A slim filled head whose point stands on x, y, looking along dx, dy.
  const [px, py] = [-dy, dx];
  return `M${x} ${y}L${x - dx * 9 + px * 2.7} ${y - dy * 9 + py * 2.7}L${x - dx * 9 - px * 2.7} ${y - dy * 9 - py * 2.7}z`;
};

interface DimProps {
  g: Glass;
  dir: 'v' | 'h';
  /** The two ends along the line, in pixels. */
  a: number;
  b: number;
  /** Where the line stands across, in pixels. */
  at: number;
  /** The drawing's own edges the extension lines start from, in pixels across; none when the arrows touch it. */
  edge?: [number, number] | null;
  first: string;
  second?: string | null;
  name: string;
  on: boolean;
  pick?: () => void;
  /** Which side a label goes to when it finds no room on the line. */
  aside?: -1 | 1;
  /** Drawn by custom, or worked out by a rule: a lighter line. */
  quiet?: boolean;
  /** The label is in a column alongside an upright line, its left edge at x and its middle at y. */
  column?: { x: number; y: number };
  /** Where the label stands along the line, as a share of it from its lower or left end; the middle when left out. */
  along?: number;
}

/** A dimension line: extension lines, arrowheads, and the size on it. Its label stays on the glass while the line is. */
export function Dim({ g, dir, a, b, at, edge, first, second, name, on, pick, aside = 1, quiet, column, along }: DimProps) {
  const [lo, hi] = a < b ? [a, b] : [b, a];
  const long = dir === 'v' ? g.h : g.w;
  const [safeLo, safeHi] = dir === 'v' ? [g.t, g.b] : [g.l, g.r];
  const c = clip(lo, hi, long);
  if (!c || (lo < 0 && hi > long && hi - lo > long * 6)) return null;
  const stroke = on ? VIOLET : INK;
  const labelLong = dir === 'v' ? (second ? 36 : 24) : Math.max(wide(first, 12.5, true), second ? wide(second, 11.5, true) : 0) + 14;
  const labelAcross = dir === 'v' ? Math.max(wide(first, 12.5, true), second ? wide(second, 11.5, true) : 0) + 14 : second ? 36 : 24;
  const inside = hi - lo > labelLong + 26;
  const from = Math.max(lo, safeLo);
  const to = Math.min(hi, safeHi);
  const mid = !inside || to - from <= labelLong ? (lo + hi) / 2 : along === undefined ? (from + to) / 2 : Math.max(from + labelLong / 2, Math.min(to - labelLong / 2, dir === 'v' ? hi - (hi - lo) * along : lo + (hi - lo) * along));
  const P = (along: number, across: number) => (dir === 'v' ? `${across} ${along}` : `${along} ${across}`);
  const head = (along: number, way: 1 | -1) => (dir === 'v' ? arrow(at, along, 0, way) : arrow(along, at, way, 0));
  const seen = (p: number) => p > -10 && p < long + 10;
  const lines: string[] = [];
  if (edge) for (const [end, from] of [[lo, edge[0]], [hi, edge[1]]] as const) if (seen(end)) lines.push(`M${P(end, from + Math.sign(at - from) * 4)}L${P(end, at + Math.sign(at - from) * 5)}`);
  if (column) {
    const way = inside ? '' : `M${P(lo - 22, at)}L${P(lo, at)}M${P(hi, at)}L${P(hi + 22, at)}`;
    // A label moved off its own height keeps a line to the size it names.
    const own = Math.max(c[0], Math.min(c[1], mid));
    const tie = Math.abs(column.y - own) > 5 ? `M${at} ${own}L${column.x - 9} ${column.y}H${column.x - 2}` : `M${at} ${own}H${column.x - 2}`;
    lines.push(`M${P(c[0], at)}L${P(c[1], at)}`, way, tie);
  } else if (inside) {
    // The line gives way to the size standing on it.
    lines.push(`M${P(c[0], at)}L${P(mid - labelLong / 2, at)}`, `M${P(mid + labelLong / 2, at)}L${P(c[1], at)}`);
  } else lines.push(`M${P(lo - 22, at)}L${P(lo, at)}`, `M${P(hi, at)}L${P(hi + 22, at)}`, `M${P(lo, at)}L${P(hi, at)}`);
  const heads = (seen(lo) ? head(lo, inside ? -1 : 1) : '') + (seen(hi) ? head(hi, inside ? 1 : -1) : '');
  const spot = inside ? { x: dir === 'v' ? at : mid, y: dir === 'v' ? mid : at } : dir === 'v' ? { x: at + aside * (labelAcross / 2 + 12), y: mid } : { x: mid, y: at + aside * (labelAcross / 2 + 8) };
  return (
    <g data-dim={name}>
      <path d={lines.join('')} fill="none" stroke={stroke} strokeWidth={on ? 1.6 : 1} strokeOpacity={quiet && !on ? 0.6 : 1} />
      <path d={heads} fill={stroke} fillOpacity={quiet && !on ? 0.6 : 1} />
      {column ? <SizeLabel x={column.x} y={column.y} anchor="start" first={first} second={second} name={name} on={on} pick={pick} /> : <SizeLabel x={spot.x} y={spot.y} first={first} second={second} name={name} on={on} pick={pick} />}
    </g>
  );
}

/** A leader: a dot or an arrow on the thing, a line, and the words at its end. */
export function Leader({ from, to, children, tip = 'dot', on }: { from: [number, number]; to: [number, number]; children?: ReactNode; tip?: 'dot' | 'arrow'; on?: boolean }) {
  const [x, y] = from;
  const [x2, y2] = to;
  const stroke = on ? VIOLET : INK;
  const elbow = x2 - Math.sign(x2 - x) * 10;
  const n = Math.hypot(elbow - x, y2 - y) || 1;
  return (
    <g>
      <path d={`M${x} ${y}L${elbow} ${y2}H${x2}`} fill="none" stroke={stroke} strokeWidth={on ? 1.6 : 1} />
      {tip === 'dot' ? <circle cx={x} cy={y} r={2.4} fill={stroke} /> : <path d={arrow(x, y, (x - elbow) / n, (y - y2) / n)} fill={stroke} />}
      {children}
    </g>
  );
}

/** Words on the drawing, over a halo of the paper so a line behind them never cuts a letter. */
export function Words({ x, y, children, size = 12.5, strong, soft, anchor = 'start', halo = true }: { x: number; y: number; children: string; size?: number; strong?: boolean; soft?: boolean; anchor?: 'start' | 'middle' | 'end'; halo?: boolean }) {
  return (
    <text x={x} y={y} fontSize={size} fontWeight={strong ? 600 : 400} textAnchor={anchor} fill={soft ? SOFT : INK} style={halo ? { paintOrder: 'stroke', stroke: PAPER, strokeWidth: 4, strokeLinejoin: 'round' } : undefined}>
      {children}
    </text>
  );
}

/** How a drawing is made, in the strip under it alongside the stage's scale bar: as many whole sentences as two lines hold.
 *  The rest is in the panel, and in the note's own title. */
export function FootNote({ g, lines: said, dash }: { g: Glass; lines: string[]; dash?: boolean }) {
  const size = 12.5;
  const from = g.l + (dash ? 36 : 0);
  const lines = firstSentences(said, size, g.w - 186 - from, 2);
  if (!lines.length) return null;
  const y = g.b + STRIP - 9 - (lines.length - 1) * 17;
  return (
    <g data-testid="custom-note">
      <title>{said.join(' ')}</title>
      <rect x={g.l - 10} y={y - 14} width={from - g.l + Math.max(...lines.map((l) => wide(l, size))) + 20} height={lines.length * 17 + 3} rx={6} fill={PAPER} fillOpacity={0.93} />
      {dash && <path d={`M${g.l} ${y - 4.5}h27`} {...CUSTOM} strokeWidth={1.6} strokeOpacity={1} />}
      {lines.map((l, i) => (
        <Words key={l} x={from} y={y + i * 17} size={size} soft halo={false}>
          {l}
        </Words>
      ))}
    </g>
  );
}

/** Where a thing stands once the glass is too wide to draw it. */
export function Tiny({ g, x, y, words }: { g: Glass; x: number; y: number; words: string }) {
  if (x < 0 || x > g.w || y < 0 || y > g.h) return null;
  // Alongside the mark where there is room for the words, else in lines beneath it.
  const beside = x + 17 + wide(words, 13) <= g.r;
  return (
    <g data-testid="too-small">
      <circle cx={x} cy={y} r={9} fill="none" stroke={INK} strokeWidth={1.2} />
      <circle cx={x} cy={y} r={2} fill={INK} />
      {beside ? (
        <Words x={x + 17} y={y + 4.5} size={13}>{words}</Words>
      ) : (
        wrap(words, 13, 2 * Math.max(60, Math.min(x - g.l, g.r - x))).map((l, i) => (
          <Words key={l} x={x - wide(l, 13) / 2} y={y + 28 + i * 17} size={13}>{l}</Words>
        ))
      )}
    </g>
  );
}

/** A person 1.8 m tall in outline, standing at x with the ground at y; `k` is pixels a metre. */
export function Person({ x, y, k }: { x: number; y: number; k: number }) {
  const s = 1.8 * k;
  const p = (dx: number, up: number) => `${(x + dx * s).toFixed(2)} ${(y - up * s).toFixed(2)}`;
  return (
    <g fill={PAPER} stroke={LINE} strokeWidth={Math.min(1.3, 0.6 + s / 90)} strokeLinejoin="round" strokeLinecap="round" aria-label="A person 1.8 m tall, for size" role="img">
      {/* trunk and legs, then the arms, then the head under a hard hat */}
      <path
        d={`M${p(-0.07, 0.79)}Q${p(0, 0.83)} ${p(0.07, 0.79)}L${p(0.085, 0.6)}L${p(0.075, 0.47)}L${p(0.07, 0.02)}L${p(0.098, 0)}H${(x + 0.02 * s).toFixed(2)}L${p(0.012, 0.4)}L${p(-0.012, 0.4)}L${p(-0.02, 0)}H${(x - 0.075 * s).toFixed(2)}L${p(-0.07, 0.03)}L${p(-0.075, 0.47)}L${p(-0.085, 0.6)}z`}
      />
      <path d={`M${p(-0.07, 0.79)}Q${p(-0.115, 0.77)} ${p(-0.118, 0.68)}L${p(-0.108, 0.45)}L${p(-0.08, 0.45)}L${p(-0.078, 0.62)}M${p(0.07, 0.79)}Q${p(0.115, 0.77)} ${p(0.118, 0.68)}L${p(0.108, 0.45)}L${p(0.08, 0.45)}L${p(0.078, 0.62)}`} />
      <circle cx={x} cy={y - 0.895 * s} r={0.056 * s} />
      <path d={`M${p(-0.075, 0.918)}H${(x + 0.085 * s).toFixed(2)}M${p(-0.06, 0.92)}A${0.06 * s} ${0.07 * s} 0 0 1 ${p(0.06, 0.92)}`} fill={MID} />
    </g>
  );
}
