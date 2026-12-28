// The map as it is: one camera, whoever moves it. A hand moves it at once and exactly; a flight, a key and a button move it
// along one path that any hand may stop at the frame on the glass. Nothing else moves it. React draws the words and the
// points; this places them, and paints the ground, once a frame.
import type { AtlasMapProps, LatLon, MapCam, MapPoint, MapReach, MapTrade, Room } from '../contract';
import { HELD, world, type Held } from '../base';
import { reliefOf, shape, type Shape } from '../base/shape';
import { begins, inHand, opened, Pressure, type Turn } from '@/lib/gesture';
import { traced } from '@/lib/gestureTrace';
import { coasted, MOTION, soft, Speed, spring, STANDS, still } from '@/lib/motion';
import { coarsen, draw, INKS, Plate, read, TAKES, wanted, type Ground, type Inks, type Sheet, type Word } from './ground';
import { Cloths, strength } from './cloth';
import { drawReach, laneOf, pathOf, seen } from './reach';
import { Shapes, type Glass, type Hit } from './shapes';
import { apart, meets, placeTags, placeWords, sideBox, stepAside, wordBox, type Box, type GroundWord, type Side } from './place';
import { boxHolds, closest, flight, framed, freeOf, held, leastMove, metresPer, middleOf, onGlass, panBy, placeOf, putAt, scaleBar, scaleFor, showing, stepOf, toEarth, toMap, underGlass, widest, within, zoomTo, type Flight, type Pt, type Size } from './project';

/** What React shows alongside the drawing; it changes seldom. */
export interface Said {
  /** What the ground under the glass was drawn from. */
  cover: string;
  credit: string;
  /** Said at an end of the map, for a moment. */
  end: string | null;
  /** The next view, while the map is as close as it goes to its point. */
  closer: { id: string; label: string } | null;
  /** The third line of a point's words. */
  near: Record<string, string>;
  /** The site whose card is open. */
  card: string | null;
  /** How far that card has unfolded: 0 from the height of a region, 1 and 2 closer. */
  unfolds: 0 | 1 | 2;
  /** The crop whose land lies on the map, or `all` for all of them together. */
  grows: string | null;
  /** A country's trade is drawn. */
  trades: boolean;
  /** Which of the page's own layers are in sight. */
  layers: string[];
}
export const SILENT: Said = { cover: '', credit: 'Made with Natural Earth', end: null, closer: null, near: {}, card: null, unfolds: 0, grows: null, trades: false, layers: [] };

interface Parts {
  root: HTMLElement;
  /** Where the sheets of ground lie, under the canvas of lines. */
  plates: HTMLElement;
  canvas: HTMLCanvasElement;
  words: HTMLElement;
  bar: HTMLElement;
  barWords: HTMLElement;
  push: () => HTMLElement | null;
  mark: (id: string) => HTMLElement | null;
  far: (id: string) => HTMLElement | null;
}
type Props = Pick<AtlasMapProps, 'points' | 'regions' | 'reach' | 'grows' | 'trade' | 'layers' | 'read' | 'selected' | 'other' | 'room' | 'next' | 'door' | 'onRest' | 'onFrame' | 'onMoved' | 'onEnter' | 'onCard'>;

/** How near its edge a point may stand and still be in the free map, in px. */
const EDGE = 44;
const RESTS = 160;
/** How far past an end a zoom may show, as a natural logarithm, and how long a hand rests before it has let go, in ms. */
const PAST = 0.5;
const LIFTS = 140;
const FONT: Record<string, string> = { country: '600 12px', state: '500 12px', capital: '600 12px', town: '500 12px', river: 'italic 500 12px', road: '500 12px', around: '600 12px' };

/** A road that goes by a number. */
const signed = (w: Word) => w.kind === 'road' && w.turn === undefined && /^\D{0,3}\d/.test(w.name);

export class MapView {
  cam: MapCam = { x: 0.5, y: 0.45, k: 1024 };
  glass: Size = { w: 0, h: 0 };
  private props: Props;
  private room: Room;
  private ctx: CanvasRenderingContext2D;
  private dpr = 1;
  private inks = {} as Inks;
  private sheets: Sheet[] = [];
  private words: Word[] = [];
  private asked = new Set<Held>();
  /** Every point is shown, and no hand has moved the map since. */
  private all = true;
  private move: { path: Flight; from: number; frame?: string; km?: number; anchor?: { ground: Pt; at: Pt; k0: number; k1: number }; by: string } | null = null;
  /** The point framed last, and the camera that move ended at. */
  private framed: { id: string; cam: MapCam; at: number; still?: boolean; km?: number } | null = null;
  /** A drag let go: it goes on by itself and slows. */
  private coast: { from: number; x: number; y: number; gone: Pt } | null = null;
  private speed = new Speed();
  /** What of a hand went past an end, and where: shown a little, and given back when the hand lets go. */
  private past: { ln: number; y: number; at: Pt; back: number | null } | null = null;
  private lifts: ReturnType<typeof setTimeout> | undefined;
  private raf = 0;
  private soon = false;
  private rest: ReturnType<typeof setTimeout> | undefined;
  private rested: MapCam | null = null;
  private fingers = 0;
  private moved = false;
  private gone = false;
  private pressure = new Pressure();
  /** A hand that comes in from outside goes through a site's interface at once. One that came back out pushes again. */
  private armed = true;
  private endTimer: ReturnType<typeof setTimeout> | undefined;
  private said: Said = SILENT;
  private tagSizes = new Map<string, { w: number; h: number }>();
  private sides = new Map<string, Side | null>();
  private shown = new Map<string, { word: Word; el: HTMLElement; g: GroundWord }>();
  private laidAt: { cam: MapCam; tags: string; words: number } | null = null;
  private widths = new Map<string, number>();
  /** How far each point's arcs have opened, 0 to 1, and where they are going. */
  private lit = new Map<string, { from: number; to: number; at: number }>();
  private paths = new Map<string, { of: MapReach; path: Pt[] }>();
  private farWide = new Map<string, number>();
  private pen = document.createElement('canvas').getContext('2d')!;

