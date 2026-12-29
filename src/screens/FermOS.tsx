// fermOS: what a vessel does over time. Its five views share one header.
//
// Fits (the default) sends a bench run's series to the service, which fits a growth rate and a kinetic model: the
// closed-form logistic (`logistic_v0`: logistic growth, Luedeking–Piret production, the substrate balance) or
// kinetics.py's batch family (`batch_v1`), chosen beside the run. Each fit is saved as an artifact with the deposition as
// its source. Forecast draws a band from one fit's covariance, Simulate integrates a model family from its parameters,
// and Vessel is the vessel BioSTEAM sizes for a saved simulation.
//
// A FIT TAKES ONLY MEASUREMENTS: the screen sends a deposition's own series and nothing else, because kinetic
// parameters fitted to a run belong to that run in that vessel. A simulation may take its parameters from records, a
// fit, a saved simulation, a person or a stated convention, each labelled with its source.
//
// BROTH PROPERTIES. A person picks an ethanol titre record, and thermosteam (BioSTEAM's property engine, in the
// Proforma worker) gives the properties of water and ethanol at that titre (the preset `beer-at-titre-of`). A titre
// is a measured value: it enters no fit and no forecast.
import { useEffect, useMemo, useState } from 'react';
import { FlaskConical } from 'lucide-react';
import { useStore } from '@/store';
import { href, navigate, useRoute } from '@/router';
import { Callout, EmptyState, PageHeader } from '@/components/ui';
import { PropertiesPanel } from '@/components/PropertiesPanel';
import { BEER, TITRE_FIELD } from '@/lib/thermo';
import { OwnerTabs } from '@/components/OwnerTabs';
import { TrajectoryBand } from '@/components/figures';
import { FERMOS_TABS } from '@/data/tabs';
import { fmt } from '@/engine/units';
import { shortTitle } from '@/lib/cite';
import { plainNote } from '@/lib/proforma';
import {
  FIT_FAMILIES,
  FIT_FAMILY_WORDS,
  FermosDown,
  FermosRefused,
  LOGISTIC,
  fermosFit,
  fitFigureSeries,
  fitParamWords,
  fitSeriesOf,
  isFitFamily,
  qualifies,
  runWords,
  simulateFromFitPath,
  type FermosFitResponse,
  type FermosSeries,
  type FitParam,
  type UnidentifiedReason,
} from '@/lib/fermos';
import FermOSForecast from './FermOSForecast';
import FermOSSimulate from './FermOSSimulate';
import FermOSVessel from './FermOSVessel';

/**
 * Why a fit reports a parameter unidentified, in the words of the reasons it
 * kept (fermos.unidentified_words says the same in the service). A fit that
 * kept none (a logistic fit, or one saved before fits did) says its interval
 * reaches zero only when it does.
 */
const UNIDENTIFIED_WORDS: Record<UnidentifiedReason, string> = {
  gauge: 'the run has no biomass data, so this value scales with the assumed X0',
  rule: 'the run has no biomass data, which μmax requires',
  budget: 'the optimizer reached its limit before it converged',
  'null-space': "changing this parameter does not change the fitted curve (it lies in the null space of the Jacobian)",
  interval: 'its confidence interval includes zero',
};

function unidentifiedWords(p: FitParam): string {
  if (p.unidentifiedBy?.length)
    return p.unidentifiedBy.map((r) => (r === 'gauge' && p.name === 'x0' ? 'the run has no biomass data, so X0 is an assumed value' : UNIDENTIFIED_WORDS[r])).join('; ');
  return p.low <= 0 ? UNIDENTIFIED_WORDS.interval : 'the fit gave no reason';
}

/** An interval the optimizer's budget or the Jacobian's null space left: shown, and said not to be trusted. */
const untrusted = (p: FitParam) => !!p.unidentifiedBy?.some((r) => r === 'budget' || r === 'null-space');

