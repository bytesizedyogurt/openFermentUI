// ⌘K palette (OF-DES-001 §7.2). Four groups: what is on the open sheet (its equipment, streams, areas, runs and
// commands), Navigate, Actions, Ask.
//
// It is also the escape hatch for the renamed vocabulary (§6). Every surface
// carries the words it used to be called, so someone who reaches for "library"
// or "run mode" lands on the right screen and learns the new name from the
// result.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  Library,
  FlaskConical,
  Boxes,
  ChevronsLeftRight,
  ChevronsRightLeft,
  MapPin,
  ClipboardList,
  GitBranch,
  LineChart,
  Settings as SettingsIcon,
  Search,
  Sparkles,
  Sheet as SheetIcon,
  Spline,
  CornerDownLeft,
  BookOpenText,
  GitCompareArrows,
  Maximize,
  Droplets,
  Pin,
  Plus,
  Table2,
  type LucideIcon,
} from 'lucide-react';
import { useStore } from '@/store';
import { navigate } from '@/router';
import { RUNBOOK_STATUS_LABEL } from '@/data/labels';
import { strainWords } from '@/lib/catalogues';
import { RAIL, SUB_VIEWS } from '@/data/nav';
import { streamName, streamRef, unitRef, type SheetUnit } from '@/lib/sheet';
import { lensesOf } from '@/workspace/lens';
import { useAsking } from '@/workspace/asking';
import { askAbout } from '@/workspace/bits';
import { LENSES, day } from '@/workspace/Chrome';
import { openLoop } from '@/workspace/LoopPanel';
import { useScale } from '@/workspace/scale/store';
import { isOpening, useSheet } from '@/workspace/state';
import { goSheet, useOnSheet } from './Shell';
import { cx } from './ui';

const GROUP_WORDS: Record<Item['group'], string> = { Sheet: 'On the sheet', Navigate: 'Navigate', Actions: 'Actions', Ask: 'Ask' };

interface Item {
  id: string;
  group: 'Sheet' | 'Navigate' | 'Actions' | 'Ask';
  label: string;
  hint?: string;
  /**
   * Words that should find this item without appearing on it (§6). The old
   * names live here: someone who has typed "library" for months should not
   * have to learn that it is called BioRepo before they can go there.
   */
  aliases?: string[];
  icon?: LucideIcon;
  run: () => void;
}

/**
 * Best score across a label and its aliases.
 *
 * An alias is discounted so that a real label match always outranks it: typing
 * "review" should reach Guild, but if a record were ever literally titled
 * "review" that record would come first, which is right.
 */
function scoreItem(query: string, it: Item): number {
  const own = score(query, it.label);
  const named = own + (it.hint ? score(query, it.hint) * 0.3 : 0);
  // A thing whose whole name was typed, its tag among its names, comes before one that holds the word in part.
  const direct = own === 100 ? named : Math.min(named, 89);
  const viaAlias = Math.max(0, ...(it.aliases ?? []).map((a) => score(query, a) * 0.9));
  return Math.max(direct, viaAlias);
}

/** How well a name answers what was typed: whole, from its start, from the start of a word, anywhere, or word by word. */
function score(query: string, label: string): number {
  const q = query.trim().toLowerCase();
  if (!q) return 1;
  const l = label.toLowerCase();
  if (l === q) return 100;
  if (l.startsWith(q)) return 80;
  if (l.includes(` ${q}`)) return 70;
  if (l.includes(q)) return 60;
  return q.includes(' ') && q.split(/\s+/).every((w) => l.includes(w)) ? 50 : 0;
}

/** Whether the typed letters stand in a name in order: a second look, for a slip of the hand, when nothing holds the word itself. */
function loosely(query: string, it: Item): boolean {
  const q = query.trim().toLowerCase();
  return [it.label, ...(it.aliases ?? [])].some((name) => {
    let at = 0;
    for (const c of name.toLowerCase()) if (c === q[at]) at++;
    return at === q.length;
  });
}

