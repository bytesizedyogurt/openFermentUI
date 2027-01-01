// What is over the drawing: its title and run, the lens in hand, the tools, the camera, the legend and the status
// line. Each control says its name and its key.
import { useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import {
  BookOpenText,
  ChevronDown,
  ChevronUp,
  Coins,
  Droplets,
  Flame,
  GitCompareArrows,
  History,
  ListChecks,
  Loader2,
  Maximize,
  Minus,
  MousePointer2,
  Pin,
  Plus,
  Scale,
  Scan,
  SlidersHorizontal,
  Snowflake,
  Sparkles,
  Spline,
  Table2,
  Thermometer,
  TriangleAlert,
  Undo2,
  Waves,
  Workflow,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { PlannedTools } from '@/components/PlannedCard';
import { Popover, closePopover, cx } from '@/components/ui';
import { isImpossible, plantName, type FlowsheetSheet } from '@/lib/sheet';
import type { RunReport } from '@/lib/studies';
import { placeName, placeOf } from '@/lib/studyPlaces';
import { useStore } from '@/store';
import { askAbout } from './bits';
import { textScale, tooFar } from './camera';
import type { CanvasHandle, Insets } from './Canvas';
import { DraftLine } from './DraftLine';
import { plural, showValue, words } from './format';
import { titleOnSheet } from './runNames';
import { realRef } from './graph';
import { toSheet } from './held';
import { BASIS_WORDS, bases, lensesOf, type Key, type LensView } from './lens';
import { openLoop } from './LoopPanel';
import { loopHere, piped } from './loopPlan';
import { besideOf, diffsOf, samePlant, type Marks } from './marks';
import type { Plan } from './plan';
import { LookButtons } from './scale/Door';
import { useScale } from './scale/store';
import { nextStep, runName as runOf, stageOf, useSheet, type Drawer, type Lens, type Stage, type Tool } from './state';
import { tell } from './tell';

export const LENSES: { id: Lens; label: string; icon: LucideIcon }[] = [
  { id: 'process', label: 'Process', icon: Workflow },
  { id: 'temperature', label: 'Temperature', icon: Thermometer },
  { id: 'flow', label: 'Flow', icon: Waves },
  { id: 'duty', label: 'Duty', icon: Zap },
  { id: 'cost', label: 'Cost', icon: Coins },
  { id: 'evidence', label: 'Evidence', icon: Scale },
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

/** What is drawn, by its plain name: the plant, one of its areas, or a utility loop, which one run of a comparison may lack. */
function drawnName(sheet: FlowsheetSheet, beside: FlowsheetSheet | null, scope: { area: string | null; loop?: string | null }): string {
  return loopHere(sheet, beside, scope.loop)?.loop.label ?? sheet.areas.find((a) => a.id === scope.area)?.label ?? plantName(sheet.title);
}

/** Whose numbers these are: the scenario's name, the package's own run, or the kind of file. */
export const runName = (sheet: FlowsheetSheet): string => titleOnSheet(sheet);

/** What the title is set out for: the width it has, and whether the side panel covers the views. */
interface TitleOn {
  room: number;
  covered: boolean;
}
/** Under this width the views take their own row under the title. */
const WRAPS = 880;
/** Under this width the tables take their own row under the run, and the two buttons stand with the run. */
const STACKED = 1300;
/** The room the title takes at the top of the stage, which the drawing keeps clear; `lines`: how many about the record or its draft are under it. */
export const titleRoom = (on: TitleOn, lines: number) => (on.room < STACKED ? 118 : 94) + 24 * lines + (on.room < WRAPS && !on.covered ? 44 : 0);
/** Under this width, with a drawer and the panel both open, the foot of the drawing keeps its buttons only. */
const SLIM = 540;

const LINK = 'inline-flex items-center gap-1.5 h-7 px-2 rounded-btn text-table-dense text-ink-soft hover:text-ink hover:bg-ink/[0.06] whitespace-nowrap';

/** The title and the views. The views step aside while the panel covers their side of a narrow window. */
export function TitleBar({ sheet, report, free, on }: { sheet: FlowsheetSheet; report: RunReport | null; free: Insets; on: TitleOn }) {
  const s = useSheet();
  const why = lensesOf(sheet, report);
  const { room, covered } = on;
  const stacked = room < STACKED;
  const c = s.compare;
  const run = s.runs?.find((r) => r.id === sheet.runId);
  return (
    <div className="absolute top-0 z-[9] px-4 pt-3.5 flex flex-wrap items-start justify-between gap-x-6 gap-y-2 pointer-events-none" style={{ left: free.left, right: covered ? free.right : 0 }}>
      <div className="min-w-0 basis-[430px] grow max-w-[720px]">
        <div className="of-title pointer-events-auto w-fit max-w-full">
          <div className="flex items-center gap-3">
            <h1 className="min-w-0 text-[24px] leading-[30px] font-semibold tracking-[-0.015em] truncate" title={sheet.title} data-testid="sheet-title">
              {drawnName(sheet, besideOf(c), s.scope)}
            </h1>
            {!stacked && <Next />}
          </div>
          <div className="flex items-center gap-2 mt-0.5">
            {c ? (
              <div className="inline-flex of-float !shadow-none p-0.5" role="radiogroup" aria-label="Run shown on the flowsheet" onKeyDown={walk}>
                {(['base', 'other'] as const).map((k) => (
                  <button key={k} type="button" role="radio" aria-checked={c.showing === k} tabIndex={c.showing === k ? 0 : -1} className="of-tool !h-7 !text-label" title={`${runName(c[k])}, run ${c[k].runId?.slice(0, 6) ?? 'none'}`} onClick={() => s.showSide(k)}>
                    {k === 'base' ? 'Baseline' : 'Alternative'}
                    {c[k].runId && <span className="font-num text-caption">{c[k].runId!.slice(0, 6)}</span>}
                  </button>
                ))}
              </div>
            ) : (
              <button type="button" className={cx(LINK, '-ml-2 max-w-[calc(100%+8px)] min-w-0')} aria-expanded={s.drawer === 'runs'} onClick={() => s.set({ drawer: s.drawer === 'runs' ? null : 'runs', choosing: false })} data-testid="run-line" title={`${runName(sheet)}${run ? `, run on ${day(run.at)}` : ''}. Choose another run or record.`}>
                <History size={15} className="shrink-0" aria-hidden />
                <span className="truncate">{runName(sheet)}</span>
                <span aria-hidden>/</span>
                <span className="font-num text-label">{sheet.runId ? `RUN ${sheet.runId.slice(0, 6)}` : sheet.sffVersion ? `SFF ${sheet.sffVersion}` : 'NO RUN'}</span>
                <ChevronDown size={14} className="shrink-0" aria-hidden />
              </button>
            )}
            {stacked ? <Next /> : <Ways sheet={sheet} ruled />}
          </div>
          {stacked && <Ways sheet={sheet} />}
          {!sheet.runnable && <ReadOnly />}
          <General sheet={sheet} />
          {/* The panel says the same at its own head while it stands open. */}
          {(!s.sideOpen || s.reviewing) && <DraftLine />}
        </div>
      </div>
      <div className={cx('pointer-events-auto flex gap-1.5 ml-auto', room < WRAPS ? 'flex-wrap justify-end' : 'flex-col items-end', covered && 'hidden')}>
        <div className="of-float p-[3px] inline-flex" role="radiogroup" aria-label="Data shown on the flowsheet" onKeyDown={walk}>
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
              {room >= 960 && <l.icon size={15} aria-hidden />}
              {l.label}
            </button>
          ))}
          <PlannedTools home="flowsheet" kind="lens" />
        </div>
        <div className="flex gap-1.5">
          {s.scope.area === null && !s.scope.loop && sheet.areas.length > 1 && (
            <Switch label="Equipment shown" on={s.scope.grouped} of={[[true, 'By area'], [false, 'Every unit']]} onChoose={(grouped) => s.goScope({ area: null, grouped }, { frame: 'fit' })} testid="group-toggle" />
          )}
          {s.lens === 'flow' && !s.scope.loop && bases(sheet).length > 1 && (
            <Switch label="Flow basis" on={s.basis} of={bases(sheet).map((b) => [b, BASIS_WORDS[b]])} onChoose={(basis) => s.set({ basis })} />
          )}
        </div>
      </div>
    </div>
  );
}

