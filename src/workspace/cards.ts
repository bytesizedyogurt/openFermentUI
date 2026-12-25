// A reading as the drawing sets it over a unit: one line, or two where the second says what the first comes to, such as
// what both runs of a comparison have and how far apart they stand.
import type { Box } from './layout';
import type { Badge } from './lens';
import { sansWidth } from './text';

/** A part of a line: `quiet` for what is there to be compared with, `violet` for what a person asked about. */
export interface Span {
  text: string;
  as?: 'quiet' | 'violet';
}
export interface Card {
  rows: Span[][];
  /** `diff` for a difference between two runs, `set` for an input that two runs were given differently, `lead` for the
   *  value being traced, `asked` for a reading that stands with it. */
  look: 'in' | 'out' | 'plain' | 'quiet' | 'diff' | 'set' | 'lead' | 'asked';
  /** A part of a whole, as a bar under it. */
  share?: number;
}
/** A card where it stands. */
export interface Placed {
  card: Card;
  box: Box;
}

const wide = (row: Span[]) => sansWidth(row.map((x) => x.text).join(''));

/** The room a card takes at text scale `s`. */
export const cardSize = (card: Card, s: number) => ({ w: (Math.max(...card.rows.map(wide)) + 11) * s, h: (6 + 15 * card.rows.length + (card.share === undefined ? 0 : 6)) * s });

/** A card with its middle at `x` and its foot at `foot`. */
export function cardAt(card: Card, x: number, foot: number, s: number): Placed {
  const { w, h } = cardSize(card, s);
  return { card, box: { x: x - w / 2, y: foot - h, w, h } };
}

const LOOK: Record<Badge['tone'], Card['look']> = { in: 'in', out: 'out', plain: 'plain', quiet: 'quiet', person: 'plain', measured: 'plain', estimate: 'plain', package: 'quiet', missing: 'quiet' };

/** A badge's words in one line. */
export const inWords = (b: Badge) => `${b.mark ? `${b.mark} ` : ''}${b.text}`;
export const reading = (b: Badge): Card => ({ rows: [[{ text: inWords(b) }]], look: LOOK[b.tone], ...(b.share === undefined ? {} : { share: b.share }) });

/** The ways to write a difference, the fullest first: both readings with the change under them, the change, and the
 *  change without its unit. `side` is the run on the sheet, whose own reading stands out; the direction is always from
 *  the baseline to the alternative. A change of heat says which way the heat goes while there is room for it. */
export function differences(d: Badge, side: 'base' | 'other' | null): Card[] {
  const alone: Card = { rows: [[{ text: inWords(d) }]], look: 'diff' };
  if (!d.pair) return [alone];
  const { from, to, bare, of } = d.pair;
  const as = (mine: 'base' | 'other'): Span['as'] => (side && side !== mine ? 'quiet' : undefined);
  const both: Span[] = from === to ? [{ text: to }] : [{ text: from, as: as('base') }, { text: ' → ', as: 'quiet' }, { text: to, as: as('other') }];
  const whole = `${inWords(d)}${of ? ` ${of}` : ''}`;
  return [{ rows: [both, [{ text: whole, as: 'violet' }]], look: 'diff' }, ...(of ? [{ rows: [[{ text: whole }]], look: 'diff' as const }] : []), alone, ...(of ? [] : [{ rows: [[{ text: bare }]], look: 'diff' as const }])];
}

/** What two runs were given differently at one place, the first of them written out. */
export const givenHere = (texts: string[]): Card => ({ rows: [[{ text: `${texts[0]}${texts.length > 1 ? `, ${texts.length - 1} more` : ''}` }]], look: 'set' });
