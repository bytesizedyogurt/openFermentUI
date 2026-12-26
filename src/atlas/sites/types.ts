// The directory of reference sites (ADR-021): four public places, curated by hand from public documents, read-only, and
// shipped with the application by the owner's decision. Everything here is said by a source and carries it. A run reads
// none of it, and a study keeps the edition it was started from.
import type { Family, LatLon, Precision } from '../contract';

export interface SiteSource {
  id: string;
  title: string;
  publisher: string;
  url: string;
  /** As the document gives it; null where it gives none. */
  date: string | null;
  kind: 'operator' | 'regulator' | 'government' | 'certifier' | 'thesis' | 'other';
  /** When it was read for this edition; null for one that could not be opened. */
  readOn: string | null;
}
/** How far a statement has been checked for this edition. */
export type Review = 'read in the document' | 'supplied lead, document unreachable';
export interface SiteFact {
  key: string;
  says: string;
  /** What the statement is about: the ethanol unit, or the wider mill, refinery or complex, or the company. */
  about: 'unit' | 'site' | 'company' | 'region' | 'process-in-general';
  /** The source's words, in its own language where that is another. Empty for a lead nobody has read. */
  quote: string;
  source: string;
  locator: string;
  /** The date the statement carries; null for unknown, which is said. */
  date: string | null;
  review: Review;
  quantity?: {
    /** Capacity, production and a rate of feed are different quantities. */
    kind: 'capacity' | 'production' | 'feed-rate' | 'area' | 'score' | 'other';
    value: number;
    unit: string;
    asWritten: string;
    /** The same in SI, worked out by a fixed factor. */
    converted?: { value: number; unit: string };
  };
}
/** One element of the diagram: what goes in, what is done to it, what comes out. It opens the facts it names. */
export interface PathwayStep {
  id: string;
  role: 'source' | 'step' | 'product' | 'aside';
  label: string;
  words: string;
  facts: string[];
}
export interface ReferenceSite {
  id: string;
  name: string;
  aliases: string[];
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
    source: string;
    locator: string;
    review: Review;
  };
  operator: { name: string; asOf: string | null; source: string };
  feedstock: string;
  /** Short enough for a label on the map. */
  feedstockShort: string;
  family: Exclude<Family, 'study'>;
  route: string;
  summary: string;
  /** The question the case page answers, its answer in a few sentences, and what stays open. */
  question: string;
  answer: string[];
  open: string[];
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
