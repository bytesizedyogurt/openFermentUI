// Shared UI primitives. Border-first elevation; one shadow reserved for overlays.
import React, { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X, AlertTriangle, Info, CheckCircle2, XCircle } from 'lucide-react';
import { useStore } from '@/store';
import { navigate, href } from '@/router';

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

// ── Page scaffolding ───────────────────────────────────────────────────

const PAGE_WIDTH = { reading: 'max-w-[760px]', page: 'max-w-[1200px]', wide: 'max-w-[1600px]' };

/** The width and padding of a page under the bar. */
export function PageFrame({ width, children }: { width: keyof typeof PAGE_WIDTH; children: ReactNode }) {
  return (
    <div className="p-5">
      <div className={cx(PAGE_WIDTH[width], 'mx-auto')}>{children}</div>
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
  eyebrow,
  wrap = false,
}: {
  /** null mounts the screen under an owner's header — see the note below. */
  title: ReactNode | null;
  subtitle?: ReactNode;
  actions?: ReactNode;
  eyebrow?: ReactNode;
  /** The actions go below the title where the two do not fit side by side (a tablet's 810 px). */
  wrap?: boolean;
}) {
  return (
    <div className={cx('flex items-start justify-between mb-5', wrap ? 'flex-wrap gap-x-6 gap-y-3' : 'gap-6')}>
      <div className={cx('min-w-0', wrap && 'flex-1 basis-[22rem]')}>
        {eyebrow && (
          <div className="text-caption uppercase tracking-wide text-ink-soft mb-1">{eyebrow}</div>
        )}
        {/* A null title is a screen mounted inside an owner that already has a header. The
            actions still belong on screen, so the row survives and only the heading is dropped —
            an empty <h1> would hold its line height and leave a gap nobody can explain. */}
        {title !== null && title !== undefined && (
          // A long name with no spaces breaks, clear of the actions.
          <h1 className="text-page-title font-semibold leading-tight [overflow-wrap:anywhere]">{title}</h1>
        )}
        {subtitle && <div className="text-body text-ink-soft mt-1 max-w-3xl">{subtitle}</div>}
      </div>
      {actions && <div className={cx('flex items-center gap-2', wrap ? 'flex-wrap' : 'shrink-0')}>{actions}</div>}
    </div>
  );
}

export function Card({
  children,
  className,
  grid,
  ...rest
}: { children: ReactNode; className?: string; grid?: boolean } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cx('card', grid && 'of-grid', className)} {...rest}>
      {children}
    </div>
  );
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 mb-2">
      <h2 className="text-section-title font-semibold">{children}</h2>
      {right}
    </div>
  );
}

/**
 * What a region says in place of its content. `empty`: there is none yet. `loading`: a request is out. `unavailable`:
 * something it needs is absent. `failed`: a request or a run failed. A value the record leaves out is said beside its
 * label, in the row that would hold it.
 */
