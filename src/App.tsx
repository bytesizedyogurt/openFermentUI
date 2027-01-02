// The bar over every screen, the screen an address names, Find, the key list and the keys that work everywhere. The bare
// address is the map (ADR-021), which lies over the rest under the same bar.
import { FlowsheetPage } from '@/screens/FlowsheetPage';
import Flowsheets from '@/screens/Flowsheets';
import Catalogues from '@/screens/Catalogues';
import { Component, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useStore } from '@/store';
import { UNANSWERED } from '@/lib/project';
import { atlasOf, href, navigate, StandingRoute, useRoute, type Route } from '@/router';
import { AtlasScreen } from '@/screens/AtlasScreen';
import { AskName } from '@/components/AskName';
import { PageFrame, cx, Toasts, Sheet } from '@/components/ui';
import { CommandPalette } from '@/components/CommandPalette';
import { NoProject, ProjectRead, ServiceNotice, useAway, useNeverReached, type ProjectPart } from '@/components/ServiceNotice';
import { Bar, goMap, goSheet } from '@/components/Shell';
import { SheetScreen } from '@/screens/SheetScreen';
import { SHORTCUTS } from '@/data/shortcuts';
import { DIRECTORY, PROJECTS, placeNamed, plannedAt, redirectFor } from '@/data/nav';

import Directory from '@/screens/Directory';
import Projects from '@/screens/Projects';
import Postdoc from '@/screens/Postdoc';
import PostdocAnswers from '@/screens/PostdocAnswers';
import BioRepo from '@/screens/BioRepo';
import PaperReader from '@/screens/PaperReader';
import IntakeIngest from '@/screens/IntakeIngest';
import Intake from '@/screens/Intake';
import Engines from '@/screens/Engines';
import Guild from '@/screens/Guild';
import GuildMatrix from '@/screens/GuildMatrix';
import GuildPeople from '@/screens/GuildPeople';
import GuildSkills from '@/screens/GuildSkills';
import GuildChecks from '@/screens/GuildChecks';
import BenchCheck from '@/screens/BenchCheck';
import Witness from '@/screens/Witness';
import BioRepoArtifacts from '@/screens/BioRepoArtifacts';
import BioRepoSearch from '@/screens/BioRepoSearch';
import StrainPage from '@/screens/StrainPage';
import Runbooks from '@/screens/Runbooks';
import RunbookDetail from '@/screens/RunbookDetail';
import Protocols from '@/screens/Protocols';
import ProtocolDetail from '@/screens/ProtocolDetail';
import ProtocolEditor from '@/screens/ProtocolEditor';
import Deposition, { DepositionBench } from '@/screens/Deposition';
import DepositionDetail from '@/screens/DepositionDetail';
import Proforma from '@/screens/Proforma';
import ProformaScenario from '@/screens/ProformaScenario';
import ProformaReference from '@/screens/ProformaReference';
import ProformaRun from '@/screens/ProformaRun';
import ProformaComparison from '@/screens/ProformaComparison';
import ProformaStudies from '@/screens/ProformaStudies';
import Primer from '@/screens/Primer';
import PrimerLesson from '@/screens/PrimerLesson';
import PrimerPath from '@/screens/PrimerPath';
import PrimerPractice from '@/screens/PrimerPractice';
import Settings from '@/screens/Settings';
import GeneOS from '@/screens/GeneOS';
import PureOS from '@/screens/PureOS';
import PureOSTrain from '@/screens/PureOSTrain';
import PureOSBuilder from '@/screens/PureOSBuilder';
import FermOS from '@/screens/FermOS';
import Depositions from '@/screens/Depositions';
import RunbookLedger from '@/screens/RunbookLedger';

// ── Route dispatch ─────────────────────────────────────────────────────

/**
 * A screen that throws while rendering says so, and the bar, Find and every other screen keep working.
 * Without it one bad render blanks the whole app. Keyed by the screen at the call site, so moving to another screen
 * clears it, and moving within one remounts nothing.
 */

class ScreenBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error) {
    console.error('screen failed to render', error);
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="card p-4 !border-signal-error/40 max-w-[720px]" role="alert" data-testid="screen-error">
        <div className="font-medium text-ink">This screen could not be displayed.</div>
        <p className="text-body text-ink-soft mt-1">
          Other screens still work. Reload the page to try again. The browser&rsquo;s console has the details.
        </p>
        <button className="btn btn-sm mt-2" onClick={() => this.setState({ error: null })}>
          Try again
        </button>
      </div>
    );
  }
}

