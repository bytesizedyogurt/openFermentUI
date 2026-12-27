// How one view becomes another. A closer view grows out of the thing it is of, over the one it came from, and goes back into
// it the same way. A hand moves the change itself: how far it has pushed is how far the change has come, and it can turn
// round in any frame. Let go, a spring takes the change to the end it was heading for (src/lib/motion.ts).
//
// Two views stand at once, each in a layer of its own that is moved and faded and laid out once. The one the address names
// is live. The other is a picture: nothing in it can be pressed, heard or found.
import { create } from 'zustand';
import { mayOpen, opened, pinches, type Turn } from '@/lib/gesture';
import { carry, MOTION, Speed, still, type At, type Named } from '@/lib/motion';
import type { Place } from './ladder';
import { carries, type Carried } from './carry';

export interface Pair {
  from: Place;
  to: Place;
  /** 1 going closer, -1 going wider. */
  way: 1 | -1;
}
/** Who stands on the stage beside the view of the address. The page reads it to draw them. */
export const usePair = create<{ pair: Pair | null }>(() => ({ pair: null }));

type Box = { x: number; y: number; w: number; h: number };
/** A thing that stands in both views, and the copy of it that travels between the two while both of its own places are bare. */
interface Twin {
  wide: { el: HTMLElement | SVGElement; box: Box; grade: number };
  close: { el: HTMLElement; box: Box; grade: number };
  copy: HTMLElement;
}
interface Stage {
  host: () => HTMLElement | null;
  /** Where a plant's mark stands on the map. */
  mark: (site: string) => HTMLElement | null;
}

/** How far the wider view comes towards the reader as the closer one opens. */
const NEARER = 0.1;
/** How long a rest of the hand is before it has let go, in ms: fingers on a pad, and a wheel turned notch by notch. */
const LIFTS = { pad: 140, notch: 520 };
const HANDS = 0.004;

const ramp = (q: number, a: number, b: number) => Math.max(0, Math.min(1, (q - a) / (b - a)));
const boxOf = (r: DOMRect, o: { x: number; y: number }): Box => ({ x: r.x - o.x, y: r.y - o.y, w: r.width, h: r.height });

class Passage {
  /** How far the change has come, 0 to 1. */
  p = 0;
  private pair: Pair | null = null;
  private go: (() => void) | null = null;
  /** It has been decided: the address goes over to the new view. */
  private over = false;
  /** The address is there. */
  private there = false;
  private stops: (() => void) | null = null;
  /** The end a change that runs by itself goes to. */
  private heads: 0 | 1 = 1;
  private lifts: ReturnType<typeof setTimeout> | undefined;
  private speed = new Speed();
  private views = new Map<string, HTMLElement>();
  private stage: Stage | null = null;
  private twins: Twin[] | null = null;
  private seat: Box | null = null;
  private off: { x: number; y: number } | null = null;
  /** The sheet the closer view is written on, which opens out of its seat, and what is laid over it. */
  private leaf: HTMLElement | null = null;
  private air: HTMLElement | null = null;
  /** What it is made of, and how much shows through it once the view stands. */
  private paper = { rgb: '', own: 1 };
  private carried: Carried | null = null;
  private due = false;
  private chips = new Set<(way: 1 | -1, p: number) => void>();
  private eyes = new Set<() => void>();
  /** A thumb holds the change where it is, however long it rests. */
  holding = false;
  /** How a change goes that no hand is making: quicker on a way through several views, and slower as the tour plays. */
  pace: Named = 'settle';

