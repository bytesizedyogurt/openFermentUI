// The scale stage. It takes the drawing's place inside the shell, and a person on it can always say how large the thing on
// the glass is, whose record it comes from, and how to get home.
//
// The sheet stays mounted and untouched underneath. Hands move the camera in the store (store.ts); this file turns them
// into metres, eases a jump from one view to the next, and draws what every view shares.
import { Component, createElement, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode, type RefObject } from 'react';
import { ArrowLeftToLine, ArrowUp, ChevronRight, ChevronsLeftRight, ChevronsRightLeft, ExternalLink, Maximize, Minus, Plus, Undo2 } from 'lucide-react';
import { cx } from '@/components/ui';
import { useStore } from '@/store';
import { plantName, targetOf, type FlowsheetSheet } from '@/lib/sheet';
import type { ScaleStop } from '@/lib/scales';
import { begins, Fingers, listen, type Turn } from '@/lib/gesture';
import { goesOn, keyOf } from '../hands';
import { named, runWords, useHeld } from '../held';
import { askAbout } from '../bits';
import { LENSES } from '../Chrome';
import { useSheet } from '../state';
import { tell } from '../tell';
import { onePress, oneTurn } from './edge';
import { emptyBetween, handRoute, lengthWords, MAP, nearness, niceLength, pressed, routeOf } from './ladder';
import { glassOf, STRIP } from './inward/glass';
import { Tiny, wide } from './inward/ink';
import { OnItsWay } from './OnItsWay';
import { Paths } from './Paths';
import { RULER, Ruler } from './Ruler';
import { calm, drawnOn, seatOf } from './passage';
import { endOf, hasShares, stopOf, useScale, type End, type Flat } from './store';
import type { Metric, ScaleCam, Schematic } from './types';
import { focusOf, homeOf, isMetric, nearOf, sameWorld, specOf, worldOf } from './views';
import { across, heard, isGeneral, standingOf } from './words';
import './scale.css';

/** What floats over the glass, in pixels from its edges; the rest is clear. */
const TOP = 116;
/** The held result's line is under the title. */
const HELD = 44;
/** Under this width the paths take their own line under the title, and the ways to the next views are over the
 *  glass's own buttons. */
const SLIM = 620;
/** Under this width the choice of what zooming does is one button. */
const BRIEF = 530;
/** Under this width an open side panel has to go before a drawing fits. */
const THIN = 340;
/** From this width a short line fits to the right of the pinned value. */
const ROW = 660;
const FOOT = 78;
const SIDE = 22;
/** How far the hatched border of a general reference comes in. */
const BAND = 9;
/** The sheet's own keys, which have nothing to act on here. */
const ON_SHEET: Record<string, string> = { v: 'Pick', p: 'Probe', u: 'The utility list', n: 'Neighbours', '[': 'Upstream', ']': 'Downstream', '0': 'Full size' };

interface Shown {
  stop: ScaleStop;
  cam: ScaleCam;
  flat: Flat;
  fade: number;
  /** What the ruler reads: the width between two views, while the glass goes from one to the other. */
  span: number | null;
}

/** The least of a drawing left where a jump trades it for the next, so the glass is never bare. */
const FAINT = 0.3;

/** A hand that crosses into the next view keeps the last one under it until the new one is in: the drawing taken off the
 *  glass is put back beneath, goes with the hand where the two share their coordinates, and is dropped once covered. */
