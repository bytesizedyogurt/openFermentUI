// The outward views: the plant's fence, what stands round the plant, and the general reference beyond it. Every one takes
// the plant as the origin of its metres.
import { createElement } from 'react';
import type { ContextData, ScaleStop } from '@/lib/scales';
import { metresOf } from '../ladder';
import type { ScaleViews, ScaleViewSpec } from '../types';
import { Air } from './Air';
import { Around, Card, homeAround } from './Around';
import { Fence } from './Fence';
import { Globe, globeSite } from './Globe';
import { Sun } from './Sun';
import { Weather } from './Weather';

/** Maps drawn round the plant's own site share its ground with each other, and with a globe that stands over it. */
const ground = (stop: ScaleStop) => ((stop.data as ContextData).site ? 'ground' : null);
/** A record with no size: the weather beside the run's own temperatures, and any other on a card. */
const unsized: ScaleViewSpec['schematic'] = (p) => createElement((p.stop.data as ContextData).record.kind === 'weather' ? Weather : Card, p);
/** The one place the closer views grow from, the plant's, with what counts as bare paper in this view. */
const towardsPlant =
  (bare: (stop: ScaleStop, from: { x: number; y: number }) => boolean): NonNullable<ScaleViewSpec['nearFor']> =>
  (stop, from) => ({ x: 0, y: 0, beyond: bare(stop, from) });
const around: ScaleViewSpec = {
  metric: Around,
  schematic: unsized,
  home: homeAround,
  world: ground,
  nearFor: towardsPlant((stop, from) => Math.hypot(from.x - homeAround(stop).cx, from.y - homeAround(stop).cy) > (metresOf(stop) ?? 0) / 2),
};

export const OUTWARD: ScaleViews = {
  fence: { schematic: Fence },
  map: around,
  context: around,
  atmosphere: {
    metric: Air,
    home: (stop) => ({ cx: 0, cy: -(metresOf(stop) ?? 1) * 0.47, span: (metresOf(stop) ?? 1) * 1.08 }),
  },
  earth: {
    metric: Globe,
    home: (stop) => ({ cx: 0, cy: (metresOf(stop) ?? 1) * 0.02, span: (metresOf(stop) ?? 1) * 1.16 }),
    focusFor: (stop) => (globeSite(stop) ? { x: 0, y: 0 } : null),
    nearFor: (stop, from) => (globeSite(stop) ? { x: 0, y: 0, beyond: Math.hypot(from.x, from.y) > (metresOf(stop) ?? 0) / 2 } : null),
    world: (stop) => (globeSite(stop) ? 'ground' : null),
  },
  sun: {
    metric: Sun,
    home: (stop) => ({ cx: -(metresOf(stop) ?? 1) / 2, cy: 0, span: (metresOf(stop) ?? 1) * 1.25 }),
    // Between the two there is nothing drawn, so a closer look anywhere but at the Sun goes to Earth.
    nearFor: towardsPlant((stop, from) => Math.hypot(from.x + (metresOf(stop) ?? 0), from.y) > (metresOf(stop) ?? 0) * 0.07),
  },
};
