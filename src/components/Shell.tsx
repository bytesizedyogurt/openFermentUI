// The graphite frame round every screen (ADR-019): the rail of the sheet's places with the specialist screens under
// More, and the bar that says where a person is, finds things, compares and starts a scenario.
import { mapLeft } from '@/atlas/pages/words';
import { Fragment, useLayoutEffect, useRef, useState } from 'react';
import {
  Activity,
  BookOpenText,
  ChevronRight,
  CircleHelp,
  Ellipsis,
  FlaskConical,
  GitCompareArrows,
  LayoutGrid,
  ListChecks,
  Loader2,
  Map as MapIcon,
  Moon,
  Pin,
  Play,
  Plus,
  Rows3,
  Rows4,
  Search,
  Sheet as SheetIcon,
  Sun,
  Table2,
  TriangleAlert,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import { usePlantRun } from '@/lib/plantRun';
import { useStore } from '@/store';
import { href, navigate, parseHash, useRoute } from '@/router';
import { DESTINATIONS, PROJECTS } from '@/data/nav';
import { JobsPanel } from './JobsTray';
import { ProjectSwitch } from './ProjectSwitch';
import { Popover, closePopover, cx } from './ui';
import { askName } from '@/lib/askName';
import { parseRef, plantName, streamName } from '@/lib/sheet';
import { LoopList } from '@/workspace/Chrome';
import { loopHere } from '@/workspace/loopPlan';
import { besideOf } from '@/workspace/marks';
import { nextStep, runName, stageOf, useSheet, whenOpen, type Drawer, type SheetState, type Stage } from '@/workspace/state';
import { useScale } from '@/workspace/scale/store';

const sheetAddress = (project: string) => `#/p/${encodeURIComponent(project)}`;
/** The open project's sheet, or the list of projects when none is open. */
export function goSheet(then?: () => void) {
  const project = useStore.getState().projectId;
  navigate(project ? sheetAddress(project) : PROJECTS);
  if (project && then) whenOpen(project, then);
}
/** The map: with the open study's own place on it from inside a project, the whole of it from anywhere else. */
export const mapAddress = (project: string | null) => (project ? `#/p/${encodeURIComponent(project)}/map` : mapLeft());
export const goMap = () => navigate(mapAddress(parseHash().project));

export function useOnSheet(): boolean {
  const route = useRoute();
  return route.project !== null && (route.segments.length === 0 || route.segments[0] === 'sheet');
}

const isActive = (path: string, to: string) => path === to || path.startsWith(`${to}/`);

const PLACES: { id: Drawer; label: string; icon: LucideIcon; does: string }[] = [
  { id: null, label: 'Sheet', icon: SheetIcon, does: 'The plant as a drawing' },
  { id: 'streams', label: 'Streams', icon: Table2, does: 'Every stream in a table under the drawing (S)' },
  { id: 'runs', label: 'Runs', icon: Play, does: 'This project’s runs and records' },
  { id: 'sources', label: 'Sources', icon: BookOpenText, does: 'What this record and its inputs rest on, and the project’s papers' },
  { id: 'pins', label: 'Pins', icon: Pin, does: 'Places, questions and views kept with the project' },
];

export function WorkspaceRail() {
  const route = useRoute();
  const onSheet = useOnSheet();
  const drawer = useSheet((s) => s.drawer);
  const projectId = useStore((s) => s.projectId);
  const setUI = useStore((s) => s.setUI);
  // Every place but the sheet reads a flowsheet, so they open once the project has one.
  const empty = useSheet((s) => s.project === projectId && !s.loading && !s.sheet && s.records !== null && !s.records.length);
  const elsewhere = !onSheet && route.path !== PROJECTS;
  const none = useStore((s) => s.projects?.length === 0);
  return (
    <nav className="of-rail hidden md:flex flex-col w-[74px] shrink-0 px-1.5 py-2 gap-0.5 overflow-y-auto" aria-label="Primary">
      <a className="of-rail-item" href={mapAddress(route.project)} title="Reference sites and studies on the map (G then M)" data-testid="rail-map">
        <MapIcon size={19} aria-hidden />
        Map
      </a>
      {PLACES.map((p) => {
        const on = onSheet && drawer === p.id;
        return (
          <button
            key={p.label}
            type="button"
            className="of-rail-item disabled:opacity-40"
            data-on={on}
            aria-current={on ? 'page' : undefined}
            disabled={!projectId || (empty && p.id !== null)}
            title={!projectId ? 'Open a project first' : empty && p.id ? 'Opens when the project has a flowsheet' : p.does}
            data-testid={`rail-${p.label.toLowerCase()}`}
            onClick={() => {
              const set = useSheet.getState().set;
              // The sheet itself lies under the scale stage.
              if (p.id === null) useScale.getState().close();
              const next = onSheet && drawer === p.id ? null : p.id;
              if (onSheet) set({ drawer: next, choosing: false });
              else goSheet(() => set({ drawer: p.id, choosing: false }));
            }}
          >
            <p.icon size={19} aria-hidden />
            {p.label}
          </button>
        );
      })}
      {(none || (projectId && empty)) && (
        <p className="px-1 pt-2 text-center text-[12px] leading-[15px]" data-testid="rail-waits">
          {none ? 'These open with your first project' : 'These open once a plant has run'}
        </p>
      )}
      <span className="flex-1 min-h-3" />
      <Popover
        openOnHover={false}
        width={328}
        label="More places"
        trigger={(p) => (
          <button {...p} type="button" className="of-rail-item" data-on={elsewhere} title="The specialist screens, the project’s overview and settings" data-testid="rail-more">
            <LayoutGrid size={19} aria-hidden />
            More
          </button>
        )}
      >
        <nav aria-label="More places" className="-m-1">
          <ul>
            {[...(projectId ? [{ to: '/overview', label: 'Project overview', descriptor: 'conversations and the live trace', icon: FlaskConical }] : []), ...DESTINATIONS].map((d) => (
              <li key={d.to}>
                <a
                  href={href(d.to)}
                  className={cx('flex items-center gap-3 rounded-md px-2 py-1.5 hover:bg-ink/5', isActive(route.path, d.to) && 'bg-ink/[0.07]')}
                  aria-current={isActive(route.path, d.to) ? 'page' : undefined}
                  onClick={closePopover}
                >
                  <d.icon size={16} className="text-ink-soft shrink-0" aria-hidden />
                  <span className="min-w-0">
                    <span className="block text-[13.5px] leading-[17px] font-medium">{d.label}</span>
                    <span className="block text-[12px] leading-[15px] text-ink-soft truncate">{d.descriptor}</span>
                  </span>
                </a>
              </li>
            ))}
            <li className="border-t border-line mt-1 pt-1 flex">
              <a href={href('/settings/appearance')} className="flex-1 rounded-md px-2 py-1.5 text-[13px] hover:bg-ink/5">
                Settings
              </a>
              <a href={href(PROJECTS)} className="flex-1 rounded-md px-2 py-1.5 text-[13px] hover:bg-ink/5" onClick={closePopover} data-testid="all-projects">
                Projects
              </a>
            </li>
          </ul>
        </nav>
      </Popover>
      <button type="button" className="of-rail-item" title="Help and shortcuts (?)" onClick={() => setUI({ helpOpen: true })}>
        <CircleHelp size={19} aria-hidden />
        Help
      </button>
    </nav>
  );
}

interface Step {
  label: string;
  title?: string;
  /** Set in the number face, as every tag on the drawing is. */
  tag?: boolean;
  /** The way back to it; the last step is where the person stands. */
  go?: () => void;
  /** The step opens this choice. */
  menu?: React.ReactNode;
}

/** Where a person stands on the sheet: the plant, its area or loop, and the thing in hand. */
function stepsOf(s: SheetState): Step[] {
  const { sheet, scope, sel } = s;
  if (!sheet) return [];
  const { grouped } = scope;
  const plant: Step = { label: plantName(sheet.title), title: `${sheet.title}: the whole plant`, go: () => s.goScope({ area: null, grouped }, { sel: null, frame: 'fit' }) };
  const area = sheet.areas.find((a) => a.id === scope.area);
  const loop = loopHere(sheet, besideOf(s.compare), scope.loop)?.loop;
  const inside: Step[] = area
    ? [{ label: area.label, title: area.basisWords, go: () => s.goScope({ area: area.id, grouped }, { sel: null, frame: 'fit' }) }]
    : loop
      ? [
          { label: 'Utilities', menu: <LoopList sheet={sheet} /> },
          { label: loop.label, go: () => s.goScope(scope, { sel: null, frame: 'fit' }) },
        ]
      : [];
  const p = sel ? parseRef(sel) : null;
  const stream = p?.kind === 'stream' ? sheet.streams.find((x) => x.key === p.id) : null;
  const picked = p?.kind === 'area' ? sheet.areas.find((a) => a.id === p.id && a.id !== scope.area)?.label : null;
  const thing: Step[] = p?.kind === 'unit' ? [{ label: p.id, tag: true }] : stream ? [{ label: streamName(stream), tag: true }] : picked ? [{ label: picked }] : [];
  return [plant, ...inside, ...thing];
}

const STEP = 'text-[rgb(var(--frame-soft))] hover:text-[rgb(var(--frame-ink))]';
const Sep = () => <ChevronRight size={14} className="shrink-0 opacity-50" aria-hidden />;

/** The path in the room the bar has. Where it is short of room the middle steps fold into one button, the nearest to the project first. */
function Path({ steps }: { steps: Step[] }) {
  const box = useRef<HTMLElement>(null);
  const ghost = useRef<HTMLSpanElement>(null);
  const [folded, setFolded] = useState(0);
  const words = steps.map((x) => x.label).join('/');
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fold = () => {
      const each = [...ghost.current!.children].map((c) => c.getBoundingClientRect().width + 26);
      let over = each.reduce((a, b) => a + b, 0) - el.clientWidth;
      let n = 0;
      while (over > 0 && n < each.length - 1) over -= each[n] - (n++ === 0 ? 50 : 0);
      setFolded(n);
    };
    const ro = new ResizeObserver(fold);
    ro.observe(el);
    fold();
    return () => ro.disconnect();
  }, [words]);
  const last = steps.length - 1;
  const face = (x: Step) => (x.tag ? 'font-num text-[12.5px]' : '');
  return (
    <nav ref={box} className="relative flex items-center gap-1.5 flex-1 min-w-0 overflow-hidden" aria-label="Where you are" data-testid="crumbs">
      <span ref={ghost} className="absolute invisible whitespace-nowrap" aria-hidden>
        {steps.map((x) => (
          <span key={x.label} className={face(x)}>
            {x.label}
          </span>
        ))}
      </span>
      {folded > 0 && (
        <>
          <Sep />
          <Popover
            openOnHover={false}
            width={240}
            label="Steps between"
            trigger={(p) => (
              <button {...p} type="button" className={cx(STEP, 'h-7 w-7 grid place-items-center rounded shrink-0')} aria-label="Show the steps between" title={steps.slice(0, folded).map((x) => x.label).join(' > ')}>
                <Ellipsis size={16} aria-hidden />
              </button>
            )}
          >
            <ul className="-m-1">
              {steps.slice(0, folded).map(
                (x) =>
                  x.go && (
                    <li key={x.label}>
                      <button type="button" className="w-full text-left rounded-md px-2 py-1.5 text-[13px] hover:bg-ink/5" onClick={(e) => { x.go!(); closePopover(e); }}>
                        {x.label}
                      </button>
                    </li>
                  ),
              )}
            </ul>
          </Popover>
        </>
      )}
      {steps.slice(folded).map((x, i) => (
        <Fragment key={x.label}>
          <Sep />
          {i + folded === last ? (
            <span className={cx('truncate', face(x))} title={x.title ?? x.label} aria-current="location">
              {x.label}
            </span>
          ) : x.menu ? (
            <Popover openOnHover={false} width={348} label={x.label} trigger={(p) => (
              <button {...p} type="button" className={cx(STEP, 'min-h-[28px] whitespace-nowrap')}>
                {x.label}
              </button>
            )}>
              {x.menu}
            </Popover>
          ) : (
            <button type="button" className={cx(STEP, 'min-h-[28px] whitespace-nowrap', face(x))} onClick={x.go} title={x.title ?? x.label}>
              {x.label}
            </button>
          )}
        </Fragment>
      ))}
    </nav>
  );
}

