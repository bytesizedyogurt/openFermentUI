// "Did this affect my run?", answered as far as the record goes. Three rungs, each with its own mark and its own words:
// the two are physically connected; the executed model read the one for the other; two comparable runs show the effect.
// A mark says how a rung stands by its shape as well as its tone: a full disc for yes, a struck one for no, a broken one
// for not known. Every word and number is the service's, read from the record, so it answers with Postdoc away.
import { useEffect, useId, useState, type ReactNode } from 'react';
import { ArrowRight, ChevronDown, ChevronRight, Loader2 } from 'lucide-react';
import { cx } from '@/components/ui';
import { getInfluence, type Influence as Answer, type InfluenceRun, type InfluenceStanding, type InfluenceStep, type InfluenceTested } from '@/lib/influence';
import { parseRef, targetOf, unitRef, type FlowsheetSheet, type SheetValue } from '@/lib/sheet';
import { Section, valueAt } from './bits';
import { differenceOf } from './compare';
import { inUnits, paired, sentences, showChange, showValue, unsaid, words, type Units } from './format';
import { named, owned, resultOn } from './held';
import { titleOfId } from './runNames';
import { exists, useSheet } from './state';

/** Answers by record and pair. A record never changes, and a later run can add a comparison, so an answer is read again after a while. */
const read = new Map<string, { at: number; answer: Answer }>();
const FRESH_FOR = 60_000;

