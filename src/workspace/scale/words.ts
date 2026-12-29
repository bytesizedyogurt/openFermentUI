// The words the stage, its ruler and its panel share.
import type { ScaleStanding, ScaleStop } from '@/lib/scales';
import { wide } from './inward/ink';
import { num } from '../format';
import { useSheet } from '../state';
import { lengthWords } from './ladder';

const STANDING: Record<ScaleStanding, string> = {
  record: 'This project’s record',
  context: 'Site data added to this project',
  reference: 'General reference, independent of this project',
  representative: 'Typical structure (general reference)',
};
/** Whose the picture is. A record of the setting says whether somebody verified it, on the glass and in the panel, and a
 *  file nobody here ran is named as the file it is. */
export function standingOf(stop: ScaleStop): string {
  const sheet = useSheet.getState().sheet;
  if (stop.standing === 'record' && sheet && !sheet.runId) return sheet.origin === 'library' ? 'The library file’s record' : 'The imported file’s record';
  const kept = stop.standing === 'context' ? (stop.data as { record?: { standing?: string } }).record?.standing : null;
  return kept ? `${STANDING.context}, ${kept}` : STANDING[stop.standing];
}
/** The pictures that are no record of this project keep a hatched border. */
export const isGeneral = (s: ScaleStanding) => s === 'reference' || s === 'representative';

/** A size the service wrote as a sentence, as the drawing writes it: four figures, and no full stop. */
export const sizeWords = (said: string) => said.trim().replace(/\.$/, '').replace(/-?\d[\d,]*\.\d+(?= (?:ft|in|m|cm|mm|µm|nm)\b)/g, (n) => num(Number(n.replace(/,/g, ''))));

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
  if (span === null) return `${stop.label}. ${standingOf(stop)}. Schematic with no length scale.`;
  const f = stop.features.find((x) => x.key === picked);
  return [
    `${stop.label}. ${standingOf(stop)}.`,
    `${across(span)}.`,
    f ? `${f.label} ${lengthWords(f.metres, 4)}.` : null,
    stop.resolution ? stop.resolution.words : null,
  ]
    .filter(Boolean)
    .join(' ');
}
