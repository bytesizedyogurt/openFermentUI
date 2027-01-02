// The drawers alongside and below the drawing: streams, runs, sources and pins. The drawing stays in view with each.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { ArrowLeftRight, Download, Loader2, Search, X } from 'lucide-react';
import { useStore } from '@/store';
import { href } from '@/router';
import { cx } from '@/components/ui';
import { projectDocuments, searchLiterature, type LiteratureDocument, type SearchResponse } from '@/lib/literature';
import { plantName, streamName, streamRef, streamValue, type FlowsheetSheet, type SheetStream } from '@/lib/sheet';
import { usePlantNames } from '@/lib/library';
import type { EngineRun } from '@/lib/studies';
import { Reading, Section, Tag, passageAt, refWords } from './bits';
import { day, Switch } from './Chrome';
import { phaseOf, plural } from './format';
import { keyOf } from './hands';
import { runWords, useHeld } from './held';
import { keepHeld, keepNow, whereWords } from './keepPin';
import { inputName } from './inputs';
import { Findings } from './Inspector';
import { useReturnedFocus } from './keepFocus';
import { parameterTarget, toneOf } from './lens';
import { PinRow } from './PinRow';
import { RUN_LINK, RunHistory } from './RunHistory';
import { givenTo, holding, plantOf, setWords, titleOfRun, titleOnSheet } from './runNames';
import { runName, useSheet, type Table } from './state';

function Left({ title, children, action, testid }: { title: string; children: ReactNode; action?: ReactNode; testid: string }) {
  const set = useSheet((s) => s.set);
  const panel = useRef<HTMLElement>(null);
  useReturnedFocus(panel, ['li button:not(:disabled)']);
  return (
    <aside ref={panel} tabIndex={-1} className="of-pane absolute left-0 inset-y-0 w-[340px] max-w-[92vw] bg-surface-1 border-r border-line z-[12] flex flex-col" aria-label={title} data-testid={testid}>
      <div className="flex items-center gap-2 px-4 h-[52px] shrink-0 border-b border-line">
        <h2 className="text-reading font-semibold flex-1">{title}</h2>
        {action}
        <button type="button" className="p-1.5 -mr-1.5 text-ink-soft hover:text-ink" aria-label={`Close ${title.toLowerCase()}`} onClick={() => set({ drawer: null, choosing: false })}>
          <X size={16} />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto px-4 py-3">{children}</div>
    </aside>
  );
}

// ── Runs and records ─────────────────────────────────────────────────

function RunCard({ run, on }: { run: EngineRun; on: boolean }) {
  const s = useSheet();
  const id = run.sff?.recordId;
  const draft = s.drafts[run.id];
  const title = titleOfRun(run, s);
  const set = setWords(run, s);
  // The same values solved twice are two runs of one name: the later says which holds them already.
  const twin = set ? holding(givenTo(run), s.runs, { but: run.id }) : null;
  const plant = plantOf(run, s);
  const more = [plant, set && set.replace(/\u00a0/g, ' ') !== title.replace(/\u00a0/g, ' ') && `Inputs set: ${set}`, twin && twin.at < run.at && `Same input values as run ${twin.id.slice(0, 6)}`].filter(Boolean);
  return (
    <li className={cx('rounded-card border px-3 py-2', on ? 'border-ink/60 bg-surface-0' : 'border-line')} data-testid="run-row" data-run={run.id}>
      <button type="button" className="block w-full text-left disabled:cursor-default" disabled={!id || (s.choosing && on)} onClick={() => id && (s.choosing && s.recordId ? void s.startCompare(s.recordId, id) : void s.open(id))}>
        <span className="block text-control leading-[18px] font-medium break-words">{title}</span>
        <span className="block text-caption leading-[17px] text-ink-soft">
          <span className="font-num">{run.id.slice(0, 6)}</span>, {day(run.at)}
          {run.by && `, ${run.by}`}
        </span>
        {!run.refused &&
          more.map((w) => (
            <span key={String(w)} className="block text-caption leading-[17px] text-ink-soft break-words">
              {w}
            </span>
          ))}
        {run.refused && <span className="block text-caption leading-[17px] text-signal-warn mt-0.5 break-words">Did not finish: {run.refused}</span>}
        {!run.refused && !id && <span className="block text-caption text-ink-soft mt-0.5">No flowsheet available.</span>}
      </button>
      <div className="flex flex-wrap gap-x-3 text-caption leading-[17px] items-center">
        {on && !s.choosing && <span className="text-ink-soft">On the flowsheet</span>}
        {!s.choosing && draft && draft.changes.length > 0 && (
          <button type="button" className="min-h-6 text-violet hover:underline" onClick={() => void s.open(id!).then(() => s.set({ reviewing: true, sideOpen: true, side: 'inspector' }))}>
            {draft.status === 'running' ? 'Draft running' : `Draft with ${plural(draft.changes.length, 'change')}`}
          </button>
        )}
        {id && !on && !s.choosing && s.recordId && (
          <button type="button" className={RUN_LINK} onClick={() => void s.startCompare(s.recordId!, id)}>
            <ArrowLeftRight size={11} aria-hidden /> Compare
          </button>
        )}
        {!s.choosing && (
          <a className={RUN_LINK} href={href(`/proforma/runs/${run.id}`)}>
            Run report
          </a>
        )}
      </div>
    </li>
  );
}

