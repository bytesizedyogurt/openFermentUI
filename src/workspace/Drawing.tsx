// The things a drawing is made of: a pipe, a unit, a closed area, the end of a stream, and the marks laid over them.
// Each is drawn from the plan's places and one lens's words, and redraws alone when what it says about itself
// changes.
import { memo } from 'react';
import { cx } from '@/components/ui';
import { cardAt, givenHere, type Placed } from './cards';
import { Equipment, EquipmentNozzles } from './Equipment';
import { plural } from './format';
import { longestRun, pathOf, type Box, type Pt } from './layout';
import type { LensView } from './lens';
import type { Marks } from './marks';
import type { Detail } from './camera';
import { arrowSize, drawnWidth, endMid, linkBox, overUnit, pickOf, setOver, unitWords, type Callout, type Label } from './place';
import type { UnitSaid } from './loopSays';
import type { PlanNode, PlanPipe } from './plan';
import { LEADING, sansWidth, TAG_GAP, wrap } from './text';

const lookClass: Record<Placed['card']['look'], string> = {
  in: 'of-badge-in',
  out: 'of-badge-out',
  plain: 'of-badge-plain',
  quiet: 'of-badge-quiet',
  diff: 'of-badge-diff',
  set: 'of-badge-set',
  lead: 'of-badge-lead',
  asked: 'of-badge-asked',
};

/** A reading in its box: one line, or two where the second says what the first comes to. */
export function CardMark({ at: { card, box }, s }: { at: Placed; s: number }) {
  const { x, y, w, h } = box;
  const foot = card.share === undefined ? h : h - 6 * s;
  return (
    <g className={cx('of-badge', lookClass[card.look])} transform={`translate(${x} ${y})`}>
      <rect width={w} height={foot} rx={5 * s} />
      <text fontSize={12 * s} textAnchor="middle">
        {card.rows.map((row, i) => (
          <tspan key={i} x={w / 2} y={(14.6 + 15 * i) * s}>
            {row.map((p, j) => (
              <tspan key={j} className={p.as && `of-${p.as}`}>
                {p.text}
              </tspan>
            ))}
          </tspan>
        ))}
      </text>
      {card.share !== undefined && <rect className="of-badge-track" x={0} y={h - 3.5 * s} width={w} height={3 * s} rx={1.5 * s} />}
      {card.share !== undefined && <rect className="of-badge-bar" x={0} y={h - 3.5 * s} width={Math.max(1.5 * s, w * card.share)} height={3 * s} rx={1.5 * s} />}
    </g>
  );
}

/** A pipe's direction; one that closes a recycle carries two heads, so it is told apart without its colour. */
function Arrow({ at, dx, dy, size, colour, twice }: { at: Pt; dx: number; dy: number; size: number; colour: string; twice?: boolean }) {
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  const head = (x: number) => `M${x} 0L${x - size * 1.5} ${-size * 0.72}L${x - size * 1.18} 0L${x - size * 1.5} ${size * 0.72}Z`;
  return <path d={twice ? head(0) + head(-size * 1.35) : head(0)} transform={`translate(${at.x.toFixed(1)} ${at.y.toFixed(1)}) rotate(${angle})`} fill={colour} />;
}

interface PipeProps {
  pipe: PlanPipe;
  view: LensView;
  label?: Label;
  s: number;
  dim?: boolean;
  lit?: boolean;
  selected?: boolean;
  violet?: boolean;
  proposed?: boolean;
  /** An input of its stream differs between two compared runs. */
  outlined?: boolean;
  far: boolean;
  /** Drawn over the others, for the pipe a person points at. */
  raised?: boolean;
}

/** Every pipe has a margin in the paper's colour, so one that crosses over another leaves a gap in it. The lines of a
 *  loop cross nowhere and meet at every branch, so they carry none. */