  constructor(
    private parts: Parts,
    props: Props,
    opens: MapCam | null | undefined,
    private tell: (s: Said) => void,
  ) {
    this.props = props;
    this.room = props.room;
    this.ctx = parts.canvas.getContext('2d')!;
    this.plate = new Plate(parts.plates);
    this.shapes = new Shapes(parts.words);
    this.shapes.update(props.layers ?? []);
    this.readInks();
    this.size();
    if (opens) {
      this.cam = held(opens, this.glass);
      this.all = false;
    } else this.cam = this.whole();
    this.rested = this.cam;
    world()
      .then((m) => this.add('world', m.default as Ground))
      .catch(() => this.say({ cover: 'The drawing of the land did not load. The points stand where they belong.' }));
    shape()
      .then((m) => {
        const { relief, ports } = m.default as Shape;
        this.cloths.relief(relief, reliefOf);
        this.ports = ports;
        this.harbour();
      })
      .catch(() => undefined);
    this.ask();
    this.paint();
  }
  /** The ports join the ground's own names from the height at which goods come and go. */
  private ports: Shape['ports'] = [];
  private harbour() {
    const of = this.sheets.find((s) => s.kind === 'world');
    if (!of || this.gone || !this.ports.length) return;
    this.words = [...this.words, ...this.ports.map(([name, lon, lat], i): Word => ({ id: `port:${i}`, kind: 'port', name: `Port of ${name}`, at: toMap(lon, lat), from: PORTS, to: 30, of }))].sort((a, b) => a.from - b.from);
    this.ports = [];
    this.laidAt = null;
    this.draw();
  }
  private plate!: Plate;
  private shapes!: Shapes;
  private get seenBy(): Glass {
    return { cam: this.cam, glass: this.glass, free: this.free, across: this.across() };
  }
  /** What a page laid under a place on the glass. */
  shapeAt(at: Pt, slack?: number): Hit | null {
    return this.shapes.at(at, this.seenBy, slack);
  }
  private cloths = new Cloths(() => this.draw());
  stop() {
    this.gone = true;
    cancelAnimationFrame(this.raf);
    clearTimeout(this.rest);
    clearTimeout(this.endTimer);
    clearTimeout(this.lifts);
  }

  // ── what it is given ───────────────────────────────────────────────
  update(props: Props) {
    const was = this.props;
    this.props = props;
    const r = props.room;
    const other = r.top !== this.room.top || r.right !== this.room.right || r.bottom !== this.room.bottom || r.left !== this.room.left;
    if (other) {
      this.room = { ...r };
      this.reroom();
    }
    if (was.next?.id !== props.next?.id) this.release();
    if (was.layers !== props.layers) this.shapes.update(props.layers ?? []);
    this.laidAt = null;
    this.draw();
  }
  /** The free map has another shape: a view of every point stays one, and a selected point that lost its place comes back by
   *  the least move. Nothing else goes anywhere. */
  private reroom() {
    // A panel that opens for the point being framed is part of the same request.
    if (this.move?.frame) return this.frame(this.move.frame, Math.max(120, this.move.path.ms - (performance.now() - this.move.from)), this.move.km);
    if (!this.move && this.framed?.id === this.props.selected && this.framed?.cam === this.cam && performance.now() - this.framed.at < 500) return this.frame(this.framed.id, this.framed.still ? 0 : 160, this.framed.km);
    // A flight to the whole map goes on to the whole of the map as it is free now.
    if (this.all) {
      if (this.move?.by === 'show all') return this.fly(this.whole(), 'show all');
      this.stand(this.whole(), 'room');
      return;
    }
    const p = this.point(this.props.selected);
    if (p) this.reveal(p);
  }
  size() {
    const r = this.parts.root.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const [w, h] = [Math.max(1, this.parts.root.clientWidth || r.width), Math.max(1, this.parts.root.clientHeight || r.height)];
    if (w === this.glass.w && h === this.glass.h && dpr === this.dpr) return;
    const first = !this.glass.w;
    this.glass = { w, h };
    this.dpr = dpr;
    this.parts.canvas.width = Math.round(w * dpr);
    this.parts.canvas.height = Math.round(h * dpr);
    if (first) return;
    this.laidAt = null;
    this.stand(held(this.cam, this.glass), 'window');
    this.reroom();
    this.paint();
  }
  readInks() {
    const css = getComputedStyle(this.parts.root);
    for (const name of INKS) this.inks[name] = css.getPropertyValue(`--map-${name}`).trim() || '#888';
    for (const name of ['around', 'violet', 'in', 'out', 'trade'] as const) this.lines[name] = css.getPropertyValue(`--map-${name}`).trim() || '#666';
    const said = (name: string) => css.getPropertyValue(`--map-${name}`).trim();
    const grown = said('grown') || '#6f9a45';
    const steps = [1, 2, 3, 4].map((i) => Number(css.getPropertyValue(`--grown-${i}`)));
    this.cloths.dye({ grown, steps, shade: Number(said('shade')), light: Number(said('light')) });
    this.dyes = { grown, drawn: said('drawn') || '#a5552a', steps, halo: said('halo') || '#fff' };
  }
  private dyes = { grown: '#6f9a45', drawn: '#a5552a', steps: [0.16, 0.3, 0.46, 0.64], halo: '#fff' };
  private lines = { around: '#666', violet: '#6848c4', in: '#3a6b3e', out: '#8a4a16', trade: '#2a6378' };
  /** The room the words at the foot of the map take. */
  private foot = { w: 330, h: 58 };
  footed(w: number, h: number) {
    if (h === this.foot.h && w === this.foot.w) return;
    this.foot = { w, h };
    this.laidAt = null;
    this.draw();
  }
  measure(id: string, w: number, h: number) {
    const was = this.tagSizes.get(id);
    if (was && Math.abs(was.w - w) < 0.5 && Math.abs(was.h - h) < 0.5) return;
    this.tagSizes.set(id, { w, h });
    this.laidAt = null;
    this.draw();
  }
  private add(kind: Sheet['kind'], g: Ground, name?: string) {
    if (this.gone) return;
    const { sheet, words } = read(kind, g, name);
    if (kind === 'world') return this.settle(sheet, words);
    this.put(sheet, words);
  }
  /** The world is made ready a few ms at a time, and shown whole. */
  private settle(sheet: Sheet, words: Word[]) {
    if (this.gone) return;
    if (coarsen(sheet, performance.now() + 8)) this.put(sheet, words);
    else setTimeout(() => this.settle(sheet, words));
  }
  private put(sheet: Sheet, words: Word[]) {
    this.sheets = [...this.sheets, sheet].sort((a, b) => ORDER[a.kind] - ORDER[b.kind]);
    this.words = [...this.words, ...words].sort((a, b) => a.from - b.from);
    this.laidAt = null;
    this.parts.root.dataset.ground = 'in';
    this.harbour();
    this.draw();
  }
  private ask(at = this.cam) {
    for (const b of wanted(HELD, at, this.glass)) {
      if (this.asked.has(b)) continue;
      this.asked.add(b);
      b.load()
        .then((m) => this.add(b.kind, m.default as Ground, b.name))
        .catch(() => this.asked.delete(b));
    }
  }
  private point = (id: string | null | undefined): MapPoint | undefined => (id ? this.props.points.find((p) => p.id === id) : undefined);

