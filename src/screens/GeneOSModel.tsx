// geneOS's Maximum yield view: the ceiling alongside what was reported.
//
// Pick a sugar and a model. The service computes, for every model on the shelf that names a route to
// the product, the most of it the network can make from the sugar (flux balance analysis, saved as an artifact),
// and the view draws each as a dotted rule alongside every reported yield of that product in the store: gold,
// verified, and the extractor's undecided candidates as hollow marks. A point above a rule is ringed and listed
// for a reviewer to check its basis. Below sit the chosen model's production envelope and its sugar-mix line. A
// model the service cannot compute is named in words and the others still draw; with the service down this says
// so; nothing stands in for a result.
//
// THE PRODUCT. A URL naming a product, or a model whose product it is (a
// strain page's card links so), opens that product; with none named, the
// view opens on the first product the shelf computes for. When the shelf
// names no product, the view says so.
//
// THE PRODUCT'S CHOICE is a select only while the shelf names more than one product; the figure's title names it.
//
// OPENING THE TAB KEEPS. Each computation the tab asks for (POST /api/geneos/ceiling per model, /frontier and
// /mix) is saved as an artifact (lib/geneos.ts), so a first open with a new product, sugar or model writes
// artifacts to the project; an artifact is saved once per tool, version and inputs, so a later open reads the same
// ones back.
//
// SCENARIOS ABOVE A CEILING. Under the chosen model and sugar, each Proforma scenario in view whose yield, as it
// binds it, is above that model's newest stored ceiling is listed with a link to it. The service reads it (GET
// /api/proforma/ceiling-check, after the ceilings here are computed and kept); the view keeps the rings for
// records as before, and clamps nothing.
import { useEffect, useMemo, useState } from 'react';
import { Calculator } from 'lucide-react';
import type { CeilingCheck, FlowsheetInfo, Scenario } from '@/lib/proforma';
import { proformaScope, useStore } from '@/store';
import { href, navigate, useRoute } from '@/router';
import { Callout, EmptyState } from '@/components/ui';
import { CitationChip } from '@/components/Chip';
import { EvidenceCard } from '@/components/EvidenceCard';
import { CeilingGap, Frontier, MixLine, stripPoints, type Ceiling } from '@/components/figures';
import {
  GeneosDown,
  SUBSTRATES,
  productWords,
  yieldFieldKnown,
  yieldsOnSugar,
  geneosCeiling,
  geneosFrontier,
  geneosMix,
  geneosModels,
  unavailableWords,
  type FrontierPointOut,
  type GeneosModelInfo,
  type GeneosResult,
  type MixPointOut,
} from '@/lib/geneos';
import { ceilingCheck, proformaShelf } from '@/lib/proforma';
import { CARBON_SOURCES } from '@/data/vocabulary';

const UNIT = 'g g⁻¹';

/** What a maximum yield is, stated where one is drawn. */
const NOT_A_VESSEL = 'The maximum yield is a steady-state limit for the cell. It does not predict what a fermenter will produce.';

interface Loaded {
  ceilings: GeneosResult[];
  /** The models whose ceiling the service refused or could not compute, with the reason. */
  failed: string[];
  frontier: GeneosResult | null;
  mix: GeneosResult | null;
}

/** A refusal's words (GeneosRefused has the service's), or the error's. */
const said = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** A sugar's name as a choice shows it, the one fermOS's Simulate shows. */
const sugarLabel = (id: string) => CARBON_SOURCES.find((c) => c.id === id)?.label ?? id;

/** Every product the shelf names a route to, in the shelf's order. */
const productsOf = (shelf: GeneosModelInfo[]) => [...new Set(shelf.flatMap((m) => m.products))];

