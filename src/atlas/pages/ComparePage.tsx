// Two plants side by side: what each takes, how it is processed, what its point is, and what its documents give. Every
// cell opens its source. Nothing is ranked and nothing is added up.
import { ArrowLeft, ArrowLeftRight, MapPin, Replace } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { KINDS, dateWord, evidenceSpan, howExact, quantityRows, type ReferenceSite } from '../sites';
import { Quantity, Sourced } from './Evidence';
import { NO_MODEL, at, go } from './words';

export function ComparePage({ a, b, onChange }: { a: ReferenceSite; b: ReferenceSite; onChange: (kept: ReferenceSite) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const page = useRef<HTMLDivElement>(null);
  const sites = [a, b];
  useEffect(() => {
    page.current?.scrollTo({ top: 0 });
    page.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      setOpen(null);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [open]);

  const cell = (site: ReferenceSite, fact: string, words: ReactNode, key = fact) => {
    const id = `${site.id}:${key}`;
    return (
      <Sourced key={id} site={site} fact={fact} open={open === id} onToggle={() => setOpen(open === id ? null : id)} says>
        {words}
      </Sourced>
    );
  };
  const quiet = (words: string) => <p className="px-2.5 py-1.5 text-ink-soft">{words}</p>;
  const row = (label: string, cells: [ReactNode, ReactNode], note?: string) => (
    <div className="at-pair" role="row" key={label} data-testid="compare-row" data-row={label}>
      <div role="rowheader" className="at-pair-label">
        {label}
        {note && <span className="block font-normal text-ink-soft">{note}</span>}
      </div>
      {cells.map((c, i) => (
        <div role="cell" key={i} className="at-pair-cell">
          <div className="at-pair-name">{sites[i].name}</div>
          {c}
        </div>
      ))}
    </div>
  );
  const both = (of: (s: ReferenceSite) => ReactNode) => [of(a), of(b)] as [ReactNode, ReactNode];
  const span = (s: ReferenceSite) => {
    const e = evidenceSpan(s);
    return (
      <p className="px-2.5 py-1.5">
        {e.first && e.last ? (e.first === e.last ? dateWord(e.first) : `${dateWord(e.first)} to ${dateWord(e.last)}`) : 'No date stated'}
        <span className="block text-[12.5px] text-ink-soft">
          {e.read} documents read{e.undated > 0 && `, ${e.undated} with no date`}
          {e.closed > 0 && `; ${e.closed} could not be opened`}
        </span>
      </p>
    );
  };

  return (
    <div ref={page} tabIndex={-1} className="flex-1 min-h-0 overflow-y-auto bg-surface-0 outline-none" data-testid="compare-page">
      <div className="at-compare">
        <nav className="flex flex-wrap items-center gap-2 pt-4" aria-label="From this comparison">
          <a className="btn at-act" href={at.site(a.id)} data-testid="compare-back">
            <ArrowLeft size={15} aria-hidden /> Back to {a.name}
          </a>
          <span className="flex-1" />
          <button type="button" className="btn at-act" onClick={() => go(at.compare(b.id, a.id))} data-testid="compare-swap">
            <ArrowLeftRight size={15} aria-hidden /> Swap
          </button>
        </nav>
        <h1 className="sr-only">
          {a.name} beside {b.name}
        </h1>
        <div role="table" aria-label={`${a.name} beside ${b.name}`} className="mt-3">
          <div className="at-pair at-pair-head" role="row">
            <div role="cell" className="at-pair-label" />
            {sites.map((s, i) => (
              <div role="columnheader" key={s.id} className="at-pair-cell" data-testid="compare-name">
                <div className="px-2.5">
                  <a className="at-name" href={at.case(s.id)}>
                    {s.name}
                  </a>
                  <div className="text-[13px] font-normal text-ink-soft">{s.place}</div>
                  <div className="flex flex-wrap gap-2 mt-2">
                    <button type="button" className="btn at-act" onClick={() => onChange(sites[1 - i])} aria-label={`Change plant: ${s.name}`}>
                      <Replace size={14} aria-hidden /> Change plant
                    </button>
                    <a className="btn at-act" href={at.site(s.id)} aria-label={`Show ${s.name} on the map`}>
                      <MapPin size={14} aria-hidden /> Map
                    </a>
                  </div>
                </div>
              </div>
            ))}
          </div>
          {row('Feedstock', both((s) => cell(s, 'feedstock', s.feedstock)))}
          {row('Route', both((s) => cell(s, 'route', s.route)))}
          {row(
            'The point',
            both((s) =>
              cell(
                s,
                'position',
                <>
                  <span className="block font-medium">{howExact(s)}</span>
                  <span className="block text-ink-soft">{s.position.pointIs}.</span>
                </>,
              ),
            ),
          )}
          {row('Dates of the evidence', both(span))}
          {quantityRows(a, b).map((q) =>
            row(
              KINDS[q.kind],
              q.cells.map((cs, i) => (cs.length ? cs.map((c) => cell(sites[i], c.fact.key, <Quantity q={c.quantity} />, `${c.fact.key}:${c.quantity.measures}`)) : quiet('Nothing given in the documents read'))) as [ReactNode, ReactNode],
            ),
          )}
          {row(
            'What each document says',
            both((s) =>
              s.facts
                .filter((f) => !f.quantity && f.key !== 'feedstock' && f.key !== 'route')
                .map((f) =>
                  cell(
                    s,
                    f.key,
                    <>
                      <span className="block font-medium">{f.label}</span>
                      <span className="block">{f.says}</span>
                      <span className="block text-[12.5px] text-ink-soft">
                        {f.footing && `${f.footing}, `}
                        {dateWord(f.date)}
                      </span>
                    </>,
                  ),
                ),
            ),
          )}
          {row('Model', both(() => quiet(NO_MODEL)))}
          {row(
            'Still open',
            both((s) => (
              <ul className="at-lines px-2.5 py-1.5">
                {s.open.map((o) => (
                  <li key={o}>{o}</li>
                ))}
              </ul>
            )),
          )}
        </div>
        <p className="py-6 text-[12.5px] leading-[18px] text-ink-soft max-w-[74ch]">
          Capacity, ethanol made and goals are different quantities, for different years and different ways of counting, so the two columns carry no total and no order.
        </p>
      </div>
    </div>
  );
}
