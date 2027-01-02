// Results to recheck (/proforma/studies/recheck): the records corrected or rejected after a result used them
// (lib/recheck.ts), one row for each record and value used, in the service's order: rejected records first, then by
// size of change. `SourceChanged` is the mark the same list puts on a run.
import { useEffect, useRef, useState } from 'react';
import { useStore } from '@/store';
import { href } from '@/router';
import { fieldName } from '@/data/ontology';
import { pct } from '@/lib/comparisons';
import { usePlantNames } from '@/lib/library';
import { useRecheck, type RecheckRow } from '@/lib/recheck';
import {
  StudiesDown,
  listComparisons,
  listEngines,
  listRuns,
  listScenarios,
  type EngineInfo,
  type EngineRun,
  type StudyComparison,
  type StudyScenario,
} from '@/lib/studies';
import { prettyUnit, show, showChange, words } from '@/workspace/format';
import { runLabel } from '@/workspace/runNames';
import { Button, Callout, PageHeader, StateBlock } from '@/components/ui';
import { CitationChip } from '@/components/Chip';
import { DataTable, type Column } from '@/components/DataTable';
import { OwnerTabs } from '@/components/OwnerTabs';
import { STUDIES_TABS } from '@/data/tabs';

const ADDRESS = '/proforma/studies/recheck';
/** The links a cell shows before the rest are asked for. */
const LINKS_SHOWN = 3;

const link = 'underline underline-offset-2 hover:text-accent';

/** The mark on a run made before a record it used was corrected or rejected. */
export function SourceChanged({ runId, at }: { runId: string; at: string }) {
  const change = useRecheck().sourceOf(runId, at);
  if (!change) return null;
  return (
    <a className="text-signal-warn underline underline-offset-2" href={href(ADDRESS)} data-testid="source-changed">
      A source was {change} after this run
    </a>
  );
}

/** On a page that marks changed sources: without the list, no mark is drawn. */
export function RecheckUnread() {
  const { state, retry } = useRecheck();
  if (state !== 'failed') return null;
  return (
    <div className="mb-4">
      <Callout kind="warn">
        The recheck list did not load, so changed sources are not marked.{' '}
        <Button size="sm" onClick={retry}>
          Try again
        </Button>
      </Callout>
    </div>
  );
}

interface Linked {
  id: string;
  to: string;
  label: string;
  note?: string;
}

/** A name with no spaces breaks inside its column, which keeps a width it can be read in. */
const NARROW = 'min-w-[6rem] text-caption [overflow-wrap:anywhere]';

/**
 * A cell's links. `noun` names what they open and `of` the row, for the name of the button that opens the rest.
 * `clamp` keeps each link to two lines, the whole of it in its tooltip.
 */
function Links({ items, noun, of, clamp }: { items: Linked[]; noun: string; of: string; clamp?: boolean }) {
  const [all, setAll] = useState(false);
  // The button leaves the page once pressed, so the first link it opened takes the focus.
  const opened = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (all) opened.current?.focus();
  }, [all]);
  if (items.length === 0) return 'None';
  const more = all ? 0 : items.length - LINKS_SHOWN;
  return (
    <ul className={`space-y-1 ${NARROW}`}>
      {(more > 0 ? items.slice(0, LINKS_SHOWN) : items).map(({ id, to, label, note }, i) => (
        <li key={id}>
          <a ref={i === LINKS_SHOWN ? opened : undefined} className={clamp ? `${link} line-clamp-2` : link} href={href(to)} title={clamp ? label : undefined}>
            {label}
          </a>
          {note && <span className="text-ink-soft"> · {note}</span>}
        </li>
      ))}
      {more > 0 && (
        <li>
          <button className={link} aria-label={`${more} more ${noun}${more === 1 ? '' : 's'}, ${of}`} onClick={() => setAll(true)}>
            {more} more
          </button>
        </li>
      )}
    </ul>
  );
}

/** The value the results used and the record's value now, each in its unit. */
function values({ used, usedUnit, now, unit, rejected }: RecheckRow): { used: string; now: string } {
  const at = (v: number | string, u: string, figures: number) => words(typeof v === 'number' ? show(v, u, 'plant', figures) : { text: v, unit: prettyUnit(u) });
  // Six figures where four would write two different values alike.
  const figures = used !== null && now !== null && at(used, usedUnit, 4) === at(now, unit, 4) ? 6 : 4;
  return {
    used: used === null ? 'Not stored' : at(used, usedUnit, figures),
    now: rejected ? 'Rejected' : now === null ? 'Not stored' : at(now, unit, figures),
  };
}

/** The relative change, a temperature's difference, or why there is neither. */
function changeWords({ change, difference, reason, used, unit, rejected }: RecheckRow): string {
  if (rejected) return 'No value now';
  if (change !== null) return pct(change);
  if (difference !== null) return words(showChange(difference, unit, 'plant', typeof used === 'number' ? used : undefined));
  return reason ?? '';
}

