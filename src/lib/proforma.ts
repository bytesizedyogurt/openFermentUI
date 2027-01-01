// The browser's side of Proforma's simulator.
//
// The simulator's status, the shelf's scenario flowsheets and their runs, and the library plants' runs on their
// default values. The service runs BioSTEAM and keeps every run as an artifact; with it down this says so, and
// nothing stands in for a result. Shares lib/http.ts's call. The shapes the service returns are generated from its
// models into src/api/types.gen.ts (ADR-007); the sliders' grid (`ResultGrid`) is saved here.
import type { components } from '@/api/types.gen';
import { ONTOLOGY, fieldName } from '@/data/ontology';
import { overrideEnds, useStore } from '@/store';
import { ServiceDown, ServiceRefused, call } from './http';
import { fmt } from '@/engine/units';
import { inputsOf, type Override, type ParameterSpec } from './params';
import type { Artifact, BasisInput, BasisSource, ComputedBasis, EngineRun, Provenance } from './studies';

export { ServiceDown as ProformaDown };

type S = components['schemas'];

/** `GET /api/proforma/status`: the simulator worker's state, with its error when it failed to start. */
export type SimulatorStatus = S['SimulatorStatus'];
/** A scenario made in Proforma, saved whole in the project's rows (`GET /api/state`, `scenarios`). */
export type Scenario = S['ProformaScenario'];
/** A flowsheet on the shelf, with the inputs it declares and what it leaves out (`GET /api/proforma/shelf`). */
export type FlowsheetInfo = S['FlowsheetInfo'];
/** A scenario bound by the service, each input with its source (`GET /api/proforma/scenarios`, `/bind`). */
export type ProformaScenarioInfo = S['ProformaScenarioInfo'];
export type ScenarioInput = S['ScenarioInput'];
/** `POST /api/proforma/run`: what a run is asked with, and what it answers. */
export type ProformaRunRequest = S['ProformaRunRequest'];
export type ProformaRunResult = S['ProformaRunResult'];
export type HistogramBin = S['HistogramBin'];
export type InputSensitivity = S['InputSensitivity'];
export type ProformaGrid = S['ProformaGrid'];
/** A run's flowsheet and its tables, as a `proforma.run` artifact stores them. */
export type ProformaTables = S['ProformaTables'];
export type StreamRow = S['StreamRow'];
export type UnitRow = S['UnitRow'];
export type UtilityDuties = S['UtilityDuties'];
export type TeaBreakdown = S['TeaBreakdown'];
/** A plant's package test (ADR-013), and one value of it held alongside a run. */
export type PackageRegression = S['PackageRegression'];
export type RegressionCheck = S['RegressionCheck'];
/** A scenario's yield alongside the geneOS ceilings of its organism (`GET /api/proforma/ceiling-check`). */
export type CeilingCheck = S['CeilingCheck'];
export type CeilingRow = S['CeilingRow'];
/** A fermOS fit, forecast or simulation with what it can feed a flowsheet (`GET /api/fermos/fits`). */
export type FermosFitInfo = S['FermosFitInfo'];
/** A saved vessel design and a saved train run, as a scenario built from both names them. */
export type VesselSummary = S['VesselSummary'];
export type TrainSummary = S['TrainSummary'];

/** The cost lines a run's grid holds, one slider reading each. */
export type CostLine = 'capex' | 'media' | 'utilities' | 'labor' | 'downstream' | 'other';

interface SensitivityRow {
  assumption: string;
  lowPct: number;
  hiPct: number;
}

/** A sweep's prices over its grid, in the arrays the sliders interpolate (`asResultGrid`). */
export interface ResultGrid {
  modelId: string;
  dims: { key: string; values: number[] }[];
  msp: Float64Array;
  costLines: Record<CostLine, Float64Array>;
  sensitivity: SensitivityRow[];
}

/** What the simulator's status means for the next run; null when it is ready. */
export const SIMULATOR_SAYS: Record<SimulatorStatus['status'], string | null> = {
  cold: 'The simulator starts with the first run, which takes about a minute longer.',
  starting: 'The simulator is starting. This takes about a minute.',
  ready: null,
  failed: 'The simulator failed to start.',
};

export const proformaStatus = (signal?: AbortSignal) => call<SimulatorStatus>('/api/proforma/status', { signal });

// ── The shelf ─────────────────────────────────────

/**
 * The flowsheets a scenario can name, as `GET /api/proforma/shelf` serves
 * them. The toy never comes.
 */
export const proformaShelf = (signal?: AbortSignal) => call<FlowsheetInfo[]>('/api/proforma/shelf', { signal });

// ── The library plants' runs ──────────────────────

/** Where a reference plant's page lives ('reference' is reserved under /proforma). */
export const referencePath = (plant: string) => `/proforma/reference/${encodeURIComponent(plant)}`;

/**
 * Whether the service has no such endpoint, rather than no such run: FastAPI's
 * own 404 or 405, or the built app's static mount answering a path no /api
 * route holds (a 404 with no JSON body).
 */
const noEndpoint = (e: unknown) =>
  (e instanceof ServiceRefused && (e.status === 405 || (e.status === 404 && e.message === 'Not Found'))) ||
  (e instanceof ServiceDown && /returned error 40[45]\./.test(e.message));

/** The values a plant's own package test asserts, read by the service from the installed file; null when it has none. */
export const libraryRegression = (plant: string, signal?: AbortSignal) =>
  call<PackageRegression | null>(`/api/library/${encodeURIComponent(plant)}/regression`, { signal });

/** The origins of a value a run set for itself (the service's `basis.SET_ORIGINS`). */
const SET_ORIGINS = new Set(['person-assumption', 'model-estimate', 'measurement']);

/** Whether a saved engine run ran on its package's own values: it set no value of its own. */
const onOwnValues = (run: EngineRun): boolean => run.inputs.every((i) => !SET_ORIGINS.has(i.quantity.origin?.kind ?? ''));

/**
 * A library plant's reference run among the project's runs (newest first, as `GET /api/runs` lists them): its newest
 * run that computed, on its package's own values, in the configuration a run of it takes when none is named
 * (`configuration`, the plant's default as `runnable` orders it: the library interface runs a plant that takes
 * configurations in its default, and keeps the run under it). Null when the project has none.
 */
export function referenceRunOf(plant: string, runs: EngineRun[], configuration: string | null = null): EngineRun | null {
  return (
    runs.find(
      (r) =>
        r.tool === LIBRARY_RUN_TOOL &&
        r.plant === plant &&
        (r.configuration ?? null) === configuration &&
        r.status === 'done' &&
        !!r.artifactId &&
        onOwnValues(r),
    ) ?? null
  );
}

// ── Runs saved from the retired reference entries ─────────

/**
 * The library plant each of the shelf's retired reference entries built, by the entry's id (the service's
 * `proforma.RETIRED_PLANTS`): a run a person saved from an entry before it retired stays theirs.
 */
const RETIRED_PLANTS: Readonly<Record<string, string>> = { cornstover_benchmark: 'cornstover', corn_drygrind: 'corn' };

/** The tools a run saved from a retired entry was saved under: a reference run, and the benchmark. */
const KEPT_REFERENCE_TOOLS: readonly string[] = ['proforma.reference', 'proforma_benchmark'];

/** The retired entry a saved run was made from: a reference run's flowsheet, the corn stover entry for the benchmark; null for any other artifact. */
export function retiredEntryOf(a: Artifact): string | null {
  if (a.tool === 'proforma_benchmark') return 'cornstover_benchmark';
  if (a.tool !== 'proforma.reference') return null;
  const named = (a.output as Record<string, unknown> | undefined)?.flowsheet ?? a.inputs.find((i) => i.name === 'flowsheet')?.value;
  return typeof named === 'string' && named in RETIRED_PLANTS ? named : null;
}

/** The runs the project saved from the retired entries (`GET /api/biorepo/artifacts?tool=`), newest first. */
export const keptReferenceRuns = (signal?: AbortSignal) =>
  call<Artifact[]>(`/api/biorepo/artifacts?${KEPT_REFERENCE_TOOLS.map((t) => `tool=${encodeURIComponent(t)}`).join('&')}`, { signal });

