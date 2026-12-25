// One utility loop as a drawing: its supplier at the left, a supply header along the foot, a riser at the left of every
// column of users, a riser at their right that takes the agent back, and a return header over the top. Set out so, no
// line crosses another. The file writes a duty on each unit and holds no pipe, so every line here stands for a value:
// the headers for the loop's supply and return, a branch for what one unit draws. A unit that puts the agent into the
// process, as a steam mixer does, has a branch in and none back.
//
// A seat comes from what a unit is: the units the lines run to first, then the ones outside the total, each group in
// the order of area and tag. No load enters it, and a comparison seats the units of both its runs. So a unit and both
// ends of its branch stand at one place whichever run is on the sheet, and the ranking by load is the panel's to tell.
import { loopOf, type FlowsheetSheet, type LoopUser, type SheetUnit, type UtilityLoop } from '@/lib/sheet';
import { EQUIPMENT, type EquipmentSymbol } from './Equipment';
import type { Box, Pt } from './layout';
import type { LoopLine, LoopScene, LoopSeat, Plan, PlanNode, PlanPipe } from './plan';
import { LEADING, TAG_GAP, TAG_H, wrap } from './text';

/** The free canvas of a small window with its side panel open: words keep their size on the glass, and the drawing
 *  leaves them the room they take when it is read whole there. */
const SMALL = { w: 776, h: 456 };
/** The room a user's equipment stands in, and the widest a supplier is drawn. */
const SEAT = { w: 150, h: 112 };
const MAKER = 200;
/** From a supply riser to the seat, from the seat to its return riser, and from there to the next supply riser. */
const IN = 36;
const OUT = 30;
const APART = 26;
const COLUMN = IN + SEAT.w + OUT + APART;
/** The left edge, and the first riser: the same whatever supplies the loop. */
const LEFT = 8;
const FIRST = LEFT + MAKER + 110;
/** The characters of a line under a unit, which its cell holds. */
const LINE = 18;
/** How far before a turn a line leaves the one it comes from: room for its bend. */
const TAP = 28;
/** Between two rows of units. */
const GAP = 14;

/** Where the returned agent enters a supplier, in the symbol's own box; the middle of its top when it is not named here. */
const CROWN: Partial<Record<EquipmentSymbol, Pt>> = { 'cooling-tower': { x: 64, y: 9 }, boiler: { x: 66, y: 6 }, chiller: { x: 98, y: 21 } };

const mid = (symbol: EquipmentSymbol) => (EQUIPMENT[symbol].band[0] + EQUIPMENT[symbol].band[1]) / 2;

/** What the file prices as parts of the supplier, such as a cooling tower's pump: named with it while they are few. */
function partsOf(u: SheetUnit): string[] {
  const names = u.values.filter((v) => v.ref.includes(':cost.purchase.')).map((v) => v.ref.slice(v.ref.indexOf(':cost.purchase.') + 15).toLowerCase());
  const parts = names.filter((n) => n !== u.type.toLowerCase());
  return names.length > 1 && parts.length <= 2 ? parts : [];
}

/** Whether a unit takes the agent from the supplier's headers. One the total leaves out, and one whose heat integration
 *  lowers the load, stand on the drawing in a frame of their own with no line to them. */
export const piped = (u: LoopUser) => u.counted && !u.saves;

/** The loop a sheet draws, or, where its run has none and the run beside it does, that loop with nothing on it. */
export function loopHere(sheet: FlowsheetSheet, beside: FlowsheetSheet | null, id: string | null | undefined): { loop: UtilityLoop; gone: boolean } | null {
  const mine = loopOf(sheet, id);
  if (mine) return { loop: mine, gone: false };
  const theirs = beside ? loopOf(beside, id) : undefined;
  if (!theirs) return null;
  const { label, kind, supplier } = theirs;
  return { gone: true, loop: { id: theirs.id, label, kind, supplier, supplierWords: '', words: `No unit draws on the ${label.toLowerCase()} in this run.`, limits: [], load: null, supply: null, return: null, flow: null, closes: false, users: [] } };
}

/** A unit as one run has it on the loop. */
interface Seen {
  unit: SheetUnit;
  symbol: { w: number; h: number; mid: number; k: number };
  lines: string[];
  /** Under its name: why no line runs to it, or that none runs back. */
  words: string[];
  /** No line runs to it. */
  apart: boolean;
  /** The agent comes back from it. */
  returns: boolean;
}
interface Seat {
  id: string;
  /** In the run on the sheet. */
  user: LoopUser | null;
  here: Seen;
  absent: boolean;
  /** In every run it is seated for: the room it takes is the most that any of them needs. */
  runs: Seen[];
}

