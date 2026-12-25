// The project's first screen: one plant as a drawing, with everything the record says of it a selection away
// (ADR-019). The drawing keeps its place while panels, lenses, traces and comparisons come and go over it.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, FileUp, FlaskConical, Loader2, PanelRightClose, PanelRightOpen, Sheet as SheetIcon } from 'lucide-react';
import { useStore } from '@/store';
import { href, navigate } from '@/router';
import { cx } from '@/components/ui';
import { targetOf } from '@/lib/sheet';
import { Canvas, type CanvasHandle, type Insets } from '@/workspace/Canvas';
import { DraftReview } from '@/workspace/ChangeEditor';
import { CameraCluster, LENSES, Legend, StatusBar, TitleBar, ToolStrip } from '@/workspace/Chrome';
import { ComparePanel } from '@/workspace/ComparePanel';
import { follow, neighbours, realRef } from '@/workspace/graph';
import { Inspector } from '@/workspace/Inspector';
import { lensView, lensesOf } from '@/workspace/lens';
import { diffsOf, marksOf } from '@/workspace/marks';
import { PinsDrawer, RunsDrawer, SourcesDrawer, StreamsDrawer, drawerHeight } from '@/workspace/Panels';
import { planOf } from '@/workspace/plan';
import { Composer, PostdocDock } from '@/workspace/PostdocDock';
import { changedInputs, draftOf, useSheet } from '@/workspace/state';

const NO_CHANGES: never[] = [];

