// Two runs beside each other: which they are, what was set apart, what limits a conclusion, how the results moved and
// where on the sheet. The way back to the run the comparison started from stands at its head. Keeping the comparison
// has the service work the differences out again and hold them.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowLeftRight, ArrowRight, Check, ChevronLeft, ChevronRight, Info, Loader2, Pin as PinIcon, TriangleAlert } from 'lucide-react';
import { useStore } from '@/store';
import { href } from '@/router';
import { compareRuns } from '@/lib/studies';
import { cx } from '@/components/ui';
import { plantName, targetOf, type FlowsheetSheet, type SheetValue } from '@/lib/sheet';
import { Reading, Section, Tag, refWords } from './bits';
import { LENSES, runName as nameIn } from './Chrome';
import { differenceOf, limitsOf, movedOn, noEvidence, pairsAt, pairsOf, unmatchedIn, type Difference, type Pair, type Unmatched } from './compare';
import { NameHere } from './DraftReview';
import { paired, plural, recorded, showValue } from './format';
import { givenBy, impossible, inputName, inputShown, outsideBounds, writtenIn, type Spec } from './inputs';
import { useKeptFocus } from './keepFocus';
import { keepNow } from './keepPin';
import { LoopChanges } from './LoopChanges';
import { loopChange } from './loopCompare';
import { samePlant } from './marks';
import { changedInputs, runName, useSheet } from './state';

/** A run's name; beside a run of another plant it says its plant too. */
const nameOf = (sheet: FlowsheetSheet, alone = true) => (alone ? nameIn(sheet) : `${plantName(sheet.title)}: ${lower(nameIn(sheet))}`);
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** The two values with the baseline's first; a unit they share is written once. */
function Values({ p, d }: { p: Pair; d: Difference }) {
  const units = useSheet((s) => s.units);
  const none = <span className="italic">not stated</span>;
  if (!p.a || !p.b) return <>{p.a ? <Reading v={p.a} /> : none}<Arrow />{p.b ? <Reading v={p.b} /> : none}</>;
  const [a, b] = paired(showValue(p.a, units), showValue(p.b, units));
  if (d.kind === 'moved' && a.text === b.text && a.unit === b.unit)
    return (
      <>
        <Reading v={p.b} /> in both, rounded
      </>
    );
  return (
    <>
      {a.unit === b.unit ? <span className="font-num text-ink whitespace-nowrap" title={recorded(p.a)}>{a.text}</span> : <Reading v={p.a} as={a} />}
      <Arrow />
      <Reading v={p.b} as={b} />
    </>
  );
}
const Arrow = () => <ArrowRight size={11} className="inline mx-1.5 -mt-0.5 text-ink-soft" aria-label="to" />;

/** One reading in both runs: its name with the share it moved by, then the two values with the amount, or why that has no answer. */
function PairRow({ p, on, onPick, mono, title }: { p: Pair; on?: boolean; onPick: () => void; mono?: boolean; title: string }) {
  const units = useSheet((s) => s.units);
  const d = differenceOf(p, units);
  const by = 'font-num text-violet whitespace-nowrap text-right';
  const inside = (
    <>
      <span className="flex items-baseline justify-between gap-3">
        <span className="break-words min-w-0">
          <span className={cx(mono && 'font-num')}>{p.label}</span>
          {p.of && <span className="text-ink-soft"> {p.of}</span>}
        </span>
        {d.kind === 'moved' && (
          <span className={by} title={`Alternative minus baseline: ${d.exact}`}>
            <span aria-hidden>{d.up ? '▲ ' : '▼ '}</span>
            {d.share ?? d.by}
          </span>
        )}
      </span>
      <span className="flex flex-wrap items-baseline justify-between gap-x-3 text-ink-soft">
        <span className="min-w-0">
          <Values p={p} d={d} />
        </span>
        {d.kind === 'moved' && d.share && <span className={cx(by, 'ml-auto')}>{d.by}</span>}
      </span>
      {d.kind === 'moved' && d.zero && <span className="block text-[12px] leading-[16px] text-ink-soft">The baseline is 0, so there is no percent.</span>}
      {d.kind === 'one' && <span className="block text-[12px] leading-[16px] text-ink-soft">Only the {d.in} states it, so no difference is worked out.</span>}
      {d.kind === 'units' && <span className="block text-[12px] leading-[16px] text-signal-warn">Stated in {d.words}.</span>}
    </>
  );
  return (
    <button type="button" className={cx('block text-left -mx-2 px-2 w-[calc(100%+16px)] rounded-md py-1.5 text-[13px] leading-[19px] hover:bg-ink/[0.04]', on && 'bg-violet-wash')} aria-current={on || undefined} title={title} onClick={onPick} data-testid="pair-row" data-ref={p.ref}>
      {inside}
    </button>
  );
}