  // ── where it may stand ─────────────────────────────────────────────
  get free() {
    return freeOf(this.glass, this.room);
  }
  private whole = () => showing(this.props.points.map(placeOf), this.glass, this.room);
  private closestAt = (ground: Pt) => closest(ground, this.free.w, HELD, this.props.points, this.props.regions);
  private isFree = (p: MapPoint, edge = 0) => !leastMove(onGlass(placeOf(p), this.cam, this.glass), this.free, edge);

  private stand(cam: MapCam, by: string, anchor?: { at: Pt; ground: Pt; turn?: Turn }) {
    const was = this.cam;
    this.cam = held(cam, this.glass);
    if (anchor) {
      const now = { x: this.glass.w / 2 + near(anchor.ground.x - this.cam.x) * this.cam.k, y: this.glass.h / 2 + (anchor.ground.y - this.cam.y) * this.cam.k };
      traced({ at: performance.now(), by: 'map.move', how: by, before: was, after: this.cam, anchor: anchor.at, error: Math.hypot(now.x - anchor.at.x, now.y - anchor.at.y), turn: anchor.turn?.id });
    } else traced({ at: performance.now(), by: 'map.move', how: by, before: was, after: this.cam });
    if (was.x === this.cam.x && was.y === this.cam.y && was.k === this.cam.k) return;
    this.ask();
    clearTimeout(this.rest);
    this.rest = setTimeout(this.comesToRest, RESTS);
  }
  private comesToRest = () => {
    if (this.move || this.coast || this.fingers) {
      this.rest = setTimeout(this.comesToRest, RESTS);
      return;
    }
    const [a, b] = [this.rested, this.cam];
    if (a && a.x === b.x && a.y === b.y && a.k === b.k) return;
    this.rested = b;
    this.laidAt = null;
    this.draw();
    this.props.onRest?.(b);
  };

  // ── a hand ─────────────────────────────────────────────────────────
  /** A hand takes the map from the frame on the glass. */
  begin() {
    if (this.move) traced({ at: performance.now(), by: 'map.stop', how: this.move.by, cam: this.cam });
    this.move = null;
    this.coast = null;
  }
  /** Where a pointer depends on the map, which is what a push would go into. */
  pointer: Pt | null = null;
  points(at: Pt | null) {
    this.pointer = at;
    if (this.props.door && this.across() <= this.props.door.card.closes) this.draw();
  }
  hold(fingers: number) {
    const was = this.fingers;
    this.fingers = fingers;
    if (fingers > 1) this.speed.clear();
    if (fingers || !was) return;
    this.lift();
    const v = this.speed.read(performance.now());
    this.speed.clear();
    if (still() || Math.hypot(v.x, v.y) < 0.12) return;
    this.coast = { from: performance.now(), ...v, gone: { x: 0, y: 0 } };
    this.draw();
  }
  /** The hand has let go: what it held past an end comes back, and an interface it stood in opens or closes. */
  private lift() {
    clearTimeout(this.lifts);
    if (this.past && this.past.back === null) {
      this.past.back = performance.now();
      this.draw();
    }
    if (this.fingers) return;
    this.props.door?.onLift();
  }
  /** A push past an end shows a little of itself, less the further it goes. */
  private over(ln: number, y: number, at: Pt) {
    if (still()) return;
    const now = this.seenPast();
    this.past = { ln: (now?.ln ?? 0) + ln, y: (now?.y ?? 0) + y, at, back: null };
    clearTimeout(this.lifts);
    if (!this.fingers) this.lifts = setTimeout(() => this.lift(), LIFTS);
  }
  /** What stands past an end in this frame, on its way back or under the hand. */
  private seenPast(): { ln: number; y: number; at: Pt } | null {
    const p = this.past;
    if (!p || p.back === null) return p;
    const left = spring(MOTION.give, 1, 0, 0, (performance.now() - p.back) / 1000);
    if (Math.abs(left.x) < 0.002 && Math.abs(left.v) < 0.05) return (this.past = null);
    return { ln: p.ln * left.x, y: p.y * left.x, at: p.at };
  }
  private byHand() {
    this.all = false;
    if (this.moved) return;
    this.moved = true;
    this.props.onMoved?.();
  }
  zoomAt(at: Pt, by: number, turn: Turn) {
    this.begin();
    const before = this.across();
    const ground = underGlass(at, this.cam, this.glass);
    const k = this.scaleTo(ground, by);
    const short = Math.log(by) - Math.log(k / this.cam.k);
    if (k !== this.cam.k) {
      this.byHand();
      this.stand(zoomTo(this.cam, this.glass, at, k), 'zoom', { at, ground, turn });
    }
    if (by < 1) this.release();
    if (!this.towards(at, Math.log(by), turn, before) && Math.abs(short) > 1e-9) this.atEnd(short, turn, at);
    this.now();
  }
  pan(dx: number, dy: number) {
    this.begin();
    if (!dx && !dy) return;
    this.byHand();
    this.drag(dx, dy, 'pan');
    this.now();
  }
  /** The ground goes where the hand goes, and a little of what the top and the bottom of the world will not give shows. */
  private drag(dx: number, dy: number, by: string) {
    const was = this.cam;
    this.stand(panBy(was, dx, dy), by);
    const short = dy - (was.y - this.cam.y) * this.cam.k;
    if (Math.abs(short) > 0.5) this.over(0, short, { x: this.glass.w / 2, y: this.glass.h / 2 });
  }
  /** Two fingers: the ground between them goes where they go. */
  pinch(from: Pt, to: Pt, by: number) {
    this.begin();
    if (by === 1) {
      this.byHand();
      this.speed.add(performance.now(), to.x - from.x, to.y - from.y);
      this.drag(to.x - from.x, to.y - from.y, 'drag');
      return this.draw();
    }
    const before = this.across();
    const ground = underGlass(from, this.cam, this.glass);
    const moved = panBy(this.cam, to.x - from.x, to.y - from.y);
    const k = this.scaleTo(ground, by);
    this.byHand();
    this.stand(k === this.cam.k ? moved : zoomTo(moved, this.glass, to, k), 'pinch', { at: to, ground });
    const short = Math.log(by) - Math.log(k / moved.k);
    if (by < 1) this.release();
    const turn: Turn = { id: inHand(), way: 'zoom', ln: Math.log(by), dx: 0, dy: 0, coasting: false, at: performance.now() };
    if (!this.towards(to, turn.ln, turn, before) && Math.abs(short) > 1e-9) this.atEnd(short, { ...turn, ln: short }, to);
    this.draw();
  }
  /** The scale a zoom may go to round a place. A view already closer than the place bears holds still. */
  private scaleTo(ground: Pt, by: number, from = this.cam.k): number {
    return by >= 1 ? Math.min(from * by, Math.max(from, this.closestAt(ground))) : Math.max(from * by, widest(this.glass));
  }

