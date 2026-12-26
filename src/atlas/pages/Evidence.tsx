// What a statement rests on: the source's own words, where they stand in it, and the way out to it.
import { ChevronDown, ExternalLink, X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode, type Ref } from 'react';
import { cx } from '@/components/ui';
import { POSITION, dateWord, factOf, figure, howExact, quantitiesOf, rounded, sourceOf, type ReferenceSite, type Review, type SiteQuantity, type SiteSource } from '../sites';

const UNREAD = 'This document could not be opened for this edition.';

/** One document: what it is, whose, of when, and whether it was read. */
export function SourceLine({ source, locator }: { source: SiteSource; locator?: string }) {
  return (
    <div className="text-[13px] leading-[19px]">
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

interface Shown {
  says: string;
  quote: string;
  translated?: string;
  source: string;
  locator: string;
  review: Review;
  footing?: string;
  quantities: SiteQuantity[];
  asWritten?: string;
}
function shown(site: ReferenceSite, key: string): Shown | null {
  const p = site.position;
  if (key === POSITION) return { says: `${p.pointIs}.`, quote: p.quote, translated: p.translated, source: p.source, locator: p.locator, review: p.review, quantities: [], footing: howExact(site), asWritten: p.asWritten };
  const f = factOf(site, key);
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
      <span className="block text-[12.5px] leading-[17px] text-ink-soft">{q.measures}</span>
    </span>
  );
}

/** The evidence for one statement. `says` is left out where the statement stands right above it. */
export function Evidence({ site, fact, says = true }: { site: ReferenceSite; fact: string; says?: boolean }) {
  const e = shown(site, fact);
  const source = e && sourceOf(site, e.source);
  if (!e || !source) return null;
  return (
    <div className="space-y-2" data-testid="evidence" data-fact={fact}>
      {says && <p className="text-[13.5px] leading-[20px]">{e.says}</p>}
      {e.quantities.map((q) => (
        <Quantity key={q.measures} q={q} />
      ))}
      {e.asWritten && (
        <p className="text-[12.5px] leading-[18px] text-ink-soft">
          Written as <span className="font-num text-ink break-words">{e.asWritten}</span>
        </p>
      )}
      {e.quote ? (
        <blockquote className="at-quote">
          <p>{e.quote}</p>
          {e.translated && <p className="mt-1 text-ink-soft">In English: {e.translated}</p>}
        </blockquote>
      ) : (
        <p className="at-quote text-ink-soft">No words to quote: nobody has read this document for this edition. The figure came with the reference.</p>
      )}
      <SourceLine source={source} locator={e.locator} />
    </div>
  );
}

/** A row that says something and opens what it rests on, in place. */
export function Sourced({ site, fact, open, onToggle, label, children, says = false }: { site: ReferenceSite; fact: string; open: boolean; onToggle: () => void; label?: string; children: ReactNode; says?: boolean }) {
  const id = useId();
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
      <button type="button" className="at-row" aria-expanded={open} aria-controls={id} onClick={onToggle} data-testid="opens-source" data-fact={fact}>
        {label && <span className="at-label">{label}</span>}
        <span className="flex-1 min-w-0">{children}</span>
        <span className="at-source" aria-hidden>
          Source <ChevronDown size={13} className={cx('transition-transform motion-reduce:transition-none', open && 'rotate-180')} />
        </span>
        <span className="sr-only">: {open ? 'close its source' : 'open its source'}</span>
      </button>
      <div id={id} hidden={!open} className="px-2.5 pb-3 pt-1">
        {open && <Evidence site={site} fact={fact} says={says} />}
      </div>
    </div>
  );
}

/** The facts behind something pressed, beside it: a column on a wide window, a sheet from the foot on a narrow one. */
export function EvidencePanel({ site, title, facts, sources, onClose, box }: { site: ReferenceSite; title: string; facts: string[]; sources?: string[]; onClose: () => void; box?: Ref<HTMLElement> }) {
  return (
    <section ref={box} tabIndex={-1} className="at-panel of-float outline-none" aria-label={`What this rests on: ${title}`} data-testid="evidence-panel">
      <header className="flex items-start gap-2 px-4 pt-3 pb-2 border-b border-line">
        <div className="flex-1 min-w-0">
          <div className="text-[12.5px] text-ink-soft">What this rests on</div>
          <h2 className="text-[15px] leading-[20px] font-semibold">{title}</h2>
        </div>
        <button type="button" className="of-tool -mr-2 -mt-1" onClick={onClose} aria-label="Close what this rests on">
          <X size={17} aria-hidden />
        </button>
      </header>
      <div className="overflow-y-auto min-h-0 px-4 divide-y divide-line">
        {facts.map((f) => (
          <div key={f} className="py-3">
            <Evidence site={site} fact={f} />
          </div>
        ))}
        {sources?.map((id) => {
          const source = sourceOf(site, id);
          return source && (
            <div key={id} className="py-3">
              <SourceLine source={source} />
            </div>
          );
        })}
      </div>
    </section>
  );
}
