// Pinning: one press holds a result in sight (held.ts) and keeps it with the project, in a person's name, asked for at
// the press where this browser has none (lib/askName.ts). A saved pin names refs of one recorded run and copies no
// value: opening it reads the record again, on the loop, in the area or over the plant it was read in.
import { flushSync } from 'react-dom';
import { timeId, useStore } from '@/store';
import { askName } from '@/lib/askName';
import type { Pin } from '@/lib/projectState';
import { loopOf, loopRef, targetOf, type FlowsheetSheet } from '@/lib/sheet';
import { refWords, valueAt } from './bits';
import { showValue, words, type Units } from './format';
import { areasAt, realRef } from './graph';
import { inSentence, placeNow, runWords, useHeld, wayBack, type Place } from './held';
import type { Scope } from './plan';
import { exists, scopeKey, useSheet, type SheetState } from './state';

// ── what a pin is of, and where it stood ─────────────────────────────

/** What tells pins apart, of all a pin says. */
type Told = Pick<Pin, 'kind' | 'flowsheetId' | 'refs'> & Partial<Pick<Pin, 'runId' | 'compareTo' | 'trace' | 'probe' | 'area' | 'grouped' | 'loop' | 'turnId' | 'excerpt'>>;

/** Whether a pin has a result a person read. An answer and a passage hold words, and a view holds how the sheet was looked at. */
const holds = (p: Told) => p.kind === 'pin' && !p.turnId && !p.excerpt;

/** A loop named whole, as a pin names the one its drawing showed. */
const BARE_LOOP = /^loop:[^:]+$/;

/** Where a pin stood: on a loop, in an area, or over the plant with its areas closed or open. A pin saved before pins had a field for the loop names it by its ref only. */
export function scopeOf(p: Told): Scope {
  const loop = (p.loop !== undefined ? p.loop : p.refs.find((r) => BARE_LOOP.test(r))?.slice('loop:'.length)) ?? null;
  return { area: loop ? null : (p.area ?? null), grouped: p.grouped ?? true, loop };
}

/** What a pin names on the drawing. The bare ref of the loop it was on is its place, except where a loop is all it holds. */
export function thingsOf(p: Told): string[] {
  const things = p.refs.filter((r) => !BARE_LOOP.test(r));
  return things.length || !holds(p) || p.compareTo ? things : p.refs;
}

/**
 * What a held result is, for telling two apart: its record with the one set alongside it, its run, what is kept of them
 * (the two ends of a probe, a value, or the things named), and where it stood. One quantity saved in its area and again on
 * a loop is two pins, and each opens its own place.
 */
const sameAs = (p: Told) => JSON.stringify([p.flowsheetId, p.compareTo ?? null, p.runId ?? null, p.probe?.a ?? p.trace ?? thingsOf(p), p.probe?.b ?? null, scopeKey(scopeOf(p))]);

/** The same of what is open on the sheet, as holding it would take it; null where there is nothing to hold. */
export function openResult(s: SheetState): string | null {
  const { sheet, value, probing: p, compare: c, scope } = s;
  const sel = realRef(s.sel);
  if (!sheet || !(value || p?.b || sel)) return null;
  return sameAs({ kind: 'pin', flowsheetId: c?.base.recordId ?? sheet.recordId, compareTo: c?.other.recordId, runId: sheet.runId, trace: value, probe: p?.b ? { a: p.a, b: p.b } : null, refs: sel ? [sel] : [], ...scope });
}
/** The pin that keeps that result already, so holding it again says it is saved. */
export const keptAs = (pins: Pin[], result: string | null): string | null => (result && pins.find((p) => holds(p) && sameAs(p) === result)?.id) || null;

/** The newest pin of two records set alongside each other, in that order, and on the part of the sheet named where one is. */
export function pinOfPair(pins: Pin[], { base, other }: { base: string; other: string }, scope?: Scope): Pin | null {
  const of = pins.filter((p) => holds(p) && p.flowsheetId === base && p.compareTo === other && (!scope || scopeKey(scopeOf(p)) === scopeKey(scope)));
  return of.reduce<Pin | null>((a, b) => (a && a.at > b.at ? a : b), null);
}

// ── keeping ──────────────────────────────────────────────────────────

/** The place a pin opens on again, with its camera and the part of the drawing that was in sight. */
const placed = ({ view: { scope, lens, cam }, sight }: Place) => ({
  lens,
  area: scope.area,
  grouped: scope.grouped,
  loop: scope.loop ?? null,
  camera: cam && { x: cam.x, y: cam.y, k: cam.k, of: cam.of ?? null, whole: cam.whole ?? null, box: sight ?? null },
});
/** The two ends of a probe, the selected one first: a pin opens with the first thing it names selected. */
const endsOf = ({ a, b }: { a: string; b: string }, sel: string | null) => (targetOf(b) === sel ? [b, a] : [a, b]);
/** A pin's refs, what is held first and the loop it was based on last, by its bare ref. */
const refsOn = (refs: string[], { loop }: Scope) => [...new Set([...refs.slice(0, 39), ...(loop ? [loopRef(loop)] : [])])];

