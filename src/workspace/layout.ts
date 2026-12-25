// The sheet's drawing geometry: where equipment stands and how pipes run.
//
// Pure functions of a graph and the sizes of its symbols: no reading, no value
// of a stream moves anything here, so a lens, a run or a selection never
// changes a route. Two routines draw every sheet:
//
//   layered()   one area (or a small plant): units in columns along the flow,
//               pipes at right angles, each vertical run on a track of its own,
//               a stream that closes a recycle carried back over the top.
//   corridors() a plant of several areas: frames on a grid, the pipes between
//               them in the corridors the frames leave.
//
// A position has no physical meaning; it is a drawing.

export interface Pt {
  x: number;
  y: number;
}
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface LayoutNode {
  id: string;
  w: number;
  h: number;
  /** The part of its height, from its top, where pipes may meet it. */
  band: [number, number];
  /** Held to the drawing's left or right edge: a link to another area. */
  edge?: 'left' | 'right';
  /** A name at the end of a pipe, a feed or a product: it takes no unit's place in a column. */
  stub?: boolean;
  /** Room kept clear above it, for a reading. */
  head?: number;
  /** How far inside its box, on each side, pipes meet it. */
  inset?: number;
}
export interface LayoutEdge {
  id: string;
  from: string;
  to: string;
  /** Drawn as straight as the rest allows: the main route. */
  main?: boolean;
}
export interface Route {
  id: string;
  points: Pt[];
  /** It closes a recycle in this drawing: it runs against the columns. */
  back: boolean;
}
export interface Layout {
  boxes: Map<string, Box>;
  routes: Map<string, Route>;
  w: number;
  h: number;
}

const TRACK = 13;
/** A step in a pipe shorter than this reads as a break. */
const STEP = 24;
const PORT_GAP = 13;
const ROW_GAP = 30;
/** Between groups of units that nothing joins. */
const GROUP_GAP = 64;
const COL_GAP = 46;
const LANE = 16;

interface Item {
  id: string;
  node: LayoutNode | null;
  layer: number;
  order: number;
  h: number;
  y: number;
}
interface Seg {
  edge: LayoutEdge;
  a: Item;
  b: Item;
  ya: number;
  yb: number;
  x: number;
}

/** The edges that close a cycle, by a depth-first walk from the nodes nothing feeds, in the order given. */
export function closing(nodes: string[], edges: { id: string; from: string; to: string }[]): Set<string> {
  const out = new Map<string, { id: string; to: string }[]>(nodes.map((n) => [n, []]));
  const fed = new Set<string>();
  for (const e of edges) {
    out.get(e.from)?.push({ id: e.id, to: e.to });
    if (e.from !== e.to) fed.add(e.to);
  }
  const state = new Map<string, 1 | 2>();
  const back = new Set<string>();
  const walk = (start: string) => {
    if (state.has(start)) return;
    const stack: { n: string; i: number }[] = [{ n: start, i: 0 }];
    state.set(start, 1);
    while (stack.length) {
      const top = stack[stack.length - 1];
      const next = out.get(top.n)?.[top.i++];
      if (!next) {
        state.set(top.n, 2);
        stack.pop();
      } else if (state.get(next.to) === 1) back.add(next.id);
      else if (!state.has(next.to)) {
        state.set(next.to, 1);
        stack.push({ n: next.to, i: 0 });
      }
    }
  };
  for (const n of nodes) if (!fed.has(n)) walk(n);
  for (const n of nodes) walk(n);
  return back;
}

/** Positions in a fixed order, each `sep` from the one above, nearest to where each wants to be (pool adjacent violators). */
function settle(want: number[], weight: number[], sep: number[]): number[] {
  const offset: number[] = [];
  let acc = 0;
  for (let i = 0; i < want.length; i++) {
    offset.push(acc);
    acc += sep[i] ?? 0;
  }
  const blocks: { sum: number; w: number; n: number }[] = [];
  for (let i = 0; i < want.length; i++) {
    blocks.push({ sum: (want[i] - offset[i]) * weight[i], w: weight[i], n: 1 });
    while (blocks.length > 1) {
      const b = blocks[blocks.length - 1];
      const a = blocks[blocks.length - 2];
      if (a.sum / a.w <= b.sum / b.w) break;
      blocks.splice(-2, 2, { sum: a.sum + b.sum, w: a.w + b.w, n: a.n + b.n });
    }
  }
  const out: number[] = [];
  for (const b of blocks) for (let k = 0; k < b.n; k++) out.push(b.sum / b.w + offset[out.length]);
  return out;
}

/** Give each interval the lowest track no overlapping interval holds; returns the track of each and how many there are. */
function tracks(spans: { lo: number; hi: number; key: number }[], clear = 6): { of: number[]; count: number } {
  const order = spans.map((_, i) => i).sort((a, b) => spans[a].key - spans[b].key || spans[a].lo - spans[b].lo);
  const held: { lo: number; hi: number }[][] = [];
  const of = new Array<number>(spans.length).fill(0);
  for (const i of order) {
    const s = spans[i];
    let t = held.findIndex((l) => l.every((o) => s.hi + clear < o.lo || s.lo - clear > o.hi));
    if (t < 0) t = held.push([]) - 1;
    held[t].push(s);
    of[i] = t;
  }
  return { of, count: held.length };
}

