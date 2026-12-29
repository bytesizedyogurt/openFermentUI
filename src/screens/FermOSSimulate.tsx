// fermOS → Simulate (D1, D2, D5, D6, D14, E.1‴).
//
// WHAT IT DOES. A person chooses a model family (kinetics.py's, each shown with its equations in plain
// Unicode and one line saying what it is; a family the service declares and cannot run, `socket`, is left
// out), the strain whose records bind (or every strain on file), the product and the sugar, and where the
// parameters start from: the records, a fit fermOS keeps, or a saved simulation. The service binds every
// parameter the family declares (fermos.bind_parameters): a fit a person chose, the records through the
// aggregate gate, a saved simulation, a named person's value, a stated convention. The parameter panel shows
// each with its source; what still waits is said above Simulate, which stays disabled until nothing does and
// says what. Simulate posts the family scope's overrides; the service integrates on scipy and keeps one
// `fermos.simulation` artifact.
//
// D1, AMENDED. A fit takes only a deposition's measurements. A simulation
// may take records, fits, artifacts, a person's assumptions and stated
// conventions, each labelled; its provenance is basis_provenance over all of
// them, so one with any typed value is `assumed`. A simulation never pretends
// to be a measurement: its curves are computed lines (TimeCourse), and the
// card above the figure says what it was built from.
//
// THE RESULT. The time course (every state; the volume where it varies; the oxygen uptake rate on the second
// axis), the end state (final titre, yield achieved, productivity, the hour the sugar runs out; for a
// chemostat its steady state too: X, S, P and D·P, or washout, whether washout is a second stable state, and
// which one the run reached, each the service's number), the ceiling card (Yp/s alongside each geneOS
// ceiling the service read for the strain's host models: flagged when above, never clamped, D11), the
// parameters with their sources and intervals, and the basis. A simulation started from a fit is drawn with the
// fitted run's own readings as filled points. From there: Fit this model to a bench run
// (Fits, with the model chosen), Design the vessel (fermOS → Vessel), Use as a train's inlet (pureOS →
// Builder opens a new train whose inlet is this simulation's broth at harvest, which the service reads from
// the saved series), and Send to Proforma (the OF-BLD-019 §5.1 bridge, which reads a simulation's end state
// as it reads a fit's forecast).
//
// THE SCREEN COMPUTES NOTHING. Every number here is the service's answer or
// the person's override; the CSVs export the artifact's own numbers. No
// numeric control is rendered here: every parameter is the panel's (E.1‴).
import { useEffect, useMemo, useState } from 'react';
import type { FermosFitInfo } from '@/lib/proforma';
import { overridesFor, useStore } from '@/store';
import { askName } from '@/lib/askName';
import { href, useRoute } from '@/router';
import { EngineRunLink } from '@/components/EngineRunLink';
import { Button, Callout, SectionTitle } from '@/components/ui';
import { ProvenanceBadge } from '@/components/Provenance';
import { ParameterPanel } from '@/components/ParameterPanel';
import { SourceChip, shown } from '@/components/ParameterRow';
import { TimeCourse } from '@/components/figures';
import { CARBON_SOURCES } from '@/data/vocabulary';
import { PRODUCT_WORDS, productWords } from '@/lib/geneos';
import { strainWords } from '@/lib/catalogues';
import { paramScope, type ParameterSpec, type ParameterValue, type ParamScope } from '@/lib/params';
import { fermosFits, plainNote, proformaShelf } from '@/lib/proforma';
import { exportCSV } from '@/lib/csv';
import { fmt } from '@/engine/units';
import {
  FermosDown,
  FermosRefused,
  FIT_LENGTH,
  LOGISTIC,
  UNTIL_RUN_OUT,
  familyScope,
  fermosBind,
  fermosFamilies,
  fermosSimulate,
  fermosSimulations,
  fitSeriesOf,
  fitWords,
  forecastFits,
  isFitFamily,
  keptFits,
  paramAskOf,
  readingsOn,
  sentence,
  simulationWords,
  timeCourseOf,
  takesVessel,
  vesselPath,
  type FamilyInfo,
  type FermosBinding,
  type SimulateAsk,
  type SimulationResult,
  type SimulationSummary,
  type SteadyState,
} from '@/lib/fermos';
import { builderInletPath } from '@/lib/pureos';
import { SendToProforma } from './FermOSForecast';

