// One hand on one surface. Every wheel, trackpad and pinch that moves a drawing or a map comes through here, so the sheet,
// the scale stage and the map read a gesture the same way and it stays one gesture as it passes from one to the next.
//
//   Two fingers up and down, a wheel, a pinch: magnify round the pointer. Two fingers sideways, a drag: move.
//
// A gesture is a run of events with no rest in it and no turning back. It goes on in the frame it is seen, and it opens at
// most one new view: what is left of its run after that is spent. A turn back is a new gesture at once, and so is a fresh
// push in the middle of a run that is dying away, so nothing a person means waits for a clock.
import { traced } from './gestureTrace';
import { MOTION } from './motion';

/** Events further apart than this are two gestures, in ms. */
const REST = 200;
/** A view that has just opened may hold the page up for longer than that, and a run-out goes on beneath the pause. */
const REST_OPENED = 700;
/** How far two fingers go, in px, before their way is settled. */
const SETTLES = 24;
/** What a pixel of wheel magnifies by, as a natural logarithm: a mouse's notch is about a quarter larger. */
const WHEEL = 0.0024;
const PINCH = 0.01;
/** The most one event does, in px. */
const MOST = 120;

export interface Turn {
  /** The gesture it belongs to. */
  id: number;
  way: 'zoom' | 'pan';
  /** What to magnify by, as a natural logarithm: above 0 is closer. */
  ln: number;
  dx: number;
  dy: number;
  /** The run is dying away by itself: fingers have left the pad. */
  coasting: boolean;
  /** Events of the run that grew smaller, one after another. */
  fades?: number;
  at: number;
}

/** What is known of the run of events so far. */
export interface Run {
  id: number;
  at: number;
  way: 'zoom' | 'pan';
  x: number;
  y: number;
  /** 1 closer, -1 wider, 0 before either. */
  dir: -1 | 0 | 1;
  last: number;
  peak: number;
  /** Events in a row that grew no larger, counted where they grew smaller. */
  fading: number;
  pinch: boolean;
}
export const RESTING: Run = { id: 0, at: -Infinity, way: 'zoom', x: 0, y: 0, dir: 0, last: 0, peak: 0, fading: 0, pinch: false };

export interface Wheel {
  dx: number;
  dy: number;
  /** WheelEvent.deltaMode: pixels, lines or pages. */
  mode: number;
  pinch: boolean;
  at: number;
}

/** One wheel event read as part of the run before it. `has` says that run has opened a view: a pause leaves what dwindles
 *  after it the same run, so a flick held up by a busy page stays one flick. */
export function readWheel(was: Run, e: Wheel, has = false): { run: Run; turn: Turn } {
  const unit = e.mode === 1 ? 16 : e.mode === 2 ? 400 : 1;
  const [dx, dy] = [e.dx * unit, e.dy * unit];
  const dwindles = has && Math.abs(dy) < was.last && Math.sign(-dy) === was.dir;
  let on = e.at - was.at < (dwindles ? REST_OPENED : REST) && was.pinch === e.pinch ? was : null;
  const [x, y] = [(on?.x ?? 0) + dx, (on?.y ?? 0) + dy];
  const settled = !!on && Math.hypot(on.x, on.y) >= SETTLES;
  const way = e.pinch ? 'zoom' : settled ? on!.way : Math.abs(x) > Math.abs(y) ? 'pan' : 'zoom';
  const size = Math.abs(way === 'zoom' ? dy : Math.hypot(dx, dy));
  const dir = dy === 0 ? 0 : dy < 0 ? 1 : -1;
  // A pad gives off a stray event of under a pixel as fingers lift: it moves the drawing that much and turns nothing round.
  const back = !!on && way === 'zoom' && on.dir !== 0 && dir !== 0 && dir !== on.dir && size >= 1;
  const coasted = !!on && on.fading >= 4 && on.last < on.peak * 0.8;
  // A browser that is busy gives two events as one, twice the size of its neighbours: that is no fresh push.
  const again = coasted && size > on!.last * 2.2 + 3;
  if (back || again) on = null;
  // A steady run holds the count where it is, and a real decline alone adds to it.
  const fading = on && size <= on.last * 1.02 ? on.fading + (size < on.last * 0.98 ? 1 : 0) : 0;
  const peak = Math.max(on?.peak ?? 0, size);
  const run: Run = { id: on ? on.id : was.id + 1, at: e.at, way, x: on ? x : dx, y: on ? y : dy, dir: (size >= 1 && dir) || on?.dir || dir, last: size < 1 && on ? on.last : size, peak, fading, pinch: e.pinch };
  const ln = way === 'zoom' ? -Math.max(-MOST, Math.min(MOST, dy)) * (e.pinch ? PINCH : WHEEL) : 0;
  return { run, turn: { id: run.id, way, ln, dx, dy, coasting: fading >= 4 && size < peak * 0.8, fades: fading, at: e.at } };
}