function Crumbs() {
  const route = useRoute();
  const onSheet = useOnSheet();
  const s = useSheet();
  if (onSheet) return <Path steps={stepsOf(s)} />;
  const d = DESTINATIONS.find((x) => isActive(route.path, x.to));
  const words = d?.label ?? (route.segments[0] === 'overview' ? 'Overview' : route.segments[0] === 'settings' ? 'Settings' : null);
  return <Path steps={words ? [{ label: words }] : []} />;
}

/** What the lime button does next, by where the run on the sheet stands. */
const NEXT: Record<Stage, { label: string; title: string; icon: LucideIcon }> = {
  none: { label: 'New scenario', title: 'Propose changes to the run on the sheet, then run them', icon: Plus },
  fixed: { label: 'New scenario', title: 'This record has no model behind it: see where a scenario can start', icon: Plus },
  draft: { label: 'Review draft', title: 'Every proposed value beside the baseline, then the run', icon: ListChecks },
  running: { label: 'See the run', title: 'The draft waits for its run: see where it stands', icon: Loader2 },
  refused: { label: 'Review draft', title: 'The run did not go through. The draft is kept, with what stopped it.', icon: TriangleAlert },
  done: { label: 'Compare result', title: 'The draft ran: set its result beside the baseline', icon: GitCompareArrows },
  compare: { label: 'Back', title: 'Put the comparison away and return to where it started, as you left it', icon: Undo2 },
};

