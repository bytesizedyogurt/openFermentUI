// Words and small rules the pages share.
import type { ReferenceSite } from '../sites';

/** The general example a person can open: a model plant of openFerment's own, tied to no place. */
export const EXAMPLE = {
  name: 'Corn stover to ethanol',
  feedstock: 'corn stover',
  says: 'A model plant composed from the BioSTEAM authors’ cellulosic ethanol design. It is tied to no real place.',
  href: '#/projects',
};
/** What a reader should know before they open it from this site. */
export const exampleFrom = (site: ReferenceSite) =>
  `It takes ${EXAMPLE.feedstock}. The plant here is documented on ${site.feedstockShort.toLowerCase()}, so nothing the model works out describes this plant.`;
export const NO_MODEL = 'No verified facility model linked';

export const at = {
  map: '#/',
  site: (id: string) => `#/site/${id}`,
  case: (id: string) => `#/case/${id}`,
  compare: (a: string, b?: string) => `#/compare/${a}${b ? `/${b}` : ''}`,
  projects: '#/projects',
  project: (id: string) => `#/p/${encodeURIComponent(id)}`,
};
/** Go to an address of the first screen. The hash is set as it stands: these pages belong to no project. */
export const go = (hash: string) => {
  window.location.hash = hash.slice(1);
};
