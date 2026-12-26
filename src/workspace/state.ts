// The sheet's own state: which record, which part of it, where the camera stands, what is selected, and the
// temporary things laid over the drawing (a trace, a probe, a walk, a comparison) with the drafts a person is making.
//
// Everything here belongs to one project. `enter` puts the project's own view back and drops the last project's whole,
// so a selection, a draft or an answer never crosses from one to another. The view and the drafts are this browser's
// (localStorage, an entry each a project): a view is a preference, and a draft is work nobody has run. What a person keeps
// (a pin, a scenario, a run, a comparison) is the service's. A draft whose run was asked for is waited for in its own
// project, open or closed, until the service says what became of it (`follow`).
import { create } from 'zustand';
import {
  listFlowsheets,
  listRuns,
  listScenarios,
  makeScenario,
  runReport,
  runScenario,
  scenarioRunState,
  type EngineRun,
  type RunReport,
  type ScenarioCreate,
  type ScenarioRunRead,
  type ScenarioValue,
  type SFFFlowsheet,
  type StudyScenario,
} from '@/lib/studies';
import { ServiceDown, ServiceRefused } from '@/lib/http';
import { getSheet, loopOf, parseRef, probe as askProbe, targetOf, traceValue, type FlowsheetSheet, type ProbeResult, type ValueTrace } from '@/lib/sheet';
import { useStore } from '@/store';
import type { Units } from './format';
import { areasAt, onLoop, realRef, type Walk } from './graph';
import { inListed, inputWords } from './inputs';
import type { Box } from './layout';
import { parameterTarget } from './lens';
import { besideOf } from './marks';
import { opensGrouped, type Scope } from './plan';

export interface Camera {
  x: number;
  y: number;
  k: number;
  /** The drawing was fitted whole when it was left, so it opens fitted to whatever room there is. */
  whole?: boolean;
  /** The drawing it was left over, by its size: a drawing set out for a window of another shape opens whole. */
  of?: string;
  /** Where the person had it before a panel that opened pushed it aside, while nobody has moved it since. */
  from?: { x: number; y: number; k: number };
  /** On the camera of a pin opened again, until the canvas has taken it: the part of the drawing it showed, null where the pin was kept before that was. */
  box?: Box | null;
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
  /** Whether the panel stood beside it. */
  panel: boolean;
  /** How to get back to it when it stands on another record or in a comparison (held.ts). */
  go?: () => void;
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
  /** The unit the sheet writes it in, where the parameter list leaves one out. */
  written?: string;
  /** What stands after a number that has no unit: “shells”, “of the tray spacing”. */
  noun?: string | null;
  /** The model that proposed the value, while it stands as proposed; a value a person set names no model. */
  estimate?: string | null;
}

/**
 * What a draft's `problem` says. `refused` and `failed`: how the calculation ended, in the service's words. `unknown`: an
 * answer was lost, and what became of the run is being looked for or no run of it is kept. `unreachable`: the service
 * does not answer. `note`: a plain remark.
 */
export type ProblemKind = 'refused' | 'failed' | 'unknown' | 'unreachable' | 'note';

/** What a draft's values were when a run of them finished, and the run. */
export type Ran = Pick<Draft, 'changes' | 'scenarioId' | 'resultRunId'>;

export interface Draft {
  baseRunId: string;
  baseRecordId: string;
  title: string;
  note: string;
  changes: Change[];
  past: Change[][];
  future: Change[][];
  /** `running` from the press until it is known what became of the run, whatever happens to the answer on the way, or the person stops waiting. */
  status: 'editing' | 'running' | 'refused' | 'done';
  problem: string | null;
  kind?: ProblemKind | null;
  /** An earlier page's word for a refusal that was a lost answer; `keptDrafts` reads it, and nothing writes it. */
  cut?: boolean;
  /** Kept as soon as the service names it: what became of the run is asked by it, after a reload too. */
  scenarioId: string | null;
  resultRunId: string | null;
  /** When its run was asked for, which tells one ask from the next. */
  startedAt?: string | null;
  /** The runs its earlier values finished as, so Undo and Redo back to those values lead to the run again. */
  ran?: Ran[];
}

export interface Comparison {
  base: FlowsheetSheet;
  other: FlowsheetSheet;
  baseReport: RunReport | null;
  otherReport: RunReport | null;
  showing: 'base' | 'other';
  /** Where the person stood before it. */
  before: { recordId: string; runId: string | null; view: View; cams: Record<string, Camera>; past: View[]; basis: FlowBasis; drawer: Drawer; side: Side; sideOpen: boolean };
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
  /** The plant that record is of, so a link to another of its runs keeps the place before the first is read. */
  of: string | null;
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
  typed: Record<string, Typed>;
  drafts: Record<string, Draft>;
  /** The baseline each record was last compared with. */
  compared: Record<string, string>;
}

/** Text in an input's field, in the units it was typed in. */
export interface Typed {
  value: string;
  note: string;
  in?: Units;
}

export interface SheetState extends Kept {
  project: string | null;
  sheet: FlowsheetSheet | null;
  report: RunReport | null;
  /** Why the run's report, and so its inputs, did not come back. */
  reportProblem: string | null;
  loading: boolean;
  /** What is on its way to the sheet, in words. The sheet that is up stays whole until it comes. */
  coming: string | null;
  /** It comes by a link, and the sheet that was up is off the screen meanwhile. */
  arriving: boolean;
  /** Why the record asked for is not shown, in words. */
  problem: string | null;
  /** The record a kept view named is gone from the project. */
  missing: string | null;
  /** What a link or a pin asked for that its record could not give, said until the person closes it or opens another. */
  astray: string | null;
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
  /** The numbered input of the open trace that the pointer or the focus is on, on the sheet or in the panel. */
  mark: number | null;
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

