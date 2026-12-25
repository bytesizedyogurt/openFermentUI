// Two runs beside each other: whether they can be compared, what was set apart, how the outcomes moved, and where on
// the sheet the movement is largest. Every difference is the alternative minus the baseline, worked out here from
// the two records for reading; keeping the comparison has the service work it out again and hold it.
import { useMemo, useState } from 'react';
import { ArrowLeftRight, ArrowRight, Check, ChevronLeft, ChevronRight, Loader2, Pin as PinIcon, TriangleAlert } from 'lucide-react';
import { useStore } from '@/store';
import { href } from '@/router';
import { compareRuns, type RunReport } from '@/lib/studies';
import { cx } from '@/components/ui';
import { streamName, streamRef, unitRef, type FlowsheetSheet, type SheetValue } from '@/lib/sheet';
import { Reading, Section, Tag, refWords } from './bits';
import { num, plural, showChange, words } from './format';
import { keepNow } from './keepPin';
import { outsideBounds } from './ChangeEditor';
import { toneOf } from './lens';
import { changed } from './marks';
import { changedInputs, useSheet, type Comparison } from './state';

const nameOf = (s: FlowsheetSheet) => s.scenarioTitle ?? s.title;

/** Why the two may not be the same experiment, in words. */
function mismatches(c: Comparison): string[] {
  const { base, other, baseReport: a, otherReport: b } = c;
  const out: string[] = [];
  if (base.plant !== other.plant) out.push(`They are different plants: ${base.plant ?? 'none recorded'} and ${other.plant ?? 'none recorded'}. Only results of the same name are set side by side.`);
  else if (base.configuration !== other.configuration) out.push(`They run different configurations: ${base.configuration ?? 'the default'} and ${other.configuration ?? 'the default'}.`);
  if (a && b)
    for (const k of new Set([...Object.keys(a.run.versions), ...Object.keys(b.run.versions)]))
      if (a.run.versions[k] !== b.run.versions[k]) out.push(`${k} differs: ${a.run.versions[k] ?? 'not recorded'} and ${b.run.versions[k] ?? 'not recorded'}.`);
  const sets = (r: RunReport | null) => !!r?.parameters?.values.some((v) => toneOf(v.origin));
  if (a?.parameters && b?.parameters && base.plant === other.plant && sets(a) !== sets(b)) {
    const [as, solved] = sets(b) ? ['baseline', 'alternative'] : ['alternative', 'baseline'];
    out.push(`The ${as} set no input, so its run was read as the package built the plant. The ${solved} was solved again with its own inputs, so small differences in the water loop can come from that.`);
  }
  const units = new Set(base.units.map((u) => u.id));
  const added = other.units.filter((u) => !units.has(u.id)).length;
  const gone = base.units.filter((u) => !other.units.some((x) => x.id === u.id)).length;
  if (base.plant === other.plant && (added || gone)) out.push(`The drawings differ: ${added} units only in the alternative, ${gone} only in the baseline.`);
  return out;
}

interface Pair {
  label: string;
  ref: string | null;
  a: SheetValue;
  b: SheetValue;
}
const both = (x: SheetValue | undefined | null, y: SheetValue | undefined | null): x is SheetValue =>
  typeof x?.value === 'number' && typeof y?.value === 'number' && x.unit === y.unit;

function Delta({ a, b }: { a: SheetValue; b: SheetValue }) {
  const units = useSheet((s) => s.units);
  const [x, y] = [a.value as number, b.value as number];
  if (!changed(x, y)) return <span className="text-ink-soft">same</span>;
  const share = x !== 0 && a.unit !== 'K' ? ((y - x) / Math.abs(x)) * 100 : null;
  return (
    <span className="text-violet whitespace-nowrap" title={`Alternative minus baseline: ${y - x} ${a.unit}`}>
      <span aria-hidden>{y > x ? '▲ ' : '▼ '}</span>
      <span className="font-num">{share !== null ? `${share > 0 ? '+' : '−'}${num(Math.abs(share), 3)} %` : words(showChange(y - x, a.unit, units))}</span>
    </span>
  );
}