/** A vertical run between two columns, with the heights at which its pipe comes from the left and leaves to the right. */
type Run = { lo: number; hi: number; key: number; left: number[]; right: number[]; set: (t: number) => void };

/**
 * A track for each run between two columns. Runs stand in the order that crosses fewest pipes, and one that would cross
 * another from a shared track, or run along its line, takes a track of its own.
 */
function turns(runs: Run[], clear = 6): { of: number[]; count: number } {
  const within = (y: number, r: Run) => y > r.lo + 0.5 && y < r.hi - 0.5;
  const cost = (a: Run, b: Run) =>
    a.right.filter((y) => within(y, b)).length + b.left.filter((y) => within(y, a)).length
    + 3 * a.right.filter((y) => b.left.some((z) => Math.abs(y - z) < 4)).length;
  const order = runs.map((_, i) => i).sort((a, b) => runs[a].key - runs[b].key || runs[a].lo - runs[b].lo);
  for (let moved = true; moved; ) {
    moved = false;
    for (let i = 1; i < order.length; i++) {
      const [a, b] = [runs[order[i - 1]], runs[order[i]]];
      if (cost(b, a) < cost(a, b)) {
        [order[i - 1], order[i]] = [order[i], order[i - 1]];
        moved = true;
      }
    }
  }
  const of = new Array<number>(runs.length).fill(0);
  order.forEach((q, i) => {
    for (const p of order.slice(0, i)) {
      const [a, b] = [runs[p], runs[q]];
      if ((b.hi + clear >= a.lo && b.lo - clear <= a.hi) || cost(a, b) !== cost(b, a)) of[q] = Math.max(of[q], of[p] + 1);
    }
  });
  return { of, count: Math.max(-1, ...of) + 1 };
}

const crossings = (pairs: [number, number][]): number => {
  let n = 0;
  for (let i = 0; i < pairs.length; i++)
    for (let j = i + 1; j < pairs.length; j++) if ((pairs[i][0] - pairs[j][0]) * (pairs[i][1] - pairs[j][1]) < 0) n++;
  return n;
};

/** Drop points a straight run passes through and points repeated. */
export function tidy(points: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of points) {
    const a = out[out.length - 1];
    if (a && Math.abs(a.x - p.x) < 0.01 && Math.abs(a.y - p.y) < 0.01) continue;
    const b = out[out.length - 2];
    if (a && b && ((Math.abs(a.x - b.x) < 0.01 && Math.abs(a.x - p.x) < 0.01) || (Math.abs(a.y - b.y) < 0.01 && Math.abs(a.y - p.y) < 0.01)))
      out.pop();
    out.push(p);
  }
  return out;
}

/**
 * One drawing. Units that pipes join form a group with columns of its own, and the groups are set out together in
 * the shape nearest `aspect`. `ported` keeps every group that reaches the drawing's edges in one stack with nothing beside
 * it, so its ties run out to the edge past nothing.
 */
export function layered(nodes: LayoutNode[], edges: LayoutEdge[], opts: { aspect: number; ported?: boolean }): Layout {
  const root = new Map(nodes.map((n) => [n.id, n.id]));
  const find = (id: string): string => {
    let r = id;
    while (root.get(r) !== r) r = root.get(r)!;
    root.set(id, r);
    return r;
  };
  for (const e of edges) if (root.has(e.from) && root.has(e.to)) root.set(find(e.from), find(e.to));
  const tied = opts.ported ? nodes.filter((n) => n.edge) : [];
  for (const n of tied) root.set(find(n.id), find(tied[0].id));
  const groups = new Map<string, LayoutNode[]>();
  for (const n of nodes) groups.set(find(n.id), [...(groups.get(find(n.id)) ?? []), n]);
  const laid = [...groups.values()].map((g) => columns(g, edges));
  if (laid.length === 1) return laid[0];
  // The stack with ties keeps both sides clear for them, and the rest stands under it.
  const first = tied.length ? [...groups.keys()].indexOf(find(tied[0].id)) : -1;
  const below = pack(laid.filter((_, i) => i !== first), opts.aspect);
  const at = first < 0 ? below : laid.map((_, i) => (i === first ? { x: 0, y: 0 } : { x: below[i > first ? i - 1 : i].x, y: below[i > first ? i - 1 : i].y + laid[first].h + GROUP_GAP }));
  const out: Layout = { boxes: new Map(), routes: new Map(), w: 0, h: 0 };
  laid.forEach((l, i) => {
    const { x, y } = at[i];
    for (const [id, b] of l.boxes) out.boxes.set(id, { ...b, x: b.x + x, y: b.y + y });
    for (const [id, r] of l.routes) out.routes.set(id, { ...r, points: r.points.map((p) => ({ x: p.x + x, y: p.y + y })) });
    out.w = Math.max(out.w, x + l.w);
    out.h = Math.max(out.h, y + l.h);
  });
  return out;
}