/** Opens the project an address names. `elsewhere` while another is open; `unheld` once the service is known to have no such project. */
function useAddressedProject(route: Route) {
  const projectId = useStore((s) => s.projectId);
  const openProject = useStore((s) => s.openProject);
  const loadProjects = useStore((s) => s.loadProjects);
  const projects = useStore((s) => s.projects);
  const projectsProblem = useStore((s) => s.projectsProblem);
  // The project an address names that the page's list left out, once the list has been read again for it.
  const [readFor, setReadFor] = useState<string | null>(null);
  const elsewhere = route.project !== null && route.project !== projectId;
  const listed = elsewhere && !!projects?.some((p) => p.id === route.project);
  const unheld = elsewhere && projects !== null && !listed && readFor === route.project;

  // A project's address opens the project: the page reloads in it once the service's list has it. A project the
  // page's list leaves out may have been made since in another tab, so the list is read again, once; a project the
  // service does not hold (gone, or mistyped) opens nothing, and the page stays in its own. A list the service still
  // does not answer leaves the address to say, as a load of the address does: the page opens it.
  useEffect(() => {
    if (!elsewhere || !route.project) return;
    if (listed) {
      openProject(route.project);
      return;
    }
    if (projects === null && !projectsProblem) return;
    if (readFor !== route.project) {
      const asked = route.project;
      void loadProjects().finally(() => setReadFor(asked));
      return;
    }
    if (projects === null) openProject(route.project, { remember: false });
  }, [elsewhere, listed, projects, projectsProblem, route.project, readFor, openProject, loadProjects]);
  return { projectId, projectsProblem, elsewhere, unheld };
}

/** The parts of the project a screen lists, by its address. */
function partsOf([a, b]: string[]): ProjectPart[] {
  if (a === 'intake' && b !== 'projects') return ['records'];
  if (a === 'biorepo' && b !== 'search' && b !== 'artifacts') return ['records'];
  if (a === 'guild') return b ? ['records', 'catalogues'] : ['records'];
  if (a === 'primer') return ['catalogues', 'records'];
  if (a === 'geneos') return ['catalogues', 'records'];
  if (a === 'fermos') return b === 'broth' ? ['records'] : ['rows'];
  if (a === 'runbooks') return b === 'protocols' ? ['protocols', 'rows'] : ['rows'];
  if (a === 'proforma') return ['rows'];
  if (a === 'postdoc' && b === 'answers') return ['rows'];
  return [];
}

const widthOf = (tool: string) => (tool === 'primer' ? 'reading' : tool === 'settings' || tool === 'engines' ? 'page' : 'wide');

/** How soon after a screen opens a call that got no answer is one the screen opened with. */
const OPENING_MS = 10_000;
/** The longest the page takes to learn whether the service is there. */
const LOOK_MS = 6_000;

/**
 * Whether the open screen's own first calls went unanswered, and a count that rises as the service returns, so the
 * screen is drawn from the start and reads what it missed.
 */
function useMissed(path: string): { missed: boolean; opens: number } {
  const away = useAway();
  const [missed, setMissed] = useState<string | null>(null);
  const [opens, setOpens] = useState(0);
  useEffect(() => {
    const at = performance.now();
    const unanswered = () => performance.now() - at < OPENING_MS && setMissed(path);
    window.addEventListener(UNANSWERED, unanswered);
    return () => window.removeEventListener(UNANSWERED, unanswered);
  }, [path]);
  const gone = useRef(false);
  useEffect(() => {
    if (missed === null) return;
    if (away) {
      gone.current = true;
      return;
    }
    if (gone.current) {
      gone.current = false;
      if (missed === path) setOpens((n) => n + 1);
      setMissed(null);
      return;
    }
    // One answer was lost and the service turned out to be there: the screen stands.
    const t = setTimeout(() => setMissed(null), LOOK_MS);
    return () => clearTimeout(t);
  }, [away, missed, path]);
  return { missed: away && missed === path, opens };
}

