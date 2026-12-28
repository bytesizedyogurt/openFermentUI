// Where a person is based on the scales: which thing they look from, the ladder of views the service holds for it, the
// stop on the glass and the glass itself.
//
// The sheet's own state is read here and left alone. `open` remembers it whole and `close` puts back whatever has moved,
// so the way home is exact from any depth. A person who sends the sheet somewhere while the stage is up (a tag in an
// answer, a row in Runs, Find) has gone to the sheet, and the stage steps aside.
import { create } from 'zustand';
import { useStore } from '@/store';
import { draftFrom, emptyDraft, type ContextDraft, type ContextKind, type ContextRecord } from '@/lib/contexts';
import { getScales, type FenceData, type FenceStream, type FenceUtility, type ScaleFeature, type ScaleLadder, type ScalePathKey, type ScaleStop } from '@/lib/scales';
import { parseRef, type FlowsheetSheet } from '@/lib/sheet';
import { useSheet, type SheetState } from '../state';
import { realRef } from '../graph';
import { givesWay, named } from '../held';
import { num } from '../format';
import { begins, mayOpen, opened, type Turn } from '@/lib/gesture';
import { traced } from '@/lib/gestureTrace';
import { navigate } from '@/router';
import { beside, boundsFor, crossed, edgeSpan, handRoute, hasPath, inwardPath, landing, lengthWords, MAP, metresOf, nearestTo, pressed, routeOf, SCHEMATIC_IN, SCHEMATIC_OUT, whyNot } from './ladder';
import { leavesForMap, leavingFor } from './passage';
import { withSite } from './outward/site';
import { TALLEST, tallestOf } from './outward/tallest';
import type { ScaleCam } from './types';
import { arrive, homeOf, inSight, isMetric, kept, sameWorld, zoomed } from './views';

/** A schematic's place on the glass: its magnification and how far it is moved, in pixels. */
export interface Flat {
  x: number;
  y: number;
  zoom: number;
}
const WHOLE: Flat = { x: 0, y: 0, zoom: 1 };

interface Place {
  focus: string | null;
  ladder: ScaleLadder;
  path: ScalePathKey;
  stop: string;
  cam: ScaleCam;
  flat: Flat;
}

export interface OpenOpts {
  /** What to look from: a unit, a stream, one of their values, or null for the plant. Left out, what is open on the sheet. */
  ref?: string | null;
  /** Outward to the next wider view, or inward to the first closer one. */
  way?: 'out' | 'in';
  path?: ScalePathKey;
  stop?: string;
}

/** What stops a hand where it is, for the words on the glass: the view past this end opens by a press alone (`press`),
 *  what comes closer is out of sight (`away`), or nothing lies past it (`none`). */
export interface End {
  way: -1 | 1;
  why: 'press' | 'away' | 'none';
  next: ScaleStop | null;
}

export interface ScaleState {
  project: string | null;
  ladder: ScaleLadder | null;
  /** The stop on the glass; null while the sheet has the stage. */
  stop: string | null;
  path: ScalePathKey;
  auto: boolean;
  /** The places Back goes through, the last one last. */
  trail: Place[];
  /** The ref the ladder was asked for. */
  focus: string | null;
  cam: ScaleCam;
  flat: Flat;
  /** The clear glass in pixels, once the stage has measured it: a view's opening frame leaves its sizes room on it. */
  glass: { w: number; h: number } | null;
  /** The feature a person picked: its size is based on the ruler. */
  picked: string | null;
  /** The part of a schematic the hand is over that has its own view, and the way into it. */
  facing: { name: string; enter: () => void } | null;
  /** 1-2-5 ticks on the ruler. */
  fine: boolean;
  loading: boolean;
  /** What the view on its way is of, in words; null for the plant itself. */
  coming: string | null;
  problem: string | null;
  /** Raised at each change of view, so the stage knows to move there: eased, or in the hand that made it. */
  move: { n: number; by: 'jump' | 'hand' };
  /** Where a change of path came down, in words, when the glass could not stay as it was. */
  landed: string | null;
  /** What the return button goes back to. */
  home: { words: string; ref: string | null };
  /** A context record being written, and whether its form is open. What was typed stays until it is kept or put away. */
  form: { draft: ContextDraft; open: boolean } | null;
  /** The record just taken away, so it can be put back. */
  removed: ContextRecord | null;