/** A choice of a few, all in sight. */
export function Switch<T extends string | boolean>({ label, on, of, onChoose, testid }: { label: string; on: T; of: [T, string][]; onChoose: (v: T) => void; testid?: string }) {
  return (
    <div className="of-float p-[2px] inline-flex" role="radiogroup" aria-label={label} onKeyDown={walk} data-testid={testid}>
      {of.map(([v, words]) => (
        <button key={words} type="button" role="radio" aria-checked={v === on} tabIndex={v === on ? 0 : -1} className="of-tool !h-7 !min-w-0 !px-2 !text-label" onClick={() => v !== on && onChoose(v)}>
          {words}
        </button>
      ))}
    </div>
  );
}

/** What the lime button does next, by where the run on the sheet stands. */
const NEXT: Record<Stage, { label: string; title: string; icon: LucideIcon }> = {
  none: { label: 'New scenario', title: 'Edit inputs from this run in a new draft', icon: Plus },
  fixed: { label: 'New scenario', title: 'This record has no runnable model. Open to choose a run to start from', icon: Plus },
  draft: { label: 'Review draft', title: 'Review changed inputs before running', icon: ListChecks },
  running: { label: 'View run', title: 'The draft is running. Open it to see its progress', icon: Loader2 },
  refused: { label: 'Review draft', title: 'The run did not finish. The draft is saved, with the reason.', icon: TriangleAlert },
  done: { label: 'Compare result', title: 'The draft run is complete. Compare it with the baseline', icon: GitCompareArrows },
  compare: { label: 'Back', title: 'Close the comparison and restore your view and selection', icon: Undo2 },
};