/** The answer for one pair. A changed pair aborts the call before it, and an answer that comes late for another pair is left. */
export function useInfluence(recordId: string, of: string, on: string) {
  const project = useSheet((s) => s.project);
  const runs = useSheet((s) => s.runs?.length ?? 0);
  const key = JSON.stringify([project, runs, recordId, of, on]);
  const [got, setGot] = useState<{ key: string; answer: Answer | null; problem: string | null }>({ key: '', answer: null, problem: null });
  const [again, setAgain] = useState(0);
  useEffect(() => {
    const kept = read.get(key);
    if (kept && Date.now() - kept.at < FRESH_FOR) {
      setGot({ key, answer: kept.answer, problem: null });
      return;
    }
    const ac = new AbortController();
    getInfluence(recordId, of, on, ac.signal)
      .then((answer) => {
        read.set(key, { at: Date.now(), answer });
        if (!ac.signal.aborted) setGot({ key, answer, problem: null });
      })
      .catch((e: unknown) => {
        if (!ac.signal.aborted) setGot({ key, answer: null, problem: e instanceof Error ? e.message : String(e) });
      });
    return () => ac.abort();
    // `key` names the pair, the record and the project.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, again]);
  const now = got.key === key ? got : null;
  return { answer: now?.answer ?? null, problem: now?.problem ?? null, retry: () => { setGot({ key: '', answer: null, problem: null }); setAgain((n) => n + 1); } };
}

const RUNG: Record<InfluenceStep['kind'], { title: string; mark: ReactNode }> = {
  connected: {
    title: 'A physical connection',
    mark: (
      <>
        <circle cx={7.6} cy={13} r={2.6} />
        <circle cx={18.4} cy={13} r={2.6} />
        <path d="M10.2 13h5.6" />
      </>
    ),
  },
  used: {
    title: 'An input the model used',
    mark: (
      <>
        <path d="M14 7.6h4.4v10.8H14" />
        <path d="M6.6 13h8M12 10.2l2.8 2.8-2.8 2.8" />
      </>
    ),
  },
  demonstrated: {
    title: 'An effect shown by comparable runs',
    mark: (
      <>
        <path d="M9 18.2v-5M13.4 18.2V7.8M7 18.2h9" />
        <path d="M18.6 12V7.4M16.9 9l1.7-1.7L20.3 9" />
      </>
    ),
  },
};
/** What was read on a rung that shows no tie, for the line that says how far the record was followed. */
const FOLLOWED: Record<InfluenceStep['kind'], string> = {
  connected: 'every connection the file draws was followed',
  used: 'every input the run read was looked through',
  demonstrated: 'the comparable runs were set side by side',
};
/** The rungs in a word each, for the line that stands for all three while they are folded. */
const SHORT: Record<InfluenceStep['kind'], string> = { connected: 'connected', used: 'used', demonstrated: 'shown by runs' };
const SAYS: Record<InfluenceStep['standing'], string> = { yes: 'Yes', no: 'No', unknown: 'Not known' };

/** A rung's mark in the shape its standing gives it. */
function Mark({ kind, standing }: { kind: InfluenceStep['kind']; standing: InfluenceStep['standing'] }) {
  return (
    <svg width={26} height={26} viewBox="0 0 26 26" className={cx('block shrink-0', standing === 'yes' ? 'text-violet' : 'text-ink-soft')} aria-hidden>
      <circle cx={13} cy={13} r={12} fill={standing === 'yes' ? 'currentColor' : 'rgb(var(--surface-1))'} stroke="currentColor" strokeWidth={1.4} strokeDasharray={standing === 'unknown' ? '3 3' : undefined} />
      <g fill="none" stroke={standing === 'yes' ? 'rgb(var(--surface-1))' : 'currentColor'} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
        {standing === 'unknown' ? <path d="M10.2 10.4a2.9 2.9 0 1 1 4.2 2.6c-.9.5-1.4 1-1.4 2M13 18.1v.1" /> : RUNG[kind].mark}
        {standing === 'no' && <path d="M4.8 21.2L21.2 4.8" stroke="currentColor" />}
      </g>
    </svg>
  );
}

const VERDICT: Record<InfluenceStanding, { tag: string; look: string }> = {
  demonstrated: { tag: 'Demonstrated', look: 'bg-violet text-surface-1 border-violet' },
  used: { tag: 'Used', look: 'bg-violet-wash text-violet border-violet' },
  connected: { tag: 'Connected', look: 'bg-surface-1 text-ink border-ink/60' },
  excluded: { tag: 'Excluded', look: 'bg-ink/[0.08] text-ink border-transparent' },
  unknown: { tag: 'Not established', look: 'bg-surface-1 text-ink-soft border-ink/60 border-dashed' },
};

/** Whether `of` mattered to `on` in one record. Load it anywhere; it asks for itself. */
export function Influence({ of, on, recordId, dense }: { of: string; on: string; recordId: string; dense?: boolean }) {
  const { answer, problem, retry } = useInfluence(recordId, of, on);
  if (problem)
    return (
      <div className="text-[13px] leading-[19px]" role="alert" data-testid="influence">
        <p>{problem}</p>
        <button type="button" className="btn btn-sm mt-2" onClick={retry}>
          Try again
        </button>
      </div>
    );
  if (!answer)
    return (
      <p className="text-[13px] leading-[19px] text-ink-soft flex items-center gap-2 py-1" aria-live="polite" data-testid="influence" data-loading="true">
        <Loader2 size={14} className="animate-spin shrink-0" aria-hidden /> Reading the record and its comparable runs
      </p>
    );
  return <Shown a={answer} recordId={recordId} dense={!!dense} />;
}

/** The answer in a line, for a section that is closed over it: it names the input tried and the result read. */
export function InfluenceTold({ of, on, recordId }: { of: string; on: string; recordId: string }) {
  const { answer } = useInfluence(recordId, of, on);
  if (!answer) return null;
  const t = answer.tested;
  return (
    <p className="pl-5 pt-0.5 text-[13px] leading-[19px]" data-testid="influence-told">
      {answer.verdict.title}
      {t && <span className="block text-[12.5px] leading-[18px] text-ink-soft">Tried: {t.input.label}, in runs {t.runs.map((r) => r.runId.slice(0, 6)).join(' and ')}.</span>}
    </p>
  );
}

/** Whether an input of the unit itself moved a value of it, by the runs that tried one. */
export function OwnInputs({ at, sheet, open }: { at: string; sheet: FlowsheetSheet; open?: boolean }) {
  const of = targetOf(at);
  const on = resultOn(sheet, at);
  if (!of?.startsWith('unit:') || !on || on === of || valueAt(sheet, on)?.group === 'input') return null;
  return (
    <div className="mt-3" data-testid="own-inputs">
      <Section title={`Did an input of ${named(sheet, of)} move ${on === at ? 'this' : owned(sheet, on)}?`} open={!!open}>
        <Influence of={of} on={on} recordId={sheet.recordId} dense />
      </Section>
    </div>
  );
}

/** How far a run's value stands from the one it is set against, in the words of a comparison. */
function movedBy(r: InfluenceRun, from: InfluenceRun | undefined, by: number, on: Answer['on'], units: Units): string {
  const as = (q: InfluenceRun['gave']) => ({ ref: on.ref, label: on.label, note: '', ...q }) as SheetValue;
  const d = from ? differenceOf({ a: as(from.gave), b: as(r.gave) }, units) : null;
  return d?.kind === 'moved' ? d.by : words(showChange(by, r.gave.unit, units));
}

const HERE: Record<InfluenceTested['here'], string> = {
  pair: 'is one of the two',
  another: 'is in another pair that tried the same input',
  outside: 'is outside this comparison',
};

/** What was tried, on what, and by which two runs. It stands beside the verdict, so a finding about one input of a unit
 *  reads as that input while its steps are folded, whatever drawing it stands under. */
function Tested({ a, recordId }: { a: Answer; recordId: string }) {
  const units = useSheet((s) => s.units);
  const sheet = useSheet((s) => (s.sheet?.recordId === recordId ? s.sheet : null));
  const t = a.tested;
  if (!t) return null;
  const [from, to] = t.runs;
  const on = sheet ? owned(sheet, a.on.ref) : a.on.label;
  const say = (of: (r: InfluenceRun) => InfluenceRun['gave'], ref: string) => paired(showValue({ ...of(from), ref }, units), showValue({ ...of(to), ref }, units)).map(words);
  const even = t.moved === 'yes' && say((r) => r.gave, a.on.ref);
  const change = t.moved === 'no' ? 'It held still.' : t.moved === 'unknown' ? ['The effect is open.', t.leftOpen && inUnits(t.leftOpen, units)].filter(Boolean).join(' ') : typeof to.change?.value === 'number' ? `${even && even[0] === even[1] ? 'The same at this rounding. ' : ''}Difference: ${movedBy(to, from, to.change.value, a.on, units)}.` : null;
  const told = new Set(t.runs.map((r) => r.runId));
  const more = [...new Set((a.steps.find((s) => s.kind === 'demonstrated')?.runs ?? []).map((r) => r.runId))].filter((id) => !told.has(id));
  const rows = [
    { what: 'Input tried', name: t.input.label, is: say((r) => r.setTo, t.input.ref) },
    { what: 'Result read', name: on, is: say((r) => r.gave, a.on.ref) },
  ];
  // A finding that leaves the open run out says so before it gives the figures of the others.
  const out = t.here === 'outside';
  const place = (
    <p className={cx('border-line px-2 py-1.5', out ? 'border-b bg-ink/[0.06]' : 'border-t text-ink-soft')} data-testid="influence-here">
      <span className={cx(out && 'font-semibold')}>
        The run on this sheet{sheet?.runId ? <>, <span className="font-num">{sheet.runId.slice(0, 6)}</span>,</> : null} {HERE[t.here]}.
      </span>
      {t.why && <> {inUnits(t.why, units)}</>}
    </p>
  );
  return (
    <div className="mt-2 rounded-md border border-line text-[12.5px] leading-[18px]" data-testid="influence-tested" data-input={t.input.ref} data-here={t.here}>
      {out && place}
      <table className="w-full table-fixed text-left">
        <caption className="sr-only">The two runs behind this answer</caption>
        <thead>
          <tr className="align-top border-b border-line">
            {t.runs.map((r) => (
              <th key={r.runId} scope="col" className="px-2 py-1.5 font-normal" title={titleOfId(r.runId) ?? r.title}>
                <span className="block font-semibold">
                  Run <span className="font-num">{r.runId.slice(0, 6)}</span>
                </span>
                <span className="block break-words text-ink-soft">{r.recordId === recordId ? 'the run on this sheet' : (titleOfId(r.runId) ?? r.title)}</span>
              </th>
            ))}
          </tr>
        </thead>
        {rows.map((row) => (
          <tbody key={row.what}>
            <tr>
              <th scope="rowgroup" colSpan={2} className="px-2 pt-1.5 font-normal break-words">
                <span className="text-ink-soft">{row.what}:</span> {row.name}
              </th>
            </tr>
            <tr>
              {t.runs.map((r, i) => (
                <td key={r.runId} className="px-2 pb-1 font-num font-semibold break-words">
                  {row.is[i]}
                </td>
              ))}
            </tr>
          </tbody>
        ))}
      </table>
      <p className="px-2 pb-1.5">
        {change}
        {more.length > 0 && (
          <span className="text-ink-soft">
            {' '}
            Also compared: <span className="font-num">{more.map((id) => id.slice(0, 6)).join(', ')}</span>.
          </span>
        )}
      </p>
      {!out && place}
    </div>
  );
}

/** The pairs whose steps stand open, so an answer read again keeps the way a person left it. */
const opened = new Set<string>();

function Shown({ a, recordId, dense }: { a: Answer; recordId: string; dense: boolean }) {
  const pair = `${recordId} ${a.of.ref} ${a.on.ref}`;
  const [open, setOpen] = useState(() => opened.has(pair));
  const steps = useId();
  const turn = () => {
    if (open) opened.delete(pair);
    else opened.add(pair);
    setOpen(!open);
  };
  const v = VERDICT[a.verdict.standing];
  const units = useSheet((s) => s.units);
  // The verdict says again what its rungs say; each sentence is read once, on its own rung.
  const said = unsaid(a.verdict.words, ...a.steps.map((s) => s.words));
  // Where no two runs can be set side by side, the folded answer says why there is no comparison to show.
  const untried = !open && !a.tested && a.verdict.standing !== 'excluded' ? sentences(a.steps.find((s) => s.kind === 'demonstrated')?.words ?? '')[0] : '';
  // The last step stands on one of the rungs above, which has said it already.
  const last = a.steps.find((s) => !unsaid(sentences(a.lastVerified)[0], s.words));
  return (
    <div data-testid="influence" data-standing={a.verdict.standing} aria-live="polite">
      <span className={cx('inline-block rounded border px-1.5 text-[11.5px] leading-[18px] font-semibold', v.look)}>{v.tag}</span>
      <h3 className={cx('font-semibold text-balance mt-1.5', dense ? 'text-[14.5px] leading-[20px]' : 'text-[16px] leading-[22px]')}>{a.verdict.title}</h3>
      {said && <p className="mt-1 text-[13px] leading-[19px]">{inUnits(said, units)}</p>}
      <Tested a={a} recordId={recordId} />
      {untried && <p className="mt-1.5 text-[12.5px] leading-[18px]" data-testid="influence-untried">{inUnits(untried, units)}</p>}
      <button type="button" className="mt-2 w-full min-h-[32px] flex items-center gap-1.5 text-left text-[12.5px] leading-[18px] text-ink-soft hover:text-ink" aria-expanded={open} aria-controls={steps} onClick={turn} data-testid="influence-steps">
        {open ? <ChevronDown size={14} className="shrink-0" aria-hidden /> : <ChevronRight size={14} className="shrink-0" aria-hidden />}
        <span>
          <span className="font-semibold text-ink">How far the record goes</span>
          {!open && <>: {a.steps.map((s) => `${SHORT[s.kind]} ${SAYS[s.standing].toLowerCase()}`).join(', ')}</>}
        </span>
      </button>
      {open && (
        <div id={steps}>
          <ol className="mt-2" aria-label="How far the record goes">
            {a.steps.map((s, i) => (
              <Rung key={s.kind} s={s} next={a.steps[i + 1]} recordId={recordId} on={a.on} />
            ))}
          </ol>
          <dl className="mt-1 border-t border-line pt-2.5 text-[12.5px] leading-[18px] space-y-1.5">
            <div>
              <dt className="inline font-semibold">Last verified step: </dt>
              <dd className="inline">{last ? (last.standing === 'yes' ? RUNG[last.kind].title.replace(/^A/, 'a') : FOLLOWED[last.kind]) : inUnits(a.lastVerified, units)}</dd>
            </div>
            {a.missing && (
              <div>
                <dt className="inline font-semibold">What is missing: </dt>
                <dd className="inline">{inUnits(a.missing.charAt(0).toLowerCase() + a.missing.slice(1), units)}</dd>
              </div>
            )}
          </dl>
        </div>
      )}
      <Settle a={a} recordId={recordId} />
    </div>
  );
}

function Rung({ s, next, recordId, on }: { s: InfluenceStep; next?: InfluenceStep; recordId: string; on: Answer['on'] }) {
  const set = useSheet((x) => x.set);
  const here = useSheet((x) => x.sheet?.recordId === recordId);
  const units = useSheet((x) => x.units);
  const light = here ? s.refs.map((r) => targetOf(r)).filter((r): r is string => !!r) : [];
  return (
    <li
      className="grid grid-cols-[26px_minmax(0,1fr)] gap-x-2.5"
      data-testid={`influence-${s.kind}`}
      data-standing={s.standing}
      onMouseEnter={() => light.length && set({ pointed: light })}
      onMouseLeave={() => light.length && set({ pointed: [] })}
    >
      <span className="flex flex-col items-center">
        <Mark kind={s.kind} standing={s.standing} />
        {next && <span className={cx('flex-1 w-0 min-h-[10px] my-1 border-l-[1.5px]', next.standing === 'yes' ? 'border-violet' : 'border-dashed border-ink/40')} aria-hidden />}
      </span>
      <div className="pb-3">
        <div className="flex items-baseline justify-between gap-2 text-[13px] leading-[20px] pt-[3px]">
          <span className="font-semibold">{RUNG[s.kind].title}</span>
          <span className={cx('shrink-0', s.standing === 'yes' ? 'text-violet font-semibold' : 'text-ink-soft')}>{SAYS[s.standing]}</span>
        </div>
        <p className="text-[12.5px] leading-[18px]">{inUnits(s.words, units)}</p>
        {s.runs.length > 0 && <Runs list={s.runs} held={s.standing === 'no'} recordId={recordId} on={on} />}
      </div>
    </li>
  );
}

/** How many runs stand open under a rung; the rest wait behind a button. */
const FEW = 3;

/** The runs behind a demonstration: what each set the input to, what it gave, and by how much that differs from the run it is set against. Each opens its comparison. */
function Runs({ list, held, recordId, on }: { list: InfluenceRun[]; held: boolean; recordId: string; on: Answer['on'] }) {
  const units = useSheet((s) => s.units);
  const startCompare = useSheet((s) => s.startCompare);
  const [all, setAll] = useState(false);
  const say = (q: InfluenceRun['setTo'], ref?: string) => words(showValue({ ...q, ref }, units));
  return (
    <div className="mt-1.5 rounded-md border border-line divide-y divide-line">
      <ul className="divide-y divide-line">
        {(all ? list : list.slice(0, FEW)).map((r) => {
          const from = list.find((x) => x.runId === r.against);
          const base = from?.recordId ?? null;
          const row = (
            <>
              <span className="min-w-0">
                <span className="block truncate" title={titleOfId(r.runId) ?? r.title}>
                  <span className="font-num">{r.runId.slice(0, 6)}</span> <span className="text-ink-soft">{r.recordId === recordId ? 'the run on this sheet' : (titleOfId(r.runId) ?? r.title)}</span>
                </span>
                <span className="block text-ink-soft">
                  set to <span className="font-num text-ink">{say(r.setTo)}</span>, gave <span className="font-num text-ink">{say(r.gave, on.ref)}</span>
                </span>
              </span>
              {r.against && r.change && typeof r.change.value === 'number' && (
                <span className="text-right whitespace-nowrap">
                  <span className={cx('block font-num font-semibold', held ? 'text-ink-soft' : 'text-violet')}>{held ? 'held still' : movedBy(r, from, r.change.value, on, units)}</span>
                  <span className="block text-ink-soft">
                    from <span className="font-num">{r.against.slice(0, 6)}</span>
                  </span>
                </span>
              )}
            </>
          );
          const look = 'w-full grid grid-cols-[minmax(0,1fr)_auto] gap-2 px-2 py-1.5 text-left text-[12px] leading-[17px]';
          return (
            <li key={r.runId}>
              {base && r.recordId ? (
                <button type="button" className={cx(look, 'hover:bg-ink/[0.05]')} onClick={() => void startCompare(base, r.recordId!)} title={`Compare it with run ${r.against!.slice(0, 6)} on the sheet`} data-testid="influence-run">
                  {row}
                </button>
              ) : (
                <div className={look}>{row}</div>
              )}
            </li>
          );
        })}
      </ul>
      {list.length > FEW && (
        <button type="button" className="w-full min-h-[26px] px-2 text-left text-[12px] text-ink-soft hover:text-ink hover:bg-ink/[0.05]" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show ${list.length - FEW} more runs`}
        </button>
      )}
    </div>
  );
}

/** Opens an input's editor where the person can see what it drives. */
async function tryChange(key: string, ref: string | null) {
  const s = useSheet.getState();
  s.set({ side: 'inspector', sideOpen: true, reviewing: false });
  if (ref) await s.investigate(ref);
  s.set({ editing: key });
}

/** Opens the panel's own list of the inputs of the thing it stands on, and gives it the keyboard. */
function openInputs(ref: string) {
  const s = useSheet.getState();
  s.set({ side: 'inspector', sideOpen: true, reviewing: false });
  s.goTo(ref);
  requestAnimationFrame(() => {
    const title = document.querySelector<HTMLButtonElement>('#try-a-change > button');
    if (title?.getAttribute('aria-expanded') === 'false') title.click();
    title?.focus({ preventScroll: true });
    requestAnimationFrame(() => title?.parentElement?.scrollIntoView({ block: 'start' }));
  });
}

/** The one thing to do next that would settle what the record leaves open. */
function nextStep(a: Answer, sheet: FlowsheetSheet): { label: string; run: () => void } | null {
  const s = useSheet.getState();
  const [, used, shown] = a.steps;
  if (a.verdict.standing === 'excluded') {
    const held = used?.refs.find((r) => valueAt(sheet, r));
    return held ? { label: `Show ${owned(sheet, held)} in the run`, run: () => void s.investigate(held) } : null;
  }
  if (shown?.standing === 'yes' || !a.missing || !sheet.runnable) return null;
  const v = valueAt(sheet, a.of.ref);
  const key = v?.settable ?? (a.of.ref.startsWith('run-input:') ? a.of.ref.slice('run-input:'.length) : null);
  if (key) return { label: `Try a change to ${v ? owned(sheet, a.of.ref) : a.of.label}`, run: () => void tryChange(key, v ? a.of.ref : null) };
  const p = parseRef(a.of.ref);
  if (v) return { label: `See what sets ${owned(sheet, a.of.ref)}`, run: () => void s.investigate(a.of.ref) };
  const free = p?.kind === 'unit' && sheet.units.find((u) => u.id === p.id)?.values.some((x) => x.settable);
  return free && exists(sheet, unitRef(p.id)) ? { label: `Try a change to one of ${p.id}’s inputs`, run: () => openInputs(unitRef(p.id)) } : null;
}

function Settle({ a, recordId }: { a: Answer; recordId: string }) {
  const sheet = useSheet((s) => s.sheet);
  const does = sheet?.recordId === recordId ? nextStep(a, sheet) : null;
  if (!does) return null;
  return (
    <button type="button" className="btn btn-sm mt-3 !h-auto min-h-[30px] !whitespace-normal text-left" onClick={does.run} data-testid="influence-settle">
      {does.label} <ArrowRight size={13} className="shrink-0" aria-hidden />
    </button>
  );
}