  /** Ask for a view. It opens while it is the last thing a person asked for: a newer view, a way out or a step on the
   *  sheet takes its place, and its answer then changes nothing. */
  open: (opts?: OpenOpts) => Promise<void>;
  /** Call off the view on its way. True where there was one. */
  callOff: () => boolean;
  to: (stopId: string) => void;
  wider: () => void;
  closer: () => void;
  setPath: (path: ScalePathKey) => void;
  setAuto: (auto: boolean) => void;
  back: () => void;
  /** Put the stage away: back to the sheet, or on to the map. */
  close: (to?: 'map') => void;
  /** Leave for the sheet at one thing: a unit, a stream or a value. */
  show: (ref: string) => void;
  /** Magnify by hand round a place that stays where it is on the glass: in metres on a view with a size, in pixels from
   *  the middle on a schematic. With Auto on, a view that has gone past its own ground hands over to the next. */
  zoom: (at: { x: number; y: number }, by: number, turn: Pick<Turn, 'id' | 'at' | 'coasting'>) => void;
  /** Move the glass by hand, by pixels of the clear glass. */
  pan: (dx: number, dy: number) => void;
  /** The clear glass has a new size. A view still in its opening frame takes the frame for that size. */
  sized: (glass: { w: number; h: number }) => void;
  fit: () => void;
  pick: (key: string | null) => void;
  setFine: (fine: boolean) => void;
  /** Read the ladder again, once a context record is kept or taken back. */
  refresh: (contextId?: string | null) => Promise<void>;
  /** Write a context record: a new one of a kind, or one that is saved. */
  write: (of?: ContextRecord | ContextKind) => void;
  setForm: (form: ScaleState['form']) => void;
}

const EMPTY = {
  ladder: null,
  stop: null,
  path: 'site' as ScalePathKey,
  trail: [] as Place[],
  focus: null,
  cam: { cx: 0, cy: 0, span: 1 },
  flat: WHOLE,
  glass: null,
  picked: null,
  facing: null,
  loading: false,
  coming: null,
  problem: null,
  landed: null,
  home: { words: 'the sheet', ref: null },
};

/** The navigation asked for last, by its number. An answer opens a view, says why there is none and ends the wait only
 *  while the number is its own. */
let turn = 0;
/** The ladder being read again, by its number, for the same reason. */
let reading = 0;

/** Leaving the stage closes the form and keeps what was typed in it. */
const putAway = (s: ScaleState): Partial<ScaleState> => ({ form: s.form && { ...s.form, open: false } });
/** The context record a stop draws. */
export const contextOf = (stop: ScaleStop): ContextRecord | null => (stop.data as { record?: ContextRecord }).record ?? null;

/** The stream or the utility a person picked on the fence, with the value it stands for on the sheet. */
export function crossingOf(stop: ScaleStop, picked: string | null): { ref: string; words: string; crossing: FenceStream | FenceUtility } | null {
  if (stop.view !== 'fence' || !picked) return null;
  const d = stop.data as FenceData;
  const st = [...d.feeds, ...d.products, ...d.wastes, ...d.within].find((x) => x.ref === picked);
  if (st) return { ref: st.ref, words: st.label, crossing: st };
  const u = d.utilities.find((x) => x.key === picked);
  return u ? { ref: u.refs[0] ?? '', words: u.label, crossing: u } : null;
}

export const stopOf = (s: Pick<ScaleState, 'ladder' | 'stop'>): ScaleStop | null => s.ladder?.stops.find((x) => x.id === s.stop) ?? null;

/** What the stage's own panel can move on the sheet beneath it, put back as it was. The rest of the sheet's state only
 *  moves when a person goes to the sheet, and then the stage has already stepped aside. The drawing lies still beneath
 *  it, so its camera is the one of its own last rest. */
const KEPT = ['side', 'sideOpen', 'basis', 'tool', 'region', 'editing', 'walk', 'trail', 'past'] as const;
type Left = Pick<SheetState, (typeof KEPT)[number] | 'sheet'>;
let left: Left | null = null;
const leaveSheet = (s: SheetState): Left => {
  return Object.fromEntries([...KEPT, 'sheet' as const].map((k) => [k, s[k]])) as unknown as Left;
};
/** The stage's own writes to the sheet, which are no person going there. */
let returning = false;