  // ── a site's own interface ──────────────────────────────────────────────
  /** The ground across the free map, in km. */
  across = (cam = this.cam) => (metresPer(underGlass(middleOf(this.free), cam, this.glass).y, cam.k) * this.free.w) / 1000;
  /** The site a hand at a place on the glass means: the nearest within a third of the free map. */
  private siteBy(at: Pt, cam = this.cam): MapPoint | null {
    let best: { p: MapPoint; d: number } | null = null;
    for (const p of this.props.points) {
      if (p.kind !== 'site' || p.dim) continue;
      const g = onGlass(placeOf(p), cam, this.glass);
      const d = Math.hypot(g.x - at.x, g.y - at.y);
      if (d <= Math.max(this.free.w, this.free.h) / 3 && (!best || d < best.d)) best = { p, d };
    }
    return best?.p ?? null;
  }
  /** A zoom near a site takes the hand into its interface, or back out of it. Coming in from outside, the interface
   * opens over the
   *  band of ground that lies before it, with the map still moving under the hand; from inside the band it takes its own
   *  push. True where the hand is in an interface. */
  private towards(at: Pt, ln: number, turn: Turn, before: number): boolean {
    const door = this.props.door;
    if (!door) return false;
    const now = this.across();
    const { opens, closes } = door.board;
    const share = (km: number) => Math.max(0, Math.log(closes / km) / Math.log(closes / opens));
    const on = door.going();
    if (now > closes) this.armed = true;
    else if (!on && share(before) > 0.02) this.armed = false;
    const id = on ?? (ln > 0 && now <= closes ? (this.siteBy(at)?.id ?? null) : null);
    if (!id) return false;
    door.onPush(id, this.armed ? share(now) - share(before) : ln / door.travel(), turn, this.armed);
    return true;
  }
  private goIn(id: string) {
    opened();
    this.armed = false;
    this.move = null;
    this.pressure.clear();
    this.fill();
    this.props.door?.onOpen(id);
  }

  // ── an end of the map ──────────────────────────────────────────────
  /** The point the next view opens from, while the map is as close to it as it goes. */
  private entrance(): { id: string; label: string } | null {
    const n = this.props.next;
    const p = this.point(n?.id);
    return n && p && this.isFree(p) && this.cam.k >= this.closestAt(placeOf(p)) * 0.985 ? n : null;
  }
  private atEnd(short: number, turn: Turn, at: Pt) {
    const n = short > 0 ? this.entrance() : null;
    if (n) {
      if (this.pressure.add(n.id, short, turn)) this.enter(n.id);
      else this.fill();
      return;
    }
    this.end(short > 0 ? 'No finer detail in this map' : 'This is the whole map');
    if (!turn.coasting) this.over(short, 0, at);
  }
  private end(words: string) {
    clearTimeout(this.endTimer);
    this.endTimer = setTimeout(() => this.say({ end: null }), 2400);
    this.say({ end: words });
  }
  private fill() {
    this.parts.push()?.style.setProperty('--push', String(this.pressure.near));
  }
  private release() {
    if (!this.pressure.near) return;
    this.pressure.clear();
    this.fill();
  }
  enter(id: string) {
    if (this.props.door) return this.goIn(id);
    opened();
    this.pressure.clear();
    this.fill();
    this.props.onEnter?.(id);
  }

  // ── its own move, asked for ───────────────────────────────────
  private fly(to: MapCam, by: string, frame?: string, most = Infinity, km?: number) {
    if (!most || still()) {
      this.move = null;
      this.stand(to, by);
      if (frame) this.framed = { id: frame, cam: this.cam, at: performance.now(), still: true, km };
      if (this.props.door && this.across() <= this.props.door.board.closes) this.armed = false;
      return this.paint();
    }
    const path = flight(this.cam, to, this.glass);
    this.move = { path: { ...path, ms: Math.min(path.ms, most) }, from: performance.now(), by, frame, km };
    this.draw();
  }
  go(cam: MapCam, glide = true) {
    this.all = false;
    this.framed = null;
    this.release();
    if (glide) return this.fly(held(cam, this.glass), 'go');
    this.move = null;
    this.stand(cam, 'go');
    this.paint();
  }
  showAll() {
    this.framed = null;
    this.release();
    this.fly(this.whole(), 'show all');
    this.all = true;
  }
  /** Places together, in the free map, the shorter way round the world. */
  around(places: LatLon[], glide = true) {
    this.all = false;
    this.framed = null;
    this.release();
    const to = showing(places.map(placeOf), this.glass, this.room, 160_000, 1);
    this.ask(to);
    this.fly(to, 'around', undefined, glide ? undefined : 0);
  }
  /** A point at a width of ground, in km: over some ms in the middle of the free map, or at once where it stands on the glass. */
  near(id: string, km: number, ms: number) {
    const p = this.point(id);
    if (!p) return;
    this.all = false;
    this.framed = null;
    this.release();
    const g = placeOf(p);
    const k = scaleFor(g.y, km * 1000, this.free.w);
    const to = held(putAt(g, !ms && this.isFree(p) ? onGlass(g, this.cam, this.glass) : middleOf(this.free), k, this.glass), this.glass);
    this.ask(to);
    this.fly(to, 'near', undefined, ms);
  }
  /** A point in the middle of the free map, at the scale its precision allows or at a width of ground in km. */
  frame(id: string, most?: number, km?: number) {
    const p = this.point(id);
    if (!p) return;
    this.all = false;
    this.release();
    const g = placeOf(p);
    const to = km ? held(putAt(g, middleOf(this.free), scaleFor(g.y, km * 1000, this.free.w), this.glass), this.glass) : framed(p, this.glass, this.room, HELD, this.props.points);
    this.ask(to);
    this.fly(to, 'frame', id, most, km);
  }
  holds(id: string): boolean {
    const p = this.point(id);
    return !!p && this.isFree(p);
  }
  /** Bring a point into the free map by the least move, where it is outside. */
  reveal(p: MapPoint) {
    const by = leastMove(onGlass(placeOf(p), this.cam, this.glass), this.free, EDGE);
    if (by) this.fly(held(panBy(this.cam, by.x, by.y), this.glass), 'reveal');
  }
  focusPoint(id: string) {
    const p = this.point(id);
    if (!p) return;
    const { free, cam, glass } = this;
    const by = leastMove(onGlass(placeOf(p), cam, glass), free, EDGE);
    // From far off it comes to the middle, where what is round it can be seen.
    if (by && Math.hypot(by.x, by.y) > free.w / 2) this.fly(held(putAt(placeOf(p), middleOf(free), cam.k, glass), glass), 'focus');
    else if (by) this.reveal(p);
  }
  /** One step of magnification round the point in hand while it is in sight, else round the middle of the free map. */
  step(by: number, at?: Pt) {
    const p = this.point(this.props.selected);
    const was = this.move?.anchor;
    const round = at ?? (p && this.isFree(p) ? onGlass(placeOf(p), this.cam, this.glass) : middleOf(this.free));
    const ground = underGlass(round, this.cam, this.glass);
    // A key held down goes on from where the last press was going.
    const from = was ? was.k1 : this.cam.k;
    const k = this.scaleTo(ground, by, from);
    begins();
    if (by < 1) this.release();
    this.byHand();
    const door = this.props.door;
    const p1 = by > 1 && door ? this.siteBy(round, zoomTo(this.cam, this.glass, round, k)) : null;
    if (door && p1) {
      const [wide, then] = [this.across(), (this.across() * this.cam.k) / k];
      if (wide > door.board.closes) this.armed = true;
      if (wide <= door.board.opens || (then <= door.board.opens && this.armed)) return this.goIn(p1.id);
    }
    if (Math.abs(Math.log(k / from)) < 1e-9) {
      if (by < 1 || !this.entrance()) this.end(by < 1 ? 'This is the whole map' : 'No finer detail in this map');
      return this.draw();
    }
    if (still()) {
      this.move = null;
      this.stand(zoomTo(this.cam, this.glass, round, k), 'step', { at: round, ground });
      return this.paint();
    }
    this.move = { path: { ms: 180, at: () => this.cam }, from: performance.now(), by: 'step', anchor: { ground, at: round, k0: this.cam.k, k1: k } };
    this.draw();
  }
  nudge(dx: number, dy: number) {
    begins();
    this.pan(dx, dy);
  }