export const Pipe = memo(function Pipe({ pipe, view, label, s, dim, lit, selected, violet, proposed, outlined, far, raised }: PipeProps) {
  const look = view.look(pipe);
  // The pipe runs on behind the bodies it joins, which are opaque there.
  const pts = pipe.points;
  const d = pathOf(pts, pipe.line ? 14 : 9);
  const colour = violet ? 'rgb(var(--violet))' : look.colour;
  const width = Math.max(drawnWidth(look.width, s), selected || lit || raised ? Math.max(5 * Math.sqrt(s), drawnWidth(look.width, s) + 1.6) : 0);
  const run = longestRun(pts);
  const end = pts[pts.length - 1];
  const before = pts[pts.length - 2] ?? end;
  const size = arrowSize(width, s, far);
  // A pipe that ends at equipment stops at its flange; one that runs on into another has no arrow there.
  const back = pipe.to.startsWith('end:') ? 1 : 5;
  const len = Math.hypot(end.x - before.x, end.y - before.y) || 1;
  const twice = pipe.returns && !pipe.line;
  const tip = { x: end.x - ((end.x - before.x) / len) * back, y: end.y - ((end.y - before.y) / len) * back };
  const at = pipe.mid ?? { x: (run.a.x + run.b.x) / 2, y: (run.a.y + run.b.y) / 2 };
  const mid = run.length > (pipe.line ? 130 : 190) ? { x: at.x + (Math.sign(run.b.x - run.a.x) * size) / 2, y: at.y + (Math.sign(run.b.y - run.a.y) * size) / 2 } : null;
  return (
    <g className="of-pipe" data-pick={raised ? undefined : pickOf(pipe)} data-pipe={raised ? undefined : pipe.id} data-testid={raised ? undefined : 'sheet-pipe'} pointerEvents={raised ? 'none' : undefined}>
      {/* The gap that says two pipes cross and do not join stays whole where the pipe itself is dimmed. */}
      {!pipe.line && <path d={d} fill="none" stroke="rgb(var(--sheet))" strokeWidth={width + 7 * Math.sqrt(s)} />}
      <g className={cx('of-pipe-ink', dim && 'of-dim')}>
      {outlined && <path className="of-set" d={d} strokeWidth={width + 7 * Math.sqrt(s)} />}
      {selected && <path d={d} fill="none" stroke={violet ? 'rgb(var(--violet) / 0.2)' : 'rgb(var(--ink) / 0.16)'} strokeWidth={width + 10 * Math.sqrt(s)} strokeLinejoin="round" />}
      <path
        d={d}
        fill="none"
        stroke={colour}
        strokeWidth={width}
        strokeLinejoin="round"
        strokeLinecap={pipe.line && !look.missing ? 'square' : undefined}
        strokeDasharray={look.missing ? `${7 * s} ${6 * s}` : undefined}
        {...(pipe.line?.branch && !raised ? { 'data-testid': 'loop-branch', 'data-unit': pipe.line.branch.unit, 'data-way': pipe.line.side } : {})}
      />
      {pipe.streams.length > 1 && <path d={d} fill="none" stroke="rgb(var(--sheet))" strokeWidth={Math.max(1, width * 0.22)} />}
      {/* A line of a utility stands for a duty: a fine light dash along it sets it apart from a pipe the file lists. */}
      {pipe.line && !look.missing && <path className="of-service" d={d} strokeWidth={Math.max(1.1, width * 0.2)} strokeDasharray={`${3 * Math.sqrt(s)} ${7 * Math.sqrt(s)}`} />}
      {pipe.to && <Arrow at={tip} dx={end.x - before.x || (end.y === before.y ? 1 : 0)} dy={end.y - before.y} size={size} colour={colour} twice={twice} />}
      {mid && <Arrow at={mid} dx={run.b.x - run.a.x} dy={run.b.y - run.a.y} size={size} colour={colour} twice={twice} />}
      {label && !raised && (
        <text className={cx('of-pipe-label', selected && 'of-strong')} data-label="" x={label.x} y={label.y} fontSize={12 * label.s} textAnchor={label.anchor}>
          {label.lines ? label.lines.map((l, i) => <tspan key={i} x={label.x} dy={i ? LEADING * label.s : 0}>{l}</tspan>) : label.text}
        </text>
      )}
      {proposed && <circle cx={at.x} cy={at.y} r={6 * s} fill="rgb(var(--violet))" stroke="rgb(var(--sheet))" strokeWidth={2 * s} />}
      </g>
      {!raised && <path d={d} fill="none" stroke="transparent" strokeWidth={Math.max(16, width + 10) * Math.max(1, s * 0.9)} />}
    </g>
  );
});