/** Places for boxes in rows, the tallest first, a short one standing under another where the row has the height; of the widths tried, the one that shows largest in a window of shape `aspect`. */
function pack(boxes: { w: number; h: number }[], aspect: number): Pt[] {
  const order = boxes.map((_, i) => i).sort((a, b) => boxes[b].h - boxes[a].h || boxes[b].w - boxes[a].w || a - b);
  const least = Math.max(...boxes.map((b) => b.w));
  const most = boxes.reduce((n, b) => n + b.w + GROUP_GAP, 0);
  let best: Pt[] = [];
  let score = -1;
  for (let step = 0; step <= 40; step++) {
    const wide = least + ((most - least) * step) / 40;
    const at: Pt[] = new Array(boxes.length);
    let stacks: { x: number; w: number; y: number }[] = [];
    let top = 0;
    let tall = 0;
    let x = 0;
    let w = 0;
    for (const i of order) {
      const b = boxes[i];
      const under = stacks.find((s) => b.w <= s.w && s.y + b.h <= top + tall);
      if (under) {
        at[i] = { x: under.x + (under.w - b.w) / 2, y: under.y };
        under.y += b.h + GROUP_GAP;
        continue;
      }
      if (x && x + b.w > wide) {
        top += tall + GROUP_GAP;
        [x, tall, stacks] = [0, 0, []];
      }
      tall = Math.max(tall, b.h);
      at[i] = { x, y: top };
      stacks.push({ x, w: b.w, y: top + b.h + GROUP_GAP });
      w = Math.max(w, x + b.w);
      x += b.w + GROUP_GAP;
    }
    const s = Math.min(aspect / w, 1 / (top + tall));
    if (s > score * 1.001) [score, best] = [s, at];
  }
  return best;
}

