// What stands round a plant, kept by a person from a source they name: its site, a district, a city, a watershed, the
// weather, a region (the project's rows of kind `contexts`, core/openferment_core/project_state.py). A record goes to
// this project's own service and to nowhere else, and no run reads one.
//
// Written by hand to the service's `ContextRecord` until the lead regenerates src/api/types.gen.ts: generated once the
// service's types land.
export type ContextKind = 'site' | 'district' | 'city' | 'watershed' | 'weather' | 'region';

export interface ContextReading {
  label: string;
  value: number;
  unit: string;
  period?: string | null;
}

export interface ContextRecord {
  id: string;
  kind: ContextKind;
  name: string;
  span?: { value: number; unit: string } | null;
  latitude?: number | null;
  longitude?: number | null;
  source: string;
  sourceUrl?: string | null;
  date?: string | null;
  scope?: string | null;
  readings?: ContextReading[];
  note?: string | null;
  standing: 'verified' | 'assumed';
  by: string;
  at: string;
}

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

/** A record as its form holds it: text until it is kept. */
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
  readings: { label: string; value: string; unit: string; period: string }[];
}

export const emptyDraft = (kind: ContextKind = 'site'): ContextDraft => ({
  id: null, kind, name: '', span: '', spanUnit: 'km', latitude: '', longitude: '', source: '', sourceUrl: '', date: '', scope: '', note: '', standing: null, readings: [],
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
  readings: (r.readings ?? []).map((x) => ({ label: x.label, value: String(x.value), unit: x.unit, period: x.period ?? '' })),
});

/** A number as a person types one; NaN when it is none. A comma groups thousands and a true minus reads as one. */
export const readNumber = (text: string): number => {
  const t = text.trim().replace(/−/g, '-').replace(/,(?=\d{3}(\D|$))/g, '');
  return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(t) ? Number(t) : NaN;
};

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
  readings: d.readings.filter((r) => r.label.trim()).map((r) => ({ label: r.label.trim(), value: readNumber(r.value), unit: r.unit.trim(), period: orNull(r.period) })),
  by,
  at,
});
