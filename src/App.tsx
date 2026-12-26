// App shell (OF-DES-001 §7.1): left rail + top utility bar + content region,
// with the reviewer line, jobs tray, palette, and global shortcuts. The bare
// address is the map (ADR-021), a whole screen of its own over the shell.
import { ProjectHome } from '@/screens/ProjectHome';
import { FlowsheetPage } from '@/screens/FlowsheetPage';
import Flowsheets from '@/screens/Flowsheets';
import Catalogues from '@/screens/Catalogues';
import { Component, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useStore } from '@/store';
import { atlasOf, href, navigate, StandingRoute, useRoute, type Route } from '@/router';
import { AtlasScreen } from '@/screens/AtlasScreen';
import { AskName } from '@/components/AskName';
import { cx, Toasts, Sheet } from '@/components/ui';
import { CommandPalette } from '@/components/CommandPalette';
import { GuidedTour } from '@/components/GuidedTour';
import { ProjectNeeded } from '@/components/ProjectSwitch';
import { WorkspaceHeader, WorkspaceRail, goMap, goSheet } from '@/components/Shell';
import { SheetScreen } from '@/screens/SheetScreen';
import { SHORTCUTS } from '@/data/shortcuts';
import { PROJECTS, RAIL, redirectFor } from '@/data/nav';

import Home from '@/screens/Home';
import Postdoc from '@/screens/Postdoc';
import BioRepo from '@/screens/BioRepo';
import PaperReader from '@/screens/PaperReader';
import IntakeIngest from '@/screens/IntakeIngest';
import Intake from '@/screens/Intake';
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
import Compare from '@/screens/Compare';
import Primer from '@/screens/Primer';
import PrimerLesson from '@/screens/PrimerLesson';
import PrimerPath from '@/screens/PrimerPath';
import PrimerPractice from '@/screens/PrimerPractice';
import Settings from '@/screens/Settings';
import Architecture from '@/screens/Architecture';
import GeneOS from '@/screens/GeneOS';
import PureOS from '@/screens/PureOS';
import PureOSTrain from '@/screens/PureOSTrain';
import PureOSBuilder from '@/screens/PureOSBuilder';
import FermOS from '@/screens/FermOS';
import Depositions from '@/screens/Depositions';
import RunbookLedger from '@/screens/RunbookLedger';

// ── Route dispatch ─────────────────────────────────────────────────────

/**
 * A screen that throws while rendering says so in words, and the rail, the
 * palette and every other screen keep working. Without it one bad render
 * blanks the whole app. Keyed by the screen at the call site, so moving to
 * another screen clears it, and moving within one remounts nothing.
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
      <div className="card p-4 border-signal-error/40 max-w-[720px]" role="alert" data-testid="screen-error">
        <div className="font-medium text-ink">This screen could not be drawn.</div>
        <p className="text-body text-ink-soft mt-1">
          {this.state.error.message || this.state.error.name}. Nothing was lost: every other screen still
          works, and reloading the page tries this one again.
        </p>
        <button className="btn btn-sm mt-2" onClick={() => this.setState({ error: null })}>
          Try again
        </button>
      </div>
    );
  }
}

/** Opens the project an address names. `elsewhere` while another is open; `unheld` once the service is known to hold no such project. */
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

  // A project's address opens the project (§8.5): the page reloads in it once the service's list holds it. A
  // project the page's list leaves out may have been made since in another tab, so the list is read again, once;
  // a project the service does not hold (gone, or mistyped) opens nothing, and the page stays in its own. A list
  // the service still does not answer leaves the address to say, as a load of the address does: the page opens it.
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

/** Said over whatever page is open once its service stops answering. A first load that missed says so on the page itself. */
function Unreached() {
  const gone = useStore((s) => s.projectsProblem !== null && s.projects !== null);
  if (!gone) return null;
  return (
    <p className="fixed z-[35] bottom-[104px] left-1/2 -translate-x-1/2 w-max max-w-[min(560px,calc(100vw-24px))] of-float px-3.5 py-2 text-[13px] leading-[19px]" role="status" data-testid="service-away">
      The openFerment service is out of reach. What is on this page stays, and the page asks again every few seconds.
    </p>
  );
}

