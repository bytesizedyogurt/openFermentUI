// The browser's side of BioRepo's artifact store.
//
// Three calls: list what the service computed, read one, replay one. Same
// discipline as lib/intake.ts: when the service is unreachable this says so and
// says what to do, and it never shows stand-in data in the service's place.
import type { components } from '@/api/types.gen';
import { NOT_RESPONDING, START_AGAIN, postdocHealth } from './postdoc';
import { apiFetch } from './project';
import type { Artifact } from './studies';
import { detailWords } from './http';

/** A replay of an artifact: the output computed again from its saved inputs, set alongside the one kept. */
export type ReplayResult = components['schemas']['ReplayResult'];

export class ArtifactsDown extends Error {
  constructor(
    message: string,
    readonly remedy: string = START_AGAIN,
  ) {
    super(message);
    this.name = 'ArtifactsDown';
  }
}

/** The service answered, and said no: an unknown id, or a tool it cannot replay. */
export class ArtifactRefused extends Error {
  constructor(
    readonly status: number,
    why: string,
  ) {
    super(why);
    this.name = 'ArtifactRefused';
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await apiFetch(path, init);
  } catch {
    throw new ArtifactsDown(NOT_RESPONDING);
  }
  if (response.ok) return (await response.json()) as T;
  if (response.status === 404 || response.status === 409) {
    let detail = '';
    try {
      detail = detailWords(((await response.json()) as { detail?: unknown }).detail);
    } catch {
      /* the status is the message */
    }
    throw new ArtifactRefused(response.status, detail || `The service returned error ${response.status}.`);
  }
  // The dev proxy answers 500 when nothing is behind it; ask health which it was.
  try {
    await postdocHealth(init?.signal ?? undefined);
  } catch {
    throw new ArtifactsDown(NOT_RESPONDING);
  }
  throw new ArtifactsDown(
    `The service returned error ${response.status}.`,
    'Check the service log for details.',
  );
}

/** What the service kept; with `tools`, what those tools alone computed. */
export const listArtifacts = (signal?: AbortSignal, tools: string[] = []) =>
  call<Artifact[]>(`/api/biorepo/artifacts?${new URLSearchParams(tools.map((t) => ['tool', t]))}`, { signal });

export const getArtifact = (id: string, signal?: AbortSignal) =>
  call<Artifact>(`/api/biorepo/artifacts/${encodeURIComponent(id)}`, { signal });

export const replayArtifact = (id: string) =>
  call<ReplayResult>(`/api/biorepo/artifacts/${encodeURIComponent(id)}/replay`, { method: 'POST' });

/**
 * An SFF flowsheet record's id, as engine/sff.py makes it: `sff-<hash>` for a
 * file imported or fetched from the toolkit's library, and `run-<artifact id>`
 * for the file a run wrote. A saved artifact's id is sixteen hex digits only.
 */
const FLOWSHEET_RECORD = /^(sff|run)-/;

/**
 * Where the id a basis, a source or an origin names opens: a flowsheet record on
 * its flowsheet's page (`/flowsheets/<id>`, served by GET /api/flowsheets/{id}),
 * and a saved artifact on BioRepo's artifact page (`/biorepo/artifacts/<id>`).
 */
export function artifactPath(id: string): string {
  const at = encodeURIComponent(id);
  return FLOWSHEET_RECORD.test(id) ? `/flowsheets/${at}` : `/biorepo/artifacts/${at}`;
}

/** What each tool computes, in the words its own page uses. */
const TOOL_NAMES: Record<string, string> = {
  'library.run': 'Plant run',
  'proforma.run': 'Scenario run',
  'proforma.reference': 'Reference plant run',
  proforma_benchmark: 'Benchmark run',
  'study.comparison': 'Comparison',
  'pureos.train_run': 'Train run',
  'fermos.simulation': 'Fermentation simulation',
  'fermos.vessel': 'Vessel design',
  growth_fit: 'Growth rate fit',
  kinetic_fit: 'Kinetic fit',
  growth_forecast: 'Growth forecast',
  'geneos.ceiling': 'Maximum yield',
  'geneos.frontier': 'Maximum yield and growth rate',
  'geneos.mix': 'Maximum yield by sugar mix',
  convert_units: 'Unit conversion',
  thermo_props: 'Broth properties',
  volatility: 'Volatility',
  protparam: 'Protein properties',
};

/** What an artifact's tool computed, in words. An added engine's runs are of the tool `engine.<name>`, and a tool with no name here shows its own. */
export function toolName(tool: string): string {
  return TOOL_NAMES[tool] ?? (tool.startsWith('engine.') ? 'Engine run' : tool);
}

/** The titles a reader has for what an artifact names by an id: the project's comparisons and the library's plants. */
export interface Titles {
  comparisons: ReadonlyMap<string, string>;
  plants: ReadonlyMap<string, string>;
}

/**
 * What a table shows for an artifact's value. A tool's output is its own shape;
 * by convention a tool puts the value a person reads first under `label`, `value`
 * and `unit`, and an output without them shows none. A library run is named by
 * its plant and configuration, an engine's run by the thing it ran, and a
 * comparison by its title. A plant or a comparison with no title in `titles`
 * shows its id or its count of runs.
 */
export function headline(a: Artifact, titles?: Titles): { label: string | null; value: string | null; unit: string } {
  const o = a.output ?? {};
  const words = (key: string) => (typeof o[key] === 'string' && o[key] ? (o[key] as string) : null);
  const ran = a.tool.startsWith('engine.') ? words('thing') : a.tool === 'library.run' ? words('plant') : null;
  const runs = Array.isArray(o.runs) ? o.runs.length : null;
  const label =
    words('label') ??
    (ran
      ? [titles?.plants.get(ran) ?? ran, words('configuration')].filter(Boolean).join(' · ')
      : a.tool === 'study.comparison'
        ? (titles?.comparisons.get(a.id) ?? (runs !== null ? `A comparison of ${runs} runs` : null))
        : null);
  const v = o.value;
  const value = typeof v === 'number' || typeof v === 'string' ? String(v) : null;
  const unit = typeof o.unit === 'string' ? o.unit : '';
  return { label, value, unit };
}
