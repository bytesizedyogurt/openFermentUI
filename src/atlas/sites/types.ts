// The directory of reference sites (ADR-021): five public places, curated by hand from public documents, read-only, and
// shipped with the application by the owner's decision. Everything here is said by a source and carries it. A run reads
// none of it, and a study keeps the edition it was started from.
import type { components } from '@/api/types.gen';
import type { Family, LatLon, Precision } from '../contract';

type S = components['schemas'];

export interface SiteSource {
  id: string;
  title: string;
  publisher: string;
  url: string;
  /** As the document gives it, a year, a month or a day; null where it gives none. */
  date: string | null;
  /** Its date is the day a page was published or updated. What the page says may be older. */
  stamp?: true;
  kind: 'operator' | 'regulator' | 'government' | 'certifier' | 'thesis' | 'other';
  /** When it was read for this edition; null for one that could not be opened. */
  readOn: string | null;
  /** What a reader should know of the document: what its date stands for, or why it stayed closed. */
  note?: string;
}
/** How far a statement has been checked for this edition. */
export type Review = 'read in the document' | 'supplied lead, document unreachable';
/** What a statement is about: the unit that makes the product, or the wider mill, refinery or complex, or the company. */
export type About = 'unit' | 'site' | 'company' | 'region' | 'process-in-general';
export interface SiteQuantity {
  /** Capacity, production, a goal, a purchase and a rate of feed are different quantities. */
  kind: 'capacity' | 'production' | 'goal' | 'feed-rate' | 'purchase' | 'area' | 'score' | 'other';
  /** What is counted. A product is set beside the same product, and the rest stands apart. */
  counts: 'ethanol' | 'pectin' | 'feedstock' | 'power';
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
  /** For a statement of how the unit stood or ran: the same in one short sentence, with when. */
  state?: string;
  /** The footing of the statement, where that matters: a goal, a permit, a sworn statement. */
  footing?: string;
  /** The source's words, in its own language where that is another. Empty for a lead nobody has read. */
  quote: string;
  /** The same words in English, where the source speaks another language. */
  translated?: string;
  source: string;
  locator: string;
  /** The date of the document that makes the statement, a year, a month or a day; null for unknown, which is said. When
   *  an event was stands in `says`. */
  date: string | null;
  /** Why that date is another than its source's: a permit inside a report, the day of a visit. */
  datedBy?: string;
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
/** The job an element of a process does, in the one list a library model's units are sorted into too (engine/sheet_jobs.py),
 *  and one the library has no plant for: drawing a product out of its feedstock with acid or a solvent. */
export type Job = S['LibraryPreview']['jobs'][string] | 'extract';
/** One element of the diagram: what goes in, what is done to it, what comes out. It opens the facts it names. */
export interface PathwayStep {
  id: string;
  role: 'source' | 'step' | 'product' | 'aside';
  label: string;
  words: string;
  facts: string[];
  /** The job it does. A tag of the directory's own, so that a model's units can stand beside it. */
  does: Job;
  /** The open questions that concern it, by their place in the site's list. One that no element names is about the whole plant. */
  asks?: number[];
  /** For an aside: which way it goes, and the step it joins or leaves. With no step it serves the plant as a whole. */
  beside?: { step?: string; way: 'in' | 'out' };
}
/** A place a statement names. The map's ground has it by the name in `onGround`; `note` says where the dot stands and why,
 *  wherever that is openFerment's own choice. */
export interface ReachPlace extends LatLon {
  name: string;
  kind: 'continent' | 'country' | 'state' | 'district' | 'town' | 'port' | 'mill';
  onGround?: string;
  note?: string;
}
/** What the map draws for one statement of where things come from or go to (ADR-023). A shape is as wide as the words: a
 *  named place, the stretch between one and the plant, or nothing at all where the statement names no place. */
export interface Reach {
  id: string;
  way: 'in' | 'out';
  /** What travels: "corn", "ethanol", "dunder". */
  what: string;
  /** The statement that says so: a key of `facts`. */
  fact: string;
  short: string;
  draw: { as: 'places'; places: ReachPlace[]; via?: ReachPlace } | { as: 'between'; places: ReachPlace[] } | { as: 'words' };
  by?: ('road' | 'rail' | 'sea' | 'pipe' | 'belt')[];
  /** The time the statement tells of, where that is over or was one day's report. */
  past?: string;
}
/** The plant of the BioSTEAM library that stands beside a site, and how near it comes. The choice and its words are openFerment's
 *  own judgement: no source makes either, and the model describes no facility. */
export interface BesideModel {
  /** The library's own name for that plant. */
  library: string;
  /** What it is, as the band over the drawing says it. */
  name: string;
  /** How near it comes, in a few words, and why. */
  fit: string;
  why: string;
  /** The jobs that stand under a step, where the step's own word leaves them open. */
  under?: Record<string, Job[]>;
}
/** Another published coordinate for the same place, or for one its documents name. */
export interface OtherPoint extends LatLon {
  asWritten: string;
  pointIs: string;
  source: string;
  locator: string;
  review: Review;
}
/** One side of a difference: a fact of the site, another published point by its source, or what one more document says. The
 *  last stays here, out of the facts, so its figure enters no comparison. Words or a place nobody kept are null, and said. */
export type Side = { fact: string } | { point: string } | { source: string; says: string; locator: string | null; quote: string | null };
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
  /** The facts those two lines rest on. */
  rests: { feedstock: string[]; route: string[] };
  summary: string;
  /** What the unit and the things round it are called, over the facts about each. */
  scopes: Partial<Record<About, string>>;
  /** The question the case page answers, its answer in a few sentences, and what stays open. */
  question: string;
  answer: Drawn[];
  sideBySide?: SideBySide;
  open: string[];
  /** Where two documents say different things. */
  differ: { says: string; sides: Side[] }[];
  nextQuestion: string;
  pathway: PathwayStep[];
  /** Where its feedstock comes from and where its products go, as far as its documents say. */
  reach: Reach[];
  /** The library's plant beside it. Left out where the library makes nothing of the kind. */
  model?: BesideModel;
  facts: SiteFact[];
  sources: SiteSource[];
}
export interface Directory {
  /** The day it was made, with .2 and on for another of the same day. Raised with every change to a record; a study keeps
   *  the one it was started from. */
  edition: string;
  sites: ReferenceSite[];
}