export interface Ports {
  left: number[];
  right: number[];
}
interface UnitProps {
  node: PlanNode;
  view: LensView;
  s: number;
  detail: Detail;
  /** Whether units' names show at this distance. */
  names: boolean;
  dim: boolean;
  violet: boolean;
  mark: Marks;
  /** Too far off for words, or its own would are based on another's. */
  far: boolean;
  /** Its reading alone would. */
  mute: boolean;
  /** How it differs between two runs is in the fewest words. */
  short: boolean;
  /** Named whatever the distance: selected, pointed at or lit. */
  named: boolean;
  /** The value being traced, over the unit it belongs to. */
  lead: string | null;
  ports?: Ports;
  /** Its words on a loop, which take their places together (loopSays.ts). */
  onLoop?: UnitSaid;
  /** The room a trace's number takes at the end of its tag. */
  numbered?: number;
}

export const UnitNode = memo(function UnitNode({ node, view, s, detail, names, dim, violet, mark, far, mute, short, named, lead, ports, onLoop, numbered = 0 }: UnitProps) {
  const u = node.unit!;
  const { body } = node;
  const k = node.scale ?? 1;
  const own = unitWords(node, s, names);
  const name = onLoop ? onLoop.name : own.name && { ...own.name, quiet: [] };
  const { tag } = onLoop ?? own;
  const said = !!onLoop || !far || named || violet;
  const card = onLoop ? onLoop.card : mute && !named && !violet && !lead ? null : overUnit(node, view, mark, lead, s, short);
  const set = onLoop ? onLoop.set : setOver(node, mark, card, s);
  // Marks flank the tag, and stay small alongside the equipment from far off.
  const near = Math.min(s, 1.8);
  const level = tag.y + tag.h / 2;
  // Its own frame gives way a little to the words inside it, and keeps off the line alongside it.
  const apart = Math.min(5, Math.max(0, ((onLoop?.name?.box.w ?? 0) + 10 * s - node.box.w) / 2));
  return (
    <g className={cx('of-unit', dim && 'of-dim', violet && 'of-violet', node.user?.absent && 'of-absent')} data-pick={node.ref} data-testid="sheet-unit" data-unit={u.id}>
      {node.user && !node.user.counted && node.user.role === 'user' && (
        <rect className="of-apart" x={node.box.x - apart} y={node.box.y} width={node.box.w + 2 * apart} height={Math.max(node.box.h, onLoop?.name ? onLoop.name.box.y + onLoop.name.box.h + 5 * s - node.box.y : 0)} rx={9} strokeWidth={1.3 * s} strokeDasharray={`${5 * s} ${5 * s}`} />
      )}
      <rect x={body.x - 4} y={body.y - 4} width={body.w + 8} height={body.h + TAG_GAP + 4} fill="transparent" />
      <g transform={`translate(${body.x} ${body.y})${k === 1 ? '' : ` scale(${k})`}`}>
        <Equipment symbol={u.symbol} detail={detail} />
        {ports && <EquipmentNozzles symbol={u.symbol} detail={detail} left={ports.left} right={ports.right} />}
      </g>
      {said && (
        <g transform={`translate(${tag.x} ${tag.y})`} className="of-tag">
          <rect width={tag.w} height={tag.h} rx={4 * s} />
          <text x={tag.w / 2} y={14.2 * s} fontSize={12 * s} textAnchor="middle">
            {u.id}
          </text>
        </g>
      )}
      {name && (
        <text className="of-unit-name" fontSize={(onLoop ? 12 : 11.8) * s} textAnchor="middle">
          {name.lines.map((l, i) => (
            <tspan key={i} x={name.x} y={name.y + i * LEADING * s}>
              {l}
            </tspan>
          ))}
          {name.quiet.map((l, i) => (
            <tspan key={l} className="of-unit-note" x={name.x} y={name.y + (name.lines.length + i) * LEADING * s + (name.lines.length ? 2 * s : 0)}>
              {l}
            </tspan>
          ))}
        </text>
      )}
      {!onLoop && mark.set.has(node.ref) && <rect className="of-set" x={body.x - 8} y={body.y - 8} width={body.w + 16} height={body.h + 14} rx={8} strokeWidth={2 * s} />}
      {said && card && <CardMark at={card} s={s} />}
      {said && set && <CardMark at={set} s={s} />}
      {mark.draft.has(node.ref) && <rect className="of-proposed" x={body.x - 9} y={body.y - 9} width={body.w + 18} height={body.h + 18} rx={8} strokeWidth={2 * s} strokeDasharray={`${3 * s} ${4 * s}`} />}
      {mark.finding.has(node.ref) && (
        <path className="of-finding" transform={`translate(${said ? tag.x + tag.w + numbered + 12 * near : body.x + body.w} ${said ? level : body.y}) scale(${near})`} d="M0 -8L8 6H-8ZM0 -2.6V1.4M0 3.7V3.8" strokeWidth={1.4}>
          <title>{mark.never.has(node.ref) ? 'An input here has a value no unit can have' : 'The format check has a finding here'}</title>
        </path>
      )}
      {mark.pinned.has(node.ref) && <PinMark x={said ? tag.x - 14 * near : body.x - 12 * near} y={said ? level : body.y} s={near} />}
    </g>
  );
});

