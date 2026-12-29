// What a question to Postdoc goes with. The composer shows every thing as a label a person can take off, and what is
// sent is those labels and nothing more: refs of one saved record, which the service reads for itself.
import { create } from 'zustand';
import type { AskContext, TurnContext } from '@/lib/postdoc';
import { loopRef, parseRef, streamName, targetOf, type FlowsheetSheet } from '@/lib/sheet';
import { valueAt } from './bits';
import { areasAt, outside, realRef } from './graph';
import { inSentence, named, of, owned, runWords, useHeld, type Held, type Place } from './held';
import { crossingOf, stopOf, useScale } from './scale/store';
import { useSheet, type SheetState } from './state';

export interface Attached {
  ref: string;
  words: string;
  /** What it is to the question: the held result, an end of a probe, the open value, a thing pointed at, or a view of another scale. */
  role: 'held' | 'a' | 'b' | 'value' | 'thing' | 'view';
}

/** The most things a question takes: the service's own limit on refs. */
export const MOST = 12;
const MOST_IN_WORDS = 'twelve';

interface AskingState {
  /** Refs a person took off, while they stay pointed at. */
  off: string[];
  /** On another record's sheet, the question is about the held result only. */
  heldAlone: boolean;
  /** Where the answer was being read when a tag took the person to the sheet. */
  answer: { place: Place; turnId: string; ref: string } | null;
  /** Answers that came while the person was looking at something else, the newest last. */
  arrived: Arrived[];
  /** Words typed elsewhere for the question box, which takes them up as it reads them. */
  words: string | null;
  set: (patch: Partial<Omit<AskingState, 'set'>>) => void;
}

/** An answer nobody has read yet: the question it is under and what that was about. */
export interface Arrived {
  conversationId: string;
  turnId: string;
  about: string;
}

const FRESH = { off: [], heldAlone: false, answer: null, arrived: [], words: null };
export const useAsking = create<AskingState>((set) => ({ ...FRESH, set: (patch) => set(patch) }));

// What a question goes with belongs to one project, and what was taken off one record means nothing on another.
useSheet.subscribe((s, was) => {
  if (s.project !== was.project) useAsking.setState(FRESH);
  else if (s.sheet !== was.sheet) useAsking.setState({ off: [], heldAlone: false });
  // A label taken off is off while the thing stays pointed at; pointing at it again puts it back.
  else if (useAsking.getState().off.length && (s.sel !== was.sel || s.value !== was.value || s.probing !== was.probing || s.region !== was.region)) prune(s);
});
const prune = (s: SheetState) =>
  useAsking.setState((a) => {
    const at = pointedAt(s, useHeld.getState().held, a.heldAlone).map((x) => x.ref);
    const off = a.off.filter((r) => at.includes(r));
    return off.length === a.off.length ? {} : { off };
  });

/** The view on the scale stage and what a person picked in it, where they have a name the service can read. */
function viewOnStage(): Attached[] {
  const { picked, ...at } = useScale.getState();
  const stop = stopOf(at);
  if (!stop) return [];
  const f = stop.features.find((x) => x.key === picked);
  const thing = crossingOf(stop, picked) ?? (f?.ref ? { ref: f.ref, words: f.label } : null);
  // A calculation's view is on a value, which goes by the name it has everywhere else on the sheet.
  const { sheet } = useSheet.getState();
  const words = stop.ref && sheet && valueAt(sheet, stop.ref) ? named(sheet, stop.ref) : stop.label;
  return [
    ...(stop.ref ? [{ ref: stop.ref, words, role: 'view' as const }] : []),
    ...(thing?.ref ? [{ ref: thing.ref, words: thing.words, role: 'view' as const }] : []),
  ];
}

