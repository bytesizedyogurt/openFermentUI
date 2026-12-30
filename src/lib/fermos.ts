// The browser's side of fermOS.
//
// A deposition's series go to the service, which fits them and keeps the fit
// as an artifact; a forecast is asked of a saved fit, or of the sample run's
// fit inline. The saved fits are read back from BioRepo's artifacts (`GET
// /api/biorepo/artifacts?tool=kinetic_fit`), so Forecast offers every fit the
// project keeps after a reload. The fitted curve drawn through the points is
// the closed form the service fitted, evaluated here on its parameters; it
// computes nothing the fit did not already hold. Shares lib/http.ts's call and
// its failures.
//
// A SIMULATION is asked of the service whole: the families (`GET
// /api/fermos/families`), what binds and what waits with the person's
// overrides laid on (`GET /api/fermos/bind`), the run (`POST
// /api/fermos/simulate`, one saved `fermos.simulation` artifact) and the saved
// ones (`GET /api/fermos/simulations`). The browser sends ids, words and the
// scope's overrides, each a typed input in its parameter's unit
// (lib/params.ts, `inputsOf`), and draws what comes back; it computes no value
// of a simulation.
//
// Every shape the service answers or takes here is generated from its models
// into src/api/types.gen.ts (ADR-007) and named below: a fit and its series,
// a forecast, a family, a binding, a simulation, a harvest and a vessel. A
// deposition and the runbook it was taken on are the project's rows, as
// lib/studies.ts names them.
import type { components } from '@/api/types.gen';
import type { Artifact, Deposition, Runbook } from './studies';
import { FIT_TOOL_WORDS, firstSentence, plainNote, stamp, type FermosFitInfo } from './proforma';
import { productWords } from './geneos';
import { normalizeUnit } from '@/engine/units';
import { seriesOf } from '@/engine/series';
import type { TimeCourseProps, TrajectorySeries } from '@/components/figures';
import { ServiceDown, ServiceRefused, call } from './http';
import { inputsOf, type Override, type ParameterSpec } from './params';

export { ServiceDown as FermosDown, ServiceRefused as FermosRefused };

type S = components['schemas'];

/** One measure's readings in time order, as `seriesOf` makes them and a fit takes them. */
export type FermosSeries = S['FermosSeries'];
/** One fitted parameter, its 95 % interval and its unit, with why a fit reports it unidentified. */
export type FitParam = S['FitParam'];
/** Why a fitted parameter is unidentified: the gauge X0 of a run with no biomass series, the no-biomass rule on μmax, the optimizer's budget, the Jacobian's null space, the interval reaching zero. */
export type UnidentifiedReason = NonNullable<FitParam['unidentifiedBy']>[number];
/** A kinetic model fitted to a run's series: the closed-form logistic, or a kinetics family. */
export type KineticFit = S['KineticFit'];
/** `POST /api/fermos/fit`: the growth rate and the kinetic fit of a run's series, each with the artifact it is saved as; the sample run's are kept nowhere. */
export type FermosFitResponse = S['FermosFitResponse'];
/** One role's forecast band over the forecast's times. */
export type Band = S['Band'];
/** `POST /api/fermos/forecast`: a band for the next run, drawn from a fit. */
export type ForecastResult = S['ForecastResult'];
/** `GET /api/fermos/families`: a model family as the panel shows it. */
export type FamilyInfo = S['FamilyInfo'];
/** `GET /api/fermos/bind`: a family's parameters bound as a simulation would bind them, starting no integration. */
export type FermosBinding = S['FermosBinding'];
/** One kept `fermos.simulation` artifact as every reader reads it, and a chemostat's steady state within it. */
export type SimulationResult = S['SimulationResult'];
export type SteadyState = S['SteadyState'];
/** `GET /api/fermos/simulations`: one saved simulation, newest first. */
export type SimulationSummary = S['SimulationSummary'];
/** `GET /api/fermos/harvest`: a saved simulation's broth at an hour. */
export type FermosHarvest = S['FermosHarvest'];
/** `POST /api/fermos/vessel`: what a design is asked with, and the one `fermos.vessel` artifact it answers, read. */
export type VesselRequest = S['VesselRequest'];
/** `POST /api/fermos/simulate`: what a simulation is asked with. */
export type SimulationRequest = S['SimulationRequest'];
export type VesselDesign = S['VesselDesign'];

