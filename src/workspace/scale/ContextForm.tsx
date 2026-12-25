// The form for what stands round the plant: one record, from one source a person names. It stands in the side panel, so the
// map it changes stays in sight. What is typed goes to this project's own service when it is kept, and to nowhere else.
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Plus, X } from 'lucide-react';
import { reviewerName, timeId, useStore } from '@/store';
import { cx } from '@/components/ui';
import { draftProblems, KINDS, recordOf, SPAN_UNITS, type ContextDraft, type ContextKind, type DraftField } from '@/lib/contexts';
import { TITLE } from '../Head';
import { goWhenPlaced, useScale } from './store';

const ORDER: (DraftField | 'by')[] = ['name', 'source', 'sourceUrl', 'span', 'latitude', 'longitude', 'readings', 'standing', 'by'];

export function ContextForm() {
  const form = useScale((s) => s.form)!;
  const setForm = useScale((s) => s.setForm);
  const known = useStore((x) => (x.reviewer ? x.reviewer : (reviewerName() ?? '')));
  const setReviewer = useStore((x) => x.setReviewerName);
  const keep = useStore((x) => x.keepContext);
  const [by, setBy] = useState('');
  const [asked, setAsked] = useState(!known);
  const [tried, setTried] = useState(false);
  const root = useRef<HTMLFormElement>(null);
  const id = useId();
  const d = form.draft;
  const put = (patch: Partial<ContextDraft>) => setForm({ draft: { ...d, ...patch }, open: true });
  const problems: Partial<Record<DraftField | 'by', string>> = { ...draftProblems(d), ...(known || by.trim() ? {} : { by: 'A record is kept in a person’s name.' }) };
  const says = (f: DraftField | 'by') => (tried ? problems[f] : undefined);
  const at = (f: string) => `${id}-${f}`;
  useEffect(() => {
    root.current?.querySelector<HTMLElement>('select')?.focus({ preventScroll: true });
  }, []);

  const submit = () => {
    setTried(true);
    const first = ORDER.find((f) => problems[f]);
    if (first) {
      requestAnimationFrame(() => {
        const el = document.getElementById(at(first));
        el?.scrollIntoView({ block: 'center' });
        el?.focus();
      });
      return;
    }
    const name = known || by.trim();
    if (!known) setReviewer(name);
    const record = recordOf(d, d.id ?? timeId('ctx'), name, new Date().toISOString());
    goWhenPlaced(record.id);
    keep(record);
    setForm(null);
    useScale.setState({ removed: null });
  };

  const field = (f: DraftField, label: string, more: { hint?: string; placeholder?: string; mode?: 'decimal' | 'url'; className?: string } = {}) => (
    <Field id={at(f)} label={label} hint={more.hint} problem={says(f)} className={more.className}>
      <input
        id={at(f)}
        className="input w-full"
        value={d[f as 'name']}
        inputMode={more.mode}
        placeholder={more.placeholder}
        aria-invalid={!!says(f)}
        aria-describedby={says(f) || more.hint ? `${at(f)}-says` : undefined}
        onChange={(e) => put({ [f]: e.target.value })}
        data-testid={`context-${f}`}
      />
    </Field>
  );
  const reading = (i: number, patch: Partial<ContextDraft['readings'][number]>) => put({ readings: d.readings.map((r, j) => (i === j ? { ...r, ...patch } : r)) });

  return (
    <form
      ref={root}
      className="p-4 space-y-4"
      noValidate
      aria-label={d.id ? `Edit ${d.name}` : 'Add what stands round the plant'}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        e.preventDefault();
        setForm({ draft: d, open: false });
      }}
      data-testid="context-form"
    >
      <div>
        <h2 className={TITLE}>{d.id ? `Edit ${d.name || 'the record'}` : 'Add what stands round the plant'}</h2>
        <p className="text-[13px] leading-[19px] text-ink-soft mt-1">Kept with this project, from a source you name. Nothing here is sent to an outside service, and no run reads it.</p>
      </div>

      <Field id={at('kind')} label="What it is">
        <select id={at('kind')} className="input w-full" value={d.kind} onChange={(e) => put({ kind: e.target.value as ContextKind })} data-testid="context-kind">
          {KINDS.map((k) => (
            <option key={k.id} value={k.id}>
              {k.label}
            </option>
          ))}
        </select>
      </Field>
      {field('name', 'Name')}

      <Group title="Source">
        {field('source', 'Where these facts come from', { hint: 'The publisher, the document and its table or page.' })}
        {field('sourceUrl', 'Its address', { mode: 'url', placeholder: 'https://' })}
        <div className="grid grid-cols-2 gap-3">
          <Field id={at('date')} label="Its date">
            <input id={at('date')} className="input w-full" value={d.date} onChange={(e) => put({ date: e.target.value })} data-testid="context-date" />
          </Field>
          <Field id={at('scope')} label="Area it speaks for">
            <input id={at('scope')} className="input w-full" value={d.scope} onChange={(e) => put({ scope: e.target.value })} data-testid="context-scope" />
          </Field>
        </div>
      </Group>

      <Group title="Size and place" says="Leave these empty where the source states none. A record without a size is shown as a card.">
        <Field id={at('span')} label="How far across" problem={says('span')}>
          <div className="flex gap-2">
            <input id={at('span')} className="input flex-1 min-w-0" inputMode="decimal" value={d.span} aria-invalid={!!says('span')} aria-describedby={says('span') ? `${at('span')}-says` : undefined} onChange={(e) => put({ span: e.target.value })} data-testid="context-span" />
            <select className="input w-[84px]" aria-label="Unit of length" value={d.spanUnit} onChange={(e) => put({ spanUnit: e.target.value })} data-testid="context-span-unit">
              {[...new Set([...SPAN_UNITS, d.spanUnit])].map((u) => (
                <option key={u}>{u}</option>
              ))}
            </select>
          </div>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          {field('latitude', 'Latitude of its middle', { mode: 'decimal', hint: 'Degrees, south below zero' })}
          {field('longitude', 'Longitude', { mode: 'decimal', hint: 'Degrees, west below zero' })}
        </div>
      </Group>

      <Group title="Readings" says="Numbers the source gives, such as a mean temperature or a flow, each with its unit.">
        {d.readings.map((r, i) => (
          <fieldset key={i} className="rounded-md border border-line p-2.5 grid grid-cols-[minmax(0,1fr)_84px_84px] gap-2 relative">
            <legend className="sr-only">Reading {i + 1}</legend>
            <div className="col-span-3 flex gap-2">
              <input id={i === 0 ? at('readings') : undefined} className="input flex-1 min-w-0" aria-label={`Reading ${i + 1}: what it is`} placeholder="What it is" value={r.label} onChange={(e) => reading(i, { label: e.target.value })} data-testid="context-reading-label" />
              <button type="button" className="w-8 h-8 grid place-items-center rounded-md text-ink-soft hover:text-ink hover:bg-ink/[0.07]" aria-label={`Take reading ${i + 1} away`} onClick={() => put({ readings: d.readings.filter((_, j) => j !== i) })}>
                <X size={14} aria-hidden />
              </button>
            </div>
            <input className="input min-w-0" aria-label={`Reading ${i + 1}: period`} placeholder="Period" value={r.period} onChange={(e) => reading(i, { period: e.target.value })} />
            <input className="input min-w-0" aria-label={`Reading ${i + 1}: number`} placeholder="Number" inputMode="decimal" value={r.value} onChange={(e) => reading(i, { value: e.target.value })} data-testid="context-reading-value" />
            <input className="input min-w-0" aria-label={`Reading ${i + 1}: unit`} placeholder="Unit" value={r.unit} onChange={(e) => reading(i, { unit: e.target.value })} data-testid="context-reading-unit" />
          </fieldset>
        ))}
        {says('readings') && <Problem id={at('readings')}>{says('readings')}</Problem>}
        <button type="button" className="btn btn-sm" onClick={() => put({ readings: [...d.readings, { label: '', value: '', unit: '', period: '' }] })} data-testid="context-reading-add">
          <Plus size={13} aria-hidden /> Add a reading
        </button>
      </Group>

      <Field id={at('note')} label="Note">
        <textarea id={at('note')} className="input w-full !h-auto py-1.5" rows={2} value={d.note} onChange={(e) => put({ note: e.target.value })} />
      </Field>

      <fieldset className="border-t border-line pt-3">
        <legend className="float-left w-full text-[13.5px] leading-[20px] font-semibold mb-2">
          {d.kind === 'site' ? 'Has someone verified this is the project’s site, or is it assumed for this study?' : 'Has someone verified this holds for the project’s site, or is it assumed for this study?'}
        </legend>
        <div className="clear-both space-y-1">
          {(['verified', 'assumed'] as const).map((v, i) => (
            <label key={v} className={cx('flex items-start gap-2 rounded-md border px-2.5 py-2 text-[13px] leading-[19px] cursor-pointer', d.standing === v ? 'border-violet bg-violet-wash/60' : 'border-line hover:border-ink/40')}>
              <input id={i === 0 ? at('standing') : undefined} type="radio" className="mt-[3px]" name={at('standing')} checked={d.standing === v} onChange={() => put({ standing: v })} data-testid={`context-${v}`} />
              <span>
                <span className="block font-medium">{v === 'verified' ? 'Verified' : 'Assumed for this study'}</span>
                <span className="block text-ink-soft">{v === 'verified' ? 'A person has checked it. The globe turns to a verified place.' : 'It stands in until someone checks it, and says so wherever it is shown.'}</span>
              </span>
            </label>
          ))}
        </div>
        {says('standing') && <Problem id={at('standing')}>{says('standing')}</Problem>}
      </fieldset>

      {asked && (
        <Field id={at('by')} label="Your name" hint="A record is kept in a person’s name." problem={says('by')}>
          <input id={at('by')} className="input w-full" autoComplete="name" value={known || by} onChange={(e) => setBy(e.target.value)} readOnly={!!known} data-testid="context-by" />
        </Field>
      )}
      <div className="flex items-center gap-2 pt-1">
        <button type="submit" className="btn btn-violet" data-testid="context-keep">
          {d.id ? 'Keep the changes' : 'Keep it with the project'}
        </button>
        <button type="button" className="btn" onClick={() => setForm(null)} data-testid="context-cancel">
          Cancel
        </button>
      </div>
      {known && !asked && (
        <p className="text-[12.5px] leading-[18px] text-ink-soft">
          Kept in the name of {known}.{' '}
          <button type="button" className="underline decoration-dotted underline-offset-2" onClick={() => { setReviewer(''); setAsked(true); }}>
            Change
          </button>
        </p>
      )}
    </form>
  );
}

function Group({ title, says, children }: { title: string; says?: string; children: ReactNode }) {
  return (
    <section className="border-t border-line pt-3 space-y-3">
      <div>
        <h3 className="text-[13.5px] leading-[20px] font-semibold">{title}</h3>
        {says && <p className="text-[12.5px] leading-[18px] text-ink-soft">{says}</p>}
      </div>
      {children}
    </section>
  );
}

function Problem({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={`${id}-says`} className="text-[12.5px] leading-[18px] text-signal-error mt-1" role="alert">
      {children}
    </p>
  );
}

function Field({ id, label, hint, problem, className, children }: { id: string; label: string; hint?: string; problem?: string; className?: string; children: ReactNode }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="block text-[12.5px] leading-[18px] font-medium mb-0.5">
        {label}
      </label>
      {children}
      {problem ? (
        <Problem id={id}>{problem}</Problem>
      ) : (
        hint && (
          <p id={`${id}-says`} className="text-[12px] leading-[17px] text-ink-soft mt-0.5">
            {hint}
          </p>
        )
      )}
    </div>
  );
}