function ParamTable({ params }: { params: FitParam[] }) {
  return (
    <table className="w-full text-body" data-testid="fit-params">
      <thead>
        <tr className="text-caption text-ink-soft text-left">
          <th className="py-1 pr-2 font-medium">Parameter</th>
          <th className="py-1 pr-2 font-medium">Value</th>
          <th className="py-1 pr-2 font-medium">95 % interval</th>
          <th className="py-1 pr-2 font-medium">Unit</th>
          <th className="py-1 font-medium">Notes</th>
        </tr>
      </thead>
      <tbody>
        {params.map((p) => (
          <tr key={p.name} className="border-t border-line/60">
            <td className="py-1 pr-2">
              {fitParamWords(p.name)[0]} <span className="font-num text-ink-soft">{fitParamWords(p.name)[1]}</span>
            </td>
            <td className="py-1 pr-2 font-num">{fmt(p.value, 4)}</td>
            <td className="py-1 pr-2 font-num">
              {fmt(p.low, 4)} to {fmt(p.high, 4)}
              {untrusted(p) && <span className="block font-sans text-caption text-signal-warn">interval is unreliable</span>}
            </td>
            <td className="py-1 pr-2 font-num text-caption">{p.unit.replace('h-1', 'h⁻¹')}</td>
            <td className="py-1 text-caption" data-testid="fit-param-why" data-key={p.name} data-why={(p.unidentifiedBy ?? []).join(',')}>
              {p.identified === true && 'identified'}
              {p.identified === false && <span className="text-signal-warn">not identified: {unidentifiedWords(p)}</span>}
              {p.identified !== false && p.indistinguishableFromZero === true && <span className="text-ink-soft">not distinguishable from zero with this data</span>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Fits() {
  const depositions = useStore((s) => s.depositions);
  const runbooks = useStore((s) => s.runbooks);
  const keepFit = useStore((s) => s.keepFermosFit);
  const route = useRoute();
  // The runs in Depositions whose readings can be fitted.
  const qualifying = useMemo(
    () => depositions.filter((d) => qualifies(d, runbooks.find((r) => r.id === d.runbookId))),
    [depositions, runbooks],
  );
  const options = qualifying.map((d) => d.id);
  // Only a run with a biomass series is sent: the service saves every fit it is asked for, an empty one too.
  const named = route.query.get('run');
  const chosen = named && options.includes(named) ? named : (options[0] ?? null);
  // The family fitted: the closed-form logistic by default, or the batch
  // family; Simulate's "Fit this model to a bench run" names it.
  const asked = route.query.get('family');
  const family = isFitFamily(asked) ? asked : LOGISTIC;
  const goTo = (run: string | null, fam: string) => {
    const q = new URLSearchParams();
    if (run) q.set('run', run);
    if (fam !== LOGISTIC) q.set('family', fam);
    const qs = q.toString();
    navigate(`/fermos${qs ? `?${qs}` : ''}`, { replace: true });
  };
  const [result, setResult] = useState<FermosFitResponse | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const nameOf = (id: string) => runWords(id, depositions, runbooks);
  const seriesFor = (id: string): FermosSeries[] => {
    const d = depositions.find((x) => x.id === id);
    const rb = runbooks.find((r) => r.id === d?.runbookId);
    return d && rb ? fitSeriesOf(d, rb) : [];
  };

  useEffect(() => {
    if (!chosen) return;
    const ctrl = new AbortController();
    setBusy(true);
    setProblem(null);
    setResult(null);
    fermosFit(chosen, seriesFor(chosen), false, ctrl.signal, family)
      .then((r) => {
        setResult(r);
        keepFit(r);
      })
      .catch((e: unknown) => {
        if (ctrl.signal.aborted) return;
        setProblem(e instanceof FermosDown ? `${e.message} ${e.remedy}` : e instanceof FermosRefused ? e.message : String(e));
      })
      .finally(() => !ctrl.signal.aborted && setBusy(false));
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosen, depositions, family]);

  const logistic = (result?.kinetic?.model ?? LOGISTIC) === LOGISTIC;

  return (
    <div className="space-y-4" data-testid="fermos-fits">
      {options.length > 0 && (
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-caption text-ink-soft">
            <span className="block mb-0.5">Run</span>
            <select
              className="input"
              aria-label="Run"
              value={chosen ?? ''}
              onChange={(e) => goTo(e.target.value, family)}
            >
              {options.map((id) => (
                <option key={id} value={id}>
                  {nameOf(id)}
                </option>
              ))}
            </select>
          </label>
          <label className="text-caption text-ink-soft">
            <span className="block mb-0.5">Model fitted</span>
            <select className="input" aria-label="Model fitted" value={family} onChange={(e) => goTo(chosen, e.target.value)} data-testid="fit-family">
              {FIT_FAMILIES.map((f) => (
                <option key={f} value={f}>
                  {FIT_FAMILY_WORDS[f]}
                </option>
              ))}
            </select>
          </label>
          {busy && <span className="text-caption text-ink-soft">Fitting…</span>}
        </div>
      )}

      {options.length === 0 && (
        <div data-testid="fermos-empty">
          <EmptyState
            icon={<FlaskConical size={28} />}
            title="No bench runs yet"
            body={
              <>
                A fit takes measurements only. Record a bench run in{' '}
                <a href={href('/runbooks/depositions')} className="text-accent hover:underline">
                  Depositions
                </a>
                . Record biomass at four or more sample times. To fit production and uptake, also record product and
                substrate at the same times. In the deposition&rsquo;s Time series panel, enter the time of each
                measurement in hours and mark each series as biomass, product or substrate.
              </>
            }
          />
        </div>
      )}

      {problem && <Callout kind="warn">{problem}</Callout>}

      {result && chosen && !logistic && result.kinetic?.model && (
        <p className="text-caption text-ink-soft" data-testid="fit-family-note">
          No curve is shown for this model because it has no closed-form solution. To see a curve, use{' '}
          {result.kineticArtifactId ? (
            <a className="text-accent hover:underline" href={href(simulateFromFitPath(result.kinetic.model, result.kineticArtifactId))}>
              Simulate from this fit
            </a>
          ) : (
            'Simulate'
          )}
          .
        </p>
      )}
      {result && chosen && (
        <>
          <TrajectoryBand
            title={`${nameOf(chosen)}: measurements${logistic ? ' and fitted curve' : ''}`}
            series={fitFigureSeries(seriesFor(chosen), result.kinetic)}
            readingProvenance="measured"
            // The service sends the logistic model's notes with every fit; the one on Xmax describes that model alone.
            notes={result.notes?.filter((n) => logistic || !n.includes('Xmax')).map(plainNote)}
            csvName={`fit-${chosen}`}
          />
          <section aria-label="Growth rate" className="text-body" data-testid="growth-fit">
            {result.growth?.mu ? (
              <p>
                Growth rate <span className="font-num">{fmt(result.growth.mu.value, 4)} h⁻¹</span> (95 % interval{' '}
                <span className="font-num">
                  {fmt(result.growth.mu.low, 4)} to {fmt(result.growth.mu.high, 4)}
                </span>
                ), doubling every <span className="font-num">{fmt(result.growth.doublingTimeH ?? 0, 3)} h</span>, fitted over{' '}
                <span className="font-num">
                  {fmt(result.growth.window[0])} to {fmt(result.growth.window[1])} h
                </span>{' '}
                (R² <span className="font-num">{fmt(result.growth.r2 ?? 0, 4)}</span>).
              </p>
            ) : (
              <p className="text-ink-soft">No growth rate: {result.growth?.reason}.</p>
            )}
          </section>
          {result.kinetic?.params?.length ? (
            <ParamTable params={result.kinetic.params} />
          ) : (
            <p className="text-body text-ink-soft">No kinetic fit: {result.kinetic?.reason}.</p>
          )}
          <p className="text-caption text-ink-soft">
            {Math.round(result.confirmedShare * 100)} % of the readings were confirmed by a person.{' '}
            {result.kineticArtifactId && (
              <a className="text-accent hover:underline" href={href(`/biorepo/artifacts/${result.kineticArtifactId}`)}>
                Saved
              </a>
            )}
          </p>
        </>
      )}
    </div>
  );
}

function BrothProperties() {
  const records = useStore((s) => s.records);
  const papers = useStore((s) => s.papers);
  const titres = useMemo(
    () =>
      records.flatMap((r) => (r.field === TITRE_FIELD && typeof r.value === 'number' && r.status !== 'rejected' ? [{ ...r, value: r.value }] : [])),
    [records],
  );
  const [picked, setPicked] = useState('');
  const chosen = titres.find((r) => r.id === picked) ?? null;
  /** A titre record as a choice names it: its value and the paper it came from. */
  const titreWords = (r: (typeof titres)[number]) =>
    `${fmt(r.value)} ${r.unit}, ${shortTitle(papers.find((p) => p.id === r.paperId)?.title ?? r.paperId, 60)}`;
  return (
    <section className="space-y-4" aria-label="Broth properties" data-testid="broth-properties">
      <p className="text-body text-ink-soft max-w-3xl">
        Density, heat capacity, viscosity, bubble point and dew point of water and ethanol at a reported titre,
        calculated with thermosteam. Cells, residual sugar and dissolved carbon dioxide are left out.
      </p>
      {titres.length > 0 && (
        <label className="block w-fit text-caption text-ink-soft">
          <span className="block mb-0.5">Titre record</span>
          <select className="input" aria-label="Titre record" value={picked} onChange={(e) => setPicked(e.target.value)}>
            <option value="">select one</option>
            {titres.map((r) => (
              <option key={r.id} value={r.id}>
                {titreWords(r)}
              </option>
            ))}
          </select>
        </label>
      )}
      {titres.length === 0 ? (
        <p className="text-body text-ink-soft" data-testid="broth-properties-empty">
          No ethanol titre records yet. Extract one from a document in{' '}
          <a href={href('/intake')} className="text-accent hover:underline">
            Intake
          </a>
          .
        </p>
      ) : chosen ? (
        <PropertiesPanel
          key={chosen.id}
          title={`Water and ethanol at ${titreWords(chosen)}`}
          question={{ preset: BEER, recordId: chosen.id }}
        />
      ) : (
        <p className="text-body text-ink-soft">Select a titre record above to calculate its properties.</p>
      )}
    </section>
  );
}

export default function FermOS() {
  const view = useRoute().path.split('/')[2];
  return (
    <>
      <PageHeader
        title="fermOS"
        subtitle="Fit kinetic models to bench runs, forecast and simulate fermentations, and size vessels with BioSTEAM."
      />
      <OwnerTabs tabs={FERMOS_TABS} />
      {view === 'forecast' ? (
        <FermOSForecast />
      ) : view === 'simulate' ? (
        <FermOSSimulate />
      ) : view === 'vessel' ? (
        <FermOSVessel />
      ) : view === 'broth' ? (
        <BrothProperties />
      ) : (
        <Fits />
      )}
    </>
  );
}
