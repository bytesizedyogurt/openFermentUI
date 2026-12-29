// pureOS → Train: the units of the run Proforma priced.
//
// /pureos/train/:scenarioId opens the newest run of that scenario (or one run
// by its artifact id) and reads its stream and unit tables, unit by unit, in
// run order: each unit's inlets and outlets, the product's mass in and out,
// the share of it that leaves on the way to the product stream, and the
// cumulative share still on the path. The SERVICE reads all of it from the one
// artifact (`core/openferment_core/pureos/__init__.py`); this page shows those fields
// and computes none. Clicking a unit cuts the stream table to its streams.
//
// A unit whose BioSTEAM class is a step in the unit-operation vocabulary
// (`biosteamClasses` in src/data/vocabulary.ts) links to that step on pureOS's
// front page.
//
// PROPERTIES: the broth and the product stream, and any other stream a person picks,
// as thermosteam answers for them at the stream's own temperature, pressure and
// phase. The page names the run and the stream; the service reads the stream from the
// run and asks thermosteam in the Proforma worker, and the answer is one
// `thermo_props` artifact (PropertiesPanel).
//
// A TRAIN BUILT IN PUREOS opens here too, by its train id (its newest run) or a run's
// artifact id: the same reading of the one `pureos.train_run` artifact, with a link
// back to the Builder when this browser saved the train. A Proforma or reference run
// offers **Build a train from this run**, which opens the Builder with the run's
// units read into a train by the service.
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Download, Filter } from 'lucide-react';
import { stamp, type StreamRow } from '@/lib/proforma';
import { trainSubjects } from '@/lib/thermo';
import { PropertiesPanel } from '@/components/PropertiesPanel';
import { operationForClass } from '@/data/vocabulary';
import { PureosDown, PureosRefused, RUN_WORDS, builderFromRunPath, builderPath, productIn, pureosTrain, share, streamsOf, type Train, type TrainUnit } from '@/lib/pureos';
import { useStore } from '@/store';
import { OwnerTabs } from '@/components/OwnerTabs';
import { pureosTrainTabs } from '@/data/tabs';
import { exportCSV } from '@/lib/csv';
import { fmt } from '@/engine/units';
import { href, useRoute } from '@/router';
import { Callout, Card, PageHeader, SectionTitle, Stat, cx } from '@/components/ui';
import { ProvenanceBadge } from '@/components/Provenance';
import { ComponentTag } from '@/components/ComponentTag';
import { RecoveryByUnit } from '@/components/figures';
import { plural } from '@/workspace/format';

const mass = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? '—' : fmt(v, 3));

export default function PureOSTrain({ scenarioId }: { scenarioId: string }) {
  const route = useRoute();
  const [train, setTrain] = useState<Train | null>(null);
  const [problem, setProblem] = useState<{ kind: 'down' | 'refused'; text: string } | null>(null);
  const [picked, setPicked] = useState<string | null>(route.query.get('unit'));

  useEffect(() => {
    const ctrl = new AbortController();
    setTrain(null);
    setProblem(null);
    pureosTrain(scenarioId, ctrl.signal)
      .then(setTrain)
      .catch((e) => {
        if (ctrl.signal.aborted) return;
        if (e instanceof PureosDown) setProblem({ kind: 'down', text: `${e.message} ${e.remedy}` });
        else if (e instanceof PureosRefused) setProblem({ kind: 'refused', text: e.message });
        else setProblem({ kind: 'down', text: String(e) });
      });
    return () => ctrl.abort();
  }, [scenarioId]);

  const unit = useMemo(() => train?.units.find((u) => u.id === picked) ?? null, [train, picked]);
  const choose = (id: string) => setPicked((now) => (now === id ? null : id));

  return (
    <div data-testid="pureos-train">
      <a href={href('/pureos')} className="inline-flex items-center gap-1 text-caption text-ink-soft hover:text-accent mb-2">
        <ArrowLeft size={13} aria-hidden /> pureOS
      </a>
      <PageHeader
        eyebrow="pureOS · Train"
        title={train ? (train.scenarioName ?? train.trainName ?? train.flowsheet ?? train.artifactId) : scenarioId}
        subtitle="Units, streams and product recovery for a run."
      />
      <OwnerTabs tabs={pureosTrainTabs(scenarioId)} />

      {problem?.kind === 'down' && (
        <Callout kind="warn" title="The service is not responding">
          <p className="text-ink">{problem.text}</p>
        </Callout>
      )}
      {problem?.kind === 'refused' && (
        <Callout kind="info" title="Train not found">
          <p className="text-ink" data-testid="train-none">
            {problem.text}
          </p>
          <p className="mt-1">
            Run a scenario in{' '}
            <a className="text-accent hover:underline" href={href('/proforma/studies')}>
              All runs
            </a>
            {' '}or{' '}
            <a className="text-accent hover:underline" href={href(`/proforma/scenario/${encodeURIComponent(scenarioId)}`)}>
              Proforma
            </a>
            {' '}to see its train.
          </p>
        </Callout>
      )}
      {!train && !problem && <p className="text-body text-ink-soft">Loading the run…</p>}

      {train && <TrainView train={train} unit={unit} choose={choose} />}

      <div className="mt-5">
        <ComponentTag component="pureOS" action={train ? `train of ${plural(train.units.length, 'unit')}, read from a run` : 'train'} />
      </div>
    </div>
  );
}

