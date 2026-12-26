// The camera over the drawing. It lives outside React: a gesture moves the world's transform directly, and React draws
// again only when the scale passes a step that changes what is legible, so a plant of a hundred streams follows the
// hand. The store keeps the camera once the hand rests.
//
// Nothing moves the drawing but a person, a new drawing, or a window of another size. A panel that opens leaves it
// where it stands; when that would hide the selection the drawing moves by the least that uncovers it, and goes back
// when the panel closes. A drawing shown whole with nothing on it selected stays whole, and so does one that a
// comparison opens beside: the panel takes its own room.
// A pin opened again brings the camera it was kept with, which comes down once, before the page is seen.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useStore } from '@/store';
import { bring, clampK, detailAt, fitClear, fitTo, freeBox, MAX_K, near, roomIs, sameRoom, staysWhole, textHeld, textScale, type Detail, type Insets } from './camera';
import { extentsOf, runsOf } from './extent';
import { useHeld } from './held';
import type { Box, Pt } from './layout';
import type { LensView } from './lens';
import type { Marks } from './marks';
import { mapBox } from './OverviewMap';
import { boundsOf, type Plan } from './plan';
import { useScale } from './scale/store';
import { useSheet, type Camera } from './state';

/** The legend's height in the lens with the most to say, over a plant and over a loop. */
const LEGEND_TALL = { plant: 220, loop: 230 };
/** How far the drawing shrinks to keep the selection whole beside a panel, where moving it is not enough. */
const NARROWED = 0.6;

/** Whether a part of a drawing takes in nearly all of it; `of` is the drawing's size, as a camera keeps it. */
const holds = (part: Box, of: string) => {
  const [w, h] = of.split('x').map(Number);
  return part.x < w * 0.02 && part.y < h * 0.02 && part.x + part.w > w * 0.98 && part.y + part.h > h * 0.98;
};

