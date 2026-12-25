// The result a person holds in sight while they go on looking: one a project, kept in this browser.
//
// What is held is a copy of what was read: the quantity in words, the value and its unit as they stood on the screen, the
// object and the run. Nothing that happens afterwards rewrites it, so another lens, another run or another way of writing
// units leaves the words as they were. Beside it stands the place it was read in, and one action goes back there.
// Keeping it with the project is a separate step (keepPin.ts), since a pin is kept in a person's name.
import { create } from 'zustand';
import type { EngineRun } from '@/lib/studies';
import { loopOf, parseRef, probe as askProbe, streamName, targetOf, type FlowsheetSheet, type ProbeResult, type SheetValue } from '@/lib/sheet';
import { valueAt } from './bits';
import { midway, showValue, words, type Units } from './format';
import { realRef } from './graph';
import { scopeKey, useSheet, type Comparison, type Drawer, type FlowBasis, type SheetState, type Side, type View } from './state';

// ── a place, and going back to one ───────────────────────────────────

/** Where a person stands: the record, the part of it in view, and what is open beside it. */
export interface Place {
  recordId: string;
  view: View;
  basis: FlowBasis;
  drawer: Drawer;
  side: Side;
  /** The comparison laid over the sheet, by its two records. */
  compare: { base: string; other: string; showing: Comparison['showing']; before: Comparison['before'] } | null;
}

export function placeNow(): Place | null {
  const s = useSheet.getState();
  if (!s.sheet) return null;
  const { scope, cams, sel, value, lens, trail, probing: p, compare: c } = s;
  return {
    recordId: s.sheet.recordId,
    view: { scope, cam: cams[scopeKey(scope)] ?? null, sel, value, lens, trail, probe: p?.b ? { a: p.a, b: p.b } : null },
    basis: s.basis,
    drawer: s.drawer,
    side: s.side,
    compare: c && { base: c.base.recordId, other: c.other.recordId, showing: c.showing, before: c.before },
  };
}

/** What stands over the whole sheet and steps aside for a return: the scale stage names its own way out here. */
let stepAside: () => void = () => undefined;
export const givesWay = (leave: () => void) => {
  stepAside = leave;
};

/** A place as a view for Previous view to go back to, with the views that led to it. */
export function wayBack(from: Place, past: View[]): View {
  const go = () => void goPlace(from).then((ok) => ok && useSheet.setState({ past }));
  return useSheet.getState().sheet?.recordId === from.recordId && !from.compare && !useSheet.getState().compare ? from.view : { ...from.view, go };
}

const samePair = (a: Place['compare'], b: Place['compare']) => a?.base === b?.base && a?.other === b?.other;

/**
 * Go to a place whole: its record, area, camera, lens, selection, open value and drawer. Previous view undoes it, also
 * when it leads back to another record or to a comparison. False when the record could not be opened.
 */
export async function goPlace(to: Place): Promise<boolean> {
  const here = placeNow();
  const { project, past } = useSheet.getState();
  if (!here || !project) return false;
  stepAside();
  if (here.recordId !== to.recordId || !samePair(here.compare, to.compare)) {
    if (to.compare) {
      await useSheet.getState().startCompare(to.compare.base, to.compare.other);
      useSheet.getState().showSide(to.compare.showing);
      useSheet.setState((s) => (s.compare ? { compare: { ...s.compare, before: to.compare!.before } } : {}));
    } else await useSheet.getState().open(to.recordId, { sel: null, view: { scope: to.view.scope, lens: to.view.lens } });
    const now = useSheet.getState();
    if (now.project !== project || now.sheet?.recordId !== to.recordId) return false;
  }
  // The place goes on top of the views and Previous view takes it off, so one piece of code restores a view.
  useSheet.setState({ past: [...past, wayBack(here, past), to.view] });
  useSheet.getState().back();
  useSheet.setState({ basis: to.basis, drawer: to.drawer, side: to.side, sideOpen: true, reviewing: false, choosing: false });
  return true;
}

/** Gives the keyboard to the drawing: the scale stage's glass while it is up, else the sheet. */
export const toSheet = () => (document.querySelector<HTMLElement>('[data-testid=scale-stage] .sc-glass') ?? document.querySelector<HTMLElement>('[data-testid=sheet-canvas]'))?.focus({ preventScroll: true });

// ── a quantity in words ──────────────────────────────────────────────

