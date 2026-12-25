// The head of every panel that stands on one thing: its tag, what kind of thing it is, and the mark that pins it.
import type { ReactNode } from 'react';
import { BookmarkCheck, BookmarkPlus } from 'lucide-react';
import { useStore } from '@/store';
import { cx } from '@/components/ui';
import { loopOf, parseRef, streamName, targetOf, type FlowsheetSheet } from '@/lib/sheet';
import { realRef } from './graph';
import { keepNow } from './keepPin';
import { useSheet } from './state';

/** A panel's title. */
export const TITLE = 'text-[21px] leading-[27px] font-semibold tracking-[-0.01em] text-balance break-words';

/** What stands in the chip at a panel's head for the object a ref is on, and the kind of thing it is. */
export function headOf(sheet: FlowsheetSheet, ref: string): { tag: string | null; kind: string } {
  const p = parseRef(targetOf(ref) ?? ref);
  if (p?.kind === 'unit') return { tag: p.id, kind: sheet.units.find((u) => u.id === p.id)?.type ?? 'Unit' };
  if (p?.kind === 'stream') {
    const st = sheet.streams.find((x) => x.key === p.id);
    return { tag: st ? streamName(st) : p.id, kind: st ? `Stream, ${st.from ?? 'outside'} to ${st.to ?? 'outside'}` : 'Stream' };
  }
  if (p?.kind === 'loop') return { tag: null, kind: loopOf(sheet, p.id)?.label ?? p.id };
  if (p?.kind === 'area') return { tag: null, kind: sheet.areas.find((a) => a.id === p.id)?.label ?? p.id };
  return { tag: null, kind: 'What this run gave' };
}

/** Holds the open value, or else the selection, in sight, where a card offers to keep it; a filled mark says it is kept with the project already. */
export function PinMark({ what }: { what: string }) {
  const value = useSheet((s) => s.value);
  const sel = useSheet((s) => realRef(s.sel));
  const recordId = useSheet((s) => s.sheet?.recordId);
  const kept = useStore((x) => x.pins.some((p) => p.flowsheetId === recordId && p.kind === 'pin' && !p.probe && !p.turnId && !p.excerpt && !p.compareTo && (value ? p.trace === value : !p.trace && !!sel && p.refs[0] === sel)));
  const says = kept ? `${what} is kept under Pins. Hold it in sight.` : `Pin ${what}`;
  return (
    <button type="button" className={cx('shrink-0 w-8 h-8 -my-1.5 -mr-1.5 grid place-items-center rounded-md hover:bg-ink/[0.07]', kept ? 'text-violet' : 'text-ink-soft hover:text-ink')} aria-label={says} title={says} onClick={() => void keepNow('pin')} data-testid="pin-this">
      {kept ? <BookmarkCheck size={18} aria-hidden /> : <BookmarkPlus size={18} aria-hidden />}
    </button>
  );
}

/** The line at a panel's head: the object's tag, what kind of thing it is, and its pin. */
export function PanelHead({ tag, kind, pin }: { tag?: string | null; kind: ReactNode; pin?: string }) {
  return (
    <div className="flex items-start gap-2.5 text-[13px] leading-[20px] mb-3">
      {tag && <span className="font-num text-[12.5px] leading-[20px] bg-ink text-surface-1 rounded px-2 max-w-[60%] truncate shrink-0" title={tag}>{tag}</span>}
      <span className="flex-1 min-w-0 text-ink-soft break-words">{kind}</span>
      {pin && <PinMark what={pin} />}
    </div>
  );
}
