// The outward views: the plant's fence, what stands round the plant, and the general reference beyond it. Every one takes
// the plant as the origin of its metres.
import type { ScaleStop } from '@/lib/scales';
import { metresOf } from '../ladder';
import type { ScaleViews, ScaleViewSpec } from '../types';
import { Air } from './Air';
import { Around, Card, homeAround } from './Around';
import { Fence } from './Fence';
import { Globe, globeSite } from './Globe';
import { Sun } from './Sun';

/** A map drawn round the plant's own site shares the ground with a globe that stands over it. */
const ground = (stop: ScaleStop) => ((stop.data as { place?: { contextId?: string } | null }).place ? 'ground' : null);
const around: ScaleViewSpec = { metric: Around, schematic: Card, home: homeAround, world: ground };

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
    world: (stop) => (globeSite(stop) ? 'ground' : null),
  },
  sun: {
    metric: Sun,
    home: (stop) => ({ cx: -(metresOf(stop) ?? 1) / 2, cy: 0, span: (metresOf(stop) ?? 1) * 1.25 }),
  },
};
