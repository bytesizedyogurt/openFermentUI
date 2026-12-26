// Whether one thing affected one value of a run, the browser's side (docs/api/sff.md; core/openferment_core/engine/sheet_influence.py).
//
//   GET /api/flowsheets/{id}/influence?of=&on=
//
// `on` is a value of the sheet. `of` is any ref of the sheet's grammar, or one that stands outside it: `context:<id>` (a
// record a person kept about the setting), `reference:<key>` (general reference), `component:<id>` (a chemical),
// `run-input:<parameter key>`. The service climbs three rungs in one order: connected, used, demonstrated.
import type { components } from '@/api/types.gen';
import { call } from './http';

type S = components['schemas'];

/** The verdict and its rungs; each rung's words, the refs they name and the runs that show an effect. */
export type Influence = S['Influence'];
/** One end of the question; its value is null for a thing with no one value: a unit, a stream, a context record, a chemical. */
export type InfluenceEnd = S['InfluenceEnd'];
export type InfluenceQuantity = S['InfluenceQuantity'];
/** One run of a demonstration: what it set the input to, what it gave, and its change against the run it is set beside. */
export type InfluenceRun = S['InfluenceRun'];
/** What the comparable runs tried: the one input they differ in, a pair with its values, and where the open run stands. */
export type InfluenceTested = S['InfluenceTested'];
/** `yes` or `no` when the record settles the rung, `unknown` when it leaves it open. */
export type InfluenceStep = S['InfluenceStep'];
export type InfluenceStanding = S['InfluenceVerdict']['standing'];

const id = (s: string) => encodeURIComponent(s);

export const getInfluence = (recordId: string, of: string, on: string, signal?: AbortSignal) =>
  call<Influence>(`/api/flowsheets/${id(recordId)}/influence?of=${id(of)}&on=${id(on)}`, { signal });
