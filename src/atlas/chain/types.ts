// The chain round a plant (ADR-024): what is grown, gathered, made, moved and used, from the plant's own words and from the
// public record. Every figure names what it speaks of and when. The files beside this one hold it all as data, so an
// industry nobody has drawn yet is new files and no new code. The map alone reads it: none of it reaches a record or a run.
import type { Box } from '../base';
import type { SiteSource } from '../sites/types';

/** Where a statement stands between what is known and what is supposed. The plant or its owner said it, a public body or
 *  someone else on the record did, it was worked out here, it rests on an assumption, or nobody says. */
export type Mark = 'said' | 'record' | 'worked' | 'if' | 'unknown';

// ── public tables ────────────────────────────────────────────────────
/** What a file arrives with: whose it is, which edition, on what terms, and what was done to it here. */
export interface Paper {
  title: string;
  publisher: string;
  url: string;
  /** The edition or the release as its publisher names it. */
  edition: string;
  /** The day, month or year it was published, or null where nobody says. */
  released: string | null;
  readOn: string;
  terms: string;
  credit: string;
  /** The hash of the file that was read. */
  sha256: string;
  changes: string;
}
export interface Column {
  key: string;
  says: string;
  unit: string;
  /** The time it speaks of, where that is another than the table's. */
  when?: string;
}
/** One public table as read. A row speaks of one area, one plant or one way between two areas, and an empty cell is a hole its
 *  publisher left. */
export interface Table {
  paper: Paper;
  says: string;
  /** What one row speaks of: "county", "plant". */
  row: string;
  /** What of a row a distance is measured to: "the middle of the county". */
  measured?: string;
  when: string;
  good?: string;
  columns: Column[];
  rows: Row[];
  /** What an empty cell stands for, in a few words. */
  blank?: string;
  /** Something a reader should know of the whole table. */
  note?: string;
}
export interface Row {
  id: string;
  name: string;
  /** A second line of the name: the firm at a town. */
  of?: string;
  at?: [longitude: number, latitude: number];
  /** The wider area it lies in. */
  in?: string;
  /** By column, what a figure at odds with the rest of its table would come to by the rule the paper names. */
  doubt?: Record<string, number>;
  /** Left out of a sum over the table: the publisher's own total, or a rest nobody can place. */
  apart?: true;
  values: (number | null)[];
}
/** Outlines and named points of one region, cut small. Lines are packed as the map's ground is (map/ground.ts). */
export interface Areas {
  paper: Paper;
  step: number;
  areas: { id: string; name: string; at: [longitude: number, latitude: number]; rings: string[] }[];
  /** Ways across it: railways, pipelines, rivers. */
  lines?: { id: string; name: string; packed: string[] }[];
}

// ── goods and trades ─────────────────────────────────────────────────
export interface Good {
  id: string;
  name: string;
  /** Grown, taken from a crop or left over by a works, or made by one. */
  kind: 'crop' | 'part' | 'made';
  /** Codes of the Harmonized System it is traded under, six figures each. */
  hs: string[];
  /** What the code holds beside the good itself. */
  hsNote?: string;
  /** Other words a person may look for it by. */
  terms?: string[];
  /** Its code in the food statistics of the United Nations, where they count it. */
  fao?: string;
  /** The good whose customs code it shares, for one that has no code of its own. */
  like?: string;
  /** The views of the plants whose chains name it. */
  seen?: string[];
  /** What one of a unit comes to in SI, for the units its tables are counted in. */
  si?: Record<string, { value: number; unit: string }>;
}
export interface Trade {
  id: string;
  name: string;
  /** Its class in the International Standard Industrial Classification, revision 4. */
  isic: string;
}

// ── one plant's chain ────────────────────────────────────────────────
/** A sentence with its source, as the directory keeps one. */
export interface Statement {
  key: string;
  says: string;
  /** Who or what it speaks of: "Iowa", "the company", "the process in general". */
  of: string;
  quote: string;
  translated?: string;
  source: string;
  locator: string;
  /** The date of the document that says it. */
  date: string | null;
  figures?: { value: number; unit: string; asWritten: string; measures: string }[];
}
/** How a figure is shown: in which unit, by which factor from the unit it was read in, to how many decimals. */
export interface Show {
  unit: string;
  by?: number;
  digits?: number;
  /** The reason for the factor, where a prefix does not say it: "42 gallons to the barrel". */
  why?: string;
}
/** Some rows of a table: all of them, some by name, those within a distance of the plant, or those of one wider area. */
export interface Group {
  table: string;
  column?: string;
  rows?: string[];
  within?: number;
  in?: string;
  but?: string[];
  /** The largest so many. */
  top?: number;
}
export type Ref = string | Group | { is: number; says: string };
/** Arithmetic on named inputs, and nothing beyond it. */
export type Work = { sum: Ref[] } | { share: [Ref, Ref] } | { ratio: [Ref, Ref] } | { product: [Ref, Ref] } | { less: [Ref, Ref] } | { count: Group } | { apart: [Place, Place] };
export type Place = 'plant' | [longitude: number, latitude: number] | { table: string; row: string };
export type FigureDef = { says: string; show?: Show; when?: string } & (
  | { cell: [table: string, row: string, column: string] }
  /** A quantity of one of the site's own facts in the directory. */
  | { fact: string; n?: number }
  | { statement: string; n?: number }
  /** `if` is the one assumption it rests on, as its sentence says it. */
  | { work: Work; if?: string }
);
/** A sentence. `{id}` stands for a figure with its unit, `{id:n}` for its number alone. A sentence with no figure names what it
 *  rests on: a key of `statements`, or `fact:` and a key of the site's facts. */
