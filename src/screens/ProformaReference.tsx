// A library plant's page: /proforma/reference/:plant.
//
// One plant of the library shelf, run whole by BioSTEAM on its package's own values in the configuration a run of it
// takes when it names none. It reads, and never types:
//
//   GET  /api/library                     the plant's entry: its title, its package test, its default configuration,
//                                         the changes it needs to build here
//   GET  /api/runs?engine=biosteam        the project's runs: the plant's newest run on its package's own values
//   GET  /api/runs/{id}                   that run's report
//   GET  /api/library/{plant}/regression  the package test's values, before a run
//   POST /api/library/{plant}/run         the run, in the person's name
//
// The price is the one the run's TEA solves at the package's rate of return. "Comparison with package test values" sets
// each value of the package's test alongside what this run measured, from the artifact's `checks` (or, before a run,
// the service's `regression`). Then the sections the run's page shows, over the library run read as one case
// (`runViewOfRun`). A change this installation makes so the package builds (the plant's `compat`) is listed.
import { useEffect, useState } from 'react';
import { BookOpen, Download, Play } from 'lucide-react';
import type { PackageRegression, RegressionCheck } from '@/lib/proforma';
import type { EngineRun, RunReport as EngineRunReport } from '@/lib/studies';
import { href } from '@/router';
import { askName } from '@/lib/askName';
import { fmt } from '@/engine/units';
import { exportCSV } from '@/lib/csv';
import { plantTitle, runnable, usePlantNames, type LibraryPlant, type LibraryShelf } from '@/lib/library';
import { PageHeader, Card, Button, Callout, LinkButton } from '@/components/ui';
import { ProvenanceBadge, Tick } from '@/components/Provenance';
import {
  ProformaDown,
  libraryPrice,
  libraryRegression,
  packageChecks,
  referenceRunOf,
  regressionRows,
  regressionTable,
  runViewOfRun,
} from '@/lib/proforma';
import { StudiesRefused, libraryShelf, listRuns, runPlant, runReport } from '@/lib/studies';
import { PackageTestTable, RunReport } from '@/screens/ProformaBiosteam';
import { runLabel } from '@/workspace/runNames';

const problemOf = (e: unknown) => (e instanceof ProformaDown ? `${e.message} ${e.remedy ?? ''}`.trim() : e instanceof Error ? e.message : String(e));

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

// ── Held to its package's own test ──────────────────────────────────────

function RegressionCard({
  regression,
  checks,
  ran,
  plant,
}: {
  regression: PackageRegression | null;
  checks: RegressionCheck[];
  ran: boolean;
  plant: string;
}) {
  const rows = regressionRows(regression, checks, ran);
  const t = regressionTable(rows);
  const within = rows.filter((r) => r.within === true).length;
  return (
    <Card className="p-4" data-testid="regression-table">
      <div className="flex flex-wrap items-start justify-between gap-2 mb-1">
        <h2 className="font-serif text-section-title font-semibold">Comparison with package test values</h2>
        {rows.length > 0 && (
          <button className="chip" data-testid="csv-regression" onClick={() => exportCSV(`${plant}-package-test.csv`, t.headers, t.rows)}>
            <Download size={12} aria-hidden /> CSV
          </button>
        )}
      </div>
      <p className="text-caption text-ink-soft mb-2">
        {regression
          ? 'Expected values come from the package’s own test. Each run value is compared using the test’s relative tolerance.'
          : 'The installed package has no test for this plant.'}
      </p>
      {ran && rows.length > 0 && (
        <p className="text-body mb-2" data-testid="regression-summary">
          {within} of {rows.length} values are within the package&rsquo;s tolerance.
        </p>
      )}
      {!ran && rows.length > 0 && <p className="text-body mb-2">Run the plant to compare its values with the package test.</p>}
      {rows.length > 0 && <PackageTestTable rows={rows} />}
    </Card>
  );
}

// ── the page ────────────────────────────────────────────────────────────