const post = <T>(path: string, body: unknown, signal?: AbortSignal) =>
  call<T>(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });

/** The families a run's series can be fitted to (fermos.FIT_FAMILIES): the closed-form logistic, and the batch family. */
export const FIT_FAMILIES = ['logistic_v0', 'batch_v1'] as const;
type FitFamily = (typeof FIT_FAMILIES)[number];
export const LOGISTIC = 'logistic_v0';
/** Each fit family as a choice names it. */
export const FIT_FAMILY_WORDS: Record<FitFamily, string> = {
  logistic_v0: 'Logistic growth',
  batch_v1: 'Batch (Monod)',
};

/** A fitted parameter's name and symbol, by the name its fit gives it: the logistic model's own (fermos.kinetic_fit), and the batch family's as its specs label them (kinetics.py). */
const FIT_PARAM_WORDS: Record<string, [name: string, symbol: string]> = {
  mu: ['specific growth rate', 'μ'],
  Xmax: ['maximum biomass', 'Xmax'],
  X0: ['cells at the start', 'X0'],
  S0: ['substrate at the start', 'S0'],
  P0: ['product at the start', 'P0'],
  alpha: ['growth-associated product coefficient', 'α'],
  beta: ['non-growth-associated product rate', 'β'],
  gamma: ['growth-associated substrate use', 'γ'],
  delta: ['non-growth-associated substrate use', 'δ'],
  mu_max: ['maximum specific growth rate', 'μmax'],
  ks: ['half-saturation constant', 'Ks'],
  yxs: ['biomass yield on substrate', 'Yx/s'],
  yps: ['product yield on substrate', 'Yp/s'],
  x0: ['cells at the start', 'X0'],
  s0: ['substrate at the start', 'S0'],
  p0: ['product at the start', 'P0'],
};
export const fitParamWords = (name: string): [name: string, symbol: string] => FIT_PARAM_WORDS[name] ?? [name, ''];

export const isFitFamily = (id: string | null | undefined): id is FitFamily => (FIT_FAMILIES as readonly string[]).includes(id ?? '');

export const fermosFit = (depositionId: string, series: FermosSeries[], sample = false, signal?: AbortSignal, family: FitFamily = LOGISTIC) =>
  post<FermosFitResponse>('/api/fermos/fit', { depositionId, series, sample, family }, signal);

const capital = (words: string) => words.replace(/^\p{Ll}/u, (c) => c.toUpperCase());

/** The service's words as a sentence on the page: a saved thing's id dropped after the word for it, and a capital first letter. */
export const sentence = (words: string | null | undefined): string =>
  capital(plainNote(words ?? '').replace(/\b(simulation|fit|run) [0-9a-f]{16}\b/gi, (_m, kind: string) => `the ${kind.toLowerCase()}`));

/** The simulations a vessel is designed for: batches. The service refuses a fed batch or a chemostat (vessel.py, DESIGNABLE). */
export const takesVessel = (s: { family: string }) => s.family === 'batch_v1';

/** A bench run by its name and when it started: the runbook it was taken on names it. A run the project no longer holds shows its id. */
export function runWords(depositionId: string, depositions: Deposition[], runbooks: Runbook[]): string {
  const run = depositions.find((d) => d.id === depositionId);
  if (!run) return `Run ${depositionId}`;
  return `${runbooks.find((r) => r.id === run.runbookId)?.title ?? 'Bench run'}, ${stamp(run.startedAt)}`;
}

/** A saved fit or forecast as a choice names it: what it is, the model fitted where `model` names it, the run it was made on, and when it was saved. */
export const fitWords = (f: FermosFitInfo, depositions: Deposition[], runbooks: Runbook[], model?: string | null): string =>
  `${isFitFamily(model) ? `${FIT_FAMILY_WORDS[model]} fit` : capital(FIT_TOOL_WORDS[f.tool] ?? f.tool)}${f.depositionId ? ` of ${runWords(f.depositionId, depositions, runbooks)}` : ''}, saved ${stamp(f.createdAt)}`;

/** A saved simulation as a choice names it: its model, what it makes from what, and when it was saved. */
export const simulationWords = (s: SimulationSummary): string =>
  `${s.title}${s.product ? `, ${productWords(s.product).short}` : ''}${s.sugar ? ` from ${s.sugar}` : ''}, ${stamp(s.createdAt)}`;

