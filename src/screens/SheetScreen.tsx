// The project's first screen: one plant as a drawing, with everything the record says about it a selection away
// (ADR-019). The drawing keeps its place while panels, lenses, traces and comparisons come and go over it.
import { Noted } from '@/components/Noted';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Factory, FileUp, FlaskConical, Loader2, PanelRightClose, Play, Sheet as SheetIcon, SlidersHorizontal, Sparkles } from 'lucide-react';
import { useStore } from '@/store';
import { atlasOf, href, navigate, parseHash } from '@/router';
import { RunProgress, RunTrouble } from '@/components/PlantRun';
import { StudySite } from '@/components/StudySite';
import { useAway } from '@/components/ServiceNotice';
import { StateBlock, cx } from '@/components/ui';
import { offered, runnable, type LibraryPlant } from '@/lib/library';
import { askName } from '@/lib/askName';
import { useKeptRun, usePlantRun } from '@/lib/plantRun';
import { libraryShelf } from '@/lib/studies';
import { parseRef, targetOf } from '@/lib/sheet';
import { askAbout } from '@/workspace/bits';
import { Canvas, type CanvasHandle, type Insets } from '@/workspace/Canvas';
import { CameraCluster, EdgeTabs, FootBar, LENSES, Legend, StatusBar, TitleBar, ToolStrip, titleRoom } from '@/workspace/Chrome';
import { ComparePanel } from '@/workspace/ComparePanel';
import { DraftLine } from '@/workspace/DraftLine';
import { DraftReview } from '@/workspace/DraftReview';
import { follow, neighbours, realRef } from '@/workspace/graph';
import { goesOn, keyOf, takesText, useWholePress } from '@/workspace/hands';
import { toSheet, useHeld } from '@/workspace/held';
import { HeldAnswer, HeldPin, WIDTH } from '@/workspace/HeldPin';
import { Inspector } from '@/workspace/Inspector';
import { useSideFocus, useStepFocus } from '@/workspace/keepFocus';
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
import { changedInputs, draftOf, exists, useSheet, type Drawer } from '@/workspace/state';
import { tell } from '@/workspace/tell';

const NO_CHANGES: never[] = [];

/** The side panel's width alongside the drawing, and the strip its closed tabs keep at the edge. */
const SIDE = 384;
const EDGE = 66;
/** A window that gives the drawing and the panel less than this between them has room for one at a time. */
const NARROW = 826;