/** A thing on the sheet as a person says it: "H301 cooling duty", "s17 temperature", "D403". */
export function named(sheet: FlowsheetSheet, ref: string): string {
  const p = parseRef(ref);
  if (!p) return ref;
  if (p.kind === 'run') return sheet.results.find((r) => r.ref === ref)?.label ?? p.id;
  if (p.kind === 'area') return sheet.areas.find((a) => a.id === p.id)?.label ?? p.id;
  const st = p.kind === 'stream' ? sheet.streams.find((x) => x.key === p.id) : undefined;
  const thing = p.kind === 'unit' ? p.id : p.kind === 'loop' ? (loopOf(sheet, p.id)?.label ?? p.id) : st ? streamName(st) : p.id;
  if (!p.rest) return thing;
  const v = valueAt(sheet, ref);
  return `${thing} ${quantity(v, p.rest)}`;
}

/** The same name with an owner, for a question: "H301’s cooling duty", "the solved selling price". */
export function owned(sheet: FlowsheetSheet, ref: string): string {
  const [whole, at] = [named(sheet, ref), targetOf(ref)];
  if (ref.startsWith('run:')) return `the ${midway(whole)}`;
  const thing = at && at !== ref ? named(sheet, at) : null;
  return thing && whole.startsWith(`${thing} `) ? `${of(inSentence(thing))}${whole.slice(thing.length)}` : inSentence(whole);
}
/** A thing as the owner of what follows: "D403’s". */
export const of = (name: string) => (name.endsWith('s') ? `${name}’` : `${name}’s`);
/** A name as it stands inside a sentence; an area keeps its capital, being called by it. */
export const inSentence = (name: string) => (/^Area\b/.test(name) ? name : midway(name));

/** A heat duty says which way the heat goes, so its size needs no sign. */
function quantity(v: SheetValue | undefined, rest: string): string {
  if (rest === 'derived.duty' && typeof v?.value === 'number' && v.value !== 0) return v.value < 0 ? 'cooling duty' : 'heating duty';
  return midway(v?.label ?? rest.replace(/^component\./, '').replace(/^[a-z]+\./, ''));
}

/** A value as it is read beside its name: a duty named for its direction is written by its size. */
export function sizeOf(v: SheetValue, units: Units): string {
  const duty = v.ref.endsWith(':derived.duty') && typeof v.value === 'number';
  return words(showValue(duty ? { ...v, value: Math.abs(v.value as number) } : v, units));
}

/** The value a question of influence is asked of: the ref itself when it is one, a unit by its duty or else its installed cost, a stream by its flow, a loop by its load. */
export function resultOn(sheet: FlowsheetSheet, ref: string): string | null {
  const p = parseRef(ref);
  if (!p) return null;
  if (p.rest || p.kind === 'run') return ref;
  if (p.kind === 'unit') {
    const u = sheet.units.find((x) => x.id === p.id);
    return (u?.duty?.value ? u.duty.ref : null) ?? u?.values.find((v) => v.ref.endsWith(':cost.installed') && v.value)?.ref ?? u?.values.find((v) => v.group === 'result' && v.value)?.ref ?? null;
  }
  if (p.kind === 'stream') return sheet.streams.find((x) => x.key === p.id)?.values[0]?.ref ?? null;
  return p.kind === 'loop' ? `${ref}:load` : null;
}

/** A run as the workspace names it; a record nobody ran here says what it is. */
export const runWords = (runId: string | null | undefined) => (runId ? `run ${runId.slice(0, 6)}` : 'an imported record');

// ── what is held ─────────────────────────────────────────────────────

export interface Held {
  project: string;
  recordId: string;
  runId: string | null;
  runTitle: string;
  ref: string;
  /** The unit, stream or loop it stands on. */
  target: string | null;
  label: string;
  value: SheetValue['value'];
  unit: string;
  /** The value with its unit as it was read; null for a thing with no one value. */
  reading: string | null;
  /** The two ends, when what is held is the relation of two things. */
  probe: { a: string; b: string } | null;
  place: Place;
  /** The pin it is kept as. */
  pinId: string | null;
}

interface HeldState {
  project: string | null;
  held: Held | null;
  /** The card shows whether what is selected now mattered to the held value. */
  asking: boolean;
  /** Keeping waits for a person's name. */
  naming: boolean;
  /** Hold the ref named, else the open value, else the answered probe, else the selection. True when something is held. */
  hold: (ref?: string | null, pinId?: string | null) => boolean;
  /** Back to where it was read, whole. False when its record is gone. */
  giveBack: () => Promise<boolean>;
  drop: () => void;
  set: (patch: Partial<Pick<HeldState, 'asking' | 'naming' | 'held'>>) => void;
}

const keyOf = (project: string) => `openferment.held.${project}`;

