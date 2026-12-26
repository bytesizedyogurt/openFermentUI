// The directory of reference sites (ADR-021): four public places, curated by hand from public documents, read-only, and
// shipped with the application by the owner's decision. Everything here is said by a source and carries it. A run reads
// none of it, and a study keeps the edition it was started from.
import type { Family, LatLon, Precision } from '../contract';

export interface SiteSource {
  id: string;
  title: string;
  publisher: string;
  url: string;
  /** As the document gives it, a year, a month or a day; null where it gives none. */
  date: string | null;
  kind: 'operator' | 'regulator' | 'government' | 'certifier' | 'thesis' | 'other';
  /** When it was read for this edition; null for one that could not be opened. */
  readOn: string | null;
  /** What a reader should know of the document: what its date stands for, or why it stayed closed. */
  note?: string;
}
/** How far a statement has been checked for this edition. */
export type Review = 'read in the document' | 'supplied lead, document unreachable';
/** What a statement is about: the ethanol unit, or the wider mill, refinery or complex, or the company. */
export type About = 'unit' | 'site' | 'company' | 'region' | 'process-in-general';
export interface SiteQuantity {
  /** Capacity, production, a goal, a purchase and a rate of feed are different quantities. */
  kind: 'capacity' | 'production' | 'goal' | 'feed-rate' | 'purchase' | 'area' | 'score' | 'other';
  /** What it is a quantity of, with the period and the footing its source gives. */
  measures: string;
  value: number;
  unit: string;
  asWritten: string;
  /** The same in SI, worked out by a fixed factor and rounded to the figures the source gives. */
  converted?: { value: number; unit: string; factor: number };
}
export interface SiteFact {
  key: string;
  /** Two or three words that name it in a list. */
  label: string;
  says: string;
  about: About;
  /** The footing of the statement, where that matters: a goal, a permit, a sworn statement. */
  footing?: string;
  /** The source's words, in its own language where that is another. Empty for a lead nobody has read. */
  quote: string;
  /** The same words in English, where the source speaks another language. */
  translated?: string;
  source: string;
  locator: string;
  /** The date the statement carries, a year, a month or a day; null for unknown, which is said. */
  date: string | null;
  review: Review;
  quantity?: SiteQuantity;
  /** A second quantity in the same sentence. */
  more?: SiteQuantity[];
}
/** A statement drawn from the facts it names. `position` names the evidence for the point. */
export interface Drawn {
  head?: string;
  says: string;
  facts: string[];
}
/** One element of the diagram: what goes in, what is done to it, what comes out. It opens the facts it names. */
export interface PathwayStep {
  id: string;
  role: 'source' | 'step' | 'product' | 'aside';
  label: string;
  words: string;
  facts: string[];
  /** For an aside: the step it joins or leaves, and which. */
  beside?: { step: string; way: 'in' | 'out' };
}
/** Another published coordinate for the same place, or for one its documents name. */
export interface OtherPoint extends LatLon {
  asWritten: string;
  pointIs: string;
  source: string;
  locator: string;
  review: Review;
}
/** Two things set side by side, row by row. */
export interface SideBySide {
  heads: [string, string];
  rows: { label: string; cells: [Drawn, Drawn] }[];
}
export interface ReferenceSite {
  id: string;
  name: string;
  aliases: string[];
  /** Other words a person may look for it by. */
  terms: string[];
  /** Locality, region, country: as a person would say it. */
  place: string;
  country: string;
  position: LatLon & {
    datum: string | null;
    asWritten: string;
    pointIs: string;
    precision: Precision;
    uncertaintyKm: number | null;
    uncertaintyWhy: string;
    quote: string;
    translated?: string;
    source: string;
    locator: string;
    review: Review;
    others: OtherPoint[];
  };
  operator: { name: string; asOf: string | null; source: string };
  feedstock: string;
  /** Short enough for a label on the map. */
  feedstockShort: string;
  family: Exclude<Family, 'study'>;
  route: string;
  summary: string;
  /** What the unit and the things round it are called, over the facts about each. */
  scopes: Partial<Record<About, string>>;
  /** The question the case page answers, its answer in a few sentences, and what stays open. */
  question: string;
  answer: Drawn[];
  sideBySide?: SideBySide;
  open: string[];
  /** Where two documents say different things. */
  differ: { says: string; sources: string[] }[];
  nextQuestion: string;
  pathway: PathwayStep[];
  facts: SiteFact[];
  sources: SiteSource[];
}
export interface Directory {
  /** Raised with every change to a record; a study keeps the one it was started from. */
  edition: string;
  sites: ReferenceSite[];
}
