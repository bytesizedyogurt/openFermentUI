// The Directory (ADR-025): each tool as a card, with its views as links and its planned surfaces as rows that open in
// place. A link opens in the open project.
import { useEffect, useLayoutEffect, useRef, type MouseEvent } from 'react';
import { ChevronDown, ChevronUp, CircleDashed } from 'lucide-react';
import { NoProject } from '@/components/ServiceNotice';
import { cx } from '@/components/ui';
import { DIRECTORY, HELD, TOOLS, VIEWS, linkTo, placeNamed, type Planned, type Tool } from '@/data/nav';
import { useRecheck } from '@/lib/recheck';
import { useMedia } from '@/lib/useMedia';
import { navigate, parseHash } from '@/router';
import { TABS } from '@/screens/Settings';
import { useStore } from '@/store';

/** A row starts under the card's name. From 1,280 to 1,399 px, four narrow columns, it starts further left so no name wraps. */
const ROW = 'flex items-center gap-2 h-[26px] pl-[58px] xl:max-[1400px]:pl-8 pr-3 text-table-dense focus-visible:-outline-offset-2';

/** The name of the screen a “Use now” address opens. A view's name comes before its card's. */
const nameAt = (to: string) => [...VIEWS, ...TOOLS].find((x) => x.to === to)?.label ?? TABS.find((t) => to === `/settings/${t.id}`)?.label ?? placeNamed(to);

/** A planned surface: its row, and under it, while open, what it will do, what to use now and what it waits for. */
export function PlannedRow({ place, open }: { place: Planned; open: boolean }) {
  const project = useStore((s) => s.projectId);
  const row = useRef<HTMLButtonElement>(null);
  const whole = useRef<HTMLDivElement>(null);
  /** The row's top in the window as it was pressed, in px. */
  const pressedAt = useRef<number | null>(null);
  const panel = place.to.slice(1).replace('/', '-');
  const Chevron = open ? ChevronUp : ChevronDown;
  // A row open above this one closes on the press and shortens the page. Scroll by as much, to keep this row in place.
  useLayoutEffect(() => {
    const top = pressedAt.current;
    pressedAt.current = null;
    const main = document.getElementById('of-main');
    if (open && top !== null && main) main.scrollTop += row.current!.getBoundingClientRect().top - top;
  }, [open]);
  useEffect(() => {
    if (!open) return;
    // One frame on, after `navigate` has scrolled an arriving page to its top.
    const frame = requestAnimationFrame(() => {
      whole.current?.scrollIntoView({ block: 'nearest' });
      row.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [open]);
  /** On the Directory the new address replaces the old one. From the interface kit it is a new history entry. */
  const go = (to: string) => {
    const { path } = parseHash();
    const here = path === DIRECTORY || path.startsWith('/planned/');
    navigate(to, { replace: here, still: here });
  };
  return (
    <div
      ref={whole}
      className="scroll-my-2"
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !open) return;
        go(DIRECTORY);
        row.current?.focus();
      }}
    >
      <button
        ref={row}
        type="button"
        className={cx(ROW, 'relative w-full text-left text-ink-soft hover:bg-surface-0 hover:text-ink')}
        aria-expanded={open}
        aria-controls={panel}
        onClick={() => {
          pressedAt.current = row.current!.getBoundingClientRect().top;
          go(open ? DIRECTORY : place.to);
        }}
        data-testid="planned-row"
      >
        <CircleDashed size={11} className="absolute left-[23px] xl:max-[1400px]:left-[11px]" aria-hidden />
        <span>{place.label}</span>
        <span className="ml-auto flex shrink-0 items-center gap-1 text-caption">
          Planned <Chevron size={13} aria-hidden />
        </span>
      </button>
      <div id={panel} hidden={!open} className="mx-2.5 mt-0.5 mb-1.5 space-y-1.5 rounded-btn border border-dashed border-line p-3 text-table-dense">
        <p>{place.does}.</p>
        {place.now.length > 0 && (
          <p>
            <span className="text-ink-soft">Use now:</span>{' '}
            {place.now.map((to, i) => (
              <span key={to}>
                {i > 0 && ', '}
                <a className="text-accent underline underline-offset-2" href={linkTo(to, project)}>
                  {nameAt(to)}
                </a>
              </span>
            ))}
          </p>
        )}
        <p>
          <span className="text-ink-soft">Waiting for:</span> {place.needs.join(', ')}
        </p>
      </div>
    </div>
  );
}