export function SheetScreen({ project, recordId, at, drawer }: { project: string; recordId?: string; at?: string; drawer?: string }) {
  const s = useSheet();
  const pins = useStore((x) => x.pins);
  const draft = useSheet(draftOf);
  // On the scale stage the drawing waits underneath, and the panel is about the view on the glass.
  const scaled = useScale((x) => x.stop);
  const writing = useScale((x) => !!x.form?.open);
  const held = useHeld((x) => !!x.held);
  const [canvas, setCanvas] = useState<CanvasHandle | null>(null);
  const [scale, setScale] = useState(1);
  const [unsaid, setUnsaid] = useState(0);
  const [size, setSize] = useState({ w: 0, h: 0, beside: 0 });
  const stage = useRef<HTMLDivElement>(null);
  const { sheet, enter, leave } = s;
  // A link names its record: the one left open earlier stays off the screen while the one asked for comes.
  const coming = !!recordId && sheet?.recordId !== recordId;

  useEffect(() => {
    let live = true;
    void (async () => {
      if (!recordId) {
        await enter(project);
        if (!drawer) return;
        await settled();
        if (!live) return;
      } else {
        const target = at ? targetOf(at) : null;
        await useSheet.getState().arrive(project, recordId, { sel: target, value: at && at !== target ? at : null }, () => live);
        if (!live) return;
        const { missing, sheet: now, recordId: opened, goTo, set } = useSheet.getState();
        if (missing === recordId) set({ missing: null, astray: `This project has no record ${recordId}. The link may be from another project.` });
        else if (now && opened === recordId && at) {
          if (exists(now, target)) goTo(target!);
          // A run's own result is on no one thing, so it opens where the sheet stands.
          else if (!exists(now, at)) set({ astray: `${sayRef(at)} is not on this flowsheet.` });
        }
      }
      if (drawer) openDrawer(drawer);
      // A person who has gone on to the map meanwhile keeps the address they went to.
      if (!atlasOf(parseHash())) navigate('/', { replace: true });
    })();
    return () => {
      live = false;
      leave();
    };
  }, [project, recordId, at, drawer, enter, leave]);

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

  // The panel is alongside the stage. In a window too narrow for both it lies over the drawing: what is selected stays
  // clear of it, and the controls it covers go.
  const whole = size.w + size.beside;
  const over = s.sideOpen && whole < NARROW;
  // The stage is measured a moment after the panel opens, so what is on it is set out for the width it comes to.
  const stageW = s.sideOpen && !over ? whole - SIDE : size.w;
  const leftOpen = s.drawer !== null && s.drawer !== 'streams';
  const left = leftOpen && stageW > 800 ? 340 : 0;
  const right = !s.sideOpen ? EDGE : size.beside < SIDE ? SIDE : 0;
  const under = s.drawer === 'streams' ? drawerHeight(size.h) : 0;
  const bottom = under + 72;
  const width = stageW - left;
  const tight = width < 760;
  // A loop's own words say what its lines are, so its legend opens where there is room for both.
  // In a low window an open one would reach the side panel's tabs.
  const folded = width < (s.scope.loop ? 1240 : 940) || under > 0 || (size.h > 0 && size.h < 640);
  const title = { room: width, covered: over };
  const top = titleRoom(title, !sheet ? 0 : Number(!sheet.runnable || (!s.compare && !!draft?.changes.length && (!s.sideOpen || s.reviewing))) + Number(!!sheet?.runId));
  const free: Insets = useMemo(() => ({ top, right, bottom, left }), [top, right, bottom, left]);
  // In a narrow window a drawer lies over the title and the controls, and what is selected still moves out from under it.
  const bare: Insets = useMemo(() => ({ top, right, bottom, left: leftOpen && stageW > 340 + 180 ? 340 : left }), [top, right, bottom, left, leftOpen, stageW]);
  // Words over the drawing are alongside the held result's card where there is room, so both are read.
  const by = left + 16 + WIDTH + 12;
  const room = size.w - right - by - 16;
  const handle = useCallback((h: CanvasHandle) => setCanvas(h), []);

  // What the side panel has: another step is its own panel, read from its top.
  const comparing = !!s.compare && !s.value && !s.probing && s.tool !== 'probe';
  const reading = `${sheet?.recordId}/${s.probing ? `${s.probing.a}/${s.probing.b}` : (s.value ?? s.sel ?? '')}`;
  const step = s.side === 'postdoc' ? 'postdoc' : writing ? 'writing' : scaled ? `scale/${scaled}` : s.reviewing ? `review/${sheet?.recordId}` : comparing ? 'compare' : reading;
  const panel = useRef<HTMLDivElement>(null);
  useStepFocus(panel, step, s.value);
  useSideFocus(panel, s.sideOpen);

  const pressed = useWholePress();

  // Keys belong to the sheet while nobody is typing and nothing is over it.
  const canvasRef = useRef(canvas);
  canvasRef.current = canvas;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target;
      if (e.defaultPrevented || e.altKey) return;
      if (takesText(el)) {
        // Escape leaves the field first, for the panel or the drawer it is in. The next one is theirs.
        if (e.key !== 'Escape' || !el.closest('[data-testid=sheet-screen], [data-testid$=-drawer]')) return;
        const holds = el.closest<HTMLElement>('[tabindex="-1"]');
        if (holds) holds.focus({ preventScroll: true });
        else toSheet();
        e.preventDefault();
        return;
      }
      const ui = useStore.getState().ui;
      if (ui.paletteOpen || ui.helpOpen || document.documentElement.dataset.chord || document.querySelector('[role="dialog"]')) return;
      const st = useSheet.getState();
      if (!st.sheet) {
        // The start page has one key: Escape closes the drawer an address opened over it.
        if (e.key === 'Escape' && st.drawer) {
          st.set({ drawer: null, choosing: false });
          e.preventDefault();
        }
        return;
      }
      // The scale stage has its own keys while it is up.
      if (useScale.getState().stop) return;
      if (e.metaKey || e.ctrlKey) {
        // Undo and redo belong to the draft of the run on the sheet, and a comparison shows none.
        if (e.key.toLowerCase() !== 'z' || st.compare || !draftOf(st)) return;
        (e.shiftKey ? st.redo : st.undo)();
        e.preventDefault();
        return;
      }
      const target = realRef(st.sel);
      const way = (dir: 'upstream' | 'downstream') => () => (target && !target.startsWith('area:') ? st.set({ walk: follow(st.sheet!, target, dir) }) : tell(`Select a unit or stream first to trace ${dir}.`));
      const does: Record<string, () => void> = {
        // A view on its way is the newest thing asked for, so it is the first put away.
        Escape: () => {
          if (useScale.getState().callOff()) return;
          if (useScale.getState().problem) useScale.setState({ problem: null });
          else st.escape();
        },
        v: () => st.setTool('pick'),
        p: () => st.setTool('probe'),
        f: () => canvasRef.current?.fit(),
        '+': () => canvasRef.current?.zoom(1.25),
        '=': () => canvasRef.current?.zoom(1.25),
        '-': () => canvasRef.current?.zoom(0.8),
        '0': () => canvasRef.current?.to(1),
        b: () => (st.past.length ? st.back() : tell('There is no previous view.')),
        s: () => st.set({ drawer: st.drawer === 'streams' ? null : 'streams' }),
        c: () => (st.compare ? void st.exitCompare() : st.set({ drawer: 'runs', choosing: true })),
        i: () => st.set(st.sideOpen ? { sideOpen: false } : { sideOpen: true, side: 'inspector' }),
        a: () => askAbout(),
        w: () => void useScale.getState().open({ way: 'out' }),
        d: () => void useScale.getState().open({ way: 'in' }),
        u: () => document.querySelector<HTMLButtonElement>('[data-testid=utilities]')?.click(),
        n: () => {
          const units = target?.startsWith('unit:') ? [target.slice(5)] : st.sheet!.areas.find((a) => `area:${a.id}` === target)?.unitIds;
          if (units) st.set({ walk: neighbours(st.sheet!, units, target!) });
          else tell('Select a unit or area first to highlight its neighbors.');
        },
        '[': way('upstream'),
        ']': way('downstream'),
      };
      const key = keyOf(e);
      const lens = LENSES[Number(key) - 1];
      if (key !== '0' && lens) {
        if (!lensesOf(st.sheet, st.report)[lens.id]) st.set({ lens: lens.id });
      } else if (e.shiftKey && key.length === 1 && key !== '+') return;
      else if (!does[key]) return;
      else if (!e.repeat || goesOn(key)) does[key]();
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // A project already read as empty keeps its start page while it is read again.
  if (s.project !== project || coming || (s.loading && !sheet && s.records?.length !== 0))
    return (
      <Middle>
        <p className="flex items-center gap-2 text-ink-soft" aria-live="polite">
          <Loader2 size={16} className="animate-spin" aria-hidden /> Loading the flowsheet
        </p>
      </Middle>
    );
  if (!sheet || !plan || !marks || !view)
    return (
      <div className={cx('relative h-full', s.drawer === 'runs' && 'pl-[340px]')}>
        <Start project={project} />
        {s.drawer === 'runs' && <RunsDrawer />}
      </div>
    );

  return (
    <div className="h-full flex min-h-0 relative" data-testid="sheet-screen" {...pressed}>
      <div className="flex-1 min-w-0 flex flex-col">
        <div
          ref={stage}
          className="of-stage relative flex-1 min-h-0 overflow-hidden"
          onFocus={(e) => {
            // In a narrow window a drawer lies over some of the drawing's own controls. It goes when the keyboard comes to one.
            if (!leftOpen || left) return;
            const r = e.target.getBoundingClientRect();
            const over = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('[data-testid$=-drawer]');
            if (over && !over.contains(e.target)) s.set({ drawer: null, choosing: false });
          }}
        >
          <Canvas plan={plan} sheet={sheet} view={view} areas={areas} free={bare} marks={marks} handle={handle} onScale={setScale} onUnsaid={setUnsaid} />
          <TitleBar sheet={sheet} report={s.report} free={free} on={title} />
          <HeldPin sheet={sheet} free={free} height={size.h} />
          <ScaleDoor sheet={sheet} right={right} />
          <FootBar free={free}>
            <CameraCluster canvas={canvas} scale={scale} tight={tight} width={width} />
            {!over && (
              <>
                <ToolStrip tight={tight} />
                <div className={cx('justify-self-end max-w-full', width < 660 && 'absolute right-0 bottom-[calc(100%+8px)]')}>
                  <Legend key={folded ? 't' : 'w'} view={view} plan={plan} marks={marks} scale={scale} tight={folded} unsaid={unsaid} />
                </div>
              </>
            )}
          </FootBar>
          {s.loading && (
            <div className="absolute z-[14] top-3 left-1/2 -translate-x-1/2 of-float px-3 py-1.5 text-table-dense flex items-center gap-2" aria-live="polite">
              <Loader2 size={14} className="animate-spin" aria-hidden /> Loading the flowsheet
            </div>
          )}
          {(s.problem || s.missing || s.astray) && (
            <Notice beside={held && room > 320 ? { left: by, top: top + 2, maxWidth: Math.min(460, room) } : undefined} onClose={() => s.set({ problem: null, missing: null, astray: null })}>
              {s.astray ?? `${s.problem ?? 'The flowsheet was not found in this project.'} The last loaded flowsheet is still shown.`}
            </Notice>
          )}
          {s.drawer === 'streams' && <StreamsDrawer sheet={sheet} height={under} />}
          {s.drawer === 'runs' && <RunsDrawer />}
          {s.drawer === 'sources' && <SourcesDrawer sheet={sheet} />}
          {s.drawer === 'pins' && <PinsDrawer sheet={sheet} />}
          {!s.sideOpen && <EdgeTabs under={s.drawer === 'streams' ? under : 0} />}
        </div>
        <StatusBar sheet={sheet} plan={plan} unsaid={unsaid} />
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
                className={cx('px-3 inline-flex items-center gap-2 text-control font-medium border-b-2 -mb-px', s.side !== t ? 'border-transparent text-ink-soft hover:text-ink' : t === 'postdoc' ? 'border-violet text-violet' : 'border-ink text-ink')}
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
          {!s.reviewing && <DraftLine panel />}
          <div className="of-pane flex-1 min-h-0 overflow-y-auto" key={step} id="sheet-panel" ref={panel} tabIndex={-1}>
            {s.side === 'inspector' && !writing && !scaled && !s.reviewing && <HeldAnswer sheet={sheet} />}
            {s.side === 'postdoc' ? (
              <PostdocDock sheet={sheet} />
            ) : writing ? (
              <ContextForm />
            ) : scaled ? (
              <StopPanel sheet={sheet} />
            ) : s.reviewing ? (
              <DraftReview />
            ) : s.compare && comparing ? (
              <ComparePanel key={`${s.compare.base.recordId}/${s.compare.other.recordId}`} />
            ) : (
              <Inspector sheet={sheet} plan={plan} />
            )}
          </div>
          {s.side === 'postdoc' && <Composer key={sheet.recordId} sheet={sheet} />}
        </aside>
      )}
    </div>
  );
}

