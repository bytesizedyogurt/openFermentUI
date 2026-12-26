// The project's first screen: one plant as a drawing, with everything the record says of it a selection away
// (ADR-019). The drawing keeps its place while panels, lenses, traces and comparisons come and go over it.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, FileUp, FlaskConical, Loader2, PanelRightClose, Sheet as SheetIcon, SlidersHorizontal, Sparkles } from 'lucide-react';
import { useStore } from '@/store';
import { href, navigate } from '@/router';
import { cx } from '@/components/ui';
import { parseRef, targetOf } from '@/lib/sheet';
import { askAbout } from '@/workspace/bits';
import { Canvas, type CanvasHandle, type Insets } from '@/workspace/Canvas';
import { AskEntry, CameraCluster, EdgeTabs, FootBar, LENSES, Legend, StatusBar, TitleBar, ToolStrip, titleRoom } from '@/workspace/Chrome';
import { ComparePanel } from '@/workspace/ComparePanel';
import { DraftLine } from '@/workspace/DraftLine';
import { DraftReview } from '@/workspace/DraftReview';
import { follow, neighbours, realRef } from '@/workspace/graph';
import { useHeld } from '@/workspace/held';
import { HeldPin, WIDTH } from '@/workspace/HeldPin';
import { Inspector } from '@/workspace/Inspector';
import { useReturnedFocus, useStepFocus } from '@/workspace/keepFocus';
import { thingsOf } from '@/workspace/keepPin';
import { lensView, lensesOf } from '@/workspace/lens';
import { besideOf, diffsOf, marksOf } from '@/workspace/marks';
import { PinsDrawer, RunsDrawer, SourcesDrawer, StreamsDrawer, drawerHeight } from '@/workspace/Panels';
import { planOf } from '@/workspace/plan';
import { Composer, PostdocDock } from '@/workspace/PostdocDock';
import { ContextForm } from '@/workspace/scale/ContextForm';
import { ScaleDoor } from '@/workspace/scale/Door';
import { StopPanel } from '@/workspace/scale/StopPanel';
import { useScale } from '@/workspace/scale/store';
import { useShape } from '@/workspace/shape';
import { changedInputs, draftOf, exists, recordName, useSheet } from '@/workspace/state';

const NO_CHANGES: never[] = [];

/** The side panel's width beside the drawing, and the strip its closed tabs keep at the edge. */
const SIDE = 384;
const EDGE = 66;
/** A window that gives the drawing and the panel less than this between them has room for one at a time. */
const NARROW = 826;