export function useCamera({ plan, view, marks, areas, free, wrap, world, paper, onScale }: {
  plan: Plan;
  view: LensView;
  marks: Marks;
  areas: Map<string, string>;
  free: Insets;
  wrap: RefObject<HTMLDivElement>;
  world: RefObject<SVGGElement>;
  paper: RefObject<SVGPatternElement>;
  onScale: (k: number) => void;
}) {
  const st = useSheet();
  const reduced = useStore((x) => x.ui.reducedMotion);
  const cam = useRef<Camera>({ x: 0, y: 0, k: 1 });
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [steps, setS] = useState(1);
  const [detail, setDetail] = useState<Detail>('full');
  const [resting, setResting] = useState<Camera>(cam.current);
  const raf = useRef(0);
  /** Where a glide under way will rest. */
  const heading = useRef<Camera | null>(null);
  const settle = useRef<number>();
  const idle = useRef(0);
  const live = useRef({ size, free });
  live.current = { size, free };
  /** Tells one drawing of a scope from another: the same plant set out for a stage of another shape. */
  const drawing = `${Math.round(plan.w)}x${Math.round(plan.h)}`;
  const drawingRef = useRef(drawing);
  drawingRef.current = drawing;
  /** The camera that last showed the drawing whole; while it stands the drawing follows the window. */
  const fitted = useRef<Camera | null>(null);
  const isWhole = useCallback((c: Camera) => !!fitted.current && near(fitted.current, c), []);

  const stop = useCallback(() => {
    cancelAnimationFrame(raf.current);
    heading.current = null;
  }, []);
  /** Calls off a rest that was on its way. */
  const waits = useCallback(() => {
    window.clearTimeout(settle.current);
    cancelAnimationFrame(idle.current);
  }, []);
  /** The hand rests: the store and the page take the camera as it stands. */
  const rest = useCallback(() => {
    waits();
    // A glide that set out since this rest was called for has one of its own. The place it leaves, kept now, would read
    // as a step back and turn it round.
    if (heading.current) return;
    const { x, y, k } = cam.current;
    const aside = pushed.current && near(pushed.current.to, cam.current) ? pushed.current.from : null;
    useSheet.getState().setCam({ x, y, k, whole: isWhole(cam.current), of: drawingRef.current, ...(aside && { from: { x: aside.x, y: aside.y, k: aside.k } }) });
    setS(textScale(k));
    setDetail(detailAt(k));
    setResting(cam.current);
    onScale(k);
  }, [onScale, isWhole, waits]);
  const apply = useCallback(
    /** `lands` says that the drawing comes to rest here at once, so its words take their own size. */
    (c: Camera, lands = false) => {
      cam.current = c;
      world.current?.setAttribute('transform', `translate(${c.x} ${c.y}) scale(${c.k})`);
      const step = 24 * c.k * (c.k < 0.35 ? 4 : c.k < 0.7 ? 2 : 1);
      paper.current?.setAttribute('patternTransform', `translate(${c.x % step} ${c.y % step})`);
      paper.current?.setAttribute('width', String(step));
      paper.current?.setAttribute('height', String(step));
      setS((was) => (lands ? textScale(c.k) : textHeld(c.k, was)));
      setDetail((was) => detailAt(c.k, lands ? undefined : was));
      // The hand rests once a frame has come and gone with no more of the gesture: on a slow machine the steps that wait
      // behind a long frame come first, and the words are not set again in the middle of it.
      waits();
      settle.current = window.setTimeout(() => (idle.current = requestAnimationFrame(rest)), 90);
    },
    [rest, waits, world, paper],
  );
  const glide = useCallback(
    (to: Camera) => {
      stop();
      const from = cam.current;
      if (reduced || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        apply(to, true);
        return;
      }
      heading.current = to;
      const t0 = performance.now();
      const tick = (t: number) => {
        const f = Math.min(1, (t - t0) / 300);
        const e = 1 - Math.pow(1 - f, 3);
        // The scale moves by ratio, so a long zoom keeps an even pace.
        const k = from.k * Math.pow(to.k / from.k, e);
        const w = to.k === from.k ? e : (k - from.k) / (to.k - from.k);
        apply(f < 1 ? { k, x: from.x + (to.x - from.x) * w, y: from.y + (to.y - from.y) * w } : to);
        if (f < 1) raf.current = requestAnimationFrame(tick);
        else heading.current = null;
      };
      raf.current = requestAnimationFrame(tick);
    },
    [apply, reduced, stop],
  );
  useEffect(() => () => {
    cancelAnimationFrame(raf.current);
    waits();
  }, [waits]);

  /** What stands over the drawing inside the free canvas, on its glass: the legend, and the held result's card. */
  const floats = useCallback((): { legend: Box[]; card: Box[] } => {
    // The legend stands over the drawing's corner. Open, it counts at the height of the tallest lens, so a lens moves nothing.
    const r = wrap.current?.parentElement?.querySelector('[data-testid=sheet-legend]')?.getBoundingClientRect();
    const w = wrap.current?.getBoundingClientRect();
    const h = r ? Math.max(r.height, r.height > 60 ? LEGEND_TALL[plan.loop ? 'loop' : 'plant'] : 0) : 0;
    const card = wrap.current?.parentElement?.querySelector('[data-testid=held]')?.getBoundingClientRect();
    return {
      legend: r && w ? [{ x: r.left - w.left, y: r.bottom - w.top - h, w: r.width, h }] : [],
      card: card && w ? [{ x: card.left - w.left, y: card.top - w.top, w: card.width, h: card.height }] : [],
    };
  }, [plan, wrap]);
  const fitCam = useCallback(
    (over = floats()): Camera => {
      const { size, free } = live.current;
      // Units stand at the very top of a plant's own drawing, with a reading over them.
      const head = plan.loop || plan.key === 'plant:grouped' ? 0 : 30;
      return fitClear(plan, { x: 0, y: -head, w: plan.w, h: plan.h + head * 1.6 }, size, free, [...over.legend, ...over.card]);
    },
    [plan, floats],
  );
  const fitNow = useCallback((over?: ReturnType<typeof floats>) => (fitted.current = fitCam(over)), [fitCam]);
  /** The scale that shows the drawing whole. */
  const wholeK = useCallback(() => fitCam().k, [fitCam]);
  const zoomAt = useCallback(
    (p: Pt, by: number, smooth = false) => {
      // Presses that follow each other fast add up: the next starts from where the last is going.
      const c = (smooth && heading.current) || cam.current;
      const k = clampK(c.k * by);
      const next = { k, x: p.x - ((p.x - c.x) / c.k) * k, y: p.y - ((p.y - c.y) / c.k) * k };
      if (smooth) glide(next);
      else {
        stop();
        apply(next);
      }
    },
    [apply, glide, stop],
  );
  /** Keyboard and button zoom favour the selection, then the middle of the free canvas. */
  const zoomPoint = useCallback((): Pt => {
    const { free: f, size: z } = live.current;
    const mid = { x: f.left + (z.w - f.left - f.right) / 2, y: f.top + (z.h - f.top - f.bottom) / 2 };
    const sel = useSheet.getState().sel;
    const b = sel ? boundsOf(plan, [sel], areas) : null;
    if (!b) return mid;
    const c = cam.current;
    const p = { x: (b.x + b.w / 2) * c.k + c.x, y: (b.y + b.h / 2) * c.k + c.y };
    return p.x > 0 && p.y > 0 && p.x < z.w && p.y < z.h ? p : mid;
  }, [plan, areas]);
  /** The canvas and its insets as they stand now: a panel that opens with a request has changed the canvas before React
   *  has read its size. One that has taken its own width beside the drawing covers nothing on it, so the inset set for
   *  its coming goes. */
  const stage = useCallback((): [{ w: number; h: number }, Insets] => {
    const el = wrap.current;
    const { size, free } = live.current;
    const now = el ? { w: el.clientWidth, h: el.clientHeight } : size;
    return [now, now.w < size.w && now.w <= size.w - free.right ? { ...free, right: 0 } : free];
  }, [wrap]);
  /** The camera from which these boxes stand in the free canvas, clear of the legend, the held card and the map: moved by
   *  the least that does it, and drawn smaller down to `least` where that is let. Null where none does. */
  const fully = useCallback(
    (c: Camera, boxes: (k: number) => Box[], least = 1): Camera | null => {
      const [[z, f], { legend, card }] = [stage(), floats()];
      return bring(c, boxes, z, f, (at) => [...legend, ...card, mapBox(plan, at, z, f)].filter((o): o is Box => !!o), least);
    },
    [plan, stage, floats],
  );
  /** The same, and what no camera clears comes into the free canvas alone; what is larger than that stays while any of it is in sight. */
  const into = useCallback(
    (c: Camera, boxes: (k: number) => Box[], least = 1): Camera => {
      const now = boxes(c.k);
      const to = now.length ? fully(c, boxes, least) : c;
      if (to) return to;
      const [z, f] = stage();
      const pad = 24;
      const slide = (lo: number, hi: number, min: number, max: number) => (hi - lo > max - min ? (lo > max || hi < min ? (min + max) / 2 - (lo + hi) / 2 : 0) : lo < min ? min - lo : hi > max ? max - hi : 0);
      const [x, y] = [Math.min(...now.map((o) => o.x)), Math.min(...now.map((o) => o.y))];
      const [w, h] = [Math.max(...now.map((o) => o.x + o.w)), Math.max(...now.map((o) => o.y + o.h))];
      return { ...c, x: c.x + slide(x * c.k + c.x, w * c.k + c.x, f.left + pad, z.w - f.right - pad), y: c.y + slide(y * c.k + c.y, h * c.k + c.y, f.top + pad, z.h - f.bottom - pad) };
    },
    [fully, stage],
  );
  const extents = useCallback((refs: (string | null)[]) => (k: number) => extentsOf(plan, view, marks, areas, st.units, refs, k), [plan, view, marks, areas, st.units]);
  /** Goes there from where the drawing is on its way to, and says where that is. */
  const uncover = useCallback((boxes: (k: number) => Box[]): Camera => {
    const c = heading.current ?? cam.current;
    const to = into(c, boxes);
    if (!near(to, c)) glide(to);
    return to;
  }, [into, glide]);

  /** Things with their surroundings: about two units' width of context on each side. */
  const inPlace = (refs: string[]): Camera | null => {
    const b = boundsOf(plan, refs, areas);
    return b && into(fitTo({ x: b.x - 260, y: b.y - 170, w: b.w + 520, h: b.h + 340 }, live.current.size, live.current.free, 10, 1.15), extents(refs), 0.8);
  };
  /** The selection in its place: where a camera kept over a drawing of another shape comes down. */
  const onSelection = (): Camera | null => {
    const sel = useSheet.getState().sel;
    return sel ? inPlace([sel]) : null;
  };

  const measure = useCallback(() => {
    const el = wrap.current;
    if (el) setSize((s) => (s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }));
  }, [wrap]);
  useLayoutEffect(() => {
    if (!wrap.current) return;
    const o = new ResizeObserver(measure);
    o.observe(wrap.current);
    return () => o.disconnect();
  }, [wrap, measure]);
  // A panel that comes or goes has changed the canvas by the time it is drawn, so its size is read with the insets.
  useLayoutEffect(measure, [measure, free]);

  // A new drawing takes its own kept camera, or shows itself whole; another run of the plant keeps the view it stands
  // in. A request then frames what it names.
  const drawn = useRef({ key: '', drawing: '', ask: -1 });
  /** The camera an area was left with, before a request framed something in it. */
  const passed = useRef<Camera | null>(null);
  const ready = size.w > 0;
  // A pin keeps the part of the drawing that is in sight, so the free canvas says where it stands each time it changes.
  useLayoutEffect(() => {
    roomIs(ready ? freeBox(size, free) : null);
    return () => roomIs(null);
  }, [ready, size, free]);
  useLayoutEffect(() => {
    if (!ready) return;
    const was = drawn.current;
    const asked = st.ask;
    const fresh = was.key !== plan.key || was.drawing !== drawing;
    drawn.current = { key: plan.key, drawing, ask: asked.n };
    if (fresh) {
      const { cams, compare } = useSheet.getState();
      const kept = cams[plan.key];
      // The store has the camera of the last rest, and the drawing may be on its way to another.
      const stays = was.key === plan.key && staysWhole(heading.current ?? cam.current, fitted.current, pushed.current, !!compare && !room.current.compared);
      stop();
      const whole = fitNow();
      apply(!kept || kept.whole || stays ? whole : kept.of && kept.of !== drawing ? (onSelection() ?? whole) : kept, true);
    }
    if (was.ask === asked.n || (was.ask === -1 && asked.frame !== 'focus')) return;
    if (asked.frame === 'fit') {
      glide(fitNow());
      return;
    }
    if (asked.frame === 'focus') {
      const to = inPlace(asked.refs);
      if (to && fresh) {
        passed.current = useSheet.getState().cams[plan.key] ?? null;
        apply(to, true);
      } else if (to) glide(to);
      return;
    }
    const c = heading.current ?? cam.current;
    const ends = extents(asked.refs);
    const way = asked.way?.filter((r) => !asked.refs.includes(r)) ?? [];
    // The two ends of a question come into sight with the way between them, where the drawing then stays readable, and
    // the ends alone where it would not. Where they stand in sight already nothing moves.
    const to = asked.way ? fully(c, (k) => [...ends(k), ...extents(way.filter((r) => r.startsWith('unit:')))(k), ...runsOf(plan, way.filter((r) => r.startsWith('stream:')))], 0.6) ?? into(c, ends, 0.3) : into(c, ends);
    if (!near(to, c)) glide(to);
    // Size and insets are read as they stand when a request comes; a panel that opens moves nothing by itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, plan.key, drawing, st.ask.n]);

  const keptCam = st.cams[plan.key];
  /**
   * Where the camera of a pin opened again comes down. In the room it was kept in, that is exactly where it stood, and a
   * drawing that was in sight whole is so again beside the pin's card. In another room it shows the same part of the
   * drawing whole, as large as it fits, moved by the least that keeps what was read in sight and clear of the legend, the
   * held card and the map.
   */
  const comeBack = ({ x, y, k, whole, of, box }: Camera): Camera => {
    const { size, free } = live.current;
    const kept = { x, y, k };
    const other = !!of && of !== drawing;
    // One that showed the drawing whole does so again beside its card, which came down after the view was kept.
    if (box && !other && !whole && sameRoom(kept, box, size, free)) return kept;
    // Set out for a window of another shape the drawing has other places. One that was all in sight is so again, beside
    // the card of what was kept, and any other comes down on what was selected.
    const all = whole || (other && !!box && holds(box, of!));
    const to = all ? fitNow() : other ? (onSelection() ?? fitNow()) : box ? fitTo(box, size, free, 0, MAX_K) : kept;
    const { probing: p, value, sel } = useSheet.getState();
    return into(to, extents(p?.b ? [p.a, p.b] : [value ?? sel]), 0.8);
  };
  // A pin's camera comes down as the drawing does, and the store then holds where, so the held card is of that place.
  useLayoutEffect(() => {
    if (!ready || keptCam?.box === undefined) return;
    stop();
    pushed.current = null;
    apply(comeBack(keptCam), true);
    rest();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, keptCam]);

  // The kept camera changed under the canvas: a step back.
  const kept = useRef({ of: '', any: false });
  useEffect(() => {
    const over = passed.current;
    passed.current = null;
    const was = kept.current;
    kept.current = { of: `${plan.key}/${drawing}`, any: !!keptCam };
    // A place left before the drawing had come to rest there has no camera of its own: it was shown whole.
    if (!keptCam && was.any && was.of === kept.current.of && ready) return void glide(fitNow());
    if (keptCam === over) return;
    if (!keptCam || keptCam.box !== undefined || !ready) return;
    if (keptCam.of && keptCam.of !== drawingRef.current) {
      const to = keptCam.whole ? fitNow() : onSelection();
      if (to) glide(to);
      return;
    }
    // A step back in the middle of a glide is measured from where the glide would end, so it turns round.
    const c = heading.current ?? cam.current;
    const apart = (a: Camera) => Math.abs(a.x - c.x) + Math.abs(a.y - c.y) + Math.abs(a.k - c.k) * 100 > 0.5;
    if (!apart(keptCam)) return;
    // A camera that showed the drawing whole shows it whole in the room there is now, a panel open or closed since.
    const to = keptCam.whole ? fitNow() : keptCam;
    if (apart(to)) glide(to);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keptCam]);

  const room = useRef({ win: '', w: 0, h: 0, covers: '', compared: false });
  /** Where a panel pushed the drawing from and the room there was then, while nobody has moved it since. */
  const pushed = useRef<{ from: Camera; to: Camera; covers: string } | null>(null);
  useEffect(() => {
    // Under the scale stage the drawing waits as it was left, whatever the panels do.
    if (!ready || useScale.getState().stop) return;
    const was = room.current;
    const win = `${window.innerWidth}x${window.innerHeight}`;
    const covers = `${free.left}/${free.right}/${free.bottom}/${size.w}`;
    const w = size.w - free.left - free.right;
    const h = size.h - free.bottom;
    const { sel, compare } = useSheet.getState();
    room.current = { win, w, h, covers, compared: !!compare };
    const c = heading.current ?? cam.current;
    // Both runs of a comparison are looked at in one place, so a drawing that was fitted as it begins is fitted beside it,
    // one that the runs drawer had moved for the selection among them.
    if (was.win && compare && !was.compared && staysWhole(c, fitted.current, pushed.current, true)) {
      pushed.current = null;
      const to = fitNow();
      if (!near(to, c)) glide(to);
      return;
    }
    if (!was.win || was.covers === covers) return;
    // A panel at the side closed, or the table under the drawing.
    const more = (w > was.w && h >= was.h) || (h > was.h && w >= was.w);
    // A panel closes in two steps, so a drawing that nobody has moved since goes on knowing where it was pushed from.
    const p = pushed.current && was.win === win && near(pushed.current.to, c) ? pushed.current : null;
    pushed.current = more ? null : p;
    if (p && more) {
      // With another panel still open it goes back only as far as that one leaves the selection in sight.
      const to = sel && p.covers !== covers ? into(p.from, extents([sel]), NARROWED) : p.from;
      if (!near(to, p.from)) pushed.current = { ...p, to };
      glide(to);
      return;
    }
    if (isWhole(c)) {
      const to = fitCam();
      // The drawing follows the window, makes room for a panel while nothing on it is in hand, and takes back what a
      // panel gives.
      const all = !sel || sel.startsWith('loop:');
      if (was.win !== win || (all && w < was.w) || to.k > c.k * 1.0001) {
        fitted.current = to;
        if (!near(to, c)) glide(to);
        return;
      }
    }
    if (!sel) return;
    const to = into(c, extents([sel]), NARROWED);
    if (near(to, c)) return;
    pushed.current = p ? { ...p, to } : { from: c, to, covers: was.covers };
    glide(to);
    // What a lens or a run writes over the selection moves nothing by itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, size, free, plan, areas, !!st.compare, isWhole, fitCam, fitNow, glide]);

  // A result held on the sheet lays its card over the drawing's corner. One shown whole makes room for it, as for any
  // panel, and takes the corner back when the card goes; a camera a person has moved stays.
  const card = useHeld((h) => (h.held ? h.tall : 0));
  const carded = useRef(card);
  useEffect(() => {
    if (carded.current === card) return;
    carded.current = card;
    const c = heading.current ?? cam.current;
    if (!ready || useScale.getState().stop || !isWhole(c)) return;
    const to = fitNow();
    if (!near(to, c)) glide(to);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card, ready]);

  return { cam, size, ready, steps, detail, resting, apply, glide, stop, fitNow, wholeK, zoomAt, zoomPoint, uncover };
}