function columns(nodes: LayoutNode[], edgesIn: LayoutEdge[]): Layout {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const edges = edgesIn.filter((e) => byId.has(e.from) && byId.has(e.to));
  const back = closing(
    [...nodes].sort((a, b) => Number(b.edge === 'left') - Number(a.edge === 'left')).map((n) => n.id),
    edges,
  );
  const fwd = edges.filter((e) => !back.has(e.id) && e.from !== e.to);
  // ── columns ──
  const layer = new Map<string, number>(nodes.map((n) => [n.id, 0]));
  for (let pass = 0; pass < nodes.length; pass++) {
    let moved = false;
    for (const e of fwd) {
      const at = layer.get(e.from)! + 1;
      if (layer.get(e.to)! < at) {
        layer.set(e.to, at);
        moved = true;
      }
    }
    if (!moved) break;
  }
  const outs = new Map<string, LayoutEdge[]>();
  const ins = new Map<string, LayoutEdge[]>();
  for (const e of fwd) {
    outs.set(e.from, [...(outs.get(e.from) ?? []), e]);
    ins.set(e.to, [...(ins.get(e.to) ?? []), e]);
  }
  // A node nothing feeds stands beside what it feeds.
  for (const n of nodes)
    if (n.edge !== 'left' && !ins.has(n.id) && outs.has(n.id)) layer.set(n.id, Math.max(0, Math.min(...outs.get(n.id)!.map((e) => layer.get(e.to)!)) - 1));
  const leftPinned = nodes.some((n) => n.edge === 'left');
  if (leftPinned) for (const n of nodes) if (n.edge !== 'left' && !n.stub) layer.set(n.id, Math.max(1, layer.get(n.id)!));
  let last = Math.max(0, ...nodes.filter((n) => n.edge !== 'right').map((n) => layer.get(n.id)!));
  if (nodes.some((n) => n.edge === 'right')) last++;
  for (const n of nodes) if (n.edge === 'right') layer.set(n.id, last);
  const lost = [...layer.values()];
  const used = [...new Set(lost)].sort((a, b) => a - b);
  for (const [id, l] of layer) layer.set(id, used.indexOf(l));
  last = used.length - 1;

  // ── items a column holds: nodes, and the bends of long pipes ──
  const cols: Item[][] = Array.from({ length: last + 1 }, () => []);
  const items = new Map<string, Item>();
  const add = (id: string, node: LayoutNode | null, l: number, h: number) => {
    const it: Item = { id, node, layer: l, order: cols[l].length, h, y: 0 };
    cols[l].push(it);
    items.set(id, it);
    return it;
  };
  for (const n of nodes) add(n.id, n, layer.get(n.id)!, n.h);
  const segs: Seg[] = [];
  const chain = new Map<string, Seg[]>();
  for (const e of fwd) {
    let a = items.get(e.from)!;
    const end = items.get(e.to)!;
    const mine: Seg[] = [];
    for (let l = a.layer + 1; l < end.layer; l++) {
      const d = add(`${e.id}@${l}`, null, l, 6);
      mine.push({ edge: e, a, b: d, ya: 0, yb: 0, x: 0 });
      a = d;
    }
    mine.push({ edge: e, a, b: end, ya: 0, yb: 0, x: 0 });
    chain.set(e.id, mine);
    segs.push(...mine);
  }
  const segIn = new Map<Item, Seg[]>();
  const segOut = new Map<Item, Seg[]>();
  for (const s of segs) {
    segIn.set(s.b, [...(segIn.get(s.b) ?? []), s]);
    segOut.set(s.a, [...(segOut.get(s.a) ?? []), s]);
  }
  // ── order in each column: fewest crossings found over the sweeps ──
  const bySource = cols.map((_, l) => segs.filter((s) => s.a.layer === l));
  const total = () => bySource.reduce((n, list) => n + crossings(list.map((s) => [s.a.order, s.b.order])), 0);
  const reorder = (col: Item[]) => col.forEach((it, i) => (it.order = i));
  let best = Infinity;
  let kept = cols.map((c) => [...c]);
  for (let sweep = 0; sweep < 28 && best > 0; sweep++) {
    const down = sweep % 2 === 0;
    for (let k = 0; k <= last; k++) {
      const col = cols[down ? k : last - k];
      const near = (it: Item) => {
        const l = (down ? segIn.get(it)?.map((s) => s.a.order) : segOut.get(it)?.map((s) => s.b.order)) ?? [];
        return l.length ? l.reduce((x, y) => x + y, 0) / l.length : it.order;
      };
      const at = new Map(col.map((it) => [it, near(it)]));
      col.sort((a, b) => at.get(a)! - at.get(b)! || a.order - b.order);
      reorder(col);
      for (let turn = 0; turn < 3; turn++)
        for (let i = 0; i + 1 < col.length; i++) {
          const here = () => [col[i], col[i + 1]].reduce((n, it) => {
              const other = it === col[i] ? col[i + 1] : col[i];
              const pairs = (l: Map<Item, Seg[]>, end: 'a' | 'b') =>
                (l.get(it) ?? []).reduce((m, s) => m + (l.get(other) ?? []).filter((o) => (s[end].order - o[end].order) * (it.order - other.order) < 0).length, 0);
              return n + pairs(segIn, 'a') + pairs(segOut, 'b');
            }, 0);
          const before = here();
          [col[i], col[i + 1]] = [col[i + 1], col[i]];
          reorder(col);
          if (here() >= before) {
            [col[i], col[i + 1]] = [col[i + 1], col[i]];
            reorder(col);
          }
        }
    }
    const now = total();
    if (now < best) {
      best = now;
      kept = cols.map((c) => [...c]);
    }
  }
  kept.forEach((c, l) => {
    cols[l] = c;
    reorder(c);
  });

  // ── heights: each item near what it joins, the main route straightest ──
  /** Whether a bend passes between two units: the lower one's reading still needs its room. */
  const between = (a: Item, b: Item) => !a.node && !!b.node?.head && !!cols[a.layer][a.order - 1]?.node?.head;
  const gapOf = (a: Item, b: Item) => between(a, b) ? 16 + b.node!.head! : (a.node && b.node ? (a.node.stub && b.node.stub ? 16 : ROW_GAP) + (b.node.head ?? 0) : a.node || b.node ? 16 : 10);
  for (const col of cols) {
    let y = 0;
    col.forEach((it, i) => {
      if (i) y += gapOf(col[i - 1], it);
      it.y = y;
      y += it.h;
    });
  }
  const mid = (it: Item) => (it.node ? it.y + (it.node.band[0] + it.node.band[1]) / 2 : it.y + it.h / 2);
  const midOff = (it: Item) => mid(it) - it.y;
  for (let sweep = 0; sweep < 40; sweep++) {
    const down = sweep % 2 === 0;
    for (let k = 0; k <= last; k++) {
      const col = cols[down ? k : last - k];
      const want: number[] = [];
      const weight: number[] = [];
      for (const it of col) {
        const pulls: { y: number; w: number }[] = [];
        const w = (s: Seg, far: Item) => (s.edge.main ? 12 : 1) * (it.node || far.node ? 1 : 6);
        for (const s of segIn.get(it) ?? []) pulls.push({ y: mid(s.a), w: w(s, s.a) * (down ? 1 : 0.4) });
        for (const s of segOut.get(it) ?? []) pulls.push({ y: mid(s.b), w: w(s, s.b) * (down ? 0.4 : 1) });
        const sum = pulls.reduce((n, p) => n + p.w, 0);
        want.push((sum ? pulls.reduce((n, p) => n + p.y * p.w, 0) / sum : mid(it)) - midOff(it));
        weight.push(sum ? Math.max(1, sum) : 0.05);
      }
      const sep = col.map((it, i) => (i + 1 < col.length ? it.h + gapOf(it, col[i + 1]) : 0));
      settle(want, weight, sep).forEach((y, i) => (col[i].y = y));
    }
  }

  // A long pipe's bends brought to one height where every column has the room.
  /** The heights a bend may stand at between its neighbours. */
  const span = (it: Item): [number, number] => {
    const col = cols[it.layer];
    const above = col[it.order - 1];
    const below = col[it.order + 1];
    return [above ? above.y + above.h + gapOf(above, it) - 6 : -Infinity, below ? below.y - gapOf(it, below) + 6 - it.h : Infinity];
  };
  /** The height nearest `y` that every one of these bends may take, or null where they share none. */
  const shared = (list: Item[], y: number): number | null => {
    const [lo, hi] = list.map(span).reduce(([a, b], [c, d]) => [Math.max(a, c), Math.min(b, d)], [-Infinity, Infinity]);
    return lo <= hi ? Math.min(hi, Math.max(lo, y)) : null;
  };
  for (let pass = 0; pass < 3; pass++)
    for (const list of [...chain.values()].sort((a, b) => b.length - a.length)) {
      const bends = list.slice(0, -1).map((s) => s.b);
      if (!bends.length) continue;
      const ends = [mid(list[0].a), mid(list[list.length - 1].b)].map((y) => y - 3);
      const tries = [...ends, ...bends.map((b) => b.y)];
      const score = (y: number) => tries.reduce((n, t) => n + Math.abs(t - y), 0);
      const y = tries.map((t) => shared(bends, t)).filter((t) => t !== null).sort((a, b) => score(a) - score(b))[0];
      if (y !== undefined) for (const b of bends) b.y = y;
      else
        for (let i = 1; i < bends.length; i++) {
          const two = [bends[i - 1], bends[i]];
          const at = shared(two, bends[i - 1].y);
          if (at !== null) for (const b of two) b.y = at;
        }
    }

  // ── ports: in the order of what they join, spread in the band ──
  const spread = (it: Item, list: Seg[], side: 'ya' | 'yb', extra: number) => {
    if (!it.node) {
      for (const s of list) s[side] = it.y + it.h / 2;
      return;
    }
    const far = side === 'ya' ? (s: Seg) => mid(s.b) : (s: Seg) => mid(s.a);
    const sorted = [...list].sort((p, q) => far(p) - far(q));
    const [lo, hi] = it.node.band;
    const n = sorted.length + extra;
    const gap = n > 1 ? Math.min(PORT_GAP * 1.6, Math.max(5, (hi - lo) / (n - 1))) : 0;
    const from = it.y + (lo + hi) / 2 - (gap * (n - 1)) / 2;
    sorted.forEach((s, i) => (s[side] = from + gap * (i + extra)));
    // One pipe on a side meets its neighbour level where the band allows it.
    if (sorted.length === 1 && !extra) {
      const other = far(sorted[0]);
      if (other >= it.y + lo && other <= it.y + hi) sorted[0][side] = other;
    }
  };
  const backs = edges.filter((e) => back.has(e.id) || e.from === e.to);
  const backOut = new Map<string, LayoutEdge[]>();
  const backIn = new Map<string, LayoutEdge[]>();
  for (const e of backs) {
    backOut.set(e.from, [...(backOut.get(e.from) ?? []), e]);
    backIn.set(e.to, [...(backIn.get(e.to) ?? []), e]);
  }
  const ports = () => {
    for (const col of cols)
      for (const it of col) {
        spread(it, segOut.get(it) ?? [], 'ya', backOut.get(it.id)?.length ?? 0);
        spread(it, segIn.get(it) ?? [], 'yb', backIn.get(it.id)?.length ?? 0);
      }
    // A near-level run is made level by moving the end that has room.
    for (const s of segs) {
      const d = s.yb - s.ya;
      if (d === 0 || Math.abs(d) > 30) continue;
      const free = (it: Item, list: Seg[] | undefined, y: number, n: number) =>
        !!it.node && list?.length === 1 && !n && y >= it.y + it.node.band[0] && y <= it.y + it.node.band[1];
      if (free(s.b, segIn.get(s.b), s.ya, backIn.get(s.b.id)?.length ?? 0)) s.yb = s.ya;
      else if (free(s.a, segOut.get(s.a), s.yb, backOut.get(s.a.id)?.length ?? 0)) s.ya = s.yb;
    }
  };
  ports();
  // A pipe that steps by a few pixels reads as a broken one where others cross it. A unit or a run of bends that has the
  // room moves to take such a step out, as long as the drawing then holds fewer of them.
  const steps = () => segs.reduce((n, s) => n + (Math.abs(s.yb - s.ya) > 0.5 && Math.abs(s.yb - s.ya) < STEP ? (s.edge.main ? 3 : 1) : 0), 0);
  let held = steps();
  for (let pass = 0; pass < 4 && held; pass++) {
    const was = held;
    for (const s of segs) {
      const d = s.yb - s.ya;
      if (Math.abs(d) <= 0.5 || Math.abs(d) >= STEP) continue;
      const bends = chain.get(s.edge.id)!.slice(0, -1).map((x) => x.b);
      for (const [move, by] of [[[s.a], d], [[s.b], -d], [bends, d], [bends, -d]] as [Item[], number][]) {
        if (!move.length || move.some((it) => { const [lo, hi] = span(it); return it.y + by < lo || it.y + by > hi; })) continue;
        for (const it of move) it.y += by;
        ports();
        const now = steps();
        if (now < held) {
          held = now;
          break;
        }
        for (const it of move) it.y -= by;
        ports();
      }
    }
    if (held === was) break;
  }
  const backPort = (e: LayoutEdge, side: 'out' | 'in') => {
    const it = items.get(side === 'out' ? e.from : e.to)!;
    const list = (side === 'out' ? backOut : backIn).get(it.id)!;
    const n = list.length + ((side === 'out' ? segOut : segIn).get(it)?.length ?? 0);
    const [lo, hi] = it.node!.band;
    const gap = n > 1 ? Math.min(PORT_GAP * 1.6, Math.max(5, (hi - lo) / (n - 1))) : 0;
    return it.y + (lo + hi) / 2 - (gap * (n - 1)) / 2 + gap * list.indexOf(e);
  };

  // ── lanes over the units they pass, for the pipes that run back ──
  let top = Math.min(...[...items.values()].map((it) => it.y));
  const lane = new Array<number>(backs.length).fill(0);
  const laid: { lo: number; hi: number; y: number }[] = [];
  const spanOf = (e: LayoutEdge) => [items.get(e.to)!.layer, items.get(e.from)!.layer].sort((a, b) => a - b);
  backs
    .map((e, i) => ({ i, lo: spanOf(e)[0], hi: spanOf(e)[1] }))
    .sort((a, b) => a.hi - a.lo - (b.hi - b.lo))
    .forEach(({ i, lo, hi }) => {
      let y = Math.min(...cols.slice(lo, hi + 1).flatMap((c) => c.map((it) => it.y - (it.node?.head ?? 0)))) - 24;
      for (const o of laid) if (o.lo <= hi + 1 && o.hi >= lo - 1) y = Math.min(y, o.y - LANE);
      lane[i] = y;
      laid.push({ lo, hi, y });
      top = Math.min(top, y);
    });
  const laneY = (i: number) => lane[i];

  // ── a track for each vertical run in the gap between columns ──
  const width = cols.map((c) => Math.max(0, ...c.filter((it) => it.node).map((it) => it.node!.w)));
  const gaps: Run[][] = Array.from({ length: last + 2 }, () => []);
  for (const s of segs) if (Math.abs(s.ya - s.yb) > 0.5) gaps[s.b.layer].push({ lo: Math.min(s.ya, s.yb), hi: Math.max(s.ya, s.yb), key: s.yb > s.ya ? 1e5 - s.ya : 2e5 + s.ya, left: [s.ya], right: [s.yb], set: (t) => (s.x = t) });
  const backX = backs.map(() => ({ out: 0, in: 0 }));
  backs.forEach((e, i) => {
    const yo = backPort(e, 'out');
    const yi = backPort(e, 'in');
    gaps[items.get(e.from)!.layer + 1].push({ lo: laneY(i), hi: yo, key: 0, left: [laneY(i), yo], right: [], set: (t) => (backX[i].out = t) });
    gaps[items.get(e.to)!.layer].push({ lo: laneY(i), hi: yi, key: 9e5, left: [], right: [laneY(i), yi], set: (t) => (backX[i].in = t) });
  });
  const colX: number[] = [];
  let x = 0;
  for (let l = 0; l <= last + 1; l++) {
    const t = turns(gaps[l]);
    const room = t.count * TRACK;
    const gap = l === 0 ? (t.count ? room + 26 : 0) : l === last + 1 ? (t.count ? room + 26 : 0) : Math.max(COL_GAP, room + 34);
    const first = x + (gap - room) / 2 + TRACK / 2;
    gaps[l].forEach((r, i) => r.set(first + t.of[i] * TRACK));
    x += gap;
    if (l <= last) {
      colX.push(x);
      x += width[l];
    }
  }

  // ── what is drawn ──
  const boxes = new Map<string, Box>();
  const cx = (it: Item) => colX[it.layer] + width[it.layer] / 2;
  const leftOf = (it: Item) => (it.node ? cx(it) - it.node.w / 2 + (it.node.inset ?? 0) : colX[it.layer]);
  const rightOf = (it: Item) => (it.node ? cx(it) + it.node.w / 2 - (it.node.inset ?? 0) : colX[it.layer] + width[it.layer]);
  for (const n of nodes) {
    const it = items.get(n.id)!;
    boxes.set(n.id, { x: cx(it) - n.w / 2, y: it.y, w: n.w, h: n.h });
  }
  const routes = new Map<string, Route>();
  for (const [id, list] of chain) {
    const pts: Pt[] = [];
    for (const s of list) {
      pts.push({ x: rightOf(s.a), y: s.ya });
      if (Math.abs(s.ya - s.yb) > 0.5) pts.push({ x: s.x, y: s.ya }, { x: s.x, y: s.yb });
      pts.push({ x: leftOf(s.b), y: s.yb });
    }
    routes.set(id, { id, points: tidy(pts), back: false });
  }
  backs.forEach((e, i) => {
    const a = items.get(e.from)!;
    const b = items.get(e.to)!;
    const yo = backPort(e, 'out');
    const yi = backPort(e, 'in');
    routes.set(e.id, {
      id: e.id,
      back: true,
      points: tidy([
        { x: rightOf(a), y: yo },
        { x: backX[i].out, y: yo },
        { x: backX[i].out, y: laneY(i) },
        { x: backX[i].in, y: laneY(i) },
        { x: backX[i].in, y: yi },
        { x: leftOf(b), y: yi },
      ]),
    });
  });
  const bottom = Math.max(...[...items.values()].map((it) => it.y + it.h));
  for (const b of boxes.values()) b.y -= top;
  for (const r of routes.values()) r.points = r.points.map((p) => ({ x: p.x, y: p.y - top }));
  return { boxes, routes, w: x, h: bottom - top };
}

