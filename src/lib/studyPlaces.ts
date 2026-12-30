// Where each project's study stands, for the map (`GET /api/places`): the site records with a position, over every project
// at once. A service that is away leaves the list as it was last read, and empty before that.
import { useEffect } from 'react';
import { create } from 'zustand';
import type { components } from '@/api/types.gen';
import { call } from './http';
import { EDITION, siteOf } from '@/atlas/sites';
import { readNumber } from './numbers';
import type { ContextRecord } from './contexts';

/** "reference sites of 26 December 2026": an edition of the directory in words, its number alongside it when the day had several. */
export function editionWords(edition: string): string {
  const [day, nth] = edition.split('.');
  const on = new Date(`${day}T00:00:00Z`);
  const said = Number.isNaN(on.getTime()) ? day : on.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  return `reference sites of ${said}${nth ? ` (edition ${nth} of that day)` : ''}`;
}

type Served = components['schemas']['StudyPlace'];
export interface StudyPlace {
  projectId: string;
  projectName: string;
  /** The site of the directory it was started from, with the edition it was read in. */
  site?: { id: string; edition: string };
  latitude: number;
  longitude: number;
  name: string;
  standing: Served['standing'];
  /** What was asked alongside figures of the map and saved in this project. */
  questions: Served['questions'];
}

const read = (p: Served): StudyPlace => ({
  projectId: p.projectId,
  projectName: p.projectName,
  ...(p.reference ? { site: { id: p.reference.site, edition: p.reference.edition } } : {}),
  latitude: p.latitude,
  longitude: p.longitude,
  name: p.name,
  standing: p.standing,
  questions: p.questions,
});

/** `places` null until the service has answered once. */
export const useStudies = create<{ places: StudyPlace[] | null }>(() => ({ places: null }));
let asked: Promise<void> | null = null;
/** Read the list again: a location was just saved, or the map just opened. */
export function readStudyPlaces(): Promise<void> {
  asked ??= call<Served[]>('/api/places')
    .then((list) => useStudies.setState({ places: list.map(read) }))
    .catch(() => {})
    .finally(() => (asked = null));
  return asked;
}

const NONE: StudyPlace[] = [];
export function useStudyPlaces(): StudyPlace[] {
  useEffect(() => void readStudyPlaces(), []);
  return useStudies((s) => s.places) ?? NONE;
}

// ── one project's own records on the map ─────────────────────────────

const METRES: Record<string, number> = { m: 1, km: 1000, ft: 0.3048, mi: 1609.344 };
/** How far across a record's place is, in metres; null where it states none. */
export const acrossOf = (r: Pick<ContextRecord, 'span'>): number | null => (r.span && METRES[r.span.unit] ? r.span.value * METRES[r.span.unit] : null);

/** The site a project's study is at: the last one saved with a position. */
export const placeOf = (records: ContextRecord[]): ContextRecord | null =>
  records.reduce<ContextRecord | null>((at, r) => (r.kind === 'site' && r.latitude != null && r.longitude != null && (!at || r.at >= at.at) ? r : at), null);

/** The name of the place a study refers to: the reference site's own, or the one a person gave. */
export const placeName = (r: Pick<ContextRecord, 'name' | 'reference'>): string => (r.reference && siteOf(r.reference.site)?.name) || r.name;

/** Where a study's place comes from, in a sentence, and whether the directory has moved on since. */
export function siteWords(r: Pick<ContextRecord, 'name' | 'reference' | 'standing'>): { says: string; newer: string | null } {
  const ref = r.reference;
  if (!ref) return { says: r.standing === 'assumed' ? `${r.name}. The location is assumed.` : `${r.name}.`, newer: null };
  const site = siteOf(ref.site);
  return {
    says: `Refers to ${site?.name ?? r.name}, one of the ${editionWords(ref.edition)}. The location is assumed.`,
    newer: !site || ref.edition >= EDITION ? null : 'The reference sites have a newer edition. This project still uses the earlier one.',
  };
}

// ── a position a person writes ───────────────────────────────────────

export const degrees = (n: number, digits = 4) => n.toFixed(digits).replace('-', '−');
/** "42.36° N, 93.63° W": what a point says about itself. */
export const positionWords = (at: { latitude: number; longitude: number }, digits = 4) =>
  `${Math.abs(at.latitude).toFixed(digits)}° ${at.latitude < 0 ? 'S' : 'N'}, ${Math.abs(at.longitude).toFixed(digits)}° ${at.longitude < 0 ? 'W' : 'E'}`;

/** A latitude and a longitude typed as two numbers, or with their letters; null where the words have no position. */
export function positionIn(words: string): { latitude: number; longitude: number } | null {
  const parts = words.trim().replace(/°/g, ' ').match(/^\s*([−+-]?[\d.]+)\s*([NS])?\s*[,;\s]\s*([−+-]?[\d.]+)\s*([EW])?\s*$/i);
  if (!parts) return null;
  const latitude = readNumber(parts[1]) * (parts[2]?.toUpperCase() === 'S' ? -1 : 1);
  const longitude = readNumber(parts[3]) * (parts[4]?.toUpperCase() === 'W' ? -1 : 1);
  return Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 ? { latitude, longitude } : null;
}