function useUnder(ink: RefObject<SVGGElement>, shown: Shown, by: 'jump' | 'hand', still: boolean, middle: { x: number; y: number }, short: number) {
  const was = useRef<{ node: SVGGElement | null; shown: Shown; k: number } | null>(null);
  const under = useRef<{ node: SVGGElement; shown: Shown; k: number } | null>(null);
  const k = short / shown.cam.span;
  useLayoutEffect(() => {
    const now = ink.current;
    const old = was.current;
    if (now && old?.node && old.node !== now && !old.node.isConnected && by === 'hand' && !still) {
      under.current?.node.remove();
      const { node } = old;
      node.classList.remove('sc-in');
      node.setAttribute('aria-hidden', 'true');
      node.style.pointerEvents = 'none';
      now.parentNode!.insertBefore(node, now);
      under.current = { node, shown: old.shown, k: old.k };
      const drop = () => {
        node.remove();
        if (under.current?.node === node) under.current = null;
      };
      const run = node.animate([{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }], { duration: 240 });
      run.onfinish = drop;
      run.oncancel = drop;
    }
    was.current = { node: now, shown, k };
    const u = under.current;
    if (u && isMetric(u.shown.stop) && isMetric(shown.stop) && sameWorld(u.shown.stop, shown.stop)) {
      const f = k / u.k;
      const [x, y] = [middle.x * (1 - f) + (u.shown.cam.cx - shown.cam.cx) * k, middle.y * (1 - f) + (u.shown.cam.cy - shown.cam.cy) * k];
      u.node.setAttribute('transform', `translate(${x} ${y}) scale(${f})`);
    }
  });
  useEffect(() => () => under.current?.node.remove(), []);
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Between two widths by ratio, so a long zoom keeps an even pace. */
const byRatio = (a: number, b: number, t: number) => a * Math.pow(b / a, t);
function between(a: ScaleCam, b: ScaleCam, t: number): ScaleCam {
  const span = byRatio(a.span, b.span, t);
  const w = Math.abs(a.span - b.span) < 1e-9 * a.span ? t : (span - a.span) / (b.span - a.span);
  return { span, cx: lerp(a.cx, b.cx, w), cy: lerp(a.cy, b.cy, w) };
}

/** The glass as it is drawn now: the store's own, or on its way there after a jump. */
function useShown(target: Shown, move: { n: number; by: 'jump' | 'hand' }, still: boolean, seat: () => Pick<Shown, 'cam' | 'flat'> | null, ready: boolean) {
  const [mid, setMid] = useState<Shown | null>(null);
  const last = useRef<Shown | null>(null);
  const seen = useRef(-1);
  const raf = useRef(0);
  const goal = useRef(target);
  goal.current = target;
  /** The frame on the glass while it is on its way; null while it rests. */
  const flying = useRef<Shown | null>(null);
  flying.current = mid;
  const halt = useCallback(() => {
    cancelAnimationFrame(raf.current);
    flying.current = null;
    setMid(null);
  }, []);
  useLayoutEffect(() => {
    if (!ready || seen.current === move.n) return;
    seen.current = move.n;
    cancelAnimationFrame(raf.current);
    const from = last.current;
    const to = goal.current;
    if (still || move.by === 'hand') {
      setMid(null);
      return;
    }
    const join = !!from && (from.stop.id === to.stop.id || sameWorld(from.stop, to.stop));
    const [mFrom, mTo] = [!!from && isMetric(from.stop), isMetric(to.stop)];
    // Closer or wider, for two views that share no coordinates: the one falls away as the other comes up.
    const wider = !from ? to.stop.direction === 'out' : mFrom && mTo ? to.cam.span > from.cam.span : to.stop.direction === 'out' && (from.stop.direction !== 'out' || !mFrom);
    const out = (from && focusOf(from.stop)) ?? { x: from?.cam.cx ?? 0, y: from?.cam.cy ?? 0 };
    const long = join ? 380 : from ? 460 : 300;
    // The first view opens out of the place its thing has on the sheet.
    const place = from ? null : seat();
    const cut = from ? 0.42 : 0;
    const t0 = performance.now();
    const ease = (t: number) => 1 - Math.pow(1 - t, 3);
    const frame = (now: number) => {
      const t = Math.max(0, Math.min(1, (now - t0) / long));
      if (t >= 1) {
        setMid(null);
        return;
      }
      const span = mFrom && mTo ? byRatio(from!.cam.span, to.cam.span, ease(t)) : to.span;
      if (place) {
        const e = ease(t);
        const w = Math.abs(place.flat.zoom - to.flat.zoom) < 1e-6 ? e : (byRatio(place.flat.zoom, to.flat.zoom, e) - place.flat.zoom) / (to.flat.zoom - place.flat.zoom);
        setMid({ stop: to.stop, cam: between(place.cam, to.cam, e), flat: { x: lerp(place.flat.x, to.flat.x, w), y: lerp(place.flat.y, to.flat.y, w), zoom: byRatio(place.flat.zoom, to.flat.zoom, e) }, fade: 1, span });
        raf.current = requestAnimationFrame(frame);
        return;
      }
      if (join && from) setMid({ stop: t < 0.5 ? from.stop : to.stop, cam: between(from.cam, to.cam, ease(t)), flat: { x: lerp(from.flat.x, to.flat.x, ease(t)), y: lerp(from.flat.y, to.flat.y, ease(t)), zoom: byRatio(from.flat.zoom, to.flat.zoom, ease(t)) }, fade: 1, span });
      else if (from && t < cut) {
        const u = (t / cut) ** 2;
        const by = wider ? 3 : 1 / 3;
        setMid({ stop: from!.stop, cam: between(from!.cam, wider ? { ...from!.cam, span: from!.cam.span * by } : { cx: out.x, cy: out.y, span: from!.cam.span * by }, u), flat: { ...from!.flat, zoom: from!.flat.zoom * Math.pow(1 / by, u) }, fade: 1 - u * (1 - FAINT), span });
      } else {
        const u = ease((t - cut) / (1 - cut));
        const by = wider ? 0.4 : 2.2;
        setMid({ stop: to.stop, cam: { ...to.cam, span: to.cam.span * Math.pow(by, 1 - u) }, flat: { ...to.flat, zoom: to.flat.zoom * Math.pow(wider ? 1.5 : 0.62, 1 - u) }, fade: Math.min(1, FAINT + u * 1.6), span });
      }
      raf.current = requestAnimationFrame(frame);
    };
    frame(t0);
  });
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  const shown = mid ?? target;
  useEffect(() => {
    if (ready) last.current = shown;
  });
  return { shown, flying, halt };
}

export function ScaleStage({ sheet, right }: { sheet: FlowsheetSheet; right: number }) {
  const s = useScale();
  const stop = stopOf(s);
  if (!s.ladder || !stop) return null;
  return <Stage stop={stop} sheet={sheet} right={right} />;
}

function Stage({ stop, sheet, right }: { stop: ScaleStop; sheet: FlowsheetSheet; right: number }) {
  const s = useScale();
  const ladder = s.ladder!;
  const held = useHeld((x) => x.held);
  const root = useRef<HTMLDivElement>(null);
  const glass = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useStore((x) => x.ui.reducedMotion);
  const still = calm();
  const route = useMemo(() => routeOf(ladder, s.path), [ladder, s.path]);
  const hands = useMemo(() => handRoute(route, stop.id, sameWorld), [route, stop.id]);

  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    read();
    const o = new ResizeObserver(read);
    o.observe(el);
    return () => o.disconnect();
  }, []);
  // The sheet under the stage is out of reach until it comes back; what is over the stage says so of itself.
  useLayoutEffect(() => {
    const el = root.current;
    const beneath = [...(el?.parentElement?.children ?? [])].filter((x) => x !== el && !x.hasAttribute('data-over-scale'));
    beneath.forEach((x) => x.setAttribute('inert', ''));
  });
  useLayoutEffect(() => {
    const parent = root.current?.parentElement;
    return () => {
      [...(parent?.children ?? [])].forEach((x) => x.removeAttribute('inert'));
    };
  }, []);
  // The keyboard comes to the glass as soon as the glass is there.
  const ready = size.w > 0;
  // The sheet goes from sight as its part opens out of it.
  useLayoutEffect(() => {
    if (ready && !calm()) root.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' });
  }, [ready]);
  useLayoutEffect(() => {
    if (ready) glass.current?.focus({ preventScroll: true });
  }, [ready]);

  // On a narrow window the side panel lies over the stage's right part, which then ends where the panel begins.
  const covered = right > 200;
  const w = Math.max(1, size.w - RULER);
  const h = Math.max(1, size.h);
  const tight = w < 800;
  const slim = w < SLIM;
  const thin = w < THIN;
  const sideOpen = useSheet((x) => x.sideOpen);
  const crowded = sideOpen && w < THIN;
  // The buttons at the foot are in one row, in two, and on the narrowest glass in three.
  const foot = w < 412 ? FOOT + 104 : slim ? FOOT + 52 : FOOT;
  // On a narrow glass the title takes a line more for the paths, and on any but a wide one when it names its source itself.
  const top = TOP + (thin ? 96 : slim ? 30 : 0) + (held ? HELD + (tight && !slim && !sideOpen ? 18 : 0) : 0);
  // The line on how a drawing to scale is drawn is under the drawing, alongside the scale bar.
  const under = foot + (isMetric(stop) ? STRIP : 0);
  const clear = useMemo(() => ({ x: SIDE, y: top, w: Math.max(120, w - SIDE - Math.max(SIDE, covered ? 0 : right)), h: Math.max(120, h - top - under) }), [w, h, top, under, right, covered]);
  const short = Math.min(clear.w, clear.h);
  useLayoutEffect(() => {
    if (ready) useScale.getState().sized({ w: clear.w, h: clear.h });
  }, [ready, clear.w, clear.h]);
  const middle = useMemo(() => ({ x: clear.x + clear.w / 2, y: clear.y + clear.h / 2 }), [clear]);
  /** The glass that puts the view where its thing is on the sheet: what opens as the stage comes up. */
  const seat = (): Pick<Shown, 'cam' | 'flat'> | null => {
    const el = glass.current;
    const [at, drawn] = [seatOf(stop.direction === 'out' ? null : ladder.focus?.ref ?? null), el && drawnOn(el)];
    if (!at || !drawn) return null;
    const r = el!.getBoundingClientRect();
    const f = Math.max(0.04, Math.min(6, Math.min(at.w / drawn.w, at.h / drawn.h)));
    // The middle of what is drawn goes to the middle of the seat, the rest of the glass with it.
    const [dx, dy] = [drawn.x + drawn.w / 2 - r.x - middle.x, drawn.y + drawn.h / 2 - r.y - middle.y];
    const [x, y] = [at.x + at.w / 2 - r.x - middle.x - dx * f, at.y + at.h / 2 - r.y - middle.y - dy * f];
    const span = s.cam.span / f;
    return { cam: { span, cx: s.cam.cx - (x * span) / short, cy: s.cam.cy - (y * span) / short }, flat: { x, y, zoom: s.flat.zoom * f } };
  };
  const target: Shown = { stop, cam: s.cam, flat: s.flat, fade: 1, span: isMetric(stop) ? s.cam.span : null };
  const { shown, flying, halt } = useShown(target, s.move, still, seat, ready);
  const ink = useRef<SVGGElement>(null);
  useUnder(ink, shown, s.move.by, still, middle, short);
  // Where a change of path came down is said for a moment, and the title goes on saying it.
  const landed = s.landed;
  useEffect(() => {
    if (!landed) return;
    const t = setTimeout(() => useScale.setState({ landed: null }), 7000);
    return () => clearTimeout(t);
  }, [landed]);
  // A pick inside the drawing goes with its view, and the keyboard then comes to the glass.
  useEffect(() => {
    if (document.activeElement === document.body) glass.current?.focus({ preventScroll: true });
  }, [stop.id, shown.stop.id]);

  // ── hands ──────────────────────────────────────────────────────────
  /** A hand takes the glass as it is, also half way through a jump. */
  const pressing = useRef(0);
  const take = useCallback(() => {
    pressing.current += 1;
    const now = flying.current;
    if (!now) return;
    if (now.stop.id === stopOf(useScale.getState())?.id) {
      if (isMetric(now.stop)) useScale.setState({ cam: now.cam });
      else useScale.setState({ flat: now.flat });
    }
    halt();
  }, [halt, flying]);
  /** Magnify by `by` round a place on the glass, which stays under the hand. */
  const zoomAt = useCallback(
    (p: { x: number; y: number }, by: number, turn: Turn) => {
      const st = useScale.getState();
      const now = stopOf(st);
      if (!now || by === 1) return;
      const [x, y] = [p.x - middle.x, p.y - middle.y];
      const k = st.cam.span / short;
      st.zoom(isMetric(now) ? { x: st.cam.cx + x * k, y: st.cam.cy + y * k } : { x, y }, by, turn);
    },
    [middle, short],
  );
  /** Keys and buttons magnify round what is picked or what comes next while it is in sight, else round the middle. */
  const step = useCallback(
    (by: number) => {
      take();
      const st = useScale.getState();
      const now = stopOf(st);
      if (!now) return;
      let p = middle;
      if (isMetric(now) && by > 1) {
        const k = short / st.cam.span;
        const seen = [focusOf(now), nearOf(now, { x: st.cam.cx, y: st.cam.cy })]
          .map((f) => f && { x: middle.x + (f.x - st.cam.cx) * k, y: middle.y + (f.y - st.cam.cy) * k })
          .find((q) => q && q.x > clear.x && q.x < clear.x + clear.w && q.y > clear.y && q.y < clear.y + clear.h);
        if (seen) p = seen;
      }
      const turn = onePress(by);
      if (still) {
        zoomAt(p, by, turn);
        return;
      }
      const t0 = performance.now();
      let done = 0;
      const id = now.id;
      const n = (pressing.current += 1);
      const frame = (t: number) => {
        // A view that took over in the middle of the step keeps the rest of it for the next press, and a newer hand ends it.
        if (stopOf(useScale.getState())?.id !== id || pressing.current !== n) return;
        const f = Math.max(0, Math.min(1, (t - t0) / 130));
        zoomAt(p, Math.pow(by, f - done), turn);
        done = f;
        if (f < 1) requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    },
    [take, middle, short, clear, still, zoomAt],
  );
  const pan = useCallback((dx: number, dy: number) => useScale.getState().pan(dx, dy), []);

  useEffect(() => {
    const el = glass.current;
    if (!el) return;
    const off = listen(el, { begin: take, pan: (dx, dy) => (take(), pan(dx, dy)), zoom: (at, by, turn) => (take(), zoomAt(at, by, turn)) }, { name: 'stage' });
    const blur = () => {
      fingers.current.clear();
      press.current = null;
    };
    window.addEventListener('blur', blur);
    return () => {
      off();
      window.removeEventListener('blur', blur);
    };
  }, [take, pan, zoomAt]);

  const fingers = useRef(new Fingers());
  const press = useRef<{ moved: boolean; pick: boolean; from: { x: number; y: number } } | null>(null);
  const at = (e: RPointerEvent) => {
    const r = glass.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const down = (e: RPointerEvent) => {
    if (e.button === 2) return;
    glass.current?.setAttribute('data-by', 'pointer');
    take();
    begins();
    fingers.current.press(e.pointerId, at(e));
    if (fingers.current.count > 1) {
      glass.current?.setPointerCapture(e.pointerId);
      if (press.current) press.current.moved = true;
    } else press.current = { moved: false, pick: !!(e.target as Element).closest('[data-pick],[role=button],button,a'), from: at(e) };
  };
  const moveTo = (e: RPointerEvent) => {
    const p = at(e);
    const did = fingers.current.move(e.pointerId, p);
    const now = press.current;
    if (!did || !now) return;
    if (fingers.current.count > 1) {
      pan(did.to.x - did.from.x, did.to.y - did.from.y);
      zoomAt(did.to, did.by, oneTurn(did.by));
      return;
    }
    if (!now.moved) {
      if (Math.hypot(p.x - now.from.x, p.y - now.from.y) < (e.pointerType === 'touch' ? 8 : 4)) return;
      now.moved = true;
      glass.current?.setPointerCapture(e.pointerId);
      pan(p.x - now.from.x, p.y - now.from.y);
      return;
    }
    pan(did.to.x - did.from.x, did.to.y - did.from.y);
  };
  const lift = (e: RPointerEvent) => {
    fingers.current.lift(e.pointerId);
    if (press.current && !press.current.moved && !press.current.pick && e.type === 'pointerup' && s.picked) s.pick(s.picked);
    if (!fingers.current.count) press.current = null;
  };

  // ── keys ───────────────────────────────────────────────────────────
  const home = useCallback(() => {
    if (useHeld.getState().held) void useHeld.getState().giveBack();
    else useScale.getState().close();
  }, []);
  const keysRef = useRef({ step, pan, short, clear, home });
  keysRef.current = { step, pan, short, clear, home };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (el && (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable)) return;
      const ui = useStore.getState().ui;
      if (ui.paletteOpen || ui.helpOpen || document.documentElement.dataset.chord || document.querySelector('[role="dialog"]')) return;
      const { step: zoom, pan: slide, clear: c, home: goHome } = keysRef.current;
      const st = useScale.getState();
      const onGlass = !el || el === document.body || !!el.closest('.sc-glass');
      const key = keyOf(e);
      const arrow = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
      const sheet = useSheet.getState();
      const previous = () => (st.trail.length ? st.back() : tell('There is no previous view.'));
      const does: Record<string, () => void> = {
        // One step a press: a view on its way, an open form, what is picked on the glass, and then the way home.
        Escape: () => {
          if (st.callOff()) return;
          if (st.form?.open) st.setForm({ ...st.form, open: false });
          else if (st.picked) st.pick(st.picked);
          else goHome();
        },
        Backspace: previous,
        b: previous,
        w: st.wider,
        d: st.closer,
        f: st.fit,
        '+': () => zoom(1.5),
        '=': () => zoom(1.5),
        '-': () => zoom(1 / 1.5),
        a: askAbout,
        h: () => st.setAuto(!st.auto),
        i: () => sheet.set({ sideOpen: !sheet.sideOpen }),
        // The stream table and a comparison open on the sheet, as their buttons alongside the stage do.
        s: () => sheet.set({ drawer: 'streams' }),
        c: () => (sheet.compare ? void sheet.exitCompare() : sheet.set({ drawer: 'runs', choosing: true })),
      };
      const lens = LENSES[Number(key) - 1]?.label;
      const other = lens ? `The ${lens} view` : ON_SHEET[key];
      if (other && !does[key]) does[key] = () => useScale.setState({ landed: `${other} (${key.toUpperCase()}) works on the flowsheet only. Press Esc to return to it.` });
      if (arrow) {
        if (!onGlass) return;
        slide((arrow[0] * c.w) / 10, (arrow[1] * c.h) / 10);
      } else if (!does[key]) return;
      else if (!e.repeat || goesOn(key)) does[key]();
      glass.current?.removeAttribute('data-by');
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ── the glass ──────────────────────────────────────────────────────
  const metric = isMetric(shown.stop);
  const k = short / shown.cam.span;
  const px = (m: number) => m * k;
  const place = (x: number, y: number): [number, number] => [middle.x + (x - shown.cam.cx) * k, middle.y + (y - shown.cam.cy) * k];
  const spec = specOf(shown.stop);
  const props: Metric = { stop: shown.stop, ladder, cam: shown.cam, size: { w, h }, clear, px, at: place, picked: s.picked, pick: s.pick, go: s.to };
  // One built thing is one world, from its outline to its wall: held far enough out, the whole of it is a point.
  const whole = worldOf(shown.stop) === 'vessel' ? ladder.stops.find((x) => x.view === 'vessel' && x.span) : undefined;
  const lost = whole && px(whole.span!.metres) < 14 ? whole : null;
  const general = isGeneral(stop.standing);
  const placeNow = metric ? { span: s.cam.span } : { zoom: s.flat.zoom };
  const [wide, near] = [pressed(route, stop.id, -1), pressed(route, stop.id, 1)];
  const end = shown.stop.id === stop.id ? endOf(s) : null;
  const gap = metric ? emptyBetween(route, stop.id, s.cam.span) : null;
  // The thing the ladder was opened on, where the view is of a part of it.
  const thing = targetOf(ladder.focus?.ref);
  const of = stop.direction === 'in' && thing && named(sheet, thing) !== stop.label ? named(sheet, thing) : null;
  // The camera counts the shorter side of the clear glass, which sets when views change. What a person reads is the width
  // they see, from one edge of the glass to the other, the width the scale bar gives back.
  const broad = (span: number) => (span * w) / short;
  const said = heard(stop, metric ? broad(s.cam.span) : null, s.picked);
  const answer = held ? held.label : s.home.ref ? s.home.words : null;
  const ways = (
    <>
      <Paths ladder={ladder} path={s.path} tight={tight} choose={s.setPath} />
      <Zooming auto={s.auto} set={s.setAuto} named={!tight} brief={w < BRIEF} />
    </>
  );

  return (
    <div ref={root} className="sc-stage absolute inset-0 z-[16] overflow-hidden" style={{ right: covered ? right : 0 }} data-testid="scale-stage" data-stop={stop.id} data-view={stop.view} data-auto={s.auto}>
      {size.w > 0 && (
        <>
          <Ruler
            ladder={ladder}
            route={[MAP, ...route]}
            stop={stop}
            span={shown.span && broad(shown.span)}
            least={shown.span ? shown.span / short : null}
            picked={s.picked}
            height={h}
            go={s.to}
          />
          <div
            ref={glass}
            className="sc-glass absolute inset-y-0 right-0"
            style={{ left: RULER }}
            tabIndex={0}
            role="region"
            aria-label={`${stop.label}. Plus and minus zoom, arrow keys pan, W opens the next wider view, D the next closer view, Escape returns to the flowsheet.`}
            onPointerDown={down}
            onPointerMove={moveTo}
            onPointerUp={lift}
            onPointerCancel={lift}
            data-testid="scale-glass"
            data-cam={metric ? `${shown.cam.cx},${shown.cam.cy},${shown.cam.span}` : `${shown.flat.x},${shown.flat.y},${shown.flat.zoom}`}
          >
            <svg width={w} height={h} className="absolute inset-0 block overflow-hidden">
              {metric && <Squares k={k} w={w} h={h} at={place} />}
              {!crowded && <g key={shown.stop.id} ref={ink} data-ink opacity={shown.fade} className={s.move.by === 'hand' ? 'sc-in' : undefined}>
                <Guard key={worldOf(shown.stop) === 'vessel' ? 'vessel' : shown.stop.id} label={shown.stop.label}>
                  {metric && lost ? (
                    <Tiny g={glassOf(props)} x={place(0, 0)[0]} y={place(0, -lost.span!.metres / 2)[1]} words={`${lost.label}, ${lengthWords(lost.span!.metres)}, is too small to show at this scale`} />
                  ) : metric ? (
                    createElement<Metric>(spec.metric!, props)
                  ) : spec.schematic ? (
                    <g transform={`translate(${middle.x + shown.flat.x} ${middle.y + shown.flat.y}) scale(${shown.flat.zoom}) translate(${-clear.w / 2} ${-clear.h / 2})`}>
                      {createElement<Schematic>(spec.schematic, { stop: shown.stop, ladder, size: { w: clear.w, h: clear.h }, zoom: shown.flat.zoom, seen: { x: clear.w / 2 - (clear.w / 2 + shown.flat.x) / shown.flat.zoom, y: clear.h / 2 - (clear.h / 2 + shown.flat.y) / shown.flat.zoom, w: clear.w / shown.flat.zoom, h: clear.h / shown.flat.zoom }, picked: s.picked, pick: s.pick, go: s.to })}
                    </g>
                  ) : (
                    <text x={middle.x} y={middle.y} textAnchor="middle" fontSize={14} fill="rgb(var(--ink-soft))">
                      No drawing is available for this view. Its data is in the side panel.
                    </text>
                  )}
                </Guard>
              </g>}
              {metric && !crowded && <ScaleBar k={k} w={w} h={h - foot} />}
              {general && <Hatched w={w} h={h} />}
            </svg>
            {crowded && (
              <div className="absolute z-[2] inset-x-4 text-[13px] leading-[19px] text-center text-ink-soft" style={{ top: middle.y - 40 }} data-testid="scale-crowded">
                <p>There is not enough room to draw this view with the side panel open.</p>
                <button type="button" className="btn btn-sm mt-2" onClick={() => useSheet.setState({ sideOpen: false })}>
                  Close the panel
                </button>
              </div>
            )}
            {end && !gap && !crowded && <EndHere end={end} stop={stop} facing={s.facing} at={{ x: middle.x, y: clear.y + clear.h }} go={end.way > 0 ? s.closer : s.wider} />}
            {gap && !crowded && (
              <div className="absolute z-[2] of-float px-3.5 py-3 text-[13px] leading-[18px] w-[256px] -translate-y-1/2" style={{ left: clear.x + Math.max(0, clear.w * 0.24 - 128), top: middle.y }} data-testid="scale-gap">
                <p>
                  No view has a recorded size between <span className="whitespace-nowrap">{lengthWords(gap.from, 4)}</span> and <span className="whitespace-nowrap">{lengthWords(gap.to, 4)}</span>.
                </p>
                <button type="button" className="btn btn-sm mt-2" onClick={gap.way > 0 ? s.closer : s.wider}>
                  Go to {goes((gap.way > 0 ? near : wide)!)}
                </button>
              </div>
            )}
          </div>

          {metric && s.auto && near && <Out f={nearOf(stop, { x: shown.cam.cx, y: shown.cam.cy }) ?? focusOf(stop)} at={place} clear={clear} next={near} small={s.cam.span < homeOf(stop, s.glass).span * 0.7} ends={end?.why === 'away'} go={s.closer} />}
          <Title stop={stop} span={metric && shown.span ? broad(shown.span) : null} zoom={shown.flat.zoom} of={of} slim={slim} width={w - (slim ? 30 : tight ? 344 : 424)} foot={w - (slim ? 30 : tight ? 196 : 286)}>
            {slim && <div className={cx('mt-1.5 -mx-1 flex gap-1.5', thin ? 'flex-col items-start' : 'items-center')}>{ways}</div>}
          </Title>
          {!slim && <div className="absolute top-3.5 right-4 z-[3] flex flex-col items-end gap-1.5">{ways}</div>}
          {s.loading && <OnItsWay className="absolute z-[4] top-[58px] left-1/2 -translate-x-1/2" />}
          {((s.landed && !slim) || s.problem) && (
            <p
              className="absolute z-[3] of-float px-3 py-1.5 text-[13px] leading-[18px]"
              // Alongside the choice of what zooming does where that row has the room, else a row lower, to the right of
              // the pinned value.
              style={
                w - 602 >= 240
                  ? { right: 290, top: 58, maxWidth: Math.min(360, w - 602) }
                  : { right: 16, maxWidth: held && w >= ROW ? w - 430 : 360, top: slim || (held && w < ROW) ? top - 4 : 104 }
              }
              role="status"
            >
              {s.problem ?? s.landed}{' '}
              <button type="button" className="underline" onClick={() => useScale.setState({ landed: null, problem: null })}>
                Close
              </button>
            </p>
          )}

          <div className={cx('absolute z-[3] bottom-4 right-4 flex items-end justify-between pointer-events-none', slim ? 'flex-wrap gap-2' : 'gap-3')} style={{ left: RULER + 16 }}>
            <div className="of-float p-[3px] inline-flex items-center h-[46px] shrink-0 pointer-events-auto" role="group" aria-label="Zoom controls">
              <button type="button" className="of-tool !px-0 !min-w-[32px]" aria-label="Zoom out" title="Zoom out (−)" onClick={() => step(1 / 1.5)}>
                <Minus size={15} aria-hidden />
              </button>
              <span className="text-[12px] leading-[14px] text-center whitespace-nowrap" style={{ width: slim ? 70 : 104 }} data-testid="scale-span">
                {metric && shown.span ? (
                  <>
                    <span className="block font-num font-medium">{slim ? lengthWords(broad(shown.span)).split(' ')[0] : lengthWords(broad(shown.span))}</span>
                    <span className="block text-ink-soft">{slim ? lengthWords(broad(shown.span)).split(' ').slice(1).join(' ').replace(/^(\S+)$/, '$1 wide') : 'across'}</span>
                  </>
                ) : (
                  <>
                    <span className="block font-num font-medium">{Math.round(shown.flat.zoom * 100)}%</span>
                    <span className="block text-ink-soft">schematic</span>
                  </>
                )}
              </span>
              <button type="button" className="of-tool !px-0 !min-w-[32px]" aria-label="Zoom in" title="Zoom in (+)" onClick={() => step(1.5)}>
                <Plus size={15} aria-hidden />
              </button>
              <button type="button" className="of-tool !px-0 !min-w-[32px]" aria-label="Fit this view" title="Fit this view (F)" onClick={s.fit}>
                <Maximize size={15} aria-hidden />
              </button>
              <button type="button" className="of-tool !px-0 !min-w-[32px]" aria-label="Previous view" title={s.trail.length ? 'Previous view (B)' : 'There is no previous view'} aria-disabled={!s.trail.length} onClick={() => (s.trail.length ? s.back() : tell('There is no previous view.'))} data-testid="scale-back">
                <Undo2 size={15} aria-hidden />
              </button>
            </div>
            <div className={cx('of-float p-[3px] inline-flex items-center h-[46px] min-w-0 pointer-events-auto', slim && 'order-first mr-auto max-w-full')} role="group" aria-label="Nearby views">
              <Step way={-1} next={wide} near={s.auto ? nearness(hands, stop.id, placeNow, -1) : 0} go={s.wider} tight={tight} />
              <span className="w-px h-7 bg-line shrink-0" aria-hidden />
              <Step way={1} next={near} near={s.auto ? nearness(hands, stop.id, placeNow, 1) : 0} go={s.closer} tight={tight} />
            </div>
            <button type="button" className="sc-home shrink-0 pointer-events-auto" onClick={home} title={`${answer ? `Back to ${answer} on the flowsheet` : 'Back to the flowsheet'} (Esc)`} data-testid="scale-return">
              <ArrowLeftToLine size={17} aria-hidden className="shrink-0" />
              <span className={cx('min-w-0', slim ? 'max-w-[112px]' : w < 670 ? 'max-w-[104px]' : 'max-w-[190px]')}>
                {answer && slim ? (
                  // Alongside the glass's buttons its words take two lines, so the result it goes back to is named whole.
                  <span className="line-clamp-2" title={answer}>
                    Return to {answer}
                  </span>
                ) : answer ? (
                  <>
                    <span className="block text-[12px] font-medium opacity-90">Return to</span>
                    <span className="block truncate" title={answer}>
                      {answer}
                    </span>
                  </>
                ) : (
                  'Back to the flowsheet'
                )}
              </span>
            </button>
          </div>
          <p className="sr-only" aria-live="polite">
            {said}
          </p>
        </>
      )}
    </div>
  );
}

/** What the glass says where a hand can go no further, with the one press that goes on from there. */
function EndHere({ end, stop, facing, at, go }: { end: End; stop: ScaleStop; facing: { name: string; enter: () => void } | null; at: { x: number; y: number }; go: () => void }) {
  const { next, why, way } = end;
  const general = !!next && isGeneral(next.standing);
  const choose = stop.view === 'stream' && way > 0 && hasShares(stop);
  const words =
    why === 'away' ? `There is no closer detail here.${next ? ` The next view is ${next.label}.` : ''}`
    : choose ? (facing ? 'There is no closer view of the mixture.' : 'Select a component for a closer view.')
    : way < 0 ? (next ? 'This view ends here.' : 'This is the widest view.')
    : stop.standing === 'record' ? 'No finer detail in this record.'
    : 'No finer detail in this view.';
  return (
    <div className="absolute z-[2] of-float px-3.5 py-2 text-[13px] leading-[18px] flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 -translate-x-1/2 -translate-y-full w-max max-w-[min(440px,86%)]" style={{ left: at.x, top: at.y - 6 }} role="status" data-testid="scale-end" data-why={why}>
      <span>
        {words}
        {general && !choose && <span className="text-ink-soft"> Closer views use general reference data.</span>}
      </span>
      {next && !choose && why !== 'away' && (
        <button type="button" className="btn btn-sm" onClick={go} onPointerDown={(e) => e.stopPropagation()}>
          <span className="truncate">Go to {goes(next)}</span>
        </button>
      )}
      {choose && facing && (
        <button type="button" className="btn btn-sm" onClick={facing.enter} onPointerDown={(e) => e.stopPropagation()} data-testid="scale-facing">
          Open {facing.name}
        </button>
      )}
    </div>
  );
}

/** The spot the next closer view grows from, when it has gone off the glass: its name at the edge it went past. */
function Out({ f, at, clear, next, small, ends, go }: { f: { x: number; y: number } | null; at: Metric['at']; clear: Metric['clear']; next: ScaleStop; small: boolean; /** The hand has come to an end here for want of it. */ ends: boolean; go: () => void }) {
  // It stands clear of the drawing's own words, by the least step up or down that does.
  const chip = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const el = chip.current;
    if (!el) return;
    el.style.marginTop = '0px';
    const r = el.getBoundingClientRect();
    const words = [...(el.parentElement?.querySelectorAll('.sc-glass svg text') ?? [])].map((t) => t.getBoundingClientRect()).filter((t) => t.right > r.left - 4 && t.left < r.right + 4);
    const free = (d: number) => !words.some((t) => t.bottom > r.top + d - 2 && t.top < r.bottom + d + 2);
    const d = [0, 24, -24, 48, -48, 72, -72, 96, -96].find(free) ?? 0;
    if (d) el.style.marginTop = `${d}px`;
  });
  if (!f || !(small || ends)) return null;
  const by = ends ? 0 : 20;
  const [x, y] = at(f.x, f.y);
  const [x1, y1] = [clear.x + clear.w, clear.y + clear.h];
  if (x > clear.x - by && x < x1 + by && y > clear.y - by && y < y1 + by) return null;
  const [mx, my] = [(clear.x + x1) / 2, (clear.y + y1) / 2];
  const [dx, dy] = [x - mx, y - my];
  const t = Math.min(dx ? (clear.w / 2 - 62) / Math.abs(dx) : Infinity, dy ? (clear.h / 2 - 16) / Math.abs(dy) : Infinity);
  return (
    <button ref={chip} type="button" className="absolute z-[2] of-float !rounded-full h-8 px-3 inline-flex items-center gap-1.5 text-[12.5px] font-medium -translate-x-1/2 -translate-y-1/2" style={{ left: RULER + mx + dx * t, top: my + dy * t }} onClick={go} title={`${next.label} is off screen in this direction. Open it (D)`} data-testid="scale-out">
      <ArrowUp size={14} style={{ transform: `rotate(${(Math.atan2(dx, -dy) * 180) / Math.PI}deg)` }} aria-hidden />
      <span className="max-w-[130px] truncate">{next.label}</span>
    </button>
  );
}

