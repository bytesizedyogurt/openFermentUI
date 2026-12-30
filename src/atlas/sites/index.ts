// The directory read: its order, its search, and what two sites say beside each other. Nothing here knows a site by name.
import type { Family, LatLon, MapPoint, Precision } from '../contract';
import json from './sites.json';
import type { About, Directory, ReferenceSite, SiteFact, SiteQuantity, SiteSource } from './types';

export type * from './types';

export const DIRECTORY = json as unknown as Directory;
export const EDITION = DIRECTORY.edition;
/** From west to east, as they stand on the map. */
export const SITES: ReferenceSite[] = [...DIRECTORY.sites].sort((a, b) => a.position.longitude - b.position.longitude);
export const siteOf = (id: string | null | undefined): ReferenceSite | null => SITES.find((s) => s.id === id) ?? null;

/** What stands beside the facts and opens as they do: the evidence for the point, and the document that names the operator. */
export const POSITION = 'position';
export const OPERATOR = 'operator';
export const factOf = (site: ReferenceSite, key: string): SiteFact | null => site.facts.find((f) => f.key === key) ?? null;
export const sourceOf = (site: ReferenceSite, id: string): SiteSource | null => site.sources.find((s) => s.id === id) ?? null;

// ── words ────────────────────────────────────────────────────────────

export const FAMILIES: { id: ReferenceSite['family']; label: string; makes: string; says: string }[] = [
  { id: 'grain', label: 'Grain', makes: 'ethanol', says: 'Ethanol from the starch in grain' },
  { id: 'cellulosic', label: 'Cellulosic', makes: 'ethanol', says: 'Ethanol from straw, stalks and other fibre' },
  { id: 'molasses', label: 'Molasses', makes: 'ethanol', says: 'Ethanol from the molasses left by sugar making' },
  { id: 'citrus', label: 'Citrus', makes: 'pectin', says: 'Pectin from the peel left by juice making' },
];
const familyOf = (f: Family) => FAMILIES.find((x) => x.id === f);
/** What a plant of the family makes, in one word. */
export const madeWord = (f: Family) => familyOf(f)?.makes ?? 'ethanol';
export const familyWord = (f: Family) => `${familyOf(f)?.label ?? 'Your project'} ${madeWord(f)}`;

const EXACT: Record<Precision, string> = {
  entrance: 'Plant entrance',
  'facility point': 'Reported facility point',
  'approximate locality': 'Approximate locality',
  vicinity: 'Plant vicinity',
  assumed: 'Assumed by you',
};
/** How exact a point is, in a few words: what it marks, and the circle round it. */
export function howExact({ position }: Pick<ReferenceSite, 'position'>): string {
  const within = position.uncertaintyKm === null ? 'accuracy unknown' : `within about ${distance(position.uncertaintyKm)}`;
  return `${EXACT[position.precision]}, ${within}`;
}
/** What the point marks, in its record's first sentence. */
export const marks = ({ position }: Pick<ReferenceSite, 'position'>): string => `${position.pointIs.split(/\.\s/)[0]}.`;
export const distance = (km: number) => (km < 1 ? `${Math.round(km * 100) * 10} m` : `${km < 10 ? km.toFixed(1).replace(/\.0$/, '') : Math.round(km)} km`);

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** A year, a month or a day as a person writes it. A date nobody states is said. */
export function dateWord(date: string | null): string {
  if (!date) return 'no date stated';
  const [y, m, d] = date.split('-').map(Number);
  return [d, m ? MONTHS[m - 1] : null, y].filter(Boolean).join(' ');
}

/** The footing of a statement and the date of its document. */
export function dated(site: ReferenceSite, f: SiteFact): string {
  const words = `${f.date && sourceOf(site, f.source)?.stamp ? 'stamped ' : ''}${dateWord(f.date)}`;
  return f.footing ? `${f.footing}, ${words}` : words;
}
/** Who ran it, by the document that says so, as of its date. */
export const operatorWords = ({ operator }: Pick<ReferenceSite, 'operator'>) => `${operator.name}, ${operator.asOf ? `as of ${dateWord(operator.asOf)}` : dateWord(null)}`;
export const figure = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
/** Whether a converted figure was rounded, and so is said with "about". */
export const rounded = (q: SiteQuantity) => !!q.converted && Math.abs(q.value * q.converted.factor - q.converted.value) > 1e-6 * q.converted.value;
export const quantitiesOf = (f: SiteFact): SiteQuantity[] => (f.quantity ? [f.quantity, ...(f.more ?? [])] : []);

export const ABOUT: About[] = ['unit', 'site', 'company', 'region', 'process-in-general'];
const ABOUT_WORD: Record<About, string> = { unit: 'The plant', site: 'The surrounding site', company: 'The company', region: 'The region', 'process-in-general': 'The process in general' };
export const aboutWord = (site: ReferenceSite, about: About) => site.scopes[about] ?? ABOUT_WORD[about];

// ── the map ──────────────────────────────────────────────────────────