/** Everything a question asked now could go with, the held result first. */
export function pointedAt(s: SheetState, held: Held | null, heldAlone: boolean): Attached[] {
  const sheet = s.sheet;
  if (!sheet) return [];
  const mine = held?.recordId === sheet.recordId;
  const heldOnes: Attached[] = !held ? [] : held.probe ? [held.probe.a, held.probe.b].map((ref) => ({ ref, words: named(sheet, ref), role: 'held' })) : [{ ref: held.ref, words: held.label, role: 'held' }];
  if (heldAlone && held) return heldOnes;
  const at = (ref: string, role: Attached['role']): Attached => ({ ref, words: named(sheet, ref), role });
  const p = s.probing;
  const sel = realRef(s.sel);
  const list = [
    ...(mine ? heldOnes : []),
    ...(p ? [at(p.a, 'a'), ...(p.b ? [at(p.b, 'b')] : [])] : s.value ? [at(s.value, 'value')] : sel ? [at(sel, 'thing')] : s.scope.loop && !s.region.length ? [at(loopRef(s.scope.loop), 'thing')] : []),
    ...s.region.map((r) => at(r, 'thing')),
    ...viewOnStage(),
  ];
  // A value brings the unit or the stream it is based on, which then needs no label of its own.
  return list.filter((x, i) => list.findIndex((y) => y.ref === x.ref) === i && !list.some((y) => y.ref !== x.ref && (x.role === 'thing' || x.role === 'view') && targetOf(y.ref) === x.ref));
}

/** The labels a question goes with now, and those a person took off that are still pointed at. */
export function attachedNow(s: SheetState, held: Held | null, asking: Pick<AskingState, 'off' | 'heldAlone'>): { on: Attached[]; off: Attached[]; over: Attached[] } {
  const all = pointedAt(s, held, asking.heldAlone);
  const kept = all.filter((x) => !asking.off.includes(x.ref));
  return { on: kept.slice(0, MOST), off: all.filter((x) => asking.off.includes(x.ref)), over: kept.slice(MOST) };
}
export const limitWords = (over: Attached[]) =>
  `A question can include up to ${MOST_IN_WORDS} items, so ${over.length > 3 ? `${over.length} of these are` : `${over.map((x) => x.words).join(' and ')} ${over.length > 1 ? 'are' : 'is'}`} not included. Remove one to make room.`;

/** What is sent: refs only, of the record they are in. */
export function contextOf(s: SheetState, held: Held | null, on: Attached[]): AskContext | null {
  if (!s.sheet) return null;
  const has = (ref: string | null | undefined) => !!ref && on.some((x) => x.ref === ref);
  const p = s.probing;
  const theirs = on.some((x) => x.role === 'held') && held;
  return {
    flowsheetId: theirs ? held.recordId : s.sheet.recordId,
    refs: on.map((x) => x.ref),
    trace: has(s.value) ? s.value : null,
    probe: p?.b && has(p.a) && has(p.b) ? { a: p.a, b: p.b } : theirs && held.probe && has(held.probe.a) && has(held.probe.b) ? held.probe : null,
    ...(theirs && !held.probe ? { on: held.ref } : {}),
  };
}

/** The labels as the turn shows them until the service says what it read. */
export function provisional(s: SheetState, held: Held | null, on: Attached[]): TurnContext | null {
  const c = contextOf(s, held, on);
  const sheet = s.sheet;
  if (!c || !sheet) return null;
  const mine = c.flowsheetId === sheet.recordId;
  return {
    flowsheetId: c.flowsheetId,
    runId: mine ? sheet.runId : (held?.runId ?? null),
    title: mine ? (sheet.scenarioTitle ?? sheet.title) : (held?.runTitle ?? ''),
    refs: on.map((x) => {
      const v = mine ? valueAt(sheet, x.ref) : undefined;
      return { ref: x.ref, label: x.words, value: x.ref === held?.ref ? held.value : (v?.value ?? null), unit: x.ref === held?.ref ? held.unit : (v?.unit ?? ''), target: targetOf(x.ref) };
    }),
    trace: c.trace ?? null,
    probe: c.probe ?? null,
    ...(c.on ? { on: c.on } : {}),
    unresolved: [],
  };
}

/** A label as it is inside a sentence. Earth, the Sun and a place a person named keep their capitals. */
export const inWords = (x: Pick<Attached, 'ref' | 'words'>): string => (/^(context:|reference:(earth|sun))/.test(x.ref) ? x.words : inSentence(x.words).replace(/^A /, 'a '));

