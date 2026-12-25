// The words the stage, its ruler and its panel share.
import type { ScaleStanding, ScaleStop } from '@/lib/scales';
import { wide } from './inward/ink';
import { lengthWords } from './ladder';

export const STANDING: Record<ScaleStanding, string> = {
  record: 'This project’s record',
  context: 'Context a person kept',
  reference: 'General reference, independent of this project',
  representative: 'Typical structure, no specimen',
};
/** The pictures that are no record of this project keep a hatched border. */
export const isGeneral = (s: ScaleStanding) => s === 'reference' || s === 'representative';

export const across = (metres: number) => `${lengthWords(metres)} across`;

/** Words whole where the drawing has room for them, else as many of their letters as fit. */
export function cutToFit(text: string, size: number, room: number): string {
  if (wide(text, size) <= room) return text;
  let cut = text;
  while (cut && wide(`${cut}…`, size) > room) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

/** What a person hears of the glass: its width, the size picked, and how fine the source is. */
export function heard(stop: ScaleStop, span: number | null, picked: string | null): string {
  if (span === null) return `${stop.label}. ${STANDING[stop.standing]}. Schematic: it shows magnification only.`;
  const f = stop.features.find((x) => x.key === picked);
  return [
    `${stop.label}. ${STANDING[stop.standing]}.`,
    `${across(span)}.`,
    f ? `${f.label} ${lengthWords(f.metres, 4)}.` : null,
    stop.resolution ? stop.resolution.words : null,
  ]
    .filter(Boolean)
    .join(' ');
}
