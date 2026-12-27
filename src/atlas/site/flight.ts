// A line on a board that asks for the map: which plant, and whether what comes in or what goes out is to be in sight.
import { create } from 'zustand';
import { at } from '../pages/words';
import { into } from './ladder';

type Way = 'in' | 'out';
export const useFlight = create<{ site: string | null; way: Way }>(() => ({ site: null, way: 'out' }));
/** The board folds into its mark, and the map shows the plant with the places its documents name on that side. */
export function fliesOut(to: { site: string; way: Way } | null) {
  useFlight.setState(to ?? { site: null });
  if (to) into(at.site(to.site));
}
