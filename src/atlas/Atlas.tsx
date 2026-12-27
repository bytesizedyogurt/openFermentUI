// The first screen: the map, the places on it, and what each one's documents say. It paints from what ships with the
// application, so it waits for no service, no name and no project. A study kept from a place, the projects and a new study
// come from the service, and each says so where it stands when the service is out of reach.
import { ArrowLeft, Clock, FolderOpen, List, MapPin, Minus, Package, Play, Plus, X } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { cx } from '@/components/ui';
import { lastProject } from '@/lib/durable';
import { useSettled } from '@/lib/settled';
import { useStore } from '@/store';
import { AtlasMap } from './AtlasMap';
import type { AtlasMapHandle, Door, MapCam, Room } from './contract';
import './pages/atlas.css';
import './pages/chain.css';
import { CasePage, NoSite } from './pages/CasePage';
import { ChainLegend, ChainPanel } from './pages/Chain';
import { ComparePage } from './pages/ComparePage';
import { Find } from './pages/Find';
import { ChooseSecond, OwnPanel, Panel, SitePanel } from './pages/Inspector';
import type { AtlasProps } from './pages/props';
import { dateOf, stands } from './chain/asof';
import { setDay, useDay } from './pages/day';
import { REACH, ReachWords, reachDate } from './pages/reach';
import { Legend, useTrade } from './pages/Legend';
import { ShowMenu, useShows } from './pages/ShowMenu';
import { useChainView } from './pages/useChainView';
import { askOf, useWorld } from './pages/useWorld';
import { low, page as worldPage, pageOf, the } from './chain/world';
import { hasChain, type Book } from './chain';
import { LAND } from './land';
import { SiteList } from './pages/SiteList';
import { Lanes } from './site/Lanes';
import { across, back, BOARD, CARD, UNFOLDS, into, MAP, openedFrom, opensFrom, out, placeOf, to } from './site/ladder';
import { AT, KM } from './site/level';
import { modelOf } from './site/models';
import { OpenOwn, type OwnModel } from './site/OpenOwn';
import { ask } from './site/previews';
import { Rail } from './site/Rail';
import { SiteCard } from './site/SiteCard';
import { playsTour, Tour, useTour } from './site/Tour';
import { LEVEL, passage, usePair } from './site/passage';
import { Tune } from './site/Tune';
import { Layers } from './site/SiteStage';
import { at, go, leftAt } from './pages/words';
import { OpenExample } from './OpenExample';
import { EDITION, FAMILIES, SITES, apart, dateWord, familyWord, find, pointOf, siteOf, type ReferenceSite } from './sites';
import { StartStudy, type StudyPlace } from './StartStudy';

export type { AtlasProps, AtlasRoute, LinkedStudy, OwnPlace } from './pages/props';

/** The hint is said once in a browser. */
const HINT = 'of-map-hint';
const hinted = () => {
  try {
    return localStorage.getItem(HINT) === 'seen';
  } catch {
    return false;
  }
};
/** Where the map stood last on this page, so a case page or a comparison gives back the map it was opened from. */
let left: { cam: MapCam; on: string | null } | null = null;
/** The view a person chose a place from. Closing the place gives it back while the map still stands where the choice put it. */
let before: MapCam | null = null;
/** Where the choice put it, or that it is on its way there. It outlives the map, which leaves while a page is read. */
const framed: { current: MapCam | 'coming' | null } = { current: null };

const NONE: { id: string; name: string }[] = [];
const EDGE = 12;
/** One press of a zoom button. */
const STEP = 2;
const same = (a: MapCam, b: MapCam) => Math.abs(Math.log(a.k / b.k)) < 0.02 && Math.hypot(a.x - b.x, a.y - b.y) * b.k < 8;

function useMedia(query: string): boolean {
  const [on, setOn] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const say = () => setOn(m.matches);
    say();
    m.addEventListener('change', say);
    return () => m.removeEventListener('change', say);
  }, [query]);
  return on;
}

/** The plant nearest the middle of the map. */
function nearestTo(sites: ReferenceSite[], cam: MapCam): ReferenceSite {
  const y = Math.PI * (1 - 2 * cam.y);
  const here = { longitude: cam.x * 360 - 180, latitude: (Math.atan(Math.sinh(y)) * 180) / Math.PI };
  return sites.reduce((a, b) => (apart(b.position, here) < apart(a.position, here) ? b : a));
}

/** The study a country's page asks for: its question, and the way back to the figures beside it. No figure is copied. */
function studyOf(book: Book, ask: { country: string; make?: string }): StudyPlace {
  const land = book.countries().get(ask.country)!;
  const good = book.shelf.goods.find((g) => g.id === ask.make)!;
  return {
    name: land.name,
    at: { longitude: book.site.position.longitude, latitude: book.site.position.latitude },
    asks: { name: `${good.name} in ${the(land.name)}`, notes: `What would it take to make ${low(good.name)} in ${the(land.name)}? The public figures are at ${pageOf({ country: ask.country, make: ask.make })}` },
  };
}
/** A plant whose chain is written opens on the ground its feedstock comes from. */
const near300 = (id: string) => (hasChain(id) ? { km: KM[AT.supply] } : undefined);
/** Where a point stands on the glass, from the centre the map gives. */
function onGlass(p: { latitude: number; longitude: number }, cam: MapCam, box: DOMRect, room: Room): boolean {
  const s = Math.sin((p.latitude * Math.PI) / 180);
  const y = 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
  let dx = (p.longitude + 180) / 360 - cam.x;
  dx -= Math.round(dx);
  const [px, py] = [box.width / 2 + dx * cam.k, box.height / 2 + (y - cam.y) * cam.k];
  return px > room.left && px < box.width - room.right && py > room.top && py < box.height - room.bottom;
}

