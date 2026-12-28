// The sheet, the browser's side (docs/api/sff.md; core/openferment_core/engine/sheet.py).
//
//   GET /api/flowsheets/{id}/sheet          a kept record as the workspace draws and reads it
//   GET /api/flowsheets/{id}/trace?ref=     where one value comes from, as far as the record goes
//   GET /api/flowsheets/{id}/probe?a=&b=    how two things on the sheet are related
//
// Everything a person points at has a ref, one grammar for the drawing, the inspector, a trace, a probe, a pin and
// a question to Postdoc: `unit:<id>`, `unit:<id>:<group>.<key>`, `stream:<key>`, `stream:<key>:<field>`,
// `run:<price|outputs>.<key>`, `area:<id>`, `loop:<agent>`, `loop:<agent>:<load|flow|supply|return|flow.<unitId>>`.
import type { components } from '@/api/types.gen';
import { call } from './http';

type S = components['schemas'];

export type FlowsheetSheet = S['FlowsheetSheet'];
/** A finding of the sheet's own: an input the record has at a value no unit of its class can have (engine/sheet.py). */
export const isImpossible = (f: S['SheetFinding']): boolean => f.checkId === 'INPUT-LIMITS';
export type SheetUnit = S['SheetUnit'];
export type SheetStream = S['SheetStream'];
export type SheetValue = S['SheetValue'];
export type SheetArea = S['SheetArea'];
export type ValueTrace = S['ValueTrace'];
export type ProbeResult = S['ProbeResult'];
/** The heating or cooling loop both ends of a probe are based on. */
export type ProbeLoop = S['ProbeLoop'];
/** A unit that draws on a loop; `share` is its part of the loop's load, null for a unit the supplier's total leaves out. */
export type LoopUser = S['LoopUser'];
/** One heating or cooling agent, the unit that supplies it and the units that draw on it, largest first. */
export type UtilityLoop = S['UtilityLoop'];
/** The part one unit's value has in a whole. */
export type TraceShare = S['TraceShare'];

const id = (s: string) => encodeURIComponent(s);

/** A unit type's name as words: a run of capitals stands as an acronym, and later words take small letters. "DAPStorage tank" reads "DAP storage tank". */
export const typeWords = (type: string): string =>
  type
    .replace(/([A-Z]{2,})([A-Z][a-z])/g, '$1 $2')
    .split(' ')
    .map((w, i) => (i > 0 && /^[A-Z][a-z]+$/.test(w) ? w.toLowerCase() : w))
    .join(' ');

/** A sheet as its readers take it: its unit types in words, and its loops a list where the file gives none. */
export const readable = (sheet: FlowsheetSheet): FlowsheetSheet => ({
  ...sheet,
  loops: sheet.loops ?? [],
  units: sheet.units.map((u) => ({ ...u, type: typeWords(u.type) })),
  areas: sheet.areas.map((a) => ({ ...a, leading: a.leading.map(typeWords) })),
});
export const getSheet = (recordId: string, signal?: AbortSignal) => call<FlowsheetSheet>(`/api/flowsheets/${id(recordId)}/sheet`, { signal }).then(readable);
export const traceValue = (recordId: string, ref: string, signal?: AbortSignal) =>
  call<ValueTrace>(`/api/flowsheets/${id(recordId)}/trace?ref=${id(ref)}`, { signal });
export const probe = (recordId: string, a: string, b: string, signal?: AbortSignal) =>
  call<ProbeResult>(`/api/flowsheets/${id(recordId)}/probe?a=${id(a)}&b=${id(b)}`, { signal });

export type RefKind = 'unit' | 'stream' | 'area' | 'run' | 'loop';
export interface ParsedRef {
  kind: RefKind;
  id: string;
  /** What follows the object: a value of a unit, a field of a stream or of a loop. */
  rest: string | null;
}

export function parseRef(ref: string): ParsedRef | null {
  const i = ref.indexOf(':');
  if (i < 0) return null;
  const kind = ref.slice(0, i);
  if (kind !== 'unit' && kind !== 'stream' && kind !== 'area' && kind !== 'run' && kind !== 'loop') return null;
  const tail = ref.slice(i + 1);
  if (kind === 'area' || kind === 'run') return { kind, id: tail, rest: null };
  const j = tail.indexOf(':');
  return j < 0 ? { kind, id: tail, rest: null } : { kind, id: tail.slice(0, j), rest: tail.slice(j + 1) };
}

/** The object a ref is based on, as a ref; null for a run's own output. */
export function targetOf(ref: string | null | undefined): string | null {
  const p = ref ? parseRef(ref) : null;
  if (!p || p.kind === 'run') return null;
  return `${p.kind}:${p.id}`;
}

export const unitRef = (unitId: string) => `unit:${unitId}`;
export const streamRef = (key: string) => `stream:${key}`;
export const loopRef = (id: string) => `loop:${id}`;
export const loopOf = (sheet: FlowsheetSheet, id: string | null | undefined): UtilityLoop | undefined => (id ? sheet.loops.find((l) => l.id === id) : undefined);

/** The plant's plain name: the words of a record's title before its first bracket or colon. */
export const plantName = (title: string): string => title.split(/\s*[(:]/)[0].trim() || title;

/** One of a stream's values by its field, or undefined when the file states none. */
export const streamValue = (s: SheetStream, field: string): SheetValue | undefined => s.values.find((v) => v.ref === `stream:${s.key}:${field}`);

export const streamName = (s: SheetStream): string => s.id || s.name || `stream ${s.key.replace('#', '')}`;
