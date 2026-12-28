// How things move. Every number of motion in the closer views and on the map stands here, once, so that one hand can tune
// them (site/Tune.tsx) and so that one thing let go feels like another. A spring is worked out from the time that has gone,
// in closed form: it runs alike at 60 and at 120 frames a second, and any frame can give it a new start and a new speed.

/** What a hand may tune, with the values the application ships with. Times are in seconds unless their name says ms. */
export const SHIPPED = {
  /** A view going on to its end after the hand lets go. */
  settle: { response: 0.3, damping: 1 },
  /** Small things: a chip, a thumb, a card as it grows. */
  snap: { response: 0.2, damping: 1 },
  /** A camera on its way to a stop, a unit or an area. */
  drift: { response: 0.55, damping: 1 },
  /** The way back from a soft end. */
  give: { response: 0.35, damping: 0.82 },
  /** What is left of a speed after each ms of coasting. */
  coast: 0.998,
  /** How stiff a soft end is: a higher number gives more. */
  soft: 0.55,
  /** How far ahead a view let go is taken to be going, in ms. */
  headingMs: 180,
  /** The hand's way through one level, as a magnification. */
  travel: 2.6,
  /** A steady hand goes on to the next level after this, in ms. */
  restMs: 900,
};
export type Motion = typeof SHIPPED;
export type Named = 'settle' | 'snap' | 'drift' | 'give';

const KEPT = 'of-motion';
/** The values in use: those shipped, or a person's own from the tuning sheet, in this browser only. */
export const MOTION: Motion = { ...SHIPPED, ...kept() };
function kept(): Partial<Motion> {
  try {
    const own: unknown = JSON.parse(localStorage.getItem(KEPT) ?? '{}');
    return own && typeof own === 'object' ? sound(own as Partial<Motion>) : {};
  } catch {
    return {};
  }
}
/** What of a saved sheet can be used: numbers above nothing, and a coast that slows. */
export function sound(own: Partial<Motion>): Partial<Motion> {
  const out: Record<string, unknown> = {};
  const good = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;
  for (const [key, was] of Object.entries(SHIPPED)) {
    const now = (own as Record<string, unknown>)[key];
    if (typeof was === 'number') {
      if (good(now) && (key !== 'coast' || now < 1) && (key !== 'travel' || now > 1.05)) out[key] = now;
    } else if (now && typeof now === 'object') {
      const { response, damping } = now as { response?: unknown; damping?: unknown };
      if (good(response) && good(damping)) out[key] = { response, damping };
    }
  }
  return out as Partial<Motion>;
}
export function tune(own: Partial<Motion> | null) {
  Object.assign(MOTION, SHIPPED, own ? sound(own) : {});
  try {
    if (own) localStorage.setItem(KEPT, JSON.stringify(MOTION));
    else localStorage.removeItem(KEPT);
  } catch {
    /* the values then last as long as the page */
  }
}

/** The system's wish for less motion, or the person's own in Settings. */
export const still = () => document.documentElement.dataset.reducedMotion === 'true' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ── a spring ─────────────────────────────────────────────────────────
export interface At {
  x: number;
  /** Speed, in units of x a second. */
  v: number;
}
/** Where a spring stands `t` seconds after it was let go at `x0` with speed `v0`, on its way to `to`. */
export function spring({ response, damping }: { response: number; damping: number }, x0: number, v0: number, to: number, t: number): At {
  const w = (2 * Math.PI) / response;
  const y = x0 - to;
  if (t <= 0) return { x: x0, v: v0 };
  if (damping >= 1) {
    // Critical: the quickest way there with no swing past it. A heavier spring is held to the same.
    const c = v0 + w * y;
    const e = Math.exp(-w * t);
    return { x: to + (y + c * t) * e, v: (c - w * (y + c * t)) * e };
  }
  const wd = w * Math.sqrt(1 - damping * damping);
  const c = (v0 + damping * w * y) / wd;
  const e = Math.exp(-damping * w * t);
  const [cos, sin] = [Math.cos(wd * t), Math.sin(wd * t)];
  const x = e * (y * cos + c * sin);
  return { x: to + x, v: -damping * w * x + e * wd * (c * cos - y * sin) };
}

// ── coasting ─────────────────────────────────────────────────────────
/** How far a thing let go at `v` px a ms has gone after `ms`, and how fast it still goes. */
export function coasted(v: number, ms: number): { gone: number; v: number } {
  const r = MOTION.coast;
  const left = Math.pow(r, ms);
  return { gone: (v * (left - 1)) / Math.log(r), v: v * left };
}
/** The speed under which a coasting thing stands, in px a ms. */
export const STANDS = 0.02;

// ── a soft end ───────────────────────────────────────────────────────
/** What of a push `past` an end shows, in a view `size` across: less and less the further it goes. */
export function soft(past: number, size: number): number {
  const d = Math.abs(past);
  return Math.sign(past) * (1 - 1 / ((d * MOTION.soft) / size + 1)) * size;
}
/** The push that shows as `shown`: the way back from what the glass shows. */
export function unsoft(shown: number, size: number): number {
  const s = Math.min(Math.abs(shown), size * 0.98);
  return Math.sign(shown) * ((1 / (1 - s / size) - 1) * size) / MOTION.soft;
}

// ── a hand's speed ───────────────────────────────────────────────────
/** The speed of the last moments of a hand, read when it lets go. A hand that rested before it lifted has none. */
export class Speed {
  private seen: { at: number; x: number; y: number }[] = [];
  add(at: number, dx: number, dy = 0) {
    // A mouse's notch is taken in a few frames, all of them one moment of the hand. Read apart they would make a flick of it.
    const last = this.seen[this.seen.length - 1];
    if (last?.at === at) {
      last.x += dx;
      last.y += dy;
    } else this.seen.push({ at, x: dx, y: dy });
    while (this.seen.length && at - this.seen[0].at > 100) this.seen.shift();
  }
  clear() {
    this.seen = [];
  }
  /** In units a ms, over the last 100 ms of the hand. */
  read(now: number): { x: number; y: number } {
    const on = this.seen.filter((s) => now - s.at <= 100);
    if (on.length < 2 || now - on[on.length - 1].at > 60) return { x: 0, y: 0 };
    const over = Math.max(16, on[on.length - 1].at - on[0].at);
    // The first sample's own way was made before the time that is measured.
    return { x: on.slice(1).reduce((s, p) => s + p.x, 0) / over, y: on.slice(1).reduce((s, p) => s + p.y, 0) / over };
  }
}

// ── one thing in motion ──────────────────────────────────────────────
/** Runs `step` once a frame with the ms since it began, until it answers false. Returns the way to stop it. */
export function frames(step: (ms: number) => boolean): () => void {
  let raf = 0;
  let from: number | null = null;
  const run = () => {
    const now = performance.now();
    from ??= now;
    raf = step(now - from) ? requestAnimationFrame(run) : 0;
  };
  raf = requestAnimationFrame(run);
  return () => cancelAnimationFrame(raf);
}
/** Carries a number to `to` on a named spring. `at` gets each frame's place and speed, and `end` is called once it stands. */
export function carry(name: Named, from: At, to: number, at: (a: At) => void, end?: () => void, close = 0.0005): () => void {
  return frames((ms) => {
    const a = spring(MOTION[name], from.x, from.v, to, ms / 1000);
    if (Math.abs(a.x - to) < close && Math.abs(a.v) < close * 20) {
      at({ x: to, v: 0 });
      end?.();
      return false;
    }
    at(a);
    return true;
  });
}