/** Where this view comes from, what it is, whose record it is, and how much of it is in sight. */
/** Where a press goes, by a name short enough for its button. */
const goes = (s: ScaleStop) => (s.direction === 'here' ? plantName(s.label) : s.label);

function Title({ stop, of, span, zoom, slim, width, foot, children }: { stop: ScaleStop; of: string | null; span: number | null; zoom: number; slim: boolean; width: number; foot: number; children?: ReactNode }) {
  const ladder = useScale((s) => s.ladder)!;
  const go = useScale((s) => s.to);
  const landed = useScale((s) => s.landed);
  // The run stands by the title of a view of its own record, and at the head of the line above any other.
  const runId = useSheet((s) => s.sheet?.runId);
  const side = useSheet((s) => (s.compare && s.compare.base.recordId !== s.compare.other.recordId ? (s.sheet?.recordId === s.compare.base.recordId ? 'Baseline, ' : 'Alternative, ') : ''));
  const run = runId && (
    <span className="font-num text-[12px] leading-[16px] font-normal tracking-normal text-ink-soft whitespace-nowrap shrink-0" data-testid="scale-run">
      {side}{side ? runWords(runId).replace(/^R/, 'r') : runWords(runId)}
    </span>
  );
  const ours = stop.standing === 'record';
  // The panel alongside the glass names the source whole.
  const told = useSheet((s) => s.sideOpen && s.side === 'inspector');
  const chain: ScaleStop[] = [];
  for (let p = stop.parent; p && chain.length < 8; ) {
    const up = ladder.stops.find((x) => x.id === p);
    if (!up || up.direction === 'here' || chain.includes(up)) break;
    chain.unshift(up);
    p = up.parent;
  }
  // The ruler has every view on the way; the line keeps to those nearest this one that it has the room for.
  const far = (names: string[]) => names.reduce((n, x) => n + Math.min(170, wide(x, 12.5)) + 20, 12);
  const thing = of && !chain.some((x) => x.label === of) ? of : null;
  const first = [...(run && !ours ? [runWords(runId)] : []), ...(thing ? [thing] : [])];
  let kept = Math.min(chain.length, chain.length > 2 ? 1 : 2);
  while (kept > 0 && far([...first, ...(kept < chain.length ? ['…'] : []), ...chain.slice(chain.length - kept).map((x) => x.label)]) > width - 20) kept -= 1;
  const passed = chain.slice(0, chain.length - kept);
  const crumb = 'inline-flex items-center min-h-[24px] min-w-0 max-w-[170px] text-ink-soft hover:text-ink underline decoration-dotted underline-offset-2';
  const into = <ChevronRight size={12} className="opacity-50 shrink-0" aria-hidden />;
  return (
    <div className="absolute z-[3] top-2 pointer-events-none" style={{ left: RULER + 14, maxWidth: Math.max(200, foot) }}>
      <div className="sc-plate px-2.5 py-1.5 w-fit max-w-full pointer-events-auto">
        {first.length + chain.length > 0 && (
          <nav className="flex items-center gap-x-1 min-h-[24px] text-[12.5px] leading-[16px]" style={{ maxWidth: Math.max(150, width - 20) }} aria-label="Location of this view">
            {!ours && run && (
              <>
                {run}
                {into}
              </>
            )}
            {thing && (
              <>
                <span className="truncate max-w-[170px]">{thing}</span>
                {into}
              </>
            )}
            {passed.length > 0 && (
              <>
                <span className="text-ink-soft" title={passed.map((c) => c.label).join(', ')}>
                  …
                </span>
                {into}
              </>
            )}
            {chain.slice(passed.length).map((c) => (
              <span key={c.id} className="contents">
                <button type="button" className={crumb} onClick={() => go(c.id)}>
                  <span className="truncate">{c.label}</span>
                </button>
                {into}
              </span>
            ))}
          </nav>
        )}
        <div className="flex items-baseline gap-2" style={{ maxWidth: Math.max(150, width - 20) }}>
          <h1 className="min-w-0 text-[21px] leading-[27px] font-semibold tracking-[-0.01em] truncate" title={stop.label} data-testid="scale-title">
            {stop.label}
          </h1>
          {ours && run}
        </div>
        <div className="flex flex-wrap items-center gap-x-2 text-[12.5px] leading-[18px] mt-0.5 whitespace-nowrap">
          <span className="sc-chip" data-standing={stop.standing} data-testid="scale-standing">
            {standingOf(stop)}
          </span>
          {/* The width stands by the glass's own buttons too, which is enough where a line is short. */}
          {slim && landed ? (
            <span className="whitespace-normal" role="status">{landed}</span>
          ) : span === null ? (
            <span className="font-num text-[12px] shrink-0">{`Schematic, no length scale${zoom < 0.995 || zoom > 1.005 ? `, ${zoom.toFixed(1)}× zoom` : ''}`}</span>
          ) : (
            !slim && <span className="font-num text-[12px] shrink-0">{across(span)}</span>
          )}
          {!told && !(ours && runId) && <Source stop={stop} />}
        </div>
        {children}
      </div>
    </div>
  );
}