// ── a plant of several areas ───────────────────────────────────────────

export interface Frame {
  id: string;
  w: number;
  h: number;
}
export interface FramePort {
  id: string;
  from: string;
  to: string;
  /** Heights from each frame's own top. */
  yFrom: number;
  yTo: number;
}
interface Placed {
  frames: Map<string, Box>;
  routes: Map<string, Route>;
  w: number;
  h: number;
}

/** Frames in reading order on the grid whose shape comes nearest `aspect`. */
export function gridOf(frames: Frame[], aspect: number, gap: number): string[][] {
  let best: string[][] = [frames.map((f) => f.id)];
  let score = Infinity;
  for (let columns = 1; columns <= frames.length; columns++) {
    const rows: Frame[][] = [];
    for (let i = 0; i < frames.length; i += columns) rows.push(frames.slice(i, i + columns));
    const colW = Array.from({ length: columns }, (_, c) => Math.max(...rows.map((r) => r[c]?.w ?? 0)));
    const w = colW.reduce((a, b) => a + b, 0) + gap * (columns + 1);
    const h = rows.reduce((n, r) => n + Math.max(...r.map((f) => f.h)), 0) + gap * (rows.length + 1);
    const s = Math.max(w / aspect, h);
    if (s < score - 1) {
      score = s;
      best = rows.map((r) => r.map((f) => f.id));
    }
  }
  return best;
}