/** Compare this run with another, and the next step of a scenario. */
function Next() {
  const s = useSheet();
  const stage = stageOf(s);
  const next = NEXT[stage];
  return (
    <span className="flex items-center gap-1.5 shrink-0">
      {!s.compare && (
        <button type="button" className="btn btn-sm !h-7" onClick={() => s.set({ drawer: 'runs', choosing: true })} title="Compare this run with another (C)" data-testid="compare">
          <GitCompareArrows size={14} aria-hidden /> Compare
        </button>
      )}
      <button type="button" className="btn btn-sm btn-primary !h-7" onClick={nextStep} title={next.title} data-stage={stage} data-testid="new-scenario-draft">
        <next.icon size={14} className={cx(stage === 'running' && 'motion-safe:animate-spin')} aria-hidden />
        {/* The way back names the run it goes to. */}
        {s.compare ? `Back to ${runOf(s.compare.before.runId)}` : next.label}
      </button>
    </span>
  );
}

/** What opens from the title: the results of the run, its utility loops, and the tables of the record. */
function Ways({ sheet, ruled }: { sheet: FlowsheetSheet; ruled?: boolean }) {
  const s = useSheet();
  const whole = s.scope.area === null && !s.scope.loop;
  const ran = sheet.results.length > 0 && whole;
  return (
    <div className={cx('flex items-center gap-0.5', ruled ? 'shrink-0 border-l border-line pl-1.5' : 'flex-wrap -ml-2')}>
      {!whole && (
        <button type="button" className={LINK} onClick={() => s.goScope({ area: null, grouped: s.scope.grouped }, { sel: s.scope.area ? `area:${s.scope.area}` : realRef(s.sel), frame: 'fit' })} data-testid="whole-plant">
          <Maximize size={14} aria-hidden /> Whole plant
        </button>
      )}
      {ran && (
        <button
          type="button"
          className={LINK}
          onClick={() => {
            void s.investigate(null);
            s.set({ sel: null, region: [], walk: null, reviewing: false, sideOpen: true, side: 'inspector' });
          }}
          title="Price, product and cost results for this run"
          data-testid="results"
        >
          <ListChecks size={14} aria-hidden /> Results
        </button>
      )}
      {sheet.loops.length > 0 && (
        <Popover
          openOnHover={false}
          width={348}
          label="Utilities"
          trigger={(p) => (
            <button {...p} type="button" className={LINK} title="Heating and cooling loops and their loads" data-testid="utilities">
              <Droplets size={14} aria-hidden /> Utilities <ChevronDown size={13} aria-hidden />
            </button>
          )}
        >
          <LoopList sheet={sheet} />
        </Popover>
      )}
      {DRAWERS.filter((d) => d.id !== 'runs' || s.compare).map((d) => (
        <button key={d.id} type="button" className={cx(LINK, s.drawer === d.id && '!text-ink bg-ink/[0.06]')} aria-expanded={s.drawer === d.id} title={d.does} onClick={() => s.set({ drawer: s.drawer === d.id ? null : d.id, choosing: false })} data-testid={d.id}>
          <d.icon size={14} aria-hidden /> {d.label}
        </button>
      ))}
    </div>
  );
}

