// fermOS — the reactor.
//
//     fermOS answers: what DOES a real vessel achieve over time?
//
// WHAT IT HOLDS NOW. Fits of deposited runs, forecasts from those fits,
// simulations of a model family, and the vessel a simulation needs. A
// deposition whose readings carry sample times becomes time series; the service
// fits a growth rate and a kinetic model to them — the closed-form logistic
// (`logistic_v0`: logistic growth, Luedeking–Piret production, the substrate
// balance), or kinetics.py's batch family (`batch_v1`), chosen on the Fits tab
// — and keeps each fit as an artifact with the deposition as its source; a
// forecast is a band drawn from one fit's covariance. Simulate
// (FermOSSimulate.tsx) integrates a model family (batch, fed-batch, chemostat;
// light as a socket that refuses) from its parameters. Vessel
// (FermOSVessel.tsx) is the vessel BioSTEAM sizes for a saved simulation, with
// the oxygen balance, so transport and scale are live. Fits is the default
// view; Simulate, Vessel and Forecast sit alongside it, in the order a run is
// made. Control is not built, and the shelf below says so.
//
// THE RULE, AS OF-BLD-020 D1 AMENDS IT. A FIT takes only measurements: the
// screen sends a deposition's own series and nothing else, because kinetic
// parameters fitted to a run belong to that run in that vessel, and a fit has
// no number from a paper. The service cannot see the browser's depositions, so
// it takes the readings as sent, and each fit's basis says so. A SIMULATION may
// take its parameters from records through the aggregate gate, from a fit or
// forecast, from a saved simulation, from a named person's assumption, or from
// a stated convention, each labelled with its source in the parameter panel and
// in the artifact's basis; its provenance is basis_provenance over all of them,
// so a simulation from unverified records shows as unverified and one with any
// typed value as assumed. A simulation never pretends to be a measurement: its
// curves are computed lines, and its card says what it was built from. With no
// deposition to fit, the Fits tab names the readings to deposit and where (the
// invented sample run left the screen).
//
// PROPERTIES OF A BROTH. Below the fits, a person picks an ethanol titre
// record, and thermosteam (BioSTEAM's property engine, in the Proforma worker)
// gives the density, heat capacity and boiling point of water and ethanol at
// that titre (the preset `beer-at-titre-of`). A titre is a measured value, not
// a kinetic parameter: it enters no fit and no forecast, and the card names the
// record it read, the library's version and the artifact the answer is saved
// as. With no titre record on file the card says what would fill it.
//
// RESERVED SEGMENTS. `simulate`, `vessel` and `forecast` are views under
// /fermos (nav.ts); Simulate's "Design the vessel" links
// to `/fermos/vessel?simulation=`, which FermOSVessel reads as its source.
//
// This screen may be extended. Keep this header's reasoning with it.
import { useEffect, useMemo, useState } from 'react';
import { FlaskConical } from 'lucide-react';
import { useStore } from '@/store';
import { href, navigate, useRoute } from '@/router';
import { Callout, EmptyState, PageHeader, SectionTitle } from '@/components/ui';
import { PropertiesPanel } from '@/components/PropertiesPanel';
import { BEER, TITRE_FIELD } from '@/lib/thermo';
import { ComponentTag } from '@/components/ComponentTag';
import { SubsystemShelf } from '@/components/ReferenceView';
import { OwnerTabs } from '@/components/OwnerTabs';
import { TrajectoryBand } from '@/components/figures';
import { FERMOS_TABS } from '@/data/tabs';
import { stubsFor } from '@/data/subsystems';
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
  fitSeriesOf,
  isFitFamily,
  qualifies,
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
            <td className="py-1 pr-2 font-num">{p.name}</td>
            <td className="py-1 pr-2 font-num">{fmt(p.value, 4)}</td>
            <td className="py-1 pr-2 font-num">
              {fmt(p.low, 4)} to {fmt(p.high, 4)}
              {untrusted(p) && <span className="block font-sans text-caption text-signal-warn">interval is unreliable</span>}
            </td>
            <td className="py-1 pr-2 font-num text-caption">{p.unit}</td>
            <td className="py-1 text-caption" data-testid="fit-param-why" data-key={p.name} data-why={(p.unidentifiedBy ?? []).join(',')}>
              {p.identified === true && 'identified'}
              {p.identified === false && <span className="text-signal-warn">not identified: {unidentifiedWords(p)}</span>}
              {p.indistinguishableFromZero === true && <span className="text-ink-soft">not distinguishable from zero with this data</span>}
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
  // The runs Runbooks → Depositions shows whose readings can be fitted.
  const qualifying = useMemo(
    () => depositions.filter((d) => qualifies(d, runbooks.find((r) => r.id === d.runbookId))),
    [depositions, runbooks],
  );
  const options = qualifying.map((d) => d.id);
  const chosen = route.query.get('run') ?? options[0] ?? null;
  // The family fitted: the closed-form logistic by default, or the batch
  // family; Simulate's "Fit this family" names it.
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

  return (
    <div className="space-y-4" data-testid="fermos-fits">
      <div className="flex flex-wrap items-end gap-3">
        {options.length > 0 && (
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
                  {id}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="text-caption text-ink-soft">
          <span className="block mb-0.5">Model fitted</span>
          <select className="input" aria-label="Model fitted" value={family} onChange={(e) => goTo(chosen, e.target.value)} data-testid="fit-family">
            {FIT_FAMILIES.map((f) => (
              <option key={f} value={f}>
                {f}: {FIT_FAMILY_WORDS[f]}
              </option>
            ))}
          </select>
        </label>
        {busy && <span className="text-caption text-ink-soft">Fitting…</span>}
      </div>

      {options.length === 0 && (
        <div data-testid="fermos-empty">
          <EmptyState
            icon={<FlaskConical size={28} />}
            title="No bench runs yet"
            body={
              <>
                To fit a model, record a bench run in{' '}
                <a href={href('/runbooks/depositions')} className="text-accent hover:underline">
                  Runbooks → Depositions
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

      {result && chosen && result.kinetic?.model && result.kinetic.model !== LOGISTIC && (
        <p className="text-caption text-ink-soft" data-testid="fit-family-note">
          No curve is shown for a {result.kinetic.model} fit because it has no closed-form solution. Its parameters are below. To see a curve, use{' '}
          {result.kineticArtifactId ? (
            <a className="text-accent hover:underline" href={href(simulateFromFitPath(result.kinetic.model, result.kineticArtifactId))}>
              Simulate from this fit
            </a>
          ) : (
            'fermOS → Simulate'
          )}
          .
          {(result.kinetic.notes ?? []).length > 0 && ` ${(result.kinetic.notes ?? []).map(plainNote).join(' ')}`}
        </p>
      )}
      {result && chosen && (
        <>
          <TrajectoryBand
            title={`${chosen}: measurements and fitted curve`}
            series={fitFigureSeries(seriesFor(chosen), result.kinetic)}
            readingProvenance="measured"
            notes={result.notes?.map(plainNote)}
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
              <>
                Saved as{' '}
                <a className="font-num hover:text-accent" href={href(`/biorepo/artifacts/${result.kineticArtifactId}`)}>
                  {result.kineticArtifactId}
                </a>
                , computed from the deposition.
              </>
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
  return (
    <section className="mt-6" aria-labelledby="broth-properties-title" data-testid="broth-properties">
      <SectionTitle
        right={
          titres.length > 0 && (
            <label className="text-caption text-ink-soft flex items-center gap-1.5">
              Titre record
              <select className="input" aria-label="Titre record" value={picked} onChange={(e) => setPicked(e.target.value)}>
                <option value="">select one</option>
                {titres.map((r) => (
                  <option key={r.id} value={r.id} title={r.id}>
                    {fmt(r.value)} {r.unit} · {shortTitle(papers.find((p) => p.id === r.paperId)?.title ?? r.paperId, 40)}
                  </option>
                ))}
              </select>
            </label>
          )
        }
      >
        <span id="broth-properties-title">Broth properties</span>
      </SectionTitle>
      <p className="text-caption text-ink-soft mb-2">
        thermosteam, BioSTEAM&rsquo;s property engine, calculates density, heat capacity, viscosity, and bubble and
        dew points for a mixture of water and ethanol at a reported titre. The calculation excludes cells, residual
        sugar and dissolved carbon dioxide.
      </p>
      {titres.length === 0 ? (
        <p className="text-body text-ink-soft" data-testid="broth-properties-empty">
          No ethanol titre records yet. Extract one from a paper in{' '}
          <a href={href('/intake')} className="text-accent hover:underline">
            Intake
          </a>
          .
        </p>
      ) : chosen ? (
        <PropertiesPanel
          key={chosen.id}
          title={
            <>
              Water and ethanol at the titre of <span className="font-num">{chosen.id}</span>
            </>
          }
          question={{ preset: BEER, recordId: chosen.id }}
        />
      ) : (
        <p className="text-body text-ink-soft">Select a titre record above to calculate its properties.</p>
      )}
    </section>
  );
}

export default function FermOS() {
  const route = useRoute();
  const onForecast = route.path.startsWith('/fermos/forecast');
  const onSimulate = route.path.startsWith('/fermos/simulate');
  // 'vessel' is its own second segment: the vessel BioSTEAM designs for a saved
  // simulation.
  const onVessel = route.path.startsWith('/fermos/vessel');
  const stubs = stubsFor('fermOS');

  return (
    <>
      <PageHeader
        eyebrow="Reactor, kinetics, scale"
        title="fermOS"
        subtitle="Fit kinetic models to bench runs, forecast and simulate fermentations, and size vessels with BioSTEAM."
      />
      <OwnerTabs tabs={FERMOS_TABS} />

      {onForecast ? <FermOSForecast /> : onSimulate ? <FermOSSimulate /> : onVessel ? <FermOSVessel /> : <Fits />}

      <BrothProperties />

      <div className="mt-6 space-y-4">
        <Callout kind="warn" title="Fits and simulations">
          <p className="text-ink">
            The parameters of a <em>fit</em> come from measurements in a{' '}
            <a href={href('/runbooks/depositions')} className="text-accent hover:underline">
              deposition
            </a>
            . A <em>simulation</em> can use values from papers, fits, saved results, assumptions or
            conventions. Each parameter shows its source, and the simulation&rsquo;s provenance is that of its least
            certain source.
          </p>
        </Callout>

        <Callout kind="info" title="How fermOS connects to geneOS and pureOS">
          <p className="text-ink">

            <a href={href('/geneos')} className="text-accent hover:underline">
              geneOS
            </a>{' '}
            calculates the maximum theoretical yield from a genome-scale model. fermOS calculates concentrations over
            time in a vessel.
          </p>
          <p className="text-ink mt-2">
            The input to{' '}
            <a href={href('/pureos')} className="text-accent hover:underline">
              pureOS
            </a>{' '}
            depends on whether the product is{' '}
            <strong>secreted or intracellular</strong>. A secreted product goes to centrifugation and filtration. An
            intracellular product first needs cell lysis.
          </p>
        </Callout>
      </div>

      <SubsystemShelf owner="fermOS" />

      <div className="mt-5">
        <ComponentTag
          component="fermOS"
          action={`kinetics, operating modes, transport and scale available; ${stubs.length} subsystem${stubs.length === 1 ? '' : 's'} not built`}
        />
      </div>
    </>
  );
}