export function StateBlock({
  state = 'empty',
  title,
  body,
  action,
  icon,
}: {
  state?: 'empty' | 'loading' | 'unavailable' | 'failed';
  title: string;
  body?: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  if (state !== 'empty')
    return (
      <div className={cx('text-body', state === 'failed' ? 'rounded-card border border-signal-error/40 px-4 py-3 max-w-[760px]' : 'text-ink-soft')} role={state === 'failed' ? 'alert' : 'status'}>
        <p className={state === 'failed' ? 'font-medium' : undefined}>{title}</p>
        {body && <div className="mt-1">{body}</div>}
        {action && <div className="mt-2">{action}</div>}
      </div>
    );
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-6 gap-2">
      {icon && <div className="text-ink-soft mb-1">{icon}</div>}
      <div className="font-medium">{title}</div>
      {body && <div className="text-body text-ink-soft max-w-md">{body}</div>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

// ── Buttons ────────────────────────────────────────────────────────────

export function Button({
  children,
  variant = 'default',
  size,
  className,
  ...rest
}: {
  children: ReactNode;
  variant?: 'default' | 'primary';
  size?: 'sm';
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      className={cx('btn', variant === 'primary' && 'btn-primary', size === 'sm' && 'btn-sm', className)}
      {...rest}
    >
      {children}
    </button>
  );
}

export function LinkButton({
  to,
  children,
  variant,
  size,
  className,
}: {
  to: string;
  children: ReactNode;
  variant?: 'default' | 'primary';
  size?: 'sm';
  className?: string;
}) {
  return (
    <a
      href={href(to)}
      className={cx('btn', variant === 'primary' && 'btn-primary', size === 'sm' && 'btn-sm', className)}
    >
      {children}
    </a>
  );
}

// ── Popover (hover/click, portal-positioned) ───────────────────────────

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]';

/** A choice made in a panel puts it away, as Escape does. */
export const closePopover = (e: React.MouseEvent<HTMLElement>) => e.currentTarget.ownerDocument.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

export function Popover({
  trigger,
  children,
  width = 340,
  openOnHover = true,
  label,
}: {
  trigger: (props: { ref: React.Ref<HTMLButtonElement>; onClick: (e: React.MouseEvent) => void; onMouseEnter: () => void; onMouseLeave: () => void; 'aria-expanded': boolean }) => ReactNode;
  children: ReactNode;
  width?: number;
  openOnHover?: boolean;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0, maxHeight: 0 });
  const ref = useRef<HTMLButtonElement>(null);
  const timer = useRef<number>();
  const panelRef = useRef<HTMLDivElement>(null);
  /** The pointer resting on the button opened the panel, so the first press keeps it open. */
  const rested = useRef(false);
  /** A key press opened the panel. */
  const keyed = useRef(false);

  // The panel opens below its trigger, or above it when the room above is the
  // larger and the panel outgrows the room below; either way it stays 8 px
  // inside the window and scrolls within the room it has.
  const place = () => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const below = r.bottom + 6;
    const left = Math.max(8, Math.min(window.innerWidth - width - 8, r.left));
    const tall = panelRef.current?.scrollHeight ?? 260;
    const roomBelow = window.innerHeight - below - 8;
    const roomAbove = r.top - 6 - 8;
    const flipUp = tall > roomBelow && roomAbove > roomBelow;
    const room = Math.max(80, flipUp ? roomAbove : roomBelow);
    const top = flipUp ? Math.max(8, r.top - 6 - Math.min(tall, room)) : below;
    setPos({ top, left, maxHeight: room });
  };

  /** Closed from inside: the keyboard goes back to where it stood, on the button or wherever a key opened this from. */
  const from = useRef<HTMLElement | null>(null);
  const leave = () => {
    const back = from.current?.isConnected && from.current !== document.body ? from.current : ref.current;
    if (panelRef.current?.contains(document.activeElement)) back?.focus({ preventScroll: true });
    setOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    place();
    // The dialog that asks for a name is over the panel, which waits as it is for the answer.
    const outside = (at: EventTarget | null) =>
      !ref.current?.contains(at as Node) && !panelRef.current?.contains(at as Node) && !(at as Element | null)?.closest?.('[data-ask-name]');
    const close = (e: MouseEvent) => outside(e.target) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && leave();
    // The keyboard has gone on to something else, such as Find.
    const gone = (e: FocusEvent) => outside(e.target) && setOpen(false);
    from.current = document.activeElement as HTMLElement | null;
    // A panel a press opened takes the keyboard with it, since it is at the end of the page; a key's press of a
    // button that also opens on hover does the same.
    if (!openOnHover || keyed.current) panelRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus({ preventScroll: true });
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', esc);
    window.addEventListener('focusin', gone);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', esc);
      window.removeEventListener('focusin', gone);
      window.removeEventListener('scroll', place, true);
    };
  }, [open]);

  return (
    <>
      {trigger({
        ref,
        onClick: (e) => {
          window.clearTimeout(timer.current);
          // A key's click has no count of presses.
          keyed.current = e.detail === 0;
          const keep = rested.current;
          rested.current = false;
          setOpen((o) => keep || !o);
        },
        onMouseEnter: () => {
          if (!openOnHover) return;
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => {
            if (!panelRef.current) {
              rested.current = true;
              keyed.current = false;
            }
            setOpen(true);
          }, 180);
        },
        onMouseLeave: () => {
          if (!openOnHover) return;
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => setOpen(false), 260);
        },
        'aria-expanded': open,
      })}
      {open &&
        createPortal(
          <div
            ref={panelRef}
            role="dialog"
            aria-label={label}
            className="fixed z-50 overlay rounded-card p-3 anim-in text-body"
            style={{ top: pos.top, left: pos.left, width, maxHeight: pos.maxHeight || undefined, overflowY: 'auto' }}
            onMouseEnter={() => window.clearTimeout(timer.current)}
            onMouseLeave={() => {
              if (!openOnHover) return;
              timer.current = window.setTimeout(() => setOpen(false), 200);
            }}
            onKeyDown={(e) => {
              // Tab past either end goes back to the button.
              if (e.key !== 'Tab') return;
              const all = [...e.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)];
              if (e.target !== (e.shiftKey ? all[0] : all[all.length - 1])) return;
              e.preventDefault();
              leave();
            }}
          >
            {children}
          </div>,
          document.body,
        )}
    </>
  );
}