/** Back to the Builder for a train the project saved; for any other run, a fresh train read from its units. */
function BuilderLink({ train }: { train: Train }) {
  const saved = useStore((s) => (train.trainId ? (s.trainsMade[train.trainId] ?? null) : null));
  if (train.tool === 'pureos.train_run') {
    if (!train.trainId || !saved)
      return (
        <span className="text-caption text-ink-soft" data-testid="train-builder-elsewhere">
          Built in pureOS, but not saved in this project.
        </span>
      );
    return (
      <a className="chip" href={href(builderPath(train.trainId))} data-testid="train-open-builder">
        Open in the Builder
      </a>
    );
  }
  return (
    <a className="chip" href={href(builderFromRunPath(train.artifactId))} data-testid="train-build-from-run">
      Build a train from this run
    </a>
  );
}

function TrainView({ train, unit, choose }: { train: Train; unit: TrainUnit | null; choose: (id: string) => void }) {
  const onPath = train.units.filter((u) => u.onPath).length;
  const massUnit = train.tableUnits.massFlow ?? 'kg/hr';
  return (
    <>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 my-4">
        <Stat label="Product" value={train.product ?? '—'} sub={train.productStream ? `in ${train.productStream}` : 'not specified in the run'} />
        <Stat
          label="Overall recovery"
          value={share(train.overallRecovery)}
          sub={train.overallRecovery == null ? 'not available for this run' : 'share of product recovered in the product stream'}
        />
        <Stat label="Units" value={String(train.units.length)} sub={`${onPath} on the product's path`} />
        <Stat label="Product out" value={mass(train.productOut)} unit={massUnit} sub={`${mass(train.productLost)} ${massUnit} lost`} />
      </div>

      <Card className="p-3 mb-4">
        <div className="flex flex-wrap items-center gap-2 text-caption">
          <ProvenanceBadge p={train.provenance} />
          <span className="text-ink-soft">
            Run{' '}
            <a className="font-num text-ink hover:text-accent" href={href(`/biorepo/artifacts/${train.artifactId}`)}>
              {train.artifactId}
            </a>{' '}
            · {train.flowsheet ?? (train.tool === 'library.run' ? 'a library plant' : 'flowsheet not recorded')} · {stamp(train.createdAt)}
            {train.runs > 1 ? ` · newest of ${train.runs} runs` : ''}
          </span>
          {train.scenarioId && (
            <a
              className="chip"
              href={href(train.tool === 'library.run' ? '/proforma/studies' : `/proforma/scenario/${encodeURIComponent(train.scenarioId)}`)}
            >
              {train.tool === 'library.run' ? 'Open the scenario in All runs' : 'Open the scenario in Proforma'}
            </a>
          )}
          <BuilderLink train={train} />
        </div>
        <p className="text-caption text-ink-soft mt-2">{RUN_WORDS}</p>
        <p className="text-caption text-ink-soft mt-1" data-testid="train-product-basis">
          Product: {train.productBasis}.
        </p>
        {train.tablesSource && <p className="text-caption text-ink-soft mt-1">Tables from: {train.tablesSource}</p>}
      </Card>

      {train.note && (
        <div className="mb-4">
          <Callout kind="info" title="Limitations of this run">
            <p className="text-ink" data-testid="train-note">
              {train.note}
            </p>
          </Callout>
        </div>
      )}

      <RecoveryByUnit
        title={`${train.product ?? 'Product'} recovery by unit`}
        product={train.product}
        units={train.units}
        provenance={train.provenance}
        massUnit={massUnit}
        why={train.note}
        selected={unit?.id ?? null}
        onSelect={choose}
        csvName={`recovery-${train.scenarioId ?? train.artifactId}`}
        notes={[
          "Recovery counts product in outlets that lead to the product stream, directly or through later units or a recycle.",
          "For units with separate passes, such as heat exchangers, only the pass that carries the product is counted. Product that enters a unit and does not leave in any outlet is counted as lost.",
          'Select a unit to filter the stream table.',
        ]}
      />

      <section className="mt-5" aria-labelledby="train-units">
        <SectionTitle right={<span className="font-num text-caption text-ink-soft">{plural(train.units.length, 'unit')}</span>}>
          <span id="train-units">Units, in run order</span>
        </SectionTitle>
        <Card className="overflow-x-auto">
          <table className="w-full text-caption" data-testid="train-units">
            <thead>
              <tr className="text-left text-ink-soft border-b border-line">
                <th className="px-2 py-1.5 font-medium">Unit</th>
                <th className="px-2 py-1.5 font-medium">Class</th>
                <th className="px-2 py-1.5 font-medium">In</th>
                <th className="px-2 py-1.5 font-medium">Out</th>
                <th className="px-2 py-1.5 font-medium text-right">{train.product ?? 'Product'} in</th>
                <th className="px-2 py-1.5 font-medium text-right">{train.product ?? 'Product'} out</th>
                <th className="px-2 py-1.5 font-medium text-right">Recovery</th>
                <th className="px-2 py-1.5 font-medium text-right">Remaining</th>
              </tr>
            </thead>
            <tbody>
              {train.units.map((u) => (
                <UnitRowView key={u.id} u={u} picked={unit?.id === u.id} choose={choose} />
              ))}
            </tbody>
          </table>
        </Card>
        <p className="text-caption text-ink-soft mt-1">Masses are {massUnit} of the product, in the run's base case.</p>
      </section>

      <StreamTable train={train} unit={unit} clear={() => unit && choose(unit.id)} />

      <TrainProperties train={train} />
    </>
  );
}

