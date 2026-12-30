// fermOS → Forecast: pick a fit, set the conditions in the parameter panel, see the run.
//
// A forecast is drawn from one saved fit's covariance by the service, under the fitted run's own
// starting values and length unless a person changes them; a changed value is that person's
// assumption, and the forecast becomes `assumed`. The band leaves out run-to-run variation, and says
// so.
//
// The fits it offers are the session's own (the store's `fermosFits`), then
// each kinetic fit the project keeps that the session does not hold, read
// from the service (lib/fermos.ts `keptFits`, `forecastFits`): after a reload
// every fit the service keeps stays one to forecast from.
//
// THE CONDITIONS ARE THE PANEL'S. A logistic_v0 fit's start values and length are the scope
// `fermos:forecast:<fit id>`, served by the service bound to the fitted run's own, in the run's own
// units; a person's value there is an override under their reviewer name, sent as the forecast's start
// values and length, each a typed input in the unit the scope's specs name (lib/params.ts,
// `inputsOf`); the run waits for the scope to load, so each goes in its unit.
//
// A batch_v1 fit has no forecast: Simulate runs it from its central values, and this view links there.
//
// Send to Proforma: the fit in hand, the forecast just made from it, or a simulation, goes to a
// Proforma scenario, or to a new one made in the New scenario chooser, whose page attaches it to the
// inputs it can feed (titre, yield, productivity); the service computes each value from the artifact
// there.
import { useEffect, useMemo, useState } from 'react';
import { overridesFor, useStore } from '@/store';
import { askName } from '@/lib/askName';
import { href, navigate } from '@/router';
import { EngineRunLink } from '@/components/EngineRunLink';
import { Button, Callout } from '@/components/ui';
import { NewScenarioDialog } from '@/components/NewScenarioDialog';
import { ParameterPanel } from '@/components/ParameterPanel';
import { FIT_TOOL_WORDS, plainNote, sendFitPath } from '@/lib/proforma';
import { paramScope, type ParamScope } from '@/lib/params';
import { EvidenceCard } from '@/components/EvidenceCard';
import { TrajectoryBand } from '@/components/figures';
import { fmt } from '@/engine/units';
import {
  FIT_FAMILY_WORDS,
  FermosDown,
  FermosRefused,
  LOGISTIC,
  fermosForecast,
  fitFigureSeries,
  fitSeriesOf,
  forecastFits,
  forecastScope,
  isFitFamily,
  keptFits,
  runWords,
  simulateFromFitPath,
  type ForecastFit,
  type ForecastResult,
  type KeptFit,
} from '@/lib/fermos';

/** The order the panel shows the conditions in. */
const FORECAST_GROUPS = ['Start values', 'Run length'];

/** A fitted model as a choice names it, after the run it was fitted to. */
const familyWords = (model: string) => (isFitFamily(model) ? FIT_FAMILY_WORDS[model].replace(/^\w/, (c) => c.toLowerCase()) : model);

const problemOf = (e: unknown) =>
  e instanceof FermosDown ? `${e.message} ${e.remedy ?? ''}`.trim() : e instanceof FermosRefused ? e.message : String(e);

/**
 * Send a saved fit, forecast or simulation to Proforma: a BioSTEAM scenario on file, or a new one; the
 * scenario page attaches it to what it can feed.
 */
export function SendToProforma({ artifactId, tool }: { artifactId: string; tool: string }) {
  const scenarios = useStore((s) => s.scenarios);
  const [open, setOpen] = useState(false);
  const [making, setMaking] = useState(false);
  const offered = scenarios.filter((sc) => sc.kind === 'biosteam');
  return (
    <div className="card p-3" data-testid="send-to-proforma">
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => setOpen(!open)} aria-expanded={open}>
          Send to Proforma
        </Button>
        <span className="text-caption text-ink-soft">
          This {FIT_TOOL_WORDS[tool] ?? tool} can supply a scenario&rsquo;s titre, yield and batch time. The scenario
          page shows which inputs can use it.
        </span>
      </div>
      {open && (
        <ul className="mt-2 space-y-1" data-testid="send-to-proforma-list">
          {offered.map((sc) => (
            <li key={sc.id}>
              <button
                className="text-body text-accent hover:underline"
                onClick={() => navigate(sendFitPath(sc.id, artifactId))}
                data-testid="send-to-proforma-scenario"
                data-to={sendFitPath(sc.id, artifactId)}
              >
                {sc.name}
              </button>
            </li>
          ))}
          {offered.length === 0 && <li className="text-caption text-ink-soft">No Proforma scenarios in this project yet.</li>}
          <li>
            <Button onClick={() => setMaking(true)}>New scenario…</Button>
          </li>
        </ul>
      )}
      <NewScenarioDialog open={making} onClose={() => setMaking(false)} attachFit={artifactId} />
    </div>
  );
}

