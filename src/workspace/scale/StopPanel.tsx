// The side panel while the scale stage is up: what the view on the glass is, what it states and from which source, whether
// it mattered to the result a person holds, and what the record lacks. The composer under it takes the view as a reference.
import { useState, type ReactNode } from 'react';
import { ArrowUpRight, ChevronDown, ChevronRight, ExternalLink, MessageSquareText, Pencil, Plus, Trash2, Undo2 } from 'lucide-react';
import { useStore } from '@/store';
import { cx } from '@/components/ui';
import { kindWords, type ContextRecord } from '@/lib/contexts';
import type { Constituent, FenceData, FenceStream, FenceUtility, ScaleFact, ScaleFeature, ScaleLadder, ScaleStop } from '@/lib/scales';
import { parseRef, type FlowsheetSheet } from '@/lib/sheet';
import { askHere } from '../asking';
import { Section } from '../bits';
import { inUnits, num, prettyUnit, share as percent, showValue, unsaid, words } from '../format';
import { TITLE } from '../Head';
import { named, owned, useHeld } from '../held';
import { Influence, useInfluence, VERDICT } from '../InfluencePanel';
import { useSheet } from '../state';
import { contextOf, crossingOf, stopOf, useScale } from './store';
import { isGeneral, sizeWords, standingOf } from './words';
import { lengthWords } from './ladder';

export function StopPanel({ sheet }: { sheet: FlowsheetSheet }) {
  const s = useScale();
  const units = useSheet((x) => x.units);
  const stop = stopOf(s);
  if (!s.ladder || !stop) return null;
  const record = contextOf(stop);
  // What stands on this project's own record is read here in the units of the sheet; a cited reference stands as its source writes it.
  const ours = stop.standing === 'record' || !!stop.ref?.startsWith('component:');
  const read = (text: string) => (ours ? inUnits(text, units) : text);
  // A kept record's readings, its standing and its note have places of their own in this panel.
  const told = record && ['Standing', 'Note', ...(record.readings ?? []).map((r) => r.label)];
  // A chemical's properties are the same for every project, so they stand apart from what the file states of it.
  const general = new Set(stop.view === 'constituent' ? (stop.data as { constituent: Constituent }).constituent.properties.map((p) => p.label) : []);
  const facts = told ? stop.facts.filter((f) => !told.includes(f.label)) : stop.facts;
  // The fence is nobody's name: a question there is about what crosses it.
  const askable = !!stop.ref || !!crossingOf(stop, s.picked)?.ref;
  const proof = shared(stop.features);
  const [span] = stop.span ? sentences(stop.span.words) : [''];
  // A view as large as one of its own sizes says its width by that one.
  const sized = stop.features.some((f) => Math.abs(f.metres - (stop.span?.metres ?? 0)) < 1e-9 * f.metres);
  const states = facts.filter((f) => !general.has(f.label));
  return (
    <div className="p-4" data-testid="stop-panel" data-stop={stop.id}>
      <Removed />
      <h2 className={TITLE}>{stop.label}</h2>
      {record && <p className="text-[12.5px] leading-[18px] text-ink-soft mt-0.5">{kindWords(record.kind)}, {record.standing === 'verified' ? 'verified' : 'assumed for this study'}</p>}
      {/* Whose picture it is stands by the title on the glass. */}
      <p className="text-[13.5px] leading-[20px] mt-2 break-words">{unsaid(read(stop.words), `${standingOf(stop)}.`)}</p>
      <p className="text-[12.5px] leading-[18px] text-ink-soft mt-1 break-words" data-testid="stop-source">
        {stop.sourceUrl ? (
          <a className="underline decoration-dotted underline-offset-2 hover:decoration-solid" href={stop.sourceUrl} target="_blank" rel="noreferrer">
            {stop.source} <ExternalLink size={12} className="inline align-[-1px]" aria-label="opens in a new tab" />
          </a>
        ) : (
          stop.source
        )}
      </p>
      <div className="flex flex-wrap items-center gap-1.5 mt-3">
        {askable && (
          <button type="button" className="btn btn-sm" onClick={() => askHere()} data-testid="stop-ask">
            <MessageSquareText size={13} aria-hidden /> Ask Postdoc about this
          </button>
        )}
        {record && (
          <button type="button" className="btn btn-sm" onClick={() => s.write(record)} data-testid="context-edit">
            <Pencil size={13} aria-hidden /> Edit
          </button>
        )}
        {record && <Remove record={record} />}
      </div>

      <div className="mt-4">
        <Crossing stop={stop} sheet={sheet} />
        {stop.view === 'fence' && <Matter stop={stop} sheet={sheet} />}
        {record && (record.readings ?? []).length > 0 && (
          <Section title="Readings" count={record.readings!.length}>
            {record.readings!.map((r, i) => (
              <div key={i} className="of-row">
                <span className="text-ink-soft break-words">{r.period ? `${r.label}, ${r.period}` : r.label}</span>
                <span className="font-num whitespace-nowrap text-right">
                  {num(r.value)} <span className="text-ink-soft">{prettyUnit(r.unit)}</span>
                </span>
              </div>
            ))}
          </Section>
        )}
        <Facts key={`${stop.id}/states`} title="What it states" list={states} ours={ours} />
        {stop.view !== 'fence' && <Matter stop={stop} sheet={sheet} />}
        <Facts key={`${stop.id}/pure`} title="The pure chemical, general reference" list={facts.filter((f) => general.has(f.label))} ours={ours} />
        {(stop.features.length > 0 || stop.span) && (
          <Section title="Sizes" count={stop.features.length || undefined}>
            {stop.span && !sized && (
              <div className="of-row">
                <span className="text-ink-soft">This view</span>
                <span className="text-right" title={stop.span.words}>{span.length > LONG + 8 ? lengthWords(stop.span.metres, 4) : sizeWords(span)}</span>
              </div>
            )}
            {stop.features.map((f) => (
              <Size key={f.key} f={f} proof={proof} on={s.picked === f.key} pick={() => s.pick(f.key)} />
            ))}
            {proof && <p className="text-[12.5px] leading-[18px] text-ink-soft mt-1.5">{proof}</p>}
            {stop.resolution && <p className="text-[12.5px] leading-[18px] text-ink-soft mt-1.5">{stop.resolution.words}</p>}
          </Section>
        )}
        <Section title="Date and area">
          <dl>
            <Line label={isGeneral(stop.standing) ? 'Read on' : 'Date'} value={stop.date ?? 'No date is stated'} quiet={!stop.date} />
            <Line label="Area it speaks for" value={stop.scope ?? 'No area is stated'} quiet={!stop.scope} />
            {record && <Line label="Kept by" value={`${record.by}, ${new Date(record.at).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}`} />}
            {record?.note && <Line label="Note" value={record.note} />}
          </dl>
        </Section>
        <Missing ladder={s.ladder} stop={stop} write={() => s.write(s.ladder!.sited ? 'city' : 'site')} />
      </div>
    </div>
  );
}