/** One reading in both runs: its name and how it moved, then the two values, baseline first. */
function PairRow({ p, on, onPick, mono }: { p: Pair; on?: boolean; onPick?: () => void; mono?: boolean }) {
  const inside = (
    <>
      <span className="flex items-baseline gap-3">
        <span className={cx('flex-1 min-w-0 break-words', mono && 'font-num')}>{p.label}</span>
        <Delta a={p.a} b={p.b} />
      </span>
      <span className="flex items-baseline gap-1.5 text-[12.5px] text-ink-soft">
        <Reading v={p.a} />
        <ArrowRight size={11} className="shrink-0 self-center" aria-label="to" />
        <Reading v={p.b} />
      </span>
    </>
  );
  const look = 'block w-full text-left py-1.5 text-[13px] leading-[19px] border-b border-line last:border-0';
  return onPick ? (
    <button type="button" className={cx(look, '-mx-2 px-2 !w-[calc(100%+16px)] rounded-md hover:bg-ink/[0.04]', on && 'bg-violet-wash')} aria-current={on || undefined} onClick={onPick} data-testid="pair-row">
      {inside}
    </button>
  ) : (
    <div className={look} data-testid="pair-row">
      {inside}
    </div>
  );
}

const GIVEN = { person: 'a person’s assumption', measured: 'a bench measurement', estimate: 'a model’s estimate' };

/** One run's own value of an input, with who gave it and any bound it lies past. */
function Given({ value, unit, origin, outside }: { value: SheetValue['value']; unit: string; origin: string; outside: string | null }) {
  const tone = toneOf(origin);
  return (
    <span className="flex-1 min-w-0">
      <Reading v={{ value, unit }} />
      <span className="block text-[12px] leading-[16px] text-ink-soft">{tone ? GIVEN[tone] : 'the package’s value'}</span>
      {outside && <span className="block text-[12px] leading-[16px] text-signal-warn mt-0.5">{outside}</span>}
    </span>
  );
}

