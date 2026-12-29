// How the drawing sets its words: a name broken into lines short enough to stand whole, and the room those lines take.
import type { SheetStream } from '@/lib/sheet';

/** The width of a character at size 1, in the drawing's sans at 12 px and in its mono at 12 px. */
export const CHAR = 6.5;
export const MONO = 7.3;
/** The advance of a character in the drawing's sans, in its own size, where it is far from the rest. A figure is always 0.6. */
const WIDE: Record<string, number> = { ' ': 0.24, '.': 0.3, ',': 0.3, ':': 0.32, '’': 0.29, '/': 0.44, '(': 0.34, ')': 0.34, '°': 0.47, '²': 0.35, '³': 0.35, '-': 0.4, '→': 1, '▲': 1, '▼': 1, '%': 0.96, i: 0.28, j: 0.28, l: 0.3, f: 0.35, t: 0.38, r: 0.4, s: 0.5, c: 0.52, m: 0.89, w: 0.82, I: 0.43, M: 0.82, W: 0.95 };
/** How wide a line of the drawing's sans is at 12 px. */
export const sansWidth = (text: string): number => 12 * [...text].reduce((n, c) => n + (WIDE[c] ?? (/[A-Z]/.test(c) ? 0.67 : 0.6)), 0);
/** The characters a reading under a name may take, its unit with it. */
export const READING = 11;
/** From one line of a name to the next. */
export const LEADING = 13.5;
/** From a unit's drawing to its tag, clear of the brackets round a selection, and the tag's own height. */
export const TAG_GAP = 12;
export const TAG_H = 20;

/** Cut in the middle, so two long names that begin alike still differ. */
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, Math.ceil(n * 0.6))}…${s.slice(1 - Math.floor(n * 0.4))}` : s);

/** A text in one line when it is short, else in as few as hold it, up to `most`, broken where they come out most even: at a space, or after a hyphen or an underscore. */
export function wrap(text: string, line: number, most = 2): string[] {
  if (text.length <= line) return [text];
  const longest = (lines: string[]) => Math.max(...lines.map((l) => l.length));
  const into = (t: string, n: number): string[] => {
    if (n === 1) return [t];
    const breaks = [...t].flatMap((c, i) => (c === ' ' ? [[i, i + 1]] : c === '-' || c === '_' ? [[i + 1, i + 1]] : []));
    return breaks.map(([a, b]) => [t.slice(0, a), ...into(t.slice(b), n - 1)]).reduce((x, y) => (longest(y) < longest(x) ? y : x), [t]);
  };
  for (let n = 2; n < most; n++) {
    const lines = into(text, n);
    if (longest(lines) <= line) return lines;
  }
  return into(text, most);
}

/** A stream's name for the end of its pipe. */
export const endLines = (s: SheetStream): string[] => wrap((s.name || s.id || s.key).replace(/_/g, ' '), 14).map((l) => clip(l, 24));

/** The words of an off-sheet link: its stream's name as the record writes it, and the area at its other end. */
export const linkLines = (s: SheetStream, area: string, side: 'in' | 'out') => ({
  lines: wrap(s.id || s.key, 13).map((l) => clip(l, 18)),
  leads: wrap(`${side === 'in' ? 'from' : 'to'} ${area}`, 13),
});
/** The size of a link's pennant at text scale `t`, and of the area's name under it. */
export const linkSize = (lines: string[], leads: string[], t: number) => ({
  w: Math.max(Math.max(...lines.map((l) => l.length)) * MONO + 27, Math.max(...leads.map((l) => l.length)) * CHAR + 2) * t,
  h: Math.max(30, (18 + (lines.length - 1) * LEADING) * t),
  foot: (leads.length * LEADING + 2) * t,
});

/** The room an end's lines take alongside its dot at text scale `t`. */
export const endWidth = (lines: string[], t: number): number => Math.max(46, Math.max(...lines.map((l) => l.length)) * CHAR * t + 18);

/** What a loop's lines depend on, the fullest first. */
export const NOTES = ['Lines inferred from recorded duties. The file lists no pipes.', 'Lines inferred from duties. No pipes recorded.', 'Lines inferred from duties.'];