  // ── frames ─────────────────────────────────────────────────────────
  /** Paint in this frame if one is being made, else in the next. */
  draw() {
    if (!this.raf && !this.gone) this.raf = requestAnimationFrame(this.paint);
  }
  /** A hand's own frame: painted as soon as all its parts are in. */
  private now() {
    if (this.soon) return;
    this.soon = true;
    queueMicrotask(() => {
      this.soon = false;
      this.paint();
    });
  }
  paint = () => {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (this.gone) return;
    const t0 = performance.now();
    const m = this.move;
    if (m) {
      const t = Math.min(1, (t0 - m.from) / m.path.ms);
      if (t >= 1) this.move = null;
      if (m.anchor) {
        const { ground, at, k0, k1 } = m.anchor;
        const k = t >= 1 ? k1 : k0 * Math.pow(k1 / k0, t * (2 - t));
        this.stand({ x: ground.x - (at.x - this.glass.w / 2) / k, y: ground.y - (at.y - this.glass.h / 2) / k, k }, m.by, { at, ground });
      } else this.stand(m.path.at(Math.max(0, t)), m.by);
      // A flight that ends alongside a site leaves its interface for a push: nothing opens that nobody asked for.
      if (t >= 1 && this.props.door && this.across() <= this.props.door.board.closes) this.armed = false;
      if (t >= 1 && m.frame) this.framed = { id: m.frame, cam: this.cam, at: t0, km: m.km };
    }
    if (this.coast) this.glide(this.coast, t0);
    const past = this.seenPast();
    const stands = this.cam;
    // Past an end the glass shows a little more than the camera may hold, and the camera keeps its place.
    if (past) this.cam = this.beyond(past);
    this.cloths.land = this.props.grows ?? null;
    const hand = this.point(this.props.selected) ?? this.point(this.said.card);
    // Under an open panel on a phone the map keeps a strip. Its key and its credit have no room there, so the land waits too.
    const tight = this.free.h < 220;
    this.parts.root.toggleAttribute('data-tight', tight);
    const crop = tight ? null : this.cloths.cropAt(hand ? { ...placeOf(hand), family: hand.family } : null, this.cam);
    this.plate.dressed = `${crop}.${this.cloths.edition}`;
    this.plate.instant = still();
    this.plate.cloth = (pen, sheet, cam, size, thing) => this.cloths.lay(pen, sheet.name, cam, size, crop, thing);
    const owed = draw(this.ctx, this.sheets, this.cam, this.glass, this.dpr, this.inks, this.plate);
    // The key's own steps are as strong as those on the ground.
    const grown = strength(stepOf(this.cam.k)).toFixed(2);
    if (this.parts.root.style.getPropertyValue('--grown') !== grown) this.parts.root.style.setProperty('--grown', grown);
    this.crop = crop && Number(grown) > 0.05 ? crop : null;
    const [ctx, view, inks] = [this.ctx, this.seenBy, { ...this.lines, ...this.dyes }];
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const turning = this.shapes.under(ctx, view, inks, t0);
    this.trades();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.shapes.over(ctx, view, inks, t0, this.props.read ?? null);
    this.rounds();
    const opening = this.reaches(t0);
    this.place();
    this.cam = stands;
    const { x, y, k } = this.cam;
    this.parts.root.dataset.cam = `${x},${y},${k}`;
    const f = this.free;
    this.parts.root.dataset.free = `${f.x},${f.y},${f.w},${f.h}`;
    this.props.onFrame?.();
    traced({ at: t0, by: 'map.frame', ms: performance.now() - t0, k, moving: !!m });
    if (this.move || this.coast || past || owed || opening || turning) this.draw();
  };
  private glide(c: NonNullable<MapView['coast']>, now: number) {
    const ms = Math.max(0, now - c.from);
    const [x, y] = [coasted(c.x, ms), coasted(c.y, ms)];
    const was = this.cam;
    this.stand(panBy(was, x.gone - c.gone.x, y.gone - c.gone.y), 'coast');
    c.gone = { x: x.gone, y: y.gone };
    if (Math.hypot(x.v, y.v) < STANDS || (was.x === this.cam.x && was.y === this.cam.y && ms > 50)) this.coast = null;
  }
  private beyond(past: { ln: number; y: number; at: Pt }): MapCam {
    const c = past.ln ? zoomTo(this.cam, this.glass, past.at, this.cam.k * Math.exp(soft(past.ln, PAST))) : this.cam;
    return past.y ? { ...c, y: c.y - soft(past.y, this.glass.h) / c.k } : c;
  }