  /** Opens a project on what a person left open there, or on its newest run; with `to`, the record a link names is opened by whoever asks. */
  enter: (project: string, to?: string) => Promise<void>;
  /** Follows a link to a record. `live` says whether the page that followed it is still up. */
  arrive: (project: string, recordId: string, at?: { sel?: string | null; value?: string | null }, live?: () => boolean) => Promise<void>;
  leave: () => void;
  refreshLists: () => Promise<void>;
  /** True when the record came onto the sheet, and no later one was asked for meanwhile. It waits for `beside` too, the other run of a comparison to come. */
  open: (recordId: string, at?: { sel?: string | null; value?: string | null; view?: Partial<View>; beside?: string }) => Promise<boolean>;
  /** Stay on the sheet that is up: the record or the comparison on its way is asked for no more. False when none is. */
  callOff: () => boolean;
  set: (patch: Partial<SheetState>) => void;
  remember: () => void;
  back: () => void;
  goScope: (scope: Scope, opts?: { sel?: string | null; frame?: 'fit' | 'focus' | 'keep' }) => void;
  setCam: (cam: Camera) => void;
  /** Picking something puts an answered probe away unless `keepProbe` asks for it to stay; it answers a probe that waits for its second end. */
  select: (ref: string | null, opts?: { reveal?: boolean; keepProbe?: boolean }) => void;
  /** Take the person to an object: into its area when it stands closed, framed in its surroundings; one already drawn is only brought into sight unless `focus` asks for more. */
  /** Goes to a thing. `itself` shows the thing where one of its own values was open. */
  goTo: (ref: string, opts?: { keepProbe?: boolean; keepReview?: boolean; itself?: boolean; focus?: boolean }) => void;
  /** Ask for the report of the run on the sheet, which holds its inputs. */
  readReport: () => void;
  /** Open a value's trace. From an open trace this follows it: the trail grows, Previous view returns, and an open area gives way to the target's when the target is outside it. */
  investigate: (valueRef: string | null) => Promise<void>;
  /** Back along the trail to the value the open one was followed from. */
  traceBack: () => void;
  setTool: (tool: Tool) => void;
  probeFrom: (ref: string) => void;
  probeTo: (ref: string) => Promise<void>;
  clearProbe: () => void;
  escape: () => boolean;
  setTyped: (key: string, typed: Typed | null) => void;
  /** Put a value in the draft of the run on the sheet, as one step of its history. */
  startChange: (change: Omit<Change, 'at' | 'note'> & { note?: string }) => void;
  resetChange: (key: string) => void;
  /** Every input back to the baseline, as one step that Undo takes back. */
  resetAll: () => void;
  undo: () => void;
  redo: () => void;
  patchDraft: (patch: Partial<Pick<Draft, 'title' | 'note'>>) => void;
  discardDraft: () => void;
  /** Ask for the draft's run and wait until it is known what became of it. While it is out a second press asks nothing. */
  runDraft: () => Promise<void>;
  /** Look for the runs that drafts wait for and this page did not ask for: asked in another window, or before a reload. */
  followRuns: () => void;
  /** Give up waiting for the run; the draft can be changed and run again. */
  stopWaiting: () => void;
  /** Lays two records over one another, the second in sight unless `showing` says the first. It is done once both are up; their reports follow. */
  startCompare: (baseRecord: string, otherRecord: string, showing?: Comparison['showing']) => Promise<void>;
  swapCompare: () => void;
  showSide: (which: 'base' | 'other') => void;
  /** Back to the run and the place the comparison was started from. A draft whose run was compared has done its work and goes, unless the person goes back to it. */
  exitCompare: (opts?: { toDraft?: boolean }) => Promise<void>;
}

const FRESH: Kept = {
  recordId: null,
  of: null,
  scope: { area: null, grouped: true },
  cams: {},
  sel: null,
  value: null,
  lens: 'process',
  basis: 'massFlow',
  units: 'plant',
  drawer: null,
  // The drawing has the stage to itself until something is selected or asked.
  sideOpen: false,
  typed: {},
  drafts: {},
  compared: {},
};

const NO_VALUE = { value: null, trace: null, tracing: null, traceProblem: null, trail: [] as string[], mark: null };
const TABLE: Table = { find: '', sort: { id: 'massFlow', down: true }, here: true, top: 0, shown: null };