/** One artifact the service keeps (`GET /api/biorepo/artifacts/{id}`). */
export const proformaArtifact = (id: string, signal?: AbortSignal) =>
  call<Artifact>(`/api/biorepo/artifacts/${encodeURIComponent(id)}`, { signal });

/** `GET /api/proforma/runs?scenarioId=`: a scenario's newest run on the service, or none. */
export type ScenarioRunsResponse = S['ScenarioRunsResponse'];

/**
 * The newest run the service holds for a scenario: the `proforma.run` whose basis names it, made in any browser, by
 * Postdoc's run_flowsheet or by the API, the one pureOS and selling_price read. Null when it has none, or when the
 * service predates the read (the page then falls back to the run this browser kept).
 */
export async function proformaNewestRun(scenarioId: string, signal?: AbortSignal): Promise<Artifact | null> {
  try {
    const r = await call<ScenarioRunsResponse>(`/api/proforma/runs?scenarioId=${encodeURIComponent(scenarioId)}`, { signal });
    return r.artifact ?? null;
  } catch (e) {
    if (noEndpoint(e)) return null;
    throw e;
  }
}

/**
 * Which run a reader shows: the service's newest when it answered with one (it has every run any browser made, this
 * one's included), else the run this browser kept.
 */
export const newestRunId = (served: Artifact | null | undefined, kept: string | null | undefined): string | null => served?.id ?? kept ?? null;

/** A time the service wrote (ISO, in UTC), as a date and a minute that say they are UTC. */
export const stamp = (iso: string) => `${iso.replace('T', ' ').slice(0, 16)} UTC`;

/** Words with every ISO time in them written as `stamp` writes one: the day and the minute, UTC named where the time names it. */
export const stampsIn = (words: string) =>
  words.replace(/\b(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]00:00)?/g, (_m, day: string, hm: string, z?: string) =>
    `${day} ${hm}${z ? ' UTC' : ''}`,
  );

/**
 * A note as a page shows it, the build's own decision tags dropped: a leading `D8: `, and a parenthesis anywhere naming
 * a decision (`(D5 as built, 4)`), a build document (`(OF-BLD-020 §3.2 added the field)`) or a rule's constant
 * (`(CARBON_RULE)`, `(kinetics.RUN_OUT_SHARE)`), and the service's names for its own steps in plain words. A basis keeps the words whole, its id hashing them, and so does a CSV;
 * the full words stay in a title.
 */
