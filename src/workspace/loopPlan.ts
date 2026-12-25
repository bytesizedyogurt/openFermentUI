// One utility loop as a drawing: its supplier large at the left, a supply header along the foot, a riser at the left of
// every column of users, a riser at their right that brings the agent back, and a return header over the top. Set out
// so, no line crosses another. The file writes a duty on each unit and holds no pipe, so every line here stands for a
// value: the headers for the loop's supply and return, a branch for what one unit draws.
import type { FlowsheetSheet, LoopUser, SheetUnit, UtilityLoop } from '@/lib/sheet';
import { EQUIPMENT, type EquipmentSymbol } from './Equipment';
import type { Box, Pt } from './layout';
import type { LoopLine, LoopScene, LoopSeat, Plan, PlanNode, PlanPipe } from './plan';
import { LEADING, wrap } from './text';

/** The text scale the drawing leaves room for. */
const T = 1.5;
/** The room a user's equipment stands in, and the supplier's largest height. */
const SEAT = { w: 172, h: 128 };
const TALL = 350;
/** From a branch's riser to the unit, wide enough for its flow, and from the unit to the return riser. */
const IN = 118;
const OUT = 66;
/** Between one column's return riser and the next one's supply riser. */
const APART = 36;
/** From the supplier to the first riser, where the supply is named. */
const NAMED = 236;
const TAG = 12 + 20 * T;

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

interface Seat {
  user: LoopUser;
  unit: SheetUnit;
  k: number;
  lines: string[];
  words: string[];
}

