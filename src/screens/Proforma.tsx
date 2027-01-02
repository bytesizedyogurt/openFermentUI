// Proforma's index: plants to run, the flowsheets a scenario starts from, and the project's Proforma scenarios.
//
//   Run a plant     any plant the installed package holds, or openFerment's own flowsheet, in a configuration it built
//                   in here (GET /api/library), on its default values in the person's name
//                   (POST /api/library/{plant}/run). A plant the project has run on those values shows that run's
//                   price in place of Run, because the service answers the same request from the saved run. The card
//                   also runs the models of the other engines registered here (GET /api/engines, docs/api/engines.md),
//                   each on its engine's defaults (POST /api/engines/{name}/run).
//   Flowsheets      every flowsheet on the shelf, with the inputs it takes.
//   Scenarios       every BioSTEAM scenario of the project: the price of its newest run, read from its artifact, and
//                   how its inputs stand as the service binds each (GET /api/proforma/scenarios).
import { useEffect, useMemo, useState } from 'react';
import { BookOpen, FlaskConical, LineChart, Network, Play, Plus } from 'lucide-react';
import type { FlowsheetInfo, ProformaScenarioInfo, Scenario } from '@/lib/proforma';
import type { Artifact, EngineInfo, EngineRun, RunReport } from '@/lib/studies';
import { overridesFor, proformaScope, useStore } from '@/store';
import { askName } from '@/lib/askName';
import { href } from '@/router';
import { fmt } from '@/engine/units';
import { PageHeader, Card, Button, LinkButton, StateBlock } from '@/components/ui';
import { OwnerTabs } from '@/components/OwnerTabs';
import { PROFORMA_TABS } from '@/data/tabs';
import { toolOf } from '@/components/JobsTray';
import { RunProgress, RunTrouble } from '@/components/PlantRun';
import { Tick, ProvenanceBadge } from '@/components/Provenance';
import { NewScenarioDialog, NoFlowsheetLine, inputSourceWords } from '@/components/NewScenarioDialog';
import {
  ProformaDown,
  type PriceRead,
  firstSentence,
  inputCounts,
  libraryPrice,
  newestRunId,
  proformaArtifact,
  proformaNewestRun,
  proformaScenarios,
  proformaShelf,
  referencePath,
  referenceRunOf,
  runPrice,
  stamp,
} from '@/lib/proforma';
import { offered, plantTitle, runnable, usePlantNames, type LibraryShelf } from '@/lib/library';
import { useKeptRun, usePlantRun } from '@/lib/plantRun';
import { builderCopyPath, builderPath } from '@/lib/pureos';
import { StudiesRefused, libraryShelf, listEngines, listRuns, listScenarios, offeredConfigurations, runEngine } from '@/lib/studies';
import { runLabel } from '@/workspace/runNames';

const problemOf = (e: unknown) => (e instanceof ProformaDown ? `${e.message} ${e.remedy ?? ''}`.trim() : e instanceof Error ? e.message : String(e));

function Price({ price, provenance, testid }: { price: PriceRead; provenance: Artifact['provenance']; testid?: string }) {
  return (
    <Tick p={provenance}>
      <div className="font-num text-display leading-none" data-testid={testid}>
        {fmt(price.value, 4)}
      </div>
      <div className="text-caption text-ink-soft mt-0.5">
        {price.basis}; {price.reads}
        {price.low != null && price.high != null && (
          <>
            , <span className="font-num">{fmt(price.low, 4)}</span> to{' '}
            <span className="font-num">{fmt(price.high, 4)}</span>{' '} (5th to 95th percentile)
          </>
        )}
      </div>
    </Tick>
  );
}

// ── Run a plant ─────────────────────────────────────────────────────────

