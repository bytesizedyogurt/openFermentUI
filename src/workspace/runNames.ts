// What a run is called. The sheet's title, the lists, the held card, the pins, the ladder and a saved comparison's
// page all name one from here, so a person meets one name for it everywhere: its scenario's title, or what is behind
// it where no scenario made it. Alongside the name goes the run's id, by its first six characters (runWords, held.ts).
import { configurationNamed, plantNamed } from '@/lib/library';
import { plantName, type FlowsheetSheet } from '@/lib/sheet';
import { stamp } from '@/lib/proforma';
import { trainOfRun } from '@/lib/pureos';
import type { EngineRun } from '@/lib/studies';
import { useStore } from '@/store';
import { inputName, inputWords } from './inputs';
import { SET_BY, useSheet, type SheetState } from './state';

/** What a name is read from: the project's lists, and the open sheet, which knows its plant's inputs by name. */
export type Known = Pick<SheetState, 'runs' | 'records' | 'scenarios' | 'sheet' | 'report' | 'units'>;

const OWN = 'Package default run';

/** The values somebody set for a run, of all it was given. */
const setOf = (run: EngineRun) => run.inputs.filter((i) => i.quantity.origin && SET_BY.has(i.quantity.origin.kind));

/** What somebody set for a run, each input by `named`, or else by its name on the open sheet when that is the same plant; null for a run on the package's own. */
export function setWords(run: EngineRun, { sheet, report, units }: Known, named?: (key: string) => string): string | null {
  const set = setOf(run);
  const onOpen = (key: string) => {
    const spec = sheet && sheet.plant === run.plant ? report?.parameters?.specs.find((p) => p.key === key) : undefined;
    return spec ? inputName(key, spec.label, sheet!) : key.replace(/^(unit|stream|rxn)\./, '').replace(/[._]/g, ' ');
  };
  const name = named ?? onOpen;
  const of = ({ name: key, quantity: q }: (typeof set)[number]) => `${name(key)} ${inputWords(q.value, { key, unit: q.unit ?? '' }, units).replace(/ /g, '\u00a0')}`;
  return set.length ? `${set.slice(0, 2).map(of).join(', ')}${set.length > 2 ? ` and ${set.length - 2} more` : ''}` : null;
}

/** A run by its name: its scenario's, made from a run or in Proforma, or else what was set for it. */
export function titleOfRun(run: EngineRun, known: Known = useSheet.getState(), named?: (key: string) => string): string {
  const scenario =
    known.scenarios?.find((x) => x.id === run.scenarioId)?.title ?? useStore.getState().scenarios.find((x) => x.id === run.scenarioId)?.name;
  return scenario ?? (run.engine === 'biosteam' ? (setWords(run, known, named) ?? OWN) : ranOn(run));
}

/** The configuration of a flowsheet built from a vessel and a train, which is their two ids (`parts_configuration`, core/openferment_core/proforma.py): a name leaves it out, and its scenario says which. */
const PARTS = /^vessel \S+, train run \S+$/;
const configurationOf = (run: EngineRun, titles?: Record<string, string> | null) =>
  run.configuration && !PARTS.test(run.configuration) ? (titles?.[run.configuration] ?? configurationNamed(run.plant, run.configuration)) : null;

/** What a run ran: its train, or its plant and configuration. `titles` as in `runLabel`. */
export function ranOn(run: EngineRun, titles?: Record<string, string> | null): string {
  const configuration = configurationOf(run, titles);
  return (trainOfRun(run)?.name ?? plantNamed(run.plant)) + (configuration ? ` (${configuration})` : '');
}

/**
 * A run as the pages outside the flowsheet label it: its plant and configuration, its scenario where one made it, and
 * when it ran. A page that calls it calls `usePlantNames` too, which reads the plants' names. `scenario` is the
 * scenario's title. `titles` are the engine's titles of its configurations: a fermOS configuration is the id of a saved
 * fit or simulation, and its title says which.
 */
export function runLabel(run: EngineRun, { scenario, titles }: { scenario?: string | null; titles?: Record<string, string> | null } = {}): string {
  return [ranOn(run, titles), scenario, stamp(run.at)].filter(Boolean).join(', ');
}

/** A run as a comparison's page and the list of comparisons name it: its plant, its name where that says more, and when it ran. */
export function comparedName(run: EngineRun, known: Known, named: (key: string) => string, titles?: Record<string, string> | null): string {
  const title = titleOfRun(run, known, named);
  return runLabel(run, { scenario: title === ranOn(run) ? null : title, titles });
}

/** A sheet by the run it shows, or by the kind of file it is where nobody here ran it. */
export function titleOnSheet(sheet: FlowsheetSheet, known: Known = useSheet.getState()): string {
  if (sheet.scenarioTitle || !sheet.runId) return sheet.scenarioTitle ?? (sheet.origin === 'library' ? 'Library file' : 'Imported file');
  const run = known.runs?.find((r) => r.id === sheet.runId);
  return run ? titleOfRun(run, known) : OWN;
}

/** A run by its id only; null while the project's runs are unread, or have none of that id. */
export function titleOfId(runId: string | null | undefined, known: Known = useSheet.getState()): string | null {
  const run = known.runs?.find((r) => r.id === runId);
  return run ? titleOfRun(run, known) : null;
}

/** The plant and the configuration of a run, where the project has run more than one; null while there is one to be had. */
export function plantOf(run: EngineRun, { runs, records }: Known): string | null {
  const of = (r: EngineRun) => JSON.stringify([r.engine, r.plant, r.configuration ?? null]);
  if (run.engine !== 'biosteam' || !runs?.some((r) => of(r) !== of(run))) return null;
  const title = records?.find((r) => r.id === run.sff?.recordId)?.title;
  return [title ? plantName(title) : plantNamed(run.plant), configurationOf(run)].filter(Boolean).join(', ');
}

/** What a run was given, or a draft would give one: the values set, each by its key. */
export interface Given {
  plant: string | null | undefined;
  configuration: string | null | undefined;
  set: { key: string; value: unknown; unit?: string | null }[];
}
export const givenTo = (run: EngineRun): Given => ({ plant: run.plant, configuration: run.configuration, set: setOf(run).map((i) => ({ key: i.name, value: i.quantity.value, unit: i.quantity.unit })) });

/**
 * The finished run that holds exactly these values, the first of them to be made, so that nobody solves them again unaware.
 * `own`: the package's own value of an input, which one set to it leaves as it was.
 */
export function holding(given: Given, runs: EngineRun[] | null, { own, but }: { own?: (key: string) => unknown; but?: string } = {}): EngineRun | null {
  const told = ({ plant, configuration, set }: Given) =>
    JSON.stringify([
      plant ?? null,
      configuration ?? null,
      set
        .filter((x) => !own || own(x.key) !== x.value)
        .map((x) => [x.key, x.value])
        .sort((a, b) => (String(a[0]) < String(b[0]) ? -1 : 1)),
    ]);
  const units = new Map(given.set.map((x) => [x.key, x.unit]));
  const oneUnit = (r: Given) => r.set.every((x) => !x.unit || !units.get(x.key) || units.get(x.key) === x.unit);
  const want = told(given);
  return (
    [...(runs ?? [])]
      .filter((r) => r.status === 'done' && r.sff && r.id !== but && oneUnit(givenTo(r)) && told(givenTo(r)) === want)
      .sort((a, b) => a.at.localeCompare(b.at))[0] ?? null
  );
}