/** What an exchanger does to the process, by the sign of its duty, so a person finds "a cooler" by that word. */
const works = (u: SheetUnit): string | null =>
  ['exchanger', 'condenser', 'heater'].includes(u.symbol) && typeof u.duty?.value === 'number' && u.duty.value !== 0 ? (u.duty.value < 0 ? 'cooler' : 'heater') : null;

export function CommandPalette() {
  const open = useStore((s) => s.ui.paletteOpen);
  const setUI = useStore((s) => s.setUI);
  const papers = useStore((s) => s.papers);
  const strains = useStore((s) => s.strains);
  const runbooks = useStore((s) => s.runbooks);
  const protocols = useStore((s) => s.protocols);
  const lessons = useStore((s) => s.lessons);
  const scenarios = useStore((s) => s.scenarios);
  const records = useStore((s) => s.records);
  const project = useStore((s) => s.projectId);
  const sheet = useSheet((s) => s.sheet);
  const report = useSheet((s) => s.report);
  const runs = useSheet((s) => s.runs);
  const sheetRecords = useSheet((s) => s.records);
  const sheetScenarios = useSheet((s) => s.scenarios);
  const sheetProject = useSheet((s) => s.project);
  const onScreen = useOnSheet();
  // While the plant is still opening nothing on it can be found, so the list says what is on its way.
  const opening = useSheet((s) => onScreen && !!project && isOpening(s, project));
  const what = useSheet((s) => (s.project === project && s.coming) || 'The plant');
  const beside = onScreen && !!sheet && !opening;
  const [query, setQuery] = useState('');
  /** The row a person moved to, by its id; until they do the best match is marked. */
  const [picked, setPicked] = useState<string | null>(null);
  /** Enter was pressed while the plant was opening: its best match is chosen once it is there. */
  const [early, setEarly] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const ids = useId();
  /** The next focus belongs on the drawing, since what was chosen is there. */
  const toSheet = useRef(false);

  const close = () => {
    setUI({ paletteOpen: false });
    setQuery('');
    setPicked(null);
    setEarly(false);
  };
  const choose = (it: Item) => {
    toSheet.current = it.group === 'Sheet';
    it.run();
    close();
  };

  /** The open plant's own things and the sheet's commands, when this project has a sheet open. */
  const onSheet = useMemo<Item[]>(() => {
    if (!sheet || !project || sheetProject !== project || opening) return [];
    const s = useSheet.getState;
    const go = (ref: string) => () => goSheet(() => s().goTo(ref, { itself: true }));
    const command = (id: string, icon: LucideIcon, label: string, hint: string, run: () => void, aliases?: string[]): Item => ({ id: `sh-${id}`, group: 'Sheet', label, hint, aliases, icon, run: () => goSheet(run) });
    const away = lensesOf(sheet, report);
    return [
      ...sheet.units.map((u): Item => ({ id: `u-${u.id}`, group: 'Sheet', label: `${u.id}: ${u.type}`, hint: [sheet.areas.find((a) => a.id === u.area)?.label ?? 'unit', works(u)].filter(Boolean).join(', '), aliases: [u.id, works(u) ?? ''].filter(Boolean), icon: Boxes, run: go(unitRef(u.id)) })),
      ...sheet.streams.map((x): Item => ({ id: `st-${x.key}`, group: 'Sheet', label: `Stream ${streamName(x)}`, hint: `${x.from ?? 'outside'} → ${x.to ?? 'outside'}`, aliases: [x.id ?? '', x.name ?? ''].filter(Boolean), icon: GitBranch, run: go(streamRef(x.key)) })),
      ...sheet.areas.map((a): Item => ({ id: `ar-${a.id}`, group: 'Sheet', label: a.label, hint: `${a.unitIds.length} units: ${a.leading.join(', ')}`, icon: SheetIcon, run: () => goSheet(() => s().goScope({ area: a.id, grouped: s().scope.grouped }, { sel: null, frame: 'fit' })) })),
      ...sheet.loops.map((l): Item => ({ id: `lo-${l.id}`, group: 'Sheet', label: l.label, hint: `${l.kind} utility, ${l.users.length} units`, aliases: ['utility', 'utilities'], icon: Droplets, run: () => goSheet(() => openLoop(l)) })),
      ...(runs ?? []).flatMap((r): Item[] => (r.sff ? [{ id: `run-${r.id}`, group: 'Sheet', label: sheetScenarios?.find((x) => x.id === r.scenarioId)?.title ?? sheetRecords?.find((x) => x.id === r.sff!.recordId)?.title ?? r.plant, hint: `run ${r.id.slice(0, 6)}, ${day(r.at)}`, aliases: [r.id], icon: LineChart, run: () => goSheet(() => void s().open(r.sff!.recordId)) }] : [])),
      command('probe', Spline, 'Probe: how are two things related?', 'P', () => s().setTool('probe'), ['related', 'relationship', 'between']),
      command('compare', GitCompareArrows, 'Compare with another run', 'C', () => s().set({ drawer: 'runs', choosing: true })),
      ...(sheet.runnable ? [command('draft', Plus, 'New scenario from this run', 'propose changes, then run', () => s().set({ reviewing: true, sideOpen: true, side: 'inspector' }), ['change', 'draft', 'what if'])] : []),
      command('ask', Sparkles, 'Ask Postdoc about what is on the sheet', 'A', askAbout, ['question', 'postdoc']),
      command('streams', Table2, 'Stream table', 'S', () => s().set({ drawer: 'streams' })),
      command('pins', Pin, 'Pins', 'places kept with the project', () => s().set({ drawer: 'pins' })),
      command('sources', BookOpenText, 'What this record rests on', 'sources', () => s().set({ drawer: 'sources' }), ['evidence', 'assumptions', 'provenance']),
      command('wider', ChevronsLeftRight, 'Look wider: past the plant’s fence', 'W', () => void useScale.getState().open({ way: 'out' }), ['scale', 'outward', 'site', 'earth', 'zoom out', 'context']),
      command('closer', ChevronsRightLeft, 'Look closer into what is selected', 'D', () => void useScale.getState().open({ way: 'in' }), ['scale', 'inside', 'construction', 'contents', 'zoom in', 'molecule']),
      command('around', MapPin, 'Add what stands round the plant', 'a site, a city, a watershed or the weather, from a source', () => useScale.getState().write(), ['context', 'site', 'location', 'weather', 'watershed']),
      command('whole', Maximize, 'Whole plant', 'fit the drawing', () => s().goScope({ area: null, grouped: s().scope.grouped }, { sel: null, frame: 'fit' }), ['overview', 'zoom out']),
      ...LENSES.filter((l) => !away[l.id]).map((l) => command(`lens-${l.id}`, l.icon, `Show ${l.label.toLowerCase()}`, `lens, ${LENSES.indexOf(l) + 1}`, () => s().set({ lens: l.id }))),
    ];
  }, [sheet, report, runs, sheetRecords, sheetScenarios, project, sheetProject, opening]);

  const { items } = useMemo<{ items: Item[] }>(() => {
    // Built from the vocabulary module, so a name
    // can only be changed in one place (§2.2 as revised).
    const nav: Item[] = [
      ...(project
        ? [
            { id: 'n-sheet', group: 'Navigate' as const, label: 'Sheet', hint: 'the project’s plant as a drawing', aliases: ['home', 'flowsheet', 'drawing', 'start'], icon: SheetIcon, run: () => navigate('/') },
            { id: 'n-overview', group: 'Navigate' as const, label: 'Project overview', hint: 'conversations and the live trace', aliases: ['dashboard', 'home'], icon: FlaskConical, run: () => navigate('/overview') },
          ]
        : []),
      { id: 'n-home', group: 'Navigate', label: 'All projects', hint: 'open or start a project', aliases: ['home', 'projects'], icon: Boxes, run: () => { window.location.hash = '/'; } },
      ...RAIL.filter((r) => r.to !== '/').map((r) => ({
        id: `n-${r.label.toLowerCase()}`,
        group: 'Navigate' as const,
        label: r.label,
        hint: r.descriptor,
        aliases: r.aliases,
        icon: r.icon,
        run: () => navigate(r.to),
      })),
      ...SUB_VIEWS.map((r) => ({
        id: `n-${r.label.toLowerCase()}`,
        group: 'Navigate' as const,
        label: r.label,
        hint: r.descriptor,
        aliases: r.aliases,
        icon: r.icon,
        run: () => navigate(r.to),
      })),
      { id: 'n-ing', group: 'Navigate', label: 'Intake: ingest board', hint: 'what is queued, fetched, failed', aliases: ['ingest', 'library ingest', 'fetch'], icon: Library, run: () => navigate('/intake/ingest') },
      { id: 'n-cmp', group: 'Navigate', label: 'Proforma: compare scenarios', aliases: ['compare', 'simulate compare'], icon: LineChart, run: () => navigate('/biorepo/compare') },
      { id: 'n-set', group: 'Navigate', label: 'Settings', icon: SettingsIcon, run: () => navigate('/settings/appearance') },
      { id: 'n-arch', group: 'Navigate', label: 'Architecture: the named components', hint: 'what every name means', aliases: ['components', 'names', 'glossary', 'vocabulary', 'map'], icon: Boxes, run: () => navigate('/settings/architecture') },
      { id: 'n-abt', group: 'Navigate', label: 'About & colophon', icon: SettingsIcon, run: () => navigate('/settings/about') },
    ];
    for (const p of papers) {
      nav.push({
        id: `p-${p.id}`,
        group: 'Navigate',
        label: p.title || p.id,
        hint: p.year !== null ? `${p.year} · paper` : 'paper',
        aliases: [p.id],
        icon: Library,
        run: () => navigate(`/biorepo/paper/${p.id}`),
      });
    }
    for (const s of strains) {
      nav.push({
        id: `s-${s.id}`,
        group: 'Navigate',
        label: strainWords(s),
        hint: 'strain',
        // A strain is found by the other names papers give it too.
        aliases: s.aliases,
        icon: FlaskConical,
        run: () => navigate(`/geneos/hosts/${s.id}`),
      });
    }
    for (const r of runbooks) {
      nav.push({
        id: `rb-${r.id}`,
        group: 'Navigate',
        label: r.title,
        hint: `${r.kind} runbook · ${RUNBOOK_STATUS_LABEL[r.status]}`,
        icon: GitBranch,
        run: () => navigate(`/runbooks/${r.id}`),
      });
    }
    for (const p of protocols) {
      nav.push({
        id: `pr-${p.id}`,
        group: 'Navigate',
        label: p.title,
        hint: `${p.id} · protocol`,
        icon: ClipboardList,
        run: () => navigate(`/runbooks/protocols/${p.id}`),
      });
    }
    // A lesson is an entry of the project's lesson catalogue, addressed by its id alone (alpha 2.2 E.12).
    for (const l of lessons) {
      nav.push({
        id: `ls-${l.id}`,
        group: 'Navigate',
        label: l.name,
        hint: `${l.id} · lesson`,
        icon: BookOpen,
        run: () => navigate(`/primer/${l.id}`),
      });
    }
    for (const s of scenarios) {
      nav.push({
        id: `sc-${s.id}`,
        group: 'Navigate',
        label: s.name,
        hint: `${s.modelId} · scenario`,
        icon: LineChart,
        run: () => navigate(`/proforma/scenario/${s.id}`),
      });
    }

    const actions: Item[] = [
      {
        id: 'a-review',
        group: 'Actions',
        label: 'Open Guild and start a review session',
        hint: `${records.filter((r) => r.status === 'unverified').length} unverified`,
        run: () => navigate('/guild'),
      },
      {
        // OF-BLD-019 §3.1 — the chooser over the shelf, on Proforma's index.
        id: 'a-new-scenario',
        group: 'Actions',
        label: 'New Proforma scenario',
        hint: 'pick a flowsheet from the shelf',
        aliases: ['new scenario', 'flowsheet', 'biosteam'],
        icon: LineChart,
        run: () => {
          useStore.getState().setUI({ newScenarioOpen: true });
          navigate('/proforma');
        },
      },
      {
        id: 'a-tour',
        group: 'Actions',
        label: 'Start guided tour',
        run: () => useStore.getState().setUI({ tourStop: 0 }),
      },
      {
        id: 'a-theme',
        group: 'Actions',
        label: 'Toggle theme (Bench / Night Shift)',
        run: () => {
          const t = useStore.getState().ui.theme;
          useStore.getState().setUI({ theme: t === 'bench' ? 'night' : 'bench' });
        },
      },
      {
        id: 'a-density',
        group: 'Actions',
        label: 'Toggle density (comfortable / dense)',
        run: () => {
          const d = useStore.getState().ui.density;
          useStore.getState().setUI({ density: d === 'dense' ? 'comfortable' : 'dense' });
        },
      },
      { id: 'a-help', group: 'Actions', label: 'Keyboard shortcuts', run: () => useStore.getState().setUI({ helpOpen: true }) },
      // Clearing asks first, so the palette opens the panel that asks (OF-BLD-016 §3.R).
      { id: 'a-reset', group: 'Actions', label: 'Clear this browser’s data…', hint: 'asks first, in Settings', run: () => navigate('/settings/corpus') },
    ];

    return { items: [...nav, ...actions] };
  }, [papers, strains, runbooks, protocols, lessons, scenarios, records, project]);

  const results = useMemo(() => {
    // With nothing typed the list opens on the sheet's commands and places; its many units and streams wait for a word.
    const pool = query.trim() ? [...onSheet, ...items] : [...onSheet.filter((i) => i.id.startsWith('sh-')), ...items];
    const held = pool.map((it) => ({ it, s: scoreItem(query, it) })).filter((x) => x.s > 0);
    const best = (held.length ? held : pool.filter((it) => loosely(query, it)).map((it) => ({ it, s: 1 }))).sort((a, b) => b.s - a.s).slice(0, 30);
    // Each group stands once, the one with the best match first.
    const order = [...new Set(best.map((x) => x.it.group))];
    const scored = order.flatMap((g) => best.filter((x) => x.it.group === g).map((x) => x.it));

    // Any unmatched string offers "Ask the agent" (§7.2)
    if (query.trim().length > 2) {
      scored.push({
        id: 'ask-it',
        group: 'Ask',
        label: `Ask Postdoc: “${query.trim()}”`,
        icon: Sparkles,
        hint: beside ? 'puts it in the question box' : undefined,
        // With a plant on the screen the question is asked beside it, in the box that says what goes with it.
        run: () => {
          if (!beside) return navigate(`/postdoc?q=${encodeURIComponent(query.trim())}`);
          useAsking.setState({ words: query.trim() });
          askAbout();
        },
      });
    }
    return scored;
  }, [items, onSheet, query, beside]);

  useEffect(() => {
    setPicked(null);
    setEarly(false);
  }, [query]);
  // Enter takes the row that is marked. A question that would be sent is marked by a person's own hand alone.
  const at = results.findIndex((it) => it.id === picked);
  const sel = at >= 0 ? at : results.findIndex((it) => it.id !== 'ask-it' || beside);
  useEffect(() => {
    if (!early || opening) return;
    setEarly(false);
    const best = results[sel];
    if (best?.group === 'Sheet' && scoreItem(query, best) > 0) choose(best);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [early, opening]);

  // The box takes the focus as it appears, so the first key typed lands in it. Closing hands the focus to the drawing
  // when the choice was there, and otherwise back to where it was.
  useLayoutEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    toSheet.current = false;
    inputRef.current?.focus();
    return () => {
      let tries = 0;
      const give = () => {
        if (document.activeElement && document.activeElement !== document.body) return;
        const drawing = document.querySelector<HTMLElement>('[data-testid="sheet-canvas"]');
        if (toSheet.current && !drawing && tries++ < 60) return void requestAnimationFrame(give);
        const held = !toSheet.current && before?.isConnected && before !== document.body ? before : drawing;
        held?.focus({ preventScroll: true });
      };
      requestAnimationFrame(give);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Tab') {
        e.preventDefault();
        if (e.key === 'Escape') close();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setPicked(results[Math.min(results.length - 1, sel + 1)]?.id ?? null);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setPicked(results[Math.max(0, sel - 1)]?.id ?? null);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const item = results[sel];
        if (item) choose(item);
        else if (opening && query.trim()) setEarly(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, results, sel]);

  useEffect(() => {
    listRef.current?.querySelector('[data-sel="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [sel]);

  if (!open) return null;

  let lastGroup = '';
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-start justify-center pt-[12vh] px-4">
      <div className="absolute inset-0 bg-ink/30" onClick={close} />
      <div className="relative overlay rounded-card w-full max-w-[620px] anim-in overflow-hidden" role="dialog" aria-modal="true" aria-label="Find">
        <div className="flex items-center gap-2 px-3 py-2.5 border-b border-line">
          <Search size={16} className="text-ink-soft" />
          <input
            ref={inputRef}
            className="flex-1 bg-transparent outline-none text-reading"
            placeholder={sheet || opening ? 'Find a unit, stream, run, paper or command' : 'Find a paper, protocol, screen or command'}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Command palette"
            role="combobox"
            aria-expanded
            aria-autocomplete="list"
            aria-controls={`${ids}-list`}
            aria-activedescendant={results[sel] ? `${ids}-${sel}` : undefined}
          />
          <span className="kbd">esc</span>
        </div>
        <div ref={listRef} className="max-h-[52vh] overflow-y-auto py-1" role="listbox" id={`${ids}-list`} aria-label="Matches">
          {opening && (
            <p className="px-3 py-1.5 text-caption text-ink-soft" role="status" data-testid="find-opening">
              {`${what[0].toUpperCase()}${what.slice(1)} is still opening. `}
              {early ? `“${query.trim()}” is looked for as soon as it is here.` : 'Its equipment and streams can be found once it is here.'}
            </p>
          )}
          {results.map((it, i) => {
            const showGroup = it.group !== lastGroup;
            lastGroup = it.group;
            const Icon = it.icon;
            return (
              <div key={it.id} role="presentation">
                {showGroup && (
                  <div role="presentation" className="text-caption uppercase tracking-wide text-ink-soft px-3 pt-2 pb-1">
                    {GROUP_WORDS[it.group]}
                  </div>
                )}
                <button
                  data-sel={i === sel}
                  id={`${ids}-${i}`}
                  tabIndex={-1}
                  role="option"
                  aria-selected={i === sel}
                  onMouseMove={(e) => (e.movementX || e.movementY) && setPicked(it.id)}
                  onClick={() => choose(it)}
                  className={cx(
                    'w-full flex items-center gap-2.5 px-3 py-1.5 text-left',
                    i === sel ? 'bg-accent-wash' : 'hover:bg-ink-soft/[0.05]',
                  )}
                >
                  {Icon && <Icon size={14} className="text-ink-soft shrink-0" />}
                  <span className="flex-1 truncate text-body">{it.label}</span>
                  {it.hint && <span className="text-caption text-ink-soft shrink-0">{it.hint}</span>}
                  {i === sel && <CornerDownLeft size={12} className="text-ink-soft" />}
                </button>
              </div>
            );
          })}
          {results.length === 0 && !opening && (
            <div className="px-3 py-6 text-center text-ink-soft text-body">
              Nothing matches. Type three characters or more to ask Postdoc.
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