/** The tables that open over the drawing. A comparison has its own pair where the run line stands, so the runs open from here. */
const DRAWERS: { id: Drawer; label: string; icon: LucideIcon; does: string }[] = [
  { id: 'runs', label: 'Runs', icon: History, does: 'Runs and records of this project' },
  { id: 'streams', label: 'Streams', icon: Table2, does: 'Table of all streams (S)' },
  { id: 'sources', label: 'Sources', icon: BookOpenText, does: 'Sources of this record and its inputs' },
  { id: 'pins', label: 'Pins', icon: Pin, does: 'Saved values and views' },
];

/** Each utility loop of the plant with its load, its supplier and how many units draw on it. */
export function LoopList({ sheet }: { sheet: FlowsheetSheet }) {
  const s = useSheet();
  return (
    <ul className="-m-1" aria-label="Utility loops" data-testid="loop-list">
      {sheet.loops.map((l) => (
        <li key={l.id}>
          <button
            type="button"
            className={cx('w-full flex items-start gap-3 text-left rounded-btn px-2 py-2 hover:bg-ink/5', s.scope.loop === l.id && 'bg-ink/[0.07]')}
            aria-current={s.scope.loop === l.id ? 'true' : undefined}
            onClick={(e) => {
              openLoop(l);
              // The keyboard goes on in the drawing the choice opens.
              toSheet();
              closePopover(e);
            }}
            data-testid="loop-choice"
            data-loop={l.id}
          >
            {l.kind === 'cooling' ? <Snowflake size={16} className="text-[rgb(var(--pipe))] shrink-0 mt-0.5" aria-label="Cooling" /> : <Flame size={16} className="text-[rgb(var(--pipe-return))] shrink-0 mt-0.5" aria-label="Heating" />}
            <span className="min-w-0 flex-1">
              <span className="block text-control leading-[18px] font-medium">{l.label}</span>
              <span className="block text-caption text-ink-soft">
                {plural(l.users.filter(piped).length, 'unit')}
                {l.supplier ? `, supplied by ${l.supplier}` : ', supplier not recorded'}
              </span>
            </span>
            <span className="font-num text-table-dense whitespace-nowrap">{l.load ? words(showValue(l.load, s.units)) : <span className="font-sans italic text-ink-soft">no load</span>}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The site a study refers to, where the sheet shows what a general model gave: the two are apart, since no site has a
 *  verified model of its own. Null where the study has none. */
export function useGeneral(sheet: FlowsheetSheet | null): string | null {
  const place = useStore((x) => (x.stateSeen ? placeOf(x.contexts) : null));
  return sheet?.runId && place ? placeName(place) : null;
}
function General({ sheet }: { sheet: FlowsheetSheet }) {
  const site = useGeneral(sheet);
  if (!sheet.runId) return null;
  const says = `General process model. It represents no specific facility.${site ? ` Site: ${site}.` : ''}`;
  return (
    // One line. The second sentence stands whole alongside the first, or stays under the pointer where there is no
    // room for it.
    <p className="text-table-dense leading-[19px] h-[19px] overflow-hidden flex flex-wrap gap-x-1 text-ink-soft" title={says} data-testid="general-model">
      <span className="text-ink font-medium truncate max-w-full">General process model. It represents no specific facility.</span>
      {site && <span className="max-w-full">Site: {site}.</span>}
    </p>
  );
}

/** Said once, by the title: what a record without a model still answers, and where to go to change something. */
function ReadOnly() {
  const s = useSheet();
  return (
    <p className="text-table-dense leading-[19px] text-ink-soft" data-testid="read-only">
      Read only. You can trace and pin values. To edit inputs,{' '}
      <button type="button" className="underline decoration-dotted underline-offset-2 hover:text-ink" onClick={() => s.set({ drawer: 'runs', choosing: false })}>
        open a run
      </button>
      .
    </p>
  );
}

export const day = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

const TOOLS: { id: Tool; label: string; key: string; icon: LucideIcon; does: string }[] = [
  { id: 'pick', label: 'Pick', key: 'V', icon: MousePointer2, does: 'Select equipment, streams and areas' },
  { id: 'probe', label: 'Probe', key: 'P', icon: Spline, does: 'Show how two units or streams are related' },
];

const Rule = () => <span className="w-px h-6 bg-line mx-1 shrink-0" aria-hidden />;

/** The controls along the foot of the drawing: the camera at the left, the tools in the middle, the legend at the right. */
export function FootBar({ free, children }: { free: Insets; children: ReactNode }) {
  return (
    <div className="absolute z-[9] grid items-end gap-3 pointer-events-none [&>*]:pointer-events-auto" style={{ left: free.left + 16, right: 16, bottom: free.bottom - 56, gridTemplateColumns: 'minmax(max-content,1fr) auto minmax(0,1fr)' }}>
      {children}
    </div>
  );
}

export function ToolStrip({ tight }: { tight: boolean }) {
  const s = useSheet();
  return (
    <div className="of-float of-tools p-[3px] inline-flex items-center" role="toolbar" aria-label="Tools">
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
  );
}

export function CameraCluster({ canvas, scale, tight, width }: { canvas: CanvasHandle | null; scale: number; tight: boolean; width: number }) {
  const s = useSheet();
  return (
    <div className="of-float p-[3px] inline-flex items-center justify-self-start" role="group" aria-label="View">
      <button type="button" className="of-tool !px-0" aria-label="Zoom out" title="Zoom out (−)" onClick={() => canvas?.zoom(1 / 1.25)}>
        <Minus size={15} aria-hidden />
      </button>
      {width >= 1130 && (
        <span className="font-num text-label w-[42px] text-center" aria-live="off">
          {Math.round(scale * 100)}%
        </span>
      )}
      <button type="button" className="of-tool !px-0" aria-label="Zoom in" title="Zoom in (+)" onClick={() => canvas?.zoom(1.25)}>
        <Plus size={15} aria-hidden />
      </button>
      <Rule />
      <button type="button" className="of-tool" aria-label="Fit" title="Fit the flowsheet to the window (F)" aria-keyshortcuts="F" onClick={() => canvas?.fit()} data-testid="sheet-fit">
        <Scan size={15} aria-hidden /> {!tight && 'Fit'}
      </button>
      <Rule />
      <LookButtons tight={width < SLIM} />
      <Rule />
      <button type="button" className="of-tool !px-0" aria-label="Previous view" title={s.past.length ? 'Previous view (B)' : 'There is no previous view'} aria-keyshortcuts="B" aria-disabled={!s.past.length} onClick={() => (s.past.length ? s.back() : tell('There is no previous view.'))} data-testid="sheet-back">
        <Undo2 size={16} aria-hidden />
      </button>
    </div>
  );
}

/** The closed side panel's own tabs, at the edge it opens from. */
export function EdgeTabs({ under }: { under: number }) {
  const set = useSheet((s) => s.set);
  // A view of another scale is over the sheet, and the panel opens from there too.
  const staged = useScale((s) => s.stop !== null);
  const tab = 'w-full flex flex-col items-center gap-1 py-2.5 text-[11.5px] leading-[14px] font-medium text-ink-soft hover:text-ink hover:bg-ink/[0.05]';
  return (
    <div className={cx('absolute right-0 -translate-y-1/2 w-[62px] of-float !rounded-r-none !border-r-0 overflow-hidden divide-y divide-line', staged ? 'z-[17]' : 'z-[10]')} style={{ top: `calc(50% - ${under / 2}px)` }} role="group" aria-label="Side panel" data-over-scale data-testid="edge-tabs">
      <button type="button" className={tab} title="Open the inspector (I)" onClick={() => set({ sideOpen: true, side: 'inspector' })} data-testid="edge-inspector">
        <SlidersHorizontal size={17} aria-hidden /> Inspector
      </button>
      <button type="button" className={tab} title="Open Postdoc (A)" onClick={askAbout} data-testid="edge-postdoc">
        <Sparkles size={17} className="text-violet" aria-hidden /> Postdoc
      </button>
    </div>
  );
}

/** A line of the legend: a lens's own key, or a mark of the drawing that every lens keeps. */
type Entry = Key | { look: 'several'; text: string } | { look: 'finding'; text: string };

function Swatch({ k }: { k: Entry }) {
  if (k.look === 'several')
    return (
      <svg width={26} height={10} className="shrink-0" aria-hidden>
        <path d="M1 3H25M1 7H25" stroke="rgb(var(--pipe-quiet))" strokeWidth={1.6} />
      </svg>
    );
  if (k.look === 'finding')
    return (
      <svg width={26} height={14} viewBox="-13 -8 26 14" className="shrink-0" aria-hidden>
        <path className="of-finding" d="M0 -7L7 5H-7ZM0 -2.4V1M0 3V3.1" strokeWidth={1.4} />
      </svg>
    );
  if (k.look === 'band') return <span className="w-[26px] h-3 rounded-tag shrink-0" style={{ background: k.colour }} aria-hidden />;
  if (k.look === 'mark')
    return (
      <span className="w-[26px] text-center text-caption leading-none shrink-0" style={{ color: k.colour }} aria-hidden>
        {k.mark ?? '●'}
      </span>
    );
  return (
    <svg width={26} height={10} className="shrink-0" aria-hidden>
      <line x1={1} x2={25} y1={5} y2={5} stroke={k.colour} strokeWidth={k.width ?? 4} strokeDasharray={k.look === 'dash' ? '4 3' : undefined} />
      {k.returns && <path d="M21 5L12 0.4L14 5L12 9.6ZM14 5L5 0.4L7 5L5 9.6Z" fill={k.colour} />}
    </svg>
  );
}

export function Legend({ view, plan, marks, scale, tight, unsaid }: { view: LensView; plan: Plan; marks: Marks; scale: number; tight: boolean; unsaid: number }) {
  const [open, setOpen] = useState(!tight);
  const { compare, basis, units } = useSheet();
  const moved = useMemo(() => (compare ? [...diffsOf(compare, view.lens, basis, units, view.loop?.id).values()].filter((b) => b.mark).length : null), [compare, view.lens, basis, units, view.loop]);
  // A mark is explained where one is drawn: a recycle inside a closed area shows none, and far off no reading stands.
  const s = Math.min(textScale(scale), plan.words);
  const far = tooFar(plan, s);
  const bands = view.keys.filter((k) => k.look === 'band');
  const keys: Entry[] = [
    ...view.keys.filter((k) => (!k.returns || plan.pipes.some((p) => p.returns)) && !(far && k.look === 'mark')),
    ...(!view.loop && plan.pipes.some((p) => p.streams.length > 1) ? [{ look: 'several' as const, text: 'Several streams drawn as one' }] : []),
    ...(plan.nodes.some((n) => n.kind === 'unit' && marks.never.has(n.ref)) ? [{ look: 'finding' as const, text: 'Physically impossible input' }] : plan.nodes.some((n) => n.kind === 'unit' && marks.finding.has(n.ref)) ? [{ look: 'finding' as const, text: 'The format check has a finding' }] : []),
  ];
  const subject = { process: view.loop ? 'duties, flows and temperatures' : 'heat and mass flows', temperature: 'temperature', flow: 'flow', duty: 'heat', cost: 'installed cost', evidence: null }[view.lens];
  return (
    <div className={cx('of-float px-3 py-1.5', open ? 'w-[230px]' : 'max-w-[230px]')} data-testid="sheet-legend">
      <button type="button" className="w-full flex items-center justify-between gap-3 text-caption leading-5 font-semibold min-h-[24px]" aria-expanded={open} aria-label={`Legend: ${view.title}`} onClick={() => setOpen(!open)}>
        {open ? `Legend: ${view.title.toLowerCase()}` : 'Legend'}
        {open ? <ChevronDown size={13} aria-hidden /> : <ChevronUp size={13} aria-hidden />}
      </button>
      {/* Folded, a lens that speaks by colour keeps its scale in sight. */}
      {!open && bands.length > 0 && (
        <span className="block pb-0.5" data-testid="legend-scale">
          <span className="flex h-2 rounded-tag overflow-hidden" aria-hidden>
            {bands.map((k) => <i key={k.text} className="flex-1" style={{ background: k.colour }} />)}
          </span>
          <span className="mt-0.5 flex justify-between text-small leading-[13px] tnum text-ink-soft">
            <span>{bands[0].text.split('–')[0]}</span>
            <span>{bands[bands.length - 1].text.split('–')[1]}</span>
          </span>
        </span>
      )}
      {open && (
        <div className="pb-1">
          <ul className="space-y-1 mt-0.5">
            {keys.map((k) => (
              <li key={k.text} className="flex items-center gap-2 text-caption">
                <Swatch k={k} />
                {k.text}
              </li>
            ))}
          </ul>
          {moved !== null && subject && (
            <p className="flex items-center gap-2 text-caption mt-1 text-violet font-medium">
              {!samePlant(compare!) ? 'The runs are not from the same plant, so differences are not marked' : moved ? `▲ ▼ Alternative relative to baseline: ${subject}` : `No differences in ${subject}`}
            </p>
          )}
          {(view.note || far) && (
            <p className="text-[11.5px] leading-[15px] text-ink-soft mt-1.5">
              {far ? 'Zoom in to see tags and values, or point at a unit or pipe.' : `${view.note}${unsaid ? ' Some labels are hidden. Zoom in to see them.' : ''}`}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function StatusBar({ sheet, plan, unsaid }: { sheet: FlowsheetSheet; plan: Plan; unsaid: number }) {
  const s = useSheet();
  const shown = plan.nodes.filter((n) => n.kind === 'unit').length;
  const never = sheet.findings.filter(isImpossible).length;
  return (
    <div className="h-7 shrink-0 border-t border-line bg-surface-1 px-3 flex items-center gap-4 text-caption text-ink-soft whitespace-nowrap overflow-hidden" data-testid="sheet-status">
      {/* What does not fit on the line goes whole, the last named first. */}
      <div className="flex-1 min-w-0 h-7 leading-7 flex flex-wrap gap-x-4 overflow-hidden">
        <span>
          {s.scope.loop ? `${plural(shown, 'unit')} drawn here, ` : s.scope.area !== null ? `${plural(shown, 'unit')} here, ` : ''}
          {plural(sheet.units.length, 'unit')} and {plural(sheet.streams.length, 'stream')} in the plant
        </span>
        {never > 0 && <span className="text-signal-error font-medium">{plural(never, 'impossible input')}</span>}
        {unsaid > 0 && <span title="Zoom in, or point at a unit or pipe, to see its label">{plural(unsaid, 'label')} hidden at this size</span>}
        {sheet.recycles.length > 0 && <span>{plural(sheet.recycles.length, 'recycle')}</span>}
      </div>
      {s.listProblem && <span className="text-signal-warn truncate">The list of runs did not load.</span>}
      <button type="button" className="shrink-0 min-h-6 hover:text-ink underline decoration-dotted underline-offset-2" onClick={() => s.set({ units: s.units === 'plant' ? 'recorded' : 'plant' })} title="Changes the display units. Recorded values stay the same.">
        Units: {s.units === 'plant' ? 't/h, MW' : 'as recorded'}
      </button>
    </div>
  );
}