/** A run on default values: its price where it has one, its page and its flowsheet. A refused run gives the engine's words. */
function Ran({ run, titles }: { run: EngineRun; titles?: Record<string, string> }) {
  const price = run.engine === 'biosteam' ? libraryPrice(run.outputs) : null;
  const test = run.outputs.regression as { within: number; of: number } | undefined;
  usePlantNames();
  return (
    <div className="pt-2 space-y-1.5" data-testid="run-plant-ran" data-run={run.id} data-status={run.status} data-engine={run.engine}>
      {run.status !== 'done' && <p className="text-body text-signal-warn">The engine rejected this run: {run.refused}</p>}
      {price && run.provenance && <Price price={price} provenance={run.provenance} testid="reference-price" />}
      {run.status === 'done' && run.engine === 'biosteam' && !price && (
        <p className="text-body text-ink-soft">Price unavailable. The plant may have no cost model (TEA), or the cost model may not have solved.</p>
      )}
      {test && (
        <p className="text-caption font-num" data-testid="reference-within">
          {test.within} of {test.of} values are within the tolerance of the package&rsquo;s test.
        </p>
      )}
      <p className="text-caption text-ink-soft flex flex-wrap items-center gap-1.5">
        {run.provenance && <ProvenanceBadge p={run.provenance} compact />}
        <a className="hover:text-accent underline underline-offset-2" href={href(`/proforma/runs/${run.id}`)} data-testid="ran-run">
          {runLabel(run, { titles })}
        </a>
      </p>
      {run.sffRefused && <p className="text-caption text-ink-soft">No flowsheet file: {run.sffRefused}</p>}
      {run.sff && (
        <a className="btn" href={href(`/sheet/${run.sff.recordId}`)} data-testid="ran-sheet">
          <Network size={14} /> Open flowsheet
        </a>
      )}
    </div>
  );
}

