// The changes an answer proposes to the run it was asked about, as cards: the input, what the run holds and what is
// proposed, and why. Opening one puts it in the draft of that very run as Postdoc's estimate; it stays an estimate until
// the person types a value of their own, and nothing runs until the person runs the draft.
import { useState } from 'react';
import { ArrowRight, FlaskConical } from 'lucide-react';
import type { ProposedChange } from '@/lib/postdoc';
import { targetOf } from '@/lib/sheet';
import { showValue, words, type Units } from './format';
import { runWords } from './held';
import { inputName, settable, writtenIn } from './inputs';
import { draftOf, useSheet } from './state';

/** The report names the run's inputs, and it comes after the sheet; an answer waits for it this long. */
const PATIENCE = 12_000;
const reportRead = (recordId: string) =>
  new Promise<void>((done) => {
    const ready = () => {
      const s = useSheet.getState();
      return !!s.report || s.sheet?.recordId !== recordId || !s.sheet.runnable;
    };
    if (ready()) return done();
    const stop = useSheet.subscribe(() => ready() && end());
    const timer = setTimeout(() => end(), PATIENCE);
    const end = () => {
      stop();
      clearTimeout(timer);
      done();
    };
  });

/** Puts a proposed value in the draft of its own run, opening that run's sheet first. The words say why when it cannot. */
export async function openAsDraft(c: ProposedChange, model: string): Promise<string | null> {
  const project = useSheet.getState().project;
  if (useSheet.getState().sheet?.recordId !== c.recordId || useSheet.getState().compare) await useSheet.getState().open(c.recordId, { sel: c.target ? targetOf(c.target) : null });
  const s = useSheet.getState();
  const sheet = s.sheet;
  if (s.project !== project || sheet?.recordId !== c.recordId) return 'The run this change is for did not open, so the draft was left as it was.';
  if (!sheet.runnable) return 'This record is read-only: the project holds no recipe that runs it, so it takes no draft.';
  if (c.value === null) return 'Postdoc named the input and gave no value. Open the input to set one yourself.';
  await reportRead(c.recordId);
  const now = useSheet.getState();
  if (now.sheet?.recordId !== c.recordId) return 'Another sheet was opened first, so the draft was left as it was.';
  const input = settable(now.report, c.key);
  if (!input) return now.report ? `This run has no input called ${c.label} that a draft can set.` : 'The run’s inputs have not come back from the service. Try again in a moment.';
  if (c.unit !== input.spec.unit) return `The value is written in ${c.unit || 'no unit'} and the run takes ${input.spec.unit || 'a bare number'}, so set it by hand.`;
  if (c.target && now.sel !== targetOf(c.target)) now.goTo(c.target);
  now.startChange({
    key: c.key,
    label: inputName(c.key, input.spec.label, sheet),
    value: c.value,
    unit: input.spec.unit,
    base: input.value,
    written: writtenIn(input.spec, sheet),
    estimate: model,
    note: `Suggested by Postdoc: ${c.rationale}`,
  });
  return null;
}

export function ProposedChanges({ list, model }: { list: ProposedChange[]; model: string }) {
  if (!list.length) return null;
  return (
    <section aria-label="Changes Postdoc suggests" className="space-y-2" data-testid="proposed-changes">
      <h4 className="of-label">{list.length === 1 ? 'A change to try' : 'Changes to try'}</h4>
      {list.map((c) => (
        <Change key={`${c.recordId}/${c.key}`} c={c} model={model} />
      ))}
      <p className="text-[12px] leading-[17px] text-ink-soft">Nothing runs until you run the draft.</p>
    </section>
  );
}

function Change({ c, model }: { c: ProposedChange; model: string }) {
  const s = useSheet();
  const units = s.units;
  const here = s.sheet?.recordId === c.recordId;
  const drafted = useSheet((x) => (here ? draftOf(x)?.changes.find((d) => d.key === c.key) : undefined));
  const asGiven = !!drafted?.estimate && drafted.value === c.value;
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const say = (value: number | null, unit: string) => (value === null ? 'no value given' : read(c, value, unit, units));
  const name = here && s.sheet ? inputName(c.key, c.label, s.sheet) : c.label;
  return (
    <div className="rounded-lg border border-line p-3 text-[13px] leading-[19px]" data-testid="proposed-change" data-key={c.key} onMouseEnter={() => here && c.target && s.set({ pointed: [targetOf(c.target) ?? c.target] })} onMouseLeave={() => here && s.set({ pointed: [] })}>
      <div className="font-semibold">{name}</div>
      <div className="flex flex-wrap items-baseline gap-x-2 mt-0.5 font-num text-[14px]">
        <span className="text-ink-soft">{say(c.base.value, c.base.unit)}</span>
        <ArrowRight size={13} className="text-violet self-center" aria-label="to" />
        <span className="font-semibold text-violet">{say(c.value, c.unit)}</span>
      </div>
      <p className="mt-1.5">{c.rationale}</p>
      {c.bounds && <p className="mt-1 text-[12px] leading-[17px] text-ink-soft">{c.bounds}</p>}
      <p className="mt-1.5 flex items-center gap-1.5 text-[12px] leading-[17px]">
        <FlaskConical size={13} className="text-ink-soft shrink-0" aria-hidden />
        Suggested by Postdoc: an estimate
      </p>
      <div className="flex flex-wrap items-center gap-2 mt-2">
        {asGiven ? (
          <button type="button" className="btn btn-sm" onClick={() => s.set({ side: 'inspector', reviewing: true })} data-testid="change-review">
            It is in your draft. Review it
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy || c.value === null}
            title={here ? undefined : `Opens ${s.sheet ? 'its own run’s sheet' : 'its sheet'} first`}
            onClick={() => {
              setBusy(true);
              setProblem(null);
              void openAsDraft(c, model).then((why) => {
                setProblem(why);
                setBusy(false);
              });
            }}
            data-testid="change-draft"
          >
            {drafted ? 'Put this value in the draft' : 'Open as a draft'}
          </button>
        )}
        {drafted && !asGiven && <span className="text-[12px] text-ink-soft">Your draft holds {read(c, drafted.value, drafted.unit, units)}</span>}
        {!here && <span className="text-[12px] text-ink-soft">For {runWords(c.recordId.replace(/^run-/, ''))}</span>}
      </div>
      {problem && (
        <p className="mt-2 text-[12.5px] leading-[18px]" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}

const read = (c: ProposedChange, value: number, unit: string, units: Units) => words(showValue({ value, unit, ref: c.target ?? undefined }, units));
