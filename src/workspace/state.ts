// The sheet's own state: which record, which part of it, where the camera stands, what is selected, and the
// temporary things laid over the drawing (a trace, a probe, a walk, a comparison) with the drafts a person is making.
//
// Everything here belongs to one project. `enter` puts the project's own view back and drops the last project's whole,
// so a selection, a draft or an answer never crosses from one to another. The view and the drafts are this browser's
// (localStorage, an entry each a project): a view is a preference, and a draft is work nobody has run. What a person keeps
// (a pin, a scenario, a run, a comparison) is the service's.
import { create } from 'zustand';
import {
  listFlowsheets,
  listRuns,
  listScenarios,
  makeScenario,
  runReport,
  runScenario,
  type EngineRun,
  type RunReport,
  type ScenarioValue,
  type SFFFlowsheet,
  type StudyScenario,
} from '@/lib/studies';
import { ServiceRefused } from '@/lib/http';
import { getSheet, parseRef, probe as askProbe, targetOf, traceValue, type FlowsheetSheet, type ProbeResult, type ValueTrace } from '@/lib/sheet';
import { useStore } from '@/store';
import type { Units } from './format';
import { areasAt, realRef, type Walk } from './graph';
import { parameterTarget } from './lens';
import { opensGrouped, type Scope } from './plan';

export interface Camera {
  x: number;
  y: number;
  k: number;
  /** The drawing was fitted whole when it was left, so it opens fitted to whatever room there is. */
  whole?: boolean;
}
export type Tool = 'pick' | 'pan' | 'probe' | 'region';
export type Lens = 'process' | 'temperature' | 'flow' | 'duty' | 'cost' | 'evidence';
export type FlowBasis = 'massFlow' | 'molarFlow' | 'volumetricFlow';
export type Drawer = 'streams' | 'runs' | 'sources' | 'pins' | null;
export type Side = 'inspector' | 'postdoc';

export interface View {
  scope: Scope;
  cam: Camera | null;
  sel: string | null;
  value: string | null;
  lens: Lens;
  /** The values followed on the way to `value`, the first one first. */
  trail: string[];
  /** The question that stood answered over it. */
  probe: { a: string; b: string } | null;
}

export interface Change {
  key: string;
  label: string;
  value: number;
  unit: string;
  /** What the baseline run holds. */
  base: number;
  /** When the person set it: held, so the same draft run twice is the same scenario. */
  at: string;
  note: string;
}

export interface Draft {
  baseRunId: string;
  baseRecordId: string;
  title: string;
  note: string;
  changes: Change[];
  past: Change[][];
  future: Change[][];
  status: 'editing' | 'running' | 'refused' | 'done';
  problem: string | null;
  scenarioId: string | null;
  resultRunId: string | null;
}

export interface Comparison {
  base: FlowsheetSheet;
  other: FlowsheetSheet;
  baseReport: RunReport | null;
  otherReport: RunReport | null;
  showing: 'base' | 'other';
  /** Where the person stood before it. */
  before: { recordId: string; view: View; past: View[]; basis: FlowBasis; drawer: Drawer };
  /** The difference the person stepped to, by ref. */
  step: string | null;
  /** The kept comparison of this pair in this order. */
  kept: string | null;
}

/** The stream table as a person left it. */
export interface Table {
  find: string;
  sort: { id: string; down: boolean };
  /** The open area's streams alone. */
  here: boolean;
  top: number;
  /** The row the selection last brought into view. */
  shown: string | null;
}

interface Probing {
  a: string;
  b: string | null;
  result: ProbeResult | null;
  problem: string | null;
}

interface Kept {
  recordId: string | null;
  scope: Scope;
  cams: Record<string, Camera>;
  sel: string | null;
  value: string | null;
  lens: Lens;
  basis: FlowBasis;
  units: Units;
  drawer: Drawer;
  sideOpen: boolean;
  /** What was typed for an input and not yet put in the draft, by `<run>/<input>`. */
  typed: Record<string, { value: string; note: string }>;
  drafts: Record<string, Draft>;
}

export interface SheetState extends Kept {
  project: string | null;
  sheet: FlowsheetSheet | null;
  report: RunReport | null;
  loading: boolean;
  /** Why the record asked for is not shown, in words. */
  problem: string | null;
  /** The record a kept view named is gone from the project. */
  missing: string | null;
  runs: EngineRun[] | null;
  records: SFFFlowsheet[] | null;
  scenarios: StudyScenario[] | null;
  listProblem: string | null;

