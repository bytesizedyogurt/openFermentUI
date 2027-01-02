// The parts a view of a chain is made of, and the page a figure opens. Each sentence has the mark of who is behind it,
// each number in it is a button, and a chart is a list of the same buttons with their lengths drawn.
import { ChevronRight, ExternalLink } from 'lucide-react';
import { Fragment, useContext, useId, useState, type ReactNode } from 'react';
import { cx } from '@/components/ui';
import { plural } from '@/workspace/format';
import type { Book, Figure, Spoken } from '../chain';
import { monthName, MONTHS } from '../chain/layers';
import type { Differ, Lead, Line, Mark, Part, YearRow } from '../chain/types';
import { endOf, partAsOf, sift, stands } from '../chain/asof';
import { assumptionsOf, restsOn, reworked, type Rest } from '../chain/rests';
import { numberOf } from '../chain/work';
import { leadsOf, page } from '../chain/world';
import { dateWord } from '../sites';
import { into } from '../site/ladder';
import { After, Held, useAsked } from './AsOf';
import { useDay } from './day';
import { Asked, Questions } from './Questions';
import { SourceLine } from './Evidence';
import { ModelDraws } from './ModelDraws';

export const MARKS: Record<Mark, string> = { said: 'Stated by the plant or its owner', record: 'Public record', worked: 'Calculated by openFerment', if: 'Calculated with an assumption', unknown: 'Unknown' };
const MEANS: Record<Mark, string> = {
  said: 'Quoted from the plant or the company that owns it.',
  record: 'From a public dataset, or quoted from a source other than the owner.',
  worked: 'Calculated from figures you can open.',
  if: 'Calculated with an assumption, which is stated with the figure.',
  unknown: 'Not found in the public sources reviewed.',
};
export const Swatch = ({ mark, says = true, small }: { mark: Mark; says?: boolean; small?: boolean }) => (
  <span className="ch-swatch" data-mark={mark} data-small={small || undefined} data-testid={small ? 'own-mark' : 'mark'} title={MARKS[mark]}>
    {says && <span className="sr-only">{MARKS[mark]}: </span>}
  </span>
);
/** What the marks mean, those in sight only. */
export const MarkKey = ({ of }: { of: Mark[] }) => (
  <ul className="ch-marks" aria-label="What the marks mean" data-testid="mark-key">
    {(Object.keys(MARKS) as Mark[]).filter((m) => of.includes(m)).map((m) => (
      <li key={m} title={MEANS[m]}>
        <Swatch mark={m} says={false} />
        {MARKS[m]}
      </li>
    ))}
  </ul>
);

/** The weight a row would come to at last year's price, where its weight and its price disagree. */
const doubtOf = (f: Figure) => (f.read?.from === 'table' ? f.read.row.doubt?.[f.read.column.key] : undefined);
/** What a press on a number or a source opens, by its key. */
export type Opens = (key: string) => void;
export function Fig({ of, bare, onOpen, children }: { of: Figure; bare?: boolean; onOpen: Opens; children?: ReactNode }) {
  const asked = useContext(Asked).get(of.id)?.length;
  return (
    <button type="button" className="ch-fig" data-asked={asked || undefined} onClick={() => onOpen(of.id)} data-testid="figure" data-figure={of.id} data-doubt={doubtOf(of) !== undefined || undefined} aria-label={`${bare ? of.number : of.words}${doubtOf(of) === undefined ? '' : ', in doubt'}: show the source${asked ? `, and ${asked === 1 ? 'a question' : `${asked} questions`}` : ''}`}>
      {children ?? (bare ? of.number : of.words)}
    </button>
  );
}
export function Says({ said, onOpen, keys }: { said: Spoken; onOpen: Opens; keys?: string[] }) {
  const asked = useContext(Asked);
  return (
    <>
      {/* A figure that somebody else is behind than its sentence has its own mark. */}
      {said.parts.map((p, i) => ('text' in p ? <span key={i}>{p.text}</span> : <Fragment key={i}>{p.figure.mark !== said.mark && <Swatch mark={p.figure.mark} small />}<Fig of={p.figure} bare={p.bare} onOpen={onOpen} /></Fragment>))}
      {keys && keys.length > 0 && (
        <>
          {' '}
          <button type="button" className="ch-rests" data-asked={asked.get(`say:${keys.join('+')}`)?.length} onClick={() => onOpen(`say:${keys.join('+')}`)} data-testid="line-source" data-rests={keys.join('+')}>
            Source
          </button>
        </>
      )}
    </>
  );
}
export function Lines({ book, lines, onOpen }: { book: Book; lines: Line[]; onOpen: Opens }) {
  return (
    <ul className="ch-lines">
      {lines.map((l) => {
        const said = book.line(l);
        return (
          <li key={l.says} data-testid="chain-line" data-mark={said.mark}>
            <Swatch mark={said.mark} />
            <p>
              <Says said={said} onOpen={onOpen} keys={l.rests} />
            </p>
          </li>
        );
      })}
    </ul>
  );
}
const Head = ({ head, note }: { head: string; note?: string }) => (
  <div className="ch-head">
    <h3>{head}</h3>
    {note && <span>{note}</span>}
  </div>
);

