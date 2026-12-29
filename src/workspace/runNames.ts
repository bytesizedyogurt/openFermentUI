// What a run is called. The sheet's title, the lists, the held card, the pins, the ladder and a saved comparison's
// page all name one from here, so a person meets one name for it everywhere: its scenario's title, or what is behind
// it where no scenario made it. Alongside the name goes the run's id, by its first six characters (runWords, held.ts).
import { plantName, type FlowsheetSheet } from '@/lib/sheet';
import { ranWhat } from '@/lib/pureos';
import type { EngineRun } from '@/lib/studies';
import { inputName, inputWords } from './inputs';
import { SET_BY, useSheet, type SheetState } from './state';

/** What a name is read from: the project's lists, and the open sheet, which knows its plant's inputs by name. */
export type Known = Pick<SheetState, 'runs' | 'records' | 'scenarios' | 'sheet' | 'report' | 'units'>;

const OWN = 'Package default run';

/** The values somebody set for a run, of all it was given. */
const setOf = (run: EngineRun) => run.inputs.filter((i) => i.quantity.origin && SET_BY.has(i.quantity.origin.kind));

/** What somebody set for a run, each input by its name on the open sheet when that is the same plant; null for a run on the package's own. */
export function setWords(run: EngineRun, { sheet, report, units }: Known): string | null {
  const set = setOf(run);
  const name = (key: string) => {
    const spec = sheet && sheet.plant === run.plant ? report?.parameters?.specs.find((p) => p.key === key) : undefined;
    return spec ? inputName(key, spec.label, sheet!) : key.replace(/^(unit|stream|rxn)\./, '').replace(/[._]/g, ' ');
  };
  const of = ({ name: key, quantity: q }: (typeof set)[number]) => `${name(key)} ${inputWords(q.value, { key, unit: q.unit ?? '' }, units).replace(/ /g, '\u00a0')}`;
  return set.length ? `${set.slice(0, 2).map(of).join(', ')}${set.length > 2 ? ` and ${set.length - 2} more` : ''}` : null;
}

/** A run by its name. */
export function titleOfRun(run: EngineRun, known: Known = useSheet.getState()): string {
  const scenario = known.scenarios?.find((x) => x.id === run.scenarioId)?.title;
  return scenario ?? (run.engine === 'biosteam' ? (setWords(run, known) ?? OWN) : ranWhat(run));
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
  return [title ? plantName(title) : run.plant, run.configuration].filter(Boolean).join(', ');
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