  tool: Tool;
  past: View[];
  region: string[];
  hover: string | null;
  /** Objects a row in a panel points at while the pointer or the focus is on it. */
  pointed: string[];
  trace: ValueTrace | null;
  tracing: string | null;
  traceProblem: string | null;
  /** Refs traced on the way to the open value, the first one first. */
  trail: string[];
  probing: Probing | null;
  /** Which of a probe's paths stands on the sheet. */
  pathShown: number;
  walk: Walk | null;
  compare: Comparison | null;
  side: Side;
  editing: string | null;
  reviewing: boolean;
  /** The runs drawer is choosing what to compare the open run with. */
  choosing: boolean;
  /** The conversation each record's questions go into, by record. */
  talks: Record<string, string>;
  table: Table;
  /** Raised to ask the canvas for a camera move: what to frame, and how. */
  ask: { n: number; frame: 'fit' | 'focus' | 'reveal'; refs: string[] };

  enter: (project: string) => Promise<void>;
  leave: () => void;
  refreshLists: () => Promise<void>;
  open: (recordId: string, at?: { sel?: string | null; value?: string | null; view?: Partial<View> }) => Promise<void>;
  set: (patch: Partial<SheetState>) => void;
  remember: () => void;
  back: () => void;
  goScope: (scope: Scope, opts?: { sel?: string | null; frame?: 'fit' | 'focus' | 'keep' }) => void;
  setCam: (cam: Camera) => void;
  /** Picking something puts an answered probe away unless `keepProbe` asks for it to stay; it answers a probe that waits for its second end. */
  select: (ref: string | null, opts?: { reveal?: boolean; keepProbe?: boolean }) => void;
  /** Take the person to an object: into its area when it stands closed, framed in its surroundings; one already drawn is only brought into sight unless `focus` asks for more. */
  goTo: (ref: string, opts?: { keepProbe?: boolean; focus?: boolean }) => void;
  /** Open a value's trace. From an open trace this follows it: the trail grows, Previous view returns, and an open area gives way to the target's when the target is outside it. */
  investigate: (valueRef: string | null) => Promise<void>;
  /** Back along the trail to the value the open one was followed from. */
  traceBack: () => void;
  setTool: (tool: Tool) => void;
  probeFrom: (ref: string) => void;
  probeTo: (ref: string) => Promise<void>;
  clearProbe: () => void;
  escape: () => boolean;
  setTyped: (key: string, typed: { value: string; note: string } | null) => void;
  startChange: (change: Omit<Change, 'at' | 'note'> & { note?: string }) => void;
  resetChange: (key: string) => void;
  undo: () => void;
  redo: () => void;
  patchDraft: (patch: Partial<Pick<Draft, 'title' | 'note'>>) => void;
  discardDraft: () => void;
  runDraft: () => Promise<void>;
  startCompare: (baseRecord: string, otherRecord: string) => Promise<void>;
  swapCompare: () => void;
  showSide: (which: 'base' | 'other') => void;
  exitCompare: () => Promise<void>;
}

const FRESH: Kept = {
  recordId: null,
  scope: { area: null, grouped: true },
  cams: {},
  sel: null,
  value: null,
  lens: 'process',
  basis: 'massFlow',
  units: 'plant',
  drawer: null,
  // On a narrow window the panel lies over the drawing, so the drawing comes first.
  sideOpen: typeof window === 'undefined' || window.innerWidth >= 1024,
  typed: {},
  drafts: {},
};

const NO_VALUE = { value: null, trace: null, tracing: null, traceProblem: null, trail: [] as string[] };
const TABLE: Table = { find: '', sort: { id: 'massFlow', down: true }, here: true, top: 0, shown: null };

const LAID = {
  ...NO_VALUE,
  tool: 'pick' as Tool,
  region: [] as string[],
  hover: null,
  pointed: [] as string[],
  probing: null,
  pathShown: 0,
  walk: null,
  editing: null,
  reviewing: false,
};

const keyOf = (project: string) => `openferment.sheet.${project}`;
const draftsKey = (project: string) => `${keyOf(project)}.drafts`;
function stored<T>(key: string): Partial<T> {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as Partial<T> | null) ?? {};
  } catch {
    return {};
  }
}
function store(key: string, value: unknown) {
  try {
    const body = JSON.stringify(value);
    if (body !== localStorage.getItem(key)) localStorage.setItem(key, body);
  } catch {
    /* a full or closed store keeps nothing, and the page works without it */
  }
}
function readKept(project: string): Kept {
  const drafts = Object.fromEntries(
    Object.entries(stored<Record<string, Draft>>(draftsKey(project))).map(([k, d]) => [k, d!.status === 'running' ? { ...d!, status: 'editing' as const, problem: INTERRUPTED } : d!]),
  );
  return { ...FRESH, ...stored<Kept>(keyOf(project)), drafts };
}
const INTERRUPTED =
  'The page closed while this ran. The service finishes a run it has started: look under Runs for the result before running it again. Running the same draft again gives the same run.';