/** What the caller names, or what the sheet shows, as a pin of the place it is in now. Whoever keeps it signs it. */
export function draftPin(kind: 'pin' | 'view', { refs: given, flowsheetId: record, ...over }: Partial<Pin> = {}): Pin | null {
  const s = useSheet.getState();
  const { sheet, compare: c } = s;
  const place = placeNow();
  if (!sheet || !place) return null;
  // A comparison is saved from its baseline, whichever run the sheet shows, and opens in the same order. An answer
  // names the record it is of, and keeps the comparison where that is one of the two.
  const pair = c && (!record || [c.base.recordId, c.other.recordId].includes(record)) ? c : null;
  const of = pair?.base ?? sheet;
  const refs = [s.value, s.sel, ...s.region].filter((r): r is string => !!realRef(r) && (of === sheet || exists(of, targetOf(r) ?? r)));
  const first = refs[0] ?? s.probing?.a;
  const loop = sheet.loops.find((l) => l.id === s.scope.loop)?.label;
  return {
    id: timeId('pin'),
    kind,
    title: kind === 'view' ? `${loop ?? (s.scope.area ? (sheet.areas.find((a) => a.id === s.scope.area)?.label ?? 'Area') : 'Whole plant')}, ${s.lens}` : first ? refWords(sheet, first) : sheet.title,
    question: null,
    note: null,
    flowsheetId: pair ? of.recordId : (record ?? of.recordId),
    // The run read here, so the pin opens on the side of the comparison it was kept from.
    runId: sheet.runId,
    refs: refsOn(given ?? refs, s.scope),
    ...placed(place),
    trace: s.value,
    probe: place.view.probe,
    compareTo: pair?.other.recordId ?? null,
    conversationId: null,
    turnId: null,
    excerpt: null,
    by: '',
    at: new Date().toISOString(),
    ...over,
  };
}

/**
 * The name something of the open project is saved in, asked for where this browser has none. Null when the person cancels,
 * and when they have gone on to another project with the question still up: what they pressed belongs to the first.
 */
export async function signer(): Promise<string | null> {
  const { project } = useSheet.getState();
  const by = await askName();
  return useSheet.getState().project === project ? by : null;
}

/** Keep a pin as it was at the press, however long the name takes to come. */
async function sign(pin: Pin): Promise<boolean> {
  const by = await signer();
  if (by) useStore.getState().keepPin({ ...pin, by });
  return by !== null;
}

/**
 * Keep what the caller names with the project: a view, an answer, a passage. `keepNow('pin')` with nothing named is a
 * person pinning what they look at, which holds it in sight and keeps it; one kept already only comes back in sight.
 * False when nothing is saved, as when the person gives no name: the card stands then, with its own Save.
 */
export async function keepNow(kind: 'pin' | 'view', over?: Partial<Pin>): Promise<boolean> {
  if (kind === 'pin' && !over) {
    const saved = keptAs(useStore.getState().pins, openResult(useSheet.getState()));
    if (useHeld.getState().hold(null, saved)) return saved !== null || keepHeld();
  }
  const pin = draftPin(kind, over);
  if (!pin || !(await sign(pin))) return false;
  useStore.getState().toast({ kind: 'success', text: `${kind === 'view' ? 'View saved' : 'Saved'}: ${pin.title}. Find it under Pins.` });
  return true;
}

/** Keep the held result with the project; false when the person gives no name for it. */
export async function keepHeld(): Promise<boolean> {
  const { held } = useHeld.getState();
  if (!held) return false;
  const { view, compare } = held.place;
  const pin: Pin = {
    id: timeId('pin'),
    kind: 'pin',
    title: held.label.slice(0, 300),
    question: held.probe ? `How are ${held.label} related?` : null,
    note: null,
    // A comparison keeps its order, and the run says which side was read.
    flowsheetId: compare?.base ?? held.recordId,
    runId: held.runId,
    refs: refsOn(held.probe ? endsOf(held.probe, view.sel) : [held.ref, ...(held.target ? [held.target] : [])], view.scope),
    ...placed(held.place),
    trace: view.value,
    probe: held.probe,
    compareTo: compare?.other ?? null,
    conversationId: null,
    turnId: null,
    excerpt: null,
    by: '',
    at: new Date().toISOString(),
  };
  if (!(await sign(pin))) return false;
  // The card may have moved the drawing aside meanwhile, and that place is the one it returns to.
  const { held: now, set } = useHeld.getState();
  if (now?.recordId === held.recordId && now.ref === held.ref && now.probe?.a === held.probe?.a && now.probe?.b === held.probe?.b) set({ held: { ...now, pinId: pin.id } });
  return true;
}

// ── opening one again ────────────────────────────────────────────────

/** A loop or an area by the name the sheet gives it; one the sheet does not hold goes by its id. */
const loopName = (sheet: FlowsheetSheet | null, id: string) => (sheet && loopOf(sheet, id)?.label) || `${id.replace(/_/g, ' ')} loop`;
const areaName = (sheet: FlowsheetSheet | null, id: string) => sheet?.areas.find((a) => a.id === id)?.label ?? (/^\d/.test(id) ? `Area ${id}` : `the ${id} area`);

