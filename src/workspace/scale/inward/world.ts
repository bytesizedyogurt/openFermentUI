// Where a vessel stands in its own metres. The shell, the trays and the wall are one world: the axis of the first shell
// is x = 0, the ground is height 0, and going closer never changes the picture's coordinates.
//
// What the record leaves out is given a place by custom (a skirt, heads, saddles, the gap between two shells) and is
// marked `custom` or drawn dashed, so nobody reads it as a recorded size.
import type { ScaleCam, ScaleStop } from '../types';
import { vesselOf, type Body, type Vessel } from './read';

export interface Shell {
  b: Body;
  lying: boolean;
  /** The axis: across the ground for a standing shell, the middle of its length for a lying one. */
  x: number;
  /** The height of the bottom edge of a standing shell, of the axis of a lying one. */
  up: number;
  length: number;
  radius: number;
  /** Null when the record states no wall. */
  wall: number | null;
  /** The bulge of a head past the end of the shell, by custom. */
  head: number;
  /** The heights of the trays over the shell's bottom edge, the lowest first. */
  trays: number[];
  /** The tray heights come back from the record's own height, or the stack is centred for want of them. */
  traysPlaced: boolean;
  /** The record gives no length, or no diameter: the edge is dashed. */
  openLength: boolean;
  openDiameter: boolean;
}

export interface World {
  vessel: Vessel;
  shells: Shell[];
  /** The whole picture with what is drawn by custom: left, right and top; the ground is 0. */
  left: number;
  right: number;
  top: number;
}

function trayHeights(b: Body, length: number): { trays: number[]; placed: boolean } {
  const s = b.spacing?.metres;
  const n = b.spacings !== null ? b.spacings + 1 : b.stages ? Number(b.stages.value) : NaN;
  if (!s || !Number.isFinite(n) || n < 1 || n > 400) return { trays: [], placed: false };
  const count = Math.round(n);
  const over = b.above?.metres;
  // The clear height over the top tray sets the stack; with none recorded the stack stands in the middle.
  const top = over !== undefined ? length - over : (length + (count - 1) * s) / 2;
  const trays = Array.from({ length: count }, (_, i) => top - (count - 1 - i) * s).filter((y) => y > 0 && y < length);
  return { trays, placed: over !== undefined };
}

const cache = new WeakMap<object, World | null>();

export function worldOf(stop: ScaleStop): World | null {
  const held = cache.get(stop.data);
  if (held !== undefined) return held;
  const w = build(vesselOf(stop));
  cache.set(stop.data, w);
  return w;
}

function build(vessel: Vessel | null): World | null {
  if (!vessel) return null;
  // With one of the two sizes unrecorded the other is drawn two and a half times it, open.
  const sized = vessel.bodies.flatMap((b) => {
    const [length, across] = [b.length?.metres, b.diameter?.metres];
    return length || across ? [{ b, length: length ?? across! * 2.5, across: across ?? length! / 2.5 }] : [];
  });
  if (!sized.length) return null;
  // Where the record names no way up, a body far longer than it is wide lies down, as a drum does, and the note says it is open.
  const lying = vessel.orientation === 'horizontal' || (vessel.orientation === null && sized.some((s) => s.b.length && s.b.diameter && s.length > 6 * s.across));
  const widest = Math.max(...sized.map((s) => s.across));
  const longest = Math.max(...sized.map((s) => s.length));
  const skirt = widest / 4 + Math.max(0.9, widest / 2);
  const gap = lying ? widest * 0.8 : Math.max(longest * 0.95, widest);
  let at = 0;
  const shells = sized.map(({ b, length, across }, i): Shell => {
    const half = lying ? length / 2 : across / 2;
    const x = i === 0 ? 0 : at + gap + half;
    at = x + half;
    const { trays, placed } = lying ? { trays: [], placed: false } : trayHeights(b, length);
    return {
      b,
      lying,
      x,
      up: lying ? across / 2 + Math.max(0.7, across * 0.22) : skirt,
      length,
      radius: across / 2,
      wall: b.wall?.metres ?? null,
      head: across / 4,
      trays,
      traysPlaced: placed,
      openLength: !b.length,
      openDiameter: !b.diameter,
    };
  });
  const edge = (s: Shell) => (s.lying ? s.length / 2 + s.head : s.radius);
  return {
    vessel,
    shells,
    left: shells[0].x - edge(shells[0]),
    right: at + (lying ? shells[shells.length - 1].head : 0),
    top: Math.max(...shells.map((s) => (s.lying ? s.up + s.radius : s.up + s.length + s.head))),
  };
}

/** The clear glass of a laptop, near enough, for the pixels labels need beside a picture framed in metres: over the top
 *  the diameter and a stream's name, under the ground its hatching, at the left the height, at the right the column of sizes. */
const GLASS = { w: 630, h: 486, over: 82, under: 20, sides: 290 };
/** A smaller glass than that one leaves the words the same pixels and the drawing fewer. */
interface Size {
  w: number;
  h: number;
}
const smaller = (glass: Size | null): Size => (glass ? { w: Math.min(GLASS.w, glass.w), h: Math.min(GLASS.h, glass.w, glass.h) } : GLASS);