let writing: ReturnType<typeof setTimeout> | null = null;
function keep(s: SheetState) {
  if (!s.project) return;
  const { project, units, sideOpen, typed, compare } = s;
  // A comparison is laid over the place a person came from, and that place is what a reload returns to.
  const v = compare?.before.view;
  const place = compare
    ? { recordId: compare.before.recordId, scope: v!.scope, cams: v!.cam ? { ...s.cams, [scopeKey(v!.scope)]: v!.cam } : s.cams, sel: v!.sel, value: v!.value, lens: v!.lens, basis: compare.before.basis, drawer: compare.before.drawer }
    : { recordId: s.recordId, scope: s.scope, cams: s.cams, sel: s.sel, value: s.value, lens: s.lens, basis: s.basis, drawer: s.drawer };
  if (writing) clearTimeout(writing);
  writing = setTimeout(() => {
    writing = null;
    store(keyOf(project), { ...place, units, sideOpen, typed } satisfies Omit<Kept, 'drafts'>);
  }, 150);
}
/** Each changed draft goes over what is stored, so another tab's drafts of other runs stay. */
function keepDrafts(project: string, now: Record<string, Draft>, was: Record<string, Draft>) {
  const all = stored<Record<string, Draft>>(draftsKey(project));
  for (const k of new Set([...Object.keys(now), ...Object.keys(was)])) {
    if (now[k] === was[k]) continue;
    if (now[k]) all[k] = now[k];
    else delete all[k];
  }
  store(draftsKey(project), all);
}

/** The origins of a value somebody set for a run; the rest are the package's own. */
const SET_BY = new Set<string>(['person-assumption', 'model-estimate', 'measurement']);
const say = (e: unknown) => (e instanceof Error ? e.message : String(e));
export const scopeKey = (s: Scope) => (s.area !== null ? `area:${s.area}` : s.grouped ? 'plant:grouped' : 'plant:open');

let sheetCall: AbortController | null = null;
let traceCall: AbortController | null = null;
let probeCall: AbortController | null = null;

/** A sheet is a kept record and never changes, so each is read once. */
const held = new Map<string, Promise<FlowsheetSheet>>();
export function sheetOf(project: string, recordId: string): Promise<FlowsheetSheet> {
  const k = `${project}/${recordId}`;
  let p = held.get(k);
  if (!p) {
    p = getSheet(recordId);
    p.catch(() => held.delete(k));
    held.set(k, p);
  }
  return p;
}

export const exists = (sheet: FlowsheetSheet, ref: string | null): boolean => {
  const p = ref ? parseRef(ref) : null;
  if (!p) return false;
  if (p.kind === 'unit') return sheet.units.some((u) => u.id === p.id);
  if (p.kind === 'stream') return sheet.streams.some((s) => s.key === p.id);
  if (p.kind === 'area') return sheet.areas.some((a) => a.id === p.id);
  return sheet.results.some((r) => r.ref === ref);
};

const isEnd = (ref: string | null): ref is string => !!ref && (ref.startsWith('unit:') || ref.startsWith('stream:'));

