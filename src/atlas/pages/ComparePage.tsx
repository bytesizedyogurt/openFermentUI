// Two plants side by side: what each takes, how it is processed, what its point is, and what its documents give. Every
// cell opens its source. Nothing is ranked and nothing is added up.
import { ArrowLeft, ArrowLeftRight, MapPin, Replace } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { OPERATOR, dateWord, dated, evidenceSpan, factOf, howExact, marks, operatorWords, quantityRows, type ReferenceSite, type SiteFact } from '../sites';
import { Quantity, Sourced } from './Evidence';
import { at, go } from './words';
import { to } from '../site/ladder';

const NOTHING = 'Not stated in the documents reviewed';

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

  const cell = (site: ReferenceSite, fact: string | string[], words: ReactNode, key = String(fact)) => {
    const id = `${site.id}:${key}`;
    return (
      <Sourced key={id} site={site} fact={fact} open={open === id} onToggle={() => setOpen(open === id ? null : id)} says>
        {words}
      </Sourced>
    );
  };
  /** Under what a document gives: what kind of document it is, and its date. */
  const when = (site: ReferenceSite, f: SiteFact) => (
    <span key={f.key} className="block text-caption leading-[17px] text-ink-soft" data-testid="dated">
      {dated(site, f)}
    </span>
  );
  /** One of the two lines that sum a site up, over the documents it depends on, each named once. */
  const line = (site: ReferenceSite, words: string, rests: string[]) => {
    const facts = rests.map((k) => factOf(site, k)!);
    return cell(
      site,
      rests,
      <>
        {words}
        {facts.filter((f, i) => facts.findIndex((g) => g.source === f.source) === i).map((f) => when(site, f))}
      </>,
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
        <span className="block text-caption text-ink-soft">
          {e.read} documents reviewed{e.undated > 0 && `, ${e.undated} with no date`}
          {e.closed > 0 && `; ${e.closed} could not be opened`}
        </span>
      </p>
    );
  };

  const figures = quantityRows(a, b);
  const figuresRow = (q: (typeof figures)[number]) =>
    row(
      q.head,
      q.cells.map((cs, i) =>
        cs.length
          ? cs.map((c) =>
              cell(
                sites[i],
                c.fact.key,
                <span className="block" data-testid="figures">
                  <span className="block space-y-1">
                    {c.quantities.map((x) => (
                      <Quantity key={x.measures} q={x} />
                    ))}
                  </span>
                  {when(sites[i], c.fact)}
                </span>,
                `${c.fact.key}:${q.head}`,
              ),
            )
          : quiet(NOTHING),
      ) as [ReactNode, ReactNode],
    );

  return (
    <div ref={page} tabIndex={-1} className="flex-1 min-h-0 overflow-y-auto bg-surface-0 outline-none" data-testid="compare-page">
      <div className="at-compare">
        <nav className="flex flex-wrap items-center gap-2 pt-4" aria-label="Comparison actions">
          <a className="btn at-act" href={at.site(a.id)} data-testid="compare-back">
            <ArrowLeft size={15} aria-hidden /> Back to {a.name}
          </a>
          <a className="btn at-act" href={to.lanes(a.id, b.id)} data-testid="compare-lanes">
            Compare the processes
          </a>
          <span className="flex-1" />
          <button type="button" className="btn at-act" onClick={() => go(at.compare(b.id, a.id))} data-testid="compare-swap">
            <ArrowLeftRight size={15} aria-hidden /> Swap
          </button>
        </nav>
        <h1 className="sr-only">
          {a.name} and {b.name}
        </h1>
        <div role="table" aria-label={`${a.name} and ${b.name}`} className="mt-3">
          <div className="at-pair at-pair-head" role="row">
            <div role="cell" className="at-pair-label" />
            {sites.map((s, i) => (
              <div role="columnheader" key={s.id} className="at-pair-cell" data-testid="compare-name">
                <div className="px-2.5">
                  <a className="at-name" href={at.case(s.id)}>
                    {s.name}
                  </a>
                  <div className="text-control font-normal text-ink-soft">{s.place}</div>
                  <div className="flex flex-wrap gap-2 mt-2">
                    <button type="button" className="btn at-act" onClick={() => onChange(sites[1 - i])} aria-label={`Change plant: ${s.name}`}>
                      <Replace size={14} aria-hidden /> Change plant
                    </button>
                    {/* The way back, at the head of the page, goes to the first plant. */}
                    {i === 1 && (
                      <a className="btn at-act" href={at.site(s.id)} aria-label={`Show ${s.name} on the map`}>
                        <MapPin size={14} aria-hidden /> Map
                      </a>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
          {row('Feedstock', both((s) => line(s, s.feedstock, s.rests.feedstock)))}
          {row('Route', both((s) => line(s, s.route, s.rests.route)))}
          {row(
            'Unit status',
            both((s) => {
              const told = s.facts.filter((f) => f.state);
              return told.length ? told.map((f) => cell(s, f.key, <>{f.state}{when(s, f)}</>)) : quiet(NOTHING);
            }),
          )}
          {figures.filter((q) => q.made).map(figuresRow)}
          {row('Operator', both((s) => cell(s, OPERATOR, operatorWords(s))))}
          {row(
            'Map location',
            both((s) =>
              cell(
                s,
                'position',
                <>
                  <span className="block font-medium">{howExact(s)}</span>
                  <span className="block text-ink-soft">{marks(s)}</span>
                  {s.position.review !== 'read in the document' && <span className="block text-caption leading-[17px] text-signal-warn">Its source document could not be opened</span>}
                </>,
              ),
            ),
          )}
          {row('Dates of documents about the unit', both(span))}
          {figures.filter((q) => !q.made).map(figuresRow)}
          {row(
            'Statement in each document',
            both((s) =>
              s.facts
                .filter((f) => !f.quantity && !f.state && !s.rests.feedstock.includes(f.key) && !s.rests.route.includes(f.key))
                .map((f) =>
                  cell(
                    s,
                    f.key,
                    <>
                      <span className="block font-medium">{f.label}</span>
                      <span className="block">{f.says}</span>
                      {when(s, f)}
                    </>,
                  ),
                ),
            ),
          )}
          {row(
            'Open questions',
            both((s) => (
              <ul className="at-lines px-2.5 py-1.5">
                {s.open.map((o) => (
                  <li key={o}>{o}</li>
                ))}
              </ul>
            )),
          )}
        </div>
        <p className="py-6 text-caption leading-[18px] text-ink-soft max-w-[74ch]">
          Capacity, actual production and targets are different quantities, for different years and units. Do not rank or total the two columns.
        </p>
      </div>
    </div>
  );
}
