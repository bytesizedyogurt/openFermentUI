// A comparison's page: /proforma/comparisons/:id.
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
//                origin, the library's default where a library run set none; a dash marks a run that has no
//                such value (a comparison that has a run of another engine, `study comparison 2`).
//
// Two runs that each have a drawing are read as the sheet reads them as well:
// their inputs by the names and in the units it writes, what limits a
// conclusion from them, and the way back to them there, on the loop, the lens
// and the selection their pin holds.
import { useEffect, useMemo, useState } from 'react';
import { BookOpen, Download, GitCompareArrows } from 'lucide-react';
import { useStore } from '@/store';
import type { ComparisonReport, EngineInfo, EngineRun, StudyScenario } from '@/lib/studies';
import { href } from '@/router';
import { comparedOf, pct, shown, type ComparedRow, type ComparedRun, type ComparedValue } from '@/lib/comparisons';
import { exportCSV } from '@/lib/csv';
import { stamp } from '@/lib/proforma';
import { StudiesDown, comparisonReport, listEngines, listRuns, listScenarios, missingWords, outputName, runReport } from '@/lib/studies';
import { usePlantNames } from '@/lib/library';
import { Callout, Card, LinkButton, PageHeader } from '@/components/ui';
import { ProvenanceBadge } from '@/components/Provenance';
import { Tornado, type TornadoRow } from '@/components/figures';
import { goSheet } from '@/components/Shell';
import { ORIGIN_WORDS } from '@/screens/ProformaRun';
import { NamesUnread, useInputNames } from '@/screens/ProformaStudies';
import { RecheckUnread, SourceChanged } from '@/screens/ResultsToRecheck';
import { limitsOf, noEvidence, unmatchedIn } from '@/workspace/compare';
import { prettyUnit } from '@/workspace/format';
import { inputName, inputWords, writtenIn } from '@/workspace/inputs';
import { pinOfPair, reopen, scopeOf, whereWords } from '@/workspace/keepPin';
import { comparedName } from '@/workspace/runNames';
import { changedInputs, sheetOf, useSheet, type TwoRuns } from '@/workspace/state';

const problemOf = (e: unknown) => (e instanceof StudiesDown ? `${e.message} ${e.remedy ?? ''}`.trim() : e instanceof Error ? e.message : String(e));

/** One Tornado row per output whose every later change is a number, in percent; the rest are said in the table only. */
function changeRows(rows: ComparedRow[]): TornadoRow[] {
  return rows.flatMap((r) => {
    const later = r.change.slice(1);
    // A run that has no number for the output leaves its row to the table, which says its change as —.
    const changes = later.filter((c): c is number => typeof c === 'number' && Number.isFinite(c));
    return later.length > 0 && changes.length === later.length ? [{ label: outputName(r.key), values: changes.map((c) => c * 100), tag: r.unit ? prettyUnit(r.unit) : undefined }] : [];
  });
}