// ── the fits Forecast offers ───────────────────────────────────────────

/** A fit Forecast offers: the run it was made on, its kinetic fit, and the artifact the fit is saved as (none for a fit kept nowhere). */
export type ForecastFit = Pick<FermosFitResponse, 'depositionId' | 'kinetic' | 'kineticArtifactId'>;
/** A fit the project keeps, by the artifact it is saved as. */
export type KeptFit = ForecastFit & { kineticArtifactId: string };

/** The tool a saved kinetic fit is the artifact of (fermos.KINETIC). */
const KINETIC_TOOL = 'kinetic_fit';

/**
 * The project's kept kinetic fits, newest first (`GET /api/biorepo/artifacts?tool=kinetic_fit`). The service stores a
 * fit's artifact with the fit as its output (fermos.fit_of reads it so) and the run's series as inputs that name the
 * deposition. Forecast reads them, so a fit made before a reload, or in another tab, stays one to forecast from.
 */
export async function keptFits(signal?: AbortSignal): Promise<KeptFit[]> {
  const kept = await call<Artifact[]>(`/api/biorepo/artifacts?tool=${KINETIC_TOOL}`, { signal });
  return kept.flatMap((a) => {
    const depositionId = a.inputs.find((i) => i.source.kind === 'deposition')?.source.id;
    return a.tool === KINETIC_TOOL && depositionId ? [{ depositionId, kinetic: a.output as KineticFit, kineticArtifactId: a.id }] : [];
  });
}

/**
 * The fits Forecast offers, each under the key its chooser holds: the session's own (by run, and by family alongside
 * the logistic, as the store stores them), then each saved fit the session does not hold, by its artifact id. A fit
 * with no fitted parameters, one a run's readings could not give, is offered nowhere.
 */
export function forecastFits(session: Record<string, ForecastFit>, kept: KeptFit[]): [string, ForecastFit][] {
  const fitted = (f: ForecastFit) => (f.kinetic?.params?.length ?? 0) > 0;
  const held = Object.entries(session).filter(([, f]) => fitted(f));
  const heldIds = new Set(held.map(([, f]) => f.kineticArtifactId));
  const more = kept.filter((f) => fitted(f) && !heldIds.has(f.kineticArtifactId)).map((f): [string, ForecastFit] => [f.kineticArtifactId, f]);
  return [...held, ...more];
}

// ── a simulation ─────────────────────────────────────

/** A family's parameter scope: the panel's, the run's overrides' and the bind's. */
export const familyScope = (family: string) => `fermos:family:${family}`;
/** A logistic fit's forecast scope: its start values and length, in the panel. */
export const forecastScope = (fitArtifactId: string) => `fermos:forecast:${fitArtifactId}`;
export const UNTIL_RUN_OUT = 'until-sugar-runs-out';
export const FIT_LENGTH = 'fit-length';

/**
 * What a simulation is asked with besides the overrides, ids and words only, each one the request names
 * (`SimulationRequest`): the family; the strain (null: any strain the bound records name), the product and the sugar;
 * the fit a person chose; where it starts ('records', 'fit', or 'simulation:<artifact id>'); and its run-length preset.
 */
export type SimulateAsk = Required<Pick<SimulationRequest, 'family' | 'strain' | 'product' | 'sugar' | 'fitArtifact' | 'startFrom' | 'durationPreset'>>;

/** The parameter panel's ask for the same binding (GET /api/params/fermos:family:<id>). */
export const paramAskOf = (ask: SimulateAsk) => ({
  strain: ask.strain,
  product: ask.product,
  sugar: ask.sugar,
  fit: ask.fitArtifact,
  startFrom: ask.startFrom,
  durationPreset: ask.durationPreset,
});

/** Every model family. */
export const fermosFamilies = (signal?: AbortSignal) => call<FamilyInfo[]>('/api/fermos/families', { signal });

