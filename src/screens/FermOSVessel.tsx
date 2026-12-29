// fermOS → Vessel.
//
//     What vessel does this batch need, and does it get the oxygen it takes?
//
// A person picks a saved simulation (fermOS → Simulate keeps one) or, for an anaerobic
// vessel, a saved kinetic fit. The service designs the vessel with BioSTEAM's own classes
// in its Proforma worker: an AeratedBioreactor, a stirred tank or a bubble column, for a
// simulation that takes up oxygen (Yx/o set), else the NREL batch fermenter. Every design
// parameter is the parameter panel's, over the scope `fermos:vessel:<artifact id>`, in
// groups Scale, Vessel, Schedule, Aeration, Agitation, Heat: each with its source
// (BioSTEAM's own default read from its code, the simulation's harvest hour and oxygen
// uptake, a stated convention, or a named person's assumption), and the vessel type is the
// panel's choice parameter (`design`). A plant scale or one vessel's batch volume is a
// person's only, and the page says above **Design** which one is needed.
//
// THE SCREEN COMPUTES NOTHING. Every number on it came from the service's answer or a
// person's override: the design table is BioSTEAM's objects read by the worker, each row
// with where BioSTEAM put it; the oxygen balance is the simulated uptake against what the
// vessel transfers, with the hours it falls short as the service found them; the heat line
// sets BioSTEAM's duty alongside the convention's estimate from the oxygen consumed,
// labelled; the cost line names BioSTEAM's plant cost index. No numeric control is written
// here (E.1‴): the panel is the only way to type a number.
//
// **Estimate price in Proforma** opens New scenario on `custom_train_v1`, a vessel and a train
// priced, with this design chosen as its fermenter; the dialog lists the train runs pureOS
// keeps and, when it has none, says how one is made. Nothing is made
// until a person chooses a train run and makes the scenario.
//
// The chooser opens on a choice that is no source when none is chosen, so a saved fit can
// be chosen when no simulation is saved; the line above Design names only the scales the
// panel offers (an anaerobic vessel takes a plant scale only); a design in flight is
// dropped, and a shown one cleared, when the source or the vessel type changes; and the
// heat line says how BioSTEAM found its duty (the heats of formation, or a person's heat
// per oxygen times the oxygen the vessel consumed) and what the cross-check depends on, in
// the service's words.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Gauge } from 'lucide-react';
import type { FermosFitInfo } from '@/lib/proforma';
import { overridesFor, useStore } from '@/store';
import { askName } from '@/lib/askName';
import { href, navigate, useRoute } from '@/router';
import { EngineRunLink } from '@/components/EngineRunLink';
import { Button, Callout, EmptyState, SectionTitle } from '@/components/ui';
import { NewScenarioDialog } from '@/components/NewScenarioDialog';
import { ParameterPanel } from '@/components/ParameterPanel';
import { ProvenanceBadge } from '@/components/Provenance';
import { OxygenBalance } from '@/components/figures';
import { BasisSourceWords } from '@/components/figures/FigureFrame';
import { fmt } from '@/engine/units';
import { exportCSV } from '@/lib/csv';
import { paramScope, type ParamScope } from '@/lib/params';
import { placeNotes } from '@/lib/pureos';
import { COMPOSITE_FLOWSHEET, fermosFits, proformaStatus, stamp, vesselKind } from '@/lib/proforma';
import {
  FermosDown,
  FermosRefused,
  VESSEL_FIT_FLOWSHEET,
  designVessel,
  fermosSimulations,
  fitWords,
  scaleOf,
  sentence,
  takesVessel,
  simulationWords,
  vesselRequest,
  vesselScope,
  vesselTypeOf,
  type SimulationSummary,
  type VesselDesign,
} from '@/lib/fermos';

/** The panel's groups, in Appendix 2 §C's order. */
const VESSEL_GROUPS = ['Scale', 'Vessel', 'Schedule', 'Aeration', 'Agitation', 'Heat'];

/** What Estimate price in Proforma does, said alongside it. */
const PRICE_WORDS =
  'To estimate a price, combine this vessel with a pureOS train run in New scenario. If there is no train run, press New train in pureOS to make one.';

const problemOf = (e: unknown) =>
  e instanceof FermosDown ? `${e.message} ${e.remedy ?? ''}`.trim() : e instanceof FermosRefused ? sentence(e.message) : String(e);

