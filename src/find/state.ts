// What is typed into the map's search, and whether its results are on show. The field stands in the bar, outside the map,
// and both read it here.
import { create } from 'zustand';
import { at, go } from '@/atlas/pages/words';

export const useFind = create<{ query: string; open: boolean }>(() => ({ query: '', open: false }));

/** What the map on screen does with a plant chosen in the search. */
let picker: ((id: string) => void) | null = null;
export const setPicker = (f: ((id: string) => void) | null) => {
  picker = f;
};
/** A page with no map on it goes to the plant's address. */
export const pickPlant = (id: string) => (picker ? picker(id) : go(at.site(id)));
