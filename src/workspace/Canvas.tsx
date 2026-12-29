// The drawing under a person's hands: one SVG world of pipes, equipment, areas and utility lines, and whatever is laid
// over them for a moment. The plan says where things stand (plan.ts), the lens what they say (lens.ts), place.ts where
// their words go, and useCamera.ts what part is seen.
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { parseRef, targetOf, type FlowsheetSheet } from '@/lib/sheet';
import { cx } from '@/components/ui';
import { useStore } from '@/store';
import { begins, Fingers, listen } from '@/lib/gesture';
import { traced } from '@/lib/gestureTrace';
import { clampK, freeBox, MAX_K, tooFar, type Insets } from './camera';
import { AreaNode, Brackets, CalloutMark, CardMark, EndNode, Pipe, UnitNode, type Ports } from './Drawing';
import { EquipmentDefs } from './Equipment';
import { showValue, words } from './format';
import { realRef } from './graph';
import { sayRef } from './heard';
import { HoverCard, sayLine, type Pointed } from './HoverCard';
import { caught, loopFrom } from './lasso';
import { longestRun, type Pt } from './layout';
import type { LensView } from './lens';
import { loopChange } from './loopCompare';
import { LoopWords, NoSupplier } from './LoopLayer';
import { sayLoop, wordInk, type LoopSaid } from './loopSays';
import { samePlant, type Marks } from './marks';
import { mapBox, OverviewMap } from './OverviewMap';
import { alongLeader, crowded, endDiffers, handScale, heldBoxes, labelBox, lineFor, namesShow, nearestPipe, overlap, pickOf, placeApart, placeCallouts, placeChips, placeLabels, speaks, type Label, type PipeChip, type Seats } from './place';
import { FRAME_PAD, boundsOf, nodeFor, pipeFor, type Plan, type PlanNode, type PlanPipe } from './plan';
import { useSheet, type Camera } from './state';
import { onePress, oneTurn, pastTheEnd } from './scale/edge';
import { seatsAre } from './scale/passage';
import { toRow } from './TracePanel';
import { useCamera } from './useCamera';

export type { Insets } from './camera';

/** How near a pipe the pointer has to come, on the glass. */
const REACH = 13;

export interface CanvasHandle {
  fit: () => void;
  zoom: (by: number) => void;
  to: (k: number) => void;
}

/** What the pointer is on: a thing of the drawing, or the pipe nearest to it. */
interface Aim {
  ref: string;
  pipe: PlanPipe | null;
  el: Element | null;
}
interface Drag {
  from: Pt;
  /** Where the drawing stood, for Escape. */
  cam: Camera;
  aim: Aim | null;
  mode: 'maybe' | 'pan' | 'probe' | 'region';
  moved: boolean;
  /** It asked the question: until this press there was no first thing. */
  began: boolean;
  /** Where the pointer has been, on the drawing. */
  path: Pt[];
  /** What stood first in a probe before this drag set out from something else. */
  prior?: string;
}

const middle = (p: PlanPipe): Pt => {
  const run = longestRun(p.points);
  return { x: (run.a.x + run.b.x) / 2, y: (run.a.y + run.b.y) / 2 };
};
/** A probe relates units, streams and loops; a bundle or a closed area has first to be opened. */
const probable = (ref: string | null): ref is string => !!ref && /^(unit|stream|loop):/.test(ref);
const headOf = (ref: string) => ref.split(':').slice(0, 2).join(':');