export function SheetScreen({ project, recordId, at }: { project: string; recordId?: string; at?: string }) {
  const s = useSheet();
  const pins = useStore((x) => x.pins);
  const name = useStore((x) => x.projects?.find((p) => p.id === project)?.name ?? project);
  const draft = useSheet(draftOf);
  // On the scale stage the drawing waits underneath, and the panel is about the view on the glass.
  const scaled = useScale((x) => x.stop);
  const writing = useScale((x) => !!x.form?.open);
  const held = useHeld((x) => !!x.held);
  const [canvas, setCanvas] = useState<CanvasHandle | null>(null);
  const [scale, setScale] = useState(1);
  const [size, setSize] = useState({ w: 0, h: 0, beside: 0 });
  const stage = useRef<HTMLDivElement>(null);
  const { sheet, enter, leave } = s;
  // A link names its record: the one left open earlier stays off the screen while the one asked for comes. A link that
  // brought nothing keeps the address, and asking again asks for the same record.
  const coming = !!recordId && sheet?.recordId !== recordId && (!!sheet || s.loading || !(s.problem || s.listProblem));
  const [asked, setAsked] = useState(0);
  /** The address gave up its record once the link was taken, and nothing is read again for that. */
  const taken = useRef(false);

  useEffect(() => {
    let live = true;
    void (async () => {
      if (!recordId) {
        if (!taken.current) await enter(project);
        taken.current = false;
        return;
      }
      const target = at ? targetOf(at) : null;
      await useSheet.getState().arrive(project, recordId, { sel: target, value: at && at !== target ? at : null }, () => live);
      if (!live) return;
      const { missing, sheet: now, recordId: opened, goTo, set } = useSheet.getState();
      if (!now && missing !== recordId) return;
      if (missing === recordId) set({ missing: null, astray: `The link names record ${recordId}. This project holds no such record; it may belong to another project.` });
      else if (now && opened === recordId && at) {
        // A review asked for while the plant was opening stays up.
        if (exists(now, target)) goTo(target!, { keepReview: true });
        // A run's own result stands on no one thing, so it opens where the sheet stands.
        else if (!exists(now, at)) set({ astray: `${sayRef(at)} is not on this record. The record itself is open.` });
      }
      taken.current = true;
      navigate('/', { replace: true });
    })();
    return () => {
      live = false;
      leave();
    };
  }, [project, recordId, at, asked, enter, leave]);

  const measure = useCallback(() => {
    const el = stage.current;
    // Both widths are read at once, so a panel on its way in never counts as a window of another shape.
    if (el) setSize({ w: el.clientWidth, h: el.clientHeight, beside: el.closest('[data-testid=sheet-screen]')!.clientWidth - el.clientWidth });
  }, []);
  useEffect(() => {
    if (!stage.current) return;
    const ro = new ResizeObserver(measure);
    ro.observe(stage.current);
    return () => ro.disconnect();
  }, [sheet === null || coming, measure]); // eslint-disable-line react-hooks/exhaustive-deps
  // The side panel has taken its room, or given it back, by the time it is drawn.
  useLayoutEffect(measure, [measure, s.sideOpen]);

  // Every run of a plant is set out alike, so two of them compare in place.
  const shape = useShape(size, size.beside, SIDE, size.w > 0);
  // A loop seats the units of both runs of a comparison, so each keeps its place whichever is shown.
  const beside = besideOf(s.compare);
  const plan = useMemo(() => (sheet ? planOf(sheet, s.scope, shape, beside) : null), [sheet, s.scope, shape, beside]);
  const areas = useMemo(() => new Map(sheet?.units.flatMap((u) => (u.area ? [[u.id, u.area] as const] : [])) ?? []), [sheet]);
  const pinned = useMemo(() => new Set(pins.filter((p) => p.flowsheetId === sheet?.recordId).flatMap((p) => thingsOf(p).flatMap((r) => [targetOf(r) ?? r, r]))), [pins, sheet]);
  const diff = useMemo(() => diffsOf(s.compare, s.lens, s.basis, s.units, s.scope.loop), [s.compare, s.lens, s.basis, s.units, s.scope.loop]);
  const set = useMemo(() => changedInputs(s.compare), [s.compare]);
  // A comparison marks what two finished runs set; a draft's own marks come back with its run.
  const changes = (s.compare ? null : draft?.changes) ?? NO_CHANGES;
  const marks = useMemo(() => (sheet ? marksOf(sheet, changes, diff, pinned, s.pathShown, set, s.units, s.compare?.showing ?? null) : null), [sheet, changes, diff, pinned, s.pathShown, set, s.units, s.compare?.showing]);
  const view = useMemo(() => (sheet ? lensView(sheet, s.lens, s.basis, s.units, s.report, plan?.loop?.loop) : null), [sheet, s.lens, s.basis, s.units, s.report, plan?.loop?.loop]);

  // The panel stands beside the stage. In a window too narrow for both it lies over the drawing: what is selected stays
  // clear of it, and the controls it covers go.
  const whole = size.w + size.beside;
  const over = s.sideOpen && whole < NARROW;
  // The stage is measured a moment after the panel opens, so what stands on it is set out for the width it comes to.
  const stageW = s.sideOpen && !over ? whole - SIDE : size.w;
  const leftOpen = s.drawer !== null && s.drawer !== 'streams';
  const left = leftOpen && stageW > 800 ? 340 : 0;
  const right = !s.sideOpen ? EDGE : size.beside < SIDE ? SIDE : 0;
  const under = s.drawer === 'streams' ? drawerHeight(size.h) : 0;
  const bottom = under + 72;
  const width = stageW - left;
  const tight = width < 760;
  // A loop's own words say what its lines are, so its legend opens where there is room for both.
  const folded = width < (s.scope.loop ? 1240 : 940) || under > 0;
  const title = { room: width, inside: !!(s.scope.area || s.scope.loop), covered: over };
  const top = titleRoom(title, !!sheet && (!sheet.runnable || (!s.compare && !!draft?.changes.length && !s.sideOpen)));
  const free: Insets = useMemo(() => ({ top, right, bottom, left }), [top, right, bottom, left]);
  // Words over the drawing stand beside the held result's card where there is room, so both are read.
  const by = left + 16 + WIDTH + 12;
  const room = size.w - right - by - 16;
  const handle = useCallback((h: CanvasHandle) => setCanvas(h), []);

  // What the side panel holds: another step is a panel of its own, read from its top. Two things swapped are the same step.
  const comparing = !!s.compare && !s.value && !s.probing && s.tool !== 'probe';
  const reading = `${sheet?.recordId}/${s.probing ? [s.probing.a, s.probing.b ?? ''].sort().join('/') : (s.value ?? s.sel ?? '')}`;
  const step = s.side === 'postdoc' ? 'postdoc' : writing ? 'writing' : scaled ? `scale/${scaled}` : s.reviewing ? `review/${sheet?.recordId}` : comparing ? 'compare' : reading;
  const panel = useRef<HTMLDivElement>(null);
  useStepFocus(panel, step, s.value);

  // Keys belong to the sheet while nobody is typing and nothing stands over it.
  const canvasRef = useRef(canvas);
  canvasRef.current = canvas;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.defaultPrevented || e.altKey) return;
      if (el && (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey) {
        // Undo and redo belong to the draft of the run on the sheet, and a comparison shows none.
        const st = useSheet.getState();
        if (e.key.toLowerCase() !== 'z' || st.compare || !draftOf(st)) return;
        (e.shiftKey ? st.redo : st.undo)();
        e.preventDefault();
        return;
      }
      const ui = useStore.getState().ui;
      if (ui.paletteOpen || ui.helpOpen || document.documentElement.dataset.chord || document.querySelector('[role="dialog"]')) return;
      const st = useSheet.getState();
      // The scale stage has keys of its own while it is up.
      if (!st.sheet || useScale.getState().stop) return;
      const target = realRef(st.sel);
      const does: Record<string, () => void> = {
        // A view, a run or a comparison on its way is the newest thing asked for, so it is the first put away.
        Escape: () => {
          if (useScale.getState().callOff() || st.callOff()) return;
          if (useScale.getState().problem) useScale.setState({ problem: null });
          else st.escape();
        },
        v: () => st.setTool('pick'),
        h: () => st.setTool('pan'),
        p: () => st.setTool('probe'),
        r: () => st.setTool('region'),
        f: () => canvasRef.current?.fit(),
        '+': () => canvasRef.current?.zoom(1.25),
        '=': () => canvasRef.current?.zoom(1.25),
        '-': () => canvasRef.current?.zoom(0.8),
        '0': () => canvasRef.current?.to(1),
        b: () => st.back(),
        s: () => st.set({ drawer: st.drawer === 'streams' ? null : 'streams' }),
        c: () => (st.compare ? void st.exitCompare() : st.set({ drawer: 'runs', choosing: true })),
        i: () => st.set(st.sideOpen ? { sideOpen: false } : { sideOpen: true, side: 'inspector' }),
        a: () => askAbout(),
        w: () => void useScale.getState().open({ way: 'out' }),
        d: () => void useScale.getState().open({ way: 'in' }),
        u: () => document.querySelector<HTMLButtonElement>('[data-testid=utilities]')?.click(),
        n: () => target?.startsWith('unit:') && st.set({ walk: neighbours(st.sheet!, [target.slice(5)], target) }),
        '[': () => target && !target.startsWith('area:') && st.set({ walk: follow(st.sheet!, target, 'upstream') }),
        ']': () => target && !target.startsWith('area:') && st.set({ walk: follow(st.sheet!, target, 'downstream') }),
      };
      const lens = LENSES[Number(e.key) - 1];
      if (e.key !== '0' && lens) {
        if (!lensesOf(st.sheet, st.report)[lens.id]) st.set({ lens: lens.id });
      } else if (e.shiftKey && e.key.length === 1 && e.key !== '+') return;
      else if (does[e.key]) does[e.key]();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (s.project !== project || coming || (s.loading && !sheet))
    return (
      <Middle>
        <p className="flex flex-wrap items-center justify-center gap-2 text-ink-soft" aria-live="polite" data-testid="sheet-opening">
          <Loader2 size={16} className="animate-spin" aria-hidden /> Opening {(s.project === project && s.coming) || name}
          {s.arriving && sheet && (
            <button type="button" className="btn btn-sm" title="Back to the sheet that was up (Esc)" onClick={s.callOff}>
              Cancel
            </button>
          )}
        </p>
      </Middle>
    );
  if (!sheet || !plan || !marks || !view) return <Start project={project} asked={recordId ?? s.recordId} onAgain={() => setAsked((n) => n + 1)} />;

  return (
    <div className="h-full flex min-h-0 relative" data-testid="sheet-screen">
      <div className="flex-1 min-w-0 flex flex-col">
        <div ref={stage} className="relative flex-1 min-h-0 overflow-hidden">
          <Canvas plan={plan} sheet={sheet} view={view} areas={areas} free={free} marks={marks} handle={handle} onScale={setScale} />
          <TitleBar sheet={sheet} report={s.report} free={free} on={title} />
          <HeldPin sheet={sheet} free={free} height={size.h} />
          <ScaleDoor sheet={sheet} right={right} />
          <FootBar free={free}>
            <CameraCluster canvas={canvas} scale={scale} tight={tight} width={width} />
            {!over && (
              <>
                <ToolStrip tight={tight} width={width} />
                <div className={cx('justify-self-end max-w-full flex flex-col items-end gap-2', width < 660 && 'absolute right-0 bottom-[calc(100%+8px)]')}>
                  <Legend key={folded ? 't' : 'w'} view={view} plan={plan} marks={marks} scale={scale} tight={folded} />
                  {!s.sideOpen && <AskEntry sheet={sheet} tight={tight} />}
                </div>
              </>
            )}
          </FootBar>
          {s.loading && s.coming && <Coming what={s.coming} style={{ left: ((held && room > 320 ? by : left) + size.w - right) / 2, top: top + 4 }} />}
          {(s.problem || s.missing || s.astray) && (
            <Notice beside={held && room > 320 ? { left: by, top: top + 2, maxWidth: Math.min(460, room) } : undefined} onClose={() => s.set({ problem: null, missing: null, astray: null })}>
              {s.astray ?? `${s.problem ?? 'The record asked for is not in this project any more.'} The sheet still shows the last record read.`}
            </Notice>
          )}
          {s.drawer === 'streams' && <StreamsDrawer sheet={sheet} height={under} />}
          {s.drawer === 'runs' && <RunsDrawer />}
          {s.drawer === 'sources' && <SourcesDrawer sheet={sheet} />}
          {s.drawer === 'pins' && <PinsDrawer sheet={sheet} />}
          {!s.sideOpen && <EdgeTabs under={s.drawer === 'streams' ? under : 0} />}
        </div>
        <StatusBar sheet={sheet} plan={plan} />
      </div>
      {s.sideOpen && (
        <aside style={{ width: SIDE }} className={cx('max-w-full shrink-0 border-l border-line bg-surface-1 flex flex-col min-h-0', over && 'absolute inset-y-0 right-0 z-[20]')} aria-label="Inspector and Postdoc" data-testid="sheet-side">
          <div className="h-[46px] shrink-0 flex items-stretch border-b border-line px-2" role="tablist" aria-label="Side panel">
            {(['inspector', 'postdoc'] as const).map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={s.side === t}
                className={cx('px-3 inline-flex items-center gap-2 text-[13.5px] font-medium border-b-2 -mb-px', s.side !== t ? 'border-transparent text-ink-soft hover:text-ink' : t === 'postdoc' ? 'border-violet text-violet' : 'border-ink text-ink')}
                onClick={() => s.set({ side: t })}
                data-testid={`side-${t}`}
              >
                {t === 'inspector' ? <SlidersHorizontal size={15} aria-hidden /> : <Sparkles size={15} aria-hidden />}
                {t === 'inspector' ? 'Inspector' : 'Postdoc'}
              </button>
            ))}
            <span className="flex-1" />
            <button type="button" className="px-2 text-ink-soft hover:text-ink" aria-label="Close the side panel" title="Close the side panel (I)" onClick={() => s.set({ sideOpen: false })}>
              <PanelRightClose size={16} />
            </button>
          </div>
          <DraftLine panel />
          <div className="flex-1 min-h-0 overflow-y-auto !outline-none" key={step} id="sheet-panel" ref={panel} tabIndex={-1}>
            {s.side === 'postdoc' ? (
              <PostdocDock sheet={sheet} />
            ) : writing ? (
              <ContextForm />
            ) : scaled ? (
              <StopPanel sheet={sheet} />
            ) : s.reviewing ? (
              <DraftReview />
            ) : s.compare && comparing ? (
              <ComparePanel key={[s.compare.base.recordId, s.compare.other.recordId].sort().join('/')} />
            ) : (
              <Inspector sheet={sheet} plan={plan} />
            )}
          </div>
          {(s.side === 'postdoc' || (!s.reviewing && !writing)) && <Composer key={sheet.recordId} sheet={sheet} />}
        </aside>
      )}
    </div>
  );
}