/** A part of the sheet in a few words, so two pins of one quantity tell themselves apart. */
export function whereWords({ loop, area, grouped }: Scope, sheet: FlowsheetSheet | null): string {
  if (loop) return `on the ${inSentence(loopName(sheet, loop))}`;
  if (area !== null) return `in ${areaName(sheet, area)}`;
  return grouped ? 'on the whole plant' : 'on the plant with every unit';
}

/** The value a pin is of, as its own record gives it now; null while another record is on the sheet. */
export function readingOf(p: Pin, sheet: FlowsheetSheet | null, units: Units): string | null {
  if (!sheet || !p.trace || p.probe || !holds(p) || (p.runId ? p.runId !== sheet.runId : p.flowsheetId !== sheet.recordId)) return null;
  const v = valueAt(sheet, p.trace);
  return v ? words(showValue(v, units)) : null;
}

const LENSES = ['process', 'temperature', 'flow', 'duty', 'cost', 'evidence'] as const;

/**
 * Back to a pin's own record, place and question, its result held in sight again. False when a record it needs does not
 * come: it is gone from the project, or the person has gone on to another meanwhile. Where the record has no such loop,
 * the sheet opens on what the pin is of and says so.
 */
export async function reopen(pin: Pin): Promise<boolean> {
  const from = placeNow();
  const { past, open, startCompare } = useSheet.getState();
  const scope = scopeOf(pin);
  const target = thingsOf(pin).map(targetOf).find((r) => r !== null) ?? null;
  const lens = LENSES.find((l) => l === pin.lens) ?? 'process';
  // Both runs of a comparison are at hand before either is laid, so it comes up at once.
  const show = async (recordId: string) => ((await open(recordId, { sel: target, view: { scope, lens }, beside: pin.compareTo ?? undefined })) ? useSheet.getState().sheet : null);
  let sheet = await show(pin.flowsheetId);
  const onBase = (pin.runId ?? null) === sheet?.runId;
  // It opens from the side that was read, whose loop, drawing and camera the pin has.
  if (sheet && pin.compareTo && !onBase) sheet = await show(pin.compareTo);
  if (!sheet) return false;
  const now = useSheet.getState();
  const lost = !!scope.loop && !loopOf(sheet, scope.loop);
  if (lost) {
    const [area = null] = areasAt(sheet, target);
    now.set({ scope: { area, grouped: scope.grouped }, astray: noLoop(pin, sheet, scope.loop!, target, area) });
  }
  // Previous view goes back to where the pin was opened from.
  if (from) now.set({ past: [...past, wayBack(from, past)] });
  const readable = target === null || exists(sheet, target);
  const held = holds(pin) && !pin.compareTo && readable;
  /** The panels take their room first. The card then comes with the camera, which finds its place alongside them all, and nothing moves the drawing after that. */
  const lay = () => {
    flushSync(() => {
      now.set({ drawer: null, side: 'inspector', sideOpen: true });
      if (readable && pin.trace) void now.investigate(pin.trace);
      // A probe asked from an open value is over it again.
      if (readable && pin.probe) {
        now.probeFrom(pin.probe.a);
        void now.probeTo(pin.probe.b);
      }
      if (pin.conversationId) now.set({ talks: { ...useSheet.getState().talks, [pin.flowsheetId]: pin.conversationId }, side: 'postdoc' });
    });
    flushSync(() => {
      if (pin.camera && !lost) now.setCam({ ...pin.camera, of: pin.camera.of ?? undefined, whole: pin.camera.whole ?? undefined, box: pin.camera.box ?? null });
      if (held) useHeld.getState().hold(null, pin.id);
    });
    // Held from where the camera came down, which another window makes another place.
    if (held) useHeld.getState().hold(null, pin.id);
  };
  lay();
  if (!pin.compareTo) return true;
  // A comparison comes up over that place, which leaving it goes back to, and has its own drawing for the camera.
  const { sel } = useSheet.getState();
  await startCompare(pin.flowsheetId, pin.compareTo, onBase ? 'base' : 'other');
  const at = useSheet.getState();
  // Where the other run is gone the sheet stays on the one that came, and what a person has gone on to by then stays.
  if (at.compare && at.sheet === sheet && at.sel === sel) lay();
  return true;
}

/** Said where the record a pin was read on has no such loop: which loop it was saved on, and where the sheet opened. */
function noLoop(pin: Pin, sheet: FlowsheetSheet, loop: string, target: string | null, area: string | null): string {
  const run = pin.runId ? `${runWords(pin.runId).charAt(0).toUpperCase()}${runWords(pin.runId).slice(1)}` : 'This record';
  const opened = area === null ? 'on the whole plant' : `in ${areaName(sheet, area)}, near ${refWords(sheet, target!)}`;
  const none = target && !exists(sheet, target) ? 'so it can’t be shown here. The flowsheet' : 'so the flowsheet';
  return `“${pin.title}” was saved on the ${inSentence(loopName(sheet, loop))}. ${run} has no such loop, ${none} opened ${opened}.`;
}