export function RunsDrawer() {
  const s = useSheet();
  usePlantNames();
  const [find, setFind] = useState('');
  const q = find.trim().toLowerCase();
  const runs = (s.runs ?? []).filter((r) => !q || `${titleOfRun(r, s)} ${r.plant} ${r.configuration ?? ''} ${r.by} ${r.id}`.toLowerCase().includes(q));
  const others = (s.records ?? []).filter((r) => r.origin !== 'run' && (!q || `${r.title} ${r.source}`.toLowerCase().includes(q)));
  const here = s.compare ? [s.compare.base.recordId, s.compare.other.recordId] : [s.recordId];
  // A record with no run has no history, and a run to compare with is chosen from all of them.
  const ran = !s.choosing && !!s.sheet?.runId;
  const history = ran && s.history;
  // A comparison reads best inside one plant, so its runs come first; a run with no drawing has nothing to lay alongside.
  const drawn = runs.filter((r) => r.sff?.recordId && !here.includes(r.sff.recordId));
  const groups: { title: string | null; list: EngineRun[] }[] = s.choosing
    ? [
        { title: 'Same plant and configuration', list: drawn.filter((r) => r.plant === s.sheet?.plant && r.configuration === s.sheet.configuration) },
        { title: 'Another plant or configuration', list: drawn.filter((r) => r.plant !== s.sheet?.plant || r.configuration !== s.sheet?.configuration) },
      ]
    : [{ title: null, list: runs }];
  return (
    <Left key={s.choosing ? 'choose' : 'open'} title={s.choosing ? 'Compare with…' : 'Runs'} testid="runs-drawer">
      {s.choosing && s.sheet && (
        <p className="text-table-dense leading-[19px] text-ink-soft mb-2">
          The baseline is {runName(s.sheet.runId)}, {titleOnSheet(s.sheet, s)}. Choose the alternative.
        </p>
      )}
      {ran && (
        <div className="mb-2">
          <Switch label="Runs shown" on={history} of={[[false, 'All runs'], [true, 'Run history']]} onChoose={(history) => s.set({ history })} />
        </div>
      )}
      {!history && <input className="input w-full mb-2" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find by name, plant or person" aria-label="Find a run" />}
      {s.runs === null && !s.listProblem && <p className="text-table-dense text-ink-soft">Loading the project’s runs</p>}
      {s.listProblem && (
        <p className="text-table-dense" role="alert">
          {s.listProblem}{' '}
          <button type="button" className="underline" onClick={() => void s.refreshLists()}>
            Try again
          </button>
        </p>
      )}
      {history && <RunHistory here={here} />}
      {groups.map(
        (g) =>
          !history &&
          g.list.length > 0 && (
            <div key={g.title ?? 'all'} className="mb-4 last:mb-0">
              {g.title && <h3 className="of-label mb-1">{g.title}</h3>}
              <ul className="space-y-1">
                {g.list.map((r) => (
                  <RunCard key={r.id} run={r} on={!!r.sff && here.includes(r.sff.recordId)} />
                ))}
              </ul>
            </div>
          ),
      )}
      {!history && s.runs && !groups.some((g) => g.list.length) && <p className="text-table-dense text-ink-soft">{q ? 'No run matches.' : s.choosing ? 'This project has no other run with a flowsheet.' : 'This project has no runs yet.'}</p>}
      {others.length > 0 && !s.choosing && !history && (
        <div className="mt-4">
          <div className="of-label mb-1">Records without a run</div>
          <ul className="space-y-1">
            {others.map((r) => (
              <li key={r.id}>
                <button type="button" className={cx('w-full text-left rounded-card border px-3 py-2', here.includes(r.id) ? 'border-ink/60 bg-surface-0' : 'border-line hover:border-ink/40')} onClick={() => void s.open(r.id)}>
                  <span className="block text-control leading-[18px] font-medium break-words">{r.title}</span>
                  <span className="block text-caption text-ink-soft">
                    {r.origin === 'library' ? 'Library' : 'Imported'}, {plural(r.units, 'unit')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-label leading-5 text-ink-soft mt-4">
        To run another plant, open{' '}
        <a className="inline-block py-1 -my-1 underline" href={href('/proforma')}>
          Proforma
        </a>
        . To export runs, open{' '}
        <a className="inline-block py-1 -my-1 underline" href={href('/proforma/studies')}>
          All runs
        </a>
        . To import a flowsheet, open{' '}
        <a className="inline-block py-1 -my-1 underline" href={href('/flowsheets')}>
          Flowsheet files
        </a>
        .
      </p>
    </Left>
  );
}

// ── Streams ──────────────────────────────────────────────────────────

/** A stream by its name, its route and what a person asks of it first; a narrow table scrolls to the rest. */
type Column = { id: string; label: string; field?: string; text?: (s: SheetStream) => string };
const COLUMNS: Column[] = [
  { id: 'name', label: 'Stream', text: streamName },
  { id: 'from', label: 'From', text: (s) => s.from ?? s.suppliedBy ?? 'outside' },
  { id: 'to', label: 'To', text: (s) => s.to ?? 'outside' },
  { id: 'massFlow', label: 'Mass flow', field: 'massFlow' },
  { id: 'temperature', label: 'Temperature', field: 'temperature' },
  { id: 'phase', label: 'Phase', text: (s) => phaseOf(s) },
  { id: 'pressure', label: 'Pressure', field: 'pressure' },
  { id: 'molarFlow', label: 'Molar flow', field: 'molarFlow' },
  { id: 'volumetricFlow', label: 'Volume flow', field: 'volumetricFlow' },
];

/** The stream table's height over a stage this high. */
export const drawerHeight = (stage: number) => Math.min(288, Math.round(stage * 0.38));

export function StreamsDrawer({ sheet, height }: { sheet: FlowsheetSheet; height: number }) {
  const s = useSheet();
  const { find, sort, here } = s.table;
  const table = (patch: Partial<Table>) => s.set({ table: { ...useSheet.getState().table, ...patch } });
  const panel = useRef<HTMLElement>(null);
  useReturnedFocus(panel, ['tr[aria-selected=true] button', 'tbody button']);
  const body = useRef<HTMLDivElement>(null);
  const area = sheet.areas.find((a) => a.id === s.scope.area);
  const cols = COLUMNS.filter((c) => !c.field || sheet.streams.some((x) => streamValue(x, c.field!)));
  const rows = useMemo(() => {
    const q = find.trim().toLowerCase();
    const col = COLUMNS.find((c) => c.id === sort.id)!;
    const keyOf = (x: SheetStream) => (col.field ? (streamValue(x, col.field)?.value ?? null) : col.text!(x));
    return sheet.streams
      .filter((x) => !area || !here || area.unitIds.includes(x.from ?? '') || area.unitIds.includes(x.to ?? ''))
      .filter((x) => !q || [streamName(x), x.name, x.from, x.to, ...x.composition.map((c) => c.component)].some((w) => w?.toLowerCase().includes(q)))
      .sort((a, b) => {
        const [x, y] = [keyOf(a), keyOf(b)];
        if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
        const d = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true });
        return sort.down ? -d : d;
      });
  }, [sheet, find, sort, area, here]);
  // The selection leads: a stream picked on the drawing is brought into view here; a unit brings its own streams.
  const wanted = s.sel?.startsWith('stream:') ? s.sel : s.sel?.startsWith('unit:') ? rows.map((r) => (r.from === s.sel!.slice(5) || r.to === s.sel!.slice(5) ? streamRef(r.key) : null)).find(Boolean) : null;
  // The table opens where it was left; it moves for a row the selection has asked for since.
  const top = useRef(s.table.top);
  useLayoutEffect(() => {
    const project = useSheet.getState().project;
    if (body.current) body.current.scrollTop = top.current;
    // The column it is sorted by is in sight, however far along the table it stands.
    body.current?.querySelector('[aria-sort]:not([aria-sort=none])')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    return () => {
      const now = useSheet.getState();
      if (now.project === project) now.set({ table: { ...now.table, top: top.current }, pointed: [] });
    };
  }, []);
  useEffect(() => {
    if ((wanted ?? null) === useSheet.getState().table.shown) return;
    table({ shown: wanted ?? null });
    if (wanted) body.current?.querySelector(`[data-ref="${CSS.escape(wanted)}"]`)?.scrollIntoView({ block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted]);
  // A probe that has no first end yet takes the row as its first.
  const choose = (ref: string) => {
    const { tool, probing } = useSheet.getState();
    s.select(ref, { reveal: true });
    if (tool === 'probe' && !probing) s.probeFrom(ref);
  };
  // The rows are one stop for Tab, at the row in hand or else the selected one, and the arrows walk them.
  const [hand, setHand] = useState<string | null>(null);
  const stop = rows.find((r) => r.key === hand) ?? rows.find((r) => streamRef(r.key) === s.sel) ?? rows[0];
  const toRow = (e: KeyboardEvent<HTMLElement>) => {
    const at = rows.findIndex((r) => r.key === stop?.key);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, PageDown: at + 8, PageUp: at - 8, Home: 0, End: rows.length - 1 }[e.key];
    if (to === undefined || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    e.stopPropagation();
    const next = rows[Math.max(0, Math.min(rows.length - 1, to))];
    body.current?.querySelector<HTMLElement>(`[data-ref="${CSS.escape(streamRef(next.key))}"] button`)?.focus();
  };
  const save = () => {
    const cell = (x: unknown) => `"${String(x ?? '').replace(/"/g, '""')}"`;
    const units = (f: string) => sheet.streams.map((x) => streamValue(x, f)?.unit).find(Boolean) ?? '';
    const csv = [cols.map((c) => cell(c.field ? `${c.label} (${units(c.field)})` : c.label)).join(','), ...rows.map((r) => cols.map((c) => cell(c.field ? streamValue(r, c.field)?.value : c.text!(r))).join(','))].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `streams-${sheet.recordId}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <section ref={panel} tabIndex={-1} className="of-pane absolute bottom-0 right-0 bg-surface-1 border-t border-line z-[11] flex flex-col" style={{ left: 0, height }} aria-label="Stream table" data-testid="streams-drawer" onKeyDown={(e) => keyOf(e) === 'e' && !(e.ctrlKey || e.metaKey || e.altKey || e.repeat) && !(e.target as HTMLElement).closest('input') && save()}>
      <div className="flex items-center gap-3 px-4 h-10 shrink-0 whitespace-nowrap">
        <h2 className="text-heading font-semibold">Streams</h2>
        <span className="text-label text-ink-soft">{rows.length === sheet.streams.length ? rows.length : `${rows.length} of ${sheet.streams.length}`}</span>
        <input className="input !h-8 min-w-[90px] max-w-[230px] flex-[2_1_0%]" value={find} onChange={(e) => table({ find: e.target.value })} placeholder="Name, unit or component" aria-label="Find a stream" />
        {area && (
          <label className="text-label flex items-center gap-1.5 min-h-6">
            <input type="checkbox" checked={here} onChange={(e) => table({ here: e.target.checked })} /> {area.label} only
          </label>
        )}
        <span className="flex-1" />
        <button type="button" className="btn btn-sm" onClick={save} title="Download the rows shown, in recorded units (E)">
          <Download size={13} aria-hidden /> Download CSV
        </button>
        <button type="button" className="p-1.5 -mr-1.5 text-ink-soft hover:text-ink" aria-label="Close the stream table" onClick={() => s.set({ drawer: null })}>
          <X size={16} />
        </button>
      </div>
      <div ref={body} className="flex-1 overflow-auto of-streams" onScroll={(e) => (top.current = e.currentTarget.scrollTop)}>
        <table className="w-full text-label border-separate border-spacing-0">
          <thead className="sticky top-0 bg-surface-1 z-[2]">
            <tr>
              {cols.map((c) => (
                <th key={c.id} className={cx('px-3 font-medium text-ink-soft border-y border-line whitespace-nowrap', c.field ? 'text-right' : 'text-left')} aria-sort={sort.id === c.id ? (sort.down ? 'descending' : 'ascending') : 'none'}>
                  <button type="button" className="min-h-6 min-w-6 hover:text-ink" onClick={() => table({ sort: { id: c.id, down: sort.id === c.id ? !sort.down : !!c.field } })}>
                    {c.label}
                    {sort.id === c.id && <span aria-hidden>{sort.down ? ' ↓' : ' ↑'}</span>}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody onKeyDown={toRow}>
            {rows.map((r) => {
              const ref = streamRef(r.key);
              const on = s.sel === ref;
              const beside = s.sel?.startsWith('unit:') && (r.from === s.sel.slice(5) || r.to === s.sel.slice(5));
              return (
                <tr
                  key={r.key}
                  data-ref={ref}
                  data-testid="stream-line"
                  aria-selected={on}
                  className={cx('cursor-pointer', on ? 'is-on' : beside && 'is-beside')}
                  onClick={() => choose(ref)}
                  onMouseEnter={() => s.set({ pointed: [ref] })}
                  onMouseLeave={() => s.set({ pointed: [] })}
                >
                  {cols.map((c, i) => {
                    const v = c.field ? streamValue(r, c.field) : undefined;
                    return (
                      <td key={c.id} className={cx('px-3 py-[2px] whitespace-nowrap border-b border-line/60', c.field && 'text-right')}>
                        {i === 0 ? (
                          <button
                            type="button"
                            className="font-num min-h-6 min-w-6 max-w-full truncate block text-left hover:underline scroll-mt-10"
                            title={streamName(r)}
                            tabIndex={r === stop ? 0 : -1}
                            onClick={(e) => {
                              e.stopPropagation();
                              choose(ref);
                            }}
                            // The row that holds the keyboard lights its stream on the drawing, as the row under the pointer does.
                            onFocus={() => {
                              setHand(r.key);
                              s.set({ pointed: [ref] });
                            }}
                            onBlur={() => s.set({ pointed: [] })}
                          >
                            {streamName(r)}
                          </button>
                        ) : c.field ? (
                          v ? (
                            <Reading v={v} />
                          ) : (
                            <span className="text-ink-soft italic">not stated</span>
                          )
                        ) : (
                          <span className={c.id === 'phase' ? '' : 'font-num'}>{c.text!(r)}</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
        {!rows.length && <p className="px-4 py-3 text-table-dense text-ink-soft">No stream matches.</p>}
      </div>
    </section>
  );
}

// ── Sources ──────────────────────────────────────────────────────────

const TONE_WORDS = { person: 'a person’s assumption', measured: 'a bench measurement', estimate: 'a model’s estimate', package: '' } as Record<string, string>;

export function SourcesDrawer({ sheet }: { sheet: FlowsheetSheet }) {
  const s = useSheet();
  const report = s.report;
  const [docs, setDocs] = useState<LiteratureDocument[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<SearchResponse | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const ac = new AbortController();
    projectDocuments(ac.signal)
      .then(setDocs)
      .catch((e) => !ac.signal.aborted && setProblem(e instanceof Error ? e.message : String(e)));
    return () => ac.abort();
  }, []);
  const specs = new Map((report?.parameters?.specs ?? []).map((p) => [p.key, p]));
  const set = (report?.parameters?.values ?? []).filter((v) => toneOf(v.origin) && toneOf(v.origin) !== ('package' as string));
  const look = async () => {
    setBusy(true);
    setProblem(null);
    try {
      setFound(await searchLiterature(q.trim(), { topK: 8 }));
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Left title="Sources" testid="sources-drawer">
      <div className="of-label">This record</div>
      <p className="text-table-dense leading-[19px] mt-0.5 break-words">
        {sheet.runId ? (
          <>
            Run <span className="font-num">{sheet.runId.slice(0, 6)}</span> of {plantName(sheet.title)}
          </>
        ) : (
          sheet.source
        )}
      </p>
      <p className="text-label text-ink-soft mt-1">
        {[sheet.simulator, sheet.sffVersion && `format ${sheet.sffVersion}`, sheet.valid ? 'passes the format check' : 'fails the format check'].filter(Boolean).join(', ')}.
      </p>
      <p className="flex gap-3 text-label text-ink-soft mt-1">
        <a className="py-1 -my-1 underline" href={href(`/flowsheets/${sheet.recordId}`)}>
          Flowsheet file
        </a>
        {sheet.runId && (
          <a className="py-1 -my-1 underline" href={href(`/proforma/runs/${sheet.runId}`)}>
            Run report
          </a>
        )}
      </p>
      <div className="mt-3">
        <Findings sheet={sheet} />
        {report && (
          <Section title="Set for this run" count={set.length}>
            {set.length === 0 && <p className="text-label text-ink-soft">Every input uses the package’s value.</p>}
            {set.map((v) => {
              const at = parameterTarget(v.key, sheet);
              const sp = specs.get(v.key);
              return (
                <div key={v.key} className="py-1.5 border-b border-line last:border-0 text-table-dense">
                  <div className="flex justify-between gap-2">
                    <span className="min-w-0 break-words">{inputName(v.key, sp?.label ?? v.key, sheet)}</span>
                    <Reading v={{ value: v.value, unit: sp?.unit ?? '', key: v.key, label: sp?.label }} />
                  </div>
                  <div className="flex items-center gap-2 text-caption text-ink-soft">
                    {TONE_WORDS[toneOf(v.origin)!] ?? ''}
                    {v.overriddenBy && `, ${v.overriddenBy}`}
                    {at && (
                      <Tag to={at} quiet>
                        {at.split(':')[1]}
                      </Tag>
                    )}
                  </div>
                </div>
              );
            })}
          </Section>
        )}
        {report && (
          <Section title="Software" open={false} count={Object.keys(report.run.versions).length}>
            {Object.entries(report.run.versions).map(([k, v]) => (
              <div key={k} className="of-row">
                <span className="text-ink-soft">{k}</span>
                <span className="font-num text-label">{v}</span>
              </div>
            ))}
          </Section>
        )}
        <Section title="Papers" count={docs?.length}>
          <form
            className="flex gap-1.5 mb-2"
            onSubmit={(e) => {
              e.preventDefault();
              void look();
            }}
          >
            <input className="input flex-1 min-w-0" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the papers" aria-label="Search the project’s papers" />
            <button className="btn btn-sm" disabled={!q.trim() || busy} aria-label="Search">
              {busy ? <Loader2 size={13} className="animate-spin" /> : <Search size={13} />}
            </button>
          </form>
          {problem && <p className="text-label text-signal-error">{problem}</p>}
          {found ? (
            <>
              <button type="button" className="text-label underline text-ink-soft mb-1" onClick={() => setFound(null)}>
                All papers
              </button>
              {!found.hits.length && <p className="text-label">No passages match these words.</p>}
              {found.hits.map((h) => (
                <div key={h.passageId} className="py-2 border-b border-line last:border-0 text-label">
                  <p className="line-clamp-4">{h.text}</p>
                  <div className="flex items-center gap-2 mt-1">
                    <a className="truncate underline decoration-dotted text-ink-soft" href={href(passageAt(h.documentId, h.passageId))}>
                      {h.title || h.documentId}
                    </a>
                    {s.sel && (
                      <button type="button" className="btn btn-sm ml-auto" onClick={() => void keepNow('pin', { excerpt: h.text.slice(0, 1200), note: h.title || h.documentId, documentId: h.documentId, passageId: h.passageId, title: `A passage for ${refWords(sheet, s.value ?? s.sel!)}` })}>
                        Attach to {refWords(sheet, s.sel).slice(0, 18)}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </>
          ) : docs && !docs.length ? (
            <p className="text-label">
              None yet. <a className="inline-block py-1 -my-1 underline" href={href('/intake')}>Add papers in Intake</a>.
            </p>
          ) : (
            (docs ?? []).slice(0, 30).map((d) => (
              <a key={d.documentId} className="of-row hover:bg-ink/[0.04]" href={href(`/biorepo/paper/${d.documentId}`)}>
                <span className="truncate">{d.title || d.documentId}</span>
                <span className="text-ink-soft">{d.year ?? ''}</span>
              </a>
            ))
          )}
        </Section>
      </div>
    </Left>
  );
}

// ── Pins ─────────────────────────────────────────────────────────────

/** The result pinned in sight and still to be kept: it is at the head of the pins, where a person looks for it. */
function InSight({ sheet }: { sheet: FlowsheetSheet | null }) {
  const held = useHeld((h) => h.held);
  const kept = useStore((x) => !!held?.pinId && x.pins.some((p) => p.id === held.pinId));
  if (!held || kept) return null;
  return (
    <div className="rounded-card border border-violet/50 bg-violet-wash/60 px-3 py-2 mb-2" data-testid="pin-in-sight">
      <button type="button" className="block w-full text-left rounded-input hover:bg-ink/[0.045] -mx-1.5 px-1.5 -my-0.5 py-0.5 box-content" title="Return to its source" onClick={() => void useHeld.getState().giveBack()}>
        <span className="block text-control leading-[18px] font-medium break-words">
          {held.label}
          {held.reading && <span className="font-num ml-1.5">{held.reading}</span>}
        </span>
        <span className="block text-caption leading-[17px] text-ink-soft mt-1">
          Pinned {whereWords(held.place.view.scope, sheet)}, {runWords(held.runId)}. Not yet saved to the project.
        </span>
      </button>
      <button
        type="button"
        className="btn btn-sm mt-1.5"
        onClick={(e) => {
          // This card goes once it is kept, and the keyboard goes to the drawer that lists it.
          const drawer = e.currentTarget.closest('aside');
          void keepHeld().then((ok) => ok && drawer?.focus({ preventScroll: true }));
        }}
      >
        Save
      </button>
    </div>
  );
}

export function PinsDrawer({ sheet }: { sheet: FlowsheetSheet | null }) {
  const pins = useStore((s) => s.pins);
  const drop = useStore((s) => s.dropPin);
  const keep = useStore((s) => s.keepPin);
  const records = useSheet((s) => s.records);
  const [gone, setGone] = useState<(typeof pins)[number] | null>(null);
  const [all, setAll] = useState(true);
  const list = [...pins].filter((p) => all || p.flowsheetId === sheet?.recordId).sort((a, b) => b.at.localeCompare(a.at));
  return (
    <Left
      title="Pins"
      testid="pins-drawer"
      action={
        sheet && (
          <button type="button" className="btn btn-sm" onClick={() => void keepNow('view')}>
            Save this view
          </button>
        )
      }
    >
      {pins.length > 0 && sheet && (
        <label className="flex items-center gap-1.5 text-label min-h-6 mb-1.5">
          <input type="checkbox" checked={!all} onChange={(e) => setAll(!e.target.checked)} /> This record only
        </label>
      )}
      {gone && (
        <p className="text-label rounded-btn border border-line px-3 py-2 mb-2" role="status">
          Pin removed.{' '}
          <button type="button" className="underline" onClick={() => { keep(gone); setGone(null); }} autoFocus>
            Undo
          </button>
        </p>
      )}
      <InSight sheet={sheet} />
      {!list.length && (
        <p className="text-table-dense leading-[19px] text-ink-soft">
          A pin reopens a value or view on the same run. To make one, open a value and select the pin icon.
        </p>
      )}
      <ul className="space-y-1.5">
        {list.map((p) => {
          const rec = records?.find((r) => r.id === p.flowsheetId);
          return (
            <PinRow
              key={p.id}
              p={p}
              sheet={sheet}
              title={rec?.title ?? null}
              gone={records !== null && !rec}
              day={day(p.at)}
              source={p.documentId ? { to: href(passageAt(p.documentId, p.passageId)), words: p.note || p.documentId } : null}
              onRemove={() => {
                drop(p.id);
                setGone(p);
              }}
            />
          );
        })}
      </ul>
    </Left>
  );
}