function Source({ stop }: { stop: ScaleStop }) {
  const words = <span className="truncate">{stop.source}</span>;
  return stop.sourceUrl ? (
    <a className="inline-flex items-center gap-1 min-w-0 max-w-[260px] text-ink-soft underline decoration-dotted underline-offset-2 hover:text-ink" href={stop.sourceUrl} target="_blank" rel="noreferrer" title={stop.source}>
      {words}
      <ExternalLink size={11} className="shrink-0" aria-hidden />
    </a>
  ) : (
    <span className="inline-flex min-w-0 max-w-[260px] text-ink-soft" title={stop.source}>
      {words}
    </span>
  );
}

const ZOOMS = 'of-tool !h-7 !min-w-0 !px-2.5 !text-[12.5px] whitespace-nowrap';
/** Whether the views hand over by themselves as the glass grows and shrinks, or this one is held. */
function Zooming({ auto, set, named, brief }: { auto: boolean; set: (auto: boolean) => void; /** Whether there is room for its name beside its two choices. */ named: boolean; brief: boolean }) {
  const stays = 'Stay on this view as you zoom (H)';
  if (brief)
    return (
      <div className="of-float p-[2px]">
        <button type="button" className={ZOOMS} aria-pressed={!auto} title={stays} onClick={() => set(!auto)} data-testid="detail-held">
          Stay here
        </button>
      </div>
    );
  return (
    <div className="of-float p-[2px] inline-flex items-center" role="radiogroup" aria-label="When zooming" onKeyDown={(e) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      e.preventDefault();
      set(!auto);
      const all = e.currentTarget.querySelectorAll<HTMLButtonElement>('[role=radio]');
      all[auto ? 1 : 0]?.focus();
    }}>
      {named && (
        <span className="text-[12px] text-ink-soft pl-2 pr-1.5 whitespace-nowrap" aria-hidden>
          When zooming
        </span>
      )}
      {([true, false] as const).map((a) => (
        <button
          key={String(a)}
          type="button"
          role="radio"
          aria-checked={auto === a}
          tabIndex={auto === a ? 0 : -1}
          className={ZOOMS}
          title={a ? 'Switch to the next view as you zoom (H)' : stays}
          onClick={() => set(a)}
          data-testid={a ? 'detail-auto' : 'detail-held'}
        >
          {a ? 'Change view' : 'Stay here'}
        </button>
      ))}
    </div>
  );
}