export function Canvas({ plan, sheet, view, areas, free, marks, handle, onScale, onUnsaid }: {
  plan: Plan;
  sheet: FlowsheetSheet;
  view: LensView;
  areas: Map<string, string>;
  free: Insets;
  marks: Marks;
  handle: (h: CanvasHandle) => void;
  onScale: (k: number) => void;
  /** How many names and readings of this lens found no room. */
  onUnsaid: (n: number) => void;
}) {
  const st = useSheet();
  const wrap = useRef<HTMLDivElement>(null);
  const world = useRef<SVGGElement>(null);
  const paper = useRef<SVGPatternElement>(null);
  const { cam, size, ready, steps, detail, resting, apply, glide, stop, fitNow, wholeK, zoomAt, zoomPoint, uncover } = useCamera({ plan, view, marks, areas, free, wrap, world, paper, onScale });
  /** The text scale of the drawing, and of what is in hand on it. */
  const s = Math.min(steps, plan.words);
  const large = plan.loop ? s : handScale(steps, plan.words);
  const [tip, setTip] = useState<Pointed | null>(null);
  /** The pipe a person came to with the keys. */
  const [stepped, setStepped] = useState<string | null>(null);
  /** The loop being drawn round several units. */
  const [loop, setLoop] = useState<Pt[] | null>(null);
  const [loose, setLoose] = useState<Pt | null>(null);
  const [space, setSpace] = useState(false);
  // A question begun from a button goes on in the drawing, so the keys go with it.
  const asking = st.tool === 'probe' && !st.probing?.b;
  useEffect(() => {
    if (asking && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '')) wrap.current?.focus({ preventScroll: true });
  }, [asking]);

  /** Moves of one kind that follow on from each other are one gesture, and one step back. */
  const gesture = useRef({ kind: '', t: -Infinity });
  const setOut = useCallback((kind: string) => {
    const now = performance.now();
    if (gesture.current.kind !== kind || now - gesture.current.t > 500) useSheet.getState().remember();
    gesture.current = { kind, t: now };
  }, []);
  /** Where a thing is on the glass, or the whole drawing. */
  const boxOn = useCallback(
    (ref: string | null) => {
      const b = ref ? boundsOf(plan, [ref], areas) : { x: 0, y: 0, w: plan.w, h: plan.h };
      const c = cam.current;
      return b && { x: b.x * c.k + c.x, y: b.y * c.k + c.y, w: b.w * c.k, h: b.h * c.k };
    },
    [plan, areas, cam],
  );
  /** What is selected, while it is in sight: a closer look goes into nothing a person cannot see. */
  const chosenInSight = useCallback(() => {
    const ref = realRef(useSheet.getState().sel);
    const b = ref ? boxOn(ref) : null;
    const el = wrap.current;
    return b && el && b.x < el.clientWidth && b.y < el.clientHeight && b.x + b.w > 0 && b.y + b.h > 0 ? ref : null;
  }, [boxOn]);
  useEffect(() => {
    seatsAre((ref) => {
      const [b, r] = [boxOn(ref && targetOf(ref)), wrap.current?.getBoundingClientRect()];
      return b && r ? { ...b, x: b.x + r.left, y: b.y + r.top } : null;
    });
    return () => seatsAre(null);
  }, [boxOn]);
  useEffect(() => {
    handle({
      fit: () => {
        useSheet.getState().remember();
        glide(fitNow());
      },
      zoom: (by) => {
        setOut('zoom');
        zoomAt(zoomPoint(), pastTheEnd(by, { k: cam.current.k, whole: wholeK, most: MAX_K, under: chosenInSight() }, onePress(by)), true);
      },
      to: (k) => {
        setOut('size');
        zoomAt(zoomPoint(), k / cam.current.k, true);
      },
    });
  }, [handle, glide, fitNow, zoomAt, zoomPoint, cam, wholeK, setOut, chosenInSight]);

  // ── what is lit ────────────────────────────────────────────────────
  const lit = useMemo(() => {
    const units = new Set<string>();
    const streams = new Set<string>();
    let on = false;
    /** The utility loop that ties the two ends of a probe, when it is the one drawn. */
    let loop = false;
    const r = st.probing?.result;
    if (r) {
      on = true;
      loop = !!plan.loop && r.loop?.id === plan.loop.loop.id;
      if (loop && plan.loop!.loop.supplier) units.add(`unit:${plan.loop!.loop.supplier}`);
      else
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
      // What an open value depends on stays lit alongside the way followed from it.
      for (const c of st.trace?.contributors ?? []) {
        const on = targetOf(c.target ?? c.ref ?? '');
        if (on?.startsWith('unit:')) units.add(on);
        else if (on?.startsWith('stream:')) streams.add(on.slice(7));
      }
    } else if (st.region.length) {
      on = true;
      st.region.forEach((u) => units.add(u));
      for (const x of sheet.streams) if (st.region.includes(`unit:${x.from}`) || st.region.includes(`unit:${x.to}`)) streams.add(x.key);
    }
    // One end that is the loop itself, or its supplier, takes the whole of it.
    const ends = r ? [r.a.target, r.b.target].filter((t) => t && plan.loop?.loop.users.some((u) => `unit:${u.unitId}` === t)) : [];
    return { on, units, streams, loop, all: loop && ends.length === 0 };
  }, [st.probing, st.walk, st.trace, st.region, sheet, plan, marks.pathShown]);

  const selUnit = st.sel?.startsWith('unit:') ? st.sel.slice(5) : null;
  /** The pipes that meet the unit selected. */
  const near = useMemo(() => {
    const at = selUnit ? `unit:${selUnit}` : null;
    return new Set(at ? plan.pipes.filter((p) => p.from === at || p.to === at || p.streams.some((x) => x.from === selUnit || x.to === selUnit)).map((p) => p.id) : []);
  }, [plan, selUnit]);
  const violet = useMemo(() => {
    const nodes = new Set<string>();
    const pipes = new Set<string>();
    const traced = st.trace && plan.nodes.find((n) => n.ref === st.trace!.target);
    for (const c of st.trace?.contributors ?? []) {
      if (c.n === null || !(c.target || c.ref)) continue;
      const line = lineFor(plan, c.ref ?? c.target!, traced ?? undefined) ?? pipeFor(plan, c.target ?? '');
      if (line) pipes.add(line.id);
      else if (c.target) nodes.add(c.target);
    }
    return { nodes, pipes };
  }, [st.trace, plan]);
  const pointedPipes = useMemo(() => new Set(st.pointed.map((r) => (lineFor(plan, r) ?? pipeFor(plan, r))?.id).filter(Boolean)), [st.pointed, plan]);
  // A line whose value the file leaves out opens the loop it belongs to, and the loop is every line of it.
  const pipeIs = useCallback((p: PlanPipe, ref: string | null) => !!ref && (ref === p.id || (p.line ? p.line.ref === ref && !!parseRef(ref)?.rest : p.streams.some((x) => `stream:${x.key}` === ref))), []);
  const isSelected = (p: PlanPipe) => pipeIs(p, st.sel) || (!!p.line && p.line.ref === st.value);
  const isViolet = (p: PlanPipe) => violet.pipes.has(p.id) || (!!p.line && p.line.ref === st.value);
  const lineLit = (p: PlanPipe) => {
    if (!lit.on) return true;
    if (!p.line) return p.streams.some((x) => lit.streams.has(x.key));
    // A probe whose ends another loop ties, or none, lights no line of this one.
    return lit.all || ((lit.loop || !st.probing) && p.line.users.some((u) => lit.units.has(`unit:${u}`)));
  };
  const nodeLit = (n: PlanNode) => {
    if (!lit.on) return true;
    if (n.kind === 'unit') return lit.all || lit.units.has(n.ref);
    if (n.kind === 'area') return lit.units.has(n.ref) || n.area!.unitIds.some((u) => lit.units.has(`unit:${u}`));
    return !!n.streams?.some((x) => lit.streams.has(x.key));
  };

  // ── where words stand ──────────────────────────────────────────────
  const far = tooFar(plan, s);
  /** The loop drawn, in both runs of a comparison. */
  const change = useMemo(() => (plan.loop && st.compare && samePlant(st.compare) ? loopChange(st.compare, plan.loop.loop.id) : null), [plan, st.compare]);
  /** What a person has in hand, first things first. What the pointer is on has its card, so a pointer that passes moves no word. */
  const inHand = useMemo(() => {
    const { probing: p } = st;
    return [...new Set([st.sel, st.trace?.target, p && headOf(p.a), p?.b && headOf(p.b), ...violet.nodes, ...lit.units, ...[...lit.streams].map((k) => `stream:${k}`), ...marks.set.keys(), ...marks.diff.keys()].filter((r): r is string => !!r))];
  }, [st.sel, st.trace, st.probing, violet, lit, marks]);
  const laid = useMemo((): { labels: Map<string, Label>; chips: PipeChip[]; seats: Seats; callouts: LoopSaid['callouts']; loop?: LoopSaid; unsaid?: number } => {
    if (plan.loop) {
      // A loop's words share its room, so they are placed together.
      const loop = sayLoop(plan, view, marks, s, { sel: st.sel, trace: st.trace, change, areas, units: st.units });
      return { labels: new Map(), chips: [], seats: { quiet: new Set(), size: new Map() }, callouts: loop.callouts, loop, unsaid: loop.unsaid };
    }
    const held = new Set(inHand);
    const first = new Set(plan.pipes.filter((p) => pipeIs(p, st.sel) || near.has(p.id) || p.streams.some((x) => held.has(`stream:${x.key}`))).map((p) => p.id));
    const traced = st.trace?.target ?? null;
    const full = detail === 'full';
    const seats = crowded(plan, view, s, far, marks, full, { s: large, refs: inHand, traced });
    const boxes = heldBoxes(plan, view, s, full, far, marks, traced, seats);
    const said = placeLabels(plan, view, s, far, boxes, first, large);
    const callouts = st.trace ? placeCallouts(plan, view, st.trace, areas, st.units, large, boxes, said) : [];
    const chips = marks.diff.size + marks.set.size && !far ? placeChips(plan, view, marks, large, boxes, callouts, first) : [];
    const over = [...callouts.map((c) => c.box), ...chips.map((c) => c.box), ...[...callouts, ...chips].flatMap((c) => (c.leader ? alongLeader(c.leader, large) : []))];
    // Words that a callout or its leader covers move out of the way; the others stay.
    const kept = new Map([...said].filter(([, l]) => !over.some((b) => overlap(b, labelBox(l)) > 0)));
    const labels = over.length ? placeLabels(plan, view, s, far, [...boxes, ...over.map((box) => ({ box, w: 14 }))], first, large, kept) : said;
    const apart = far ? [] : placeApart(plan, view, s, boxes, over, labels, first, large);
    const stands = new Set([...labels.keys(), ...apart.map((c) => c.id.slice('apart:'.length))]);
    return { labels, callouts, chips: [...chips, ...apart], seats, unsaid: far ? 0 : plan.pipes.filter((p) => speaks(p, view) && !stands.has(p.id)).length + [...seats.quiet].filter((k) => !k.startsWith('short:')).length };
  }, [plan, view, s, large, detail, far, marks, change, st.trace, st.units, st.sel, near, areas, pipeIs, inHand]);

  useEffect(() => onUnsaid(laid.unsaid ?? 0), [laid.unsaid, onUnsaid]);

  // Once the drawing rests, a stream's name the title cuts through goes out of sight whole.
  useEffect(() => {
    const title = wrap.current?.parentElement?.querySelector('.of-title')?.getBoundingClientRect();
    const edge = 14;
    world.current?.querySelectorAll('.of-pipe-label').forEach((el) => {
      const r = el.getBoundingClientRect();
      el.toggleAttribute('data-cut', !!title && r.left < title.right + edge && r.right > title.left - edge && r.top < title.bottom + edge);
    });
  }, [resting, laid, free]);

  /** The drawing has gone past every unit, area and pipe, so the glass holds the paper only. */
  const gone = useCallback(() => {
    const g = freeBox(size, free);
    const c = cam.current;
    if (g.w <= 0 || g.h <= 0) return false;
    const [x0, y0, x1, y1] = [(g.x - c.x) / c.k, (g.y - c.y) / c.k, (g.x + g.w - c.x) / c.k, (g.y + g.h - c.y) / c.k];
    const meets = (ax: number, ay: number, bx: number, by: number) => Math.min(ax, bx) < x1 && Math.max(ax, bx) > x0 && Math.min(ay, by) < y1 && Math.max(ay, by) > y0;
    return !plan.nodes.some((n) => meets(n.box.x, n.box.y, n.box.x + n.box.w, n.box.y + n.box.h)) && !plan.pipes.some((p) => p.points.some((q, i) => i > 0 && meets(p.points[i - 1].x - 1, p.points[i - 1].y - 1, q.x + 1, q.y + 1)));
  }, [plan, cam, size, free]);
  const [bare, setBare] = useState(false);
  useEffect(() => {
    if (!gone()) return setBare(false);
    // It is said once the drawing has lain so for a moment, since a drawing on its way passes such places.
    const wait = setTimeout(() => setBare(gone()), 400);
    return () => clearTimeout(wait);
  }, [gone, resting]);

  const ports = useMemo(() => {
    const out = new Map<string, Ports>(plan.nodes.filter((n) => n.kind === 'unit').map((n) => [n.id, { left: [], right: [] }]));
    const of = new Map(plan.nodes.map((n) => [n.id, n]));
    // A flange is where a level pipe meets a side; its place is in the symbol's own size.
    const put = (id: string, side: 'left' | 'right', p: Pt, next: Pt) => {
      const n = of.get(id);
      if (n && Math.abs(p.y - next.y) < 0.5) out.get(id)?.[side].push((p.y - n.body.y) / (n.scale ?? 1));
    };
    for (const p of plan.pipes) {
      put(p.from, 'right', p.points[0], p.points[1]);
      put(p.to, 'left', p.points[p.points.length - 1], p.points[p.points.length - 2]);
    }
    return out;
  }, [plan]);

  // ── hands ──────────────────────────────────────────────────────────
  const fingers = useRef(new Fingers());
  const drag = useRef<Drag | null>(null);
  /** The last two presses. The first of a double press may open the panel, so what it pressed on is what the pair names. */
  const presses = useRef<{ aim: Aim | null; p: Pt; t: number }[]>([]);
  const at = (e: { clientX: number; clientY: number }): Pt => {
    const r = wrap.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const inWorld = (p: Pt): Pt => ({ x: (p.x - cam.current.x) / cam.current.k, y: (p.y - cam.current.y) / cam.current.k });
  const toGlass = useCallback((p: Pt): Pt => ({ x: p.x * cam.current.k + cam.current.x, y: p.y * cam.current.k + cam.current.y }), [cam]);
  /** Equipment, ends and words first; then the nearest pipe within reach; then the frame behind. */
  const aimAt = (e: { clientX: number; clientY: number }): Aim | null => {
    const hit = document.elementFromPoint(e.clientX, e.clientY);
    if (!hit || !wrap.current?.contains(hit) || hit.closest('[data-mark]')) return null;
    const el = hit.closest('[data-pick]');
    const named = el?.getAttribute('data-pick') ?? null;
    const own = el?.getAttribute('data-pipe');
    if (named && !own && !el!.hasAttribute('data-frame')) return { ref: named, pipe: null, el };
    const pipe = own && hit.hasAttribute('data-label') ? plan.pipes.find((p) => p.id === own) : nearestPipe(plan, inWorld(at(e)), REACH / cam.current.k);
    if (pipe) return { ref: pickOf(pipe), pipe, el: null };
    return named && !own ? { ref: named, pipe: null, el } : null;
  };
  /** A value of a unit or a loop is traced; anything else is selected. A unit that the run alongside only this one has is
   *  read there. */
  const choose = (ref: string | null) => {
    setStepped(null);
    if (stepped) st.set({ hover: null });
    if (st.compare && plan.nodes.some((n) => n.ref === ref && n.user?.absent)) st.showSide(st.compare.showing === 'base' ? 'other' : 'base');
    if (ref && !ref.startsWith('stream:') && parseRef(ref)?.rest) void st.investigate(ref);
    else st.select(ref);
  };

  /** The second end of a question. The first thing again is said to be that, and its own inputs are offered. */
  const relate = (ref: string) => {
    const live = useSheet.getState();
    if (!live.probing || live.probing.b) return;
    if (ref === headOf(live.probing.a)) live.set({ probing: { ...live.probing, same: true }, side: 'inspector', sideOpen: true });
    else void live.probeTo(ref);
  };

  const down = (e: RPointerEvent) => {
    if (e.button === 2) return;
    wrap.current?.focus({ preventScroll: true });
    wrap.current?.setAttribute('data-by', 'pointer');
    const p = at(e);
    fingers.current.press(e.pointerId, p);
    begins();
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    stop();
    setTip(null);
    setStepped(null);
    const aim = aimAt(e);
    presses.current = [...presses.current.slice(-1), { aim, p, t: performance.now() }];
    const pick = aim?.ref ?? null;
    const tool = st.tool;
    // A second finger makes a pinch of it, and what the first was drawing goes.
    const pinch = fingers.current.count > 1;
    if (pinch) {
      setLoop(null);
      setLoose(null);
    }
    const mode = pinch ? 'maybe' : e.button === 1 || space || tool === 'pan' ? 'pan' : tool === 'region' || (e.shiftKey && !pick) ? 'region' : tool === 'probe' && probable(pick) ? 'probe' : 'maybe';
    drag.current = { from: p, cam: cam.current, aim, mode, moved: false, began: !st.probing, path: [inWorld(p)] };
    if (mode === 'probe' && !st.probing) st.probeFrom(pick!);
  };
  const move = (e: RPointerEvent) => {
    const p = at(e);
    const d = drag.current;
    const did = fingers.current.move(e.pointerId, p);
    if (did && fingers.current.count > 1) {
      if (d && !d.moved) useSheet.getState().remember();
      if (d) d.moved = true;
      const c = cam.current;
      const by = pastTheEnd(did.by, { k: c.k, whole: wholeK, most: MAX_K, under: aimAt({ clientX: e.clientX - p.x + did.to.x, clientY: e.clientY - p.y + did.to.y })?.ref ?? chosenInSight() }, oneTurn(did.by));
      const k = clampK(c.k * by);
      apply({ k, x: did.to.x - ((did.from.x - c.x) / c.k) * k, y: did.to.y - ((did.from.y - c.y) / c.k) * k });
      return;
    }
    if (!d) {
      if (st.tool === 'probe' && st.probing && !st.probing.b) setLoose(inWorld(p));
      if (e.pointerType === 'touch') return;
      const aim = aimAt(e);
      const pick = aim?.ref ?? null;
      if (pick !== st.hover) st.set({ hover: pick });
      if (stepped) setStepped(null);
      const pipe = aim?.pipe?.id ?? null;
      // The card is where the pointer came in, and follows only when it has gone some way along.
      if (!pick) setTip(null);
      else if (!tip || tip.ref !== pick || tip.pipe !== pipe || Math.hypot(tip.x - p.x, tip.y - p.y) > 56) setTip({ ...p, ref: pick, pipe });
      return;
    }
    // A hand shakes a little over a click; a probe's press gives it more room than a pan's, and a finger slips the most.
    if (!d.moved && Math.hypot(p.x - d.from.x, p.y - d.from.y) < (e.pointerType === 'touch' ? 12 : d.mode === 'probe' ? 8 : 4)) return;
    // The paper keeps the place it was taken by, the first few pixels of a drag among them.
    const by = d.moved ? { x: did!.to.x - did!.from.x, y: did!.to.y - did!.from.y } : { x: p.x - d.from.x, y: p.y - d.from.y };
    if (!d.moved) {
      d.moved = true;
      if (d.mode === 'maybe') d.mode = 'pan';
      if (d.mode === 'pan') useSheet.getState().remember();
    }
    if (d.mode === 'pan') apply({ ...cam.current, x: cam.current.x + by.x, y: cam.current.y + by.y });
    else if (d.mode === 'probe') {
      const live = useSheet.getState();
      const from = d.aim!.ref;
      // A drag asks from the thing it set out from, whatever stood first before it.
      if (live.probing && !live.probing.b && headOf(live.probing.a) !== from) {
        d.prior = live.probing.a;
        live.probeFrom(from);
      }
      const over = aimAt(e)?.ref ?? null;
      if (over !== live.hover) live.set({ hover: over });
      setLoose(inWorld(p));
    }
    else if (d.mode === 'region') {
      d.path.push(inWorld(p));
      setLoop([...loopFrom(d.path)]);
    }
  };
  const up = (e: RPointerEvent) => {
    const d = drag.current;
    fingers.current.lift(e.pointerId);
    if (fingers.current.count) {
      // The finger that stays goes on moving the paper.
      if (d) [d.moved, d.mode] = [true, 'pan'];
      return;
    }
    drag.current = null;
    if (!d) return;
    if (d.mode === 'region') {
      setLoop(null);
      if (d.moved) {
        const drawn = loopFrom(d.path);
        const hit = plan.nodes.filter((n) => (n.kind === 'unit' || n.kind === 'area') && caught(n.body, drawn));
        const refs = hit.flatMap((n) => (n.kind === 'unit' ? [n.ref] : n.area!.unitIds.map((u) => `unit:${u}`)));
        // A loop round nothing leaves the sheet and the tool as they were.
        if (!refs.length) {
          useStore.getState().toast({ kind: 'info', text: 'There are no units inside that shape. Draw around the units you want to select.' });
          return;
        }
        // The circle is what the panel reads now; what was open there is a step back away.
        if (st.value || st.probing?.b) st.remember();
        st.clearProbe();
        st.set({ region: refs, sel: null, value: null, trace: null, walk: null, tool: 'pick', side: 'inspector', sideOpen: true });
      }
      return;
    }
    if (d.mode === 'probe') {
      setLoose(null);
      const live = useSheet.getState();
      const target = (d.moved ? aimAt(e) : d.aim)?.ref ?? null;
      // One that comes back to where it set out was a click on it.
      if (d.prior && target === d.aim!.ref) live.probeFrom(d.prior);
      const first = useSheet.getState().probing?.a;
      if (!probable(target) || !first) return;
      if (target !== headOf(first)) void live.probeTo(target);
      else if (!d.began) relate(target);
      return;
    }
    if (d.moved || (d.mode === 'pan' && st.tool === 'pan')) return;
    const under = document.elementFromPoint(e.clientX, e.clientY);
    const mark = under?.closest('[data-mark]')?.getAttribute('data-mark');
    if (st.tool === 'probe') {
      // A numbered reading alongside the drawing stands for the thing it was read of.
      const of = mark && st.probing && !st.probing.b ? st.trace?.contributors.find((c) => String(c.n) === mark)?.target : null;
      if (of) relate(of);
      return;
    }
    if (mark) {
      toRow(Number(mark));
      return;
    }
    const open = under?.closest('[data-open]')?.getAttribute('data-open');
    if (open) st.goScope({ area: open, grouped: st.scope.grouped }, { sel: null });
    else choose(d.aim?.ref ?? null);
  };
  const cancel = (e: RPointerEvent) => {
    fingers.current.lift(e.pointerId);
    if (drag.current?.mode === 'pan' || drag.current?.moved) stop();
    drag.current = null;
    setLoop(null);
    setLoose(null);
  };
  const twice = (e: React.MouseEvent) => {
    const [one, two] = presses.current;
    const pair = two && two.t - one.t < 700 && Math.hypot(two.p.x - one.p.x, two.p.y - one.p.y) < 8;
    const aim = pair ? one.aim : aimAt(e);
    const enter = aim?.el?.getAttribute('data-enter');
    const to = aim?.el?.getAttribute('data-to');
    if (enter) st.goScope({ area: enter, grouped: st.scope.grouped }, { sel: null });
    else if (to && aim) crossTo(aim.ref, to);
    else if (aim?.ref.startsWith('unit:') && !aim.pipe) st.goTo(aim.ref, { focus: true });
  };
  /** Through an off-sheet link to the same stream on the other side. */
  const crossTo = (ref: string, area: string) => {
    st.goScope({ area, grouped: st.scope.grouped }, { sel: ref });
    useSheet.setState((x) => ({ ask: { n: x.ask.n + 1, frame: 'reveal', refs: [ref] } }));
  };

  const aimRef = useRef<(e: { clientX: number; clientY: number }) => string | null>(() => null);
  aimRef.current = (e) => aimAt(e)?.ref ?? chosenInSight();
  useEffect(() => {
    const el = wrap.current;
    const screen = el?.closest<HTMLElement>('[data-testid=sheet-screen]');
    if (!el || !screen) return;
    // The wheel belongs to the drawing over the drawing itself and over the words at its end. A pinch belongs to it over
    // the bars that float on it too; over a panel a pinch does nothing, and the page stores its size.
    const mine = (e: Event) => {
      const on = e.target as Element;
      if (el.contains(on) || on.closest('[data-testid=scale-edge]')) return true;
      if ((e instanceof WheelEvent && !e.ctrlKey) || on.closest('[data-testid=scale-stage]')) return false;
      if (el.parentElement!.contains(on) && !on.closest('aside, section')) return true;
      e.preventDefault();
      return false;
    };
    const off = listen(
      screen,
      {
        begin: () => {
          stop();
          setTip(null);
        },
        pan: (dx, dy) => {
          setOut('wheel');
          stop();
          apply({ ...cam.current, x: cam.current.x + dx, y: cam.current.y + dy });
        },
        zoom: (p, by, turn) => {
          setOut('wheel');
          const r = el.getBoundingClientRect();
          const was = cam.current;
          zoomAt(p, pastTheEnd(by, { k: was.k, whole: wholeK, most: MAX_K, under: aimRef.current({ clientX: p.x + r.left, clientY: p.y + r.top }) }, turn));
          const c = cam.current;
          traced({ at: performance.now(), by: 'sheet', gesture: turn.id, k: c.k, was: was.k, off: Math.hypot(((p.x - was.x) / was.k) * c.k + c.x - p.x, ((p.y - was.y) / was.k) * c.k + c.y - p.y) });
        },
      },
      { from: el, name: 'sheet', takes: mine },
    );
    const blur = () => {
      fingers.current.clear();
      drag.current = null;
      setLoop(null);
      setLoose(null);
    };
    window.addEventListener('blur', blur);
    return () => {
      off();
      window.removeEventListener('blur', blur);
    };
  }, [apply, zoomAt, stop, cam, wholeK, setOut]);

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

  /** The pipes at what is selected, those that come in first, each from the top down. */
  const step = (by: 1 | -1) => {
    const chosen = plan.pipes.find((p) => isSelected(p));
    const node = st.sel && !chosen ? nodeFor(plan, st.sel, areas) : plan.nodes.find((n) => n.id === chosen?.to) ?? plan.nodes.find((n) => n.id === chosen?.from);
    const at = (p: PlanPipe) => (p.to === node?.id ? p.points[p.points.length - 1].y : 1e6 + p.points[0].y);
    const list = node ? plan.pipes.filter((p) => p.from === node.id || p.to === node.id).sort((a, b) => at(a) - at(b)) : plan.pipes.filter((p) => p.main);
    if (!list.length) return;
    const i = list.findIndex((p) => p.id === (stepped ?? chosen?.id));
    const next = list[i < 0 ? (by > 0 ? 0 : list.length - 1) : (i + by + list.length) % list.length];
    setStepped(next.id);
    st.set({ hover: pickOf(next) });
    const mid = middle(next);
    const stood = cam.current;
    const c = uncover(() => [{ x: mid.x - 20, y: mid.y - 20, w: 40, h: 40 }]);
    if (Math.abs(c.x - stood.x) + Math.abs(c.y - stood.y) > 1) setOut('step');
    setTip({ x: mid.x * c.k + c.x, y: mid.y * c.k + c.y, ref: pickOf(next), pipe: next.id });
  };

  /** Arrow keys go to the nearest object that way; with Shift they move the paper. Full stop and comma go along the pipes of what is selected. */
  const keys = (e: React.KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === '.' || e.key === ',') {
      e.preventDefault();
      step(e.key === '.' ? 1 : -1);
      return;
    }
    const d = drag.current;
    if (e.key === 'Escape' && d && d.mode !== 'probe') {
      // The one act called off is the one the pointer is in the middle of: a circle goes, a pan goes back to where it set out.
      e.preventDefault();
      drag.current = null;
      setLoop(null);
      if (d.mode === 'pan' && d.moved) {
        apply(d.cam);
        useSheet.setState((x) => ({ past: x.past.slice(0, -1) }));
      }
      return;
    }
    if (e.key === 'Escape' && stepped) {
      e.preventDefault();
      setStepped(null);
      setTip(null);
      st.set({ hover: null });
      return;
    }
    if (e.key === 'Enter') {
      // Held down on what it just closed or opened, Enter does no more.
      if (e.repeat) return;
      const el = stepped || (st.hover && !st.sel) ? st.hover : st.sel;
      const aim = probable(st.hover) ? st.hover : probable(st.sel) ? st.sel : null;
      setTip(null);
      if (st.tool === 'probe' && !st.probing?.b && (aim || st.probing)) {
        // The question waits here for its second end; the first again answers nothing.
        e.preventDefault();
        setStepped(null);
        if (!st.probing) st.probeFrom(aim!);
        else if (aim) relate(aim);
      } else if (el?.startsWith('area:')) {
        e.preventDefault();
        st.goScope({ area: el.slice(5), grouped: st.scope.grouped }, { sel: null });
      } else if (stepped) {
        e.preventDefault();
        choose(el);
      } else if (el) {
        // The keyboard goes on into what the panel says about it.
        e.preventDefault();
        st.set({ sideOpen: true });
        requestAnimationFrame(() => document.getElementById('sheet-panel')?.focus({ preventScroll: true }));
      }
      return;
    }
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!dir) return;
    e.preventDefault();
    setTip(null);
    setStepped(null);
    if (e.shiftKey) {
      setOut('slide');
      apply({ ...cam.current, x: cam.current.x - dir[0] * 80, y: cam.current.y - dir[1] * 80 });
      return;
    }
    const probing = st.tool === 'probe' && st.probing && !st.probing.b;
    // A question asked of a value sets out from the thing the value is of.
    const here = probing ? (st.hover ?? headOf(st.probing!.a)) : st.sel;
    const b = here ? boundsOf(plan, [here], areas) : null;
    const from = b ? { x: b.x + b.w / 2, y: b.y + b.h / 2 } : null;
    let best: PlanNode | null = null;
    let score = Infinity;
    for (const n of plan.nodes) {
      if ((n.kind !== 'unit' && n.kind !== 'area') || n.ref === here) continue;
      const v = from && { x: n.body.x + n.body.w / 2 - from.x, y: n.body.y + n.body.h / 2 - from.y };
      const along = v ? v.x * dir[0] + v.y * dir[1] : 0;
      if (v && along < 12) continue;
      const sc = v ? along + (Math.abs(v.x * dir[1]) + Math.abs(v.y * dir[0])) * 2.2 : n.box.x + n.box.y * 0.5;
      if (sc < score) [best, score] = [n, sc];
    }
    if (!best) return;
    if (probing) {
      const { ref, body } = best;
      st.set({ hover: ref });
      setLoose(ref === headOf(st.probing!.a) ? null : { x: body.x + body.w / 2, y: body.y + body.h / 2 });
      useSheet.setState((x) => ({ ask: { n: x.ask.n + 1, frame: 'reveal', refs: [ref] } }));
    } else st.select(best.ref, { reveal: true });
  };

  // ── the overlays ───────────────────────────────────────────────────
  const question = useMemo(() => {
    const p = st.probing;
    if (!p) return null;
    const mid = (ref: string): Pt | null => {
      const pipe = lineFor(plan, ref) ?? (ref.startsWith('unit:') ? undefined : pipeFor(plan, headOf(ref)));
      if (pipe) return middle(pipe);
      const n = nodeFor(plan, headOf(ref), areas) ?? (plan.loop && headOf(ref) === `loop:${plan.loop.loop.id}` ? plan.nodes.find((x) => x.user?.role === 'supplier') : undefined);
      return n ? { x: n.body.x + n.body.w / 2, y: n.body.y + n.body.h / 2 } : null;
    };
    return { a: mid(p.a), b: p.b ? mid(p.b) : loose };
  }, [st.probing, loose, plan, areas]);

  // A probe that starts, ends or is answered leaves no loose end behind, and a drawing that changes leaves no card.
  const [probeA, probeB] = [st.probing?.a, st.probing?.b];
  useEffect(() => setLoose(null), [probeA, probeB]);
  useEffect(() => {
    setTip(null);
    setStepped(null);
  }, [plan, st.sel, st.value]);

  const selected = st.sel ? (nodeFor(plan, st.sel, areas) ?? null) : null;
  const frameSel = st.sel?.startsWith('area:') ? plan.frames.find((f) => `area:${f.area.id}` === st.sel) : undefined;
  const violetSel = !!st.value || !!st.probing;
  const hovered = plan.pipes.find((p) => p.id === (stepped ?? tip?.pipe)) ?? (st.hover ? plan.pipes.find((p) => pipeIs(p, st.hover)) : undefined);
  const ends = hovered ? plan.nodes.filter((n) => n.id === hovered.from || n.id === hovered.to) : [];
  const pipeOrder = useMemo(() => [...plan.pipes].sort((a, b) => Number(a.main) - Number(b.main)), [plan]);

  /** What a person who moves by keyboard has come to, with the reason. */
  const heard = useMemo(() => {
    const say = (ref: string) => sayRef(ref, sheet, plan, view, st.units);
    const line = plan.pipes.find((p) => p.id === stepped && p.line);
    if (stepped && st.hover) return `${line ? sayLine({ x: 0, y: 0, ref: st.hover, pipe: stepped }, sheet, plan, view, st.basis, st.units) : say(st.hover)} ${st.tool === 'probe' ? 'Enter chooses it.' : 'Enter selects it.'}`;
    if (st.tool === 'probe' && !st.probing) return `Choose the first unit or stream. ${probable(st.sel) ? `${say(st.sel)} Enter chooses it.` : ''}`;
    if (st.probing && !st.probing.b) return `First: ${say(headOf(st.probing.a))} ${probable(st.hover) && st.hover !== headOf(st.probing.a) ? `Second: ${say(st.hover)} Enter chooses it.` : 'Choose the second.'}`;
    return st.sel ? say(st.sel) : '';
  }, [sheet, plan, view, stepped, st.basis, st.units, st.sel, st.hover, st.tool, st.probing]);

  const cursor = st.tool === 'pan' || space ? 'grab' : st.tool === 'probe' || st.tool === 'region' ? 'crosshair' : tip ? 'pointer' : 'default';
  // A unit whose name is alongside it needs no card.
  const plainUnit = !!tip && !tip.pipe && tip.ref.startsWith('unit:') && (!!plan.loop || (detail === 'full' && s < 1.35));

  return (
    <div
      ref={wrap}
      className="of-sheet absolute inset-0 overflow-hidden outline-none"
      tabIndex={0}
      role="application"
      aria-label={`${sheet.title} flowsheet. Arrow keys move between equipment. Period and comma step along the pipes of the selected unit. Enter opens an area. P starts Probe, which shows how two items are related.`}
      data-testid="sheet-canvas"
      data-scope={plan.key}
      onKeyDown={(e) => {
        wrap.current?.removeAttribute('data-by');
        keys(e);
      }}
      onBlur={() => {
        wrap.current?.removeAttribute('data-by');
        if (stepped) {
          setStepped(null);
          setTip(null);
          st.set({ hover: null });
        }
      }}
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
            <g key={f.area.id} className={cx('of-frame', lit.on && 'of-dim')} data-pick={`area:${f.area.id}`} data-enter={f.area.id} data-frame="">
              <rect x={f.box.x} y={f.box.y} width={f.box.w} height={f.box.h} rx={12} />
            </g>
          ))}
          {pipeOrder.map((p) => (
            <Pipe
              key={p.id}
              pipe={p}
              view={view}
              label={laid.labels.get(p.id)}
              s={s}
              far={far}
              outlined={p.streams.some((x) => marks.set.has(`stream:${x.key}`))}
              dim={!lineLit(p)}
              lit={pointedPipes.has(p.id) || near.has(p.id)}
              selected={isSelected(p) || pointedPipes.has(p.id)}
              violet={isViolet(p)}
              proposed={p.streams.some((x) => marks.draft.has(`stream:${x.key}`))}
            />
          ))}
          {hovered && <Pipe pipe={hovered} view={view} s={s} far={far} raised violet={isViolet(hovered)} />}
          {plan.frames.map((f) => (
            <g key={f.area.id} className={cx('of-frame', lit.on && 'of-dim')} pointerEvents="none">
              <text x={f.box.x + 18} y={f.box.y + 14 + 13 * Math.min(s, 5)} fontSize={Math.min(16 * Math.min(s, 5), FRAME_PAD.top - 18)}>
                {f.area.label}
              </text>
            </g>
          ))}
          {frameSel && <Brackets box={frameSel.box} s={s} violet={violetSel} />}
          {selected && <Brackets box={plan.loop || selected.kind !== 'unit' ? selected.body : selected.box} s={s} violet={violetSel} />}
          {st.region.length > 0 && plan.nodes.filter((n) => n.kind === 'unit' && st.region.includes(n.ref)).map((n) => <Brackets key={n.id} box={n.box} s={s * 0.7} violet={false} />)}
          {ends.map((n) => (n.kind === 'unit' || n.kind === 'area') && <rect key={n.id} className="of-lit-end" x={n.body.x - 7} y={n.body.y - 7} width={n.body.w + 14} height={n.body.h + 14} rx={n.kind === 'area' ? 16 : 9} strokeWidth={2 * s} />)}
          {plan.loop && <NoSupplier scene={plan.loop} s={s} />}
          {plan.nodes.map((n) => {
            const dim = !nodeLit(n);
            const { quiet, size: sizes } = laid.seats;
            const own = sizes.get(n.id) ?? s;
            if (n.kind === 'unit') {
              const named = st.sel === n.ref || st.hover === n.ref || ends.includes(n) || (lit.on && !dim);
              // One that is named whatever the distance has no place of its own in a plant seen from so far.
              return <UnitNode key={n.id} node={n} view={view} s={far && named ? large : own} detail={detail} names={namesShow(s, detail === 'full')} dim={dim} violet={violet.nodes.has(n.ref) || (violetSel && st.sel === n.ref)} mark={marks} far={far || quiet.has(n.id)} mute={quiet.has(`over:${n.id}`)} short={quiet.has(`short:${n.id}`)} lead={st.trace && st.trace.target === n.ref ? words(showValue(st.trace, st.units)) : null} ports={ports.get(n.id)} onLoop={laid.loop?.units.get(n.id)} numbered={laid.callouts.find((c) => c.on === n.id)?.box.w} named={named} />;
            }
            if (n.kind === 'area') return <AreaNode key={n.id} node={n} view={view} s={s} head={own} dim={dim} violet={n.area!.unitIds.some((u) => violet.nodes.has(`unit:${u}`))} mark={marks} onOpen={st.tool === 'pick'} />;
            return <EndNode key={n.id} node={n} s={own} dim={dim} far={far || (quiet.has(n.id) && st.hover !== n.ref && st.sel !== n.ref)} reading={n.kind === 'end' && view.lens !== 'process' ? view.pipe(n.streams!, { returns: false, main: false }).label : null} diff={n.kind === 'end' ? endDiffers(n.streams!, marks) : null} />;
          })}
          {laid.loop?.words.map((w) => (
            <LoopWords key={w.key} word={w} s={s} ink={wordInk(w, view)} on={!!w.ref && st.value === w.ref} hover={!!w.ref && st.hover === w.ref} dim={lit.on && !(w.ref?.startsWith('unit:') ? lit.units.has(w.ref) : lit.all)} pinned={!!w.ref && w.kind !== 'moved' && marks.pinned.has(w.ref)} />
          ))}
          {st.pointed.map((r) => {
            const n = nodeFor(plan, r, areas);
            const out = plan.loop ? 0 : 8;
            return n ? <rect key={r} className="of-pointed" x={n.box.x - out} y={n.box.y - out} width={n.box.w + 2 * out} height={n.box.h + 1.5 * out} rx={8} strokeWidth={2 * s} /> : null;
          })}
          {question && (
            <g className="of-question" pointerEvents="none" data-testid="sheet-question">
              {/* Where the loop itself is lit between the two, it is the answer. */}
              {question.a && question.b && !lit.loop && (
                <path
                  d={`M${question.a.x} ${question.a.y}Q${(question.a.x + question.b.x) / 2} ${Math.min(question.a.y, question.b.y) - Math.abs(question.a.x - question.b.x) * 0.18 - 30} ${question.b.x} ${question.b.y}`}
                  strokeWidth={2.4 * s}
                  strokeDasharray={`${7 * s} ${6 * s}`}
                />
              )}
              {[question.a, question.b].map((p, i) => p && (
                <g key={i} transform={`translate(${p.x} ${p.y}) scale(${large})`}>
                  <circle r={11} />
                  <text y={4} textAnchor="middle" fontSize={12}>
                    {i === 0 ? 'A' : 'B'}
                  </text>
                </g>
              ))}
            </g>
          )}
          {laid.chips.map((c) => (
            <g key={c.id} pointerEvents="none">
              {c.leader && <path className={cx('of-chip-leader', c.card.look === 'quiet' && 'of-quiet')} d={`M${c.leader[0].x} ${c.leader[0].y}L${c.leader[1].x} ${c.leader[1].y}`} strokeWidth={1.2 * s} />}
              <CardMark at={c} s={c.s} />
            </g>
          ))}
          {laid.callouts.map((c) => <CalloutMark key={c.rows[0].n} c={c} s={large} lit={st.mark} onPoint={(n) => !drag.current && st.set({ mark: n })} />)}
          {loop && <path className="of-band" d={`M${loop.map((p) => `${p.x} ${p.y}`).join('L')}Z`} strokeWidth={1.5 * s} />}
        </g>
      </svg>
      <p className="sr-only" aria-live="polite" data-testid="sheet-heard">
        {heard}
      </p>
      {tip && !drag.current && !plainUnit && <HoverCard at={tip} sheet={sheet} plan={plan} view={view} basis={st.basis} units={st.units} size={size} toGlass={toGlass} />}
      {ready && bare && (
        <div className="absolute z-[4] of-float px-3.5 py-2.5 text-[13px] leading-[18px] flex items-center gap-3 -translate-x-1/2 -translate-y-1/2" style={{ left: free.left + (size.w - free.left - free.right) / 2, top: free.top + (size.h - free.top - free.bottom) / 2 }} role="status" data-testid="sheet-bare">
          This part of the flowsheet is empty.
          <button type="button" className="btn btn-sm" onPointerDown={(e) => e.stopPropagation()} onClick={() => (useSheet.getState().remember(), glide(fitNow()))}>
            Fit flowsheet
          </button>
        </div>
      )}
      {ready && mapBox(plan, resting, size, free) && <OverviewMap plan={plan} cam={resting} size={size} free={free} onMove={(c) => apply(c)} onStart={() => useSheet.getState().remember()} />}
    </div>
  );
}