export const PinMark = ({ x, y, s }: { x: number; y: number; s: number }) => <path className="of-pinned" transform={`translate(${x} ${y}) scale(${s})`} d="M0 -7H10V7L5 3L0 7Z" />;

/** A closed area's card. Its name and the first thing it says are at `head`, which is larger while the card is in hand. */
export const AreaNode = memo(function AreaNode({ node, view, s, head, dim, violet, mark, onOpen }: Pick<UnitProps, 'node' | 'view' | 's' | 'dim' | 'violet' | 'mark'> & { head: number; onOpen: boolean }) {
  const a = node.area!;
  const { box } = node;
  const drafted = a.unitIds.some((u) => mark.draft.has(`unit:${u}`));
  const set = a.unitIds.reduce((n, u) => n + (mark.set.get(`unit:${u}`)?.length ?? 0), 0);
  const [left, wide] = [box.x + 16, box.w - 32];
  const btn = 26 * s;
  // The title keeps clear of the arrow that opens the area, and takes a second line before it grows small.
  const bold = (l: string) => (sansWidth(l) / 12) * 1.06;
  const sized = (lines: string[]) => Math.min(15 * head, (wide - btn) / bold(lines[0]), ...lines.slice(1).map((l) => wide / bold(l)));
  const names = [[a.label], wrap(a.label, 9)].sort((x, y) => Number(sized(y) >= 12 * s) - Number(sized(x) >= 12 * s))[0];
  const title = sized(names);
  // Two runs alongside each other are read for what moved: the first of it by name, and how much more there is where
  // that fits.
  const moved = mark.inside.get(a.id);
  const fits = (text: string) => 12 * head * bold(text) <= wide;
  const [change, more] = moved ? [`${moved.badge.mark ? `${moved.badge.mark} ` : ''}${moved.badge.text}`, moved.n > 1 ? `, ${moved.n - 1} more` : ''] : ['', ''];
  const badge = moved ? null : view.area(a);
  const said = moved ? ([[`${moved.tag} ${change}${more}`], [`${moved.tag} ${change}`], [`${moved.tag}${more}`, change]].find((l) => l.every(fits)) ?? [moved.tag, change]) : [badge ? `${badge.mark ? `${badge.mark} ` : ''}${badge.text}` : plural(a.unitIds.length, 'unit')];
  const under = box.y + 13 + (13 + 17 + (names.length - 1) * 15) * head;
  return (
    <g className={cx('of-area', dim && 'of-dim', violet && 'of-violet')} data-pick={node.ref} data-enter={a.id} data-testid="sheet-area" data-area={a.id}>
      <rect className="of-area-back" x={box.x + 6} y={box.y - 6} width={box.w} height={box.h} rx={12} />
      <rect className="of-area-face" x={box.x} y={box.y} width={box.w} height={box.h} rx={12} />
      {node.art && (
        <>
          <path className="of-area-floor" d={`M${left} ${box.y + box.h - node.art.foot}H${left + wide}`} />
          <g transform={`translate(${box.x + node.art.x} ${box.y + node.art.y}) scale(${node.art.k})`}>
            <Equipment symbol={node.art.symbol} detail="full" />
          </g>
          <text className="of-area-sub" fontSize={Math.min(11.8 * s, ...(node.lines ?? []).map((l) => (box.w - 10 * s) / (sansWidth(l) / 12)))} textAnchor="middle">
            {!set && node.lines?.map((l, i) => (
              <tspan key={i} x={box.x + box.w / 2} y={box.y + box.h - node.art!.foot / 2 + (4 + (i - (node.lines!.length - 1) / 2) * LEADING) * s}>
                {l}
              </tspan>
            ))}
          </text>
        </>
      )}
      <text className="of-area-title" fontSize={title}>
        {names.map((l, i) => <tspan key={i} x={left} y={box.y + 13 + (13 + 15 * i) * head}>{l}</tspan>)}
      </text>
      <text className="of-area-sub" fontSize={Math.min(12 * head, ...said.map((l) => wide / bold(l)))}>
        {said.map((l, i) => <tspan key={i} className={moved ? 'of-differ' : badge ? 'of-strong' : undefined} x={left} y={under + i * LEADING * head}>{l}</tspan>)}
      </text>
      {badge?.share !== undefined && <rect className="of-badge-track" x={left} y={under + 6 * head} width={wide} height={3.5 * s} rx={1.7 * s} />}
      {badge?.share !== undefined && <rect className="of-badge-bar" x={left} y={under + 6 * head} width={Math.max(1.5 * s, wide * badge.share)} height={3.5 * s} rx={1.7 * s} />}
      {onOpen && (
        <g className="of-area-open" data-open={a.id} transform={`translate(${box.x + box.w - btn - 7} ${box.y + 7})`}>
          <title>{`Open ${a.label}`}</title>
          {/* A small drawing still gives a finger or a pointer the room it needs. */}
          <path className="of-area-reach" d={`M${-10 * s} ${-7 * s}H${btn + 7 * s}V${btn + 7 * s}H${-10 * s}Z`} />
          <rect width={btn} height={btn} rx={6 * s} />
          <path d={`M${8 * s} ${13 * s}H${18 * s}M${14 * s} ${9 * s}L${18 * s} ${13 * s}L${14 * s} ${17 * s}`} strokeWidth={1.7 * s} />
        </g>
      )}
      {drafted && <rect className="of-proposed" x={box.x - 5} y={box.y - 5} width={box.w + 10} height={box.h + 10} rx={15} strokeWidth={2 * s} strokeDasharray={`${3 * s} ${4 * s}`} />}
      {set > 0 && <rect className="of-set" x={box.x - 5} y={box.y - 5} width={box.w + 10} height={box.h + 10} rx={15} strokeWidth={2 * s} />}
      {set > 0 && <CardMark at={cardAt(givenHere([set === 1 ? '1 input differs' : `${set} inputs differ`]), box.x + box.w / 2, box.y + box.h - (node.art ? node.art.foot / 2 - 10.5 * s : 3 * s), s)} s={s} />}
    </g>
  );
});

