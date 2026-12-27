// A case as it stood on a day: what had been published by then, and what is held back until a person asks for it. Pure, so the
// page, the map and the checks hold the same things back.
import type { ReferenceSite, SiteSource } from '../sites/types';
import type { Line, Part, Table, YearRow } from './types';
import type { Book } from './work';

/** A page without a date can be shown to have stood on no day before the one it was read on, so it is held back and named apart. */
export type Stands = 'out' | 'later' | 'undated';
export interface Dated {
  since: string | null;
  undated: boolean;
}
/** The last day a date can mean: a document of 2025 may have come out on its last day. */
export function endOf(date: string): string {
  if (date.length === 4) return `${date}-12-31`;
  if (date.length > 7) return date;
  const [y, m] = date.split('-').map(Number);
  return `${date}-${new Date(Date.UTC(y, m, 0)).getUTCDate()}`;
}
export const stands = (x: Dated, day: string | null): Stands => (!day ? 'out' : x.since && endOf(x.since) > day ? 'later' : x.undated ? 'undated' : 'out');
export const dateOf = (date: string | null): Dated => ({ since: date, undated: date === null });
const paperOf = (t: Table): Dated => dateOf(t.paper.released);

export interface Kept<T> {
  shown: T;
  later: number;
  undated: number;
}
/** Those of a list that had come out by the day, and how many had not. */
export function sift<T>(all: T[], of: (x: T) => Dated, day: string | null): Kept<T[]> {
  const out: Kept<T[]> = { shown: [], later: 0, undated: 0 };
  for (const x of all) {
    const s = stands(of(x), day);
    if (s === 'out') out.shown.push(x);
    else out[s]++;
  }
  return out;
}
/** Later wins over undated, for things that stand or fall together. */
const worst = (all: Dated[], day: string): Stands => {
  const each = all.map((x) => stands(x, day));
  return each.includes('later') ? 'later' : each.includes('undated') ? 'undated' : 'out';
};

/** One part of a view as of a day. A table is held back whole, and a list keeps what had come out. */
export function partAsOf(book: Book, part: Part, day: string | null): Kept<Part | null> {
  const all: Kept<Part | null> = { shown: part, later: 0, undated: 0 };
  if (!day) return all;
  const line = (l: Line): Dated => book.line(l);
  const figure = (id: string): Dated => book.figure(id);
  const rests = (r: YearRow): Dated => ({ since: r.rests.reduce<string | null>((a, k) => latest(a, book.rest(k).read.date), null), undated: r.rests.some((k) => book.rest(k).read.date === null) });
  const whole = (of: Dated[]): Kept<Part | null> => {
    const s = worst(of, day);
    return s === 'out' ? all : { shown: null, later: s === 'later' ? 1 : 0, undated: s === 'undated' ? 1 : 0 };
  };
  const some = <T>(from: T[], of: (x: T) => Dated, make: (left: T[]) => Part): Kept<Part | null> => {
    const k = sift(from, of, day);
    return { ...k, shown: k.shown.length ? make(k.shown) : null };
  };
  if (part.as === 'lines') return some(part.lines, line, (lines) => ({ ...part, lines }));
  if (part.as === 'stats') return some(part.stats, (s) => figure(s.figure), (stats) => ({ ...part, stats }));
  if (part.as === 'said') return some(part.bars, (b) => figure(b.figure), (bars) => ({ ...part, bars }));
  if (part.as === 'split') return whole([part.whole, ...part.slices.map((s) => s.figure)].map(figure));
  if (part.as === 'bars' || part.as === 'series') return whole([paperOf(book.table(part.rows.table))]);
  if (part.as === 'ledger') return whole(part.columns.map((c) => paperOf(book.table(c.table))));
  if (part.as === 'codes') return whole([paperOf(book.table(part.table))]);
  if (part.as === 'months') return whole([paperOf(book.table(part.table)), ...(part.year ?? []).map(rests)]);
  if (part.as === 'steps') {
    const out: Kept<Part | null> = { shown: null, later: 0, undated: 0 };
    const add = <T,>(k: Kept<T[]>): T[] => ((out.later += k.later), (out.undated += k.undated), k.shown);
    const steps = part.steps.map((s) => ({ ...s, lines: add(sift(s.lines, line, day)) })).filter((s) => s.lines.length);
    const year = part.year && add(sift(part.year, rests, day));
    if (steps.length) out.shown = { ...part, steps, year: year?.length ? year : undefined };
    return out;
  }
  return all;
}
export const latest = (a: string | null, b: string | null): string | null => (a === null ? b : b === null ? a : endOf(a) >= endOf(b) ? a : b);

/** Every document a case rests on, the oldest first and the undated last. */
export interface Document {
  title: string;
  publisher: string;
  date: string | null;
}
export function documentsOf(site: Pick<ReferenceSite, 'sources'>, book?: Book | null): Document[] {
  const words = (s: SiteSource): Document => ({ title: s.title, publisher: s.publisher, date: s.date });
  const all = [...site.sources.map(words), ...(book?.chain.sources ?? []).map(words)];
  // Two tables read from one release are one document.
  for (const { paper } of book?.papers() ?? []) if (!all.some((d) => d.title === paper.title && d.date === paper.released)) all.push({ title: paper.title, publisher: paper.publisher, date: paper.released });
  return all.sort((a, b) => (a.date === null ? 1 : b.date === null ? -1 : endOf(a.date).localeCompare(endOf(b.date))));
}
