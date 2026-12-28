// What a page lays on the ground in numbers: areas coloured in steps, dots and circles whose area is the number, stretches as
// wide as it, circles of a true size, places. The map is given shares and words and knows nothing of what they count. Every
// one of them is drawn to one scale inside its layer, and each may be pressed for what it depends on.
import type { LatLon, MapCam, MapLayer, MapThing } from '../contract';
import { MOTION, spring, still } from '@/lib/motion';
import { unpack } from './ground';
import { meets, type Box } from './place';
import { metresPer, onGlass, placeOf, toMap, type Pt, type Size } from './project';
import { laneOf, seen } from './reach';

/** Half the width of the largest dot and of the largest circle, and the width of the widest stretch, in px. */
export const LARGEST = { dots: 12, rounds: 24, bands: 26 };
const SMALLEST = { dots: 2.6, rounds: 3, bands: 1.6 };
/** The size a share is drawn at: the area of a dot, the width of a stretch. */
export const sizeOf = (as: 'dots' | 'rounds' | 'bands', share: number) => Math.max(SMALLEST[as], LARGEST[as] * (as === 'bands' ? share : Math.sqrt(share)));
/** A layer at the edge of its height keeps what it does until the glass spans this much more or less. */
const HOLDS = 1.05;
/** A dot is named while so many are based on the glass, and an area while it is this wide on it, in px. */
const NAMED = 40;
const ROOMY = 62;

export interface Inks {
  grown: string;
  drawn: string;
  steps: number[];
  around: string;
  violet: string;
  in: string;
  out: string;
  trade: string;
  halo: string;
}
export interface Glass {
  cam: MapCam;
  glass: Size;
  free: Box;
  /** The ground across the free map, in km. */
  across: number;
}
interface Ring {
  xy: Float64Array;
  box: { x0: number; y0: number; x1: number; y1: number };
}
interface Kept {
  layer: MapLayer;
  rings: Map<string, Ring[]>;
  lanes: Map<string, Pt[]>;
  /** How far a dot stands aside of others on its very spot, in px. */
  aside: Map<string, Pt>;
  lit: { from: number; to: number; at: number };
  gone: boolean;
}
interface Label {
  id: string | null;
  key: string;
  name: string;
  number: string;
  at: Pt;
  /** How far its words stand from its place, or `on` it. */
  off: number | 'on';
  w: number;
  strong: boolean;
  /** Where a ring's words go when its top is taken. */
  else?: Pt;
  /** The sides its words try, first to last, where the usual ones do not serve. */
  sides?: Side[];
}
export interface Hit {
  id: string;
  says: string;
}
/** A side of a place, or a step across and down from it, in px. */
type Side = 'right' | 'left' | 'above' | 'below' | 'on' | 'foot' | `${number},${number}`;
/** Where in an area its name may stand, in shares of its box. */
const WITHIN = [[0, 0], [0, -0.28], [0, 0.28], [-0.2, 0], [0.2, 0], [-0.2, -0.28], [0.2, -0.28], [-0.2, 0.28], [0.2, 0.28]];

/** Dots on one very spot, set round it until they touch, so each can be seen and pressed. */
export function setAside(things: MapThing[]): Map<string, Pt> {
  const spots = new Map<string, MapThing[]>();
  for (const t of things) {
    const key = `${t.at.latitude.toFixed(2)},${t.at.longitude.toFixed(2)}`;
    spots.set(key, [...(spots.get(key) ?? []), t]);
  }
  const out = new Map<string, Pt>();
  for (const on of spots.values()) {
    if (on.length < 2) continue;
    const r = (Math.max(...on.map((t) => sizeOf('dots', t.share ?? 0))) + 0.5) / Math.sin(Math.PI / on.length);
    on.forEach((t, i) => out.set(t.id, { x: -r * Math.cos((2 * Math.PI * i) / on.length), y: -r * Math.sin((2 * Math.PI * i) / on.length) }));
  }
  return out;
}

const bounded = (xy: Float64Array): Ring => {
  const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (let i = 0; i < xy.length; i += 2) {
    const p = toMap(xy[i], xy[i + 1]);
    [xy[i], xy[i + 1]] = [p.x, p.y];
    box.x0 = Math.min(box.x0, p.x);
    box.x1 = Math.max(box.x1, p.x);
    box.y0 = Math.min(box.y0, p.y);
    box.y1 = Math.max(box.y1, p.y);
  }
  return { xy, box };
};

