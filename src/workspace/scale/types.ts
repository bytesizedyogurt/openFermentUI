// What the scale stage hands to a view. The stage owns the camera, the ruler and the way home; a view draws one stop.
//
// Every view returns SVG: one <g> that the stage places in its own <svg>. (A view that wants HTML puts it in a
// <foreignObject>.) A thing a person can pick is a <g role="button" tabIndex={0}> that calls `pick` with its feature's
// key on click and on Enter; the stage's own drag leaves a press on `[data-pick]` alone, so give it that attribute.
//
// A metric view draws in metres. `px` turns a length into pixels and `at` a point into a place on the glass, both worked
// out in JavaScript's own 64-bit numbers. A view writes the pixels they give and culls what falls outside `size`, and no
// SVG transform carries metres: a browser's 32-bit transforms lose a nanometre beside twenty metres. y grows downwards on
// the glass as in the view's own metres.
//
// A schematic lays itself out in `size` at zoom 1. The stage carries its pan and its zoom on a transform, so `zoom` is
// only for a view that reveals more as it grows or keeps its words one size.
// The stage itself draws what every stop shares: the ruler, the title with its standing and source, the scale bar with its
// faint squares, and the hatched border and label of a general reference or a typical structure. A view leaves those out.
import type { ReactElement } from 'react';
import type { ScaleLadder, ScaleStop, ScaleView } from '@/lib/scales';

export type { ScaleFact, ScaleFeature, ScaleLadder, ScalePathKey, ScaleSpan, ScaleStanding, ScaleStop, ScaleView } from '@/lib/scales';

/** Where the glass looks, in the stop's own metres. `span` is the metres across the shorter side of the clear glass. */
export interface ScaleCam {
  cx: number;
  cy: number;
  span: number;
}

export interface Metric {
  stop: ScaleStop;
  ladder: ScaleLadder;
  cam: ScaleCam;
  /** The whole glass, in pixels. */
  size: { w: number; h: number };
  /** The part of the glass no title, chooser or button stands over: words and marks that must be read keep to it. */
  clear: { x: number; y: number; w: number; h: number };
  px: (m: number) => number;
  at: (x: number, y: number) => [number, number];
  picked: string | null;
  pick: (key: string | null) => void;
  go: (stopId: string) => void;
}

export interface Schematic {
  stop: ScaleStop;
  ladder: ScaleLadder;
  /** The clear glass, in pixels: the view's own page at zoom 1. */
  size: { w: number; h: number };
  zoom: number;
  /** The part of that page on the glass now, in the page's own pixels. */
  seen: { x: number; y: number; w: number; h: number };
  picked: string | null;
  pick: (key: string | null) => void;
  go: (stopId: string) => void;
}

/** A part of a view's world, in its metres. */
export interface Part {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

export interface Near {
  x: number;
  y: number;
  beyond: boolean;
}

/** How one kind of view is drawn: to scale, or as a schematic. */
export interface ScaleViewSpec {
  metric?: (p: Metric) => ReactElement;
  schematic?: (p: Schematic) => ReactElement;
  /** The camera that shows the stop whole, with its sizes beside it, on a glass so large. Left out, the stage centres the
   *  stop's own span on the origin. */
  home?: (stop: ScaleStop, glass: { w: number; h: number } | null) => ScaleCam;
  /** The point a closer view grows from, in this view's metres. Left out, the origin; null where any place in
   *  the view will do, as the standard air stands over any place on Earth. */
  focusFor?: (stop: ScaleStop) => { x: number; y: number } | null;
  /** The nearest place to `from` that a closer view may also grow from, where it has many: a wall runs all round its shell.
   *  `beyond` says that `from` lies on bare paper, outside everything the view draws to a size. */
  nearFor?: (stop: ScaleStop, from: { x: number; y: number }) => Near | null;
  /** Whether any of what this view draws to its size lies in a part of its world. A hand goes on into a view only while some
   *  of it is in sight. Left out, the point the view grows from has to be. */
  within?: (stop: ScaleStop, part: Part) => boolean;
  /** Views that name one world draw in one set of coordinates, so going between them is one unbroken zoom and the camera
   *  carries over: a column's shell, trays and wall. */
  world?: string | ((stop: ScaleStop) => string | null);
}

export type ScaleViews = Partial<Record<ScaleView, ScaleViewSpec>>;
