// The scale ladder, the browser's side (docs/api/sff.md; core/openferment_core/engine/scales.py).
//
//   GET /api/flowsheets/{id}/scales?ref=         the views that hold something for one thing on a sheet, by size
//   GET /api/flowsheets/{id}/constituent?component=&stream=   one constituent, its structure and its properties
//
// Every length, count and property here is worked out and sourced by the service. The browser draws them.
//
// These interfaces are written by hand to the contract until the lead regenerates src/api/types.gen.ts: generated once
// the service's types land, each becomes an alias of components['schemas'].
import type { ContextRecord } from './contexts';
import { call } from './http';

export type ScalePathKey = 'site' | 'construction' | 'contents' | 'calculation';
export type ScaleView =
  | 'sheet' | 'fence' | 'map' | 'context' | 'atmosphere' | 'earth' | 'sun'
  | 'vessel' | 'internals' | 'wall' | 'material'
  | 'stream' | 'constituent' | 'molecule' | 'calculation';
/** Whose the picture is: this project's record, a record a person kept about the setting, a general reference that
 *  stands apart from the project, or a typical structure with no specimen behind it. */
export type ScaleStanding = 'record' | 'context' | 'reference' | 'representative';

export interface ScaleSpan {
  metres: number;
  words: string;
  basis: 'recorded' | 'derived' | 'defined' | 'stated';
}

export interface ScaleFeature {
  key: string;
  label: string;
  metres: number;
  ref: string | null;
  words: string;
}

export interface ScaleFact {
  label: string;
  value: string;
  ref: string | null;
}

export interface ScaleStop {
  id: string;
  path: ScalePathKey;
  label: string;
  direction: 'out' | 'here' | 'in';
  view: ScaleView;
  standing: ScaleStanding;
  /** The thing's name in the sheet's grammar or beside it (`context:<id>`, `reference:<key>`, `component:<id>`), for a
   *  question of influence; null for a picture of nothing nameable. */
  ref: string | null;
  /** Null where the view has no physical length: a schematic. */
  span: ScaleSpan | null;
  features: ScaleFeature[];
  resolution: { metres: number; words: string } | null;
  facts: ScaleFact[];
  source: string;
  sourceUrl: string | null;
  date: string | null;
  scope: string | null;
  words: string;
  parent: string | null;
  /** What the view draws, one shape a view, told apart by `data.view`; each view reads its own. */
  data: Record<string, unknown>;
}

// ── what the outward views draw ──────────────────────────────────────

/** A stream with one end outside the plant; `share` is its part of the mass on its side of the fence. */
export interface FenceStream {
  ref: string;
  label: string;
  unitId: string | null;
  mass: number | null;
  unit: string;
  share: number | null;
  words: string | null;
}
export interface FenceUtility {
  key: string;
  label: string;
  direction: 'in' | 'out' | 'within';
  value: number;
  unit: string;
  refs: string[];
  words: string;
}
export interface FenceData {
  view: 'fence';
  feeds: FenceStream[];
  products: FenceStream[];
  wastes: FenceStream[];
  utilities: FenceUtility[];
  closure: { massIn: number; massOut: number; unit: string; off: number; closes: boolean; words: string } | null;
  /** The streams the file draws across the fence with no flow. */
  still: string[];
}
/** Where a stop is centred on Earth, and the record that says so. */
export interface ScalePlace {
  latitude: number;
  longitude: number;
  name: string;
  contextId: string;
  standing: 'verified' | 'assumed';
  words: string;
}
export interface ContextData {
  view: 'map' | 'context';
  record: ContextRecord;
  place: ScalePlace | null;
}
export interface ReferenceData {
  view: 'atmosphere' | 'earth' | 'sun';
  key: string;
  place: ScalePlace | null;
  outline: ScaleFact | null;
}

export interface ScaleLadder {
  recordId: string;
  focus: { ref: string; label: string } | null;
  sited: boolean;
  paths: { key: ScalePathKey; label: string; question: string }[];
  stops: ScaleStop[];
  skipped: { path: ScalePathKey; label: string; why: string }[];
}

const id = (s: string) => encodeURIComponent(s);

export const getScales = (recordId: string, ref: string | null, signal?: AbortSignal) =>
  call<ScaleLadder>(`/api/flowsheets/${id(recordId)}/scales${ref ? `?ref=${id(ref)}` : ''}`, { signal });

// ── one constituent (SCALE-B; generated once the service's types land) ──

export interface MoleculeAtom {
  element: string;
  /** Its place from the middle of the drawing, in lengths of a drawn bond. */
  x: number;
  y: number;
  hydrogens: number;
  charge: number;
}
export interface MoleculeBond {
  a: number;
  b: number;
  /** 1.5 is an aromatic bond. */
  order: number;
}
export interface ConstituentProperty {
  key: string;
  label: string;
  value: number;
  unit: string;
  method: string;
  /** Kelvin; null for a property that has none, such as a boiling point. */
  temperature: number | null;
}
export interface Constituent {
  id: string;
  name: string | null;
  formula: string | null;
  registryId: string | null;
  molarMass: number | null;
  smiles: string | null;
  atoms: MoleculeAtom[];
  bonds: MoleculeBond[];
  /** Where the structure comes from, or why there is none. */
  drawnFrom: string;
  properties: ConstituentProperty[];
  volumePerMolecule: { metres3: number; words: string } | null;
  size: { metres: number; words: string } | null;
  usedBy: string;
  missing: string[];
  streamRef: string | null;
}

export const getConstituent = (recordId: string, component: string, stream: string | null, signal?: AbortSignal) =>
  call<Constituent>(`/api/flowsheets/${id(recordId)}/constituent?component=${id(component)}${stream ? `&stream=${id(stream)}` : ''}`, { signal });