/** The air over a plant takes the tallest vessel the open record gives a height for, so the two are based on one ground. */
function withTallest(ladder: ScaleLadder, sheet: FlowsheetSheet): ScaleLadder {
  const tall = tallestOf(sheet);
  if (!tall) return ladder;
  const feature: ScaleFeature = { key: TALLEST, label: `${tall.unitId}, the tallest vessel in this record`, metres: tall.metres, ref: tall.ref, words: `${num(tall.value)} ${tall.unit}, ${lengthWords(tall.metres)}` };
  return { ...ladder, stops: ladder.stops.map((s) => (s.view === 'atmosphere' ? { ...s, features: [feature, ...s.features] } : s)) };
}

const ladders = new Map<string, Promise<ScaleLadder>>();
function ladderOf(project: string, sheet: FlowsheetSheet, ref: string | null): Promise<ScaleLadder> {
  const k = `${project}/${sheet.recordId}/${ref ?? ''}`;
  const held = ladders.get(k);
  if (held) return held;
  const asked = getScales(sheet.recordId, ref).then((l) => withTallest(l, sheet)).then(withSite);
  // A failure is asked for again; one that comes late leaves the newer question where it stands.
  asked.catch(() => ladders.get(k) === asked && ladders.delete(k));
  ladders.set(k, asked);
  return asked;
}
/** The ladder of a thing on the open sheet, read ahead so the way in is known before it is taken. */
export const peek = (ref: string | null): Promise<ScaleLadder> | null => {
  const s = useSheet.getState();
  return s.project && s.sheet ? ladderOf(s.project, s.sheet, ref) : null;
};

/** The open result, or the thing selected, as a person says it: “H301 heat duty”. */
export function homeWords(s: SheetState): { words: string; ref: string | null } {
  const ref = s.value ?? realRef(s.sel);
  return s.sheet && ref ? { words: named(s.sheet, ref), ref } : { words: 'the sheet', ref: null };
}

/** The hand's own part of the route from the stop on the glass. */
const handsOf = (s: Pick<ScaleState, 'ladder' | 'path' | 'stop'>): ScaleStop[] => (s.ladder && s.stop ? handRoute(routeOf(s.ladder, s.path), s.stop, sameWorld) : []);

/** Where a hand has come to an end on the glass, if it has. */
export function endOf(s: Pick<ScaleState, 'ladder' | 'path' | 'stop' | 'cam' | 'flat' | 'glass' | 'auto'>): End | null {
  const stop = stopOf(s);
  if (!stop || !s.ladder || !s.auto) return null;
  const [route, hands] = [routeOf(s.ladder, s.path), handsOf(s)];
  const at = (way: -1 | 1, there: boolean): End | null => {
    if (!there) return null;
    const next = pressed(route, stop.id, way);
    return beside(hands, stop.id, way) ? { way, why: 'away', next } : { way, why: next ? 'press' : 'none', next };
  };
  if (!isMetric(stop)) {
    const [near, wide] = [beside(hands, stop.id, 1), beside(hands, stop.id, -1)];
    return at(1, !near && s.flat.zoom >= flatMost(stop) * 0.99) ?? at(-1, !wide && s.flat.zoom <= FLAT_LEAST * 1.01);
  }
  const { least, most } = boundsFor(hands, stop.id, true);
  const near = beside(hands, stop.id, 1);
  // A view that is out of sight never takes over, so the end is said as the drawing empties, well before its own width.
  const hidden = !!near && !inSight(stop, near, s.cam, s.glass) && s.cam.span <= Math.max(edgeSpan(hands, stop.id, 1)! * 1.01, Math.min(metresOf(stop)! / 1.2, edgeSpan(hands, stop.id, 1)! * 8));
  return at(1, near ? hidden : s.cam.span <= least * 1.01) ?? at(-1, !beside(hands, stop.id, -1) && s.cam.span >= most * 0.99);
}
/** How far a schematic goes where nothing takes over from it: a stream's areas give up their smallest names, a page of
 *  words is read, and one that states nothing of its inside has nothing to come closer to. */
