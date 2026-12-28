// Public data on growing land and on one country's trade in fuel ethanol (ADR-023). This is the only interface to the files
// alongside it, which scripts/atlas-land.py writes, and only the map reads them: none of it reaches a record or a run.
import type { Box } from '../base';

/** One crop's land over a box, in cells of `step` degrees. A letter for the class, then how many cells it runs for in base
 *  36, left out for one; the north row comes first. */
export interface Grid {
  about: About & { paper: string };
  crop: string;
  /** The least share of a cell's land in each class above the first. */
  classes: number[];
  box: Box;
  step: number;
  cells: string;
}
export interface About {
  source: string;
  year: string;
  url: string;
  licence: string;
  credit: string;
  changes: string;
}
export interface Trade {
  about: About & { publisher: string; released: string; unit: string };
  from: { name: string; longitude: number; latitude: number };
  /** Each figure as its publisher writes it. */
  to: { name: string; asWritten: string; longitude: number; latitude: number }[];
}
type Load<T> = () => Promise<T>;
const held = <T>(m: Promise<{ default: unknown }>) => m.then((x) => x.default as T);
export interface Land {
  world: { crop: string; load: Load<Grid> }[];
  /** Finer land round one place. `family` is the family of plants that takes the crop in, where the
   *  same ground grows another's too. */
  near: { crop: string; box: Box; family?: string; load: Load<Grid> }[];
}
export const LAND: Land = {
  world: [
    { crop: 'Maize', load: () => held(import('./world-maize.json')) },
    { crop: 'Sugarcane', load: () => held(import('./world-sugarcane.json')) },
    { crop: 'Rice', load: () => held(import('./world-rice.json')) },
    { crop: 'Oranges', load: () => held(import('./world-oranges.json')) },
  ],
  near: [
    { crop: 'Maize', box: [-109, 32, -79, 52], load: () => held(import('./region-a.json')) },
    { crop: 'Sugarcane', box: [-63, -33, -33, -13], load: () => held(import('./region-b.json')) },
    { crop: 'Rice', box: [62, 20, 92, 40], load: () => held(import('./region-c.json')) },
    { crop: 'Sugarcane', box: [134, -31, 164, -11], load: () => held(import('./region-d.json')) },
    { crop: 'Oranges', box: [-63, -33, -33, -13], family: 'citrus', load: () => held(import('./region-b-oranges.json')) },
  ],
};
/** The land under a place: the crop its family takes in where one grows there, else the one of the ground it is based on. */
export const landOf = (land: Land, family: string | null, on: (b: Box) => boolean) => land.near.find((n) => n.family && n.family === family && on(n.box)) ?? land.near.find((n) => !n.family && on(n.box));
export const trade: Load<Trade> = () => held(import('./trade.json'));
/** What the map writes alongside the land, from the files' own `about`. */
export const LAND_SAYS = { year: '2020', name: 'CROPGRIDS', credit: 'CC BY 4.0', url: 'https://doi.org/10.6084/m9.figshare.22491997.v9', classes: [1, 5, 15, 35] };