export function loopPlan(sheet: FlowsheetSheet, loop: UtilityLoop, aspect: number): Plan {
  const unitOf = new Map(sheet.units.map((u) => [u.id, u]));
  const seat = (user: LoopUser): Seat[] => {
    const unit = unitOf.get(user.unitId);
    if (!unit) return [];
    const e = EQUIPMENT[unit.symbol];
    return [{ user, unit, k: Math.min(SEAT.w / e.w, SEAT.h / e.h, 1.35), lines: wrap(unit.type, 24), words: piped(user) ? [] : [user.saves ? 'Its exchangers lower the load' : `Outside ${loop.supplier ?? 'the supplier'}’s total`] }];
  };
  const counted = loop.users.filter(piped).flatMap(seat);
  const others = loop.users.filter((u) => !piped(u)).flatMap(seat);
  const seats = [...counted, ...others];
  const supplier = loop.supplier ? unitOf.get(loop.supplier) : undefined;
  const parts = supplier ? partsOf(supplier) : [];
  const under = supplier ? [...wrap(supplier.type, 24), ...(parts.length ? wrap(`With ${parts.join(' and ')}`, 26) : [])] : [];

  // ── the grid that shows largest ──
  const above = (s: Seat) => mid(s.unit.symbol) * s.k + 34 * T;
  const below = (s: Seat) => (EQUIPMENT[s.unit.symbol].h - mid(s.unit.symbol)) * s.k + TAG + (s.lines.length + s.words.length) * LEADING * T + (piped(s.user) ? 0 : 26);
  const rowsAt = (cols: number) => Array.from({ length: Math.ceil(seats.length / cols) }, (_, r) => seats.slice(r * cols, (r + 1) * cols));
  const colW = IN + SEAT.w + OUT + APART;
  const top = 34 * T;
  const heads = (cols: number) => rowsAt(cols).reduce((h, row) => h + Math.max(...row.map(above)) + Math.max(...row.map(below)), 0);
  const e = supplier && EQUIPMENT[supplier.symbol];
  const least = (e ? 230 : 120) + TAG + under.length * LEADING * T + 110;
  let cols = 1;
  let score = -1;
  for (let c = 1; c <= Math.max(1, seats.length); c++) {
    const rows = Math.ceil(seats.length / c);
    // The legend stands in the lower right corner, so a grid that fills it is drawn smaller.
    const full = seats.length % c === 0 ? 0.8 : 1;
    const s = full * Math.min(aspect / (300 + NAMED + c * colW - APART), 1 / (top + 40 + Math.max(least, heads(c) + (rows - 1) * 22)));
    if (s > score * 1.02) [cols, score] = [c, s];
  }
  const rows = rowsAt(cols);

  // ── heights, spread to the stage's shape ──
  const tall = Math.max(least, heads(cols) + (rows.length - 1) * 22);
  const wide = 300 + NAMED + cols * colW - APART;
  const spare = Math.max(0, wide / aspect - (top + 40 + tall));
  const gap = 22 + Math.min(60, rows.length ? spare / (rows.length + 1) : 0);
  const level: number[] = [];
  let y = top + 18 + (gap - 22);
  for (const row of rows) {
    level.push(y + Math.max(...row.map(above)));
    y = level[level.length - 1] + Math.max(...row.map(below)) + gap;
  }
  const foot = Math.max(y - gap + 26, top + least + 18);
  const k = e ? Math.min(TALL / e.h, 2.4, (foot - top - 110 - TAG - under.length * LEADING * T) / e.h) : 0;
  const own: Box = { x: 14, y: 0, w: e ? e.w * k : 230, h: e ? e.h * k : 110 };
  own.y = foot - TAG - under.length * LEADING * T - own.h + 8;
  const out: Pt = { x: own.x + own.w, y: own.y + (supplier ? mid(supplier.symbol) * k : own.h / 2) };
  const crown = supplier ? (CROWN[supplier.symbol] ?? { x: e!.w / 2, y: 4 }) : null;
  const drop: Pt = { x: own.x + (crown ? crown.x * k : own.w / 2), y: own.y + (crown ? crown.y * k : 0) };
  // A stage wider than the drawing gives its width to the branches.
  const room = seats.length ? Math.min(60, Math.max(0, ((foot + 20) * aspect - wide) / (cols * 3))) : 0;
  const first = own.x + own.w + NAMED + room;
  const step = colW + 3 * room;
  const riser = (c: number) => first + c * step;
  const back = (c: number) => riser(c) + IN + SEAT.w + OUT + 2 * room;
  const middle = (c: number) => riser(c) + IN + room + SEAT.w / 2;

  // ── the units ──
  const nodes: PlanNode[] = [];
  const stand = (u: SheetUnit, body: Box, scale: number, lines: string[], user: LoopSeat) => {
    const foot = TAG + (lines.length + user.words.length) * LEADING * T;
    nodes.push({ id: `unit:${u.id}`, kind: 'unit', ref: `unit:${u.id}`, unit: u, label: u.id, body, box: { ...body, h: body.h + foot }, scale, lines, user });
  };
  if (supplier) stand(supplier, own, k, wrap(supplier.type, 24), { loop: loop.id, role: 'supplier', words: under.slice(wrap(supplier.type, 24).length), counted: true });
  const place = new Map<Seat, { c: number; r: number; body: Box }>();
  rows.forEach((row, r) =>
    row.forEach((s, c) => {
      const box = EQUIPMENT[s.unit.symbol];
      const body: Box = { x: middle(c) - (box.w * s.k) / 2, y: level[r] - mid(s.unit.symbol) * s.k, w: box.w * s.k, h: box.h * s.k };
      place.set(s, { c, r, body });
      stand(s.unit, body, s.k, s.lines, { loop: loop.id, role: 'user', words: s.words, counted: piped(s.user) });
    }),
  );

  // ── the lines ──
  const pipes: PlanPipe[] = [];
  const joins: LoopScene['joins'] = [];
  const draw = (side: LoopLine['side'], users: Seat[], points: Pt[]) => {
    // A run that carries one unit's agent is that unit's own; one that carries more is the header's.
    const one = users.length === 1 && counted.length > 1 ? users[0].user : null;
    const ref = one ? (one.flow?.ref ?? one.duty.ref) : ((side === 'supply' ? loop.supply : loop.return)?.ref ?? `loop:${loop.id}`);
    const line: LoopLine = { ref, side, users: users.map((s) => s.user.unitId) };
    const end = (p: Pt) => nodes.find((n) => Math.abs(p.y - n.body.y) <= n.body.h + 1 && p.y >= n.body.y - 1 && p.x >= n.body.x - 1 && p.x <= n.body.x + n.body.w + 1)?.id ?? '';
    pipes.push({ id: `line:${side}:${pipes.length}`, streams: [], from: end(points[0]), to: end(points[points.length - 1]), points, returns: side === 'return', main: users.length > 1, line });
  };
  const column = (c: number) => counted.filter((s) => place.get(s)!.c === c);
  const columns = Array.from({ length: cols }, (_, c) => c).filter((c) => column(c).length);
  const from = (c: number) => columns.filter((x) => x >= c).flatMap(column);
  columns.forEach((c, i) => {
    const mine = column(c);
    const [up, down, foots] = [riser(c), back(c), i === columns.length - 1];
    const at = (s: Seat) => ({ y: level[place.get(s)!.r], left: place.get(s)!.body.x, right: place.get(s)!.body.x + place.get(s)!.body.w });
    // The supply comes along the foot and climbs past the column's lowest unit first.
    const start: Pt[] = i === 0 ? [out, { x: own.x + own.w + 30, y: out.y }, { x: own.x + own.w + 30, y: foot }] : [{ x: riser(columns[i - 1]), y: foot }];
    const corner = { x: up, y: foot };
    if (!foots) {
      draw('supply', from(c), [...start, corner]);
      joins.push({ at: corner, side: 'supply' });
    }
    let path: Pt[] = foots ? [...start, corner] : [corner];
    for (let n = mine.length - 1; n >= 0; n--) {
      const s = at(mine[n]);
      const turn = { x: up, y: s.y };
      if (n > 0) {
        draw('supply', mine.slice(0, n + 1), [...path, turn]);
        draw('supply', [mine[n]], [turn, { x: s.left, y: s.y }]);
        joins.push({ at: turn, side: 'supply' });
        path = [turn];
      } else draw('supply', [mine[0]], [...path, turn, { x: s.left, y: s.y }]);
    }
    // The return climbs at the right and runs home over the top.
    const lip = { x: down, y: top };
    const home: Pt[] = i === 0 ? [{ x: drop.x, y: top }, drop] : [{ x: back(columns[i - 1]), y: top }];
    path = [];
    for (let n = mine.length - 1; n >= 0; n--) {
      const s = at(mine[n]);
      const turn = { x: down, y: s.y };
      const next = n > 0 ? { x: down, y: at(mine[n - 1]).y } : lip;
      const own = [{ x: s.right, y: s.y }, turn];
      const on = n === 0 && foots ? [next, ...home] : [next];
      if (n === mine.length - 1) draw('return', [mine[n]], [...own, ...on]);
      else {
        draw('return', [mine[n]], own);
        joins.push({ at: turn, side: 'return' });
        draw('return', mine.slice(n), [turn, ...on]);
      }
    }
    if (!foots) {
      joins.push({ at: lip, side: 'return' });
      draw('return', from(c), [lip, ...home]);
    }
  });

  const w = seats.length ? back(cols - 1) + 14 : own.x + own.w + 260;
  const scene: LoopScene = {
    loop,
    joins,
    supply: { x: own.x + own.w + 46, y: foot },
    back: { x: columns.length ? (drop.x + back(columns[columns.length - 1])) / 2 : drop.x, y: top },
    load: { at: { x: drop.x + 58, y: Math.max(top + 62, Math.min(drop.y - 74, own.y - 52)) }, to: { x: drop.x, y: Math.max(top + 74, drop.y - 40) } },
    source: supplier ? null : own,
  };
  return { key: `loop:${loop.id}`, scope: { area: null, grouped: true, loop: loop.id }, nodes, pipes, frames: [], loop: scene, words: T * 1.06, w, h: foot + 16 };
}