const flatMost = (stop: ScaleStop): number => (stop.view !== 'stream' ? 3 : hasShares(stop) ? 6 : 1.5);
/** Whether a stream's view holds any constituent to look into. */
export const hasShares = (stop: ScaleStop): boolean => {
  const parts = (stop.data as { parts?: unknown }).parts;
  return Array.isArray(parts) && parts.length > 0;
};
const FLAT_LEAST = 0.6;

const say = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** The map with this project's own place on it. The sheet is given back first, so the way home from the map comes to it as
 *  it was, in the moment the address changes, so it is never drawn in between. */
export const openMap = () => {
  const s = useScale.getState();
  if (!s.stop) {
    s.callOff();
    navigate('/map');
    return;
  }
  leavesForMap();
  window.addEventListener('hashchange', () => useScale.getState().close('map'), { once: true });
  navigate('/map');
};

export const useScale = create<ScaleState>((set, get) => {
  const here = (): Place | null => {
    const { focus, ladder, path, stop, cam, flat } = get();
    return ladder && stop ? { focus, ladder, path, stop, cam, flat } : null;
  };
  const step = () => {
    const h = here();
    return h ? [...get().trail.slice(-40), h] : get().trail;
  };
  const moved = (by: 'jump' | 'hand') => ({ n: get().move.n + 1, by });
  /** Going anywhere takes the place of a view still on its way. */
  const takeOver = () => {
    turn += 1;
    if (get().loading) set({ loading: false, coming: null });
  };
  /** Put a stop on the glass, whole, or with the glass as it is. */
  const stand = (ladder: ScaleLadder, stop: ScaleStop, over: Partial<ScaleState> = {}) => {
    const path = stop.direction === 'in' ? stop.path : stop.direction === 'out' ? 'site' : get().path;
    set({ ladder, stop: stop.id, path, cam: homeOf(stop, get().glass), flat: WHOLE, picked: null, facing: null, problem: null, landed: null, move: moved('jump'), ...over });
  };
  /** The next view takes over under the hand: the glass keeps its width where both views have one. */
  const handOver = (next: ScaleStop, way: -1 | 1) => {
    const { ladder, cam, trail } = get();
    const from = stopOf(get());
    if (!ladder || !from) return;
    traced({ at: performance.now(), by: 'stage', crosses: next.id, from: from.id, span: cam.span });
    takeOver();
    if (!sameWorld(from, next)) opened();
    if (next.id === MAP.id) {
      openMap();
      return;
    }
    if (next.direction === 'here') {
      get().close();
      return;
    }
    // Coming back to the view the hand has just left takes that step off the trail.
    const last = trail[trail.length - 1];
    const back = last?.ladder === ladder && last.stop === next.id;
    const keepPath = next.direction === 'out' ? 'site' : next.path;
    set({ stop: next.id, path: keepPath, cam: arrive(from, next, cam, way, get().glass), flat: WHOLE, picked: null, facing: null, landed: null, trail: back ? trail.slice(0, -1) : step(), move: moved('hand') });
  };

  return {
    ...EMPTY,
    project: null,
    auto: true,
    fine: false,
    move: { n: 0, by: 'jump' },
    form: null,
    removed: null,

    open: async (opts = {}) => {
      const sh = useSheet.getState();
      const { project, sheet } = sh;
      if (!project || !sheet) return;
      const mine = (turn += 1);
      const entering = get().stop === null;
      // A running or answered comparison and an open question stay as they are underneath.
      const loop = entering && opts.way === 'in' && opts.ref === undefined && !homeWords(sh).ref ? sh.scope.loop : null;
      if (loop) opts = { ref: `loop:${loop}`, path: 'calculation' };
      const focus = opts.ref !== undefined ? opts.ref : entering ? homeWords(sh).ref : get().focus;
      set({ loading: true, coming: focus && named(sheet, focus), problem: null, project });
      let ladder: ScaleLadder;
      try {
        ladder = await ladderOf(project, sheet, focus);
      } catch (e) {
        if (mine === turn) set({ loading: false, coming: null, problem: say(e) });
        return;
      }
      if (mine !== turn) return;
      const inward = opts.path ?? inwardPath(ladder, 'site');
      const stop = opts.stop
        ? ladder.stops.find((s) => s.id === opts.stop)
        : opts.path && opts.path !== 'site'
          ? ladder.stops.find((s) => s.path === opts.path && s.direction === 'in')
          : opts.way === 'in'
            ? ladder.stops.find((s) => s.path === inward && s.direction === 'in')
            : // The first view past the plant's edge: the one that stands next to the sheet.
              routeOf(ladder, 'site').filter((s) => s.direction === 'out').pop();
      if (!stop) {
        const why = opts.way === 'in' || opts.path ? (whyNot(ladder, inward ?? 'construction') ?? '') : 'The service has no wider view of this record.';
        const what = ladder.focus?.label ?? 'this plant';
        set({ loading: false, coming: null, problem: opts.way === 'in' ? `There is nothing smaller to show at ${what}. ${why}` : why });
        return;
      }
      // Where the way home leads and what it is called are read from the sheet at one moment, as the view takes the stage.
      const now = useSheet.getState();
      if (entering) left = leaveSheet(now);
      const trail = entering ? [] : step();
      set({ loading: false, coming: null, focus, trail, ...(entering ? { home: homeWords(now) } : {}) });
      stand(ladder, stop);
    },

    callOff: () => {
      if (!get().loading) return false;
      takeOver();
      return true;
    },

    to: (id) => {
      const { ladder, stop } = get();
      begins();
      if (id === MAP.id) {
        openMap();
        return;
      }
      const next = ladder?.stops.find((s) => s.id === id);
      if (!ladder || !next) return;
      takeOver();
      if (id === stop) {
        get().fit();
        return;
      }
      if (next.direction === 'here') {
        get().close();
        return;
      }
      stand(ladder, next, { trail: step() });
    },
    wider: () => {
      const { ladder, path, stop } = get();
      if (!ladder || !stop) return;
      const next = pressed(routeOf(ladder, path), stop, -1);
      if (next) get().to(next.id);
    },
    closer: () => {
      const { ladder, path, stop } = get();
      if (!ladder || !stop) return;
      const next = pressed(routeOf(ladder, path), stop, 1);
      if (next) get().to(next.id);
    },

    setPath: (path) => {
      const { ladder, cam } = get();
      const from = stopOf(get());
      if (!ladder || !from || !hasPath(ladder, path) || (from.path === path && from.direction !== 'here')) return;
      const span = isMetric(from) ? cam.span : null;
      const land = landing(ladder, path, span);
      if (!land) return;
      const keep = land.near && span !== null && isMetric(land.stop);
      const label = ladder.paths.find((p) => p.key === path)?.label ?? path;
      takeOver();
      stand(ladder, land.stop, {
        path,
        trail: step(),
        ...(keep ? { cam: { ...homeOf(land.stop, get().glass), span } } : { landed: `${label} opens on ${land.stop.label}.` }),
      });
    },
    setAuto: (auto) => {
      set({ auto });
      const { ladder, path, cam } = get();
      const stop = stopOf(get());
      if (!auto || !ladder || !stop || !isMetric(stop)) return;
      const route = routeOf(ladder, path);
      if (!crossed(route, stop.id, { span: cam.span })) return;
      // Taken up again far from the view's own size, it goes to the view that belongs where the glass stands.
      const next = nearestTo(route.filter(isMetric), cam.span);
      if (!next || next.id === stop.id) return;
      takeOver();
      stand(ladder, next, { trail: step() });
    },

    back: () => {
      takeOver();
      const last = get().trail[get().trail.length - 1];
      if (!last) {
        get().close();
        return;
      }
      set({ ...last, trail: get().trail.slice(0, -1), picked: null, facing: null, landed: null, problem: null, move: moved('jump') });
    },
    close: (to) => {
      takeOver();
      if (get().stop === null) return;
      const was = left;
      left = null;
      if (to !== 'map') leavingFor(get().ladder?.focus?.ref ?? null, stopOf(get())?.direction === 'out');
      set({ ...EMPTY, ...putAway(get()), move: moved('jump') });
      const s = useSheet.getState();
      if (!was || was.sheet !== s.sheet) return;
      const patch = Object.fromEntries(KEPT.filter((k) => s[k] !== was[k]).map((k) => [k, was[k]]));
      if (Object.keys(patch).length) {
        returning = true;
        useSheet.setState(patch as Partial<SheetState>);
        returning = false;
      }
    },
    show: (ref) => {
      get().close();
      const s = useSheet.getState();
      const p = parseRef(ref);
      if (p?.kind === 'run' || p?.rest) {
        if (p.kind !== 'run') s.goTo(`${p.kind}:${p.id}`);
        void useSheet.getState().investigate(ref);
      } else s.goTo(ref, { focus: true });
    },

    sized: (glass) => {
      const { cam, glass: was } = get();
      const stop = stopOf(get());
      const home = stop && homeOf(stop, was);
      const still = home && cam.span === home.span && cam.cx === home.cx && cam.cy === home.cy;
      set({ glass, ...(still ? { cam: homeOf(stop, glass) } : {}) });
    },
    zoom: (at, by, turn) => {
      const s = get();
      const stop = stopOf(s);
      if (!s.ladder || !stop) return;
      const hands = handsOf(s);
      /** Whether the view on that side may take over now: a gesture opens one new view, and one that is out of sight waits. */
      const opens = (way: -1 | 1, cam: ScaleCam | null): ScaleStop | null => {
        const next = beside(hands, stop.id, way);
        if (!next || !s.auto) return null;
        if (!sameWorld(stop, next) && !mayOpen(turn)) return null;
        return way > 0 && cam && !inSight(stop, next, cam, s.glass) ? null : next;
      };
      if (!isMetric(stop)) {
        const { x, y, zoom } = s.flat;
        const [near, wide] = [beside(hands, stop.id, 1), beside(hands, stop.id, -1)];
        const next = Math.max(s.auto ? (wide ? SCHEMATIC_OUT : FLAT_LEAST) : 0.2, Math.min(s.auto ? (near ? SCHEMATIC_IN : flatMost(stop)) : 24, zoom * by));
        const r = next / zoom;
        set({ flat: { zoom: next, x: at.x - (at.x - x) * r, y: at.y - (at.y - y) * r } });
        const way = s.auto ? crossed(hands, stop.id, { zoom: next }) : 0;
        const to = way && opens(way, null);
        if (to) handOver(to, way as -1 | 1);
        return;
      }
      const { least, most } = boundsFor(hands, stop.id, s.auto);
      let span = Math.max(least, Math.min(most, s.cam.span / by));
      const way = s.auto ? crossed(hands, stop.id, { span }) : 0;
      const to = way && opens(way, zoomed(s.cam, at, span));
      // Where the next view may not take over, this one goes as far as its own ground and holds.
      if (way && !to) span = way > 0 ? Math.max(span, Math.min(s.cam.span, edgeSpan(hands, stop.id, 1)!)) : Math.min(span, Math.max(s.cam.span, edgeSpan(hands, stop.id, -1)!));
      const cam = zoomed(s.cam, at, span);
      traced({ at: performance.now(), by: 'stage', stop: stop.id, by_: by, span, was: s.cam.span, held: way !== 0 && !to });
      set({ cam });
      if (to) handOver(to, way as -1 | 1);
    },
    pan: (dx, dy) => {
      const s = get();
      const stop = stopOf(s);
      if (!stop) return;
      const short = s.glass ? Math.min(s.glass.w, s.glass.h) : 1;
      if (isMetric(stop)) {
        const k = s.cam.span / short;
        const cam = { ...s.cam, cx: s.cam.cx - dx * k, cy: s.cam.cy - dy * k };
        // Some of the view stays on the glass; one that was brought out of sight by another way may come back freely.
        const [was, now] = [kept(s.cam, homeOf(stop, s.glass), s.glass), kept(cam, homeOf(stop, s.glass), s.glass)];
        const free = was.cx !== s.cam.cx || was.cy !== s.cam.cy;
        set({ cam: free ? cam : now });
        return;
      }
      const { zoom } = s.flat;
      const [w, h] = [s.glass?.w ?? 1, s.glass?.h ?? 1];
      const hold = (v: number, side: number) => {
        const most = (side * (1 + zoom)) / 2 - 0.15 * side * Math.min(1, zoom);
        return Math.max(-most, Math.min(most, v));
      };
      set({ flat: { zoom, x: hold(s.flat.x + dx, w), y: hold(s.flat.y + dy, h) } });
    },
    fit: () => {
      const stop = stopOf(get());
      if (stop) set({ cam: homeOf(stop, get().glass), flat: WHOLE, move: moved('jump') });
    },
    pick: (key) => set((s) => ({ picked: s.picked === key ? null : key })),
    setFine: (fine) => set({ fine }),

    write: (of) => {
      const kept = get().form;
      const editing = typeof of === 'object';
      const same = kept && kept.draft.id === (editing ? of.id : null);
      set({ form: { draft: same ? kept.draft : editing ? draftFrom(of) : emptyDraft(of), open: true } });
      useSheet.getState().set({ side: 'inspector', sideOpen: true });
    },
    setForm: (form) => set({ form }),

    refresh: async (contextId) => {
      const { project, focus } = get();
      const sheet = useSheet.getState().sheet;
      const mine = (reading += 1);
      ladders.clear();
      if (!project || !sheet || get().stop === null) return;
      // An answer is taken while the stage still looks from the same thing and nothing newer has been read.
      const stands = () => mine === reading && get().project === project && get().stop !== null && get().focus === focus && useSheet.getState().sheet === sheet;
      try {
        const ladder = await ladderOf(project, sheet, focus);
        if (!stands()) return;
        const s = get();
        // A record edited in place is drawn whole again; a new one brings the glass to it.
        const go = contextId ? ladder.stops.find((x) => contextOf(x)?.id === contextId) : undefined;
        const same = ladder.stops.find((x) => x.id === s.stop);
        // Every place on the trail reads the same project, so it takes the new ladder where its stop is still valid.
        const trail = s.trail.flatMap((t) => (t.focus !== focus ? [t] : ladder.stops.some((x) => x.id === t.stop) ? [{ ...t, ladder }] : []));
        set({ trail });
        if (go && go.id === s.stop) stand(ladder, go);
        else if (go) stand(ladder, go, { trail: same ? [...trail, { ...here()!, ladder }] : trail });
        else if (same) set({ ladder });
        else {
          const next = routeOf(ladder, 'site').filter((x) => x.direction === 'out').pop();
          if (next) stand(ladder, next);
          else get().close();
        }
      } catch (e) {
        if (stands()) set({ problem: say(e) });
      }
    },
  };
});