// ── what a gesture has opened ────────────────────────────────────────
/** The run in hand, wherever it is played. */
let run: Run = RESTING;
let spent = { id: -1, at: 0 };
/** Raised at each new view, so what a surface still owed the last one is dropped. */
let views = 0;
/** The gesture in hand has opened a view. */
export const opened = () => {
  spent = { id: run.id, at: performance.now() };
  views += 1;
};
/** Whether this gesture may still open a view. A steady hand goes on past one on purpose, after a rest (motion.ts). A run
 *  already in decline stays in the view it opened, however slowly a busy machine hands its events over. */
export const mayOpen = (turn: Pick<Turn, 'id' | 'at' | 'coasting' | 'fades'>): boolean => turn.id !== spent.id || (!turn.coasting && (turn.fades ?? 0) < 3 && turn.at - spent.at > MOTION.restMs);
/** What is left of a turn in the view its gesture has just opened: nothing of a run that dies away, and a steady one takes
 *  hold again little by little. */
export const residual = (turn: Turn): number => (turn.id !== spent.id ? 1 : turn.coasting ? 0 : Math.max(0, Math.min(1, (turn.at - spent.at - 120) / 380)));
/** A press, a drag or a key begins a gesture of its own. */
export const begins = (): number => {
  run = { ...RESTING, id: run.id + 1, at: performance.now() };
  return run.id;
};
export const inHand = (): number => run.id;

/** How many fingers are on the screen, wherever they came down. */
let onScreen = 0;
if (typeof window !== 'undefined') for (const k of ['touchstart', 'touchend', 'touchcancel']) window.addEventListener(k, (e) => void (onScreen = (e as TouchEvent).touches.length), { capture: true, passive: true });
/** Two fingers that rest on the glass still hold what they moved. A pad says nothing of the kind. */
export const pinches = () => onScreen > 1;

// ── one surface ──────────────────────────────────────────────────────
export interface Hands {
  /** Magnify by `by` round a place on the surface, in its own pixels. */
  zoom: (at: { x: number; y: number }, by: number, turn: Turn) => void;
  pan: (dx: number, dy: number, turn: Turn) => void;
  /** A new gesture has begun here: whatever glides stops where it stands. */
  begin?: () => void;
}

/** A mouse's notch is taken in a few frames; what a trackpad gives in one event is taken whole. */
const WHOLE = 0.16;
const SHARE = 0.45;
/** A rest this long, in ms, and what a turn cut short is forgotten. */
const OWES_FOR = 300;

/** Listen to the wheel, the trackpad and Safari's own pinch on `el`. `from` is the element their places are measured from.
 *  Returns the way to stop. */