export default function ProformaComparison({ comparisonId }: { comparisonId: string }) {
  const [report, setReport] = useState<ComparisonReport | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // The project's runs rows, by id: each compared run is labelled from its own, as All runs labels it.
  const [rows, setRows] = useState<Map<string, EngineRun>>(new Map());
  const [scenarios, setScenarios] = useState<StudyScenario[] | null>(null);
  // The engines' titles for their configurations: a fermOS configuration is an artifact's id.
  const [engines, setEngines] = useState<EngineInfo[]>([]);
  const project = useStore((s) => s.projectId);
  const pins = useStore((s) => s.pins);
  // The run's names read these, so the page is drawn again when they arrive.
  useStore((s) => s.scenarios);
  const plantNamed = usePlantNames();

  useEffect(() => {
    const ctrl = new AbortController();
    setReport(null);
    setProblem(null);
    comparisonReport(comparisonId, ctrl.signal)
      .then(setReport)
      .catch((e: unknown) => !ctrl.signal.aborted && setProblem(missingWords(e, 'comparison') ?? problemOf(e)));
    listRuns(ctrl.signal)
      .then((list) => setRows(new Map(list.map((r) => [r.id, r]))))
      .catch(() => undefined);
    listScenarios(ctrl.signal)
      .then(setScenarios)
      .catch(() => undefined);
    listEngines(ctrl.signal).then(setEngines, () => undefined);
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
  const runIds = report?.comparison.runIds ?? [];
  const inputNames = useInputNames(runIds.flatMap((id) => rows.get(id) ?? []));
  const specOf = (key: string) => both && [both.baseReport, both.otherReport].flatMap((r) => r?.parameters?.specs ?? []).find((p) => p.key === key);
  // Named as the open sheet writes the baseline's inputs, else as the run's own page does.
  const inputSaid = (key: string, id?: string) => {
    const spec = both?.baseReport?.parameters?.specs.find((p) => p.key === key);
    return spec ? inputName(spec.key, spec.label, both!.base) : inputNames.name(key, id ? [id, ...runIds] : runIds);
  };

  const c = report?.comparison ?? null;
  const out = report ? comparedOf(report.artifact.output) : null;
  const pair = out?.runs.length === 2;
  const names = pair ? ['Baseline', 'Alternative'] : (out?.runs ?? []).map((_, i) => `Run ${i + 1}`);
  const first = pair ? 'the baseline' : 'run 1';
  // A run is named by its scenario, and one of no scenario by the values it set.
  const labelOf = (r: ComparedRun) => {
    const run = rows.get(r.artifactId);
    if (!run) return `${r.plant ? plantNamed(r.plant) : 'Run'}${r.configuration ? ` (${r.configuration})` : ''}`;
    return comparedName(
      run,
      { runs: [...rows.values()], scenarios, records: null, sheet: null, report: null, units: 'plant' },
      (key) => inputSaid(key, run.id),
      engines.find((e) => e.name === run.engine)?.things?.find((t) => t.id === run.plant)?.configurationTitles,
    );
  };
  // The outputs no later run moved take no row in the figure; the sentence under it names them.
  const changed = out ? changeRows(out.rows) : [];
  const still = changed.filter((r) => r.values.every((v) => v === 0));
  const moved = changed.filter((r) => r.values.some((v) => v !== 0));
  const rowsHead = ['Output', 'Unit', ...names, ...names.slice(1).map((n) => `${n}: change`)];
  // The selling price is listed first, the other outputs in the artifact's order.
  const listed = [...(out?.rows ?? [])].sort((a, b) => Number(b.key === 'price.solvedPrice') - Number(a.key === 'price.solvedPrice'));
  const rowsBody = listed.map((r) => [r.key, r.unit || '—', ...r.values.map(shown), ...r.change.slice(1).map(pct)]);
  // Each row is known by its key and its unit: a key the runs state in two units is two rows.
  const rowKeys = listed.map((r) => JSON.stringify([r.key, r.unit]));
  const valuesHead = ['Value', ...names];
  // A run with no such input has no origin for it, or, among plant runs alone, a library default of nothing.
  const without = (key: string, x: ComparedValue['values'][number], i: number) =>
    x.origin == null || (x.value == null && inputNames.lacks(key, out!.runs[i].artifactId));
  const valuesBody = (out?.values ?? []).map((v) => [
    v.key,
    ...v.values.map((x, i) =>
      without(v.key, x, i)
        ? '— (no such input in this run)'
        : `${shown(x.value)} ${x.unit ?? ''} (${ORIGIN_WORDS[x.origin!] ?? x.origin}${x.by ? `, ${x.by}` : ''}${x.ref ? `, reading ${x.ref}` : ''})`,
    ),
  ]);
  // On the page a value stands without the reading's id, which the file keeps.
  const wordsOf = (x: ComparedValue['values'][number], value: string) => `${value} (${ORIGIN_WORDS[x.origin ?? ''] ?? x.origin}${x.by ? `, ${x.by}` : ''})`;

  return (
    <div data-testid="proforma-comparison" data-comparison={comparisonId}>
      <PageHeader
        title={c?.title ?? (problem ? 'Comparison unavailable' : 'Comparison')}
        subtitle={
          c && (
            <span className="flex flex-wrap items-center gap-2">
              <ProvenanceBadge p={c.provenance} />
              <span>
                {c.runIds.length} runs. Created by {c.by || 'name not recorded'}, {stamp(c.at)}. Changes are relative to {first}.{pin && ` Saved in Pins ${whereWords(scopeOf(pin), both?.base ?? null)}.`}
              </span>
            </span>
          )
        }
        actions={
          <>
            {one && two && (
              <button type="button" className="btn btn-primary" onClick={openThere} title={pin ? `Opens the saved view, ${whereWords(scopeOf(pin), both?.base ?? null)}` : 'Opens the two runs side by side on the flowsheet'} data-testid="comparison-open">
                <GitCompareArrows size={14} aria-hidden /> Open flowsheet
              </button>
            )}
            {c && <LinkButton to={`/biorepo/artifacts/${c.artifactId}`}>Open computed result</LinkButton>}
            <LinkButton to="/proforma/studies/comparisons">Comparisons</LinkButton>
            <LinkButton to="/proforma/studies">
              <BookOpen size={14} /> All runs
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
      <RecheckUnread />
      <NamesUnread names={inputNames} />

      {report && c && out && (
        <div className="space-y-4">
          <Card className="p-4" data-testid="comparison-runs">
            <h2 className="text-section-title font-semibold mb-1">Runs in this comparison</h2>
            <ol className="list-decimal pl-5 space-y-0.5 text-body [overflow-wrap:anywhere]">
              {out.runs.map((r, i) => (
                <li key={r.artifactId}>
                  <a className="underline underline-offset-2 hover:text-accent" href={href(`/proforma/runs/${r.artifactId}`)}>
                    {labelOf(r)}
                  </a>
                  , {r.provenance}
                  {pair && <span className="text-ink-soft">, the {names[i].toLowerCase()}</span>}
                  {rows.has(r.artifactId) && (
                    <div>
                      <SourceChanged runId={r.artifactId} at={rows.get(r.artifactId)!.at} />
                    </div>
                  )}
                </li>
              ))}
            </ol>
            {limits.length > 0 && (
              <div className="mt-3 pt-3 border-t border-line" data-testid="comparison-limits">
                <h3 className="font-medium mb-1">Limitations of this comparison</h3>
                {limits.map((w) => (
                  <p key={w} className="text-body">
                    {w}
                  </p>
                ))}
              </div>
            )}
          </Card>

          <Tornado
            title={pair ? 'Change in each output from the baseline' : 'Change in each output from run 1'}
            drawn={`Outputs that ${changed.length < out.rows.length ? 'have a value in every run and changed' : 'changed'}, sorted by size of change. Bars show the change from ${first}.`}
            series={names.slice(1)}
            unit={`% from ${first}`}
            rows={moved}
            provenance={c.provenance}
            csvName={`comparison-${c.id}-changes`}
            empty={{
              what: changed.length ? `no output changed from ${first}.` : 'some runs have no value for these outputs.',
              where: 'Bars appear only for outputs that have a value in every run. See the table below for all values.',
            }}
            notes={still.length ? [`${still.length} output${still.length === 1 ? '' : 's'} did not change: ${still.map((r) => r.label).join(', ')}.`] : undefined}
          />

          <Card className="p-4" data-testid="comparison-rows">
            <div className="flex flex-wrap items-start justify-between gap-2 mb-1">
              <h2 className="text-section-title font-semibold">Values by run</h2>
              <button className="chip" onClick={() => exportCSV(`comparison-${c.id}-rows.csv`, rowsHead, rowsBody)}>
                <Download size={12} aria-hidden /> CSV
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-caption">
                <thead>
                  <tr className="border-b border-line text-ink-soft">
                    {rowsHead.map((h, i) => (
                      <th key={h} className={i === 0 ? 'text-left py-1 pr-2 font-medium sticky left-0 bg-surface-1 min-w-[14rem]' : i === 1 ? 'text-left py-1 pr-2 font-medium' : 'text-right py-1 px-1.5 font-medium'}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rowsBody.map((r, i) => (
                    <tr key={rowKeys[i]} className="border-b border-line/50" data-testid="comparison-row">
                      {r.map((cell, j) => (
                        <td key={j} className={j === 0 ? 'py-1 pr-2 sticky left-0 bg-surface-1' : j === 1 ? 'py-1 pr-2 font-num' : 'py-1 px-1.5 text-right font-num whitespace-nowrap'} title={j === 0 ? cell : undefined}>
                          {j === 0 ? outputName(cell) : j === 1 ? prettyUnit(cell) : cell}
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
              <h2 className="text-section-title font-semibold">Inputs changed from defaults</h2>
              {valuesBody.length > 0 && (
                <button className="chip" onClick={() => exportCSV(`comparison-${c.id}-values.csv`, valuesHead, valuesBody)}>
                  <Download size={12} aria-hidden /> CSV
                </button>
              )}
            </div>
            {valuesBody.length ? (
              <>
                <p className="text-caption text-ink-soft mb-2">Values that differ from the library default in at least one run. A dash means the run has no such input.</p>
                <div className="overflow-x-auto">
                  <table className="w-full text-caption">
                    <thead>
                      <tr className="border-b border-line text-ink-soft">
                        {['Input', ...names].map((h) => (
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
                                <td key={j} className={x ? 'py-1 pr-2 font-num' : 'py-1 pr-2'} title={cell}>
                                  {!x ? inputSaid(cell) : without(r[0], x, j - 1) ? '—' : wordsOf(x, inputWords(x.value, as ?? { key: r[0], unit: x.unit ?? '' }, 'plant'))}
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
              <p className="text-body text-ink-soft">All of these runs used the library&rsquo;s default values.</p>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