const LAID = {
  ...NO_VALUE,
  tool: 'pick' as Tool,
  region: [] as string[],
  hover: null,
  pointed: [] as string[],
  mark: null as number | null,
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
/** The drafts this browser keeps of a project. One an earlier page kept as cut off is a run asked for whose end is still to be found. */
const keptDrafts = (project: string): Record<string, Draft> =>
  Object.fromEntries(Object.entries(stored<Record<string, Draft>>(draftsKey(project))).map(([k, d]) => [k, d!.status === 'refused' && d!.cut ? { ...d!, ...NO_PROBLEM, status: 'running' as const, cut: false } : d!]));
function readKept(project: string): Kept {
  // A run asked for is looked for before anything is said of it. With no scenario to ask about, the draft goes back to
  // the person, unless this page is still asking for it.
  const drafts = Object.fromEntries(
    Object.entries(keptDrafts(project)).map(([k, d]) => [
      k,
      d.status !== 'running' || waits.has(waitOf(project, d)) ? d : d.scenarioId ? { ...d, ...NO_PROBLEM } : { ...d, status: 'editing' as const, problem: LEFT, kind: 'note' as const },
    ]),
  );
  return { ...FRESH, ...stored<Kept>(keyOf(project)), drafts };
}

let writing: ReturnType<typeof setTimeout> | null = null;
function keep(s: SheetState) {
  if (!s.project) return;
  const { project, units, sideOpen, typed, compare, compared } = s;
  // A comparison is laid over the place a person came from, and that place is what a reload returns to.
  const v = compare?.before.view;
  const place = compare
    ? { recordId: compare.before.recordId, of: s.of, scope: v!.scope, cams: compare.before.cams, sel: v!.sel, value: v!.value, lens: v!.lens, basis: compare.before.basis, drawer: compare.before.drawer }
    : { recordId: s.recordId, of: s.of, scope: s.scope, cams: s.cams, sel: s.sel, value: s.value, lens: s.lens, basis: s.basis, drawer: s.drawer };
  if (writing) clearTimeout(writing);
  writing = setTimeout(() => {
    writing = null;
    store(keyOf(project), { ...place, units, sideOpen, typed, compared } satisfies Omit<Kept, 'drafts'>);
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
export const SET_BY = new Set<string>(['person-assumption', 'model-estimate', 'measurement']);
const say = (e: unknown) => (e instanceof Error ? e.message : String(e));
const NO_PROBLEM = { problem: null, kind: null };
const SAME = 'The service gives the same run for the same values, so';
const LEFT = `The page was left as this run was being asked for. ${SAME} running it now is safe.`;
const STOPPED = `This page stopped waiting for the run. ${SAME} running the draft again is safe.`;
const LOST = 'The answer to this run was lost on the way, and the service is being asked what became of it.';
const SILENT = 'The service does not answer.';
const NONE = 'The service keeps no run of this draft and has none under way, so running it again is safe.';
/** A run that ends while the person is on another screen, or on another record's sheet, says so there; its own sheet shows it. */
function tell(project: string, baseRecordId: string, t: { kind: 'success' | 'warn'; text: string }) {
  if (typeof window === 'undefined' || useStore.getState().projectId !== project) return;
  const onSheet = /^#\/p\/[^/?]+\/?(\?|sheet|$)/.test(window.location.hash);
  if (onSheet && useSheet.getState().sheet?.recordId === baseRecordId) return;
  useStore.getState().toast({ ...t, href: `/sheet/${baseRecordId}`, hrefLabel: 'Open its sheet' });
}
export const scopeKey = (s: Scope) => (s.loop ? `loop:${s.loop}` : s.area !== null ? `area:${s.area}` : s.grouped ? 'plant:grouped' : 'plant:open');

/** The runs this page waits for, each by its project, the run it starts from and the moment it was asked for. */
const waits = new Set<string>();
const waitOf = (project: string, d: Draft) => `${project}/${d.baseRunId}/${d.startedAt}`;
/** How often the service is asked what became of a run, how long it has to answer, and the longest pause while it answers nothing. */
const LOOK_MS = 2000;
const ANSWER_MS = 10_000;
const PAUSE_MS = 8000;
/** Making a scenario waits for the worker, which may have to start first and to finish another run. A draft that has waited this long for its scenario, asked for in another window, was left. */
const NAMED_MS = 300_000;
/** How often the service has to say that it has no run of the draft before it is believed: with the run's own answer lost, and with it out still. */
const HEARD = { lost: 2, out: 5 };
const after = (ms: number) => new Promise<undefined>((go) => setTimeout(go, ms));
/** A page on its way out has its calls cut off, which says nothing of the service: the next page looks for the run. */
let leaving = false;
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', () => {
    leaving = true;
    // Still here a moment later: the person stayed.
    setTimeout(() => (leaving = false), 3000);
  });
  window.addEventListener('pagehide', () => (leaving = true));
  window.addEventListener('pageshow', () => (leaving = false));
}

/** Nothing is on its way to the sheet. */
const STILL = { loading: false, coming: null, arriving: false };
/** The plant a sheet is of, with its configuration. */
const plantOf = (sheet: FlowsheetSheet): string | null => (sheet.plant === null ? null : `${sheet.plant}/${sheet.configuration ?? ''}`);
/** A record in a few words, before it has been read: a run by its id, which its record is named after, and a file by its title. */
export const recordName = ({ records }: SheetState, recordId: string): string =>
  recordId.startsWith('run-') ? runName(recordId.slice(4)) : (records?.find((r) => r.id === recordId)?.title ?? 'the file');

/** A record that did not come, by its name, with the service's words. */
const unopened = (what: string | null, e: unknown) => `${(what ?? 'the record').replace(/^./, (c) => c.toUpperCase())} did not open. ${say(e)}`;

/** What a person asked of a sheet that is still opening. */
let waiting: { project: string; run: () => void } | null = null;
let sheetCall: AbortController | null = null;
let traceCall: AbortController | null = null;
let probeCall: AbortController | null = null;

/** What was asked of the service, and its answer once that has come. */
interface Asked<T> {
  coming: Promise<T>;
  answer: T | null;
}
/** A kept record, a run and what is worked out from them never change, so each is read once and is there at the next look. */
const held = new Map<string, Asked<unknown>>();
function once<T>(k: string, read: () => Promise<T>): Asked<T> {
  let a = held.get(k) as Asked<T> | undefined;
  if (!a) {
    const mine: Asked<T> = (a = { coming: read(), answer: null });
    mine.coming.then(
      (answer) => (mine.answer = answer),
      () => held.delete(k),
    );
    held.set(k, a);
  }
  return a;
}
export const sheetOf = (project: string, recordId: string): Promise<FlowsheetSheet> => once(`${project}/sheet/${recordId}`, () => getSheet(recordId)).coming;
const traceOf = (project: string, recordId: string, ref: string) => once(`${project}/trace/${recordId}/${ref}`, () => traceValue(recordId, ref));
const reportOf = (project: string, runId: string) => once(`${project}/run/${runId}`, () => runReport(runId, undefined, project));

export const exists = (sheet: FlowsheetSheet, ref: string | null): boolean => {
  const p = ref ? parseRef(ref) : null;
  if (!p) return false;
  if (p.kind === 'unit') return sheet.units.some((u) => u.id === p.id);
  if (p.kind === 'stream') return sheet.streams.some((s) => s.key === p.id);
  if (p.kind === 'area') return sheet.areas.some((a) => a.id === p.id);
  if (p.kind === 'loop') return !!loopOf(sheet, p.id);
  return sheet.results.some((r) => r.ref === ref);
};

/** What a project opens on: the newest run with a drawing, else the newest record of any origin. */
const firstRecord = ({ runs, records }: SheetState): string | undefined =>
  (runs ?? []).map((r) => r.sff?.recordId).find((r) => !!r && !!records?.some((x) => x.id === r)) ?? records?.[0]?.id;

const isEnd = (ref: string | null): ref is string => !!ref && /^(unit|stream|loop):/.test(ref);

export const useSheet = create<SheetState>((set, get) => {
  const viewNow = (): View => {
    const { scope, cams, sel, value, lens, trail, sideOpen: panel, probing: p } = get();
    return { scope, cam: cams[scopeKey(scope)] ?? null, sel, value, lens, trail, probe: p?.b ? { a: p.a, b: p.b } : null, panel };
  };
  /** What picking `ref` leaves: the last thing's value and trace go, and so does an answered probe. */
  const land = (s: SheetState, ref: string | null, keepProbe?: boolean, keepReview?: boolean): Partial<SheetState> => ({
    ...(s.sel === ref ? {} : { ...NO_VALUE, sel: ref, editing: null, region: [] }),
    ...(s.probing?.b && !keepProbe ? { probing: null } : {}),
    // What a person goes to is what the panel shows; a draft under review waits behind its button.
    ...(ref ? { sideOpen: true, ...(keepReview ? {} : { reviewing: false }) } : {}),
  });
  const askFor = (frame: 'fit' | 'focus' | 'reveal', refs: string[] = []) => set((s) => ({ ask: { n: s.ask.n + 1, frame, refs } }));
  /** A probe with one end takes the next unit or stream a person goes to. */
  const answers = (s: SheetState, ref: string | null): ref is string => !!s.probing && s.probing.b === null && isEnd(ref) && ref !== targetOf(s.probing.a);
  /** Opens a value's trace and the panel with it. One that is put back leaves the panel as the person has it. */
  const openValue = async (ref: string, trail: string[], putBack = false) => {
    traceCall?.abort();
    const { sheet, project } = get();
    if (!sheet || !project) return;
    const mine = (traceCall = new AbortController());
    const { coming, answer } = traceOf(project, sheet.recordId, ref);
    set((s) => ({ value: ref, trail, tracing: answer ? null : ref, traceProblem: null, trace: answer ?? (s.trace?.ref === ref ? s.trace : null), probing: null, walk: null, sideOpen: s.sideOpen || !putBack, ...(putBack ? {} : { reviewing: false }), sel: targetOf(ref) }));
    if (answer) return;
    // An answer is taken while its own question still stands on its own record.
    const put = (patch: Partial<SheetState>) => {
      const s = get();
      if (!mine.signal.aborted && s.value === ref && s.sheet?.recordId === sheet.recordId) set({ tracing: null, ...patch });
    };
    try {
      put({ trace: await coming });
    } catch (e) {
      put({ traceProblem: say(e) });
    }
  };
  /** What a project opens on with no link to follow: the record a person left open there, at its place, or the newest. */
  const openOwn = async () => {
    const { records, recordId, sel, value, scope, lens } = get();
    const first = recordId ? null : firstRecord(get());
    if (records && recordId && records.some((r) => r.id === recordId)) await get().open(recordId, { sel, value, view: { scope, lens } });
    else if (first) {
      set({ cams: {} });
      await get().open(first);
    } else set({ ...STILL, ...(records && recordId ? { missing: recordId, recordId: null } : {}) });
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
  /**
   * The one way from a draft whose run was asked for to what became of it, in the draft's own project whichever one is
   * open, for as long as the draft waits for that ask. The run's own answer counts after that too, while the draft
   * names the scenario that ran.
   *
   * A press makes the scenario and asks for its run, once. The answer can be lost with the run under way or kept, so
   * whatever comes of it the service is asked what became of this scenario before anything is said (`scenarioRunState`,
   * which a run of another scenario never answers). A page that finds a run asked for in another window, or before it
   * was loaded, looks alone.
   */
  const follow = async (project: string, runId: string, press?: Press) => {
    const open = () => get().project === project;
    // The page holds the open project's drafts, and the browser keeps every other's.
    const read = () => (open() ? get().drafts : stored<Record<string, Draft>>(draftsKey(project)))[runId];
    const asked = read();
    if (asked?.status !== 'running' || waits.has(waitOf(project, asked))) return;
    /** The draft while it waits for this ask; `late`, after the wait as well, for as long as it names the scenario that ran. */
    const mine = (late = false) => {
      const d = read();
      if (!d || d.startedAt !== asked.startedAt) return null;
      return d.status === 'running' || (late && !!d.scenarioId && d.status !== 'done') ? d : null;
    };
    const put = (patch: Partial<Draft>, late = false) => {
      const d = mine(late);
      if (d && open()) putDraft(runId, { ...d, ...patch });
      else if (d) keepDrafts(project, { [runId]: { ...d, ...patch } }, {});
      return d;
    };
    // The run's own answer while it is out: how it says the wait ends, or null once it is lost.
    let reply = null as Promise<Ending | null> | null;

    /** One look. A press's first makes the scenario and asks for its run; every other asks what became of it. */
    const look = async (d: Draft): Promise<Ending | null> => {
      if (d.scenarioId) {
        const { state, ...rest } = await scenarioRunState(d.scenarioId, AbortSignal.timeout(ANSWER_MS), project);
        return state === 'running' ? null : { state, ...rest };
      }
      if (!press) return Date.now() - Date.parse(d.startedAt ?? '') < NAMED_MS ? null : { state: 'note', words: LEFT };
      const { id } = await makeScenario(await scenarioOf(project, d, press), project);
      if (put({ scenarioId: id }))
        reply = runScenario(id, press.by, project).then(
          (r): Ending => ({ state: 'done', runId: r.run.id }),
          (e): Ending | null => (e instanceof ServiceRefused && e.status === 422 ? { state: 'refused', words: e.message } : null),
        );
      return null;
    };
    /** What a look that failed leaves known: how the wait ends, or null when it goes on and the draft says why. */
    const unheard = (e: unknown, sid: string | null): Ending | null => {
      const down = e instanceof ServiceDown ? e.kind : null;
      const words = e instanceof ServiceDown ? `${down === 'silent' ? SILENT : e.message} ${e.remedy}` : say(e);
      // The scenario was refused, or the service could not make it, or this page could not.
      if (!sid && down !== 'silent' && down !== 'lost') return { state: e instanceof ServiceRefused && e.status < 500 ? 'refused' : e instanceof ServiceRefused || down ? 'failed' : 'note', words };
      // A project that holds no such scenario keeps no run of it.
      if (e instanceof ServiceRefused && e.status === 404 && e.message.includes(sid!)) return { state: 'none' };
      // While the run's own answer may still come, one look that went unanswered is no news of it.
      if (!leaving && (down === 'silent' || !reply)) put(down === 'silent' ? { problem: words, kind: 'unreachable' } : { problem: down === 'lost' ? LOST : words, kind: 'unknown' });
      return null;
    };
    /** What the wait came to. How a run ended is the draft's after the wait too, and the list of runs has it either way. */
    const end = async ({ state, runId: kept = null, words }: Ending) => {
      if (state === 'done') {
        // The list comes first, so the result has its name and its drawing when the draft says it is done. Its answer may be lost too.
        for (let n = 0; n < 3 && open(); n += 1) {
          if (n) await after(LOOK_MS);
          await Promise.race([get().refreshLists(), after(ANSWER_MS)]);
          if (!get().listProblem) break;
        }
        const d = put({ ...NO_PROBLEM, status: 'done', resultRunId: kept }, true);
        if (d) tell(project, d.baseRecordId, { kind: 'success', text: `The alternative finished: ${d.title.trim() || draftTitle(d.changes)}.` });
        return;
      }
      const ran = state === 'refused' || state === 'failed';
      const said = words || (ran ? 'The service gave no reason.' : NONE);
      const d = put(ran ? { status: 'refused', problem: said, kind: state } : { status: 'editing', problem: said, kind: state === 'none' ? 'unknown' : 'note' }, ran);
      if (d) tell(project, d.baseRecordId, { kind: 'warn', text: state === 'refused' ? 'The draft’s values were refused. They are kept, with the reason.' : state === 'failed' ? 'The draft’s run failed. Your proposed values are kept, with the reason.' : said });
      if (ran && open()) void get().refreshLists();
    };

    const wait = waitOf(project, asked);
    waits.add(wait);
    let none = 0;
    let pause = LOOK_MS;
    try {
      for (let d = mine(); d; d = mine()) {
        let ending: Ending | null;
        try {
          ending = await look(d);
          pause = LOOK_MS;
          // With the answer lost and no run heard of, the draft is still looking for one; anything else the service says settles what was said before.
          if (ending?.state === 'none' && !reply) put({ problem: LOST, kind: 'unknown' });
          else if (d.problem) put(NO_PROBLEM);
        } catch (e) {
          ending = unheard(e, d.scenarioId);
          pause = Math.min(pause * 1.5, PAUSE_MS);
        }
        // A kept run is believed at once, and an ending with none kept once the run's own answer is lost: until then it may
        // be an earlier ask's. That there is no run at all is heard more than once, since the ask may still be on its way.
        none = ending?.state === 'none' ? none + 1 : 0;
        if (ending && (ending.runId || (none ? none >= (reply ? HEARD.out : HEARD.lost) : !reply))) {
          if (ending.runId) reply = null;
          return await end(ending);
        }
        const answer = await Promise.race([...(reply ? [reply] : []), after(pause)]);
        if (answer === undefined) continue;
        reply = null;
        if (answer) return await end(answer);
        none = 0;
      }
    } finally {
      waits.delete(wait);
      // The run's own answer can be out when the wait is over: the person stopped it, or the service had no run yet. It counts when it comes.
      void reply?.then((answer) => answer && end(answer));
    }
  };
  /** The draft with these values in place of its own: finished again where they are values a run finished with, and in work otherwise. */
  const holding = (d: Draft, changes: Change[]): Draft => {
    const ran = d.status === 'done' ? [...(d.ran ?? []).slice(-20), { changes: d.changes, scenarioId: d.scenarioId, resultRunId: d.resultRunId }] : d.ran;
    const again = ran?.find((r) => JSON.stringify(r.changes) === JSON.stringify(changes));
    return { ...d, changes, ran, ...NO_PROBLEM, status: again ? 'done' : 'editing', scenarioId: again?.scenarioId ?? null, resultRunId: again?.resultRunId ?? null };
  };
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
      ...holding(d, next(d.changes)),
      past: [...d.past.slice(-60), d.changes],
      future: [],
    });
  };

  return {
    ...FRESH,
    ...LAID,
    project: null,
    sheet: null,
    report: null,
    reportProblem: null,
    ...STILL,
    problem: null,
    missing: null,
    astray: null,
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

    enter: async (project, to) => {
      if (get().project === project) {
        // With nothing on the sheet the project is read again first: a run or an import may have brought a drawing since.
        const nothing = !to && !get().sheet && !get().loading;
        if (nothing) set({ loading: true });
        await get().refreshLists();
        if (nothing && get().project === project && !get().sheet) await openOwn();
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
        reportProblem: null,
        ...STILL,
        loading: true,
        problem: null,
        missing: null,
        astray: null,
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
        sideOpen: kept.sideOpen && (kept.sel ?? kept.value) !== null,
      });
      get().followRuns();
      await get().refreshLists();
      if (!to && get().project === project && !get().sheet) await openOwn();
    },

    arrive: async (project, recordId, at, live = () => true) => {
      // The record is asked for at once, with the project's lists behind it: the link says which one is wanted, and once
      // its drawing is up a person may be choosing on it before they answer.
      const entered = get().enter(project, recordId);
      const opened = get().open(recordId, at);
      set({ arriving: true });
      if (await opened) return;
      const { sheet, loading, missing, problem } = get();
      if (get().project !== project || sheet || loading) return;
      // Nothing is up to fall back on, so the project opens as it would have, with what became of the link said over it.
      set({ loading: true });
      await entered;
      if (!live() || get().project !== project) return;
      await openOwn();
      if (get().project === project) set({ missing, problem });
    },

    leave: () => set({ hover: null, pointed: [], mark: null }),

    refreshLists: async () => {
      const project = get().project;
      try {
        const [runs, records, scenarios] = await Promise.all([listRuns(undefined, undefined, project), listFlowsheets(undefined, project), listScenarios(undefined, project)]);
        if (get().project === project) set({ runs, records, scenarios, listProblem: null });
      } catch (e) {
        if (get().project === project) set({ listProblem: say(e) });
      }
    },

    open: async (recordId, at) => {
      const project = get().project;
      if (!project) return false;
      sheetCall?.abort();
      const mine = (sheetCall = new AbortController());
      set({ ...STILL, loading: true, coming: recordName(get(), recordId), problem: null });
      try {
        const [sheet] = await Promise.all([sheetOf(project, recordId), at?.beside && sheetOf(project, at.beside).catch(() => null)]);
        if (mine.signal.aborted || get().project !== project) return false;
        traceCall?.abort();
        probeCall?.abort();
        const s = get();
        const of = plantOf(sheet);
        // Another run of the same plant keeps the place, the lens and the selection; another plant starts at its overview.
        const same = s.sheet ? of !== null && plantOf(s.sheet) === of : s.recordId === recordId || (of !== null && s.of === of);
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
          reportProblem: null,
          recordId,
          of,
          compare: null,
          missing: null,
          astray: null,
          ...STILL,
          scope: { ...scope, area, loop: loopOf(sheet, scope.loop)?.id ?? null },
          lens: at?.view?.lens ?? s.lens,
          cams: same || resumed ? s.cams : {},
          past: same ? s.past : [],
          sel,
        });
        if (at?.view?.cam) get().setCam(at.view.cam);
        if (value) void openValue(value, [], resumed);
        get().readReport();
        return true;
      } catch (e) {
        if (mine.signal.aborted || get().project !== project) return false;
        if (e instanceof ServiceRefused && e.status === 404) set((s) => ({ ...STILL, missing: recordId, ...(s.sheet || s.recordId !== recordId ? {} : { recordId: null }) }));
        else set({ ...STILL, problem: unopened(recordName(get(), recordId), e) });
        return false;
      }
    },

    callOff: () => {
      const { loading, sheet } = get();
      if (!loading || !sheet) return false;
      sheetCall?.abort();
      waiting = null;
      set(STILL);
      return true;
    },

    readReport: () => {
      const { project, sheet } = get();
      set({ reportProblem: null });
      if (!project || !sheet?.runId) return;
      const here = () => get().sheet?.recordId === sheet.recordId && !get().compare;
      const { coming, answer } = reportOf(project, sheet.runId);
      if (answer) set({ report: answer });
      else
        coming
          .then((report) => here() && set({ report }))
          .catch((e) => here() && set({ reportProblem: say(e) }));
    },

    set: (patch) => set(patch),

    remember: () =>
      set((s) => {
        const v = viewNow();
        const last = s.past[s.past.length - 1];
        return last && !last.go && JSON.stringify(last) === JSON.stringify(v) ? {} : { past: [...s.past.slice(-40), v] };
      }),

    back: () => {
      const s = get();
      const v = s.past[s.past.length - 1];
      const sheet = s.sheet;
      if (!v || !sheet) return;
      if (v.go) {
        set({ past: s.past.slice(0, -1) });
        v.go();
        return;
      }
      set({
        ...NO_VALUE,
        past: s.past.slice(0, -1),
        scope: v.scope,
        cams: v.cam ? { ...s.cams, [scopeKey(v.scope)]: v.cam } : s.cams,
        sel: exists(sheet, v.sel) || (v.sel && !realRef(v.sel)) ? v.sel : null,
        lens: v.lens,
        walk: null,
        probing: null,
        sideOpen: v.panel ?? s.sideOpen,
        tool: s.tool === 'probe' ? 'pick' : s.tool,
        pointed: [],
        region: [],
        editing: null,
      });
      const here = (ref: string) => targetOf(ref) === null || exists(sheet, targetOf(ref));
      // A probe asked from an open value stands over it again.
      if (v.value && here(v.value)) void openValue(v.value, v.trail, true);
      if (v.probe && here(v.probe.a) && here(v.probe.b)) {
        get().probeFrom(v.probe.a);
        void get().probeTo(v.probe.b);
      }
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
      // A branch that only the other run of a comparison has is looked at on that run, where the loop holds it.
      const beside = besideOf(s.compare);
      if (sheet && beside && s.scope.loop && !onLoop(sheet, s.scope.loop, target) && onLoop(beside, s.scope.loop, target)) {
        get().showSide(s.compare!.showing === 'base' ? 'other' : 'base');
        return get().goTo(ref, opts);
      }
      if (!sheet || !p || !exists(sheet, target)) return;
      const homes = areasAt(sheet, target);
      const { area, grouped, loop } = s.scope;
      const drawn = loop || p.kind === 'loop' ? onLoop(sheet, loop, target) : p.kind === 'area' ? area === null : area !== null ? homes.includes(area) : !grouped || (homes.length === 2 && homes[0] !== homes[1]);
      get().remember();
      set({ scope: drawn ? s.scope : { area: p.kind === 'area' || p.kind === 'loop' ? null : (homes[0] ?? null), grouped, loop: p.kind === 'loop' ? p.id : null }, ...land(s, target, opts?.keepProbe, opts?.keepReview), ...(opts?.itself ? NO_VALUE : {}) });
      // On the whole plant with every unit open a unit is small, so going to it frames it.
      askFor(opts?.focus || !drawn || (area === null && !grouped && !loop) ? 'focus' : 'reveal', [target]);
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
      const at = s.scope;
      if (s.value && homes.length && (at.loop ? !onLoop(s.sheet, at.loop, target!) : at.area !== null && !homes.includes(at.area))) {
        set({ scope: { area: homes[0], grouped: at.grouped } });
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

    probeFrom: (ref) => set({ tool: 'probe', hover: null, walk: null, side: 'inspector', sideOpen: true, probing: { a: ref, b: null, result: null, problem: null } }),

    probeTo: async (ref) => {
      const s = get();
      if (!s.probing || !s.sheet) return;
      probeCall?.abort();
      const mine = (probeCall = new AbortController());
      const a = s.probing.a;
      // What was open elsewhere is a step back away: the drawing holds the question's own two ends.
      const ends = [targetOf(a), targetOf(ref)];
      if (s.sel && !ends.includes(s.sel)) {
        s.remember();
        set({ sel: ends[0], ...NO_VALUE });
      }
      set({ pathShown: 0, hover: null, probing: { a, b: ref, result: null, problem: null }, tool: 'pick', sideOpen: true, side: 'inspector' });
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
      // An input's editor stands in the review, so it closes first.
      if (s.editing) set({ editing: null });
      else if (s.reviewing) set({ reviewing: false });
      else if (s.probing || s.tool === 'probe') get().clearProbe();
      else if (s.tool !== 'pick') set({ tool: 'pick' });
      else if (s.walk) set({ walk: null });
      else if (s.region.length) set({ region: [] });
      else if (s.value) void get().investigate(null);
      else if (s.drawer) set({ drawer: null, choosing: false });
      else if (s.sel) set({ sel: null });
      else if (s.sideOpen) set({ sideOpen: false });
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
    resetAll: () => {
      if (draftNow()?.changes.length) changeDraft(() => []);
    },
    undo: () => {
      const d = draftNow();
      if (!d || !d.past.length || d.status === 'running') return;
      putDraft(d.baseRunId, { ...holding(d, d.past[d.past.length - 1]), past: d.past.slice(0, -1), future: [d.changes, ...d.future] });
      if (d.status === 'done') useStore.getState().toast({ kind: 'info', text: `The last change is undone. ${runName(d.resultRunId).replace(/^r/, 'R')} is kept under Runs, and Redo brings the draft back to it.` });
    },
    redo: () => {
      const d = draftNow();
      if (!d || !d.future.length || d.status === 'running') return;
      putDraft(d.baseRunId, { ...holding(d, d.future[0]), past: [...d.past, d.changes], future: d.future.slice(1) });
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
      const { project, sheet, report, scenarios } = get();
      const d = draftNow();
      const by = useStore.getState().reviewer.trim();
      if (!d || !sheet?.plant || !project || d.status === 'running' || !d.changes.length || !by) return;
      putDraft(d.baseRunId, { ...d, ...NO_PROBLEM, status: 'running', startedAt: new Date().toISOString(), scenarioId: null, resultRunId: null });
      await follow(project, d.baseRunId, { by, sheet, report: report?.run.id === d.baseRunId ? report : null, scenarios });
    },
    followRuns: () => {
      const { project, drafts } = get();
      if (project) for (const [k, d] of Object.entries(drafts)) if (d.status === 'running') void follow(project, k);
    },
    stopWaiting: () => {
      const d = draftNow();
      if (d?.status === 'running') putDraft(d.baseRunId, { ...d, status: 'editing', problem: STOPPED, kind: 'note' });
    },

    startCompare: async (baseRecord, otherRecord, showing = 'other') => {
      const { project, recordId } = get();
      if (!project || !recordId) return;
      sheetCall?.abort();
      const mine = (sheetCall = new AbortController());
      const failed = (e: unknown) => {
        if (!mine.signal.aborted && get().project === project) set({ ...STILL, problem: unopened(both, e) });
      };
      const both = `${recordName(get(), otherRecord)} beside ${recordName(get(), baseRecord)}`;
      set({ ...STILL, loading: true, coming: both, problem: null });
      try {
        const [base, other] = await Promise.all([sheetOf(project, baseRecord), sheetOf(project, otherRecord)]);
        if (mine.signal.aborted || get().project !== project) return;
        const sheet = showing === 'base' ? base : other;
        // The place to return to is the one a person has as the two come up: they may have moved and picked meanwhile.
        const s = get();
        const { sel } = s;
        const reports = [base, other].map((x) => (x.runId ? reportOf(project, x.runId) : null));
        const [baseReport, otherReport] = reports.map((r) => r?.answer ?? null);
        // The runs drawer was open to choose from, so it is no part of that place.
        const choosing = s.drawer === 'runs';
        const key = scopeKey(s.scope);
        const cam = s.cams[key];
        const cams = choosing && cam?.from ? { ...s.cams, [key]: { ...cam, ...cam.from, from: undefined } } : s.cams;
        const before = s.compare?.before ?? { recordId: s.recordId!, runId: s.sheet?.runId ?? null, view: { ...viewNow(), cam: cams[key] ?? null }, cams, past: s.past, basis: s.basis, drawer: choosing ? null : s.drawer, side: s.side, sideOpen: s.sideOpen };
        set({
          ...LAID,
          compared: { ...s.compared, [otherRecord]: baseRecord },
          compare: { base, other, baseReport, otherReport, showing, before, step: null, kept: null },
          sheet,
          recordId: sheet.recordId,
          report: showing === 'base' ? baseReport : otherReport,
          reportProblem: null,
          ...STILL,
          sel: exists(sheet, sel) ? sel : null,
          sideOpen: true,
          side: 'inspector',
          drawer: null,
          choosing: false,
        });
        // The two records are up, and their reports are read behind them.
        void Promise.all(reports.map((r) => r?.coming ?? null))
          .then((reports) =>
            // The pair may have been swapped while its reports were read.
            set((x) => {
              const c = x.compare;
              if (!c || ![base, other].includes(c.base) || ![base, other].includes(c.other)) return {};
              const [baseReport, otherReport] = c.base === base ? reports : [reports[1], reports[0]];
              return { compare: { ...c, baseReport, otherReport }, report: c.showing === 'base' ? baseReport : otherReport };
            }),
          )
          .catch(failed);
      } catch (e) {
        failed(e);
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
    exitCompare: async (opts) => {
      const c = get().compare;
      if (!c) return;
      const { recordId, runId, view, cams, past, basis, drawer, side, sideOpen } = c.before;
      set({ cams });
      await get().open(recordId, { view, sel: view.sel });
      if (get().sheet?.recordId !== recordId || get().compare) return;
      const d = runId ? get().drafts[runId] : undefined;
      if (d?.status === 'done' && [c.base.runId, c.other.runId].includes(d.resultRunId) && !opts?.toDraft) putDraft(runId!, null);
      if (view.probe) {
        get().probeFrom(view.probe.a);
        void get().probeTo(view.probe.b);
      } else if (view.value) void openValue(view.value, view.trail);
      set({ past, basis, drawer, ...(opts?.toDraft ? { side: 'inspector', sideOpen: true, reviewing: true } : { side, sideOpen }) });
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
    const { project, drafts: was, followRuns, refreshLists } = useSheet.getState();
    if (!project || e.key !== draftsKey(project)) return;
    const drafts = keptDrafts(project);
    useSheet.setState({ drafts });
    followRuns();
    // A run that another window waited for is done here too, and this window's list has yet to hold it.
    if (Object.entries(drafts).some(([k, d]) => d.status === 'done' && was[k]?.status !== 'done')) void refreshLists();
  });

/** A project's sheet is on its way to the screen: nothing of it can be found or acted on yet. */
export const isOpening = (s: SheetState, project: string) => s.project !== project || s.arriving || (s.loading && !s.sheet);

/** Run something on a project's sheet: now when it is on the screen, else as soon as it has opened there. */
export function whenOpen(project: string, run: () => void) {
  waiting = { project, run };
  goOn();
}
function goOn() {
  const s = useSheet.getState();
  if (!waiting || isOpening(s, waiting.project)) return;
  const { run } = waiting;
  waiting = null;
  if (s.sheet) run();
}
// The sheet is laid out whole before anything goes on from it.
useSheet.subscribe(() => waiting && queueMicrotask(goOn));

/** What the two runs were given differently, the baseline's value first. */
export function changedInputs(c: Comparison | null) {
  const { baseReport, otherReport } = c ?? {};
  // Two plants have inputs of their own, and a key both use belongs to other equipment in each.
  if (!c || !baseReport || !otherReport || c.base.plant !== c.other.plant) return [];
  const theirs = new Map((otherReport.parameters?.values ?? []).map((v) => [v.key, v]));
  const specs = new Map([...(baseReport.parameters?.specs ?? []), ...(otherReport.parameters?.specs ?? [])].map((p) => [p.key, p]));
  return (baseReport.parameters?.values ?? []).flatMap((v) => {
    const w = theirs.get(v.key);
    const spec = specs.get(v.key);
    if (!w || !spec || w.value === v.value) return [];
    return [{ key: v.key, target: parameterTarget(v.key, c.base), a: v.value, b: w.value, unit: spec.unit, spec, aOrigin: v.origin, bOrigin: w.origin }];
  });
}

/** The name a draft goes by until a person gives it one: what it changes and to what, so runs of one input tell themselves apart. */
export const draftTitle = (changes: Change[], units: Units = 'plant') =>
  `${changes.slice(0, 2).map((c) => `${c.label} ${inputWords(c.value, c, units)}`).join(', ')}${changes.length > 2 ? ` and ${changes.length - 2} more` : ''}`.slice(0, 200);

export const draftOf = (s: SheetState): Draft | null => (s.sheet?.runId && s.drafts[s.sheet.runId]) || null;

/** How the wait for a run ends: as the service says of it (`scenarioRunState`), or with a remark of this page's own. */
interface Ending {
  state: Exclude<ScenarioRunRead['state'], 'running'> | 'note';
  runId?: string | null;
  words?: string | null;
}

/** What the page holds as a person presses Run: who asks, and the run the draft starts from. */
interface Press {
  by: string;
  sheet: FlowsheetSheet;
  report: RunReport | null;
  scenarios: StudyScenario[] | null;
}

/** The scenario a draft asks for. Each change holds the moment it was made, so the same draft is the same scenario however often it is made. */
async function scenarioOf(project: string, d: Draft, { by, sheet, ...held }: Press): Promise<ScenarioCreate> {
  const note = d.note.trim() || null;
  // A scenario's values lie over the package's own, so what the baseline set goes in with the draft's changes.
  const report = held.report ?? (await reportOf(project, d.baseRunId).coming);
  let set: ScenarioValue[];
  if (sheet.scenarioId) {
    const base = held.scenarios?.find((x) => x.id === sheet.scenarioId) ?? (await listScenarios(undefined, project)).find((x) => x.id === sheet.scenarioId);
    if (!base) throw new Error('The scenario behind this run could not be read, so its values cannot be carried into a new one.');
    set = base.values;
  } else {
    const keys = new Set(report.parameters?.specs.map((p) => p.key));
    set = report.run.inputs.filter((i) => keys.has(i.name) && i.quantity.origin && SET_BY.has(i.quantity.origin.kind)).map((i) => ({ key: i.name, quantity: i.quantity }));
  }
  const changed = new Set(d.changes.map((c) => c.key));
  const values: ScenarioValue[] = [
    ...set.filter((v) => !changed.has(v.key)),
    ...d.changes.map((c) => ({
      key: c.key,
      quantity: { value: c.value, unit: c.unit, origin: { kind: c.estimate ? ('model-estimate' as const) : ('person-assumption' as const), by: c.estimate || by, at: c.at, note: c.note.trim() || note } },
    })),
  ].map((v) => inListed(v, report));
  return { title: d.title.trim() || draftTitle(d.changes), plant: sheet.plant!, configuration: sheet.configuration, values, note, by };
}

/** Where the run on the sheet stands on the way to an alternative. `fixed`: a record with no model to run. */
export type Stage = 'none' | 'fixed' | 'draft' | 'running' | 'refused' | 'done' | 'compare';
export function stageOf(s: SheetState): Stage {
  if (s.compare) return 'compare';
  if (!s.sheet) return 'none';
  if (!s.sheet.runnable) return 'fixed';
  const d = draftOf(s);
  return !d || (d.status === 'editing' && !d.changes.length) ? 'none' : d.status === 'editing' ? 'draft' : d.status;
}

/** Values the engine refused are refused again. A run that failed, and a scenario the service would not make, may go through at the next press. */
export const isFinal = (d: Draft) => d.status === 'refused' && d.kind !== 'failed' && !!d.scenarioId;

/** A run by the first six of its id, as every place on the sheet writes it. */
export const runName = (runId: string | null | undefined) => (runId ? `run ${runId.slice(0, 6)}` : 'the record');

/** The sheet's one next step: into a draft, on to its result, or back to the run a comparison started from. A record with no model has none here. */
export function nextStep() {
  const s = useSheet.getState();
  const stage = stageOf(s);
  if (stage === 'compare') return void s.exitCompare();
  const result = stage === 'done' ? s.runs?.find((r) => r.id === draftOf(s)!.resultRunId)?.sff?.recordId : null;
  if (result) return void s.startCompare(s.sheet!.recordId, result);
  s.set({ reviewing: true, sideOpen: true, side: 'inspector' });
}