/** The reading whose working a person opened from here, and what was selected then; coming back finds its row again. */
let opened: { ref: string; sel: string | null } | null = null;

/** The readings that moved or that one run leaves out, and a line for the ones that stand the same. */
function Pairs({ pairs, none, most = 40 }: { pairs: Pair[]; none?: string; most?: number }) {
  const units = useSheet((s) => s.units);
  const showSide = useSheet((s) => s.showSide);
  const investigate = useSheet((s) => s.investigate);
  const [all, setAll] = useState(false);
  // A value opens on the run the sheet shows, or on the one run that states it.
  const trace = (p: Pair) => {
    opened = { ref: p.ref, sel: useSheet.getState().sel };
    if (!p.a || !p.b) showSide(p.a ? 'base' : 'other');
    void investigate(p.ref);
  };
  const told = pairs.filter((p) => differenceOf(p, units).kind !== 'same');
  const same = pairs.length - told.length;
  if (!pairs.length) return none ? <p className="text-[13px] text-ink-soft">{none}</p> : null;
  return (
    <>
      {told.slice(0, all ? undefined : most).map((p) => (
        <PairRow key={p.ref} p={p} title={`Where ${lower(p.label)} comes from`} onPick={() => trace(p)} />
      ))}
      {!all && told.length > most && (
        <button type="button" className="text-[13px] py-1 underline decoration-dotted underline-offset-2 text-ink-soft hover:text-ink" onClick={() => setAll(true)}>
          Show {plural(told.length - most, 'more reading')} that moved
        </button>
      )}
      {same > 0 && (
        <p className="text-[13px] leading-[19px] text-ink-soft py-1">
          {told.length === 0 ? (same === 1 ? 'Its one reading is the same in both.' : `All ${same} readings are the same in both.`) : same <= 4 ? `The same in both: ${pairs.filter((p) => !told.includes(p)).map((p) => lower(p.label)).join(', ')}.` : `${same} others are the same in both.`}
        </p>
      )}
    </>
  );
}

/** One run's own value of an input, with who gave it and any limit or bound it lies past. */
function Given({ value, of, origin }: { value: SheetValue['value']; of: Spec & { written: string }; origin: string }) {
  const units = useSheet((x) => x.units);
  const s = inputShown(value, of, units);
  const never = impossible(of, value, units);
  const outside = never ? `It ${never}.` : outsideBounds(of, value, units);
  return (
    <span className="flex-1 min-w-0" data-impossible={!!never || undefined}>
      <span title={recorded({ value, unit: of.written })}>
        <span className="font-num">{s.text}</span>
        {s.unit && <span className="text-ink-soft ml-1">{s.unit}</span>}
      </span>
      <span className="block text-[12px] leading-[16px] text-ink-soft">{givenBy(origin)}</span>
      {outside && <span className={cx('block text-[12px] leading-[16px] mt-0.5', never ? 'text-signal-error' : 'text-signal-warn')}>{outside}</span>}
    </span>
  );
}

/** An input's name, its unit or stream a tag that goes there. */
function Named({ name, at }: { name: string; at: string | null }) {
  const [head, ...rest] = name.split(' ');
  if (!at) return <div className="break-words">{name}</div>;
  const own = at === `unit:${head}`;
  return (
    <div className="flex flex-wrap items-baseline gap-x-1.5">
      <Tag to={at} quiet>
        {own ? head : name}
      </Tag>
      {own && <span className="min-w-0 break-words">{rest.join(' ')}</span>}
    </div>
  );
}

function Lone({ list }: { list: Unmatched[] }) {
  const s = useSheet();
  return (
    <>
      {(['base', 'other'] as const).map((side) => {
        const mine = list.filter((u) => u.in === side);
        return mine.length ? (
          <div key={side} className="py-1 text-[13px]">
            <div className="text-ink-soft mb-1">{side === 'base' ? 'In the baseline alone' : 'In the alternative alone'}</div>
            <div className="flex flex-wrap gap-1">
              {mine.map((u) => (
                <button key={u.ref} type="button" className="font-num text-[12px] leading-[18px] min-h-6 rounded px-1.5 border border-line hover:border-ink/50" title={`Show ${u.tag} on the sheet`} onClick={() => { s.showSide(side); s.goTo(u.ref); }}>
                  {u.tag}
                </button>
              ))}
            </div>
          </div>
        ) : null;
      })}
    </>
  );
}