export function SheetScreen({ project, recordId, at }: { project: string; recordId?: string; at?: string }) {
  const s = useSheet();
  const pins = useStore((x) => x.pins);
  const draft = useSheet(draftOf);
  const [canvas, setCanvas] = useState<CanvasHandle | null>(null);
  const [scale, setScale] = useState(1);
  const [size, setSize] = useState({ w: 1000, h: 700 });
  const stage = useRef<HTMLDivElement>(null);
  const { sheet, enter, leave } = s;

  useEffect(() => {
    let live = true;
    void (async () => {
      await enter(project);
      if (!live || !recordId) return;
      const target = at ? targetOf(at) : null;
      await useSheet.getState().open(recordId, { sel: target, value: at && at !== target ? at : null });
      if (!live) return;
      if (target) useSheet.getState().goTo(target);
      navigate('/', { replace: true });
    })();
    return () => {
      live = false;
      leave();
    };
  }, [project, recordId, at, enter, leave]);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [sheet === null]); // eslint-disable-line react-hooks/exhaustive-deps

  const plan = useMemo(() => (sheet ? planOf(sheet, s.scope) : null), [sheet, s.scope]);
  const areas = useMemo(() => new Map(sheet?.units.flatMap((u) => (u.area ? [[u.id, u.area] as const] : [])) ?? []), [sheet]);
  const pinned = useMemo(() => new Set(pins.filter((p) => p.flowsheetId === sheet?.recordId).flatMap((p) => p.refs.map((r) => targetOf(r) ?? r))), [pins, sheet]);
  const diff = useMemo(() => diffsOf(s.compare, s.lens, s.basis, s.units), [s.compare, s.lens, s.basis, s.units]);
  const set = useMemo(() => changedInputs(s.compare), [s.compare]);
  const changes = draft?.changes ?? NO_CHANGES;
  const marks = useMemo(() => (sheet ? marksOf(sheet, changes, diff, pinned, s.pathShown, set, s.units) : null), [sheet, changes, diff, pinned, s.pathShown, set, s.units]);
  const view = useMemo(() => (sheet ? lensView(sheet, s.lens, s.basis, s.units, s.report) : null), [sheet, s.lens, s.basis, s.units, s.report]);

  const leftOpen = s.drawer !== null && s.drawer !== 'streams';
  const left = leftOpen && size.w > 720 ? 340 : 0;
  const under = s.drawer === 'streams' ? drawerHeight(size.h) : 0;
  const bottom = under + 72;
  const tight = size.w - left < 780;
  const top = size.w - left < 740 && !under ? 138 : 92;
  const free: Insets = useMemo(() => ({ top, right: 0, bottom, left }), [top, bottom, left]);
  const handle = useCallback((h: CanvasHandle) => setCanvas(h), []);

  // Keys belong to the sheet while nobody is typing and nothing stands over it.
  const canvasRef = useRef(canvas);
  canvasRef.current = canvas;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (el && (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable)) return;
      const ui = useStore.getState().ui;
      if (ui.paletteOpen || ui.helpOpen || document.documentElement.dataset.chord || document.querySelector('[role="dialog"]')) return;
      const st = useSheet.getState();
      if (!st.sheet) return;
      const target = realRef(st.sel);
      const does: Record<string, () => void> = {
        Escape: () => void st.escape(),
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
        i: () => st.set({ sideOpen: !st.sideOpen }),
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

  if (s.project !== project || (s.loading && !sheet))
    return (
      <Middle>
        <p className="flex items-center gap-2 text-ink-soft" aria-live="polite">
          <Loader2 size={16} className="animate-spin" aria-hidden /> Opening the sheet
        </p>
      </Middle>
    );
  if (!sheet || !plan || !marks || !view) return <Start project={project} />;

  return (
    <div className="h-full flex min-h-0 relative" data-testid="sheet-screen">
      <div className="flex-1 min-w-0 flex flex-col">
        <div ref={stage} className="relative flex-1 min-h-0 overflow-hidden">
          <Canvas plan={plan} sheet={sheet} report={s.report} areas={areas} free={free} marks={marks} handle={handle} onScale={setScale} />
          <TitleBar sheet={sheet} report={s.report} free={free} />
          <CameraCluster free={free} canvas={canvas} scale={scale} />
          <ToolStrip free={free} tight={tight} />
          <Legend key={tight || s.drawer === 'streams' ? 't' : 'w'} view={view} free={free} tight={tight || s.drawer === 'streams'} />
          {s.loading && (
            <div className="absolute z-[14] top-3 left-1/2 -translate-x-1/2 of-float px-3 py-1.5 text-[13px] flex items-center gap-2" aria-live="polite">
              <Loader2 size={14} className="animate-spin" aria-hidden /> Reading the record
            </div>
          )}
          {(s.problem || s.missing) && (
            <div className="absolute z-[14] top-[104px] left-1/2 -translate-x-1/2 of-float px-4 py-3 text-[13px] max-w-[460px]" role="alert">
              {s.problem ?? 'The record asked for is not in this project any more.'} The sheet still shows the last record read.
              <button type="button" className="underline ml-2" onClick={() => s.set({ problem: null, missing: null })}>
                Close
              </button>
            </div>
          )}
          {s.drawer === 'streams' && <StreamsDrawer sheet={sheet} height={under} />}
          {s.drawer === 'runs' && <RunsDrawer />}
          {s.drawer === 'sources' && <SourcesDrawer sheet={sheet} />}
          {s.drawer === 'pins' && <PinsDrawer sheet={sheet} />}
          {!s.sideOpen && (
            <button type="button" className="absolute z-[10] right-0 top-1/2 -translate-y-1/2 of-float !rounded-r-none px-1.5 py-3" aria-label="Open the inspector" title="Open the inspector (I)" onClick={() => s.set({ sideOpen: true })}>
              <PanelRightOpen size={16} />
            </button>
          )}
        </div>
        <StatusBar sheet={sheet} plan={plan} />
      </div>
      {s.sideOpen && (
        <aside className="w-[384px] max-w-full shrink-0 border-l border-line bg-surface-1 flex flex-col min-h-0 max-[900px]:absolute max-[900px]:inset-y-0 max-[900px]:right-0 max-[900px]:z-[20]" aria-label="Inspector and Postdoc" data-testid="sheet-side">
          <div className="h-[46px] shrink-0 flex items-stretch border-b border-line px-2" role="tablist" aria-label="Side panel">
            {(['inspector', 'postdoc'] as const).map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={s.side === t}
                className={cx('px-3 text-[13.5px] font-medium border-b-2 -mb-px', s.side === t ? 'border-ink text-ink' : 'border-transparent text-ink-soft hover:text-ink')}
                onClick={() => s.set({ side: t })}
                data-testid={`side-${t}`}
              >
                {t === 'inspector' ? 'Inspector' : 'Postdoc'}
              </button>
            ))}
            <span className="flex-1" />
            <button type="button" className="px-2 text-ink-soft hover:text-ink" aria-label="Close the side panel" title="Close the side panel (I)" onClick={() => s.set({ sideOpen: false })}>
              <PanelRightClose size={16} />
            </button>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto" key={s.side === 'postdoc' ? 'postdoc' : s.compare && !s.value && !s.probing && s.tool !== 'probe' && !s.reviewing ? 'compare' : `${sheet.recordId}/${s.reviewing}/${s.probing ? `${s.probing.a}/${s.probing.b}` : (s.value ?? s.sel ?? '')}`}>
            {s.side === 'postdoc' ? (
              <PostdocDock sheet={sheet} />
            ) : s.reviewing ? (
              <DraftReview />
            ) : s.compare && !s.value && !s.probing && s.tool !== 'probe' ? (
              <ComparePanel key={`${s.compare.base.recordId}/${s.compare.other.recordId}`} />
            ) : (
              <Inspector sheet={sheet} plan={plan} />
            )}
          </div>
          {(s.side === 'postdoc' || !s.reviewing) && <Composer key={sheet.recordId} sheet={sheet} />}
        </aside>
      )}
    </div>
  );
}

function Middle({ children }: { children: React.ReactNode }) {
  return (
    <div className="h-full overflow-y-auto of-sheet grid place-items-center p-6" data-testid="sheet-screen">
      <div className="max-w-[640px] w-full">{children}</div>
    </div>
  );
}

/** A project with nothing to draw yet, or one whose records could not be read. */
function Start({ project }: { project: string }) {
  const s = useSheet();
  const name = useStore((x) => x.projects?.find((p) => p.id === project)?.name ?? project);
  if (s.listProblem)
    return (
      <Middle>
        <h1 className="text-[22px] leading-[28px] font-semibold">The service is not answering</h1>
        <p className="mt-2 text-[14px] leading-[21px]" role="alert">
          {s.listProblem} Your drafts and views are kept in this window’s storage and come back with it.
        </p>
        <button type="button" className="btn mt-4" onClick={() => { s.set({ project: null, loading: true }); void useSheet.getState().enter(project); }}>
          Try again
        </button>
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
      <h1 className="text-[24px] leading-[30px] font-semibold">{s.missing ? 'The record you had open is gone' : `${name} has no flowsheet yet`}</h1>
      <p className="mt-2 text-[14px] leading-[21px] text-ink-soft">
        {s.problem ?? (s.missing ? 'It is not in this project any more. Your drafts are still kept.' : 'The sheet draws a plant from its record. There are three ways to get one.')}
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