export function Atlas({ route, project = null, resume, studies = [], mine, onPlace }: AtlasProps) {
  const projects = useStore((s) => s.projects);
  const projectsProblem = useStore((s) => s.projectsProblem);
  const last = useMemo(() => {
    if (resume !== undefined) return resume;
    const id = lastProject();
    const held = projects?.find((p) => p.id === id);
    return held ? { id: held.id, name: held.name } : null;
  }, [resume, projects]);

  const [query, setQuery] = useState('');
  const [family, setFamily] = useState<ReferenceSite['family'] | null>(null);
  /** What the search found is on show, or that it found nothing. */
  const [finding, setFinding] = useState(false);
  const [starting, setStarting] = useState<string | StudyPlace | null>(null);
  const [example, setExample] = useState<string | null>(null);
  const [owning, setOwning] = useState<(OwnModel & { from: string }) | null>(null);
  const settled = useSettled(`${route.view} ${route.a ?? ''} ${route.b ?? ''} ${route.lanes ? 'lanes' : ''} ${route.figure ?? ''} ${JSON.stringify(route.deep ?? '')}`);
  const [offlineSeen, setOfflineSeen] = useState(false);
  /** What a place found does on the map as it stands: choosing it, or taking it as the second of two. */
  const picker = useRef<((id: string) => void) | null>(null);
  // Whether the last thing done was a press of a key. It is known here, above the pages, since a key pressed on one of them
  // can be what brings the map.
  const keyed = useRef(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => (keyed.current = ['Enter', ' ', 'Escape', '-'].includes(e.key));
    const p = () => (keyed.current = false);
    window.addEventListener('keydown', k, true);
    window.addEventListener('pointerdown', p, true);
    return () => {
      window.removeEventListener('keydown', k, true);
      window.removeEventListener('pointerdown', p, true);
    };
  }, []);

  const mapped = route.view === 'map' || route.view === 'site' || askOf(route) !== null || (route.view === 'compare' && !(siteOf(route.a) && siteOf(route.b) && route.a !== route.b));
  const onStart = useCallback((at: string | StudyPlace) => setStarting(at), []);
  const at_ = typeof starting === 'string' ? siteOf(starting) : null;
  const started: StudyPlace | null = at_ ? { site: { id: at_.id, edition: EDITION }, name: at_.name, at: { latitude: at_.position.latitude, longitude: at_.position.longitude } } : (starting as StudyPlace | null);
  const page = mapped ? null : route.view === 'case' ? siteOf(route.a) : null;
  const lost = (route.view === 'case' || route.view === 'site' || route.view === 'compare') && route.a !== undefined && !siteOf(route.a) ? route.a : route.view === 'compare' && route.b && !siteOf(route.b) ? route.b : null;
  // A project names the tab itself, on its map too.
  const inProject = !!project;
  useEffect(() => {
    if (inProject) return;
    const names = [siteOf(route.a)?.name, route.view === 'compare' ? siteOf(route.b)?.name : null].filter(Boolean);
    document.title = [names.join(' and '), 'openFerment'].filter(Boolean).join(' · ');
  }, [inProject, route.view, route.a, route.b]);

  // The next thing to do is lime, one at a time: on the map with nothing chosen, going on with one's own work.
  const goOn = route.view === 'map' && !project;
  return (
    <div className="at-root h-full flex flex-col" data-testid="atlas" data-view={route.view} onClickCapture={settled}>
      <header className="of-frame-bar at-bar">
        <a href={at.map} className="at-brand" aria-label="openFerment: the map" data-testid="atlas-home">
          <svg width={26} height={26} viewBox="0 0 26 26" aria-hidden>
            <path d="M9 3h8M10.5 3v6.2L5 19.4A2.6 2.6 0 0 0 7.3 23h11.4a2.6 2.6 0 0 0 2.3-3.6L15.5 9.2V3" fill="none" stroke="rgb(var(--lime))" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" />
            <path d="M8 17.5h10" stroke="rgb(var(--lime))" strokeWidth={1.9} strokeLinecap="round" />
          </svg>
          <span className="text-[17px] font-semibold tracking-[-0.01em]">openFerment</span>
        </a>
        <Find
          query={query}
          projects={projects ?? NONE}
          onQuery={(q) => {
            // A search looks through every plant.
            if (q) setFamily(null);
            setQuery(q);
          }}
          onOpen={setFinding}
          chosen={route.view === 'site' ? (route.a ?? null) : null}
          onPick={(id) => {
            setQuery('');
            setFamily(null);
            if (mapped && picker.current) picker.current(id);
            else go(at.site(id));
          }}
        />
        <div className="at-bar-end">
          {project && (
            <button type="button" className={cx('of-frame-btn at-act at-return-to', project.points.length > 0 && 'of-lime')} onClick={project.back} data-testid="back-to-project">
              {project.backLabel.startsWith('Back') && <ArrowLeft size={15} aria-hidden />} <span className="truncate">{project.backLabel}</span>
            </button>
          )}
          {!project && last && (
            <a className={cx('of-frame-btn at-act at-resume', goOn && 'of-lime')} href={at.project(last.id)} title={`Resume ${last.name}`} data-testid="resume">
              <span className="truncate">Resume {last.name}</span>
            </a>
          )}
          <a className="of-frame-btn at-act" href={at.projects} data-testid="my-projects">
            <FolderOpen size={15} aria-hidden /> Projects
          </a>
        </div>
      </header>
      {lost ? (
        <NoSite id={lost} />
      ) : mapped ? (
        <Stage {...{ route, project, studies, mine, onPlace, query, setQuery, family, setFamily, finding, onStart, picker, keyed }} busy={starting !== null || example !== null || owning !== null} onOwn={setOwning} offline={!!projectsProblem && !offlineSeen} onOfflineSeen={() => setOfflineSeen(true)} />
      ) : page ? (
        <CasePage site={page} studies={studies.filter((s) => s.site === page.id)} onStart={() => onStart(page.id)} onExample={() => setExample(page.name)} busy={starting !== null || example !== null} />
      ) : route.lanes ? (
        <Lanes a={siteOf(route.a)!} b={siteOf(route.b)!} job={route.lanes.job} />
      ) : (
        <ComparePage a={siteOf(route.a)!} b={siteOf(route.b)!} onChange={(kept) => go(at.compare(kept.id))} />
      )}
      {TUNES && <Tune />}
      {owning && <OpenOwn model={owning} from={owning.from} onClose={() => setOwning(null)} />}
      {example && <OpenExample from={example} onClose={() => setExample(null)} />}
      {started && (
        <Asked>
          <StartStudy place={started} onClose={() => setStarting(null)} />
        </Asked>
      )}
    </div>
  );
}