  on(stage: Stage) {
    this.stage = stage;
    return () => {
      if (this.stage !== stage) return;
      this.finish();
      this.stage = null;
    };
  }
  /** A view has its place on the stage. */
  stands(key: string, el: HTMLElement) {
    this.views.set(key, el);
    if (this.pair && this.names(key)) {
      this.again();
      // A drawing that takes its size from the glass is whole a frame later.
      requestAnimationFrame(() => this.pair && this.views.get(key) === el && this.again());
    }
    return () => {
      if (this.views.get(key) === el) this.views.delete(key);
    };
  }
  /** Hears how far a hand has come towards the closer or the wider view. */
  hears(chip: (way: 1 | -1, p: number) => void) {
    this.chips.add(chip);
    return () => void this.chips.delete(chip);
  }
  /** Hears each frame of a change, and its end. */
  follows(eye: () => void) {
    this.eyes.add(eye);
    return () => void this.eyes.delete(eye);
  }
  private again() {
    this.bare();
    this.dress();
    this.draw();
  }
  private bare() {
    this.twins?.forEach((t) => [t.wide.el, t.close.el].forEach((e) => e.style.removeProperty('opacity')));
    this.leaf?.remove();
    this.air?.remove();
    this.carried?.clear();
    this.leaf = this.air = this.carried = this.twins = null;
  }
  private names = (key: string) => this.pair?.from.key === key || this.pair?.to.key === key;
  private set(pair: Pair | null) {
    this.pair = pair;
    this.twins = null;
    this.seat = null;
    this.off = null;
    usePair.setState({ pair });
  }
  private halt() {
    this.stops?.();
    this.stops = null;
    clearTimeout(this.lifts);
  }

  // ── a hand ─────────────────────────────────────────────────────────
  /** Which way a change is under way that the hand itself is making, or 0. */
  get held(): 1 | -1 | 0 {
    return this.pair && !this.over ? this.pair.way : 0;
  }
  /** The two views of a change that has been decided and is still to be seen. */
  get settling(): Pair | null {
    return this.pair && this.over ? this.pair : null;
  }
  /** A hand pushes towards `to`, by a share of the way. `go` opens it. */
  push(from: Place, to: Place, go: () => void, by: number, turn: Turn, { coasts = false } = {}): void {
    if (!mayOpen(turn) || (turn.coasting && !coasts)) return this.lift(turn.at);
    const s = this.settling;
    if (s) {
      if (to.key === s.from.key) this.turnRound(go);
      else this.end();
    }
    this.halt();
    if (!this.pair) {
      this.p = 0;
      this.over = this.there = false;
      this.speed.clear();
      this.go = go;
      this.set({ from, to, way: to.depth >= from.depth ? 1 : -1 });
      this.dress();
    } else if (this.pair.to.key === to.key) this.go = go;
    this.move(by, turn);
  }
  /** The hand goes on in the change it is making, whatever lies under it by now. */
  further(by: number, turn: Turn) {
    if (!mayOpen(turn) || turn.coasting) return this.lift(turn.at);
    if (!this.held) return;
    this.halt();
    this.move(by, turn);
  }
  /** The hand turns back. What it has left over once the change is undone, as a share of the way. */
  back(by: number, turn: Turn): number {
    if (!this.held) return by;
    this.halt();
    const left = Math.max(0, by - this.p);
    this.move(-Math.min(by, this.p), turn);
    if (this.p <= 0) this.end();
    return left;
  }
  private move(by: number, turn: Turn) {
    this.speed.add(turn.at, by);
    this.p = Math.max(0, Math.min(1, this.p + by));
    this.tell();
    this.later();
    if (this.p >= 1 - 1e-9) {
      this.decide();
      return this.finish();
    }
    if (this.holding || pinches()) return;
    // A wheel is turned notch by notch, with a rest after each that lets nothing go.
    this.lifts = setTimeout(() => this.lift(turn.at), Math.abs(turn.dy) >= 60 && this.p < 0.5 ? LIFTS.notch : LIFTS.pad);
  }
  /** The fingers have left: the change goes to the end it was heading for. A pad says nothing as they leave, so the last
   *  turn it gave is when. */
  lift(at = performance.now()) {
    if (!this.held) return;
    this.halt();
    const v = this.speed.read(at).x;
    const to = this.p + v * MOTION.headingMs >= 0.5 ? 1 : 0;
    if (to) this.decide();
    this.run({ x: this.p, v: v * 1000 }, to);
  }
  /** A thumb on the rail puts the change where it wants it. */
  scrub(to: number, turn: Turn) {
    if (this.held) this.move(to - this.p, { ...turn, dy: 0 });
  }
  private decide() {
    if (this.over || !this.pair) return;
    this.over = true;
    opened();
    this.go?.();
  }
  private turnRound(go: (() => void) | null) {
    const s = this.pair!;
    this.halt();
    this.p = 1 - this.p;
    this.over = this.there = false;
    this.go = go;
    this.speed.clear();
    const { twins, seat, off } = this;
    this.set({ from: s.to, to: s.from, way: s.way === 1 ? -1 : 1 });
    // The two views and all that travels between them stand as they stood.
    Object.assign(this, { twins, seat, off });
  }