/** A run or a comparison on its way, over the sheet a person is still on, with the way to stay there. */
function Coming({ what, style }: { what: string; style: React.CSSProperties }) {
  const callOff = useSheet((s) => s.callOff);
  const line = useRef<HTMLDivElement>(null);
  useReturnedFocus(line);
  return (
    <div ref={line} className="absolute z-[14] -translate-x-1/2 of-float pl-3 pr-1 py-1 text-[13px] whitespace-nowrap flex items-center gap-2" style={style} aria-live="polite" data-testid="sheet-coming">
      <Loader2 size={14} className="animate-spin" aria-hidden /> Opening {what}
      <button type="button" className="of-tool !px-2" title="Stay on this sheet (Esc)" onClick={callOff} data-testid="sheet-call-off">
        Cancel
      </button>
    </div>
  );
}

/** A few words over the drawing about something that did not go as asked. */
function Notice({ children, beside, onClose }: { children: React.ReactNode; beside?: React.CSSProperties; onClose: () => void }) {
  return (
    <div className={cx('absolute z-[14] of-float px-4 py-3 text-[13px] leading-[19px] w-max flex items-start gap-3', !beside && 'top-[132px] left-1/2 -translate-x-1/2 max-w-[min(460px,90%)]')} style={beside} role="alert" data-testid="sheet-notice">
      <span className="break-words min-w-0">{children}</span>
      <button type="button" className="btn btn-sm shrink-0" onClick={onClose}>
        Close
      </button>
    </div>
  );
}

