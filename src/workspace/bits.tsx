// Small pieces the workspace's panels share.
import { useId, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight, MoreHorizontal } from 'lucide-react';
import { Popover, cx } from '@/components/ui';
import { parseRef, type FlowsheetSheet, type SheetValue } from '@/lib/sheet';
import { recorded, showValue } from './format';
import { useSheet } from './state';

/** An object's tag, as the drawing writes it; choosing it goes there. */
export function Tag({ to, children, quiet, keepProbe }: { to: string; children: ReactNode; quiet?: boolean; keepProbe?: boolean }) {
  const goTo = useSheet((s) => s.goTo);
  const set = useSheet((s) => s.set);
  return (
    <button
      type="button"
      className={cx(
        'font-num text-[12px] leading-[18px] rounded px-1.5 py-px max-w-full truncate align-baseline',
        quiet ? 'border border-line bg-surface-1 hover:border-ink/50' : 'bg-ink text-surface-1 hover:bg-ink/80',
      )}
      onClick={() => goTo(to, { keepProbe })}
      onMouseEnter={() => set({ pointed: [to] })}
      onMouseLeave={() => set({ pointed: [] })}
      onFocus={() => set({ pointed: [to] })}
      onBlur={() => set({ pointed: [] })}
      title={`Show ${String(children)} on the sheet`}
    >
      {children}
    </button>
  );
}

/** A value with its unit; the record's own figure is its title. */
export function Reading({ v, strong }: { v: Pick<SheetValue, 'value' | 'unit'> & { difference?: boolean }; strong?: boolean }) {
  const units = useSheet((s) => s.units);
  const s = showValue(v, units);
  const missing = v.value === null || v.value === undefined;
  return (
    <span className={cx('whitespace-nowrap', missing ? 'text-ink-soft italic' : 'text-ink')} title={recorded(v)}>
      <span className={cx(typeof v.value === 'number' && 'font-num', strong && 'font-semibold')}>{s.text}</span>
      {s.unit && <span className="text-ink-soft ml-1">{s.unit}</span>}
    </span>
  );
}

/** One of the record's values, a row that asks where it comes from. */
export function ValueRow({ v, label }: { v: SheetValue; label?: string }) {
  const investigate = useSheet((s) => s.investigate);
  const on = useSheet((s) => s.value === v.ref);
  const drafted = useSheet((s) => {
    const d = s.sheet?.runId ? s.drafts[s.sheet.runId] : undefined;
    return v.settable ? d?.changes.find((c) => c.key === v.settable) : undefined;
  });
  return (
    <button type="button" className="of-row" data-on={on} onClick={() => void investigate(v.ref)} data-testid="value-row" data-ref={v.ref} title={v.note ?? undefined}>
      <span className="text-ink-soft break-words">{label ?? v.label}</span>
      <span className="text-right min-w-0">
        <Reading v={v} />
        {drafted && (
          <span className="block text-violet">
            <span aria-hidden>→ </span>
            <Reading v={drafted} />
            <span className="sr-only"> proposed</span>
          </span>
        )}
      </span>
    </button>
  );
}

export function Section({ title, count, open: first = true, children, id }: { title: string; count?: number; open?: boolean; children: ReactNode; id?: string }) {
  const [open, setOpen] = useState(first);
  const body = useId();
  return (
    <section className="border-t border-line py-3" id={id}>
      <button type="button" className="w-full flex items-center gap-1.5 text-left" aria-expanded={open} aria-controls={body} onClick={() => setOpen(!open)}>
        {open ? <ChevronDown size={14} className="text-ink-soft shrink-0" aria-hidden /> : <ChevronRight size={14} className="text-ink-soft shrink-0" aria-hidden />}
        <span className="of-label">{title}</span>
        {count !== undefined && <span className="font-num text-[12px] text-ink-soft">{count}</span>}
      </button>
      {open && (
        <div id={body} className="pt-1.5">
          {children}
        </div>
      )}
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

/** The words for a ref: a tag, or a value with the tag it stands on. */
export function refWords(sheet: FlowsheetSheet, ref: string): string {
  const p = parseRef(ref);
  if (!p) return ref;
  if (p.kind === 'run') return sheet.results.find((r) => r.ref === ref)?.label ?? p.id;
  if (p.kind === 'area') return sheet.areas.find((a) => a.id === p.id)?.label ?? p.id;
  const v = valueAt(sheet, ref);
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
  return sheet.streams.find((x) => x.key === p.id)?.values.find((v) => v.ref === ref);
}
