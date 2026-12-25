// The graphite frame round every screen (ADR-019): the rail of the sheet's places with the specialist screens under
// More, and the bar that says where a person is, finds things, compares and starts a scenario.
import { Activity, ChevronRight, CircleHelp, FlaskConical, GitCompareArrows, LayoutGrid, Moon, Pin, Play, Plus, Rows3, Rows4, Search, Sheet as SheetIcon, Sun, Table2, BookOpenText, type LucideIcon } from 'lucide-react';
import { useStore } from '@/store';
import { href, navigate, useRoute } from '@/router';
import { DESTINATIONS } from '@/data/nav';
import { JobsPanel } from './JobsTray';
import { ProjectSwitch } from './ProjectSwitch';
import { Popover, cx } from './ui';
import { parseRef, streamName } from '@/lib/sheet';
import { useSheet, whenOpen, type Drawer } from '@/workspace/state';

/** The open project's sheet, or the list of projects when none is open. */
export function goSheet(then?: () => void) {
  const project = useStore.getState().projectId;
  navigate(project ? `/p/${encodeURIComponent(project)}` : '/');
  if (project && then) whenOpen(project, then);
}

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
  const elsewhere = !onSheet && route.path !== '/';
  return (
    <nav className="of-rail hidden md:flex flex-col w-[74px] shrink-0 px-1.5 py-2 gap-0.5 overflow-y-auto" aria-label="Primary">
      {PLACES.map((p) => {
        const on = onSheet && drawer === p.id;
        return (
          <button
            key={p.label}
            type="button"
            className="of-rail-item disabled:opacity-40"
            data-on={on}
            aria-current={on ? 'page' : undefined}
            disabled={!projectId}
            title={projectId ? p.does : 'Open a project first'}
            data-testid={`rail-${p.label.toLowerCase()}`}
            onClick={() => {
              const set = useSheet.getState().set;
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
                  onClick={(e) => e.currentTarget.ownerDocument.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))}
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
              <a href="#/" className="flex-1 rounded-md px-2 py-1.5 text-[13px] hover:bg-ink/5">
                All projects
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

function Crumbs() {
  const route = useRoute();
  const onSheet = useOnSheet();
  const s = useSheet();
  const sep = <ChevronRight size={14} className="shrink-0 opacity-50" aria-hidden />;
  const step = 'truncate max-w-[220px] text-[rgb(var(--frame-soft))] hover:text-[rgb(var(--frame-ink))]';
  if (!onSheet) {
    const d = DESTINATIONS.find((x) => isActive(route.path, x.to));
    const words = d?.label ?? (route.segments[0] === 'overview' ? 'Overview' : route.segments[0] === 'settings' ? 'Settings' : null);
    return words ? (
      <>
        {sep}
        <span className="truncate" aria-current="page">
          {words}
        </span>
      </>
    ) : null;
  }
  if (!s.sheet) return null;
  const area = s.sheet.areas.find((a) => a.id === s.scope.area);
  const p = s.sel ? parseRef(s.sel) : null;
  const thing = p?.kind === 'unit' ? p.id : p?.kind === 'stream' ? s.sheet.streams.find((x) => x.key === p.id) : null;
  const plant = s.sheet.scenarioTitle ?? s.sheet.title;
  return (
    <>
      {sep}
      <button type="button" className={step} onClick={() => s.goScope({ area: null, grouped: s.scope.grouped }, { sel: null, frame: 'fit' })} title={`${plant}: the whole plant`}>
        {plant}
      </button>
      {area && (
        <>
          {sep}
          <button type="button" className={step} onClick={() => s.goScope({ area: area.id, grouped: s.scope.grouped }, { sel: null, frame: 'fit' })}>
            {area.label}
          </button>
        </>
      )}
      {thing && (
        <>
          {sep}
          <span className="font-num text-[12.5px] truncate" aria-current="location">
            {typeof thing === 'string' ? thing : streamName(thing)}
          </span>
        </>
      )}
    </>
  );
}

export function WorkspaceHeader() {
  const ui = useStore((s) => s.ui);
  const setUI = useStore((s) => s.setUI);
  const jobs = useStore((s) => s.jobs);
  const activeRunId = useStore((s) => s.activeRunId);
  const reviewer = useStore((s) => s.reviewer.trim());
  const projectId = useStore((s) => s.projectId);
  const running = jobs.filter((j) => j.status === 'running').length + (activeRunId ? 1 : 0);
  // The sheet may still hold the project that was open before this one.
  const mine = useSheet((s) => s.project === projectId);
  const compare = useSheet((s) => s.compare) && mine;
  const sheet = useSheet((s) => (s.project === projectId ? s.sheet : null));
  const onSheet = useOnSheet();
  const set = useSheet((s) => s.set);

  const startCompare = () => {
    if (onSheet && compare) void useSheet.getState().exitCompare();
    else goSheet(() => set({ drawer: 'runs', choosing: true }));
  };
  const newScenario = () => {
    if (sheet?.runnable || !sheet) goSheet(() => set({ reviewing: true, sideOpen: true, side: 'inspector' }));
    else {
      setUI({ newScenarioOpen: true });
      navigate('/proforma');
    }
  };
  return (
    <header className="of-frame-bar h-14 shrink-0 flex items-center gap-2.5 pl-3 pr-3 relative z-[30]">
      <a href="#/" className="flex items-center gap-2 shrink-0" title="All projects" aria-label="openFerment: all projects">
        <svg width={26} height={26} viewBox="0 0 26 26" aria-hidden>
          <path d="M9 3h8M10.5 3v6.2L5 19.4A2.6 2.6 0 0 0 7.3 23h11.4a2.6 2.6 0 0 0 2.3-3.6L15.5 9.2V3" fill="none" stroke="rgb(var(--lime))" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" />
          <path d="M8 17.5h10" stroke="rgb(var(--lime))" strokeWidth={1.9} strokeLinecap="round" />
        </svg>
        <span className="hidden xl:inline text-[16px] font-semibold tracking-[-0.01em]">openFerment</span>
      </a>
      <div className="flex items-center gap-1.5 min-w-0 text-[13.5px]">
        <ProjectSwitch />
        <span className="hidden lg:flex items-center gap-1.5 min-w-0">
          <Crumbs />
        </span>
      </div>
      <span className="flex-1" />
      <button type="button" className="of-frame-btn" onClick={() => setUI({ paletteOpen: true })} title="Find equipment, streams, runs, papers and commands (⌘K)" data-testid="find">
        <Search size={15} aria-hidden /> <span className="hidden sm:inline">Find</span>
        <span className="hidden lg:inline text-[12px] text-[rgb(var(--frame-soft))]">⌘K</span>
      </button>
      {projectId && (
        <button type="button" className="of-frame-btn hidden md:inline-flex" aria-pressed={!!compare} onClick={startCompare} disabled={onSheet && !sheet} title={compare ? 'Put the comparison away (C)' : 'Compare the run on the sheet with another (C)'} data-testid="compare">
          <GitCompareArrows size={15} aria-hidden /> {compare && onSheet ? 'End compare' : 'Compare'}
        </button>
      )}
      {projectId && (
        <button type="button" className="of-frame-btn of-lime" onClick={newScenario} title={sheet && !sheet.runnable ? 'This record has no model to run: choose a plant to run in Proforma' : 'Propose changes to the run on the sheet, then run them'} data-testid="new-scenario-draft">
          <Plus size={15} aria-hidden /> <span className="hidden sm:inline">New scenario</span>
        </button>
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
            <span className={cx('text-[12.5px] truncate max-w-[9rem]', !reviewer && 'text-[rgb(var(--lime))]')} data-testid="signed-in">
              {reviewer || 'No reviewer name set'}
            </span>
          </button>
        )}
      >
        <div className="text-[13px] space-y-1 -m-1">
          <a className="block rounded-md px-2 py-1.5 hover:bg-ink/5" href={href('/settings/corpus')} title={reviewer ? `Decisions and assumptions are signed ${reviewer}` : undefined}>
            {reviewer ? 'Change your reviewer name' : 'Set your reviewer name'}
          </a>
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