/** Questions that name what is attached, offered for a person to change and send. */
export function suggest(s: SheetState, on: Attached[]): string[] {
  const sheet = s.sheet;
  if (!sheet) return [];
  const p = s.probing;
  const has = (role: Attached['role']) => on.find((x) => x.role === role);
  if (p?.b && has('a') && has('b')) {
    const r = p.result;
    const [a, b] = [has('a')!.words, has('b')!.words];
    return [
      r?.join && 'Where do they rejoin?',
      r?.relation === 'parallel' && `Which branch carries more, ${a} or ${b}?`,
      r?.loop && `What does the ${r.loop.label.toLowerCase()} do to each of them?`,
      !!r?.shared.length && 'What do both depend on?',
      r?.relation === 'none' && 'What data would connect them?',
      r?.relation === 'recycle' && 'What does the recycle return between them?',
      r?.relation === 'series' && `What of ${a} reaches ${b}?`,
    ].filter((q): q is string => !!q).slice(0, 3);
  }
  if (on.filter((x) => x.role === 'thing').length > 1) return ['Which of these cost the most?', 'What enters and leaves this group?'];
  const result = has('held');
  const other = on.find((x) => x.role !== 'held');
  if (result && other && other.ref !== result.ref) {
    const v = valueAt(sheet, other.ref);
    const k = parseRef(other.ref);
    const duty = k?.kind === 'unit' && !k.rest ? sheet.units.find((u) => u.id === k.id)?.duty : null;
    const [its, one] = [owned(sheet, result.ref), other.role === 'view' && !v ? inWords(other) : owned(sheet, other.ref)];
    if (v?.settable) return ['Was this input used?', `What would a change to ${one} do to ${its}?`];
    if (duty?.value) return [`Was ${of(other.words)} duty used to calculate ${result.ref.endsWith(':derived.duty') ? of(named(sheet, targetOf(result.ref)!)) : its}?`, `How is ${other.words} related to ${its}?`];
    return [`Did ${one} affect ${its} in this ${sheet.runId ? 'run' : 'file'}?`, `How is ${one} related to ${its}?`];
  }
  const one = other ?? result;
  if (!one) return ['Which steps matter most to the price?', 'Which inputs here have the weakest evidence?'];
  const k = parseRef(one.ref);
  const v = valueAt(sheet, one.ref);
  if (k?.kind === 'loop' && !k.rest) return [`Which units place the most load on the ${one.words.toLowerCase()}?`, 'What sets the supply temperature of this loop?'];
  if (v?.settable) return ['Which results depend on this input?', 'What do the project’s papers report for it?'];
  if (v) return [`Which inputs set ${/duty/.test(one.words) ? 'this duty' : owned(sheet, one.ref)}?`, 'Do the project’s papers support this value?'];
  if (k?.kind === 'unit') {
    const u = sheet.units.find((x) => x.id === k.id);
    return [u?.duty?.value ? `Which inputs set ${owned(sheet, u.duty.ref)}?` : `What does ${k.id} do in this process?`, `What do the project’s papers say about a step like ${k.id}?`];
  }
  if (k?.kind === 'stream') {
    const st = sheet.streams.find((x) => x.key === k.id);
    return st ? [`What sets the flow of ${streamName(st)}?`, `Where does ${streamName(st)} end up?`] : [];
  }
  if (k?.kind === 'area') return [`Which units cost most in ${one.words}?`, `What enters and leaves ${one.words}?`];
  return [sheet.runId ? `Did ${inWords(one)} affect this run?` : `Did ${inWords(one)} affect any result in this file?`];
}

/** Turn to Postdoc with the box ready to type in, its question about only the held result when another run is on the sheet. */
export function askHere(heldAlone = false) {
  useAsking.setState({ off: [], heldAlone });
  useSheet.getState().set({ side: 'postdoc', sideOpen: true, reviewing: false });
  requestAnimationFrame(() => document.getElementById('sheet-ask')?.focus());
}

/** Where a thing stands when the open view leaves it out, in words; null when it is on the drawing. */
export function elsewhere(s: SheetState, sheet: FlowsheetSheet, ref: string): string | null {
  const target = targetOf(ref);
  if (s.sheet?.recordId !== sheet.recordId) return `on ${runWords(sheet.runId)}, and another record is open`;
  if (!target) return null;
  const away = outside(sheet, s.scope, target);
  if (!away.length) return s.scope.area === null && s.scope.grouped && !s.scope.loop && target.startsWith('unit:') ? `inside ${labelOf(sheet, areasAt(sheet, target)[0])}` : null;
  return `in ${away.map((a) => labelOf(sheet, a)).join(' and ')}, outside this view`;
}
const labelOf = (sheet: FlowsheetSheet, id: string | undefined) => sheet.areas.find((a) => a.id === id)?.label ?? 'another area';