function Screen({ opening }: { opening: ReturnType<typeof useAddressedProject> }) {
  const route = useRoute();
  const [a, b, c, d, e] = route.segments;
  const { projectId, projectsProblem, elsewhere, unheld } = opening;

  // §8 — an old path lands on the new screen rather than the not-found page.
  // Replace rather than push, so Back does not bounce the reader between the
  // dead path and the live one.
  const redirect = redirectFor(route.path);
  useEffect(() => {
    if (!redirect) return;
    const query = route.hash.split('?')[1];
    navigate(query ? `${redirect}?${query}` : redirect, { replace: true });
  }, [redirect, route.hash]);
  if (redirect) {
    return (
      <div className="p-8 text-ink-soft text-body">
        <span className="font-num">{route.path}</span> moved to{' '}
        <span className="font-num text-ink">{redirect}</span> — taking you there.
      </div>
    );
  }

  // ── the destinations, and what each one owns (OF-BLD-008 §3) ────────
  // Sub-views are paths UNDER their owner, so a URL says where a thing lives:
  // /geneos/hosts/cw15 rather than /organisms/cw15. Nothing was deleted —
  // every screen below is the same file it was, mounted somewhere else.
  if (unheld) {
    return (
      <div className="p-8 text-ink-soft text-body" data-testid="project-unheld">
        {projectsProblem ? (
          <>
            Project <span className="font-num text-ink">{route.project}</span> is not opened: the service&rsquo;s list of
            projects could not be read ({projectsProblem}).{' '}
          </>
        ) : (
          <>
            The service holds no project <span className="font-num text-ink">{route.project}</span>.{' '}
          </>
        )}
        <a className="text-accent underline underline-offset-2" href={href('/projects')}>
          The projects it holds
        </a>
        {projectId && (
          <>
            {' · '}
            <a className="text-accent underline underline-offset-2" href={`#/p/${encodeURIComponent(projectId)}`}>
              Back to the open project
            </a>
          </>
        )}
      </div>
    );
  }
  if (elsewhere) {
    return (
      <div className="p-8 text-ink-soft text-body" data-testid="opening-project">
        Opening project <span className="font-num text-ink">{route.project}</span>…
        {projectId && (
          <>
            {' '}
            <a className="text-accent underline underline-offset-2" href={`#/p/${encodeURIComponent(projectId)}`}>
              Stay in the open project
            </a>
          </>
        )}
      </div>
    );
  }
  // ADR-019 — a project opens on its sheet; /sheet/<record>?ref= is a link to one place on one record. The
  // conversation-first home stands at /overview.
  if (route.project && (!a || a === 'sheet')) return <SheetScreen project={route.project} recordId={a ? b : undefined} at={route.query.get('ref') ?? undefined} />;
  if (a === 'overview') return route.project ? <ProjectHome project={route.project} /> : <Home />;
  if (!a || a === 'projects') return <Home />;
  if (a === 'flowsheets') return b ? <FlowsheetPage recordId={b} /> : <Flowsheets />;
  // alpha 2.2 E.8 — the project's catalogues, a tab a kind: /catalogues (the strains), /catalogues/products,
  // /catalogues/skills, /catalogues/lessons.
  if (a === 'catalogues') return <Catalogues view={b} />;
  switch (a) {
    case 'intake':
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
      if (b === 'compare') return <Compare />;
      if (b === 'witness') return <Witness />;
      // 'search' and 'artifacts' are reserved second segments (OF-BLD-014 E.3).
      if (b === 'search') return <BioRepoSearch />;
      if (b === 'artifacts') return <BioRepoArtifacts artifactId={c} />;
      return <BioRepo />;
    case 'postdoc':
      return <Postdoc sessionId={b} initialQuery={route.query.get('q') ?? undefined} />;
    case 'geneos':
      // The strain page fills the screen on its own; putting geneOS's header
      // above it would push the organism it is about below the fold.
      if (b === 'hosts' && c) return <StrainPage strainId={c} />;
      return <GeneOS />;
    case 'fermos':
      // OF-BLD-011 §3 moved the strain catalogue to geneOS. 'simulate',
      // 'vessel' and 'forecast' are reserved second segments (OF-BLD-020
      // §3.3): FermOS reads the path and shows the view; nothing under it
      // takes an id.
      return <FermOS />;
    case 'pureos':
      // OF-BLD-019 §4.1 — 'train' is a reserved second segment: the units of
      // the run Proforma priced, by scenario id or the run's artifact id. With
      // no id it is the front page, which lists the trains on file.
      if (b === 'train') return c ? <PureOSTrain scenarioId={c} /> : <PureOS />;
      // OF-BLD-020 §5.3 — 'build' is reserved too: the Builder, a saved
      // train by its id, `new` (or nothing) for a fresh one. Keyed by id, so
      // a train opened over another starts from its own state.
      if (b === 'build') return <PureOSBuilder key={c ?? 'new'} trainId={c ?? 'new'} />;
      return <PureOS />;
    case 'proforma':
      if (b === 'scenario' && c) return <ProformaScenario scenarioId={c} />;
      // OF-BLD-019 §3.3 — 'reference' is a reserved second segment: a
      // reference plant's page by its id on the library shelf (alpha 2.2 D8);
      // with no id, the index, whose Reference runs row lists them.
      // Keyed by id (OF-BLD-019 §3.R, findings 13, 24): a run still in flight
      // when the reader moves to the other reference lands on the page that
      // asked, never on this one.
      if (b === 'reference') return c ? <ProformaReference key={c} plantId={c} /> : <Proforma />;
      // Execution prompt §9.1 step 5 — 'studies', 'runs' and 'comparisons' are
      // reserved too: the project's studies, an engine run by its id, a
      // comparison by its artifact's id. Keyed by id, so one page opened over
      // another starts from its own state.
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
      // A deposition's /bench records the readings alone, a full-screen takeover like a protocol's run (alpha 2.2 C.5).
      if (b === 'depositions') {
        if (c && d === 'bench') return <DepositionBench key={c} depositionId={c} />;
        return c ? <DepositionDetail depositionId={c} /> : <Depositions />;
      }
      // OF-BLD-014 §9.3 — 'ledger' is reserved too: a runbook with that id would be unreachable.
      if (b === 'ledger') return <RunbookLedger />;
      return b ? <RunbookDetail runbookId={b} /> : <Runbooks />;
    case 'primer':
      // A lesson is an entry of the project's lesson catalogue (alpha 2.2 E.12),
      // addressed by its id alone: /primer/<lesson>. An address of the module
      // era, /primer/<module>/<lesson>, still reaches the lesson its last part
      // names. 'path' and 'practice' are reserved before the lesson lookup
      // (OF-BLD-013 §3.3, §4.3), so a lesson that took either as an id would be
      // unreachable.
      if (b === 'path') return <PrimerPath />;
      if (b === 'practice') return <PrimerPractice id={c} />;
      if (b) return <PrimerLesson key={c ?? b} lessonId={c ?? b} />;
      return <Primer />;
    case 'guild':
      // OF-BLD-013 §1.4. 'matrix', 'people', 'skills' and 'checks' are
      // reserved second segments; the review queue keeps /guild itself, so
      // every link into it that exists today still lands on it. A check's
      // /run is the bench, a full-screen takeover like Deposition (§5.4).
      if (b === 'matrix') return <GuildMatrix />;
      if (b === 'people') return <GuildPeople personId={c} />;
      if (b === 'skills') return <GuildSkills skillId={c} />;
      if (b === 'checks') return c && d === 'run' ? <BenchCheck checkId={c} /> : <GuildChecks checkId={c} />;
      return <Guild />;
    case 'settings':
      // Architecture is its own screen rather than a Settings pane: it is a
      // reference map, not a preference, and it needs the full width.
      if (b === 'architecture') return <Architecture />;
      return <Settings section={b ?? 'appearance'} />;
    default:
      return (
        <div className="p-8">
          <h1 className="font-serif text-page-title font-semibold mb-2">Route not found</h1>
          <p className="text-ink-soft mb-4">
            <span className="font-num">{route.path}</span> doesn’t match a screen in this build.
          </p>
          <div className="flex gap-2">
            <button className="btn" onClick={() => navigate('/')}>
              {route.project ? 'Back to the sheet' : 'Go to the map'}
            </button>
            <button className="btn" onClick={() => window.location.reload()}>
              Retry
            </button>
          </div>
        </div>
      );
  }
}