  /** The circles a point may be in, and those a person keeps round a study, to their own size. */
  private rounds() {
    const { ctx, dpr } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    const ring = (at: Pt, metres: number, y: number, ink: string, dash: number[], wash: number) => {
      const r = metres / metresPer(y, this.cam.k);
      if (at.x + r < 0 || at.y + r < 0 || at.x - r > this.glass.w || at.y - r > this.glass.h) return;
      ctx.beginPath();
      ctx.arc(at.x, at.y, r, 0, 2 * Math.PI);
      ctx.globalAlpha = wash;
      ctx.fillStyle = ink;
      ctx.fill();
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.4;
      ctx.setLineDash(dash);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    };
    this.props.regions?.forEach((r) => {
      const p = placeOf(r);
      if (r.metres / 2 / metresPer(p.y, this.cam.k) > 6) ring(onGlass(p, this.cam, this.glass), r.metres / 2, p.y, this.lines.around, [], 0.05);
    });
    for (const q of this.props.points) {
      const p = placeOf(q);
      if (q.uncertaintyKm === null || q.dim || (q.uncertaintyKm * 1000) / metresPer(p.y, this.cam.k) <= MARK) continue;
      ring(onGlass(p, this.cam, this.glass), q.uncertaintyKm * 1000, p.y, q.id === this.props.selected || q.id === this.props.other ? this.lines.violet : this.lines.around, [6, 4], 0.07);
    }
  }