/** What binds and what waits, with the person's overrides laid on (as inputs in the family's units), as Simulate would bind it. */
export function fermosBind(ask: SimulateAsk, overrides: Override[], specs: ParameterSpec[], signal?: AbortSignal): Promise<FermosBinding> {
  const q = new URLSearchParams({ family: ask.family, startFrom: ask.startFrom, durationPreset: ask.durationPreset });
  for (const k of ['strain', 'product', 'sugar'] as const) if (ask[k]) q.set(k, ask[k] as string);
  if (ask.fitArtifact) q.set('fit', ask.fitArtifact);
  if (overrides.length > 0) q.set('inputs', JSON.stringify(inputsOf(overrides, specs)));
  return call<FermosBinding>(`/api/fermos/bind?${q.toString()}`, { signal });
}

/** Simulate: the scope's overrides go with the run as inputs in the family's units, each an assumption by its person; `by` is who asks. */
export const fermosSimulate = (ask: SimulateAsk, overrides: Override[], specs: ParameterSpec[], by: string, signal?: AbortSignal) =>
  post<SimulationResult>('/api/fermos/simulate', { ...ask, inputs: inputsOf(overrides, specs), by }, signal);

/** The saved simulations, newest first (`GET /api/fermos/simulations`). Simulate and Vessel both read it. */
export const fermosSimulations = (signal?: AbortSignal) => call<SimulationSummary[]>('/api/fermos/simulations', { signal });

/**
 * A saved simulation's broth at an hour, read by the service from the series the artifact keeps (`GET
 * /api/fermos/harvest`): its own harvest hour, or `hour`, a person's (the value their inlet scope holds; a model
 * never sends one). Nothing is integrated again or kept, and the browser computes nothing of it: it shows each state
 * with its unit.
 */
export function fermosHarvest(simulationId: string, hour: number | null, signal?: AbortSignal) {
  const q = new URLSearchParams({ simulation: simulationId });
  if (hour != null) q.set('hour', String(hour));
  return call<FermosHarvest>(`/api/fermos/harvest?${q.toString()}`, { signal });
}

/** The word for each state a family integrates, on the time course and in its table. */
export const STATE_WORDS: Record<string, string> = {
  X: 'Cells (X)',
  S: 'Substrate (S)',
  P: 'Product (P)',
  V: 'Working volume (V)',
  N: 'Second nutrient (N)',
  Q: 'Stored product (Q)',
};

/** Whether a state's values move over the run: a volume that never changes is not drawn (V where it varies). */
export const varies = (values: number[]) => values.some((v) => v !== values[0]);

/**
 * A note the service keys by a parameter (`t_end: Until the sugar runs out …`), under the parameter's name; its first
 * sentence says what was assumed, and the ones after it what else could give the value.
 */
export function keyedNote(note: string, specs: ParameterSpec[]): string {
  const [, key = '', text = ''] = note.match(/^(\w+): ([\s\S]*)$/) ?? [];
  const label = specs.find((s) => s.key === key)?.label;
  return label ? sentence(`${label}: ${firstSentence(plainNote(text))}`) : sentence(note);
}

/**
 * A saved simulation as TimeCourse draws it: every state it integrated (the volume where it varies), the oxygen
 * uptake rate when the culture takes up any, and Yp/s and the yield it achieved alongside each ceiling the service
 * read, flagged as the service flagged it. Read from the artifact; nothing is computed here.
 */
export function timeCourseOf(r: SimulationResult, specs: ParameterSpec[]): Omit<TimeCourseProps, 'title'> {
  const t = r.series.t ?? [];
  const states = Object.keys(r.series)
    .filter((k) => k !== 't' && (k !== 'V' || varies(r.series[k])))
    .map((k) => ({ key: k, label: STATE_WORDS[k] ?? k, unit: r.units[k] ?? '', values: r.series[k] }));
  const yps = r.parameters.find((p) => p.key === 'yps')?.value;
  const rows = r.ceiling?.rows ?? [];
  const hasYield = typeof yps === 'number' || r.yieldAchieved != null;
  return {
    t,
    states,
    provenance: r.provenance,
    our: r.aerobic && varies(r.our.value) ? { unit: r.our.unit, values: r.our.value } : null,
    yields: hasYield
      ? {
          unit: 'g g⁻¹',
          points: [
            { label: 'Yp/s, the parameter', value: typeof yps === 'number' ? yps : null, above: rows.some((c) => c.above) },
            { label: 'yield achieved', value: r.yieldAchieved },
          ],
          ceilings: rows.map((c) => ({ label: `maximum yield, ${c.modelName}`, value: c.ceilingGPerG, provenance: c.provenance, above: c.above })),
        }
      : null,
    // The screen states the oxygen note with the results at harvest, and lists every parameter's source in a table.
    notes: r.notes.filter((n) => !(r.our.note && n.startsWith('yxo:'))).map((n) => keyedNote(n, specs)),
  };
}