/** Everything that crosses the fence, with the one picked on the glass set out first. */
function Crossing({ stop, sheet }: { stop: ScaleStop; sheet: FlowsheetSheet }) {
  const { picked, pick, show } = useScale();
  const units = useSheet((x) => x.units);
  if (stop.view !== 'fence') return null;
  const d = stop.data as FenceData;
  const at = crossingOf(stop, picked);
  const stream = (x: FenceStream) => ({ key: x.ref, label: x.label, says: x.mass === null ? 'No flow stated' : words(showValue({ value: x.mass, unit: x.unit }, units)) });
  const utility = (x: FenceUtility) => ({ key: x.key, label: x.label, says: words(showValue({ value: x.value, unit: x.unit }, units)) });
  const [first, on] = [at?.crossing, at && ('mass' in at.crossing ? stream(at.crossing) : utility(at.crossing as FenceUtility))];
  const groups = [
    { title: 'Feeds', rows: d.feeds.map(stream) },
    { title: 'Products', rows: d.products.map(stream) },
    { title: 'Wastes and vents', rows: d.wastes.map(stream) },
    { title: 'Water that goes round inside', rows: d.within.map(stream) },
  ].filter((g) => g.rows.length);
  return (
    <>
      {at && on && first && (
        <div className="mb-4 rounded-lg border border-violet/50 bg-violet-wash/60 p-3" aria-live="polite" data-testid="crossing">
          <p className="text-[13.5px] leading-[19px] font-semibold break-words">{on.label}</p>
          <p className="font-num text-[17px] leading-[24px] font-semibold">{on.says}</p>
          {'share' in first && first.share !== null && <p className="text-[12.5px] leading-[18px] text-ink-soft">{percent(first.share)} of the mass on this side of the fence</p>}
          {first.words && <p className="text-[12.5px] leading-[18px] text-ink-soft break-words">{inUnits(first.words, units)}</p>}
          {at.ref && (
            <div className="flex flex-wrap gap-1.5 mt-2">
              <button type="button" className="btn btn-sm" onClick={() => show(at.ref)} data-testid="crossing-show">
                Show it on the sheet <ArrowUpRight size={12} aria-hidden />
              </button>
            </div>
          )}
          {at.ref && <Across of={at.ref} sheet={sheet} />}
        </div>
      )}
      {groups.map((g) => (
        <Section key={g.title} title={g.title} count={g.rows.length} open={g.rows.length < 4}>
          {g.rows.map((r) => (
            <button key={r.key} type="button" className="of-row" data-on={picked === r.key} aria-pressed={picked === r.key} onClick={() => pick(r.key)} title="Mark it on the fence">
              <span className="text-ink-soft break-words">{r.label}</span>
              <span className="font-num whitespace-nowrap">{r.says}</span>
            </button>
          ))}
        </Section>
      ))}
    </>
  );
}

