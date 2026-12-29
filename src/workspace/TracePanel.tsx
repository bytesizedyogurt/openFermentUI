// Where one value comes from, the answer first: the value, what it is and its part of a whole, and an input to try. Then
// the relation it closes, what went into it with the same numbers as on the sheet, and the checks.
import { useState } from 'react';
import { ArrowLeft, ArrowUpRight, BookOpen, Check, ChevronDown, ChevronRight, Loader2, Maximize, Search, SlidersHorizontal, Spline } from 'lucide-react';
import { href } from '@/router';
import { stampsIn } from '@/lib/proforma';
import { useStore } from '@/store';
import { searchLiterature, type SearchResponse } from '@/lib/literature';
import type { FlowsheetSheet, SheetValue, ValueTrace } from '@/lib/sheet';
import { cx } from '@/components/ui';
import { Actions, Reading, Section, ShareBar, passageAt, refWords, valueAt } from './bits';
import { ChangeEditor, Inputless } from './ChangeEditor';
import { inOther } from './compare';
import { column, columnsOf, inColumns, inUnits, midway, num, plural, prettyUnit, putIn, show, showValue, type Shown } from './format';
import { inSentence } from './held';
import { outside, wholeFor } from './graph';
import { PanelHead, TITLE, headOf } from './Head';
import { inputName, settable } from './inputs';
import { OwnInputs } from './InfluencePanel';
import { keepNow } from './keepPin';
import { besideOf } from './marks';
import { draftOf, useSheet } from './state';
import { termsOf, type Term } from './terms';

const STANDING: Record<ValueTrace['standing'], string> = {
  derived: 'Calculated from recorded values',
  recorded: 'Recorded by the simulator',
  solved: 'Solved by the simulator',
  given: 'Input to the run',
};

/** The question a person asks of a value, from what the record calls it. */
function questionOf(label: string, v: SheetValue | undefined, given: boolean): string {
  if (given || typeof v?.value === 'string' || typeof v?.value === 'boolean') return typeof v?.value === 'number' ? `What sets this ${midway(label)}?` : `What sets “${label}”?`;
  const saved = /^(.*) saved by heat integration$/.exec(label);
  if (saved) return `Why is this much ${midway(saved[1])} saved?`;
  const agent = /^(.*) (?:used|produced|supplied to the site)$/.exec(label);
  if (agent) return `Why this much ${midway(agent[1])}?`;
  if (/duty$/i.test(label)) return 'Why this duty?';
  if (v?.group === 'cost' && !/cost/i.test(label)) return 'Why this cost?';
  return `Why this ${midway(label.replace(/^Calculated /, ''))}?`;
}

export function TracePanel({ sheet }: { sheet: FlowsheetSheet }) {
  const s = useSheet();
  const { trace, tracing, traceProblem, value } = s;
  if (!value) return null;
  const v = valueAt(sheet, value);
  const head = headOf(sheet, value);
  const from = s.trail[s.trail.length - 1];
  const back = from ? midway(refWords(sheet, from)) : s.compare ? 'the comparison' : s.sel ? refWords(sheet, s.sel) : 'run results';
  return (
    <div className="p-4" data-testid="trace-panel">
      <button type="button" className="inline-flex items-center gap-1.5 min-h-[24px] text-[12.5px] leading-[17px] text-left text-ink-soft hover:text-ink mb-1.5" onClick={() => (from ? s.traceBack() : void s.investigate(null))} data-testid="trace-back">
        <ArrowLeft size={13} className="shrink-0" aria-hidden /> Back to {back}
      </button>
      <PanelHead tag={head.tag} kind={midway(head.kind) === back ? 'A result of the run' : head.kind} pin={midway(refWords(sheet, value))} />
      <h2 className={TITLE}>{questionOf((v?.label ?? refWords(sheet, value)).replace(/_/g, ' '), v, trace?.standing === 'given' || v?.group === 'input')}</h2>
      {v && (
        <div className="mt-1 text-[27px] leading-[34px] tracking-[-0.01em]" data-testid="trace-value">
          <Reading v={v} strong />
          <InBoth of={v} sheet={sheet} />
        </div>
      )}
      {tracing && !trace && (
        <p className="mt-3 text-[13px] text-ink-soft flex items-center gap-2" aria-live="polite">
          <Loader2 size={14} className="animate-spin" aria-hidden /> Loading the trace
        </p>
      )}
      {traceProblem && (
        <div className="mt-3 text-[13px]" role="alert">
          <p>{traceProblem}</p>
          <button type="button" className="btn btn-sm mt-2" onClick={() => void s.investigate(value)}>
            Try again
          </button>
        </div>
      )}
      {trace && <Body trace={trace} sheet={sheet} />}
    </div>
  );
}