export const pointOf = (s: ReferenceSite, dim = false): MapPoint => ({
  id: s.id,
  kind: 'site',
  name: s.name,
  tag: s.feedstockShort,
  family: s.family,
  latitude: s.position.latitude,
  longitude: s.position.longitude,
  precision: s.position.precision,
  uncertaintyKm: s.position.uncertaintyKm,
  dim,
});

/** Kilometres between two points over a round Earth. */
export function apart(a: LatLon, b: LatLon): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.latitude - a.latitude) * rad) / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(((b.longitude - a.longitude) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

// ── search ───────────────────────────────────────────────────────────

/** Case, accents and punctuation set aside: "São Paulo" and "sao paulo" are one. */
export const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** What a site is looked for by, the likeliest first, with the word a result shows for it. */
const FIELDS: ((s: ReferenceSite) => string[])[] = [(s) => [s.name], (s) => [s.place], (s) => [s.feedstockShort], (s) => s.aliases, (s) => [familyWord(s.family), s.operator.name, ...s.terms]];
const INDEX = SITES.map((site) => ({ site, fields: FIELDS.map((of) => of(site).map((said) => ({ said, words: plain(said).split(' ') }))) }));

export interface Found {
  site: ReferenceSite;
  /** The alias or the other word that matched, where the name, place and feedstock on show hold none of the search. */
  by: string | null;
}
const EVERYDAY = new Set(['a', 'an', 'the', 'in', 'of', 'at', 'near', 'plant', 'plants', 'site', 'mill', 'facility', 'factory', 'refinery']);
/** Every word typed begins a word of the site. An empty search finds every site. */
export function find(query: string): Found[] {
  const typed = plain(query).split(' ').filter(Boolean);
  // "The Iowa corn plant" asks for Iowa and corn: every site here is a plant.
  const telling = typed.filter((w) => !EVERYDAY.has(w));
  const asked = telling.length ? telling : typed;
  if (!asked.length) return SITES.map((site) => ({ site, by: null }));
  const hit = (words: string[], q: string) => words.some((w) => w.startsWith(q));
  return INDEX.flatMap(({ site, fields }) => {
    const ranks = asked.map((q) => fields.findIndex((f) => f.some((e) => hit(e.words, q))));
    if (ranks.includes(-1)) return [];
    const rank = Math.max(...ranks);
    const by = rank < 3 ? null : fields[rank].find((e) => asked.some((q) => hit(e.words, q)))!.said;
    return [{ site, by, rank }];
  })
    .sort((a, b) => a.rank - b.rank)
    .map(({ site, by }) => ({ site, by }));
}

// ── two beside each other ────────────────────────────────────────────

/** The dates of the documents on the unit itself, the first and the last; and of all that were read, how many state none and
 *  how many stayed closed. A general report or a register of something beside the unit dates nothing said of it. */
export function evidenceSpan(site: ReferenceSite): { first: string | null; last: string | null; undated: number; closed: number; read: number } {
  const read = site.sources.filter((s) => s.readOn);
  const on = new Set(site.facts.filter((f) => f.about === 'unit').map((f) => f.source));
  const dates = read.flatMap((s) => (s.date && on.has(s.id) ? [s.date] : [])).sort();
  return { first: dates[0] ?? null, last: dates[dates.length - 1] ?? null, undated: read.filter((s) => !s.date).length, closed: site.sources.length - read.length, read: read.length };
}
/** What a fact gives of one kind of quantity. */
export interface Counted {
  fact: SiteFact;
  quantities: SiteQuantity[];
}
/** What a site can count of its own product. */
export const PRODUCTS: SiteQuantity['counts'][] = ['ethanol', 'pectin'];
const KINDS: Partial<Record<SiteQuantity['kind'], string>> = { capacity: 'capacity', production: 'made', goal: 'goal' };
const OTHER = 'Other figures';
const headOf = (q: SiteQuantity) => (PRODUCTS.includes(q.counts) && KINDS[q.kind] ? `${q.counts[0].toUpperCase()}${q.counts.slice(1)} ${KINDS[q.kind]}` : OTHER);
const HEADS = PRODUCTS.flatMap((counts) => Object.keys(KINDS).map((kind) => headOf({ counts, kind } as SiteQuantity)));
/** The quantities of two sites under the same heads, each product before the rest and the unit's own before the mill's or the
 *  company's. Each keeps what it measures; nothing is added up or ranked. */
export function quantityRows(a: ReferenceSite, b: ReferenceSite): { head: string; made: boolean; cells: [Counted[], Counted[]] }[] {
  const of = (site: ReferenceSite, head: string): Counted[] =>
    site.facts
      .map((fact) => ({ fact, quantities: quantitiesOf(fact).filter((q) => headOf(q) === head) }))
      .filter((c) => c.quantities.length)
      .sort((x, y) => ABOUT.indexOf(x.fact.about) - ABOUT.indexOf(y.fact.about));
  return [...HEADS, OTHER].map((head) => ({ head, made: head !== OTHER, cells: [of(a, head), of(b, head)] as [Counted[], Counted[]] })).filter((r) => r.cells[0].length + r.cells[1].length > 0);
}
