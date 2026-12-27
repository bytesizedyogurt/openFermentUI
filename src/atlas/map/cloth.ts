// What lies on the land under every line and word: its shaded relief, and the land one crop grows on. Each is a picture made
// once on the map's own projection, then stretched under the camera, so a frame costs one copy of what the glass shows.
import type { Box } from '../base';
import type { MapCam } from '../contract';
import { landOf, type Grid, type Land } from '../land';
import { latitudeOf, stepOf, toMap, type Pt, type Size } from './project';

interface Cloth {
  of: HTMLCanvasElement;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
const between = (z: number, a: number, b: number) => Math.max(0, Math.min(1, (z - a) / (b - a)));

/** A run of classes as one number a cell: 0 for next to nothing, then 1 to 4. */
export function cellsOf(g: Pick<Grid, 'cells'>, count: number): Uint8Array {
  const out = new Uint8Array(count);
  let at = 0;
  for (const [, letter, run] of g.cells.matchAll(/([a-e])([0-9A-Z]*)/g)) {
    const n = run ? parseInt(run, 36) : 1;
    out.fill(letter.charCodeAt(0) - 97, at, (at += n));
  }
  if (at !== count) throw new Error(`the land has ${at} cells and its box ${count}`);
  return out;
}
/** Two pixels a cell, laid on the map's projection. Stretched, a cell keeps its size and its edge runs over half of it. */
function weave(cells: Uint8Array, box: Box, step: number, ink: [number, number, number], alphas: number[]): Cloth {
  const [west, south, east, north] = box;
  const [cols, rows] = [Math.round((east - west) / step), Math.round((north - south) / step)];
  const [a, b] = [toMap(west, Math.min(84, north)), toMap(east, Math.max(-84, south))];
  const w = cols * 2;
  const h = Math.max(1, Math.round((w * (b.y - a.y)) / (b.x - a.x)));
  const of = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const pen = of.getContext('2d')!;
  const image = pen.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const row = Math.min(rows - 1, Math.max(0, Math.floor((north - latitudeOf(a.y + ((y + 0.5) / h) * (b.y - a.y))) / step)));
    for (let x = 0; x < w; x++) {
      const c = cells[row * cols + (x >> 1)];
      if (!c) continue;
      const i = (y * w + x) * 4;
      [image.data[i], image.data[i + 1], image.data[i + 2], image.data[i + 3]] = [...ink, Math.round(alphas[c - 1] * 255)];
    }
  }
  pen.putImageData(image, 0, 0);
  return { of, x0: a.x, y0: a.y, x1: b.x, y1: b.y };
}
/** Grey hills as shade and light: 128 is flat ground, and lets the land's own colour through. */
function hills(img: CanvasImageSource, w: number, h: number, box: Box, shade: number, light: number, feather: boolean): Cloth {
  const of = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const pen = of.getContext('2d', { willReadFrequently: true })!;
  pen.drawImage(img, 0, 0);
  const image = pen.getImageData(0, 0, w, h);
  const d = image.data;
  for (let i = 0; i < d.length; i += 4) {
    const v = d[i] - 128;
    d[i] = d[i + 1] = d[i + 2] = v < 0 ? 0 : 255;
    // A closer picture is finer and so harsher, and it ends in the middle of a country: it comes in softly from its edges.
    const [x, y] = [(i / 4) % w, Math.floor(i / 4 / w)];
    const soft = feather ? 0.62 * Math.min(1, Math.min(x, w - 1 - x, y, h - 1 - y) / (w * 0.09)) : 1;
    d[i + 3] = Math.min(255, Math.abs(v) * 2 * (v < 0 ? shade : light) * soft);
  }
  pen.putImageData(image, 0, 0);
  const [a, b] = [toMap(box[0], box[3]), toMap(box[2], box[1])];
  return { of, x0: a.x, y0: a.y, x1: b.x, y1: b.y };
}
/** How strong growing land lies on the map at a step. From the height of the world it is what the map is about; nearer, it
 *  lies under the roads. */
