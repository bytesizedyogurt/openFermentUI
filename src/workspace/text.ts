// How the drawing sets its words: a name broken into lines short enough to stand whole, and the room those lines take.
import type { SheetStream } from '@/lib/sheet';

/** The width of a character at size 1, in the drawing's sans at 12 px and in its mono at 12 px. */
export const CHAR = 6.5;
export const MONO = 7.3;
/** The characters a reading under a name may take, its unit with it. */
export const READING = 11;
/** From one line of a name to the next. */
export const LEADING = 13.5;

/** Cut in the middle, so two long names that begin alike still differ. */
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, Math.ceil(n * 0.6))}…${s.slice(1 - Math.floor(n * 0.4))}` : s);

/** A text in one line when it is short, else in two broken where they come out most even. */
export function wrap(text: string, line: number): string[] {
  if (text.length <= line) return [text];
  const breaks = [...text].flatMap((c, i) => (c === ' ' ? [[i, i + 1]] : c === '-' ? [[i + 1, i + 1]] : []));
  if (!breaks.length) return [text];
  const longer = ([a, b]: number[]) => Math.max(a, text.length - b);
  const [a, b] = breaks.reduce((x, y) => (longer(y) < longer(x) ? y : x));
  return [text.slice(0, a), text.slice(b)];
}

/** A stream's name for the end of its pipe. */
export const endLines = (s: SheetStream): string[] => wrap((s.name || s.id || s.key).replace(/_/g, ' '), 14).map((l) => clip(l, 24));

/** The room an end's lines take beside its dot at text scale `t`. */
export const endWidth = (lines: string[], t: number): number => Math.max(46, Math.max(...lines.map((l) => l.length)) * CHAR * t + 18);
