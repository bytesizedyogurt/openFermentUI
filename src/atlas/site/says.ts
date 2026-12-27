// What a block and a card quote of a plant. A figure stands as its source writes it. Where the source is a table, whose
// cell is a bare number under a heading, the directory's own reading of the two stands instead.
import { PRODUCTS, figure, quantitiesOf, factOf, type PathwayStep, type ReferenceSite, type SiteFact, type SiteQuantity } from '../sites';

export interface Quoted {
  fact: SiteFact;
  q: SiteQuantity;
  /** Its name, with its footing where that is a permit or a goal. */
  label: string;
  words: string;
}
const bare = (q: SiteQuantity) => /^[\d.,\s]+(\(|$)/.test(q.asWritten);
const quoted = (fact: SiteFact, q: SiteQuantity): Quoted => ({ fact, q, label: fact.label, words: bare(q) ? `${figure(q.value)} ${q.unit}` : q.asWritten });

const FIRST: SiteQuantity['kind'][] = ['capacity', 'production', 'feed-rate', 'purchase', 'goal', 'other'];
const best = (all: Quoted[]) => [...all].sort((a, b) => FIRST.indexOf(a.q.kind) - FIRST.indexOf(b.q.kind))[0] ?? null;

/** The figure that says most of a step: what of the feedstock goes in, or what of the product comes out. */
export function figureOf(site: ReferenceSite, step: PathwayStep): Quoted | null {
  const counts: SiteQuantity['counts'][] = step.role === 'product' ? PRODUCTS : step.role === 'source' ? ['feedstock'] : [];
  if (!counts.length) return null;
  const all = step.facts.flatMap((k) => {
    const f = factOf(site, k);
    return f ? quantitiesOf(f).filter((q) => counts.includes(q.counts)).map((q) => quoted(f, q)) : [];
  });
  return best(all);
}
/** What the plant is able to make: its capacity, or the permit where a permit is what states it. */
export function capacityOf(site: ReferenceSite): Quoted | null {
  const product = site.pathway.find((s) => s.role === 'product');
  return product ? figureOf(site, product) : null;
}
/** How many documents stand behind a step. */
export const sourcesOf = (site: ReferenceSite, step: PathwayStep): number => new Set(step.facts.map((k) => factOf(site, k)?.source).filter(Boolean)).size;
/** The questions about the plant as a whole: those no step names. */
export const wholeAsks = (site: ReferenceSite): number[] => {
  const taken = new Set(site.pathway.flatMap((s) => s.asks ?? []));
  return site.open.map((_, i) => i).filter((i) => !taken.has(i));
};
/** The nearest region a person would name: the last words of its place but the country. */
export const regionOf = (site: ReferenceSite): string => {
  const parts = site.place.split(',').map((x) => x.trim());
  return parts.length > 2 ? parts[parts.length - 2] : parts[parts.length - 1];
};
