// A comparison's page (execution prompt §9.1 step 5): /proforma/comparisons/:id.
//
// Engine runs set side by side, as one `study.comparison` artifact computed
// over the runs' artifacts (GET /api/studies/comparisons/{id},
// studies/comparisons.py). It reads, and never types or derives:
//
//   the runs     in the order the comparison reads them, each a link to its
//                page; every change is reckoned from the first;
//   the figure   how far each later run moves each output from the first, one
//                Tornado row per output (the figure grammar's frame: the table
//                twin, CSV, the comparison's provenance on every bar), each
//                change the artifact's own (`rows[].change`), drawn in percent;
//   the rows     every number of the price block and of a flowsheet's outputs,
//                in its unit, each run's value and its change; an output the
//                runs state in two or more units has a row a unit;
//   the values   every value any run set for itself, each run's with its
//                origin, the library's default where a library run set none;
//                a dash marks a run that holds no such value (a comparison
//                that holds a run of another engine, `study comparison 2`).
//
// Two runs that each have a drawing are read as the sheet reads them as well:
// their inputs by the names and in the units it writes, what limits a
// conclusion from them, and the way back to them there, on the loop, the lens
// and the selection their pin holds.
import { useEffect, useMemo, useState } from 'react';
import { BookOpen, Download, GitCompareArrows } from 'lucide-react';
import { useStore } from '@/store';
import type { ComparisonReport, EngineRun, StudyScenario } from '@/lib/studies';
import { href } from '@/router';
import { exportCSV } from '@/lib/csv';
import { stamp } from '@/lib/proforma';
import { StudiesDown, comparisonReport, listRuns, listScenarios, runReport } from '@/lib/studies';
import { ranWhat } from '@/lib/pureos';
import { Callout, Card, LinkButton, PageHeader } from '@/components/ui';
import { ProvenanceBadge } from '@/components/Provenance';
import { Tornado, type TornadoRow } from '@/components/figures';
import { goSheet } from '@/components/Shell';
import { ORIGIN_WORDS } from '@/screens/ProformaRun';
import { limitsOf, noEvidence, unmatchedIn } from '@/workspace/compare';
import { inputName, inputWords, writtenIn } from '@/workspace/inputs';
import { pinOfPair, reopen, scopeOf, whereWords } from '@/workspace/keepPin';
import { titleOfRun } from '@/workspace/runNames';
import { changedInputs, sheetOf, useSheet, type TwoRuns } from '@/workspace/state';

const problemOf = (e: unknown) => (e instanceof StudiesDown ? `${e.message} ${e.remedy ?? ''}`.trim() : e instanceof Error ? e.message : String(e));

interface ComparedRun {
  artifactId: string;
  plant: string;
  configuration: string | null;
  provenance: string;
}
interface ComparedRow {
  key: string;
  unit: string | null;
  values: (number | string | null)[];
  change: (number | null)[];
}
interface ComparedValue {
  key: string;
  /** Each run's value, its origin and who set it; a deposition's reading with its ref. */
  values: { value: number | string | null; unit: string | null; origin: string | null; by: string | null; ref?: string }[];
}

/** The artifact's output as the comparison computed it (studies/comparisons.py `_compare`). */
function comparedOf(report: ComparisonReport): { runs: ComparedRun[]; rows: ComparedRow[]; values: ComparedValue[] } {
  const o = report.artifact.output as Record<string, unknown>;
  return {
    runs: Array.isArray(o.runs) ? (o.runs as ComparedRun[]) : [],
    rows: Array.isArray(o.rows) ? (o.rows as ComparedRow[]) : [],
    values: Array.isArray(o.values) ? (o.values as ComparedValue[]) : [],
  };
}

/**
 * An output's name in words, by its key in the comparison (`price.<attribute>`, the run's price block;
 * `outputs.<key>`, a flowsheet's outputs), as the sheet names each (_RUN_LABELS,
 * core/openferment_core/engine/sheet.py; `check:state` holds the two together); the key itself for one this
 * table does not name.
 */