const LEADING_TAG = /^D\d+:\s+/;
const TAG = /\s*\((?:D\d+\b[^()]*|OF-[A-Z]+-\d+[^()]*|Appendix \d+[^()]*|(?:[a-z_]+\.)?[A-Z][A-Z0-9]*_[A-Z0-9_]+)\)/g;
/** What the service's stored notes call its own steps, and the words a page shows for each. */
const PHRASES: [RegExp, string][] = [
  [/, said so\b/g, ''],
  [/\btyped (?=on \d|by )/g, 'entered '],
  [/\bthe package's test holds no values for this plant\b/g, 'The package has no test values for this plant'],
  [/ through the aggregate gate\b/g, ''],
  [/\ba fit a person chooses\b/g, 'a fit you choose'],
  [/\ba kept (simulation|artifact)\b/g, 'a saved $1'],
  [/\ba named person's assumption\b/g, 'your assumption'],
  [/\ba reading deposited at the bench\b/g, 'a bench measurement'],
  [/\bNo record of (.+?) binds\b/g, 'No matching record of $1 was found'],
  [/\bbinds it when it names\b/g, 'is used when it names'],
  [/ geneOS → Model lists the shelf\./g, ''],
  [/\bnothing the tree can read: no host is chosen, and the yield binds no record of a catalogued strain\b/g, 'not known, because no host is chosen and the yield uses no record of a catalogued strain'],
  [/\bNo reaction network on geneOS's shelf is of this scenario's organism\b/g, "geneOS has no reaction network for this scenario's organism"],
  [/\bso no ceiling bounds this yield\b/g, 'so there is no maximum to compare this yield with'],
  [/\bComputed on read and kept nowhere: the binding and the run keep the yield as bound\b/g, 'This check changes no input and no run'],
  [/\bgeneOS → Model\b/g, 'geneOS → Maximum yield'],
  [/\b(?:\w+_v\d+ )?(?:kinetic )?(fit|simulation|forecast|run|artifact) [0-9a-f]{12,64}\b/g, 'a saved $1'],
  [/\b(\w+)'s default, from \1\._init's signature/g, "the default of BioSTEAM's $1"],
];
/** A record field's id in a stored note, and its name as a sentence says it: lower case, its symbol dropped. */
const FIELD_ID = new RegExp(`\\b(?:${ONTOLOGY.map((f) => f.id).join('|')})\\b`, 'g');
export const fieldWords = (id: string) => fieldName(id).replace(/ \([^()]*\)$/, '').replace(/^(?!Luedeking)[A-Z](?=[a-z])/, (c) => c.toLowerCase());
/** The first sentence of a flowsheet's description, without its remarks in brackets. */
export const firstSentence = (description: string) => description.replace(/\s*\([^()]*\)/g, '').split(/(?<=\.)\s/)[0];
/** A value that waits, by what the service says can give it one: `waits for a source: a, b, c. …`. */
const WAITS_FOR = /^waits for a source: ([^.]+)/;
const needs = (list: string) => {
  const ways = list.split(', ');
  const last = ways.pop()!;
  return `Needs a value from ${ways.length && !/ or /.test(last) ? `${ways.join(', ')} or ${last}` : [...ways, last].join(', ')}`;
};
export const plainNote = (note: string) =>
  stampsIn(
    PHRASES.reduce((s, [said, shown]) => s.replace(said, shown), note.replace(LEADING_TAG, '').replace(TAG, ''))
      .replace(WAITS_FOR, (_m, list: string) => needs(list))
      .replace(FIELD_ID, fieldWords)
      .replace(/\s+([.,;:])/g, '$1')
      .trim(),
  );

/** A price read from a run, with the words that say per what. */
export interface PriceRead {
  value: number;
  basis: string;
  /** The 5th and 95th percentiles when the run drew a distribution. */
  low: number | null;
  high: number | null;
  /** What the value is: the package's own price, or the median of the samples. */
  reads: string;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/**
 * A library run's price, from its artifact's output or the outputs its row holds: the product's price its TEA solves at
 * the package's rate of return (`price.solvedPrice`, in the unit `price.units` names), else the product's price as the
 * package sets it. Null when the run has neither (a plant that has no TEA). The words say which it is; nothing is
 * computed here.
 */
export function libraryPrice(output: Record<string, unknown>): PriceRead | null {
  const price = rec<unknown>(output.price);
  const units = rec<unknown>(price.units);
  const product = typeof price.product === 'string' ? price.product : 'the product';
  const solved = num(price.solvedPrice);
  const unitOf = (key: string) => (typeof units[key] === 'string' ? (units[key] as string) : 'USD/kg');
  if (solved != null)
    return { value: solved, basis: `${unitOf('solvedPrice')} of ${product}`, low: null, high: null, reads: 'solved by the TEA at the package\u2019s rate of return' };
  const set = num(price.packagePrice);
  return set == null ? null : { value: set, basis: `${unitOf('packagePrice')} of ${product}`, low: null, high: null, reads: 'configured price from the package' };
}

/**
 * The price a run saved as `price.solvedPrice` among its outputs, which library runs and scenario runs both have, with
 * its unit and what the unit is reckoned on (`basis`, empty where the run states none). Null where the run saved none.
 */
export function solvedPriceOf(run: EngineRun): { value: number; unit: string; basis: string } | null {
  const q = arr<S['RunInput']>(run.outputs.values).find((v) => v.name === 'price.solvedPrice')?.quantity;
  const value = num(q?.value);
  return q && value != null ? { value, unit: q.unit, basis: q.basis ?? '' } : null;
}

// ── Held to its package's own test (ADR-013) ────────────────────────────

/** A value as a regression table prints it: thousands grouped, else five significant figures. */
const sig = (v: number | null | undefined, n = 5): string => {
  if (v == null || !Number.isFinite(v)) return '\u2014';
  if (Math.abs(v) >= 1000) return Math.round(v).toLocaleString('en-US');
  // A share far below a thousandth reads as a power of ten (2.40×10⁻⁹), as every other figure on the page writes one.
  if (v !== 0 && Math.abs(v) < 1e-3) return fmt(v);
  return String(Number(v.toPrecision(n)));
};
/** A share as a percentage, for the relative difference and the tolerance. */
const pct = (v: number | null | undefined): string => (v == null || !Number.isFinite(v) ? '\u2014' : `${sig(v * 100, 2)} %`);

/** One row of a package test held alongside a run: the test's value, and what the run measured for its expression. */
interface RegressionRow {
  expression: string;
  label: string;
  unit: string;
  package: number;
  rtol: number;
  measured: number | null;
  relDiff: number | null;
  within: boolean | null;
}

/** The rows: the run's checks when it ran, else the package's values with nothing alongside them. */
export function regressionRows(regression: PackageRegression | null, checks: RegressionCheck[], ran: boolean): RegressionRow[] {
  if (ran && checks.length) return checks.map((c) => ({ ...c }));
  return (regression?.values ?? []).map((v) => ({ ...v, measured: null, relDiff: null, within: null }));
}

/** The table a package test is shown and exported in: its headers, and each row as the cells print it. */
export function regressionTable(rows: RegressionRow[]) {
  const headers = ['Quantity', 'Expression', 'Unit', "Package's value", 'This run', 'Relative difference', 'Tolerance', 'Within'];
  const body = rows.map((r) => [
    r.label,
    r.expression,
    r.unit || '\u2014',
    sig(r.package),
    sig(r.measured),
    r.relDiff == null ? (r.measured != null && r.package === 0 ? 'package value is zero' : '\u2014') : pct(r.relDiff),
    pct(r.rtol),
    r.within == null ? 'not run' : r.within ? 'within' : 'outside',
  ]);
  return { headers, rows: body };
}

/** The price of a run's samples: their median and their 5th to 95th percentile, or the one price they all gave. */
function sampledPrice(quantiles: Record<string, unknown>, sensitivity: unknown, basis: string): PriceRead | null {
  const [p5, p50, p95] = [num(quantiles.p5), num(quantiles.p50), num(quantiles.p95)];
  if (p50 == null) return null;
  if (p5 === p95 && Array.isArray(sensitivity) && !sensitivity.length)
    return { value: p50, basis, low: null, high: null, reads: 'the same in every sample that solved' };
  return { value: p50, basis, low: p5, high: p95, reads: 'median of the samples that solved' };
}

/**
 * A scenario run's price (a `proforma.run` artifact, D1): the median of the
 * feasible samples with their 5th to 95th percentile, else the base case's
 * price. The basis is the run's flowsheet's, from the shelf.
 */
export function runPrice(art: Artifact, shelf: FlowsheetInfo[]): PriceRead | null {
  const o = art.output as Record<string, unknown>;
  const flowsheet = typeof o.flowsheet === 'string' ? o.flowsheet : null;
  const basis = shelf.find((f) => f.id === flowsheet)?.priceBasis ?? 'price basis not available';
  const q = (o.quantiles ?? {}) as Record<string, unknown>;
  const sampled = sampledPrice(q, o.sensitivity, basis);
  if (sampled) return sampled;
  const base = num(o.basePrice);
  return base == null ? null : { value: base, basis, low: null, high: null, reads: 'base case' };
}

/**
 * How a scenario's inputs stand, for its card on the index. With the service's binding (`GET /api/proforma/bind` for
 * the scenario's flowsheet, as its page asks), an input is bound to records, assumed, or waiting; when the service
 * could not be asked, the shelf says which inputs can bind to records, and no more (the card once said four bound
 * where the service bound three).
 */
/**
 * Whether a basis source is a deposition's reading a run set (the service's `basis.is_measurement`): a deposition
 * naming one reading, `<deposition id>/<entry id>`, its note saying when it was taken. A deposition naming a whole
 * series is the record a kinetic fit depends on.
 */
export function isReading(source: BasisSource | null | undefined): boolean {
  return (
    source?.kind === 'deposition' && /^[^/\s]{1,200}\/[^/\s]{1,200}$/.test(source.id ?? '') && /^measured on \S/.test(source.note ?? '')
  );
}

/**
 * What binds an input the service read from a saved artifact with no fit chosen for it, in words: the vessel design a
 * custom_train_v1 scenario names (its source's note says so, composite.py), else a saved artifact.
 */
function keptBindingWords(source: BasisSource | null | undefined): string {
  return /vessel design/.test(source?.note ?? '') ? 'the vessel design' : 'a saved artifact';
}

interface InputCounts {
  total: number;
  /** Bound to records by the service, or, with no binding to read, inputs that can bind to records. */
  records: number;
  /** Set to a deposition's reading: a value the service binds as a named one, its source the reading. */
  measured: number;
  /**
   * Inputs a person chose a fermOS fit for in this project, counted from the choice: the index binds without the
   * fits, so it says "with a fermOS fit chosen", never that the service bound one.
   */
  computed: number;
  /**
   * Inputs the service bound to a saved artifact with no fit chosen for them: a custom_train_v1 scenario's plant
   * scale, read from the vessel design it names (`binding` 'artifact'), counted by what binds each (`keptBy`).
   */
  kept: number;
  /** What binds each input counted in `kept`, in words and in the order met: "the vessel design", "a kept artifact". */
  keptBy: string[];
  assumed: number;
  conventions: number;
  waiting: number;
  /** True when `records` counts what the service bound; false when it counts what can bind. */
  bound: boolean;
}

export function inputCounts(
  scenario: Scenario,
  info: ProformaScenarioInfo | null,
  shelf: FlowsheetInfo[],
  /** The scenario's overrides: each wins over the records and any fit for its input. */
  typedValues: { key: string; origin?: string }[],
  fits: Record<string, string> = {},
): InputCounts | null {
  const typed = new Set(typedValues.filter((a) => a.origin !== 'measurement').map((a) => a.key));
  const read = new Set(typedValues.filter((a) => a.origin === 'measurement').map((a) => a.key));
  const flowsheet = shelf.find((f) => f.id === (scenario.flowsheetId ?? scenario.modelId));
  if (info) {
    // The binding has no convention (a run states it in its basis), and the scenario page lists it among the inputs,
    // so the card counts it from the shelf as the page does.
    const conventions = flowsheet ? flowsheet.inputs.filter((i) => i.kind === 'convention').length : 0;
    const c: InputCounts = { total: info.inputs.length + conventions, records: 0, measured: 0, computed: 0, kept: 0, keptBy: [], assumed: 0, conventions, waiting: 0, bound: true };
    for (const i of info.inputs) {
      if (read.has(i.key) || (!typed.has(i.key) && isReading(i.source))) c.measured++;
      else if (typed.has(i.key) || i.binding === 'assumption') c.assumed++;
      else if (fits[i.key]) c.computed++;
      else if (i.binding === 'artifact') {
        c.kept++;
        const by = keptBindingWords(i.source);
        if (!c.keptBy.includes(by)) c.keptBy.push(by);
      } else if (i.binding === 'records') c.records++;
      else c.waiting++;
    }
    return c;
  }
  if (!flowsheet) return null;
  const c: InputCounts = { total: flowsheet.inputs.length, records: 0, measured: 0, computed: 0, kept: 0, keptBy: [], assumed: 0, conventions: 0, waiting: 0, bound: false };
  for (const i of flowsheet.inputs) {
    if (i.kind === 'convention') c.conventions++;
    else if (read.has(i.key)) c.measured++;
    else if (typed.has(i.key)) c.assumed++;
    else if (fits[i.key]) c.computed++;
    else if (i.fields.length > 0) c.records++;
    else c.waiting++;
  }
  return c;
}

// ── The BioSTEAM scenario, and the scenario run contract ─────────
//
// OF-BLD-019 §3.2 is the browser's side of the contract §2.3 builds in the
// service, names included:
//
//   (b) GET  /api/proforma/scenarios?host=  every BioSTEAM scenario the
//       project keeps, bound (`ProformaScenarioInfo`, carrying its `flowsheet`);
//   (c) GET  /api/proforma/bind?flowsheet=&host=  the same shape for a flowsheet, id and name empty: what a scenario
//       shows as its inputs, the page's binding of every scenario of the project; the toy or an unknown id is a
//       refusal with a message;
//   (d) POST /api/proforma/run  a scenario by its id and its flowsheet, bound
//       as (c) binds it, with the request's overrides. Inputs that still wait
//       are a 422 listing them.

/** What a binding is asked with: the host filter. */
interface BindAsk {
  host: string | null;
  /** The fermOS fits a person chose, by input key; sent to (c) alone. */
  fits?: Record<string, string>;
  /** A scenario on `custom_train_v1` names the vessel design and the train run it is built from. */
  vessel?: string | null;
  trainRun?: string | null;
}

const bindQuery = (ask: BindAsk, extra: Record<string, string> = {}) => {
  const q = new URLSearchParams(extra);
  if (ask.host) q.set('host', ask.host);
  if (ask.fits && Object.keys(ask.fits).length > 0) q.set('fits', JSON.stringify(ask.fits));
  if (ask.vessel) q.set('vessel', ask.vessel);
  if (ask.trainRun) q.set('trainRun', ask.trainRun);
  return q.toString();
};

/**
 * (b) The project's BioSTEAM scenarios, each bound by the service: every one the project's, a scenario on
 * custom_train_v1 with its vessel design and train run, one whose binding is refused with the words (`refused`).
 */
export const proformaScenarios = (ask: BindAsk, signal?: AbortSignal) =>
  call<ProformaScenarioInfo[]>(`/api/proforma/scenarios?${bindQuery(ask)}`, { signal });

/**
 * (c) A flowsheet's inputs, bound as the service binds a scenario of it: the page's binding of every scenario, its
 * flowsheet named, so a scenario this browser has not yet saved binds as a saved one does (ADR-014). A service that
 * predates the endpoint says so.
 */
export async function proformaBind(flowsheet: string, ask: BindAsk, signal?: AbortSignal): Promise<ProformaScenarioInfo> {
  try {
    return await call<ProformaScenarioInfo>(`/api/proforma/bind?${bindQuery(ask, { flowsheet })}`, { signal });
  } catch (e) {
    if (!noEndpoint(e)) throw e;
    throw new ServiceRefused(404, 'This version of the service can’t match scenario inputs to records.');
  }
}

/** What the page posts to run a scenario: `ProformaRunRequest`, its flowsheet named. */
interface RunAsk {
  scenarioId: string;
  /** The scenario's flowsheet; the service holds a saved scenario to its own, and binds one not yet saved by it. */
  flowsheet?: string | null;
  /**
   * A person's changes in the parameter panel: the scope `proforma:<scenarioId>`'s overrides, each a named assumption
   * that wins over the records and any fit for its input (`runOverrides`), sent as typed inputs (`runBody`).
   */
  overrides: Override[];
  /**
   * The scope's parameters, each with the unit a change to it is sent in
   * (`runSpecs`): the panel's specs when it has answered, else the
   * flowsheet's inputs as the shelf states them.
   */
  specs: Pick<ParameterSpec, 'key' | 'unit'>[];
  /** The person asking: the run's row is created by them. */
  by: string;
  host: string | null;
  /** The fermOS fits a person chose, by input key. */
  fits?: Record<string, string>;
  /** The vessel design and the train run a scenario on `custom_train_v1` is built from. */
  vessel?: string | null;
  trainRun?: string | null;
}

/**
 * The overrides a run carries: the scenario's scope's own, of the inputs its flowsheet takes; an override of an input
 * the flowsheet no longer takes stays with the project and is not sent.
 */
function runOverrides(scoped: Override[], keys: string[]): Override[] {
  const takes = new Set(keys);
  return scoped.filter((o) => takes.has(o.key));
}

/**
 * The overrides a scenario's run carries (main-15/26): for a scenario built from a vessel and a train (`composite`),
 * every override of its scope, its Finance group's included, whether or not the parameter panel has answered (the
 * service splits the finance from the inputs, and refuses with a message a key it does not take); for any other, the
 * overrides of the inputs its flowsheet takes, as before.
 */
export function scenarioRunOverrides(
  scoped: Override[],
  ask: { inputs: string[]; finance: string[]; composite: boolean },
): Override[] {
  return ask.composite ? [...scoped] : runOverrides(scoped, [...ask.inputs, ...ask.finance]);
}

/**
 * The parameters a scenario's changes are sent in the units of: the panel's specs when it has answered (a composite's
 * Finance group among them), else the scenario's inputs as the service bound them, and the flowsheet's inputs as the
 * shelf states them for a key the binding lacks (`inputsOf` reads the last spec of a key, so the bound inputs come
 * last). A change to a key none of them names goes with no unit, and the service refuses it with a message; a
 * composite's run waits for its panel, which names its Finance group's units.
 */
export function runSpecs(
  panel: { specs: Pick<ParameterSpec, 'key' | 'unit'>[] } | null,
  flowsheet: Pick<FlowsheetInfo, 'inputs'> | null,
  bound: { inputs: { key: string; unit: string }[] } | null = null,
): Pick<ParameterSpec, 'key' | 'unit'>[] {
  return panel?.specs ?? [...(flowsheet?.inputs ?? []), ...(bound?.inputs ?? [])];
}

/**
 * A request body as the service reads it, the fields `K` left to the defaults the service has: the generated type
 * writes a field with a default as one every body carries, and a body that leaves it out takes the service's own.
 */
type Body<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;

/** The body `runProformaScenario` posts, as the service reads it (`ProformaRunRequest`); the service draws its own number of samples. */
export function runBody(ask: RunAsk): Body<ProformaRunRequest, 'samples'> {
  // `flowsheet` names the scenario's own (a saved scenario is held to it, one not yet saved binds by it, ADR-014),
  // and `fits` goes only when a person chose one. A person's values go as typed inputs, each turned from its Override
  // by params.ts's one function, in its parameter's unit; the service converts each back into that Override at its
  // interface and refuses any field the request does not name.
  return {
    scenarioId: ask.scenarioId,
    inputs: inputsOf(ask.overrides, ask.specs),
    by: ask.by,
    host: ask.host,
    seed: 0,
    ...(ask.flowsheet ? { flowsheet: ask.flowsheet } : {}),
    ...(ask.fits && Object.keys(ask.fits).length > 0 ? { fits: ask.fits } : {}),
    // A composite's parts.
    ...(ask.vessel || ask.trainRun ? { vessel: ask.vessel ?? null, trainRun: ask.trainRun ?? null } : {}),
  };
}

/** (d) Run a scenario; the service stores the run as one `proforma.run` artifact. */
export const runProformaScenario = (ask: RunAsk, signal?: AbortSignal) => {
  const body = runBody(ask);
  return call<ProformaRunResult>('/api/proforma/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
};

// ── A fermOS fit feeds the fermenter ─────────────
//
// The fits fermOS keeps, each with what it can feed a flowsheet's titre,
// yield and productivity and why not, as the service computes them from the
// artifact: the browser shows them and keeps which artifact a person chose
// for which input (`proformaFits`, the project's rows), and computes no value.

/**
 * Every kinetic fit, forecast and simulation fermOS keeps, with what it can feed `flowsheet`: `GET /api/fermos/fits`.
 */
export async function fermosFits(flowsheet: string, signal?: AbortSignal): Promise<FermosFitInfo[]> {
  try {
    return await call<FermosFitInfo[]>(`/api/fermos/fits?flowsheet=${encodeURIComponent(flowsheet)}`, { signal });
  } catch (e) {
    if (!noEndpoint(e)) throw e;
    throw new ServiceRefused(404, 'This version of the service can’t list fermOS fits.');
  }
}

/** The inputs a fit can feed, each to its artifact: what choosing it binds. */
export const fitsFrom = (info: FermosFitInfo): Record<string, string> =>
  info.refused ? {} : Object.fromEntries(info.feeds.filter((f) => !f.refused && f.value != null).map((f) => [f.key, info.artifactId]));

/** What a fermOS artifact is, with the reason. */
export const FIT_TOOL_WORDS: Record<string, string> = { kinetic_fit: 'kinetic fit', growth_forecast: 'forecast', 'fermos.simulation': 'simulation' };

/** The scenario page a fit is sent to, with the fit to attach when it opens. */
export const sendFitPath = (scenarioId: string, artifactId: string) =>
  `/proforma/scenario/${encodeURIComponent(scenarioId)}?fit=${encodeURIComponent(artifactId)}`;

// ── The geneOS ceiling check ─────────────────────
//
// A scenario's fermenter yield alongside the newest stored geneOS ceiling of each shelf model of its organism, on its
// flowsheet's sugar, as the service computes it on read. A flag, never a bound: nothing here computes a number, and
// the binding and the run are untouched.

/** What the check is asked with: the scenario as its page binds it. */
interface CeilingAsk {
  scenarioId: string;
  /** The scenario's flowsheet; the service holds a saved scenario to its own. */
  flowsheet?: string | null;
  host: string | null;
  /** The fermOS fits a person chose, by input key. */
  fits?: Record<string, string>;
  /** The yield's override, when a person typed one; the rest do not bear on the check. */
  overrides?: Override[];
  /** The parameters the yield's change is sent in the unit of (`runSpecs`); a key they lack goes with no unit. */
  specs?: Pick<ParameterSpec, 'key' | 'unit'>[];
}

/** The query `ceilingCheck` sends: the yield's change as a typed input in its unit, as a run sends it. */
export function ceilingQuery(ask: CeilingAsk): URLSearchParams {
  const q = new URLSearchParams({ scenarioId: ask.scenarioId });
  if (ask.flowsheet) q.set('flowsheet', ask.flowsheet);
  if (ask.host) q.set('host', ask.host);
  if (ask.fits && Object.keys(ask.fits).length > 0) q.set('fits', JSON.stringify(ask.fits));
  if (ask.overrides && ask.overrides.length > 0) q.set('inputs', JSON.stringify(inputsOf(ask.overrides, ask.specs ?? [])));
  return q;
}

/** `GET /api/proforma/ceiling-check`: a service that predates it says so. */
export async function ceilingCheck(ask: CeilingAsk, signal?: AbortSignal): Promise<CeilingCheck> {
  const q = ceilingQuery(ask);
  try {
    return await call<CeilingCheck>(`/api/proforma/ceiling-check?${q.toString()}`, { signal });
  } catch (e) {
    if (!noEndpoint(e)) throw e;
    throw new ServiceRefused(404, 'This version of the service can\u2019t compare this scenario\u2019s yield with a geneOS maximum yield.');
  }
}

// ── One run, as every reader reads it ──────────────────────────────

/** The tool every scenario run is saved under (proforma.RUN). */
export const RUN_TOOL = 'proforma.run';

/**
 * One run of a scenario, read from its `proforma.run` artifact, or from the run's answer, which has the same output:
 * the price's samples, the sensitivity, the base case and its tables. Nothing here is recomputed; a run stored before
 * the tables reads with empty ones.
 */
export interface RunView {
  artifactId: string;
  /** When the run was computed, and how long it took, when its artifact says. */
  createdAt: string | null;
  durationMs: number | null;
  provenance: Provenance;
  basis: ComputedBasis;
  /** The scenario its basis names (an input named `scenario`), when it names one. */
  scenarioId: string | null;
  flowsheet: string | null;
  /** Each input's base value, in the input's unit. Empty for a run that has no scenario inputs. */
  base: Record<string, number>;
  basePrice: number | null;
  /** Why the base case could not run, in the service's words. */
  baseInfeasible: string | null;
  quantiles: Record<string, number>;
  histogram: HistogramBin[];
  sensitivity: InputSensitivity[];
  samples: number;
  feasible: number;
  infeasible: Record<string, number>;
  /** Null when the flowsheet declares no grid inputs. */
  grid: ProformaGrid | null;
  readBack: Record<string, number>;
  tables: ProformaTables;
}

const arr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const rec = <T,>(v: unknown): Record<string, T> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, T>) : {});
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);

function tablesOf(o: Record<string, unknown>, inputs: BasisInput[]): ProformaTables {
  return {
    flowsheet: str(o.flowsheet) ?? str(inputs.find((i) => i.name === 'flowsheet')?.value),
    tablesSource: str(o.tablesSource),
    tea: (o.tea as TeaBreakdown | null | undefined) ?? null,
    streams: arr<StreamRow>(o.streams),
    units: arr<UnitRow>(o.units),
    utilities: (o.utilities as UtilityDuties | null | undefined) ?? null,
    diagram: str(o.diagram),
    diagramNote: str(o.diagramNote),
    unitOrder: arr<string>(o.unitOrder),
    tableUnits: rec<string>(o.tableUnits),
  };
}

function viewOf(o: Record<string, unknown>, head: Pick<RunView, 'artifactId' | 'createdAt' | 'durationMs' | 'provenance' | 'basis'>): RunView {
  const tables = tablesOf(o, head.basis.inputs);
  const grid = o.grid as ProformaGrid | null | undefined;
  return {
    ...head,
    scenarioId: str(head.basis.inputs.find((i) => i.name === 'scenario')?.value),
    flowsheet: tables.flowsheet,
    base: rec<number>(o.base),
    basePrice: num(o.basePrice),
    baseInfeasible: str(o.baseInfeasible),
    quantiles: rec<number>(o.quantiles),
    histogram: arr<HistogramBin>(o.histogram),
    sensitivity: arr<InputSensitivity>(o.sensitivity),
    samples: num(o.samples) ?? 0,
    feasible: num(o.feasible) ?? 0,
    infeasible: rec<number>(o.infeasible),
    grid: grid && Array.isArray(grid.dims) && grid.dims.length > 0 ? grid : null,
    readBack: rec<number>(o.readBack),
    tables,
  };
}

/** A run as its artifact keeps it, or null when the artifact is not a scenario run. */
export function runViewOfArtifact(art: Artifact): RunView | null {
  if (art.tool !== RUN_TOOL) return null;
  return viewOf(art.output, {
    artifactId: art.id,
    createdAt: art.createdAt,
    durationMs: art.durationMs,
    provenance: art.provenance,
    basis: { tool: art.tool, toolVersion: art.toolVersion, inputs: art.inputs, artifactId: art.id, at: art.createdAt, seed: art.seed },
  });
}

/**
 * A run as `POST /api/proforma/run` answers it: the same output as its artifact keeps, every field typed by the
 * answer's model, and its basis in its evidence. A grid that sweeps no dimension reads as none, as an artifact's does.
 */
export function runViewOfResult(r: ProformaRunResult): RunView {
  const basis = r.evidence.basis;
  return {
    artifactId: r.artifactId,
    createdAt: basis.at ?? null,
    durationMs: null,
    provenance: r.provenance,
    basis,
    scenarioId: r.scenarioId,
    flowsheet: r.flowsheet ?? str(basis.inputs.find((i) => i.name === 'flowsheet')?.value),
    base: r.base,
    basePrice: r.basePrice,
    baseInfeasible: r.baseInfeasible,
    quantiles: r.quantiles,
    histogram: r.histogram,
    sensitivity: r.sensitivity,
    samples: r.samples,
    feasible: r.feasible,
    infeasible: r.infeasible,
    grid: r.grid.dims.length > 0 ? r.grid : null,
    readBack: r.readBack,
    tables: {
      flowsheet: r.flowsheet ?? str(basis.inputs.find((i) => i.name === 'flowsheet')?.value),
      tablesSource: r.tablesSource,
      tea: r.tea,
      streams: r.streams,
      units: r.units,
      utilities: r.utilities,
      diagram: r.diagram,
      diagramNote: r.diagramNote,
      unitOrder: r.unitOrder,
      tableUnits: r.tableUnits,
    },
  };
}

/** The tool every engine run of a library plant or a flowsheet is saved under (engine/library.py LIBRARY_RUN). */
export const LIBRARY_RUN_TOOL = 'library.run';

/**
 * An engine run in the shape a scenario run reads: the same tables under the same keys, one case and no samples. Its
 * base price is the price the run's TEA solved for (`price.solvedPrice`, USD/kg, BioSTEAM's), else the TEA's own
 * product price; nothing is computed here.
 */
export function runViewOfRun(art: Artifact): RunView | null {
  if (art.tool !== LIBRARY_RUN_TOOL) return null;
  const view = viewOf(art.output, {
    artifactId: art.id,
    createdAt: art.createdAt,
    durationMs: art.durationMs,
    provenance: art.provenance,
    basis: { tool: art.tool, toolVersion: art.toolVersion, inputs: art.inputs, artifactId: art.id, at: art.createdAt, seed: art.seed },
  });
  return { ...view, basePrice: num(rec<unknown>(art.output.price).solvedPrice) ?? num(view.tables.tea?.productPrice) };
}

/** A run's checks against its package's own test, as the service wrote them (`output.checks`). */
export const packageChecks = (art: Artifact | null): RegressionCheck[] => arr<RegressionCheck>(art?.output?.checks);

/** A run's price: the median of the samples that ran with their 5th to 95th percentile, else the base case's. */
export function viewPrice(view: RunView, basis: string): PriceRead | null {
  const sampled = sampledPrice(view.quantiles, view.sensitivity, basis);
  if (sampled) return sampled;
  return view.basePrice == null ? null : { value: view.basePrice, basis, low: null, high: null, reads: 'base case' };
}

/** What to show where a run has no price. It gives a cause only when the run records that every sample failed. */
export function noPrice(view: RunView): string {
  const failed = Object.values(view.infeasible).reduce((n, count) => n + count, 0);
  return `Price unavailable.${view.samples > 0 && failed === view.samples ? ` All ${view.samples} samples failed.` : ''}`;
}

/** The base case in words: why it could not run, as the service said, without the exception's class name. */
export const baseCaseRefusal = (why: string) => why.replace(/^[A-Z][A-Za-z]*(Error|Exception|Infeasible)?: /, '');

/**
 * The diagram as an image source: an <img> never runs a script the SVG
 * might carry, and the text is BioSTEAM's own, read from the run.
 */
export const diagramSrc = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

/** The words for an infeasible sample's reason (flowsheets/ethanol_glucose_v0.REASONS and custom_train_v1.REASONS). */
export const INFEASIBLE_WORDS: Record<string, string> = {
  yield: 'needed a yield above the theoretical yield of ethanol on glucose',
  concentration: 'needed a glucose concentration above the feed’s limit',
  convergence: 'did not converge in the simulator',
  product: 'left no product in the train\u2019s product stream',
  error: 'failed in the simulator',
};

/** An infeasible reason's words for the flowsheet that gave it: a composite's yield is its vessel reaction's. */
export function infeasibleWords(reason: string, flowsheet: string | null): string {
  if (flowsheet === COMPOSITE_FLOWSHEET && reason === 'yield') return 'needed a yield above the conversion of the vessel\u2019s reaction';
  return INFEASIBLE_WORDS[reason] ?? reason;
}

const COST_LINES: CostLine[] = ['capex', 'media', 'utilities', 'labor', 'downstream', 'other'];

/**
 * The run's grid in the shape the sliders already read. A cell the
 * flowsheet could not hold is NaN, so an interpolation touching it is NaN
 * and the screen says the point is infeasible rather than show a number.
 */
export function asResultGrid(modelId: string, g: ProformaGrid): ResultGrid {
  const arr = (xs: (number | null)[]) => Float64Array.from(xs, (v) => (v == null ? Number.NaN : v));
  return {
    modelId,
    dims: g.dims,
    msp: arr(g.msp),
    costLines: Object.fromEntries(COST_LINES.map((l) => [l, arr(g.costLines[l] ?? [])])) as Record<CostLine, Float64Array>,
    sensitivity: [],
  };
}

/**
 * The question a process modeller is asked about each input that depends on an assumption, by flowsheet then input
 * key: flowsheets share keys (titre, yield, productivity), so each asks its own. A flowsheet with no question of its
 * own for an input asks where it should come from.
 */
const QUESTIONS: Record<string, Record<string, string>> = {
  // A vessel and a train, priced. Its fermenter's inputs ask what the ethanol flowsheet's ask.
  custom_train_v1: {
    feed_glucose_conc:
      'What glucose concentration in the fermenter’s feed does this yeast tolerate at scale, before the sugar or the ethanol it makes slows the batch?',
    titre: 'What ethanol titre at harvest is credible for this strain on a glucose batch, before the ethanol stops the yeast?',
    yield: 'What ethanol yield on glucose is realistic at scale, and is it possible with the reaction the vessel design uses?',
    productivity: 'What volumetric productivity is realistic over a whole batch, and does the batch time it gives match the reacting time the vessel was designed for?',
    plant_scale: 'What plant size, in ethanol fermented a year, is a sensible first commercial train, and was the vessel designed at it?',
    glucose_price: 'What does a kilogram of glucose cost delivered to the fermenter, from the sugar this plant would buy?',
  },
  ethanol_glucose_v0: {
    feed_glucose_conc:
      'What glucose concentration in the fermenter’s feed does this yeast tolerate at scale, before the sugar or the ethanol it makes slows the batch?',
    titre: 'What ethanol titre at harvest is credible for this strain on a glucose batch, before the ethanol stops the yeast?',
    yield: 'What ethanol yield on glucose is realistic at scale, and how much do glycerol, cell mass and other by-products reduce it below the theoretical yield?',
    productivity: 'What volumetric productivity is realistic over a whole batch, including the lag phase and the slow finish?',
    plant_scale: 'What plant size, in ethanol fermented a year, is a sensible first commercial train for this process?',
    glucose_price: 'What does a kilogram of glucose cost delivered to the fermenter, from the sugar this plant would buy?',
  },
};

/**
 * A scenario's inputs as the service bound them, with the scope's overrides laid over every input they name, records
 * and fits included, as the service lays them on a run (`proforma._assume`): a person's value as their assumption, its
 * interval as the service reads it (`overrideEnds`); a model's estimate under its model; and a reading deposited at
 * the bench that a person chose as a named value is bound: one value held fixed, its source the reading (`isReading`),
 * its value the reading's own where its unit is the input's and none where the service sets it in the input's unit.
 * The scenario page binds by it, and the panel shows the service's own answer.
 */
export function laidOn(inputs: ScenarioInput[], overrides: Override[]): ScenarioInput[] {
  const by = new Map(overrides.filter((o) => typeof o.value === 'number').map((o) => [o.key, o]));
  return inputs.map((i): ScenarioInput => {
    const o = by.get(i.key);
    if (!o || typeof o.value !== 'number') return i;
    const said = o.note ? `: ${o.note}` : '';
    if (o.origin === 'measurement') {
      const value = o.unit == null || o.unit === i.unit ? o.value : null;
      return {
        ...i,
        binding: 'assumption',
        value,
        low: value,
        high: value,
        sampling: 'fixed',
        source: { kind: 'deposition', id: o.ref ?? null, by: o.by, note: `measured on ${o.at}${said}` },
        records: [],
        recordIds: [],
      };
    }
    // One end typed, the other is the value; neither, held at the value (overrideEnds, as the service reads it).
    const ends = overrideEnds(o);
    const low = ends.low ?? o.value;
    const high = ends.high ?? o.value;
    const estimate = o.origin === 'model-estimate';
    return {
      ...i,
      binding: 'assumption',
      value: o.value,
      low,
      high,
      sampling: low === high ? 'fixed' : 'uniform',
      source: { kind: estimate ? 'model-estimate' : 'assumption', id: null, by: o.by, note: `${estimate ? 'estimated' : 'typed'} on ${o.at}${said}` },
      records: [],
      recordIds: [],
    };
  });
}

const near = (a: unknown, b: unknown) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b));