export const EndNode = memo(function EndNode({ node, s, dim, far, reading, diff }: { node: PlanNode; s: number; dim: boolean; far: boolean; reading: string | null; diff: string | null }) {
  const { box } = node;
  const incoming = node.side === 'in';
  const one = node.streams?.length === 1;
  if (node.kind === 'link') {
    // An off-sheet link: a pennant that points the way the material goes, with the area at its other end under it.
    const { x, y, w, h: whole, foot } = linkBox(node, s);
    const [h, nose] = [whole - foot, Math.min((whole - foot) * 0.42, 13 * s)];
    const lines = node.lines!;
    return (
      <g className={cx('of-link', dim && 'of-dim')} data-pick={node.ref} data-to={node.toArea} data-testid="sheet-link">
        <path d={`M${x} ${y}H${x + w - nose}L${x + w} ${y + h / 2}L${x + w - nose} ${y + h}H${x}Z`} />
        <text y={y + h / 2 + (4.2 - ((lines.length - 1) * LEADING) / 2) * s} fontSize={12 * s}>
          {lines.map((l, i) => <tspan key={i} x={x + 8 * s} dy={i ? LEADING * s : 0}>{l}</tspan>)}
        </text>
        <text className="of-link-area" y={y + h + 12.5 * s} fontSize={12 * s}>
          {node.leads!.map((l, i) => <tspan key={i} x={x + 1} dy={i ? LEADING * s : 0}>{l}</tspan>)}
        </text>
      </g>
    );
  }
  const unresolved = node.streams?.some((x) => x.unresolved);
  const edge = incoming ? box.x + box.w : box.x;
  const x = incoming ? box.x + box.w - 12 : box.x + 14;
  const mid = endMid(node);
  const lines = node.lines ?? [];
  const first = mid + (4 - ((lines.length - 1) * LEADING) / 2) * s;
  return (
    <g className={cx('of-end', dim && 'of-dim', unresolved && 'of-unresolved')} data-pick={one ? node.ref : `ends:${node.id}`} data-testid="sheet-end">
      <rect x={box.x} y={Math.min(box.y, mid - 12) - 4} width={box.w} height={Math.max(box.h, 24) + 8} fill="transparent" />
      {unresolved ? (
        <text x={incoming ? edge - 4 : edge + 4} y={mid + 5} fontSize={14 * s} textAnchor={incoming ? 'end' : 'start'}>
          ?
        </text>
      ) : (
        <circle cx={edge} cy={mid} r={3.6 * Math.sqrt(s)} />
      )}
      {!far && (
        <text x={x} y={first} fontSize={12 * s} textAnchor={incoming ? 'end' : 'start'}>
          {lines.map((l, i) => (
            <tspan key={i} x={x} dy={i ? LEADING * s : 0}>
              {l}
            </tspan>
          ))}
          {(diff || reading) && (
            <tspan className={diff ? 'of-differ' : 'of-end-reading'} x={x} dy={LEADING * s}>
              {diff ?? reading}
            </tspan>
          )}
        </text>
      )}
    </g>
  );
});