function TrainProperties({ train }: { train: Train }) {
  const subjects = useMemo(() => trainSubjects(train), [train]);
  const [other, setOther] = useState('');
  const shown = [
    ...subjects,
    ...(other && !subjects.some((s) => s.streamId === other) ? [{ role: 'Stream', streamId: other }] : []),
  ];
  return (
    <section className="mt-5" aria-labelledby="train-properties-title" data-testid="thermo-card">
      <SectionTitle
        right={
          <label className="text-caption text-ink-soft flex items-center gap-1.5 whitespace-nowrap">
            Another stream <select className="input" aria-label="Another stream" value={other} onChange={(e) => setOther(e.target.value)}>
              <option value="">none</option>
              {train.streams.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.id}
                </option>
              ))}
            </select>
          </label>
        }
      >
        <span id="train-properties-title">Properties</span>
      </SectionTitle>
      <p className="text-caption text-ink-soft mb-2">
        thermosteam, BioSTEAM&rsquo;s property engine, calculates density, heat capacity, viscosity, and bubble and
        dew points at the stream&rsquo;s temperature, pressure and phase.
      </p>
      {shown.length === 0 && (
        <p className="text-body text-ink-soft">Select a stream above to see its properties.</p>
      )}
      <div className="grid md:grid-cols-2 gap-3">
        {shown.map((s) => (
          <PropertiesPanel
            key={`${train.artifactId}:${s.streamId}`}
            title={
              <>
                {s.role}: <span className="font-num">{s.streamId}</span>
              </>
            }
            question={{ artifactId: train.artifactId, streamId: s.streamId }}
          />
        ))}
      </div>
    </section>
  );
}

