// What stands over the drawing: its title and run, the lens in hand, the tools, the camera, the legend and the
// status line. Each control says its name and its key.
import { useMemo, useState, type KeyboardEvent } from 'react';
import { BoxSelect, ChevronDown, ChevronUp, Hand, Maximize, Minus, MousePointer2, Plus, Spline, Undo2 } from 'lucide-react';
import { cx } from '@/components/ui';
import type { FlowsheetSheet } from '@/lib/sheet';
import type { RunReport } from '@/lib/studies';
import type { CanvasHandle, Insets } from './Canvas';
import { plural } from './format';
import { BASIS_WORDS, bases, lensesOf, type Key, type LensView } from './lens';
import { diffsOf } from './marks';
import type { Plan } from './plan';
import { draftOf, useSheet, type Lens, type Tool } from './state';

export const LENSES: { id: Lens; label: string }[] = [
  { id: 'process', label: 'Process' },
  { id: 'temperature', label: 'Temperature' },
  { id: 'flow', label: 'Flow' },
  { id: 'duty', label: 'Duty' },
  { id: 'cost', label: 'Cost' },
  { id: 'evidence', label: 'Evidence' },
];

/** The arrow keys walk a group of choices, which is one stop for Tab. */
function walk(e: KeyboardEvent<HTMLDivElement>) {
  const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  if (!by) return;
  const all = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role=radio]:not(:disabled)')];
  const next = all[(all.indexOf(e.target as HTMLButtonElement) + by + all.length) % all.length];
  e.preventDefault();
  next?.focus();
  next?.click();
}