/** A select of the card under its label. */
function Choice({ label, value, options, onChoose, testid }: { label: string; value: string; options: { value: string; words: string }[]; onChoose: (value: string) => void; testid: string }) {
  return (
    <label className="text-caption text-ink-soft min-w-0">
      {label}
      <select className="input text-body block mt-0.5 max-w-full" value={value} onChange={(e) => onChoose(e.target.value)} disabled={options.length <= 1} data-testid={testid}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.words}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * The installed package's plants and openFerment's own flowsheet. `runs` are the project's BioSTEAM runs, newest first:
 * undefined until they answer, null when they could not be read.
 */
function Plants({ shelf, runs, onRan }: { shelf: LibraryShelf; runs: EngineRun[] | null | undefined; onRan: () => void }) {
  const project = useStore((s) => s.projectId);
  const { asked, report, problem, ask, clear } = usePlantRun();
  const { plants, first } = useMemo(() => offered(shelf), [shelf]);
  const [chosen, setChosen] = useState({ plant: first?.id ?? '', configuration: first ? (runnable(first).configurations[0] ?? null) : null });
  useKeptRun(project);
  // A run that ends is shown on its own plant, which a run asked for on another page names.
  useEffect(() => {
    if (!report) return;
    setChosen({ plant: report.run.plant, configuration: report.run.configuration ?? null });
    onRan();
  }, [report]); // eslint-disable-line react-hooks/exhaustive-deps

  const plant = plants.find((p) => p.id === chosen.plant) ?? null;
  if (!plant) return <p className="text-body text-ink-soft">No plants are available.</p>;
  const titleOf = (id: string) => plantTitle(plants.find((p) => p.id === id) ?? { id });
  const { configurations } = runnable(plant);
  const latest = report && report.run.plant === plant.id && (report.run.configuration ?? null) === chosen.configuration ? report.run : null;
  const run = (runs && referenceRunOf(plant.id, runs, chosen.configuration)) ?? latest;
  const go = async () => {
    if (!project) return;
    const by = await askName();
    if (by) ask({ project, plant: plant.id, configuration: chosen.configuration, by });
  };
  return (
    <>
      <Choice
        label="Plant"
        value={plant.id}
        options={plants.map((p) => ({ value: p.id, words: plantTitle(p) }))}
        onChoose={(id) => {
          const to = plants.find((p) => p.id === id);
          setChosen({ plant: id, configuration: to ? (runnable(to).configurations[0] ?? null) : null });
          clear();
        }}
        testid="run-plant-plant"
      />
      {configurations.some((c) => c !== null) && (
        <Choice
          label="Configuration"
          value={chosen.configuration ?? ''}
          options={configurations.map((c) => ({ value: c ?? '', words: c ?? 'default' }))}
          onChoose={(c) => {
            setChosen({ plant: plant.id, configuration: c || null });
            clear();
          }}
          testid="run-plant-configuration"
        />
      )}
      {run?.status !== 'done' && (
        <Button disabled={!!asked || runs === undefined} onClick={() => void go()} data-testid="run-plant-go">
          <Play size={14} /> {asked ? 'Running…' : 'Run'}
        </Button>
      )}
      <a className="btn" href={href(referencePath(plant.id))} data-testid="reference-title">
        <BookOpen size={14} /> Open plant page
      </a>
      <div className="basis-full space-y-3 empty:hidden">
        {runs === null && (
          <p className="text-caption text-signal-warn" data-testid="reference-runs-unread">
            The project&rsquo;s runs could not be loaded, so an earlier run of this plant is not shown.
          </p>
        )}
        {asked && <RunProgress after="The result is shown here when the run ends." title={titleOf(asked.plant)} />}
        {problem && <RunTrouble problem={problem} title={titleOf(problem.plant)} />}
        {run && <Ran run={run} />}
      </div>
    </>
  );
}

/**
 * Where a person sets the values of a core engine's model, by the model's kind (docs/api/engines.md, The core's
 * `kinetics` and `train`). A train a model built is changed on a copy of it.
 */
const SETS_VALUES: Record<string, Record<string, { to: (model: string) => string; words: string }>> = {
  kinetics: { vessel: { to: () => '/fermos/vessel', words: 'fermOS, Vessel' } },
  train: {
    made: { to: builderPath, words: 'pureOS, Builder' },
    kept: { to: builderCopyPath, words: 'a copy of it in pureOS, Builder' },
  },
};

/** An engine's models that run on their defaults. A fermOS family has parameters with no default, so it runs from fermOS, Simulate. */
const modelsOf = (engine: EngineInfo) => (engine.things ?? []).filter((t) => engine.name !== 'kinetics' || t.kind !== 'family');

/** Another engine's models (docs/api/engines.md), each on the engine's own defaults in a configuration it names. */
function EngineModels({ engine, onRan }: { engine: EngineInfo; onRan: () => void }) {
  const models = modelsOf(engine);
  const [id, setId] = useState(models[0].id);
  const model = models.find((t) => t.id === id) ?? models[0];
  const configurations = offeredConfigurations(model);
  const [configuration, setConfiguration] = useState(configurations[0].configuration);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [report, setReport] = useState<RunReport | null>(null);
  const setsValues = SETS_VALUES[engine.name]?.[model.kind ?? ''];
  const go = async () => {
    const by = await askName();
    if (!by) return;
    setBusy(true);
    setProblem(null);
    setReport(null);
    runEngine(engine.name, model.id, configuration, by)
      .then((r) => {
        setReport(r);
        onRan();
      })
      .catch((e: unknown) => setProblem(e instanceof StudiesRefused ? `The engine rejected this run: ${e.message}` : problemOf(e)))
      .finally(() => setBusy(false));
  };
  const change = (next: string, to: string | null) => {
    setId(next);
    setConfiguration(to);
    setReport(null);
    setProblem(null);
  };
  return (
    <>
      <Choice
        label="Model"
        value={model.id}
        options={models.map((t) => ({ value: t.id, words: t.title || t.id }))}
        onChoose={(next) => change(next, offeredConfigurations(models.find((t) => t.id === next) ?? null)[0].configuration)}
        testid="run-engine-thing"
      />
      {configurations.some((c) => c.configuration !== null) && (
        <Choice
          label="Configuration"
          value={configuration ?? ''}
          options={configurations.map((c) => ({ value: c.configuration ?? '', words: c.words }))}
          onChoose={(c) => change(model.id, c || null)}
          testid="run-engine-configuration"
        />
      )}
      <Button disabled={busy} onClick={() => void go()} data-testid="run-engine-go">
        <Play size={14} /> {busy ? 'Running…' : 'Run'}
      </Button>
      <div className="basis-full space-y-1.5 empty:hidden">
        {setsValues && (
          <p className="text-caption text-ink-soft" data-testid="run-engine-sets-values">
            Runs on default values. To set values, open{' '}
            <a className="text-accent hover:underline" href={href(setsValues.to(model.id))}>
              {setsValues.words}
            </a>
            .
          </p>
        )}
        {engine.conformance && !engine.conformance.ok && (
          <p className="text-caption text-signal-warn">The last conformance check of the {toolOf(engine.name)} engine failed.</p>
        )}
        {report && <Ran run={report.run} titles={model.configurationTitles} />}
        {problem && <Refusal words={problem} />}
      </div>
    </>
  );
}

/**
 * A refusal in the engine's words: its first sentence, with the rest (each parameter that needs a value, each limit)
 * folded under it. The words this page puts before them are part of that sentence.
 */
function Refusal({ words }: { words: string }) {
  const lead = /^The engine rejected this run:\s*/.exec(words)?.[0].length ?? 0;
  const at = words.slice(lead).search(/[.:;](\s|$)/);
  const cut = at >= 0 ? lead + at + 1 : words.length;
  const rest = words.slice(cut).trim();
  return (
    <div className="text-caption text-signal-warn" data-testid="run-plant-problem">
      {rest ? (
        <details>
          <summary className="cursor-pointer">{words.slice(0, cut)}</summary>
          <p className="mt-1">{rest}</p>
        </details>
      ) : (
        <p>{words}</p>
      )}
    </div>
  );
}

function RunAPlant({ shelf, runs, engines, onRan }: { shelf: LibraryShelf; runs: EngineRun[] | null | undefined; engines: EngineInfo[]; onRan: () => void }) {
  const [name, setName] = useState('biosteam');
  const others = engines.filter((e) => !e.error && e.name !== 'biosteam' && modelsOf(e).length > 0);
  const broken = engines.filter((e) => e.error);
  const other = others.find((e) => e.name === name);
  return (
    <Card className="p-4" data-testid="studies-run-plant">
      <div className="flex flex-wrap items-end gap-2">
        {others.length > 0 && (
          <Choice
            label="Tool"
            value={name}
            options={['biosteam', ...others.map((e) => e.name)].map((n) => ({ value: n, words: toolOf(n) }))}
            onChoose={setName}
            testid="run-plant-engine"
          />
        )}
        {other ? <EngineModels key={other.name} engine={other} onRan={onRan} /> : <Plants shelf={shelf} runs={runs} onRan={onRan} />}
      </div>
      {broken.length > 0 && (
        <p className="text-caption text-signal-warn mt-2" data-testid="run-plant-unusable">
          Not available: {broken.map((e) => `${toolOf(e.name)} (${e.error})`).join('; ')}.
        </p>
      )}
    </Card>
  );
}

// ── Flowsheets ──────────────────────────────────────────────────────────

function FlowsheetCard({ info, onNew }: { info: FlowsheetInfo; onNew: () => void }) {
  return (
    <Card className="p-4 flex flex-col" data-testid="flowsheet-card" data-flowsheet={info.id}>
      <h3 className="text-section-title font-semibold leading-snug mb-1">{info.title}</h3>
      <p className="text-body text-ink-soft mb-2">{firstSentence(info.description)}</p>
      <p className="text-caption mb-2" data-testid="flowsheet-inputs">
        <span className="text-ink-soft">Inputs:</span> {info.inputs.map((i) => i.name).join(', ')}.
      </p>
      <details className="text-caption text-ink-soft mb-3 flex-1">
        <summary className="cursor-pointer hover:text-ink">Full description, input sources and price basis</summary>
        <p className="mt-1">{info.description}</p>
        <ul className="mt-1.5 space-y-0.5">
          {info.inputs.map((i) => (
            <li key={i.key}>
              <span className="text-ink">{i.name}</span>
              {i.unit && <span className="font-num"> ({i.unit})</span>}: {inputSourceWords(i)}
            </li>
          ))}
        </ul>
        {info.priceBasis && <p className="mt-1.5">The price is {info.priceBasis}.</p>}
      </details>
      <Button className="justify-center" onClick={onNew} data-testid="new-from-flowsheet">
        <Plus size={14} /> New scenario from this
      </Button>
    </Card>
  );
}

// ── Scenarios ───────────────────────────────────────────────────────────

function BiosteamCard({
  scenario,
  shelf,
  info,
}: {
  scenario: Scenario;
  shelf: FlowsheetInfo[];
  /** The service's binding of this scenario: null when it lists none for it, undefined until it answers. */
  info: ProformaScenarioInfo | null | undefined;
}) {
  // A person's changes to the scenario's inputs, its scope's overrides.
  const overrides = useStore(overridesFor(proformaScope(scenario.id)));
  const fits = useStore((s) => s.proformaFits[scenario.id]);
  const [art, setArt] = useState<Artifact | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // The service's newest run of this scenario, made in any browser, by the API or by Postdoc, else the one this
  // browser kept; undefined until the service answers.
  const [served, setServed] = useState<Artifact | null | undefined>(undefined);
  useEffect(() => {
    const ctrl = new AbortController();
    proformaNewestRun(scenario.id, ctrl.signal)
      .then(setServed)
      .catch(() => !ctrl.signal.aborted && setServed(null));
    return () => ctrl.abort();
  }, [scenario.id]);
  const runId = newestRunId(served, scenario.lastRunId);
  const flowsheetId = scenario.flowsheetId ?? scenario.modelId;

  useEffect(() => {
    setArt(null);
    setProblem(null);
    if (!runId) return;
    if (served && served.id === runId) {
      setArt(served);
      return;
    }
    const ctrl = new AbortController();
    proformaArtifact(runId, ctrl.signal)
      .then(setArt)
      .catch((e: unknown) => !ctrl.signal.aborted && setProblem(problemOf(e)));
    return () => ctrl.abort();
  }, [runId, served]);

  const flowsheet = shelf.find((f) => f.id === flowsheetId) ?? null;
  // The service's binding of the scenario (GET /api/proforma/scenarios, every scenario the project's): until it
  // answers, the card counts nothing; a scenario it does not list yet (this browser's, not yet saved, ADR-014) or
  // one it could not be asked about counts from the shelf, which says what can bind.
  const refused = info?.refused ?? null;
  const counts = info === undefined || refused ? null : inputCounts(scenario, info, shelf, overrides, fits ?? {});
  const price = art ? runPrice(art, shelf) : null;
  return (
    <Card className="p-4 flex flex-col" data-testid="biosteam-card" data-scenario={scenario.id}>
      <a href={href(`/proforma/scenario/${scenario.id}`)} className="text-section-title font-semibold hover:text-accent leading-snug">
        {scenario.name}
      </a>
      <p className="text-caption text-ink-soft mb-2">
        {flowsheet ? flowsheet.title : `Flowsheet ${flowsheetId}`}
        {scenario.createdAt && (
          <>
            {' '}
            · created <span className="font-num">{stamp(scenario.createdAt)}</span>
          </>
        )}
      </p>
      {scenario.description && <p className="text-body text-ink-soft mb-2">{scenario.description}</p>}
      <div className="mb-3 flex-1">
        {!runId && served !== undefined && (
          <p className="text-body" data-testid="scenario-not-run">
            No runs yet.
          </p>
        )}
        {runId && problem && <p className="text-caption text-signal-warn">The newest run could not be loaded. {problem}</p>}
        {art && price && <Price price={price} provenance={art.provenance} testid="scenario-price" />}
        {art && !price && <p className="text-body text-ink-soft">Price unavailable.</p>}
        {art && (
          <p className="text-caption text-ink-soft mt-1">
            <a className="hover:text-accent underline underline-offset-2" href={href(`/proforma/runs/${art.id}`)}>
              Run of <span className="font-num">{stamp(art.createdAt)}</span>
            </a>
          </p>
        )}
      </div>
      {refused && (
        <p className="text-caption text-signal-warn mb-3" data-testid="scenario-refused">
          These inputs were rejected. {refused}
        </p>
      )}
      {counts && (
        <p className="text-caption text-ink-soft font-num" data-testid="scenario-inputs">
          {counts.total} inputs: {counts.records} {counts.bound ? 'from records' : 'can use records'}
          {counts.computed > 0 && `, ${counts.computed} from fermOS fits`}
          {counts.kept > 0 && `, ${counts.kept} from ${counts.keptBy.join(' and ')}`}
          {counts.measured > 0 && `, ${counts.measured} from bench measurements`}
          {counts.assumed > 0 && `, ${counts.assumed} assumed`}
          {counts.conventions > 0 && `, ${counts.conventions} from conventions`}, {counts.waiting} with no value
        </p>
      )}
    </Card>
  );
}

// ── the index ───────────────────────────────────────────────────────────

export default function Proforma() {
  const allScenarios = useStore((s) => s.scenarios);
  const dialogOpen = useStore((s) => s.ui.newScenarioOpen);
  const setUI = useStore((s) => s.setUI);
  const scenarios = useMemo(() => allScenarios.filter((sc) => sc.kind === 'biosteam'), [allScenarios]);

  const [shelf, setShelf] = useState<FlowsheetInfo[] | null>(null);
  const [shelfProblem, setShelfProblem] = useState<string | null>(null);
  const [preset, setPreset] = useState<string | null>(null);
  // The service's binding of every scenario of the project; null until it answers, [] when it cannot be asked.
  const [bound, setBound] = useState<ProformaScenarioInfo[] | null>(null);
  const [library, setLibrary] = useState<LibraryShelf | null>(null);
  const [libraryProblem, setLibraryProblem] = useState<string | null>(null);
  // The project's runs of the biosteam engine, newest first; undefined until they answer, null when they cannot be read.
  const [runs, setRuns] = useState<EngineRun[] | null | undefined>(undefined);
  // The engines registered here; with none listed, the library's plants are still offered.
  const [engines, setEngines] = useState<EngineInfo[]>([]);
  const [ranAt, setRanAt] = useState(0);
  // The scenarios made from runs, counted: the empty state names them when the project has no Proforma scenario.
  const [fromRuns, setFromRuns] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    setShelfProblem(null);
    proformaShelf(ctrl.signal)
      .then(setShelf)
      .catch((e: unknown) => !ctrl.signal.aborted && setShelfProblem(problemOf(e)));
    libraryShelf(ctrl.signal)
      .then(setLibrary)
      .catch((e: unknown) => !ctrl.signal.aborted && setLibraryProblem(problemOf(e)));
    proformaScenarios({ host: null }, ctrl.signal)
      .then(setBound)
      .catch(() => !ctrl.signal.aborted && setBound([]));
    listScenarios(ctrl.signal).then(
      (all) => setFromRuns(all.length),
      () => undefined,
    );
    return () => ctrl.abort();
  }, []);

  // Read again after a run made here: a run can give a model of another engine a configuration.
  useEffect(() => {
    const ctrl = new AbortController();
    listRuns(ctrl.signal, 'biosteam')
      .then(setRuns)
      .catch(() => !ctrl.signal.aborted && setRuns(null));
    listEngines(ctrl.signal).then(setEngines, () => undefined);
    return () => ctrl.abort();
  }, [ranAt]);

  // The dialog belongs to this page: leaving the page closes it, so it does
  // not reopen on the next visit. (StrictMode's rehearsal unmount leaves the
  // route where it is, and the palette's open survives it.)
  useEffect(
    () => () => {
      if (!/^#\/proforma\/?(\?.*)?$/.test(window.location.hash)) useStore.getState().setUI({ newScenarioOpen: false });
    },
    [],
  );

  const openDialog = (flowsheetId: string | null) => {
    setPreset(flowsheetId);
    setUI({ newScenarioOpen: true });
  };

  return (
    <div>
      <PageHeader
        title="Proforma"
        subtitle="Techno-economic analysis with BioSTEAM. Run published plants or create scenarios with your own inputs."
        actions={
          <>
            <LinkButton to="/proforma/studies">
              <BookOpen size={14} /> All runs
            </LinkButton>
            <Button variant="primary" onClick={() => openDialog(null)} data-testid="new-scenario">
              <Plus size={14} /> New scenario from a flowsheet
            </Button>
          </>
        }
      />
      <OwnerTabs tabs={PROFORMA_TABS} />

      {(shelfProblem || libraryProblem) && (
        <Card className="p-4 mb-5" data-testid="shelf-down">
          <p className="text-body text-signal-warn">Plants and flowsheets could not be loaded. {shelfProblem ?? libraryProblem}</p>
        </Card>
      )}

      {library && (
        <section className="mb-6" data-testid="reference-runs">
          <h2 className="text-section-title font-semibold mb-1 flex items-center gap-2">
            <Play size={16} className="text-ink-soft" /> Run a plant
          </h2>
          <p className="text-body text-ink-soft mb-3">
            Plant models from BioSTEAM&rsquo;s <span className="font-num">biorefineries</span> package, each run with its default values.
          </p>
          <RunAPlant shelf={library} runs={runs} engines={engines} onRan={() => setRanAt(Date.now())} />
        </section>
      )}

      <section className="mb-6" data-testid="flowsheets">
        <h2 className="text-section-title font-semibold mb-3 flex items-center gap-2">
          <FlaskConical size={16} className="text-ink-soft" /> Flowsheets
        </h2>
        {shelf?.length === 0 && (
          <p className="text-body">
            <NoFlowsheetLine />
          </p>
        )}
        <div className="grid grid-cols-2 xl:grid-cols-3 gap-4">
          {shelf?.map((f) => (
            <FlowsheetCard key={f.id} info={f} onNew={() => openDialog(f.id)} />
          ))}
        </div>
      </section>

      <section data-testid="scenarios">
        <h2 className="text-section-title font-semibold mb-3 flex items-center gap-2">
          <LineChart size={16} className="text-ink-soft" /> Scenarios
        </h2>
        {scenarios.length === 0 ? (
          <StateBlock
            title={fromRuns ? 'No Proforma scenarios yet' : 'No scenarios yet'}
            body={
              <>
                {fromRuns > 0 && `${fromRuns} scenario${fromRuns === 1 ? '' : 's'} made from a run ${fromRuns === 1 ? 'is' : 'are'} listed in All runs. `}
                To create a scenario here, select New scenario from this on a flowsheet.
              </>
            }
            icon={<LineChart size={28} />}
            action={
              fromRuns > 0 && (
                <LinkButton to="/proforma/studies">
                  <BookOpen size={14} /> All runs
                </LinkButton>
              )
            }
          />
        ) : (
          <div className="grid grid-cols-2 xl:grid-cols-3 gap-4">
            {scenarios.map((sc) => (
              <BiosteamCard key={sc.id} scenario={sc} shelf={shelf ?? []} info={bound === null ? undefined : (bound.find((b) => b.id === sc.id) ?? null)} />
            ))}
          </div>
        )}
      </section>

      <NewScenarioDialog open={dialogOpen} onClose={() => setUI({ newScenarioOpen: false })} initialFlowsheet={preset} />
    </div>
  );
}