function Step({ way, next, near, go, tight }: { way: -1 | 1; next: ScaleStop | null; near: number; go: () => void; tight: boolean }) {
  const Icon = way < 0 ? ChevronsLeftRight : ChevronsRightLeft;
  const words = way < 0 ? 'Wider' : 'Closer';
  // Where the two have to give way, the longer name gives.
  const long = (next?.label.length ?? 0) > 12;
  return (
    <button type="button" className="sc-step" style={{ flexShrink: long ? 1 : 0 }} disabled={!next} onClick={go} title={next ? `${words}: ${next.label} (${way < 0 ? 'W' : 'D'})` : `There is no ${words.toLowerCase()} view`} data-testid={way < 0 ? 'scale-wider' : 'scale-closer'}>
      {!tight && <Icon size={16} className="shrink-0 text-ink-soft" aria-hidden />}
      <span className={cx('min-w-0', tight && 'pb-[3px]')}>
        <span className={cx('block text-ink-soft', tight ? 'text-[11px] leading-[11px]' : 'text-[11.5px] leading-[14px]')}>{words}</span>
        {/* On a narrow glass a long name takes a second line, so it is read whole. */}
        <span className={cx('font-medium', tight ? 'max-w-[104px] line-clamp-2 text-[11.5px] leading-[12px]' : 'block truncate max-w-[176px]')}>{next ? (next.direction === 'here' ? 'Flowsheet' : next.label) : way < 0 ? 'Widest view' : 'Closest view'}</span>
      </span>
      {near > 0.12 && next && <span className="sc-near" style={{ width: `${near * 100}%` }} aria-hidden />}
    </button>
  );
}