/** Corner brackets round a selection, clear of the equipment. */
export function Brackets({ box, s, violet }: { box: Box; s: number; violet: boolean }) {
  const p = 10;
  const l = Math.min(15 * s, box.w / 3, box.h / 3);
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

/** A trace's numbered values alongside what they belong to, with a leader to the exact point. `lit` is the number its row in the panel, or the pointer here, points at. */
export function CalloutMark({ c, s, lit, onPoint }: { c: Callout; s: number; lit: number | null; onPoint: (n: number | null) => void }) {
  return (
    <g className="of-callout" data-testid="sheet-callout">
      {c.leader && (
        <>
          <path d={`M${c.leader[0].x} ${c.leader[0].y}L${c.leader[1].x} ${c.leader[1].y}`} strokeWidth={1.4 * s} />
          <circle cx={c.leader[0].x} cy={c.leader[0].y} r={3 * s} />
        </>
      )}
      <rect x={c.box.x} y={c.box.y} width={c.box.w} height={c.box.h} rx={6 * s} strokeWidth={1.4 * s} />
      {c.rows.map((r, j) => (
        <g
          key={r.n}
          transform={`translate(${c.box.x + (c.bare ? 14 + 21 * j : 14) * s} ${c.box.y + (c.bare ? 13 : 14 + 23 * j) * s}) scale(${s})`}
          data-mark={r.n}
          data-on={lit === r.n}
          onPointerEnter={() => onPoint(r.n)}
          onPointerLeave={() => onPoint(null)}
        >
          <title>{`${r.n}: ${r.label}`}</title>
          <rect className="of-mark-hit" x={c.bare ? -10.5 : -12} y={c.bare ? -13 : -11.5} width={c.bare ? 21 : c.box.w / s - 4} height={c.bare ? 26 : 23} rx={5} />
          <circle r={8.5} />
          <text className="of-n" y={4.2} fontSize={12} textAnchor="middle">
            {r.n}
          </text>
          {!c.bare && (
            <text x={14} y={4.3} fontSize={12.5} style={c.colour ? { fill: c.colour } : undefined}>
              {r.text}
            </text>
          )}
        </g>
      ))}
    </g>
  );
}
