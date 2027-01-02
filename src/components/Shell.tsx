// The one bar over every screen (ADR-019, ADR-025): the map's search on the map, and elsewhere Find, with the path on the
// flowsheet. The ways to the open flowsheet and to the map are here too.
import { Find } from '@/atlas/pages/Find';
import type { AtlasRoute } from '@/atlas/pages/props';
import { go, mapLeft } from '@/atlas/pages/words';
import { Fragment, useLayoutEffect, useRef, useState } from 'react';
import { ChevronRight, Ellipsis, Search } from 'lucide-react';
import { useStore } from '@/store';
import { navigate, useRoute, type Route } from '@/router';
import { PROJECTS } from '@/data/nav';
import { FrameBar } from './FrameBar';
import { Popover, closePopover, cx } from './ui';
import { parseRef, streamName } from '@/lib/sheet';
import { LoopList } from '@/workspace/Chrome';
import { loopHere } from '@/workspace/loopPlan';
import { besideOf } from '@/workspace/marks';
import { backToSheet } from '@/workspace/scale/passage';
import { useSheet, whenOpen, type SheetState } from '@/workspace/state';

/** The open project's flowsheet, or the list of projects when none is open. */
export function goSheet(then?: () => void) {
  const project = useStore.getState().projectId;
  navigate(project ? `#/p/${encodeURIComponent(project)}` : PROJECTS);
  if (project && then) whenOpen(project, then);
}
export const goMap = () => go(mapLeft());

export function useOnSheet(): boolean {
  const route = useRoute();
  return route.project !== null && (route.segments.length === 0 || route.segments[0] === 'sheet');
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

/** Where a person is inside the plant: its area or loop, and the thing in hand. The title names the plant. */
function stepsOf(s: SheetState): Step[] {
  const { sheet, scope, sel } = s;
  if (!sheet) return [];
  const { grouped } = scope;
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
  return [...inside, ...thing];
}

const STEP = 'text-[rgb(var(--frame-soft))] hover:text-[rgb(var(--frame-ink))]';
const Sep = () => <ChevronRight size={14} className="shrink-0 opacity-50" aria-hidden />;

/** The path in the room the bar has. Where it is short of room the middle steps fold into one button, the outermost first. */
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
  const face = (x: Step) => (x.tag ? 'font-num text-label' : '');
  return (
    <nav ref={box} className="relative flex items-center gap-1.5 flex-1 min-w-0 overflow-hidden" aria-label="Breadcrumb" data-testid="crumbs">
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
            label="Intermediate levels"
            trigger={(p) => (
              <button {...p} type="button" className={cx(STEP, 'h-7 w-7 grid place-items-center rounded-input shrink-0')} aria-label="Show intermediate levels" title={steps.slice(0, folded).map((x) => x.label).join(' > ')}>
                <Ellipsis size={16} aria-hidden />
              </button>
            )}
          >
            <ul className="-m-1">
              {steps.slice(0, folded).map(
                (x) =>
                  x.go && (
                    <li key={x.label}>
                      <button type="button" className="w-full text-left rounded-btn px-2 py-1.5 text-table-dense hover:bg-ink/5" onClick={(e) => { x.go!(); closePopover(e); }}>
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

/** The path on the flowsheet. It alone follows the sheet's state, so the rest of the bar keeps still. */
function SheetPath() {
  const s = useSheet();
  return <Path steps={stepsOf(s)} />;
}

/** The bar. `map` is what the map shows at this address, if it is the map's; `from` is the screen under it. */
export function Bar({ map, from }: { map: AtlasRoute | null; from: Route | null }) {
  const setUI = useStore((s) => s.setUI);
  const onSheet = useOnSheet();
  // An address that names another project shows a notice in place of a flowsheet, and the bar then marks nothing.
  const { project } = useRoute();
  const open = useStore((x) => x.projectId === project);
  return (
    <FrameBar on={map ? 'map' : onSheet ? (open ? 'project' : null) : 'directory'} onProject={map && project ? () => backToSheet(project, from) : undefined}>
      {map ? (
        <Find chosen={map.view === 'site' ? (map.a ?? null) : null} />
      ) : (
        <>
          {onSheet ? <SheetPath /> : <span className="flex-1" />}
          <button type="button" className="of-frame-btn shrink-0" onClick={() => setUI({ paletteOpen: true })} title="Find a tool, a run, a paper or a part of the plant (⌘K or /)" data-testid="find">
            <Search size={15} aria-hidden /> Find <span className="text-caption text-[rgb(var(--frame-soft))]">⌘K</span>
          </button>
        </>
      )}
    </FrameBar>
  );
}
