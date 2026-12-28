// What a statement depends on: the source's own words, where they are in it, and the way out to it.
import { ChevronDown, ExternalLink, X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode, type Ref } from 'react';
import { cx } from '@/components/ui';
import { OPERATOR, POSITION, dateWord, factOf, figure, operatorWords, quantitiesOf, rounded, sourceOf, type ReferenceSite, type Review, type Side, type SiteQuantity, type SiteSource } from '../sites';

const UNREAD = 'This document could not be opened for this edition.';

/** One document: what it is, whose, of when, and whether it was read. */
export function SourceLine({ source, locator }: { source: SiteSource; locator?: string }) {
  return (
    <div className="text-[13.5px] leading-[19px]">
      <a href={source.url} target="_blank" rel="noreferrer" className="at-out font-medium" data-testid="source-link">
        <span className="break-words">{source.title}</span>
        <ExternalLink size={13} className="inline ml-1 -mt-0.5 shrink-0" aria-hidden />
        <span className="sr-only"> (opens the document in a new tab)</span>
      </a>
      <div className="text-ink-soft">
        {source.publisher}, {dateWord(source.date)}
      </div>
      {locator && <div className="text-ink-soft">{locator}</div>}
      {source.readOn ? <div className="text-ink-soft">Read on {dateWord(source.readOn)}</div> : <div className="text-signal-warn font-medium">{UNREAD}</div>}
      {source.note && <div className="text-ink-soft">{source.note}</div>}
    </div>
  );
}

/** What evidence is asked for: a fact, the point or the operator by its key, or one side of a difference. */
export type Asked = string | Side;
interface Shown {
  says: string;
  quote: string | null;
  translated?: string;
  source: string;
  locator: string | null;
  review: Review;
  datedBy?: string;
  quantities: SiteQuantity[];
  asWritten?: string;
}
function shown(site: ReferenceSite, asked: Asked): Shown | null {
  if (typeof asked !== 'string') {
    if ('fact' in asked) return shown(site, asked.fact);
    if ('source' in asked) return { ...asked, review: 'read in the document', quantities: [] };
    const o = site.position.others.find((x) => x.source === asked.point);
    return o ? { ...o, says: `${o.pointIs}.`, quote: null, quantities: [] } : null;
  }
  const p = site.position;
  if (asked === POSITION) return { says: `${p.pointIs}.`, quote: p.quote, translated: p.translated, source: p.source, locator: p.locator, review: p.review, quantities: [], asWritten: p.asWritten };
  if (asked === OPERATOR) return { says: `${operatorWords(site)}.`, quote: null, source: site.operator.source, locator: null, review: 'read in the document', quantities: [] };
  const f = factOf(site, asked);
  return f && { ...f, quantities: quantitiesOf(f) };
}

/** What was written, then the same in SI where a factor turns one into the other. */
export function Quantity({ q, className }: { q: SiteQuantity; className?: string }) {
  return (
    <span className={cx('block', className)} data-testid="quantity">
      <span className="font-medium text-ink">
        <span className="font-num">{figure(q.value)}</span> {q.unit}
      </span>
      {q.converted && (
        <span className="text-ink-soft">
          , {rounded(q) ? 'about ' : 'or '}
          <span className="font-num">{figure(q.converted.value)}</span> {q.converted.unit}
        </span>
      )}
      <span className="block text-[12px] leading-[17px] text-ink-soft">{q.measures}</span>
    </span>
  );
}