/**
 * The scenario's inputs whose value or source is no longer what a run was made with, by name, read against the names
 * the run's basis gives them (proforma.basis_inputs): `<key>`, `<key> low` and `<key> high` for a person's value,
 * `<key> record` for each record with its value, `<key> fit` or `<key> vessel` for an artifact. A composite's Finance values, a
 * person's by `finance.<key>`, are named as one.
 */
export function changedSince(inputs: ScenarioInput[], overrides: Override[], basis: BasisInput[]): string[] {
  const named = new Map(basis.map((b) => [b.name, b]));
  const stands = (i: ScenarioInput): boolean => {
    if (i.binding === 'records') {
      const used = new Map(basis.filter((b) => b.name === `${i.key} record`).map((b) => [b.source.id, b.value]));
      return used.size === i.records.length && i.records.every((r) => near(used.get(r.id), r.value));
    }
    if (i.binding === 'artifact') return (named.get(`${i.key} fit`) ?? named.get(`${i.key} vessel`))?.source.id === i.source?.id;
    const was = named.get(i.key);
    if (i.binding !== 'assumption' || !was) return false;
    // A reading in another unit is converted by the service, so it is known here by its reference.
    if (i.value === null) return was.source.id === i.source?.id;
    return near(was.value, i.value) && near(named.get(`${i.key} low`)?.value, i.low) && near(named.get(`${i.key} high`)?.value, i.high);
  };
  const set = overrides.filter((o) => o.key.startsWith('finance.'));
  const financed = basis.filter((b) => b.name.startsWith('finance.') && b.source.by);
  const financeStands =
    set.length === financed.length &&
    set.every((o) => {
      const was = named.get(o.key);
      return o.origin === 'measurement' ? was?.source.id === o.ref : was?.value === o.value || near(was?.value, o.value);
    });
  return [...inputs.filter((i) => !stands(i)).map((i) => i.label), ...(financeStands ? [] : ['Finance values'])];
}

