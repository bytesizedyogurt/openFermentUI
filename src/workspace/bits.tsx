// Small pieces the workspace's panels share.
import { useId, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight, MoreHorizontal } from 'lucide-react';
import { Popover, cx } from '@/components/ui';
import { loopOf, parseRef, type FlowsheetSheet, type SheetValue } from '@/lib/sheet';
import { columnsOf, lacksUnit, listed, recorded, share as percent, showValue, type Named, type Shown } from './format';
import { useSheet } from './state';

/** An object's tag, as the drawing writes it; choosing it goes there. */
export function Tag({ to, children, quiet, keepProbe, keepReview }: { to: string; children: ReactNode; quiet?: boolean; keepProbe?: boolean; keepReview?: boolean }) {
  const goTo = useSheet((s) => s.goTo);
  const set = useSheet((s) => s.set);
  return (
    <button
      type="button"
      className={cx(
        'font-num text-[12px] leading-[18px] rounded px-1.5 -my-0.5 min-w-6 max-w-full truncate align-baseline',
        quiet ? 'py-0.5 border border-line bg-surface-1 hover:border-ink/50' : 'py-[3px] bg-ink text-surface-1 hover:bg-ink/80',
      )}
      onClick={() => goTo(to, { keepProbe, keepReview })}
      onMouseEnter={() => set({ pointed: [to] })}
      onMouseLeave={() => set({ pointed: [] })}
      onFocus={() => set({ pointed: [to] })}
      onBlur={() => set({ pointed: [] })}
      title={`Show ${String(children)} on the flowsheet`}
    >
      {children}
    </button>
  );
}

/** A value with its unit; the record's own figure is its title. */
/** `as` is how it is written where it is alongside another reading. */
export function Reading({ v, strong, as }: { v: Named; strong?: boolean; as?: Shown }) {
  const units = useSheet((s) => s.units);
  const s = as ?? showValue(v, units);
  const missing = v.value === null || v.value === undefined;
  return (
    <span className={cx(typeof v.value === 'string' ? 'break-words' : 'whitespace-nowrap', missing ? 'text-ink-soft italic' : v.impossible ? 'text-signal-error' : 'text-ink')} title={recorded(v)}>
      <span className={cx(typeof v.value === 'number' && 'font-num', strong && 'font-semibold')}>{s.text}</span>
      {s.unit && <span className="text-ink-soft ml-1">{s.unit}</span>}
      {lacksUnit(v) && <span className="text-ink-soft italic text-[12px] font-normal ml-1.5">unit not recorded</span>}
    </span>
  );
}

/** A part of a whole as a bar, with both amounts written under it. */
export function ShareBar({ share, part, whole, of, said }: { share: number; part: Named; whole: Named; /** What the whole is, for a person who cannot see the bar. */ of: string; /** The words for the share, where the part stands beside the bar already. */ said?: string }) {
  const units = useSheet((s) => s.units);
  const size = (v: Named) => showValue({ ...v, value: typeof v.value === 'number' ? Math.abs(v.value) : v.value }, units);
  const [a, b] = [size(part), size(whole)];
  return (
    <div data-testid="share-bar">
      <div className="h-2.5 rounded-[3px] bg-line overflow-hidden" role="img" aria-label={`${percent(share)} of ${of}`}>
        <div className="h-full bg-violet border-r-2 border-surface-1 box-content" style={{ width: `${Math.min(100, Math.max(0.8, share * 100))}%` }} />
      </div>
      {said ? (
        <p className="mt-1 text-[13px] leading-[18px]">{said}</p>
      ) : (
        <div className="flex justify-between gap-3 mt-1.5 font-num text-[12.5px] leading-[17px]">
          <span className="text-violet">
            {a.text} {a.unit}
          </span>
          <span className="text-ink-soft">
            {b.text} {b.unit} in total
          </span>
        </div>
      )}
    </div>
  );
}

/** One of the record's values, a row that asks where it comes from. Long words and lists take their own line under the label. */
export function ValueRow({ v, label, as }: { v: SheetValue; label?: string; /** How it is written in the column it stands in. */ as?: Shown }) {
  const investigate = useSheet((s) => s.investigate);
  const on = useSheet((s) => s.value === v.ref);
  const drafted = useSheet((s) => {
    const d = s.sheet?.runId ? s.drafts[s.sheet.runId] : undefined;
    return v.settable ? d?.changes.find((c) => c.key === v.settable) : undefined;
  });
  const list = listed(v.value);
  const long = typeof v.value === 'string' && v.value.length > 24;
  return (
    <button type="button" className={cx('of-row', long && '!grid-cols-1')} data-on={on} onClick={() => void investigate(v.ref)} data-testid="value-row" data-ref={v.ref} title={v.note ?? undefined}>
      <span className="text-ink-soft break-words">{label ?? v.label}</span>
      <span className={cx('min-w-0', !long && 'text-right')}>
        {list ? (
          <span className="font-num text-ink" title={recorded(v)}>
            {list.slice(0, 3).join(', ')} <span className="font-sans text-ink-soft">and {list.length - 3} more</span>
          </span>
        ) : (
          <Reading v={v} as={as} />
        )}
        {v.impossible && (
          <span className="block text-[12px] leading-[16px] text-signal-error" data-testid="value-impossible" title={v.impossible}>
            physically impossible
          </span>
        )}
        {drafted && (
          <span className="block text-violet">
            <span aria-hidden>→ </span>
            <Reading v={{ ...drafted, unitBasis: v.unitBasis }} />
            <span className="sr-only"> proposed</span>
          </span>
        )}
      </span>
    </button>
  );
}