  // ── a key, a button, the browser's own Back ────────────────────────
  /** The address has gone from one view to another. */
  addressed(from: Place, to: Place) {
    const s = this.pair;
    if (s && s.to.key === to.key) {
      const waits = this.over && this.p >= 1;
      this.over = this.there = true;
      if (waits) this.end();
      else if (!this.stops || !this.heads) this.run({ x: this.p, v: 0 }, 1);
      return;
    }
    if (s && s.from.key === to.key) {
      // The hand turned round before the address had followed it in.
      if (!this.over) return;
      this.turnRound(null);
      this.over = this.there = true;
      return this.run({ x: this.p, v: 0 }, 1);
    }
    this.end();
    // Beside each other at one level there is no way in or out to show. A model has two pictures of the same units.
    const pictures = from.site === to.site && from.deep?.at === 'model' && to.deep?.at === 'model' && from.deep.lens !== to.deep.lens;
    if (still() || (from.depth === to.depth && !pictures) || !this.stage?.host()) return;
    this.p = 0;
    this.over = this.there = true;
    this.go = null;
    this.set({ from, to, way: to.depth >= from.depth ? 1 : -1 });
    this.dress();
    this.draw();
    this.run({ x: 0, v: 0 }, 1);
  }

  private run(from: At, to: 0 | 1) {
    this.halt();
    this.heads = to;
    if (still()) return to ? this.finish() : this.end();
    const steps = carry(
      this.pace,
      from,
      to,
      ({ x }) => {
        this.p = Math.max(0, Math.min(1, x));
        if (!this.over) this.tell();
        this.draw();
      },
      () => (to ? this.finish() : this.end()),
      HANDS,
    );
    this.stops = steps;
  }
  /** The change has come to its end, or is taken there at once. It stands there until the address has followed. */
  finish() {
    if (!this.pair) return;
    if (!this.over || this.there) return this.end();
    this.halt();
    this.p = 1;
    this.draw();
    this.lifts = setTimeout(() => this.end(), 600);
  }
  private end() {
    if (!this.pair) return;
    this.halt();
    this.undress();
    this.p = 0;
    this.over = this.there = false;
    this.go = null;
    this.tell(0);
    this.set(null);
    this.eyes.forEach((e) => e());
  }
  private tell(p = this.p) {
    const way = this.pair?.way ?? 1;
    this.chips.forEach((c) => {
      c(way, p);
      c(way === 1 ? -1 : 1, 0);
    });
  }

  // ── what is seen ───────────────────────────────────────────────────
  /** Draw once this turn of the hand has reached the map underneath. */
  private later() {
    if (this.due) return;
    this.due = true;
    queueMicrotask(() =>
      queueMicrotask(() => {
        this.due = false;
        this.draw();
      }),
    );
  }
  private sides() {
    const { from, to, way } = this.pair!;
    return way === 1 ? { wide: from, close: to } : { wide: to, close: from };
  }
  private dress() {
    const host = this.stage?.host();
    if (host) host.dataset.passing = this.sides().wide.depth ? 'deep' : 'map';
  }
  private undress() {
    const host = this.stage?.host();
    this.bare();
    for (const el of this.views.values()) clear(el);
    if (!host) return;
    delete host.dataset.passing;
    delete host.dataset.p;
    veil(host, 0);
    this.marked()?.style.removeProperty('--gone');
  }
  private marked = () => (this.pair ? (this.stage?.mark(this.sides().close.site) ?? null) : null);