/**
 * The inputs that depend on an assumption, ordered by how strongly they move the price in the latest run (|Spearman
 * ρ|), each with its flowsheet's question; the flowsheet's omissions follow. Inputs absent from a run keep input
 * order.
 */
export function modellerQuestions(
  inputs: ScenarioInput[],
  run: { sensitivity: InputSensitivity[] } | null,
  flowsheet: string | null,
): { key: string; label: string; rho: number | null; question: string }[] {
  const rho = new Map((run?.sensitivity ?? []).map((s) => [s.key, s.rho]));
  const own = (flowsheet ? QUESTIONS[flowsheet] : undefined) ?? {};
  return inputs
    // A reading a person deposited answers where its input comes from.
    .filter((i) => (i.binding === 'assumption' && !isReading(i.source)) || i.binding === 'waiting')
    .map((i, n) => ({ key: i.key, label: i.label, rho: rho.get(i.key) ?? null, question: own[i.key] ?? `Where should ${i.label} come from?`, n }))
    // An input the run did not rank (held fixed, or no run yet) follows every ranked one.
    .sort((a, b) => (b.rho == null ? -1 : Math.abs(b.rho)) - (a.rho == null ? -1 : Math.abs(a.rho)) || a.n - b.n)
    .map(({ n: _n, ...q }) => q);
}

