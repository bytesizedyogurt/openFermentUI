// The shape of the ground: shaded relief as pictures, and the ports. scripts/atlas-land.py writes the files.
import type { Box } from '.';

const PICTURES: Record<string, string> = {
  'world': new URL('./relief-world.webp', import.meta.url).href,
  'region-a': new URL('./relief-region-a.webp', import.meta.url).href,
  'region-b': new URL('./relief-region-b.webp', import.meta.url).href,
  'region-c': new URL('./relief-region-c.webp', import.meta.url).href,
  'region-d': new URL('./relief-region-d.webp', import.meta.url).href,
};
export const reliefOf = (name: string): string => PICTURES[name] ?? '';
export interface Shape {
  /** What each picture covers. */
  relief: Record<string, { box: Box }>;
  ports: [name: string, longitude: number, latitude: number][];
}
export const shape = (): Promise<{ default: unknown }> => import('./ports.json');