export const useSheet = create<SheetState>((set, get) => {
  const viewNow = (): View => {
    const { scope, cams, sel, value, lens, trail, probing: p } = get();
    return { scope, cam: cams[scopeKey(scope)] ?? null, sel, value, lens, trail, probe: p?.b ? { a: p.a, b: p.b } : null };
  };
  /** What picking `ref` leaves: the last thing's value and trace go, and so does an answered probe. */
  const land = (s: SheetState, ref: string | null, keepProbe?: boolean): Partial<SheetState> => ({
    ...(s.sel === ref ? {} : { ...NO_VALUE, sel: ref, editing: null, region: [] }),
    ...(s.probing?.b && !keepProbe ? { probing: null } : {}),
    ...(ref ? { sideOpen: true } : {}),
  });
  const askFor = (frame: 'fit' | 'focus' | 'reveal', refs: string[] = []) => set((s) => ({ ask: { n: s.ask.n + 1, frame, refs } }));
  /** A probe with one end takes the next unit or stream a person goes to. */
  const answers = (s: SheetState, ref: string | null): ref is string => !!s.probing && s.probing.b === null && isEnd(ref) && ref !== targetOf(s.probing.a);
  const openValue = async (ref: string, trail: string[]) => {
    traceCall?.abort();
    const sheet = get().sheet;
    if (!sheet) return;
    const mine = (traceCall = new AbortController());
    set((s) => ({ value: ref, trail, tracing: ref, traceProblem: null, trace: s.trace?.ref === ref ? s.trace : null, probing: null, walk: null, sideOpen: true, sel: targetOf(ref) }));
    // An answer is taken while its own question still stands on its own record.
    const put = (patch: Partial<SheetState>) => {
      const s = get();
      if (!mine.signal.aborted && s.value === ref && s.sheet?.recordId === sheet.recordId) set({ tracing: null, ...patch });
    };
    try {
      put({ trace: await traceValue(sheet.recordId, ref, mine.signal) });
    } catch (e) {
      put({ traceProblem: say(e) });
    }
  };
  const draftNow = (): Draft | null => {
    const s = get();
    return (s.sheet?.runId && s.drafts[s.sheet.runId]) || null;
  };
  const putDraft = (runId: string, d: Draft | null) =>
    set((s) => {
      const drafts = { ...s.drafts };
      const was = drafts[runId]?.changes ?? [];
      if (d) drafts[runId] = d;
      else delete drafts[runId];
      // Text typed for an input goes when the draft's own value of it changes.
      const same = (key: string) => d !== null && d.changes.find((c) => c.key === key) === was.find((c) => c.key === key);
      const typed = Object.fromEntries(Object.entries(s.typed).filter(([k]) => !k.startsWith(`${runId}/`) || same(k.slice(runId.length + 1))));
      return { drafts, typed };
    });
  const changeDraft = (next: (c: Change[]) => Change[]) => {
    const s = get();
    const sheet = s.sheet;
    if (!sheet?.runId) return;
    const d = s.drafts[sheet.runId] ?? {
      baseRunId: sheet.runId,
      baseRecordId: sheet.recordId,
      title: '',
      note: '',
      changes: [],
      past: [],
      future: [],
      status: 'editing' as const,
      problem: null,
      scenarioId: null,
      resultRunId: null,
    };
    if (d.status === 'running') return;
    putDraft(sheet.runId, {
      ...d,
      changes: next(d.changes),
      past: [...d.past.slice(-60), d.changes],
      future: [],
      status: 'editing',
      problem: null,
      scenarioId: null,
      resultRunId: null,
    });
  };

  return {
    ...FRESH,
    ...LAID,
    project: null,
    sheet: null,
    report: null,
    loading: false,
    problem: null,
    missing: null,
    runs: null,
    records: null,
    scenarios: null,
    listProblem: null,
    past: [],
    compare: null,
    side: 'inspector',
    choosing: false,
    talks: {},
    table: TABLE,
    ask: { n: 0, frame: 'fit', refs: [] },

    enter: async (project) => {
      if (get().project === project) {
        void get().refreshLists();
        return;
      }
      sheetCall?.abort();
      traceCall?.abort();
      probeCall?.abort();
      const kept = readKept(project);
      set({
        ...LAID,
        ...kept,
        project,
        sheet: null,
        report: null,
        loading: true,
        problem: null,
        missing: null,
        runs: null,
        records: null,
        scenarios: null,
        listProblem: null,
        past: [],
        compare: null,
        choosing: false,
        talks: {},
        table: TABLE,
        side: 'inspector',
      });
      await get().refreshLists();
      if (get().project !== project || get().sheet) return;
      const { records, recordId, runs } = get();
      if (records === null) {
        set({ loading: false });
        return;
      }
      if (recordId && records.some((r) => r.id === recordId)) {
        await get().open(recordId, { sel: kept.sel, value: kept.value, view: { scope: kept.scope, lens: kept.lens } });
        return;
      }
      if (recordId) set({ missing: recordId });
      // The newest run with a drawing, else the newest record of any origin.
      const newest = (runs ?? []).map((r) => r.sff?.recordId).find((r) => !!r && records.some((x) => x.id === r));
      const first = newest ?? records[0]?.id;
      if (first && !recordId) {
        set({ cams: {} });
        await get().open(first);
      } else set({ loading: false, recordId: null });
    },

    leave: () => set({ hover: null, pointed: [] }),

    refreshLists: async () => {
      const project = get().project;
      try {
        const [runs, records, scenarios] = await Promise.all([listRuns(), listFlowsheets(), listScenarios()]);
        if (get().project === project) set({ runs, records, scenarios, listProblem: null });
      } catch (e) {
        if (get().project === project) set({ listProblem: say(e) });
      }
    },

    open: async (recordId, at) => {
      const project = get().project;
      if (!project) return;
      sheetCall?.abort();
      const mine = (sheetCall = new AbortController());
      traceCall?.abort();
      probeCall?.abort();
      const had = get().sheet;
      set({ loading: true, problem: null });
      try {
        const sheet = await sheetOf(project, recordId);
        if (mine.signal.aborted || get().project !== project) return;
        const s = get();
        // Another run of the same plant keeps the place, the lens and the selection; another plant starts at its overview.
        const same = !!had && had.plant !== null && had.plant === sheet.plant && had.configuration === sheet.configuration;
        const scope = at?.view?.scope ?? (same ? s.scope : { area: null, grouped: opensGrouped(sheet) });
        const area = scope.area !== null && sheet.areas.some((a) => a.id === scope.area) ? scope.area : null;
        const wanted = at?.sel !== undefined ? at.sel : same ? s.sel : null;
        const sel = exists(sheet, wanted) ? wanted : null;
        const value = at?.value !== undefined ? at.value : null;
        const resumed = at?.view !== undefined;
        set({
          ...LAID,
          sheet,
          report: null,
          recordId,
          compare: null,
          missing: null,
          loading: false,
          scope: { ...scope, area },
          lens: at?.view?.lens ?? s.lens,
          cams: same || resumed ? s.cams : {},
          past: same ? s.past : [],
          sel,
          // A record read for the first time opens on its drawing; the panel comes with a selection.
          sideOpen: s.sideOpen,
        });
        if (at?.view?.cam) get().setCam(at.view.cam);
        if (value) void openValue(value, []);
        if (sheet.runId)
          runReport(sheet.runId)
            .then((report) => get().sheet?.recordId === recordId && set({ report }))
            .catch(() => undefined);
      } catch (e) {
        if (mine.signal.aborted || get().project !== project) return;
        if (e instanceof ServiceRefused && e.status === 404) set({ loading: false, missing: recordId, ...(had ? {} : { recordId: null }) });
        else set({ loading: false, problem: say(e) });
      }
    },

    set: (patch) => set(patch),

    remember: () =>
      set((s) => {
        const v = viewNow();
        const last = s.past[s.past.length - 1];
        return last && JSON.stringify(last) === JSON.stringify(v) ? {} : { past: [...s.past.slice(-40), v] };
      }),

    back: () => {
      const s = get();
      const v = s.past[s.past.length - 1];
      const sheet = s.sheet;
      if (!v || !sheet) return;
      set({
        ...NO_VALUE,
        past: s.past.slice(0, -1),
        scope: v.scope,
        cams: v.cam ? { ...s.cams, [scopeKey(v.scope)]: v.cam } : s.cams,
        sel: exists(sheet, v.sel) || (v.sel && !realRef(v.sel)) ? v.sel : null,
        lens: v.lens,
        walk: null,
        probing: null,
        tool: s.tool === 'probe' ? 'pick' : s.tool,
        pointed: [],
        region: [],
        editing: null,
      });
      const here = (ref: string) => targetOf(ref) === null || exists(sheet, targetOf(ref));
      if (v.probe && here(v.probe.a) && here(v.probe.b)) {
        get().probeFrom(v.probe.a);
        void get().probeTo(v.probe.b);
      } else if (v.value && here(v.value)) void openValue(v.value, v.trail);
    },

    goScope: (scope, opts) => {
      const s = get();
      if (scopeKey(scope) === scopeKey(s.scope) && opts?.frame !== 'focus') {
        if (opts?.frame === 'fit') askFor('fit');
        return;
      }
      get().remember();
      const sel = opts?.sel !== undefined ? opts.sel : realRef(s.sel);
      set({ scope, sel, ...(sel !== s.sel ? NO_VALUE : {}) });
      if (opts?.frame === 'focus' && sel) askFor('focus', [sel]);
      else if (opts?.frame === 'fit') askFor('fit');
    },

    setCam: (cam) => set((s) => ({ cams: { ...s.cams, [scopeKey(s.scope)]: cam } })),

    select: (ref, opts) => {
      const s = get();
      if (ref === null && s.probing?.b && !opts?.keepProbe) {
        get().clearProbe();
        return;
      }
      const other = s.sel !== null && s.sel !== ref;
      if (ref && (other || (s.probing?.b && !opts?.keepProbe))) get().remember();
      set(land(s, ref, opts?.keepProbe));
      if (opts?.reveal && ref) askFor('reveal', [ref]);
      if (answers(s, ref)) void get().probeTo(ref);
    },

    goTo: (ref, opts) => {
      const s = get();
      const sheet = s.sheet;
      const target = targetOf(ref) ?? ref;
      const p = parseRef(target);
      if (!sheet || !p || !exists(sheet, target)) return;
      const homes = areasAt(sheet, target);
      const { area, grouped } = s.scope;
      const drawn = p.kind === 'area' ? area === null : area !== null ? homes.includes(area) : !grouped || (homes.length === 2 && homes[0] !== homes[1]);
      get().remember();
      set({ scope: drawn ? s.scope : { area: p.kind === 'area' ? null : (homes[0] ?? null), grouped }, ...land(s, target, opts?.keepProbe) });
      // On the whole plant with every unit open a unit is small, so going to it frames it.
      askFor(opts?.focus || !drawn || (area === null && !grouped) ? 'focus' : 'reveal', [target]);
      if (answers(s, target)) void get().probeTo(target);
      else if (s.tool === 'probe' && !s.probing && isEnd(target)) get().probeFrom(target);
    },

    investigate: async (ref) => {
      const s = get();
      if (!ref || !s.sheet) {
        traceCall?.abort();
        set(NO_VALUE);
        return;
      }
      if (ref === s.value && !s.probing) return openValue(ref, s.trail);
      if (s.value || s.probing?.b) get().remember();
      const target = targetOf(ref);
      const homes = target ? areasAt(s.sheet, target) : [];
      if (s.value && s.scope.area !== null && homes.length && !homes.includes(s.scope.area)) {
        set({ scope: { ...s.scope, area: homes[0] } });
        askFor('focus', [target!]);
      }
      return openValue(ref, s.value && !s.probing ? [...s.trail, s.value] : []);
    },

    traceBack: () => {
      const { trail, past } = get();
      const last = trail[trail.length - 1];
      if (!last) return;
      const v = past[past.length - 1];
      if (v?.value === last && !v.probe) get().back();
      else void openValue(last, trail.slice(0, -1));
    },

    setTool: (tool) => {
      const s = get();
      if (tool === 'probe') {
        const from = s.value ?? realRef(s.sel);
        set({ tool, region: [], walk: null, side: 'inspector', sideOpen: true, probing: from ? { a: from, b: null, result: null, problem: null } : null });
        return;
      }
      set({ tool, ...(s.probing && s.probing.b === null ? { probing: null } : {}) });
    },

    probeFrom: (ref) => set({ tool: 'probe', walk: null, side: 'inspector', sideOpen: true, probing: { a: ref, b: null, result: null, problem: null } }),

    probeTo: async (ref) => {
      const s = get();
      if (!s.probing || !s.sheet) return;
      probeCall?.abort();
      const mine = (probeCall = new AbortController());
      const a = s.probing.a;
      set({ pathShown: 0, probing: { a, b: ref, result: null, problem: null }, tool: 'pick', sideOpen: true, side: 'inspector' });
      const recordId = s.sheet.recordId;
      const put = (answer: Pick<Probing, 'result' | 'problem'>) => {
        const now = get();
        if (!mine.signal.aborted && now.probing?.a === a && now.probing.b === ref && now.sheet?.recordId === recordId) set({ probing: { a, b: ref, ...answer } });
      };
      try {
        put({ result: await askProbe(recordId, a, ref, mine.signal), problem: null });
      } catch (e) {
        put({ result: null, problem: say(e) });
      }
    },

    clearProbe: () => {
      probeCall?.abort();
      set((s) => {
        // An answered question goes back to what it was asked of.
        const from = s.probing?.b && !s.value ? targetOf(s.probing.a) : null;
        return { probing: null, tool: s.tool === 'probe' ? 'pick' : s.tool, ...(from ? { sel: from } : {}) };
      });
    },

    escape: () => {
      const s = get();
      if (s.reviewing) set({ reviewing: false });
      else if (s.editing) set({ editing: null });
      else if (s.probing || s.tool === 'probe') get().clearProbe();
      else if (s.tool !== 'pick') set({ tool: 'pick' });
      else if (s.walk) set({ walk: null });
      else if (s.region.length) set({ region: [] });
      else if (s.value) void get().investigate(null);
      else if (s.drawer) set({ drawer: null, choosing: false });
      else if (s.sel) set({ sel: null });
      else return false;
      return true;
    },

    setTyped: (key, value) =>
      set((s) => {
        const typed = { ...s.typed };
        if (value) typed[key] = value;
        else delete typed[key];
        return { typed };
      }),
    startChange: (c) => {
      if (c.value === c.base && !draftNow()?.changes.some((x) => x.key === c.key)) return;
      changeDraft((list) => {
        const at = new Date().toISOString();
        const old = list.find((x) => x.key === c.key);
        if (c.value === c.base) return list.filter((x) => x.key !== c.key);
        const next: Change = { ...c, note: c.note ?? old?.note ?? '', at };
        return old ? list.map((x) => (x.key === c.key ? next : x)) : [...list, next];
      });
    },
    resetChange: (key) => changeDraft((list) => list.filter((x) => x.key !== key)),
    undo: () => {
      const d = draftNow();
      if (!d || !d.past.length || d.status === 'running') return;
      putDraft(d.baseRunId, { ...d, changes: d.past[d.past.length - 1], past: d.past.slice(0, -1), future: [d.changes, ...d.future], status: 'editing', problem: null, scenarioId: null, resultRunId: null });
    },
    redo: () => {
      const d = draftNow();
      if (!d || !d.future.length || d.status === 'running') return;
      putDraft(d.baseRunId, { ...d, changes: d.future[0], past: [...d.past, d.changes], future: d.future.slice(1), status: 'editing', problem: null, scenarioId: null, resultRunId: null });
    },
    patchDraft: (patch) => {
      const d = draftNow();
      if (d && d.status !== 'running') putDraft(d.baseRunId, { ...d, ...patch });
    },
    discardDraft: () => {
      const d = draftNow();
      if (!d || d.status === 'running') return;
      putDraft(d.baseRunId, null);
      set({ reviewing: false, editing: null });
    },

    runDraft: async () => {
      const s = get();
      const d = draftNow();
      const project = s.project;
      const sheet = s.sheet;
      const by = useStore.getState().reviewer.trim();
      if (!d || !sheet?.plant || !project || d.status === 'running' || !d.changes.length || !by) return;
      const put = (patch: Partial<Draft>) => {
        if (get().project !== project) return;
        const now = get().drafts[d.baseRunId];
        if (now) putDraft(d.baseRunId, { ...now, ...patch });
      };
      put({ status: 'running', problem: null });
      const note = d.note.trim() || null;
      try {
        // A scenario's values lie over the package's own, so what the baseline set goes in with the draft's changes.
        let set: ScenarioValue[];
        if (sheet.scenarioId) {
          const base = s.scenarios?.find((x) => x.id === sheet.scenarioId) ?? (await listScenarios()).find((x) => x.id === sheet.scenarioId);
          if (!base) throw new Error('The scenario behind this run could not be read, so its values cannot be carried into a new one.');
          set = base.values;
        } else {
          const report = s.report?.run.id === d.baseRunId ? s.report : await runReport(d.baseRunId);
          const keys = new Set(report.parameters?.specs.map((p) => p.key));
          set = report.run.inputs.filter((i) => keys.has(i.name) && i.quantity.origin && SET_BY.has(i.quantity.origin.kind)).map((i) => ({ key: i.name, quantity: i.quantity }));
        }
        const changed = new Set(d.changes.map((c) => c.key));
        const values: ScenarioValue[] = [
          ...set.filter((v) => !changed.has(v.key)),
          ...d.changes.map((c) => ({
            key: c.key,
            quantity: { value: c.value, unit: c.unit, origin: { kind: 'person-assumption' as const, by, at: c.at, note: c.note.trim() || note } },
          })),
        ];
        const scenario = await makeScenario({ title: d.title.trim() || draftTitle(d.changes), plant: sheet.plant, configuration: sheet.configuration, values, note, by });
        put({ scenarioId: scenario.id });
        const rep = await runScenario(scenario.id, by);
        put({ status: 'done', resultRunId: rep.run.id });
        if (get().project === project) await get().refreshLists();
      } catch (e) {
        put({ status: 'refused', problem: say(e) });
        if (get().project === project) void get().refreshLists();
      }
    },

    startCompare: async (baseRecord, otherRecord) => {
      const s = get();
      const project = s.project;
      if (!project || !s.recordId) return;
      // The runs drawer was open to choose from, so it is no part of the place to return to.
      const before = s.compare?.before ?? { recordId: s.recordId, view: viewNow(), past: s.past, basis: s.basis, drawer: s.drawer === 'runs' ? null : s.drawer };
      sheetCall?.abort();
      const mine = (sheetCall = new AbortController());
      set({ loading: true, problem: null });
      try {
        const [base, other] = await Promise.all([sheetOf(project, baseRecord), sheetOf(project, otherRecord)]);
        if (mine.signal.aborted || get().project !== project) return;
        const keepSel = s.sel && exists(other, s.sel) ? s.sel : null;
        set({
          ...LAID,
          compare: { base, other, baseReport: null, otherReport: null, showing: 'other', before, step: null, kept: null },
          sheet: other,
          recordId: otherRecord,
          report: null,
          loading: false,
          sel: keepSel,
          sideOpen: true,
          side: 'inspector',
          drawer: null,
          choosing: false,
        });
        const reports = await Promise.all([base.runId ? runReport(base.runId) : null, other.runId ? runReport(other.runId) : null]);
        // The pair may have been swapped while its reports were read.
        set((x) => {
          const c = x.compare;
          if (!c || ![base, other].includes(c.base) || ![base, other].includes(c.other)) return {};
          const [baseReport, otherReport] = c.base === base ? reports : [reports[1], reports[0]];
          return { compare: { ...c, baseReport, otherReport }, report: c.showing === 'base' ? baseReport : otherReport };
        });
      } catch (e) {
        if (!mine.signal.aborted && get().project === project) set({ loading: false, problem: say(e) });
      }
    },
    swapCompare: () =>
      set((s) => {
        const c = s.compare;
        return c ? { compare: { ...c, base: c.other, other: c.base, baseReport: c.otherReport, otherReport: c.baseReport, showing: c.showing === 'base' ? 'other' : 'base', kept: null } } : {};
      }),
    showSide: (which) =>
      set((s) => {
        const c = s.compare;
        if (!c || c.showing === which) return {};
        const sheet = which === 'base' ? c.base : c.other;
        return { compare: { ...c, showing: which }, sheet, recordId: sheet.recordId, report: which === 'base' ? c.baseReport : c.otherReport, ...NO_VALUE, probing: null, sel: realRef(s.sel) && !exists(sheet, s.sel) ? null : s.sel };
      }),
    exitCompare: async () => {
      const before = get().compare?.before;
      if (!before) return;
      const { recordId, view, past, basis, drawer } = before;
      await get().open(recordId, { view, sel: view.sel, value: view.value });
      if (get().sheet?.recordId === recordId && !get().compare) set({ past, basis, drawer });
    },
  };
});