export default function ProformaReference({ plantId }: { plantId: string }) {
  const [shelf, setShelf] = useState<LibraryShelf | null>(null);
  // Whether the shelf answered, either way: the plant's default configuration waits on it.
  const [shelfAsked, setShelfAsked] = useState(false);
  const [report, setReport] = useState<EngineRunReport | null>(null);
  // The project's runs: undefined until they answer, null when they could not be read.
  const [runs, setRuns] = useState<EngineRun[] | null | undefined>(undefined);
  const [regression, setRegression] = useState<PackageRegression | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  usePlantNames();

  useEffect(() => {
    const ctrl = new AbortController();
    setShelf(null);
    setShelfAsked(false);
    setReport(null);
    setRuns(undefined);
    setRegression(null);
    setProblem(null);
    const said = (e: unknown) => !ctrl.signal.aborted && setProblem(problemOf(e));
    // The package test's values are asked for once the shelf names the plant.
    libraryShelf(ctrl.signal)
      .then((sh) => {
        if (ctrl.signal.aborted) return;
        setShelf(sh);
        if (sh.plants?.some((p) => p.id === plantId))
          libraryRegression(plantId, ctrl.signal).then(setRegression, () => !ctrl.signal.aborted && setRegression(null));
      }, said)
      .finally(() => !ctrl.signal.aborted && setShelfAsked(true));
    listRuns(ctrl.signal, 'biosteam').then(
      (rs) => !ctrl.signal.aborted && setRuns(rs),
      (e: unknown) => {
        if (ctrl.signal.aborted) return;
        setRuns(null);
        said(e);
      },
    );
    return () => ctrl.abort();
  }, [plantId]);

  const plant: LibraryPlant | null = shelf?.plants?.find((p) => p.id === plantId) ?? null;
  // The configuration a run of the plant takes when it names none: its default, as the library interface runs it.
  const configuration = plant ? (runnable(plant).configurations[0] ?? null) : null;
  const chosen = runs && shelfAsked ? referenceRunOf(plantId, runs, configuration) : null;
  useEffect(() => {
    if (!chosen) return;
    const ctrl = new AbortController();
    runReport(chosen.id, ctrl.signal).then(
      (r) => !ctrl.signal.aborted && setReport(r),
      (e: unknown) => !ctrl.signal.aborted && setProblem(problemOf(e)),
    );
    return () => ctrl.abort();
  }, [chosen?.id]);
  // The project's runs answered (with the plant's reference run or none), and the shelf named its configuration.
  const asked = runs !== undefined && runs !== null && shelfAsked && (!chosen || report !== null);

  useEffect(() => {
    if (!busy) return;
    const t0 = Date.now();
    setElapsed(0);
    const tick = window.setInterval(() => setElapsed(Math.round((Date.now() - t0) / 1000)), 1000);
    return () => window.clearInterval(tick);
  }, [busy]);

  const run = async () => {
    const by = await askName();
    if (!by) return;
    setBusy(true);
    setProblem(null);
    runPlant(plantId, null, by)
      .then((r) => {
        setReport(r);
      })
      .catch((e: unknown) => setProblem(e instanceof StudiesRefused ? `The engine rejected this run: ${e.message}` : problemOf(e)))
      .finally(() => setBusy(false));
  };

  // A plant the shelf does not hold: the page claims nothing about it and offers no run.
  const missing = shelf !== null && plant === null;
  const art = report?.run.status === 'done' ? (report.artifact ?? null) : null;
  const view = art ? runViewOfRun(art) : null;
  const checks = packageChecks(art);
  const price = art ? libraryPrice(art.output) : null;
  const o = (art?.output ?? {}) as Record<string, unknown>;
  const irr = num((o.price as Record<string, unknown> | undefined)?.IRR) ?? num(view?.tables.tea?.IRR);
  // The installed packages whose version moved since the run was made: running the plant again computes it on these.
  const moved = !art || !shelf
    ? []
    : [shelf.package, shelf.simulator, shelf.thermosteam].filter((p) => {
        const [name, version] = p.split(' ');
        const ran = report?.run.versions[name];
        return ran !== undefined && ran !== version;
      });
  const shownRegression = regression ?? ((o.regression as PackageRegression | undefined) || null);

  return (
    <div data-testid="proforma-reference" data-plant={plantId}>
      <PageHeader
        title={plant ? plantTitle(plant) : missing ? 'Plant not found' : 'Plant'}
        subtitle={
          plant &&
          (plant.kind === 'flowsheet'
            ? 'openFerment’s flowsheet, composed from BioSTEAM’s biorefineries package and run with its default values.'
            : 'A published plant model from BioSTEAM’s biorefineries package, run with its default values.')
        }
        actions={
          <LinkButton to="/proforma">
            <BookOpen size={14} /> Proforma
          </LinkButton>
        }
      />

      {(problem || missing) && (
        <div className="mb-4">
          <Callout kind="warn">
            <span data-testid="reference-problem">{missing ? 'The library has no plant at this address.' : problem}</span>
            {missing && (
              <span className="block mt-1">
                The installed plants are listed in{' '}
                <a className="text-accent hover:underline" href={href('/proforma')}>
                  Proforma
                </a>
                .
              </span>
            )}
          </Callout>
        </div>
      )}
      {missing ? null : (
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-4 text-caption text-ink-soft" data-testid="reference-meta">
            {configuration && (
              <span data-testid="reference-configuration">
                Default configuration: <span className="font-num text-ink">{configuration}</span>
              </span>
            )}
            {art ? (
              <span className="inline-flex items-center gap-1" data-testid="reference-provenance">
                Provenance: <ProvenanceBadge p={art.provenance} />
              </span>
            ) : null}
          </div>

          <div className="space-y-4">
            <Card className="p-4 space-y-3" data-testid="reference-run-card">
              {(!art || moved.length > 0) && (
                <div className="flex flex-wrap items-center gap-3">
                  <Button variant="primary" onClick={run} disabled={busy || !shelf || (!asked && runs !== null)} data-testid="reference-run">
                    <Play size={14} /> {busy ? 'Running…' : art ? 'Run again' : 'Run'}
                  </Button>
                  <span className="text-caption text-ink-soft" data-testid="reference-status">
                    {busy ? (
                      <>
                        Running for <span className="font-num">{elapsed}</span> s. The first run takes a minute or two while the simulator starts.
                      </>
                    ) : (
                      moved.length > 0 && `The run below used other versions. Installed now: ${moved.join(', ')}.`
                    )}
                  </span>
                </div>
              )}
              {runs === null && !art && (
                <p className="text-body text-signal-warn" data-testid="reference-runs-unread">
                  Runs could not be loaded.
                </p>
              )}
              {asked && !art && !busy && (
                <p className="text-body" data-testid="reference-not-run">
                  This plant has no runs in this project.
                </p>
              )}
              {report && art && (
                <div data-testid="reference-result">
                  {price ? (
                    <Tick p={art.provenance}>
                      <div className="text-caption uppercase tracking-wide text-ink-soft">Price</div>
                      <div className="font-num text-display leading-none" data-testid="reference-price">
                        {fmt(price.value, 4)}
                      </div>
                      <div className="text-caption text-ink-soft mt-1">
                        {price.basis}; {price.reads}.
                        {irr != null && (
                          <>
                            {' '}
                            Internal rate of return used in the TEA: <span className="font-num">{fmt(irr, 4)}</span>.
                          </>
                        )}
                      </div>
                    </Tick>
                  ) : (
                    <p className="text-body text-ink-soft">Price unavailable. The plant may have no cost model (TEA), or the cost model may not have solved.</p>
                  )}
                  <p className="text-caption text-ink-soft mt-2">
                    <a className="hover:text-accent underline underline-offset-2" href={href(`/proforma/runs/${report.run.id}`)} data-testid="reference-run-page">
                      {runLabel(report.run)}
                    </a>
                    , run by {report.run.by}
                    {art.durationMs > 0 && (
                      <>
                        {' '}
                        in <span className="font-num">{fmt(art.durationMs / 1000, 1)}</span> s
                      </>
                    )}
                    {view?.tables.tablesSource && <>. Tables from {view.tables.tablesSource}</>}
                    . Open the run for its flowsheet and parameters.
                  </p>
                </div>
              )}
            </Card>

            {(plant?.compat ?? []).map((c) => (
              <Card key={c.change} className="p-4" data-testid="compatibility">
                <h2 className="font-serif text-section-title font-semibold mb-1">Changes made so the package runs in this installation</h2>
                <p className="text-body">
                  <span className="font-num">{c.change}</span>
                </p>
                <p className="text-caption text-ink-soft mt-1">{c.why}</p>
                <p className="text-caption text-ink-soft mt-1">Each run records this as a convention.</p>
              </Card>
            ))}

            <RegressionCard regression={shownRegression} checks={checks} ran={!!art} plant={plantId} />

            {view && (
              <RunReport view={view} priceBasis={price ? price.basis : 'USD per kg of product'} labels={{}} unitLabels={{}} scenarioId="" csvName={plantId} oneCase />
            )}
          </div>
        </>
      )}
    </div>
  );
}
