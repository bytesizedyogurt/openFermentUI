// One input of the run on the sheet: the value the run holds beside the one proposed, typed exactly, stepped with the
// arrow keys or dragged. All three write in the field, where Undo takes them back, and Enter or the button puts the
// value in the draft. Nothing runs; the run it starts from keeps every value.
import { useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { flushSync } from 'react-dom';
import { MoveHorizontal, RotateCcw, X } from 'lucide-react';
import { readNumber } from '@/lib/numbers';
import { num, type Units } from './format';
import { boundsOf, entryOf, givenBy, impossible, inputName, inputWords, isCount, outsideBounds, settable, stepOf, stepped, unitWords, writtenIn } from './inputs';
import { draftOf, runName, useSheet } from './state';

/** How far the pointer goes for one step. */
const STEP_PX = 5;
/** The units a person chose to type an input in, kept while the field moves into the draft's own list. */
const chosenIn = new Map<string, Units>();

/** While the run's inputs are on their way; when the service could not give them, that and the way to ask again. */
export function Inputless() {
  const problem = useSheet((s) => s.reportProblem);
  const readReport = useSheet((s) => s.readReport);
  if (!problem) return <p className="text-[13px] text-ink-soft">Reading the run’s inputs</p>;
  return (
    <div className="text-[13px] leading-[19px]" role="alert" data-testid="inputs-unread">
      The run’s inputs did not come back: {problem}
      <button type="button" className="btn btn-sm mt-2 flex" onClick={readReport}>
        <RotateCcw size={13} aria-hidden /> Try again
      </button>
    </div>
  );
}

export function ChangeEditor({ paramKey, onDone }: { paramKey: string; onDone: () => void }) {
  const sheet = useSheet((s) => s.sheet)!;
  const report = useSheet((s) => s.report);
  const draft = useSheet(draftOf);
  const startChange = useSheet((s) => s.startChange);
  const setTyped = useSheet((s) => s.setTyped);
  const plantUnits = useSheet((s) => s.units);
  const held = settable(report, paramKey);
  const store = `${sheet.runId}/${paramKey}`;
  const typed = useSheet((s) => s.typed[store]);
  const id = useId();
  const [dragged, setDragged] = useState<string | null>(null);
  const [chosen, setChosen] = useState(chosenIn.get(store));
  const drag = useRef<{ x: number; from: number; step: number; to: number } | null>(null);
  const field = useRef<HTMLInputElement>(null);

  if (!report) return <Inputless />;
  if (!held) return <p className="text-caption text-ink-soft">This input is a word, which a scenario leaves as it is.</p>;
  const { spec, value: base } = held;
  const now = draft?.changes.find((c) => c.key === paramKey);
  const name = inputName(paramKey, spec.label, sheet);
  const written = writtenIn(spec, sheet);
  const units = typed?.in ?? chosen ?? plantUnits;
  const entry = entryOf(spec, base, units, written);
  const other = entryOf(spec, base, units === 'plant' ? 'recorded' : 'plant', written);
  const text = dragged ?? typed?.value ?? String(entry.to(now?.value ?? base));
  const note = typed?.note ?? now?.note ?? '';
  const read = readNumber(text);
  // A field showing a held value stands for that value to its last figure.
  const kept = [now?.value, base].find((v) => v !== undefined && entry.to(v) === read);
  const n = kept ?? entry.from(read);
  const running = draft?.status === 'running';
  const never = impossible(spec, n, units);
  const wrong = Number.isFinite(read) ? never && `${name} ${never}.` : text.includes(',') ? 'Write the decimal with a point, such as 4.5.' : 'Write a plain number, such as the one the run holds.';
  const outside = wrong ? null : outsideBounds(spec, n, units);
  // A few letters stand in the field; more go in the line under it.
  const noun = spec.unitBasis?.noun ?? '';
  const after = entry.unit || (noun.length <= 12 ? noun : '');
  const rests = unitWords(spec, Number.isFinite(read) ? n : base);
  const bounds = outside ? '' : boundsOf(spec, entry, !!never);
  const origin = report?.parameters?.values.find((v) => v.key === paramKey)?.origin ?? '';
  // A reason goes with a proposed value, so with none proposed it waits in its field.
  const clean = !wrong && n === (now?.value ?? base) && (!now || note.trim() === now.note);

  const step = stepOf(entry.to(base), isCount(spec));

  const type = (value: string) => setTyped(store, { value, note, in: units });
  /** Write a stepped or dragged value as typing does, so the browser's own Undo takes it back. */
  const write = (value: string) => {
    field.current?.focus();
    field.current?.select();
    if (!document.execCommand('insertText', false, value)) type(value);
  };
  const put = (value: number) => {
    if (!Number.isFinite(value) || impossible(spec, value) || running) return;
    // A value that stands as a model proposed it stays the model's; a person who sets another makes it their own.
    const estimate = now?.estimate && value === now.value ? now.estimate : null;
    startChange({ key: paramKey, label: name, value, unit: spec.unit, written, noun, base, note: note.trim(), estimate });
  };
  const leave = () => {
    setTyped(store, null);
    onDone();
  };
  const swap = () => {
    const to = units === 'plant' ? 'recorded' : 'plant';
    setChosen(to);
    chosenIn.set(store, to);
    if (typed) setTyped(store, { value: wrong ? text : String(other.to(n)), note, in: to });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const way = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0;
    if (!way || wrong || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    write(String(stepped(read, way * step * (e.shiftKey ? 10 : 1))));
  };
  const grab = (e: PointerEvent<HTMLButtonElement>) => {
    if (wrong || running || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, from: read, step, to: read };
  };
  const pull = (e: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d) return;
    d.to = stepped(d.from, Math.round((e.clientX - d.x) / STEP_PX) * d.step * (e.shiftKey ? 10 : 1));
    setDragged(String(d.to));
  };
  const release = (keep: boolean) => {
    const d = drag.current;
    drag.current = null;
    // The field is shown its own text again first, so the value written over it is a change.
    flushSync(() => setDragged(null));
    if (keep && d && d.to !== d.from) write(String(d.to));
  };

  return (
    <form
      className="rounded-lg border border-violet/50 bg-violet-wash/60 p-3"
      data-testid="change-editor"
      data-key={paramKey}
      aria-label={`Propose a value for ${name}`}
      onSubmit={(e) => {
        e.preventDefault();
        if (wrong || running) return;
        if (!clean) put(n);
        leave();
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        if (drag.current) release(false);
        else leave();
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-[14px] leading-[20px] font-semibold break-words min-w-0">{name}</h3>
        <button type="button" className="w-6 h-6 grid place-items-center -mr-1 shrink-0 text-ink-soft hover:text-ink" aria-label="Close this input" title={typed ? 'Close; what is typed and not in the draft goes' : 'Close'} onClick={leave}>
          <X size={14} />
        </button>
      </div>

      <div className="mt-2 grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3">
        <div className="min-w-0">
          <div className="text-[12px] leading-[16px] text-ink-soft">Baseline</div>
          <div className="h-[34px] flex items-center font-num text-[15px] whitespace-nowrap" title={`Recorded as ${base} ${spec.unit}`.trim()}>
            {num(entry.to(base), 6)}
            <span className="ml-1 text-[13px] text-ink-soft">{after}</span>
          </div>
        </div>
        <div className="min-w-0">
          <label className="block text-[12px] leading-[16px] text-ink-soft" htmlFor={`${id}-value`}>
            Proposed
          </label>
          <div className="mt-px flex items-stretch h-[32px] rounded-md border border-violet/50 bg-surface-1 focus-within:border-violet focus-within:ring-1 focus-within:ring-violet">
            <input
              autoFocus
              ref={field}
              id={`${id}-value`}
              className="flex-1 min-w-0 bg-transparent px-2 font-num text-[15px] text-violet font-semibold !outline-none"
              inputMode="decimal"
              value={text}
              disabled={running}
              onChange={(e) => type(e.target.value)}
              onKeyDown={onKeyDown}
              onFocus={(e) => e.target.select()}
              aria-invalid={!!wrong}
              aria-describedby={`${id}-said ${id}-bounds`}
              data-testid="change-value"
            />
            {other.unit !== entry.unit ? (
              <button type="button" className="px-1.5 text-[13px] text-ink-soft hover:text-ink underline decoration-dotted underline-offset-2" title={`Type it in ${other.unit}`} aria-label={`In ${entry.unit}. Type it in ${other.unit}`} onClick={swap} data-testid="change-unit">
                {entry.unit}
              </button>
            ) : (
              after && <span className="self-center px-1.5 text-[13px] text-ink-soft whitespace-nowrap">{after}</span>
            )}
            <button
              type="button"
              tabIndex={-1}
              aria-hidden
              className="w-[26px] shrink-0 grid place-items-center border-l border-violet/30 text-violet cursor-ew-resize touch-none hover:bg-violet-wash"
              title={`Drag to change it, ${num(step)} ${entry.unit} a step`}
              onPointerDown={grab}
              onPointerMove={pull}
              onPointerUp={() => release(true)}
              onPointerCancel={() => release(false)}
              data-testid="change-drag"
            >
              <MoveHorizontal size={14} />
            </button>
          </div>
        </div>
      </div>

      <p id={`${id}-said`} className="mt-1.5 text-[12px] leading-[17px] min-h-[17px]" aria-live="polite">
        {wrong ? (
          <span className="text-signal-error" data-testid="change-wrong">
            {wrong}
          </span>
        ) : outside ? (
          <span className="text-signal-warn">{outside} The model may still accept it.</span>
        ) : (
          <span className="text-ink-soft">
            {text.includes(',') && `Read as ${num(read, 12).replace(/,/g, '')}. `}
            {n !== base && entry.unit !== other.unit
              ? `Goes to the model as ${num(n, 8).replace(/,/g, '')} ${spec.unit}.`
              : `↑ and ↓ step by ${num(step)}, with ⇧ by ${num(step * 10)}.`}
          </span>
        )}
      </p>
      <dl className="mt-1.5 grid grid-cols-[52px_minmax(0,1fr)] gap-y-0.5 text-[12px] leading-[17px]" id={`${id}-bounds`}>
        {rests && (
          <>
            <dt className="text-ink-soft">Unit</dt>
            <dd data-testid="change-unit-basis" title={spec.unitBasis?.evidence ? `Its source: ${spec.unitBasis.evidence}` : undefined}>
              {rests}
            </dd>
          </>
        )}
        {bounds && (
          <>
            <dt className="text-ink-soft">{never ? 'Range' : 'Bounds'}</dt>
            <dd>{bounds}</dd>
          </>
        )}
        <dt className="text-ink-soft">Basis</dt>
        <dd>
          {givenBy(origin)} <span aria-label="to">→</span> {now?.estimate && n === now.value ? 'a model’s estimate' : 'your assumption'}
        </dd>
      </dl>
      <label className="block mt-2">
        <span className="text-[12px] text-ink-soft">Why (optional, kept with the run)</span>
        <input className="input mt-0.5 w-full" value={note} maxLength={400} disabled={running} onChange={(e) => setTyped(store, { value: text, note: e.target.value, in: units })} />
      </label>
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        {now && clean ? (
          <button type="submit" className="btn btn-sm">
            Done
          </button>
        ) : (
          <button type="submit" className="btn btn-sm btn-violet" disabled={!!wrong || running || clean} data-testid="change-keep">
            {n === base && now ? 'Put the baseline back' : now ? 'Update the draft' : 'Add to the draft'}
          </button>
        )}
        {now && (
          <button type="button" className="btn btn-sm" disabled={running} onClick={() => put(base)} title={`Back to ${inputWords(base, { ...spec, written }, units)}, the value ${runName(sheet.runId)} holds`} data-testid="change-reset">
            <RotateCcw size={12} aria-hidden /> Reset
          </button>
        )}
        <span className="text-[12px] text-ink-soft ml-auto" aria-live="polite">
          {running ? 'The draft waits for its run.' : now && clean ? 'In the draft.' : 'Nothing runs yet.'}
        </span>
      </div>
    </form>
  );
}