function stored(project: string): Held | null {
  try {
    const h = JSON.parse(localStorage.getItem(keyOf(project)) ?? 'null') as Held | null;
    return h?.project === project && typeof h.ref === 'string' && h.place?.view ? h : null;
  } catch {
    return null;
  }
}
function store(project: string, held: Held | null) {
  try {
    if (held) localStorage.setItem(keyOf(project), JSON.stringify(held));
    else localStorage.removeItem(keyOf(project));
  } catch {
    /* a full or closed store keeps nothing, and the card works without it */
  }
}

export const useHeld = create<HeldState>((set, get) => {
  const put = (held: Held | null) => {
    const { project } = get();
    set({ held, asking: false, naming: false });
    if (project) store(project, held);
  };
  return {
    project: null,
    held: null,
    asking: false,
    naming: false,

    hold: (ref, pinId = null) => {
      const s = useSheet.getState();
      const { sheet, project } = s;
      const place = placeNow();
      if (!sheet || !project || !place) return false;
      const pair = !ref && !s.value && s.probing?.b ? { a: s.probing.a, b: s.probing.b } : null;
      const at = ref ?? s.value ?? pair?.a ?? realRef(s.sel);
      if (!at) return false;
      const v = pair ? undefined : (valueAt(sheet, at) ?? (s.trace?.ref === at ? (s.trace as unknown as SheetValue) : undefined));
      put({
        project,
        recordId: sheet.recordId,
        runId: sheet.runId,
        runTitle: sheet.scenarioTitle ?? sheet.title,
        ref: at,
        target: targetOf(at),
        label: pair ? `${named(sheet, pair.a)} and ${named(sheet, pair.b)}` : named(sheet, at),
        value: v?.value ?? null,
        unit: v?.unit ?? '',
        reading: v ? sizeOf(v, s.units) : null,
        probe: pair,
        place,
        pinId,
      });
      set({ project });
      return true;
    },

    giveBack: async () => {
      const { held } = get();
      if (!held) return false;
      set({ asking: false });
      return goPlace(held.place);
    },

    drop: () => put(null),

    set: (patch) => {
      set(patch);
      const { project, held } = get();
      if (project && 'held' in patch) store(project, held);
    },
  };
});

/** Each project holds its own: opening another puts this one's away and takes out what was held there. */
function follow(s: SheetState) {
  if (s.project === useHeld.getState().project) return;
  useHeld.setState({ project: s.project, held: s.project ? stored(s.project) : null, asking: false, naming: false });
}
follow(useSheet.getState());
useSheet.subscribe(follow);

// ── what a held result says of now ───────────────────────────────────

/** What the person has gone on to, as the other end of a question about the held result. */
export function otherEnd(s: SheetState, held: Held | null): string | null {
  if (!held || held.probe || !s.sheet || s.probing) return null;
  const other = s.value ?? realRef(s.sel);
  return !other || other === held.ref || other === held.target || other.startsWith('area:') ? null : other;
}

/** Whether the person has moved on from where it was held; the paper moved by hand counts, the least drift does not. */
export function movedOn(s: SheetState, held: Held): boolean {
  const p = held.place;
  const { view: v } = p;
  if (!s.sheet || s.sheet.recordId !== p.recordId || !!s.compare !== !!p.compare) return true;
  if (scopeKey(s.scope) !== scopeKey(v.scope) || s.sel !== v.sel || s.value !== v.value || s.lens !== v.lens || s.drawer !== p.drawer) return true;
  const c = s.cams[scopeKey(s.scope)];
  return !!c && !!v.cam && !(c.whole && v.cam.whole) && (Math.abs(c.k / v.cam.k - 1) > 0.02 || Math.abs(c.x - v.cam.x) + Math.abs(c.y - v.cam.y) > 12);
}

/** The newest run of the same scenario after this one, when it has a drawing to open. */
export function newerRun(runs: EngineRun[] | null, runId: string | null | undefined): EngineRun | null {
  const mine = runs?.find((r) => r.id === runId);
  if (!mine?.scenarioId) return null;
  const later = runs!.filter((r) => r.scenarioId === mine.scenarioId && r.id !== mine.id && r.sff && r.at > mine.at);
  return later.sort((a, b) => b.at.localeCompare(a.at))[0] ?? null;
}

/** A relation is read from one kept record, which never changes, so each is asked once. */
const relations = new Map<string, Promise<ProbeResult>>();
export function relationOf(project: string, recordId: string, a: string, b: string): Promise<ProbeResult> {
  const k = JSON.stringify([project, recordId, a, b]);
  let p = relations.get(k);
  if (!p) {
    p = askProbe(recordId, a, b);
    p.catch(() => relations.delete(k));
    relations.set(k, p);
  }
  return p;
}