// The line on the records a binding left out is the service's own now (`params._input_sources`, with the flowsheet's
// feed in `params.feed_words`): no screen writes it, and test_params holds it.

// ── What a run read back, credited to whoever set it ──
//
// A run's `readBack` holds both what the inputs leave to the package or to
// BioSTEAM (the finance model, a unit's defaults, the run's conventions) and
// what the case gave from its inputs (the glucose fed is the plant's scale
// over the bound yield; the batch time is titre over productivity). A key
// this page does not know, every key of a library plant's run among them
// (no shelf entry names one), is shown as read back, crediting nobody.

export interface ReadBackRow {
  key: string;
  label: string;
  unit: string;
  value: number | string;
  /**
   * 'setting': the package's, BioSTEAM's or a convention; 'case': set by this case's records and assumptions through BioSTEAM;
   * 'person': a named person's assumption, as the run's basis names it; 'read': not known here.
   */
  origin: 'setting' | 'case' | 'person' | 'read';
  /** Who set a 'person' row, as the run's basis names them: a reading's depositor where a person chose a reading. */
  by?: string | null;
  /** A 'person' row set to a reading deposited at the bench (its basis source a deposition). */
  reading?: boolean;
}

/**
 * A composite's read-back keys a person can set, and the basis input that says who did (main-11/23): each
 * `finance.<key>` is the basis's own `finance.<key>` (a person's `assumption`, or the package's `model`); a
 * vessel-carried setting is the basis's `fermenter.<key>`, the vessel design's value, which names the person when the
 * design took theirs; the operating hours follow the operating days of the finance.
 */