/** `/?tune` opens the tuning sheet for motion over whatever is looked at. */
const TUNES = new URLSearchParams(window.location.search).has('tune');

/** Whatever is opened over the page gives the keyboard back to where it was called from. */
function Asked({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const from = document.activeElement as HTMLElement | null;
    return () => {
      requestAnimationFrame(() => from?.isConnected && from.focus({ preventScroll: true }));
    };
  }, []);
  return <>{children}</>;
}

interface StageProps extends Required<Pick<AtlasProps, 'route' | 'studies'>>, Pick<AtlasProps, 'mine' | 'onPlace'> {
  project: NonNullable<AtlasProps['project']> | null;
  query: string;
  setQuery: (q: string) => void;
  family: ReferenceSite['family'] | null;
  setFamily: (f: ReferenceSite['family'] | null) => void;
  finding: boolean;
  onStart: (at: string | StudyPlace) => void;
  onOwn: (model: OwnModel & { from: string }) => void;
  picker: React.MutableRefObject<((id: string) => void) | null>;
  keyed: React.MutableRefObject<boolean>;
  busy: boolean;
  offline: boolean;
  onOfflineSeen: () => void;
}

function Stage({ route, project, studies, mine, onPlace, query, setQuery, family, setFamily, finding, onStart, onOwn, picker, keyed, busy, offline, onOfflineSeen }: StageProps) {
  const map = useRef<AtlasMapHandle>(null);
  const stage = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const beside = useRef<HTMLElement>(null);
  const list = useRef<HTMLElement>(null);
  const listButton = useRef<HTMLButtonElement>(null);
  const narrow = useMedia('(max-width: 760px)');
  const tight = useMedia('(max-width: 1100px)');
  const touch = useMedia('(pointer: coarse)');

  // In a project the address stays the project's, so the way back stays in the bar; a place chosen there is this page's.
  // The project's place is in hand from the start, or as soon as it has been read.
  const [first] = useState(() => (project ? (project.enter?.id ?? project.points[project.points.length - 1]?.id ?? null) : null));
  const [picked, setPicked] = useState<string | null>(first);
  const home = project ? (project.enter?.id ?? project.points[project.points.length - 1]?.id ?? null) : null;
  useEffect(() => setPicked(home), [project?.id, home]);
  const comparing = route.view === 'compare' ? siteOf(route.a) : null;
  // A closer view of a site stands over the map, which keeps its camera and its choice beneath.
  const deep = !project && route.view === 'site' && route.deep && route.deep.at !== 'ground' && route.deep.at !== 'tour' && route.deep.at !== 'view' ? route.deep : null;
  const under = deep && siteOf(route.a);
  const chosen = comparing ? comparing.id : project ? (siteOf(picked) || project.points.some((p) => p.id === picked) ? picked : null) : route.view === 'site' && route.deep?.at !== 'tour' && !(under && openedFrom() === 'map') ? (route.a ?? null) : null;
  const site = siteOf(chosen);
  const own = project?.points.find((p) => p.id === chosen) ?? null;
  // The view of a chain a closer view was opened from stands beneath it, with its panel, until the hand comes back out.
  const asked = !project && route.view === 'site' && route.deep?.at === 'view' ? route.deep : null;
  const beneath = useRef(asked);
  if (!under) beneath.current = asked;
  const viewing = site ? beneath.current : null;
  useEffect(() => {
    if (!project) leftAt(site?.id ?? null);
  }, [project, site]);

  const [open, setOpen] = useState<string | null>(null);
  const [listed, setListed] = useState(false);
  /** On a phone the panel folds to its head while the map shows where things come from and go. */
  const [folds, setFolds] = useState<string | null>(null);
  const folded = narrow && folds !== null && folds === (chosen ?? (route.view === 'good' || route.view === 'country' ? `${route.a}/${route.b}` : null));
  const [looking, setLooking] = useState<string | null>(null);
  const [hint, setHint] = useState(() => !hinted());
  const [cam, setCam] = useState<MapCam | null>(left?.cam ?? null);
  /** The foot of the glass the rail has, between what stands at its two sides. */
  const [clear, setClear] = useState({ left: 330, right: EDGE, of: 0 });
  const frames = useRef(new Set<() => void>());
  const onFrame = useCallback(() => frames.current.forEach((f) => f()), []);
  const hears = useCallback((f: () => void) => {
    frames.current.add(f);
    return () => void frames.current.delete(f);
  }, []);
  const [room, setRoom] = useState<Room>({ top: 64, right: EDGE, bottom: 64, left: EDGE });

  // A good or a country has the map and its panel to itself.
  const world = useWorld(map, route, folded);
  const asking = project ? null : world.ask;

  const shown = useMemo(() => find(query).map((f) => f.site).filter((s) => !family || s.family === family), [query, family]);
  const kept = useMemo(() => new Set(shown.map((s) => s.id)), [shown]);
  const filtered = !!family || query.trim() !== '';
  // A good or a country keeps the plants it has to do with, and no study. A person's studies step aside while a plant's
  // supply or its markets are read, so the places its documents name keep their words.
  const told = asking && world.book ? new Set(world.book.chain.views[0].parts.flatMap((p) => (p.as === 'leads' ? p.leads : [])).flatMap((l) => /^#\/site\/([^/]+)/.exec(l.to)?.[1] ?? [])) : null;
  const points = useMemo(() => (told ? SITES.filter((s) => told.has(s.id)).map((s) => pointOf(s, false)) : [...SITES.map((s) => pointOf(s, !comparing && !kept.has(s.id) && s.id !== chosen)), ...(comparing || viewing ? [] : (project?.points ?? mine ?? []))]), [kept, chosen, project, mine, comparing, !viewing, asking, world.book]);

  const shows = useShows();
  const trade = useTrade();
  // The plant whose chain the map draws: the one chosen, the one the tour is at, or the one whose card has opened.
  const [carded, setCarded] = useState<string | null>(null);
  const touring = useTour((s) => s.site);
  const inHand = project || comparing ? null : siteOf(chosen ?? touring ?? carded);
  const chain = useChainView({ map, site: inHand, viewing, covered: !!under, folded, hears });
  const layers = useMemo(() => (asking ? world.layers : chain.layers?.filter((l) => (l.as === 'areas' ? shows.grows : l.as === 'bands' || l.as === 'rounds' ? shows.goes : true))), [asking, world.layers, chain.layers, shows]);
  const coloured = !!layers?.some((l) => l.as === 'areas');
  const day = useDay((s) => s.day);
  const reach = useMemo(
    () =>
      project || asking
        ? []
        : REACH.filter((r) => (r.way === 'in' ? shows.grows : shows.goes) && kept.has(r.point) && stands(dateOf(reachDate(r.id)), day) === 'out')
            // A view of a chain shows the plant's own lines on its own side, and no other plant's.
            .filter((r) => !chain.active || (r.point === inHand?.id && (r.way === 'in' ? chain.active === 'supply' : chain.active === 'markets'))),
    [project, asking, shows, kept, chain.active, inHand, day],
  );

  const seen = useCallback(() => {
    setHint(false);
    try {
      localStorage.setItem(HINT, 'seen');
    } catch {
      /* the hint is then said again next time */
    }
  }, []);

  // What floats over the map is measured, so the free part of it is known wherever a panel stands.
  useLayoutEffect(() => {
    const measure = () => {
      const s = stage.current?.getBoundingClientRect();
      if (!s) return;
      const of = (r: React.RefObject<HTMLElement>) => r.current?.getBoundingClientRect() ?? null;
      const [t, f, b, l] = [of(top), of(foot), of(beside), of(list)];
      // A second plant is chosen in a strip along the foot, which leaves the map the window's whole width.
      const strip = !narrow && !!comparing && !!b;
      if (strip) stage.current!.style.setProperty('--strip', `${Math.round(b!.height)}px`);
      const next: Room = {
        top: Math.round(Math.max(t?.bottom ?? s.top, narrow && (b ?? l) && f ? f.bottom : s.top) - s.top + EDGE),
        bottom: Math.round(s.bottom - (narrow && (b ?? l) ? Math.min(b?.top ?? s.bottom, l?.top ?? s.bottom) : strip ? b!.top - (f?.height ?? 0) - 12 : (f?.top ?? s.bottom)) + EDGE),
        right: Math.round(!narrow && b && !strip ? s.right - b.left + EDGE : EDGE),
        left: Math.round(!narrow && l ? l.right - s.left + EDGE : EDGE),
      };
      setClear((c) => ((n) => (c.left === n.left && c.right === n.right && c.of === n.of ? c : n))({ left: Math.round((f?.right ?? s.left) - s.left), right: next.right, of: Math.round(s.width) }));
      setRoom((r) => ((Object.keys(next) as (keyof Room)[]).every((k) => Math.abs(r[k] - next[k]) < 2) ? r : next));
    };
    measure();
    const eyes = new ResizeObserver(measure);
    for (const r of [stage, top, foot, beside, list]) if (r.current) eyes.observe(r.current);
    return () => eyes.disconnect();
  }, [chosen, listed, narrow, comparing, folded, !!asking, world.book]);

  // Choosing a place frames it. What a person chose it from is given back as it closes, while the map still stands where
  // the choice put it; a map somebody has moved since stays where they left it.
  const was = useRef<string | null>(left?.on ?? null);
  const stay = useRef(false);
  const choosing = !!comparing;
  // A project's map opens on its own place, at once, or as the person left it while that place is in sight.
  useLayoutEffect(() => {
    if (!first || (was.current === first && map.current?.holds(first))) return;
    was.current = first;
    map.current?.frame(first, { glide: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const key = choosing ? 'all' : chosen;
    if (key === was.current) return;
    const from = was.current;
    was.current = key;
    setOpen(null);
    if (choosing) {
      map.current?.showAll();
      framed.current = null;
    } else if (chosen) {
      if (from === null) before = map.current?.camera() ?? null;
      framed.current = 'coming';
      if (!viewing) map.current?.frame(chosen, near300(chosen));
    } else {
      const stands = framed.current === 'coming' || (framed.current && map.current && same(map.current.camera(), framed.current));
      // A tour that begins as the plant is put away has a flight of its own.
      if (before && stands && !stay.current && !asksTour && !useTour.getState().site) map.current?.go(before);
      before = null;
      framed.current = null;
    }
    stay.current = false;
  }, [chosen, choosing]);

  // It is folded for that one look. The plant chosen again has its panel whole.
  useEffect(() => {
    if (!chosen) setFolds(null);
  }, [chosen, world.key]);

  // The address of the tour starts it on the map, and gives way to the address of each stop.
  const toured = useTour((s) => s.site);
  const asksTour = !project && route.view === 'site' && route.deep?.at === 'tour' && siteOf(route.a) ? route.a! : null;
  useEffect(() => {
    if (!asksTour) return;
    playsTour(asksTour);
    across(at.map);
  }, [asksTour]);
  useEffect(() => () => void useTour.setState({ site: null }), []);
  // An address that opens a closer view lays the site's own ground under it, for the way back.
  useLayoutEffect(() => {
    if (under && !left) map.current?.frame(under.id, { glide: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // What the closer view covers is out of reach until it goes.
  useEffect(() => {
    if (!under) return;
    const rest = [...stage.current!.children].filter((e) => !e.matches('.st-root, [data-carry], [data-rail], [data-tour]'));
    const focused = document.activeElement instanceof HTMLElement && document.activeElement.closest('[data-testid=map-point]')?.getAttribute('data-id');
    rest.forEach((e) => e.setAttribute('inert', ''));
    return () => {
      rest.forEach((e) => e.removeAttribute('inert'));
      // The keyboard goes back to where it came from: the button of the plant's panel, or its mark.
      if ((focused || keyed.current) && !document.activeElement?.closest('[data-rail], [data-tour]'))
        requestAnimationFrame(() => (stage.current?.querySelector<HTMLElement>('[data-testid=open-process]') ?? stage.current?.querySelector<HTMLElement>(`[data-testid=map-point][data-id="${under.id}"]`))?.focus({ preventScroll: true }));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [under?.id]);
  // The models are asked for one after another once the map has been still a moment, the one beside the nearest site first.
  useEffect(() => {
    if (project || offline) return;
    const t = setTimeout(async () => {
      const near = nearestTo(SITES, map.current?.camera() ?? { x: 0.5, y: 0.45, k: 1 });
      const plants = [near, ...SITES].flatMap((s) => modelOf(s.id)?.plant ?? []);
      for (const p of new Set(plants)) await ask(p);
    }, 2000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!project, offline]);
  const mark = useCallback((id: string) => stage.current?.querySelector<HTMLElement>(`[data-testid=map-point][data-id="${id}"]`) ?? null, []);
  const host = useCallback(() => stage.current, []);
  const enters = useCallback(
    (id: string, how: 'map' | 'site') => {
      opensFrom(how);
      into(to.board(id));
    },
    [],
  );
  const grounded = route.deep?.at === 'ground';
  const door = useMemo<Door | null>(() => (project || comparing || grounded ? null : { card: CARD, board: BOARD, label: (id) => `the process at ${siteOf(id)!.name}`, unfolds: UNFOLDS, words: (id, size) => <SiteCard site={siteOf(id)!} size={size} />, onOpen: (id) => enters(id, id === chosen ? 'site' : 'map'),
    travel: LEVEL,
    going: () => {
      const pair = usePair.getState().pair;
      return passage.held === 1 && pair && !pair.from.depth ? pair.to.site : null;
    },
    onPush: (id, by, turn, coasts) => {
      const how = id === chosen ? 'site' : 'map';
      if (by < 0) passage.back(-by, turn);
      else if (by > 0) passage.push(MAP, placeOf(id, { at: 'board' }), () => enters(id, how), by, turn, { coasts });
    },
    onLift: () => passage.lift(),
    hears: (tell) => passage.hears((way, p) => way === 1 && tell(p)),
  }), [project, comparing, grounded, chosen, enters]);

  // A place reached by the keyboard puts the keyboard on what it says.
  useEffect(() => {
    if (chosen && keyed.current) beside.current?.querySelector<HTMLElement>('[data-heading]')?.focus({ preventScroll: true });
  }, [chosen, choosing]);

  const pick = (id: string) => {
    if (comparing) {
      // A study on the map is a place of its own, and two plants are what is compared here.
      if (id !== comparing.id && siteOf(id)) go(at.compare(comparing.id, id));
      return;
    }
    seen();
    const study = mine?.find((m) => m.id === id);
    if (study) return go(study.href);
    if (tight) setListed(false);
    if (id === chosen) map.current?.frame(id, near300(id));
    else if (project) setPicked(id);
    else go(siteOf(id) ? at.site(id) : at.map);
  };
  useEffect(() => {
    picker.current = pick;
    return () => {
      picker.current = null;
    };
  });
  const letGo = () => {
    if (beside.current?.contains(document.activeElement)) map.current?.focus();
    setOpen(null);
    if (comparing) go(at.site(comparing.id));
    else if (project) setPicked(null);
    else go(at.map);
  };
  const closeList = () => {
    setListed(false);
    listButton.current?.focus({ preventScroll: true });
  };
  const everything = () => {
    setQuery('');
    setFamily(null);
  };

  useEffect(() => {
    if (busy || under) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (open) setOpen(null);
      else if (listed) closeList();
      // One step at a time: the figure, then the view, then the plant.
      else if (asking && route.figure) back(pageOf(asking));
      else if (asking) back(at.map);
      else if (site && viewing?.figure) back(to.view(site.id, viewing.view, { tab: viewing.tab }));
      else if (site && viewing) out(at.site(site.id));
      else if (chosen) letGo();
      else if (filtered) everything();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  const wholeWorld = () => {
    before = null;
    framed.current = null;
    go(at.map);
    map.current?.showAll();
  };
  // The place the rail speaks of: the one in hand, then the nearest from the height of a region, then the last looked at.
  const looked = useRef<ReferenceSite | null>(null);
  const low = !!cam && (map.current?.across() ?? Infinity) < CARD.closes;
  const near = siteOf(route.a) ?? (cam && (low || !looked.current) ? nearestTo(SITES, cam) : (looked.current ?? SITES[0]));
  looked.current = near;
  // In the middle of the glass where there is room, and in what is left of it beside a panel.
  const rail = under ? Math.max(204, clear.of / 2 - 235) : 0;
  const target = points.find((p) => p.id === chosen);
  const box = stage.current?.getBoundingClientRect();
  const gone = !!(target && cam && box && !comparing && !onGlass(target, cam, box, room));
  // What the filter leaves, or the nearest plant, when none of it is in the free part of the map.
  const unseen = !!(cam && box && !comparing && !project && !asking && !chosen && shown.length && !points.some((p) => !p.dim && onGlass(p, cam, box, room)));
  const away = unseen && !filtered ? nearestTo(shown, cam!) : null;
  const nothing = (
    <div role="status" data-testid="nothing-left">
      <p>
        No plant here matches{query.trim() && <b className="font-semibold break-words"> {query.trim()}</b>}
        {family && ` in ${familyWord(family).toLowerCase()}`}.
      </p>
      <button type="button" className="btn at-act mt-2.5" onClick={everything}>
        Show all {SITES.length} plants
      </button>
    </div>
  );

  return (
    <div ref={stage} className="at-stage relative flex-1 min-h-0 overflow-hidden" data-sheet={narrow && (chosen || listed || asking) ? '' : undefined} data-choosing={comparing && !narrow ? '' : undefined} data-deep={under ? '' : undefined}>
      <AtlasMap
        points={points}
        regions={project?.regions}
        reach={reach}
        grows={!project && !comparing && !asking && !day && shows.grows && !coloured && chain.active !== 'markets' && chain.active !== 'water' ? LAND : null}
        trade={!project && !comparing && !asking && !day && shows.goes && !chain.active ? trade.lane : null}
        layers={layers}
        read={viewing?.figure ?? route.figure ?? null}
        onShape={project || comparing ? undefined : asking ? (figure) => into(pageOf(asking, figure)) : (figure) => inHand && chain.active && into(to.view(inHand.id, chain.active, { tab: viewing?.view === chain.active ? viewing.tab : undefined, figure }))}
        onCard={setCarded}
        legend={(grows, trades, on) => (
          <>
            <ChainLegend keys={asking ? world.keys : chain.keys} layers={on} />
            <Legend grows={grows} trade={trades ? trade.file : null} />
          </>
        )}
        reachWords={(id) => <ReachWords id={id} />}
        selected={chosen}
        other={looking ?? toured}
        room={room}
        opens={left?.cam ?? null}
        handle={map}
        next={project?.enter ? { id: project.enter.id, label: project.enter.label } : null}
        onEnter={() => project?.enter?.go()}
        door={door}
        onMoved={seen}
        onSelect={(id) => {
          if (id) return pick(id);
          if (comparing || !chosen) return;
          stay.current = true;
          letGo();
        }}
        onFrame={onFrame}
        onRest={(c) => {
          setCam(c);
          left = { cam: c, on: was.current };
          chain.rests();
          if (framed.current === 'coming') framed.current = c;
        }}
      />

      <div ref={top} className="at-top" role="group" aria-label="Which plants to show">
        <button ref={listButton} type="button" className="of-float of-tool at-listed" aria-expanded={listed} onClick={() => setListed(!listed)} data-testid="open-list">
          <List size={16} aria-hidden /> List
        </button>
        {!project && !comparing && (
          <a className="of-float of-tool at-listed" href={worldPage.goods} aria-current={route.view === 'good' && !route.a ? 'page' : undefined} title="Any good: who grows or makes it, and who trades it" data-testid="open-goods">
            <Package size={16} aria-hidden /> Goods
          </a>
        )}
        {!asking && <div className="of-float at-filters">
          {FAMILIES.map((f) => (
            <button key={f.id} type="button" className="of-tool" aria-pressed={family === f.id} title={f.says} onClick={() => setFamily(family === f.id ? null : f.id)} data-testid="family-filter" data-family={f.id}>
              {f.label}
            </button>
          ))}
          {filtered && (
            <span className="flex items-center gap-1 pl-1.5 text-[13.5px]" data-testid="filter-count">
              <span role="status">
                {shown.length} of {SITES.length}
              </span>
              <button type="button" className="of-tool" onClick={everything} data-testid="filter-off">
                Clear filter
              </button>
            </span>
          )}
        </div>}
        {!project && !asking && <ShowMenu />}
      </div>

      {filtered && shown.length === 0 && !listed && !finding && <div className="at-nothing of-float">{nothing}</div>}

      {listed && <SiteList box={list} sites={shown} all={SITES.length} chosen={chosen} onPick={pick} onClose={closeList} onAll={filtered ? everything : undefined} empty={nothing} />}

      <div ref={foot} className="at-foot">
        <div className="of-float flex" role="group" aria-label="Move the map">
          <button type="button" className="of-tool" onClick={() => map.current?.zoom(1 / STEP)} aria-label="Zoom out" data-testid="zoom-out">
            <Minus size={17} aria-hidden />
          </button>
          <button type="button" className="of-tool" onClick={() => map.current?.zoom(STEP)} aria-label="Zoom in" data-testid="zoom-in">
            <Plus size={17} aria-hidden />
          </button>
          <button type="button" className="of-tool" onClick={() => map.current?.showAll()} data-testid="show-all">
            Show all
          </button>
        </div>
        {day && !project && (
          <button type="button" className="of-float of-tool at-day" onClick={() => setDay(null)} aria-label={`As of ${dateWord(day)}. Back to today`} data-testid="map-day">
            <Clock size={15} aria-hidden /> As of {dateWord(day)} <X size={14} aria-hidden />
          </button>
        )}
        {onPlace && !comparing && (
          <button type="button" className="of-float of-tool" onClick={onPlace} title="Choose a point on the map for a study of your own" data-testid="place-a-study">
            <MapPin size={16} aria-hidden /> Place a study
          </button>
        )}
        {!project && !comparing && !asking && !chosen && !toured && low && cam && box && onGlass(near.position, cam, box, room) && (
          <button type="button" className="of-float of-tool" onClick={() => playsTour(near.id)} title={`From the world to the inside of a unit, at ${near.name}`} data-testid="play-tour">
            <Play size={15} aria-hidden /> Take the tour
          </button>
        )}
        {unseen && (
          <button type="button" className="of-float of-tool at-return" onClick={() => (filtered && shown.length > 1 ? map.current?.showAll() : map.current?.frame((away ?? shown[0]).id))} data-testid="show-nearest">
            <MapPin size={15} className="shrink-0" aria-hidden /> <span className="truncate">{filtered && shown.length > 1 ? `Show the ${shown.length} plants` : `Go to ${(away ?? shown[0]).name}`}</span>
          </button>
        )}
        {gone && (
          <button type="button" className="of-float of-tool at-return" onClick={() => map.current?.frame(chosen!)} data-testid="back-to-selected">
            <ArrowLeft size={15} className="shrink-0" aria-hidden /> <span className="truncate">Back to {target!.name}</span>
          </button>
        )}
      </div>

      {offline ? (
        <div className="at-hint at-offline of-float" role="status" data-testid="offline-note">
          <span>The openFerment service is out of reach. The map, the plants and what is quoted from their sources work without it. Your projects need it.</span>
          <button type="button" className="of-tool" onClick={onOfflineSeen} aria-label="Close this note">
            <X size={16} aria-hidden />
          </button>
        </div>
      ) : (
        hint &&
        !project &&
        !asking &&
        !chosen &&
        !toured &&
        !listed && (
          <p className="at-hint of-float" data-testid="map-hint">
            Select a plant to see where its feedstock comes from and where its products go. {touch ? 'Pinch to zoom.' : 'Scroll or pinch to zoom.'}
          </p>
        )
      )}

      {project?.note && !chosen && !offline && (
        <div className="at-note of-float" data-testid="project-note">
          {project.note}
        </div>
      )}

      {comparing ? (
        <ChooseSecond box={beside} first={comparing} second={looking} onPick={pick} onLook={setLooking} onClose={letGo} />
      ) : site && viewing && chain.book ? (
        <ChainPanel
          key={site.id}
          box={beside}
          name={site.name}
          back={{ label: site.name, go: () => out(at.site(site.id)) }}
          book={chain.book}
          view={viewing.view}
          tab={viewing.tab}
          figure={viewing.figure}
          folded={folded}
          narrow={narrow}
          onFold={(f) => setFolds(f ? site.id : null)}
          onView={(view) => (viewing.figure ? into : across)(to.view(site.id, view))}
          onTab={(tab) => across(to.view(site.id, viewing.view, { tab }))}
          onOpen={(figure) => into(to.view(site.id, viewing.view, { tab: viewing.tab, figure }))}
          onBack={() => back(to.view(site.id, viewing.view, { tab: viewing.tab }))}
          onClose={letGo}
        />
      ) : site ? (
        <SitePanel key={site.id} narrow={narrow} box={beside} site={site} book={chain.book} onView={(view) => into(to.view(site.id, view))} folded={folded} onUnfold={() => setFolds(null)} studies={studies.filter((s) => s.site === site.id)} open={open} onOpen={setOpen} onClose={letGo} onStart={() => onStart(site.id)} onProcess={() => enters(site.id, 'site')} onTour={() => {
          playsTour(site.id);
          go(at.map);
        }} />
      ) : asking && world.book ? (
        <ChainPanel
          key={world.key}
          box={beside}
          name={world.book.site.name}
          back={{ label: 'Back', go: () => back(at.map) }}
          book={world.book}
          view="industry"
          figure={route.figure}
          folded={folded}
          narrow={narrow && !('goods' in asking)}
          onFold={(f) => setFolds(f ? `${route.a}/${route.b}` : null)}
          onView={() => back(pageOf(asking))}
          onTab={() => undefined}
          onOpen={(figure) => into(pageOf(asking, figure))}
          onBack={() => back(pageOf(asking))}
          onClose={letGo}
          foot={
            'country' in asking && asking.make ? (
              <button type="button" className="btn of-lime at-act w-full" onClick={() => onStart(studyOf(world.book as Book, asking))} data-testid="start-here">
                Start a study with this question
              </button>
            ) : undefined
          }
        />
      ) : asking && world.book === false ? (
        <Panel box={beside} label="Not found" over="openFerment" title="Nothing here goes by that name" onClose={letGo} closes="Close" testid="world-lost">
          <p className="px-2.5 pb-2 text-[13.5px] leading-[20px]">
            The list of <a href={worldPage.goods}>goods</a> has a page for each, and the search finds every country.
          </p>
        </Panel>
      ) : own && project ? (
        <OwnPanel box={beside} point={own} project={project} onClose={letGo} />
      ) : null}
      {!project && !comparing && !narrow && !(route.view === 'site' && !site && !under) && (
        <Rail map={map} site={near} hears={hears} onBoard={(id) => enters(id, id === chosen ? 'site' : 'map')} onWorld={wholeWorld} onView={site && chain.book ? (view) => (viewing ? across : into)(to.view(site.id, view)) : undefined} style={under ? { left: rail, right: rail } : { left: Math.max(clear.left + 16, clear.of / 2 - 235), right: Math.max(clear.right + 4, clear.of / 2 - 235) }} />
      )}
      {!project && !comparing && <Tour map={map} />}
      {!project && !comparing && (
        <Layers
          now={under && deep ? { site: under, deep } : null}
          host={host}
          mark={mark}
          busy={busy}
          onWorld={wholeWorld}
          onOwn={(m) => under && onOwn({ ...m, from: under.name })}
        />
      )}
    </div>
  );
}