/** A link's place in words, for a record that may not hold it: "H301", "Stream s13", "Area 300". */
function sayRef(ref: string): string {
  const p = parseRef(targetOf(ref) ?? ref);
  if (!p) return ref;
  return p.kind === 'unit' ? p.id : `${{ stream: 'Stream', area: 'Area', loop: 'Utility loop', run: 'Result' }[p.kind]} ${p.id}`;
}

function Middle({ children }: { children: React.ReactNode }) {
  return (
    <div className="h-full overflow-y-auto of-sheet grid place-items-center p-6" data-testid="sheet-screen">
      <div className="max-w-[640px] w-full">{children}</div>
    </div>
  );
}

/** A project with nothing to draw yet, or one whose records could not be read, which asking again may bring. */
function Start({ project, asked, onAgain }: { project: string; asked: string | null; onAgain: () => void }) {
  const s = useSheet();
  const name = useStore((x) => x.projects?.find((p) => p.id === project)?.name ?? project);
  // One record that cannot be read leaves the project's others.
  const other = s.listProblem ? null : s.records?.find((r) => r.id !== asked);
  if (s.listProblem || s.problem)
    return (
      <Middle>
        <h1 className="text-[22px] leading-[28px] font-semibold">{s.listProblem ? 'The service is not answering' : 'The sheet did not open'}</h1>
        <p className="mt-2 text-[14px] leading-[21px]" role="alert">
          {s.listProblem ? `${s.listProblem} Your drafts and views are kept in this window’s storage and come back with it.` : s.problem}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className="btn of-lime" onClick={onAgain}>
            Try again
          </button>
          {other && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                void s.open(other.id);
                navigate('/', { replace: true });
              }}
            >
              Open {recordName(s, other.id)}
            </button>
          )}
        </div>
      </Middle>
    );
  const some = (s.records?.length ?? 0) > 0;
  const ways = [
    { icon: FlaskConical, to: '/proforma/studies', title: 'Run a plant', words: 'Choose a model plant, run it, and its drawing opens here.' },
    { icon: FileUp, to: '/flowsheets', title: 'Import a flowsheet file', words: 'An SFF file opens as a drawing you can read and trace.' },
    { icon: BookOpen, to: '/intake', title: 'Start from papers', words: 'Collect documents and keep the values they report.' },
  ];
  return (
    <Middle>
      <h1 className="text-[24px] leading-[30px] font-semibold">{s.missing ? 'The record you had open is gone' : some ? name : `${name} has no flowsheet yet`}</h1>
      <p className="mt-2 text-[14px] leading-[21px] text-ink-soft">
        {s.astray ?? (s.missing ? 'It is not in this project any more. Your drafts are still kept.' : some ? 'Its records are listed under Runs. The newest opens from here.' : 'The sheet draws a plant from its record. There are three ways to get one.')}
      </p>
      <ul className="mt-5 divide-y divide-line border-y border-line">
        {some && (
          <li>
            <button type="button" className="w-full flex items-center gap-4 py-3.5 text-left hover:bg-ink/[0.03] px-2" onClick={() => void s.open(s.records![0].id)}>
              <SheetIcon size={20} className="shrink-0" aria-hidden />
              <span>
                <span className="block font-semibold text-[15px]">Open {s.records![0].title}</span>
                <span className="block text-[13px] text-ink-soft">The newest of {s.records!.length} records here.</span>
              </span>
            </button>
          </li>
        )}
        {ways.map((w) => (
          <li key={w.to}>
            <a className="flex items-center gap-4 py-3.5 hover:bg-ink/[0.03] px-2" href={href(w.to)}>
              <w.icon size={20} className="shrink-0" aria-hidden />
              <span>
                <span className="block font-semibold text-[15px]">{w.title}</span>
                <span className="block text-[13px] text-ink-soft">{w.words}</span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </Middle>
  );
}
