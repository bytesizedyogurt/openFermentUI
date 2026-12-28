// What stands round a plant, kept by a person from a source they name: its site, a district, a city, a watershed, the
// weather, a region (the project's rows of kind `contexts`, core/openferment_core/project_state.py). A record stays with
// this project's own service, and no run reads one.
import type { components } from '@/api/types.gen';
import { readNumber } from './numbers';

type S = components['schemas'];

export type ContextRecord = S['ContextRecord'];
export type ContextReading = S['ContextReading'];
export type ContextKind = ContextRecord['kind'];

export const KINDS: { id: ContextKind; label: string }[] = [
  { id: 'site', label: 'The plant’s site' },
  { id: 'district', label: 'Industrial district' },
  { id: 'city', label: 'City or town' },
  { id: 'watershed', label: 'Watershed' },
  { id: 'weather', label: 'Weather' },
  { id: 'region', label: 'Region' },
];
export const kindWords = (k: ContextKind) => KINDS.find((x) => x.id === k)?.label ?? k;

/** The units a span may be written in, as the service takes them. */
export const SPAN_UNITS = ['m', 'km', 'ft', 'mi'] as const;

/** A record as its form holds it: text until it is saved. */
export interface ContextDraft {
  id: string | null;
  kind: ContextKind;
  name: string;
  span: string;
  spanUnit: string;
  latitude: string;
  longitude: string;
  source: string;
  sourceUrl: string;
  date: string;
  scope: string;
  note: string;
  standing: ContextRecord['standing'] | null;
  /** The directory's site a study was started from, carried through as it was saved. */
  reference: ContextRecord['reference'];
  readings: { label: string; value: string; unit: string; period: string }[];
}

export const emptyDraft = (kind: ContextKind = 'site'): ContextDraft => ({
  id: null, kind, name: '', span: '', spanUnit: 'km', latitude: '', longitude: '', source: '', sourceUrl: '', date: '', scope: '', note: '', standing: null, reference: null, readings: [],
});

export const draftFrom = (r: ContextRecord): ContextDraft => ({
  id: r.id,
  kind: r.kind,
  name: r.name,
  span: r.span ? String(r.span.value) : '',
  spanUnit: r.span?.unit ?? 'km',
  latitude: r.latitude == null ? '' : String(r.latitude),
  longitude: r.longitude == null ? '' : String(r.longitude),
  source: r.source,
  sourceUrl: r.sourceUrl ?? '',
  date: r.date ?? '',
  scope: r.scope ?? '',
  note: r.note ?? '',
  standing: r.standing,
  reference: r.reference ?? null,
  readings: (r.readings ?? []).map((x) => ({ label: x.label, value: String(x.value), unit: x.unit, period: x.period ?? '' })),
});

export type DraftField = 'name' | 'span' | 'latitude' | 'longitude' | 'source' | 'sourceUrl' | 'standing' | 'readings';

/** What keeps a draft from being a record, by field, in words a person can act on. */
export function draftProblems(d: ContextDraft): Partial<Record<DraftField, string>> {
  const out: Partial<Record<DraftField, string>> = {};
  if (!d.name.trim()) out.name = 'Give it a name.';
  if (!d.source.trim()) out.source = 'Name the source these facts come from.';
  if (d.sourceUrl.trim() && !/^https?:\/\/[^\s/]+/i.test(d.sourceUrl.trim())) out.sourceUrl = 'An address starts with https:// or http://.';
  if (d.span.trim() && !(readNumber(d.span) > 0)) out.span = 'Write a length above zero, or leave it empty.';
  const [lat, lon] = [d.latitude.trim(), d.longitude.trim()];
  if (lat && !(Math.abs(readNumber(lat)) <= 90)) out.latitude = 'A latitude is a number from −90 to 90.';
  if (lon && !(Math.abs(readNumber(lon)) <= 180)) out.longitude = 'A longitude is a number from −180 to 180.';
  if (lat && !lon) out.longitude = 'A place needs its longitude too.';
  if (lon && !lat) out.latitude = 'A place needs its latitude too.';
  if (!d.standing) out.standing = 'Say which it is.';
  const bad = d.readings.findIndex((r) => (r.label.trim() || r.value.trim() || r.unit.trim()) && (!r.label.trim() || !r.unit.trim() || Number.isNaN(readNumber(r.value))));
  if (bad >= 0) out.readings = `Reading ${bad + 1} needs what it is, a number and a unit.`;
  return out;
}

const orNull = (s: string) => s.trim() || null;

/** The record a sound draft makes, in the name of the person who keeps it. */
export const recordOf = (d: ContextDraft, id: string, by: string, at: string): ContextRecord => ({
  id,
  kind: d.kind,
  name: d.name.trim(),
  span: d.span.trim() ? { value: readNumber(d.span), unit: d.spanUnit } : null,
  latitude: d.latitude.trim() ? readNumber(d.latitude) : null,
  longitude: d.longitude.trim() ? readNumber(d.longitude) : null,
  source: d.source.trim(),
  sourceUrl: orNull(d.sourceUrl),
  date: orNull(d.date),
  scope: orNull(d.scope),
  note: orNull(d.note),
  standing: d.standing ?? 'assumed',
  reference: d.kind === 'site' ? (d.reference ?? null) : null,
  readings: d.readings.filter((r) => r.label.trim()).map((r) => ({ label: r.label.trim(), value: readNumber(r.value), unit: r.unit.trim(), period: orNull(r.period) })),
  by,
  at,
});