useSheet.subscribe((s, was) => {
  if (s.project !== was.project || !s.project) return;
  keep(s);
  if (s.drafts !== was.drafts) keepDrafts(s.project, s.drafts, was.drafts);
});
if (typeof window !== 'undefined')
  window.addEventListener('storage', (e) => {
    const project = useSheet.getState().project;
    if (project && e.key === draftsKey(project)) useSheet.setState({ drafts: stored<Record<string, Draft>>(e.key) as Record<string, Draft> });
  });

let waiting: { project: string; run: () => void } | null = null;
/** Run something on a project's sheet: now when it is open, else as soon as it has opened. */
export function whenOpen(project: string, run: () => void) {
  waiting = { project, run };
  goOn(useSheet.getState());
}
function goOn(s: SheetState) {
  if (!waiting || s.project !== waiting.project || s.loading) return;
  const { run } = waiting;
  waiting = null;
  if (s.sheet) run();
}
useSheet.subscribe(goOn);

/** What the two runs were given differently, the baseline's value first. */
export function changedInputs(c: Comparison | null) {
  const { baseReport, otherReport } = c ?? {};
  if (!c || !baseReport || !otherReport) return [];
  const theirs = new Map((otherReport.parameters?.values ?? []).map((v) => [v.key, v]));
  const specs = new Map([...(baseReport.parameters?.specs ?? []), ...(otherReport.parameters?.specs ?? [])].map((p) => [p.key, p]));
  return (baseReport.parameters?.values ?? []).flatMap((v) => {
    const w = theirs.get(v.key);
    const spec = specs.get(v.key);
    if (!w || !spec || w.value === v.value) return [];
    return [{ key: v.key, target: parameterTarget(v.key, c.base), a: v.value, b: w.value, unit: spec.unit, spec, aOrigin: v.origin, bOrigin: w.origin }];
  });
}

export const draftTitle = (changes: Change[]) =>
  changes.length === 1 ? `${changes[0].label} changed` : `${changes[0].label} and ${changes.length - 1} more changed`;

export const draftOf = (s: SheetState): Draft | null => (s.sheet?.runId && s.drafts[s.sheet.runId]) || null;
