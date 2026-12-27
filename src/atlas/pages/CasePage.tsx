// A site's page: one question, what its documents answer, and everything the answer rests on.
import { ArrowLeft, GitCompareArrows, MapPin, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cx } from '@/components/ui';
import { ABOUT, OPERATOR, POSITION, aboutWord, apart, dateWord, dated, distance, howExact, operatorWords, sourceOf, type Drawn, type ReferenceSite } from '../sites';
import { EvidencePanel, SourceLine, type Asked } from './Evidence';
import { Pathway } from './Pathway';
import type { LinkedStudy } from './props';
import { EXAMPLE, NO_MODEL, at, exampleFrom } from './words';

interface Open {
  key: string;
  title: string;
  facts: Asked[];
}

function Part({ title, note, children, id }: { title: string; note?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section className="pt-7" id={id}>
      <h2 className="text-[17px] leading-[23px] font-semibold">{title}</h2>
      {note && <p className="mt-0.5 text-[13.5px] leading-[19px] text-ink-soft max-w-[68ch]">{note}</p>}
      <div className="mt-2.5">{children}</div>
    </section>
  );
}

export function CasePage({ site, studies, onStart, onExample, busy }: { site: ReferenceSite; studies: LinkedStudy[]; onStart: () => void; onExample: () => void; busy: boolean }) {
  const [open, setOpen] = useState<Open | null>(null);
  const panel = useRef<HTMLElement>(null);
  const from = useRef<HTMLElement | null>(null);
  const page = useRef<HTMLDivElement>(null);
  const show = (o: Open) => {
    if (open?.key === o.key) return close();
    from.current = document.activeElement as HTMLElement | null;
    setOpen(o);
  };
  const close = () => {
    setOpen(null);
    from.current?.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (open) panel.current?.focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    setOpen(null);
    page.current?.scrollTo({ top: 0 });
    // The keyboard comes onto the page, so Page Down reads on and Tab goes to its first control.
    page.current?.focus({ preventScroll: true });
  }, [site.id]);
  useEffect(() => {
    if (!open || busy) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      close();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  const rests = (d: Drawn, key: string, title: string) =>
    d.facts.length > 0 && (
      <button type="button" className="at-rests" aria-expanded={open?.key === key} onClick={() => show({ key, title, facts: d.facts })} data-testid="rests-on">
        {d.facts.length === 1 ? 'Source' : `Sources (${d.facts.length})`}
      </button>
    );
  const p = site.position;
  return (
    <div ref={page} tabIndex={-1} role="region" aria-label={site.name} className="flex-1 min-h-0 overflow-y-auto bg-surface-0 !outline-none" data-testid="case-page">
      <div className="at-case">
        <nav className="flex flex-wrap items-center gap-2 pt-4" aria-label="From this page">
          <a className="btn at-act" href={at.site(site.id)} data-testid="back-to-map">
            <ArrowLeft size={15} aria-hidden /> Back to the map
          </a>
          <span className="flex-1" />
          <a className="btn at-act" href={at.compare(site.id)}>
            <GitCompareArrows size={15} aria-hidden /> Compare sites
          </a>
          <button type="button" className="btn of-lime at-act" onClick={onStart} data-testid="start-study">
            Start a study here
          </button>
        </nav>
        <header className="pt-5 max-w-[860px]">
          <p className="text-[13.5px] leading-[20px] text-ink-soft">
            Reference site · <b className="font-semibold text-ink">{site.name}</b> · {site.place}
          </p>
          <h1 className="at-question">{site.question}</h1>
          <p className="mt-1.5 text-[13.5px] leading-[20px] text-ink-soft" data-testid="case-operator">
            Operator: {operatorWords(site)} {rests({ says: '', facts: [OPERATOR] }, OPERATOR, 'Operator')}
          </p>
        </header>

        <div className="at-columns">
          <div className="min-w-0">
            <div className="space-y-4" data-testid="case-answer">
              {site.answer.map((d, i) => (
                <div key={d.head ?? i} className="max-w-[70ch]">
                  {d.head && <h2 className="text-[15px] leading-[21px] font-semibold">{d.head}</h2>}
                  <p className="text-[15px] leading-[23px]">
                    {d.says} {rests(d, `answer-${i}`, d.head ?? site.question)}
                  </p>
                </div>
              ))}
            </div>

            {site.sideBySide && (
              <Part title="Side by side">
                <div className="at-duo" role="table" aria-label="Side by side" data-testid="side-by-side">
                  <div role="row" className="at-duo-row at-duo-head">
                    <span role="cell" />
                    {site.sideBySide.heads.map((h) => (
                      <span key={h} role="columnheader">
                        {h}
                      </span>
                    ))}
                  </div>
                  {site.sideBySide.rows.map((r, i) => (
                    <div key={r.label} role="row" className="at-duo-row">
                      <span role="rowheader" className="at-duo-label">
                        {r.label}
                      </span>
                      {r.cells.map((c, j) => (
                        <span key={j} role="cell" data-head={site.sideBySide!.heads[j]}>
                          {c.says} {rests(c, `side-${i}-${j}`, `${r.label}: ${site.sideBySide!.heads[j]}`)}
                        </span>
                      ))}
                    </div>
                  ))}
                </div>
              </Part>
            )}

            <Part title="Conceptual pathway" note="A concept drawn from the documents. It gives the order of the steps and leaves out equipment, pipes and sizes. Select any part to read what it rests on.">
              <Pathway site={site} open={open?.key.startsWith('step-') ? open.key.slice(5) : null} onOpen={(s) => show({ key: `step-${s.id}`, title: s.label, facts: s.facts })} />
            </Part>

            <Part title="What each statement is about" note="A figure for one of these says nothing about the others.">
              <div className="space-y-5" data-testid="case-facts">
                {ABOUT.filter((a) => site.facts.some((f) => f.about === a)).map((a) => (
                  <div key={a}>
                    <h3 className="at-scope">{aboutWord(site, a)}</h3>
                    <ul className="at-facts">
                      {site.facts
                        .filter((f) => f.about === a)
                        .map((f) => (
                          <li key={f.key}>
                            <button type="button" className="at-fact" aria-expanded={open?.key === `fact-${f.key}`} data-on={open?.key === `fact-${f.key}` || undefined} onClick={() => show({ key: `fact-${f.key}`, title: f.label, facts: [f.key] })} data-testid="case-fact" data-fact={f.key}>
                              <span className="at-fact-label">{f.label}</span>
                              <span className="min-w-0">
                                <span className="block">{f.says}</span>
                                <span className="block text-[12px] text-ink-soft">{dated(site, f)}</span>
                              </span>
                              <span className="at-source">Source</span>
                            </button>
                          </li>
                        ))}
                    </ul>
                  </div>
                ))}
              </div>
            </Part>

            {site.differ.length > 0 && (
              <Part title="Where the documents differ">
                <ul className="at-lines max-w-[74ch]">
                  {site.differ.map((d, i) => (
                    <li key={i}>
                      {d.says}{' '}
                      <button type="button" className="at-rests" aria-expanded={open?.key === `differ-${i}`} onClick={() => show({ key: `differ-${i}`, title: 'Where the documents differ', facts: d.sides })} data-testid="differ">
                        {`Sources (${d.sides.length})`}
                      </button>
                    </li>
                  ))}
                </ul>
              </Part>
            )}

            <Part title="Still open">
              <ul className="at-lines max-w-[74ch]">
                {site.open.map((o) => (
                  <li key={o}>{o}</li>
                ))}
              </ul>
              <div className="at-next" data-testid="next-question">
                <h3 className="text-[13.5px] font-semibold text-violet">Next research question</h3>
                <p className="text-[15px] leading-[22px]">{site.nextQuestion}</p>
              </div>
            </Part>

            <Part title="All sources">
              <ul className="divide-y divide-line max-w-[74ch]" data-testid="case-sources">
                {site.sources.map((s) => (
                  <li key={s.id} className="py-2.5">
                    <SourceLine source={s} />
                  </li>
                ))}
              </ul>
              <p className="pt-3 text-[12px] text-ink-soft">These records were last changed on {dateWord(site.sources.reduce((d, s) => (s.readOn && s.readOn > d ? s.readOn : d), ''))}. Nothing here is a live reading.</p>
            </Part>
          </div>

          <aside className={cx('at-side', open && 'is-open')} aria-label="The point, the model and what a statement rests on">
            {open ? (
              <EvidencePanel box={panel} site={site} title={open.title} facts={open.facts} onClose={close} />
            ) : null}
            <div className="at-cards">
              <section className="card p-4">
                <h2 className="text-[15px] font-semibold">The point on the map</h2>
                <p className="mt-1 text-[13.5px] leading-[20px]">{p.pointIs}.</p>
                <p className="mt-1.5 text-[13.5px]">
                  <span className="font-num">
                    {p.latitude}, {p.longitude}
                  </span>
                </p>
                <p className={cx('text-[13.5px] font-medium', p.review !== 'read in the document' && 'text-signal-warn')}>{howExact(site)}</p>
                <p className="mt-1 text-[13.5px] leading-[19px] text-ink-soft">{p.uncertaintyWhy}</p>
                {p.others.length > 0 && (
                  <details className="mt-2 text-[13.5px]">
                    <summary className="inline-flex items-center min-h-11 cursor-pointer font-medium">
                      {p.others.length === 1 ? 'Another published point' : `${p.others.length} other published points`}
                    </summary>
                    <ul className="space-y-2.5 pt-1">
                      {p.others.map((o) => {
                        const source = sourceOf(site, o.source);
                        return (
                          <li key={o.asWritten} className="leading-[19px]">
                            {o.pointIs}. <span className="font-num break-words">{o.asWritten}</span>, {distance(apart(p, o))} away.
                            {source && <SourceLine source={source} locator={o.locator} />}
                          </li>
                        );
                      })}
                    </ul>
                  </details>
                )}
                <div className="flex flex-wrap gap-2 mt-3">
                  <a className="btn at-act" href={at.site(site.id)} data-testid="show-on-map">
                    <MapPin size={15} aria-hidden /> Show on the map
                  </a>
                  <button type="button" className="btn at-act" aria-expanded={open?.key === POSITION} onClick={() => show({ key: POSITION, title: 'The point on the map', facts: [POSITION] })}>
                    Source
                  </button>
                </div>
              </section>
              <section className="card p-4">
                <h2 className="text-[15px] font-semibold">Models and studies</h2>
                <p className="mt-1 text-[13.5px]">{NO_MODEL}.</p>
                {studies.length > 0 && (
                  <ul className="mt-2" data-testid="site-studies">
                    {studies.map((s) => (
                      <li key={s.id} className="flex items-center gap-2 min-h-11 text-[13.5px]">
                        <span className="flex-1 min-w-0 truncate" title={s.name}>
                          {s.name}
                        </span>
                        <a className="btn btn-sm at-act" href={s.href} aria-label={`Open study ${s.name}`}>
                          Open study
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="mt-3 pt-3 border-t border-line text-[13.5px] leading-[19px]" data-testid="example-model">
                  <p className="font-semibold">{EXAMPLE.name}</p>
                  <p className="text-ink-soft">
                    {EXAMPLE.says} {exampleFrom(site)}
                  </p>
                  <button type="button" className="btn at-act mt-2.5" onClick={onExample} data-testid="explore-example">
                    Explore an example model
                  </button>
                </div>
              </section>
            </div>
          </aside>
        </div>
      </div>
      {open && <button type="button" className="at-scrim" aria-label="Close what this rests on" onClick={close} tabIndex={-1} />}
    </div>
  );
}

/** An address that names a site the directory lacks. */
export function NoSite({ id }: { id: string }) {
  return (
    <div className="flex-1 min-h-0 grid place-items-center p-6 bg-surface-0" data-testid="no-site">
      <div className="max-w-[46ch] text-[13.5px] leading-[21px]">
        <h1 className="text-[17px] font-semibold flex items-center gap-2">
          <X size={18} aria-hidden /> No plant at this address
        </h1>
        <p className="mt-1.5">
          The directory holds no plant called <span className="font-num break-words">{id}</span>. The link may be mistyped.
        </p>
        <a className="btn of-lime at-act mt-4" href={at.map}>
          Open the map
        </a>
      </div>
    </div>
  );
}