export function WorkspaceHeader() {
  const ui = useStore((s) => s.ui);
  const setUI = useStore((s) => s.setUI);
  const jobs = useStore((s) => s.jobs);
  const activeRunId = useStore((s) => s.activeRunId);
  const reviewer = useStore((s) => s.reviewer.trim());
  const projectId = useStore((s) => s.projectId);
  const running = jobs.filter((j) => j.status === 'running').length + (activeRunId ? 1 : 0);
  // The sheet may still hold the project that was open before this one.
  const sheet = useSheet((s) => (s.project === projectId ? s.sheet : null));
  const empty = useSheet((s) => s.project === projectId && !s.loading && !s.sheet && s.records !== null && !s.records.length);
  const stage = useSheet((s) => (s.project === projectId ? stageOf(s) : 'none'));
  const onSheet = useOnSheet();
  const choosing = useRoute().path === '/proforma/studies';
  const asked = usePlantRun((s) => !!s.asked);
  const set = useSheet((s) => s.set);
  const next = NEXT[stage];
  // The way back names the run it goes to.
  const back = useSheet((s) => (s.compare ? `Back to ${runName(s.compare.before.runId)}` : null));

  const startCompare = () => goSheet(() => {
    // A comparison that came up while this press waited has its answer already.
    if (!useSheet.getState().compare) set({ drawer: 'runs', choosing: true });
  });
  return (
    <header className="of-frame-bar h-14 shrink-0 flex items-center gap-2.5 pl-3 pr-3 relative z-[30]">
      <a href="#/" className="flex items-center gap-2 shrink-0" title="Map" aria-label="openFerment: the map" data-testid="mark">
        <svg width={26} height={26} viewBox="0 0 26 26" aria-hidden>
          <path d="M9 3h8M10.5 3v6.2L5 19.4A2.6 2.6 0 0 0 7.3 23h11.4a2.6 2.6 0 0 0 2.3-3.6L15.5 9.2V3" fill="none" stroke="rgb(var(--lime))" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" />
          <path d="M8 17.5h10" stroke="rgb(var(--lime))" strokeWidth={1.9} strokeLinecap="round" />
        </svg>
        <span className="hidden xl:inline text-[16px] font-semibold tracking-[-0.01em]">openFerment</span>
      </a>
      <span className="hidden xl:block w-px h-6 bg-[rgb(var(--frame-line))] ml-2" aria-hidden />
      <div className="flex items-center gap-1.5 flex-1 min-w-0 text-[13.5px]">
        <ProjectSwitch />
        <Crumbs />
      </div>
      <button type="button" className="of-frame-btn" onClick={() => setUI({ paletteOpen: true })} title="Find equipment, streams, runs, papers and commands (⌘K)" data-testid="find">
        <Search size={15} aria-hidden /> <span className="hidden sm:inline">Find</span>
        <span className="hidden lg:inline text-[12px] text-[rgb(var(--frame-soft))]">⌘K</span>
      </button>
      {projectId && !empty && stage !== 'compare' && (
        <button type="button" className="of-frame-btn max-md:!hidden" onClick={startCompare} disabled={onSheet && !sheet} title="Compare the run on the sheet with another (C)" data-testid="compare">
          <GitCompareArrows size={15} aria-hidden /> Compare
        </button>
      )}
      {projectId && (
        empty ? (
          // The empty sheet has the plant and its run on it, and Studies has every plant.
          !onSheet && !choosing && (
            <a className="of-frame-btn of-lime" href={sheetAddress(projectId)} title={asked ? 'Where the plant’s run stands' : 'The model plant, ready to run'} data-testid="run-a-plant">
              {asked ? <Loader2 size={15} className="motion-safe:animate-spin" aria-hidden /> : <Play size={15} aria-hidden />} {asked ? 'See the run' : 'Run a plant'}
            </a>
          )
        ) : (
          <button type="button" className="of-frame-btn of-lime" onClick={() => goSheet(nextStep)} title={next.title} data-stage={stage} data-testid="new-scenario-draft">
            <next.icon size={15} className={cx(stage === 'running' && 'motion-safe:animate-spin')} aria-hidden /> <span className="hidden sm:inline">{stage === 'compare' ? back : next.label}</span>
          </button>
        )
      )}
      <span className="w-px h-6 bg-[rgb(var(--frame-line))] mx-0.5 hidden md:block" aria-hidden />
      <Popover
        openOnHover={false}
        width={360}
        label="Jobs"
        trigger={(p) => (
          <button {...p} type="button" className="of-frame-btn !border-transparent !px-2 relative" title="Jobs" aria-label={`Jobs tray, ${running} running`}>
            <Activity size={16} aria-hidden />
            {running > 0 && <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-lime text-[10.5px] font-semibold grid place-items-center text-[rgb(var(--lime-ink))]">{running}</span>}
          </button>
        )}
      >
        <JobsPanel onClose={() => {}} />
      </Popover>
      <Popover
        openOnHover={false}
        width={250}
        label="You and this window"
        trigger={(p) => (
          <button {...p} type="button" className="of-frame-btn !border-transparent !px-1.5" title="Your name and how this window looks">
            <span className={cx('text-[12.5px] truncate max-w-[9rem]', !reviewer && 'text-[rgb(var(--frame-soft))]')} data-testid="signed-in">
              {reviewer || 'Your name'}
            </span>
          </button>
        )}
      >
        <div className="text-[13px] space-y-1 -m-1">
          {reviewer ? (
            <a className="block rounded-md px-2 py-1.5 hover:bg-ink/5" href={href('/settings/corpus')} onClick={closePopover} title={`What you keep is kept as ${reviewer}`}>
              Change your name
            </a>
          ) : (
            <button type="button" className="w-full text-left rounded-md px-2 py-1.5 hover:bg-ink/5" onClick={() => void askName()} data-testid="give-name">
              Give your name
              <span className="block text-[12px] leading-[16px] text-ink-soft">Asked for when you first keep something.</span>
            </button>
          )}
          <button type="button" className="w-full flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-ink/5" onClick={() => setUI({ theme: ui.theme === 'bench' ? 'night' : 'bench' })} aria-label="Toggle theme">
            {ui.theme === 'bench' ? <Moon size={14} aria-hidden /> : <Sun size={14} aria-hidden />}
            {ui.theme === 'bench' ? 'Dark' : 'Light'} appearance <span className="kbd ml-auto">⇧T</span>
          </button>
          <button type="button" className="w-full flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-ink/5" onClick={() => setUI({ density: ui.density === 'dense' ? 'comfortable' : 'dense' })} aria-label={`Density: ${ui.density}`}>
            {ui.density === 'dense' ? <Rows3 size={14} aria-hidden /> : <Rows4 size={14} aria-hidden />}
            {ui.density === 'dense' ? 'Comfortable' : 'Dense'} rows <span className="kbd ml-auto">⇧D</span>
          </button>
        </div>
      </Popover>
    </header>
  );
}
