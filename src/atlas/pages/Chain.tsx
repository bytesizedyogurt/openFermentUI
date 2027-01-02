// The panel of one view of a plant's chain: where its feedstock comes from, the industry it is in, where its products go. It
// says and lists what the map draws, so a person who never looks at the map loses nothing.
import { ArrowLeft, ChevronDown, ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type Ref } from 'react';
import { useQuestions } from '@/lib/questions';
import { plural } from '@/workspace/format';
import { useChain, type Book, type Figure } from '../chain';
import { documentsOf, sift } from '../chain/asof';
import { monthOf, nearest, type Key } from '../chain/layers';
import type { View, ViewId } from '../chain/types';
import { marksIn } from '../chain/work';
import { low, page } from '../chain/world';
import { sizeOf } from '../map/shapes';
import { beneathThis } from '../site/ladder';
import { distance, howExact, siteOf } from '../sites';
import { AsOf, Held, useAsked } from './AsOf';
import { Differs, FigurePage, listed, MarkKey, PartOf, StatementPage, Swatch, type Opens } from './ChainParts';
import { Panel } from './Inspector';
import { AllQuestions, Asked, byFigure } from './Questions';

const VIEWS: { id: ViewId; label: string }[] = [
  { id: 'supply', label: 'Supply' },
  { id: 'industry', label: 'Industry' },
  { id: 'markets', label: 'Markets' },
  { id: 'water', label: 'Water' },
];