export const strength = (z: number): number => (1 - 0.52 * between(z, 4.5, 7.5)) * (1 - between(z, 10.4, 11.4));
/** Copies what the glass shows of a cloth, once for each world it holds. */
function lay(ctx: CanvasRenderingContext2D, c: Cloth, cam: MapCam, glass: Size, alpha: number) {
  if (alpha <= 0.004) return;
  const [hw, hh] = [glass.w / 2 / cam.k, glass.h / 2 / cam.k];
  const [w, h] = [c.x1 - c.x0, c.y1 - c.y0];
  const [t, b] = [Math.max(c.y0, cam.y - hh), Math.min(c.y1, cam.y + hh)];
  if (b <= t) return;
  ctx.globalAlpha = alpha;
  for (let turn = Math.ceil(cam.x - hw - c.x1); turn <= Math.floor(cam.x + hw - c.x0); turn++) {
    const [l, r] = [Math.max(c.x0, cam.x - hw - turn), Math.min(c.x1, cam.x + hw - turn)];
    if (r <= l) continue;
    ctx.drawImage(c.of, ((l - c.x0) / w) * c.of.width, ((t - c.y0) / h) * c.of.height, ((r - l) / w) * c.of.width, ((b - t) / h) * c.of.height, glass.w / 2 + (l + turn - cam.x) * cam.k, glass.h / 2 + (t - cam.y) * cam.k, (r - l) * cam.k, (b - t) * cam.k);
  }
  ctx.globalAlpha = 1;
}

export interface Dyes {
  /** The green of growing land, and how strong each of its four steps is. */
  grown: string;
  steps: number[];
  shade: number;
  light: number;
}
/** Every crop at once, where no one crop is in hand. */
export const ALL = 'all';
const IN_BOX = (b: Box, p: Pt) => {
  const [q, r] = [toMap(b[0], b[3]), toMap(b[2], b[1])];
  const x = p.x - Math.floor(p.x);
  return x > q.x && x < r.x && p.y > q.y && p.y < r.y;
};
export class Cloths {
  private pictures = new Map<string, HTMLImageElement>();
  private boxes: Record<string, { box: Box }> = {};
  private hills = new Map<string, Cloth>();
  private grids = new Map<string, Grid>();
  private grown = new Map<string, Cloth>();
  private asked = new Set<string>();
  private dyes: Dyes = { grown: '#000', steps: [0, 0, 0, 0], shade: 0, light: 0 };
  /** Goes up with each thing that arrives and each change of ink. */
  edition = 0;
  land: Land | null = null;