function Screen({ opening }: { opening: ReturnType<typeof useAddressedProject> }) {
  const route = useRoute();
  const [a, b, c, d, e] = route.segments;
  const { projectId, projectsProblem, elsewhere, unheld } = opening;
  const projects = useStore((s) => s.projects);

  // An old path lands on the new screen rather than the not-found page. Replace rather than push, so Back does not
  // bounce the reader between the dead path and the live one.
  const redirect = redirectFor(route.path);
  useEffect(() => {
    if (!redirect) return;
    const query = route.hash.split('?')[1];
    navigate(query ? `${redirect}?${query}` : redirect, { replace: true });
  }, [redirect, route.hash]);
  if (redirect) return null;

  const nameOf = (id: string | null) => projects?.find((p) => p.id === id)?.name;
  if (unheld) {
    return (
      <div className="text-ink-soft text-body" data-testid="project-unheld">
        {projectsProblem ? 'This project could not be opened because the project list did not load.' : 'The project this address names is not in openFerment.'}{' '}
        <a className="text-accent underline underline-offset-2" href={href(PROJECTS)}>
          Projects
        </a>
        {projectId && (
          <>
            {' · '}
            <a className="text-accent underline underline-offset-2" href={`#/p/${encodeURIComponent(projectId)}`}>
              Back to {nameOf(projectId) ?? 'the open project'}
            </a>
          </>
        )}
      </div>
    );
  }
  if (elsewhere) {
    return (
      <div className="text-ink-soft text-body" data-testid="opening-project">
        Opening {nameOf(route.project) ?? 'the project'}
        {projectId && (
          <>
            {' · '}
            <a className="text-accent underline underline-offset-2" href={`#/p/${encodeURIComponent(projectId)}`}>
              Stay in {nameOf(projectId) ?? 'the open project'}
            </a>
          </>
        )}
      </div>
    );
  }
  // ADR-019 — a project opens on its sheet; /sheet/<record>?ref= is a link to one place on one record.
  if (route.project && (!a || a === 'sheet')) return <SheetScreen project={route.project} recordId={a ? b : undefined} at={route.query.get('ref') ?? undefined} />;
  // A planned surface's address is the Directory with its row open.
  if (a === 'directory' || a === 'planned') return <Directory open={plannedAt(route.path)?.to} />;
  if (a === 'flowsheets') return b ? <FlowsheetPage recordId={b} /> : <Flowsheets />;
  // The project's catalogues: /catalogues (the strains) and /catalogues/products; /catalogues/skills and
  // /catalogues/lessons at their addresses alone.
  if (a === 'catalogues') return <Catalogues view={b} />;
  switch (a) {
    case 'intake':
      // With no project open there is nothing to take in to, so every tab is the list of projects.
      if (b === 'projects' || !projectId) return <Projects />;
      if (b === 'ingest') return <IntakeIngest />;
      return <Intake />;
    case 'biorepo':
      if (b === 'paper' && c)
        return (
          <PaperReader
            paperId={c}
            spanId={route.query.get('span') ?? undefined}
            sectionId={route.query.get('section') ?? undefined}
            quote={route.query.get('quote') ?? undefined}
          />
        );
      if (b === 'witness') return <Witness />;
      // 'search' and 'artifacts' are reserved second segments.
      if (b === 'search') return <BioRepoSearch />;
      if (b === 'artifacts') return <BioRepoArtifacts artifactId={c} />;
      return <BioRepo />;
    case 'postdoc':
      // 'answers' is a reserved second segment.
      if (b === 'answers') return <PostdocAnswers />;
      return <Postdoc sessionId={b} initialQuery={route.query.get('q') ?? undefined} />;
    case 'geneos':
      // The strain page fills the screen on its own; putting geneOS's header
      // above it would push the organism it is about below the fold.
      if (b === 'hosts' && c) return <StrainPage strainId={c} />;
      return <GeneOS />;
    case 'fermos':
      // 'forecast', 'simulate', 'vessel' and 'broth' are reserved second segments: FermOS reads the path and shows the
      // view; nothing under it takes an id.
      return <FermOS />;
    case 'pureos':
      // 'train' is a reserved second segment: the units of the run Proforma priced, by scenario id or the run's
      // artifact id. With no id it is the front page, which lists the trains on file.
      if (b === 'train') return c ? <PureOSTrain scenarioId={c} /> : <PureOS />;
      // 'build' is reserved too: the Builder, a saved train by its id, `new` (or nothing) for a fresh one. Keyed by
      // id, so a train opened over another starts from its own state.
      if (b === 'build') return <PureOSBuilder key={c ?? 'new'} trainId={c ?? 'new'} />;
      return <PureOS />;
    case 'proforma':
      if (b === 'scenario' && c) return <ProformaScenario scenarioId={c} />;
      // 'reference' is a reserved second segment: a reference plant's page by its id on the library shelf; with no
      // id, the index, whose Run a plant card lists them. Keyed by id, so a run in flight lands on the page that asked.
      if (b === 'reference') return c ? <ProformaReference key={c} plantId={c} /> : <Proforma />;
      // 'studies', 'runs' and 'comparisons' are reserved too: All runs, an engine run by its id, a comparison by its
      // artifact's id. Keyed by id, so one page opened over another starts from its own state.
      if (b === 'studies') return <ProformaStudies />;
      if (b === 'runs') return c ? <ProformaRun key={c} runId={c} /> : <ProformaStudies />;
      if (b === 'comparisons') return c ? <ProformaComparison key={c} comparisonId={c} /> : <ProformaStudies />;
      return <Proforma />;
    case 'runbooks':
      // 'protocols' and 'depositions' are reserved second segments. Runbook ids
      // are `rb-*`, so there is no collision to arbitrate.
      if (b === 'protocols') {
        if (c && d === 'run' && e) return <Deposition protocolId={c} runId={e} />;
        if (c && d === 'edit') return <ProtocolEditor protocolId={c} />;
        return c ? <ProtocolDetail protocolId={c} /> : <Protocols />;
      }
      // A deposition's /bench records the readings only, a full-screen takeover like a protocol's run.
      if (b === 'depositions') {
        if (c && d === 'bench') return <DepositionBench key={c} depositionId={c} />;
        return c ? <DepositionDetail depositionId={c} /> : <Depositions />;
      }
      // 'ledger' is reserved too: a runbook with that id would be unreachable.
      if (b === 'ledger') return <RunbookLedger />;
      return b ? <RunbookDetail runbookId={b} /> : <Runbooks />;
    case 'primer':
      // A lesson is an entry of the project's lesson catalogue, addressed by its id only: /primer/<lesson>. An
      // address of the module era, /primer/<module>/<lesson>, still reaches the lesson its last part names. 'path'
      // and 'practice' are reserved before the lesson lookup, so a lesson that took either as an id would be
      // unreachable.
      if (b === 'path') return <PrimerPath />;
      if (b === 'practice') return <PrimerPractice id={c} />;
      if (b) return <PrimerLesson key={c ?? b} lessonId={c ?? b} />;
      return <Primer />;
    case 'guild':
      // 'matrix', 'people', 'skills' and 'checks' are reserved second segments; the review queue keeps /guild itself,
      // so every link into it that exists today still lands on it. A check's /run is the bench, a full-screen
      // takeover like Deposition.
      if (b === 'matrix') return <GuildMatrix />;
      if (b === 'people') return <GuildPeople personId={c} />;
      if (b === 'skills') return <GuildSkills skillId={c} />;
      if (b === 'checks') return c && d === 'run' ? <BenchCheck checkId={c} /> : <GuildChecks checkId={c} />;
      return <Guild />;
    case 'engines':
      return <Engines />;
    case 'settings':
      return <Settings section={b ?? 'appearance'} />;
    default:
      return (
        <div>
          <h1 className="text-page-title font-semibold mb-2">Page not found</h1>
          <p className="text-ink-soft mb-4">
            <span className="font-num">{route.path}</span> is not a page in this version.
          </p>
          <div className="flex gap-2">
            <button className="btn" onClick={() => navigate('/')}>
              {route.project ? 'Back to the flowsheet' : 'Go to the map'}
            </button>
          </div>
        </div>
      );
  }
}

