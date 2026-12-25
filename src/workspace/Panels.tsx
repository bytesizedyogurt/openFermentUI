// The drawers beside and below the drawing: streams, runs, sources and pins. The drawing stays in view with each.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowLeftRight, Download, Loader2, Search, Trash2, X } from 'lucide-react';
import { useStore } from '@/store';
import { href } from '@/router';
import { cx } from '@/components/ui';
import { projectDocuments, searchLiterature, type LiteratureDocument, type SearchResponse } from '@/lib/literature';
import { streamName, streamRef, streamValue, type FlowsheetSheet, type SheetStream } from '@/lib/sheet';
import { Reading, Section, Tag, refWords } from './bits';
import { day } from './Chrome';
import { phaseWords, plural } from './format';
import { keepNow, reopen } from './keepPin';
import { parameterTarget, toneOf } from './lens';
import { useSheet, type Table } from './state';

function Left({ title, children, action, testid }: { title: string; children: ReactNode; action?: ReactNode; testid: string }) {
  const set = useSheet((s) => s.set);
  return (
    <aside className="absolute left-0 inset-y-0 w-[340px] max-w-[92vw] bg-surface-1 border-r border-line z-[12] flex flex-col" aria-label={title} data-testid={testid}>
      <div className="flex items-center gap-2 px-4 h-[52px] shrink-0 border-b border-line">
        <h2 className="text-[16px] font-semibold flex-1">{title}</h2>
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

export function RunsDrawer() {
  const s = useSheet();
  const [find, setFind] = useState('');
  const q = find.trim().toLowerCase();
  const nameOf = (runId: string) => {
    const r = s.runs!.find((x) => x.id === runId)!;
    return s.scenarios?.find((x) => x.id === r.scenarioId)?.title ?? s.records?.find((x) => x.id === r.sff?.recordId)?.title ?? r.plant;
  };
  const runs = (s.runs ?? []).filter((r) => !q || `${nameOf(r.id)} ${r.plant} ${r.configuration ?? ''} ${r.by} ${r.id}`.toLowerCase().includes(q));
  const others = (s.records ?? []).filter((r) => r.origin !== 'run' && (!q || `${r.title} ${r.source}`.toLowerCase().includes(q)));
  const here = s.compare ? [s.compare.base.recordId, s.compare.other.recordId] : [s.recordId];
  const pick = (id: string) => {
    if (s.choosing && s.recordId) void s.startCompare(s.recordId, id);
    else void s.open(id);
  };
  return (
    <Left title={s.choosing ? 'Compare with…' : 'Runs'} testid="runs-drawer">
      {s.choosing && (
        <p className="text-[12.5px] leading-[18px] text-ink-soft mb-2">
          The run on the sheet is the baseline. Choose the alternative.
        </p>
      )}
      <input className="input w-full mb-2" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find by name, plant or person" aria-label="Find a run" />
      {s.runs === null && !s.listProblem && <p className="text-[13px] text-ink-soft">Reading the project’s runs</p>}
      {s.listProblem && (
        <p className="text-[13px]" role="alert">
          {s.listProblem}{' '}
          <button type="button" className="underline" onClick={() => void s.refreshLists()}>
            Try again
          </button>
        </p>
      )}
      <ul className="space-y-1">
        {runs.map((r) => {
          const id = r.sff?.recordId;
          const on = !!id && here.includes(id);
          return (
            <li key={r.id} className={cx('rounded-lg border px-3 py-2', on ? 'border-ink/60 bg-surface-0' : 'border-line')} data-testid="run-row">
              <button type="button" className="block w-full text-left disabled:cursor-default" disabled={!id || (s.choosing && on)} onClick={() => id && pick(id)}>
                <span className="block text-[13.5px] leading-[18px] font-medium break-words">{nameOf(r.id)}</span>
                <span className="block text-[12px] leading-[17px] text-ink-soft">
                  <span className="font-num">{r.id.slice(0, 6)}</span>, {day(r.at)}
                  {r.by && `, ${r.by}`}
                </span>
                {r.refused && <span className="block text-[12px] leading-[17px] text-signal-warn mt-0.5">Did not finish: {r.refused}</span>}
                {!r.refused && !id && <span className="block text-[12px] text-ink-soft mt-0.5">Wrote no drawing.</span>}
              </button>
              <div className="flex gap-3 mt-1 text-[12px]">
                {on && !s.choosing && <span className="text-ink-soft">On the sheet</span>}
                {id && !on && !s.choosing && s.recordId && (
                  <button type="button" className="inline-flex items-center gap-1 text-ink-soft hover:text-ink underline decoration-dotted underline-offset-2" onClick={() => void s.startCompare(s.recordId!, id)}>
                    <ArrowLeftRight size={11} aria-hidden /> Compare
                  </button>
                )}
                {!s.choosing && (
                  <a className="text-ink-soft hover:text-ink underline decoration-dotted underline-offset-2" href={href(`/proforma/runs/${r.id}`)}>
                    Full report
                  </a>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {s.runs && !runs.length && <p className="text-[13px] text-ink-soft">{q ? 'No run matches.' : 'This project has no run yet.'}</p>}
      {others.length > 0 && !s.choosing && (
        <div className="mt-4">
          <div className="of-label mb-1">Records without a run</div>
          <ul className="space-y-1">
            {others.map((r) => (
              <li key={r.id}>
                <button type="button" className={cx('w-full text-left rounded-lg border px-3 py-2', here.includes(r.id) ? 'border-ink/60 bg-surface-0' : 'border-line hover:border-ink/40')} onClick={() => pick(r.id)}>
                  <span className="block text-[13.5px] leading-[18px] font-medium break-words">{r.title}</span>
                  <span className="block text-[12px] text-ink-soft">
                    {r.origin === 'library' ? 'Library' : 'Imported'}, {plural(r.units, 'unit')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-[12.5px] text-ink-soft mt-4">
        <a className="underline" href={href('/proforma/studies')}>
          Runs and studies
        </a>{' '}
        starts another plant.{' '}
        <a className="underline" href={href('/flowsheets')}>
          Flowsheet files
        </a>{' '}
        imports a drawing.
      </p>
    </Left>
  );
}

// ── Streams ──────────────────────────────────────────────────────────

type Column = { id: string; label: string; field?: string; text?: (s: SheetStream) => string };
const COLUMNS: Column[] = [
  { id: 'name', label: 'Stream', text: streamName },
  { id: 'from', label: 'From', text: (s) => s.from ?? 'outside' },
  { id: 'to', label: 'To', text: (s) => s.to ?? 'outside' },
  { id: 'phase', label: 'Phase', text: (s) => phaseWords(s.phases) },
  { id: 'temperature', label: 'Temperature', field: 'temperature' },
  { id: 'pressure', label: 'Pressure', field: 'pressure' },
  { id: 'massFlow', label: 'Mass flow', field: 'massFlow' },
  { id: 'molarFlow', label: 'Molar flow', field: 'molarFlow' },
  { id: 'volumetricFlow', label: 'Volume flow', field: 'volumetricFlow' },
];

/** The stream table's height over a stage this high. */
export const drawerHeight = (stage: number) => Math.min(288, Math.round(stage * 0.38));

export function StreamsDrawer({ sheet, height }: { sheet: FlowsheetSheet; height: number }) {
  const s = useSheet();
  const { find, sort, here } = s.table;
  const table = (patch: Partial<Table>) => s.set({ table: { ...useSheet.getState().table, ...patch } });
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
    return () => {
      const now = useSheet.getState();
      if (now.project === project) now.set({ table: { ...now.table, top: top.current } });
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
    <section className="absolute bottom-0 right-0 bg-surface-1 border-t border-line z-[11] flex flex-col" style={{ left: 0, height }} aria-label="Stream table" data-testid="streams-drawer">
      <div className="flex items-center gap-3 px-4 h-11 shrink-0">
        <h2 className="text-[15px] font-semibold">Streams</h2>
        <span className="text-[12.5px] text-ink-soft">{rows.length === sheet.streams.length ? rows.length : `${rows.length} of ${sheet.streams.length}`}</span>
        <input className="input !h-8 w-[230px]" value={find} onChange={(e) => table({ find: e.target.value })} placeholder="Name, unit or component" aria-label="Find a stream" />
        {area && (
          <label className="text-[12.5px] flex items-center gap-1.5">
            <input type="checkbox" checked={here} onChange={(e) => table({ here: e.target.checked })} /> {area.label} alone
          </label>
        )}
        <span className="flex-1" />
        <button type="button" className="btn btn-sm" onClick={save} title="The rows shown, in the record’s own units">
          <Download size={13} aria-hidden /> CSV
        </button>
        <button type="button" className="p-1.5 -mr-1.5 text-ink-soft hover:text-ink" aria-label="Close the stream table" onClick={() => s.set({ drawer: null })}>
          <X size={16} />
        </button>
      </div>
      <div ref={body} className="flex-1 overflow-auto" onScroll={(e) => (top.current = e.currentTarget.scrollTop)}>
        <table className="w-full text-[12.5px] border-collapse">
          <thead className="sticky top-0 bg-surface-1 z-[1]">
            <tr>
              {cols.map((c) => (
                <th key={c.id} className={cx('px-3 py-1.5 font-medium text-ink-soft border-y border-line whitespace-nowrap', c.field ? 'text-right' : 'text-left')} aria-sort={sort.id === c.id ? (sort.down ? 'descending' : 'ascending') : 'none'}>
                  <button type="button" className="hover:text-ink" onClick={() => table({ sort: { id: c.id, down: sort.id === c.id ? !sort.down : !!c.field } })}>
                    {c.label}
                    {sort.id === c.id && <span aria-hidden>{sort.down ? ' ↓' : ' ↑'}</span>}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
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
                  className={cx('border-b border-line/60 cursor-pointer', on ? 'bg-ink/10' : beside ? 'bg-ink/[0.045]' : 'hover:bg-ink/[0.03]')}
                  onClick={() => choose(ref)}
                  onMouseEnter={() => s.set({ pointed: [ref] })}
                  onMouseLeave={() => s.set({ pointed: [] })}
                >
                  {cols.map((c, i) => {
                    const v = c.field ? streamValue(r, c.field) : undefined;
                    return (
                      <td key={c.id} className={cx('px-3 py-[5px] whitespace-nowrap', c.field && 'text-right')}>
                        {i === 0 ? (
                          <button type="button" className="font-num hover:underline" onClick={(e) => { e.stopPropagation(); choose(ref); }}>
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
        {!rows.length && <p className="px-4 py-3 text-[13px] text-ink-soft">No stream matches.</p>}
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
      <p className="text-[13px] leading-[19px] mt-0.5 break-words">{sheet.source}</p>
      <p className="text-[12.5px] text-ink-soft mt-1">
        {[sheet.simulator, sheet.sffVersion && `format ${sheet.sffVersion}`, sheet.valid ? 'passes its format check' : 'does not pass its format check'].filter(Boolean).join(', ')}.{' '}
        <a className="underline" href={href(`/flowsheets/${sheet.recordId}`)}>
          Its file
        </a>
        {sheet.runId && (
          <>
            {' and '}
            <a className="underline" href={href(`/proforma/runs/${sheet.runId}`)}>
              its run’s report
            </a>
          </>
        )}
        .
      </p>
      <div className="mt-3">
        {report && (
          <Section title="Set for this run" count={set.length}>
            {set.length === 0 && <p className="text-[12.5px] text-ink-soft">Every input is the package’s own value.</p>}
            {set.map((v) => {
              const at = parameterTarget(v.key, sheet);
              const sp = specs.get(v.key);
              return (
                <div key={v.key} className="py-1.5 border-b border-line last:border-0 text-[13px] leading-[18px]">
                  <div className="flex justify-between gap-2">
                    <span>{sp?.label ?? v.key}</span>
                    <Reading v={{ value: v.value, unit: sp?.unit ?? '' }} />
                  </div>
                  <div className="flex items-center gap-2 text-[12px] text-ink-soft">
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
                <span className="font-num text-[12.5px]">{v}</span>
              </div>
            ))}
          </Section>
        )}
        <Section title="Project papers" count={docs?.length}>
          <form
            className="flex gap-1.5 mb-2"
            onSubmit={(e) => {
              e.preventDefault();
              void look();
            }}
          >
            <input className="input flex-1 min-w-0" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Look for words in them" aria-label="Words to look for in the papers" />
            <button className="btn btn-sm" disabled={!q.trim() || busy} aria-label="Look">
              {busy ? <Loader2 size={13} className="animate-spin" /> : <Search size={13} />}
            </button>
          </form>
          {problem && <p className="text-[12.5px] text-signal-error">{problem}</p>}
          {found ? (
            <>
              <button type="button" className="text-[12.5px] underline text-ink-soft mb-1" onClick={() => setFound(null)}>
                All papers
              </button>
              {!found.hits.length && <p className="text-[12.5px]">No passage holds these words.</p>}
              {found.hits.map((h) => (
                <div key={h.passageId} className="py-2 border-b border-line last:border-0 text-[12.5px] leading-[18px]">
                  <p className="line-clamp-4">{h.text}</p>
                  <div className="flex items-center gap-2 mt-1">
                    <a className="truncate underline decoration-dotted text-ink-soft" href={href(`/biorepo/paper/${h.documentId}?section=${encodeURIComponent(h.passageId)}`)}>
                      {h.title || h.documentId}
                    </a>
                    {s.sel && (
                      <button type="button" className="btn btn-sm ml-auto" onClick={() => keepNow('pin', { excerpt: h.text.slice(0, 1200), note: h.title || h.documentId, title: `A passage beside ${refWords(sheet, s.value ?? s.sel!)}` })}>
                        Keep beside {refWords(sheet, s.sel).slice(0, 18)}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </>
          ) : docs && !docs.length ? (
            <p className="text-[12.5px]">
              None yet. <a className="underline" href={href('/intake')}>Add papers in Intake</a>.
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
          <button type="button" className="btn btn-sm" onClick={() => keepNow('view')}>
            Save this view
          </button>
        )
      }
    >
      {pins.length > 0 && sheet && (
        <label className="flex items-center gap-1.5 text-[12.5px] mb-2">
          <input type="checkbox" checked={!all} onChange={(e) => setAll(!e.target.checked)} /> On this record alone
        </label>
      )}
      {gone && (
        <p className="text-[12.5px] rounded-md border border-line px-3 py-2 mb-2" role="status">
          Pin removed.{' '}
          <button type="button" className="underline" onClick={() => { keep(gone); setGone(null); }}>
            Put it back
          </button>
        </p>
      )}
      {!list.length && (
        <p className="text-[13px] leading-[19px] text-ink-soft">
          A pin keeps a place on the sheet with the question you had there. Select something and choose Pin. It opens later on the same run, as you saw it.
        </p>
      )}
      <ul className="space-y-1.5">
        {list.map((p) => {
          const rec = records?.find((r) => r.id === p.flowsheetId);
          return (
            <li key={p.id} className="rounded-lg border border-line px-3 py-2" data-testid="pin-row">
              <button type="button" className="w-full text-left disabled:cursor-default" disabled={records !== null && !rec} onClick={() => void reopen(p)}>
                <span className="block text-[13.5px] leading-[18px] font-medium break-words">{p.title}</span>
                {p.question && p.question !== p.title && <span className="block text-[12.5px] leading-[17px] mt-0.5">{p.question}</span>}
                {p.excerpt && <span className="block text-[12.5px] leading-[17px] mt-1 border-l-2 border-violet pl-2 line-clamp-3">{p.excerpt}</span>}
                <span className="block text-[12px] text-ink-soft mt-1">
                  {p.kind === 'view' ? 'View' : p.probe ? 'Relationship' : p.trace ? 'Value' : p.compareTo ? 'Comparison' : p.turnId ? 'Answer' : 'Place'} in {rec?.title ?? 'a record this project no longer lists'}
                </span>
              </button>
              <div className="flex items-center justify-between text-[12px] text-ink-soft mt-0.5">
                <span>
                  {p.by}, {day(p.at)}
                </span>
                <button type="button" className="p-1 hover:text-ink" aria-label={`Remove the pin ${p.title}`} onClick={() => { drop(p.id); setGone(p); }}>
                  <Trash2 size={13} />
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </Left>
  );
}