/** One value in the row's own words: a number formatted, a word as it is. */
const shown = (v: number | string | boolean | null | undefined) =>
  v == null ? '—' : typeof v === 'number' ? fmt(v, 4) : typeof v === 'boolean' ? (v ? 'yes' : 'no') : v;

function Chooser({
  simulations,
  fits,
  chosen,
}: {
  simulations: SimulationSummary[];
  fits: FermosFitInfo[];
  chosen: { kind: 'simulation' | 'fit'; id: string } | null;
}) {
  const depositions = useStore((s) => s.depositions);
  const runbooks = useStore((s) => s.runbooks);
  const value = chosen ? `${chosen.kind}:${chosen.id}` : '';
  const known = simulations.some((s) => `simulation:${s.artifactId}` === value) || fits.some((f) => `fit:${f.artifactId}` === value);
  return (
    <label className="text-caption text-ink-soft">
      <span className="block mb-0.5">Design the vessel for</span>
      <select
        className="input"
        aria-label="Design the vessel for"
        data-testid="vessel-source"
        value={value}
        onChange={(e) => {
          const [kind, id] = e.target.value.split(':');
          navigate(`/fermos/vessel?${kind}=${encodeURIComponent(id)}`, { replace: true });
        }}
      >
        {/* Nothing chosen: a first choice that is no source, so choosing the first listed one is a change. */}
        {!chosen && (
          <option value="" disabled data-testid="vessel-source-none">
            Select a saved simulation or fit
          </option>
        )}
        {!known && chosen && <option value={value}>{`Saved ${chosen.kind}, not in this project’s list`}</option>}
        {simulations.length > 0 && (
          <optgroup label="Saved simulations">
            {simulations.map((s) => (
              <option key={s.artifactId} value={`simulation:${s.artifactId}`}>
                {simulationWords(s)}
              </option>
            ))}
          </optgroup>
        )}
        {fits.length > 0 && (
          <optgroup label="Saved fits (an anaerobic vessel)">
            {fits.map((f) => (
              <option key={f.artifactId} value={`fit:${f.artifactId}`}>
                {fitWords(f, depositions, runbooks)}
              </option>
            ))}
          </optgroup>
        )}
      </select>
    </label>
  );
}

/** Column names in the CSV file. They stay fixed when the screen's headings change. On the screen a row's tooltip says where BioSTEAM has its value. */
const CSV_COLUMNS = ['What', 'Value', 'Unit', 'Where BioSTEAM put it'];

