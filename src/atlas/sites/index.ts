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

/** What an address and a study keep for the place's evidence, which stands beside the facts. */
export const POSITION = 'position';
export const factOf = (site: ReferenceSite, key: string): SiteFact | null => site.facts.find((f) => f.key === key) ?? null;
export const sourceOf = (site: ReferenceSite, id: string): SiteSource | null => site.sources.find((s) => s.id === id) ?? null;

// ── words ────────────────────────────────────────────────────────────

export const FAMILIES: { id: ReferenceSite['family']; label: string; says: string }[] = [
  { id: 'grain', label: 'Grain', says: 'Ethanol from the starch in grain' },
  { id: 'cellulosic', label: 'Cellulosic', says: 'Ethanol from straw, stalks and other fibre' },
  { id: 'molasses', label: 'Molasses', says: 'Ethanol from the molasses left by sugar making' },
];
export const familyWord = (f: Family) => `${FAMILIES.find((x) => x.id === f)?.label ?? 'Your study'} ethanol`;

const EXACT: Record<Precision, string> = {
  entrance: 'Plant entrance',
  'facility point': 'Reported facility point',
  'approximate locality': 'Approximate locality',
  vicinity: 'Plant vicinity',
  assumed: 'Assumed by you',
};
/** How exact a point is, in a few words: what it marks, and the circle round it. */
export function howExact({ position }: Pick<ReferenceSite, 'position'>): string {
  const within = position.uncertaintyKm === null ? 'how exact is unknown' : `within about ${distance(position.uncertaintyKm)}`;
  return `${EXACT[position.precision]}, ${within}`;
}
export const distance = (km: number) => (km < 1 ? `${Math.round(km * 100) * 10} m` : `${km < 10 ? km.toFixed(1).replace(/\.0$/, '') : Math.round(km)} km`);

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** A year, a month or a day as a person writes it. A date nobody states is said. */
export function dateWord(date: string | null): string {
  if (!date) return 'no date stated';
  const [y, m, d] = date.split('-').map(Number);
  return [d, m ? MONTHS[m - 1] : null, y].filter(Boolean).join(' ');
}

export const KINDS: Record<SiteQuantity['kind'], string> = {
  capacity: 'Capacity',
  production: 'Made',
  goal: 'Stated goal',
  'feed-rate': 'Feedstock used',
  purchase: 'Feedstock bought',
  area: 'Area',
  score: 'Score',
  other: 'Other',
};
export const figure = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
/** Whether a converted figure was rounded, and so is said with "about". */
export const rounded = (q: SiteQuantity) => !!q.converted && Math.abs(q.value * q.converted.factor - q.converted.value) > 1e-6 * q.converted.value;
export const quantitiesOf = (f: SiteFact): SiteQuantity[] => (f.quantity ? [f.quantity, ...(f.more ?? [])] : []);

export const ABOUT: About[] = ['unit', 'site', 'company', 'region', 'process-in-general'];
const ABOUT_WORD: Record<About, string> = { unit: 'The ethanol unit', site: 'The site round it', company: 'The company', region: 'The region', 'process-in-general': 'The process in general' };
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
/** Every word typed begins a word of the site. An empty search finds every site. */
export function find(query: string): Found[] {
  const asked = plain(query).split(' ').filter(Boolean);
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

/** What the documents of a site span: the first and the last date stated, how many state none, and how many stayed closed. */
export function evidenceSpan(site: ReferenceSite): { first: string | null; last: string | null; undated: number; closed: number; read: number } {
  const read = site.sources.filter((s) => s.readOn);
  const dates = read.flatMap((s) => (s.date ? [s.date] : [])).sort();
  return { first: dates[0] ?? null, last: dates[dates.length - 1] ?? null, undated: read.length - dates.length, closed: site.sources.length - read.length, read: read.length };
}
export interface Counted {
  fact: SiteFact;
  quantity: SiteQuantity;
}
/** The quantities of two sites under the same heads. Each keeps what it measures; nothing is added up or ranked. */
export function quantityRows(a: ReferenceSite, b: ReferenceSite): { kind: SiteQuantity['kind']; cells: [Counted[], Counted[]] }[] {
  const of = (site: ReferenceSite, kind: SiteQuantity['kind']) => site.facts.flatMap((fact) => quantitiesOf(fact).filter((q) => q.kind === kind).map((quantity) => ({ fact, quantity })));
  return (Object.keys(KINDS) as SiteQuantity['kind'][]).map((kind) => ({ kind, cells: [of(a, kind), of(b, kind)] as [Counted[], Counted[]] })).filter((r) => r.cells[0].length + r.cells[1].length > 0);
}