/** The three answers on a plant's card, each the way into its view. */
export function CardLines({ book, onView }: { book: Book; onView: (view: ViewId) => void }) {
  const rows: { side: 'in' | 'made' | 'out'; label: string; view: ViewId; goes: string }[] = [
    { side: 'in', label: 'Feedstock', view: 'supply', goes: 'where it comes from' },
    { side: 'made', label: 'Production', view: 'industry', goes: 'its industry' },
    { side: 'out', label: 'Products', view: 'markets', goes: 'where it goes' },
  ];
  const unknown = book.unknowns();
  const { day } = useAsked();
  const [asks, setAsks] = useState(false);
  const marks = useMemo(() => [...new Set(Object.values(book.chain.card).flat().map((l) => book.line(l).mark))], [book]);
  return (
    <div data-testid="card-lines">
      {rows.map((r) => ({ ...r, kept: sift(book.chain.card[r.side].map((l) => ({ ...book.line(l), says: l.says })), (l) => l, day) })).map((r) => (
        <button key={r.side} type="button" className="ch-card" onClick={() => onView(r.view)} data-testid="card-line" data-side={r.side} aria-label={`${r.label}: ${r.kept.shown.map((l) => l.text).join(' ')} See ${r.goes}`}>
          <span className="at-label">{r.label}</span>
          <span className="ch-card-lines">
            {r.kept.shown.map((said) => (
              <span key={said.says} data-mark={said.mark}>
                <Swatch mark={said.mark} />
                <span>{said.text}</span>
              </span>
            ))}
            {r.kept.later + r.kept.undated > 0 && <Held of={r.kept} />}
          </span>
          <ChevronRight size={16} aria-hidden />
        </button>
      ))}
      <MarkKey of={marks} />
      {unknown.length > 0 && (
        <>
          <button type="button" className="ch-card-unknown" onClick={() => setAsks(!asks)} aria-expanded={asks} data-testid="card-unknown">
            <Swatch mark="unknown" /> <span>{plural(unknown.length, 'question')} with no public answer</span> <ChevronDown size={16} aria-hidden />
          </button>
          {asks && (
            <ul className="ch-card-asks">
              {unknown.map((u) => (
                <li key={u.id}>
                  <button type="button" onClick={() => onView(u.views[0])} data-testid="card-asks">
                    {u.asks}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

/** How far each place in a panel was read, and the link followed from it. */
interface Reading {
  top: Map<string, number>;
  link: Map<string, string>;
}
/** By page. A panel is built anew for each page, and Back finds its place here. */
const LEFT = new Map<string, Reading>();
/** The reading a panel goes on with. A history entry it has shown before gives back what was read; a new one starts at the top. */
function readingOf(page: string): Reading {
  const seen = (window.history.state as { read?: boolean } | null)?.read;
  return (seen && LEFT.get(page)) || { top: new Map(), link: new Map() };
}

/** What Back is called on the page of a good or a country: the goods list, the view it leads to, or the word alone. */
export function useBackName(): string {
  const beneath = beneathThis();
  const [, site, view, tab] = /^#\/site\/([^/?]+)\/([^/?]+)(?:\/([^/?]+))?$/.exec(beneath ?? '') ?? [];
  const book = useChain(siteOf(site));
  if (beneath === page.goods) return 'Goods';
  const of = book && book.chain.views.find((v) => v.id === view);
  return (of && (of.tabs?.find((t) => t.id === tab)?.title ?? of.title)) || 'Back';
}

const RESTS = 'Sources';
/** The buttons of a view that open what is named. */
const opens = (key: string) => `[data-figure="${CSS.escape(key)}"], [data-rests="${CSS.escape(key.replace(/^say:/, ''))}"]`;
export interface ChainPanelProps {
  /** What it tells of, and where its own Back goes; the list of goods has none. */
  name: string;
  back?: { label: string; go: () => void };
  book: Book;
  view: ViewId;
  tab?: string;
  /** What is opened over the view: a figure, a cell, or `say:` and the keys of statements. */
  figure?: string;
  onView: (view: ViewId) => void;
  onTab: (tab: string) => void;
  onOpen: Opens;
  /** Back from what was opened last. */
  onBack: () => void;
  onClose: () => void;
  box?: Ref<HTMLElement>;
}
export function ChainPanel({ name, back: up, book, view: id, tab, figure, onView, onTab, onOpen, onBack, onClose, box }: ChainPanelProps) {
  const view = book.chain.views.find((v) => v.id === id)!;
  const on = view.tabs?.find((t) => t.id === tab) ?? view.tabs?.[0];
  const month = monthOf(view, tab);
  const parts = useMemo(() => [...view.parts, ...(on?.parts ?? [])], [view, on]);
  const marks = useMemo(() => marksIn(book, parts), [book, parts]);
  const keys = figure?.startsWith('say:') ? figure.slice(4).split('#')[0].split('+') : null;
  const f = figure && !keys ? book.open(figure) : null;
  const title = on?.title ?? view.title;
  const pane = useRef<HTMLDivElement>(null);
  /** What was read, given back as a figure closes and as Back returns to this page. */
  const [read] = useState(() => readingOf(book.site.id));
  const place = `${id}/${on?.id ?? ''}/${figure ?? ''}`;
  useEffect(() => {
    LEFT.set(book.site.id, read);
    window.history.replaceState({ ...window.history.state, read: true }, '');
    const el = pane.current?.parentElement;
    if (!el) return;
    el.scrollTop = read.top.get(place) ?? 0;
    const link = read.link.get(place);
    read.link.delete(place);
    if (link && (document.activeElement === document.body || el.contains(document.activeElement))) el.querySelector<HTMLElement>(`a[href="${CSS.escape(link)}"]`)?.focus({ preventScroll: true });
    const keep = () => read.top.set(place, el.scrollTop);
    el.addEventListener('scroll', keep, { passive: true });
    return () => el.removeEventListener('scroll', keep);
  }, [place, read, book.site.id]);
  /** A view gone to by its name opens at its top. */
  const afresh = (of: string) => read.top.forEach((_, k) => k.startsWith(of) && read.top.delete(k));
  // The keyboard goes to what has opened, and back to the number it was opened from.
  const was = useRef(figure);
  /** Which of the buttons for one figure was pressed: a bar and a nearest place can open the same one. */
  const nth = useRef(0);
  useEffect(() => {
    const from = was.current;
    was.current = figure;
    if (from === figure) return;
    const root = pane.current?.closest('section');
    const key = !figure && from ? from : null;
    const all = key ? root?.querySelectorAll<HTMLElement>(opens(key)) : undefined;
    const back = all?.[nth.current] ?? all?.[0];
    if (root?.contains(document.activeElement) || document.activeElement === document.body) (back || root?.querySelector<HTMLElement>('[data-heading]'))?.focus({ preventScroll: true });
  }, [figure]);
  const headed = (x: Figure) => listed(x) ?? x.words;
  const opened = f ? headed(f) : keys ? RESTS : null;
  // One press back goes to what this was opened from, so it is called by that name.
  const [path, query] = (opened && beneathThis()?.split('?')) || [];
  const before = new URLSearchParams(query).get('figure');
  const prior = before && !before.startsWith('say:') ? book.open(before) : null;
  const backTo = path && path !== window.location.hash.split('?')[0] ? 'Back' : before?.startsWith('say:') ? RESTS : prior ? headed(prior) : title;
  const questions = useQuestions(book.site.id);
  const asked = useMemo(() => byFigure(questions), [questions]);
  const panel = (
    <Panel
      box={box}
      testid="chain-panel"
      label={name === title ? title : `${name}: ${title}`}
      over={
        (opened || up) && <button type="button" className="ch-back" onClick={opened ? onBack : up!.go} data-testid={opened ? 'figure-back' : 'back-to-card'}>
          <ArrowLeft size={13} aria-hidden /> {opened ? backTo : up!.label}
        </button>
      }
      title={opened ?? title}
      under={f ? (f.read?.from === 'table' && listed(f) ? f.read.table.says : f.says) : undefined}
      onClose={onClose}
      closes={`Close ${name}`}
      top={
        opened ? null : (
          <>
            {book.chain.views.length > 1 && <nav className="ch-views" aria-label="Supply, industry and markets">
              {VIEWS.filter((v) => book.chain.views.some((x) => x.id === v.id)).map((v) => (
                <button key={v.id} type="button" aria-current={v.id === id ? 'page' : undefined} onClick={() => (afresh(`${v.id}/`), onView(v.id))} data-testid="chain-view" data-view={v.id}>
                  {v.label}
                </button>
              ))}
            </nav>}
            {view.tabs && (
              <div className="ch-tabs" role="tablist" aria-label="Product">
                {view.tabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={t.id === on?.id}
                    tabIndex={t.id === on?.id ? 0 : -1}
                    onClick={() => (afresh(`${id}/${t.id}/`), onTab(t.id))}
                    onKeyDown={(e) => {
                      const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
                      if (!by) return;
                      e.preventDefault();
                      e.stopPropagation();
                      const next = view.tabs![(view.tabs!.indexOf(t) + by + view.tabs!.length) % view.tabs!.length];
                      onTab(next.id);
                      e.currentTarget.parentElement?.querySelector<HTMLElement>(`[data-tab="${next.id}"]`)?.focus();
                    }}
                    data-testid="chain-tab"
                    data-tab={t.id}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            )}
          </>
        )
      }
    >
      <div
        ref={pane}
        className="px-2.5"
        data-view={id}
        data-tab={on?.id}
        onClickCapture={(e) => {
          const link = (e.target as Element).closest('a[href^="#/"]')?.getAttribute('href');
          if (link && !e.metaKey && !e.ctrlKey && !e.shiftKey) read.link.set(place, link);
          const b = !figure && (e.target as Element).closest<HTMLElement>('[data-figure], [data-rests]');
          if (b) nth.current = [...e.currentTarget.querySelectorAll(opens(b.dataset.figure ?? `say:${b.dataset.rests}`))].indexOf(b);
        }}
      >
        {f ? (
          <FigurePage key={f.id} book={book} of={f} onOpen={onOpen} onView={(v) => (v === 'card' ? up?.go() : onView(v as ViewId))} />
        ) : keys ? (
          <StatementPage book={book} keys={keys} />
        ) : figure ? (
          <p className="ch-soft">No match here.</p>
        ) : (
          <>
            <AsOf documents={() => documentsOf(book.site, book)} />
            <MarkKey of={marks} />
            {parts.map((p) => (
              <PartOf key={`${on?.id}${p.head}${p.as}`} book={book} part={p} month={month} onMonth={onTab} onOpen={onOpen} />
            ))}
            <Nearest book={book} view={view} tab={on?.id} onOpen={onOpen} />
            <Differs book={book} of={book.chain.differ.filter((d) => d.views.includes(id))} onOpen={onOpen} />
            <Unknowns book={book} view={id} />
            <AllQuestions onOpen={onOpen} />
            <Worldwide book={book} view={id} tab={on?.id} />
          </>
        )}
      </div>
    </Panel>
  );
  return <Asked.Provider value={asked}>{panel}</Asked.Provider>;
}

/** The listed places closest to this plant. A good or a country has no point of its own to measure from. */
function Nearest({ book, view, tab, onOpen }: { book: Book; view: View; tab?: string; onOpen: Opens }) {
  const { day, ask } = useAsked();
  const site = siteOf(book.site.id);
  if (!site) return null;
  return nearest(book, view, tab, day).map(({ table, shown, ...held }) => {
    const { says, measured } = book.table(table);
    return (
      <section key={table} className="ch-part" data-testid="nearest">
        <div className="ch-head">
          <h3>Nearest {low(says)}</h3>
          {shown.length > 0 && (
            <span>
              Straight-line distance{measured ? ` to ${measured}` : ''}. This plant’s point: {howExact(site)}.
            </span>
          )}
        </div>
        {shown.length > 0 && (
          <ul className="ch-inputs">
            {shown.map((r) => (
              <li key={r.key}>
                <button type="button" className="ch-input" onClick={() => onOpen(r.key)} data-figure={r.key}>
                  <span>{r.name}</span>
                  <b className="tabular-nums">{r.km < 1 ? 'under 1 km' : distance(r.km)}</b>
                  <ChevronRight size={14} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
        <Held of={held} what="place" onShow={ask} />
      </section>
    );
  });
}

/** The goods a view of a plant names, each on its own page. */
function Worldwide({ book, view, tab }: { book: Book; view: ViewId; tab?: string }) {
  const here = [`${book.site.id}/${view}`, `${book.site.id}/${view}/${tab}`];
  const goods = book.shelf.goods.filter((g) => g.seen?.some((s) => here.includes(s)));
  return goods.length ? <PartOf book={book} part={{ as: 'leads', head: 'Across the world', leads: goods.map((g) => ({ to: page.good(g.id), label: g.name, note: 'production and trade' })) }} onOpen={() => undefined} /> : null;
}
function Unknowns({ book, view }: { book: Book; view: ViewId }) {
  const all = book.unknowns(view);
  if (!all.length) return null;
  return (
    <section className="ch-part" data-testid="unknowns">
      <div className="ch-head">
        <h3>Unknown</h3>
        <span>not in the public sources reviewed</span>
      </div>
      <ul className="ch-lines">
        {all.map((u) => (
          <li key={u.id} data-mark="unknown" data-testid="unknown">
            <Swatch mark="unknown" />
            <p>
              {u.asks} <span className="ch-soft">Evidence needed: {u.settles[0].toLowerCase() + u.settles.slice(1)}</span>
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What the shapes on the map stand for, those in sight only. */
export function ChainLegend({ keys, layers }: { keys: Key[]; layers: string[] }) {
  return (
    <>
      {keys
        .filter((k) => layers.includes(k.id))
        .map((k) => (
          <div key={k.id} className="at-legend" data-testid="legend-chain" data-as={k.as}>
            {k.size && k.as !== 'bands' && <i className="ch-key-dot" data-as={k.as} aria-hidden style={{ width: 2 * sizeOf(k.as as 'dots', k.size.share), height: 2 * sizeOf(k.as as 'dots', k.size.share) }} />}
            {k.size && k.as === 'bands' && <i className="ch-key-band" aria-hidden style={{ height: sizeOf('bands', k.size.share) }} />}
            {k.as === 'places' && <i className="ch-key-place" data-ink={k.ink} aria-hidden />}
            {(k.as === 'outline' || k.as === 'lines') && <i className="ch-key-line" data-as={k.as} aria-hidden />}
            {k.as === 'rings' && <i className="ch-key-ring" aria-hidden />}
            {k.size?.words && <span className="tabular-nums">{k.size.words}</span>}
            <span>{k.says}</span>
            {k.steps && (
              <span className="at-legend-steps tabular-nums">
                {k.steps.map((s, i) => (
                  <span key={s}>
                    <i aria-hidden data-ink={k.ink} style={{ '--s': `var(--grown-${i + 1})`, '--grown': 1 } as React.CSSProperties} />
                    {s}
                  </span>
                ))}
                {k.holes && (
                  <span title={k.holes}>
                    <i aria-hidden data-hole />
                    {k.ink ? k.holes : 'unpublished'}
                  </span>
                )}
              </span>
            )}
            {k.by && (
              <a href={k.by.url} target="_blank" rel="noreferrer">
                {k.by.name}
              </a>
            )}
          </div>
        ))}
    </>
  );
}