export default function FermOSForecast() {
  const sessionFits = useStore((s) => s.fermosFits);
  const depositions = useStore((s) => s.depositions);
  const runbooks = useStore((s) => s.runbooks);
  // The project's saved fits, read from the service; null while the read is in hand.
  const [kept, setKept] = useState<KeptFit[] | null>(null);
  const [keptProblem, setKeptProblem] = useState<string | null>(null);
  useEffect(() => {
    const ctrl = new AbortController();
    keptFits(ctrl.signal)
      .then(setKept)
      .catch((e: unknown) => {
        if (ctrl.signal.aborted) return;
        setKept([]);
        setKeptProblem(problemOf(e));
      });
    return () => ctrl.abort();
  }, []);
  const usable = useMemo(() => forecastFits(sessionFits, kept ?? []), [sessionFits, kept]);
  const [picked, setPicked] = useState<string>('');
  // The fit a person picked. Until they pick one, the first a forecast can use, which is a logistic fit.
  const first = usable.find(([, f]) => (f.kinetic?.model ?? LOGISTIC) === LOGISTIC) ?? usable[0];
  const chosen = usable.some(([key]) => key === picked) ? picked : (first?.[0] ?? '');
  const [result, setResult] = useState<ForecastResult | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [scopeData, setScopeData] = useState<ParamScope | null>(null);
  const [scopeProblem, setScopeProblem] = useState<string | null>(null);
  const fit = usable.find(([key]) => key === chosen)?.[1];
  const model = fit?.kinetic?.model ?? LOGISTIC;
  const fitId = fit?.kineticArtifactId ?? null;
  const scope = fitId && model === LOGISTIC ? forecastScope(fitId) : '';
  const overrides = useStore(overridesFor(scope));
  // The conditions the forecast shown was run with.
  const overridesKey = JSON.stringify(overrides);
  const [ranWith, setRanWith] = useState('');
  // The run sends each override in the unit its scope's spec names, so it waits for the scope to load.
  const conditionsWait = !!scope && !scopeData;
  const nameOf = (f: ForecastFit) => runWords(f.depositionId, depositions, runbooks);

  const seriesFor = (id: string) => {
    const d = depositions.find((x) => x.id === id);
    const rb = runbooks.find((r) => r.id === d?.runbookId);
    return d && rb ? fitSeriesOf(d, rb) : [];
  };

  // The conditions' scope.
  useEffect(() => {
    setScopeData(null);
    setScopeProblem(null);
    setResult(null);
    if (!scope) return;
    const ctrl = new AbortController();
    paramScope(scope, {}, ctrl.signal)
      .then(setScopeData)
      .catch((e: unknown) => !ctrl.signal.aborted && setScopeProblem(problemOf(e)));
    return () => ctrl.abort();
  }, [scope]);

  const run = async () => {
    if (!fit) return;
    const by = await askName();
    if (!by) return;
    setBusy(true);
    setProblem(null);
    fermosForecast({ fitArtifactId: fitId, fit: null, overrides, specs: scopeData?.specs ?? [], by, sample: false })
      .then((r) => {
        setResult(r);
        setRanWith(overridesKey);
      })
      .catch((e: unknown) => {
        setResult(null);
        setProblem(problemOf(e));
      })
      .finally(() => setBusy(false));
  };

  if (usable.length === 0) {
    if (kept === null) {
      return (
        <p className="text-caption text-ink-soft" data-testid="forecast-reading">
          Loading saved fits…
        </p>
      );
    }
    if (keptProblem) {
      return (
        <Callout kind="warn" title="This project’s fits could not be loaded">
          {keptProblem}
        </Callout>
      );
    }
    return (
      <Callout kind="info" title="No fits yet">
        Record a run in{' '}
        <a href={href('/runbooks/depositions')} className="text-accent hover:underline">
          Depositions
        </a>
        , then fit it in Fits.
      </Callout>
    );
  }

  return (
    <div className="space-y-4" data-testid="fermos-forecast">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-caption text-ink-soft">
          <span className="block mb-0.5">Fit</span>
          <select
            className="input"
            aria-label="Fit"
            value={chosen}
            onChange={(e) => {
              setPicked(e.target.value);
              setResult(null);
            }}
          >
            {usable.map(([key, f]) => (
              <option key={key} value={key}>
                {nameOf(f)}, {familyWords(f.kinetic?.model ?? LOGISTIC)}
              </option>
            ))}
          </select>
        </label>
        {model === LOGISTIC && (
          <Button variant="primary" onClick={run} disabled={busy || !fit || conditionsWait} data-testid="forecast-run">
            {busy ? 'Forecasting…' : 'Forecast'}
          </Button>
        )}
        {conditionsWait && (
          <span className="text-caption text-ink-soft" data-testid="forecast-conditions-wait">
            {scopeProblem ? 'Its conditions could not be loaded: see below.' : 'Loading its conditions.'}
          </span>
        )}
      </div>
      {keptProblem && (
        <p className="text-caption text-signal-warn" data-testid="forecast-kept-problem">
          Only fits from this session are listed. Saved fits could not be loaded: {keptProblem}
        </p>
      )}
      {model !== LOGISTIC && (
        <p className="text-body" data-testid="forecast-batch-fit">
          A forecast needs a logistic growth fit.{' '}
          {fitId && (
            <a className="text-accent hover:underline" href={href(simulateFromFitPath(model, fitId))}>
              Simulate from this fit
            </a>
          )}
        </p>
      )}
      {scope && (
        <section aria-label="Conditions" className="card p-3" data-testid="forecast-panel">
          {scopeProblem && <Callout kind="warn">{scopeProblem}</Callout>}
          <ParameterPanel
            scope={scope}
            data={scopeData}
            groups={FORECAST_GROUPS}
          />
        </section>
      )}
      {!fitId && <p className="text-caption text-ink-soft">This fit is not saved, so its conditions cannot be changed here.</p>}
      {problem && <Callout kind="warn">{problem}</Callout>}
      {result && fit && (
        <>
          {overridesKey !== ranWith && (
            <p className="text-caption text-signal-warn" data-testid="forecast-stale">
              A condition has changed since this forecast. Press Forecast to update these results.
            </p>
          )}
          <TrajectoryBand
            title={`Forecast for a run like ${nameOf(fit)}`}
            series={fitFigureSeries(seriesFor(fit.depositionId), fit.kinetic)}
            forecast={{ times: result.times, bands: result.bands, provenance: result.evidence?.provenance }}
            readingProvenance="measured"
            notes={result.notes?.map(plainNote)}
            basis={result.evidence ? [result.evidence.basis] : undefined}
            csvName={`forecast-${fit.depositionId}`}
          />
          <ul className="text-body space-y-0.5" data-testid="forecast-finals">
            {result.finals.map((f) => (
              <li key={f.role}>
                Final {f.role}: <span className="font-num">{fmt(f.median, 4)}</span> {f.unit} (5th to 95th percentile{' '}
                <span className="font-num">
                  {fmt(f.low, 4)} to {fmt(f.high, 4)}
                </span>
                )
              </li>
            ))}
            {result.yieldInterval && (
              <li>
                Yield: <span className="font-num">{fmt(result.yieldInterval.median, 4)}</span> {result.yieldInterval.unit} (
                <span className="font-num">
                  {fmt(result.yieldInterval.low, 4)} to {fmt(result.yieldInterval.high, 4)}
                </span>
                )
              </li>
            )}
            {result.substrateRunsOutH !== null && (
              <li className="text-signal-warn">The sugar runs out at about {fmt(result.substrateRunsOutH, 3)} h, and the forecast ends there.</li>
            )}
          </ul>
          {result.artifactId && (
            <p className="text-caption text-ink-soft" data-testid="forecast-kept">
              <a className="text-accent hover:underline" href={href(`/biorepo/artifacts/${result.artifactId}`)}>
                Saved
              </a>
              ; <EngineRunLink artifactId={result.artifactId} engine="kinetics" />.
            </p>
          )}
          {result.evidence && <EvidenceCard evidence={result.evidence} />}
        </>
      )}
      {result?.artifactId ? (
        <SendToProforma artifactId={result.artifactId} tool="growth_forecast" />
      ) : (
        fitId && model === LOGISTIC && <SendToProforma artifactId={fitId} tool="kinetic_fit" />
      )}
    </div>
  );
}