export function listen(el: HTMLElement, hands: Hands, { from = el, name, takes }: { from?: HTMLElement; name: string; /** Whether an event here is this surface's. */ takes?: (e: Event) => boolean }): () => void {
  let raf = 0;
  let seen = -1;
  let due: { ln: number; dx: number; dy: number; turn: Turn; at: { x: number; y: number }; views: number } | null = null;
  /** What a turn of the hand cut short: how much of the push before it was still to come. */
  let owed = { ln: 0, views, at: 0 };
  const flush = () => {
    raf = 0;
    const d = due;
    if (!d) return;
    if (d.views !== views) {
      due = null;
      return;
    }
    if (d.dx || d.dy) hands.pan(-d.dx, -d.dy, d.turn);
    const part = Math.abs(d.ln) <= WHOLE ? d.ln : d.ln * SHARE;
    due = Math.abs(d.ln - part) > 1e-6 ? { ...d, ln: d.ln - part, dx: 0, dy: 0 } : null;
    const share = part * residual(d.turn);
    if (share) hands.zoom(d.at, Math.exp(share), d.turn);
    if (due && !raf) raf = requestAnimationFrame(flush);
  };
  const take = (turn: Turn, clientX: number, clientY: number) => {
    const fresh = turn.id !== seen;
    if (fresh) {
      seen = turn.id;
      hands.begin?.();
    }
    const r = from.getBoundingClientRect();
    let on = due?.views === views ? due : null;
    if (owed.views !== views || turn.at - owed.at > OWES_FOR) owed = { ln: 0, views, at: turn.at };
    // A turn of the hand goes on from the frame it sees. What the push before it still had to give is settled out of the
    // steps that follow, half of each at most, so the picture turns at once and there and back is the same place.
    if (on && fresh && on.ln * turn.ln < 0) {
      owed.ln += on.ln;
      on = { ...on, ln: 0 };
    }
    owed.at = turn.at;
    const settled = Math.sign(owed.ln) * Math.min(Math.abs(owed.ln), Math.abs(turn.ln) / 2);
    owed.ln -= settled;
    due = { ln: (on?.ln ?? 0) + turn.ln + settled, dx: (on?.dx ?? 0) + (turn.way === 'pan' ? turn.dx : 0), dy: (on?.dy ?? 0) + (turn.way === 'pan' ? turn.dy : 0), turn, at: { x: clientX - r.left, y: clientY - r.top }, views };
    if (!raf) raf = requestAnimationFrame(flush);
  };
  const wheel = (e: WheelEvent) => {
    onScreen = 0;
    if (e.defaultPrevented || (takes && !takes(e))) return;
    e.preventDefault();
    // The event's own time: a page held up gets several at once, and the hand gave them one after another.
    const now = e.timeStamp || performance.now();
    const read = readWheel(run, { dx: e.deltaX, dy: e.deltaY, mode: e.deltaMode, pinch: e.ctrlKey, at: now }, run.id === spent.id);
    run = read.run;
    traced({ at: now, by: name, delta: [e.deltaX, e.deltaY], pinch: e.ctrlKey, id: run.id, way: read.turn.way, ln: read.turn.ln, coasting: read.turn.coasting, share: residual(read.turn) });
    take(read.turn, e.clientX, e.clientY);
  };
  // Safari on a Mac tells a trackpad's pinch by events of its own. On a touch screen the fingers themselves are read.
  let scale = 1;
  const safari = (e: Event) => {
    if (takes && !takes(e)) return;
    e.preventDefault();
    if (navigator.maxTouchPoints > 0) return;
    const g = e as Event & { scale: number; clientX: number; clientY: number };
    const now = performance.now();
    if (e.type === 'gesturestart') {
      scale = 1;
      begins();
      return;
    }
    const ln = Math.log(Math.max(0.01, g.scale) / scale);
    scale = Math.max(0.01, g.scale);
    const dir = ln > 0 ? 1 : ln < 0 ? -1 : 0;
    if (dir && run.dir && dir !== run.dir) begins();
    run = { ...run, at: now, dir: dir || run.dir, pinch: true };
    traced({ at: now, by: name, delta: [0, 0], pinch: true, id: run.id, way: 'zoom', ln, coasting: false, share: 1 });
    take({ id: run.id, way: 'zoom', ln, dx: 0, dy: 0, coasting: false, at: now }, g.clientX, g.clientY);
  };
  const kinds = ['gesturestart', 'gesturechange', 'gestureend'];
  el.addEventListener('wheel', wheel, { passive: false });
  kinds.forEach((k) => el.addEventListener(k, safari, { passive: false }));
  return () => {
    cancelAnimationFrame(raf);
    due = null;
    el.removeEventListener('wheel', wheel);
    kinds.forEach((k) => el.removeEventListener(k, safari));
  };
}

// ── fingers ──────────────────────────────────────────────────────────
export interface Pt {
  x: number;
  y: number;
}
/** The fingers or the pointer that are down on one surface, read together: the place between them and how far apart. */
export class Fingers {
  private down = new Map<number, Pt>();
  get count() {
    return this.down.size;
  }
  press(id: number, p: Pt) {
    this.down.set(id, p);
  }
  has(id: number) {
    return this.down.has(id);
  }
  /** What a move did: from where to where, and by what ratio. Null for a pointer that is not down. */
  move(id: number, p: Pt): { from: Pt; to: Pt; by: number } | null {
    if (!this.down.has(id)) return null;
    const was = this.read();
    this.down.set(id, p);
    const now = this.read();
    return { from: was.mid, to: now.mid, by: this.down.size > 1 && was.apart > 4 && now.apart > 4 ? now.apart / was.apart : 1 };
  }
  lift(id: number) {
    this.down.delete(id);
  }
  clear() {
    this.down.clear();
  }
  private read(): { mid: Pt; apart: number } {
    const at = [...this.down.values()].slice(0, 2);
    const mid = { x: at.reduce((s, p) => s + p.x, 0) / at.length, y: at.reduce((s, p) => s + p.y, 0) / at.length };
    return { mid, apart: at.length > 1 ? Math.hypot(at[0].x - at[1].x, at[0].y - at[1].y) : 0 };
  }
}

// ── an end of a view ─────────────────────────────────────────────────
/** What it takes to go on through an end, as a natural logarithm of zoom: about four notches of a wheel. */
export const THROUGH = Math.log(MOTION.travel);

/** How far a hand has pushed on at the end of a view, towards one named place. It lasts while the hand means the same place. */
export class Pressure {
  key: string | null = null;
  near = 0;
  private push = 0;
  /** Adds a turn towards `key`. True when it is through. */
  add(key: string, ln: number, turn: Turn): boolean {
    if (this.key !== key) this.push = 0;
    this.key = key;
    if (mayOpen(turn)) this.push += Math.abs(ln) * (turn.coasting ? 0.2 : 1);
    this.near = Math.min(1, this.push / THROUGH);
    return this.near >= 1 && mayOpen(turn) && !turn.coasting;
  }
  clear() {
    this.key = null;
    this.push = 0;
    this.near = 0;
  }
}
