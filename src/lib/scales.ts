// The scale ladder, the browser's side (docs/api/sff.md; core/openferment_core/engine/scales.py).
//
//   GET /api/flowsheets/{id}/scales?ref=         the views that hold something for one thing on a sheet, by size
//   GET /api/flowsheets/{id}/sizes              every unit's governing sizes, count and material
//
// Every length, count and property here is worked out and sourced by the service. The browser draws them.
import type { components } from '@/api/types.gen';
import { call } from './http';

type S = components['schemas'];

export type ScaleLadder = S['ScaleLadder'];
export type ScaleStop = S['ScaleStop'];
export type ScalePathKey = ScaleStop['path'];
export type ScaleView = ScaleStop['view'];
/** Whose the picture is: this project's record, a record a person kept about the setting, a general reference that
 *  is apart from the project, or a typical structure with no specimen behind it. */
export type ScaleStanding = ScaleStop['standing'];
export type ScaleSpan = S['ScaleSpan'];
export type ScaleFeature = S['ScaleFeature'];
export type ScaleFact = S['ScaleFact'];

/** A stream with one end outside the plant; `share` is its part of the mass on its side of the fence. */
export type FenceStream = S['FenceStream'];
export type FenceUtility = S['FenceUtility'];
export type FenceData = S['FenceData'];
/** Where a stop is centred on Earth, and the record that says so. */
export type ScalePlace = S['ScalePlace'];
export type ReferenceData = S['ReferenceData'];
/** `site` is the plant's own, the same for every map of one ladder: the browser sets it as it reads the ladder (withSite, scale/outward/site.ts). */
export type ContextData = S['ContextData'] & { site?: ScalePlace | null };

export type CalculationData = S['CalculationData'];
/** `size` is the refs of the unit's governing sizes on the sheet. */
export type UnitSize = S['UnitSize'];

/** One constituent, its structure and its properties, as a view of it draws them. */
export type Constituent = S['Constituent'];
export type ConstituentProperty = S['ConstituentProperty'];
export type MoleculeAtom = S['MoleculeAtom'];
export type MoleculeBond = S['MoleculeBond'];

const id = (s: string) => encodeURIComponent(s);

export const getScales = (recordId: string, ref: string | null, signal?: AbortSignal) =>
  call<ScaleLadder>(`/api/flowsheets/${id(recordId)}/scales${ref ? `?ref=${id(ref)}` : ''}`, { signal });
export const getSizes = (recordId: string, signal?: AbortSignal) => call<UnitSize[]>(`/api/flowsheets/${id(recordId)}/sizes`, { signal });