export class Shapes {
  private kept = new Map<string, Kept>();
  private labels: (Label & { box: Box })[] = [];
  private stood = new Map<string, Side>();
  private els = new Map<string, HTMLElement>();
  private widths = new Map<string, number>();
  private pen = document.createElement('canvas').getContext('2d')!;
  private hatch: { ink: string; of: CanvasPattern } | null = null;
  constructor(private words: HTMLElement) {}

  /** The layers a page gives now. One that is gone fades from where it stands. */
  update(layers: MapLayer[]) {
    const ids = new Set(layers.map((l) => l.id));
    for (const [id, k] of this.kept) k.gone = !ids.has(id);
    for (const layer of layers) {
      const was = this.kept.get(layer.id);
      if (was?.layer === layer) continue;
      this.kept.set(layer.id, { layer, rings: new Map(), lanes: new Map(), aside: layer.as === 'dots' ? setAside(layer.things) : new Map(), lit: was?.lit ?? { from: 0, to: 0, at: 0 }, gone: false });
    }
  }
  /** The layers in sight, for the key at the foot of the map. */
  get lit(): string[] {
    return [...this.kept.values()].filter((k) => !k.gone && k.lit.to).map((k) => k.layer.id);
  }
  private share(k: Kept, now: number): number {
    const { from, to, at } = k.lit;
    if (still() || from === to) return to;
    const x = spring(MOTION.drift, from, 0, to, (now - at) / 1000).x;
    return Math.abs(x - to) < 0.01 ? to : Math.max(0, Math.min(1, x));
  }
  /** Which layers this height shows, before anything of a frame is drawn. */
  private turn(k: Kept, g: Glass, now: number): number {
    const { over = 0, under = Infinity } = k.layer;
    const room = k.lit.to ? HOLDS : 1;
    const to = !k.gone && g.across * room > over && g.across < under * room ? 1 : 0;
    if (to !== k.lit.to) k.lit = { from: this.share(k, now), to, at: now };
    return this.share(k, now);
  }
  private ringsOf(k: Kept, id: string, rings: string[], step: number): Ring[] {
    let held = k.rings.get(id);
    if (!held) k.rings.set(id, (held = rings.map((r) => bounded(unpack(r, step)))));
    return held;
  }
  private path(ctx: CanvasRenderingContext2D, rings: Ring[], g: Glass, closed = true): boolean {
    const { cam, glass } = g;
    let any = false;
    for (const { xy, box } of rings) {
      const by = Math.round(cam.x - (box.x0 + box.x1) / 2);
      const at = (x: number, y: number) => [glass.w / 2 + (x + by - cam.x) * cam.k, glass.h / 2 + (y - cam.y) * cam.k] as const;
      const [l, t] = at(box.x0, box.y0);
      const [r, b] = at(box.x1, box.y1);
      if (r < 0 || b < 0 || l > glass.w || t > glass.h) continue;
      any = true;
      for (let i = 0; i < xy.length; i += 2) {
        const [x, y] = at(xy[i], xy[i + 1]);
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      if (closed) ctx.closePath();
    }
    return any;
  }
  private lined(ctx: CanvasRenderingContext2D, ink: string): CanvasPattern {
    if (this.hatch?.ink === ink) return this.hatch.of;
    const c = document.createElement('canvas');
    c.width = c.height = 7;
    const p = c.getContext('2d')!;
    p.strokeStyle = ink;
    p.lineWidth = 1.1;
    for (const by of [-7, 0, 7]) {
      p.moveTo(by, 7);
      p.lineTo(by + 7, 0);
    }
    p.stroke();
    this.hatch = { ink, of: ctx.createPattern(c, 'repeat')! };
    return this.hatch.of;
  }

  /** Coloured ground, laid beneath the roads and the borders already drawn. True while a layer is on its way in or out. */
  under(ctx: CanvasRenderingContext2D, g: Glass, inks: Inks, now: number): boolean {
    let moves = false;
    for (const [id, k] of this.kept) {
      const s = this.turn(k, g, now);
      if (s !== k.lit.to) moves = true;
      if (k.gone && !s) this.kept.delete(id);
    }
    ctx.save();
    ctx.globalCompositeOperation = 'destination-over';
    ctx.lineJoin = 'round';
    for (const k of this.kept.values()) {
      const l = k.layer;
      const s = this.share(k, now);
      if (l.as !== 'areas' || !s) continue;
      for (const a of l.things) {
        ctx.beginPath();
        if (!this.path(ctx, this.ringsOf(k, a.id, a.rings, l.step), g)) continue;
        // What is drawn first lies on top here, so the line comes before its ground.
        ctx.globalAlpha = 0.45 * s;
        ctx.strokeStyle = inks[l.ink ?? 'grown'];
        ctx.lineWidth = 0.8;
        ctx.stroke();
        ctx.globalAlpha = s * (a.level === null ? 0.35 : a.level ? inks.steps[Math.min(a.level, inks.steps.length) - 1] : 0.05);
        ctx.fillStyle = a.level === null ? this.lined(ctx, inks.around) : inks[l.ink ?? 'grown'];
        ctx.fill('evenodd');
      }
    }
    ctx.restore();
    return moves;
  }
  /** Everything that is based on the ground, over its lines. */
  over(ctx: CanvasRenderingContext2D, g: Glass, inks: Inks, now: number, read: string | null) {
    const { cam, glass } = g;
    ctx.save();
    ctx.lineJoin = 'round';
    for (const k of this.kept.values()) {
      const l = k.layer;
      const s = this.share(k, now);
      if (!s) continue;
      if (l.as === 'areas') {
        const a = l.things.find((t) => t.id === read);
        ctx.beginPath();
        if (!a || !this.path(ctx, this.ringsOf(k, a.id, a.rings, l.step), g)) continue;
        ctx.globalAlpha = s;
        ctx.strokeStyle = inks.violet;
        ctx.lineWidth = 2.4;
        ctx.stroke();
      }
      if (l.as === 'outline' || l.as === 'lines') {
        ctx.beginPath();
        if (!this.path(ctx, this.ringsOf(k, 'all', l.as === 'outline' ? l.rings : l.packed, l.step), g, l.as === 'outline')) continue;
        const strong = l.as === 'outline' && l.strong;
        ctx.globalAlpha = (strong ? 0.9 : 0.55) * s;
        ctx.strokeStyle = inks.around;
        ctx.lineWidth = strong ? 1.9 : l.as === 'outline' ? 1.1 : 1.6;
        ctx.stroke();
      }
      if (l.as === 'rings') {
        const c = placeOf(l.about);
        const at = onGlass(c, cam, glass);
        for (const r of l.rings) {
          ctx.beginPath();
          ctx.arc(at.x, at.y, (r.km * 1000) / metresPer(c.y, cam.k), 0, 2 * Math.PI);
          ctx.globalAlpha = 0.85 * s;
          ctx.strokeStyle = r.id && r.id === read ? inks.violet : inks.around;
          ctx.lineWidth = r.id && r.id === read ? 2.4 : 1.2;
          ctx.stroke();
        }
      }
      if (l.as === 'bands') for (const t of l.things) if (!t.home) this.band(ctx, k, t.from ?? l.from, t, g, inks, s, t.id === read);
      if (l.as === 'dots' || l.as === 'rounds')
        for (const t of l.things) {
          const p = this.spot(k, t, g);
          const r = sizeOf(l.as, t.share ?? 0);
          if (p.x < -r || p.y < -r || p.x > glass.w + r || p.y > glass.h + r) continue;
          const ink = t.id === read ? inks.violet : l.as === 'dots' ? inks.around : inks.trade;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, 2 * Math.PI);
          ctx.globalAlpha = (l.as === 'dots' ? 0.3 : 0.12) * s;
          ctx.fillStyle = ink;
          ctx.fill();
          ctx.globalAlpha = 0.95 * s;
          ctx.strokeStyle = ink;
          ctx.lineWidth = t.id === read ? 2.4 : 1.3;
          ctx.setLineDash(t.share === null ? [2, 2] : []);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      if (l.as === 'places')
        for (const t of l.things) {
          const p = onGlass(placeOf(t.at), cam, glass);
          ctx.globalAlpha = s;
          ctx.fillStyle = t.id === read ? inks.violet : l.ink ? inks.in : inks.out;
          ctx.strokeStyle = inks.halo;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y - 5.5);
          ctx.lineTo(p.x + 5.5, p.y);
          ctx.lineTo(p.x, p.y + 5.5);
          ctx.lineTo(p.x - 5.5, p.y);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
    }
    ctx.restore();
  }
  /** Where a thing is based on the glass, clear of others on its spot. */
  private spot(k: Kept, t: MapThing, g: Glass): Pt {
    const p = onGlass(placeOf(t.at), g.cam, g.glass);
    const by = k.aside.get(t.id);
    return by ? { x: p.x + by.x, y: p.y + by.y } : p;
  }
  private lane(k: Kept, from: LatLon, t: MapThing, g: Glass): Pt[] {
    let path = k.lanes.get(t.id);
    if (!path) {
      path = laneOf(from, t.at);
      k.lanes.set(t.id, path);
    }
    return seen(path, placeOf(from), g.cam, g.glass);
  }
  /** A stretch as wide as its number, with a point at the end it goes to. */
  private band(ctx: CanvasRenderingContext2D, k: Kept, from: LatLon, t: MapThing, g: Glass, inks: Inks, s: number, read: boolean) {
    const line = this.lane(k, from, t, g);
    const w = sizeOf('bands', t.share ?? 0);
    const head = Math.max(7, w * 0.62);
    // The stretch ends where its point begins.
    let i = line.length - 1;
    const end = line[i];
    while (i > 1 && Math.hypot(line[i].x - end.x, line[i].y - end.y) < head) i--;
    const [nx, ny] = [end.x - line[i].x, end.y - line[i].y];
    const n = Math.hypot(nx, ny) || 1;
    const base = { x: end.x - (nx / n) * head, y: end.y - (ny / n) * head };
    ctx.strokeStyle = ctx.fillStyle = read ? inks.violet : inks.out;
    ctx.globalAlpha = (read ? 0.8 : 0.52) * s;
    ctx.beginPath();
    for (let j = 0; j <= i; j++) (j ? ctx.lineTo(line[j].x, line[j].y) : ctx.moveTo(line[j].x, line[j].y));
    ctx.lineTo(base.x, base.y);
    ctx.lineWidth = w;
    ctx.setLineDash(t.share === null ? [4, 4] : []);
    ctx.stroke();
    ctx.setLineDash([]);
    const half = w / 2 + 4;
    ctx.beginPath();
    ctx.moveTo(end.x, end.y);
    ctx.lineTo(base.x - (ny / n) * half, base.y + (nx / n) * half);
    ctx.lineTo(base.x + (ny / n) * half, base.y - (nx / n) * half);
    ctx.closePath();
    ctx.fill();
  }

  // ── words ──────────────────────────────────────────────────────────
  private wide(text: string, strong: boolean): number {
    const key = `${strong}|${text}`;
    let n = this.widths.get(key);
    if (n === undefined) {
      this.pen.font = `${strong ? 600 : 500} 12px "IBM Plex Sans", sans-serif`;
      this.widths.set(key, (n = this.pen.measureText(text).width));
    }
    return n;
  }
  private wants(k: Kept, g: Glass): Label[] {
    const l = k.layer;
    const label = (id: string | null, name: string, number: string, at: Pt, off: Label['off'], strong = false): Label => ({ id, key: `${l.id}/${id ?? name}`, name, number, at, off, strong, w: this.wide(name, strong) + (number ? this.wide(number, true) + 5 : 0) + 6 });
    const on = (p: Pt, room = 0) => p.x > -room && p.y > -room && p.x < g.glass.w + room && p.y < g.glass.h + room;
    const at = (t: { at: LatLon }) => onGlass(placeOf(t.at), g.cam, g.glass);
    if (l.as === 'rings') {
      const c = placeOf(l.about);
      const p = onGlass(c, g.cam, g.glass);
      return l.rings.flatMap((r) => {
        const px = (r.km * 1000) / metresPer(c.y, g.cam.k);
        // Two rings whose tops are based on each other are named once there is room between them.
        return px > 34 ? [{ ...label(r.id, `${r.km} km`, r.short, { x: p.x, y: p.y - px }, 'on', true), else: { x: p.x, y: p.y + px } }] : [];
      });
    }
    if (l.as === 'bands')
      return l.things
        .filter((t) => t.name)
        .map((t): Label => {
          // Where the stretches start, the words stand clear of them.
          if (t.home) return { ...label(t.id, t.name, t.short, at(t), 18, true), sides: ['below', 'left', 'right', 'above'] };
          const line = this.lane(k, t.from ?? l.from, t, g);
          return label(t.id, t.name, t.short, line[line.length - 1], 6, true);
        })
        .filter((x) => on(x.at));
    if (l.as === 'places') return l.things.map((t) => label(t.id, t.name, t.short, at(t), 8, true)).filter((x) => on(x.at));
    if (l.as === 'dots') {
      const inSight = l.things.map((t) => ({ t, p: this.spot(k, t, g) })).filter(({ p }) => on(p));
      return inSight.length > NAMED ? [] : inSight.sort((a, b) => (b.t.share ?? 0) - (a.t.share ?? 0)).map(({ t, p }) => label(t.id, t.name, t.short, p, sizeOf('dots', t.share ?? 0) + 3));
    }
    if (l.as === 'outline') return l.name && l.at ? [label(null, l.name, '', onGlass(placeOf(l.at), g.cam, g.glass), 'on')].filter((x) => on(x.at)) : [];
    if (l.as === 'areas')
      return l.things.flatMap((t) => {
        const box = this.ringsOf(k, t.id, t.rings, l.step)[0]?.box;
        const p = at(t);
        const [w, h] = box ? [(box.x1 - box.x0) * g.cam.k, (box.y1 - box.y0) * g.cam.k] : [0, 0];
        return w > ROOMY && on(p) ? [{ ...label(t.id, t.name, t.short, p, 'on'), sides: WITHIN.map(([x, y]): Side => (x || y ? `${Math.round(x * w)},${Math.round(y * h)}` : 'on')) }] : [];
      });
    return [];
  }
  /** Puts the words of what is in sight where they meet nothing, and adds the room they take to what is taken. */
  place(g: Glass, taken: Box[], now: number) {
    const order = { rings: 0, places: 1, bands: 2, dots: 3, rounds: 4, outline: 5, lines: 6, areas: 7 };
    const want = [...this.kept.values()].filter((k) => k.lit.to && this.share(k, now) > 0.4).sort((a, b) => order[a.layer.as] - order[b.layer.as]).flatMap((k) => this.wants(k, g));
    this.labels = [];
    const stood = new Map<string, Side>();
    // A dot that is named keeps the words of others off itself, a ring's own sum aside.
    let dotted = false;
    const dots = () => {
      dotted = true;
      for (const k of this.kept.values())
        if (k.layer.as === 'dots' && want.some((l) => l.key.startsWith(`${k.layer.id}/`)))
          for (const t of k.layer.things) {
            const p = this.spot(k, t, g);
            const r = sizeOf('dots', t.share ?? 0);
            taken.push({ x: p.x - r, y: p.y - r, w: 2 * r, h: 2 * r });
          }
    };
    for (const l of want) {
      if (!l.else && !dotted) dots();
      const two = l.off === 'on' && !l.strong && l.name && l.number;
      const [w, h] = two ? [Math.max(this.wide(l.name, false), this.wide(l.number, true)) + 6, 29] : [l.w, 16];
      const box = (side: Side): Box => {
        const d = l.off === 'on' ? 0 : l.off;
        if (side === 'foot') return { x: l.else!.x - w / 2, y: l.else!.y - h / 2, w, h };
        if (side === 'on') return { x: l.at.x - w / 2, y: l.at.y - h / 2, w, h };
        if (side.includes(',')) {
          const [x, y] = side.split(',').map(Number);
          return { x: l.at.x + x - w / 2, y: l.at.y + y - h / 2, w, h };
        }
        if (side === 'above' || side === 'below') return { x: l.at.x - w / 2, y: side === 'above' ? l.at.y - d - h : l.at.y + d, w, h };
        return { x: side === 'right' ? l.at.x + d : l.at.x - d - w, y: l.at.y - h / 2, w, h };
      };
      // Two works of one town are named once.
      if (this.labels.some((x) => x.name === l.name && Math.hypot(x.at.x - l.at.x, x.at.y - l.at.y) < 24)) continue;
      const was = this.stood.get(l.key);
      const sides: Side[] = l.sides ?? (l.else ? ['on', 'foot'] : l.off === 'on' ? ['on'] : ['right', 'left', 'above', 'below']);
      const inside = (b: Box) => b.x > g.free.x && b.x + b.w < g.free.x + g.free.w && b.y > g.free.y && b.y + b.h < g.free.y + g.free.h;
      const side = [...(was && sides.includes(was) ? [was] : []), ...sides.filter((s) => s !== was)].find((s) => inside(box(s)) && !taken.some((t) => meets(t, box(s), was === s ? 0 : 3)));
      if (!side) continue;
      stood.set(l.key, side);
      const b = box(side);
      taken.push(b);
      this.labels.push({ ...l, box: b });
      let el = this.els.get(l.key);
      if (!el) {
        el = document.createElement('span');
        el.className = 'of-shape-word';
        el.append(document.createElement('span'), document.createElement('b'));
        this.words.append(el);
        this.els.set(l.key, el);
      }
      const [name, number] = el.children;
      if (name.textContent !== l.name) name.textContent = l.name;
      if (number.textContent !== l.number) number.textContent = l.number;
      el.toggleAttribute('data-strong', l.strong);
      el.toggleAttribute('data-two', !!two);
      el.toggleAttribute('data-bare', !l.name);
      el.toggleAttribute('data-ring', l.strong && l.off === 'on');
      el.dataset.id = l.id ?? '';
      el.style.transform = `translate(${(b.x + b.w / 2).toFixed(2)}px, ${(b.y + b.h / 2).toFixed(2)}px)`;
    }
    this.stood = stood;
    for (const [key, el] of this.els)
      if (!stood.has(key)) {
        el.remove();
        this.els.delete(key);
      }
  }

  /** Whether a layer has written this name where it stands now. */
  names = (name: string): boolean => this.labels.some((l) => l.name === name);

  // ── a pointer ──────────────────────────────────────────────────────
  /** What is under a place on the glass, the smallest thing first. */
  at(p: Pt, g: Glass, slack = 4): Hit | null {
    const lit = [...this.kept.values()].filter((k) => k.lit.to);
    const says = (id: string): string => {
      for (const { layer: l } of lit) {
        if ('things' in l) for (const t of l.things) if (t.id === id) return t.says;
        if (l.as === 'rings') for (const r of l.rings) if (r.id === id) return r.says;
      }
      return '';
    };
    const word = this.labels.find((l) => l.id && meets(l.box, { x: p.x, y: p.y, w: 0, h: 0 }));
    if (word) return { id: word.id!, says: says(word.id!) };
    let best: { t: { id: string; says: string }; r: number } | null = null;
    for (const k of lit) {
      const l = k.layer;
      if (l.as !== 'dots' && l.as !== 'places' && l.as !== 'rounds') continue;
      for (const t of l.things) {
        const c = this.spot(k, t, g);
        const r = l.as === 'places' ? 6 : sizeOf(l.as, t.share ?? 0);
        const d = Math.hypot(c.x - p.x, c.y - p.y);
        // A circle is pressed on its line, since what lies in it is its own.
        const on = l.as === 'rounds' ? Math.abs(d - r) <= slack + 2 : d <= r + slack;
        if (on && (!best || r < best.r)) best = { t, r };
      }
    }
    if (best) return { id: best.t.id, says: best.t.says };
    for (const k of lit) {
      const l = k.layer;
      if (l.as !== 'bands') continue;
      const near = l.things.filter((t) => !t.home).flatMap((t) => {
        const line = this.lane(k, t.from ?? l.from, t, g);
        const d = Math.min(...line.slice(1).map((b, i) => toLine(p, line[i], b)));
        return d <= sizeOf('bands', t.share ?? 0) / 2 + slack ? [{ t, d }] : [];
      });
      if (near.length) return near.reduce((a, b) => (b.d < a.d ? b : a)).t;
    }
    for (const { layer: l } of lit) {
      if (l.as !== 'rings') continue;
      const c = placeOf(l.about);
      const at = onGlass(c, g.cam, g.glass);
      const r = l.rings.find((x) => x.id && Math.abs(Math.hypot(at.x - p.x, at.y - p.y) - (x.km * 1000) / metresPer(c.y, g.cam.k)) <= slack);
      if (r) return { id: r.id!, says: r.says };
    }
    for (const k of lit) {
      const l = k.layer;
      if (l.as !== 'areas') continue;
      const m = { x: g.cam.x + (p.x - g.glass.w / 2) / g.cam.k, y: g.cam.y + (p.y - g.glass.h / 2) / g.cam.k };
      const t = l.things.find((x) => holds(this.ringsOf(k, x.id, x.rings, l.step), m));
      if (t) return { id: t.id, says: t.says };
    }
    return null;
  }
}

function toLine(p: Pt, a: Pt, b: Pt): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
function holds(rings: Ring[], p: Pt): boolean {
  let on = false;
  for (const { xy, box } of rings) {
    const x = p.x - Math.round(p.x - (box.x0 + box.x1) / 2);
    if (x < box.x0 || x > box.x1 || p.y < box.y0 || p.y > box.y1) continue;
    for (let i = 0, j = xy.length - 2; i < xy.length; j = i, i += 2) if (xy[i + 1] > p.y !== xy[j + 1] > p.y && x < ((xy[j] - xy[i]) * (p.y - xy[i + 1])) / (xy[j + 1] - xy[i + 1]) + xy[i]) on = !on;
  }
  return on;
}