/** Faint squares a round length a side, fixed to the ground they measure, so the paper itself shows the scale. */
function Squares({ k, w, h, at }: { k: number; w: number; h: number; at: (x: number, y: number) => [number, number] }) {
  const side = niceLength(130 / k);
  const s = side * k;
  const [ox, oy] = at(0, 0);
  const first = (o: number) => ((o % s) + s) % s;
  let d = '';
  for (let x = first(ox); x < w; x += s) d += `M${x.toFixed(1)} 0V${h}`;
  for (let y = first(oy); y < h; y += s) d += `M0 ${y.toFixed(1)}H${w}`;
  return <path d={d} className="sc-square" fill="none" aria-hidden />;
}

/** One square's side, drawn as a bar. */
function ScaleBar({ k, w, h }: { k: number; w: number; h: number }) {
  const side = niceLength(130 / k);
  const s = side * k;
  const [x, y] = [w - 24 - s, h - 8];
  const wide_ = Math.max(s, lengthWords(side).length * 7) + 16;
  return (
    <g role="img" aria-label={`Scale bar: ${lengthWords(side)}, the side of one square`} data-testid="scale-bar">
      <rect x={x + s + 8 - wide_} y={y - 19} width={wide_} height={30} rx={5} fill="rgb(var(--sheet) / 0.88)" />
      <rect x={x} y={y} width={s} height={5} fill="rgb(var(--surface-1))" stroke="rgb(var(--ink))" />
      <rect x={x} y={y} width={s / 2} height={5} fill="rgb(var(--ink))" />
      <text x={x + s} y={y - 5} textAnchor="end" fontSize={12} fontWeight={500} fill="rgb(var(--ink))">
        {lengthWords(side)}
      </text>
      {s > lengthWords(side).length * 7 + 16 && (
        <text x={x} y={y - 5} fontSize={12} fill="rgb(var(--ink-soft))">
          0
        </text>
      )}
    </g>
  );
}

function Hatched({ w, h }: { w: number; h: number }) {
  return (
    <g aria-hidden pointerEvents="none">
      <pattern id="sc-hatch" width={7} height={7} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <path d="M0 0V7" stroke="rgb(var(--ink-soft))" strokeWidth={2.4} />
      </pattern>
      <path d={`M0 0H${w}V${h}H0zM${BAND} ${BAND}V${h - BAND}H${w - BAND}V${BAND}z`} fill="url(#sc-hatch)" fillOpacity={0.7} fillRule="evenodd" />
      <rect x={BAND} y={BAND} width={Math.max(0, w - 2 * BAND)} height={Math.max(0, h - 2 * BAND)} fill="none" stroke="rgb(var(--ink-soft) / 0.7)" />
    </g>
  );
}

/** A view that fails to draw leaves the ruler, the words and the way home standing. */
class Guard extends Component<{ label: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <text x={260} y={300} fontSize={14} fill="rgb(var(--ink))">
        {this.props.label} could not be drawn. Its data is in the side panel.
      </text>
    ) : (
      this.props.children
    );
  }
}