  constructor(private ready: () => void) {}
  dye(d: Dyes) {
    this.dyes = d;
    this.edition += 1;
    this.hills.clear();
    this.grown.clear();
  }
  /** The pictures of the relief, by the name of the sheet they lie on. */
  relief(boxes: Record<string, { box: Box }>, load: (name: string) => string) {
    this.boxes = boxes;
    this.load = load;
    this.ask('hills:world', () => this.picture('world'));
  }
  private load: (name: string) => string = () => '';
  private picture(name: string) {
    const img = new Image();
    img.src = this.load(name);
    return img.decode().then(() => void this.pictures.set(name, img));
  }
  private ask(key: string, does: () => Promise<unknown>) {
    if (this.asked.has(key)) return;
    this.asked.add(key);
    does()
      .then(() => {
        this.edition += 1;
        this.ready();
      })
      .catch(() => void setTimeout(() => this.asked.delete(key), 4000));
  }
  private hill(name: string): Cloth | null {
    const held = this.hills.get(name);
    if (held) return held;
    if (!this.boxes[name]) return null;
    const img = this.pictures.get(name);
    if (!img) {
      this.ask(`hills:${name}`, () => this.picture(name));
      return null;
    }
    const c = hills(img, img.naturalWidth, img.naturalHeight, this.boxes[name].box, this.dyes.shade, this.dyes.light, name !== 'world');
    this.hills.set(name, c);
    return c;
  }
  private field(key: string): Cloth | null {
    const held = this.grown.get(key);
    if (held) return held;
    const rgb = this.dyes.grown.match(/[0-9a-f]{2}/gi)!.map((x) => parseInt(x, 16)) as [number, number, number];
    const make = (list: Grid[]) => {
      const g = list[0];
      const count = Math.round((g.box[2] - g.box[0]) / g.step) * Math.round((g.box[3] - g.box[1]) / g.step);
      const cells = list.map((x) => cellsOf(x, count)).reduce((a, b) => a.map((v, i) => Math.max(v, b[i])));
      const c = weave(cells, g.box, g.step, rgb, this.dyes.steps);
      this.grown.set(key, c);
      return c;
    };
    const parts = key === ALL ? this.land!.world.map((w) => w.crop) : [key];
    const grids = parts.map((k) => this.grids.get(k));
    if (grids.every(Boolean)) return make(grids as Grid[]);
    parts.forEach((k) => {
      const load = k.startsWith('near') ? this.land!.near[Number(k.slice(4))].load : this.land!.world.find((w) => w.crop === k)!.load;
      this.ask(`land:${k}`, () => load().then((g) => void this.grids.set(k, g)));
    });
    return null;
  }
  /** Which crop's land the map shows: that of the place in hand, or of the ground in the middle of the glass once it is
   *  near, else all of them. */
  cropAt(hand: (Pt & { family: string }) | null, cam: MapCam): string | null {
    if (!this.land) return null;
    const at = hand ?? (stepOf(cam.k) >= 5 ? cam : null);
    return (at && landOf(this.land, hand?.family ?? null, (b) => IN_BOX(b, at))?.crop) || ALL;
  }
  /** Lays one thing on the ground of a sheet: 0 its relief, 1 the land a crop grows on. */
  lay(ctx: CanvasRenderingContext2D, sheet: string, cam: MapCam, glass: Size, crop: string | null, thing: 0 | 1) {
    const z = stepOf(cam.k);
    if (thing === 1) {
      if (crop) this.fields(ctx, crop, cam, glass, z, strength(z));
      return;
    }
    const hill = this.hill(sheet);
    if (hill) lay(ctx, hill, cam, glass, sheet === 'world' ? 1 - 0.5 * between(z, 6, 8) : 1 - between(z, 9.6, 11));
  }
  private fields(ctx: CanvasRenderingContext2D, crop: string, cam: MapCam, glass: Size, z: number, alpha: number) {
    if (alpha <= 0) return;
    const world = this.field(crop);
    const i = z < 4.6 || crop === ALL ? -1 : this.land!.near.findIndex((n) => n.crop === crop && IN_BOX(n.box, cam));
    const near = i < 0 ? null : this.field(`near${i}`);
    const share = near ? between(z, 4.8, 5.6) : 0;
    if (world && share < 1) lay(ctx, world, cam, glass, alpha * (near ? 1 - share : 1));
    if (world && near && share > 0) {
      // Beyond the finer land the world's own goes on.
      ctx.save();
      const turn = Math.round((near.x0 + near.x1) / 2 - cam.x);
      ctx.beginPath();
      ctx.rect(0, 0, glass.w, glass.h);
      ctx.rect(glass.w / 2 + (near.x0 - turn - cam.x) * cam.k, glass.h / 2 + (near.y0 - cam.y) * cam.k, (near.x1 - near.x0) * cam.k, (near.y1 - near.y0) * cam.k);
      ctx.clip('evenodd');
      lay(ctx, world, cam, glass, alpha * share);
      ctx.restore();
    }
    if (near) lay(ctx, near, cam, glass, alpha * share);
  }
}