/** Whether a person went somewhere on the sheet between two of its states. An answer that arrives for a question already
 *  asked (a trace, a probe, a report) moves nobody. */
const went = (s: SheetState, was: SheetState) =>
  (['scope', 'sel', 'value', 'ask', 'sheet', 'drawer', 'lens'] as const).some((k) => s[k] !== was[k]) ||
  (s.reviewing && !was.reviewing) ||
  s.probing?.a !== was.probing?.a ||
  s.probing?.b !== was.probing?.b ||
  s.compare?.base !== was.compare?.base ||
  s.compare?.showing !== was.compare?.showing;

useSheet.subscribe((s, was) => {
  if (s.project !== was.project) {
    // Another project takes everything here with it.
    turn += 1;
    left = null;
    ladders.clear();
    useScale.setState({ ...EMPTY, project: s.project, form: null, removed: null });
  } else if (!returning && went(s, was)) {
    // The latest thing a person did stands: a view still on its way is called off, and one on the stage steps aside.
    useScale.getState().callOff();
    if (useScale.getState().stop === null) return;
    turn += 1;
    left = null;
    useScale.setState((x) => ({ ...EMPTY, ...putAway(x) }));
  }
});

// A return to a held result, from wherever it is asked, leaves the stage first.
givesWay(() => useScale.getState().close());

let waiting: string | null = null;
/** Go to a context record's view once the service has placed it. */
export const goWhenPlaced = (contextId: string) => {
  waiting = contextId;
};
/** A row the service has answered is a row it will place on the ladder. */
useStore.subscribe((s, was) => {
  if (s.contexts === was.contexts && s.stateOutbox === was.stateOutbox) return;
  const owed = (o: typeof s.stateOutbox) => o.some((e) => e.kind === 'contexts');
  if (owed(was.stateOutbox) && !owed(s.stateOutbox)) void useScale.getState().refresh(waiting);
  if (!owed(s.stateOutbox)) waiting = null;
});