/** The number of records on the recheck list, once it is read and above zero. */
function ToRecheck() {
  const { count } = useRecheck();
  return count ? (
    <span className="ml-auto shrink-0">
      {count} record{count === 1 ? '' : 's'} changed
    </span>
  ) : null;
}

function ToolCard({ tool, open }: { tool: Tool; open?: string }) {
  const project = useStore((s) => s.projectId);
  const waiting = useStore((s) => s.records.filter((r) => r.status === 'unverified').length);
  const views = VIEWS.filter((v) => v.in === tool.to);
  const held = HELD.filter((p) => p.in === tool.to);
  return (
    <div className="card">
      <a className="flex gap-3 rounded-t-card border-b border-line px-3 py-2.5 hover:bg-surface-0" href={linkTo(tool.to, project)} data-testid="tool-card">
        <span className={cx('w-[34px] h-[34px] shrink-0 self-center rounded-btn grid place-items-center', tool.label === 'Postdoc' ? 'bg-violet/10 text-violet' : 'bg-accent-wash text-accent')}>
          <tool.icon size={18} aria-hidden />
        </span>
        <span className="min-w-0">
          <h2 className="text-heading font-semibold">{tool.label}</h2>
          <span className="block text-table-dense text-ink-soft">{tool.does}</span>
        </span>
      </a>
      {views.length + held.length > 0 && (
        <ul className="py-1.5">
          {views.map((v) => (
            <li key={v.label}>
              <a className={cx(ROW, 'hover:bg-surface-0 hover:text-accent')} href={linkTo(v.to, project)} data-testid="view-row">
                <span>{v.label}</span>
                {v.to === '/guild' && waiting > 0 && <span className="ml-auto shrink-0">{waiting} waiting</span>}
                {v.to === '/proforma/studies/recheck' && <ToRecheck />}
              </a>
            </li>
          ))}
          {held.map((p) => (
            <li key={p.to}>
              <PlannedRow place={p} open={p.to === open} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** `open` is the address of the planned surface whose row is open. */
export default function Directory({ open }: { open?: string }) {
  const project = useStore((s) => s.projectId);
  const setUI = useStore((s) => s.setUI);
  // Tailwind's `xl`. In two columns the third follows the first and the fourth the second, on screen and for Tab.
  const columns = useMedia('(min-width: 1280px)') ? [[1], [2], [3], [4]] : [[1, 3], [2, 4]];
  // Back returns to where the page was left: a followed link saves the scroll (px) on the Directory's history entry.
  useLayoutEffect(() => {
    const left = (window.history.state as { directoryTop?: number } | null)?.directoryTop;
    const main = document.getElementById('of-main');
    if (left !== undefined && main) main.scrollTop = left;
  }, []);
  const keepPlace = (e: MouseEvent) => {
    const main = document.getElementById('of-main');
    if (main && (e.target as Element).closest('a')) window.history.replaceState({ ...window.history.state, directoryTop: main.scrollTop }, '');
  };
  return (
    <div data-testid="directory" onClickCapture={keepPlace}>
      <h1 className="text-page-title font-semibold leading-tight mb-4">Directory</h1>
      <NoProject />
      <div className={cx('grid gap-3 items-start', columns.length === 4 ? 'grid-cols-4' : 'grid-cols-2')}>
        {columns.map((holds) => (
          <div key={holds[0]} className="flex flex-col gap-3">
            {holds
              .flatMap((column) => TOOLS.filter((t) => t.column === column))
              .map((t) => (
                <ToolCard key={t.to} tool={t} open={open} />
              ))}
          </div>
        ))}
      </div>
      <div className="mt-6 pt-4 border-t border-line flex gap-6 text-control leading-5">
        <a className="hover:text-accent" href={linkTo('/settings', project)}>
          Settings
        </a>
        <button type="button" className="hover:text-accent" onClick={() => setUI({ helpOpen: true })}>
          Keyboard shortcuts
        </button>
      </div>
    </div>
  );
}