/** The panel's groups, in the order Appendix 2 §A lists them. */
const SIMULATE_GROUPS = ['Growth', 'Product', 'Substrate', 'Inhibition', 'Oxygen', 'Feed', 'Dilution', 'Storage', 'Start values', 'Run length'];
/** How long the screen waits after a change before asking what waits. */
const BIND_AFTER_MS = 350;
type Start = 'records' | 'fit' | 'simulation';

const problemOf = (e: unknown) =>
  e instanceof FermosDown ? `${e.message} ${e.remedy ?? ''}`.trim() : e instanceof FermosRefused ? e.message : e instanceof Error ? e.message : String(e);

/** Each origin in words, for the card that says what a simulation was built from. */
function originWords(v: ParameterValue): string {
  if (v.origin === 'measurement') return `measurements recorded by ${v.overriddenBy ?? 'name not recorded'}`;
  if (v.origin === 'model-estimate') return `estimates by ${v.overriddenBy ?? 'model not recorded'}`;
  if (v.overriddenBy) return `values entered by ${v.overriddenBy}`;
  switch (v.origin) {
    case 'record':
      return 'records';
    case 'fit':
      return 'a fit';
    case 'artifact':
      return 'a saved result';
    case 'simulation':
      return 'a saved simulation';
    case 'convention':
      return 'stated conventions';
    case 'library-default':
      return "the library's defaults";
    default:
      return 'no source';
  }
}

/**
 * A family's equations. The service sends one note: a paragraph naming the family, the equations, then how the code
 * computes them, which restates an equation where the two differ. The restated equation is the one computed, so it
 * stands in the equation's place.
 */
function equationsOf(note: string): string {
  const [, equations = '', ...asComputed] = note.split(/\n\s*\n/);
  const left = (line: string) => line.split(' = ')[0];
  const restated = new Map((asComputed.join('\n').match(/^d\w\/dt = .*$/gm) ?? []).map((l) => [left(l), l]));
  return equations
    .split('\n')
    .map((l) => restated.get(left(l)) ?? l)
    .join('\n');
}

function FamilyChooser({ families, chosen, onChoose }: { families: FamilyInfo[]; chosen: string; onChoose: (id: string) => void }) {
  return (
    <div role="radiogroup" aria-label="Model family" className="grid grid-cols-1 md:grid-cols-3 gap-2 items-start" data-testid="simulate-families">
      {families.map((f) => {
        const on = f.id === chosen;
        return (
          <div key={f.id} className={`card p-3 ${on ? 'ring-2 ring-accent' : ''}`} data-testid="simulate-family" data-family={f.id}>
            <button
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChoose(f.id)}
              className="text-left w-full"
            >
              <span className="font-medium text-body">{f.title}</span>
              <span className="block text-caption text-ink-soft">{f.what}</span>
            </button>
            <details className="mt-1" open={on}>
              <summary className="text-caption text-ink-soft cursor-pointer hover:text-accent">Equations</summary>
              <pre className="text-caption whitespace-pre-wrap font-num mt-1" data-testid="simulate-equations">
                {equationsOf(f.equations)}
              </pre>
            </details>
          </div>
        );
      })}
    </div>
  );
}