const Note = ({ warn, children }: { warn?: boolean; children: ReactNode }) => (
  <li className="flex gap-2 text-[13px] leading-[19px]">
    {warn ? <TriangleAlert size={14} className="text-signal-warn shrink-0 mt-[3px]" aria-hidden /> : <Info size={14} className="text-ink-soft shrink-0 mt-[3px]" aria-hidden />}
    <span className="min-w-0">{children}</span>
  </li>
);

const FOCUS = {
  first: ['[data-testid=compare-back]'],
  next: {},
  home: ['[data-testid=trace-back]', '[data-testid=new-scenario-draft]'],
};

export function ComparePanel() {
  const s = useSheet();
  const c = s.compare!;
  const { base, other, baseReport, otherReport } = c;
  const reviewer = useStore((x) => x.reviewer.trim());
  const [keeping, setKeeping] = useState<'name' | 'saving' | { problem: string } | null>(null);
  const inputs = useMemo(() => changedInputs(c), [c]);
  const unmatched = useMemo(() => unmatchedIn(c), [c]);
  const limits = useMemo(() => limitsOf(c, inputs, unmatched, s.units), [c, inputs, unmatched, s.units]);
  const never = useMemo(() => noEvidence(c), [c]);
  const same = samePlant(c);
  const results = useMemo(() => {
    const all = pairsOf(base.results, other.results);
    return same ? all : all.filter((p) => p.a && p.b);
  }, [base, other, same]);
  const loop = same ? s.scope.loop : null;
  const onLoop = useMemo(() => loopChange(c, loop), [c, loop]);
  const moved = useMemo(() => movedOn(c, s.lens, s.basis, loop), [c, s.lens, s.basis, loop]);
  // The loop's own arithmetic lists the branches by their duty, so the list under it is for the other readings. Where the
  // inputs came from is told by the inputs themselves.
  const listed = same && s.lens !== 'evidence' && !(onLoop && ['process', 'duty'].includes(s.lens));
  const lensWords = s.lens === 'cost' ? 'installed cost' : s.lens === 'duty' ? 'heat' : s.lens === 'temperature' ? 'temperature' : loop || s.lens === 'flow' ? 'flow' : 'heat or flow';
  const elsewhere = useMemo(() => (listed && !moved.length ? LENSES.filter((l) => l.id !== s.lens).map((l) => ({ ...l, n: movedOn(c, l.id, s.basis, loop).length })).filter((l) => l.n) : []), [listed, moved, c, s.lens, s.basis, loop]);
  const at = moved.findIndex((m) => m.ref === c.step);
  const go = (n: number) => {
    const m = moved[(n + moved.length) % moved.length];
    if (!m) return;
    s.set({ compare: { ...c, step: m.ref } });
    if (loop) {
      // A loop's drawing holds every branch at once: what is stepped to is brought into sight, and nothing else moves.
      if (m.ref.startsWith('loop:')) void s.investigate(m.ref);
      else s.goTo(m.ref);
      return;
    }
    // Framed with its surroundings, so a stream comes with the names and the change written at its ends.
    s.goTo(m.ref, { focus: true });
  };
  const here = useMemo(() => (s.sel && same ? pairsAt({ base, other }, s.sel) : []), [s.sel, base, other, same]);
  // A thing picked on the drawing brings its readings into view; one stepped to from the list leaves the list in place.
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const row = opened?.sel === useSheet.getState().sel && panel.current?.querySelector(`[data-testid=pair-row][data-ref="${CSS.escape(opened!.ref)}"]`);
    opened = null;
    if (!row) return;
    row.setAttribute('data-from', '');
    row.scrollIntoView({ block: 'center' });
  }, []);
  useKeptFocus(panel, FOCUS);
  const spot = useRef<HTMLDivElement>(null);
  const first = useRef(s.sel);
  useEffect(() => {
    if (s.sel !== first.current && s.sel !== targetOf(useSheet.getState().compare?.step)) spot.current?.scrollIntoView({ block: 'nearest' });
    first.current = s.sel;
  }, [s.sel]);

  const keep = async () => {
    if (!base.runId || !other.runId) return;
    if (!reviewer) {
      setKeeping('name');
      return;
    }
    setKeeping('saving');
    try {
      const r = await compareRuns({ runIds: [base.runId, other.runId], title: `${nameOf(other, same)} against ${nameOf(base, same)}`.slice(0, 200), by: reviewer });
      setKeeping(null);
      const now = useSheet.getState().compare;
      if (now?.base === base && now.other === other) s.set({ compare: { ...now, kept: r.comparison.id } });
    } catch (e) {
      setKeeping({ problem: e instanceof Error ? e.message : String(e) });
    }
  };
  const from = c.before.runId ? s.drafts[c.before.runId] : undefined;
  const drafted = from?.status === 'done' && [base.runId, other.runId].includes(from.resultRunId);
  const origin = [base, other].find((x) => x.recordId === c.before.recordId);

  return (
    <div className="p-4" data-testid="compare-panel" ref={panel}>
      <div className="flex flex-wrap items-center gap-1.5 mb-3">
        <button type="button" className="btn btn-sm" onClick={() => void s.exitCompare()} title={`${origin ? nameOf(origin) : 'The run you came from'}, with what you had open there (C)`} data-testid="compare-back">
          <ArrowLeft size={13} aria-hidden /> Back to {runName(c.before.runId)}
        </button>
        {drafted && (
          <button type="button" className="btn btn-sm" onClick={() => void s.exitCompare({ toDraft: true })} title="The draft with its values, to change and run again">
            Change the draft
          </button>
        )}
      </div>
      <h2 className="text-[19px] leading-[25px] font-semibold !outline-none" tabIndex={-1}>
        What changed
      </h2>
      <div className="mt-2.5 rounded-lg border border-line overflow-hidden" role="radiogroup" aria-label="Which run the sheet shows">
        {(
          [
            ['base', 'Baseline', base],
            ['other', 'Alternative', other],
          ] as const
        ).map(([k, role, sh]) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={c.showing === k}
            className={cx('w-full flex items-start gap-3 px-3 py-2 text-left text-[13px] border-b last:border-0 border-line', c.showing === k ? 'bg-surface-0' : 'hover:bg-ink/[0.03]')}
            onClick={() => s.showSide(k)}
            data-testid={`compare-${k}`}
          >
            <span className={cx('w-3.5 h-3.5 mt-[3px] rounded-full border-2 shrink-0', c.showing === k ? 'border-ink bg-ink shadow-[inset_0_0_0_2px_rgb(var(--surface-0))]' : 'border-ink-soft')} aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="flex justify-between gap-2 text-[12px] leading-[17px] text-ink-soft">
                <span>
                  {role}
                  {sh.runId && (
                    <>
                      , run <span className="font-num">{sh.runId.slice(0, 6)}</span>
                    </>
                  )}
                </span>
                <span>{c.showing === k ? 'on the sheet' : 'show it'}</span>
              </span>
              <span className="block font-medium break-words">{nameOf(sh, same)}</span>
            </span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5 mt-2">
        <button type="button" className="btn btn-sm" onClick={s.swapCompare} title="Make the alternative the baseline">
          <ArrowLeftRight size={13} aria-hidden /> Swap
        </button>
        {c.kept ? (
          <a className="btn btn-sm" href={href(`/proforma/comparisons/${c.kept}`)}>
            <Check size={13} aria-hidden /> Kept: open its page
          </a>
        ) : (
          base.runId &&
          other.runId && (
            <button type="button" className="btn btn-sm" disabled={keeping === 'saving'} title="The service compares the two runs and keeps the result with the project" onClick={() => void keep()} data-testid="compare-keep">
              {keeping === 'saving' && <Loader2 size={13} className="animate-spin" aria-hidden />} Keep this comparison
            </button>
          )
        )}
        <button type="button" className="btn btn-sm" onClick={() => keepNow('pin', { title: `${nameOf(other, same)} against ${nameOf(base, same)}` })}>
          <PinIcon size={13} aria-hidden /> Keep under Pins
        </button>
      </div>
      {never.length > 0 && (
        <div className="mt-3 rounded-lg border border-signal-error/50 p-3 text-[13px] leading-[19px]" role="note" data-testid="compare-impossible">
          {never.map((w) => (
            <p key={w} className="flex gap-2">
              <TriangleAlert size={14} className="text-signal-error shrink-0 mt-[3px]" aria-hidden /> <span>{w}</span>
            </p>
          ))}
        </div>
      )}
      {keeping === 'name' && !reviewer && (
        <div className="mt-2 text-[13px]">
          A comparison is kept in a person’s name.
          <NameHere />
        </div>
      )}
      {typeof keeping === 'object' && keeping && (
        <p className="text-[13px] text-signal-error mt-2" role="alert">
          {keeping.problem}
        </p>
      )}

      <div className="mt-3">
        {onLoop && <LoopChanges key={onLoop.id} c={c} change={onLoop} />}
        <div ref={spot} className="scroll-mt-2">
          {s.sel && here.length > 0 && (
            <Section title={`At ${refWords(base, s.sel)}`}>
              <Pairs key={s.sel} pairs={here} most={6} />
            </Section>
          )}
        </div>
        {same && (
          <Section title="Changed inputs" count={baseReport && otherReport ? inputs.length : undefined}>
            {!baseReport || !otherReport ? (
              <p className="text-[13px] text-ink-soft">{base.runId && other.runId ? 'Reading both runs’ inputs' : 'One of them has no run behind it, so its inputs are not listed.'}</p>
            ) : inputs.length === 0 ? (
              <p className="text-[13px] text-ink-soft">Both runs hold the same inputs.</p>
            ) : (
              inputs.map((i) => (
                <div key={i.key} className="py-1.5 text-[13px] leading-[19px] border-b border-line last:border-0" data-testid="set-row" data-key={i.key}>
                  <Named name={inputName(i.key, i.spec.label, base)} at={i.target} />
                  <div className="flex items-start gap-2 mt-0.5">
                    <Given value={i.a} of={{ ...i.spec, written: writtenIn(i.spec, base) }} origin={i.aOrigin} />
                    <ArrowRight size={12} className="text-ink-soft shrink-0 mt-1" aria-label="to" />
                    <Given value={i.b} of={{ ...i.spec, written: writtenIn(i.spec, base) }} origin={i.bOrigin} />
                  </div>
                </div>
              ))
            )}
          </Section>
        )}
        {(limits.list.length > 0 || limits.clear) && (
          <Section title="What limits this comparison">
            <ul className="space-y-1.5" data-testid="compare-warnings">
              {limits.list.map((w) => (
                <Note key={w} warn>
                  {w}
                </Note>
              ))}
              {limits.clear && <Note>{limits.clear}</Note>}
            </ul>
          </Section>
        )}
        <Section title="Results" count={results.length}>
          <Pairs pairs={results} none="No result of one run has the same name in the other." />
          <p className="text-[12px] leading-[17px] text-ink-soft mt-1.5">Each change is the alternative minus the baseline, with its share of the baseline. A heat duty and the heat of a utility are compared by their size. Values within one part in a hundred thousand count as the same.</p>
        </Section>
        {listed && (
          <Section title={`Where ${lensWords.replace(' or ', ' and ')} moved`} count={moved.length}>
            {moved.length === 0 ? (
              <div className="text-[13px] leading-[19px] text-ink-soft">
                <p>{`No recorded ${lensWords} differs${elsewhere.length ? ', and these readings do:' : ', and no other lens holds a difference.'}`}</p>
                {elsewhere.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                    {elsewhere.map((l) => (
                      <button key={l.id} type="button" className="btn btn-sm min-h-7" title={`Show the ${l.label} lens`} onClick={() => s.set({ lens: l.id })}>
                        <l.icon size={13} aria-hidden /> {l.label}, {l.n} moved
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className="flex items-center gap-1.5 mb-1">
                  <button type="button" className="btn btn-sm min-h-7" aria-label="Previous difference" title="The one before, on the sheet" onClick={() => go(at < 0 ? -1 : at - 1)}>
                    <ChevronLeft size={13} />
                  </button>
                  <button type="button" className="btn btn-sm min-h-7" aria-label="Next difference" title="The next one, on the sheet" onClick={() => go(at + 1)} data-testid="next-difference">
                    <ChevronRight size={13} />
                  </button>
                  <span className="text-[13px] text-ink-soft" aria-live="polite">
                    {moved[at] ? `${at + 1} of ${moved.length}: ${moved[at].label}` : 'Step through them, the largest first'}
                  </span>
                </div>
                {moved.slice(0, 12).map((m, i) => (
                  <PairRow key={m.ref} p={m} mono on={at === i} title={`Show ${m.label} on the sheet`} onPick={() => go(i)} />
                ))}
                {moved.length > 12 && <p className="text-[13px] text-ink-soft py-1">{moved.length - 12} smaller ones follow with the arrows.</p>}
              </>
            )}
          </Section>
        )}
        {unmatched.length > 0 && (
          <Section title="On one drawing alone" count={unmatched.length}>
            <Lone list={unmatched} />
          </Section>
        )}
      </div>
    </div>
  );
}