/**
 * Frames on `grid` and the pipes between them. A pipe leaves a frame by its right side and enters the next by its
 * left; the corridors widen to hold one track a pipe. `head` is the room above each row for what enters from outside.
 */
export function corridors(frames: Frame[], grid: string[][], links: FramePort[], opts: { head: number; min: number; track?: number }): Placed {
  const T = opts.track ?? TRACK;
  const size = new Map(frames.map((f) => [f.id, f]));
  const cell = new Map<string, { r: number; c: number }>();
  grid.forEach((row, r) => row.forEach((id, c) => cell.set(id, { r, c })));
  const rows = grid.length;
  const columns = Math.max(...grid.map((r) => r.length));
  const colW = Array.from({ length: columns }, (_, c) => Math.max(...grid.map((r) => (r[c] ? size.get(r[c])!.w : 0))));
  const rowH = grid.map((r) => Math.max(...r.map((id) => size.get(id)!.h)));
  // A nominal height for every place, so spans can be compared before the corridors have their widths.
  const nomY: number[] = [];
  let acc = 0;
  for (let r = 0; r < rows; r++) {
    nomY.push(acc + 1000);
    acc += 1000 + rowH[r];
  }
  const nomH = (r: number) => (r < rows ? nomY[r] - 500 : acc + 500);
  type Leg = { link: FramePort; va: number; h: number | null; vb: number; ya: number; yb: number; ta: number; th: number; tb: number };
  const legs: Leg[] = links.map((link) => {
    const a = cell.get(link.from)!;
    const b = cell.get(link.to)!;
    const ya = nomY[a.r] + link.yFrom;
    const yb = nomY[b.r] + link.yTo;
    const va = a.c + 1;
    const vb = b.c;
    let h: number | null = null;
    if (va !== vb) h = b.r > a.r ? b.r : b.r < a.r ? a.r : link.yFrom < rowH[a.r] * 0.5 ? a.r : a.r + 1;
    return { link, va, h, vb, ya, yb, ta: 0, th: 0, tb: 0 };
  });
  const v: { lo: number; hi: number; key: number; set: (t: number) => void }[][] = Array.from({ length: columns + 1 }, () => []);
  const hs: { lo: number; hi: number; key: number; set: (t: number) => void }[][] = Array.from({ length: rows + 1 }, () => []);
  for (const l of legs) {
    if (l.h === null) {
      v[l.va].push({ lo: Math.min(l.ya, l.yb), hi: Math.max(l.ya, l.yb), key: l.yb > l.ya ? -l.ya : 1e6 + l.ya, set: (t) => (l.ta = t) });
      continue;
    }
    const y = nomH(l.h);
    v[l.va].push({ lo: Math.min(l.ya, y), hi: Math.max(l.ya, y), key: y > l.ya ? -l.ya : 1e6 + l.ya, set: (t) => (l.ta = t) });
    v[l.vb].push({ lo: Math.min(l.yb, y), hi: Math.max(l.yb, y), key: 2e6 - Math.abs(l.yb - y), set: (t) => (l.tb = t) });
    hs[l.h].push({ lo: Math.min(l.va, l.vb) * 1000 - 400, hi: Math.max(l.va, l.vb) * 1000 + 400, key: Math.abs(l.va - l.vb), set: (t) => (l.th = t) });
  }
  const place = (list: typeof v) =>
    list.map((g) => {
      const t = tracks(g);
      g.forEach((s, i) => s.set(t.of[i]));
      return t.count;
    });
  const vCount = place(v);
  const hCount = place(hs);
  const vW = vCount.map((n, i) => (i === 0 || i === columns ? (n ? n * T + 28 : 0) : Math.max(opts.min, n * T + 36)));
  const hW = hCount.map((n, i) => (i === rows ? (n ? n * T + 24 : 0) : opts.head + n * T + (n ? 18 : 0)));
  const colX: number[] = [];
  const vX: number[] = [];
  let x = 0;
  for (let c = 0; c <= columns; c++) {
    vX.push(x + (vW[c] - (vCount[c] - 1) * T) / 2);
    x += vW[c];
    if (c < columns) {
      colX.push(x);
      x += colW[c];
    }
  }
  const rowY: number[] = [];
  const hY: number[] = [];
  let y = 0;
  for (let r = 0; r <= rows; r++) {
    hY.push(y + 14);
    y += hW[r];
    if (r < rows) {
      rowY.push(y);
      y += rowH[r];
    }
  }
  const at = new Map<string, Box>();
  for (const f of frames) {
    const c = cell.get(f.id)!;
    at.set(f.id, { x: colX[c.c] + (colW[c.c] - f.w) / 2, y: rowY[c.r], w: f.w, h: f.h });
  }
  const routes = new Map<string, Route>();
  for (const l of legs) {
    const a = at.get(l.link.from)!;
    const b = at.get(l.link.to)!;
    const ya = a.y + l.link.yFrom;
    const yb = b.y + l.link.yTo;
    const xa = vX[l.va] + l.ta * T;
    const pts: Pt[] = [{ x: a.x + a.w, y: ya }, { x: xa, y: ya }];
    if (l.h === null) pts.push({ x: xa, y: yb });
    else {
      const yh = hY[l.h] + l.th * T;
      const xb = vX[l.vb] + l.tb * T;
      pts.push({ x: xa, y: yh }, { x: xb, y: yh }, { x: xb, y: yb });
    }
    pts.push({ x: b.x, y: yb });
    const ca = cell.get(l.link.from)!;
    const cb = cell.get(l.link.to)!;
    routes.set(l.link.id, { id: l.link.id, points: tidy(pts), back: cb.r < ca.r || (cb.r === ca.r && cb.c <= ca.c) });
  }
  return { frames: at, routes, w: x, h: y };
}