// ── Help sheet (§9.6, Appendix A) ──────────────────────────────────────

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
        <div className="pt-3 border-t border-line">
          <button
            className="btn"
            onClick={() => {
              setUI({ helpOpen: false, tourStop: 0 });
            }}
          >
            Start guided tour
          </button>
        </div>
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
  const lastFrame = useRef(performance.now());

  // The map takes the whole screen. The sheet a person came from stays up beneath it, out of sight and out of reach, so
  // the way back shows the same drawing, camera, selection and pin.
  const opening = useAddressedProject(address);
  const atlas = opening.unheld ? null : atlasOf(address);
  const stood = useRef<Route | null>(null);
  if (!atlas && stood.current?.hash !== address.hash) stood.current = address;
  const route = atlas ? stood.current : address;
  const onSheet = !!route?.project && (!route.segments[0] || route.segments[0] === 'sheet');
  const beneath = !!atlas && onSheet && route!.project === opening.projectId;
  const shell = useRef<HTMLDivElement>(null);
  const left = useRef<HTMLElement | null>(null);
  const covered = !!atlas;
  useLayoutEffect(() => {
    if (!covered) return;
    left.current = document.activeElement instanceof HTMLElement && shell.current?.contains(document.activeElement) ? document.activeElement : null;
    shell.current?.setAttribute('inert', '');
    // What floats over the shell goes with it: a panel a press opened, Find, the shortcuts and the tour.
    document.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    setUI({ paletteOpen: false, helpOpen: false, tourStop: null });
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
  // A witnessed check at the bench (OF-BLD-013 §5.4) takes the screen the same way.
  const inBenchCheck = !!route && route.segments[0] === 'guild' && route.segments[1] === 'checks' && route.segments[3] === 'run';

  // Restore the Durable tier before anything reads it (OF-BLD-006 §4.6).
  // Asynchronous and best-effort: if IndexedDB is unavailable the app runs on
  // memory and Settings says so, rather than blocking the screen on storage.
  useEffect(() => {
    // alpha 2.0 (ADR-005) — the projects first, so every later call to the
    // service names the open one; then the service's overlay, applied when
    // the service answers and silent when it does not, the project's strains,
    // products, skills and lessons from its catalogues (alpha 2.2 E.9, E.12)
    // and its protocols (ADR-017); then, with what this browser still owes the
    // service read, the open project's rows.
    const projects = loadProjects();
    void projects.then(() => hydrateOverlay());
    void projects.then(() => hydrateCatalogues());
    void projects.then(() => hydrateProtocols());
    // The snapshot is read once the project list has settled, so the page takes the owed writes of the project it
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
      // A network that goes while a page is open is found out as the browser says so, or within half a minute.
      const look = () => void loadProjects();
      window.addEventListener('offline', look);
      const again = setInterval(() => document.visibilityState === 'visible' && look(), 30_000);
      return () => {
        window.removeEventListener('offline', look);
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

  // A tab, a bookmark and the history name what is open. The map names its own pages.
  const openName = useStore((s) => s.projects?.find((p) => p.id === address.project)?.name ?? null);
  useEffect(() => {
    if (atlas && !address.project) return;
    const at = address.project ? openName : 'Projects';
    document.title = at ? `${at} · openFerment` : 'openFerment';
  }, [atlas, address.project, openName]);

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
      // The map has keys of its own, and these places are the shell's.
      if (covered) return;
      const typing =
        el?.tagName === 'INPUT' || el?.tagName === 'TEXTAREA' || el?.tagName === 'SELECT' || el?.isContentEditable;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setUI({ paletteOpen: true });
        return;
      }
      if (typing) return;

      // The chord is resolved BEFORE 'g' re-arms it, because Organisms' own
      // key is 'g': `g g` has to reach Organisms rather than pressing the
      // leader twice and going nowhere.
      if (gPressed) {
        const item = RAIL.find((r) => r.key === e.key.toLowerCase());
        if (item) {
          e.preventDefault();
          // The first is the open project's sheet.
          if (item.to === PROJECTS) goSheet();
          else navigate(item.to);
        } else if (e.key.toLowerCase() === 'm') {
          e.preventDefault();
          goMap();
        }
        setGPressed(false);
        delete document.documentElement.dataset.chord;
        return;
      }

      if (e.key === '/') {
        e.preventDefault();
        setUI({ paletteOpen: true });
      } else if (e.key === '?') {
        e.preventDefault();
        setUI({ helpOpen: true });
      } else if (e.key.toLowerCase() === 'g' && !e.shiftKey) {
        setGPressed(true);
        // The sheet has keys of its own, and leaves the second key of a chord alone.
        document.documentElement.dataset.chord = 'g';
        window.setTimeout(() => {
          setGPressed(false);
          delete document.documentElement.dataset.chord;
        }, 1200);
      } else if (e.key.toLowerCase() === 'd' && e.shiftKey) {
        setUI({ density: ui.density === 'dense' ? 'comfortable' : 'dense' });
      } else if (e.key.toLowerCase() === 't' && e.shiftKey) {
        setUI({ theme: ui.theme === 'bench' ? 'night' : 'bench' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [covered, gPressed, setUI, ui.density, ui.theme]);


  // Deposition is a full-screen takeover (§8.12) — a tablet at the bench has
  // no room for a rail, and nothing on it should compete with the step.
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
    {route && (!atlas || beneath) && (
    <StandingRoute.Provider value={route}>
    <div ref={shell} className="h-full flex flex-col" style={atlas ? { visibility: 'hidden' } : undefined} aria-hidden={atlas ? true : undefined} data-testid="shell">
      <WorkspaceHeader />
      <Unreached />
      <div className="flex-1 flex min-h-0">
        <WorkspaceRail />
        <main id="of-main" className={cx('relative flex-1 min-w-0', onSheet ? 'overflow-hidden' : 'overflow-y-auto')}>
          <div className={onSheet ? 'h-full' : 'p-5 max-w-[1600px]'}>
            {/* The first page lists the projects itself. */}
            {!onSheet && route.segments.length > 0 && route.segments[0] !== 'projects' && <ProjectNeeded />}
            <ScreenBoundary key={onSheet ? 'sheet' : (route.segments[0] ?? 'home')}>
              <Screen opening={opening} />
            </ScreenBoundary>
          </div>
        </main>
      </div>

      <CommandPalette />
      <HelpSheet />
      <GuidedTour />
    </div>
    </StandingRoute.Provider>
    )}
    {atlas && (
      <div className="fixed inset-0 z-[40] bg-surface-0">
        <ScreenBoundary>
          <AtlasScreen route={atlas} own={address.project} from={route?.project && route.project === opening.projectId ? route : null} />
        </ScreenBoundary>
      </div>
    )}
    <Toasts />
    <AskName />
    </>
  );
}
