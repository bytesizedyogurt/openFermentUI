// Words and small rules the pages share.
import { madeWord, type ReferenceSite } from '../sites';

/** The general example a person can open: a model plant of openFerment's own, tied to no place. */
export const EXAMPLE = {
  name: 'Corn stover to ethanol',
  feedstock: 'corn stover',
  says: 'A model plant composed from the BioSTEAM authors’ cellulosic ethanol design. It is tied to no real place.',
};
/** What a reader should know before they open it from this site. */
export const exampleFrom = (site: ReferenceSite) =>
  `It takes ${EXAMPLE.feedstock}. The plant here is documented on ${site.feedstockShort.toLowerCase()}, so nothing the model works out describes this plant.`;
export const NO_MODEL = 'No verified facility model linked';
/** What stands in the example's place, for a product the library has no plant for. */
export const noModelWords = (site: ReferenceSite) => `openFerment holds no example model of a plant that makes ${madeWord(site.family)}. Everything here is published.`;

export const at = {
  map: '#/',
  site: (id: string) => `#/site/${id}`,
  case: (id: string) => `#/case/${id}`,
  compare: (a: string, b?: string) => `#/compare/${a}${b ? `/${b}` : ''}`,
  projects: '#/projects',
  project: (id: string) => `#/p/${encodeURIComponent(id)}`,
};
let site: string | null = null;
/** The plant that was open as the map was last left. */
export const leftAt = (id: string | null) => {
  site = id;
};
/** The map's address as it was left: at that plant, or the whole of it. */
export const mapLeft = (): string => (site ? at.site(site) : at.map);
/** Go to an address of the first screen. The hash is set as it stands: these pages belong to no project. */
export const go = (hash: string) => {
  window.location.hash = hash.slice(1);
};