export function ComparePanel() {
  const s = useSheet();
  const c = s.compare!;
  const { base, other, baseReport, otherReport } = c;
  const reviewer = useStore((x) => x.reviewer.trim());
  const [keeping, setKeeping] = useState<'saving' | { problem: string } | null>(null);
  const warnings = useMemo(() => mismatches(c), [c]);
  const inputs = useMemo(() => changedInputs(c), [c]);
  const outcomes = useMemo(
    () =>
      base.results.flatMap((a): Pair[] => {
        const b = other.results.find((x) => x.ref === a.ref);
        return both(a, b) ? [{ label: a.label, ref: a.ref, a, b: b! }] : [];
      }),
    [base, other],
  );
  /** What moved most on the sheet, by the lens in hand: cost and duty by their size in the plant, the rest by share. */
  const moved = useMemo(() => {
    const out: { ref: string; name: string; a: SheetValue; b: SheetValue; by: number }[] = [];
    if (s.lens === 'cost' || s.lens === 'duty') {
      for (const u of base.units) {
        const w = other.units.find((x) => x.id === u.id);
        const a = s.lens === 'cost' ? u.costs.installed : u.duty;
        const b = s.lens === 'cost' ? w?.costs.installed : w?.duty;
        if (both(a, b) && changed(a.value as number, b!.value as number)) out.push({ ref: unitRef(u.id), name: u.id, a, b: b!, by: Math.abs((b!.value as number) - (a.value as number)) });
      }
    } else {
      const field = s.lens === 'temperature' ? 'temperature' : s.lens === 'flow' ? s.basis : 'massFlow';
      for (const x of base.streams) {
        const y = other.streams.find((z) => z.key === x.key);
        const a = x.values.find((v) => v.ref === `stream:${x.key}:${field}`);
        const b = y?.values.find((v) => v.ref === `stream:${x.key}:${field}`);
        if (both(a, b) && changed(a.value as number, b!.value as number)) out.push({ ref: streamRef(x.key), name: streamName(x), a, b: b!, by: Math.abs((b!.value as number) - (a.value as number)) });
      }
    }
    return out.sort((p, q) => q.by - p.by);
  }, [base, other, s.lens, s.basis]);
  const lensWords = s.lens === 'cost' ? 'installed cost' : s.lens === 'duty' ? 'heat duty' : s.lens === 'temperature' ? 'temperature' : 'flow';
  const at = moved.findIndex((m) => m.ref === c.step);
  const go = (n: number) => {
    const m = moved[(n + moved.length) % moved.length];
    if (!m) return;
    s.set({ compare: { ...c, step: m.ref } });
    s.goTo(m.ref);
  };
  const selected = useMemo(() => {
    const ref = s.sel;
    if (!ref) return null;
    const of = (sheet: FlowsheetSheet): SheetValue[] => {
      const u = ref.startsWith('unit:') ? sheet.units.find((x) => unitRef(x.id) === ref) : undefined;
      const st = ref.startsWith('stream:') ? sheet.streams.find((x) => streamRef(x.key) === ref) : undefined;
      return u ? [u.duty, u.costs.installed, ...u.values.filter((v) => v.ref !== u.duty?.ref)].filter((v): v is SheetValue => !!v) : (st?.values.filter((v) => !v.ref.includes(':component.')) ?? []);
    };
    const b = of(other);
    const pairs = of(base).flatMap((a): Pair[] => {
      const w = b.find((x) => x.ref === a.ref);
      return both(a, w) ? [{ label: a.label, ref: a.ref, a, b: w! }] : [];
    });
    return { words: refWords(base, ref), pairs: pairs.sort((p, q) => Number(changed(q.a.value as number, q.b.value as number)) - Number(changed(p.a.value as number, p.b.value as number))) };
  }, [s.sel, base, other]);

  const here = useMemo(() => {
    const moved = (selected?.pairs ?? []).filter((p) => changed(p.a.value as number, p.b.value as number));
    return { moved, same: (selected?.pairs.length ?? 0) - moved.length };
  }, [selected]);

  const keep = async () => {
    if (!base.runId || !other.runId || !reviewer) return;
    setKeeping('saving');
    try {
      const r = await compareRuns({ runIds: [base.runId, other.runId], title: `${nameOf(other)} against ${nameOf(base)}`.slice(0, 200), by: reviewer });
      setKeeping(null);
      const now = useSheet.getState().compare;
      if (now?.base === base && now.other === other) s.set({ compare: { ...now, kept: r.comparison.id } });
    } catch (e) {
      setKeeping({ problem: e instanceof Error ? e.message : String(e) });
    }
  };

  return (
    <div className="p-4" data-testid="compare-panel">
      <h2 className="text-[19px] leading-[25px] font-semibold">What changed between them</h2>
      <div className="mt-3 rounded-lg border border-line overflow-hidden" role="radiogroup" aria-label="Which run the sheet shows">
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
            className={cx('w-full flex items-center gap-3 px-3 py-2 text-left text-[13px] border-b last:border-0 border-line', c.showing === k ? 'bg-surface-0' : 'hover:bg-ink/[0.03]')}
            onClick={() => s.showSide(k)}
          >
            <span className={cx('w-3.5 h-3.5 rounded-full border-2 shrink-0', c.showing === k ? 'border-ink bg-ink shadow-[inset_0_0_0_2px_rgb(var(--surface-0))]' : 'border-ink-soft')} aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block text-[12px] text-ink-soft">{role}</span>
              <span className="block font-medium break-words">{nameOf(sh)}</span>
            </span>
            <span className="text-[12px] text-ink-soft">{c.showing === k ? 'on the sheet' : 'show'}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5 mt-2">
        <button type="button" className="btn btn-sm" onClick={s.swapCompare}>
          <ArrowLeftRight size={13} aria-hidden /> Swap
        </button>
        {c.kept ? (
          <a className="btn btn-sm" href={href(`/proforma/comparisons/${c.kept}`)}>
            <Check size={13} aria-hidden /> Kept: open its page
          </a>
        ) : (
          <button type="button" className="btn btn-sm" disabled={!base.runId || !other.runId || !reviewer || keeping === 'saving'} title={reviewer ? 'The service compares the two runs and keeps the result with the project' : 'Set your reviewer name in Settings first: a comparison is kept in a person’s name'} onClick={() => void keep()}>
            {keeping === 'saving' ? <Loader2 size={13} className="animate-spin" aria-hidden /> : null} Keep this comparison
          </button>
        )}
        <button type="button" className="btn btn-sm" onClick={() => keepNow('pin', { title: `${nameOf(other)} against ${nameOf(base)}` })}>
          <PinIcon size={13} aria-hidden /> Pin
        </button>
        <button type="button" className="btn btn-sm" onClick={() => void s.exitCompare()}>
          Back to one run
        </button>
      </div>
      {typeof keeping === 'object' && keeping && (
        <p className="text-[12.5px] text-signal-error mt-2" role="alert">
          {keeping.problem}
        </p>
      )}
      {warnings.length > 0 && (
        <ul className="mt-3 rounded-lg border border-signal-warn/50 p-3 space-y-1 text-[12.5px] leading-[18px]" data-testid="compare-warnings">
          {warnings.map((w) => (
            <li key={w} className="flex gap-2">
              <TriangleAlert size={13} className="text-signal-warn shrink-0 mt-[3px]" aria-hidden />
              {w}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3">
        {selected && selected.pairs.length > 0 && (
          <Section title={`At ${selected.words}`}>
            {here.moved.slice(0, 8).map((p) => (
              <PairRow key={p.ref} p={p} />
            ))}
            {here.moved.length > 8 && <p className="text-[12.5px] text-ink-soft py-1">{plural(here.moved.length - 8, 'more reading')} moved.</p>}
            {here.same > 0 && (
              <p className="text-[12.5px] text-ink-soft py-1">
                {here.moved.length ? `${plural(here.same, 'other reading')} the same in both.` : `${here.same === 1 ? 'Its one reading is' : `All ${here.same} readings are`} the same in both.`}
              </p>
            )}
          </Section>
        )}
        <Section title="Set differently" count={inputs.length}>
          {!baseReport || !otherReport ? (
            <p className="text-[12.5px] text-ink-soft">{base.runId && other.runId ? 'Reading both runs’ inputs' : 'One of them has no run behind it, so its inputs are not listed.'}</p>
          ) : inputs.length === 0 ? (
            <p className="text-[12.5px] text-ink-soft">Both runs list the same inputs.</p>
          ) : (
            inputs.map((i) => (
              <div key={i.key} className="py-1.5 text-[13px] leading-[19px] border-b border-line last:border-0" data-testid="set-row">
                <div className="flex items-baseline gap-2">
                  <span className="flex-1 min-w-0">{i.spec.label}</span>
                  {i.target && (
                    <Tag to={i.target} quiet>
                      {i.target.split(':')[1]}
                    </Tag>
                  )}
                </div>
                <div className="flex items-start gap-2">
                  <Given value={i.a} origin={i.aOrigin} unit={i.unit} outside={outsideBounds(i.spec, i.a)} />
                  <ArrowRight size={12} className="text-ink-soft shrink-0 mt-1" aria-label="to" />
                  <Given value={i.b} origin={i.bOrigin} unit={i.unit} outside={outsideBounds(i.spec, i.b)} />
                </div>
              </div>
            ))
          )}
        </Section>
        <Section title="Outcomes" count={outcomes.length}>
          {outcomes.map((p) => (
            <PairRow key={p.ref} p={p} />
          ))}
          <p className="text-[12px] text-ink-soft mt-1.5">Change is the alternative minus the baseline, as a share of the baseline. Same: within one part in a hundred thousand. Whether a change is good depends on the question.</p>
        </Section>
        <Section title={`Where the ${lensWords} moved`} count={moved.length}>
          {moved.length === 0 ? (
            <p className="text-[12.5px] text-ink-soft">No recorded {lensWords} differs. Another lens may show a difference.</p>
          ) : (
            <>
              <div className="flex items-center gap-1.5 mb-1">
                <button type="button" className="btn btn-sm" aria-label="Previous difference" onClick={() => go(at < 0 ? -1 : at - 1)}>
                  <ChevronLeft size={13} />
                </button>
                <button type="button" className="btn btn-sm" aria-label="Next difference" onClick={() => go(at + 1)}>
                  <ChevronRight size={13} />
                </button>
                <span className="text-[12.5px] text-ink-soft" aria-live="polite">
                  {moved[at] ? `${at + 1} of ${moved.length}: ${moved[at].name}` : 'Step through them, the largest first'}
                </span>
              </div>
              {moved.slice(0, 12).map((m, i) => (
                <PairRow key={m.ref} p={{ label: m.name, ref: m.ref, a: m.a, b: m.b }} mono on={at === i} onPick={() => go(i)} />
              ))}
            </>
          )}
        </Section>
      </div>
    </div>
  );
}