/** The SVG path of a route, its corners rounded. */
export function pathOf(points: Pt[], radius = 8): string {
  if (points.length < 2) return '';
  let d = `M${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [a, b, c] = [points[i - 1], points[i], points[i + 1]];
    const la = Math.hypot(b.x - a.x, b.y - a.y);
    const lc = Math.hypot(c.x - b.x, c.y - b.y);
    const r = Math.min(radius, la / 2, lc / 2);
    if (r < 0.5) {
      d += `L${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
      continue;
    }
    d += `L${(b.x + ((a.x - b.x) / la) * r).toFixed(1)} ${(b.y + ((a.y - b.y) / la) * r).toFixed(1)}`;
    d += `Q${b.x.toFixed(1)} ${b.y.toFixed(1)} ${(b.x + ((c.x - b.x) / lc) * r).toFixed(1)} ${(b.y + ((c.y - b.y) / lc) * r).toFixed(1)}`;
  }
  const z = points[points.length - 1];
  return `${d}L${z.x.toFixed(1)} ${z.y.toFixed(1)}`;
}

/** The longest straight run of a route, where a label or an arrow sits; a level run is preferred. */
export function longestRun(points: Pt[]): { a: Pt; b: Pt; length: number; level: boolean } {
  let best = { a: points[0], b: points[points.length - 1], length: -1, level: true };
  let score = -1;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const length = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
    const level = Math.abs(a.y - b.y) < 0.01;
    const s = level ? length * 1.6 : length;
    if (s > score) {
      score = s;
      best = { a, b, length, level };
    }
  }
  return best;
}