export function TitleBar({ sheet, report, free }: { sheet: FlowsheetSheet; report: RunReport | null; free: Insets }) {
  const s = useSheet();
  const draft = useSheet(draftOf);
  const run = s.runs?.find((r) => r.id === sheet.runId);
  const why = lensesOf(sheet, report);
  const area = sheet.areas.find((a) => a.id === s.scope.area);
  const c = s.compare;
  return (
    <div className="absolute top-0 right-0 z-[9] px-4 pt-3.5 flex flex-wrap items-start justify-between gap-x-6 gap-y-2 pointer-events-none" style={{ left: free.left }}>
      <div className="min-w-0 basis-[290px] grow max-w-[560px]">
        <div className="pointer-events-auto w-fit max-w-full rounded-lg bg-[rgb(var(--sheet)/0.88)] px-2 -mx-2 py-1 -my-1">
          <h1 className="text-[22px] leading-[27px] font-semibold tracking-[-0.01em] truncate" title={sheet.scenarioTitle ?? sheet.title} data-testid="sheet-title">
            {area ? area.label : (sheet.scenarioTitle ?? sheet.title)}
          </h1>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1 text-[13px] text-ink-soft">
            {c ? (
              <div className="inline-flex of-float !shadow-none p-0.5" role="radiogroup" aria-label="Which run the sheet shows" onKeyDown={walk}>
                {(['base', 'other'] as const).map((k) => (
                  <button key={k} type="button" role="radio" aria-checked={c.showing === k} tabIndex={c.showing === k ? 0 : -1} className="of-tool !h-7 !text-[12.5px]" onClick={() => s.showSide(k)}>
                    {k === 'base' ? 'Baseline' : 'Alternative'}
                  </button>
                ))}
              </div>
            ) : (
              <button type="button" className="inline-flex items-center gap-1 hover:text-ink" onClick={() => s.set({ drawer: s.drawer === 'runs' ? null : 'runs', choosing: false })} data-testid="run-line" title="Choose another run or record">
                {sheet.runId ? (
                  <span>
                    Run{' '}
                    <span className="font-num">{sheet.runId.slice(0, 6)}</span>
                    {run && <>, {day(run.at)}</>}
                  </span>
                ) : sheet.origin === 'library' ? (
                  'Library record'
                ) : (
                  'Imported record'
                )}
                <ChevronDown size={13} aria-hidden />
              </button>
            )}
            {area && (
              <button type="button" className="underline decoration-dotted underline-offset-2 hover:text-ink" onClick={() => s.goScope({ area: null, grouped: s.scope.grouped }, { sel: `area:${area.id}`, frame: 'fit' })}>
                Whole plant
              </button>
            )}
            {!area && sheet.areas.length > 1 && (
              <button type="button" className="underline decoration-dotted underline-offset-2 hover:text-ink" onClick={() => s.goScope({ area: null, grouped: !s.scope.grouped }, { frame: 'fit' })} data-testid="group-toggle">
                {s.scope.grouped ? 'Show every unit' : 'Group by area'}
              </button>
            )}
            {!!(draft && (draft.changes.length || draft.future.length)) && !s.reviewing && !c && (
              <button type="button" className="rounded-md bg-violet-wash text-violet font-medium px-2 py-0.5 hover:underline" onClick={() => s.set({ reviewing: true, sideOpen: true, side: 'inspector' })} data-testid="draft-chip">
                {draft.status === 'running' ? 'Draft running' : draft.status === 'done' ? 'Draft ran: see it' : `Draft: ${plural(draft.changes.length, 'change')}`}
              </button>
            )}
          </div>
        </div>
      </div>
      <div className="pointer-events-auto flex flex-col items-end gap-1.5 ml-auto">
        <div className="of-float p-[3px] inline-flex" role="radiogroup" aria-label="What the sheet shows" onKeyDown={walk}>
          {LENSES.map((l, i) => (
            <button
              key={l.id}
              type="button"
              role="radio"
              aria-checked={s.lens === l.id}
              tabIndex={s.lens === l.id ? 0 : -1}
              className="of-tool !px-2.5 !h-8"
              disabled={!!why[l.id]}
              title={why[l.id] ?? `${l.label} (${i + 1})`}
              onClick={() => s.set({ lens: l.id })}
              data-testid={`lens-${l.id}`}
            >
              {l.label}
            </button>
          ))}
        </div>
        {s.lens === 'flow' && bases(sheet).length > 1 && (
          <div className="of-float p-[2px] inline-flex" role="radiogroup" aria-label="Flow basis" onKeyDown={walk}>
            {bases(sheet).map((b) => (
              <button key={b} type="button" role="radio" aria-checked={s.basis === b} tabIndex={s.basis === b ? 0 : -1} className="of-tool !h-7 !min-w-0 !px-2 !text-[12.5px]" onClick={() => s.set({ basis: b })}>
                {BASIS_WORDS[b]}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export const day = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

const TOOLS: { id: Tool; label: string; key: string; icon: typeof Hand; does: string }[] = [
  { id: 'pick', label: 'Pick', key: 'V', icon: MousePointer2, does: 'Select equipment, streams and areas' },
  { id: 'pan', label: 'Pan', key: 'H', icon: Hand, does: 'Drag the drawing; or hold Space with any tool' },
  { id: 'probe', label: 'Probe', key: 'P', icon: Spline, does: 'Ask how two things are related' },
  { id: 'region', label: 'Circle', key: 'R', icon: BoxSelect, does: 'Draw round several units to read them together' },
];

export function ToolStrip({ free, tight }: { free: Insets; tight: boolean }) {
  const s = useSheet();
  return (
    <div className="absolute z-[9] right-0 flex justify-center pointer-events-none" style={{ left: free.left, bottom: free.bottom - 56 }}>
      <div className="pointer-events-auto of-float p-[3px] inline-flex" role="toolbar" aria-label="Tools">
        {TOOLS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={cx('of-tool', t.id === 'probe' && 'of-asking')}
            aria-pressed={s.tool === t.id}
            aria-label={t.label}
            aria-keyshortcuts={t.key}
            title={`${t.does} (${t.key})`}
            onClick={() => s.setTool(s.tool === t.id ? 'pick' : t.id)}
            data-testid={`tool-${t.id}`}
          >
            <t.icon size={16} aria-hidden />
            {!tight && t.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function CameraCluster({ free, canvas, scale }: { free: Insets; canvas: CanvasHandle | null; scale: number }) {
  const s = useSheet();
  return (
    <div className="absolute z-[9] of-float p-[3px] inline-flex items-center" style={{ left: free.left + 16, bottom: free.bottom - 56 }} role="group" aria-label="View">
      <button type="button" className="of-tool !px-0" aria-label="Zoom out" title="Zoom out (−)" onClick={() => canvas?.zoom(1 / 1.25)}>
        <Minus size={15} aria-hidden />
      </button>
      <span className="font-num text-[12px] w-[38px] text-center text-ink-soft" aria-live="off">
        {Math.round(scale * 100)}%
      </span>
      <button type="button" className="of-tool !px-0" aria-label="Zoom in" title="Zoom in (+)" onClick={() => canvas?.zoom(1.25)}>
        <Plus size={15} aria-hidden />
      </button>
      <button type="button" className="of-tool !px-0" aria-label="Fit the drawing" title="Fit the drawing (F)" onClick={() => canvas?.fit()} data-testid="sheet-fit">
        <Maximize size={15} aria-hidden />
      </button>
      <button type="button" className="of-tool !px-0" aria-label="Previous view" title="Previous view (B)" disabled={!s.past.length} onClick={s.back} data-testid="sheet-back">
        <Undo2 size={15} aria-hidden />
      </button>
    </div>
  );
}

function Swatch({ k }: { k: Key }) {
  if (k.look === 'band') return <span className="w-4 h-3 rounded-[2px] shrink-0" style={{ background: k.colour }} aria-hidden />;
  if (k.look === 'mark')
    return (
      <span className="w-4 text-center text-[12px] leading-none shrink-0" style={{ color: k.colour }} aria-hidden>
        {k.mark ?? '●'}
      </span>
    );
  return (
    <svg width={26} height={10} className="shrink-0" aria-hidden>
      <line x1={1} x2={25} y1={5} y2={5} stroke={k.colour} strokeWidth={k.width ?? 4} strokeDasharray={k.look === 'dash' ? '4 3' : undefined} />
    </svg>
  );
}

export function Legend({ view, free, tight }: { view: LensView; free: Insets; tight: boolean }) {
  const [open, setOpen] = useState(!tight);
  const { compare, basis, units } = useSheet();
  const moved = useMemo(() => (compare ? diffsOf(compare, view.lens, basis, units).size : null), [compare, view.lens, basis, units]);
  const subject = { process: 'mass flow', temperature: 'temperature', flow: 'flow', duty: 'heat duty', cost: 'installed cost', evidence: null }[view.lens];
  return (
    <div className="absolute z-[8] of-float px-2.5 py-1.5 max-w-[230px]" style={{ right: 16, bottom: free.bottom - 56 }} data-testid="sheet-legend">
      <button type="button" className="w-full flex items-center justify-between gap-3 text-[12px] font-semibold min-h-[24px]" aria-expanded={open} onClick={() => setOpen(!open)}>
        {view.title}
        {open ? <ChevronDown size={13} aria-hidden /> : <ChevronUp size={13} aria-hidden />}
      </button>
      {open && (
        <div className="pb-1">
          <ul className="space-y-1 mt-0.5">
            {view.keys.map((k) => (
              <li key={k.text} className="flex items-center gap-2 text-[12px] leading-[16px]">
                <Swatch k={k} />
                {k.text}
              </li>
            ))}
          </ul>
          {moved !== null && subject && (
            <p className="flex items-center gap-2 text-[12px] leading-[16px] mt-1 text-violet font-medium">
              {moved ? `▲ ▼ The alternative’s ${subject} against the baseline’s` : `The same ${subject} in both runs`}
            </p>
          )}
          {view.note && <p className="text-[11.5px] leading-[15px] text-ink-soft mt-1.5">{view.note}</p>}
        </div>
      )}
    </div>
  );
}

export function StatusBar({ sheet, plan }: { sheet: FlowsheetSheet; plan: Plan }) {
  const s = useSheet();
  const shown = plan.nodes.filter((n) => n.kind === 'unit').length;
  const failing = sheet.findings.filter((f) => f.status !== 'pass').length;
  return (
    <div className="h-7 shrink-0 border-t border-line bg-surface-1 px-3 flex items-center gap-4 text-[12px] text-ink-soft whitespace-nowrap overflow-hidden" data-testid="sheet-status">
      <span>
        {s.scope.area !== null ? `${plural(shown, 'unit')} here, ` : ''}
        {plural(sheet.units.length, 'unit')} and {plural(sheet.streams.length, 'stream')} in the plant
      </span>
      <span className="hidden lg:inline">{plural(sheet.recycles.length, 'recycle')}</span>
      {failing > 0 && <span className="hidden lg:inline">{plural(failing, 'format finding')}</span>}
      {!sheet.runnable && <span className="text-ink">Read only: no model behind it</span>}
      <span className="flex-1" />
      {s.listProblem && <span className="text-signal-warn truncate">The service is not answering; the sheet is as last read.</span>}
      <button type="button" className="hover:text-ink underline decoration-dotted underline-offset-2" onClick={() => s.set({ units: s.units === 'plant' ? 'recorded' : 'plant' })} title="Values stay as recorded; this changes how they are written">
        Units: {s.units === 'plant' ? 'plant' : 'as recorded'}
      </button>
    </div>
  );
}