/** Values one under the other, the heat, the mass and the money among them each in one unit down the list. */
export function ValueRows({ list }: { list: SheetValue[] }) {
  const units = useSheet((s) => s.units);
  const write = columnsOf(list, units);
  return list.map((v) => <ValueRow key={v.ref} v={v} as={write(v)} />);
}

export function Section({ title, count, open: first = true, children, id, folded }: { title: string; count?: number; open?: boolean; children: ReactNode; id?: string; /** What stays in sight while it is closed. */ folded?: ReactNode }) {
  const [open, setOpen] = useState(first);
  const body = useId();
  return (
    <section className="border-t border-line py-3" id={id}>
      <button type="button" className="w-full min-h-6 -my-0.5 flex items-center gap-1.5 text-left" aria-expanded={open} aria-controls={body} onClick={() => setOpen(!open)}>
        {open ? <ChevronDown size={14} className="text-ink-soft shrink-0" aria-hidden /> : <ChevronRight size={14} className="text-ink-soft shrink-0" aria-hidden />}
        <span className="of-label">{title}</span>
        {count !== undefined && <span className="font-num text-[12px] text-ink-soft">{count}</span>}
      </button>
      {open && (
        <div id={body} className="pt-1.5">
          {children}
        </div>
      )}
      {!open && folded}
    </section>
  );
}

export interface Act {
  label: string;
  run: () => void;
  /** Why it cannot run now, with how to make it so. */
  blocked?: string | null;
  keys?: string;
  icon?: ReactNode;
}

/** Up to three actions, and the rest behind a labelled menu. */
export function Actions({ first, more }: { first: Act[]; more?: Act[] }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {first.slice(0, 3).map((a) => (
        <button key={a.label} type="button" className="btn btn-sm" disabled={!!a.blocked} title={a.blocked ?? (a.keys ? `${a.label} (${a.keys})` : undefined)} onClick={a.run}>
          {a.icon}
          {a.label}
        </button>
      ))}
      {more && more.length > 0 && (
        <Popover
          openOnHover={false}
          width={248}
          label="More actions"
          trigger={(p) => (
            <button {...p} type="button" className="btn btn-sm" aria-label="More actions">
              <MoreHorizontal size={14} aria-hidden /> More
            </button>
          )}
        >
          <ul className="-m-1" aria-label="More actions">
            {more.map((a) => (
              <li key={a.label}>
                <button
                  type="button"
                  className="w-full text-left rounded px-2 py-1.5 text-[13px] hover:bg-ink/5 disabled:opacity-60 disabled:hover:bg-transparent"
                  disabled={!!a.blocked}
                  onClick={(e) => {
                    a.run();
                    // The menu has done its work; the page's own dismissal closes it.
                    e.currentTarget.ownerDocument.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
                  }}
                >
                  <span className="flex justify-between gap-3">
                    {a.label}
                    {a.keys && <span className="kbd">{a.keys}</span>}
                  </span>
                  {a.blocked && <span className="block text-caption text-ink-soft">{a.blocked}</span>}
                </button>
              </li>
            ))}
          </ul>
        </Popover>
      )}
    </div>
  );
}

/** A document's page, opened at one of its passages when that is known. */
export const passageAt = (documentId: string, passageId?: string | null) => `/biorepo/paper/${documentId}${passageId ? `?section=${encodeURIComponent(passageId)}` : ''}`;

/** Postdoc's side of the panel, with the question box ready to type in. */
export function askAbout() {
  useSheet.getState().set({ side: 'postdoc', sideOpen: true });
  requestAnimationFrame(() => document.getElementById('sheet-ask')?.focus());
}

/** The words for a ref: a tag, or a value with the tag it is based on. */
export function refWords(sheet: FlowsheetSheet, ref: string): string {
  const p = parseRef(ref);
  if (!p) return ref;
  if (p.kind === 'run') return sheet.results.find((r) => r.ref === ref)?.label ?? p.id;
  if (p.kind === 'area') return sheet.areas.find((a) => a.id === p.id)?.label ?? p.id;
  const v = valueAt(sheet, ref);
  if (p.kind === 'loop') {
    const name = loopOf(sheet, p.id)?.label ?? p.id;
    return v ? `${v.label}, ${name.charAt(0).toLowerCase()}${name.slice(1)}` : name;
  }
  const st = p.kind === 'stream' ? sheet.streams.find((s) => s.key === p.id) : undefined;
  const name = p.kind === 'unit' ? p.id : `stream ${st?.id || st?.name || p.id}`;
  return p.rest ? `${v?.label ?? p.rest.replace('component.', '')} of ${name}` : name;
}

export function valueAt(sheet: FlowsheetSheet, ref: string): SheetValue | undefined {
  const p = parseRef(ref);
  if (!p) return undefined;
  if (p.kind === 'run') return sheet.results.find((r) => r.ref === ref);
  if (p.kind === 'unit') {
    const u = sheet.units.find((x) => x.id === p.id);
    return [...(u?.values ?? []), u?.duty, u?.costs.installed, u?.costs.purchase].find((v) => v?.ref === ref) ?? undefined;
  }
  if (p.kind === 'loop') {
    const l = loopOf(sheet, p.id);
    return [l?.load, l?.supply, l?.return, l?.flow, ...(l?.users ?? []).map((u) => u.flow)].find((v) => v?.ref === ref) ?? undefined;
  }
  return sheet.streams.find((x) => x.key === p.id)?.values.find((v) => v.ref === ref);
}
