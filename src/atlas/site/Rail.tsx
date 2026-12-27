// Where a person is between the markets of a plant and the inside of a unit, as one line along the foot of the glass. It says little at
// rest. A zoom, a pointer or the keyboard opens it to the names of its stops. A press on one goes there through what lies
// between, and a thumb in hand moves the map and the passages themselves (level.ts, passage.ts).
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import { begins, inHand, type Turn } from '@/lib/gesture';
import { still } from '@/lib/motion';
import type { ViewId } from '../chain/types';
import type { AtlasMapHandle } from '../contract';
import type { ReferenceSite } from '../sites';
import { MAP, placeAt, placeOf, type Place } from './ladder';
import { AT, closerOf, KM, kmOfLevel, levelOf, STOPS, useInside, widerOf } from './level';
import { modelOf } from './models';
import { passage, usePair } from './passage';
import { usePreview } from './previews';

const WHOLE_WAY = 1200;
/** How long the names stay after the last movement, in ms. */
const STAYS = 900;
const here = () => placeAt(window.location.hash);
const turn = (): Turn => ({ id: inHand(), way: 'zoom', ln: 0, dx: 0, dy: 0, coasting: false, at: performance.now() });
const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
async function until(done: () => boolean, ms = 3000): Promise<boolean> {
  const from = performance.now();
  while (!done()) {
    if (performance.now() - from > ms) return false;
    await frame();
  }
  return true;
}

export interface RailProps {
  map: RefObject<AtlasMapHandle>;
  /** The place in hand: the one looked at, the one chosen, or the nearest. */
  site: ReferenceSite;
  /** Called with a listener that hears each frame of the map. */
  hears: (tell: () => void) => () => void;
  onBoard: (id: string) => void;
  onWorld: () => void;
  /** Opens a view of the chosen plant's chain, where it has one. The first three stops are those views. */
  onView?: (view: ViewId) => void;
  style: CSSProperties;
}