const OUTPUT_WORDS: Record<string, string> = {
  'price.solvedPrice': 'Solved selling price',
  'price.packagePrice': 'Product price the package holds',
  'price.IRR': 'Internal rate of return',
  'price.sales': 'Sales in a year',
  'price.material_cost': 'Material cost in a year',
  'price.utility_cost': 'Utility cost in a year',
  'price.installed_equipment_cost': 'Installed equipment cost',
  'price.TCI': 'Total capital investment',
  'price.FCI': 'Fixed capital investment',
  'price.FOC': 'Fixed operating cost in a year',
  'price.VOC': 'Variable operating cost in a year',
  'price.NPV': 'Net present value at the package’s price',
  'price.feedstockKgPerH': 'Feedstock flow',
  'outputs.mespUsdPerKg': 'Least selling price, per kg',
  'outputs.mespUsdPerGal': 'Least selling price, per gallon',
  'outputs.ethanolKgPerH': 'Ethanol product flow',
  'outputs.dryFeedKgPerH': 'Dry feedstock flow',
  'outputs.ethanolKgPerKgDryFeed': 'Ethanol yield on dry feedstock',
  'outputs.ethanolDensityKgPerGal': 'Ethanol density the package holds',
};
const outputWords = (key: string) => OUTPUT_WORDS[key] ?? key;

/** One Tornado row per output whose every later change is a number, in percent; the rest are said in the table alone. */
function changeRows(rows: ComparedRow[]): TornadoRow[] {
  return rows.flatMap((r) => {
    const later = r.change.slice(1);
    // A run that holds no number for the output leaves its row to the table, which says its change as —.
    const changes = later.filter((c): c is number => typeof c === 'number' && Number.isFinite(c));
    return later.length > 0 && changes.length === later.length ? [{ label: outputWords(r.key), values: changes.map((c) => c * 100), tag: r.unit || undefined }] : [];
  });
}

const shown = (v: number | string | null | undefined) =>
  v == null ? '—' : typeof v === 'number' ? (Math.abs(v) >= 1000 ? Math.round(v).toLocaleString('en-US') : String(Number(v.toPrecision(6)))) : v;
const pct = (c: number | null) => (c == null ? '—' : `${c >= 0 ? '+' : ''}${(c * 100).toFixed(2)} %`);