  /** Reads where everything stands with nothing moved, and lays out what travels. */
  private measure(host: HTMLElement): boolean {
    const { wide, close } = this.sides();
    const near = this.views.get(close.key);
    const far = this.views.get(wide.key);
    if (!near || (wide.depth > 0 && !far)) return false;
    clear(near);
    if (far) clear(far);
    const o = host.getBoundingClientRect();
    const mark = wide.depth ? null : this.stage!.mark(close.site);
    // A plant's card opens into its board; with no card in sight, its mark does.
    const seat = far ? ([...far.querySelectorAll<HTMLElement>('[data-seat], [data-into]')].find((e) => e.dataset.seat === close.key || e.dataset.into === close.key) ?? null) : (mark?.querySelector<HTMLElement>('[data-seat]') ?? mark);
    this.seat = seat ? boxOf(seat.getBoundingClientRect(), o) : null;
    if (mark) {
      const m = mark.getBoundingClientRect();
      this.off = { x: m.x - o.x, y: m.y - o.y };
    }
    this.twins = [];
    if (far && wide.deep?.at === 'model' && close.deep?.at === 'model' && wide.deep.lens !== close.deep.lens) {
      this.carried = carries(host, far, near);
      return true;
    }
    this.leaf = document.createElement('div');
    this.leaf.className = 'st-leaf';
    this.leaf.style.zIndex = String(19 + close.depth);
    const [red, green, blue, own = 1] = getComputedStyle(near).backgroundColor.match(/[\d.]+/g)!.map(Number);
    this.paper = { rgb: `${red} ${green} ${blue}`, own };
    this.air = document.createElement('div');
    this.air.className = 'st-air';
    for (const e of [this.leaf, this.air]) {
      e.dataset.carry = '';
      e.setAttribute('aria-hidden', 'true');
    }
    const scope: Element[] = far ? (seat ? [seat, far] : [far]) : mark ? [mark] : [];
    for (const el of near.querySelectorAll<HTMLElement>('[data-twin]')) {
      const name = CSS.escape(el.dataset.twin!);
      const was = scope.map((s) => s.querySelector<HTMLElement | SVGElement>(`[data-twin="${name}"]`)).find(Boolean);
      if (!was) continue;
      const [w, c] = [boxOf(was.getBoundingClientRect(), o), boxOf(el.getBoundingClientRect(), o)];
      if (!w.h || !c.h || c.y > o.height || w.y > o.height) continue;
      const copy = copyOf(el, c);
      this.air.append(copy);
      this.twins.push({ wide: { el: was, box: w, grade: grade(was, w) }, close: { el, box: c, grade: grade(el, c) }, copy });
    }
    this.twins.forEach((t) => [t.wide.el, t.close.el].forEach((e) => (e.style.opacity = '0')));
    host.append(this.leaf, this.air);
    return true;
  }