/** The state a run's series of each role is read against. */
const STATE_OF_ROLE: Record<string, string> = { biomass: 'X', substrate: 'S', product: 'P' };

/** A run's readings as TimeCourse draws them over a simulation: each series whose unit is its state's own. */
export const readingsOn = (r: SimulationResult, series: FermosSeries[]): NonNullable<TimeCourseProps['readings']> =>
  series
    .filter(hasRole)
    .filter((s) => normalizeUnit(s.unit) !== null && normalizeUnit(s.unit) === normalizeUnit(r.units[STATE_OF_ROLE[s.role]] ?? ''))
    .map((s) => ({ key: STATE_OF_ROLE[s.role], points: (s.points ?? []).map((p) => ({ t: p.t, value: p.value })), provenance: 'measured' }));

/** Where Design the vessel goes for a saved simulation (fermOS → Vessel). */
export const vesselPath = (simulationId: string) => `/fermos/vessel?simulation=${encodeURIComponent(simulationId)}`;
/** Where Simulate from a fit goes: the family the fit is of, started from it. */
export const simulateFromFitPath = (family: string, fitId: string) =>
  `/fermos/simulate?family=${encodeURIComponent(family)}&start=fit&fit=${encodeURIComponent(fitId)}`;

/**
 * A forecast (`POST /api/fermos/forecast`): its start values and length are its scope's overrides
 * (`fermos:forecast:<fit id>`: x0, s0, p0 and t_end), sent as inputs in the units the scope's specs name, each as
 * typed. Unset ones are the run's own; a changed one names the person who typed it, with the day it was typed: the
 * service stores each an assumption by name, and the forecast is assumed.
 */
export const fermosForecast = (
  req: {
    fitArtifactId?: string | null;
    fit?: KineticFit | null;
    overrides?: Override[];
    specs?: ParameterSpec[];
    by?: string;
    sample?: boolean;
  },
  signal?: AbortSignal,
) =>
  post<ForecastResult>(
    '/api/fermos/forecast',
    {
      fitArtifactId: req.fitArtifactId ?? null,
      fit: req.fit ?? null,
      inputs: inputsOf(req.overrides ?? [], req.specs ?? []),
      by: req.by ?? '',
      sample: req.sample ?? false,
    },
    signal,
  );

/** A deposition's series with a role, as the service takes them. */
export function fitSeriesOf(dep: Deposition, runbook: Runbook): FermosSeries[] {
  return seriesOf(dep, runbook).filter((s) => s.role).map((s) => ({ ...s, role: s.role }));
}

/** A deposition fermOS can fit: a biomass series of four or more readings. */
export function qualifies(dep: Deposition, runbook: Runbook | undefined): boolean {
  if (!runbook) return false;
  return seriesOf(dep, runbook).some((s) => s.role === 'biomass' && s.points.length >= 4);
}

const value = (fit: KineticFit, name: string) => fit.params?.find((p) => p.name === name)?.value;

/** The fitted closed form for one role at `t` hours, or null when the fit lacks it. */
function curveAt(fit: KineticFit, role: string, t: number): number | null {
  const x0 = value(fit, 'X0');
  const mu = value(fit, 'mu');
  const xmax = value(fit, 'Xmax');
  if (x0 == null || mu == null || xmax == null) return null;
  const denom = x0 + (xmax - x0) * Math.exp(-mu * t);
  const x = (x0 * xmax) / denom;
  const integral = xmax * t + (xmax / mu) * Math.log(denom / xmax);
  if (role === 'biomass') return x;
  const [z, a, b] = role === 'product' ? ['P0', 'alpha', 'beta'] : ['S0', 'gamma', 'delta'];
  const k0 = value(fit, z);
  const ka = value(fit, a);
  const kb = value(fit, b);
  if (k0 == null || ka == null || kb == null) return null;
  const sign = role === 'product' ? 1 : -1;
  return k0 + sign * (ka * (x - x0) + kb * integral);
}