/** The evidence for one statement. `says` is left out where the statement stands right above it. */
export function Evidence({ site, fact, says = true }: { site: ReferenceSite; fact: Asked; says?: boolean }) {
  const e = shown(site, fact);
  const source = e && sourceOf(site, e.source);
  if (!e || !source) return null;
  const lead = e.review !== 'read in the document';
  const lacks = [!e.quote && !e.asWritten && 'its exact words', !e.locator && 'its page'].filter(Boolean).join(' and ');
  return (
    <div className="space-y-2" data-testid="evidence" data-fact={typeof fact === 'string' ? fact : undefined}>
      {says && <p className="text-[13.5px] leading-[20px]">{e.says}</p>}
      {e.quantities.map((q) => (
        <Quantity key={q.measures} q={q} />
      ))}
      {e.asWritten && (
        <p className="text-[12px] leading-[18px] text-ink-soft">
          Written as <span className="font-num text-ink break-words">{e.asWritten}</span>
        </p>
      )}
      {e.quote ? (
        <blockquote className="at-quote">
          <p>{e.quote}</p>
          {e.translated && <p className="mt-1 text-ink-soft">In English: {e.translated}</p>}
        </blockquote>
      ) : (
        lead && <p className="at-quote text-ink-soft">No words to quote: nobody has read this document. The figure came with the reference.</p>
      )}
      {fact === 'position' && site.position.uncertaintyWhy && <p className="text-[13.5px] leading-[19px] text-ink-soft">{site.position.uncertaintyWhy}</p>}
      {e.datedBy && <p className="text-[13.5px] leading-[19px] text-ink-soft">{e.datedBy}</p>}
      <SourceLine source={source} locator={e.locator ?? undefined} />
      {!lead && lacks && (
        <p className="text-[13.5px] leading-[19px] text-ink-soft" data-testid="none-held">
          Kept here without {lacks}.
        </p>
      )}
    </div>
  );
}

/** A row that says something and opens what it depends on, in place. */
export function Sourced({ site, fact, open, onToggle, label, children, says = false }: { site: ReferenceSite; fact: string | string[]; open: boolean; onToggle: () => void; label?: string; children: ReactNode; says?: boolean }) {
  const id = useId();
  const facts = [fact].flat();
  const box = useRef<HTMLDivElement>(null);
  // What opens under the fold of a panel is brought up, its own line first.
  useEffect(() => {
    const el = box.current;
    const pane = open && el?.closest<HTMLElement>('.overflow-y-auto');
    if (!el || !pane) return;
    const [e, p] = [el.getBoundingClientRect(), pane.getBoundingClientRect()];
    if (e.bottom > p.bottom) pane.scrollTop += Math.min(e.top - p.top, e.bottom - p.bottom);
  }, [open]);
  return (
    <div ref={box} className="at-sourced" data-open={open || undefined}>
      <button type="button" className="at-row" aria-expanded={open} aria-controls={id} onClick={onToggle} data-testid="opens-source" data-fact={facts[0]}>
        {label && <span className="at-label">{label}</span>}
        <span className="flex-1 min-w-0">{children}</span>
        <span className="at-source" aria-hidden>
          Source <ChevronDown size={13} className={cx('transition-transform motion-reduce:transition-none', open && 'rotate-180')} />
        </span>
        <span className="sr-only">: {open ? 'close its source' : 'open its source'}</span>
      </button>
      <div id={id} hidden={!open} className="px-2.5 pb-3 pt-1 space-y-4">
        {open && facts.map((f) => <Evidence key={f} site={site} fact={f} says={says} />)}
      </div>
    </div>
  );
}

/** The facts behind something pressed, alongside it: a column on a wide window, a sheet from the foot on a narrow one. */
export function EvidencePanel({ site, title, facts, onClose, box }: { site: ReferenceSite; title: string; facts: Asked[]; onClose: () => void; box?: Ref<HTMLElement> }) {
  return (
    <section ref={box} tabIndex={-1} className="at-panel of-float outline-none" aria-label={`What this rests on: ${title}`} data-testid="evidence-panel">
      <header className="flex items-start gap-2 px-4 pt-3 pb-2 border-b border-line">
        <div className="flex-1 min-w-0">
          <div className="text-[12px] text-ink-soft">What this rests on</div>
          <h2 className="text-[15px] leading-[20px] font-semibold">{title}</h2>
        </div>
        <button type="button" className="of-tool -mr-2 -mt-1" onClick={onClose} aria-label="Close what this rests on">
          <X size={17} aria-hidden />
        </button>
      </header>
      <div className="overflow-y-auto min-h-0 px-4 divide-y divide-line">
        {facts.map((f, i) => (
          <div key={i} className="py-3">
            <Evidence site={site} fact={f} />
          </div>
        ))}
      </div>
    </section>
  );
}