function seatsOf(sheet: FlowsheetSheet, beside: FlowsheetSheet | null, id: string): Seat[] {
  const runs = [sheet, ...(beside ? [beside] : [])].map((s) => ({ loop: loopOf(s, id), units: new Map(s.units.map((u) => [u.id, u])) }));
  const agent = id.replace(/_/g, ' ');
  const seat = (uid: string): Seat[] => {
    const any = runs.map((r) => r.units.get(uid)).find((u) => u);
    if (!any) return [];
    const seen = runs.map((r): Seen => {
      const unit = r.units.get(uid) ?? any;
      const user = r.loop?.users.find((u) => u.unitId === uid);
      const why = user ? (piped(user) ? null : user.saves ? 'Its exchangers lower the load' : `Outside ${r.loop!.supplier ?? 'the supplier'}’s total`) : r.units.has(uid) ? `No ${agent} in this run` : 'Not in this run';
      const returns = !user || user.returns;
      const words = why ?? (returns ? null : `No ${agent} returns`);
      const { w, h } = EQUIPMENT[unit.symbol];
      return { unit, symbol: { w, h, mid: mid(unit.symbol), k: Math.min(SEAT.w / w, SEAT.h / h, 1.35) }, lines: wrap(unit.type, LINE, 3), words: words ? wrap(words, LINE) : [], apart: !!why, returns };
    });
    return [{ id: uid, user: runs[0].loop?.users.find((u) => u.unitId === uid) ?? null, here: seen[0], absent: !runs[0].units.has(uid), runs: seen }];
  };
  const by = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true });
  const area = (s: Seat) => s.runs.map((r) => r.unit.area ?? '~').sort(by)[0];
  const last = (s: Seat) => Number(s.runs.every((r) => r.apart));
  return [...new Set(runs.flatMap((r) => r.loop?.users.map((u) => u.unitId) ?? []))].flatMap(seat).sort((a, b) => last(a) - last(b) || by(area(a), area(b)) || by(a.id, b.id));
}

/** `beside` is the other run of a comparison, of the same plant. The scope names a loop that at least one of them has. */
export function loopPlan(sheet: FlowsheetSheet, beside: FlowsheetSheet | null, id: string, aspect: number): Plan {
  const seats = seatsOf(sheet, beside, id);
  // Set out once to learn its size, then with the room its words take at that size.
  const d = setOut(sheet, beside, id, seats, aspect, 1.4);
  return setOut(sheet, beside, id, seats, aspect, Math.min(1.75, Math.max(1, 1.04 * Math.max(d.w / SMALL.w, d.h / SMALL.h))));
}