export function frameWhole(w: World, glass: Size | null): ScaleCam {
  const { w: wide, h } = smaller(glass);
  const [over, under] = [Math.min(GLASS.over, h * 0.32), Math.min(GLASS.under, h * 0.06)];
  const tall = (w.top * h) / (h - over - under);
  const across = ((w.right - w.left) * h) / Math.max(60, wide - GLASS.sides);
  const span = Math.max(tall, across);
  const px = span / h;
  return { cx: (w.left + w.right) / 2 + px * 20, cy: -(w.top / 2 + ((over - under) / 2) * px), span };
}

/** Across the shell at the height the wall's own look stands at, with the column of sizes at its right. */
export function frameInside(w: World, glass: Size | null): ScaleCam {
  const s = mainShell(w);
  const at = wallSpot(s);
  const { w: wide, h } = smaller(glass);
  // The sizes stand at the shell's right in 156 px and its height at the left in 66, so on a narrow glass the shell is smaller.
  const span = Math.min(Math.max(s.radius * 2.7, (s.radius * h) / Math.max(40, (wide - 222) / 2)), Math.max(s.b.spacing?.metres ?? 0, 0.1) * 12);
  return { cx: s.x + Math.max(s.radius * 0.23, s.radius - ((wide / 2 - 156) * span) / h), cy: -at.up, span };
}

/** The wall with as much again on either side of it. */
export function frameWall(w: World): ScaleCam {
  const s = mainShell(w);
  const at = wallSpot(s);
  const t = s.wall ?? s.radius / 50;
  return s.lying ? { cx: at.x, cy: -(at.up + t / 2), span: t * 4 } : { cx: at.x + t / 2, cy: -at.up, span: t * 4 };
}

/** The shell a closer look goes into: the first with trays and a wall, else with a wall. */
export const mainShell = (w: World): Shell => w.shells.find((s) => s.trays.length > 0 && s.wall) ?? w.shells.find((s) => s.wall) ?? w.shells.find((s) => s.trays.length > 0) ?? w.shells[0];

/** The spot in the metal of the shells nearest a place, on either side and at any height, and whether that place lies outside
 *  every shell. */
export function nearestWall(w: World, from: { x: number; up: number }): { x: number; up: number; beyond: boolean } {
  const within = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
  const walled = w.shells.filter((s) => s.wall);
  let best = { x: 0, up: 0, far: Infinity };
  let beyond = true;
  for (const s of w.shells) {
    const t = s.wall ?? 0;
    // `out` is the way from the axis to the wall, `along` the way the axis runs.
    const [out, along] = s.lying ? [from.up - s.up, from.x - s.x] : [from.x - s.x, from.up - s.up];
    const [lo, hi] = s.lying ? [-s.length / 2, s.length / 2] : [0, s.length];
    if (Math.abs(out) <= s.radius + t && along >= lo && along <= hi) beyond = false;
    if (walled.length && !s.wall) continue;
    const o = (out < 0 ? -1 : 1) * within(Math.abs(out), s.radius, s.radius + t);
    const a = within(along, lo, hi);
    const at = s.lying ? { x: s.x + a, up: s.up + o } : { x: s.x + o, up: s.up + a };
    const far = Math.hypot(at.x - from.x, at.up - from.up);
    if (far < best.far) best = { ...at, far };
  }
  return { x: best.x, up: best.up, beyond };
}

/** Whether the metal of a wall, or the room inside a shell, comes into a part of the picture. Heights grow upwards. */
export function meets(w: World, what: 'inside' | 'wall', part: { x0: number; x1: number; up0: number; up1: number }): boolean {
  const cross = (a0: number, a1: number, b0: number, b1: number) => a0 < b1 && a1 > b0;
  return w.shells.some((s) => {
    const t = s.wall ?? 0;
    const [o0, o1, a0, a1] = s.lying ? [part.up0 - s.up, part.up1 - s.up, part.x0 - s.x + s.length / 2, part.x1 - s.x + s.length / 2] : [part.x0 - s.x, part.x1 - s.x, part.up0 - s.up, part.up1 - s.up];
    if (!cross(a0, a1, 0, s.length)) return false;
    if (what === 'inside') return cross(o0, o1, -s.radius, s.radius);
    return !!s.wall && (cross(o0, o1, s.radius, s.radius + t) || cross(o0, o1, -s.radius - t, -s.radius));
  });
}

/** The spot between the two trays nearest the middle of the shell, by the wall a closer look goes into. */
export function wallSpot(s: Shell): { x: number; up: number } {
  if (s.lying) return { x: s.x, up: s.up + s.radius };
  let mid = s.length / 2;
  if (s.trays.length > 1) {
    const i = Math.max(1, s.trays.findIndex((t) => t > mid));
    mid = (s.trays[i - 1] + s.trays[i]) / 2;
  }
  return { x: s.x + s.radius, up: s.up + mid };
}