function columnsFor(nameOf: (runId: string) => string, titleOf: (comparisonId: string) => string): Column<RecheckRow>[] {
  const runs = (r: RecheckRow): Linked[] => r.runs.map((id) => ({ id, to: `/proforma/runs/${id}`, label: nameOf(id) }));
  const comparisons = (r: RecheckRow): Linked[] => r.comparisons.map((id) => ({ id, to: `/proforma/comparisons/${id}`, label: titleOf(id) }));
  const runbooks = (r: RecheckRow): Linked[] =>
    r.runbooks.map(({ id, title, lockedAt }) => ({ id, to: `/runbooks/${id}`, label: title, note: lockedAt ? 'Locked' : undefined }));
  const labels = (items: Linked[]) => items.map((i) => i.label).join('; ');
  // Two records may share a field's name, so the value used is named too.
  const rowName = (r: RecheckRow) => (r.used === null ? fieldName(r.field) : `${fieldName(r.field)} ${values(r).used}`);
  // The service's order stands, so no column sorts.
  const column = (key: string, header: string, width: string, value: Column<RecheckRow>['value'], render: Column<RecheckRow>['render']) => ({
    key,
    header,
    width,
    value,
    render,
    sortable: false,
  });
  return [
    column('record', 'Record', '15%', (r) => fieldName(r.field), (r) => (
      <div>
        <div>{fieldName(r.field)}</div>
        <CitationChip recordId={r.recordId} paperId={r.documentId} />
      </div>
    )),
    column('used', 'Value the result used', '11%', (r) => values(r).used, (r) => <span className="font-num">{values(r).used}</span>),
    column('now', 'Value now', '14%', (r) => values(r).now, (r) =>
      r.rejected ? (
        <div>
          <div>Rejected</div>
          <div className={`text-ink-soft ${NARROW}`}>{r.rejectReason ?? 'No reason recorded'}</div>
          <div className={`text-ink-soft ${NARROW}`}>{r.reviewer ? `by ${r.reviewer}` : 'Reviewer not recorded'}</div>
        </div>
      ) : (
        <span className="font-num">{values(r).now}</span>
      ),
    ),
    column('change', 'Change', '12%', changeWords, (r) => <span className={r.change !== null || r.difference !== null ? 'font-num' : undefined}>{changeWords(r)}</span>),
    column('runs', 'Runs', '18%', (r) => labels(runs(r)), (r) => <Links items={runs(r)} noun="run" of={rowName(r)} />),
    column('comparisons', 'Comparisons', '15%', (r) => labels(comparisons(r)), (r) => <Links items={comparisons(r)} noun="comparison" of={rowName(r)} clamp />),
    column('runbooks', 'Runbooks', '15%', (r) => labels(runbooks(r)), (r) => <Links items={runbooks(r)} noun="runbook" of={rowName(r)} />),
  ];
}

/** What the rows' links are named from. */
interface Held {
  runs: EngineRun[];
  scenarios: StudyScenario[];
  comparisons: StudyComparison[];
}

export default function ResultsToRecheck() {
  const recheck = useRecheck();
  const [held, setHeld] = useState<Held | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  // The engines' titles for their configurations: a fermOS configuration is an artifact's id.
  const [engines, setEngines] = useState<EngineInfo[]>([]);
  const project = useStore((s) => s.projectId);
  // The app says that no project is open (`NoProject`); there is nothing to load then.
  const none = useStore((s) => !s.projectId && s.projects !== null);
  const proformaScenarios = useStore((s) => s.scenarios);
  usePlantNames();

  useEffect(() => {
    setHeld(null);
    setProblem(null);
    if (!project) return;
    const ctrl = new AbortController();
    // The list may predate runs, comparisons and runbooks made since it was read.
    recheck.retry();
    listEngines(ctrl.signal).then(setEngines, () => undefined);
    Promise.all([listRuns(ctrl.signal), listScenarios(ctrl.signal), listComparisons(ctrl.signal)])
      .then(([runs, scenarios, comparisons]) => setHeld({ runs, scenarios, comparisons }))
      .catch((e: unknown) => !ctrl.signal.aborted && setProblem(e instanceof StudiesDown ? `${e.message} ${e.remedy}` : e instanceof Error ? e.message : String(e)));
    return () => ctrl.abort();
    // `retry` is a new function on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project, attempt]);

  const titles = new Map([...proformaScenarios.map((s) => [s.id, s.name] as const), ...(held?.scenarios ?? []).map((s) => [s.id, s.title] as const)]);
  const nameOf = (runId: string) => {
    const run = held?.runs.find((r) => r.id === runId);
    if (!run) return 'Run';
    return runLabel(run, {
      scenario: titles.get(run.scenarioId ?? ''),
      titles: engines.find((e) => e.name === run.engine)?.things?.find((t) => t.id === run.plant)?.configurationTitles,
    });
  };
  const titleOf = (comparisonId: string) => held?.comparisons.find((c) => c.id === comparisonId)?.title ?? 'Comparison';
  const failed = recheck.state === 'failed' ? recheck.error : problem;

  return (
    <div data-testid="results-to-recheck">
      <PageHeader title="Results to recheck" subtitle="Records corrected or rejected after a result used them." />
      <OwnerTabs tabs={STUDIES_TABS} />
      {none ? null : failed ? (
        <StateBlock state="failed" title="The results to recheck did not load." body={failed} action={<Button onClick={() => setAttempt((n) => n + 1)}>Try again</Button>} />
      ) : recheck.state === 'loading' || !held ? (
        <StateBlock state="loading" title="Loading the results to recheck." />
      ) : recheck.rows.length === 0 ? (
        <StateBlock title="No result needs a recheck" body="Every record used by a saved result still has the value the result used." />
      ) : (
        <DataTable
          rows={recheck.rows}
          columns={columnsFor(nameOf, titleOf)}
          rowKey={(r) => JSON.stringify([r.recordId, r.used, r.usedUnit, r.reason])}
          align="top"
          bare
        />
      )}
    </div>
  );
}