const COMPOSITE_CREDIT: Record<string, string> = {
  vesselTauH: 'fermenter.tau',
  workingVolumeFraction: 'fermenter.V_wf',
  cleaningTimeH: 'fermenter.tau_0',
  temperatureK: 'fermenter.T',
  operatingHours: 'finance.operating_days',
};

const READ_BACK: Record<string, { case: string[]; setting: string[] }> = {
  // The composite's case, and what its vessel design, train run and the package set (`finance.*` too, below).
  custom_train_v1: {
    case: [
      'fermenterConversion', 'batchTimeH', 'beerProductGPerL', 'glucoseFedKgPerH', 'waterFedKgPerH', 'productMassFraction', 'reactors',
      'reactorVolumeM3',
    ],
    setting: [
      'theoreticalYieldGPerG', 'reactionYieldGPerG', 'growthShare', 'vesselTauH', 'workingVolumeFraction', 'cleaningTimeH', 'temperatureK',
      'operatingHours',
    ],
  },
  ethanol_glucose_v0: {
    case: ['fermenterConversion', 'batchTimeH', 'beerEthanolGPerL', 'glucoseFedKgPerH', 'waterFedKgPerH', 'productEthanolMassFraction', 'reactors', 'reactorVolumeM3'],
    setting: [
      'theoreticalYieldGPerG', 'denaturantFraction', 'vesselLimitM3', 'workingVolumeFraction', 'cleaningTimeH', 'temperatureK', 'operatingHours',
      'rateOfReturn', 'operatingDays', 'startYear', 'endYear', 'incomeTax', 'langFactor',
    ],
  },
};

/**
 * A read-back key's name and its unit, as each flowsheet's `read_back` and `flowsheets.utility_settings` read it from
 * BioSTEAM's objects.
 */
const READ_BACK_WORDS: Record<string, [name: string, unit: string]> = {
  theoreticalYieldGPerG: ['theoretical yield on glucose', 'g/g'],
  reactionYieldGPerG: ['yield on glucose of the vessel\u2019s reaction', 'g/g'],
  growthShare: ['share of the glucose that growth takes', ''],
  fermenterConversion: ['glucose conversion in the fermenter', ''],
  batchTimeH: ['batch time', 'h'],
  vesselTauH: ['batch time of the vessel design', 'h'],
  beerEthanolGPerL: ['ethanol in the fermenter outlet', 'g/L'],
  beerProductGPerL: ['product in the fermenter outlet', 'g/L'],
  glucoseFedKgPerH: ['glucose fed', 'kg/h'],
  waterFedKgPerH: ['water fed', 'kg/h'],
  productEthanolMassFraction: ['ethanol mass fraction of the product', ''],
  productMassFraction: ['mass fraction of the product stream that is product', ''],
  denaturantFraction: ['denaturant fraction', ''],
  reactors: ['number of fermenters', ''],
  reactorVolumeM3: ['volume of one fermenter', 'm3'],
  vesselLimitM3: ['largest fermenter volume', 'm3'],
  workingVolumeFraction: ['working volume fraction', ''],
  cleaningTimeH: ['cleaning and unloading time', 'h'],
  temperatureK: ['fermentation temperature', 'K'],
  operatingHours: ['operating hours', 'h/yr'],
  operatingDays: ['operating days', 'd/yr'],
  rateOfReturn: ['internal rate of return', ''],
  startYear: ['first year', ''],
  endYear: ['last year', ''],
  incomeTax: ['income tax rate', ''],
  langFactor: ['Lang factor', ''],
  cepci: ['plant cost index (CEPCI)', ''],
  electricityPrice: ['electricity price', 'USD/kWh'],
  'finance.IRR': ['internal rate of return', ''],
  'finance.duration.start': ['first year', ''],
  'finance.duration.end': ['last year', ''],
  'finance.depreciation': ['depreciation schedule', ''],
  'finance.income_tax': ['income tax rate', ''],
  'finance.operating_days': ['operating days', 'd/yr'],
  'finance.lang_factor': ['Lang factor', ''],
  'finance.construction_schedule.1': ['share of capital spent in construction year 1', ''],
  'finance.construction_schedule.2': ['share of capital spent in construction year 2', ''],
  'finance.WC_over_FCI': ['working capital, share of fixed capital', ''],
  'finance.labor_cost': ['labour cost', 'USD/yr'],
  'finance.fringe_benefits': ['fringe benefits, share of labour cost', ''],
  'finance.property_tax': ['property tax, share of fixed capital', ''],
  'finance.property_insurance': ['property insurance, share of fixed capital', ''],
  'finance.supplies': ['supplies, share of labour cost', ''],
  'finance.maintenance': ['maintenance, share of fixed capital', ''],
  'finance.administration': ['administration, share of fixed capital', ''],
};

