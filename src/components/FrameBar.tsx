// The bar over every screen (ADR-025): the map, the Directory and the open project, what the screen puts in the middle,
// and Jobs while there is something to say of them.
import type { ReactNode } from 'react';
import { Activity, LayoutGrid, Map as MapIcon, Sheet as SheetIcon } from 'lucide-react';
import { mapLeft } from '@/atlas/pages/words';
import { DIRECTORY } from '@/data/nav';
import { href } from '@/router';
import { useStore } from '@/store';
import { JobsPanel } from './JobsTray';
import { Popover, cx } from './ui';

export function FrameBar({ on, onProject, children }: { on: 'map' | 'directory' | 'project' | null; onProject?: () => void; children?: ReactNode }) {
  const projectId = useStore((s) => s.projectId);
  // A list that cannot be read leaves the project its id.
  const name = useStore((s) => (s.projects ? s.projects.find((p) => p.id === s.projectId)?.name : s.projectsProblem ? s.projectId : null));
  const here = (place: 'map' | 'directory' | 'project') => ({ className: 'of-home', 'data-on': on === place, 'aria-current': on === place ? ('page' as const) : undefined });
  return (
    <header className="of-frame-bar h-14 shrink-0 flex items-center gap-2.5 px-3 relative z-[40]">
      <span className="flex items-center gap-2 shrink-0" data-testid="mark">
        <svg width={26} height={26} viewBox="0 0 26 26" aria-hidden>
          <path d="M9 3h8M10.5 3v6.2L5 19.4A2.6 2.6 0 0 0 7.3 23h11.4a2.6 2.6 0 0 0 2.3-3.6L15.5 9.2V3" fill="none" stroke="rgb(var(--lime))" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" />
          <path d="M8 17.5h10" stroke="rgb(var(--lime))" strokeWidth={1.9} strokeLinecap="round" />
        </svg>
        <span className="text-[16px] font-semibold tracking-[-0.01em]">openFerment</span>
      </span>
      <nav className="flex items-center gap-1 ml-2 min-w-0" aria-label="Primary">
        <a {...here('map')} href={mapLeft()} title="Map (G then M)" data-testid="go-map">
          <MapIcon size={16} aria-hidden /> Map
        </a>
        <a {...here('directory')} href={href(DIRECTORY)} title="Directory (G then D)" data-testid="go-directory">
          <LayoutGrid size={16} aria-hidden /> Directory
        </a>
        {projectId && name && (
          <a
            {...here('project')}
            className="of-home min-w-0 max-w-[260px]"
            href={`#/p/${encodeURIComponent(projectId)}`}
            onClick={onProject && ((e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey) return;
              e.preventDefault();
              onProject();
            })}
            title={`Flowsheet of ${name} (G then H)`}
            data-testid="go-project"
          >
            <SheetIcon size={16} className="shrink-0" aria-hidden /> <span className="truncate">{name}</span>
          </a>
        )}
      </nav>
      <div className="flex-1 min-w-0 flex items-center gap-2.5 text-[13.5px]">{children}</div>
      <Jobs />
    </header>
  );
}

/** Shown while a job is running, and once one has failed or the service has refused something since the page loaded. */
function Jobs() {
  const running = useStore((s) => s.jobs.filter((j) => j.status === 'running').length);
  const failed = useStore((s) => s.jobs.filter((j) => j.status === 'failed').length);
  const notices = useStore((s) => s.notices.length);
  const count = running || failed || notices;
  if (!count) return null;
  const says = [running && `${running} running`, failed && `${failed} failed`, notices && `${notices} ${notices === 1 ? 'notice' : 'notices'}`].filter(Boolean).join(', ');
  return (
    <Popover
      openOnHover={false}
      width={360}
      label="Jobs"
      trigger={(p) => (
        <button {...p} type="button" className="of-frame-btn shrink-0" aria-label={`Jobs, ${says}`} data-testid="jobs">
          <Activity size={15} aria-hidden /> Jobs
          <span className={cx('min-w-[18px] h-[18px] px-1 rounded-full text-[11.5px] font-semibold grid place-items-center', running ? 'bg-lime text-[rgb(var(--lime-ink))]' : failed ? 'bg-signal-error text-white' : 'bg-white text-black')} aria-hidden>
            {count}
          </span>
        </button>
      )}
    >
      <JobsPanel />
    </Popover>
  );
}