function DesignTable({ design }: { design: VesselDesign }) {
  return (
    <section aria-label="The design" className="space-y-1">
      <SectionTitle
        right={
          <Button onClick={() => exportCSV(`vessel-${design.artifactId}.csv`, CSV_COLUMNS, design.design.map((r) => [r.label, r.value, r.unit, r.readFrom]))}>
            CSV
          </Button>
        }
      >
        Vessel design from BioSTEAM
      </SectionTitle>
      <div className="overflow-x-auto">
        <table className="w-full text-body" data-testid="vessel-design-table">
          <thead>
            <tr className="text-caption text-ink-soft text-left">
              {['Quantity', 'Value', 'Unit'].map((h) => (
                <th key={h} className="py-1 pr-2 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {design.design.map((r, i) => (
              <tr key={`${r.label}-${i}`} className="border-t border-line/60" data-testid="vessel-design-row" data-label={r.label} title={r.readFrom}>
                <td className="py-1 pr-2">{r.label}</td>
                <td className="py-1 pr-2 font-num">{shown(r.value)}</td>
                <td className="py-1 pr-2 font-num text-caption">{r.unit}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Result({ design }: { design: VesselDesign }) {
  const [pricing, setPricing] = useState(false);
  const ox = design.oxygen;
  return (
    <div className="space-y-4 mt-4" data-testid="vessel-result" data-artifact={design.artifactId} data-unit-class={design.unitClass}>
      <p className="text-body flex flex-wrap items-center gap-2">
        <span className="font-medium">{vesselKind(design)}</span>
        <ProvenanceBadge p={design.provenance} compact />
        <span className="text-caption text-ink-soft">
          <a className="hover:text-accent underline underline-offset-2" href={href(`/biorepo/artifacts/${design.artifactId}`)}>
            Saved
          </a>{' '}
          {stamp(design.createdAt)}; <EngineRunLink artifactId={design.artifactId} engine="kinetics" />
        </span>
      </p>

      <DesignTable design={design} />

      {ox ? (
        <OxygenBalance
          title="Oxygen transfer and uptake"
          t={ox.t}
          our={ox.our}
          otr={ox.otr}
          unit={ox.unit}
          short={ox.short}
          method={ox.method}
          aerated={ox.aerated}
          provenance={design.provenance}
          basis={design.evidence.basis}
          csvName={`oxygen-${design.artifactId}`}
          notes={[
            ox.kLa != null
              ? `kLa achieved ${fmt(ox.kLa, 4)} ${ox.kLaUnit} by ${ox.method ?? 'BioSTEAM’s correlation'}; the peak uptake would need ${ox.kLaNeededAtPeak != null ? fmt(ox.kLaNeededAtPeak, 4) : '—'} ${ox.kLaUnit}. The air was sized for the simulation’s ${ox.oxygenBasis ?? 'uptake'}.`
              : 'BioSTEAM did not size aeration for this uptake, so oxygen demand is not met at any time when uptake is above zero.',
          ]}
        />
      ) : (
        <Callout kind="info" title="Anaerobic vessel: no compressor or oxygen balance">
          <p className="text-ink" data-testid="vessel-anaerobic">
            {sentence(design.oxygenNote)}
          </p>
        </Callout>
      )}

      <section aria-label="Heat" className="text-body" data-testid="vessel-heat" data-method={design.heat.method ?? ''}>
        <SectionTitle>Heat</SectionTitle>
        <p>
          BioSTEAM&rsquo;s duty: <span className="font-num">{fmt(design.heat.bst, 4)} {design.heat.unit}</span>
          {design.heat.dutyNote ? `, ${design.heat.dutyNote}.` : '.'}
          {design.heat.convention != null ? (
            <>
              {' '}
              Estimate from the oxygen{' '}
              {design.heat.oxygenKmolPerH != null ? 'the simulation took up' : 'consumed'}:{' '}
              <span className="font-num">
                {fmt(design.heat.convention, 4)} {design.heat.unit}
              </span>{' '}
              (for comparison only).
            </>
          ) : null}
        </p>
        <p className="text-caption text-ink-soft mt-0.5">{sentence(design.heat.conventionNote)}</p>
      </section>

      <section aria-label="Cost" className="text-body" data-testid="vessel-cost">
        <SectionTitle>Cost</SectionTitle>
        <p>
          Purchase <span className="font-num">{fmt(design.cost.purchase, 4)} USD</span>, installed{' '}
          <span className="font-num">{fmt(design.cost.installed, 4)} USD</span>, at BioSTEAM&rsquo;s plant cost index{' '}
          <span className="font-num">{fmt(design.cost.costIndex, 4)}</span>
          {design.cost.costIndexYear != null ? <> (its default, of {design.cost.costIndexYear})</> : null}; utilities{' '}
          <span className="font-num">{fmt(design.cost.utility, 4)} USD/hr</span>.
        </p>
        <p className="text-caption text-ink-soft mt-0.5">{design.cost.note}</p>
      </section>

      {design.flags.length > 0 && (
        <ul className="text-caption text-signal-warn space-y-0.5" data-testid="vessel-flags">
          {design.flags.map((f) => (
            <li key={f}>{sentence(f)}</li>
          ))}
        </ul>
      )}

      <details data-testid="vessel-basis">
        <summary className="cursor-pointer text-caption text-ink-soft hover:text-accent inline-flex items-center">
          Design inputs and sources
        </summary>
        <ul className="mt-1 space-y-0.5 text-caption">
          {design.evidence.basis.inputs.map((i, n) => (
            <li key={`${i.name}-${n}`} className="text-ink-soft">
              {i.name}: <span className="font-num text-ink">{String(i.value)}</span> {i.unit}, <BasisSourceWords source={i.source} />
            </li>
          ))}
        </ul>
      </details>

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => setPricing(true)} data-testid="vessel-price">
          Estimate price in Proforma
        </Button>
        <p className="text-caption text-ink-soft max-w-3xl" data-testid="vessel-price-words">
          {PRICE_WORDS}
        </p>
      </div>
      <NewScenarioDialog
        key={design.artifactId}
        open={pricing}
        onClose={() => setPricing(false)}
        initialFlowsheet={COMPOSITE_FLOWSHEET}
        initialVessel={design.artifactId}
      />
    </div>
  );
}

export default function FermOSVessel() {
  const route = useRoute();
  const [simulations, setSimulations] = useState<SimulationSummary[] | null>(null);
  const [fits, setFits] = useState<FermosFitInfo[]>([]);
  const [listProblem, setListProblem] = useState<string | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    setListProblem(null);
    fermosSimulations(ctrl.signal)
      .then((all) => setSimulations(all.filter(takesVessel)))
      .catch((e: unknown) => {
        if (ctrl.signal.aborted) return;
        setSimulations([]);
        setListProblem(problemOf(e));
      });
    // The fits list also carries saved simulations (a simulation feeds Proforma as a fit
    // does); a simulation is chosen above as itself, so the fits offered here are the
    // kinetic fits and forecasts. One the service refuses to read through the flowsheet
    // gives no titre to size a vessel for.
    fermosFits(VESSEL_FIT_FLOWSHEET, ctrl.signal)
      .then((all) => setFits(all.filter((f) => f.tool !== 'fermos.simulation' && !f.refused)))
      .catch(() => !ctrl.signal.aborted && setFits([]));
    return () => ctrl.abort();
  }, []);

  const askedSim = route.query.get('simulation');
  const askedFit = route.query.get('fit');
  const chosen = useMemo<{ kind: 'simulation' | 'fit'; id: string } | null>(() => {
    if (askedSim) return { kind: 'simulation', id: askedSim };
    if (askedFit) return { kind: 'fit', id: askedFit };
    const first = simulations?.[0];
    return first ? { kind: 'simulation', id: first.artifactId } : null;
  }, [askedSim, askedFit, simulations]);

  const scope = chosen ? vesselScope(chosen.id) : '';
  const overrides = useStore(overridesFor(scope));
  const vesselType = vesselTypeOf(overrides);
  const ask = useMemo(() => ({ vesselType }), [vesselType]);
  const [panel, setPanel] = useState<ParamScope | null>(null);
  const [panelProblem, setPanelProblem] = useState<string | null>(null);
  // A design, or a refusal, belongs to the source and the vessel type it was asked for.
  const asked = `${scope}|${vesselType ?? ''}`;
  // `ranWith` is the overrides it was designed with.
  const overridesKey = JSON.stringify(overrides);
  const [design, setDesign] = useState<{ asked: string; ranWith: string; design: VesselDesign } | null>(null);
  const [refused, setRefused] = useState<{ asked: string; words: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef<AbortController | null>(null);

  // The first read of a vessel's parameters on a service just started starts BioSTEAM's
  // simulator (lib/params.ts), about half a minute; while it is in hand the page says so,
  // as Proforma's status line does, and holds Design and the Scale line until the panel
  // answers.
  const [simulator, setSimulator] = useState<string | null>(null);
  useEffect(() => {
    setPanel(null);
    setPanelProblem(null);
    setSimulator(null);
    if (!scope) return;
    const ctrl = new AbortController();
    paramScope(scope, ask, ctrl.signal)
      .then((d) => setPanel({ ...d, notes: placeNotes(d.notes) }))
      .catch((e: unknown) => !ctrl.signal.aborted && setPanelProblem(problemOf(e)));
    proformaStatus(ctrl.signal)
      .then((st) => !ctrl.signal.aborted && setSimulator(st.status))
      .catch(() => undefined);
    return () => ctrl.abort();
  }, [scope, ask]);

  // A design belongs to the source and the vessel type it was made for: a change of either
  // drops the one in flight and clears the one shown.
  useEffect(() => {
    inFlight.current?.abort();
    inFlight.current = null;
    setBusy(false);
    setDesign(null);
    setRefused(null);
  }, [asked]);
  useEffect(() => () => inFlight.current?.abort(), []);

  const scale = scaleOf(overrides);
  // The scales the panel offers: an anaerobic vessel takes a plant scale only.
  const offersBatch = panel ? panel.specs.some((sp) => sp.key === 'batch_volume') : null;
  const run = async () => {
    if (!chosen) return;
    const by = await askName();
    if (!by) return;
    inFlight.current?.abort();
    const ctrl = new AbortController();
    inFlight.current = ctrl;
    const mine = asked;
    setBusy(true);
    setRefused(null);
    // The panel's specs name the unit each override is sent in (lib/params.ts, `inputsOf`).
    const source = chosen.kind === 'simulation' ? { simulation: chosen.id } : { fit: chosen.id };
    designVessel(vesselRequest(source, overrides, panel?.specs ?? [], by), ctrl.signal)
      .then((d) => {
        if (ctrl.signal.aborted) return;
        setDesign({ asked: mine, ranWith: overridesKey, design: d });
      })
      .catch((e: unknown) => {
        if (ctrl.signal.aborted) return;
        setDesign(null);
        setRefused({ asked: mine, words: problemOf(e) });
      })
      .finally(() => {
        if (inFlight.current !== ctrl) return;
        inFlight.current = null;
        setBusy(false);
      });
  };
  const shownDesign = design && design.asked === asked ? design.design : null;
  const shownRefusal = refused && refused.asked === asked ? refused.words : null;

  return (
    <div className="space-y-4" data-testid="fermos-vessel">
      <p className="text-body text-ink-soft max-w-3xl">
        BioSTEAM sizes a vessel for a saved batch simulation. If the culture takes up oxygen, it sizes an aerated stirred tank
        or bubble column. Otherwise it sizes the NREL batch fermenter. Values you enter are recorded as your
        assumptions.
      </p>

      {simulations === null ? (
        <p className="text-caption text-ink-soft">Loading saved simulations…</p>
      ) : (
        <div className="flex flex-wrap items-end gap-3">
          {(simulations.length > 0 || fits.length > 0 || chosen) && <Chooser simulations={simulations} fits={fits} chosen={chosen} />}
        </div>
      )}
      {listProblem && <Callout kind="warn">{listProblem}</Callout>}

      {simulations !== null && !chosen && !listProblem && fits.length > 0 && (
        <p className="text-body text-ink-soft" data-testid="vessel-choose">
          No saved simulations yet. Select a saved fit above to size an anaerobic vessel, or run a simulation first.
        </p>
      )}
      {simulations !== null && !chosen && !listProblem && fits.length === 0 && (
        <div data-testid="vessel-empty">
          <EmptyState
            icon={<Gauge size={28} />}
            title="No saved batch simulations yet"
            body="Run a batch simulation first. A fit of a bench run also sizes an anaerobic vessel."
          />
        </div>
      )}

      {chosen && (
        <>
          {panelProblem && <Callout kind="warn">{panelProblem}</Callout>}
          {!panel && !panelProblem && (
            <p className="text-caption text-ink-soft" data-testid="vessel-panel-asking" data-simulator={simulator ?? ''}>
              {simulator === 'cold' || simulator === 'starting'
                ? 'BioSTEAM is starting. This takes about 30 seconds the first time.'
                : 'Loading vessel parameters…'}
            </p>
          )}
          {panel && (
            <section aria-labelledby="vessel-panel-title">
              <SectionTitle>
                <span id="vessel-panel-title">Vessel parameters</span>
              </SectionTitle>
              <ParameterPanel scope={scope} data={panel} request={ask} groups={VESSEL_GROUPS} />
            </section>
          )}
          {panel && (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-body" data-testid="vessel-scale" data-scale={scale}>
              {scale === 'none'
                ? offersBatch === null
                  ? 'Enter a scale under Scale.'
                  : offersBatch
                    ? 'Enter a plant scale or a batch volume under Scale.'
                    : 'Enter a plant scale under Scale.'
                : scale === 'both'
                  ? 'Enter either plant scale or batch volume. Clear one of them.'
                  : 'The scale is set. It is recorded as your assumption.'}
            </p>
            <Button onClick={run} disabled={busy || scale === 'none' || scale === 'both'} data-testid="vessel-design">
              {busy ? 'Designing…' : 'Design'}
            </Button>
          </div>
          )}
          {shownRefusal && (
            <Callout kind="warn">
              <p data-testid="vessel-refused">{shownRefusal}</p>
            </Callout>
          )}
          {shownDesign && design?.ranWith !== overridesKey && (
            <p className="text-caption text-signal-warn" data-testid="vessel-stale">
              A parameter has changed since this design. Press Design to update these results.
            </p>
          )}
          {shownDesign && <Result design={shownDesign} />}
        </>
      )}
    </div>
  );
}
