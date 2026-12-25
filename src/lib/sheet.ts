// The sheet, the browser's side (docs/api/sff.md; core/openferment_core/engine/sheet.py).
//
//   GET /api/flowsheets/{id}/sheet          a kept record as the workspace draws and reads it
//   GET /api/flowsheets/{id}/trace?ref=     where one value comes from, as far as the record goes
//   GET /api/flowsheets/{id}/probe?a=&b=    how two things on the sheet are related
//
// Everything a person points at has a ref, one grammar for the drawing, the inspector, a trace, a probe, a pin and
// a question to Postdoc: `unit:<id>`, `unit:<id>:<group>.<key>`, `stream:<key>`, `stream:<key>:<field>`,
// `run:<price|outputs>.<key>`, `area:<id>`.
import type { components } from '@/api/types.gen';
import { call } from './http';

type S = components['schemas'];

export type FlowsheetSheet = S['FlowsheetSheet'];
export type SheetUnit = S['SheetUnit'];
export type SheetStream = S['SheetStream'];
export type SheetValue = S['SheetValue'];
export type SheetArea = S['SheetArea'];
export type ValueTrace = S['ValueTrace'];
export type ProbeResult = S['ProbeResult'];

const id = (s: string) => encodeURIComponent(s);

export const getSheet = (recordId: string, signal?: AbortSignal) => call<FlowsheetSheet>(`/api/flowsheets/${id(recordId)}/sheet`, { signal });
export const traceValue = (recordId: string, ref: string, signal?: AbortSignal) =>
  call<ValueTrace>(`/api/flowsheets/${id(recordId)}/trace?ref=${id(ref)}`, { signal });
export const probe = (recordId: string, a: string, b: string, signal?: AbortSignal) =>
  call<ProbeResult>(`/api/flowsheets/${id(recordId)}/probe?a=${id(a)}&b=${id(b)}`, { signal });

export type RefKind = 'unit' | 'stream' | 'area' | 'run';
export interface ParsedRef {
  kind: RefKind;
  id: string;
  /** What follows the object: a value of a unit, a field of a stream. */
  rest: string | null;
}

export function parseRef(ref: string): ParsedRef | null {
  const i = ref.indexOf(':');
  if (i < 0) return null;
  const kind = ref.slice(0, i);
  if (kind !== 'unit' && kind !== 'stream' && kind !== 'area' && kind !== 'run') return null;
  const tail = ref.slice(i + 1);
  if (kind === 'area' || kind === 'run') return { kind, id: tail, rest: null };
  const j = tail.indexOf(':');
  return j < 0 ? { kind, id: tail, rest: null } : { kind, id: tail.slice(0, j), rest: tail.slice(j + 1) };
}

/** The unit or stream a ref stands on, as a ref; null for a run's own output. */
export function targetOf(ref: string | null | undefined): string | null {
  const p = ref ? parseRef(ref) : null;
  if (!p || p.kind === 'run') return null;
  return `${p.kind}:${p.id}`;
}

export const unitRef = (unitId: string) => `unit:${unitId}`;
export const streamRef = (key: string) => `stream:${key}`;

/** One of a stream's values by its field, or undefined when the file states none. */
export const streamValue = (s: SheetStream, field: string): SheetValue | undefined => s.values.find((v) => v.ref === `stream:${s.key}:${field}`);

export const streamName = (s: SheetStream): string => s.id || s.name || `stream ${s.key.replace('#', '')}`;