/** What `utility_settings` reads of a heating or cooling agent, by the end of its key. */
const AGENT_WORDS: Record<string, [name: string, unit: string]> = {
  RegenerationPrice: ['regeneration price', 'USD/kmol'],
  HeatTransferPrice: ['heat transfer price', 'USD/kJ'],
  T: ['temperature', 'K'],
};
const AGENT_KEY = /^([a-z][A-Za-z]*?)(RegenerationPrice|HeatTransferPrice|T)$/;

function readBackWords(key: string): [name: string, unit: string] | undefined {
  const agent = AGENT_KEY.exec(key);
  if (!agent) return READ_BACK_WORDS[key];
  const [name, unit] = AGENT_WORDS[agent[2]];
  return [`${agent[1].replace(/[A-Z]/g, (c) => ` ${c.toLowerCase()}`)}, ${name}`, unit];
}

/** The plant cost index, the electricity price and an agent's values: BioSTEAM's own on a flowsheet no input of which sets them. */
const isUtilitySetting = (key: string) => key === 'cepci' || key === 'electricityPrice' || AGENT_KEY.test(key);

export function readBackRows(readBack: Record<string, unknown>, flowsheet: FlowsheetInfo | null, basis: BasisInput[] = []): ReadBackRow[] {
  const declared = new Map((flowsheet?.inputs ?? []).map((i) => [i.key, i]));
  const known = flowsheet ? READ_BACK[flowsheet.id] : undefined;
  const named = new Map(basis.map((i) => [i.name, i]));
  const composite = flowsheet?.id === COMPOSITE_FLOWSHEET;
  return Object.entries(readBack)
    .filter((e): e is [string, number | string] => typeof e[1] === 'number' || typeof e[1] === 'string')
    .map(([key, value]) => {
      const d = declared.get(key);
      const words = readBackWords(key);
      const label = d?.name ?? words?.[0] ?? key;
      const unit = d?.unit ?? words?.[1] ?? '';
      // A composite's finance as its TEA held it: the package's, or a person's, named in the basis.
      const finance = composite && key.startsWith('finance.');
      // A value a named person set is theirs, read from the run's own basis.
      const credit = composite ? named.get(finance ? key : COMPOSITE_CREDIT[key] ?? '') : undefined;
      const by = credit?.source.by ?? null;
      if (by) return { key, label, unit, value, origin: 'person' as const, by, ...(credit?.source.kind === 'deposition' ? { reading: true } : {}) };
      const origin: ReadBackRow['origin'] = finance ? 'setting' : known?.case.includes(key) ? 'case' : known?.setting.includes(key) || (known && isUtilitySetting(key)) ? 'setting' : 'read';
      return { key, label, unit, value, origin };
    });
}

export function questionsText(scenario: ProformaScenarioInfo, run: { sensitivity: InputSensitivity[] } | null): string {
  const qs = modellerQuestions(scenario.inputs, run, scenario.flowsheet);
  const lines = [
    `Questions for a process modeller: ${scenario.name} (${scenario.flowsheet})`,
    '',
    'Inputs that depend on an assumption, largest effect first:',
    ...qs.map((q, i) => `${i + 1}. ${q.label}${q.rho == null ? '' : ` (Spearman rho ${q.rho.toFixed(2)})`}: ${q.question}`),
    '',
    'What the flowsheet leaves out:',
    ...scenario.leavesOut.map((l) => `- ${l}`),
    '',
    `The price is ${scenario.priceBasis}.`,
  ];
  return lines.join('\n') + '\n';
}

// ── A vessel and a train, priced ─────────────────
//
// `custom_train_v1` is built from two saved artifacts a scenario names: a fermOS vessel design (`fermos.vessel`) and
// a pureOS train run (`pureos.train_run`). A scenario made on it keeps both (its row's `vessel` and `trainRun`), and
// every binding, panel read, ceiling check and run carries them. The service refuses a pair that cannot stand, in its
// words; the browser computes nothing.

/** The shelf flowsheet a vessel and a train become (flowsheets/shelf.COMPOSITE). */
export const COMPOSITE_FLOWSHEET = 'custom_train_v1';

/** Whether a shelf flowsheet is built from saved artifacts a scenario names (`builtFrom`). */
export const builtFromParts = (f: Pick<FlowsheetInfo, 'builtFrom'> | null | undefined): boolean => Boolean(f?.builtFrom?.length);

/** A scenario's parts, when it is built from a vessel and a train; else null. */
export function partsOf(scenario: Pick<Scenario, 'vessel' | 'trainRun'> | null | undefined): { vessel: string; trainRun: string } | null {
  return scenario?.vessel && scenario?.trainRun ? { vessel: scenario.vessel, trainRun: scenario.trainRun } : null;
}

/** Every vessel design the service keeps (`GET /api/fermos/vessels`), newest first. */
export const compositeVessels = (signal?: AbortSignal) => call<VesselSummary[]>('/api/fermos/vessels', { signal });

/** Every train run the service keeps (`GET /api/pureos/train-runs`), newest first. */
export const compositeTrainRuns = (signal?: AbortSignal) => call<TrainSummary[]>('/api/pureos/train-runs', { signal });

/** The vessel BioSTEAM sized: an aerated one by its type, or the NREL batch fermenter of an anaerobic culture. */
export const vesselKind = (v: Pick<VesselSummary, 'vesselType'>) =>
  v.vesselType ? `Aerated ${v.vesselType.replace('-', ' ')}` : 'NREL batch fermenter';

/** A saved vessel design in one line, for a chooser. */
export const vesselWords = (v: VesselSummary) => `${vesselKind(v)}, ${stamp(v.createdAt)}`;

/** A saved train run in one line, for a chooser. */
export const trainRunWords = (t: TrainSummary) =>
  `${t.trainName ?? t.trainId ?? 'a train'} · ${t.unitCount} unit${t.unitCount === 1 ? '' : 's'}${t.product ? ` · ${t.product}` : ''}, ${stamp(t.createdAt)}`;

/** Where a composite scenario's fermenter and train are read: the vessel design's artifact, and the train run in pureOS. */
export const vesselDesignPath = (artifactId: string) => `/biorepo/artifacts/${encodeURIComponent(artifactId)}`;
export const trainRunPath = (artifactId: string) => `/pureos/train/${encodeURIComponent(artifactId)}`;

/**
 * Make a scenario on `custom_train_v1` from a vessel design and a train run, and return its id: what pureOS's
 * Builder's **Estimate price in Proforma** calls, and what the New scenario dialog makes when both are chosen. One of the
 * project's rows, time-based id, not run; the scenario's page binds it and says what waits.
 */
export function scenarioFromVesselAndTrain(vesselId: string, trainRunId: string, name?: string): string {
  return useStore
    .getState()
    .createScenario(COMPOSITE_FLOWSHEET, name?.trim() || 'A vessel and a train, priced', { vessel: vesselId, trainRun: trainRunId });
}