// ── Help sheet (Appendix A) ──────────────────────────────────────

function HelpSheet() {
  const open = useStore((s) => s.ui.helpOpen);
  const setUI = useStore((s) => s.setUI);
  return (
    <Sheet open={open} onClose={() => setUI({ helpOpen: false })} title="Keyboard shortcuts" width={520}>
      <div className="space-y-5">
        {SHORTCUTS.map((group) => (
          <div key={group.context}>
            <div className="text-caption uppercase tracking-wide text-ink-soft mb-1.5">
              {group.context}
            </div>
            <div className="space-y-1">
              {group.keys.map((k) => (
                <div key={k.key} className="flex items-baseline justify-between gap-4 text-body">
                  <span className="text-ink-soft">{k.does}</span>
                  <span className="kbd shrink-0">{k.key}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Sheet>
  );
}

// ── Shell ──────────────────────────────────────────────────────────────

export default function App() {
  const ui = useStore((s) => s.ui);
  const setUI = useStore((s) => s.setUI);
  const tickTimers = useStore((s) => s.tickTimers);
  const hydrateDurable = useStore((s) => s.hydrateDurable);
  const hydrateOverlay = useStore((s) => s.hydrateOverlay);
  const loadProjects = useStore((s) => s.loadProjects);
  const hydrateProjectState = useStore((s) => s.hydrateProjectState);
  const hydrateCatalogues = useStore((s) => s.hydrateCatalogues);
  const hydrateProtocols = useStore((s) => s.hydrateProtocols);
  const address = useRoute();
  const [gPressed, setGPressed] = useState(false);
  const chord = useRef<number>();
  const lastFrame = useRef(performance.now());

  // The map takes all that is under the bar. The sheet a person came from stays up beneath it, out of sight and out of
  // reach, so the way back shows the same drawing, camera, selection and pin.
  const opening = useAddressedProject(address);
  const atlas = opening.unheld ? null : atlasOf(address);
  const stood = useRef<Route | null>(null);
  if (!atlas && stood.current?.hash !== address.hash) stood.current = address;
  const route = atlas ? stood.current : address;
  /** The screen under the map, where it is one of the open project's. */
  const from = route?.project && route.project === opening.projectId ? route : null;
  const onSheet = !!route?.project && (!route.segments[0] || route.segments[0] === 'sheet');
  const never = useNeverReached();
  const { missed: unopened, opens } = useMissed(address.path);
  const beneath = !!atlas && onSheet && route!.project === opening.projectId;
  const shell = useRef<HTMLDivElement>(null);
  const left = useRef<HTMLElement | null>(null);
  const covered = !!atlas;
  useLayoutEffect(() => {
    if (!covered) return;
    left.current = document.activeElement instanceof HTMLElement && shell.current?.contains(document.activeElement) ? document.activeElement : null;
    shell.current?.setAttribute('inert', '');
    // What floats over the shell goes with it: a panel a press opened, Find and the key list.
    document.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    setUI({ paletteOpen: false, helpOpen: false });
    // The sheet's own keys rest while the map has them.
    document.documentElement.dataset.chord = 'map';
    const under = shell.current;
    return () => {
      under?.removeAttribute('inert');
      if (document.documentElement.dataset.chord === 'map') delete document.documentElement.dataset.chord;
      if (left.current?.isConnected) left.current.focus({ preventScroll: true });
    };
  }, [covered, setUI]);

  const inDeposition =
    !!route &&
    route.segments[0] === 'runbooks' &&
    ((route.segments[1] === 'protocols' && route.segments[3] === 'run') ||
      (route.segments[1] === 'depositions' && route.segments[3] === 'bench'));
  // A witnessed check at the bench takes the screen the same way.
  const inBenchCheck = !!route && route.segments[0] === 'guild' && route.segments[1] === 'checks' && route.segments[3] === 'run';

  // Restore the Durable tier before anything reads it. Asynchronous and best-effort: if IndexedDB is unavailable the
  // app runs on memory and Settings says so, rather than blocking the screen on storage.
  useEffect(() => {
    // alpha 2.0 (ADR-005) — the projects first, so every later call to the service names the open one; then the
    // service's overlay, applied when the service returns and silent when it does not, the project's strains,
    // products, skills and lessons from its catalogues and its protocols (ADR-017); then, with what this browser
    // still owes the service read, the open project's rows.
    const projects = loadProjects();
    void projects.then(() => hydrateOverlay());
    void projects.then(() => hydrateCatalogues());
    void projects.then(() => hydrateProtocols());
    // The snapshot is read once the project list has settled, so the page takes the unsent writes of the project it
    // has open (durable.ts, owedGuild).
    void projects.then(() => hydrateDurable()).then(() => hydrateProjectState());
  }, [hydrateDurable, hydrateOverlay, loadProjects, hydrateProjectState, hydrateCatalogues, hydrateProtocols]);

  // A list that could not be read is asked for again: at once as another page opens, and every few seconds while the page
  // waits. Once it comes, what the first load missed is read as well.
  const unread = useStore((s) => s.projectsProblem !== null);
  const missed = useRef<'all' | 'rows' | null>(null);
  useEffect(() => {
    if (!unread) {
      // After a first load that missed, everything is read; after a break, the project's rows, with what is owed to them.
      if (missed.current) for (const read of missed.current === 'all' ? [hydrateOverlay, hydrateCatalogues, hydrateProtocols, hydrateProjectState] : [hydrateProjectState]) void read();
      missed.current = null;
      // A network that goes while a page is open is found out as the browser says so, as a call goes unanswered, or
      // within half a minute.
      const look = () => void loadProjects();
      window.addEventListener('offline', look);
      window.addEventListener(UNANSWERED, look);
      const again = setInterval(() => document.visibilityState === 'visible' && look(), 30_000);
      return () => {
        window.removeEventListener('offline', look);
        window.removeEventListener(UNANSWERED, look);
        clearInterval(again);
      };
    }
    missed.current ??= useStore.getState().projects === null ? 'all' : 'rows';
    const again = () => void loadProjects();
    window.addEventListener('hashchange', again);
    window.addEventListener('online', again);
    const every = setInterval(() => document.visibilityState === 'visible' && again(), 6000);
    return () => {
      window.removeEventListener('hashchange', again);
      window.removeEventListener('online', again);
      clearInterval(every);
    };
  }, [unread, loadProjects, hydrateOverlay, hydrateCatalogues, hydrateProtocols, hydrateProjectState]);

  // The service can fail one request while the project list stands. The project's documents and records are asked for
  // again until it answers, which the pages say it is doing.
  const away = useStore((s) => s.serviceUp === false && s.projectsProblem === null);
  useEffect(() => {
    if (!away) return;
    const every = setInterval(() => document.visibilityState === 'visible' && void hydrateOverlay(), 6000);
    return () => clearInterval(every);
  }, [away, hydrateOverlay]);

  // One lost reply leaves a part of the project unread while the service is up. It is asked for again until it comes.
  const unreadParts = useStore((s) => (s.projectsProblem !== null ? '' : [!s.cataloguesRead && s.cataloguesProblem && 'catalogues', !s.protocolsRead && s.protocolsProblem && 'protocols', !s.stateSeen && s.stateProblem && 'rows'].filter(Boolean).join()));
  useEffect(() => {
    if (!unreadParts) return;
    const read = { catalogues: hydrateCatalogues, protocols: hydrateProtocols, rows: hydrateProjectState };
    const every = setInterval(() => document.visibilityState === 'visible' && unreadParts.split(',').forEach((part) => void read[part as keyof typeof read]()), 6000);
    return () => clearInterval(every);
  }, [unreadParts, hydrateCatalogues, hydrateProtocols, hydrateProjectState]);

  // A tab, a bookmark and the history name what is open. The map names its own pages.
  const openName = useStore((s) => s.projects?.find((p) => p.id === address.project)?.name ?? null);
  // Inside a project the path '/' is its flowsheet; the registry's '/' is the map. A planned address is named by its row.
  const place = address.segments[0] === 'planned' ? (plannedAt(address.path)?.label ?? 'Directory') : placeNamed(address.path === '/' && address.project ? '/sheet' : address.path);
  useEffect(() => {
    if (atlas && !address.project) return;
    document.title = [place, openName, 'openFerment'].filter(Boolean).join(' · ');
  }, [atlas, address.project, place, openName]);

  // Theme / density / motion applied at the document root.
  useEffect(() => {
    document.documentElement.dataset.theme = ui.theme;
    document.documentElement.dataset.density = ui.density;
    document.documentElement.dataset.reducedMotion = String(ui.reducedMotion);
  }, [ui.theme, ui.density, ui.reducedMotion]);

  // Single animation loop drives the run timers.
  useEffect(() => {
    let raf = 0;
    const loop = (now: number) => {
      const dt = now - lastFrame.current;
      lastFrame.current = now;
      if (dt > 0 && dt < 2000) {
        tickTimers(dt);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [tickTimers]);

  // Warn before losing an active run (§21 no-persistence confusion).
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (useStore.getState().activeRunId) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, []);

  // Global shortcuts (Appendix A).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing =
        el?.tagName === 'INPUT' || el?.tagName === 'TEXTAREA' || el?.tagName === 'SELECT' || el?.isContentEditable;
      // On the map its own field stands where Find does.
      const find = () => {
        e.preventDefault();
        if (covered) document.querySelector<HTMLElement>('[data-testid=atlas-find]')?.focus();
        else setUI({ paletteOpen: true });
      };

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') return find();
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;

      // While a chord waits for its second key, and while the map is up, the sheet's own keys rest.
      const rest = () => {
        clearTimeout(chord.current);
        setGPressed(false);
        if (covered) document.documentElement.dataset.chord = 'map';
        else delete document.documentElement.dataset.chord;
      };
      if (gPressed) {
        rest();
        const goes = { m: goMap, d: () => navigate(DIRECTORY), h: () => goSheet() }[e.key.toLowerCase()];
        if (!goes) return;
        e.preventDefault();
        goes();
        return;
      }

      if (e.key === '/') {
        find();
      } else if (e.key === '?') {
        e.preventDefault();
        setUI({ helpOpen: true });
      } else if (e.key.toLowerCase() === 'g' && !e.shiftKey) {
        setGPressed(true);
        document.documentElement.dataset.chord = 'g';
        chord.current = window.setTimeout(rest, 1200);
      } else if (e.key.toLowerCase() === 'd' && e.shiftKey) {
        setUI({ density: ui.density === 'dense' ? 'comfortable' : 'dense' });
      } else if (e.key.toLowerCase() === 't' && e.shiftKey) {
        setUI({ theme: ui.theme === 'bench' ? 'night' : 'bench' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [covered, gPressed, setUI, ui.density, ui.theme]);

  // The bench takes the whole screen, so nothing competes with the step.
  if (!atlas && (inDeposition || inBenchCheck)) {
    return (
      <>
        <ScreenBoundary key={route!.segments[0] ?? 'home'}>
          <Screen opening={opening} />
        </ScreenBoundary>
        <Toasts />
        <AskName />
      </>
    );
  }

  return (
    <>
      <div className="h-full flex flex-col">
        {/* The bar stands outside what the map covers, so it is one element on every screen. */}
        <Bar map={atlas} from={from} />
        <div className="relative flex-1 min-h-0">
          {route && (!atlas || beneath) && (
            <StandingRoute.Provider value={route}>
              <div ref={shell} className="h-full flex flex-col" style={atlas ? { visibility: 'hidden' } : undefined} aria-hidden={atlas ? true : undefined} data-testid="shell">
                <main id="of-main" className={cx('relative flex-1 min-h-0', onSheet && !never ? 'overflow-hidden' : 'overflow-y-auto')}>
                  {onSheet && !never ? (
                    <>
                      <ServiceNotice />
                      <ScreenBoundary key={`sheet-${opens}`}>
                        <Screen opening={opening} />
                      </ScreenBoundary>
                    </>
                  ) : (
                    <PageFrame width={widthOf(route.segments[0])}>
                      <ServiceNotice alone={never || unopened} />
                      {/* The Directory, at a planned address too, and Intake say it themselves. Settings and Engines need no project. */}
                      {!['directory', 'intake', 'settings', 'planned', 'engines'].includes(route.segments[0]) && <NoProject />}
                      {/* A screen that could not read what it opens with has nothing true to show. The Directory and Settings read nothing. */}
                      {/* One key for the Directory's two addresses, so opening a row keeps the page that is there. */}
                      {(!(never || unopened) || ['directory', 'settings', 'planned'].includes(route.segments[0])) && (
                        <ScreenBoundary key={`${route.segments[0] === 'planned' ? 'directory' : route.segments[0]}-${opens}`}>
                          <ProjectRead parts={partsOf(route.segments)}>
                            <Screen opening={opening} />
                          </ProjectRead>
                        </ScreenBoundary>
                      )}
                    </PageFrame>
                  )}
                </main>
                <CommandPalette />
              </div>
            </StandingRoute.Provider>
          )}
          {atlas && (
            <div className="absolute inset-0 z-[30] bg-surface-0">
              <ScreenBoundary>
                <AtlasScreen route={atlas} own={address.project} from={from} />
              </ScreenBoundary>
            </div>
          )}
        </div>
      </div>
      <HelpSheet />
      <Toasts />
      <AskName />
    </>
  );
}
