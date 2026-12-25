// Keeping a place on the sheet: what a person pointed at, the question they had, and how they were looking at it.
// A pin names refs of one recorded run and copies no value.
import { timeId, reviewerName, useStore } from '@/store';
import type { Pin } from '@/lib/projectState';
import { targetOf } from '@/lib/sheet';
import { refWords } from './bits';
import { realRef } from './graph';
import { exists, scopeKey, useSheet } from './state';

export function draftPin(kind: 'pin' | 'view', over: Partial<Pin> = {}): Pin | null {
  const s = useSheet.getState();
  const sheet = s.sheet;
  if (!sheet) return null;
  // A comparison is kept from its baseline, whichever run the sheet shows, and opens in the same order.
  const of = s.compare?.base ?? sheet;
  const refs = [s.value, s.sel, ...s.region].filter((r): r is string => !!realRef(r) && (of === sheet || exists(of, targetOf(r) ?? r)));
  const first = refs[0] ?? s.probing?.a;
  return {
    id: timeId('pin'),
    kind,
    title: kind === 'view' ? `${s.scope.area ? (sheet.areas.find((a) => a.id === s.scope.area)?.label ?? 'Area') : 'Whole plant'}, ${s.lens}` : first ? refWords(sheet, first) : sheet.title,
    question: null,
    note: null,
    flowsheetId: of.recordId,
    runId: of.runId,
    refs: [...new Set(refs)].slice(0, 40),
    lens: s.lens,
    area: s.scope.area,
    grouped: s.scope.grouped,
    camera: s.cams[scopeKey(s.scope)] ?? null,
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

export function keepNow(kind: 'pin' | 'view', over: Partial<Pin> = {}): boolean {
  const pin = draftPin(kind, over);
  if (!pin) return false;
  if (!pin.by) {
    useStore.getState().toast({ kind: 'info', text: 'A pin is kept in a person’s name. Set your reviewer name, then keep it again.', href: '/settings/corpus', hrefLabel: 'Settings' });
    return false;
  }
  useStore.getState().keepPin(pin);
  useStore.getState().toast({ kind: 'success', text: `${kind === 'view' ? 'View saved' : 'Pinned'}: ${pin.title}. It is under Pins, with the project.` });
  return true;
}

/** Back to a pin's own record, place and question. */
export async function reopen(pin: Pin): Promise<void> {
  const lens = (['process', 'temperature', 'flow', 'duty', 'cost', 'evidence'] as const).find((l) => l === pin.lens) ?? 'process';
  await useSheet.getState().open(pin.flowsheetId, {
    sel: pin.refs.map((r) => (r.startsWith('run:') ? null : r.split(':').slice(0, 2).join(':'))).find(Boolean) ?? null,
    value: pin.trace ?? null,
    view: { scope: { area: pin.area ?? null, grouped: pin.grouped ?? true }, cam: pin.camera ?? null, lens },
  });
  const now = useSheet.getState();
  if (now.sheet?.recordId !== pin.flowsheetId) return;
  now.set({ drawer: null });
  if (pin.compareTo) {
    await now.startCompare(pin.flowsheetId, pin.compareTo);
    if (pin.trace) void now.investigate(pin.trace);
  }
  if (pin.probe) {
    now.probeFrom(pin.probe.a);
    await now.probeTo(pin.probe.b);
  }
}
