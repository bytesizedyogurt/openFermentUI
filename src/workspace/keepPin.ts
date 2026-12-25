// Pinning: a result is held in sight at once (held.ts), and keeping it with the project is the step after, in a person's
// name. A kept pin names refs of one recorded run and copies no value: opening it reads the record again.
import { timeId, reviewerName, useStore } from '@/store';
import type { Pin } from '@/lib/projectState';
import { targetOf } from '@/lib/sheet';
import { refWords } from './bits';
import { realRef } from './graph';
import { placeNow, useHeld, wayBack } from './held';
import { exists, scopeKey, useSheet, type View } from './state';

export function draftPin(kind: 'pin' | 'view', over: Partial<Pin> = {}): Pin | null {
  const s = useSheet.getState();
  const sheet = s.sheet;
  if (!sheet) return null;
  // A comparison is kept from its baseline, whichever run the sheet shows, and opens in the same order.
  const of = s.compare?.base ?? sheet;
  const refs = [s.value, s.sel, ...s.region].filter((r): r is string => !!realRef(r) && (of === sheet || exists(of, targetOf(r) ?? r)));
  const first = refs[0] ?? s.probing?.a;
  const loop = sheet.loops.find((l) => l.id === s.scope.loop)?.label;
  return {
    id: timeId('pin'),
    kind,
    title: kind === 'view' ? `${loop ?? (s.scope.area ? (sheet.areas.find((a) => a.id === s.scope.area)?.label ?? 'Area') : 'Whole plant')}, ${s.lens}` : first ? refWords(sheet, first) : sheet.title,
    question: null,
    note: null,
    flowsheetId: of.recordId,
    // The run read here, so the pin opens on the side of the comparison it was kept from.
    runId: sheet.runId ?? of.runId,
    refs: [...new Set([...(s.scope.loop ? [`loop:${s.scope.loop}`] : []), ...refs])].slice(0, 40),
    ...placed(s.scope, s.lens, s.cams[scopeKey(s.scope)] ?? null),
    trace: s.value,
    probe: s.probing?.b ? { a: s.probing.a, b: s.probing.b } : null,
    compareTo: s.compare?.other.recordId ?? null,
    conversationId: null,
    turnId: null,
    excerpt: null,
    by: reviewerName() ?? '',
    at: new Date().toISOString(),
    ...over,
  };
}

const placed = (scope: View['scope'], lens: View['lens'], cam: View['cam']) => ({ lens, area: scope.area, grouped: scope.grouped, camera: cam && { x: cam.x, y: cam.y, k: cam.k, of: cam.of ?? null, whole: cam.whole ?? null } });

const NEEDS_NAME = 'A pin is kept in a person’s name. Set your reviewer name, then keep it again.';

/** The pin that already keeps what is open on this record, so holding it again says it is kept. */
function keptAs(): string | null {
  const { sheet, value, sel, probing: p } = useSheet.getState();
  const at = realRef(sel);
  const same = (x: Pin) => (value ? x.trace === value : p?.b ? x.probe?.a === p.a && x.probe.b === p.b : !x.trace && !x.probe && !!at && x.refs[0] === at);
  return useStore.getState().pins.find((x) => x.flowsheetId === sheet?.recordId && x.kind === 'pin' && !x.turnId && !x.excerpt && !x.compareTo && same(x))?.id ?? null;
}

/**
 * Keep what the caller names with the project: a view, an answer, a passage. `keepNow('pin')` with nothing named is a
 * person pinning what they look at, which holds it in sight and leaves keeping it to the card.
 */
export function keepNow(kind: 'pin' | 'view', over?: Partial<Pin>): boolean {
  if (kind === 'pin' && !over && useHeld.getState().hold(null, keptAs())) return true;
  const pin = draftPin(kind, over);
  if (!pin) return false;
  if (!pin.by) {
    useStore.getState().toast({ kind: 'info', text: NEEDS_NAME, href: '/settings/corpus', hrefLabel: 'Settings' });
    return false;
  }
  useStore.getState().keepPin(pin);
  useStore.getState().toast({ kind: 'success', text: `${kind === 'view' ? 'View saved' : 'Kept'}: ${pin.title}. It is under Pins, with the project.` });
  return true;
}

/** Keep the held result with the project; false while nobody has said their name. */
export function keepHeld(): boolean {
  const { held, set } = useHeld.getState();
  const by = reviewerName();
  if (!held) return false;
  if (!by) {
    set({ naming: true });
    return false;
  }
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
    refs: held.probe ? [held.probe.a, held.probe.b] : [...new Set([held.ref, ...(held.target ? [held.target] : [])])],
    ...placed(view.scope, view.lens, view.cam),
    trace: view.value,
    probe: held.probe,
    compareTo: compare?.other ?? null,
    conversationId: null,
    turnId: null,
    excerpt: null,
    by,
    at: new Date().toISOString(),
  };
  useStore.getState().keepPin(pin);
  set({ held: { ...held, pinId: pin.id }, naming: false });
  return true;
}

/** The loop a pin was kept in, which its refs name. */
const loopOfPin = (pin: Pin) => pin.refs.find((r) => /^loop:[^:]+$/.test(r))?.slice('loop:'.length) ?? null;

/**
 * Back to a pin's own record, place and question, its result held in sight again. False when the record is gone from the
 * project, and the sheet is then as it was.
 */
export async function reopen(pin: Pin): Promise<boolean> {
  const lens = (['process', 'temperature', 'flow', 'duty', 'cost', 'evidence'] as const).find((l) => l === pin.lens) ?? 'process';
  const from = placeNow();
  const { past } = useSheet.getState();
  const loop = loopOfPin(pin);
  await useSheet.getState().open(pin.flowsheetId, {
    sel: pin.refs.map((r) => (r.startsWith('run:') || r.startsWith('loop:') ? null : r.split(':').slice(0, 2).join(':'))).find(Boolean) ?? null,
    value: pin.trace ?? null,
    view: { scope: { area: loop ? null : (pin.area ?? null), grouped: pin.grouped ?? true, ...(loop ? { loop } : {}) }, cam: pin.camera ? { ...pin.camera, of: pin.camera.of ?? undefined, whole: pin.camera.whole ?? undefined } : null, lens },
  });
  const now = useSheet.getState();
  if (now.sheet?.recordId !== pin.flowsheetId) return false;
  now.set({ drawer: null, side: 'inspector', sideOpen: true });
  if (pin.compareTo) {
    await now.startCompare(pin.flowsheetId, pin.compareTo);
    if (pin.runId && pin.runId === useSheet.getState().compare?.base.runId) now.showSide('base');
    if (pin.trace) void now.investigate(pin.trace);
  }
  if (pin.probe) {
    now.probeFrom(pin.probe.a);
    void now.probeTo(pin.probe.b);
  }
  if (pin.conversationId) now.set({ talks: { ...now.talks, [pin.flowsheetId]: pin.conversationId }, side: 'postdoc' });
  if (pin.kind === 'pin' && !pin.compareTo && !pin.turnId && !pin.excerpt) useHeld.getState().hold(pin.probe ? null : pin.trace, pin.id);
  // Previous view goes back to where the pin was opened from.
  if (from) useSheet.setState({ past: [...past, wayBack(from, past)] });
  return true;
}