/** The drawing with room for words at the text scale `t`. */
function setOut(sheet: FlowsheetSheet, beside: FlowsheetSheet | null, id: string, seats: Seat[], aspect: number, t: number): Plan {
  const { loop, gone } = loopHere(sheet, beside, id)!;
  const find = (s: FlowsheetSheet | null) => (loop.supplier ? s?.units.find((u) => u.id === loop.supplier) : undefined);
  const maker = find(sheet) ?? find(beside);
  const under = (u: SheetUnit): { lines: string[]; words: string[] } => {
    const parts = partsOf(u);
    return { lines: wrap(u.type, LINE, 3), words: parts.length ? wrap(`With ${parts.join(' and ')}`, LINE) : [] };
  };
  const said = maker ? under(maker) : { lines: [], words: [] };
  const most = Math.max(0, ...[find(sheet), find(beside)].map((u) => (u ? under(u).lines.length + under(u).words.length : 0)));

  // ── the room words take ──
  const foots = (lines: number) => TAG_GAP + (TAG_H + lines * LEADING + 5) * t;
  /** Over a unit: a reading in two lines, clear of the brackets round a selection. */
  const over = 42 * t + 4;
  const top = 20 * t + 6;
  const above = (s: Seat) => Math.max(...s.runs.map((r) => r.symbol.mid * r.symbol.k)) + over;
  const below = (s: Seat) => Math.max(...s.runs.map((r) => (r.symbol.h - r.symbol.mid) * r.symbol.k + foots(r.lines.length + r.words.length) + (r.apart ? 10 : 0)));
  const max = (row: Seat[], of: (s: Seat) => number) => Math.max(0, ...row.map(of));

  // ── the grid that shows largest ──
  const rowsAt = (cols: number) => Array.from({ length: Math.ceil(seats.length / cols) }, (_, r) => seats.slice(r * cols, (r + 1) * cols));
  const heads = (cols: number) => rowsAt(cols).reduce((h, row) => h + max(row, above) + max(row, below) + GAP, 0);
  const wide = (cols: number) => (seats.length ? FIRST + cols * COLUMN - APART + 14 : FIRST + 160);
  // The load stands between the return header and the supplier, on the agent's way back.
  const roof = top + 16 + 96 * t + 12;
  const least = roof + 118 + foots(most) + 12;
  const tall = (cols: number) => Math.max(least, top + heads(cols)) + top;
  let cols = 1;
  let score = 0;
  for (let c = 1; c <= Math.max(1, seats.length); c++) {
    const fits = Math.min(aspect / wide(c), 1 / tall(c));
    if (fits > score * 1.02) [cols, score] = [c, fits];
  }
  const rows = rowsAt(cols);
  const w = wide(cols);

  // ── heights: a stage taller than the drawing gives its rows room, and a lone row stands in the middle of its supplier ──
  const gap = Math.min(44, Math.max(0, (0.92 * w) / aspect - tall(cols)) / (rows.length + 1));
  const span = top + heads(cols) + gap * (rows.length + 1);
  const foot = Math.max(span, least);
  const level: number[] = [];
  let y = top + gap + (foot - span) / 2;
  for (const row of rows) {
    level.push(y + max(row, above));
    y = level[level.length - 1] + max(row, below) + GAP + gap;
  }
  const up = (c: number) => FIRST + c * COLUMN;
  const down = (c: number) => up(c) + IN + SEAT.w + OUT;

  // ── the supplier ──
  const e = maker && EQUIPMENT[maker.symbol];
  const room = foot - 12 - foots(most) - roof;
  const k = e ? Math.min(MAKER / e.w, room / e.h, 2.4) : 1;
  const own: Box = { x: 0, y: 0, w: e ? e.w * k : MAKER, h: e ? e.h * k : 90 };
  own.x = LEFT + (MAKER - own.w) / 2;
  own.y = roof + Math.max(0, room - own.h) / 2;
  const out: Pt = { x: own.x + own.w, y: own.y + (maker ? mid(maker.symbol) * k : own.h / 2) };
  const crown = maker ? (CROWN[maker.symbol] ?? { x: e!.w / 2, y: 4 }) : null;
  const drop: Pt = { x: own.x + (crown ? crown.x * k : own.w / 2), y: own.y + (crown ? crown.y * k : 0) };

  // ── the units ──
  const nodes: PlanNode[] = [];
  const stand = (unit: SheetUnit, box: Box, body: Box, scale: number, lines: string[], user: LoopSeat) => nodes.push({ id: `unit:${unit.id}`, kind: 'unit', ref: `unit:${unit.id}`, unit, label: unit.id, box, body, scale, lines, user });
  if (maker) stand(maker, { x: LEFT, y: own.y - 4, w: MAKER, h: own.h + foots(said.lines.length + said.words.length) + 4 }, own, k, said.lines, { loop: id, role: 'supplier', words: said.words, counted: true });
  const place = new Map<Seat, { c: number; r: number; body: Box }>();
  rows.forEach((row, r) =>
    row.forEach((s, c) => {
      const { unit, symbol, lines, words, apart } = s.here;
      const [bw, bh] = [symbol.w * symbol.k, symbol.h * symbol.k];
      const body: Box = { x: up(c) + IN + (SEAT.w - bw) / 2, y: level[r] - symbol.mid * symbol.k, w: bw, h: bh };
      place.set(s, { c, r, body });
      const [head, tail] = [above(s) - 2, below(s) - 2];
      stand(unit, { x: up(c) + 10, y: level[r] - head, w: down(c) - up(c) - 20, h: head + tail }, body, symbol.k, lines, { loop: id, role: 'user', words, counted: !apart, ...(s.absent ? { absent: true } : {}) });
    }),
  );

  // ── the lines ──
  // A header is cut where a branch leaves or joins it, and a branch bends out of it there. So a branch runs between two
  // points of its own seat, and nothing another unit does moves either.
  const pipes: PlanPipe[] = [];
  const on = seats.filter((s) => !s.here.apart);
  const back = (users: Seat[]) => users.filter((s) => s.here.returns);
  const lay = (name: string, side: LoopLine['side'], users: Seat[], points: Pt[], to: { from?: string; to?: string } = {}, branch?: LoopLine['branch']) => {
    // A run that carries one unit's agent is that unit's own; one that carries more is the header's.
    const one = users.length === 1 && (branch || on.length > 1) ? users[0].user : null;
    const ref = one ? (one.flow?.ref ?? one.duty.ref) : ((side === 'supply' ? loop.supply : loop.return)?.ref ?? `loop:${id}`);
    const line: LoopLine = { ref, side, users: users.map((s) => s.id), ...(branch ? { branch } : {}) };
    pipes.push({ id: name, streams: [], from: to.from ?? '', to: to.to ?? '', points, returns: side === 'return', main: !branch && users.length > 1, line });
  };
  const column = (c: number) => on.filter((s) => place.get(s)!.c === c);
  const used = Array.from({ length: cols }, (_, c) => c).filter((c) => column(c).length);
  const after = (c: number) => used.filter((x) => x >= c).flatMap(column);
  const home = maker ? `unit:${maker.id}` : '';
  used.forEach((c, i) => {
    // From the foot up: the supply passes the lowest unit of a column first.
    const mine = column(c).reverse();
    const at = (s: Seat) => ({ id: `unit:${s.id}`, y: level[place.get(s)!.r], left: place.get(s)!.body.x, right: place.get(s)!.body.x + place.get(s)!.body.w });
    const elbow = { x: LEFT + MAKER + 24, y: foot };
    const start: Pt[] = i === 0 ? [out, { x: elbow.x, y: out.y }, elbow] : [{ x: up(used[i - 1]) - TAP, y: foot }];
    let from: Pt[] = [{ x: up(c) - TAP, y: foot }, { x: up(c), y: foot }];
    lay(`line:supply:${c}`, 'supply', after(c), [...start, from[0]], { from: i === 0 ? home : '' });
    mine.forEach((s, n) => {
      const { id: node, y, left, right } = at(s);
      const r = place.get(s)!.r;
      const riser = { x: up(c), y: y + TAP };
      lay(`line:supply:${c}:${r}`, 'supply', mine.slice(n), [...from, riser]);
      lay(`branch:supply:${s.id}`, 'supply', [s], [riser, { x: up(c), y }, { x: left, y }], { to: node }, { unit: s.id, riser, port: { x: left, y } });
      from = [riser];
      const join = { x: down(c), y: y - TAP };
      if (s.here.returns) lay(`branch:return:${s.id}`, 'return', [s], [{ x: right, y }, { x: down(c), y }, join], { from: node }, { unit: s.id, riser: join, port: { x: right, y } });
      const [so, next] = [back(mine.slice(0, n + 1)), mine[n + 1]];
      if (so.length) lay(`line:return:${c}:${r}`, 'return', so, next ? [join, { x: down(c), y: at(next).y - TAP }] : [join, { x: down(c), y: top }, { x: down(c) - TAP, y: top }]);
    });
    const rest = back(after(c));
    if (rest.length) lay(`line:return:${c}`, 'return', rest, [{ x: down(c) - TAP, y: top }, ...(i === 0 ? [{ x: drop.x, y: top }, drop] : [{ x: down(used[i - 1]) - TAP, y: top }])], { to: i === 0 ? home : '' });
  });

  const scene: LoopScene = {
    loop,
    gone,
    supply: { x: LEFT + MAKER + 36, y: foot },
    back: { x: drop.x + 14, y: top },
    load: { x: drop.x + 14, y: top + 16, w: FIRST - drop.x - 24 },
    note: { x: w - 10, y: foot },
    source: maker ? null : own,
  };
  return { key: `loop:${id}`, scope: { area: null, grouped: true, loop: id }, nodes, pipes, frames: [], loop: scene, words: LOOP_WORDS, w, h: foot + top };
}

/** The text scale a loop's words grow to. Each takes its place in turn, so the ones with no room wait for a closer view;
 *  smaller than this the drawing is a picture, and its words shrink with it. */
const LOOP_WORDS = 3.56;