function BuiltFrom({ r, specs }: { r: SimulationResult; specs: ParameterSpec[] }) {
  const groups = new Map<string, string[]>();
  for (const v of [...r.parameters, ...r.start]) {
    const w = originWords(v);
    const s = specs.find((x) => x.key === v.key);
    groups.set(w, [...(groups.get(w) ?? []), s?.symbol || s?.label || v.key]);
  }
  return (
    <div className="card p-3" data-testid="simulation-built-from" data-provenance={r.provenance}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">
          Simulation: {r.title}
        </span>
        <ProvenanceBadge p={r.provenance} />
      </div>
      <p className="text-caption text-ink-soft mt-1">
        Provenance is that of the least certain parameter source
        {r.provenance === 'assumed' ? ' (assumed, because it uses a value a person entered)' : ''}.{' '}
        <a className="hover:text-accent underline underline-offset-2" href={href(`/biorepo/artifacts/${r.artifactId}`)}>
          Saved
        </a>
        ; <EngineRunLink artifactId={r.artifactId} engine="kinetics" />.
      </p>
      <ul className="text-caption mt-1 space-y-0.5">
        {[...groups.entries()].map(([w, names]) => (
          <li key={w}>
            <span className="text-ink-soft">From {w}:</span> <span className="font-num">{names.join(', ')}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The service's words on a steady state, without the values the card lists and the name it gives the washout expression. */
const steadyWords = (words: string) => words.replace(/^Steady state at D = .*? h⁻¹\. /, '').replace(/D5's (.*?) reads /, '$1 is ');

/** A chemostat's steady state: the service's X, S, P and D·P, or washout, in its own words. */
function SteadyStateCard({ ss, units }: { ss: SteadyState; units: Record<string, string> }) {
  const conc = units.P ?? units.X ?? '';
  const rows: [string, string, number | null, string][] = [
    ['X', 'Cells', ss.X, units.X ?? conc],
    ['S', 'Sugar', ss.S, units.S ?? conc],
    ['P', 'Product', ss.P, conc],
    ['productivity', 'Productivity, D·P', ss.productivity, `${conc} h⁻¹`],
  ];
  return (
    <div
      className="mt-2 border-t border-line/60 pt-2"
      data-testid="simulation-steady"
      data-washout={ss.washout ? 'true' : 'false'}
      data-bistable={ss.bistable ? 'true' : 'false'}
      data-reached={ss.reached ?? ''}
    >
      <h4 className={`font-medium text-body ${ss.washout ? 'text-signal-warn' : ''}`}>
        {ss.washout ? 'No steady state: the cells wash out' : `At steady state, D = ${fmt(ss.dilutionRate, 4)} h⁻¹`}
      </h4>
      {!ss.washout && (
        <ul className="text-body space-y-0.5">
          {rows.map(([key, label, value, unit]) => (
            <li key={key} data-testid="steady-value" data-key={key} data-value={value == null ? '' : String(value)}>
              {label}: <span className="font-num">{value == null ? '—' : fmt(value, 4)}</span> {unit}
            </li>
          ))}
        </ul>
      )}
      <p className={`text-caption mt-1 ${ss.washout || (ss.bistable && ss.reached === 'washout') ? 'text-signal-warn' : 'text-ink-soft'}`}>{steadyWords(ss.words)}</p>
    </div>
  );
}

/** What the service says of a parameter the chosen fit's run did not identify (fermos.py): its key, then why. */
const UNIDENTIFIED_FLAG = /^(\w+) is bound to fit \w+, whose run did not identify it: /;

function EndState({ r, specs }: { r: SimulationResult; specs: ParameterSpec[] }) {
  const u = r.units;
  const conc = u.P ?? u.Q ?? u.X ?? '';
  const unidentified = r.flags.flatMap((f) => f.match(UNIDENTIFIED_FLAG)?.[1] ?? []);
  // The parameters table shows an out-of-bounds value's flag on its own row.
  const onRows = new Set([...r.parameters, ...r.start].map((v) => v.outOfBounds));
  // The steady state's own heading says that the cells wash out.
  const others = r.flags.filter((f) => !UNIDENTIFIED_FLAG.test(f) && !onRows.has(f) && !(r.steadyState?.washout && f.startsWith('No steady culture')));
  const error = fmt(r.massBalance.closure * 100, 2);
  return (
    <section className="card p-3" aria-label="End state" data-testid="simulation-end">
      <h3 className="font-medium text-body mb-1">Results at harvest</h3>
      <ul className="text-body space-y-0.5">
        <li>
          Final titre: <span className="font-num" data-testid="simulation-titre">{r.finalTitre == null ? '—' : fmt(r.finalTitre, 4)}</span> {r.finalTitre == null ? 'this model family has no product' : conc}
        </li>
        <li>
          Yield achieved: <span className="font-num" data-testid="simulation-yield">{r.yieldAchieved == null ? '—' : fmt(r.yieldAchieved, 4)}</span> g g⁻¹, product made over
          sugar used
        </li>
        <li data-testid="simulation-productivity">
          Productivity: <span className="font-num">{r.productivity == null ? '—' : fmt(r.productivity, 4)}</span> {conc} h⁻¹,{' '}
          {r.steadyState ? "final titre divided by run time. For a chemostat, use the steady-state value (D·P) below" : 'titre divided by harvest time'}
        </li>
        <li data-testid="simulation-runs-out">
          {r.sugarRunsOutH != null ? (
            <>
              The sugar runs out at <span className="font-num">{fmt(r.sugarRunsOutH, 4)}</span> h
            </>
          ) : (
            <>The sugar does not run out within the run</>
          )}
          ; harvested at <span className="font-num">{fmt(r.harvestH, 4)}</span> h.
        </li>
      </ul>
      <p className={`text-caption mt-1 ${r.massBalance.ok ? 'text-ink-soft' : 'text-signal-warn'}`} title={r.massBalance.note}>
        {r.massBalance.ok ? `The sugar mass balance closes within ${r.massBalance.closure < 1e-4 ? '0.01' : error} %.` : `The sugar mass balance does not close. Its error is ${error} %.`}
      </p>
      {r.steadyState && <SteadyStateCard ss={r.steadyState} units={u} />}
      {unidentified.length > 0 && (
        <p className="text-caption text-signal-warn mt-1" data-testid="simulation-flag">
          The fitted run did not identify {unidentified.map((k) => specs.find((s) => s.key === k)?.symbol || k).join(', ')}. {unidentified.length > 1 ? 'Their true values may lie outside the intervals shown.' : 'Its true value may lie outside the interval shown.'}
        </p>
      )}
      {others.map((f) => (
        <p key={f} className="text-caption text-signal-warn mt-1" data-testid="simulation-flag">
          {sentence(f)}
        </p>
      ))}
      {r.our.note && <p className="text-caption text-ink-soft mt-1">{plainNote(r.our.note)}</p>}
    </section>
  );
}

function CeilingCard({ r }: { r: SimulationResult }) {
  const c = r.ceiling;
  return (
    <section className="card p-3" aria-label="Yield and maximum yield" data-testid="simulation-ceiling" data-flagged={c?.flagged ? 'true' : 'false'}>
      <h3 className="font-medium text-body mb-1">Yp/s and the geneOS maximum yield</h3>
      {!c ? (
        <p className="text-caption text-ink-soft">
          No maximum yield to compare. Select a strain, product and sugar that geneOS has a model for.
        </p>
      ) : (
        <>
          {c.flagged && (
            <Callout kind="warn" title="Yp/s is above the maximum yield">
              Yp/s is higher than the maximum yield that the organism&rsquo;s reaction network allows from {c.sugar}.
              The simulation uses the value unchanged. Check its source and basis.
            </Callout>
          )}
          {c.rows.length > 0 && (
            <ul className="space-y-1 mt-1">
              {c.rows.map((row) => (
                <li key={row.modelId} className="text-caption" data-testid="simulation-ceiling-row" data-model={row.modelId} data-above={row.above ? 'true' : 'false'}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{row.modelName}</span>
                    <a className="font-num hover:text-accent underline underline-offset-2" href={href(`/biorepo/artifacts/${row.artifactId}`)}>
                      maximum {fmt(row.ceilingGPerG, 4)} g g⁻¹
                    </a>
                    <ProvenanceBadge p={row.provenance} compact />
                  </div>
                  <div>
                    Yp/s <span className="font-num">{row.ypsGPerG == null ? '—' : fmt(row.ypsGPerG, 4)}</span> g g⁻¹ · yield achieved{' '}
                    <span className="font-num">{row.yieldAchievedGPerG == null ? '—' : fmt(row.yieldAchievedGPerG, 4)}</span> g g⁻¹
                  </div>
                  <div className={row.above ? 'text-signal-warn' : 'text-ink-soft'}>{row.words}</div>
                  <div className="text-ink-soft">{row.matchWords}</div>
                </li>
              ))}
            </ul>
          )}
          {c.empty && (
            <p className="text-caption text-ink-soft" data-testid="simulation-ceiling-empty">
              {plainNote(c.empty)}{' '}
              <a className="text-accent hover:underline" href={href(c.computeAt)}>
                Open Maximum yield
              </a>
            </p>
          )}
        </>
      )}
    </section>
  );
}

function ParamTable({ r, specs }: { r: SimulationResult; specs: ParameterSpec[] }) {
  const spec = new Map(specs.map((s) => [s.key, s]));
  const rows = [...r.parameters, ...r.start];
  const csv = () =>
    exportCSV(
      `simulation-${r.artifactId}-parameters.csv`,
      ['Parameter', 'Symbol', 'Value', 'Low', 'High', 'Unit', 'Origin', 'By', 'Source', 'Records'],
      rows.map((v) => [
        v.key,
        spec.get(v.key)?.symbol ?? '',
        v.value ?? '',
        v.low ?? '',
        v.high ?? '',
        spec.get(v.key)?.unit ?? '',
        v.origin,
        v.overriddenBy ?? '',
        v.source?.id ?? v.source?.note ?? '',
        v.recordIds.join(' '),
      ]),
    );
  return (
    <section aria-label="Parameters" data-testid="simulation-params">
      <SectionTitle right={<Button onClick={csv}>CSV</Button>}>Parameters and sources</SectionTitle>
      <div className="overflow-x-auto">
        <table className="w-full text-caption">
          <thead>
            <tr className="text-ink-soft text-left">
              <th className="py-1 pr-2 font-medium">Parameter</th>
              <th className="py-1 pr-2 font-medium">Value</th>
              <th className="py-1 pr-2 font-medium">Interval</th>
              <th className="py-1 pr-2 font-medium">Unit</th>
              <th className="py-1 font-medium">Source</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((v) => {
              const s = spec.get(v.key);
              return (
                <tr key={v.key} className="border-t border-line/60" data-testid="simulation-param" data-key={v.key} data-origin={v.origin}>
                  <td className="py-1 pr-2">
                    {s?.label ?? v.key} <span className="font-num text-ink-soft">{s?.symbol}</span>
                  </td>
                  <td className="py-1 pr-2 font-num">{shown(v.value)}</td>
                  <td className="py-1 pr-2 font-num">{v.low != null && v.high != null && v.low !== v.high ? `${shown(v.low)} to ${shown(v.high)}` : ''}</td>
                  <td className="py-1 pr-2 font-num">{s?.unit ?? ''}</td>
                  <td className="py-1">
                    <SourceChip value={v} />
                    {v.outOfBounds && <span className="block text-signal-warn">{v.outOfBounds}</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function FermOSSimulate() {
  const route = useRoute();
  const strains = useStore((s) => s.strains);
  const depositions = useStore((s) => s.depositions);
  const runbooks = useStore((s) => s.runbooks);
  const [families, setFamilies] = useState<FamilyInfo[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [family, setFamily] = useState<string>(route.query.get('family') ?? '');
  const [strain, setStrain] = useState<string>(route.query.get('strain') ?? '');
  // The products this build has words for (lib/geneos.ts's PRODUCT_WORDS).
  const products = useMemo(() => Object.keys(PRODUCT_WORDS), []);
  // null: nobody has chosen, so the family's own default; '': Not specified, chosen.
  const [product, setProduct] = useState<string | null>(route.query.get('product'));
  const [sugar, setSugar] = useState<string>(route.query.get('sugar') ?? 'glucose');
  const queryStart = route.query.get('start');
  const [start, setStart] = useState<Start>(queryStart === 'fit' || queryStart === 'simulation' ? queryStart : 'records');
  const [fit, setFit] = useState<string>(route.query.get('fit') ?? '');
  const [kept, setKept] = useState<string>(route.query.get('simulation') ?? '');
  const [preset, setPreset] = useState<SimulateAsk['durationPreset']>(UNTIL_RUN_OUT);
  const [fits, setFits] = useState<FermosFitInfo[] | null>(null);
  // The model each saved kinetic fit is of, by the fit's artifact id; a fit that gave no parameters has none.
  const [models, setModels] = useState<Record<string, string>>({});
  const [sims, setSims] = useState<SimulationSummary[] | null>(null);
  const [listProblem, setListProblem] = useState<string | null>(null);
  const [scopeData, setScopeData] = useState<ParamScope | null>(null);
  const [scopeProblem, setScopeProblem] = useState<string | null>(null);
  const [binding, setBinding] = useState<FermosBinding | null>(null);
  const [bindProblem, setBindProblem] = useState<string | null>(null);
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [runProblem, setRunProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The overrides the result shown was run with.
  const [ranWith, setRanWith] = useState('');

  // The families.
  useEffect(() => {
    const ctrl = new AbortController();
    setProblem(null);
    fermosFamilies(ctrl.signal)
      .then(setFamilies)
      .catch((e: unknown) => !ctrl.signal.aborted && setProblem(problemOf(e)));
    return () => ctrl.abort();
  }, []);

  const runnable = (families ?? []).filter((f) => !f.socket);
  const chosen = runnable.find((f) => f.id === family) ?? runnable.find((f) => f.id === 'batch_v1') ?? runnable[0] ?? null;
  // A family with no product state in the broth (P) names no product by default, and Not specified stays chosen
  // once a person chose it.
  const freeProduct = !!chosen && chosen.states.includes('P');
  const productDefault = freeProduct ? (products.includes('ethanol') ? 'ethanol' : (products[0] ?? '')) : '';
  const productChosen = product === '' ? '' : product && products.includes(product) ? product : productDefault;
  const strainChosen = strains.some((s) => s.id === strain) ? strain : '';
  // A model starts from a fit of its own, a logistic fit or a forecast, which rests on one.
  const offered = fits?.filter((f) => [undefined, LOGISTIC, chosen?.id].includes(models[f.artifactId])) ?? null;
  const fitChosen = !offered || offered.some((f) => f.artifactId === fit) ? fit : '';
  const ready = start === 'records' || (start === 'fit' && !!fitChosen) || (start === 'simulation' && !!kept);
  const ask: SimulateAsk | null = chosen
    ? {
        family: chosen.id,
        strain: strainChosen || null,
        product: productChosen || null,
        sugar: sugar || null,
        fitArtifact: start === 'fit' && fitChosen ? fitChosen : null,
        startFrom: start === 'fit' && fitChosen ? 'fit' : start === 'simulation' && kept ? `simulation:${kept}` : 'records',
        durationPreset: start === 'fit' && fitChosen ? preset : UNTIL_RUN_OUT,
      }
    : null;
  const askKey = JSON.stringify(ask);
  const scope = chosen ? familyScope(chosen.id) : '';
  const overrides = useStore(overridesFor(scope));
  const overridesKey = JSON.stringify(overrides);
  // The family's own specs name the unit each override is sent in (lib/params.ts, `inputsOf`).
  const specs = chosen?.specs ?? [];

  // The fits and saved simulations to start from, asked when that start is chosen.
  useEffect(() => {
    if (start === 'records') return;
    const ctrl = new AbortController();
    setListProblem(null);
    const load =
      start === 'fit'
        ? proformaShelf(ctrl.signal).then((shelf) => {
            // The fits list is read for a flowsheet (what each can feed it):
            // the first one a scenario can name; the fits are the same for any.
            const flowsheet = shelf[0];
            if (!flowsheet) throw new FermosRefused(422, 'Fits could not be loaded because no scenario flowsheet is available.');
            return Promise.all([fermosFits(flowsheet.id, ctrl.signal), keptFits(ctrl.signal)]).then(([all, saved]) => {
              const of = Object.fromEntries(forecastFits({}, saved).map(([id, f]) => [id, f.kinetic?.model ?? LOGISTIC]));
              setModels(of);
              setFits(all.filter((x) => x.tool === 'growth_forecast' || x.artifactId in of));
            });
          })
        : fermosSimulations(ctrl.signal).then(setSims);
    load.catch((e: unknown) => !ctrl.signal.aborted && setListProblem(problemOf(e)));
    return () => ctrl.abort();
  }, [start]);

  // The panel's scope, bound as the simulation would bind it.
  useEffect(() => {
    setScopeData(null);
    setScopeProblem(null);
    setResult(null);
    setRunProblem(null);
    if (!ask || !ready) return;
    const ctrl = new AbortController();
    paramScope(scope, paramAskOf(ask), ctrl.signal)
      .then(setScopeData)
      .catch((e: unknown) => !ctrl.signal.aborted && setScopeProblem(problemOf(e)));
    return () => ctrl.abort();
    // `askKey` names the ask; the scope follows its family.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [askKey, ready]);

  // What waits, with the person's overrides laid on: what Simulate would refuse for.
  useEffect(() => {
    setBinding(null);
    setBindProblem(null);
    if (!ask || !ready) return;
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      fermosBind(ask, overrides, specs, ctrl.signal)
        .then(setBinding)
        .catch((e: unknown) => !ctrl.signal.aborted && setBindProblem(problemOf(e)));
    }, BIND_AFTER_MS);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [askKey, overridesKey, ready]);

  const label = (key: string) => specs.find((s) => s.key === key)?.label ?? key;
  // The panel states its own notes; these are the ones only the binding adds.
  const notes = (binding?.notes ?? []).filter((n) => !scopeData?.notes.includes(n));
  const waiting = binding?.waiting ?? [];
  // What the family would refuse though nothing waits holds the button, in the run's own words
  // (fermos.run_refusal).
  const refused = binding?.refused ?? null;
  const canRun = !!ask && ready && !!binding && waiting.length === 0 && !refused && !busy;

  const simulate = async () => {
    if (!ask || !canRun) return;
    const by = await askName();
    if (!by) return;
    setBusy(true);
    setRunProblem(null);
    fermosSimulate(ask, overrides, specs, by)
      .then((r) => {
        setResult(r);
        setRanWith(overridesKey);
      })
      .catch((e: unknown) => {
        setResult(null);
        setRunProblem(problemOf(e));
      })
      .finally(() => setBusy(false));
  };

  // The readings of the run the chosen fit was made on, drawn over the simulation it started.
  const run = start === 'fit' ? depositions.find((d) => d.id === fits?.find((f) => f.artifactId === fitChosen)?.depositionId) : undefined;
  const runbook = runbooks.find((r) => r.id === run?.runbookId);
  const readings = result && run && runbook ? readingsOn(result, fitSeriesOf(run, runbook)) : [];

  const strainLabel = (id: string) => {
    const s = strains.find((x) => x.id === id);
    return s ? strainWords(s) : id;
  };

  return (
    <div className="space-y-4" data-testid="fermos-simulate">
      <p className="text-body text-ink-soft">
        Choose a kinetic model and a source for each parameter: records from papers, a fit, a saved simulation, your
        own value or a convention.
      </p>
      {problem && <Callout kind="warn">{problem}</Callout>}
      {families === null && !problem && <p className="text-caption text-ink-soft">Loading models…</p>}
      {families && <FamilyChooser families={runnable} chosen={chosen?.id ?? ''} onChoose={setFamily} />}

      {chosen && (
        <div className="flex flex-wrap items-end gap-3" data-testid="simulate-choosers">
          <label className="text-caption text-ink-soft">
            <span className="block mb-0.5">Strain</span>
            <select className="input" aria-label="Strain" value={strainChosen} onChange={(e) => setStrain(e.target.value)} data-testid="simulate-strain">
              <option value="">All strains</option>
              {strains.map((s) => (
                <option key={s.id} value={s.id}>
                  {strainLabel(s.id)}
                </option>
              ))}
            </select>
          </label>
          <label className="text-caption text-ink-soft">
            <span className="block mb-0.5">Product</span>
            <select className="input" aria-label="Product" value={productChosen} onChange={(e) => setProduct(e.target.value)} data-testid="simulate-product">
              {products.map((p) => (
                <option key={p} value={p}>
                  {productWords(p).option}
                </option>
              ))}
              <option value="">Not specified</option>
            </select>
          </label>
          <label className="text-caption text-ink-soft">
            <span className="block mb-0.5">Sugar</span>
            <select className="input" aria-label="Sugar" value={sugar} onChange={(e) => setSugar(e.target.value)} data-testid="simulate-sugar">
              {CARBON_SOURCES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-caption text-ink-soft">
            <span className="block mb-0.5">Start from</span>
            <select className="input" aria-label="Start from" value={start} onChange={(e) => setStart(e.target.value as Start)} data-testid="simulate-start">
              <option value="records">Records</option>
              <option value="fit">A fit</option>
              <option value="simulation">A saved simulation</option>
            </select>
          </label>
          {start === 'fit' && offered && offered.length > 0 && (
            <>
              <label className="text-caption text-ink-soft">
                <span className="block mb-0.5">Fit</span>
                <select className="input" aria-label="Fit" value={fitChosen} onChange={(e) => setFit(e.target.value)} data-testid="simulate-fit">
                  <option value="">select one</option>
                  {offered.map((f) => (
                    <option key={f.artifactId} value={f.artifactId}>
                      {fitWords(f, depositions, runbooks, models[f.artifactId])}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-caption text-ink-soft">
                <span className="block mb-0.5">Run length</span>
                <select className="input" aria-label="Run length" value={preset} onChange={(e) => setPreset(e.target.value as SimulateAsk['durationPreset'])}>
                  <option value={UNTIL_RUN_OUT}>Until the sugar runs out</option>
                  <option value={FIT_LENGTH}>As long as the fitted run</option>
                </select>
              </label>
            </>
          )}
          {start === 'simulation' && sims && sims.length > 0 && (
            <label className="text-caption text-ink-soft">
              <span className="block mb-0.5">Saved simulation</span>
              <select className="input" aria-label="Saved simulation" value={kept} onChange={(e) => setKept(e.target.value)} data-testid="simulate-kept">
                <option value="">select one</option>
                {sims.map((s) => (
                  <option key={s.artifactId} value={s.artifactId}>
                    {simulationWords(s)}
                    {s.strain ? `, ${strainLabel(s.strain)}` : ''}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}
      {listProblem && <Callout kind="warn">{listProblem}</Callout>}
      {start === 'fit' && offered && offered.length === 0 && (
        <p className="text-caption" data-testid="simulate-no-fit">
          No fits this model can start from. Fit a bench run first.
        </p>
      )}
      {start === 'simulation' && sims && sims.length === 0 && (
        <p className="text-caption" data-testid="simulate-no-kept">
          No saved simulations yet.
        </p>
      )}
      {chosen && !ready && (start === 'fit' ? !!offered?.length : !!sims?.length) && <p className="text-caption text-ink-soft">Choose the {start === 'fit' ? 'fit' : 'saved simulation'} to start from.</p>}

      {chosen && ready && (
        <section aria-label="Parameters" className="card p-3" data-testid="simulate-panel">
          <SectionTitle>
            <span>{chosen.title} parameters</span>
          </SectionTitle>
          {scopeProblem && <Callout kind="warn">{sentence(scopeProblem)}</Callout>}
          {!scopeData && !scopeProblem && <p className="text-caption text-ink-soft">Loading parameter sources…</p>}
          <ParameterPanel scope={scope} data={scopeData} request={ask ? paramAskOf(ask) : undefined} groups={SIMULATE_GROUPS} />
          {scopeData && notes.length > 0 && (
            <ul className="text-caption text-ink-soft space-y-0.5 mt-2" data-testid="simulate-notes">
              {notes.map((n) => (
                <li key={n} title={n}>{sentence(n)}</li>
              ))}
            </ul>
          )}
        </section>
      )}

      {chosen && ready && (
        <div className="space-y-2" data-testid="simulate-run">
          {bindProblem && bindProblem !== scopeProblem && <Callout kind="warn">{sentence(bindProblem)}</Callout>}
          {!binding && !bindProblem && <p className="text-caption text-ink-soft">Checking what is missing…</p>}
          {binding && waiting.length > 0 && (
            <div className="text-caption" data-testid="simulate-waiting" data-keys={waiting.join(',')}>
              <p className="font-medium text-signal-warn">
                {waiting.length === 1 ? 'One parameter needs a value' : `${waiting.length} parameters need values`} before the simulation can run: {waiting.map(label).join(', ')}.
              </p>
              <p className="text-ink-soft mt-1">Enter each value in the panel, or choose a strain, sugar or fit that provides it.</p>
            </div>
          )}
          {binding && waiting.length === 0 && refused && (
            <p className="text-caption text-signal-warn" data-testid="simulate-refused">
              These values cannot be simulated: {sentence(refused)}
            </p>
          )}
          {binding && waiting.length === 0 && !refused && (
            <p className="text-caption text-ink-soft" data-testid="simulate-ready">
              All parameters have values.
            </p>
          )}
          <Button variant="primary" onClick={simulate} disabled={!canRun} data-testid="simulate-button">
            {busy ? 'Simulating…' : 'Simulate'}
          </Button>
          {runProblem && <Callout kind="warn">{sentence(runProblem)}</Callout>}
        </div>
      )}

      {result && (
        <div className="space-y-4" data-testid="simulation-result" data-artifact={result.artifactId}>
          {overridesKey !== ranWith && (
            <p className="text-caption text-signal-warn" data-testid="simulation-stale">
              A parameter has changed since this simulation. Simulate again to update these results.
            </p>
          )}
          <BuiltFrom r={result} specs={specs} />
          <TimeCourse
            title={`Simulated ${result.title.toLowerCase()} culture${result.strain ? ` of ${strainLabel(result.strain)}` : ''}${result.product ? `, making ${productWords(result.product).short}` : ''}${result.sugar ? ` from ${result.sugar}` : ''}`}
            {...timeCourseOf(result, specs)}
            readings={readings}
            csvName={`simulation-${result.artifactId}`}
          />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <EndState r={result} specs={specs} />
            <CeilingCard r={result} />
          </div>
          <ParamTable r={result} specs={specs} />
          <div className="flex flex-wrap items-center gap-2" data-testid="simulation-actions">
            {isFitFamily(result.family) && (
              <a className="btn" href={href(`/fermos?family=${encodeURIComponent(result.family)}`)} data-testid="simulation-fit-link">
                Fit this model to a bench run
              </a>
            )}
            {takesVessel(result) && (
              <a className="btn" href={href(vesselPath(result.artifactId))} data-testid="simulation-vessel-link">
                Design the vessel
              </a>
            )}
            {/* The broth that leaves fermOS is the stream that enters pureOS. */}
            <a className="btn" href={href(builderInletPath({ kind: 'simulation', id: result.artifactId }))} data-testid="simulation-train-inlet">
              Use as the inlet of a train
            </a>
          </div>
          <SendToProforma artifactId={result.artifactId} tool="fermos.simulation" />
        </div>
      )}
    </div>
  );
}