// ── Sheet (right-side drawer) ──────────────────────────────────────────

/** A dialog's keyboard: focus moves into it once, Tab stays inside it, Escape closes it, and focus goes back once it closes. */
function useDialogKeys(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  // The keyboard comes in once and goes back once, however often the page around it is drawn.
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    if (!ref.current?.contains(prev)) ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      // Find is over it with its own keys.
      if (useStore.getState().ui.paletteOpen) return;
      if (e.key === 'Escape') close.current();
      if (e.key === 'Tab' && ref.current) {
        const f = [
          ...ref.current.querySelectorAll<HTMLElement>(
            'button, [href], input, select, textarea, summary, [tabindex]:not([tabindex="-1"])',
          ),
        ].filter((x) => !x.matches(':disabled') && x.getClientRects().length > 0);
        if (f.length === 0) return;
        const first = f[0];
        const last = f[f.length - 1];
        const at = document.activeElement;
        // Tab takes a group of radio buttons as one stop.
        const on = (end: HTMLElement) =>
          at === end || (end instanceof HTMLInputElement && at instanceof HTMLInputElement && end.type === 'radio' && at.type === 'radio' && at.name === end.name);
        if (e.shiftKey && (on(first) || at === ref.current)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && on(last)) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      prev?.focus();
    };
  }, [open]);
  return ref;
}