  private draw() {
    const host = this.stage?.host();
    if (!host || !this.pair) return;
    const { wide, close } = this.sides();
    const q = this.pair.way === 1 ? this.p : 1 - this.p;
    const [near, far] = [this.views.get(close.key), this.views.get(wide.key)];
    if (!this.twins && !still()) this.measure(host);
    host.dataset.p = this.p.toFixed(4);
    this.eyes.forEach((e) => e());
    if (!wide.depth) {
      veil(host, still() ? Number(q >= 0.5) : ramp(q, 0, 0.45));
      near?.style.setProperty('--come', still() ? '1' : q.toFixed(4));
      this.marked()?.style.setProperty('--gone', String(still() ? Number(q >= 0.5) : ramp(q, 0, 0.3)));
    }
    if (still()) {
      // The two trade places half way, by a short fade and with no travel (site.css).
      if (near) near.style.opacity = q >= 0.5 ? '1' : '0';
      if (far) far.style.opacity = q >= 0.5 ? '0' : '1';
      return;
    }
    if (this.carried) {
      if (near) near.style.opacity = String(ramp(q, 0.45, 0.95));
      if (far) far.style.opacity = String(1 - ramp(q, 0.05, 0.55));
      return this.carried.draw(q);
    }
    const [W, H] = [host.clientWidth, host.clientHeight];
    let [dx, dy] = [0, 0];
    if (this.off) {
      // The mark goes with the ground while the map is still being magnified.
      const m = this.marked()?.getBoundingClientRect();
      const o = host.getBoundingClientRect();
      if (m) [dx, dy] = [m.x - o.x - this.off.x, m.y - o.y - this.off.y];
    }
    // With no seat in sight the view opens from just inside the glass.
    const s = this.seat ? { ...this.seat, x: this.seat.x + dx, y: this.seat.y + dy } : { x: W * 0.06, y: H * 0.06, w: W * 0.88, h: H * 0.88 };
    const box = { x: s.x * (1 - q), y: s.y * (1 - q), w: s.w + (W - s.w) * q, h: s.h + (H - s.h) * q };
    if (this.leaf) {
      const l = this.leaf.style;
      l.transform = `translate(${box.x.toFixed(2)}px, ${box.y.toFixed(2)}px)`;
      [l.width, l.height, l.borderRadius] = [`${box.w.toFixed(2)}px`, `${box.h.toFixed(2)}px`, `${(8 * (1 - ramp(q, 0.7, 1))).toFixed(2)}px`];
      l.opacity = String(ramp(q, 0, this.seat ? 0.08 : 0.35));
      l.backgroundColor = `rgb(${this.paper.rgb} / ${(1 + (this.paper.own - 1) * ramp(q, 0.75, 1)).toFixed(3)})`;
    }
    // The view is written on the leaf: as wide as it, and cut where it ends.
    const k = Math.max(box.w / W, box.h / H);
    const T = { k, x: box.x, y: box.y };
    if (near) {
      place(near, T);
      near.style.clipPath = `inset(0 ${Math.max(0, W - box.w / k).toFixed(2)}px ${Math.max(0, H - box.h / k).toFixed(2)}px 0)`;
      near.style.backgroundColor = 'transparent';
      near.style.opacity = String(ramp(q, 0.1, 0.5));
    }
    const kf = far ? 1 + NEARER * q : 1;
    const F = { k: kf, x: far ? (s.x + s.w / 2) * (1 - kf) : dx, y: far ? (s.y + s.h / 2) * (1 - kf) : dy };
    if (far) place(far, F);
    // What stands in both leaves its place in the one and has reached its place in the other half way, and goes on with it.
    const e = ramp(q, 0, 0.55);
    const m = e * e * (3 - 2 * e);
    this.twins?.forEach(({ wide: a, close: b, copy }) => {
      const [ax, ay, ak] = [F.x + a.box.x * F.k, F.y + a.box.y * F.k, (a.grade / b.grade) * F.k];
      const [bx, by] = [T.x + b.box.x * T.k, T.y + b.box.y * T.k];
      place(copy, { k: ak * Math.pow(T.k / ak, m), x: ax + (bx - ax) * m, y: ay + (by - ay) * m });
    });
  }
}

/** What a twin is measured by: words by the size they are set in, everything else by its height. */
const grade = (el: Element, box: Box) => (el instanceof HTMLElement && el.textContent?.trim() && !el.querySelector('svg') ? parseFloat(getComputedStyle(el).fontSize) : box.h);
const place = (el: HTMLElement, t: { k: number; x: number; y: number }) => {
  el.style.transform = `translate(${t.x.toFixed(2)}px, ${t.y.toFixed(2)}px) scale(${t.k.toFixed(5)})`;
};
const WORN = ['font', 'color', 'letter-spacing', 'white-space', '--map-halo'];
/** A copy of a thing to travel with, dressed as it is where it comes from. */
function copyOf(el: HTMLElement, box: Box): HTMLElement {
  const copy = el.cloneNode(true) as HTMLElement;
  const worn = getComputedStyle(el);
  for (const e of [copy, ...copy.querySelectorAll('[data-testid], [id]')]) for (const a of ['data-testid', 'id', 'data-twin', 'data-heading', 'tabindex', 'class']) if (a !== 'class' || e === copy) e.removeAttribute(a);
  for (const w of WORN) copy.style.setProperty(w, worn.getPropertyValue(w));
  Object.assign(copy.style, { position: 'absolute', left: '0', top: '0', margin: '0', width: `${Math.ceil(box.w)}px`, transformOrigin: '0 0', opacity: '1' });
  copy.dataset.flies = el.dataset.twin!;
  return copy;
}
function clear(el: HTMLElement) {
  for (const p of ['transform', 'opacity', 'clip-path', 'background-color', '--come']) el.style.removeProperty(p);
}
/** What lies over the map goes as a plant's own view comes. */
function veil(host: HTMLElement, gone: number) {
  if (gone) host.style.setProperty('--veil', String(1 - gone));
  else host.style.removeProperty('--veil');
}

export const passage = new Passage();
/** The hand's way through one level, as a natural logarithm. */
export const LEVEL = () => Math.log(MOTION.travel);