export default function GeneOSModel() {
  const route = useRoute();
  const records = useStore((s) => s.records);
  const [shelf, setShelf] = useState<GeneosModelInfo[] | null>(null);
  const [down, setDown] = useState<string | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [busy, setBusy] = useState(false);
  const scenarios = useStore((s) => s.scenarios);
  // A person's changes to a scenario's inputs are its scope's overrides.
  const parameterOverrides = useStore((s) => s.parameterOverrides);
  const proformaFits = useStore((s) => s.proformaFits);
  const [aboveCeiling, setAboveCeiling] = useState<{ scenario: Scenario; check: CeilingCheck }[]>([]);
  // Proforma's shelf, which names the unit a scenario's typed yield is sent in.
  const [flowsheets, setFlowsheets] = useState<FlowsheetInfo[] | null>(null);

  const substrate = route.query.get('substrate') ?? 'glucose';
  const modelId = route.query.get('model') ?? '';
  // A link to one model opens on that model's own product.
  const named = route.query.get('product') ?? shelf?.find((m) => m.id === modelId)?.product ?? null;
  // With no product named, the view opens on the first product on the shelf, else on none.
  const product = named ?? productsOf(shelf ?? [])[0] ?? '';
  const words = productWords(product);
  const set = (patch: Record<string, string>) => {
    const q = new URLSearchParams(route.query);
    for (const [k, v] of Object.entries(patch)) q.set(k, v);
    navigate(`/geneos/model?${q.toString()}`, { replace: true });
  };

  useEffect(() => {
    const ctrl = new AbortController();
    geneosModels(ctrl.signal).then(setShelf, (e: unknown) => {
      if (!ctrl.signal.aborted) setDown(e instanceof GeneosDown ? `${e.message} ${e.remedy}` : String(e));
    });
    // A shelf that cannot be read leaves a typed yield with no unit, which the service refuses with a message.
    proformaShelf(ctrl.signal).then(setFlowsheets, () => !ctrl.signal.aborted && setFlowsheets([]));
    return () => ctrl.abort();
  }, []);

  // The shelf's products, and the one the address names when the shelf does not have it.
  const products = useMemo(() => [...new Set([...productsOf(shelf ?? []), ...(product ? [product] : [])])], [shelf, product]);
  const forProduct = useMemo(() => (shelf ?? []).filter((m) => m.products.includes(product)), [shelf, product]);
  const usable = useMemo(() => forProduct.filter((m) => !m.unavailable), [forProduct]);
  const chosen = usable.find((m) => m.id === modelId) ?? usable[0] ?? null;

  useEffect(() => {
    if (!shelf) return;
    // The last sugar's or product's answers never be under these titles, even when no model of this product can be
    // loaded here.
    setRefused(null);
    setLoaded(null);
    if (!chosen) {
      setBusy(false);
      return;
    }
    const ctrl = new AbortController();
    setBusy(true);
    const other = substrate === 'xylose' ? 'glucose' : 'xylose';
    // Settled one by one: a model the service cannot compute is named, and
    // the others still draw.
    Promise.all([
      Promise.allSettled(usable.map((m) => geneosCeiling(m.id, substrate, product, ctrl.signal))),
      Promise.allSettled([
        geneosFrontier(chosen.id, substrate, product, ctrl.signal),
        geneosMix(chosen.id, substrate === 'xylose' ? 'glucose' : substrate, substrate === 'xylose' ? 'xylose' : other, product, ctrl.signal),
      ]),
    ])
      .then(([ceilings, [frontier, mix]]) => {
        if (ctrl.signal.aborted) return;
        const gone = [...ceilings, frontier, mix].find((r) => r.status === 'rejected' && r.reason instanceof GeneosDown);
        if (gone && gone.status === 'rejected') {
          setDown(`${gone.reason.message} ${(gone.reason as GeneosDown).remedy}`);
          return;
        }
        setLoaded({
          ceilings: ceilings.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : [])),
          failed: ceilings.flatMap((r, i) => (r.status === 'rejected' ? [`${usable[i].id}: ${said(r.reason)}`] : [])),
          frontier: frontier.status === 'fulfilled' ? frontier.value : null,
          mix: mix.status === 'fulfilled' ? mix.value : null,
        });
        const why = [frontier, mix].flatMap((r) => (r.status === 'rejected' ? [said(r.reason)] : []));
        if (why.length > 0) setRefused(why.join(' '));
      })
      .finally(() => !ctrl.signal.aborted && setBusy(false));
    return () => ctrl.abort();
  }, [shelf, chosen?.id, substrate, product, usable]);

  // The Proforma scenarios, each asked of the service once the ceilings above are computed and kept: the yield as
  // the scenario binds it (its flowsheet named, so one this browser has not yet saved binds as a saved one does,
  // ADR-014; its fermOS fits; the yield's override when typed), against the newest stored ceilings.
  const scenarioAsks = useMemo(
    () =>
      scenarios
        .filter((s) => s.kind === 'biosteam')
        .map((s) => ({
          scenario: s,
          ask: {
            scenarioId: s.id,
            flowsheet: s.flowsheetId ?? s.modelId,
            host: null,
            fits: proformaFits[s.id] ?? {},
            overrides: (parameterOverrides[proformaScope(s.id)] ?? []).filter((o) => o.key === 'yield'),
            // A person's yield is sent in its input's unit, as the shelf states it for the scenario's flowsheet; a
            // reading set as the yield goes in its own value and unit, which the ceiling interface sets in the
            // input's.
            specs: (flowsheets ?? []).find((f) => f.id === (s.flowsheetId ?? s.modelId))?.inputs ?? [],
          },
        })),
    [scenarios, proformaFits, parameterOverrides, flowsheets],
  );
  const asksKey = JSON.stringify(scenarioAsks.map((x) => x.ask));
  useEffect(() => {
    setAboveCeiling([]);
    if (!loaded || !chosen || flowsheets === null) return;
    const ctrl = new AbortController();
    Promise.allSettled(scenarioAsks.map(({ scenario, ask }) => ceilingCheck(ask, ctrl.signal).then((check) => ({ scenario, check })))).then(
      (results) => {
        if (ctrl.signal.aborted) return;
        setAboveCeiling(
          results.flatMap((r) =>
            r.status === 'fulfilled' &&
            r.value.check.product === product &&
            r.value.check.rows.some((x) => x.modelId === chosen.id && x.substrate === substrate && x.flag === 'above')
              ? [r.value]
              : [],
          ),
        );
      },
    );
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, chosen?.id, substrate, product, asksKey, flowsheets === null]);

  // Only the yields of this product measured on this sugar are held against its ceilings.
  const { on: yields, elsewhere } = useMemo(
    () => yieldsOnSugar(records, substrate, product),
    [records, substrate, product],
  );
  const known = yieldFieldKnown(product);
  const ceilings: Ceiling[] = (loaded?.ceilings ?? []).flatMap((c) =>
    c.evidence ? [{ value: Number(c.evidence.value), model: `${c.modelId} maximum`, basis: c.evidence.basis, provenance: c.evidence.provenance }] : [],
  );
  const findings = [
    ...(loaded?.ceilings ?? []).filter((c) => c.finding).map((c) => `${c.modelId}: ${c.finding}`),
    ...(loaded?.failed ?? []),
  ];
  const flagged = stripPoints({ title: '', records: yields, unit: UNIT, quantity: words.quantity, groupBy: 'organism', rules: ceilings.map((c) => ({ value: c.value, label: c.model })), flagAbove: true }).points.filter((p) => p.above);

  if (down) {
    return <EmptyState icon={<Calculator size={28} />} title="The service is not responding" body={<>{down}</>} />;
  }

  if (shelf && product === '') {
    // The shelf names no product to compute a ceiling for.
    return (
      <div className="space-y-4" data-testid="geneos-model">
        <Callout kind="info" title="Maximum theoretical yield">
          {NOT_A_VESSEL}
        </Callout>
        <EmptyState
          icon={<Calculator size={28} />}
          title="No models available"
          body={
            shelf.length === 0
              ? 'No reaction networks are installed.'
              : 'No installed reaction network has a product.'
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-4" data-testid="geneos-model">
      <Callout kind="info" title="Maximum theoretical yield">
        {NOT_A_VESSEL}
      </Callout>

      {products.length > 1 && (
        <label className="block w-fit text-caption text-ink-soft">
          <span className="block mb-0.5">Product</span>
          <select className="input" aria-label="Product" value={product} onChange={(e) => set({ product: e.target.value })}>
            {products.map((p) => (
              <option key={p} value={p}>
                {productWords(p).option}
              </option>
            ))}
          </select>
        </label>
      )}
      {chosen && (
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-caption text-ink-soft">
            <span className="block mb-0.5">Sugar</span>
            <select className="input" aria-label="Sugar" value={substrate} onChange={(e) => set({ substrate: e.target.value })}>
              {SUBSTRATES.map((s) => (
                <option key={s} value={s}>
                  {sugarLabel(s)}
                </option>
              ))}
            </select>
          </label>
          <label className="text-caption text-ink-soft">
            <span className="block mb-0.5">Model for the growth and sugar-mix charts</span>
            <select
              className="input"
              aria-label="Model for the growth and sugar-mix charts"
              value={chosen.id}
              onChange={(e) => set({ model: e.target.value })}
            >
              {usable.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          {busy && <span className="text-caption text-ink-soft">Calculating…</span>}
        </div>
      )}
      {shelf && !chosen && (
        <Callout kind="warn">
          {forProduct.length > 0
            ? `No model with a route to ${words.short} could be loaded. See Models below.`
            : `No model has a route to ${words.short}.`}
        </Callout>
      )}

      {refused && <Callout kind="warn">{refused}</Callout>}

      {/* With nothing to draw yet, the frame would say "No data" over a calculation still running. */}
      {shelf && !(busy && ceilings.length === 0 && yields.length === 0) && (
        <CeilingGap
          title={`Reported ${words.reported} and maximum yield on ${substrate}`}
          records={yields}
          unit={UNIT}
          quantity={words.quantity}
          ceilings={ceilings}
          csvName={`ceiling-gap-${product}-${substrate}`}
        />
      )}

      {shelf && (!known || elsewhere > 0) && (
        <p className="text-caption text-ink-soft" data-testid="yields-elsewhere">
          {!known && `There is no record field for ${words.reported}, so no reported values are shown.`}
          {elsewhere > 0 &&
            `${elsewhere} ${words.reported} record${elsewhere === 1 ? '' : 's'} on another feed, or with no feed stated, ${elsewhere === 1 ? 'is' : 'are'} not shown.`}
        </p>
      )}

      {flagged.length > 0 && (
        <section aria-label="Yields above the maximum" className="space-y-1.5" data-testid="above-ceiling">
          <h3 className="font-medium text-reading">Reported values above the maximum yield</h3>
          {flagged.map((p) => (
            <div key={p.record.id} className="rounded-card border border-signal-warn/45 bg-signal-warn/[0.06] p-2 text-body">
              <CitationChip recordId={p.record.id} /> ({p.group}) is {p.above}. The paper may use a different
              basis, such as another sugar or a different product measurement.{' '}
              <a className="text-accent hover:underline" href={href(`/guild?record=${p.record.id}`)}>
                Ask a reviewer to check its basis
              </a>
              .
            </div>
          ))}
        </section>
      )}

      {chosen && aboveCeiling.length > 0 && (
        <section aria-label="Scenarios above the maximum yield" className="space-y-1.5" data-testid="scenarios-above-ceiling">
          <h3 className="font-medium text-reading">Proforma scenarios with a yield above the {chosen.id} maximum on {substrate}</h3>
          {aboveCeiling.map(({ scenario, check }) => {
            const r = check.rows.find((x) => x.modelId === chosen.id && x.substrate === substrate);
            return (
              <div key={scenario.id} className="rounded-card border border-signal-warn/45 bg-signal-warn/[0.06] p-2 text-body" data-testid="scenario-above-ceiling" data-scenario={scenario.id}>
                <a className="text-accent hover:underline" href={href(`/proforma/scenario/${scenario.id}`)}>
                  {scenario.name}
                </a>{' '}
                has a yield {r && r.yieldGPerG != null && r.yieldGPerG > r.ceilingGPerG ? 'value' : 'range'} above this maximum ({check.yieldWords}). The
                run uses the yield unchanged. See the scenario&rsquo;s maximum yield check for the{' '}
                {check.yieldBinding === 'records' ? 'records' : 'source'} to review.
              </div>
            );
          })}
        </section>
      )}

      {chosen && loaded?.frontier?.output && Array.isArray(loaded.frontier.output.points) && (
        <Frontier
          title={`Maximum ${words.short} yield and growth rate on ${substrate} (${chosen.id})`}
          points={(loaded.frontier.output.points as FrontierPointOut[]).map((p) => ({ growth: p.growth, product: p.gPerG }))}
          growthUnit="h⁻¹"
          productUnit={UNIT}
          productLabel={words.quantity}
          model={chosen.name}
          basis={loaded.frontier.evidence?.basis}
          csvName={`frontier-${chosen.id}-${substrate}`}
        />
      )}

      {chosen && loaded?.mix?.output && Array.isArray(loaded.mix.output.points) && (
        <MixLine
          title={`Maximum yield by sugar mix (${chosen.id})`}
          points={(loaded.mix.output.points as MixPointOut[]).map((p) => ({ share: p.shareA, value: p.gPerG }))}
          a={loaded.mix.substrates[0]}
          b={loaded.mix.substrates[1]}
          unit={UNIT}
          quantity={words.quantity}
          model={chosen.name}
          csvName={`sugar-mix-${chosen.id}`}
          basis={loaded.mix.evidence?.basis}
        />
      )}

      {(findings.length > 0 || chosen) && (
        <section aria-label="Model notes" data-testid="model-lacks">
          <h3 className="font-medium text-reading mb-1">Model notes</h3>
          <ul className="space-y-0.5 text-body text-ink">
            {findings.map((f) => (
              <li key={f}>{f}</li>
            ))}
            {loaded?.frontier?.finding && <li>{`${chosen?.id}: ${loaded.frontier.finding}`}</li>}
            {loaded?.mix?.finding && <li>{`${chosen?.id}, sugar mix: ${loaded.mix.finding}`}</li>}
            {chosen &&
              chosen.notes.map((n) => (
                <li key={n} className="text-ink-soft">
                  {chosen.id}: {n}
                </li>
              ))}
          </ul>
        </section>
      )}

      {shelf && (
        <section aria-label="Models">
          <h3 className="font-medium text-reading mb-1">Models</h3>
          <ul className="space-y-1 text-body">
            {shelf.map((m) => (
              <li key={m.id}>
                {m.name}, {m.scope}
                {m.unavailable && <p>{unavailableWords(m)}</p>}
                <details className="text-caption text-ink-soft">
                  <summary className="cursor-pointer hover:text-accent">Source and licence</summary>
                  <p>Source: {m.source}.</p>
                  <p>Licence: {m.licence}.</p>
                  <p>Route: {m.route}.</p>
                </details>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/**
 * On a strain page: for each model of this host on geneOS's shelf, its ceiling for the model's own product on the
 * sugar it takes up, and a link to the Maximum yield view. A model the service cannot compute says so alongside the
 * others. With the service down, or no model of this host, it draws nothing.
 */
export function HostCeilingCard({ strainId }: { strainId: string }) {
  const [models, setModels] = useState<GeneosModelInfo[]>([]);
  const [results, setResults] = useState<Record<string, GeneosResult | string>>({});
  useEffect(() => {
    const ctrl = new AbortController();
    setModels([]);
    setResults({});
    geneosModels(ctrl.signal)
      .then((shelf) => {
        const mine = shelf.filter((x) => x.host === strainId);
        setModels(mine);
        for (const m of mine.filter((x) => !x.unavailable)) {
          geneosCeiling(m.id, m.feed, m.product, ctrl.signal).then(
            (r) => setResults((was) => ({ ...was, [m.id]: r })),
            (e: unknown) => !ctrl.signal.aborted && setResults((was) => ({ ...was, [m.id]: said(e) })),
          );
        }
      })
      .catch(() => undefined);
    return () => ctrl.abort();
  }, [strainId]);
  if (models.length === 0) return null;
  return (
    <section className="mb-6" aria-label="Maximum yield" data-testid="host-ceiling">
      <div className="rounded-card border border-line bg-surface-0 p-3 space-y-3">
        <div className="font-medium text-reading">
          Maximum yield from {models.length === 1 ? 'a published reaction network' : `${models.length} published reaction networks`}
        </div>
        {models.map((model) => {
          const result = results[model.id];
          return (
            <div key={model.id} data-testid="host-ceiling-model">
              <p className="text-body text-ink-soft">
                {model.name}, {model.scope}
              </p>
              {model.unavailable && <p className="text-body text-ink mt-1">{unavailableWords(model)}</p>}
              {typeof result === 'string' && <p className="text-body text-ink mt-1">{result}.</p>}
              {typeof result === 'object' && result.finding && <p className="text-body text-ink mt-1">{result.finding}.</p>}
              {typeof result === 'object' && result.evidence && (
                <div className="mt-2">
                  <EvidenceCard evidence={result.evidence} />
                </div>
              )}
              {!model.unavailable && (
                <a
                  className="mt-2 inline-block text-accent hover:underline text-body"
                  href={href(`/geneos/model?model=${model.id}&substrate=${model.feed}&product=${model.product}`)}
                >
                  Compare with reported yields
                </a>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