export default function ProformaComparison({ comparisonId }: { comparisonId: string }) {
  const [report, setReport] = useState<ComparisonReport | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // The project's runs rows, by id: each compared run is named from its own (`ranWhat`), as Studies names it.
  const [rows, setRows] = useState<Map<string, EngineRun>>(new Map());
  const [scenarios, setScenarios] = useState<StudyScenario[] | null>(null);
  const project = useStore((s) => s.projectId);
  const pins = useStore((s) => s.pins);

  useEffect(() => {
    const ctrl = new AbortController();
    setReport(null);
    setProblem(null);
    comparisonReport(comparisonId, ctrl.signal)
      .then(setReport)
      .catch((e: unknown) => !ctrl.signal.aborted && setProblem(problemOf(e)));
    listRuns(ctrl.signal)
      .then((list) => setRows(new Map(list.map((r) => [r.id, r]))))
      .catch(() => undefined);
    listScenarios(ctrl.signal)
      .then(setScenarios)
      .catch(() => undefined);
    return () => ctrl.abort();
  }, [comparisonId]);

  // The two records behind a comparison of two runs, and both with their reports once they are read.
  const ids = report?.comparison.runIds.length === 2 ? report.comparison.runIds : null;
  const [one, two] = (ids ?? []).map((id) => rows.get(id)?.sff?.recordId);
  const [both, setBoth] = useState<TwoRuns | null>(null);
  useEffect(() => {
    setBoth(null);
    if (!project || !ids || !one || !two) return;
    let live = true;
    Promise.all([sheetOf(project, one), sheetOf(project, two), runReport(ids[0]), runReport(ids[1])])
      .then(([base, other, baseReport, otherReport]) => live && setBoth({ base, other, baseReport, otherReport }))
      .catch(() => undefined);
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project, one, two]);
  const pin = one && two ? pinOfPair(pins, { base: one, other: two }) : null;
  const limits = useMemo(() => (both ? [...noEvidence(both), ...((l) => (l.clear ? [l.clear] : l.list))(limitsOf(both, changedInputs(both), unmatchedIn(both)))] : []), [both]);
  const openThere = () => goSheet(() => void (pin ? reopen(pin) : useSheet.getState().startCompare(one!, two!)));

  const c = report?.comparison ?? null;
  const out = report ? comparedOf(report) : null;
  // A comparison of library runs alone is `study comparison 1`; one holding another engine's run is version 2
  // (studies/comparisons.py), whose outputs each come in the unit their run's artifact states, and one whose runs
  // state an output in two or more units is version 3, a row a unit.
  const libraryOnly = report?.artifact.toolVersion === 'study comparison 1';
  const pair = out?.runs.length === 2;
  const names = pair ? ['Baseline', 'Alternative'] : (out?.runs ?? []).map((_, i) => `Run ${i + 1}`);
  const first = pair ? 'the baseline' : 'run 1';
  const nameOf = (r: ComparedRun) => {
    const run = rows.get(r.artifactId);
    return run ? titleOfRun(run, { runs: [...rows.values()], scenarios, records: null, sheet: both?.base ?? null, report: both?.baseReport ?? null, units: 'plant' }) : null;
  };
  // The outputs no later run moved take no row in the figure; the sentence under it names them.
  const changed = out ? changeRows(out.rows) : [];
  const still = changed.filter((r) => r.values.every((v) => v === 0));
  const moved = changed.filter((r) => r.values.some((v) => v !== 0));
  const rowsHead = ['Output', 'Unit', ...names, ...names.slice(1).map((n) => `${n}: change`)];
  const rowsBody = (out?.rows ?? []).map((r) => [r.key, r.unit || '—', ...r.values.map(shown), ...r.change.slice(1).map(pct)]);
  // Each row is known by its key and its unit: a key the runs state in two units is two rows.
  const rowKeys = (out?.rows ?? []).map((r) => JSON.stringify([r.key, r.unit]));
  const specOf = (key: string) => both && [both.baseReport, both.otherReport].flatMap((r) => r?.parameters?.specs ?? []).find((p) => p.key === key);
  const valuesHead = ['Value', ...names];
  const valuesBody = (out?.values ?? []).map((v) => [
    v.key,
    ...v.values.map((x) =>
      x.origin == null
        ? '— (this run holds no such value)'
        : `${shown(x.value)} ${x.unit ?? ''} (${ORIGIN_WORDS[x.origin] ?? x.origin}${x.by ? `, ${x.by}` : ''}${x.ref ? `, reading ${x.ref}` : ''})`,
    ),
  ]);

  return (
    <div data-testid="proforma-comparison" data-comparison={comparisonId}>
      <PageHeader
        eyebrow={<>comparison · <span className="normal-case font-num">{comparisonId}</span></>}
        title={c?.title ?? comparisonId}
        subtitle={
          c && (
            <span className="flex flex-wrap items-center gap-2">
              <ProvenanceBadge p={c.provenance} />
              <span>
                {c.runIds.length} runs set side by side for {c.by || 'nobody named'}, {stamp(c.at)}. Each change is reckoned from {first}.{pin && ` Kept under Pins ${whereWords(scopeOf(pin), both?.base ?? null)}.`}
              </span>
            </span>
          )
        }
        actions={
          <>
            {one && two && (
              <button type="button" className="btn btn-primary" onClick={openThere} title={pin ? `Opens as it was kept, ${whereWords(scopeOf(pin), both?.base ?? null)}` : 'Opens the two runs beside each other on the drawing'} data-testid="comparison-open">
                <GitCompareArrows size={14} aria-hidden /> Open on the sheet
              </button>
            )}
            {c && <LinkButton to={`/biorepo/artifacts/${c.artifactId}`}>Its artifact</LinkButton>}
            <LinkButton to="/proforma/studies">
              <BookOpen size={14} /> Studies
            </LinkButton>
          </>
        }
      />

      {problem && (
        <div className="mb-4">
          <Callout kind="warn">
            <span data-testid="comparison-problem">{problem}</span>
          </Callout>
        </div>
      )}

      {report && c && out && (
        <div className="space-y-4">
          <Card className="p-4" data-testid="comparison-runs">
            <h2 className="font-serif text-section-title font-semibold mb-1">The runs, in order</h2>
            <ol className="list-decimal pl-5 space-y-0.5 text-body">
              {out.runs.map((r, i) => (
                <li key={r.artifactId}>
                  <a className="font-num underline underline-offset-2 hover:text-accent" href={href(`/proforma/runs/${r.artifactId}`)}>
                    {r.artifactId.slice(0, 6)}
                  </a>{' '}
                  {nameOf(r) && <span className="font-medium">{nameOf(r)}, </span>}
                  {rows.get(r.artifactId) ? ranWhat(rows.get(r.artifactId)!) : `${r.plant ?? 'a run'}${r.configuration ? ` (${r.configuration})` : ''}`}
                  {rows.get(r.artifactId) && rows.get(r.artifactId)!.engine !== 'biosteam' ? ` on ${rows.get(r.artifactId)!.engine}` : ''}, {r.provenance}
                  {pair && <span className="text-ink-soft">, the {names[i].toLowerCase()}</span>}
                </li>
              ))}
            </ol>
            {limits.length > 0 && (
              <div className="mt-3 pt-3 border-t border-line" data-testid="comparison-limits">
                <h3 className="font-medium mb-1">What limits this comparison</h3>
                {limits.map((w) => (
                  <p key={w} className="text-body">
                    {w}
                  </p>
                ))}
              </div>
            )}
          </Card>

          <Tornado
            title={pair ? 'How far does the alternative move each output from the baseline?' : 'How far does each run move each output from the first?'}
            drawn={`One row per output that moved, every later change a number, sorted by how far it moved; each bar is ${pair ? 'the alternative’s' : 'a later run’s'} change from ${first}.`}
            series={names.slice(1)}
            unit={`% from ${first}`}
            rows={moved}
            provenance={c.provenance}
            csvName={`comparison-${c.id}-changes`}
            empty={{
              what: changed.length ? `no later run moved an output from ${first}.` : 'each output here is a number in some of these runs alone.',
              where: 'A bar is drawn for an output every run answers with a number; the table below holds every number, run by run.',
            }}
            notes={[
              'Every change is the comparison artifact’s own, relative to the first run’s value; the browser divides nothing.',
              ...(still.length ? [`${still.length} of these outputs did not move: ${still.map((r) => r.label).join(', ')}.`] : []),
            ]}
          />

          <Card className="p-4" data-testid="comparison-rows">
            <div className="flex flex-wrap items-start justify-between gap-2 mb-1">
              <h2 className="font-serif text-section-title font-semibold">Every number, run by run</h2>
              <button className="chip" onClick={() => exportCSV(`comparison-${c.id}-rows.csv`, rowsHead, rowsBody)}>
                <Download size={12} aria-hidden /> CSV
              </button>
            </div>
            <p className="text-caption text-ink-soft mb-2" data-testid="comparison-rows-units">
              {libraryOnly
                ? 'The price block in BioSTEAM’s TEA units and a flowsheet’s outputs in theirs, read from each run’s artifact.'
                : 'Each output in the unit its run’s artifact states, a library run’s price block in BioSTEAM’s TEA units, read from each run’s artifact.'}
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-caption">
                <thead>
                  <tr className="border-b border-line text-ink-soft">
                    {rowsHead.map((h, i) => (
                      <th key={h} className={i < 2 ? 'text-left py-1 pr-2 font-medium' : 'text-right py-1 px-1.5 font-medium'}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rowsBody.map((r, i) => (
                    <tr key={rowKeys[i]} className="border-b border-line/50" data-testid="comparison-row">
                      {r.map((cell, j) => (
                        <td key={j} className={j < 2 ? 'py-1 pr-2 font-num' : 'py-1 px-1.5 text-right font-num'}>
                          {j === 0 && outputWords(cell) !== cell && <span className="font-sans">{outputWords(cell)} </span>}
                          {j === 0 && outputWords(cell) !== cell ? <span className="text-ink-soft">{cell}</span> : cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="p-4" data-testid="comparison-values">
            <div className="flex flex-wrap items-start justify-between gap-2 mb-1">
              <h2 className="font-serif text-section-title font-semibold">The values the runs set</h2>
              {valuesBody.length > 0 && (
                <button className="chip" onClick={() => exportCSV(`comparison-${c.id}-values.csv`, valuesHead, valuesBody)}>
                  <Download size={12} aria-hidden /> CSV
                </button>
              )}
            </div>
            {valuesBody.length ? (
              <>
                <p className="text-caption text-ink-soft mb-2">Each value any run set for itself, each run&rsquo;s with its origin. A library run that set none ran on the library&rsquo;s default, and a dash marks a run that holds no such value.</p>
                <div className="overflow-x-auto">
                  <table className="w-full text-caption">
                    <thead>
                      <tr className="border-b border-line text-ink-soft">
                        {valuesHead.map((h) => (
                          <th key={h} className="text-left py-1 pr-2 font-medium">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {valuesBody.map((r, i) => {
                        // Named and written as the sheet writes it, with the recorded words on hover.
                        const spec = specOf(r[0]);
                        const as = spec && { ...spec, written: writtenIn(spec, both!.base) };
                        return (
                          <tr key={r[0]} className="border-b border-line/50 align-top" data-testid="comparison-value">
                            {r.map((cell, j) => {
                              const x = j ? out!.values[i].values[j - 1] : null;
                              return (
                                <td key={j} className="py-1 pr-2 font-num" title={as ? cell : undefined}>
                                  {!as || (x && x.origin == null) ? cell : !x ? <span className="font-sans">{inputName(as.key, as.label, both!.base)}</span> : `${inputWords(x.value, as, 'plant')} (${ORIGIN_WORDS[x.origin!] ?? x.origin}${x.by ? `, ${x.by}` : ''}${x.ref ? `, reading ${x.ref}` : ''})`}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <p className="text-body text-ink-soft">Every run here ran on the library&rsquo;s own defaults: none set a value of its own.</p>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