export interface Line {
  says: string;
  rests?: string[];
  mark?: Mark;
}
/** Seen while the glass spans more than `over` kilometres, and less than `under`. */
export interface Seen {
  over?: number;
  under?: number;
}
export type ViewId = 'supply' | 'industry' | 'markets' | 'water';
export type Layer = Seen & (
  /** `each` colours by the month chosen in the view, a column of the table for each, and `{month}` in the key is its name.
   *  `drawn` is the ink of water drawn, and `nameless` writes the number alone where a row's name is a code. */
  | { as: 'areas'; areas: string; table: string; column: string; each?: true; ink?: 'drawn'; nameless?: true; show: Show; steps: number[]; key: string }
  | { as: 'outline'; areas: string; only?: string[]; says?: string }
  | { as: 'lines'; areas: string; key: string }
  | { as: 'rings'; km: number[]; sums?: { figures: string[] }; key?: string }
  /** `plain` where the table counts its rows and gives none a size. */
  | { as: 'dots'; table: string; column: string; show: Show; key: string; own?: string; plain?: true }
  /** From one area to others, as wide as their figures. */
  | { as: 'bands'; table: string; column: string; from: { name: string; at: [number, number] }; show: Show; key: string }
  /** A ring at each area, its size by the figure. */
  | { as: 'rounds'; table: string; column: string; show: Show; key: string; rows?: string[] }
  /** From one country to another, each as wide as its figure. A row's name in the table ends in both. */
  | { as: 'ways'; table: string; column: string; show: Show; key: string; rows: string[] }
  /** Places a statement names. */
  | { as: 'places'; ink?: 'grown'; statement: string; what: string; places: { name: string; at: [number, number]; note?: string }[]; key: string }
);
export interface YearRow {
  name: string;
  spans: { from: string; to: string; most?: [string, string] }[];
  rests: string[];
}
export type Part =
  | { as: 'lines'; head: string; note?: string; lines: Line[] }
  | { as: 'stats'; head: string; note?: string; stats: { figure: string; under: string }[] }
  | { as: 'bars'; head: string; note?: string; rows: Group & { column: string }; show: Show; fold?: number }
  /** Bars of figures that each have a source of their own, in one unit. */
  | { as: 'said'; head: string; note?: string; bars: { figure: string; label: string }[] }
  | { as: 'series'; head: string; note?: string; rows: Group & { column: string }; show: Show }
  | { as: 'split'; head: string; note?: string; whole: string; slices: { figure: string; label: string }[] }
  /** One row a good, one column a table: what a country grew, sent and brought in. */
  | { as: 'ledger'; head: string; note?: string; columns: { table: string; label: string }[]; row: string; goods: string[]; fold?: number }
  /** What each customs code of a good holds, in its publisher's words. */
  | { as: 'codes'; head: string; table: string; good: string; note?: string }
  | { as: 'leads'; head: string; note?: string; leads: Lead[]; fold?: number }
  /** Twelve months of one row, each pressed to colour the map by it. `says` holds {month} and {drawn}. */
  | { as: 'months'; head: string; note?: string; table: string; row: string; says: string; year?: YearRow[] }
  /** What the library's general model draws, read from its sheet as it stands: its own flows in its own colour. */
  | { as: 'model'; head: string; note?: string; says: string; streams: { id: string; says: string }[] }
  | { as: 'steps'; head: string; note?: string; steps: { trade: string; name: string; lines: Line[] }[]; year?: YearRow[]; /** Where and when the twelve months are of. */ yearOf?: string };
/** A way to another page of the map. */
export interface Lead {
  to: string;
  label: string;
  note?: string;
}
export type Opens = { km: number } | { box: Box };
export interface View {
  id: ViewId;
  title: string;
  /** The ground it opens on: so many km across round the plant, or a box. */
  opens: Opens;
  layers: Layer[];
  parts: Part[];
  tabs?: { id: string; label: string; title: string; opens?: Opens; layers: Layer[]; parts: Part[] }[];
  /** The month a view that goes by the month opens on: "m05". */
  month?: string;
  /** One line of the tour, for a plant. */
  tour?: Line;
}
export interface Unknown {
  id: string;
  asks: string;
  settles: string;
  views: ViewId[];
}
export interface Differ {
  id: string;
  says: string;
  sides: { figure: string; who: string }[];
  views: ViewId[];
}
export interface Chain {
  site: string;
  edition: string;
  sources: SiteSource[];
  statements: Statement[];
  figures: Record<string, FigureDef>;
  /** Three answers on the plant's card. */
  card: { in: Line[]; made: Line[]; out: Line[] };
  views: View[];
  unknown: Unknown[];
  differ: Differ[];
}