export function Sheet({
  open,
  onClose,
  title,
  children,
  width = 560,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  width?: number;
}) {
  const ref = useDialogKeys(open, onClose);
  const titleId = useId();

  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-ink/25" onClick={onClose} />
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative h-full overflow-y-auto bg-surface-1 border-l border-line anim-in"
        style={{ width: Math.min(width, window.innerWidth - 24) }}
      >
        <div className="sticky top-0 bg-surface-1 border-b border-line px-4 py-3 flex items-center justify-between gap-4 z-10">
          <div id={titleId} className="text-section-title font-semibold">{title}</div>
          <button className="btn btn-sm" onClick={onClose} aria-label="Close">
            <X size={14} />
          </button>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

// ── Modal (centered, for confirms) ─────────────────────────────────────

export function Modal({
  open,
  onClose,
  title,
  children,
  width = 460,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  width?: number;
}) {
  const ref = useDialogKeys(open, onClose);
  const titleId = useId();
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-ink/30" onClick={onClose} />
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative overlay rounded-card anim-in"
        style={{ width: Math.min(width, window.innerWidth - 32) }}
      >
        <div id={titleId} className="px-4 py-3 border-b border-line text-section-title font-semibold">
          {title}
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

// ── Toasts ──────────────────────────────────────────────────────

const TOAST_ICON = {
  info: Info,
  success: CheckCircle2,
  warn: AlertTriangle,
  error: XCircle,
};
const TOAST_COLOR = {
  info: 'text-signal-info',
  success: 'text-accent',
  warn: 'text-signal-warn',
  error: 'text-signal-error',
};

export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  const dismiss = useStore((s) => s.dismissToast);
  return (
    <div className="fixed bottom-4 right-4 z-[70] flex flex-col gap-2 w-[340px]" aria-live="polite">
      {toasts.map((t) => {
        const Icon = TOAST_ICON[t.kind];
        return (
          <div key={t.id} className="overlay rounded-card p-3 flex items-start gap-2 anim-in">
            <Icon size={16} className={cx('mt-[2px] shrink-0', TOAST_COLOR[t.kind])} />
            {/* A long unbroken word (a document's id, an address) breaks inside the toast, so its buttons stay in it. */}
            <div className="flex-1 min-w-0 text-body break-words [overflow-wrap:anywhere]">{t.text}</div>
            {t.href && (
              <button
                className="btn btn-sm shrink-0"
                onClick={() => {
                  navigate(t.href!.replace(/^#/, ''));
                  dismiss(t.id);
                }}
              >
                {t.hrefLabel ?? 'Open'}
              </button>
            )}
            <button className="shrink-0 text-ink-soft hover:text-ink" onClick={() => dismiss(t.id)} aria-label="Dismiss">
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

// ── Small display helpers ──────────────────────────────────────────────

export function Stat({
  label,
  value,
  unit,
  sub,
  className,
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  sub?: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <div className="text-caption uppercase tracking-wide text-ink-soft">{label}</div>
      <div className="font-num text-display leading-tight">
        {value}
        {unit && <span className="text-section-title text-ink-soft ml-1">{unit}</span>}
      </div>
      {sub && <div className="text-caption text-ink-soft mt-0.5">{sub}</div>}
    </div>
  );
}

export function Bar({ value, max = 1, className }: { value: number; max?: number; className?: string }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div className="h-1.5 w-full rounded-full bg-ink-soft/15 overflow-hidden">
      <div className={cx('h-full rounded-full bg-accent', className)} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Callout({
  kind = 'info',
  title,
  children,
}: {
  kind?: 'info' | 'warn' | 'error';
  title?: string;
  children: ReactNode;
}) {
  const color =
    kind === 'warn'
      ? 'border-signal-warn/40 bg-signal-warn/[0.07]'
      : kind === 'error'
        ? 'border-signal-error/40 bg-signal-error/[0.07]'
        : 'border-signal-info/40 bg-signal-info/[0.07]';
  const Icon = kind === 'info' ? Info : AlertTriangle;
  const iconColor =
    kind === 'warn' ? 'text-signal-warn' : kind === 'error' ? 'text-signal-error' : 'text-signal-info';
  return (
    <div className={cx('rounded-card border p-3 flex gap-2', color)}>
      <Icon size={16} className={cx('mt-[2px] shrink-0', iconColor)} />
      <div className="text-body">
        {title && <div className="font-medium mb-0.5">{title}</div>}
        {children}
      </div>
    </div>
  );
}

/** Explainer popover trigger — the ambient-pedagogy affordance. */
export function Explain({ children, label = 'What is this?', width = 320 }: { children: ReactNode; label?: string; width?: number }) {
  return (
    <Popover
      label={label}
      width={width}
      trigger={(p) => (
        <button
          {...p}
          className="inline-flex items-center justify-center w-[15px] h-[15px] rounded-full border border-line text-[10px] text-ink-soft hover:border-accent hover:text-accent align-middle"
          aria-label={label}
        >
          ?
        </button>
      )}
    >
      <div className="text-body leading-relaxed">{children}</div>
    </Popover>
  );
}