/** What the run alongside the one on the sheet holds for the same value, while the two are compared. */
function useOther(sheet: FlowsheetSheet) {
  const c = useSheet((s) => s.compare);
  const other = besideOf(c);
  return { other, side: c?.showing === 'base' ? 'alternative' : 'baseline', read: (ref: string | null | undefined, here: unknown) => (other && ref ? inOther(here, valueAt(sheet, ref), valueAt(other, ref)) : null) };
}

/** Under a value: the other run's, or that the two are the same. */
function InBoth({ of, sheet }: { of: { ref: string; value?: unknown; unit: string; label: string }; sheet: FlowsheetSheet }) {
  const { side, read } = useOther(sheet);
  const theirs = read(of.ref, of.value);
  if (!theirs) return null;
  return (
    <div className={cx('text-[13px] leading-[18px]', theirs.differs ? 'text-violet' : 'text-ink-soft')} data-testid="trace-other">
      {theirs.differs ? <><Reading v={{ value: theirs.value, unit: of.unit, ref: of.ref, label: of.label }} /> in the {side}</> : 'The same in both runs'}
    </div>
  );
}

/** From a number on the sheet to its row in the panel, which takes the focus and so lights both. */
export function toRow(n: number) {
  useSheet.getState().set({ side: 'inspector', sideOpen: true, mark: n });
  // The panel may be on its way in.
  requestAnimationFrame(() => requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-testid="trace-row"][data-n="${n}"]`)?.focus()));
}

/** Brings a contributor into sight and leaves the open question where it is; one outside the open view opens its area. */
function locate(sheet: FlowsheetSheet, target: string) {
  const s = useSheet.getState();
  const [area] = outside(sheet, s.scope, target);
  if (area) s.goScope({ area, grouped: s.scope.grouped });
  const now = useSheet.getState();
  now.set({ pointed: [target], ask: { n: now.ask.n + 1, frame: area ? 'focus' : 'reveal', refs: [target] } });
}

function Marker({ n, away, small }: { n: number; away?: boolean; small?: boolean }) {
  return (
    <span className={cx('rounded-full inline-grid place-items-center font-sans font-semibold leading-none shrink-0', small ? 'w-[15px] h-[15px] text-[10px]' : 'w-[21px] h-[21px] text-[12px]', away ? 'border-[1.5px] border-violet text-violet' : 'bg-violet text-surface-1')}>
      {n}
    </span>
  );
}

type Part = ValueTrace['contributors'][number];
/** "s16: Enthalpy flow" is a tag and a name. */
const named = (c: Part): { tag: string | null; name: string } => {
  const [, tag, said] = /^(\S+): (.+)$/.exec(c.label) ?? [null, null, c.label];
  return { tag, name: (said.charAt(0).toUpperCase() + said.slice(1)).replace(/_/g, ' ') };
};
/** The words that three rows or more say alike, which are said once over them. */
function alike(words: string[]): string | null {
  const times = new Map<string, number>();
  for (const w of words) times.set(w, (times.get(w) ?? 0) + 1);
  const [most, n] = [...times].sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
  return n >= 3 && most ? most : null;
}

/** `once`: what is over the list for every row that says the same. `write`: how the column it is in is written. */
function Contributor({ c, sheet, once, write }: { c: Part; sheet: FlowsheetSheet; once: { name: string | null; source: string | null }; write: ReturnType<typeof columnsOf> }) {
  const s = useSheet();
  const at = outside(sheet, s.scope, c.target);
  const { side, read } = useOther(sheet);
  const theirs = read(c.ref, c.value);
  const { tag, name } = named(c);
  // A row whose name is over the list already leads with whose it is.
  const whose = name === once.name && tag ? sheet.units.find((u) => u.id === tag) : undefined;
  const target = c.target;
  const point = (on: boolean) => () => target && s.set({ pointed: on ? [target] : [], mark: on ? c.n ?? null : null });
  return (
    <li className="relative border-b border-line last:border-0 group">
      <button
        type="button"
        className="of-row !grid-cols-[24px_minmax(0,1fr)_auto] !items-center !py-[7px] !pr-8"
        disabled={!target && !c.ref}
        onClick={() => (target ? locate(sheet, target) : void s.investigate(c.ref))}
        onMouseEnter={point(true)}
        onMouseLeave={point(false)}
        onFocus={point(true)}
        onBlur={point(false)}
        title={target ? `Show ${tag ?? name} on the flowsheet` : undefined}
        data-testid="trace-row"
        data-n={c.n}
        data-lit={c.n !== null && s.mark === c.n}
      >
        {c.n !== null ? <Marker n={c.n} away={at.length > 0} /> : <BookOpen size={16} className="text-ink-soft justify-self-center" aria-hidden />}
        <span className="min-w-0">
          {whose ? (
            <span className="block break-words">
              <span className="font-num">{tag}</span> <span className="text-ink-soft">{whose.type}</span>
            </span>
          ) : (
            <span className="block break-words">
              {name}
              {tag && <span className="font-num text-[12px] text-ink-soft"> {tag}</span>}
            </span>
          )}
          {c.source !== once.source && <span className="block text-[12px] leading-[16px] text-ink-soft">{c.source}</span>}
          {at.length > 0 && <span className="block text-[12px] leading-[16px]">In {at.map((id) => sheet.areas.find((a) => a.id === id)?.label ?? id).join(' and ')}</span>}
        </span>
        <span className="text-right">
          <Reading v={c} as={write(c)} />
          {theirs?.differs && (
            <span className="block text-[12px] leading-[16px] text-violet" data-testid="trace-row-other">
              {side} <Reading v={{ ...c, value: theirs.value }} as={write({ ...c, value: theirs.value })} />
            </span>
          )}
        </span>
      </button>
      {c.ref && (
        <button type="button" className="absolute right-[-8px] top-1/2 -translate-y-1/2 w-7 h-7 grid place-items-center rounded-md text-ink-soft hover:text-ink hover:bg-ink/[0.07]" aria-label={`Trace ${tag ? `${midway(name)} of ${tag}` : midway(name)}`} title="Trace this value" onClick={() => void s.investigate(c.ref)} data-testid="trace-follow">
          <ArrowUpRight size={14} aria-hidden />
        </button>
      )}
    </li>
  );
}

/** The contributors as they add up to the result, each with its marker, in one unit written once at the end and at the
 *  places where the figures shown add up as well. */
function Sum({ terms, result }: { terms: Term[]; result: { value: number; unit: string } }) {
  const units = useSheet((s) => s.units);
  const sum = column(terms.map((t) => t.adds), result.unit, units, undefined, { sum: result.value });
  const as = (n: number): Shown => (inColumns(result.unit) ? { text: sum.write(n), unit: sum.unit } : show(n, result.unit, units));
  const end = as(result.value);
  return (
    <div className="font-num text-[13px] leading-[22px] flex flex-wrap items-center gap-x-1.5" data-testid="trace-terms">
      {terms.map((t, i) => {
        const at = as(Math.abs(t.adds));
        return (
          <span key={t.n} className="inline-flex items-center gap-1.5 whitespace-nowrap" title={t.label}>
            {(i > 0 || t.adds < 0) && <span>{t.adds < 0 ? '−' : '+'}</span>}
            <Marker n={t.n} small />
            {at.text}
            {at.unit !== end.unit && <span className="text-ink-soft">{at.unit}</span>}
          </span>
        );
      })}
      <span className="whitespace-nowrap">
        = <span className="font-semibold">{end.text}</span> <span className="text-ink-soft">{end.unit}</span>
      </span>
    </div>
  );
}

function Relation({ trace }: { trace: ValueTrace }) {
  const eq = trace.equation!;
  const units = useSheet((s) => s.units);
  const terms = termsOf(trace);
  return (
    <div className="mt-3 rounded-lg bg-surface-0 px-3.5 py-2.5" data-testid="trace-equation">
      <div className="font-num text-[13px] leading-[19px] text-ink-soft break-words">{eq.text}</div>
      {terms ? (
        <Sum terms={terms} result={{ value: eq.result, unit: eq.resultUnit }} />
      ) : (
        <div className="font-num text-[13px] leading-[19px] break-words">
          {putIn(eq.substituted, units)} = <Reading v={{ value: eq.result, unit: eq.resultUnit, ref: trace.ref, label: trace.label }} strong />
        </div>
      )}
    </div>
  );
}

function Body({ trace, sheet }: { trace: ValueTrace; sheet: FlowsheetSheet }) {
  const s = useSheet();
  const numbered = trace.contributors.filter((c) => c.n !== null).map((c) => c.target);
  const away = numbered.some((ref) => outside(sheet, s.scope, ref).length > 0);
  const { read } = useOther(sheet);
  const both = trace.contributors.map((c) => read(c.ref, c.value));
  const moved = both.filter((x) => x?.differs).length;
  // The amounts of a sum are in one unit, and what every one of them says is said once.
  const once = { name: alike(trace.contributors.flatMap((c) => (named(c).tag ? [named(c).name] : []))), source: alike(trace.contributors.map((c) => c.source)) };
  const write = columnsOf(trace.contributors, s.units);
  const over = [once.name, once.source].filter(Boolean).join(': ');
  return (
    <>
      <p className="mt-1.5 text-[13.5px] leading-[20px]">{inUnits(trace.words, s.units)}</p>
      {trace.share && (
        <div className="mt-2.5">
          <ShareBar share={trace.share.share} part={trace} whole={trace.share.of} of={midway(trace.share.of.label)} said={inUnits(trace.share.words, s.units)} />
        </div>
      )}
      <TryChange trace={trace} sheet={sheet} />
      {trace.equation && <Relation trace={trace} />}
      {trace.contributors.length > 0 && (
        <div className="mt-3 pt-3 border-t border-line">
          <div className="flex items-center justify-between gap-2 mb-0.5">
            <div className={cx('of-label', numbered.length > 0 && '!text-violet')}>
              {numbered.length ? 'Inputs marked on the flowsheet' : 'Inputs to this value'}
              {(moved > 0 || (both.length > 0 && both.every((x) => x))) && <span className="font-normal text-ink-soft">{moved ? `, ${moved} of ${both.length} differ` : ', same in both runs'}</span>}
            </div>
            {away ? (
              <button type="button" className="inline-flex items-center gap-1 min-h-[24px] text-[12.5px] text-ink-soft hover:text-ink underline decoration-dotted underline-offset-2" onClick={() => s.goScope(wholeFor(sheet, numbered, s.scope.grouped), { frame: 'fit' })} data-testid="trace-whole">
                <Maximize size={12} aria-hidden /> Show all on the whole plant
              </button>
            ) : (
              numbered.length > 0 && <span className="text-[12.5px] text-ink-soft">Select to locate</span>
            )}
          </div>
          {over && <p className="text-[12px] leading-[16px] text-ink-soft">{over.charAt(0).toUpperCase() + over.slice(1)}.</p>}
          <ol data-testid="trace-rows">
            {trace.contributors.map((c, i) => (
              <Contributor key={`${c.ref}-${i}`} c={c} sheet={sheet} once={once} write={write} />
            ))}
          </ol>
        </div>
      )}
      <div className="mt-3 text-[12.5px] leading-[18px] space-y-1.5">
        <p className="flex gap-1.5" data-testid="trace-check">
          {trace.equation ? <Check size={14} className="text-accent shrink-0 mt-[2px]" aria-hidden /> : null}
          {trace.equation ? inUnits(trace.equation.check, s.units) : `${STANDING[trace.standing]}.`}
        </p>
        {trace.ends && (
          <p className="text-ink-soft" data-testid="trace-ends">
            {stampsIn(inUnits(trace.ends, s.units))}
          </p>
        )}
      </div>
      {trace.standing !== 'given' && <OwnInputs key={trace.ref} at={trace.ref} sheet={sheet} />}
      {trace.gap && <Gap trace={trace} words={trace.gap.words} query={trace.gap.query} />}
      <div className="mt-3">
        <Actions first={[{ label: 'How is this related to…', keys: 'P', icon: <Spline size={13} aria-hidden />, run: () => s.setTool('probe') }]} />
      </div>

      <div className="mt-3">
        {trace.settable.some((x) => x.relation === 'input' && settable(s.report, x.key)) && <OtherInputs trace={trace} sheet={sheet} />}
        {trace.alternates.length > 0 && (
          <Section title="Alternative calculation" open={false}>
            {trace.alternates.map((a) => (
              <div key={a.text} className="text-[12.5px] leading-[19px] mb-2">
                <div className="font-num">{a.text}</div>
                <div className="font-num text-ink-soft break-words">{putIn(a.substituted, s.units)}</div>
                <div>
                  Gives <Reading v={{ value: a.result, unit: a.resultUnit, label: trace.label }} />{trace.value === 0 ? (a.result === 0 ? '' : '. The recorded value is 0') : `, ${num(Math.abs(a.residual) * 100, 2)} % from the recorded value`}. {a.words}
                </div>
              </div>
            ))}
          </Section>
        )}
        {trace.usedBy.length > 0 && (
          <Section title="Used by" count={trace.usedBy.length} open={false}>
            {trace.usedBy.map((u) => (
              <button key={u.ref} type="button" className="of-row" onClick={() => void s.investigate(u.ref)}>
                <span>{u.label}</span>
                <ArrowUpRight size={13} className="text-ink-soft" aria-hidden />
              </button>
            ))}
          </Section>
        )}
        {trace.basis.length > 0 && (
          <Section title="Conditions and basis" open={false}>
            <dl className="text-[12.5px] leading-[18px] space-y-1">
              {trace.basis.map((b) => (
                <div key={b.label} className="grid grid-cols-[112px_minmax(0,1fr)] gap-2">
                  <dt className="text-ink-soft">{b.label}</dt>
                  <dd className="break-words">{b.value}</dd>
                </div>
              ))}
            </dl>
          </Section>
        )}
      </div>
    </>
  );
}

/** The unit's inputs a value does not depend on, for a change whose reach only a run can show. */
function OtherInputs({ trace, sheet, lone }: { trace: ValueTrace; sheet: FlowsheetSheet; lone?: boolean }) {
  const report = useSheet((s) => s.report);
  const near = sheet.runnable ? trace.settable.filter((x) => x.relation !== 'input' && settable(report, x.key)) : [];
  if (!near.length) return null;
  return (
    <Section title={lone ? 'Editable inputs' : 'Other editable inputs'} count={near.length} open={false}>
      <p className="text-[12px] leading-[17px] text-ink-soft">This value has no recorded link to these inputs. Run a scenario to see whether one affects it.</p>
      <Settables list={near} sheet={sheet} />
    </Section>
  );
}

/** The one action that leads on from a value: change an input it depends on. */
function TryChange({ trace, sheet }: { trace: ValueTrace; sheet: FlowsheetSheet }) {
  const s = useSheet();
  const draft = useSheet(draftOf);
  const options = trace.settable.filter((x) => settable(s.report, x.key));
  const inputs = options.filter((x) => x.relation === 'input');
  if (!sheet.runnable) return null;
  if (!s.report && s.reportProblem && trace.settable.length) return <div className="mt-3"><Inputless /></div>;
  if (!options.length) return null;
  // An input's own trace shows it already, so its one entry adds a line only once a draft changes it.
  const itself = inputs.length === 1 && valueAt(sheet, trace.ref)?.settable === inputs[0].key && !draft?.changes.some((c) => c.key === inputs[0].key);
  const editing = s.editing && options.some((o) => o.key === s.editing) ? s.editing : null;
  return (
    <div className="mt-3" data-testid="try-change">
      {editing ? (
        <ChangeEditor key={editing} paramKey={editing} onDone={() => s.set({ editing: null })} />
      ) : (
        <>
          {inputs.length > 0 && (
            <>
              <button type="button" className="btn btn-violet w-full !h-11 justify-center relative !text-[14px] !font-semibold !rounded-lg" onClick={() => s.set({ editing: inputs[0].key })} data-testid="try-change-go">
                <SlidersHorizontal size={16} className="absolute left-4" aria-hidden /> Edit input
              </button>
              {!itself && <Settables list={inputs} sheet={sheet} />}
            </>
          )}
          {!inputs.length && <OtherInputs trace={trace} sheet={sheet} lone />}
        </>
      )}
      {draft && draft.changes.length > 0 && !editing && (
        <button type="button" className="btn btn-sm mt-1" onClick={() => s.set({ reviewing: true })} data-testid="review-draft-here">
          Review draft ({draft.changes.length})
        </button>
      )}
    </div>
  );
}

/** How many inputs stand open under a value that depends on a long list of them, such as a price. */
const FEW = 3;

function Settables({ list, sheet }: { list: ValueTrace['settable']; sheet: FlowsheetSheet }) {
  const s = useSheet();
  const draft = useSheet(draftOf);
  const [all, setAll] = useState(false);
  const folds = list.length > FEW + 1;
  return (
    <ul className="mt-1">
      {(folds && !all ? list.filter((o, i) => i < FEW || draft?.changes.some((c) => c.key === o.key)) : list).map((o) => {
        const now = draft?.changes.find((c) => c.key === o.key);
        const at = showValue(o, s.units);
        return (
          <li key={o.key}>
            <button type="button" className="of-row" onClick={() => s.set({ editing: o.key })} data-testid="settable">
              <span className="text-ink-soft break-words">{inputName(o.key, o.label, sheet)}</span>
              <span className="text-right">
                <span className="font-num">{at.text}</span> <span className="text-ink-soft">{at.unit || prettyUnit(o.unit)}</span>
                {now && (
                  <span className="block text-violet">
                    → <Reading v={now} />
                  </span>
                )}
              </span>
            </button>
          </li>
        );
      })}
      {folds && (
        <li>
          <button type="button" className="min-h-[28px] inline-flex items-center gap-1.5 text-[12.5px] text-ink-soft hover:text-ink" aria-expanded={all} onClick={() => setAll(!all)} data-testid="settable-more">
            {all ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />} {all ? 'Show fewer inputs' : `Show all ${plural(list.length, 'input')}`}
          </button>
        </li>
      )}
    </ul>
  );
}

/** What was last looked for alongside each gap and what came back, so a person who opens a paper finds the others here again. */
const looked = new Map<string, { q: string; found: SearchResponse | null }>();

/** What the record leaves out, with a look for it in the project's papers. A passage kept here is alongside the gap; the record keeps saying what it said. */
function Gap({ trace, words, query }: { trace: ValueTrace; words: string; query: string }) {
  const pins = useStore((s) => s.pins);
  const recordId = useSheet((s) => s.sheet?.recordId);
  const key = `${recordId}/${trace.ref}`;
  const last = looked.get(key);
  const [found, setFound] = useState<SearchResponse | null>(last?.found ?? null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [q, setQ] = useState(last?.q ?? query);
  const beside = pins.filter((p) => p.flowsheetId === recordId && p.excerpt && p.refs.includes(trace.ref));
  const look = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const hits = await searchLiterature(q, { topK: 5 });
      looked.set(key, { q, found: hits });
      setFound(hits);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-3 rounded-lg border border-dashed border-ink/35 p-3" data-testid="trace-gap">
      <div className="of-label">Missing from this record</div>
      <p className="text-[13px] leading-[19px] mt-0.5">{words}</p>
      {beside.length > 0 && (
        <div className="mt-2.5 space-y-2" data-testid="gap-kept">
          <div className="text-[12px] text-ink-soft">Passages attached later. The recorded run and value are unchanged.</div>
          {beside.map((p) => (
            <blockquote key={p.id} className="text-[12.5px] leading-[18px] border-l-2 border-violet pl-2.5">
              {p.excerpt}
              <footer className="text-ink-soft mt-0.5">
                {p.documentId ? (
                  <a className="underline decoration-dotted underline-offset-2" href={href(passageAt(p.documentId, p.passageId))}>
                    {p.note || p.documentId}
                  </a>
                ) : (
                  p.note
                )}
                . Attached by {p.by},  {p.at.slice(0, 10)}
              </footer>
            </blockquote>
          ))}
        </div>
      )}
      <form
        className="mt-2.5 flex gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          void look();
        }}
      >
        <input className="input flex-1 min-w-0" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the project’s papers" />
        <button className="btn btn-sm" disabled={busy || !q.trim()}>
          {busy ? <Loader2 size={13} className="animate-spin" aria-hidden /> : <Search size={13} aria-hidden />} Search papers
        </button>
      </form>
      {problem && <p className="text-[12.5px] text-signal-error mt-2">{problem}</p>}
      {found && found.hits.length === 0 && (
        <p className="text-[12.5px] mt-2">
          No passages in the project’s papers match these words. <a className="underline" href={href('/intake')}>Add papers in Intake</a>, then search again.
        </p>
      )}
      {found && found.hits.length > 0 && (
        <ul className="mt-2 space-y-2.5">
          {found.hits.map((r) => (
            <li key={r.passageId ?? r.text.slice(0, 40)} className="text-[12.5px] leading-[18px]">
              <p className="line-clamp-4">{r.text}</p>
              <div className="flex items-center gap-2 mt-1 text-ink-soft">
                <a className="truncate underline decoration-dotted" href={href(passageAt(r.documentId, r.passageId))}>
                  {r.title || r.documentId}
                </a>
                <button
                  type="button"
                  className="btn btn-sm ml-auto"
                  onClick={() => void keepNow('pin', { refs: [trace.ref], trace: trace.ref, question: words, excerpt: r.text.slice(0, 1200), note: r.title || r.documentId, documentId: r.documentId, passageId: r.passageId, title: `A source for ${inSentence(trace.label)}` })}
                >
                  Attach passage
                </button>
              </div>
            </li>
          ))}
          <li className="text-[12px] text-ink-soft">These are text matches. Check that a passage applies to this plant before you attach it.</li>
        </ul>
      )}
    </div>
  );
}