/** The curve sampled at `n` points over `tmax` hours. */
export function curve(fit: KineticFit, role: string, tmax: number, n = 60): { t: number; value: number }[] {
  const out: { t: number; value: number }[] = [];
  for (let i = 0; i < n; i++) {
    const t = (tmax * i) / (n - 1);
    const v = curveAt(fit, role, t);
    if (v !== null && Number.isFinite(v)) out.push({ t, value: v });
  }
  return out;
}

/** A series that names the role it plays in the run. */
type RoledSeries = FermosSeries & { role: NonNullable<FermosSeries['role']> };
/** Whether a series names its role. */
const hasRole = (s: FermosSeries): s is RoledSeries => s.role != null;

/** The figure for one run: readings, residuals and the fitted curves. */
export function fitFigureSeries(series: FermosSeries[], fit: KineticFit | null): TrajectorySeries[] {
  const tmax = Math.max(1e-9, ...series.flatMap((s) => (s.points ?? []).map((p) => p.t)));
  return series.filter(hasRole).map((s) => {
    const q = fit?.quality?.find((x) => x.measureId === s.measureId);
    return {
      role: s.role,
      label: s.label,
      unit: s.unit,
      readings: (s.points ?? []).map((p, i) => ({ t: p.t, value: p.value, residual: q?.residuals?.[i] ?? null })),
      // The batch family has no closed form, so its fit draws no curve.
      fitted: fit?.params?.length && (fit.model ?? LOGISTIC) === LOGISTIC ? curve(fit, s.role, tmax) : undefined,
    };
  });
}


// ── fermOS → Vessel ──────────────────────────────
//
// The vessel a saved simulation (or, anaerobic, a saved fit) needs, designed by
// BioSTEAM in the service's Proforma worker. The browser asks and shows: the
// scope's parameters come from `GET /api/params/fermos:vessel:<id>` through the
// panel, a person's changes are the scope's overrides (the project's rows), and
// `POST /api/fermos/vessel` designs. Nothing here computes a value.

/** The flowsheet a fit is read through for a vessel: its titre, yield and batch time, as the ethanol flowsheet reads them (vessel.FIT_FLOWSHEET). */
export const VESSEL_FIT_FLOWSHEET = 'ethanol_glucose_v0';

/** The vessel scope of a simulation or a fit: `fermos:vessel:<artifact id>`. */
export const vesselScope = (sourceId: string) => `fermos:vessel:${sourceId}`;

type VesselType = NonNullable<VesselRequest['vesselType']>;

/** BioSTEAM's word for each vessel type (the `design` parameter's choices), to the request's. */
const VESSEL_TYPE_OF_DESIGN: Record<string, VesselType> = { 'Stirred tank': 'stirred-tank', 'Bubble column': 'bubble-column' };

/** The vessel type a person chose in the panel (their override of `design`), or null for BioSTEAM's own. */
export function vesselTypeOf(overrides: Override[]): VesselType | null {
  const chosen = overrides.find((o) => o.key === 'design');
  return chosen && typeof chosen.value === 'string' ? VESSEL_TYPE_OF_DESIGN[chosen.value] ?? null : null;
}

/** The design request: the source, the vessel type the person chose, every override of the scope as typed (an input in the unit its spec names), and who asks. */
export function vesselRequest(
  source: { simulation?: string | null; fit?: string | null },
  overrides: Override[],
  specs: ParameterSpec[],
  by: string,
): VesselRequest {
  return {
    simulation: source.simulation ?? null,
    fit: source.fit ?? null,
    vesselType: vesselTypeOf(overrides),
    inputs: inputsOf(overrides, specs),
    by,
  };
}

/** Design the vessel (`POST /api/fermos/vessel`): one `fermos.vessel` artifact, or the service's refusal in its words. */
export const designVessel = (req: VesselRequest, signal?: AbortSignal) => post<VesselDesign>('/api/fermos/vessel', req, signal);

/** Whether a design request names a scale: one of plant scale and batch volume, as the service needs (said above Design). */
export function scaleOf(overrides: Override[]): 'none' | 'one' | 'both' {
  const n = overrides.filter((o) => (o.key === 'plant_scale' || o.key === 'batch_volume') && typeof o.value === 'number').length;
  return n === 0 ? 'none' : n === 1 ? 'one' : 'both';
}