  private crop: string | null = null;
  private lanes: { of: MapTrade; paths: Pt[][] } | null = null;
  /** How strong a country's trade stands: from the height of the world only. */
  private get trading() {
    return this.props.trade ? Math.max(0, Math.min(1, 5.4 - stepOf(this.cam.k))) : 0;
  }
  /** One country's trade, in its own dotted line that no plant's arc has: three widths, by one source's volumes. */
  private trades() {
    const of = this.props.trade;
    const share = this.trading;
    if (!of || !share) return;
    if (this.lanes?.of !== of) this.lanes = { of, paths: of.to.map((t) => laneOf(of.from, t.at)) };
    const { ctx } = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.strokeStyle = ctx.fillStyle = this.lines.trade;
    ctx.lineCap = 'round';
    this.lanes.paths.forEach((path, i) => {
      const wide = of.to[i].wide;
      const line = seen(path, placeOf(of.from), this.cam, this.glass);
      ctx.globalAlpha = 0.8 * share;
      ctx.lineWidth = wide;
      ctx.setLineDash([0.01, wide * 2.3]);
      ctx.beginPath();
      line.forEach((p, j) => (j ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.stroke();
      const end = line[line.length - 1];
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(end.x, end.y, wide / 2 + 1.6, 0, 2 * Math.PI);
      ctx.fill();
    });
    ctx.lineCap = 'butt';
    ctx.globalAlpha = 1;
  }

  /** The arcs of every plant, faint, and those of the one in hand, which open from where they start. True while they move. */
  private reaches(now: number): boolean {
    const { reach = [], selected, other, points } = this.props;
    let moves = false;
    const hand = new Set([selected, other, this.said.card].filter(Boolean));
    for (const p of points) {
      const to = hand.has(p.id) ? 1 : 0;
      const was = this.lit.get(p.id) ?? { from: 0, to: 0, at: 0 };
      if (was.to !== to) this.lit.set(p.id, { from: this.open(p.id, now), to, at: now });
    }
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    for (const r of reach) {
      const p = this.point(r.point);
      if (!p || p.dim) continue;
      const share = this.open(r.point, now);
      // A plant that was never in hand has nothing on its way.
      if (share !== (this.lit.get(r.point)?.to ?? 0)) moves = true;
      let held = this.paths.get(r.id);
      if (held?.of !== r) this.paths.set(r.id, (held = { of: r, path: pathOf(r.path) }));
      drawReach(this.ctx, seen(held.path, placeOf(p), this.cam, this.glass), this.lines[r.way], { share, band: r.band, past: r.past });
    }
    return moves;
  }
  private open(id: string, now: number): number {
    const l = this.lit.get(id);
    if (!l) return 0;
    if (still()) return l.to;
    const x = spring(MOTION.drift, l.from, 0, l.to, (now - l.at) / 1000).x;
    return Math.abs(x - l.to) < 0.004 ? l.to : Math.max(0, Math.min(1, x));
  }
  /** The far ends of the plant in hand: a dot with its words, clear of the plant's own mark. */
  private ends(own: Pt[], taken: Box[], card: Box | null) {
    const now = performance.now();
    for (const r of this.props.reach ?? []) {
      const el = this.parts.far(r.id);
      const i = this.props.points.findIndex((p) => p.id === r.point);
      const held = this.paths.get(r.id);
      if (!el || i < 0 || !held) continue;
      const line = seen(held.path, placeOf(this.props.points[i]), this.cam, this.glass);
      const at = r.way === 'out' ? line[line.length - 1] : line[0];
      const share = this.open(r.point, now);
      const shows = share > 0.5 && !this.props.points[i].dim && Math.hypot(at.x - own[i].x, at.y - own[i].y) > 44 && at.x > this.free.x && at.x < this.free.x + this.free.w && at.y > this.free.y && at.y < this.free.y + this.free.h;
      if ((el.dataset.on === '') !== shows) {
        if (shows) el.dataset.on = '';
        else delete el.dataset.on;
      }
      if (share > 0 || r.way === 'in') this.dot(at, this.lines[r.way], share);
      if (!shows) continue;
      el.style.transform = `translate(${at.x}px, ${at.y}px)`;
      let w = this.farWide.get(r.id);
      if (!w) this.farWide.set(r.id, (w = el.firstElementChild!.getBoundingClientRect().width));
      // Its words stand on the far side of the arc where they fit and meet nothing, else under the dot or over it.
      type Stands = 'beside' | 'under' | 'over';
      const box = (side: 'left' | 'right', stands: Stands): Box => ({ x: side === 'left' ? at.x - w! : at.x - 12, y: at.y + { beside: -18, under: 6, over: -42 }[stands], w: w! + 12, h: 36 });
      const far: ('left' | 'right')[] = at.x < own[i].x ? ['left', 'right'] : ['right', 'left'];
      const ways = (['beside', 'under', 'over'] as Stands[]).flatMap((stands) => far.map((side) => ({ side, stands, box: box(side, stands) })));
      const inside = (b: Box) => b.x > this.free.x && b.x + b.w < this.free.x + this.free.w;
      const cost = (v: (typeof ways)[number], n: number) => (inside(v.box) ? 0 : 100) + taken.filter((t) => meets(t, v.box, 1)).length * 10 + (v.side === far[1] && v.stands === 'beside' ? 5 : 0) + n * 0.1;
      const best = ways.map((v, n) => ({ v, c: cost(v, n) })).reduce((a, b) => (b.c < a.c ? b : a)).v;
      // Alongside an open card there may be no such place, and then the dot is alone.
      if (card && meets(card, best.box, 1)) {
        delete el.dataset.on;
        continue;
      }
      if (el.dataset.side !== best.side) el.dataset.side = best.side;
      if (el.dataset.stands !== best.stands) el.dataset.stands = best.stands;
      const down = at.y < this.free.y + this.free.h / 2 ? 'down' : 'up';
      if (el.dataset.opens !== down) el.dataset.opens = down;
      taken.push(best.box);
    }
  }
  private dot(at: Pt, ink: string, share: number) {
    const { ctx } = this;
    ctx.globalAlpha = 0.35 + 0.65 * share;
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.arc(at.x, at.y, 3 + 1.5 * share, 0, 2 * Math.PI);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  /** Puts the points, their words and the ground's names where this frame has them. */
  private place() {
    const { points, selected, other } = this.props;
    const { cam, glass, free } = this;
    const own = points.map((p) => onGlass(placeOf(p), cam, glass));
    const at = apart(own, 30, points.findIndex((p) => p.id === selected), (i) => points[i].kind === 'study');
    const { ctx } = this;
    const taken: Box[] = [];
    const narrow = free.w < 520 && cam.k < 1600;
    const tags = points.flatMap((p, i) => {
      const size = this.tagSizes.get(p.id);
      // The place in hand, and the one whose card is open, keep their words whatever lies round them.
      const first = p.id === selected || p.id === other || p.id === this.said.card;
      const seen = at[i].x > -60 && at[i].x < glass.w + 60 && at[i].y > -60 && at[i].y < glass.h + 60;
      return size && seen && !p.dim && (!narrow || first || p.kind === 'site') ? [{ id: p.id, at: at[i], r: MARK, ...size, first, last: p.kind === 'study', was: this.move ? null : this.sides.get(p.id) }] : [];
    });
    const foot = this.foot;
    const corner = { x: free.x, y: free.y + free.h - Math.max(58, foot.h), w: Math.min(Math.max(330, foot.w), free.w), h: Math.max(58, foot.h) };
    // A mark that goes without its words is still no place for the words of another.
    const bare = points.flatMap((p, i) => (tags.some((t) => t.id === p.id) ? [] : [{ x: at[i].x - MARK, y: at[i].y - MARK, w: 2 * MARK, h: 2 * MARK }]));
    const sides = placeTags(tags, { x: free.x + 4, y: free.y + 4, w: free.w - 8, h: free.h - 8 }, [corner, ...bare]);
    taken.push(corner);
    let card = null as Box | null;
    points.forEach((p, i) => {
      const el = this.parts.mark(p.id);
      if (!el) return;
      const [x, y] = [Math.max(-300, Math.min(glass.w + 300, at[i].x)), Math.max(-300, Math.min(glass.h + 300, at[i].y))];
      el.style.transform = `translate(${x}px, ${y}px)`;
      const side = sides.get(p.id) ?? null;
      if (el.dataset.side !== (side ?? 'none')) el.dataset.side = side ?? 'none';
      if (Math.hypot(at[i].x - own[i].x, at[i].y - own[i].y) > 3) {
        ctx.strokeStyle = this.lines.around;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(own[i].x, own[i].y);
        ctx.lineTo(at[i].x, at[i].y);
        ctx.stroke();
        ctx.fillStyle = this.lines.around;
        ctx.beginPath();
        ctx.arc(own[i].x, own[i].y, 2.5, 0, 2 * Math.PI);
        ctx.fill();
      }
      taken.push({ x: x - MARK - 2, y: y - MARK - 2, w: 2 * MARK + 4, h: 2 * MARK + 4 });
      const tag = tags.find((t) => t.id === p.id);
      if (!side || !tag) return;
      const box = sideBox(tag, side);
      taken.push(box);
      if (p.id === this.said.card) card = box;
    });
    this.sides = sides;
    this.ends(own, taken, card);
    this.shapes.place(this.seenBy, taken, performance.now());
    this.names(taken);
    this.sayPlace(own);
    const bar = scaleBar(underGlass(middleOf(free), cam, glass).y, cam.k, 110);
    this.parts.bar.style.width = `${bar.px.toFixed(1)}px`;
    if (this.parts.barWords.textContent !== bar.words) this.parts.barWords.textContent = bar.words;
  }

  /** The ground's own names: chosen again when the map has moved enough to matter, and carried with the ground between. */
  private names(taken: Box[]) {
    const { cam, glass, free } = this;
    const was = this.laidAt;
    const tags = [...this.sides].map(([id, s]) => `${id}${s}`).join();
    const again = !was || was.tags !== tags || was.words !== this.words.length || Math.abs(Math.log2(cam.k / was.cam.k)) > 0.2 || Math.hypot(near(cam.x - was.cam.x), cam.y - was.cam.y) * cam.k > 90;
    if (again) {
      this.laidAt = { cam, tags, words: this.words.length };
      const z = stepOf(cam.k);
      const here = this.sheets.filter((s) => s.kind !== 'world' && z >= TAKES[s.kind as 'region']);
      const inBox = (s: Sheet, p: Pt) => p.x >= s.box.x0 && p.x <= s.box.x1 && p.y >= s.box.y0 && p.y <= s.box.y1;
      const list: (GroundWord & { word: Word })[] = [];
      // The ring a person keeps round a study is named at its top.
      for (const r of this.props.regions ?? []) {
        const p = placeOf(r);
        if (r.metres / 2 / metresPer(p.y, cam.k) < 30) continue;
        const word: Word = { id: `around:${r.id}`, kind: 'around', name: r.name, at: { x: p.x, y: p.y - r.metres / 2 / metresPer(p.y, 1) }, from: 0, to: 99, of: null };
        list.push({ id: word.id, at: onGlass(word.at, cam, glass), w: this.width(word), h: 15, beside: false, word });
      }
      for (const word of this.words) {
        const shift = word.kind === 'town' || word.kind === 'capital' ? 0.7 : word.kind === 'state' ? 0.2 : 0.3;
        if (word.from > z - (word.turn === undefined ? shift : 0)) {
          if (word.from > z) break;
          continue;
        }
        if (word.to < z) continue;
        const at = onGlass(word.at, cam, glass);
        if (at.x < -40 || at.y < -20 || at.x > glass.w + 40 || at.y > glass.h + 20) continue;
        const of = word.of!;
        if (of.kind !== 'world' && !here.includes(of)) continue;
        // A town a closer sheet has is named by that sheet.
        if (word.kind !== 'country' && word.kind !== 'state' && word.kind !== 'port' && here.some((s) => s !== of && ORDER[s.kind] > ORDER[of.kind] && inBox(s, word.at))) continue;
        const [w, h] = [this.width(word), 15];
        // A name the edge of the free map would cut waits until it is whole.
        const reach = word.kind === 'town' || word.kind === 'capital' || word.kind === 'port' ? [4, w + 8] : word.turn === undefined ? [w / 2, w / 2] : [0, 0];
        if (at.x < free.x + reach[0] || at.x + reach[1] > free.x + free.w || at.y < free.y + 10 || at.y > free.y + free.h - 8) continue;
        const a = ((word.turn ?? 0) * Math.PI) / 180;
        const size = word.turn === undefined ? { w, h } : { w: Math.abs(Math.cos(a)) * w + Math.abs(Math.sin(a)) * h, h: Math.abs(Math.sin(a)) * w + Math.abs(Math.cos(a)) * h };
        list.push({ id: word.id, at, ...size, beside: word.kind === 'town' || word.kind === 'capital' || word.kind === 'port', ...(word.kind === 'country' ? { give: stepAside(word.from, z) } : {}), word });
        if (list.length > 400) break;
      }
      const keep = placeWords(list, taken, Math.max(12, Math.round((glass.w * glass.h) / 15000))) as typeof list;
      const ids = new Set(keep.map((g) => g.id));
      for (const [id, s] of this.shown)
        if (!ids.has(id)) {
          s.el.remove();
          this.shown.delete(id);
        }
      for (const g of keep) {
        const on = this.shown.get(g.id);
        if (on) on.g = g;
        else {
          const el = document.createElement('span');
          el.className = 'of-ground';
          el.dataset.kind = g.word.kind;
          el.toggleAttribute('data-sign', signed(g.word));
          el.append(Object.assign(document.createElement('span'), { textContent: g.word.name }));
          this.parts.words.append(el);
          this.shown.set(g.id, { word: g.word, el, g });
        }
      }
    }
    for (const { word, el, g } of this.shown.values()) {
      g.at = onGlass(word.at, cam, glass);
      const b = wordBox(g);
      // A country a layer names already is named once.
      const hide = (word.kind === 'country' && this.shapes.names(word.name)) || taken.some((t) => meets(t, b, 1));
      if ((el.style.visibility === 'hidden') !== hide) el.style.visibility = hide ? 'hidden' : '';
      el.style.transform = `translate(${g.at.x.toFixed(2)}px, ${(g.at.y + (g.off ?? 0)).toFixed(2)}px)${word.turn === undefined ? '' : ` rotate(${word.turn.toFixed(1)}deg)`}`;
    }
  }
  private width(w: Word): number {
    const key = `${w.kind}|${w.name}`;
    let n = this.widths.get(key);
    if (n === undefined) {
      this.pen.font = `${FONT[w.kind] ?? FONT.town} "IBM Plex Sans", sans-serif`;
      const text = w.kind === 'country' ? w.name.toUpperCase() : w.name;
      this.widths.set(key, (n = this.pen.measureText(text).width + (w.kind === 'country' || w.kind === 'state' ? text.length * 0.7 : 0) + (signed(w) ? 12 : 2)));
    }
    return n;
  }

  // ── what it says ───────────────────────────────────────────────────
  private sayPlace(own: Pt[]) {
    const { cam, glass, free } = this;
    const z = stepOf(cam.k);
    const middle = underGlass(middleOf(free), cam, glass);
    const e = toEarth(middle);
    const on = this.sheets.filter((s) => s.kind !== 'world' && z >= TAKES[s.kind as 'region']);
    const at = (kind: Sheet['kind']) => HELD.some((b) => b.kind === kind && boxHolds(b.box, e));
    const county = on.find((s) => s.kind === 'county' && at('county'));
    const wide = metresPer(middle.y, cam.k) * free.w;
    const base = z < TAKES.region - 0.6 ? '' : county ? (z < 11.6 ? `Main roads and rail of ${county.says}` : `Roads, streams and rail of ${county.says}`) : at('region') ? 'Roads and towns here are drawn at 1:10 million' : 'Coasts and borders here are drawn at 1:50 million';
    const finest = base && cam.k >= this.closestAt(middle) * 0.985;
    const near: Record<string, string> = {};
    this.props.points.forEach((p, i) => {
      if (p.dim) return;
      if (p.uncertaintyKm === null) {
        if (wide < 40_000) near[p.id] = 'Accuracy of this point unknown';
        return;
      }
      const r = (p.uncertaintyKm * 1000) / metresPer(placeOf(p).y, cam.k);
      if (r <= MARK) return;
      const far = Math.max(...[free.x, free.x + free.w].flatMap((x) => [free.y, free.y + free.h].map((y) => Math.hypot(x - own[i].x, y - own[i].y))));
      near[p.id] = r >= far ? `Somewhere within ${within(p.uncertaintyKm)} of here` : `Within ${within(p.uncertaintyKm)} of this point`;
    });
    const door = this.props.door;
    const across = wide / 1000;
    const by = door ? this.siteBy(this.pointer ?? middleOf(free)) : null;
    const carded = door ? (this.props.points.find((p) => p.id === this.said.card && p.kind === 'site' && !p.dim && this.isFree(p)) ?? null) : null;
    // The card stands from the height of a region down to the ground of a town, and gives way to the panel of a chosen site.
    // Another plant's card stays folded while the chosen one is on the glass.
    const mine = this.props.selected ? this.props.points.find((p) => p.id === this.props.selected && p.kind === 'site') : undefined;
    const held = !!mine && this.isFree(mine);
    const card = door && across <= door.card.closes && across > 24 ? (carded ?? (across <= door.card.opens && by && this.isFree(by) ? by : null)) : null;
    this.say({
      cover: base ? `${base}${finest ? '. This map holds no finer detail here.' : ''}` : this.sheets.length ? '' : this.said.cover,
      credit: ['Made with Natural Earth', ...(county ? [county.credit] : [])].join(' · '),
      closer: door ? (by && across <= door.board.closes ? { id: by.id, label: door.label(by.id) } : null) : this.entrance(),
      card: card && card.id !== this.props.selected && !held ? card.id : null,
      unfolds: this.unfolded(across),
      grows: this.crop,
      trades: this.trading > 0.3,
      layers: this.shapes.lit,
      near,
    });
  }
  /** Each size opens at its own width of ground and folds a little further out, so a card at the edge of two holds still. */
  private unfolded(km: number): 0 | 1 | 2 {
    const [mid, near] = this.props.door?.unfolds ?? [0, 0];
    const past = (at: number, was: boolean) => km < at * (was ? 1.12 : 1);
    return past(near, this.said.unfolds === 2) ? 2 : past(mid, this.said.unfolds > 0) ? 1 : 0;
  }
  private say(part: Partial<Said>) {
    const next = { ...this.said, ...part };
    if (JSON.stringify(next) === JSON.stringify(this.said)) return;
    if (next.card !== this.said.card) this.props.onCard?.(next.card);
    this.said = next;
    this.tell(next);
  }
}
/** The step ports are named from. */
const PORTS = 7.4;
/** Half a mark's width, in px. */
export const MARK = 14;
const ORDER = { world: 0, region: 1, county: 2 };
const near = (dx: number) => dx - Math.round(dx);