function UnitRowView({ u, picked, choose }: { u: TrainUnit; picked: boolean; choose: (id: string) => void }) {
  const op = operationForClass(u.unitClass);
  return (
    <>
      <tr
        className={cx('border-b border-line/60 cursor-pointer hover:bg-ink-soft/[0.04]', picked && 'bg-accent/[0.06]', !u.onPath && 'text-ink-soft')}
        data-testid="train-unit"
        data-unit={u.id}
        aria-selected={picked}
        onClick={() => choose(u.id)}
      >
        <td className="px-2 py-1.5">
          <button className="font-num text-ink hover:text-accent" onClick={(e) => (e.stopPropagation(), choose(u.id))} aria-pressed={picked}>
            {u.id}
          </button>
          {u.line && <div className="text-ink-soft">{u.line}</div>}
        </td>
        <td className="px-2 py-1.5">
          <span className="font-num">{u.unitClass}</span>
          {op && (
            <div>
              <a
                className="text-accent hover:underline"
                href={href(`/pureos?op=${encodeURIComponent(op.id)}`)}
                data-testid="train-unit-operation"
                onClick={(e) => e.stopPropagation()}
              >
                {op.label}
              </a>
            </div>
          )}
        </td>
        <td className="px-2 py-1.5 font-num">{u.ins.join(', ') || '—'}</td>
        <td className="px-2 py-1.5 font-num">{u.outs.join(', ') || '—'}</td>
        <td className="px-2 py-1.5 font-num text-right">{mass(u.productIn)}</td>
        <td className="px-2 py-1.5 font-num text-right">{mass(u.productOut)}</td>
        <td className="px-2 py-1.5 font-num text-right">{share(u.recovery)}</td>
        <td className="px-2 py-1.5 font-num text-right">{share(u.cumulative)}</td>
      </tr>
      {(u.note || u.lostTo.length > 0) && (
        <tr className="border-b border-line/60" data-testid="train-unit-note">
          <td colSpan={8} className="px-2 pb-1.5 text-ink-soft">
            {u.note}
            {u.note && u.lostTo.length > 0 ? ' · ' : ''}
            {u.lostTo.length > 0 && (
              <>
                lost to <span className="font-num">{u.lostTo.join(', ')}</span>: {mass(u.productLost)}
              </>
            )}
          </td>
        </tr>
      )}
    </>
  );
}

export function StreamTable({ train, unit, clear }: { train: Train; unit: TrainUnit | null; clear: () => void }) {
  const rows = streamsOf(train, unit);
  const u = train.tableUnits;
  const headers = [
    'Stream',
    'From',
    'To',
    'Phase',
    `T (${u.T ?? 'K'})`,
    `P (${u.P ?? 'Pa'})`,
    `Mass flow (${u.massFlow ?? 'kg/hr'})`,
    `${train.product ?? 'Product'} (${u.massFlow ?? 'kg/hr'})`,
  ];
  const cells = (s: StreamRow) => [
    s.id,
    s.source ?? 'feed',
    s.sink ?? 'leaves the plant',
    s.phase,
    fmt(s.T, 2),
    fmt(s.P, 0),
    mass(s.massFlow),
    mass(productIn(train, s)),
  ];
  const side = (s: StreamRow) => (unit ? (unit.ins.includes(s.id) ? 'in' : 'out') : null);
  return (
    <section className="mt-5" aria-labelledby="train-streams-title">
      <SectionTitle
        right={
          <span className="flex items-center gap-2">
            {unit && (
              <button className="chip" onClick={clear} data-testid="train-streams-all">
                <Filter size={12} aria-hidden /> Show all streams
              </button>
            )}
            <button
              className="chip"
              onClick={() => exportCSV(`streams-${train.scenarioId ?? train.artifactId}${unit ? `-${unit.id}` : ''}.csv`, headers, rows.map(cells))}
            >
              <Download size={12} aria-hidden /> CSV
            </button>
          </span>
        }
      >
        <span id="train-streams-title">{unit ? `Streams of ${unit.id}` : 'All streams'}</span>
      </SectionTitle>
      <Card className="overflow-x-auto">
        <table className="w-full text-caption" data-testid="train-streams" data-unit={unit?.id ?? ''}>
          <thead>
            <tr className="text-left text-ink-soft border-b border-line">
              {unit && <th className="px-2 py-1.5 font-medium">Side</th>}
              {headers.map((h, i) => (
                <th key={h} className={cx('px-2 py-1.5 font-medium', i >= 4 && 'text-right')}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.id} className="border-b border-line/60" data-testid="train-stream" data-stream={s.id}>
                {unit && <td className="px-2 py-1.5">{side(s)}</td>}
                {cells(s).map((c, i) => (
                  <td key={i} className={cx('px-2 py-1.5', i === 0 || i >= 4 ? 'font-num' : '', i >= 4 && 'text-right')}>
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-3 text-body text-ink-soft">Stream table unavailable for this run.</p>}
      </Card>
    </section>
  );
}