/** Ways to other pages, the first few of a long list. */
function Leads({ leads, fold }: { leads: Lead[]; fold?: number }) {
  const [all, setAll] = useState(false);
  return (
    <>
      <ul className="ch-leads">
        {(fold && !all ? leads.slice(0, fold) : leads).map((l) => (
          <li key={l.to}>
            <a href={l.to} onClick={(e) => (e.metaKey || e.ctrlKey || e.shiftKey ? undefined : (e.preventDefault(), into(l.to)))} data-testid="lead">
              <span>{l.label}</span>
              {l.note && <span className="ch-soft">{l.note}</span>}
              <ChevronRight size={14} aria-hidden />
            </a>
          </li>
        ))}
      </ul>
      {fold && leads.length > fold && (
        <button type="button" className="ch-more" onClick={() => setAll(!all)} aria-expanded={all}>
          {all ? 'Show fewer' : `Show all ${leads.length}`}
        </button>
      )}
    </>
  );
}
const short = (v: number) => (v >= 1e6 ? `${(v / 1e6).toLocaleString('en-US', { maximumFractionDigits: v >= 1e8 ? 0 : 1 })} million` : v.toLocaleString('en-US', { maximumFractionDigits: v < 10 ? 1 : 0 }));
/** What one country grew, sent and brought in, a row a good. A good's name leads to its page, and each number opens. */
function Ledger({ book, part: p, onOpen }: { book: Book; part: Extract<Part, { as: 'ledger' }>; onOpen: Opens }) {
  const [all, setAll] = useState(false);
  const rows = p.fold && !all ? p.goods.slice(0, p.fold) : p.goods;
  return (
    <>
      <table className="ch-ledger" data-testid="ledger">
        <thead>
          <tr>
            <th scope="col">Good</th>
            {p.columns.map((c) => (
              <th key={c.table} scope="col">
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((g) => (
            <tr key={g}>
              <th scope="row">
                <a href={page.good(g)} onClick={(e) => (e.metaKey || e.ctrlKey || e.shiftKey ? undefined : (e.preventDefault(), into(page.good(g))))}>
                  {book.shelf.goods.find((x) => x.id === g)?.name}
                </a>
              </th>
              {p.columns.map((c) => {
                const f = book.open(`${c.table}/${p.row}/${g}`);
                // A table that counts the good and has no row for the country saw none of it.
                return <td key={c.table}>{f?.value ? <Fig of={f} onOpen={onOpen}>{short(f.value)}</Fig> : <span className="ch-soft">{book.table(c.table).columns.some((x) => x.key === g) ? '0' : 'no data'}</span>}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {p.fold && p.goods.length > p.fold && (
        <button type="button" className="ch-more" onClick={() => setAll(!all)} aria-expanded={all}>
          {all ? 'Show fewer' : `Show all ${p.goods.length}`}
        </button>
      )}
      <p className="ch-soft">Production by country is not available in open data.</p>
    </>
  );
}

/** Rows by length, the number alongside each. */
function Bars({ rows, onOpen, fold, whole }: { rows: { figure: Figure; name: string; of?: string }[]; onOpen: Opens; fold?: number; whole?: number }) {
  const [all, setAll] = useState(false);
  const most = whole ?? Math.max(...rows.map((r) => r.figure.value ?? 0));
  const shown = fold && !all ? rows.slice(0, fold) : rows;
  return (
    <>
      <ol className="ch-bars">
        {shown.map(({ figure: f, name, of }) => (
          <li key={f.id}>
            <button type="button" onClick={() => onOpen(f.id)} data-testid="bar" data-figure={f.id}>
              <span className="ch-bar-name">
                {of ? `${of}, ` : ''}
                {name}
                {doubtOf(f) !== undefined && <span className="ch-doubt">in doubt</span>}
              </span>
              <span className="ch-bar-number tabular-nums">{f.value === null ? 'unpublished' : f.number}</span>
              <span className="ch-bar" aria-hidden style={{ '--share': (f.value ?? 0) / most } as React.CSSProperties} data-hole={f.value === null || undefined} />
            </button>
          </li>
        ))}
      </ol>
      {fold && rows.length > fold && (
        <button type="button" className="ch-more" onClick={() => setAll(!all)} aria-expanded={all}>
          {all ? 'Show fewer' : `Show all ${rows.length}`}
        </button>
      )}
    </>
  );
}
/** One number a month, as columns. The one looked at is said in full above them. */
/** What is under a column: its year in two digits, its month's letter, or in a long row the year where one begins. */
function under(names: string[], i: number): string {
  const year = (n: string) => n.match(/\b(?:19|20)\d\d\b/)?.[0];
  if (/^\d{4}$/.test(names[i])) return `’${names[i].slice(2)}`;
  if (names.length <= 13) return names[i][0];
  const mine = year(names[i]);
  // A year of fewer than three columns has no room for its name.
  return mine && mine !== (i ? year(names[i - 1]) : undefined) && names.filter((n) => year(n) === mine).length > 2 ? mine : '';
}
function Series({ rows, onOpen }: { rows: { figure: Figure; name: string }[]; onOpen: Opens }) {
  const [on, setOn] = useState(rows.length - 1);
  const most = Math.max(...rows.map((r) => r.figure.value ?? 0));
  const now = rows[on];
  return (
    <div className="ch-series" onPointerLeave={() => setOn(rows.length - 1)}>
      <p aria-hidden>
        <b className="tabular-nums">{now.figure.words}</b> {now.name}
      </p>
      <ol>
        {rows.map(({ figure: f, name }, i) => (
          <li key={f.id}>
            <button type="button" aria-label={`${name}: ${f.words}`} title={`${name}: ${f.words}`} data-on={i === on || undefined} onPointerEnter={() => setOn(i)} onFocus={() => setOn(i)} onClick={() => onOpen(f.id)} data-testid="column" data-figure={f.id}>
              <i style={{ '--share': (f.value ?? 0) / most } as React.CSSProperties} />
              <span aria-hidden>{under(rows.map((r) => r.name), i)}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

const DAYS = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
const ofYear = (d: string) => (DAYS[Number(d.slice(0, 2)) - 1] + Number(d.slice(3)) - 1) / 365;
const dayWord = (d: string) => `${Number(d.slice(3))} ${MONTHS[Number(d.slice(0, 2)) - 1]}`;
/** Twelve months from left to right: when each thing is done in a usual year. */
export function Year({ rows, of, onOpen, under }: { rows: YearRow[]; of?: string; onOpen: Opens; under?: boolean }) {
  return (
    <div className="ch-year" data-testid="year-strip">
      {of && <p className="ch-soft">{of}</p>}
      {/* Beneath a chart that names its months already, the rows stand alone. */}
      {!under && (
        <div className="ch-months" aria-hidden>
          {MONTHS.map((m) => (
            <span key={m}>{m[0]}</span>
          ))}
        </div>
      )}
      <ul>
        {rows.map((r) => {
          const said = r.spans.map((s) => `${dayWord(s.from)} to ${dayWord(s.to)}${s.most ? `, mostly ${dayWord(s.most[0])} to ${dayWord(s.most[1])}` : ''}`).join(', and ');
          return (
            <li key={r.name}>
              <button type="button" onClick={() => onOpen(`say:${r.rests.join('+')}`)} title={said} data-testid="year-row">
                <span className="ch-year-name">{r.name}</span>
                <span className="ch-year-says">{said}</span>
                <span className="ch-year-line" aria-hidden>
                  {r.spans.flatMap((s) =>
                    // A span that runs over the new year is in two pieces.
                    pieces(s.from, s.to).map(([a, b]) => <i key={`${s.from}${a}`} style={{ left: `${a * 100}%`, width: `${(b - a) * 100}%` }} />).concat(s.most ? pieces(...s.most).map(([a, b]) => <i key={`m${a}`} data-most style={{ left: `${a * 100}%`, width: `${(b - a) * 100}%` }} />) : []),
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
const pieces = (from: string, to: string): [number, number][] => {
  const [a, b] = [ofYear(from), ofYear(to)];
  return a <= b ? [[a, b]] : [[a, 1], [0, b]];
};

/** From twice what a month renews on, a share of it reads better as so many times. */
const TWICE = 200;
/** Twelve months of one place. The one pressed is said in a sentence, and the map takes its colours from it. */
function Months({ book, part: p, month, onMonth, onOpen }: { book: Book; part: Extract<Part, { as: 'months' }>; month: string; onMonth?: (month: string) => void; onOpen: Opens }) {
  const all = MONTHS.map((name, i) => {
    const key = `m${String(i + 1).padStart(2, '0')}`;
    return { key, name, figure: book.cell(p.table, p.row, key) };
  });
  const most = Math.max(...all.map((m) => m.figure.value ?? 0));
  const { figure: f } = all.find((m) => m.key === month)!;
  const many = f.value !== null && f.value >= TWICE;
  return (
    <div data-testid="months" data-month={month}>
      <div className="ch-series ch-by-month">
        <p role="status">
          {p.says.split(/(\{\w+\})/).map((w, i) => (w === '{month}' ? <b key={i}>{monthName(month)}</b> : w === '{drawn}' ? <span key={i}><Fig of={f} onOpen={onOpen}>{many ? `${numberOf(f.value! / 100, 0)} times` : f.words}</Fig>{many ? '' : ' of'}</span> : w))}
        </p>
        <ol>
          {all.map((m) => (
            <li key={m.key}>
              <button type="button" aria-label={`${m.name}: ${m.figure.words}`} title={`${m.name}: ${m.figure.words}`} aria-pressed={m.key === month} data-on={m.key === month || undefined} onClick={() => onMonth?.(m.key)} data-testid="month" data-key={m.key}>
                <i style={{ '--share': (m.figure.value ?? 0) / most } as React.CSSProperties} />
                <span aria-hidden>{m.name[0]}</span>
              </button>
            </li>
          ))}
        </ol>
      </div>
      {p.year && <Year rows={p.year} onOpen={onOpen} under />}
      {book.table(p.table).note && <p className="ch-soft">{book.table(p.table).note}</p>}
    </div>
  );
}

export function PartOf(props: { book: Book; part: Part; month?: string; onMonth?: (month: string) => void; onOpen: Opens }) {
  const { day, ask } = useAsked();
  const { shown, ...held } = partAsOf(props.book, props.part, day);
  if (shown) return <Shown {...props} part={shown} foot={<Held of={held} onShow={ask} />} />;
  return (
    <section className="ch-part" data-testid="chain-part" data-as={props.part.as} data-held>
      <Head head={props.part.head} />
      <Held of={held} what={props.part.as === 'lines' || props.part.as === 'steps' ? 'sentence' : 'figure'} onShow={ask} />
    </section>
  );
}
function Shown({ book, part: p, month, onMonth, onOpen, foot }: { book: Book; part: Part; month?: string; onMonth?: (month: string) => void; onOpen: Opens; foot?: ReactNode }) {
  const asked = useContext(Asked);
  const cells = (rows: Extract<Part, { as: 'bars' }>['rows'], show: Extract<Part, { as: 'bars' }>['show']) => {
    const t = book.table(rows.table);
    return book.rows(rows).map((r) => ({ figure: book.cell(rows.table, r.id, rows.column, show, `${r.name}: ${book.column(t, rows.column).column.says}`), name: r.name, of: r.of }));
  };
  return (
    <section className="ch-part" data-testid="chain-part" data-as={p.as}>
      <Head head={p.head} note={'show' in p ? [p.note, p.show.unit].filter(Boolean).join(', ') : p.note} />
      {p.as === 'lines' && <Lines book={book} lines={p.lines} onOpen={onOpen} />}
      {p.as === 'stats' && (
        <ul className="ch-stats">
          {p.stats.map(({ figure, under }) => {
            const f = book.figure(figure);
            return (
              <li key={figure}>
                <button type="button" onClick={() => onOpen(f.id)} data-testid="stat" data-figure={f.id} data-asked={asked.get(f.id)?.length}>
                  {f.holes.length > 0 && <span>at least</span>}
                  <b className="tabular-nums">{f.unit === '%' ? f.words : f.number}</b>
                  {f.unit !== '%' && <span>{f.unit}</span>}
                  <span>
                    <Swatch mark={f.mark} /> {under}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {p.as === 'bars' && <Bars rows={cells(p.rows, p.show)} fold={p.fold} onOpen={onOpen} />}
      {p.as === 'said' && <Bars rows={p.bars.map((b) => ({ figure: book.figure(b.figure), name: b.label }))} onOpen={onOpen} />}
      {p.as === 'ledger' && <Ledger book={book} part={p} onOpen={onOpen} />}
      {p.as === 'months' && <Months book={book} part={p} month={month!} onMonth={onMonth} onOpen={onOpen} />}
      {p.as === 'model' && <ModelDraws site={book.site.id} part={p} />}
      {p.as === 'leads' && <Leads leads={p.leads} fold={p.fold} />}
      {p.as === 'codes' && (
        <>
          <dl className="ch-codes">
            {book.table(p.table).rows.filter((r) => r.in === p.good).map((r) => (
              <div key={r.id}>
                <dt className="tabular-nums">{`${r.id.slice(0, 4)}.${r.id.slice(4)}`}</dt>
                <dd>{r.name}</dd>
              </div>
            ))}
          </dl>
          <p className="ch-soft">
            {book.table(p.table).when}, as{' '}
            <a href={book.table(p.table).paper.url} target="_blank" rel="noreferrer">
              {book.table(p.table).paper.credit}
            </a>{' '}
            words it.
          </p>
        </>
      )}
      {p.as === 'series' && <Series rows={cells(p.rows, p.show)} onOpen={onOpen} />}
      {p.as === 'split' &&
        (() => {
          const whole = book.figure(p.whole);
          return (
            <>
              <p className="ch-whole">
                <Swatch mark={whole.mark} /> <Fig of={whole} onOpen={onOpen} /> in all
              </p>
              <div className="ch-split" aria-hidden>
                {p.slices.map((s, i) => (
                  <i key={s.figure} style={{ flexGrow: book.figure(s.figure).value ?? 0, '--i': i } as React.CSSProperties} />
                ))}
              </div>
              <ol className="ch-slices">
                {p.slices.map((s, i) => {
                  const f = book.figure(s.figure);
                  return (
                    <li key={s.figure}>
                      <button type="button" onClick={() => onOpen(f.id)} data-testid="slice" data-figure={f.id}>
                        <i aria-hidden style={{ '--i': i } as React.CSSProperties} />
                        <span>{s.label}</span>
                        <span className="tabular-nums">{f.words}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </>
          );
        })()}
      {p.as === 'steps' && (
        <>
          {p.year && <Year rows={p.year} of={p.yearOf} onOpen={onOpen} />}
          <ol className="ch-steps">
            {p.steps.map((s, i) => (
              <li key={s.name} data-trade={s.trade} data-testid="chain-step">
                <span className="ch-step-number tabular-nums" aria-hidden>
                  {i + 1}
                </span>
                <div>
                  <h4>{s.name}</h4>
                  <Lines book={book} lines={s.lines} onOpen={onOpen} />
                </div>
              </li>
            ))}
          </ol>
        </>
      )}
      {foot}
    </section>
  );
}

// ── what a figure depends on ───────────────────────────────────────────
const Fact = ({ name, children }: { name: string; children: ReactNode }) => (
  <div className="ch-fact">
    <dt>{name}</dt>
    <dd>{children}</dd>
  </div>
);
/** Papers name a day, a month or a year. */
const when = (d: string | null) => (d ? dateWord(d) : 'no date given');

function Words({ read, says }: { read: Spoken['rests'][number]['read']; says?: string }) {
  return (
    <div className="space-y-2" data-testid="rests-words">
      {says && <p>{says}</p>}
      {read.asWritten && (
        <p className="ch-soft">
          As written: <span className="tabular-nums text-ink">{read.asWritten}</span>
        </p>
      )}
      <blockquote className="at-quote">
        <p>{read.quote}</p>
        {read.translated && <p className="mt-1 text-ink-soft">In English: {read.translated}</p>}
      </blockquote>
      {read.source ? <SourceLine source={read.source} locator={read.locator} /> : <p className="text-signal-warn">Its source is missing.</p>}
    </div>
  );
}
/** How many rows of a long list show before “Show all”. */
const FIRST = 8;
/** A long list of inputs, the first few of it. */
function Inputs({ of, onOpen }: { of: Figure[]; onOpen: Opens }) {
  const [all, setAll] = useState(false);
  const id = useId();
  // Inputs a person can press are the ones that hold something of their own; a plain number says what it is.
  return (
    <>
      <ul className="ch-inputs" id={id}>
        {(all ? of : of.slice(0, FIRST)).map((f, i) => (
          <li key={`${f.id}${i}`}>
            {f.read?.from === 'given' ? (
              <span className="ch-input">
                <span>{f.says}</span>
                <b className="tabular-nums">{f.number}</b>
              </span>
            ) : (
              <button type="button" className="ch-input" onClick={() => onOpen(f.id)} data-testid="input" data-figure={f.id}>
                <Swatch mark={f.mark} />
                <span>{f.says}</span>
                <b className="tabular-nums">{f.words}</b>
                <ChevronRight size={14} aria-hidden />
              </button>
            )}
          </li>
        ))}
      </ul>
      {of.length > FIRST && (
        <button type="button" className="ch-more" aria-expanded={all} aria-controls={id} onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${of.length}`}
        </button>
      )}
    </>
  );
}

/** What was opened on a day it had not yet come out. */
function Late({ of }: { of: { since: string | null; undated: boolean } }) {
  const day = useDay((s) => s.day);
  const s = stands(of, day);
  return day && s !== 'out' ? <After day={day} date={s === 'later' ? of.since : null} /> : null;
}
/** The documents a figure depends on, as a question carries them. */
const evidenceOf = (f: Figure): string[] => restsOn(f).slice(0, FIRST).map((d) => `${[d.title, d.publisher, d.edition].filter(Boolean).join(', ')}: ${d.url}`);
/** The documents a calculated figure depends on. */
function RestsOn({ of }: { of: Rest[] }) {
  const [all, setAll] = useState(false);
  const id = useId();
  const dates = of.flatMap((d) => d.published ?? []);
  const oldest = [...dates].sort((a, b) => endOf(a).localeCompare(endOf(b)))[0];
  const undated = of.length - dates.length;
  const stating = `${undated === 1 ? 'states' : 'state'} no date.`;
  // The oldest date speaks for the dated documents alone, so a summary with some undated says which it covers.
  const summary = !oldest
    ? `${plural(undated, 'document')} ${stating}`
    : !undated
      ? `${plural(of.length, 'document')}, ${of.length > 1 ? 'the oldest published' : 'published'} ${dateWord(oldest)}.`
      : dates.length === 1
        ? `${plural(of.length, 'document')}. 1 published ${dateWord(oldest)}, ${undated} ${stating}`
        : `${plural(of.length, 'document')}, the oldest dated one published ${dateWord(oldest)}. ${undated} ${stating}`;
  return (
    <section data-testid="rests-on">
      <h3>Rests on</h3>
      <p>{summary}</p>
      <ul className="ch-inputs" id={id}>
        {(all ? of : of.slice(0, FIRST)).map((d) => (
          <li key={`${d.url} ${d.edition}`} className="py-1.5 break-words">
            <a href={d.url} target="_blank" rel="noreferrer" className="at-out font-medium">
              {d.title}
              <ExternalLink size={13} className="inline ml-1 -mt-0.5" aria-hidden />
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
            <div className="ch-soft">{[d.publisher, d.edition].filter(Boolean).join(', ')}</div>
            <div className="ch-soft">{d.published ? `Published ${dateWord(d.published)}` : 'No date stated'}</div>
          </li>
        ))}
      </ul>
      {of.length > FIRST && (
        <button type="button" className="ch-more" aria-expanded={all} aria-controls={id} onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${of.length}`}
        </button>
      )}
    </section>
  );
}
/** The name of the entry, for a cell of a list of places: each row of its column counts itself as one. */
export function listed(f: Figure): string | null {
  if (f.read?.from !== 'table') return null;
  const { table, row, column } = f.read;
  const at = table.columns.findIndex((c) => c.key === column.key);
  return table.rows.every((r) => r.values[at] === 1) ? (row.of ? `${row.of}, ${row.name}` : row.name) : null;
}
/** The table cell a figure reads. A cell opened from the map goes by its table, row and column. */
const cellOf = (f: Figure) => (f.read?.from === 'table' ? `${f.read.id}/${f.read.row.id}/${f.read.column.key}` : null);
const isSame = (a: Figure, b: Figure) => a.id === b.id || (cellOf(a) !== null && cellOf(a) === cellOf(b));
/** Recorded disagreements, each side with who states it. `here` is the figure whose page this is on. */
export function Differs({ book, of, here, onOpen }: { book: Book; of: Differ[]; here?: Figure; onOpen: Opens }) {
  const { day, ask } = useAsked();
  const { shown: all, ...held } = sift(
    of,
    // Two sides stand against each other, so a disagreement begins when the second comes out.
    (d) => { const sides = d.sides.map((s) => book.figure(s.figure)); return sides.find((s) => stands(s, day) === 'later') ?? sides.find((s) => s.undated) ?? sides[0]; },
    day,
  );
  if (!all.length && !held.later && !held.undated) return null;
  return (
    <section className={cx('ch-part', here && '!pb-0')} data-testid="differs">
      {here ? <h3>Sources disagree</h3> : <Head head="Sources disagree" />}
      {all.map((d) => (
        <div key={d.id} className="ch-differ">
          <p>{d.says}</p>
          <ul>
            {d.sides.map((s) => {
              const f = book.figure(s.figure);
              return (
                <li key={s.figure}>
                  <Swatch mark={f.mark} />
                  <span>
                    {here && isSame(f, here) ? f.words : <Fig of={f} onOpen={onOpen} />} {s.who}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      <Held of={held} what="difference" onShow={ask} />
    </section>
  );
}
const papersOf = (book: Book, keys: string[]): string[] => [
  ...new Set(
    keys.flatMap((k) => {
      const s = book.rest(k).read.source;
      return s ? [`${s.title}, ${s.publisher}: ${s.url}`] : [];
    }),
  ),
];
export function FigurePage({ book, of: f, onOpen, onView }: { book: Book; of: Figure; onOpen: Opens; onView: (view: string) => void }) {
  const { day, ask } = useAsked();
  const all = book.usedBy(f.id);
  const { shown: sentences, ...held } = sift(all.sentences, (s) => s, day);
  const used = { sentences, figures: all.figures.filter((x) => stands(x, day) === 'out') };
  const t = f.read?.from === 'table' ? f.read : null;
  const doubt = doubtOf(f);
  const leads = leadsOf(book, f);
  const again = reworked(book, f.id);
  const documents = f.sum ? restsOn(f) : [];
  const differs = book.chain.differ.filter((d) => d.sides.some((s) => isSame(book.figure(s.figure), f)));
  return (
    <div className="ch-figure" data-testid="figure-page" data-figure={f.id} data-mark={f.mark}>
      <p className="ch-figure-mark">
        {/* An assumption is said in full below, so its mark has no sentence of its own here. */}
        <Swatch mark={f.mark} says={false} /> <b>{MARKS[f.mark]}</b> {f.mark !== 'if' && <span className="ch-soft">{MEANS[f.mark]}</span>}
      </p>
      <Late of={f} />
      {assumptionsOf(f).map((a) => (
        <p key={a} className="ch-supposes" data-testid="supposes">
          <b>Assumption:</b> {a}
        </p>
      ))}
      <dl>
        {f.read?.from === 'words' && f.read.of && <Fact name="About">{f.read.of}</Fact>}
        {t && (
          <Fact name={t.table.row[0].toUpperCase() + t.table.row.slice(1)}>
            {t.row.of ? `${t.row.of}, ` : ''}
            {t.row.name}
          </Fact>
        )}
        {f.when && <Fact name="For">{f.when}</Fact>}
        {f.si && <Fact name="In SI">about {f.si}</Fact>}
      </dl>
      {doubt !== undefined && (
        <p className="ch-supposes" data-testid="doubt">
          <b>The reported weight is uncertain.</b> The weight and value reported for {t!.table.row === 'way' ? 'this trade flow' : 'some of its trade flows'} are inconsistent. Using the previous year’s price, adjusted for the change in world price, the weight would be about {short(doubt)} {t!.column.unit}.
        </p>
      )}
      {leads.length > 0 && <Leads leads={leads} />}
      <Differs book={book} of={differs} here={f} onOpen={onOpen} />
      {f.sum && (
        <section>
          <h3>Calculation</h3>
          <p data-testid="sum">
            {f.sum}
            {f.value !== null && (
              <>
                : <b className="tabular-nums">{f.words}</b>
              </>
            )}
          </p>
          {again !== null && (
            <p className={again ? 'ch-soft' : 'text-signal-error'} data-testid="reworked">
              Worked again from its inputs: {again ? 'same value.' : 'a different value.'}
            </p>
          )}
          <Inputs of={f.inputs} onOpen={onOpen} />
          {f.holes.length > 0 && (
            <p className="ch-soft" data-testid="holes">
              Not included because no value was published: {f.holes.join(', ')}. The actual total may be larger.
            </p>
          )}
        </section>
      )}
      {documents.length > 0 && <RestsOn of={documents} />}
      {f.read?.from === 'words' && (
        <section>
          <h3>Source</h3>
          <Words read={f.read} says={f.read.says} />
        </section>
      )}
      {t && (
        <section>
          <h3>Source</h3>
          <a href={t.table.paper.url} target="_blank" rel="noreferrer" className="at-out font-medium" data-testid="paper-link">
            {t.table.paper.title}
            <ExternalLink size={13} className="inline ml-1 -mt-0.5" aria-hidden />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
          <dl>
            <Fact name="Publisher">{t.table.paper.publisher}</Fact>
            <Fact name="Row">
              <span data-testid="row">{t.row.name}</span>
            </Fact>
            <Fact name="Column">{t.column.says}</Fact>
            {!listed(f) && (
              <Fact name="In the table">
                <span className="tabular-nums" data-testid="cell">
                  {t.cell === null ? (t.table.blank ?? 'empty') : `${t.cell.toLocaleString('en-US', { maximumFractionDigits: 6 })} ${t.column.unit}`}
                </span>
              </Fact>
            )}
            <Fact name="Edition">{t.table.paper.edition}</Fact>
            <Fact name="Published">{when(t.table.paper.released)}</Fact>
            <Fact name="Read on">{dateWord(t.table.paper.readOn)}</Fact>
            <Fact name="Terms">{t.table.paper.terms}</Fact>
            <Fact name="Changes">{t.table.paper.changes}</Fact>
          </dl>
          {t.table.note && <p className="ch-soft">{t.table.note}</p>}
        </section>
      )}
      <Questions of={{ subject: book.site.id, page: book.site.name, figure: f.id, about: `${f.says}: ${f.words}${f.when ? `, ${f.when}` : ''}`, evidence: evidenceOf(f) }} />
      {(all.sentences.length > 0 || used.figures.length > 0) && (
        <section data-testid="used-by">
          <h3>Used by</h3>
          <ul className="ch-used">
            {used.sentences.map((s) => (
              <li key={s.where + s.text}>
                <button type="button" onClick={() => onView(s.view)}>
                  <span className="ch-soft">{s.where}</span>
                  <span>{s.text}</span>
                </button>
              </li>
            ))}
          </ul>
          <Held of={held} onShow={ask} />
          {used.figures.length > 0 && <Inputs of={used.figures} onOpen={onOpen} />}
        </section>
      )}
    </div>
  );
}
/** What a sentence without a number depends on: each statement in its own words. */
export function StatementPage({ book, keys }: { book: Book; keys: string[] }) {
  return (
    <div className="ch-figure divide-y divide-line" data-testid="statement-page">
      {keys.map((k) => {
        const r = book.rest(k);
        return (
          <div key={k} className={cx('py-3 first:pt-0')}>
            <p className="ch-figure-mark">
              <Swatch mark={r.mark} says={false} /> <b>{MARKS[r.mark]}</b>
            </p>
            <Late of={{ since: r.read.date, undated: r.read.date === null }} />
            <Words read={r.read} says={r.says} />
          </div>
        );
      })}
      <Questions of={{ subject: book.site.id, page: book.site.name, figure: `say:${keys.join('+')}`, about: keys.map((k) => book.rest(k).says).join(' '), evidence: papersOf(book, keys) }} />
    </div>
  );
}