/** Resolves once no flowsheet is loading. An `enter` under way for the project lets a second one return early. */
function settled() {
  return new Promise<void>((done) => {
    if (!useSheet.getState().loading) return done();
    const off = useSheet.subscribe((s) => {
      if (s.loading) return;
      off();
      done();
    });
  });
}

/** Opens the drawer an address names. The runs drawer opens for any other name, and where there is no flowsheet. */
function openDrawer(name: string) {
  const { sheet, set } = useSheet.getState();
  const known = ['streams', 'sources', 'pins'].includes(name);
  // A view on the scale stage covers the drawers, so it is put away first.
  useScale.getState().close();
  set({ drawer: sheet && known ? (name as Drawer) : 'runs', choosing: false, history: name === 'history' && !!sheet?.runId });
}

/** A few words over the drawing about something that did not go as asked. */
function Notice({ children, beside, onClose }: { children: React.ReactNode; beside?: React.CSSProperties; onClose: () => void }) {
  return (
    <div className={cx('absolute z-[14] of-float px-4 py-3 text-table-dense leading-[19px] w-max flex items-start gap-3', !beside && 'top-[132px] left-1/2 -translate-x-1/2 max-w-[min(460px,90%)]')} style={beside} role="alert" data-testid="sheet-notice">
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

/** openFerment's own flowsheet says in its title what it makes and what it starts from: "A to B, composed from C". */
function ownTitle(plant: LibraryPlant): { name: string; from: string } | null {
  const [, name, from] = (plant.kind === 'flowsheet' && /^((.+?) to [^,]+)/.exec(plant.title ?? '')) || [];
  return name ? { name, from } : null;
}

/**
 * The model plant and the one press that draws it: the run and its wait. The sheet opens by itself when the run ends.
 */
function FirstRun({ project }: { project: string }) {
  const { asked, report, problem, ask, clear } = usePlantRun();
  const [shelf, setShelf] = useState<ReturnType<typeof offered> | null>(null);
  const plant = shelf?.first ?? null;
  const [unread, setUnread] = useState<string | null>(null);
  const [again, setAgain] = useState(0);
  const wait = useRef<HTMLDivElement>(null);

  useKeptRun(project);
  useEffect(() => {
    const ctrl = new AbortController();
    setUnread(null);
    libraryShelf(ctrl.signal)
      .then((all) => {
        const offer = offered(all);
        setShelf(offer);
        if (!offer.first) setUnread('No example plants are available.');
      })
      .catch((e: unknown) => !ctrl.signal.aborted && setUnread(e instanceof Error ? e.message : String(e)));
    return () => ctrl.abort();
  }, [again]);
  // A run with a drawing opens it. One with none stays here and says so.
  const drawn = !!report?.run.sff;
  useEffect(() => {
    if (!drawn) return;
    const ref = usePlantRun.getState().opens;
    clear();
    void useSheet
      .getState()
      .enter(project)
      .then(() => {
        const { sheet, goTo } = useSheet.getState();
        if (ref && sheet && exists(sheet, ref)) goTo(ref);
      });
  }, [drawn, clear, project]);
  const press = async () => {
    if (!plant) return;
    const by = await askName();
    if (!by) return;
    ask({ project, plant: plant.id, configuration: runnable(plant).configurations[0] ?? null, by });
    // The keyboard goes on to the wait.
    requestAnimationFrame(() => wait.current?.focus({ preventScroll: true }));
  };

  if (unread)
    return (
      <div className="mt-5 text-control leading-[20px]" role="alert">
        Example plants could not be loaded. {unread}
        <button type="button" className="btn mt-2 flex" onClick={() => setAgain((n) => n + 1)}>
          Try again
        </button>
      </div>
    );
  const size = plant?.builds?.find((b) => b.ok && (b.configuration ?? null) === (runnable(plant).configurations[0] ?? null))?.units;
  const from = plant && ownTitle(plant)?.from;
  /** A plant by its title; the run waited for may be of another than the one offered here. */
  const titled = (id: string) => {
    const p = shelf?.plants.find((x) => x.id === id);
    return (p && ownTitle(p)?.name) ?? p?.title ?? id;
  };
  return (
    <section ref={wait} tabIndex={-1} className="mt-5 rounded-card border border-line bg-surface-1 p-5 outline-none" aria-label="Example plant" data-testid="first-run">
      <div className="flex gap-4">
        <Factory size={22} className="shrink-0 mt-0.5" aria-hidden />
        <div className="min-w-0 flex-1">
          <h2 className="text-reading leading-[22px] font-semibold break-words" data-testid="first-run-title">
            {plant ? titled(plant.id) : 'Loading example plants'}
          </h2>
          <p className="text-control leading-[20px] text-ink-soft min-h-[20px]">
            {from && `This example models ${from.toLowerCase()}. It represents no specific facility. `}
            {plant && `${size ? `${size} units, solved` : 'Solved'} by BioSTEAM with the package’s default values.`}
          </p>
          {asked ? (
            <div className="mt-4">
              <RunProgress title={titled(asked.plant)} after="The flowsheet opens here when the run is complete." />
            </div>
          ) : (
            <>
              {problem && (
                <div className="mt-4">
                  <RunTrouble title={titled(problem.plant)} problem={problem} />
                </div>
              )}
              {report && !drawn && (
                <p className="mt-4 text-control leading-[20px]" role="alert">
                  The run is complete. No flowsheet is available{report.run.sffRefused ? `: ${report.run.sffRefused}` : '.'}{' '}
                  <a className="underline" href={href(`/proforma/runs/${report.run.id}`)}>View run report</a>
                </p>
              )}
              {problem?.kind === 'refused' ? (
                <a className="btn btn-primary !py-2 !px-4 !text-body mt-4" href={href('/proforma')} data-testid="first-run-other">
                  <Factory size={15} aria-hidden /> Choose another plant
                </a>
              ) : (
                <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  <button type="button" className="btn btn-primary !min-h-[44px] !px-4 !text-body" disabled={!plant} aria-describedby="first-run-says" onClick={() => void press()} data-testid="first-run-go">
                    <Play size={15} aria-hidden /> {problem ? 'Run again' : 'Run the plant'}
                  </button>
                  <span id="first-run-says" className="text-table-dense text-ink-soft" data-testid="first-run-says">
                    The first run takes about a minute.
                  </span>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}

/** A project with nothing to draw yet, or one whose records could not be read. */
function Start({ project }: { project: string }) {
  const s = useSheet();
  const name = useStore((x) => x.projects?.find((p) => p.id === project)?.name ?? project);
  const away = useAway();
  if (s.listProblem)
    return (
      <Middle>
        <StateBlock
          state="failed"
          title="The project’s flowsheets did not load."
          body={`${away ? '' : `${s.listProblem} `}Your drafts and view preferences are saved in this browser.`}
          action={
            <button type="button" className="btn" onClick={() => { s.set({ project: null, loading: true }); void useSheet.getState().enter(project); }}>
              Try again
            </button>
          }
        />
      </Middle>
    );
  const notes = useStore.getState().projects?.find((p) => p.id === project)?.description;
  const some = (s.records?.length ?? 0) > 0;
  const ways = [
    some
      ? { icon: FlaskConical, to: '/proforma', title: 'Run a plant', words: 'Choose an example plant and run it to see its flowsheet.' }
      : { icon: FlaskConical, to: '/proforma', title: 'Choose another plant', words: 'Choose from the installed plants and configurations.' },
    { icon: FileUp, to: '/flowsheets', title: 'Import a flowsheet file', words: 'Open a flowsheet file (SFF).' },
    { icon: BookOpen, to: '/intake', title: 'Start from papers', words: 'Import documents and extract their values.' },
  ];
  return (
    <Middle>
      <h1 className="text-[24px] leading-[30px] font-semibold">{s.missing ? 'Flowsheet not found' : some ? name : `${name} has no flowsheet yet`}</h1>
      <p className="mt-2 text-body leading-[21px] text-ink-soft">
        {s.astray ?? s.problem ?? (s.missing ? 'It is no longer in this project. Your drafts are still saved.' : some ? 'Open the newest flowsheet below, or choose a run in All runs.' : 'Run the example plant to see its flowsheet.')}
      </p>
      {notes && (
        <p className="mt-3 text-body leading-[21px] max-w-[68ch] break-words" data-testid="study-notes-kept">
          <Noted text={notes} />
        </p>
      )}
      <div className="mt-3">
        <StudySite project={project} />
      </div>
      {!some && <FirstRun project={project} />}
      {!some && <h2 className="mt-6 -mb-3 of-label">Other ways to start</h2>}
      <ul className="mt-5 divide-y divide-line border-y border-line">
        {some && (
          <li>
            <button type="button" className="w-full flex items-center gap-4 py-3.5 text-left hover:bg-ink/[0.03] px-2" onClick={() => void s.open(s.records![0].id)}>
              <SheetIcon size={20} className="shrink-0" aria-hidden />
              <span>
                <span className="block font-semibold text-heading">Open {s.records![0].title}</span>
                <span className="block text-table-dense text-ink-soft">Newest of {s.records!.length} flowsheets in this project.</span>
              </span>
            </button>
          </li>
        )}
        {ways.map((w) => (
          <li key={w.to}>
            <a className="flex items-center gap-4 py-3.5 hover:bg-ink/[0.03] px-2" href={href(w.to)}>
              <w.icon size={20} className="shrink-0" aria-hidden />
              <span>
                <span className="block font-semibold text-heading">{w.title}</span>
                <span className="block text-table-dense text-ink-soft">{w.words}</span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </Middle>
  );
}
