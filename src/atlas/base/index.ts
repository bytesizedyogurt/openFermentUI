// Written by scripts/atlas-base.mjs with the files beside it. Each file is a chunk of its own, loaded when the map comes near.
import type { Ground } from '../map/ground';

export type Box = [west: number, south: number, east: number, north: number];
export interface Held {
  box: Box;
  /** 'region' is drawn at 1:10 million, 'county' from a survey of streets. */
  kind: 'region' | 'county';
  /** The file it stands in, and its relief beside it. */
  name: string;
  load: () => Promise<{ default: unknown }>;
}
export const world = (): Promise<{ default: unknown }> => import('./world.json');
export const HELD: Held[] = [
  { kind: 'region', name: 'region-a', box: [-96.7, 39.8, -90.7, 44.8], load: () => import('./region-a.json') },
  { kind: 'region', name: 'region-b', box: [-50.7, -25.1, -44.7, -20.1], load: () => import('./region-b.json') },
  { kind: 'region', name: 'region-c', box: [73.9, 27, 79.9, 32], load: () => import('./region-c.json') },
  { kind: 'region', name: 'region-d', box: [146.2, -23.9, 152.2, -18.9], load: () => import('./region-d.json') },
  { kind: 'county', name: 'county-a', box: [-93.9716, 42.2091, -93.4626, 42.5581], load: () => import('./county-a.json') },
];
export type { Ground };