export function Rail({ map, site, hears, onBoard, onWorld, onView, style }: RailProps) {
  const root = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const plant = modelOf(site.id)?.plant ?? null;
  const preview = usePreview(plant)?.preview ?? null;
  const inside = useInside((s) => s.n);
  const at = here();
  const n = !plant ? AT.model : !preview ? AT.unit : at.depth === 6 && inside < 2 ? AT.inside : AT.inside + 1;
  const live = useRef({ site, preview, n, onBoard, onWorld, onView });
  live.current = { site, preview, n, onBoard, onWorld, onView };
  /** The stop nearest to where the view stands, said to a screen reader and set at full ink. */
  const [stop, setStop] = useState(0);
  const trip = useRef(0);
  const hand = useRef<{ v: number; on: boolean } | null>(null);

  // ── where it stands ────────────────────────────────────────────────
  const value = useCallback((): number => {
    const km = map.current?.across() ?? KM[0];
    const { pair } = usePair.getState();
    if (pair) return levelOf(pair.from, km) + (levelOf(pair.to, km) - levelOf(pair.from, km)) * passage.p;
    const l = levelOf(here(), km);
    const { n: stops, i } = useInside.getState();
    return l === AT.unit && stops > 1 ? l + i / (stops - 1) : l;
  }, [map]);
  const shown = useRef(-1);
  const rests = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const show = useCallback(() => {
    const el = root.current;
    if (!el) return;
    const v = Math.min(live.current.n - 1, value());
    if (Math.abs(v - shown.current) < 0.001) return;
    const first = shown.current < 0;
    shown.current = v;
    el.style.setProperty('--at', String(v / (live.current.n - 1)));
    el.dataset.at = v.toFixed(3);
    setStop(Math.round(v));
    if (first) return;
    el.dataset.moves = '';
    clearTimeout(rests.current);
    rests.current = setTimeout(() => delete el.dataset.moves, STAYS);
  }, [value]);
  useEffect(() => {
    const off = [hears(show), passage.follows(show), useInside.subscribe(show)];
    return () => {
      off.forEach((f) => f());
      clearTimeout(rests.current);
    };
  }, [hears, show]);
  useEffect(() => {
    shown.current = Math.min(shown.current, -1);
    show();
  }, [n, at.key, site.id, show]);

  // ── a way of its own ───────────────────────────────────────────────
  const go = useCallback(
    async (to: number) => {
      const mine = ++trip.current;
      begins();
      const from = performance.now();
      passage.pace = 'snap';
      try {
        for (let i = 0; i < 12 && mine === trip.current; i++) {
          const now = here();
          const { site: s, preview: p } = live.current;
          const l = now.depth ? levelOf(now, 0) : 0;
          const m = map.current;
          let next;
          if (!now.depth) {
            if (to <= AT.supply && live.current.onView) return live.current.onView((['markets', 'industry', 'supply'] as const)[to]);
            if (to === AT.markets) return live.current.onWorld();
            const close = Math.min(to, AT.supply);
            const left = to > AT.supply ? Math.max(160, WHOLE_WAY * 0.32 - (performance.now() - from)) : WHOLE_WAY * 0.7;
            if (to <= AT.supply || (m && m.across() > KM[AT.supply] * 1.2)) m?.near(s.id, KM[close], left);
            if (to <= AT.supply) return;
            await until(() => !m || m.across() <= KM[AT.supply] * 1.05, left + 400);
            if (mine !== trip.current) return;
            next = () => live.current.onBoard(s.id);
          } else if (to > l && l < AT.unit) next = closerOf(now, s, p, to > AT.step)?.go;
          else if (to < l) next = widerOf(now, s, to < AT.step)?.go;
          else {
            if (l !== AT.unit) return;
            await until(() => useInside.getState().n > 0, 2500);
            const { n: stops, open } = useInside.getState();
            if (mine === trip.current) open?.(to === AT.inside ? stops - 1 : 0);
            return;
          }
          if (!next) return;
          next();
          await until(() => here().key !== now.key);
          await frame();
          await until(() => !usePair.getState().pair);
        }
      } finally {
        if (mine === trip.current) passage.pace = 'settle';
      }
    },
    [map],
  );
  // Any other touch of the application takes over where the way has come to.
  useEffect(() => {
    const stops = (e: Event) => {
      if (root.current?.contains(e.target as Node) && e.type !== 'wheel') return;
      trip.current++;
      if (passage.pace === 'snap') passage.pace = 'settle';
    };
    const kinds = ['pointerdown', 'wheel', 'keydown'] as const;
    kinds.forEach((k) => window.addEventListener(k, stops, { capture: true, passive: true }));
    return () => kinds.forEach((k) => window.removeEventListener(k, stops, { capture: true }));
  }, []);

  // ── a thumb in hand ────────────────────────────────────────────────
  const drag = useCallback(
    (v: number) => {
      if (passage.settling) return;
      const { site: s, preview: p } = live.current;
      const now = here();
      const { pair } = usePair.getState();
      if (pair) {
        const [a, b] = [levelOf(pair.from, KM[AT.supply]), levelOf(pair.to, KM[AT.supply])];
        const share = (v - a) / (b - a);
        if (share > 0) return passage.scrub(share, turn());
        passage.back(1, turn());
      }
      const l = levelOf(now, KM[AT.supply]);
      const m = map.current;
      if (!now.depth) {
        m?.near(s.id, kmOfLevel(Math.min(v, AT.supply)), 0);
        if (v <= AT.supply) return;
        begins();
        return passage.push(MAP, placeOf(s.id, { at: 'board' }), () => live.current.onBoard(s.id), v - AT.supply, turn());
      }
      if (l === AT.unit && v >= l) {
        const { n: stops, i, open } = useInside.getState();
        const to = Math.round((v - l) * (stops - 1));
        if (stops > 1 && to !== i) open?.(to);
        return;
      }
      if (Math.abs(v - l) < 0.02) return;
      const way = v > l ? closerOf(now, s, p) : widerOf(now, s);
      if (!way?.to) return;
      begins();
      passage.push(now, way.to, way.go, Math.abs(v - l), turn());
    },
    [map],
  );
  // A passage the thumb has taken to its end leaves the next one to the same hand.
  useEffect(() => usePair.subscribe(({ pair }) => !pair && hand.current?.on && requestAnimationFrame(() => hand.current?.on && !usePair.getState().pair && drag(hand.current.v))), [drag]);
  const valueAt = (x: number) => {
    const r = track.current!.getBoundingClientRect();
    return Math.max(0, Math.min(1, (x - r.x) / r.width)) * (n - 1);
  };
  const press = useRef<{ x: number; id: number } | null>(null);
  const down = (e: PointerEvent) => {
    if (e.button) return;
    trip.current++;
    press.current = { x: e.clientX, id: e.pointerId };
    root.current!.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    const p = press.current;
    if (!p || p.id !== e.pointerId) return;
    if (!hand.current) {
      if (Math.abs(e.clientX - p.x) < 5) return;
      passage.holding = true;
      root.current!.dataset.held = '';
    }
    hand.current = { v: valueAt(e.clientX), on: true };
    drag(hand.current.v);
  };
  const up = (e: PointerEvent) => {
    if (press.current?.id !== e.pointerId) return;
    const moved = hand.current;
    press.current = hand.current = null;
    passage.holding = false;
    delete root.current!.dataset.held;
    if (moved) return passage.lift();
    if (e.type === 'pointerup') void go(Math.round(valueAt(e.clientX)));
  };
  useEffect(
    () => () => {
      passage.holding = false;
      if (passage.pace === 'snap') passage.pace = 'settle';
    },
    [],
  );

  const key = (e: KeyboardEvent) => {
    const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    const v = value();
    const to = by ? (by > 0 ? Math.floor(v + 1.02) : Math.ceil(v - 1.02)) : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : null;
    if (to === null) return;
    e.preventDefault();
    e.stopPropagation();
    void go(Math.max(0, Math.min(n - 1, to)));
  };
  const says = useMemo(() => {
    const what = ['where its products go', 'the plants round it', 'where its feedstock comes from', 'published process', 'one step', 'example model', 'one unit of the model', 'inside the unit'][stop];
    return `${STOPS[stop]}: ${site.name}, ${what}`;
  }, [stop, site]);
  return (
    <div
      ref={root}
      className="at-rail"
      style={style}
      role="slider"
      tabIndex={0}
      aria-label="How close"
      aria-valuemin={0}
      aria-valuemax={n - 1}
      aria-valuenow={Math.min(n - 1, stop)}
      aria-valuetext={says}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onKeyDown={key}
      data-rail=""
      data-testid="rail"
      data-still={still() || undefined}
    >
      <div ref={track} className="at-rail-track">
        {STOPS.slice(0, n).map((s, i) => (
          <span key={s} className="at-rail-stop" style={{ left: `${(100 * i) / (n - 1)}%` }} data-on={i === stop || undefined} data-testid="rail-stop" data-stop={i}>
            <b>{s}</b>
          </span>
        ))}
        <i className="at-rail-thumb" />
      </div>
    </div>
  );
}
/** On a phone: which stop of the eight this is, under the way back in words. */
export const Dots = ({ place }: { place: Place }) => (
  <span className="st-dots" aria-hidden data-testid="dots" data-level={levelOf(place, 0)}>
    {STOPS.map((s, i) => (
      <i key={s} data-on={i === levelOf(place, 0) || undefined} />
    ))}
  </span>
);