/** How many of a view's facts stand open; the rest wait behind a button, so the answer under them stays in sight. */
const FEW = 7;

function Facts({ title, list, ours }: { title: string; list: ScaleFact[]; ours: boolean }) {
  const units = useSheet((x) => x.units);
  const show = useScale((x) => x.show);
  const [all, setAll] = useState(false);
  if (!list.length) return null;
  const folds = list.length > FEW + 1;
  return (
    <Section title={title} count={list.length}>
      {(all || !folds ? list : list.slice(0, FEW)).map((f, i) => (
        <Fact key={`${f.label}/${i}`} f={ours ? { ...f, value: sizeWords(inUnits(f.value, units, true)) } : f} title={f.value} show={show} />
      ))}
      {folds && (
        <button type="button" className="min-h-[26px] text-left text-[12.5px] text-ink-soft hover:text-ink underline decoration-dotted underline-offset-2" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show ${list.length - FEW} more`}
        </button>
      )}
    </Section>
  );
}

function Fact({ f, title, show }: { f: ScaleFact; /** The figure as the record writes it. */ title: string; show: (ref: string) => void }) {
  const long = f.value.length > 24;
  const words = (
    <>
      <span className="text-ink-soft break-words">{f.label}</span>
      <span className={cx('min-w-0 break-words', !long && 'text-right')}>{f.value}</span>
    </>
  );
  // A fact with a ref is a value of the sheet; one of anything else stays words.
  return f.ref && parseRef(f.ref) ? (
    <button type="button" className={cx('of-row group', long && '!grid-cols-1')} onClick={() => show(f.ref!)} title={`${title}. Go back to the sheet at ${f.label.toLowerCase()}`} data-testid="stop-fact" data-ref={f.ref}>
      <span className="text-ink-soft break-words">{f.label}</span>
      <span className={cx('min-w-0 break-words', !long && 'text-right')}>
        {f.value}
        <ArrowUpRight size={12} className="inline ml-1 text-ink-soft align-[-1px]" aria-hidden />
      </span>
    </button>
  ) : (
    <div className={cx('of-row', long && '!grid-cols-1')} title={title}>{words}</div>
  );
}

/** More letters than fit beside a label. */
const LONG = 26;
const sentences = (words: string) => words.split(/(?<=\.)\s/);
/** What the source says of every size alike, such as how their unit was proved: said once, under them all. */
function shared(features: ScaleFeature[]): string | null {
  const tails = features.map((f) => sentences(f.words).slice(1).join(' '));
  return tails.length > 1 && tails[0] && tails.every((t) => t === tails[0]) ? tails[0] : null;
}

/** A size in this view, to mark on the glass and the ruler. What the source says of it goes under it where it is a sentence. */
function Size({ f, proof, on, pick }: { f: ScaleFeature; proof: string | null; on: boolean; pick: () => void }) {
  const own = proof ? f.words.slice(0, -proof.length) : f.words;
  const long = own.trim().length > LONG;
  // A note that starts with the size in the record's unit and in metres gives it to the row.
  const [, said, note] = (long && own.trim().match(/^([\d.,]+ \S+, [\d.,]+ \S+?)\. (.+)$/s)) || [];
  const size = said ? sizeWords(said) : long ? lengthWords(f.metres, 4) : sizeWords(own);
  return (
    <button type="button" className="of-row" data-on={on} aria-pressed={on} title={`${f.words} Mark it on the glass and the ruler`} onClick={pick} data-testid="stop-size" data-key={f.key}>
      <span className="text-ink-soft break-words">{f.label}</span>
      <span className="text-right whitespace-nowrap">{size}</span>
      {long && <span className="col-span-2 text-[12.5px] leading-[18px] text-ink-soft">{note ?? unsaid(own.trim(), `${size}.`)}</span>}
    </button>
  );
}

function Line({ label, value, quiet }: { label: string; value: ReactNode; quiet?: boolean }) {
  return (
    <div className="of-row !grid-cols-[112px_minmax(0,1fr)]">
      <dt className="text-ink-soft">{label}</dt>
      <dd className={cx('break-words', quiet && 'text-ink-soft italic')}>{value}</dd>
    </div>
  );
}

/** The value a question of influence is about: the held one, the one a person came from, or the run's first result. */
function useOn(sheet: FlowsheetSheet): { ref: string; words: string } | null {
  const home = useScale((x) => x.home.ref);
  const held = useHeld((x) => x.held);
  const mine = held?.recordId === sheet.recordId && !held.probe ? held.ref : null;
  const ref = [mine, home].find((r) => r && (parseRef(r)?.rest || r.startsWith('run:'))) ?? sheet.results[0]?.ref;
  if (!ref) return null;
  return { ref, words: owned(sheet, ref) };
}

/** The same question for the thing picked on the fence, answered as it is picked. */
function Across({ of, sheet }: { of: string; sheet: FlowsheetSheet }) {
  const on = useOn(sheet);
  if (!on || on.ref === of) return null;
  return (
    <div className="mt-3 pt-3 border-t border-violet/30" data-testid="crossing-matter">
      <h3 className="text-[13px] leading-[19px] font-semibold mb-1.5">Did it matter to {on.words}?</h3>
      <Answered of={of} on={on.ref} recordId={sheet.recordId} />
    </div>
  );
}

/** The answer in its verdict's one line; the steps that lead to it open under it. */
function Answered({ of, on, recordId }: { of: string; on: string; recordId: string }) {
  const { answer } = useInfluence(recordId, of, on);
  const [open, setOpen] = useState(false);
  if (!answer) return <Influence of={of} on={on} recordId={recordId} dense />;
  const v = VERDICT[answer.verdict.standing];
  const Icon = open ? ChevronDown : ChevronRight;
  return (
    <>
      {open ? (
        <Influence of={of} on={on} recordId={recordId} dense />
      ) : (
        <p className="text-[13.5px] leading-[20px] font-semibold" data-testid="influence" data-standing={answer.verdict.standing} data-folded>
          <span className={cx('inline-block rounded border px-1.5 mr-1.5 text-[11.5px] leading-[18px]', v.look)}>{v.tag}</span>
          {answer.verdict.title}
        </p>
      )}
      <button type="button" className="mt-1 min-h-[26px] inline-flex items-center gap-1 text-[12.5px] text-ink-soft hover:text-ink" aria-expanded={open} onClick={() => setOpen(!open)} data-testid="influence-fold">
        <Icon size={13} aria-hidden /> {open ? 'Fold the steps' : 'How far the record goes'}
      </button>
    </>
  );
}

/** What the question is about, by name where the view is of a part or a picture of it: the record knows water, and the answer
 *  speaks of that water, whatever a general drawing of a molecule shows. */
function asked(stop: ScaleStop, sheet: FlowsheetSheet): string {
  const ref = stop.ref!;
  if (ref.startsWith('component:')) return ref.slice('component:'.length);
  const of = parseRef(ref) ? owned(sheet, ref) : null;
  return !of || named(sheet, ref) === stop.label ? 'this' : of;
}

/** Whether this view mattered to that value. */
function Matter({ stop, sheet }: { stop: ScaleStop; sheet: FlowsheetSheet }) {
  const owed = useStore((x) => x.stateOutbox.some((e) => e.kind === 'contexts' && `context:${e.id}` === stop.ref));
  const at = useOn(sheet);
  const picked = useScale((x) => x.picked);
  if (stop.view === 'fence' && at && !crossingOf(stop, picked))
    return (
      <Section title={`Did it matter to ${at.words}?`}>
        <p className="text-[13px] leading-[19px]">Pick a stream or a utility on the fence. Each crossing is answered by itself, and Postdoc can be asked about it.</p>
      </Section>
    );
  // A file with no run states no result of its own to ask about, and the panel says how to ask.
  if (!at && stop.direction === 'out')
    return (
      <Section title="Did it matter?">
        <p className="text-[13px] leading-[19px]">This file states no result to ask about. On the sheet, open a value such as a heat duty and hold it. Each wider view then says whether it mattered to that value.</p>
      </Section>
    );
  if (!stop.ref || !at || stop.ref === at.ref) return null;
  const on = at.ref;
  return (
    <Section title={`Did ${asked(stop, sheet)} matter to ${at.words}?`}>
      {owed ? <p className="text-[13px] leading-[19px] text-ink-soft">This is on its way to the service. The answer comes once it is kept.</p> : <Answered key={`${stop.ref}/${on}`} of={stop.ref} on={on} recordId={sheet.recordId} />}
      {isGeneral(stop.standing) && <p className="mt-1 text-[12.5px] leading-[18px] text-ink-soft">Reference facts describe the world. They cannot establish what caused a result of this run.</p>}
    </Section>
  );
}

/** What this record lacks, path by path, so a view that is not there reads as missing. */
function Missing({ ladder, stop, write }: { ladder: ScaleLadder; stop: ScaleStop; write: () => void }) {
  const path = useScale((x) => x.path);
  const units = useSheet((x) => x.units);
  const mine = ladder.skipped.filter((x) => x.path === path || x.path === 'site');
  const rest = ladder.skipped.filter((x) => !mine.includes(x));
  const row = (x: (typeof mine)[number], i: number) => (
    <li key={`${x.path}/${x.label}/${i}`} className="py-1.5 border-b border-line last:border-b-0">
      <span className="block font-medium">{x.label}</span>
      <span className="block text-ink-soft">{inUnits(x.why, units)}</span>
    </li>
  );
  return (
    <>
      {ladder.skipped.length > 0 && (
        <Section title="Not in this record" count={ladder.skipped.length} open={mine.length > 0 && mine.length < 5}>
          <ul className="text-[12.5px] leading-[18px]" data-testid="stop-skipped">
            {[...mine, ...rest].map(row)}
          </ul>
        </Section>
      )}
      {stop.direction === 'out' && (
        <div className="border-t border-line pt-3">
          <button type="button" className="btn btn-sm" onClick={write} data-testid="context-add">
            <Plus size={13} aria-hidden /> Add what stands round the plant
          </button>
          <p className="text-[12.5px] leading-[18px] text-ink-soft mt-1.5">A site, a city, a watershed, the weather or a region, from a source you name. It is kept with this project, and no run reads it.</p>
        </div>
      )}
    </>
  );
}

function Remove({ record }: { record: ContextRecord }) {
  const drop = useStore((x) => x.dropContext);
  return (
    <button
      type="button"
      className="btn btn-sm"
      onClick={() => {
        useScale.setState({ removed: record });
        drop(record.id);
      }}
      data-testid="context-remove"
    >
      <Trash2 size={13} aria-hidden /> Remove
    </button>
  );
}

/** A record just taken away, with the way to put it back. */
function Removed() {
  const removed = useScale((x) => x.removed);
  const back = useStore((x) => x.contexts.some((c) => c.id === removed?.id));
  const keep = useStore((x) => x.keepContext);
  const [seen] = useState(() => removed);
  if (!removed || back) return null;
  return (
    <div className={cx('mb-3 rounded-md border border-line bg-surface-0 px-3 py-2 text-[13px] leading-[19px] flex items-start gap-2', !seen && 'anim-in')} role="status" data-testid="context-removed">
      <span className="flex-1 min-w-0 break-words">{removed.name} is removed from this project.</span>
      <button
        type="button"
        className="btn btn-sm shrink-0"
        onClick={() => {
          keep(removed);
          useScale.setState({ removed: null });
        }}
        data-testid="context-restore"
      >
        <Undo2 size={13} aria-hidden /> Put it back
      </button>
    </div>
  );
}
