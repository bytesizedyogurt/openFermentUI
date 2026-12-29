// Words and small rules the pages share.
import { madeWord, type ReferenceSite } from '../sites';

/** What is in the example's place, for a product the library has no plant for. */
export const noModelWords = (site: ReferenceSite) => `openFerment has no example model of a plant that makes ${madeWord(site.family)}. This page shows published information only.`;

export const at = {
  map: '#/',
  site: (id: string) => `#/site/${id}`,
  case: (id: string) => `#/case/${id}`,
  compare: (a: string, b?: string) => `#/compare/${a}${b ? `/${b}` : ''}`,
};
let site: string | null = null;
/** The plant that was open as the map was last left. */
export const leftAt = (id: string | null) => {
  site = id;
};
/** The map's address as it was left: at that plant, or the whole of it. */
export const mapLeft = (): string => (site ? at.site(site) : at.map);
/** Go to an address of the first screen. The hash is set as it is: these pages belong to no project. */
export const go = (hash: string) => {
  window.location.hash = hash.slice(1);
};
